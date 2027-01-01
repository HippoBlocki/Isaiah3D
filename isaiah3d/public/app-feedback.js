/* Versioned customer entry for the automatic model feedback loop. */
import { $, $$, esc, money, mins, fmtDate, api, store as ls, toast, silhouette, shrinkImage, fileToB64 } from './util.js';
import * as fx from './sitefx.js';

const app = $('#app');
const safeSessionGet = (key) => { try { return window.sessionStorage.getItem(key); } catch { return null; } };
const safeSessionSet = (key, value) => { try { window.sessionStorage.setItem(key, value); return true; } catch { return false; } };
const safeSessionRemove = (key) => { try { window.sessionStorage.removeItem(key); return true; } catch { return false; } };
let S = null; // store info: settings, state, announcements, categories
let cart = ls.get('cart', []);
let wish = ls.get('wish', []);
let viewer = null;
const saveCart = () => { ls.set('cart', cart); updateCounts(); };
const saveWish = () => { ls.set('wish', wish); updateCounts(); };


const ICONS = {
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  bot: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2M20 14h2M15 13v2M9 13v2"/>',
  sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
  printer: '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3h12v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  palette: '<circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.5-.67 1.5-1.5 0-.4-.15-.74-.39-1.04-.23-.29-.38-.63-.38-1.02 0-.83.67-1.5 1.5-1.5H16c3.1 0 5.5-2.4 5.5-5.5C21.5 6.1 17.5 2 12 2Z"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
  msgplus: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/><path d="M12 7v6M9 10h6"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  calx: '<path d="M8 2v4M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18M10 14l4 4M14 14l-4 4"/>',
  hand: '<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.9-3.9a3 3 0 0 0-4.2 0l-.9.9a1 1 0 0 1-1.4 0l-.8-.8"/><path d="m21 3 1 11h-2M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8"/>',
  ruler: '<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.4 2.4 0 0 1 0-3.4l2.6-2.6a2.4 2.4 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2M11.5 9.5l2-2M8.5 6.5l2-2M17.5 15.5l2-2"/>',
  weight: '<circle cx="12" cy="5" r="3"/><path d="M6.5 8a2 2 0 0 0-1.9 1.5l-2 9A2 2 0 0 0 4.6 21h14.8a2 2 0 0 0 2-2.5l-2-9A2 2 0 0 0 17.5 8Z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7Z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  qr: '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3M21 21v.01M12 7v3a2 2 0 0 1-2 2H7M3 12h.01M12 3h.01M12 16v.01M16 12h1M21 12v.01M12 21v-1"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  megaphone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
  pen: '<path d="m12 19 7-7 3 3-7 7-3-3z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="m2 2 7.6 7.6"/><circle cx="11" cy="11" r="2"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  logo: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 7.5h8M12 7.5v5M9 19l3-5 3 5"/>',
  img: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
};
const ic = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ---------------- routing ---------------- */
function parseHash() {
  let h = location.hash.replace(/^#/, '');
  if (!h && window.__ROUTE) { h = window.__ROUTE; }
  const [p, qs] = h.split('?'); return { path: (p || '/').replace(/\/+$/, '') || '/', q: Object.fromEntries(new URLSearchParams(qs || '')) };
}

async function joinPage(page) {
  const code = safeSessionGet('i3d_join'); document.title = 'Worker sign-up | Isaiah 3D';
  if (!code) { location.hash = '#/'; return; }
  page.innerHTML = `<form class="panel" id="jf" style="max-width:440px;margin:30px auto" novalidate><h1>Create your worker account</h1><p class="muted">The owner gave you access. Choose your own email and password — the owner decides what you can see and change.</p>
  <label for="jn">Your name</label><input id="jn" autocomplete="name" required><label for="je">Email</label><input id="je" type="email" autocomplete="username" required><label for="jp">Password (10+ characters)</label><input id="jp" type="password" autocomplete="new-password" required>
  <label class="chip" style="margin:.8rem 0"><input type="checkbox" id="jsh"> This is a shared or public computer</label><p class="err small" id="jerr" role="alert"></p><button class="btn primary" style="width:100%">Create account</button></form>`;
  $('#jf').onsubmit = async (e) => { e.preventDefault(); try { await api('/worker/join', { body: { code, name: $('#jn').value, email: $('#je').value, password: $('#jp').value, shared: $('#jsh').checked } }); safeSessionRemove('i3d_join'); location.hash = '#/admin'; } catch (x) { $('#jerr').textContent = x.message; } };
}
async function route() {
  if (viewer) { viewer.destroy(); viewer = null; }
  const { path, q } = parseHash(); const seg = path.split('/').filter(Boolean);
  if (seg[0] === 'admin') { const m = await import('./admin-feedback.js'); $('#page').className = 'wrap fade'; return m.mountAdmin($('#page'), seg.slice(1), { S, esc }); }
  document.title = `${S.settings.store_name} | 3D-printed models, custom designs and an AI Design Studio`;
  const page = $('#page'); page.className = 'wrap fade'; page.innerHTML = '<div class="skeleton" style="min-height:300px" aria-label="Loading"></div>';
  $$('nav.main a').forEach((a) => a.removeAttribute('aria-current'));
  const mark = (h) => $(`nav.main a[href="${h}"]`)?.setAttribute('aria-current', 'page');
  try {
    const R = { '': home, join: joinPage, shop, categories, product, studio, custom, assistant: assistantPage, assistantPage, requests, about, info, cart: cartPage, confirmation, status, wishlist };
    const fn = R[seg[0] || ''];
    if (!fn) return notFound();
    mark('#/' + (seg[0] || '')); document.title = ({ shop: 'Shop', categories: 'Categories', studio: 'Design Studio', custom: 'Custom Prints', assistant: 'AI Assistant', requests: 'Product Requests', about: 'About', cart: 'Your Cart', status: 'Order Status', info: 'Store Info', wishlist: 'Saved Items', confirmation: 'Order Received' }[seg[0]] || 'Home') + ' | Isaiah 3D';
    await fn(page, seg.slice(1), q); page.focus?.();
  } catch (e) { if (e.status === 404) return notFound(); page.innerHTML = `<div class="panel"><h2>Something went wrong</h2><p class="muted">${esc(e.message)}</p><a class="btn" href="#/">Back to home</a></div>`; }
  if (!window.__keepScroll) window.scrollTo(0, 0);
  fx.apply();
}
function notFound() {
  document.title = 'Page not found | Isaiah 3D';
  $('#page').innerHTML = `<div class="err404"><svg class="spaghetti" viewBox="0 0 200 120" aria-hidden="true"><rect x="10" y="104" width="180" height="8" rx="3" fill="#1d3a66"/><path d="M40 104c10-30-20-40 5-60s30 20 20 40 35-45 45-20-25 25-10 40 40-30 50-5-5 20 5 25" fill="none" stroke="#35d6ff" stroke-width="5" stroke-linecap="round"/><circle cx="125" cy="30" r="7" fill="#7a5cff"/></svg><div class="big">404</div><h1>Looks like this print didn't finish successfully.</h1><p class="muted">The page you wanted isn't here. Try one of these instead:</p><div class="row" style="justify-content:center"><a class="btn primary" href="#/">Back to home</a><a class="btn" href="#/shop">Browse products</a><a class="btn" href="#/shop" data-focus-search>Search the store</a><button class="btn" data-open-ai>Ask the AI assistant</button></div></div>`;
}

/* ---------------- shell ---------------- */
function shell() {
  const logo = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 6l22 12v28L32 58 10 46V18z" fill="#0b2447" stroke="#35d6ff" stroke-width="3"/><path d="M32 6v26m0 0L10 18m22 14l22-14" stroke="#7a5cff" stroke-width="3" fill="none"/></svg>';
  app.innerHTML = `<div id="notices"></div><header class="top"><div class="wrap hbar">
    <a class="logo" href="#/" aria-label="${esc(S.settings.store_name)} home"><span class="logobox">${ic('logo', 20)}</span><span>Isaiah<b>3D</b></span></a>
    <nav class="main" aria-label="Main"><a href="#/shop">Shop</a><a href="#/studio">Design Studio</a><a href="#/custom">Custom Prints</a><a href="#/assistant">AI Assistant</a><a href="#/requests">Product Requests</a><a href="#/status">Order Status</a><a href="#/about">About</a></nav>
    <div class="icons"><a class="ibtn" href="#/wishlist" aria-label="Saved items">${ic('heart', 20)}<span class="n" id="wn" hidden></span></a><a class="ibtn" href="#/cart" aria-label="Cart">${ic('cart', 20)}<span class="n" id="cn" hidden></span></a><button type="button" class="askbtn" data-open-ai aria-haspopup="dialog">${ic('bot', 16)} Ask AI</button></div></div></header>
    <main id="main" tabindex="-1"><div class="wrap" id="page"></div></main>
    <footer><div class="wrap"><div class="fgrid"><div><a class="logo small" href="#/"><span class="logobox">${ic('logo', 16)}</span><span>Isaiah<b>3D</b></span></a><p class="muted fabout">${esc(S.settings.tagline)}</p></div>
    <div><h4>Shop</h4><a href="#/shop">All Products</a><a href="#/studio">Design Studio</a><a href="#/custom">Custom Prints</a><a href="#/requests">Product Requests</a><a href="#/status">Order Status</a></div>
    <div><h4>Help &amp; Policies</h4><a href="#/info/how-it-works">How Isaiah 3D Works</a><a href="#/info/what-can-i-print">What Can I Print?</a><a href="#/info/ordering">Ordering</a><a href="#/info/payment">Payment &amp; Pickup</a><a href="#/info/privacy">Privacy</a><a href="#/info/cancellation">Refunds &amp; Cancellations</a></div>
    <div><h4>Good to know</h4><span>No account needed to order</span><span>No online payments — pay in person</span><span>No AI fees, ever</span><span>New orders: Mon–Sat (closed Sun)</span></div></div>
    <p class="fcopy">© ${new Date().getFullYear()} Isaiah 3D. Printed layer by layer with care. <a href="#/admin">Admin</a></p></div></footer>
    <button class="ai-fab" data-open-ai aria-haspopup="dialog" aria-label="Ask AI">${ic('bot', 24)}</button>
    <section class="ai-panel" id="aip" role="dialog" aria-label="Isaiah 3D AI assistant"><div class="ai-head"><span>✨ AI Assistant</span><span><a href="#/assistant" class="small">Full page</a> <button class="btn sm" data-close-ai aria-label="Close assistant">✕</button></span></div><div class="chat" id="aichat" aria-live="polite"></div><form class="ai-form" id="aiform"><label class="sr" for="aiq">Message</label><input id="aiq" placeholder="Ask about models, colors, prices…" autocomplete="off"><button class="btn primary" aria-label="Send">Send</button></form></section>`;
  renderNotices(); updateCounts();
  initChat($('#aichat'), $('#aiform'), $('#aiq'));
}
function renderNotices() {
  const st = S.state; let h = '';
  for (const a of S.announcements) h += `<div class="notice ${esc(a.level)}" role="status"><span>${ic('megaphone', 16)} ${esc(a.text)}</span><button type="button" class="nx" aria-label="Dismiss">${ic('x', 16)}</button></div>`;
  if (st.shutdown) h += `<div class="notice alert" role="alert"><b>New orders are paused.</b> ${esc(st.shutdownMessage)}</div>`;
  else if (!st.canOrder) h += `<div class="notice warn" role="status">${esc(st.reason)}</div>`;
  if (st.paused) h += `<div class="notice warn" role="status"><b>Temporary pause:</b> ${esc(st.pauseMessage)}</div>`;
  $('#notices').innerHTML = h; $$('#notices .nx').forEach((b) => b.addEventListener('click', () => b.closest('.notice').remove()));
}
function updateCounts() {
  const c = cart.reduce((a, i) => a + i.qty, 0); const cn = $('#cn'), wn = $('#wn');
  if (cn) { cn.hidden = !c; cn.textContent = c; } if (wn) { wn.hidden = !wish.length; wn.textContent = wish.length; }
}

/* ---------------- shared bits ---------------- */
const stars = (r) => `<span class="stars" aria-label="${r} out of 5 stars">${'★'.repeat(Math.round(r))}${'☆'.repeat(5 - Math.round(r))}</span>`;
const badgeCls = (b) => b.replace(/\s+/g, '-');
function art(p, big = false) {
  const col = p.colors?.find((c) => c.available) || p.colors?.[0]; const lift = (h) => { const n = parseInt(h.replace('#', ''), 16) || 0; const r = n >> 16, g = (n >> 8) & 255, b = n & 255; if (0.3 * r + 0.59 * g + 0.11 * b > 70) return h.replace('#', ''); const m = (v) => Math.round(v * 0.45 + 140 * 0.55).toString(16).padStart(2, '0'); return m(r) + m(g) + m(b); }; if (p.slug) return `<img class="artimg" loading="${big ? 'eager' : 'lazy'}" decoding="async" src="/api/art/${esc(p.slug)}.png?c=${esc(lift(col?.hex || '#2f6bff'))}" alt="${esc(p.name)}">`;
  return silhouette(p.preview, col?.hex || '#2f6bff', 'c' + p.id + (big ? 'b' : ''));
}
function card(p) {
  const av = (p.colors || []).filter((c) => c.available); const saved = wish.includes(p.id);
  const label = p.availability === 'coming_soon' ? 'Coming soon' : p.availability === 'out_of_stock' ? 'Out of stock' : p.availability === 'low_stock' ? 'Low stock' : p.availability === 'made_to_order' ? 'Made to order' : 'In stock';
  return `<article class="card"><div class="badges">${p.badges.map((b) => `<span class="badge ${badgeCls(b)}">${esc(b)}</span>`).join('')}${p.sale_cents != null ? `<span class="badge Sale">🏷 ${esc(p.sale_label)}</span>` : ''}</div>
  <button class="fav" data-fav="${p.id}" aria-pressed="${saved}" aria-label="${saved ? 'Remove' : 'Save'} ${esc(p.name)} ${saved ? 'from' : 'to'} saved items">${saved ? '♥' : '♡'}</button>
  <a class="card-media" href="#/product/${esc(p.slug)}" aria-label="View ${esc(p.name)}" tabindex="-1">${p.images?.[0] ? `<img loading="lazy" decoding="async" src="${esc(p.images[0])}" alt="${esc(p.name)}">` : art(p)}</a>
  <div class="card-body"><h3><a href="#/product/${esc(p.slug)}">${esc(p.name)}</a></h3>
  <div>${p.rating_count ? stars(p.rating) + ` <span class="small muted">(${p.rating_count})</span>` : ''}</div>
  <div class="row"><span class="price">${p.sale_cents != null ? `${money(p.sale_cents)} <s class="muted small">${money(p.price_cents)}</s>` : money(p.price_cents)}</span><span class="small muted">${label}</span></div>
  <div class="dots" aria-label="Available colors">${av.slice(0, 7).map((c) => `<span class="dot" title="${esc(c.name)}" style="background:${esc(c.hex)}"></span>`).join('')}${av.length > 7 ? `<span class="small muted">+${av.length - 7}</span>` : ''}${!av.length && p.colors?.length ? '<span class="small muted">No colors in stock</span>' : ''}</div></div></article>`;
}
const section = (title, items, link) => items?.length ? `<section class="block"><div class="head"><h2>${title}</h2>${link ? `<a href="${link}">See all →</a>` : ''}</div><div class="grid">${items.map(card).join('')}</div></section>` : '';
function bundleCard(b) {
  return `<article class="panel"><span class="badge">Bundle</span><h3 style="margin-top:8px">${esc(b.name)}</h3><p class="muted">${esc(b.description)}</p><div class="row">${b.products.map((p) => `<div style="width:64px">${art(p)}</div>`).join('')}</div>
  <p><span class="price">${money(b.price_cents)}</span> <s class="muted">${money(b.full_cents)}</s> <span class="pill ok">Save ${money(b.save_cents)}</span></p>
  <button class="btn primary" data-bundle="${b.id}" ${b.orderable ? '' : 'disabled'}>${b.orderable ? 'Add bundle to cart' : 'Unavailable right now'}</button></article>`;
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-fav],[data-bundle],[data-open-ai],[data-close-ai],[data-focus-search]'); if (!t) return;
  if (t.dataset.fav) { const id = +t.dataset.fav; wish = wish.includes(id) ? wish.filter((x) => x !== id) : [...wish, id]; saveWish(); $$(`[data-fav="${id}"]`).forEach((b) => { const on = wish.includes(id); b.setAttribute('aria-pressed', on); b.textContent = on ? '♥' : '♡'; }); if (parseHash().path === '/wishlist') route(); }
  if (t.dataset.bundle) { const id = +t.dataset.bundle; const ex = cart.find((i) => i.bundle_id === id); const b = window.__bundles?.find((x) => x.id === id); if (ex) ex.qty++; else cart.push({ type: 'bundle', bundle_id: id, name: b?.name || 'Bundle', price_cents: b?.price_cents || 0, qty: 1, color: 'Best available' }); saveCart(); toast('Bundle added to your cart'); }
  if (t.hasAttribute('data-open-ai')) openAI();
  if (t.hasAttribute('data-close-ai')) $('#aip').classList.remove('open');
  if (t.hasAttribute('data-focus-search')) setTimeout(() => $('#hq')?.focus(), 50);
});

