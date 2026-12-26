const { getDb } = require('../../config/prisma');

const MONTH_LABELS = {
  '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr', '05': 'May', '06': 'Jun',
  '07': 'Jul', '08': 'Aug', '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dec'
};

function toDateStr(d) {
  if (!d) return '';
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
}

function formatMonthLabel(ym) {
  const [y, m] = ym.split('-');
  return `${MONTH_LABELS[m] || m} ${y.slice(2)}`;
}

function getFyMonths(fyCode) {
  const startYear = parseInt(String(fyCode || '2026-27').split('-')[0], 10);
  if (Number.isNaN(startYear)) return [];
  const months = [];
  for (let m = 4; m <= 12; m++) months.push(`${startYear}-${String(m).padStart(2, '0')}`);
  for (let m = 1; m <= 3; m++) months.push(`${startYear + 1}-${String(m).padStart(2, '0')}`);
  return months;
}

function getPrevFyCode(fyCode) {
  const startYear = parseInt(String(fyCode || '').split('-')[0], 10);
  if (Number.isNaN(startYear)) return null;
  const prevStart = startYear - 1;
  return `${prevStart}-${String(startYear % 100).padStart(2, '0')}`;
}

function calcDeltaPct(curr, prev) {
  if (!prev || prev === 0) return curr > 0 ? 100 : 0;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
}

function parseFilters(query, auth, moduleKey = null) {
  let companyIds = query.companyIds
    ? String(query.companyIds).split(',').filter((x) => x && x !== 'ALL')
    : [];
  const isMainAdmin = auth?.isMainAdmin || auth?.isSuperAdmin;
  const companyAccess = auth?.companyAccess || [];

  if (!isMainAdmin) {
    let eligible = companyAccess;
    if (moduleKey) {
      eligible = eligible.filter((a) => (a.modulePermissions?.[moduleKey] || 'hide') !== 'hide');
    }
    const allowedSet = new Set(eligible.map((a) => a.companyId));
    companyIds = companyIds.length > 0 ? companyIds.filter((id) => allowedSet.has(id)) : [...allowedSet];
  }

  const firmIds = query.firmIds
    ? String(query.firmIds).split(',').filter((x) => x && x !== 'ALL')
    : [];

  // Map per-company firm restrictions: { [companyId]: Set(firmIds) | null }
  const allowedFirmsByCompany = {};
  if (!isMainAdmin) {
    for (const acc of companyAccess) {
      if (Array.isArray(acc.firmIds) && acc.firmIds.length > 0) {
        allowedFirmsByCompany[acc.companyId] = new Set(acc.firmIds);
      }
    }
  }

  const fy = query.fy || '2026-27';
  const startDate = query.startDate || '';
  const endDate = query.endDate || '';
  return { companyIds, firmIds, allowedFirmsByCompany, fy, startDate, endDate };
}

function expandGroupCompanyIds(selectedIds, allCompanies, allowedCompanyIds, isMainAdmin) {
  if (!selectedIds || selectedIds.length === 0) return selectedIds;
  const childrenByParent = {};
  for (const c of allCompanies) {
    if (c.parentCompanyId) {
      if (!childrenByParent[c.parentCompanyId]) childrenByParent[c.parentCompanyId] = [];
      childrenByParent[c.parentCompanyId].push(c.id);
    }
  }
  const expanded = new Set();
  const queue = [...selectedIds];
  while (queue.length > 0) {
    const id = queue.shift();
    if (expanded.has(id)) continue;
    expanded.add(id);
    for (const childId of (childrenByParent[id] || [])) {
      queue.push(childId);
    }
  }
  if (isMainAdmin) return [...expanded];
  const allowedSet = new Set(allowedCompanyIds);
  return [...expanded].filter((id) => allowedSet.has(id));
}

function filterByDateAndScope(rows, filters, dateProp, fyMap) {
  const fyId = filters.fy && filters.fy !== 'ALL' ? fyMap[filters.fy]?.id : null;
  const fyObj = filters.fy && filters.fy !== 'ALL' ? fyMap[filters.fy] : null;
  const fyStart = fyObj ? toDateStr(fyObj.startDate) : null;
  const fyEnd = fyObj ? toDateStr(fyObj.endDate) : null;

  return rows.filter((r) => {
    if (r.isDeleted) return false;
    if (filters.companyIds.length > 0 && !filters.companyIds.includes(r.companyId)) return false;
    const compFirmRestriction = filters.allowedFirmsByCompany?.[r.companyId];
    if (compFirmRestriction && (!r.firmId || !compFirmRestriction.has(r.firmId))) return false;
    // Strict firm filter: when user picks a specific firm, show ONLY that firm's data
    if (filters.firmIds.length > 0 && !filters.firmIds.includes(r.firmId)) return false;

    const dt = toDateStr(r[dateProp]);
    if (fyId && r.financialYearId) {
      if (r.financialYearId !== fyId) return false;
    } else if (fyStart && fyEnd && dt) {
      if (dt < fyStart || dt > fyEnd) return false;
    }

    if (filters.startDate && dt && dt < filters.startDate) return false;
    if (filters.endDate && dt && dt > filters.endDate) return false;
    return true;
  });
}

