# Memory Intelligence Architecture 🧠

**Version:** 2.0  
**Date:** February 4, 2026  
**Status:** Production Ready ✅

---

## Table of Contents

1. [Overview](#overview)
2. [Architecture Principles](#architecture-principles)
3. [System Components](#system-components)
4. [Memory Consultation Flow](#memory-consultation-flow)
5. [Scope Hierarchy](#scope-hierarchy)
6. [Decision Schema](#decision-schema)
7. [Confidence System](#confidence-system)
8. [Conflict Resolution](#conflict-resolution)
9. [Feedback Loop](#feedback-loop)
10. [API Reference](#api-reference)
11. [UI Integration](#ui-integration)
12. [Testing & Validation](#testing--validation)

---

## Overview

The Memory Intelligence System transforms workflow execution from static command execution into an **adaptive, learning system** that improves over time through experience.

### What Makes It "Intelligent"?

```
Traditional System:          Memory Intelligence System:
┌──────────────┐            ┌──────────────┐
│ User defines │            │ User defines │
│ exact steps  │            │ general steps│
└──────┬───────┘            └──────┬───────┘
       │                           │
       ▼                           ▼
┌──────────────┐            ┌──────────────┐
│ Execute      │            │ Query memory │◄─────┐
│ literally    │            │ for context  │      │
└──────────────┘            └──────┬───────┘      │
                                   │              │
                                   ▼              │
                            ┌──────────────┐      │
                            │ Auto-fill    │      │
                            │ parameters   │      │
                            └──────┬───────┘      │
                                   │              │
                                   ▼              │
                            ┌──────────────┐      │
                            │ Execute with │      │
                            │ intelligence │      │
                            └──────┬───────┘      │
                                   │              │
                                   ▼              │
                            ┌──────────────┐      │
                            │ Update memory│      │
                            │ confidence   │──────┘
                            └──────────────┘
                              (Feedback Loop)
```

### Key Capabilities

- ✅ **Context-Aware Execution**: Steps consult past experience before running
- ✅ **Auto-Fill Parameters**: High-confidence memories inject values into commands
- ✅ **Scope Isolation**: Workflow > Project > Global memory hierarchy
- ✅ **Conflict Resolution**: Automatically chooses best option when memories disagree
- ✅ **Adaptive Learning**: Confidence adjusts based on success/failure outcomes
- ✅ **Transparent Decisions**: Full visibility into which memories influenced decisions

---

## Architecture Principles

### 1. **Scope-First Design**
Memories are organized by specificity: workflow-specific knowledge takes precedence over project-wide or global knowledge.

### 2. **Confidence-Driven**
Every memory has a confidence score (0.0-1.0) that determines:
- Whether it's used for auto-fill (≥75% threshold)
- How it's prioritized vs other memories
- Whether it appears in suggestions

### 3. **Feedback-Driven Learning**
Memory confidence isn't static—it adapts:
- **Success** → +10% confidence (reinforcement)
- **Failure** → -15% confidence (penalty)

### 4. **Non-Intrusive**
Memory system enhances workflows without breaking existing functionality:
- Works alongside manual parameter specification
- Gracefully handles missing memory_manager
- Falls back to standard execution if no memories found

### 5. **Transparent & Observable**
Every memory decision is logged and displayed:
- Detailed logs during execution
- Visual UI indicators
- Audit trail for debugging

---

## System Components

### Component Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                         FRONTEND                                │
├─────────────────────────────────────────────────────────────────┤
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐   │
│  │ Step Inspector │  │ Execution View │  │  Run History   │   │
│  │                │  │                │  │                │   │
│  │ - Suggestions  │  │ - Live Logs    │  │ - Step Details │   │
│  │ - Apply Button │  │ - Color-coded  │  │ - Memory Info  │   │
│  └────────┬───────┘  └────────┬───────┘  └────────┬───────┘   │
│           │                   │                    │            │
│           └───────────────────┼────────────────────┘            │
│                               │                                 │
└───────────────────────────────┼─────────────────────────────────┘
                                │ HTTP/REST API
┌───────────────────────────────┼─────────────────────────────────┐
│                         BACKEND                                 │
├───────────────────────────────┼─────────────────────────────────┤
│  ┌────────────────────────────▼──────────────────────────────┐ │
│  │              Flask API (app.py)                           │ │
│  │  - POST /workflows/{id}/execute                           │ │
│  │  - GET  /workflows/{id}/nodes/{node_id}/suggestions       │ │
│  │  - GET  /workflows/run/{id}/status                        │ │
│  └────────────────┬──────────────────┬────────────────────────┘ │
│                   │                  │                          │
│  ┌────────────────▼──────┐  ┌────────▼──────────────┐          │
│  │  WorkflowExecutor     │  │  MemoryManager        │          │
│  │  (workflow_engine.py) │◄─┤  (memory_system.py)   │          │
│  │                       │  │                       │          │
│  │ - execute_workflow()  │  │ - retrieve_memories() │          │
│  │ - _execute_node()     │  │ - record_usage()      │          │
│  │ - _query_memories()   │  │ - detect_conflicts()  │          │
│  │ - extract_suggestions()  │                       │          │
│  └───────────────────────┘  └───────────────────────┘          │
│                   │                  │                          │
│  ┌────────────────▼──────────────────▼────────────────┐        │
│  │              MongoDB Collections                   │        │
│  │  - workflows       - memories                      │        │
│  │  - workflow_runs   - projects                      │        │
│  └────────────────────────────────────────────────────┘        │
└─────────────────────────────────────────────────────────────────┘
```

### Key Classes & Files

#### Backend

| File | Primary Classes | Responsibility |
|------|----------------|----------------|
| `memory_system.py` | `MemoryManager`<br>`MemoryEntry` | Memory storage, retrieval, confidence tracking |
| `workflow_engine.py` | `WorkflowExecutor`<br>`StepExecution` | Workflow execution, memory consultation |
| `app.py` | Flask routes | HTTP API, request handling |

#### Frontend

| File | Key Functions | Responsibility |
|------|--------------|----------------|
| `workflow-canvas.js` | `loadStepSuggestions()`<br>`applyMemorySuggestion()` | Step inspector, suggestion UI |
| `workflows.js` | `formatLogLine()`<br>`showRunDetails()` | Execution logs, run history |
| `workflow.css` | `.log-memory-*`<br>`.step-memories` | Memory UI styling |

---

## Memory Consultation Flow

### Complete Execution Flow with Memory

```
┌─────────────────────────────────────────────────────────────────┐
│ 1. WORKFLOW EXECUTION STARTS                                    │
│    User clicks "Execute" or API call: POST /workflows/{id}/execute
└─────────────────┬───────────────────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────────────────┐
│ 2. FOR EACH STEP IN WORKFLOW                                    │
│    WorkflowExecutor._execute_node(node, context)                │
└─────────────────┬───────────────────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────────────────┐
│ 3. QUERY RELEVANT MEMORIES                                      │
│    memories = _query_step_memories(node, workflow_id, project_id)
│                                                                  │
│    Query Order:                                                 │
│    ┌──────────────────────────────────────────────┐            │
│    │ a. Workflow-specific (min 30% confidence)    │            │
│    │    scope='workflow', scope_id=workflow_id    │            │
│    │    → Returns top 3 matches                   │            │
│    ├──────────────────────────────────────────────┤            │
│    │ b. Project-specific (min 40% confidence)     │            │
│    │    scope='project', scope_id=project_id      │            │
│    │    → Returns top 3 matches                   │            │
│    ├──────────────────────────────────────────────┤            │
│    │ c. Global (min 50% confidence)               │            │
│    │    scope='global'                            │            │
│    │    → Returns top 2 matches                   │            │
│    └──────────────────────────────────────────────┘            │
│                                                                  │
│    Sort by: Scope priority (workflow>project>global),           │
│             then relevance score                                │
│                                                                  │
│    Log: "📌 Found 2 workflow-specific memories"                 │
│    Log: "📁 Found 1 project-specific memories"                  │
│    Log: "🌐 Found 3 global memories"                            │
│    Log: "💡 Step consulted 5 memories: mem_123 (92%), ..."     │
└─────────────────┬───────────────────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────────────────┐
│ 4. EXTRACT MEMORY DECISION (AUTO-FILL CHECK)                   │
│    decision = _extract_memory_decision(memories, node_type)     │
│                                                                  │
│    Check if any memory has:                                     │
│    - Confidence ≥ 75%                                           │
│    - Matches current node_type in STEP_DECISION_SCHEMA         │
│                                                                  │
│    If found:                                                    │
│      step.used_memory_decision = True                           │
│      step.memory_decision_result = memory['content']            │
│      Log: "✅ Memory mem_123 selected for auto-fill (92%)"     │
│      Log: "💾 MEMORY SUGGESTION: prefer AWS (92%)"             │
└─────────────────┬───────────────────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────────────────┐
│ 5. APPLY MEMORY TO COMMAND (IF DECISION EXISTS)                │
│    modified_cmd = _apply_memory_decision_to_command(cmd, decision)
│                                                                  │
│    Pattern Matching:                                            │
│    - Memory content: "prefer AWS"                               │
│    - Command: "deploy --provider {provider}"                   │
│    - Result: "deploy --provider aws"                           │
│                                                                  │
│    Log: "💾 Memory mem_123: Applied [provider=aws]"            │
│    Log: "    Command: ... → deploy --provider aws"             │
└─────────────────┬───────────────────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────────────────┐
│ 6. EXECUTE COMMAND                                              │
│    result = subprocess.run(modified_cmd)                        │
│    step.status = SUCCESS or FAILED                              │
│    step.duration_ms = elapsed_time                              │
└─────────────────┬───────────────────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────────────────┐
│ 7. UPDATE MEMORY CONFIDENCE (FEEDBACK LOOP)                    │
│    IF step.used_memory_decision:                               │
│                                                                  │
│      memory_manager.record_memory_usage(                        │
│        memory_id = decision['memory_id'],                       │
│        success = (step.status == SUCCESS)                       │
│      )                                                          │
│                                                                  │
│      IF success:                                                │
│        memory.confidence += 0.10  # Reinforcement              │
│        Log: "💚 REINFORCED: 92% → 100% (+8%)"                  │
│                                                                  │
│      ELSE (failure):                                            │
│        memory.confidence -= 0.15  # Penalty                    │
│        Log: "💔 PENALIZED: 78% → 63% (-15%)"                   │
└─────────────────┬───────────────────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────────────────┐
│ 8. NEXT STEP OR COMPLETE                                        │
│    If more steps: Go to step 2                                  │
│    If done: Workflow execution complete                         │
└─────────────────────────────────────────────────────────────────┘
```

### Code Flow Example

```python
# workflow_engine.py - WorkflowExecutor._execute_node()

def _execute_node(self, node, context):
    """Execute step with memory consultation"""
    
    # 1. Query memories
    memories = self._query_step_memories(node, context.workflow_id)
    # Returns: [(mem_dict, relevance_score), ...]
    
    # 2. Extract high-confidence decision
    decision = self._extract_memory_decision(memories, node.get('type'))
    # Returns: {'memory_id': 'mem_123', 'confidence': 0.92, ...} or None
    
    # 3. Apply to command if decision exists
    command = node.get('command')
    if decision and decision['confidence'] >= 0.75:
        command = self._apply_memory_decision_to_command(command, decision)
        step.used_memory_decision = True
    
    # 4. Execute
    result = execute_command(command)
    
    # 5. Update memory confidence (feedback loop)
    if step.used_memory_decision:
        self.memory_manager.record_memory_usage(
            decision['memory_id'],
            success=(result.returncode == 0)
        )
```

---

## Scope Hierarchy

### Three-Tier Priority System

The system queries memories in order of **specificity**, with different confidence thresholds per scope:

```
┌─────────────────────────────────────────────────────────────────┐
│ SCOPE 1: WORKFLOW-SPECIFIC                                     │
│ Confidence Threshold: ≥30%                                      │
│ Priority: HIGHEST                                               │
├─────────────────────────────────────────────────────────────────┤
│ Description:                                                    │
│   Memories tagged with this exact workflow_id                   │
│                                                                  │
│ Examples:                                                       │
│   • "This workflow always deploys to AWS us-east-1"            │
│   • "Workflow 'Deploy Backend' uses Docker build step"         │
│   • "Last run failed because of missing env var"               │
│                                                                  │
│ Why Lower Threshold (30%)?                                      │
│   Workflow-specific context is HIGHLY relevant even if          │
│   confidence is moderate. Better to suggest and let user        │
│   decide than to hide potentially useful information.           │
├─────────────────────────────────────────────────────────────────┤
│ Query:                                                          │
│   memory_manager.retrieve_memories(                             │
│     scope='workflow',                                           │
│     scope_id=workflow_id,                                       │
│     min_confidence=0.3,                                         │
│     top_k=3                                                     │
│   )                                                             │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│ SCOPE 2: PROJECT-SPECIFIC                                      │
│ Confidence Threshold: ≥40%                                      │
│ Priority: MEDIUM                                                │
├─────────────────────────────────────────────────────────────────┤
│ Description:                                                    │
│   Memories tagged with project_id, applicable to all            │
│   workflows within the project                                  │
│                                                                  │
│ Examples:                                                       │
│   • "Project X always uses PostgreSQL database"                │
│   • "This project's API uses port 8080"                        │
│   • "Project prefers React for frontend"                       │
│                                                                  │
│ Why Medium Threshold (40%)?                                     │
│   Project-wide knowledge should be reasonably confident         │
│   since it applies broadly. Prevents low-quality project        │
│   memories from polluting specific workflows.                   │
├─────────────────────────────────────────────────────────────────┤
│ Query:                                                          │
│   memory_manager.retrieve_memories(                             │
│     scope='project',                                            │
│     scope_id=project_id,                                        │
│     min_confidence=0.4,                                         │
│     top_k=3                                                     │
│   )                                                             │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│ SCOPE 3: GLOBAL                                                │
│ Confidence Threshold: ≥50%                                      │
│ Priority: LOWEST                                                │
├─────────────────────────────────────────────────────────────────┤
│ Description:                                                    │
│   Universal knowledge applicable across all workflows           │
│   and projects                                                  │
│                                                                  │
│ Examples:                                                       │
│   • "AWS is more reliable than other cloud providers"          │
│   • "PostgreSQL is better for relational data"                 │
│   • "Always validate input before processing"                  │
│                                                                  │
│ Why High Threshold (50%)?                                       │
│   Global knowledge must be highly trusted to override           │
│   specific context. Prevents speculative general knowledge      │
│   from interfering with precise workflow/project decisions.     │
├─────────────────────────────────────────────────────────────────┤
│ Query:                                                          │
│   memory_manager.retrieve_memories(                             │
│     scope='global',                                             │
│     min_confidence=0.5,                                         │
│     top_k=2                                                     │
│   )                                                             │
└─────────────────────────────────────────────────────────────────┘
```

### Scope Selection Logic

```python
# Example: Querying memories for a deploy step

memories_workflow = query(scope='workflow', workflow_id='wf_123', min_conf=0.3)
# Result: [
#   {'content': 'This workflow uses AWS', 'confidence': 0.35}  ✅ (≥30%)
# ]

memories_project = query(scope='project', project_id='proj_456', min_conf=0.4)
# Result: [
#   {'content': 'Project prefers Azure', 'confidence': 0.88},  ✅ (≥40%)
#   {'content': 'Use staging env', 'confidence': 0.38}         ❌ (<40%)
# ]

memories_global = query(scope='global', min_conf=0.5)
# Result: [
#   {'content': 'AWS is most reliable', 'confidence': 0.75},   ✅ (≥50%)
#   {'content': 'Consider GCP', 'confidence': 0.45}            ❌ (<50%)
# ]

# Combined & sorted by scope priority:
all_memories = [
  (workflow_mem_1, scope_priority=1.0),  # Workflow scope (highest)
  (project_mem_1, scope_priority=0.7),   # Project scope (medium)
  (global_mem_1, scope_priority=0.5)     # Global scope (lowest)
]
```

---

## Decision Schema

### Step Type → Decision Fields Mapping

The `STEP_DECISION_SCHEMA` defines which decision fields are relevant for each step type:

```python
# backend/workflow_engine.py

STEP_DECISION_SCHEMA = {
    "deploy": {
        "description": "Deployment/infrastructure step",
        "decision_fields": [
            {
                "name": "provider",
                "aliases": ["cloud", "platform", "host"],
                "pattern_keywords": ["aws", "azure", "gcp", "heroku", "vercel", "netlify"]
            },
            {
                "name": "region",
                "aliases": ["location", "datacenter"],
                "pattern_keywords": ["us-east", "us-west", "eu-west", "eu-central", "asia-pacific"]
            },
            {
                "name": "environment",
                "aliases": ["env", "stage"],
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
                "pattern_keywords": ["postgres", "postgresql", "mysql", "mongodb", "dynamodb", "redis"]
            },
            {
                "name": "cache",
                "aliases": ["caching", "cache_type"],
                "pattern_keywords": ["redis", "memcached", "elasticache"]
            }
        ]
    },
    
    "configure": {
        "description": "Configuration step",
        "decision_fields": [
            {
                "name": "framework",
                "aliases": ["web_framework", "frontend_framework"],
                "pattern_keywords": ["react", "vue", "angular", "svelte", "next", "nuxt"]
            },
            {
                "name": "template_engine",
                "aliases": ["templates"],
                "pattern_keywords": ["jinja", "jinja2", "handlebars", "ejs", "pug"]
            }
        ]
    },
    
    "build": {
        "description": "Build/compile step",
        "decision_fields": [
            {
                "name": "build_tool",
                "pattern_keywords": ["webpack", "vite", "rollup", "parcel", "esbuild"]
            },
            {
                "name": "package_manager",
                "pattern_keywords": ["npm", "yarn", "pnpm", "pip", "poetry"]
            }
        ]
    },
    
    "test": {
        "description": "Testing step",
        "decision_fields": [
            {
                "name": "test_framework",
                "pattern_keywords": ["jest", "mocha", "pytest", "unittest", "vitest"]
            }
        ]
    },
    
    "choose": {
        "description": "Decision/choice step",
        "decision_fields": [
            {
                "name": "selection",
                "pattern_keywords": []  # Open-ended
            }
        ]
    }
}
```

### How Schema Matching Works

```
Memory: "prefer PostgreSQL for database"
Step Type: "setup"
Schema: STEP_DECISION_SCHEMA["setup"]

Matching Process:
┌─────────────────────────────────────────────┐
│ 1. Get decision fields for "setup"          │
│    → ["database", "cache"]                  │
├─────────────────────────────────────────────┤
│ 2. For each field, check pattern keywords   │
│                                             │
│    Field: "database"                        │
│    Keywords: ["postgres", "mysql", ...]     │
│                                             │
│    Memory content (lowercase):              │
│    "prefer postgresql for database"         │
│                                             │
│    Match found: "postgres" in content ✅    │
├─────────────────────────────────────────────┤
│ 3. Create suggestion:                       │
│    {                                        │
│      field_name: "database",                │
│      suggested_value: "postgres",           │
│      confidence: 0.88                       │
│    }                                        │
└─────────────────────────────────────────────┘
```

### Example: Multi-Field Matching

```
Memory 1: "use AWS us-east-1 for production deployments"
Memory 2: "prefer PostgreSQL database"
Step: "deploy" type with command: "deploy --provider {provider} --region {region}"

Schema Matching:
┌──────────────────────────────────────────────────────────┐
│ Memory 1 → "deploy" schema                               │
│   ├─ "provider" field: "aws" found ✅                    │
│   │   → {field: "provider", value: "aws", conf: 0.92}   │
│   └─ "region" field: "us-east-1" found ✅                │
│       → {field: "region", value: "us-east-1", conf: 0.92}│
│                                                          │
│ Memory 2 → "deploy" schema                               │
│   ├─ "provider" field: no match ❌                       │
│   ├─ "region" field: no match ❌                         │
│   └─ "environment" field: no match ❌                    │
│   (This memory doesn't apply to deploy steps)            │
└──────────────────────────────────────────────────────────┘

Final Suggestions:
[
  {field_name: "provider", suggested_value: "aws", confidence: 0.92},
  {field_name: "region", suggested_value: "us-east-1", confidence: 0.92}
]
```

---

## Confidence System

### Confidence Scale

```
┌────────────────────────────────────────────────────────────┐
│ CONFIDENCE LEVEL INTERPRETATION                            │
├────────────────────────────────────────────────────────────┤
│ 0.95 - 1.00  │ CERTAIN       │ ✅ Auto-use, high trust   │
│ 0.80 - 0.94  │ HIGH          │ ✅ Auto-use, log decision │
│ 0.75 - 0.79  │ USABLE        │ ⚡ Auto-use threshold     │
│ 0.50 - 0.74  │ MODERATE      │ 💡 Show as suggestion     │
│ 0.30 - 0.49  │ LOW           │ 💬 Mention in context     │
│ 0.00 - 0.29  │ VERY LOW      │ 🚫 Ignore                 │
└────────────────────────────────────────────────────────────┘
```

### Confidence Thresholds

| Action | Threshold | Rationale |
|--------|-----------|-----------|
| **Auto-fill command** | ≥75% | High enough to trust, not so high that nothing qualifies |
| **Show in UI suggestions** | ≥30% (workflow)<br>≥40% (project)<br>≥50% (global) | Scope-specific thresholds balance relevance vs quality |
| **Include in step consultation** | ≥30% | Low bar for awareness, filtered later for action |

### Confidence Adjustment Rules

#### Reinforcement (Success)

```python
if execution_success and memory_was_used:
    old_confidence = memory.confidence
    memory.confidence = min(1.0, memory.confidence + 0.10)
    
    # Example:
    # Before: 0.85
    # After:  0.95  (+0.10, or +10%)
    
    # Edge case: Already at 95%
    # Before: 0.95
    # After:  1.00  (capped at 100%, only +5%)
```

#### Penalty (Failure)

```python
if execution_failed and memory_was_used:
    old_confidence = memory.confidence
    memory.confidence = max(0.0, memory.confidence - 0.15)
    
    # Example:
    # Before: 0.78
    # After:  0.63  (-0.15, or -15%)
    
    # Edge case: Low confidence
    # Before: 0.10
    # After:  0.00  (floored at 0%, memory becomes useless)
```

#### Decay (Unused)

```python
# Memory hasn't been used in 30+ days
days_unused = (now - memory.last_used_at).days

if days_unused > 30:
    decay_rate = 0.01  # 1% per day
    decay_amount = (days_unused - 30) * decay_rate
    memory.confidence = max(0.0, memory.confidence - decay_amount)
    
    # Example: Memory unused for 60 days
    # Decay: (60 - 30) * 0.01 = 0.30
    # Before: 0.85
    # After:  0.55  (-30% over 30 days of non-use)
```

### Confidence Evolution Example

```
Timeline: Memory "prefer AWS for deployments"

Day 0:  Created with confidence 0.70 (default)
        └─ Stored: "prefer AWS for deployments"

Day 1:  Used in successful deployment
        ├─ Execution: SUCCESS
        └─ Confidence: 0.70 → 0.80 (+10%)

Day 3:  Used in successful deployment
        ├─ Execution: SUCCESS
        └─ Confidence: 0.80 → 0.90 (+10%)

Day 5:  Used in failed deployment (network issue)
        ├─ Execution: FAILED
        └─ Confidence: 0.90 → 0.75 (-15%)

Day 6:  Used in successful deployment
        ├─ Execution: SUCCESS
        └─ Confidence: 0.75 → 0.85 (+10%)

Day 8:  Used in successful deployment
        ├─ Execution: SUCCESS
        └─ Confidence: 0.85 → 0.95 (+10%)

Day 10: Used in successful deployment
        ├─ Execution: SUCCESS
        └─ Confidence: 0.95 → 1.00 (+5%, capped)

Day 40: Not used for 30 days
        ├─ Decay: Not yet triggered (only decays after 30 days)
        └─ Confidence: 1.00 (unchanged)

Day 70: Unused for 60 days
        ├─ Decay: (70 - 40) * 0.01 = 0.30
        └─ Confidence: 1.00 → 0.70 (-30%)
```

---

## Conflict Resolution

### What is a Memory Conflict?

A conflict occurs when **multiple memories suggest different values for the same decision field**.

### Example Conflict

```
Step: Deploy production
Type: "deploy"
Field: "provider"

Memory 1 (workflow, 85%): "prefer AWS for this workflow"
Memory 2 (project, 88%):  "project uses Azure cloud"
Memory 3 (global, 75%):   "GCP is cheapest option"

→ CONFLICT: 3 different values for "provider" field
```

### Resolution Strategy

#### 1. **Conflict Detection**

```python
# Group suggestions by field_name
field_suggestions = {
    "provider": [
        {"suggested_value": "aws", "confidence": 0.85},
        {"suggested_value": "azure", "confidence": 0.88},
        {"suggested_value": "gcp", "confidence": 0.75}
    ]
}

# Check for unique values
unique_values = {"aws", "azure", "gcp"}
if len(unique_values) > 1:
    # CONFLICT DETECTED!
```

#### 2. **Auto-Resolution: Highest Confidence**

```python
# Select suggestion with highest confidence
best_suggestion = max(suggestions, key=lambda s: s['confidence'])

# Result:
# {
#   "field_name": "provider",
#   "suggested_value": "azure",  # ← Winner (88% > 85% > 75%)
#   "confidence": 0.88
# }
```

#### 3. **Logging**

```python
logger.warning(
    "⚠️ CONFLICT in step 'Deploy production': "
    "Field 'provider' has 3 different suggestions: "
    "aws (confidence: 85%), azure (confidence: 88%), gcp (confidence: 75%). "
    "Auto-selecting highest confidence."
)

logger.info(
    "✅ CONFLICT RESOLVED: Selected 'azure' with 88% confidence"
)
```

### Conflict Resolution Flowchart

```
┌────────────────────────────────────────┐
│ Collect all memory suggestions        │
│ for a step                             │
└───────────────┬────────────────────────┘
                │
                ▼
┌────────────────────────────────────────┐
│ Group by field_name                    │
│ Example:                               │
│   provider: [aws, azure, gcp]          │
│   region: [us-east-1, us-east-1]       │
└───────────────┬────────────────────────┘
                │
                ▼
        ┌───────┴────────┐
        │ For each field │
        └───────┬────────┘
                │
                ▼
┌────────────────────────────────────────┐
│ Count unique values                    │
└───────────────┬────────────────────────┘
                │
        ┌───────┴────────┐
        │                │
        ▼                ▼
┌──────────────┐  ┌──────────────────┐
│ 1 unique     │  │ 2+ unique values │
│ value        │  │ (CONFLICT!)      │
└──────┬───────┘  └──────┬───────────┘
       │                  │
       │                  ▼
       │          ┌──────────────────┐
       │          │ Log conflict:    │
       │          │ "⚠️ CONFLICT"    │
       │          └──────┬───────────┘
       │                  │
       │                  ▼
       │          ┌──────────────────┐
       │          │ Select highest   │
       │          │ confidence       │
       │          └──────┬───────────┘
       │                  │
       │                  ▼
       │          ┌──────────────────┐
       │          │ Log resolution:  │
       │          │ "✅ RESOLVED"    │
       │          └──────┬───────────┘
       │                  │
       └──────────────────┴───────────┐
                                      │
                                      ▼
                        ┌─────────────────────┐
                        │ Add to final        │
                        │ suggestions list    │
                        └─────────────────────┘
```

### Conflict Priority Rules

1. **Highest Confidence Wins**
   - 92% > 85% > 78%

2. **Scope Already Factored In**
   - Scope priority is applied during memory querying
   - Workflow memories get higher effective scores

3. **User Can Override**
   - Conflicted decisions are shown in UI
   - User can choose different option via "Use this →" button

---

## Feedback Loop

### The Learning Cycle

```
┌─────────────────────────────────────────────────────────────┐
│                   FEEDBACK LOOP CYCLE                       │
└─────────────────────────────────────────────────────────────┘

    ┌────────────────────────────────────────────┐
    │ 1. MEMORY CREATED                          │
    │    Initial confidence: 0.70                │
    └────────────────┬───────────────────────────┘
                     │
                     ▼
    ┌────────────────────────────────────────────┐
    │ 2. MEMORY RETRIEVED                        │
    │    Step queries relevant memories          │
    │    Memory returned with confidence 0.70    │
    └────────────────┬───────────────────────────┘
                     │
                     ▼
    ┌────────────────────────────────────────────┐
    │ 3. MEMORY USED (AUTO-FILL)                 │
    │    Command modified based on memory        │
    │    step.used_memory_decision = True        │
    └────────────────┬───────────────────────────┘
                     │
                     ▼
    ┌────────────────────────────────────────────┐
    │ 4. COMMAND EXECUTED                        │
    │    Result: SUCCESS or FAILURE              │
    └────────────────┬───────────────────────────┘
                     │
          ┌──────────┴──────────┐
          │                     │
          ▼                     ▼
┌──────────────────┐  ┌──────────────────┐
│ 5a. SUCCESS      │  │ 5b. FAILURE      │
│     +10% conf    │  │     -15% conf    │
│     0.70 → 0.80  │  │     0.70 → 0.55  │
└──────────────────┘  └──────────────────┘
          │                     │
          └──────────┬──────────┘
                     │
                     ▼
    ┌────────────────────────────────────────────┐
    │ 6. MEMORY UPDATED                          │
    │    New confidence persisted to database    │
    │    Usage stats incremented                 │
    └────────────────┬───────────────────────────┘
                     │
                     ▼
    ┌────────────────────────────────────────────┐
    │ 7. NEXT EXECUTION                          │
    │    Memory retrieved with NEW confidence    │
    │    Cycle repeats...                        │
    └────────────────────────────────────────────┘
                     │
                     └──── (back to step 2)
```

### Feedback Implementation

#### Backend (workflow_engine.py)

```python
# After step execution
if step.used_memory_decision and self.memory_manager:
    # Extract memory ID from decision
    memory_id = step.memory_suggestions[0]['memory_id']
    
    # Record usage with outcome
    self.memory_manager.record_memory_usage(
        memory_id=memory_id,
        success=(step.status == ExecutionStatus.SUCCESS),
        outcome=f"Step '{step.node_name}' result"
    )
```

#### Memory System (memory_system.py)

```python
def record_memory_usage(self, memory_id: str, success: bool, 
                       outcome: Optional[str] = None) -> bool:
    """Update memory confidence based on execution outcome"""
    
    memory = self._get_memory(memory_id)
    if not memory:
        return False
    
    old_confidence = memory.confidence
    
    if success:
        # Reinforcement: +10%
        memory.reinforce(0.10)
        logger.info(
            f"💚 Memory {memory_id}: REINFORCED (success) → "
            f"confidence {old_confidence:.2%} → {memory.confidence:.2%} "
            f"(+{memory.confidence - old_confidence:.2%})"
        )
    else:
        # Penalty: -15%
        memory.penalize(0.15)
        logger.warning(
            f"💔 Memory {memory_id}: PENALIZED (failure) → "
            f"confidence {old_confidence:.2%} → {memory.confidence:.2%} "
            f"({memory.confidence - old_confidence:+.2%})"
        )
    
    memory.mark_used()  # Update last_used_at
    self._save_memory(memory)
    
    return True
```

### Feedback Statistics

Each memory tracks:
- `usage_count`: Total times memory was consulted
- `reinforcement_count`: Times it led to success
- `penalty_count`: Times it led to failure
- `success_rate`: reinforcement / (reinforcement + penalty)

```python
# Example memory stats after 10 uses
memory = {
    "id": "mem_123",
    "content": "prefer AWS for deployments",
    "confidence": 0.92,
    "usage_count": 10,
    "reinforcement_count": 8,   # 8 successes
    "penalty_count": 2,          # 2 failures
    "success_rate": 0.80         # 80% success rate
}
```

---

## API Reference

### Memory Suggestions Endpoint

**Get memory suggestions for a workflow step**

```http
GET /api/workflows/{workflow_id}/nodes/{node_id}/suggestions
```

**Query Parameters:**
- `project_id` (optional): Project ID for project-scoped memory filtering

**Response:**
```json
{
    "step_id": "setup_step",
    "step_name": "Setup database",
    "step_type": "setup",
    "step_description": "Setup/initialization step",
    "available_fields": [
        {
            "name": "database",
            "aliases": ["db", "database_type"],
            "pattern_keywords": ["postgres", "mysql", "mongodb"]
        }
    ],
    "suggestions": [
        {
            "memory_id": "mem_abc123",
            "field_name": "database",
            "suggested_value": "postgres",
            "memory_content": "prefer PostgreSQL for database",
            "confidence": 0.88,
            "relevance": 0.95,
            "category": "preference"
        }
    ],
    "suggestion_count": 1,
    "high_confidence_count": 1
}
```

**Example:**
```javascript
// Frontend code
const suggestions = await api(
    `/workflows/${workflowId}/nodes/${nodeId}/suggestions?project_id=${projectId}`
);

// Display in UI
suggestions.suggestions.forEach(s => {
    console.log(`${s.field_name}: ${s.suggested_value} (${s.confidence*100}%)`);
});
```

---

## UI Integration

### Step Inspector Memory Suggestions

**Location:** Step configuration panel  
**Trigger:** When user selects a step for editing

```javascript
// workflow-canvas.js

function openInspector(node) {
    // ... existing code ...
    
    // Load memory suggestions
    loadStepSuggestions(node, suggestionsContainer);
}

async function loadStepSuggestions(node, container) {
    const workflowId = currentWorkflow.id;
    const nodeId = node.id;
    
    const data = await api(
        `/workflows/${workflowId}/nodes/${nodeId}/suggestions`
    );
    
    if (!data.suggestions || data.suggestions.length === 0) {
        container.innerHTML = '<p>No memory suggestions available</p>';
        return;
    }
    
    // Render suggestions with "Use this →" buttons
    container.innerHTML = data.suggestions.map(s => `
        <div class="memory-suggestion">
            <div class="suggestion-field">${s.field_name}</div>
            <div class="suggestion-value">${s.suggested_value}</div>
            <div class="suggestion-confidence">${(s.confidence*100).toFixed(0)}%</div>
            <button onclick="applyMemorySuggestion('${node.id}', '${s.field_name}', '${s.suggested_value}')">
                Use this →
            </button>
        </div>
    `).join('');
}
```

### Execution Log Visualization

**Location:** Workflow execution modal & run history  
**Rendering:** Real-time during execution

```javascript
// workflows.js

function formatLogLine(line) {
    // Memory suggestion
    if (line.includes('💾 MEMORY SUGGESTION')) {
        return `<div class="log-line log-memory-suggestion">
            <i class="fas fa-database"></i> ${escapeHtml(line)}
        </div>`;
    }
    
    // Conflict warning
    if (line.includes('⚠️ CONFLICT')) {
        return `<div class="log-line log-memory-conflict">
            <i class="fas fa-exclamation-triangle"></i> ${escapeHtml(line)}
        </div>`;
    }
    
    // ... more formatting rules ...
}
```

### Step Details with Memory Info

**Location:** Run history details modal

```javascript
// Show which memories were consulted
${step.consulted_memories && step.consulted_memories.length > 0 ? `
    <div class="step-memories">
        <div class="memories-header">
            <i class="fas fa-database"></i> Consulted ${step.consulted_memories.length} memories
        </div>
        ${step.consulted_memories.slice(0, 3).map(mem => `
            <div class="memory-item">
                <span class="memory-confidence">${(mem.confidence * 100).toFixed(0)}%</span>
                <span class="memory-content">${escapeHtml(mem.content.substring(0, 60))}</span>
            </div>
        `).join('')}
    </div>
` : ''}

${step.used_memory_decision ? `
    <div class="step-memory-decision">
        <i class="fas fa-check-circle"></i> Used memory decision: 
        <strong>${escapeHtml(step.memory_decision_result)}</strong>
    </div>
` : ''}
```

---

## Testing & Validation

### Test Script

**File:** `backend/test_memory_decisions.py`

**Purpose:** End-to-end validation of memory-driven workflow execution

**Test Flow:**
1. Create memory with known content and confidence
2. Create workflow with step that matches memory decision field
3. Get memory suggestions via API
4. Execute workflow
5. Verify memory decision was applied to command
6. Verify memory confidence was updated

**Run:**
```bash
cd backend
python test_memory_decisions.py
```

**Expected Output:**
```
✅ Test 1: Create memory
   Created memory: mem_abc123 (confidence: 0.85)

✅ Test 2: Create workflow
   Created workflow: wf_xyz789

✅ Test 3: Get suggestions
   Found 1 suggestions, 1 high-confidence (≥75%)
   Suggestion: framework=React (85%)

✅ Test 4: Execute workflow
   Run ID: run_123456
   Status: success

✅ Test 5: Verify decision applied
   Command modified: setup --framework React

✅ Test 6: Verify confidence updated
   Memory confidence: 0.85 → 0.95 (+10%)

ALL TESTS PASSED ✅
```

### Manual Testing Checklist

- [ ] Create workflow with `{variable}` placeholders
- [ ] Create memory matching decision field
- [ ] Open step inspector → See suggestions
- [ ] Click "Use this →" → Command updated
- [ ] Execute workflow → See memory logs in real-time
- [ ] Check run history → See memory details per step
- [ ] Verify memory confidence changed after execution
- [ ] Test conflict scenario (2+ memories, same field, different values)
- [ ] Verify conflict resolution in logs

---

## Summary

The Memory Intelligence System provides:

✅ **Adaptive Workflows** - Learn from experience, improve over time  
✅ **Context-Aware Execution** - Scope hierarchy ensures relevant knowledge  
✅ **Transparent Decisions** - Full visibility into what influenced decisions  
✅ **Automatic Conflict Resolution** - Handles contradictions intelligently  
✅ **Feedback-Driven Learning** - Confidence adjusts based on outcomes  
✅ **User-Friendly UI** - Suggestions displayed clearly, easy to apply  

**Result:** Workflows become smarter with each execution! 🎉

---

**Last Updated:** February 4, 2026  
**Version:** 2.0  
**Status:** ✅ Production Ready
