# COMPLETE API SPECIFICATION - All 9 Endpoints

## Overview
All endpoints deployed in `backend/app.py`. Requires project selection before any operation.

---

## 1️⃣ Project Selection Endpoint

### `POST /api/projects/select/<project_id>`

**Purpose**: Select project context for all subsequent operations

**URL Parameters**:
- `project_id` (string): MongoDB project ID

**Request Body**: None (empty JSON OK)

**Example Request**:
```bash
curl -X POST http://localhost:5000/api/projects/select/project_1770119167 \
  -H "Content-Type: application/json"
```

**Success Response** (200):
```json
{
  "status": "selected",
  "project_id": "project_1770119167",
  "project_name": "flask project",
  "project_path": "/path/to/projects/flask project"
}
```

**Error Response** (404):
```json
{
  "status": "error",
  "message": "Project not found"
}
```

**Notes**:
- Sets global `CURRENT_PROJECT_STATE['project_id']`
- All subsequent operations use this project
- Required before any file/AI operations

---

## 2️⃣ List Project Files Endpoint

### `GET /api/project/files`

**Purpose**: Get all files in currently selected project

**Query Parameters**: None

**Request Body**: None

**Example Request**:
```bash
curl -X GET http://localhost:5000/api/project/files \
  -H "Content-Type: application/json"
```

**Success Response** (200):
```json
{
  "files": [
    "app.py",
    "memory_system.py",
    "workflow_engine.py",
    "requirements.txt",
    "test_memory_decisions.py",
    "test_workflows.py",
    "frontend/index.html",
    "frontend/css/editor.css",
    "frontend/js/editor.js",
    ...
  ]
}
```

**Error Response** (400 - No project selected):
```json
{
  "status": "error",
  "message": "No project selected"
}
```

**Notes**:
- Frontend automatically filters results:
  - Excludes: node_modules/, .git/, __pycache__/, .venv/, venv/, dist/, build/
  - Limits directory depth to 3 levels
  - Backend returns ALL files; frontend handles filtering
- Returns recursive listing (all subdirectories)
- Sorting: alphabetical by directory then filename

---

## 3️⃣ Read File Endpoint

### `POST /api/project/file/read`

**Purpose**: Read file content from disk

**Request Body**:
```json
{
  "path": "backend/app.py"
}
```

**Example Request**:
```bash
curl -X POST http://localhost:5000/api/project/file/read \
  -H "Content-Type: application/json" \
  -d '{"path": "backend/app.py"}'
```

**Success Response** (200):
```json
{
  "content": "import flask\nimport pymongo\n...\n# 45K characters",
  "path": "backend/app.py",
  "size": 45234
}
```

**Error Response** (400 - Binary file):
```json
{
  "status": "error",
  "message": "Cannot read binary file"
}
```

**Error Response** (404 - File not found):
```json
{
  "status": "error",
  "message": "File not found"
}
```

**Error Response** (403 - Path traversal attempt):
```json
{
  "status": "error",
  "message": "Path traversal detected"
}
```

**Notes**:
- Validates path doesn't escape project root using `resolve_within_base()`
- Detects binary files via UnicodeDecodeError
- Returns full file content (no size limit enforced)
- Frontend shows: "Cannot edit binary" for binary files

---

## 4️⃣ Write File Endpoint

### `POST /api/project/file/write`

**Purpose**: Write file content to disk and log undo operation

**Request Body**:
```json
{
  "path": "test.py",
  "content": "def hello():\n    print('Hello')"
}
```

**Example Request**:
```bash
curl -X POST http://localhost:5000/api/project/file/write \
  -H "Content-Type: application/json" \
  -d '{
    "path": "test.py",
    "content": "def hello():\n    print(\"Hello\")"
  }'
```

**Success Response** (200):
```json
{
  "status": "updated",
  "path": "test.py",
  "size": 45,
  "old_size": 0
}
```

**Operations Logged in Undo Stack**:
```json
{
  "operation": "file_edit",
  "path": "test.py",
  "old_content": "",
  "new_content": "def hello():\n    print('Hello')",
  "timestamp": "2024-01-15T10:30:45.123Z"
}
```

**Error Response** (403 - Path traversal):
```json
{
  "status": "error",
  "message": "Path traversal detected"
}
```

**Notes**:
- Creates parent directories automatically
- Logs old_content (for undo support)
- Supports creating new files (old_size = 0)
- Supports updating existing files (old_size > 0)
- Timestamp added automatically

---

## 4️⃣a Create Folder Endpoint

### `POST /api/project/folder/create`

**Purpose**: Create a folder inside the current project

**Request Body**:
```json
{
  "path": "backend/utils"
}
```

**Example Request**:
```bash
curl -X POST http://localhost:5000/api/project/folder/create \
  -H "Content-Type: application/json" \
  -d '{"path": "backend/utils"}'
```

**Success Response** (200):
```json
{
  "status": "created",
  "path": "backend/utils",
  "already_exists": false
}
```

**Error Response** (400 - Path exists and is not folder):
```json
{
  "status": "error",
  "message": "Path exists and is not a folder"
}
```