async function loadBaseDatasets(filters, auth = null) {
  const db = getDb();
  const [companies, firms, financialYears, parties, purchaseBills, salesBills, payments, productionEntries, employees, payrollEntries, sources, worksheets, excelSources] = await Promise.all([
    db.company.findMany(),
    db.firm.findMany(),
    db.financialYear.findMany(),
    db.party.findMany(),
    db.purchaseBill.findMany({ where: { isDeleted: false } }),
    db.salesBill.findMany({ where: { isDeleted: false } }),
    db.payment.findMany({ where: { isDeleted: false } }),
    db.productionEntry.findMany({ where: { isDeleted: false } }),
    db.employee.findMany(),
    db.payrollEntry.findMany({ where: { isDeleted: false } }),
    db.googleDataSource.findMany(),
    db.worksheet.findMany(),
    db.excelConnection ? db.excelConnection.findMany() : Promise.resolve([])
  ]);

  if (filters.companyIds && filters.companyIds.length > 0) {
    filters.companyIds = expandGroupCompanyIds(
      filters.companyIds,
      companies,
      auth?.allowedCompanyIds || [],
      auth ? (auth.isMainAdmin || auth.isSuperAdmin) : true
    );
  }

  const compMap = Object.fromEntries(companies.map((c) => [c.id, c]));
  const firmMap = Object.fromEntries(firms.map((f) => [f.id, f]));
  const fyMap = Object.fromEntries(financialYears.map((f) => [f.code, f]));
  const partyMap = Object.fromEntries(parties.map((p) => [`${p.companyId}__${p.name}`, p]));
  const empMap = Object.fromEntries(employees.map((e) => [e.id, e]));

  return {
    companies, firms, financialYears, parties,
    purchaseBills, salesBills, payments, productionEntries, employees, payrollEntries,
    sources, worksheets, excelSources,
    compMap, firmMap, fyMap, partyMap, empMap
  };
}

function mapPurchaseToTx(b, compMap, firmMap) {
  return {
    id: b.id,
    bill_number: b.billNumber,
    transaction_date: toDateStr(b.billDate),
    due_date: toDateStr(b.dueDate || b.billDate),
    company_id: b.companyId,
    company_name: compMap[b.companyId]?.name || '',
    company_code: compMap[b.companyId]?.code || '',
    firm_id: b.firmId,
    firm_name: firmMap[b.firmId]?.name || '',
    firm_gstin: firmMap[b.firmId]?.gstin || '',
    firm_address: firmMap[b.firmId]?.address || firmMap[b.firmId]?.location || '',
    party_name: b.partyName,
    party_gstin: b.partyGstin || '',
    party_state: b.partyState || '',
    hsn_code: b.hsnCode || '5208',
    supply_type: b.supplyType || 'IntraState',
    gst_rate: Number(b.gstRate || 5),
    cgst_amount: Number(b.cgstAmount || 0),
    sgst_amount: Number(b.sgstAmount || 0),
    igst_amount: Number(b.igstAmount || 0),
    transaction_type: 'Purchase',
    quality_name: b.qualityName,
    quantity: Number(b.quantity || 0),
    unit: b.unit || 'Mtrs',
    rate: Number(b.rate || 0),
    taxable_amount: Number(b.taxableAmount || 0),
    gst_amount: Number(b.gstAmount || 0),
    total_amount: Number(b.totalAmount || 0),
    paid_amount: Number(b.paidAmount || 0),
    pending_amount: Number(b.pendingAmount || 0),
    status: b.status
  };
}

