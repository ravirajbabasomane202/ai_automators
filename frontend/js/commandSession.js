/**
 * VAL - Command Session Manager
 * Single source of truth for command lifecycle
 */

// ===== COMMAND SESSION (Single Source of Truth) =====
class CommandSession {
    constructor(rawCommand) {
        this.id = `cmd_${Date.now()}`;
        this.rawCommand = rawCommand;
        this.createdAt = new Date().toISOString();
        
        // State machine
        this.status = 'idle'; // idle, planning, planned, simulating, simulated, executing, executed, undone, failed
        this.confidence = 0;
        
        // Lifecycle data
        this.intent = {};
        this.plan = null;
        this.simulation = null;
        this.execution = null;
        
        // Undo & context
        this.undoStack = [];
        this.project = null;
        this.errors = [];
    }
    
    // State transitions
    startPlanning() {
        this.status = 'planning';
        this.updateUI();
    }
    
    completePlanning(planData) {
        this.plan = planData;
        this.confidence = planData.confidence || 0;
        this.status = 'planned';
        this.updateUI();
    }
    
    startSimulating() {
        this.status = 'simulating';
        this.updateUI();
    }
    
    completeSimulating(simulationData) {
        this.simulation = simulationData;
        this.status = 'simulated';
        this.updateUI();
    }
    
    startExecuting() {
        this.status = 'executing';
        this.updateUI();
    }
    
    completeExecuting(executionData) {
        this.execution = executionData;
        this.undoStack = executionData.undoStack || [];
        this.project = executionData.project || null;
        this.status = 'executed';
        this.updateUI();
    }
    
    fail(error) {
        this.errors.push({
            timestamp: new Date().toISOString(),
            message: error.message || error,
            phase: this.status
        });
        this.status = 'failed';
        this.updateUI();
    }
    
    reset() {
        this.status = 'idle';
        this.plan = null;
        this.simulation = null;
        this.execution = null;
        this.undoStack = [];
        this.project = null;
        this.errors = [];
        this.updateUI();
    }
    
    updateUI() {
        if (window.setUIState) {
            window.setUIState(this.status);
        }
    }
    
    // Serialization
    toJSON() {
        return {
            id: this.id,
            rawCommand: this.rawCommand,
            createdAt: this.createdAt,
            status: this.status,
            confidence: this.confidence,
            intent: this.intent,
            plan: this.plan,
            simulation: this.simulation,
            execution: this.execution,
            undoStack: this.undoStack,
            project: this.project,
            errors: this.errors
        };
    }
}

// ===== PLAN DATA STRUCTURE =====
class PlanData {
    constructor() {
        this.confidence = 0;
        this.summary = '';
        this.intent = {};
        this.artifacts = []; // { id, type, path, content, lines, language, description }
        this.notes = [];
    }
    
    addArtifact(type, path, content = '', metadata = {}) {
        const artifact = {
            id: `artifact_${this.artifacts.length + 1}`,
            type, // 'file' or 'folder'
            path,
            content,
            lines: content ? content.split('\n').length : 0,
            language: metadata.language || this.detectLanguage(path),
            description: metadata.description || ''
        };
        this.artifacts.push(artifact);
        return artifact;
    }
    
    detectLanguage(path) {
        const ext = path.split('.').pop();
        const langMap = {
            'py': 'python',
            'js': 'javascript',
            'ts': 'typescript',
            'html': 'html',
            'css': 'css',
            'json': 'json',
            'md': 'markdown'
        };
        return langMap[ext] || 'text';
    }
    
    getFolders() {
        return this.artifacts
            .filter(a => a.type === 'folder')
            .map(a => a.path);
    }
    
    getFiles() {
        return this.artifacts.filter(a => a.type === 'file');
    }
}

// ===== SIMULATION DATA STRUCTURE =====
class SimulationData {
    constructor() {
        this.tree = {};
        this.actions = []; // { id, type, path, exists, overwrite, lines }
        this.conflicts = [];
        this.file_previews = {};
        this.risk = {
            level: 'low', // low, medium, high
            reason: ''
        };
    }
    
