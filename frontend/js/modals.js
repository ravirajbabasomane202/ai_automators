/**
 * Modal System (Plain JS)
 * Core modal + confirmation + toast system
 */

function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

function openModal(title, content, onSubmit) {
  console.log('openModal called with title:', title);
  console.log('Content length:', content ? content.length : 0);
  console.log('Content preview:', content ? content.substring(0, 150) : 'empty');

  // Remove existing modals from modal-root first
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';

  // Create the modal structure
  const modalHTML = `
    <div class="modal-backdrop">
      <div class="modal">
        <div class="modal-header">
          <h2>${title}</h2>
          <button class="modal-close" id="modal-close-btn">&times;</button>
        </div>
        <div class="modal-body">${content}</div>
        <div class="modal-actions">
          <button class="btn btn-outline" id="modal-cancel">Cancel</button>
          <button class="btn btn-primary" id="modal-submit">Save</button>
        </div>
      </div>
    </div>
  `;

  console.log('Modal HTML structure created, length:', modalHTML.length);

  // Add to modal-root
  if (root) {
    root.innerHTML = modalHTML;
    console.log('✅ Modal added to existing modal-root');
  } else {
    // Fallback: create modal-root if it doesn't exist
    const modalRoot = document.createElement('div');
    modalRoot.id = 'modal-root';
    modalRoot.innerHTML = modalHTML;
    document.body.appendChild(modalRoot);
    console.log('✅ Modal root created and added to body');
  }

  // Verify DOM structure
  setTimeout(() => {
    const backdrop = document.querySelector('#modal-root .modal-backdrop');
    const modal = document.querySelector('#modal-root .modal');
    const body = document.querySelector('#modal-root .modal-body');
    console.log('🔍 Modal DOM verification:', {
      backdrop: !!backdrop,
      modal: !!modal,
      body: !!body,
      bodyContent: body ? body.innerHTML.substring(0, 100) : 'not found'
    });
  }, 50);

  // Get references to elements
  const backdrop = document.querySelector('#modal-root .modal-backdrop');
  const modal = document.querySelector('#modal-root .modal');
  const cancelBtn = document.getElementById('modal-cancel');
  const submitBtn = document.getElementById('modal-submit');
  const closeBtn = document.getElementById('modal-close-btn');

  const closeModalInternal = () => {
    const currentRoot = document.getElementById('modal-root');
    if (currentRoot) currentRoot.innerHTML = '';
  };

  if (cancelBtn) cancelBtn.onclick = closeModalInternal;
  if (closeBtn) closeBtn.onclick = closeModalInternal;
  if (backdrop) {
    backdrop.onclick = (e) => {
      if (e.target === backdrop) closeModalInternal();
    };
  }

  if (modal) {
    modal.onclick = (e) => e.stopPropagation();
  }

  if (submitBtn && onSubmit) {
    submitBtn.onclick = () => {
      try {
        onSubmit();
        closeModalInternal();
      } catch (err) {
        console.error('Modal submit error:', err);
        toast('Error submitting form', false);
      }
    };
  }
}

function confirmAction(ruleKey, onConfirm) {
  const rule = SafetyRules[ruleKey];
  if (!rule) return onConfirm?.();

  const textInput = rule.requireText
    ? `<input id="confirm-text" placeholder="Type '${rule.requireText}' to confirm" class="confirm-text-input">`
    : '';

  openModal(
    'Confirm Action',
    `
      <div class="danger-text">${rule.message}</div>
      ${textInput}
    `,
    () => {
      if (rule.requireText) {
        const val = document.getElementById('confirm-text').value;
        if (val !== rule.requireText) {
          toast('Confirmation text mismatch', false);
          return;
        }
      }
      if (onConfirm && typeof onConfirm === 'function') {
        onConfirm();
      }
    }
  );
}
