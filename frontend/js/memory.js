/**
 * Memory View - Add / Update / Delete
 */

window.loadMemory = async function loadMemory() {
  try {
    const memory = await api('/memory');
    
    console.log('📊 Memory loaded:', memory);
    console.log('📊 Memory count:', memory ? memory.length : 0);
    
    // Store globally for filtering
    window.allMemory = memory || [];
    
    // Get all panel containers
    const panels = {
      preferences: document.querySelector('#preferencesPanel .memory-items'),
      knowledge: document.querySelector('#knowledgePanel .memory-items'),
      workflows: document.querySelector('#workflowsPanel .memory-items'),
      history: document.querySelector('#historyPanel .memory-items')
    };
    
    if (!memory || !Array.isArray(memory) || memory.length === 0) {
      Object.values(panels).forEach(panel => {
        if (panel) panel.innerHTML = '<p style="padding: var(--space-4); color: var(--text-tertiary);">No memories saved yet</p>';
      });
      return;
    }
    
    // Group by category
    const byCategory = {
      preference: [],
      knowledge: [],
      workflow: [],
      history: [],
      general: []
    };
    
    memory.forEach(m => {
      const cat = (m.category || 'general').toLowerCase();
      if (byCategory[cat]) {
        byCategory[cat].push(m);
      } else {
        byCategory.general.push(m);
      }
    });
    
    console.log('📊 By category:', {
      preference: byCategory.preference.length,
      knowledge: byCategory.knowledge.length,
      workflow: byCategory.workflow.length,
      history: byCategory.history.length,
      general: byCategory.general.length
    });
    
    // Render each category
    const renderCategory = (items) => {
      if (!items || items.length === 0) {
        return '<p style="padding: var(--space-4); color: var(--text-tertiary);">No items in this category</p>';
      }
      
      return items.map(m => {
        const memoryId = m._id && m._id.$oid ? m._id.$oid : (m._id || 'unknown');
        const category = (m.category || 'general').toLowerCase();
        const iconMap = {
          preference: 'user',
          knowledge: 'lightbulb',
          workflow: 'sitemap',
          history: 'history',
          pattern: 'shapes',
          constraint: 'exclamation-triangle',
          decision: 'lightbulb',
          general: 'brain'
        };
        const icon = iconMap[category] || 'brain';
        
        // CONFIDENCE SCORING (now tracked!)
        const confidence = m.confidence ? Math.round(m.confidence * 100) : 50;
        const usageCount = m.usage_count || 0;
        const successRate = m.success_rate ? Math.round(m.success_rate * 100) : 50;
        
        // CONFLICT DETECTION DISPLAY
        const hasConflicts = m.conflict_with && m.conflict_with.length > 0;
        const conflictWarning = hasConflicts ? `
          <div class="memory-conflict-warning">
            <i class="fas fa-exclamation-circle"></i>
            <strong>⚠ Conflicts with ${m.conflict_with.length} memories</strong>
            <p>This contradicts other stored knowledge</p>
          </div>
        ` : '';
        
        // LAST USED DATE
        const lastUsed = m.last_used_at ? new Date(m.last_used_at).toLocaleDateString() : 'Never';
        
        // TAGS
        const tags = Array.isArray(m.tags) && m.tags.length ? m.tags.join(', ') : '';
        
        // CONFIDENCE VISUAL BAR
        const confidenceColor = confidence >= 80 ? 'var(--success)' : 
                               confidence >= 60 ? 'var(--warning)' : 
                               confidence >= 40 ? '#ff6b6b' : 'var(--text-muted)';
        const confidenceClass = confidence >= 80 ? 'high' : confidence < 40 ? 'low' : '';
        const confidenceBar = `
          <div class="memory-confidence">
            <div class="memory-confidence-header">
              <span>Confidence</span>
              <span class="memory-confidence-value" style="color: ${confidenceColor};">${confidence}%</span>
            </div>
            <div class="memory-confidence-bar">
              <div class="memory-confidence-fill" style="width: ${confidence}%; background: ${confidenceColor};"></div>
            </div>
            <div class="memory-confidence-meta">
              Success Rate: ${successRate}% | Used: ${usageCount}x
            </div>
          </div>
        `;

        return `
          <div class="memory-item ${hasConflicts ? 'memory-item--conflict' : ''}" data-id="${memoryId}">
            <div class="memory-header">
              <div class="memory-type">
                <i class="fas fa-${icon}"></i>
                <span>${category}</span>
              </div>
              <div class="memory-badges">
                <span class="confidence-badge ${confidenceClass}" title="Trust level">${confidence}%</span>
                <span class="usage-badge" title="Times used"><i class="fas fa-sync"></i> ${usageCount}</span>
              </div>
            </div>
            
            ${conflictWarning}
            
            <div class="memory-body">
              <h4>${m.key || m.content.substring(0, 40) || 'Unnamed'}</h4>
              <p>${m.content || ''}</p>
            </div>
            
            ${confidenceBar}
            
            <div class="memory-meta">
              <div>Last used: ${lastUsed}</div>
              ${tags ? `<div>Tags: <span>${tags}</span></div>` : ''}
            </div>
            
            <div class="memory-actions">
              <button class="btn btn-outline btn-sm edit-memory-btn memory-action-btn" data-action="edit" title="Edit" data-memory-id="${memoryId}">
                <i class="fas fa-edit"></i> Edit
              </button>
              <button class="btn btn-danger btn-sm delete-memory-btn memory-action-btn" data-action="delete" title="Delete" data-memory-id="${memoryId}">
                <i class="fas fa-trash"></i> Delete
              </button>
            </div>
          </div>
        `;
      }).join('');
    };

    const renderWorkflowFallback = (items) => {
      if (!items || items.length === 0) {
        return '<p style="padding: var(--space-4); color: var(--text-tertiary);">No workflows saved yet</p>';
      }

      return items.map(wf => {
        const lastRun = wf.last_run ? new Date(wf.last_run).toLocaleDateString() : 'Never';
        const runCount = wf.run_count || 0;
        const description = wf.description || 'No description';
        const name = wf.name || 'Untitled workflow';

        return `
          <div class="memory-item memory-item--workflow">
            <div class="memory-header">
              <div class="memory-type">
                <i class="fas fa-sitemap"></i>
                <span>workflow</span>
              </div>
              <div class="memory-badges">
                <span class="usage-badge" title="Run count"><i class="fas fa-play"></i> ${runCount}</span>
              </div>
            </div>
            <div class="memory-body">
              <h4>${name}</h4>
              <p>${description}</p>
            </div>
            <div class="memory-meta">
              <div>Last run: ${lastRun}</div>
              <div class="memory-note">Not in memory yet — run the workflow to generate memory.</div>
            </div>
          </div>
        `;
      }).join('');
    };
    
    // Render each panel
    if (panels.preferences) {
      panels.preferences.innerHTML = renderCategory(byCategory.preference.concat(byCategory.general));
    }
    if (panels.knowledge) {
      panels.knowledge.innerHTML = renderCategory(byCategory.knowledge);
    }
    if (panels.workflows) {
      panels.workflows.innerHTML = renderCategory(byCategory.workflow);
      if (byCategory.workflow.length === 0) {
        const workflows = await api('/workflows');
        if (workflows && Array.isArray(workflows) && workflows.length > 0) {
          panels.workflows.innerHTML = renderWorkflowFallback(workflows);
        }
      }
    }
    if (panels.history) {
      panels.history.innerHTML = renderCategory(byCategory.history);
    }
    
    // Use event delegation on memory content
    const memoryContent = document.querySelector('#memoryView .memory-content');
    if (memoryContent) {
      memoryContent.addEventListener('click', (e) => {
        e.stopPropagation();
        
        const deleteBtn = e.target.closest('.delete-memory-btn');
        if (deleteBtn) {
          const memoryId = deleteBtn.dataset.memoryId;
          if (memoryId) window.deleteMemory(memoryId);
          return;
        }
        
        const editBtn = e.target.closest('.edit-memory-btn');
        if (editBtn) {
          const memoryId = editBtn.dataset.memoryId;
          const item = memory.find(m => {
            const id = m._id && m._id.$oid ? m._id.$oid : m._id;
            return id === memoryId;
          });
          if (item) {
            window.openUpdateMemoryModal(memoryId, item.key, item.content);
          }
          return;
        }
        
        const memoryItem = e.target.closest('.memory-item');
        if (memoryItem && !e.target.closest('button')) {
          const memoryId = memoryItem.dataset.id;
          if (memoryId) window.markMemoryUsed(memoryId);
        }
      });
    }
  } catch (err) {
    console.error('Failed to load memory:', err);
  }
}

