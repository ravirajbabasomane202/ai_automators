// VAL - Local AI Assistant Application

// Global error handler
window.addEventListener('error', function(event) {
  window.logError('Global Error', event.message, {
    filename: event.filename,
    lineno: event.lineno,
    colno: event.colno,
    stack: event.error?.stack
  });
});

// Unhandled promise rejection handler
window.addEventListener('unhandledrejection', function(event) {
  window.logError('Unhandled Rejection', event.reason?.message || String(event.reason), {
    stack: event.reason?.stack
  });
});

document.addEventListener('DOMContentLoaded', function() {
    // Load settings first - affects theme and behavior
    if (typeof window.loadSettings === 'function') {
        window.loadSettings();
    }
    
    // ===== Application State =====
    const appState = {
        currentView: 'command',
        sessionStatus: 'idle', // idle, planning, executing, autonomous
        voiceMode: 'normal', // normal, whisper
        currentProject: 'dashboard-app',
        undoHistory: [],
        commandHistory: [],
        activeModals: [],
        pendingCommand: null,
        pendingIntent: null,
        lastCommand: null
    };

    // ===== Command State Machine =====
    const commandState = {
        phase: 'idle', // idle, plan, simulate, execute, completed
        currentCommand: null,
        planData: {
            summary: '',
            files: [],
            folders: [],
            notes: [],
            confidence: 0
        },
        simulationData: {
            tree: {},
            file_previews: {},
            actions: [],
            risk: 'low'
        },
        executionLog: {
            steps: [],
            undo_available: false,
            completed: false
        },
        selectedFile: null
    };

    // ===== DOM Elements =====
    const elements = {
        // Top bar
        sessionStatus: document.getElementById('sessionStatus'),
        voiceMode: document.getElementById('voiceMode'),
        toggleVoiceMode: document.getElementById('toggleVoiceMode'),
        globalSettings: document.getElementById('globalSettings'),
        helpButton: document.getElementById('helpButton'),
        currentProjectName: document.getElementById('currentProjectName'),
        changeProjectBtn: document.getElementById('changeProjectBtn'),
        projectDropdown: document.getElementById('projectDropdown'),
        projectDropdownList: document.getElementById('projectDropdownList'),
        ramStatus: document.getElementById('ramStatus'),
        ollamaStatus: document.getElementById('ollamaStatus'),
        networkStatus: document.getElementById('networkStatus'),
        projectsBadge: document.getElementById('projectsBadge'),
        workflowsBadge: document.getElementById('workflowsBadge'),
        goalsBadge: document.getElementById('goalsBadge'),
        
        // Sidebar
        navItems: document.querySelectorAll('.nav-item'),
        collapseSidebar: document.getElementById('collapseSidebar'),
        
        // Views
        workspaceViews: document.querySelectorAll('.workspace-view'),
        
        // Command Console
        commandInput: document.getElementById('commandInput'),
        executeCommand: document.getElementById('executeCommand'),
        voiceToggle: document.getElementById('voiceToggle'),
        
        // Modals
        safetyModal: document.getElementById('safetyModal'),
        undoModal: document.getElementById('undoModal'),
        cancelAction: document.getElementById('cancelAction'),
        confirmAction: document.getElementById('confirmAction'),
        
        // Quick actions
        repeatLastWorkflow: document.getElementById('repeatLastWorkflow'),
        quickHealthCheck: document.getElementById('quickHealthCheck')
    };

    // ===== Initialize Application =====
    function init() {
        loadState();
        setupEventListeners();
        setupKeyboardShortcuts();
        updateUI();
        refreshHeaderData();
        setInterval(refreshSystemStatus, 20000);
        setInterval(refreshNavCounts, 30000);
        // Load data for initial view
        if (window.ViewLoader) {
            ViewLoader.load(appState.currentView);
        } else {
            console.warn('ViewLoader not loaded yet');
        }
        simulateLiveData();
    }

    // ===== Event Listeners =====
    function setupEventListeners() {
        // Navigation
        elements.navItems.forEach(item => {
            item.addEventListener('click', function(e) {
                e.preventDefault();
                const view = this.dataset.view;
                switchView(view);
            });
        });

        // Sidebar toggle
        elements.collapseSidebar?.addEventListener('click', toggleSidebar);

        // Voice mode toggle
        elements.toggleVoiceMode?.addEventListener('click', toggleVoiceMode);

        // Command execution
        elements.executeCommand?.addEventListener('click', executeCommand);
        elements.commandInput?.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                executeCommand();
            }
            
            // Command history
            if (e.key === 'ArrowUp' && appState.commandHistory.length > 0) {
                e.preventDefault();
                showCommandHistory();
            }
        });

        // Voice toggle
        elements.voiceToggle?.addEventListener('click', toggleVoiceInput);

        // Modal controls
        elements.cancelAction?.addEventListener('click', () => hideModal('safetyModal'));
        elements.confirmAction?.addEventListener('click', confirmDangerousAction);

        const undoCloseBtn = document.getElementById('undoCloseBtn');
        if (undoCloseBtn) {
            undoCloseBtn.addEventListener('click', () => hideModal('undoModal'));
        }

        // Quick actions
        elements.repeatLastWorkflow?.addEventListener('click', repeatLastWorkflow);
        elements.quickHealthCheck?.addEventListener('click', performQuickHealthCheck);

        // Global buttons
        elements.globalSettings?.addEventListener('click', showSettings);
        elements.helpButton?.addEventListener('click', showHelp);

        elements.changeProjectBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleProjectDropdown();
        });

        document.addEventListener('click', (e) => {
            if (!elements.changeProjectBtn?.contains(e.target) && !elements.projectDropdown?.contains(e.target)) {
                closeProjectDropdown();
            }
        });

        // Close modals on backdrop click
        document.addEventListener('click', function(e) {
            if (e.target.classList.contains('safety-modal') || e.target.classList.contains('undo-modal')) {
                hideModal(e.target.id);
            }
        });

        // Close modals on Escape key
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') {
                appState.activeModals.forEach(modalId => hideModal(modalId));
            }
        });

        // Tab switching
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                const tabId = this.dataset.tab;
                const parent = this.closest('.view-tabs');
                parent.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                this.classList.add('active');
                
                // Switch tab content
                const container = this.closest('.workspace-view');
                container.querySelectorAll('.tool-panel').forEach(panel => {
                    panel.classList.remove('active');
                });
                container.querySelector(`#${tabId}Panel`)?.classList.add('active');
            });
        });

        // File explanation
        document.querySelectorAll('.explain-file').forEach(btn => {
            btn.addEventListener('click', function() {
                const fileName = this.closest('.file-item').querySelector('span').textContent;
                explainFile(fileName);
            });
        });

        // Project card actions (Run, Explain, Delete, Fix)
        document.querySelectorAll('.project-footer .btn, .project-actions .btn-icon-sm').forEach(btn => {
            btn.addEventListener('click', function(e) {
                if (this.classList.contains('run-project') || this.classList.contains('explain-project') || this.classList.contains('delete-project')) return;
                e.stopPropagation();
                const action = this.innerText.trim() || this.title || 'Action';
                showNotification(`Performing ${action} on project...`, 'info');
                setTimeout(() => showNotification(`${action} completed successfully`, 'success'), 1800);
            });
        });

        // Workflow actions
        document.querySelectorAll('.workflow-card .btn').forEach(btn => {
            btn.addEventListener('click', function() {
                const action = this.innerText.trim();
                showNotification(`Running workflow: ${action}...`, 'info');
                setTimeout(() => showNotification('Workflow completed successfully', 'success'), 2500);
            });
        });

        // Health auto-fix and quick check
        document.querySelectorAll('#quickHealthCheck, .report-header .btn').forEach(btn => {
            btn.addEventListener('click', function() {
                showNotification('Running diagnostics and applying fixes...', 'info');
                setTimeout(() => showNotification('All issues resolved!', 'success'), 2200);
            });
        });

        // Make "Try:" hints clickable
        document.querySelectorAll('.hint-command').forEach(hint => {
            hint.style.cursor = 'pointer';
            hint.style.color = 'var(--primary)';
            hint.addEventListener('click', () => {
                elements.commandInput.value = hint.textContent.replace(/"/g, '').trim();
                elements.commandInput.focus();
            });
        });

        // Repeat Last Workflow button
        if (elements.repeatLastWorkflow) {
            elements.repeatLastWorkflow.addEventListener('click', () => {
                showNotification("Repeating last workflow: standard_react_setup...", "info");
                setTimeout(() => showNotification("Workflow completed", "success"), 2000);
            });
        }

        // Quick action buttons in sidebar footer
        document.querySelectorAll('.quick-actions .btn-icon').forEach(btn => {
            const icon = btn.querySelector('i').classList[1]; // fa-undo, fa-history, fa-stop-circle
            btn.addEventListener('click', () => {
                if (icon === 'fa-undo') undoLast();
                if (icon === 'fa-history') showCommandHistory();
                if (icon === 'fa-stop-circle') {
                    updateSessionStatus('idle');
                    showNotification('Emergency stop activated - all operations halted', 'warning');
                }
            });
            btn.style.cursor = 'pointer';
        });

        // Logs filters
        document.querySelectorAll('.filter-buttons .btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.filter-buttons .btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                const filter = btn.dataset.filter || btn.textContent.trim().toLowerCase();
                document.querySelectorAll('.thought-message').forEach(msg => {
                    const type = [...msg.classList].find(c => c !== 'thought-message');
                    msg.style.display = (filter === 'all' || type === filter) ? 'flex' : 'none';
                });
            });
        });

        // Export logs button
        document.querySelector('.logs-header .btn')?.addEventListener('click', () => {
            const blob = new Blob([JSON.stringify({thoughts: [...document.querySelectorAll('.thought-message p')].map(p=>p.textContent), actions: [...document.querySelectorAll('.log-action')].map(a=>a.textContent)}, null, 2)], {type: 'application/json'});
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'val-logs.json';
            a.click();
            showNotification("Logs exported", "success");
        });
    }

    // ===== Keyboard Shortcuts =====
    function setupKeyboardShortcuts() {
        document.addEventListener('keydown', function(e) {
            // Check for Cmd/Ctrl key
            const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
            const cmdKey = isMac ? e.metaKey : e.ctrlKey;
            
            if (!cmdKey) return;
            
            switch(e.key.toLowerCase()) {
                case 'k':
                    e.preventDefault();
                    elements.commandInput?.focus();
                    break;
                case 's':
                    e.preventDefault();
                    showSettings();
                    break;
                case 'h':
                    e.preventDefault();
                    showHelp();
                    break;
                case 'u':
                    e.preventDefault();
                    showUndoModal();
                    break;
                case 'z':
                    e.preventDefault();
                    if (e.shiftKey) {
                        undoMultiple(3);
                    } else {
                        undoLast();
                    }
                    break;
            }
        });
    }

    // ===== View Management =====
    function switchView(viewId) {
        // Update active nav item
        elements.navItems.forEach(item => {
            item.classList.remove('active');
            if (item.dataset.view === viewId) {
                item.classList.add('active');
            }
        });

        // Hide all views, show active
        elements.workspaceViews.forEach(view => {
            view.classList.remove('active');
            if (view.id === `${viewId}View`) {
                view.classList.add('active');
            }
        });

        appState.currentView = viewId;
        
        // Update URL hash
        window.location.hash = viewId;
        
        // Save to localStorage
        localStorage.setItem('lastView', viewId);
        if (window.ViewLoader) {
            ViewLoader.load(viewId);
        } else {
            console.warn('ViewLoader not loaded yet');
        }

        if (viewId === 'projects' && typeof window.loadProjects === 'function') {
            window.loadProjects();
        }

        // Enforce project selection for command view (NEW!)
        if (viewId === 'command') {
            updateCommandConsoleState();
        }
    }

    // Update command console state based on project selection (NEW!)
    function updateCommandConsoleState() {
        const hasProject = appState.currentProject && appState.currentProject !== 'dashboard-app';
        const commandInput = elements.commandInput;
        const executeBtn = elements.executeCommand;
        const commandArea = document.querySelector('.command-area') || document.querySelector('#commandView');
        
        if (commandInput) {
            commandInput.disabled = !hasProject;
            commandInput.placeholder = hasProject 
                ? 'Enter command...' 
                : '⚠️ Select a project first to run commands';
        }
        
        if (executeBtn) {
            executeBtn.disabled = !hasProject;
            executeBtn.title = hasProject ? 'Execute command' : 'Select a project first';
        }

        if (commandArea) {
            commandArea.classList.toggle('no-project', !hasProject);
        }
    }

    function toggleSidebar() {
        const sidebar = document.getElementById('mainSidebar');
        const button = elements.collapseSidebar;
        
        sidebar.classList.toggle('collapsed');
        
        if (sidebar.classList.contains('collapsed')) {
            button.innerHTML = '<i class="fas fa-chevron-right"></i><span>Expand</span>';
        } else {
            button.innerHTML = '<i class="fas fa-chevron-left"></i><span>Collapse</span>';
        }
    }

    // ===== Command Console =====
    async function executeCommand() {
        const command = elements.commandInput?.value.trim();
        if (!command) return;

        // ENFORCE: Project must be selected (NEW!)
        if (!appState.currentProject || appState.currentProject === 'dashboard-app') {
            showNotification('⚠️ Please select a project before running commands', 'warning');
            return;
        }

        // Log command execution start
        window.logExecution('Command started', { command, timestamp: new Date().toISOString(), project_id: appState.currentProject });

        // Add to history
        appState.commandHistory.unshift(command);
        if (appState.commandHistory.length > 20) appState.commandHistory.pop();
        localStorage.setItem('commandHistory', JSON.stringify(appState.commandHistory));

        try {
            // Create command session and execute PLAN phase
            // PASS project_id along with command (NEW!)
            const session = await window.sessionManager.planCommand(command, appState.currentProject);
            
            // Log plan phase completion
            window.logExecution('Plan phase completed', { 
              command,
              project_id: appState.currentProject,
              summary: session.plan.summary?.substring(0, 100),
              confidence: session.plan.confidence,
              fileCount: session.plan.getFiles().length
            });
            
            // Render plan phase UI
            renderPlanPhase({
                summary: session.plan.summary,
                files: session.plan.getFiles(),
                folders: session.plan.getFolders(),
                notes: session.plan.notes,
                confidence: session.plan.confidence
            });
            
            addThoughtMessage('✓ Plan generated successfully', 'success');

            if (typeof window.isAutoConfirmEnabled === 'function') {
                const autoConfirm = await window.isAutoConfirmEnabled();
                if (autoConfirm) {
                    // Log simulation phase start
                    window.logExecution('Simulate phase started', { command, project_id: appState.currentProject });
                    
                    await window.sessionManager.simulateCommand(session.id);
                    renderSimulatePhase(session.simulation);
                    
                    // Log simulation phase completion
                    window.logExecution('Simulate phase completed', { command, project_id: appState.currentProject });
                    
                    if (typeof addThoughtMessage === 'function') {
                        addThoughtMessage('✓ Simulation completed', 'success');
                    }
                    
                    // Log execution phase start
                    window.logExecution('Execute phase started', { command, project_id: appState.currentProject });
                    
                    await performActualExecution(session);
                    
                    // Log execution phase completion
                    window.logExecution('Execute phase completed', { command, project_id: appState.currentProject });
                }
            }

        } catch (error) {
            console.error('Command execution failed:', error);
            // Log error with full details
            window.logError('Command execution failed', error.message, {
              command,
              project_id: appState.currentProject,
              stack: error.stack,
              type: error.constructor.name
            });
            showNotification('Failed to process command', 'error');
            window.setUIState('failed');
        }

        elements.commandInput.value = '';
    }

    function extractFilePathFromCommand(command) {
        if (!command) return null;
        const quotedMatch = command.match(/['"]([^'"]+\.[a-zA-Z0-9]+)['"]/);
        if (quotedMatch?.[1]) return quotedMatch[1];
        const bareMatch = command.match(/(^|\s)([^\s]+\.[a-zA-Z0-9]+)(\s|$)/);
        return bareMatch?.[2] || null;
    }

    function buildFilePreviewContent(filePath, command) {
        const ext = (filePath.split('.').pop() || '').toLowerCase();
        const fnMatch = command?.match(/function\s+name\s+([A-Za-z_][\w]*)/i)
            || command?.match(/function\s+([A-Za-z_][\w]*)/i)
            || command?.match(/def\s+([A-Za-z_][\w]*)/i);
        const fnName = fnMatch?.[1] || 'myfunc';
        const isSubtraction = /subtraction|substraction|subtract|minus/i.test(command || '');

        if (ext === 'py') {
            return `def ${fnName}(a, b):\n    """${isSubtraction ? 'Return a - b.' : 'Function stub.'}"""\n    return a - b`;
        }
        if (ext === 'js') {
            return `export function ${fnName}(a, b) {\n  return a - b;\n}`;
        }
        if (ext === 'ts') {
            return `export function ${fnName}(a: number, b: number): number {\n  return a - b;\n}`;
        }
        return `${fnName} = (a, b) => a - b`;
    }

    /**
     * Generate file list from intent
     */
    function generateFilesFromIntent(intent) {
        const files = [];
        
        if (intent.action === 'create_project') {
            const projectType = intent.params?.project_type || 'flask';
            
            if (projectType === 'flask') {
                files.push(
                    { path: 'app.py', type: 'file', content: generateFlaskAppContent() },
                    { path: 'requirements.txt', type: 'file', content: 'flask==2.3.0\nflask-cors==4.0.0' },
                    { path: 'templates/index.html', type: 'file', content: '<html>...</html>' },
                    { path: 'static/css/style.css', type: 'file', content: '/* Styles */' }
                );
            } else if (projectType === 'react') {
                files.push(
                    { path: 'src/App.jsx', type: 'file', content: 'export default function App() { return <div>...</div> }' },
                    { path: 'src/index.js', type: 'file', content: 'import React from "react"...' },
                    { path: 'package.json', type: 'file', content: '{ "name": "app", "version": "1.0.0" }' }
                );
            }
        }

        if (intent.action === 'create_file') {
            const description = intent.parameters?.description || intent.description || '';
            const filePath = intent.params?.file_path
                || intent.params?.path
                || intent.parameters?.file_path
                || intent.parameters?.path
                || extractFilePathFromCommand(description)
                || 'new_file.txt';
            files.push({ path: filePath, type: 'file', content: buildFilePreviewContent(filePath, description) });
        }
        
        return files;
    }
    
    function generateFlaskAppContent() {
        return `from flask import Flask, render_template
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

@app.route('/')
def index():
    return render_template('index.html')

if __name__ == '__main__':
    app.run(debug=True)`;
    }

    /**
     * Extract folders from file paths
     */
    function extractFoldersFromIntent(intent) {
        const folders = new Set();
        
        if (intent.action === 'create_project') {
            const projectType = intent.params?.project_type || 'flask';
            
            if (projectType === 'flask') {
                folders.add('templates');
                folders.add('static');
                folders.add('static/css');
                folders.add('static/js');
            } else if (projectType === 'react') {
                folders.add('src');
                folders.add('public');
            }
        }
        
        if (intent.action === 'create_file') {
            const description = intent.parameters?.description || intent.description || '';
            const filePath = intent.params?.file_path
                || intent.params?.path
                || intent.parameters?.file_path
                || intent.parameters?.path
                || extractFilePathFromCommand(description);
            if (filePath && filePath.includes('/')) {
                const parts = filePath.split('/').filter(Boolean);
                for (let i = 1; i < parts.length; i++) {
                    folders.add(parts.slice(0, i).join('/'));
                }
            }
        }
        
        return Array.from(folders);
    }

    /**
     * Generate notes from intent
     */
    function generateNotesFromIntent(intent) {
        const notes = [];
        
        if (intent.action === 'create_project') {
            const projectType = intent.params?.project_type || 'flask';
            notes.push(`Creating ${projectType.toUpperCase()} project`);
            notes.push('Setting up directory structure');
            notes.push('Generating configuration files');
            
            if (projectType === 'flask') {
                notes.push('Using Flask Blueprints pattern');
                notes.push('CORS enabled for API access');
            }
        }

        if (intent.action === 'create_file') {
            const description = intent.parameters?.description || intent.description || '';
            const filePath = extractFilePathFromCommand(description) || 'new file';
            notes.push(`Creating file ${filePath}`);
            notes.push('Generating initial function stub');
        }
        
        return notes;
    }

    async function performExecution(command, intent) {
        updateSessionStatus('executing');
        addThoughtMessage('decision', `Executing: ${command}`);
        addThoughtMessage('info', 'Routing intent to backend...');

        const startedAt = Date.now();
        try {
            const payload = intent || { action: 'other', parameters: { query: command } };
            if (payload) {
                payload.confirmed = !!intent?.confirmed;
            }
            const result = await API.routeIntent(payload);

            if (result?.status === 'requires_confirmation') {
                if (intent?.confirmed) {
                    addLogEntry('error', 'Backend still requires confirmation', `${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
                    showNotification('Confirmation rejected by backend', 'error');
                    updateSessionStatus('idle');
                    return;
                }
                showSafetyModal(command);
                updateSessionStatus('planning');
                return;
            }

            if (result?.error) {
                addLogEntry('error', result.error, `${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
                showNotification(result.error, 'error');
                updateSessionStatus('idle');
                return;
            }

            addLogEntry('success', `Executed "${command}"`, `${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
            addThoughtMessage('info', 'Backend execution completed. Updating UI...');

            updateSessionStatus('idle');
            showNotification('Command executed successfully', 'success');

            if (payload?.action === 'create_project' && result?.name) {
                showNotification(`Project created: ${result.name}`, 'info');
                refreshNavCounts();
            }

            appState.pendingCommand = null;
            appState.pendingIntent = null;
        } catch (error) {
            console.error('Execution failed:', error);
            addLogEntry('error', 'Execution failed', `${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
            showNotification('Execution failed', 'error');
            updateSessionStatus('idle');
        }
    }

    // Parse command using real API
    async function parseCommand(command) {
        try {
            const response = await API.extractIntent(command);
            return response;
        } catch (error) {
            console.error('Command parsing failed:', error);
            return {
                type: 'error',
                steps: [],
                risk_level: 'unknown'
            };
        }
    }

    // Display parsed intent from API response
    function displayParsedIntent(intent) {
        const parsedContainer = document.getElementById('parsedIntentContainer');
        if (!parsedContainer) return;

        const steps = Array.isArray(intent?.steps) && intent.steps.length
            ? intent.steps
            : [{ action: intent?.action || 'other', params: intent?.parameters || {} }];

        const riskLevel = intent?.requires_confirmation ? 'high' : 'low';

        parsedContainer.innerHTML = `
            <div class="intent-header">
                <h4>Parsed Intent</h4>
                <div class="confidence-score">
                    <span>Confidence:</span>
                    <div class="confidence-bar">
                        <div class="confidence-fill" style="width: ${Math.round((intent?.confidence || 0.7) * 100)}%"></div>
                    </div>
                    <span class="confidence-value">${Math.round((intent?.confidence || 0.7) * 100)}%</span>
                </div>
            </div>
            <div class="intent-steps">
                ${steps.map((step, i) => `
                    <div class="step-card">
                        <div class="step-icon ${step.action?.includes('create') ? 'create' : step.action?.includes('install') ? 'install' : 'run'}">
                            <i class="fas fa-${getStepIcon(step.action || 'run')}"></i>
                        </div>
                        <div class="step-details">
                            <h5>${(step.action || 'action').replace(/_/g, ' ').toUpperCase()}</h5>
                            <p>${step.params ? JSON.stringify(step.params) : 'Executing step'}</p>
                        </div>
                    </div>
                    ${i < steps.length - 1 ? '<div class="step-connector"><i class="fas fa-arrow-down"></i></div>' : ''}
                `).join('')}
            </div>
            ${riskLevel !== 'low' ? `
                <div class="risk-warning ${riskLevel}">
                    <div class="warning-icon">
                        <i class="fas fa-exclamation-triangle"></i>
                    </div>
                    <div class="warning-content">
                        <h5>${riskLevel.charAt(0).toUpperCase() + riskLevel.slice(1)} Risk Detected</h5>
                        <p>This action requires confirmation before execution.</p>
                    </div>
                    <button class="btn btn-outline btn-sm">Review</button>
                </div>
            ` : ''}
        `;
    }

    function getStepIcon(action) {
        const icons = {
            'create': 'folder-plus',
            'install': 'download',
            'run': 'play-circle',
            'delete': 'trash',
            'update': 'sync',
            'build': 'hammer'
        };
        
        for (const [key, icon] of Object.entries(icons)) {
            if (action.includes(key)) return icon;
        }
        return 'cog';
    }

    function showCommandHistory() {
        if (appState.commandHistory.length === 0) {
            showNotification('No command history yet', 'info');
            return;
        }
        
        // Create history dropdown
        const historyDropdown = document.createElement('div');
        historyDropdown.className = 'command-history-dropdown';
        historyDropdown.innerHTML = `
            <div class="dropdown-header">
                <div class="header-title">
                    <i class="fas fa-history"></i>
                    <h4>Recent Commands</h4>
                </div>
                <button class="btn-icon-sm close-history" title="Close">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div class="dropdown-list">
                ${appState.commandHistory.map((cmd, i) => `
                    <div class="history-item" data-command="${cmd}" title="${cmd}">
                        <div class="item-content">
                            <span class="history-index">#${i + 1}</span>
                            <span class="history-command">${cmd.length > 60 ? cmd.substring(0, 60) + '...' : cmd}</span>
                        </div>
                        <button class="btn-icon-xs use-command" title="Use this command">
                            <i class="fas fa-arrow-circle-up"></i>
                        </button>
                    </div>
                `).join('')}
            </div>
            <div class="dropdown-footer">
                <span class="history-count">${appState.commandHistory.length} command${appState.commandHistory.length > 1 ? 's' : ''}</span>
                <button class="btn-text clear-history" title="Clear all history">
                    <i class="fas fa-trash-alt"></i> Clear All
                </button>
            </div>
        `;

        // Position and show
        const inputRect = elements.commandInput.getBoundingClientRect();
        historyDropdown.style.position = 'absolute';
        historyDropdown.style.top = `${inputRect.bottom + 5}px`;
        historyDropdown.style.left = `${inputRect.left}px`;
        historyDropdown.style.width = `${inputRect.width}px`;
        
        document.body.appendChild(historyDropdown);

        // Add event listeners
        historyDropdown.querySelector('.close-history').addEventListener('click', () => {
            historyDropdown.remove();
        });

        historyDropdown.querySelector('.clear-history')?.addEventListener('click', () => {
            if (confirm('Clear all command history?')) {
                appState.commandHistory = [];
                localStorage.removeItem('commandHistory');
                historyDropdown.remove();
                showNotification('Command history cleared', 'success');
            }
        });

        historyDropdown.querySelectorAll('.history-item').forEach(item => {
            item.addEventListener('click', function(e) {
                if (e.target.closest('.use-command')) return;
                const command = this.dataset.command;
                elements.commandInput.value = command;
                historyDropdown.remove();
                elements.commandInput.focus();
            });
        });

        // Close on outside click
        setTimeout(() => {
            document.addEventListener('click', function closeHandler(e) {
                if (!historyDropdown.contains(e.target) && e.target !== elements.commandInput) {
                    historyDropdown.remove();
                    document.removeEventListener('click', closeHandler);
                }
            });
        }, 0);
    }

    // ===== Voice Functions =====
    function toggleVoiceMode() {
        appState.voiceMode = appState.voiceMode === 'normal' ? 'whisper' : 'normal';
        updateVoiceModeUI();
        saveState();
        
        // Show notification
        showNotification(`Voice mode switched to ${appState.voiceMode}`, 'info');
    }

    function toggleVoiceInput() {
        const button = elements.voiceToggle;
        const isActive = button.classList.toggle('active');
        
        if (isActive) {
            button.innerHTML = '<i class="fas fa-microphone-slash"></i>';
            showNotification('Voice input activated. Speak your command...', 'info');
            // In a real app, this would start voice recognition
        } else {
            button.innerHTML = '<i class="fas fa-microphone"></i>';
            showNotification('Voice input deactivated', 'info');
        }
    }

    // ===== Safety & Modals =====
    function showSafetyModal(command) {
        showModal('safetyModal');
        appState.pendingCommand = command;
        const lower = command.toLowerCase();
        
        // Update modal content based on command
        const modal = elements.safetyModal;
        const warningList = modal.querySelector('.warning-message ul');
        const warningDetails = modal.querySelector('.warning-details');

        if (lower.includes('delete')) {
            modal.querySelector('.header-icon').innerHTML = '<i class="fas fa-trash"></i>';
            modal.querySelector('h3').textContent = 'Delete Operation';
            modal.querySelector('.warning-message h4').textContent = 'You are about to delete:';
            if (warningList) warningList.style.display = '';
            if (warningDetails) warningDetails.style.display = '';
        } else if (lower.includes('remove') || lower.includes('uninstall')) {
            modal.querySelector('.header-icon').innerHTML = '<i class="fas fa-exclamation-triangle"></i>';
            modal.querySelector('h3').textContent = 'High-Risk Action';
            modal.querySelector('.warning-message h4').textContent = 'You are about to modify:';
            if (warningList) warningList.style.display = '';
            if (warningDetails) warningDetails.style.display = '';
        } else {
            modal.querySelector('.header-icon').innerHTML = '<i class="fas fa-check-circle"></i>';
            modal.querySelector('h3').textContent = 'Confirm Action';
            modal.querySelector('.warning-message h4').textContent = 'You are about to execute:';
            if (warningList) {
                warningList.innerHTML = `<li><strong>${command}</strong></li>`;
                warningList.style.display = '';
            }
            if (warningDetails) warningDetails.style.display = 'none';
        }
        const confirmButton = modal.querySelector('#confirmAction');
        if (confirmButton) {
            confirmButton.innerHTML = '<i class="fas fa-check"></i> Confirm & Execute';
        }
    }

    async function confirmDangerousAction() {
        hideModal('safetyModal');
        const command = appState.pendingCommand || appState.lastCommand || 'last command';

        let intent = appState.pendingIntent;
        if (!intent) {
            intent = await parseCommand(command);
        }
        if (intent) {
            intent.confirmed = true;
            intent.requires_confirmation = false;
        }
        appState.pendingIntent = intent;

        performExecution(command, intent);
        
        // Add to undo history
        appState.undoHistory.unshift({
            action: 'delete_operation',
            timestamp: new Date().toISOString(),
            command
        });
        saveState();
    }

    function showUndoModal() {
        showModal('undoModal');
        
        // Populate timeline
        const timeline = elements.undoModal.querySelector('.timeline');
        if (timeline) {
            timeline.innerHTML = appState.undoHistory.slice(0, 5).map((item, i) => `
                <div class="timeline-item">
                    <div class="timeline-time">${new Date(item.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</div>
                    <div class="timeline-content">
                        <div class="timeline-action">${item.action}</div>
                        <button class="btn-icon-sm undo-specific" data-index="${i}">
                            <i class="fas fa-undo"></i>
                        </button>
                    </div>
                </div>
            `).join('');
            
            // Add event listeners
            timeline.querySelectorAll('.undo-specific').forEach(btn => {
                btn.addEventListener('click', function() {
                    const index = parseInt(this.dataset.index);
                    undoSpecific(index);
                });
            });
        }
    }

    // ===== Undo Functions =====
    function undoLast() {
        if (appState.undoHistory.length === 0) {
            showNotification('Nothing to undo', 'warning');
            return;
        }
        
        const lastAction = appState.undoHistory.shift();
        showNotification(`Undo: ${lastAction.action}`, 'success');
        saveState();
    }

    function undoMultiple(count) {
        const actualCount = Math.min(count, appState.undoHistory.length);
        if (actualCount === 0) {
            showNotification('Nothing to undo', 'warning');
            return;
        }
        
        appState.undoHistory.splice(0, actualCount);
        showNotification(`Undone ${actualCount} operation${actualCount > 1 ? 's' : ''}`, 'success');
        saveState();
    }

    function undoSpecific(index) {
        if (index >= 0 && index < appState.undoHistory.length) {
            appState.undoHistory.splice(index, 1);
            showUndoModal(); // Refresh modal
            showNotification('Operation undone', 'success');
            saveState();
        }
    }

    // ===== Quick Actions =====
    function repeatLastWorkflow() {
        showNotification('Repeating last workflow...', 'info');
        // Simulate workflow execution
        setTimeout(() => {
            showNotification('Workflow completed successfully', 'success');
        }, 3000);
    }

    function performQuickHealthCheck() {
        showNotification('Running quick health check...', 'info');
        
        // Simulate health check
        setTimeout(() => {
            const issues = Math.floor(Math.random() * 5);
            if (issues === 0) {
                showNotification('All systems healthy!', 'success');
            } else {
                showNotification(`Found ${issues} issue${issues > 1 ? 's' : ''} that need attention`, 'warning');
            }
        }, 2000);
    }

    function explainFile(fileName) {
        // This would call your backend in a real implementation
        showNotification(`Explaining ${fileName}...`, 'info');
        
        // Simulate explanation
        setTimeout(() => {
            const explanationPanel = document.querySelector('.explanation-content');
            if (explanationPanel) {
                explanationPanel.innerHTML = `
                    <div class="explanation-section">
                        <h5>File Analysis</h5>
                        <p>${fileName} is the main application entry point containing routing and state management.</p>
                    </div>
                    <div class="explanation-section">
                        <h5>Key Functions</h5>
                        <ul>
                            <li>initializeApp() - Bootstraps the application</li>
                            <li>setupRouting() - Configures page routes</li>
                            <li>handleErrors() - Global error handling</li>
                        </ul>
                    </div>
                    <div class="explanation-section">
                        <h5>Dependencies</h5>
                        <div class="dependency-tags">
                            <span class="dependency-tag">react</span>
                            <span class="dependency-tag">react-router</span>
                            <span class="dependency-tag">axios</span>
                        </div>
                    </div>
                `;
            }
        }, 1000);
    }

    // ===== UI Updates =====
    function updateUI() {
        updateSessionStatus(appState.sessionStatus);
        updateVoiceModeUI();
        
        // Restore last view from hash or localStorage
        const hashView = window.location.hash.substring(1);
        const savedView = localStorage.getItem('lastView');
        const defaultView = hashView || savedView || 'command';
        
        switchView(defaultView);
    }

    async function refreshHeaderData() {
        await Promise.all([
            refreshProjectInfo(),
            refreshSystemStatus(),
            refreshNavCounts()
        ]);
    }

    function normalizeProjectId(project) {
        if (!project) return null;
        const id = project._id;
        if (typeof id === 'string') return id;
        if (id && typeof id === 'object') return id.$oid || id.oid || String(id);
        return null;
    }

    async function syncProjectSelection(projectId) {
        if (!projectId) return;
        try {
            const response = await fetch(`/api/projects/select/${projectId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            if (!response.ok) {
                console.warn('Project selection sync failed:', response.status);
            }
        } catch (error) {
            console.warn('Project selection sync error:', error);
        }
    }

    async function refreshProjectInfo() {
        const projectNameEl = elements.currentProjectName;
        const projectInfoEl = document.querySelector('.project-info');
        const changeBtn = elements.changeProjectBtn;
        if (!projectNameEl) return;

        try {
            const projects = await API.getProjects();
            const list = Array.isArray(projects) ? projects : [];
            appState.availableProjects = list;
            renderProjectDropdown(list);

            // Check if current project still exists
            const currentStillExists = list.some(p => normalizeProjectId(p) === appState.currentProject);
            
            if (list.length === 0 || !currentStillExists) {
                appState.currentProject = null;
                projectNameEl.textContent = '⚠️ No project selected';
                projectNameEl.classList.add('muted');
                if (projectInfoEl) {
                    projectInfoEl.classList.add('no-project');
                }
                if (changeBtn) {
                    changeBtn.title = 'Select project';
                    changeBtn.onclick = (e) => {
                        e.stopPropagation();
                        toggleProjectDropdown();
                    };
                }
            } else {
                const current = list.find(p => normalizeProjectId(p) === appState.currentProject) || list[0];
                if (current) {
                    const currentId = normalizeProjectId(current);
                    appState.currentProject = currentId;
                    projectNameEl.textContent = current?.name || 'Unnamed';
                    syncProjectSelection(currentId);
                }
                projectNameEl.classList.remove('muted');
                if (projectInfoEl) {
                    projectInfoEl.classList.remove('no-project');
                }
                if (changeBtn) {
                    changeBtn.title = 'Change project';
                    changeBtn.onclick = (e) => {
                        e.stopPropagation();
                        toggleProjectDropdown();
                    };
                }
            }
            
            saveState();
        } catch (error) {
            console.error('Failed to refresh project info:', error);
        }
    }

    function renderProjectDropdown(list) {
        const dropdown = elements.projectDropdown;
        const dropdownList = elements.projectDropdownList;
        if (!dropdown || !dropdownList) return;

        if (!list || list.length === 0) {
            dropdownList.innerHTML = '<div class="project-dropdown-item">No projects</div>';
            return;
        }

        dropdownList.innerHTML = list.map(project => {
            const name = project?.name || 'Unnamed';
            const type = project?.type || 'generic';
            const projectId = normalizeProjectId(project);
            const active = projectId === appState.currentProject ? 'active' : '';
            return `
                <div class="project-dropdown-item ${active}" data-project-id="${projectId}">
                    <span>${name}</span>
                    <span class="muted">${type}</span>
                </div>
            `;
        }).join('');

        dropdownList.querySelectorAll('.project-dropdown-item').forEach(item => {
            item.addEventListener('click', () => {
                const projectId = item.getAttribute('data-project-id');
                const project = list.find(p => normalizeProjectId(p) === projectId);
                if (projectId && project) {
                    appState.currentProject = projectId;
                    elements.currentProjectName.textContent = project.name || 'Unnamed';
                    document.querySelector('.project-info')?.classList.remove('no-project');
                    syncProjectSelection(projectId);
                    saveState();
                    closeProjectDropdown();
                    // Optional: switch to projects view
                    // switchView('projects');
                    window.showNotification(`📁 Project selected: ${project.name}`, 'success');
                    document.dispatchEvent(new CustomEvent('project-selected', { detail: { projectId } }));
                }
            });
        });
    }

    function toggleProjectDropdown() {
        const dropdown = elements.projectDropdown;
        if (!dropdown) return;
        dropdown.classList.toggle('open');
    }

    function closeProjectDropdown() {
        const dropdown = elements.projectDropdown;
        if (dropdown) dropdown.classList.remove('open');
    }

    async function refreshSystemStatus() {
        const ramEl = elements.ramStatus;
        const ollamaEl = elements.ollamaStatus;
        const networkEl = elements.networkStatus;

        try {
            const health = await API.getHealth();
            if (health?.memory && ramEl) {
                const used = health.memory.used_gb;
                const total = health.memory.total_gb;
                ramEl.querySelector('span').textContent = `RAM: ${used}/${total} GB`;
            }

            if (ollamaEl) {
                const ollamaStatus = health?.services?.ollama === 'running' ? 'Running' : 'Unavailable';
                ollamaEl.querySelector('span').textContent = `Ollama: ${ollamaStatus}`;
            }

            if (networkEl) {
                const online = health?.status === 'ok';
                networkEl.querySelector('span').textContent = online ? 'Online' : 'Offline';
                networkEl.classList.toggle('offline', !online);
                const icon = networkEl.querySelector('i');
                if (icon) {
                    icon.className = online ? 'fas fa-wifi' : 'fas fa-wifi-slash';
                }
            }
        } catch (error) {
            if (networkEl) {
                networkEl.querySelector('span').textContent = 'Offline';
                networkEl.classList.add('offline');
            }
        }
    }

    async function refreshNavCounts() {
        try {
            const [projects, workflows, goals] = await Promise.all([
                API.getProjects(),
                API.getWorkflows(),
                API.getGoals()
            ]);

            if (elements.projectsBadge) {
                const count = Array.isArray(projects) ? projects.length : 0;
                elements.projectsBadge.textContent = `${count}`;
            }

            if (elements.workflowsBadge) {
                const count = Array.isArray(workflows) ? workflows.length : 0;
                elements.workflowsBadge.textContent = `${count}`;
            }

            if (elements.goalsBadge) {
                const count = Array.isArray(goals) ? goals.length : 0;
                elements.goalsBadge.textContent = `${count}`;
            }
        } catch (error) {
            console.error('Failed to refresh nav counts:', error);
        }
    }

    function updateSessionStatus(status) {
        appState.sessionStatus = status;
        
        const indicator = elements.sessionStatus;
        if (!indicator) return;
        
        indicator.className = `status-indicator ${status}`;
        indicator.querySelector('span').textContent = `Session: ${status.charAt(0).toUpperCase() + status.slice(1)}`;
        
        // Update color based on status
        const dot = indicator.querySelector('.status-dot');
        if (dot) {
            dot.style.background = {
                idle: 'var(--text-tertiary)',
                planning: 'var(--warning)',
                executing: 'var(--accent)',
                autonomous: 'var(--secondary)'
            }[status];
        }
    }

    function updateVoiceModeUI() {
        const voiceModeElement = elements.voiceMode;
        if (!voiceModeElement) return;
        
        const icon = voiceModeElement.querySelector('i');
        const text = voiceModeElement.querySelector('span');
        
        if (appState.voiceMode === 'whisper') {
            icon.className = 'fas fa-volume-down';
            text.textContent = 'Voice: Whisper';
        } else {
            icon.className = 'fas fa-microphone';
            text.textContent = 'Voice: Normal';
        }
    }

    // ===== Modal Management =====
    function showModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.classList.add('active');
            appState.activeModals.push(modalId);
            document.body.style.overflow = 'hidden';
        }
    }

    function hideModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.classList.remove('active');
            appState.activeModals = appState.activeModals.filter(id => id !== modalId);
            document.body.style.overflow = '';
        }
    }

    // ===== Settings & Help =====
    function showSettings() {
        // Create settings modal
        const modalContent = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3>Settings</h3>
                    <button class="btn-icon close-modal">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div class="settings-section">
                        <h4>General</h4>
                        <div class="setting-item">
                            <label>
                                <input type="checkbox" id="autoConfirm" checked>
                                Auto-confirm low-risk actions
                            </label>
                        </div>
                        <div class="setting-item">
                            <label>
                                <input type="checkbox" id="showThoughts" checked>
                                Show AI thought stream
                            </label>
                        </div>
                    </div>
                    <div class="settings-section">
                        <h4>Local AI</h4>
                        <div class="setting-item">
                            <label>Ollama Model</label>
                            <select id="ollamaModel">
                                <option>mistral</option>
                                <option>llama2</option>
                                <option>codellama</option>
                            </select>
                        </div>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-outline close-modal">Cancel</button>
                    <button class="btn btn-primary" id="saveSettings">Save Changes</button>
                </div>
            </div>
        `;
        
        showCustomModal(modalContent);
    }

    function showHelp() {
        const modalContent = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3>VAL Assistant Help</h3>
                    <button class="btn-icon close-modal">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div class="help-section">
                        <h4>🎯 Getting Started</h4>
                        <p>VAL is a local-first AI assistant that helps you manage projects and automate workflows.</p>
                        <p>Start by typing commands in natural language in the Command Console.</p>
                    </div>
                    <div class="help-section">
                        <h4>🔧 Common Commands</h4>
                        <ul>
                            <li><code>create react project with typescript</code></li>
                            <li><code>install dependencies</code></li>
                            <li><code>run project</code></li>
                            <li><code>explain app.js</code></li>
                            <li><code>check health</code></li>
                        </ul>
                    </div>
                    <div class="help-section">
                        <h4>⌨️ Keyboard Shortcuts</h4>
                        <ul>
                            <li><kbd>Ctrl/Cmd + K</kbd> - Focus command input</li>
                            <li><kbd>Ctrl/Cmd + U</kbd> - Undo timeline</li>
                            <li><kbd>Ctrl/Cmd + Z</kbd> - Undo last action</li>
                            <li><kbd>Ctrl/Cmd + Shift + Z</kbd> - Undo 3 actions</li>
                            <li><kbd>Esc</kbd> - Close modals</li>
                        </ul>
                    </div>
                </div>
            </div>
        `;
        
        showCustomModal(modalContent);
    }

    function showCustomModal(content) {
        const modal = document.createElement('div');
        modal.className = 'modal active';
        modal.innerHTML = content;
        
        document.body.appendChild(modal);
        
        // Add close handlers
        modal.addEventListener('click', function(e) {
            if (e.target === this || e.target.closest('.close-modal')) {
                this.remove();
                document.body.style.overflow = '';
            }
        });
        
        // Save settings handler
        const saveBtn = modal.querySelector('#saveSettings');
        if (saveBtn) {
            saveBtn.addEventListener('click', function() {
                // Save settings logic here
                showNotification('Settings saved', 'success');
                modal.remove();
                document.body.style.overflow = '';
            });
        }
        
        document.body.style.overflow = 'hidden';
    }

    // ===== Notifications =====
    function showNotification(message, type = 'info') {
        // Remove existing notification
        const existing = document.querySelector('.notification');
        if (existing) existing.remove();
        
        // Create notification
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <div class="notification-content">
                <i class="fas fa-${getNotificationIcon(type)}"></i>
                <span>${message}</span>
            </div>
            <button class="btn-icon-xs close-notification">
                <i class="fas fa-times"></i>
            </button>
        `;
        
        document.body.appendChild(notification);
        
        // Add styles if not present
        if (!document.querySelector('#notification-styles')) {
            const style = document.createElement('style');
            style.id = 'notification-styles';
            style.textContent = `
                .notification {
                    position: fixed;
                    top: 80px;
                    right: 20px;
                    background: var(--bg-card);
                    border: 1px solid var(--border-color);
                    border-radius: var(--radius);
                    padding: var(--space-3) var(--space-4);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: var(--space-3);
                    min-width: 300px;
                    max-width: 400px;
                    z-index: var(--z-toast);
                    animation: slideInRight 300ms ease-out;
                    box-shadow: var(--shadow-lg);
                }
                .notification-info {
                    border-left: 4px solid var(--info);
                }
                .notification-success {
                    border-left: 4px solid var(--success);
                }
                .notification-warning {
                    border-left: 4px solid var(--warning);
                }
                .notification-error {
                    border-left: 4px solid var(--error);
                }
                .notification-content {
                    display: flex;
                    align-items: center;
                    gap: var(--space-3);
                    flex: 1;
                }
                .close-notification {
                    margin-left: auto;
                }
                @keyframes slideInRight {
                    from { transform: translateX(100%); opacity: 0; }
                    to { transform: translateX(0); opacity: 1; }
                }
            `;
            document.head.appendChild(style);
        }
        
        // Auto-remove after 5 seconds
        setTimeout(() => {
            notification.style.animation = 'slideOutRight 300ms ease-out';
            setTimeout(() => notification.remove(), 300);
        }, 5000);
        
        // Close button
        notification.querySelector('.close-notification').addEventListener('click', () => {
            notification.remove();
        });
    }

    function getNotificationIcon(type) {
        const icons = {
            info: 'info-circle',
            success: 'check-circle',
            warning: 'exclamation-triangle',
            error: 'exclamation-circle'
        };
        return icons[type] || 'info-circle';
    }

    // ===== Data Simulation =====
    function simulateLiveData() {
        // Simulate thought stream updates
        setInterval(() => {
            if (appState.currentView !== 'logs') return;
            if (Math.random() > 0.7) {
                const messages = [
                    { type: 'info', text: 'Checking project dependencies for updates...' },
                    { type: 'decision', text: 'Selected Vite for faster dev startup time.' },
                    { type: 'warning', text: 'Potential conflict in package versions detected.' }
                ];
                const msg = messages[Math.floor(Math.random() * messages.length)];
                addThoughtMessage(msg.type, msg.text);
            }
        }, 10000);
        
        // Simulate system status changes
        setInterval(() => {
            if (Math.random() > 0.8) {
                const statuses = ['idle', 'planning', 'executing'];
                const newStatus = statuses[Math.floor(Math.random() * statuses.length)];
                updateSessionStatus(newStatus);
            }
        }, 15000);
    }

    function addThoughtMessage(type, text) {
        const container = document.querySelector('.thought-messages');
        if (!container) return;
        const time = new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'});
        const div = document.createElement('div');
        div.className = `thought-message ${type}`;
        div.innerHTML = `
            <div class="thought-timestamp">${time}</div>
            <div class="thought-content">
                <div class="thought-header"><span class="thought-type">${type.charAt(0).toUpperCase() + type.slice(1)}</span></div>
                <p>${text}</p>
            </div>
        `;
        container.appendChild(div);
        container.scrollTop = container.scrollHeight;
    }

    function addLogEntry(status, action, duration) {
        const container = document.querySelector('.log-entries');
        if (!container) return;
        const time = new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
        const div = document.createElement('div');
        div.className = `log-entry ${status}`;
        div.innerHTML = `
            <div class="log-time">${time}</div>
            <div class="log-action">${action}</div>
            <div class="log-duration">${duration}</div>
        `;
        container.appendChild(div);
        container.scrollTop = container.scrollHeight;
    }

    // ===== State Management =====
    function loadState() {
        // Load from localStorage
        const savedState = localStorage.getItem('valAppState');
        if (savedState) {
            const parsed = JSON.parse(savedState);
            Object.assign(appState, parsed);
        }
        
        // Load command history
        const savedHistory = localStorage.getItem('commandHistory');
        if (savedHistory) {
            appState.commandHistory = JSON.parse(savedHistory);
        }
        
        // Load undo history
        const savedUndo = localStorage.getItem('undoHistory');
        if (savedUndo) {
            appState.undoHistory = JSON.parse(savedUndo);
        }
    }

    function saveState() {
        // Save to localStorage
        localStorage.setItem('valAppState', JSON.stringify({
            sessionStatus: appState.sessionStatus,
            voiceMode: appState.voiceMode,
            currentProject: appState.currentProject
        }));
        
        localStorage.setItem('commandHistory', JSON.stringify(appState.commandHistory));
        localStorage.setItem('undoHistory', JSON.stringify(appState.undoHistory));
    }

    // ===== Export to Global Scope =====
    window.switchView = switchView;

    // ===== Initialize =====
    init();
});