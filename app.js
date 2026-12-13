// Imorgon Leads: everything stays on the phone (IndexedDB) until Andy shares the day's file to Drive.
'use strict';
const VERSION = 'v6';
const $ = id => document.getElementById(id);

// ---------- storage ----------
const dbp = new Promise((ok, bad) => {
  const r = indexedDB.open('imorgon-leads', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('leads', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => bad(r.error);
});
async function tx(mode, fn) {
  const db = await dbp;
  return new Promise((ok, bad) => {
    const t = db.transaction('leads', mode), s = t.objectStore('leads');
    const res = fn(s);
    t.oncomplete = () => ok(res && res.result !== undefined ? res.result : res);
    t.onerror = () => bad(t.error);
  });
}
const allLeads = () => tx('readonly', s => s.getAll());
const putLead = l => tx('readwrite', s => s.put(l));
const delLead = id => tx('readwrite', s => s.delete(id));

// ---------- state ----------
let cur = blank();
let editing = false;
function blank() {
  return { id: null, show: localStorage.show || '', created: null, photo: null, clips: [], note: '',
           name: '', org: '', email: '', consent: false, consentAt: null, consentText: '', consentHow: '',
           interest: '', wants: [], sentAt: null };
}

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2200);
}

// ---------- tabs ----------
document.querySelectorAll('nav button').forEach(b => b.onclick = () => go(b.dataset.view));
function go(v) {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === v));
  $('saveBar').style.display = v === 'capture' ? 'flex' : 'none';
  if (v === 'list') renderList();
  if (v === 'send') renderSend();
}

// ---------- show name ----------
function renderShow() { $('show').textContent = localStorage.show || 'Set show'; }
$('show').onclick = () => {
  const s = prompt('Show name (e.g. SAR 2027)', localStorage.show || '');
  if (s !== null) { localStorage.show = s.trim(); renderShow(); }
};

// ---------- photo ----------
$('photo').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try { cur.photo = await shrink(f); } catch { cur.photo = f; }
  showPhoto();
  e.target.value = '';
};
async function shrink(file, max = 1600) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82));
}
function showPhoto() {
  const box = $('photoBox');
  box.querySelectorAll('img.thumb, .redo').forEach(n => n.remove());
  if (!cur.photo) return;
  const img = document.createElement('img'); img.className = 'thumb'; img.src = URL.createObjectURL(cur.photo);
  const r = document.createElement('span'); r.className = 'redo'; r.textContent = 'Retake';
  box.insertBefore(img, box.querySelector('input')); box.insertBefore(r, box.querySelector('input'));
}

// ---------- voice ----------
let rec = null, stream = null, chunks = [], started = 0, timer = null, sr = null, srOn = false, srBroken = false;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
$('liveTx').checked = localStorage.liveTx !== 'off';
$('liveTx').onchange = e => { localStorage.liveTx = e.target.checked ? 'on' : 'off'; };

$('mic').onclick = () => rec ? stopRec() : startRec();

async function startRec() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) { toast('Microphone blocked: allow it in Chrome settings'); return; }
  const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
  rec = new MediaRecorder(stream, type ? { mimeType: type } : {});
  chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
    if (blob.size) { cur.clips.push(blob); renderClips(); }
    stream.getTracks().forEach(t => t.stop());
    rec = null; stream = null;
  };
  rec.start(1000);
  started = Date.now();
  $('mic').classList.add('rec');
  timer = setInterval(() => { const s = Math.round((Date.now() - started) / 1000);
    $('micLabel').textContent = `Recording ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · tap to stop`; }, 250);
  if (SR && !srBroken && $('liveTx').checked) startSR();
}
function stopRec() {
  clearInterval(timer); $('mic').classList.remove('rec'); $('micLabel').textContent = 'Tap to talk';
  srOn = false; if (sr) try { sr.stop(); } catch {}
  if (rec && rec.state !== 'inactive') rec.stop();
}

// Live transcript is a convenience; the recording is the record. Failures are ignored.
function startSR() {
  srOn = true;
  sr = new SR(); sr.lang = 'en-US'; sr.continuous = true; sr.interimResults = false;
  sr.onresult = e => {
    for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) {
      const t = e.results[i][0].transcript.trim(); if (!t) continue;
      const n = $('note'); n.value = (n.value ? n.value.replace(/\s*$/, ' ') : '') + t;
    }
  };
  // Brave and some phones have no speech service ('network' / 'service-not-allowed'): give up for this session
  // instead of restarting in a loop. Silence ('no-speech') is normal and just restarts.
  sr.onerror = e => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    srOn = false; srBroken = true;
    toast('No live transcript in this browser. The recording still works.');
  };
  sr.onend = () => { if (srOn && rec) try { sr.start(); } catch {} };
  try { sr.start(); } catch { srOn = false; }
}

