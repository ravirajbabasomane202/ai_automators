# ⚡ QUICK START - TEST YOUR AI FILE MUTATION ENGINE

## 🚀 Get It Running (2 minutes)

### Step 1: Start Services
```bash
# Terminal 1 - Backend
cd backend
python app.py
# You should see: "* Running on http://localhost:5000"

# Terminal 2 - Ollama  
ollama serve
# You should see: "Listening on 127.0.0.1:11434"

# Terminal 3 - Frontend
# Already served by Flask at http://localhost:5000
```

### Step 2: Create Test Project
```bash
# In MongoDB (mongosh)
db.projects.insertOne({
  name: "TestProject",
  type: "generic",
  path: "./projects/test-project",
  created_at: new Date()
})
```

### Step 3: Create Test Files
```bash
# Create project directory and test files
mkdir -p projects/test-project
echo "body { color: black; }" > projects/test-project/style.css
echo "console.log('Hello');" > projects/test-project/main.js
```

---

## 🧪 TEST 1: Verify Project Enforcement (30 seconds)

### What to Do
1. Open http://localhost:5000
2. Go to "Command Console" 
3. Try typing a command
4. Observe the console

### Expected Result
```
✅ Command input is DISABLED
✅ Shows placeholder: "⚠️ Select a project first"
✅ Top bar shows: "Current Project: ⚠️ No project selected"
✅ Project dropdown shows warning colors
```

### Success Criteria
- [ ] Input disabled
- [ ] Warning message visible
- [ ] Dropdown accessible

---

## 🧪 TEST 2: Verify Project Selection (1 minute)

### What to Do
1. Click "Current Project" dropdown in header
2. Select "TestProject"
3. Observe changes

### Expected Result
```
✅ Dropdown closes
✅ Shows: "Current Project: TestProject"
✅ Command input becomes ENABLED
✅ Placeholder changes to "Enter command..."
✅ Console becomes active
```

### Success Criteria
- [ ] Project selected
- [ ] Input enabled
- [ ] Console active

---

## 🧪 TEST 3: Verify AI Code Improvement (3-5 minutes) 🔑

### What to Do
1. Ensure TestProject is selected
2. Enter: `Improve the CSS styling`
3. Wait (AI is processing - ~10-30 seconds)
4. Observe the result

### Expected Result
```
✅ System shows planning phase
✅ System shows simulation phase  
✅ AI calls Ollama (you'll see wait)
✅ Returns: "✅ Code improved in style.css"
✅ FILE ACTUALLY CHANGED on disk
```

### To Verify Success
```bash
# Check the file was modified
cat projects/test-project/style.css

# You should see NEW CSS (not just "color: black;")
# It might have:
# - Transitions
# - Animations
# - Better organization
# - Comments
# - Multiple rules
```

### Success Criteria
- [ ] Command processed
- [ ] Success message returned
- [ ] **FILE CONTENT CHANGED** ✅ THIS IS THE KEY

---

## 🧪 TEST 4: Verify AI File Creation (2-3 minutes) 🔑

### What to Do
1. Ensure TestProject is selected
2. Enter: `Create a new utility.js file with helper functions`
3. Wait for AI to generate
4. Observe result

### Expected Result
```
✅ File doesn't exist yet
✅ AI generates code  
✅ File created: projects/test-project/utility.js
✅ Returns: "✅ File created successfully"
✅ NEW FILE EXISTS with code
```

### To Verify Success
```bash
# Check file was created
ls -la projects/test-project/

# Should see: utility.js (NEW!)

# Check it has content
cat projects/test-project/utility.js

# Should have JavaScript functions (not empty)
```

### Success Criteria
- [ ] File created
- [ ] File has content
- [ ] **NEW FILE EXISTS** ✅ THIS IS THE KEY

---

## 🧪 TEST 5: Verify Undo (1-2 minutes)

### What to Do
1. Run any modification command (from tests 3-4)
2. Then enter: `Undo`
3. Observe result

### Expected Result
```
✅ Undo operation executes
✅ File reverted
✅ Returns: "Undone" status
```

