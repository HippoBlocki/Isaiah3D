// Interactive 3D preview (three.js, loaded only when a preview is on screen).
// Shows the REAL model: a quick low-detail mesh first, then the full preview mesh swaps in.
let THREE;
async function lib() { return (THREE ||= await import('./vendor/three.module.js')); }

// Compact welded mesh (see lib/previewmesh.js) -> smooth-shaded indexed geometry, Z-up -> Y-up.
function binGeometry(T, buf) {
  const dv = new DataView(buf); const nv = dv.getUint32(0, true), nt = dv.getUint32(4, true);
  const mn = [dv.getFloat32(8, true), dv.getFloat32(12, true), dv.getFloat32(16, true)], st = [dv.getFloat32(20, true), dv.getFloat32(24, true), dv.getFloat32(28, true)];
  const pos = new Float32Array(nv * 3); const q = new Uint16Array(buf, 32, nv * 3);
  for (let i = 0; i < nv; i++) { pos[i * 3] = mn[0] + q[i * 3] * st[0]; pos[i * 3 + 1] = mn[2] + q[i * 3 + 2] * st[2]; pos[i * 3 + 2] = -(mn[1] + q[i * 3 + 1] * st[1]); }
  const off = 32 + nv * 6 + ((nv * 6) % 4); const idx = new Uint32Array(buf.slice(off, off + nt * 12));
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(new T.BufferAttribute(idx, 1)); g.computeVertexNormals(); g.computeBoundingBox(); return g;
}

