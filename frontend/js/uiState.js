/**
 * VAL - UI State Manager
 * Controls all UI elements based on command session state
 */

// ===== UI STATE MACHINE =====
const UI_STATES = {
    IDLE: 'idle',
    PLANNING: 'planning',
    PLANNED: 'planned',
    SIMULATING: 'simulating',
    SIMULATED: 'simulated',
    EXECUTING: 'executing',
    EXECUTED: 'executed',
    FAILED: 'failed'
};

class UIStateManager {
    constructor() {
        this.currentState = UI_STATES.IDLE;
        this.elements = this.cacheElements();
    }
    
    cacheElements() {
        return {
            // Input
            commandInput: document.getElementById('commandInput'),
            executeBtn: document.getElementById('executeCommand'),
            
            // Phase tabs
            phaseTabs: document.querySelectorAll('.phase-tab'),
            planTab: document.querySelector('[data-phase="plan"]'),
            simulateTab: document.querySelector('[data-phase="simulate"]'),
            executeTab: document.querySelector('[data-phase="execute"]'),
            
            // Phase panels
            planPanel: document.getElementById('planPanel'),
            simulatePanel: document.getElementById('simulatePanel'),
            executePanel: document.getElementById('executePanel'),
            
            // Plan phase buttons
            cancelPlanBtn: document.getElementById('cancelPlanBtn'),
            proceedToSimulateBtn: document.getElementById('proceedToSimulateBtn'),
            
            // Simulate phase buttons
            backToPlanBtn: document.getElementById('backToPlanBtn'),
            proceedToExecuteBtn: document.getElementById('proceedToExecuteBtn'),
            
            // Execute phase buttons
            undoExecutionBtn: document.getElementById('undoExecutionBtn'),
            openProjectBtn: document.getElementById('openProjectBtn'),
            newCommandBtn: document.getElementById('newCommandBtn'),
            
            // Content containers
            planSummary: document.getElementById('planSummary'),
            planNotes: document.getElementById('planNotes'),
            planFilesList: document.getElementById('planFilesList'),
            
            simulateTree: document.getElementById('simulateTree'),
            simulatePreview: document.getElementById('simulatePreview'),
            simulateActionsList: document.getElementById('simulateActionsList'),
            simulateRiskBadge: document.getElementById('simulateRiskBadge'),
            
            executeSteps: document.getElementById('executeSteps')
        };
    }
    
    setState(newState) {
        console.log(`UI State: ${this.currentState} → ${newState}`);
        this.currentState = newState;
        this.render();
    }
    
    render() {
        switch (this.currentState) {
            case UI_STATES.IDLE:
                this.renderIdle();
                break;
            case UI_STATES.PLANNING:
                this.renderPlanning();
                break;
            case UI_STATES.PLANNED:
                this.renderPlanned();
                break;
            case UI_STATES.SIMULATING:
                this.renderSimulating();
                break;
            case UI_STATES.SIMULATED:
                this.renderSimulated();
                break;
            case UI_STATES.EXECUTING:
                this.renderExecuting();
                break;
            case UI_STATES.EXECUTED:
                this.renderExecuted();
                break;
            case UI_STATES.FAILED:
                this.renderFailed();
                break;
        }
    }
    
    // ===== STATE RENDERERS =====
    
    renderIdle() {
        // Enable input
        this.setEnabled(this.elements.commandInput, true);
        this.setEnabled(this.elements.executeBtn, true);
        
        // Disable all phase navigation
        this.setEnabled(this.elements.proceedToSimulateBtn, false);
        this.setEnabled(this.elements.proceedToExecuteBtn, false);
        this.setEnabled(this.elements.undoExecutionBtn, false);
        this.setEnabled(this.elements.openProjectBtn, false);
        this.setEnabled(this.elements.newCommandBtn, false);
        
        // Show plan panel by default
        this.switchPanel('plan');
        
        // Clear content
        this.elements.planSummary.innerHTML = '<p class="muted">Enter a command to see the AI plan...</p>';
        this.elements.planFilesList.innerHTML = '<p class="muted">No files generated yet</p>';
    }
    
    renderPlanning() {
        // Lock input
        this.setEnabled(this.elements.commandInput, false);
        this.setEnabled(this.elements.executeBtn, false);
        
        // Disable all buttons
        this.disableAllButtons();
        
        // Show loading in plan panel
        this.switchPanel('plan');
        this.elements.planSummary.innerHTML = `
            <div class="loading-state">
                <div class="spinner"></div>
                <p>🤖 AI is thinking...</p>
                <p class="muted">Analyzing command and generating plan...</p>
            </div>
        `;
    }
    
    renderPlanned() {
        // Input stays locked
        this.setEnabled(this.elements.commandInput, false);
        this.setEnabled(this.elements.executeBtn, false);
        
        // Enable simulate button
        this.setEnabled(this.elements.proceedToSimulateBtn, true);
        this.setEnabled(this.elements.cancelPlanBtn, true);
        
        // Stay on plan panel
        this.switchPanel('plan');
        
        // Activate plan tab
        this.activateTab('plan');
    }
    
    renderSimulating() {
        this.disableAllButtons();
        
        // Show loading in simulate panel
        this.switchPanel('simulate');
        this.elements.simulateTree.innerHTML = `
            <div class="loading-state">
                <div class="spinner"></div>
                <p>🔍 Simulating filesystem changes...</p>
            </div>
        `;
    }
    
