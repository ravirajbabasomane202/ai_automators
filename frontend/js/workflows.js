/**
 * Workflows View - Add + Repeat Last
 */

function safeClassToken(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
}

function buildGraphFromSteps(steps) {
  const nodes = [{ id: 'start', name: 'Start', type: 'start', command: '' }];
  const edges = [];
  let prevId = 'start';

  (steps || []).forEach((step, index) => {
    const nodeId = step.id || `step_${index + 1}`;
    nodes.push({
      id: nodeId,
      name: step.name || `Step ${index + 1}`,
      type: 'action',
      command: step.command || ''
    });
    edges.push({ from: prevId, to: nodeId, condition: 'always' });
    prevId = nodeId;
  });

  nodes.push({ id: 'end', name: 'End', type: 'end', command: '' });
  edges.push({ from: prevId, to: 'end', condition: 'always' });

  return { nodes, edges };
}

function getStepsFromWorkflow(workflow) {
  if (Array.isArray(workflow.steps) && workflow.steps.length > 0) {
    return workflow.steps.map((step, idx) => ({
      id: step?.id || `step_${idx + 1}`,
      name: (typeof step === 'string' ? step : (step?.name || `Step ${idx + 1}`)),
      command: (typeof step === 'string' ? '' : (step?.command || ''))
    }));
  }

  if (Array.isArray(workflow.nodes) && workflow.nodes.length > 0) {
    return workflow.nodes
      .filter(n => n.type !== 'start' && n.type !== 'end')
      .map((node, idx) => ({
        id: node?.id || `step_${idx + 1}`,
        name: node?.name || `Step ${idx + 1}`,
        command: node?.command || ''
      }));
  }

  return [];
}

function getDisplayNodes(workflow) {
  if (Array.isArray(workflow.nodes) && workflow.nodes.length > 0) {
    return workflow.nodes.filter(n => n.type !== 'start' && n.type !== 'end');
  }

  const steps = getStepsFromWorkflow(workflow);
  const graph = buildGraphFromSteps(steps);
  return graph.nodes.filter(n => n.type !== 'start' && n.type !== 'end');
}

