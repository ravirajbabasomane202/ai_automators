// Analytics view: learning metrics, self-model, conflicts, logs, errors

window.loadAnalytics = async function loadAnalytics() {
  const metricsEl = document.getElementById('analyticsMetrics');
  const selfModelEl = document.getElementById('analyticsSelfModel');
  const conflictsEl = document.getElementById('analyticsConflicts');
  const logsEl = document.getElementById('analyticsLogs');
  const errorsEl = document.getElementById('analyticsErrors');

  if (!metricsEl || !selfModelEl || !conflictsEl) return;

  // Load metrics, self-model, conflicts, logs, and errors in parallel
  const [metrics, selfModel, conflicts, logs, errors] = await Promise.all([
    api('/metrics'),
    api('/self-model'),
    api('/memory/conflicts'),
    api('/logs?limit=50&type=execution'),
    api('/logs?limit=50&type=error')
  ]);

  if (metrics) {
    metricsEl.innerHTML = `
      <div class="setting-row"><span>Decision accuracy</span><strong>${Math.round((metrics.decision_accuracy || 0) * 100)}%</strong></div>
      <div class="setting-row"><span>Memory hit rate</span><strong>${Math.round((metrics.memory_hit_rate || 0) * 100)}%</strong></div>
      <div class="setting-row"><span>Undo frequency</span><strong>${Math.round((metrics.undo_frequency || 0) * 100)}%</strong></div>
      <div class="setting-row"><span>Conflict rate</span><strong>${Math.round((metrics.conflict_rate || 0) * 100)}%</strong></div>
      <div class="setting-row"><span>Confidence delta</span><strong>${metrics.avg_confidence_delta || 0}</strong></div>
      <div class="setting-row"><span>Time saved</span><strong>${metrics.time_saved_estimate || '0m'}</strong></div>
    `;
  }

  if (selfModel) {
    const traits = selfModel.behavioral_traits || {};
    selfModelEl.innerHTML = `
      <div class="setting-row"><span>Risk tolerance</span><strong>${traits.risk_tolerance ?? '—'}</strong></div>
      <div class="setting-row"><span>Autonomy</span><strong>${traits.autonomy_level ?? '—'}</strong></div>
      <div class="setting-row"><span>Verbosity</span><strong>${traits.verbosity ?? '—'}</strong></div>
      <div class="setting-row"><span>Curiosity</span><strong>${traits.curiosity ?? '—'}</strong></div>
    `;
  }

  if (conflicts && Array.isArray(conflicts) && conflicts.length > 0) {
    conflictsEl.innerHTML = conflicts.map(c => `
      <div class="setting-row">
        <span>${c.type} (${c.status})</span>
        <button class="btn btn-outline btn-sm" onclick="window.resolveConflict('${c._id.$oid || c._id}')">Resolve</button>
      </div>
    `).join('');
  } else {
    conflictsEl.innerHTML = '<p class="muted">No conflicts detected</p>';
  }

  // Display execution logs
  if (logsEl) {
    if (logs && Array.isArray(logs) && logs.length > 0) {
      logsEl.innerHTML = logs.map(log => {
        const timestamp = new Date(log.timestamp || log.timestamp_ms).toLocaleTimeString();
        const source = log.source || 'system';
        const message = log.message || log.description || 'No message';
        return `
          <div class="log-entry" style="padding: 8px; border-bottom: 1px solid #e0e0e0; font-size: 12px;">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span><strong>${source}</strong></span>
              <span style="color: #999;">${timestamp}</span>
            </div>
            <div style="margin-top: 4px; color: #666;">${message}</div>
            ${log.metadata ? `<div style="margin-top: 4px; font-size: 11px; color: #999; word-break: break-all;">${JSON.stringify(log.metadata).substring(0, 100)}...</div>` : ''}
          </div>
        `;
      }).join('');
    } else {
      logsEl.innerHTML = '<p class="muted">No execution logs recorded</p>';
    }
  }

  // Display error logs
  if (errorsEl) {
    if (errors && Array.isArray(errors) && errors.length > 0) {
      errorsEl.innerHTML = errors.map(err => {
        const timestamp = new Date(err.timestamp || err.timestamp_ms).toLocaleTimeString();
        const severity = err.type === 'error' ? 'error' : (err.severity || 'warning');
        const message = err.message || err.description || 'Unknown error';
        const severityColor = severity === 'error' ? '#d32f2f' : severity === 'warning' ? '#f57c00' : '#1976d2';
        return `
          <div class="error-entry" style="padding: 8px; border-bottom: 1px solid #ffebee; border-left: 3px solid ${severityColor}; background: #fff5f5;">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span style="color: ${severityColor}; font-weight: bold;">⚠ ${severity.toUpperCase()}</span>
              <span style="color: #999;">${timestamp}</span>
            </div>
            <div style="margin-top: 4px; color: #333;">${message}</div>
            ${err.metadata ? `<div style="margin-top: 4px; font-size: 11px; color: #666; word-break: break-all;">${JSON.stringify(err.metadata).substring(0, 100)}...</div>` : ''}
          </div>
        `;
      }).join('');
    } else {
      errorsEl.innerHTML = '<p class="muted">No errors recorded</p>';
    }
  }
};

window.resolveConflict = async function resolveConflict(id) {
  const result = await api(`/memory/conflicts/${id}/resolve`, 'POST', { strategy: 'recency' });
  if (result) {
    toast('Conflict resolved');
    window.loadAnalytics();
  }
};

// Auto-refresh analytics every 5 seconds when view is active
let analyticsRefreshInterval = null;
window.startAnalyticsAutoRefresh = function() {
  if (analyticsRefreshInterval) return; // Already running
  analyticsRefreshInterval = setInterval(() => {
    const analyticsView = document.getElementById('analyticsView');
    if (analyticsView && !analyticsView.classList.contains('hidden')) {
      window.loadAnalytics();
    }
  }, 5000);
};

window.stopAnalyticsAutoRefresh = function() {
  if (analyticsRefreshInterval) {
    clearInterval(analyticsRefreshInterval);
    analyticsRefreshInterval = null;
  }
};

// Load analytics when view is opened
document.addEventListener('DOMContentLoaded', () => {
  const analyticsLink = document.querySelector('[data-view="analytics"]');
  if (analyticsLink) {
    analyticsLink.addEventListener('click', () => {
      window.loadAnalytics();
      window.startAnalyticsAutoRefresh();
    });
  }
});
