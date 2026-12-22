const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const router = express.Router();
const { getStore, saveLocalStore, getDbStatus, resetStore } = require('../config/db');
const analytics = require('../services/analyticsService');
const sheetsService = require('../services/sheetsService');
const excelService = require('../services/excelService');
const { exportRowsToExcel } = require('../services/exportService');

function addAudit(action, resource, companyName, details) {
  const store = getStore();
  store.audit_logs.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    user_email: 'rohan@marutifab.in',
    action,
    resource,
    company_name: companyName || 'All Companies',
    details,
    ip_address: '127.0.0.1'
  });
}

// Meta & Global Context
router.get('/meta', (req, res) => {
  const store = getStore();
  const failedSheets = [...(store.sheet_connections || []), ...(store.excel_connections || [])].filter((s) => s.status === 'Failed');
  const overdueBills = store.transactions.filter((t) => t.status === 'Overdue');
  const notifications = [
    ...failedSheets.map((s) => ({
      id: `notif-${s.id}`,
      severity: 'danger',
      title: `Sync failed: ${s.spreadsheet_name || s.file_name}`,
      subtitle: s.last_error || 'Check column date formatting and retry sync.',
      time: s.last_sync_at,
      target: 'sync-history'
    })),
    ...(overdueBills.length > 0 ? [{
      id: 'notif-overdue',
      severity: 'warning',
      title: `${overdueBills.length} overdue bills require follow-up`,
      subtitle: 'Review aging buckets in Party Outstanding.',
      time: new Date().toISOString(),
      target: 'outstanding'
    }] : [])
  ];

  const txFys = store.transactions.map((t) => t.financial_year).filter(Boolean);
  const prodFys = store.production_logs.map((p) => p.financial_year).filter(Boolean);
  const fySet = new Set(['2026-27', '2025-26', '2024-25', ...txFys, ...prodFys]);
  const financialYears = [...fySet].sort().reverse();

  res.json({
    companies: store.companies,
    firms: store.firms,
    financialYears,
    settings: store.settings,
    dataMode: store.data_mode || (store.excel_connections?.length ? 'live' : 'demo'),
    lastDataUpdatedAt: excelService.getLastDataUpdatedAt(),
    dbStatus: getDbStatus(),
    notifications,
    destinationFields: sheetsService.DESTINATION_FIELDS
  });
});

router.get('/system/live-pulse', (req, res) => {
  const store = getStore();
  res.json({
    lastDataUpdatedAt: excelService.getLastDataUpdatedAt(),
    dataMode: store.data_mode || 'demo',
    excelCount: (store.excel_connections || []).length,
    txCount: store.transactions.length
  });
});

// Analytics Endpoints
router.get('/analytics/overview', (req, res) => {
  res.json(analytics.getOverviewData(req.query));
});

router.get('/analytics/purchase', (req, res) => {
  res.json(analytics.getPurchaseOrSalesData(req.query, 'Purchase'));
});

router.get('/analytics/sales', (req, res) => {
  res.json(analytics.getPurchaseOrSalesData(req.query, 'Sales'));
});

router.get('/analytics/outstanding', (req, res) => {
  res.json(analytics.getOutstandingData(req.query));
});

router.get('/analytics/production', (req, res) => {
  res.json(analytics.getProductionData(req.query));
});

router.get('/analytics/financials', (req, res) => {
  res.json(analytics.getFinancialReportsData(req.query));
});

router.get('/analytics/payroll', (req, res) => {
  res.json(analytics.getPayrollData(req.query));
});

router.get('/analytics/comparison', (req, res) => {
  res.json(analytics.getComparisonData(req.query));
});

// Transactions Excel Export
router.get('/transactions/export', async (req, res) => {
  const data = analytics.getOverviewData(req.query);
  let rows = data.recentTransactions;
  if (req.query.type && req.query.type !== 'ALL') {
    rows = rows.filter((r) => r.transaction_type === req.query.type);
  }
  if (req.query.search) {
    const q = String(req.query.search).toLowerCase();
    rows = rows.filter((r) =>
      r.bill_number.toLowerCase().includes(q) ||
      r.party_name.toLowerCase().includes(q) ||
      r.company_name.toLowerCase().includes(q)
    );
  }

  const columns = [
    { header: 'Bill Number', key: 'bill_number', width: 22 },
    { header: 'Date', key: 'transaction_date', width: 14 },
    { header: 'Company', key: 'company_name', width: 28 },
    { header: 'Party Name', key: 'party_name', width: 28 },
    { header: 'Type', key: 'transaction_type', width: 12 },
    { header: 'Quality', key: 'quality_name', width: 24 },
    { header: 'Amount (INR)', key: 'total_amount', width: 16 },
    { header: 'Paid (INR)', key: 'paid_amount', width: 16 },
    { header: 'Pending (INR)', key: 'pending_amount', width: 16 },
    { header: 'Status', key: 'status', width: 12 }
  ];

  await exportRowsToExcel(res, `transactions_${req.query.fy || 'export'}.xlsx`, 'Transactions', columns, rows);
});

