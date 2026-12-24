import { NAV_SECTIONS, state, canViewModule } from '../api.js';
import { esc, refreshIcons } from '../formatters.js';

export function renderSidebar(onNavigate, onToggleCollapse) {
  const el = document.getElementById('sidebar');
  if (!el) return;

  const visibleSections = NAV_SECTIONS.map((sec) => ({
    ...sec,
    items: sec.items.filter((item) => canViewModule(item.moduleKey))
  })).filter((sec) => sec.items.length > 0);

  el.innerHTML = `
    <div class="sidebar-brand">
      <div class="brand-identity">
        <div class="brand-logo" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="7" height="7" rx="1.5"></rect>
            <rect x="14" y="3" width="7" height="7" rx="1.5"></rect>
            <rect x="3" y="14" width="7" height="7" rx="1.5"></rect>
            <path d="M14 17.5h7"></path>
            <path d="M17.5 14v7"></path>
          </svg>
        </div>
        <span class="brand-name">Business Analytics</span>
      </div>
      <button type="button" class="sidebar-collapse-btn" id="btn-collapse-sidebar" title="Collapse sidebar">
        <i data-lucide="panel-left-close" class="icon-14"></i>
      </button>
    </div>

    <nav class="sidebar-nav">
      ${visibleSections.map((sec) => `
        <div class="nav-section">
          <div class="nav-section-label">${esc(sec.label)}</div>
          ${sec.items.map((item) => `
            <button type="button"
              class="nav-item-btn ${state.currentPage === item.id ? 'active' : ''}"
              data-nav-id="${esc(item.id)}"
              title="${esc(item.label)}">
              <i data-lucide="${esc(item.icon)}"></i>
              <span class="nav-item-label">${esc(item.label)}</span>
            </button>
          `).join('')}
        </div>
      `).join('')}
    </nav>

    <div class="sidebar-footer">
      <span class="text-truncate">${esc(state.meta.companies.length || 0)} Companies Active</span>
      <span class="ent-badge badge-neutral" style="font-size:10.5px;">${esc(state.auth.loginType || 'MainAdmin')}</span>
    </div>
  `;

  el.querySelectorAll('[data-nav-id]').forEach((btn) => {
    btn.addEventListener('click', () => onNavigate(btn.dataset.navId));
  });

  const collapseBtn = el.querySelector('#btn-collapse-sidebar');
  if (collapseBtn) {
    collapseBtn.addEventListener('click', onToggleCollapse);
  }

  refreshIcons(el);
}
