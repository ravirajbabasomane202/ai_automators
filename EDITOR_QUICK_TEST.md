# 🧪 QUICK TEST GUIDE - Code Editor

## 🚀 30-Second Setup

```bash
# Terminal 1: Start backend
cd backend
python app.py

# Terminal 2: Start Ollama (if not running)
ollama serve

# Browser: Open http://localhost:5000
```

---

## ✅ Test Checklist

### Test 1: File Tree & Selection
```
1. Click "Code Editor" nav
2. Drop project selector
3. Select a project
4. File tree populates ✅
5. Files clickable ✅
```

### Test 2: File Reading & Editing
```
1. Click any file in tree
2. Content appears in editor ✅
3. File path shows at top ✅
4. Can edit text ✅
5. "Save" button appears ✅
```

### Test 3: Manual Save
```
1. Edit file content
2. Click "Save"
3. Green success message ✅
4. Check disk: file changed ✅
5. Edit content back
6. Save again
```

### Test 4: Undo Operation
```
1. Edit file
2. Save changes
3. Click "Undo" button
4. File reverts ✅
5. Check disk: reverted ✅
```

### Test 5: AI Edit (Main Feature!)
```
1. Open a Python or CSS file
2. Click "🤖 AI Edit" button
3. Enter prompt: "Add comments"
4. Modal shows diff:
   - Left side: original
   - Right side: improved ✅
5. Click "Apply Changes"
6. File updated with AI improvements ✅
7. Check disk: actual changes ✅
8. Click "Undo" to revert
9. Verify reverted ✅
```

### Test 6: Project Switching
```
1. Select different project
2. File tree updates ✅
3. Files from new project load ✅
4. Edit & save works ✅
```

### Test 7: Error Handling
```
1. Try selecting binary file → shows error ✅
2. Try opening non-existent file → error message ✅
3. Network error → graceful handling ✅
```

---

## 🎯 Expected Behaviors

### Success Cases
```
✅ File opens → content displays
✅ Edit text → unsaved indicator shows
✅ Click Save → file written to disk
✅ AI Edit → diff appears in modal
✅ Apply diff → file updated
✅ Undo → file reverts
```

### Error Cases
```
⚠️ No project selected → "Select project first"
⚠️ Binary file selected → "Cannot edit binary"
⚠️ File not found → "File not found" error
⚠️ Network error → "Error: [message]"
```

---

## 🔍 Verification

### Check Backend Endpoints

```bash
# Test project selection
curl -X POST http://localhost:5000/api/projects/select/[project_id]

# Test list files
curl http://localhost:5000/api/project/files

# Test read file
curl -X POST http://localhost:5000/api/project/file/read \
  -H "Content-Type: application/json" \
  -d '{"path": "app.py"}'

# Test write file
curl -X POST http://localhost:5000/api/project/file/write \
  -H "Content-Type: application/json" \
  -d '{"path": "test.txt", "content": "hello"}'

# Test undo
curl -X POST http://localhost:5000/api/undo/last
```

### Check File System

```bash
# After saving in editor
ls -la backend/projects/[project_id]/[file]

# Check file was modified
cat backend/projects/[project_id]/app.py
```

---

## 🆘 Troubleshooting

### "No project selected"
- ✅ Fix: Select project from top dropdown
- ✅ Verify: Project name appears next to "Current Project"

### "File tree empty"
- ✅ Fix: Click "🔄 Refresh" button
- ✅ Verify: Check project has files
- ✅ Check: Project path exists

### "AI Edit doesn't work"
- ✅ Fix: Check Ollama is running
- ✅ Run: `ollama serve` in another terminal
- ✅ Check: http://localhost:11434/api/tags works

### "Save fails"
- ✅ Fix: Check project path writable
- ✅ Run: `chmod -R 755 backend/projects/`
- ✅ Check: Disk space available

### "Undo doesn't work"
- ✅ Check: MongoDB running
- ✅ Run: `mongosh` to verify
- ✅ Check: undo_stack collection exists

---

## 📊 Performance Expectations

| Operation | Expected Time |
|-----------|---|
| Load file tree | <500ms |
| Read file | <200ms |
| Save file | <300ms |
| AI Edit | 3-10s (Ollama) |
| Undo | <200ms |

---

## 🎬 Demo Script (5 min)

```
1. [30s] Show file tree loading
   "See the files from the project loading in the sidebar"

2. [30s] Click file → view content
   "Click any Python or CSS file to see content"

3. [60s] AI Edit workflow
   "Click AI Edit, add instruction, review diff, apply"
   
4. [60s] Show it's real
   "Open terminal, check file was actually modified"
   
5. [30s] Show undo works
   "Click undo, file reverts to previous state"
   
6. [30s] Switch projects
   "Select different project, files update"
```

---

## 🎉 Success Criteria

✅ All 6 tests pass → Editor is working!
✅ Files are real (disk verified) → Not simulated!
✅ AI edits are real → Ollama actually improved code!
✅ Undo works → Can revert changes!
✅ All projects work → Multi-project support working!

🚀 **You have a REAL code editor with AI!**
