"""
MongoDB Database Initialization Script (v2.0)
Populates the database with sample data and initializes all collections
"""

from pymongo import MongoClient
from datetime import datetime, timedelta
import random

# Connect to MongoDB
client = MongoClient('mongodb://localhost:27017/')
db = client.val_assistant

# Clear existing data
print("Clearing existing collections...")
for collection_name in db.list_collection_names():
    if collection_name not in ['system.indexes']:
        db[collection_name].delete_many({})

print("Creating indexes...")
# Create all necessary indexes
db.memory.create_index([('category', 1)])
db.memory.create_index([('last_accessed', -1)])
db.logs.create_index([('timestamp', -1)])
db.logs.create_index([('type', 1)])
db.projects.create_index([('created_at', -1)])
db.goals.create_index([('created_at', -1)])

# ============================================================================
# PREFERENCES
# ============================================================================

print("Setting up user preferences...")
db.preferences.insert_one({
    'key': 'preferences',
    'value': {
        'default_project_location': './projects',
        'theme': 'dark',
        'voice_enabled': True,
        'voice_mode': 'normal',
        'wake_word': 'Hey Raj',
        'auto_confirm': False,
        'language': 'en-US',
        'speech_rate': 1.0
    },
    'last_updated': datetime.now()
})

# ============================================================================
# SAFETY RULES
# ============================================================================

print("Setting up safety rules...")
safety_rules = [
    {
        'rule': 'git_reset_hard',
        'description': 'Require confirmation for git reset --hard operations',
        'requires_confirmation': True,
        'severity': 'critical',
        'pattern': 'git.*reset.*hard'
    },
    {
        'rule': 'delete_recursive',
        'description': 'Require confirmation for recursive directory deletion',
        'requires_confirmation': True,
        'severity': 'critical',
        'pattern': 'rm.*-r|rmtree'
    },
    {
        'rule': 'install_package',
        'description': 'Require confirmation for package installation',
        'requires_confirmation': True,
        'severity': 'high',
        'pattern': 'npm install|pip install|cargo add'
    },
    {
        'rule': 'modify_config',
        'description': 'Warn when modifying critical config files',
        'requires_confirmation': True,
        'severity': 'medium',
        'pattern': '.env|package.json|requirements.txt'
    }
]
db.safety_rules.insert_many(safety_rules)

# ============================================================================
# SAMPLE PROJECTS
# ============================================================================

print("Inserting sample projects...")
projects = [
    {
        'name': 'dashboard-app',
        'description': 'React + Vite dashboard with analytics and real-time charts',
        'type': 'react',
        'path': './projects/dashboard-app',
        'blueprint': None,
        'health': 'good',
        'created_at': datetime.now() - timedelta(days=5),
        'updated_at': datetime.now() - timedelta(hours=2),
        'status': 'active'
    },
    {
        'name': 'api-backend',
        'description': 'Flask REST API with JWT authentication and MongoDB',
        'type': 'flask',
        'path': './projects/api-backend',
        'blueprint': None,
        'health': 'good',
        'created_at': datetime.now() - timedelta(days=10),
        'updated_at': datetime.now() - timedelta(days=1),
        'status': 'active'
    },
    {
        'name': 'mobile-app',
        'description': 'Flutter mobile application for iOS and Android',
        'type': 'flutter',
        'path': './projects/mobile-app',
        'blueprint': None,
        'health': 'warning',
        'created_at': datetime.now() - timedelta(days=15),
        'updated_at': datetime.now() - timedelta(days=3),
        'status': 'active'
    },
    {
        'name': 'data-analyzer',
        'description': 'Python data analysis and ML scripts with Jupyter notebooks',
        'type': 'python',
        'path': './projects/data-analyzer',
        'blueprint': None,
        'health': 'critical',
        'created_at': datetime.now() - timedelta(days=20),
        'updated_at': datetime.now() - timedelta(days=7),
        'status': 'active'
    }
]
db.projects.insert_many(projects)

# ============================================================================
# SAMPLE WORKFLOWS
# ============================================================================

