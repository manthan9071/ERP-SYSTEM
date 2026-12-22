import { apiFetch, getQueryString, showToast } from '../api.js';
import { formatINR, formatNumber, esc, refreshIcons } from '../formatters.js';
import { renderDataTable } from '../components/dataTable.js';

const DATASET_SCHEMA = {
  transactions: {
    label: 'Transactions (Purchase & Sales)',
    columns: [
      { key: 'bill_number', label: 'Bill Number' },
      { key: 'transaction_date', label: 'Date' },
      { key: 'month', label: 'Month' },
      { key: 'company_name', label: 'Company' },
      { key: 'firm_name', label: 'Firm' },
      { key: 'party_name', label: 'Party Name' },
      { key: 'transaction_type', label: 'Type' },
      { key: 'quality_name', label: 'Quality' },
      { key: 'quantity', label: 'Quantity', numeric: true },
      { key: 'total_amount', label: 'Total Amount', currency: true },
      { key: 'paid_amount', label: 'Paid Amount', currency: true },
      { key: 'pending_amount', label: 'Pending Amount', currency: true },
      { key: 'status', label: 'Status' }
    ],
    groupOptions: ['none', 'company_name', 'firm_name', 'party_name', 'quality_name', 'month', 'transaction_type']
  },
  production: {
    label: 'Production Logs',
    columns: [
      { key: 'log_date', label: 'Log Date' },
      { key: 'month', label: 'Month' },
      { key: 'company_name', label: 'Company' },
      { key: 'machine_code', label: 'Machine' },
      { key: 'machine_type', label: 'Machine Type' },
      { key: 'quality_name', label: 'Quality' },
      { key: 'target_qty', label: 'Target Qty', numeric: true },
      { key: 'actual_qty', label: 'Actual Qty', numeric: true },
      { key: 'efficiency_pct', label: 'Efficiency %', numeric: true }
    ],
    groupOptions: ['none', 'company_name', 'machine_code', 'quality_name', 'month']
  },
  outstanding: {
    label: 'Party Outstanding & Aging',
    columns: [
      { key: 'bill_number', label: 'Bill No' },
      { key: 'company_name', label: 'Company' },
      { key: 'party_name', label: 'Party Name' },
      { key: 'transaction_type', label: 'Type' },
      { key: 'aging_bucket', label: 'Aging Bucket' },
      { key: 'overdue_days', label: 'Overdue Days', numeric: true },
      { key: 'pending_amount', label: 'Pending Amount', currency: true },
      { key: 'interest_amount', label: 'Interest Amount', currency: true }
    ],
    groupOptions: ['none', 'company_name', 'party_name', 'aging_bucket']
  },
  payroll: {
    label: 'Employee & Payroll',
    columns: [
      { key: 'emp_code', label: 'Emp Code' },
      { key: 'employee_name', label: 'Employee' },
      { key: 'company_name', label: 'Company' },
      { key: 'department', label: 'Department' },
      { key: 'payroll_month', label: 'Month' },
      { key: 'gross_salary', label: 'Gross Salary', currency: true },
      { key: 'net_salary', label: 'Net Salary', currency: true },
      { key: 'paid_amount', label: 'Paid', currency: true },
      { key: 'pending_amount', label: 'Pending', currency: true }
    ],
    groupOptions: ['none', 'company_name', 'department', 'payroll_month']
  }
};

