/**
 * Projects View - Wired with modals and API calls
 */

window.loadProjects = async function loadProjects() {
  try {
    const projects = await api('/projects');
    const list = document.getElementById('projects-list');
    
    if (!list) {
      console.warn('projects-list element not found in DOM');
      return;
    }
    
    if (!projects || !Array.isArray(projects) || projects.length === 0) {
      list.innerHTML = `
        <div class="empty-state">
          <p>No projects found.</p>
          <button class="btn btn-primary" id="create-first-project">Create Project</button>
        </div>
      `;
      document.getElementById('create-first-project')?.addEventListener('click', openNewProjectModal);
      return;
    }

    list.innerHTML = projects.map(p => {
      const projectId = p._id && p._id.$oid ? p._id.$oid : (p._id || 'unknown');
      const type = (p.type || 'generic').toLowerCase();
      const health = (p.health || 'good').toLowerCase();
      const healthClass = ['good', 'warning', 'error'].includes(health) ? health : 'good';
      const healthText = p.healthMessage || (healthClass === 'good' ? 'Health: Good' : healthClass === 'warning' ? 'Needs attention' : 'Health: Error');
      const lastOpened = p.lastOpened || '—';
      const gitBranch = p.gitBranch || 'main';
      const iconClass = type === 'react' ? 'fab fa-react' : type === 'flask' ? 'fab fa-python' : type === 'node' ? 'fab fa-node-js' : 'fas fa-code';

      return `
        <div class="project-card" data-id="${projectId}">
          <div class="project-header">
            <div class="project-type ${type}">
              <i class="${iconClass}"></i>
              <span>${type.charAt(0).toUpperCase() + type.slice(1)}</span>
            </div>
            <div class="project-actions">
              <button class="btn-icon-sm" data-action="menu">
                <i class="fas fa-ellipsis-v"></i>
              </button>
            </div>
          </div>

          <div class="project-body">
            <h3>${p.name || 'Unnamed'}</h3>
            <p>${p.description || ''}</p>

            <div class="project-meta">
              <span class="meta-item">
                <i class="fas fa-clock"></i>
                <span>Last opened: ${lastOpened}</span>
              </span>
              <span class="meta-item">
                <i class="fas fa-code-branch"></i>
                <span>Git: ${gitBranch}</span>
              </span>
            </div>

            <div class="project-health ${healthClass}">
              <div class="health-icon">
                <i class="${healthClass === 'good' ? 'fas fa-check-circle' : healthClass === 'warning' ? 'fas fa-exclamation-triangle' : 'fas fa-times-circle'}"></i>
              </div>
              <span>${healthText}</span>
            </div>
          </div>

          <div class="project-footer">
            <button class="btn btn-outline btn-sm" data-action="run">
              <i class="fas fa-play"></i>
              <span>Run</span>
            </button>
            <button class="btn btn-outline btn-sm" data-action="explain">
              <i class="fas fa-info-circle"></i>
              <span>Explain</span>
            </button>
            <button class="btn btn-outline btn-sm" data-action="delete">
              <i class="fas fa-trash"></i>
            </button>
          </div>

          <div class="project-menu" data-menu>
            <div class="project-menu-item" data-action="select"><i class="fas fa-check"></i> Select</div>
            <div class="project-menu-item" data-action="run"><i class="fas fa-play"></i> Run</div>
            <div class="project-menu-item" data-action="explain"><i class="fas fa-info-circle"></i> Explain</div>
            <div class="project-menu-item" data-action="fix"><i class="fas fa-wrench"></i> Fix</div>
            <div class="project-menu-item" data-action="delete"><i class="fas fa-trash"></i> Delete</div>
          </div>
        </div>
      `;
    }).join('');
    
    // Store projects for search
    window.allProjects = projects;
    
    // Add search event listener
    const projectsView = document.getElementById('projectsView');
    if (projectsView) {
      const searchInput = projectsView.querySelector('input[type="text"]');
      if (searchInput) {
        searchInput.addEventListener('input', function(e) {
          const searchTerm = e.target.value.toLowerCase();
          const cards = list.querySelectorAll('.project-card');
          
          cards.forEach(card => {
            const title = card.querySelector('h3')?.textContent.toLowerCase() || '';
            const desc = card.querySelector('p')?.textContent.toLowerCase() || '';
            const type = card.querySelector('.project-type span')?.textContent.toLowerCase() || '';
            
            if (title.includes(searchTerm) || desc.includes(searchTerm) || type.includes(searchTerm)) {
              card.style.display = 'block';
            } else {
              card.style.display = 'none';
            }
          });
        });
      }
    }
    
    // Use event delegation instead of individual listeners
    list.onclick = (e) => {
      const menuBtn = e.target.closest('[data-action="menu"]');
      const actionBtn = e.target.closest('[data-action="delete"], [data-action="explain"], [data-action="run"], [data-action="fix"], [data-action="select"]');

      const card = e.target.closest('.project-card');
      const projectId = card?.dataset.id;

      if (menuBtn && card) {
        list.querySelectorAll('[data-menu]').forEach(menu => menu.classList.remove('open'));
        const menu = card.querySelector('[data-menu]');
        if (menu) menu.classList.toggle('open');
        return;
      }

      if (actionBtn && projectId) {
        const action = actionBtn.getAttribute('data-action');
        if (action === 'delete') return deleteProject(projectId);
        if (action === 'select') {
          const name = card.querySelector('h3')?.textContent || 'Unnamed';
          const currentName = document.getElementById('currentProjectName');
          if (currentName) currentName.textContent = name;
          try {
            const savedState = localStorage.getItem('valAppState');
            const parsedState = savedState ? JSON.parse(savedState) : {};
            localStorage.setItem('valAppState', JSON.stringify({
              ...parsedState,
              currentProject: projectId
            }));
            localStorage.setItem('currentProjectId', projectId);
            localStorage.setItem('currentProjectName', name);
          } catch (err) {
            console.warn('Failed to persist project selection:', err);
          }
          fetch(`/api/projects/select/${projectId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
          }).catch(err => console.warn('Project selection sync failed:', err));
          toast(`Selected ${name}`);
          return;
        }
        if (action === 'explain') return toast('Explain not implemented yet', false);
        if (action === 'run') return toast('Run not implemented yet', false);
        if (action === 'fix') return toast('Fix not implemented yet', false);
      }
    };
  } catch (err) {
    console.error('Failed to load projects:', err);
  }
}

function openNewProjectModal() {
  console.log('openNewProjectModal called');
  openModal(
    'Create New Project',
    `
      <div class="form-group">
        <label for="p-name">Project Name</label>
        <input id="p-name" name="projectName" type="text" placeholder="my-awesome-project" class="form-control">
      </div>
      <div class="form-group">
        <label for="p-desc">Description</label>
        <textarea id="p-desc" name="projectDescription" placeholder="What is this project about?" class="form-control"></textarea>
      </div>
      <div class="form-group">
        <label for="p-type">Project Type</label>
        <select id="p-type" name="projectType" class="form-control">
          <option value="flask">Flask</option>
          <option value="react">React</option>
          <option value="flutter">Flutter</option>
          <option value="python">Python Script</option>
          <option value="node">Node.js</option>
        </select>
      </div>
    `,
    async () => {
      const name = document.getElementById('p-name').value;
      const desc = document.getElementById('p-desc').value;
      const type = document.getElementById('p-type').value;

      if (!name.trim()) {
        toast('Project name is required', false);
        return;
      }

      console.log('Creating project:', { name, desc, type });

      try {
        const result = await api('/projects', 'POST', {
          name: name,
          description: desc,
          type: type
        });

        if (result) {
          toast('Project created successfully');
          window.loadProjects();
        } else {
          toast('Failed to create project', false);
        }
      } catch (err) {
        console.error('Project creation error:', err);
        toast('Error creating project', false);
      }
    }
  );
};

window.deleteProject = function deleteProject(id) {
  confirmAction('delete_project', async () => {
    const result = await api(`/projects/${id}`, 'DELETE');
    if (result) {
      toast('Project deleted');
      window.loadProjects();
    } else {
      toast('Failed to delete project', false);
    }
  });
};

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function() {
    const projectsTab = document.querySelector('[data-view="projects"]');
    if (projectsTab) {
      projectsTab.addEventListener('click', window.loadProjects);
    }

    const projectsView = document.getElementById('projectsView');
    if (projectsView && projectsView.classList.contains('active')) {
      window.loadProjects();
    }
  });
} else {
  const projectsTab = document.querySelector('[data-view="projects"]');
  if (projectsTab) {
    projectsTab.addEventListener('click', window.loadProjects);
  }

  const projectsView = document.getElementById('projectsView');
  if (projectsView && projectsView.classList.contains('active')) {
    window.loadProjects();  }
}