print("Inserting sample workflows...")
workflows = [
    {
        'name': 'React Project Setup',
        'description': 'Standard React + TypeScript + Vite setup with ESLint and Prettier',
        'trigger': 'manual',
        'steps': [
            'Create project directory structure',
            'Initialize Vite with React template',
            'Install core dependencies (react, react-dom, react-router)',
            'Setup TypeScript configuration',
            'Install dev dependencies (Tailwind, ESLint, Prettier)',
            'Create folder structure (src/components, src/pages, etc)',
            'Initialize Git repository',
            'Create initial README.md and .gitignore'
        ],
        'created_at': datetime.now() - timedelta(days=20),
        'last_run': datetime.now() - timedelta(days=2),
        'run_count': 8
    },
    {
        'name': 'Daily Health Check',
        'description': 'Automated system and project health diagnostics',
        'trigger': 'scheduled',
        'steps': [
            'Check MongoDB connection',
            'Verify Ollama service status',
            'Check system disk space and memory',
            'Scan all projects for health issues',
            'Validate dependency versions',
            'Generate health report',
            'Log results to database'
        ],
        'created_at': datetime.now() - timedelta(days=30),
        'last_run': datetime.now() - timedelta(hours=1),
        'run_count': 45
    },
    {
        'name': 'Install Dependencies',
        'description': 'Smart dependency installation based on project type',
        'trigger': 'manual',
        'steps': [
            'Detect project type',
            'Install core dependencies',
            'Install dev dependencies',
            'Verify installation',
            'Update lock file'
        ],
        'created_at': datetime.now() - timedelta(days=15),
        'last_run': datetime.now() - timedelta(days=1),
        'run_count': 12
    },
    {
        'name': 'Code Quality Check',
        'description': 'Run linting, formatting, and type checking',
        'trigger': 'manual',
        'steps': [
            'Run ESLint for JavaScript/TypeScript',
            'Run Pylint for Python',
            'Format code with Prettier/Black',
            'Run type checker (TypeScript, mypy)',
            'Generate report'
        ],
        'created_at': datetime.now() - timedelta(days=12),
        'last_run': None,
        'run_count': 0
    }
]
db.workflows.insert_many(workflows)

# ============================================================================
# SAMPLE MEMORY ITEMS
# ============================================================================

print("Inserting sample memory items...")
memory_items = [
    {
        'key': 'preferred_framework',
        'content': 'React with TypeScript and Vite for web apps, Flutter for mobile',
        'category': 'preference',
        'created_at': datetime.now() - timedelta(days=30),
        'last_accessed': datetime.now() - timedelta(hours=3)
    },
    {
        'key': 'code_style',
        'content': 'Functional components with hooks, ESLint + Prettier for formatting',
        'category': 'preference',
        'created_at': datetime.now() - timedelta(days=25),
        'last_accessed': datetime.now() - timedelta(days=1)
    },
    {
        'key': 'flask_best_practices',
        'content': 'Use Blueprints for routes, Flask-CORS for APIs, SQLAlchemy for ORM, PyMongo for MongoDB',
        'category': 'knowledge',
        'created_at': datetime.now() - timedelta(days=15),
        'last_accessed': datetime.now() - timedelta(days=2)
    },
    {
        'key': 'mongodb_tips',
        'content': 'Always create indexes on frequently queried fields, use aggregation pipeline for complex queries, proper connection pooling',
        'category': 'knowledge',
        'created_at': datetime.now() - timedelta(days=10),
        'last_accessed': datetime.now() - timedelta(hours=5)
    },
    {
        'key': 'standard_react_command',
        'content': 'npm create vite@latest my-app -- --template react-ts',
        'category': 'workflow',
        'created_at': datetime.now() - timedelta(days=20),
        'last_accessed': datetime.now() - timedelta(hours=2)
    },
    {
        'key': 'git_workflow',
        'content': 'Feature branches: git checkout -b feature/xyz, commit with meaningful messages, create PR for review',
        'category': 'workflow',
        'created_at': datetime.now() - timedelta(days=18),
        'last_accessed': datetime.now() - timedelta(days=3)
    },
    {
        'key': 'last_successful_deployment',
        'content': 'Deployed dashboard-app to production with zero downtime using Docker',
        'category': 'history',
        'created_at': datetime.now() - timedelta(days=2),
        'last_accessed': datetime.now() - timedelta(hours=12)
    }
]
db.memory.insert_many(memory_items)

# ============================================================================
# SAMPLE GOALS
# ============================================================================

print("Inserting sample goals...")
goals = [
    {
        'title': 'Complete Dashboard MVP',
        'description': 'Build fully functional dashboard with user authentication, data visualization, and real-time updates',
        'priority': 'high',
        'status': 'active',
        'progress': 65,
        'created_at': datetime.now() - timedelta(days=7),
        'due_date': datetime.now() + timedelta(days=7),
        'completed_at': None
    },
    {
        'title': 'Integrate Ollama for AI Features',
        'description': 'Add AI-powered code explanation, intent extraction, and blueprint generation using Ollama locally',
        'priority': 'high',
        'status': 'active',
        'progress': 45,
        'created_at': datetime.now() - timedelta(days=5),
        'due_date': datetime.now() + timedelta(days=10),
        'completed_at': None
    },
    {
        'title': 'Setup Production Deployment',
        'description': 'Configure CI/CD pipeline with GitHub Actions, Docker containerization, and automated testing',
        'priority': 'medium',
        'status': 'active',
        'progress': 25,
        'created_at': datetime.now() - timedelta(days=3),
        'due_date': datetime.now() + timedelta(days=21),
        'completed_at': None
    },
    {
        'title': 'Write Complete Documentation',
        'description': 'Create user guide, API documentation, architecture overview, and deployment instructions',
        'priority': 'medium',
        'status': 'active',
        'progress': 40,
        'created_at': datetime.now() - timedelta(days=10),
        'due_date': datetime.now() + timedelta(days=30),
        'completed_at': None
    },
    {
        'title': 'Implement Voice Recognition',
        'description': 'Add offline voice recognition with Vosk and voice feedback with pyttsx3',
        'priority': 'low',
        'status': 'active',
        'progress': 0,
        'created_at': datetime.now() - timedelta(days=2),
        'due_date': datetime.now() + timedelta(days=45),
        'completed_at': None
    }
]
db.goals.insert_many(goals)

