"""
Create sample workflows for testing the execution engine
"""

import json
from datetime import datetime

# Sample 1: Simple Sequential Workflow
SIMPLE_WORKFLOW = {
    'name': 'Simple Echo Workflow',
    'description': 'Demonstrates basic sequential execution',
    'nodes': [
        {
            'id': 'start',
            'name': 'Start',
            'type': 'start',
            'command': ''
        },
        {
            'id': 'echo1',
            'name': 'Echo Message 1',
            'type': 'action',
            'command': 'echo "Step 1: Processing..."'
        },
        {
            'id': 'echo2',
            'name': 'Echo Message 2',
            'type': 'action',
            'command': 'echo "Step 2: Complete"'
        },
        {
            'id': 'end',
            'name': 'End',
            'type': 'end',
            'command': ''
        }
    ],
    'edges': [
        {'from': 'start', 'to': 'echo1', 'condition': 'always'},
        {'from': 'echo1', 'to': 'echo2', 'condition': 'always'},
        {'from': 'echo2', 'to': 'end', 'condition': 'always'}
    ],
    'trigger': 'manual',
    'created_at': datetime.now(),
    'run_count': 0
}

# Sample 2: Branching Workflow (Success/Failure Path)
BRANCHING_WORKFLOW = {
    'name': 'Conditional Workflow',
    'description': 'Demonstrates success/failure branching',
    'nodes': [
        {
            'id': 'start',
            'name': 'Start',
            'type': 'start',
            'command': ''
        },
        {
            'id': 'check',
            'name': 'Check Status',
            'type': 'action',
            'command': 'exit 0'  # Success
        },
        {
            'id': 'success_action',
            'name': 'Success Handler',
            'type': 'action',
            'command': 'echo "Operation succeeded!"'
        },
        {
            'id': 'failure_action',
            'name': 'Failure Handler',
            'type': 'action',
            'command': 'echo "Operation failed!"'
        },
        {
            'id': 'end',
            'name': 'End',
            'type': 'end',
            'command': ''
        }
    ],
    'edges': [
        {'from': 'start', 'to': 'check', 'condition': 'always'},
        {'from': 'check', 'to': 'success_action', 'condition': 'success'},
        {'from': 'check', 'to': 'failure_action', 'condition': 'failure'},
        {'from': 'success_action', 'to': 'end', 'condition': 'always'},
        {'from': 'failure_action', 'to': 'end', 'condition': 'always'}
    ],
    'trigger': 'manual',
    'created_at': datetime.now(),
    'run_count': 0
}

# Sample 3: Parallel Paths Workflow
PARALLEL_WORKFLOW = {
    'name': 'Multi-Path Workflow',
    'description': 'Demonstrates multiple execution paths converging',
    'nodes': [
        {
            'id': 'start',
            'name': 'Start',
            'type': 'start',
            'command': ''
        },
        {
            'id': 'task_a',
            'name': 'Task A',
            'type': 'action',
            'command': 'echo "Executing Task A"'
        },
        {
            'id': 'task_b',
            'name': 'Task B',
            'type': 'action',
            'command': 'echo "Executing Task B"'
        },
        {
            'id': 'task_c',
            'name': 'Task C',
            'type': 'action',
            'command': 'echo "Executing Task C"'
        },
        {
            'id': 'merge',
            'name': 'Merge Results',
            'type': 'action',
            'command': 'echo "All tasks completed"'
        },
        {
            'id': 'end',
            'name': 'End',
            'type': 'end',
            'command': ''
        }
    ],
    'edges': [
        {'from': 'start', 'to': 'task_a', 'condition': 'always'},
        {'from': 'start', 'to': 'task_b', 'condition': 'always'},
        {'from': 'start', 'to': 'task_c', 'condition': 'always'},
        {'from': 'task_a', 'to': 'merge', 'condition': 'always'},
        {'from': 'task_b', 'to': 'merge', 'condition': 'always'},
        {'from': 'task_c', 'to': 'merge', 'condition': 'always'},
        {'from': 'merge', 'to': 'end', 'condition': 'always'}
    ],
    'trigger': 'manual',
    'created_at': datetime.now(),
    'run_count': 0
}

# Sample 4: Workflow with Retries
RETRY_WORKFLOW = {
    'name': 'Retry Logic Workflow',
    'description': 'Demonstrates retry handling for resilience',
    'nodes': [
        {
            'id': 'start',
            'name': 'Start',
            'type': 'start',
            'command': ''
        },
        {
            'id': 'unstable_task',
            'name': 'Unstable Task',
            'type': 'action',
            'command': 'exit 0',  # Will succeed
            'retry_count': 3,
            'retry_delay': 1
        },
        {
            'id': 'end',
            'name': 'End',
            'type': 'end',
            'command': ''
        }
    ],
    'edges': [
        {'from': 'start', 'to': 'unstable_task', 'condition': 'always'},
        {'from': 'unstable_task', 'to': 'end', 'condition': 'always'}
    ],
    'trigger': 'manual',
    'created_at': datetime.now(),
    'run_count': 0
}


def print_workflow(workflow, index):
    """Pretty print a workflow"""
    print(f"\n{'='*70}")
    print(f"Sample {index}: {workflow['name']}")
    print(f"{'='*70}")
    print(f"Description: {workflow['description']}")
    print(f"\nNodes ({len(workflow['nodes'])}): ")
    for node in workflow['nodes']:
        print(f"  - {node['id']:15} | {node['name']:20} | {node['type']}")
    
    print(f"\nEdges ({len(workflow['edges'])}):")
    for edge in workflow['edges']:
        print(f"  - {edge['from']:15} -> {edge['to']:15} | Condition: {edge.get('condition', 'always')}")
    
    print(f"\nJSON (for API):")
    print(json.dumps(workflow, default=str, indent=2))


if __name__ == '__main__':
    print("\n" + "="*70)
    print("SAMPLE WORKFLOWS FOR TESTING")
    print("="*70)
    
    print_workflow(SIMPLE_WORKFLOW, 1)
    print_workflow(BRANCHING_WORKFLOW, 2)
    print_workflow(PARALLEL_WORKFLOW, 3)
    print_workflow(RETRY_WORKFLOW, 4)
    
    print("\n" + "="*70)
    print("To test these workflows:")
    print("1. POST to /api/workflows with the JSON above")
    print("2. POST to /api/workflows/<id>/execute to run")
    print("3. GET /api/workflows/run/<run_id>/status to check progress")
    print("="*70 + "\n")
