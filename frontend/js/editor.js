/**
 * CODE EDITOR MODULE
 * Real file editing with AI assistance, Monaco Editor, and Multi-file Operations
 * Steps 9-28: Complete implementation with all features
 */

// ============================================================================
// GLOBAL STATE
// ============================================================================

let EDITOR_STATE = {
    currentFile: null,
    originalContent: '',
    currentProject: null,
    files: [],
    pendingDiff: null,
    pendingMultiDiff: null,
    isSaving: false,
    monacoDiffEditor: null,
    monacoEditor: null,
    reviewPanelOpen: false,
    reviewMode: null,
    reviewApplyHandler: null
};

function getEditorProjectId() {
    if (window.projectDropdown?.currentProject) {
        return window.projectDropdown.currentProject;
    }

    try {
        const savedState = localStorage.getItem('valAppState');
        if (savedState) {
            const parsed = JSON.parse(savedState);
            if (parsed?.currentProject && parsed.currentProject !== 'dashboard-app') {
                return parsed.currentProject;
            }
        }
    } catch (err) {
        console.warn('Failed to read valAppState:', err);
    }

    return localStorage.getItem('currentProjectId');
}

async function ensureProjectContext() {
    const projectId = getEditorProjectId();
    if (!projectId) {
        return false;
    }

    if (EDITOR_STATE.currentProject === projectId) {
        return true;
    }

    try {
        const response = await fetch(`/api/projects/select/${projectId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });

        if (!response.ok) {
            console.warn('Editor project context sync failed:', response.status);
            return false;
        }

        EDITOR_STATE.currentProject = projectId;
        return true;
    } catch (error) {
        console.warn('Editor project context sync error:', error);
        return false;
    }
}

// ============================================================================
// INITIALIZATION - MONACO EDITOR SETUP (Step 13)
// ============================================================================

function initializeEditor() {
    // Load Monaco Editor from CDN
    require.config({ paths: { vs: 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.45.0/min/vs' } });
    
    // Initialize Monaco when ready
    require(['vs/editor/editor.main'], () => {
        // Create main editor
        EDITOR_STATE.monacoEditor = monaco.editor.create(document.getElementById('fileEditor'), {
            value: 'Select a file to edit...',
            language: 'plaintext',
            theme: 'vs-dark',
            automaticLayout: true,
            minimap: { enabled: true },
            fontSize: 13,
            fontFamily: '"Monaco", "Menlo", "Ubuntu Mono", monospace',
            wordWrap: 'on',
            scrollBeyondLastLine: false,
            renderLineHighlight: 'all',
            cursorStyle: 'line',
            formatOnPaste: true,
            formatOnType: true
        });
        
        console.log('✅ Monaco Editor initialized');
        
        // Set up event listeners
        document.getElementById('refreshFilesBtn').addEventListener('click', loadFileTree);
        document.getElementById('saveFileBtn').addEventListener('click', saveFile);
        document.getElementById('undoFileBtn').addEventListener('click', undoLastChange);
        document.getElementById('aiEditBtn').addEventListener('click', showAIEditPrompt);
        document.getElementById('aiRefactorBtn')?.addEventListener('click', showAIRefactorPrompt);

        const editorContainer = document.querySelector('.editor-container');
        const reviewPanel = document.getElementById('reviewPanel');
        const reviewCloseBtn = document.getElementById('reviewCloseBtn');
        const reviewCancelBtn = document.getElementById('reviewCancelBtn');
        const applyDiffBtn = document.getElementById('applyDiffBtn');
        const reviewResizer = document.getElementById('reviewResizer');

        reviewCloseBtn?.addEventListener('click', closeReviewPanel);
        reviewCancelBtn?.addEventListener('click', closeReviewPanel);
        applyDiffBtn?.addEventListener('click', () => {
            console.log('🔘 Apply button clicked', {
                hasReviewApplyHandler: typeof EDITOR_STATE.reviewApplyHandler === 'function',
                hasPendingDiff: !!EDITOR_STATE.pendingDiff,
                pendingDiffPath: EDITOR_STATE.pendingDiff?.path,
                reviewMode: EDITOR_STATE.reviewMode
            });
            
            if (typeof EDITOR_STATE.reviewApplyHandler === 'function') {
                console.log('✅ Calling reviewApplyHandler');
                EDITOR_STATE.reviewApplyHandler();
            } else {
                console.warn('❌ No reviewApplyHandler function available');
            }
        });

        editorContainer?.addEventListener('click', (event) => {
            if (!EDITOR_STATE.reviewPanelOpen || !reviewPanel) return;
            if (!reviewPanel.contains(event.target)) {
                closeReviewPanel();
            }
        }, true);

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                closeReviewPanel();
            }
        });

        let isResizing = false;
        reviewResizer?.addEventListener('mousedown', (event) => {
            isResizing = true;
            document.body.classList.add('resizing');
            event.preventDefault();
        });

        document.addEventListener('mousemove', (event) => {
            if (!isResizing || !editorContainer) return;
            const rect = editorContainer.getBoundingClientRect();
            const rawWidth = rect.right - event.clientX;
            const maxWidth = Math.min(720, rect.width * 0.75);
            const clamped = Math.max(320, Math.min(maxWidth, rawWidth));
            editorContainer.style.setProperty('--review-panel-width', `${clamped}px`);
        });

        document.addEventListener('mouseup', () => {
            if (isResizing) {
                isResizing = false;
                document.body.classList.remove('resizing');
            }
        });
        
        // Load file tree when editor view is accessed
        const editorNav = document.querySelector('[data-view="editor"]');
        if (editorNav) {
            editorNav.addEventListener('click', (e) => {
                e.preventDefault();
                setTimeout(loadFileTree, 100);
            });
        }
        
        console.log('✅ Editor fully initialized');

        setEditorEmptyState();
    });
}

function setEditorEmptyState(message = 'Select a file from the tree to edit...') {
    EDITOR_STATE.currentFile = null;
    EDITOR_STATE.originalContent = '';
    const info = document.getElementById('openFileInfo');
    if (info) info.textContent = 'No file opened';

    if (EDITOR_STATE.monacoEditor) {
        EDITOR_STATE.monacoEditor.setValue(message);
        EDITOR_STATE.monacoEditor.updateOptions({ readOnly: true });
    }

    updateEditorActionState(false);
    closeDiffModal();
}

function updateEditorActionState(enabled) {
    const aiEditBtn = document.getElementById('aiEditBtn');
    const aiRefactorBtn = document.getElementById('aiRefactorBtn');
    const saveBtn = document.getElementById('saveFileBtn');
    const undoBtn = document.getElementById('undoFileBtn');

    [aiEditBtn, saveBtn, undoBtn].forEach(btn => {
        if (!btn) return;
        btn.disabled = !enabled;
        btn.title = enabled ? btn.title : 'Open a file first';
    });

    if (aiRefactorBtn) {
        aiRefactorBtn.disabled = false;
    }
}

// ============================================================================
// FILE TREE WITH OPTIMIZATION (Steps 9 & 27: Performance)
// ============================================================================

async function loadFileTree() {
    const fileTree = document.getElementById('fileTree');
    fileTree.innerHTML = '<p class="muted"><i class="fas fa-spinner"></i> Loading files...</p>';
    
    try {
        const hasProject = await ensureProjectContext();
        if (!hasProject) {
            fileTree.innerHTML = '<p class="muted">⚠️ Please select a project first</p>';
            setEditorEmptyState('Select a project to view files');
            return;
        }
        
        // Fetch files from backend
        const response = await fetch('/api/project/files', {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' }
        });
        
        if (!response.ok) {
            if (response.status === 400) {
                fileTree.innerHTML = '<p class="muted">⚠️ No project selected. Please select one.</p>';
            } else {
                throw new Error(`HTTP ${response.status}`);
            }
            return;
        }
        
        const data = await response.json();
        let files = data.files || [];
        
        // Step 27: Filter out node_modules, .git, __pycache__, etc.
        const ignorePatterns = ['node_modules/', '.git/', '__pycache__/', '.venv/', 'venv/', '.egg-info/', 'dist/', 'build/'];
        files = files.filter(f => !ignorePatterns.some(pattern => f.includes(pattern)));
        
        EDITOR_STATE.files = files;
        
        // Step 27: Add search/filter box
        if (EDITOR_STATE.files.length === 0) {
            fileTree.innerHTML = '<p class="muted">📁 No files found</p>';
            setEditorEmptyState('No files available in this project');
            return;
        }
        
        fileTree.innerHTML = '';
        
        // Add search box
        const searchDiv = document.createElement('div');
        searchDiv.style.cssText = 'margin-bottom: 8px;';
        searchDiv.innerHTML = `<input type="text" id="fileSearch" placeholder="Search files..." 
            style="width: 100%; padding: 6px; background: #1e293b; color: #e5e7eb; border: 1px solid #334155; 
            border-radius: 4px; font-size: 12px;" />`;
        fileTree.appendChild(searchDiv);
        
        // Group files by directory (Step 27: limit depth)
        const grouped = groupFilesByDirectory(EDITOR_STATE.files, 3);
        renderFileTree(fileTree, grouped);
        
        // Add search functionality (Step 28: Polish)
        const searchInput = document.getElementById('fileSearch');
        searchInput.addEventListener('input', (e) => {
            const query = e.target.value.toLowerCase();
            const items = document.querySelectorAll('.file-item');
            items.forEach(item => {
                const matches = item.title.toLowerCase().includes(query);
                item.style.display = matches ? 'block' : 'none';
            });
        });
        
        console.log(`✅ Loaded ${EDITOR_STATE.files.length} files (filtered)`);
    } catch (error) {
        console.error('Error loading file tree:', error);
        fileTree.innerHTML = `<p class="muted error">❌ Error: ${error.message}</p>`;
        setEditorEmptyState('Failed to load files');
    }
}

function groupFilesByDirectory(files, maxDepth = 3) {
    const grouped = {};
    
    files.forEach(file => {
        const parts = file.split('/');
        // Step 27: Limit directory depth
        const dir = parts.length > maxDepth ? parts.slice(0, maxDepth).join('/') : (parts.length > 1 ? parts[0] : 'root');
        
        if (!grouped[dir]) {
            grouped[dir] = [];
        }
        grouped[dir].push(file);
    });
    
    return grouped;
}

function renderFileTree(container, grouped) {
    const dirs = Object.keys(grouped).sort();
    
    dirs.forEach(dir => {
        // Directory section
        if (dir !== 'root') {
            const dirDiv = document.createElement('div');
            dirDiv.className = 'file-tree-dir';
            dirDiv.innerHTML = `<strong style="color: #cbd5e1; font-size: 11px;">📂 ${dir}</strong>`;
            container.appendChild(dirDiv);
        }
        
        // Files in directory
        grouped[dir].sort().forEach(file => {
            const fileItem = document.createElement('div');
            fileItem.className = 'file-item';
            
            const ext = getFileExtension(file);
            const icon = getFileIcon(ext);
            const displayName = file.includes('/') ? file.split('/').pop() : file;
            
            fileItem.innerHTML = `<span class="file-item-icon">${icon}</span>${displayName}`;
            fileItem.title = file;
            
            fileItem.addEventListener('click', () => openFile(file));
            
            if (EDITOR_STATE.currentFile === file) {
                fileItem.classList.add('active');
            }
            
            container.appendChild(fileItem);
        });
    });
}

function getFileIcon(ext) {
    const icons = {
        'py': '🐍', 'js': '⚙️', 'jsx': '⚛️', 'ts': '📘',
        'tsx': '⚛️', 'html': '🌐', 'css': '🎨', 'scss': '🎨',
        'json': '📋', 'md': '📄', 'txt': '📄', 'yml': '⚙️',
        'yaml': '⚙️', 'sql': '🗄️', 'sh': '💻'
    };
    return icons[ext] || '📄';
}

function getFileExtension(filename) {
    const match = filename.match(/\.(\w+)$/);
    return match ? match[1].toLowerCase() : '';
}

// ============================================================================
// FILE EDITING (Steps 10-12)
// ============================================================================

async function openFile(filePath) {
    const fileTree = document.getElementById('fileTree');
    const editor = EDITOR_STATE.monacoEditor;
    
    try {
        const hasProject = await ensureProjectContext();
        if (!hasProject) {
            editor.setValue('⚠️ Select a project first to open files.');
            editor.updateOptions({ readOnly: true });
            return;
        }

        // Show loading state
        editor.setValue('⏳ Loading...');
        editor.updateOptions({ readOnly: true });
        
        // Fetch file content
        const response = await fetch('/api/project/file/read', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: filePath })
        });
        
        if (!response.ok) {
            if (response.status === 400) {
                editor.setValue('❌ Binary file - cannot edit\n\nThis file is not a text file.');
            } else if (response.status === 404) {
                editor.setValue('❌ File not found');
            } else {
                throw new Error(`HTTP ${response.status}`);
            }
            editor.updateOptions({ readOnly: true });
            return;
        }
        
        const data = await response.json();
        
        // Update state
        EDITOR_STATE.currentFile = filePath;
        EDITOR_STATE.originalContent = data.content;
        
        // Detect language for syntax highlighting
        const language = getLanguageFromExt(getFileExtension(filePath));
        
        // Update editor
        editor.setValue(data.content);
        monaco.editor.setTheme('vs-dark');
        editor.getModel().setLanguage(language);
        editor.updateOptions({ readOnly: false });
        updateEditorActionState(true);
        
        document.getElementById('openFileInfo').textContent = `📄 ${filePath}`;
        
        // Highlight active file in tree
        document.querySelectorAll('.file-item').forEach(item => {
            item.classList.remove('active');
            if (item.title === filePath) {
                item.classList.add('active');
            }
        });
        
        console.log(`✅ Opened file: ${filePath} (${data.size} bytes)`);
    } catch (error) {
        console.error('Error opening file:', error);
        editor.setValue(`❌ Error loading file:\n${error.message}`);
        editor.updateOptions({ readOnly: true });
        updateEditorActionState(false);
    }
}