function renderClips() {
  const box = $('clips'); box.innerHTML = '';
  cur.clips.forEach((b, i) => {
    const d = document.createElement('div'); d.className = 'clip';
    const a = document.createElement('audio'); a.controls = true; a.src = URL.createObjectURL(b);
    const x = document.createElement('button'); x.className = 'x'; x.type = 'button'; x.textContent = '×'; x.title = 'Delete clip';
    x.onclick = () => { if (confirm('Delete this voice note?')) { cur.clips.splice(i, 1); renderClips(); } };
    d.append(a, x); box.append(d);
  });
}

// ---------- chips ----------
function chipGroup(id, multi) {
  $(id).querySelectorAll('.chip').forEach(c => c.onclick = () => {
    if (multi) c.classList.toggle('on');
    else { const was = c.classList.contains('on'); $(id).querySelectorAll('.chip').forEach(x => x.classList.remove('on')); if (!was) c.classList.add('on'); }
  });
}
chipGroup('interest', false); chipGroup('wants', true);
const picked = id => [...$(id).querySelectorAll('.chip.on')].map(c => c.dataset.v);
const setPicked = (id, vals) => $(id).querySelectorAll('.chip').forEach(c => c.classList.toggle('on', vals.includes(c.dataset.v)));

// ---------- form ----------
function fill(l) {
  cur = l;
  $('note').value = l.note; $('name').value = l.name; $('org').value = l.org; $('email').value = l.email;
  $('consent').checked = !!l.consent;
  setPicked('interest', l.interest ? [l.interest] : []); setPicked('wants', l.wants);
  showPhoto(); renderClips();
  $('save').textContent = editing ? 'Save changes' : 'Save lead';
}
$('clearForm').onclick = () => {
  if (rec) stopRec();
  if (hasContent() && !confirm(editing ? 'Stop editing without saving?' : 'Clear this lead without saving?')) return;
  editing = false; fill(blank());
};
function hasContent() {
  return cur.photo || cur.clips.length || $('note').value.trim() || $('name').value.trim() || $('email').value.trim();
}

$('save').onclick = async () => {
  if (rec) { stopRec(); await new Promise(r => setTimeout(r, 400)); }
  if (!hasContent()) { toast('Take a photo or a voice note first'); return; }
  const email = $('email').value.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('That email looks incomplete'); $('email').focus(); return; }
  if (!localStorage.show) { const s = prompt('Which show is this?', ''); if (s) { localStorage.show = s.trim(); renderShow(); } }
  const now = new Date().toISOString();
  const consent = $('consent').checked;
  Object.assign(cur, {
    id: cur.id || 'L' + Date.now(), created: cur.created || now, show: cur.show || localStorage.show || '',
    note: $('note').value.trim(), name: $('name').value.trim(), org: $('org').value.trim(), email,
    interest: picked('interest')[0] || '', wants: picked('wants'),
    consentAt: consent ? (cur.consent ? cur.consentAt : now) : null,
    consentText: consent ? $('consentText').textContent : '', consent,
    consentHow: consent ? (email ? 'said yes; typed own email' : 'said yes; no email typed') : '',
  });
  if (editing) cur.sentAt = null;            // changed leads go out again
  await putLead(cur);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  const n = (await allLeads()).filter(l => !l.sentAt).length;
  toast(`${editing ? 'Updated' : 'Saved'} · ${n} unsent`);
  editing = false; fill(blank()); renderCount(); window.scrollTo(0, 0);
};

// ---------- list ----------
async function renderCount() {
  const ls = await allLeads(); const n = ls.filter(l => !l.sentAt).length;
  $('count').textContent = ls.length ? `(${ls.length})` : '';
  return { ls, n };
}
function label(l) { return l.name || l.org || l.email || (l.note && l.note.slice(0, 40)) || 'Badge photo only'; }
function when(iso) { return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }

