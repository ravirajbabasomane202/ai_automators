// Workflow execution timeline overlay

let timelineInterval = null;

function escapeHtmlSafe(value) {
  if (typeof window.escapeHtml === 'function') {
    return window.escapeHtml(value ?? '');
  }
  return String(value ?? '').replace(/[&<>"]|'/g, match => {
    const map = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return map[match] || match;
  });
}

async function startTimeline(workflowId) {
  if (timelineInterval) clearInterval(timelineInterval);
  
  timelineInterval = setInterval(async () => {
    const run = await api(`/workflows/${workflowId}/runs/latest`);
    if (!run) return;

    // Mark only nodes without status as pending
    const steps = Array.isArray(run.steps)
      ? run.steps
      : Object.values(run.steps || {});
    const completedIds = new Set(steps.map(s => s.node_id));
    document.querySelectorAll('.workflow-node').forEach(node => {
      const nodeId = node.getAttribute('data-id');
      if (nodeId && nodeId !== 'start' && nodeId !== 'end') {
        node.classList.toggle('pending', !completedIds.has(nodeId));
      }
    });

    applyTimeline(run);

    if (run.status !== 'running') {
      clearInterval(timelineInterval);
    }
  }, 800);
}

function applyTimeline(run) {
  const steps = Array.isArray(run.steps)
    ? run.steps
    : Object.values(run.steps || {});
  
  steps.forEach(step => {
    updateNodeStatus(step.node_id, step.status);
    attachTooltip(step);
  });

  highlightActiveEdge(steps);
}

function clearCanvasStatus() {
  document.querySelectorAll('.workflow-node').forEach(node => {
    node.classList.remove('running', 'success', 'failed', 'undone', 'pending');
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function replayLatestRun(workflowId) {
  const run = await api(`/workflows/${workflowId}/runs/latest`);
  if (!run) return;
  await replayRun(run);
}

async function replayRun(run) {
  clearCanvasStatus();
  const steps = Array.isArray(run.steps)
    ? run.steps
    : Object.values(run.steps || {});
  
  for (const step of steps) {
    updateNodeStatus(step.node_id, step.status);
    attachTooltip(step);
    await sleep(700);
  }
  highlightActiveEdge(steps);
}

function attachTooltip(step) {
  const nodeEl = document.querySelector(`.workflow-node[data-id="${step.node_id}"]`);
  if (!nodeEl) return;

  if (nodeEl.dataset.tooltipBound === 'true') return;
  nodeEl.dataset.tooltipBound = 'true';

  nodeEl.addEventListener('click', () => {
    const started = step.started_at ? new Date(step.started_at).toLocaleTimeString() : '—';
    const ended = step.ended_at ? new Date(step.ended_at).toLocaleTimeString() : '—';
    const output = escapeHtmlSafe(step.output || step.error || '');

    showModal(
      `Step: ${escapeHtmlSafe(step.name || step.node_id)}`,
      `
        <p><strong>Status:</strong> ${step.status}</p>
        <p><strong>Start:</strong> ${started}</p>
        <p><strong>End:</strong> ${ended}</p>
        <pre style="white-space: pre-wrap;">${output}</pre>
      `,
      [{ text: 'Close', action: 'close', class: 'btn-outline' }]
    );
  });
}

window.addEventListener('beforeunload', () => {
  if (timelineInterval) clearInterval(timelineInterval);
});

function highlightActiveEdge(steps) {
  if (!steps.length) return;
  const last = steps[steps.length - 1];
  const condition = last.status === 'failed' ? 'failure' : last.status;

  document.querySelectorAll('path').forEach(path => {
    path.classList.remove('active');
  });

  document.querySelectorAll(`path[data-from="${last.node_id}"]`).forEach(path => {
    if (path.classList.contains(condition)) {
      path.classList.add('active');
    }
  });
}