function mapSalesToTx(b, compMap, firmMap) {
  return {
    id: b.id,
    bill_number: b.billNumber,
    transaction_date: toDateStr(b.billDate),
    due_date: toDateStr(b.dueDate || b.billDate),
    company_id: b.companyId,
    company_name: compMap[b.companyId]?.name || '',
    company_code: compMap[b.companyId]?.code || '',
    firm_id: b.firmId,
    firm_name: firmMap[b.firmId]?.name || '',
    firm_gstin: firmMap[b.firmId]?.gstin || '',
    firm_address: firmMap[b.firmId]?.address || firmMap[b.firmId]?.location || '',
    party_name: b.partyName,
    party_gstin: b.partyGstin || '',
    party_state: b.partyState || '',
    hsn_code: b.hsnCode || '5407',
    supply_type: b.supplyType || 'IntraState',
    gst_rate: Number(b.gstRate || 5),
    cgst_amount: Number(b.cgstAmount || 0),
    sgst_amount: Number(b.sgstAmount || 0),
    igst_amount: Number(b.igstAmount || 0),
    transaction_type: 'Sales',
    quality_name: b.qualityName,
    quantity: Number(b.quantity || 0),
    unit: b.unit || 'Mtrs',
    rate: Number(b.rate || 0),
    taxable_amount: Number(b.taxableAmount || 0),
    gst_amount: Number(b.gstAmount || 0),
    total_amount: Number(b.totalAmount || 0),
    paid_amount: Number(b.receivedAmount || 0),
    pending_amount: Number(b.pendingAmount || 0),
    status: b.status
  };
}

async function getOverviewData(query, auth) {
  const filters = parseFilters(query, auth, 'dashboard');
  const ds = await loadBaseDatasets(filters, auth);

  const purchases = filterByDateAndScope(ds.purchaseBills, filters, 'billDate', ds.fyMap);
  const sales = filterByDateAndScope(ds.salesBills, filters, 'billDate', ds.fyMap);
  const prod = filterByDateAndScope(ds.productionEntries, filters, 'logDate', ds.fyMap);

  const prevFy = getPrevFyCode(filters.fy);
  const prevFilters = prevFy ? { ...filters, fy: prevFy, startDate: '', endDate: '' } : null;
  const prevPurchases = prevFilters ? filterByDateAndScope(ds.purchaseBills, prevFilters, 'billDate', ds.fyMap) : [];
  const prevSales = prevFilters ? filterByDateAndScope(ds.salesBills, prevFilters, 'billDate', ds.fyMap) : [];

  const sum = (arr, fn) => arr.reduce((a, b) => a + Number(fn(b) || 0), 0);

  const totalPurchase = sum(purchases, (b) => b.totalAmount);
  const totalSales = sum(sales, (b) => b.totalAmount);
  const totalReceived = sum(sales, (b) => b.receivedAmount);
  const totalOutstanding = sum(sales, (b) => b.pendingAmount);
  const totalPayable = sum(purchases, (b) => b.pendingAmount);

  const prevPurchaseAmt = sum(prevPurchases, (b) => b.totalAmount);
  const prevSalesAmt = sum(prevSales, (b) => b.totalAmount);
  const prevReceivedAmt = sum(prevSales, (b) => b.receivedAmount);
  const prevOutstandingAmt = sum(prevSales, (b) => b.pendingAmount);

  const months = getFyMonths(filters.fy);
  const monthlySeries = months.map((ym) => {
    const mPur = purchases.filter((b) => toDateStr(b.billDate).startsWith(ym));
    const mSal = sales.filter((b) => toDateStr(b.billDate).startsWith(ym));
    const mProd = prod.filter((p) => toDateStr(p.logDate).startsWith(ym));
    return {
      month: ym,
      label: formatMonthLabel(ym),
      purchase: sum(mPur, (b) => b.totalAmount),
      sales: sum(mSal, (b) => b.totalAmount),
      production: sum(mProd, (p) => p.actualQty),
      targetProduction: sum(mProd, (p) => p.targetQty)
    };
  });

  const visibleCompanies = filters.companyIds.length > 0
    ? ds.companies.filter((c) => filters.companyIds.includes(c.id))
    : ds.companies;

  const companyPerformance = visibleCompanies.map((c) => {
    const cSales = sales.filter((b) => b.companyId === c.id);
    const cPurchases = purchases.filter((b) => b.companyId === c.id);
    return {
      company_id: c.id,
      code: c.code,
      name: c.name,
      sales: sum(cSales, (b) => b.totalAmount),
      purchase: sum(cPurchases, (b) => b.totalAmount),
      received: sum(cSales, (b) => b.receivedAmount),
      outstanding: sum(cSales, (b) => b.pendingAmount)
    };
  }).sort((a, b) => b.sales - a.sales);

  const recentTransactions = [
    ...purchases.map((b) => mapPurchaseToTx(b, ds.compMap, ds.firmMap)),
    ...sales.map((b) => mapSalesToTx(b, ds.compMap, ds.firmMap))
  ].sort((a, b) => b.transaction_date.localeCompare(a.transaction_date));

  const allSources = [
    ...ds.sources.filter((s) => filters.companyIds.length === 0 || filters.companyIds.includes(s.companyId)),
    ...ds.excelSources.filter((s) => filters.companyIds.length === 0 || filters.companyIds.includes(s.companyId))
  ];
  const lastSyncDates = allSources.filter((s) => s.lastSyncAt || s.last_sync_at).map((s) => toDateStr(s.lastSyncAt || s.last_sync_at) ? new Date(s.lastSyncAt || s.last_sync_at).toISOString() : '').filter(Boolean).sort().reverse();
  const nextSyncDates = allSources.filter((s) => s.nextSyncAt).map((s) => new Date(s.nextSyncAt).toISOString()).sort();

  const visibleWs = ds.worksheets.filter((w) => filters.companyIds.length === 0 || filters.companyIds.includes(w.companyId));
  const totalImportedRecords = visibleWs.reduce((acc, w) => acc + (w.rowCount || 0), 0)
    + ds.excelSources.reduce((acc, e) => acc + (e.total_records || 0), 0);

  return {
    kpis: {
      totalPurchase: { value: totalPurchase, changePct: prevPurchases.length ? calcDeltaPct(totalPurchase, prevPurchaseAmt) : null, count: purchases.length },
      totalSales: { value: totalSales, changePct: prevSales.length ? calcDeltaPct(totalSales, prevSalesAmt) : null, count: sales.length },
      totalReceived: {
        value: totalReceived,
        changePct: prevSales.length ? calcDeltaPct(totalReceived, prevReceivedAmt) : null,
        collectionRatio: totalSales ? Number(((totalReceived / totalSales) * 100).toFixed(1)) : 0
      },
      totalOutstanding: {
        value: totalOutstanding,
        changePct: prevSales.length ? calcDeltaPct(totalOutstanding, prevOutstandingAmt) : null,
        payable: totalPayable
      }
    },
    charts: {
      monthlyPurchaseVsSales: monthlySeries,
      financialOverview: [
        { name: 'Sales', value: totalSales },
        { name: 'Purchase', value: totalPurchase },
        { name: 'Received', value: totalReceived },
        { name: 'Outstanding', value: totalOutstanding }
      ],
      companyPerformance,
      monthlyProduction: monthlySeries
    },
    syncStatus: {
      totalConnections: allSources.length,
      connectedCount: allSources.filter((s) => s.status === 'Connected').length,
      syncingCount: allSources.filter((s) => s.status === 'Syncing').length,
      failedCount: allSources.filter((s) => s.status === 'Failed').length,
      lastSuccessfulSync: lastSyncDates[0] || null,
      nextScheduledSync: nextSyncDates[0] || null,
      totalImportedRecords
    },
    recentTransactions
  };
}

