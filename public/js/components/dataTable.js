import { esc, refreshIcons } from '../formatters.js';

export function renderDataTable(container, {
  title = '',
  subtitle = '',
  columns = [],
  rows = [],
  pageSize = 10,
  searchable = true,
  searchPlaceholder = 'Search records...',
  filters = [], // [{ id, label, options: [{value, label}], value }]
  onExport = null,
  emptyText = 'No records match the selected filters.'
}) {
  if (!container) return;

  let currentPage = 1;
  let searchQuery = '';
  let sortKey = null;
  let sortDir = 'desc';
  const filterValues = Object.fromEntries(filters.map((f) => [f.id, f.value || 'ALL']));

  function getProcessedRows() {
    let list = rows.slice();

    // Custom dropdown filters
    for (const f of filters) {
      const val = filterValues[f.id];
      if (val && val !== 'ALL' && typeof f.predicate === 'function') {
        list = list.filter((r) => f.predicate(r, val));
      }
    }

    // Search
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter((r) =>
        columns.some((col) => String(r[col.key] ?? '').toLowerCase().includes(q))
      );
    }

    // Sort
    if (sortKey) {
      const factor = sortDir === 'asc' ? 1 : -1;
      list.sort((a, b) => {
        const va = a[sortKey];
        const vb = b[sortKey];
        if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * factor;
        return String(va ?? '').localeCompare(String(vb ?? '')) * factor;
      });
    }

    return list;
  }

  function render() {
    const filtered = getProcessedRows();
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;
    const startIdx = (currentPage - 1) * pageSize;
    const paged = filtered.slice(startIdx, startIdx + pageSize);

    container.innerHTML = `
      <div class="ent-card ent-card-flush">
        <div class="table-toolbar">
          <div>
            ${title ? `<h3 class="section-title">${esc(title)}</h3>` : ''}
            ${subtitle ? `<div class="ent-card-subtitle">${esc(subtitle)}</div>` : ''}
          </div>
          <div class="d-flex flex-wrap align-items-center gap-2">
            ${filters.map((f) => `
              <select class="filter-control dt-filter" data-filter-id="${esc(f.id)}" style="height:32px;font-size:12.5px;">
                ${f.options.map((o) => `
                  <option value="${esc(o.value)}" ${filterValues[f.id] === o.value ? 'selected' : ''}>${esc(o.label)}</option>
                `).join('')}
              </select>
            `).join('')}
            ${searchable ? `
              <div class="table-search-wrap">
                <i data-lucide="search"></i>
                <input type="text" class="table-search-input" value="${esc(searchQuery)}" placeholder="${esc(searchPlaceholder)}" />
              </div>
            ` : ''}
            ${onExport ? `
              <button type="button" class="btn-enterprise btn-enterprise-sm dt-export-btn">
                <i data-lucide="download" class="icon-14"></i>
                <span>Export Excel</span>
              </button>
            ` : ''}
          </div>
        </div>

        <div class="ent-table-scroll">
          <table class="ent-table">
            <thead>
              <tr>
                ${columns.map((col) => {
                  const isSorted = sortKey === col.key;
                  const arrow = isSorted ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '';
                  const cls = [
                    col.sortable !== false ? 'sortable' : '',
                    col.align === 'right' ? 'text-num' : ''
                  ].filter(Boolean).join(' ');
                  return `<th class="${cls}" data-sort-key="${esc(col.key)}">${esc(col.label)}${arrow}</th>`;
                }).join('')}
              </tr>
            </thead>
            <tbody>
              ${paged.length === 0 ? `
                <tr>
                  <td colspan="${columns.length}" class="text-center py-4 text-secondary">${esc(emptyText)}</td>
                </tr>
              ` : paged.map((row) => `
                <tr>
                  ${columns.map((col) => {
                    const cellHtml = col.render ? col.render(row) : esc(row[col.key] ?? '—');
                    return `<td class="${col.align === 'right' ? 'text-num' : ''}">${cellHtml}</td>`;
                  }).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div class="table-footer">
          <span>Showing ${filtered.length === 0 ? 0 : startIdx + 1}–${Math.min(startIdx + pageSize, filtered.length)} of ${filtered.length} records</span>
          <div class="d-flex align-items-center gap-1">
            <button type="button" class="btn-enterprise btn-enterprise-sm dt-prev" ${currentPage <= 1 ? 'disabled style="opacity:0.45;cursor:not-allowed;"' : ''}>Prev</button>
            <span class="px-2">Page ${currentPage} of ${totalPages}</span>
            <button type="button" class="btn-enterprise btn-enterprise-sm dt-next" ${currentPage >= totalPages ? 'disabled style="opacity:0.45;cursor:not-allowed;"' : ''}>Next</button>
          </div>
        </div>
      </div>
    `;

    // Bind events
    const searchInput = container.querySelector('.table-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        currentPage = 1;
        const pos = searchInput.selectionStart;
        render();
        const nextInput = container.querySelector('.table-search-input');
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(pos, pos);
        }
      });
    }

    container.querySelectorAll('.dt-filter').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        filterValues[sel.dataset.filterId] = e.target.value;
        currentPage = 1;
        render();
      });
    });

    container.querySelectorAll('th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.dataset.sortKey;
        if (sortKey === key) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        else { sortKey = key; sortDir = 'desc'; }
        render();
      });
    });

    const prevBtn = container.querySelector('.dt-prev');
    const nextBtn = container.querySelector('.dt-next');
    if (prevBtn) prevBtn.addEventListener('click', () => { if (currentPage > 1) { currentPage--; render(); } });
    if (nextBtn) nextBtn.addEventListener('click', () => { if (currentPage < totalPages) { currentPage++; render(); } });

    const expBtn = container.querySelector('.dt-export-btn');
    if (expBtn && onExport) {
      expBtn.addEventListener('click', () => onExport({ search: searchQuery, filterValues, rows: filtered }));
    }

    refreshIcons(container);
  }

  render();
}