window.loadWorkflows = async function loadWorkflows() {
  try {
    const workflows = await api('/workflows');
    const list = document.getElementById('workflows-list');
    
    if (!list) {
      console.warn('workflows-list element not found in DOM');
      return;
    }
    
    if (!workflows || !Array.isArray(workflows) || workflows.length === 0) {
      list.innerHTML = `
        <div class="empty-state">
          <i class="fas fa-sitemap fa-3x"></i>
          <h3>No Workflows Yet</h3>
          <p>Create your first workflow to automate repetitive tasks</p>
          <button class="btn btn-primary" id="create-first-workflow">
            <i class="fas fa-plus"></i>
            <span>Create Your First Workflow</span>
          </button>
        </div>
      `;
      document.getElementById('create-first-workflow')?.addEventListener('click', openAddWorkflowModal);
      return;
    }
    
    list.innerHTML = workflows.map(wf => {
      const workflowId = wf._id && wf._id.$oid ? wf._id.$oid : (wf._id || 'unknown');
      const safeId = escapeHtml(String(workflowId));
      const safeName = escapeHtml(wf.name || 'Unnamed Workflow');
      const safeDesc = escapeHtml(wf.description || 'No description provided');
      const safeTrigger = escapeHtml(wf.trigger || 'manual');
      return `
        <div class="workflow-card" data-id="${safeId}">
          <div class="workflow-header">
            <div class="workflow-trigger">
              <div class="trigger-icon">
                <i class="fas fa-${wf.trigger === 'manual' ? 'play' : 'bolt'}"></i>
              </div>
              <div class="trigger-details">
                <h4>${safeName}</h4>
                <p>Trigger: <code>${safeTrigger}</code></p>
              </div>
            </div>
            <div class="workflow-actions">
              <button class="btn btn-outline btn-sm run-workflow" data-action="run">
                <i class="fas fa-play"></i>
                <span>Run Now</span>
              </button>
            </div>
          </div>
          
          <div class="workflow-body">
            <div class="workflow-description">
              <p>${safeDesc}</p>
            </div>
            
            <div class="workflow-steps">
              ${getDisplayNodes(wf).length === 0 ? `
                <div class="workflow-step">
                  <div class="step-content">
                    <i class="fas fa-circle"></i>
                    <span>No nodes in this workflow</span>
                  </div>
                </div>
              ` : getDisplayNodes(wf).map((node, index) => `
                <div class="workflow-step">
                  <div class="step-number">${index + 1}</div>
                  <div class="step-content">
                    <i class="fas fa-${node.type === 'decision' ? 'code-branch' : node.type === 'parallel' ? 'stream' : 'cog'}"></i>
                    <span>${escapeHtml(node.name || ('Node ' + (index + 1)))}</span>
                    <small class="node-type">${escapeHtml(node.type || 'action')}</small>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
          
          <div class="workflow-footer">
            <span class="usage-count">
              <i class="fas fa-history"></i>
              <span>Used ${wf.usage_count || 0} times</span>
            </span>
            <div class="workflow-controls">
              <button class="btn-icon-sm edit-workflow" data-action="edit">
                <i class="fas fa-edit"></i>
              </button>
              <button class="btn-icon-sm delete-workflow" data-action="delete">
                <i class="fas fa-trash"></i>
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');
    
    // Add event listeners
    list.onclick = (e) => {
      const runBtn = e.target.closest('[data-action="run"]');
      const editBtn = e.target.closest('[data-action="edit"]');
      const deleteBtn = e.target.closest('[data-action="delete"]');
      const card = e.target.closest('.workflow-card');
      const workflowId = card?.dataset.id;
      
      if (runBtn && workflowId) {
        window.runWorkflow(workflowId);
      } else if (editBtn && workflowId) {
        window.editWorkflow(workflowId);
      } else if (deleteBtn && workflowId) {
        window.deleteWorkflow(workflowId);
      }
    };
    
  } catch (err) {
    console.error('Failed to load workflows:', err);
  }
};

window.openAddWorkflowModal = function openAddWorkflowModal() {
  openModal(
    'Create New Workflow',
    `
      <div class="form-group">
        <label for="wf-ai-description">Describe Workflow (AI)</label>
        <textarea id="wf-ai-description" placeholder="e.g. set up a Flask API with MongoDB and add user authentication" class="form-control" rows="2"></textarea>
        <button type="button" class="btn btn-outline btn-sm" id="generate-workflow">
          <i class="fas fa-magic"></i> Generate Steps
        </button>
      </div>
      <div class="form-group">
        <label for="wf-name">Workflow Name</label>
        <input id="wf-name" type="text" placeholder="Standard React Setup" class="form-control" required>
      </div>
      <div class="form-group">
        <label for="wf-description">Description</label>
        <textarea id="wf-description" placeholder="Automated setup for React projects..." class="form-control" rows="2"></textarea>
      </div>
      <div class="form-group">
        <label for="wf-trigger">Trigger Type</label>
        <select id="wf-trigger" class="form-control">
          <option value="manual">Manual (Run on demand)</option>
          <option value="create_react_project">After creating React project</option>
          <option value="project_created">After any project creation</option>
          <option value="git_init">After Git initialization</option>
        </select>
      </div>
      <div class="form-group">
        <label>Steps</label>
        <div id="workflow-steps">
          <div class="step-entry">
            <input type="text" placeholder="Step name" class="form-control step-name">
            <input type="text" placeholder="Command or action" class="form-control step-command">
            <button type="button" class="btn-icon-sm remove-step"><i class="fas fa-times"></i></button>
          </div>
        </div>
        <button type="button" class="btn btn-outline btn-sm" id="add-step">
          <i class="fas fa-plus"></i> Add Step
        </button>
      </div>
    `,
    async () => {
      const name = document.getElementById('wf-name').value;
      const description = document.getElementById('wf-description').value;
      const trigger = document.getElementById('wf-trigger').value;
      
      const steps = [];
      document.querySelectorAll('.step-entry').forEach(entry => {
        const stepName = entry.querySelector('.step-name').value;
        const stepCommand = entry.querySelector('.step-command').value;
        if (stepName && stepCommand) {
          steps.push({
            name: stepName,
            command: stepCommand
          });
        }
      });
      
      if (!name.trim()) {
        toast('Workflow name is required', false);
        return;
      }
      
      if (steps.length === 0) {
        toast('At least one step is required', false);
        return;
      }
      
      try {
        const graph = buildGraphFromSteps(steps);
        const result = await api('/workflows', 'POST', {
          name,
          description,
          trigger,
          steps,
          nodes: graph.nodes,
          edges: graph.edges
        });
        
        if (result) {
          toast('Workflow created successfully');
          loadWorkflows();
        } else {
          toast('Failed to create workflow', false);
        }
      } catch (err) {
        console.error('Workflow creation error:', err);
        toast('Error creating workflow', false);
      }
    }
  );
  
  // Add step functionality
  document.getElementById('add-step')?.addEventListener('click', () => {
    const stepsContainer = document.getElementById('workflow-steps');
    const stepDiv = document.createElement('div');
    stepDiv.className = 'step-entry';
    stepDiv.innerHTML = `
      <input type="text" placeholder="Step name" class="form-control step-name">
      <input type="text" placeholder="Command or action" class="form-control step-command">
      <button type="button" class="btn-icon-sm remove-step"><i class="fas fa-times"></i></button>
    `;
    stepsContainer.appendChild(stepDiv);
    
    stepDiv.querySelector('.remove-step').addEventListener('click', () => {
      stepDiv.remove();
    });
  });
  
  // Wire existing remove buttons
  document.querySelectorAll('.remove-step').forEach(btn => {
    btn.addEventListener('click', function() {
      this.closest('.step-entry').remove();
    });
  });

  // Generate workflow from description
  document.getElementById('generate-workflow')?.addEventListener('click', async () => {
    const description = document.getElementById('wf-ai-description')?.value || '';
    if (!description.trim()) {
      toast('Please enter a description first', false);
      return;
    }

    const stepsContainer = document.getElementById('workflow-steps');
    if (stepsContainer) {
      const hasManualSteps = Array.from(stepsContainer.querySelectorAll('.step-entry')).some(entry => {
        const name = entry.querySelector('.step-name')?.value || '';
        const cmd = entry.querySelector('.step-command')?.value || '';
        return name.trim() || cmd.trim();
      });
      if (hasManualSteps && !window.confirm('Replace the current steps with AI-generated steps?')) {
        return;
      }
    }

    const result = await api('/workflows/generate', 'POST', { description });
    if (!result) {
      toast('Failed to generate workflow', false);
      return;
    }

    const nameInput = document.getElementById('wf-name');
    const descInput = document.getElementById('wf-description');
    const triggerInput = document.getElementById('wf-trigger');
    if (nameInput) nameInput.value = result.name || '';
    if (descInput) descInput.value = result.description || description;
    if (triggerInput) triggerInput.value = result.trigger || 'manual';

    if (stepsContainer) {
      stepsContainer.innerHTML = '';
      const generatedSteps = getStepsFromWorkflow(result);
      generatedSteps.forEach(step => {
        const stepDiv = document.createElement('div');
        stepDiv.className = 'step-entry';
        const safeStepName = escapeHtml(step.name || '');
        const safeStepCommand = escapeHtml(step.command || (typeof step === 'string' ? step : ''));
        stepDiv.innerHTML = `
          <input type="text" placeholder="Step name" class="form-control step-name" value="${safeStepName}">
          <input type="text" placeholder="Command or action" class="form-control step-command" value="${safeStepCommand}">
          <button type="button" class="btn-icon-sm remove-step"><i class="fas fa-times"></i></button>
        `;
        stepsContainer.appendChild(stepDiv);
        stepDiv.querySelector('.remove-step').addEventListener('click', () => stepDiv.remove());
      });
    }

    toast('Workflow generated. Review and save.', true);
  });
}

window.runWorkflow = async function runWorkflow(id) {
  try {
    // Start execution
    const result = await api(`/workflows/${id}/execute`, 'POST');
    if (!result || !result.run_id) {
      toast('Failed to start workflow', false);
      return;
    }
    
    const runId = result.run_id;
    toast(`Workflow started (Run: ${runId.substring(0, 8)}...)`);
    
    // Show execution status modal
    openExecutionMonitor(id, runId, result);
    
  } catch (err) {
    console.error('Error running workflow:', err);
    toast('Error running workflow', false);
  }
};

/**
 * Monitor workflow execution in real-time
 */
window.openExecutionMonitor = function openExecutionMonitor(workflowId, runId, initialResult) {
  const modalContent = `
    <div class="execution-monitor">
      <div class="execution-header">
        <div class="execution-title">
          <i class="fas fa-spinner fa-spin"></i>
          <span>Executing Workflow</span>
        </div>
        <span class="run-id">Run: ${runId.substring(0, 8)}...</span>
      </div>
      
      <div class="execution-status">
        <div class="status-row">
          <label>Status:</label>
          <span class="status-value" id="exec-status">${initialResult.workflow_status || 'running'}</span>
        </div>
        <div class="status-row">
          <label>Steps Completed:</label>
          <span id="exec-steps">${initialResult.steps_completed || 0}</span>
        </div>
        <div class="status-row">
          <label>Errors:</label>
          <span id="exec-errors" class="error-count">${initialResult.error_count || 0}</span>
        </div>
      </div>
      
      <div class="execution-log">
        <h4>Execution Log</h4>
        <div class="log-content" id="exec-log">
          ${(initialResult.execution_log || []).map(line => formatLogLine(line)).join('')}
        </div>
      </div>
      
      <div class="execution-actions">
        <button class="btn btn-outline btn-sm" id="btn-refresh-exec">
          <i class="fas fa-sync"></i> Refresh
        </button>
        <button class="btn btn-outline btn-sm" id="btn-close-exec">
          Close
        </button>
      </div>
    </div>
  `;
  
  openModal('Workflow Execution', modalContent);
  
  // Setup buttons
  document.getElementById('btn-refresh-exec')?.addEventListener('click', () => {
    pollExecutionStatus(runId);
  });
  
  document.getElementById('btn-close-exec')?.addEventListener('click', () => {
    if (window.executionPollInterval) {
      clearInterval(window.executionPollInterval);
      window.executionPollInterval = null;
    }
    closeModal();
  });
  
  // Start polling
  window.executionPollInterval = setInterval(() => {
    pollExecutionStatus(runId);
  }, 2000);
};

/**
 * Format log line with special styling for memory decisions
 */
function formatLogLine(line) {
  const escaped = escapeHtml(line);
  
  // Memory suggestion (💾)
  if (line.includes('💾 MEMORY SUGGESTION')) {
    return `<div class="log-line log-memory-suggestion">
      <i class="fas fa-database"></i> ${escaped}
    </div>`;
  }
  
  // Memory conflict warning (⚠️)
  if (line.includes('⚠️ CONFLICT')) {
    return `<div class="log-line log-memory-conflict">
      <i class="fas fa-exclamation-triangle"></i> ${escaped}
    </div>`;
  }
  
  // Memory conflict resolved (✅)
  if (line.includes('✅ CONFLICT RESOLVED')) {
    return `<div class="log-line log-memory-resolved">
      <i class="fas fa-check-circle"></i> ${escaped}
    </div>`;
  }
  
  // Memory reinforced (success)
  if (line.includes('💚') || line.includes('REINFORCED')) {
    return `<div class="log-line log-memory-success">
      <i class="fas fa-heart"></i> ${escaped}
    </div>`;
  }
  
  // Memory penalized (failure)
  if (line.includes('💔') || line.includes('PENALIZED')) {
    return `<div class="log-line log-memory-failure">
      <i class="fas fa-heart-broken"></i> ${escaped}
    </div>`;
  }
  
  // Success message
  if (line.includes('✓') || line.toLowerCase().includes('success')) {
    return `<div class="log-line log-success">${escaped}</div>`;
  }
  
  // Error message
  if (line.includes('✗') || line.toLowerCase().includes('error') || line.toLowerCase().includes('failed')) {
    return `<div class="log-line log-error">${escaped}</div>`;
  }
  
  // Default
  return `<div class="log-line">${escaped}</div>`;
}

/**
 * Poll for execution status updates
 */
window.pollExecutionStatus = async function pollExecutionStatus(runId) {
  try {
    const status = await api(`/workflows/run/${runId}/status`);
    if (!status) return;
    
    // Update status display
    document.getElementById('exec-status').textContent = status.status;
    document.getElementById('exec-steps').textContent = status.steps_completed || 0;
    document.getElementById('exec-errors').textContent = status.error_count || 0;
    
    // Update log
    const logContent = document.getElementById('exec-log');
    if (logContent && status.execution_log) {
      logContent.innerHTML = status.execution_log.map(line => formatLogLine(line)).join('');
      // Auto-scroll to bottom
      logContent.scrollTop = logContent.scrollHeight;
    }
    
    // Stop polling if complete
    if (status.status !== 'running' && window.executionPollInterval) {
      clearInterval(window.executionPollInterval);
      
      // Update modal title with final status
      const statusIcon = status.status === 'success' ? '✓' : '✗';
      const modal = document.querySelector('.modal-content h2');
      if (modal) {
        const safeStatus = escapeHtml(status.status || 'unknown');
        modal.innerHTML = `<i class="fas fa-${status.status === 'success' ? 'check-circle text-success' : 'times-circle text-danger'}"></i> Workflow ${safeStatus}`;
      }
    }
  } catch (err) {
    console.error('Error polling execution status:', err);
  }
};

/**
 * Escape HTML to prevent XSS
 */
window.escapeHtml = function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
};

window.editWorkflow = async function editWorkflow(id) {
  try {
    // Fetch the current workflow data
    const workflows = await api('/workflows');
    const workflow = workflows.find(w => {
      const workflowId = w._id && w._id.$oid ? w._id.$oid : w._id;
      return workflowId === id;
    });
    
    if (!workflow) {
      toast('Workflow not found', false);
      return;
    }
    
    const safeName = escapeHtml(workflow.name || '');
    const safeDescription = escapeHtml(workflow.description || '');
    openModal(
      'Edit Workflow',
      `
        <div class="form-group">
          <label for="wf-name-edit">Workflow Name</label>
          <input id="wf-name-edit" type="text" value="${safeName}" class="form-control" required>
        </div>
        <div class="form-group">
          <label for="wf-description-edit">Description</label>
          <textarea id="wf-description-edit" class="form-control" rows="2">${safeDescription}</textarea>
        </div>
        <div class="form-group">
          <label for="wf-trigger-edit">Trigger Type</label>
          <select id="wf-trigger-edit" class="form-control">
            <option value="manual" ${workflow.trigger === 'manual' ? 'selected' : ''}>Manual (Run on demand)</option>
            <option value="create_react_project" ${workflow.trigger === 'create_react_project' ? 'selected' : ''}>After creating React project</option>
            <option value="project_created" ${workflow.trigger === 'project_created' ? 'selected' : ''}>After any project creation</option>
            <option value="git_init" ${workflow.trigger === 'git_init' ? 'selected' : ''}>After Git initialization</option>
          </select>
        </div>
        <div class="form-group">
          <label>Steps</label>
          <div id="workflow-steps-edit">
            ${getStepsFromWorkflow(workflow).map((step, idx) => `
              <div class="step-entry">
                <input type="text" placeholder="Step name" class="form-control step-name" value="${escapeHtml(step.name || (typeof step === 'string' ? step : ''))}">
                <input type="text" placeholder="Command or action" class="form-control step-command" value="${escapeHtml(step.command || '')}">
                <button type="button" class="btn-icon-sm remove-step"><i class="fas fa-times"></i></button>
              </div>
            `).join('')}
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="add-step-edit">
            <i class="fas fa-plus"></i> Add Step
          </button>
        </div>
      `,
      async () => {
        const name = document.getElementById('wf-name-edit').value;
        const description = document.getElementById('wf-description-edit').value;
        const trigger = document.getElementById('wf-trigger-edit').value;
        
        const steps = [];
        document.querySelectorAll('#workflow-steps-edit .step-entry').forEach(entry => {
          const stepName = entry.querySelector('.step-name').value;
          const stepCommand = entry.querySelector('.step-command').value;
          if (stepName && stepCommand) {
            steps.push({
              name: stepName,
              command: stepCommand
            });
          }
        });
        
        if (!name.trim()) {
          toast('Workflow name is required', false);
          return;
        }
        
        if (steps.length === 0) {
          toast('At least one step is required', false);
          return;
        }
        
        const graph = buildGraphFromSteps(steps);
        const result = await api(`/workflows/${id}`, 'PUT', {
          name,
          description,
          trigger,
          steps,
          nodes: graph.nodes,
          edges: graph.edges
        });
        
        if (result) {
          toast('Workflow updated successfully');
          loadWorkflows();
        } else {
          toast('Failed to update workflow', false);
        }
      }
    );
    
    // Add step functionality
    setTimeout(() => {
      document.getElementById('add-step-edit')?.addEventListener('click', () => {
        const stepsContainer = document.getElementById('workflow-steps-edit');
        const stepDiv = document.createElement('div');
        stepDiv.className = 'step-entry';
        stepDiv.innerHTML = `
          <input type="text" placeholder="Step name" class="form-control step-name">
          <input type="text" placeholder="Command or action" class="form-control step-command">
          <button type="button" class="btn-icon-sm remove-step"><i class="fas fa-times"></i></button>
        `;
        stepsContainer.appendChild(stepDiv);
        
        stepDiv.querySelector('.remove-step').addEventListener('click', () => {
          stepDiv.remove();
        });
      });
      
      // Wire existing remove buttons
      document.querySelectorAll('#workflow-steps-edit .remove-step').forEach(btn => {
        btn.addEventListener('click', function() {
          this.closest('.step-entry').remove();
        });
      });
    }, 100);
    
  } catch (err) {
    console.error('Error editing workflow:', err);
    toast('Error loading workflow', false);
  }
}

window.deleteWorkflow = async function deleteWorkflow(id) {
  confirmAction('delete_workflow', async () => {
    const result = await api(`/workflows/${id}`, 'DELETE');
    if (result) {
      toast('Workflow deleted');
      window.loadWorkflows();
    } else {
      toast('Failed to delete workflow', false);
    }
  });
};

window.repeatLastWorkflow = async function repeatLastWorkflow() {
  try {
    const workflows = await api('/workflows');
    
    if (!workflows || workflows.length === 0) {
      toast('No workflows found', false);
      return;
    }

    // Find the most recently used workflow
    const last = workflows.sort((a, b) => 
      (b.usage_count || 0) - (a.usage_count || 0) || 
      (new Date(b.last_run || 0) - new Date(a.last_run || 0))
    )[0];

    if (!last) {
      toast('No workflow history found', false);
      return;
    }

    // Execute the workflow
    const result = await api(`/workflows/${last._id || last.id}/execute`, 'POST');
    
    if (result) {
      const safeName = escapeHtml(last.name || '');
      toast(`Workflow "${safeName}" executed`);
    } else {
      toast('Failed to execute workflow', false);
    }
  } catch (err) {
    console.error('Error repeating workflow:', err);
    toast('Error executing workflow', false);
  }
};

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function() {
    const workflowsTab = document.querySelector('[data-view="workflows"]');
    if (workflowsTab) {
      workflowsTab.addEventListener('click', window.loadWorkflows);
    }
    
    // Wire "New Workflow" button
    const addWorkflowBtn = document.getElementById('addWorkflowBtn');
    if (addWorkflowBtn) {
      addWorkflowBtn.addEventListener('click', window.openAddWorkflowModal);
    }
    
    // Wire "Repeat Last Workflow" button
    const repeatBtn = document.getElementById('repeatLastWorkflow');
    if (repeatBtn) {
      repeatBtn.onclick = window.repeatLastWorkflow;
    }
  });
} else {
  const workflowsTab = document.querySelector('[data-view="workflows"]');
  if (workflowsTab) {
    workflowsTab.addEventListener('click', window.loadWorkflows);
  }
  
  const addWorkflowBtn = document.getElementById('addWorkflowBtn');
  if (addWorkflowBtn) {
    addWorkflowBtn.addEventListener('click', window.openAddWorkflowModal);
  }
  
  const repeatBtn = document.getElementById('repeatLastWorkflow');
  if (repeatBtn) {
    repeatBtn.onclick = window.repeatLastWorkflow;
  }
}