function getLanguageFromExt(ext) {
    const langMap = {
        'py': 'python', 'js': 'javascript', 'jsx': 'javascript', 'ts': 'typescript',
        'tsx': 'typescript', 'html': 'html', 'css': 'css', 'scss': 'scss',
        'json': 'json', 'md': 'markdown', 'sql': 'sql', 'sh': 'shell',
        'yml': 'yaml', 'yaml': 'yaml', 'xml': 'xml', 'php': 'php'
    };
    return langMap[ext] || 'plaintext';
}

// ============================================================================
// SAVE & UNDO (Step 11 & 28: Polish)
// ============================================================================

async function saveFile(forceSave = false) {
    console.log('💾 saveFile called', {
        forceSave,
        currentFile: EDITOR_STATE.currentFile,
        isSaving: EDITOR_STATE.isSaving
    });
    
    if (!EDITOR_STATE.currentFile) {
        console.warn('❌ No file selected');
        showStatus('⚠️ No file selected', 'warning');
        return;
    }
    
    const editor = EDITOR_STATE.monacoEditor;
    const newContent = editor.getValue();
    
    console.log('📊 Save check', {
        forceSave,
        newContentLength: newContent?.length,
        originalContentLength: EDITOR_STATE.originalContent?.length,
        areEqual: newContent === EDITOR_STATE.originalContent
    });
    
    if (!forceSave && newContent === EDITOR_STATE.originalContent) {
        showStatus('ℹ️ No changes to save', 'info');
        return;
    }
    
    EDITOR_STATE.isSaving = true;
    showStatus('💾 Saving file...', 'info');
    
    try {
        console.log('🔄 Ensuring project context...');
        const hasProject = await ensureProjectContext();
        if (!hasProject) {
            console.warn('❌ No project context');
            showStatus('⚠️ Select a project before saving', 'warning');
            EDITOR_STATE.isSaving = false;
            return;
        }
        
        console.log('📤 Sending save request to backend...', {
            path: EDITOR_STATE.currentFile,
            contentLength: newContent?.length
        });

        const response = await fetch('/api/project/file/write', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                path: EDITOR_STATE.currentFile,
                content: newContent
            })
        });
        
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        
        const data = await response.json();
        
        console.log('✅ File saved successfully', data);
        
        // Update state
        EDITOR_STATE.originalContent = newContent;
        document.getElementById('openFileInfo').textContent = `📄 ${EDITOR_STATE.currentFile}`;
        
        showStatus(`✅ File saved (${data.size} bytes)`, 'success');
        console.log(`✅ Saved: ${EDITOR_STATE.currentFile}`);
    } catch (error) {
        console.error('❌ Error saving file:', error);
        showStatus(`❌ Save failed: ${error.message}`, 'error');
    } finally {
        EDITOR_STATE.isSaving = false;
        console.log('💾 saveFile completed');
    }
}

