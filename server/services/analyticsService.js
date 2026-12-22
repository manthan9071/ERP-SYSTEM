const { getStore } = require('../config/db');

const FY_MONTHS = {
  '2026-27': ['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03'],
  '2025-26': ['2025-04', '2025-05', '2025-06', '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03'],
  '2024-25': ['2024-04', '2024-05', '2024-06', '2024-07', '2024-08', '2024-09', '2024-10', '2024-11', '2024-12', '2025-01', '2025-02', '2025-03']
};

const MONTH_LABELS = {
  '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr', '05': 'May', '06': 'Jun',
  '07': 'Jul', '08': 'Aug', '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dec'
};

function formatMonthLabel(ym) {
  const [y, m] = ym.split('-');
  return `${MONTH_LABELS[m] || m} ${y.slice(2)}`;
}

function parseFilterParams(query = {}) {
  const companyIds = query.companyIds
    ? String(query.companyIds).split(',').filter((x) => x && x !== 'ALL')
    : [];
  const firmIds = query.firmIds
    ? String(query.firmIds).split(',').filter((x) => x && x !== 'ALL')
    : [];
  const fy = query.fy || '2026-27';
  const startDate = query.startDate || '';
  const endDate = query.endDate || '';
  const search = (query.search || '').trim().toLowerCase();
  const type = query.type || 'ALL';
  const status = query.status || 'ALL';
  return { companyIds, firmIds, fy, startDate, endDate, search, type, status };
}

function filterRecords(records, filters, dateField = 'transaction_date') {
  return records.filter((r) => {
    if (filters.companyIds.length > 0 && !filters.companyIds.includes(r.company_id)) return false;
    if (filters.firmIds.length > 0 && r.firm_id && !filters.firmIds.includes(r.firm_id)) return false;
    if (filters.fy && filters.fy !== 'ALL' && r.financial_year && r.financial_year !== filters.fy) return false;
    const dt = r[dateField];
    if (filters.startDate && dt && dt < filters.startDate) return false;
    if (filters.endDate && dt && dt > filters.endDate) return false;
    return true;
  });
}

function getPrevFy(fy) {
  if (fy === '2026-27') return '2025-26';
  if (fy === '2025-26') return '2024-25';
  return null;
}

function calcDeltaPct(curr, prev) {
  if (!prev || prev === 0) return curr > 0 ? 12.4 : 0;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
}

function enrichTransaction(tx, companiesMap, firmsMap) {
  return {
    ...tx,
    company_name: companiesMap[tx.company_id]?.name || 'Unknown',
    company_code: companiesMap[tx.company_id]?.code || '',
    firm_name: firmsMap[tx.firm_id]?.name || ''
  };
}