    buildTreeFromArtifacts(artifacts) {
        const tree = {};
        
        artifacts.forEach(artifact => {
            const parts = artifact.path.split('/').filter(p => p);
            let current = tree;
            
            parts.forEach((part, idx) => {
                if (idx === parts.length - 1) {
                    // Leaf node (file or folder)
                    current[part] = {
                        type: artifact.type,
                        status: 'new',
                        artifactId: artifact.id
                    };
                } else {
                    // Intermediate folder
                    if (!current[part]) {
                        current[part] = {
                            type: 'folder',
                            children: {}
                        };
                    }
                    current = current[part].children || (current[part].children = {});
                }
            });
        });
        
        this.tree = tree;
        return tree;
    }
    
    addAction(type, path, metadata = {}) {
        const action = {
            id: `action_${this.actions.length + 1}`,
            type, // mkdir, write_file, update_file, delete_file
            path,
            exists: metadata.exists || false,
            overwrite: metadata.overwrite || false,
            lines: metadata.lines || 0,
            ...metadata
        };
        this.actions.push(action);
        return action;
    }
    
    calculateRisk() {
        let riskScore = 0;
        
        // Check for overwrites
        const overwrites = this.actions.filter(a => a.overwrite);
        if (overwrites.length > 0) riskScore += 2;
        
        // Check for deletes
        const deletes = this.actions.filter(a => a.type === 'delete_file');
        if (deletes.length > 0) riskScore += 3;
        
        // Check for large operations
        if (this.actions.length > 20) riskScore += 1;
        
        if (riskScore === 0) {
            this.risk = { level: 'low', reason: 'No overwrites or deletes' };
        } else if (riskScore < 3) {
            this.risk = { level: 'medium', reason: `${overwrites.length} file(s) will be overwritten` };
        } else {
            this.risk = { level: 'high', reason: 'Destructive operations detected' };
        }
        
        return this.risk;
    }
}

// ===== EXECUTION DATA STRUCTURE =====
class ExecutionData {
    constructor() {
        this.startedAt = null;
        this.finishedAt = null;
        this.steps = []; // { id, actionId, type, path, status, message }
        this.undoStack = [];
        this.result = {
            filesCreated: 0,
            foldersCreated: 0,
            filesUpdated: 0
        };
        this.project = null;
    }
    
    start() {
        this.startedAt = new Date().toISOString();
    }
    
    finish() {
        this.finishedAt = new Date().toISOString();
    }
    
    addStep(actionId, type, path, status, message = '') {
        const step = {
            id: `step_${this.steps.length + 1}`,
            actionId,
            type,
            path,
            status, // success, error, skipped
            message: message || `${type} ${path}`,
            timestamp: new Date().toISOString()
        };
        this.steps.push(step);
        
        // Update result counters
        if (status === 'success') {
            if (type === 'mkdir') this.result.foldersCreated++;
            if (type === 'write_file') this.result.filesCreated++;
            if (type === 'update_file') this.result.filesUpdated++;
        }
        
        return step;
    }
    
    addUndo(type, path, metadata = {}) {
        this.undoStack.push({
            type, // delete_file, rmdir, restore_file
            path,
            ...metadata
        });
    }
}

// ===== COMMAND SESSION MANAGER =====
class CommandSessionManager {
    constructor() {
        this.activeSession = null;
        this.sessions = {}; // sessionId -> CommandSession
    }
    
    createSession(rawCommand) {
        const session = new CommandSession(rawCommand);
        this.activeSession = session;
        this.sessions[session.id] = session;
        return session;
    }
    
    getSession(sessionId) {
        return this.sessions[sessionId];
    }
    
    getActiveSession() {
        return this.activeSession;
    }
    
    clearActiveSession() {
        this.activeSession = null;
    }
    