async function undoLastChange() {
    showStatus('⏮️ Undoing last change...', 'info');
    
    try {
        const response = await fetch('/api/undo/last', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        
        if (!response.ok) {
            if (response.status === 404) {
                showStatus('ℹ️ Nothing to undo', 'info');
            } else {
                throw new Error(`HTTP ${response.status}`);
            }
            return;
        }
        
        const data = await response.json();
        
        showStatus('✅ Undo complete', 'success');
        
        // Reload current file
        if (EDITOR_STATE.currentFile) {
            await openFile(EDITOR_STATE.currentFile);
        }
        
        // Reload file tree
        await loadFileTree();
        
        console.log(`✅ Undone: ${data.result?.path || 'operation'}`);
    } catch (error) {
        console.error('Error undoing:', error);
        showStatus(`❌ Undo failed: ${error.message}`, 'error');
    }
}

// ============================================================================
// AI EDITING (Step 15 + 14)
// ============================================================================

function showAIEditPrompt() {
    if (!EDITOR_STATE.currentFile) {
        showStatus('⚠️ No file selected', 'warning');
        return;
    }
    
    const instruction = prompt('What should AI do with this file?', 'Add comments and improve structure');
    
    if (!instruction) {
        return;
    }
    
    performAIEdit(instruction);
}

async function performAIEdit(instruction) {
    if (!EDITOR_STATE.currentFile) return;
    
    showStatus('🤖 AI is analyzing and editing...', 'info');
    
    try {
        const savedState = localStorage.getItem('valAppState');
        const parsedState = savedState ? JSON.parse(savedState) : {};
        const projectId = window.projectDropdown?.currentProject || parsedState?.currentProject || localStorage.getItem('currentProjectId');

        if (!projectId) {
            showStatus('⚠️ Please select a project first', 'warning');
            return;
        }

        const response = await fetch('/api/ai/edit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                project_id: projectId,
                path: EDITOR_STATE.currentFile,
                file_path: EDITOR_STATE.currentFile,
                instruction: instruction
            })
        });
        
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        
        const data = await response.json();
        
        // Store diff for later apply
        EDITOR_STATE.pendingDiff = {
            path: data.path,
            original: data.original_content,
            modified: data.new_content,
            instruction: data.instruction
        };
        
        // Show diff modal with Monaco diff editor
        showDiffModal(data.original_content, data.new_content);
        showStatus('✅ AI edit ready - review and apply', 'success');
        
    } catch (error) {
        console.error('Error in AI edit:', error);
        showStatus(`❌ AI edit failed: ${error.message}`, 'error');
    }
}

