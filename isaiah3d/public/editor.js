// Live site editor: shown only to a signed-in admin who opened it from Admin → Site editor.
// Lets the owner view every page, change colors/sizes/fonts/background, edit any text, reorder or hide sections, then Save (with undo history).
import { api, toast, esc, shrinkImage } from '/util.js';
import * as fx from '/sitefx.js';
const safeRemoveSession = (key) => { try { window.sessionStorage.removeItem(key); } catch { /* browser storage may be blocked */ } };
const T = window.I3DTheme; let draft, saved, host, tab = 'pages', textMode = false, dirty = false, hist = [], presets = [], pop = null;
const clone = (o) => JSON.parse(JSON.stringify(o));
const LABELS = { bg: 'Page background', bg2: 'Inputs / dark areas', panel: 'Cards', panel2: 'Cards (lighter)', line: 'Borders', text: 'Text', muted: 'Soft text', neon: 'Accent', neon2: 'Accent 2' };
const CSSVAR = { bg: '--bg', bg2: '--bg2', panel: '--panel', panel2: '--panel2', line: '--line', text: '--text', muted: '--muted', neon: '--neon', neon2: '--neon2' };
const PAGES = [['Home', '#/'], ['Shop', '#/shop'], ['A product page', '@product'], ['Design Studio', '#/studio'], ['Custom Prints', '#/custom'], ['AI Assistant', '#/assistant'], ['Product Requests', '#/requests'], ['Order Status', '#/status'], ['About', '#/about'], ['Cart', '#/cart'], ['Saved items', '#/wishlist'], ['How it works', '#/info/how-it-works'], ['What can I print?', '#/info/what-can-i-print'], ['Ordering', '#/info/ordering'], ['Payment & pickup', '#/info/payment'], ['Privacy', '#/info/privacy'], ['Cancellation & refunds', '#/info/cancellation'], ['Custom print policy', '#/info/custom-prints'], ['AI-generated models', '#/info/ai-models'], ['Page not found (404)', '#/nothing-here']];
const hex = (v) => { v = String(v || '').trim(); return /^#[0-9a-f]{6}$/i.test(v) ? v : /^#[0-9a-f]{3}$/i.test(v) ? '#' + [...v.slice(1)].map((c) => c + c).join('') : '#000000'; };
const curVar = (k) => hex(getComputedStyle(document.documentElement).getPropertyValue(CSSVAR[k]));

function theme() { let el = document.getElementById('site-theme'); if (!el) { el = document.createElement('style'); el.id = 'site-theme'; document.head.append(el); } return el; }
function changed() { dirty = true; theme().textContent = T.css(draft.theme); fx.setState(draft); status(); }
function status() { const s = $('#ed-status'); if (s) { s.textContent = dirty ? '● Unsaved changes' : '✓ All changes saved'; s.style.color = dirty ? '#ffc83d' : '#2fd27a'; } }
const $ = (s, r = document) => r.querySelector(s);

export async function mountEditor() {
  if (host) return;
  try { const r = await api('/admin/site-config'); saved = { theme: r.theme, edits: r.edits, layout: r.layout }; hist = r.history; presets = r.presets; } catch { safeRemoveSession('i3d_edit'); return; }
  draft = clone(saved); host = document.createElement('aside'); host.id = 'i3d-editor'; host.setAttribute('data-noedit', ''); host.setAttribute('aria-label', 'Site editor'); document.body.append(host);
  const st = document.createElement('style'); st.id = 'i3d-editor-css'; st.textContent = CSS; document.head.append(st);
  document.documentElement.classList.add('i3d-editing', 'i3d-open'); build();
  host.addEventListener('click', onHostClick); host.addEventListener('input', onInput); host.addEventListener('change', onInput);
  addEventListener('hashchange', () => setTimeout(() => { if (host && (tab === 'layout' || tab === 'pages')) render(); }, 450)); addEventListener('beforeunload', (e) => { if (dirty && host) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('click', onPageClick, true); document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });
}
function build() {
  host.innerHTML = `<div class="ed-head"><b>Site editor</b><span id="ed-status" role="status"></span><button data-act="collapse" aria-label="Collapse editor" title="Collapse">▾</button></div>
  <div class="ed-tabs" role="tablist">${[['pages', 'Pages'], ['look', 'Look'], ['bg', 'Background'], ['text', 'Text'], ['layout', 'Layout'], ['hist', 'History']].map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${l}</button>`).join('')}</div>
  <div class="ed-body" id="ed-body"></div><div class="ed-foot"><button class="ed-btn pri" data-act="save">Save changes</button><button class="ed-btn" data-act="discard">Discard</button><button class="ed-btn" data-act="exit">Exit</button></div>`;
  render(); status();
}
function render() {
  $('#ed-body').innerHTML = ({ pages, look, bg, text, layout, hist: history }[tab])(); $$('[data-tab]', host).forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === tab));
}
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const slider = (k, label, min, max, step, v, unit = '') => `<label class="ed-l">${label}: <b id="v_${k}">${v}${unit}</b><input type="range" data-theme="${k}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;

