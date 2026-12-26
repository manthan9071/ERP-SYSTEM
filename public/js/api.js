export const NAV_SECTIONS = [
  {
    label: 'OVERVIEW',
    items: [
      { id: 'dashboard', moduleKey: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' }
    ]
  },
  {
    label: 'ANALYTICS',
    items: [
      {
        id: 'master-group',
        label: 'Master',
        icon: 'layers',
        children: [
          { id: 'party-master', moduleKey: 'ledger', label: 'Party Master', icon: 'user-check' },
          { id: 'machine-master', moduleKey: 'production', label: 'Machine Master', icon: 'cpu' }
        ]
      },
      { id: 'purchase', moduleKey: 'purchase', label: 'Purchase Analysis', icon: 'shopping-bag' },
      { id: 'sales', moduleKey: 'sales', label: 'Sales Analysis', icon: 'trending-up' },
      { id: 'vouchers', moduleKey: 'vouchers', label: 'Vouchers & Expenses', icon: 'wallet' },
      { id: 'ledger', moduleKey: 'ledger', label: 'Ledger Statements', icon: 'book-open' },
      { id: 'outstanding', moduleKey: 'outstanding', label: 'Party Outstanding', icon: 'receipt' },
      { id: 'gst', moduleKey: 'gst', label: 'GST & Returns (GSTR-1/3B)', icon: 'file-check-2' },
      { id: 'inventory', moduleKey: 'inventory', label: 'Inventory & Stock', icon: 'boxes' },
      { id: 'production', moduleKey: 'production', label: 'Production Analysis', icon: 'factory' },
      { id: 'financials', moduleKey: 'financials', label: 'Financial Reports', icon: 'landmark' },
      { id: 'payroll', moduleKey: 'payroll', label: 'Employee & Payroll', icon: 'users' },
      { id: 'comparison', moduleKey: 'comparison', label: 'Company Comparison', icon: 'git-compare' },
      { id: 'custom-reports', moduleKey: 'custom_reports', label: 'Custom Reports', icon: 'file-spreadsheet' }
    ]
  },
  {
    label: 'DATA MANAGEMENT',
    items: [
      { id: 'companies', moduleKey: 'companies', label: 'Companies & Firms', icon: 'building-2' },
      { id: 'excel', moduleKey: 'excel', label: 'Live Excel Connections', icon: 'file-spreadsheet' },
      { id: 'sheets', moduleKey: 'sheets', label: 'Google Sheets Connections', icon: 'sheet' },
      { id: 'mapping', moduleKey: 'mapping', label: 'Worksheet Mapping', icon: 'columns-3' },
      { id: 'sync-history', moduleKey: 'sync_history', label: 'Sync History', icon: 'history' }
    ]
  },
  {
    label: 'ADMINISTRATION',
    items: [
      { id: 'users', moduleKey: 'users', label: 'Users & Permissions', icon: 'shield-check' },
      { id: 'audit-logs', moduleKey: 'audit_logs', label: 'Audit Logs', icon: 'scroll-text' },
      { id: 'settings', moduleKey: 'settings', label: 'Settings', icon: 'settings' }
    ]
  }
];

export function getFlatNavItems() {
  const flat = [];
  for (const sec of NAV_SECTIONS) {
    for (const item of sec.items) {
      if (Array.isArray(item.children) && item.children.length > 0) {
        for (const child of item.children) {
          flat.push({ ...child, sectionLabel: `${sec.label} · ${item.label}`, parentId: item.id, parentLabel: item.label });
        }
      } else {
        flat.push({ ...item, sectionLabel: sec.label });
      }
    }
  }
  return flat;
}

export const state = {
  currentPage: 'dashboard',
  selectedLedgerParty: '',
  openSidebarGroups: { 'master-group': true },
  sidebarCollapsed: false,
  mobileMenuOpen: false,
  auth: {
    user: null,
    loginType: 'MainAdmin',
    isMainAdmin: false,
    permissions: [],
    effectiveModules: {},
    companyAccess: [],
    allowedCompanyIds: [],
    isSuperAdmin: false
  },
  meta: {
    companies: [],
    firms: [],
    financialYears: ['2026-27', '2025-26', '2024-25'],
    settings: {},
    dbStatus: {},
    notifications: [],
    destinationFields: {}
  },
  filters: {
    companyIds: [], // empty = All Companies
    firmIds: [],    // empty = All Firms
    fy: '2026-27',
    startDate: '',
    endDate: ''
  }
};

export function getQueryString(extra = {}) {
  const params = new URLSearchParams();
  if (state.filters.companyIds.length > 0) {
    params.set('companyIds', state.filters.companyIds.join(','));
  }
  if (state.filters.firmIds.length > 0) {
    params.set('firmIds', state.filters.firmIds.join(','));
  }
  if (state.filters.fy) {
    params.set('fy', state.filters.fy);
  }
  if (state.filters.startDate) {
    params.set('startDate', state.filters.startDate);
  }
  if (state.filters.endDate) {
    params.set('endDate', state.filters.endDate);
  }
  for (const [k, v] of Object.entries(extra)) {
    if (v !== undefined && v !== null && v !== '') params.set(k, v);
  }
  return params.toString();
}

let onUnauthorizedHandler = null;
export function setUnauthorizedHandler(fn) {
  onUnauthorizedHandler = fn;
}

export async function apiFetch(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  if (res.status === 401 && !path.startsWith('/api/auth/login')) {
    if (onUnauthorizedHandler) onUnauthorizedHandler();
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err.error) msg = err.error;
    } catch {}
    throw new Error(msg);
  }
  return res.json();
}

