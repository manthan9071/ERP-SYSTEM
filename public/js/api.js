export const NAV_SECTIONS = [
  {
    label: 'OVERVIEW',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' }
    ]
  },
  {
    label: 'ANALYTICS',
    items: [
      { id: 'purchase', label: 'Purchase Analysis', icon: 'shopping-bag' },
      { id: 'sales', label: 'Sales Analysis', icon: 'trending-up' },
      { id: 'outstanding', label: 'Party Outstanding', icon: 'receipt' },
      { id: 'production', label: 'Production Analysis', icon: 'factory' },
      { id: 'financials', label: 'Financial Reports', icon: 'landmark' },
      { id: 'payroll', label: 'Employee & Payroll', icon: 'users' },
      { id: 'comparison', label: 'Company Comparison', icon: 'git-compare' },
      { id: 'custom-reports', label: 'Custom Reports', icon: 'file-spreadsheet' }
    ]
  },
  {
    label: 'DATA MANAGEMENT',
    items: [
      { id: 'companies', label: 'Companies & Firms', icon: 'building-2' },
      { id: 'excel', label: 'Live Excel Connections', icon: 'file-spreadsheet' },
      { id: 'sheets', label: 'Google Sheets Connections', icon: 'sheet' },
      { id: 'mapping', label: 'Worksheet Mapping', icon: 'columns-3' },
      { id: 'sync-history', label: 'Sync History', icon: 'history' }
    ]
  },
  {
    label: 'ADMINISTRATION',
    items: [
      { id: 'users', label: 'Users & Permissions', icon: 'shield-check' },
      { id: 'audit-logs', label: 'Audit Logs', icon: 'scroll-text' },
      { id: 'settings', label: 'Settings', icon: 'settings' }
    ]
  }
];

export const state = {
  currentPage: 'dashboard',
  sidebarCollapsed: false,
  mobileMenuOpen: false,
  auth: {
    user: null,
    permissions: [],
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

export async function refreshMeta() {
  state.meta = await apiFetch('/api/meta');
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
