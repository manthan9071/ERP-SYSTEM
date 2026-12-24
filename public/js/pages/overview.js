import { apiFetch, getQueryString, state, canEditModule } from '../api.js';
import { formatINR, formatDate, formatNumber, statusBadge, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { mountChart } from '../components/chartWrapper.js';
import { renderSyncStatusStrip } from '../components/syncStatus.js';
import { renderDataTable } from '../components/dataTable.js';
import { openPurchaseEntryModal, openSalesEntryModal, openProductionEntryModal } from '../components/entryModals.js';

export async function renderOverviewPage(container, { onNavigate, onFilterApplied }) {
  const noCompanies = (state.meta.companies || []).length === 0;
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Overview</h1>
        <p class="page-subtitle">Monitor business performance across all your companies.</p>
      </div>
      <div class="d-flex flex-wrap gap-2">
        ${noCompanies ? `
          <button type="button" class="btn-enterprise btn-enterprise-primary" id="ov-create-comp-btn">
            <i data-lucide="building-2" class="icon-14"></i>
            <span>${state.auth.isMainAdmin || state.auth.loginType === 'Owner' ? 'Create Main Company / Group' : 'Join Company by Code'}</span>
          </button>
        ` : ''}
        ${!noCompanies && canEditModule('purchase') ? `
          <button type="button" class="btn-enterprise" id="ov-add-purchase-btn"><i data-lucide="plus" class="icon-14"></i> Purchase</button>
        ` : ''}
        ${!noCompanies && canEditModule('sales') ? `
          <button type="button" class="btn-enterprise" id="ov-add-sales-btn"><i data-lucide="plus" class="icon-14"></i> Sales</button>
        ` : ''}
        ${!noCompanies && canEditModule('production') ? `
          <button type="button" class="btn-enterprise" id="ov-add-prod-btn"><i data-lucide="plus" class="icon-14"></i> Production</button>
        ` : ''}
        <button type="button" class="btn-enterprise" id="ov-connect-excel-btn">
          <i data-lucide="file-spreadsheet" class="icon-14"></i>
          <span>Connect Live Excel</span>
        </button>
      </div>
    </div>
    <div id="ov-filter-bar"></div>
    <div id="ov-kpis" class="kpi-grid"></div>

    <div class="charts-grid-2">
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Purchase vs Sales</h3>
            <div class="ent-card-subtitle">Month-wise comparison in INR</div>
          </div>
          <div class="d-flex align-items-center gap-3" style="font-size:12px;color:#6B7280;">
            <span class="d-inline-flex align-items-center gap-1"><span class="status-dot" style="background:#5B7FFF;"></span>Sales</span>
            <span class="d-inline-flex align-items-center gap-1"><span class="status-dot" style="background:#CBD5E1;"></span>Purchase</span>
          </div>
        </div>
        <div id="chart-purchase-sales" class="chart-box"></div>
      </div>

      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Financial Overview</h3>
            <div class="ent-card-subtitle">Sales, purchase, received and outstanding</div>
          </div>
        </div>
        <div id="chart-financial-overview" class="chart-box"></div>
      </div>
    </div>

    <div class="charts-grid-2">
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Company-wise Performance</h3>
            <div class="ent-card-subtitle">Total sales vs purchase by company</div>
          </div>
        </div>
        <div id="chart-company-perf" class="chart-box"></div>
      </div>

      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Monthly Production</h3>
            <div class="ent-card-subtitle">Actual vs target output trend</div>
          </div>
        </div>
        <div id="chart-monthly-prod" class="chart-box"></div>
      </div>
    </div>

    <div id="ov-sync-strip"></div>
    <div id="ov-transactions-table"></div>
  `;

  async function loadData() {
    renderFilterBar(document.getElementById('ov-filter-bar'), {
      onApply: () => {
        onFilterApplied();
        loadData();
      }
    });

    const data = await apiFetch(`/api/analytics/overview?${getQueryString()}`);

    // 4 Minimal KPI Cards
    const { totalPurchase, totalSales, totalReceived, totalOutstanding } = data.kpis;
    document.getElementById('ov-kpis').innerHTML = [
      renderKpiCard({
        label: 'Total Purchase',
        value: formatINR(totalPurchase.value, true),
        changePct: totalPurchase.changePct,
        subtext: `${totalPurchase.count} purchase bills · ${formatINR(totalPurchase.value)}`
      }),
      renderKpiCard({
        label: 'Total Sales',
        value: formatINR(totalSales.value, true),
        changePct: totalSales.changePct,
        subtext: `${totalSales.count} sales invoices · ${formatINR(totalSales.value)}`
      }),
      renderKpiCard({
        label: 'Total Received',
        value: formatINR(totalReceived.value, true),
        changePct: totalReceived.changePct,
        subtext: `${totalReceived.collectionRatio}% collection ratio`
      }),
      renderKpiCard({
        label: 'Total Outstanding',
        value: formatINR(totalOutstanding.value, true),
        changePct: totalOutstanding.changePct,
        inverseTrend: true,
        subtext: `Payables: ${formatINR(totalOutstanding.payable, true)}`
      })
    ].join('');

    // Chart 1: Purchase vs Sales
    const mps = data.charts.monthlyPurchaseVsSales;
    mountChart('chart-purchase-sales', {
      grid: { left: 12, right: 12, top: 18, bottom: 10, containLabel: true },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params) => {
          const title = params[0]?.axisValue || '';
          const lines = params.map((p) => `${p.marker} ${p.seriesName}: <strong>${formatINR(p.value)}</strong>`);
          return `<div style="font-weight:600;margin-bottom:4px;">${title}</div>${lines.join('<br/>')}`;
        }
      },
      xAxis: {
        type: 'category',
        data: mps.map((m) => m.label),
        axisLine: { lineStyle: { color: '#E5E7EB' } },
        axisTick: { show: false },
        axisLabel: { color: '#6B7280', fontSize: 11 }
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: {
          color: '#6B7280',
          fontSize: 11,
          formatter: (v) => v >= 10000000 ? `${(v / 10000000).toFixed(1)}Cr` : v >= 100000 ? `${(v / 100000).toFixed(0)}L` : v
        }
      },
      series: [
        {
          name: 'Sales',
          type: 'bar',
          barMaxWidth: 16,
          itemStyle: { color: '#5B7FFF', borderRadius: [4, 4, 0, 0] },
          data: mps.map((m) => m.sales)
        },
        {
          name: 'Purchase',
          type: 'bar',
          barMaxWidth: 16,
          itemStyle: { color: '#CBD5E1', borderRadius: [4, 4, 0, 0] },
          data: mps.map((m) => m.purchase)
        }
      ]
    });

    // Chart 2: Financial Overview (Donut)
    const finColors = ['#5B7FFF', '#94A3B8', '#16A34A', '#D97706'];
    mountChart('chart-financial-overview', {
      tooltip: {
        trigger: 'item',
        formatter: (p) => `${p.name}: <strong>${formatINR(p.value)}</strong> (${p.percent}%)`
      },
      legend: {
        orient: 'vertical',
        right: 12,
        top: 'center',
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: '#6B7280', fontSize: 12 }
      },
      series: [
        {
          name: 'Financial Overview',
          type: 'pie',
          radius: ['54%', '78%'],
          center: ['36%', '50%'],
          avoidLabelOverlap: true,
          itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
          label: { show: false },
          data: data.charts.financialOverview.map((d, i) => ({
            name: d.name,
            value: d.value,
            itemStyle: { color: finColors[i % finColors.length] }
          }))
        }
      ]
    });

    // Chart 3: Company-wise Performance (Horizontal Bar)
    const cp = data.charts.companyPerformance;
    mountChart('chart-company-perf', {
      grid: { left: 10, right: 20, top: 14, bottom: 8, containLabel: true },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params) => {
          const title = params[0]?.axisValue || '';
          return `<div style="font-weight:600;margin-bottom:4px;">${title}</div>` +
            params.map((p) => `${p.marker} ${p.seriesName}: <strong>${formatINR(p.value)}</strong>`).join('<br/>');
        }
      },
      xAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: {
          color: '#6B7280',
          fontSize: 11,
          formatter: (v) => v >= 10000000 ? `${(v / 10000000).toFixed(1)}Cr` : `${(v / 100000).toFixed(0)}L`
        }
      },
      yAxis: {
        type: 'category',
        data: cp.map((c) => c.code || c.name),
        axisLine: { lineStyle: { color: '#E5E7EB' } },
        axisTick: { show: false },
        axisLabel: { color: '#111827', fontSize: 12, fontWeight: 500 }
      },
      series: [
        {
          name: 'Sales',
          type: 'bar',
          barMaxWidth: 14,
          itemStyle: { color: '#5B7FFF', borderRadius: [0, 4, 4, 0] },
          data: cp.map((c) => c.sales)
        },
        {
          name: 'Purchase',
          type: 'bar',
          barMaxWidth: 14,
          itemStyle: { color: '#CBD5E1', borderRadius: [0, 4, 4, 0] },
          data: cp.map((c) => c.purchase)
        }
      ]
    });

    // Chart 4: Monthly Production (Line)
    const mp = data.charts.monthlyProduction;
    mountChart('chart-monthly-prod', {
      grid: { left: 12, right: 16, top: 18, bottom: 10, containLabel: true },
      tooltip: {
        trigger: 'axis',
        formatter: (params) => {
          const title = params[0]?.axisValue || '';
          return `<div style="font-weight:600;margin-bottom:4px;">${title}</div>` +
            params.map((p) => `${p.marker} ${p.seriesName}: <strong>${formatNumber(p.value)} units</strong>`).join('<br/>');
        }
      },
      xAxis: {
        type: 'category',
        data: mp.map((m) => m.label),
        axisLine: { lineStyle: { color: '#E5E7EB' } },
        axisTick: { show: false },
        axisLabel: { color: '#6B7280', fontSize: 11 }
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { color: '#6B7280', fontSize: 11, formatter: (v) => `${Math.round(v / 1000)}k` }
      },
      series: [
        {
          name: 'Actual Output',
          type: 'line',
          smooth: 0.25,
          symbolSize: 6,
          lineStyle: { color: '#5B7FFF', width: 2.2 },
          itemStyle: { color: '#5B7FFF' },
          areaStyle: { color: 'rgba(91, 127, 255, 0.06)' },
          data: mp.map((m) => m.production)
        },
        {
          name: 'Target Output',
          type: 'line',
          smooth: 0.25,
          symbol: 'none',
          lineStyle: { color: '#9CA3AF', width: 1.5, type: 'dashed' },
          data: mp.map((m) => m.targetProduction)
        }
      ]
    });

    // Compact Sync Status Strip
    renderSyncStatusStrip(document.getElementById('ov-sync-strip'), data.syncStatus, () => onNavigate('sync-history'));

    // Recent Transactions Table
    renderDataTable(document.getElementById('ov-transactions-table'), {
      title: 'Recent Transactions',
      subtitle: 'Latest purchase & sales bills across selected companies',
      rows: data.recentTransactions,
      pageSize: 8,
      searchPlaceholder: 'Search bill, party, company...',
      filters: [
        {
          id: 'type',
          label: 'Type',
          options: [
            { value: 'ALL', label: 'All Types' },
            { value: 'Sales', label: 'Sales' },
            { value: 'Purchase', label: 'Purchase' }
          ],
          predicate: (r, v) => r.transaction_type === v
        },
        {
          id: 'status',
          label: 'Status',
          options: [
            { value: 'ALL', label: 'All Status' },
            { value: 'Paid', label: 'Paid' },
            { value: 'Partial', label: 'Partial' },
            { value: 'Pending', label: 'Pending' },
            { value: 'Overdue', label: 'Overdue' }
          ],
          predicate: (r, v) => r.status === v
        }
      ],
      columns: [
        { key: 'bill_number', label: 'Bill Number', render: (r) => `<span class="fw-medium">${esc(r.bill_number)}</span>` },
        { key: 'transaction_date', label: 'Date', render: (r) => formatDate(r.transaction_date) },
        { key: 'company_name', label: 'Company' },
        { key: 'party_name', label: 'Party Name' },
        {
          key: 'transaction_type',
          label: 'Transaction Type',
          render: (r) => `<span class="ent-badge ${r.transaction_type === 'Sales' ? 'badge-accent' : 'badge-neutral'}">${esc(r.transaction_type)}</span>`
        },
        { key: 'total_amount', label: 'Amount', align: 'right', render: (r) => formatINR(r.total_amount) },
        { key: 'paid_amount', label: 'Paid', align: 'right', render: (r) => formatINR(r.paid_amount) },
        { key: 'pending_amount', label: 'Pending', align: 'right', render: (r) => `<span class="${r.pending_amount > 0 ? 'fw-medium' : 'text-secondary'}">${formatINR(r.pending_amount)}</span>` },
        { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) }
      ],
      onExport: ({ search, filterValues }) => {
        const qs = getQueryString({
          type: filterValues.type || 'ALL',
          search: search || ''
        });
        window.location.href = `/api/transactions/export?${qs}`;
      }
    });

    refreshIcons(container);
  }

  document.getElementById('ov-connect-excel-btn').addEventListener('click', () => onNavigate('excel'));
  document.getElementById('ov-create-comp-btn')?.addEventListener('click', () => onNavigate('companies'));
  document.getElementById('ov-add-purchase-btn')?.addEventListener('click', () => openPurchaseEntryModal({ onSaved: loadData }));
  document.getElementById('ov-add-sales-btn')?.addEventListener('click', () => openSalesEntryModal({ onSaved: loadData }));
  document.getElementById('ov-add-prod-btn')?.addEventListener('click', () => openProductionEntryModal({ onSaved: loadData }));

  await loadData();
}
