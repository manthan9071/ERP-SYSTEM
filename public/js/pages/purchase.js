import { apiFetch, getQueryString, canEditModule, showToast } from '../api.js';
import { formatINR, formatNumber, formatDate, statusBadge, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { mountChart } from '../components/chartWrapper.js';
import { renderDataTable } from '../components/dataTable.js';
import { openPurchaseEntryModal, openPaymentUpdateModal } from '../components/entryModals.js';

export async function renderPurchasePage(container, { onFilterApplied }) {
  const canEdit = canEditModule('purchase');
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Purchase Analysis</h1>
        <p class="page-subtitle">Track yarn, grey fabric, and raw material procurement across firms.</p>
      </div>
      ${canEdit ? `
        <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-add-purchase">
          <i data-lucide="plus" class="icon-14"></i> Add Purchase Entry
        </button>
      ` : ''}
    </div>
    <div id="pur-filter-bar"></div>
    <div id="pur-kpis" class="kpi-grid"></div>
    <div class="charts-grid-2">
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Monthly Purchase Trend</h3>
            <div class="ent-card-subtitle">Total billed vs paid amount (INR)</div>
          </div>
        </div>
        <div id="chart-pur-monthly" class="chart-box"></div>
      </div>
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Quality-wise Purchase Mix</h3>
            <div class="ent-card-subtitle">Top yarn & grey qualities by value</div>
          </div>
        </div>
        <div id="chart-pur-quality" class="chart-box"></div>
      </div>
    </div>
    <div class="charts-grid-2">
      <div id="pur-party-table"></div>
      <div id="pur-quality-table"></div>
    </div>
    <div class="mt-3" id="pur-bills-table"></div>
  `;

  async function loadData() {
    renderFilterBar(document.getElementById('pur-filter-bar'), {
      onApply: () => { onFilterApplied(); loadData(); }
    });

    const data = await apiFetch(`/api/analytics/purchase?${getQueryString()}`);

    document.getElementById('pur-kpis').innerHTML = [
      renderKpiCard({ label: 'Total Purchase Amount', value: formatINR(data.kpis.totalAmount, true), subtext: `${data.kpis.billCount} purchase bills` }),
      renderKpiCard({ label: 'Purchase Quantity', value: formatNumber(data.kpis.totalQuantity), subtext: 'Total Mtrs / Kgs procured' }),
      renderKpiCard({ label: 'Paid Amount', value: formatINR(data.kpis.paidAmount, true), subtext: formatINR(data.kpis.paidAmount) }),
      renderKpiCard({ label: 'Pending Payable', value: formatINR(data.kpis.pendingAmount, true), subtext: formatINR(data.kpis.pendingAmount) })
    ].join('');

    mountChart('chart-pur-monthly', {
      grid: { left: 12, right: 12, top: 18, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis' },
      xAxis: {
        type: 'category',
        data: data.monthlyTrend.map((m) => m.label),
        axisLine: { lineStyle: { color: '#E5E7EB' } },
        axisTick: { show: false },
        axisLabel: { color: '#6B7280', fontSize: 11 }
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { color: '#6B7280', fontSize: 11, formatter: (v) => `${(v / 100000).toFixed(0)}L` }
      },
      series: [
        { name: 'Purchase Amount', type: 'bar', barMaxWidth: 18, itemStyle: { color: '#5B7FFF', borderRadius: [4, 4, 0, 0] }, data: data.monthlyTrend.map((m) => m.amount) },
        { name: 'Paid Amount', type: 'line', smooth: 0.25, lineStyle: { color: '#16A34A', width: 2 }, itemStyle: { color: '#16A34A' }, data: data.monthlyTrend.map((m) => m.paid) }
      ]
    });

    const topQ = data.qualityWise.slice(0, 7);
    mountChart('chart-pur-quality', {
      grid: { left: 10, right: 18, top: 12, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: { type: 'value', splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#6B7280', fontSize: 11, formatter: (v) => `${(v / 100000).toFixed(0)}L` } },
      yAxis: { type: 'category', data: topQ.map((q) => q.quality_name), axisLine: { lineStyle: { color: '#E5E7EB' } }, axisTick: { show: false }, axisLabel: { color: '#111827', fontSize: 11.5 } },
      series: [{ name: 'Purchase Value', type: 'bar', barMaxWidth: 16, itemStyle: { color: '#5B7FFF', borderRadius: [0, 4, 4, 0] }, data: topQ.map((q) => q.amount) }]
    });

    renderDataTable(document.getElementById('pur-party-table'), {
      title: 'Party-wise Purchase Analysis',
      rows: data.partyWise,
      pageSize: 6,
      columns: [
        { key: 'party_name', label: 'Supplier Name' },
        { key: 'bills', label: 'Bills', align: 'right' },
        { key: 'quantity', label: 'Qty', align: 'right', render: (r) => formatNumber(r.quantity) },
        { key: 'amount', label: 'Amount', align: 'right', render: (r) => formatINR(r.amount) },
        { key: 'pending', label: 'Pending', align: 'right', render: (r) => formatINR(r.pending) }
      ]
    });

    renderDataTable(document.getElementById('pur-quality-table'), {
      title: 'Quality-wise Analysis',
      rows: data.qualityWise,
      pageSize: 6,
      columns: [
        { key: 'quality_name', label: 'Quality' },
        { key: 'quantity', label: 'Quantity', align: 'right', render: (r) => `${formatNumber(r.quantity)} ${esc(r.unit)}` },
        { key: 'avgRate', label: 'Avg Rate', align: 'right', render: (r) => formatINR(r.avgRate) },
        { key: 'amount', label: 'Total Amount', align: 'right', render: (r) => formatINR(r.amount) }
      ]
    });

    renderDataTable(document.getElementById('pur-bills-table'), {
      title: 'Purchase Register',
      rows: data.bills,
      pageSize: 8,
      columns: [
        { key: 'bill_number', label: 'Bill No' },
        { key: 'transaction_date', label: 'Date', render: (r) => formatDate(r.transaction_date) },
        { key: 'company_name', label: 'Company' },
        { key: 'party_name', label: 'Supplier' },
        { key: 'quality_name', label: 'Quality' },
        { key: 'total_amount', label: 'Amount', align: 'right', render: (r) => formatINR(r.total_amount) },
        { key: 'pending_amount', label: 'Pending', align: 'right', render: (r) => formatINR(r.pending_amount) },
        { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) },
        ...(canEdit ? [{
          key: 'id',
          label: 'Actions',
          sortable: false,
          render: (r) => `
            <div class="d-inline-flex gap-1">
              ${r.pending_amount > 0 ? `<button type="button" class="btn-enterprise btn-enterprise-sm pur-pay-btn" data-id="${esc(r.id)}">Pay</button>` : ''}
              <button type="button" class="btn-enterprise btn-enterprise-sm text-danger pur-del-btn" data-id="${esc(r.id)}">Delete</button>
            </div>
          `
        }] : [])
      ],
      onExport: () => { window.location.href = `/api/transactions/export?${getQueryString({ type: 'Purchase' })}`; }
    });

    if (canEdit) {
      document.querySelectorAll('.pur-pay-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const bill = data.bills.find((b) => b.id === btn.dataset.id);
          if (bill) openPaymentUpdateModal({ mode: 'Purchase', bill, onSaved: loadData });
        });
      });
      document.querySelectorAll('.pur-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!window.confirm('Delete this purchase bill?')) return;
          await apiFetch(`/api/entries/purchase/${btn.dataset.id}`, { method: 'DELETE' });
          showToast('Purchase bill removed');
          loadData();
        });
      });
    }

    refreshIcons(container);
  }

  document.getElementById('btn-add-purchase')?.addEventListener('click', () => openPurchaseEntryModal({ onSaved: loadData }));

  await loadData();
}
