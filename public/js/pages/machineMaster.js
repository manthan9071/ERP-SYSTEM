import { apiFetch, getQueryString, state, canEditModule, showToast, expandSelectedCompanyIds, getScopedCompanies, getScopedFirms } from '../api.js';
import { esc, statusBadge, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { renderDataTable } from '../components/dataTable.js';
import { openModal, closeModal } from '../components/modal.js';

const MACHINE_TYPES = [
  'Airjet Loom',
  'Rapier Loom',
  'Waterjet Loom',
  'Power Loom',
  'TFO / Twister',
  'Warping Machine',
  'Sizing Machine',
  'Dyeing Machine',
  'Stenter Machine',
  'Digital Printer',
  'Ring Frame',
  'Open End Rotor'
];

function nextMachineStartForCompany(machines, companyId) {
  let maxNo = 0;
  for (const m of machines) {
    if (companyId && m.companyId !== companyId) continue;
    const match = String(m.machineNo || '').match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNo) maxNo = n;
    }
  }
  return maxNo + 1;
}

function firmsForCompany(firms, companyId) {
  if (!companyId) return firms;
  const expanded = expandSelectedCompanyIds([companyId]);
  return firms.filter((f) => expanded.includes(f.company_id));
}

export async function renderMachineMasterPage(container, { onNavigate, onFilterApplied }) {
  const canEdit = canEditModule('production');
  let machines = [];

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Machine Master</h1>
        <p class="page-subtitle">Add numbered machines (1, 2, 3...) per Group &amp; Firm for seamless Production Entry.</p>
      </div>
      <div class="d-flex flex-wrap gap-2">
        <button type="button" class="btn-enterprise" id="btn-goto-prod">
          <i data-lucide="factory" class="icon-14"></i> Production Analysis
        </button>
        ${canEdit ? `
          <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-add-machines">
            <i data-lucide="plus" class="icon-14"></i> Add Machines (1, 2, 3...)
          </button>
        ` : ''}
      </div>
    </div>

    <div id="mm-filter-bar"></div>
    <div id="mm-kpis" class="kpi-grid"></div>
    <div id="mm-table"></div>
  `;

  function openAddMachinesModal() {
    const companies = getScopedCompanies();
    const firms = getScopedFirms();
    if (companies.length === 0) {
      showToast('Create a Main Company / Group first.', 'warning');
      return;
    }

    const defaultComp = state.filters.companyIds.length === 1
      ? state.filters.companyIds[0]
      : (companies.find((c) => c.companyType === 'Group')?.id || companies[0].id);
    const defaultFirm = state.filters.firmIds.length === 1 ? state.filters.firmIds[0] : '';
    const initialNext = nextMachineStartForCompany(machines, defaultComp);

    openModal({
      title: 'Add Machines to Group (1, 2, 3...)',
      size: 'modal-lg',
      bodyHtml: `
        <form id="form-add-machines" class="row g-3">
          <div class="col-md-6">
            <label class="filter-label">Company / Group *</label>
            <select name="companyId" id="mm-comp" class="filter-control w-100" required>
              ${companies.map((c) => `<option value="${esc(c.id)}" ${c.id === defaultComp ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6">
            <label class="filter-label">Firm (Optional)</label>
            <select name="firmId" id="mm-firm" class="filter-control w-100">
              <option value="">— All / Group Level —</option>
              ${firmsForCompany(firms, defaultComp).map((f) => `<option value="${esc(f.id)}" ${f.id === defaultFirm ? 'selected' : ''}>${esc(f.name)} (${esc(f.code)})</option>`).join('')}
            </select>
          </div>

          <div class="col-md-3">
            <label class="filter-label">From No *</label>
            <input name="startNo" id="mm-start" type="number" min="1" class="filter-control w-100" value="${initialNext}" required />
          </div>
          <div class="col-md-3">
            <label class="filter-label">To No *</label>
            <input name="endNo" id="mm-end" type="number" min="1" class="filter-control w-100" value="${initialNext}" required />
          </div>
          <div class="col-md-3">
            <label class="filter-label">Prefix (Optional)</label>
            <input name="prefix" id="mm-prefix" class="filter-control w-100 text-uppercase" placeholder="Blank = 1, 2, 3" />
          </div>
          <div class="col-md-3">
            <label class="filter-label">Machine Type *</label>
            <select name="machineType" class="filter-control w-100">
              ${MACHINE_TYPES.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
            </select>
          </div>

          <div class="col-12">
            <div id="mm-preview" class="p-2 px-3 rounded border bg-light text-secondary" style="font-size:12.5px;"></div>
          </div>

          <div class="col-md-4">
            <label class="filter-label">Default Daily Target</label>
            <input name="targetQty" type="number" step="0.01" min="0" class="filter-control w-100" value="1500" />
          </div>
          <div class="col-md-3">
            <label class="filter-label">Output Unit</label>
            <select name="unit" class="filter-control w-100">
              <option>Mtrs</option>
              <option>Kgs</option>
              <option>Pcs</option>
            </select>
          </div>
          <div class="col-md-5">
            <label class="filter-label">Remark (Optional)</label>
            <input name="remark" class="filter-control w-100" placeholder="e.g. Hall 1 Weaving Looms" />
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
        <button type="submit" form="form-add-machines" class="btn-enterprise btn-enterprise-primary">Save Machines</button>
      `
    });

    const compSel = document.getElementById('mm-comp');
    const firmSel = document.getElementById('mm-firm');
    const startEl = document.getElementById('mm-start');
    const endEl = document.getElementById('mm-end');
    const prefixEl = document.getElementById('mm-prefix');
    const previewEl = document.getElementById('mm-preview');

    const updatePreview = () => {
      const s = parseInt(startEl.value || '0', 10);
      const e = parseInt(endEl.value || '0', 10);
      const pfx = prefixEl.value.trim().toUpperCase();
      if (!s || !e || e < s) {
        previewEl.textContent = 'Enter a valid range (e.g. From 1 To 12).';
        return;
      }
      const count = e - s + 1;
      const sample = [];
      for (let i = s; i <= Math.min(e, s + 5); i++) sample.push(`${pfx}${i}`);
      const tail = count > 6 ? `, ..., ${pfx}${e}` : '';
      previewEl.innerHTML = `Will add <strong>${count}</strong> machine${count > 1 ? 's' : ''}: <code>${esc(sample.join(', ') + tail)}</code>`;
    };

    compSel.addEventListener('change', () => {
      const list = firmsForCompany(firms, compSel.value);
      firmSel.innerHTML = `<option value="">— All / Group Level —</option>` +
        list.map((f) => `<option value="${esc(f.id)}">${esc(f.name)} (${esc(f.code)})</option>`).join('');
      const next = nextMachineStartForCompany(machines, compSel.value);
      startEl.value = next;
      endEl.value = next;
      updatePreview();
    });

    [startEl, endEl, prefixEl].forEach((el) => el.addEventListener('input', updatePreview));
    updatePreview();

    document.getElementById('form-add-machines').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target));
      try {
        const res = await apiFetch('/api/accounting/machines', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        closeModal();
        showToast(`${res.createdCount} machine(s) added${res.skippedCount ? ` (${res.skippedCount} skipped as already existing)` : ''}`);
        loadAll();
      } catch (err) {
        showToast(err.message, 'danger');
      }
    });

    refreshIcons(document.getElementById('app-modal-body'));
  }

  function openEditMachineModal(m) {
    const companies = getScopedCompanies();
    const firms = getScopedFirms();

    openModal({
      title: `Edit Machine · ${m.machineNo}`,
      bodyHtml: `
        <form id="form-edit-machine" class="row g-3">
          <div class="col-md-6">
            <label class="filter-label">Company / Group *</label>
            <select name="companyId" id="em-comp" class="filter-control w-100" required>
              ${companies.map((c) => `<option value="${esc(c.id)}" ${c.id === m.companyId ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6">
            <label class="filter-label">Firm (Optional)</label>
            <select name="firmId" id="em-firm" class="filter-control w-100">
              <option value="">— All / Group Level —</option>
              ${firmsForCompany(firms, m.companyId).map((f) => `<option value="${esc(f.id)}" ${f.id === m.firmId ? 'selected' : ''}>${esc(f.name)} (${esc(f.code)})</option>`).join('')}
            </select>
          </div>
          <div class="col-md-4">
            <label class="filter-label">Machine No *</label>
            <input name="machineNo" class="filter-control w-100 text-uppercase" value="${esc(m.machineNo)}" required />
          </div>
          <div class="col-md-8">
            <label class="filter-label">Machine Label / Name</label>
            <input name="machineName" class="filter-control w-100" value="${esc(m.machineName || '')}" />
          </div>
          <div class="col-md-4">
            <label class="filter-label">Machine Type</label>
            <select name="machineType" class="filter-control w-100">
              ${MACHINE_TYPES.map((t) => `<option value="${esc(t)}" ${m.machineType === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-4">
            <label class="filter-label">Default Target</label>
            <input name="targetQty" type="number" step="0.01" class="filter-control w-100" value="${esc(m.targetQty || 0)}" />
          </div>
          <div class="col-md-4">
            <label class="filter-label">Unit</label>
            <select name="unit" class="filter-control w-100">
              ${['Mtrs', 'Kgs', 'Pcs'].map((u) => `<option value="${u}" ${m.unit === u ? 'selected' : ''}>${u}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-4">
            <label class="filter-label">Status</label>
            <select name="status" class="filter-control w-100">
              ${['Active', 'Inactive', 'Maintenance'].map((s) => `<option value="${s}" ${m.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-8">
            <label class="filter-label">Remark</label>
            <input name="remark" class="filter-control w-100" value="${esc(m.remark || '')}" />
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
        <button type="submit" form="form-edit-machine" class="btn-enterprise btn-enterprise-primary">Save Changes</button>
      `
    });

    document.getElementById('em-comp').addEventListener('change', (e) => {
      const list = firmsForCompany(firms, e.target.value);
      document.getElementById('em-firm').innerHTML = `<option value="">— All / Group Level —</option>` +
        list.map((f) => `<option value="${esc(f.id)}">${esc(f.name)} (${esc(f.code)})</option>`).join('');
    });

    document.getElementById('form-edit-machine').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target));
      try {
        await apiFetch(`/api/accounting/machines/${m.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        closeModal();
        showToast(`Machine "${payload.machineNo}" updated`);
        loadAll();
      } catch (err) {
        showToast(err.message, 'danger');
      }
    });
  }

  async function loadAll() {
    renderFilterBar(document.getElementById('mm-filter-bar'), {
      onApply: () => { onFilterApplied(); loadAll(); }
    });

    machines = await apiFetch(`/api/accounting/machines?${getQueryString()}`);
    const machineMap = Object.fromEntries(machines.map((m) => [m.id, m]));
    const activeCount = machines.filter((m) => m.status === 'Active').length;
    const groupCount = new Set(machines.map((m) => m.companyId)).size;
    const typeCount = new Set(machines.map((m) => m.machineType)).size;

    document.getElementById('mm-kpis').innerHTML = [
      renderKpiCard({ label: 'Total Machines', value: String(machines.length), subtext: 'Configured in selected scope' }),
      renderKpiCard({ label: 'Active Machines', value: String(activeCount), subtext: `${machines.length - activeCount} Inactive / Maintenance` }),
      renderKpiCard({ label: 'Groups / Companies', value: String(groupCount), subtext: 'Groups with machines' }),
      renderKpiCard({ label: 'Machine Types', value: String(typeCount), subtext: 'Airjet, Rapier, Dyeing, etc.' })
    ].join('');

    renderDataTable(document.getElementById('mm-table'), {
      title: 'Machine Directory',
      subtitle: `${machines.length} machine(s) — numbered per Group and selectable in Production Entry`,
      rows: machines,
      pageSize: 25,
      emptyText: 'No machines added yet. Click "Add Machines (1, 2, 3...)" above to add machines to any Group.',
      columns: [
        { key: 'machineNo', label: 'Machine No', render: (r) => `<span class="ent-badge badge-neutral">${esc(r.machineNo)}</span>` },
        { key: 'machineName', label: 'Label', render: (r) => `<strong>${esc(r.machineName || `Machine ${r.machineNo}`)}</strong>` },
        { key: 'companyName', label: 'Group / Company' },
        { key: 'firmName', label: 'Firm', render: (r) => esc(r.firmName || 'All / Group') },
        { key: 'machineType', label: 'Type', render: (r) => `<span class="ent-badge badge-accent">${esc(r.machineType)}</span>` },
        { key: 'targetQty', label: 'Default Target', align: 'right', render: (r) => `${Number(r.targetQty || 0).toLocaleString('en-IN')} ${esc(r.unit || 'Mtrs')}` },
        { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) },
        { key: 'remark', label: 'Remark', render: (r) => esc(r.remark || '—') },
        ...(canEdit ? [{
          key: 'id',
          label: 'Actions',
          sortable: false,
          render: (r) => `<div class="d-inline-flex gap-1">
            <button type="button" class="btn-enterprise btn-enterprise-sm mm-edit-btn" data-id="${esc(r.id)}">Edit</button>
            <button type="button" class="btn-enterprise btn-enterprise-sm text-danger mm-del-btn" data-id="${esc(r.id)}" data-no="${esc(r.machineNo)}">Delete</button>
          </div>`
        }] : [])
      ]
    });

    if (canEdit) {
      document.querySelectorAll('.mm-edit-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const m = machineMap[btn.dataset.id];
          if (m) openEditMachineModal(m);
        });
      });

      document.querySelectorAll('.mm-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!window.confirm(`Delete Machine "${btn.dataset.no}"?`)) return;
          try {
            await apiFetch(`/api/accounting/machines/${btn.dataset.id}`, { method: 'DELETE' });
            showToast(`Machine "${btn.dataset.no}" deleted`);
            loadAll();
          } catch (err) {
            showToast(err.message, 'danger');
          }
        });
      });
    }

    refreshIcons(container);
  }

  document.getElementById('btn-goto-prod').addEventListener('click', () => onNavigate('production'));
  document.getElementById('btn-add-machines')?.addEventListener('click', openAddMachinesModal);

  await loadAll();
}