async function getPurchaseOrSalesData(query, auth, mode = 'Purchase') {
  const filters = parseFilters(query, auth, mode === 'Purchase' ? 'purchase' : 'sales');
  const ds = await loadBaseDatasets(filters, auth);

  const rawBills = mode === 'Purchase'
    ? filterByDateAndScope(ds.purchaseBills, filters, 'billDate', ds.fyMap).map((b) => mapPurchaseToTx(b, ds.compMap, ds.firmMap))
    : filterByDateAndScope(ds.salesBills, filters, 'billDate', ds.fyMap).map((b) => mapSalesToTx(b, ds.compMap, ds.firmMap));

  const sum = (arr, fn) => arr.reduce((a, b) => a + Number(fn(b) || 0), 0);
  const months = getFyMonths(filters.fy);

  const monthlyTrend = months.map((ym) => {
    const rows = rawBills.filter((b) => b.transaction_date.startsWith(ym));
    return {
      month: ym,
      label: formatMonthLabel(ym),
      amount: sum(rows, (r) => r.total_amount),
      quantity: sum(rows, (r) => r.quantity),
      paid: sum(rows, (r) => r.paid_amount)
    };
  });

  const partyAgg = {};
  const qualityAgg = {};
  for (const b of rawBills) {
    if (!partyAgg[b.party_name]) partyAgg[b.party_name] = { party_name: b.party_name, bills: 0, quantity: 0, amount: 0, paid: 0, pending: 0 };
    const p = partyAgg[b.party_name];
    p.bills += 1; p.quantity += b.quantity; p.amount += b.total_amount; p.paid += b.paid_amount; p.pending += b.pending_amount;

    if (!qualityAgg[b.quality_name]) qualityAgg[b.quality_name] = { quality_name: b.quality_name, unit: b.unit, bills: 0, quantity: 0, amount: 0 };
    const q = qualityAgg[b.quality_name];
    q.bills += 1; q.quantity += b.quantity; q.amount += b.total_amount;
  }

  return {
    kpis: {
      billCount: rawBills.length,
      totalQuantity: sum(rawBills, (b) => b.quantity),
      totalAmount: sum(rawBills, (b) => b.total_amount),
      paidAmount: sum(rawBills, (b) => b.paid_amount),
      pendingAmount: sum(rawBills, (b) => b.pending_amount)
    },
    monthlyTrend,
    partyWise: Object.values(partyAgg).sort((a, b) => b.amount - a.amount),
    qualityWise: Object.values(qualityAgg).map((q) => ({ ...q, avgRate: q.quantity ? Math.round(q.amount / q.quantity) : 0 })).sort((a, b) => b.amount - a.amount),
    bills: rawBills.sort((a, b) => b.transaction_date.localeCompare(a.transaction_date))
  };
}

