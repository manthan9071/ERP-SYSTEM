import { apiFetch, showToast } from '../api.js';
import { formatDateTime, formatNumber, statusBadge, esc, refreshIcons } from '../formatters.js';
import { renderDataTable } from '../components/dataTable.js';
import { openModal } from '../components/modal.js';

export async function renderSyncHistoryPage(container) {
  async function load() {
    const [jobs, syncStatus] = await Promise.all([
      apiFetch('/api/sync/jobs'),
      apiFetch('/api/sync/status')
    ]);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Sync History</h1>
          <p class="page-subtitle">Background job queue (${esc(syncStatus.queue?.mode || 'in_process')}), incremental diffs, and row-level validation logs.</p>
        </div>
        <button type="button" class="btn-enterprise" id="btn-refresh-sync-hist">
          <i data-lucide="refresh-cw" class="icon-14"></i> Refresh Jobs
        </button>
      </div>
      <div id="sync-hist-table"></div>
    `;

    renderDataTable(document.getElementById('sync-hist-table'), {
      title: 'Synchronization Jobs',
      subtitle: `Auto-sync runs every ${syncStatus.queue?.defaultIntervalMinutes || 10} minutes`,
      rows: jobs,
      pageSize: 12,
      filters: [
        {
          id: 'status',
          label: 'Status',
          options: [
            { value: 'ALL', label: 'All Status' },
            { value: 'Completed', label: 'Completed' },
            { value: 'Running', label: 'Running' },
            { value: 'Queued', label: 'Queued' },
            { value: 'Retrying', label: 'Retrying' },
            { value: 'Failed', label: 'Failed' }
          ],
          predicate: (r, v) => r.status === v
        }
      ],
      columns: [
        { key: 'createdAt', label: 'Queued At', render: (r) => formatDateTime(r.createdAt) },
        { key: 'spreadsheetName', label: 'Data Source', render: (r) => `<strong>${esc(r.spreadsheetName)}</strong>` },
        { key: 'companyName', label: 'Company' },
        { key: 'jobType', label: 'Type', render: (r) => `<span class="ent-badge badge-neutral">${esc(r.jobType)}</span>` },
        { key: 'triggeredBy', label: 'Triggered By' },
        { key: 'recordsNew', label: 'New', align: 'right', render: (r) => formatNumber(r.recordsNew) },
        { key: 'recordsUpdated', label: 'Updated', align: 'right', render: (r) => formatNumber(r.recordsUpdated) },
        { key: 'recordsDeleted', label: 'Deleted', align: 'right', render: (r) => formatNumber(r.recordsDeleted) },
        { key: 'recordsFailed', label: 'Failed', align: 'right', render: (r) => r.recordsFailed > 0 ? `<span style="color:var(--danger);font-weight:600;">${r.recordsFailed}</span>` : '0' },
        { key: 'status', label: 'Status', render: (r) => statusBadge(r.status === 'Completed' ? 'Success' : r.status) },
        {
          key: 'id',
          label: 'Logs / Retry',
          sortable: false,
          render: (r) => `
            <div class="d-inline-flex gap-1">
              <button type="button" class="btn-enterprise btn-enterprise-sm view-logs-btn" data-job="${esc(r.id)}">Logs</button>
              <button type="button" class="btn-enterprise btn-enterprise-sm retry-sync-btn" data-job="${esc(r.id)}">Retry</button>
            </div>
          `
        }
      ]
    });

    document.getElementById('btn-refresh-sync-hist').addEventListener('click', load);

    container.querySelectorAll('.view-logs-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const logs = await apiFetch(`/api/sync/jobs/${btn.dataset.job}/logs`);
        openModal({
          title: 'Sync Job Execution Logs',
          size: 'modal-lg',
          bodyHtml: logs.length === 0
            ? '<div class="text-secondary">No detailed logs recorded for this job.</div>'
            : `<div class="ent-table-scroll border rounded" style="max-height:360px;">
                <table class="ent-table">
                  <thead><tr><th>Level</th><th>Row</th><th>Source Key</th><th>Message</th></tr></thead>
                  <tbody>
                    ${logs.map((l) => `
                      <tr>
                        <td>${statusBadge(l.level === 'ERROR' ? 'Failed' : l.level === 'WARN' ? 'Partial' : 'Success')}</td>
                        <td>${l.rowNumber || '—'}</td>
                        <td>${esc(l.sourceKey || '—')}</td>
                        <td style="white-space:normal;">${esc(l.message)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>`
        });
      });
    });

    container.querySelectorAll('.retry-sync-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await apiFetch(`/api/sync/jobs/${btn.dataset.job}/retry`, { method: 'POST' });
        showToast('Sync job queued in background');
        setTimeout(load, 800);
      });
    });

    refreshIcons(container);
  }

  await load();
}
