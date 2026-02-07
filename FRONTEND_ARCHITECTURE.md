# Frontend Architecture

## Overview
The frontend is a modular, vanilla JavaScript SPA-style UI with a unified state machine for command execution and a dedicated code editor view powered by Monaco Editor.

### Key Goals
- Real file editing (no simulation)
- Clear separation of command lifecycle and editor workflows
- Consistent dark theme UI across views
- Safe operations with diff preview and undo support

---

## High-Level Structure

```
frontend/
├── index.html
├── css/
│   ├── style.css
│   ├── editor.css
│   ├── workflow.css
│   └── ...
├── js/
│   ├── app.js
│   ├── editor.js
│   ├── phases.js
│   ├── commandSession.js
│   ├── api.js
│   ├── views.js
│   └── ...
└── data/
```

---

## Core Modules

### 1) app.js (Application Shell)
**Responsibilities:**
- Global state bootstrapping (`appState`)
- Project selection and top-level UI wiring
- View switching via `switchView()`
- Command console execution entrypoint

**Key APIs:**
- `switchView(viewId)` exposed on `window.switchView`
- `executeCommand()` entry point for command console

---

### 2) editor.js (Code Editor)
**Responsibilities:**
- Monaco Editor initialization and lifecycle
- File tree loading and filtering
- Open, save, undo operations
- AI edit and AI refactor flows
- Diff rendering (single + multi-file)

**Exports (window):**
- `window.openFileInEditor(filePath)`
- `window.openEditorFile(filePath)`
- `window.loadEditorFileTree()`

**Primary State:**
```js
EDITOR_STATE = {
  currentFile,
  originalContent,
  files,
  pendingDiff,
  pendingMultiDiff,
  monacoEditor,
  monacoDiffEditor
}
```

---

### 3) commandSession.js (Command Lifecycle)
**Responsibilities:**
- Command session lifecycle (plan → simulate → execute)
- Session tracking, history integration, and undo
- Execution routing to backend file/folder APIs

**Execution Flow:**
```
planCommand() → simulateCommand() → executeCommand() → performExecution()
```

**Execution Integration:**
- `/api/project/file/write` for file writes
- `/api/project/folder/create` for folder creation
- `/api/undo/last` for undo

---

### 4) phases.js (Plan/Simulate/Execute UI)
**Responsibilities:**
- Render phase-specific UI panels
- Visualize plan, simulation, and execution logs
- Provide "View in Editor" links in execution steps

**Key UI Hooks:**
- `renderPlanPhase(planData)`
- `renderSimulatePhase(simulationData)`
- `renderExecutePhase(executionLog)`

---

### 5) views.js (View Controllers)
**Responsibilities:**
- Command console rendering
- Live logs display
- Command history interactions

---

## Data Flow Diagrams

### Command Execution Pipeline
```
User Command
   ↓
API.extractIntent()
   ↓
commandSession.planCommand()
   ↓
commandSession.simulateCommand()
   ↓
phases.renderSimulatePhase()
   ↓
commandSession.executeCommand()
   ↓
commandSession.performExecution()
   ↓
Backend file/folder APIs
   ↓
phases.renderExecutePhase()
```

### Editor File Flow
```
File Tree Load
   ↓
GET /api/project/files
   ↓
Open File
   ↓
POST /api/project/file/read
   ↓
Monaco Editor
   ↓
Save File
   ↓
POST /api/project/file/write
   ↓
Undo
   ↓
POST /api/undo/last
```

---

## UI Components

### Editor View
- Sidebar file tree with search
- Monaco editor pane
- Diff modal for AI changes
- Multi-file diff modal for refactor

### Command Console View
- Input textarea
- Phase tabs (Plan, Simulate, Execute)
- Execution log with editor links

---

## Integration Points

### View in Editor Links
Execution steps in `phases.js` render a button that calls:
```
window.openFileInEditor(filePath)
```

This function:
- Switches to editor view
- Loads file tree (if needed)
- Opens the requested file

---

## Error Handling
- All fetch operations include error guards
- User feedback via `showNotification()` and `showStatus()`
- Graceful fallback if editor or view not ready

---

## Performance Optimizations
- File tree filtering (node_modules, .git, __pycache__)
- Depth-limited grouping for large projects
- Search filter for instant narrowing

---

## Styling
- Shared dark theme across views
- Editor CSS isolated in `editor.css`
- Monaco theme set to `vs-dark`

---

## Notes for Extension
- Add pagination to file tree for >1000 files
- Add spinner overlay for long-running AI tasks
- Introduce command result deep links for preview phase

---

## Files of Interest
- frontend/index.html
- frontend/js/editor.js
- frontend/js/commandSession.js
- frontend/js/phases.js
- frontend/js/app.js
- frontend/css/editor.css

---

**Status:** Phase 3-ready architecture
