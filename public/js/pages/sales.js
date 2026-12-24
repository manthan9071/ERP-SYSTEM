import { apiFetch, getQueryString, canEditModule, showToast } from '../api.js';
import { formatINR, formatNumber, formatDate, statusBadge, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { mountChart } from '../components/chartWrapper.js';
import { renderDataTable } from '../components/dataTable.js';
import { openSalesEntryModal, openPaymentUpdateModal, openTaxInvoiceModal } from '../components/entryModals.js';

export async function renderSalesPage(container, { onFilterApplied }) {
  const canEdit = canEditModule('sales');
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Sales Analysis</h1>
        <p class="page-subtitle">Revenue, fabric dispatches, collections, and customer performance.</p>
      </div>
      ${canEdit ? `
        <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-add-sales">
          <i data-lucide="plus" class="icon-14"></i> Add Sales Entry
        </button>
      ` : ''}
    </div>
    <div id="sal-filter-bar"></div>
    <div id="sal-kpis" class="kpi-grid"></div>
    <div class="charts-grid-2">
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Monthly Sales Revenue</h3>
            <div class="ent-card-subtitle">Invoiced sales vs collections (INR)</div>
          </div>
        </div>
        <div id="chart-sal-monthly" class="chart-box"></div>
      </div>
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Top Customers by Revenue</h3>
            <div class="ent-card-subtitle">Party-wise sales concentration</div>
          </div>
        </div>
        <div id="chart-sal-party" class="chart-box"></div>
      </div>
    </div>
    <div class="charts-grid-2">
      <div id="sal-party-table"></div>
      <div id="sal-quality-table"></div>
    </div>
    <div class="mt-3" id="sal-bills-table"></div>
  `;

  async function loadData() {
    renderFilterBar(document.getElementById('sal-filter-bar'), {
      onApply: () => { onFilterApplied(); loadData(); }
    });

    const data = await apiFetch(`/api/analytics/sales?${getQueryString()}`);

    document.getElementById('sal-kpis').innerHTML = [
      renderKpiCard({ label: 'Total Sales Amount', value: formatINR(data.kpis.totalAmount, true), subtext: `${data.kpis.billCount} invoices issued` }),
      renderKpiCard({ label: 'Sales Quantity', value: formatNumber(data.kpis.totalQuantity), subtext: 'Meters / Kgs dispatched' }),
      renderKpiCard({ label: 'Total Received', value: formatINR(data.kpis.paidAmount, true), subtext: formatINR(data.kpis.paidAmount) }),
      renderKpiCard({ label: 'Sales Outstanding', value: formatINR(data.kpis.pendingAmount, true), subtext: formatINR(data.kpis.pendingAmount) })
    ].join('');

    mountChart('chart-sal-monthly', {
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
        { name: 'Sales Revenue', type: 'bar', barMaxWidth: 18, itemStyle: { color: '#5B7FFF', borderRadius: [4, 4, 0, 0] }, data: data.monthlyTrend.map((m) => m.amount) },
        { name: 'Collected', type: 'line', smooth: 0.25, lineStyle: { color: '#16A34A', width: 2 }, itemStyle: { color: '#16A34A' }, data: data.monthlyTrend.map((m) => m.paid) }
      ]
    });

    const topP = data.partyWise.slice(0, 7);
    mountChart('chart-sal-party', {
      grid: { left: 10, right: 18, top: 12, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: { type: 'value', splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#6B7280', fontSize: 11, formatter: (v) => `${(v / 100000).toFixed(0)}L` } },
      yAxis: { type: 'category', data: topP.map((p) => p.party_name), axisLine: { lineStyle: { color: '#E5E7EB' } }, axisTick: { show: false }, axisLabel: { color: '#111827', fontSize: 11.5 } },
      series: [{ name: 'Sales Amount', type: 'bar', barMaxWidth: 16, itemStyle: { color: '#5B7FFF', borderRadius: [0, 4, 4, 0] }, data: topP.map((p) => p.amount) }]
    });

    renderDataTable(document.getElementById('sal-party-table'), {
      title: 'Party-wise Sales',
      rows: data.partyWise,
      pageSize: 6,
      columns: [
        { key: 'party_name', label: 'Buyer Name' },
        { key: 'bills', label: 'Invoices', align: 'right' },
        { key: 'amount', label: 'Sales', align: 'right', render: (r) => formatINR(r.amount) },
        { key: 'paid', label: 'Received', align: 'right', render: (r) => formatINR(r.paid) },
        { key: 'pending', label: 'Outstanding', align: 'right', render: (r) => formatINR(r.pending) }
      ]
    });

    renderDataTable(document.getElementById('sal-quality-table'), {
      title: 'Quality-wise Sales',
      rows: data.qualityWise,
      pageSize: 6,
      columns: [
        { key: 'quality_name', label: 'Fabric / Yarn Quality' },
        { key: 'quantity', label: 'Qty Sold', align: 'right', render: (r) => `${formatNumber(r.quantity)} ${esc(r.unit)}` },
        { key: 'avgRate', label: 'Avg Rate', align: 'right', render: (r) => formatINR(r.avgRate) },
        { key: 'amount', label: 'Revenue', align: 'right', render: (r) => formatINR(r.amount) }
      ]
    });

    renderDataTable(document.getElementById('sal-bills-table'), {
      title: 'Sales Invoices',
      rows: data.bills,
      pageSize: 8,
      columns: [
        { key: 'bill_number', label: 'Invoice No' },
        { key: 'transaction_date', label: 'Date', render: (r) => formatDate(r.transaction_date) },
        { key: 'company_name', label: 'Company' },
        { key: 'party_name', label: 'Customer' },
        { key: 'quality_name', label: 'Quality' },
        { key: 'total_amount', label: 'Amount', align: 'right', render: (r) => formatINR(r.total_amount) },
        { key: 'paid_amount', label: 'Received', align: 'right', render: (r) => formatINR(r.paid_amount) },
        { key: 'pending_amount', label: 'Outstanding', align: 'right', render: (r) => formatINR(r.pending_amount) },
        { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) },
        {
          key: 'id',
          label: 'Actions',
          sortable: false,
          render: (r) => `
            <div class="d-inline-flex gap-1">
              <button type="button" class="btn-enterprise btn-enterprise-sm sal-inv-btn" data-id="${esc(r.id)}">Invoice</button>
              ${canEdit && r.pending_amount > 0 ? `<button type="button" class="btn-enterprise btn-enterprise-sm sal-rec-btn" data-id="${esc(r.id)}">Receive</button>` : ''}
              ${canEdit ? `<button type="button" class="btn-enterprise btn-enterprise-sm text-danger sal-del-btn" data-id="${esc(r.id)}">Delete</button>` : ''}
            </div>
          `
        }
      ],
      onExport: () => { window.location.href = `/api/transactions/export?${getQueryString({ type: 'Sales' })}`; }
    });

    document.querySelectorAll('.sal-inv-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bill = data.bills.find((b) => b.id === btn.dataset.id);
        if (bill) openTaxInvoiceModal(bill);
      });
    });

    if (canEdit) {
      document.querySelectorAll('.sal-rec-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const bill = data.bills.find((b) => b.id === btn.dataset.id);
          if (bill) openPaymentUpdateModal({ mode: 'Sales', bill, onSaved: loadData });
        });
      });
      document.querySelectorAll('.sal-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!window.confirm('Delete this sales invoice?')) return;
          await apiFetch(`/api/entries/sales/${btn.dataset.id}`, { method: 'DELETE' });
          showToast('Sales invoice removed');
          loadData();
        });
      });
    }

    refreshIcons(container);
  }

  document.getElementById('btn-add-sales')?.addEventListener('click', () => openSalesEntryModal({ onSaved: loadData }));

  await loadData();
}
