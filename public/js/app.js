import { getFlatNavItems, state, refreshMeta, apiFetch, showToast, setUnauthorizedHandler, canViewModule, getScopedCompanies } from './api.js';
import { esc, refreshIcons } from './formatters.js';
import { renderSidebar } from './components/sidebar.js';
import { renderHeader } from './components/header.js';
import { disposeAllCharts } from './components/chartWrapper.js';
import { openModal, closeModal } from './components/modal.js';

import { renderOverviewPage } from './pages/overview.js';
import { renderPartyMasterPage } from './pages/partyMaster.js';
import { renderMachineMasterPage } from './pages/machineMaster.js';
import { renderPurchasePage } from './pages/purchase.js';
import { renderSalesPage } from './pages/sales.js';
import { renderVouchersPage } from './pages/vouchers.js';
import { renderLedgerPage } from './pages/ledger.js';
import { renderOutstandingPage } from './pages/outstanding.js';
import { renderGstPage } from './pages/gst.js';
import { renderInventoryPage } from './pages/inventory.js';
import { renderProductionPage } from './pages/production.js';
import { renderFinancialsPage } from './pages/financials.js';
import { renderPayrollPage } from './pages/payroll.js';
import { renderComparisonPage } from './pages/comparison.js';
import { renderCustomReportsPage } from './pages/customReports.js';
import { renderCompaniesPage } from './pages/companies.js';
import { renderExcelConnectionsPage } from './pages/excelConnections.js';
import { renderSheetsConnectionsPage } from './pages/sheetsConnections.js';
import { renderWorksheetMappingPage } from './pages/worksheetMapping.js';
import { renderSyncHistoryPage } from './pages/syncHistory.js';
import { renderUsersPage } from './pages/users.js';
import { renderAuditLogsPage } from './pages/auditLogs.js';
import { renderSettingsPage } from './pages/settings.js';

const PAGE_RENDERERS = {
  dashboard: renderOverviewPage,
  'party-master': renderPartyMasterPage,
  'machine-master': renderMachineMasterPage,
  purchase: renderPurchasePage,
  sales: renderSalesPage,
  vouchers: renderVouchersPage,
  ledger: renderLedgerPage,
  outstanding: renderOutstandingPage,
  gst: renderGstPage,
  inventory: renderInventoryPage,
  production: renderProductionPage,
  financials: renderFinancialsPage,
  payroll: renderPayrollPage,
  comparison: renderComparisonPage,
  'custom-reports': renderCustomReportsPage,
  companies: renderCompaniesPage,
  excel: renderExcelConnectionsPage,
  sheets: renderSheetsConnectionsPage,
  mapping: renderWorksheetMappingPage,
  'sync-history': renderSyncHistoryPage,
  users: renderUsersPage,
  'audit-logs': renderAuditLogsPage,
  settings: renderSettingsPage
};

let searchModalInstance = null;

function openGlobalSearch() {
  const modalEl = document.getElementById('global-search-modal');
  const input = document.getElementById('global-search-input');
  const resultsEl = document.getElementById('global-search-results');

  if (!searchModalInstance) {
    searchModalInstance = new window.bootstrap.Modal(modalEl);
  }

  const allItems = [
    ...getFlatNavItems().map((i) => ({ type: 'Page', label: i.label, sub: i.sectionLabel, target: i.id })),
    ...getScopedCompanies().map((c) => ({ type: 'Company', label: c.name, sub: `${c.code} · ${c.city}`, companyId: c.id }))
  ];

  function renderResults(q = '') {
    const query = q.trim().toLowerCase();
    const matches = allItems.filter((item) =>
      !query || item.label.toLowerCase().includes(query) || item.sub.toLowerCase().includes(query)
    ).slice(0, 12);

    resultsEl.innerHTML = matches.length === 0
      ? '<div class="p-3 text-center text-secondary" style="font-size:13px;">No matching pages or companies</div>'
      : matches.map((m, idx) => `
          <div class="search-result-item" data-idx="${idx}">
            <div>
              <div class="fw-medium">${esc(m.label)}</div>
              <div style="font-size:11.5px;color:#6B7280;">${esc(m.sub)}</div>
            </div>
            <span class="ent-badge badge-neutral">${esc(m.type)}</span>
          </div>
        `).join('');

    resultsEl.querySelectorAll('.search-result-item').forEach((el) => {
      el.addEventListener('click', () => {
        const item = matches[Number(el.dataset.idx)];
        searchModalInstance.hide();
        if (item.target) navigateTo(item.target);
        else if (item.companyId) {
          state.filters.companyIds = [item.companyId];
          state.filters.firmIds = [];
          navigateTo(state.currentPage);
        }
      });
    });
  }

  input.value = '';
  renderResults('');
  input.oninput = (e) => renderResults(e.target.value);
  searchModalInstance.show();
  setTimeout(() => input.focus(), 180);
}