**Notes**:
- Uses project context from `CURRENT_PROJECT_STATE`
- Validates path with `resolve_within_base()`
- Logs undo with `create_folder` operation

---

## 5️⃣ AI Edit File Endpoint

### `POST /api/ai/edit`

**Purpose**: AI-powered single file editing with instruction

**Request Body**:
```json
{
  "path": "backend/app.py",
  "instruction": "Add type hints to all functions"
}
```

**Example Request**:
```bash
curl -X POST http://localhost:5000/api/ai/edit \
  -H "Content-Type: application/json" \
  -d '{
    "path": "backend/app.py",
    "instruction": "Add comprehensive docstrings"
  }'
```

**Success Response** (200):
```json
{
  "status": "modified",
  "path": "backend/app.py",
  "original_content": "def get_user(id):\n    return users[id]",
  "new_content": "def get_user(id: int) -> dict:\n    \"\"\"Retrieve user by ID.\n    \n    Args:\n        id: User identifier\n    \n    Returns:\n        User data dictionary\n    \"\"\"\n    return users[id]",
  "instruction": "Add comprehensive docstrings",
  "file_type": "python"
}
```

**Error Response** (400 - File not found):
```json
{
  "status": "error",
  "message": "File not found at path"
}
```

**Error Response** (503 - Ollama timeout):
```json
{
  "status": "error",
  "message": "AI service timeout (30s)"
}
```

**Processing Details**:
- Calls Ollama API (localhost:11434/api/generate)
- Model: `mistral`
- Temperature: 0.5 (stability)
- Timeout: 30 seconds
- Does NOT save file automatically (user must approve via diff)

**Notes**:
- Returns original + modified content for diff display
- Frontend shows Monaco diff modal for review
- User clicks "Apply" to actually save
- No undo logged until user approves

---

## 6️⃣ AI Detect Files Endpoint

### `POST /api/ai/detect-files`

**Purpose**: AI analyzes project and suggests files to edit

**Request Body**:
```json
{
  "instruction": "Add error handling to all API endpoints"
}
```

**Example Request**:
```bash
curl -X POST http://localhost:5000/api/ai/detect-files \
  -H "Content-Type: application/json" \
  -d '{"instruction": "Add type hints to Python files"}'
```

**Success Response** (200):
```json
{
  "status": "analyzed",
  "detected_files": [
    "backend/app.py",
    "backend/memory_system.py",
    "backend/workflow_engine.py"
  ],
  "total_available": 45,
  "instruction": "Add type hints to Python files"
}
```

**Processing Details**:
- Calls Ollama to analyze project structure
- Lists available files in project
- Returns subset most relevant to instruction
- Model: `mistral`
- Temperature: 0.6 (creative/analytical)

**Notes**:
- Returns 3-5 files typically
- Frontend shows confirmation dialog with list
- User can approve or modify list before refactoring

---

## 7️⃣ AI Refactor Multiple Files Endpoint

### `POST /api/ai/refactor`

**Purpose**: Apply same refactoring instruction to multiple files

**Request Body**:
```json
{
  "instruction": "Add error handling",
  "files": [
    "backend/app.py",
    "backend/memory_system.py",
    "backend/workflow_engine.py"
  ]
}
```

**Example Request**:
```bash
curl -X POST http://localhost:5000/api/ai/refactor \
  -H "Content-Type: application/json" \
  -d '{
    "instruction": "Add type hints to all functions",
    "files": ["app.py", "utils.py", "models.py"]
  }'
```

**Success Response** (200):
```json
{
  "status": "refactored",
  "processed": 3,
  "results": {
    "backend/app.py": {
      "original_content": "def hello():\n    pass",
      "new_content": "def hello() -> None:\n    \"\"\"Print hello.\"\"\"\n    pass",
      "file_type": "python"
    },
    "backend/memory_system.py": {
      "original_content": "def store(data):\n    db.save(data)",
      "new_content": "def store(data: dict) -> bool:\n    \"\"\"Store data in database.\"\"\"\n    return db.save(data)",
      "file_type": "python"
    },
    "backend/workflow_engine.py": {
      "original_content": "def execute():\n    pass",
      "new_content": "def execute() -> dict:\n    \"\"\"Execute workflow.\"\"\"\n    pass",
      "file_type": "python"
    }
  }
}
```

**Error Response** (400 - Mixed file types warning):
```json
{
  "status": "refactored",
  "processed": 2,
  "warning": "Skipped 1 file (unsupported type)",
  "results": { ... }
}
```

**Processing Details**:
- Sequential processing (file by file)
- For each file:
  1. Read file content
  2. Call Ollama with instruction
  3. Store result in response
- Model: `mistral`
- Temperature: 0.5 (stability)
- Timeout: 30 seconds per file

**Notes**:
- Does NOT save files automatically
- Frontend shows multi-file diff modal
- User can review each file and apply all
- Undo logged only after user approves

---

## 8️⃣ Undo Last Operation Endpoint

### `POST /api/undo/last`

