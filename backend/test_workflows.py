"""
Workflow System Tests
Tests the complete workflow execution pipeline including graph traversal,
error handling, and persistence.
"""

import sys
import json
from datetime import datetime
from workflow_engine import (
    WorkflowGraph, WorkflowExecutor, ExecutionContext, ExecutionStatus, 
    NodeType, WorkflowPersistence
)

# Color codes for terminal output
GREEN = '\033[92m'
RED = '\033[91m'
YELLOW = '\033[93m'
BLUE = '\033[94m'
RESET = '\033[0m'
BOLD = '\033[1m'


class TestRunner:
    """Run workflow tests"""
    __test__ = False
    
    def __init__(self):
        self.passed = 0
        self.failed = 0
        self.tests = []
    
    def test(self, name, fn):
        """Register a test"""
        self.tests.append((name, fn))
    
    def run(self):
        """Run all tests"""
        print(f"\n{BOLD}{BLUE}=== Workflow System Tests ==={RESET}\n")
        
        for i, (name, fn) in enumerate(self.tests, 1):
            try:
                fn()
                self.passed += 1
                print(f"{GREEN}✓ Test {i}: {name}{RESET}")
            except Exception as e:
                self.failed += 1
                print(f"{RED}✗ Test {i}: {name}{RESET}")
                print(f"  {RED}Error: {str(e)}{RESET}")
        
        print(f"\n{BOLD}Results:{RESET}")
        print(f"  {GREEN}Passed: {self.passed}{RESET}")
        print(f"  {RED}Failed: {self.failed}{RESET}")
        print(f"  Total: {self.passed + self.failed}\n")
        
        return self.failed == 0


def test_graph_validation():
    """Test workflow graph validation"""
    # Valid simple workflow
    nodes = [
        {'id': 'start', 'name': 'Start', 'type': 'start', 'command': ''},
        {'id': 'action1', 'name': 'Action 1', 'type': 'action', 'command': 'echo hello'},
        {'id': 'end', 'name': 'End', 'type': 'end', 'command': ''}
    ]
    edges = [
        {'from': 'start', 'to': 'action1', 'condition': 'always'},
        {'from': 'action1', 'to': 'end', 'condition': 'always'}
    ]
    
    graph = WorkflowGraph(nodes, edges)
    assert graph.get_start_node() == 'start', "Should find start node"


def test_graph_with_branching():
    """Test workflow graph with success/failure branching"""
    nodes = [
        {'id': 'start', 'name': 'Start', 'type': 'start', 'command': ''},
        {'id': 'check', 'name': 'Check', 'type': 'action', 'command': 'exit 0'},
        {'id': 'success_path', 'name': 'Success Path', 'type': 'action', 'command': 'echo success'},
        {'id': 'failure_path', 'name': 'Failure Path', 'type': 'action', 'command': 'echo failed'},
        {'id': 'end', 'name': 'End', 'type': 'end', 'command': ''}
    ]
    edges = [
        {'from': 'start', 'to': 'check', 'condition': 'always'},
        {'from': 'check', 'to': 'success_path', 'condition': 'success'},
        {'from': 'check', 'to': 'failure_path', 'condition': 'failure'},
        {'from': 'success_path', 'to': 'end', 'condition': 'always'},
        {'from': 'failure_path', 'to': 'end', 'condition': 'always'}
    ]
    
    graph = WorkflowGraph(nodes, edges)
    
    # Test getting next nodes for success
    start_node = graph.nodes['start']
    next_nodes = graph.get_next_nodes('start', 'success')
    assert len(next_nodes) == 1, "Should have one next node from start"
    assert next_nodes[0][1]['id'] == 'check', "Next node should be check"


def test_graph_validation_fails_no_start():
    """Test that graph validation fails without start node"""
    nodes = [
        {'id': 'action1', 'name': 'Action 1', 'type': 'action', 'command': 'echo hello'},
        {'id': 'end', 'name': 'End', 'type': 'end', 'command': ''}
    ]
    edges = [
        {'from': 'action1', 'to': 'end', 'condition': 'always'}
    ]
    
    try:
        graph = WorkflowGraph(nodes, edges)
        assert False, "Should have raised ValueError for missing start node"
    except ValueError as e:
        assert 'start node' in str(e).lower(), "Error should mention start node"


def test_workflow_schema_validation():
    """Test workflow schema validation"""
    # Valid workflow
    workflow = {
        'name': 'Test Workflow',
        'nodes': [
            {'id': 'start', 'name': 'Start', 'type': 'start', 'command': ''},
            {'id': 'end', 'name': 'End', 'type': 'end', 'command': ''}
        ],
        'edges': [
            {'from': 'start', 'to': 'end', 'condition': 'always'}
        ]
    }
    
    is_valid, errors = WorkflowPersistence.validate_workflow_schema(workflow)
    assert is_valid, f"Valid workflow should pass validation: {errors}"