async function getOutstandingData(query, auth) {
  const filters = parseFilters(query, auth, 'outstanding');
  const ds = await loadBaseDatasets(filters, auth);
  const annualRateOverride = query.interestRate ? Number(query.interestRate) : null;
  const refDate = new Date();

  const openPurchases = filterByDateAndScope(ds.purchaseBills, filters, 'billDate', ds.fyMap)
    .map((b) => mapPurchaseToTx(b, ds.compMap, ds.firmMap))
    .filter((b) => b.pending_amount > 0);

  const openSales = filterByDateAndScope(ds.salesBills, filters, 'billDate', ds.fyMap)
    .map((b) => mapSalesToTx(b, ds.compMap, ds.firmMap))
    .filter((b) => b.pending_amount > 0);

  const enriched = [...openSales, ...openPurchases].map((t) => {
    const due = new Date(`${t.due_date || t.transaction_date}T00:00:00Z`);
    const overdueDays = Math.max(0, Math.floor((refDate - due) / 86400000));
    const partyObj = ds.partyMap[`${t.company_id}__${t.party_name}`];
    const rate = annualRateOverride ?? Number(partyObj?.interestRate || 15);
    const interestAmount = overdueDays > 0 ? Math.round((t.pending_amount * (rate / 100) * overdueDays) / 365) : 0;

    let bucket = 'Current / 0-30d';
    if (overdueDays > 90) bucket = '90+ Days';
    else if (overdueDays > 60) bucket = '61-90 Days';
    else if (overdueDays > 30) bucket = '31-60 Days';

    return { ...t, overdue_days: overdueDays, interest_rate: rate, interest_amount: interestAmount, aging_bucket: bucket };
  });

  const receivables = enriched.filter((t) => t.transaction_type === 'Sales');
  const payables = enriched.filter((t) => t.transaction_type === 'Purchase');

  const buckets = ['Current / 0-30d', '31-60 Days', '61-90 Days', '90+ Days'];
  const agingAnalysis = buckets.map((b) => ({
    bucket: b,
    receivable: receivables.filter((r) => r.aging_bucket === b).reduce((s, r) => s + r.pending_amount, 0),
    payable: payables.filter((r) => r.aging_bucket === b).reduce((s, r) => s + r.pending_amount, 0)
  }));

  const ledgerMap = {};
  for (const t of enriched) {
    const key = `${t.party_name}__${t.transaction_type}`;
    if (!ledgerMap[key]) {
      ledgerMap[key] = {
        party_name: t.party_name,
        ledger_type: t.transaction_type === 'Sales' ? 'Receivable' : 'Payable',
        bill_count: 0, total_billed: 0, total_paid: 0, pending_amount: 0, max_overdue_days: 0, accrued_interest: 0
      };
    }
    const r = ledgerMap[key];
    r.bill_count += 1;
    r.total_billed += t.total_amount;
    r.total_paid += t.paid_amount;
    r.pending_amount += t.pending_amount;
    r.max_overdue_days = Math.max(r.max_overdue_days, t.overdue_days);
    r.accrued_interest += t.interest_amount;
  }

  const totalReceivables = receivables.reduce((s, r) => s + r.pending_amount, 0);
  const totalPayables = payables.reduce((s, r) => s + r.pending_amount, 0);

  return {
    kpis: {
      totalReceivables,
      totalPayables,
      netPosition: totalReceivables - totalPayables,
      totalInterestReceivable: receivables.reduce((s, r) => s + r.interest_amount, 0),
      overdue90Plus: receivables.filter((r) => r.overdue_days > 90).reduce((s, r) => s + r.pending_amount, 0)
    },
    agingAnalysis,
    partyLedger: Object.values(ledgerMap).sort((a, b) => b.pending_amount - a.pending_amount),
    billWise: enriched.sort((a, b) => b.overdue_days - a.overdue_days)
  };
}