/* ---------------- printer intro ---------------- */
function drawParts(ctx, parts, sc, ox, oy, upTo, color) {
  ctx.save(); ctx.beginPath(); ctx.rect(ox - 400, oy - upTo * sc, 800, upTo * sc + 2); ctx.clip();
  ctx.fillStyle = color; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1;
  for (const [t, x, y, , a, b] of parts) { ctx.beginPath(); const cx = ox + x * sc, cy = oy - y * sc;
    if (t === 's') ctx.ellipse(cx, cy, a * sc, b * sc, 0, 0, 7); else if (t === 'b') ctx.rect(cx - a * sc / 2, cy - b * sc / 2, a * sc, b * sc); else if (t === 'c') ctx.rect(cx - a * sc, cy - b * sc / 2, a * 2 * sc, b * sc); else { ctx.moveTo(cx - a * sc, cy + b * sc / 2); ctx.lineTo(cx + a * sc, cy + b * sc / 2); ctx.lineTo(cx, cy - b * sc / 2); ctx.closePath(); }
    ctx.fill(); ctx.stroke(); }
  ctx.restore();
}
function runIntro(items) {
  return new Promise((done) => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || safeSessionGet('i3d_intro')) return done();
    safeSessionSet('i3d_intro', '1');
    const el = document.createElement('div'); el.className = 'printer-intro'; el.setAttribute('role', 'status');
    el.innerHTML = '<div><canvas width="700" height="500" aria-label="A 3D printer printing models from the store"></canvas><div class="bar2"><i></i></div><p class="muted" id="pl">Warming up the printer…</p><button class="btn sm" id="skip">Skip</button></div>'; document.body.append(el);
    const cv = $('canvas', el), ctx = cv.getContext('2d'); const list = (items.length ? items : [{ name: 'Isaiah 3D', preview: [['s', 0, 30, 0, 24, 24, 20]] }]).slice(0, 3);
    const per = 1500, total = per * list.length + 400, t0 = performance.now(); let fin = false;
    const end = () => { if (fin) return; fin = true; el.classList.add('out'); setTimeout(() => el.remove(), 600); done(); };
    $('#skip', el).onclick = end;
    const colors = ['#2f6bff', '#7a5cff', '#35d6ff'];
    (function frame(now) {
      if (fin) return; const t = now - t0; if (t > total) return end();
      ctx.clearRect(0, 0, 700, 500);
      const g = ctx.createLinearGradient(0, 0, 0, 500); g.addColorStop(0, '#0a1a44'); g.addColorStop(1, '#060e26'); ctx.fillStyle = g; ctx.fillRect(0, 0, 700, 500);
      ctx.strokeStyle = '#35d6ff'; ctx.shadowColor = '#35d6ff'; ctx.shadowBlur = 12; ctx.lineWidth = 6; ctx.strokeRect(120, 50, 460, 380);
      ctx.shadowBlur = 0; ctx.fillStyle = '#12224b'; ctx.fillRect(120, 400, 460, 30); ctx.fillStyle = '#35d6ff'; ctx.fillRect(120, 398, 460, 3);
      const idx = Math.min(list.length - 1, Math.floor(t / per)); const p = list[idx]; const local = Math.min(1, ((t % per) / per) * 1.15);
      const parts = p.preview || []; let top = 1, wid = 1; for (const [tp, , y, , , b] of parts) top = Math.max(top, y + (tp === 's' ? b : b / 2)); for (const [, x, , , a] of parts) wid = Math.max(wid, Math.abs(x) + a);
      const sc = Math.min(300 / top, 200 / wid); const h = top * local;
      drawParts(ctx, parts, sc, 350, 398, h, colors[idx % 3]);
      const ny = 398 - h * sc - 14; ctx.fillStyle = '#7a5cff'; ctx.fillRect(122, ny - 6, 456, 10);
      const nx = 350 + Math.sin(t / 90) * wid * sc * 0.85; ctx.fillStyle = '#e8f0ff'; ctx.fillRect(nx - 14, ny - 14, 28, 18); ctx.beginPath(); ctx.moveTo(nx - 6, ny + 4); ctx.lineTo(nx + 6, ny + 4); ctx.lineTo(nx, ny + 14); ctx.fill();
      ctx.strokeStyle = '#35d6ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(nx, ny + 14); ctx.lineTo(nx, 398 - h * sc); ctx.stroke();
      { const bar = $('.bar2 i', el), pl = $('#pl', el); if (!bar || !pl || !el.isConnected) return; bar.style.width = Math.min(100, (t / total) * 100) + '%'; pl.textContent = `Printing: ${p.name}`; }
      requestAnimationFrame(frame);
    })(performance.now());
  });
}

/* ---------------- pages ---------------- */
async function home(page) {
  const d = await api('/home'); window.__bundles = d.bundles;
  if (!safeSessionGet('i3d_intro')) runIntro(d.printing || []);
  const feat = d.featured[0] || d.popular[0];
  page.innerHTML = `<div class="hero"><div class="hero-copy"><span class="pill2">${ic('layers', 14)} Real printed models, made to order</span><h1>3D-printed models, <span>printed for you</span> — layer by layer.</h1>
  <p class="lead">${esc(S.settings.tagline)} Shop real printed dragons, organizers, lamps and more — or design your own with AI and we'll print it. No account needed, and you pay in person at pickup.</p>
  <form class="search2 big" id="hero-search" role="search">${ic('search', 18)}<label class="sr" for="hs">Search products</label><input id="hs" type="search" placeholder="Search models — try “articulated dragon”"><button class="btn primary">Search</button></form>
  <div class="row" style="margin-top:18px"><a class="btn tint" href="#/studio">${ic('pen', 16)} Design your own with AI</a><button type="button" class="btn ghost" data-open-ai>${ic('bot', 16)} Ask the AI assistant</button></div>
  <section class="panel language-panel" aria-label="Language settings" style="margin-top:18px;max-width:520px"><div class="row" style="align-items:center;gap:12px"><span class="tile">${ic('globe',20)}</span><div style="flex:1"><b>Choose your language</b><p class="small muted" style="margin:3px 0 0">Use this language for assistant messages, voice input and spoken replies.</p></div></div><label for="site-language" class="small">Assistant language</label><select id="site-language" style="width:100%;margin-top:6px"><option value="en-US">English</option><option value="es-ES">Español — Spanish</option><option value="fr-FR">Français — French</option><option value="de-DE">Deutsch — German</option><option value="it-IT">Italiano — Italian</option><option value="pt-BR">Português — Portuguese</option><option value="ja-JP">日本語 — Japanese</option><option value="zh-CN">中文 — Chinese</option><option value="nl-NL">Nederlands — Dutch</option><option value="hi-IN">हिन्दी — Hindi</option><option value="ar-SA">العربية — Arabic</option><option value="ko-KR">한국어 — Korean</option><option value="ru-RU">Русский — Russian</option><option value="pl-PL">Polski — Polish</option><option value="uk-UA">Українська — Ukrainian</option><option value="tr-TR">Türkçe — Turkish</option><option value="el-GR">Ελληνικά — Greek</option><option value="sv-SE">Svenska — Swedish</option><option value="da-DK">Dansk — Danish</option><option value="nb-NO">Norsk — Norwegian</option><option value="fi-FI">Suomi — Finnish</option><option value="cs-CZ">Čeština — Czech</option><option value="ro-RO">Română — Romanian</option><option value="hu-HU">Magyar — Hungarian</option><option value="th-TH">ไทย — Thai</option><option value="vi-VN">Tiếng Việt — Vietnamese</option><option value="id-ID">Bahasa Indonesia — Indonesian</option><option value="ms-MY">Bahasa Melayu — Malay</option><option value="fil-PH">Filipino</option><option value="bn-BD">বাংলা — Bengali</option><option value="ur-PK">اردو — Urdu</option><option value="fa-IR">فارسی — Persian</option><option value="he-IL">עברית — Hebrew</option><option value="sw-KE">Kiswahili — Swahili</option><option value="ta-IN">தமிழ் — Tamil</option><option value="te-IN">తెలుగు — Telugu</option><option value="mr-IN">मराठी — Marathi</option></select><p class="small muted" id="language-status" aria-live="polite">Language choice is saved on this device.</p></section></div>
  <div class="hero-frame"><div class="hero-img">${feat ? (feat.images?.[0] ? `<img src="${esc(feat.images[0])}" alt="${esc(feat.name)}">` : art(feat, true)) : ''}</div><div class="hero-cap"><b>Made to order</b><span>Printed with real filament, checked by hand</span></div></div></div>
  <section class="trust" aria-label="Why shop here">${[['printer', 'Printed just for you', 'Made to order in the color you pick'], ['bot', 'Free AI help', 'Design and ask questions at no extra cost'], ['layers', 'Pay at pickup', 'No account and no online payment'], ['pen', 'Checked by hand', 'Every print is inspected before pickup']].map(([i, t, d]) => `<div class="trust-i"><span class="trust-ic">${ic(i, 20)}</span><div><b>${t}</b><span>${d}</span></div></div>`).join('')}</section>
  <section class="block"><div class="head"><h2>Shop by category</h2><a href="#/categories">All categories →</a></div><div class="cats">${S.categories.filter((c) => c.n).map((c) => `<a class="cat" href="#/shop?category=${esc(c.slug)}">${esc(c.name)}<small>${c.n} ${c.n === 1 ? 'model' : 'models'}</small></a>`).join('')}</div></section>
  ${section('Featured', d.featured, '#/shop')}${section('Popular right now', d.popular.slice(0, 4), '#/shop?sort=popular')}${section('New arrivals', d.fresh.slice(0, 4), '#/shop?sort=new')}
  ${d.limited.length ? section('Limited releases', d.limited, '#/shop?status=limited') : ''}${section('Coming soon', d.coming, '#/shop?status=coming_soon')}
  <section class="block how"><div class="head"><h2>How it works</h2><a href="#/info/how-it-works">Learn more →</a></div><div class="steps3">${[['1', 'Pick or design', 'Choose a ready-made model, or describe your idea in the Design Studio.'], ['2', 'Choose your options', 'Select a color we really have in stock and a print quality.'], ['3', 'Order as a guest', 'No account needed. We print it and let you know when it is ready.'], ['4', 'Pay at pickup', 'Pick it up in person and pay then. Simple.']].map(([n, t, d]) => `<div class="step3"><span class="n">${n}</span><h3>${t}</h3><p>${d}</p></div>`).join('')}</div></section>
  ${d.bundles.length ? `<section class="block"><div class="head"><h2>Bundles</h2><span class="muted">Several prints, one price</span></div><div class="grid two">${d.bundles.map(bundleCard).join('')}</div></section>` : ''}
  ${d.prints.length ? `<section class="block"><div class="head"><h2>Recently printed</h2><span class="muted">Real photos from the print bed</span></div><div class="grid">${d.prints.map((p) => `<figure class="panel" style="margin:0;padding:10px"><img loading="lazy" src="${esc(p.image)}" alt="${esc(p.caption || p.name || 'A printed model')}" style="border-radius:10px;aspect-ratio:1;object-fit:cover;width:100%"><figcaption class="small muted" style="margin-top:6px">${p.slug ? `<a href="#/product/${esc(p.slug)}">${esc(p.name)}</a>` : esc(p.caption)}</figcaption></figure>`).join('')}</div></section>` : ''}
  <section class="block"><div class="grid two bigcards"><div class="panel fcard"><span class="tile">${ic('sparkles', 20)}</span><h2>Design Studio</h2><p class="muted">Say “make me a small articulated dragon under 50 grams of blue filament.” The AI designs it, previews it in 3D, checks that it can actually be printed, estimates the filament and price — then we print it for you. No AI fee.</p><a class="btn primary" href="#/studio">Open Design Studio</a></div>
  <div class="panel fcard"><span class="tile">${ic('bot', 20)}</span><h2>AI Shopping Assistant</h2><p class="muted">Ask anything: “find a small blue dragon under $15”, “what colors do you have?”, “how long does the octopus take to print?” The assistant knows the live catalog and today's filament colors.</p><a class="btn outline" href="#/assistant">Chat with the assistant</a></div></div></section>
  ${section('You might also like', d.recommended)}`;
  const languageSelect = $('#site-language'); if (languageSelect) { let saved='en-US'; try { saved=localStorage.getItem('i3d_language') || 'en-US'; } catch {} languageSelect.value=saved; languageSelect.addEventListener('change', () => { try { localStorage.setItem('i3d_language', languageSelect.value); } catch {} const status=$('#language-status'); if(status) status.textContent='Saved. Voice input and spoken replies will use '+languageSelect.options[languageSelect.selectedIndex].text+'.'; }); }
  $('#hero-search').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#hs').value.trim(); location.hash = '#/shop?q=' + encodeURIComponent(v); });
}