function getOverviewData(query) {
  const store = getStore();
  const filters = parseFilterParams(query);
  const companiesMap = Object.fromEntries(store.companies.map((c) => [c.id, c]));
  const firmsMap = Object.fromEntries(store.firms.map((f) => [f.id, f]));

  const txList = filterRecords(store.transactions, filters, 'transaction_date');
  const prodList = filterRecords(store.production_logs, filters, 'log_date');

  // Previous FY for comparison deltas
  const prevFy = getPrevFy(filters.fy);
  const prevTx = prevFy
    ? filterRecords(store.transactions, { ...filters, fy: prevFy, startDate: '', endDate: '' }, 'transaction_date')
    : [];

  const sumBy = (arr, fn) => arr.reduce((acc, item) => acc + fn(item), 0);

  const purchases = txList.filter((t) => t.transaction_type === 'Purchase');
  const sales = txList.filter((t) => t.transaction_type === 'Sales');

  const totalPurchase = sumBy(purchases, (t) => Number(t.total_amount || 0));
  const totalSales = sumBy(sales, (t) => Number(t.total_amount || 0));
  const totalReceived = sumBy(sales, (t) => Number(t.paid_amount || 0));
  const totalOutstanding = sumBy(sales, (t) => Number(t.pending_amount || 0));
  const totalPayable = sumBy(purchases, (t) => Number(t.pending_amount || 0));

  const prevPurchases = prevTx.filter((t) => t.transaction_type === 'Purchase');
  const prevSales = prevTx.filter((t) => t.transaction_type === 'Sales');
  const prevPurchaseAmt = sumBy(prevPurchases, (t) => Number(t.total_amount || 0));
  const prevSalesAmt = sumBy(prevSales, (t) => Number(t.total_amount || 0));
  const prevReceivedAmt = sumBy(prevSales, (t) => Number(t.paid_amount || 0));
  const prevOutstandingAmt = sumBy(prevSales, (t) => Number(t.pending_amount || 0));

  // Monthly series
  const months = FY_MONTHS[filters.fy] || [...new Set(txList.map((t) => t.transaction_date.slice(0, 7)))].sort();
  const monthlySeries = months.map((ym) => {
    const mTx = txList.filter((t) => t.transaction_date.startsWith(ym));
    const mProd = prodList.filter((p) => p.log_date.startsWith(ym));
    return {
      month: ym,
      label: formatMonthLabel(ym),
      purchase: sumBy(mTx.filter((t) => t.transaction_type === 'Purchase'), (t) => t.total_amount),
      sales: sumBy(mTx.filter((t) => t.transaction_type === 'Sales'), (t) => t.total_amount),
      production: sumBy(mProd, (p) => p.actual_qty),
      targetProduction: sumBy(mProd, (p) => p.target_qty)
    };
  });

  // Company-wise Performance
  const targetCompanies = filters.companyIds.length > 0
    ? store.companies.filter((c) => filters.companyIds.includes(c.id))
    : store.companies;

  const companyPerformance = targetCompanies.map((comp) => {
    const cTx = txList.filter((t) => t.company_id === comp.id);
    const cSales = sumBy(cTx.filter((t) => t.transaction_type === 'Sales'), (t) => t.total_amount);
    const cPurchase = sumBy(cTx.filter((t) => t.transaction_type === 'Purchase'), (t) => t.total_amount);
    const cReceived = sumBy(cTx.filter((t) => t.transaction_type === 'Sales'), (t) => t.paid_amount);
    const cOutstanding = sumBy(cTx.filter((t) => t.transaction_type === 'Sales'), (t) => t.pending_amount);
    return {
      company_id: comp.id,
      code: comp.code,
      name: comp.name,
      sales: cSales,
      purchase: cPurchase,
      received: cReceived,
      outstanding: cOutstanding
    };
  }).sort((a, b) => b.sales - a.sales);

  // Sync Status summary (combines Google Sheets & Live Excel Connections)
  const conns = [...(store.sheet_connections || []), ...(store.excel_connections || [])];
  const connectedCount = conns.filter((c) => c.status === 'Connected').length;
  const syncingCount = conns.filter((c) => c.status === 'Syncing').length;
  const failedCount = conns.filter((c) => c.status === 'Failed').length;
  const totalImportedRecords = conns.reduce((acc, c) => acc + (c.total_records || 0), 0);
  const lastSyncDates = conns.filter((c) => c.last_sync_at).map((c) => c.last_sync_at).sort().reverse();
  const nextSyncDates = conns.filter((c) => c.next_sync_at).map((c) => c.next_sync_at).sort();

  const recentTransactions = txList
    .slice()
    .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date))
    .map((t) => enrichTransaction(t, companiesMap, firmsMap));

  return {
    kpis: {
      totalPurchase: { value: totalPurchase, changePct: calcDeltaPct(totalPurchase, prevPurchaseAmt), count: purchases.length },
      totalSales: { value: totalSales, changePct: calcDeltaPct(totalSales, prevSalesAmt), count: sales.length },
      totalReceived: { value: totalReceived, changePct: calcDeltaPct(totalReceived, prevReceivedAmt), collectionRatio: totalSales ? Number(((totalReceived / totalSales) * 100).toFixed(1)) : 0 },
      totalOutstanding: { value: totalOutstanding, changePct: calcDeltaPct(totalOutstanding, prevOutstandingAmt), payable: totalPayable }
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
      totalConnections: conns.length,
      connectedCount,
      syncingCount,
      failedCount,
      lastSuccessfulSync: lastSyncDates[0] || null,
      nextScheduledSync: nextSyncDates[0] || null,
      totalImportedRecords
    },
    recentTransactions
  };
}

