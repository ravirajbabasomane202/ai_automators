(() => {
try {
// Visual Workflow Canvas

const workflowGraph = {
  nodes: [],
  edges: [],
  groups: []
};

let selectedNodeId = null;
let selectedGroupId = null;
let pendingConnection = null;
let lastSavedWorkflowId = null;
let lastRunId = null;
let workflowCanvasInitialized = false;
let nodeCounter = 0;
let groupCounter = 0;

// Viewport/Canvas transformation system
let scale = 1;
let offsetX = 0;
let offsetY = 0;
let panning = false;
let panStartX = 0;
let panStartY = 0;
let panModeActive = false;  // Toggle for always-pan mode
let spacebarPressed = false; // Track spacebar for temporary pan mode

function generateNodeId() {
  nodeCounter += 1;
  return `node_${Date.now()}_${nodeCounter}`;
}

function generateGroupId() {
  groupCounter += 1;
  return `group_${Date.now()}_${groupCounter}`;
}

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

function debounce(fn, delay = 200) {
  let timer = null;
  return (...args) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

function initWorkflowCanvas() {
  console.log('🎨 initWorkflowCanvas called');
  
  if (workflowCanvasInitialized) {
    console.log('⚠️ Already initialized, skipping');
    return;
  }
  workflowCanvasInitialized = true;

  const viewport = document.getElementById('workflowViewport');
  const canvas = document.getElementById('workflowCanvas');
  console.log('✓ Canvas elements found:', { viewport: !!viewport, canvas: !!canvas });
  
  if (!canvas || !viewport) {
    console.error('❌ Canvas or viewport not found');
    return;
  }
  
  // Setup zoom and pan
  setupViewportControls(viewport, canvas);

  const addBtn = document.getElementById('addStepBtn');
  const addGroupBtn = document.getElementById('addGroupBtn');
  const saveBtn = document.getElementById('saveWorkflowBtn');
  const runBtn = document.getElementById('runWorkflowBtn');
  const replayBtn = document.getElementById('replayWorkflowBtn');

  // Clear canvas for new workflow
  const newBtn = document.getElementById('newWorkflowBtn');
  if (newBtn) {
    newBtn.addEventListener('click', clearWorkflowCanvas);
  }

  // Load existing workflow
  const loadBtn = document.getElementById('loadWorkflowBtn');
  if (loadBtn) {
    loadBtn.addEventListener('click', openLoadWorkflowDialog);
  }

  addBtn?.addEventListener('click', () => {
    const rect = canvas.getBoundingClientRect();
    createNode(rect.width / 2 - 110, rect.height / 2 - 40);
  });

  addGroupBtn?.addEventListener('click', () => {
    const rect = canvas.getBoundingClientRect();
    createGroup(rect.width / 2 - 140, rect.height / 2 - 80);
  });

  saveBtn?.addEventListener('click', async () => {
    await saveWorkflowGraph();
  });

  runBtn?.addEventListener('click', async () => {
    console.log('🔴 Run button clicked!');
    console.log('Current workflow ID:', lastSavedWorkflowId);
    try {
      await runWorkflowGraph();
    } catch (e) {
      console.error('🔴 Uncaught error in run button:', e);
    }
  });

  replayBtn?.addEventListener('click', async () => {
    if (typeof replayLatestRun === 'function' && lastSavedWorkflowId) {
      await replayLatestRun(lastSavedWorkflowId);
    }
  });

  // Pan mode button
  const togglePanBtn = document.getElementById('togglePanModeBtn');
  if (togglePanBtn) {
    togglePanBtn.addEventListener('click', () => {
      panModeActive = !panModeActive;
      togglePanBtn.classList.toggle('active', panModeActive);
      togglePanBtn.style.background = panModeActive ? 'rgba(79, 140, 255, 0.2)' : '';
      togglePanBtn.style.borderColor = panModeActive ? '#4f8cff' : '';
      
      // Update cursor feedback
      const viewport = document.getElementById('workflowViewport');
      if (viewport) {
        viewport.style.cursor = panModeActive ? 'grab' : 'default';
      }
    });
  }

  // Fit all button
  const fitAllBtn = document.getElementById('fitAllBtn');
  if (fitAllBtn) {
    fitAllBtn.addEventListener('click', fitAllNodesInView);
  }

  // Reset zoom button
  const resetBtn = document.getElementById('resetZoomBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => window.resetZoom());
  }

  // Spacebar for temporary pan mode
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && e.target === document.body) {
      e.preventDefault();
      spacebarPressed = true;
    }
  });

  document.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      spacebarPressed = false;
    }
  });

  viewport.addEventListener('click', (e) => {
    if (e.target.classList.contains('node-port')) return;
    if (e.target.closest('.workflow-node')) return;
    if (e.target.closest('.workflow-group')) return;
    selectNode(null);
    selectGroup(null);
  });

  // Track mouse position for drawing connection line (accounting for transform)
  let mouseX = 0, mouseY = 0;
  document.addEventListener('mousemove', (e) => {
    const viewport = document.getElementById('workflowViewport');
    const canvas = document.getElementById('workflowCanvas');
    const rect = viewport.getBoundingClientRect();
    
    // Convert viewport coordinates to canvas coordinates (account for zoom/pan)
    mouseX = (e.clientX - rect.left - offsetX) / scale;
    mouseY = (e.clientY - rect.top - offsetY) / scale;
    
    if (pendingConnection) {
      drawPendingConnection(pendingConnection, mouseX, mouseY);
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.classList.contains('node-port')) {
      // Cancel pending connection if clicking elsewhere
      if (pendingConnection) {
        pendingConnection = null;
        redrawConnections();
      }
      return;
    }

    e.stopPropagation();
    
    const nodeEl = e.target.closest('.workflow-node');
    if (!nodeEl) return;

    const nodeId = nodeEl.dataset.id;
    const condition = e.target.dataset.condition || 'always';
    const isOut = e.target.classList.contains('out');

    if (isOut) {
      // Start new connection from output port
      pendingConnection = { nodeId, condition };
      return;
    }

    if (pendingConnection) {
      // Prevent self-connection
      if (pendingConnection.nodeId === nodeId) {
        toast('Cannot connect node to itself', false);
        pendingConnection = null;
        redrawConnections();
        return;
      }
      
      // Check if connection already exists
      const exists = workflowGraph.edges.some(
        edge => edge.from === pendingConnection.nodeId && 
                edge.to === nodeId && 
                edge.condition === pendingConnection.condition
      );
      
      if (exists) {
        toast('Connection already exists', false);
        pendingConnection = null;
        redrawConnections();
        return;
      }
      
      // Complete connection to input port
      workflowGraph.edges.push({
        from: pendingConnection.nodeId,
        to: nodeId,
        condition: pendingConnection.condition
      });
      pendingConnection = null;
      redrawConnections();
      toast('Connection created', true);
    }
  });
  
  console.log('✅ initWorkflowCanvas completed - all buttons wired');
  console.log('Buttons initialized:', {
    addBtn: !!addBtn,
    addGroupBtn: !!addGroupBtn,
    saveBtn: !!saveBtn,
    runBtn: !!runBtn,
    replayBtn: !!replayBtn,
    newBtn: !!newBtn,
    loadBtn: !!loadBtn
  });
}

