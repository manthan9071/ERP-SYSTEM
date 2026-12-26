import { NAV_SECTIONS, state, canViewModule, getScopeLabel } from '../api.js';
import { esc, refreshIcons } from '../formatters.js';

export function renderSidebar(onNavigate, onToggleCollapse) {
  const el = document.getElementById('sidebar');
  if (!el) return;

  const visibleSections = NAV_SECTIONS.map((sec) => ({
    ...sec,
    items: sec.items
      .map((item) => {
        if (Array.isArray(item.children)) {
          const visibleChildren = item.children.filter((c) => canViewModule(c.moduleKey));
          if (visibleChildren.length === 0) return null;
          return { ...item, children: visibleChildren };
        }
        return canViewModule(item.moduleKey) ? item : null;
      })
      .filter(Boolean)
  })).filter((sec) => sec.items.length > 0);

  const renderNavItem = (item) => {
    if (Array.isArray(item.children) && item.children.length > 0) {
      const hasActiveChild = item.children.some((c) => c.id === state.currentPage);
      const isOpen = Boolean(state.openSidebarGroups?.[item.id]) || hasActiveChild;
      return `
        <div class="nav-group">
          <button type="button"
            class="nav-item-btn ${hasActiveChild ? 'active' : ''} ${isOpen ? 'group-open' : ''}"
            data-group-toggle="${esc(item.id)}"
            title="${esc(item.label)}">
            <i data-lucide="${esc(item.icon)}"></i>
            <span class="nav-item-label">${esc(item.label)}</span>
            <i data-lucide="chevron-down" class="nav-group-chevron"></i>
          </button>
          <div class="nav-sublist" style="display:${isOpen ? 'flex' : 'none'};">
            ${item.children.map((child) => `
              <button type="button"
                class="nav-item-btn nav-subitem-btn ${state.currentPage === child.id ? 'active' : ''}"
                data-nav-id="${esc(child.id)}"
                title="${esc(child.label)}">
                <i data-lucide="${esc(child.icon)}"></i>
                <span class="nav-item-label">${esc(child.label)}</span>
              </button>
            `).join('')}
          </div>
        </div>
      `;
    }

    return `
      <button type="button"
        class="nav-item-btn ${state.currentPage === item.id ? 'active' : ''}"
        data-nav-id="${esc(item.id)}"
        title="${esc(item.label)}">
        <i data-lucide="${esc(item.icon)}"></i>
        <span class="nav-item-label">${esc(item.label)}</span>
      </button>
    `;
  };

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
          ${sec.items.map(renderNavItem).join('')}
        </div>
      `).join('')}
    </nav>

    <div class="sidebar-footer">
      <span class="text-truncate" title="${esc(getScopeLabel())}">${esc(getScopeLabel())}</span>
      <span class="ent-badge badge-neutral" style="font-size:10.5px;">${esc(state.auth.loginType || 'MainAdmin')}</span>
    </div>
  `;

  el.querySelectorAll('[data-group-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const gid = btn.dataset.groupToggle;
      if (!state.openSidebarGroups) state.openSidebarGroups = {};
      if (state.sidebarCollapsed) {
        state.openSidebarGroups[gid] = true;
        onToggleCollapse();
        return;
      }
      state.openSidebarGroups[gid] = !state.openSidebarGroups[gid];
      renderSidebar(onNavigate, onToggleCollapse);
    });
  });

  el.querySelectorAll('[data-nav-id]').forEach((btn) => {
    btn.addEventListener('click', () => onNavigate(btn.dataset.navId));
  });

  const collapseBtn = el.querySelector('#btn-collapse-sidebar');
  if (collapseBtn) {
    collapseBtn.addEventListener('click', onToggleCollapse);
  }

  refreshIcons(el);
}
