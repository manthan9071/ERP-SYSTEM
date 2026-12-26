import { apiFetch, state, showToast, expandSelectedCompanyIds, getScopedCompanies, getScopedFirms, getQueryString } from '../api.js';
import { esc, formatINR, refreshIcons } from '../formatters.js';
import { openModal, closeModal } from './modal.js';

function getInitialScope() {
  const companies = getScopedCompanies();
  const firms = getScopedFirms();
  const selectedCompId = state.filters.companyIds.length === 1
    ? state.filters.companyIds[0]
    : (companies.find((c) => c.companyType === 'Group')?.id || companies[0]?.id || '');
  const selectedFirmId = state.filters.firmIds.length === 1 ? state.filters.firmIds[0] : (firms.length === 1 ? firms[0].id : '');
  return { companies, firms, selectedCompId, selectedFirmId };
}

function getFirmsForCompany(companyId, allFirms) {
  if (!companyId) return allFirms;
  const expanded = expandSelectedCompanyIds([companyId]);
  return allFirms.filter((f) => expanded.includes(f.company_id));
}

function addDaysIso(dateStr, days) {
  if (!dateStr || !days || Number(days) <= 0) return '';
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + Number(days));
  return d.toISOString().slice(0, 10);
}

export async function attachPartyAutocomplete({ inputId, gstinId, stateId, billDateId, dueDateId, hintId }) {
  const input = document.getElementById(inputId);
  if (!input) return;

  let allParties = [];
  try {
    allParties = await apiFetch(`/api/accounting/parties?${getQueryString()}`);
  } catch {
    allParties = [];
  }

  const parent = input.parentElement;
  if (parent) parent.style.position = 'relative';

  const dropdown = document.createElement('div');
  dropdown.className = 'party-suggest-menu bg-white border rounded shadow-sm';
  dropdown.style.cssText = 'display:none;position:absolute;left:0;right:0;top:100%;margin-top:2px;max-height:230px;overflow-y:auto;z-index:1060;border-color:#E5E7EB !important;';
  parent?.appendChild(dropdown);

  let selectedParty = null;
  let activeIdx = -1;
  let matches = [];

  const applyParty = (p) => {
    selectedParty = p;
    input.value = p.name;
    if (gstinId && document.getElementById(gstinId)) {
      document.getElementById(gstinId).value = p.gstin || '';
    }
    if (stateId && document.getElementById(stateId)) {
      document.getElementById(stateId).value = p.state || '';
    }
    if (dueDateId && billDateId) {
      const bEl = document.getElementById(billDateId);
      const dEl = document.getElementById(dueDateId);
      const dueDays = Number(p.dueDays ?? p.creditDays ?? 0);
      if (bEl && dEl && bEl.value && dueDays > 0) {
        dEl.value = addDaysIso(bEl.value, dueDays);
      }
    }
    const hintEl = hintId ? document.getElementById(hintId) : null;
    if (hintEl) {
      const parts = [
        p.gstin ? `GSTIN: ${p.gstin}` : 'Unregistered GST',
        p.state || p.city || '',
        Number(p.dueDays ?? p.creditDays ?? 0) > 0 ? `Due: ${p.dueDays ?? p.creditDays}d` : '',
        p.broker ? `Broker: ${p.broker}` : ''
      ].filter(Boolean);
      hintEl.textContent = parts.join(' · ');
      hintEl.style.display = 'block';
    }
    dropdown.style.display = 'none';
  };

  if (billDateId && dueDateId) {
    document.getElementById(billDateId)?.addEventListener('change', (e) => {
      if (selectedParty) {
        const dueDays = Number(selectedParty.dueDays ?? selectedParty.creditDays ?? 0);
        if (dueDays > 0) document.getElementById(dueDateId).value = addDaysIso(e.target.value, dueDays);
      }
    });
  }

  const renderList = (query) => {
    const q = String(query || '').trim().toLowerCase();
    matches = allParties
      .filter((p) => {
        if (!q) return true;
        const hay = `${p.name} ${p.shortCode || ''} ${p.printName || ''} ${p.gstin || ''} ${p.city || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 10);

    activeIdx = -1;
    if (matches.length === 0) {
      dropdown.style.display = 'none';
      return;
    }

    dropdown.innerHTML = matches.map((p, idx) => `
      <button type="button" class="party-suggest-item w-100 text-start border-0 border-bottom px-2 py-2 bg-white" data-idx="${idx}" style="font-size:12.5px;border-color:#F3F4F6 !important;">
        <div class="d-flex align-items-center justify-content-between gap-2">
          <span class="fw-semibold text-dark">${esc(p.name)}</span>
          ${p.shortCode ? `<span class="ent-badge badge-neutral">${esc(p.shortCode)}</span>` : ''}
        </div>
        <div style="font-size:11px;color:#6B7280;">
          ${esc(p.gstin || 'No GSTIN')} · ${esc([p.city, p.state].filter(Boolean).join(', ') || p.head || p.partyType)} · Due: ${esc(p.dueDays ?? p.creditDays ?? 45)}d
        </div>
      </button>
    `).join('');
    dropdown.style.display = 'block';

    dropdown.querySelectorAll('.party-suggest-item').forEach((btn) => {
      btn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        const p = matches[Number(btn.dataset.idx)];
        if (p) applyParty(p);
      });
    });
  };

  const highlightActive = () => {
    dropdown.querySelectorAll('.party-suggest-item').forEach((el, idx) => {
      el.style.background = idx === activeIdx ? '#EEF2FF' : '#FFFFFF';
    });
  };

  input.addEventListener('focus', () => renderList(input.value));
  input.addEventListener('input', () => {
    selectedParty = null;
    const hintEl = hintId ? document.getElementById(hintId) : null;
    if (hintEl) hintEl.style.display = 'none';
    renderList(input.value);
    const exact = allParties.find((p) =>
      p.name.toLowerCase() === input.value.trim().toLowerCase()
      || (p.shortCode && p.shortCode.toLowerCase() === input.value.trim().toLowerCase())
    );
    if (exact && input.value.trim().length >= 2 && exact.name.toLowerCase() === input.value.trim().toLowerCase()) {
      applyParty(exact);
    }
  });
  input.addEventListener('keydown', (e) => {
    if (dropdown.style.display === 'none' || matches.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % matches.length;
      highlightActive();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + matches.length) % matches.length;
      highlightActive();
    } else if (e.key === 'Enter' && activeIdx >= 0) {
      e.preventDefault();
      applyParty(matches[activeIdx]);
    } else if (e.key === 'Escape') {
      dropdown.style.display = 'none';
    }
  });
  input.addEventListener('blur', () => {
    setTimeout(() => { dropdown.style.display = 'none'; }, 150);
  });
}

function bindCompanyFirmSelect(compSelId, firmSelId, allFirms) {
  const compSel = document.getElementById(compSelId);
  const firmSel = document.getElementById(firmSelId);
  if (!compSel || !firmSel) return;

  compSel.addEventListener('change', () => {
    const list = getFirmsForCompany(compSel.value, allFirms);
    firmSel.innerHTML = `<option value="">— Select Firm —</option>` +
      list.map((f) => `<option value="${esc(f.id)}">${esc(f.name)} (${esc(f.code)})</option>`).join('');
  });
}

export function openPurchaseEntryModal({ onSaved } = {}) {
  const { companies, firms, selectedCompId, selectedFirmId } = getInitialScope();
  if (companies.length === 0) {
    showToast('Create a Main Company / Group & Firm first.', 'warning');
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const initialFirms = getFirmsForCompany(selectedCompId, firms);

  openModal({
    title: 'New Purchase Entry',
    size: 'modal-lg',
    bodyHtml: `
      <form id="form-entry-purchase" class="row g-3">
        <div class="col-md-6">
          <label class="filter-label">Company / Group *</label>
          <select name="companyId" id="ep-comp" class="filter-control w-100" required>
            ${companies.map((c) => `<option value="${esc(c.id)}" ${c.id === selectedCompId ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
          </select>
        </div>
        <div class="col-md-6">
          <label class="filter-label">Firm (GST Entity)</label>
          <select name="firmId" id="ep-firm" class="filter-control w-100">
            <option value="">— Select Firm —</option>
            ${initialFirms.map((f) => `<option value="${esc(f.id)}" ${f.id === selectedFirmId ? 'selected' : ''}>${esc(f.name)} (${esc(f.code)})</option>`).join('')}
          </select>
        </div>

        <div class="col-md-4">
          <label class="filter-label">Bill Number *</label>
          <input name="billNumber" class="filter-control w-100" placeholder="e.g. PUR-2627-001" required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Bill Date *</label>
          <input name="billDate" id="ep-bdate" type="date" class="filter-control w-100" value="${today}" required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Due Date</label>
          <input name="dueDate" id="ep-ddate" type="date" class="filter-control w-100" />
        </div>

        <div class="col-md-4">
          <label class="filter-label">Supplier / Party Name * <span class="text-secondary fw-normal">(Type to suggest)</span></label>
          <input name="partyName" id="ep-party" class="filter-control w-100" placeholder="Type name or short code..." autocomplete="off" required />
          <input type="hidden" name="partyState" id="ep-party-state" />
          <div id="ep-party-hint" class="mt-1 text-secondary" style="font-size:11px;display:none;"></div>
        </div>
        <div class="col-md-4">
          <label class="filter-label">Supplier GSTIN (Auto-filled from Party)</label>
          <input name="partyGstin" id="ep-gstin" class="filter-control w-100 text-uppercase" maxlength="15" placeholder="Auto-filled or enter 24AAACV..." />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Yarn / Grey Quality *</label>
          <input name="qualityName" class="filter-control w-100" placeholder="e.g. 30s Combed Cotton Yarn" required />
        </div>

        <div class="col-md-3">
          <label class="filter-label">Quantity</label>
          <input name="quantity" id="ep-qty" type="number" step="0.01" class="filter-control w-100" value="0" />
        </div>
        <div class="col-md-2">
          <label class="filter-label">Unit</label>
          <select name="unit" class="filter-control w-100">
            <option>Mtrs</option>
            <option>Kgs</option>
            <option>Pcs</option>
          </select>
        </div>
        <div class="col-md-3">
          <label class="filter-label">Rate (INR)</label>
          <input name="rate" id="ep-rate" type="number" step="0.01" class="filter-control w-100" value="0" />
        </div>
        <div class="col-md-2">
          <label class="filter-label">GST %</label>
          <select name="gstRate" id="ep-gst" class="filter-control w-100">
            <option value="5" selected>5%</option>
            <option value="12">12%</option>
            <option value="18">18%</option>
            <option value="0">0%</option>
          </select>
        </div>
        <div class="col-md-2">
          <label class="filter-label">Taxable</label>
          <input name="taxableAmount" id="ep-taxable" type="number" step="0.01" class="filter-control w-100" value="0" />
        </div>

        <div class="col-md-4">
          <label class="filter-label">Total Bill Amount (INR) *</label>
          <input name="totalAmount" id="ep-total" type="number" step="0.01" class="filter-control w-100 fw-semibold" value="0" required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Paid Amount (INR)</label>
          <input name="paidAmount" id="ep-paid" type="number" step="0.01" class="filter-control w-100" value="0" />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Pending Payable</label>
          <div id="ep-pending-preview" class="filter-control w-100 d-flex align-items-center bg-light fw-semibold">₹0</div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
      <button type="submit" form="form-entry-purchase" class="btn-enterprise btn-enterprise-primary">Save Purchase Entry</button>
    `
  });

  bindCompanyFirmSelect('ep-comp', 'ep-firm', firms);
  attachPartyAutocomplete({
    inputId: 'ep-party',
    gstinId: 'ep-gstin',
    stateId: 'ep-party-state',
    billDateId: 'ep-bdate',
    dueDateId: 'ep-ddate',
    hintId: 'ep-party-hint'
  });

  const recalc = (fromQtyRate = false) => {
    const qty = Number(document.getElementById('ep-qty').value || 0);
    const rate = Number(document.getElementById('ep-rate').value || 0);
    const gst = Number(document.getElementById('ep-gst').value || 0);
    if (fromQtyRate) {
      const tax = Math.round(qty * rate);
      document.getElementById('ep-taxable').value = tax;
      document.getElementById('ep-total').value = Math.round(tax + (tax * gst) / 100);
    }
    const total = Number(document.getElementById('ep-total').value || 0);
    const paid = Number(document.getElementById('ep-paid').value || 0);
    document.getElementById('ep-pending-preview').textContent = formatINR(Math.max(0, total - paid));
  };

  ['ep-qty', 'ep-rate', 'ep-gst'].forEach((id) => document.getElementById(id).addEventListener('input', () => recalc(true)));
  document.getElementById('ep-taxable').addEventListener('input', () => {
    const tax = Number(document.getElementById('ep-taxable').value || 0);
    const gst = Number(document.getElementById('ep-gst').value || 0);
    document.getElementById('ep-total').value = Math.round(tax + (tax * gst) / 100);
    recalc(false);
  });
  ['ep-total', 'ep-paid'].forEach((id) => document.getElementById(id).addEventListener('input', () => recalc(false)));

  document.getElementById('form-entry-purchase').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target));
    try {
      await apiFetch('/api/entries/purchase', { method: 'POST', body: JSON.stringify(payload) });
      closeModal();
      showToast('Purchase bill added');
      if (onSaved) onSaved();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });
  refreshIcons(document.getElementById('app-modal-body'));
}

