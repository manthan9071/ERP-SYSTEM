import { apiFetch, getQueryString, state, canEditModule, showToast } from '../api.js';
import { formatINR, formatDate, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { renderDataTable } from '../components/dataTable.js';
import { openModal, closeModal } from '../components/modal.js';

export async function renderLedgerPage(container, { onFilterApplied }) {
  let parties = [];
  let selectedPartyName = '';

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Party Ledger &amp; Statements</h1>
        <p class="page-subtitle">Party Master with GSTIN, chronological Dr/Cr ledger statement, and printable/Excel exports.</p>
      </div>
      <div class="d-flex flex-wrap gap-2 no-print">
        ${canEditModule('ledger') ? `
          <button type="button" class="btn-enterprise" id="btn-add-party">
            <i data-lucide="user-plus" class="icon-14"></i> Add / Edit Party
          </button>
        ` : ''}
        <button type="button" class="btn-enterprise" id="btn-print-ledger"><i data-lucide="printer" class="icon-14"></i> Print Statement</button>
        <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-export-ledger"><i data-lucide="download" class="icon-14"></i> Export Excel</button>
      </div>
    </div>

    <div id="led-filter-bar"></div>

    <div class="filter-bar mb-3">
      <div class="filter-group flex-grow-1">
        <span class="filter-label">Select Party for Statement</span>
        <select id="led-party-select" class="filter-control w-100" style="max-width:380px;"></select>
      </div>
      <div id="led-party-info" class="ms-auto text-secondary" style="font-size:12.5px;"></div>
    </div>

    <div id="led-kpis" class="kpi-grid"></div>
    <div id="led-statement-table"></div>
  `;

  async function loadStatement() {
    if (!selectedPartyName) {
      document.getElementById('led-kpis').innerHTML = '';
      document.getElementById('led-statement-table').innerHTML = '<div class="ent-card text-secondary">No parties recorded yet. Add a Party or create a Purchase/Sales entry to view statements.</div>';
      return;
    }

    const stmt = await apiFetch(`/api/accounting/ledger?${getQueryString({ partyName: selectedPartyName })}`);
    const p = stmt.party || {};
    document.getElementById('led-party-info').innerHTML = `
      <strong>${esc(p.name || selectedPartyName)}</strong> · Type: ${esc(p.partyType || 'Party')} · GSTIN: <code>${esc(p.gstin || 'Unregistered')}</code>
    `;

    document.getElementById('led-kpis').innerHTML = [
      renderKpiCard({ label: 'Opening Balance', value: `${formatINR(stmt.openingBalance)} ${stmt.openingType}`, subtext: 'Brought forward' }),
      renderKpiCard({ label: 'Total Debit (Dr)', value: formatINR(stmt.totalDebit), subtext: 'Sales, Payments & Debit Notes' }),
      renderKpiCard({ label: 'Total Credit (Cr)', value: formatINR(stmt.totalCredit), subtext: 'Purchases, Receipts & Credit Notes' }),
      renderKpiCard({ label: 'Closing Balance', value: `${formatINR(stmt.closingBalance)} ${stmt.closingType}`, subtext: stmt.closingType === 'Dr' ? 'Receivable from Party' : 'Payable to Party' })
    ].join('');

    renderDataTable(document.getElementById('led-statement-table'), {
      title: `Account Statement — ${selectedPartyName}`,
      subtitle: `Opening: ${formatINR(stmt.openingBalance)} ${stmt.openingType} · Closing: ${formatINR(stmt.closingBalance)} ${stmt.closingType}`,
      rows: stmt.entries,
      pageSize: 20,
      columns: [
        { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
        { key: 'voucherNo', label: 'Voucher / Bill No', render: (r) => `<strong>${esc(r.voucherNo)}</strong>` },
        { key: 'voucherType', label: 'Type', render: (r) => `<span class="ent-badge badge-neutral">${esc(r.voucherType)}</span>` },
        { key: 'firmName', label: 'Firm' },
        { key: 'narration', label: 'Particulars' },
        { key: 'debit', label: 'Debit (Dr)', align: 'right', render: (r) => r.debit > 0 ? formatINR(r.debit) : '—' },
        { key: 'credit', label: 'Credit (Cr)', align: 'right', render: (r) => r.credit > 0 ? formatINR(r.credit) : '—' },
        { key: 'balance', label: 'Balance', align: 'right', render: (r) => `<strong>${formatINR(r.balance)} ${r.balanceType}</strong>` }
      ]
    });

    refreshIcons(container);
  }

  async function loadAll() {
    renderFilterBar(document.getElementById('led-filter-bar'), {
      onApply: () => { onFilterApplied(); loadAll(); }
    });

    parties = await apiFetch(`/api/accounting/parties?${getQueryString()}`);
    const sel = document.getElementById('led-party-select');
    if (parties.length > 0 && !parties.some((p) => p.name === selectedPartyName)) {
      selectedPartyName = parties[0].name;
    }
    sel.innerHTML = parties.length === 0
      ? '<option value="">No parties available</option>'
      : parties.map((p) => `<option value="${esc(p.name)}" ${p.name === selectedPartyName ? 'selected' : ''}>${esc(p.name)} (${esc(p.partyType)})</option>`).join('');

    await loadStatement();
  }

  document.getElementById('led-party-select').addEventListener('change', (e) => {
    selectedPartyName = e.target.value;
    loadStatement();
  });

  document.getElementById('btn-print-ledger').addEventListener('click', () => window.print());
  document.getElementById('btn-export-ledger').addEventListener('click', () => {
    if (!selectedPartyName) return;
    window.location.href = `/api/accounting/ledger/export?${getQueryString({ partyName: selectedPartyName })}`;
  });

  document.getElementById('btn-add-party')?.addEventListener('click', () => {
    const companies = state.meta.companies || [];
    if (companies.length === 0) { showToast('Create a Company first.', 'warning'); return; }
    const selComp = state.filters.companyIds.length === 1 ? state.filters.companyIds[0] : companies[0].id;

    openModal({
      title: 'Add / Update Party Master',
      size: 'modal-lg',
      bodyHtml: `
        <form id="form-party-master" class="row g-3">
          <div class="col-md-6">
            <label class="filter-label">Company / Group *</label>
            <select name="companyId" class="filter-control w-100" required>
              ${companies.map((c) => `<option value="${esc(c.id)}" ${c.id === selComp ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6">
            <label class="filter-label">Party Type</label>
            <select name="partyType" class="filter-control w-100">
              <option value="Both">Both (Customer &amp; Supplier)</option>
              <option value="Customer">Customer (Buyer)</option>
              <option value="Supplier">Supplier (Vendor)</option>
            </select>
          </div>
          <div class="col-12">
            <label class="filter-label">Party GSTIN (Optional — click Check to auto-fill Name &amp; State)</label>
            <div class="d-flex gap-2">
              <input name="gstin" id="pm-gstin" class="filter-control flex-grow-1 text-uppercase" maxlength="15" placeholder="24AABCM..." />
              <button type="button" class="btn-enterprise" id="pm-check-gst">Check GSTIN</button>
            </div>
            <div id="pm-gst-msg" class="mt-1" style="font-size:12px;display:none;"></div>
          </div>
          <div class="col-md-6">
            <label class="filter-label">Party Name *</label>
            <input name="name" id="pm-name" class="filter-control w-100" required />
          </div>
          <div class="col-md-3">
            <label class="filter-label">State</label>
            <input name="state" id="pm-state" class="filter-control w-100" placeholder="Gujarat" />
          </div>
          <div class="col-md-3">
            <label class="filter-label">City</label>
            <input name="city" id="pm-city" class="filter-control w-100" placeholder="Surat" />
          </div>
          <div class="col-md-4">
            <label class="filter-label">Opening Balance (INR)</label>
            <input name="openingBalance" type="number" step="0.01" class="filter-control w-100" value="0" />
          </div>
          <div class="col-md-2">
            <label class="filter-label">Dr / Cr</label>
            <select name="openingType" class="filter-control w-100">
              <option value="Dr">Dr</option>
              <option value="Cr">Cr</option>
            </select>
          </div>
          <div class="col-md-3">
            <label class="filter-label">Credit Days</label>
            <input name="creditDays" type="number" class="filter-control w-100" value="45" />
          </div>
          <div class="col-md-3">
            <label class="filter-label">Interest % p.a.</label>
            <input name="interestRate" type="number" step="0.5" class="filter-control w-100" value="15" />
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
        <button type="submit" form="form-party-master" class="btn-enterprise btn-enterprise-primary">Save Party</button>
      `
    });

    document.getElementById('pm-check-gst').addEventListener('click', async () => {
      const g = document.getElementById('pm-gstin').value.trim();
      const msg = document.getElementById('pm-gst-msg');
      if (!g) return;
      msg.style.display = 'block';
      try {
        const info = await apiFetch(`/api/gst/lookup/${encodeURIComponent(g)}`);
        if (info.tradeName || info.legalName) document.getElementById('pm-name').value = info.tradeName || info.legalName;
        if (info.state) document.getElementById('pm-state').value = info.state;
        if (info.city) document.getElementById('pm-city').value = info.city;
        msg.className = 'mt-1 text-success';
        msg.textContent = info.message;
      } catch (err) {
        msg.className = 'mt-1 text-danger';
        msg.textContent = err.message;
      }
    });

    document.getElementById('form-party-master').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target));
      try {
        const saved = await apiFetch('/api/accounting/parties', { method: 'POST', body: JSON.stringify(payload) });
        selectedPartyName = saved.name;
        closeModal();
        showToast('Party saved');
        loadAll();
      } catch (err) {
        showToast(err.message, 'danger');
      }
    });
  });

  await loadAll();
}