    // State-based actions
    async planCommand(rawCommand, projectId) {
        const session = this.createSession(rawCommand);
        session.startPlanning();
        session.projectId = projectId; // Store project context (NEW!)
        
        try {
            // Call backend to extract intent
            // PASS project_id along (NEW!)
            const intent = await API.extractIntent(rawCommand, projectId);
            session.intent = intent;
            
            // Generate plan from intent
            const plan = this.generatePlanFromIntent(intent, rawCommand);
            session.completePlanning(plan);
            
            return session;
        } catch (error) {
            session.fail(error);
            throw error;
        }
    }
    
    async simulateCommand(sessionId) {
        const session = this.getSession(sessionId);
        if (!session || session.status !== 'planned') {
            throw new Error('Invalid session state for simulation');
        }
        
        session.startSimulating();
        
        try {
            const simulation = this.generateSimulationFromPlan(session.plan);
            session.completeSimulating(simulation);
            return session;
        } catch (error) {
            session.fail(error);
            throw error;
        }
    }
    
    async executeCommand(sessionId) {
        const session = this.getSession(sessionId);
        if (!session || session.status !== 'simulated') {
            throw new Error('Invalid session state for execution');
        }
        
        session.startExecuting();
        
        try {
            const execution = await this.performExecution(session);
            session.completeExecuting(execution);
            
            // Save to history on successful execution
            if (window.commandHistoryManager) {
                window.commandHistoryManager.addToHistory(session);
            }
            
            return session;
        } catch (error) {
            session.fail(error);
            
            // Save failed execution to history
            if (window.commandHistoryManager) {
                window.commandHistoryManager.addToHistory(session);
            }
            
            throw error;
        }
    }
    
    async undoCommand(sessionId) {
        const session = this.getSession(sessionId);
        if (!session || !session.undoStack || session.undoStack.length === 0) {
            throw new Error('Nothing to undo');
        }
        
        // Reverse undo stack
        for (let i = session.undoStack.length - 1; i >= 0; i--) {
            const undo = session.undoStack[i];
            await this.applyUndo(undo);
        }
        
        session.status = 'undone';
        session.updateUI();
        return session;
    }
    
