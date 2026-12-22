const crypto = require('crypto');
const { getStore, saveLocalStore } = require('../config/db');
const excelService = require('./excelService');

const CATEGORY_TEMPLATES = {
  Sales: {
    worksheets: ['Sales_Register', 'Credit_Notes', 'Party_Summary'],
    columns: ['Bill No', 'Bill Date', 'Party Name', 'Quality', 'Quantity', 'Unit', 'Rate', 'Total Amount', 'Received Amount', 'Due Date'],
    sampleRows: [
      { 'Bill No': 'INV-2627-8841', 'Bill Date': '2026-12-04', 'Party Name': 'Siddharth Apparels Pvt. Ltd.', 'Quality': '60x60 Cotton Cambric', 'Quantity': 8400, 'Unit': 'Mtrs', 'Rate': 118, 'Total Amount': 1040760, 'Received Amount': 500000, 'Due Date': '2027-01-18' },
      { 'Bill No': 'INV-2627-8842', 'Bill Date': '2026-12-05', 'Party Name': 'Panchvati Sarees & Dress', 'Quality': 'Polyester Georgette 44"', 'Quantity': 6200, 'Unit': 'Mtrs', 'Rate': 94, 'Total Amount': 611940, 'Received Amount': 611940, 'Due Date': '2027-01-19' }
    ]
  },
  Purchase: {
    worksheets: ['Purchase_Register', 'Yarn_Inward', 'Debit_Notes'],
    columns: ['Bill No', 'Bill Date', 'Supplier Name', 'Quality', 'Quantity', 'Unit', 'Rate', 'Total Amount', 'Paid Amount', 'Due Date'],
    sampleRows: [
      { 'Bill No': 'PUR-2627-4410', 'Bill Date': '2026-12-03', 'Supplier Name': 'Vardhman Threads Ltd.', 'Quality': '30s Combed Cotton Yarn', 'Quantity': 4500, 'Unit': 'Kgs', 'Rate': 248, 'Total Amount': 1171800, 'Paid Amount': 1171800, 'Due Date': '2027-01-02' },
      { 'Bill No': 'PUR-2627-4411', 'Bill Date': '2026-12-05', 'Supplier Name': 'Mahalaxmi Yarn Agency', 'Quality': '40s PC Blended Yarn', 'Quantity': 3200, 'Unit': 'Kgs', 'Rate': 215, 'Total Amount': 722400, 'Paid Amount': 350000, 'Due Date': '2027-01-19' }
    ]
  },
  Production: {
    worksheets: ['Daily_Production', 'Machine_Efficiency', 'Rejection_Log'],
    columns: ['Log Date', 'Machine Code', 'Machine Type', 'Quality', 'Target Qty', 'Actual Qty', 'Unit', 'Efficiency %'],
    sampleRows: [
      { 'Log Date': '2026-12-05', 'Machine Code': 'AJ-01', 'Machine Type': 'Airjet Loom', 'Quality': '60x60 Cotton Cambric', 'Target Qty': 1600, 'Actual Qty': 1495, 'Unit': 'Mtrs', 'Efficiency %': 93.4 },
      { 'Log Date': '2026-12-05', 'Machine Code': 'ST-01', 'Machine Type': 'Stenter Machine', 'Quality': 'Rayon 14kg Dyed', 'Target Qty': 2400, 'Actual Qty': 2280, 'Unit': 'Mtrs', 'Efficiency %': 95.0 }
    ]
  },
  Outstanding: {
    worksheets: ['Receivables_Aging', 'Payables_Aging'],
    columns: ['Bill No', 'Bill Date', 'Party Name', 'Due Date', 'Bill Amount', 'Paid Amount', 'Pending Amount'],
    sampleRows: [
      { 'Bill No': 'INV-2627-8102', 'Bill Date': '2026-09-18', 'Party Name': 'Jainam Ethnic Exports', 'Due Date': '2026-11-17', 'Bill Amount': 890000, 'Paid Amount': 350000, 'Pending Amount': 540000 }
    ]
  },
  Payroll: {
    worksheets: ['Monthly_Payroll', 'Attendance_Summary'],
    columns: ['Emp Code', 'Employee Name', 'Department', 'Payroll Month', 'Gross Salary', 'Deductions', 'Net Salary', 'Paid Amount'],
    sampleRows: [
      { 'Emp Code': 'EMP-101', 'Employee Name': 'Rajeshbhai Patel', 'Department': 'Weaving', 'Payroll Month': '2026-11', 'Gross Salary': 42000, 'Deductions': 2520, 'Net Salary': 39480, 'Paid Amount': 39480 }
    ]
  }
};