async function shop(page, _s, q) {
  const params = new URLSearchParams({ ...q, limit: 24 }); const d = await api('/products?' + params);
  const cur = (k) => q[k] || '';
  const colorNames = window.__allColors || (window.__allColors = [...new Set((await api('/products?limit=48')).items.flatMap((p) => (p.colors || []).map((c) => c.name)))].sort());
  page.innerHTML = `<div class="shophead"><div><h1>${q.q ? `Results for “${esc(q.q)}”` : 'Shop all models'}</h1><p class="muted" aria-live="polite">${d.total} model${d.total === 1 ? '' : 's'}</p></div>
  <form class="search2" id="topsearch" role="search">${ic('search', 16)}<label class="sr" for="fq">Search the store</label><input id="fq" type="search" placeholder="Search the store…" value="${esc(cur('q'))}"></form></div>
  <div class="shopgrid"><form class="panel filters" id="filters"><h3>${ic('sliders', 16)} Filters</h3>
  <label for="fc">Category</label><select id="fc"><option value="">All categories</option>${S.categories.map((c) => `<option value="${esc(c.slug)}" ${cur('category') === c.slug ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
  <label for="fcol">Color</label><select id="fcol"><option value="">Any color</option>${colorNames.map((n) => `<option ${cur('color') === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
  <label for="fa">Availability</label><select id="fa"><option value="">Everything</option><option value="in_stock" ${cur('availability') === 'in_stock' ? 'selected' : ''}>Orderable now</option></select>
  <label>Price ($)</label><div class="pr"><input id="pmin" type="number" min="0" placeholder="Min" value="${esc(cur('min'))}" aria-label="Minimum price"><span>to</span><input id="pmax" type="number" min="0" placeholder="Any" value="${esc(cur('max'))}" aria-label="Maximum price"></div>
  <label for="ft">Show</label><select id="ft">${[['', 'Everything'], ['limited', 'Limited releases'], ['coming_soon', 'Coming soon'], ['custom', 'Custom models']].map(([v, l]) => `<option value="${v}" ${cur('status') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <label for="fs">Sort by</label><select id="fs">${[['popular', 'Popular'], ['new', 'Newest'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['rating', 'Top rated'], ['name', 'Name']].map(([v, l]) => `<option value="${v}" ${(cur('sort') || 'popular') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></form>
  <div>${d.items.length ? `<div class="grid">${d.items.map(card).join('')}</div>` : `<div class="panel center"><h2>No matches</h2><p class="muted">We don't have that yet. Try the AI assistant, design it yourself, or request it.</p><div class="row" style="justify-content:center"><button class="btn primary" data-open-ai>Ask the AI</button><a class="btn" href="#/studio?prompt=${encodeURIComponent(q.q || '')}">Design it</a><a class="btn" href="#/requests">Request it</a></div></div>`}</div></div>`;
  const go = () => { const p = new URLSearchParams(); const set = (k, v) => v && p.set(k, v); set('q', $('#fq').value.trim()); set('category', $('#fc').value); set('sort', $('#fs').value); set('status', $('#ft').value); set('color', $('#fcol').value); set('min', $('#pmin').value); set('max', $('#pmax').value); set('availability', $('#fa').value); window.__keepScroll = true; location.hash = '#/shop?' + p; setTimeout(() => (window.__keepScroll = false), 300); };
  $('#filters').addEventListener('submit', (e) => { e.preventDefault(); go(); }); $('#topsearch').addEventListener('submit', (e) => { e.preventDefault(); go(); }); $$('#filters select,#pmin,#pmax').forEach((x) => x.addEventListener('change', go));
}
async function categories(page) {
  page.innerHTML = `<h1>Categories</h1><div class="cats">${S.categories.map((c) => `<a class="cat" href="#/shop?category=${esc(c.slug)}">${esc(c.name)}<small>${esc(c.description)} · ${c.n} models</small></a>`).join('') || '<p class="muted">No categories yet.</p>'}</div>`;
}

async function product(page, [slug]) {
  const p = await api('/products/' + encodeURIComponent(slug)); const av = p.colors.filter((c) => c.available);
  document.title = `${p.name} | ${S.settings.store_name}`;
  let sel;
  const QL = { fast: ['Fast', 'Quicker, a bit rougher'], standard: ['Standard', 'Balanced'], high: ['High Quality', 'Finer detail, slower'] };
  const qmult = { fast: 0.9, standard: 1, high: 1.25 };
  const unit = () => Math.ceil((p.price_cents * (qmult[sel.quality] || 1)) / 25) * 25;
  const priceHtml = () => { const u = unit(); if (p.sale_cents == null) return money(u); const sv = Math.max(0, Math.round(u * (p.sale_cents / p.price_cents))); return `${money(sv)} <s class="muted" style="font-size:1.1rem">${money(u)}</s> <span class="pill ok">${esc(p.sale_label)}</span>`; };
  const media = [...p.images.map((u) => ({ t: 'img', u })), ...p.printed.map((x) => ({ t: 'img', u: x.image, cap: 'Real printed example' })), ...p.videos.map((u) => ({ t: 'vid', u }))];
  const has3d = !!(p.show_model && p.model_file);
  sel = { color: av[0]?.name || '', quality: p.qualities.includes('standard') ? 'standard' : p.qualities[0], qty: 1, tab: media.length ? 'img0' : has3d ? '3d' : 'none' };
  const stock = p.made_to_order ? 'Made to order' : p.stock != null ? `${p.stock} in stock` : '';
  const colorsHtml = p.colors.length ? `<label id="cl" class="cap">${ic('palette', 14)} Color (live filament stock)${sel.color ? ' — <b id="cn2">' + esc(sel.color) + '</b>' : ''}</label><div class="swatches" role="radiogroup" aria-labelledby="cl">${p.colors.map((c) => `<button type="button" class="sw ${c.available ? '' : 'out'}" role="radio" aria-checked="${c.name === sel.color}" data-color="${esc(c.name)}" ${c.available ? '' : 'disabled'}><span class="dot" style="background:${esc(c.hex)}"></span>${esc(c.name)}${c.available ? (c.low ? ' <small class="muted">· low</small>' : '') : ' <small>Out</small>'}</button>`).join('')}</div>${av.length ? '' : '<p class="err">No colors are in stock right now.</p>'}` : '';
  const qualityHtml = p.qualities.length > 1 ? `<label id="ql" class="cap">Print quality</label><div class="seg" role="radiogroup" aria-labelledby="ql">${p.qualities.map((k) => `<button type="button" role="radio" aria-checked="${k === sel.quality}" data-q="${k}">${QL[k][0]}</button>`).join('')}</div><p class="hint">Higher quality looks better but takes more time and filament.</p>` : '';
  const cap1 = (t) => String(t || '').charAt(0).toUpperCase() + String(t || '').slice(1);
  page.innerHTML = `<nav class="small muted" aria-label="Breadcrumb"><a href="#/shop">Shop</a> › ${p.category ? `<a href="#/shop?category=${esc(p.category.slug)}">${esc(p.category.name)}</a> › ` : ''}${esc(p.name)}</nav>
  <div class="cols pcols" style="margin-top:12px"><div><div class="mtabs" role="tablist">${media.length ? '<button type="button" data-mt="img" class="on">Photos &amp; Videos</button>' : ''}${has3d ? '<button type="button" data-mt="3d">3D Preview</button>' : ''}</div><div class="viewer" id="media" style="position:relative"></div><div class="thumbs" id="thumbs" role="group" aria-label="Product media"></div>
  <p class="small muted" id="mcap"></p></div>
  <div><div class="badges" style="position:static;max-width:none;margin-bottom:8px">${p.badges.map((b) => `<span class="badge ${badgeCls(b)}">${esc(b)}</span>`).join('')}</div><h1>${esc(p.name)}</h1>
  <p>${p.rating_count ? stars(p.rating) + ` <a href="#reviews">${p.rating} · ${p.rating_count} review${p.rating_count > 1 ? 's' : ''}</a>` : '<span class="muted">No reviews yet</span>'}</p>
  <p class="price" style="font-size:2rem" id="pp">${priceHtml()}</p><p class="small muted">${esc(stock)}${p.limited && p.stock != null ? ` · Limited release: only ${p.stock} left` : ''}</p>
  <p>${esc(p.description)}</p>
  ${p.availability === 'coming_soon' ? `<div class="callout">This model is coming soon${p.release_date ? ` (expected ${esc(fmtDate(p.release_date))})` : ''}. You can save it and check back.</div>` : ''}
  ${colorsHtml}${qualityHtml}
  <div class="buyrow">${p.orderable ? `<div class="qtybar"><button type="button" id="qm" aria-label="Decrease quantity">−</button><input id="qty" type="number" min="1" max="20" value="1" inputmode="numeric" aria-label="Quantity"><button type="button" id="qp" aria-label="Increase quantity">+</button></div><button class="btn primary big" id="add" ${S.state.canOrder ? '' : 'disabled'}>Add to cart</button><button class="btn big" id="buy" ${S.state.canOrder ? '' : 'disabled'}>Order now</button>` : `<div class="qtybar off"><button type="button" disabled>−</button><span>1</span><button type="button" disabled>+</button></div><button class="btn oos big" disabled>${p.availability === 'coming_soon' ? 'Coming soon' : p.availability === 'out_of_stock' ? 'Out of stock' : 'Not available'}</button>`}<button type="button" class="btn iconbtn" id="share" aria-label="Share this product">${ic('share', 18)}</button></div>
  ${p.orderable ? (S.state.canOrder ? '' : `<p class="hint">${esc(S.state.reason)}</p>`) : `<form class="notify" id="notify">${ic('bell', 16)}<input id="nem" type="email" required maxlength="120" placeholder="Email me when available" aria-label="Email me when available"><button class="btn tint sm">Notify me</button></form><p class="err" id="nerr" role="alert"></p><div class="row" style="margin-top:10px"><a class="btn sm" href="#/studio?prompt=${encodeURIComponent(p.name)}">Design something similar</a></div>`}
  <div class="panel specgrid"><div><span>${ic('ruler', 15)} Size</span><b>${esc(p.dims || '—')}</b></div><div><span>${ic('weight', 15)} Weight</span><b>${p.weight_g ? '~' + p.weight_g + ' g' : '—'}</b></div><div><span>${ic('clock', 15)} Print time</span><b>${p.print_min ? '~' + mins(p.print_min) : '—'}</b></div><div><span>${ic('layers', 15)} Filament</span><b>${p.filament_g ? '~' + p.filament_g + ' g of ' + esc(p.material) : '—'}</b></div><div><span>${ic('palette', 15)} Material</span><b>${esc(p.material)}${p.compat_materials ? ` <small class="muted">(also ${esc(p.compat_materials)})</small>` : ''}</b></div><div><span>${ic('layers', 15)} Detail</span><b>${esc(cap1(p.detail))}</b></div></div>
  <div class="panel qrbox"><img src="/api/products/${esc(p.slug)}/qr.svg" alt="QR code for this product page" width="78" height="78"><div><b>${ic('qr', 14)} Scan or share</b><p class="small muted">Anyone can open this public product page.</p><a class="small" href="/api/products/${esc(p.slug)}/qr.svg" download="${esc(p.slug)}-qr.svg">${ic('download', 13)} Download QR</a></div></div>
  <div class="row" style="margin-top:14px"><button class="btn sm" data-fav="${p.id}" aria-pressed="${wish.includes(p.id)}">${wish.includes(p.id) ? '♥ Saved' : '♡ Save'}</button><button class="btn sm" id="askai">${ic('bot', 14)} Ask AI about this</button>${has3d ? `<a class="btn sm" href="/api/products/${esc(p.slug)}/model.stl" download>${ic('download', 14)} Free 3D model (STL)</a>` : ''}</div>
  <p class="small muted" style="margin-top:14px">💳 No online payment. You pay in person at pickup. <a href="#/info/payment">Details</a></p></div></div>
  ${p.printed.length ? `<section class="block"><h2>Real printed examples</h2><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">${p.printed.map((x) => `<img loading="lazy" src="${esc(x.image)}" alt="${esc(x.caption || 'Printed example of ' + p.name)}" style="border-radius:14px;aspect-ratio:1;object-fit:cover;width:100%">`).join('')}</div></section>` : ''}
  <section class="block" id="reviews"><div class="head"><h2>Reviews</h2></div><div class="cols"><div>${p.reviews.length ? p.reviews.map((r) => `<div class="review"><div>${stars(r.rating)} <b>${esc(r.name)}</b> ${r.verified ? '<span class="pill ok">✓ Verified Purchase</span>' : ''}</div><p>${esc(r.body)}</p>${r.image ? `<img loading="lazy" src="${esc(r.image)}" alt="Customer photo from ${esc(r.name)}">` : ''}${r.video ? `<video controls preload="none" src="${esc(r.video)}" style="max-width:320px"></video>` : ''}</div>`).join('') : '<p class="muted">No reviews yet. Be the first!</p>'}</div>
  <form class="panel" id="rform"><h3>Write a review</h3><label for="rn">Name (first name or nickname)</label><input id="rn" maxlength="30"><label for="rr">Rating</label><select id="rr"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select><label for="rb">Your review</label><textarea id="rb" required maxlength="1000"></textarea><label for="rp">Photo of your print (optional)</label><input id="rp" type="file" accept="image/png,image/jpeg,image/webp"><details><summary class="small muted" style="cursor:pointer;margin-top:8px">Add order number for “Verified Purchase”</summary><label for="ro">Order number</label><input id="ro" placeholder="ISA-2026-00001"><label for="re">Order email</label><input id="re" type="email"></details><p class="hint">Reviews are checked before they appear. We never show your email.</p><p class="err" id="rerr"></p><button class="btn primary">Submit review</button></form></div></section>
  <section class="block"><div class="panel aibox"><h2>${ic('msgplus', 20)} Ask the AI about this product</h2><p class="muted">Get answers about this model, colors, and whether it's right for you.</p><div class="panel chatcard inner"><div class="chathead"><span class="tile">${ic('bot', 18)}</span><div><b>Isaiah 3D Assistant</b><small>Shopping + 3D model help</small></div></div><div class="chat" id="pchat" aria-live="polite"></div><form class="ai-form" id="pform"><label class="sr" for="pq2">Message</label><input id="pq2" placeholder="Ask about ${esc(p.name)}…" autocomplete="off"><button class="sendbtn" aria-label="Send">${ic('send', 18)}</button></form></div></div></section>
  ${section('Related models', p.related)}`;
  initChat($('#pchat'), $('#pform'), $('#pq2'), { hist: [], ctx: () => ({ product_slug: p.slug }), greet: `Hi! I'm the Isaiah 3D assistant. Ask me anything about ${p.name} — colors, print time, size, or whether it's right for you.` });
  // media panel
  const mediaEl = $('#media'); let mv = null;
  const showMedia = async (k) => {
    sel.tab = k; if (mv) { mv.destroy(); mv = null; viewer = null; }
    $$('#thumbs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === k)); $$('.mtabs button').forEach((b) => b.classList.toggle('on', (b.dataset.mt === '3d') === (k === '3d')));
    if (k === '3d' && has3d) { mv = await (await import('./viewer.js')).mountViewer(mediaEl, p.preview, { color: p.colors.find((c) => c.name === sel.color)?.hex || av[0]?.hex || '#2f6bff', meshUrl: `/api/products/${p.slug}/preview.bin` }); viewer = mv; $('#mcap').textContent = 'Drag to rotate · scroll to zoom. This is a computer preview, not a photograph of a finished print.'; }
    else if (k === 'none') { mediaEl.innerHTML = '<div class="panel center" style="margin:0"><p class="muted">No photos or videos have been added for this item yet.</p></div>'; $('#mcap').textContent = ''; }
    else { const m = media[+k.slice(3)]; mediaEl.innerHTML = m.t === 'img' ? `<img src="${esc(m.u)}" alt="${esc(m.cap || p.name)}" style="width:100%;height:100%;object-fit:cover">` : `<video controls src="${esc(m.u)}" style="width:100%;height:100%"></video>`; $('#mcap').textContent = m.cap || ''; }
  };
  $('#thumbs').innerHTML = media.map((m, i) => `<button type="button" data-k="img${i}" aria-label="Show ${m.cap || (m.t === 'vid' ? 'video' : 'photo')} ${i + 1}">${m.t === 'img' ? `<img loading="lazy" src="${esc(m.u)}" alt="">` : '▶'}</button>`).join('') + (has3d ? `<button type="button" data-k="3d" aria-label="Show 3D preview">3D</button>` : '');
  $('#thumbs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) showMedia(b.dataset.k); });
  showMedia(sel.tab);
  $$('.mtabs button').forEach((b) => b.addEventListener('click', () => showMedia(b.dataset.mt === '3d' || !media.length ? '3d' : 'img0')));
  $('#qm')?.addEventListener('click', () => { const i = $('#qty'); i.value = Math.max(1, (parseInt(i.value) || 1) - 1); }); $('#qp')?.addEventListener('click', () => { const i = $('#qty'); i.value = Math.min(20, (parseInt(i.value) || 1) + 1); });
  $('#notify')?.addEventListener('submit', async (e) => { e.preventDefault(); $('#nerr').textContent = ''; try { await api('/requests', { body: { title: 'Restock alert: ' + p.name, body: 'Please email me when this is available again.', link: '', contact: $('#nem').value } }); toast("Thanks! We'll email you."); e.target.reset(); } catch (er) { $('#nerr').textContent = er.message; } });
  const refresh = () => { $('#pp').innerHTML = priceHtml(); if ($('#cn2')) $('#cn2').textContent = sel.color; $$('[data-color]').forEach((b) => b.setAttribute('aria-checked', b.dataset.color === sel.color)); $$('[data-q]').forEach((b) => b.setAttribute('aria-checked', b.dataset.q === sel.quality)); const hex = p.colors.find((c) => c.name === sel.color)?.hex; if (hex && mv) mv.setColor(hex); };
  page.addEventListener('click', (e) => { const c = e.target.closest('[data-color]'); if (c) { sel.color = c.dataset.color; refresh(); } const qq = e.target.closest('[data-q]'); if (qq) { sel.quality = qq.dataset.q; refresh(); } });
  const addIt = () => {
    if (p.colors.length && !sel.color) { toast('Please choose a color first.', 'bad'); return false; }
    const qty = Math.min(20, Math.max(1, parseInt($('#qty').value) || 1)); const ex = cart.find((i) => i.product_id === p.id && i.color === sel.color && i.quality === sel.quality);
    if (ex) ex.qty = Math.min(20, ex.qty + qty); else cart.push({ type: 'product', product_id: p.id, slug: p.slug, name: p.name, price_cents: unit(), color: sel.color, quality: sel.quality, qty }); saveCart(); return true;
  };
  $('#add')?.addEventListener('click', () => { if (addIt()) toast('Added to your cart'); }); $('#buy')?.addEventListener('click', () => { if (addIt()) location.hash = '#/cart'; });
  $('#share').addEventListener('click', async () => { const url = `${location.origin}/p/${p.slug}`; try { if (navigator.share) await navigator.share({ title: p.name, url }); else { await navigator.clipboard.writeText(url); toast('Link copied'); } } catch { /* cancelled */ } });
  $('#askai').addEventListener('click', () => openAI('', p.slug));
  $('#rform').addEventListener('submit', async (e) => { e.preventDefault(); $('#rerr').textContent = ''; try { let image = ''; const f = $('#rp').files[0]; if (f) image = (await api('/upload/review', { body: { data: await shrinkImage(f) } })).url; const r = await api('/reviews', { body: { slug: p.slug, name: $('#rn').value, rating: +$('#rr').value, body: $('#rb').value, image, number: $('#ro').value, email: $('#re').value } }); toast(r.verified ? 'Thanks! Your Verified Purchase review will appear after a quick check.' : 'Thanks! Your review will appear after a quick check.'); e.target.reset(); } catch (er) { $('#rerr').textContent = er.message; } });
}

function mountModelReport(host, { res, st, onRetry }) {
  if (!host || !res) return;
  // A preview redraw must not leave a duplicate or detached report control.
  host.querySelector('[data-model-report]')?.remove();
  const box = document.createElement('div');
  box.className = 'check ok';
  box.dataset.modelReport = '1';
  box.innerHTML = `
    <div class="ic">⚑</div>
    <div>
      <b>Help us improve the 3D model generator</b>
      <span>Flag this result when the generated model does not match what you described. Your report goes to the owner for review.</span>
      <span style="display:block;margin-top:8px"><button type="button" class="btn sm" data-report-open>⚑ This isn't what I wanted</button></span>
      <div data-report-form hidden style="display:none;margin-top:8px">
        <label>What did the generator get wrong or leave out? (optional)</label>
        <textarea data-report-note maxlength="300" rows="2" placeholder="Describe what should have been different." style="width:100%"></textarea>
        <button type="button" class="btn sm primary" data-report-send style="margin-top:6px">Send report and build a better version</button>
      </div>
    </div>`;
  host.append(box);
  const form = box.querySelector('[data-report-form]');
  const open = box.querySelector('[data-report-open]');
  const send = box.querySelector('[data-report-send]');
  open.addEventListener('click', () => {
    form.hidden = false;
    form.style.display = 'block';
    box.querySelector('[data-report-note]').focus();
  });
  send.addEventListener('click', async () => {
    const prompt = String(st?.prompt || res.spec?.prompt || '').trim().slice(0, 300);
    if (prompt.length < 2) {
      toast('Please enter the model description again before reporting it.', 'bad');
      return;
    }
    const note = box.querySelector('[data-report-note]').value.trim();
    send.disabled = true;
    send.textContent = 'Sending report…';
    try {
      const report = await api('/design/report', {
        body: {
          prompt,
          note,
          ref: String(st?.ref || '').slice(0, 200)
        }
      });
      box.querySelector('b').textContent = 'Report saved. I tried a revised model using your correction. The owner can review both versions.';
      form.hidden = true;
      form.style.display = 'none';
      open.remove();
      if (typeof onRetry === 'function') {
        try { await onRetry(note, report.attempt?.prompt || ''); }
        catch (retryError) { toast('Your report was saved, but I could not build the revised model: ' + (retryError.message || 'Please try again.'), 'bad'); }
      }
    } catch (error) {
      toast(error.message || 'The report could not be sent. Please try again.', 'bad');
      send.disabled = false;
      send.textContent = 'Send report to the owner';
    }
  });
}

/* ---------------- Design Studio ---------------- */
const SIZES = { tiny: 25, small: 60, medium: 110, large: 200 }; /* longest side in mm: a model is never under 10 or over 200 mm on any side */
async function studio(page, _s, q) {
  const COLORS = ['black', 'white', 'blue', 'red', 'green', 'purple', 'orange', 'yellow', 'pink', 'grey', 'silver', 'gold', 'teal'];
  let st = { prompt: q.prompt || '', shape: '', size_mm: 80, dims_mm: null, detail: 'high', material: 'PLA', color: '', max_filament_g: 0, articulated: false, quality: 'standard', ref: '' };
  let res = null, stage = 0, busy = false, timer = 0, vw = null;
  function parse(text) {
    const t = text.toLowerCase(), o = {};
    const g = t.match(/(?:under|less than|below|max(?:imum)?|at most|up to|<)\s*(\d+)\s*(?:g\b|grams?)/); if (g) o.max_filament_g = +g[1];
    const c = COLORS.find((x) => new RegExp('\\b' + x + '\\b').test(t)); if (c) o.color = c[0].toUpperCase() + c.slice(1);
    const d3 = t.match(/(\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*(cm|mm|inch|in)?\b/); if (d3) { const k = { cm: 10, mm: 1, inch: 25.4, in: 25.4 }[d3[4] || 'mm']; o.dims_mm = [d3[1], d3[2], d3[3]].map((v) => Math.round(v * k)); }
    const dm = d3 ? null : t.match(/(\d+(?:\.\d+)?)\s*(cm|mm|inch|in)\b/); if (dm) o.size_mm = Math.round(+dm[1] * ({ cm: 10, mm: 1, inch: 25.4, in: 25.4 }[dm[2]]));
    else if (d3) { /* typed sizes win */ } else if (/\b(tiny|mini)\b/.test(t)) o.size_mm = SIZES.tiny; else if (/\bsmall\b/.test(t)) o.size_mm = SIZES.small; else if (/\b(large|big)\b/.test(t)) o.size_mm = SIZES.large; else if (/\bmedium\b/.test(t)) o.size_mm = SIZES.medium;
    if (/articulat|flexi|moving|jointed/.test(t)) o.articulated = true; if (/detail/.test(t)) o.detail = 'high'; if (/simple|basic/.test(t)) o.detail = 'low'; return o;
  }
  const body = () => ({ ...st, prompt: (st.prompt + (st.ref ? ' ref:' + st.ref : '')).slice(0, 300) });
  async function gen() {
    busy = true; paint(); try { res = await api('/design/generate', { body: body() }); st.size_mm = res.spec.size_mm; } catch (e) { toast(e.message, 'bad'); } busy = false; paint(true);
  }
  const later = () => { clearTimeout(timer); stage = Math.max(stage, 2); timer = setTimeout(gen, 450); };
  async function retryWithFeedback(note, attemptPrompt) {
    // Use the same revision prompt the server saved for the owner's review.
    st.prompt = String(attemptPrompt || st.prompt || res?.spec?.prompt || '').trim().slice(0, 300);
    st.shape = '';
    st.dims_mm = null;
    stage = 2;
    await gen();
  }
  page.innerHTML = `<div class="studiohead"><span class="pill2">${ic('sparkles', 14)} AI model creation — no AI fee</span><h1>Isaiah 3D Design Studio</h1><p class="muted lead2">Describe an idea, see a 3D preview, check that it can really be printed, and order it. Using the AI is free — you only pay the normal print price at pickup.</p></div><div class="steps" id="steps"></div><div class="cols"><div id="left"></div><div id="right"></div></div>`;
  const left = $('#left'), right = $('#right');
  function paint(keepViewer) {
    if (!left.isConnected) { clearTimeout(timer); return; } /* the visitor already left this page */
    $$('#steps .step').forEach(() => 0);
    $('#steps').innerHTML = ['DESCRIBE', 'CREATE', 'CUSTOMIZE', 'CHECK', 'ORDER'].map((s, i) => `<div class="step ${i <= (res ? Math.max(stage, 3) : 0) && (res || i === 0) ? 'on' : ''}">${i + 1}. ${s}</div>`).join('');
    const colors = res?.colors || [];
    if (!left.dataset.ready) {
      left.dataset.ready = 1;
      left.innerHTML = `<form class="panel" id="sform"><h2>1. Describe</h2><label for="sp">What should we make?</label><textarea id="sp" maxlength="240" placeholder="Make me a small articulated dragon that uses less than 50 grams of blue filament">${esc(st.prompt)}</textarea>
      <label for="sref">Reference picture (optional)</label><input id="sref" type="file" accept="image/png,image/jpeg,image/webp"><p class="hint">A reference helps the owner when reviewing. Don't upload photos of people.</p>
      <button class="btn primary" id="sgo" type="submit">✨ Create preview</button>
      <h2 style="margin-top:22px">3. Customize</h2><div class="form2"><div><label for="ss">Shape</label><select id="ss"></select></div><div><label for="sm">Material</label><select id="sm"></select></div>
      <div class="full"><label for="sz">Size: <b id="szv"></b></label><input id="sz" type="range" min="10" max="200" step="1">
      <div class="row" id="szp" style="gap:6px;margin:8px 0 4px">${Object.keys(SIZES).map((k) => `<button type="button" class="btn sm" data-sz="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div>
      <div class="form2" style="grid-template-columns:repeat(3,1fr)"><div><label for="dl">Length (mm)</label><input id="dl" type="number" min="10" max="200" step="1"></div><div><label for="dw">Width (mm)</label><input id="dw" type="number" min="10" max="200" step="1"></div><div><label for="dh">Height (mm)</label><input id="dh" type="number" min="10" max="200" step="1"></div></div><p class="hint">Type exact sizes, or pick Tiny (smallest, 10 × 10 × 10 mm possible) to Large (largest, 200 × 200 × 200 mm).</p></div>
      <div><label for="sd">Detail level</label><select id="sd"><option value="low">Low (faster, cheaper)</option><option value="medium">Medium</option><option value="high">High (finer)</option><option value="ultra">Ultra (super detailed, big file)</option><option value="master">Master (0.1 mm detail on small models, big file, about a minute)</option></select></div><div><label for="sq">Print quality</label><select id="sq"><option value="fast">Fast</option><option value="standard">Standard</option><option value="high">High Quality</option></select></div>
      <div><label for="sf">Max filament (grams, 0 = no limit)</label><input id="sf" type="number" min="0" max="2000"></div><div class="chk" style="align-self:end"><input type="checkbox" id="sa"><label for="sa" style="margin:0">Articulated (moving parts)</label></div></div>
      <label id="scl">Color</label><div class="swatches" id="scs" role="radiogroup" aria-labelledby="scl"></div><p class="hint">Only colors with enough filament in stock are shown.</p></form>`;
      $('#sform').addEventListener('submit', (e) => { e.preventDefault(); st.prompt = $('#sp').value; Object.assign(st, parse(st.prompt)); stage = 1; sync(); gen(); });
      $('#sp').addEventListener('input', () => { st.prompt = $('#sp').value; });
      $('#sref').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; try { st.ref = (await api('/upload/review', { body: { data: await shrinkImage(f, 1200) } })).url; toast('Reference attached'); } catch (er) { toast(er.message, 'bad'); st.ref = ''; } });
      const bind = (id, key, fn = (v) => v) => $(id).addEventListener('change', (e) => { st[key] = fn(e.target.type === 'checkbox' ? e.target.checked : e.target.value); later(); });
      bind('#ss', 'shape'); bind('#sm', 'material'); bind('#sd', 'detail'); bind('#sq', 'quality'); bind('#sf', 'max_filament_g', Number); bind('#sa', 'articulated');
      $('#szp').addEventListener('click', (e) => { const b = e.target.closest('[data-sz]'); if (!b) return; st.size_mm = SIZES[b.dataset.sz]; st.dims_mm = null; stage = 2; clearTimeout(timer); gen(); });
      for (const id of ['dl', 'dw', 'dh']) $('#' + id).addEventListener('change', () => { const v = ['#dl', '#dw', '#dh'].map((k) => Math.min(200, Math.max(10, +$(k).value || 0))); if (v.some((x) => !x)) return; st.dims_mm = v; stage = 2; later(); });
      $('#sz').addEventListener('input', (e) => { st.dims_mm = null; st.size_mm = +e.target.value; $('#szv').textContent = st.size_mm + ' mm'; clearTimeout(timer); timer = setTimeout(() => { stage = 2; gen(); }, 450); });
      $('#scs').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) { st.color = b.dataset.c; later(); } });
    }
    if (res) { $('#ss').innerHTML = `<option value="">Auto — built from scratch from your description</option>` + res.shapes.map((s) => `<option ${st.shape === s ? 'selected' : ''}>${s}</option>`).join(''); $('#ss').value = st.shape; $('#sm').innerHTML = res.materials.map((m) => `<option ${st.material === m ? 'selected' : ''}>${m}</option>`).join(''); }
    if (res) { const dd = res.estimate.dims; $('#dl').value = Math.round(dd[0]); $('#dh').value = Math.round(dd[1]); $('#dw').value = Math.round(dd[2]); }
    $('#sz').value = st.size_mm; $('#szv').textContent = Math.round(st.size_mm) + ' mm'; $('#sd').value = st.detail; $('#sq').value = st.quality; $('#sf').value = st.max_filament_g || 0; $('#sa').checked = st.articulated;
    $('#scs').innerHTML = colors.length ? colors.map((c) => `<button type="button" class="sw" role="radio" aria-checked="${c.name === st.color}" data-c="${esc(c.name)}"><span class="dot" style="background:${esc(c.hex)}"></span>${esc(c.name)}</button>`).join('') : '<span class="muted small">Create a preview to see colors.</span>';
    $('#sgo').disabled = busy;
    // right side
    if (!res) { right.innerHTML = `<div class="panel center"><div class="viewer" style="display:grid;place-items:center"><p class="muted pad">Your 3D preview will appear here.</p></div></div>`; return; }
    const e = res.estimate;
    if (!keepViewer || !vw) {
      right.innerHTML = `<div class="panel"><h2>2. Your model</h2><div class="viewer" id="sv" role="img" aria-label="3D preview of your design"></div><div id="model-report" style="margin:10px 0"></div><p class="small muted">Drag to rotate. This is a concept preview — the owner reviews custom designs before printing.</p>
      <h2>4. Can I actually print this?</h2><div id="chk"></div><div id="ord"></div></div>`; vw = null;
    }
    const hex = (colors.find((c) => c.name === st.color) || {}).hex || '#2f6bff';
    const mount = async () => { const ms = () => ({ shape: res.spec.shape, prompt: res.spec.prompt, dims_mm: res.spec.dims_mm, size_mm: res.spec.size_mm, material: res.spec.material }); if (vw) { vw.update(e.parts, hex); } else { const el = $('#sv'); if (!el) return; vw = await (await import('./viewer.js')).mountViewer(el, e.parts, { color: hex, meshSpec: ms }); viewer = vw; } };
    mount();
    const ic = { ok: '✓', warn: '!', bad: '✕' };
    $('#chk').innerHTML = `${e.checks.map((c) => `<div class="check ${c.level}"><div class="ic">${ic[c.level]}</div><div><b>${esc(c.label)}: ${esc(c.value)}</b>${c.hint ? `<span>${esc(c.hint)}</span>` : ''}</div></div>`).join('')}
    <div class="check ok"><div class="ic">≈</div><div><b>Size: ${e.dims.join(' × ')} mm</b></div></div>`;
    mountModelReport($('#model-report'), { res, st, onRetry: retryWithFeedback });
    const can = e.verdict !== 'blocked' && S.state.canOrder && !busy;
    $('#ord').innerHTML = `<div class="row" style="margin:16px 0"><div class="grow"><div class="small muted">Price (no AI fee)</div><div class="price" style="font-size:2rem">${money(e.price_cents)}</div></div><span class="pill ${e.verdict === 'pass' ? 'ok' : e.verdict === 'caution' ? 'warn' : 'bad'}">${e.verdict === 'pass' ? 'Ready to print' : e.verdict === 'caution' ? 'Printable with care' : 'Needs changes'}</span></div>
    <button class="btn primary big" id="print" style="width:100%" ${can ? '' : 'disabled'}>PRINT THIS FOR ME</button>
    <button class="btn" id="dlstl" style="width:100%;margin-top:8px">⬇ Download this 3D model free (STL)</button>
    <p class="hint">${e.verdict === 'blocked' ? 'Fix the red items above (try changing size, detail or color), then this button unlocks.' : S.state.canOrder ? 'You pay in person at pickup. The owner reviews custom designs before printing.' : esc(S.state.reason)}</p>`;
    $('#dlstl')?.addEventListener('click', async () => { try { const r = await fetch('/api/design/stl', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body(), size_mm: e.size_mm }) }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Download failed'); const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = (e.shape || 'model') + '.stl'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Your 3D model downloaded. It is free to print on any printer.'); } catch (x) { toast(x.message, 'bad'); } });
    $('#print')?.addEventListener('click', () => { cart.push({ type: 'design', design: { ...body(), size_mm: e.size_mm }, name: `Custom ${e.shape}${st.prompt ? ': ' + st.prompt.slice(0, 40) : ''}`, price_cents: e.price_cents, color: st.color, quality: st.quality, qty: 1 }); saveCart(); location.hash = '#/cart'; });
  }
  function sync() { /* values are set in paint */ }
  Object.assign(st, parse(st.prompt));
  paint(); if (q.prompt) { stage = 1; gen(); } else gen().then(() => {});
}