function updateShellClasses() {
  const shell = document.getElementById('app-shell');
  shell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  shell.classList.toggle('mobile-sidebar-open', state.mobileMenuOpen);
}

function toggleSidebar() {
  if (window.innerWidth < 992) {
    state.mobileMenuOpen = !state.mobileMenuOpen;
  } else {
    state.sidebarCollapsed = !state.sidebarCollapsed;
  }
  updateShellClasses();
}

function openJoinCompanyModal() {
  openModal({
    title: 'Join Company via Code',
    bodyHtml: `
      <form id="join-company-form" class="d-flex flex-column gap-3">
        <div>
          <label class="filter-label d-block mb-1">Company Join Code / ID *</label>
          <input id="join-company-code" class="filter-control w-100" placeholder="e.g. MFP-4821" required />
          <div class="mt-2" style="font-size:12px;color:#6B7280;">
            Enter the secret Join Code shared by the Company Admin / Owner. Accountants and Managers can link multiple companies from one login.
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
      <button type="submit" form="join-company-form" class="btn-enterprise btn-enterprise-primary">Join Company</button>
    `
  });

  document.getElementById('join-company-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('join-company-code').value.trim();
    try {
      const res = await apiFetch('/api/companies/join', {
        method: 'POST',
        body: JSON.stringify({ companyCode: code })
      });
      closeModal();
      await refreshMeta();
      showToast(res.alreadyJoined ? `Already connected to ${res.company.name}` : `Joined ${res.company.name}`);
      navigateTo(state.currentPage);
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });
}

function renderChrome() {
  renderSidebar(
    (pageId) => navigateTo(pageId),
    () => toggleSidebar()
  );
  renderHeader({
    onNavigate: (pageId) => navigateTo(pageId),
    onFilterChange: () => navigateTo(state.currentPage),
    onToggleSidebar: () => toggleSidebar(),
    onOpenSearch: () => openGlobalSearch(),
    onJoinCompany: () => openJoinCompanyModal(),
    onSwitchScope: () => openScopeSelectorModal(),
    onLogout: async () => {
      try { await apiFetch('/api/auth/logout', { method: 'POST' }); } catch {}
      state.auth = { user: null, loginType: '', isMainAdmin: false, permissions: [], effectiveModules: {}, companyAccess: [], allowedCompanyIds: [], isSuperAdmin: false };
      renderLoginGate();
    }
  });
  updateShellClasses();
}