const DESTINATION_FIELDS = {
  Sales: [
    { field: 'bill_number', label: 'Bill Number', type: 'string', required: true },
    { field: 'transaction_date', label: 'Transaction Date', type: 'date', required: true },
    { field: 'party_name', label: 'Party Name', type: 'string', required: true },
    { field: 'quality_name', label: 'Quality / Item', type: 'string', required: true },
    { field: 'quantity', label: 'Quantity', type: 'number', required: true },
    { field: 'unit', label: 'Unit (Mtrs/Kgs)', type: 'string', required: false },
    { field: 'rate', label: 'Rate per Unit', type: 'number', required: false },
    { field: 'total_amount', label: 'Total Amount (INR)', type: 'currency', required: true },
    { field: 'paid_amount', label: 'Received Amount (INR)', type: 'currency', required: false },
    { field: 'due_date', label: 'Due Date', type: 'date', required: false }
  ],
  Purchase: [
    { field: 'bill_number', label: 'Bill Number', type: 'string', required: true },
    { field: 'transaction_date', label: 'Purchase Date', type: 'date', required: true },
    { field: 'party_name', label: 'Supplier Name', type: 'string', required: true },
    { field: 'quality_name', label: 'Yarn / Grey Quality', type: 'string', required: true },
    { field: 'quantity', label: 'Quantity', type: 'number', required: true },
    { field: 'unit', label: 'Unit', type: 'string', required: false },
    { field: 'rate', label: 'Rate', type: 'number', required: false },
    { field: 'total_amount', label: 'Total Amount (INR)', type: 'currency', required: true },
    { field: 'paid_amount', label: 'Paid Amount (INR)', type: 'currency', required: false },
    { field: 'due_date', label: 'Due Date', type: 'date', required: false }
  ],
  Transactions: [
    { field: 'bill_number', label: 'Bill / Voucher No', type: 'string', required: true },
    { field: 'transaction_date', label: 'Date', type: 'date', required: true },
    { field: 'transaction_type', label: 'Type (Sales / Purchase)', type: 'string', required: true },
    { field: 'party_name', label: 'Party Name', type: 'string', required: true },
    { field: 'quality_name', label: 'Quality / Item', type: 'string', required: false },
    { field: 'quantity', label: 'Quantity', type: 'number', required: false },
    { field: 'unit', label: 'Unit', type: 'string', required: false },
    { field: 'rate', label: 'Rate', type: 'number', required: false },
    { field: 'total_amount', label: 'Total Amount (INR)', type: 'currency', required: true },
    { field: 'paid_amount', label: 'Paid / Received (INR)', type: 'currency', required: false },
    { field: 'pending_amount', label: 'Pending / Balance (INR)', type: 'currency', required: false },
    { field: 'due_date', label: 'Due Date', type: 'date', required: false }
  ],
  Production: [
    { field: 'log_date', label: 'Production Date', type: 'date', required: true },
    { field: 'machine_code', label: 'Machine Code', type: 'string', required: true },
    { field: 'machine_type', label: 'Machine Type', type: 'string', required: false },
    { field: 'quality_name', label: 'Fabric / Yarn Quality', type: 'string', required: true },
    { field: 'target_qty', label: 'Target Output', type: 'number', required: true },
    { field: 'actual_qty', label: 'Actual Output', type: 'number', required: true },
    { field: 'unit', label: 'Unit', type: 'string', required: false },
    { field: 'efficiency_pct', label: 'Efficiency %', type: 'number', required: false }
  ],
  Outstanding: [
    { field: 'bill_number', label: 'Bill Number', type: 'string', required: true },
    { field: 'transaction_date', label: 'Bill Date', type: 'date', required: true },
    { field: 'party_name', label: 'Party Name', type: 'string', required: true },
    { field: 'due_date', label: 'Due Date', type: 'date', required: true },
    { field: 'total_amount', label: 'Bill Amount (INR)', type: 'currency', required: true },
    { field: 'paid_amount', label: 'Paid Amount (INR)', type: 'currency', required: false },
    { field: 'pending_amount', label: 'Pending Balance (INR)', type: 'currency', required: true }
  ],
  Payroll: [
    { field: 'emp_code', label: 'Employee Code', type: 'string', required: true },
    { field: 'employee_name', label: 'Employee Name', type: 'string', required: true },
    { field: 'department', label: 'Department', type: 'string', required: true },
    { field: 'payroll_month', label: 'Payroll Month', type: 'string', required: true },
    { field: 'gross_salary', label: 'Gross Salary', type: 'currency', required: true },
    { field: 'deductions', label: 'Deductions', type: 'currency', required: false },
    { field: 'net_salary', label: 'Net Payable', type: 'currency', required: true },
    { field: 'paid_amount', label: 'Paid Salary', type: 'currency', required: false }
  ]
};

