const { createSheetsAuthClient } = require('./googleAuthService');
const {
  parseNumber,
  parseDateStr,
  deriveFinancialYear,
  autoSuggestMapping
} = require('../../services/excelService');

const CATEGORY_SCHEMAS = {
  Purchase: [
    { field: 'bill_number', label: 'Bill Number', type: 'string', required: true },
    { field: 'bill_date', label: 'Bill Date', type: 'date', required: true },
    { field: 'due_date', label: 'Due Date', type: 'date', required: false },
    { field: 'party_name', label: 'Supplier / Party Name', type: 'string', required: true },
    { field: 'quality_name', label: 'Quality / Yarn', type: 'string', required: false },
    { field: 'quantity', label: 'Quantity', type: 'number', required: false },
    { field: 'unit', label: 'Unit', type: 'string', required: false },
    { field: 'rate', label: 'Rate', type: 'currency', required: false },
    { field: 'total_amount', label: 'Total Amount (INR)', type: 'currency', required: true },
    { field: 'paid_amount', label: 'Paid Amount (INR)', type: 'currency', required: false },
    { field: 'pending_amount', label: 'Pending Amount (INR)', type: 'currency', required: false }
  ],
  Sales: [
    { field: 'bill_number', label: 'Invoice / Bill Number', type: 'string', required: true },
    { field: 'bill_date', label: 'Bill Date', type: 'date', required: true },
    { field: 'due_date', label: 'Due Date', type: 'date', required: false },
    { field: 'party_name', label: 'Customer / Party Name', type: 'string', required: true },
    { field: 'quality_name', label: 'Fabric / Yarn Quality', type: 'string', required: false },
    { field: 'quantity', label: 'Quantity', type: 'number', required: false },
    { field: 'unit', label: 'Unit', type: 'string', required: false },
    { field: 'rate', label: 'Rate', type: 'currency', required: false },
    { field: 'total_amount', label: 'Total Amount (INR)', type: 'currency', required: true },
    { field: 'received_amount', label: 'Received Amount (INR)', type: 'currency', required: false },
    { field: 'pending_amount', label: 'Pending Amount (INR)', type: 'currency', required: false }
  ],
  Payments: [
    { field: 'payment_date', label: 'Payment Date', type: 'date', required: true },
    { field: 'party_name', label: 'Party Name', type: 'string', required: true },
    { field: 'payment_type', label: 'Type (Receipt / Payout)', type: 'string', required: true },
    { field: 'amount', label: 'Amount (INR)', type: 'currency', required: true },
    { field: 'payment_mode', label: 'Mode (NEFT/RTGS/Cheque)', type: 'string', required: false },
    { field: 'reference_no', label: 'Reference / UTR No', type: 'string', required: false }
  ],
  Production: [
    { field: 'log_date', label: 'Production Date', type: 'date', required: true },
    { field: 'machine_code', label: 'Machine / Loom Code', type: 'string', required: true },
    { field: 'machine_type', label: 'Machine Type', type: 'string', required: false },
    { field: 'quality_name', label: 'Quality Name', type: 'string', required: true },
    { field: 'target_qty', label: 'Target Qty', type: 'number', required: true },
    { field: 'actual_qty', label: 'Actual Qty', type: 'number', required: true },
    { field: 'unit', label: 'Unit', type: 'string', required: false },
    { field: 'efficiency_pct', label: 'Efficiency %', type: 'number', required: false }
  ],
  Payroll: [
    { field: 'emp_code', label: 'Employee Code', type: 'string', required: true },
    { field: 'employee_name', label: 'Employee Name', type: 'string', required: true },
    { field: 'department', label: 'Department', type: 'string', required: true },
    { field: 'payroll_month', label: 'Payroll Month (YYYY-MM)', type: 'string', required: true },
    { field: 'gross_salary', label: 'Gross Salary', type: 'currency', required: true },
    { field: 'deductions', label: 'Deductions', type: 'currency', required: false },
    { field: 'net_salary', label: 'Net Salary', type: 'currency', required: true },
    { field: 'paid_amount', label: 'Paid Amount', type: 'currency', required: false }
  ]
};

function extractSpreadsheetId(urlOrId) {
  if (!urlOrId) return '';
  const m = String(urlOrId).match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return m ? m[1] : String(urlOrId).trim();
}

function parseCsvMatrix(csvText) {
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  return lines.map((line) => {
    const out = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (ch === ',' && !inQ) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  });
}

