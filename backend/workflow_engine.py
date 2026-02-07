"""
Workflow Execution Engine
Implements graph-based workflow execution with proper state management, error handling,
and execution isolation.
"""

from enum import Enum
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass, field, asdict
from collections import deque
import json
import logging
import uuid
import subprocess
import threading
import time
from copy import deepcopy

logger = logging.getLogger(__name__)


class ExecutionStatus(Enum):
    """Execution status lifecycle"""
    PENDING = "pending"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"
    SKIPPED = "skipped"
    TIMEOUT = "timeout"


class NodeType(Enum):
    """Types of workflow nodes"""
    START = "start"
    END = "end"
    ACTION = "action"
    DECISION = "decision"
    PARALLEL = "parallel"


# STEP DECISION SCHEMA (NEW!)
# Defines which step types support memory-driven decisions and their parameters
STEP_DECISION_SCHEMA = {
    "deploy": {
        "description": "Deployment/infrastructure step",
        "decision_fields": [
            {
                "name": "provider",
                "aliases": ["cloud", "platform", "host"],
                "pattern_keywords": ["aws", "azure", "gcp", "heroku", "vercel", "digital ocean"]
            },
            {
                "name": "region",
                "aliases": ["location", "zone", "datacenter"],
                "pattern_keywords": ["us-east", "us-west", "eu-", "asia-", "region"]
            },
            {
                "name": "environment",
                "aliases": ["stage", "env"],
                "pattern_keywords": ["production", "staging", "development", "test"]
            }
        ]
    },
    "setup": {
        "description": "Setup/initialization step",
        "decision_fields": [
            {
                "name": "database",
                "aliases": ["db", "database_type"],
                "pattern_keywords": ["postgres", "postgresql", "mysql", "mongodb", "dynamodb", "sql"]
            },
            {
                "name": "cache",
                "aliases": ["redis", "memcached"],
                "pattern_keywords": ["redis", "memcached", "cache"]
            }
        ]
    },
    "configure": {
        "description": "Configuration step",
        "decision_fields": [
            {
                "name": "framework",
                "aliases": ["library", "tool"],
                "pattern_keywords": ["react", "vue", "angular", "svelte", "nextjs", "nuxt"]
            },
            {
                "name": "template_engine",
                "aliases": ["view", "renderer"],
                "pattern_keywords": ["jinja", "ejs", "handlebars", "thymeleaf"]
            }
        ]
    },
    "build": {
        "description": "Build step",
        "decision_fields": [
            {
                "name": "build_tool",
                "aliases": ["builder", "compiler"],
                "pattern_keywords": ["webpack", "vite", "rollup", "parcel", "gulp", "grunt"]
            },
            {
                "name": "package_manager",
                "aliases": ["pm", "npm_yarn"],
                "pattern_keywords": ["npm", "yarn", "pnpm", "pip", "maven"]
            }
        ]
    },
    "test": {
        "description": "Testing step",
        "decision_fields": [
            {
                "name": "test_framework",
                "aliases": ["testing_tool"],
                "pattern_keywords": ["jest", "mocha", "pytest", "unittest", "rspec"]
            }
        ]
    },
    "choose": {
        "description": "Decision/choice step",
        "decision_fields": [
            {
                "name": "selection",
                "aliases": ["choice", "option"],
                "pattern_keywords": ["prefer", "choose", "select", "use"]
            }
        ]
    }
}



@dataclass
class ExecutionContext:
    """Isolated execution context for a single workflow run"""
    run_id: str
    workflow_id: str
    started_at: datetime
    ended_at: Optional[datetime] = None
    status: ExecutionStatus = ExecutionStatus.PENDING
    steps: Dict[str, 'StepExecution'] = field(default_factory=dict)
    execution_log: List[str] = field(default_factory=list)
    variables: Dict[str, Any] = field(default_factory=dict)
    error_count: int = 0
    retry_count: int = 0

    def to_dict(self):
        """Convert to dictionary for storage"""
        return {
            'run_id': self.run_id,
            'workflow_id': self.workflow_id,
            'started_at': self.started_at,
            'ended_at': self.ended_at,
            'status': self.status.value,
            'steps': {k: v.to_dict() for k, v in self.steps.items()},
            'execution_log': self.execution_log,
            'variables': self.variables,
            'error_count': self.error_count,
            'retry_count': self.retry_count
        }


@dataclass
class StepExecution:
    """Execution record for a single step/node"""
    node_id: str
    node_name: str
    node_type: str
    status: ExecutionStatus = ExecutionStatus.PENDING
    started_at: Optional[datetime] = None
    ended_at: Optional[datetime] = None
    duration_ms: float = 0.0
    input_data: Dict[str, Any] = field(default_factory=dict)
    output_data: Dict[str, Any] = field(default_factory=dict)
    error: Optional[str] = None
    error_trace: Optional[str] = None
    retry_count: int = 0
    undo_command: Optional[str] = None
    undo_status: Optional[str] = None
    
    # MEMORY INTEGRATION (NEW!)
    consulted_memories: List[Dict] = field(default_factory=list)  # Memories used for decisions
    memory_suggestions: List[Dict] = field(default_factory=list)  # High-confidence suggestions
    used_memory_decision: Optional[bool] = None  # Whether memory-based decision was used
    memory_decision_result: Optional[str] = None  # What decision was made from memory

    def to_dict(self):
        """Convert to dictionary"""
        return {
            'node_id': self.node_id,
            'node_name': self.node_name,
            'node_type': self.node_type,
            'status': self.status.value,
            'started_at': self.started_at,
            'ended_at': self.ended_at,
            'duration_ms': self.duration_ms,
            'input_data': self.input_data,
            'output_data': self.output_data,
            'error': self.error,
            'error_trace': self.error_trace,
            'retry_count': self.retry_count,
            'undo_command': self.undo_command,
            'undo_status': self.undo_status,
            'consulted_memories': self.consulted_memories,
            'memory_suggestions': self.memory_suggestions,
            'used_memory_decision': self.used_memory_decision,
            'memory_decision_result': self.memory_decision_result
        }