export function openSalesEntryModal({ onSaved } = {}) {
  const { companies, firms, selectedCompId, selectedFirmId } = getInitialScope();
  if (companies.length === 0) {
    showToast('Create a Main Company / Group & Firm first.', 'warning');
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const initialFirms = getFirmsForCompany(selectedCompId, firms);

  openModal({
    title: 'New Sales Entry',
    size: 'modal-lg',
    bodyHtml: `
      <form id="form-entry-sales" class="row g-3">
        <div class="col-md-6">
          <label class="filter-label">Company / Group *</label>
          <select name="companyId" id="es-comp" class="filter-control w-100" required>
            ${companies.map((c) => `<option value="${esc(c.id)}" ${c.id === selectedCompId ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
          </select>
        </div>
        <div class="col-md-6">
          <label class="filter-label">Firm (GST Entity)</label>
          <select name="firmId" id="es-firm" class="filter-control w-100">
            <option value="">— Select Firm —</option>
            ${initialFirms.map((f) => `<option value="${esc(f.id)}" ${f.id === selectedFirmId ? 'selected' : ''}>${esc(f.name)} (${esc(f.code)})</option>`).join('')}
          </select>
        </div>

        <div class="col-md-4">
          <label class="filter-label">Invoice Number *</label>
          <input name="billNumber" class="filter-control w-100" placeholder="e.g. INV-2627-001" required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Invoice Date *</label>
          <input name="billDate" id="es-bdate" type="date" class="filter-control w-100" value="${today}" required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Due Date</label>
          <input name="dueDate" id="es-ddate" type="date" class="filter-control w-100" />
        </div>

        <div class="col-md-4">
          <label class="filter-label">Customer / Party Name * <span class="text-secondary fw-normal">(Type to suggest)</span></label>
          <input name="partyName" id="es-party" class="filter-control w-100" placeholder="Type name or short code..." autocomplete="off" required />
          <input type="hidden" name="partyState" id="es-party-state" />
          <div id="es-party-hint" class="mt-1 text-secondary" style="font-size:11px;display:none;"></div>
        </div>
        <div class="col-md-4">
          <label class="filter-label">Buyer GSTIN (Auto-filled from Party)</label>
          <input name="partyGstin" id="es-gstin" class="filter-control w-100 text-uppercase" maxlength="15" placeholder="Auto-filled or enter 27AAACS..." />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Fabric / Yarn Quality *</label>
          <input name="qualityName" class="filter-control w-100" placeholder="e.g. 60x60 Cotton Cambric" required />
        </div>

        <div class="col-md-3">
          <label class="filter-label">Quantity</label>
          <input name="quantity" id="es-qty" type="number" step="0.01" class="filter-control w-100" value="0" />
        </div>
        <div class="col-md-2">
          <label class="filter-label">Unit</label>
          <select name="unit" class="filter-control w-100">
            <option>Mtrs</option>
            <option>Kgs</option>
            <option>Pcs</option>
          </select>
        </div>
        <div class="col-md-3">
          <label class="filter-label">Rate (INR)</label>
          <input name="rate" id="es-rate" type="number" step="0.01" class="filter-control w-100" value="0" />
        </div>
        <div class="col-md-2">
          <label class="filter-label">GST %</label>
          <select name="gstRate" id="es-gst" class="filter-control w-100">
            <option value="5" selected>5%</option>
            <option value="12">12%</option>
            <option value="18">18%</option>
            <option value="0">0%</option>
          </select>
        </div>
        <div class="col-md-2">
          <label class="filter-label">Taxable</label>
          <input name="taxableAmount" id="es-taxable" type="number" step="0.01" class="filter-control w-100" value="0" />
        </div>

        <div class="col-md-4">
          <label class="filter-label">Total Invoice Amount (INR) *</label>
          <input name="totalAmount" id="es-total" type="number" step="0.01" class="filter-control w-100 fw-semibold" value="0" required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Received Amount (INR)</label>
          <input name="receivedAmount" id="es-rec" type="number" step="0.01" class="filter-control w-100" value="0" />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Outstanding Balance</label>
          <div id="es-pending-preview" class="filter-control w-100 d-flex align-items-center bg-light fw-semibold">₹0</div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
      <button type="submit" form="form-entry-sales" class="btn-enterprise btn-enterprise-primary">Save Sales Entry</button>
    `
  });

  bindCompanyFirmSelect('es-comp', 'es-firm', firms);
  attachPartyAutocomplete({
    inputId: 'es-party',
    gstinId: 'es-gstin',
    stateId: 'es-party-state',
    billDateId: 'es-bdate',
    dueDateId: 'es-ddate',
    hintId: 'es-party-hint'
  });

  const recalc = (fromQtyRate = false) => {
    const qty = Number(document.getElementById('es-qty').value || 0);
    const rate = Number(document.getElementById('es-rate').value || 0);
    const gst = Number(document.getElementById('es-gst').value || 0);
    if (fromQtyRate) {
      const tax = Math.round(qty * rate);
      document.getElementById('es-taxable').value = tax;
      document.getElementById('es-total').value = Math.round(tax + (tax * gst) / 100);
    }
    const total = Number(document.getElementById('es-total').value || 0);
    const rec = Number(document.getElementById('es-rec').value || 0);
    document.getElementById('es-pending-preview').textContent = formatINR(Math.max(0, total - rec));
  };

  ['es-qty', 'es-rate', 'es-gst'].forEach((id) => document.getElementById(id).addEventListener('input', () => recalc(true)));
  document.getElementById('es-taxable').addEventListener('input', () => {
    const tax = Number(document.getElementById('es-taxable').value || 0);
    const gst = Number(document.getElementById('es-gst').value || 0);
    document.getElementById('es-total').value = Math.round(tax + (tax * gst) / 100);
    recalc(false);
  });
  ['es-total', 'es-rec'].forEach((id) => document.getElementById(id).addEventListener('input', () => recalc(false)));

  document.getElementById('form-entry-sales').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target));
    try {
      await apiFetch('/api/entries/sales', { method: 'POST', body: JSON.stringify(payload) });
      closeModal();
      showToast('Sales invoice added');
      if (onSaved) onSaved();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });
  refreshIcons(document.getElementById('app-modal-body'));
}

export function openProductionEntryModal({ onSaved } = {}) {
  const { companies, firms, selectedCompId, selectedFirmId } = getInitialScope();
  if (companies.length === 0) {
    showToast('Create a Main Company / Group & Firm first.', 'warning');
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const initialFirms = getFirmsForCompany(selectedCompId, firms);

  openModal({
    title: 'New Production Entry',
    size: 'modal-lg',
    bodyHtml: `
      <form id="form-entry-prod" class="row g-3">
        <div class="col-md-6">
          <label class="filter-label">Company / Group *</label>
          <select name="companyId" id="epr-comp" class="filter-control w-100" required>
            ${companies.map((c) => `<option value="${esc(c.id)}" ${c.id === selectedCompId ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
          </select>
        </div>
        <div class="col-md-6">
          <label class="filter-label">Firm (Unit)</label>
          <select name="firmId" id="epr-firm" class="filter-control w-100">
            <option value="">— Select Firm —</option>
            ${initialFirms.map((f) => `<option value="${esc(f.id)}" ${f.id === selectedFirmId ? 'selected' : ''}>${esc(f.name)} (${esc(f.code)})</option>`).join('')}
          </select>
        </div>

        <div class="col-md-4">
          <label class="filter-label">Production Date *</label>
          <input name="logDate" type="date" class="filter-control w-100" value="${today}" required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Machine / Loom No * <span class="text-secondary fw-normal">(Select or type)</span></label>
          <input name="machineCode" id="epr-machine-code" list="epr-machine-list" class="filter-control w-100 text-uppercase" placeholder="e.g. 1, 2, 3 or AJ-01" autocomplete="off" required />
          <datalist id="epr-machine-list"></datalist>
        </div>
        <div class="col-md-4">
          <label class="filter-label">Machine Type</label>
          <select name="machineType" id="epr-machine-type" class="filter-control w-100">
            <option>Airjet Loom</option>
            <option>Rapier Loom</option>
            <option>Waterjet Loom</option>
            <option>Power Loom</option>
            <option>TFO / Twister</option>
            <option>Warping Machine</option>
            <option>Sizing Machine</option>
            <option>Dyeing Machine</option>
            <option>Stenter Machine</option>
            <option>Digital Printer</option>
            <option>Ring Frame</option>
            <option>Open End Rotor</option>
          </select>
        </div>

        <div class="col-md-6">
          <label class="filter-label">Fabric / Yarn Quality *</label>
          <input name="qualityName" class="filter-control w-100" placeholder="e.g. 60x60 Cotton Cambric" required />
        </div>
        <div class="col-md-3">
          <label class="filter-label">Shift</label>
          <select name="shift" class="filter-control w-100">
            <option>Day/Night</option>
            <option>Day Shift</option>
            <option>Night Shift</option>
          </select>
        </div>
        <div class="col-md-3">
          <label class="filter-label">Unit</label>
          <select name="unit" id="epr-unit" class="filter-control w-100">
            <option>Mtrs</option>
            <option>Kgs</option>
            <option>Pcs</option>
          </select>
        </div>

        <div class="col-md-4">
          <label class="filter-label">Target Output *</label>
          <input name="targetQty" id="epr-target" type="number" step="0.01" class="filter-control w-100" value="1500" required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Actual Output *</label>
          <input name="actualQty" id="epr-actual" type="number" step="0.01" class="filter-control w-100" value="1380" required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Calculated Efficiency</label>
          <div id="epr-eff-preview" class="filter-control w-100 d-flex align-items-center bg-light fw-semibold">92.0%</div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
      <button type="submit" form="form-entry-prod" class="btn-enterprise btn-enterprise-primary">Save Production Entry</button>
    `
  });

  bindCompanyFirmSelect('epr-comp', 'epr-firm', firms);

  let masterMachines = [];
  apiFetch(`/api/accounting/machines?${getQueryString()}`).then((list) => {
    masterMachines = Array.isArray(list) ? list : [];
    const refreshMachineDatalist = () => {
      const cid = document.getElementById('epr-comp')?.value || '';
      const fid = document.getElementById('epr-firm')?.value || '';
      const expanded = cid ? expandSelectedCompanyIds([cid]) : [];
      const filtered = masterMachines.filter((m) => {
        if (expanded.length > 0 && !expanded.includes(m.companyId)) return false;
        if (fid && m.firmId && m.firmId !== fid) return false;
        return m.status !== 'Inactive';
      });
      const dl = document.getElementById('epr-machine-list');
      if (dl) {
        dl.innerHTML = filtered.map((m) => `<option value="${esc(m.machineNo)}">${esc(m.machineType)}${m.firmName ? ` · ${esc(m.firmName)}` : ''}</option>`).join('');
      }
    };
    refreshMachineDatalist();
    document.getElementById('epr-comp')?.addEventListener('change', refreshMachineDatalist);
    document.getElementById('epr-firm')?.addEventListener('change', refreshMachineDatalist);
    document.getElementById('epr-machine-code')?.addEventListener('input', (e) => {
      const code = e.target.value.trim().toUpperCase();
      const cid = document.getElementById('epr-comp')?.value || '';
      const hit = masterMachines.find((m) => m.machineNo.toUpperCase() === code && (!cid || m.companyId === cid))
        || masterMachines.find((m) => m.machineNo.toUpperCase() === code);
      if (hit) {
        if (hit.machineType) document.getElementById('epr-machine-type').value = hit.machineType;
        if (hit.unit) document.getElementById('epr-unit').value = hit.unit;
        if (Number(hit.targetQty) > 0) {
          document.getElementById('epr-target').value = hit.targetQty;
          calcEff();
        }
      }
    });
  }).catch(() => {});

  const calcEff = () => {
    const t = Number(document.getElementById('epr-target').value || 0);
    const a = Number(document.getElementById('epr-actual').value || 0);
    const pct = t > 0 ? ((a / t) * 100).toFixed(1) : '0.0';
    document.getElementById('epr-eff-preview').textContent = `${pct}%`;
  };
  document.getElementById('epr-target').addEventListener('input', calcEff);
  document.getElementById('epr-actual').addEventListener('input', calcEff);

  document.getElementById('form-entry-prod').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target));
    try {
      await apiFetch('/api/entries/production', { method: 'POST', body: JSON.stringify(payload) });
      closeModal();
      showToast('Production entry recorded');
      if (onSaved) onSaved();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });
  refreshIcons(document.getElementById('app-modal-body'));
}

export function openPaymentUpdateModal({ mode, bill, onSaved }) {
  const isSales = mode === 'Sales';
  const currentPaid = Number(bill.paid_amount || 0);
  const total = Number(bill.total_amount || 0);

  openModal({
    title: `${isSales ? 'Record Receipt' : 'Record Payment'} — ${bill.bill_number}`,
    bodyHtml: `
      <form id="form-pay-update" class="d-flex flex-column gap-3">
        <div class="p-2 border rounded bg-light" style="font-size:13px;">
          <div><strong>${esc(bill.party_name)}</strong></div>
          <div>Total: <strong>${formatINR(total)}</strong> · Pending: <strong>${formatINR(bill.pending_amount)}</strong></div>
        </div>
        <div>
          <label class="filter-label">Total ${isSales ? 'Received' : 'Paid'} Amount (INR)</label>
          <input id="pu-amount" type="number" step="0.01" max="${total}" class="filter-control w-100" value="${total}" required />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
      <button type="submit" form="form-pay-update" class="btn-enterprise btn-enterprise-primary">Save</button>
    `
  });

  document.getElementById('form-pay-update').addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = Number(document.getElementById('pu-amount').value || currentPaid);
    try {
      const ep = isSales ? `/api/entries/sales/${bill.id}` : `/api/entries/purchase/${bill.id}`;
      const body = isSales ? { receivedAmount: val } : { paidAmount: val };
      await apiFetch(ep, { method: 'PATCH', body: JSON.stringify(body) });
      closeModal();
      showToast('Payment status updated');
      if (onSaved) onSaved();
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });
}

