import { importFile, isImage, isVideo, markQuality, aiThumb, photoBitmap, readyBitmap, dropBitmaps, localScore } from './media.js';
import { plan, selectItems, drawFrame, activeSegs, dayKey, fmtDay, rangeText } from './render.js';
import { MOODS, genMusic, buildAudio, decodeUserTrack, estimateBpm } from './music.js';
import { makeVideo, codecSupport, fmtSec } from './export.js';
import { startDemo, styleStills } from './demo.js';
import { PROVIDERS, hostOf, buildPrompt, direct, testProvider } from './ai.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cv = $('cv'), cx = cv.getContext('2d');

/* ---------- stato e preferenze (mai i file, mai le chiavi senza consenso) ---------- */
const LS = 'rullino.settings', LSK = 'rullino.keys';
const S = {
  items: [], captions: {}, userTrack: null, userBpm: 0, result: null,
  provider: 'off', cfg: {}, rememberKeys: false, sessionOk: {}, log: [],
  playing: false, t: 0
};
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(LS) || '{}');
    for (const [k, v] of Object.entries(p.fields || {})) { const el = $(k); if (el) el.type === 'checkbox' ? (el.checked = v) : (el.value = v); }
    for (const [n, v] of Object.entries(p.radios || {})) { const el = document.querySelector(`input[name="${n}"][value="${v}"]`); if (el) el.checked = true; }
    S.provider = PROVIDERS[p.provider] ? p.provider : 'off';
    S.cfg = p.cfg || {};
    const keys = JSON.parse(localStorage.getItem(LSK) || 'null');
    if (keys) { S.rememberKeys = true; for (const [id, k] of Object.entries(keys)) (S.cfg[id] ||= {}).key = k; }
  } catch {}
}
function savePrefs() {
  try {
    const fields = {}, radios = {}, cfg = {};
    for (const id of ['dur', 'clip', 'target', 'skipBad', 'dayCards', 'beat', 'vidAudio', 'duck', 'res', 'codec']) { const el = $(id); fields[id] = el.type === 'checkbox' ? el.checked : el.value; }
    for (const n of ['style', 'music', 'fmt', 'mood']) radios[n] = val(n);
    for (const [id, c] of Object.entries(S.cfg)) { cfg[id] = { ...c }; delete cfg[id].key; }
    localStorage.setItem(LS, JSON.stringify({ fields, radios, provider: S.provider, cfg }));
    if (S.rememberKeys) { const keys = {}; for (const [id, c] of Object.entries(S.cfg)) if (c.key) keys[id] = c.key; localStorage.setItem(LSK, JSON.stringify(keys)); }
    else localStorage.removeItem(LSK);
  } catch {}
}
const val = name => document.querySelector(`input[name="${name}"]:checked`)?.value;

function opts() {
  const music = val('music');
  return {
    style: val('style'), dur: +$('dur').value, clip: +$('clip').value, target: +$('target').value,
    skipBad: $('skipBad').checked, dayCards: $('dayCards').checked, beat: $('beat').checked,
    music, mood: val('mood'), userTrack: S.userTrack, vidAudio: $('vidAudio').checked, duck: +$('duck').value,
    bpm: music === 'gen' ? MOODS[val('mood')].bpm : music === 'file' ? S.userBpm : 0,
    title: $('title').value.trim() || $('title').placeholder, subtitle: $('subtitle').value.trim() || rangeText(included()),
    captions: S.captions, codec: $('codec').value
  };
}
const included = () => S.items.filter(i => i.include);
let P = null;
function replan() {
  const o = opts();
  const sel = selectItems(S.items, o);
  P = sel.length ? plan(sel, o) : null;
  S.used = new Set(sel);
  return P;
}

/* ---------- toast ---------- */
let toastT;
function toast(msg, ms = 3200) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }

/* ---------- import ---------- */
async function addFiles(list) {
  const files = [...list].filter(f => isImage(f) || isVideo(f));
  if (!files.length) { toast('Nessuna foto o video tra i file scelti'); return; }
  stopPreview();
  const ctl = busy('Leggo i tuoi file…');
  const failed = [];
  for (let i = 0; i < files.length; i++) {
    if (ctl.signal.aborted) break;
    ctl.set(i / files.length, `${i + 1} di ${files.length} · ${files[i].name}`);
    try { S.items.push(await importFile(files[i])); }
    catch { failed.push(files[i].name); }
  }
  ctl.done();
  S.items.sort((a, b) => a.date - b.date || a.name.localeCompare(b.name));
  markQuality(S.items);
  if (failed.length) {
    toast(`${failed.length} ${failed.length === 1 ? 'file non leggibile' : 'file non leggibili'}: ${failed.slice(0, 2).join(', ')}${failed.length > 2 ? '…' : ''}`, 6000);
  }
  showEditor();
}
function showEditor() {
  const has = S.items.length > 0;
  $('home').hidden = has; $('editor').hidden = !has;
  document.body.classList.toggle('editing', has);
  if (!has) { demoStop = startDemo($('demo')); return; }
  demoStop?.(); demoStop = null;
  if (!stillsDone) { styleStills(document.querySelectorAll('.sty canvas')); stillsDone = true; }
  scrollTo(0, 0);
  $('subtitle').placeholder = rangeText(included()) || 'date automatiche';
  renderFilm(); renderDays(); sizeCanvas(); refreshPreview();
}

