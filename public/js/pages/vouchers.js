import { apiFetch, getQueryString, state, canEditModule, showToast, expandSelectedCompanyIds, getScopedCompanies, getScopedFirms } from '../api.js';
import { formatINR, formatDate, statusBadge, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { renderDataTable } from '../components/dataTable.js';
import { openModal, closeModal } from '../components/modal.js';
import { attachPartyAutocomplete } from '../components/entryModals.js';

export async function renderVouchersPage(container, { onFilterApplied }) {
  const canEdit = canEditModule('vouchers');
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Vouchers &amp; Expenses</h1>
        <p class="page-subtitle">Record Receipts, Payments, Factory Expenses (with ITC), Credit/Debit Notes, and Journal entries.</p>
      </div>
      ${canEdit ? `
        <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-add-voucher">
          <i data-lucide="plus" class="icon-14"></i> New Voucher
        </button>
      ` : ''}
    </div>
    <div id="vou-filter-bar"></div>
    <div id="vou-kpis" class="kpi-grid"></div>
    <div id="vou-table"></div>
  `;

  async function loadData() {
    renderFilterBar(document.getElementById('vou-filter-bar'), {
      onApply: () => { onFilterApplied(); loadData(); }
    });

    const rows = await apiFetch(`/api/accounting/vouchers?${getQueryString()}`);
    const sumType = (t) => rows.filter((r) => r.voucherType === t).reduce((s, r) => s + Number(r.totalAmount || 0), 0);

    const receipts = sumType('Receipt');
    const payments = sumType('Payment');
    const expenses = sumType('Expense');

    document.getElementById('vou-kpis').innerHTML = [
      renderKpiCard({ label: 'Receipt Vouchers', value: formatINR(receipts, true), subtext: formatINR(receipts) }),
      renderKpiCard({ label: 'Payment Vouchers', value: formatINR(payments, true), subtext: formatINR(payments) }),
      renderKpiCard({ label: 'Expense Vouchers', value: formatINR(expenses, true), subtext: formatINR(expenses) }),
      renderKpiCard({ label: 'Total Vouchers', value: String(rows.length), subtext: 'Receipts, Payments, Expenses & Notes' })
    ].join('');

    renderDataTable(document.getElementById('vou-table'), {
      title: 'Voucher Register',
      rows,
      pageSize: 12,
      filters: [
        {
          id: 'vtype',
          label: 'Type',
          options: [
            { value: 'ALL', label: 'All Vouchers' },
            { value: 'Receipt', label: 'Receipt' },
            { value: 'Payment', label: 'Payment' },
            { value: 'Expense', label: 'Expense' },
            { value: 'CreditNote', label: 'Credit Note' },
            { value: 'DebitNote', label: 'Debit Note' },
            { value: 'Journal', label: 'Journal' }
          ],
          predicate: (r, v) => r.voucherType === v
        }
      ],
      columns: [
        { key: 'voucherNumber', label: 'Voucher No', render: (r) => `<strong>${esc(r.voucherNumber)}</strong>` },
        { key: 'voucherDate', label: 'Date', render: (r) => formatDate(r.voucherDate) },
        { key: 'voucherType', label: 'Type', render: (r) => `<span class="ent-badge ${r.voucherType === 'Receipt' ? 'badge-success' : r.voucherType === 'Expense' ? 'badge-warning' : 'badge-accent'}">${esc(r.voucherType)}</span>` },
        { key: 'firmName', label: 'Firm' },
        { key: 'partyName', label: 'Party / Head', render: (r) => esc(r.partyName || r.category || '—') },
        { key: 'paymentMode', label: 'Mode' },
        { key: 'amount', label: 'Base Amt', align: 'right', render: (r) => formatINR(r.amount) },
        { key: 'gstAmount', label: 'GST', align: 'right', render: (r) => formatINR(r.gstAmount || 0) },
        { key: 'totalAmount', label: 'Total', align: 'right', render: (r) => `<strong>${formatINR(r.totalAmount)}</strong>` },
        ...(canEdit ? [{
          key: 'id',
          label: 'Actions',
          sortable: false,
          render: (r) => `<button type="button" class="btn-enterprise btn-enterprise-sm text-danger vou-del-btn" data-id="${esc(r.id)}">Delete</button>`
        }] : [])
      ]
    });

    if (canEdit) {
      document.querySelectorAll('.vou-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!window.confirm('Delete this voucher?')) return;
          await apiFetch(`/api/accounting/vouchers/${btn.dataset.id}`, { method: 'DELETE' });
          showToast('Voucher deleted');
          loadData();
        });
      });
    }

    refreshIcons(container);
  }

  document.getElementById('btn-add-voucher')?.addEventListener('click', () => {
    const companies = getScopedCompanies();
    const firms = getScopedFirms();
    if (companies.length === 0) {
      showToast('Create a Company & Firm first.', 'warning');
      return;
    }
    const selComp = state.filters.companyIds.length === 1 ? state.filters.companyIds[0] : (companies.find((c) => c.companyType === 'Group')?.id || companies[0]?.id);
    const selFirm = state.filters.firmIds.length === 1 ? state.filters.firmIds[0] : '';
    const firmsFor = (cid) => {
      const exp = expandSelectedCompanyIds([cid]);
      return firms.filter((f) => exp.includes(f.company_id));
    };

    openModal({
      title: 'New Accounting Voucher',
      size: 'modal-lg',
      bodyHtml: `
        <form id="form-new-voucher" class="row g-3">
          <div class="col-md-6">
            <label class="filter-label">Company / Group *</label>
            <select name="companyId" id="nv-comp" class="filter-control w-100" required>
              ${companies.map((c) => `<option value="${esc(c.id)}" ${c.id === selComp ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6">
            <label class="filter-label">Firm (Unit)</label>
            <select name="firmId" id="nv-firm" class="filter-control w-100">
              <option value="">— Select Firm —</option>
              ${firmsFor(selComp).map((f) => `<option value="${esc(f.id)}" ${f.id === selFirm ? 'selected' : ''}>${esc(f.name)} (${esc(f.code)})</option>`).join('')}
            </select>
          </div>
          <div class="col-md-4">
            <label class="filter-label">Voucher Type *</label>
            <select name="voucherType" id="nv-type" class="filter-control w-100">
              <option value="Receipt">Receipt (Money In)</option>
              <option value="Payment">Payment (Money Out)</option>
              <option value="Expense">Expense (Power, Wages, Freight)</option>
              <option value="CreditNote">Credit Note (Sales Return / Disc)</option>
              <option value="DebitNote">Debit Note (Purchase Return / Claim)</option>
              <option value="Journal">Journal Entry</option>
            </select>
          </div>
          <div class="col-md-4">
            <label class="filter-label">Date *</label>
            <input name="voucherDate" type="date" class="filter-control w-100" value="${new Date().toISOString().slice(0, 10)}" required />
          </div>
          <div class="col-md-4">
            <label class="filter-label">Voucher No (Optional)</label>
            <input name="voucherNumber" class="filter-control w-100" placeholder="Auto-generated if blank" />
          </div>

          <div class="col-md-6">
            <label class="filter-label">Party Name (Type to suggest)</label>
            <input name="partyName" id="nv-party" class="filter-control w-100" placeholder="Type name or short code..." autocomplete="off" />
            <div id="nv-party-hint" class="mt-1 text-secondary" style="font-size:11px;display:none;"></div>
          </div>
          <div class="col-md-6">
            <label class="filter-label">Expense / Account Head</label>
            <select name="category" class="filter-control w-100">
              <option>General</option>
              <option>Power & Fuel</option>
              <option>Dyeing & Sizing Chemicals</option>
              <option>Factory Wages & Jobwork</option>
              <option>Logistics & Freight</option>
              <option>Interest Expense</option>
              <option>Admin & Overheads</option>
            </select>
          </div>

          <div class="col-md-4">
            <label class="filter-label">Base Amount (INR) *</label>
            <input name="amount" type="number" step="0.01" class="filter-control w-100" required />
          </div>
          <div class="col-md-4">
            <label class="filter-label">GST %</label>
            <select name="gstRate" class="filter-control w-100">
              <option value="0" selected>0% (No GST)</option>
              <option value="5">5%</option>
              <option value="12">12%</option>
              <option value="18">18%</option>
            </select>
          </div>
          <div class="col-md-4">
            <label class="filter-label">Payment Mode</label>
            <select name="paymentMode" class="filter-control w-100">
              <option>NEFT/RTGS</option>
              <option>UPI</option>
              <option>Cheque</option>
              <option>Cash</option>
              <option>Adjustment</option>
            </select>
          </div>

          <div class="col-md-4">
            <label class="filter-label">Reference / UTR / Chq No</label>
            <input name="referenceNo" class="filter-control w-100" placeholder="UTR123456" />
          </div>
          <div class="col-md-8">
            <label class="filter-label">Narration / Remarks</label>
            <input name="narration" class="filter-control w-100" placeholder="Description of payment or expense" />
          </div>
          <div class="col-12">
            <label class="d-inline-flex align-items-center gap-2" style="font-size:13px;cursor:pointer;">
              <input type="checkbox" name="itcEligible" />
              <span>Claim GST Input Tax Credit (ITC) on this Expense in GSTR-3B</span>
            </label>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
        <button type="submit" form="form-new-voucher" class="btn-enterprise btn-enterprise-primary">Save Voucher</button>
      `
    });

    attachPartyAutocomplete({ inputId: 'nv-party', hintId: 'nv-party-hint' });

    document.getElementById('nv-comp').addEventListener('change', (e) => {
      const list = firmsFor(e.target.value);
      document.getElementById('nv-firm').innerHTML = `<option value="">— Select Firm —</option>` +
        list.map((f) => `<option value="${esc(f.id)}">${esc(f.name)} (${esc(f.code)})</option>`).join('');
    });

    document.getElementById('form-new-voucher').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd);
      payload.itcEligible = e.target.querySelector('input[name="itcEligible"]').checked;
      try {
        await apiFetch('/api/accounting/vouchers', { method: 'POST', body: JSON.stringify(payload) });
        closeModal();
        showToast('Voucher saved');
        loadData();
      } catch (err) {
        showToast(err.message, 'danger');
      }
    });
  });

  await loadData();
}