export async function mountViewer(el, parts, { color = '#2f6bff', auto = true, meshUrl = '', meshSpec = null } = {}) {
  const canWebGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();
  if (!canWebGL) { el.innerHTML = '<p class="muted pad">3D preview is not supported on this device.</p>'; return { update() {}, setColor() {}, destroy() {} }; }
  const T = await lib();
  const w = () => el.clientWidth || 400, h = () => el.clientHeight || 320;
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(w(), h());
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9; renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  el.innerHTML = ''; el.style.position = el.style.position || 'relative'; el.append(renderer.domElement);
  const cv = renderer.domElement; cv.setAttribute('aria-label', '3D preview. Drag to rotate, scroll or pinch to zoom.'); cv.style.touchAction = 'none'; cv.style.cursor = 'grab';
  const badge = document.createElement('div'); badge.className = 'vbadge'; badge.style.cssText = 'position:absolute;left:10px;bottom:10px;font:12px system-ui;color:#cfe3ff;background:#0a1630cc;padding:4px 10px;border-radius:999px;pointer-events:none;transition:opacity .4s'; el.append(badge);
  const say = (t) => { badge.textContent = t; badge.style.opacity = t ? 1 : 0; };

  const scene = new T.Scene(); const cam = new T.PerspectiveCamera(32, w() / h(), 0.5, 4000);
  /* studio reflections: a tiny lit room baked into an environment map (no external files) */
  { const env = new T.Scene(); env.background = new T.Color(0x0b1a33);
    const mk = (c, i, x, y, z, sx, sy, sz) => { const m = new T.Mesh(new T.BoxGeometry(sx, sy, sz), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i) })); m.position.set(x, y, z); env.add(m); };
    mk(0xffffff, 6, 0, 60, 0, 80, 2, 80); mk(0xbfd8ff, 3.5, -70, 20, 30, 2, 50, 60); mk(0x35d6ff, 3, 70, 10, -40, 2, 40, 60); mk(0xffe8cc, 2.5, 0, 15, 80, 90, 40, 2); mk(0x203a6a, 1.2, 0, -50, 0, 200, 2, 200);
    const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(env, 0.04).texture; pm.dispose(); }
  scene.add(new T.HemisphereLight(0xcfe0ff, 0x16233f, 0.3));
  const key = new T.DirectionalLight(0xffffff, 1.9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.4; scene.add(key, key.target);
  const rim = new T.DirectionalLight(0x4fdcff, 1.1); scene.add(rim);
  const disc = new T.Mesh(new T.CircleGeometry(1, 64), new T.MeshStandardMaterial({ color: 0x08122a, roughness: 0.95, metalness: 0 })); disc.rotation.x = -Math.PI / 2; disc.receiveShadow = true; scene.add(disc);
  const ring = new T.Mesh(new T.RingGeometry(0.985, 1, 96), new T.MeshBasicMaterial({ color: 0x35d6ff, transparent: true, opacity: 0.4, side: T.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; scene.add(ring);
  const group = new T.Group(); scene.add(group);
  const mat = new T.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0.0, clearcoat: 0.12, clearcoatRoughness: 0.6, envMapIntensity: 0.45 });
  const tint = (c) => { mat.color.set(c); const hh = {}; mat.color.getHSL(hh); if (hh.l < 0.14) mat.color.setHSL(hh.h, hh.s, 0.14); }; /* keep black filament visible on the dark stage */
  tint(color);

  let lastKey = '', radius = 60, cy = 30, yaw = 0.7, pitch = 0.32, dist = 200, tDist = 200, tYaw = yaw, tPitch = pitch, dragging = false, raf = 0, idle = auto, alive = true, visible = true, seq = 0, haveReal = false;
  const ptrs = new Map(); let pinch = 0;

  function fit(box) { // frame any model: centred, sitting on the stage, camera distance from its bounding sphere
    const size = box.getSize(new T.Vector3()); const sph = Math.max(size.length() / 2, 1); radius = sph; cy = size.y * 0.5; tDist = dist = (sph / Math.sin((cam.fov * Math.PI) / 360)) * 0.88;
    disc.scale.setScalar(Math.max(size.x, size.z) * 0.78 + 4); ring.scale.copy(disc.scale);
    key.position.set(sph * 1.4, sph * 2.4, sph * 1.6); key.target.position.set(0, cy, 0); const sc = key.shadow.camera; const r = sph * 1.4; sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = sph * 8; sc.updateProjectionMatrix();
    rim.position.set(-sph * 2, sph, -sph * 2); rim.target.position.set(0, cy, 0); scene.add(rim.target);
  }
  function clearGroup() { for (const m of group.children) m.geometry?.dispose(); group.clear(); }
  function show(g) {
    clearGroup(); const bb = g.boundingBox; const m = new T.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true;
    m.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); group.add(m);
    const first = !haveReal; haveReal = true; fit(new T.Box3(new T.Vector3(0, 0, 0), bb.max.clone().sub(bb.min))); if (!first) dist = tDist = dist; /* keep the user's zoom on the LOD swap */
  }
  function blocks(p) { // instant stand-in while the real mesh loads
    clearGroup(); const bm = new T.Box3();
    for (const P of p) {
      const [t, x, y, z, a, b, c] = P;
      if (t === 'k' || t === 'w') { /* tapered tube / flat plate (from-scratch models) */
        let m2;
        if (t === 'k') { const A = new T.Vector3(x, y, z), B = new T.Vector3(a, b, c), d = B.clone().sub(A), len = Math.max(d.length(), 1e-3); m2 = new T.Mesh(new T.CylinderGeometry(P[8] || 0.5, P[7] || 0.5, len, 14), mat); m2.position.copy(A.add(B).multiplyScalar(0.5)); m2.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); }
        else { const g2 = new T.BufferGeometry(); g2.setAttribute('position', new T.Float32BufferAttribute([x, y, z, a, b, c, P[7], P[8], P[9]], 3)); g2.computeVertexNormals(); const m3 = mat.clone(); m3.side = T.DoubleSide; m2 = new T.Mesh(g2, m3); }
        m2.castShadow = true; group.add(m2); continue;
      }
      let g = t === 's' ? new T.SphereGeometry(1, 24, 16) : t === 'b' ? new T.BoxGeometry(a, b, c) : t === 'c' ? new T.CylinderGeometry(a, a, b, 24) : new T.ConeGeometry(a, b, 24);
      const m = new T.Mesh(g, mat); m.position.set(x, y, z); if (t === 's') m.scale.set(a, b, c); m.castShadow = true; group.add(m);
    }
    if (group.children.length) { bm.setFromObject(group); fit(bm); }
  }
  async function getBuf(lod) {
    if (meshSpec) { const ms = meshSpec(); const r = await fetch(ms.url || '/api/design/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...ms, url: undefined, lod }) }); if (!r.ok) throw new Error('preview'); return r.arrayBuffer(); }
    const r = await fetch(`${meshUrl}${meshUrl.includes('?') ? '&' : '?'}lod=${lod}`); if (!r.ok) throw new Error('preview'); return r.arrayBuffer();
  }
  async function loadReal() {
    if (!meshUrl && !meshSpec) return; const k = meshSpec ? JSON.stringify(meshSpec()) : meshUrl; if (k === lastKey && haveReal) return; lastKey = k; const my = ++seq; say('Building 3D model…');
    try {
      const low = await getBuf('low'); if (!alive || my !== seq) return; show(binGeometry(T, low)); say('Refining detail…');
      const hi = await getBuf('medium'); if (!alive || my !== seq) return; show(binGeometry(T, hi)); say(''); /* full detail */
    } catch { if (alive && my === seq) { say(''); if (!haveReal) blocks(parts || []); } }
  }

  function frame() {
    raf = requestAnimationFrame(frame); if (!visible || document.hidden) return;
    if (idle && !dragging) tYaw += 0.0055;
    yaw += (tYaw - yaw) * 0.14; pitch += (tPitch - pitch) * 0.14; dist += (tDist - dist) * 0.14;
    cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, cy + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist); cam.lookAt(0, cy * 0.92, 0);
    renderer.render(scene, cam);
  }
  const zoom = (f) => { tDist = Math.max(radius * 1.25, Math.min(radius * 7, tDist * f)); };
  cv.addEventListener('pointerdown', (e) => { ptrs.set(e.pointerId, [e.clientX, e.clientY]); dragging = true; idle = false; cv.style.cursor = 'grabbing'; cv.setPointerCapture(e.pointerId); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  cv.addEventListener('pointermove', (e) => {
    const prev = ptrs.get(e.pointerId); if (!prev) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; return; }
    tYaw -= (e.clientX - prev[0]) * 0.009; tPitch = Math.max(-0.1, Math.min(1.4, tPitch + (e.clientY - prev[1]) * 0.007));
  });
  const up = (e) => { ptrs.delete(e.pointerId); pinch = 0; if (!ptrs.size) { dragging = false; cv.style.cursor = 'grab'; } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('dblclick', () => { tYaw = 0.7; tPitch = 0.32; if (haveReal || group.children.length) fit(new T.Box3().setFromObject(group)); idle = auto; });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom(1 + Math.sign(e.deltaY) * 0.09); }, { passive: false });
  cv.tabIndex = 0; cv.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') tYaw -= 0.14; if (e.key === 'ArrowRight') tYaw += 0.14; if (e.key === 'ArrowUp') tPitch = Math.min(1.4, tPitch + 0.08); if (e.key === 'ArrowDown') tPitch = Math.max(-0.1, tPitch - 0.08); if (e.key === '+' || e.key === '=') zoom(0.9); if (e.key === '-') zoom(1.1); idle = false; });
  const ro = new ResizeObserver(() => { if (!alive) return; renderer.setSize(w(), h()); cam.aspect = w() / h(); cam.updateProjectionMatrix(); }); ro.observe(el);
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; }); io.observe(el);

  if (parts && parts.length) blocks(parts);
  loadReal(); frame();
  return {
    update(p, col, spec) { if (col) tint(col); if (meshSpec || meshUrl) { if (spec !== false) loadReal(); } else if (p) blocks(p); },
    setColor(col) { tint(col); },
    destroy() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); clearGroup(); renderer.dispose(); mat.dispose(); },
  };
}