class WorkflowGraph:
    """Represents workflow as a directed acyclic graph"""
    
    def __init__(self, nodes: List[Dict], edges: List[Dict]):
        """
        Initialize graph from nodes and edges
        
        Nodes must have: id, name, type, command
        Edges must have: from, to, condition (optional)
        """
        self.nodes = {n['id']: n for n in nodes}
        self.edges = edges
        self._build_adjacency()
        self._validate_graph()

    def _build_adjacency(self):
        """Build adjacency list for efficient traversal"""
        self.adjacency = {node_id: [] for node_id in self.nodes}
        self.reverse_adjacency = {node_id: [] for node_id in self.nodes}
        
        for edge in self.edges:
            from_id = edge.get('from')
            to_id = edge.get('to')
            if from_id in self.adjacency and to_id in self.adjacency:
                self.adjacency[from_id].append(edge)
                self.reverse_adjacency[to_id].append(edge)

    def _validate_graph(self):
        """Validate graph structure"""
        # Check for start node
        start_nodes = [nid for nid, n in self.nodes.items() 
                      if n.get('type') == NodeType.START.value]
        if not start_nodes:
            raise ValueError("Workflow must have a start node")
        if len(start_nodes) > 1:
            raise ValueError("Workflow can only have one start node")
        
        # Check for cycles (DAG validation)
        self._check_cycles()

    def _check_cycles(self):
        """Check for cycles using DFS"""
        visited = set()
        rec_stack = set()
        
        def has_cycle(node_id):
            visited.add(node_id)
            rec_stack.add(node_id)
            
            for edge in self.adjacency[node_id]:
                next_id = edge.get('to')
                if next_id not in visited:
                    if has_cycle(next_id):
                        return True
                elif next_id in rec_stack:
                    return True
            
            rec_stack.remove(node_id)
            return False
        
        for node_id in self.nodes:
            if node_id not in visited:
                if has_cycle(node_id):
                    raise ValueError("Workflow contains cycles")

    def get_start_node(self) -> str:
        """Get start node ID"""
        for node_id, node in self.nodes.items():
            if node.get('type') == NodeType.START.value:
                return node_id
        raise ValueError("No start node found")

    def get_next_nodes(self, node_id: str, 
                       condition: Optional[str] = None) -> List[Dict]:
        """
        Get next nodes based on current node and condition
        
        Args:
            node_id: Current node ID
            condition: 'success', 'failure', or None for unconditional
        
        Returns:
            List of (edge, next_node) tuples
        """
        next_nodes = []
        for edge in self.adjacency.get(node_id, []):
            edge_condition = edge.get('condition', 'always')
            
            # Check if edge matches condition
            if edge_condition == 'always' or edge_condition == condition:
                to_id = edge.get('to')
                if to_id in self.nodes:
                    next_nodes.append((edge, self.nodes[to_id]))
        
        return next_nodes

    def get_topological_order(self) -> List[str]:
        """Get topological sort of nodes (execution order if linear)"""
        visited = set()
        order = []
        
        def dfs(node_id):
            if node_id in visited:
                return
            visited.add(node_id)
            
            for edge in self.adjacency[node_id]:
                dfs(edge['to'])
            
            order.append(node_id)
        
        for node_id in self.nodes:
            dfs(node_id)
        
        return order[::-1]