async function getProductionData(query, auth) {
  const filters = parseFilters(query, auth, 'production');
  const ds = await loadBaseDatasets(filters, auth);
  const logs = filterByDateAndScope(ds.productionEntries, filters, 'logDate', ds.fyMap);

  const totalActual = logs.reduce((s, l) => s + Number(l.actualQty || 0), 0);
  const totalTarget = logs.reduce((s, l) => s + Number(l.targetQty || 0), 0);
  const avgEfficiency = logs.length ? Number((logs.reduce((s, l) => s + Number(l.efficiencyPct || 0), 0) / logs.length).toFixed(1)) : 0;

  const months = getFyMonths(filters.fy);
  const monthlyTrend = months.map((ym) => {
    const mLogs = logs.filter((l) => toDateStr(l.logDate).startsWith(ym));
    return {
      month: ym,
      label: formatMonthLabel(ym),
      target: mLogs.reduce((s, l) => s + Number(l.targetQty || 0), 0),
      actual: mLogs.reduce((s, l) => s + Number(l.actualQty || 0), 0),
      efficiency: mLogs.length ? Number((mLogs.reduce((s, l) => s + Number(l.efficiencyPct || 0), 0) / mLogs.length).toFixed(1)) : 0
    };
  });

  const machineMap = {};
  const qMap = {};
  for (const l of logs) {
    if (!machineMap[l.machineCode]) {
      machineMap[l.machineCode] = {
        machine_code: l.machineCode,
        machine_type: l.machineType,
        company_name: ds.compMap[l.companyId]?.name || '',
        unit: l.unit,
        target_qty: 0, actual_qty: 0, effSum: 0, count: 0
      };
    }
    const m = machineMap[l.machineCode];
    m.target_qty += Number(l.targetQty || 0);
    m.actual_qty += Number(l.actualQty || 0);
    m.effSum += Number(l.efficiencyPct || 0);
    m.count += 1;

    if (!qMap[l.qualityName]) qMap[l.qualityName] = { quality_name: l.qualityName, unit: l.unit, target_qty: 0, actual_qty: 0, effSum: 0, count: 0 };
    qMap[l.qualityName].target_qty += Number(l.targetQty || 0);
    qMap[l.qualityName].actual_qty += Number(l.actualQty || 0);
    qMap[l.qualityName].effSum += Number(l.efficiencyPct || 0);
    qMap[l.qualityName].count += 1;
  }

  const enrichedLogs = logs.map((l) => ({
    id: l.id,
    log_date: toDateStr(l.logDate),
    company_id: l.companyId,
    company_name: ds.compMap[l.companyId]?.name || '',
    firm_id: l.firmId,
    firm_name: ds.firmMap[l.firmId]?.name || '',
    machine_code: l.machineCode,
    machine_type: l.machineType,
    quality_name: l.qualityName,
    target_qty: Number(l.targetQty || 0),
    actual_qty: Number(l.actualQty || 0),
    unit: l.unit || 'Mtrs',
    efficiency_pct: Number(l.efficiencyPct || 0),
    shift: l.shift || 'Day/Night'
  })).sort((a, b) => b.log_date.localeCompare(a.log_date));

  return {
    kpis: {
      totalProduction: totalActual,
      totalTarget,
      achievementPct: totalTarget ? Number(((totalActual / totalTarget) * 100).toFixed(1)) : 0,
      avgEfficiency,
      activeMachines: Object.keys(machineMap).length
    },
    monthlyTrend,
    machineWise: Object.values(machineMap).map((m) => ({ ...m, efficiency_pct: Number((m.effSum / m.count).toFixed(1)) })).sort((a, b) => b.actual_qty - a.actual_qty),
    qualityWise: Object.values(qMap).map((q) => ({ ...q, efficiency_pct: Number((q.effSum / q.count).toFixed(1)) })).sort((a, b) => b.actual_qty - a.actual_qty),
    logs: enrichedLogs
  };
}