function renderLoginGate() {
  const shell = document.getElementById('app-shell');
  const sidebar = document.getElementById('sidebar');
  const header = document.getElementById('top-header');
  const content = document.getElementById('page-content');
  if (sidebar) sidebar.style.display = 'none';
  if (header) header.style.display = 'none';
  shell.querySelector('.main-wrapper').style.marginLeft = '0';

  let mode = 'login'; // 'login' | 'register'

  function renderAuthCard() {
    content.innerHTML = `
      <div style="min-height:85vh;display:flex;align-items:center;justify-content:center;">
        <div class="ent-card" style="width:100%;max-width:430px;padding:28px;">
          <div class="d-flex align-items-center gap-2 mb-3">
            <div class="brand-logo" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect><path d="M14 17.5h7"></path><path d="M17.5 14v7"></path></svg>
            </div>
            <span class="brand-name" style="font-size:16px;">Business Analytics</span>
          </div>

          <div class="ent-tabs mb-3">
            <button type="button" class="ent-tab-btn ${mode === 'login' ? 'active' : ''}" id="auth-tab-login">Sign In</button>
            <button type="button" class="ent-tab-btn ${mode === 'register' ? 'active' : ''}" id="auth-tab-register">Create Account</button>
          </div>

          <div id="login-error" class="text-danger mb-2" style="font-size:12.5px;display:none;"></div>

          ${mode === 'login' ? `
            <h1 class="page-title" style="font-size:19px;">Sign in to your workspace</h1>
            <p class="page-subtitle mb-3">Supports Main Company Admin, Owner, Manager &amp; Accountant logins.</p>
            <form id="login-form" class="d-flex flex-column gap-3">
              <div>
                <label class="filter-label d-block mb-1">Email Address</label>
                <input id="login-email" type="email" class="filter-control w-100" value="admin@marutifab.in" required />
              </div>
              <div>
                <label class="filter-label d-block mb-1">Password</label>
                <input id="login-password" type="password" class="filter-control w-100" placeholder="Enter password" required />
              </div>
              <button type="submit" id="login-submit" class="btn-enterprise btn-enterprise-primary w-100">Sign In</button>
            </form>
            <div class="mt-3 pt-2 border-top text-secondary" style="font-size:11.5px;">
              Main Company Admin: <code>admin@marutifab.in</code> / <code>Admin@123</code>
            </div>
          ` : `
            <h1 class="page-title" style="font-size:19px;">Register Account</h1>
            <p class="page-subtitle mb-3">Create an Owner, Manager, or Accountant login and join using a Company Code.</p>
            <form id="register-form" class="d-flex flex-column gap-3">
              <div>
                <label class="filter-label d-block mb-1">Login Type *</label>
                <select id="reg-type" class="filter-control w-100">
                  <option value="Manager">Manager (Single/Assigned Company Ops)</option>
                  <option value="Accountant">Accountant (Multi-Company Finance)</option>
                  <option value="Owner">Owner (Company / Firm Owner)</option>
                </select>
              </div>
              <div>
                <label class="filter-label d-block mb-1">Full Name *</label>
                <input id="reg-name" type="text" class="filter-control w-100" placeholder="e.g. Suresh Patel" required />
              </div>
              <div>
                <label class="filter-label d-block mb-1">Email Address *</label>
                <input id="reg-email" type="email" class="filter-control w-100" placeholder="name@company.com" required />
              </div>
              <div>
                <label class="filter-label d-block mb-1">Password *</label>
                <input id="reg-password" type="password" class="filter-control w-100" placeholder="Create password" required />
              </div>
              <div>
                <label class="filter-label d-block mb-1">Company Join Code (Optional)</label>
                <input id="reg-code" type="text" class="filter-control w-100" placeholder="e.g. MFP-4821" />
              </div>
              <button type="submit" id="reg-submit" class="btn-enterprise btn-enterprise-primary w-100">Create Account</button>
            </form>
          `}
        </div>
      </div>
    `;

    document.getElementById('auth-tab-login').addEventListener('click', () => { mode = 'login'; renderAuthCard(); });
    document.getElementById('auth-tab-register').addEventListener('click', () => { mode = 'register'; renderAuthCard(); });

    const loginForm = document.getElementById('login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = document.getElementById('login-error');
        const btn = document.getElementById('login-submit');
        errEl.style.display = 'none';
        btn.disabled = true;
        btn.textContent = 'Signing in...';
        try {
          const auth = await apiFetch('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({
              email: document.getElementById('login-email').value,
              password: document.getElementById('login-password').value
            })
          });
          state.auth = auth;
          if (sidebar) sidebar.style.display = '';
          if (header) header.style.display = '';
          shell.querySelector('.main-wrapper').style.marginLeft = '';
          await bootAuthenticatedApp(true);
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = 'block';
          btn.disabled = false;
          btn.textContent = 'Sign In';
        }
      });
    }

    const regForm = document.getElementById('register-form');
    if (regForm) {
      regForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = document.getElementById('login-error');
        const btn = document.getElementById('reg-submit');
        errEl.style.display = 'none';
        btn.disabled = true;
        btn.textContent = 'Creating Account...';
        try {
          const auth = await apiFetch('/api/auth/register', {
            method: 'POST',
            body: JSON.stringify({
              loginType: document.getElementById('reg-type').value,
              name: document.getElementById('reg-name').value,
              email: document.getElementById('reg-email').value,
              password: document.getElementById('reg-password').value,
              companyCode: document.getElementById('reg-code').value.trim()
            })
          });
          state.auth = auth;
          if (sidebar) sidebar.style.display = '';
          if (header) header.style.display = '';
          shell.querySelector('.main-wrapper').style.marginLeft = '';
          await bootAuthenticatedApp(true);
        } catch (err) {
          errEl.textContent = err.message;
          errEl.style.display = 'block';
          btn.disabled = false;
          btn.textContent = 'Create Account';
        }
      });
    }
  }

  renderAuthCard();
}

