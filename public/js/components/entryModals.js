import { apiFetch, state, showToast, expandSelectedCompanyIds } from '../api.js';
import { esc, formatINR, refreshIcons } from '../formatters.js';
import { openModal, closeModal } from './modal.js';

function getInitialScope() {
  const companies = state.meta.companies || [];
  const firms = state.meta.firms || [];
  const selectedCompId = state.filters.companyIds.length === 1
    ? state.filters.companyIds[0]
    : (companies.find((c) => c.companyType === 'Group')?.id || companies[0]?.id || '');
  const selectedFirmId = state.filters.firmIds.length === 1 ? state.filters.firmIds[0] : '';
  return { companies, firms, selectedCompId, selectedFirmId };
}

function getFirmsForCompany(companyId, allFirms) {
  if (!companyId) return allFirms;
  const expanded = expandSelectedCompanyIds([companyId]);
  return allFirms.filter((f) => expanded.includes(f.company_id));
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
          <input name="billDate" type="date" class="filter-control w-100" value="${today}" required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Due Date</label>
          <input name="dueDate" type="date" class="filter-control w-100" />
        </div>

        <div class="col-md-4">
          <label class="filter-label">Supplier / Party Name *</label>
          <input name="partyName" class="filter-control w-100" placeholder="e.g. Vardhman Threads Ltd." required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Supplier GSTIN (for ITC)</label>
          <input name="partyGstin" class="filter-control w-100 text-uppercase" maxlength="15" placeholder="24AAACV..." />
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
          <input name="billDate" type="date" class="filter-control w-100" value="${today}" required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Due Date</label>
          <input name="dueDate" type="date" class="filter-control w-100" />
        </div>

        <div class="col-md-4">
          <label class="filter-label">Customer / Party Name *</label>
          <input name="partyName" class="filter-control w-100" placeholder="e.g. Siddharth Apparels Pvt. Ltd." required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Buyer GSTIN (B2B / GSTR-1)</label>
          <input name="partyGstin" class="filter-control w-100 text-uppercase" maxlength="15" placeholder="27AAACS..." />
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
          <label class="filter-label">Machine / Loom Code *</label>
          <input name="machineCode" class="filter-control w-100 text-uppercase" placeholder="e.g. AJ-01" required />
        </div>
        <div class="col-md-4">
          <label class="filter-label">Machine Type</label>
          <select name="machineType" class="filter-control w-100">
            <option>Airjet Loom</option>
            <option>Rapier Loom</option>
            <option>Waterjet Loom</option>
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
          <select name="unit" class="filter-control w-100">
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