// Custom Reports
router.get('/reports/saved', (req, res) => {
  res.json(getStore().custom_reports);
});

router.post('/reports/run', (req, res) => {
  const result = analytics.runCustomReport(req.body || {}, req.query);
  res.json(result);
});

router.post('/reports/saved', (req, res) => {
  const store = getStore();
  const { name, dataset, config } = req.body;
  if (!name) return res.status(400).json({ error: 'Report name is required' });
  const report = {
    id: crypto.randomUUID(),
    name,
    dataset: dataset || 'transactions',
    config: config || {},
    created_by: 'Rohan Patel',
    created_at: new Date().toISOString()
  };
  store.custom_reports.unshift(report);
  addAudit('CREATED_REPORT', name, 'All Companies', `Dataset: ${report.dataset}`);
  saveLocalStore();
  res.status(201).json(report);
});

router.delete('/reports/saved/:id', (req, res) => {
  const store = getStore();
  store.custom_reports = store.custom_reports.filter((r) => r.id !== req.params.id);
  saveLocalStore();
  res.json({ ok: true });
});

router.post('/reports/export', async (req, res) => {
  const result = analytics.runCustomReport(req.body || {}, req.query);
  const cols = result.columns.map((c) => ({ header: c.replace(/_/g, ' ').toUpperCase(), key: c, width: 20 }));
  await exportRowsToExcel(res, `custom_report_${Date.now()}.xlsx`, 'Custom Report', cols, result.rows);
});

// Companies & Firms
router.get('/companies', (req, res) => {
  const store = getStore();
  res.json({ companies: store.companies, firms: store.firms });
});

router.post('/companies', (req, res) => {
  const store = getStore();
  const { code, name, gstin, pan, city, state } = req.body;
  if (!code || !name) return res.status(400).json({ error: 'Code and name are required' });
  const comp = {
    id: `comp-${code.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now().toString().slice(-4)}`,
    code: code.toUpperCase(),
    name,
    gstin: gstin || '',
    pan: pan || '',
    city: city || '',
    state: state || '',
    base_currency: 'INR',
    status: 'Active',
    created_at: new Date().toISOString()
  };
  store.companies.push(comp);
  addAudit('CREATED_COMPANY', comp.name, comp.name, `Added company code ${comp.code}`);
  saveLocalStore();
  res.status(201).json(comp);
});

router.post('/firms', (req, res) => {
  const store = getStore();
  const { company_id, code, name, firm_type, gstin, location } = req.body;
  if (!company_id || !name) return res.status(400).json({ error: 'Company and firm name required' });
  const firm = {
    id: `firm-${Date.now().toString().slice(-6)}`,
    company_id,
    code: (code || name.slice(0, 6)).toUpperCase(),
    name,
    firm_type: firm_type || 'Weaving',
    gstin: gstin || '',
    location: location || '',
    status: 'Active'
  };
  store.firms.push(firm);
  const comp = store.companies.find((c) => c.id === company_id);
  addAudit('CREATED_FIRM', firm.name, comp?.name || '', `Type: ${firm.firm_type}`);
  saveLocalStore();
  res.status(201).json(firm);
});

// Google Sheets Connections & Mapping
router.get('/sheets', (req, res) => {
  const store = getStore();
  const companiesMap = Object.fromEntries(store.companies.map((c) => [c.id, c]));
  const enriched = store.sheet_connections.map((s) => ({
    ...s,
    company_name: companiesMap[s.company_id]?.name || 'Unknown',
    company_code: companiesMap[s.company_id]?.code || ''
  }));
  res.json(enriched);
});

router.post('/sheets/inspect', async (req, res) => {
  const { url, category } = req.body;
  const inspection = await sheetsService.inspectSheetUrl(url, category || 'Sales');
  res.json(inspection);
});

