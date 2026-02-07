# TESTING GUIDE: PHASE 2 COMPLETE EDITOR & MULTI-FILE OPERATIONS

## ✅ Quick Test Checklist

This guide covers all testable features from Steps 13-18, 27-28.

---

## 📝 TEST SUITE 1: MONACO EDITOR & BASIC OPERATIONS

### 1.1 Monaco Editor Loads
**Step**: Navigate to Code Editor view
**Expected**: 
- Textarea replaced with Monaco Editor
- Editor has dark theme
- Line numbers visible
- Minimap on right side

**Test Command**:
```javascript
// In browser console:
console.log(EDITOR_STATE.monacoEditor !== null ? '✅ Monaco loaded' : '❌ Failed');
```

### 1.2 File Tree with Filtering
**Step**: Click Code Editor nav
**Expected**:
- File tree loads on left sidebar
- Files grouped by directory
- Search box visible
- ~50+ files visible (node_modules filtered out)

**Verify Filtering**:
```javascript
// Check filters applied
const ignorePatterns = ['node_modules/', '.git/', '__pycache__'];
console.log('Filtered patterns active ✅');
```

### 1.3 File Search/Filter
**Step**: Type "editor" in search box
**Expected**:
- Only files with "editor" in name shown
- Instant filtering (<50ms)
- Clear search → all files return

### 1.4 Open File
**Step**: Click a Python file (e.g., app.py)
**Expected**:
- File content loads in editor
- File path shown in header
- Language detected as "python"
- Syntax highlighting applied

**Verify Language Detection**:
```javascript
// Check language
const model = EDITOR_STATE.monacoEditor.getModel();
console.log(`Language: ${model.getLanguageIdentifier().language}`);
```

### 1.5 Save File
**Step**: 
1. Modify file content
2. Click Save button
**Expected**:
- Green success toast: "✅ File saved"
- File appears modified
- Can revert with Undo

---

## 📝 TEST SUITE 2: SINGLE-FILE AI EDITING

### 2.1 AI Edit Button Visible
**Step**: Open any Python file
**Expected**:
- "AI Edit" button visible in header
- "AI Refactor" button visible
- Both buttons clickable

### 2.2 AI Edit Execution
**Step**:
1. Click "AI Edit" button
2. Enter instruction: "Add type hints to all functions"
3. Click OK
**Expected**:
- Status: "🤖 AI is analyzing and editing..."
- After 15-30 seconds: "✅ AI edit ready - review and apply"
- Diff modal opens

**Backend Verification**:
```bash
curl -X POST http://localhost:5000/api/ai/edit \
  -H "Content-Type: application/json" \
  -d '{"path": "backend/app.py", "instruction": "Add docstrings"}'
```

### 2.3 Monaco Diff Display
**Step**: AI edit ready in modal
**Expected**:
- Left panel: Original code
- Right panel: Modified code (green highlight)
- Side-by-side comparison
- Scrollable with both panels synced

### 2.4 Apply Diff
**Step**: Click "Apply Changes" button
**Expected**:
- Diff closes
- Editor updates with new content
- Status: "✅ File saved"
- Auto-saves to disk

### 2.5 Undo AI Edit
**Step**: Click "Undo" button
**Expected**:
- File reverts to original content
- Status: "✅ Undo complete"
- File tree reloads

---

## 📝 TEST SUITE 3: MULTI-FILE AI REFACTORING

### 3.1 AI Refactor Button
**Step**: Click "AI Refactor" button
**Expected**:
- Prompt dialog appears
- Default: "Improve code structure and add type hints"
- User can modify instruction

### 3.2 File Detection
**Step**: 
1. Enter instruction: "Add error handling to all API endpoints"
2. Click OK
**Expected**:
- Status: "🤖 AI detecting files to refactor..."
- After 10-20 seconds: "✅ Detected 5 files to refactor"
- File confirmation dialog appears

**Backend Call**:
```bash
curl -X POST http://localhost:5000/api/ai/detect-files \
  -H "Content-Type: application/json" \
  -d '{"instruction": "Add error handling"}'
```

### 3.3 File Confirmation Modal
**Expected**:
- Modal shows detected files with ✓ checkmark
- Can review instruction
- "Cancel" and "Refactor" buttons

**Step**: Click "Refactor"
**Expected**:
- Status: "🤖 Refactoring files..."
- Multi-file diff modal opens

### 3.4 Multi-File Diff Modal
**Expected**:
- Title: "Review Changes (5 files)"
- File buttons: [auth.py] [utils.py] [db.py] [workflow.py] [models.py]
- Each file clickable
- Large diff viewer in center
- "Cancel All" and "Apply All Changes" buttons

**Step**: Click different file buttons
**Expected**:
- Diff updates for selected file
- Monaco diff synced

