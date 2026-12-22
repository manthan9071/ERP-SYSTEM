const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ExcelJS = require('exceljs');
const { getStore, saveLocalStore } = require('../config/db');

const watchers = new Map(); // connectionId -> { timer, lastMtimeMs, filePath }
let lastDataUpdatedAt = Date.now();

function markDataUpdated() {
  lastDataUpdatedAt = Date.now();
}

function getLastDataUpdatedAt() {
  return lastDataUpdatedAt;
}

// Parse cell value cleanly (handles ExcelJS formulas, richText, dates, hyperlinks)
function extractCellValue(cellVal) {
  if (cellVal === null || cellVal === undefined) return '';
  if (cellVal instanceof Date) return cellVal;
  if (typeof cellVal === 'object') {
    if (cellVal.result !== undefined) return extractCellValue(cellVal.result);
    if (Array.isArray(cellVal.richText)) return cellVal.richText.map((r) => r.text || '').join('');
    if (cellVal.text !== undefined) return String(cellVal.text);
    if (cellVal.hyperlink && cellVal.text) return String(cellVal.text);
  }
  return cellVal;
}

// Parse Indian / standard numbers: "₹1,25,400.50", "(4500)", "12,000 Mtrs" -> number
function parseNumber(val) {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  let str = String(val ?? '').trim();
  if (!str) return 0;
  let neg = false;
  if (str.startsWith('(') && str.endsWith(')')) {
    neg = true;
    str = str.slice(1, -1);
  }
  str = str.replace(/[₹$,\s]/g, '').replace(/[^0-9.\-]/g, '');
  const num = parseFloat(str);
  if (Number.isNaN(num)) return 0;
  return neg ? -num : num;
}

// Parse dates: Date object, Excel serial number, YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD-MMM-YYYY
function parseDateStr(val) {
  if (!val) return new Date().toISOString().slice(0, 10);
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'number' && val > 25000 && val < 80000) {
    // Excel serial date (epoch 1899-12-30)
    const utc = new Date(Math.round((val - 25569) * 86400 * 1000));
    if (!Number.isNaN(utc.getTime())) return utc.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    let year = dmy[3];
    if (year.length === 2) year = Number(year) > 70 ? `19${year}` : `20${year}`;
    return `${year}-${month}-${day}`;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

// Compute Indian Financial Year (Apr - Mar) from YYYY-MM-DD
function deriveFinancialYear(dateStr) {
  const [yStr, mStr] = String(dateStr || '').split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  if (!y || !m) return '2026-27';
  const startYear = m >= 4 ? y : y - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

function parseCsvRows(buffer) {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const parseLine = (line) => {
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
  };
  return lines.map(parseLine);
}

async function readWorkbookFromSource({ filePath = null, buffer = null, filename = '' }) {
  const ext = path.extname(filePath || filename || '.xlsx').toLowerCase();
  if (ext === '.csv') {
    const buf = buffer || fs.readFileSync(filePath);
    const matrix = parseCsvRows(buf);
    return [{ name: path.basename(filePath || filename || 'Sheet1', '.csv'), matrix }];
  }

  const wb = new ExcelJS.Workbook();
  if (buffer) {
    await wb.xlsx.load(buffer);
  } else {
    await wb.xlsx.readFile(filePath);
  }

  const sheets = [];
  wb.eachSheet((ws) => {
    const matrix = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = [];
      for (let c = 1; c <= row.cellCount; c++) {
        vals.push(extractCellValue(row.getCell(c).value));
      }
      if (vals.some((v) => String(v ?? '').trim() !== '')) {
        matrix.push(vals);
      }
    });
    sheets.push({ name: ws.name, matrix });
  });
  return sheets;
}

// Detect header row automatically (picks first row among top 8 rows with most non-empty string headers)
function extractSheetTable(matrix, explicitHeaderRow = null) {
  if (!matrix || matrix.length === 0) return { headerRowIndex: 0, headers: [], rows: [] };

  let headerIdx = 0;
  if (explicitHeaderRow !== null && explicitHeaderRow >= 0 && explicitHeaderRow < matrix.length) {
    headerIdx = explicitHeaderRow;
  } else {
    let bestScore = -1;
    const scanLimit = Math.min(8, matrix.length);
    for (let i = 0; i < scanLimit; i++) {
      const row = matrix[i];
      const nonEmpty = row.filter((v) => String(v ?? '').trim() !== '');
      const textCount = nonEmpty.filter((v) => typeof v === 'string' && Number.isNaN(Number(v))).length;
      const score = nonEmpty.length * 2 + textCount;
      if (score > bestScore && nonEmpty.length >= 2) {
        bestScore = score;
        headerIdx = i;
      }
    }
  }

  const rawHeaders = matrix[headerIdx] || [];
  const usedNames = {};
  const headers = rawHeaders.map((h, idx) => {
    let name = String(h ?? '').trim() || `Column_${idx + 1}`;
    if (usedNames[name]) {
      usedNames[name] += 1;
      name = `${name}_${usedNames[name]}`;
    } else {
      usedNames[name] = 1;
    }
    return name;
  });

  const rows = [];
  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const r = matrix[i];
    if (!r || r.every((v) => String(v ?? '').trim() === '')) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      const v = r[idx];
      obj[h] = v instanceof Date ? v.toISOString().slice(0, 10) : (v ?? '');
    });
    rows.push(obj);
  }

  return { headerRowIndex: headerIdx, headers, rows };
}