async function getFinancialReportsData(query, auth) {
  const filters = parseFilters(query, auth, 'financials');
  const ds = await loadBaseDatasets(filters, auth);
  const db = getDb();
  const vouchers = (await db.voucher.findMany()).filter((v) => !v.isDeleted);

  const purchases = filterByDateAndScope(ds.purchaseBills, filters, 'billDate', ds.fyMap);
  const sales = filterByDateAndScope(ds.salesBills, filters, 'billDate', ds.fyMap);
  const payments = filterByDateAndScope(ds.payments, filters, 'paymentDate', ds.fyMap);
  const payroll = ds.payrollEntries.filter((p) => !p.isDeleted && (filters.companyIds.length === 0 || filters.companyIds.includes(p.companyId)));
  const expVouchers = vouchers.filter((v) => {
    if (v.voucherType !== 'Expense') return false;
    if (filters.companyIds.length > 0 && !filters.companyIds.includes(v.companyId)) return false;
    if (filters.firmIds.length > 0 && !filters.firmIds.includes(v.firmId)) return false;
    const dt = toDateStr(v.voucherDate);
    if (filters.startDate && dt < filters.startDate) return false;
    if (filters.endDate && dt > filters.endDate) return false;
    return true;
  });

  const sum = (arr, fn) => arr.reduce((a, b) => a + Number(fn(b) || 0), 0);
  const salesRevenue = sum(sales, (b) => b.taxableAmount || b.totalAmount);
  const cogsPurchase = sum(purchases, (b) => b.taxableAmount || b.totalAmount);
  const operatingExpenses = sum(expVouchers, (v) => v.amount);
  const payrollCost = sum(payroll, (p) => p.netSalary);
  const totalExpenditure = cogsPurchase + operatingExpenses + payrollCost;
  const netProfit = salesRevenue - totalExpenditure;

  const totalInflow = sum(sales, (b) => b.receivedAmount) + sum(payments.filter((p) => p.paymentType === 'Receipt'), (p) => p.amount);
  const totalOutflow = sum(purchases, (b) => b.paidAmount) + sum(payments.filter((p) => p.paymentType === 'Payout'), (p) => p.amount) + operatingExpenses + sum(payroll, (p) => p.paidAmount);

  const months = getFyMonths(filters.fy);
  const cashFlowTrend = months.map((ym) => {
    const mSal = sales.filter((b) => toDateStr(b.billDate).startsWith(ym));
    const mPur = purchases.filter((b) => toDateStr(b.billDate).startsWith(ym));
    const mExp = expVouchers.filter((v) => toDateStr(v.voucherDate).startsWith(ym));
    const inflow = sum(mSal, (b) => b.receivedAmount);
    const outflow = sum(mPur, (b) => b.paidAmount) + sum(mExp, (v) => v.amount);
    return { month: ym, label: formatMonthLabel(ym), inflow, outflow, netCashFlow: inflow - outflow };
  });

  const expByCat = {};
  for (const v of expVouchers) {
    const cat = v.category || 'Operating Expense';
    expByCat[cat] = (expByCat[cat] || 0) + Number(v.amount || 0);
  }

  const outstanding = await getOutstandingData(query, auth);

  return {
    summary: {
      salesRevenue,
      otherIncome: 0,
      totalIncome: salesRevenue,
      cogsPurchase,
      operatingExpenses,
      payrollCost,
      totalExpenditure,
      grossProfit: salesRevenue - cogsPurchase,
      netProfit,
      netMarginPct: salesRevenue ? Number(((netProfit / salesRevenue) * 100).toFixed(1)) : 0,
      totalInflow,
      totalOutflow,
      netCashFlow: totalInflow - totalOutflow,
      receivables: outstanding.kpis.totalReceivables,
      payables: outstanding.kpis.totalPayables,
      interestReceivable: outstanding.kpis.totalInterestReceivable,
      interestExpense: expByCat['Interest Expense'] || 0
    },
    cashFlowTrend,
    expenseBreakdown: [
      { category: 'Raw Material & Yarn Purchases', amount: cogsPurchase },
      { category: 'Employee Payroll', amount: payrollCost },
      ...Object.entries(expByCat).map(([category, amount]) => ({ category, amount }))
    ].filter((e) => e.amount > 0),
    profitAndLoss: [
      { head: 'Revenue from Sales (Taxable)', type: 'Income', amount: salesRevenue },
      { head: 'Raw Material & Yarn Purchases', type: 'Expense', amount: cogsPurchase },
      { head: 'Factory & Operating Expenses (Vouchers)', type: 'Expense', amount: operatingExpenses },
      { head: 'Employee Salaries & Wages', type: 'Expense', amount: payrollCost },
      { head: 'Net Profit / (Loss)', type: 'Summary', amount: netProfit }
    ]
  };
}

