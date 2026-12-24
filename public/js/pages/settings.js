import { apiFetch, refreshMeta, showToast } from '../api.js';
import { esc, refreshIcons } from '../formatters.js';

export async function renderSettingsPage(container, { onMetaUpdated }) {
  const { settings, dbStatus } = await apiFetch('/api/settings');

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Settings</h1>
        <p class="page-subtitle">Workspace configuration, financial defaults, PostgreSQL + Prisma status, and Redis/BullMQ queue status.</p>
      </div>
    </div>

    <div class="row g-3">
      <div class="col-lg-7">
        <div class="ent-card">
          <div class="ent-card-header">
            <h3 class="section-title">General &amp; Financial Preferences</h3>
          </div>
          <form id="settings-form" class="row g-3">
            <div class="col-md-6">
              <label class="filter-label">Group / Organization Name</label>
              <input name="organization_name" class="filter-control w-100" value="${esc(settings.organization_name || 'Maruti Fab Textile Group')}" />
            </div>
            <div class="col-md-3">
              <label class="filter-label">Default FY</label>
              <select name="default_fy" class="filter-control w-100">
                ${['2026-27', '2025-26', '2024-25'].map((fy) => `<option value="${fy}" ${settings.default_fy === fy ? 'selected' : ''}>${fy}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="filter-label">Base Currency</label>
              <input name="currency" class="filter-control w-100 bg-light" value="${esc(settings.currency || 'INR')}" readonly />
            </div>
            <div class="col-md-4">
              <label class="filter-label">Default Interest Rate (% p.a.)</label>
              <input name="default_interest_rate" type="number" step="0.5" class="filter-control w-100" value="${esc(settings.default_interest_rate ?? 15)}" />
            </div>
            <div class="col-md-4">
              <label class="filter-label">Standard Credit Terms (Days)</label>
              <input name="default_credit_days" type="number" class="filter-control w-100" value="${esc(settings.default_credit_days ?? 45)}" />
            </div>
            <div class="col-md-4">
              <label class="filter-label">Sync Retry Limit</label>
              <input name="sync_retry_limit" type="number" class="filter-control w-100" value="${esc(settings.sync_retry_limit ?? 3)}" />
            </div>

            <div class="col-12 pt-2 border-top">
              <div class="fw-semibold mb-2" style="font-size:13.5px;">Live GSTIN Auto-Fill API (Company Name &amp; Address Lookup)</div>
            </div>
            <div class="col-md-4">
              <label class="filter-label">GST Provider</label>
              <select name="gst_api_provider" class="filter-control w-100">
                <option value="gstincheck" ${settings.gst_api_provider === 'gstincheck' ? 'selected' : ''}>GSTINCheck (gstincheck.co.in)</option>
                <option value="appyflow" ${settings.gst_api_provider === 'appyflow' ? 'selected' : ''}>AppyFlow (appyflow.in)</option>
                <option value="gstinapi" ${settings.gst_api_provider === 'gstinapi' ? 'selected' : ''}>GSTIN API (gstinapi.in)</option>
                <option value="custom" ${settings.gst_api_provider === 'custom' ? 'selected' : ''}>Custom Endpoint</option>
              </select>
            </div>
            <div class="col-md-8">
              <label class="filter-label">GST API Key / Secret ${settings.gst_api_configured ? '<span class="ent-badge badge-success ms-1">Configured</span>' : ''}</label>
              <input name="gst_api_key" class="filter-control w-100" value="${esc(settings.gst_api_key || '')}" placeholder="Paste free API key from gstincheck.co.in / appyflow.in / gstinapi.in" />
            </div>
            <div class="col-12">
              <label class="filter-label">Custom GST Endpoint URL (Optional — use {gstin} and {key})</label>
              <input name="gst_api_url" class="filter-control w-100" value="${esc(settings.gst_api_url || '')}" placeholder="e.g. https://appyflow.in/api/verifyGST?gstNo={gstin}&key_secret={key}" />
            </div>

            <div class="col-12 d-flex justify-content-end pt-2 border-top">
              <button type="submit" class="btn-enterprise btn-enterprise-primary">Save Settings</button>
            </div>
          </form>
        </div>
      </div>

      <div class="col-lg-5">
        <div class="ent-card mb-3">
          <div class="ent-card-header">
            <h3 class="section-title">Infrastructure Status</h3>
            <span class="ent-badge ${dbStatus.prismaActive ? 'badge-success' : 'badge-accent'}">
              ${dbStatus.prismaActive ? 'PostgreSQL + Prisma' : 'Local Prisma Store'}
            </span>
          </div>
          <div style="font-size:13px;color:#6B7280;" class="d-flex flex-column gap-2">
            <div><strong style="color:#111827;">ORM Schema:</strong> <code>prisma/schema.prisma</code> (22 tables, UUID)</div>
            <div><strong style="color:#111827;">PostgreSQL:</strong> ${dbStatus.postgresConfigured ? 'Configured via DATABASE_URL' : 'Set DATABASE_URL in .env to switch to PostgreSQL'}</div>
            <div><strong style="color:#111827;">Sync Queue:</strong> ${esc(dbStatus.queue?.mode || 'in_process')} (Default: ${dbStatus.queue?.defaultIntervalMinutes || 10}m)</div>
            <div><strong style="color:#111827;">Google OAuth / SA:</strong> ${settings.google_oauth_configured || settings.google_service_account_configured ? 'Configured in .env' : 'Per-connection credentials / Link-shared'}</div>
          </div>
        </div>

        <div class="ent-card">
          <div class="ent-card-header">
            <h3 class="section-title">Data Reset</h3>
          </div>
          <p style="font-size:12.5px;color:#6B7280;">
            Clear imported business transactions, production logs, and sync records while keeping companies, users, and roles intact.
          </p>
          <button type="button" class="btn-enterprise btn-enterprise-sm text-danger" id="btn-clear-data">Clear Imported Records</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await apiFetch('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({
        organization_name: fd.get('organization_name'),
        default_fy: fd.get('default_fy'),
        default_interest_rate: Number(fd.get('default_interest_rate')),
        default_credit_days: Number(fd.get('default_credit_days')),
        sync_retry_limit: Number(fd.get('sync_retry_limit')),
        gst_api_provider: fd.get('gst_api_provider'),
        gst_api_key: fd.get('gst_api_key'),
        gst_api_url: fd.get('gst_api_url')
      })
    });
    await refreshMeta();
    onMetaUpdated();
    showToast('Settings saved');
  });

  document.getElementById('btn-clear-data').addEventListener('click', async () => {
    if (!window.confirm('Clear all imported business records from the database?')) return;
    await apiFetch('/api/system/clear', { method: 'POST' });
    await refreshMeta();
    onMetaUpdated();
    showToast('Imported records cleared', 'warning');
  });

  refreshIcons(container);
}
