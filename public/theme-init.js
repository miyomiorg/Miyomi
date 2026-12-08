// Applies the saved theme before first paint. Loaded as a blocking <script>
// in <head> (external so the Content-Security-Policy needs no inline script).
(function () {
  const root = document.documentElement;
  try {
    const saved = localStorage.getItem('miyomi-theme-mode');
    const legacy = localStorage.getItem('miyomi-theme');
    const mode = ['light', 'dark', 'auto'].includes(saved)
      ? saved
      : ['light', 'dark'].includes(legacy) ? legacy : 'auto';
    const dark = mode === 'dark' ||
      (mode === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const colorMode = dark ? 'dark' : 'light';
    root.classList.remove('light', 'dark');
    root.classList.add(colorMode);

    const cached = JSON.parse(localStorage.getItem('miyomi-theme-cache'));
    if (!cached || typeof cached !== 'object') return;
    const vars = cached[colorMode] || cached;
    const keys = [];
    for (const [key, value] of Object.entries(vars)) {
      if (typeof value !== 'string') continue;
      const prop = key.startsWith('--') ? key : '--' + key;
      root.style.setProperty(prop, value);
      keys.push(prop);
    }
    if (keys.length) {
      root.dataset.themeBootstrapKeys = JSON.stringify(keys);
      root.dataset.themeBootstrapMode = colorMode;
    }
  } catch (error) {
    console.warn('Theme loader failed:', error);
  }
})();
