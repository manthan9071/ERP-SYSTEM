import { apiFetch, getQueryString, canEditModule, showToast } from '../api.js';
import { formatNumber, formatDate, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { mountChart } from '../components/chartWrapper.js';
import { renderDataTable } from '../components/dataTable.js';
import { openProductionEntryModal } from '../components/entryModals.js';

export async function renderProductionPage(container, { onFilterApplied }) {
  const canEdit = canEditModule('production');
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Production Analysis</h1>
        <p class="page-subtitle">Loom &amp; plant output, target achievement, quality mix, and machine efficiency.</p>
      </div>
      ${canEdit ? `
        <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-add-production">
          <i data-lucide="plus" class="icon-14"></i> Add Production Entry
        </button>
      ` : ''}
    </div>
    <div id="prod-filter-bar"></div>
    <div id="prod-kpis" class="kpi-grid"></div>
    <div class="charts-grid-2">
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Target vs Actual Production</h3>
            <div class="ent-card-subtitle">Monthly production trend</div>
          </div>
        </div>
        <div id="chart-prod-trend" class="chart-box"></div>
      </div>
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Machine Efficiency (%)</h3>
            <div class="ent-card-subtitle">Output utilization by loom / machine</div>
          </div>
        </div>
        <div id="chart-prod-machine" class="chart-box"></div>
      </div>
    </div>
    <div class="charts-grid-2">
      <div id="prod-machine-table"></div>
      <div id="prod-quality-table"></div>
    </div>
    <div class="mt-3" id="prod-logs-table"></div>
  `;

  async function loadData() {
    renderFilterBar(document.getElementById('prod-filter-bar'), {
      onApply: () => { onFilterApplied(); loadData(); }
    });

    const data = await apiFetch(`/api/analytics/production?${getQueryString()}`);

    document.getElementById('prod-kpis').innerHTML = [
      renderKpiCard({ label: 'Total Production', value: formatNumber(data.kpis.totalProduction), subtext: `Target: ${formatNumber(data.kpis.totalTarget)}` }),
      renderKpiCard({ label: 'Target Achievement', value: `${data.kpis.achievementPct}%`, subtext: 'Actual vs planned output' }),
      renderKpiCard({ label: 'Avg Machine Efficiency', value: `${data.kpis.avgEfficiency}%`, subtext: 'Across active shifts' }),
      renderKpiCard({ label: 'Active Machines', value: String(data.kpis.activeMachines), subtext: 'Looms, Stenters & Ring Frames' })
    ].join('');

    mountChart('chart-prod-trend', {
      grid: { left: 12, right: 12, top: 18, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'category', data: data.monthlyTrend.map((m) => m.label), axisLine: { lineStyle: { color: '#E5E7EB' } }, axisTick: { show: false }, axisLabel: { color: '#6B7280', fontSize: 11 } },
      yAxis: { type: 'value', splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#6B7280', fontSize: 11, formatter: (v) => `${Math.round(v / 1000)}k` } },
      series: [
        { name: 'Actual', type: 'bar', barMaxWidth: 16, itemStyle: { color: '#5B7FFF', borderRadius: [4, 4, 0, 0] }, data: data.monthlyTrend.map((m) => m.actual) },
        { name: 'Target', type: 'line', smooth: 0.2, lineStyle: { color: '#9CA3AF', width: 1.6, type: 'dashed' }, symbol: 'none', data: data.monthlyTrend.map((m) => m.target) }
      ]
    });

    mountChart('chart-prod-machine', {
      grid: { left: 10, right: 20, top: 14, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: { type: 'value', max: 100, splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#6B7280', fontSize: 11, formatter: '{value}%' } },
      yAxis: { type: 'category', data: data.machineWise.map((m) => m.machine_code), axisLine: { lineStyle: { color: '#E5E7EB' } }, axisTick: { show: false }, axisLabel: { color: '#111827', fontSize: 12 } },
      series: [{
        name: 'Efficiency %',
        type: 'bar',
        barMaxWidth: 16,
        itemStyle: {
          borderRadius: [0, 4, 4, 0],
          color: (p) => p.value >= 90 ? '#16A34A' : p.value >= 84 ? '#5B7FFF' : '#D97706'
        },
        data: data.machineWise.map((m) => m.efficiency_pct)
      }]
    });

    renderDataTable(document.getElementById('prod-machine-table'), {
      title: 'Machine-wise Output',
      rows: data.machineWise,
      pageSize: 6,
      columns: [
        { key: 'machine_code', label: 'Machine' },
        { key: 'machine_type', label: 'Type' },
        { key: 'company_name', label: 'Company' },
        { key: 'actual_qty', label: 'Actual', align: 'right', render: (r) => `${formatNumber(r.actual_qty)} ${esc(r.unit)}` },
        { key: 'efficiency_pct', label: 'Efficiency', align: 'right', render: (r) => `<span class="fw-medium">${r.efficiency_pct}%</span>` }
      ]
    });

    renderDataTable(document.getElementById('prod-quality-table'), {
      title: 'Quality-wise Production',
      rows: data.qualityWise,
      pageSize: 6,
      columns: [
        { key: 'quality_name', label: 'Quality' },
        { key: 'target_qty', label: 'Target', align: 'right', render: (r) => formatNumber(r.target_qty) },
        { key: 'actual_qty', label: 'Actual', align: 'right', render: (r) => `${formatNumber(r.actual_qty)} ${esc(r.unit)}` },
        { key: 'efficiency_pct', label: 'Avg Eff.', align: 'right', render: (r) => `${r.efficiency_pct}%` }
      ]
    });

    renderDataTable(document.getElementById('prod-logs-table'), {
      title: 'Production Entry Logs',
      rows: data.logs || [],
      pageSize: 8,
      columns: [
        { key: 'log_date', label: 'Date', render: (r) => formatDate(r.log_date) },
        { key: 'company_name', label: 'Company / Group' },
        { key: 'firm_name', label: 'Firm' },
        { key: 'machine_code', label: 'Machine' },
        { key: 'machine_type', label: 'Type' },
        { key: 'quality_name', label: 'Quality' },
        { key: 'target_qty', label: 'Target', align: 'right', render: (r) => formatNumber(r.target_qty) },
        { key: 'actual_qty', label: 'Actual', align: 'right', render: (r) => `${formatNumber(r.actual_qty)} ${esc(r.unit)}` },
        { key: 'efficiency_pct', label: 'Efficiency', align: 'right', render: (r) => `${r.efficiency_pct}%` },
        ...(canEdit ? [{
          key: 'id',
          label: 'Actions',
          sortable: false,
          render: (r) => `<button type="button" class="btn-enterprise btn-enterprise-sm text-danger prod-del-btn" data-id="${esc(r.id)}">Delete</button>`
        }] : [])
      ]
    });

    if (canEdit) {
      document.querySelectorAll('.prod-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!window.confirm('Delete this production entry?')) return;
          await apiFetch(`/api/entries/production/${btn.dataset.id}`, { method: 'DELETE' });
          showToast('Production entry deleted');
          loadData();
        });
      });
    }

    refreshIcons(container);
  }

  document.getElementById('btn-add-production')?.addEventListener('click', () => openProductionEntryModal({ onSaved: loadData }));

  await loadData();
}