/* ---------- pellicola ---------- */
function renderFilm() {
  const days = new Map();
  for (const it of S.items) { const k = dayKey(it.date); if (!days.has(k)) days.set(k, []); days.get(k).push(it); }
  replan();
  let n = 0;
  $('film').innerHTML = [...days].map(([k, arr]) => `<div class="day"><div class="day-label">${esc(arr[0].date.toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }))} <b>${arr.length}</b></div><div class="frames">${arr.map(it => {
    const out = !S.used.has(it), why = it.flags.length ? it.flags[0] : '';
    const lab = `${it.kind === 'video' ? 'Video' : 'Foto'} delle ${it.date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
    return `<div class="fr ${it.kind === 'video' ? 'vid' : ''} ${it.include ? '' : 'off'} ${it.include && out ? 'left-out' : ''}" data-id="${it.id}" style="--i:${n++}">
      <button class="fr-pick" title="${esc(it.name)} · data da ${esc(it.dateSource)}" aria-label="${lab}: mostra nell'anteprima"></button>
      <span class="tag ${why && out ? 'warn' : ''}">${it.kind === 'video' ? Math.round(it.dur) + ' s' : it.date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}${why && out ? ' · ' + why : ''}</span>${it.ai?.score ? `<span class="ai" aria-hidden="true">${'★'.repeat(it.ai.score)}</span>` : ''}
      <button class="fr-tog" aria-pressed="${it.include}" aria-label="${lab}: ${it.include ? 'nel film, tocca per togliere' : 'fuori dal film, tocca per rimettere'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button></div>`;
  }).join('')}</div></div>`).join('');
  for (const d of $('film').querySelectorAll('.fr')) {
    const it = S.items.find(x => x.id === d.dataset.id);
    const img = new Image(); img.alt = ''; img.decoding = 'async'; img.src = thumbUrl(it); d.firstElementChild.append(img);
  }
  const used = S.used.size, total = S.items.length;
  $('count').innerHTML = P ? `<b>${used}</b> di ${total} nel film` : `${total} file · nessuno nel film`;
  $('sumLen').textContent = P ? clock(P.total) : '0:00';
  $('sumInfo').textContent = P ? `${used} scatti · ${new Set([...S.used].map(i => dayKey(i.date))).size} giorni` : 'nessuno scatto';
  renderMarks();
}
function renderMarks() {
  if (!P) { $('marks').innerHTML = ''; return; }
  const seen = new Set(), out = [];
  for (const seg of P.segs) if (seg.dayCard && !seen.has(seg.dayCard)) { seen.add(seg.dayCard); out.push(`<i style="left:${(seg.start / P.total * 100).toFixed(2)}%"></i>`); }
  $('marks').innerHTML = out.join('');
}
const urls = new WeakMap();
function thumbUrl(it) { if (!urls.has(it)) urls.set(it, it.thumb.toDataURL('image/jpeg', .75)); return urls.get(it); }
$('film').addEventListener('click', e => {
  const d = e.target.closest('.fr'); if (!d) return;
  const it = S.items.find(x => x.id === d.dataset.id);
  if (e.target.closest('.fr-tog')) {
    it.include = !it.include;
    if (it.include) it.flags = it.flags.filter(f => f !== 'mossa' && f !== 'doppione'); // la tua scelta batte l'analisi
    const x = $('film').scrollLeft;
    renderFilm(); refreshPreview(); $('film').scrollLeft = x;
    $('film').querySelector(`[data-id="${it.id}"] .fr-tog`)?.focus();
    toast(it.include ? 'Rimesso nel film' : 'Tolto dal film', 1400);
    return;
  }
  if (!P) return;
  const seg = P.segs.find(sg => sg.it === it && sg.kind !== 'title');
  if (!seg) { toast(it.include ? 'Questo scatto resta fuori per stare nella durata scelta' : 'Questo scatto è fuori dal film: tocca il cerchio per rimetterlo', 3000); return; }
  stopPreview(); drawAt(seg.start + Math.min(seg.dur * .4, 1.2));
});

function renderDays() {
  const days = [...new Set(S.items.map(i => dayKey(i.date)))];
  $('days').innerHTML = days.length > 1 || S.items.length ? `<h3>Didascalie dei giorni <small class="note">facoltative</small></h3>` + days.map(k => {
    const d = S.items.find(i => dayKey(i.date) === k).date;
    return `<label class="daycap"><span>${esc(d.toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }))}</span><input type="text" data-day="${k}" maxlength="60" placeholder="facoltativa" value="${esc(S.captions[k] || '')}"></label>`;
  }).join('') : '';
}
$('days').addEventListener('input', e => { if (e.target.dataset.day) { S.captions[e.target.dataset.day] = e.target.value; refreshPreview(); } });

/* ---------- anteprima ---------- */
function dims() {
  const r = +$('res').value, f = val('fmt'), long = r === 1080 ? 1920 : 1280;
  return f === '9:16' ? [r, long] : f === '1:1' ? [r, r] : [long, r];
}
function sizeCanvas() {
  const [w, h] = dims();
  // l'anteprima usa metà risoluzione: più fluida, stesso risultato
  const k = .5;
  if (cv.width !== Math.round(w * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); }
  $('stage').style.aspectRatio = `${w}/${h}`;
  $('stage').style.setProperty('--ar', w / h);
}
const vids = new Map();   // it.id -> <video>
function bmpFor(it) {
  const b = readyBitmap(it, 1280);
  if (b || it.broken) return b || it.thumb;
  photoBitmap(it, 1280);
  return it.thumb;
}
function videoEl(it) {
  let v = vids.get(it.id);
  if (!v) {
    v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.src = URL.createObjectURL(it.file); vids.set(it.id, v);
    v.addEventListener('seeked', () => { if (!S.playing) drawAt(S.t, true); });
    if (vids.size > 4) { const [k, old] = vids.entries().next().value; old.pause(); URL.revokeObjectURL(old.src); vids.delete(k); }
  }
  return v;
}
function srcsAt(t, live) {
  const m = new Map();
  for (const seg of activeSegs(P, t)) {
    if (!seg.it) continue;
    if (seg.kind === 'video') {
      const v = videoEl(seg.it), want = seg.vStart + Math.min(t - seg.start, seg.it.dur - .05);
      if (live) { if (v.paused || Math.abs(v.currentTime - want) > .3) { v.currentTime = want; v.play().catch(() => {}); } }
      else if (Math.abs(v.currentTime - want) > .04) v.currentTime = want;
      m.set(seg, v.readyState >= 2 ? v : seg.it.thumb);
    } else {
      const b = seg.it.kind === 'photo' ? bmpFor(seg.it) : seg.it.thumb;
      if (!live && b === seg.it.thumb && seg.it.kind === 'photo' && !seg.it.broken) photoBitmap(seg.it, 1280).then(() => { if (!S.playing && S.t === t) drawAt(t, true); });
      m.set(seg, b);
    }
  }
  // pre-carica i prossimi scatti
  for (const seg of P.segs) if (seg.start > t && seg.start < t + 6 && seg.it?.kind === 'photo') bmpFor(seg.it);
  return m;
}
function drawAt(t, quiet) {
  if (!P) { cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height); return; }
  S.t = Math.min(t, Math.max(0, P.total - .4));
  drawFrame(cx, S.t, P, srcsAt(S.t, S.playing));
  ambient();
  if (!quiet || S.playing) {
    $('scrub').value = Math.round(S.t / P.total * 1000); fill($('scrub'));
    $('time').textContent = `${clock(S.t)} / ${clock(P.total)}`;
    markNow();
  }
}
const amb = $('amb').getContext('2d');
let ambT = 0;
function ambient() { const n = performance.now(); if (n - ambT < 120) return; ambT = n; amb.drawImage(cv, 0, 0, 32, 18); }
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let lastNow = null;
function markNow() {
  const seg = activeSegs(P, S.t).pop();
  const id = seg?.it && seg.kind !== 'title' ? seg.it.id : null;
  if (id === lastNow) return; lastNow = id;
  for (const b of $('film').querySelectorAll('.fr.now')) b.classList.remove('now');
  if (id) { const b = $('film').querySelector(`[data-id="${id}"]`); if (b) { b.classList.add('now'); if (S.playing) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } }
}
let refreshT;
function refreshPreview() {
  clearTimeout(refreshT);
  refreshT = setTimeout(() => { if (S.playing) stopPreview(); sizeCanvas(); replan(); drawAt(Math.min(S.t || 2, P ? P.total : 0)); }, 60);
}
$('scrub').addEventListener('input', () => { if (S.playing) stopPreview(); if (P) drawAt($('scrub').value / 1000 * P.total); });

/* Un solo AudioContext, creato e sbloccato dentro il tocco: iPhone e iPad lo esigono. */
let actx = null, asrc = null, audioJob = 0, audioCache = { key: '', p: null };
function audioCtx() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state !== 'running') actx.resume().catch(() => {});
  const b = actx.createBuffer(1, 1, 22050), s = actx.createBufferSource(); // sblocco su iOS
  s.buffer = b; s.connect(actx.destination); s.start();
  return actx;
}
function audioKey() {
  const o = opts();
  return JSON.stringify([P.total, P.segs.map(g => [g.it?.id, +g.start.toFixed(3), +g.dur.toFixed(3), g.vStart]), o.music, o.mood, o.vidAudio, o.duck, o.userTrack?.length]);
}
// La colonna sonora dell'anteprima si prepara una volta e si riusa finché il montaggio non cambia.
function getAudio() {
  const k = audioKey();
  if (audioCache.key !== k) audioCache = { key: k, p: buildAudio(P, opts()).catch(() => null) };
  return audioCache.p;
}
function preview() {
  if (S.playing) return stopPreview();
  if (!P) return;
  stopListen();
  const ac = audioCtx();
  S.playing = true; setPlayIcon(true);
  const job = ++audioJob, from = S.t >= P.total - .5 ? 0 : S.t;
  // Le immagini partono subito con l'orologio del sistema; la musica si aggancia appena pronta.
  let base = performance.now() / 1000 - from, onAudio = false, a0 = 0;
  const now = () => onAudio ? ac.currentTime - a0 : performance.now() / 1000 - base;
  if (opts().music !== 'none' || opts().vidAudio) {
    $('bPlay').classList.add('loading');
    getAudio().then(ab => {
      $('bPlay').classList.remove('loading');
      if (!ab || !S.playing || job !== audioJob) return;
      const t = now(); if (t >= P.total - .3) return;
      const s = ac.createBufferSource(); s.buffer = ab; s.connect(ac.destination);
      const at = ac.currentTime + .06; s.start(at, t + .06);
      a0 = at - (t + .06); onAudio = true; asrc = s;
    });
  }
  const loop = () => {
    if (!S.playing || job !== audioJob) return;
    const t = now();
    if (t >= P.total) { stopPreview(); drawAt(0); return; }
    drawAt(Math.max(0, t));
    requestAnimationFrame(loop);
  };
  loop();
}
function stopPreview() {
  $('bPlay').classList.remove('loading');
  if (!S.playing) return;
  S.playing = false; audioJob++; setPlayIcon(false);
  try { asrc?.stop(); } catch {}
  asrc = null;
  for (const v of vids.values()) v.pause();
}
function setPlayIcon(on) { $('playIcon').setAttribute('d', on ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M8 5l11 7-11 7z'); $('bPlay').setAttribute('aria-label', on ? 'Ferma anteprima' : 'Riproduci anteprima'); }
$('bPlay').addEventListener('click', preview);

/* Schermo intero: tutta l'anteprima con i comandi. Dove manca l'API si allarga nella pagina. */
const viewer = document.querySelector('.viewer');
const isFull = () => document.fullscreenElement === viewer || viewer.classList.contains('full');
async function toggleFull() {
  if (document.fullscreenElement) { await document.exitFullscreen().catch(() => {}); return; }
  if (viewer.classList.contains('full')) { viewer.classList.remove('full'); syncFull(); return; }
  try {
    await viewer.requestFullscreen({ navigationUI: 'hide' });
    const [w, h] = dims();
    if (w !== h) screen.orientation?.lock?.(w > h ? 'landscape' : 'portrait').catch(() => {});
  } catch { viewer.classList.add('full'); syncFull(); }
}
let idleT;
function wake() {
  viewer.classList.remove('idle'); clearTimeout(idleT);
  if (isFull()) idleT = setTimeout(() => { if (S.playing) viewer.classList.add('idle'); }, 2500);
}
function syncFull() {
  const on = isFull();
  document.body.classList.toggle('noscroll', on);
  $('bFull').setAttribute('aria-label', on ? 'Esci da schermo intero' : 'Schermo intero');
  if (!on) screen.orientation?.unlock?.();
  wake();
}
document.addEventListener('fullscreenchange', syncFull);
viewer.addEventListener('pointerdown', wake); viewer.addEventListener('pointermove', wake);
$('bFull').addEventListener('click', toggleFull);
$('stage').addEventListener('click', () => { preview(); wake(); });
$('stage').addEventListener('dblclick', toggleFull);
addEventListener('keydown', e => { if (e.key === 'Escape' && viewer.classList.contains('full')) toggleFull(); });

/* ---------- impostazioni ---------- */
const fmtNum = v => String(v).replace('.', ',');
function fill(r) { r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min) * 100) + '%'); }
document.addEventListener('input', e => { if (e.target.type === 'range') fill(e.target); });
const showSliders = () => { $('durV').textContent = fmtNum($('dur').value) + ' s'; $('clipV').textContent = $('clip').value + ' s'; document.querySelectorAll('input[type=range]').forEach(fill); };
$('dur').addEventListener('input', showSliders);
$('clip').addEventListener('input', showSliders);
document.querySelector('.panel').addEventListener('change', e => {
  if (e.target.closest('#p-regia')) return;
  if (e.target.name === 'music') { $('genRow').hidden = val('music') !== 'gen'; $('fileRow').hidden = val('music') !== 'file'; }
  if (e.target.name === 'fmt' || e.target.id === 'res') checkCodecs();
  savePrefs();
  if (e.target.id === 'skipBad' || e.target.id === 'target') renderFilm();
  refreshPreview();
});
for (const id of ['title', 'subtitle']) $(id).addEventListener('input', refreshPreview);
for (const id of ['dur', 'clip']) $(id).addEventListener('change', () => renderFilm());

$('musicFile').addEventListener('change', async () => {
  const f = $('musicFile').files[0]; if (!f) return;
  try {
    S.userTrack = await decodeUserTrack(f); S.userBpm = estimateBpm(S.userTrack);
    $('musicName').textContent = `${f.name} · ${fmtSec(S.userTrack.duration)} · circa ${S.userBpm} BPM (tagli a tempo)`;
  } catch { S.userTrack = null; S.userBpm = 0; $('musicName').textContent = 'Questo formato audio non è supportato dal browser.'; }
  refreshPreview();
});
/* Ascolto dell'atmosfera: si ferma e si cambia quando vuoi. */
let listenSrc = null, listenJob = 0;
const moodBuf = {};
function stopListen() {
  listenJob++;
  try { listenSrc?.stop(); } catch {}
  listenSrc = null;
  $('bListen').classList.remove('on', 'loading');
  $('bListenTxt').textContent = 'Ascolta 8 secondi';
}
async function listen() {
  const ac = audioCtx(), job = ++listenJob, mood = val('mood');
  if (S.playing) stopPreview();
  try { listenSrc?.stop(); } catch {}
  listenSrc = null;
  $('bListen').classList.add('on', 'loading'); $('bListenTxt').textContent = 'Ferma';
  try {
    const buf = moodBuf[mood] || (moodBuf[mood] = await genMusic(8, mood));
    if (job !== listenJob) return;
    const s = ac.createBufferSource(); s.buffer = buf; s.connect(ac.destination); s.start();
    listenSrc = s; $('bListen').classList.remove('loading');
    s.onended = () => { if (listenSrc === s) stopListen(); };
  } catch { stopListen(); toast('Audio non disponibile'); }
}
$('bListen').addEventListener('click', () => listenSrc || $('bListen').classList.contains('loading') ? stopListen() : listen());
// Cambiando atmosfera mentre ascolti, senti subito quella nuova.
document.querySelector('.moods').addEventListener('change', () => { if ($('bListen').classList.contains('on')) listen(); });

async function checkCodecs() {
  const [w, h] = dims(), sup = await codecSupport(w, h);
  const av1 = $('codec').querySelector('option[value=av1]');
  av1.disabled = !sup.av1;
  if (!sup.av1 && $('codec').value === 'av1') $('codec').value = 'avc';
  $('codecNote').textContent = !sup.avc && !sup.av1 ? 'Questo browser non sa codificare video: prova Chrome, Edge, Safari o Firefox aggiornati.'
    : sup.av1 ? 'AV1 pesa circa un terzo in meno, ma alcuni telefoni e TV vecchi non lo aprono. AV2 arriverà quando i browser lo supporteranno.'
    : 'Questo browser non codifica AV1: si usa H.264. AV2 non è ancora disponibile nei browser.';
}

/* ---------- schede ---------- */
const tabs = [...document.querySelectorAll('[role=tab]')];
function selectTab(tab) {
  for (const t of tabs) { const on = t === tab; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $(t.getAttribute('aria-controls')).hidden = !on; }
  if (tab.id === 't-formato') checkCodecs();
  if (matchMedia('(max-width:980px)').matches) {
    const tb = document.querySelector('.tabs'), top = tb.getBoundingClientRect().top;
    if (top > document.querySelector('.viewer').getBoundingClientRect().bottom + 4) scrollTo({ top: scrollY + top - document.querySelector('.viewer').getBoundingClientRect().bottom, behavior: 'smooth' });
  }
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => selectTab(t));
  t.addEventListener('keydown', e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); selectTab(n); } });
});

/* ---------- lavoro lungo con annullamento ---------- */
function busy(title) {
  const ctl = new AbortController();
  $('busyTitle').textContent = title; $('busyBar').style.width = '0'; $('busyText').textContent = ''; $('busy').hidden = false;
  $('busyScreen').classList.remove('live');
  $('bCancel').onclick = () => ctl.abort();
  return {
    signal: ctl.signal,
    set(p, txt) { if (p != null) $('busyBar').style.width = (p * 100).toFixed(1) + '%'; if (txt) $('busyText').textContent = txt; },
    done() { $('busy').hidden = true; }
  };
}

/* ---------- esportazione ---------- */
let lastUrl = null;
$('bMake').addEventListener('click', async () => {
  stopPreview();
  if (!replan()) { toast('Includi almeno un file'); return; }
  stopListen();
  for (const i of S.items) i.broken = false;
  audioCache = { key: '', p: null }; dropBitmaps(); // libera memoria per la codifica
  await document.fonts.ready;
  const ctl = busy('Sviluppo il rullino…');
  let lock = null;
  try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  const [w, h] = dims(), out = document.createElement('canvas'); out.width = w; out.height = h;
  try {
    const bc = $('busyCv'), bx = bc.getContext('2d'); bc.width = Math.round(270 * w / h); bc.height = 270;
    let lastPeek = 0;
    const r = await makeVideo(out, P, opts(), { onProgress: (p, t) => {
      ctl.set(p, t);
      const n = performance.now();
      if (p > .02 && n - lastPeek > 250) { lastPeek = n; bx.drawImage(out, 0, 0, bc.width, bc.height); $('busyScreen').classList.add('live'); }
    }, signal: ctl.signal });
    S.result = r;
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(r.blob);
    const name = (opts().title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'rullino') + '.mp4';
    $('bDownload').href = lastUrl; $('bDownload').download = name;
    $('out').src = lastUrl;
    $('resultInfo').textContent = `${fmtSec(r.secs)} · ${r.W}×${r.H} · ${r.vcodec === 'av1' ? 'AV1' : 'H.264'}${r.acodec ? ' + ' + r.acodec.toUpperCase() : ''} · ${(r.blob.size / 1048576).toFixed(1)} MB` + (r.skipped ? ` · ${r.skipped} file usati a qualità ridotta` : '') + (r.audioDropped ? ' · senza audio: il browser non sa codificarlo' : '') + (r.acodec === 'opus' ? ' · audio Opus: se un vecchio lettore non lo suona, crea il video con Chrome o Safari (AAC)' : '');
    $('bShare').hidden = !(navigator.canShare && navigator.canShare({ files: [new File([r.blob], name, { type: 'video/mp4' })] }));
    ctl.done();
    $('resultDlg').showModal();
  } catch (e) {
    toast(e.name === 'AbortError' ? 'Creazione annullata' : 'Errore: ' + (e.message || e), 6000);
  } finally {
    ctl.done(); lock?.release?.().catch(() => {}); dropBitmaps(); drawAt(S.t);
  }
});
$('resultDlg').addEventListener('close', () => $('out').pause());
$('bShare').addEventListener('click', async () => {
  const r = S.result; if (!r) return;
  const file = new File([r.blob], $('bDownload').download, { type: 'video/mp4' });
  try { await navigator.share({ files: [file], title: opts().title }); } catch (e) { if (e.name !== 'AbortError') toast('Condivisione non riuscita'); }
});

/* ---------- regia AI ---------- */
function cfgOf(id) {
  const c = (S.cfg[id] ||= {});
  for (const f of PROVIDERS[id].fields) if (c[f.id] == null) c[f.id] = f.def;
  return c;
}
function renderProviders() {
  $('providers').innerHTML = Object.entries(PROVIDERS).map(([id, p]) => `<label class="prov"><input type="radio" name="prov" value="${id}" ${S.provider === id ? 'checked' : ''}><span class="dot"></span><b>${esc(p.name)}</b><span class="badge ${p.level}">${esc(p.badge)}</span><small>${esc(p.desc)}</small></label>`).join('');
  renderCfg();
}
function renderCfg() {
  const id = S.provider, p = PROVIDERS[id], c = cfgOf(id);
  if (p.level === 'off') { $('provCfg').innerHTML = ''; $('bAI').disabled = true; $('bAI').textContent = 'Regia automatica già attiva'; updateChip(); return; }
  $('bAI').disabled = !S.items.length; $('bAI').textContent = `Chiedi la regia a ${p.name}`;
  const field = f => {
    const v = esc(c[f.id] ?? '');
    const input = f.type === 'select'
      ? `<select data-f="${f.id}">${f.options.map(([k, l]) => `<option value="${esc(k)}" ${c[f.id] === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
      : `<input data-f="${f.id}" type="${f.type}" value="${v}" autocomplete="off" spellcheck="false" ${f.secret ? 'data-secret="1"' : ''} placeholder="${esc(f.hint || '')}">`;
    return `<label>${esc(f.label)}${input}</label>`;
  };
  const host = hostOf(id, c);
  $('provCfg').innerHTML = `<div class="cfg ${p.level}">
    ${p.level === 'external' ? `<div class="warnbox"><b>AI esterna.</b> Le miniature scelte e le date dei giorni verranno inviate a <b>${esc(host)}</b>, che le elabora secondo la propria informativa${p.policy ? ` (<a href="${p.policy}" target="_blank" rel="noopener noreferrer">leggila</a>)` : ''}. Ti chiederò conferma prima di ogni invio.</div>`
      : `<div class="warnbox local"><b>AI locale.</b> I dati vanno solo a <b>${esc(host)}</b>, cioè un programma sul tuo computer o nella tua rete.</div>`}
    ${p.fields.map(field).join('')}
    ${p.fields.some(f => f.secret) ? `<label class="check"><input type="checkbox" id="remember" ${S.rememberKeys ? 'checked' : ''}> Ricorda le chiavi su questo dispositivo <small>(chi usa questo browser potrà usarle)</small></label>` : ''}
    <label>Miniature da mostrare all'AI: <b id="nPicksV">${c.picks || 12}</b><input type="range" data-f="picks" min="4" max="24" step="1" value="${c.picks || 12}"></label>
    <div class="row"><button class="ghost small" id="bTest">Prova connessione</button><span class="note" id="testOut"></span></div>
    <details><summary>Come si configura</summary>${p.help}</details>
  </div>`;
  updateChip();
}
$('providers').addEventListener('change', e => { if (e.target.name === 'prov') { S.provider = e.target.value; renderCfg(); savePrefs(); } });
$('provCfg').addEventListener('input', e => {
  const f = e.target.dataset.f; if (!f) return;
  const c = cfgOf(S.provider); c[f] = e.target.type === 'range' ? +e.target.value : e.target.value.trim();
  if (f === 'picks') $('nPicksV').textContent = e.target.value;
  if (f === 'url') updateChip();
  savePrefs();
});
$('provCfg').addEventListener('change', e => {
  if (e.target.id === 'remember') {
    S.rememberKeys = e.target.checked; savePrefs();
    toast(S.rememberKeys ? 'Le chiavi restano su questo dispositivo finché non le dimentichi' : 'Chiavi rimosse dal dispositivo');
  }
  if (e.target.dataset.f === 'url') renderCfg();
});
$('provCfg').addEventListener('click', async e => {
  if (e.target.id !== 'bTest') return;
  const out = $('testOut'), id = S.provider, c = cfgOf(id);
  out.textContent = 'Provo…';
  try {
    if (PROVIDERS[id].level === 'external' && !c.key) throw new Error('Manca la chiave');
    const list = await testProvider(id, c);
    logSend(id, c, 'Prova di connessione: elenco dei modelli, nessuna immagine', 0);
    out.textContent = list.length ? `Connesso. Modelli: ${list.slice(0, 6).join(', ')}${list.length > 6 ? '…' : ''}` : 'Connesso.';
  } catch (err) { out.textContent = err.message; }
});

function updateChip() {
  const id = S.provider, p = PROVIDERS[id], chip = $('aiChip');
  chip.dataset.level = p.level;
  const host = p.level === 'off' ? '' : hostOf(id, cfgOf(id));
  $('aiChipText').textContent = p.level === 'off' ? 'AI spenta · tutto sul dispositivo'
    : p.level === 'local' ? `AI locale · ${p.name} · ${host}` : `AI esterna · ${p.name} → ${host}`;
  chip.title = $('aiChipText').textContent;
}

function pickForAI(n) {
  const pool = replan() ? [...S.used] : included();
  const byDay = new Map();
  for (const it of pool) { const k = dayKey(it.date); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(it); }
  const picks = new Set();
  for (const arr of byDay.values()) picks.add([...arr].sort((a, b) => localScore(b) - localScore(a))[0]); // almeno uno per giorno
  const step = pool.length / n;
  for (let i = 0; picks.size < n && i < pool.length; i++) picks.add(pool[Math.floor(i * step) % pool.length]);
  return [...picks].slice(0, Math.max(n, byDay.size)).sort((a, b) => a.date - b.date);
}

$('bAI').addEventListener('click', async () => {
  const id = S.provider, p = PROVIDERS[id], c = cfgOf(id);
  if (p.level === 'off' || !S.items.length) return;
  if (p.level === 'external' && !c.key) { toast('Inserisci prima la chiave API'); return; }
  const picks = pickForAI(c.picks || 12);
  const note = $('aiNote'); note.textContent = 'Preparo le miniature…';
  const imgs = [];
  for (const [i, it] of picks.entries()) imgs.push({ blob: await aiThumb(it), label: `img ${i + 1} (giorno ${dayKey(it.date)}${it.kind === 'video' ? ', fotogramma di un video' : ''})`, it });
  const days = [...new Set(picks.map(i => dayKey(i.date)))];
  const ok = await consent(id, c, imgs, days);
  if (!ok) { note.textContent = 'Invio annullato: nessun dato è uscito.'; return; }
  const ctl = busy(`${p.name} sta guardando le foto…`);
  ctl.set(null, p.level === 'external' ? `Invio a ${hostOf(id, c)}` : `Invio a ${hostOf(id, c)} (locale)`);
  const bytes = imgs.reduce((s, i) => s + i.blob.size, 0);
  logSend(id, c, `${imgs.length} miniature JPEG senza metadati, ${days.length} date, istruzioni di regia`, bytes);
  try {
    const { result: r, usage, model } = await direct(id, c, buildPrompt(picks, days), imgs, ctl.signal);
    applyDirection(r, picks);
    note.textContent = `Fatto con ${model || p.name}. Titolo, didascalie, musica e scatti migliori sono stati aggiornati: puoi correggere tutto.` + (usage ? ` Token: ${(usage.input_tokens ?? usage.prompt_tokens ?? '?')} in, ${(usage.output_tokens ?? usage.completion_tokens ?? '?')} out.` : '');
    toast('Regia applicata');
  } catch (e) {
    note.textContent = e.name === 'AbortError' ? 'Richiesta annullata.' : e.message;
  } finally { ctl.done(); }
});

function applyDirection(r, picks) {
  const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f]/g, '').slice(0, n).trim();
  if (r.title) $('title').value = clean(r.title, 60);
  if (r.subtitle) $('subtitle').value = clean(r.subtitle, 60);
  if (MOODS[r.mood]) document.querySelector(`input[name=mood][value="${r.mood}"]`).checked = true;
  for (const d of Array.isArray(r.days) ? r.days : []) if (/^\d{4}-\d\d-\d\d$/.test(d.day) && d.caption) S.captions[d.day] = clean(d.caption, 60);
  for (const im of Array.isArray(r.images) ? r.images : []) {
    const it = picks[(im.n | 0) - 1]; if (!it) continue;
    const sc = Math.max(1, Math.min(5, im.score | 0)), x = +im.x, y = +im.y;
    it.ai = { score: sc, focus: isFinite(x) && isFinite(y) ? { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) } : null };
    if (!it.ai.focus) delete it.ai.focus;
  }
  savePrefs(); renderDays(); renderFilm(); refreshPreview();
}

/* ---------- consenso e registro ---------- */
function consent(id, c, imgs, days) {
  const p = PROVIDERS[id], host = hostOf(id, c);
  if (p.level === 'local' && S.sessionOk[id + host]) return Promise.resolve(true);
  const dlg = $('consentDlg');
  $('consentTitle').textContent = p.level === 'external' ? 'Stai per inviare dati su Internet' : 'Stai per inviare dati a un\'AI locale';
  $('consentDest').className = 'dest ' + p.level;
  $('consentDest').textContent = `${p.name} → ${host}`;
  const kb = Math.round(imgs.reduce((s, i) => s + i.blob.size, 0) / 1024);
  $('consentWhat').innerHTML = [
    `${imgs.length} miniature JPEG ricodificate, lato lungo 512 px (${kb} KB in tutto)`,
    'senza nomi dei file, EXIF, posizione GPS o dati del dispositivo',
    `le date di ${days.length} ${days.length === 1 ? 'giorno' : 'giorni'} e le istruzioni per la regia`,
    p.level === 'external' ? 'il servizio le tratta secondo la sua informativa; la chiave API identifica il tuo account' : 'nessun servizio su Internet riceve dati'
  ].map(s => `<li>${esc(s)}</li>`).join('');
  $('consentThumbs').innerHTML = '';
  const tmp = [];
  for (const i of imgs) { const u = URL.createObjectURL(i.blob); tmp.push(u); const im = new Image(); im.src = u; im.alt = i.label; $('consentThumbs').append(im); }
  $('consentRememberRow').hidden = p.level !== 'local'; $('consentRemember').checked = false;
  $('consentYes').textContent = p.level === 'external' ? `Invia a ${host}` : 'Invia';
  return new Promise(res => {
    dlg.addEventListener('close', () => {
      tmp.forEach(URL.revokeObjectURL);
      const yes = dlg.returnValue === 'yes';
      if (yes && p.level === 'local' && $('consentRemember').checked) S.sessionOk[id + host] = true;
      res(yes);
    }, { once: true });
    dlg.returnValue = ''; dlg.showModal();
  });
}
function logSend(id, c, what, bytes) {
  const p = PROVIDERS[id];
  S.log.push({ time: new Date(), who: p.name, host: hostOf(id, c), level: p.level, what, bytes });
}
function openPrivacy() {
  const p = PROVIDERS[S.provider];
  $('privacyState').innerHTML = p.level === 'off'
    ? '<b>Ora: nessuna AI.</b> Niente lascia questo dispositivo.'
    : `<b>Ora: ${esc(p.name)}</b> (${p.level === 'local' ? 'locale' : 'esterna'}) → ${esc(hostOf(S.provider, cfgOf(S.provider)))}. Riceve dati solo quando premi «Chiedi la regia» e confermi.`;
  $('privacyLog').innerHTML = S.log.length ? S.log.map(l => `<li><b>${l.time.toLocaleTimeString('it-IT')}</b> · ${esc(l.who)} → ${esc(l.host)} <span class="badge ${l.level}">${l.level === 'local' ? 'locale' : 'esterna'}</span><br>${esc(l.what)}${l.bytes ? ` · ${Math.round(l.bytes / 1024)} KB` : ''}</li>`).join('') : '<li class="none">Nessun dato è uscito dal dispositivo.</li>';
  $('privacyDlg').showModal();
}
$('aiChip').addEventListener('click', openPrivacy);
$('bPrivacy').addEventListener('click', openPrivacy);
$('privacyDlg').addEventListener('close', () => {
  if ($('privacyDlg').returnValue !== 'forget') return;
  try { localStorage.removeItem(LS); localStorage.removeItem(LSK); } catch {}
  S.cfg = {}; S.rememberKeys = false; S.provider = 'off'; S.sessionOk = {};
  renderProviders(); toast('Impostazioni e chiavi dimenticate');
});

/* ---------- ingressi ---------- */
const pick = () => $('files').click();
$('bPick').addEventListener('click', pick);
$('bAdd').addEventListener('click', pick);
$('files').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
$('bClear').addEventListener('click', () => {
  stopPreview(); S.items = []; S.captions = {}; S.result = null; dropBitmaps();
  for (const v of vids.values()) URL.revokeObjectURL(v.src); vids.clear();
  if (lastUrl) { URL.revokeObjectURL(lastUrl); lastUrl = null; }
  $('out').removeAttribute('src'); $('title').value = ''; $('subtitle').value = '';
  showEditor();
});
let dragN = 0;
addEventListener('dragenter', e => { if (e.dataTransfer?.types?.includes('Files')) { dragN++; document.body.classList.add('dragging'); } });
addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; document.body.classList.remove('dragging'); } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); dragN = 0; document.body.classList.remove('dragging'); if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files); });
if (matchMedia('(pointer:coarse)').matches) $('dropHint').textContent = 'dalla galleria o dai file';
addEventListener('keydown', e => { if (e.code === 'Space' && !$('editor').hidden && !e.target.closest('input,select,textarea,button,dialog')) { e.preventDefault(); preview(); } });

let demoStop = null, stillsDone = false;
// Sui telefoni si parte da 720p: codifica più rapida e meno memoria. Si può sempre cambiare.
try { if (!localStorage.getItem(LS) && matchMedia('(pointer:coarse)').matches) $('res').value = '720'; } catch {}
loadPrefs();
showSliders();
demoStop = startDemo($('demo'));
document.fonts.ready.then(() => styleStills(document.querySelectorAll('.show-grid canvas')));
new ResizeObserver(([e]) => document.documentElement.style.setProperty('--viewer-h', matchMedia('(max-width:980px)').matches ? e.target.offsetHeight + 'px' : '0px')).observe(document.querySelector('.viewer'));
$('genRow').hidden = val('music') !== 'gen'; $('fileRow').hidden = val('music') !== 'file';
renderProviders();
if (!('VideoEncoder' in window)) toast('Questo browser non può creare video: usa Chrome, Edge, Safari o Firefox aggiornati', 8000);
