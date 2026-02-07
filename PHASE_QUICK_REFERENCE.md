# Quick Reference: Using the Plan → Simulate → Execute Flow

## For Users

### 1. Enter a Command
```
Create a Flask project with auth and database
```

### 2. Plan Phase (Auto-displayed)
- **See**: AI explanation, file list, notes
- **Do**: Review what will be created
- **Click**: "Next: Simulate" to continue

### 3. Simulate Phase (After clicking)
- **See**: Folder tree, file previews, actions list
- **Do**: Click files to preview content
- **Check**: Risk level (LOW/MEDIUM/HIGH)
- **Click**: "Execute" when ready

### 4. Confirmation Modal
- **Review**: File/folder counts
- **Note**: Undo availability
- **Click**: "Execute Now" to proceed

### 5. Execute Phase (Real-time)
- **Watch**: Step-by-step progress
- **See**: ✅ success, ❌ errors
- **Click**: "Open Project" when done

---

## For Developers

### Rendering Functions

```javascript
// Show plan phase
renderPlanPhase({
  summary: "Creating Flask app...",
  files: [
    { path: "app.py", content: "..." },
    { path: "requirements.txt", content: "..." }
  ],
  folders: ["templates", "static"],
  notes: ["Using Flask Blueprints"],
  confidence: 0.92
});

// Show simulate phase
renderSimulatePhase({
  tree: { "project/": { "app.py": "new" } },
  file_previews: { "app.py": "code..." },
  actions: ["Create file: app.py"],
  risk: "low"
});

// Show execute phase
renderExecutePhase({
  steps: [
    { status: "success", message: "Created file: app.py" }
  ],
  undo_available: true,
  completed: true
});
```

### State Management

```javascript
// Check current phase
console.log(window.commandState.phase); // 'plan', 'simulate', 'execute'

// Switch phases manually
switchPhase('simulate');

// Reset to idle
resetCommandState();

// Access data
window.commandState.planData.files
window.commandState.simulationData.tree
window.commandState.executionLog.steps
```

### Helper Functions

```javascript
// Generate simulation from plan
const simulation = generateSimulationFromPlan(planData);

// Get file icon
const icon = getFileIcon('app.py'); // 'fa-file-code'

// Escape HTML safely
const safe = escapeHtml('<script>alert("xss")</script>');

// Async delay
await sleep(500); // 500ms delay
```

---

## CSS Classes

### Phase Tabs
- `.phase-tab` - Tab button
- `.phase-tab.active` - Active tab (blue/purple/green border)
- `.phase-icon` - Emoji icon container
- `.phase-info` - Tab label container

### Phase Panels
- `.phase-panel` - Panel container (hidden by default)
- `.phase-panel.active` - Visible panel
- `.plan-layout` - Two-column grid for plan
- `.simulate-layout` - Three-column grid for simulate
- `.execute-layout` - Single column for execute

### Components
- `.file-item` - File list item (clickable)
- `.tree-node` - Tree item (folder/file)
- `.execute-step` - Execution log entry
- `.risk-indicator` - Risk badge (low/medium/high)
- `.confidence-badge` - AI confidence display

### Status Classes
- `.success` - Green (completed successfully)
- `.error` - Red (failed)
- `.pending` - Orange (in progress)

---

## Testing

### Open Test Page
```
Open: frontend/test_phases.html
```

### Test Each Phase
1. Click "Test Plan Phase" → See blue gradient summary + file list
2. Click "Test Simulate Phase" → See tree + preview + actions
3. Click "Test Execute Phase" → Watch animated progress
4. Click "Reset" → Back to idle

### Interactive Features
- Click files in plan → Preview modal opens
- Click files in simulate tree → Preview updates
- Click phase tabs → Switch between phases (if data exists)

---

## Common Patterns

### Creating a New Command Flow
```javascript
// 1. Parse command
const intent = await parseCommand(command);

// 2. Generate plan data
const planData = {
  summary: intent.description,
  files: generateFilesFromIntent(intent),
  folders: extractFoldersFromIntent(intent),
  notes: generateNotesFromIntent(intent),
  confidence: intent.confidence
};

// 3. Render plan
renderPlanPhase(planData);

// User clicks "Next: Simulate"
const simulation = generateSimulationFromPlan(planData);
renderSimulatePhase(simulation);

// User clicks "Execute"
await performActualExecution();
```

### Adding Custom File Types
```javascript
// In getFileIcon() function
function getFileIcon(filename) {
  const ext = filename.split('.').pop();
  const iconMap = {
    'js': 'fa-file-code',
    'py': 'fa-file-code',
    'custom': 'fa-file-custom' // Add yours here
  };
  return iconMap[ext] || 'fa-file';
}
```

### Risk Calculation
```javascript
function calculateRisk(actions) {
  if (actions.includes('delete') || actions.includes('overwrite')) {
    return 'high';
  } else if (actions.length > 20) {
    return 'medium';
  }
  return 'low';
}
```

---

## Keyboard Shortcuts (Future)

- `Ctrl+Enter` - Execute command
- `Ctrl+S` - Proceed to next phase
- `Ctrl+B` - Go back to previous phase
- `Esc` - Cancel/Reset

---

## Troubleshooting

### "Phase panel not showing"
- Check: `document.getElementById('planPanel')` exists
- Verify: `phases.css` is loaded
- Ensure: `switchPhase()` is called

### "Files not rendering"
- Check: `planData.files` is an array
- Verify: Each file has `path` property
- Ensure: `renderPlanPhase()` is called

### "Modal not opening on file click"
- Check: `previewPlanFile()` is defined globally
- Verify: `onclick` attribute has correct syntax
- Ensure: File path is properly escaped

### "Execution not progressing"
- Check: `renderExecutePhase()` is called multiple times
- Verify: `steps` array is growing
- Ensure: `completed: true` on final step

---

## Performance Tips

1. **Lazy Load**: Only generate simulation when user clicks "Next"
2. **Debounce**: Don't re-render on every keystroke
3. **Virtual Scrolling**: For large file lists (100+ files)
4. **Pagination**: Show 20 files at a time
5. **Web Workers**: Generate file content in background

---

## Accessibility

- All buttons have descriptive text
- Phase tabs are keyboard navigable
- Focus indicators on interactive elements
- ARIA labels for icons
- Color is not the only indicator (icons + text)

---

**Ready to build amazing command flows!** 🚀