def test_workflow_schema_validation_fails():
    """Test workflow schema validation fails for invalid workflow"""
    # Invalid: no name
    workflow = {
        'nodes': [
            {'id': 'start', 'name': 'Start', 'type': 'start', 'command': ''}
        ],
        'edges': []
    }
    
    is_valid, errors = WorkflowPersistence.validate_workflow_schema(workflow)
    assert not is_valid, "Invalid workflow should fail validation"
    assert len(errors) > 0, "Should have error messages"


def test_workflow_migration_v1_to_v2():
    """Test migration from v1 (steps array) to v2 (nodes+edges)"""
    workflow_v1 = {
        'name': 'Legacy Workflow',
        'steps': [
            {'name': 'Step 1', 'command': 'echo one'},
            {'name': 'Step 2', 'command': 'echo two'}
        ]
    }
    
    migrated = WorkflowPersistence.migrate_workflow_v1_to_v2(workflow_v1)
    
    assert 'nodes' in migrated, "Migrated workflow should have nodes"
    assert 'edges' in migrated, "Migrated workflow should have edges"
    assert len(migrated['nodes']) >= 4, "Should have start, 2 steps, and end nodes"
    assert len(migrated['edges']) >= 3, "Should have edges connecting nodes"
    assert any(n['type'] == 'start' for n in migrated['nodes']), "Should have start node"
    assert any(n['type'] == 'end' for n in migrated['nodes']), "Should have end node"


def test_workflow_prepare_for_storage():
    """Test workflow preparation for storage"""
    workflow = {
        'name': 'Test Workflow',
        'nodes': [
            {'id': 'start', 'name': 'Start', 'type': 'start', 'command': ''},
            {'id': 'end', 'name': 'End', 'type': 'end', 'command': ''}
        ],
        'edges': [
            {'from': 'start', 'to': 'end', 'condition': 'always'}
        ]
    }
    
    prepared = WorkflowPersistence.prepare_for_storage(workflow)
    
    assert prepared['schema_version'] == WorkflowPersistence.WORKFLOW_SCHEMA_VERSION
    assert 'validated_at' in prepared
    assert isinstance(prepared['validated_at'], datetime)


def test_execution_context_creation():
    """Test execution context creation"""
    context = ExecutionContext(
        run_id='test-run-123',
        workflow_id='wf-456',
        started_at=datetime.now()
    )
    
    assert context.run_id == 'test-run-123'
    assert context.workflow_id == 'wf-456'
    assert context.status == ExecutionStatus.PENDING
    assert len(context.steps) == 0


def test_execution_context_to_dict():
    """Test execution context serialization"""
    context = ExecutionContext(
        run_id='test-run-123',
        workflow_id='wf-456',
        started_at=datetime.now(),
        status=ExecutionStatus.SUCCESS,
        error_count=2
    )
    
    data = context.to_dict()
    
    assert data['run_id'] == 'test-run-123'
    assert data['status'] == 'success'
    assert data['error_count'] == 2


def test_topological_sort():
    """Test topological sorting of workflow nodes"""
    nodes = [
        {'id': 'start', 'name': 'Start', 'type': 'start', 'command': ''},
        {'id': 'a', 'name': 'A', 'type': 'action', 'command': 'echo a'},
        {'id': 'b', 'name': 'B', 'type': 'action', 'command': 'echo b'},
        {'id': 'c', 'name': 'C', 'type': 'action', 'command': 'echo c'},
        {'id': 'end', 'name': 'End', 'type': 'end', 'command': ''}
    ]
    edges = [
        {'from': 'start', 'to': 'a', 'condition': 'always'},
        {'from': 'a', 'to': 'b', 'condition': 'always'},
        {'from': 'b', 'to': 'c', 'condition': 'always'},
        {'from': 'c', 'to': 'end', 'condition': 'always'}
    ]
    
    graph = WorkflowGraph(nodes, edges)
    topo_order = graph.get_topological_order()
    
    assert len(topo_order) == 5, "Should have all nodes in order"
    assert topo_order[0] == 'start', "Start should be first"
    assert topo_order[-1] == 'end', "End should be last"


def main():
    """Run all tests"""
    runner = TestRunner()
    
    # Register tests
    runner.test("Graph validation", test_graph_validation)
    runner.test("Graph with branching", test_graph_with_branching)
    runner.test("Graph validation fails without start", test_graph_validation_fails_no_start)
    runner.test("Workflow schema validation", test_workflow_schema_validation)
    runner.test("Workflow schema validation fails", test_workflow_schema_validation_fails)
    runner.test("Workflow migration v1 to v2", test_workflow_migration_v1_to_v2)
    runner.test("Workflow prepare for storage", test_workflow_prepare_for_storage)
    runner.test("Execution context creation", test_execution_context_creation)
    runner.test("Execution context serialization", test_execution_context_to_dict)
    runner.test("Topological sort", test_topological_sort)
    
    # Run all tests
    success = runner.run()
    sys.exit(0 if success else 1)


if __name__ == '__main__':
    main()
