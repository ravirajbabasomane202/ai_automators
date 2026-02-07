#!/usr/bin/env python
"""Test workflow execution API"""
import requests
import json
import time
from pymongo import MongoClient

# Get first workflow ID from database
client = MongoClient('mongodb://localhost:27017/')
db = client['val_assistant']
workflow = db.workflows_db.find_one()

if not workflow:
    print("❌ No workflows found in database")
    exit(1)

workflow_id = str(workflow['_id'])
workflow_name = workflow.get('name', 'Unknown')
print(f"🚀 Testing workflow: {workflow_name}")
print(f"📋 Workflow ID: {workflow_id}")
print()

# Execute workflow
try:
    print("▶️  Executing workflow...")
    response = requests.post(f'http://localhost:5000/api/workflows/{workflow_id}/execute', json={})
    
    if response.status_code == 200:
        data = response.json()
        print(f"✅ Execution started!")
        print(f"   Run ID: {data.get('run_id')}")
        print(f"   Status: {data.get('workflow_status')}")
        print(f"   Steps: {data.get('steps_completed')}")
        print(f"   Errors: {data.get('error_count')}")
        
        run_id = data.get('run_id')
        if run_id:
            # Poll for status
            print()
            print("🔄 Polling execution status...")
            for i in range(5):
                time.sleep(0.5)
                status_response = requests.get(f'http://localhost:5000/api/workflows/runs/{run_id}')
                if status_response.status_code == 200:
                    status_data = status_response.json()
                    print(f"   [{i+1}] Status: {status_data.get('result', {}).get('workflow_status', 'unknown')}")
                else:
                    print(f"   [{i+1}] ❌ Status check failed: {status_response.status_code}")
    else:
        print(f"❌ Execution failed: {response.status_code}")
        print(response.text)
        
except Exception as e:
    print(f"❌ Error: {e}")