window.initWorkflowCanvas = initWorkflowCanvas;

function setupViewportControls(viewport, canvas) {
  // Zoom with mouse wheel
  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    scale = Math.min(2, Math.max(0.4, scale + delta));
    applyTransform(canvas);
  });

  // Pan by dragging empty space (or always if pan mode enabled)
  viewport.addEventListener('mousedown', (e) => {
    // Check if we should start panning
    const shouldPan = panModeActive || spacebarPressed || 
                     (e.target !== viewport && e.target.id === 'workflowLines');
    
    if (e.target.closest('.workflow-node') || e.target.closest('.workflow-group')) {
      // Don't pan if clicking on node/group, unless pan mode is active
      if (!panModeActive && !spacebarPressed) return;
    }
    
    panning = true;
    panStartX = e.clientX - offsetX;
    panStartY = e.clientY - offsetY;
    viewport.style.cursor = 'grabbing';
  });

  document.addEventListener('mousemove', (e) => {
    if (!panning) return;
    offsetX = e.clientX - panStartX;
    offsetY = e.clientY - panStartY;
    applyTransform(canvas);
  });

  document.addEventListener('mouseup', () => {
    if (panning) {
      panning = false;
      const viewport = document.getElementById('workflowViewport');
      viewport.style.cursor = panModeActive ? 'grab' : 'default';
    }
  });
}

function applyTransform(canvas) {
  canvas.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
  canvas.style.transformOrigin = '0 0';
}

window.resetZoom = function() {
  scale = 1;
  offsetX = 0;
  offsetY = 0;
  const canvas = document.getElementById('workflowCanvas');
  if (canvas) applyTransform(canvas);
};

window.fitAllNodesInView = function() {
  if (!workflowGraph.nodes || workflowGraph.nodes.length === 0) return;
  
  const viewport = document.getElementById('workflowViewport');
  if (!viewport) return;
  
  // Calculate bounding box of all nodes
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  
  workflowGraph.nodes.forEach(node => {
    minX = Math.min(minX, node.position.x);
    minY = Math.min(minY, node.position.y);
    maxX = Math.max(maxX, node.position.x + 220); // node width
    maxY = Math.max(maxY, node.position.y + 80);  // node height
  });
  
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;
  const padding = 80;
  
  // Calculate scale to fit all nodes with padding
  const contentWidth = maxX - minX;
  const contentHeight = maxY - minY;
  const scaleX = (width - padding * 2) / contentWidth;
  const scaleY = (height - padding * 2) / contentHeight;
  
  scale = Math.min(scaleX, scaleY, 2); // cap at 2x zoom
  
  // Center in viewport
  offsetX = (width - contentWidth * scale) / 2 - minX * scale;
  offsetY = (height - contentHeight * scale) / 2 - minY * scale;
  
  const canvas = document.getElementById('workflowCanvas');
  applyTransform(canvas);
};

function clearWorkflowCanvas() {
  workflowGraph.nodes = [];
  workflowGraph.edges = [];
  workflowGraph.groups = [];
  lastSavedWorkflowId = null;
  lastRunId = null;
  selectedNodeId = null;
  selectedGroupId = null;
  if (typeof window.resetZoom === 'function') {
    window.resetZoom();
  }
  
  const canvas = document.getElementById('workflowCanvas');
  if (canvas) {
    canvas.querySelectorAll('.workflow-node, .workflow-group').forEach(el => el.remove());
    const svg = document.getElementById('workflowLines');
    if (svg) svg.innerHTML = '';
  }
  
  toast('Canvas cleared', true);
}

window.clearWorkflowCanvas = clearWorkflowCanvas;