# ============================================================================
# SAMPLE LOGS
# ============================================================================

print("Inserting sample logs...")
log_templates = {
    'info': [
        'System initialized successfully',
        'MongoDB connection established',
        'All dependencies verified',
        'Health check completed - all systems operational',
        'Memory initialized with default preferences',
        'Safety rules loaded and verified'
    ],
    'warning': [
        'High memory usage detected: 85% utilized',
        'Slow response time on API endpoint: 2.3s',
        'Deprecated package detected: lodash (use native ES6)',
        'Disk space low: 15% remaining',
        'API timeout on external request'
    ],
    'error': [
        'Failed to connect to Ollama service',
        'Database connection timeout after 30s retry',
        'Invalid configuration in .env file',
        'Missing required environment variable: MONGO_URI',
        'File permission denied when creating project directory'
    ],
    'decision': [
        'Selected React over Vue for better TypeScript support and ecosystem',
        'Chose MongoDB over PostgreSQL for flexible schema and document model',
        'Decided to use Vite instead of Create React App for 5x faster builds',
        'Implemented soft-delete instead of hard-delete for data recovery',
        'Selected Ollama for offline AI capabilities'
    ],
    'command': [
        'Created new React project: dashboard-app',
        'Installed 24 dependencies for api-backend',
        'Ran health scan on all active projects',
        'Executed workflow: React Project Setup',
        'Generated blueprint for Flutter mobile app'
    ]
}

logs = []
for _ in range(60):
    log_type = random.choice(list(log_templates.keys()))
    message = random.choice(log_templates[log_type])
    logs.append({
        'type': log_type,
        'description': message,
        'timestamp': datetime.now() - timedelta(hours=random.randint(0, 72)),
        'source': 'system' if log_type in ['info', 'warning', 'error'] else 'user' if log_type == 'command' else 'ai',
        'severity': 'info' if log_type in ['info', 'decision'] else 'warning' if log_type == 'warning' else 'error',
        'metadata': {}
    })

db.logs.insert_many(logs)

# ============================================================================
# UNDO STACK SAMPLE
# ============================================================================

print("Setting up undo system...")
undo_ops = [
    {
        'timestamp': datetime.now() - timedelta(hours=2),
        'operation': 'create_project',
        'details': {'project_id': 'test_id_1', 'path': './projects/test-project'},
        'status': 'undone'
    },
    {
        'timestamp': datetime.now() - timedelta(hours=1),
        'operation': 'add_dependency',
        'details': {'package': 'express', 'project_id': 'test_id_2'},
        'status': 'pending'
    }
]
db.undo_stack.insert_many(undo_ops)

# ============================================================================
# INITIAL SESSION
# ============================================================================

print("Creating initial session...")
db.sessions.insert_one({
    'status': 'idle',
    'current_project': None,
    'voice_mode': 'normal',
    'voice_enabled': True,
    'created_at': datetime.now(),
    'last_activity': datetime.now()
})

# ============================================================================
# FINAL STATS
# ============================================================================

print("\n" + "="*50)
print("✅ DATABASE INITIALIZATION COMPLETE")
print("="*50)
print(f"  Projects: {db.projects.count_documents({})}")
print(f"  Workflows: {db.workflows.count_documents({})}")
print(f"  Memory Items: {db.memory.count_documents({})}")
print(f"  Goals: {db.goals.count_documents({})}")
print(f"  Logs: {db.logs.count_documents({})}")
print(f"  Safety Rules: {db.safety_rules.count_documents({})}")
print(f"  Sessions: {db.sessions.count_documents({})}")
print("="*50)
print("\nNext Steps:")
print("  1. Start MongoDB: mongod")
print("  2. Start Ollama: ollama serve")
print("  3. Install dependencies: pip install -r requirements.txt")
print("  4. Run Flask: python app.py")
print("  5. Open browser: http://localhost:5000")
print("="*50)