class WorkflowExecutor:
    """Executes workflows with proper state management and error handling"""
    
    def __init__(self, mongo_workflows_db, mongo_runs_db, memory_manager=None):
        """
        Initialize executor
        
        Args:
            mongo_workflows_db: MongoDB workflows collection
            mongo_runs_db: MongoDB workflow_runs collection
            memory_manager: MemoryManager instance for memory consultation (optional)
        """
        self.workflows_db = mongo_workflows_db
        self.runs_db = mongo_runs_db
        self.memory_manager = memory_manager
        self.active_runs: Dict[str, ExecutionContext] = {}
        self.lock = threading.Lock()

    def extract_memory_suggestions(self, node: Dict, memories: List[Tuple[Dict, float]]) -> List[Dict]:
        """
        Extract actionable memory suggestions for a step based on decision schema.
        Includes AUTOMATIC CONFLICT DETECTION AND RESOLUTION.
        
        This method transforms raw memories into structured suggestions that can be:
        - Displayed to users in the step inspector UI
        - Auto-applied to commands (if confidence ≥75%)
        - Used for decision-making during execution
        
        DECISION SCHEMA MATCHING:
        Each step type (deploy, setup, configure, etc.) has defined decision fields.
        This method matches memory content against pattern keywords to identify
        which field the memory applies to.
        
        Example:
            Step type: "deploy"
            Decision fields: ["provider", "region", "environment"]
            Memory: "prefer AWS for production deployments"
            → Matches "provider" field (keyword: "aws")
            → Suggestion: {field_name: "provider", suggested_value: "aws", confidence: 0.92}
        
        CONFLICT DETECTION:
        When multiple memories suggest different values for the same field:
        - Logs: "⚠️ CONFLICT in step 'X': Field 'provider' has 2 suggestions"
        - Auto-resolves by selecting highest confidence
        - Logs: "✅ CONFLICT RESOLVED: Selected 'aws' with 92% confidence"
        
        CONFLICT RESOLUTION RULES:
        1. Group all suggestions by field_name
        2. Check if unique values exist for same field
        3. If conflict detected:
           a. Log all conflicting values with confidences
           b. Select suggestion with highest confidence
           c. Log resolution decision
        4. If no conflict: Use highest confidence among same values
        
        Args:
            node: Workflow step configuration dict
            memories: List of (memory_dict, scope_priority) tuples from _query_step_memories()
        
        Returns:
            List of suggestion dicts, each containing:
            - memory_id: ID of source memory
            - field_name: Decision field (e.g., "provider", "database")
            - suggested_value: Extracted value (e.g., "aws", "postgres")
            - memory_content: Full memory text
            - confidence: Confidence score (0.0-1.0)
            - relevance: Scope priority score
            - category: Memory category
            
        Example Return:
            [
                {
                    'memory_id': 'mem_123',
                    'field_name': 'provider',
                    'suggested_value': 'aws',
                    'memory_content': 'prefer AWS for production deployments',
                    'confidence': 0.92,
                    'relevance': 1.0,
                    'category': 'preference'
                }
            ]
        
        Logs:
            - WARNING: "⚠️ CONFLICT in step 'X': Field 'Y' has N suggestions"
            - INFO: "✅ CONFLICT RESOLVED: Selected 'value' with X% confidence"
            - INFO: "💡 Generated N memory suggestions for step 'X'"
        """
        node_type = node.get('type', NodeType.ACTION.value)
        node_name = node.get('name', 'unknown')
        command = node.get('command', '')
        
        # Get schema for this step type
        schema = STEP_DECISION_SCHEMA.get(node_type)
        if not schema:
            logger.debug(f"No decision schema for step type: {node_type}")
            return []
        
        # Collect all suggestions by field (to detect conflicts)
        field_suggestions = {}  # {field_name: [list of suggestions]}
        
        for memory, relevance in memories:
            content = memory.get('content', '').lower()
            confidence = memory.get('confidence', 0.0)
            
            # Check if this memory matches any decision field
            for field_def in schema['decision_fields']:
                field_name = field_def['name']
                keywords = field_def['pattern_keywords']
                
                # Check if any keyword matches this memory
                for keyword in keywords:
                    if keyword in content:
                        suggestion = {
                            'memory_id': memory.get('id'),
                            'field_name': field_name,
                            'suggested_value': keyword,
                            'memory_content': memory.get('content'),
                            'confidence': confidence,
                            'relevance': relevance,
                            'category': memory.get('category', 'general')
                        }
                        
                        if field_name not in field_suggestions:
                            field_suggestions[field_name] = []
                        field_suggestions[field_name].append(suggestion)
                        logger.debug(f"Suggestion: {field_name}={keyword} (confidence={confidence:.1%})")
                        break
        
        # CONFLICT DETECTION AND RESOLUTION
        final_suggestions = []
        for field_name, suggestions_list in field_suggestions.items():
            unique_values = set(s['suggested_value'] for s in suggestions_list)
            
            if len(unique_values) > 1:
                # CONFLICT DETECTED!
                suggestions_str = ', '.join(f"{s['suggested_value']} (confidence: {s['confidence']:.0%})" for s in suggestions_list)
                logger.warning(
                    f"⚠️ CONFLICT in step '{node_name}': Field '{field_name}' has {len(unique_values)} different suggestions: "
                    f"{suggestions_str}. Auto-selecting highest confidence."
                )
                # Auto-resolve: select highest confidence
                best = max(suggestions_list, key=lambda s: s['confidence'])
                logger.info(f"✅ CONFLICT RESOLVED: Selected '{best['suggested_value']}' with {best['confidence']:.0%} confidence")
                final_suggestions.append(best)
            else:
                # No conflict - use highest confidence among same values
                best = max(suggestions_list, key=lambda s: s['confidence'])
                final_suggestions.append(best)
        
        # Sort by confidence (descending)
        final_suggestions.sort(key=lambda s: s['confidence'], reverse=True)
        
        if final_suggestions:
            logger.info(f"💡 Generated {len(final_suggestions)} memory suggestions for step '{node_name}'")
        
        return final_suggestions

    def get_available_decision_fields(self, node: Dict) -> List[Dict]:
        """
        Get available decision fields for a step based on schema
        
        Returns:
            List of decision fields with name and aliases
        """
        node_type = node.get('type', NodeType.ACTION.value)
        schema = STEP_DECISION_SCHEMA.get(node_type)
        
        if not schema:
            return []
        
        return schema['decision_fields']

 

    def get_step_description(self, node: Dict) -> str:
        """Get human-readable description of step decisions"""
        node_type = node.get('type', NodeType.ACTION.value)
        schema = STEP_DECISION_SCHEMA.get(node_type)
        
        if schema:
            return schema.get('description', node.get('name', 'Unknown step'))
        
        return node.get('name', 'Unknown step')

    def create_run(self, workflow_id: str) -> ExecutionContext:
        """Create new execution context"""
        run_id = str(uuid.uuid4())
        context = ExecutionContext(
            run_id=run_id,
            workflow_id=workflow_id,
            started_at=datetime.now()
        )
        
        with self.lock:
            self.active_runs[run_id] = context
        
        return context

    def execute_workflow(self, workflow_id: str) -> ExecutionContext:
        """
        Execute entire workflow with graph traversal
        
        Args:
            workflow_id: MongoDB ObjectId as string
        
        Returns:
            ExecutionContext with complete execution record
        """
        # Load workflow
        from bson import ObjectId
        workflow = self.workflows_db.find_one({'_id': ObjectId(workflow_id)})
        if not workflow:
            raise ValueError(f"Workflow {workflow_id} not found")
        
        # Create execution context
        context = self.create_run(workflow_id)
        
        try:
            # Build graph
            nodes = workflow.get('nodes', [])
            edges = workflow.get('edges', [])
            
            if not nodes:
                raise ValueError("Workflow has no nodes")
            
            graph = WorkflowGraph(nodes, edges)
            
            # Execute graph
            self._execute_graph(graph, context)
            
            context.status = ExecutionStatus.SUCCESS if context.error_count == 0 else ExecutionStatus.FAILED
            
        except Exception as e:
            context.status = ExecutionStatus.FAILED
            context.execution_log.append(f"FATAL: {str(e)}")
            context.error_count += 1
        
        finally:
            context.ended_at = datetime.now()
            self._persist_execution(context)
        
        return context

    def _execute_graph(self, graph: WorkflowGraph, context: ExecutionContext):
        """Execute workflow graph using BFS traversal"""
        visited = set()
        queue = deque()
        
        # Start with start node
        start_id = graph.get_start_node()
        queue.append(start_id)
        
        context.execution_log.append(f"Starting execution from node: {start_id}")
        
        while queue:
            node_id = queue.popleft()
            
            if node_id in visited:
                continue
            
            visited.add(node_id)
            node = graph.nodes[node_id]
            
            # Execute node
            step_result = self._execute_node(node, context)
            
            # Determine next nodes based on execution result
            condition = 'success' if step_result.status == ExecutionStatus.SUCCESS else 'failure'
            next_nodes = graph.get_next_nodes(node_id, condition)
            
            # Queue next nodes
            for edge, next_node in next_nodes:
                next_id = next_node['id']
                if next_id not in visited:
                    queue.append(next_id)
                    context.execution_log.append(
                        f"Queued {next_node.get('name', next_id)} (condition: {condition})"
                    )
            
            # Check for end node
            if node.get('type') == NodeType.END.value:
                context.execution_log.append("Reached end node")
                break

    def _query_step_memories(self, node: Dict, workflow_id: str, 
                              project_id: Optional[str] = None) -> List[Tuple[Dict, float]]:
        """
        Query memories relevant to this step with SCOPE-AWARE filtering.
        
        This is the core memory consultation mechanism that enables intelligent
        workflow execution based on past experience.
        
        SCOPE HIERARCHY (most specific to least specific):
        ┌─────────────────────────────────────────────────────────┐
        │ 1. WORKFLOW SCOPE (min 30% confidence)                  │
        │    - Memories specific to this exact workflow           │
        │    - Highest priority for decision-making               │
        │    - Example: "This workflow prefers AWS deployments"   │
        ├─────────────────────────────────────────────────────────┤
        │ 2. PROJECT SCOPE (min 40% confidence)                   │
        │    - Memories from all workflows in this project        │
        │    - Medium priority                                    │
        │    - Example: "Project X always uses PostgreSQL"        │
        ├─────────────────────────────────────────────────────────┤
        │ 3. GLOBAL SCOPE (min 50% confidence)                    │
        │    - Universal knowledge applicable anywhere            │
        │    - Lowest priority, highest confidence requirement    │
        │    - Example: "React is better than Angular"            │
        └─────────────────────────────────────────────────────────┘
        
        CONFIDENCE THRESHOLDS:
        - Workflow: 30% min (more permissive, very specific context)
        - Project: 40% min (medium specificity)
        - Global: 50% min (high bar for general knowledge)
        
        QUERY PROCESS:
        1. Build query from step metadata (name, type, command)
        2. Query workflow-specific memories (top 3)
        3. Query project-specific memories if project_id provided (top 3)
        4. Query global memories (top 2)
        5. Sort all results by scope priority, then relevance
        6. Return combined list with scope annotations
        
        Args:
            node: Workflow step/node configuration dict with keys:
                  - name: Step name
                  - type: Step type (action, decision, etc)
                  - command: Command to execute
            workflow_id: Workflow identifier for workflow-scoped queries
            project_id: Optional project identifier for project-scoped queries
        
        Returns:
            List of (memory_dict, relevance_score) tuples, sorted by:
            - Primary: Scope priority (workflow > project > global)
            - Secondary: Relevance score (higher = more relevant)
            
        Example:
            >>> node = {'name': 'Deploy', 'type': 'deploy', 'command': 'deploy --provider {provider}'}
            >>> memories = executor._query_step_memories(node, 'wf_123', 'proj_456')
            >>> # Returns: [
            >>>     ({'id': 'mem_1', 'content': 'prefer AWS', 'confidence': 0.92}, 0.95),  # workflow
            >>>     ({'id': 'mem_2', 'content': 'use Azure', 'confidence': 0.85}, 0.88),   # project
            >>>     ({'id': 'mem_3', 'content': 'AWS is reliable', 'confidence': 0.75}, 0.82)  # global
            >>> ]
        
        Logs:
            - INFO: "📌 Step 'X': Found N workflow-specific memories"
            - INFO: "📁 Step 'X': Found N project-specific memories"
            - INFO: "🌐 Step 'X': Found N global memories"
        """
        if not self.memory_manager:
            return []
        
        try:
            node_name = node.get('name', '')
            node_type = node.get('type', NodeType.ACTION.value)
            command = node.get('command', '')
            
            # Build query from node metadata
            query_parts = [node_name, node_type, command]
            query = ' '.join(filter(None, query_parts))
            
            if not query.strip():
                return []
            
            # SCOPE-AWARE QUERYING (NEW!)
            # Query in order of specificity: workflow → project → global
            all_memories = []
            
            # 1. Workflow-specific memories (highest priority)
            try:
                workflow_memories = self.memory_manager.retrieve_memories(
                    query=query,
                    scope='workflow',
                    context_tags=[node_type, 'step', workflow_id],
                    min_confidence=0.3,
                    top_k=3,
                    scope_id=workflow_id
                )
                all_memories.extend([(m, s, 'workflow') for m, s in workflow_memories])
                if workflow_memories:
                    logger.info(f"📌 Step '{node_name}': Found {len(workflow_memories)} workflow-specific memories")
            except Exception as e:
                logger.debug(f"No workflow-scoped memories: {str(e)}")
            
            # 2. Project-specific memories
            if project_id:
                try:
                    project_memories = self.memory_manager.retrieve_memories(
                        query=query,
                        scope='project',
                        context_tags=[node_type, 'step', project_id],
                        min_confidence=0.4,  # Slightly higher threshold for project scope
                        top_k=3,
                        scope_id=project_id
                    )
                    all_memories.extend([(m, s, 'project') for m, s in project_memories])
                    if project_memories:
                        logger.info(f"📁 Step '{node_name}': Found {len(project_memories)} project-specific memories")
                except Exception as e:
                    logger.debug(f"No project-scoped memories: {str(e)}")
            
            # 3. Global memories (lowest priority, highest threshold)
            try:
                global_memories = self.memory_manager.retrieve_memories(
                    query=query,
                    scope='global',
                    context_tags=[node_type, 'step'],
                    min_confidence=0.5,  # Highest threshold for global scope
                    top_k=2
                )
                all_memories.extend([(m, s, 'global') for m, s in global_memories])
                if global_memories:
                    logger.info(f"🌐 Step '{node_name}': Found {len(global_memories)} global memories")
                
                all_memories.extend([(m, s, 'global') for m, s in global_memories])
                logger.info(f"Node {node_name}: Found {len(global_memories)} global-scoped memories")
            except Exception as e:
                logger.debug(f"No global memories: {str(e)}")
            
            # Sort by relevance score (highest first), but keep workflow scope first
            def sort_key(item):
                memory, score, scope = item
                scope_priority = {'workflow': 0, 'project': 1, 'global': 2}
                # Sort by scope first, then by relevance score
                return (scope_priority.get(scope, 3), -score)
            
            all_memories.sort(key=sort_key)
            
            # Return only (memory, score) tuples for compatibility
            return [(m, s) for m, s, _ in all_memories]
            
        except Exception as e:
            logger.error(f"Error querying memories for node {node.get('name')}: {str(e)}")
            return []

    def _extract_memory_suggestion_from_schema(self, node: Dict,
                                                memories: List[Tuple[Dict, float]]) -> Optional[Dict]:
        """
        Extract memory suggestion using step decision schema
        
        Returns:
            First high-confidence (≥75%) suggestion that matches field schema
        """
        suggestions = self.extract_memory_suggestions(node, memories)
        
        if suggestions:
            # Return highest-confidence suggestion
            best = max(suggestions, key=lambda s: s['confidence'])
            if best['confidence'] >= 0.75:
                logger.info(f"Found schema-matched suggestion: {best['suggested_value']} "
                           f"for field {best['field_name']} (conf={best['confidence']:.1%})")
                return best
        
        return None

    def _extract_memory_decision(self, memories: List[Tuple[Dict, float]], 
                                 node_type: str) -> Optional[Dict]:
        """
        Extract decision from high-confidence memories
        
        Returns:
            Dict with decision info if found, None otherwise
        """
        if not memories:
            return None
        
        # Find highest-confidence memory with min 75% confidence
        for memory, relevance in memories:
            confidence = memory.get('confidence', 0.0)
            if confidence >= 0.75:
                logger.info(f"Found high-confidence memory: {memory.get('content')} (conf={confidence:.2f})")
                return {
                    'memory_id': memory.get('id'),
                    'content': memory.get('content'),
                    'confidence': confidence,
                    'relevance': relevance,
                    'category': memory.get('category')
                }
        
        return None
    
    def _apply_memory_decision_to_command(self, command: str, 
                                          memory_decision: Dict) -> str:
        """
        Apply memory-based decision to command by extracting variables
        
        Example:
          Command: "setup database --type {db_type}"
          Memory says: "prefer PostgreSQL"
          Result: "setup database --type PostgreSQL"
        
        Returns:
            Modified command with memory-based values
        """
        if not memory_decision or '{' not in command:
            return command
        
        try:
            content = memory_decision['content'].lower()
            
            # Common decision patterns
            patterns = {
                'database|db': ['postgres', 'postgresql', 'mysql', 'mongodb', 'dynamodb'],
                'framework|framework': ['react', 'vue', 'angular', 'svelte'],
                'deployment|deploy|host': ['aws', 'azure', 'gcp', 'heroku', 'vercel'],
                'auth|authentication': ['jwt', 'oauth', 'saml', 'session'],
                'api': ['rest', 'graphql', 'grpc'],
            }
            
            modified = command
            applied_decisions = []
            
            for pattern_key, options in patterns.items():
                for option in options:
                    if option in content:
                        # Replace {database} with option
                        for pattern in pattern_key.split('|'):
                            if f'{{{pattern}}}' in modified or f'--{pattern}' in modified:
                                old_cmd = modified
                                modified = modified.replace(f'{{{pattern}}}', option)
                                modified = modified.replace(f'--{pattern}', f'--{pattern} {option}')
                                if old_cmd != modified:
                                    applied_decisions.append(f"{pattern}={option}")
            
            if modified != command:
                memory_id = memory_decision.get('id', 'unknown')
                confidence = memory_decision.get('confidence', 0.0)
                logger.info(
                    f"💾 Memory {memory_id}: Applied decisions [{', '.join(applied_decisions)}] "
                    f"(confidence: {confidence:.1%}). Command: {command} → {modified}"
                )
                return modified
            
            return command
        except Exception as e:
            logger.warning(f"Error applying memory decision to command: {str(e)}")
            return command

    def _execute_node(self, node: Dict, context: ExecutionContext) -> StepExecution:
        """
        Execute single node with retry logic AND MEMORY CONSULTATION
        
        Returns:
            StepExecution record
        """
        node_id = node.get('id')
        node_name = node.get('name', node_id)
        node_type = node.get('type', NodeType.ACTION.value)
        
        step = StepExecution(
            node_id=node_id,
            node_name=node_name,
            node_type=node_type,
            input_data=deepcopy(context.variables)
        )
        
        context.steps[node_id] = step
        step.started_at = datetime.now()
        step.status = ExecutionStatus.RUNNING
        
        try:
            # MEMORY CONSULTATION (NEW!)
            memories = self._query_step_memories(node, context.workflow_id)
            step.consulted_memories = [{
                'id': m[0].get('id'),
                'content': m[0].get('content'),
                'confidence': m[0].get('confidence', 0.0),
                'relevance': m[1]
            } for m in memories]
            
            if memories:
                    memories_str = ', '.join(f"{m[0].get('id')} ({m[0].get('confidence', 0):.0%})" for m in memories[:3])
                    logger.info(
                        f"💡 Step '{node_name}' consulted {len(memories)} memories: "
                        f"{memories_str}"
                    )
            
            # Check for high-confidence memory suggestions
            memory_decision = self._extract_memory_decision(memories, node_type)
            if memory_decision:
                step.memory_suggestions.append(memory_decision)
                step.used_memory_decision = True
                step.memory_decision_result = memory_decision['content']
                memory_id = memory_decision.get('id', 'unknown')
                memory_conf = memory_decision.get('confidence', 0.0)
                logger.info(
                    f"✅ Memory {memory_id} selected for auto-fill (confidence: {memory_conf:.1%}): "
                    f"{memory_decision['content'][:80]}"
                )
                context.execution_log.append(
                    f"💾 MEMORY SUGGESTION: {memory_decision['content']} "
                    f"(confidence: {memory_decision['confidence']:.1%})"
                )
            
            # Extract command and retry settings
            command = node.get('command', '')
            if not command:
                step.status = ExecutionStatus.SKIPPED
                context.execution_log.append(f"SKIPPED: {node_name} (no command)")
                return step
            
            # APPLY MEMORY DECISION TO COMMAND (NEW!)
            if memory_decision:
                original_command = command
                command = self._apply_memory_decision_to_command(command, memory_decision)
                if command != original_command:
                    context.execution_log.append(f"  Original: {original_command}")
                    context.execution_log.append(f"  Modified (from memory): {command}")
            
            # Retry configuration
            max_retries = node.get('retry_count', 1)
            retry_delay = node.get('retry_delay', 1)  # seconds
            
            context.execution_log.append(f"EXECUTING: {node_name}")
            context.execution_log.append(f"  Command: {command}")
            
            # Execute with retries
            for attempt in range(max_retries):
                try:
                    # Run command
                    result = subprocess.run(
                        command,
                        shell=True,
                        capture_output=True,
                        text=True,
                        timeout=300  # 5 minute timeout
                    )
                    
                    step.output_data = {
                        'stdout': result.stdout,
                        'stderr': result.stderr,
                        'returncode': result.returncode
                    }
                    
                    # Determine success/failure
                    if result.returncode == 0:
                        step.status = ExecutionStatus.SUCCESS
                        context.execution_log.append(f"✓ SUCCESS: {node_name}")
                        break  # Exit retry loop on success
                    else:
                        # Command failed - retry if attempts remaining
                        if attempt < max_retries - 1:
                            step.retry_count = attempt + 1
                            context.execution_log.append(
                                f"⚠ RETRY {attempt + 1}/{max_retries}: {node_name} (will retry in {retry_delay}s)"
                            )
                            time.sleep(retry_delay)
                            continue
                        else:
                            # Final failure after all retries
                            step.status = ExecutionStatus.FAILED
                            step.error = f"Command failed with code {result.returncode} after {max_retries} attempts"
                            step.error_trace = result.stderr
                            context.error_count += 1
                            context.execution_log.append(f"✗ FAILED: {node_name} (all retries exhausted)")
                            context.execution_log.append(f"  Error: {result.stderr}")
                
                except subprocess.TimeoutExpired:
                    if attempt < max_retries - 1:
                        step.retry_count = attempt + 1
                        context.execution_log.append(
                            f"⏱ TIMEOUT (retry {attempt + 1}/{max_retries}): {node_name}"
                        )
                        time.sleep(retry_delay)
                    else:
                        step.status = ExecutionStatus.TIMEOUT
                        step.error = f"Command timed out after 300 seconds ({max_retries} attempts)"
                        context.error_count += 1
                        context.execution_log.append(f"⏱ TIMEOUT (final): {node_name}")
                        break
            
        except Exception as e:
            step.status = ExecutionStatus.FAILED
            step.error = str(e)
            step.error_trace = str(e)
            context.error_count += 1
            context.execution_log.append(f"✗ ERROR in {node_name}: {str(e)}")
        
        finally:
            step.ended_at = datetime.now()
            step.duration_ms = (step.ended_at - step.started_at).total_seconds() * 1000

        return step


    def _persist_execution(self, context: ExecutionContext):
        """Persist execution context to MongoDB with memory feedback"""
        try:
            from bson import ObjectId
            
            run_doc = {
                'workflow_id': ObjectId(context.workflow_id),
                'run_id': context.run_id,
                'status': context.status.value,
                'started_at': context.started_at,
                'ended_at': context.ended_at,
                'duration_seconds': (context.ended_at - context.started_at).total_seconds(),
                'steps': {k: v.to_dict() for k, v in context.steps.items()},
                'execution_log': context.execution_log,
                'variables': context.variables,
                'error_count': context.error_count,
                'retry_count': context.retry_count
            }
            
            self.runs_db.insert_one(run_doc)
            logger.info(f"Persisted execution: {context.run_id}")
            
            # CRITICAL: Record memory outcomes to update confidence
            self._record_memory_feedback(context)
            
        except Exception as e:
            logger.error(f"Failed to persist execution: {str(e)}")

    def _record_memory_feedback(self, context: ExecutionContext):
        """
        Update memory confidence based on execution outcomes
        
        For each step that consulted memory:
        - If step succeeded → reinforce memory (+5% confidence)
        - If step failed → penalize memory (-15% confidence)
        - If memory's suggestion was used and step succeeded → strong reinforcement
        """
        try:
            if not hasattr(self, 'memory_manager') or self.memory_manager is None:
                logger.debug("Memory manager not available, skipping memory feedback")
                return
            
            for step_id, step in context.steps.items():
                # Skip if no memories were consulted
                if not hasattr(step, 'consulted_memories') or not step.consulted_memories:
                    continue
                
                step_success = step.status == ExecutionStatus.SUCCESS
                used_memory_suggestion = getattr(step, 'used_memory_decision', False)
                
                for memory_ref in step.consulted_memories:
                    memory_id = memory_ref.get('id')
                    if not memory_id:
                        continue
                    
                    # Determine outcome
                    if step_success:
                        # Step succeeded - reinforce this memory
                        outcome = "success"
                        if used_memory_suggestion:
                            # Memory suggestion was used AND worked - strong signal
                            logger.info(f"💪 Memory {memory_id} STRONGLY reinforced (suggestion used + success)")
                        else:
                            logger.info(f"✅ Memory {memory_id} reinforced (step succeeded)")
                    else:
                        # Step failed - penalize this memory
                        outcome = "failure"
                        if used_memory_suggestion:
                            # Memory suggestion led to failure - strong penalty
                            logger.warning(f"⚠️ Memory {memory_id} STRONGLY penalized (suggestion used + failure)")
                        else:
                            logger.warning(f"❌ Memory {memory_id} penalized (step failed)")
                    
                    # Record outcome (triggers confidence update)
                    try:
                        self.memory_manager.record_memory_usage(
                            memory_id, 
                            success=step_success,
                            outcome=f"Step '{step.node_name}' {outcome}"
                        )
                    except Exception as e:
                        logger.error(f"Failed to record memory outcome for {memory_id}: {str(e)}")
        
        except Exception as e:
            logger.error(f"Memory feedback recording failed: {str(e)}")

    def get_run_status(self, run_id: str) -> Optional[ExecutionContext]:
        """Get execution context by run ID"""
        with self.lock:
            return self.active_runs.get(run_id)

    def get_run_history(self, workflow_id: str, limit: int = 50) -> List[Dict]:
        """Get execution history for a workflow"""
        from bson import ObjectId
        runs = list(self.runs_db.find(
            {'workflow_id': ObjectId(workflow_id)},
            sort=[('started_at', -1)],
            limit=limit
        ))
        return runs


