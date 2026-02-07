// js/views.js - Complete View Management System
window.ViewLoader = {
    state: {
        currentProjects: [],
        selectedProject: null,
        blueprintCache: {}
    },

    async load(view) {
        // Clear any loading states
        document.querySelectorAll('.view-loading').forEach(el => el.remove());
        
        switch (view) {
            case "command":
                await this.loadCommandConsole();
                break;
            case "projects":
                await this.loadProjects();
                break;
            case "workflows":
                await this.loadWorkflows();
                break;
            case "workflowCanvas":
                if (typeof window.initWorkflowCanvas === 'function') {
                    window.initWorkflowCanvas();
                }
                break;
            case "memory":
                await this.loadMemory();
                break;
            case "goals":
                await this.loadGoals();
                break;
            case "analytics":
                if (typeof window.loadAnalytics === 'function') {
                    await window.loadAnalytics();
                }
                break;
            case "settings":
                if (typeof window.loadSettings === 'function') {
                    await window.loadSettings();
                }
                break;
        }
    },

    // ===== COMMAND CONSOLE VIEW =====
    async loadCommandConsole() {
        const container = document.querySelector('.workspace-view[data-view="command"]');
        if (!container) return;
        
        // Create command console UI if not exists
        if (!container.querySelector('.command-console')) {
            container.innerHTML = `
                <div class="command-console">
                    <div class="console-header">
                        <h2><i class="fas fa-terminal"></i> Command Console</h2>
                        <p>Enter commands naturally. VAL will interpret and execute them.</p>
                    </div>
                    <div class="console-body">
                        <div class="command-input-wrapper">
                            <textarea id="commandInput" class="command-input" 
                                placeholder="Type a command (e.g., 'create react app', 'commit changes', 'explain src/app.js')..."
                                spellcheck="false"></textarea>
                            <div class="command-controls">
                                <button class="btn btn-sm voice-input-btn" title="Voice input">
                                    <i class="fas fa-microphone"></i>
                                </button>
                                <button class="btn btn-primary execute-cmd-btn" title="Execute (Shift+Enter)">
                                    <i class="fas fa-paper-plane"></i> Execute
                                </button>
                            </div>
                        </div>
                        <div class="command-history-panel">
                            <div class="history-header">
                                <h5>History <small id="historyCount">(0)</small></h5>
                                <button class="btn-icon-sm clear-history-btn" title="Clear history">
                                    <i class="fas fa-trash"></i>
                                </button>
                            </div>
                            <div class="history-items"></div>
                        </div>
                    </div>
                    <div class="console-live-logs">
                        <div class="logs-header"><h5>Live Logs</h5></div>
                        <div class="logs-content"></div>
                    </div>
                </div>
            `;
        }
        
        // Setup command console handlers
        this.setupCommandConsoleHandlers();
        
        // Check Ollama connection status
        try {
            const health = await API.getHealth();
            const ollamaStatus = health.services?.ollama || 'unavailable';
            const logsContent = document.querySelector('.console-live-logs .logs-content');
            if (logsContent && ollamaStatus) {
                const statusMsg = ollamaStatus === 'running' 
                    ? '✓ Ollama connected' 
                    : '⚠ Ollama unavailable (' + ollamaStatus + ')';
                logsContent.insertAdjacentHTML('afterbegin', `
                    <div class="log-line ${ollamaStatus === 'running' ? 'success' : 'warning'}">
                        <span class="log-time">${new Date().toLocaleTimeString()}</span>
                        <span class="log-message">${statusMsg}</span>
                    </div>
                `);
            }
        } catch (error) {
            console.error('Failed to check Ollama status:', error);
        }
        
        // Load initial logs
        try {
            const logs = await API.getLogs('command', 20);
            const logsContent = document.querySelector('.console-live-logs .logs-content');
            logsContent.innerHTML = logs.map(log => `
                <div class="log-line ${log.type}">
                    <span class="log-time">${new Date(log.timestamp.$date || log.timestamp).toLocaleTimeString()}</span>
                    <span class="log-message">${log.message}</span>
                </div>
            `).join('');
        } catch (error) {
            console.error('Failed to load logs:', error);
        }
    },

    setupCommandConsoleHandlers() {
        const input = document.getElementById('commandInput');
        const executeBtn = document.querySelector('.execute-cmd-btn');
        const voiceBtn = document.querySelector('.voice-input-btn');
        const historyItems = document.querySelector('.history-items');
        const clearHistoryBtn = document.querySelector('.clear-history-btn');

        // Execute command
        executeBtn?.addEventListener('click', async () => {
            const command = input?.value.trim();
            if (!command) return;

            // Add to history
            this.addToCommandHistory(command);
            input.value = '';

            // Show loading
            executeBtn.disabled = true;
            executeBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';

            try {
                const result = await API.extractIntent(command);
                
                if (result.requires_confirmation) {
                    // Show safety confirmation modal
                    showSafetyConfirmation(command, result);
                } else {
                    // Execute directly
                    const execResult = await API.routeIntent(result);
                    showNotification(`✓ ${result.action} completed`, 'success');
                    addLogEntry(result.action, 'success');
                }
            } catch (error) {
                showNotification('Error executing command: ' + error.message, 'error');
                addLogEntry(`Error: ${error.message}`, 'error');
            } finally {
                executeBtn.disabled = false;
                executeBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Execute';
            }
        });

        // Enter to execute
        input?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.shiftKey) {
                e.preventDefault();
                executeBtn?.click();
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                const items = document.querySelectorAll('.history-item');
                if (items.length > 0) {
                    input.value = items[0].dataset.command;
                }
            }
        });

        // Voice input
        voiceBtn?.addEventListener('click', () => {
            voiceBtn.classList.toggle('active');
            if (voiceBtn.classList.contains('active')) {
                showNotification('Voice input enabled (not yet implemented)', 'info');
            }
        });

        // Clear history
        clearHistoryBtn?.addEventListener('click', () => {
            if (confirm('Clear command history?')) {
                localStorage.removeItem('commandHistory');
                historyItems.innerHTML = '';
                document.getElementById('historyCount').textContent = '(0)';
            }
        });

        // Load history
        this.refreshCommandHistory();
    },

    addToCommandHistory(command) {
        let history = JSON.parse(localStorage.getItem('commandHistory') || '[]');
        history = [command, ...history.slice(0, 49)]; // Keep last 50
        localStorage.setItem('commandHistory', JSON.stringify(history));
        this.refreshCommandHistory();
    },

    refreshCommandHistory() {
        const history = JSON.parse(localStorage.getItem('commandHistory') || '[]');
        const historyItems = document.querySelector('.history-items');
        const historyCount = document.getElementById('historyCount');
        
        if (!historyItems) return;
        
        historyCount.textContent = `(${history.length})`;
        historyItems.innerHTML = history.map((cmd, i) => `
            <div class="history-item" data-command="${cmd}" title="${cmd}">
                <span class="history-index">${i + 1}</span>
                <span class="history-text">${cmd.substring(0, 40)}${cmd.length > 40 ? '...' : ''}</span>
                <button class="btn-icon-xs history-delete" data-index="${i}">
                    <i class="fas fa-times"></i>
                </button>
            </div>
        `).join('');

        // Click to reuse
        document.querySelectorAll('.history-item').forEach(item => {
            item.addEventListener('click', (e) => {
                if (e.target.closest('.history-delete')) return;
                document.getElementById('commandInput').value = item.dataset.command;
            });
        });

        // Delete from history
        document.querySelectorAll('.history-delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(btn.dataset.index);
                let history = JSON.parse(localStorage.getItem('commandHistory') || '[]');
                history.splice(index, 1);
                localStorage.setItem('commandHistory', JSON.stringify(history));
                this.refreshCommandHistory();
            });
        });
    },

    // ===== PROJECTS VIEW =====
    async loadProjects() {
        try {
            if (typeof window.loadProjects === 'function') {
                await window.loadProjects();
                return;
            }
            const projects = await API.getProjects();
            this.state.currentProjects = projects;
            
            const container = document.querySelector(".workspace-view[data-view='projects']");
            if (!container) return;
            
            // Ensure create button exists
            if (!container.querySelector('.projects-header')) {
                container.insertAdjacentHTML('afterbegin', `
                    <div class="projects-header">
                        <h2><i class="fas fa-folder"></i> Projects</h2>
                        <button class="btn btn-primary" id="createProjectBtn">
                            <i class="fas fa-plus"></i> New Project
                        </button>
                    </div>
                `);
                document.getElementById('createProjectBtn')?.addEventListener('click', () => {
                    this.showCreateProjectModal();
                });
            }
            
            const grid = container.querySelector(".projects-grid");
            if (!grid) return;
            
            if (projects.length === 0) {
                grid.innerHTML = `
                    <div class="no-projects">
                        <i class="fas fa-folder-open fa-3x"></i>
                        <h3>No Projects Yet</h3>
                        <p>Create your first project to get started</p>
                        <button class="btn btn-primary" id="createFirstProject">
                            <i class="fas fa-plus"></i> Create Your First Project
                        </button>
                    </div>
                `;
                
                document.getElementById('createFirstProject')?.addEventListener('click', () => {
                    this.showCreateProjectModal();
                });
                return;
            }
            
            grid.innerHTML = projects.map(p => `
                <div class="project-card" data-id="${p._id || p._id.$oid}" data-type="${p.type}">
                    <div class="project-header">
                        <div class="project-type ${p.type}">
                            <i class="fab fa-${this.getProjectIcon(p.type)}"></i>
                            <span>${p.type.charAt(0).toUpperCase() + p.type.slice(1)}</span>
                        </div>
                        <div class="project-actions">
                            <button class="btn-icon-sm project-menu" title="More actions">
                                <i class="fas fa-ellipsis-v"></i>
                            </button>
                        </div>
                    </div>
                    <div class="project-body">
                        <h3>${p.name}</h3>
                        <p>${p.description || 'No description'}</p>
                        <div class="project-meta">
                            <span class="meta-item">
                                <i class="fas fa-calendar"></i>
                                <span>${this.formatDate(p.updated_at)}</span>
                            </span>
                        </div>
                        <div class="project-health ${p.health || 'unknown'}">
                            <div class="health-icon">
                                <i class="fas ${p.health === 'good' ? 'fa-check-circle' : p.health === 'warning' ? 'fa-exclamation-triangle' : 'fa-question-circle'}"></i>
                            </div>
                            <span>${(p.health || 'unknown').charAt(0).toUpperCase() + (p.health || 'unknown').slice(1)}</span>
                        </div>
                    </div>
                    <div class="project-footer">
                        <button class="btn btn-outline btn-sm run-project" title="Run project">
                            <i class="fas fa-play"></i>
                        </button>
                        <button class="btn btn-outline btn-sm explain-project" title="Explain structure">
                            <i class="fas fa-code"></i>
                        </button>
                        <button class="btn btn-outline btn-sm create-similar-project" title="Create similar project">
                            <i class="fas fa-copy"></i>
                        </button>
                        <button class="btn btn-outline btn-sm delete-project" title="Delete project">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </div>
            `).join("");
            
            this.attachProjectHandlers();
            
        } catch (error) {
            console.error('Failed to load projects:', error);
            showNotification('Failed to load projects', 'error');
        }
    },

    showCreateProjectModal() {
        const modal = `
            <div class="modal-overlay" id="createProjectModal">
                <div class="modal-dialog">
                    <div class="modal-header">
                        <h3><i class="fas fa-plus"></i> Create New Project</h3>
                        <button class="btn-close"><i class="fas fa-times"></i></button>
                    </div>
                    <div class="modal-body">
                        <div class="form-group">
                            <label>Project Name *</label>
                            <input type="text" id="projectName" placeholder="e.g., my-awesome-app" class="form-control">
                        </div>
                        <div class="form-group">
                            <label>Description</label>
                            <textarea id="projectDesc" placeholder="Brief description..." class="form-control" rows="3"></textarea>
                        </div>
                        <div class="form-group">
                            <label>Project Type *</label>
                            <select id="projectType" class="form-control">
                                <option value="react">React</option>
                                <option value="flask">Flask (Python)</option>
                                <option value="node">Node.js</option>
                                <option value="vue">Vue</option>
                                <option value="flutter">Flutter</option>
                                <option value="python">Python</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label>
                                <input type="checkbox" id="generateBlueprint" checked>
                                Generate initial structure (blueprint)
                            </label>
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button class="btn btn-outline" id="modalCancel">Cancel</button>
                        <button class="btn btn-primary" id="modalCreate">Create Project</button>
                    </div>
                </div>
            </div>
        `;
        
        // Remove existing modal if any
        document.getElementById('createProjectModal')?.remove();
        document.body.insertAdjacentHTML('beforeend', modal);
        
        const closeBtn = document.querySelector('#createProjectModal .btn-close');
        const cancelBtn = document.getElementById('modalCancel');
        const createBtn = document.getElementById('modalCreate');
        const overlay = document.getElementById('createProjectModal');
        
        const closeModal = () => {
            overlay.remove();
        };
        
        closeBtn?.addEventListener('click', closeModal);
        cancelBtn?.addEventListener('click', closeModal);
        overlay?.addEventListener('click', (e) => {
            if (e.target === overlay) closeModal();
        });
        
        createBtn?.addEventListener('click', async () => {
            const name = document.getElementById('projectName').value.trim();
            const type = document.getElementById('projectType').value;
            const description = document.getElementById('projectDesc').value.trim();
            const generateBlueprint = document.getElementById('generateBlueprint').checked;
            
            if (!name) {
                showNotification('Project name is required', 'error');
                return;
            }
            
            try {
                createBtn.disabled = true;
                createBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating...';
                
                const result = await API.createProject({
                    name,
                    type,
                    description
                });
                
                if (generateBlueprint) {
                    const bp = await API.generateBlueprint(description || name, type);
                    // Show blueprint preview
                    this.showBlueprintPreview(bp, result._id);
                }
                
                closeModal();
                showNotification(`✓ Project "${name}" created`, 'success');
                await this.loadProjects();
                
            } catch (error) {
                showNotification('Failed to create project: ' + error.message, 'error');
            } finally {
                createBtn.disabled = false;
                createBtn.innerHTML = 'Create Project';
            }
        });
    },

    showBlueprintPreview(blueprint, projectId) {
        const modal = `
            <div class="modal-overlay" id="blueprintModal">
                <div class="modal-dialog modal-lg">
                    <div class="modal-header">
                        <h3><i class="fas fa-sitemap"></i> Generated Structure Preview</h3>
                        <button class="btn-close"><i class="fas fa-times"></i></button>
                    </div>
                    <div class="modal-body blueprint-content">
                        <pre>${JSON.stringify(blueprint, null, 2)}</pre>
                    </div>
                    <div class="modal-footer">
                        <button class="btn btn-outline" id="blueprintCancel">Discard</button>
                        <button class="btn btn-primary" id="blueprintApply">Apply Structure</button>
                    </div>
                </div>
            </div>
        `;
        
        document.getElementById('blueprintModal')?.remove();
        document.body.insertAdjacentHTML('beforeend', modal);
        
        const overlay = document.getElementById('blueprintModal');
        const closeBtn = document.querySelector('#blueprintModal .btn-close');
        const cancelBtn = document.getElementById('blueprintCancel');
        const applyBtn = document.getElementById('blueprintApply');
        
        const closeModal = () => overlay.remove();
        
        closeBtn?.addEventListener('click', closeModal);
        cancelBtn?.addEventListener('click', closeModal);
        
        applyBtn?.addEventListener('click', async () => {
            try {
                applyBtn.disabled = true;
                applyBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Applying...';
                
                await API.applyBlueprint(projectId, blueprint);
                showNotification('✓ Structure applied', 'success');
                closeModal();
                
            } catch (error) {
                showNotification('Failed to apply blueprint: ' + error.message, 'error');
            } finally {
                applyBtn.disabled = false;
                applyBtn.innerHTML = 'Apply Structure';
            }
        });
    },

    getProjectIcon(type) {
        const icons = {
            'react': 'react',
            'flask': 'python',
            'node': 'node-js',
            'python': 'python',
            'vue': 'vuejs',
            'angular': 'angular'
        };
        return icons[type] || 'code';
    },

    formatDate(dateString) {
        if (!dateString) return 'Never';
        const date = new Date(dateString.$date || dateString);
        const now = new Date();
        const diffMs = now - date;
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);
        
        if (diffMins < 60) return `${diffMins}m ago`;
        if (diffHours < 24) return `${diffHours}h ago`;
        if (diffDays < 30) return `${diffDays}d ago`;
        return date.toLocaleDateString();
    },

    attachProjectHandlers() {
        // Run project
        document.querySelectorAll('.run-project').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const projectId = btn.closest('.project-card').dataset.id;
                try {
                    showNotification('Opening project...', 'info');
                    // In a real app, this would open the project in an IDE or terminal
                } catch (error) {
                    showNotification('Failed to run project', 'error');
                }
            });
        });
        
        // Explain project
        document.querySelectorAll('.explain-project').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const projectId = btn.closest('.project-card').dataset.id;
                const projectName = btn.closest('.project-card').querySelector('h3').textContent;
                try {
                    const health = await API.scanHealth(projectId);
                    this.showProjectExplanationModal(projectName, health);
                } catch (error) {
                    showNotification('Failed to analyze project', 'error');
                }
            });
        });

        // Create similar project
        document.querySelectorAll('.create-similar-project').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const card = btn.closest('.project-card');
                const originalType = card.dataset.type;
                const originalName = card.querySelector('h3').textContent;
                
                const newName = prompt(`Create similar to "${originalName}"\nNew project name:`, `${originalName}-2`);
                if (newName) {
                    try {
                        const result = await API.createProject({
                            name: newName,
                            type: originalType,
                            description: `Similar to ${originalName}`
                        });
                        const bp = await API.generateBlueprint(newName, originalType);
                        this.showBlueprintPreview(bp, result._id);
                        showNotification(`✓ Project "${newName}" created`, 'success');
                        await this.loadProjects();
                    } catch (error) {
                        showNotification('Failed to create similar project', 'error');
                    }
                }
            });
        });
        
        // Delete project
        document.querySelectorAll('.delete-project').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const projectId = btn.closest('.project-card').dataset.id;
                const projectName = btn.closest('.project-card').querySelector('h3').textContent;
                
                if (confirm(`Delete project "${projectName}"?\n\nThis will move it to trash. You can undo this action.`)) {
                    try {
                        await API.deleteProject(projectId);
                        btn.closest('.project-card').remove();
                        showNotification('✓ Project deleted (moved to trash)', 'success');
                        
                        // Show undo option
                        const undoBtn = document.createElement('button');
                        undoBtn.className = 'btn btn-sm btn-outline';
                        undoBtn.innerHTML = '<i class="fas fa-undo"></i> Undo';
                        undoBtn.onclick = async () => {
                            try {
                                await API.undoLast();
                                showNotification('✓ Project restored', 'success');
                                await this.loadProjects();
                            } catch (e) {
                                showNotification('Failed to undo', 'error');
                            }
                        };
                    } catch (error) {
                        showNotification('Failed to delete project', 'error');
                    }
                }
            });
        });

        // Project context menu (3-dot button)
        document.querySelectorAll('.project-menu').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                
                // Remove any existing menus
                document.querySelectorAll('.project-context-menu').forEach(m => m.remove());
                
                const card = btn.closest('.project-card');
                const projectId = card.dataset.id;
                const projectName = card.querySelector('h3').textContent;
                
                // Create context menu
                const menu = document.createElement('div');
                menu.className = 'project-context-menu';
                menu.style.cssText = `
                    position: fixed;
                    background: var(--bg-card);
                    border: 1px solid var(--border-color);
                    border-radius: var(--radius);
                    box-shadow: var(--shadow-lg);
                    z-index: 1000;
                    min-width: 150px;
                `;
                menu.innerHTML = `
                    <button class="menu-item select-project" data-id="${projectId}" style="display: block; width: 100%; padding: 10px; text-align: left; background: none; border: none; cursor: pointer; color: var(--text-primary);">
                        <i class="fas fa-check"></i> Select
                    </button>
                    <button class="menu-item run-project-menu" data-id="${projectId}" style="display: block; width: 100%; padding: 10px; text-align: left; background: none; border: none; cursor: pointer; color: var(--text-primary);">
                        <i class="fas fa-play"></i> Run
                    </button>
                    <button class="menu-item fix-project-menu" data-id="${projectId}" style="display: block; width: 100%; padding: 10px; text-align: left; background: none; border: none; cursor: pointer; color: var(--text-primary);">
                        <i class="fas fa-wrench"></i> Fix
                    </button>
                    <button class="menu-item explain-project-menu" data-id="${projectId}" style="display: block; width: 100%; padding: 10px; text-align: left; background: none; border: none; cursor: pointer; color: var(--text-primary);">
                        <i class="fas fa-code"></i> Explain
                    </button>
                    <button class="menu-item delete-project-menu" data-id="${projectId}" style="display: block; width: 100%; padding: 10px; text-align: left; background: none; border: none; cursor: pointer; color: var(--error);">
                        <i class="fas fa-trash"></i> Delete
                    </button>
                `;
                
                document.body.appendChild(menu);
                
                // Position menu
                const rect = btn.getBoundingClientRect();
                menu.style.top = (rect.bottom + 5) + 'px';
                menu.style.left = (rect.left - 150) + 'px';
                
                // Select handler
                menu.querySelector('.select-project')?.addEventListener('click', () => {
                    appState.currentProject = projectName;
                    localStorage.setItem('currentProject', projectName);
                    showNotification(`✓ ${projectName} selected`, 'success');
                    menu.remove();
                });
                
                // Run handler
                menu.querySelector('.run-project-menu')?.addEventListener('click', async () => {
                    try {
                        await API.runProject(projectId);
                        showNotification(`✓ Running ${projectName}...`, 'info');
                    } catch (error) {
                        showNotification('Failed to run project', 'error');
                    }
                    menu.remove();
                });
                
                // Fix handler
                menu.querySelector('.fix-project-menu')?.addEventListener('click', () => {
                    switchView('command');
                    const cmdInput = document.getElementById('commandInput');
                    if (cmdInput) cmdInput.value = `fix ${projectName}`;
                    menu.remove();
                });
                
                // Explain handler
                menu.querySelector('.explain-project-menu')?.addEventListener('click', () => {
                    switchView('command');
                    const cmdInput = document.getElementById('commandInput');
                    if (cmdInput) cmdInput.value = `explain ${projectName}`;
                    menu.remove();
                });
                
                // Delete handler
                menu.querySelector('.delete-project-menu')?.addEventListener('click', async () => {
                    if (confirm(`Delete ${projectName}?`)) {
                        try {
                            await API.deleteProject(projectId);
                            showNotification(`✓ ${projectName} deleted`, 'success');
                            await ViewLoader.loadProjects();
                        } catch (error) {
                            showNotification('Failed to delete project', 'error');
                        }
                    }
                    menu.remove();
                });
                
                // Close menu on outside click
                setTimeout(() => {
                    const closeHandler = (e) => {
                        if (!menu.contains(e.target)) {
                            menu.remove();
                            document.removeEventListener('click', closeHandler);
                        }
                    };
                    document.addEventListener('click', closeHandler);
                }, 50);
            });
        });
    },

    async loadWorkflows() {
        try {
            const data = await API.getWorkflows();
            const container = document.querySelector(".workspace-view[data-view='workflows']");
            if (!container) return;

            // Add create workflow button
            if (!container.querySelector('.workflows-header')) {
                container.insertAdjacentHTML('afterbegin', `
                    <div class="workflows-header">
                        <h2><i class="fas fa-cogs"></i> Workflows</h2>
                        <button class="btn btn-primary" id="createWorkflowBtn">
                            <i class="fas fa-plus"></i> Create Workflow
                        </button>
                    </div>
                `);
            }

            // Wire up create button
            document.getElementById('createWorkflowBtn')?.addEventListener('click', () => {
                ViewLoader.showCreateWorkflowModal();
            });

            const list = container.querySelector(".workflows-list");
            if (!list) return;

            if (data.length === 0) {
                list.innerHTML = `
                    <div class="empty-state">
                        <i class="fas fa-tasks fa-3x"></i>
                        <h3>No Workflows Yet</h3>
                        <p>Create a workflow to automate your tasks</p>
                    </div>
                `;
                return;
            }

            list.innerHTML = data.map(w => `
                <div class="workflow-card" data-id="${w._id || w._id.$oid}">
                    <div class="workflow-header">
                        <div class="workflow-info">
                            <h4>${w.name}</h4>
                            <p class="trigger"><i class="fas fa-bolt"></i> Trigger: <code>${w.trigger}</code></p>
                        </div>
                        <div class="workflow-status ${w.status || 'idle'}">
                            <span>${w.status || 'Idle'}</span>
                        </div>
                    </div>
                    <div class="workflow-steps">
                        ${(w.steps || []).map((step, i) => `
                            <div class="step-item">
                                <div class="step-num">${i + 1}</div>
                                <div class="step-name">${typeof step === 'string' ? step : step.name || 'Unknown step'}</div>
                            </div>
                        `).join('')}
                    </div>
                    <div class="workflow-footer">
                        <div class="workflow-stats">
                            <span class="stat"><i class="fas fa-history"></i> Run ${w.run_count || 0} times</span>
                            <span class="stat"><i class="fas fa-clock"></i> ${w.last_run ? this.formatDate(w.last_run) : 'Never'}</span>
                        </div>
                        <div class="workflow-actions">
                            <button class="btn btn-primary btn-sm run-workflow">
                                <i class="fas fa-play"></i> Run Now
                            </button>
                            <button class="btn btn-outline btn-sm delete-workflow">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                    </div>
                </div>
            `).join("");
            
            this.attachWorkflowHandlers();
        } catch (error) {
            console.error('Failed to load workflows:', error);
            showNotification('Failed to load workflows', 'error');
        }
    },

    attachWorkflowHandlers() {
        document.querySelectorAll('.run-workflow').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const workflowId = btn.closest('.workflow-card').dataset.id;
                const card = btn.closest('.workflow-card');
                const statusEl = card.querySelector('.workflow-status');
                
                try {
                    btn.disabled = true;
                    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Running...';
                    statusEl.textContent = 'Running';
                    statusEl.className = 'workflow-status running';
                    
                    const result = await API.executeWorkflow(workflowId);
                    
                    statusEl.textContent = 'Completed';
                    statusEl.className = 'workflow-status completed';
                    showNotification('✓ Workflow executed successfully', 'success');
                    
                    setTimeout(() => {
                        statusEl.textContent = 'Idle';
                        statusEl.className = 'workflow-status idle';
                    }, 3000);
                    
                } catch (error) {
                    statusEl.textContent = 'Error';
                    statusEl.className = 'workflow-status error';
                    showNotification('Failed to run workflow: ' + error.message, 'error');
                } finally {
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fas fa-play"></i> Run Now';
                }
            });
        });
        
        document.querySelectorAll('.delete-workflow').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const card = btn.closest('.workflow-card');
                const workflowName = card.querySelector('h4').textContent;
                
                if (confirm(`Delete workflow "${workflowName}"?`)) {
                    try {
                        card.remove();
                        showNotification('✓ Workflow deleted', 'success');
                    } catch (error) {
                        showNotification('Failed to delete workflow', 'error');
                    }
                }
            });
        });
    },

    async loadMemory() {
        try {
            const allMemory = await API.getMemory('all');
            
            // Group by category
            const panels = {
                preferences: allMemory.filter(m => m.category === 'preference'),
                knowledge: allMemory.filter(m => m.category === 'knowledge'),
                workflows: allMemory.filter(m => m.category === 'workflow'),
                history: allMemory.filter(m => m.category === 'history')
            };
            
            Object.keys(panels).forEach(key => {
                const container = document.querySelector(`#${key}Panel .memory-items`);
                if (!container) return;
                
                container.innerHTML = panels[key].map(item => {
                    const title = item.key || item.title || 'Untitled';
                    const desc = item.value || item.desc || '';
                    const type = key === "preferences" ? "Preference" : 
                               key === "knowledge" ? "Knowledge" : 
                               key === "workflows" ? "Saved Workflow" : "Recent Command";
                    const reinforcement = item.reinforcement ? 
                        `<span class="reinforcement-badge ${item.reinforcement > 5 ? 'high' : item.reinforcement > 2 ? 'medium' : 'low'}">
                            ${item.reinforcement.toFixed(1)}
                        </span>` : "";
                    
                    return `
                        <div class="memory-item" data-id="${item._id.$oid || item._id}">
                            <div class="memory-header">
                                <div class="memory-type"><i class="fas fa-brain"></i><span>${type}</span></div>
                                ${reinforcement}
                            </div>
                            <div class="memory-body">
                                <h4>${title}</h4>
                                <p>${desc}</p>
                            </div>
                            <div class="memory-actions">
                                <button class="btn-icon-sm delete-memory"><i class="fas fa-times"></i></button>
                            </div>
                        </div>
                    `;
                }).join("");
            });
            
            document.querySelectorAll('.delete-memory').forEach(btn => {
                btn.addEventListener('click', function() {
                    const memoryId = this.closest('.memory-item').dataset.id;
                    this.closest('.memory-item').remove();
                    showNotification('Memory item deleted', 'success');
                });
            });
        } catch (error) {
            console.error('Failed to load memory:', error);
            showNotification('Failed to load memory', 'error');
        }
    },

    async loadGoals() {
        if (typeof window.loadGoals === 'function') {
            await window.loadGoals();
            return;
        }
        try {
            const data = await API.getGoals();
            
            // Add create goal button handler
            const createBtn = document.getElementById('createGoalBtn');
            if (createBtn) {
                createBtn.addEventListener('click', () => this.showCreateGoalModal());
            }
            
            const container = document.querySelector(".goals-container");
            if (!container) return;
            
            container.innerHTML = data.map(g => `
                <div class="goal-card" data-id="${g._id.$oid || g._id}">
                    <div class="goal-header">
                        <div class="goal-priority ${g.priority}"><i class="fas fa-flag"></i><span>Priority: ${g.priority.charAt(0).toUpperCase() + g.priority.slice(1)}</span></div>
                        <div class="goal-status ${g.status}"><div class="status-dot"></div><span>${g.status.charAt(0).toUpperCase() + g.status.slice(1)}</span></div>
                    </div>
                    <div class="goal-body">
                        <h3>${g.title}</h3>
                        <p>${g.description || g.desc || ''}</p>
                        <div class="goal-progress">
                            <div class="progress-bar"><div class="progress-fill" style="width: ${g.progress}%"></div></div>
                            <span class="progress-text">${g.progress}% complete</span>
                        </div>
                    </div>
                    <div class="goal-footer">
                        <button class="btn btn-outline btn-sm mark-complete"><i class="fas fa-check"></i><span>Mark Complete</span></button>
                        <button class="btn btn-outline btn-sm delete-goal"><i class="fas fa-trash"></i></button>
                    </div>
                </div>
            `).join("");
            
            document.querySelectorAll('.mark-complete').forEach(btn => {
                btn.addEventListener('click', async function() {
                    const goalId = this.closest('.goal-card').dataset.id;
                    try {
                        await API.completeGoal(goalId);
                        this.closest('.goal-card').querySelector('.goal-status').innerHTML = '<div class="status-dot" style="background:var(--success)"></div><span>Completed</span>';
                        this.remove();
                        showNotification('Goal completed!', 'success');
                    } catch (error) {
                        showNotification('Failed to complete goal', 'error');
                    }
                });
            });
            
            document.querySelectorAll('.delete-goal').forEach(btn => {
                btn.addEventListener('click', async function() {
                    if (confirm("Delete goal?")) {
                        const goalId = this.closest('.goal-card').dataset.id;
                        this.closest('.goal-card').remove();
                        showNotification('Goal deleted', 'success');
                    }
                });
            });
        } catch (error) {
            console.error('Failed to load goals:', error);
            showNotification('Failed to load goals', 'error');
        }
    },

    showCreateGoalModal() {
        let modal = document.getElementById('createGoalModal');
        if (!modal) {
            // Create modal if it doesn't exist
            const goalsView = document.querySelector(".workspace-view[data-view='goals']");
            if (!goalsView) return;
            
            const modalHTML = `
                <div class="modal-overlay" id="createGoalModal">
                    <div class="modal-dialog">
                        <div class="modal-header">
                            <h2>Create New Goal</h2>
                            <button class="modal-close" type="button">×</button>
                        </div>
                        <div class="modal-body">
                            <form id="goalForm">
                                <div class="form-group">
                                    <label for="goalTitle">Goal Title *</label>
                                    <input type="text" id="goalTitle" name="title" placeholder="Enter goal title" required>
                                </div>
                                <div class="form-group">
                                    <label for="goalDescription">Description</label>
                                    <textarea id="goalDescription" name="description" placeholder="Enter goal description" rows="3"></textarea>
                                </div>
                                <div class="form-group">
                                    <label for="goalPriority">Priority</label>
                                    <select id="goalPriority" name="priority">
                                        <option value="low">Low</option>
                                        <option value="medium" selected>Medium</option>
                                        <option value="high">High</option>
                                    </select>
                                </div>
                                <div class="form-group">
                                    <label for="goalProgress">Initial Progress (%)</label>
                                    <input type="number" id="goalProgress" name="progress" min="0" max="100" value="0" placeholder="0">
                                </div>
                                <div class="form-group">
                                    <label for="goalTarget">Target Value</label>
                                    <input type="text" id="goalTarget" name="target" placeholder="e.g., 100, 50%, 10 hours">
                                </div>
                            </form>
                        </div>
                        <div class="modal-footer">
                            <button class="btn-secondary" type="button">Cancel</button>
                            <button class="btn-primary" type="button">Create Goal</button>
                        </div>
                    </div>
                </div>
            `;
            goalsView.insertAdjacentHTML('beforeend', modalHTML);
            
            // Setup event listeners after creating modal
            modal = document.getElementById('createGoalModal');
            modal.querySelector('.modal-close').addEventListener('click', () => {
                modal.style.display = 'none';
            });
            modal.querySelector('.btn-secondary').addEventListener('click', () => {
                modal.style.display = 'none';
            });
            modal.querySelector('.btn-primary').addEventListener('click', () => {
                this.handleCreateGoal();
            });
        }
        modal.style.display = 'flex';
    },

    handleCreateGoal() {
        const title = document.getElementById('goalTitle').value.trim();
        const description = document.getElementById('goalDescription').value.trim();
        const priority = document.getElementById('goalPriority').value;
        const progress = parseInt(document.getElementById('goalProgress').value) || 0;
        const target = document.getElementById('goalTarget').value.trim();

        if (!title) {
            showNotification('Goal title is required', 'error');
            return;
        }

        API.createGoal({
            title,
            description: description || 'No description',
            priority: priority || 'medium',
            progress,
            target: target || 'Not specified',
            completed: false,
            createdAt: new Date().toISOString()
        }).then(() => {
            showNotification('Goal created successfully', 'success');
            document.getElementById('createGoalModal').style.display = 'none';
            document.getElementById('goalForm').reset();
            this.loadGoals();
        }).catch(error => {
            console.error('Failed to create goal:', error);
            showNotification('Failed to create goal', 'error');
        });
    },

    async loadHealth() {
        try {
            const data = await API.getHealth();
            const container = document.querySelector(".workspace-view[data-view='health']");
            if (!container) return;
            
            // Health summary
            const statusEl = container.querySelector('.system-status') || (() => {
                const el = document.createElement('div');
                el.className = 'system-status';
                container.insertBefore(el, container.querySelector('.report-items'));
                return el;
            })();
            
            statusEl.innerHTML = `
                <div class="status-grid">
                    <div class="status-card">
                        <div class="status-label">Database</div>
                        <div class="status-value ${data.db === 'connected' ? 'success' : 'error'}">
                            <i class="fas fa-${data.db === 'connected' ? 'check-circle' : 'times-circle'}"></i>
                            ${data.db === 'connected' ? 'Connected' : 'Disconnected'}
                        </div>
                    </div>
                    <div class="status-card">
                        <div class="status-label">System</div>
                        <div class="status-value success">
                            <i class="fas fa-check-circle"></i>
                            ${data.status || 'Healthy'}
                        </div>
                    </div>
                    <div class="status-card">
                        <div class="status-label">Ollama</div>
                        <div class="status-value ${data.ollama_available ? 'success' : 'warning'}">
                            <i class="fas fa-${data.ollama_available ? 'check-circle' : 'exclamation-circle'}"></i>
                            ${data.ollama_available ? 'Available' : 'Offline (heuristics)'}
                        </div>
                    </div>
                </div>
            `;
            
            const report = container.querySelector(".report-items");
            if (!report) return;
            
            // Get recent health check if available
            const healthData = data.system || {};
            const issues = [];
            
            if (healthData.cpu && healthData.cpu.percent > 80) {
                issues.push({
                    type: 'warning',
                    title: 'High CPU Usage',
                    desc: `CPU is at ${healthData.cpu.percent}%. Consider closing unnecessary applications.`
                });
            }
            
            if (healthData.memory && healthData.memory.percent > 80) {
                issues.push({
                    type: 'warning',
                    title: 'Memory Usage High',
                    desc: `Memory is at ${healthData.memory.percent}%. Free up some RAM.`
                });
            }
            
            if (healthData.disk && healthData.disk.percent > 90) {
                issues.push({
                    type: 'error',
                    title: 'Disk Space Low',
                    desc: `Disk is ${healthData.disk.percent}% full. Free up space soon.`
                });
            }
            
            if (issues.length === 0) {
                report.innerHTML = `
                    <div class="report-item success">
                        <div class="item-icon"><i class="fas fa-check-circle"></i></div>
                        <div class="item-content">
                            <h5>All Systems Operational</h5>
                            <p>No issues detected. System is running smoothly.</p>
                            ${healthData.cpu ? `<small>CPU: ${healthData.cpu.percent}% | RAM: ${healthData.memory.used_gb}/${healthData.memory.total_gb}GB | Disk: ${healthData.disk.free_gb}GB free</small>` : ''}
                        </div>
                    </div>
                `;
            } else {
                report.innerHTML = issues.map(i => `
                    <div class="report-item ${i.type}">
                        <div class="item-icon"><i class="fas fa-${i.type === 'warning' ? 'exclamation-triangle' : i.type === 'error' ? 'times-circle' : 'info-circle'}"></i></div>
                        <div class="item-content">
                            <h5>${i.title}</h5>
                            <p>${i.desc}</p>
                        </div>
                    </div>
                `).join("");
            }
        } catch (error) {
            console.error('Failed to load health:', error);
            showNotification('Failed to load health data', 'error');
        }
    },

    async loadLogs() {
        try {
            const data = await API.getLogs('all', 100);
            const thoughts = document.querySelector(".thought-messages");
            const actions = document.querySelector(".log-entries");
            if (!thoughts || !actions) return;

            // Separate logs by type
            const thoughtLogs = data.filter(log => ['info', 'decision'].includes(log.type));
            const actionLogs = data.filter(log => ['command', 'action'].includes(log.type));

            thoughts.innerHTML = thoughtLogs.map(t => {
                const time = new Date(t.timestamp.$date || t.timestamp).toLocaleTimeString();
                return `
                    <div class="thought-message ${t.type}">
                        <div class="thought-timestamp">${time}</div>
                        <div class="thought-content">
                            <div class="thought-header"><span class="thought-type">${t.type.charAt(0).toUpperCase() + t.type.slice(1)}</span></div>
                            <p>${t.message}</p>
                        </div>
                    </div>
                `;
            }).join("");

            actions.innerHTML = actionLogs.map(a => {
                const time = new Date(a.timestamp.$date || a.timestamp).toLocaleTimeString();
                return `
                    <div class="log-entry success">
                        <div class="log-time">${time}</div>
                        <div class="log-action">${a.message}</div>
                        <div class="log-duration">-</div>
                    </div>
                `;
            }).join("");
            
            // If no logs, show empty state
            if (thoughtLogs.length === 0) {
                thoughts.innerHTML = '<p style="padding: 1rem; color: var(--text-secondary);">No thoughts logged yet</p>';
            }
            if (actionLogs.length === 0) {
                actions.innerHTML = '<p style="padding: 1rem; color: var(--text-secondary);">No actions logged yet</p>';
            }
        } catch (error) {
            console.error('Failed to load logs:', error);
            showNotification('Failed to load logs', 'error');
        }
    },

    async loadCodeUnderstanding() {
        const fileList = document.querySelector('.file-list');
        if (fileList) {
            fileList.innerHTML = '<p style="padding: 1rem; color: var(--text-secondary);">No files available yet</p>';
        }

        const routes = document.querySelector('#routesPanel .explanation-content');
        const auth = document.querySelector('#authPanel .explanation-content');
        const calls = document.querySelector('#callsPanel .explanation-content');
        if (routes) routes.innerHTML = '<p style="padding: 1rem; color: var(--text-secondary);">No routes available yet</p>';
        if (auth) auth.innerHTML = '<p style="padding: 1rem; color: var(--text-secondary);">No auth data available yet</p>';
        if (calls) calls.innerHTML = '<p style="padding: 1rem; color: var(--text-secondary);">No call graph data available yet</p>';
    },

    showCreateWorkflowModal() {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.id = 'createWorkflowModal';
        modal.innerHTML = `
            <div class="modal-dialog" style="max-width: 500px;">
                <div class="modal-header">
                    <h3><i class="fas fa-plus"></i> Create Workflow</h3>
                    <button class="btn-close" onclick="document.getElementById('createWorkflowModal')?.remove();"><i class="fas fa-times"></i></button>
                </div>
                <div class="modal-body">
                    <div class="form-group">
                        <label>Workflow Name *</label>
                        <input type="text" id="workflowName" placeholder="e.g., deploy-app" class="form-control">
                    </div>
                    <div class="form-group">
                        <label>Description</label>
                        <textarea id="workflowDesc" placeholder="What does this workflow do?" class="form-control" rows="2"></textarea>
                    </div>
                    <div class="form-group">
                        <label>Steps (one per line)</label>
                        <textarea id="workflowSteps" placeholder="npm install\nnpm start" class="form-control" rows="4"></textarea>
                    </div>
                    <div class="form-group">
                        <label>Trigger</label>
                        <input type="text" id="workflowTrigger" placeholder="e.g., manual" class="form-control" value="manual">
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-outline" onclick="document.getElementById('createWorkflowModal')?.remove()">Cancel</button>
                    <button class="btn btn-primary" id="createWorkflowSubmit">Create</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        modal.querySelector('#createWorkflowSubmit')?.addEventListener('click', async () => {
            const name = modal.querySelector('#workflowName').value.trim();
            if (!name) {
                showNotification('Workflow name is required', 'error');
                return;
            }
            
            try {
                const steps = modal.querySelector('#workflowSteps').value
                    .split('\n')
                    .map(s => s.trim())
                    .filter(s => s);
                
                await API.createWorkflow({
                    name,
                    description: modal.querySelector('#workflowDesc').value || 'No description',
                    steps: steps.length > 0 ? steps : ['Manual execution'],
                    trigger: modal.querySelector('#workflowTrigger').value || 'manual'
                });
                
                showNotification(`✓ Workflow "${name}" created`, 'success');
                modal.remove();
                await ViewLoader.loadWorkflows();
            } catch (error) {
                console.error('Workflow creation error:', error);
                showNotification('Failed to create workflow: ' + error.message, 'error');
            }
        });
    }
};