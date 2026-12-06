/* Starts the store. When the page comes from the server it already knows the theme (window.__SITE). On GitHub Pages it does not,
   so this fetches the settings first, then starts the app. Also turns /p/some-product style links into in-app routes. */
const API = (window.API_BASE || '').replace(/\/+$/, '');
const base = document.baseURI.split('#')[0].split('?')[0];
const rest = location.pathname.slice(new URL(base).pathname.length).replace(/^\/+|index\.html$/g, '');
if (rest && !location.hash && !window.__ROUTE) { window.__ROUTE = '/' + rest.replace(/^p\//, 'product/') + location.search; history.replaceState(null, '', base); }
if (!window.__SITE) {
  try {
    const r = await fetch('/api/site-config'); const s = await r.json();
    const css = (s.css || '').replace(/url\((['"]?)\/uploads\//g, 'url($1' + API + '/uploads/');
    window.__SITE = s; if (css) { const el = document.createElement('style'); el.id = 'site-theme'; el.textContent = css; document.head.append(el); }
  } catch { window.__SITE = {}; }
}
await import('./app.js');