function detectColumnTypes(headers, rows) {
  return headers.map((col) => {
    const samples = rows.slice(0, 20).map((r) => String(r[col] ?? '').trim()).filter(Boolean);
    let detectedType = 'string';

    if (samples.length > 0) {
      const dateHits = samples.filter((s) => /^\d{4}-\d{2}-\d{2}/.test(s) || /^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}$/.test(s)).length;
      const currencyHits = samples.filter((s) => /[₹$]/.test(s) || /amt|amount|total|paid|rate|balance|salary|price/i.test(col)).length;
      const numericHits = samples.filter((s) => /^[₹$\s,\-\(\)0-9.]+$/.test(s) && !Number.isNaN(parseFloat(s.replace(/[₹$,\s()]/g, '')))).length;
      const boolHits = samples.filter((s) => ['true', 'false', 'yes', 'no'].includes(s.toLowerCase())).length;

      if (dateHits / samples.length >= 0.7) detectedType = 'date';
      else if (numericHits / samples.length >= 0.8 && currencyHits > 0) detectedType = 'currency';
      else if (numericHits / samples.length >= 0.8) detectedType = 'number';
      else if (boolHits / samples.length >= 0.8) detectedType = 'boolean';
    }

    return { name: col, detectedType, sample: samples[0] || '' };
  });
}