async function getPayrollData(query, auth) {
  const filters = parseFilters(query, auth, 'payroll');
  const ds = await loadBaseDatasets(filters, auth);

  const employees = ds.employees.filter((e) => filters.companyIds.length === 0 || filters.companyIds.includes(e.companyId));
  const records = ds.payrollEntries
    .filter((r) => !r.isDeleted && (filters.companyIds.length === 0 || filters.companyIds.includes(r.companyId)))
    .map((r) => {
      const emp = ds.empMap[r.employeeId];
      return {
        ...r,
        emp_code: emp?.empCode || '',
        employee_name: emp?.name || 'Employee',
        department: emp?.department || 'General',
        company_name: ds.compMap[r.companyId]?.name || '',
        payroll_month: r.payrollMonth,
        gross_salary: Number(r.grossSalary || 0),
        net_salary: Number(r.netSalary || 0),
        paid_amount: Number(r.paidAmount || 0),
        pending_amount: Number(r.pendingAmount || 0)
      };
    });

  const latestMonth = records.map((r) => r.payroll_month).sort().reverse()[0] || new Date().toISOString().slice(0, 7);
  const latest = records.filter((r) => r.payroll_month === latestMonth);
  const deptMap = {};
  for (const r of latest) {
    if (!deptMap[r.department]) deptMap[r.department] = { department: r.department, headcount: 0, net_salary: 0, paid_amount: 0, pending_amount: 0 };
    deptMap[r.department].headcount += 1;
    deptMap[r.department].net_salary += r.net_salary;
    deptMap[r.department].paid_amount += r.paid_amount;
    deptMap[r.department].pending_amount += r.pending_amount;
  }

  return {
    latestMonth,
    kpis: {
      totalEmployees: employees.length,
      monthlyPayroll: latest.reduce((s, r) => s + r.net_salary, 0),
      salaryPaid: latest.reduce((s, r) => s + r.paid_amount, 0),
      salaryPending: latest.reduce((s, r) => s + r.pending_amount, 0)
    },
    departmentWise: Object.values(deptMap).sort((a, b) => b.net_salary - a.net_salary),
    salaryReports: records.sort((a, b) => b.payroll_month.localeCompare(a.payroll_month))
  };
}

async function getComparisonData(query, auth) {
  const filters = parseFilters(query, auth, 'comparison');
  const ds = await loadBaseDatasets(filters, auth);
  const targetCompanies = filters.companyIds.length > 0
    ? ds.companies.filter((c) => filters.companyIds.includes(c.id))
    : ds.companies;

  const rows = targetCompanies.map((c) => {
    const cf = { ...filters, companyIds: [c.id] };
    const sal = filterByDateAndScope(ds.salesBills, cf, 'billDate', ds.fyMap);
    const pur = filterByDateAndScope(ds.purchaseBills, cf, 'billDate', ds.fyMap);
    const prd = filterByDateAndScope(ds.productionEntries, cf, 'logDate', ds.fyMap);

    const salesAmt = sal.reduce((s, b) => s + Number(b.totalAmount || 0), 0);
    const purchaseAmt = pur.reduce((s, b) => s + Number(b.totalAmount || 0), 0);
    const receivedAmt = sal.reduce((s, b) => s + Number(b.receivedAmount || 0), 0);
    const outstandingAmt = sal.reduce((s, b) => s + Number(b.pendingAmount || 0), 0);
    const productionQty = prd.reduce((s, p) => s + Number(p.actualQty || 0), 0);
    const efficiency = prd.length ? Number((prd.reduce((s, p) => s + Number(p.efficiencyPct || 0), 0) / prd.length).toFixed(1)) : 0;

    return {
      company_id: c.id,
      code: c.code,
      name: c.name,
      city: c.city,
      sales: salesAmt,
      purchase: purchaseAmt,
      received: receivedAmt,
      outstanding: outstandingAmt,
      production: productionQty,
      efficiency,
      estProfit: Math.round(salesAmt - purchaseAmt)
    };
  });

  return { companies: rows };
}

module.exports = {
  getOverviewData,
  getPurchaseOrSalesData,
  getOutstandingData,
  getProductionData,
  getFinancialReportsData,
  getPayrollData,
  getComparisonData,
  parseFilters,
  expandGroupCompanyIds,
  loadBaseDatasets,
  filterByDateAndScope,
  mapPurchaseToTx,
  mapSalesToTx
};
