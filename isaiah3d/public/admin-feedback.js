/* Versioned admin entry for the automatic model feedback loop. */
import { $, $$, esc, money, mins, fmtDate, api, apiPage, toast, shrinkImage, fileToB64 } from './util.js';

let me = null, allPerms = [], root = null, S = null;
const STATUSES = ['received', 'approved', 'printing', 'ready', 'completed', 'cancelled'];
const COLORS = ['Black', 'White', 'Blue', 'Red', 'Green', 'Purple', 'Orange', 'Yellow', 'Pink', 'Grey', 'Silver', 'Gold', 'Teal', 'Clear'];
const SECTIONS = [
  ['dashboard', 'Home', 'dashboard'], ['orders', 'Orders', 'orders'], ['setup', '+ Add an item', 'products'], ['products', 'Products', 'products'], ['queue', 'Print queue', 'orders'], ['custom', 'Custom orders', 'custom'], ['site', 'Site editor (look & layout)', 'design'], ['aibrain', 'AI knowledge', 'ai'], ['inventory', 'Inventory', 'products'],
  ['reviews', 'Reviews', 'reviews'], ['photos', 'Printed photos', 'photos'], ['filament', 'Filament', 'filament'], ['categories', 'Categories', 'categories'],
  ['bundles', 'Bundles', 'bundles'], ['discounts', 'Discounts', 'discounts'], ['requests', 'Product requests', 'requests'], ['suggestions', 'Suggestions', 'requests'],
  ['announcements', 'Announcements', 'announcements'], ['settings', 'Settings', 'settings'], ['health', 'System health', 'health'], ['activity', 'Activity log', 'activity'], ['staff', 'Staff & permissions', 'owner'],
  ['aiteach', 'Teach the AI', 'aiteach'], ['unknownwords', 'Unknown model words', 'aiteach'], ['partners', 'Partners', 'owner'], ['partneritems', 'Partner items', 'owner'], ['messages', 'Messages', 'partner'],
];
const can = (p) => me && (p === 'aiteach' ? (me.role === 'owner' || me.perms.includes('aiteach') || (me.role !== 'partner' && me.perms.includes('ai'))) : p === 'partner' ? (me.role === 'partner' || me.role === 'owner') : p === 'owner' ? me.role === 'owner' : p === 'bundles' ? me.role !== 'partner' && can('products') : (me.role === 'owner' || me.perms.includes(p)));
const dollars = (c) => ((Number(c) || 0) / 100).toFixed(2);
const pill = (cls, t) => `<span class="pill ${cls}">${esc(t)}</span>`;
const fmtAt = (s) => (s ? new Date(s).toLocaleString() : '—');
const err = (e) => toast(e.message || 'Something went wrong', 'bad');
const run = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { err(e); return null; } };

export async function mountAdmin(page, seg, ctx) {
  S = ctx.S; root = page; document.title = 'Admin | Isaiah 3D';
  const st = await api('/admin/status'); me = st.admin; allPerms = st.allPerms;
  if (st.needsSetup) return setup(page);
  if (!me) return login(page);
  const sec = seg[0] || 'dashboard';
  const MAIN = ['dashboard', 'orders', 'setup', 'products', 'queue', 'custom', 'messages', 'aiteach', 'unknownwords', 'partners', 'partneritems'];
  const link = ([k, l]) => `<a href="#/admin/${k}" ${k === sec ? 'aria-current="page"' : ''}>${esc(l)}${k === 'messages' && me.unread ? ` <span class="pill warn">${me.unread}</span>` : ''}${k === 'partners' && me.unread ? ` <span class="pill warn">${me.unread}</span>` : ''}</a>`;
  const vis = SECTIONS.filter(([k, , p]) => can(p) && !(k === 'aiteach' && can('ai'))); const main = vis.filter(([k]) => MAIN.includes(k)); const more = vis.filter(([k]) => !MAIN.includes(k));
  const nav = main.map(link).join('') + (more.length ? `<details class="adminmore" ${more.some(([k]) => k === sec) ? 'open' : ''}><summary>More…</summary>${more.map(link).join('')}</details>` : '');
  page.innerHTML = `<div class="admin"><aside class="panel adminnav" aria-label="Admin sections"><p class="small muted">Signed in as<br><b>${esc(me.name)}</b> (${me.role === 'owner' ? 'Administrator' : me.role === 'partner' ? 'Partner' : 'Staff'})${me.role === 'partner' && me.codename ? `<br><span class="muted">Secret name: <b>${esc(me.codename)}</b></span>` : ''}</p><nav>${nav}</nav><button class="btn sm" id="lo" style="margin-top:12px">Sign out</button></aside><section id="adm" aria-live="polite"></section></div>`;
  $('#lo').onclick = async () => { await api('/admin/logout', { method: 'POST', body: {} }); location.hash = '#/admin'; location.reload(); };
  const body = $('#adm'); body.innerHTML = '<div class="skeleton" style="min-height:200px"></div>';
  const map = { dashboard, site: siteEditor, aibrain: withCreator(aiBrain), aiteach: withCreator((el) => aiBrain(el, true)), unknownwords: unknownWords, setup: quickSetup, products, inventory, orders, queue, custom, reviews, photos, filament, categories, bundles, discounts, requests: () => requests('request'), suggestions: () => requests('suggestion'), announcements, settings, health, activity, staff, partners, partneritems, messages };
  const need = SECTIONS.find(([k]) => k === sec)?.[2];
  if (!map[sec] || (need && !can(need))) { body.innerHTML = '<div class="panel"><h2>Not available</h2><p class="muted">You do not have access to this section.</p></div>'; return; }
  try { await map[sec](body, seg.slice(1)); } catch (e) { body.innerHTML = `<div class="panel"><h2>Something went wrong</h2><p class="muted">${esc(e.message)}</p></div>`; }
}

/* ---------- auth ---------- */
function authForm(page, title, intro, fields, onSubmit, btn) {
  page.innerHTML = `<form class="panel" id="af" style="max-width:420px;margin:30px auto" novalidate><h1>${title}</h1><p class="muted">${intro}</p>${fields.map(([id, label, type, ac]) => `<label for="${id}">${label}</label><input id="${id}" type="${type}" autocomplete="${ac}" required>`).join('')}<p class="err small" id="ae" role="alert"></p><button class="btn primary" style="width:100%">${btn}</button></form>`;
  $('#af').onsubmit = async (e) => { e.preventDefault(); try { await onSubmit(Object.fromEntries(fields.map(([id]) => [id, $('#' + id).value]))); } catch (x) { $('#ae').textContent = x.message; } };
}
function login(page) {
  authForm(page, 'Admin sign in', 'Private area for Isaiah 3D administrators.', [['email', 'Email', 'email', 'username'], ['password', 'Password', 'password', 'current-password']], async (v) => { await api('/admin/login', { body: { ...v, shared: $('#shared').checked } }); location.reload(); }, 'Sign in');
  $('#ae').insertAdjacentHTML('beforebegin', '<p class="small muted" style="margin:.6rem 0">You only sign in once on each device — after that the secret code takes you straight in.</p><label class="chip" style="margin:.2rem 0 .8rem"><input type="checkbox" id="shared"> This is a shared or public computer (sign me out after 12 hours)</label>');
}
function setup(page) { authForm(page, 'Create the administrator account', 'First-time setup. This account owns the store and can add staff later. Use a password of 10+ characters.', [['name', 'Your name', 'text', 'name'], ['email', 'Email', 'email', 'username'], ['password', 'Password', 'password', 'new-password']], async (v) => { await api('/admin/setup', { body: v }); await api('/admin/login', { body: { email: v.email, password: v.password } }); location.reload(); }, 'Create account'); }

