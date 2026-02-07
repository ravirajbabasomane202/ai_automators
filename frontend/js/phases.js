// VAL - Phase Rendering System (Plan → Simulate → Execute)

/**
 * Global command state machine
 */
window.commandState = {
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

/**
 * Switch to a specific phase and update UI
 */
function switchPhase(phaseName) {
    window.commandState.phase = phaseName;
    
    // Update phase tabs
    document.querySelectorAll('.phase-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.phase === phaseName);
    });
    
    // Update phase panels
    document.querySelectorAll('.phase-panel').forEach(panel => {
        panel.classList.remove('active');
    });
    document.getElementById(`${phaseName}Panel`)?.classList.add('active');
}

/**
 * Render PLAN phase with AI explanation and file list
 */
function renderPlanPhase(planData) {
    window.commandState.planData = planData;
    
    // Render summary
    const summaryEl = document.getElementById('planSummary');
    if (summaryEl) {
        summaryEl.innerHTML = `
            <div class="plan-summary-content">
                <p class="summary-text">${planData.summary || 'Analyzing command...'}</p>
                ${planData.confidence ? `
                    <div class="confidence-badge">
                        <i class="fas fa-brain"></i>
                        Confidence: ${Math.round(planData.confidence * 100)}%
                    </div>
                ` : ''}
            </div>
        `;
    }
    
    // Render notes
    const notesEl = document.getElementById('planNotes');
    if (notesEl) {
        if (planData.notes && planData.notes.length > 0) {
            notesEl.innerHTML = `
                <div class="notes-list">
                    <h4>📋 Plan Details</h4>
                    ${planData.notes.map(note => `
                        <div class="note-item">
                            <i class="fas fa-check-circle"></i>
                            <span>${note}</span>
                        </div>
                    `).join('')}
                </div>
            `;
        } else {
            notesEl.innerHTML = '';
        }
    }
    
    // Render files list
    const filesListEl = document.getElementById('planFilesList');
    if (filesListEl) {
        if (planData.files && planData.files.length > 0) {
            filesListEl.innerHTML = planData.files.map(file => `
                <div class="file-item" data-path="${file.path}" onclick="previewPlanFile('${file.path}')">
                    <div class="file-icon">
                        <i class="fas ${getFileIcon(file.path)}"></i>
                    </div>
                    <div class="file-info">
                        <div class="file-name">${file.path}</div>
                        <div class="file-type">${file.type || 'file'}</div>
                    </div>
                    <div class="file-action">
                        <i class="fas fa-eye"></i>
                    </div>
                </div>
            `).join('');
        } else {
            filesListEl.innerHTML = '<p class="muted">No files generated yet</p>';
        }
    }
    
    switchPhase('plan');
}

/**
 * Preview a file's content from plan data
 */