function autoSuggestMapping(headers, destinationFields) {
  const aliases = {
    bill_number: ['bill', 'billno', 'invoice', 'invno', 'voucherno', 'vch', 'docno', 'refno'],
    transaction_date: ['date', 'billdate', 'invdate', 'txdate', 'voucherdate', 'entrydate'],
    party_name: ['party', 'partyname', 'customer', 'buyer', 'supplier', 'vendor', 'account', 'ledger'],
    quality_name: ['quality', 'item', 'fabric', 'yarn', 'product', 'description', 'particulars', 'material'],
    quantity: ['qty', 'quantity', 'meters', 'mtrs', 'weight', 'kgs', 'pcs'],
    unit: ['unit', 'uom'],
    rate: ['rate', 'price', 'rateperunit'],
    total_amount: ['total', 'totalamount', 'amount', 'billamount', 'netamount', 'grossamount', 'value'],
    paid_amount: ['paid', 'received', 'paidamount', 'receivedamount', 'receipt', 'payment'],
    pending_amount: ['pending', 'balance', 'due', 'outstanding', 'bal'],
    due_date: ['duedate', 'maturitydate'],
    transaction_type: ['type', 'txtype', 'vouchertype', 'category'],
    log_date: ['date', 'logdate', 'proddate'],
    machine_code: ['machine', 'machineid', 'machinecode', 'loom', 'loomno'],
    machine_type: ['machinetype', 'loomtype'],
    target_qty: ['target', 'targetqty', 'planned'],
    actual_qty: ['actual', 'actualqty', 'output', 'production'],
    efficiency_pct: ['efficiency', 'eff', 'eff%'],
    emp_code: ['empcode', 'code', 'empid', 'id'],
    employee_name: ['employeename', 'empname', 'name', 'staff'],
    department: ['department', 'dept'],
    payroll_month: ['month', 'payrollmonth'],
    gross_salary: ['gross', 'grosssalary', 'salary'],
    deductions: ['deduction', 'deductions', 'pf'],
    net_salary: ['net', 'netsalary', 'netpayable']
  };

  const mapping = {};
  for (const col of headers) {
    const norm = col.toLowerCase().replace(/[^a-z0-9]/g, '');
    let matched = '';
    for (const df of destinationFields) {
      const dfNorm = df.field.replace(/_/g, '');
      const dfLabel = df.label.toLowerCase().replace(/[^a-z0-9]/g, '');
      const list = aliases[df.field] || [];
      if (norm === dfNorm || norm === dfLabel || list.includes(norm)) {
        matched = df.field;
        break;
      }
    }
    if (!matched) {
      for (const df of destinationFields) {
        const list = aliases[df.field] || [];
        if (list.some((a) => norm.includes(a))) {
          matched = df.field;
          break;
        }
      }
    }
    mapping[col] = matched;
  }
  return mapping;
}

async function inspectExcelSource({ filePath = null, buffer = null, filename = '', worksheetName = null }) {
  const sheets = await readWorkbookFromSource({ filePath, buffer, filename });
  if (sheets.length === 0) {
    throw new Error('No worksheets found in the Excel file.');
  }
  const activeSheet = worksheetName
    ? (sheets.find((s) => s.name === worksheetName) || sheets[0])
    : sheets[0];
  const table = extractSheetTable(activeSheet.matrix);

  return {
    fileName: filePath ? path.basename(filePath) : filename,
    filePath: filePath || null,
    worksheets: sheets.map((s) => s.name),
    selectedWorksheet: activeSheet.name,
    columns: table.headers,
    rowCount: table.rows.length,
    sampleRows: table.rows.slice(0, 8)
  };
}