export function openTaxInvoiceModal(bill) {
  const cgst = Number(bill.cgst_amount || 0);
  const sgst = Number(bill.sgst_amount || 0);
  const igst = Number(bill.igst_amount || 0);
  const hasSplit = (cgst + sgst + igst) > 0;
  const gstHalf = Number((Number(bill.gst_amount || 0) / 2).toFixed(2));
  const showCgst = hasSplit ? cgst : (bill.supply_type === 'InterState' ? 0 : gstHalf);
  const showSgst = hasSplit ? sgst : (bill.supply_type === 'InterState' ? 0 : gstHalf);
  const showIgst = hasSplit ? igst : (bill.supply_type === 'InterState' ? Number(bill.gst_amount || 0) : 0);

  openModal({
    title: `Tax Invoice — ${bill.bill_number}`,
    size: 'modal-lg',
    bodyHtml: `
      <div id="printable-gst-invoice" class="p-3 border rounded bg-white" style="font-size:13px;color:#111827;">
        <div class="d-flex justify-content-between align-items-start pb-3 border-bottom mb-3">
          <div>
            <div style="font-size:18px;font-weight:700;">${esc(bill.firm_name || bill.company_name || 'Seller Firm')}</div>
            <div class="text-secondary" style="font-size:12px;">${esc(bill.firm_address || '')}</div>
            <div style="font-size:12px;"><strong>GSTIN:</strong> <code>${esc(bill.firm_gstin || 'Not Set')}</code></div>
          </div>
          <div class="text-end">
            <div class="ent-badge badge-accent mb-1">TAX INVOICE</div>
            <div><strong>Invoice No:</strong> ${esc(bill.bill_number)}</div>
            <div><strong>Date:</strong> ${esc(bill.transaction_date)}</div>
            <div><strong>Due Date:</strong> ${esc(bill.due_date || bill.transaction_date)}</div>
          </div>
        </div>

        <div class="row mb-3">
          <div class="col-md-6">
            <div style="font-size:11.5px;color:#6B7280;text-transform:uppercase;">Billed To (Buyer)</div>
            <div class="fw-semibold">${esc(bill.party_name)}</div>
            <div>GSTIN: <code>${esc(bill.party_gstin || 'Unregistered (B2C)')}</code></div>
          </div>
          <div class="col-md-6 text-md-end">
            <div style="font-size:11.5px;color:#6B7280;text-transform:uppercase;">Supply Details</div>
            <div>Place of Supply: <strong>${esc(bill.supply_type === 'InterState' ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)')}</strong></div>
            <div>Status: <strong>${esc(bill.status)}</strong></div>
          </div>
        </div>

        <table class="ent-table border mb-3">
          <thead>
            <tr>
              <th>Item / Fabric Quality</th>
              <th>HSN</th>
              <th class="text-num">Qty</th>
              <th class="text-num">Rate</th>
              <th class="text-num">Taxable Value</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>${esc(bill.quality_name)}</td>
              <td>${esc(bill.hsn_code || '5407')}</td>
              <td class="text-num">${esc(bill.quantity)} ${esc(bill.unit)}</td>
              <td class="text-num">${formatINR(bill.rate)}</td>
              <td class="text-num">${formatINR(bill.taxable_amount)}</td>
            </tr>
          </tbody>
        </table>

        <div class="row justify-content-end">
          <div class="col-md-6">
            <table class="ent-table border">
              <tbody>
                <tr><td>Taxable Value</td><td class="text-num">${formatINR(bill.taxable_amount)}</td></tr>
                ${showIgst > 0
                  ? `<tr><td>IGST (${bill.gst_rate || 5}%)</td><td class="text-num">${formatINR(showIgst)}</td></tr>`
                  : `<tr><td>CGST (${(bill.gst_rate || 5) / 2}%)</td><td class="text-num">${formatINR(showCgst)}</td></tr>
                     <tr><td>SGST (${(bill.gst_rate || 5) / 2}%)</td><td class="text-num">${formatINR(showSgst)}</td></tr>`}
                <tr><td><strong>Grand Total</strong></td><td class="text-num"><strong>${formatINR(bill.total_amount)}</strong></td></tr>
                <tr><td>Received</td><td class="text-num">${formatINR(bill.paid_amount)}</td></tr>
                <tr><td>Balance Due</td><td class="text-num"><strong>${formatINR(bill.pending_amount)}</strong></td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Close</button>
      <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-print-gst-inv">Print / Save PDF</button>
    `
  });

  document.getElementById('btn-print-gst-inv').addEventListener('click', () => {
    const content = document.getElementById('printable-gst-invoice').outerHTML;
    const w = window.open('', '_blank', 'width=860,height=720');
    w.document.write(`<html><head><title>Tax Invoice ${esc(bill.bill_number)}</title><link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet"/><link href="/css/styles.css" rel="stylesheet"/></head><body class="p-4 bg-white">${content}<script>setTimeout(()=>window.print(),300);</script></body></html>`);
    w.document.close();
  });
}
