/* Versioned Model Creator module for the automatic model feedback loop. */
/* Model creator screens (drop-in). Loaded on demand by app.js (Design Studio) and admin.js (AI bot section). */
import { $, $$, esc, api, toast, shrinkImage, fileToB64 } from '/util.js';

/* ---------- Design Studio: "How I built this" + "This isn't what I wanted" ---------- */
export function studioExtras(host, { res, st, onRetry }) {
  if (!host || !res) return;
  const how = res.estimate?.how || res.how;
  const fromScratch = res.spec?.shape === 'scratch';
  const box = document.createElement('div');
  box.className = 'check ok';
  box.innerHTML = `<div class="ic">⚑</div><div>
    <b>${fromScratch && how?.length ? 'Built from scratch from your words' : 'Help us improve the model generator'}</b>
    ${fromScratch && how?.length
      ? `<span>${how.map(esc).join('<br>')}</span>`
      : '<span>Flag this result when the generated model does not match what you described. Your report goes to the owner for review.</span>'}
    <span style="display:block;margin-top:8px"><button type="button" class="btn sm" id="mc_bad">Flag this model</button></span>
    <span id="mc_form" hidden style="display:none;margin-top:8px">
      <label for="mc_note">What did the generator get wrong or leave out? (optional)</label>
      <textarea id="mc_note" maxlength="300" rows="2" placeholder="Describe what should have been different." style="width:100%"></textarea>
      <button type="button" class="btn sm primary" id="mc_send" style="margin-top:6px">Send report to the owner</button>
    </span></div>`;
  host.append(box);
  $('#mc_bad', box).onclick = () => { const f = $('#mc_form', box); f.hidden = false; f.style.display = 'block'; };
  $('#mc_send', box).onclick = async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    button.textContent = 'Sending report…';
    try {
      const note = $('#mc_note', box).value;
      const report = await api('/design/report', { body: { prompt: st.prompt, note, ref: st.ref || '' } });
      box.querySelector('b').textContent = 'Report saved. I tried a revision using your correction; the owner can review both versions.';
      if (typeof onRetry === 'function' && report.attempt?.prompt) await onRetry(note, report.attempt.prompt, report.attempt);
      $('#mc_form', box).style.display = 'none';
      $('#mc_bad', box).remove();
    } catch (er) {
      toast(er.message, 'bad');
      button.disabled = false;
      button.textContent = 'Send report to the owner';
    }
  };
}

/* ---------- Admin: Model creator panel (inside the AI bot section) ---------- */
const isModel = (u) => /\.stl$/i.test(u || '');
const ARCHS = [['auto', 'Work it out from the words'], ['quad', 'Four-legged animal'], ['upright', 'Person / upright figure'], ['bird', 'Bird'], ['fish', 'Fish / sea creature'], ['serpent', 'Snake / worm / dragon body'], ['snail', 'Snail'], ['insect', 'Insect / spider'], ['ghost', 'Ghost'], ['snowman', 'Snowman / stacked balls'], ['vehicle', 'Car / truck / train'], ['craft', 'Plane / rocket / ship'], ['vessel', 'Boat'], ['building', 'Building'], ['vessel2', 'Vase / cup / bottle (spun)'], ['furniture', 'Furniture'], ['plant', 'Plant / tree'], ['food', 'Food'], ['object', 'Everyday object'], ['tag', 'Tag / keychain / sign'], ['shape', 'Plain shape'], ['generic', 'Generic figure']];
const COUNTS = [['legs', 'Legs'], ['heads', 'Heads'], ['wings', 'Wings'], ['tail', 'Tails'], ['arms', 'Arms'], ['eyes', 'Eyes'], ['ears', 'Ears'], ['horns', 'Horns']];
const PROPS = [['len', 'Length'], ['hgt', 'Height'], ['bulk', 'Thickness'], ['leg', 'Leg length'], ['head', 'Head size'], ['neck', 'Neck'], ['tail', 'Tail'], ['ear', 'Ears'], ['wing', 'Wings'], ['horn', 'Horns'], ['arm', 'Arms'], ['snout', 'Snout'], ['eye', 'Eyes'], ['trunk', 'Trunk'], ['beak', 'Beak'], ['dorsal', 'Fin'], ['wheel', 'Wheels'], ['abdomen', 'Belly / abdomen'], ['legT', 'Leg thickness']];