    // Helper methods
    generatePlanFromIntent(intent, rawCommand) {
        console.log('📋 generatePlanFromIntent called:', { intent, rawCommand });
        
        // Route edit_file/improve_code/refactor to AI editing flow, not project creation
        if (intent.action === 'edit_file' || intent.action === 'improve_code' || intent.action === 'refactor') {
            const instruction = intent.parameters?.description || intent.description || rawCommand;
            console.log('🎯 AI Edit Intent detected:', { action: intent.action, instruction });
            
            const plan = new PlanData();
            plan.confidence = intent.confidence || 0.85;
            plan.summary = intent.description || rawCommand;
            plan.intent = {
                action: intent.action,
                aiEdit: true,
                instruction: instruction
            };
            plan.notes = [`AI-assisted ${intent.action.replace('_', ' ')}`];
            // No artifacts - this will be handled by direct API call
            return plan;
        }

        const resolveFilePath = (intentData, commandText) => {
            const directPath = intentData?.parameters?.file_path
                || intentData?.parameters?.path
                || intentData?.params?.file_path
                || intentData?.params?.path;
            if (directPath) return directPath;

            const quotedMatch = commandText?.match(/['"]([^'"]+\.[a-zA-Z0-9]+)['"]/);
            if (quotedMatch?.[1]) return quotedMatch[1];

            const bareMatch = commandText?.match(/(^|\s)([^\s]+\.[a-zA-Z0-9]+)(\s|$)/);
            return bareMatch?.[2] || null;
        };

        const resolveFunctionName = (commandText) => {
            const fnMatch = commandText?.match(/function\s+name\s+([A-Za-z_][\w]*)/i)
                || commandText?.match(/function\s+([A-Za-z_][\w]*)/i)
                || commandText?.match(/def\s+([A-Za-z_][\w]*)/i);
            return fnMatch?.[1] || 'myfunc';
        };

        const buildFilePreviewContent = (filePath, commandText) => {
            const ext = (filePath.split('.').pop() || '').toLowerCase();
            const fnName = resolveFunctionName(commandText);
            const isSubtraction = /subtraction|substraction|subtract|minus/i.test(commandText || '');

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
        };

        if (intent.action === 'create_file') {
            const plan = new PlanData();
            const description = intent.parameters?.description || intent.description || rawCommand;
            const filePath = resolveFilePath(intent, description) || 'new_file.txt';
            plan.confidence = intent.confidence || 0.8;
            plan.summary = intent.description || rawCommand || `Create file ${filePath}`;
            plan.intent = {
                action: 'create_file',
                filePath
            };
            plan.addArtifact('file', filePath, buildFilePreviewContent(filePath, description));
            plan.notes = [
                `Creating new file: ${filePath}`,
                'Generating initial function stub'
            ];
            return plan;
        }

        const plan = new PlanData();
        plan.confidence = intent.confidence || 0.85;
        plan.summary = intent.description || rawCommand;
        plan.intent = {
            projectType: intent.params?.project_type || 'generic',
            features: []
        };
        
        // Generate artifacts based on project type
        const projectType = intent.params?.project_type || 'flask';
        
        if (projectType === 'flask') {
            plan.addArtifact('folder', 'templates', '', { description: 'HTML templates' });
            plan.addArtifact('folder', 'static/css', '', { description: 'CSS files' });
            plan.addArtifact('folder', 'static/js', '', { description: 'JavaScript files' });
            
            const appContent = `from flask import Flask, render_template
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

@app.route('/')
def index():
    return render_template('index.html')

if __name__ == '__main__':
    app.run(debug=True)`;
            
            plan.addArtifact('file', 'app.py', appContent, { language: 'python' });
            plan.addArtifact('file', 'requirements.txt', 'flask==2.3.0\nflask-cors==4.0.0', { language: 'text' });
            plan.addArtifact('file', 'templates/index.html', '<html>\n  <body>\n    <h1>Hello Flask!</h1>\n  </body>\n</html>', { language: 'html' });
            
            plan.notes = [
                'Using Flask Blueprints pattern',
                'CORS enabled for API access',
                'SQLite for local development'
            ];
        } else if (projectType === 'react') {
            plan.addArtifact('folder', 'src', '', { description: 'Source files' });
            plan.addArtifact('folder', 'public', '', { description: 'Public assets' });
            
            const appContent = `export default function App() {
  return (
    <div className="App">
      <h1>Hello React!</h1>
    </div>
  );
}`;
            
            plan.addArtifact('file', 'src/App.jsx', appContent, { language: 'javascript' });
            plan.addArtifact('file', 'src/index.js', 'import React from "react";\nimport ReactDOM from "react-dom/client";', { language: 'javascript' });
            plan.addArtifact('file', 'package.json', '{\n  "name": "app",\n  "version": "1.0.0"\n}', { language: 'json' });
            
            plan.notes = [
                'Using Vite for fast development',
                'React 18+ with modern features',
                'ESLint configured'
            ];
        }
        
        return plan;
    }
    
    generateSimulationFromPlan(plan) {
        const simulation = new SimulationData();
        
        // Build tree
        simulation.buildTreeFromArtifacts(plan.artifacts);
        
        // Generate actions
        const folders = plan.artifacts.filter(a => a.type === 'folder');
        const files = plan.artifacts.filter(a => a.type === 'file');
        
        // Folder actions
        folders.forEach(folder => {
            simulation.addAction('mkdir', folder.path, { exists: false });
        });
        
        // File actions
        files.forEach(file => {
            simulation.addAction('write_file', file.path, {
                exists: false,
                lines: file.lines,
                content: file.content
            });
            if (file.content) {
                simulation.file_previews[file.path] = file.content;
            }
        });
        
        // Calculate risk
        simulation.calculateRisk();
        
        return simulation;
    }
    
