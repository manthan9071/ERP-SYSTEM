import { apiFetch, state, showToast } from '../api.js';
import { esc, refreshIcons } from '../formatters.js';
import { openModal } from '../components/modal.js';

export async function renderWorksheetMappingPage(container) {
  const sources = await apiFetch('/api/sheets');
  const templates = await apiFetch('/api/sheets/mappings/templates');
  let selectedSourceId = sources[0]?.id || '';
  let worksheets = [];
  let selectedWsId = '';

  async function loadWorksheets() {
    if (!selectedSourceId) { worksheets = []; selectedWsId = ''; return; }
    worksheets = await apiFetch(`/api/sheets/${selectedSourceId}/worksheets`);
    selectedWsId = worksheets[0]?.id || '';
  }

  await loadWorksheets();

  function render() {
    const src = sources.find((s) => s.id === selectedSourceId);
    const ws = worksheets.find((w) => w.id === selectedWsId);
    const cat = ws?.dataCategory || src?.dataCategory || 'Sales';
    const destFields = state.meta.destinationFields?.[cat] || state.meta.destinationFields?.Sales || [];
    const mappings = ws?.mappings || [];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Worksheet Mapping</h1>
          <p class="page-subtitle">Map source columns, override data types, ignore unused fields, and preview transformed records.</p>
        </div>
        ${ws ? `
          <div class="d-flex gap-2">
            <button type="button" class="btn-enterprise" id="btn-preview-transformed">
              <i data-lucide="eye" class="icon-14"></i> Preview Transformed
            </button>
            <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-save-mapping">
              <i data-lucide="save" class="icon-14"></i> Save Mapping
            </button>
          </div>
        ` : ''}
      </div>

      <div class="filter-bar mb-3">
        <div class="filter-group">
          <span class="filter-label">Google Data Source</span>
          <select id="map-src-select" class="filter-control" style="min-width:240px;">
            ${sources.length === 0 ? '<option value="">No Google Sheets connected</option>' : ''}
            ${sources.map((s) => `<option value="${esc(s.id)}" ${s.id === selectedSourceId ? 'selected' : ''}>${esc(s.spreadsheetName)} (${esc(s.company_code)})</option>`).join('')}
          </select>
        </div>
        ${ws ? `
          <div class="filter-group">
            <span class="filter-label">Worksheet</span>
            <select id="map-ws-select" class="filter-control">
              ${worksheets.map((w) => `<option value="${esc(w.id)}" ${w.id === selectedWsId ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}
            </select>
          </div>
          <div class="filter-group">
            <span class="filter-label">Data Category</span>
            <select id="map-cat-select" class="filter-control">
              ${['Purchase', 'Sales', 'Payments', 'Production', 'Payroll'].map((c) => `<option value="${c}" ${cat === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
          ${templates.length > 0 ? `
            <div class="filter-group">
              <span class="filter-label">Reuse Mapping Template</span>
              <select id="map-tpl-select" class="filter-control">
                <option value="">— Apply Saved Template —</option>
                ${templates.map((t) => `<option value="${esc(t.worksheetId)}">${esc(t.worksheetName)} (${esc(t.dataCategory)})</option>`).join('')}
              </select>
            </div>
          ` : ''}
        ` : ''}
      </div>

      ${!ws ? '<div class="ent-card text-secondary">Connect a Google Sheet first to configure column mappings.</div>' : `
        <div class="ent-card ent-card-flush">
          <div class="ent-card-header ent-card-header-bordered">
            <div>
              <h3 class="section-title">Column Mapping Table</h3>
              <div class="ent-card-subtitle">${mappings.length} source columns on "${esc(ws.name)}"</div>
            </div>
            <button type="button" class="btn-enterprise btn-enterprise-sm" id="btn-add-source-col">
              <i data-lucide="plus" class="icon-14"></i> Add Source Column
            </button>
          </div>
          <div class="ent-table-scroll">
            <table class="ent-table">
              <thead>
                <tr>
                  <th>Source Column</th>
                  <th>Database Field</th>
                  <th>Data Type</th>
                  <th>Ignore</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${mappings.map((m, idx) => `
                  <tr>
                    <td class="fw-medium">${esc(m.sourceColumn)}</td>
                    <td>
                      <select class="filter-control map-target-sel" data-idx="${idx}" style="height:30px;min-width:230px;" ${m.isIgnored ? 'disabled' : ''}>
                        <option value="">— Select Field —</option>
                        ${destFields.map((df) => `<option value="${esc(df.field)}" ${m.targetField === df.field ? 'selected' : ''}>${esc(df.label)} (${esc(df.field)})</option>`).join('')}
                      </select>
                    </td>
                    <td>
                      <select class="filter-control map-type-sel" data-idx="${idx}" style="height:30px;">
                        ${['string', 'number', 'currency', 'date', 'boolean'].map((dt) => `<option value="${dt}" ${m.dataType === dt ? 'selected' : ''}>${dt}</option>`).join('')}
                      </select>
                    </td>
                    <td>
                      <input type="checkbox" class="map-ignore-cb" data-idx="${idx}" ${m.isIgnored ? 'checked' : ''} />
                    </td>
                    <td>${!m.isIgnored && m.targetField ? '<span class="ent-badge badge-success">Mapped</span>' : '<span class="ent-badge badge-neutral">Ignored</span>'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}
    `;

    document.getElementById('map-src-select')?.addEventListener('change', async (e) => {
      selectedSourceId = e.target.value;
      await loadWorksheets();
      render();
    });

    if (ws) {
      document.getElementById('map-ws-select').addEventListener('change', (e) => { selectedWsId = e.target.value; render(); });
      document.getElementById('map-cat-select').addEventListener('change', (e) => { ws.dataCategory = e.target.value; render(); });

      const tplSel = document.getElementById('map-tpl-select');
      if (tplSel) {
        tplSel.addEventListener('change', (e) => {
          const tpl = templates.find((t) => t.worksheetId === e.target.value);
          if (!tpl) return;
          const byCol = Object.fromEntries(tpl.mappings.map((m) => [m.sourceColumn.toLowerCase(), m]));
          ws.mappings.forEach((m) => {
            const match = byCol[m.sourceColumn.toLowerCase()];
            if (match) {
              m.targetField = match.targetField;
              m.dataType = match.dataType;
              m.isIgnored = match.isIgnored;
            }
          });
          showToast(`Applied mapping template from ${tpl.worksheetName}`);
          render();
        });
      }

      container.querySelectorAll('.map-target-sel').forEach((sel) => {
        sel.addEventListener('change', () => {
          const m = ws.mappings[Number(sel.dataset.idx)];
          m.targetField = sel.value || null;
          m.isIgnored = !m.targetField;
          render();
        });
      });

      container.querySelectorAll('.map-type-sel').forEach((sel) => {
        sel.addEventListener('change', () => {
          ws.mappings[Number(sel.dataset.idx)].dataType = sel.value;
        });
      });

      container.querySelectorAll('.map-ignore-cb').forEach((cb) => {
        cb.addEventListener('change', () => {
          const m = ws.mappings[Number(cb.dataset.idx)];
          m.isIgnored = cb.checked;
          if (cb.checked) m.targetField = null;
          render();
        });
      });

      document.getElementById('btn-add-source-col').addEventListener('click', () => {
        const col = window.prompt('Enter source column header name:');
        if (!col) return;
        ws.mappings.push({ sourceColumn: col.trim(), targetField: null, dataType: 'string', isIgnored: true });
        render();
      });

      document.getElementById('btn-preview-transformed').addEventListener('click', async () => {
        try {
          const prev = await apiFetch(`/api/sheets/worksheets/${ws.id}/mappings/preview`, {
            method: 'POST',
            body: JSON.stringify({ mappings: ws.mappings, dataCategory: ws.dataCategory })
          });
          const fields = [...new Set(ws.mappings.filter((m) => !m.isIgnored && m.targetField).map((m) => m.targetField))];
          openModal({
            title: `Transformed Preview (${prev.validCount} valid / ${prev.invalidCount} invalid)`,
            size: 'modal-xl',
            bodyHtml: `
              <div class="ent-table-scroll border rounded" style="max-height:360px;">
                <table class="ent-table">
                  <thead><tr><th>Row</th>${fields.map((f) => `<th>${esc(f)}</th>`).join('')}<th>Validation</th></tr></thead>
                  <tbody>
                    ${prev.records.map((r) => `
                      <tr>
                        <td>#${r.rowNumber}</td>
                        ${fields.map((f) => `<td>${esc(r.transformed[f] ?? '—')}</td>`).join('')}
                        <td>${r.valid ? '<span class="ent-badge badge-success">Valid</span>' : `<span class="ent-badge badge-danger">${esc(r.errors.join(', '))}</span>`}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `
          });
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });

      document.getElementById('btn-save-mapping').addEventListener('click', async () => {
        await apiFetch(`/api/sheets/worksheets/${ws.id}/mappings`, {
          method: 'PUT',
          body: JSON.stringify({ mappings: ws.mappings, dataCategory: ws.dataCategory })
        });
        showToast('Column mappings saved');
      });
    }

    refreshIcons(container);
  }

  render();
}