async function renderList() {
  const ls = (await allLeads()).sort((a, b) => b.created.localeCompare(a.created));
  const box = $('leads'); box.innerHTML = '';
  if (!ls.length) { box.innerHTML = '<p class="empty">No leads yet.</p>'; return; }
  for (const l of ls) {
    const d = document.createElement('div'); d.className = 'lead';
    const pic = l.photo ? Object.assign(document.createElement('img'), { src: URL.createObjectURL(l.photo) })
                        : Object.assign(document.createElement('div'), { className: 'noimg' });
    const t = document.createElement('div'); t.className = 't';
    const b = document.createElement('b'); b.textContent = label(l);
    const s = document.createElement('span');
    s.textContent = `${l.show || 'No show'} · ${when(l.created)} · ${l.clips.length} voice`;
    if (l.interest) s.insertAdjacentHTML('beforeend', ` <span class="tag ${l.interest}">${l.interest}</span>`);
    if (l.consent) s.insertAdjacentHTML('beforeend', ' <span class="tag cold">email OK</span>');
    if (l.sentAt) s.insertAdjacentHTML('beforeend', ' <span class="tag sent">sent</span>');
    t.append(b, s);
    const x = document.createElement('button'); x.className = 'x'; x.type = 'button'; x.textContent = '×'; x.title = 'Delete lead';
    x.onclick = async ev => { ev.stopPropagation();
      if (confirm(`Delete "${label(l)}" from this phone?${l.sentAt ? '' : ' It has NOT been sent to Drive yet.'}`)) { await delLead(l.id); renderList(); renderCount(); } };
    d.onclick = () => { editing = true; fill(l); go('capture'); };
    d.append(pic, t, x); box.append(d);
  }
}

// ---------- send ----------
async function renderSend() {
  const { ls, n } = await renderCount();
  $('sendSummary').textContent = n ? `${n} lead${n > 1 ? 's' : ''} not yet sent.` : (ls.length ? 'Everything has been sent.' : 'No leads yet.');
  $('sendBtn').disabled = !n;
  $('ver').textContent = `Imorgon Leads ${VERSION} · ${ls.length} on this phone`;
  renderUpload();
}
$('sendBtn').onclick = async () => send((await allLeads()).filter(l => !l.sentAt));
$('resendBtn').onclick = async () => send(await allLeads());
$('clearBtn').onclick = async () => {
  const sent = (await allLeads()).filter(l => l.sentAt);
  if (!sent.length) { toast('Nothing sent yet'); return; }
  if (!confirm(`Delete ${sent.length} sent lead(s) from this phone? Only do this once the file is in Drive.`)) return;
  for (const l of sent) await delLead(l.id);
  renderSend(); toast('Deleted');
};

const b64 = blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });

// The upload link is "<Apps Script web app URL>#<key>", kept only on this phone (never in the code).
const uploadCfg = () => { const v = localStorage.upload || ''; const i = v.indexOf('#'); return i > 0 ? { url: v.slice(0, i), key: v.slice(i + 1) } : null; };
const PART_LIMIT = 25 * 1024 * 1024;   // keep each file well under the Apps Script request limit

// mode: 'upload' (one tap, straight into the Leads folder) or 'share' (Android share menu)
async function send(leads, mode) {
  if (!leads.length) { toast('Nothing to send'); return; }
  mode = mode || (uploadCfg() ? 'upload' : 'share');
  leads.sort((a, b) => a.created.localeCompare(b.created));
  const btn = $('sendBtn'); btn.disabled = true; btn.textContent = 'Sending…';
  try {
    // Pack leads into parts under PART_LIMIT.
    const parts = [[]]; let size = 0;
    for (const l of leads) {
      const o = { id: l.id, show: l.show, created: l.created, name: l.name, org: l.org, email: l.email,
        consent: l.consent, consentAt: l.consentAt, consentText: l.consentText, consentHow: l.consentHow || '', interest: l.interest, wants: l.wants, note: l.note,
        photo: l.photo ? await b64(l.photo) : null, clips: await Promise.all(l.clips.map(b64)) };
      const n = JSON.stringify(o).length;
      if (size + n > PART_LIMIT && parts[parts.length - 1].length) { parts.push([]); size = 0; }
      parts[parts.length - 1].push({ lead: l, out: o }); size += n;
    }
    const t = new Date(), p = n => String(n).padStart(2, '0');
    const stamp = `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}${p(t.getMinutes())}`;
    let done = 0;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const shows = [...new Set(part.map(x => x.lead.show).filter(Boolean))].join(' + ') || 'Show';
      const fname = `${stamp} ${shows} leads${parts.length > 1 ? ` part ${i + 1} of ${parts.length}` : ''}.html`.replace(/[\\/:*?"<>|]/g, '-');
      const html = exportHtml(part.map(x => x.out), shows);
      if (mode === 'upload') {
        if (!(await uploadOne(fname, html))) break;
      } else {
        const ok = await shareOne(fname, html);
        if (!ok) break;
      }
      const now = new Date().toISOString();
      for (const x of part) { x.lead.sentAt = now; await putLead(x.lead); }
      done += part.length;
    }
    if (done) toast(`${done} lead${done > 1 ? 's' : ''} ${mode === 'upload' ? 'saved to Drive › Leads' : 'sent'}`);
  } finally {
    btn.textContent = 'Send to Drive'; renderSend();
  }
}

async function uploadOne(name, html) {
  const cfg = uploadCfg();
  try {
    // A plain-text body keeps this a "simple" request, so the browser sends it without a CORS preflight.
    const r = await fetch(cfg.url, { method: 'POST', body: JSON.stringify({ key: cfg.key, name, html }) });
    const j = await r.json();
    if (j.ok) return true;
    toast(j.error === 'key' ? 'Upload link is wrong: set it up again' : `Drive said no (${j.error})`);
  } catch (e) {
    toast(navigator.onLine ? 'Upload failed: try again, or use Share instead' : 'No signal: leads are safe, send later');
  }
  return false;
}

async function shareOne(fname, html) {
  const file = new File([html], fname, { type: 'text/html' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: fname }); return true; }
    catch (e) { if (e.name === 'AbortError') { toast('Not sent'); return false; } }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = fname; a.click();   // desktop
  return true;
}

