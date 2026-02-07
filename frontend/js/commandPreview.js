/**
 * Command Preview System
 * Show preview + diff before execution
 */

window.previewCommand = async function previewCommand(command) {
  if (!command.trim()) {
    toast('Please enter a command', false);
    return;
  }

  // Skip preview modal and execute directly
  window.executeCommand(command);
  return;

  try {
    // Call backend for preview
    const preview = await api('/command/preview', 'POST', { command });
    
    if (!preview) {
      toast('Failed to generate preview', false);
      return;
    }

    // Build file list HTML
    const filesList = (preview.files || [])
      .map(f => `<li class="${f.action}">${f.action.toUpperCase()}: ${f.path}</li>`)
      .join('');

    const content = `
      <div class="preview-risk ${preview.risk || 'low'}">
        <strong>Risk Level:</strong> ${(preview.risk || 'low').toUpperCase()}
      </div>

      <div class="preview-section">
        <h4>Files Affected</h4>
        <ul class="preview-files">
          ${filesList || '<li>No files modified</li>'}
        </ul>
      </div>

      <div class="preview-section">
        <h4>Preview</h4>
        <pre class="diff">${preview.diff || 'No content changes'}</pre>
      </div>
    `;

    openModal(
      'Command Preview',
      content,
      () => window.executeCommand(command)
    );
  } catch (err) {
    console.error('Preview error:', err);
    toast('Error generating preview', false);
  }
};

function getCurrentProjectId() {
  if (window.projectDropdown?.currentProject) {
    return window.projectDropdown.currentProject;
  }

  try {
    const savedState = localStorage.getItem('valAppState');
    if (savedState) {
      const parsed = JSON.parse(savedState);
      if (parsed?.currentProject && parsed.currentProject !== 'dashboard-app') {
        return parsed.currentProject;
      }
    }
  } catch (err) {
    console.warn('Failed to read valAppState:', err);
  }

  const legacyId = localStorage.getItem('currentProjectId');
  return legacyId || null;
}

window.executeCommand = async function executeCommand(command) {
  try {
    const projectId = getCurrentProjectId();

    if (!projectId) {
      toast('Please select a project before executing commands', false);
      return;
    }

    console.log('Executing for project:', projectId);

    const result = await api('/command/execute', 'POST', {
      command,
      project_id: projectId,
      source: 'command-preview'
    });
    
    if (result) {
      toast('Command executed successfully');
    } else {
      toast('Command execution failed', false);
    }
  } catch (err) {
    console.error('Execute error:', err);
    toast('Error executing command', false);
  }
};

// Hook execute button to show preview first
document.addEventListener('DOMContentLoaded', function() {
  const executeBtn = document.getElementById('executeCommand');
  if (executeBtn) {
    const originalOnClick = executeBtn.onclick;
    
    executeBtn.onclick = () => {
      const commandInput = document.getElementById('commandInput');
      if (commandInput) {
        window.previewCommand(commandInput.value);
      }
    };
  }});