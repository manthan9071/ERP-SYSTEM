import { apiFetch, state, getScopedCompanies } from '../api.js';
import { formatDateTime, esc, refreshIcons } from '../formatters.js';
import { renderDataTable } from '../components/dataTable.js';

export async function renderAuditLogsPage(container) {
  const rawLogs = await apiFetch('/api/audit-logs');
  const isIsolated = state.filters.companyIds.length > 0 || state.filters.firmIds.length > 0;
  const scopedCompIds = new Set(getScopedCompanies().map((c) => c.id));
  const logs = isIsolated
    ? rawLogs.filter((l) => l.companyId && scopedCompIds.has(l.companyId))
    : rawLogs;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Audit Logs</h1>
        <p class="page-subtitle">Immutable trail of configuration changes, data syncs, and report exports.</p>
      </div>
    </div>
    <div id="audit-table-wrap"></div>
  `;

  renderDataTable(document.getElementById('audit-table-wrap'), {
    title: 'System Activity Trail',
    rows: logs,
    pageSize: 12,
    searchPlaceholder: 'Search user, action, resource...',
    columns: [
      { key: 'timestamp', label: 'Timestamp', render: (r) => formatDateTime(r.timestamp) },
      { key: 'user_email', label: 'Actor' },
      { key: 'action', label: 'Action', render: (r) => `<span class="ent-badge badge-neutral">${esc(r.action)}</span>` },
      { key: 'resource', label: 'Resource', render: (r) => `<span class="fw-medium">${esc(r.resource)}</span>` },
      { key: 'company_name', label: 'Company' },
      { key: 'details', label: 'Details' },
      { key: 'ip_address', label: 'IP Address' }
    ]
  });

  refreshIcons(container);
}
