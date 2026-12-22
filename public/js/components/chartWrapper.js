const activeCharts = new Map();

export function disposeAllCharts() {
  for (const [, entry] of activeCharts.entries()) {
    try {
      entry.observer?.disconnect();
      entry.instance?.dispose();
    } catch {}
  }
  activeCharts.clear();
}

export function mountChart(containerOrId, option) {
  const el = typeof containerOrId === 'string' ? document.getElementById(containerOrId) : containerOrId;
  if (!el || !window.echarts) return null;

  if (activeCharts.has(el)) {
    const prev = activeCharts.get(el);
    prev.observer?.disconnect();
    prev.instance?.dispose();
  }

  const instance = window.echarts.init(el, null, { renderer: 'svg' });
  const baseOption = {
    textStyle: {
      fontFamily: "'Inter', 'Plus Jakarta Sans', sans-serif",
      color: '#6B7280'
    },
    tooltip: {
      backgroundColor: '#FFFFFF',
      borderColor: '#E5E7EB',
      borderWidth: 1,
      textStyle: { color: '#111827', fontSize: 12 },
      extraCssText: 'box-shadow: 0 4px 12px rgba(17,24,39,0.06); border-radius: 8px;'
    },
    ...option
  };

  instance.setOption(baseOption);

  const observer = new ResizeObserver(() => {
    try { instance.resize(); } catch {}
  });
  observer.observe(el);

  activeCharts.set(el, { instance, observer });
  return instance;
}
