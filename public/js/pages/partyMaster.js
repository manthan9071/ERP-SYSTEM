import { apiFetch, getQueryString, state, canEditModule, showToast, getScopedCompanies } from '../api.js';
import { formatINR, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { renderDataTable } from '../components/dataTable.js';
import { openModal, closeModal } from '../components/modal.js';

const HEAD_OPTIONS = [
  'Sundry Debtors (Customer)',
  'Sundry Creditors (Supplier)',
  'Both (Debtor & Creditor)',
  'Broker / Commission Agent',
  'Transporter',
  'Job Work Party',
  'Expense / Service Vendor'
];

export function openPartyMasterModal({ existingParty = null, onSaved } = {}) {
  const companies = getScopedCompanies();
  if (companies.length === 0) {
    showToast('Create a Main Company / Group first.', 'warning');
    return;
  }

  const isEdit = Boolean(existingParty?.id);
  const p = existingParty || {};
  const selComp = p.companyId || (state.filters.companyIds.length === 1 ? state.filters.companyIds[0] : companies[0].id);
  const currentHead = p.head || 'Sundry Debtors (Customer)';

  openModal({
    title: isEdit ? `Edit Party Master · ${p.name}` : 'Add Party Account (Party Master)',
    size: 'modal-xl',
    bodyHtml: `
      <form id="form-party-master" class="d-flex flex-column gap-3">
        <!-- Section 1: GST Lookup & Identity -->
        <div class="p-3 rounded border bg-white">
          <div class="fw-semibold mb-2" style="font-size:13px;color:#111827;">1. GST Verification &amp; Identity</div>
          <div class="row g-3">
            <div class="col-md-4">
              <label class="filter-label">Company / Group *</label>
              <select name="companyId" class="filter-control w-100" required>
                ${companies.map((c) => `<option value="${esc(c.id)}" ${c.id === selComp ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
              </select>
            </div>
            <div class="col-md-4">
              <label class="filter-label">Account Head *</label>
              <select name="head" id="pm-head" class="filter-control w-100" required>
                ${HEAD_OPTIONS.map((h) => `<option value="${esc(h)}" ${currentHead === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-4">
              <label class="filter-label">Party GST Number</label>
              <div class="d-flex gap-2">
                <input name="gstin" id="pm-gstin" class="filter-control flex-grow-1 text-uppercase" maxlength="15" value="${esc(p.gstin || '')}" placeholder="e.g. 24AABCM4821K1Z5" />
                <button type="button" class="btn-enterprise" id="pm-check-gst">
                  <i data-lucide="search-check" class="icon-14"></i> Check
                </button>
              </div>
              <div id="pm-gst-msg" class="mt-1" style="font-size:11.5px;display:none;"></div>
            </div>

            <div class="col-md-5">
              <label class="filter-label">Party Name *</label>
              <input name="name" id="pm-name" class="filter-control w-100" value="${esc(p.name || '')}" placeholder="Legal / Trade Name (auto-filled on GST Check)" required />
            </div>
            <div class="col-md-2">
              <label class="filter-label">Party Short Code</label>
              <input name="shortCode" id="pm-short" class="filter-control w-100 text-uppercase" value="${esc(p.shortCode || '')}" placeholder="e.g. SYRN" />
            </div>
            <div class="col-md-5">
              <label class="filter-label">Party Print Name</label>
              <input name="printName" id="pm-print" class="filter-control w-100" value="${esc(p.printName || '')}" placeholder="Name to print on Invoices &amp; Ledger" />
            </div>
          </div>
        </div>

        <!-- Section 2: Address & State -->
        <div class="p-3 rounded border bg-white">
          <div class="fw-semibold mb-2" style="font-size:13px;color:#111827;">2. Address &amp; State Details</div>
          <div class="row g-3">
            <div class="col-md-6">
              <label class="filter-label">Address</label>
              <input name="address" id="pm-address" class="filter-control w-100" value="${esc(p.address || '')}" placeholder="Auto-filled from GST or enter full address" />
            </div>
            <div class="col-md-2">
              <label class="filter-label">Pincode</label>
              <input name="pincode" id="pm-pincode" class="filter-control w-100" maxlength="10" value="${esc(p.pincode || '')}" placeholder="395002" />
            </div>
            <div class="col-md-2">
              <label class="filter-label">City</label>
              <input name="city" id="pm-city" class="filter-control w-100" value="${esc(p.city || '')}" placeholder="Surat" />
            </div>
            <div class="col-md-1">
              <label class="filter-label">Code</label>
              <input name="stateCode" id="pm-state-code" class="filter-control w-100" maxlength="2" value="${esc(p.stateCode || '')}" placeholder="24" />
            </div>
            <div class="col-md-1" style="min-width:130px;flex:1 0 130px;">
              <label class="filter-label">State</label>
              <input name="state" id="pm-state" class="filter-control w-100" value="${esc(p.state || '')}" placeholder="Gujarat" />
            </div>
          </div>
        </div>

        <!-- Section 3: Credit Terms, TDS, Grouping & Opening Balance -->
        <div class="p-3 rounded border bg-white">
          <div class="fw-semibold mb-2" style="font-size:13px;color:#111827;">3. Credit Terms, Broker, Tax &amp; Grouping</div>
          <div class="row g-3">
            <div class="col-md-2">
              <label class="filter-label">Due Days</label>
              <input name="dueDays" type="number" min="0" class="filter-control w-100" value="${esc(p.dueDays ?? p.creditDays ?? 45)}" />
            </div>
            <div class="col-md-3">
              <label class="filter-label">Broker</label>
              <input name="broker" class="filter-control w-100" value="${esc(p.broker || '')}" placeholder="Broker / Agent name" />
            </div>
            <div class="col-md-2">
              <label class="filter-label">TDS (%)</label>
              <input name="tdsRate" type="number" step="0.01" min="0" class="filter-control w-100" value="${esc(p.tdsRate ?? 0)}" placeholder="0.00" />
            </div>
            <div class="col-md-2">
              <label class="filter-label">PAN No</label>
              <input name="pan" id="pm-pan" class="filter-control w-100 text-uppercase" maxlength="10" value="${esc(p.pan || '')}" placeholder="AABCM4821K" />
            </div>
            <div class="col-md-3">
              <label class="filter-label">Interest % p.a.</label>
              <input name="interestRate" type="number" step="0.5" min="0" class="filter-control w-100" value="${esc(p.interestRate ?? 15)}" />
            </div>

            <div class="col-md-3">
              <label class="filter-label">Group</label>
              <input name="partyGroup" class="filter-control w-100" value="${esc(p.partyGroup || '')}" placeholder="e.g. Yarn Suppliers / Grey Buyers" />
            </div>
            <div class="col-md-3">
              <label class="filter-label">Sub Group</label>
              <input name="subGroup" class="filter-control w-100" value="${esc(p.subGroup || '')}" placeholder="e.g. Surat Local / Outstation" />
            </div>
            <div class="col-md-4">
              <label class="filter-label">Opening Balance (INR)</label>
              <input name="openingBalance" type="number" step="0.01" class="filter-control w-100" value="${esc(p.openingBalance ?? 0)}" />
            </div>
            <div class="col-md-2">
              <label class="filter-label">Opening Dr / Cr</label>
              <select name="openingType" class="filter-control w-100">
                <option value="Dr" ${(p.openingType || 'Dr') === 'Dr' ? 'selected' : ''}>Dr (Receivable)</option>
                <option value="Cr" ${p.openingType === 'Cr' ? 'selected' : ''}>Cr (Payable)</option>
              </select>
            </div>
          </div>
        </div>

        <!-- Section 4: Contact & Bank Details -->
        <div class="row g-3">
          <div class="col-lg-5">
            <div class="p-3 rounded border bg-white h-100">
              <div class="fw-semibold mb-2" style="font-size:13px;color:#111827;">4. Contact Details</div>
              <div class="row g-2">
                <div class="col-12">
                  <label class="filter-label">Mobile Number</label>
                  <input name="mobile" class="filter-control w-100" value="${esc(p.mobile || p.contactPhone || '')}" placeholder="+91 98..." />
                </div>
                <div class="col-12">
                  <label class="filter-label">WhatsApp Number</label>
                  <input name="whatsapp" class="filter-control w-100" value="${esc(p.whatsapp || '')}" placeholder="+91 98..." />
                </div>
                <div class="col-12">
                  <label class="filter-label">Email</label>
                  <input name="email" type="email" class="filter-control w-100" value="${esc(p.email || '')}" placeholder="accounts@party.com" />
                </div>
              </div>
            </div>
          </div>
          <div class="col-lg-7">
            <div class="p-3 rounded border bg-white h-100">
              <div class="fw-semibold mb-2" style="font-size:13px;color:#111827;">5. Bank &amp; UPI Details</div>
              <div class="row g-2">
                <div class="col-md-6">
                  <label class="filter-label">Bank Name</label>
                  <input name="bankName" class="filter-control w-100" value="${esc(p.bankName || '')}" placeholder="e.g. HDFC Bank" />
                </div>
                <div class="col-md-6">
                  <label class="filter-label">Bank Branch</label>
                  <input name="bankBranch" class="filter-control w-100" value="${esc(p.bankBranch || '')}" placeholder="Ring Road, Surat" />
                </div>
                <div class="col-md-4">
                  <label class="filter-label">Bank IFSC</label>
                  <input name="bankIfsc" class="filter-control w-100 text-uppercase" maxlength="11" value="${esc(p.bankIfsc || '')}" placeholder="HDFC0000123" />
                </div>
                <div class="col-md-4">
                  <label class="filter-label">Bank A/C No</label>
                  <input name="bankAccountNo" class="filter-control w-100" value="${esc(p.bankAccountNo || '')}" placeholder="Account Number" />
                </div>
                <div class="col-md-4">
                  <label class="filter-label">Bank UPI ID</label>
                  <input name="bankUpiId" class="filter-control w-100" value="${esc(p.bankUpiId || '')}" placeholder="party@hdfcbank" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Section 5: MSME & Remark -->
        <div class="p-3 rounded border bg-white">
          <div class="fw-semibold mb-2" style="font-size:13px;color:#111827;">6. MSME Details &amp; Remark</div>
          <div class="row g-3">
            <div class="col-md-3">
              <label class="filter-label">MSME Registration No</label>
              <input name="msmeRegNo" class="filter-control w-100 text-uppercase" value="${esc(p.msmeRegNo || '')}" placeholder="UDYAM-GJ-00-0000000" />
            </div>
            <div class="col-md-2">
              <label class="filter-label">MSME Type</label>
              <select name="msmeType" class="filter-control w-100">
                ${['None', 'Micro', 'Small', 'Medium'].map((t) => `<option value="${t}" ${(p.msmeType || 'None') === t ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="filter-label">MSME Activity</label>
              <select name="msmeActivity" class="filter-control w-100">
                ${['None', 'Manufacturing', 'Services', 'Trading'].map((a) => `<option value="${a}" ${(p.msmeActivity || 'None') === a ? 'selected' : ''}>${a}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-5">
              <label class="filter-label">Remark</label>
              <input name="remark" class="filter-control w-100" value="${esc(p.remark || '')}" placeholder="Payment notes, transport instructions, terms..." />
            </div>
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
      <button type="submit" form="form-party-master" class="btn-enterprise btn-enterprise-primary">${isEdit ? 'Update Party Account' : 'Save Party Account'}</button>
    `
  });

  const gstInput = document.getElementById('pm-gstin');
  const checkBtn = document.getElementById('pm-check-gst');
  const runGstCheck = async () => {
    const g = gstInput.value.trim();
    const msg = document.getElementById('pm-gst-msg');
    if (!g) { showToast('Enter a 15-character GSTIN first.', 'warning'); return; }
    msg.style.display = 'block';
    msg.className = 'mt-1 text-secondary';
    msg.textContent = 'Checking GSTIN...';

    try {
      const info = await apiFetch(`/api/gst/lookup/${encodeURIComponent(g)}`);
      gstInput.value = info.gstin;
      const partyName = info.tradeName || info.legalName;
      if (partyName) {
        document.getElementById('pm-name').value = partyName;
        if (!document.getElementById('pm-print').value.trim()) {
          document.getElementById('pm-print').value = partyName;
        }
        if (!document.getElementById('pm-short').value.trim()) {
          document.getElementById('pm-short').value = partyName.replace(/[^A-Za-z]/g, '').slice(0, 5).toUpperCase();
        }
      }
      if (info.address) document.getElementById('pm-address').value = info.address;
      if (info.pincode) document.getElementById('pm-pincode').value = info.pincode;
      if (info.city) document.getElementById('pm-city').value = info.city;
      if (info.stateCode) document.getElementById('pm-state-code').value = info.stateCode;
      if (info.state) document.getElementById('pm-state').value = info.state;
      if (info.pan) document.getElementById('pm-pan').value = info.pan;

      msg.className = `mt-1 ${info.source === 'live_gst_api' ? 'text-success' : info.checksumValid ? 'text-warning' : 'text-danger'}`;
      msg.innerHTML = esc(info.message) + (info.requiresApiKey ? ' <a href="#settings" id="pm-go-settings" class="fw-semibold" style="color:var(--accent);">Open Settings</a>' : '');
      document.getElementById('pm-go-settings')?.addEventListener('click', () => closeModal());
    } catch (err) {
      msg.className = 'mt-1 text-danger';
      msg.textContent = err.message;
    }
  };

  checkBtn.addEventListener('click', runGstCheck);
  gstInput.addEventListener('input', () => {
    if (gstInput.value.trim().length === 15) runGstCheck();
  });

  document.getElementById('form-party-master').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target));
    try {
      const url = isEdit ? `/api/accounting/parties/${p.id}` : '/api/accounting/parties';
      const method = isEdit ? 'PUT' : 'POST';
      const saved = await apiFetch(url, { method, body: JSON.stringify(payload) });
      closeModal();
      showToast(isEdit ? `Party "${saved.name}" updated` : `Party "${saved.name}" saved`);
      if (onSaved) onSaved(saved);
    } catch (err) {
      showToast(err.message, 'danger');
    }
  });

  refreshIcons(document.getElementById('app-modal-body'));
}

export async function renderPartyMasterPage(container, { onNavigate, onFilterApplied }) {
  const canEdit = canEditModule('ledger');

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Party Master</h1>
        <p class="page-subtitle">Create &amp; manage Party Accounts with GSTIN auto-fill, Due Days, Broker, TDS, Bank, and MSME details.</p>
      </div>
      <div class="d-flex flex-wrap gap-2">
        <button type="button" class="btn-enterprise" id="btn-goto-ledger">
          <i data-lucide="book-open" class="icon-14"></i> Go to Ledger Statements
        </button>
        ${canEdit ? `
          <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-new-party">
            <i data-lucide="user-plus" class="icon-14"></i> Add Party Account
          </button>
        ` : ''}
      </div>
    </div>

    <div id="pm-filter-bar"></div>
    <div id="pm-kpis" class="kpi-grid"></div>
    <div id="pm-directory-table"></div>
  `;

  async function loadAll() {
    renderFilterBar(document.getElementById('pm-filter-bar'), {
      onApply: () => { onFilterApplied(); loadAll(); }
    });

    const parties = await apiFetch(`/api/accounting/parties?${getQueryString()}`);
    const partyMap = Object.fromEntries(parties.map((p) => [p.id, p]));

    const debtors = parties.filter((p) => p.partyType === 'Customer' || String(p.head || '').includes('Debtor')).length;
    const creditors = parties.filter((p) => p.partyType === 'Supplier' || String(p.head || '').includes('Creditor')).length;
    const gstRegistered = parties.filter((p) => Boolean(p.gstin)).length;

    document.getElementById('pm-kpis').innerHTML = [
      renderKpiCard({ label: 'Total Party Accounts', value: String(parties.length), subtext: 'Synced across Sales & Purchase autocomplete' }),
      renderKpiCard({ label: 'Sundry Debtors', value: String(debtors), subtext: 'Customers / Buyers' }),
      renderKpiCard({ label: 'Sundry Creditors', value: String(creditors), subtext: 'Suppliers / Vendors' }),
      renderKpiCard({ label: 'GST-Registered Parties', value: String(gstRegistered), subtext: `${parties.length - gstRegistered} Unregistered` })
    ].join('');

    renderDataTable(document.getElementById('pm-directory-table'), {
      title: 'Party Account Master Directory',
      subtitle: `${parties.length} accounts — type a few letters in Purchase, Sales, or Vouchers to auto-fill GSTIN & Due Days`,
      rows: parties,
      pageSize: 15,
      emptyText: 'No Party Accounts created yet. Click "Add Party Account" above to add your first party.',
      columns: [
        { key: 'shortCode', label: 'Code', render: (r) => r.shortCode ? `<span class="ent-badge badge-neutral">${esc(r.shortCode)}</span>` : '—' },
        {
          key: 'name',
          label: 'Party Name',
          render: (r) => `<strong>${esc(r.name)}</strong>${r.printName && r.printName !== r.name ? `<div style="font-size:11.5px;color:#6B7280;">Print: ${esc(r.printName)}</div>` : ''}`
        },
        { key: 'head', label: 'Head', render: (r) => `<span class="ent-badge badge-accent">${esc(r.head || r.partyType)}</span>` },
        { key: 'gstin', label: 'GSTIN', render: (r) => r.gstin ? `<code>${esc(r.gstin)}</code>` : '<span class="text-secondary">Unregistered</span>' },
        { key: 'city', label: 'City / State', render: (r) => esc([r.city, r.state].filter(Boolean).join(', ') || '—') },
        { key: 'dueDays', label: 'Due Days', align: 'right', render: (r) => `${esc(r.dueDays ?? r.creditDays ?? 45)}d` },
        { key: 'broker', label: 'Broker', render: (r) => esc(r.broker || '—') },
        { key: 'mobile', label: 'Mobile / WA', render: (r) => esc(r.mobile || r.whatsapp || '—') },
        { key: 'msmeType', label: 'MSME', render: (r) => r.msmeRegNo ? `<span class="ent-badge badge-success">${esc(r.msmeType || 'MSME')}</span>` : '—' },
        { key: 'openingBalance', label: 'Opening', align: 'right', render: (r) => `${formatINR(r.openingBalance || 0)} ${esc(r.openingType || 'Dr')}` },
        {
          key: 'id',
          label: 'Actions',
          sortable: false,
          render: (r) => `<div class="d-inline-flex gap-1">
            <button type="button" class="btn-enterprise btn-enterprise-sm pm-view-stmt-btn" data-name="${esc(r.name)}">Ledger</button>
            ${canEdit ? `<button type="button" class="btn-enterprise btn-enterprise-sm pm-edit-btn" data-id="${esc(r.id)}">Edit</button>` : ''}
            ${canEdit ? `<button type="button" class="btn-enterprise btn-enterprise-sm text-danger pm-del-btn" data-id="${esc(r.id)}" data-name="${esc(r.name)}">Delete</button>` : ''}
          </div>`
        }
      ]
    });

    document.querySelectorAll('.pm-view-stmt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedLedgerParty = btn.dataset.name;
        onNavigate('ledger');
      });
    });

    document.querySelectorAll('.pm-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const party = partyMap[btn.dataset.id];
        if (party) openPartyMasterModal({ existingParty: party, onSaved: () => loadAll() });
      });
    });

    document.querySelectorAll('.pm-del-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm(`Delete Party "${btn.dataset.name}"?`)) return;
        try {
          await apiFetch(`/api/accounting/parties/${btn.dataset.id}`, { method: 'DELETE' });
          showToast(`Party "${btn.dataset.name}" deleted`);
          loadAll();
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });
    });

    refreshIcons(container);
  }

  document.getElementById('btn-goto-ledger').addEventListener('click', () => onNavigate('ledger'));
  document.getElementById('btn-new-party')?.addEventListener('click', () => {
    openPartyMasterModal({ onSaved: () => loadAll() });
  });

  await loadAll();
}