router.post('/sheets', (req, res) => {
  const store = getStore();
  const payload = req.body;
  if (!payload.company_id || !payload.spreadsheet_url) {
    return res.status(400).json({ error: 'Company and Spreadsheet URL are required' });
  }
  const now = new Date();
  const schedule = payload.sync_schedule || 'Hourly';
  const nextMs = schedule === '15m' ? 15 * 60000 : schedule === 'Daily' ? 86400000 : 3600000;
  const conn = {
    id: `sheet-${Date.now()}`,
    company_id: payload.company_id,
    firm_id: payload.firm_id || null,
    google_account: payload.google_account || store.settings.google_connected_email || 'finance@marutifab.in',
    spreadsheet_id: payload.spreadsheet_id || sheetsService.extractSpreadsheetId(payload.spreadsheet_url),
    spreadsheet_name: payload.spreadsheet_name || 'Connected_Google_Sheet',
    spreadsheet_url: payload.spreadsheet_url,
    data_category: payload.data_category || 'Sales',
    worksheets: payload.worksheets || ['Sheet1'],
    selected_worksheet: payload.selected_worksheet || 'Sheet1',
    column_mapping: payload.column_mapping || {},
    sync_schedule: schedule,
    auto_sync: payload.auto_sync !== false,
    status: 'Connected',
    last_sync_at: now.toISOString(),
    next_sync_at: payload.auto_sync !== false ? new Date(now.getTime() + nextMs).toISOString() : null,
    total_records: payload.preview_count || 12
  };
  store.sheet_connections.unshift(conn);

  const comp = store.companies.find((c) => c.id === conn.company_id);
  store.sync_history.unshift({
    id: crypto.randomUUID(),
    connection_id: conn.id,
    company_id: conn.company_id,
    spreadsheet_name: conn.spreadsheet_name,
    worksheet_name: conn.selected_worksheet,
    started_at: new Date(now.getTime() - 1800).toISOString(),
    completed_at: now.toISOString(),
    duration_ms: 1800,
    records_imported: conn.total_records,
    records_updated: 0,
    failed_rows: 0,
    triggered_by: 'Initial Connection',
    status: 'Success',
    error_message: null
  });
  addAudit('CONNECTED_GOOGLE_SHEET', conn.spreadsheet_name, comp?.name || '', `Category: ${conn.data_category}, Schedule: ${conn.sync_schedule}`);
  saveLocalStore();
  res.status(201).json(conn);
});

router.put('/sheets/:id/mapping', (req, res) => {
  const store = getStore();
  const conn = store.sheet_connections.find((c) => c.id === req.params.id);
  if (!conn) return res.status(404).json({ error: 'Connection not found' });
  if (req.body.selected_worksheet) conn.selected_worksheet = req.body.selected_worksheet;
  if (req.body.column_mapping) conn.column_mapping = req.body.column_mapping;
  if (req.body.sync_schedule) conn.sync_schedule = req.body.sync_schedule;
  if (typeof req.body.auto_sync === 'boolean') conn.auto_sync = req.body.auto_sync;
  const comp = store.companies.find((c) => c.id === conn.company_id);
  addAudit('UPDATED_MAPPING', conn.spreadsheet_name, comp?.name || '', `Updated mapping on ${conn.selected_worksheet}`);
  saveLocalStore();
  res.json(conn);
});

router.post('/sheets/:id/sync', async (req, res) => {
  const result = await sheetsService.triggerSync(req.params.id, 'Manual (User)');
  if (!result) return res.status(404).json({ error: 'Connection not found' });
  res.json(result);
});

router.patch('/sheets/:id/toggle', (req, res) => {
  const store = getStore();
  const conn = store.sheet_connections.find((c) => c.id === req.params.id);
  if (!conn) return res.status(404).json({ error: 'Connection not found' });
  conn.auto_sync = !conn.auto_sync;
  conn.status = conn.auto_sync ? 'Connected' : 'Paused';
  saveLocalStore();
  res.json(conn);
});

router.delete('/sheets/:id', (req, res) => {
  const store = getStore();
  const conn = store.sheet_connections.find((c) => c.id === req.params.id);
  store.sheet_connections = store.sheet_connections.filter((c) => c.id !== req.params.id);
  if (conn) addAudit('REMOVED_SHEET_CONNECTION', conn.spreadsheet_name, '', 'Deleted connection');
  saveLocalStore();
  res.json({ ok: true });
});

