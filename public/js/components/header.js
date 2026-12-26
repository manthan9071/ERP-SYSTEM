import { getFlatNavItems, state, getScopedCompanies, getScopedFirms } from '../api.js';
import { esc, formatDateTime, refreshIcons } from '../formatters.js';

function getPageMeta(pageId) {
  const found = getFlatNavItems().find((i) => i.id === pageId);
  if (found) return { section: found.sectionLabel || 'ANALYTICS', title: found.label };
  return { section: 'OVERVIEW', title: 'Dashboard' };
}

export function renderHeader({ onNavigate, onFilterChange, onToggleSidebar, onOpenSearch, onJoinCompany, onSwitchScope, onLogout }) {
  const el = document.getElementById('top-header');
  if (!el) return;

  const { section, title } = getPageMeta(state.currentPage);
  const scopedCompanies = getScopedCompanies();
  const availableFirms = getScopedFirms();
  const isCompanyLocked = state.filters.companyIds.length > 0;
  const isFirmLocked = state.filters.firmIds.length > 0;
  const selectedCompany = state.filters.companyIds.length === 1 ? state.filters.companyIds[0] : (scopedCompanies.length === 1 && isCompanyLocked ? scopedCompanies[0].id : 'ALL');
  const selectedFirm = state.filters.firmIds.length === 1 ? state.filters.firmIds[0] : 'ALL';
  const notifications = state.meta.notifications || [];
  const dbModeLabel = state.meta.dbStatus?.prismaActive ? 'PostgreSQL + Prisma' : 'Local Prisma Store';
  const user = state.auth.user || { name: 'Admin', email: 'admin@marutifab.in', loginType: 'MainAdmin' };
  const loginTypeLabel = user.loginType || state.auth.loginType || 'MainAdmin';
  const initials = (user.name || 'A').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  el.innerHTML = `
    <div class="header-left">
      <button type="button" class="header-icon-btn" id="btn-header-sidebar-toggle" title="Toggle navigation">
        <i data-lucide="panel-left" class="icon-16"></i>
      </button>
      <nav class="breadcrumb-nav" aria-label="Breadcrumb">
        <span class="text-capitalize">${esc(section.toLowerCase())}</span>
        <i data-lucide="chevron-right" class="icon-14" style="color:#9CA3AF;"></i>
        <span class="breadcrumb-current">${esc(title)}</span>
      </nav>
    </div>

    <div class="header-right">
      ${(state.meta.companies || []).length > 0 ? `
        <button type="button" class="btn-enterprise btn-enterprise-sm" id="btn-header-switch-scope" title="Open Workspace Flow (Company → FY → Group → Firm)">
          <i data-lucide="layers" class="icon-14"></i>
          <span>Switch</span>
        </button>
      ` : ''}
      ${!state.auth.isMainAdmin ? `
        <button type="button" class="btn-enterprise btn-enterprise-sm" id="btn-header-join-company" title="Enter Company Join Code">
          <i data-lucide="key-round" class="icon-14"></i>
          <span>Join Company</span>
        </button>
      ` : ''}
      <button type="button" class="btn-enterprise btn-enterprise-sm" id="btn-header-live-excel" title="Connect Live Excel">
        <span class="status-dot dot-green"></span>
        <span>Live Excel</span>
      </button>

      <select id="header-company-select" class="header-select header-select-company-desktop" aria-label="Global Company Selector" ${isCompanyLocked ? 'disabled title="Active workspace is locked to this Company / Group. Use the Switch button to change."' : ''}>
        ${!isCompanyLocked ? `<option value="ALL" ${selectedCompany === 'ALL' ? 'selected' : ''}>All Companies (${scopedCompanies.length})</option>` : ''}
        ${scopedCompanies.map((c) => {
          const prefix = c.companyType === 'Group' ? '[Group] ' : c.companyType === 'SubCompany' ? '↳ ' : '';
          return `<option value="${esc(c.id)}" ${selectedCompany === c.id || isCompanyLocked ? 'selected' : ''}>${esc(prefix + c.name)}</option>`;
        }).join('')}
      </select>

      <select id="header-firm-select" class="header-select header-select-company-desktop" aria-label="Global Firm Selector" ${isFirmLocked ? 'disabled title="Active workspace is locked to this Firm. Use the Switch button to change."' : ''}>
        ${!isFirmLocked ? `<option value="ALL" ${selectedFirm === 'ALL' ? 'selected' : ''}>All Firms (${availableFirms.length})</option>` : ''}
        ${availableFirms.map((f) => `
          <option value="${esc(f.id)}" ${selectedFirm === f.id || isFirmLocked ? 'selected' : ''}>${esc(f.name)}</option>
        `).join('')}
      </select>

      <select id="header-fy-select" class="header-select" aria-label="Financial Year Selector">
        ${state.meta.financialYears.map((fy) => `
          <option value="${esc(fy)}" ${state.filters.fy === fy ? 'selected' : ''}>FY ${esc(fy)}</option>
        `).join('')}
      </select>

      <button type="button" class="search-trigger-btn" id="btn-global-search" title="Search (Ctrl+K)">
        <i data-lucide="search" class="icon-14"></i>
        <span class="search-label">Search...</span>
        <kbd class="kbd-hint">Ctrl K</kbd>
      </button>

      <div class="dropdown">
        <button type="button" class="header-icon-btn" data-bs-toggle="dropdown" aria-expanded="false" title="Notifications">
          <i data-lucide="bell" class="icon-16"></i>
          ${notifications.length > 0 ? '<span class="notif-dot"></span>' : ''}
        </button>
        <div class="dropdown-menu dropdown-menu-end header-dropdown-menu" style="width:310px;">
          <div class="px-2 py-1 d-flex justify-content-between align-items-center border-bottom mb-1">
            <span style="font-size:12px;font-weight:600;color:#111827;">Notifications</span>
            <span class="ent-badge badge-neutral" style="font-size:11px;">${notifications.length}</span>
          </div>
          ${notifications.length === 0 ? '<div class="px-2 py-3 text-center text-secondary" style="font-size:12.5px;">All systems operational</div>' : ''}
          ${notifications.map((n) => `
            <button type="button" class="dropdown-item text-wrap py-2" data-notif-target="${esc(n.target)}">
              <div class="d-flex align-items-start gap-2">
                <span class="status-dot ${n.severity === 'danger' ? 'dot-red' : 'dot-orange'} mt-1"></span>
                <div>
                  <div style="font-size:12.5px;font-weight:500;color:#111827;">${esc(n.title)}</div>
                  <div style="font-size:11.5px;color:#6B7280;">${esc(n.subtitle)}</div>
                  <div style="font-size:10.5px;color:#9CA3AF;margin-top:2px;">${formatDateTime(n.time)}</div>
                </div>
              </div>
            </button>
          `).join('')}
        </div>
      </div>

      <div class="dropdown">
        <button type="button" class="user-pill-btn" data-bs-toggle="dropdown" aria-expanded="false">
          <span class="user-avatar">${esc(initials)}</span>
          <span class="user-pill-name">${esc(user.name)}</span>
          <i data-lucide="chevron-down" class="icon-14 text-secondary"></i>
        </button>
        <div class="dropdown-menu dropdown-menu-end header-dropdown-menu">
          <div class="px-2 py-2 border-bottom mb-1">
            <div style="font-size:13px;font-weight:600;color:#111827;">${esc(user.name)}</div>
            <div style="font-size:11.5px;color:#6B7280;">${esc(user.email)}</div>
            <div class="mt-1 d-flex flex-wrap gap-1">
              <span class="ent-badge badge-accent" style="font-size:10.5px;">${esc(loginTypeLabel)}</span>
              <span class="ent-badge badge-neutral" style="font-size:10.5px;">${esc(dbModeLabel)}</span>
            </div>
          </div>
          <button type="button" class="dropdown-item d-flex align-items-center gap-2" data-profile-nav="companies">
            <i data-lucide="building-2" class="icon-14"></i> Companies & Firms
          </button>
          <button type="button" class="dropdown-item d-flex align-items-center gap-2" data-profile-nav="sheets">
            <i data-lucide="sheet" class="icon-14"></i> Data Connections
          </button>
          <button type="button" class="dropdown-item d-flex align-items-center gap-2" data-profile-nav="settings">
            <i data-lucide="settings" class="icon-14"></i> Workspace Settings
          </button>
          <div class="dropdown-divider my-1"></div>
          <button type="button" class="dropdown-item d-flex align-items-center gap-2 text-danger" id="btn-logout">
            <i data-lucide="log-out" class="icon-14"></i> Sign Out
          </button>
        </div>
      </div>
    </div>
  `;

  el.querySelector('#btn-header-sidebar-toggle').addEventListener('click', onToggleSidebar);
  el.querySelector('#btn-header-switch-scope')?.addEventListener('click', () => onSwitchScope && onSwitchScope());
  el.querySelector('#btn-header-join-company')?.addEventListener('click', () => onJoinCompany && onJoinCompany());
  el.querySelector('#btn-header-live-excel').addEventListener('click', () => onNavigate('excel'));
  el.querySelector('#btn-global-search').addEventListener('click', onOpenSearch);

  el.querySelector('#header-company-select').addEventListener('change', (e) => {
    const val = e.target.value;
    state.filters.companyIds = val === 'ALL' ? [] : [val];
    state.filters.firmIds = [];
    onFilterChange();
  });

  el.querySelector('#header-firm-select').addEventListener('change', (e) => {
    const val = e.target.value;
    state.filters.firmIds = val === 'ALL' ? [] : [val];
    onFilterChange();
  });

  el.querySelector('#header-fy-select').addEventListener('change', (e) => {
    state.filters.fy = e.target.value;
    state.filters.startDate = '';
    state.filters.endDate = '';
    onFilterChange();
  });

  el.querySelectorAll('[data-notif-target]').forEach((btn) => {
    btn.addEventListener('click', () => onNavigate(btn.dataset.notifTarget));
  });

  el.querySelectorAll('[data-profile-nav]').forEach((btn) => {
    btn.addEventListener('click', () => onNavigate(btn.dataset.profileNav));
  });

  const logoutBtn = el.querySelector('#btn-logout');
  if (logoutBtn && onLogout) logoutBtn.addEventListener('click', onLogout);

  refreshIcons(el);
}