async function loadWorkflowIntoCanvas(workflowId) {
  try {
    const workflows = await api('/workflows');
    const workflow = workflows.find(w => {
      const id = extractId(w._id);
      return id === workflowId;
    });
    
    if (!workflow) {
      toast('Workflow not found', false);
      return;
    }
    
    clearWorkflowCanvas();
    let needsRedraw = false;
    
    // Load nodes
    if (workflow.nodes && Array.isArray(workflow.nodes)) {
      workflow.nodes.forEach(node => {
        workflowGraph.nodes.push(node);
        renderNode(node);
      });
    }
    
    // Load edges
    if (workflow.edges && Array.isArray(workflow.edges)) {
      workflowGraph.edges = [...workflow.edges];
      needsRedraw = true;
    }
    
    // Load groups
    if (workflow.groups && Array.isArray(workflow.groups)) {
      workflow.groups.forEach(group => {
        workflowGraph.groups.push(group);
        renderGroup(group);
      });
    }

    if (needsRedraw) {
      requestAnimationFrame(() => {
        redrawConnections();
        requestAnimationFrame(() => redrawConnections());
      });
    }
    
    lastSavedWorkflowId = workflowId;
    toast(`Loaded: ${workflow.name}`, true);
  } catch (err) {
    console.error('Error loading workflow:', err);
    toast('Failed to load workflow', false);
  }
}

window.loadWorkflowIntoCanvas = loadWorkflowIntoCanvas;

async function openLoadWorkflowDialog() {
  try {
    const workflows = await api('/workflows');
    
    if (!workflows || workflows.length === 0) {
      toast('No workflows available', false);
      return;
    }
    
    const content = `
      <div class="workflow-list-dialog">
        ${workflows.map(wf => {
          const workflowId = extractId(wf._id);
          const safeName = escapeHtmlSafe(wf.name || 'Unnamed');
          const safeDescription = escapeHtmlSafe(wf.description || '');
          const safeId = escapeHtmlSafe(workflowId || '');
          return `
            <div class="workflow-item" data-id="${safeId}">
              <div class="workflow-info">
                <h4>${safeName}</h4>
                <p>${safeDescription}</p>
                <small>${wf.nodes ? wf.nodes.length : 0} nodes</small>
              </div>
              <button class="btn btn-sm btn-outline load-workflow-item">Load</button>
            </div>
          `;
        }).join('')}
      </div>
    `;
    
    openModal('Load Workflow', content, () => {});
    
    // Wire up load buttons
    document.querySelectorAll('.load-workflow-item').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const workflowId = btn.closest('.workflow-item').dataset.id;
        await window.loadWorkflowIntoCanvas(workflowId);
        closeModal();
      });
    });
  } catch (err) {
    console.error('Error loading workflows:', err);
    toast('Failed to load workflows', false);
  }
}

window.openLoadWorkflowDialog = openLoadWorkflowDialog;

function createNode(x, y) {
  const selectedGroup = selectedGroupId
    ? workflowGraph.groups.find(g => g.id === selectedGroupId)
    : null;

  let position = { x, y };
  if (selectedGroup) {
    position = {
      x: selectedGroup.position.x + 20,
      y: selectedGroup.position.y + 40
    };
  }

  const node = {
    id: generateNodeId(),
    name: 'New Step',
    type: 'command',
    command: '',
    undo: '',
    position
  };

  workflowGraph.nodes.push(node);
  renderNode(node);
}

function createGroup(x, y) {
  const group = {
    id: generateGroupId(),
    name: 'Group',
    position: { x, y },
    size: { width: 280, height: 200 },
    collapsed: false
  };
  workflowGraph.groups.push(group);
  renderGroup(group);
  selectGroup(group.id);
}

function renderGroup(group) {
  const el = document.createElement('div');
  el.className = 'workflow-group';
  el.style.left = group.position.x + 'px';
  el.style.top = group.position.y + 'px';
  el.style.width = group.size.width + 'px';
  el.style.height = group.size.height + 'px';
  el.dataset.id = group.id;

  el.innerHTML = `
    <div class="workflow-group-header">
      <span>${escapeHtmlSafe(group.name)}</span>
      <button class="btn-delete-group" title="Delete">&times;</button>
      <button class="btn-icon-sm" data-action="toggle">▾</button>
    </div>
  `;

  const header = el.querySelector('.workflow-group-header');
  const toggleBtn = el.querySelector('[data-action="toggle"]');

  let dragSnapshot = null;
  header?.addEventListener('mousedown', e => {
    let startX = e.clientX;
    let startY = e.clientY;
    const startLeft = group.position.x;
    const startTop = group.position.y;

    dragSnapshot = workflowGraph.nodes
      .filter(node => isNodeInsideGroup(node, group))
      .map(node => ({
        id: node.id,
        x: node.position.x,
        y: node.position.y
      }));

    document.onmousemove = ev => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      group.position.x = startLeft + dx;
      group.position.y = startTop + dy;
      el.style.left = group.position.x + 'px';
      el.style.top = group.position.y + 'px';
      moveNodesInGroupWithSnapshot(group, dx, dy, dragSnapshot);
      redrawConnections();
    };

    document.onmouseup = () => {
      document.onmousemove = null;
    };
  });

  toggleBtn?.addEventListener('click', e => {
    e.stopPropagation();
    group.collapsed = !group.collapsed;
    el.classList.toggle('collapsed', group.collapsed);
    updateGroupVisibility(group);
  });
  
  // Delete button handler
  const deleteBtn = el.querySelector('.btn-delete-group');
  deleteBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    deleteGroup(group.id);
  });

  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target.classList.contains('btn-delete-group')) return;
    selectGroup(group.id);
  });

  document.getElementById('workflowCanvas')?.appendChild(el);
}

function updateGroupVisibility(group) {
  workflowGraph.nodes.forEach(node => {
    const nodeEl = document.querySelector(`.workflow-node[data-id="${node.id}"]`);
    if (!nodeEl) return;
    const inside = isNodeInsideGroup(node, group);
    nodeEl.classList.toggle('hidden-by-group', inside && group.collapsed);
  });
}

