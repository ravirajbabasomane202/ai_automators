#!/usr/bin/env python3
"""
TEST: AI Integration
Covers AI edit, detect-files, and refactor endpoints.
Skips if Ollama is unavailable.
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
        pytest.skip("No projects available for AI integration test")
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


def _ollama_available():
    response = requests.get(f"{BASE_URL}/api/health")
    if response.status_code != 200:
        return False
    health = response.json()
    status = (health.get("services") or {}).get("ollama")
    return status == "running"


def test_ai_endpoints():
    if not _ollama_available():
        pytest.skip("Ollama unavailable; skipping AI integration test")

    project_id = _get_first_project_id()
    _select_project(project_id)

    # Prepare a temp file
    file_path = f"_ai_test_{int(time.time())}.txt"
    content = "Line 1\nLine 2\n"
    response = requests.post(
        f"{BASE_URL}/api/project/file/write",
        json={"path": file_path, "content": content}
    )
    assert response.status_code == 200, f"Failed to create AI test file: {response.status_code}"

    # AI edit (single file)
    response = requests.post(
        f"{BASE_URL}/api/ai/edit",
        json={"path": file_path, "instruction": "Add a short comment on the first line"}
    )
    assert response.status_code == 200, f"AI edit failed: {response.status_code} {response.text}"
    edit_result = response.json()
    assert "new_content" in edit_result, "AI edit should return new_content"

    # AI detect files
    response = requests.post(
        f"{BASE_URL}/api/ai/detect-files",
        json={"instruction": "Update text files to include a header"}
    )
    assert response.status_code == 200, f"AI detect-files failed: {response.status_code}"
    detect_result = response.json()
    assert isinstance(detect_result.get("detected_files"), list), "detected_files should be a list"

    # AI refactor (multi-file) - use the temp file only
    response = requests.post(
        f"{BASE_URL}/api/ai/refactor",
        json={"instruction": "Add a header line at the top", "files": [file_path]}
    )
    assert response.status_code == 200, f"AI refactor failed: {response.status_code} {response.text}"
    refactor_result = response.json()
    assert "results" in refactor_result, "Refactor response should contain results"