async function navigateTo(pageId) {
  if (!PAGE_RENDERERS[pageId]) pageId = 'dashboard';

  // Enforce hidden-module protection in UI navigation as well
  const navItems = getFlatNavItems();
  const navItem = navItems.find((i) => i.id === pageId);
  if (navItem && !canViewModule(navItem.moduleKey)) {
    const firstAllowed = navItems.find((i) => canViewModule(i.moduleKey));
    if (firstAllowed) pageId = firstAllowed.id;
  }
  const activeNav = navItems.find((i) => i.id === pageId);
  if (activeNav?.parentId) {
    if (!state.openSidebarGroups) state.openSidebarGroups = {};
    state.openSidebarGroups[activeNav.parentId] = true;
  }

  state.currentPage = pageId;
  state.mobileMenuOpen = false;
  window.location.hash = pageId;

  renderChrome();
  disposeAllCharts();

  const content = document.getElementById('page-content');
  content.innerHTML = `
    <div class="loading-skeleton">
      <div class="spinner-border spinner-border-sm text-primary me-2" role="status"></div>
      <span>Loading view...</span>
    </div>
  `;

  try {
    await PAGE_RENDERERS[pageId](content, {
      onNavigate: (nextId) => navigateTo(nextId),
      onFilterApplied: () => renderChrome(),
      onMetaUpdated: () => renderChrome()
    });
  } catch (err) {
    content.innerHTML = `
      <div class="ent-card">
        <div class="text-danger fw-semibold mb-1">Failed to load view</div>
        <div class="text-secondary" style="font-size:13px;">${esc(err.message)}</div>
      </div>
    `;
  }
  refreshIcons(content);
}

let pulseTimer = null;