**Purpose**: Revert last file modification operation

**Request Body**: None (empty JSON OK)

**Example Request**:
```bash
curl -X POST http://localhost:5000/api/undo/last \
  -H "Content-Type: application/json"
```

**Success Response** (200):
```json
{
  "status": "undone",
  "result": {
    "operation": "file_edit",
    "path": "test.py",
    "timestamp": "2024-01-15T10:30:45.123Z"
  }
}
```

**Supported Operations**:
1. `file_edit` - Regular save operations
2. `modify_file_with_ai` - AI-edited single files
3. `create_file_with_ai` - AI-generated files

**Undo Process**:
1. Pop last operation from undo stack
2. Extract `old_content` from operation details
3. Write old_content back to file path
4. Mark operation as undone

**Error Response** (404 - Nothing to undo):
```json
{
  "status": "error",
  "message": "Nothing to undo"
}
```

**Notes**:
- Works for file_edit, modify_file_with_ai, create_file_with_ai
- Restores exact old_content (pre-operation state)
- One operation at a time (click multiple times for multiple undos)
- Undo itself is NOT logged (prevents infinite loops)

---

## 🔐 Security Mechanisms

### Path Safety (`resolve_within_base()`)
```python
# All file operations validate:
# ✅ /project/backend/app.py  (OK)
# ❌ /project/../../../etc/passwd (BLOCKED)
# ❌ /other/project/file.py (BLOCKED)

# Applied in endpoints: 2, 3, 4, 5, 7, 8
```

### Project Context Enforcement
```javascript
// Every operation checks: CURRENT_PROJECT_STATE['project_id']
// Without project selection: returns 400 error
// Prevents cross-project contamination
```

### Binary File Detection
```python
# Reads file content and catches UnicodeDecodeError
# Returns 400 "Cannot read binary file"
# Prevents editor crash on .png, .jpg, .exe, etc.
```

---

## 📊 Response Status Codes

| Code | Meaning | Common Triggers |
|------|---------|-----------------|
| 200 | Success | Operation completed |
| 400 | Bad Request | Missing field, binary file, no project |
| 403 | Forbidden | Path traversal detected |
| 404 | Not Found | File not found, project not found |
| 500 | Server Error | Ollama crash, disk error |
| 503 | Unavailable | Ollama timeout (30s) |

---

## 🔄 Typical Workflows

### Workflow 1: Edit Single File
```
1. POST /api/projects/select/<id>          → Set context
2. GET /api/project/files                  → List files
3. POST /api/project/file/read             → Open file
4. [User edits in Monaco]
5. POST /api/project/file/write            → Save
6. POST /api/undo/last (optional)          → Undo
```

### Workflow 2: AI Edit Single File
```
1. POST /api/projects/select/<id>          → Set context
2. GET /api/project/files                  → List files
3. POST /api/project/file/read             → Open file
4. POST /api/ai/edit                       → Get diff
5. [Frontend shows diff modal]
6. POST /api/project/file/write            → Apply (manual)
7. [Frontend logs undo for actual save]
```

### Workflow 3: Multi-File Refactoring
```
1. POST /api/projects/select/<id>          → Set context
2. POST /api/ai/detect-files               → Suggest files
3. [Frontend shows confirmation]
4. POST /api/ai/refactor                   → Get all diffs
5. [Frontend shows multi-diff modal]
6. POST /api/project/file/write (multiple) → Apply all
7. [Each write logged separately in undo]
```

### Workflow 4: Undo Any Operation
```
1. User clicks Undo button
2. POST /api/undo/last                     → Get last op
3. POST /api/project/file/read             → Verify file
4. [File content updated]
5. [Status shown to user]
```

---

## 🧪 Testing All Endpoints (Quick Script)

```bash
#!/bin/bash

# Select project
PROJECT_ID="project_1770119167"
curl -X POST http://localhost:5000/api/projects/select/$PROJECT_ID

# List files
curl -X GET http://localhost:5000/api/project/files

# Read file
curl -X POST http://localhost:5000/api/project/file/read \
  -H "Content-Type: application/json" \
  -d '{"path": "backend/app.py"}'

# Write file
curl -X POST http://localhost:5000/api/project/file/write \
  -H "Content-Type: application/json" \
  -d '{"path": "test.txt", "content": "hello"}'

# AI Edit
curl -X POST http://localhost:5000/api/ai/edit \
  -H "Content-Type: application/json" \
  -d '{"path": "backend/app.py", "instruction": "Add docstrings"}'

# Detect Files
curl -X POST http://localhost:5000/api/ai/detect-files \
  -H "Content-Type: application/json" \
  -d '{"instruction": "Add type hints"}'

# Refactor
curl -X POST http://localhost:5000/api/ai/refactor \
  -H "Content-Type: application/json" \
  -d '{"instruction": "Add error handling", "files": ["app.py"]}'

# Undo
curl -X POST http://localhost:5000/api/undo/last
```

---

**API Version**: 1.0
**Last Updated**: [Implementation Date]
**Status**: Production Ready