function moveNodesInGroup(group, dx, dy) {
  moveNodesInGroupWithSnapshot(group, dx, dy, null);
}

function moveNodesInGroupWithSnapshot(group, dx, dy, snapshot) {
  const moved = snapshot || workflowGraph.nodes
    .filter(node => isNodeInsideGroup(node, group))
    .map(node => ({ id: node.id, x: node.position.x, y: node.position.y }));

  moved.forEach(entry => {
    const node = workflowGraph.nodes.find(n => n.id === entry.id);
    if (!node) return;
    node.position.x = entry.x + dx;
    node.position.y = entry.y + dy;
    const nodeEl = document.querySelector(`.workflow-node[data-id="${node.id}"]`);
    if (nodeEl) {
      nodeEl.style.left = node.position.x + 'px';
      nodeEl.style.top = node.position.y + 'px';
    }
  });
}

function isNodeInsideGroup(node, group) {
  const nx = node.position.x;
  const ny = node.position.y;
  return (
    nx >= group.position.x &&
    ny >= group.position.y &&
    nx <= group.position.x + group.size.width &&
    ny <= group.position.y + group.size.height
  );
}

function renderNode(node) {
  const el = document.createElement('div');
  el.className = 'workflow-node';
  el.style.left = node.position.x + 'px';
  el.style.top = node.position.y + 'px';
  el.dataset.id = node.id;

  el.innerHTML = `
    <div class="workflow-node-header">
      ${escapeHtmlSafe(node.name)}
      <button class="btn-delete-node" title="Delete">&times;</button>
    </div>
    <div class="node-port in" data-condition="always"></div>
    <div class="node-port out always" data-condition="always"></div>
    <div class="node-port out success" data-condition="success"></div>
    <div class="node-port out failure" data-condition="failure"></div>
  `;

  makeDraggable(el, node);
  
  // Delete button handler
  const deleteBtn = el.querySelector('.btn-delete-node');
  deleteBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    deleteNode(node.id);
  });
  
  el.addEventListener('click', (e) => {
    if (e.target.classList.contains('node-port')) return;
    if (e.target.classList.contains('btn-delete-node')) return;
    openInspector(node);
    selectNode(node.id);
    selectGroup(null);
  });

  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (lastRunId) {
      undoNode(lastRunId, node.id);
    }
  });

  document.getElementById('workflowCanvas')?.appendChild(el);
}

function makeDraggable(el, node) {
  let offsetX = 0;
  let offsetY = 0;

  el.onmousedown = e => {
    if (e.target.classList.contains('node-port')) return;
    offsetX = e.offsetX;
    offsetY = e.offsetY;

    document.onmousemove = e => {
      const canvas = document.getElementById('workflowCanvas');
      const viewport = document.getElementById('workflowViewport');
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      let nextX = e.clientX - rect.left - offsetX;
      let nextY = e.clientY - rect.top - offsetY;
      if (viewport) {
        const vw = viewport.clientWidth;
        const vh = viewport.clientHeight;
        const maxX = Math.max(0, vw - 220);
        const maxY = Math.max(0, vh - 80);
        nextX = Math.min(Math.max(0, nextX), maxX);
        nextY = Math.min(Math.max(0, nextY), maxY);
      }
      node.position.x = nextX;
      node.position.y = nextY;
      el.style.left = node.position.x + 'px';
      el.style.top = node.position.y + 'px';
      redrawConnections();
    };

    document.onmouseup = () => {
      document.onmousemove = null;
    };
  };
}

function openInspector(node) {
  const nameEl = document.getElementById('stepName');
  const commandEl = document.getElementById('stepCommand');
  const undoEl = document.getElementById('stepUndo');
  const typeEl = document.getElementById('stepType');
  const suggestionsEl = document.getElementById('stepSuggestions');
  const groupPanel = document.getElementById('groupInspector');
  const stepPanel = document.getElementById('stepInspector');

  if (!nameEl || !commandEl || !typeEl || !undoEl) return;

  if (groupPanel) groupPanel.style.display = 'none';
  if (stepPanel) stepPanel.style.display = 'block';

  nameEl.value = node.name;
  commandEl.value = node.command;
  undoEl.value = node.undo || '';
  typeEl.value = node.type;

  nameEl.oninput = debounce(e => {
    node.name = e.target.value;
    const header = document.querySelector(`[data-id="${node.id}"] .workflow-node-header`);
    if (header) header.innerText = node.name;
  }, 150);

  commandEl.oninput = debounce(e => {
    node.command = e.target.value;
  }, 150);

  undoEl.oninput = debounce(e => {
    node.undo = e.target.value;
  }, 150);

  typeEl.onchange = debounce(e => {
    node.type = e.target.value;
  }, 150);
  
  // MEMORY SUGGESTIONS (NEW!)
  if (suggestionsEl && lastSavedWorkflowId) {
    loadStepSuggestions(node, suggestionsEl);
  }
}

