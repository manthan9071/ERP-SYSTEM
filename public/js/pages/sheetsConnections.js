import { apiFetch, state, showToast, getScopedCompanies, getScopedFirms } from '../api.js';
import { formatDateTime, formatNumber, statusBadge, esc, refreshIcons } from '../formatters.js';
import { openModal } from '../components/modal.js';

const WORKFLOW_STEPS = [
  '1. Company',
  '2. Sheet URL',
  '3. Authorize',
  '4. Detect Sheets',
  '5. Select Sheet',
  '6. Detect Columns',
  '7. Map Fields',
  '8. Preview Data',
  '9. Save Config',
  '10. Auto Sync'
];

export async function renderSheetsConnectionsPage(container, { onNavigate }) {
  async function load() {
    const allConnections = await apiFetch('/api/sheets');
    const scopedCompIds = new Set(getScopedCompanies().map((c) => c.id));
    const scopedFirmIds = new Set(getScopedFirms().map((f) => f.id));
    const isIsolated = state.filters.companyIds.length > 0 || state.filters.firmIds.length > 0;
    const connections = isIsolated
      ? allConnections.filter((c) => scopedCompIds.has(c.company_id) && (!c.firm_id || state.filters.firmIds.length === 0 || scopedFirmIds.has(c.firm_id)))
      : allConnections;
    const connectedAccounts = [...new Set(connections.map((c) => c.google_account))];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Google Sheets Connections</h1>
          <p class="page-subtitle">Connect company spreadsheets via Google Sheets API v4, map fields, and schedule 10-minute background syncs.</p>
        </div>
        <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-new-sheet-conn">
          <i data-lucide="plus" class="icon-14"></i>
          <span>Add New Connection</span>
        </button>
      </div>

      <div class="kpi-grid mb-3">
        <div class="kpi-card">
          <span class="kpi-label">Connected Google Accounts</span>
          <div class="kpi-value">${connectedAccounts.length}</div>
          <div class="kpi-footer text-truncate">${esc(connectedAccounts.join(', ') || 'None')}</div>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Active Connections</span>
          <div class="kpi-value">${connections.filter((c) => c.status === 'Connected').length}</div>
          <div class="kpi-footer">Out of ${connections.length} configured sheets</div>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Total Imported Rows</span>
          <div class="kpi-value">${formatNumber(connections.reduce((s, c) => s + (c.total_records || 0), 0))}</div>
          <div class="kpi-footer">Across all companies</div>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Failed Connections</span>
          <div class="kpi-value" style="color:${connections.some((c) => c.status === 'Failed') ? 'var(--danger)' : 'var(--success)'};">
            ${connections.filter((c) => c.status === 'Failed').length}
          </div>
          <div class="kpi-footer">Check Sync History for logs</div>
        </div>
      </div>

      <div class="ent-card ent-card-flush">
        <div class="ent-card-header ent-card-header-bordered">
          <div>
            <h3 class="section-title">Configured Google Data Sources</h3>
            <div class="ent-card-subtitle">Encrypted credentials &amp; BullMQ/background sync schedules</div>
          </div>
          <button type="button" class="btn-enterprise btn-enterprise-sm" id="btn-go-history">
            <i data-lucide="history" class="icon-14"></i> View Sync History
          </button>
        </div>
        <div class="ent-table-scroll">
          <table class="ent-table">
            <thead>
              <tr>
                <th>Google Account</th>
                <th>Spreadsheet Name</th>
                <th>Company</th>
                <th>Category</th>
                <th class="text-num">Worksheets</th>
                <th>Last Sync</th>
                <th>Status</th>
                <th class="text-num">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${connections.length === 0 ? `
                <tr><td colspan="8" class="text-center py-4 text-secondary">No Google Sheets connected yet. Click "Add New Connection" to connect your spreadsheet.</td></tr>
              ` : connections.map((c) => `
                <tr>
                  <td>${esc(c.google_account)}</td>
                  <td>
                    <div class="fw-medium">${esc(c.spreadsheet_name)}</div>
                    <div style="font-size:11.5px;color:#6B7280;">Sheet: ${esc(c.selected_worksheet || 'Sheet1')} · Every ${c.syncIntervalMinutes || 10}m</div>
                  </td>
                  <td>${esc(c.company_name)}</td>
                  <td><span class="ent-badge badge-accent">${esc(c.data_category)}</span></td>
                  <td class="text-num">${c.worksheetCount || (c.worksheets || []).length}</td>
                  <td>${formatDateTime(c.last_sync_at)}</td>
                  <td>${statusBadge(c.status)}</td>
                  <td class="text-num">
                    <div class="d-inline-flex gap-1">
                      <button type="button" class="btn-enterprise btn-enterprise-sm btn-sync-now" data-id="${esc(c.id)}" title="Queue Background Sync">
                        <i data-lucide="refresh-cw" class="icon-14"></i> Sync
                      </button>
                      <button type="button" class="btn-enterprise btn-enterprise-sm btn-edit-map" data-id="${esc(c.id)}" title="Worksheet Mapping">
                        <i data-lucide="columns-3" class="icon-14"></i>
                      </button>
                      <button type="button" class="btn-enterprise btn-enterprise-sm btn-del-conn" data-id="${esc(c.id)}" title="Remove">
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

    document.getElementById('btn-go-history').addEventListener('click', () => onNavigate('sync-history'));
    document.getElementById('btn-new-sheet-conn').addEventListener('click', () => openConnectionWizard());

    container.querySelectorAll('.btn-sync-now').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        await apiFetch(`/api/sheets/${btn.dataset.id}/sync`, { method: 'POST' });
        showToast('Background sync job queued');
        setTimeout(load, 900);
      });
    });

    container.querySelectorAll('.btn-edit-map').forEach((btn) => {
      btn.addEventListener('click', () => onNavigate('mapping'));
    });

    container.querySelectorAll('.btn-del-conn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('Disconnect this Google Sheet?')) return;
        await apiFetch(`/api/sheets/${btn.dataset.id}`, { method: 'DELETE' });
        showToast('Connection removed');
        load();
      });
    });

    refreshIcons(container);
  }

  function openConnectionWizard() {
    let step = 1;
    const companies = getScopedCompanies();
    const firms = getScopedFirms();
    const wizard = {
      companyId: companies[0]?.id || '',
      firmId: '',
      dataCategory: 'Sales',
      spreadsheetUrl: '',
      authMethod: 'public_csv',
      googleAccount: state.auth.user?.email || '',
      serviceAccountJson: '',
      encryptedCredentials: null,
      spreadsheetId: '',
      spreadsheetName: '',
      worksheets: [],
      selectedWorksheet: '',
      columns: [],
      sampleRows: [],
      destinationFields: [],
      columnMappings: [],
      syncIntervalMinutes: 10,
      autoSync: true
    };

    const modal = openModal({
      title: 'Connect Google Sheet — 10-Step Setup',
      size: 'modal-xl',
      bodyHtml: '<div id="gs-wizard-body"></div>',
      footerHtml: '<div id="gs-wizard-footer" class="w-100 d-flex justify-content-between align-items-center"></div>'
    });

    async function inspectSheet(wsName = null) {
      const res = await apiFetch('/api/sheets/inspect', {
        method: 'POST',
        body: JSON.stringify({
          url: wizard.spreadsheetUrl,
          worksheetName: wsName,
          category: wizard.dataCategory,
          authMethod: wizard.authMethod,
          serviceAccountJson: wizard.serviceAccountJson || null
        })
      });
      wizard.spreadsheetId = res.spreadsheetId;
      wizard.spreadsheetName = res.spreadsheetName;
      wizard.worksheets = res.worksheets;
      wizard.selectedWorksheet = res.selectedWorksheet;
      wizard.columns = res.columns;
      wizard.sampleRows = res.sampleRows;
      wizard.destinationFields = res.destinationFields;
      wizard.columnMappings = res.suggestedMappings;
      if (res.accountEmail) wizard.googleAccount = res.accountEmail;
    }

    function renderStep() {
      const body = document.getElementById('gs-wizard-body');
      const footer = document.getElementById('gs-wizard-footer');
      const compFirms = firms.filter((f) => f.company_id === wizard.companyId);

      const stepperHtml = `
        <div class="stepper-rail">
          ${WORKFLOW_STEPS.map((label, idx) => {
            const num = idx + 1;
            const cls = num === step ? 'active' : num < step ? 'completed' : '';
            return `<span class="step-chip ${cls}">${esc(label)}</span>`;
          }).join('')}
        </div>
      `;

      let contentHtml = '';
      if (step === 1) {
        contentHtml = `
          <div class="row g-3">
            <div class="col-md-4">
              <label class="filter-label">1. Select Company *</label>
              <select id="w-company" class="filter-control w-100">
                ${companies.map((c) => `<option value="${esc(c.id)}" ${wizard.companyId === c.id ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
              </select>
            </div>
            <div class="col-md-4">
              <label class="filter-label">Select Firm / Unit</label>
              <select id="w-firm" class="filter-control w-100">
                <option value="">All / Default Firm</option>
                ${compFirms.map((f) => `<option value="${esc(f.id)}" ${wizard.firmId === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-4">
              <label class="filter-label">Data Category *</label>
              <select id="w-category" class="filter-control w-100">
                ${['Sales', 'Purchase', 'Payments', 'Production', 'Payroll'].map((cat) => `<option value="${cat}" ${wizard.dataCategory === cat ? 'selected' : ''}>${cat}</option>`).join('')}
              </select>
            </div>
          </div>
        `;
      } else if (step === 2) {
        contentHtml = `
          <div>
            <label class="filter-label">2. Enter Google Sheet URL *</label>
            <input id="w-url" type="url" class="filter-control w-100" value="${esc(wizard.spreadsheetUrl)}" placeholder="https://docs.google.com/spreadsheets/d/..." />
            <div class="mt-2" style="font-size:12px;color:#6B7280;">Enter the spreadsheet URL. In the next step you can choose Service Account JSON, OAuth2, or link-shared access.</div>
          </div>
        `;
      } else if (step === 3) {
        contentHtml = `
          <div class="row g-3">
            <div class="col-md-6">
              <label class="filter-label">3. Google Authorization Method</label>
              <select id="w-auth-method" class="filter-control w-100">
                <option value="public_csv" ${wizard.authMethod === 'public_csv' ? 'selected' : ''}>Link-Shared Sheet (Anyone with link can view)</option>
                <option value="service_account" ${wizard.authMethod === 'service_account' ? 'selected' : ''}>Google Service Account JSON (Encrypted)</option>
                <option value="oauth2" ${wizard.authMethod === 'oauth2' ? 'selected' : ''}>Google OAuth 2.0</option>
              </select>
            </div>
            <div class="col-md-6">
              <label class="filter-label">Google Account Label</label>
              <input id="w-account" class="filter-control w-100" value="${esc(wizard.googleAccount)}" />
            </div>
            ${wizard.authMethod === 'service_account' ? `
              <div class="col-12">
                <label class="filter-label">Service Account Key JSON (encrypted with AES-256-GCM at rest)</label>
                <textarea id="w-sa-json" class="form-control" rows="4" style="font-size:12px;" placeholder='Paste service account JSON or leave empty if configured in .env'>${esc(wizard.serviceAccountJson)}</textarea>
              </div>
            ` : ''}
            ${wizard.authMethod === 'oauth2' ? `
              <div class="col-12">
                <button type="button" class="btn-enterprise" id="w-oauth-btn">Connect via Google OAuth 2.0</button>
              </div>
            ` : ''}
          </div>
        `;
      } else if (step === 4) {
        contentHtml = `
          <div>
            <div class="fw-semibold mb-2" style="font-size:14px;">4. Detected Worksheets in "${esc(wizard.spreadsheetName)}"</div>
            <div class="d-flex flex-wrap gap-2">
              ${wizard.worksheets.map((ws) => `<span class="ent-badge badge-accent" style="padding:6px 12px;font-size:12.5px;">${esc(ws.name)} (${ws.rowCount} rows)</span>`).join('')}
            </div>
          </div>
        `;
      } else if (step === 5) {
        contentHtml = `
          <div>
            <label class="filter-label mb-2 d-block">5. Select Primary Worksheet</label>
            <div class="d-flex flex-column gap-2">
              ${wizard.worksheets.map((ws) => `
                <label class="d-flex align-items-center gap-2 p-2 border rounded" style="cursor:pointer;">
                  <input type="radio" name="w-ws" value="${esc(ws.name)}" ${wizard.selectedWorksheet === ws.name ? 'checked' : ''} />
                  <span class="fw-medium">${esc(ws.name)}</span>
                </label>
              `).join('')}
            </div>
          </div>
        `;
      } else if (step === 6) {
        contentHtml = `
          <div>
            <div class="fw-semibold mb-2" style="font-size:14px;">6. Detected Headings &amp; Data Types (${wizard.columns.length})</div>
            <div class="d-flex flex-wrap gap-2">
              ${wizard.columns.map((col) => `<span class="ent-badge badge-neutral" style="padding:5px 10px;font-size:12.5px;">${esc(col.name)} · <em>${esc(col.detectedType)}</em></span>`).join('')}
            </div>
          </div>
        `;
      } else if (step === 7) {
        contentHtml = `
          <div>
            <div class="fw-semibold mb-2" style="font-size:14px;">7. Map Source Columns to Database Fields</div>
            <div class="ent-table-scroll border rounded" style="max-height:320px;">
              <table class="ent-table">
                <thead>
                  <tr><th>Source Column</th><th>Sample</th><th>Destination Field</th><th>Type</th><th>Ignore</th></tr>
                </thead>
                <tbody>
                  ${wizard.columnMappings.map((m, idx) => `
                    <tr>
                      <td class="fw-medium">${esc(m.sourceColumn)}</td>
                      <td class="text-secondary">${esc(wizard.sampleRows[0]?.[m.sourceColumn] ?? '—')}</td>
                      <td>
                        <select class="filter-control w-map-select" data-idx="${idx}" style="height:30px;min-width:210px;" ${m.isIgnored ? 'disabled' : ''}>
                          <option value="">— Select Field —</option>
                          ${wizard.destinationFields.map((df) => `<option value="${esc(df.field)}" ${m.targetField === df.field ? 'selected' : ''}>${esc(df.label)} (${esc(df.field)})</option>`).join('')}
                        </select>
                      </td>
                      <td>
                        <select class="filter-control w-type-select" data-idx="${idx}" style="height:30px;">
                          ${['string', 'number', 'currency', 'date', 'boolean'].map((dt) => `<option value="${dt}" ${m.dataType === dt ? 'selected' : ''}>${dt}</option>`).join('')}
                        </select>
                      </td>
                      <td><input type="checkbox" class="w-ignore-cb" data-idx="${idx}" ${m.isIgnored ? 'checked' : ''} /></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      } else if (step === 8) {
        contentHtml = `
          <div>
            <div class="fw-semibold mb-2" style="font-size:14px;">8. Preview Source Records (${wizard.sampleRows.length} rows)</div>
            <div class="ent-table-scroll border rounded" style="max-height:280px;">
              <table class="ent-table">
                <thead><tr>${wizard.columns.map((c) => `<th>${esc(c.name)}</th>`).join('')}</tr></thead>
                <tbody>${wizard.sampleRows.map((r) => `<tr>${wizard.columns.map((c) => `<td>${esc(r[c.name] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody>
              </table>
            </div>
          </div>
        `;
      } else if (step === 9) {
        const comp = companies.find((c) => c.id === wizard.companyId);
        contentHtml = `
          <div class="p-3 border rounded">
            <div class="fw-semibold mb-2" style="font-size:14px;">9. Review &amp; Save Configuration</div>
            <div class="row g-2" style="font-size:13px;">
              <div class="col-md-6"><span class="text-secondary">Company:</span> <strong>${esc(comp?.name || '')}</strong></div>
              <div class="col-md-6"><span class="text-secondary">Category:</span> <strong>${esc(wizard.dataCategory)}</strong></div>
              <div class="col-md-6"><span class="text-secondary">Spreadsheet:</span> <strong>${esc(wizard.spreadsheetName)}</strong></div>
              <div class="col-md-6"><span class="text-secondary">Worksheet:</span> <strong>${esc(wizard.selectedWorksheet)}</strong></div>
              <div class="col-md-12"><span class="text-secondary">Mapped Columns:</span> <strong>${wizard.columnMappings.filter((m) => !m.isIgnored && m.targetField).length} of ${wizard.columnMappings.length}</strong></div>
            </div>
          </div>
        `;
      } else if (step === 10) {
        contentHtml = `
          <div class="row g-3">
            <div class="col-md-6">
              <label class="filter-label">10. Background Sync Interval (BullMQ / Scheduler)</label>
              <select id="w-interval" class="filter-control w-100">
                <option value="10" ${wizard.syncIntervalMinutes === 10 ? 'selected' : ''}>Every 10 Minutes (Default)</option>
                <option value="15" ${wizard.syncIntervalMinutes === 15 ? 'selected' : ''}>Every 15 Minutes</option>
                <option value="60" ${wizard.syncIntervalMinutes === 60 ? 'selected' : ''}>Every Hour</option>
                <option value="1440" ${wizard.syncIntervalMinutes === 1440 ? 'selected' : ''}>Daily</option>
              </select>
            </div>
            <div class="col-md-6 d-flex align-items-end">
              <label class="d-flex align-items-center gap-2 p-2 border rounded w-100" style="cursor:pointer;">
                <input type="checkbox" id="w-autosync" ${wizard.autoSync ? 'checked' : ''} />
                <span>Enable automatic incremental synchronization</span>
              </label>
            </div>
          </div>
        `;
      }

      body.innerHTML = stepperHtml + contentHtml;
      footer.innerHTML = `
        <span style="font-size:12px;color:#6B7280;">Step ${step} of 10</span>
        <div class="d-flex gap-2">
          ${step > 1 ? '<button type="button" class="btn-enterprise" id="w-prev">Previous</button>' : ''}
          ${step < 10
            ? '<button type="button" class="btn-enterprise btn-enterprise-primary" id="w-next">Continue</button>'
            : '<button type="button" class="btn-enterprise btn-enterprise-primary" id="w-finish">Save &amp; Start Initial Sync</button>'}
        </div>
      `;

      document.getElementById('w-company')?.addEventListener('change', (e) => { wizard.companyId = e.target.value; wizard.firmId = ''; renderStep(); });
      document.getElementById('w-firm')?.addEventListener('change', (e) => { wizard.firmId = e.target.value; });
      document.getElementById('w-category')?.addEventListener('change', (e) => { wizard.dataCategory = e.target.value; });
      document.getElementById('w-url')?.addEventListener('input', (e) => { wizard.spreadsheetUrl = e.target.value.trim(); });
      document.getElementById('w-auth-method')?.addEventListener('change', (e) => { wizard.authMethod = e.target.value; renderStep(); });
      document.getElementById('w-account')?.addEventListener('input', (e) => { wizard.googleAccount = e.target.value; });
      document.getElementById('w-sa-json')?.addEventListener('input', (e) => { wizard.serviceAccountJson = e.target.value; });

      document.getElementById('w-oauth-btn')?.addEventListener('click', async () => {
        try {
          const { url } = await apiFetch('/api/sheets/oauth/url');
          window.open(url, 'google_oauth', 'width=520,height=620');
          window.addEventListener('message', (ev) => {
            if (ev.data?.type === 'GOOGLE_OAUTH_DONE') {
              wizard.encryptedCredentials = ev.data.encrypted;
              showToast('Google OAuth authorized');
            }
          }, { once: true });
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });

      body.querySelectorAll('input[name="w-ws"]').forEach((r) => {
        r.addEventListener('change', (e) => { wizard.selectedWorksheet = e.target.value; });
      });

      body.querySelectorAll('.w-map-select').forEach((sel) => {
        sel.addEventListener('change', () => {
          const m = wizard.columnMappings[Number(sel.dataset.idx)];
          m.targetField = sel.value || null;
          m.isIgnored = !m.targetField;
          renderStep();
        });
      });
      body.querySelectorAll('.w-type-select').forEach((sel) => {
        sel.addEventListener('change', () => { wizard.columnMappings[Number(sel.dataset.idx)].dataType = sel.value; });
      });
      body.querySelectorAll('.w-ignore-cb').forEach((cb) => {
        cb.addEventListener('change', () => {
          const m = wizard.columnMappings[Number(cb.dataset.idx)];
          m.isIgnored = cb.checked;
          if (cb.checked) m.targetField = null;
          renderStep();
        });
      });

      document.getElementById('w-interval')?.addEventListener('change', (e) => { wizard.syncIntervalMinutes = Number(e.target.value); });
      document.getElementById('w-autosync')?.addEventListener('change', (e) => { wizard.autoSync = e.target.checked; });

      document.getElementById('w-prev')?.addEventListener('click', () => { step--; renderStep(); });

      const nextBtn = document.getElementById('w-next');
      if (nextBtn) {
        nextBtn.addEventListener('click', async () => {
          if (step === 2 && !wizard.spreadsheetUrl) {
            showToast('Please enter a Google Sheet URL.', 'warning');
            return;
          }
          if (step === 3) {
            nextBtn.disabled = true;
            nextBtn.textContent = 'Fetching Metadata...';
            try {
              await inspectSheet();
            } catch (err) {
              showToast(err.message, 'danger');
              nextBtn.disabled = false;
              nextBtn.textContent = 'Continue';
              return;
            }
          }
          if (step === 5 && wizard.selectedWorksheet) {
            try { await inspectSheet(wizard.selectedWorksheet); } catch {}
          }
          step++;
          renderStep();
        });
      }

      document.getElementById('w-finish')?.addEventListener('click', async () => {
        await apiFetch('/api/sheets', {
          method: 'POST',
          body: JSON.stringify(wizard)
        });
        modal.close();
        showToast('Google Sheet saved & initial full sync queued');
        load();
      });
    }

    renderStep();
  }

  await load();
}