/* ---------------- cart & checkout ---------------- */
const RELATIONS = ['Family member', 'Parent', 'Grandparent', 'Friend', "Friend's friend", 'Same school', 'Neighbor', 'Other known connection'];
async function cartPage(page, _s, qy) {
  const pre = String(qy?.code || "").toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 30);
  const total = () => cart.reduce((a, i) => a + i.price_cents * i.qty, 0);
  const draw = () => {
    if (!cart.length) { page.innerHTML = `<h1>Your cart</h1><div class="panel center"><p class="muted">Your cart is empty.</p><a class="btn primary" href="#/shop">Browse products</a> <a class="btn" href="#/studio">Design something</a></div>`; return; }
    page.innerHTML = `<h1>Your cart</h1><div class="cols"><div><div class="panel"><div class="tablewrap"><table class="data"><thead><tr><th>Item</th><th>Qty</th><th class="right">Price</th><th></th></tr></thead><tbody>${cart.map((i, n) => `<tr><td><b>${esc(i.name)}</b><div class="small muted">${[i.color, i.quality && i.type !== 'bundle' ? i.quality : '', i.type === 'design' ? 'Custom design' : ''].filter(Boolean).map(esc).join(' · ')}</div></td><td><input type="number" min="1" max="20" value="${i.qty}" data-q="${n}" aria-label="Quantity for ${esc(i.name)}" style="width:72px"></td><td class="right">${money(i.price_cents * i.qty)}</td><td><button class="btn sm" data-rm="${n}" aria-label="Remove ${esc(i.name)}">Remove</button></td></tr>`).join('')}</tbody></table></div><p class="right price">Subtotal: ${money(total())}</p><p class="right" id="dline" role="status"></p><p class="hint right">Discount codes are applied when you place the order. The final total is shown on your confirmation.</p></div></div>
    <form class="panel" id="co"><h2>Your details</h2><p class="small muted">We only ask for what we need to make and hand over your print.</p>
    <label for="cname">Your name</label><input id="cname" required maxlength="80" autocomplete="name"><label for="cemail">Email (for order updates)</label><input id="cemail" type="email" required maxlength="120" autocomplete="email">
    <label for="crel">How are you connected to Isaiah 3D?</label><select id="crel" required><option value="">Choose one…</option>${RELATIONS.map((r) => `<option>${esc(r)}</option>`).join('')}</select>
    <div id="cother" hidden><label for="co2">Please describe your connection</label><input id="co2" maxlength="100"></div><div id="cschool" hidden><label for="csc">School / grade (optional, private — only the owner sees this)</label><input id="csc" maxlength="80"></div>
    <label for="cnotes">Order notes (optional)</label><textarea id="cnotes" maxlength="500" placeholder="Anything we should know about this order?"></textarea>
    <label for="cdisc">Discount code (optional)</label><input id="cdisc" maxlength="30" autocapitalize="characters">
    <div class="callout" style="margin-top:14px"><b>Pickup &amp; payment</b><p class="small" style="margin:.3rem 0 0">${esc(S.settings.pickup_info)}</p><p class="small" style="margin:.3rem 0 0">${esc(S.settings.payment_info)}</p></div>
    <label class="chk" style="margin-top:12px"><input type="checkbox" id="cagree" required> I understand I pay in person when I pick up my order.</label>
    <p class="err" id="cerr" role="alert"></p>${S.state.canOrder ? '' : `<div class="callout warn">${esc(S.state.reason)}</div>`}
    <button class="btn primary big" style="width:100%;margin-top:10px" ${S.state.canOrder ? '' : 'disabled'}>Place order · ${money(total())}</button></form></div>`;
    const cartItems = () => cart.map((i) => (i.type === 'design' ? { design: i.design, qty: i.qty } : i.type === 'bundle' ? { bundle_id: i.bundle_id, qty: i.qty } : { product_id: i.product_id, qty: i.qty, color: i.color, quality: i.quality }));
    const preview = async () => { const line = $('#dline'), btn = $('#co button.primary'); if (!line) return; try { const r = await api('/cart/price', { body: { items: cartItems(), discount_code: $('#cdisc').value } }); line.className = 'right'; line.innerHTML = r.discount_cents ? `<span class="okmsg">${r.source === 'code' ? 'Your code' : 'Sale'} saves you ${money(r.discount_cents)}</span> · <b>Total: ${money(r.total_cents)}</b>` : ''; if (S.state.canOrder) btn.textContent = `Place order · ${money(r.total_cents)}`; } catch (er) { line.className = 'right err'; line.textContent = /code/i.test(er.message) ? er.message : ''; } };
    $('#cdisc').addEventListener('change', preview); if (pre && !$('#cdisc').value) $('#cdisc').value = pre; preview();
    $$('[data-q]').forEach((x) => x.addEventListener('change', () => { cart[+x.dataset.q].qty = Math.min(20, Math.max(1, parseInt(x.value) || 1)); saveCart(); draw(); }));
    $$('[data-rm]').forEach((x) => x.addEventListener('click', () => { cart.splice(+x.dataset.rm, 1); saveCart(); draw(); }));
    $('#crel').addEventListener('change', (e) => { $('#cother').hidden = e.target.value !== 'Other known connection'; $('#cschool').hidden = e.target.value !== 'Same school'; });
    $('#co').addEventListener('submit', async (e) => {
      e.preventDefault(); $('#cerr').textContent = ''; const btn = $('#co button.primary'); btn.disabled = true;
      try {
        const items = cart.map((i) => (i.type === 'design' ? { design: i.design, qty: i.qty } : i.type === 'bundle' ? { bundle_id: i.bundle_id, qty: i.qty } : { product_id: i.product_id, qty: i.qty, color: i.color, quality: i.quality }));
        const o = await api('/orders', { body: { name: $('#cname').value, email: $('#cemail').value, relation: $('#crel').value, relation_other: $('#co2').value, school: $('#csc').value, notes: $('#cnotes').value, discount_code: $('#cdisc').value, items } });
        safeSessionSet('i3d_last', JSON.stringify({ o, email: $('#cemail').value }));
        cart = []; saveCart(); location.hash = '#/confirmation';
      } catch (er) { $('#cerr').textContent = er.message; btn.disabled = false; }
    });
  };
  draw();
}
function orderSummary(o) {
  return `<table class="spec"><tbody>${o.items.map((i) => `<tr><th>${esc(i.name)}</th><td>${i.qty} × ${money(i.unit_cents)}${i.color ? ` · ${esc(i.color)}` : ''}${i.quality && i.quality !== 'standard' ? ` · ${esc(i.quality)}` : ''}</td></tr>`).join('')}${o.discount_cents ? `<tr><th>Discount</th><td>−${money(o.discount_cents)}</td></tr>` : ''}<tr><th>Total (pay at pickup)</th><td><b>${money(o.total_cents)}</b></td></tr><tr><th>Order date</th><td>${fmtDate(o.placed_date)}</td></tr><tr><th>Status</th><td>${esc(STATUS_LABEL[o.status] || o.status)}</td></tr></tbody></table>`;
}
const STATUS_LABEL = { received: 'Received', approved: 'Approved', printing: 'Printing', ready: 'Ready for pickup', completed: 'Completed', cancelled: 'Cancelled' };
async function confirmation(page) {
  let last; try { last = JSON.parse(safeSessionGet('i3d_last')); } catch { /* ignore */ }
  if (!last) { page.innerHTML = `<div class="panel center"><h1>No recent order</h1><a class="btn primary" href="#/status">Check an order</a></div>`; return; }
  const o = last.o;
  page.innerHTML = `<div class="panel" style="max-width:720px;margin:auto"><p class="okmsg">✓ Order received</p><h1>Thank you, ${esc(o.name.split(' ')[0])}!</h1><p>Your order number is</p><p class="price" style="font-size:2.2rem;color:var(--neon)" id="onum">${esc(o.number)}</p><p class="muted">Save this number. You can check your order any time with this number and your email — no account needed. We sent a confirmation to your email.</p>
  ${orderSummary(o)}${o.contact_code ? `<div class="callout" style="margin-top:12px"><b>Your private buyer contact code:</b><div style="font-size:1.8rem;letter-spacing:.16em;font-weight:800;margin:8px 0">${esc(o.contact_code)}</div><p class="small">Keep this code private. It opens the items in this seller group and the private message thread. If your order included more than one seller, each seller has a separate code below.</p></div>` : ''}${(o.also || []).map((x) => `<div class="callout" style="margin-top:10px"><b>Another seller group — ${esc(x.number)}</b><br>Buyer contact code: <strong style="font-size:1.3rem;letter-spacing:.12em">${esc(x.contact_code || '')}</strong><br>${x.items.map((i) => esc(i.name)).join(', ')}</div>`).join('')}${o.needs_approval ? '<div class="callout" style="margin-top:12px">Your order includes a custom design. The owner will review it before printing.</div>' : ''}
  <div class="callout" style="margin-top:12px"><b>Next:</b> we will email you to agree on a safe, public pickup place. ${esc(S.settings.payment_info)}</div>
  ${S.state.paused ? `<div class="callout warn" style="margin-top:12px">${esc(S.state.pauseMessage)}</div>` : ''}
  <div class="row" style="margin-top:16px"><a class="btn primary" href="#/status?number=${encodeURIComponent(o.number)}&prefill=1">View order status</a><a class="btn" href="#/shop">Keep shopping</a><button class="btn" onclick="print()">Print</button></div></div>`;
}
async function status(page, _s, q) {
  let last = {}; try { last = JSON.parse(safeSessionGet('i3d_last')) || {}; } catch { /* ignore */ }
  const pre = q.prefill ? last : {};
  page.innerHTML = `<div class="narrow2"><h1>Check your order status</h1><p class="muted">No account needed — just your order number and email.</p><form class="panel statusform" id="lk"><div><label for="ln">Order number</label><input id="ln" placeholder="ISA-2026-00427" value="${esc(q.number || pre.o?.number || '')}" required></div><div><label for="le">Email on the order</label><input id="le" type="email" value="${esc(pre.email || '')}" required autocomplete="email"></div><button class="btn primary">${ic('search', 16)} Find order</button></form><p class="err" id="lerr" role="alert"></p><div id="lres" aria-live="polite"></div><section class="panel" style="margin-top:18px"><h2>Contact a seller</h2><p class="muted">Enter the private 10-digit buyer code from your order confirmation. Each seller group has its own code.</p><form id="buyer-code-form" class="row"><input id="buyer-code" inputmode="numeric" maxlength="10" pattern="[0-9]{10}" placeholder="10-digit buyer code" required style="flex:1"><button class="btn primary">Open messages</button></form><p class="err" id="buyer-err" role="alert"></p><div id="buyer-thread"></div></section></div>`;
  let cur = null;
  const show = (o) => {
    const order = ['received', 'approved', 'printing', 'ready', 'completed']; const idx = order.indexOf(o.status); const col = o.status === 'completed' ? 'done' : o.business_days <= 2 ? 'green' : o.business_days <= 5 ? 'yellow' : 'red';
    $('#lres').innerHTML = `<div class="panel fade" style="margin-top:18px;max-width:720px"><h2>${esc(o.number)}</h2>${o.status === 'cancelled' ? '<p class="pill bad">Cancelled</p>' : `<div class="track">${order.map((s, i) => `<div class="${i <= idx ? 'done' : ''}">${STATUS_LABEL[s]}</div>`).join('')}</div>`}
    ${orderSummary(o)}<p>Active processing days so far: <span class="pill ${col}">${o.business_days}</span> <span class="small muted">Only Monday–Friday count. ${esc(o.timer_note || '')}</span></p>
    ${o.estimated_date && !['completed', 'cancelled'].includes(o.status) ? `<p>Estimated ready: <b>${fmtDate(o.estimated_date)}</b> <span class="small muted">(estimate — may change)</span></p>` : ''}${o.notes ? `<p class="small muted">Your note: ${esc(o.notes)}</p>` : ''}${o.needs_approval ? '<p class="callout">Waiting for the owner to review your custom design.</p>' : ''}
    ${o.cancel_request ? `<p class="callout">Cancellation request: <b>${esc(o.cancel_request)}</b></p>` : ''}${o.can_cancel ? `<details><summary class="btn sm">Request cancellation</summary><label for="cr">Reason (optional)</label><input id="cr" maxlength="300"><button class="btn danger sm" id="cx" style="margin-top:8px">Send cancellation request</button><p class="hint">Cancellations are only possible before printing starts. The owner approves or declines.</p></details>` : ''}</div>`;
    $('#cx')?.addEventListener('click', async () => { try { await api('/orders/cancel', { body: { number: cur.n, email: cur.e, reason: $('#cr').value } }); toast('Cancellation request sent'); $('#lk').requestSubmit(); } catch (er) { toast(er.message, 'bad'); } });
  };
  $('#lk').addEventListener('submit', async (e) => { e.preventDefault(); $('#lerr').textContent = ''; cur = { n: $('#ln').value, e: $('#le').value }; try { show(await api('/orders/lookup', { body: { number: cur.n, email: cur.e } })); } catch (er) { $('#lerr').textContent = er.message; $('#lres').innerHTML = ''; } });
  $('#buyer-code-form').addEventListener('submit', async (e) => {
    e.preventDefault(); const code = $('#buyer-code').value.trim(); $('#buyer-err').textContent = '';
    try {
      const drawBuyer = (d) => {
        $('#buyer-thread').innerHTML = `<p><b>${esc(d.seller)}</b> · Order ${esc(d.order.number)}</p><p class="small muted">${d.order.items.map((x) => esc(x.name) + ' × ' + x.qty).join(' · ')}</p><div class="panel" style="max-height:260px;overflow:auto">${d.messages.map((m) => `<p class="small" style="text-align:${m.sender === 'buyer' ? 'right' : 'left'}"><b>${m.sender === 'buyer' ? 'You' : 'Seller'}</b><br>${esc(m.body)}<br><span class="muted">${fmtDate(m.at)}</span></p>`).join('') || '<p class="muted">No messages yet. Send the seller a message below.</p>'}</div><form id="buyer-send" class="row"><input id="buyer-body" maxlength="1500" placeholder="Message the seller…" required style="flex:1"><button class="btn primary">Send</button></form>`;
        $('#buyer-send').onsubmit = async (ev) => { ev.preventDefault(); try { await api('/customer/messages', { body: { code, body: $('#buyer-body').value } }); drawBuyer(await api('/customer/access', { body: { code } })); } catch (err) { $('#buyer-err').textContent = err.message; } };
      };
      drawBuyer(await api('/customer/access', { body: { code } }));
    } catch (err) { $('#buyer-err').textContent = err.message; $('#buyer-thread').innerHTML = ''; }
  });
  if (pre.email && (q.number || pre.o)) $('#lk').requestSubmit();
}
async function wishlist(page) {
  const items = wish.length ? await api('/products/by-ids', { body: { ids: wish } }) : [];
  page.innerHTML = `<h1>Saved items</h1><p class="muted">Saved on this device only — no account needed.</p>${items.length ? `<div class="grid">${items.map(card).join('')}</div>` : '<div class="panel center"><p class="muted">Nothing saved yet. Tap the ♡ on any product.</p><a class="btn primary" href="#/shop">Browse products</a></div>'}`;
}