function showDiffModal(original, modified) {
    if (!EDITOR_STATE.currentFile && EDITOR_STATE.pendingDiff?.path) {
        console.warn('⚠️ showDiffModal: currentFile missing, using pendingDiff path');
        EDITOR_STATE.currentFile = EDITOR_STATE.pendingDiff.path;
    }
    if (!EDITOR_STATE.currentFile) {
        console.warn('❌ showDiffModal: no current file available');
        showStatus('⚠️ Open a file first', 'warning');
        return;
    }
    
    // Store pendingDiff HERE in showDiffModal to ensure it's available for applyDiff
    EDITOR_STATE.pendingDiff = {
        path: EDITOR_STATE.currentFile,
        original: original,
        modified: modified,
        instruction: EDITOR_STATE.pendingDiff?.instruction || 'AI edit'
    };
    
    const container = document.getElementById('diffContainer');
    const title = document.getElementById('reviewPanelTitle');
    const subtitle = document.getElementById('reviewPanelSubtitle');
    const fileList = document.getElementById('reviewFileList');
    const applyBtn = document.getElementById('applyDiffBtn');
    const cancelBtn = document.getElementById('reviewCancelBtn');

    console.log('🧾 showDiffModal:', {
        hasContainer: !!container,
        file: EDITOR_STATE.currentFile,
        originalSize: typeof original === 'string' ? original.length : null,
        modifiedSize: typeof modified === 'string' ? modified.length : null,
        pendingDiffStored: !!EDITOR_STATE.pendingDiff
    });

    EDITOR_STATE.reviewMode = 'single';
    EDITOR_STATE.reviewApplyHandler = applyDiff;
    
    console.log('✅ Set reviewApplyHandler to applyDiff', {
        handlerSet: typeof EDITOR_STATE.reviewApplyHandler === 'function',
        hasPendingDiff: !!EDITOR_STATE.pendingDiff,
        currentFile: EDITOR_STATE.currentFile
    });

    if (title) title.textContent = 'Review Changes';
    if (subtitle) subtitle.textContent = EDITOR_STATE.currentFile ? `File: ${EDITOR_STATE.currentFile}` : 'Compare edits before applying.';
    if (applyBtn) {
        applyBtn.textContent = 'Apply Changes';
    }
    if (cancelBtn) cancelBtn.textContent = 'Back to Editor';
    if (fileList) {
        fileList.innerHTML = '';
        fileList.classList.add('is-hidden');
    }

    const hasChanges = typeof original === 'string' && typeof modified === 'string' && original !== modified;
    if (applyBtn) {
        applyBtn.disabled = !hasChanges;
    }
    setReviewPanelEmptyState(!hasChanges);

    if (hasChanges && container) {
        // Create Monaco Diff Editor
        if (!EDITOR_STATE.monacoDiffEditor) {
            EDITOR_STATE.monacoDiffEditor = monaco.editor.createDiffEditor(container, {
                theme: 'vs-dark',
                automaticLayout: true,
                readOnly: true
            });
        }

        EDITOR_STATE.monacoDiffEditor.setModel({
            original: monaco.editor.createModel(original, 'plaintext'),
            modified: monaco.editor.createModel(modified, 'plaintext')
        });
    }

    openReviewPanel();
}