export async function renderCustomReportsPage(container) {
  let builder = {
    dataset: 'transactions',
    columns: ['company_name', 'transaction_type', 'total_amount', 'paid_amount', 'pending_amount'],
    groupBy: 'company_name',
    filterType: 'ALL',
    aggregation: 'SUM',
    sortBy: 'total_amount',
    sortDir: 'desc'
  };

  let savedReports = await apiFetch('/api/reports/saved');

  function renderBuilderShell() {
    const schema = DATASET_SCHEMA[builder.dataset];
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Custom Reports</h1>
          <p class="page-subtitle">Build dynamic grouped reports, save templates, and export to Excel or PDF.</p>
        </div>
        <div class="d-flex gap-2 no-print">
          <button type="button" class="btn-enterprise" id="cr-export-pdf"><i data-lucide="printer" class="icon-14"></i> Export PDF</button>
          <button type="button" class="btn-enterprise btn-enterprise-primary" id="cr-export-xlsx"><i data-lucide="download" class="icon-14"></i> Export Excel</button>
        </div>
      </div>

      <div class="row g-3 mb-3 no-print">
        <div class="col-lg-8">
          <div class="ent-card">
            <div class="ent-card-header">
              <h3 class="section-title">Report Builder</h3>
              <button type="button" class="btn-enterprise btn-enterprise-sm" id="cr-save-btn">
                <i data-lucide="bookmark" class="icon-14"></i> Save Report
              </button>
            </div>

            <div class="row g-3 mb-3">
              <div class="col-md-3">
                <label class="filter-label">Dataset</label>
                <select id="cr-dataset" class="filter-control w-100">
                  ${Object.entries(DATASET_SCHEMA).map(([k, v]) => `<option value="${k}" ${builder.dataset === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-3">
                <label class="filter-label">Group By</label>
                <select id="cr-groupby" class="filter-control w-100">
                  ${schema.groupOptions.map((g) => `<option value="${g}" ${builder.groupBy === g ? 'selected' : ''}>${g === 'none' ? 'No Grouping (Raw)' : g.replace(/_/g, ' ')}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-2">
                <label class="filter-label">Aggregation</label>
                <select id="cr-agg" class="filter-control w-100">
                  ${['SUM', 'AVG', 'COUNT', 'MIN', 'MAX'].map((a) => `<option value="${a}" ${builder.aggregation === a ? 'selected' : ''}>${a}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-2">
                <label class="filter-label">Sort By</label>
                <select id="cr-sortby" class="filter-control w-100">
                  ${schema.columns.map((c) => `<option value="${c.key}" ${builder.sortBy === c.key ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-2">
                <label class="filter-label">Order</label>
                <select id="cr-sortdir" class="filter-control w-100">
                  <option value="desc" ${builder.sortDir === 'desc' ? 'selected' : ''}>Desc</option>
                  <option value="asc" ${builder.sortDir === 'asc' ? 'selected' : ''}>Asc</option>
                </select>
              </div>
            </div>

            <div class="mb-3">
              <label class="filter-label d-block mb-2">Select Columns</label>
              <div class="d-flex flex-wrap gap-2">
                ${schema.columns.map((c) => `
                  <label class="d-inline-flex align-items-center gap-1 px-2 py-1 border rounded" style="font-size:12.5px;cursor:pointer;background:#F8FAFC;">
                    <input type="checkbox" class="cr-col-cb" value="${c.key}" ${builder.columns.includes(c.key) ? 'checked' : ''} />
                    <span>${esc(c.label)}</span>
                  </label>
                `).join('')}
              </div>
            </div>

            <div class="d-flex justify-content-between align-items-center pt-2 border-top">
              <div class="d-flex align-items-center gap-2">
                ${builder.dataset === 'transactions' ? `
                  <label class="filter-label m-0">Type Filter:</label>
                  <select id="cr-filter-type" class="filter-control" style="height:30px;">
                    <option value="ALL" ${builder.filterType === 'ALL' ? 'selected' : ''}>All (Purchase &amp; Sales)</option>
                    <option value="Sales" ${builder.filterType === 'Sales' ? 'selected' : ''}>Sales Only</option>
                    <option value="Purchase" ${builder.filterType === 'Purchase' ? 'selected' : ''}>Purchase Only</option>
                  </select>
                ` : '<span class="text-secondary" style="font-size:12px;">Global company &amp; FY filters apply automatically.</span>'}
              </div>
              <button type="button" class="btn-enterprise btn-enterprise-primary btn-enterprise-sm" id="cr-run-btn">
                <i data-lucide="play" class="icon-14"></i> Run Report
              </button>
            </div>
          </div>
        </div>

        <div class="col-lg-4">
          <div class="ent-card h-100">
            <div class="ent-card-header">
              <h3 class="section-title">Saved Reports</h3>
              <span class="ent-badge badge-neutral">${savedReports.length}</span>
            </div>
            <div class="d-flex flex-column gap-2" id="cr-saved-list">
              ${savedReports.length === 0 ? '<div class="text-secondary" style="font-size:12.5px;">No saved reports yet.</div>' : ''}
              ${savedReports.map((r) => `
                <div class="d-flex align-items-center justify-content-between p-2 border rounded" style="border-color:var(--border-color);">
                  <div style="min-width:0;cursor:pointer;" class="cr-load-saved" data-rep-id="${esc(r.id)}">
                    <div class="text-truncate fw-medium" style="font-size:13px;">${esc(r.name)}</div>
                    <div style="font-size:11.5px;color:#6B7280;">${esc(r.dataset)} · ${esc(r.created_by)}</div>
                  </div>
                  <button type="button" class="btn-enterprise btn-enterprise-sm cr-del-saved" data-rep-id="${esc(r.id)}" title="Delete">
                    <i data-lucide="trash-2" class="icon-14"></i>
                  </button>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>

      <div id="cr-result-table"></div>
    `;

    bindEvents();
    runReport();
    refreshIcons(container);
  }

  async function runReport() {
    const res = await apiFetch(`/api/reports/run?${getQueryString()}`, {
      method: 'POST',
      body: JSON.stringify(builder)
    });

    const schemaCols = Object.fromEntries(DATASET_SCHEMA[builder.dataset].columns.map((c) => [c.key, c]));
    const tableCols = res.columns.map((colKey) => {
      const def = schemaCols[colKey] || {};
      const isCurrency = def.currency || ['total_amount', 'paid_amount', 'pending_amount', 'gross_salary', 'net_salary', 'interest_amount'].includes(colKey);
      const isNumeric = def.numeric || isCurrency || colKey === 'record_count';
      return {
        key: colKey,
        label: colKey === 'record_count' ? 'Records' : (def.label || colKey.replace(/_/g, ' ')),
        align: isNumeric ? 'right' : 'left',
        render: (r) => {
          const val = r[colKey];
          if (isCurrency && typeof val === 'number') return formatINR(val);
          if (isNumeric && typeof val === 'number') return formatNumber(val);
          return esc(val ?? '—');
        }
      };
    });

    renderDataTable(document.getElementById('cr-result-table'), {
      title: 'Report Preview',
      subtitle: `${res.totalCount} rows · Grouped by ${builder.groupBy === 'none' ? 'None' : builder.groupBy}`,
      rows: res.rows,
      columns: tableCols,
      pageSize: 12
    });
  }

  function bindEvents() {
    document.getElementById('cr-dataset').addEventListener('change', (e) => {
      builder.dataset = e.target.value;
      const cols = DATASET_SCHEMA[builder.dataset].columns;
      builder.columns = cols.slice(0, 5).map((c) => c.key);
      builder.groupBy = DATASET_SCHEMA[builder.dataset].groupOptions[1] || 'none';
      builder.sortBy = cols[cols.length - 1].key;
      renderBuilderShell();
    });

    document.getElementById('cr-groupby').addEventListener('change', (e) => { builder.groupBy = e.target.value; });
    document.getElementById('cr-agg').addEventListener('change', (e) => { builder.aggregation = e.target.value; });
    document.getElementById('cr-sortby').addEventListener('change', (e) => { builder.sortBy = e.target.value; });
    document.getElementById('cr-sortdir').addEventListener('change', (e) => { builder.sortDir = e.target.value; });
    const ft = document.getElementById('cr-filter-type');
    if (ft) ft.addEventListener('change', (e) => { builder.filterType = e.target.value; });

    container.querySelectorAll('.cr-col-cb').forEach((cb) => {
      cb.addEventListener('change', () => {
        builder.columns = [...container.querySelectorAll('.cr-col-cb:checked')].map((x) => x.value);
      });
    });

    document.getElementById('cr-run-btn').addEventListener('click', runReport);

    document.getElementById('cr-save-btn').addEventListener('click', async () => {
      const name = window.prompt('Enter a name for this custom report:', `${DATASET_SCHEMA[builder.dataset].label} Report`);
      if (!name) return;
      await apiFetch('/api/reports/saved', {
        method: 'POST',
        body: JSON.stringify({ name, dataset: builder.dataset, config: { ...builder } })
      });
      savedReports = await apiFetch('/api/reports/saved');
      showToast('Custom report saved');
      renderBuilderShell();
    });

    container.querySelectorAll('.cr-load-saved').forEach((el) => {
      el.addEventListener('click', () => {
        const rep = savedReports.find((r) => r.id === el.dataset.repId);
        if (!rep) return;
        builder = { dataset: rep.dataset, ...rep.config };
        renderBuilderShell();
      });
    });

    container.querySelectorAll('.cr-del-saved').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await apiFetch(`/api/reports/saved/${btn.dataset.repId}`, { method: 'DELETE' });
        savedReports = await apiFetch('/api/reports/saved');
        showToast('Saved report removed');
        renderBuilderShell();
      });
    });

    document.getElementById('cr-export-pdf').addEventListener('click', () => window.print());

    document.getElementById('cr-export-xlsx').addEventListener('click', async () => {
      const resp = await fetch(`/api/reports/export?${getQueryString()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(builder)
      });
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `custom_report_${builder.dataset}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  renderBuilderShell();
}
