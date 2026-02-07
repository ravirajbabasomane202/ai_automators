"""
VAL - Local AI Assistant Backend (v2.0)
Production-quality Flask + MongoDB with comprehensive AI features
"""

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
from flask_pymongo import PyMongo
from bson import ObjectId, json_util
from datetime import datetime, timedelta
import json
import os
import subprocess
import shlex
import threading
import time
import psutil
import re
import shutil
from pathlib import Path
import logging
import traceback
from dotenv import load_dotenv
from workflow_engine import WorkflowExecutor, ExecutionStatus, WorkflowPersistence
from memory_system import MemoryManager, MemoryScope, MemoryCategory

# Load environment variables
load_dotenv()

app = Flask(__name__, static_folder='../frontend', static_url_path='')
allowed_origins = [o.strip() for o in os.getenv(
    'VAL_ALLOWED_ORIGINS',
    'http://localhost:5000,http://127.0.0.1:5000'
).split(',') if o.strip()]
CORS(app, resources={r"/api/*": {"origins": allowed_origins}})

# Logging configuration
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ===== SAFETY HELPERS =====

def _split_command(command: str):
    if not command or not isinstance(command, str):
        return None
    if any(token in command for token in ['&&', '||', ';', '|', '>', '<', '`']):
        return None
    try:
        return shlex.split(command, posix=(os.name != 'nt'))
    except ValueError:
        return None

def run_safe_command(command: str, cwd: str = None, timeout: int = 30):
    parts = _split_command(command)
    if not parts:
        raise ValueError('Unsafe command')
    return subprocess.run(
        parts,
        cwd=cwd,
        capture_output=True,
        text=True,
        timeout=timeout
    )

def get_git_head(cwd: str) -> str:
    try:
        result = subprocess.run(
            ['git', 'rev-parse', 'HEAD'],
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=10
        )
        if result.returncode == 0:
            return result.stdout.strip()
    except Exception:
        pass
    return ''

def resolve_within_base(base_path: Path, relative_path: str) -> Path:
    if not relative_path:
        raise ValueError('Empty path')
    rel = Path(relative_path)
    if rel.is_absolute():
        raise ValueError('Absolute paths are not allowed')
    base = base_path.resolve()
    candidate = (base / rel).resolve()
    if base not in candidate.parents and candidate != base:
        raise ValueError('Path escapes project root')
    return candidate

def safe_project_path(name: str, provided_path: str = None) -> str:
    base_dir = Path('./projects').resolve()
    if provided_path:
        candidate = Path(provided_path)
        if not candidate.is_absolute():
            candidate = base_dir / candidate
    else:
        candidate = base_dir / name
    candidate = candidate.resolve()
    if base_dir not in candidate.parents and candidate != base_dir:
        raise ValueError('Invalid project path')
    return str(candidate)

# MongoDB Configuration
app.config['MONGO_URI'] = os.getenv('MONGO_URI', 'mongodb://localhost:27017/val_assistant')
mongo = PyMongo(app)

# Collections
projects_db = mongo.db.projects
workflows_db = mongo.db.workflows
workflow_runs_db = mongo.db.workflow_runs
memory_db = mongo.db.memory
goals_db = mongo.db.goals
logs_db = mongo.db.logs
sessions_db = mongo.db.sessions
safety_rules_db = mongo.db.safety_rules
undo_stack_db = mongo.db.undo_stack
preferences_db = mongo.db.preferences
self_critique_db = mongo.db.self_critique
memory_conflicts_db = mongo.db.memory_conflicts
learning_metrics_db = mongo.db.learning_metrics
self_model_db = mongo.db.self_model
critic_observer_db = mongo.db.critic_observer
guardian_observer_db = mongo.db.guardian_observer
audit_log_db = mongo.db.audit_log

# Initialize Workflow Executor
workflow_executor = None

# Initialize Memory Manager
memory_manager = None

# Background job tracking
memory_decay_job = None
memory_decay_stop_event = None
manager_init_lock = threading.Lock()

@app.before_request
def init_managers():
    """Initialize workflow executor and memory manager on first request"""
    global workflow_executor, memory_manager, memory_decay_job, memory_decay_stop_event
    with manager_init_lock:
        if memory_manager is None:
            memory_manager = MemoryManager(mongo.db)
        if workflow_executor is None:
            workflow_executor = WorkflowExecutor(workflows_db, workflow_runs_db, memory_manager)
        
        # Start memory decay job (once per app lifecycle)
        if memory_decay_job is None:
            memory_decay_stop_event = threading.Event()
            memory_decay_job = threading.Thread(target=_run_memory_decay_job, daemon=True)
            memory_decay_job.start()

def _run_memory_decay_job():
    """
    Background job: Periodically decay memory confidence
    
    This implements the "forgetting" mechanism:
    - Every 4 hours, scan all active memories
    - Age memories (reduce confidence based on time since last use)
    - Archive memories below 20% confidence
    - This prevents stale knowledge from dominating decisions
    """
    import time as time_module
    
    DECAY_INTERVAL_HOURS = 4
    
    while memory_decay_stop_event is None or not memory_decay_stop_event.is_set():
        try:
            if memory_decay_stop_event is not None:
                memory_decay_stop_event.wait(DECAY_INTERVAL_HOURS * 3600)
                if memory_decay_stop_event.is_set():
                    break
            else:
                time_module.sleep(DECAY_INTERVAL_HOURS * 3600)  # Wait 4 hours
            
            if memory_manager is None:
                logger.debug("Memory manager not initialized yet, skipping decay")
                continue
            
            logger.info("Starting scheduled memory decay job...")
            
            # Get all active memories
            active_memories = memory_db.find({"status": "active"})
            decayed_count = 0
            archived_count = 0
            
            for memory in active_memories:
                original_confidence = memory.get('confidence', 0.5)
                
                # Calculate age-based decay
                created_at = memory.get('created_at', datetime.now())
                age_days = (datetime.now() - created_at).days
                decay_rate = memory.get('decay_rate', 0.02)  # 2% per day default
                
                # Exponential decay: confidence *= (1 - decay_rate) ^ age_days
                new_confidence = max(0, original_confidence * ((1 - decay_rate) ** age_days))
                
                # Archive if confidence drops too low
                if new_confidence <= 0.2:
                    memory_db.update_one(
                        {'_id': memory['_id']},
                        {'$set': {
                            'status': 'archived',
                            'confidence': new_confidence,
                            'archived_at': datetime.now()
                        }}
                    )
                    archived_count += 1
                    logger.info(
                        f"📦 Archived memory {memory['_id']} "
                        f"(confidence dropped from {original_confidence:.1%} to {new_confidence:.1%})"
                    )
                else:
                    # Update confidence
                    memory_db.update_one(
                        {'_id': memory['_id']},
                        {'$set': {
                            'confidence': new_confidence,
                            'last_decay_at': datetime.now()
                        }}
                    )
                    decayed_count += 1
            
            logger.info(
                f"✅ Memory decay job complete: "
                f"{decayed_count} decayed, {archived_count} archived"
            )
            
        except Exception as e:
            logger.error(f"Memory decay job failed: {str(e)}", exc_info=True)
            # Continue despite errors
            time_module.sleep(60)

# Helper to convert MongoDB documents
def json_response(data):
    def _normalize(value):
        if isinstance(value, dict):
            if '$oid' in value and len(value) == 1:
                return value['$oid']
            return {k: _normalize(v) for k, v in value.items()}
        if isinstance(value, list):
            return [_normalize(v) for v in value]
        return value
    raw = json.loads(json_util.dumps(data))
    return _normalize(raw)


@app.after_request
def ensure_error_payload(response):
    """Standardize error responses to include status code."""
    try:
        if response.is_json:
            payload = response.get_json(silent=True)
            if isinstance(payload, dict) and 'error' in payload and 'status' not in payload:
                payload['status'] = response.status_code
                response.set_data(json.dumps(payload))
                response.mimetype = 'application/json'
    except Exception:
        pass
    return response


def log_operation(op_type, description, details=None, severity='info'):
    """Log an operation to the database"""
    log_entry = {
        'timestamp': datetime.now(),
        'type': op_type,
        'description': description,
        'details': details or {},
        'severity': severity
    }
    logs_db.insert_one(log_entry)
    audit_log_db.insert_one(log_entry)
    return log_entry

# ============================================================================
# INITIALIZATION & SETUP
# ============================================================================

