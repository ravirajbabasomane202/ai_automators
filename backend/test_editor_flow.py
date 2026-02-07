#!/usr/bin/env python3
"""
TEST: Editor API Flow
Covers file listing, read, write, folder creation, and undo.
"""

import time
import requests
import pytest

BASE_URL = "http://localhost:5000"


def _get_first_project_id():
    response = requests.get(f"{BASE_URL}/api/projects")
    assert response.status_code == 200, f"Failed to list projects: {response.status_code}"
    projects = response.json() or []
    if not projects:
        pytest.skip("No projects available for editor flow test")
    project_id = projects[0].get("_id")
    if isinstance(project_id, dict):
        project_id = project_id.get("$oid") or project_id.get("oid") or str(project_id)
    return project_id


def _select_project(project_id):
    response = requests.post(f"{BASE_URL}/api/projects/select/{project_id}")
    if response.status_code == 405:
        response = requests.get(f"{BASE_URL}/api/projects/select/{project_id}")
    if response.status_code == 404:
        pytest.skip("Project selection endpoint not available on running server")
    assert response.status_code == 200, f"Failed to select project: {response.status_code}"


def test_editor_api_flow():
    project_id = _get_first_project_id()
    _select_project(project_id)

    # List files
    response = requests.get(f"{BASE_URL}/api/project/files")
    assert response.status_code == 200, f"Failed to list files: {response.status_code}"
    files = response.json().get("files", [])
    assert isinstance(files, list), "Files response should be a list"

    # Create folder
    folder_name = f"_test_editor_flow_{int(time.time())}"
    response = requests.post(
        f"{BASE_URL}/api/project/folder/create",
        json={"path": folder_name}
    )
    assert response.status_code == 200, f"Failed to create folder: {response.status_code}"

    # Create file
    file_path = f"{folder_name}/test_file.txt"
    content = "Hello from editor flow test"
    response = requests.post(
        f"{BASE_URL}/api/project/file/write",
        json={"path": file_path, "content": content}
    )
    assert response.status_code == 200, f"Failed to write file: {response.status_code}"

    # Read file
    response = requests.post(
        f"{BASE_URL}/api/project/file/read",
        json={"path": file_path}
    )
    assert response.status_code == 200, f"Failed to read file: {response.status_code}"
    assert response.json().get("content") == content, "Read content mismatch"

    # Undo file write
    response = requests.post(f"{BASE_URL}/api/undo/last")
    assert response.status_code == 200, f"Failed to undo file write: {response.status_code}"

    # Undo folder create
    response = requests.post(f"{BASE_URL}/api/undo/last")
    assert response.status_code == 200, f"Failed to undo folder create: {response.status_code}"
