import { apiFetch, getQueryString, state, canEditModule, showToast } from '../api.js';
import { formatINR, formatDate, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { renderDataTable } from '../components/dataTable.js';
import { openPartyMasterModal } from './partyMaster.js';

export async function renderLedgerPage(container, { onNavigate, onFilterApplied }) {
  let parties = [];
  let selectedPartyName = state.selectedLedgerParty || '';
  state.selectedLedgerParty = '';
  const canEdit = canEditModule('ledger');

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Ledger Statements</h1>
        <p class="page-subtitle">Chronological party-wise Debit / Credit ledger statement, running balance, and Excel / Print exports.</p>
      </div>
      <div class="d-flex flex-wrap gap-2 no-print">
        <button type="button" class="btn-enterprise" id="btn-goto-party-master">
          <i data-lucide="user-check" class="icon-14"></i> Open Party Master
        </button>
        <button type="button" class="btn-enterprise" id="btn-print-ledger">
          <i data-lucide="printer" class="icon-14"></i> Print Statement
        </button>
        <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-export-ledger">
          <i data-lucide="download" class="icon-14"></i> Export Excel
        </button>
      </div>
    </div>

    <div id="led-filter-bar"></div>

    <div class="filter-bar mb-3 no-print">
      <div class="filter-group flex-grow-1">
        <span class="filter-label">Select Party Account</span>
        <div class="d-flex flex-wrap align-items-center gap-2">
          <select id="led-party-select" class="filter-control" style="min-width:280px;max-width:420px;"></select>
          ${canEdit ? `<button type="button" class="btn-enterprise" id="btn-edit-selected-party">Edit Party Details</button>` : ''}
        </div>
      </div>
      <div id="led-party-info" class="ms-auto text-secondary" style="font-size:12.5px;"></div>
    </div>

    <div id="led-kpis" class="kpi-grid"></div>
    <div id="led-statement-table"></div>
  `;

  async function loadStatement() {
    const infoEl = document.getElementById('led-party-info');
    if (!selectedPartyName) {
      infoEl.innerHTML = '';
      document.getElementById('led-kpis').innerHTML = '';
      document.getElementById('led-statement-table').innerHTML = '<div class="ent-card text-secondary">No parties recorded yet. Add an account in <strong>Master → Party Master</strong> or create a Purchase/Sales entry.</div>';
      return;
    }

    const stmt = await apiFetch(`/api/accounting/ledger?${getQueryString({ partyName: selectedPartyName })}`);
    const p = stmt.party || {};
    infoEl.innerHTML = `
      <strong>${esc(p.name || selectedPartyName)}</strong>
      ${p.shortCode ? ` <span class="ent-badge badge-neutral ms-1">${esc(p.shortCode)}</span>` : ''}
      · Head: <strong>${esc(p.head || p.partyType || 'Party')}</strong>
      · GSTIN: <code>${esc(p.gstin || 'Unregistered')}</code>
      ${p.dueDays ? ` · Due: ${esc(p.dueDays)}d` : ''}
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
      : parties.map((p) => `<option value="${esc(p.name)}" ${p.name === selectedPartyName ? 'selected' : ''}>${esc(p.name)}${p.shortCode ? ` [${esc(p.shortCode)}]` : ''} (${esc(p.head || p.partyType)})</option>`).join('');

    await loadStatement();
  }

  document.getElementById('led-party-select').addEventListener('change', (e) => {
    selectedPartyName = e.target.value;
    loadStatement();
  });

  document.getElementById('btn-goto-party-master').addEventListener('click', () => onNavigate('party-master'));
  document.getElementById('btn-edit-selected-party')?.addEventListener('click', () => {
    const party = parties.find((p) => p.name === selectedPartyName);
    if (!party) { showToast('Select a party first.', 'warning'); return; }
    openPartyMasterModal({
      existingParty: party,
      onSaved: (saved) => { selectedPartyName = saved.name; loadAll(); }
    });
  });

  document.getElementById('btn-print-ledger').addEventListener('click', () => window.print());
  document.getElementById('btn-export-ledger').addEventListener('click', () => {
    if (!selectedPartyName) return;
    window.location.href = `/api/accounting/ledger/export?${getQueryString({ partyName: selectedPartyName })}`;
  });

  await loadAll();
}