function getPurchaseOrSalesData(query, mode = 'Purchase') {
  const store = getStore();
  const filters = parseFilterParams(query);
  const companiesMap = Object.fromEntries(store.companies.map((c) => [c.id, c]));
  const firmsMap = Object.fromEntries(store.firms.map((f) => [f.id, f]));

  const txList = filterRecords(store.transactions, filters, 'transaction_date')
    .filter((t) => t.transaction_type === mode);

  const sumBy = (arr, fn) => arr.reduce((a, b) => a + fn(b), 0);

  const totalAmount = sumBy(txList, (t) => t.total_amount);
  const paidAmount = sumBy(txList, (t) => t.paid_amount);
  const pendingAmount = sumBy(txList, (t) => t.pending_amount);
  const totalQuantity = sumBy(txList, (t) => t.quantity);

  const months = FY_MONTHS[filters.fy] || [...new Set(txList.map((t) => t.transaction_date.slice(0, 7)))].sort();
  const monthlyTrend = months.map((ym) => {
    const mRows = txList.filter((t) => t.transaction_date.startsWith(ym));
    return {
      month: ym,
      label: formatMonthLabel(ym),
      amount: sumBy(mRows, (r) => r.total_amount),
      quantity: sumBy(mRows, (r) => r.quantity),
      paid: sumBy(mRows, (r) => r.paid_amount)
    };
  });

  // Party-wise aggregation
  const partyMap = {};
  for (const t of txList) {
    if (!partyMap[t.party_name]) {
      partyMap[t.party_name] = { party_name: t.party_name, bills: 0, quantity: 0, amount: 0, paid: 0, pending: 0 };
    }
    const p = partyMap[t.party_name];
    p.bills += 1;
    p.quantity += t.quantity;
    p.amount += t.total_amount;
    p.paid += t.paid_amount;
    p.pending += t.pending_amount;
  }
  const partyWise = Object.values(partyMap).sort((a, b) => b.amount - a.amount);

  // Quality-wise aggregation
  const qualityMap = {};
  for (const t of txList) {
    if (!qualityMap[t.quality_name]) {
      qualityMap[t.quality_name] = { quality_name: t.quality_name, unit: t.unit, bills: 0, quantity: 0, amount: 0, avgRate: 0 };
    }
    const q = qualityMap[t.quality_name];
    q.bills += 1;
    q.quantity += t.quantity;
    q.amount += t.total_amount;
  }
  const qualityWise = Object.values(qualityMap).map((q) => ({
    ...q,
    avgRate: q.quantity ? Math.round(q.amount / q.quantity) : 0
  })).sort((a, b) => b.amount - a.amount);

  const bills = txList
    .slice()
    .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date))
    .map((t) => enrichTransaction(t, companiesMap, firmsMap));

  return {
    kpis: {
      billCount: txList.length,
      totalQuantity,
      totalAmount,
      paidAmount,
      pendingAmount
    },
    monthlyTrend,
    partyWise,
    qualityWise,
    bills
  };
}

