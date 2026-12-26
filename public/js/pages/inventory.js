import { apiFetch, getQueryString, state, canEditModule, showToast, expandSelectedCompanyIds, getScopedCompanies, getScopedFirms } from '../api.js';
import { formatINR, formatNumber, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { renderDataTable } from '../components/dataTable.js';
import { openModal, closeModal } from '../components/modal.js';

export async function renderInventoryPage(container, { onFilterApplied }) {
  const canEdit = canEditModule('inventory');
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Inventory &amp; Stock</h1>
        <p class="page-subtitle">Live yarn, grey, and finished fabric stock derived from Opening + Purchase + Production − Sales.</p>
      </div>
      ${canEdit ? `
        <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-add-opening-stock">
          <i data-lucide="plus" class="icon-14"></i> Add Opening Stock
        </button>
      ` : ''}
    </div>
    <div id="inv-filter-bar"></div>
    <div id="inv-kpis" class="kpi-grid"></div>
    <div id="inv-table"></div>
  `;

  async function loadData() {
    renderFilterBar(document.getElementById('inv-filter-bar'), {
      onApply: () => { onFilterApplied(); loadData(); }
    });

    const data = await apiFetch(`/api/accounting/inventory?${getQueryString()}`);

    document.getElementById('inv-kpis').innerHTML = [
      renderKpiCard({ label: 'Active Qualities', value: String(data.kpis.totalQualities), subtext: 'Yarn & fabric varieties' }),
      renderKpiCard({ label: 'Total Inward + Produced', value: formatNumber(data.kpis.totalInwardQty), subtext: 'Opening + Purchase + Loom output' }),
      renderKpiCard({ label: 'Total Sold Qty', value: formatNumber(data.kpis.totalSoldQty), subtext: 'Dispatched via Sales' }),
      renderKpiCard({ label: 'Closing Stock Qty', value: formatNumber(data.kpis.totalClosingQty), subtext: `Est. Value: ${formatINR(data.kpis.estimatedValue, true)}` })
    ].join('');

    renderDataTable(document.getElementById('inv-table'), {
      title: 'Quality-wise Stock Register',
      rows: data.items,
      pageSize: 15,
      columns: [
        { key: 'qualityName', label: 'Quality / Item', render: (r) => `<strong>${esc(r.qualityName)}</strong>` },
        { key: 'unit', label: 'Unit' },
        { key: 'openingQty', label: 'Opening', align: 'right', render: (r) => formatNumber(r.openingQty) },
        { key: 'purchasedQty', label: 'Purchased (+)', align: 'right', render: (r) => formatNumber(r.purchasedQty) },
        { key: 'producedQty', label: 'Produced (+)', align: 'right', render: (r) => formatNumber(r.producedQty) },
        { key: 'soldQty', label: 'Sold (-)', align: 'right', render: (r) => formatNumber(r.soldQty) },
        { key: 'closingQty', label: 'Closing Stock', align: 'right', render: (r) => `<strong style="color:${r.closingQty < 0 ? 'var(--danger)' : 'var(--text-primary)'};">${formatNumber(r.closingQty)}</strong>` },
        { key: 'avgRate', label: 'Avg Rate', align: 'right', render: (r) => formatINR(r.avgRate) },
        { key: 'stockValue', label: 'Est. Value', align: 'right', render: (r) => formatINR(r.stockValue) }
      ]
    });

    refreshIcons(container);
  }

  document.getElementById('btn-add-opening-stock')?.addEventListener('click', () => {
    const companies = getScopedCompanies();
    const firms = getScopedFirms();
    if (companies.length === 0) { showToast('Create a Company first.', 'warning'); return; }
    const selComp = state.filters.companyIds.length === 1 ? state.filters.companyIds[0] : companies[0].id;
    const firmsFor = (cid) => firms.filter((f) => expandSelectedCompanyIds([cid]).includes(f.company_id));

    openModal({
      title: 'Add Opening Stock',
      bodyHtml: `
        <form id="form-opening-stock" class="row g-3">
          <div class="col-md-6">
            <label class="filter-label">Company / Group *</label>
            <select name="companyId" id="os-comp" class="filter-control w-100" required>
              ${companies.map((c) => `<option value="${esc(c.id)}" ${c.id === selComp ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6">
            <label class="filter-label">Firm</label>
            <select name="firmId" id="os-firm" class="filter-control w-100">
              <option value="">— Select Firm —</option>
              ${firmsFor(selComp).map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}
            </select>
          </div>
          <div class="col-12">
            <label class="filter-label">Quality / Item Name *</label>
            <input name="qualityName" class="filter-control w-100" placeholder="e.g. 60x60 Cotton Cambric" required />
          </div>
          <div class="col-md-4">
            <label class="filter-label">Opening Qty *</label>
            <input name="openingQty" type="number" step="0.01" class="filter-control w-100" required />
          </div>
          <div class="col-md-4">
            <label class="filter-label">Unit</label>
            <select name="unit" class="filter-control w-100"><option>Mtrs</option><option>Kgs</option><option>Pcs</option></select>
          </div>
          <div class="col-md-4">
            <label class="filter-label">Valuation Rate (INR)</label>
            <input name="rate" type="number" step="0.01" class="filter-control w-100" value="0" />
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
        <button type="submit" form="form-opening-stock" class="btn-enterprise btn-enterprise-primary">Save Opening Stock</button>
      `
    });

    document.getElementById('os-comp').addEventListener('change', (e) => {
      document.getElementById('os-firm').innerHTML = `<option value="">— Select Firm —</option>` +
        firmsFor(e.target.value).map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');
    });

    document.getElementById('form-opening-stock').addEventListener('submit', async (e) => {
      e.preventDefault();
      await apiFetch('/api/accounting/inventory/opening', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
      closeModal();
      showToast('Opening stock saved');
      loadData();
    });
  });

  await loadData();
}
