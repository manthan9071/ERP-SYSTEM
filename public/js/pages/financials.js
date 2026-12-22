import { apiFetch, getQueryString } from '../api.js';
import { formatINR, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { mountChart } from '../components/chartWrapper.js';
import { renderDataTable } from '../components/dataTable.js';

export async function renderFinancialsPage(container, { onFilterApplied }) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Financial Reports</h1>
        <p class="page-subtitle">Income & expenditure, cash flow, receivables/payables, interest, and P&amp;L statement.</p>
      </div>
      <button type="button" class="btn-enterprise no-print" id="btn-print-pl">
        <i data-lucide="printer" class="icon-14"></i>
        <span>Print / Save PDF</span>
      </button>
    </div>
    <div id="fin-filter-bar"></div>
    <div id="fin-kpis" class="kpi-grid"></div>
    <div class="charts-grid-2">
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Monthly Cash Flow</h3>
            <div class="ent-card-subtitle">Cash inflow vs outflow (INR)</div>
          </div>
        </div>
        <div id="chart-fin-cashflow" class="chart-box"></div>
      </div>
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Operating Expenditure Breakdown</h3>
            <div class="ent-card-subtitle">Power, dyes, wages, logistics &amp; interest</div>
          </div>
        </div>
        <div id="chart-fin-expenses" class="chart-box"></div>
      </div>
    </div>
    <div id="fin-pl-table"></div>
  `;

  document.getElementById('btn-print-pl').addEventListener('click', () => window.print());

  async function loadData() {
    renderFilterBar(document.getElementById('fin-filter-bar'), {
      onApply: () => { onFilterApplied(); loadData(); }
    });

    const data = await apiFetch(`/api/analytics/financials?${getQueryString()}`);
    const s = data.summary;

    document.getElementById('fin-kpis').innerHTML = [
      renderKpiCard({ label: 'Total Income (Excl. GST)', value: formatINR(s.totalIncome, true), subtext: `Gross Profit: ${formatINR(s.grossProfit, true)}` }),
      renderKpiCard({ label: 'Total Expenditure', value: formatINR(s.totalExpenditure, true), subtext: `OpEx + COGS + Payroll` }),
      renderKpiCard({ label: 'Net Profit / (Loss)', value: formatINR(s.netProfit, true), subtext: `Net Margin: ${s.netMarginPct}%` }),
      renderKpiCard({ label: 'Net Cash Flow', value: formatINR(s.netCashFlow, true), subtext: `Interest Recv: ${formatINR(s.interestReceivable, true)} · Exp: ${formatINR(s.interestExpense, true)}` })
    ].join('');

    mountChart('chart-fin-cashflow', {
      grid: { left: 12, right: 12, top: 18, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'category', data: data.cashFlowTrend.map((c) => c.label), axisLine: { lineStyle: { color: '#E5E7EB' } }, axisTick: { show: false }, axisLabel: { color: '#6B7280', fontSize: 11 } },
      yAxis: { type: 'value', splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#6B7280', fontSize: 11, formatter: (v) => `${(v / 100000).toFixed(0)}L` } },
      series: [
        { name: 'Cash Inflow', type: 'bar', barMaxWidth: 16, itemStyle: { color: '#16A34A', borderRadius: [4, 4, 0, 0] }, data: data.cashFlowTrend.map((c) => c.inflow) },
        { name: 'Cash Outflow', type: 'bar', barMaxWidth: 16, itemStyle: { color: '#CBD5E1', borderRadius: [4, 4, 0, 0] }, data: data.cashFlowTrend.map((c) => c.outflow) }
      ]
    });

    mountChart('chart-fin-expenses', {
      grid: { left: 10, right: 18, top: 12, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: { type: 'value', splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#6B7280', fontSize: 11, formatter: (v) => `${(v / 100000).toFixed(0)}L` } },
      yAxis: { type: 'category', data: data.expenseBreakdown.map((e) => e.category), axisLine: { lineStyle: { color: '#E5E7EB' } }, axisTick: { show: false }, axisLabel: { color: '#111827', fontSize: 11.5 } },
      series: [{ name: 'Amount', type: 'bar', barMaxWidth: 16, itemStyle: { color: '#5B7FFF', borderRadius: [0, 4, 4, 0] }, data: data.expenseBreakdown.map((e) => e.amount) }]
    });

    renderDataTable(document.getElementById('fin-pl-table'), {
      title: 'Profit & Loss Summary Statement',
      subtitle: `Consolidated income, direct costs, overheads, and net result`,
      rows: data.profitAndLoss,
      pageSize: 10,
      searchable: false,
      columns: [
        { key: 'head', label: 'Account Head', render: (r) => r.type === 'Summary' ? `<strong>${esc(r.head)}</strong>` : esc(r.head) },
        { key: 'type', label: 'Category', render: (r) => `<span class="ent-badge ${r.type === 'Income' ? 'badge-success' : r.type === 'Summary' ? 'badge-accent' : 'badge-neutral'}">${esc(r.type)}</span>` },
        { key: 'amount', label: 'Amount (INR)', align: 'right', render: (r) => r.type === 'Summary' ? `<strong>${formatINR(r.amount)}</strong>` : formatINR(r.amount) }
      ]
    });

    refreshIcons(container);
  }

  await loadData();
}