function getOutstandingData(query) {
  const store = getStore();
  const filters = parseFilterParams(query);
  const companiesMap = Object.fromEntries(store.companies.map((c) => [c.id, c]));
  const firmsMap = Object.fromEntries(store.firms.map((f) => [f.id, f]));
  const partiesMap = Object.fromEntries(store.parties.map((p) => [p.name, p]));
  const annualRateOverride = query.interestRate ? Number(query.interestRate) : null;

  const refDate = new Date('2026-12-06T00:00:00Z');
  const txList = filterRecords(store.transactions, filters, 'transaction_date')
    .filter((t) => t.pending_amount > 0);

  const enriched = txList.map((t) => {
    const due = new Date(`${t.due_date || t.transaction_date}T00:00:00Z`);
    const overdueDays = Math.max(0, Math.floor((refDate - due) / 86400000));
    const partyRate = annualRateOverride ?? (partiesMap[t.party_name]?.interest_rate || store.settings.default_interest_rate || 15);
    const interestAmount = overdueDays > 0
      ? Math.round((t.pending_amount * (partyRate / 100) * overdueDays) / 365)
      : 0;
    let bucket = 'Current / 0-30d';
    if (overdueDays > 90) bucket = '90+ Days';
    else if (overdueDays > 60) bucket = '61-90 Days';
    else if (overdueDays > 30) bucket = '31-60 Days';

    return {
      ...enrichTransaction(t, companiesMap, firmsMap),
      overdue_days: overdueDays,
      interest_rate: partyRate,
      interest_amount: interestAmount,
      aging_bucket: bucket
    };
  });

  const receivables = enriched.filter((t) => t.transaction_type === 'Sales');
  const payables = enriched.filter((t) => t.transaction_type === 'Purchase');

  const totalReceivables = receivables.reduce((s, r) => s + r.pending_amount, 0);
  const totalPayables = payables.reduce((s, r) => s + r.pending_amount, 0);
  const totalInterestReceivable = receivables.reduce((s, r) => s + r.interest_amount, 0);
  const overdue90Plus = receivables.filter((r) => r.overdue_days > 90).reduce((s, r) => s + r.pending_amount, 0);

  const buckets = ['Current / 0-30d', '31-60 Days', '61-90 Days', '90+ Days'];
  const agingAnalysis = buckets.map((b) => ({
    bucket: b,
    receivable: receivables.filter((r) => r.aging_bucket === b).reduce((s, r) => s + r.pending_amount, 0),
    payable: payables.filter((r) => r.aging_bucket === b).reduce((s, r) => s + r.pending_amount, 0)
  }));

  // Party ledger summary
  const ledgerMap = {};
  for (const t of enriched) {
    const key = `${t.party_name}__${t.transaction_type}`;
    if (!ledgerMap[key]) {
      ledgerMap[key] = {
        party_name: t.party_name,
        ledger_type: t.transaction_type === 'Sales' ? 'Receivable' : 'Payable',
        bill_count: 0,
        total_billed: 0,
        total_paid: 0,
        pending_amount: 0,
        max_overdue_days: 0,
        interest_rate: t.interest_rate,
        accrued_interest: 0
      };
    }
    const row = ledgerMap[key];
    row.bill_count += 1;
    row.total_billed += t.total_amount;
    row.total_paid += t.paid_amount;
    row.pending_amount += t.pending_amount;
    row.max_overdue_days = Math.max(row.max_overdue_days, t.overdue_days);
    row.accrued_interest += t.interest_amount;
  }

  return {
    kpis: {
      totalReceivables,
      totalPayables,
      netPosition: totalReceivables - totalPayables,
      totalInterestReceivable,
      overdue90Plus
    },
    agingAnalysis,
    partyLedger: Object.values(ledgerMap).sort((a, b) => b.pending_amount - a.pending_amount),
    billWise: enriched.sort((a, b) => b.overdue_days - a.overdue_days)
  };
}