/* ---------- helpers ---------- */
const table = (cols, rows) => `<div class="tablewrap"><table class="data"><thead><tr>${cols.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${cols.length}" class="muted">Nothing here yet.</td></tr>`}</tbody></table></div>`;
const head = (t, extra = '') => `<div class="row" style="justify-content:space-between;margin-bottom:12px"><h1 style="margin:0">${t}</h1>${extra}</div>`;
const reload = () => mountAdmin(root, location.hash.replace(/^#\/admin\/?/, '').split('?')[0].split('/').filter(Boolean), { S });

/* ---------- dashboard ---------- */
async function dashboard(el) {
  const d = await api('/admin/dashboard'); const st = d.state;
  el.innerHTML = `${head('Dashboard')}
  ${st.shutdown ? `<div class="callout bad" role="alert"><b>Emergency shutdown is ON.</b> ${esc(st.shutdownMessage)}</div>` : ''}
  ${st.paused ? `<div class="callout warn"><b>Pause mode is ON.</b> Order timers are paused. ${esc(st.pauseMessage)}</div>` : ''}
  ${d.partner ? `<div class="panel" style="margin:10px 0 14px"><h2>Publisher availability</h2><p class="muted">When vacation mode is on, your models remain visible but customers cannot order them. Your account and existing order history stay available.</p><label class="chip"><input type="checkbox" id="partner-vacation" ${d.vacation ? 'checked' : ''}> On vacation — temporarily pause orders for all my models</label><div style="margin-top:8px"><input id="partner-vacation-message" maxlength="240" value="${esc(d.vacation_message || '')}" placeholder="Optional message for customers" style="width:100%"></div><button class="btn sm primary" id="save-partner-vacation" style="margin-top:8px">Save availability</button></div>` : ''}
  ${d.partner && d.unread ? `<div class="callout"><b>You have ${d.unread} new message${d.unread > 1 ? 's' : ''} from the owner.</b> <a href="#/admin/messages">Read</a></div>` : ''}${d.partner && d.pending_approval ? `<div class="callout warn">${d.pending_approval} of your item${d.pending_approval > 1 ? 's are' : ' is'} waiting for the owner's approval before going live.</div>` : ''}${!d.partner && d.partner_unread ? `<div class="callout"><b>${d.partner_unread} unread message${d.partner_unread > 1 ? 's' : ''} from partners.</b> <a href="#/admin/partners">Open</a></div>` : ''}${!d.partner && d.partner_pending ? `<div class="callout warn"><b>${d.partner_pending} partner item${d.partner_pending > 1 ? 's need' : ' needs'} your approval.</b> <a href="#/admin/partneritems">Review</a></div>` : ''}
  <div class="row" style="gap:10px;flex-wrap:wrap;margin:6px 0 14px"><a class="btn primary" href="#/admin/setup">+ Add an item</a><a class="btn" href="#/admin/orders">Orders</a><a class="btn" href="#/admin/queue">Print queue</a><a class="btn" href="#/admin/custom">Custom orders</a>${can('settings') ? '<a class="btn" href="#/admin/settings">Pause / shutdown</a>' : ''}</div>
  <p class="muted">Today is ${esc(st.weekday)}. ${st.canOrder ? 'Customers can order.' : esc(st.reason)} Timer ${st.timerActiveToday ? '<b>is counting today</b>' : 'is <b>not counting</b> today'} (only Monday–Friday count).</p>
  <div class="grid">
    <div class="stat"><b>${d.open_orders}</b>Open orders</div>
    <div class="stat"><b style="color:var(--ok)">${d.timer_counts.green}</b>Green</div><div class="stat"><b style="color:var(--warn)">${d.timer_counts.yellow}</b>Yellow</div><div class="stat"><b style="color:var(--bad)">${d.timer_counts.red}</b>Red</div>
    <div class="stat"><b>${d.cancel_requests}</b>Cancel requests</div><div class="stat"><b>${d.pending_designs}</b>Designs to review</div><div class="stat"><b>${d.pending_reviews}</b>Reviews to approve</div><div class="stat"><b>${d.new_requests + d.new_suggestions}</b>New ideas</div>
  </div>
  ${d.red_orders.length ? `<div class="callout bad" style="margin-top:14px"><b>Needs immediate attention:</b> ${d.red_orders.map((o) => `<a href="#/admin/orders/${o.id}">${esc(o.number)}</a> (${o.days} active days)`).join(', ')}</div>` : ''}
  <div class="grid two" style="margin-top:14px">
    <div class="panel"><h2>Low stock</h2>${d.low_stock.length ? `<ul>${d.low_stock.map((p) => `<li>${esc(p.name)}: ${p.stock} left</li>`).join('')}</ul>` : '<p class="muted">All products are well stocked.</p>'}</div>
    <div class="panel"><h2>Low filament</h2>${d.low_filament.length ? `<ul>${d.low_filament.map((s) => `<li>${esc(s.material)} ${esc(s.color)}: ${s.grams} g</li>`).join('')}</ul>` : '<p class="muted">All spools look fine.</p>'}</div>
  </div>
  <div class="panel" style="margin-top:14px"><h2>Recent activity</h2>${d.recent.map((r) => `<p class="small">${fmtAt(r.at)} · <b>${esc(r.admin)}</b> · ${esc(r.action)} ${esc(r.detail)}</p>`).join('') || '<p class="muted">No activity yet.</p>'}</div>
  ${d.has_sample && can('settings') ? `<div class="callout" style="margin-top:14px"><b>Sample catalog is loaded.</b> Remove it when you have your own products. <button class="btn sm" id="rs">Remove sample data</button></div>` : ''}`;
  $('#rs')?.addEventListener('click', async () => { if (confirm('Remove all sample products, bundles and announcements?')) { await run(() => api('/admin/remove-sample', { body: {} }), 'Sample data removed'); reload(); } });
  $('#save-partner-vacation')?.addEventListener('click', async () => { const active = $('#partner-vacation').checked; const message = $('#partner-vacation-message').value.trim(); if (await run(() => api('/admin/partner/vacation', { body: { active, message } }), active ? 'Vacation mode enabled' : 'Vacation mode disabled')) reload(); });
}

const PAGE = 60;
const pager = (total, page, base) => { const pages = Math.max(1, Math.ceil(total / PAGE)); return `<div class="row" style="margin-top:12px;align-items:center"><span class="muted small">${total.toLocaleString()} total</span>${page > 1 ? `<a class="chip" href="${base}page=${page - 1}">← Previous</a>` : ''}<span class="small">Page ${page} of ${pages}</span>${page < pages ? `<a class="chip" href="${base}page=${page + 1}">Next →</a>` : ''}</div>`; };
const hashQ = () => new URLSearchParams(location.hash.split('?')[1] || '');
const searchBox = (val, ph) => `<form class="row" id="srch" role="search" style="margin:10px 0"><input id="srch_q" type="search" value="${esc(val)}" placeholder="${ph}" aria-label="${ph}" style="max-width:340px"><button class="btn" type="submit">Search</button></form>`;
const wireSearch = (base, extra = '') => { $('#srch').onsubmit = (e) => { e.preventDefault(); location.hash = `${base}?${extra}q=${encodeURIComponent($('#srch_q').value.trim())}`; }; };

/* ---------- products ---------- */
async function products(el, [id]) {
  if (id) return productForm(el, id);
  const hq = hashQ(), page = Math.max(1, +hq.get('page') || 1), sq = hq.get('q') || '';
  const { items: list, total } = await apiPage(`/admin/products?limit=${PAGE}&page=${page}&q=${encodeURIComponent(sq)}`);
  el.innerHTML = `${head('Products', '<a class="btn primary" href="#/admin/products/new">+ Add product</a>')}${searchBox(sq, 'Search products')}
  ${table(['Product', 'Status', 'Price', 'Stock', 'Colors', ''], list.map((p) => `<tr><td><b>${esc(p.name)}</b>${p.vendor_id ? ` <span class="pill">${esc(p.maker)}</span>` : ''}${p.is_sample ? ' <span class="muted small">(sample)</span>' : ''}</td><td>${pill(p.status === 'published' ? 'ok' : p.status === 'draft' ? 'warn' : '', p.status.replace('_', ' '))}</td><td>${money(p.price_cents)}${p.price_override ? ' <span class="small muted">(manual)</span>' : ''}</td><td>${p.stock == null ? 'Made to order' : p.stock}</td><td>${p.colors.map((c) => `<span title="${esc(c.name)}${c.available ? '' : ' (unavailable)'}" style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${c.hex};margin-right:3px;opacity:${c.available ? 1 : .25};border:1px solid #fff4"></span>`).join('')}</td><td><a class="btn sm" href="#/admin/products/${p.id}">Edit</a> <button class="btn sm danger" type="button" data-product-delete="${p.id}" title="Delete product" aria-label="Delete ${esc(p.name)}">🗑</button></td></tr>`))}${pager(total, page, '#/admin/products?q=' + encodeURIComponent(sq) + '&')}`;
  wireSearch('#/admin/products');
  el.onclick = async (e) => {
    const b = e.target.closest("[data-product-delete]");
    if (!b) return;
    const p = list.find((x) => x.id === +b.dataset.productDelete);
    if (!p) return;
    if (!confirm(`Permanently delete "${p.name}" from the website? Its reviews and printed-photo entries will be removed, and bundles containing it will be disabled. This cannot be undone.`)) return;
    b.disabled = true;
    const r = await run(() => api("/admin/products/" + p.id, { method: "DELETE" }), "Product permanently deleted");
    if (r) reload(); else b.disabled = false;
  };
}
async function productForm(el, id) {
  const [cats, p0, spoolList] = await Promise.all([api('/admin/category-choices'), id === 'new' ? null : api('/admin/preview/' + id), api('/admin/spools').catch(() => [])]);
  const savedColorOptions = await api('/admin/color-options');
  const COLOR_CHOICES = [...new Set([...COLORS, ...(savedColorOptions.colors || [])])];
  const p = p0 || { name: '', description: '', status: 'draft', colors: [], qualities: ['standard'], images: [], videos: [], show_model: false, material: 'PLA', size_mm: 80, detail: 'medium', stock: 0, low_stock_at: 3, price_cents: 0, made_to_order: false, limited: false, featured: false, tags: '', compat_materials: '' };
  let images = [...(p.images || [])], videos = [...(p.videos || [])], model = p.model_file || '';
  const names = p.colors.map((c) => c.name || c);
  el.innerHTML = `${head(id === 'new' ? 'New product' : 'Edit: ' + esc(p.name), '<a class="btn sm" href="#/admin/products">← All products</a>')}
  <form class="panel" id="pf" novalidate><div class="grid two">
    <div><label for="f_name">Name</label><input id="f_name" value="${esc(p.name)}" required>
    <label for="f_desc">Description</label><textarea id="f_desc" rows="4">${esc(p.description)}</textarea>
    <label for="f_cat">Category</label><select id="f_cat"><option value="">None</option>${cats.map((c) => `<option value="${c.id}" ${c.id === p.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
    <label for="f_status">Status</label><select id="f_status">${[['draft', 'Draft (hidden)'], ['published', 'Published'], ['coming_soon', 'Coming Soon'], ['hidden', 'Hidden']].concat(p.status === 'pending' ? [['pending', 'Waiting for owner approval']] : []).map(([v, l]) => `<option value="${v}" ${v === p.status ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <label for="f_tags">Search tags</label><input id="f_tags" value="${esc(p.tags)}" placeholder="dragon fantasy desk">
    <label class="chip"><input type="checkbox" id="f_auto" ${p.auto_colors ? 'checked' : ''}> Offer every color I have filament for (new filament is added automatically)</label>
    <fieldset><legend>Available colors (hidden automatically when filament runs out)</legend><div class="row">${COLOR_CHOICES.map((c) => `<label class="chip"><input type="checkbox" name="color" value="${c}" ${names.includes(c) ? 'checked' : ''}> ${c}</label>`).join('')}</div></fieldset>
    <fieldset><legend>Print quality options</legend><div class="row">${['fast', 'standard', 'high'].map((q) => `<label class="chip"><input type="checkbox" name="qual" value="${q}" ${(p.qualities || []).includes(q) ? 'checked' : ''}> ${q}</label>`).join('')}</div></fieldset></div>
    <div><div class="grid"><div><label for="f_mat">Material</label><select id="f_mat">${['PLA', 'PETG', 'ABS', 'TPU'].map((m) => `<option ${m === p.material ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
    <div><label for="f_size">Size (mm, tallest)</label><input id="f_size" type="number" min="5" value="${p.size_mm || 80}"></div>
    <div><label for="f_detail">Detail</label><select id="f_detail">${['low', 'medium', 'high', 'ultra'].map((m) => `<option ${m === p.detail ? 'selected' : ''}>${m}</option>`).join('')}</select></div></div>
    <p class="small muted">Leave the estimates blank to calculate them automatically from size, detail and material.</p>
    <div class="grid"><div><label for="f_g">Filament used (g)</label><input id="f_g" type="number" min="0" step="0.1" value="${p.filament_g || ''}"></div><div><label for="f_m">Filament used (meters)</label><input id="f_m" type="number" min="0" step="0.01" value="${p.filament_m || ''}" placeholder="e.g. 3.7"></div><div><label for="f_min">Print time (min)</label><input id="f_min" type="number" min="0" value="${p.print_min || ''}"></div><div><label for="f_w">Weight (g)</label><input id="f_w" type="number" min="0" step="0.1" value="${p.weight_g || ''}"></div></div>
    <p class="small muted">Enter the actual slicer filament length in meters when you know it. Automatic pricing uses this amount; if left blank, the store estimates length from grams.</p>
    <label for="f_dims">Dimensions</label><input id="f_dims" value="${esc(p.dims || '')}" placeholder="auto">
    <label for="f_compat">Compatible materials</label><input id="f_compat" value="${esc(p.compat_materials || '')}" placeholder="PLA, PETG">
    <div class="panel" style="margin-top:10px"><b>Price</b><p class="small muted" id="sug"></p><div class="row"><input id="f_price" type="number" step="0.01" min="0" value="${dollars(p.price_cents)}" aria-label="Price in dollars" style="max-width:140px"><label class="chip"><input type="checkbox" id="f_ovr" ${p.price_override ? 'checked' : ''}> Use my price (override automatic)</label></div></div>
    <div class="grid" style="margin-top:10px"><div><label for="f_stock">Stock</label><input id="f_stock" type="number" min="0" value="${p.stock ?? 0}"></div><div><label for="f_low">Low-stock warning at</label><input id="f_low" type="number" min="0" value="${p.low_stock_at ?? 3}"></div></div>
    <div class="row" style="margin-top:8px"><label class="chip"><input type="checkbox" id="f_mto" ${p.made_to_order ? 'checked' : ''}> Made to order</label><label class="chip"><input type="checkbox" id="f_lim" ${p.limited ? 'checked' : ''}> Limited release (uses stock as quantity)</label><label class="chip"><input type="checkbox" id="f_feat" ${p.featured ? 'checked' : ''}> Featured</label></div></div></div>
    <h2>Media</h2><div class="row"><label class="btn sm">Add pictures (up to 10)<input type="file" id="up_img" accept="image/*" multiple hidden></label><label class="btn sm">Add videos (up to 5)<input type="file" id="up_vid" accept="video/mp4,video/webm,.mp4,.webm" multiple hidden></label><label class="btn sm">3D file (STL)<input type="file" id="up_3d" accept=".stl" hidden></label></div>
    <label class="chip" style="margin-top:10px"><input type="checkbox" id="f_show3d" ${p.show_model ? 'checked' : ''}> Show the generated 3D model on the customer product page</label><p class="small muted">When enabled, customers can rotate the attached 3D model. Upload or generate an STL first.</p>
    <div id="media" class="row" style="margin-top:8px"></div>
    <div class="row" style="margin-top:16px"><button class="btn primary" type="submit">Save</button><button type="button" class="btn" id="pub">Save &amp; publish</button>${id !== 'new' ? `<a class="btn" target="_blank" rel="noopener" href="/p/${esc(p.slug)}">View public page</a><a class="btn" href="/api/products/${esc(p.slug)}/qr.svg?download=1">Download QR code</a><button type="button" class="btn danger" id="del">Delete</button>` : ''}</div></form>
    ${id !== 'new' ? `<p class="small muted">Draft and hidden products are not shown to customers. Use the public page link to preview published items.</p>` : ''}`;
  const media = () => { $('#media').innerHTML = images.map((u, i) => `<span class="panel" style="padding:6px"><img src="${esc(u)}" alt="" width="70" height="70" style="object-fit:cover;border-radius:8px"><button type="button" class="btn sm" data-rm="i${i}" aria-label="Remove picture ${i + 1}">✕</button></span>`).join('') + videos.map((u, i) => `<span class="pill">Video ${i + 1} <button type="button" class="btn sm" data-rm="v${i}" aria-label="Remove video">✕</button></span>`).join('') + (model ? `<span class="pill">3D file attached <button type="button" class="btn sm" data-rm="m" aria-label="Remove 3D file">✕</button></span>` : ''); };
  media(); $('#media').onclick = (e) => { const k = e.target.dataset.rm; if (!k) return; if (k[0] === 'i') images.splice(+k.slice(1), 1); else if (k[0] === 'v') videos.splice(+k.slice(1), 1); else model = ''; media(); };
  const upload = async (file, shrink) => (await api('/admin/upload', { body: { data: shrink ? await shrinkImage(file) : await fileToB64(file) } })).url;
  $('#up_img').onchange = async (e) => { for (const f of e.target.files) { if (images.length >= 10) { toast('A product can have at most 10 photos.', 'bad'); break; } const u = await run(() => upload(f, true)); if (u) images.push(u); } media(); e.target.value = ''; };
  $('#up_vid').onchange = async (e) => { for (const f of e.target.files) { if (videos.length >= 5) { toast('A product can have at most 5 videos.', 'bad'); break; } const u = await run(() => upload(f)); if (u) videos.push(u); } media(); e.target.value = ''; };
  $('#up_3d').onchange = async (e) => { const u = await run(() => upload(e.target.files[0])); if (u) model = u; media(); };
  const sug = async () => { try { const grams = $('#f_g').value || p.filament_g || 10; const minutes = $('#f_min').value || p.print_min || 60; const meters = $('#f_m').value; const r = await api(`/admin/price-calc?grams=${grams}&minutes=${minutes}&meters=${encodeURIComponent(meters)}`); $('#sug').textContent = `Suggested price: Fast ${money(r.fast)} · Standard ${money(r.standard)} · High ${money(r.high)}`; } catch { /* ignore */ } };
  $('#f_g').oninput = $('#f_m').oninput = $('#f_min').oninput = sug; sug();
  const save = async (status) => {
    const b = { name: $('#f_name').value, description: $('#f_desc').value, category_id: $('#f_cat').value, status: status || $('#f_status').value, tags: $('#f_tags').value, colors: $$('input[name=color]:checked', el).map((x) => x.value), qualities: $$('input[name=qual]:checked', el).map((x) => x.value), material: $('#f_mat').value, size_mm: $('#f_size').value, detail: $('#f_detail').value, filament_g: $('#f_g').value, filament_m: $('#f_m').value, print_min: $('#f_min').value, weight_g: $('#f_w').value, dims: $('#f_dims').value, compat_materials: $('#f_compat').value, price: $('#f_price').value, price_override: $('#f_ovr').checked, stock: $('#f_stock').value, low_stock_at: $('#f_low').value, made_to_order: $('#f_mto').checked, limited: $('#f_lim').checked, featured: $('#f_feat').checked, images, videos, model_file: model, show_model: $('#f_show3d').checked, auto_colors: $('#f_auto').checked };
    if (!b.name.trim()) return toast('Please enter a product name.', 'bad');
    const r = await run(() => (id === 'new' ? api('/admin/products', { body: b }) : api('/admin/products/' + id, { method: 'PUT', body: b })), 'Saved');
    if (r) {
      if (id === 'new') location.hash = '#/admin/products/' + r.id; else reload();
    }
  };
  $('#pf').onsubmit = (e) => { e.preventDefault(); save(); }; $('#pub').onclick = () => save('published');
  $('#del')?.addEventListener('click', async () => { if (confirm('Delete this product permanently? Its reviews, recent-print entries, and bundle listings will also be removed or disabled.')) { const r = await run(() => api('/admin/products/' + id, { method: 'DELETE' }), 'Deleted'); if (r) location.hash = '#/admin/products'; } });
}

/* ---------- inventory ---------- */
async function inventory(el) {
  const hq = hashQ(), sq = hq.get('q') || '';
  const [{ items: list, total }, spools] = await Promise.all([apiPage(`/admin/products?limit=200&q=${encodeURIComponent(sq)}`), api('/admin/spools').catch(() => [])]);
  el.innerHTML = `${head('Inventory')}${searchBox(sq, 'Search products')}<p class="muted">Correct stock counts here. Colors switch off automatically when the matching filament runs out (see Filament).</p>
  ${table(['Product', 'Stock', 'Warn at', 'Colors right now', ''], list.filter((p) => !p.made_to_order || p.limited).map((p) => `<tr data-id="${p.id}"><td>${esc(p.name)}</td><td><input type="number" min="0" value="${p.stock ?? 0}" class="s" aria-label="Stock for ${esc(p.name)}" style="width:90px"></td><td><input type="number" min="0" value="${p.low_stock_at}" class="l" aria-label="Warning level" style="width:70px"></td><td>${p.colors.map((c) => pill(c.available ? (c.low ? 'warn' : 'ok') : 'bad', c.name + (c.available ? (c.low ? ' low' : '') : ' out'))).join(' ')}</td><td><button class="btn sm sv">Save</button></td></tr>`))}
  <h2 style="margin-top:20px">Filament overview</h2>${table(['Material', 'Color', 'Grams left'], spools.map((s) => `<tr><td>${esc(s.material)}</td><td>${esc(s.color)}</td><td>${Math.round(s.grams)} g ${s.grams <= 0 ? pill('bad', 'empty') : s.grams < 150 ? pill('warn', 'low') : ''}</td></tr>`))}`;
  wireSearch('#/admin/inventory'); if (total > list.length) el.insertAdjacentHTML('beforeend', `<p class="muted small">Showing the first ${list.length} of ${total.toLocaleString()} products. Use search to find a specific one.</p>`);
  el.onclick = async (e) => { const b = e.target.closest('.sv'); if (!b) return; const tr = b.closest('tr'); const p = list.find((x) => x.id === +tr.dataset.id); await run(() => api('/admin/products/' + p.id, { method: 'PUT', body: { ...p, colors: p.colors.map((c) => c.name), price: dollars(p.price_cents), price_override: p.price_override, stock: $('.s', tr).value, low_stock_at: $('.l', tr).value } }), 'Inventory updated'); };
}

/* ---------- orders ---------- */
async function orders(el, [id]) {
  if (id) return orderDetail(el, id);
  const f = new URLSearchParams(location.hash.split('?')[1] || '').get('s') || 'open';
  const hq2 = hashQ(), page = Math.max(1, +hq2.get('page') || 1), sq = hq2.get('q') || '';
  const { items: list, total } = await apiPage(`/admin/orders?status=${f === 'all' ? '' : f}&limit=${PAGE}&page=${page}&q=${encodeURIComponent(sq)}`);
  el.innerHTML = `${head('Orders')}${searchBox(sq, 'Search by order number, name or email')}<div class="row" role="group" aria-label="Filter orders">${['open', 'all', ...STATUSES].map((s) => `<a class="chip" ${s === f ? 'aria-current="true" style="border-color:var(--neon)"' : ''} href="#/admin/orders?s=${s === 'all' ? '' : s}">${s}</a>`).join('')}</div>
  ${table(['Order', 'Customer', 'Items', 'Total', 'Status', 'Timer', 'Estimated'], list.map((o) => `<tr><td><a href="#/admin/orders/${o.id}"><b>${esc(o.number)}</b></a>${o.cancel_request === 'requested' ? ' ' + pill('warn', 'cancel?') : ''}${o.vendor_id ? ` <span class="pill">${esc(o.maker)}</span>` : ''}</td><td>${esc(o.name)}</td><td>${o.items.map((l) => `${l.qty}× ${esc(l.name)}`).join(', ')}</td><td>${money(o.total_cents)}</td><td>${pill('', o.status)}</td><td>${timer(o.timer)}</td><td>${o.est_date ? fmtDate(o.est_date) : '—'}</td></tr>`))}${pager(total, page, `#/admin/orders?s=${f === 'all' ? '' : f}&q=${encodeURIComponent(sq)}&`)}`;
  wireSearch('#/admin/orders', `s=${f === 'all' ? '' : f}&`);
}
const timer = (t) => t.color === 'done' ? pill('done', 'done') : `${pill(t.color, t.days + ' active day' + (t.days === 1 ? '' : 's'))}${t.state === 'paused' ? ` <span class="small muted">paused: ${esc(t.why)}</span>` : ''}`;
async function orderDetail(el, id) {
  const o = await api('/admin/orders/' + id);
  el.innerHTML = `${head(esc(o.number), '<a class="btn sm" href="#/admin/orders">← All orders</a>')}
  <div class="grid two"><div class="panel"><h2>Order</h2><p>${timer(o.timer)}</p><p class="small">Placed ${fmtDate(o.placed_date)} · ${pill('', o.status)} ${o.completed_date ? '· Closed ' + fmtDate(o.completed_date) : ''}</p>
    ${table(['Item', 'Color', 'Quality', 'Qty', 'Price'], o.items.map((l) => `<tr><td>${esc(l.name)}</td><td>${esc(l.color || '—')}</td><td>${esc(l.quality || '')}</td><td>${l.qty}</td><td>${money(l.unit_cents)}</td></tr>`))}
    <p>Subtotal ${money(o.subtotal_cents)}${o.discount_cents ? ` · Discount ${esc(o.discount_code)} −${money(o.discount_cents)}` : ''} · <b>Total ${money(o.total_cents)}</b>${o.price_override ? ' (adjusted)' : ''}</p>
    ${o.notes ? `<p><b>Customer note:</b> ${esc(o.notes)}</p>` : ''}${o.cancel_request === 'requested' ? `<div class="callout warn"><b>Cancellation requested.</b> ${esc(o.cancel_reason)}<div class="row" style="margin-top:8px"><button class="btn sm" id="ca">Approve</button><button class="btn sm danger" id="cr">Reject</button></div></div>` : ''}
    ${o.designs.length ? `<h3>Custom designs</h3>${o.designs.map((d) => `<p class="small">${esc(d.prompt)} · ${pill(d.status === 'approved' ? 'ok' : 'warn', d.status)} <a href="#/admin/custom">review</a></p>`).join('')}` : ''}</div>
  <div class="panel"><h2>Customer (private)</h2><p>${esc(o.name)}<br><a href="mailto:${esc(o.email)}">${esc(o.email)}</a></p><p class="small">Connection: ${esc(o.relation)} ${esc(o.relation_other || '')}${o.school ? '<br>School/grade: ' + esc(o.school) : ''}</p>
    ${me.role === 'owner' ? `<p class="small">Handled by: <b>${esc(o.maker)}</b></p><label for="o_asg">Send this order to</label><select id="o_asg"><option value="0">Me (owner)</option>${(await api('/admin/partners')).partners.filter((x) => x.active).map((x) => `<option value="${x.id}" ${x.id === o.vendor_id ? 'selected' : ''}>${esc(x.codename)}</option>`).join('')}</select>` : ''}
    <h3>Manage</h3><label for="o_status">Status</label><select id="o_status">${STATUSES.map((s) => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
    <div class="grid"><div><label for="o_pri">Priority (-5 to 5)</label><input id="o_pri" type="number" min="-5" max="5" value="${o.priority}"></div><div><label for="o_tot">Total ($)</label><input id="o_tot" type="number" step="0.01" value="${dollars(o.total_cents)}"></div></div>
    <label for="o_note">Private note</label><textarea id="o_note" rows="2">${esc(o.admin_note || '')}</textarea>
    <div class="row" style="margin-top:8px"><button class="btn primary" id="o_save">Save</button><button class="btn" id="o_done">Mark completed</button></div></div></div>
  <div class="grid two" style="margin-top:14px"><div class="panel"><h2>Email the customer</h2><label for="e_kind">Template</label><select id="e_kind"><option value="pickup_question">Ask where to meet for pickup</option><option value="pickup_info">Send pickup information</option><option value="order_ready">Order is ready</option><option value="delay_notice">Delay notice</option><option value="maintenance_notice">Maintenance notice</option><option value="custom">Custom message</option></select>
    <label for="e_msg">Message / details</label><textarea id="e_msg" rows="3" placeholder="e.g. Would the front lobby of the public library on Saturday at 2pm work?"></textarea><button class="btn" id="e_send" style="margin-top:8px">Send email</button></div>
  <div class="panel"><h2>Quick-open QR code</h2><p class="small muted">Scanning opens this order in the Admin Panel. Anyone without an admin sign-in sees only the login page. No customer data is in the code.</p><img src="/api/admin/orders/${o.id}/qr.svg" alt="QR code that opens ${esc(o.number)} in the admin panel" width="160" height="160"><div class="row"><a class="btn sm" href="/api/admin/orders/${o.id}/qr.svg?download=1">Download</a><button class="btn sm" onclick="window.print()">Print</button></div></div></div>`;
  const patch = async (b, m) => { if (await run(() => api('/admin/orders/' + id, { method: 'PATCH', body: b }), m)) reload(); };
  $('#o_save').onclick = () => patch({ status: $('#o_status').value, priority: $('#o_pri').value, total: $('#o_tot').value, admin_note: $('#o_note').value }, 'Order saved');
  $('#o_asg')?.addEventListener('change', async () => { if (await run(() => api(`/admin/orders/${id}/assign`, { method: 'PUT', body: { vendor_id: $('#o_asg').value } }), 'Order moved')) reload(); });
  $('#o_done').onclick = () => patch({ status: 'completed' }, 'Marked completed');
  $('#e_send').onclick = async () => { const k = $('#e_kind').value, m = $('#e_msg').value; if (await run(() => api(`/admin/orders/${id}/email`, { body: { kind: k, message: m, details: m, reason: m, subject: k === 'custom' ? 'A message about your order ' + o.number : '' } }), 'Email sent (or saved in Outbox if email is not set up)')) $('#e_msg').value = ''; };
  $('#ca')?.addEventListener('click', async () => { if (await run(() => api(`/admin/orders/${id}/cancel-decision`, { body: { approve: true } }), 'Cancellation approved')) reload(); });
  $('#cr')?.addEventListener('click', async () => { const reason = prompt('Reason to share with the customer (optional):') ?? null; if (reason === null) return; if (await run(() => api(`/admin/orders/${id}/cancel-decision`, { body: { approve: false, reason } }), 'Request rejected')) reload(); });
}

/* ---------- production queue ---------- */
async function queue(el) {
  const d = await api('/admin/queue');
  el.innerHTML = `${head('Production queue & calendar')}<p class="muted">Built automatically from open orders, print times and the Monday–Friday clock. ${d.paused ? '<b>Pause mode is on, so no dates are estimated.</b>' : `Capacity is ${d.hours_per_day} print hours per day.`} Change an order's priority on its page to move it up.</p>
  ${table(['Order', 'Print hours', 'Starts', 'Estimated ready', 'Timer'], d.queue.map((x) => `<tr><td><a href="#/admin/orders/${x.id}">${esc(x.number)}</a></td><td>${x.hours}</td><td>${x.start_date ? fmtDate(x.start_date) : '—'}</td><td>${x.est_date ? fmtDate(x.est_date) : '—'}</td><td>${pill(x.color, x.color)}</td></tr>`))}
  ${d.groups.length ? `<div class="callout" style="margin-top:14px"><b>Good to print together</b> (same material and color):<ul>${d.groups.map((g) => `<li>${esc(g.key)}: ${g.orders.map(esc).join(', ')}</li>`).join('')}</ul></div>` : ''}
  <h2 style="margin-top:18px">Calendar</h2>${Object.keys(d.calendar || {}).sort().map((day) => `<p class="small"><b>${fmtDate(day)}</b>: ${d.calendar[day].map((x) => `${esc(x.number)} (${x.hours} h)`).join(', ')}</p>`).join('') || '<p class="muted">Nothing scheduled.</p>'}`;
}

/* ---------- custom designs ---------- */
async function custom(el) {
  const list = await api('/admin/designs');
  el.innerHTML = `${head('Custom orders & AI-generated models')}<p class="muted">Review custom designs before they are printed. Approving with “publish” also creates a draft product.</p>
  ${table(['Order', 'Request', 'Specs', 'Estimate', 'Status', ''], list.map((d) => `<tr><td>${esc(d.number || '—')}${d.vendor_id ? ` <span class="pill">${esc(d.maker)}</span>` : ''}</td><td>${esc(d.prompt)}</td><td class="small">${esc(d.spec.shape || '')} · ${d.spec.size_mm || '?'} mm · ${esc(d.spec.material || '')} · ${esc(d.spec.color || '')}</td><td class="small">${d.est.grams || '?'} g · ${mins(d.est.minutes)} · ${money(d.price_cents)}</td><td>${pill(d.status === 'approved' ? 'ok' : d.status === 'rejected' ? 'bad' : 'warn', d.status)}</td><td>${d.status === 'pending' ? `<div class="row"><button class="btn sm" data-a="approved" data-id="${d.id}">Approve</button><button class="btn sm" data-a="publish" data-id="${d.id}">Approve &amp; add as product</button><button class="btn sm danger" data-a="rejected" data-id="${d.id}">Reject</button></div>` : ''}</td></tr>`))}`;
  el.onclick = async (e) => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a; if (await run(() => api('/admin/designs/' + b.dataset.id, { method: 'PUT', body: { status: a === 'rejected' ? 'rejected' : 'approved', publish: a === 'publish' } }), 'Updated')) reload(); };
}

/* ---------- reviews, photos ---------- */
async function reviews(el) {
  const list = await api('/admin/reviews');
  el.innerHTML = `${head('Reviews')}${table(['Product', 'Reviewer', 'Rating', 'Review', 'Media', 'Status', ''], list.map((r) => `<tr><td>${esc(r.product || '—')}</td><td>${esc(r.name)} ${r.verified ? pill('ok', 'verified') : ''}</td><td>${'★'.repeat(r.rating)}</td><td>${esc(r.body)}</td><td>${r.image ? `<a href="${esc(r.image)}" target="_blank" rel="noopener"><img src="${esc(r.image)}" alt="Customer photo" width="50" height="50" style="object-fit:cover;border-radius:6px"></a>` : ''}${r.video ? `<a href="${esc(r.video)}" target="_blank" rel="noopener">video</a>` : ''}</td><td>${pill(r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn', r.status)}</td><td class="row"><button class="btn sm" data-s="approved" data-id="${r.id}">Approve</button><button class="btn sm" data-s="rejected" data-id="${r.id}">Reject</button><button class="btn sm danger" data-del="${r.id}" aria-label="Delete review">🗑</button></td></tr>`))}`;
  el.onclick = async (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.s && await run(() => api('/admin/reviews/' + b.dataset.id, { method: 'PUT', body: { status: b.dataset.s } }))) reload(); if (b.dataset.del && confirm('Delete this review?') && await run(() => api('/admin/reviews/' + b.dataset.del, { method: 'DELETE' }))) reload(); };
}
async function photos(el) {
  const [list, prods] = await Promise.all([api('/admin/recent-prints'), apiPage('/admin/products?limit=200').then((r) => r.items)]);
  el.innerHTML = `${head('Printed photos (“Recently Printed”)')}<p class="muted">Real photos of finished prints. They appear on the homepage and on the matching product page. Customer-submitted photos are approved under Reviews.</p>
  <form class="panel" id="ph"><div class="grid"><div><label for="ph_p">Product</label><select id="ph_p">${prods.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div><div><label for="ph_c">Caption</label><input id="ph_c" maxlength="120"></div><div><label for="ph_f">Photo</label><input id="ph_f" type="file" accept="image/*" required></div></div><button class="btn primary" style="margin-top:10px">Add photo</button></form>
  <div class="grid" style="margin-top:14px">${list.map((r) => `<figure class="panel"><img src="${esc(r.image)}" alt="${esc(r.caption || r.name || 'Printed model')}" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px"><figcaption class="small">${esc(r.name || '')} ${esc(r.caption)}</figcaption><button class="btn sm danger" data-del="${r.id}">Remove</button></figure>`).join('')}</div>`;
  $('#ph').onsubmit = async (e) => { e.preventDefault(); const f = $('#ph_f').files[0]; if (!f) return; const u = await run(async () => (await api('/admin/upload', { body: { data: await shrinkImage(f) } })).url); if (u && await run(() => api('/admin/recent-prints', { body: { product_id: $('#ph_p').value, image: u, caption: $('#ph_c').value } }), 'Photo added')) reload(); };
  el.onclick = async (e) => { const b = e.target.closest('[data-del]'); if (b && await run(() => api('/admin/recent-prints/' + b.dataset.del, { method: 'DELETE' }))) reload(); };
}

/* ---------- generic CRUD sections ---------- */
function crud(el, title, intro, table_, fields, rowFn, cols, toBody = (v) => v) {
  return api('/admin/' + table_).then((list) => {
    el.innerHTML = `${head(title)}<p class="muted">${intro}</p><form class="panel" id="cf"><h2 id="cft">Add new</h2><div class="grid">${fields.map(([k, l, t, opt]) => t === 'select' ? `<div><label for="c_${k}">${l}</label><select id="c_${k}">${opt.map((o) => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join('')}</select></div>` : t === 'check' ? `<div><label class="chip" style="margin-top:26px"><input type="checkbox" id="c_${k}" ${opt ? 'checked' : ''}> ${l}</label></div>` : `<div><label for="c_${k}">${l}</label><input id="c_${k}" type="${t}" ${t === 'number' ? 'step="any"' : ''}></div>`).join('')}</div><div class="row" style="margin-top:10px"><button class="btn primary">Save</button><button type="button" class="btn" id="cc" hidden>Cancel edit</button></div></form>
    <div style="margin-top:14px">${table(cols, list.map(rowFn))}</div>`;
    let editing = null;
    const get = () => toBody(Object.fromEntries(fields.map(([k, , t]) => [k, t === 'check' ? $('#c_' + k).checked : $('#c_' + k).value])));
    $('#cf').onsubmit = async (e) => { e.preventDefault(); if (await run(() => api('/admin/' + table_ + (editing ? '/' + editing : ''), { method: editing ? 'PUT' : 'POST', body: get() }), 'Saved')) reload(); };
    $('#cc').onclick = () => reload();
    el.onclick = async (e) => {
      const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
      if (ed) { const r = list.find((x) => x.id === +ed.dataset.edit); editing = r.id; $('#cft').textContent = 'Edit'; $('#cc').hidden = false; fields.forEach(([k, , t]) => { const f = $('#c_' + k); const v = k === 'price' ? dollars(r.price_cents) : k === 'product_ids' ? JSON.parse(r.product_ids || '[]').join(',') : r[k]; if (t === 'check') f.checked = !!v; else f.value = v ?? ''; }); $('#cf').scrollIntoView({ behavior: 'smooth' }); }
      if (del && confirm('Delete this item?') && await run(() => api('/admin/' + table_ + '/' + del.dataset.del, { method: 'DELETE' }))) reload();
    };
  });
}
const acts = (id) => `<button class="btn sm" data-edit="${id}">Edit</button> <button class="btn sm danger" data-del="${id}" aria-label="Delete">🗑</button>`;
const filament = (el) => crud(el, 'Filament spools', 'Track what is loaded. When a color has no filament left (or not enough for the model), customers stop seeing it automatically.', 'spools',
  [['material', 'Material', 'text'], ['color', 'Color', 'text'], ['hex', 'Color hex (optional)', 'text'], ['grams', 'Grams remaining', 'number'], ['in_use', 'Currently in the printer', 'check'], ['note', 'Note', 'text']],
  (s) => `<tr><td>${esc(s.material)}</td><td>${esc(s.color)}</td><td>${Math.round(s.grams)} g ${s.grams <= 0 ? pill('bad', 'empty') : s.grams < 150 ? pill('warn', 'low') : pill('ok', 'ok')}</td><td>${s.in_use ? 'In use' : ''}</td><td>${acts(s.id)}</td></tr>`, ['Material', 'Color', 'Remaining', 'Status', '']);
const categories = (el) => crud(el, 'Categories', 'Groups shown in the shop and on the homepage.', 'categories', [['name', 'Name', 'text'], ['description', 'Short description', 'text'], ['sort', 'Order', 'number']], (c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.description)}</td><td>${acts(c.id)}</td></tr>`, ['Name', 'Description', '']);
async function discounts(el) {
  const { discounts: list, products } = await api('/admin/discounts'); let editing = null;
  const scopeText = (d) => (d.scope === 'items' ? JSON.parse(d.product_ids || '[]').map((id) => products.find((p) => p.id === id)?.name || '#' + id).join(', ') : 'Everything');
  el.innerHTML = `${head('Discounts')}<p class="muted">Two kinds. A <b>secret</b> discount only works for someone who types its code at checkout, so it is perfect for friends: it is never shown on the website. A <b>visible</b> discount applies by itself and shows a sale price on the items. Discounts never stack: a customer gets whichever saves them more.</p>
  <form class="panel" id="df"><h2 id="dft">Add a discount</h2>
  <div class="grid"><div><label for="d_vis">Kind</label><select id="d_vis"><option value="secret">🔒 Secret code (friends only)</option><option value="public">👁 Visible sale (everyone sees it)</option></select></div>
  <div><label for="d_label">Who or what is it for? (only you see this for secret ones)</label><input id="d_label" maxlength="60" placeholder="e.g. Marcus, or Weekend sale"></div>
  <div id="d_codewrap"><label for="d_code">Code to type at checkout</label><input id="d_code" maxlength="30" placeholder="MARCUS10" autocapitalize="characters" autocomplete="off"></div>
  <div><label for="d_kind">Type</label><select id="d_kind"><option value="percent">Percent off</option><option value="fixed">Dollars off</option></select></div>
  <div><label for="d_val">Amount</label><input id="d_val" type="number" step="any" min="0"></div>
  <div><label for="d_max">Max uses (0 = unlimited)</label><input id="d_max" type="number" min="0" value="0"></div>
  <div><label for="d_exp">Ends on (optional)</label><input id="d_exp" type="date"></div></div>
  <fieldset style="margin-top:12px"><legend>Applies to</legend><div class="row"><label class="chip"><input type="radio" name="d_scope" value="all" checked> Everything</label><label class="chip"><input type="radio" name="d_scope" value="items"> Only the items I pick</label></div>
  <div id="d_items" hidden style="margin-top:8px"><input id="d_find" type="search" placeholder="Search items…" aria-label="Search items" style="margin-bottom:8px"><div class="row" id="d_list" style="max-height:200px;overflow:auto">${products.map((p) => `<label class="chip" data-n="${esc(p.name.toLowerCase())}"><input type="checkbox" name="d_prod" value="${p.id}"> ${esc(p.name)}</label>`).join('')}</div></div></fieldset>
  <div class="row" style="margin-top:12px"><label class="chip"><input type="checkbox" id="d_on" checked> Active</label></div>
  <div class="row" style="margin-top:12px"><button class="btn primary">Save discount</button><button type="button" class="btn" id="d_cancel" hidden>Cancel</button></div></form>
  <div style="margin-top:14px">${table(['Kind', 'Code', 'For', 'Amount', 'Applies to', 'Used', 'Ends', 'Status', ''], list.map((d) => `<tr><td>${d.visibility === 'public' ? pill('ok', '👁 Visible') : pill('', '🔒 Secret')}</td><td><b>${esc(d.code)}</b> <button class="btn sm" data-copy="${esc(d.code)}" aria-label="Copy code ${esc(d.code)}">Copy</button></td><td>${esc(d.label || '—')}</td><td>${d.kind === 'percent' ? d.value + '%' : '$' + d.value}</td><td>${esc(scopeText(d))}</td><td>${d.uses}${d.max_uses ? ' / ' + d.max_uses : ''}</td><td>${esc(d.expires || '—')}</td><td>${d.active ? pill('ok', 'on') : pill('', 'off')}</td><td>${acts(d.id)}</td></tr>`))}</div>`;
  const sync = () => { $('#d_codewrap').style.opacity = $('#d_vis').value === 'public' ? '.55' : '1'; $('#d_items').hidden = document.querySelector('input[name=d_scope]:checked').value !== 'items'; };
  $('#d_vis').onchange = sync; $$('input[name=d_scope]').forEach((r) => (r.onchange = sync)); sync();
  $('#d_find').oninput = (e) => { const t = e.target.value.toLowerCase(); $$('#d_list label').forEach((l) => (l.hidden = !!t && !l.dataset.n.includes(t))); };
  const reset = () => { editing = null; $('#df').reset(); $('#dft').textContent = 'Add a discount'; $('#d_cancel').hidden = true; sync(); };
  $('#d_cancel').onclick = reset;
  $('#df').onsubmit = async (e) => { e.preventDefault(); const body = { visibility: $('#d_vis').value, label: $('#d_label').value, code: $('#d_code').value, kind: $('#d_kind').value, value: $('#d_val').value, max_uses: $('#d_max').value, expires: $('#d_exp').value, scope: document.querySelector('input[name=d_scope]:checked').value, product_ids: $$('input[name=d_prod]:checked').map((x) => +x.value), active: $('#d_on').checked };
    if (await run(() => api('/admin/discounts' + (editing ? '/' + editing : ''), { method: editing ? 'PUT' : 'POST', body }), 'Discount saved')) discounts(el); };
  el.onclick = async (e) => {
    const cp = e.target.closest('[data-copy]'), ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (cp) { try { await navigator.clipboard.writeText(cp.dataset.copy); toast('Code copied'); } catch { toast(cp.dataset.copy); } }
    if (ed) { const d = list.find((x) => x.id === +ed.dataset.edit); editing = d.id; $('#dft').textContent = 'Edit discount'; $('#d_cancel').hidden = false; $('#d_vis').value = d.visibility; $('#d_label').value = d.label || ''; $('#d_code').value = d.code; $('#d_kind').value = d.kind; $('#d_val').value = d.value; $('#d_max').value = d.max_uses; $('#d_exp').value = d.expires || ''; $('#d_on').checked = !!d.active; document.querySelector(`input[name=d_scope][value=${d.scope}]`).checked = true; const ids = JSON.parse(d.product_ids || '[]'); $$('input[name=d_prod]').forEach((x) => (x.checked = ids.includes(+x.value))); sync(); $('#df').scrollIntoView({ behavior: 'smooth' }); }
    if (del && confirm('Delete this discount?') && await run(() => api('/admin/discounts/' + del.dataset.del, { method: 'DELETE' }), 'Deleted')) discounts(el);
  };
}
const bundles = (el) => crud(el, 'Bundles', 'Sell several products for one price. Enter product IDs separated by commas (IDs are in the Products list URL).', 'bundles',
  [['name', 'Name', 'text'], ['description', 'Description', 'text'], ['product_ids', 'Product IDs (comma separated)', 'text'], ['price', 'Bundle price ($)', 'number'], ['active', 'Active', 'check', true]],
  (b) => `<tr><td>${esc(b.name)}</td><td>${JSON.parse(b.product_ids || '[]').join(', ')}</td><td>${money(b.price_cents)}</td><td>${b.active ? pill('ok', 'on') : pill('', 'off')}</td><td>${acts(b.id)}</td></tr>`, ['Bundle', 'Product IDs', 'Price', 'Active', ''],
  (v) => ({ ...v, product_ids: String(v.product_ids).split(',').map((x) => +x.trim()).filter(Boolean) }));
const announcements = (el) => crud(el, 'Announcements', 'Messages shown at the top of every page. Turn off or delete when no longer needed.', 'announcements',
  [['text', 'Message', 'text'], ['level', 'Style', 'select', [['info', 'Info'], ['warn', 'Important'], ['alert', 'Urgent']]], ['active', 'Show on website', 'check', true]],
  (a) => `<tr><td>${esc(a.text)}</td><td>${esc(a.level)}</td><td>${a.active ? pill('ok', 'showing') : pill('', 'hidden')}</td><td>${acts(a.id)}</td></tr>`, ['Message', 'Style', 'Status', '']);

/* ---------- requests / suggestions ---------- */
async function requests(kind) {
  const el = $('#adm'); const list = (await api('/admin/requests')).filter((r) => r.kind === kind);
  el.innerHTML = `${head(kind === 'request' ? 'Product requests' : 'AI suggestion box')}<p class="muted">Customer ideas. Contact details are private.</p>${table(['When', 'Idea', 'Details', 'Contact', 'Status', ''], list.map((r) => `<tr><td class="small">${fmtAt(r.created)}</td><td><b>${esc(r.title)}</b></td><td>${esc(r.body)} ${r.link ? `<br><a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">${esc(r.link)}</a>` : ''}</td><td class="small">${esc(r.contact || '')}</td><td><select data-id="${r.id}" aria-label="Status">${['new', 'reviewed', 'planned', 'done', 'declined'].map((s) => `<option ${s === r.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td><td><button class="btn sm danger" data-del="${r.id}" aria-label="Delete">🗑</button></td></tr>`))}`;
  el.onchange = (e) => { if (e.target.dataset.id) run(() => api('/admin/requests/' + e.target.dataset.id, { method: 'PUT', body: { status: e.target.value } }), 'Updated'); };
  el.onclick = async (e) => { const b = e.target.closest('[data-del]'); if (b && confirm('Delete?') && await run(() => api('/admin/requests/' + b.dataset.del, { method: 'DELETE' }))) reload(); };
}

/* ---------- settings ---------- */
async function settings(el) {
  const s = await api('/admin/settings'); const st = (await api('/admin/dashboard')).state;
  const F = (k, l, t = 'text', hint = '') => `<label for="s_${k}">${l}</label>${t === 'area' ? `<textarea id="s_${k}" rows="3">${esc(s[k])}</textarea>` : `<input id="s_${k}" type="${t}" ${t === 'number' ? 'step="any"' : ''} value="${esc(s[k])}">`}${hint ? `<p class="small muted">${hint}</p>` : ''}`;
  el.innerHTML = `${head('Settings')}
  <div class="grid two"><div class="panel"><h2>Vacation / system pause</h2><p class="small muted">Pauses every order timer. Choose whether customers can still order during the pause. Existing orders keep their dates.</p><p>${s.pause_active === '1' ? pill('warn', 'PAUSED') : pill('ok', 'Not paused')}</p><label for="pm">Message customers see</label><textarea id="pm" rows="2">${esc(s.pause_message)}</textarea><label class="chip"><input type="checkbox" id="po" ${s.allow_orders_when_paused === '1' ? 'checked' : ''}> Keep accepting new orders during this pause</label><label class="chip"><input type="checkbox" id="pn"> Email customers with open orders when turning on</label><div class="row" style="margin-top:8px"><button class="btn primary" id="pz">${s.pause_active === '1' ? 'Resume store' : 'Start pause'}</button><button type="button" class="btn danger" id="printer-broken">Printer broken — stop new orders</button></div></div>
  <div class="panel"><h2>Emergency shutdown</h2><p class="small muted">Stops new orders immediately. Customers can still browse; the Admin Panel keeps working.</p><p>${s.shutdown_active === '1' ? pill('bad', 'SHUTDOWN') : pill('ok', 'Normal')}</p><label for="sm">Message customers see</label><textarea id="sm" rows="2">${esc(s.shutdown_message)}</textarea><button class="btn ${s.shutdown_active === '1' ? 'primary' : 'danger'}" id="sd" style="margin-top:8px">${s.shutdown_active === '1' ? 'Reopen ordering' : 'Shut down ordering now'}</button></div></div>
  <form class="panel" id="sf" style="margin-top:14px"><h2>Store information (shown to customers)</h2>${F('store_name', 'Store name')}${F('tagline', 'Tagline')}${F('about', 'About text', 'area')}${F('pickup_info', 'Pickup information', 'area', 'Use public or approved places only. Never a home address.')}${F('payment_info', 'Payment information', 'area')}${F('contact_note', 'Contact note', 'area')}
  <h2>Operations</h2><div class="grid"><div>${F('tz', 'Time zone', 'text', 'Example: America/Indianapolis')}</div><div>${F('admin_notify_email', 'Alert email (red-stage orders)', 'email')}</div><div>${F('hours_per_day', 'Print hours per day', 'number')}</div><div>${F('low_filament_g', 'Low filament warning (g)', 'number')}</div>
  <div><label for="s_inventory_rule">Reduce inventory</label><select id="s_inventory_rule"><option value="on_order" ${s.inventory_rule === 'on_order' ? 'selected' : ''}>When an order is placed</option><option value="on_approval" ${s.inventory_rule === 'on_approval' ? 'selected' : ''}>When I approve the order</option></select></div></div>
  <h2>Pricing rule</h2><p class="muted small">Automatic estimates (Design Studio, the AI assistant and suggested product prices) use one equation: <b>price = rate × metres of filament</b>. You can always type your own price on any product.</p><div class="grid"><div>${F('price_per_meter', 'Rate: dollars per metre of filament ($)', 'number')}</div><div>${F('price_min', 'Minimum price ($, optional, 0 = none)', 'number')}</div></div>
  <button class="btn primary" style="margin-top:12px">Save settings</button></form>
  <div class="panel" style="margin-top:14px"><h2>Sent emails (Outbox)</h2><div id="ob" class="muted">Loading…</div></div>`;
  $('#pz').onclick = async () => { if (await run(() => api('/admin/pause', { body: { active: s.pause_active !== '1', message: $('#pm').value, notify: $('#pn').checked, allow_orders: $('#po').checked } }), 'Updated')) reload(); };
  $('#printer-broken').onclick = async () => { if (!confirm('Pause new orders because the printer is unavailable? Customers will still be able to browse, and existing orders will remain in the system.')) return; const message = 'The printer is temporarily unavailable. New orders are paused while we fix it.'; $('#pm').value = message; $('#po').checked = false; if (await run(() => api('/admin/pause', { body: { active: true, message, notify: $('#pn').checked, allow_orders: false } }), 'Printer outage mode enabled — new orders are stopped')) reload(); };
  $('#sd').onclick = async () => { const on = s.shutdown_active !== '1'; if (on && !confirm('Stop all new orders right now?')) return; if (await run(() => api('/admin/shutdown', { body: { active: on, message: $('#sm').value } }), 'Updated')) reload(); };
  $('#sf').onsubmit = async (e) => { e.preventDefault(); const b = {}; $$('[id^=s_]', $('#sf')).forEach((f) => (b[f.id.slice(2)] = f.value)); await run(() => api('/admin/settings', { method: 'PUT', body: b }), 'Settings saved'); };
  api('/admin/outbox').then((o) => { $('#ob').innerHTML = table(['When', 'To', 'Subject', 'Status'], o.slice(0, 30).map((m) => `<tr><td class="small">${fmtAt(m.at)}</td><td>${esc(m.to_addr)}</td><td>${esc(m.subject)}</td><td>${pill(m.status === 'sent' ? 'ok' : m.status === 'failed' ? 'bad' : 'warn', m.status)}</td></tr>`)); }).catch(() => {});
}

/* ---------- health, activity ---------- */
async function health(el) {
  const h = await api('/admin/health');
  const backupAction = h.backupSupported ? '<button class="btn" id="bk">Back up now</button>' : '';
  el.innerHTML = `${head('System health', backupAction)}<p>${h.ok ? pill('ok', 'Everything is working') : pill('warn', 'Some things need a look')}</p>
  <div class="grid two">${h.checks.map((c) => `<div class="panel ${c.level}"><h3 style="margin:0">${pill(c.level, c.level === 'ok' ? 'OK' : c.level === 'warn' ? 'Check' : 'Problem')} ${esc(c.name)}</h3><p style="margin:.4rem 0 0">${esc(c.message)}</p></div>`).join('')}</div>`;
  const backupButton = $('#bk');
  if (backupButton) backupButton.onclick = async () => { if (await run(() => api('/admin/backup', { body: {} }), 'Backup created')) reload(); };
}
async function activity(el) { const a = await api('/admin/activity'); el.innerHTML = `${head('Admin activity log')}${table(['When', 'Who', 'Action', 'Details'], a.map((r) => `<tr><td class="small">${fmtAt(r.at)}</td><td>${esc(r.admin)}</td><td>${esc(r.action)}</td><td class="small">${esc(r.detail)}</td></tr>`))}`; }

/* ---------- staff ---------- */
async function staff(el) {
  const list = await api('/admin/staff');
  const permBoxes = (sel = []) => allPerms.map((p) => `<label class="chip"><input type="checkbox" name="perm" value="${p}" ${sel.includes(p) ? 'checked' : ''}> ${p}</label>`).join('');
  el.innerHTML = `${head('Staff & permissions')}<p class="muted">Each person gets their own account. Staff only see the sections you tick. Passwords are never visible to anyone, including the AI assistant.</p>
  <form class="panel" id="stf"><h2>Add staff account</h2><div class="grid"><div><label for="st_n">Name</label><input id="st_n"></div><div><label for="st_e">Email</label><input id="st_e" type="email" autocomplete="off"></div><div><label for="st_p">Temporary password (10+ chars)</label><input id="st_p" type="password" autocomplete="new-password"></div></div><fieldset><legend>Can access</legend><div class="row">${permBoxes()}</div></fieldset><button class="btn primary">Create account</button></form>
  <div style="margin-top:14px">${list.map((a) => `<div class="panel" style="margin-bottom:10px" data-id="${a.id}"><b>${esc(a.name)}</b> · ${esc(a.email)} · ${a.role === 'owner' ? pill('ok', 'Administrator') : pill('', 'Staff')} ${a.active ? '' : pill('bad', 'disabled')}${a.role !== 'owner' ? `<div class="row" style="margin-top:8px">${permBoxes(a.perms)}</div><div class="row" style="margin-top:8px"><label class="chip"><input type="checkbox" class="act" ${a.active ? 'checked' : ''}> Active</label><input type="password" class="np" placeholder="New password (optional)" autocomplete="new-password" aria-label="New password"><button class="btn sm sv">Save</button></div>` : ''}</div>`).join('')}</div>`;
  let codes = []; try { codes = await api('/admin/worker-codes'); } catch { /* none */ }
  el.insertAdjacentHTML('beforeend', `<div class="panel" id="wcp" style="margin-top:14px"><h2>Worker sign-up codes</h2><p class="muted small">Make a code, tick what that worker may see and change, and give them the code. When they type it (numbers only) anywhere on the website, a sign-up page opens and they create their own worker account. You can change their access later above.</p>
  <form id="wcf"><div class="grid"><div><label for="wc_l">Who is it for? (a label)</label><input id="wc_l" placeholder="e.g. Sam, weekend helper"></div><div><label for="wc_c">Code (6–12 digits, blank = make one)</label><input id="wc_c" inputmode="numeric" pattern="[0-9]*" maxlength="12" autocomplete="off"></div><div><label for="wc_u">People who can use it</label><input id="wc_u" type="number" min="1" max="50" value="1"></div><div><label for="wc_d">Expires after (days, 0 = never)</label><input id="wc_d" type="number" min="0" max="365" value="14"></div></div>
  <div class="row" style="margin-top:8px">${permBoxes(['dashboard', 'orders'])}</div><button class="btn primary" style="margin-top:10px">Create code</button></form>
  <div id="wcl" style="margin-top:12px">${codes.length ? codes.map((w) => `<div class="row" style="gap:10px;margin:6px 0"><b style="font-size:1.2rem;letter-spacing:.12em">${esc(w.code)}</b><span>${esc(w.label || '')}</span><span class="muted small">${w.uses_left} use${w.uses_left === 1 ? '' : 's'} left · ${w.expires ? 'expires ' + new Date(w.expires).toLocaleDateString() : 'no expiry'} · ${esc(w.perms.join(', ') || 'no access')}</span><button class="btn sm" data-delcode="${w.id}">Delete</button></div>`).join('') : '<p class="muted small">No codes yet.</p>'}</div></div>`);
  $('#wcf').onsubmit = async (e) => { e.preventDefault(); const r = await run(() => api('/admin/worker-codes', { body: { label: $('#wc_l').value, code: $('#wc_c').value, uses: $('#wc_u').value, days: $('#wc_d').value, perms: $$('input[name=perm]:checked', $('#wcf')).map((x) => x.value) } })); if (r) { toast('Code created: ' + r.code); reload(); } };
  $('#wcp').onclick = async (e) => { const b = e.target.closest('[data-delcode]'); if (b && await run(() => api('/admin/worker-codes/' + b.dataset.delcode, { method: 'DELETE' }), 'Code deleted')) reload(); };
  $('#stf').onsubmit = async (e) => { e.preventDefault(); if (await run(() => api('/admin/staff', { body: { name: $('#st_n').value, email: $('#st_e').value, password: $('#st_p').value, perms: $$('input[name=perm]:checked', $('#stf')).map((x) => x.value) } }), 'Account created')) reload(); };
  el.onclick = async (e) => { const b = e.target.closest('.sv'); if (!b) return; const c = b.closest('[data-id]'); const body = { perms: $$('input[name=perm]:checked', c).map((x) => x.value), active: $('.act', c).checked }; if ($('.np', c).value) body.password = $('.np', c).value; if (await run(() => api('/admin/staff/' + c.dataset.id, { method: 'PUT', body }), 'Saved')) reload(); };
}

/* ---------- model generator vocabulary ---------- */
async function unknownWords(el) {
  const ARCHS = [['generic','Generic object'],['object','Everyday object'],['quad','Four-legged animal'],['upright','Person / upright figure'],['bird','Bird'],['fish','Fish / sea creature'],['serpent','Snake / worm'],['insect','Insect / spider'],['vehicle','Car / truck / train'],['craft','Plane / rocket'],['vessel','Boat / ship'],['building','Building'],['furniture','Furniture'],['plant','Plant / tree'],['food','Food'],['tag','Tag / sign'],['shape','Plain shape']];
  let data = await api('/admin/modelcreator/unknown-words'), selectedWord = '';
  const paint = () => {
    el.innerHTML = `${head('Unknown model words')}<p class="muted">When a model description contains words the generator does not recognize, they are collected here. Only the unknown word and how often it appears are stored—not the customer's full description.</p>
      <div class="panel"><h2>Teach the model a word</h2><form id="uw_form"><label for="uw_word">Word</label><input id="uw_word" maxlength="40" required value="${esc(selectedWord)}" placeholder="e.g. screwdriver">
      <label for="uw_kind">How should the generator use this word?</label><select id="uw_kind"><option value="main">A main object or creature</option><option value="held">An object being held or carried</option></select>
      <label for="uw_arch">Main object type</label><select id="uw_arch">${ARCHS.map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select>
      <label for="uw_meaning">What does it mean or look like?</label><textarea id="uw_meaning" rows="3" maxlength="300" required placeholder="Describe its shape and important features. Example: a long hand tool with a narrow metal shaft and a handle."></textarea>
      <p class="small muted">For a held object, the generator will attach a simple printable version near the character's hand. For a main object, choose the closest body plan and describe its features.</p>
      <div class="row"><button class="btn primary" type="submit">Save learned word</button><button class="btn" type="button" id="uw_clear">Clear form</button></div></form></div>
      <div class="panel" style="margin-top:14px"><div class="head"><h2>Words it doesn't know yet (${data.unknown.length})</h2><button class="btn sm" id="uw_refresh">Refresh</button></div>
      ${data.unknown.length ? table(['Word','Seen','First seen','Last seen',''],data.unknown.map(w=>`<tr><td><b>${esc(w.word)}</b></td><td>${w.occurrences}</td><td>${fmtDate(w.first_seen)}</td><td>${fmtDate(w.last_seen)}</td><td><button class="btn sm primary" data-uw-teach="${esc(w.word)}">Teach</button> <button class="btn sm" data-uw-dismiss="${esc(w.word)}">Dismiss</button></td></tr>`)) : '<p class="muted">No unknown words have been recorded yet.</p>'}</div>
      <div class="panel" style="margin-top:14px"><h2>Words it has learned (${data.learned.length})</h2>
      ${data.learned.length ? table(['Word','Type','Meaning',''],data.learned.map(w=>`<tr><td><b>${esc(w.word)}</b></td><td>${w.kind==='held'?'Held object':esc(w.arch)}</td><td>${esc(w.meaning)}</td><td><button class="btn sm danger" data-uw-delete="${esc(w.word)}">Remove lesson</button></td></tr>`)) : '<p class="muted">You haven\'t taught it any custom words yet.</p>'}</div>`;
    $('#uw_form').onsubmit = async (e) => { e.preventDefault(); const word=$('#uw_word').value.trim(), kind=$('#uw_kind').value, meaning=$('#uw_meaning').value.trim(), arch=$('#uw_arch').value; const r=await run(()=>api('/admin/modelcreator/unknown-words/teach',{body:{word,kind,meaning,arch}}),'Word learned'); if(r){data=r;selectedWord='';paint();} };
    $('#uw_clear').onclick=()=>{selectedWord='';paint();};
    $('#uw_refresh').onclick=async()=>{data=await api('/admin/modelcreator/unknown-words');paint();};
    el.onclick=async(e)=>{
      const t=e.target.closest('[data-uw-teach]'); if(t){selectedWord=t.dataset.uwTeach;paint();$('#uw_word').focus();return;}
      const d=e.target.closest('[data-uw-dismiss]'); if(d){if(await run(()=>api('/admin/modelcreator/unknown-words/'+encodeURIComponent(d.dataset.uwDismiss),{method:'DELETE'}),'Dismissed')){data=await api('/admin/modelcreator/unknown-words');paint();}return;}
      const x=e.target.closest('[data-uw-delete]'); if(x&&confirm('Remove this learned word? The generator will no longer use this custom definition.')){if(await run(()=>api('/admin/modelcreator/learned-words/'+encodeURIComponent(x.dataset.uwDelete),{method:'DELETE'}),'Lesson removed')){data=await api('/admin/modelcreator/unknown-words');paint();}}
    };
  };
  paint();
}

/* ---------- quick setup wizard: filament -> add item -> done ---------- */
async function quickSetup(el) {
  let step = 1; const added = [];
  const steps = ['1. Your filament', '2. Add an item', '3. Done'];
  const bar = () => `<div class="row" role="list" style="margin-bottom:14px">${steps.map((l, i) => `<span role="listitem" class="chip" ${i + 1 === step ? 'style="border-color:var(--neon);font-weight:800" aria-current="step"' : ''}>${l}</span>`).join('')}</div>`;
  const paint = async () => { el.innerHTML = head('Quick setup') + bar() + '<div id="wiz"></div>'; await [step1, step2, step3][step - 1]($('#wiz')); };
  async function step1(w) {
    const result = await api('/admin/color-options'); const colorOptions = result.colors || [];
    w.innerHTML = `<div class="panel"><h2>Available product colors</h2><p class="muted small">The original colors are kept automatically. Add any extra colors here; no filament amounts are needed.</p><label for="fc">New color</label><input id="fc" placeholder="e.g. Marble, Glow-in-the-dark, Teal"><button class="btn primary" id="fadd" style="margin-top:8px">Add color</button></div>
    <div class="panel" style="margin-top:14px"><h2>Custom colors</h2><p class="muted small">Remove a custom color later. You will be asked whether to remove it from every product or only from the available color options.</p>${colorOptions.length ? table(['Color',''], colorOptions.map((c) => `<tr><td>${esc(c)}</td><td><button class="btn sm danger" data-color-rm="${esc(c)}">Remove color</button></td></tr>`)) : '<p class="muted">No custom colors added yet.</p>'}</div>
    <div class="row" style="margin-top:14px"><button class="btn primary" id="next1">Continue to add items →</button></div>`;
    $('#fadd').onclick = async () => { const color = $('#fc').value.trim(); if (!color) return toast('Enter a color name.', 'bad'); if (await run(() => api('/admin/color-options', { body: { color } }), 'Color added')) paint(); };
    w.onclick = async (e) => { const b = e.target.closest('[data-color-rm]'); if (!b) return; const color = b.dataset.colorRm; const choice = prompt(`Do you want to remove "${color}" from ALL products or just CURRENT available options? Type ALL or CURRENT. Cancel keeps it.`, 'CURRENT'); if (!choice) return; const scope = choice.trim().toUpperCase(); if (!['ALL','CURRENT'].includes(scope)) return toast('Type ALL or CURRENT.', 'bad'); if (await run(() => api('/admin/color-options', { method: 'DELETE', body: { color, scope } }), scope === 'ALL' ? 'Removed from all products' : 'Removed from available options')) paint(); };
    $('#next1').onclick = () => { step = 2; paint(); };
  }
  async function step2(w) {
    const saved = await api('/admin/color-options');
    const colors = [...new Set([...COLORS, ...(saved.colors || [])])];
    let pics = [], vids = []; const labels = {};
    w.innerHTML = `<form class="panel" id="qa" novalidate><h2>Add an item</h2><p class="muted small">Add up to 10 of your own pictures and up to 5 videos. The AI builds the 3D model, but it will not create extra product photos. You choose whether the generated 3D model is shown to customers.</p>
    <div class="grid"><div><label for="q_name">Item name</label><input id="q_name" required placeholder="Little Fox Figure"></div><div><label for="q_price">Price ($)</label><input id="q_price" type="number" step="0.01" min="0" placeholder="leave empty for automatic"></div></div>
    <fieldset><legend>Available colors</legend><p class="small muted">Choose the colors customers can order. Original colors and your custom colors appear here.</p><div class="row" style="margin-top:6px">${colors.map((c) => `<label class="chip"><input type="checkbox" name="qc" value="${esc(c)}"> ${esc(c)}</label>`).join('')}</div></fieldset>
    <fieldset><legend>Print quality options</legend><div class="row">${['fast','standard','high'].map((q) => `<label class="chip"><input type="checkbox" name="qq" value="${q}" checked> ${q[0].toUpperCase()+q.slice(1)}</label>`).join('')}</div></fieldset>
    <div class="grid"><div><label for="q_material">Material</label><select id="q_material">${['PLA','PETG','ABS','TPU'].map(m=>`<option>${m}</option>`).join('')}</select></div><div><label for="q_size">Size (mm, tallest)</label><input id="q_size" type="number" min="5" value="80"></div><div><label for="q_detail">Detail</label><select id="q_detail">${['low','medium','high','ultra'].map(m=>`<option ${m==='medium'?'selected':''}>${m}</option>`).join('')}</select></div></div>
    <div class="grid"><div><label for="q_stock">Stock</label><input id="q_stock" type="number" min="0" value="0"></div><div><label for="q_low">Low-stock warning at</label><input id="q_low" type="number" min="0" value="3"></div></div>
    <div class="row"><label class="chip"><input type="checkbox" id="q_mto" checked> Made to order</label><label class="chip"><input type="checkbox" id="q_limited"> Limited release</label><label class="chip"><input type="checkbox" id="q_featured"> Featured</label></div>
    <label class="btn sm" style="margin-top:10px">Add pictures (up to 10; label each view)<input type="file" id="q_pics" accept="image/*" multiple hidden></label><div id="q_prev" class="row" style="margin-top:8px"></div>
    <label class="btn sm" style="margin-top:10px">Add videos (up to 5)<input type="file" id="q_videos" accept="video/mp4,video/webm,.mp4,.webm" multiple hidden></label><div id="q_vid_prev" class="row" style="margin-top:8px"></div>
    <div class="row" style="margin-top:10px"><label class="chip"><input type="checkbox" id="q_show3d"> Show generated 3D model on the customer product page</label><label class="chip"><input type="checkbox" id="q_pub" checked> Publish now</label></div>
    <div class="row" style="margin-top:14px"><button class="btn primary" id="q_go">Create item</button><button type="button" class="btn" id="back1">← Back</button><button type="button" class="btn" id="fin">Finish</button></div><div id="q_res" role="status" style="margin-top:12px"></div></form>`;
    const paintPics = () => { $('#q_prev').innerHTML = pics.map((u, i) => `<div style="text-align:center"><img src="${esc(u)}" alt="Picture ${i + 1}" width="70" height="70" style="object-fit:cover;border-radius:8px"><br><select data-lab="${esc(u)}" aria-label="Which side is picture ${i + 1}?" style="width:90px">${[['front', 'Front'], ['side', 'Side'], ['back', 'Back'], ['top', 'Top']].map(([v, t]) => `<option value="${v}" ${(labels[u] || 'front') === v ? 'selected' : ''}>${t}</option>`).join('')}</select><br><button type="button" class="btn sm" data-qpic="${i}" aria-label="Remove picture ${i + 1}">Remove</button></div>`).join(''); };
    const paintVideos = () => { $('#q_vid_prev').innerHTML = vids.map((u, i) => `<span class="pill">Video ${i + 1} <button type="button" class="btn sm" data-qv="${i}" aria-label="Remove video ${i + 1}">✕</button></span>`).join('') || '<span class="muted small">No videos added.</span>'; };
    $('#back1').onclick = () => { step = 1; paint(); }; $('#fin').onclick = () => { step = 3; paint(); };
    $('#q_pics').onchange = async (e) => { for (const f of e.target.files) { if (pics.length >= 10) { toast('A product can have at most 10 photos.', 'bad'); break; } const u = await run(async () => (await api('/admin/upload', { body: { data: await shrinkImage(f) } })).url); if (u) { pics.push(u); labels[u] = pics.length === 1 ? 'front' : 'side'; } } paintPics(); e.target.value = ''; };
    $('#q_prev').onchange = (e) => { if (e.target.dataset.lab) labels[e.target.dataset.lab] = e.target.value; };
    $('#q_prev').onclick = (e) => { const b = e.target.closest('[data-qpic]'); if (!b) return; const ix = +b.dataset.qpic, u = pics[ix]; pics.splice(ix, 1); delete labels[u]; paintPics(); };
    $('#q_videos').onchange = async (e) => { for (const f of e.target.files) { if (vids.length >= 5) { toast('A product can have at most 5 videos.', 'bad'); break; } if (f.size > 40 * 1048576) { toast('Each video must be 40 MB or smaller.', 'bad'); continue; } const u = await run(async () => (await api('/admin/upload', { body: { data: await fileToB64(f) } })).url); if (u) vids.push(u); } paintVideos(); e.target.value = ''; };
    $('#q_vid_prev').onclick = (e) => { const b = e.target.closest('[data-qv]'); if (!b) return; vids.splice(+b.dataset.qv, 1); paintVideos(); };
    paintVideos();
    $('#qa').onsubmit = async (e) => { e.preventDefault(); const name = $('#q_name').value.trim(); if (!name) return toast('Type the item name.', 'bad'); $('#q_go').disabled = true; $('#q_res').textContent = 'Building the 3D model from your pictures. No generated product photos will be added…'; const r = await run(() => api('/admin/quick-add', { body: { name, price: $('#q_price').value, colors: $('input[name=qc]:checked', w).map((x) => x.value), qualities: $('input[name=qq]:checked', w).map((x) => x.value), material: $('#q_material').value, size_mm: $('#q_size').value, detail: $('#q_detail').value, stock: $('#q_stock').value, low_stock_at: $('#q_low').value, made_to_order: $('#q_mto').checked, limited: $('#q_limited').checked, featured: $('#q_featured').checked, auto_colors: false, images: pics, videos: vids, show_model: $('#q_show3d').checked, labels, publish: $('#q_pub').checked } })); $('#q_go').disabled = false; if (!r) { $('#q_res').textContent = ''; return; } const p = r.product; added.push(p); pics = []; vids = []; for (const k in labels) delete labels[k]; $('#q_prev').innerHTML = ''; paintVideos(); $('#q_res').innerHTML = `<div class="callout"><b>✓ ${esc(p.name)} is ${p.status === 'published' ? 'live' : p.status === 'pending' ? 'saved and waiting for the owner to approve it' : 'saved as a draft'}.</b><br>${money(p.price_cents)} · ${p.dims} · ${p.filament_g} g filament · ${mins(p.print_min)}<br>3D model built.${p.show_model ? ` (<a href="/api/products/${esc(p.slug)}/model.stl">download STL</a>)` : ''} ${esc(r.note)}<div class="row" style="margin-top:8px"><a class="btn sm" href="#/admin/products/${p.id}">Fine-tune</a><a class="btn sm" target="_blank" rel="noopener" href="/p/${esc(p.slug)}">View page</a></div></div>`; $('#qa').reset(); $('#q_auto').checked = true; $('#q_pub').checked = true; $('#q_prev').innerHTML = ''; $('#q_show3d').checked = false; };
  }
  async function step3(w) {
    w.innerHTML = `<div class="panel"><h2>All set ✓</h2><p>${added.length ? `You added ${added.length} item${added.length === 1 ? '' : 's'}: ${added.map((p) => esc(p.name)).join(', ')}.` : 'Your filament is saved.'} Colors update by themselves whenever your filament changes.</p><div class="row"><button class="btn primary" id="more">Add another item</button><a class="btn" href="#/admin/products">See all products</a><a class="btn" href="#/admin/dashboard">Dashboard</a></div></div>`;
    $('#more').onclick = () => { step = 2; paint(); };
  }
  await paint();
}

/* ---------- site editor launcher ---------- */
async function siteEditor(el) {
  const c = await api('/admin/site-config');
  const nEdits = Object.keys(c.edits).length, nLayout = Object.keys(c.layout).length;
  el.innerHTML = `<div class="panel"><h2>Site editor</h2><p class="muted">Change how your store looks while you view it: colors, text size, fonts, the store background, any wording, and the order of sections on every page. Nothing changes for visitors until you press <b>Save changes</b>, and every save can be undone.</p>
  <div class="row"><button class="btn primary big" id="open-ed">Open the live editor</button></div>
  <ul class="small muted" style="margin-top:14px"><li><b>Pages</b> — jump to any page of the store without leaving the editor.</li><li><b>Look</b> — color themes, individual colors, text/heading/button size, roundness, page width, font.</li><li><b>Background</b> — solid color, gradient, grid, dots, or your own picture.</li><li><b>Text</b> — click any text on any page to rewrite it, recolor it, resize it, or hide it.</li><li><b>Layout</b> — move sections, menu items and footer columns up or down, hide them, give a section its own color.</li><li><b>History</b> — restore an earlier version.</li></ul>
  <p class="small">Right now: ${nEdits} edited text${nEdits === 1 ? '' : 's'}, ${nLayout} page${nLayout === 1 ? '' : 's'} with a custom layout, ${c.history.length} saved version${c.history.length === 1 ? '' : 's'}.</p></div>`;
  $('#open-ed').onclick = () => { try { sessionStorage.setItem('i3d_edit', '1'); } catch { /* ignore */ } location.hash = '#/'; location.reload(); };
}

/* ---------- AI knowledge base ---------- */
/* Model creator panel sits under the AI bot screens */
const withCreator = (fn) => async (el) => { const a = document.createElement('div'), b = document.createElement('div'); el.replaceChildren(a, b); await fn(a); import('./modelcreator-ui-feedback.js').then(async (m) => m.adminPanel(b, { mountViewer: (await import('./viewer.js')).mountViewer })).catch((e) => { b.textContent = 'Model creator: ' + e.message; }); };
async function aiBrain(el, teacher = false) {
  let d = await api('/admin/ai'); let editing = null, prefill = null;
  const isOwner = me?.role === 'owner';
  if (isOwner) d.corrections = (await api('/admin/ai/corrections')).corrections || [];
  const paint = () => {
    const c = d.config; const f = editing || prefill || { title: '', answer: '', keywords: '', category: 'general', link_label: '', link_url: '', model_file: '', model_name: '', enabled: 1 };
    let modelFile = f.model_file || '', modelName = f.model_name || '';
    el.innerHTML = `<div class="panel"><h2>AI knowledge</h2><p class="muted">Teach the assistant. Anything you write here is something it may tell <b>any visitor</b>, so never put private details (phone, email, home address, passwords) in it. It already knows your products, colors and prices on its own.</p></div>
    ${prefill?.failedAnswer ? `<div class="panel" style="margin-top:12px;border-left:3px solid var(--warn)"><b>Reviewing an answer marked unhelpful</b><p class="small muted">Original question: ${esc(prefill.title)}</p><p class="small"><b>Answer visitors saw:</b></p><blockquote class="small" style="white-space:pre-wrap">${esc(prefill.failedAnswer)}</blockquote><p class="small muted">Write the corrected answer in the form below. The old answer will not be taught automatically.</p></div>` : ''}
    <div class="grid two" style="margin-top:16px">
    <form class="panel" id="aikb"><h3>${editing ? 'Edit this answer' : prefill ? 'Teach it an answer' : 'Add an answer'}</h3>
      <label for="k_t">When someone asks (the question)</label><input id="k_t" required maxlength="160" value="${esc(f.title)}" placeholder="Do you take custom colors?">
      <label for="k_a">The assistant answers</label><textarea id="k_a" required maxlength="1500">${esc(f.answer)}</textarea>
      <label for="k_k">Extra words that should trigger it (comma separated, optional)</label><input id="k_k" maxlength="300" value="${esc(f.keywords)}" placeholder="custom color, special color, color request">
      <div class="form2"><div><label for="k_c">Topic</label><select id="k_c">${d.cats.map((x) => `<option ${f.category === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div><div class="chk" style="align-self:end"><input type="checkbox" id="k_e" ${f.enabled ? 'checked' : ''}><label for="k_e" style="margin:0">Turned on</label></div></div>
      <div class="form2"><div><label for="k_ll">Button text (optional)</label><input id="k_ll" maxlength="60" value="${esc(f.link_label)}" placeholder="See colors"></div><div><label for="k_lu">Button link (optional)</label><input id="k_lu" maxlength="300" value="${esc(f.link_url)}" placeholder="#/shop"></div></div>
      <div class="panel" style="margin-top:10px;padding:12px"><label for="k_model"><b>3D model to show with this answer (optional)</b></label><input id="k_model" type="file" accept=".stl,model/stl,application/sla"><p id="k_model_status" class="small muted" style="margin:6px 0">${modelFile ? "Attached: " + esc(modelName || "3D model") : "Attach an STL. When this answer matches, the assistant will show an interactive 3D preview."}</p><button type="button" class="btn sm" id="k_model_remove" ${modelFile ? "" : "hidden"}>Remove attached model</button></div>
      <p class="err" id="k_err" role="alert"></p><div class="row"><button class="btn primary">${editing ? 'Save changes' : 'Add to the assistant'}</button>${editing || prefill ? '<button type="button" class="btn" id="k_cancel">Cancel</button>' : ''}</div></form>
    <div class="panel"><h3>Try it</h3><p class="small muted">Ask it something the way a customer would (misspellings are fine).</p><div class="row"><input id="t_q" placeholder="do u ship stuff?" style="flex:1"><button class="btn primary" id="t_go">Ask</button></div><div id="t_res" class="callout" style="margin-top:10px" hidden></div>
      <h3 style="margin-top:20px">Assistant settings</h3><form id="aicfg"><label class="chk"><input type="checkbox" id="c_on" ${c.enabled ? 'checked' : ''}> Assistant is on</label><label for="c_n">Name</label><input id="c_n" maxlength="40" value="${esc(c.name)}"><label for="c_g">First message</label><textarea id="c_g" maxlength="300">${esc(c.greeting)}</textarea><label for="c_f">Add this to answers it can’t find (optional)</label><input id="c_f" maxlength="300" value="${esc(c.fallback)}" placeholder="You can also send us a Product Request."><label for="c_o">Message when it is switched off</label><input id="c_o" maxlength="300" value="${esc(c.offMessage)}"><button class="btn" style="margin-top:10px">Save settings</button></form></div></div>
    <div class="panel" style="margin-top:16px"><div class="head"><h3>Questions it couldn’t answer (${d.unanswered.length})</h3>${d.unanswered.length ? '<button class="btn sm" id="u_clear">Clear all</button>' : ''}</div><p class="small muted">Real things customers asked. Click “Teach it” to write the answer once and it will know next time.</p>
      ${d.unanswered.length ? `<div class="tablewrap"><table class="data"><tbody>${d.unanswered.map((u) => `<tr><td>${esc(u.text)}</td><td class="small muted">asked ${u.n}×</td><td class="right nowrap"><button class="btn sm primary" data-teach="${u.id}">Teach it</button> <button class="btn sm" data-dismiss="${u.id}" aria-label="Dismiss">✕</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nothing yet — questions it can’t answer will show up here.</p>'}</div>
    ${isOwner ? `<div class="panel" style="margin-top:16px"><div class="head"><h3>Answers marked unhelpful (${(d.corrections || []).length})</h3></div><p class="small muted">These entries keep the original question and the exact answer the assistant gave. Review the mistake, write a better answer, and save it to the knowledge base. Visitor feedback never becomes a public answer until it is reviewed.</p>
      ${(d.corrections || []).length ? '<div class="tablewrap"><table class="data"><tbody>' + (d.corrections || []).map((x) => '<tr><td style="min-width:180px"><b>' + esc(x.question) + '</b><p class="small muted" style="white-space:pre-wrap;margin:6px 0"><b>Failed answer:</b> ' + esc(x.failed_answer) + '</p></td><td class="small muted">reported ' + x.occurrences + '×</td><td class="right nowrap"><button class="btn sm primary" data-review-correction="' + x.id + '">Write correction</button></td></tr>').join('') + '</tbody></table></div>' : '<p class="muted">No unhelpful answers are waiting for review.</p>'}</div>` : ''}
    <div class="panel" style="margin-top:16px" id="lrn"><div class="head"><h3>What it has learned on its own</h3><button class="btn sm" id="lrn_reset">Reset learning</button></div><p class="small muted">It learns from visitors: which models people open after a question, helpful answer phrasing, and follow-ups like “cheaper” or “in green”. A thumbs-down stores the question and exact reply in the private review queue above. Corrections are only added to public knowledge after an owner reviews them.</p><div id="lrn_body" class="small muted">Loading…</div></div>
    <div class="panel" style="margin-top:16px"><div class="head"><h3>Everything it has learned (${d.kb.length})</h3><span class="row"><a class="btn sm" href="/api/admin/ai/export" download>Export</a><label class="btn sm">Import<input type="file" id="k_imp" accept="application/json" hidden></label></span></div>
      <div class="tablewrap"><table class="data"><thead><tr><th>Question</th><th>Answer</th><th>Used</th><th></th></tr></thead><tbody>${d.kb.map((k) => `<tr style="${k.enabled ? '' : 'opacity:.5'}"><td><b>${esc(k.title)}</b><br><span class="small muted">${esc(k.category)}${k.keywords ? ' · ' + esc(k.keywords) : ''}</span>${k.model_file ? '<br><span class="small muted">3D model attached: ' + esc(k.model_name || 'Model') + '</span>' : ''}</td><td class="small">${esc(k.answer.slice(0, 140))}${k.answer.length > 140 ? '…' : ''}</td><td>${k.uses}</td><td class="right nowrap"><button class="btn sm" data-edit="${k.id}">Edit</button> <button class="btn sm danger" data-del="${k.id}">Delete</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nothing yet.</td></tr>'}</tbody></table></div></div>`;
    const body = () => ({ title: $('#k_t').value, answer: $('#k_a').value, keywords: $('#k_k').value, category: $('#k_c').value, enabled: $('#k_e').checked, link_label: $('#k_ll').value, link_url: $('#k_lu').value, model_file: modelFile, model_name: modelName });
    if (!teacher) api('/admin/ai/learning').then((L) => { const el2 = $('#lrn_body'); if (!el2) return; el2.innerHTML = `<div class="row" style="gap:18px;flex-wrap:wrap"><span><b>${L.up}</b> 👍</span><span><b>${L.down}</b> 👎</span><span><b>${L.tags}</b> learned word→product links</span><span><b>${L.aliases}</b> learned ways to ask a question</span><span><b>${L.pendingCorrections || 0}</b> corrections waiting for review</span></div>${L.top.length ? '<p style="margin:10px 0 4px">Strongest links it has learned:</p>' + L.top.map((x) => `<div>“${esc(x.term)}” → ${esc(x.name)} <span class="muted">(${x.n}×)</span></div>`).join('') : '<p>Nothing learned yet. It starts once visitors use the chat.</p>'}`; }).catch(() => {});
    $('#lrn_reset').onclick = async () => { if (confirm('Forget everything it learned from visitors, including pending answer corrections? Answers you taught it stay.') && await run(() => api('/admin/ai/learning', { method: 'DELETE' }), 'Learning reset')) { d.corrections = []; paint(); } };
    $('#aikb').onsubmit = async (e) => { e.preventDefault(); $('#k_err').textContent = ''; try { if (editing) { const r = await api('/admin/ai/kb/' + editing.id, { method: 'PUT', body: body() }); d.kb = r.kb; } else if (prefill?.correctionId) { const r = await api('/admin/ai/corrections/' + prefill.correctionId + '/approve', { body: body() }); d.kb = r.kb; d.corrections = r.corrections || d.corrections; } else { const r = await api('/admin/ai/kb', { body: { ...body(), from_unanswered: prefill?.uid } }); d.kb = r.kb; d.unanswered = r.unanswered; } toast('Saved. The assistant knows this now.'); editing = null; prefill = null; paint(); } catch (x) { $('#k_err').textContent = x.message; } };
    $('#k_model').onchange = async (e) => {
      const file = e.target.files?.[0]; if (!file) return;
      if (!/\.stl$/i.test(file.name)) { $('#k_err').textContent = 'Choose an STL 3D model file.'; e.target.value = ''; return; }
      if (file.size > 30 * 1048576) { $('#k_err').textContent = 'The STL must be 30 MB or smaller.'; e.target.value = ''; return; }
      $('#k_err').textContent = '';
      const status = $('#k_model_status'); status.textContent = 'Uploading 3D model…';
      try {
        const up = await api('/admin/ai/model-upload', { body: { data: await fileToB64(file) } });
        modelFile = up.url; modelName = file.name.slice(0, 100);
        status.textContent = 'Attached: ' + modelName + '. It will appear in the assistant when this answer matches.';
        $('#k_model_remove').hidden = false;
      } catch (error) { status.textContent = modelFile ? 'Previous model is still attached: ' + (modelName || '3D model') : 'No model attached.'; $('#k_err').textContent = error.message || 'Model upload failed.'; }
      e.target.value = '';
    };
    $('#k_model_remove').onclick = () => {
      modelFile = ''; modelName = '';
      $('#k_model_status').textContent = 'No 3D model attached.';
      $('#k_model_remove').hidden = true;
      $('#k_model').value = '';
    };
    $('#k_cancel')?.addEventListener('click', () => { editing = null; prefill = null; paint(); });
    $('#t_go').onclick = async () => { const m = $('#t_q').value.trim(); if (!m) return; const r = await run(() => api('/admin/ai/test', { body: { message: m } })); if (!r) return; const b = $('#t_res'); b.hidden = false; b.innerHTML = `<b>${r.source === 'knowledge' ? '✓ From your knowledge' : 'Built-in answer'}</b><br>${esc(r.reply)}${(r.links || []).length ? '<br>' + r.links.map((l) => `<span class="pill">${esc(l.label)}</span>`).join(' ') : ''}${(r.products || []).length ? `<br><span class="small muted">Shows ${r.products.length} product(s)</span>` : ''}`; };
    $('#t_q').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#t_go').click(); } };
    $('#aicfg').onsubmit = async (e) => { e.preventDefault(); const r = await run(() => api('/admin/ai/config', { method: 'PUT', body: { enabled: $('#c_on').checked, name: $('#c_n').value, greeting: $('#c_g').value, fallback: $('#c_f').value, offMessage: $('#c_o').value } }), 'Settings saved'); if (r) d.config = r; };
    el.onclick = async (e) => { const b = e.target.closest('button'); if (!b) return; const D = b.dataset;
      if (D.edit) { editing = d.kb.find((k) => k.id === +D.edit); prefill = null; paint(); window.scrollTo(0, 0); }
      if (D.teach) { const u = d.unanswered.find((x) => x.id === +D.teach); prefill = { title: u.text, answer: '', keywords: '', category: 'general', link_label: '', link_url: '', enabled: 1, uid: u.id }; editing = null; paint(); window.scrollTo(0, 0); $('#k_a').focus(); }
      if (D.reviewCorrection) { const x = (d.corrections || []).find((item) => item.id === +D.reviewCorrection); if (x) { prefill = { title: x.question, answer: '', keywords: '', category: 'general', link_label: '', link_url: '', enabled: 1, correctionId: x.id, failedAnswer: x.failed_answer }; editing = null; paint(); window.scrollTo(0, 0); $('#k_a').focus(); } }
      if (D.dismiss) { const r = await run(() => api('/admin/ai/unanswered/' + D.dismiss, { method: 'DELETE' })); if (r) { d.unanswered = r.unanswered; paint(); } }
      if (D.del && confirm('Delete this answer?')) { const r = await run(() => api('/admin/ai/kb/' + D.del, { method: 'DELETE' })); if (r) { d.kb = r.kb; paint(); } }
      if (b.id === 'u_clear' && confirm('Clear the whole list?')) { const r = await run(() => api('/admin/ai/unanswered/all', { method: 'DELETE' })); if (r) { d.unanswered = r.unanswered; paint(); } } };
    $('#k_imp').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { const j = JSON.parse(await f.text()); const r = await run(() => api('/admin/ai/import', { body: { entries: j.entries || [] } }), 'Imported'); if (r) { d.kb = r.kb; toast(`${r.added} added, ${r.skipped} skipped`); paint(); } } catch { toast('That file is not a valid export.', 'bad'); } };
    if (teacher) { /* teachers add answers and test the bot; settings, learning reset, import/export and deleting stay with the owner */
      for (const sel of ['#lrn', '#aicfg', '#u_clear', '[data-del]', 'a[download]', '#k_imp']) $$(sel, el).forEach((x) => { const t = sel === '#aicfg' ? x.previousElementSibling : sel === '#k_imp' ? x.closest('label') : null; if (t) t.hidden = true; x.hidden = true; });
      const note = document.createElement('p'); note.className = 'callout'; note.innerHTML = '<b>Teaching mode.</b> You can add answers, edit them and test the assistant. Everything you add may be shown to any visitor, so never include private details.'; el.prepend(note);
    }
  };
  paint();
}


/* ---------- partners (owner) ---------- */
const PERM_LABEL = { dashboard: 'Home', products: 'Add & edit their items', orders: 'Orders & print queue', custom: 'Custom orders', reviews: 'Reviews on their items', photos: 'Printed photos', filament: 'Their own filament', aiteach: 'Teach & test the AI assistant' };
async function partners(el, [pid]) {
  const d = await api('/admin/partners'); const permBoxes = (sel = []) => d.partnerPerms.map((p) => `<label class="chip"><input type="checkbox" name="perm" value="${p}" ${sel.includes(p) ? 'checked' : ''}> ${esc(PERM_LABEL[p] || p)}</label>`).join('');
  el.innerHTML = `${head('Partners')}<p class="muted">Partners get their own private panel: they add their own items, their orders go only to them, and they use their own filament. They can never open your admin panel. Give each partner a <b>secret name</b>: it shows beside their items and orders for you (and them) only, never to customers.</p>
  <form class="panel" id="pn"><h2>Add a partner</h2><div class="grid"><div><label for="pn_n">Their name</label><input id="pn_n"></div><div><label for="pn_c">Secret name</label><input id="pn_c" maxlength="40" placeholder="e.g. Falcon"></div><div><label for="pn_b">Business / shop name (optional)</label><input id="pn_b"></div><div><label for="pn_e">Email (their sign-in)</label><input id="pn_e" type="email" autocomplete="off"></div><div><label for="pn_p">Password you choose for them (4+ characters)</label><input id="pn_p" type="text" autocomplete="off"></div></div>
  <p class="small"><b>What they can use:</b></p><div class="row" style="flex-wrap:wrap">${permBoxes(['dashboard', 'products', 'orders', 'filament'])}</div><label class="chip" style="margin-top:8px"><input type="checkbox" id="pn_a" checked> New items go live without my approval</label><p><button class="btn primary" type="submit">Create partner</button></p></form>
  <div class="panel" style="margin-top:14px"><h2>Custom orders go to</h2><p class="small muted">Every custom-design order comes to you unless you switch it. You can also move any single order from its own page.</p><select id="cv"><option value="0">Me (owner)</option>${d.partners.filter((x) => x.active && !x.vacation).map((x) => `<option value="${x.id}" ${x.id === d.custom_vendor_id ? 'selected' : ''}>${esc(x.codename)}</option>`).join('')}</select></div>
  <div style="margin-top:14px">${d.partners.map((a) => `<div class="panel" style="margin-bottom:10px" data-id="${a.id}"><b>${esc(a.codename)}</b> · ${esc(a.name)}${a.business ? ' · ' + esc(a.business) : ''} · ${esc(a.email)} ${a.active ? '' : pill('bad', 'off')} ${a.vacation ? pill('warn', 'on vacation') : ''} ${a.unread ? pill('warn', a.unread + ' new message' + (a.unread > 1 ? 's' : '')) : ''}${a.gets_custom ? ' ' + pill('ok', 'gets custom orders') : ''}<p class="small muted">${a.products} item${a.products === 1 ? '' : 's'} · ${a.open_orders} open order${a.open_orders === 1 ? '' : 's'}${a.pending ? ` · <b>${a.pending} waiting for approval</b>` : ''}</p>
    <div class="row" style="flex-wrap:wrap">${permBoxes(a.perms).replace(/name="perm"/g, 'name="perm' + a.id + '"')}</div>
    <div class="row" style="margin-top:8px;flex-wrap:wrap"><label class="chip"><input type="checkbox" data-auto="${a.id}" ${a.auto_publish ? 'checked' : ''}> Items go live without approval</label><label class="chip"><input type="checkbox" data-vac="${a.id}" ${a.vacation ? 'checked' : ''}> On vacation</label><label class="chip"><input type="checkbox" data-act="${a.id}" ${a.active ? 'checked' : ''}> Account active</label><input data-pw="${a.id}" placeholder="New password (4+)" autocomplete="off" style="max-width:200px"><button class="btn sm" data-save="${a.id}">Save</button><button class="btn sm" data-msg="${a.id}">Messages</button></div><div data-thread="${a.id}"></div></div>`).join('') || '<p class="muted">No partners yet.</p>'}</div>`;
  $('#pn').onsubmit = async (e) => { e.preventDefault(); const perms = $$('#pn input[name=perm]:checked').map((x) => x.value); if (await run(() => api('/admin/partners', { body: { name: $('#pn_n').value, codename: $('#pn_c').value, business: $('#pn_b').value, email: $('#pn_e').value, password: $('#pn_p').value, perms, auto_publish: $('#pn_a').checked } }), 'Partner created')) reload(); };
  $('#cv').onchange = async () => { await run(() => api('/admin/custom-routing', { method: 'PUT', body: { vendor_id: $('#cv').value } }), 'Custom orders updated'); reload(); };
  el.onclick = async (e) => {
    const sv = e.target.closest('[data-save]'); const mg = e.target.closest('[data-msg]');
    if (sv) { const id = sv.dataset.save; const card = sv.closest('[data-id]'); const perms = $$(`input[name=perm${id}]:checked`, card).map((x) => x.value); const pw = $(`[data-pw="${id}"]`, card).value; if (await run(() => api('/admin/partners/' + id, { method: 'PUT', body: { perms, auto_publish: $(`[data-auto="${id}"]`, card).checked, vacation: $(`[data-vac="${id}"]`, card).checked, active: $(`[data-act="${id}"]`, card).checked, ...(pw ? { password: pw } : {}) } }), 'Saved')) reload(); }
    if (mg) thread(mg.dataset.msg, $(`[data-thread="${mg.dataset.msg}"]`, el), true);
  };
}
async function thread(pid, box, owner) {
  const url = owner ? `/admin/partners/${pid}/messages` : '/admin/messages'; const list = await api(url);
  box.innerHTML = `<div style="max-height:260px;overflow:auto;margin:8px 0">${list.map((m) => `<p class="small" style="${(m.sender === 'owner') === owner ? 'text-align:right' : ''}"><span class="pill ${m.sender === 'owner' ? 'ok' : ''}">${m.sender === 'owner' ? 'Owner' : 'Partner'}</span> ${esc(m.body)}<br><span class="muted">${fmtAt(m.at)}</span></p>`).join('') || '<p class="muted small">No messages yet.</p>'}</div><form class="row"><input style="flex:1" placeholder="Type a message…" maxlength="2000"><button class="btn sm primary">Send</button></form>`;
  const sc = box.firstElementChild; sc.scrollTop = sc.scrollHeight;
  box.querySelector('form').onsubmit = async (e) => { e.preventDefault(); const i = box.querySelector('input'); if (!i.value.trim()) return; if (await run(() => api(url, { body: { body: i.value } }))) thread(pid, box, owner); };
}
async function messages(el) {
  el.innerHTML = `${head('Messages')}<p class="muted">Your private messages with the owner and customers who purchased your items.</p><h3>Owner messages</h3><div class="panel" id="th"></div><h3 style="margin-top:22px">Customer conversations</h3><div id="buyer-threads"><p class="muted">Loading…</p></div>`;
  if (me.role === 'partner') await thread(0, $('#th'), false); else { $('#th').innerHTML = '<p class="muted">Customer messages about your own Isaiah 3D items appear below.</p>'; }
  const list = await api('/admin/customer-threads');
  $('#buyer-threads').innerHTML = list.map((t) => `<div class="panel" style="margin:8px 0"><b>Order ${esc(t.number)}</b> · ${esc(t.name)} ${t.unread ? pill('warn', t.unread + ' new') : ''}<div><button class="btn sm" data-buyer-thread="${t.id}">Open conversation</button><div data-buyer-box="${t.id}"></div></div></div>`).join('') || '<p class="muted">No customer messages yet.</p>';
  $('#buyer-threads').onclick = async (e) => {
    const b = e.target.closest('[data-buyer-thread]'); if (!b) return;
    const id = b.dataset.buyerThread, box = $(`[data-buyer-box="${id}"]`, $('#buyer-threads')), list = await api('/admin/customer-threads/' + id);
    box.innerHTML = `<div style="max-height:240px;overflow:auto;margin:8px 0">${list.map((m) => `<p class="small"><b>${m.sender === 'buyer' ? 'Customer' : 'You'}:</b> ${esc(m.body)}<br><span class="muted">${fmtAt(m.at)}</span></p>`).join('') || '<p class="muted">No messages yet.</p>'}</div><form class="row"><input style="flex:1" maxlength="1500" placeholder="Reply to customer…"><button class="btn sm primary">Send</button></form>`;
    box.querySelector('form').onsubmit = async (ev) => { ev.preventDefault(); const input = box.querySelector('input'); if (!input.value.trim()) return; if (await run(() => api('/admin/customer-threads/' + id, { body: { body: input.value } }))) b.click(); };
  };
}
async function partneritems(el) {
  const d = await api('/admin/partner-items');
  el.innerHTML = `${head('Partner items')}<p class="muted">Everything your partners are selling, grouped by their secret name. Items waiting for approval are marked.</p>${d.partners.map((a) => `<div class="panel" style="margin-bottom:14px"><h2>${esc(a.codename)} <span class="small muted">${esc(a.name)}${a.business ? ' · ' + esc(a.business) : ''}${a.active ? '' : ' · account off'}</span></h2>${table(['Item', 'Status', 'Price', 'Stock', ''], a.items.map((p) => `<tr><td><b>${esc(p.name)}</b></td><td>${pill(p.status === 'published' ? 'ok' : 'warn', p.status === 'pending' ? 'needs approval' : p.status.replace('_', ' '))}</td><td>${money(p.price_cents)}</td><td>${p.made_to_order ? 'made to order' : p.stock}</td><td><a class="btn sm" href="#/admin/products/${p.id}">Open</a>${p.status === 'pending' ? ` <button class="btn sm primary" data-ok="${p.id}">Approve</button>` : ''}</td></tr>`))}</div>`).join('') || '<p class="muted">No partners yet.</p>'}`;
  el.onclick = async (e) => { const b = e.target.closest('[data-ok]'); if (b && await run(() => api('/admin/products/' + b.dataset.ok + '/approve', { method: 'POST', body: {} }), 'Approved and live')) reload(); };
}