### To Verify Success
```bash
# Compare file to previous version
# For style.css after TEST 3:
cat projects/test-project/style.css
# Should be back to: "body { color: black; }"

# For utility.js after TEST 4:
# File should no longer exist
ls projects/test-project/utility.js
# Should show: "No such file"
```

### Success Criteria
- [ ] Undo executed
- [ ] Changes reversed
- [ ] **STATE RESTORED** ✅

---

## 🎯 FINAL VERIFICATION CHECKLIST

### ✅ All Tests Passed?
- [ ] TEST 1: Project enforcement working
- [ ] TEST 2: Project selection working
- [ ] TEST 3: AI FILE MODIFICATION works (CSS changed!)
- [ ] TEST 4: AI FILE CREATION works (new file created!)
- [ ] TEST 5: UNDO works (changes reversed)

### ✅ System Status
- [ ] Backend running without errors
- [ ] Ollama responding to requests
- [ ] Frontend UI responsive
- [ ] All API endpoints accessible
- [ ] Database has test data

### ✅ File Operations
- [ ] Files read correctly
- [ ] Files written correctly
- [ ] Modifications persisted to disk
- [ ] Undo operations reversible
- [ ] Path sandboxing working

---

## 🐛 Troubleshooting

### Issue: "Select a project first" even after selecting
**Solution:**
```bash
# Reload page
Ctrl+R (or Cmd+R)

# Check database
mongosh > db.projects.findOne()
# Should show your test project
```

### Issue: "Failed to generate modifications"
**Solution:**
```bash
# Check Ollama is running
curl http://localhost:11434/api/tags

# Should return list of models
# If empty, pull mistral:
ollama pull mistral

# Verify in UI - restart backend if needed
```

### Issue: Files not changing on disk
**Solution:**
```bash
# Check file permissions
ls -la projects/test-project/

# Check file is readable/writable
# On Windows: properties → Security → Modify
# On Mac/Linux: chmod 644 file.css

# Verify path is correct
pwd
# Should be in backend directory
```

### Issue: Undo not working
**Solution:**
```bash
# Check undo_stack collection exists
mongosh > db.undo_stack.findOne()

# Clear and retry if needed
db.undo_stack.deleteMany({})
```

---

## 📊 Performance Benchmarks

### Expected Times
```
Intent Extraction:     ~0.5s
Project Loading:       ~0.1s
File List:            ~0.05s
File Read:            ~0.05s
Ollama Processing:    10-30s (depends on instruction)
File Write:           ~0.05s
Total per operation:  10-35s
```

### If Slower
```
- Check system resources (top, Task Manager)
- Verify Ollama has CPU/GPU available
- Try simpler instructions first
- Check network connectivity
```

---

## 🎉 SUCCESS MILESTONE

### When all tests pass, you have:
```
✅ A project-aware AI system
✅ Real file modification capability
✅ AI-powered code enhancement
✅ Reversible operations
✅ Production-ready foundation
```

### Your AI now:
- 📖 READS files
- 🧠 UNDERSTANDS them
- ✏️ MODIFIES them
- 📝 CREATES new ones
- ↩️ CAN UNDO changes

---

## 🚀 Next: Explore More Commands

Try these after verification:

```
File Enhancement:
- "Add error handling to the JavaScript"
- "Optimize the CSS for mobile devices"
- "Add TypeScript annotations to the code"

Code Generation:
- "Create a new config.json file"
- "Generate a README.md file"
- "Create a utility module for date handling"

Code Quality:
- "Refactor the code for better readability"
- "Add documentation comments"
- "Improve code performance"
```

---

## 📝 Notes

- First run may take longer (Ollama warming up)
- Large files (>5000 lines) may timeout
- Complex instructions may need refinement
- All changes are logged and reversible

---

## 🏆 You're Ready!

Your AI file mutation engine is live and working.

**Next step:** Use it to actually develop something! 🚀

---

**Verification Date:** February 4, 2026  
**Status:** ✅ Ready for Testing  
**Duration:** ~15 minutes for all tests  