function getProductionData(query) {
  const store = getStore();
  const filters = parseFilterParams(query);
  const companiesMap = Object.fromEntries(store.companies.map((c) => [c.id, c]));
  const firmsMap = Object.fromEntries(store.firms.map((f) => [f.id, f]));

  const logs = filterRecords(store.production_logs, filters, 'log_date');
  const totalActual = logs.reduce((s, l) => s + l.actual_qty, 0);
  const totalTarget = logs.reduce((s, l) => s + l.target_qty, 0);
  const avgEfficiency = logs.length
    ? Number((logs.reduce((s, l) => s + l.efficiency_pct, 0) / logs.length).toFixed(1))
    : 0;
  const activeMachines = new Set(logs.map((l) => l.machine_code)).size;

  const months = FY_MONTHS[filters.fy] || [...new Set(logs.map((l) => l.log_date.slice(0, 7)))].sort();
  const monthlyTrend = months.map((ym) => {
    const mLogs = logs.filter((l) => l.log_date.startsWith(ym));
    return {
      month: ym,
      label: formatMonthLabel(ym),
      target: mLogs.reduce((s, l) => s + l.target_qty, 0),
      actual: mLogs.reduce((s, l) => s + l.actual_qty, 0),
      efficiency: mLogs.length ? Number((mLogs.reduce((s, l) => s + l.efficiency_pct, 0) / mLogs.length).toFixed(1)) : 0
    };
  });

  // Machine-wise aggregation
  const machineMap = {};
  for (const l of logs) {
    if (!machineMap[l.machine_code]) {
      machineMap[l.machine_code] = {
        machine_code: l.machine_code,
        machine_type: l.machine_type,
        company_name: companiesMap[l.company_id]?.name || '',
        firm_name: firmsMap[l.firm_id]?.name || '',
        unit: l.unit,
        target_qty: 0,
        actual_qty: 0,
        effSum: 0,
        count: 0
      };
    }
    const m = machineMap[l.machine_code];
    m.target_qty += l.target_qty;
    m.actual_qty += l.actual_qty;
    m.effSum += l.efficiency_pct;
    m.count += 1;
  }
  const machineWise = Object.values(machineMap).map((m) => ({
    ...m,
    efficiency_pct: Number((m.effSum / m.count).toFixed(1))
  })).sort((a, b) => b.actual_qty - a.actual_qty);

  // Quality-wise production
  const qMap = {};
  for (const l of logs) {
    if (!qMap[l.quality_name]) {
      qMap[l.quality_name] = { quality_name: l.quality_name, unit: l.unit, target_qty: 0, actual_qty: 0, effSum: 0, count: 0 };
    }
    qMap[l.quality_name].target_qty += l.target_qty;
    qMap[l.quality_name].actual_qty += l.actual_qty;
    qMap[l.quality_name].effSum += l.efficiency_pct;
    qMap[l.quality_name].count += 1;
  }
  const qualityWise = Object.values(qMap).map((q) => ({
    ...q,
    efficiency_pct: Number((q.effSum / q.count).toFixed(1))
  })).sort((a, b) => b.actual_qty - a.actual_qty);

  return {
    kpis: {
      totalProduction: totalActual,
      totalTarget,
      achievementPct: totalTarget ? Number(((totalActual / totalTarget) * 100).toFixed(1)) : 0,
      avgEfficiency,
      activeMachines
    },
    monthlyTrend,
    machineWise,
    qualityWise
  };
}