async function loadStepSuggestions(node, container) {
  try {
    if (!lastSavedWorkflowId) return;
    
    const response = await api(`/workflows/${lastSavedWorkflowId}/nodes/${node.id}/suggestions`);
    if (!response || !response.suggestions || response.suggestions.length === 0) {
      container.innerHTML = '<p style="color: #999; font-size: 0.9em;">No memory suggestions available</p>';
      return;
    }
    
    // Build suggestions UI
    const html = `
      <div class="memory-suggestions-panel">
        <h4 style="margin-top: 0; color: #2196f3;">💡 Memory Suggestions</h4>
        <div class="suggestions-list">
          ${response.suggestions.map((s, idx) => `
            <div class="suggestion-item" style="background: #f5f5f5; padding: 10px; margin: 8px 0; border-radius: 4px; border-left: 3px solid #2196f3;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                <strong>${escapeHtmlSafe(s.field_name)}:</strong>
                <span style="background: #2196f3; color: white; padding: 2px 6px; border-radius: 3px; font-size: 0.85em; font-weight: bold;">${Math.round(s.confidence * 100)}%</span>
              </div>
              <div style="font-size: 0.9em; color: #333; margin-bottom: 6px;">
                💾 <strong>${escapeHtmlSafe(s.suggested_value)}</strong>
              </div>
              <div style="font-size: 0.85em; color: #666; margin-bottom: 8px;">
                "${escapeHtmlSafe(s.memory_content)}"
              </div>
              <button class="btn-use-suggestion" data-index="${idx}"
                style="background: #4caf50; color: white; border: none; padding: 4px 8px; border-radius: 3px; cursor: pointer; font-size: 0.85em;">
                Use this →
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    
    container.innerHTML = html;
    
    // Wire up "Use suggestion" buttons
    container.querySelectorAll('.btn-use-suggestion').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const index = Number(btn.dataset.index || -1);
        const suggestion = response.suggestions[index];
        if (!suggestion) return;
        applyMemorySuggestion(node, suggestion.field_name, suggestion.suggested_value);
      });
    });
    
  } catch (err) {
    console.error('Error loading suggestions:', err);
    container.innerHTML = '';
  }
}

function applyMemorySuggestion(node, field, value) {
  const commandEl = document.getElementById('stepCommand');
  if (!commandEl) return;
  
  // Replace {field} or --field with value
  let command = commandEl.value;
  command = command.replace(`{${field}}`, value);
  command = command.replace(`--${field}`, `--${field} ${value}`);
  
  commandEl.value = command;
  node.command = command;
  
  toast(`Applied memory suggestion: ${field} = ${value}`, true);
}

function openGroupInspector(group) {
  const groupPanel = document.getElementById('groupInspector');
  const stepPanel = document.getElementById('stepInspector');
  const nameEl = document.getElementById('groupName');
  const widthEl = document.getElementById('groupWidth');
  const heightEl = document.getElementById('groupHeight');

  if (!groupPanel || !nameEl || !widthEl || !heightEl) return;

  if (stepPanel) stepPanel.style.display = 'none';
  groupPanel.style.display = 'block';

  nameEl.value = group.name;
  widthEl.value = group.size.width;
  heightEl.value = group.size.height;

  nameEl.oninput = e => {
    group.name = e.target.value;
    const header = document.querySelector(`.workflow-group[data-id="${group.id}"] .workflow-group-header span`);
    if (header) header.textContent = group.name;
  };

  widthEl.oninput = e => {
    const value = Math.max(120, Number(e.target.value) || 0);
    group.size.width = value;
    const groupEl = document.querySelector(`.workflow-group[data-id="${group.id}"]`);
    if (groupEl) groupEl.style.width = `${group.size.width}px`;
  };

  heightEl.oninput = e => {
    const value = Math.max(120, Number(e.target.value) || 0);
    group.size.height = value;
    const groupEl = document.querySelector(`.workflow-group[data-id="${group.id}"]`);
    if (groupEl) groupEl.style.height = `${group.size.height}px`;
  };
}

function selectNode(nodeId) {
  selectedNodeId = nodeId;
  document.querySelectorAll('.workflow-node').forEach(el => {
    el.classList.toggle('selected', el.dataset.id === nodeId);
  });
}

function selectGroup(groupId) {
  selectedGroupId = groupId;
  document.querySelectorAll('.workflow-group').forEach(el => {
    el.classList.toggle('selected', el.dataset.id === groupId);
  });

  if (groupId) {
    selectNode(null);
    const group = workflowGraph.groups.find(g => g.id === groupId);
    if (group) openGroupInspector(group);
    return;
  }

  const groupPanel = document.getElementById('groupInspector');
  const stepPanel = document.getElementById('stepInspector');
  if (groupPanel) groupPanel.style.display = 'none';
  if (stepPanel) stepPanel.style.display = 'block';
}

function redrawConnections() {
  const svg = document.getElementById('workflowLines');
  const viewport = document.getElementById('workflowViewport');
  const canvas = document.getElementById('workflowCanvas');
  if (!svg || !canvas || !viewport) return;

  const viewportRect = viewport.getBoundingClientRect();
  svg.innerHTML = '';

  workflowGraph.edges.forEach(edge => {
    const from = document.querySelector(`[data-id="${edge.from}"]`);
    const to = document.querySelector(`[data-id="${edge.to}"]`);
    if (!from || !to) return;

    const fromPort = from.querySelector(`.node-port.out.${edge.condition}`) || from.querySelector('.node-port.out.always');
    const toPort = to.querySelector('.node-port.in');
    if (!fromPort || !toPort) return;

    // Get bounding rects in viewport space
    const fromRect = fromPort.getBoundingClientRect();
    const toRect = toPort.getBoundingClientRect();

    // Convert to canvas coordinates accounting for zoom/pan transform
    const x1 = (fromRect.left - viewportRect.left - offsetX) / scale + fromRect.width / 2;
    const y1 = (fromRect.top - viewportRect.top - offsetY) / scale + fromRect.height / 2;
    const x2 = (toRect.left - viewportRect.left - offsetX) / scale + toRect.width / 2;
    const y2 = (toRect.top - viewportRect.top - offsetY) / scale + toRect.height / 2;

    const dx = Math.max(40, Math.abs(x2 - x1) / 2);
    const path = `M ${x1} ${y1} C ${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`;
    svg.innerHTML += `
      <path class="${edge.condition || 'always'}" data-from="${edge.from}" data-to="${edge.to}" d="${path}" stroke-width="2" fill="none" />
    `;
  });
}