function openAddMemoryModal() {
  openModal(
    'Add Memory',
    `
      <div class="form-group">
        <label>Key</label>
        <input id="m-key" type="text" placeholder="user_preference" class="form-control">
      </div>

      <div class="form-group">
        <label>Content</label>
        <textarea id="m-content" placeholder="What should I remember?" class="form-control" rows="3"></textarea>
      </div>

      <div class="form-group">
        <label for="mem-category">Category</label>
        <select id="mem-category" class="form-control">
          <option value="preference">Preference</option>
          <option value="knowledge">Knowledge</option>
          <option value="workflow">Saved Workflow</option>
          <option value="history">History</option>
        </select>
      </div>

      <div class="form-group">
        <label for="mem-tags">Tags (comma separated)</label>
        <input id="mem-tags" type="text" placeholder="react, tailwind, typescript" class="form-control">
      </div>
    `,
    async () => {
      const title = document.getElementById('m-key').value;
      const content = document.getElementById('m-content').value;
      const category = document.getElementById('mem-category').value;
      const tags = document
        .getElementById('mem-tags')
        .value
        .split(',')
        .map(t => t.trim())
        .filter(Boolean);

      if (!title.trim()) {
        toast('Title is required', false);
        return;
      }

      if (!content.trim()) {
        toast('Content is required', false);
        return;
      }

      try {
        const result = await api('/memory', 'POST', {
          key: title,
          content,
          category,
          tags,
          reinforcement: 'medium'
        });

        if (result) {
          toast('Memory saved successfully');
          window.loadMemory();
        } else {
          toast('Failed to save memory', false);
        }
      } catch (err) {
        console.error('Memory creation error:', err);
        toast('Error saving memory', false);
      }
    }
  );
};