function mapRowWithConfig(rawRow, columnMapping) {
  const out = {};
  for (const [srcCol, destField] of Object.entries(columnMapping || {})) {
    if (!destField) continue;
    out[destField] = rawRow[srcCol];
  }
  return out;
}

function upsertRowsIntoStore({ sourceId, companyId, firmId, category, columnMapping, rawRows }) {
  const store = getStore();
  const refDate = new Date('2026-12-06T00:00:00Z');
  let imported = 0;
  let updated = 0;
  let failed = 0;
  const errors = [];

  if (!firmId) {
    const compFirm = store.firms.find((f) => f.company_id === companyId);
    firmId = compFirm?.id || '';
  }

  // Remove previously imported records for this sourceId to avoid duplicates on re-sync while keeping full parity
  if (category === 'Sales' || category === 'Purchase' || category === 'Transactions' || category === 'Outstanding') {
    const existingByKey = new Map();
    store.transactions.forEach((t, idx) => {
      if (t.source_connection_id === sourceId && t.sync_row_key) {
        existingByKey.set(t.sync_row_key, idx);
      }
    });

    rawRows.forEach((raw, idx) => {
      try {
        const m = mapRowWithConfig(raw, columnMapping);
        const billNo = String(m.bill_number || `ROW-${idx + 1}`).trim();
        const txDate = parseDateStr(m.transaction_date);
        const fy = deriveFinancialYear(txDate);

        let txType = category === 'Purchase' ? 'Purchase' : 'Sales';
        if (m.transaction_type) {
          const tLower = String(m.transaction_type).toLowerCase();
          txType = tLower.includes('pur') || tLower.includes('inward') || tLower.includes('buy') ? 'Purchase' : 'Sales';
        }

        const totalAmt = parseNumber(m.total_amount);
        let paidAmt = m.paid_amount !== undefined && m.paid_amount !== '' ? parseNumber(m.paid_amount) : null;
        let pendingAmt = m.pending_amount !== undefined && m.pending_amount !== '' ? parseNumber(m.pending_amount) : null;

        if (paidAmt === null && pendingAmt === null) {
          paidAmt = totalAmt;
          pendingAmt = 0;
        } else if (paidAmt === null) {
          paidAmt = Math.max(0, totalAmt - pendingAmt);
        } else if (pendingAmt === null) {
          pendingAmt = Math.max(0, totalAmt - paidAmt);
        }

        const qty = parseNumber(m.quantity);
        const rate = m.rate !== undefined && m.rate !== '' ? parseNumber(m.rate) : (qty > 0 ? Math.round(totalAmt / qty) : 0);
        const dueDate = m.due_date ? parseDateStr(m.due_date) : txDate;

        let status = 'Paid';
        if (pendingAmt > 0.5) {
          if (paidAmt > 0) status = new Date(`${dueDate}T00:00:00Z`) < refDate ? 'Overdue' : 'Partial';
          else status = new Date(`${dueDate}T00:00:00Z`) < refDate ? 'Overdue' : 'Pending';
        }

        // Skip summary/total rows with zero amount and no bill/party
        if (totalAmt === 0 && pendingAmt === 0 && !m.party_name) return;

        const rowKey = `${billNo}__${txDate}__${txType}__${idx}`;
        const record = {
          id: existingByKey.has(rowKey) ? store.transactions[existingByKey.get(rowKey)].id : crypto.randomUUID(),
          bill_number: billNo,
          transaction_date: txDate,
          financial_year: fy,
          company_id: companyId,
          firm_id: firmId,
          party_id: null,
          party_name: String(m.party_name || 'Walk-in / Unspecified Party').trim(),
          transaction_type: txType,
          quality_name: String(m.quality_name || 'Standard Textile').trim(),
          quantity: qty,
          unit: String(m.unit || 'Mtrs').trim(),
          rate,
          taxable_amount: Math.round(totalAmt / 1.05),
          gst_amount: Math.round(totalAmt - totalAmt / 1.05),
          total_amount: totalAmt,
          paid_amount: paidAmt,
          pending_amount: pendingAmt,
          due_date: dueDate,
          status,
          source_connection_id: sourceId,
          sync_row_key: rowKey
        };

        if (existingByKey.has(rowKey)) {
          store.transactions[existingByKey.get(rowKey)] = record;
          updated++;
        } else {
          store.transactions.push(record);
          imported++;
        }
      } catch (err) {
        failed++;
        errors.push(`Row ${idx + 1}: ${err.message}`);
      }
    });
  } else if (category === 'Production') {
    store.production_logs = store.production_logs.filter((p) => p.source_connection_id !== sourceId);
    rawRows.forEach((raw, idx) => {
      try {
        const m = mapRowWithConfig(raw, columnMapping);
        const logDate = parseDateStr(m.log_date);
        const target = parseNumber(m.target_qty);
        const actual = parseNumber(m.actual_qty);
        if (target === 0 && actual === 0) return;
        const eff = m.efficiency_pct !== undefined && m.efficiency_pct !== ''
          ? parseNumber(m.efficiency_pct)
          : (target > 0 ? Number(((actual / target) * 100).toFixed(1)) : 0);

        store.production_logs.push({
          id: crypto.randomUUID(),
          log_date: logDate,
          financial_year: deriveFinancialYear(logDate),
          company_id: companyId,
          firm_id: firmId,
          machine_code: String(m.machine_code || `MC-${idx + 1}`).trim(),
          machine_type: String(m.machine_type || 'Loom').trim(),
          quality_name: String(m.quality_name || 'Standard Fabric').trim(),
          target_qty: target,
          actual_qty: actual,
          unit: String(m.unit || 'Mtrs').trim(),
          efficiency_pct: eff,
          shift: 'Day/Night',
          source_connection_id: sourceId
        });
        imported++;
      } catch (err) {
        failed++;
        errors.push(`Row ${idx + 1}: ${err.message}`);
      }
    });
  } else if (category === 'Payroll') {
    store.payroll_records = store.payroll_records.filter((p) => p.source_connection_id !== sourceId);
    rawRows.forEach((raw, idx) => {
      try {
        const m = mapRowWithConfig(raw, columnMapping);
        const empName = String(m.employee_name || '').trim();
        if (!empName) return;
        const empCode = String(m.emp_code || `EMP-${200 + idx}`).trim();
        const dept = String(m.department || 'General').trim();
        const month = String(m.payroll_month || new Date().toISOString().slice(0, 7)).trim();
        const gross = parseNumber(m.gross_salary);
        const ded = parseNumber(m.deductions);
        const net = m.net_salary !== undefined && m.net_salary !== '' ? parseNumber(m.net_salary) : Math.max(0, gross - ded);
        const paid = m.paid_amount !== undefined && m.paid_amount !== '' ? parseNumber(m.paid_amount) : net;
        const pending = Math.max(0, net - paid);

        if (!store.employees.some((e) => e.emp_code === empCode)) {
          store.employees.push({
            id: crypto.randomUUID(),
            emp_code: empCode,
            name: empName,
            company_id: companyId,
            firm_id: firmId,
            department: dept,
            designation: 'Staff',
            base_salary: gross,
            status: 'Active',
            joined_date: new Date().toISOString().slice(0, 10)
          });
        }

        store.payroll_records.push({
          id: crypto.randomUUID(),
          employee_id: empCode,
          employee_name: empName,
          emp_code: empCode,
          department: dept,
          company_id: companyId,
          payroll_month: month,
          financial_year: deriveFinancialYear(`${month}-15`),
          gross_salary: gross,
          deductions: ded,
          net_salary: net,
          paid_amount: paid,
          pending_amount: pending,
          status: pending === 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Pending',
          source_connection_id: sourceId
        });
        imported++;
      } catch (err) {
        failed++;
        errors.push(`Row ${idx + 1}: ${err.message}`);
      }
    });
  }

  saveLocalStore();
  markDataUpdated();
  return { imported, updated, failed, errorMessage: errors.slice(0, 3).join('; ') || null };
}