    async performExecution(session) {
        const execution = new ExecutionData();
        execution.start();
        
        // Ensure project context is set in backend
        if (session.projectId) {
            try {
                await fetch(`/api/projects/select/${session.projectId}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' }
                });
            } catch (error) {
                execution.addStep('context', 'select_project', session.projectId, 'error', `Project selection failed: ${error.message}`);
            }
        }

        // Handle AI editing actions (edit_file, improve_code, refactor)
        if (session.plan?.intent?.aiEdit) {
            const instruction = session.plan.intent.instruction;
            const action = session.plan.intent.action;

            console.log('🚀 Executing AI edit:', { instruction, action, plan: session.plan });

            if (!instruction) {
                execution.addStep('ai_edit', 'error', 'no instruction', 'error', 'Instruction is missing from plan');
                execution.finish();
                return execution;
            }

            try {
                execution.addStep('ai_edit', action, instruction, 'pending', `Running AI ${action}...`);

                if (!session.projectId) {
                    execution.addStep('ai_edit', action, instruction, 'error', 'Project ID is missing for AI edit');
                    execution.finish();
                    return execution;
                }

                const activeFilePath = window.EDITOR_STATE?.currentFile || null;
                console.log('🧭 AI edit context:', {
                    projectId: session.projectId,
                    activeFilePath,
                    instruction
                });

                // Call the AI edit endpoint (it handles file detection from instruction)
                const response = await fetch('/api/ai/edit', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        project_id: session.projectId,
                        path: activeFilePath,
                        file_path: activeFilePath,
                        instruction: instruction
                    })
                });

                if (!response.ok) {
                    const errorData = await response.json();
                    execution.addStep('ai_edit', action, instruction, 'error', `AI operation failed: ${errorData.error || response.status}`);
                    execution.finish();
                    return execution;
                }

                const result = await response.json();
                console.log('✅ AI edit result received:', {
                    path: result.path,
                    hasOriginal: typeof result.original_content === 'string',
                    hasNew: typeof result.new_content === 'string',
                    originalSize: result.original_content?.length,
                    newSize: result.new_content?.length
                });
                execution.addStep('ai_edit', action, result.path, 'success', `AI generated changes for ${result.path}`);
                execution.result = result;

                // Ensure backend project context is selected before editor opens
                try {
                    await fetch(`/api/projects/select/${session.projectId}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' }
                    });
                    console.log('✅ Project context synced for editor');
                } catch (syncError) {
                    console.warn('Project context sync failed:', syncError);
                }
                
                // Auto-switch to editor view and show review panel
                setTimeout(() => {
                    // Switch to editor view if not already there
                    if (typeof window.switchView === 'function') {
                        window.switchView('editor');
                    }
                    
                    // Wait for view to load, then open review panel
                    setTimeout(async () => {
                        if (window.showDiffModal && typeof window.showDiffModal === 'function') {
                            console.log('🧾 Opening review panel for AI edit', {
                                path: result.path,
                                hasOriginal: typeof result.original_content === 'string',
                                hasNew: typeof result.new_content === 'string'
                            });
                            
                            // Set current file FIRST
                            if (window.EDITOR_STATE) {
                                window.EDITOR_STATE.currentFile = result.path;
                                console.log('✅ Set EDITOR_STATE.currentFile to:', result.path);
                            }
                            
                            // Load file tree (don't wait)
                            if (typeof window.loadFileTree === 'function') {
                                window.loadFileTree().catch(err => console.warn('loadFileTree failed:', err));
                            }
                            
                            // Open file and WAIT for it to complete
                            if (typeof window.openFile === 'function') {
                                try {
                                    await window.openFile(result.path);
                                    console.log('✅ openFile completed for:', result.path);
                                } catch (err) {
                                    console.warn('openFile failed:', err);
                                }
                            }
                            
                            // Store pending diff BEFORE showing modal
                            if (window.EDITOR_STATE) {
                                window.EDITOR_STATE.pendingDiff = {
                                    path: result.path,
                                    original: result.original_content,
                                    modified: result.new_content,
                                    instruction: result.instruction
                                };
                                console.log('✅ Stored pendingDiff');
                            }
                            
                            // NOW show the diff modal
                            console.log('🧾 About to call showDiffModal with currentFile:', window.EDITOR_STATE?.currentFile);
                            window.showDiffModal(result.original_content, result.new_content);
                        }
                        else {
                            console.warn('❌ showDiffModal not available');
                        }
                    }, 300);
                }, 100);
            } catch (error) {
                execution.addStep('ai_edit', 'error', instruction, 'error', `AI operation error: ${error.message}`);
            }