window.previewPlanFile = function(filePath) {
    const file = window.commandState.planData.files.find(f => f.path === filePath);
    if (!file) return;
    
    // Create preview modal
    const modal = document.createElement('div');
    modal.className = 'file-preview-modal';
    modal.innerHTML = `
        <div class="modal-content large">
            <div class="modal-header">
                <h3>${file.path}</h3>
                <button class="modal-close" onclick="this.closest('.file-preview-modal').remove()">&times;</button>
            </div>
            <div class="modal-body">
                <pre><code>${escapeHtml(file.content || 'No content')}</code></pre>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    
    // Close on background click
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.remove();
        }
    });
};

/**
 * Render SIMULATE phase with tree, preview, and actions
 */
function renderSimulatePhase(simulationData) {
    window.commandState.simulationData = simulationData;
    
    // Render folder tree
    const treeEl = document.getElementById('simulateTree');
    if (treeEl) {
        treeEl.innerHTML = renderTree(simulationData.tree || {});
    }
    
    // Render actions list
    const actionsEl = document.getElementById('simulateActionsList');
    if (actionsEl) {
        if (simulationData.actions && simulationData.actions.length > 0) {
            actionsEl.innerHTML = simulationData.actions.map(action => {
                const actionText = typeof action === 'string'
                    ? action
                    : `${action.type?.replace('_', ' ') || 'Action'}: ${action.path || ''}${action.lines ? ` (${action.lines} lines)` : ''}`.trim();
                return `
                    <div class="action-item">
                        <i class="fas fa-plus-circle"></i>
                        <span>${actionText}</span>
                    </div>
                `;
            }).join('');
        } else {
            actionsEl.innerHTML = '<p class="muted">No actions</p>';
        }
    }
    
    // Render risk badge
    const riskEl = document.getElementById('simulateRiskBadge');
    if (riskEl) {
        const riskData = simulationData.risk || { level: 'low' };
        const riskLevel = typeof riskData === 'string' ? riskData : (riskData.level || 'low');
        riskEl.innerHTML = `
            <div class="risk-indicator ${riskLevel}">
                <i class="fas fa-shield-alt"></i>
                <span>Risk Level: ${riskLevel.toUpperCase()}</span>
            </div>
        `;
    }
    
    switchPhase('simulate');
}

/**
 * Render tree structure recursively
 */
function renderTree(tree, level = 0, parentPath = '') {
    let html = '<ul class="tree-list">';
    
    for (const [key, value] of Object.entries(tree)) {
        const isNodeObject = typeof value === 'object' && value !== null;
        const hasChildren = isNodeObject && value.children && typeof value.children === 'object';
        const isFolder = isNodeObject && (value.type === 'folder' || hasChildren) ? true : (!value.type && isNodeObject);
        const icon = isFolder ? 'fa-folder' : getFileIcon(key);
        const fullPath = parentPath ? `${parentPath}/${key}` : key;
        const childTree = hasChildren ? value.children : value;
        
        html += `
            <li class="tree-item" style="padding-left: ${level * 20}px">
                <div class="tree-node ${isFolder ? 'folder' : 'file'}" 
                     onclick="selectSimulateFile('${fullPath}', ${!isFolder})">
                    <i class="fas ${icon}"></i>
                    <span>${key}</span>
                    ${value === 'new' || value?.status === 'new' ? '<span class="badge new">NEW</span>' : ''}
                </div>
                ${isFolder ? renderTree(childTree, level + 1, fullPath) : ''}
            </li>
        `;
    }
    
    html += '</ul>';
    return html;
}

/**
 * Select a file in simulate tree to show preview
 */
window.selectSimulateFile = function(fileName, isFile) {
    if (!isFile) return; // Only files have previews
    
    window.commandState.selectedFile = fileName;
    const previewEl = document.getElementById('simulatePreview');
    
    if (!previewEl) return;
    
    const content = window.commandState.simulationData.file_previews[fileName];
    if (content) {
        previewEl.innerHTML = `
            <div class="preview-header">
                <span class="preview-filename">${fileName}</span>
            </div>
            <pre><code>${escapeHtml(content)}</code></pre>
        `;
    } else {
        previewEl.innerHTML = '<p class="muted">No preview available</p>';
    }
};

/**
 * Render EXECUTE phase with step-by-step log
 */
function renderExecutePhase(executionLog) {
    window.commandState.executionLog = executionLog;
    
    const stepsEl = document.getElementById('executeSteps');
    
    if (stepsEl) {
        if (executionLog.steps && executionLog.steps.length > 0) {
            stepsEl.innerHTML = executionLog.steps.map(step => {
                const icon = step.status === 'success' ? 'fa-check-circle' : 
                            step.status === 'error' ? 'fa-times-circle' : 
                            'fa-spinner fa-spin';
                const editorLink = step.path
                    ? `<button class="btn btn-sm btn-outline open-editor-link" data-open-editor="${encodeURIComponent(step.path)}" title="Open in Code Editor">
                            <i class="fas fa-code"></i> View in Editor
                       </button>`
                    : '';
                return `
                    <div class="execute-step ${step.status}">
                        <i class="fas ${icon}"></i>
                        <span>${step.message}</span>
                        ${editorLink}
                    </div>
                `;
            }).join('');

            stepsEl.querySelectorAll('[data-open-editor]').forEach(button => {
                button.addEventListener('click', (event) => {
                    event.preventDefault();
                    const filePath = decodeURIComponent(button.dataset.openEditor || '');
                    if (filePath && typeof window.openFileInEditor === 'function') {
                        window.openFileInEditor(filePath);
                    } else if (typeof window.switchView === 'function') {
                        window.switchView('editor');
                    }
                });
            });
        } else {
            stepsEl.innerHTML = '<p class="muted">No execution started</p>';
        }
    }
    
    // Show/hide action buttons
    if (executionLog.completed) {
        const undoBtn = document.getElementById('undoExecutionBtn');
        const openBtn = document.getElementById('openProjectBtn');
        const newBtn = document.getElementById('newCommandBtn');
        
        if (undoBtn) undoBtn.style.display = executionLog.undo_available ? 'inline-flex' : 'none';
        if (openBtn) openBtn.style.display = 'inline-flex';
        if (newBtn) newBtn.style.display = 'inline-flex';
    }
    
    switchPhase('execute');
}

/**
 * Get appropriate icon for file type
 */
function getFileIcon(filename) {
    const ext = filename.split('.').pop().toLowerCase();
    const iconMap = {
        'js': 'fa-file-code',
        'ts': 'fa-file-code',
        'py': 'fa-file-code',
        'html': 'fa-file-code',
        'css': 'fa-file-code',
        'json': 'fa-file-code',
        'md': 'fa-file-alt',
        'txt': 'fa-file-alt',
        'jpg': 'fa-file-image',
        'png': 'fa-file-image',
        'gif': 'fa-file-image',
        'pdf': 'fa-file-pdf',
        'zip': 'fa-file-archive'
    };
    return iconMap[ext] || 'fa-file';
}

/**
 * Escape HTML for safe rendering
 */
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

/**
 * Generate simulation data from plan data
 */
function generateSimulationFromPlan(planData) {
    const tree = {};
    const file_previews = {};
    const actions = [];
    
    // Build tree structure
    planData.files.forEach(file => {
        const parts = file.path.split('/');
        let current = tree;
        
        parts.forEach((part, idx) => {
            if (idx === parts.length - 1) {
                // It's a file
                current[part] = 'new';
                file_previews[file.path] = file.content;
                actions.push(`Create file: ${file.path}`);
            } else {
                // It's a folder
                if (!current[part]) {
                    current[part] = {};
                    if (!actions.includes(`Create folder: ${part}/`)) {
                        actions.push(`Create folder: ${part}/`);
                    }
                }
                current = current[part];
            }
        });
    });
    
    // Add write action summary
    const totalLines = planData.files.reduce((sum, file) => {
        return sum + (file.content ? file.content.split('\n').length : 0);
    }, 0);
    
    if (totalLines > 0) {
        actions.push(`Write ${totalLines} lines of code`);
    }
    
    return {
        tree,
        file_previews,
        actions,
        risk: 'low' // Could be calculated based on file types, locations, etc.
    };
}

/**
 * Show execution confirmation modal
 */
async function showExecutionConfirmation(session) {
    if (typeof window.isAutoConfirmEnabled === 'function') {
        const autoConfirm = await window.isAutoConfirmEnabled();
        if (autoConfirm) {
            await performActualExecution(session);
            return;
        }
    }

    const modal = document.getElementById('safetyModal');
    if (!modal) return;
    
    const headerContent = modal.querySelector('.header-content');
    const bodyContent = modal.querySelector('.modal-body .warning-message');
    const confirmBtn = modal.querySelector('#confirmAction');
    const cancelBtn = modal.querySelector('#cancelAction');
    
    if (headerContent) {
        headerContent.innerHTML = `
            <h3>Ready to Execute</h3>
            <p>Confirm to create files and folders</p>
        `;
    }
    
    const fileCount = session.simulation.actions.filter(a => a.type === 'write_file').length;
    const folderCount = session.simulation.actions.filter(a => a.type === 'mkdir').length;
    
    if (bodyContent) {
        bodyContent.innerHTML = `
            <h4>This will create:</h4>
            <ul>
                ${fileCount > 0 ? `<li><strong>${fileCount}</strong> file(s)</li>` : ''}
                ${folderCount > 0 ? `<li><strong>${folderCount}</strong> folder(s)</li>` : ''}
            </ul>
            <div class="warning-details">
                <p><i class="fas fa-info-circle"></i> Files will be created in your project directory</p>
                <p><i class="fas fa-undo"></i> Undo will be available after execution</p>
            </div>
        `;
    }
    
    if (confirmBtn) {
        confirmBtn.innerHTML = `
            <i class="fas fa-play"></i>
            Execute Now
        `;
        confirmBtn.className = 'btn btn-success';
        confirmBtn.onclick = async () => {
            modal.classList.remove('active');
            await performActualExecution(session);
        };
    }
    
    if (cancelBtn) {
        cancelBtn.onclick = () => {
            modal.classList.remove('active');
        };
    }
    
    modal.classList.add('active');
}

/**
 * Perform actual execution and update log in real-time
 */
async function performActualExecution(session) {
    try {
        // Execute through session manager
        await window.sessionManager.executeCommand(session.id);
        
        // Final render of execution results
        renderExecutePhase(session.execution);
        
        if (typeof addThoughtMessage === 'function') {
            addThoughtMessage('✅ Execution completed successfully!', 'success');
        }
        
    } catch (error) {
        console.error('Execution failed:', error);
        
        if (typeof addThoughtMessage === 'function') {
            addThoughtMessage('❌ Execution failed', 'error');
        }
        
        if (typeof showNotification === 'function') {
            showNotification('Execution failed: ' + error.message, 'error');
        }
    }
}

/**
 * Update execution progress in real-time (called by sessionManager)
 */
window.updateExecutionProgress = function(executionData) {
    renderExecutePhase(executionData);
};

/**
 * Reset command state to idle
 */
function resetCommandState() {
    window.commandState.phase = 'idle';
    window.commandState.currentCommand = null;
    window.commandState.planData = { summary: '', files: [], folders: [], notes: [], confidence: 0 };
    window.commandState.simulationData = { tree: {}, file_previews: {}, actions: [], risk: 'low' };
    window.commandState.executionLog = { steps: [], undo_available: false, completed: false };
    window.commandState.selectedFile = null;
    
    switchPhase('plan');
}

/**
 * Helper: Sleep function for async delays
 */
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// ===== EVENT LISTENERS =====
document.addEventListener('DOMContentLoaded', () => {
    // Phase tab clicks
    document.querySelectorAll('.phase-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            const phase = tab.dataset.phase;
            // Only allow switching to phases that have data
            if (phase === 'plan' && window.commandState.planData.files.length > 0) {
                switchPhase('plan');
            } else if (phase === 'simulate' && window.commandState.simulationData.actions.length > 0) {
                switchPhase('simulate');
            } else if (phase === 'execute' && window.commandState.executionLog.steps.length > 0) {
                switchPhase('execute');
            }
        });
    });
    
    // Phase action buttons
    const proceedToSimulateBtn = document.getElementById('proceedToSimulateBtn');
    if (proceedToSimulateBtn) {
        proceedToSimulateBtn.addEventListener('click', async () => {
            const session = window.sessionManager?.getActiveSession();
            if (!session) return;
            
            try {
                await window.sessionManager.simulateCommand(session.id);
                
                // Render simulate phase UI
                renderSimulatePhase(session.simulation);
                
                if (typeof addThoughtMessage === 'function') {
                    addThoughtMessage('✓ Simulation completed', 'success');
                }

                if (typeof window.isAutoConfirmEnabled === 'function') {
                    const autoConfirm = await window.isAutoConfirmEnabled();
                    if (autoConfirm) {
                        await performActualExecution(session);
                    }
                }
            } catch (error) {
                console.error('Simulation failed:', error);
                if (typeof showNotification === 'function') {
                    showNotification('Simulation failed', 'error');
                }
            }
        });
    }
    
    const backToPlanBtn = document.getElementById('backToPlanBtn');
    if (backToPlanBtn) {
        backToPlanBtn.addEventListener('click', () => {
            window.setUIState('planned');
            switchPhase('plan');
        });
    }
    
    const proceedToExecuteBtn = document.getElementById('proceedToExecuteBtn');
    if (proceedToExecuteBtn) {
        proceedToExecuteBtn.addEventListener('click', async () => {
            const session = window.sessionManager?.getActiveSession();
            if (!session) return;
            
            // Show confirmation modal
            await showExecutionConfirmation(session);
        });
    }
    
    const newCommandBtn = document.getElementById('newCommandBtn');
    if (newCommandBtn) {
        newCommandBtn.addEventListener('click', () => {
            window.sessionManager?.clearActiveSession();
            resetCommandState();
            window.setUIState('idle');
            
            const commandInput = document.getElementById('commandInput');
            if (commandInput) {
                commandInput.value = '';
                commandInput.focus();
            }
        });
    }
    
    const cancelPlanBtn = document.getElementById('cancelPlanBtn');
    if (cancelPlanBtn) {
        cancelPlanBtn.addEventListener('click', () => {
            window.sessionManager?.clearActiveSession();
            resetCommandState();
            window.setUIState('idle');
        });
    }
    
    const undoExecutionBtn = document.getElementById('undoExecutionBtn');
    if (undoExecutionBtn) {
        undoExecutionBtn.addEventListener('click', async () => {
            const session = window.sessionManager?.getActiveSession();
            if (!session) return;
            
            try {
                await window.sessionManager.undoCommand(session.id);
                if (typeof showNotification === 'function') {
                    showNotification('Undo completed', 'success');
                }
                window.setUIState('idle');
            } catch (error) {
                console.error('Undo failed:', error);
                if (typeof showNotification === 'function') {
                    showNotification('Undo failed', 'error');
                }
            }
        });
    }
    
    const openProjectBtn = document.getElementById('openProjectBtn');
    if (openProjectBtn) {
        openProjectBtn.addEventListener('click', () => {
            const session = window.sessionManager?.getActiveSession();
            if (!session || !session.execution?.project) return;
            
            const project = session.execution.project;
            if (typeof showNotification === 'function') {
                showNotification(`Opening project: ${project.name}`, 'info');
            }
            
            if (typeof window.switchView === 'function') {
                window.switchView('projects');
            }

            if (typeof window.loadProjects === 'function') {
                window.loadProjects().then(() => {
                    const cards = document.querySelectorAll('#projects-list .project-card');
                    cards.forEach(card => {
                        const title = card.querySelector('h3')?.textContent?.trim();
                        if (title === project.name) {
                            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            card.classList.add('highlight');
                            setTimeout(() => card.classList.remove('highlight'), 1500);
                        }
                    });
                });
            }
        });
    }
});
