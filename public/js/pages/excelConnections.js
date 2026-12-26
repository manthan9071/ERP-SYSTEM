import { apiFetch, state, refreshMeta, showToast, getScopedCompanies, getScopedFirms } from '../api.js';
import { formatDateTime, formatNumber, statusBadge, esc, refreshIcons } from '../formatters.js';
import { openModal } from '../components/modal.js';

const CATEGORIES = [
  { value: 'Sales', label: 'Sales Register' },
  { value: 'Purchase', label: 'Purchase Register' },
  { value: 'Transactions', label: 'Combined Sales & Purchase Ledger' },
  { value: 'Production', label: 'Production Logs' },
  { value: 'Outstanding', label: 'Outstanding / Aging' },
  { value: 'Payroll', label: 'Employee & Payroll' }
];

export async function renderExcelConnectionsPage(container, { onNavigate, onMetaUpdated }) {
  async function load() {
    const allConnections = await apiFetch('/api/excel');
    const scopedCompIds = new Set(getScopedCompanies().map((c) => c.id));
    const scopedFirmIds = new Set(getScopedFirms().map((f) => f.id));
    const isIsolated = state.filters.companyIds.length > 0 || state.filters.firmIds.length > 0;
    const connections = isIsolated
      ? allConnections.filter((c) => scopedCompIds.has(c.company_id) && (!c.firm_id || state.filters.firmIds.length === 0 || scopedFirmIds.has(c.firm_id)))
      : allConnections;
    const isDemo = state.meta.dataMode === 'demo';

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Live Excel Connections</h1>
          <p class="page-subtitle">Link local .xlsx / .csv workbooks with auto-sync on save, or upload Excel files directly.</p>
        </div>
        <div class="d-flex flex-wrap gap-2">
          ${isDemo ? `
            <button type="button" class="btn-enterprise" id="btn-switch-live-empty">
              <i data-lucide="eraser" class="icon-14"></i>
              <span>Clear Sample Data (Live Mode)</span>
            </button>
          ` : ''}
          <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-connect-excel">
            <i data-lucide="file-plus-2" class="icon-14"></i>
            <span>Connect Live Excel</span>
          </button>
        </div>
      </div>

      <div class="kpi-grid mb-3">
        <div class="kpi-card">
          <span class="kpi-label">Workspace Data Mode</span>
          <div class="kpi-value" style="font-size:20px;">
            <span class="ent-badge ${isDemo ? 'badge-warning' : 'badge-success'}" style="font-size:13px;padding:4px 10px;">
              <span class="status-dot ${isDemo ? 'dot-orange' : 'dot-green'}"></span>
              ${isDemo ? 'Sample + Live Hybrid' : '100% Live Data'}
            </span>
          </div>
          <div class="kpi-footer">${isDemo ? 'Clear sample data anytime to show only your Excel data' : 'Showing imported live records only'}</div>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Connected Excel Workbooks</span>
          <div class="kpi-value">${connections.length}</div>
          <div class="kpi-footer">${connections.filter((c) => c.auto_watch).length} with live auto-watch enabled</div>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Total Live Rows Synced</span>
          <div class="kpi-value">${formatNumber(connections.reduce((s, c) => s + (c.total_records || 0), 0))}</div>
          <div class="kpi-footer">Parsed from mapped worksheets</div>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Watcher Status</span>
          <div class="kpi-value" style="font-size:20px;color:var(--success);">
            ${connections.some((c) => c.auto_watch) ? 'Monitoring (4s)' : 'Idle'}
          </div>
          <div class="kpi-footer">Auto-imports when you save Excel (Ctrl+S)</div>
        </div>
      </div>

      <div class="ent-card ent-card-flush">
        <div class="ent-card-header ent-card-header-bordered">
          <div>
            <h3 class="section-title">Connected Excel Files</h3>
            <div class="ent-card-subtitle">Local watched workbooks and uploaded spreadsheets</div>
          </div>
          <div class="d-flex gap-2">
            <button type="button" class="btn-enterprise btn-enterprise-sm" id="btn-excel-to-dash">
              <i data-lucide="layout-dashboard" class="icon-14"></i> View Dashboard
            </button>
            <button type="button" class="btn-enterprise btn-enterprise-sm" id="btn-excel-history">
              <i data-lucide="history" class="icon-14"></i> Sync History
            </button>
          </div>
        </div>

        <div class="ent-table-scroll">
          <table class="ent-table">
            <thead>
              <tr>
                <th>Workbook &amp; File Path</th>
                <th>Company</th>
                <th>Category</th>
                <th>Worksheet</th>
                <th class="text-num">Rows</th>
                <th>Auto-Watch</th>
                <th>Last Sync</th>
                <th>Status</th>
                <th class="text-num">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${connections.length === 0 ? `
                <tr>
                  <td colspan="9" class="text-center py-5">
                    <div class="fw-medium mb-1" style="color:#111827;">No Live Excel Files Connected Yet</div>
                    <div class="text-secondary mb-3" style="font-size:13px;">Click <strong>Connect Live Excel</strong> to browse a local <code>.xlsx</code> file (with auto-sync when saved) or upload a workbook.</div>
                  </td>
                </tr>
              ` : connections.map((c) => `
                <tr>
                  <td>
                    <div class="fw-medium">${esc(c.file_name)}</div>
                    <div class="text-truncate" style="max-width:290px;font-size:11.5px;color:#6B7280;" title="${esc(c.file_path)}">${esc(c.file_path)}</div>
                  </td>
                  <td>${esc(c.company_name)}</td>
                  <td><span class="ent-badge badge-accent">${esc(c.data_category)}</span></td>
                  <td>${esc(c.selected_worksheet)}</td>
                  <td class="text-num">${formatNumber(c.total_records)}</td>
                  <td>
                    <button type="button" class="btn-enterprise btn-enterprise-sm btn-toggle-watch" data-id="${esc(c.id)}">
                      <span class="status-dot ${c.auto_watch ? 'dot-green' : 'dot-gray'}"></span>
                      <span>${c.auto_watch ? 'Watching' : 'Paused'}</span>
                    </button>
                  </td>
                  <td>${formatDateTime(c.last_sync_at)}</td>
                  <td>${statusBadge(c.status)}</td>
                  <td class="text-num">
                    <div class="d-inline-flex gap-1">
                      <button type="button" class="btn-enterprise btn-enterprise-sm btn-sync-excel" data-id="${esc(c.id)}" title="Sync Now">
                        <i data-lucide="refresh-cw" class="icon-14"></i> Sync
                      </button>
                      <button type="button" class="btn-enterprise btn-enterprise-sm btn-del-excel" data-id="${esc(c.id)}" title="Disconnect & Remove Imported Rows">
                        <i data-lucide="trash-2" class="icon-14"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const clearBtn = document.getElementById('btn-switch-live-empty');
    if (clearBtn) {
      clearBtn.addEventListener('click', async () => {
        if (!window.confirm('Remove sample demo records so the dashboard displays only your live imported Excel/Sheets data?')) return;
        await apiFetch('/api/system/clear', { method: 'POST' });
        await refreshMeta();
        onMetaUpdated();
        showToast('Switched to Live Empty Mode. Connect your Excel file now!');
        load();
      });
    }

    document.getElementById('btn-connect-excel').addEventListener('click', () => openExcelWizard());
    document.getElementById('btn-excel-to-dash').addEventListener('click', () => onNavigate('dashboard'));
    document.getElementById('btn-excel-history').addEventListener('click', () => onNavigate('sync-history'));

    container.querySelectorAll('.btn-sync-excel').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const res = await apiFetch(`/api/excel/${btn.dataset.id}/sync`, { method: 'POST' });
        await refreshMeta();
        onMetaUpdated();
        if (res.error) showToast(res.error, 'danger');
        else showToast(`Synced ${res.imported} new, ${res.updated} updated rows`);
        load();
      });
    });

    container.querySelectorAll('.btn-toggle-watch').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await apiFetch(`/api/excel/${btn.dataset.id}/toggle`, { method: 'PATCH' });
        showToast('File watcher status updated');
        load();
      });
    });

    container.querySelectorAll('.btn-del-excel').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('Disconnect this Excel file and remove its imported rows from the dashboard?')) return;
        await apiFetch(`/api/excel/${btn.dataset.id}?removeData=true`, { method: 'DELETE' });
        await refreshMeta();
        onMetaUpdated();
        showToast('Excel connection removed');
        load();
      });
    });

    refreshIcons(container);
  }

  function openExcelWizard() {
    const companies = getScopedCompanies();
    const firms = getScopedFirms();
    const isDemo = state.meta.dataMode === 'demo';

    let step = 1; // 1: Choose Source & Company, 2: Worksheet & Column Mapping, 3: Preview & Import
    const wiz = {
      sourceType: 'local', // 'local' | 'upload'
      company_id: companies[0]?.id || '',
      firm_id: '',
      data_category: 'Sales',
      file_path: '',
      file_name: '',
      worksheets: [],
      selected_worksheet: '',
      columns: [],
      rowCount: 0,
      sampleRows: [],
      destinationFields: [],
      column_mapping: {},
      auto_watch: true,
      clear_demo_data: isDemo
    };

    const modal = openModal({
      title: 'Connect Live Excel (.xlsx / .xlsm / .csv)',
      size: 'modal-xl',
      bodyHtml: '<div id="ex-wiz-body"></div>',
      footerHtml: '<div id="ex-wiz-footer" class="w-100 d-flex justify-content-between align-items-center"></div>'
    });

    async function openFileBrowser() {
      let currentPath = '';
      const browserWrap = document.getElementById('ex-file-browser');
      if (!browserWrap) return;
      browserWrap.style.display = 'block';

      async function loadDir(target = '') {
        browserWrap.innerHTML = '<div class="p-3 text-secondary" style="font-size:12.5px;">Reading folder...</div>';
        const qs = target ? `?path=${encodeURIComponent(target)}` : '';
        const data = await apiFetch(`/api/excel/browse${qs}`);
        currentPath = data.currentPath;

        browserWrap.innerHTML = `
          <div class="d-flex align-items-center justify-content-between px-3 py-2 border-bottom bg-light">
            <div class="text-truncate" style="font-size:12px;color:#111827;" title="${esc(currentPath)}">
              <strong>Folder:</strong> ${esc(currentPath)}
            </div>
            ${data.parentPath ? `<button type="button" class="btn-enterprise btn-enterprise-sm" id="fb-up-btn">Up One Level</button>` : ''}
          </div>
          <div style="max-height:210px;overflow-y:auto;">
            ${data.items.length === 0 ? '<div class="p-3 text-secondary" style="font-size:12.5px;">No subfolders or Excel (.xlsx/.xlsm/.csv) files in this folder.</div>' : ''}
            ${data.items.map((item) => `
              <div class="d-flex align-items-center justify-content-between px-3 py-2 border-bottom fb-entry"
                data-type="${item.type}" data-path="${esc(item.path)}" data-name="${esc(item.name)}"
                style="cursor:pointer;font-size:13px;">
                <div class="d-flex align-items-center gap-2 text-truncate">
                  <i data-lucide="${item.type === 'dir' ? 'folder' : 'file-spreadsheet'}" class="icon-14" style="color:${item.type === 'dir' ? '#D97706' : '#16A34A'};"></i>
                  <span class="${item.type === 'file' ? 'fw-medium' : ''}">${esc(item.name)}</span>
                </div>
                ${item.type === 'file' ? `<span class="ent-badge badge-neutral">${Math.max(1, Math.round(item.size / 1024))} KB</span>` : '<span class="text-secondary" style="font-size:11.5px;">Open</span>'}
              </div>
            `).join('')}
          </div>
        `;

        const upBtn = document.getElementById('fb-up-btn');
        if (upBtn) upBtn.addEventListener('click', () => loadDir(data.parentPath));

        browserWrap.querySelectorAll('.fb-entry').forEach((row) => {
          row.addEventListener('click', () => {
            if (row.dataset.type === 'dir') {
              loadDir(row.dataset.path);
            } else {
              wiz.file_path = row.dataset.path;
              wiz.file_name = row.dataset.name;
              const pathInput = document.getElementById('ex-local-path');
              if (pathInput) pathInput.value = wiz.file_path;
              browserWrap.style.display = 'none';
              showToast(`Selected ${wiz.file_name}`);
            }
          });
        });

        refreshIcons(browserWrap);
      }

      await loadDir(currentPath);
    }

    async function inspectSelected(worksheetName = null) {
      const res = await apiFetch('/api/excel/inspect', {
        method: 'POST',
        body: JSON.stringify({
          filePath: wiz.file_path,
          worksheetName,
          category: wiz.data_category
        })
      });
      wiz.file_name = res.fileName;
      wiz.worksheets = res.worksheets;
      wiz.selected_worksheet = res.selectedWorksheet;
      wiz.columns = res.columns;
      wiz.rowCount = res.rowCount;
      wiz.sampleRows = res.sampleRows;
      wiz.destinationFields = res.destinationFields;
      wiz.column_mapping = res.suggestedMapping;
    }

    function renderStep() {
      const body = document.getElementById('ex-wiz-body');
      const footer = document.getElementById('ex-wiz-footer');
      const compFirms = firms.filter((f) => f.company_id === wiz.company_id);

      const rail = `
        <div class="stepper-rail">
          <span class="step-chip ${step === 1 ? 'active' : step > 1 ? 'completed' : ''}">1. Select Excel File &amp; Company</span>
          <span class="step-chip ${step === 2 ? 'active' : step > 2 ? 'completed' : ''}">2. Worksheet &amp; Column Mapping</span>
          <span class="step-chip ${step === 3 ? 'active' : ''}">3. Preview &amp; Live Import</span>
        </div>
      `;

      let html = '';
      if (step === 1) {
        html = `
          <div class="row g-3 mb-3">
            <div class="col-md-4">
              <label class="filter-label">Company *</label>
              <select id="ex-company" class="filter-control w-100">
                ${companies.map((c) => `<option value="${esc(c.id)}" ${wiz.company_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-4">
              <label class="filter-label">Firm / Unit (Optional)</label>
              <select id="ex-firm" class="filter-control w-100">
                <option value="">Default Unit</option>
                ${compFirms.map((f) => `<option value="${esc(f.id)}" ${wiz.firm_id === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-4">
              <label class="filter-label">Data Category *</label>
              <select id="ex-category" class="filter-control w-100">
                ${CATEGORIES.map((c) => `<option value="${c.value}" ${wiz.data_category === c.value ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="ent-tabs mb-3">
            <button type="button" class="ent-tab-btn ${wiz.sourceType === 'local' ? 'active' : ''}" id="tab-src-local">Link Local Excel Path (Auto-Watch)</button>
            <button type="button" class="ent-tab-btn ${wiz.sourceType === 'upload' ? 'active' : ''}" id="tab-src-upload">Upload .xlsx / .csv File</button>
          </div>

          ${wiz.sourceType === 'local' ? `
            <div class="p-3 border rounded bg-light">
              <label class="filter-label mb-1">Local Excel File Path (.xlsx, .xlsm, .csv)</label>
              <div class="d-flex gap-2">
                <input id="ex-local-path" class="filter-control flex-grow-1" value="${esc(wiz.file_path)}" placeholder="e.g. G:\\COMPANY 01-11-2026 TO 31-10-2027\\Sales_Register.xlsx" />
                <button type="button" class="btn-enterprise" id="ex-browse-btn">
                  <i data-lucide="folder-open" class="icon-14"></i> Browse Folders
                </button>
              </div>
              <div class="mt-2" style="font-size:12px;color:#6B7280;">
                Whenever you save changes to this Excel file on your PC, the dashboard will automatically re-sync and update charts within 4 seconds.
              </div>
              <div id="ex-file-browser" class="mt-3 border rounded bg-white" style="display:none;"></div>
            </div>
          ` : `
            <div class="p-4 border rounded bg-light text-center">
              <i data-lucide="upload-cloud" class="icon-16 mb-2" style="color:var(--accent);width:28px;height:28px;"></i>
              <div class="fw-medium mb-1">Choose an Excel (.xlsx / .xlsm) or CSV file from your computer</div>
              <div class="text-secondary mb-3" style="font-size:12px;">Columns and worksheets will be detected automatically.</div>
              <input type="file" id="ex-file-input" accept=".xlsx,.xlsm,.csv" class="form-control form-control-sm mx-auto" style="max-width:360px;" />
              ${wiz.file_name ? `<div class="mt-2 ent-badge badge-success">Uploaded: ${esc(wiz.file_name)}</div>` : ''}
            </div>
          `}
        `;
      } else if (step === 2) {
        html = `
          <div class="row g-3 mb-3 align-items-end">
            <div class="col-md-5">
              <label class="filter-label">Select Worksheet Tab (${wiz.worksheets.length} found)</label>
              <select id="ex-ws-select" class="filter-control w-100">
                ${wiz.worksheets.map((ws) => `<option value="${esc(ws)}" ${wiz.selected_worksheet === ws ? 'selected' : ''}>${esc(ws)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-7 text-end">
              <span class="ent-badge badge-accent">${wiz.rowCount} data rows detected · ${wiz.columns.length} columns</span>
            </div>
          </div>

          <div class="ent-table-scroll border rounded" style="max-height:330px;overflow-y:auto;">
            <table class="ent-table">
              <thead>
                <tr>
                  <th>Excel Column Header</th>
                  <th>Sample Cell Value</th>
                  <th>Map to Dashboard Field</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${wiz.columns.map((col) => {
                  const sample = wiz.sampleRows[0]?.[col] ?? '—';
                  const mapped = wiz.column_mapping[col] || '';
                  return `
                    <tr>
                      <td class="fw-medium">${esc(col)}</td>
                      <td class="text-secondary text-truncate" style="max-width:180px;">${esc(sample)}</td>
                      <td>
                        <select class="filter-control ex-map-sel" data-col="${esc(col)}" style="height:30px;min-width:230px;">
                          <option value="">— Skip Column —</option>
                          ${wiz.destinationFields.map((df) => `
                            <option value="${esc(df.field)}" ${mapped === df.field ? 'selected' : ''}>${esc(df.label)} (${esc(df.field)})</option>
                          `).join('')}
                        </select>
                      </td>
                      <td>${mapped ? '<span class="ent-badge badge-success">Mapped</span>' : '<span class="ent-badge badge-neutral">Skipped</span>'}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `;
      } else if (step === 3) {
        html = `
          <div class="mb-3">
            <div class="fw-semibold mb-2" style="font-size:14px;">Previewing First ${wiz.sampleRows.length} of ${wiz.rowCount} Rows from "${esc(wiz.selected_worksheet)}"</div>
            <div class="ent-table-scroll border rounded" style="max-height:240px;">
              <table class="ent-table">
                <thead><tr>${wiz.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
                <tbody>
                  ${wiz.sampleRows.map((r) => `<tr>${wiz.columns.map((c) => `<td>${esc(r[c] ?? '')}</td>`).join('')}</tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="row g-3">
            <div class="col-md-6">
              <label class="d-flex align-items-center gap-2 p-2 border rounded" style="cursor:pointer;">
                <input type="checkbox" id="ex-autowatch" ${wiz.auto_watch ? 'checked' : ''} ${wiz.sourceType === 'upload' ? 'disabled' : ''} />
                <div>
                  <div class="fw-medium" style="font-size:13px;">Enable Live File Watcher (Auto-Sync on Save)</div>
                  <div style="font-size:11.5px;color:#6B7280;">Automatically updates dashboard when the local Excel file is saved</div>
                </div>
              </label>
            </div>
            <div class="col-md-6">
              <label class="d-flex align-items-center gap-2 p-2 border rounded" style="cursor:pointer;">
                <input type="checkbox" id="ex-cleardemo" ${wiz.clear_demo_data ? 'checked' : ''} />
                <div>
                  <div class="fw-medium" style="font-size:13px;">Clear Sample Data &amp; Switch to 100% Live Mode</div>
                  <div style="font-size:11.5px;color:#6B7280;">Removes pre-loaded sample figures so only your real Excel data is shown</div>
                </div>
              </label>
            </div>
          </div>
        `;
      }

      body.innerHTML = rail + html;
      footer.innerHTML = `
        <span style="font-size:12px;color:#6B7280;">Step ${step} of 3</span>
        <div class="d-flex gap-2">
          ${step > 1 ? '<button type="button" class="btn-enterprise" id="ex-prev">Back</button>' : ''}
          ${step < 3
            ? '<button type="button" class="btn-enterprise btn-enterprise-primary" id="ex-next">Next</button>'
            : '<button type="button" class="btn-enterprise btn-enterprise-primary" id="ex-finish">Connect &amp; Import Live Data</button>'}
        </div>
      `;

      // Bind step 1
      if (step === 1) {
        document.getElementById('ex-company').addEventListener('change', (e) => {
          wiz.company_id = e.target.value;
          wiz.firm_id = '';
          renderStep();
        });
        document.getElementById('ex-firm').addEventListener('change', (e) => { wiz.firm_id = e.target.value; });
        document.getElementById('ex-category').addEventListener('change', (e) => { wiz.data_category = e.target.value; });
        document.getElementById('tab-src-local').addEventListener('click', () => { wiz.sourceType = 'local'; renderStep(); });
        document.getElementById('tab-src-upload').addEventListener('click', () => { wiz.sourceType = 'upload'; wiz.auto_watch = false; renderStep(); });

        const pathInp = document.getElementById('ex-local-path');
        if (pathInp) pathInp.addEventListener('input', (e) => { wiz.file_path = e.target.value.trim(); });

        const browseBtn = document.getElementById('ex-browse-btn');
        if (browseBtn) browseBtn.addEventListener('click', openFileBrowser);

        const fileInp = document.getElementById('ex-file-input');
        if (fileInp) {
          fileInp.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            try {
              const buf = await file.arrayBuffer();
              const resp = await fetch(`/api/excel/upload-inspect?filename=${encodeURIComponent(file.name)}&category=${encodeURIComponent(wiz.data_category)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/octet-stream' },
                body: buf
              });
              const data = await resp.json();
              if (!resp.ok) throw new Error(data.error || 'Upload failed');
              wiz.file_path = data.filePath;
              wiz.file_name = file.name;
              wiz.worksheets = data.worksheets;
              wiz.selected_worksheet = data.selectedWorksheet;
              wiz.columns = data.columns;
              wiz.rowCount = data.rowCount;
              wiz.sampleRows = data.sampleRows;
              wiz.destinationFields = data.destinationFields;
              wiz.column_mapping = data.suggestedMapping;
              showToast(`Parsed ${data.rowCount} rows from ${file.name}`);
              renderStep();
            } catch (err) {
              showToast(err.message, 'danger');
            }
          });
        }
      }

      if (step === 2) {
        document.getElementById('ex-ws-select').addEventListener('change', async (e) => {
          await inspectSelected(e.target.value);
          renderStep();
        });
        body.querySelectorAll('.ex-map-sel').forEach((sel) => {
          sel.addEventListener('change', () => {
            wiz.column_mapping[sel.dataset.col] = sel.value;
            renderStep();
          });
        });
      }

      if (step === 3) {
        const aw = document.getElementById('ex-autowatch');
        if (aw) aw.addEventListener('change', (e) => { wiz.auto_watch = e.target.checked; });
        const cd = document.getElementById('ex-cleardemo');
        if (cd) cd.addEventListener('change', (e) => { wiz.clear_demo_data = e.target.checked; });
      }

      const prevBtn = document.getElementById('ex-prev');
      if (prevBtn) prevBtn.addEventListener('click', () => { step--; renderStep(); });

      const nextBtn = document.getElementById('ex-next');
      if (nextBtn) {
        nextBtn.addEventListener('click', async () => {
          if (step === 1) {
            if (!wiz.file_path) {
              showToast('Please select or upload an Excel file first.', 'warning');
              return;
            }
            if (wiz.sourceType === 'local' || wiz.columns.length === 0) {
              nextBtn.disabled = true;
              nextBtn.textContent = 'Reading Excel...';
              try {
                await inspectSelected();
              } catch (err) {
                showToast(err.message, 'danger');
                nextBtn.disabled = false;
                nextBtn.textContent = 'Next';
                return;
              }
            }
          }
          step++;
          renderStep();
        });
      }

      const finishBtn = document.getElementById('ex-finish');
      if (finishBtn) {
        finishBtn.addEventListener('click', async () => {
          finishBtn.disabled = true;
          finishBtn.textContent = 'Importing Live Data...';
          try {
            const res = await apiFetch('/api/excel', {
              method: 'POST',
              body: JSON.stringify({
                company_id: wiz.company_id,
                firm_id: wiz.firm_id,
                file_path: wiz.file_path,
                file_name: wiz.file_name,
                data_category: wiz.data_category,
                worksheets: wiz.worksheets,
                selected_worksheet: wiz.selected_worksheet,
                column_mapping: wiz.column_mapping,
                auto_watch: wiz.auto_watch,
                clear_demo_data: wiz.clear_demo_data
              })
            });
            modal.close();
            await refreshMeta();
            onMetaUpdated();
            showToast(`Live Excel connected! Imported ${res.imported} rows.`);
            load();
          } catch (err) {
            showToast(err.message, 'danger');
            finishBtn.disabled = false;
            finishBtn.textContent = 'Connect & Import Live Data';
          }
        });
      }

      refreshIcons(body);
    }

    renderStep();
  }

  await load();
}