function openScopeSelectorModal() {
  const allCompanies = state.meta.companies || [];
  const allFirms = state.meta.firms || [];
  const fyList = state.meta.financialYears || ['2026-27', '2025-26', '2024-25'];
  if (allCompanies.length === 0) return;

  const mainCompanies = allCompanies.filter((c) => !c.parentCompanyId || c.companyType === 'MainCompany');

  const currComp = state.filters.companyIds.length === 1
    ? allCompanies.find((c) => c.id === state.filters.companyIds[0])
    : null;
  let step = 1;
  let chosenMain = currComp
    ? (currComp.parentCompanyId || currComp.id)
    : (mainCompanies.length === 1 ? mainCompanies[0].id : 'ALL');
  let chosenFy = state.filters.fy || fyList[0] || '2026-27';
  let chosenGroup = currComp && currComp.parentCompanyId ? currComp.id : 'ALL';
  let chosenFirm = state.filters.firmIds.length === 1 ? state.filters.firmIds[0] : 'ALL';

  const modal = openModal({
    title: 'Open Workspace — Step-by-Step Selection',
    size: 'modal-lg',
    bodyHtml: '<div id="scope-wiz-body"></div>',
    footerHtml: '<div id="scope-wiz-footer" class="w-100 d-flex justify-content-between align-items-center"></div>'
  });

  function getGroupsForMain(mainId) {
    if (mainId === 'ALL') return allCompanies.filter((c) => c.companyType === 'Group' || c.parentCompanyId);
    return allCompanies.filter((c) => c.parentCompanyId === mainId);
  }

  function getFirmsForScope(mainId, groupId) {
    if (groupId !== 'ALL') {
      return allFirms.filter((f) => f.company_id === groupId);
    }
    if (mainId !== 'ALL') {
      const childIds = new Set([mainId, ...getGroupsForMain(mainId).map((g) => g.id)]);
      return allFirms.filter((f) => childIds.has(f.company_id));
    }
    return allFirms;
  }

  function renderStep() {
    const body = document.getElementById('scope-wiz-body');
    const footer = document.getElementById('scope-wiz-footer');

    const rail = `
      <div class="stepper-rail">
        <span class="step-chip ${step === 1 ? 'active' : step > 1 ? 'completed' : ''}" data-s="1">1. Main Company</span>
        <span class="step-chip ${step === 2 ? 'active' : step > 2 ? 'completed' : ''}" data-s="2">2. Financial Year</span>
        <span class="step-chip ${step === 3 ? 'active' : step > 3 ? 'completed' : ''}" data-s="3">3. Group</span>
        <span class="step-chip ${step === 4 ? 'active' : ''}" data-s="4">4. Firm</span>
      </div>
    `;

    let html = '';
    if (step === 1) {
      html = `
        <div class="fw-semibold mb-2" style="font-size:14px;">Step 1: Select Main Company</div>
        <div class="d-flex flex-column gap-2">
          <label class="d-flex align-items-center justify-content-between p-2 border rounded" style="cursor:pointer;">
            <span class="d-flex align-items-center gap-2">
              <input type="radio" name="sw-main" value="ALL" ${chosenMain === 'ALL' ? 'checked' : ''} />
              <strong>All Main Companies (${mainCompanies.length})</strong>
            </span>
            <span class="ent-badge badge-neutral">Consolidated</span>
          </label>
          ${mainCompanies.map((c) => `
            <label class="d-flex align-items-center justify-content-between p-2 border rounded" style="cursor:pointer;">
              <span class="d-flex align-items-center gap-2">
                <input type="radio" name="sw-main" value="${esc(c.id)}" ${chosenMain === c.id ? 'checked' : ''} />
                <strong>${esc(c.name)}</strong>
                <span class="text-secondary" style="font-size:12px;">(${esc(c.code)})</span>
              </span>
              <span class="text-secondary" style="font-size:12px;">${esc(c.city || '')}</span>
            </label>
          `).join('')}
        </div>
      `;
    } else if (step === 2) {
      html = `
        <div class="fw-semibold mb-2" style="font-size:14px;">Step 2: Select Financial Year</div>
        <div class="d-flex flex-column gap-2">
          ${fyList.map((fy) => `
            <label class="d-flex align-items-center justify-content-between p-2 border rounded" style="cursor:pointer;">
              <span class="d-flex align-items-center gap-2">
                <input type="radio" name="sw-fy" value="${esc(fy)}" ${chosenFy === fy ? 'checked' : ''} />
                <strong>FY ${esc(fy)}</strong>
              </span>
              <span class="text-secondary" style="font-size:12px;">Apr – Mar</span>
            </label>
          `).join('')}
        </div>
      `;
    } else if (step === 3) {
      const groups = getGroupsForMain(chosenMain);
      html = `
        <div class="fw-semibold mb-2" style="font-size:14px;">Step 3: Select Group</div>
        <div class="d-flex flex-column gap-2">
          <label class="d-flex align-items-center justify-content-between p-2 border rounded" style="cursor:pointer;">
            <span class="d-flex align-items-center gap-2">
              <input type="radio" name="sw-grp" value="ALL" ${chosenGroup === 'ALL' ? 'checked' : ''} />
              <strong>All Groups (${groups.length})</strong>
            </span>
            <span class="ent-badge badge-neutral">All under selected Main Company</span>
          </label>
          ${groups.map((g) => `
            <label class="d-flex align-items-center justify-content-between p-2 border rounded" style="cursor:pointer;">
              <span class="d-flex align-items-center gap-2">
                <input type="radio" name="sw-grp" value="${esc(g.id)}" ${chosenGroup === g.id ? 'checked' : ''} />
                <strong>${esc(g.name)}</strong>
                <span class="text-secondary" style="font-size:12px;">(${esc(g.code)})</span>
              </span>
              <span class="ent-badge badge-accent">Group</span>
            </label>
          `).join('')}
          ${groups.length === 0 ? '<div class="text-secondary" style="font-size:12.5px;">No sub-groups created yet under this Main Company. Click Next to select Firm.</div>' : ''}
        </div>
      `;
    } else if (step === 4) {
      const firms = getFirmsForScope(chosenMain, chosenGroup);
      html = `
        <div class="fw-semibold mb-2" style="font-size:14px;">Step 4: Select Firm</div>
        <div class="d-flex flex-column gap-2" style="max-height:280px;overflow-y:auto;">
          <label class="d-flex align-items-center justify-content-between p-2 border rounded" style="cursor:pointer;">
            <span class="d-flex align-items-center gap-2">
              <input type="radio" name="sw-firm" value="ALL" ${chosenFirm === 'ALL' ? 'checked' : ''} />
              <strong>All Firms (${firms.length})</strong>
            </span>
            <span class="ent-badge badge-neutral">Combined</span>
          </label>
          ${firms.map((f) => `
            <label class="d-flex align-items-center justify-content-between p-2 border rounded" style="cursor:pointer;">
              <span class="d-flex align-items-center gap-2">
                <input type="radio" name="sw-firm" value="${esc(f.id)}" ${chosenFirm === f.id ? 'checked' : ''} />
                <div>
                  <strong>${esc(f.name)}</strong>
                  <div style="font-size:11.5px;color:#6B7280;">${esc(f.firm_type)} · GSTIN: ${esc(f.gstin || 'Not set')}</div>
                </div>
              </span>
              <span class="ent-badge badge-accent">${esc(f.code)}</span>
            </label>
          `).join('')}
        </div>
      `;
    }

    body.innerHTML = rail + html;
    footer.innerHTML = `
      <span style="font-size:12px;color:#6B7280;">Step ${step} of 4</span>
      <div class="d-flex gap-2">
        ${step > 1 ? '<button type="button" class="btn-enterprise" id="sw-prev">Back</button>' : '<button type="button" class="btn-enterprise" data-bs-dismiss="modal">Skip</button>'}
        ${step < 4
          ? '<button type="button" class="btn-enterprise btn-enterprise-primary" id="sw-next">Next</button>'
          : '<button type="button" class="btn-enterprise btn-enterprise-primary" id="sw-open">Open Dashboard</button>'}
      </div>
    `;

    body.querySelectorAll('input[name="sw-main"]').forEach((r) => {
      r.addEventListener('change', (e) => { chosenMain = e.target.value; chosenGroup = 'ALL'; chosenFirm = 'ALL'; });
    });
    body.querySelectorAll('input[name="sw-fy"]').forEach((r) => {
      r.addEventListener('change', (e) => { chosenFy = e.target.value; });
    });
    body.querySelectorAll('input[name="sw-grp"]').forEach((r) => {
      r.addEventListener('change', (e) => { chosenGroup = e.target.value; chosenFirm = 'ALL'; });
    });
    body.querySelectorAll('input[name="sw-firm"]').forEach((r) => {
      r.addEventListener('change', (e) => { chosenFirm = e.target.value; });
    });

    document.getElementById('sw-prev')?.addEventListener('click', () => { step--; renderStep(); });
    document.getElementById('sw-next')?.addEventListener('click', () => { step++; renderStep(); });
    document.getElementById('sw-open')?.addEventListener('click', () => {
      state.filters.fy = chosenFy;
      state.filters.companyIds = chosenGroup !== 'ALL' ? [chosenGroup] : (chosenMain !== 'ALL' ? [chosenMain] : []);
      state.filters.firmIds = chosenFirm !== 'ALL' ? [chosenFirm] : [];
      modal.close();
      navigateTo('dashboard');
    });
  }

  renderStep();
}

