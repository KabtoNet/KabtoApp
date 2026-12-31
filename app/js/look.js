// look.js: the theme and the text size, set before the page is drawn so that nothing flashes. A plain script, first in the head.
// It also keeps the browser's offer to install Kabto, which can come before the rest has loaded.
(() => {
  const root = document.documentElement;
  const light = matchMedia('(prefers-color-scheme: light)');
  const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const kabto = globalThis.kabto = {
    install: null, // the offer, until it is used
    look() {
      const theme = read('kabto.theme'), size = read('kabto.size');
      root.dataset.theme = theme === 'light' || (theme === 'system' && light.matches) ? 'light' : 'dark';
      if (['small', 'large', 'larger'].includes(size)) root.dataset.size = size; else delete root.dataset.size;
      const bar = document.querySelector('meta[name="theme-color"]');
      if (bar) bar.content = root.dataset.theme === 'light' ? '#f3f0ec' : '#110f0e';
    },
    async ask() { // the browser shows its own question; an offer works once
      const offer = kabto.install;
      kabto.install = null;
      try { await offer?.prompt(); return (await offer?.userChoice)?.outcome === 'accepted'; } catch { return false; } finally { dispatchEvent(new Event('kabto-install')); }
    },
  };
  kabto.look();
  light.addEventListener('change', kabto.look);
  addEventListener('storage', (e) => { if (!e.key || e.key === 'kabto.theme' || e.key === 'kabto.size') kabto.look(); });
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); kabto.install = e; dispatchEvent(new Event('kabto-install')); });
  addEventListener('appinstalled', () => { kabto.install = null; dispatchEvent(new Event('kabto-install')); });
})();
