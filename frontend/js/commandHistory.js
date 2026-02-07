/**
 * Command History Manager
 * 
 * Manages command history with localStorage persistence.
 * Provides View (read-only) and Repeat (new session) functionality.
 * 
 * Architecture:
 * - Save on "executed" or "failed" states only
 * - Maximum 20 commands (auto-delete oldest)
 * - Persist to localStorage for cross-session continuity
 */

class CommandHistory {
    constructor(maxItems = 20) {
        this.maxItems = maxItems;
        this.storageKey = 'val_command_history';
        this.history = this.loadFromStorage();
    }

    /**
     * Load history from localStorage
     */
    loadFromStorage() {
        try {
            const stored = localStorage.getItem(this.storageKey);
            if (!stored) return [];
            
            const parsed = JSON.parse(stored);
            // Validate structure
            if (!Array.isArray(parsed)) return [];
            
            return parsed;
        } catch (error) {
            console.error('Failed to load command history:', error);
            return [];
        }
    }

    /**
     * Save history to localStorage
     */
    saveToStorage() {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(this.history));
            return true;
        } catch (error) {
            console.error('Failed to save command history:', error);
            return false;
        }
    }

    /**
     * Create a history item from a command session
     * 
     * @param {CommandSession} session - The completed command session
     * @returns {Object} History item
     */
    createHistoryItem(session) {
        if (!session) {
            throw new Error('Cannot create history item: session is null');
        }

        const item = {
            id: session.id,
            command: session.rawCommand,
            status: session.status, // executed, failed, planned, simulated
            confidence: session.intent?.confidence || 0,
            projectName: session.execution?.project?.name || null,
            createdAt: new Date().toISOString(),
            summary: session.plan?.summary || session.rawCommand,
            
            // Store plan and simulation for repeat functionality
            plan: session.plan ? {
                summary: session.plan.summary,
                confidence: session.plan.confidence,
                artifacts: session.plan.artifacts,
                notes: session.plan.notes
            } : null,
            
            simulation: session.simulation ? {
                tree: session.simulation.tree,
                actions: session.simulation.actions,
                conflicts: session.simulation.conflicts,
                risk: session.simulation.risk,
                file_previews: session.simulation.file_previews || {}
            } : null,

            // Store execution metadata (not full execution data)
            executionMeta: session.execution ? {
                success: session.execution.success,
                filesCreated: session.execution.filesCreated,
                foldersCreated: session.execution.foldersCreated,
                errors: session.execution.errors
            } : null
        };

        return item;
    }

    /**
     * Add a command session to history
     * Only call this for executed or failed states
     * 
     * @param {CommandSession} session
     * @returns {boolean} Success status
     */
    addToHistory(session) {
        if (!session) return false;

        // Only save executed or failed commands
        if (session.status !== 'executed' && session.status !== 'failed') {
            console.warn('Not saving to history: command not executed or failed', session.status);
            return false;
        }

        try {
            const historyItem = this.createHistoryItem(session);
            
            // Add to beginning (most recent first)
            this.history.unshift(historyItem);
            
            // Enforce max items limit
            if (this.history.length > this.maxItems) {
                this.history = this.history.slice(0, this.maxItems);
            }
            
            this.saveToStorage();
            this.notifyHistoryUpdated();
            
            return true;
        } catch (error) {
            console.error('Failed to add to history:', error);
            return false;
        }
    }

    /**
     * Get all history items
     * @returns {Array} History items
     */
    getHistory() {
        return this.history;
    }

    /**
     * Get most recent history item
     * @returns {Object|null} Most recent item or null
     */
    getLastCommand() {
        return this.history.length > 0 ? this.history[0] : null;
    }

    /**
     * Get history item by ID
     * @param {string} id
     * @returns {Object|null}
     */
    getById(id) {
        return this.history.find(item => item.id === id) || null;
    }

    /**
     * Clear all history
     */
    clearHistory() {
        this.history = [];
        this.saveToStorage();
        this.notifyHistoryUpdated();
    }

    /**
     * Remove specific history item
     * @param {string} id
     */
    removeItem(id) {
        this.history = this.history.filter(item => item.id !== id);
        this.saveToStorage();
        this.notifyHistoryUpdated();
    }

    /**
     * Notify UI that history was updated
     * Triggers custom event for UI to react
     */
    notifyHistoryUpdated() {
        window.dispatchEvent(new CustomEvent('commandHistoryUpdated', {
            detail: { history: this.history }
        }));
    }

    /**
     * Format timestamp for display
     * @param {string} isoString - ISO date string
     * @returns {string} Human-readable time
     */
    static formatTime(isoString) {
        const date = new Date(isoString);
        const now = new Date();
        const diffMs = now - date;
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);

        if (diffMins < 1) return 'Just now';
        if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
        if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
        if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
        
        return date.toLocaleDateString();
    }

    /**
     * Get status icon for history item
     * @param {string} status
     * @returns {string} Icon HTML
     */
    static getStatusIcon(status) {
        const icons = {
            'executed': '✔',
            'failed': '❌',
            'planned': '🟡',
            'simulated': '👁️'
        };
        return icons[status] || '❓';
    }

    /**
     * Get status color class
     * @param {string} status
     * @returns {string} CSS class
     */
    static getStatusClass(status) {
        const classes = {
            'executed': 'status-success',
            'failed': 'status-error',
            'planned': 'status-warning',
            'simulated': 'status-info'
        };
        return classes[status] || 'status-default';
    }
}