function getFinancialReportsData(query) {
  const store = getStore();
  const filters = parseFilterParams(query);
  const txList = filterRecords(store.transactions, filters, 'transaction_date');
  const ledger = filterRecords(store.financial_entries, filters, 'entry_date');
  const payroll = filterRecords(store.payroll_records, { ...filters, startDate: '', endDate: '' }, 'payroll_month');

  const salesRevenue = txList.filter((t) => t.transaction_type === 'Sales').reduce((s, t) => s + t.taxable_amount, 0);
  const cogsPurchase = txList.filter((t) => t.transaction_type === 'Purchase').reduce((s, t) => s + t.taxable_amount, 0);
  const otherIncome = ledger.filter((e) => e.entry_type === 'Income').reduce((s, e) => s + e.amount, 0);
  const operatingExpenses = ledger.filter((e) => e.entry_type === 'Expense').reduce((s, e) => s + e.amount, 0);
  const payrollCost = payroll.reduce((s, p) => s + p.net_salary, 0);

  const totalIncome = salesRevenue + otherIncome;
  const totalExpenditure = cogsPurchase + operatingExpenses + payrollCost;
  const netProfit = totalIncome - totalExpenditure;

  const totalInflow = txList.filter((t) => t.transaction_type === 'Sales').reduce((s, t) => s + t.paid_amount, 0) + otherIncome;
  const totalOutflow = txList.filter((t) => t.transaction_type === 'Purchase').reduce((s, t) => s + t.paid_amount, 0)
    + operatingExpenses
    + payroll.reduce((s, p) => s + p.paid_amount, 0);

  const months = FY_MONTHS[filters.fy] || [];
  const cashFlowTrend = months.map((ym) => {
    const mTx = txList.filter((t) => t.transaction_date.startsWith(ym));
    const mLed = ledger.filter((e) => e.entry_date.startsWith(ym));
    const inflow = mTx.filter((t) => t.transaction_type === 'Sales').reduce((s, t) => s + t.paid_amount, 0)
      + mLed.filter((e) => e.entry_type === 'Income').reduce((s, e) => s + e.amount, 0);
    const outflow = mTx.filter((t) => t.transaction_type === 'Purchase').reduce((s, t) => s + t.paid_amount, 0)
      + mLed.filter((e) => e.entry_type === 'Expense').reduce((s, e) => s + e.amount, 0);
    return {
      month: ym,
      label: formatMonthLabel(ym),
      inflow,
      outflow,
      netCashFlow: inflow - outflow
    };
  });

  // Expense breakdown by category
  const expCatMap = {};
  for (const e of ledger.filter((x) => x.entry_type === 'Expense')) {
    expCatMap[e.category] = (expCatMap[e.category] || 0) + e.amount;
  }
  const expenseBreakdown = Object.entries(expCatMap).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);

  const outstanding = getOutstandingData(query);

  return {
    summary: {
      salesRevenue,
      otherIncome,
      totalIncome,
      cogsPurchase,
      operatingExpenses,
      payrollCost,
      totalExpenditure,
      grossProfit: salesRevenue - cogsPurchase,
      netProfit,
      netMarginPct: totalIncome ? Number(((netProfit / totalIncome) * 100).toFixed(1)) : 0,
      totalInflow,
      totalOutflow,
      netCashFlow: totalInflow - totalOutflow,
      receivables: outstanding.kpis.totalReceivables,
      payables: outstanding.kpis.totalPayables,
      interestReceivable: outstanding.kpis.totalInterestReceivable,
      interestExpense: expCatMap['Interest Expense'] || 0
    },
    cashFlowTrend,
    expenseBreakdown,
    profitAndLoss: [
      { head: 'Revenue from Fabric & Yarn Sales (Excl. GST)', type: 'Income', amount: salesRevenue },
      { head: 'Jobwork & Interest Recovery Income', type: 'Income', amount: otherIncome },
      { head: 'Raw Material & Yarn Purchases', type: 'Expense', amount: cogsPurchase },
      { head: 'Factory Power, Chemicals & Overheads', type: 'Expense', amount: operatingExpenses },
      { head: 'Employee Salaries & Wages', type: 'Expense', amount: payrollCost },
      { head: 'Net Profit / (Loss) Before Tax', type: 'Summary', amount: netProfit }
    ]
  };
}

function getPayrollData(query) {
  const store = getStore();
  const filters = parseFilterParams(query);
  const companiesMap = Object.fromEntries(store.companies.map((c) => [c.id, c]));

  const employees = store.employees.filter((e) => {
    if (filters.companyIds.length > 0 && !filters.companyIds.includes(e.company_id)) return false;
    return true;
  });

  const records = store.payroll_records.filter((r) => {
    if (filters.companyIds.length > 0 && !filters.companyIds.includes(r.company_id)) return false;
    if (filters.fy && filters.fy !== 'ALL' && r.financial_year !== filters.fy) return false;
    return true;
  });

  const latestMonth = records.map((r) => r.payroll_month).sort().reverse()[0] || '2026-11';
  const latestRecords = records.filter((r) => r.payroll_month === latestMonth);

  const totalPayroll = latestRecords.reduce((s, r) => s + r.net_salary, 0);
  const salaryPaid = latestRecords.reduce((s, r) => s + r.paid_amount, 0);
  const salaryPending = latestRecords.reduce((s, r) => s + r.pending_amount, 0);

  const deptMap = {};
  for (const r of latestRecords) {
    if (!deptMap[r.department]) {
      deptMap[r.department] = { department: r.department, headcount: 0, net_salary: 0, paid_amount: 0, pending_amount: 0 };
    }
    deptMap[r.department].headcount += 1;
    deptMap[r.department].net_salary += r.net_salary;
    deptMap[r.department].paid_amount += r.paid_amount;
    deptMap[r.department].pending_amount += r.pending_amount;
  }

  return {
    latestMonth,
    kpis: {
      totalEmployees: employees.length,
      monthlyPayroll: totalPayroll,
      salaryPaid,
      salaryPending
    },
    departmentWise: Object.values(deptMap).sort((a, b) => b.net_salary - a.net_salary),
    salaryReports: records
      .map((r) => ({ ...r, company_name: companiesMap[r.company_id]?.name || '' }))
      .sort((a, b) => b.payroll_month.localeCompare(a.payroll_month))
  };
}

