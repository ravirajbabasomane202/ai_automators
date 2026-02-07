#!/usr/bin/env python
"""Add sample workflows to database for testing"""
import json
from pymongo import MongoClient
from datetime import datetime

# Connect to MongoDB
client = MongoClient('mongodb://localhost:27017/')
db = client['val_assistant']
workflows_collection = db.workflows_db

# Clear existing workflows
workflows_collection.delete_many({})
print("✅ Cleared existing workflows")

# Sample workflows
workflows = [
    {
        "name": "Simple Echo Workflow",
        "description": "Demonstrates basic sequential execution",
        "nodes": [
            {"id": "start", "name": "Start", "type": "start", "command": ""},
            {"id": "echo1", "name": "Echo Message 1", "type": "action", "command": "echo 'Step 1: Processing...'"},
            {"id": "echo2", "name": "Echo Message 2", "type": "action", "command": "echo 'Step 2: Complete'"},
            {"id": "end", "name": "End", "type": "end", "command": ""}
        ],
        "edges": [
            {"from": "start", "to": "echo1", "condition": "always"},
            {"from": "echo1", "to": "echo2", "condition": "always"},
            {"from": "echo2", "to": "end", "condition": "always"}
        ],
        "trigger": "manual",
        "created_at": datetime.now().isoformat(),
        "run_count": 0
    },
    {
        "name": "Conditional Workflow",
        "description": "Demonstrates success/failure branching",
        "nodes": [
            {"id": "start", "name": "Start", "type": "start", "command": ""},
            {"id": "check", "name": "Check Status", "type": "action", "command": "exit 0"},
            {"id": "success_action", "name": "Success Handler", "type": "action", "command": "echo 'Operation succeeded!'"},
            {"id": "failure_action", "name": "Failure Handler", "type": "action", "command": "echo 'Operation failed!'"},
            {"id": "end", "name": "End", "type": "end", "command": ""}
        ],
        "edges": [
            {"from": "start", "to": "check", "condition": "always"},
            {"from": "check", "to": "success_action", "condition": "success"},
            {"from": "check", "to": "failure_action", "condition": "failure"},
            {"from": "success_action", "to": "end", "condition": "always"},
            {"from": "failure_action", "to": "end", "condition": "always"}
        ],
        "trigger": "manual",
        "created_at": datetime.now().isoformat(),
        "run_count": 0
    },
    {
        "name": "Quick Test Workflow",
        "description": "Very fast workflow to test modal display",
        "nodes": [
            {"id": "start", "name": "Start", "type": "start", "command": ""},
            {"id": "task1", "name": "Quick Task", "type": "action", "command": "echo 'Task executed'"},
            {"id": "end", "name": "End", "type": "end", "command": ""}
        ],
        "edges": [
            {"from": "start", "to": "task1", "condition": "always"},
            {"from": "task1", "to": "end", "condition": "always"}
        ],
        "trigger": "manual",
        "created_at": datetime.now().isoformat(),
        "run_count": 0
    }
]

# Insert workflows
result = workflows_collection.insert_many(workflows)
print(f"✅ Added {len(result.inserted_ids)} workflows to database")

# Verify
count = workflows_collection.count_documents({})
print(f"✅ Total workflows in database: {count}")

# List them
for workflow in workflows_collection.find():
    print(f"  - {workflow['name']} (ID: {workflow['_id']})")