/**
 * Command History UI Manager
 * 
 * Handles rendering and interaction with the history panel
 */
class CommandHistoryUI {
    constructor(historyManager, sessionManager) {
        this.history = historyManager;
        this.sessionManager = sessionManager;
        this.panelElement = null;
        this.isVisible = false;

        // Listen for history updates
        window.addEventListener('commandHistoryUpdated', () => {
            this.render();
        });
    }

    /**
     * Initialize history panel
     */
    init() {
        this.createPanel();
        this.render();
    }

    /**
     * Create history panel HTML structure
     */
    createPanel() {
        // Check if panel already exists
        if (document.getElementById('commandHistoryPanel')) {
            this.panelElement = document.getElementById('commandHistoryPanel');
            return;
        }

        const panel = document.createElement('div');
        panel.id = 'commandHistoryPanel';
        panel.className = 'history-panel';
        panel.innerHTML = `
            <div class="history-header">
                <div class="history-title">
                    <i class="fas fa-history"></i>
                    <h3>Command History</h3>
                </div>
                <div class="history-actions">
                    <button class="btn-icon-sm" id="clearHistoryBtn" title="Clear history">
                        <i class="fas fa-trash"></i>
                    </button>
                    <button class="btn-icon-sm" id="closeHistoryBtn" title="Close">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
            </div>
            <div class="history-content" id="historyContent">
                <!-- History items will be rendered here -->
            </div>
        `;

        // Insert panel into DOM (at the beginning of app-container)
        const appContainer = document.querySelector('.app-container');
        if (appContainer) {
            appContainer.insertBefore(panel, appContainer.firstChild);
        } else {
            document.body.appendChild(panel);
        }

        this.panelElement = panel;

        // Wire up buttons
        const closeBtn = document.getElementById('closeHistoryBtn');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                this.hide();
            });
        }

        const clearBtn = document.getElementById('clearHistoryBtn');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                if (confirm('Clear all command history?')) {
                    this.history.clearHistory();
                }
            });
        }
    }

    /**
     * Show history panel
     */
    show() {
        if (!this.panelElement) this.init();
        this.panelElement.classList.add('visible');
        this.isVisible = true;
        this.render();
    }

    /**
     * Hide history panel
     */
    hide() {
        if (this.panelElement) {
            this.panelElement.classList.remove('visible');
        }
        this.isVisible = false;
    }

    /**
     * Toggle history panel visibility
     */
    toggle() {
        if (this.isVisible) {
            this.hide();
        } else {
            this.show();
        }
    }

    /**
     * Render history items
     */
    render() {
        if (!this.panelElement) return;

        const content = document.getElementById('historyContent');
        if (!content) {
            console.warn('History content element not found');
            return;
        }

        const items = this.history.getHistory();

        if (items.length === 0) {
            content.innerHTML = `
                <div class="history-empty">
                    <i class="fas fa-history"></i>
                    <p>No command history yet</p>
                    <p class="muted">Execute commands to build history</p>
                </div>
            `;
            return;
        }

        const html = items.map(item => this.renderHistoryItem(item)).join('');
        content.innerHTML = html;

        // Wire up buttons
        this.wireItemButtons();
    }

    /**
     * Render single history item
     * @param {Object} item - History item
     * @returns {string} HTML
     */
    renderHistoryItem(item) {
        const statusIcon = CommandHistory.getStatusIcon(item.status);
        const statusClass = CommandHistory.getStatusClass(item.status);
        const timeAgo = CommandHistory.formatTime(item.createdAt);
        const confidencePercent = Math.round((item.confidence || 0) * 100);

        return `
            <div class="history-item ${statusClass}" data-id="${item.id}">
                <div class="history-item-header">
                    <span class="history-status">${statusIcon}</span>
                    <div class="history-info">
                        <div class="history-command">${this.escapeHtml(item.command)}</div>
                        <div class="history-meta">
                            <span class="history-time">${timeAgo}</span>
                            ${item.projectName ? `<span class="history-project">📁 ${this.escapeHtml(item.projectName)}</span>` : ''}
                            <span class="history-confidence">Confidence: ${confidencePercent}%</span>
                        </div>
                    </div>
                </div>
                <div class="history-item-actions">
                    <button class="btn btn-sm btn-outline view-btn" data-id="${item.id}">
                        <i class="fas fa-eye"></i> View
                    </button>
                    <button class="btn btn-sm btn-primary repeat-btn" data-id="${item.id}">
                        <i class="fas fa-redo"></i> Repeat
                    </button>
                </div>
            </div>
        `;
    }

    /**
     * Wire up View and Repeat buttons
     */
    wireItemButtons() {
        if (!this.panelElement) return;

        // View buttons
        this.panelElement.querySelectorAll('.history-item .view-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                this.viewCommand(id);
            });
        });

        // Repeat buttons
        this.panelElement.querySelectorAll('.history-item .repeat-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                this.repeatCommand(id);
            });
        });
    }

    /**
     * View command (read-only mode)
     * @param {string} id - History item ID
     */
    viewCommand(id) {
        const item = this.history.getById(id);
        if (!item) {
            console.error('History item not found:', id);
            return;
        }

        // Switch to command view
        window.switchView('command');

        // Load command into UI (read-only)
        this.sessionManager.loadHistoryItemReadOnly(item);

        // Hide history panel
        this.hide();

        // Show notification
        if (typeof showNotification === 'function') {
            showNotification('📖 Viewing command (read-only)', 'info');
        }
    }

    /**
     * Repeat command (create new session)
     * @param {string} id - History item ID
     */
    repeatCommand(id) {
        const item = this.history.getById(id);
        if (!item) {
            console.error('History item not found:', id);
            return;
        }

        // Switch to command view
        window.switchView('command');

        // Create new session from history
        this.sessionManager.repeatCommand(item);

        // Hide history panel
        this.hide();

        // Show notification
        if (typeof showNotification === 'function') {
            showNotification('🔁 Repeating command - Review and Execute', 'success');
        }
    }

    /**
     * Escape HTML to prevent XSS
     * @param {string} text
     * @returns {string}
     */
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// Initialize global history manager
window.commandHistoryManager = new CommandHistory();
window.commandHistoryUI = null; // Will be initialized after sessionManager is ready
