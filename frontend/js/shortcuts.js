/**
 * Keyboard Shortcuts System
 * Power-user friendly shortcuts
 */

const Shortcuts = {
  'ctrl+n': () => {
    const btn = document.querySelector('[data-view="projects"]');
    const newBtn = document.querySelector('#btn-new-project') || document.querySelector('[id*="NewProject"]');
    if (newBtn) newBtn.click();
  },
  'ctrl+shift+w': () => {
    const btn = document.querySelector('[data-view="workflows"]');
    const addBtn = document.querySelector('#btn-add-workflow') || document.querySelector('[id*="AddWorkflow"]');
    if (addBtn) addBtn.click();
  },
  'ctrl+enter': () => {
    const executeBtn = document.getElementById('executeCommand');
    if (executeBtn) executeBtn.click();
  },
  'ctrl+,': () => {
    const settingsLink = document.querySelector('[data-view="settings"]');
    if (settingsLink) settingsLink.click();
  },
  'ctrl+shift+p': () => {
    // Open command palette (to be implemented)
    console.log('Command palette');
  },
  'esc': () => {
    closeModal();
  }
};

document.addEventListener('keydown', (e) => {
  // Don't trigger shortcuts while typing in input fields
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
    if (e.key === 'Escape') {
      closeModal();
    }
    return;
  }

  let key = [];
  if (e.ctrlKey) key.push('ctrl');
  if (e.shiftKey) key.push('shift');
  if (e.altKey) key.push('alt');
  key.push(e.key.toLowerCase());

  const combo = key.join('+');
  if (Shortcuts[combo]) {
    e.preventDefault();
    Shortcuts[combo]();
  }
});

// Show help overlay
function showShortcutHelp() {
  const helpOverlay = document.getElementById('shortcut-help');
  if (helpOverlay) {
    helpOverlay.classList.toggle('hidden');
  }
}

document.addEventListener('DOMContentLoaded', function() {
  // Bind help button to show shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === '?') {
      showShortcutHelp();
    }
  });
});