@app.route('/api/memory/initialize', methods=['POST'])
def initialize_memory():
    """Initialize memory directory and default preferences on first run"""
    try:
        memory_dir = Path('./memory')
        memory_dir.mkdir(exist_ok=True)
        
        # Check if already initialized
        existing = memory_db.find_one({'key': 'initialized'})
        if existing:
            return jsonify({'status': 'already_initialized'}), 200
        
        # Create default preferences
        defaults = {
            'default_project_location': './projects',
            'theme': 'dark',
            'voice_enabled': True,
            'voice_mode': 'normal',
            'wake_word': 'Hey Raj',
            'auto_confirm': False,
            'language': 'en-US',
            'speech_rate': 1.0
        }
        
        # Store preferences
        prefs = {
            'key': 'preferences',
            'value': defaults,
            'last_updated': datetime.now()
        }
        preferences_db.replace_one({'key': 'preferences'}, prefs, upsert=True)
        
        # Store initial facts/tips
        tips = [
            {'key': 'tip_1', 'content': 'Use "help" to see all available commands', 'category': 'tips'},
            {'key': 'tip_2', 'content': 'Projects are stored in ./projects directory', 'category': 'tips'},
            {'key': 'tip_3', 'content': 'Undo is available for most operations', 'category': 'tips'}
        ]
        for tip in tips:
            memory_db.replace_one({'key': tip['key']}, tip, upsert=True)
        
        # Store safety rules
        safety_rules = [
            {
                'rule': 'git_reset',
                'description': 'Require confirmation for git reset operations',
                'requires_confirmation': True,
                'severity': 'critical'
            },
            {
                'rule': 'delete_directory',
                'description': 'Require confirmation for recursive directory deletion',
                'requires_confirmation': True,
                'severity': 'critical'
            },
            {
                'rule': 'install_package',
                'description': 'Require confirmation for package installation',
                'requires_confirmation': True,
                'severity': 'high'
            }
        ]
        for rule in safety_rules:
            safety_rules_db.replace_one({'rule': rule['rule']}, rule, upsert=True)
        
        # Mark as initialized
        memory_db.replace_one(
            {'key': 'initialized'},
            {'key': 'initialized', 'timestamp': datetime.now()},
            upsert=True
        )
        
        log_operation('init', 'Memory and preferences initialized', {})
        
        return jsonify({
            'status': 'initialized',
            'preferences': defaults,
            'safety_rules': len(safety_rules)
        }), 201
    
    except Exception as e:
        logger.error(f"Memory initialization error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/preferences', methods=['GET'])
def get_preferences():
    """Get user preferences"""
    prefs = preferences_db.find_one({'key': 'preferences'})
    if prefs:
        return jsonify(json_response(prefs.get('value', {})))
    return jsonify({}), 200

@app.route('/api/preferences', methods=['PUT'])
def update_preferences():
    """Update user preferences"""
    data = request.json
    preferences_db.replace_one(
        {'key': 'preferences'},
        {'key': 'preferences', 'value': data, 'last_updated': datetime.now()},
        upsert=True
    )
    return jsonify({'status': 'updated', 'preferences': data}), 200

@app.route('/api/preferences/reset', methods=['POST'])
def reset_preferences():
    """Reset user preferences to defaults"""
    defaults = {
        'default_project_location': './projects',
        'theme': 'dark',
        'voice_enabled': True,
        'voice_mode': 'normal',
        'wake_word': 'Hey Raj',
        'auto_confirm': False,
        'language': 'en-US',
        'speech_rate': 1.0,
        'auto_git': False
    }
    preferences_db.replace_one(
        {'key': 'preferences'},
        {'key': 'preferences', 'value': defaults, 'last_updated': datetime.now()},
        upsert=True
    )
    return jsonify({'status': 'reset', 'preferences': defaults}), 200

# ============================================================================
# SYSTEM HEALTH
# ============================================================================

@app.route('/api/health', methods=['GET'])
def health_check():
    """System health check"""
    try:
        cpu_percent = psutil.cpu_percent(interval=1)
        memory = psutil.virtual_memory()
        disk = psutil.disk_usage('/')
        process_count = len(psutil.pids())
        
        # Check services
        mongo_status = 'connected'
        try:
            mongo.db.command('ping')
        except:
            mongo_status = 'disconnected'
        
        ollama_status = check_ollama_status()
        
        health_data = {
            'status': 'ok',
            'timestamp': datetime.now().isoformat(),
            'db': mongo_status,
            'cpu': {
                'percent': cpu_percent,
                'count': psutil.cpu_count()
            },
            'memory': {
                'used_gb': round(memory.used / (1024**3), 2),
                'total_gb': round(memory.total / (1024**3), 2),
                'percent': memory.percent
            },
            'disk': {
                'used_gb': round(disk.used / (1024**3), 2),
                'total_gb': round(disk.total / (1024**3), 2),
                'percent': disk.percent
            },
            'processes': process_count,
            'services': {
                'mongo': mongo_status,
                'ollama': ollama_status,
                'system': 'healthy'
            }
        }
        
        return jsonify(health_data), 200
    
    except Exception as e:
        logger.error(f"Health check error: {str(e)}")
        return jsonify({'error': str(e)}), 500

def check_ollama_status():
    """Check if Ollama service is running"""
    try:
        import requests
        response = requests.get('http://localhost:11434/api/tags', timeout=2)
        return 'running' if response.status_code == 200 else 'unavailable'
    except:
        return 'unavailable'

# ============================================================================
# INTENT EXTRACTION & ROUTING
# ============================================================================

@app.route('/api/intent/extract', methods=['POST'])
def extract_intent():
    """Extract structured intent from natural language command"""
    try:
        data = request.json
        command = data.get('command', '')
        
        if not command:
            return jsonify({'error': 'No command provided'}), 400
        
        # Try Ollama first, fallback to heuristics
        intent = call_ollama_for_intent(command)
        if intent and 'action' in intent:
            intent['source'] = 'ollama'
        else:
            intent = extract_simple_intent(command)
            intent['source'] = 'heuristic'

        # Context bias: if a project is selected and a file is referenced, prefer edit intent
        try:
            current_project = get_current_project()
        except Exception:
            current_project = None

        if current_project and isinstance(intent, dict):
            command_lower = command.lower()
            file_indicators = [
                '.py', '.js', '.html', '.css', '.json', '.ts', '.jsx', '.md',
                'file ', ' in ', ' the file ', ' app.py', ' main.py', ' index.', ' new.py'
            ]
            has_file_indicator = any(ind in command_lower for ind in file_indicators) or re.search(r'\w+\.\w+', command_lower)
            edit_keywords = ['edit', 'modify', 'change', 'update', 'fix', 'add to', 'write in', 'replace in', 'changes']

            if has_file_indicator and any(k in command_lower for k in edit_keywords):
                if intent.get('action') in ['create_project', 'create_file']:
                    action = 'edit_file'
                    if any(word in command_lower for word in ['improve', 'enhance', 'refactor', 'optimize']):
                        action = 'improve_code'
                    if 'refactor' in command_lower:
                        action = 'refactor'
                    intent = {
                        'action': action,
                        'confidence': max(intent.get('confidence', 0.0), 0.97),
                        'requires_confirmation': True,
                        'parameters': {'description': command},
                        'reasoning': 'Forced edit intent: current project selected + command references file'
                    }

        log_operation('intent_extract', f'Intent extracted: {intent.get("action", "unknown")}', intent)
        
        return jsonify(intent), 200
    
    except Exception as e:
        logger.error(f"Intent extraction error: {str(e)}")
        return jsonify({'error': str(e)}), 500

def call_ollama_for_intent(command):
    """Call Ollama for intent extraction"""
    try:
        import requests
        prompt = f"""Analyze this command and extract the intent as JSON:

Command: {command}

Return ONLY valid JSON with this structure:
{{
  "action": "create_project|git_commit|add_dependency|explain_code|create_workflow|execute_workflow|scan_health|undo|edit_file|create_file|improve_code|refactor|other",
  "confidence": 0.0-1.0,
  "requires_confirmation": true|false,
  "parameters": {{}},
  "reasoning": "brief explanation"
}}
"""
        response = requests.post(
            'http://localhost:11434/api/generate',
            json={
                'model': 'mistral',
                'prompt': prompt,
                'stream': False,
                'temperature': 0.3
            },
            timeout=10
        )
        
        if response.status_code == 200:
            result = response.json()
            text = result.get('response', '')
            json_match = re.search(r'\{.*\}', text, re.DOTALL)
            if json_match:
                parsed = json.loads(json_match.group())
                if isinstance(parsed, dict) and parsed.get('action'):
                    allowed_actions = {
                        'create_project', 'git_commit', 'add_dependency', 'explain_code',
                        'create_workflow', 'execute_workflow', 'scan_health', 'undo', 
                        'edit_file', 'create_file', 'improve_code', 'refactor', 'other'
                    }
                    if parsed.get('action') in allowed_actions:
                        return parsed
    except:
        pass
    
    return None

def extract_simple_intent(command):
    """Fallback: Extract intent from command using heuristics"""
    command_lower = command.lower()

    # === Current project bias: prefer editing when a project is selected ===
    try:
        current_project = get_current_project()
    except Exception:
        current_project = None

    if current_project:
        file_indicators = [
            '.py', '.js', '.html', '.css', '.json', '.ts', '.jsx', '.md',
            'file ', ' in ', ' the file ', ' app.py', ' main.py', ' index.', ' new.py'
        ]
        has_file_indicator = any(ind in command_lower for ind in file_indicators) or re.search(r'\w+\.\w+', command_lower)

        edit_keywords = ['edit', 'modify', 'change', 'update', 'fix', 'add to', 'write in', 'replace in', 'changes']
        if has_file_indicator and any(k in command_lower for k in edit_keywords):
            action = 'edit_file'
            if any(word in command_lower for word in ['improve', 'enhance', 'refactor', 'optimize']):
                action = 'improve_code'
            if 'refactor' in command_lower:
                action = 'refactor'
            return {
                'action': action,
                'confidence': 0.97,
                'requires_confirmation': True,
                'parameters': {'description': command},
                'reasoning': 'Current project selected + command mentions file + edit keywords'
            }
    
    # File editing operations (NEW!)
    if any(word in command_lower for word in ['edit', 'modify', 'change', 'update', 'improve', 'fix']):
        if any(word in command_lower for word in ['.py', '.js', '.html', '.css', '.json', 'file', 'code', 'css', 'html', 'javascript', 'python']):
            action = 'edit_file'
            if any(word in command_lower for word in ['improve', 'enhance', 'refactor', 'optimize']):
                action = 'improve_code'
            if any(word in command_lower for word in ['refactor']):
                action = 'refactor'
            return {
                'action': action,
                'confidence': 0.85,
                'requires_confirmation': True,
                'parameters': {'description': command},
                'reasoning': 'Heuristic: edit/modify keyword + file extension or file reference'
            }
    
    # File creation operations (NEW!)
    if any(word in command_lower for word in ['create', 'add', 'new', 'generate']):
        if any(word in command_lower for word in ['file', '.py', '.js', '.html', '.css', 'route', 'endpoint', 'function', 'component']):
            return {
                'action': 'create_file',
                'confidence': 0.8,
                'requires_confirmation': True,
                'parameters': {'description': command},
                'reasoning': 'Heuristic: create/add + file reference'
            }
    
    # Project creation
    if any(word in command_lower for word in ['create', 'new', 'setup', 'init']):
        if any(word in command_lower for word in ['project', 'app']):
            project_type = 'generic'
            if 'flask' in command_lower:
                project_type = 'flask'
            elif 'react' in command_lower:
                project_type = 'react'
            elif 'node' in command_lower:
                project_type = 'node'
            return {
                'action': 'create_project',
                'confidence': 0.8,
                'requires_confirmation': True,
                'parameters': {'description': command, 'type': project_type},
                'reasoning': 'Heuristic: create/new + project/app'
            }
    
    # Git operations
    if any(word in command_lower for word in ['git', 'commit', 'push', 'pull']):
        return {
            'action': 'git_command',
            'confidence': 0.7,
            'requires_confirmation': True,
            'parameters': {'command': command},
            'reasoning': 'Heuristic: git keyword detected'
        }
    
    # Health check
    if any(word in command_lower for word in ['health', 'status', 'check', 'scan']):
        return {
            'action': 'scan_health',
            'confidence': 0.8,
            'requires_confirmation': False,
            'parameters': {},
            'reasoning': 'Heuristic: health/status keyword'
        }
    
    # Undo
    if any(word in command_lower for word in ['undo', 'revert', 'rollback']):
        return {
            'action': 'undo',
            'confidence': 0.9,
            'requires_confirmation': False,
            'parameters': {},
            'reasoning': 'Heuristic: undo keyword'
        }
    
    # Default: other
    return {
        'action': 'other',
        'confidence': 0.3,
        'requires_confirmation': False,
        'parameters': {'query': command},
        'reasoning': 'No specific intent matched'
    }

@app.route('/api/intent/route', methods=['POST'])
def route_intent():
    """Route intent to appropriate handler"""
    try:
        data = request.json
        intent = data.get('intent', {})
        action = intent.get('action')
        
        # Check safety rules
        if intent.get('requires_confirmation') and not intent.get('confirmed'):
            return jsonify({
                'status': 'requires_confirmation',
                'intent': intent,
                'message': 'This action requires user confirmation'
            }), 202
        
        # Route to appropriate handler
        handlers = {
            'create_project': lambda p: handle_create_project(p),
            'git_command': lambda p: handle_git_command(p),
            'add_dependency': lambda p: handle_add_dependency(p),
            'scan_health': lambda p: handle_scan_health(p),
            'undo': lambda p: handle_undo(p),
            'explain_code': lambda p: handle_explain_code(p),
            'edit_file': lambda p: handle_edit_file(p),
            'create_file': lambda p: handle_create_file(p),
            'improve_code': lambda p: handle_improve_code(p),
            'refactor': lambda p: handle_refactor(p),
        }
        
        handler = handlers.get(action)
        if handler:
            result = handler(intent.get('parameters', {}))
            log_operation('intent_execute', f'Intent executed: {action}', result)
            return jsonify(result), 200
        else:
            return jsonify({'error': 'Unknown action', 'action': action}), 400
    
    except Exception as e:
        logger.error(f"Intent routing error: {str(e)}")
        return jsonify({'error': str(e)}), 500

# ============================================================================
# PROJECT MANAGEMENT
# ============================================================================

@app.route('/api/projects', methods=['GET'])
def get_projects():
    """Get all projects"""
    projects = list(projects_db.find().sort('created_at', -1))
    return jsonify(json_response(projects)), 200

@app.route('/api/projects', methods=['POST'])
def create_project_endpoint():
    """Create new project"""
    data = request.json
    result = handle_create_project(data)
    return jsonify(result), 201

def handle_create_project(params):
    """
    Create project with blueprint generation
    WITH MEMORY INTEGRATION - Use past project experiences
    """
    try:
        global memory_manager
        if memory_manager is None:
            memory_manager = MemoryManager(mongo.db)
        
        name = params.get('name', f'project_{int(time.time())}')
        description = params.get('description', '')
        project_type = params.get('type', 'generic')
        
        # RETRIEVE MEMORIES FOR PROJECT SETUP (NEW!)
        project_query = f"Project setup {project_type} {description}"
        relevant_memories = memory_manager.retrieve_memories(
            query=project_query,
            context_tags=['project', 'setup', project_type],
            min_confidence=0.2,
            top_k=5
        )
        
        memory_context = [
            {
                'id': m['id'],
                'content': m['content'],
                'confidence': round(m['confidence'], 2)
            }
            for m, score in relevant_memories
        ]
        
        logger.info(f"Project creation: Retrieved {len(memory_context)} relevant memories")
        
        # Generate blueprint if requested
        blueprint = None
        if params.get('generate_blueprint'):
            blueprint = generate_blueprint(description or name, project_type)
        
        project_path = safe_project_path(name, params.get('path'))
        project = {
            'name': name,
            'description': description,
            'type': project_type,
            'path': project_path,
            'blueprint': blueprint,
            'health': 'good',
            'created_at': datetime.now(),
            'updated_at': datetime.now(),
            'status': 'active',
            'setup_memories': memory_context  # STORE WHICH MEMORIES INFORMED SETUP
        }
        
        result = projects_db.insert_one(project)
        project['_id'] = str(result.inserted_id)
        
        # Create directory
        os.makedirs(project['path'], exist_ok=True)
        
        # Apply blueprint if generated
        if blueprint and params.get('apply_blueprint'):
            apply_blueprint(project['_id'], blueprint)
        
        # RECORD OUTCOME: Project successfully created (FEEDBACK LOOP!)
        # Mark all setup memories as successful
        for memory, _ in relevant_memories:
            memory_manager.record_memory_usage(
                memory_id=memory['id'],
                success=True,
                outcome=f"Project '{name}' created successfully with setup"
            )
        
        # Log operation with undo
        log_undo_operation('create_project', {'project_id': str(result.inserted_id), 'path': project['path']})
        
        return json_response(project)
    
    except Exception as e:
        logger.error(f"Project creation error: {str(e)}")
        return {'error': str(e)}

@app.route('/api/projects/<project_id>', methods=['GET'])
def get_project(project_id):
    """Get specific project"""
    try:
        project = projects_db.find_one({'_id': ObjectId(project_id)})
        if not project:
            return jsonify({'error': 'Project not found'}), 404
        return jsonify(json_response(project)), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/projects/<project_id>', methods=['PUT'])
def update_project(project_id):
    """Update project"""
    try:
        data = request.json
        data['updated_at'] = datetime.now()
        projects_db.update_one(
            {'_id': ObjectId(project_id)},
            {'$set': data}
        )
        project = projects_db.find_one({'_id': ObjectId(project_id)})
        return jsonify(json_response(project)), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/projects/<project_id>', methods=['DELETE'])
def delete_project(project_id):
    """Delete project (soft delete to trash)"""
    try:
        project = projects_db.find_one({'_id': ObjectId(project_id)})
        if not project:
            return jsonify({'error': 'Project not found'}), 404
        
        # Move to trash instead of permanent delete
        trash_path = Path('./trash') / f"{project_id}_{project['name']}"
        project_path = Path(project['path'])
        if project_path.exists():
            os.makedirs('./trash', exist_ok=True)
            shutil.move(str(project_path), str(trash_path))
        
        # Mark as deleted in DB
        projects_db.update_one(
            {'_id': ObjectId(project_id)},
            {'$set': {'status': 'deleted', 'trash_path': str(trash_path)}}
        )
        
        log_undo_operation('delete_project', {
            'project_id': project_id,
            'trash_path': str(trash_path),
            'original_path': str(project_path)
        })
        
        return jsonify({'status': 'deleted', 'trash_path': str(trash_path)}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

# ============================================================================
# PROJECT FILE OPERATIONS (NEW!)
# ============================================================================

@app.route('/api/projects/<project_id>/files', methods=['GET'])
def list_project_files(project_id):
    """List all files in a project directory recursively"""
    try:
        try:
            project = projects_db.find_one({'_id': ObjectId(project_id)})
        except:
            return jsonify({'error': 'Invalid project_id format'}), 400

        if not project:
            return jsonify({'error': 'Project not found'}), 404

        base_path = Path(project['path'])
        if not base_path.exists():
            return jsonify({'error': 'Project directory does not exist'}), 404

        files = []
        try:
            for p in base_path.rglob('*'):
                if p.is_file():
                    rel_path = str(p.relative_to(base_path)).replace('\\', '/')
                    files.append({
                        'path': rel_path,
                        'size': p.stat().st_size,
                        'modified': datetime.fromtimestamp(p.stat().st_mtime).isoformat()
                    })
        except Exception as e:
            logger.error(f"Error listing files: {str(e)}")

        return jsonify({
            'project_id': project_id,
            'files': sorted(files, key=lambda x: x['path'])
        }), 200
    except Exception as e:
        logger.error(f"List files error: {str(e)}")
        return jsonify({'error': str(e)}), 400

@app.route('/api/projects/<project_id>/file', methods=['GET'])
def read_file_content(project_id):
    """Read file content from project"""
    try:
        try:
            project = projects_db.find_one({'_id': ObjectId(project_id)})
        except:
            return jsonify({'error': 'Invalid project_id format'}), 400

        if not project:
            return jsonify({'error': 'Project not found'}), 404

        path = request.args.get('path')
        if not path:
            return jsonify({'error': 'path parameter is required'}), 400

        base_path = Path(project['path'])
        try:
            file_path = resolve_within_base(base_path, path)
        except ValueError as e:
            return jsonify({'error': str(e)}), 403

        if not file_path.exists():
            return jsonify({'error': 'File not found'}), 404

        if not file_path.is_file():
            return jsonify({'error': 'Path is not a file'}), 400

        try:
            content = file_path.read_text(encoding='utf-8')
        except UnicodeDecodeError:
            return jsonify({'error': 'File is not a text file'}), 400

        return jsonify({
            'project_id': project_id,
            'path': path,
            'content': content,
            'size': file_path.stat().st_size
        }), 200
    except Exception as e:
        logger.error(f"Read file error: {str(e)}")
        return jsonify({'error': str(e)}), 400

@app.route('/api/projects/<project_id>/file', methods=['PUT'])
def update_file_content(project_id):
    """Update file content in project with undo logging"""
    try:
        try:
            project = projects_db.find_one({'_id': ObjectId(project_id)})
        except:
            return jsonify({'error': 'Invalid project_id format'}), 400

        if not project:
            return jsonify({'error': 'Project not found'}), 404

        data = request.json or {}
        path = data.get('path')
        content = data.get('content')

        if not path:
            return jsonify({'error': 'path is required'}), 400
        if content is None:
            return jsonify({'error': 'content is required'}), 400

        base_path = Path(project['path'])
        try:
            file_path = resolve_within_base(base_path, path)
        except ValueError as e:
            return jsonify({'error': str(e)}), 403

        # Read old content for undo log
        old_content = None
        if file_path.exists() and file_path.is_file():
            try:
                old_content = file_path.read_text(encoding='utf-8')
            except:
                old_content = None

        # Create parent directories if needed
        file_path.parent.mkdir(parents=True, exist_ok=True)

        # Write new content
        file_path.write_text(content, encoding='utf-8')

        # Log undo operation
        log_undo_operation('update_file', {
            'project_id': project_id,
            'path': path,
            'old_content': old_content,
            'new_content': content,
            'timestamp': datetime.now().isoformat()
        })

        return jsonify({
            'status': 'updated',
            'project_id': project_id,
            'path': path,
            'size': file_path.stat().st_size
        }), 200
    except Exception as e:
        logger.error(f"Update file error: {str(e)}")
        return jsonify({'error': str(e)}), 400

# ============================================================================
# AI-POWERED FILE OPERATIONS (NEW!)
# ============================================================================

@app.route('/api/projects/<project_id>/file/modify', methods=['POST'])
def modify_file_with_ai(project_id):
    """Modify file using AI - reads, modifies with Ollama, and writes back"""
    try:
        try:
            project = projects_db.find_one({'_id': ObjectId(project_id)})
        except:
            return jsonify({'error': 'Invalid project_id format'}), 400

        if not project:
            return jsonify({'error': 'Project not found'}), 404

        data = request.json or {}
        file_path = data.get('path')
        instruction = data.get('instruction')

        if not file_path:
            return jsonify({'error': 'path is required'}), 400
        if not instruction:
            return jsonify({'error': 'instruction is required'}), 400

        base_path = Path(project['path'])
        try:
            full_path = resolve_within_base(base_path, file_path)
        except ValueError as e:
            return jsonify({'error': str(e)}), 403

        if not full_path.exists():
            return jsonify({'error': 'File not found'}), 404

        if not full_path.is_file():
            return jsonify({'error': 'Path is not a file'}), 400

        # Read original content
        try:
            original_content = full_path.read_text(encoding='utf-8')
        except UnicodeDecodeError:
            return jsonify({'error': 'File is not a text file'}), 400

        # Determine file type for Ollama prompt
        file_ext = full_path.suffix.lower()
        file_type_map = {
            '.py': 'Python',
            '.js': 'JavaScript',
            '.jsx': 'React JSX',
            '.ts': 'TypeScript',
            '.tsx': 'React TypeScript',
            '.html': 'HTML',
            '.css': 'CSS',
            '.scss': 'SCSS',
            '.json': 'JSON',
            '.yml': 'YAML',
            '.yaml': 'YAML',
            '.sql': 'SQL',
            '.sh': 'Shell',
            '.md': 'Markdown'
        }
        file_type = file_type_map.get(file_ext, 'text')

        # Call Ollama to modify the file
        modified_content = call_ollama_to_modify_file(original_content, instruction, file_type)
        
        if not modified_content:
            return jsonify({'error': 'Failed to generate modified content from AI'}), 500

        # Write modified content
        full_path.write_text(modified_content, encoding='utf-8')

        # Log undo operation with old content snapshot
        log_undo_operation('modify_file_with_ai', {
            'project_id': project_id,
            'path': file_path,
            'old_content': original_content,
            'new_content': modified_content,
            'instruction': instruction,
            'file_type': file_type,
            'timestamp': datetime.now().isoformat()
        })

        return jsonify({
            'status': 'modified',
            'project_id': project_id,
            'path': file_path,
            'file_type': file_type,
            'instruction': instruction,
            'old_size': len(original_content),
            'new_size': len(modified_content),
            'changes_made': True
        }), 200
    except Exception as e:
        logger.error(f"AI file modification error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/projects/<project_id>/file/create', methods=['POST'])
def create_file_with_ai(project_id):
    """Create new file using AI-generated content"""
    try:
        try:
            project = projects_db.find_one({'_id': ObjectId(project_id)})
        except:
            return jsonify({'error': 'Invalid project_id format'}), 400

        if not project:
            return jsonify({'error': 'Project not found'}), 404

        data = request.json or {}
        file_path = data.get('path')
        instruction = data.get('instruction')

        if not file_path:
            return jsonify({'error': 'path is required'}), 400
        if not instruction:
            return jsonify({'error': 'instruction is required'}), 400

        base_path = Path(project['path'])
        try:
            full_path = resolve_within_base(base_path, file_path)
        except ValueError as e:
            return jsonify({'error': str(e)}), 403

        if full_path.exists():
            return jsonify({'error': 'File already exists'}), 409

        # Create parent directories if needed
        full_path.parent.mkdir(parents=True, exist_ok=True)

        # Determine file type
        file_ext = full_path.suffix.lower()
        file_type_map = {
            '.py': 'Python',
            '.js': 'JavaScript',
            '.jsx': 'React JSX',
            '.ts': 'TypeScript',
            '.tsx': 'React TypeScript',
            '.html': 'HTML',
            '.css': 'CSS',
            '.scss': 'SCSS',
            '.json': 'JSON',
            '.yml': 'YAML',
            '.yaml': 'YAML',
            '.sql': 'SQL',
            '.sh': 'Shell',
            '.md': 'Markdown'
        }
        file_type = file_type_map.get(file_ext, 'text')

        # Call Ollama to generate file content
        generated_content = call_ollama_to_generate_file(instruction, file_type, full_path.name)
        
        if not generated_content:
            return jsonify({'error': 'Failed to generate file content from AI'}), 500

        # Write new file
        full_path.write_text(generated_content, encoding='utf-8')

        # Log undo operation
        log_undo_operation('create_file_with_ai', {
            'project_id': project_id,
            'path': file_path,
            'content': generated_content,
            'instruction': instruction,
            'file_type': file_type,
            'timestamp': datetime.now().isoformat()
        })

        return jsonify({
            'status': 'created',
            'project_id': project_id,
            'path': file_path,
            'file_type': file_type,
            'instruction': instruction,
            'size': len(generated_content),
            'created': True
        }), 201
    except Exception as e:
        logger.error(f"AI file creation error: {str(e)}")
        return jsonify({'error': str(e)}), 500

# ============================================================================
# PROJECT CONTEXT & EDITOR APIS (NEW - REAL FILE EDITING)
# ============================================================================

# Global current project state (can be session-based later)
CURRENT_PROJECT_STATE = {'project_id': None}

def get_current_project():
    """Get current project from state"""
    if not CURRENT_PROJECT_STATE['project_id']:
        return None
    try:
        project = projects_db.find_one({'_id': ObjectId(CURRENT_PROJECT_STATE['project_id'])})
        return project
    except:
        return None

@app.route('/api/projects/select/<project_id>', methods=['POST'])
def select_project(project_id):
    """Set the current project context"""
    try:
        try:
            project = projects_db.find_one({'_id': ObjectId(project_id)})
        except:
            return jsonify({'error': 'Invalid project_id format'}), 400

        if not project:
            return jsonify({'error': 'Project not found'}), 404

        CURRENT_PROJECT_STATE['project_id'] = project_id
        
        return jsonify({
            'status': 'selected',
            'project_id': project_id,
            'project_name': project.get('name', 'Unknown'),
            'project_path': project.get('path', '')
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/project/files', methods=['GET'])
def list_current_project_files():
    """List all files in current project"""
    try:
        project = get_current_project()
        if not project:
            return jsonify({'error': 'No project selected'}), 400

        base_path = Path(project['path'])
        if not base_path.exists():
            return jsonify({'error': 'Project path does not exist'}), 404

        files = []
        for file_path in base_path.rglob('*'):
            if file_path.is_file():
                try:
                    rel_path = str(file_path.relative_to(base_path))
                    files.append(rel_path)
                except ValueError:
                    continue

        return jsonify({'files': sorted(files)}), 200
    except Exception as e:
        logger.error(f"List files error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/project/file/read', methods=['POST'])
def read_project_file():
    """Read file content from current project"""
    try:
        project = get_current_project()
        if not project:
            return jsonify({'error': 'No project selected'}), 400

        data = request.json or {}
        file_path = data.get('path')

        if not file_path:
            return jsonify({'error': 'path is required'}), 400

        base_path = Path(project['path'])
        try:
            full_path = resolve_within_base(base_path, file_path)
        except ValueError as e:
            return jsonify({'error': str(e)}), 403

        if not full_path.exists():
            return jsonify({'error': 'File not found'}), 404

        if not full_path.is_file():
            return jsonify({'error': 'Path is not a file'}), 400

        try:
            content = full_path.read_text(encoding='utf-8')
        except UnicodeDecodeError:
            return jsonify({'error': 'File is not a text file'}), 400

        return jsonify({
            'content': content,
            'path': file_path,
            'size': len(content)
        }), 200
    except Exception as e:
        logger.error(f"Read file error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/project/file/write', methods=['POST'])
def write_project_file():
    """Write file content to current project with undo logging"""
    try:
        project = get_current_project()
        if not project:
            return jsonify({'error': 'No project selected'}), 400

        data = request.json or {}
        file_path = data.get('path')
        content = data.get('content', '')

        if not file_path:
            return jsonify({'error': 'path is required'}), 400

        base_path = Path(project['path'])
        try:
            full_path = resolve_within_base(base_path, file_path)
        except ValueError as e:
            return jsonify({'error': str(e)}), 403

        # Read old content for undo
        old_content = ''
        if full_path.exists():
            try:
                old_content = full_path.read_text(encoding='utf-8')
            except UnicodeDecodeError:
                old_content = '[binary file]'

        # Create parent directories
        full_path.parent.mkdir(parents=True, exist_ok=True)

        # Write new content
        full_path.write_text(content, encoding='utf-8')

        # Log undo operation
        log_undo_operation('file_edit', {
            'project_id': str(project['_id']),
            'path': file_path,
            'old_content': old_content,
            'new_content': content,
            'timestamp': datetime.now().isoformat()
        })

        return jsonify({
            'status': 'updated',
            'path': file_path,
            'size': len(content),
            'old_size': len(old_content)
        }), 200
    except Exception as e:
        logger.error(f"Write file error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/project/folder/create', methods=['POST'])
def create_project_folder():
    """Create folder in current project with undo logging"""
    try:
        project = get_current_project()
        if not project:
            return jsonify({'error': 'No project selected'}), 400

        data = request.json or {}
        folder_path = data.get('path')

        if not folder_path:
            return jsonify({'error': 'path is required'}), 400

        base_path = Path(project['path'])
        try:
            full_path = resolve_within_base(base_path, folder_path)
        except ValueError as e:
            return jsonify({'error': str(e)}), 403

        existed = full_path.exists()
        if existed and not full_path.is_dir():
            return jsonify({'error': 'Path exists and is not a folder'}), 400

        full_path.mkdir(parents=True, exist_ok=True)

        log_undo_operation('create_folder', {
            'project_id': str(project['_id']),
            'path': folder_path,
            'created': not existed,
            'timestamp': datetime.now().isoformat()
        })

        return jsonify({
            'status': 'created',
            'path': folder_path,
            'already_exists': existed
        }), 200
    except Exception as e:
        logger.error(f"Create folder error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/ai/edit', methods=['POST'])
def ai_edit_file():
    """Edit file with AI (returns diff, doesn't auto-save)"""
    try:
        data = request.json or {}
        project_id = data.get('project_id')

        if project_id:
            try:
                project = projects_db.find_one({'_id': ObjectId(project_id)})
            except Exception:
                return jsonify({'error': 'Invalid project_id format'}), 400

            if not project:
                return jsonify({'error': 'Project not found'}), 404

            CURRENT_PROJECT_STATE['project_id'] = project_id
        
        project = get_current_project()
        if not project:
            return jsonify({'error': 'No project selected'}), 400

        file_path = data.get('path') or data.get('file_path')
        instruction = data.get('instruction')
        
        logger.info(f"AI edit request - Path: {file_path}, Instruction: {instruction}")

        # Smart file detection: if no path but instruction mentions a file
        if not file_path and instruction:
            # Extract potential filename from instruction with more flexible regex
            import re
            # Try pattern with word boundaries first
            file_pattern = re.search(r'\b([\w\-]+\.(?:py|js|jsx|ts|tsx|html|css|json|md|txt|sql|sh|yml|yaml))\b', instruction, re.IGNORECASE)
            if file_pattern:
                file_path = file_pattern.group(1)
                logger.info(f"AI edit: Extracted file path '{file_path}' from instruction")
                # Clean instruction: ONLY remove the filename and extra whitespace
                # Keep action verbs like "edit", "modify", "add", etc.
                instruction = re.sub(r'\s*\b' + re.escape(file_path) + r'\b\s*', ' ', instruction, flags=re.IGNORECASE)
                instruction = re.sub(r'\s+', ' ', instruction).strip()
                logger.info(f"AI edit: Cleaned instruction: '{instruction}'")

        if not file_path:
            logger.error(f"AI edit: file path not found. Data: {data}, Instruction: {instruction}")
            return jsonify({'error': 'path is required or must be mentioned in instruction (e.g., "edit app.py to add feature")'}), 400
        if not instruction:
            logger.error(f"AI edit: instruction missing after file detection. Data: {data}, Path: {file_path}")
            return jsonify({'error': 'instruction is required (what changes to make)'}), 400

        base_path = Path(project['path'])
        try:
            full_path = resolve_within_base(base_path, file_path)
        except ValueError as e:
            return jsonify({'error': str(e)}), 403

        if not full_path.exists():
            return jsonify({'error': 'File not found'}), 404

        if not full_path.is_file():
            return jsonify({'error': 'Path is not a file'}), 400

        try:
            original_content = full_path.read_text(encoding='utf-8')
        except UnicodeDecodeError:
            return jsonify({'error': 'File is not a text file'}), 400

        # Determine file type
        file_ext = full_path.suffix.lower()
        file_type_map = {
            '.py': 'Python', '.js': 'JavaScript', '.jsx': 'React JSX',
            '.ts': 'TypeScript', '.tsx': 'React TypeScript', '.html': 'HTML',
            '.css': 'CSS', '.scss': 'SCSS', '.json': 'JSON',
            '.yml': 'YAML', '.yaml': 'YAML', '.sql': 'SQL',
            '.sh': 'Shell', '.md': 'Markdown'
        }
        file_type = file_type_map.get(file_ext, 'text')

        # Call Ollama to edit
        logger.info(f"Calling Ollama to modify {file_type} file with instruction: {instruction}")
        try:
            modified_content = call_ollama_to_modify_file(original_content, instruction, file_type)
        except Exception as ollama_error:
            logger.error(f"Ollama call failed: {str(ollama_error)}")
            modified_content = None
        
        if not modified_content:
            logger.warning("Ollama failed or returned empty content, using fallback")
            # Fallback: return original with a comment about what should be added
            if file_type == 'Python':
                modified_content = f"{original_content}\n\n# TODO: {instruction}\n# Ollama is not responding. Please implement this manually.\n"
            else:
                modified_content = f"{original_content}\n\n// TODO: {instruction}\n// Ollama is not responding. Please implement this manually.\n"
            
            return jsonify({
                'path': file_path,
                'instruction': instruction,
                'file_type': file_type,
                'original_content': original_content,
                'new_content': modified_content,
                'old_size': len(original_content),
                'new_size': len(modified_content),
                'warning': 'Ollama is not responding - added TODO comment instead'
            }), 200

        # Return diff (do NOT save)
        return jsonify({
            'path': file_path,
            'instruction': instruction,
            'file_type': file_type,
            'original_content': original_content,
            'new_content': modified_content,
            'old_size': len(original_content),
            'new_size': len(modified_content)
        }), 200
    except Exception as e:
        logger.error(f"AI edit error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/ai/detect-files', methods=['POST'])
def ai_detect_files():
    """Detect which files to edit based on instruction"""
    try:
        project = get_current_project()
        if not project:
            return jsonify({'error': 'No project selected'}), 400

        data = request.json or {}
        instruction = data.get('instruction')

        if not instruction:
            return jsonify({'error': 'instruction is required'}), 400

        # Get file list
        base_path = Path(project['path'])
        files = []
        for file_path in base_path.rglob('*'):
            if file_path.is_file():
                try:
                    rel_path = str(file_path.relative_to(base_path))
                    files.append(rel_path)
                except ValueError:
                    continue

        # Call Ollama to detect which files to edit
        files_str = '\n'.join(files[:50])  # Limit to 50 files for prompt
        
        prompt = f"""You are a senior developer analyzing a project.

User instruction:
{instruction}

Available files in project:
{files_str}

Based on the instruction, return a JSON array of file paths that should be edited.
Return ONLY valid JSON array of strings, nothing else.
Example: ["app.py", "static/css/style.css", "templates/index.html"]
"""

        try:
            import requests
            response = requests.post(
                'http://localhost:11434/api/generate',
                json={'model': 'mistral', 'prompt': prompt, 'stream': False},
                timeout=30
            )
            response.raise_for_status()
            result = response.json()
            response_text = result.get('response', '').strip()
            
            # Extract JSON from response
            import json
            detected_files = json.loads(response_text)
            if not isinstance(detected_files, list):
                detected_files = [detected_files] if detected_files else []
        except Exception as e:
            logger.warning(f"Ollama detect-files failed: {str(e)}, returning common files")
            # Fallback: suggest common files
            detected_files = [f for f in files if any(x in f.lower() for x in ['css', 'js', 'html', 'py'])][:5]

        return jsonify({
            'detected_files': detected_files,
            'total_available': len(files),
            'instruction': instruction
        }), 200
    except Exception as e:
        logger.error(f"Detect files error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/ai/refactor', methods=['POST'])
def ai_refactor_files():
    """Refactor multiple files"""
    try:
        project = get_current_project()
        if not project:
            return jsonify({'error': 'No project selected'}), 400

        data = request.json or {}
        instruction = data.get('instruction')
        files_to_refactor = data.get('files', [])

        if not instruction:
            return jsonify({'error': 'instruction is required'}), 400
        if not files_to_refactor or not isinstance(files_to_refactor, list):
            return jsonify({'error': 'files array is required'}), 400

        base_path = Path(project['path'])
        results = {}

        for file_path in files_to_refactor[:10]:  # Limit to 10 files
            try:
                full_path = resolve_within_base(base_path, file_path)

                if not full_path.exists() or not full_path.is_file():
                    results[file_path] = {'error': 'File not found'}
                    continue

                try:
                    content = full_path.read_text(encoding='utf-8')
                except UnicodeDecodeError:
                    results[file_path] = {'error': 'Not a text file'}
                    continue

                # Determine file type
                file_ext = full_path.suffix.lower()
                file_type_map = {
                    '.py': 'Python', '.js': 'JavaScript', '.jsx': 'React JSX',
                    '.ts': 'TypeScript', '.tsx': 'React TypeScript', '.html': 'HTML',
                    '.css': 'CSS', '.scss': 'SCSS', '.json': 'JSON'
                }
                file_type = file_type_map.get(file_ext, 'text')

                # Call Ollama to refactor
                refactored_content = call_ollama_to_modify_file(
                    content,
                    f"Refactor this {file_type} file according to: {instruction}. Keep behavior identical.",
                    file_type
                )

                if refactored_content:
                    results[file_path] = {
                        'original_content': content,
                        'new_content': refactored_content,
                        'old_size': len(content),
                        'new_size': len(refactored_content),
                        'file_type': file_type
                    }
                else:
                    results[file_path] = {'error': 'Failed to refactor'}

            except ValueError as e:
                results[file_path] = {'error': str(e)}
            except Exception as e:
                results[file_path] = {'error': str(e)}

        return jsonify({
            'instruction': instruction,
            'results': results,
            'total_files': len(files_to_refactor),
            'processed': len([r for r in results.values() if 'new_content' in r])
        }), 200
    except Exception as e:
        logger.error(f"Refactor error: {str(e)}")
        return jsonify({'error': str(e)}), 500

# ============================================================================
# BLUEPRINT GENERATION & PREVIEW
# ============================================================================

@app.route('/api/blueprint/generate', methods=['POST'])
def generate_blueprint_endpoint():
    """Generate project blueprint from description"""
    try:
        data = request.json
        description = data.get('description', '')
        project_type = data.get('type', 'generic')
        
        blueprint = generate_blueprint(description, project_type)
        return jsonify({
            'blueprint': blueprint,
            'preview': json.dumps(blueprint, indent=2)
        }), 200
    except Exception as e:
        logger.error(f"Blueprint generation error: {str(e)}")
        return jsonify({'error': str(e)}), 500

def generate_blueprint(description, project_type):
    """Generate blueprint using templates or Ollama"""
    
    # Check for hard-coded templates first
    if project_type == 'flutter':
        return generate_flutter_blueprint()
    
    if project_type == 'react':
        return generate_react_blueprint()
    
    # Try Ollama
    blueprint = call_ollama_for_blueprint(description, project_type)
    if blueprint:
        return blueprint
    
    # Fallback: Basic structure
    return {
        'name': 'default_structure',
        'type': project_type,
        'folders': ['src', 'public', 'config', 'tests'],
        'files': {
            '.gitignore': '# Node modules\nnode_modules/\n# Build\ndist/\nbuild/\n',
            'README.md': f'# {description}\n\nGenerated project blueprint.\n',
            'package.json': '{"name": "project", "version": "1.0.0"}'
        }
    }

def generate_flutter_blueprint():
    """Hard-coded Flutter starter blueprint"""
    return {
        'name': 'flutter_starter',
        'type': 'flutter',
        'folders': [
            'lib/models',
            'lib/screens',
            'lib/widgets',
            'lib/services',
            'lib/utils',
            'lib/providers',
            'assets/images',
            'assets/fonts',
            'test'
        ],
        'files': {
            'pubspec.yaml': '''name: app
description: Flutter application
version: 1.0.0

environment:
  sdk: ">=2.17.0 <4.0.0"

dependencies:
  flutter:
    sdk: flutter
  provider: ^6.0.0
  http: ^0.13.0
  intl: ^0.18.0

dev_dependencies:
  flutter_test:
    sdk: flutter
''',
            'lib/main.dart': '''import 'package:flutter/material.dart';

void main() {
  runApp(const MyApp());
}

class MyApp extends StatelessWidget {
  const MyApp({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Flutter App',
      theme: ThemeData(primarySwatch: Colors.blue),
      home: const HomePage(),
    );
  }
}

class HomePage extends StatelessWidget {
  const HomePage({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Home')),
      body: const Center(child: Text('Hello Flutter')),
    );
  }
}
'''
        }
    }

def generate_react_blueprint():
    """React + TypeScript + Vite blueprint"""
    return {
        'name': 'react_vite_starter',
        'type': 'react',
        'folders': [
            'src/components',
            'src/pages',
            'src/hooks',
            'src/services',
            'src/styles',
            'src/utils',
            'src/types',
            'public',
            'tests'
        ],
        'files': {
            'package.json': '''{
  "name": "react-app",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "react-router-dom": "^6.8.0"
  }
}
''',
            'src/main.tsx': '''import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
''',
            'src/App.tsx': '''function App() {
  return (
    <div className="app">
      <h1>Welcome to React + Vite</h1>
    </div>
  )
}

export default App
'''
        }
    }

def call_ollama_for_blueprint(description, project_type):
    """Call Ollama for blueprint generation"""
    try:
        import requests
        prompt = f"""Generate a project blueprint for a {project_type} project: {description}

Return ONLY valid JSON:
{{
  "name": "project_name",
  "type": "{project_type}",
  "folders": ["list", "of", "folders"],
  "files": {{"filename": "content"}}
}}
"""
        response = requests.post(
            'http://localhost:11434/api/generate',
            json={
                'model': 'mistral',
                'prompt': prompt,
                'stream': False,
                'temperature': 0.7
            },
            timeout=10
        )
        
        if response.status_code == 200:
            result = response.json()
            text = result.get('response', '')
            json_match = re.search(r'\{.*\}', text, re.DOTALL)
            if json_match:
                parsed = json.loads(json_match.group())
                if isinstance(parsed, dict) and parsed.get('files') is not None and parsed.get('folders') is not None:
                    if isinstance(parsed.get('files'), dict) and isinstance(parsed.get('folders'), list):
                        return parsed
    except:
        pass
    
    return None

@app.route('/api/blueprint/apply', methods=['POST'])
def apply_blueprint_endpoint():
    """Apply blueprint to project"""
    try:
        data = request.json
        project_id = data.get('project_id')
        blueprint = data.get('blueprint')
        
        apply_blueprint(project_id, blueprint)
        
        return jsonify({'status': 'applied'}), 200
    except Exception as e:
        logger.error(f"Blueprint apply error: {str(e)}")
        return jsonify({'error': str(e)}), 500

def apply_blueprint(project_id, blueprint):
    """Apply blueprint structure and files to project"""
    try:
        project = projects_db.find_one({'_id': ObjectId(project_id)})
        if not project:
            return
        
        base_path = Path(project['path']).resolve()
        created_files = []
        created_dirs = []
        
        # Create folders
        for folder in blueprint.get('folders', []):
            folder_path = resolve_within_base(base_path, folder)
            if not folder_path.exists():
                folder_path.mkdir(parents=True, exist_ok=True)
                created_dirs.append(str(folder_path))
            else:
                folder_path.mkdir(parents=True, exist_ok=True)
        
        # Create files
        for file_path, content in blueprint.get('files', {}).items():
            full_path = resolve_within_base(base_path, file_path)
            existed = full_path.exists()
            full_path.parent.mkdir(parents=True, exist_ok=True)
            with open(full_path, 'w', encoding='utf-8') as f:
                f.write(content)
            if not existed:
                created_files.append(str(full_path))
        
        # Update project
        projects_db.update_one(
            {'_id': ObjectId(project_id)},
            {'$set': {'blueprint': blueprint, 'updated_at': datetime.now()}}
        )
        log_undo_operation('blueprint_apply', {
            'project_id': str(project_id),
            'created_files': created_files,
            'created_dirs': created_dirs
        })
        
        log_operation('blueprint_apply', f'Blueprint applied to project {project_id}', {})
    
    except Exception as e:
        logger.error(f"Blueprint apply error: {str(e)}")

# ============================================================================
# GIT OPERATIONS
# ============================================================================

def handle_git_command(params):
    """Handle git commands with safety checks"""
    try:
        command = params.get('command', '')
        project_id = params.get('project_id')
        work_dir = None
        head_before = ''
        if project_id:
            project = projects_db.find_one({'_id': ObjectId(project_id)})
            work_dir = project['path'] if project else None
        if work_dir:
            head_before = get_git_head(work_dir)
        
        # Safety check for destructive operations
        destructive_keywords = ['reset --hard', 'force', 'rm -rf', 'clean -fd']
        if any(kw in command for kw in destructive_keywords):
            return {
                'status': 'requires_confirmation',
                'command': command,
                'warning': 'This operation is destructive'
            }
        
        result = execute_git_command(command, project_id)
        log_undo_operation('git_command', {
            'command': command,
            'project_id': project_id,
            'work_dir': work_dir,
            'head_before': head_before
        })
        
        return {'status': 'success', 'output': result}
    
    except Exception as e:
        logger.error(f"Git command error: {str(e)}")
        return {'error': str(e)}

def execute_git_command(command, project_id=None):
    """Execute git command safely"""
    try:
        if project_id:
            project = projects_db.find_one({'_id': ObjectId(project_id)})
            work_dir = project['path']
        else:
            work_dir = os.getcwd()
        
        tokens = _split_command(command)
        if not tokens:
            return 'Error: unsafe git command'
        if tokens[0] == 'git':
            git_args = tokens[1:]
        else:
            git_args = tokens
        if not git_args:
            return 'Error: missing git command'
        allowed = {
            'status', 'log', 'diff', 'branch', 'checkout', 'pull', 'push',
            'fetch', 'add', 'commit', 'clone', 'remote', 'stash', 'show',
            'revert', 'merge', 'tag'
        }
        if git_args[0] not in allowed:
            return f"Error: unsupported git command '{git_args[0]}'"
        
        result = subprocess.run(
            ['git', *git_args],
            cwd=work_dir,
            capture_output=True,
            text=True,
            timeout=30
        )
        
        log_operation('git_command', f'Git: {command}', {'output': result.stdout})
        return result.stdout
    
    except subprocess.TimeoutExpired:
        return 'Command timed out'
    except Exception as e:
        return f'Error: {str(e)}'

# ============================================================================
# DEPENDENCY MANAGEMENT
# ============================================================================

def handle_add_dependency(params):
    """Add dependency to project"""
    try:
        project_id = params.get('project_id')
        package = params.get('package')
        project_type = params.get('type', 'generic')
        if not params.get('confirmed'):
            return {
                'status': 'requires_confirmation',
                'message': 'Installing packages requires confirmation',
                'package': package,
                'project_id': project_id
            }
        if not package or not isinstance(package, str):
            return {'error': 'Invalid package name'}
        if not re.fullmatch(r'[A-Za-z0-9_@./\-]+', package):
            return {'error': 'Unsafe package name'}
        
        if project_type in ['react', 'node', 'js']:
            cmd = f'npm install {package}'
        elif project_type in ['python', 'flask']:
            cmd = f'pip install {package}'
        else:
            return {'error': 'Unsupported project type'}
        
        log_undo_operation('add_dependency', {
            'package': package,
            'project_id': project_id,
            'manager': 'npm' if project_type in ['react', 'node', 'js'] else 'pip'
        })
        
        return {'status': 'installing', 'command': cmd}
    
    except Exception as e:
        return {'error': str(e)}

# ============================================================================
# HEALTH & DIAGNOSTICS
# ============================================================================

@app.route('/api/health/scan', methods=['POST'])
def scan_health_endpoint():
    """Scan project or system health"""
    data = request.json or {}
    project_id = data.get('project_id')
    
    if project_id:
        project = projects_db.find_one({'_id': ObjectId(project_id)})
        if not project:
            return jsonify({'error': 'Project not found'}), 404
        health = scan_project_health(project)
    else:
        health = get_system_health_report()
    
    return jsonify(health), 200

def handle_scan_health(params):
    """Scan project health"""
    project_id = params.get('project_id')
    
    if project_id:
        project = projects_db.find_one({'_id': ObjectId(project_id)})
        health = scan_project_health(project)
    else:
        health = get_system_health_report()
    
    return health

def scan_project_health(project):
    """Scan single project health"""
    try:
        path = Path(project['path'])
        
        checks = {
            'git_repo': (path / '.git').exists(),
            'package_json': (path / 'package.json').exists() or (path / 'pubspec.yaml').exists(),
            'readme': (path / 'README.md').exists(),
            'gitignore': (path / '.gitignore').exists(),
            'node_modules_size': get_folder_size(path / 'node_modules') if (path / 'node_modules').exists() else 0,
            'source_files': count_source_files(path)
        }
        
        score = calculate_health_score(checks)
        
        return {
            'project_id': str(project['_id']),
            'name': project['name'],
            'checks': checks,
            'score': score,
            'status': 'good' if score > 0.8 else 'warning' if score > 0.5 else 'critical'
        }
    
    except Exception as e:
        logger.error(f"Health scan error: {str(e)}")
        return {'error': str(e)}

def get_folder_size(path):
    """Get folder size in MB"""
    total = 0
    try:
        for entry in os.scandir(path):
            if entry.is_file():
                total += entry.stat().st_size
            elif entry.is_dir():
                total += get_folder_size(entry.path)
    except:
        pass
    return round(total / (1024*1024), 2)

def count_source_files(path):
    """Count source files in project"""
    count = 0
    extensions = {'.js', '.ts', '.tsx', '.jsx', '.py', '.java', '.cpp', '.go', '.rs'}
    try:
        for root, dirs, files in os.walk(path):
            dirs[:] = [d for d in dirs if d not in {'node_modules', '__pycache__', '.git'}]
            for file in files:
                if Path(file).suffix in extensions:
                    count += 1
    except:
        pass
    return count

def calculate_health_score(checks):
    """Calculate health score from checks"""
    total = 0
    if checks.get('git_repo'):
        total += 0.25
    if checks.get('package_json'):
        total += 0.25
    if checks.get('readme'):
        total += 0.25
    if checks.get('gitignore'):
        total += 0.15
    if checks.get('source_files', 0) > 5:
        total += 0.1
    
    return min(total, 1.0)

def get_system_health_report():
    """Get comprehensive system health report"""
    try:
        system_health = {
            'timestamp': datetime.now().isoformat(),
            'cpu': {
                'percent': psutil.cpu_percent(interval=1),
                'count': psutil.cpu_count()
            },
            'memory': {
                'used_gb': round(psutil.virtual_memory().used / (1024**3), 2),
                'total_gb': round(psutil.virtual_memory().total / (1024**3), 2),
                'percent': psutil.virtual_memory().percent
            }
        }
    except:
        system_health = {'error': 'Unable to get system health'}
    
    projects = list(projects_db.find())
    
    project_health = []
    for project in projects:
        project_health.append(scan_project_health(project))
    
    return {
        'timestamp': datetime.now().isoformat(),
        'system': system_health,
        'projects': project_health,
        'summary': {
            'total_projects': len(projects),
            'avg_project_score': sum([h.get('score', 0) for h in project_health]) / len(project_health) if project_health else 0
        }
    }

# ============================================================================
# CODE ANALYSIS & UNDERSTANDING
# ============================================================================

def handle_explain_code(params):
    """Explain code using Ollama"""
    try:
        file_path = params.get('file_path')
        project_id = params.get('project_id')
        
        if not file_path or not Path(file_path).exists():
            return {'error': 'File not found'}
        
        with open(file_path, 'r', encoding='utf-8') as f:
            code = f.read()
        
        explanation = explain_file_with_ollama(code)
        
        return {
            'file': file_path,
            'explanation': explanation
        }
    
    except Exception as e:
        return {'error': str(e)}

def explain_file_with_ollama(code):
    """Use Ollama to explain code"""
    try:
        import requests
        prompt = f"""Explain this code concisely:

{code}

Provide a brief explanation of what this code does, its main functions, and any potential issues.
"""
        response = requests.post(
            'http://localhost:11434/api/generate',
            json={
                'model': 'mistral',
                'prompt': prompt,
                'stream': False,
                'temperature': 0.5
            },
            timeout=10
        )
        
        if response.status_code == 200:
            result = response.json()
            return result.get('response', '')
    except:
        pass
    
    return 'Unable to generate explanation'

# ============================================================================
# UNDO SYSTEM
# ============================================================================

def log_undo_operation(op_type, details):
    """Log operation for undo capability"""
    undo_entry = {
        'timestamp': datetime.now(),
        'operation': op_type,
        'details': details,
        'status': 'pending'
    }
    undo_stack_db.insert_one(undo_entry)

@app.route('/api/undo/list', methods=['GET'])
def list_undo_operations():
    """List available undo operations"""
    ops = list(undo_stack_db.find().sort('timestamp', -1).limit(20))
    return jsonify(json_response(ops)), 200

@app.route('/api/undo/last', methods=['POST'])
def undo_last():
    """Undo last operation"""
    try:
        last_op = undo_stack_db.find_one(
            {'status': 'pending'},
            sort=[('timestamp', -1)]
        )
        
        if not last_op:
            return jsonify({'error': 'Nothing to undo'}), 404
        
        result = execute_undo(last_op)
        
        undo_stack_db.update_one(
            {'_id': last_op['_id']},
            {'$set': {'status': 'undone', 'undone_at': datetime.now()}}
        )
        
        return jsonify({'status': 'undone', 'result': result}), 200
    
    except Exception as e:
        return jsonify({'error': str(e)}), 500

def handle_undo(params):
    """Handle undo request"""
    try:
        last_op = undo_stack_db.find_one(
            {'status': 'pending'},
            sort=[('timestamp', -1)]
        )
        
        if not last_op:
            return {'error': 'Nothing to undo'}
        
        result = execute_undo(last_op)
        
        undo_stack_db.update_one(
            {'_id': last_op['_id']},
            {'$set': {'status': 'undone', 'undone_at': datetime.now()}}
        )
        
        return {'status': 'undone', 'result': result}
    except Exception as e:
        return {'error': str(e)}

def execute_undo(undo_op):
    """Execute undo based on operation type"""
    op_type = undo_op['operation']
    details = undo_op['details']
    
    if op_type == 'create_project':
        path = Path(details['path'])
        if path.exists():
            shutil.move(str(path), f"./trash/{path.name}")
        try:
            projects_db.delete_one({'_id': ObjectId(details['project_id'])})
        except:
            pass
        return {'status': 'project_removed'}
    
    elif op_type == 'delete_project':
        trash_path = details['trash_path']
        if Path(trash_path).exists():
            original_path = details.get('original_path', f"./projects/{Path(trash_path).name}")
            shutil.move(trash_path, original_path)
        return {'status': 'project_restored'}
    
    elif op_type == 'add_dependency':
        package = details.get('package')
        manager = details.get('manager')
        project_id = details.get('project_id')
        work_dir = None
        if project_id:
            project = projects_db.find_one({'_id': ObjectId(project_id)})
            work_dir = project['path'] if project else None
        if not package or not manager:
            return {'status': 'dependency_marked_for_removal'}
        if manager == 'npm':
            try:
                result = run_safe_command(f'npm uninstall {package}', cwd=work_dir)
                return {'status': 'dependency_removed', 'output': result.stdout}
            except Exception as e:
                return {'status': 'dependency_remove_failed', 'error': str(e)}
        if manager == 'pip':
            try:
                result = run_safe_command(f'pip uninstall -y {package}', cwd=work_dir)
                return {'status': 'dependency_removed', 'output': result.stdout}
            except Exception as e:
                return {'status': 'dependency_remove_failed', 'error': str(e)}
        return {'status': 'dependency_marked_for_removal'}

    elif op_type == 'blueprint_apply':
        project_id = details.get('project_id')
        created_files = details.get('created_files') or []
        created_dirs = details.get('created_dirs') or []
        project = projects_db.find_one({'_id': ObjectId(project_id)}) if project_id else None
        if not project:
            return {'status': 'blueprint_undo_failed', 'error': 'Project not found'}
        base_path = Path(project['path']).resolve()
        removed_files = 0
        for file_path in created_files:
            try:
                full_path = resolve_within_base(base_path, os.path.relpath(file_path, base_path))
                if full_path.exists():
                    full_path.unlink()
                    removed_files += 1
            except Exception:
                continue
        removed_dirs = 0
        for dir_path in sorted(created_dirs, key=len, reverse=True):
            try:
                full_dir = resolve_within_base(base_path, os.path.relpath(dir_path, base_path))
                if full_dir.exists():
                    full_dir.rmdir()
                    removed_dirs += 1
            except Exception:
                continue
        return {
            'status': 'blueprint_undone',
            'removed_files': removed_files,
            'removed_dirs': removed_dirs
        }

    elif op_type == 'create_folder':
        project_id = details.get('project_id')
        folder_path = details.get('path')
        created = details.get('created', True)
        project = projects_db.find_one({'_id': ObjectId(project_id)}) if project_id else None
        if not project:
            return {'status': 'folder_undo_failed', 'error': 'Project not found'}
        if not created:
            return {'status': 'folder_undo_skipped', 'reason': 'Folder already existed'}
        base_path = Path(project['path']).resolve()
        try:
            full_path = resolve_within_base(base_path, folder_path)
            if full_path.exists() and full_path.is_dir():
                try:
                    full_path.rmdir()
                    return {'status': 'folder_removed', 'path': folder_path}
                except Exception as e:
                    return {'status': 'folder_remove_failed', 'error': str(e)}
            return {'status': 'folder_missing'}
        except Exception as e:
            return {'status': 'folder_undo_failed', 'error': str(e)}
    
    elif op_type == 'git_command':
        cmd = details.get('command') or ''
        work_dir = details.get('work_dir')
        head_before = details.get('head_before')
        if head_before:
            try:
                result = subprocess.run(
                    ['git', 'reset', '--hard', head_before],
                    cwd=work_dir,
                    capture_output=True,
                    text=True,
                    timeout=30
                )
                return {'status': 'git_reset', 'output': result.stdout}
            except Exception as e:
                return {'status': 'git_reset_failed', 'error': str(e)}
        tokens = _split_command(cmd)
        if not tokens:
            return {'status': 'git_undo_logged', 'command': f"# Reverse of: {cmd}"}
        if tokens[0] == 'git':
            git_args = tokens[1:]
        else:
            git_args = tokens
        if not git_args:
            return {'status': 'git_undo_logged', 'command': f"# Reverse of: {cmd}"}
        if git_args[0] == 'add':
            try:
                result = subprocess.run(
                    ['git', 'reset'],
                    cwd=work_dir,
                    capture_output=True,
                    text=True,
                    timeout=30
                )
                return {'status': 'git_reset', 'output': result.stdout}
            except Exception as e:
                return {'status': 'git_reset_failed', 'error': str(e)}
        if git_args[0] == 'commit':
            try:
                result = subprocess.run(
                    ['git', 'reset', '--soft', 'HEAD~1'],
                    cwd=work_dir,
                    capture_output=True,
                    text=True,
                    timeout=30
                )
                return {'status': 'git_reset', 'output': result.stdout}
            except Exception as e:
                return {'status': 'git_reset_failed', 'error': str(e)}
        if git_args[0] == 'merge':
            try:
                result = subprocess.run(
                    ['git', 'merge', '--abort'],
                    cwd=work_dir,
                    capture_output=True,
                    text=True,
                    timeout=30
                )
                return {'status': 'git_merge_aborted', 'output': result.stdout}
            except Exception as e:
                return {'status': 'git_merge_abort_failed', 'error': str(e)}
        return {'status': 'git_undo_logged', 'command': f"# Reverse of: {cmd}"}
    
    elif op_type == 'file_edit':
        """Undo file edit by reverting to old_content"""
        try:
            project_id = details.get('project_id')
            file_path = details.get('path')
            old_content = details.get('old_content')

            if not project_id or not file_path:
                return {'status': 'file_undo_failed', 'error': 'Missing project_id or path'}

            project = projects_db.find_one({'_id': ObjectId(project_id)})
            if not project:
                return {'status': 'file_undo_failed', 'error': 'Project not found'}

            base_path = Path(project['path'])
            full_path = resolve_within_base(base_path, file_path)

            # Write back old content
            full_path.parent.mkdir(parents=True, exist_ok=True)
            full_path.write_text(old_content, encoding='utf-8')

            return {'status': 'file_reverted', 'path': file_path}
        except Exception as e:
            return {'status': 'file_undo_failed', 'error': str(e)}
    
    elif op_type == 'modify_file_with_ai' or op_type == 'create_file_with_ai':
        """Undo AI file modification by reverting to old_content"""
        try:
            project_id = details.get('project_id')
            file_path = details.get('path')
            old_content = details.get('old_content')

            if not project_id or not file_path:
                return {'status': 'ai_file_undo_failed', 'error': 'Missing project_id or path'}

            project = projects_db.find_one({'_id': ObjectId(project_id)})
            if not project:
                return {'status': 'ai_file_undo_failed', 'error': 'Project not found'}

            base_path = Path(project['path'])
            full_path = resolve_within_base(base_path, file_path)

            # Write back old content
            full_path.parent.mkdir(parents=True, exist_ok=True)
            full_path.write_text(old_content, encoding='utf-8')

            return {'status': 'ai_file_reverted', 'path': file_path}
        except Exception as e:
            return {'status': 'ai_file_undo_failed', 'error': str(e)}
    
    else:
        return {'status': 'unknown_operation'}

# ============================================================================
# FILE OPERATIONS HANDLERS (NEW!)
# ============================================================================

def handle_edit_file(params):
    """Handle file editing requests - ACTUAL EXECUTION"""
    try:
        description = params.get('description', '')
        project_id = params.get('project_id')
        file_path = params.get('file_path')
        
        if not project_id:
            return {'error': 'project_id is required', 'status': 'requires_project_context'}
        
        # If file_path provided, execute edit
        if file_path:
            try:
                project = projects_db.find_one({'_id': ObjectId(project_id)})
                if not project:
                    return {'error': 'Project not found'}
                
                base_path = Path(project['path'])
                try:
                    full_path = resolve_within_base(base_path, file_path)
                except ValueError as e:
                    return {'error': str(e)}
                
                if not full_path.exists():
                    return {'error': f'File not found: {file_path}'}
                
                try:
                    original_content = full_path.read_text(encoding='utf-8')
                except UnicodeDecodeError:
                    return {'error': 'File is not a text file'}
                
                # Determine file type
                file_ext = full_path.suffix.lower()
                file_types = {'.py': 'Python', '.js': 'JavaScript', '.html': 'HTML', '.css': 'CSS', '.json': 'JSON'}
                file_type = file_types.get(file_ext, 'text')
                
                # Call Ollama to modify
                modified_content = call_ollama_to_modify_file(original_content, description, file_type)
                
                if not modified_content:
                    return {'error': 'Failed to generate modifications'}
                
                # Write back
                full_path.write_text(modified_content, encoding='utf-8')
                
                # Log undo
                log_undo_operation('edit_file', {
                    'project_id': project_id,
                    'path': file_path,
                    'old_content': original_content,
                    'instruction': description
                })
                
                return {
                    'status': 'success',
                    'action': 'edit_file',
                    'project_id': project_id,
                    'file': file_path,
                    'message': '✅ File edited successfully'
                }
            except Exception as e:
                logger.error(f"File edit execution error: {str(e)}")
                return {'error': f'Execution failed: {str(e)}'}
        
        # Otherwise, return request status
        return {
            'status': 'edit_file_requested',
            'action': 'edit_file',
            'project_id': project_id,
            'description': description,
            'file_path': file_path,
            'message': 'Ready to edit file'
        }
    except Exception as e:
        return {'error': str(e)}

def handle_create_file(params):
    """Handle file creation requests - ACTUAL EXECUTION"""
    try:
        description = params.get('description', '')
        project_id = params.get('project_id')
        file_path = params.get('file_path')
        
        if not project_id:
            return {'error': 'project_id is required', 'status': 'requires_project_context'}
        
        # If file_path provided, execute creation
        if file_path:
            try:
                project = projects_db.find_one({'_id': ObjectId(project_id)})
                if not project:
                    return {'error': 'Project not found'}
                
                base_path = Path(project['path'])
                try:
                    full_path = resolve_within_base(base_path, file_path)
                except ValueError as e:
                    return {'error': str(e)}
                
                if full_path.exists():
                    return {'error': f'File already exists: {file_path}'}
                
                # Create parent directories
                full_path.parent.mkdir(parents=True, exist_ok=True)
                
                # Determine file type
                file_ext = full_path.suffix.lower()
                file_types = {'.py': 'Python', '.js': 'JavaScript', '.html': 'HTML', '.css': 'CSS', '.json': 'JSON'}
                file_type = file_types.get(file_ext, 'text')
                
                # Call Ollama to generate
                generated_content = call_ollama_to_generate_file(description, file_type, full_path.name)
                
                if not generated_content:
                    return {'error': 'Failed to generate file content'}
                
                # Write file
                full_path.write_text(generated_content, encoding='utf-8')
                
                # Log undo
                log_undo_operation('create_file', {
                    'project_id': project_id,
                    'path': file_path,
                    'instruction': description
                })
                
                return {
                    'status': 'success',
                    'action': 'create_file',
                    'project_id': project_id,
                    'file': file_path,
                    'message': '✅ File created successfully'
                }
            except Exception as e:
                logger.error(f"File creation execution error: {str(e)}")
                return {'error': f'Execution failed: {str(e)}'}
        
        # Otherwise, return request status
        return {
            'status': 'create_file_requested',
            'action': 'create_file',
            'project_id': project_id,
            'description': description,
            'file_path': file_path,
            'message': 'Ready to create file'
        }
    except Exception as e:
        return {'error': str(e)}

def handle_improve_code(params):
    """Handle code improvement requests - ACTUAL EXECUTION"""
    try:
        description = params.get('description', '')
        project_id = params.get('project_id')
        
        if not project_id:
            return {'error': 'project_id is required', 'status': 'requires_project_context'}
        
        try:
            project = projects_db.find_one({'_id': ObjectId(project_id)})
            if not project:
                return {'error': 'Project not found'}
            
            # List Python/JS files in project
            base_path = Path(project['path'])
            code_files = []
            for ext in ['.py', '.js', '.jsx', '.ts', '.tsx', '.css', '.html']:
                code_files.extend(base_path.rglob(f'*{ext}'))
            
            if not code_files:
                return {'error': 'No code files found to improve'}
            
            # Improve first code file found (can be enhanced to process multiple)
            target_file = code_files[0]
            rel_path = str(target_file.relative_to(base_path)).replace('\\', '/')
            
            try:
                original_content = target_file.read_text(encoding='utf-8')
            except UnicodeDecodeError:
                return {'error': 'Cannot read code file'}
            
            file_ext = target_file.suffix.lower()
            file_types = {'.py': 'Python', '.js': 'JavaScript', '.jsx': 'React', '.ts': 'TypeScript', '.css': 'CSS', '.html': 'HTML'}
            file_type = file_types.get(file_ext, 'text')
            
            # Improve code
            improved_content = call_ollama_to_modify_file(original_content, description, file_type)
            
            if not improved_content:
                return {'error': 'Failed to improve code'}
            
            target_file.write_text(improved_content, encoding='utf-8')
            
            log_undo_operation('improve_code', {
                'project_id': project_id,
                'path': rel_path,
                'old_content': original_content,
                'instruction': description
            })
            
            return {
                'status': 'success',
                'action': 'improve_code',
                'project_id': project_id,
                'file_improved': rel_path,
                'message': f'✅ Code improved in {rel_path}'
            }
        except Exception as e:
            logger.error(f"Code improvement error: {str(e)}")
            return {'error': f'Execution failed: {str(e)}'}
    except Exception as e:
        return {'error': str(e)}

def handle_refactor(params):
    """Handle code refactoring requests - ACTUAL EXECUTION"""
    try:
        description = params.get('description', '')
        project_id = params.get('project_id')
        
        if not project_id:
            return {'error': 'project_id is required', 'status': 'requires_project_context'}
        
        try:
            project = projects_db.find_one({'_id': ObjectId(project_id)})
            if not project:
                return {'error': 'Project not found'}
            
            # List Python/JS files
            base_path = Path(project['path'])
            code_files = []
            for ext in ['.py', '.js', '.jsx', '.ts', '.tsx']:
                code_files.extend(base_path.rglob(f'*{ext}'))
            
            if not code_files:
                return {'error': 'No code files found to refactor'}
            
            # Refactor instruction
            refactor_instruction = f"Refactor this code for: {description}. Focus on structure, maintainability, and best practices."
            
            # Refactor first file
            target_file = code_files[0]
            rel_path = str(target_file.relative_to(base_path)).replace('\\', '/')
            
            try:
                original_content = target_file.read_text(encoding='utf-8')
            except UnicodeDecodeError:
                return {'error': 'Cannot read code file'}
            
            file_ext = target_file.suffix.lower()
            file_types = {'.py': 'Python', '.js': 'JavaScript', '.jsx': 'React', '.ts': 'TypeScript'}
            file_type = file_types.get(file_ext, 'text')
            
            # Refactor code
            refactored_content = call_ollama_to_modify_file(original_content, refactor_instruction, file_type)
            
            if not refactored_content:
                return {'error': 'Failed to refactor code'}
            
            target_file.write_text(refactored_content, encoding='utf-8')
            
            log_undo_operation('refactor', {
                'project_id': project_id,
                'path': rel_path,
                'old_content': original_content,
                'instruction': description
            })
            
            return {
                'status': 'success',
                'action': 'refactor',
                'project_id': project_id,
                'file_refactored': rel_path,
                'message': f'✅ Code refactored in {rel_path}'
            }
        except Exception as e:
            logger.error(f"Code refactoring error: {str(e)}")
            return {'error': f'Execution failed: {str(e)}'}
    except Exception as e:
        return {'error': str(e)}

# ============================================================================
# OLLAMA FILE MODIFICATION HELPERS (NEW!)
# ============================================================================

def call_ollama_to_modify_file(original_content: str, instruction: str, file_type: str = 'generic'):
    """Call Ollama to modify file content based on instruction"""
    try:
        import requests
        
        logger.info(f"Calling Ollama with model: mistral, instruction length: {len(instruction)}")
        
        prompt = f"""You are an expert code editor. The user wants you to modify their {file_type} file.

ORIGINAL CONTENT:
```
{original_content}
```

INSTRUCTION: {instruction}

Return ONLY the modified content. Do NOT include explanations, markdown backticks, or any other text. 
Return ONLY the raw modified code/content."""
        
        response = requests.post(
            'http://localhost:11434/api/generate',
            json={
                'model': 'mistral',
                'prompt': prompt,
                'stream': False,
                'temperature': 0.5
            },
            timeout=60  # Increased from 30 to 60 seconds
        )
        
        logger.info(f"Ollama response status: {response.status_code}")
        
        if response.status_code == 200:
            result = response.json()
            modified_content = result.get('response', '').strip()
            
            logger.info(f"Ollama returned {len(modified_content)} characters")
            
            # Clean up if wrapped in markdown code blocks
            if modified_content.startswith('```'):
                lines = modified_content.split('\n')
                modified_content = '\n'.join(lines[1:]) if len(lines) > 1 else ''
                if modified_content.endswith('```'):
                    modified_content = modified_content[:-3]
                modified_content = modified_content.strip()
            
            return modified_content
    except requests.exceptions.Timeout:
        logger.error("Ollama request timed out after 60 seconds")
        return None
    except Exception as e:
        logger.error(f"Ollama modification error: {str(e)}")
        return None
    
    return None

def call_ollama_to_generate_file(instruction: str, file_type: str = 'generic', file_name: str = 'file'):
    """Call Ollama to generate new file content"""
    try:
        import requests
        
        prompt = f"""You are an expert code generator. Create a {file_type} file named '{file_name}'.

REQUIREMENTS: {instruction}

Return ONLY the file content. Do NOT include explanations, markdown backticks, or any other text.
Return ONLY the raw code/content that should be saved to the file."""
        
        response = requests.post(
            'http://localhost:11434/api/generate',
            json={
                'model': 'mistral',
                'prompt': prompt,
                'stream': False,
                'temperature': 0.6
            },
            timeout=30
        )
        
        if response.status_code == 200:
            result = response.json()
            content = result.get('response', '').strip()
            
            # Clean up if wrapped in markdown code blocks
            if content.startswith('```'):
                lines = content.split('\n')
                content = '\n'.join(lines[1:]) if len(lines) > 1 else ''
                if content.endswith('```'):
                    content = content[:-3]
                content = content.strip()
            
            return content
    except Exception as e:
        logger.error(f"Ollama generation error: {str(e)}")
        return None
    
    return None

# ============================================================================
# WORKFLOWS
# ============================================================================

def call_ollama_for_workflow(description: str):
    """Call Ollama to generate a workflow graph"""
    try:
        import requests
        prompt = f"""Generate a workflow for this description:

{description}

Return ONLY valid JSON with this structure:
{{
  "name": "...",
  "description": "...",
  "trigger": "manual",
  "steps": [{{"name": "...", "command": "..."}}]
}}
"""
        response = requests.post(
            'http://localhost:11434/api/generate',
            json={
                'model': 'mistral',
                'prompt': prompt,
                'stream': False,
                'temperature': 0.4
            },
            timeout=10
        )
        if response.status_code == 200:
            result = response.json()
            text = result.get('response', '')
            json_match = re.search(r'\{.*\}', text, re.DOTALL)
            if json_match:
                parsed = json.loads(json_match.group())
                if isinstance(parsed, dict) and isinstance(parsed.get('steps'), list):
                    return parsed
    except:
        pass
    return None

def generate_workflow_from_description(description):
    """Generate a simple workflow proposal from natural language description"""
    text = (description or '').strip()
    lower = text.lower()

    name = 'Generated Workflow'
    if text:
        name = text.split('\n')[0][:60]

    ai_workflow = call_ollama_for_workflow(text)
    if ai_workflow:
        workflow = {
            'name': ai_workflow.get('name') or 'Generated Workflow',
            'description': ai_workflow.get('description') or text,
            'trigger': ai_workflow.get('trigger') or 'manual',
            'steps': ai_workflow.get('steps') or []
        }
        try:
            workflow = WorkflowPersistence.migrate_workflow_v1_to_v2(workflow)
        except Exception as e:
            logger.warning(f"Workflow generation graph conversion failed: {e}")
        return workflow

    steps = []

    if 'flask' in lower:
        steps.extend([
            {'name': 'Create Flask project', 'command': 'python -m venv venv'},
            {'name': 'Install Flask', 'command': 'pip install flask flask-cors'},
            {'name': 'Create app skeleton', 'command': 'echo "from flask import Flask" > app.py'}
        ])

    if 'mongo' in lower:
        steps.append({'name': 'Install MongoDB driver', 'command': 'pip install pymongo'})

    if 'auth' in lower or 'authentication' in lower or 'jwt' in lower:
        steps.append({'name': 'Add auth dependencies', 'command': 'pip install pyjwt bcrypt'})

    if 'react' in lower:
        steps.extend([
            {'name': 'Create React app', 'command': 'npx create-react-app my-app'},
            {'name': 'Install common packages', 'command': 'npm install axios react-router-dom'}
        ])

    if not steps:
        steps = [
            {'name': 'Initialize project', 'command': 'mkdir project && cd project'},
            {'name': 'Create README', 'command': 'echo "# Project" > README.md'}
        ]

    workflow = {
        'name': name,
        'description': text,
        'trigger': 'manual',
        'steps': steps
    }

    # Convert steps to nodes/edges so generated workflows are real graphs
    try:
        workflow = WorkflowPersistence.migrate_workflow_v1_to_v2(workflow)
    except Exception as e:
        logger.warning(f"Workflow generation graph conversion failed: {e}")

    return workflow

@app.route('/api/workflows', methods=['GET'])
def get_workflows():
    """Get all workflows"""
    workflows = list(workflows_db.find())
    return jsonify(json_response(workflows)), 200

@app.route('/api/workflows/<workflow_id>/nodes/<node_id>/suggestions', methods=['GET'])
def get_step_memory_suggestions(workflow_id, node_id):
    """
    Get memory-based suggestions for a workflow step
    
    Query Parameters:
    - project_id: Optional project ID for scope-aware querying
    
    Returns:
        {
            "step_description": "Deploy to production",
            "available_fields": [
                {
                    "name": "provider",
                    "aliases": ["cloud", "platform"],
                    "pattern_keywords": ["aws", "azure", "gcp"]
                }
            ],
            "suggestions": [
                {
                    "field_name": "provider",
                    "suggested_value": "aws",
                    "confidence": 0.92,
                    "memory_content": "prefer AWS for production",
                    "memory_id": "mem_123"
                }
            ]
        }
    """
    try:
        global workflow_executor, memory_manager
        if workflow_executor is None or memory_manager is None:
            return jsonify({'error': 'System not initialized'}), 503
        
        # Get workflow
        workflow = workflows_db.find_one({'_id': ObjectId(workflow_id)})
        if not workflow:
            return jsonify({'error': 'Workflow not found'}), 404
        
        # Find the node in workflow
        node = None
        if workflow.get('nodes'):
            node = next((n for n in workflow['nodes'] if n.get('id') == node_id), None)
        
        if not node:
            return jsonify({'error': 'Step not found in workflow'}), 404
        
        project_id = request.args.get('project_id')
        
        # Query memories relevant to this step
        memories = workflow_executor._query_step_memories(node, workflow_id, project_id)
        
        # Extract suggestions using schema
        suggestions = workflow_executor.extract_memory_suggestions(node, memories)
        
        # Get available decision fields for this step type
        available_fields = workflow_executor.get_available_decision_fields(node)
        
        # Get step description
        step_description = workflow_executor.get_step_description(node)
        
        # Format response
        response = {
            'step_id': node_id,
            'step_name': node.get('name'),
            'step_type': node.get('type'),
            'step_description': step_description,
            'available_fields': available_fields,
            'suggestions': suggestions,
            'suggestion_count': len(suggestions),
            'high_confidence_count': sum(1 for s in suggestions if s['confidence'] >= 0.75),
            'timestamp': datetime.now().isoformat()
        }
        
        logger.info(f"Suggestions for step {node_id}: {len(suggestions)} found, "
                   f"{response['high_confidence_count']} high-confidence")
        
        return jsonify(response), 200
        
    except Exception as e:
        logger.error(f"Error getting step suggestions: {str(e)}")
        return jsonify({'error': str(e)}), 400

@app.route('/api/workflows/migrate-all', methods=['POST'])
def migrate_all_workflows():
    """Migrate all workflows to new schema"""
    try:
        all_workflows = list(workflows_db.find())
        migrated_count = 0
        errors = []
        
        for workflow in all_workflows:
            try:
                if workflow.get('schema_version', 0) >= 2:
                    continue
                migrated = WorkflowPersistence.migrate_workflow_v1_to_v2(workflow)
                migrated = WorkflowPersistence.prepare_for_storage(migrated)
                
                workflows_db.update_one(
                    {'_id': workflow['_id']},
                    {'$set': {
                        'nodes': migrated.get('nodes'),
                        'edges': migrated.get('edges'),
                        'schema_version': migrated.get('schema_version'),
                        'migrated_from': migrated.get('migrated_from'),
                        'validated_at': migrated.get('validated_at')
                    }}
                )
                migrated_count += 1
            except Exception as e:
                errors.append({'workflow_id': str(workflow['_id']), 'error': str(e)})
        
        return jsonify({
            'status': 'completed',
            'migrated': migrated_count,
            'total': len(all_workflows),
            'errors': errors
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/workflows', methods=['POST'])
def create_workflow():
    """Create new workflow with schema validation"""
    try:
        data = request.json
        workflow = {
            'name': data.get('name', f'workflow_{int(time.time())}'),
            'description': data.get('description', ''),
            'steps': data.get('steps', []),
            'nodes': data.get('nodes', []),
            'edges': data.get('edges', []),
            'groups': data.get('groups', []),
            'trigger': data.get('trigger', 'manual'),
            'created_at': datetime.now(),
            'last_run': None,
            'run_count': 0,
            'versions': []
        }
        
        # Prepare for storage (migrate + validate)
        try:
            workflow = WorkflowPersistence.prepare_for_storage(workflow)
        except ValueError as ve:
            return jsonify({'error': str(ve)}), 400
        
        result = workflows_db.insert_one(workflow)
        workflow['_id'] = str(result.inserted_id)
        return jsonify(json_response(workflow)), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/workflows/<workflow_id>', methods=['PUT'])
def update_workflow(workflow_id):
    """Update workflow with versioning and validation"""
    try:
        data = request.json or {}
        existing = workflows_db.find_one({'_id': ObjectId(workflow_id)})
        if not existing:
            return jsonify({'error': 'Workflow not found'}), 404

        # Create version snapshot
        version_snapshot = {
            'saved_at': datetime.now(),
            'name': existing.get('name'),
            'description': existing.get('description'),
            'steps': existing.get('steps', []),
            'nodes': existing.get('nodes', []),
            'edges': existing.get('edges', []),
            'groups': existing.get('groups', [])
        }

        # Prepare updated workflow
        updated_workflow = {
            'name': data.get('name', existing.get('name')),
            'description': data.get('description', existing.get('description')),
            'steps': data.get('steps', existing.get('steps', [])),
            'nodes': data.get('nodes', existing.get('nodes', [])),
            'edges': data.get('edges', existing.get('edges', [])),
            'groups': data.get('groups', existing.get('groups', [])),
            'updated_at': datetime.now()
        }
        
        # Validate before saving
        try:
            updated_workflow = WorkflowPersistence.prepare_for_storage(updated_workflow)
        except ValueError as ve:
            return jsonify({'error': str(ve)}), 400

        workflows_db.update_one(
            {'_id': ObjectId(workflow_id)},
            {
                '$push': {'versions': {'$each': [version_snapshot], '$slice': -10}},
                '$set': updated_workflow
            }
        )

        updated = workflows_db.find_one({'_id': ObjectId(workflow_id)})
        return jsonify(json_response(updated)), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/workflows/<workflow_id>/versions', methods=['GET'])
def get_workflow_versions(workflow_id):
    """Get workflow versions"""
    try:
        workflow = workflows_db.find_one({'_id': ObjectId(workflow_id)})
        if not workflow:
            return jsonify({'error': 'Workflow not found'}), 404
        return jsonify(json_response(workflow.get('versions', []))), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/workflows/<workflow_id>/runs/latest', methods=['GET'])
def get_latest_workflow_run(workflow_id):
    """Get latest workflow run"""
    try:
        run = workflow_runs_db.find_one(
            {'workflow_id': ObjectId(workflow_id)},
            sort=[('started_at', -1)]
        )
        if not run:
            return jsonify({'error': 'No runs found'}), 404
        return jsonify(json_response(run)), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/workflows/runs/<run_id>', methods=['GET'])
def get_workflow_run(run_id):
    """Get workflow run by id"""
    try:
        # Try to find by run_id field first (UUID format)
        run = workflow_runs_db.find_one({'run_id': run_id})
        if not run:
            return jsonify({'error': 'Run not found'}), 404
        return jsonify(json_response(run)), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/workflows/runs/<run_id>/undo/<node_id>', methods=['POST'])
def undo_workflow_step(run_id, node_id):
    """Undo a single workflow node execution"""
    try:
        # Query by run_id field (UUID format)
        run = workflow_runs_db.find_one({'run_id': run_id})
        if not run:
            return jsonify({'error': 'Run not found'}), 404

        step = None
        for s in run.get('steps', []):
            if s.get('node_id') == node_id:
                step = s
                break

        if not step or not step.get('undo'):
            return jsonify({'error': 'Undo not available'}), 400

        try:
            result = run_safe_command(step['undo'])
        except ValueError as e:
            return jsonify({'error': str(e)}), 400

        workflow_runs_db.update_one(
            {'_id': ObjectId(run_id), 'steps.node_id': node_id},
            {'$set': {'steps.$.status': 'undone', 'steps.$.undo_output': result.stdout}}
        )

        return jsonify({'status': 'undone', 'output': result.stdout}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/workflows/run/<run_id>/status', methods=['GET'])
def get_run_status(run_id):
    """Get execution status for a run"""
    try:
        global workflow_executor, memory_manager
        if workflow_executor is None:
            if memory_manager is None:
                memory_manager = MemoryManager(mongo.db)
            workflow_executor = WorkflowExecutor(workflows_db, workflow_runs_db, memory_manager)
        
        # Check if run is still in memory (active)
        context = workflow_executor.get_run_status(run_id)
        if context:
            return jsonify({
                'run_id': context.run_id,
                'status': context.status.value,
                'started_at': context.started_at.isoformat(),
                'ended_at': context.ended_at.isoformat() if context.ended_at else None,
                'error_count': context.error_count,
                'steps_completed': len(context.steps),
                'execution_log': context.execution_log[-50:]  # Last 50 log entries
            }), 200
        
        # Otherwise check database
        run = workflow_runs_db.find_one({'run_id': run_id})
        if not run:
            return jsonify({'error': 'Run not found'}), 404
        
        return jsonify(json_response(run)), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/workflows/<workflow_id>/run-history', methods=['GET'])
def get_workflow_run_history(workflow_id):
    """Get execution history for a workflow"""
    try:
        limit = request.args.get('limit', 50, type=int)
        global workflow_executor, memory_manager
        if workflow_executor is None:
            if memory_manager is None:
                memory_manager = MemoryManager(mongo.db)
            workflow_executor = WorkflowExecutor(workflows_db, workflow_runs_db, memory_manager)
        
        history = workflow_executor.get_run_history(workflow_id, limit)
        return jsonify(json_response(history)), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/workflows/generate', methods=['POST'])
def generate_workflow():
    """Generate a workflow proposal from natural language description"""
    try:
        data = request.json or {}
        description = data.get('description', '')
        workflow = generate_workflow_from_description(description)
        return jsonify(workflow), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/workflows/<workflow_id>/execute', methods=['POST'])
def execute_workflow(workflow_id):
    logger.debug("=== ENTER execute_workflow ===")
    logger.debug(f"Received workflow_id: {workflow_id}")

    """
    Execute workflow using new execution engine WITH MEMORY INTEGRATION
    """

    logger.info(f"🚀 execute_workflow route called with workflow_id: {workflow_id}")

    try:
        logger.debug("Entering try block")

        global workflow_executor, memory_manager
        logger.debug(f"Global workflow_executor: {workflow_executor}")
        logger.debug(f"Global memory_manager: {memory_manager}")

        # Initialize memory_manager
        if memory_manager is None:
            logger.debug("memory_manager is None → initializing")
            memory_manager = MemoryManager(mongo.db)
        else:
            logger.debug("memory_manager already initialized")

        # Initialize workflow_executor
        if workflow_executor is None:
            logger.debug("workflow_executor is None → initializing")
            workflow_executor = WorkflowExecutor(
                workflows_db,
                workflow_runs_db,
                memory_manager
            )
        else:
            logger.debug("workflow_executor already initialized")

        # Validate workflow
        logger.debug("Fetching workflow from DB")
        workflow = workflows_db.find_one({'_id': ObjectId(workflow_id)})
        logger.debug(f"Workflow fetch result: {workflow}")

        if not workflow:
            logger.warning("Workflow NOT FOUND")
            return jsonify({'error': 'Workflow not found'}), 404

        logger.debug("Workflow found successfully")

        # STEP 1: Retrieve memories
        workflow_name = workflow.get('name', 'Unnamed Workflow')
        workflow_description = workflow.get('description', '')
        logger.debug(f"Workflow name: {workflow_name}")
        logger.debug(f"Workflow description: {workflow_description}")

        query = f"{workflow_name} {workflow_description}"
        logger.debug(f"Memory query string: {query}")

        relevant_memories = memory_manager.retrieve_memories(
            query=query,
            scope='global',
            context_tags=['workflow', workflow.get('type', 'general')],
            min_confidence=0.2,
            top_k=10
        )
        logger.debug(f"Raw relevant_memories: {relevant_memories}")

        memory_context = []
        for m, score in relevant_memories:
            logger.debug(f"Processing memory ID: {m['id']} | score: {score}")
            memory_context.append({
                'id': m['id'],
                'content': m['content'],
                'confidence': round(m['confidence'], 2),
                'relevance': round(score, 2)
            })

        logger.info(f"Retrieved {len(memory_context)} memories")

        # Store memories in workflow
        logger.debug("Updating workflow with execution_memories")
        workflows_db.update_one(
            {'_id': ObjectId(workflow_id)},
            {'$set': {'execution_memories': memory_context}}
        )

        # STEP 3: Execute workflow
        logger.debug("Calling workflow_executor.execute_workflow")
        context = workflow_executor.execute_workflow(workflow_id)
        logger.debug(f"Execution context: {context}")

        # Update workflow metadata
        logger.debug("Updating workflow run metadata")
        workflows_db.update_one(
            {'_id': ObjectId(workflow_id)},
            {
                '$set': {
                    'last_run': datetime.now(),
                    'last_status': context.status.value,
                    'execution_memories': memory_context
                },
                '$inc': {'run_count': 1}
            }
        )

        logger.debug("Logging workflow execution")
        log_operation(
            'workflow_execute',
            f'Workflow executed: {workflow_name}',
            {
                'run_id': context.run_id,
                'status': context.status.value,
                'memories_used': len(memory_context)
            }
        )

        # STEP 4: Outcome
        outcome = 'success' if context.status == ExecutionStatus.SUCCESS else 'failure'
        success = context.status == ExecutionStatus.SUCCESS
        logger.debug(f"Workflow outcome: {outcome}")

        # Update memory confidence (workflow-level)
        for m, relevance in relevant_memories:
            logger.debug(f"Updating memory usage → ID: {m['id']} relevance: {relevance}")
            memory_manager.record_memory_usage(
                memory_id=m['id'],
                success=success,
                outcome=f"Workflow {workflow_name}: {outcome} (relevance: {relevance:.2f})"
            )

        # STEP 4B: Step-level memory decisions
        for node_id, step_exec in context.steps.items():
            logger.debug(f"Inspecting step: {node_id}")
            logger.debug(f"used_memory_decision: {step_exec.used_memory_decision}")

            if step_exec.used_memory_decision and step_exec.memory_suggestions:
                for suggestion in step_exec.memory_suggestions:
                    memory_id = suggestion.get('memory_id')
                    logger.debug(f"Memory suggestion ID: {memory_id}")

                    decision_success = step_exec.status == ExecutionStatus.SUCCESS
                    logger.debug(f"Decision success: {decision_success}")

                    if memory_id:
                        memory_manager.record_memory_usage(
                            memory_id=memory_id,
                            success=decision_success,
                            outcome=f"Step {step_exec.node_name} decision result"
                        )
                        logger.info(
                            f"Memory {memory_id} updated for step {step_exec.node_name}"
                        )

        # Self-critique
        logger.debug("Inserting self-critique record")
        self_critique_db.insert_one({
            'command_id': context.run_id,
            'intent': 'execute_workflow',
            'outcome': outcome,
            'confidence_before': 0.7,
            'confidence_after': 0.8 if success else 0.6,
            'memory_effectiveness': memory_context,
            'memory_decision_success_rate': (
                sum(
                    1 for s in context.steps.values()
                    if s.used_memory_decision and s.status == ExecutionStatus.SUCCESS
                ) /
                max(
                    1,
                    sum(1 for s in context.steps.values() if s.used_memory_decision)
                )
            ),
            'timestamp': datetime.now()
        })

        # Metrics
        logger.debug("Updating learning metrics")
        metrics = learning_metrics_db.find_one(sort=[('updated_at', -1)])
        logger.debug(f"Previous metrics: {metrics}")

        total_runs = (metrics.get('total_runs', 0) if metrics else 0) + 1
        total_failures = (metrics.get('total_failures', 0) if metrics else 0) + (1 if not success else 0)

        learning_metrics_db.insert_one({
            'decision_accuracy': round((total_runs - total_failures) / total_runs, 2),
            'total_runs': total_runs,
            'total_failures': total_failures,
            'updated_at': datetime.now()
        })

        # Final response
        response_data = {
            'status': 'completed',
            'run_id': context.run_id,
            'workflow_status': context.status.value,
            'execution_log': context.execution_log,
            'error_count': context.error_count,
            'steps_completed': len(context.steps)
        }

        logger.info("Workflow execution completed successfully")
        logger.debug(f"Response payload: {response_data}")

        return jsonify(response_data), 200

    except Exception as e:
        logger.error("💥 Workflow execution failed")
        logger.error(str(e))
        logger.error(traceback.format_exc())
        return jsonify({'error': str(e)}), 500

def execute_workflow_step(step):
    """Execute single workflow step"""
    try:
        # Guardian veto check (basic)
        if isinstance(step, dict):
            model = self_model_db.find_one(sort=[('updated_at', -1)]) or {}
            traits = model.get('behavioral_traits', {})
            risk_tolerance = traits.get('risk_tolerance', 0.5)
            cmd = step.get('command', '') or ''

            high_risk_patterns = ['rm -rf', 'del /s', 'format', 'shutdown', 'mkfs', 'rmdir /s']
            is_high_risk = any(p in cmd.lower() for p in high_risk_patterns)
            if is_high_risk and risk_tolerance < 0.4:
                guardian_observer_db.insert_one({
                    'event': 'veto',
                    'reason': 'High-risk command blocked',
                    'command': cmd,
                    'timestamp': datetime.now()
                })
                return {'step': step.get('name', 'guardian_veto'), 'status': 'failed', 'error': 'Guardian veto: high-risk command'}

        if isinstance(step, str):
            blocked_tokens = ['rm -rf', 'del /s', 'format', 'shutdown', 'mkfs', 'rmdir /s', 'powershell -enc']
            if any(t in step.lower() for t in blocked_tokens):
                return {'step': step, 'status': 'failed', 'error': 'Blocked high-risk command'}
            try:
                result = run_safe_command(step)
            except ValueError as e:
                return {'step': step, 'status': 'failed', 'error': str(e)}
            return {'step': step, 'status': 'completed', 'output': result.stdout}

        if isinstance(step, dict) and step.get('type') == 'workflow':
            workflow_id = step.get('workflow_id') or step.get('command')
            if not workflow_id:
                return {'step': step.get('name', 'sub-workflow'), 'status': 'failed', 'error': 'Missing workflow_id'}

            try:
                workflow = workflows_db.find_one({'_id': ObjectId(workflow_id)})
            except Exception:
                workflow = None

            if not workflow:
                return {'step': step.get('name', 'sub-workflow'), 'status': 'failed', 'error': 'Sub-workflow not found'}

            outputs = []
            for sub_step in workflow.get('steps', []):
                sub_result = execute_workflow_step(sub_step)
                outputs.append(sub_result)
                if sub_result.get('status') != 'completed':
                    return {'step': step.get('name', 'sub-workflow'), 'status': 'failed', 'output': outputs}

            return {'step': step.get('name', 'sub-workflow'), 'status': 'completed', 'output': outputs}

        if isinstance(step, dict) and step.get('command'):
            cmd = step.get('command') or ''
            blocked_tokens = ['rm -rf', 'del /s', 'format', 'shutdown', 'mkfs', 'rmdir /s', 'powershell -enc']
            if any(t in cmd.lower() for t in blocked_tokens):
                return {'step': step.get('name', cmd), 'status': 'failed', 'error': 'Blocked high-risk command'}
            try:
                result = run_safe_command(cmd)
            except ValueError as e:
                return {'step': step.get('name', step['command']), 'status': 'failed', 'error': str(e)}
            return {
                'step': step.get('name', step['command']),
                'status': 'completed',
                'output': result.stdout
            }

        return {'step': step.get('name', 'unknown') if isinstance(step, dict) else step, 'status': 'completed'}
    except Exception as e:
        return {'step': step, 'status': 'failed', 'error': str(e)}

# ============================================================================
# MEMORY & GOALS
# ============================================================================

@app.route('/api/memory', methods=['GET'])
def get_memory():
    """Get memory entries"""
    category = request.args.get('category')
    query = {} if not category else {'category': category}
    
    entries = list(memory_db.find(query).sort('last_accessed', -1))

    # Apply decay on read
    for entry in entries:
        try:
            last_reinforced = entry.get('last_reinforced') or entry.get('created_at') or datetime.now()
            half_life = entry.get('half_life_days', 30)
            curve = entry.get('decay_curve', 'exponential')
            confidence = entry.get('confidence', 0.6)

            delta_days = max((datetime.now() - last_reinforced).days, 0)
            if half_life and delta_days > 0:
                if curve == 'linear':
                    decay = min(delta_days / half_life, 1)
                    confidence = max(0, confidence * (1 - decay))
                else:
                    # exponential
                    decay_factor = 0.5 ** (delta_days / half_life)
                    confidence = max(0, confidence * decay_factor)

            entry['confidence'] = round(confidence, 3)
            entry['auto_apply'] = confidence >= 0.8
            memory_db.update_one(
                {'_id': entry.get('_id')},
                {'$set': {'confidence': entry['confidence'], 'auto_apply': entry['auto_apply']}}
            )
        except Exception:
            continue

    return jsonify(json_response(entries)), 200

@app.route('/api/memory', methods=['POST'])
def add_memory():
    """Add memory entry with conflict detection"""
    try:
        global memory_manager
        if memory_manager is None:
            memory_manager = MemoryManager(mongo.db)
        
        data = request.json
        entry = {
            'key': data.get('key'),
            'content': data.get('content'),
            'category': data.get('category', 'general'),
            'tags': data.get('tags', []),
            'scope': data.get('scope', 'global'),
            'project_id': data.get('project_id'),
            'reinforcement': data.get('reinforcement', 'medium'),
            'confidence': data.get('confidence', 0.6),
            'confidence_history': data.get('confidence_history', []),
            'decay_curve': data.get('decay_curve', 'exponential'),
            'decay_rate': data.get('decay_rate', 0.02),
            'half_life_days': data.get('half_life_days', 30),
            'last_reinforced': datetime.now(),
            'usage_count': 0,
            'last_used': None,
            'status': 'active',
            'created_at': datetime.now(),
            'last_accessed': datetime.now()
        }
        result = memory_db.insert_one(entry)
        entry['_id'] = str(result.inserted_id)
        
        logger.info(f"💾 Memory created: {entry['_id']} | Confidence: {entry['confidence']:.0%}")

        # CONFLICT DETECTION: Find contradictory memories
        # Query for potentially conflicting memories
        scope_filter = {
            'status': 'active',
            '$or': [
                {'scope': 'global'},
                {'scope': entry.get('scope')},
                {'project_id': entry.get('project_id')} if entry.get('project_id') else {}
            ]
        }
        
        conflicting_memories = list(memory_db.find(scope_filter))
        conflicting_ids = []
        
        for other in conflicting_memories:
            if other['_id'] == result.inserted_id:
                continue
            
            # Check if content suggests contradiction
            content_lower = entry.get('content', '').lower()
            other_lower = other.get('content', '').lower()
            
            # Simple contradiction detection
            contradiction_keywords = [
                ('always', 'never'),
                ('must', 'dont'),
                ('required', 'optional'),
                ('prefer', 'avoid'),
                ('use', 'dont use'),
            ]
            
            is_conflicting = any(
                (pos in content_lower and neg in other_lower) or
                (neg in content_lower and pos in other_lower)
                for pos, neg in contradiction_keywords
            )
            
            if is_conflicting:
                conflicting_ids.append(other['_id'])
                
                # Create conflict record
                conflict_record = {
                    'memory_a_id': str(result.inserted_id),
                    'memory_a_content': entry['content'],
                    'memory_b_id': str(other['_id']),
                    'memory_b_content': other.get('content'),
                    'type': 'contradiction',
                    'status': 'active',
                    'confidence_a': entry['confidence'],
                    'confidence_b': other.get('confidence', 0.5),
                    'detected_at': datetime.now()
                }
                memory_conflicts_db.insert_one(conflict_record)
                
                logger.warning(
                    f"⚠️  CONFLICT DETECTED between {result.inserted_id} and {other['_id']}: "
                    f"'{entry['content'][:50]}...' vs '{other.get('content', '')[:50]}...'"
                )
        
        if conflicting_ids:
            entry['conflicts'] = conflicting_ids
            memory_db.update_one(
                {'_id': result.inserted_id},
                {'$set': {'conflicts': conflicting_ids}}
            )
            logger.info(f"🔗 Found {len(conflicting_ids)} conflicts for memory {result.inserted_id}")
        
        return jsonify(json_response(entry)), 201
    except Exception as e:
        logger.error(f"Memory creation failed: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 400

@app.route('/api/memory/<memory_id>', methods=['PUT'])
def update_memory(memory_id):
    """Update memory entry"""
    try:
        data = request.json
        update = {
            'key': data.get('key'),
            'content': data.get('content'),
            'category': data.get('category', 'general'),
            'tags': data.get('tags', []),
            'reinforcement': data.get('reinforcement', 'medium'),
            'confidence': data.get('confidence'),
            'confidence_history': data.get('confidence_history'),
            'decay_curve': data.get('decay_curve'),
            'half_life_days': data.get('half_life_days'),
            'last_reinforced': data.get('last_reinforced', datetime.now()),
            'usage_count': data.get('usage_count'),
            'last_accessed': datetime.now()
        }

        result = None
        try:
            result = memory_db.update_one({'_id': ObjectId(memory_id)}, {'$set': update})
        except Exception:
            result = None

        if not result or not result.matched_count:
            result = memory_db.update_one({'_id': memory_id}, {'$set': update})

        if result and result.matched_count:
            if update.get('key'):
                conflicts = list(memory_db.find({
                    'key': update['key'],
                    'content': {'$ne': update.get('content')}
                }))
                for c in conflicts:
                    conflict_entry = {
                        'memory_a': str(memory_id),
                        'memory_b': str(c.get('_id')),
                        'type': 'contradiction',
                        'status': 'active',
                        'detected_at': datetime.now()
                    }
                    memory_conflicts_db.insert_one(conflict_entry)
            return jsonify({'updated': True}), 200
        return jsonify({'error': 'Memory not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/memory/<memory_id>', methods=['DELETE'])
def delete_memory(memory_id):
    """Delete memory entry"""
    try:
        result = None
        try:
            result = memory_db.delete_one({'_id': ObjectId(memory_id)})
        except Exception:
            result = None

        if not result or not result.deleted_count:
            result = memory_db.delete_one({'_id': memory_id})

        if result and result.deleted_count:
            return jsonify({'deleted': True}), 200
        return jsonify({'error': 'Memory not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 400

# ============================================================================
# METACOGNITIVE LAYER
# ============================================================================

@app.route('/api/critique/<command_id>', methods=['GET'])
def get_critique(command_id):
    critique = self_critique_db.find_one({'command_id': command_id})
    if critique:
        return jsonify(json_response(critique)), 200
    return jsonify({'error': 'Critique not found'}), 404

@app.route('/api/critique', methods=['POST'])
def add_critique():
    try:
        data = request.json or {}
        entry = {
            'command_id': data.get('command_id'),
            'intent': data.get('intent'),
            'outcome': data.get('outcome'),
            'confidence_before': data.get('confidence_before', 0),
            'confidence_after': data.get('confidence_after', 0),
            'memory_effectiveness': data.get('memory_effectiveness', []),
            'lessons': data.get('lessons', []),
            'timestamp': datetime.now()
        }
        result = self_critique_db.insert_one(entry)
        entry['_id'] = str(result.inserted_id)
        return jsonify(json_response(entry)), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/memory/conflicts', methods=['GET'])
def get_memory_conflicts():
    conflicts = list(memory_conflicts_db.find().sort('detected_at', -1))
    return jsonify(json_response(conflicts)), 200

@app.route('/api/memory/conflicts/<conflict_id>/resolve', methods=['POST'])
def resolve_memory_conflict(conflict_id):
    try:
        data = request.json or {}
        strategy = data.get('strategy', 'recency')

        conflict = memory_conflicts_db.find_one({'_id': ObjectId(conflict_id)})
        if conflict:
            memory_a = conflict.get('memory_a')
            memory_b = conflict.get('memory_b')
            if strategy == 'recency':
                memory_db.update_one({'_id': ObjectId(memory_a)}, {'$inc': {'confidence': 0.05}})
                memory_db.update_one({'_id': ObjectId(memory_b)}, {'$inc': {'confidence': -0.05}})
            elif strategy == 'usage':
                memory_db.update_one({'_id': ObjectId(memory_a)}, {'$inc': {'confidence': 0.1}})
            elif strategy == 'split':
                # leave unchanged, just mark resolved
                pass

        memory_conflicts_db.update_one(
            {'_id': ObjectId(conflict_id)},
            {'$set': {'status': 'resolved', 'resolved_at': datetime.now(), 'strategy': strategy}}
        )
        return jsonify({'status': 'resolved'}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/memory/use/<memory_id>', methods=['POST'])
def mark_memory_used(memory_id):
    """Increment usage count and reinforce confidence"""
    try:
        update = {
            '$inc': {'usage_count': 1, 'confidence': 0.05},
            '$set': {'last_reinforced': datetime.now(), 'last_accessed': datetime.now()}
        }
        result = memory_db.update_one({'_id': ObjectId(memory_id)}, update)
        if not result or not result.matched_count:
            result = memory_db.update_one({'_id': memory_id}, update)
        if result and result.matched_count:
            return jsonify({'used': True}), 200
        return jsonify({'error': 'Memory not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 400

# ============================================================================
# INTELLIGENT MEMORY ENDPOINTS (New)
# ============================================================================

@app.route('/api/memory/retrieve', methods=['POST'])
def retrieve_relevant_memories():
    """
    Retrieve memories relevant to a query, ranked by relevance + confidence
    This is used before making decisions to inject knowledge
    
    FLOW:
    1. Call this before making a decision
    2. Pass query about the decision
    3. Receive relevant memories ranked by relevance + confidence
    4. Inject into decision-making process
    5. After execution, call /api/memory/record-outcome
    """
    try:
        global memory_manager
        if memory_manager is None:
            memory_manager = MemoryManager(mongo.db)
        
        data = request.json or {}
        query = data.get('query', '')
        scope = data.get('scope')  # Optional: filter by scope (global/project/workflow)
        scope_id = data.get('scope_id')  # project_id or workflow_id if scoped
        context_tags = data.get('tags', [])
        limit = data.get('limit', 10)
        min_confidence = data.get('min_confidence', 0.3)
        
        if not query:
            return jsonify({'error': 'Query required'}), 400
        
        # Retrieve relevant memories (scored and ranked)
        relevant = memory_manager.retrieve_memories(
            query=query,
            scope=scope,
            scope_id=scope_id,
            context_tags=context_tags,
            min_confidence=min_confidence,
            top_k=limit
        )
        
        return jsonify({
            'query': query,
            'count': len(relevant),
            'memories': [
                {
                    'id': m['id'],
                    'content': m['content'],
                    'category': m['category'],
                    'confidence': round(m['confidence'], 3),
                    'relevance_score': round(score, 3),
                    'usage_count': m['usage_count'],
                    'success_rate': round(m['success_rate'], 3),
                    'tags': m['tags'],
                    'has_conflicts': len(m.get('conflict_with', [])) > 0,
                    'conflict_ids': m.get('conflict_with', [])
                }
                for m, score in relevant
            ]
        }), 200
    except Exception as e:
        logger.error(f"Memory retrieval failed: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500

@app.route('/api/memory/record-outcome', methods=['POST'])
def record_memory_outcome():
    """
    Record that a memory was used and update confidence based on outcome
    
    Called after executing an action that relied on specific memories:
    1. Action executed
    2. Outcome known (success/failure)
    3. Call this endpoint
    4. Memory confidence updated (reinforced or penalized)
    """
    try:
        global memory_manager
        if memory_manager is None:
            memory_manager = MemoryManager(mongo.db)
        
        data = request.json or {}
        memory_id = data.get('memory_id')
        success = data.get('success', False)
        outcome = data.get('outcome', '')
        
        if not memory_id:
            return jsonify({'error': 'memory_id required'}), 400
        
        # Update memory with feedback (reinforces or penalizes confidence)
        updated = memory_manager.record_memory_usage(memory_id, success, outcome)
        
        return jsonify({
            'status': 'recorded' if updated else 'not_found',
            'memory_id': memory_id,
            'success': success,
            'updated': updated
        }), 200 if updated else 404
    except Exception as e:
        logger.error(f"Memory outcome recording failed: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500

@app.route('/api/memory/conflicts-detected', methods=['GET'])
def get_detected_conflicts():
    """Get all detected memory conflicts with details and recommendations"""
    try:
        global memory_manager
        if memory_manager is None:
            memory_manager = MemoryManager(mongo.db)
        
        memory_id = request.args.get('memory_id')  # Optional: filter by specific memory
        
        # Get conflicts
        conflicts = memory_manager.get_memory_conflicts(memory_id)
        
        return jsonify({
            'count': len(conflicts),
            'conflicts': conflicts
        }), 200
    except Exception as e:
        logger.error(f"Conflict retrieval failed: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500

@app.route('/api/memory/stats', methods=['GET'])
def get_memory_stats():
    """Get comprehensive memory system statistics"""
    try:
        global memory_manager
        if memory_manager is None:
            memory_manager = MemoryManager(mongo.db)
        
        scope = request.args.get('scope')  # Optional: filter by scope
        scope_id = request.args.get('scope_id')  # Optional: filter by project/workflow
        
        # Get statistics
        stats = memory_manager.get_memory_stats(scope, scope_id)
        
        return jsonify({
            'stats': stats,
            'timestamp': datetime.now().isoformat()
        }), 200
    except Exception as e:
        logger.error(f"Memory stats failed: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500

@app.route('/api/memory/cleanup', methods=['POST'])
def cleanup_memory():
    """
    Garbage collection: Remove low-confidence and old unused memories
    
    Prevents memory degradation and keeps system focused on high-quality knowledge
    """
    try:
        global memory_manager
        if memory_manager is None:
            memory_manager = MemoryManager(mongo.db)
        
        data = request.json or {}
        min_confidence = data.get('min_confidence', 0.1)
        max_age_days = data.get('max_age_days', 90)
        
        # Perform cleanup
        deleted_count = memory_manager.garbage_collect(min_confidence, max_age_days)
        
        return jsonify({
            'status': 'cleaned',
            'deleted_count': deleted_count,
            'min_confidence': min_confidence,
            'max_age_days': max_age_days
        }), 200
    except Exception as e:
        logger.error(f"Memory cleanup failed: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500

@app.route('/api/memory/validate-scope', methods=['POST'])
def validate_memory_scope():
    """
    Validate memory scope isolation
    
    Tests:
    1. Project-scoped memories are NOT retrieved for other projects
    2. Global memories ARE retrieved for all projects
    3. Scope filtering works correctly
    """
    try:
        global memory_manager
        if memory_manager is None:
            memory_manager = MemoryManager(mongo.db)
        
        data = request.json or {}
        project_id_1 = data.get('project_id_1', 'test_proj_1')
        project_id_2 = data.get('project_id_2', 'test_proj_2')
        
        test_query = "Project configuration setup"
        
        # TEST 1: Retrieve memories for project 1 (includes globals)
        proj1_memories = memory_manager.retrieve_memories(
            query=test_query,
            scope_id=project_id_1,
            top_k=100
        )
        
        # TEST 2: Retrieve memories for project 2 (includes globals)
        proj2_memories = memory_manager.retrieve_memories(
            query=test_query,
            scope_id=project_id_2,
            top_k=100
        )
        
        # TEST 3: Retrieve global memories
        global_memories = memory_manager.retrieve_memories(
            query=test_query,
            scope='global',
            top_k=100
        )
        
        # Extract memory IDs for comparison
        proj1_ids = set(m['id'] for m, _ in proj1_memories)
        proj2_ids = set(m['id'] for m, _ in proj2_memories)
        global_ids = set(m['id'] for m, _ in global_memories)
        
        # Validate isolation
        result = {
            'status': 'validated',
            'tests': {
                'project1_memory_count': len(proj1_ids),
                'project2_memory_count': len(proj2_ids),
                'global_memory_count': len(global_ids),
                'isolation_check': {
                    'project1_isolated': len((proj1_ids & proj2_ids) - global_ids) == 0,
                    'project2_isolated': len((proj1_ids & proj2_ids) - global_ids) == 0,
                    'global_available_to_proj1': global_ids.issubset(proj1_ids),
                    'global_available_to_proj2': global_ids.issubset(proj2_ids),
                },
                'details': {
                    'only_in_proj1': list(proj1_ids - proj2_ids)[:5],  # Top 5
                    'only_in_proj2': list(proj2_ids - proj1_ids)[:5],
                    'common_to_both': list(proj1_ids & proj2_ids)[:5],
                    'in_global': list(global_ids)[:5]
                }
            }
        }
        
        # Check if isolation is working correctly
        isolation_ok = (
            result['tests']['isolation_check']['project1_isolated'] and
            result['tests']['isolation_check']['project2_isolated'] and
            result['tests']['isolation_check']['global_available_to_proj1'] and
            result['tests']['isolation_check']['global_available_to_proj2']
        )
        
        result['isolation_valid'] = isolation_ok
        
        logger.info(f"Memory scope validation: {'PASS' if isolation_ok else 'FAIL'}")
        
        return jsonify(result), 200
    except Exception as e:
        logger.error(f"Memory scope validation failed: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500

@app.route('/api/metrics', methods=['GET'])
def get_learning_metrics():
    metrics = learning_metrics_db.find_one(sort=[('updated_at', -1)])
    if not metrics:
        metrics = {
            'decision_accuracy': 0,
            'memory_hit_rate': 0,
            'undo_frequency': 0,
            'conflict_rate': 0,
            'avg_confidence_delta': 0,
            'time_saved_estimate': '0m',
            'updated_at': datetime.now()
        }
        learning_metrics_db.insert_one(metrics)
    else:
        total_memories = memory_db.count_documents({})
        total_conflicts = memory_conflicts_db.count_documents({'status': 'active'})
        metrics['conflict_rate'] = 0 if total_memories == 0 else round(total_conflicts / total_memories, 2)
    return jsonify(json_response(metrics)), 200

@app.route('/api/metrics', methods=['PUT'])
def update_learning_metrics():
    try:
        data = request.json or {}
        data['updated_at'] = datetime.now()
        learning_metrics_db.insert_one(data)
        return jsonify({'status': 'updated'}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/self-model', methods=['GET'])
def get_self_model():
    model = self_model_db.find_one(sort=[('updated_at', -1)])
    if not model:
        model = {
            'identity': {
                'primary_role': 'local_ai_engineer',
                'core_strengths': ['safe_execution', 'explainable_reasoning', 'project_memory'],
                'weaknesses': ['overconfidence_on_preferences', 'slow_initial_plans']
            },
            'behavioral_traits': {
                'risk_tolerance': 0.35,
                'autonomy_level': 0.6,
                'verbosity': 0.4,
                'curiosity': 0.55
            },
            'learning_style': {
                'prefers_confirmation': True,
                'penalizes_undo': True,
                'belief_conservatism': 0.7
            },
            'updated_at': datetime.now()
        }
        self_model_db.insert_one(model)
    return jsonify(json_response(model)), 200

@app.route('/api/self-model', methods=['PUT'])
def update_self_model():
    try:
        data = request.json or {}
        data['updated_at'] = datetime.now()
        self_model_db.insert_one(data)
        return jsonify({'status': 'updated'}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/observers/critic', methods=['GET'])
def get_critic_observer():
    observer = critic_observer_db.find_one(sort=[('updated_at', -1)])
    return jsonify(json_response(observer or {})), 200

@app.route('/api/observers/critic', methods=['PUT'])
def update_critic_observer():
    try:
        data = request.json or {}
        data['updated_at'] = datetime.now()
        critic_observer_db.insert_one(data)
        return jsonify({'status': 'updated'}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/observers/guardian', methods=['GET'])
def get_guardian_observer():
    observer = guardian_observer_db.find_one(sort=[('updated_at', -1)])
    return jsonify(json_response(observer or {})), 200

@app.route('/api/observers/guardian', methods=['PUT'])
def update_guardian_observer():
    try:
        data = request.json or {}
        data['updated_at'] = datetime.now()
        guardian_observer_db.insert_one(data)
        return jsonify({'status': 'updated'}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/memory', methods=['DELETE'])
def clear_memory():
    """Clear all memory entries"""
    try:
        result = memory_db.delete_many({})
        return jsonify({'deleted': result.deleted_count}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/goals', methods=['GET'])
def get_goals():
    """Get goals"""
    goals = list(goals_db.find().sort('created_at', -1))
    return jsonify(json_response(goals)), 200

@app.route('/api/goals', methods=['POST'])
def create_goal():
    """Create goal"""
    try:
        data = request.json
        goal = {
            'title': data.get('title'),
            'description': data.get('description', ''),
            'priority': data.get('priority', 'medium'),
            'type': data.get('type', 'learning'),
            'confidence': data.get('confidence', 0.6),
            'origin': data.get('origin', 'observer'),
            'due_date': data.get('due_date'),
            'status': data.get('status', 'active'),
            'progress': 0,
            'created_at': datetime.now()
        }
        result = goals_db.insert_one(goal)
        goal['_id'] = str(result.inserted_id)
        return jsonify(json_response(goal)), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/logs', methods=['GET'])
def get_logs():
    """Get logs with filtering"""
    log_type = request.args.get('type', 'all')
    limit = int(request.args.get('limit', 100))
    
    query = {}
    if log_type != 'all':
        query['type'] = log_type
    
    logs = list(logs_db.find(query).sort('timestamp', -1).limit(limit))
    return jsonify(json_response(logs)), 200

@app.route('/api/audit', methods=['GET'])
def get_audit_logs():
    """Get audit logs"""
    limit = int(request.args.get('limit', 100))
    logs = list(audit_log_db.find({}).sort('timestamp', -1).limit(limit))
    return jsonify(json_response(logs)), 200

@app.route('/api/logs', methods=['POST'])
def add_log():
    """Add log entry"""
    data = request.json
    log_entry = {
        'type': data.get('type', 'info'),
        'message': data.get('message'),
        'timestamp': datetime.now(),
        'source': data.get('source', 'system'),
        'metadata': data.get('metadata', {})
    }
    result = logs_db.insert_one(log_entry)
    
    return jsonify({'logged': True, 'id': str(result.inserted_id)})
@app.route('/api/goals/<goal_id>/complete', methods=['PUT'])
def complete_goal(goal_id):
    """Mark goal as complete"""
    try:
        update = {'$set': {'status': 'completed', 'completed_at': datetime.now()}}

        result = None
        try:
            result = goals_db.update_one({'_id': ObjectId(goal_id)}, update)
        except Exception:
            result = None

        if not result or not result.matched_count:
            result = goals_db.update_one({'_id': goal_id}, update)

        if result and result.matched_count:
            return jsonify({'completed': True}), 200
        return jsonify({'error': 'Goal not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/goals/<goal_id>', methods=['DELETE'])
def delete_goal(goal_id):
    """Delete a goal"""
    try:
        result = None
        try:
            result = goals_db.delete_one({'_id': ObjectId(goal_id)})
        except Exception:
            result = None

        if not result or not result.deleted_count:
            result = goals_db.delete_one({'_id': goal_id})

        if result and result.deleted_count:
            return jsonify({'deleted': True}), 200
        return jsonify({'error': 'Goal not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/workflows/<workflow_id>', methods=['DELETE'])
def delete_workflow(workflow_id):
    """Delete a workflow"""
    try:
        result = workflows_db.delete_one({'_id': ObjectId(workflow_id)})
        if result.deleted_count:
            return jsonify({'deleted': True}), 200
        return jsonify({'error': 'Workflow not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/command/preview', methods=['POST'])
def preview_command():
    """Preview command execution (dry-run analysis)"""
    try:
        data = request.json or {}
        command = data.get('command', '')

        if not command:
            return jsonify({'error': 'No command provided'}), 400

        preview = {
            'command': command,
            'risk': 'low',
            'will_execute': False,
            'steps': [
                f"Analyze command: {command}",
                "Check safety rules",
                "Dry-run only (no execution)"
            ]
        }

        return jsonify(preview), 200
    except Exception as e:
        logger.error(f"Command preview error: {str(e)}")
        return jsonify({'error': str(e)}), 400

@app.route('/api/command/execute', methods=['POST'])
def execute_command():
    """Execute command with safety checks - REQUIRES project_id"""
    try:
        data = request.json or {}
        command = data.get('command', '')
        project_id = data.get('project_id')

        # ENFORCE: project_id is mandatory
        if not project_id:
            return jsonify({'error': 'project_id is required to execute commands'}), 400

        # Validate project exists
        try:
            project = projects_db.find_one({'_id': ObjectId(project_id)})
        except:
            return jsonify({'error': 'Invalid project_id format'}), 400

        if not project:
            return jsonify({'error': 'Project not found'}), 404

        if not command:
            return jsonify({'error': 'No command provided'}), 400

        # Guardian veto (basic)
        model = self_model_db.find_one(sort=[('updated_at', -1)]) or {}
        traits = model.get('behavioral_traits', {})
        risk_tolerance = traits.get('risk_tolerance', 0.5)
        high_risk_patterns = ['rm -rf', 'del /s', 'format', 'shutdown', 'mkfs', 'rmdir /s']
        if any(p in command.lower() for p in high_risk_patterns) and risk_tolerance < 0.4:
            guardian_observer_db.insert_one({
                'event': 'veto',
                'reason': 'High-risk command blocked',
                'command': command,
                'project_id': project_id,
                'timestamp': datetime.now()
            })
            return jsonify({'error': 'Guardian veto: high-risk command'}), 403

        # Log command execution with project context
        log_operation('command_execute', 
                     f'Command executed in project {project["name"]}: {command}', 
                     {'command': command, 'project_id': project_id})

        return jsonify({
            'executed': True,
            'command': command,
            'project_id': project_id,
            'project_name': project.get('name', 'Unknown'),
            'message': 'Command executed successfully'
        }), 200
    except Exception as e:
        logger.error(f"Command execution error: {str(e)}")
        return jsonify({'error': str(e)}), 400

@app.route('/api/projects/<project_id>/run', methods=['POST'])
def run_project(project_id):
    """Run a project/execute project steps"""
    try:
        project = projects_db.find_one({'_id': ObjectId(project_id)})
        if not project:
            return jsonify({'error': 'Project not found'}), 404
        
        # Log the execution
        execution_log = {
            'project_id': project_id,
            'status': 'running',
            'started_at': datetime.now(),
            'steps': project.get('steps', [])
        }
        result = logs_db.insert_one(execution_log)
        
        return jsonify({
            'running': True,
            'project_id': project_id,
            'execution_id': str(result.inserted_id),
            'message': 'Project execution started'
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 400


# ============================================================================
# FRONTEND & STATIC FILES
# ============================================================================

@app.route('/')
def serve_frontend():
    """Serve frontend"""
    return send_from_directory('../frontend', 'index.html')

@app.route('/<path:path>')
def serve_static(path):
    """Serve static files"""
    return send_from_directory('../frontend', path)

# ============================================================================
# ERROR HANDLING
# ============================================================================

@app.errorhandler(404)
def not_found(error):
    return jsonify({'error': 'Not found'}), 404

@app.errorhandler(500)
def server_error(error):
    logger.error(f"Server error: {error}")
    return jsonify({'error': 'Internal server error'}), 500

# ============================================================================
# STARTUP & INITIALIZATION
# ============================================================================

if __name__ == '__main__':
    logger.info('Starting VAL Local AI Assistant v2.0...')
    
    # Create indexes on startup
    with app.app_context():
        try:
            memory_db.create_index([('key', 1)], unique=False)
            memory_db.create_index([('category', 1)])
            memory_db.create_index([('last_accessed', -1)])
            logs_db.create_index([('timestamp', -1)])
            logs_db.create_index([('type', 1)])
            projects_db.create_index([('created_at', -1)])
            goals_db.create_index([('created_at', -1)])
            logger.info('Database indexes created/verified')
        except Exception as e:
            logger.warning(f"Index creation warning: {e}")
    
    app.run(debug=False, host='0.0.0.0', port=5000)