/* ---------------- info pages ---------------- */
async function custom(page) {
  page.innerHTML = `<div class="narrow"><h1>Custom prints</h1><p class="muted lead2">Want something that isn't in the shop? Isaiah 3D can print it. There are three easy ways to get a custom print — all without an account, and never with an AI fee.</p>
  <div class="grid three"><div class="panel way"><span class="ico">${ic('pen', 20)}</span><h3>1. Design Studio</h3><p class="muted">Describe your model in words and the AI creates a printable design with a preview, print estimates, and a price. Best for creative, one-of-a-kind models.</p><a class="btn primary sm" href="#/studio">Open the studio</a></div>
  <div class="panel way"><span class="ico">${ic('bot', 20)}</span><h3>2. Ask the assistant</h3><p class="muted">Tell the AI assistant what you want. It can point you to online model sites that Isaiah 3D could print for you, and walks you through ordering.</p><button class="btn primary sm" data-open-ai>Ask the AI</button></div>
  <div class="panel way"><span class="ico">${ic('box', 20)}</span><h3>3. Send a request</h3><p class="muted">Suggest a model for the shop or request a specific custom print. Requests are reviewed privately and answered by email.</p><a class="btn primary sm" href="#/requests">Send a request</a></div></div>
  <div class="panel how"><h3>${ic('pin', 18)} How custom orders work</h3><ol><li>You describe or design the model (Design Studio, assistant, or request form).</li><li>For AI-designed models, the system checks printability and available filament colors, and gives a clear price up front.</li><li>You place the order as a guest — an administrator reviews custom designs before printing when needed.</li><li>We print it, then meet at a safe public location where you pay the agreed amount in person.</li></ol><p class="small muted"><a href="#/info/custom-prints">Read the custom print policy</a></p></div></div>`;
}
const INFO = {
  'how-it-works': ['How Isaiah 3D works', ['<b>1. Find or create.</b> Shop ready-made models, ask the AI assistant, or make your own in the Design Studio.', '<b>2. Pick your options.</b> Choose from colors we actually have in stock and a print quality (Fast, Standard or High Quality when offered).', '<b>3. Order as a guest.</b> No account. We only ask your name, email, how you know Isaiah 3D, and your order notes.', '<b>4. We print it.</b> Your order gets a number like ISA-2026-00427. Track it any time under Order Status.', '<b>5. Pick it up and pay.</b> We email you to agree on a safe, public pickup place. You pay in person.']],
  'what-can-i-print': ['What can I print?', ['<b>Buy an existing model.</b> Everything in the Shop is ready to order.', '<b>Find a model.</b> Ask the AI assistant to search. It will show models found online separately from our own products, and we will tell you if we can print them.', '<b>Create a custom model.</b> Use the Design Studio: describe it, adjust size/detail/color, and check that it can print.', '<b>Request a custom print.</b> Send us a link or a file using Product Requests.', 'Limits: models must fit our printer (about 220 × 220 × 250 mm), and very thin, disconnected or tiny parts may not print well. The “Can I actually print this?” check tells you in plain language.']],
  ordering: ['Ordering information', ['You can order Monday through Saturday. Sunday is closed for new orders, but you can still browse, preview and use the AI.', 'No account is needed. Every order gets a unique order number and you can check it with that number plus your email.', 'Our processing clock counts Monday–Friday. Orders placed on Saturday start counting on Monday. Saturdays and Sundays do not count against your order.', 'If the store is on vacation or paused, the clock pauses and we will say so on the site and by email.']],
  payment: ['Payment information', [() => S.settings.payment_info, 'There is no online credit-card or bank payment on this site. There is no extra fee for the AI or the Design Studio.', 'The price you see before you order is the price you pay at pickup (unless a discount code or a change was agreed by email).']],
  pickup: ['Pickup information', [() => S.settings.pickup_info, 'We will never ask you to share a home address. If you are under 18, please involve a parent or guardian in choosing the pickup place.']],
  'custom-prints': ['Custom print information', ['Custom and AI-generated designs are reviewed by the owner before printing. If a design cannot be printed, we will tell you why and suggest changes.', 'Custom prints cannot be cancelled once printing has started, because they are made only for you.', 'Please do not submit copyrighted characters or designs you do not have the right to print.']],
  'ai-models': ['AI-generated model information', ['The Design Studio makes a concept model from your description and shows a 3D preview. It is a starting point and may be simpler than what you imagine.', 'Estimates for filament, weight, print time and price are automatic and may change slightly after the owner reviews your design.', 'There is no fee for generating or changing designs. You only pay for the physical print if you order it.', 'The AI assistant only knows public store information. It cannot share private information about the owner, staff, or other customers.']],
  cancellation: ['Cancellation & refund policy', ['You can request a cancellation from Order Status before printing starts. The owner approves or declines the request.', 'Because you pay in person, there is nothing to refund online. If a print is faulty, contact us and we will make it right or reprint it where possible.']],
  privacy: ['Privacy', ['We collect only what is needed to make and hand over your order: your name, email, how you know Isaiah 3D, the items, and any notes you choose to add. School or grade is optional and kept private.', 'We do not show customer information to other customers. Reviews show only the name you type.', 'We do not sell your data. Order emails are used only for your order. Your saved items and cart stay on your device.', 'We minimize information about minors. If you are under 18, please ask a parent or guardian to help you order.']],
};
async function info(page, [topic]) {
  const t = INFO[topic]; if (!t) return notFound();
  document.title = t[0] + ' | Isaiah 3D';
  page.innerHTML = `<article class="panel" style="max-width:780px;margin:auto"><h1>${esc(t[0])}</h1>${t[1].map((p) => { if (typeof p === 'function') p = p(); return `<p>${p.startsWith('<b>') ? p : esc(p)}</p>`; }).join('')}<p class="small muted">More: ${Object.entries(INFO).map(([k, v]) => `<a href="#/info/${k}">${esc(v[0])}</a>`).join(' · ')}</p></article>`;
}
async function about(page) {
  const C = [['printer', 'Real prints, made to order', 'When you order, your model is printed just for you in the color you picked — colors are tied to the actual filament on our shelf, so what you see is what we can truly print.'], ['palette', 'AI when you want it', 'The AI assistant helps you find and compare models, and the Design Studio can create an entirely custom model from your description. Using the AI never costs extra — the printed price is the whole price.'], ['calx', 'A business-day clock you can trust', 'Orders are accepted Monday–Saturday. Processing time counts Monday through Friday, so Saturdays and Sundays never make your order look late. Sundays the store stays open for browsing — just no new orders.'], ['hand', 'Payment in person', 'No credit cards, no online payments. When your print is ready, we agree on a safe, public meeting spot, hand over your print, and complete payment in person.'], ['shield', 'Privacy first', 'No accounts required. We collect only what an order truly needs, school details are always private, and customer information is never visible to other customers.'], ['bot', 'Guest ordering & tracking', 'Every order gets a real order number like ISA-2026-00427. Track it anytime with that number plus your email — no login, ever.']];
  page.innerHTML = `<div class="narrow2"><h1>About Isaiah 3D</h1><p class="muted lead2">${esc(S.settings.about)} ${esc(S.settings.contact_note)}</p><div class="grid two">${C.map(([i, t, d]) => `<div class="panel fcard"><span class="ico">${ic(i, 20)}</span><h3>${t}</h3><p class="muted">${d}</p></div>`).join('')}</div><div class="row" style="margin-top:20px"><a class="btn primary" href="#/info/how-it-works">How it works</a><a class="btn" href="#/shop">Shop</a></div></div>`;
}
async function requests(page) {
  page.innerHTML = `<div class="narrow"><h1 class="ttl">${ic('msgplus', 28)} Product requests &amp; ideas</h1><p class="muted lead2">What should Isaiah 3D print next? Suggest a product for the shop, or describe a custom print you'd like. Requests are reviewed privately — your name and email are never shown publicly.</p>
  <div class="panel formcard"><label>What is this?</label><div class="seg2" role="tablist"><button type="button" class="on" data-rt="rq">Product request</button><button type="button" data-rt="sg">AI idea / suggestion</button></div>
  <form id="rq"><label for="rt">Model name (optional with an attached file)</label><input id="rt" maxlength="100" placeholder="e.g. A glow-in-the-dark T-Rex skull"><label for="rd">Details</label><textarea id="rd" maxlength="1000" placeholder="Anything that helps — size, color, how you'd use it."></textarea><label class="btn sm" for="rf" style="display:inline-flex;margin-top:10px">📎 Attach an STL model file<input id="rf" type="file" accept=".stl,model/stl,application/sla" hidden></label><p class="hint">STL files only, up to 300 MB. Large files upload in smaller pieces, with progress shown here.</p><p class="small muted" id="rf_name" aria-live="polite">No file attached.</p><div class="form2"><div><label for="rl">Link (optional)</label><input id="rl" type="url" placeholder="https://"></div><div><label for="rc">Email (optional — so we can reply)</label><input id="rc" maxlength="120"></div></div><p class="err" id="rerr"></p><button class="btn primary big" style="width:100%">Send request</button></form>
  <form id="sg" hidden><label for="st">Your idea <span class="req">*</span></label><textarea id="st" required maxlength="500" placeholder="A set of chess pieces shaped like dragons…"></textarea><p class="hint">Please don't include personal details.</p><p class="err" id="serr"></p><button class="btn primary big" style="width:100%">Send idea</button></form></div></div>`;
  $$('[data-rt]').forEach((b) => b.addEventListener('click', () => { $$('[data-rt]').forEach((x) => x.classList.toggle('on', x === b)); $('#rq').hidden = b.dataset.rt !== 'rq'; $('#sg').hidden = b.dataset.rt !== 'sg'; }));
  const send = (id, url, fn, errId) => $(id).addEventListener('submit', async (e) => { e.preventDefault(); $(errId).textContent = ''; try { await api(url, { body: fn() }); toast('Thank you! Sent.'); e.target.reset(); } catch (er) { $(errId).textContent = er.message; } });
    const requestForm = $('#rq');
  $('#rf').addEventListener('change', () => {
    const file = $('#rf').files?.[0];
    if (!file) { $('#rf_name').textContent = 'No file attached.'; return; }
    if (!/\.stl$/i.test(file.name)) { toast('Please choose an STL (.stl) file.', 'bad'); $('#rf').value = ''; $('#rf_name').textContent = 'No file attached.'; return; }
    if (file.size > 300 * 1048576) { toast('The STL file must be 300 MB or smaller.', 'bad'); $('#rf').value = ''; $('#rf_name').textContent = 'No file attached.'; return; }
    $('#rf_name').textContent = 'Attached: ' + file.name + ' (' + (file.size / 1048576).toFixed(1) + ' MB)';
    if (!$('#rt').value.trim()) $('#rt').value = file.name.replace(/\.stl$/i, '').replace(/[_-]+/g, ' ').slice(0, 100);
  });
  requestForm.addEventListener('submit', async (e) => {
    e.preventDefault(); $('#rerr').textContent = '';
    const file = $('#rf').files?.[0];
    try {
      const body = { title: $('#rt').value, body: $('#rd').value, link: $('#rl').value, contact: $('#rc').value };
      if (file) {
        const session = await api('/request-uploads', { body: { fileName: file.name, size: file.size } });
        try {
          for (let index = 0; index < session.chunkCount; index++) {
            const start = index * session.chunkSize, end = Math.min(file.size, start + session.chunkSize);
            const chunk = file.slice(start, end);
            let uploaded = false, lastError;
            for (let attempt = 0; attempt < 3 && !uploaded; attempt++) {
              try {
                const response = await fetch('/api/request-uploads/' + session.id + '/chunks/' + index, {
                  method: 'PUT', credentials: 'same-origin',
                  headers: { 'Content-Type': 'application/octet-stream', 'X-Upload-Token': session.token },
                  body: chunk
                });
                if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || 'A file section could not be uploaded.'); }
                uploaded = true;
              } catch (error) { lastError = error; }
            }
            if (!uploaded) throw lastError || new Error('Upload interrupted. Please try again.');
            $('#rf_name').textContent = 'Uploading model: ' + Math.round(end / file.size * 100) + '% (' + (end / 1048576).toFixed(1) + ' / ' + (file.size / 1048576).toFixed(1) + ' MB)';
          }
          await api('/request-uploads/' + session.id + '/complete', { body: { token: session.token, ...body } });
        } catch (error) {
          fetch('/api/request-uploads/' + session.id, { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Upload-Token': session.token }, body: '{}' }).catch(() => {});
          throw error;
        }
      } else await api('/requests', { body });
      toast('Thank you! Your request was sent.');
      requestForm.reset(); $('#rf_name').textContent = 'No file attached.';
    } catch (error) { $('#rerr').textContent = error.message || 'Your request could not be sent. Please try again.'; }
  });
  send('#sg', '/suggestions', () => ({ text: $('#st').value }), '#serr');
}