function serializeWorkflow() {
  const userNodes = workflowGraph.nodes
    .filter(n => n.type !== 'start' && n.type !== 'end' && n.id !== 'start' && n.id !== 'end')
    .map(n => ({
      id: n.id,
      name: n.name,
      type: n.type,
      command: n.command,
      undo: n.undo,
      position: n.position
    }));
  
  const userEdges = workflowGraph.edges
    .filter(e => e.from !== 'start' && e.from !== 'end' && e.to !== 'start' && e.to !== 'end')
    .map(e => ({
      from: e.from,
      to: e.to,
      condition: e.condition || 'always'
    }));
  
  // Always ensure start and end nodes exist
  const nodes = [];
  const edges = [...userEdges];
  
  // Always add start node first
  const startNode = {
    id: 'start',
    name: 'Start',
    type: 'start',
    command: '',
    position: { x: 50, y: 50 }
  };
  nodes.push(startNode);
  
  // Add all user nodes
  nodes.push(...userNodes);
  
  // Always add end node last
  const endNode = {
    id: 'end',
    name: 'End',
    type: 'end',
    command: '',
    position: { x: 800, y: 50 }
  };
  nodes.push(endNode);
  
  // If there are user nodes, ensure they're connected to start and end
  if (userNodes.length > 0) {
    if (userNodes.length === 1 && userEdges.length === 0) {
      // Single node with no connections - connect start→node→end
      const singleNode = userNodes[0];
      edges.push({
        from: 'start',
        to: singleNode.id,
        condition: 'always'
      });
      edges.push({
        from: singleNode.id,
        to: 'end',
        condition: 'always'
      });
    } else if (userEdges.length > 0) {
      // Find nodes with no incoming edges from user (entry points)
      const nodesWithIncoming = new Set(userEdges.map(e => e.to));
      const entryNodes = userNodes.filter(n => !nodesWithIncoming.has(n.id));
      
      // Connect start to entry points
      entryNodes.forEach(n => {
        // Only add if not already connected
        if (!edges.some(e => e.from === 'start' && e.to === n.id)) {
          edges.push({
            from: 'start',
            to: n.id,
            condition: 'always'
          });
        }
      });
      
      // Find nodes with no outgoing edges from user (exit points)
      const nodesWithOutgoing = new Set(userEdges.map(e => e.from));
      const exitNodes = userNodes.filter(n => !nodesWithOutgoing.has(n.id));
      
      // Connect exit points to end
      exitNodes.forEach(n => {
        // Only add if not already connected
        if (!edges.some(e => e.from === n.id && e.to === 'end')) {
          edges.push({
            from: n.id,
            to: 'end',
            condition: 'always'
          });
        }
      });
    } else {
      // Multiple nodes but no connections - connect all to start and end
      userNodes.forEach(n => {
        edges.push({
          from: 'start',
          to: n.id,
          condition: 'always'
        });
        edges.push({
          from: n.id,
          to: 'end',
          condition: 'always'
        });
      });
    }
  } else {
    // Empty workflow - just connect start to end
    edges.push({
      from: 'start',
      to: 'end',
      condition: 'always'
    });
  }
  
  return {
    nodes,
    edges,
    groups: workflowGraph.groups.map(g => ({
      id: g.id,
      name: g.name,
      position: g.position,
      size: g.size,
      collapsed: g.collapsed
    }))
  };
}

function extractId(idObj) {
  if (!idObj) return null;
  if (typeof idObj === 'string') return idObj;
  if (idObj.$oid) return idObj.$oid;
  if (idObj._id) return extractId(idObj._id);
  return String(idObj);
}

async function saveWorkflowGraph() {
  const payload = serializeWorkflow();
  const body = {
    name: 'Visual Workflow',
    description: 'Visual workflow canvas',
    trigger: 'manual',
    nodes: payload.nodes,
    edges: payload.edges,
    groups: payload.groups,
    steps: []
  };

  const result = lastSavedWorkflowId
    ? await api(`/workflows/${lastSavedWorkflowId}`, 'PUT', body)
    : await api('/workflows', 'POST', body);

  if (!result) {
    toast('Failed to save workflow', false);
    return null;
  }

  lastSavedWorkflowId = extractId(result._id || result.id);
  toast('Workflow saved', true);
  return lastSavedWorkflowId;
}

async function runWorkflowGraph() {
  console.log('▶️  runWorkflowGraph called');
  
  let workflowId = lastSavedWorkflowId;
  console.log('📋 lastSavedWorkflowId:', workflowId);
  
  if (!workflowId) {
    console.log('⚠️ No saved workflow ID, attempting to save first...');
    workflowId = await saveWorkflowGraph();
  }

  if (!workflowId) {
    console.error('❌ Failed to get workflow ID, aborting');
    return;
  }

  console.log('✓ Workflow ID confirmed:', workflowId);

  try {
    console.log(`🚀 Calling API: /workflows/${workflowId}/execute`);
    console.log('API function type:', typeof api);
    
    if (typeof api !== 'function') {
      console.error('❌ api is not a function!', { api });
      toast('API function not available', false);
      return;
    }
    
    const result = await api(`/workflows/${workflowId}/execute`, 'POST');
    console.log('📦 API result:', result);
    console.log('Result keys:', Object.keys(result || {}));
    
    if (!result) {
      console.error('❌ API returned null/empty result');
      toast('Failed to run workflow', false);
      return;
    }

    console.log('✓ Valid result received');
    lastRunId = result.run_id || null;
    console.log('📌 Run ID set to:', lastRunId);
    
    // Show execution status modal
    console.log('📞 Calling showWorkflowExecutionModal...');
    showWorkflowExecutionModal(workflowId, lastRunId, result);
    console.log('✅ showWorkflowExecutionModal returned');
    
    if (typeof startTimeline === 'function') {
      console.log('📊 Starting timeline...');
      startTimeline(workflowId);
    } else {
      console.warn('⚠️ startTimeline function not found');
    }
    toast('Workflow running', true);
  } catch (err) {
    console.error('💥 Error executing workflow:', err);
    console.error('Error message:', err.message);
    console.error('Stack:', err.stack);
    toast('Failed to execute workflow', false);
  }
}