function extractSpreadsheetId(urlOrId) {
  if (!urlOrId) return '';
  const match = String(urlOrId).match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match) return match[1];
  return String(urlOrId).trim();
}

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

async function inspectSheetUrl(url, category = 'Sales') {
  const spreadsheetId = extractSpreadsheetId(url);
  const template = CATEGORY_TEMPLATES[category] || CATEGORY_TEMPLATES.Sales;

  // Attempt live CSV probe if URL looks like a real Google Sheet ID (>= 20 chars)
  if (spreadsheetId && spreadsheetId.length >= 20) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const csvUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv`;
      const resp = await fetch(csvUrl, { signal: controller.signal });
      clearTimeout(timer);
      if (resp.ok) {
        const text = await resp.text();
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length >= 1 && !text.trim().startsWith('<!DOCTYPE')) {
          const headers = parseCsvLine(lines[0]).filter(Boolean);
          const sampleRows = lines.slice(1, 6).map((l) => {
            const vals = parseCsvLine(l);
            const row = {};
            headers.forEach((h, idx) => { row[h] = vals[idx] ?? ''; });
            return row;
          });
          if (headers.length > 0) {
            return {
              spreadsheetId,
              spreadsheetName: `Google Sheet (${spreadsheetId.slice(0, 8)}...)`,
              liveDetected: true,
              worksheets: ['Sheet1', ...template.worksheets.slice(0, 2)],
              columns: headers,
              sampleRows,
              destinationFields: DESTINATION_FIELDS[category] || DESTINATION_FIELDS.Sales
            };
          }
        }
      }
    } catch {
      // Fallback gracefully when sheet is private or offline
    }
  }

  return {
    spreadsheetId: spreadsheetId || `1sheet${Date.now()}`,
    spreadsheetName: `Textile_${category}_Register_${new Date().toISOString().slice(0, 7)}`,
    liveDetected: false,
    worksheets: template.worksheets,
    columns: template.columns,
    sampleRows: template.sampleRows,
    destinationFields: DESTINATION_FIELDS[category] || DESTINATION_FIELDS.Sales
  };
}

async function triggerSync(connectionId, triggeredBy = 'Manual (Admin)') {
  const store = getStore();
  const conn = store.sheet_connections.find((c) => c.id === connectionId);
  if (!conn) return null;

  const startMs = Date.now();
  const now = new Date();
  let imported = 0;
  let updated = 0;
  let failed = 0;
  let status = 'Success';
  let errorMessage = null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const sheetParam = conn.selected_worksheet ? `&sheet=${encodeURIComponent(conn.selected_worksheet)}` : '';
    const csvUrl = `https://docs.google.com/spreadsheets/d/${conn.spreadsheet_id}/gviz/tq?tqx=out:csv${sheetParam}`;
    const resp = await fetch(csvUrl, { signal: controller.signal });
    clearTimeout(timer);

    if (resp.ok) {
      const text = await resp.text();
      if (!text.trim().startsWith('<!DOCTYPE')) {
        const sheets = await excelService.readWorkbookFromSource({
          buffer: Buffer.from(text, 'utf8'),
          filename: 'sheet.csv'
        });
        const table = excelService.extractSheetTable(sheets[0]?.matrix || []);
        if (table.rows.length > 0) {
          const res = excelService.upsertRowsIntoStore({
            sourceId: conn.id,
            companyId: conn.company_id,
            firmId: conn.firm_id,
            category: conn.data_category,
            columnMapping: conn.column_mapping,
            rawRows: table.rows
          });
          imported = res.imported;
          updated = res.updated;
          failed = res.failed;
          errorMessage = res.errorMessage;
          conn.total_records = table.rows.length;
        }
      } else {
        status = 'Failed';
        errorMessage = 'Spreadsheet is private. Share as "Anyone with the link can view" or configure Google OAuth credentials.';
      }
    } else {
      status = 'Failed';
      errorMessage = `Google Sheets returned HTTP ${resp.status}.`;
    }
  } catch (err) {
    status = 'Failed';
    errorMessage = err.name === 'AbortError' ? 'Connection to Google Sheets timed out.' : err.message;
  }

  conn.status = status === 'Success' ? 'Connected' : 'Failed';
  conn.last_sync_at = now.toISOString();
  const nextMs = conn.sync_schedule === '15m' ? 15 * 60000 : conn.sync_schedule === 'Daily' ? 86400000 : 3600000;
  conn.next_sync_at = new Date(now.getTime() + nextMs).toISOString();

  const historyItem = {
    id: crypto.randomUUID(),
    connection_id: conn.id,
    company_id: conn.company_id,
    spreadsheet_name: conn.spreadsheet_name,
    worksheet_name: conn.selected_worksheet || (conn.worksheets && conn.worksheets[0]) || 'Sheet1',
    started_at: new Date(startMs).toISOString(),
    completed_at: now.toISOString(),
    duration_ms: Date.now() - startMs,
    records_imported: imported,
    records_updated: updated,
    failed_rows: failed,
    triggered_by: triggeredBy,
    status,
    error_message: errorMessage
  };

  store.sync_history.unshift(historyItem);
  const comp = store.companies.find((c) => c.id === conn.company_id);
  store.audit_logs.unshift({
    id: crypto.randomUUID(),
    timestamp: now.toISOString(),
    user_email: 'rohan@marutifab.in',
    action: status === 'Success' ? 'MANUAL_SYNC_RUN' : 'SYNC_FAILED',
    resource: conn.spreadsheet_name,
    company_name: comp?.name || 'All Companies',
    details: status === 'Success'
      ? `Synced ${imported} new, ${updated} updated rows from ${historyItem.worksheet_name}`
      : errorMessage,
    ip_address: '127.0.0.1'
  });

  saveLocalStore();
  return { connection: conn, historyItem };
}

module.exports = {
  DESTINATION_FIELDS,
  CATEGORY_TEMPLATES,
  extractSpreadsheetId,
  inspectSheetUrl,
  triggerSync
};