/**
 * Display workflow run history
 */
window.showRunHistory = async function showRunHistory(workflowId) {
  try {
    const history = await api(`/workflows/${workflowId}/run-history?limit=20`);
    if (!history || !Array.isArray(history)) {
      toast('No run history found', false);
      return;
    }
    
    const content = `
      <div class="run-history">
        <div class="history-list">
          ${history.map(run => `
            <div class="history-item">
              <div class="item-header">
                <span class="status-badge status-${safeClassToken(run.status || 'unknown')}">
                  ${escapeHtml(run.status || 'unknown')}
                </span>
                <span class="run-time">${new Date(run.started_at).toLocaleString()}</span>
              </div>
              <div class="item-details">
                <span>Duration: ${((run.duration_seconds || 0) / 1000).toFixed(1)}s</span>
                <span>Steps: ${(Array.isArray(run.steps) ? run.steps.length : Object.keys(run.steps || {}).length)}</span>
                <span class="error-badge">${run.error_count || 0} errors</span>
              </div>
              <button class="btn-link" data-run-id="${escapeHtml(run.run_id || '')}">
                View Details
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    
    openModal('Workflow Run History', content);
    document.querySelectorAll('.btn-link[data-run-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const runId = btn.getAttribute('data-run-id');
        if (runId) showRunDetails(runId);
      });
    });
  } catch (err) {
    console.error('Error loading run history:', err);
    toast('Error loading run history', false);
  }
};

