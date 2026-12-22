import { NAV_SECTIONS, state, refreshMeta, apiFetch, showToast, setUnauthorizedHandler } from './api.js';
import { esc, refreshIcons } from './formatters.js';
import { renderSidebar } from './components/sidebar.js';
import { renderHeader } from './components/header.js';
import { disposeAllCharts } from './components/chartWrapper.js';

import { renderOverviewPage } from './pages/overview.js';
import { renderPurchasePage } from './pages/purchase.js';
import { renderSalesPage } from './pages/sales.js';
import { renderOutstandingPage } from './pages/outstanding.js';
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
  purchase: renderPurchasePage,
  sales: renderSalesPage,
  outstanding: renderOutstandingPage,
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
    ...NAV_SECTIONS.flatMap((s) => s.items.map((i) => ({ type: 'Page', label: i.label, sub: s.label, target: i.id }))),
    ...(state.meta.companies || []).map((c) => ({ type: 'Company', label: c.name, sub: `${c.code} · ${c.city}`, companyId: c.id }))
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
    onLogout: async () => {
      try { await apiFetch('/api/auth/logout', { method: 'POST' }); } catch {}
      state.auth = { user: null, permissions: [], allowedCompanyIds: [], isSuperAdmin: false };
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

  content.innerHTML = `
    <div style="min-height:85vh;display:flex;align-items:center;justify-content:center;">
      <div class="ent-card" style="width:100%;max-width:400px;padding:28px;">
        <div class="d-flex align-items-center gap-2 mb-3">
          <div class="brand-logo" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect><path d="M14 17.5h7"></path><path d="M17.5 14v7"></path></svg>
          </div>
          <span class="brand-name" style="font-size:16px;">Business Analytics</span>
        </div>
        <h1 class="page-title" style="font-size:20px;">Sign in to your workspace</h1>
        <p class="page-subtitle mb-3">Multi-company textile intelligence &amp; data sync.</p>
        <div id="login-error" class="text-danger mb-2" style="font-size:12.5px;display:none;"></div>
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
          Default Admin: <code>admin@marutifab.in</code> / <code>Admin@123</code>
        </div>
      </div>
    </div>
  `;

  document.getElementById('login-form').addEventListener('submit', async (e) => {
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
      await bootAuthenticatedApp();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.style.display = 'block';
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  });
}

async function navigateTo(pageId) {
  if (!PAGE_RENDERERS[pageId]) pageId = 'dashboard';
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

async function bootAuthenticatedApp() {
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

  const initialHash = window.location.hash.replace('#', '');
  await navigateTo(PAGE_RENDERERS[initialHash] ? initialHash : 'dashboard');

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