// ---------- upload link setup ----------
function renderUpload() {
  const on = !!uploadCfg();
  $('uploadState').textContent = on ? 'Connected: Send puts the file straight into Drive › Trade Shows › Leads.'
                                    : 'Not set up: Send uses the share menu.';
  $('shareBtn').style.display = on ? 'block' : 'none';
}
function setUpload(v) {
  v = (v || '').trim();
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec#[\w-]{20,}$/.test(v)) { toast('That is not an upload code'); return false; }
  localStorage.upload = v; renderUpload(); toast('Drive upload connected'); return true;
}
$('uploadSave').onclick = () => { if (setUpload($('uploadInput').value)) $('uploadInput').value = ''; };
$('uploadScan').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (!('BarcodeDetector' in window)) { toast('This browser cannot read codes: paste it instead'); return; }
  try {
    const codes = await new BarcodeDetector({ formats: ['qr_code'] }).detect(await createImageBitmap(f));
    if (!codes.length) { toast('No code found: try again, closer'); return; }
    setUpload(codes[0].rawValue);
  } catch { toast('Could not read the code'); }
};
$('uploadForget').onclick = () => { if (confirm('Disconnect Drive upload on this phone?')) { delete localStorage.upload; renderUpload(); } };
$('shareBtn').onclick = async () => send((await allLeads()).filter(l => !l.sentAt), 'share');

// One self-contained file: opens in any browser as a lead sheet, and the data block is machine-readable.
function exportHtml(leads, shows) {
  const data = JSON.stringify({ app: 'Imorgon Leads', version: VERSION, exported: new Date().toISOString(), leads })
    .replace(/</g, '\\u003c');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${shows.replace(/[<&]/g, '')} leads</title>
<style>body{font:15px/1.45 system-ui,sans-serif;color:#1d2430;max-width:860px;margin:24px auto;padding:0 14px}
h1{font-size:20px;color:#6e64b8}.l{display:flex;gap:14px;border-top:1px solid #e3e7ee;padding:14px 0}
.l img{width:220px;max-height:300px;object-fit:contain;border-radius:8px;background:#f4f8fb;flex:none}
.m{color:#6b7280;font-size:13px}audio{display:block;margin:6px 0;width:100%}</style></head><body>
<h1>${shows.replace(/[<&]/g, '')}: ${leads.length} lead${leads.length > 1 ? 's' : ''}</h1><div id="o"></div>
<script type="application/json" id="leads-data">${data}</script>
<script>const d=JSON.parse(document.getElementById('leads-data').textContent),o=document.getElementById('o'),
e=s=>String(s||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
d.leads.forEach((l,i)=>{const x=document.createElement('div');x.className='l';x.innerHTML=
(l.photo?'<img src="'+l.photo+'">':'')+'<div><b>'+(i+1)+'. '+e(l.name||'(name from badge)')+'</b> '+e(l.org)+
'<div class="m">'+e(l.show)+' · '+new Date(l.created).toLocaleString()+(l.interest?' · '+e(l.interest):'')+
(l.wants.length?' · wants '+e(l.wants.join(', ')):'')+'</div>'+
(l.email?'<div>'+e(l.email)+'</div>':'')+'<div class="m">'+(l.consent?'Agreed to email ('+e(l.consentHow)+') '+e(new Date(l.consentAt).toLocaleString()):'No email consent')+'</div>'+
'<p>'+e(l.note)+'</p>'+l.clips.map(c=>'<audio controls src="'+c+'"></audio>').join('')+'</div>';o.append(x)});<\/script>
</body></html>`;
}

// ---------- start ----------
renderShow(); renderCount(); go('capture');
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