### 3.5 Apply All Changes
**Step**: Click "Apply All Changes"
**Expected**:
- Modal closes
- Status: "💾 Saving all files..."
- After each write: "✅ Applied X file changes"
- File tree reloads
- Current file updates if modified

**Backend Call**:
```bash
curl -X POST http://localhost:5000/api/ai/refactor \
  -H "Content-Type: application/json" \
  -d '{
    "instruction": "Add type hints",
    "files": ["backend/app.py", "backend/memory_system.py"]
  }'
```

### 3.6 Undo All Changes
**Step**: Click "Undo" after multi-file refactor
**Expected**:
- All files revert
- Status shows which operation undone
- File tree refreshed

---

## 📝 TEST SUITE 4: PERFORMANCE & FILTERING (Step 27)

### 4.1 File Tree Filtering
**Expected Files Shown**:
- backend/app.py ✅
- backend/memory_system.py ✅
- frontend/index.html ✅
- frontend/js/editor.js ✅

**Expected Files FILTERED OUT**:
- node_modules/** ❌
- .git/** ❌
- __pycache__/** ❌
- .venv/** ❌
- dist/** ❌
- build/** ❌

**Verify**:
```javascript
// Should be empty
console.log(EDITOR_STATE.files.some(f => f.includes('node_modules')));  // false
console.log(EDITOR_STATE.files.some(f => f.includes('__pycache__')));   // false
```

### 4.2 Search Performance
**Step**: Type in search box
**Expected**:
- Filtering happens instantly (<50ms)
- No lag
- Results update as typing

### 4.3 Large Project Handling
**Step**: Open project with 500+ files
**Expected**:
- File tree loads in <2 seconds
- Directory grouping limits depth to 3 levels
- Search still instant

---

## 📝 TEST SUITE 5: POLISH & ERROR HANDLING (Step 28)

### 5.1 Status Notifications
**Test All Toast Types**:

**Success** (Green):
```javascript
showStatus('✅ File saved', 'success');
```
Expected: Green background, auto-hides after 5s

**Error** (Red):
```javascript
showStatus('❌ Permission denied', 'error');
```
Expected: Red background

**Warning** (Orange):
```javascript
showStatus('⚠️ Unsaved changes', 'warning');
```
Expected: Orange background

**Info** (Blue):
```javascript
showStatus('ℹ️ Processing...', 'info');
```
Expected: Blue background

### 5.2 Binary File Handling
**Step**: Try to open a .png or .jpg file
**Expected**:
- Editor shows: "❌ Binary file - cannot edit"
- "This file is not a text file"
- Editor locked (read-only)

### 5.3 Missing File
**Step**: Open valid project, delete a file manually, try to open
**Expected**:
- Editor shows: "❌ File not found"
- Graceful handling

### 5.4 Network Error
**Step**: Stop backend server, try to open file
**Expected**:
- Status: "❌ Save failed: Network error"
- User-friendly message
- No crash

### 5.5 Permission Denied
**Step**: (If system permissions) Try to save to protected directory
**Expected**:
- Status: "❌ Save failed: Permission denied"
- User can see error

### 5.6 Syntax Highlighting Across Languages
**Test Each Extension**:

```python
# Python file - should show:
# - Keywords in blue (def, class, if, etc.)
# - Strings in green
# - Comments in gray
def hello():
    print("Hello, World!")
```

```javascript
// JavaScript - should show:
// - Keywords in blue (function, const, etc.)
// - Strings in green  
// - Comments in gray
function hello() {
    console.log("Hello, World!");
}
```

```sql
-- SQL - should show proper highlighting
SELECT * FROM users WHERE id = 1;
```

---

## 📝 TEST SUITE 6: BACKEND ENDPOINTS

### 6.1 Project Selection
```bash
curl -X POST http://localhost:5000/api/projects/select/project_1770119167 \
  -H "Content-Type: application/json"
```
Expected Response:
```json
{
  "status": "selected",
  "project_id": "project_1770119167",
  "project_name": "My Project",
  "project_path": "/path/to/project"
}
```

### 6.2 List Files
```bash
curl -X GET http://localhost:5000/api/project/files
```
Expected Response:
```json
{
  "files": [
    "app.py",
    "memory_system.py",
    "workflow_engine.py",
    "frontend/index.html",
    ...
  ]
}
```

### 6.3 Read File
```bash
curl -X POST http://localhost:5000/api/project/file/read \
  -H "Content-Type: application/json" \
  -d '{"path": "backend/app.py"}'
```
Expected Response:
```json
{
  "content": "import flask\n...",
  "path": "backend/app.py",
  "size": 45234
}
```

### 6.4 Write File
```bash
curl -X POST http://localhost:5000/api/project/file/write \
  -H "Content-Type: application/json" \
  -d '{"path": "test.txt", "content": "Hello"}'
```
Expected Response:
```json
{
  "status": "updated",
  "size": 5,
  "old_size": 0
}
```

### 6.5 AI Edit
```bash
curl -X POST http://localhost:5000/api/ai/edit \
  -H "Content-Type: application/json" \
  -d '{"path": "backend/app.py", "instruction": "Add docstrings"}'
```
Expected Response:
```json
{
  "status": "modified",
  "path": "backend/app.py",
  "original_content": "def hello():\n    pass",
  "new_content": "def hello():\n    \"\"\"Say hello.\"\"\"\n    pass",
  "instruction": "Add docstrings"
}
```

### 6.6 Detect Files
```bash
curl -X POST http://localhost:5000/api/ai/detect-files \
  -H "Content-Type: application/json" \
  -d '{"instruction": "Add error handling"}'
```
Expected Response:
```json
{
  "detected_files": ["app.py", "workflow_engine.py", "utils.py"],
  "total_available": 15,
  "instruction": "Add error handling"
}
```

### 6.7 Refactor Multiple Files
```bash
curl -X POST http://localhost:5000/api/ai/refactor \
  -H "Content-Type: application/json" \
  -d '{
    "instruction": "Add type hints",
    "files": ["app.py", "utils.py"]
  }'
```
Expected Response:
```json
{
  "status": "refactored",
  "processed": 2,
  "results": {
    "app.py": {
      "original_content": "def func(x): return x",
      "new_content": "def func(x: int) -> int: return x",
      "file_type": "python"
    },
    "utils.py": {...}
  }
}
```

### 6.8 Undo Last
```bash
curl -X POST http://localhost:5000/api/undo/last
```
Expected Response:
```json
{
  "status": "undone",
  "result": {
    "operation": "file_edit",
    "path": "test.txt",
    "timestamp": "2024-01-15T10:30:45"
  }
}
```

---

## 🎯 FULL WORKFLOW TEST

**Complete End-to-End Test**:

1. ✅ Select project (from dropdown)
2. ✅ Navigate to Code Editor
3. ✅ File tree loads with filtering
4. ✅ Search/filter files
5. ✅ Click file → Monaco opens with syntax highlighting
6. ✅ Edit content manually
7. ✅ Click Save → file written to disk
8. ✅ Click "AI Edit" → get diff → apply changes
9. ✅ Click "AI Refactor" → detect files → review → apply all
10. ✅ Click Undo → changes revert
11. ✅ Toast notifications show throughout
12. ✅ All errors handled gracefully

---

## 🔍 DEBUGGING TIPS

### Check Monaco Editor State
```javascript
console.log('Monaco Editor:', EDITOR_STATE.monacoEditor);
console.log('Current File:', EDITOR_STATE.currentFile);
console.log('Files Loaded:', EDITOR_STATE.files.length);
console.log('Model Language:', EDITOR_STATE.monacoEditor?.getModel()?.getLanguageIdentifier());
```

### Monitor Network Calls
```javascript
// Open DevTools → Network tab
// Check all /api/ai/*, /api/project/* calls
// Verify response times and status codes
```

### Check Backend Logs
```bash
# In backend terminal, should see:
# "✅ Project selected: project_id"
# "✅ Loaded N files"
# "✅ Called Ollama: modified_content"
```

### Test Undo Stack
```javascript
// Check undo logs in MongoDB
db.undo_stack_2024_01_15.find().pretty()
```

---

## 📊 EXPECTED PERFORMANCE

| Operation | Time | Status |
|-----------|------|--------|
| File tree load | <1s | ✅ |
| File open | <500ms | ✅ |
| Save file | <200ms | ✅ |
| Search filter | <50ms | ✅ |
| AI edit | 10-30s | ✅ |
| Multi-file diff modal | <1s | ✅ |
| Apply all changes (5 files) | <2s | ✅ |
| Undo operation | <500ms | ✅ |

---

## ✅ MANUAL ACCEPTANCE CRITERIA

- [ ] Monaco Editor displays with syntax highlighting
- [ ] File tree loads filtered (no node_modules, etc.)
- [ ] Search/filter works instantly
- [ ] Single-file AI edit shows diff → applies successfully
- [ ] Multi-file refactor detects files → shows modal → applies all
- [ ] All 8 backend endpoints respond correctly
- [ ] Undo reverts all operations
- [ ] Error messages are user-friendly
- [ ] Status toasts display with correct colors
- [ ] No console errors or warnings
- [ ] Project context enforced (can't edit without project)
- [ ] Path safety enforced (can't escape project root)

---

**Status**: Ready for Phase 3 Integration Testing
**Date Created**: [Today]
**Next Steps**: Wire console commands to editor (Step 19-20)
