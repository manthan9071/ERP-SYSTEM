import { apiFetch, getQueryString } from '../api.js';
import { formatINR, formatNumber, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { mountChart } from '../components/chartWrapper.js';
import { renderDataTable } from '../components/dataTable.js';

export async function renderComparisonPage(container, { onFilterApplied }) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Company Comparison</h1>
        <p class="page-subtitle">Side-by-side KPI comparison, production output, and consolidated performance.</p>
      </div>
    </div>
    <div id="cmp-filter-bar"></div>
    <div class="charts-grid-2">
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Purchase vs Sales by Company</h3>
            <div class="ent-card-subtitle">Revenue and procurement comparison (INR)</div>
          </div>
        </div>
        <div id="chart-cmp-fin" class="chart-box"></div>
      </div>
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Production Output &amp; Efficiency</h3>
            <div class="ent-card-subtitle">Volume and plant efficiency comparison</div>
          </div>
        </div>
        <div id="chart-cmp-prod" class="chart-box"></div>
      </div>
    </div>
    <div id="cmp-table"></div>
  `;

  async function loadData() {
    renderFilterBar(document.getElementById('cmp-filter-bar'), {
      onApply: () => { onFilterApplied(); loadData(); }
    });

    const data = await apiFetch(`/api/analytics/comparison?${getQueryString()}`);
    const comps = data.companies;

    mountChart('chart-cmp-fin', {
      grid: { left: 12, right: 12, top: 24, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { top: 0, right: 8, textStyle: { fontSize: 12, color: '#6B7280' } },
      xAxis: { type: 'category', data: comps.map((c) => c.code), axisLine: { lineStyle: { color: '#E5E7EB' } }, axisTick: { show: false }, axisLabel: { color: '#111827', fontWeight: 500 } },
      yAxis: { type: 'value', splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#6B7280', fontSize: 11, formatter: (v) => `${(v / 10000000).toFixed(1)}Cr` } },
      series: [
        { name: 'Sales', type: 'bar', barMaxWidth: 22, itemStyle: { color: '#5B7FFF', borderRadius: [4, 4, 0, 0] }, data: comps.map((c) => c.sales) },
        { name: 'Purchase', type: 'bar', barMaxWidth: 22, itemStyle: { color: '#CBD5E1', borderRadius: [4, 4, 0, 0] }, data: comps.map((c) => c.purchase) },
        { name: 'Received', type: 'bar', barMaxWidth: 22, itemStyle: { color: '#16A34A', borderRadius: [4, 4, 0, 0] }, data: comps.map((c) => c.received) }
      ]
    });

    mountChart('chart-cmp-prod', {
      grid: { left: 12, right: 16, top: 24, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis' },
      legend: { top: 0, right: 8, textStyle: { fontSize: 12, color: '#6B7280' } },
      xAxis: { type: 'category', data: comps.map((c) => c.code), axisLine: { lineStyle: { color: '#E5E7EB' } }, axisTick: { show: false }, axisLabel: { color: '#111827', fontWeight: 500 } },
      yAxis: [
        { type: 'value', name: 'Output', splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#6B7280', fontSize: 11, formatter: (v) => `${Math.round(v / 1000)}k` } },
        { type: 'value', name: 'Eff %', max: 100, splitLine: { show: false }, axisLabel: { color: '#6B7280', fontSize: 11, formatter: '{value}%' } }
      ],
      series: [
        { name: 'Production Qty', type: 'bar', barMaxWidth: 24, itemStyle: { color: '#5B7FFF', borderRadius: [4, 4, 0, 0] }, data: comps.map((c) => c.production) },
        { name: 'Efficiency %', type: 'line', yAxisIndex: 1, smooth: 0.2, lineStyle: { color: '#D97706', width: 2 }, itemStyle: { color: '#D97706' }, data: comps.map((c) => c.efficiency) }
      ]
    });

    renderDataTable(document.getElementById('cmp-table'), {
      title: 'Consolidated Multi-Company Matrix',
      rows: comps,
      pageSize: 10,
      searchable: false,
      columns: [
        { key: 'name', label: 'Company', render: (r) => `<strong>${esc(r.name)}</strong> <span class="text-secondary">(${esc(r.code)})</span>` },
        { key: 'city', label: 'Location' },
        { key: 'sales', label: 'Sales', align: 'right', render: (r) => formatINR(r.sales) },
        { key: 'purchase', label: 'Purchase', align: 'right', render: (r) => formatINR(r.purchase) },
        { key: 'received', label: 'Received', align: 'right', render: (r) => formatINR(r.received) },
        { key: 'outstanding', label: 'Outstanding', align: 'right', render: (r) => formatINR(r.outstanding) },
        { key: 'production', label: 'Production', align: 'right', render: (r) => formatNumber(r.production) },
        { key: 'efficiency', label: 'Eff %', align: 'right', render: (r) => `${r.efficiency}%` },
        { key: 'estProfit', label: 'Est. Margin', align: 'right', render: (r) => `<span style="color:${r.estProfit >= 0 ? 'var(--success)' : 'var(--danger)'};font-weight:600;">${formatINR(r.estProfit)}</span>` }
      ]
    });

    refreshIcons(container);
  }

  await loadData();
}