class WorkflowPersistence:
    """Handles workflow persistence with schema validation and migration"""
    
    WORKFLOW_SCHEMA_VERSION = "2.0"
    
    @staticmethod
    def validate_workflow_schema(workflow: Dict) -> Tuple[bool, List[str]]:
        """
        Validate workflow against required schema
        
        Returns:
            (is_valid, error_messages)
        """
        errors = []
        
        # Required fields
        if not workflow.get('name'):
            errors.append("Workflow must have a name")
        if not workflow.get('nodes'):
            errors.append("Workflow must have nodes array")
        if not isinstance(workflow.get('edges'), list):
            errors.append("Workflow edges must be an array")
        
        # Validate nodes
        nodes = workflow.get('nodes', [])
        node_ids = set()
        has_start = False
        has_end = False
        
        for node in nodes:
            if not node.get('id'):
                errors.append("All nodes must have an id")
            else:
                node_ids.add(node['id'])
                if node.get('type') == 'start':
                    has_start = True
                if node.get('type') == 'end':
                    has_end = True
            
            if not node.get('type'):
                errors.append(f"Node {node.get('id', 'unknown')} must have a type")
            if not node.get('name'):
                errors.append(f"Node {node.get('id', 'unknown')} must have a name")
        
        if not has_start:
            errors.append("Workflow must have a start node")
        
        # Validate edges
        for edge in workflow.get('edges', []):
            if not edge.get('from'):
                errors.append("All edges must have a 'from' node")
            elif edge['from'] not in node_ids:
                errors.append(f"Edge references unknown node: {edge['from']}")
            
            if not edge.get('to'):
                errors.append("All edges must have a 'to' node")
            elif edge['to'] not in node_ids:
                errors.append(f"Edge references unknown node: {edge['to']}")
        
        return len(errors) == 0, errors
    
    @staticmethod
    def migrate_workflow_v1_to_v2(workflow: Dict) -> Dict:
        """
        Migrate legacy workflow format (steps array) to new format (nodes+edges)
        
        Args:
            workflow: Legacy workflow document
        
        Returns:
            Migrated workflow document
        """
        if 'nodes' in workflow and 'edges' in workflow:
            # Already in new format
            return workflow
        
        # Convert steps array to nodes + edges
        steps = workflow.get('steps', [])
        nodes = []
        edges = []
        
        # Add start node
        start_node = {
            'id': 'start',
            'name': 'Start',
            'type': 'start',
            'command': ''
        }
        nodes.append(start_node)
        
        # Convert each step to a node
        prev_id = 'start'
        for idx, step in enumerate(steps):
            node_id = step.get('id') if isinstance(step, dict) else f'step_{idx + 1}'
            node_name = step.get('name') if isinstance(step, dict) else f'Step {idx + 1}'
            command = step.get('command') if isinstance(step, dict) else step
            
            node = {
                'id': node_id,
                'name': node_name,
                'type': 'action',
                'command': str(command),
                'retry_count': step.get('retry_count', 1) if isinstance(step, dict) else 1
            }
            nodes.append(node)
            
            # Create edge from previous to current
            edges.append({
                'from': prev_id,
                'to': node_id,
                'condition': 'always'
            })
            
            prev_id = node_id
        
        # Add end node
        end_node = {
            'id': 'end',
            'name': 'End',
            'type': 'end',
            'command': ''
        }
        nodes.append(end_node)
        
        # Connect last step to end
        if prev_id != 'start':
            edges.append({
                'from': prev_id,
                'to': 'end',
                'condition': 'always'
            })
        else:
            # Empty workflow - connect start to end
            edges.append({
                'from': 'start',
                'to': 'end',
                'condition': 'always'
            })
        
        # Return migrated workflow
        workflow_migrated = {
            **workflow,
            'nodes': nodes,
            'edges': edges,
            'schema_version': WorkflowPersistence.WORKFLOW_SCHEMA_VERSION,
            'migrated_from': 'v1' if 'steps' in workflow else 'v2'
        }
        
        return workflow_migrated

    @staticmethod
    def normalize_start_end_nodes(workflow: Dict) -> Dict:
        """Ensure a single start/end node and remap edges accordingly."""
        nodes = list(workflow.get('nodes', []))
        edges = list(workflow.get('edges', []))

        start_candidates = [n for n in nodes if n.get('id') == 'start' or n.get('type') == 'start']
        end_candidates = [n for n in nodes if n.get('id') == 'end' or n.get('type') == 'end']

        id_remap = {}

        if start_candidates:
            canonical_start = start_candidates[0]
            canonical_start['id'] = 'start'
            canonical_start['type'] = 'start'
            for n in start_candidates:
                id_remap[n.get('id')] = 'start'

        if end_candidates:
            canonical_end = end_candidates[0]
            canonical_end['id'] = 'end'
            canonical_end['type'] = 'end'
            for n in end_candidates:
                id_remap[n.get('id')] = 'end'

        # Remap node ids and edge references
        if id_remap:
            for node in nodes:
                node_id = node.get('id')
                if node_id in id_remap:
                    node['id'] = id_remap[node_id]
                    if node['id'] == 'start':
                        node['type'] = 'start'
                    if node['id'] == 'end':
                        node['type'] = 'end'

            remapped_edges = []
            for edge in edges:
                from_id = id_remap.get(edge.get('from'), edge.get('from'))
                to_id = id_remap.get(edge.get('to'), edge.get('to'))
                remapped_edges.append({
                    **edge,
                    'from': from_id,
                    'to': to_id
                })
            edges = remapped_edges

        # Deduplicate nodes by id (keep first)
        seen_ids = set()
        deduped_nodes = []
        for node in nodes:
            node_id = node.get('id')
            if node_id in seen_ids:
                continue
            seen_ids.add(node_id)
            deduped_nodes.append(node)

        workflow['nodes'] = deduped_nodes
        workflow['edges'] = edges

        return workflow
    
    @staticmethod
    def prepare_for_storage(workflow: Dict) -> Dict:
        """Prepare workflow for MongoDB storage"""
        # Migrate if necessary
        migrated = WorkflowPersistence.migrate_workflow_v1_to_v2(workflow)

        # Normalize duplicate start/end nodes
        migrated = WorkflowPersistence.normalize_start_end_nodes(migrated)
        
        # Validate
        is_valid, errors = WorkflowPersistence.validate_workflow_schema(migrated)
        if not is_valid:
            raise ValueError(f"Workflow validation failed: {'; '.join(errors)}")
        
        # Add schema version and timestamps
        migrated['schema_version'] = WorkflowPersistence.WORKFLOW_SCHEMA_VERSION
        migrated['validated_at'] = datetime.now()
        
        return migrated
