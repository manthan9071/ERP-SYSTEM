import { apiFetch, state, refreshMeta, showToast, canEditModule, getScopedCompanies, getScopedFirms } from '../api.js';
import { statusBadge, esc, refreshIcons } from '../formatters.js';
import { renderDataTable } from '../components/dataTable.js';
import { openModal, closeModal } from '../components/modal.js';

export async function renderCompaniesPage(container, { onMetaUpdated }) {
  async function load() {
    const raw = await apiFetch('/api/companies');
    const scopedCompIds = new Set(getScopedCompanies().map((c) => c.id));
    const scopedFirmIds = new Set(getScopedFirms().map((f) => f.id));
    const isIsolated = state.filters.companyIds.length > 0 || state.filters.firmIds.length > 0;

    const companies = isIsolated
      ? raw.companies.filter((c) => scopedCompIds.has(c.id))
      : raw.companies;
    const firms = isIsolated
      ? raw.firms.filter((f) => scopedFirmIds.has(f.id))
      : raw.firms;

    const compMap = Object.fromEntries(raw.companies.map((c) => [c.id, c]));
    const firmMap = Object.fromEntries(raw.firms.map((f) => [f.id, f]));
    const canCreateCompany = state.auth.isMainAdmin || state.auth.loginType === 'Owner' || canEditModule('companies');
    const canCreateFirm = state.auth.isMainAdmin || canEditModule('companies');

    const mainCompanies = companies.filter((c) => !c.parentCompanyId || c.companyType === 'MainCompany');

    const canManageCompanyRow = (r) =>
      state.auth.isMainAdmin
      || canEditModule('companies', r.id)
      || (state.auth.loginType === 'Owner' && r.ownerId === state.auth.user?.id);

    const canManageFirmRow = (f) =>
      state.auth.isMainAdmin || canEditModule('companies', f.company_id || f.companyId);

    const groupsForMain = (mid) => {
      const children = companies.filter((c) => c.parentCompanyId === mid);
      return children.length > 0 ? children : companies.filter((c) => c.id === mid);
    };

    function bindGstLookup({ gstInputId, checkBtnId, statusId, panId, stateId, cityId, addressId, nameId, codeId }) {
      const gstInput = document.getElementById(gstInputId);
      const checkBtn = document.getElementById(checkBtnId);
      const statusEl = document.getElementById(statusId);
      if (!gstInput || !checkBtn) return;

      gstInput.addEventListener('input', () => {
        if (gstInput.value.trim().length === 15) checkBtn.click();
      });

      checkBtn.addEventListener('click', async () => {
        const gstin = gstInput.value.trim();
        if (!gstin) { showToast('Enter a 15-character GSTIN first', 'warning'); return; }
        statusEl.style.display = 'block';
        statusEl.className = 'mt-1 text-secondary';
        statusEl.textContent = 'Checking GSTIN...';

        try {
          const info = await apiFetch(`/api/gst/lookup/${encodeURIComponent(gstin)}`);
          gstInput.value = info.gstin;
          if (info.pan) document.getElementById(panId).value = info.pan;
          if (info.state) document.getElementById(stateId).value = info.state;
          if (info.city) document.getElementById(cityId).value = info.city;
          if (info.address) document.getElementById(addressId).value = info.address;
          const fetchedName = info.tradeName || info.legalName;
          if (fetchedName) {
            document.getElementById(nameId).value = fetchedName;
            const codeEl = document.getElementById(codeId);
            if (codeEl && !codeEl.value) {
              codeEl.value = fetchedName.replace(/[^A-Za-z]/g, '').slice(0, 5).toUpperCase();
            }
          }
          statusEl.className = `mt-1 ${info.source === 'live_gst_api' ? 'text-success' : info.checksumValid ? 'text-warning' : 'text-danger'}`;
          statusEl.innerHTML = esc(info.message) + (info.requiresApiKey ? ' <a href="#settings" class="fw-semibold nf-go-settings" style="color:var(--accent);">Open Settings</a>' : '');
          statusEl.querySelector('.nf-go-settings')?.addEventListener('click', () => closeModal());
        } catch (err) {
          statusEl.className = 'mt-1 text-danger';
          statusEl.textContent = err.message;
        }
      });
    }

    function openDeleteWithPasswordModal({ entityLabel, entityName, entityMeta, endpoint, onRemoved }) {
      openModal({
        title: `Delete ${entityLabel}`,
        bodyHtml: `
          <form id="form-verify-delete" class="d-flex flex-column gap-3">
            <div class="p-3 rounded border" style="background:#FEF2F2;border-color:#FECACA !important;">
              <div class="fw-semibold text-danger mb-1">Confirm Permanent Deletion</div>
              <div style="font-size:13px;color:#7F1D1D;">
                You are about to delete <strong>${esc(entityName)}</strong>${entityMeta ? ` (${esc(entityMeta)})` : ''}.
              </div>
              <div class="mt-1" style="font-size:12px;color:#991B1B;">
                Password verification is required before deleting this ${esc(entityLabel.toLowerCase())}.
              </div>
            </div>
            <div>
              <label class="filter-label">Account Password Verification *</label>
              <input type="password" name="password" class="filter-control w-100" placeholder="Enter your login password to confirm delete" autocomplete="current-password" required />
            </div>
            <div id="del-verify-error" class="text-danger" style="font-size:12.5px;display:none;"></div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" form="form-verify-delete" class="btn-enterprise text-danger" style="border-color:#FECACA;background:#FEF2F2;font-weight:600;">Verify &amp; Delete</button>
        `
      });

      document.getElementById('form-verify-delete').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errBox = document.getElementById('del-verify-error');
        errBox.style.display = 'none';
        const password = new FormData(e.target).get('password');
        try {
          await apiFetch(endpoint, {
            method: 'DELETE',
            body: JSON.stringify({ password })
          });
          if (onRemoved) onRemoved();
          closeModal();
          await refreshMeta();
          onMetaUpdated();
          showToast(`${entityLabel} "${entityName}" deleted`);
          load();
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
          showToast(err.message, 'danger');
        }
      });
    }

    function openEditCompanyModal(company) {
      const isGroup = company.companyType === 'Group';
      const parentChoices = mainCompanies.filter((m) => m.id !== company.id);
      openModal({
        title: `Edit ${isGroup ? 'Group' : 'Main Company'}`,
        bodyHtml: `
          <form id="form-edit-company" class="row g-3">
            ${isGroup && parentChoices.length > 0 ? `
              <div class="col-12">
                <label class="filter-label">Main Company *</label>
                <select name="parentCompanyId" class="filter-control w-100" required>
                  ${parentChoices.map((c) => `<option value="${esc(c.id)}" ${c.id === company.parentCompanyId ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
                </select>
              </div>
            ` : ''}
            <div class="col-md-4">
              <label class="filter-label">Short Code *</label>
              <input name="code" class="filter-control w-100 text-uppercase" value="${esc(company.code)}" required />
            </div>
            <div class="col-md-8">
              <label class="filter-label">${isGroup ? 'Group' : 'Main Company'} Name *</label>
              <input name="name" class="filter-control w-100" value="${esc(company.name)}" required />
            </div>
            <div class="col-md-4">
              <label class="filter-label">City</label>
              <input name="city" class="filter-control w-100" value="${esc(company.city || '')}" placeholder="Surat" />
            </div>
            <div class="col-md-4">
              <label class="filter-label">State</label>
              <input name="state" class="filter-control w-100" value="${esc(company.state || '')}" placeholder="Gujarat" />
            </div>
            <div class="col-md-4">
              <label class="filter-label">Status</label>
              <select name="status" class="filter-control w-100">
                <option value="Active" ${company.status === 'Active' ? 'selected' : ''}>Active</option>
                <option value="Inactive" ${company.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
            <div class="col-12 pt-2 border-top">
              <label class="filter-label">Account Password Verification *</label>
              <input type="password" name="password" class="filter-control w-100" placeholder="Enter your login password to save changes" autocomplete="current-password" required />
            </div>
            <div id="edit-comp-error" class="col-12 text-danger" style="font-size:12.5px;display:none;"></div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" form="form-edit-company" class="btn-enterprise btn-enterprise-primary">Verify &amp; Save Changes</button>
        `
      });

      document.getElementById('form-edit-company').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errBox = document.getElementById('edit-comp-error');
        errBox.style.display = 'none';
        const fd = new FormData(e.target);
        try {
          const updated = await apiFetch(`/api/companies/${company.id}`, {
            method: 'PUT',
            body: JSON.stringify(Object.fromEntries(fd))
          });
          closeModal();
          await refreshMeta();
          onMetaUpdated();
          showToast(`${isGroup ? 'Group' : 'Main Company'} "${updated.name}" updated`);
          load();
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
          showToast(err.message, 'danger');
        }
      });
    }

    function openEditFirmModal(firm) {
      const currentGroupId = firm.company_id || firm.companyId;
      const currentGroup = compMap[currentGroupId];
      const selectedMainId = currentGroup?.parentCompanyId || currentGroup?.id || mainCompanies[0]?.id || companies[0]?.id;
      const firmTypeOpts = ['Weaving', 'Dyeing', 'Processing', 'Spinning', 'Trading'];

      openModal({
        title: `Edit Firm · ${firm.name}`,
        size: 'modal-lg',
        bodyHtml: `
          <form id="form-edit-firm" class="row g-3">
            <div class="col-md-6">
              <label class="filter-label">Main Company *</label>
              <select id="ef-main-co" class="filter-control w-100">
                ${mainCompanies.map((c) => `<option value="${esc(c.id)}" ${c.id === selectedMainId ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
              </select>
            </div>
            <div class="col-md-6">
              <label class="filter-label">Group (or Direct Main Company) *</label>
              <select name="company_id" id="ef-group-co" class="filter-control w-100" required>
                ${groupsForMain(selectedMainId).map((g) => `<option value="${esc(g.id)}" ${g.id === currentGroupId ? 'selected' : ''}>${esc(g.name)} (${esc(g.code)})</option>`).join('')}
              </select>
            </div>

            <div class="col-12">
              <label class="filter-label">Firm GSTIN (Enter 15-char GST number to auto-fill)</label>
              <div class="d-flex gap-2">
                <input name="gstin" id="ef-gstin" class="filter-control flex-grow-1 text-uppercase" maxlength="15" value="${esc(firm.gstin || '')}" placeholder="e.g. 24AABCM4821K1Z5" />
                <button type="button" class="btn-enterprise" id="ef-check-gst">
                  <i data-lucide="search-check" class="icon-14"></i> Check GSTIN
                </button>
              </div>
              <div id="ef-gst-status" class="mt-1" style="font-size:12px;display:none;"></div>
            </div>

            <div class="col-md-4">
              <label class="filter-label">Unit Code *</label>
              <input name="code" id="ef-code" class="filter-control w-100 text-uppercase" value="${esc(firm.code || '')}" required />
            </div>
            <div class="col-md-8">
              <label class="filter-label">Firm Name *</label>
              <input name="name" id="ef-name" class="filter-control w-100" value="${esc(firm.name || '')}" required />
            </div>

            <div class="col-md-3">
              <label class="filter-label">Operation Type</label>
              <select name="firm_type" class="filter-control w-100">
                ${firmTypeOpts.map((t) => `<option value="${t}" ${(firm.firm_type || firm.firmType) === t ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="filter-label">PAN</label>
              <input name="pan" id="ef-pan" class="filter-control w-100 text-uppercase" value="${esc(firm.pan || '')}" />
            </div>
            <div class="col-md-3">
              <label class="filter-label">City</label>
              <input name="city" id="ef-city" class="filter-control w-100" value="${esc(firm.city || '')}" />
            </div>
            <div class="col-md-3">
              <label class="filter-label">State</label>
              <input name="state" id="ef-state" class="filter-control w-100" value="${esc(firm.state || '')}" />
            </div>
            <div class="col-md-8">
              <label class="filter-label">Registered Address</label>
              <input name="address" id="ef-address" class="filter-control w-100" value="${esc(firm.address || '')}" />
            </div>
            <div class="col-md-4">
              <label class="filter-label">Status</label>
              <select name="status" class="filter-control w-100">
                <option value="Active" ${firm.status === 'Active' ? 'selected' : ''}>Active</option>
                <option value="Inactive" ${firm.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>

            <div class="col-12 pt-2 border-top">
              <label class="filter-label">Account Password Verification *</label>
              <input type="password" name="password" class="filter-control w-100" placeholder="Enter your login password to save Firm changes" autocomplete="current-password" required />
            </div>
            <div id="edit-firm-error" class="col-12 text-danger" style="font-size:12.5px;display:none;"></div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" form="form-edit-firm" class="btn-enterprise btn-enterprise-primary">Verify &amp; Save Firm</button>
        `
      });

      const mainSel = document.getElementById('ef-main-co');
      const grpSel = document.getElementById('ef-group-co');
      mainSel.addEventListener('change', () => {
        const opts = modalGroupsForMain(mainSel.value);
        grpSel.innerHTML = opts.map((g) => `<option value="${esc(g.id)}">${esc(g.name)} (${esc(g.code)})</option>`).join('');
      });

      bindGstLookup({
        gstInputId: 'ef-gstin',
        checkBtnId: 'ef-check-gst',
        statusId: 'ef-gst-status',
        panId: 'ef-pan',
        stateId: 'ef-state',
        cityId: 'ef-city',
        addressId: 'ef-address',
        nameId: 'ef-name',
        codeId: 'ef-code'
      });

      document.getElementById('form-edit-firm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errBox = document.getElementById('edit-firm-error');
        errBox.style.display = 'none';
        const fd = new FormData(e.target);
        try {
          const updated = await apiFetch(`/api/firms/${firm.id}`, {
            method: 'PUT',
            body: JSON.stringify(Object.fromEntries(fd))
          });
          closeModal();
          await refreshMeta();
          onMetaUpdated();
          showToast(`Firm "${updated.name}" updated`);
          load();
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
          showToast(err.message, 'danger');
        }
      });

      refreshIcons(document.getElementById('app-modal-body'));
    }

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Companies &amp; Firms</h1>
          <p class="page-subtitle">Hierarchy: Main Company (no GST) → Groups (no GST) → Firms (GST-registered with GSTIN auto-fill).</p>
        </div>
        <div class="d-flex flex-wrap gap-2">
          <button type="button" class="btn-enterprise" id="btn-join-by-code">
            <i data-lucide="key-round" class="icon-14"></i> Join Company by Code
          </button>
          ${canCreateCompany ? `
            <button type="button" class="btn-enterprise" id="btn-add-main-company">
              <i data-lucide="building-2" class="icon-14"></i> Add Main Company
            </button>
            <button type="button" class="btn-enterprise" id="btn-add-group">
              <i data-lucide="folder-plus" class="icon-14"></i> Add Group
            </button>
          ` : ''}
          ${canCreateFirm ? `
            <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-add-firm">
              <i data-lucide="plus" class="icon-14"></i> Add Firm (with GSTIN)
            </button>
          ` : ''}
        </div>
      </div>

      <div class="mb-4" id="comp-table-wrap"></div>
      <div id="firm-table-wrap"></div>
    `;

    renderDataTable(document.getElementById('comp-table-wrap'), {
      title: 'Main Companies & Groups',
      subtitle: `${companies.length} entities (GST numbers belong on Firms below)`,
      rows: companies,
      pageSize: 10,
      emptyText: 'No Main Companies created yet. Click "Add Main Company" to start.',
      columns: [
        { key: 'code', label: 'Code', render: (r) => `<span class="ent-badge badge-neutral">${esc(r.code)}</span>` },
        {
          key: 'name',
          label: 'Name',
          render: (r) => {
            const typeLabel = r.companyType === 'Group' ? 'Group' : 'Main Company';
            const badgeCls = r.companyType === 'Group' ? 'badge-neutral' : 'badge-accent';
            const parent = r.parentCompanyId && compMap[r.parentCompanyId]
              ? `<div style="font-size:11.5px;color:#6B7280;">Under Main Company: ${esc(compMap[r.parentCompanyId].name)}</div>`
              : '';
            return `<div><strong>${esc(r.name)}</strong> <span class="ent-badge ${badgeCls} ms-1">${typeLabel}</span>${parent}</div>`;
          }
        },
        {
          key: 'accessCode',
          label: 'Join Code',
          render: (r) => r.accessCode
            ? `<div class="d-inline-flex align-items-center gap-1">
                <code class="px-2 py-1 rounded border bg-light" style="font-size:12px;">${esc(r.accessCode)}</code>
                <button type="button" class="btn-enterprise btn-enterprise-sm copy-code-btn" data-code="${esc(r.accessCode)}">Copy</button>
                <button type="button" class="btn-enterprise btn-enterprise-sm rotate-code-btn" data-id="${esc(r.id)}">Rotate</button>
              </div>`
            : '<span class="text-secondary">Restricted</span>'
        },
        { key: 'city', label: 'City / State', render: (r) => `${esc(r.city || '—')}${r.state ? ', ' + esc(r.state) : ''}` },
        { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) },
        ...(companies.some(canManageCompanyRow) ? [{
          key: 'id',
          label: 'Actions',
          sortable: false,
          render: (r) => canManageCompanyRow(r)
            ? `<div class="d-inline-flex gap-1">
                <button type="button" class="btn-enterprise btn-enterprise-sm edit-comp-btn" data-id="${esc(r.id)}">Edit</button>
                <button type="button" class="btn-enterprise btn-enterprise-sm text-danger del-comp-btn" data-id="${esc(r.id)}">Delete</button>
              </div>`
            : '<span class="text-secondary">—</span>'
        }] : [])
      ]
    });

    renderDataTable(document.getElementById('firm-table-wrap'), {
      title: 'Firms (GST-Registered Entities)',
      subtitle: `${firms.length} firms under configured Groups / Main Companies`,
      rows: firms.map((f) => {
        const grp = compMap[f.company_id];
        const mainCo = grp?.parentCompanyId ? compMap[grp.parentCompanyId] : null;
        return {
          ...f,
          group_name: grp?.name || '',
          main_name: mainCo?.name || grp?.name || ''
        };
      }),
      pageSize: 10,
      emptyText: 'No Firms added yet. Create a Main Company & Group first, then click "Add Firm (with GSTIN)".',
      columns: [
        { key: 'code', label: 'Unit Code' },
        { key: 'name', label: 'Firm Name', render: (r) => `<strong>${esc(r.name)}</strong>` },
        { key: 'main_name', label: 'Main Company' },
        { key: 'group_name', label: 'Group' },
        { key: 'firm_type', label: 'Type', render: (r) => `<span class="ent-badge badge-accent">${esc(r.firm_type)}</span>` },
        { key: 'gstin', label: 'GSTIN' },
        { key: 'pan', label: 'PAN' },
        { key: 'address', label: 'Registered Address', render: (r) => `<span class="text-truncate d-inline-block" style="max-width:220px;" title="${esc(r.address || '')}">${esc(r.address || r.location || '—')}</span>` },
        { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) },
        ...(firms.some(canManageFirmRow) ? [{
          key: 'id',
          label: 'Actions',
          sortable: false,
          render: (r) => canManageFirmRow(r)
            ? `<div class="d-inline-flex gap-1">
                <button type="button" class="btn-enterprise btn-enterprise-sm edit-firm-btn" data-id="${esc(r.id)}">Edit</button>
                <button type="button" class="btn-enterprise btn-enterprise-sm text-danger del-firm-btn" data-id="${esc(r.id)}">Delete</button>
              </div>`
            : '<span class="text-secondary">—</span>'
        }] : [])
      ]
    });

    container.querySelectorAll('.edit-comp-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const comp = compMap[btn.dataset.id];
        if (comp) openEditCompanyModal(comp);
      });
    });

    container.querySelectorAll('.del-comp-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const comp = compMap[btn.dataset.id];
        if (!comp) return;
        const label = comp.companyType === 'Group' ? 'Group' : 'Main Company';
        openDeleteWithPasswordModal({
          entityLabel: label,
          entityName: comp.name,
          entityMeta: comp.code,
          endpoint: `/api/companies/${comp.id}`,
          onRemoved: () => {
            state.filters.companyIds = state.filters.companyIds.filter((id) => id !== comp.id);
          }
        });
      });
    });

    container.querySelectorAll('.edit-firm-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const firm = firmMap[btn.dataset.id];
        if (firm) openEditFirmModal(firm);
      });
    });

    container.querySelectorAll('.del-firm-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const firm = firmMap[btn.dataset.id];
        if (!firm) return;
        openDeleteWithPasswordModal({
          entityLabel: 'Firm',
          entityName: firm.name,
          entityMeta: firm.gstin || firm.code,
          endpoint: `/api/firms/${firm.id}`,
          onRemoved: () => {
            state.filters.firmIds = state.filters.firmIds.filter((id) => id !== firm.id);
          }
        });
      });
    });

    container.querySelectorAll('.copy-code-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigator.clipboard?.writeText(btn.dataset.code);
        showToast(`Copied Join Code: ${btn.dataset.code}`);
      });
    });

    container.querySelectorAll('.rotate-code-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('Generate a new Join Code? The old code will stop working immediately.')) return;
        const res = await apiFetch(`/api/companies/${btn.dataset.id}/rotate-code`, { method: 'POST' });
        showToast(`New Join Code: ${res.accessCode}`);
        load();
      });
    });

    document.getElementById('btn-join-by-code').addEventListener('click', () => {
      openModal({
        title: 'Join Company via Code',
        bodyHtml: `
          <form id="form-join-company" class="d-flex flex-column gap-3">
            <div>
              <label class="filter-label">Company / Group Join Code *</label>
              <input name="companyCode" class="filter-control w-100" placeholder="e.g. MFP-4821" required />
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" form="form-join-company" class="btn-enterprise btn-enterprise-primary">Join</button>
        `
      });
      document.getElementById('form-join-company').addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = new FormData(e.target).get('companyCode');
        try {
          const res = await apiFetch('/api/companies/join', { method: 'POST', body: JSON.stringify({ companyCode: code }) });
          closeModal();
          await refreshMeta();
          onMetaUpdated();
          showToast(res.alreadyJoined ? `Already linked to ${res.company.name}` : `Joined ${res.company.name}`);
          load();
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });
    });

    // 1. Add Main Company (NO GST)
    document.getElementById('btn-add-main-company')?.addEventListener('click', () => {
      openModal({
        title: 'Create Main Company',
        bodyHtml: `
          <form id="form-new-main-co" class="row g-3">
            <div class="col-md-4">
              <label class="filter-label">Short Code *</label>
              <input name="code" class="filter-control w-100 text-uppercase" placeholder="e.g. MARUTI" required />
            </div>
            <div class="col-md-8">
              <label class="filter-label">Main Company Name *</label>
              <input name="name" class="filter-control w-100" placeholder="e.g. Maruti Textile Group" required />
            </div>
            <div class="col-md-6">
              <label class="filter-label">City</label>
              <input name="city" class="filter-control w-100" placeholder="Surat" />
            </div>
            <div class="col-md-6">
              <label class="filter-label">State</label>
              <input name="state" class="filter-control w-100" placeholder="Gujarat" />
            </div>
            <div class="col-12 text-secondary" style="font-size:12px;">
              Main Companies do not require a GST number. Add Groups under this Main Company, and add GST numbers on individual Firms.
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" form="form-new-main-co" class="btn-enterprise btn-enterprise-primary">Create Main Company</button>
        `
      });

      document.getElementById('form-new-main-co').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const created = await apiFetch('/api/companies', {
            method: 'POST',
            body: JSON.stringify({ ...Object.fromEntries(fd), companyType: 'MainCompany' })
          });
          closeModal();
          await refreshMeta();
          onMetaUpdated();
          showToast(`Main Company "${created.name}" created · Join Code: ${created.accessCode}`);
          load();
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });
    });

    // 2. Add Group under Main Company (NO GST)
    document.getElementById('btn-add-group')?.addEventListener('click', () => {
      if (mainCompanies.length === 0) {
        showToast('Create a Main Company first before adding a Group.', 'warning');
        return;
      }
      openModal({
        title: 'Create Group under Main Company',
        bodyHtml: `
          <form id="form-new-group" class="row g-3">
            <div class="col-12">
              <label class="filter-label">Select Main Company *</label>
              <select name="parentCompanyId" class="filter-control w-100" required>
                ${mainCompanies.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.code)})</option>`).join('')}
              </select>
            </div>
            <div class="col-md-4">
              <label class="filter-label">Group Code *</label>
              <input name="code" class="filter-control w-100 text-uppercase" placeholder="e.g. WEAV" required />
            </div>
            <div class="col-md-8">
              <label class="filter-label">Group Name *</label>
              <input name="name" class="filter-control w-100" placeholder="e.g. Weaving Division Group" required />
            </div>
            <div class="col-12 text-secondary" style="font-size:12px;">
              Groups organize multiple Firms inside a Main Company. GST numbers are entered on Firms.
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" form="form-new-group" class="btn-enterprise btn-enterprise-primary">Create Group</button>
        `
      });

      document.getElementById('form-new-group').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const created = await apiFetch('/api/companies', {
            method: 'POST',
            body: JSON.stringify({ ...Object.fromEntries(fd), companyType: 'Group' })
          });
          closeModal();
          await refreshMeta();
          onMetaUpdated();
          showToast(`Group "${created.name}" created`);
          load();
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });
    });

    // 3. Add Firm (WITH GSTIN + Check GSTIN Auto-Fill for Name & Address)
    document.getElementById('btn-add-firm')?.addEventListener('click', () => {
      if (companies.length === 0) {
        showToast('Please create a Main Company and Group first.', 'warning');
        return;
      }

      const defaultMainId = mainCompanies[0]?.id || companies[0]?.id;
      const modalMainOpts = mainCompanies.length > 0
        ? mainCompanies
        : companies.map((c) => (c.parentCompanyId && compMap[c.parentCompanyId] ? compMap[c.parentCompanyId] : c));
      const uniqueMainOpts = [...new Map(modalMainOpts.map((m) => [m.id, m])).values()];
      const resolvedDefaultMainId = uniqueMainOpts[0]?.id || defaultMainId;
      const modalGroupsForMain = (mid) => {
        const children = companies.filter((c) => c.parentCompanyId === mid);
        return children.length > 0 ? children : companies;
      };

      openModal({
        title: 'Add Firm (GST-Registered Entity)',
        size: 'modal-lg',
        bodyHtml: `
          <form id="form-new-firm" class="row g-3">
            <div class="col-md-6">
              <label class="filter-label">Main Company *</label>
              <select id="nf-main-co" class="filter-control w-100">
                ${uniqueMainOpts.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.code)})</option>`).join('')}
              </select>
            </div>
            <div class="col-md-6">
              <label class="filter-label">Group (or Direct Main Company) *</label>
              <select name="company_id" id="nf-group-co" class="filter-control w-100" required>
                ${modalGroupsForMain(resolvedDefaultMainId).map((g) => `<option value="${esc(g.id)}">${esc(g.name)} (${esc(g.code)})</option>`).join('')}
              </select>
            </div>

            <div class="col-12">
              <label class="filter-label">Firm GSTIN (Enter 15-char GST number to auto-fill Firm Name &amp; Address)</label>
              <div class="d-flex gap-2">
                <input name="gstin" id="nf-gstin" class="filter-control flex-grow-1 text-uppercase" maxlength="15" placeholder="e.g. 24AABCM4821K1Z5" />
                <button type="button" class="btn-enterprise" id="nf-check-gst">
                  <i data-lucide="search-check" class="icon-14"></i> Check GSTIN
                </button>
              </div>
              <div id="nf-gst-status" class="mt-1" style="font-size:12px;display:none;"></div>
            </div>

            <div class="col-md-4">
              <label class="filter-label">Unit Code *</label>
              <input name="code" id="nf-code" class="filter-control w-100 text-uppercase" placeholder="e.g. MFP-WV1" required />
            </div>
            <div class="col-md-8">
              <label class="filter-label">Firm Name *</label>
              <input name="name" id="nf-name" class="filter-control w-100" placeholder="Auto-filled from GSTIN or enter Firm Name" required />
            </div>

            <div class="col-md-4">
              <label class="filter-label">Operation Type</label>
              <select name="firm_type" class="filter-control w-100">
                <option>Weaving</option>
                <option>Dyeing</option>
                <option>Processing</option>
                <option>Spinning</option>
                <option>Trading</option>
              </select>
            </div>
            <div class="col-md-4">
              <label class="filter-label">PAN</label>
              <input name="pan" id="nf-pan" class="filter-control w-100 text-uppercase" placeholder="AABCM4821K" />
            </div>
            <div class="col-md-4">
              <label class="filter-label">City</label>
              <input name="city" id="nf-city" class="filter-control w-100" placeholder="Surat" />
            </div>
            <div class="col-md-4">
              <label class="filter-label">State</label>
              <input name="state" id="nf-state" class="filter-control w-100" placeholder="Gujarat" />
            </div>
            <div class="col-md-8">
              <label class="filter-label">Registered Address</label>
              <input name="address" id="nf-address" class="filter-control w-100" placeholder="Auto-filled from GSTIN or enter full address" />
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" form="form-new-firm" class="btn-enterprise btn-enterprise-primary">Create Firm</button>
        `
      });

      const mainSel = document.getElementById('nf-main-co');
      const grpSel = document.getElementById('nf-group-co');
      mainSel.addEventListener('change', () => {
        const opts = modalGroupsForMain(mainSel.value);
        grpSel.innerHTML = opts.map((g) => `<option value="${esc(g.id)}">${esc(g.name)} (${esc(g.code)})</option>`).join('');
      });

      bindGstLookup({
        gstInputId: 'nf-gstin',
        checkBtnId: 'nf-check-gst',
        statusId: 'nf-gst-status',
        panId: 'nf-pan',
        stateId: 'nf-state',
        cityId: 'nf-city',
        addressId: 'nf-address',
        nameId: 'nf-name',
        codeId: 'nf-code'
      });

      document.getElementById('form-new-firm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await apiFetch('/api/firms', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd)) });
          closeModal();
          await refreshMeta();
          onMetaUpdated();
          showToast('Firm added');
          load();
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });

      refreshIcons(document.getElementById('app-modal-body'));
    });

    refreshIcons(container);
  }

  await load();
}
