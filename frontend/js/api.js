/**
 * VAL API Client (v2.0)
 * Real API calls to Flask backend endpoints
 */

const API_BASE = 'http://localhost:5000/api';

const ApiClient = {
  async request(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`;
    const defaultOptions = {
      headers: {
        'Content-Type': 'application/json',
      },
    };

    try {
      const response = await fetch(url, { ...defaultOptions, ...options });
      
      if (!response.ok && response.status !== 202) {
        console.warn(`API ${response.status}: ${endpoint}`);
      }
      
      return await response.json();
    } catch (error) {
      console.error('API request failed:', error);
      return { error: error.message };
    }
  },

  // ========================================================================
  // HEALTH & STATUS
  // ========================================================================

  async getHealth() {
    return this.request('/health');
  },

  async scanHealth(projectId = null) {
    return this.request('/health/scan', {
      method: 'POST',
      body: JSON.stringify(projectId ? { project_id: projectId } : {})
    });
  },

  // ========================================================================
  // INTENT & ROUTING
  // ========================================================================

  async extractIntent(command, projectId) {
    return this.request('/intent/extract', {
      method: 'POST',
      body: JSON.stringify({ command, project_id: projectId })
    });
  },

  async routeIntent(intent) {
    return this.request('/intent/route', {
      method: 'POST',
      body: JSON.stringify({ intent })
    });
  },

  // ========================================================================
  // PROJECTS
  // ========================================================================

  async getProjects() {
    return this.request('/projects');
  },

  async getProject(projectId) {
    return this.request(`/projects/${projectId}`);
  },

  async createProject(projectData) {
    return this.request('/projects', {
      method: 'POST',
      body: JSON.stringify(projectData)
    });
  },

  async updateProject(projectId, updates) {
    return this.request(`/projects/${projectId}`, {
      method: 'PUT',
      body: JSON.stringify(updates)
    });
  },

  async deleteProject(projectId) {
    return this.request(`/projects/${projectId}`, {
      method: 'DELETE'
    });
  },

  // ========================================================================
  // BLUEPRINTS
  // ========================================================================

  async generateBlueprint(description, type = 'generic') {
    return this.request('/blueprint/generate', {
      method: 'POST',
      body: JSON.stringify({ description, type })
    });
  },

  async applyBlueprint(projectId, blueprint) {
    return this.request('/blueprint/apply', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId, blueprint })
    });
  },

  // ========================================================================
  // WORKFLOWS
  // ========================================================================

  async getWorkflows() {
    return this.request('/workflows');
  },

  async createWorkflow(workflowData) {
    return this.request('/workflows', {
      method: 'POST',
      body: JSON.stringify(workflowData)
    });
  },

  async executeWorkflow(workflowId) {
    return this.request(`/workflows/${workflowId}/execute`, {
      method: 'POST'
    });
  },

  // ========================================================================
  // MEMORY
  // ========================================================================

  async getMemory(category = null) {
    let endpoint = '/memory';
    if (category) endpoint += `?category=${category}`;
    return this.request(endpoint);
  },

  async addMemory(memoryData) {
    return this.request('/memory', {
      method: 'POST',
      body: JSON.stringify(memoryData)
    });
  },

  async initializeMemory() {
    return this.request('/memory/initialize', {
      method: 'POST'
    });
  },

  // ========================================================================
  // PREFERENCES
  // ========================================================================

  async getPreferences() {
    return this.request('/preferences');
  },

  async updatePreferences(preferences) {
    return this.request('/preferences', {
      method: 'PUT',
      body: JSON.stringify(preferences)
    });
  },

  // ========================================================================
  // GOALS
  // ========================================================================

  async getGoals() {
    return this.request('/goals');
  },

  async createGoal(goalData) {
    return this.request('/goals', {
      method: 'POST',
      body: JSON.stringify(goalData)
    });
  },

  // ========================================================================
  // LOGS
  // ========================================================================

  async getLogs(type = 'all', limit = 100) {
    let endpoint = `/logs?limit=${limit}`;
    if (type !== 'all') endpoint += `&type=${type}`;
    return this.request(endpoint);
  },

  async addLog(logData) {
    return this.request('/logs', {
      method: 'POST',
      body: JSON.stringify(logData)
    });
  },

  // ========================================================================
  // UNDO
  // ========================================================================

  async listUndoOperations() {
    return this.request('/undo/list');
  },

  async undoLast() {
    return this.request('/undo/last', {
      method: 'POST'
    });
  },

  // ========================================================================
  // GOALS (Additional methods)
  // ========================================================================

  async completeGoal(goalId) {
    return this.request(`/goals/${goalId}/complete`, {
      method: 'PUT'
    });
  },

  async deleteGoal(goalId) {
    return this.request(`/goals/${goalId}`, {
      method: 'DELETE'
    });
  },

  // ========================================================================
  // PROJECTS (Additional methods)
  // ========================================================================

  async runProject(projectId) {
    return this.request(`/projects/${projectId}/run`, {
      method: 'POST'
    });
  },

  // ========================================================================
  // PROJECT FILE OPERATIONS (NEW!)
  // ========================================================================

  async listProjectFiles(projectId) {
    return this.request(`/projects/${projectId}/files`);
  },

  async readProjectFile(projectId, filePath) {
    return this.request(`/projects/${projectId}/file?path=${encodeURIComponent(filePath)}`);
  },

  async updateProjectFile(projectId, filePath, content) {
    return this.request(`/projects/${projectId}/file`, {
      method: 'PUT',
      body: JSON.stringify({ path: filePath, content })
    });
  },

  // ========================================================================
  // AI-POWERED FILE OPERATIONS (NEW!)
  // ========================================================================

  async modifyFileWithAI(projectId, filePath, instruction) {
    return this.request(`/projects/${projectId}/file/modify`, {
      method: 'POST',
      body: JSON.stringify({ path: filePath, instruction })
    });
  },

  async createFileWithAI(projectId, filePath, instruction) {
    return this.request(`/projects/${projectId}/file/create`, {
      method: 'POST',
      body: JSON.stringify({ path: filePath, instruction })
    });
  },

  // ========================================================================
  // WORKFLOWS (Additional methods)
  // ========================================================================

  async deleteWorkflow(workflowId) {
    return this.request(`/workflows/${workflowId}`, {
      method: 'DELETE'
    });
  }
};

// Make it globally available
const API = ApiClient;
window.ApiClient = ApiClient;
window.API = API;