export async function adminPanel(el, { mountViewer }) {
  let d = await api('/admin/modelcreator');
  let rv = null, f = blank(), vw = null, report = null, selectedAttemptId = 0, analysis = null, timer = 0, liveSeq = 0;
  const reportViewers = new Map();
  function blank() { return { id: 0, phrase: '', prompt: '', fix_text: '', arch: 'auto', traits: {}, p: {}, image: '', notes: '' }; }
  const draftOf = () => ({ phrase: f.phrase || f.prompt, fix_text: f.fix_text, arch: f.arch, traits: f.traits, p: f.p, image: '', notes: '' });
  const reportCard = (r) => {
    const attempts = (r.attempt_history || []).slice().sort((a, b) => a.attempt_no - b.attempt_no);
    if (!attempts.length && r.attempt_prompt) attempts.push({ id: 0, attempt_no: r.attempt_count || 1, customer_note: r.note, attempt_prompt: r.attempt_prompt, attempt_reason: r.attempt_reason, attempt_directives: r.attempt_directives || [], attempt_how: r.attempt_how || [], attempt_arch: r.attempt_arch, attempt_parts: r.attempt_parts, attempt_error: r.attempt_error, attempt_strategy: 'Saved revision' });
    const cards = attempts.map((a) => {
      const key = r.id + '-' + (a.id || 'latest');
      const features = a.attempt_blueprint?.builtFeatures || a.attempt_blueprint?.acc || [];
      return "<div class='panel' style='margin:8px 0;padding:10px'>" +
        "<div class='head'><b>Attempt #" + esc(a.attempt_no) + ' · ' + esc(a.attempt_strategy || 'Saved revision') + "</b><span class='small muted'>" + esc(a.attempt_arch || '—') + ' · ' + (a.attempt_parts || 0) + " parts</span></div>" +
        (a.customer_note ? "<p class='small'><b>Customer correction:</b> " + esc(a.customer_note) + "</p>" : '') +
        "<p class='small muted'>" + esc(a.attempt_reason || 'No strategy note was saved.') + "</p>" +
        (a.attempt_how?.length ? "<ul class='small muted' style='margin:6px 0;padding-left:18px'>" + a.attempt_how.map((h) => '<li>' + esc(h) + '</li>').join('') + '</ul>' : '') +
        "<details class='small' style='margin:8px 0'><summary>What it tried</summary><p>" + esc(a.attempt_prompt || 'No revised prompt was saved.') + "</p><p class='muted'>" + (a.attempt_directives || []).map(esc).join(' · ') + "</p><p class='muted'>Features: " + esc(features.join(', ') || 'No extra feature metadata') + "</p></details>" +
        (a.attempt_error ? "<p class='small err'>" + esc(a.attempt_error) + "</p>" : '') +
        "<div class='viewer' data-report-viewer='" + key + "' hidden style='min-height:220px;margin:8px 0' role='img' aria-label='Improvement attempt preview'></div>" +
        "<div class='row' style='margin-top:8px'><button class='btn sm' data-attempt-view='" + a.id + "' data-report-id='" + r.id + "' data-view-key='" + key + "' " + (a.attempt_prompt ? '' : 'disabled') + ">Show 3D preview</button> <button class='btn sm primary' data-fix='" + r.id + "' data-fix-attempt='" + a.id + "'>Teach this attempt</button></div></div>";
    }).join('');
    return "<div class='panel' style='margin:8px 0'><div><span class='small muted'>Original customer request · reported " + (r.n || 1) + "×</span><b style='display:block'>" + esc(r.prompt) + "</b></div>" +
      (r.ref_image ? "<a href='" + esc(r.ref_image) + "' target='_blank' rel='noopener'><img src='" + esc(r.ref_image) + "' alt='Customer reference' style='height:48px;border-radius:6px'></a>" : '') +
      "<p class='small muted' style='margin:8px 0'>Each flag creates three distinct drafts. Preview each one and teach only the attempt you approve.</p>" +
      (cards || "<p class='small muted'>No saved improvement attempts yet.</p>") +
      "<div class='row' style='margin-top:8px'><button class='btn sm' data-dis='" + r.id + "'>Dismiss report</button></div></div>";
  };
  const paint = () => {
    const rep = d.reports;
    const selectedAttempt = report?.attempt_history?.find((a) => a.id === selectedAttemptId) || report;
    if (vw) { vw.destroy(); vw = null; } if (rv) { rv.destroy(); rv = null; }
    for (const v of reportViewers.values()) v.destroy(); reportViewers.clear();
    el.innerHTML = `<div class="panel" style="margin-top:16px" id="mcp"><div class="head"><h3>Model creator — builds every model from scratch</h3><span class="small muted">${d.lessons.length} lesson${d.lessons.length === 1 ? '' : 's'} taught · knows ${d.words} words</span></div>
      <p class="small muted">Each customer flag generates three different saved improvement drafts: a direct correction, a feature-emphasis attempt and a silhouette-balance attempt. Preview each one and inspect its exact instructions. Nothing changes the shared generator until you choose a draft, edit the lesson if needed, and save it.</p>
      <h4>Customers said “not what I wanted” (${rep.length})</h4>
      ${rep.length ? "<div class='grid two'>" + rep.map(reportCard).join('') + "</div>" : '<p class="small muted">Nothing reported yet.</p>'}
      <form id="mcf" style="margin-top:14px"><h4>${f.id ? 'Edit lesson' : report ? 'Teach it: ' + esc(report.prompt) : 'Teach it a new thing'}</h4>
        ${report ? `<div class="check ok"><div class="ic">i</div><div><b>Selected draft: ${esc(selectedAttempt?.attempt_strategy || 'Improvement attempt')}</b><span>${esc(selectedAttempt?.customer_note || report.note || 'No written explanation was supplied.')}</span><span class="small muted">Reason: ${esc(selectedAttempt?.attempt_reason || report.attempt_reason || '')}</span><span class="small muted">Only this draft will be marked as taught when you save.</span></div></div>` : ''}
        <div class="grid two"><div>
          <label for="mc_p">Customer description to test</label><input id="mc_p" maxlength="300" value="${esc(f.prompt)}" placeholder="a pikachu holding a lightning bolt">
          <label for="mc_ph">Words that trigger this lesson</label><input id="mc_ph" maxlength="80" value="${esc(f.phrase)}" placeholder="pikachu">
          <label for="mc_img">Picture or 3D model (STL) of what it SHOULD have made (optional)</label><input id="mc_img" type="file" accept="image/png,image/jpeg,.stl"><p class="small muted">It only studies your picture or model (shape, proportions, parts) and then builds its own version like it, from scratch. Customers never get your file.</p><div id="mc_ana" class="small" style="margin:6px 0">${f.image && !isModel(f.image) ? `<img src="${esc(f.image)}" alt="Reference" style="height:70px;border-radius:6px;vertical-align:middle"> ` : f.image ? '<b>3D model attached.</b> ' : ''}${analysis?.dims ? `Reference is ${analysis.dims.join(' × ')} mm. ` : ''}${analysis ? analysis.why.map(esc).join(' · ') : ''}${analysis?.suggest ? ' <button type="button" class="btn sm" id="mc_use">Use the suggestion</button>' : ''}</div>
          <label for="mc_a">Body plan</label><select id="mc_a">${ARCHS.map(([k, n]) => `<option value="${k}" ${f.arch === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
          <label for="mc_f">Extra words to add to every matching description</label><input id="mc_f" maxlength="300" value="${esc(f.fix_text)}" placeholder="yellow, long pointed ears, lightning bolt tail">
          <label>Parts (blank = leave to the model creator)</label><div class="form2" style="grid-template-columns:repeat(4,1fr)">${COUNTS.map(([k, n]) => `<div><span class="small">${n}</span><input type="number" min="0" max="12" data-t="${k}" value="${f.traits[k] ?? ''}"></div>`).join('')}</div>
          <label>Proportions (1 = normal, blank = leave)</label><div class="form2" style="grid-template-columns:repeat(4,1fr)">${PROPS.map(([k, n]) => `<div><span class="small">${n}</span><input type="number" step="0.1" min="0.2" max="4" data-p="${k}" value="${f.p[k] ?? ''}"></div>`).join('')}</div>
        </div><div>${isModel(f.image) ? '<p class="small muted" style="margin:0">Your reference model</p><div class="viewer" id="mc_r" style="min-height:220px" role="img" aria-label="Your reference model"></div>' : ''}<p class="small muted" style="margin:6px 0 0">What the model creator builds now</p><div class="viewer" id="mc_v" style="min-height:300px" role="img" aria-label="Live preview"></div><p class="small muted" id="mc_how"></p></div></div>
        <p class="err" id="mc_err" role="alert"></p><div class="row"><button class="btn primary">${f.id ? 'Save changes' : 'Save lesson'}</button>${f.id || report ? '<button type="button" class="btn" id="mc_cancel">Cancel</button>' : ''}</div></form>
      <h4 style="margin-top:18px">Lessons (${d.lessons.length})</h4>
      ${d.lessons.length ? `<div class="tablewrap"><table class="data"><tbody>${d.lessons.map((l) => `<tr style="${l.active ? '' : 'opacity:.5'}"><td><b>${esc(l.phrase)}</b><br><span class="small muted">${esc(l.arch)} · ${esc(l.fix_text)}</span></td><td>${l.image && !isModel(l.image) ? `<img src="${esc(l.image)}" alt="" style="height:40px;border-radius:6px">` : l.image ? '<span class="small muted">3D model</span>' : ''}</td><td class="small muted">used ${l.uses || 0}×</td><td class="right nowrap"><button class="btn sm" data-edit="${l.id}">Edit</button> <button class="btn sm" data-tog="${l.id}">${l.active ? 'Turn off' : 'Turn on'}</button> <button class="btn sm" data-del="${l.id}">Delete</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">No lessons yet.</p>'}</div>`;
    wire();
    live(true);
    if (isModel(f.image) && $('#mc_r')) {
      const refHost = $('#mc_r'), refUrl = f.image;
      mountViewer(refHost, [], { meshSpec: () => ({ url: '/api/admin/modelcreator/refpreview', ref: refUrl }) }).then((v) => {
        if (f.image === refUrl && $('#mc_r') === refHost && refHost.isConnected) rv = v;
        else v.destroy();
      }).catch(() => {});
    }
  };
  const read = () => {
    f.prompt = $('#mc_p').value; f.phrase = $('#mc_ph').value; f.arch = $('#mc_a').value; f.fix_text = $('#mc_f').value;
    for (const i of $$('[data-t]', el)) { if (i.value === '') delete f.traits[i.dataset.t]; else f.traits[i.dataset.t] = +i.value; }
    for (const i of $$('[data-p]', el)) { if (i.value === '') delete f.p[i.dataset.p]; else f.p[i.dataset.p] = +i.value; }
  };
  const spec = () => ({ url: '/api/admin/modelcreator/preview', prompt: f.prompt || f.phrase || 'a figure', draft: draftOf() });
  function live(first) {
    clearTimeout(timer);
    const seq = ++liveSeq;
    timer = setTimeout(async () => {
      const host = $('#mc_v'); if (!host || seq !== liveSeq) return;
      if (!f.prompt && !f.phrase) {
        if (vw) { vw.destroy(); vw = null; }
        host.innerHTML = '<p class="muted pad">Type a description to see it built.</p>';
        const h = $('#mc_how'); if (h) h.textContent = '';
        return;
      }
      try {
        if (!vw) {
          host.innerHTML = '';
          const instance = await mountViewer(host, [], { meshSpec: spec });
          if (seq !== liveSeq || !host.isConnected) { instance.destroy(); return; }
          vw = instance;
        } else vw.update(null);
        const t = await api('/admin/modelcreator/test', { body: { prompt: spec().prompt, draft: draftOf() } });
        if (seq !== liveSeq) return;
        const h = $('#mc_how'); if (h) h.innerHTML = t.how.map(esc).join('<br>') + (t.unknown?.length ? `<br><b>Words it does not know yet:</b> ${t.unknown.map(esc).join(', ')}` : '');
      } catch (e) {
        if (seq !== liveSeq) return;
        const h = $('#mc_how'); if (h) h.textContent = e.message;
      }
    }, first ? 50 : 500);
  }
  function wire() {
    $('#mcf').addEventListener('input', () => { read(); live(); });
    $('#mc_use')?.addEventListener('click', () => { const s = analysis.suggest; f.arch = s.arch || f.arch; Object.assign(f.traits, s.traits || {}); Object.assign(f.p, s.p || {}); paint(); });
    $('#mc_cancel')?.addEventListener('click', () => { f = blank(); report = null; selectedAttemptId = 0; analysis = null; paint(); });
    $('#mc_img').addEventListener('change', async (e) => {
      const file = e.target.files[0]; if (!file) return; read();
      try { const isStl = /\.stl$/i.test(file.name); f.image = (await api('/admin/modelcreator/upload', { body: isStl ? { data: await fileToB64(file), kind: 'model' } : { data: await shrinkImage(file, 900) } })).url; analysis = await api('/admin/modelcreator/analyze', { body: { url: f.image } }); paint(); }
      catch (er) { toast(er.message, 'bad'); }
    });
    $('#mcf').onsubmit = async (e) => {
      e.preventDefault(); read(); $('#mc_err').textContent = '';
      try {
        const b = { ...draftOf(), phrase: f.phrase, image: f.image, report_id: report?.id, report_attempt_id: selectedAttemptId || 0 };
        d = f.id ? await api('/admin/modelcreator/lessons/' + f.id, { method: 'PUT', body: { ...b, active: 1 } }) : await api('/admin/modelcreator/lessons', { body: b });
        toast('Lesson saved — it will be used for new models'); f = blank(); report = null; selectedAttemptId = 0; analysis = null; paint();
      } catch (er) { $('#mc_err').textContent = er.message; }
    };
    el.onclick = async (e) => {
      const b = e.target.closest('button[data-attempt-view],button[data-fix],button[data-dis],button[data-edit],button[data-tog],button[data-del]'); if (!b) return; const D = b.dataset;
      try {
        if (D.attemptView !== undefined) {
          const attemptId = +D.attemptView, reportId = +D.reportId, mapKey = attemptId || reportId;
          const host = el.querySelector(`[data-report-viewer="${D.viewKey}"]`);
          const existing = reportViewers.get(mapKey);
          if (existing) { existing.destroy(); reportViewers.delete(mapKey); if (host) host.hidden = true; b.textContent = 'Show 3D preview'; }
          else if (host) {
            host.hidden = false; b.disabled = true; b.textContent = 'Loading preview…';
            const previewUrl = attemptId
              ? '/admin/modelcreator/reports/' + reportId + '/attempts/' + attemptId + '/preview'
              : '/admin/modelcreator/reports/' + reportId + '/preview';
            const v = await mountViewer(host, [], { meshSpec: () => ({ url: previewUrl }) });
            if (host.isConnected) reportViewers.set(mapKey, v); else v.destroy();
            b.disabled = false; b.textContent = 'Hide 3D preview';
          }
        }
        if (D.fix) { report = d.reports.find((r) => r.id === +D.fix); selectedAttemptId = +D.fixAttempt || 0; const a = report?.attempt_history?.find((x) => x.id === selectedAttemptId) || report; f = { ...blank(), prompt: report.prompt, phrase: '', fix_text: (a?.attempt_directives || report.attempt_directives || []).join(', '), arch: a?.attempt_arch || report.attempt_arch || 'auto', traits: { ...(a?.attempt_blueprint?.traits || report.attempt_blueprint?.traits || {}) }, p: { ...(a?.attempt_blueprint?.p || report.attempt_blueprint?.p || {}) }, image: report.ref_image || '' }; analysis = null; if (f.image) { try { analysis = await api('/admin/modelcreator/analyze', { body: { url: f.image } }); } catch { /* picture could not be read */ } } paint(); $('#mcf').scrollIntoView({ behavior: 'smooth' }); }
        if (D.dis) { d = await api('/admin/modelcreator/reports/' + D.dis, { method: 'DELETE' }); paint(); }
        if (D.edit) { const l = d.lessons.find((x) => x.id === +D.edit); f = { id: l.id, phrase: l.phrase, prompt: l.phrase, fix_text: l.fix_text, arch: l.arch, traits: { ...l.traits }, p: { ...l.p }, image: l.image, notes: l.notes }; report = null; selectedAttemptId = 0; analysis = null; paint(); $('#mcf').scrollIntoView({ behavior: 'smooth' }); }
        if (D.tog) { const l = d.lessons.find((x) => x.id === +D.tog); d = await api('/admin/modelcreator/lessons/' + l.id, { method: 'PUT', body: { ...l, active: l.active ? 0 : 1 } }); paint(); }
        if (D.del && confirm('Delete this lesson?')) { d = await api('/admin/modelcreator/lessons/' + D.del, { method: 'DELETE' }); paint(); }
      } catch (er) { toast(er.message, 'bad'); }
    };
  }
  paint();
}