async function bootAuthenticatedApp(justLoggedIn = false) {
  await refreshMeta();

  // Backdrop click closes mobile drawer
  document.getElementById('sidebar-backdrop').addEventListener('click', () => {
    state.mobileMenuOpen = false;
    updateShellClasses();
  });

  // Ctrl+K shortcut for global search
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openGlobalSearch();
    }
  });

  window.addEventListener('hashchange', () => {
    const h = window.location.hash.replace('#', '');
    if (PAGE_RENDERERS[h] && h !== state.currentPage) {
      navigateTo(h);
    }
  });

  const initialHash = window.location.hash.replace('#', '');
  const defaultTarget = (state.meta.companies || []).length === 0 && canViewModule('companies')
    ? 'companies'
    : (PAGE_RENDERERS[initialHash] ? initialHash : 'dashboard');
  await navigateTo(defaultTarget);

  if (justLoggedIn && (state.meta.companies || []).length > 0) {
    openScopeSelectorModal();
  }

  if (pulseTimer) clearInterval(pulseTimer);
  let knownUpdatedAt = state.meta.lastDataUpdatedAt || 0;
  pulseTimer = setInterval(async () => {
    if (!state.auth.user) return;
    try {
      const pulse = await apiFetch('/api/sync/status');
      const updatedTs = pulse.lastSuccessfulSync ? new Date(pulse.lastSuccessfulSync).getTime() : 0;
      if (updatedTs && updatedTs > knownUpdatedAt) {
        knownUpdatedAt = updatedTs;
        await refreshMeta();
        showToast('Background sync completed — refreshing view');
        await navigateTo(state.currentPage);
      }
    } catch {}
  }, 15000);
}

async function init() {
  setUnauthorizedHandler(() => {
    state.auth = { user: null, permissions: [], allowedCompanyIds: [], isSuperAdmin: false };
    renderLoginGate();
  });

  try {
    const me = await apiFetch('/api/auth/me');
    state.auth = me;
    await bootAuthenticatedApp();
  } catch {
    renderLoginGate();
  }
}

init();