// Live Excel Connections & File Watcher
router.get('/excel/browse', (req, res) => {
  try {
    const defaultRoot = path.resolve(process.cwd(), '..');
    const targetPath = req.query.path || (fs.existsSync(defaultRoot) ? defaultRoot : process.cwd());
    res.json(excelService.listDirectoryEntries(targetPath));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/excel', (req, res) => {
  const store = getStore();
  const companiesMap = Object.fromEntries(store.companies.map((c) => [c.id, c]));
  const firmsMap = Object.fromEntries(store.firms.map((f) => [f.id, f]));
  const list = (store.excel_connections || []).map((e) => ({
    ...e,
    company_name: companiesMap[e.company_id]?.name || 'Unknown',
    company_code: companiesMap[e.company_id]?.code || '',
    firm_name: firmsMap[e.firm_id]?.name || ''
  }));
  res.json(list);
});

router.post('/excel/inspect', async (req, res) => {
  try {
    const { filePath, worksheetName, category } = req.body;
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(400).json({ error: 'Excel file not found at that path.' });
    }
    const info = await excelService.inspectExcelSource({ filePath, worksheetName });
    const destFields = sheetsService.DESTINATION_FIELDS[category || 'Sales'] || sheetsService.DESTINATION_FIELDS.Sales;
    const suggestedMapping = excelService.autoSuggestMapping(info.columns, destFields);
    res.json({ ...info, destinationFields: destFields, suggestedMapping });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/excel/upload-inspect', express.raw({ type: 'application/octet-stream', limit: '30mb' }), async (req, res) => {
  try {
    const rawName = String(req.query.filename || 'upload.xlsx').replace(/[^a-zA-Z0-9._\- ]/g, '_');
    const category = String(req.query.category || 'Sales');
    const worksheetName = req.query.worksheetName ? String(req.query.worksheetName) : null;
    if (!req.body || !req.body.length) {
      return res.status(400).json({ error: 'Empty file uploaded.' });
    }

    const uploadsDir = path.join(process.cwd(), 'data', 'uploads');
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
    const savedPath = path.join(uploadsDir, `${Date.now()}_${rawName}`);
    fs.writeFileSync(savedPath, req.body);

    const info = await excelService.inspectExcelSource({ filePath: savedPath, worksheetName });
    const destFields = sheetsService.DESTINATION_FIELDS[category] || sheetsService.DESTINATION_FIELDS.Sales;
    const suggestedMapping = excelService.autoSuggestMapping(info.columns, destFields);
    res.json({ ...info, filePath: savedPath, destinationFields: destFields, suggestedMapping });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/excel', async (req, res) => {
  try {
    const store = getStore();
    if (!store.excel_connections) store.excel_connections = [];
    const {
      company_id,
      firm_id,
      file_path,
      file_name,
      data_category,
      worksheets,
      selected_worksheet,
      column_mapping,
      auto_watch,
      clear_demo_data
    } = req.body;

    if (!company_id || !file_path) {
      return res.status(400).json({ error: 'Company and Excel file path are required.' });
    }
    if (!fs.existsSync(file_path)) {
      return res.status(400).json({ error: `File not found: ${file_path}` });
    }

    if (clear_demo_data) {
      store.transactions = store.transactions.filter((t) => Boolean(t.source_connection_id));
      store.production_logs = store.production_logs.filter((p) => Boolean(p.source_connection_id));
      store.payroll_records = store.payroll_records.filter((p) => Boolean(p.source_connection_id));
      store.financial_entries = store.financial_entries.filter((f) => Boolean(f.source_connection_id));
      store.data_mode = 'live';
    } else if (store.data_mode !== 'live') {
      store.data_mode = 'live';
    }

    const connId = `excel-${Date.now()}`;
    const conn = {
      id: connId,
      company_id,
      firm_id: firm_id || null,
      file_path,
      file_name: file_name || path.basename(file_path),
      data_category: data_category || 'Sales',
      worksheets: worksheets || ['Sheet1'],
      selected_worksheet: selected_worksheet || 'Sheet1',
      column_mapping: column_mapping || {},
      auto_watch: auto_watch !== false,
      status: 'Connected',
      last_sync_at: null,
      last_mtime_ms: 0,
      total_records: 0,
      created_at: new Date().toISOString()
    };

    store.excel_connections.unshift(conn);
    saveLocalStore();

    const syncRes = await excelService.syncExcelConnection(conn.id, 'Initial Live Connect');
    if (conn.auto_watch) {
      excelService.startWatcherForConnection(conn);
    }

    const comp = store.companies.find((c) => c.id === company_id);
    addAudit('CONNECTED_LIVE_EXCEL', conn.file_name, comp?.name || '', `Imported ${syncRes.imported || 0} rows (${conn.data_category})`);
    saveLocalStore();

    res.status(201).json(syncRes);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/excel/:id/sync', async (req, res) => {
  try {
    const result = await excelService.syncExcelConnection(req.params.id, 'Manual Sync');
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/excel/:id/toggle', (req, res) => {
  const store = getStore();
  const conn = (store.excel_connections || []).find((c) => c.id === req.params.id);
  if (!conn) return res.status(404).json({ error: 'Connection not found' });
  conn.auto_watch = !conn.auto_watch;
  if (conn.auto_watch) excelService.startWatcherForConnection(conn);
  else excelService.stopWatcherForConnection(conn.id);
  saveLocalStore();
  res.json(conn);
});

router.delete('/excel/:id', (req, res) => {
  const store = getStore();
  const id = req.params.id;
  excelService.stopWatcherForConnection(id);
  const conn = (store.excel_connections || []).find((c) => c.id === id);
  store.excel_connections = (store.excel_connections || []).filter((c) => c.id !== id);
  if (req.query.removeData === 'true') {
    store.transactions = store.transactions.filter((t) => t.source_connection_id !== id);
    store.production_logs = store.production_logs.filter((p) => p.source_connection_id !== id);
    store.payroll_records = store.payroll_records.filter((p) => p.source_connection_id !== id);
    excelService.markDataUpdated();
  }
  if (conn) addAudit('REMOVED_EXCEL_CONNECTION', conn.file_name, '', 'Disconnected live Excel source');
  saveLocalStore();
  res.json({ ok: true });
});

// Sync History
router.get('/sync-history', (req, res) => {
  const store = getStore();
  const companiesMap = Object.fromEntries(store.companies.map((c) => [c.id, c]));
  const items = store.sync_history.map((h) => ({
    ...h,
    company_name: companiesMap[h.company_id]?.name || 'All Companies'
  }));
  res.json(items);
});

// Users & Permissions
router.get('/users', (req, res) => {
  res.json(getStore().app_users);
});

router.post('/users', (req, res) => {
  const store = getStore();
  const { name, email, role, company_scope, permissions } = req.body;
  if (!name || !email) return res.status(400).json({ error: 'Name and email are required' });
  const user = {
    id: `usr-${Date.now()}`,
    name,
    email,
    role: role || 'Viewer',
    company_scope: company_scope || ['ALL'],
    permissions: permissions || { dashboard: true, analytics: true, sheets: false, admin: false, export: true },
    status: 'Active',
    last_active_at: new Date().toISOString()
  };
  store.app_users.push(user);
  addAudit('INVITED_USER', email, 'All Companies', `Role: ${user.role}`);
  saveLocalStore();
  res.status(201).json(user);
});

router.patch('/users/:id', (req, res) => {
  const store = getStore();
  const user = store.app_users.find((u) => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  Object.assign(user, req.body);
  addAudit('UPDATED_USER_PERMISSIONS', user.email, 'All Companies', `Role: ${user.role}, Status: ${user.status}`);
  saveLocalStore();
  res.json(user);
});

// Audit Logs
router.get('/audit-logs', (req, res) => {
  res.json(getStore().audit_logs);
});

// Settings & System Data Management
router.get('/settings', (req, res) => {
  res.json({ settings: getStore().settings, dbStatus: getDbStatus() });
});

router.put('/settings', (req, res) => {
  const store = getStore();
  store.settings = { ...store.settings, ...req.body };
  addAudit('UPDATED_SETTINGS', 'Workspace Settings', 'All Companies', 'Updated application settings');
  saveLocalStore();
  res.json(store.settings);
});

router.post('/system/seed', (req, res) => {
  const store = getStore();
  (store.excel_connections || []).forEach((c) => excelService.stopWatcherForConnection(c.id));
  resetStore(false);
  excelService.markDataUpdated();
  res.json({ ok: true, message: 'Sample multi-company textile dataset loaded.' });
});

router.post('/system/clear', (req, res) => {
  const store = getStore();
  (store.excel_connections || []).forEach((c) => excelService.stopWatcherForConnection(c.id));
  resetStore(true);
  excelService.markDataUpdated();
  res.json({ ok: true, message: 'Workspace switched to Live Empty Mode. Connect your Excel files or Google Sheets to import live data.' });
});

module.exports = router;