/**
 * Show details for a specific run
 */
window.showRunDetails = async function showRunDetails(runId) {
  try {
    const run = await api(`/workflows/runs/${runId}`);
    if (!run) {
      toast('Run not found', false);
      return;
    }
    
    const steps = Array.isArray(run.steps)
      ? run.steps
      : Object.values(run.steps || {});
    const stepsHtml = steps.map(step => `
      <div class="run-step">
        <div class="step-header">
          <span class="step-status status-${safeClassToken(step.status || 'unknown')}">${escapeHtml(step.status || 'unknown')}</span>
          <span class="step-name">${escapeHtml(step.node_name || step.node_id || '')}</span>
          <span class="step-duration">${(step.duration_ms || 0).toFixed(0)}ms</span>
        </div>        ${step.consulted_memories && step.consulted_memories.length > 0 ? `
          <div class="step-memories">
            <div class="memories-header">
              <i class="fas fa-database"></i> Consulted ${step.consulted_memories.length} memories
            </div>
            ${step.consulted_memories.slice(0, 3).map(mem => `
              <div class="memory-item">
                <span class="memory-confidence">${(mem.confidence * 100).toFixed(0)}%</span>
                <span class="memory-content">${escapeHtml(mem.content.substring(0, 60))}${mem.content.length > 60 ? '...' : ''}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
        ${step.used_memory_decision ? `
          <div class="step-memory-decision">
            <i class="fas fa-check-circle"></i> Used memory decision: <strong>${escapeHtml(step.memory_decision_result || 'applied')}</strong>
          </div>
        ` : ''}        ${step.output_data ? `
          <div class="step-output">
            <code>${escapeHtml(JSON.stringify(step.output_data, null, 2))}</code>
          </div>
        ` : ''}
        ${step.error ? `
          <div class="step-error">
            <strong>Error:</strong> ${escapeHtml(step.error)}
          </div>
        ` : ''}
      </div>
    `).join('');
    
    const content = `
      <div class="run-details">
        <div class="details-summary">
          <div class="summary-row">
            <label>Run ID:</label>
            <code>${escapeHtml(run.run_id || '')}</code>
          </div>
          <div class="summary-row">
            <label>Status:</label>
            <span class="status-badge status-${safeClassToken(run.status || 'unknown')}">${escapeHtml(run.status || 'unknown')}</span>
          </div>
          <div class="summary-row">
            <label>Started:</label>
            <span>${new Date(run.started_at).toLocaleString()}</span>
          </div>
          <div class="summary-row">
            <label>Duration:</label>
            <span>${((run.duration_seconds || 0) / 1000).toFixed(1)}s</span>
          </div>
          <div class="summary-row">
            <label>Errors:</label>
            <span class="error-count">${run.error_count || 0}</span>
          </div>
        </div>
        
        <div class="details-steps">
          <h4>Execution Steps</h4>
          ${stepsHtml}
        </div>
        
        <div class="details-log">
          <h4>Execution Log</h4>
          <div class="log-content">
            ${(run.execution_log || []).map(line => formatLogLine(line)).join('')}
          </div>
        </div>
      </div>
    `;
    
    openModal('Run Details', content);
  } catch (err) {
    console.error('Error loading run details:', err);
    toast('Error loading run details', false);
  }
};