async function syncExcelConnection(connectionId, triggeredBy = 'Live File Watcher') {
  const store = getStore();
  if (!store.excel_connections) store.excel_connections = [];
  const conn = store.excel_connections.find((c) => c.id === connectionId);
  if (!conn) throw new Error('Excel connection not found');

  const startMs = Date.now();
  try {
    if (!conn.file_path || !fs.existsSync(conn.file_path)) {
      throw new Error(`File not accessible at path: ${conn.file_path}`);
    }
    const sheets = await readWorkbookFromSource({ filePath: conn.file_path });
    const targetSheet = sheets.find((s) => s.name === conn.selected_worksheet) || sheets[0];
    const table = extractSheetTable(targetSheet.matrix);

    const res = upsertRowsIntoStore({
      sourceId: conn.id,
      companyId: conn.company_id,
      firmId: conn.firm_id,
      category: conn.data_category,
      columnMapping: conn.column_mapping,
      rawRows: table.rows
    });

    const now = new Date();
    conn.status = res.failed > 0 && res.imported === 0 ? 'Failed' : 'Connected';
    conn.last_sync_at = now.toISOString();
    conn.total_records = table.rows.length;
    conn.last_error = res.errorMessage;

    const stat = fs.statSync(conn.file_path);
    conn.last_mtime_ms = stat.mtimeMs;

    const hist = {
      id: crypto.randomUUID(),
      connection_id: conn.id,
      company_id: conn.company_id,
      spreadsheet_name: `[Excel] ${conn.file_name}`,
      worksheet_name: targetSheet.name,
      started_at: new Date(startMs).toISOString(),
      completed_at: now.toISOString(),
      duration_ms: Date.now() - startMs,
      records_imported: res.imported,
      records_updated: res.updated,
      failed_rows: res.failed,
      triggered_by: triggeredBy,
      status: res.failed > 0 && res.imported === 0 ? 'Failed' : 'Success',
      error_message: res.errorMessage
    };
    store.sync_history.unshift(hist);
    saveLocalStore();
    return { connection: conn, historyItem: hist, ...res };
  } catch (err) {
    conn.status = 'Failed';
    conn.last_error = err.message;
    const hist = {
      id: crypto.randomUUID(),
      connection_id: conn.id,
      company_id: conn.company_id,
      spreadsheet_name: `[Excel] ${conn.file_name}`,
      worksheet_name: conn.selected_worksheet || 'Sheet1',
      started_at: new Date(startMs).toISOString(),
      completed_at: new Date().toISOString(),
      duration_ms: Date.now() - startMs,
      records_imported: 0,
      records_updated: 0,
      failed_rows: 1,
      triggered_by: triggeredBy,
      status: 'Failed',
      error_message: err.message
    };
    store.sync_history.unshift(hist);
    saveLocalStore();
    return { connection: conn, historyItem: hist, error: err.message };
  }
}