export function getModuleLevel(moduleKey, companyId = null) {
  if (state.auth?.isMainAdmin || state.auth?.isSuperAdmin) return 'editor';
  if (companyId) {
    const acc = (state.auth?.companyAccess || []).find((a) => a.companyId === companyId);
    return acc?.modulePermissions?.[moduleKey] || 'hide';
  }
  return state.auth?.effectiveModules?.[moduleKey] || 'hide';
}

export function canViewModule(moduleKey, companyId = null) {
  return getModuleLevel(moduleKey, companyId) !== 'hide';
}

export function canEditModule(moduleKey, companyId = null) {
  return getModuleLevel(moduleKey, companyId) === 'editor';
}

export function expandSelectedCompanyIds(selectedIds = []) {
  if (!selectedIds || selectedIds.length === 0) return [];
  const all = state.meta.companies || [];
  const byParent = {};
  for (const c of all) {
    if (c.parentCompanyId) {
      if (!byParent[c.parentCompanyId]) byParent[c.parentCompanyId] = [];
      byParent[c.parentCompanyId].push(c.id);
    }
  }
  const result = new Set();
  const queue = [...selectedIds];
  while (queue.length > 0) {
    const id = queue.shift();
    if (result.has(id)) continue;
    result.add(id);
    for (const childId of (byParent[id] || [])) queue.push(childId);
  }
  return [...result];
}

export function getScopedCompanies() {
  const all = state.meta.companies || [];
  if (state.filters.companyIds.length > 0) {
    const expanded = new Set(expandSelectedCompanyIds(state.filters.companyIds));
    return all.filter((c) => expanded.has(c.id));
  }
  if (state.filters.firmIds.length > 0) {
    const firmCompIds = new Set(
      (state.meta.firms || [])
        .filter((f) => state.filters.firmIds.includes(f.id))
        .map((f) => f.company_id)
    );
    return all.filter((c) => firmCompIds.has(c.id));
  }
  return all;
}

export function getScopedFirms() {
  const all = state.meta.firms || [];
  if (state.filters.firmIds.length > 0) {
    return all.filter((f) => state.filters.firmIds.includes(f.id));
  }
  if (state.filters.companyIds.length > 0) {
    const expanded = new Set(expandSelectedCompanyIds(state.filters.companyIds));
    return all.filter((f) => expanded.has(f.company_id));
  }
  return all;
}

export function getScopeLabel() {
  const comps = getScopedCompanies();
  const firms = getScopedFirms();
  if (state.filters.firmIds.length === 1 && firms[0]) {
    const grp = (state.meta.companies || []).find((c) => c.id === firms[0].company_id);
    return grp ? `${grp.name} · ${firms[0].name}` : firms[0].name;
  }
  if (state.filters.companyIds.length === 1 && comps[0]) {
    return comps[0].name;
  }
  return `${comps.length} Companies Active`;
}

export async function refreshMeta() {
  state.meta = await apiFetch('/api/meta');
  if (state.meta.effectiveModules) state.auth.effectiveModules = state.meta.effectiveModules;
  if (state.meta.companyAccess) state.auth.companyAccess = state.meta.companyAccess;
  if (state.meta.loginType) state.auth.loginType = state.meta.loginType;
  if (typeof state.meta.isMainAdmin === 'boolean') state.auth.isMainAdmin = state.meta.isMainAdmin;
  return state.meta;
}

export function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const color = type === 'danger' ? '#DC2626' : type === 'warning' ? '#D97706' : '#16A34A';
  const el = document.createElement('div');
  el.className = 'toast align-items-center show bg-white border';
  el.style.borderRadius = '8px';
  el.style.borderColor = '#E5E7EB';
  el.setAttribute('role', 'alert');
  el.innerHTML = `
    <div class="d-flex align-items-center px-3 py-2 gap-2">
      <span style="width:8px;height:8px;border-radius:50%;background:${color};flex-shrink:0;"></span>
      <div class="toast-body p-0 flex-grow-1" style="font-size:13px;color:#111827;">${message}</div>
      <button type="button" class="btn-close btn-close-sm ms-2" aria-label="Close"></button>
    </div>
  `;
  el.querySelector('.btn-close').addEventListener('click', () => el.remove());
  container.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}
