export function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatINR(amount, compact = false) {
  const num = Number(amount || 0);
  if (compact) {
    const abs = Math.abs(num);
    const sign = num < 0 ? '-' : '';
    if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)} Cr`;
    if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)} L`;
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(num);
}

export function formatNumber(num) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Number(num || 0));
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return esc(dateStr);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return esc(isoStr);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function statusBadge(status) {
  const s = String(status || '').toLowerCase();
  let cls = 'badge-neutral';
  let dot = 'dot-gray';
  if (['paid', 'connected', 'success', 'active'].includes(s)) {
    cls = 'badge-success';
    dot = 'dot-green';
  } else if (['partial', 'syncing', 'pending', 'paused'].includes(s)) {
    cls = 'badge-warning';
    dot = 'dot-orange';
  } else if (['overdue', 'failed', 'inactive'].includes(s)) {
    cls = 'badge-danger';
    dot = 'dot-red';
  }
  return `<span class="ent-badge ${cls}"><span class="status-dot ${dot}"></span>${esc(status)}</span>`;
}

export function refreshIcons(root = document) {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons({ root });
  }
}