async function fetchSpreadsheetMetadataAndRows({
  spreadsheetUrl,
  worksheetName = null,
  headerRowIndex = 1,
  authMethod = 'service_account',
  encryptedCredentials = null,
  rawServiceAccountJson = null
}) {
  const spreadsheetId = extractSpreadsheetId(spreadsheetUrl);
  if (!spreadsheetId || spreadsheetId.length < 15) {
    throw new Error('Invalid Google Spreadsheet URL or ID.');
  }

  const { auth, mode, accountEmail } = await createSheetsAuthClient({
    authMethod,
    encryptedCredentials,
    rawServiceAccountJson
  });

  // 1. Authenticated Google Sheets API v4 path via lightweight google-auth-library + REST v4
  if (auth) {
    const tokenRes = await auth.getAccessToken();
    const accessToken = typeof tokenRes === 'string' ? tokenRes : tokenRes?.token;
    if (!accessToken) throw new Error('Failed to obtain Google OAuth2 / Service Account access token.');

    const headersAuth = { Authorization: `Bearer ${accessToken}` };
    const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets(properties(sheetId,title,gridProperties.rowCount))`;
    const metaResp = await fetch(metaUrl, { headers: headersAuth });
    if (!metaResp.ok) {
      const errText = await metaResp.text();
      throw new Error(`Google Sheets API v4 error (${metaResp.status}): ${errText}`);
    }
    const metaData = await metaResp.json();

    const title = metaData.properties?.title || spreadsheetId;
    const sheetsList = (metaData.sheets || []).map((s) => ({
      sheetGid: String(s.properties.sheetId),
      name: s.properties.title,
      rowCount: s.properties.gridProperties?.rowCount || 0
    }));

    const targetName = worksheetName || sheetsList[0]?.name || 'Sheet1';
    const rangeParam = encodeURIComponent(`'${targetName.replace(/'/g, "''")}'`);
    const valUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${rangeParam}`;
    const valResp = await fetch(valUrl, { headers: headersAuth });
    if (!valResp.ok) {
      const errText = await valResp.text();
      throw new Error(`Google Sheets API v4 values error (${valResp.status}): ${errText}`);
    }
    const valData = await valResp.json();

    const matrix = valData.values || [];
    const hIdx = Math.max(0, Number(headerRowIndex || 1) - 1);
    const headers = (matrix[hIdx] || []).map((h, i) => String(h || '').trim() || `Column_${i + 1}`);
    const rows = matrix.slice(hIdx + 1)
      .filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''))
      .map((r, idx) => {
        const obj = { __rowNumber: hIdx + 2 + idx };
        headers.forEach((h, cIdx) => { obj[h] = r[cIdx] ?? ''; });
        return obj;
      });

    return {
      spreadsheetId,
      spreadsheetName: title,
      authMode: mode,
      accountEmail,
      worksheets: sheetsList,
      selectedWorksheet: targetName,
      columns: detectColumnTypes(headers, rows),
      rows
    };
  }

  // 2. Public/Shared CSV endpoint fallback via Google Sheets gviz
  const sheetParam = worksheetName ? `&sheet=${encodeURIComponent(worksheetName)}` : '';
  const csvUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv${sheetParam}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  let resp;
  try {
    resp = await fetch(csvUrl, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }

  if (!resp.ok) {
    throw new Error(`Google Sheets returned HTTP ${resp.status}. Configure Service Account / OAuth2 or share the sheet as "Anyone with the link can view".`);
  }

  const text = await resp.text();
  if (text.trim().startsWith('<!DOCTYPE') || text.includes('accounts.google.com')) {
    throw new Error('Spreadsheet requires authorization. Provide a Google Service Account JSON key, connect OAuth2, or set link sharing to "Anyone with the link".');
  }

  const matrix = parseCsvMatrix(text);
  if (matrix.length === 0) {
    throw new Error('Worksheet appears empty.');
  }

  const hIdx = Math.max(0, Number(headerRowIndex || 1) - 1);
  const headers = (matrix[hIdx] || []).map((h, i) => String(h || '').trim() || `Column_${i + 1}`);
  const rows = matrix.slice(hIdx + 1)
    .filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''))
    .map((r, idx) => {
      const obj = { __rowNumber: hIdx + 2 + idx };
      headers.forEach((h, cIdx) => { obj[h] = r[cIdx] ?? ''; });
      return obj;
    });

  const targetName = worksheetName || 'Sheet1';
  return {
    spreadsheetId,
    spreadsheetName: `Google Sheet (${spreadsheetId.slice(0, 8)}...)`,
    authMode: 'public_csv',
    accountEmail: null,
    worksheets: [{ sheetGid: '0', name: targetName, rowCount: rows.length }],
    selectedWorksheet: targetName,
    columns: detectColumnTypes(headers, rows),
    rows
  };
}

function coerceTypedValue(raw, dataType) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  if (dataType === 'number' || dataType === 'currency') {
    const n = parseNumber(raw);
    return Number.isNaN(n) ? null : n;
  }
  if (dataType === 'date') {
    return parseDateStr(raw);
  }
  if (dataType === 'boolean') {
    const s = String(raw).trim().toLowerCase();
    return ['true', 'yes', '1'].includes(s);
  }
  return String(raw).trim();
}

function transformAndValidateRows(rawRows, mappings, category = 'Sales') {
  const schema = CATEGORY_SCHEMAS[category] || CATEGORY_SCHEMAS.Sales;
  const requiredFields = schema.filter((f) => f.required).map((f) => f.field);

  const activeMappings = (mappings || []).filter((m) => !m.isIgnored && m.targetField);
  const results = [];

  for (let i = 0; i < rawRows.length; i++) {
    const raw = rawRows[i];
    const rowNumber = raw.__rowNumber || i + 2;
    const transformed = {};
    const errors = [];

    for (const m of activeMappings) {
      const val = coerceTypedValue(raw[m.sourceColumn], m.dataType || 'string');
      transformed[m.targetField] = val;
    }

    // Aliases for Sales/Purchase paid vs received
    if (category === 'Sales' && transformed.received_amount === undefined && transformed.paid_amount !== undefined) {
      transformed.received_amount = transformed.paid_amount;
    }

    // Auto-derive FY if bill_date / log_date present
    const dateVal = transformed.bill_date || transformed.log_date || transformed.payment_date;
    if (dateVal) {
      transformed.financial_year_code = deriveFinancialYear(dateVal);
    }

    for (const reqField of requiredFields) {
      const v = transformed[reqField];
      if (v === undefined || v === null || String(v).trim() === '') {
        errors.push(`Missing required field "${reqField}"`);
      }
    }

    results.push({
      rowNumber,
      raw,
      transformed,
      valid: errors.length === 0,
      errors
    });
  }

  return results;
}

function suggestMappingsForColumns(columns, category = 'Sales') {
  const schema = CATEGORY_SCHEMAS[category] || CATEGORY_SCHEMAS.Sales;
  // Convert bill_date alias compatibility with autoSuggestMapping
  const colNames = columns.map((c) => (typeof c === 'string' ? c : c.name));
  const rawSuggested = autoSuggestMapping(colNames, schema);

  return columns.map((c) => {
    const colName = typeof c === 'string' ? c : c.name;
    let targetField = rawSuggested[colName] || '';
    if (!targetField && /date/i.test(colName) && !/due/i.test(colName)) {
      if (category === 'Sales' || category === 'Purchase') targetField = 'bill_date';
      else if (category === 'Production') targetField = 'log_date';
      else if (category === 'Payments') targetField = 'payment_date';
    }
    if (!targetField && category === 'Sales' && /received|paid/i.test(colName)) {
      targetField = 'received_amount';
    }
    const schemaDef = schema.find((s) => s.field === targetField);
    return {
      sourceColumn: colName,
      targetField: targetField || null,
      dataType: schemaDef?.type || (typeof c === 'object' ? c.detectedType : 'string') || 'string',
      isIgnored: !targetField,
      isRequired: Boolean(schemaDef?.required)
    };
  });
}

module.exports = {
  CATEGORY_SCHEMAS,
  extractSpreadsheetId,
  detectColumnTypes,
  fetchSpreadsheetMetadataAndRows,
  transformAndValidateRows,
  suggestMappingsForColumns
};