function pages() {
  const cur = location.hash || '#/';
  return `<p class="ed-h">Open any page to edit it. Your changes stay while you move between pages.</p><div class="ed-list">${PAGES.map(([n, h]) => `<button class="ed-row" data-go="${h}" ${h === cur ? 'aria-current="page"' : ''}>${esc(n)}</button>`).join('')}</div>`;
}
function look() {
  const c = draft.theme.colors, t = draft.theme;
  return `<p class="ed-h">Colors</p><div class="ed-presets">${presets.map((p) => `<button class="ed-chip" data-preset="${p.key}">${esc(p.name)}</button>`).join('')}</div>
  <div class="ed-colors">${Object.keys(LABELS).map((k) => `<label class="ed-c"><input type="color" data-color="${k}" value="${c[k] || curVar(k)}"><span>${LABELS[k]}</span>${c[k] ? `<button class="ed-x" data-uncolor="${k}" aria-label="Reset ${LABELS[k]}">×</button>` : ''}</label>`).join('')}</div>
  <p class="ed-h">Size &amp; shape</p>${slider('fontScale', 'Text size', 75, 150, 5, t.fontScale, '%')}${slider('headingScale', 'Heading size', 70, 160, 5, t.headingScale, '%')}${slider('buttonScale', 'Button size', 70, 160, 5, t.buttonScale, '%')}${slider('spacing', 'Space between sections', 40, 220, 10, t.spacing, '%')}${slider('radius', 'Corner roundness', 0, 40, 1, t.radius, 'px')}${slider('width', 'Page width', 800, 1800, 20, t.width, 'px')}
  <label class="ed-l">Font<select data-theme="font">${T.FONTS.map((f) => `<option ${t.font === f ? 'selected' : ''}>${f}</option>`).join('')}</select></label>`;
}
function bg() {
  const b = draft.theme.bg;
  return `<label class="ed-l">Store background<select data-bg="mode">${[['default', 'Original glow'], ['color', 'Solid color'], ['gradient', 'Gradient'], ['image', 'Picture'], ['grid', 'Grid lines'], ['dots', 'Dots']].map(([v, l]) => `<option value="${v}" ${b.mode === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  ${['color', 'gradient'].includes(b.mode) ? `<label class="ed-l">Color<input type="color" data-bg="color" value="${b.color}"></label>` : ''}
  ${b.mode === 'gradient' ? `<label class="ed-l">Second color<input type="color" data-bg="color2" value="${b.color2}"></label><label class="ed-l">Angle: <b id="v_angle">${b.angle}°</b><input type="range" data-bg="angle" min="0" max="360" step="5" value="${b.angle}"></label>` : ''}
  ${b.mode === 'image' ? `<div class="ed-l">Picture ${b.image ? `<img src="${esc(b.image)}" alt="" class="ed-thumb">` : '<span class="ed-h">None yet</span>'}<label class="ed-btn">Choose a picture<input type="file" accept="image/*" id="bgfile" hidden></label>${b.image ? '<button class="ed-btn" data-act="bgclear">Remove picture</button>' : ''}</div>
  <label class="ed-l">Darken picture: <b id="v_overlay">${b.overlay}%</b><input type="range" data-bg="overlay" min="0" max="95" step="5" value="${b.overlay}"></label><label class="ed-l">Blur: <b id="v_blur">${b.blur}px</b><input type="range" data-bg="blur" min="0" max="20" step="1" value="${b.blur}"></label><label class="ed-c"><input type="checkbox" data-bg="fixed" ${b.fixed ? 'checked' : ''}><span>Keep still while scrolling</span></label>` : ''}
  <p class="ed-h">Tip: text needs to stay readable — use “Darken picture” for busy photos.</p>`;
}
function text() {
  const E = Object.entries(draft.edits);
  return `<button class="ed-btn ${textMode ? 'pri' : ''}" data-act="textmode">${textMode ? '✓ Click any text on the page…' : 'Turn on click-to-edit'}</button>
  <p class="ed-h">${textMode ? 'Click any word or sentence on the page to change its wording, color, size, or hide it. Links and buttons won’t open while this is on.' : 'Turn it on, then click text on any page.'}</p>
  <p class="ed-h">Edited texts (${E.length})</p><div class="ed-list">${E.map(([k, v]) => `<div class="ed-row"><span title="${esc(k)}">${v.t === '' ? '(deleted text)' : esc((v.t ?? k).slice(0, 48))}${v.h ? ' (hidden)' : ''}</span><button class="ed-x" data-unedit="${esc(k)}" aria-label="Reset this text">↺</button></div>`).join('') || '<p class="ed-h">Nothing edited yet.</p>'}</div>`;
}
function boxes() { return [['Menu', 'site', 'nav.main', 'nav:'], ['This page’s sections', fx.pageKey(), '#page', ''], ['Footer columns', 'site', 'footer .fgrid', 'foot:']]; }
function layout() {
  return boxes().map(([title, page, sel, prefix]) => {
    const box = $(sel); if (!box) return ''; const items = fx.keysOf(box, prefix); const L = draft.layout[page] || {};
    return `<p class="ed-h">${title}</p><div class="ed-list">${items.map(({ key }, i) => { const name = key.replace(/^(nav:|foot:)/, '').replace(/#\d+$/, ''); const hid = (L.hidden || []).includes(key); const st = L.styles?.[key] || {};
      return `<div class="ed-row2"><span class="ed-n ${hid ? 'off' : ''}">${esc(name)}</span><span class="ed-ctl"><button data-mv="${esc(key)}" data-dir="-1" data-box="${sel}" aria-label="Move ${esc(name)} up" ${i === 0 ? 'disabled' : ''}>↑</button><button data-mv="${esc(key)}" data-dir="1" data-box="${sel}" aria-label="Move ${esc(name)} down" ${i === items.length - 1 ? 'disabled' : ''}>↓</button><button data-hide="${esc(key)}" data-box="${sel}" aria-pressed="${hid}" aria-label="${hid ? 'Show' : 'Hide'} ${esc(name)}">${hid ? '🚫' : '👁'}</button></span>
      ${sel === '#page' ? `<span class="ed-sty"><input type="color" data-sbg="${esc(key)}" value="${st.bg || '#0e1730'}" aria-label="Background for ${esc(name)}"><input type="range" data-spad="${esc(key)}" min="0" max="300" step="10" value="${st.pad ?? 100}" aria-label="Padding for ${esc(name)}">${st.bg || st.pad ? `<button class="ed-x" data-sreset="${esc(key)}" aria-label="Reset style">×</button>` : ''}</span>` : ''}</div>`; }).join('')}</div>`;
  }).join('') + '<p class="ed-h">Tip: open a different page from the Pages tab to arrange its sections.</p>';
}
function history() {
  return `<p class="ed-h">Every save is kept. Restore an older version any time.</p><div class="ed-list">${hist.map((h) => `<div class="ed-row"><span>${esc(h.label)}<br><small>${esc(new Date(h.at).toLocaleString())}</small></span><button class="ed-btn sm" data-restore="${h.id}">Restore</button></div>`).join('') || '<p class="ed-h">No saved versions yet.</p>'}</div><button class="ed-btn dng" data-act="reset">Reset the whole site to the original look</button>`;
}

function setLayout(page, fn) { const L = (draft.layout[page] ||= { order: [], hidden: [], styles: {} }); L.hidden ||= []; L.styles ||= {}; L.order ||= []; fn(L); changed(); render(); }
function fullOrder(page) { return boxes().filter(([, p]) => p === page).flatMap(([, , sel, prefix]) => { const b = $(sel); return b ? fx.keysOf(b, prefix).map((i) => i.key) : []; }); }
async function onHostClick(e) {
  const t = e.target.closest('button,[data-go]'); if (!t) return; const d = t.dataset;
  if (d.tab) { tab = d.tab; closePop(); return render(); }
  if (d.go) { location.hash = d.go === '@product' ? await firstProduct() : d.go; return; }
  if (d.preset) { draft.theme.colors = clone(presets.find((p) => p.key === d.preset)?.colors || {}); changed(); return render(); }
  if (d.uncolor) { delete draft.theme.colors[d.uncolor]; changed(); return render(); }
  if (d.mv) { const page = boxes().find(([, , sel]) => sel === d.box)[1]; const keys = fx.keysOf($(d.box), boxes().find(([, , sel]) => sel === d.box)[3]).map((i) => i.key); const i = keys.indexOf(d.mv), j = i + +d.dir; if (j < 0 || j >= keys.length) return; [keys[i], keys[j]] = [keys[j], keys[i]]; return setLayout(page, (L) => { const others = fullOrder(page).filter((k) => !keys.includes(k)); L.order = page === 'site' ? (d.box === 'nav.main' ? [...keys, ...others] : [...others, ...keys]) : keys; }); }
  if (d.hide) { const page = boxes().find(([, , sel]) => sel === d.box)[1]; return setLayout(page, (L) => { L.hidden = L.hidden.includes(d.hide) ? L.hidden.filter((k) => k !== d.hide) : [...L.hidden, d.hide]; if (!L.order.length) L.order = fullOrder(page); }); }
  if (d.sreset) return setLayout(fx.pageKey(), (L) => { delete L.styles[d.sreset]; });
  if (d.unedit) { delete draft.edits[d.unedit]; changed(); return render(); }
  if (d.restore) { if (!confirm('Restore this version? Your current look is saved in History first.')) return; try { const r = await api('/admin/site-config/restore', { body: { id: +d.restore } }); applySaved(r); toast('Version restored'); } catch (er) { toast(er.message, 'bad'); } return; }
  switch (d.act) {
    case 'save': return save();
    case 'discard': if (!dirty || confirm('Throw away your unsaved changes?')) { draft = clone(saved); dirty = false; theme().textContent = T.css(draft.theme); fx.setState(draft); render(); status(); } return;
    case 'exit': if (dirty && !confirm('You have unsaved changes. Leave without saving?')) return; return exit();
    case 'collapse': host.classList.toggle('min'); t.textContent = host.classList.contains('min') ? '▴' : '▾'; document.documentElement.classList.toggle('i3d-open', !host.classList.contains('min')); return;
    case 'textmode': textMode = !textMode; document.documentElement.classList.toggle('i3d-text', textMode); closePop(); return render();
    case 'bgclear': draft.theme.bg.image = ''; changed(); return render();
    case 'reset': if (!confirm('Reset every color, size, text change and layout to the original look? You can still restore from History.')) return; draft = { theme: T.clean({}), edits: {}, layout: {} }; changed(); await save('Reset to original'); return render();
  }
}
function onInput(e) {
  const t = e.target, d = t.dataset;
  if (d.theme) { draft.theme[d.theme] = t.type === 'range' ? +t.value : t.value; const v = $('#v_' + d.theme); if (v) v.textContent = t.value + (d.theme === 'radius' || d.theme === 'width' ? 'px' : d.theme === 'font' ? '' : '%'); return changed(); }
  if (d.color) { draft.theme.colors[d.color] = t.value; changed(); if (e.type === 'change') render(); return; }
  if (d.bg) { const b = draft.theme.bg; b[d.bg] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value; const v = $('#v_' + d.bg); if (v) v.textContent = t.value + (d.bg === 'angle' ? '°' : d.bg === 'blur' ? 'px' : '%'); changed(); if (d.bg === 'mode' || t.type === 'checkbox') render(); return; }
  if (d.sbg || d.spad) { const key = d.sbg || d.spad; setLayoutQuiet(fx.pageKey(), (L) => { const s = (L.styles[key] ||= {}); if (d.sbg) s.bg = t.value; else s.pad = +t.value; }); return; }
  if (t.id === 'bgfile' && t.files[0]) upload(t.files[0]);
}
function setLayoutQuiet(page, fn) { const L = (draft.layout[page] ||= { order: [], hidden: [], styles: {} }); L.hidden ||= []; L.styles ||= {}; L.order ||= []; fn(L); changed(); }
async function upload(f) { try { const r = await api('/admin/site-upload', { body: { data: await shrinkImage(f, 1920) } }); draft.theme.bg.image = r.url; draft.theme.bg.mode = 'image'; changed(); render(); } catch (er) { toast(er.message, 'bad'); } }
async function firstProduct() { try { const r = await api('/products?limit=1'); return '#/product/' + r.items[0].slug; } catch { return '#/shop'; } }
function applySaved(r) { saved = { theme: r.theme, edits: r.edits, layout: r.layout }; draft = clone(saved); hist = r.history || hist; dirty = false; theme().textContent = T.css(draft.theme); fx.setState(draft); render(); status(); }
async function save(label) {
  try { const r = await api('/admin/site-config', { method: 'PUT', body: { theme: draft.theme, edits: draft.edits, layout: draft.layout, label: label || 'Saved changes' } }); applySaved(r); toast('Saved. Your visitors now see these changes.'); } catch (er) { toast(er.message, 'bad'); }
}
function exit() { closePop(); document.removeEventListener('click', onPageClick, true); textMode = false; draft = clone(saved); theme().textContent = T.css(saved.theme); fx.setState(saved); host.remove(); host = null; $('#i3d-editor-css')?.remove(); document.documentElement.classList.remove('i3d-editing', 'i3d-open', 'i3d-text'); safeRemoveSession('i3d_edit'); dirty = false; }

/* ---- click-to-edit text ---- */
function closePop() { pop?.remove(); pop = null; }
function onPageClick(e) {
  if (!textMode || !host) return; const t = e.target; if (!t.closest || !t.closest('#app') || t.closest('#i3d-editor') || t.closest('#i3d-pop')) return;
  e.preventDefault(); e.stopPropagation(); let node = null;
  const r = document.caretRangeFromPoint?.(e.clientX, e.clientY); if (r && r.startContainer.nodeType === 3 && r.startContainer.nodeValue.trim()) node = r.startContainer;
  if (!node) { const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (w.currentNode.nodeValue.trim()) { node = w.currentNode; break; } }
  if (!node || !node.parentElement || node.parentElement.closest('script,style,textarea,input,svg')) return toast('No text here. Click directly on some words.', 'bad');
  const key = fx.originalText(node); if (key.length > 400) return toast('That text is too long to edit as one piece. Click a shorter line.', 'bad');
  openPop(node, key, e.clientX, e.clientY);
}
function openPop(node, key, x, y) {
  closePop(); const cur = draft.edits[key] || {}; const el = node.parentElement; const cs = getComputedStyle(el);
  pop = document.createElement('div'); pop.id = 'i3d-pop'; pop.setAttribute('data-noedit', ''); pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Edit text');
  pop.innerHTML = `<label>Text<textarea id="pt" rows="3" maxlength="400">${esc(cur.t ?? key)}</textarea></label><div class="pr"><label><input type="checkbox" id="pcu" ${cur.c ? 'checked' : ''}> Color <input type="color" id="pc" value="${cur.c || hex(cs.color)}"></label><label><input type="checkbox" id="pb" ${cur.b ? 'checked' : ''}> Bold</label></div>
  <label>Size: <b id="psv">${cur.s || 100}%</b><input type="range" id="ps" min="50" max="300" step="10" value="${cur.s || 100}"></label><label class="ed-c"><input type="checkbox" id="ph" ${cur.h ? 'checked' : ''}><span>Hide this text</span></label>
  <div class="pr"><button class="ed-btn pri" id="pok">Apply</button><button class="ed-btn dng" id="pdel">Delete text</button><button class="ed-btn" id="prs">Reset</button><button class="ed-btn" id="pcl">Close</button></div>`;
  document.body.append(pop); pop.style.left = Math.min(innerWidth - 320, Math.max(8, x)) + 'px'; pop.style.top = Math.min(innerHeight - 330, Math.max(8, y + 12)) + 'px'; $('#pt', pop).focus();
  $('#ps', pop).oninput = (e) => { $('#psv', pop).textContent = e.target.value + '%'; };
  $('#pcl', pop).onclick = closePop;
  $('#pdel', pop).onclick = () => { draft.edits[key] = { ...(draft.edits[key] || {}), t: '' }; changed(); closePop(); if (tab === 'text') render(); toast('Text deleted. Save changes to publish it.'); };
  $('#prs', pop).onclick = () => { delete draft.edits[key]; changed(); closePop(); if (tab === 'text') render(); };
  $('#pok', pop).onclick = () => { const o = {}; const t = $('#pt', pop).value.trim(); if (t !== key) o.t = t; if ($('#pcu', pop).checked) o.c = $('#pc', pop).value; const s = +$('#ps', pop).value; if (s !== 100) o.s = s; if ($('#pb', pop).checked) o.b = 1; if ($('#ph', pop).checked) o.h = 1; if (Object.keys(o).length) draft.edits[key] = o; else delete draft.edits[key]; changed(); closePop(); if (tab === 'text') render(); };
}

const CSS = `html.i3d-open body{margin-right:352px}@media(max-width:900px){html.i3d-open body{margin-right:0;padding-bottom:46vh}}
#i3d-editor{position:fixed;top:0;right:0;bottom:0;width:352px;z-index:9998;background:#0a1020;color:#e8f0ff;border-left:1px solid #22d9ff55;display:flex;flex-direction:column;font:14px/1.4 Inter,system-ui,sans-serif;box-shadow:-12px 0 40px rgba(0,0,0,.5)}
#i3d-editor.min{top:auto;bottom:12px;right:12px;width:230px;height:auto;border:1px solid #22d9ff55;border-radius:14px}#i3d-editor.min>:not(.ed-head){display:none}
@media(max-width:900px){#i3d-editor{top:auto;width:100%;height:46vh;border-left:0;border-top:1px solid #22d9ff55}}
.ed-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid #1a2744}.ed-head b{font-size:15px;color:#22d9ff}.ed-head span{flex:1;font-size:12px}.ed-head button{background:none;border:0;color:#e8f0ff;font-size:16px;cursor:pointer}
.ed-tabs{display:flex;flex-wrap:wrap;gap:4px;padding:8px 10px;border-bottom:1px solid #1a2744}.ed-tabs button{background:#0e1730;border:1px solid #1a2744;color:#c6d4f0;border-radius:8px;padding:5px 9px;font:600 12px Inter;cursor:pointer}.ed-tabs button[aria-selected=true]{background:#22d9ff;color:#00131a;border-color:#22d9ff}
.ed-body{flex:1;overflow:auto;padding:12px 14px}.ed-foot{display:flex;gap:8px;padding:10px 14px;border-top:1px solid #1a2744}
.ed-btn{background:#0e1730;border:1px solid #1f3366;color:#e8f0ff;border-radius:9px;padding:7px 12px;font:600 13px Inter;cursor:pointer;display:inline-block}.ed-btn.pri{background:#22d9ff;color:#00131a;border:0}.ed-btn.dng{border-color:#7a2133;color:#ff8da1;margin-top:14px}.ed-btn.sm{padding:4px 9px}.ed-foot .pri{flex:1}
.ed-h{color:#8da2c8;font-size:12px;margin:12px 0 6px}.ed-list{display:grid;gap:6px}.ed-row{display:flex;justify-content:space-between;align-items:center;gap:8px;text-align:left;background:#0e1730;border:1px solid #1a2744;color:#e8f0ff;border-radius:9px;padding:8px 10px;font:500 13px Inter;cursor:pointer}.ed-row[aria-current=page]{border-color:#22d9ff;color:#22d9ff}.ed-row small{color:#8da2c8}
.ed-row2{background:#0e1730;border:1px solid #1a2744;border-radius:9px;padding:8px 10px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between}.ed-n{font-weight:600;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ed-n.off{opacity:.4;text-decoration:line-through}.ed-ctl button,.ed-x{background:#16224a;border:1px solid #243a73;color:#e8f0ff;border-radius:7px;width:30px;height:28px;cursor:pointer}.ed-ctl button:disabled{opacity:.3}.ed-sty{display:flex;gap:6px;align-items:center;width:100%}.ed-sty input[type=color]{width:34px;height:26px;padding:0;border:0;background:none}.ed-sty input[type=range]{flex:1}
.ed-l{display:block;margin:10px 0;font-size:12px;color:#a8b9db}.ed-l b{color:#e8f0ff}.ed-l input[type=range]{width:100%;accent-color:#22d9ff}.ed-l select,#i3d-pop textarea{width:100%;background:#060b17;border:1px solid #1f3366;color:#e8f0ff;border-radius:8px;padding:7px;margin-top:4px;font:13px Inter}
.ed-presets{display:flex;flex-wrap:wrap;gap:6px}.ed-chip{background:#0e1730;border:1px solid #1f3366;color:#e8f0ff;border-radius:99px;padding:4px 11px;font:600 12px Inter;cursor:pointer}.ed-chip:hover{border-color:#22d9ff}
.ed-colors{display:grid;gap:6px;margin-top:10px}.ed-c{display:flex;align-items:center;gap:8px;font-size:13px;color:#e8f0ff}.ed-c input[type=color]{width:38px;height:28px;padding:0;border:1px solid #1f3366;border-radius:6px;background:none}.ed-c span{flex:1}
.ed-thumb{width:100%;max-height:110px;object-fit:cover;border-radius:8px;margin:6px 0}
#i3d-pop{position:fixed;z-index:9999;width:300px;background:#0a1020;border:1px solid #22d9ff;border-radius:12px;padding:12px;box-shadow:0 12px 40px rgba(0,0,0,.6);color:#e8f0ff;font:13px Inter,sans-serif;display:grid;gap:8px}#i3d-pop label{display:block;font-size:12px;color:#a8b9db}#i3d-pop .pr{display:flex;gap:8px;align-items:center;flex-wrap:wrap}#i3d-pop input[type=range]{width:100%;accent-color:#22d9ff}#i3d-pop input[type=color]{width:34px;height:24px;padding:0;border:0;background:none}`;
