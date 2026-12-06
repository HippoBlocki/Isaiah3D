// Applies the saved look to the live page: text edits (by original text), section order/visibility, per-section styles.
// The same module drives the live editor's preview, so what you see while editing is what visitors get after Save.
const SITE = window.__SITE || {};
export const state = { edits: SITE.edits || {}, layout: SITE.layout || {} };
const done = new WeakMap(); let applying = false, observer = null, timer = 0;
const inAdmin = () => /^#\/admin/.test(location.hash);
const skipEl = (el) => !el || el.closest('script,style,textarea,input,select,[data-noedit],#i3d-editor,svg');
export const pageKey = () => { const h = location.hash.replace(/^#\/?/, '').split('?')[0].split('/')[0]; return h || 'home'; };

function applyEdits(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
  for (const n of nodes) {
    const el = n.parentElement; if (skipEl(el)) continue; const rec = done.get(n); const cur = n.nodeValue; const key = rec ? rec.orig : cur.trim(); if (!key) continue;
    const e = state.edits[key]; const lead = cur.match(/^\s*/)[0], trail = cur.match(/\s*$/)[0];
    if (e) {
      const nv = lead + (e.t ?? key) + trail; const r = rec || { orig: key, el, set: {} }; r.el = el; done.set(n, r); if (n.nodeValue !== nv) n.nodeValue = nv;
      const st = { color: e.c || '', fontSize: e.s ? e.s + '%' : '', fontWeight: e.b ? '800' : '', display: e.h ? 'none' : '' };
      for (const [k, v] of Object.entries(st)) { if (v) { el.style[k] = v; r.set[k] = 1; } else if (r.set[k]) { el.style[k] = ''; delete r.set[k]; } }
      el.dataset.i3dEdited = '1'; if (e.h) el.dataset.i3dHidden = '1'; else delete el.dataset.i3dHidden;
    } else if (rec) { n.nodeValue = lead + rec.orig + trail; for (const k of Object.keys(rec.set)) rec.el.style[k] = ''; delete rec.el.dataset.i3dEdited; delete rec.el.dataset.i3dHidden; done.delete(n); }
  }
}
const textOf = (el) => (el.querySelector('h1,h2,h3,h4')?.textContent || el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
export function keysOf(container, prefix = '') {
  const used = new Map(); const out = [];
  for (const el of [...container.children]) {
    if (el.id === 'i3d-editor' || el.tagName === 'SCRIPT') continue; if (!el.dataset.i3dKey) { let k = prefix + (textOf(el) || el.className.split(' ')[0] || el.tagName.toLowerCase()); k = k.slice(0, 78); el.dataset.i3dKey = k; }
    let k = el.dataset.i3dKey; const c = (used.get(k) || 0) + 1; used.set(k, c); if (c > 1) k = k + '#' + c; out.push({ el, key: k });
  }
  return out;
}
const CONTAINERS = () => [['site', document.querySelector('nav.main'), 'nav:'], ['site', document.querySelector('footer .fgrid'), 'foot:'], [pageKey(), document.querySelector('#page'), '']];
function applyLayout() {
  for (const [page, box, prefix] of CONTAINERS()) {
    if (!box) continue; const L = state.layout[page] || {}; const items = keysOf(box, prefix);
    if (L.order?.length) { const map = new Map(items.map((i) => [i.key, i.el])); const listed = L.order.map((k) => map.get(k)).filter(Boolean); const rest = items.map((i) => i.el).filter((e) => !listed.includes(e)); const want = [...listed, ...rest]; const have = items.map((i) => i.el); if (want.some((e, i) => e !== have[i])) box.append(...want); }
    for (const { el, key } of keysOf(box, prefix)) {
      if ((L.hidden || []).includes(key)) el.dataset.i3dHidden = '1'; else if (!el.dataset.i3dEdited) delete el.dataset.i3dHidden;
      const st = L.styles?.[key]; el.style.background = st?.bg || ''; el.style.paddingBlock = st?.pad ? (st.pad * 0.4) + 'px' : ''; if (st?.bg) el.style.borderRadius = '20px'; else if (el.style.borderRadius === '20px') el.style.borderRadius = '';
    }
  }
}
export function apply() {
  if (inAdmin() || applying) return; applying = true;
  try { applyLayout(); const app = document.getElementById('app'); if (app) applyEdits(app); } finally { applying = false; observer?.takeRecords(); }
}
export function start() {
  const app = document.getElementById('app'); if (!app || observer) return;
  observer = new MutationObserver(() => { if (applying) return; clearTimeout(timer); timer = setTimeout(apply, 40); });
  observer.observe(app, { childList: true, subtree: true }); apply();
}
export function setState(s) { state.edits = s.edits || {}; state.layout = s.layout || {}; apply(); }
export const originalText = (node) => done.get(node)?.orig ?? node.nodeValue.trim();
const css = document.createElement('style'); css.textContent = '[data-i3d-hidden]{display:none!important}.i3d-editing [data-i3d-hidden]{display:revert!important;opacity:.35;outline:2px dashed #ff8da1}.i3d-editing.i3d-text #app *:hover{outline:1px dashed #22d9ff;outline-offset:2px;cursor:text}'; document.head.append(css);