function closeDiffModal() {
    closeReviewPanel();
}

window.closeDiffModal = closeDiffModal;

window.applyDiff = applyDiff;

async function applyDiff() {
    console.log('🔧 applyDiff called', {
        hasPendingDiff: !!EDITOR_STATE.pendingDiff,
        currentFile: EDITOR_STATE.currentFile,
        pendingPath: EDITOR_STATE.pendingDiff?.path
    });
    
    if (!EDITOR_STATE.pendingDiff) {
        console.warn('❌ No pendingDiff available');
        return;
    }
    
    // Ensure currentFile is set from pendingDiff
    if (!EDITOR_STATE.currentFile && EDITOR_STATE.pendingDiff.path) {
        console.log('⚠️ Setting currentFile from pendingDiff:', EDITOR_STATE.pendingDiff.path);
        EDITOR_STATE.currentFile = EDITOR_STATE.pendingDiff.path;
    }
    
    const editor = EDITOR_STATE.monacoEditor;
    const previousContent = EDITOR_STATE.originalContent;
    
    console.log('📝 Applying diff to editor', {
        modifiedLength: EDITOR_STATE.pendingDiff.modified?.length,
        previousLength: previousContent?.length
    });
    
    editor.setValue(EDITOR_STATE.pendingDiff.modified);
    EDITOR_STATE.originalContent = previousContent;
    
    closeReviewPanel();
    
    console.log('💾 Calling saveFile(true)...');
    // Auto-save the changes
    await saveFile(true);
}