// Lightweight polling watcher (reliable across Windows mapped/network drives like G:\)
function startWatcherForConnection(conn) {
  stopWatcherForConnection(conn.id);
  if (!conn.auto_watch || !conn.file_path) return;

  let lastMtime = conn.last_mtime_ms || 0;
  const timer = setInterval(async () => {
    try {
      if (!fs.existsSync(conn.file_path)) return;
      const stat = fs.statSync(conn.file_path);
      if (stat.mtimeMs > lastMtime + 500) {
        lastMtime = stat.mtimeMs;
        console.log(`[Excel Watcher] Change detected in ${conn.file_name}, syncing live...`);
        await syncExcelConnection(conn.id, 'Auto File Watcher');
      }
    } catch (err) {
      console.warn(`[Excel Watcher] Error checking ${conn.file_path}:`, err.message);
    }
  }, 4000);

  watchers.set(conn.id, { timer, filePath: conn.file_path });
}

function stopWatcherForConnection(connectionId) {
  const existing = watchers.get(connectionId);
  if (existing) {
    clearInterval(existing.timer);
    watchers.delete(connectionId);
  }
}

function initAllExcelWatchers() {
  const store = getStore();
  const list = store.excel_connections || [];
  for (const conn of list) {
    if (conn.auto_watch && conn.file_path) {
      startWatcherForConnection(conn);
    }
  }
  if (list.length > 0) {
    console.log(`[Excel Watcher] Monitoring ${watchers.size} live Excel file(s)`);
  }
}

function listDirectoryEntries(dirPath) {
  const target = dirPath && fs.existsSync(dirPath) ? dirPath : process.cwd();
  const resolved = path.resolve(target);
  const parent = path.dirname(resolved);
  const items = [];

  const entries = fs.readdirSync(resolved, { withFileTypes: true });
  for (const e of entries) {
    if (e.name.startsWith('~$') || e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const fullPath = path.join(resolved, e.name);
    if (e.isDirectory()) {
      items.push({ name: e.name, path: fullPath, type: 'dir' });
    } else {
      const ext = path.extname(e.name).toLowerCase();
      if (['.xlsx', '.xlsm', '.csv'].includes(ext)) {
        let size = 0;
        let mtime = null;
        try {
          const st = fs.statSync(fullPath);
          size = st.size;
          mtime = st.mtime.toISOString();
        } catch {}
        items.push({ name: e.name, path: fullPath, type: 'file', ext, size, mtime });
      }
    }
  }

  items.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return { currentPath: resolved, parentPath: parent !== resolved ? parent : null, items };
}

module.exports = {
  parseNumber,
  parseDateStr,
  deriveFinancialYear,
  inspectExcelSource,
  readWorkbookFromSource,
  extractSheetTable,
  autoSuggestMapping,
  upsertRowsIntoStore,
  syncExcelConnection,
  startWatcherForConnection,
  stopWatcherForConnection,
  initAllExcelWatchers,
  listDirectoryEntries,
  markDataUpdated,
  getLastDataUpdatedAt
};
