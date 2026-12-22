let modalInstance = null;

export function openModal({ title, bodyHtml, footerHtml = '', size = '' }) {
  const modalEl = document.getElementById('app-modal');
  const dialogEl = document.getElementById('app-modal-dialog');
  const titleEl = document.getElementById('app-modal-title');
  const bodyEl = document.getElementById('app-modal-body');
  const footerEl = document.getElementById('app-modal-footer');

  dialogEl.className = `modal-dialog modal-dialog-centered ${size}`;
  titleEl.textContent = title || '';
  bodyEl.innerHTML = bodyHtml || '';
  footerEl.innerHTML = footerHtml || '';
  footerEl.style.display = footerHtml ? 'flex' : 'none';

  if (!modalInstance) {
    modalInstance = new window.bootstrap.Modal(modalEl);
  }
  modalInstance.show();
  return { modalEl, bodyEl, footerEl, close: () => modalInstance.hide() };
}

export function closeModal() {
  if (modalInstance) modalInstance.hide();
}
