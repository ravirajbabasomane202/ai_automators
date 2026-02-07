"""
MongoDB Database Initialization Script (v2.0)
Fully graph-based workflows (nodes + edges)
Canvas + backend compatible
"""

from pymongo import MongoClient
from datetime import datetime, timedelta
import random

# ============================================================================
# CONNECT
# ============================================================================

client = MongoClient("mongodb://localhost:27017/")
db = client.val_assistant

print("⚠️ Clearing existing collections...")
for name in db.list_collection_names():
    if name != "system.indexes":
        db[name].delete_many({})

# ============================================================================
# INDEXES
# ============================================================================

print("🔧 Creating indexes...")
db.memory.create_index([("category", 1)])
db.memory.create_index([("last_accessed", -1)])
db.logs.create_index([("timestamp", -1)])
db.logs.create_index([("type", 1)])
db.projects.create_index([("created_at", -1)])
db.goals.create_index([("created_at", -1)])
db.workflows.create_index([("schema_version", 1)])

# ============================================================================
# PREFERENCES
# ============================================================================

print("⚙️ Preferences...")
db.preferences.insert_one({
    "key": "preferences",
    "value": {
        "default_project_location": "./projects",
        "theme": "dark",
        "voice_enabled": True,
        "voice_mode": "normal",
        "wake_word": "Hey Raj",
        "auto_confirm": False,
        "language": "en-US",
        "speech_rate": 1.0
    },
    "last_updated": datetime.now()
})

# ============================================================================
# SAFETY RULES
# ============================================================================

print("🛡️ Safety rules...")
db.safety_rules.insert_many([
    {
        "rule": "git_reset_hard",
        "description": "Require confirmation for git reset --hard",
        "requires_confirmation": True,
        "severity": "critical",
        "pattern": "git.*reset.*hard"
    },
    {
        "rule": "delete_recursive",
        "description": "Require confirmation for recursive delete",
        "requires_confirmation": True,
        "severity": "critical",
        "pattern": "rm.*-r|rmtree"
    },
    {
        "rule": "install_package",
        "description": "Confirm package installs",
        "requires_confirmation": True,
        "severity": "high",
        "pattern": "npm install|pip install|cargo add"
    },
    {
        "rule": "modify_config",
        "description": "Warn on config edits",
        "requires_confirmation": True,
        "severity": "medium",
        "pattern": ".env|package.json|requirements.txt"
    }
])

# ============================================================================
# PROJECTS
# ============================================================================

print("📁 Projects...")
db.projects.insert_many([
    {
        "name": "dashboard-app",
        "description": "React + Vite dashboard",
        "type": "react",
        "path": "./projects/dashboard-app",
        "health": "good",
        "status": "active",
        "created_at": datetime.now() - timedelta(days=5),
        "updated_at": datetime.now() - timedelta(hours=2)
    },
    {
        "name": "api-backend",
        "description": "Flask API + MongoDB",
        "type": "flask",
        "path": "./projects/api-backend",
        "health": "good",
        "status": "active",
        "created_at": datetime.now() - timedelta(days=10),
        "updated_at": datetime.now() - timedelta(days=1)
    }
])

# ============================================================================
# WORKFLOWS (GRAPH-BASED – v2.0)
# ============================================================================

print("🔁 Workflows (graph-based)...")

def linear_workflow(name, description, commands):
    nodes = [
        {
            "id": "start",
            "type": "start",
            "name": "Start",
            "command": "",
            "position": {"x": 50, "y": 200}
        }
    ]

    edges = []
    prev = "start"
    x = 300

    for i, cmd in enumerate(commands):
        node_id = f"step_{i+1}"
        nodes.append({
            "id": node_id,
            "type": "action",
            "name": cmd,
            "command": cmd,
            "position": {"x": x, "y": 200}
        })
        edges.append({
            "from": prev,
            "to": node_id,
            "condition": "always"
        })
        prev = node_id
        x += 250

    nodes.append({
        "id": "end",
        "type": "end",
        "name": "End",
        "command": "",
        "position": {"x": x, "y": 200}
    })

    edges.append({
        "from": prev,
        "to": "end",
        "condition": "always"
    })

    return {
        "name": name,
        "description": description,
        "trigger": "manual",
        "nodes": nodes,
        "edges": edges,
        "schema_version": "2.0",
        "created_at": datetime.now(),
        "validated_at": datetime.now(),
        "run_count": 0,
        "last_run": None
    }

db.workflows.insert_many([
    linear_workflow(
        "React Project Setup",
        "Setup React + Vite project",
        [
            "npm create vite@latest app -- --template react-ts",
            "cd app",
            "npm install",
            "npm run dev"
        ]
    ),
    linear_workflow(
        "Daily Health Check",
        "System diagnostics",
        [
            "mongo --eval 'db.stats()'",
            "df -h",
            "free -m"
        ]
    )
])

# ============================================================================
# MEMORY
# ============================================================================

print("🧠 Memory...")
db.memory.insert_many([
    {
        "key": "preferred_framework",
        "content": "React + Vite + TypeScript",
        "category": "preference",
        "created_at": datetime.now() - timedelta(days=20),
        "last_accessed": datetime.now()
    },
    {
        "key": "mongodb_tips",
        "content": "Use indexes and aggregation pipelines",
        "category": "knowledge",
        "created_at": datetime.now() - timedelta(days=10),
        "last_accessed": datetime.now()
    }
])

# ============================================================================
# GOALS
# ============================================================================

print("🎯 Goals...")
db.goals.insert_many([
    {
        "title": "Finish Dashboard MVP",
        "status": "active",
        "priority": "high",
        "progress": 65,
        "created_at": datetime.now() - timedelta(days=7)
    }
])

# ============================================================================
# LOGS
# ============================================================================

print("📜 Logs...")
types = ["info", "warning", "error", "decision", "command"]
for _ in range(50):
    t = random.choice(types)
    db.logs.insert_one({
        "type": t,
        "description": f"Sample {t} log",
        "timestamp": datetime.now() - timedelta(hours=random.randint(1, 72)),
        "severity": "error" if t == "error" else "info",
        "source": "system"
    })

# ============================================================================
# UNDO STACK
# ============================================================================

print("↩️ Undo stack...")
db.undo_stack.insert_many([
    {
        "operation": "create_project",
        "status": "undone",
        "timestamp": datetime.now() - timedelta(hours=2)
    }
])

# ============================================================================
# SESSION
# ============================================================================

print("🟢 Initial session...")
db.sessions.insert_one({
    "status": "idle",
    "voice_enabled": True,
    "created_at": datetime.now(),
    "last_activity": datetime.now()
})

# ============================================================================
# DONE
# ============================================================================

print("\n" + "=" * 60)
print("✅ DATABASE INITIALIZED (Workflow v2.0 READY)")
print("=" * 60)
print(f"Projects:   {db.projects.count_documents({})}")
print(f"Workflows:  {db.workflows.count_documents({})}")
print(f"Memory:     {db.memory.count_documents({})}")
print(f"Goals:      {db.goals.count_documents({})}")
print(f"Logs:       {db.logs.count_documents({})}")
print("=" * 60)
print("Next:")
print("  mongod")
print("  python app.py")
print("  http://localhost:5000")
print("=" * 60)