    renderSimulated() {
        // Enable execute button
        this.setEnabled(this.elements.proceedToExecuteBtn, true);
        this.setEnabled(this.elements.backToPlanBtn, true);
        
        // Stay on simulate panel
        this.switchPanel('simulate');
        
        // Activate simulate tab
        this.activateTab('simulate');
    }
    
    renderExecuting() {
        this.disableAllButtons();
        
        // Show loading in execute panel
        this.switchPanel('execute');
        this.elements.executeSteps.innerHTML = `
            <div class="loading-state">
                <div class="spinner"></div>
                <p>▶️ Executing...</p>
                <p class="muted">Real-time actions will appear here...</p>
            </div>
        `;
        
        // Activate execute tab
        this.activateTab('execute');
    }
    
    renderExecuted() {
        // Enable post-execution buttons
        const session = window.sessionManager?.getActiveSession();
        const hasUndo = session && session.undoStack && session.undoStack.length > 0;
        
        this.setEnabled(this.elements.undoExecutionBtn, hasUndo);
        this.setEnabled(this.elements.openProjectBtn, true);
        this.setEnabled(this.elements.newCommandBtn, true);
        
        // Show buttons
        this.setVisible(this.elements.undoExecutionBtn, hasUndo);
        this.setVisible(this.elements.openProjectBtn, true);
        this.setVisible(this.elements.newCommandBtn, true);
        
        // Stay on execute panel
        this.switchPanel('execute');
    }
    
    renderFailed() {
        // Enable retry options
        this.setEnabled(this.elements.newCommandBtn, true);
        this.setVisible(this.elements.newCommandBtn, true);
        
        // Show error state
        this.switchPanel('execute');
        
        const session = window.sessionManager?.getActiveSession();
        const errorMsg = session?.errors?.[session.errors.length - 1]?.message || 'Unknown error';
        
        this.elements.executeSteps.innerHTML = `
            <div class="error-state">
                <div class="error-icon">
                    <i class="fas fa-exclamation-circle"></i>
                </div>
                <h3>❌ Execution Failed</h3>
                <p class="error-message">${errorMsg}</p>
                <div class="error-actions">
                    <button class="btn btn-outline" onclick="handleRetry()">
                        <i class="fas fa-redo"></i> Retry
                    </button>
                </div>
            </div>
        `;
    }
    
    // ===== HELPER METHODS =====
    
    switchPanel(panelName) {
        // Hide all panels
        this.elements.planPanel?.classList.remove('active');
        this.elements.simulatePanel?.classList.remove('active');
        this.elements.executePanel?.classList.remove('active');
        
        // Show target panel
        const panel = document.getElementById(`${panelName}Panel`);
        if (panel) {
            panel.classList.add('active');
        }
    }
    
    activateTab(tabName) {
        // Deactivate all tabs
        this.elements.phaseTabs?.forEach(tab => tab.classList.remove('active'));
        
        // Activate target tab
        const tab = document.querySelector(`[data-phase="${tabName}"]`);
        if (tab) {
            tab.classList.add('active');
        }
    }
    
    setEnabled(element, enabled) {
        if (!element) return;
        
        if (enabled) {
            element.removeAttribute('disabled');
            element.classList.remove('disabled');
        } else {
            element.setAttribute('disabled', 'true');
            element.classList.add('disabled');
        }
    }
    
    setVisible(element, visible) {
        if (!element) return;
        element.style.display = visible ? '' : 'none';
    }
    
    disableAllButtons() {
        this.setEnabled(this.elements.proceedToSimulateBtn, false);
        this.setEnabled(this.elements.cancelPlanBtn, false);
        this.setEnabled(this.elements.backToPlanBtn, false);
        this.setEnabled(this.elements.proceedToExecuteBtn, false);
        this.setEnabled(this.elements.undoExecutionBtn, false);
        this.setEnabled(this.elements.openProjectBtn, false);
        this.setEnabled(this.elements.newCommandBtn, false);
    }
}

// ===== GLOBAL INSTANCE =====
window.uiStateManager = new UIStateManager();

// ===== GLOBAL FUNCTION FOR STATE CHANGES =====
window.setUIState = function(state) {
    window.uiStateManager?.setState(state);
};

// ===== ADD SPINNER CSS IF NOT EXISTS =====
if (!document.querySelector('#spinner-styles')) {
    const style = document.createElement('style');
    style.id = 'spinner-styles';
    style.textContent = `
        .loading-state {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 3rem;
            text-align: center;
        }
        
        .spinner {
            width: 48px;
            height: 48px;
            border: 4px solid rgba(99, 102, 241, 0.1);
            border-top-color: #6366f1;
            border-radius: 50%;
            animation: spin 1s linear infinite;
            margin-bottom: 1rem;
        }
        
        @keyframes spin {
            to { transform: rotate(360deg); }
        }
        
        .loading-state p {
            margin: 0.5rem 0;
        }
        
        .error-state {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 3rem;
            text-align: center;
        }
        
        .error-icon {
            font-size: 3rem;
            color: var(--error, #ef4444);
            margin-bottom: 1rem;
        }
        
        .error-message {
            color: var(--text-secondary);
            margin: 1rem 0 2rem 0;
            max-width: 500px;
        }
        
        .error-actions {
            display: flex;
            gap: 1rem;
        }
        
        button.disabled,
        button[disabled] {
            opacity: 0.5;
            cursor: not-allowed;
            pointer-events: none;
        }
    `;
    document.head.appendChild(style);
}