function updateNodeStatus(nodeId, status) {
  const nodeEl = document.querySelector(`.workflow-node[data-id="${nodeId}"]`);
  if (!nodeEl) return;
  nodeEl.classList.remove('running', 'success', 'failed', 'undone');
  if (status) nodeEl.classList.add(status);
}

async function undoNode(runId, nodeId) {
  const result = await api(`/workflows/runs/${runId}/undo/${nodeId}`, 'POST');
  if (!result) {
    toast('Undo failed', false);
    return;
  }
  updateNodeStatus(nodeId, 'undone');
  toast('Undo executed', true);
}

function deleteNode(nodeId) {
  // Remove from nodes array
  const index = workflowGraph.nodes.findIndex(n => n.id === nodeId);
  if (index === -1) return;
  
  workflowGraph.nodes.splice(index, 1);
  
  // Remove all edges connected to this node
  workflowGraph.edges = workflowGraph.edges.filter(
    edge => edge.from !== nodeId && edge.to !== nodeId
  );
  
  // Remove DOM element
  const nodeEl = document.querySelector(`.workflow-node[data-id="${nodeId}"]`);
  nodeEl?.remove();
  
  // Clear inspector if this node was selected
  if (selectedNodeId === nodeId) {
    selectedNodeId = null;
    const stepPanel = document.getElementById('stepInspector');
    if (stepPanel) stepPanel.style.display = 'none';
  }
  
  redrawConnections();
  toast('Node deleted', true);
}

function deleteGroup(groupId) {
  // Remove from groups array
  const index = workflowGraph.groups.findIndex(g => g.id === groupId);
  if (index === -1) return;
  
  workflowGraph.groups.splice(index, 1);
  
  // Remove DOM element
  const groupEl = document.querySelector(`.workflow-group[data-id="${groupId}"]`);
  groupEl?.remove();
  
  // Clear inspector if this group was selected
  if (selectedGroupId === groupId) {
    selectedGroupId = null;
    const groupPanel = document.getElementById('groupInspector');
    if (groupPanel) groupPanel.style.display = 'none';
  }
  
  toast('Group deleted', true);
}

function drawPendingConnection(pending, mouseX, mouseY) {
  const svg = document.getElementById('workflowLines');
  if (!svg) return;
  
  // Get source node position
  const sourceNode = workflowGraph.nodes.find(n => n.id === pending.nodeId);
  if (!sourceNode) return;
  
  // Calculate port position (right side of node, accounting for transform)
  const startX = sourceNode.position.x + 220;
  const startY = sourceNode.position.y + 40;
  
  // Redraw all connections first
  redrawConnections();
  
  // Draw temporary line (mouseX/mouseY already in canvas space)
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  line.setAttribute('x1', startX);
  line.setAttribute('y1', startY);
  line.setAttribute('x2', mouseX);
  line.setAttribute('y2', mouseY);
  line.setAttribute('stroke', '#00ff00');
  line.setAttribute('stroke-width', '2');
  line.setAttribute('stroke-dasharray', '5,5');
  line.classList.add('pending-connection');
  
  svg.appendChild(line);
}

// ===== WORKFLOW EXECUTION MONITOR =====

function showWorkflowExecutionModal(workflowId, runId, initialResult) {
  console.log('🚀 showWorkflowExecutionModal called', { workflowId, runId, initialResult });
  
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
          ${(initialResult.execution_log || []).map(line => formatExecutionLogLine(line)).join('')}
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
  
  console.log('📋 Modal content generated, length:', modalContent.length);
  console.log('🎨 Modal content preview:', modalContent.substring(0, 200));
  
  openModal('Workflow Execution', modalContent);
  
  console.log('✅ openModal called, checking DOM...');
  setTimeout(() => {
    const monitorEl = document.querySelector('.execution-monitor');
    const headerEl = document.querySelector('.execution-header');
    const statusEl = document.querySelector('.execution-status');
    const logEl = document.querySelector('.execution-log');
    
    console.log('🔍 DOM Check after modal creation:', {
      executionMonitor: !!monitorEl,
      executionHeader: !!headerEl,
      executionStatus: !!statusEl,
      executionLog: !!logEl,
      modalRoot: !!document.getElementById('modal-root'),
      modalContent: document.querySelector('#modal-root .modal-body')?.innerHTML?.substring(0, 100)
    });
    
    if (monitorEl) {
      const computedStyle = window.getComputedStyle(monitorEl);
      console.log('🎨 Execution monitor computed styles:', {
        display: computedStyle.display,
        flexDirection: computedStyle.flexDirection,
        gap: computedStyle.gap,
        maxHeight: computedStyle.maxHeight
      });
    }
    
    // Run full CSS debug
    debugExecutionMonitorCSS();
  }, 100);
  
  // Setup buttons
  document.getElementById('btn-refresh-exec')?.addEventListener('click', () => {
    console.log('🔄 Refresh button clicked');
    pollWorkflowStatusCanvas(runId);
  });
  
  document.getElementById('btn-close-exec')?.addEventListener('click', () => {
    console.log('❌ Close button clicked');
    if (window.executionPollInterval) {
      clearInterval(window.executionPollInterval);
      window.executionPollInterval = null;
    }
    closeModal();
  });
  
  // Start polling with interval
  console.log('⏱️ Starting polling interval for run:', runId);
  window.executionPollInterval = setInterval(() => {
    pollWorkflowStatusCanvas(runId);
  }, 2000);
}