/* ---------------- AI assistant ---------------- */
let chatHist = []; let chatCtx = {};
const inlineModelViewers = new Set();
function addAssistantModelPreview(d, box, data) {
  const id = Number(data.model?.id);
  if (!Number.isInteger(id) || id <= 0) return;
  const card = document.createElement('div'); card.className = 'panel'; card.style.marginTop = '10px';
  const title = document.createElement('b'); title.textContent = data.model.name || 'Example 3D model';
  const caption = document.createElement('p'); caption.className = 'small muted'; caption.textContent = 'Example model attached to this answer. Drag to rotate the preview.';
  const surface = document.createElement('div'); surface.className = 'viewer'; surface.style.height = '250px';
  card.append(title, caption, surface); d.append(card);
  import('./viewer.js').then((m) => m.mountViewer(surface, [], { color: '#2f6bff', meshSpec: () => ({ url: '/api/assistant/model-preview/' + id }) })).then((v) => {
    if (!v) return;
    if (d.isConnected) inlineModelViewers.add({ box, viewer: v }); else v.destroy();
  }).catch(() => { if (surface.isConnected) surface.textContent = 'The saved 3D preview could not be loaded.'; });
}
function renderMsg(box, who, data) {
  const d = document.createElement('div'); d.className = 'msg ' + (who === 'me' ? 'me' : 'bot');
  if (who === 'me') d.textContent = data; else {
    d.dataset.q = data.__q || '';
    d.innerHTML = esc(data.reply).replace(/\n/g, '<br>') + (data.products || []).map((p) => `<a class="mini" href="#/product/${esc(p.slug)}">${p.images?.[0] ? `<img src="${esc(p.images[0])}" alt="">` : art(p)}<span><b>${esc(p.name)}</b><br><span class="small muted">${money(p.price_cents)} · ${esc(p.badges?.[0] || '')} · Isaiah 3D product</span></span></a>`).join('')
      + (data.links?.length ? `<div class="row" style="margin-top:8px">${data.links.map((l) => `<a class="chip" href="${esc(l.url)}" ${/^https?:/.test(l.url) ? 'target="_blank" rel="noopener noreferrer"' : ''}>${esc(l.label)}${/^https?:/.test(l.url) ? ' ↗' : ''}</a>`).join('')}</div>` : '');
    if (data.model?.id) addAssistantModelPreview(d, box, data);
    if (data.design?.spec) {
      const row = document.createElement('div'); row.className = 'row'; row.style.marginTop = '8px';
      row.innerHTML = '<button type="button" class="btn sm primary" data-d="high">⬇ Download this model free (STL)</button><button type="button" class="btn sm" data-d="ultra">⬇ Ultra detail</button><button type="button" class="btn sm" data-d="master">⬇ Master detail (down to 0.1 mm, ~1 min, big file)</button>'; d.append(row);
      const reportHost = document.createElement('div'); reportHost.style.marginTop = '8px'; d.append(reportHost);
      mountModelReport(reportHost, {
        res: { spec: data.design.spec },
        st: { prompt: data.design.prompt || data.design.spec.prompt || '' },
        onRetry: async (_note, attemptPrompt) => {
          if (!attemptPrompt) return;
          const revised = await api('/assistant', { body: { message: attemptPrompt, context: chatCtx } });
          revised.__q = attemptPrompt;
          renderMsg(box, 'bot', revised);
        }
      });
      row.addEventListener('click', async (e) => { const b = e.target.closest('[data-d]'); if (!b) return; const old = b.textContent; b.disabled = true; b.textContent = 'Building your model…';
        try { const r = await fetch('/api/design/stl', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data.design.spec, prompt: data.design.prompt, detail: b.dataset.d }) }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Download failed'); const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = (data.design.spec.shape || 'model') + '.stl'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Downloaded. It is free to print on any printer.'); } catch (x) { toast(x.message, 'bad'); } b.disabled = false; b.textContent = old; });
    }
    d.querySelectorAll('.mini').forEach((m) => { const slug = m.getAttribute('href').split('/').pop(); const dl = document.createElement('a'); dl.className = 'chip'; dl.href = `/api/products/${slug}/model.stl`; dl.download = ''; dl.textContent = '⬇ Free STL'; dl.style.marginLeft = '8px'; m.after(dl); });
    d.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener('click', () => $('#aip')?.classList.remove('open')));
    d.querySelectorAll('a.mini').forEach((a) => a.addEventListener('click', () => { const slug = (a.getAttribute('href') || '').split('/').pop(); if (d.dataset.q && slug) fetch('/api/assistant/click', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: d.dataset.q, slug }), keepalive: true }).catch(() => {}); }));
    if (d.dataset.q) { // thumbs: the assistant learns which answers helped
      const fb = document.createElement('div'); fb.className = 'fb'; fb.innerHTML = '<span class="small muted">Was this helpful?</span> <button type="button" data-h="1" aria-label="Helpful">\u{1F44D}</button><button type="button" data-h="0" aria-label="Not helpful">\u{1F44E}</button>';
      fb.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; fetch('/api/assistant/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: d.dataset.q, reply: data.reply, helpful: b.dataset.h === '1', kb_id: data.kb_id || 0 }) }).catch(() => {}); fb.innerHTML = `<span class="small muted">${b.dataset.h === '1' ? 'Thanks, I will remember that.' : 'Thanks. I will learn from that and the owner will see it.'}</span>`; });
      d.append(fb);
    }
  }
  box.append(d); box.scrollTop = box.scrollHeight;
}
/* Voice chat: speak with the microphone, and have replies read aloud. Uses the browser's own free speech features (no AI fee). */
function addVoice(form, input) {
  if (form.__voice) return form.__voice;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; const synth = window.speechSynthesis;
  const pref = { get: () => { try { return localStorage.getItem('i3d_speak') === '1'; } catch { return false; } }, set: (v) => { try { localStorage.setItem('i3d_speak', v ? '1' : '0'); } catch { /* ignore */ } } };
  let speakOn = pref.get(), voiceTurn = false, rec = null, listening = false;
  const wrap = document.createElement('div'); wrap.className = 'voicebar'; wrap.style.cssText = 'display:flex;gap:6px;align-items:center';
  const mic = document.createElement('button'); mic.type = 'button'; mic.className = 'btn sm'; mic.textContent = '🎤'; mic.title = 'Talk to the assistant'; mic.setAttribute('aria-label', 'Talk to the assistant');
  const spk = document.createElement('button'); spk.type = 'button'; spk.className = 'btn sm'; spk.title = 'Read answers aloud'; spk.setAttribute('aria-pressed', String(speakOn));
  const paintSpk = () => { spk.textContent = speakOn ? '🔊' : '🔇'; spk.setAttribute('aria-pressed', String(speakOn)); spk.setAttribute('aria-label', speakOn ? 'Reading answers aloud: on' : 'Reading answers aloud: off'); };
  paintSpk(); spk.onclick = () => { speakOn = !speakOn; pref.set(speakOn); paintSpk(); if (!speakOn) synth?.cancel(); };
  if (SR) {
    mic.onclick = () => {
      if (listening) { rec?.stop(); return; }
      synth?.cancel(); rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.interimResults = true; rec.maxAlternatives = 1; let finalText = '';
      rec.onstart = () => { listening = true; mic.textContent = '⏹'; mic.style.outline = '2px solid var(--neon)'; input.placeholder = 'Listening…'; };
      rec.onresult = (e) => { let t = ''; for (const r of e.results) { t += r[0].transcript; if (r.isFinal) finalText = t; } input.value = t; };
      rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') input.placeholder = 'Microphone is blocked. Allow it in your browser, or type instead.'; };
      rec.onend = () => { listening = false; mic.textContent = '🎤'; mic.style.outline = ''; if (!/Microphone/.test(input.placeholder)) input.placeholder = ''; if ((finalText || input.value).trim()) { voiceTurn = true; form.requestSubmit(); } };
      try { rec.start(); } catch { /* already started */ }
    };
  } else { mic.disabled = true; mic.title = 'Voice input is not supported in this browser (try Chrome, Edge or Safari)'; }
  wrap.append(mic, ...(synth ? [spk] : [])); form.append(wrap);
  return form.__voice = { say(text) {
    const wasVoice = voiceTurn; voiceTurn = false; if (!synth || !(speakOn || wasVoice) || !text) return;
    synth.cancel(); const u = new SpeechSynthesisUtterance(String(text).replace(/https?:\/\/\S+/g, 'a link').replace(/[#*_`]/g, '').slice(0, 600)); u.lang = navigator.language || 'en-US'; u.rate = 1; synth.speak(u);
  } };
}
let chatMem = {};
function initChat(box, form, input, o = {}) {
  const hist = o.hist || chatHist; const ctx = o.ctx || (() => chatCtx);
  const draw = () => { for (const item of [...inlineModelViewers]) if (item.box === box) { item.viewer.destroy(); inlineModelViewers.delete(item); } box.innerHTML = ''; if (!hist.length) renderMsg(box, 'bot', { reply: o.greet || window.__SITE?.ai?.greeting || 'Hi! I can find models, check colors in stock, compare products, estimate prices, and help design something new. Try: “find me a small blue dragon under $15”.' }); hist.forEach((m) => renderMsg(box, m.who, m.data)); };
  draw();
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); const text = input.value.trim(); if (!text) return; input.value = ''; hist.push({ who: 'me', data: text }); renderMsg(box, 'me', text);
    try { const history = hist.slice(0, -1).slice(-10).map((h) => h.who === 'me' ? { role: 'user', content: String(h.data) } : { role: 'assistant', content: String(h.data?.reply || '') }); const r = await api('/assistant', { body: { message: text, context: { ...ctx(), memory: chatMem, response_language: selectedLanguage() }, history } }); if (r.memory) chatMem = r.memory; r.__q = text; hist.push({ who: 'bot', data: r }); renderMsg(box, 'bot', r); form.__speak?.(r.reply); } catch (er) { renderMsg(box, 'bot', { reply: er.message }); }
  });
  /* Voice chat: talk to the assistant and hear it answer. Uses the browser's own speech tools, so it is free and nothing is recorded by the store. */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; const canSpeak = 'speechSynthesis' in window;
  let talkBack = false; try { talkBack = localStorage.getItem('i3d_talk') === '1'; } catch { /* ignore */ }
  const send = form.querySelector('.sendbtn, button[aria-label="Send"]');
  const selectedLanguage = () => { try { return localStorage.getItem('i3d_language') || 'en-US'; } catch { return 'en-US'; } };
  // Prefer a natural British English voice for English replies. Other selected languages keep their own locale.
  const speechLocale = () => /^en(?:-|$)/i.test(selectedLanguage()) ? 'en-GB' : selectedLanguage();
  const chooseSpeechVoice = (voices, locale) => {
    const matching = voices.filter(v => v.lang?.toLowerCase().replace('_','-') === locale.toLowerCase());
    if (/^en-GB$/i.test(locale)) {
      const preferred = matching.find(v => /\b(daniel|arthur|oliver|ryan|george|james)\b|google uk english male|microsoft.*(uk|united kingdom)/i.test(v.name));
      return preferred || matching.find(v => /male|man/i.test(v.name)) || matching[0]
        || voices.find(v => /^en-GB/i.test(v.lang || ''));
    }
    return matching[0] || voices.find(v => v.lang?.toLowerCase().startsWith(locale.slice(0,2).toLowerCase()));
  };
  const speak = (text) => {
    if (!canSpeak || !talkBack || !text) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text).replace(/https?:\/\/\S+/g, '').replace(/[#*_\x60]/g, '').slice(0, 700));
    u.lang = speechLocale();
    const voice = chooseSpeechVoice(speechSynthesis.getVoices(), u.lang);
    if (voice) { u.voice = voice; u.lang = voice.lang; }
    u.rate = /^en-GB/i.test(u.lang) ? 0.94 : 1;
    u.pitch = /^en-GB/i.test(u.lang) ? 0.92 : 1;
    speechSynthesis.speak(u);
  };
  const mkBtn = (cls, label, html) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'voicebtn ' + cls; b.setAttribute('aria-label', label); b.title = label; b.innerHTML = html; return b; };
  if (canSpeak && send) {
    const sp = mkBtn('vspeak', 'Read answers aloud', '\u{1F50A}'); sp.setAttribute('aria-pressed', String(talkBack)); sp.classList.toggle('on', talkBack);
    sp.addEventListener('click', () => { talkBack = !talkBack; sp.classList.toggle('on', talkBack); sp.setAttribute('aria-pressed', String(talkBack)); try { localStorage.setItem('i3d_talk', talkBack ? '1' : '0'); } catch { /* ignore */ } if (!talkBack) speechSynthesis.cancel(); else speak('Okay, I will read my answers out loud.'); });
    send.before(sp);
  }
  if (SR && send) {
    const mic = mkBtn('vmic', 'Talk to the assistant', '\u{1F3A4}'); let rec = null, live = false;
    const stop = () => { live = false; mic.classList.remove('rec'); mic.setAttribute('aria-pressed', 'false'); try { rec?.stop(); } catch { /* ignore */ } };
    mic.setAttribute('aria-pressed', 'false');
    mic.addEventListener('click', () => {
      if (live) return stop(); if (canSpeak) speechSynthesis.cancel();
      try { rec = new SR(); } catch { toast('Voice is not available in this browser.', 'bad'); return; }
      rec.lang = selectedLanguage(); rec.interimResults = false; rec.maxAlternatives = 1; live = true; mic.classList.add('rec'); mic.setAttribute('aria-pressed', 'true'); input.placeholder = 'Listening…';
      rec.onresult = (ev) => { const t = ev.results[0]?.[0]?.transcript || ''; if (t.trim()) { input.value = t.trim(); if (canSpeak && !talkBack) { talkBack = true; form.querySelector('.vspeak')?.classList.add('on'); form.querySelector('.vspeak')?.setAttribute('aria-pressed', 'true'); } form.requestSubmit(); } };
      rec.onerror = (ev) => { if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') toast('Please allow the microphone to talk to the assistant.', 'bad'); else if (ev.error !== 'no-speech' && ev.error !== 'aborted') toast('I could not hear that. Try again.', 'bad'); };
      rec.onend = () => { input.placeholder = o.placeholder || input.dataset.ph || input.placeholder.replace('Listening…', 'Type or tap the mic'); stop(); };
      try { rec.start(); } catch { stop(); }
    });
    send.before(mic);
  }
  form.__speak = speak;
  box.__draw = draw;
}
function openAI(text = '', slug = '') {
  chatCtx = slug ? { product_slug: slug } : {}; const p = $('#aip'); p.classList.add('open');
  const i = $('#aiq'); if (text) { i.value = text; $('#aiform').requestSubmit(); } else i.focus();
}
async function assistantPage(page) {
  const F = [['search', 'Natural-language search', '“find me a small blue dragon under $15” — no exact names needed.'], ['palette', 'Live color knowledge', 'Knows which filament colors are in stock right now and suggests alternatives.'], ['globe', 'Online model ideas', 'Can point you to Thingiverse, Printables and Google — always clearly separating online finds from real Isaiah 3D products.'], ['printer', 'Printing estimates', 'Explains print time, filament use, and what a design would cost to print.'], ['shield', 'Private by design', 'Never shares private information about the owner or administrators.'], ['search', 'Compares products', 'Side-by-side help choosing between Isaiah 3D models.']];
  page.innerHTML = `<div class="asst"><div><h1 class="ttl">${ic('bot', 30)} Isaiah 3D Assistant</h1><p class="muted lead2">One assistant for shopping and 3D modeling. Ask it anything — it knows the live catalog, today's filament colors, and how Isaiah 3D works.</p>
  <div class="fgrid2">${F.map(([i, t, d]) => `<div class="panel fmini"><span class="ico">${ic(i, 20)}</span><h3>${t}</h3><p class="muted small">${d}</p></div>`).join('')}</div></div>
  <div class="panel chatcard"><div class="chathead"><span class="tile">${ic('bot', 18)}</span><div><b>Isaiah 3D Assistant</b><small>Shopping + 3D model help</small></div></div><div class="chat" id="pc" aria-live="polite"></div>
  <form class="ai-form" id="pf"><label class="sr" for="pq">Message</label><input id="pq" placeholder="e.g. find me a small blue dragon under $15" autocomplete="off"><button class="sendbtn" aria-label="Send">${ic('send', 18)}</button></form></div></div>`;
  initChat($('#pc'), $('#pf'), $('#pq')); chatCtx = {};
}

/* ---------------- boot ---------------- */
async function safeNavigate() {
  try {
    await route();
  } catch (error) {
    const page = $('#page');
    if (!page) return;
    page.innerHTML = '<div class="panel center"><h2>This page could not be opened</h2><p class="muted">' + esc(error?.message || 'A page component failed to load.') + '</p><button class="btn primary" id="route-retry" type="button">Try this page again</button> <a class="btn" href="#/">Back to home</a></div>';
    $('#route-retry')?.addEventListener('click', () => { void safeNavigate(); }, { once: true });
  }
}
async function boot() {
  try {
    S = await api('/store', { timeoutMs: 15000 });
  } catch (err) {
    const A = window.API_BASE || '';
    let why = '';
    if (!A && /\\.github\\.io$/.test(location.hostname)) why = 'This website does not know where its server is yet. Owner: add the API_BASE repository variable in GitHub, then run the deploy workflow again.';
    else if (A && /failed to fetch|networkerror|load failed/i.test(err.message || '')) why = 'Could not reach the server at <b>' + A.replace(/</g, '') + '</b>. Check the server address and allowed origin settings.';
    else if (A) why = 'The server at <b>' + A.replace(/</g, '') + '</b> answered with a problem (' + String(err.message || 'unknown').replace(/</g, '').slice(0, 120) + ').';
    app.innerHTML = '<div class="wrap pad"><h1>Isaiah 3D</h1><p>The store could not finish loading. Please try again.</p>' + (why ? '<p class="muted small" style="max-width:640px">' + why + '</p>' : '') + '<button class="btn primary" id="boot-retry" type="button">Retry loading the store</button></div>';
    $('#boot-retry')?.addEventListener('click', () => { void boot(); }, { once: true });
    return;
  }
  try {
    shell();
  } catch (error) {
    console.error('Isaiah 3D shell initialization failed:', error);
    app.innerHTML = '<div class="wrap pad"><h1>Isaiah 3D</h1><p>The storefront could not finish initializing.</p><button class="btn primary" id="boot-retry" type="button">Retry loading the store</button></div>';
    $('#boot-retry')?.addEventListener('click', () => { void boot(); }, { once: true });
    return;
  }
  await safeNavigate();
  try { fx.start(); } catch (error) { console.error('Store visual effects could not start:', error); }
  if (safeSessionGet('i3d_edit')) import('./editor.js').then((m) => m.mountEditor()).catch((error) => console.error('Site editor failed to load:', error));
  window.addEventListener('hashchange', safeNavigate);
  setInterval(async () => {
    try {
      const s = await api('/store', { timeoutMs: 15000 });
      S.state = s.state;
      S.announcements = s.announcements;
      renderNotices();
    } catch { /* offline; the next refresh will retry */ }
  }, 120000);
}
/* Hidden shortcut (it only navigates; you still have to sign in, so it is not a password):
   1) type 00004221 anywhere outside a text field -> a bubble appears telling you to type 11114221 (a trick)
   2) the real answer is to type 00004221 again -> opens the admin sign-in. Anything else, including the 11114221
      the bubble asks for, sends the visitor back to the main page. */
(function adminShortcut() {
  // Step 1: type 00004221 -> a bubble asks for "11114221" (a decoy). Step 2: the real answer is 00004221 again -> admin.
  // Anything else (including 11114221) sends the visitor to the main page. Works from a keyboard, or on a phone by
  // tapping the Isaiah 3D logo five times (within 8 seconds) to open a small number box.
  const STEP1 = '00004221', STEP2 = '00004221';
  let buf = '', t = 0, armed = false, timer = 0, bubble = null, box = null;
  const closeBox = () => { box?.remove(); box = null; };
  const closeBubble = () => { armed = false; buf = ''; clearTimeout(timer); bubble?.remove(); bubble = null; };
  const toMain = () => { closeBubble(); closeBox(); location.hash = '#/'; };
  const showBubble = () => {
    closeBubble(); armed = true; bubble = document.createElement('div'); bubble.setAttribute('role', 'status'); bubble.textContent = "Remember this time, don't do the 0's. Instead do ones for them: type 11114221";
    bubble.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:10001;max-width:min(92vw,420px);padding:14px 18px;border-radius:14px;background:#0b1630;color:#e8f0ff;border:1px solid #2f6bff;box-shadow:0 0 24px #2f6bff66;font:600 15px/1.4 system-ui,sans-serif;text-align:center';
    document.body.appendChild(bubble); timer = setTimeout(() => { closeBubble(); closeBox(); }, 25000);
  };
  const finish = (code) => { // shared by keyboard + phone box
    if (!armed) { if (code === STEP1) showBubble(); else toMain(); return; }
    const ok = code === STEP2; closeBubble(); closeBox(); location.hash = ok ? '#/admin' : '#/';
  };
  document.addEventListener('keydown', (e) => {
    const el = e.target; if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
    if (e.key === 'Escape') { closeBubble(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || !/^\d$/.test(e.key)) { if (!/^(Shift|Tab)$/.test(e.key)) { if (armed && e.key.length === 1) toMain(); else buf = ''; } return; }
    const now = Date.now();
    if (armed) { buf += e.key; clearTimeout(timer); timer = setTimeout(closeBubble, 25000); if (buf.length >= STEP2.length) { const c = buf; buf = ''; finish(c); } return; }
    if (now - t > 2000) buf = ''; t = now;
    buf = (buf + e.key).slice(-STEP1.length);
    if (buf === STEP1) { buf = ''; showBubble(); }
  });
  // worker codes: any 6-12 digit number typed on the page (not in a field) is checked quietly after a short pause
  let wbuf = '', wtimer = 0;
  document.addEventListener('keydown', (e) => {
    const el = e.target; if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
    if (!/^\d$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) { wbuf = ''; return; }
    wbuf = (wbuf + e.key).slice(-12); clearTimeout(wtimer);
    wtimer = setTimeout(async () => { const c = wbuf; wbuf = ''; if (armed || c.length < 6 || c === STEP1 || c.endsWith(STEP1)) return; try { const r = await fetch('/api/worker/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c }) }).then((x) => x.json()); if (r.ok) { safeSessionSet('i3d_join', c); location.hash = '#/join'; } } catch { /* ignore */ } }, 1400);
  });
  let taps = [];
  document.addEventListener('click', (e) => {
    if (!e.target.closest('a.logo')) return; const n = Date.now(); taps = taps.filter((x) => n - x < 8000); taps.push(n); if (taps.length < 5 || box) return; taps = [];
    box = document.createElement('form'); box.setAttribute('aria-label', 'Code entry');
    box.style.cssText = 'position:fixed;left:50%;top:84px;transform:translateX(-50%);z-index:10000;display:flex;gap:8px;padding:12px;border-radius:14px;background:#0b1630;border:1px solid #2f6bff;box-shadow:0 0 24px #2f6bff66';
    box.innerHTML = '<input inputmode="numeric" autocomplete="off" pattern="[0-9]*" maxlength="8" placeholder="Code" aria-label="Code" style="width:9.5em;padding:10px;border-radius:10px;border:1px solid #2f6bff88;background:#050b1a;color:#e8f0ff;font:600 18px system-ui;letter-spacing:.15em"><button class="btn primary" type="submit">Go</button>';
    const inp = box.querySelector('input');
    box.onsubmit = (ev) => { ev.preventDefault(); const c = inp.value.trim(); inp.value = ''; finish(c); if (armed) inp.focus(); };
    document.body.appendChild(box); inp.focus(); setTimeout(closeBox, 60000);
  });
})();
;
boot();
