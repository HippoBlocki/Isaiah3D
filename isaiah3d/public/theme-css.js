/* Builds the site's theme CSS from a small settings object. Used by the server (so the page never flashes the old look)
   and by the live editor (instant preview). Plain script: works in the browser and in Node. */
(function (root) {
  var HEX = /^#[0-9a-fA-F]{6}$/;
  var DEFAULT_THEME = { colors: {}, fontScale: 100, headingScale: 100, radius: 16, width: 1240, spacing: 100, buttonScale: 100, font: 'system', bg: { mode: 'default', color: '#050b1a', color2: '#10285e', angle: 160, image: '', overlay: 55, fixed: true, blur: 0 } };
  var FONTS = { system: 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif', serif: 'Georgia,"Times New Roman",serif', rounded: '"Trebuchet MS","Segoe UI",system-ui,sans-serif', mono: 'ui-monospace,"SFMono-Regular",Menlo,Consolas,monospace' };
  var COLOR_KEYS = { bg: '--bg', bg2: '--bg2', panel: '--panel', panel2: '--panel2', line: '--line', text: '--text', muted: '--muted', neon: '--neon', neon2: '--neon2' };
  var PRESETS = {
    neon: { name: 'Neon (original)', colors: {} },
    midnight: { name: 'Midnight', colors: { bg: '#07080f', bg2: '#0e1020', panel: '#14172b', panel2: '#1b1f3a', line: '#2a2f55', neon: '#a78bfa', neon2: '#f472b6' } },
    ocean: { name: 'Ocean', colors: { bg: '#03121c', bg2: '#082433', panel: '#0b3045', panel2: '#10405b', line: '#1d5d80', neon: '#2dd4bf', neon2: '#38bdf8' } },
    sunset: { name: 'Sunset', colors: { bg: '#1a0b12', bg2: '#2a1220', panel: '#3a1829', panel2: '#4d2036', line: '#7a3552', neon: '#fb923c', neon2: '#f43f5e' } },
    forest: { name: 'Forest', colors: { bg: '#07140d', bg2: '#0d2417', panel: '#123222', panel2: '#194330', line: '#2b6b4b', neon: '#4ade80', neon2: '#a3e635' } },
    light: { name: 'Light', colors: { bg: '#f3f6fc', bg2: '#ffffff', panel: '#ffffff', panel2: '#e8eefb', line: '#c9d5ee', text: '#0f1b3a', muted: '#52618a', neon: '#0b6fd6', neon2: '#6d28d9' } },
  };
  function num(v, lo, hi, d) { v = Number(v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }
  function clean(t) {
    t = t || {}; var o = JSON.parse(JSON.stringify(DEFAULT_THEME)); var c = t.colors || {};
    Object.keys(COLOR_KEYS).forEach(function (k) { if (HEX.test(c[k] || '')) o.colors[k] = c[k].toLowerCase(); });
    o.fontScale = num(t.fontScale, 75, 150, 100); o.headingScale = num(t.headingScale, 70, 160, 100); o.radius = num(t.radius, 0, 40, 16); o.width = num(t.width, 800, 1800, 1240); o.spacing = num(t.spacing, 40, 220, 100); o.buttonScale = num(t.buttonScale, 70, 160, 100);
    o.font = FONTS[t.font] ? t.font : 'system';
    var b = t.bg || {}; o.bg.mode = ['default', 'color', 'gradient', 'image', 'grid', 'dots'].indexOf(b.mode) >= 0 ? b.mode : 'default';
    o.bg.color = HEX.test(b.color || '') ? b.color : o.bg.color; o.bg.color2 = HEX.test(b.color2 || '') ? b.color2 : o.bg.color2; o.bg.angle = num(b.angle, 0, 360, 160);
    o.bg.image = /^\/uploads\/[\w.-]+$/.test(b.image || '') ? b.image : ''; o.bg.overlay = num(b.overlay, 0, 95, 55); o.bg.fixed = b.fixed !== false; o.bg.blur = num(b.blur, 0, 20, 0);
    return o;
  }
  function css(theme) {
    var t = clean(theme), c = t.colors, v = [];
    Object.keys(COLOR_KEYS).forEach(function (k) { if (c[k]) v.push(COLOR_KEYS[k] + ':' + c[k]); });
    v.push('--radius:' + t.radius + 'px');
    var out = ':root{' + v.join(';') + '}';
    var d = DEFAULT_THEME; var custom = t.fontScale !== 100 || t.headingScale !== 100 || t.width !== d.width || t.spacing !== 100 || t.buttonScale !== 100 || t.font !== 'system' || t.radius !== 16 || Object.keys(c).length || t.bg.mode !== 'default';
    if (!custom) return '';
    out += 'html{font-size:' + t.fontScale + '%}body{font-family:' + FONTS[t.font] + '}';
    out += '.wrap{max-width:' + t.width + 'px}';
    var hs = t.headingScale / 100; out += 'h1{font-size:calc(clamp(1.9rem,4vw,3rem)*' + hs + ')}h2{font-size:calc(clamp(1.4rem,2.5vw,1.9rem)*' + hs + ')}h3{font-size:calc(1.1rem*' + hs + ')}';
    var sp = t.spacing / 100; out += 'section.block{margin:calc(44px*' + sp + ') 0}main{padding-top:calc(24px*' + sp + ')}.grid{gap:calc(16px*' + sp + ')}';
    var bs = t.buttonScale / 100; out += '.btn{min-height:calc(44px*' + bs + ');font-size:calc(1rem*' + bs + ');padding:calc(.6rem*' + bs + ') calc(1.2rem*' + bs + ')}.btn.sm{min-height:calc(34px*' + bs + ');font-size:calc(.85rem*' + bs + ')}.btn.big{min-height:calc(56px*' + bs + ')}';
    out += 'header.top{background:color-mix(in srgb,var(--bg) 84%,transparent)}.panel,.card{background:linear-gradient(180deg,var(--panel),color-mix(in srgb,var(--panel) 88%,#000))}';
    if (c.text) out += '.btn.primary,.search button{color:#fff}';
    var b = t.bg;
    if (b.mode === 'color') out += 'body{background:' + b.color + '}';
    else if (b.mode === 'gradient') out += 'body{background:linear-gradient(' + b.angle + 'deg,' + b.color + ',' + b.color2 + ') ' + (b.fixed ? 'fixed' : '') + '}';
    else if (b.mode === 'grid') out += 'body{background:linear-gradient(var(--line) 1px,transparent 1px) 0 0/44px 44px,linear-gradient(90deg,var(--line) 1px,transparent 1px) 0 0/44px 44px,var(--bg) fixed}';
    else if (b.mode === 'dots') out += 'body{background:radial-gradient(var(--line) 1.4px,transparent 1.6px) 0 0/26px 26px,var(--bg) fixed}';
    else if (b.mode === 'image' && b.image) out += 'body{background:var(--bg)}body::before{content:"";position:' + (b.fixed ? 'fixed' : 'absolute') + ';inset:0;z-index:-1;background:linear-gradient(color-mix(in srgb,var(--bg) ' + b.overlay + '%,transparent),color-mix(in srgb,var(--bg) ' + b.overlay + '%,transparent)),url(' + b.image + ') center/cover no-repeat;' + (b.blur ? 'filter:blur(' + b.blur + 'px);transform:scale(1.05);' : '') + '}';
    else if (b.mode === 'image') out += 'body{background:var(--bg)}';
    return out;
  }
  var api = { css: css, clean: clean, PRESETS: PRESETS, FONTS: Object.keys(FONTS), DEFAULT_THEME: DEFAULT_THEME, COLOR_KEYS: Object.keys(COLOR_KEYS) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.I3DTheme = api;
})(typeof window !== 'undefined' ? window : globalThis);
