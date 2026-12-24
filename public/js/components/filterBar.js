import { state, expandSelectedCompanyIds } from '../api.js';
import { esc, refreshIcons } from '../formatters.js';

export function renderFilterBar(container, { onApply, extraHtml = '' } = {}) {
  if (!container) return;

  const companies = state.meta.companies || [];
  const expandedCompIds = expandSelectedCompanyIds(state.filters.companyIds);
  const availableFirms = expandedCompIds.length > 0
    ? state.meta.firms.filter((f) => expandedCompIds.includes(f.company_id))
    : state.meta.firms;

  const compLabel = state.filters.companyIds.length === 0
    ? `All Companies (${companies.length})`
    : state.filters.companyIds.length === 1
      ? (companies.find((c) => c.id === state.filters.companyIds[0])?.name || '1 Company')
      : `${state.filters.companyIds.length} Companies Selected`;

  const firmLabel = state.filters.firmIds.length === 0
    ? `All Firms (${availableFirms.length})`
    : `${state.filters.firmIds.length} Firms Selected`;

  container.innerHTML = `
    <div class="filter-bar">
      <div class="filter-group">
        <span class="filter-label">Companies</span>
        <div class="multi-select-wrap" id="ms-companies">
          <button type="button" class="multi-select-btn" id="ms-companies-btn">
            <span class="text-truncate">${esc(compLabel)}</span>
            <i data-lucide="chevron-down" class="icon-14 text-secondary"></i>
          </button>
          <div class="multi-select-menu" id="ms-companies-menu">
            <label class="multi-select-option border-bottom mb-1 pb-2">
              <input type="checkbox" id="ms-companies-all" ${state.filters.companyIds.length === 0 ? 'checked' : ''} />
              <strong>All Companies</strong>
            </label>
            ${companies.map((c) => `
              <label class="multi-select-option">
                <input type="checkbox" class="ms-comp-cb" value="${esc(c.id)}" ${state.filters.companyIds.includes(c.id) ? 'checked' : ''} />
                <span>${esc(c.name)}</span>
              </label>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="filter-group">
        <span class="filter-label">Firms / Units</span>
        <div class="multi-select-wrap" id="ms-firms">
          <button type="button" class="multi-select-btn" id="ms-firms-btn">
            <span class="text-truncate">${esc(firmLabel)}</span>
            <i data-lucide="chevron-down" class="icon-14 text-secondary"></i>
          </button>
          <div class="multi-select-menu" id="ms-firms-menu">
            <label class="multi-select-option border-bottom mb-1 pb-2">
              <input type="checkbox" id="ms-firms-all" ${state.filters.firmIds.length === 0 ? 'checked' : ''} />
              <strong>All Firms</strong>
            </label>
            ${availableFirms.map((f) => `
              <label class="multi-select-option">
                <input type="checkbox" class="ms-firm-cb" value="${esc(f.id)}" ${state.filters.firmIds.includes(f.id) ? 'checked' : ''} />
                <span>${esc(f.name)}</span>
              </label>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="filter-group">
        <span class="filter-label">Financial Year</span>
        <select id="fb-fy" class="filter-control">
          ${state.meta.financialYears.map((fy) => `
            <option value="${esc(fy)}" ${state.filters.fy === fy ? 'selected' : ''}>FY ${esc(fy)}</option>
          `).join('')}
        </select>
      </div>

      <div class="filter-group">
        <span class="filter-label">From Date</span>
        <input id="fb-start" type="date" class="filter-control" value="${esc(state.filters.startDate)}" />
      </div>

      <div class="filter-group">
        <span class="filter-label">To Date</span>
        <input id="fb-end" type="date" class="filter-control" value="${esc(state.filters.endDate)}" />
      </div>

      ${extraHtml}

      <div class="ms-auto d-flex align-items-end gap-2" style="padding-top:16px;">
        <button type="button" class="btn-enterprise" id="fb-reset" title="Reset filters">
          <i data-lucide="rotate-ccw" class="icon-14"></i>
          <span>Reset</span>
        </button>
        <button type="button" class="btn-enterprise btn-enterprise-primary" id="fb-refresh">
          <i data-lucide="refresh-cw" class="icon-14"></i>
          <span>Refresh</span>
        </button>
      </div>
    </div>
  `;

  // Wire multi-select toggles
  const setupMenu = (btnId, menuId) => {
    const btn = container.querySelector(btnId);
    const menu = container.querySelector(menuId);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      container.querySelectorAll('.multi-select-menu').forEach((m) => {
        if (m !== menu) m.classList.remove('open');
      });
      menu.classList.toggle('open');
    });
  };
  setupMenu('#ms-companies-btn', '#ms-companies-menu');
  setupMenu('#ms-firms-btn', '#ms-firms-menu');

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.multi-select-wrap')) {
      container.querySelectorAll('.multi-select-menu').forEach((m) => m.classList.remove('open'));
    }
  });

  // Company checkboxes
  const compAll = container.querySelector('#ms-companies-all');
  const compCbs = container.querySelectorAll('.ms-comp-cb');
  compAll.addEventListener('change', () => {
    if (compAll.checked) {
      state.filters.companyIds = [];
      state.filters.firmIds = [];
      onApply();
    }
  });
  compCbs.forEach((cb) => {
    cb.addEventListener('change', () => {
      const selected = [...compCbs].filter((x) => x.checked).map((x) => x.value);
      state.filters.companyIds = selected;
      state.filters.firmIds = [];
      onApply();
    });
  });

  // Firm checkboxes
  const firmAll = container.querySelector('#ms-firms-all');
  const firmCbs = container.querySelectorAll('.ms-firm-cb');
  firmAll.addEventListener('change', () => {
    if (firmAll.checked) {
      state.filters.firmIds = [];
      onApply();
    }
  });
  firmCbs.forEach((cb) => {
    cb.addEventListener('change', () => {
      const selected = [...firmCbs].filter((x) => x.checked).map((x) => x.value);
      state.filters.firmIds = selected;
      onApply();
    });
  });

  container.querySelector('#fb-fy').addEventListener('change', (e) => {
    state.filters.fy = e.target.value;
    state.filters.startDate = '';
    state.filters.endDate = '';
    onApply();
  });

  container.querySelector('#fb-start').addEventListener('change', (e) => {
    state.filters.startDate = e.target.value;
    onApply();
  });

  container.querySelector('#fb-end').addEventListener('change', (e) => {
    state.filters.endDate = e.target.value;
    onApply();
  });

  container.querySelector('#fb-reset').addEventListener('click', () => {
    state.filters = { companyIds: [], firmIds: [], fy: '2026-27', startDate: '', endDate: '' };
    onApply();
  });

  container.querySelector('#fb-refresh').addEventListener('click', onApply);

  refreshIcons(container);
}
