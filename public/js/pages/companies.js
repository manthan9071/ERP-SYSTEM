import { apiFetch, refreshMeta, showToast } from '../api.js';
import { statusBadge, esc, refreshIcons } from '../formatters.js';
import { renderDataTable } from '../components/dataTable.js';
import { openModal, closeModal } from '../components/modal.js';

export async function renderCompaniesPage(container, { onMetaUpdated }) {
  async function load() {
    const { companies, firms } = await apiFetch('/api/companies');
    const compMap = Object.fromEntries(companies.map((c) => [c.id, c]));

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Companies &amp; Firms</h1>
          <p class="page-subtitle">Manage group textile entities, GSTIN registrations, and manufacturing units.</p>
        </div>
        <div class="d-flex gap-2">
          <button type="button" class="btn-enterprise" id="btn-add-firm">
            <i data-lucide="plus" class="icon-14"></i> Add Firm / Unit
          </button>
          <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-add-company">
            <i data-lucide="plus" class="icon-14"></i> Add Company
          </button>
        </div>
      </div>

      <div class="mb-4" id="comp-table-wrap"></div>
      <div id="firm-table-wrap"></div>
    `;

    renderDataTable(document.getElementById('comp-table-wrap'), {
      title: 'Companies',
      subtitle: `${companies.length} registered entities`,
      rows: companies,
      pageSize: 10,
      columns: [
        { key: 'code', label: 'Code', render: (r) => `<span class="ent-badge badge-neutral">${esc(r.code)}</span>` },
        { key: 'name', label: 'Company Name', render: (r) => `<strong>${esc(r.name)}</strong>` },
        { key: 'gstin', label: 'GSTIN' },
        { key: 'pan', label: 'PAN' },
        { key: 'city', label: 'City', render: (r) => `${esc(r.city)}${r.state ? ', ' + esc(r.state) : ''}` },
        { key: 'base_currency', label: 'Currency' },
        { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) }
      ]
    });

    renderDataTable(document.getElementById('firm-table-wrap'), {
      title: 'Firms & Manufacturing Units',
      subtitle: `${firms.length} divisions mapped under group companies`,
      rows: firms.map((f) => ({ ...f, company_name: compMap[f.company_id]?.name || '' })),
      pageSize: 10,
      columns: [
        { key: 'code', label: 'Unit Code' },
        { key: 'name', label: 'Firm / Unit Name', render: (r) => `<strong>${esc(r.name)}</strong>` },
        { key: 'company_name', label: 'Parent Company' },
        { key: 'firm_type', label: 'Operation Type', render: (r) => `<span class="ent-badge badge-accent">${esc(r.firm_type)}</span>` },
        { key: 'gstin', label: 'GSTIN' },
        { key: 'location', label: 'Location' },
        { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) }
      ]
    });

    document.getElementById('btn-add-company').addEventListener('click', () => {
      openModal({
        title: 'Add New Company',
        bodyHtml: `
          <form id="form-new-company" class="row g-3">
            <div class="col-md-4">
              <label class="filter-label">Company Code *</label>
              <input name="code" class="filter-control w-100" placeholder="e.g. VTX" required />
            </div>
            <div class="col-md-8">
              <label class="filter-label">Legal Name *</label>
              <input name="name" class="filter-control w-100" placeholder="e.g. Vimal Textiles Pvt. Ltd." required />
            </div>
            <div class="col-md-6">
              <label class="filter-label">GSTIN</label>
              <input name="gstin" class="filter-control w-100" placeholder="24AAACV..." />
            </div>
            <div class="col-md-6">
              <label class="filter-label">PAN</label>
              <input name="pan" class="filter-control w-100" placeholder="AAACV1234A" />
            </div>
            <div class="col-md-6">
              <label class="filter-label">City</label>
              <input name="city" class="filter-control w-100" placeholder="Surat" />
            </div>
            <div class="col-md-6">
              <label class="filter-label">State</label>
              <input name="state" class="filter-control w-100" placeholder="Gujarat" />
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" form="form-new-company" class="btn-enterprise btn-enterprise-primary">Create Company</button>
        `
      });

      document.getElementById('form-new-company').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await apiFetch('/api/companies', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd)) });
        closeModal();
        await refreshMeta();
        onMetaUpdated();
        showToast('Company created');
        load();
      });
    });

    document.getElementById('btn-add-firm').addEventListener('click', () => {
      openModal({
        title: 'Add Firm / Manufacturing Unit',
        bodyHtml: `
          <form id="form-new-firm" class="row g-3">
            <div class="col-md-12">
              <label class="filter-label">Parent Company *</label>
              <select name="company_id" class="filter-control w-100" required>
                ${companies.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-4">
              <label class="filter-label">Unit Code *</label>
              <input name="code" class="filter-control w-100" placeholder="e.g. MFP-WV2" required />
            </div>
            <div class="col-md-8">
              <label class="filter-label">Firm / Unit Name *</label>
              <input name="name" class="filter-control w-100" placeholder="e.g. Maruti Weaving Unit 2" required />
            </div>
            <div class="col-md-6">
              <label class="filter-label">Operation Type</label>
              <select name="firm_type" class="filter-control w-100">
                <option>Weaving</option>
                <option>Dyeing</option>
                <option>Processing</option>
                <option>Spinning</option>
                <option>Trading</option>
              </select>
            </div>
            <div class="col-md-6">
              <label class="filter-label">Location</label>
              <input name="location" class="filter-control w-100" placeholder="Sachin GIDC, Surat" />
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" form="form-new-firm" class="btn-enterprise btn-enterprise-primary">Create Firm</button>
        `
      });

      document.getElementById('form-new-firm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await apiFetch('/api/firms', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd)) });
        closeModal();
        await refreshMeta();
        onMetaUpdated();
        showToast('Firm / unit added');
        load();
      });
    });

    refreshIcons(container);
  }

  await load();
}
