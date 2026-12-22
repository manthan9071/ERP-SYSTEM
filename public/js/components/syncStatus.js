import { formatDateTime, formatNumber, refreshIcons } from '../formatters.js';

export function renderSyncStatusStrip(container, syncStatus, onViewHistory) {
  if (!container || !syncStatus) return;

  container.innerHTML = `
    <div class="sync-strip">
      <div class="d-flex align-items-center gap-2">
        <i data-lucide="sheet" class="icon-16" style="color:var(--accent);"></i>
        <div>
          <div style="font-size:13px;font-weight:600;color:#111827;">Google Sheets Sync Status</div>
          <div style="font-size:11.5px;color:#6B7280;">Automated multi-company data pipeline</div>
        </div>
      </div>

      <div class="sync-metrics">
        <div class="sync-metric-item">
          <span class="sync-metric-label">Connected Sheets</span>
          <span class="sync-metric-value">
            <span class="status-dot dot-green"></span>
            ${syncStatus.connectedCount} / ${syncStatus.totalConnections} Connected
            ${syncStatus.syncingCount > 0 ? `<span class="ent-badge badge-warning ms-1"><span class="status-dot dot-orange"></span>${syncStatus.syncingCount} Syncing</span>` : ''}
          </span>
        </div>

        <div class="sync-metric-item">
          <span class="sync-metric-label">Last Successful Sync</span>
          <span class="sync-metric-value">${formatDateTime(syncStatus.lastSuccessfulSync)}</span>
        </div>

        <div class="sync-metric-item">
          <span class="sync-metric-label">Next Scheduled Sync</span>
          <span class="sync-metric-value">${formatDateTime(syncStatus.nextScheduledSync)}</span>
        </div>

        <div class="sync-metric-item">
          <span class="sync-metric-label">Imported Records</span>
          <span class="sync-metric-value">${formatNumber(syncStatus.totalImportedRecords)}</span>
        </div>

        <div class="sync-metric-item">
          <span class="sync-metric-label">Failed Syncs</span>
          <span class="sync-metric-value">
            <span class="status-dot ${syncStatus.failedCount > 0 ? 'dot-red' : 'dot-green'}"></span>
            ${syncStatus.failedCount}
          </span>
        </div>
      </div>

      <button type="button" class="btn-enterprise btn-enterprise-sm" id="btn-view-sync-history">
        <span>View Sync History</span>
        <i data-lucide="arrow-right" class="icon-14"></i>
      </button>
    </div>
  `;

  container.querySelector('#btn-view-sync-history').addEventListener('click', onViewHistory);
  refreshIcons(container);
}
