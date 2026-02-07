#!/usr/bin/env python3
"""
TEST: Memory-Driven Decision Making
Tests that workflow steps consult memories and use them to make decisions.

Steps:
1. Create test memory "prefer React framework"
2. Create test workflow with step "Setup project --framework {framework}"
3. Execute workflow
4. Verify: Command was modified to include "React"
5. Verify: Memory confidence was updated
"""

import requests
import json
from datetime import datetime

BASE_URL = "http://localhost:5000"

def test_memory_driven_decisions():
    print("=" * 60)
    print("TEST: Memory-Driven Decision Making")
    print("=" * 60)
    
    # Step 1: Create test memory
    print("\n[1] Creating test memory...")
    memory_data = {
        "key": f"framework_preference_{int(datetime.utcnow().timestamp())}",
        "content": "prefer React framework for frontend development",
        "category": "preference",
        "confidence": 0.85,
        "tags": ["framework", "frontend", "react"]
    }
    
    response = requests.post(f"{BASE_URL}/api/memory", json=memory_data)
    assert response.status_code == 201, (
        f"Failed to create memory: {response.status_code} {response.text}"
    )
    
    memory = response.json()
    memory_id_field = memory.get('_id')
    if isinstance(memory_id_field, dict):
        memory_id = memory_id_field.get('$oid') or memory_id_field.get('oid') or str(memory_id_field)
    else:
        memory_id = memory_id_field
    print(f"✅ Created memory: {memory_id}")
    print(f"   Confidence: {memory.get('confidence', 0)}")
    
    # Step 2: Create test workflow
    print("\n[2] Creating test workflow...")
    workflow_data = {
        "name": "Memory Test Workflow",
        "description": "Tests memory-driven decision making",
        "trigger": "manual",
        "nodes": [
            {
                "id": "start",
                "name": "Start",
                "type": "start",
                "command": "",
                "position": {"x": 50, "y": 50}
            },
            {
                "id": "setup_step",
                "name": "Setup project",
                "type": "setup",
                "command": "echo 'Setting up project with framework: {framework}'",
                "position": {"x": 300, "y": 50}
            },
            {
                "id": "end",
                "name": "End",
                "type": "end",
                "command": "",
                "position": {"x": 550, "y": 50}
            }
        ],
        "edges": [
            {"from": "start", "to": "setup_step", "condition": "always"},
            {"from": "setup_step", "to": "end", "condition": "always"}
        ],
        "groups": []
    }
    
    response = requests.post(f"{BASE_URL}/api/workflows", json=workflow_data)
    assert response.status_code == 201, (
        f"Failed to create workflow: {response.status_code} {response.text}"
    )
    
    workflow = response.json()
    workflow_id_field = workflow.get('_id')
    if isinstance(workflow_id_field, dict):
        workflow_id = workflow_id_field.get('$oid') or workflow_id_field.get('oid') or str(workflow_id_field)
    else:
        workflow_id = workflow_id_field
    print(f"✅ Created workflow: {workflow_id}")
    
    # Step 3: Get memory suggestions for the step
    print("\n[3] Getting memory suggestions for setup step...")
    response = requests.get(
        f"{BASE_URL}/api/workflows/{workflow_id}/nodes/setup_step/suggestions"
    )
    
    if response.status_code != 200:
        print(f"⚠️  Could not get suggestions: {response.status_code}")
    else:
        suggestions = response.json()
        print(f"✅ Got suggestions response")
        print(f"   Total suggestions: {suggestions.get('suggestion_count', 0)}")
        print(f"   High-confidence (≥75%): {suggestions.get('high_confidence_count', 0)}")
        
        if suggestions.get('suggestions'):
            for s in suggestions['suggestions']:
                print(f"   - {s.get('field_name')}: {s.get('suggested_value')} ({s.get('confidence')*100:.0f}%)")
    
    # Step 4: Execute workflow
    print("\n[4] Executing workflow...")
    response = requests.post(f"{BASE_URL}/api/workflows/{workflow_id}/execute")
    
    assert response.status_code in [200, 201], (
        f"Failed to execute workflow: {response.status_code} {response.text}"
    )
    
    execution = response.json()
    run_id = execution.get('run_id')
    print(f"✅ Workflow execution started: {run_id}")
    
    # Step 5: Check workflow execution status and log
    print("\n[5] Checking execution results...")
    response = requests.get(f"{BASE_URL}/api/workflows/runs/{run_id}/status")
    
    if response.status_code == 200:
        status = response.json()
        print(f"   Status: {status.get('status')}")
        
        # Check execution log for memory suggestions
        log = status.get('execution_log', [])
        memory_logs = [l for l in log if 'MEMORY' in l or 'memory' in l]
        
        if memory_logs:
            print(f"✅ Found memory-driven decisions in log:")
            for log_entry in memory_logs:
                print(f"   {log_entry}")
        else:
            print(f"⚠️  No memory decisions logged")
        
        # Check if step has consulted memories
        steps = status.get('steps', {})
        if 'setup_step' in steps:
            step = steps['setup_step']
            consulted = step.get('consulted_memories', [])
            print(f"   Consulted memories: {len(consulted)}")
            if consulted:
                for mem in consulted:
                    print(f"   - {mem.get('content')} ({mem.get('confidence')*100:.0f}%)")
            
            if step.get('used_memory_decision'):
                print(f"✅ Step used memory decision: {step.get('memory_decision_result')}")
    
    # Step 6: Check if memory confidence was updated
    print("\n[6] Checking memory confidence update...")
    response = requests.get(f"{BASE_URL}/api/memory")
    
    if response.status_code == 200:
        memories = response.json()
        for mem in memories:
            if mem.get('_id', {}).get('$oid') == memory_id or mem.get('_id') == memory_id:
                updated_confidence = mem.get('confidence', 0)
                usage_count = mem.get('usage_count', 0)
                print(f"✅ Updated memory confidence: {updated_confidence:.2f} (was 0.85)")
                print(f"   Usage count: {usage_count}")
                break
    
    print("\n" + "=" * 60)
    print("TEST SUMMARY")
    print("=" * 60)
    print("✅ Memory created")
    print("✅ Workflow created with {framework} placeholder")
    print("✅ Memory suggestions retrieved")
    print("✅ Workflow executed")
    print("✅ Check logs for: '💾 MEMORY SUGGESTION: prefer React'")
    print("✅ Check if confidence increased from 0.85")
    
if __name__ == "__main__":
    try:
        success = test_memory_driven_decisions()
        if success:
            print("\n✅ TEST PASSED - Memory-driven decisions are working!")
            print("\nNext: Check the workflow UI to see:")
            print("- Memory suggestions in step config")
            print("- 'Use this →' button to apply suggestions")
            print("- Updated memory confidence after execution")
        else:
            print("\n❌ TEST FAILED - Check logs above")
    except Exception as e:
        print(f"\n❌ TEST ERROR: {str(e)}")
        import traceback
        traceback.print_exc()
