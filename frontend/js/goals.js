/**
 * Goals View - Add / Update / Delete
 */

window.loadGoals = async function loadGoals() {
  try {
    const goals = await api('/goals');
    const list = document.getElementById('goals-list');
    
    if (!list) {
      console.warn('goals-list element not found in DOM');
      return;
    }
    
    if (!goals || !Array.isArray(goals)) {
      list.innerHTML = `
        <div class="empty-state">
          <i class="fas fa-bullseye fa-3x"></i>
          <h3>No Goals Set</h3>
          <p>Create your first goal to track progress</p>
          <button class="btn btn-primary" id="create-first-goal">
            <i class="fas fa-plus"></i>
            <span>Create Your First Goal</span>
          </button>
        </div>
      `;
      document.getElementById('create-first-goal')?.addEventListener('click', openAddGoalModal);
      return;
    }

    // Use grid layout
    list.className = 'projects-grid';

    list.innerHTML = goals.map(g => {
      const goalId = g._id && g._id.$oid ? g._id.$oid : (g._id || 'unknown');
      const progress = g.progress || 0;
      const priority = g.priority || 'medium';
      const status = g.status || 'active';
      const statusClass = status === 'active' ? 'pending' : status;
      
      const displayProgress = status === 'completed' ? 100 : progress;

      const derivedTotalTasks = Array.isArray(g.tasks) ? g.tasks.length : null;
      const derivedCompletedTasks = Array.isArray(g.tasks)
        ? g.tasks.filter(t => t?.status === 'completed' || t?.completed === true).length
        : null;
      const totalTasks = g.total_tasks ?? derivedTotalTasks;
      const completedTasks = g.tasks_completed ?? derivedCompletedTasks;

      const dueDate = g.due_date ? new Date(g.due_date) : null;
      const now = new Date();
      const daysLeft = dueDate && !Number.isNaN(dueDate.getTime())
        ? Math.ceil((dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
        : null;
      const daysLeftText = daysLeft === null ? '—' : daysLeft < 0 ? 'Overdue' : String(daysLeft);
      const tasksText = typeof totalTasks === 'number' && typeof completedTasks === 'number'
        ? `${completedTasks}/${totalTasks}`
        : '—';

      return `
        <div class="goal-card" data-id="${goalId}">
          <div class="goal-header">
            <div class="goal-priority ${priority}">
              <i class="fas fa-flag"></i>
              <span>${priority.charAt(0).toUpperCase() + priority.slice(1)} Priority</span>
            </div>
            <div class="goal-status">
              <span class="status-badge ${statusClass}">${status.charAt(0).toUpperCase() + status.slice(1)}</span>
            </div>
          </div>
          
          <div class="goal-body">
            <h3>${g.title || 'Untitled Goal'}</h3>
            <p>${g.description || 'No description provided'}</p>
            
            <div class="goal-progress">
              <div class="progress-text">
                <span>Progress: ${displayProgress}%</span>
                <span>Due: ${g.due_date || 'No deadline'}</span>
              </div>
              <div class="progress-bar">
                <div class="progress-fill" style="width: ${displayProgress}%"></div>
              </div>
            </div>
            
            <div class="goal-metrics">
              <div class="metric">
                <div class="metric-value">${tasksText}</div>
                <div class="metric-label">Tasks</div>
              </div>
              <div class="metric">
                <div class="metric-value">${daysLeftText}</div>
                <div class="metric-label">Days Left</div>
              </div>
            </div>
          </div>
          
          <div class="goal-footer">
            <div class="goal-created">
              <i class="fas fa-calendar"></i>
              <span>Created: ${g.created_date || 'Recently'}</span>
            </div>
            <div class="goal-actions">
              ${status !== 'completed' ? `
                <button class="btn-icon-sm complete-goal" data-action="complete" title="Mark Complete">
                  <i class="fas fa-check"></i>
                </button>
              ` : ''}
              <button class="btn-icon-sm delete-goal" data-action="delete" title="Delete">
                <i class="fas fa-trash"></i>
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');
    
    // Use event delegation
    list.onclick = (e) => {
      const completeBtn = e.target.closest('[data-action="complete"]');
      const deleteBtn = e.target.closest('[data-action="delete"]');
      const card = e.target.closest('.goal-card');
      const goalId = card?.dataset.id;
      
      if (completeBtn && goalId) {
        markGoalComplete(goalId);
      } else if (deleteBtn && goalId) {
        deleteGoal(goalId);
      }
    };
  } catch (err) {
    console.error('Failed to load goals:', err);
  }
}

function openAddGoalModal() {
  openModal(
    'Add Goal',
    `
      <div class="form-group">
        <label for="g-title">Goal Title</label>
        <input id="g-title" name="goalTitle" type="text" placeholder="What do you want to achieve?" class="form-control">
      </div>
      <div class="form-group">
        <label for="g-desc">Description</label>
        <textarea id="g-desc" name="goalDescription" placeholder="More details about this goal" class="form-control" rows="3"></textarea>
      </div>
      <div class="form-group">
        <label for="g-priority">Priority</label>
        <select id="g-priority" name="goalPriority" class="form-control">
          <option value="low">Low</option>
          <option value="medium" selected>Medium</option>
          <option value="high">High</option>
        </select>
      </div>
    `,
    async () => {
      const title = document.getElementById('g-title').value;
      const desc = document.getElementById('g-desc').value;
      const priority = document.getElementById('g-priority').value;

      if (!title.trim()) {
        toast('Goal title is required', false);
        return;
      }

      try {
        const result = await api('/goals', 'POST', {
          title: title,
          description: desc,
          priority: priority
        });

        if (result) {
          toast('Goal created successfully');
          loadGoals();
        } else {
          toast('Failed to create goal', false);
        }
      } catch (err) {
        console.error('Goal creation error:', err);
        toast('Error creating goal', false);
      }
    }
  );
}

function deleteGoal(goalId) {
  confirmAction('delete_goal', async () => {
    const result = await api(`/goals/${goalId}`, 'DELETE');
    if (result) {
      toast('Goal deleted');
      loadGoals();
    } else {
      toast('Failed to delete goal', false);
    }
  });
};

window.markGoalComplete = async function markGoalComplete(id) {
  try {
    const result = await api(`/goals/${id}/complete`, 'PUT');
    if (result) {
      toast('Goal marked as complete');
      window.loadGoals();
    } else {
      toast('Failed to update goal', false);
    }
  } catch (err) {
    console.error('Error updating goal:', err);
    toast('Failed to update goal', false);
  }
};

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function() {
    const goalsTab = document.getElementById('goals-tab');
    if (goalsTab) {
      goalsTab.addEventListener('click', window.loadGoals);
    }

    const createGoalBtn = document.getElementById('createGoalBtn');
    if (createGoalBtn) {
      createGoalBtn.addEventListener('click', window.openAddGoalModal);
    }
  });
} else {
  const goalsTab = document.getElementById('goals-tab');
  if (goalsTab) {
    goalsTab.addEventListener('click', window.loadGoals);
  }

  const createGoalBtn = document.getElementById('createGoalBtn');
  if (createGoalBtn) {
    createGoalBtn.addEventListener('click', window.openAddGoalModal);  }
}