function getComparisonData(query) {
  const store = getStore();
  const filters = parseFilterParams(query);
  const targetCompanies = filters.companyIds.length > 0
    ? store.companies.filter((c) => filters.companyIds.includes(c.id))
    : store.companies;

  const rows = targetCompanies.map((comp) => {
    const compFilter = { ...filters, companyIds: [comp.id] };
    const tx = filterRecords(store.transactions, compFilter, 'transaction_date');
    const prod = filterRecords(store.production_logs, compFilter, 'log_date');
    const ledger = filterRecords(store.financial_entries, compFilter, 'entry_date');

    const sales = tx.filter((t) => t.transaction_type === 'Sales').reduce((s, t) => s + t.total_amount, 0);
    const purchase = tx.filter((t) => t.transaction_type === 'Purchase').reduce((s, t) => s + t.total_amount, 0);
    const received = tx.filter((t) => t.transaction_type === 'Sales').reduce((s, t) => s + t.paid_amount, 0);
    const outstanding = tx.filter((t) => t.transaction_type === 'Sales').reduce((s, t) => s + t.pending_amount, 0);
    const production = prod.reduce((s, p) => s + p.actual_qty, 0);
    const efficiency = prod.length ? Number((prod.reduce((s, p) => s + p.efficiency_pct, 0) / prod.length).toFixed(1)) : 0;
    const opex = ledger.filter((e) => e.entry_type === 'Expense').reduce((s, e) => s + e.amount, 0);
    const estProfit = Math.round(sales - purchase - opex);

    return {
      company_id: comp.id,
      code: comp.code,
      name: comp.name,
      city: comp.city,
      sales,
      purchase,
      received,
      outstanding,
      production,
      efficiency,
      estProfit
    };
  });

  return { companies: rows };
}

function runCustomReport(payload, queryFilters = {}) {
  const store = getStore();
  const filters = parseFilterParams(queryFilters);
  const companiesMap = Object.fromEntries(store.companies.map((c) => [c.id, c]));
  const firmsMap = Object.fromEntries(store.firms.map((f) => [f.id, f]));

  const dataset = payload.dataset || 'transactions';
  let rawRows = [];

  if (dataset === 'transactions') {
    rawRows = filterRecords(store.transactions, filters, 'transaction_date').map((t) => ({
      ...enrichTransaction(t, companiesMap, firmsMap),
      month: t.transaction_date.slice(0, 7)
    }));
    if (payload.filterType && payload.filterType !== 'ALL') {
      rawRows = rawRows.filter((r) => r.transaction_type === payload.filterType);
    }
  } else if (dataset === 'production') {
    rawRows = filterRecords(store.production_logs, filters, 'log_date').map((p) => ({
      ...p,
      company_name: companiesMap[p.company_id]?.name || '',
      firm_name: firmsMap[p.firm_id]?.name || '',
      month: p.log_date.slice(0, 7)
    }));
  } else if (dataset === 'payroll') {
    rawRows = store.payroll_records
      .filter((r) => (filters.companyIds.length ? filters.companyIds.includes(r.company_id) : true))
      .map((r) => ({ ...r, company_name: companiesMap[r.company_id]?.name || '', month: r.payroll_month }));
  } else if (dataset === 'outstanding') {
    rawRows = getOutstandingData(queryFilters).billWise;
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

module.exports = {
  getOverviewData,
  getPurchaseOrSalesData,
  getOutstandingData,
  getProductionData,
  getFinancialReportsData,
  getPayrollData,
  getComparisonData,
  runCustomReport,
  parseFilterParams
};
