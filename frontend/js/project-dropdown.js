/**
 * Project Dropdown - Enhanced UI with modern styling
 * Manages the project selector dropdown in the top bar
 */

window.ProjectDropdown = class ProjectDropdown {
    constructor() {
        this.currentProjectBtn = document.getElementById('changeProjectBtn');
        this.projectDropdown = document.getElementById('projectDropdown');
        this.projectDropdownList = document.getElementById('projectDropdownList');
        this.currentProjectName = document.getElementById('currentProjectName');
        
        this.projects = [];
        this.currentProject = null;
        this.storageKeyId = 'currentProjectId';
        this.storageKeyName = 'currentProjectName';
        
        if (!this.currentProjectBtn || !this.projectDropdown) {
            console.warn('Project dropdown elements not found');
            return;
        }
        
        this.init();
    }
    
    init() {
        // Event listeners
        this.currentProjectBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggle();
        });
        
        // Close dropdown when clicking outside
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.project-info') && this.projectDropdown.classList.contains('open')) {
                this.close();
            }
        });
        
        // Close on Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.projectDropdown.classList.contains('open')) {
                this.close();
            }
        });
        
        // Load saved selection (if any)
        this.loadSavedSelection();

        // Load projects
        this.loadProjects();
    }
    
    toggle() {
        if (this.projectDropdown.classList.contains('open')) {
            this.close();
        } else {
            this.open();
        }
    }
    
    open() {
        this.projectDropdown.classList.add('open');
        this.currentProjectBtn.setAttribute('aria-expanded', 'true');
    }
    
    close() {
        this.projectDropdown.classList.remove('open');
        this.currentProjectBtn.setAttribute('aria-expanded', 'false');
    }
    
    async loadProjects() {
        try {
            const projects = await api('/projects');
            
            if (!Array.isArray(projects)) {
                console.warn('Projects API did not return an array');
                this.renderEmptyState();
                return;
            }
            
            this.projects = projects;
            this.applyInitialSelection();
            this.renderProjects();
        } catch (error) {
            console.error('Failed to load projects:', error);
            this.renderEmptyState();
        }
    }

    getProjectId(project) {
        return project._id?.$oid || project._id || project.id || 'unknown';
    }

    loadSavedSelection() {
        try {
            const savedId = localStorage.getItem(this.storageKeyId);
            const savedName = localStorage.getItem(this.storageKeyName);

            if (savedId) {
                this.currentProject = savedId;
            }

            if (savedName && this.currentProjectName) {
                this.currentProjectName.textContent = savedName;
                this.currentProjectName.closest('.project-info')?.classList.remove('no-project');
            }
        } catch (error) {
            console.warn('Failed to load saved project selection:', error);
        }
    }

    applyInitialSelection() {
        if (!Array.isArray(this.projects) || this.projects.length === 0) {
            return;
        }

        let selectedProject = null;

        if (this.currentProject) {
            selectedProject = this.projects.find(project => this.getProjectId(project) === this.currentProject);
        }

        if (!selectedProject) {
            const savedName = localStorage.getItem(this.storageKeyName);
            if (savedName) {
                selectedProject = this.projects.find(project => (project.name || '') === savedName);
            }
        }

        if (!selectedProject) {
            selectedProject = this.projects[0];
        }

        if (selectedProject) {
            const projectId = this.getProjectId(selectedProject);
            const projectName = selectedProject.name || 'Untitled Project';
            this.currentProject = projectId;
            if (this.currentProjectName) {
                this.currentProjectName.textContent = projectName;
                this.currentProjectName.closest('.project-info')?.classList.remove('no-project');
            }
            this.persistSelection(projectId, projectName);
        }
    }
    
    renderProjects() {
        if (this.projects.length === 0) {
            this.renderEmptyState();
            return;
        }
        
        this.projectDropdownList.innerHTML = this.projects.map(project => {
            const projectId = this.getProjectId(project);
            const projectName = project.name || 'Untitled Project';
            const projectType = project.type || 'generic';
            const isActive = projectId === this.currentProject;
            const typeClass = projectType.toLowerCase();
            const typeIcon = this.getTypeIcon(projectType);
            
            return `
                <div class="project-dropdown-item${isActive ? ' active' : ''}" 
                     data-project-id="${projectId}"
                     role="option"
                     aria-selected="${isActive}">
                    <i class="${typeIcon}"></i>
                    <span class="project-item-name">${projectName}</span>
                    ${isActive ? '<i class="fas fa-check"></i>' : ''}
                </div>
            `;
        }).join('');
        
        // Add click handlers
        const items = this.projectDropdownList.querySelectorAll('.project-dropdown-item');
        items.forEach(item => {
            item.addEventListener('click', () => {
                const projectId = item.getAttribute('data-project-id');
                const projectName = item.querySelector('.project-item-name').textContent;
                this.selectProject(projectId, projectName);
            });
        });
    }
    
    renderEmptyState() {
        this.projectDropdownList.innerHTML = `
            <div style="padding: 16px; text-align: center; color: #94a3b8; font-size: 13px;">
                <p style="margin-bottom: 8px;">No projects found</p>
                <button class="btn btn-sm btn-primary" id="createFirstProject" style="width: 100%;">
                    <i class="fas fa-plus"></i> Create Project
                </button>
            </div>
        `;
        
        document.getElementById('createFirstProject')?.addEventListener('click', () => {
            this.close();
            // Trigger new project modal
            if (window.openNewProjectModal) {
                window.openNewProjectModal();
            }
        });
    }
    
    getTypeIcon(type) {
        const typeMap = {
            'react': 'fab fa-react',
            'flask': 'fab fa-python',
            'node': 'fab fa-node-js',
            'python': 'fab fa-python',
            'generic': 'fas fa-code'
        };
        return typeMap[type?.toLowerCase()] || typeMap['generic'];
    }
    
    selectProject(projectId, projectName) {
        this.currentProject = projectId;
        this.currentProjectName.textContent = projectName;
        this.currentProjectName.closest('.project-info').classList.remove('no-project');
        this.persistSelection(projectId, projectName);
        
        // Update dropdown display
        this.renderProjects();
        this.close();
        
        // Dispatch event for other parts of the app
        const event = new CustomEvent('projectSelected', {
            detail: { projectId, projectName }
        });
        window.dispatchEvent(event);
    }

    persistSelection(projectId, projectName) {
        try {
            localStorage.setItem(this.storageKeyId, projectId);
            localStorage.setItem(this.storageKeyName, projectName);
            const savedState = localStorage.getItem('valAppState');
            const parsedState = savedState ? JSON.parse(savedState) : {};
            localStorage.setItem('valAppState', JSON.stringify({
                ...parsedState,
                currentProject: projectId
            }));
        } catch (error) {
            console.warn('Failed to persist project selection:', error);
        }
    }
};

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', function() {
    window.projectDropdown = new ProjectDropdown();
});
