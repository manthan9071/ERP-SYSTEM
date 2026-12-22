import { apiFetch, getQueryString } from '../api.js';
import { formatINR, formatDate, statusBadge, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { mountChart } from '../components/chartWrapper.js';
import { renderDataTable } from '../components/dataTable.js';

export async function renderOutstandingPage(container, { onFilterApplied }) {
  let interestRate = 15;
  let activeTab = 'bill-wise';

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Party Outstanding</h1>
        <p class="page-subtitle">Receivables, payables, aging buckets, party ledger, and overdue interest calculation.</p>
      </div>
      <div class="d-flex align-items-center gap-2">
        <label class="filter-label m-0">Interest Rate (% p.a.):</label>
        <input id="out-interest-rate" type="number" min="0" max="36" step="0.5" value="${interestRate}" class="filter-control" style="width:82px;height:32px;" />
      </div>
    </div>
    <div id="out-filter-bar"></div>
    <div id="out-kpis" class="kpi-grid"></div>
    <div class="charts-grid-2">
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Aging Analysis (INR)</h3>
            <div class="ent-card-subtitle">Receivables vs Payables by overdue bucket</div>
          </div>
        </div>
        <div id="chart-out-aging" class="chart-box"></div>
      </div>
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Top Outstanding Parties</h3>
            <div class="ent-card-subtitle">Highest pending balances & accrued interest</div>
          </div>
        </div>
        <div id="chart-out-parties" class="chart-box"></div>
      </div>
    </div>

    <div class="ent-tabs" id="out-tabs">
      <button type="button" class="ent-tab-btn active" data-tab="bill-wise">Bill-wise Outstanding</button>
      <button type="button" class="ent-tab-btn" data-tab="party-ledger">Party Ledger & Interest</button>
    </div>
    <div id="out-table-wrap"></div>
  `;

  let cachedData = null;

  function renderActiveTable() {
    if (!cachedData) return;
    const wrap = document.getElementById('out-table-wrap');
    if (activeTab === 'bill-wise') {
      renderDataTable(wrap, {
        title: 'Bill-wise Outstanding & Interest',
        rows: cachedData.billWise,
        pageSize: 10,
        filters: [
          {
            id: 'txType',
            label: 'Type',
            options: [
              { value: 'ALL', label: 'Receivables & Payables' },
              { value: 'Sales', label: 'Receivables (Sales)' },
              { value: 'Purchase', label: 'Payables (Purchase)' }
            ],
            predicate: (r, v) => r.transaction_type === v
          },
          {
            id: 'bucket',
            label: 'Aging',
            options: [
              { value: 'ALL', label: 'All Aging Buckets' },
              { value: 'Current / 0-30d', label: '0–30 Days' },
              { value: '31-60 Days', label: '31–60 Days' },
              { value: '61-90 Days', label: '61–90 Days' },
              { value: '90+ Days', label: '90+ Days' }
            ],
            predicate: (r, v) => r.aging_bucket === v
          }
        ],
        columns: [
          { key: 'bill_number', label: 'Bill No' },
          { key: 'party_name', label: 'Party Name' },
          { key: 'company_name', label: 'Company' },
          { key: 'transaction_type', label: 'Ledger', render: (r) => `<span class="ent-badge ${r.transaction_type === 'Sales' ? 'badge-accent' : 'badge-neutral'}">${r.transaction_type === 'Sales' ? 'Receivable' : 'Payable'}</span>` },
          { key: 'due_date', label: 'Due Date', render: (r) => formatDate(r.due_date) },
          { key: 'overdue_days', label: 'Overdue Days', align: 'right', render: (r) => r.overdue_days > 0 ? `<span style="color:var(--danger);font-weight:600;">${r.overdue_days}d</span>` : '0d' },
          { key: 'pending_amount', label: 'Pending', align: 'right', render: (r) => formatINR(r.pending_amount) },
          { key: 'interest_amount', label: 'Accrued Interest', align: 'right', render: (r) => formatINR(r.interest_amount) },
          { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) }
        ]
      });
    } else {
      renderDataTable(wrap, {
        title: 'Party Ledger & Interest Summary',
        rows: cachedData.partyLedger,
        pageSize: 10,
        columns: [
          { key: 'party_name', label: 'Party Name' },
          { key: 'ledger_type', label: 'Type', render: (r) => `<span class="ent-badge ${r.ledger_type === 'Receivable' ? 'badge-accent' : 'badge-neutral'}">${esc(r.ledger_type)}</span>` },
          { key: 'bill_count', label: 'Open Bills', align: 'right' },
          { key: 'total_billed', label: 'Total Billed', align: 'right', render: (r) => formatINR(r.total_billed) },
          { key: 'total_paid', label: 'Settled', align: 'right', render: (r) => formatINR(r.total_paid) },
          { key: 'pending_amount', label: 'Balance Due', align: 'right', render: (r) => `<strong>${formatINR(r.pending_amount)}</strong>` },
          { key: 'max_overdue_days', label: 'Max Overdue', align: 'right', render: (r) => `${r.max_overdue_days}d` },
          { key: 'accrued_interest', label: `Interest (${interestRate}%)`, align: 'right', render: (r) => formatINR(r.accrued_interest) }
        ]
      });
    }
  }

  async function loadData() {
    renderFilterBar(document.getElementById('out-filter-bar'), {
      onApply: () => { onFilterApplied(); loadData(); }
    });

    cachedData = await apiFetch(`/api/analytics/outstanding?${getQueryString({ interestRate })}`);

    document.getElementById('out-kpis').innerHTML = [
      renderKpiCard({ label: 'Total Receivables', value: formatINR(cachedData.kpis.totalReceivables, true), subtext: formatINR(cachedData.kpis.totalReceivables) }),
      renderKpiCard({ label: 'Total Payables', value: formatINR(cachedData.kpis.totalPayables, true), subtext: formatINR(cachedData.kpis.totalPayables) }),
      renderKpiCard({ label: 'Overdue > 90 Days', value: formatINR(cachedData.kpis.overdue90Plus, true), subtext: 'High-priority collection' }),
      renderKpiCard({ label: `Accrued Interest (${interestRate}%)`, value: formatINR(cachedData.kpis.totalInterestReceivable, true), subtext: 'Calculated on overdue days' })
    ].join('');

    mountChart('chart-out-aging', {
      grid: { left: 12, right: 12, top: 18, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: { type: 'category', data: cachedData.agingAnalysis.map((a) => a.bucket), axisLine: { lineStyle: { color: '#E5E7EB' } }, axisTick: { show: false }, axisLabel: { color: '#6B7280', fontSize: 11 } },
      yAxis: { type: 'value', splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#6B7280', fontSize: 11, formatter: (v) => `${(v / 100000).toFixed(0)}L` } },
      series: [
        { name: 'Receivable', type: 'bar', barMaxWidth: 20, itemStyle: { color: '#5B7FFF', borderRadius: [4, 4, 0, 0] }, data: cachedData.agingAnalysis.map((a) => a.receivable) },
        { name: 'Payable', type: 'bar', barMaxWidth: 20, itemStyle: { color: '#CBD5E1', borderRadius: [4, 4, 0, 0] }, data: cachedData.agingAnalysis.map((a) => a.payable) }
      ]
    });

    const topLed = cachedData.partyLedger.slice(0, 7);
    mountChart('chart-out-parties', {
      grid: { left: 10, right: 18, top: 12, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: { type: 'value', splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#6B7280', fontSize: 11, formatter: (v) => `${(v / 100000).toFixed(0)}L` } },
      yAxis: { type: 'category', data: topLed.map((p) => p.party_name), axisLine: { lineStyle: { color: '#E5E7EB' } }, axisTick: { show: false }, axisLabel: { color: '#111827', fontSize: 11.5 } },
      series: [{ name: 'Pending Balance', type: 'bar', barMaxWidth: 16, itemStyle: { color: '#D97706', borderRadius: [0, 4, 4, 0] }, data: topLed.map((p) => p.pending_amount) }]
    });

    renderActiveTable();
    refreshIcons(container);
  }

  document.getElementById('out-interest-rate').addEventListener('change', (e) => {
    interestRate = Number(e.target.value) || 15;
    loadData();
  });

  document.querySelectorAll('#out-tabs .ent-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#out-tabs .ent-tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeTab = btn.dataset.tab;
      renderActiveTable();
    });
  });

  await loadData();
}