window.openUpdateMemoryModal = function openUpdateMemoryModal(id, currentKey, currentContent) {
  openModal(
    'Update Memory',
    `
      <div class="form-group">
        <label>Key</label>
        <input id="m-key-edit" type="text" value="${currentKey}" class="form-control">
      </div>
      <div class="form-group">
        <label>Content</label>
        <textarea id="m-content-edit" class="form-control" rows="3">${currentContent}</textarea>
      </div>
    `,
    async () => {
      const key = document.getElementById('m-key-edit').value;
      const content = document.getElementById('m-content-edit').value;

      if (!key.trim() || !content.trim()) {
        toast('Key and content are required', false);
        return;
      }

      const result = await api(`/memory/${id}`, 'PUT', {
        key: key,
        content: content
      });

      if (result) {
        toast('Memory updated successfully');
        window.loadMemory();
      } else {
        toast('Failed to update memory', false);
      }
    }
  );
};

window.deleteMemory = function deleteMemory(id) {
  confirmAction('delete_memory', async () => {
    const result = await api(`/memory/${id}`, 'DELETE');
    if (result) {
      toast('Memory deleted successfully');
      window.loadMemory();
    } else {
      toast('Failed to delete memory', false);
    }
  });
};

window.clearAllMemory = function clearAllMemory() {
  confirmAction('reset_memory', async () => {
    const result = await api('/memory', 'DELETE');
    if (result) {
      toast('All memory cleared');
      window.loadMemory();
    } else {
      toast('Failed to clear memory', false);
    }
  });
};

window.markMemoryUsed = async function markMemoryUsed(memoryId) {
  try {
    const result = await api(`/memory/use/${memoryId}`, 'POST');
    if (result && result.used) {
      // Reload to show updated confidence and usage count
      window.loadMemory();
    }
  } catch (err) {
    console.error('Error marking memory used:', err);
  }
};

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function() {
    const memoryTab = document.querySelector('[data-view="memory"]');
    if (memoryTab) {
      memoryTab.addEventListener('click', window.loadMemory);
    }
    
    const addMemoryBtn = document.getElementById('addMemoryBtn');
    if (addMemoryBtn) {
      addMemoryBtn.addEventListener('click', window.openAddMemoryModal);
    }
  });
} else {
  const memoryTab = document.querySelector('[data-view="memory"]');
  if (memoryTab) {
    memoryTab.addEventListener('click', window.loadMemory);
  }
  
  const addMemoryBtn = document.getElementById('addMemoryBtn');
  if (addMemoryBtn) {
    addMemoryBtn.addEventListener('click', window.openAddMemoryModal);  }
}