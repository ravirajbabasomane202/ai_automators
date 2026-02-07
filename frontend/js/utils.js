// js/utils.js - Shared Utility Functions

// Notification system
window.showNotification = function(message, type = 'info', duration = 3000) {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.innerHTML = `
        <div class="notification-content">
            <i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : type === 'warning' ? 'exclamation-triangle' : 'info-circle'}"></i>
            <span>${message}</span>
        </div>
    `;
    
    const container = document.querySelector('.notifications') || (() => {
        const c = document.createElement('div');
        c.className = 'notifications';
        document.body.appendChild(c);
        return c;
    })();
    
    container.appendChild(notification);
    
    setTimeout(() => {
        notification.classList.add('fade-out');
        setTimeout(() => notification.remove(), 300);
    }, duration);
};

// Log entry helper
window.addLogEntry = function(message, type = 'info') {
    const logsContent = document.querySelector('.console-live-logs .logs-content');
    if (!logsContent) return;
    
    const logLine = document.createElement('div');
    logLine.className = `log-line ${type}`;
    logLine.innerHTML = `
        <span class="log-time">${new Date().toLocaleTimeString()}</span>
        <span class="log-message">${message}</span>
    `;
    
    logsContent.insertBefore(logLine, logsContent.firstChild);
    
    // Keep only last 50 logs
    while (logsContent.children.length > 50) {
        logsContent.removeChild(logsContent.lastChild);
    }
};

// Safety confirmation modal
window.showSafetyConfirmation = function(command, intent) {
    const modal = `
        <div class="modal-overlay" id="safetyModal">
            <div class="modal-dialog">
                <div class="modal-header safety-warning">
                    <h3><i class="fas fa-shield-alt"></i> Safety Check Required</h3>
                </div>
                <div class="modal-body">
                    <p><strong>Command:</strong> <code>${command}</code></p>
                    <p><strong>Action:</strong> <code>${intent.action}</code></p>
                    <p><strong>Confidence:</strong> ${(intent.confidence * 100).toFixed(0)}%</p>
                    <div class="safety-note">
                        <i class="fas fa-info-circle"></i>
                        <span>This action is marked as potentially dangerous. Please confirm you want to proceed.</span>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-outline" id="safetyCancel">Cancel</button>
                    <button class="btn btn-primary safety-confirm" id="safetyConfirm">Proceed</button>
                </div>
            </div>
        </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modal);
    
    const modalEl = document.getElementById('safetyModal');
    const confirmBtn = document.getElementById('safetyConfirm');
    const cancelBtn = document.getElementById('safetyCancel');
    
    return new Promise((resolve) => {
        confirmBtn?.addEventListener('click', () => {
            modalEl.remove();
            resolve(true);
        });
        
        cancelBtn?.addEventListener('click', () => {
            modalEl.remove();
            resolve(false);
        });
        
        modalEl?.addEventListener('click', (e) => {
            if (e.target === modalEl) {
                modalEl.remove();
                resolve(false);
            }
        });
    });
};

// Modal management
window.showModal = function(title, content, buttons = []) {
    const modal = `
        <div class="modal-overlay">
            <div class="modal-dialog">
                <div class="modal-header">
                    <h3>${title}</h3>
                    <button class="btn-close"><i class="fas fa-times"></i></button>
                </div>
                <div class="modal-body">${content}</div>
                <div class="modal-footer">
                    ${buttons.map(btn => `
                        <button class="btn ${btn.class || 'btn-outline'}" data-action="${btn.action}">
                            ${btn.text}
                        </button>
                    `).join('')}
                </div>
            </div>
        </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modal);
    const overlay = document.querySelector('.modal-overlay');
    const closeBtn = overlay.querySelector('.btn-close');
    
    const cleanup = () => overlay.remove();
    closeBtn?.addEventListener('click', cleanup);
    overlay?.addEventListener('click', (e) => {
        if (e.target === overlay) cleanup();
    });
    
    // Button handlers
    overlay?.querySelectorAll('[data-action]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            const action = btn.dataset.action;
            const callback = buttons.find(b => b.action === action)?.callback;
            if (callback) callback();
            cleanup();
        });
    });
};

// Form validation
window.validateForm = function(formData) {
    const errors = [];
    
    Object.entries(formData).forEach(([field, value]) => {
        if (typeof value === 'object' && value !== null) {
            if (value.required && !value.value) {
                errors.push(`${field} is required`);
            }
            if (value.minLength && value.value.length < value.minLength) {
                errors.push(`${field} must be at least ${value.minLength} characters`);
            }
            if (value.pattern && !value.pattern.test(value.value)) {
                errors.push(`${field} format is invalid`);
            }
        }
    });
    
    return errors;
};

// API error handler
window.handleApiError = function(error, context = '') {
    console.error(`API Error${context ? ' (' + context + ')' : ''}:`, error);
    
    let message = 'An error occurred';
    
    if (error.message === 'Failed to fetch') {
        message = 'Network error. Please check your connection.';
    } else if (error.status === 401) {
        message = 'Unauthorized. Please check your credentials.';
    } else if (error.status === 404) {
        message = 'Resource not found.';
    } else if (error.status === 500) {
        message = 'Server error. Please try again later.';
    } else if (error.message) {
        message = error.message;
    }
    
    showNotification(message, 'error');
    return message;
};

// Debounce helper
window.debounce = function(func, delay) {
    let timeoutId;
    return function(...args) {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => func(...args), delay);
    };
};

// Throttle helper
window.throttle = function(func, limit) {
    let inThrottle;
    return function(...args) {
        if (!inThrottle) {
            func(...args);
            inThrottle = true;
            setTimeout(() => inThrottle = false, limit);
        }
    };
};

// Storage helpers
window.storage = {
    set: (key, value) => localStorage.setItem(key, JSON.stringify(value)),
    get: (key) => {
        try {
            return JSON.parse(localStorage.getItem(key));
        } catch (e) {
            return null;
        }
    },
    remove: (key) => localStorage.removeItem(key),
    clear: () => localStorage.clear()
};

// Loading state management
window.setLoadingState = function(element, isLoading, message = 'Loading...') {
    if (isLoading) {
        element.disabled = true;
        element.dataset.originalHTML = element.innerHTML;
        element.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${message}`;
        element.classList.add('loading');
    } else {
        element.disabled = false;
        element.innerHTML = element.dataset.originalHTML || 'Done';
        element.classList.remove('loading');
    }
};

// Keyboard shortcuts
window.registerShortcut = function(key, ctrl = false, shift = false, alt = false, callback) {
    document.addEventListener('keydown', (e) => {
        if (e.key === key && 
            e.ctrlKey === ctrl && 
            e.shiftKey === shift && 
            e.altKey === alt) {
            e.preventDefault();
            callback(e);
        }
    });
};

// Time formatting
window.formatTime = function(date) {
    return new Date(date).toLocaleTimeString();
};

window.formatDateTime = function(date) {
    return new Date(date).toLocaleString();
};

window.timeAgo = function(date) {
    const now = new Date();
    const then = new Date(date);
    const diff = now - then;
    
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    
    if (days > 0) return `${days}d ago`;
    if (hours > 0) return `${hours}h ago`;
    if (minutes > 0) return `${minutes}m ago`;
    return 'Just now';
};

console.log('✓ Utils loaded');
