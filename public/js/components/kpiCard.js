import { esc } from '../formatters.js';

export function renderKpiCard({ label, value, changePct = null, trendDirection = null, subtext = '', inverseTrend = false }) {
  let trendHtml = '';
  if (changePct !== null && changePct !== undefined) {
    const num = Number(changePct);
    const isUp = num > 0;
    const isDown = num < 0;
    let cls = 'trend-neutral';
    if (isUp) cls = inverseTrend ? 'trend-down' : 'trend-up';
    else if (isDown) cls = inverseTrend ? 'trend-up' : 'trend-down';
    const arrow = isUp ? '↑' : isDown ? '↓' : '•';
    const prefix = isUp ? '+' : '';
    trendHtml = `<span class="trend-pill ${cls}">${arrow} ${prefix}${num}%</span>`;
  } else if (trendDirection) {
    trendHtml = `<span class="trend-pill trend-neutral">${esc(trendDirection)}</span>`;
  }

  return `
    <div class="kpi-card">
      <div class="kpi-card-top">
        <span class="kpi-label">${esc(label)}</span>
        ${trendHtml}
      </div>
      <div class="kpi-value">${esc(value)}</div>
      ${subtext ? `<div class="kpi-footer"><span>${esc(subtext)}</span></div>` : ''}
    </div>
  `;
}
