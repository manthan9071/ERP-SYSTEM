const express = require('express');
const router = express.Router();
const { getDb } = require('../../config/prisma');
const { requireAuth, requirePermission } = require('../../middleware/auth');
const analytics = require('../analytics/analyticsService');
const { exportRowsToExcel } = require('../../services/exportService');

async function executeCustomReport(payload, query, auth) {
  const filters = analytics.parseFilters(query, auth.allowedCompanyIds, auth.isSuperAdmin);
  const ds = await analytics.loadBaseDatasets(filters);
  const dataset = payload.dataset || 'transactions';
  let rawRows = [];

  if (dataset === 'transactions') {
    const purchases = analytics.filterByDateAndScope(ds.purchaseBills, filters, 'billDate', ds.fyMap).map((b) => analytics.mapPurchaseToTx(b, ds.compMap, ds.firmMap));
    const sales = analytics.filterByDateAndScope(ds.salesBills, filters, 'billDate', ds.fyMap).map((b) => analytics.mapSalesToTx(b, ds.compMap, ds.firmMap));
    rawRows = [...sales, ...purchases].map((t) => ({ ...t, month: t.transaction_date.slice(0, 7) }));
    if (payload.filterType && payload.filterType !== 'ALL') {
      rawRows = rawRows.filter((r) => r.transaction_type === payload.filterType);
    }
  } else if (dataset === 'production') {
    rawRows = analytics.filterByDateAndScope(ds.productionEntries, filters, 'logDate', ds.fyMap).map((p) => {
      const dt = p.logDate instanceof Date ? p.logDate.toISOString().slice(0, 10) : String(p.logDate).slice(0, 10);
      return {
        log_date: dt,
        month: dt.slice(0, 7),
        company_name: ds.compMap[p.companyId]?.name || '',
        machine_code: p.machineCode,
        machine_type: p.machineType,
        quality_name: p.qualityName,
        target_qty: Number(p.targetQty || 0),
        actual_qty: Number(p.actualQty || 0),
        efficiency_pct: Number(p.efficiencyPct || 0)
      };
    });
  } else if (dataset === 'outstanding') {
    rawRows = (await analytics.getOutstandingData(query, auth)).billWise;
  } else if (dataset === 'payroll') {
    rawRows = (await analytics.getPayrollData(query, auth)).salaryReports;
  }

  const groupBy = payload.groupBy || 'none';
  const selectedCols = Array.isArray(payload.columns) && payload.columns.length > 0
    ? payload.columns
    : Object.keys(rawRows[0] || {}).slice(0, 6);
  const agg = payload.aggregation || 'SUM';

  let resultRows = [];
  if (groupBy && groupBy !== 'none') {
    const groups = {};
    for (const row of rawRows) {
      const key = row[groupBy] ?? 'Unknown';
      if (!groups[key]) groups[key] = [];
      groups[key].push(row);
    }
    resultRows = Object.entries(groups).map(([key, items]) => {
      const out = { [groupBy]: key, record_count: items.length };
      for (const col of selectedCols) {
        if (col === groupBy) continue;
        const nums = items.map((i) => Number(i[col])).filter((n) => !Number.isNaN(n));
        if (nums.length > 0 && typeof items[0][col] === 'number') {
          if (agg === 'SUM') out[col] = Math.round(nums.reduce((a, b) => a + b, 0));
          else if (agg === 'AVG') out[col] = Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2));
          else if (agg === 'MIN') out[col] = Math.min(...nums);
          else if (agg === 'MAX') out[col] = Math.max(...nums);
          else out[col] = nums.length;
        } else {
          out[col] = items[0][col] ?? '';
        }
      }
      return out;
    });
  } else {
    resultRows = rawRows.map((r) => {
      const obj = {};
      for (const col of selectedCols) obj[col] = r[col];
      return obj;
    });
  }

  const sortBy = payload.sortBy;
  const sortDir = payload.sortDir === 'asc' ? 1 : -1;
  if (sortBy) {
    resultRows.sort((a, b) => {
      const va = a[sortBy];
      const vb = b[sortBy];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * sortDir;
      return String(va || '').localeCompare(String(vb || '')) * sortDir;
    });
  }

  return {
    columns: groupBy && groupBy !== 'none'
      ? [groupBy, 'record_count', ...selectedCols.filter((c) => c !== groupBy)]
      : selectedCols,
    rows: resultRows,
    totalCount: resultRows.length
  };
}

router.get('/saved', requireAuth, requirePermission('reports', 'read'), async (req, res) => {
  const db = getDb();
  const rows = await db.savedReport.findMany({ orderBy: { createdAt: 'desc' } });
  res.json(rows.map((r) => ({ ...r, created_by: r.createdBy, created_at: r.createdAt })));
});

router.post('/run', requireAuth, requirePermission('reports', 'read'), async (req, res) => {
  res.json(await executeCustomReport(req.body || {}, req.query, req.auth));
});

router.post('/saved', requireAuth, requirePermission('reports', 'write'), async (req, res) => {
  const db = getDb();
  const { name, dataset, config } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Report name is required.' });
  const rep = await db.savedReport.create({
    data: {
      userId: req.auth.user.id,
      name,
      dataset: dataset || 'transactions',
      config: config || {},
      createdBy: req.auth.user.name
    }
  });
  await db.auditLog.create({
    data: {
      userId: req.auth.user.id,
      userEmail: req.auth.user.email,
      action: 'CREATED_REPORT',
      resource: name,
      details: `Dataset: ${rep.dataset}`,
      ipAddress: req.ip || '127.0.0.1'
    }
  });
  res.status(201).json(rep);
});

router.delete('/saved/:id', requireAuth, requirePermission('reports', 'write'), async (req, res) => {
  const db = getDb();
  await db.savedReport.delete({ where: { id: req.params.id } });
  res.json({ ok: true });
});

router.post('/export', requireAuth, requirePermission('reports', 'export'), async (req, res) => {
  const result = await executeCustomReport(req.body || {}, req.query, req.auth);
  const cols = result.columns.map((c) => ({ header: c.replace(/_/g, ' ').toUpperCase(), key: c, width: 20 }));
  await exportRowsToExcel(res, `custom_report_${Date.now()}.xlsx`, 'Custom Report', cols, result.rows);
});

router.get('/transactions/export', requireAuth, requirePermission('analytics', 'export'), async (req, res) => {
  const ov = await analytics.getOverviewData(req.query, req.auth);
  let rows = ov.recentTransactions;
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

module.exports = router;