// ============================================================================
// MULTI-FILE OPERATIONS (Steps 16-18)
// ============================================================================

function showAIRefactorPrompt() {
    const instruction = prompt('Describe the refactoring you want:', 'Improve code structure and add type hints');
    
    if (!instruction) {
        return;
    }
    
    performAIRefactor(instruction);
}

async function performAIRefactor(instruction) {
    showStatus('🤖 AI detecting files to refactor...', 'info');
    
    try {
        // Step 16: Call detect-files endpoint
        const detectResponse = await fetch('/api/ai/detect-files', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ instruction })
        });
        
        if (!detectResponse.ok) {
            throw new Error(`Detect files failed: ${detectResponse.status}`);
        }
        
        const detectData = await detectResponse.json();
        const detectedFiles = detectData.detected_files || [];
        
        if (detectedFiles.length === 0) {
            showStatus('⚠️ No files detected for refactoring', 'warning');
            return;
        }
        
        showStatus(`✅ Detected ${detectedFiles.length} files to refactor`, 'success');
        
        // Step 16: Show file confirmation dialog
        const confirmed = await showFileConfirmation(detectedFiles, instruction);
        
        if (!confirmed || confirmed.length === 0) {
            showStatus('⚠️ Refactoring cancelled', 'warning');
            return;
        }
        
        // Step 7: Call refactor endpoint
        showStatus('🤖 Refactoring files...', 'info');
        
        const refactorResponse = await fetch('/api/ai/refactor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                instruction,
                files: confirmed
            })
        });
        
        if (!refactorResponse.ok) {
            throw new Error(`Refactor failed: ${refactorResponse.status}`);
        }
        
        const refactorData = await refactorResponse.json();
        
        // Step 17: Show multi-file diff viewer
        showMultiDiffModal(refactorData.results);
        
    } catch (error) {
        console.error('Error in refactor:', error);
        showStatus(`❌ Refactor failed: ${error.message}`, 'error');
    }
}