function formatExecutionLogLine(line) {
  if (typeof line !== 'string') {
    return `<div>${escapeHtml(JSON.stringify(line))}</div>`;
  }
  
  const escaped = escapeHtml(line);
  
  // Color code based on content
  if (escaped.includes('FAILED') || escaped.includes('✗') || escaped.includes('Error')) {
    return `<div style="color: #fca5a5;">${escaped}</div>`;
  }
  if (escaped.includes('SUCCESS') || escaped.includes('✓')) {
    return `<div style="color: #86efac;">${escaped}</div>`;
  }
  if (escaped.includes('SKIPPED') || escaped.includes('⊘')) {
    return `<div style="color: #94a3b8;">${escaped}</div>`;
  }
  
  return `<div>${escaped}</div>`;
}

function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return text.replace(/[&<>"']/g, m => map[m]);
}

function debugExecutionMonitorCSS() {
  console.group('🎨 Execution Monitor CSS Debug');
  
  const elements = {
    'execution-monitor': document.querySelector('.execution-monitor'),
    'modal-body': document.querySelector('#modal-root .modal-body'),
    'execution-header': document.querySelector('.execution-header'),
    'execution-status': document.querySelector('.execution-status'),
    'execution-log': document.querySelector('.execution-log'),
    'log-content': document.querySelector('.log-content')
  };
  
  Object.entries(elements).forEach(([name, el]) => {
    if (!el) {
      console.warn(`❌ ${name} not found in DOM`);
      return;
    }
    
    const style = window.getComputedStyle(el);
    console.log(`✓ ${name}:`, {
      display: style.display,
      visibility: style.visibility,
      opacity: style.opacity,
      width: style.width,
      height: style.height,
      flexDirection: style.flexDirection,
      overflow: style.overflow,
      classes: el.className
    });
  });
  
  // Check CSS stylesheet
  const stylesheets = Array.from(document.styleSheets);
  const workflowCSS = stylesheets.find(s => s.href && s.href.includes('workflow.css'));
  if (workflowCSS) {
    console.log('✓ workflow.css loaded');
    try {
      const rules = Array.from(workflowCSS.cssRules).filter(r => r.selectorText && r.selectorText.includes('execution'));
      console.log(`Found ${rules.length} execution-related CSS rules`);
      rules.forEach(r => console.log('  -', r.selectorText));
    } catch (e) {
      console.warn('Could not access CSS rules (CORS)');
    }
  } else {
    console.warn('❌ workflow.css not loaded');
  }
  
  console.groupEnd();
}

async function pollWorkflowStatusCanvas(runId) {
  try {
    console.log('📊 Polling workflow status for run:', runId);
    
    const response = await fetch(`/api/workflows/runs/${runId}`);
    console.log('📡 Poll response status:', response.status);
    
    if (!response.ok) {
      console.error('❌ Poll failed with status:', response.status);
      return;
    }
    
    const data = await response.json();
    console.log('📦 Poll data received:', data);
    
    if (data && data.result) {
      const result = data.result;
      console.log('✓ Valid result data:', { status: result.workflow_status, steps: result.steps_completed, errors: result.error_count });
      
      // Update status elements if they exist
      const statusEl = document.getElementById('exec-status');
      if (statusEl) {
        statusEl.textContent = result.workflow_status || 'running';
        console.log('✓ Updated status element to:', result.workflow_status);
      } else {
        console.warn('⚠️ Status element not found');
      }
      
      const stepsEl = document.getElementById('exec-steps');
      if (stepsEl) {
        stepsEl.textContent = result.steps_completed || 0;
        console.log('✓ Updated steps element to:', result.steps_completed);
      } else {
        console.warn('⚠️ Steps element not found');
      }
      
      const errorsEl = document.getElementById('exec-errors');
      if (errorsEl) {
        errorsEl.textContent = result.error_count || 0;
        errorsEl.style.color = (result.error_count || 0) > 0 ? '#ef4444' : '#10b981';
        console.log('✓ Updated errors element to:', result.error_count);
      } else {
        console.warn('⚠️ Errors element not found');
      }
      
      const logEl = document.getElementById('exec-log');
      if (logEl) {
        logEl.innerHTML = (result.execution_log || []).map(line => formatExecutionLogLine(line)).join('');
        console.log('✓ Updated log with', (result.execution_log || []).length, 'lines');
      } else {
        console.warn('⚠️ Log element not found');
      }
      
      // Stop polling if workflow is no longer running
      if (result.workflow_status !== 'running' && window.executionPollInterval) {
        console.log('✅ Workflow completed with status:', result.workflow_status);
        clearInterval(window.executionPollInterval);
        window.executionPollInterval = null;
      }
    } else {
      console.warn('⚠️ No result data in response');
    }
  } catch (error) {
    console.error('💥 Error polling workflow status:', error);
  }
}

// Export functions to global scope for use by other modules
window.updateNodeStatus = updateNodeStatus;
window.undoNode = undoNode;

document.addEventListener('DOMContentLoaded', initWorkflowCanvas);
} catch (e) {
  console.error('💥 FATAL ERROR in workflow-canvas.js:', e);
  console.error('Stack:', e.stack);
}
})();