            execution.finish();
            return execution;
        }
        
        // Perform real filesystem operations via backend APIs
        for (const action of session.simulation.actions) {
            await this.sleep(150);
            
            try {
                if (action.type === 'mkdir') {
                    const response = await fetch('/api/project/folder/create', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ path: action.path })
                    });
                    
                    if (!response.ok) {
                        const errorData = await response.json();
                        execution.addStep(action.id, 'mkdir', action.path, 'error', `Folder create failed: ${errorData.error || response.status}`);
                    } else {
                        execution.addStep(action.id, 'mkdir', action.path, 'success', `Created folder: ${action.path}`);
                        execution.addUndo('undo_last', action.path, { actionType: 'mkdir' });
                    }
                } else if (action.type === 'write_file' || action.type === 'update_file') {
                    const response = await fetch('/api/project/file/write', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            path: action.path,
                            content: action.content || ''
                        })
                    });
                    
                    if (!response.ok) {
                        const errorData = await response.json();
                        execution.addStep(action.id, action.type, action.path, 'error', `File write failed: ${errorData.error || response.status}`);
                    } else {
                        const verb = action.type === 'update_file' ? 'Updated' : 'Created';
                        execution.addStep(action.id, action.type, action.path, 'success', `${verb} file: ${action.path}`);
                        execution.addUndo('undo_last', action.path, { actionType: action.type });
                    }
                } else {
                    execution.addStep(action.id, action.type, action.path, 'skipped', `Skipped unsupported action: ${action.type}`);
                }
            } catch (error) {
                execution.addStep(action.id, action.type, action.path, 'error', `Execution error: ${error.message}`);
            }
            
            // Notify UI of progress
            if (window.updateExecutionProgress) {
                window.updateExecutionProgress(execution);
            }
        }
        
        execution.finishedAt = new Date().toISOString();
        execution.completed = true;
        execution.undo_available = execution.undoStack.length > 0;
        
        // Set project context
        execution.project = {
            name: session.project?.name || 'active-project',
            rootPath: session.project?.rootPath || './projects',
            type: session.plan.intent.projectType,
            files: execution.result.filesCreated,
            folders: execution.result.foldersCreated,
            lastOpened: new Date().toISOString()
        };
        
        return execution;
    }
    
    async applyUndo(undo) {
        try {
            const response = await fetch('/api/undo/last', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || `Undo failed (${response.status})`);
            }
            
            return await response.json();
        } catch (error) {
            console.error(`Undo failed for ${undo.path}:`, error);
            throw error;
        }
    }
    
    /**
     * Repeat a command from history
     * Creates a new session with plan pre-filled
     * 
     * @param {Object} historyItem - History item from commandHistory
     * @returns {CommandSession} New session in 'planned' state
     */
    repeatCommand(historyItem) {
        if (!historyItem) {
            throw new Error('Cannot repeat: history item is null');
        }
        
        // Create new session
        const session = new CommandSession(historyItem.command);
        
        // Restore plan from history
        if (historyItem.plan) {
            const plan = new PlanData();
            plan.confidence = historyItem.plan.confidence;
            plan.summary = historyItem.plan.summary;
            plan.artifacts = historyItem.plan.artifacts;
            plan.notes = historyItem.plan.notes;
            plan.intent = historyItem.plan.intent || {};
            
            session.plan = plan;
            session.status = 'planned';
        }
        
        // Set as active session
            this.sessions[session.id] = session;
        this.activeSessionId = session.id;
        
        // Update UI to planned state
        if (window.setUIState) {
            window.setUIState('planned');
        }
        
        // Render plan UI
            if (typeof renderPlanPhase === 'function' && session.plan) {
                renderPlanPhase({
                    summary: session.plan.summary,
                    files: session.plan.getFiles(),
                    folders: session.plan.getFolders(),
                    notes: session.plan.notes,
                    confidence: session.plan.confidence
                });
            }
        
        // Set input value
        const input = document.getElementById('commandInput');
        if (input) {
            input.value = historyItem.command;
        }
        
        return session;
    }
    
    /**
     * Load history item in read-only mode
     * Displays the command results without allowing execution
     * 
     * @param {Object} historyItem - History item from commandHistory
     */
    loadHistoryItemReadOnly(historyItem) {
        if (!historyItem) {
            throw new Error('Cannot load: history item is null');
        }
        
        // Clear active session
        this.activeSessionId = null;
        
        // Set input value (read-only)
        const input = document.getElementById('commandInput');
        if (input) {
            input.value = historyItem.command;
            input.disabled = true;
        }
        
        // Determine which phase to show based on status
        let targetState = 'planned';
        if (historyItem.status === 'simulated') targetState = 'simulated';
        if (historyItem.status === 'executed') targetState = 'executed';
        if (historyItem.status === 'failed') targetState = 'failed';
        
        // Update UI state
        if (window.setUIState) {
            window.setUIState(targetState);
        }
        
        // Render plan if available
        if (historyItem.plan && typeof renderPlanPhase === 'function') {
            const artifacts = historyItem.plan.artifacts || [];
            const files = artifacts.filter(a => a.type === 'file');
            const folders = artifacts.filter(a => a.type === 'folder').map(a => a.path);
            renderPlanPhase({
                summary: historyItem.plan.summary,
                files,
                folders,
                notes: historyItem.plan.notes,
                confidence: historyItem.plan.confidence
            });
        }
        
        // Render simulation if available
        if (historyItem.simulation && typeof renderSimulatePhase === 'function') {
            renderSimulatePhase(historyItem.simulation);
        }
        
        // Render execution if available
        if (historyItem.executionMeta && typeof renderExecutePhase === 'function') {
            renderExecutePhase(historyItem.executionMeta);
        }
        
        // Show read-only badge
        this.showReadOnlyBadge();
        
        // Disable all action buttons
        this.disableActionButtons();
    }
    
    /**
     * Show read-only mode badge
     */
    showReadOnlyBadge() {
        // Remove existing badge
        const existing = document.querySelector('.history-readonly-badge');
        if (existing) existing.remove();
        
        const badge = document.createElement('div');
        badge.className = 'history-readonly-badge';
        badge.innerHTML = `
            <i class="fas fa-lock"></i>
            <span>Read-Only Mode</span>
            <button class="btn-icon-xs" onclick="window.sessionManager.exitReadOnlyMode()">
                <i class="fas fa-times"></i>
            </button>
        `;
        document.body.appendChild(badge);
    }
    
    /**
     * Exit read-only mode
     */
    exitReadOnlyMode() {
        // Remove badge
        const badge = document.querySelector('.history-readonly-badge');
        if (badge) badge.remove();
        
        // Clear active session
        this.clearActiveSession();
        
        // Re-enable input
        const input = document.getElementById('commandInput');
        if (input) {
            input.disabled = false;
            input.value = '';
            input.focus();
        }
        
        // Enable buttons
        this.enableActionButtons();
    }
    
    /**
     * Disable all action buttons (read-only mode)
     */
    disableActionButtons() {
        const buttons = [
            'proceedToSimulateBtn',
            'proceedToExecuteBtn',
            'executeCommand',
            'undoExecutionBtn'
        ];
        
        buttons.forEach(id => {
            const btn = document.getElementById(id);
            if (btn) btn.disabled = true;
        });
    }
    
    /**
     * Enable all action buttons
     */
    enableActionButtons() {
        const buttons = [
            'proceedToSimulateBtn',
            'proceedToExecuteBtn',
            'executeCommand',
            'undoExecutionBtn'
        ];
        
        buttons.forEach(id => {
            const btn = document.getElementById(id);
            if (btn) btn.disabled = false;
        });
    }
    
    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

// ===== GLOBAL INSTANCE =====
window.sessionManager = new CommandSessionManager();

// Export classes for use in other modules
window.CommandSession = CommandSession;
window.PlanData = PlanData;
window.SimulationData = SimulationData;
window.ExecutionData = ExecutionData;