async function showFileConfirmation(files, instruction) {
    return new Promise((resolve) => {
        const modal = document.createElement('div');
        modal.className = 'modal active';
        modal.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(0,0,0,0.7); display: flex; align-items: center;
            justify-content: center; z-index: 1000;
        `;
        
        const content = document.createElement('div');
        content.className = 'modal-content';
        content.style.cssText = `
            background: #0f172a; border: 1px solid #1e293b; border-radius: 8px;
            padding: 20px; max-width: 500px; color: #e5e7eb;
        `;
        
        let html = `<h3>Review Files to Refactor</h3><p style="color: #a1a5b4;">Instruction: ${instruction}</p>`;
        html += '<div style="max-height: 300px; overflow-y: auto; margin: 15px 0; padding: 10px; background: #020617; border-radius: 4px;">';
        files.forEach(f => {
            html += `<div style="padding: 6px; color: #cbd5e1;">✓ ${f}</div>`;
        });
        html += '</div>';
        html += `<div style="display: flex; gap: 10px; justify-content: flex-end; margin-top: 15px;">
            <button onclick="this.parentElement.parentElement.parentElement.remove(); arguments[0]" 
                style="padding: 8px 16px; background: #1e293b; color: #e5e7eb; border: none; 
                border-radius: 4px; cursor: pointer;">Cancel</button>
            <button style="padding: 8px 16px; background: #1e40af; color: #fff; border: none; 
                border-radius: 4px; cursor: pointer;">Refactor</button>
        </div>`;
        
        content.innerHTML = html;
        modal.appendChild(content);
        document.body.appendChild(modal);
        
        const refactorBtn = content.querySelector('button:last-child');
        refactorBtn.addEventListener('click', () => {
            modal.remove();
            resolve(files);
        });
        
        const cancelBtn = content.querySelector('button:first-child');
        cancelBtn.addEventListener('click', () => {
            modal.remove();
            resolve([]);
        });
    });
}

function showMultiDiffModal(results) {
    const filesWithChanges = Object.entries(results).filter(([_, result]) => result.new_content);
    
    if (filesWithChanges.length === 0) {
        showStatus('⚠️ No changes generated', 'warning');
        setReviewPanelEmptyState(true);
        closeReviewPanel();
        return;
    }

    const title = document.getElementById('reviewPanelTitle');
    const subtitle = document.getElementById('reviewPanelSubtitle');
    const fileList = document.getElementById('reviewFileList');
    const applyBtn = document.getElementById('applyDiffBtn');
    const cancelBtn = document.getElementById('reviewCancelBtn');

    EDITOR_STATE.pendingMultiDiff = results;
    EDITOR_STATE.reviewMode = 'multi';
    EDITOR_STATE.reviewApplyHandler = async () => {
        await applyAllChanges(results, filesWithChanges);
        closeReviewPanel();
    };

    if (title) title.textContent = `Review Changes (${filesWithChanges.length} files)`;
    if (subtitle) subtitle.textContent = 'Select a file to preview changes.';
    if (applyBtn) {
        applyBtn.textContent = 'Apply All Changes';
        applyBtn.disabled = false;
    }
    if (cancelBtn) cancelBtn.textContent = 'Cancel Review';

    if (fileList) {
        fileList.innerHTML = '';
        fileList.classList.remove('is-hidden');
    }

    setReviewPanelEmptyState(false);

    filesWithChanges.forEach(([filePath, result], index) => {
        const btn = document.createElement('button');
        btn.innerHTML = `📄 ${filePath}`;
        if (index === 0) btn.classList.add('active');
        btn.addEventListener('click', () => {
            fileList?.querySelectorAll('button').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            showFileSpecificDiff(result.original_content || '', result.new_content || '');
        });
        fileList?.appendChild(btn);
    });

    if (filesWithChanges.length > 0) {
        const [_, result] = filesWithChanges[0];
        showFileSpecificDiff(result.original_content || '', result.new_content || '');
    }

    openReviewPanel();
}

function showFileSpecificDiff(original, modified) {
    const container = document.getElementById('diffContainer');
    if (!container) return;

    if (!EDITOR_STATE.monacoDiffEditor) {
        EDITOR_STATE.monacoDiffEditor = monaco.editor.createDiffEditor(container, {
            theme: 'vs-dark',
            automaticLayout: true,
            readOnly: true
        });
    }

    EDITOR_STATE.monacoDiffEditor.setModel({
        original: monaco.editor.createModel(original, 'plaintext'),
        modified: monaco.editor.createModel(modified, 'plaintext')
    });

    requestAnimationFrame(() => {
        EDITOR_STATE.monacoDiffEditor?.layout();
    });
}

function setReviewPanelEmptyState(isEmpty) {
    const panel = document.getElementById('reviewPanel');
    if (!panel) return;
    panel.classList.toggle('empty', isEmpty);
}

function openReviewPanel() {
    const container = document.querySelector('.editor-container');
    const panel = document.getElementById('reviewPanel');
    if (!container || !panel) {
        console.warn('❌ openReviewPanel: missing container or panel', { hasContainer: !!container, hasPanel: !!panel });
        return;
    }

    container.classList.add('review-open');
    panel.setAttribute('aria-hidden', 'false');
    EDITOR_STATE.reviewPanelOpen = true;

    requestAnimationFrame(() => {
        EDITOR_STATE.monacoDiffEditor?.layout();
    });

    document.getElementById('reviewCloseBtn')?.focus();
    console.log('✅ openReviewPanel: review panel opened');
}

function closeReviewPanel() {
    console.log('🚪 closeReviewPanel called', {
        wasPendingDiff: !!EDITOR_STATE.pendingDiff,
        pendingPath: EDITOR_STATE.pendingDiff?.path
    });
    
    const container = document.querySelector('.editor-container');
    const panel = document.getElementById('reviewPanel');
    const fileList = document.getElementById('reviewFileList');

    container?.classList.remove('review-open');
    panel?.setAttribute('aria-hidden', 'true');
    panel?.classList.add('empty');

    if (fileList) {
        fileList.innerHTML = '';
        fileList.classList.add('is-hidden');
    }

    EDITOR_STATE.reviewPanelOpen = false;
    EDITOR_STATE.reviewMode = null;
    EDITOR_STATE.reviewApplyHandler = null;
    EDITOR_STATE.pendingDiff = null;
    EDITOR_STATE.pendingMultiDiff = null;

    EDITOR_STATE.monacoEditor?.focus();
    
    console.log('✅ Review panel closed, state cleared');
}


window.toggleReviewPanel = function toggleReviewPanel() {
    if (EDITOR_STATE.reviewPanelOpen) {
        closeReviewPanel();
    } else {
        openReviewPanel();
    }
};

// Step 18: Apply all changes
async function applyAllChanges(results, filesWithChanges) {
    showStatus('💾 Saving all files...', 'info');
    
    let applied = 0;
    for (const [filePath, result] of Object.entries(results)) {
        if (!result.new_content) continue;
        
        try {
            const response = await fetch('/api/project/file/write', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: filePath,
                    content: result.new_content
                })
            });
            
            if (response.ok) {
                applied++;
            }
        } catch (error) {
            console.error(`Failed to save ${filePath}:`, error);
        }
    }
    
    showStatus(`✅ Applied ${applied} file changes`, 'success');
    
    // Reload file tree
    await loadFileTree();
    
    // Reload current file if it was modified
    if (EDITOR_STATE.currentFile && results[EDITOR_STATE.currentFile]) {
        await openFile(EDITOR_STATE.currentFile);
    }
}

// ============================================================================
// UI HELPERS (Step 28: Polish)
// ============================================================================

function showStatus(message, type = 'info') {
    // Create status div if doesn't exist
    let statusDiv = document.getElementById('editorStatus');
    if (!statusDiv) {
        statusDiv = document.createElement('div');
        statusDiv.id = 'editorStatus';
        statusDiv.style.cssText = `
            position: fixed;
            bottom: 20px;
            right: 20px;
            padding: 12px 16px;
            background: #1e293b;
            color: #cbd5e1;
            border-radius: 6px;
            font-size: 13px;
            z-index: 999;
            max-width: 300px;
            border-left: 4px solid #64748b;
            display: flex;
            align-items: center;
            gap: 8px;
        `;
        document.body.appendChild(statusDiv);
    }
    
    statusDiv.textContent = message;
    
    // Set color based on type
    if (type === 'success') {
        statusDiv.style.borderLeftColor = '#22c55e';
        statusDiv.style.background = '#064e3b';
        statusDiv.style.color = '#86efac';
    } else if (type === 'error') {
        statusDiv.style.borderLeftColor = '#ef4444';
        statusDiv.style.background = '#7f1d1d';
        statusDiv.style.color = '#fca5a5';
    } else if (type === 'warning') {
        statusDiv.style.borderLeftColor = '#f59e0b';
        statusDiv.style.background = '#78350f';
        statusDiv.style.color = '#fcd34d';
    } else {
        statusDiv.style.borderLeftColor = '#3b82f6';
        statusDiv.style.background = '#0c2340';
        statusDiv.style.color = '#93c5fd';
    }
    
    statusDiv.style.display = 'flex';
    
    // Auto-hide after 5 seconds
    setTimeout(() => {
        statusDiv.style.display = 'none';
    }, 5000);
}

// ============================================================================
// EXPORT & INITIALIZATION
// ============================================================================

window.loadEditorFileTree = loadFileTree;
window.openEditorFile = openFile;
window.openFileInEditor = async function openFileInEditor(filePath) {
    if (typeof window.switchView === 'function') {
        window.switchView('editor');
    }

    if (!EDITOR_STATE.monacoEditor) {
        initializeEditor();
    }

    await new Promise(resolve => setTimeout(resolve, 250));

    if (typeof loadFileTree === 'function') {
        await loadFileTree();
    }
    if (typeof openFile === 'function') {
        await openFile(filePath);
    }
};

document.addEventListener('project-selected', () => {
    setEditorEmptyState('Select a file from the tree to edit...');
    loadFileTree();
});

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeEditor);
} else {
    initializeEditor();
}
