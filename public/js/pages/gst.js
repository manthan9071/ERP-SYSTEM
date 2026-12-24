import { apiFetch, getQueryString } from '../api.js';
import { formatINR, formatDate, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { renderDataTable } from '../components/dataTable.js';

export async function renderGstPage(container, { onFilterApplied }) {
  let activeTab = 'gstr1';
  let cached = null;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">GST &amp; Tax Returns (GSTR-1 / 2B / 3B)</h1>
        <p class="page-subtitle">Outward Sales GST liability, Purchase Input Tax Credit (ITC), and Net GST Payable / Claim Summary.</p>
      </div>
      <div class="d-flex gap-2">
        <button type="button" class="btn-enterprise" id="btn-export-gstr1"><i data-lucide="download" class="icon-14"></i> Export GSTR-1</button>
        <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-export-gstr2b"><i data-lucide="download" class="icon-14"></i> Export ITC (GSTR-2B)</button>
      </div>
    </div>

    <div id="gst-filter-bar"></div>
    <div id="gst-kpis" class="kpi-grid"></div>

    <div class="ent-card ent-card-flush mb-4" id="gst-3b-card"></div>

    <div class="ent-tabs" id="gst-tabs">
      <button type="button" class="ent-tab-btn active" data-tab="gstr1">GSTR-1 (Outward Sales)</button>
      <button type="button" class="ent-tab-btn" data-tab="gstr2b">GSTR-2B / ITC (Purchases &amp; Expenses)</button>
    </div>
    <div id="gst-detail-table"></div>
  `;

  function renderDetail() {
    if (!cached) return;
    const rows = activeTab === 'gstr1' ? cached.gstr1 : cached.gstr2b;
    renderDataTable(document.getElementById('gst-detail-table'), {
      title: activeTab === 'gstr1' ? 'GSTR-1 Outward Supplies Register' : 'Eligible Input Tax Credit (ITC) Register',
      rows,
      pageSize: 12,
      columns: [
        { key: 'billDate', label: 'Date', render: (r) => formatDate(r.billDate) },
        { key: 'billNumber', label: 'Invoice / Bill No', render: (r) => `<strong>${esc(r.billNumber)}</strong>` },
        { key: 'firmName', label: 'Firm' },
        { key: 'partyName', label: 'Party Name' },
        { key: 'partyGstin', label: 'Party GSTIN' },
        { key: 'invoiceType', label: 'Category', render: (r) => `<span class="ent-badge ${r.invoiceType === 'B2B' ? 'badge-accent' : 'badge-neutral'}">${esc(r.invoiceType)}</span>` },
        { key: 'supplyType', label: 'Supply' },
        { key: 'taxableAmount', label: 'Taxable', align: 'right', render: (r) => formatINR(r.taxableAmount) },
        { key: 'cgstAmount', label: 'CGST', align: 'right', render: (r) => formatINR(r.cgstAmount) },
        { key: 'sgstAmount', label: 'SGST', align: 'right', render: (r) => formatINR(r.sgstAmount) },
        { key: 'igstAmount', label: 'IGST', align: 'right', render: (r) => formatINR(r.igstAmount) },
        { key: 'totalAmount', label: 'Total', align: 'right', render: (r) => `<strong>${formatINR(r.totalAmount)}</strong>` }
      ]
    });
  }

  async function loadData() {
    renderFilterBar(document.getElementById('gst-filter-bar'), {
      onApply: () => { onFilterApplied(); loadData(); }
    });

    cached = await apiFetch(`/api/accounting/gst?${getQueryString()}`);
    const g = cached.gstr3b;

    document.getElementById('gst-kpis').innerHTML = [
      renderKpiCard({ label: 'Outward Tax Liability (GSTR-1)', value: formatINR(g.outward.totalTax), subtext: `Taxable Sales: ${formatINR(g.outward.taxable, true)}` }),
      renderKpiCard({ label: 'Eligible Input Tax Credit (ITC)', value: formatINR(g.itc.totalTax), subtext: `Taxable Purchases: ${formatINR(g.itc.taxable, true)}` }),
      renderKpiCard({ label: 'Net GST Payable (Cash)', value: formatINR(g.netGstPayable), subtext: 'After ITC set-off' }),
      renderKpiCard({ label: 'Excess ITC Carryforward', value: formatINR(g.itcCarryForward), subtext: 'Available ITC credit balance' })
    ].join('');

    document.getElementById('gst-3b-card').innerHTML = `
      <div class="ent-card-header ent-card-header-bordered">
        <div>
          <h3 class="section-title">GSTR-3B Tax &amp; ITC Set-Off Summary</h3>
          <div class="ent-card-subtitle">Tax Head-wise Liability vs Input Tax Credit (Dava / Claim)</div>
        </div>
      </div>
      <div class="ent-table-scroll">
        <table class="ent-table">
          <thead>
            <tr>
              <th>Tax Component</th>
              <th class="text-num">Outward Tax (Sales)</th>
              <th class="text-num">Input Tax Credit (Purchase + Exp)</th>
              <th class="text-num">Net Payable / (Credit)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="fw-medium">CGST</td>
              <td class="text-num">${formatINR(g.outward.cgst)}</td>
              <td class="text-num">${formatINR(g.itc.cgst)}</td>
              <td class="text-num fw-semibold">${formatINR(g.netCgst)}</td>
            </tr>
            <tr>
              <td class="fw-medium">SGST / UTGST</td>
              <td class="text-num">${formatINR(g.outward.sgst)}</td>
              <td class="text-num">${formatINR(g.itc.sgst)}</td>
              <td class="text-num fw-semibold">${formatINR(g.netSgst)}</td>
            </tr>
            <tr>
              <td class="fw-medium">IGST</td>
              <td class="text-num">${formatINR(g.outward.igst)}</td>
              <td class="text-num">${formatINR(g.itc.igst)}</td>
              <td class="text-num fw-semibold">${formatINR(g.netIgst)}</td>
            </tr>
            <tr>
              <td><strong>Total</strong></td>
              <td class="text-num"><strong>${formatINR(g.outward.totalTax)}</strong></td>
              <td class="text-num"><strong>${formatINR(g.itc.totalTax)}</strong></td>
              <td class="text-num"><strong style="color:${g.netGstPayable > 0 ? 'var(--danger)' : 'var(--success)'};">${g.netGstPayable > 0 ? `${formatINR(g.netGstPayable)} Payable` : `${formatINR(g.itcCarryForward)} ITC Credit`}</strong></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;

    renderDetail();
    refreshIcons(container);
  }

  document.querySelectorAll('#gst-tabs .ent-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#gst-tabs .ent-tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeTab = btn.dataset.tab;
      renderDetail();
    });
  });

  document.getElementById('btn-export-gstr1').addEventListener('click', () => {
    window.location.href = `/api/accounting/gst/export?${getQueryString({ returnType: 'gstr1' })}`;
  });
  document.getElementById('btn-export-gstr2b').addEventListener('click', () => {
    window.location.href = `/api/accounting/gst/export?${getQueryString({ returnType: 'gstr2b' })}`;
  });

  await loadData();
}
