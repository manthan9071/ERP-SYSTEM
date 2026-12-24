const MODULES = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'purchase', label: 'Purchase Analysis' },
  { key: 'sales', label: 'Sales Analysis' },
  { key: 'vouchers', label: 'Vouchers & Expenses' },
  { key: 'ledger', label: 'Party Ledger & Statements' },
  { key: 'outstanding', label: 'Party Outstanding' },
  { key: 'gst', label: 'GST & Returns (GSTR-1/3B)' },
  { key: 'inventory', label: 'Inventory & Stock' },
  { key: 'production', label: 'Production Analysis' },
  { key: 'financials', label: 'Financial Reports' },
  { key: 'payroll', label: 'Employee & Payroll' },
  { key: 'comparison', label: 'Company Comparison' },
  { key: 'custom_reports', label: 'Custom Reports' },
  { key: 'companies', label: 'Companies & Firms' },
  { key: 'excel', label: 'Live Excel Connections' },
  { key: 'sheets', label: 'Google Sheets Connections' },
  { key: 'mapping', label: 'Worksheet Mapping' },
  { key: 'sync_history', label: 'Sync History' },
  { key: 'users', label: 'Users & Permissions' },
  { key: 'audit_logs', label: 'Audit Logs' },
  { key: 'settings', label: 'Settings' }
];

const LOGIN_TYPES = {
  MAIN_ADMIN: 'MainAdmin',
  OWNER: 'Owner',
  MANAGER: 'Manager',
  ACCOUNTANT: 'Accountant'
};

function buildModuleMap(defaultLevel = 'viewer', overrides = {}) {
  const map = {};
  for (const m of MODULES) {
    map[m.key] = overrides[m.key] || defaultLevel;
  }
  return map;
}

function getDefaultModulePermissions(loginType) {
  if (loginType === LOGIN_TYPES.MAIN_ADMIN) {
    return buildModuleMap('editor');
  }
  if (loginType === LOGIN_TYPES.OWNER) {
    return buildModuleMap('editor', {
      settings: 'viewer'
    });
  }
  if (loginType === LOGIN_TYPES.MANAGER) {
    return buildModuleMap('viewer', {
      purchase: 'editor',
      sales: 'editor',
      production: 'editor',
      custom_reports: 'editor',
      financials: 'hide',
      payroll: 'hide',
      users: 'hide',
      audit_logs: 'hide',
      settings: 'hide'
    });
  }
  if (loginType === LOGIN_TYPES.ACCOUNTANT) {
    return buildModuleMap('viewer', {
      purchase: 'editor',
      sales: 'editor',
      vouchers: 'editor',
      ledger: 'editor',
      outstanding: 'editor',
      gst: 'editor',
      inventory: 'viewer',
      financials: 'editor',
      payroll: 'editor',
      custom_reports: 'editor',
      excel: 'editor',
      sheets: 'editor',
      mapping: 'editor',
      production: 'viewer',
      users: 'hide',
      audit_logs: 'hide',
      settings: 'hide'
    });
  }
  return buildModuleMap('viewer');
}

function generateCompanyAccessCode(companyCode = 'CMP') {
  const prefix = String(companyCode || 'CMP').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'CMP';
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${rand}`;
}

module.exports = {
  MODULES,
  LOGIN_TYPES,
  buildModuleMap,
  getDefaultModulePermissions,
  generateCompanyAccessCode
};
