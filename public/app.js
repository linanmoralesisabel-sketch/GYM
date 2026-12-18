/* SETS. · app de entrenos
   Datos: un documento JSON (ejercicios, entrenos, rutinas, ajustes) guardado cifrado en Cloudflare,
   con copia local para entrenar sin cobertura. Fotos y vídeos van aparte (/api/media) y se guardan
   en la caché del móvil. */
(() => {
'use strict';

/* ================= utilidades ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const pad2 = n => String(n).padStart(2, '0');
const MONTHS = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const WDAYS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const WD_SHORT = ['D','L','M','X','J','V','S'];
const dateKey = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const todayKey = () => dateKey(new Date());
const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const shiftKey = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); };
const fmtHuman = k => { const d = parseKey(k); return `${WDAYS[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`; };
const fmtShort = k => { const d = parseKey(k); return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };
const relDay = k => { const t = todayKey(); return k === t ? 'Hoy' : k === shiftKey(t, -1) ? 'Ayer' : k === shiftKey(t, 1) ? 'Mañana' : ''; };
const mondayOf = k => { const d = parseKey(k); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return dateKey(d); };
const fmtClock = s => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${pad2(s % 60)}`; };
const fmtDur = ms => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${pad2(m % 60)}`; };
const fmtKg = n => (Math.round(n * 10) / 10).toLocaleString('es-ES');
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const initials = name => { const w = String(name || '').trim().split(/\s+/).filter(Boolean); return !w.length ? '?' : w.length === 1 ? w[0].slice(0, 2).toUpperCase() : (w[0][0] + w[1][0]).toUpperCase(); };
const parseSets = s => Math.max(1, Math.min(12, parseInt(s, 10) || 3));
// "30 seg", "45s", "1 min", "1:30", "90" -> segundos
function parseSeconds(s) {
  s = String(s || '').toLowerCase().trim();
  let m = s.match(/(\d+):(\d{1,2})/); if (m) return +m[1] * 60 + +m[2];
  m = s.match(/(\d+(?:[.,]\d+)?)\s*(min|m\b|')/); if (m) return Math.round(num(m[1]) * 60);
  m = s.match(/(\d+)/); return m ? +m[1] : 30;
}
const repsLow = r => { const m = String(r || '').match(/\d+/); return m ? m[0] : ''; };

const GROUPS = ['upper', 'lower', 'fullbody', 'abs'];
const LABEL = { upper: 'Upper', lower: 'Lower', fullbody: 'Full Body', abs: 'Abs', custom: 'Personalizado' };
const GROUP_NAME = { upper: 'Tren superior', lower: 'Tren inferior', fullbody: 'Full body', abs: 'Abdominales' };
const EQUIP = { bands: '🎗 Cintas', dumbbells: '🏋 Mancuernas', kettlebell: '🔔 Kettlebell', machine: '⚙ Gym' };
const LOGTYPE = { weight: 'Peso', time: 'Tiempo', none: 'Solo marcar' };
const GROUP_ORDER = { upper: 0, lower: 1, fullbody: 2, abs: 3 };
const ICON_CHEV = '<svg class="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
const ICON_SEARCH = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

/* ================= datos ================= */
const LS_DATA = 'sets:data', LS_DIRTY = 'sets:dirty';

function defaultData() {
  const ex = (id, group, name, muscle, sets, reps, notes = '', photo = null, extra = {}) => ({ id, group, name, muscle, sets, reps, notes, photo, photoPos: { x: 50, y: 50 }, isVideo: false, equipment: '', logType: 'weight', ...extra });
  return normalize({
    exercises: [
      ex('u1', 'upper', 'Bent over rows', 'Espalda', '3', '10', '', '/img/u1.jpg', { equipment: 'dumbbells' }),
      ex('u2', 'upper', 'Shoulder press', 'Hombro', '3', '8-10', 'O bien sentado en banco, o bien de pie.', '/img/u2.jpg', { equipment: 'dumbbells' }),
      ex('u3', 'upper', 'Aberturas mariposa', 'Pecho', '3', '10', 'Tumbado en banco.', null, { equipment: 'dumbbells' }),
      ex('u6', 'upper', 'Triceps extension', 'Tríceps', '3', '10'),
      ex('l1', 'lower', 'Prensa de piernas', 'Cuádriceps / Glúteo', '4', '10', '', null, { equipment: 'machine' }),
      ex('l2', 'lower', 'Extensión de cuádriceps', 'Cuádriceps', '3', '12', '', null, { equipment: 'machine' }),
      ex('l3', 'lower', 'Curl femoral', 'Isquiotibiales', '3', '12', '', null, { equipment: 'machine' }),
      ex('l4', 'lower', 'Elevación de gemelos', 'Gemelos', '4', '15'),
      ex('a1', 'abs', 'Plancha', 'Core', '3', '30 seg', '', null, { logType: 'time' }),
      ex('a2', 'abs', 'Crunch', 'Abdomen', '3', '15', '', null, { logType: 'none' })
    ],
    sessions: {}, rotation: {}, routines: []
  });
}

// Pone al día datos de versiones anteriores sin perder nada.
function normalize(d) {
  d = d && typeof d === 'object' ? d : {};
  d.exercises = Array.isArray(d.exercises) ? d.exercises : [];
  d.sessions = d.sessions && typeof d.sessions === 'object' ? d.sessions : {};
  d.rotation = d.rotation || {};
  d.routines = Array.isArray(d.routines) ? d.routines : [];
  d.settings = Object.assign({ weeklyGoal: 3, rest: 90, reminder: { on: false, hour: 18, days: [1, 2, 3, 4, 5] } }, d.settings || {});
  if (!d.settings.reminder) d.settings.reminder = { on: false, hour: 18, days: [1, 2, 3, 4, 5] };
  d.exercises.forEach(e => {
    if (!e.id) e.id = uid();
    if (!GROUPS.includes(e.group)) e.group = 'upper';
    if (!e.logType) e.logType = 'weight';
    if (!e.photoPos) e.photoPos = { x: 50, y: 50 };
    e.sets = String(e.sets ?? '3'); e.reps = String(e.reps ?? '10');
  });
  Object.keys(d.sessions).forEach(k => {
    let list = d.sessions[k];
    if (!Array.isArray(list)) list = list ? [list] : [];
    list = list.filter(Boolean);
    list.forEach(s => {
      if (!s.id) s.id = uid();
      s.exercises = Array.isArray(s.exercises) ? s.exercises : [];
      if (typeof s.finished === 'undefined') s.finished = s.exercises.length > 0;
      s.exercises.forEach(e => { delete e.photo; delete e.photoPos; delete e.isVideo; if (!Array.isArray(e.logs)) e.logs = []; if (!e.logType) e.logType = 'weight'; });
    });
    if (list.length) d.sessions[k] = list; else delete d.sessions[k];
  });
  d.version = 4;
  return d;
}

const state = {
  data: null,
  tab: 'today',
  day: todayKey(),
  sessIdx: {},          // qué entreno del día se ve (si hay 2)
  focusId: {},          // ejercicio en pantalla por entreno
  fullView: {},         // lista completa en vez de tarjeta
  showDone: {},
  calY: new Date().getFullYear(), calM: new Date().getMonth(),
  libTab: 'exercises', libGroup: 'all', libQ: '',
  online: true, offlineOnly: false
};
let rev = 0; // sube con cada cambio: invalida el historial calculado
const D = () => state.data;
const exById = id => D().exercises.find(e => e.id === id);
const sessionsOf = k => D().sessions[k] || [];

/* ================= sincronización ================= */
const syncEl = () => $('#syncBtn');
function setSync(kind, txt) { const b = syncEl(); if (!b) return; b.className = 'sync ' + kind; $('#syncTxt').textContent = txt; }
let pushTimer = null, pushing = false, pushAgain = false;
function saveLocal() { try { localStorage.setItem(LS_DATA, JSON.stringify(D())); } catch (e) { console.warn(e); } }
function save() {
  rev++;
  D().settings.tzOffsetMin = -new Date().getTimezoneOffset();
  saveLocal();
  localStorage.setItem(LS_DIRTY, '1');
  setSync('wait', 'Guardando…');
  clearTimeout(pushTimer); pushTimer = setTimeout(push, 700);
}
async function push() {
  if (state.offlineOnly) { setSync('', 'Solo en este móvil'); return; }
  if (pushing) { pushAgain = true; return; }
  pushing = true;
  try {
    const r = await fetch('/api/kv/gym', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(D()) });
    if (r.status === 401) { pushing = false; await showLock(); return push(); }
    if (!r.ok) throw new Error(r.status);
    localStorage.removeItem(LS_DIRTY);
    setSync('ok', 'Guardado');
  } catch (e) { setSync('err', 'Sin conexión'); }
  pushing = false;
  if (pushAgain) { pushAgain = false; push(); }
}
async function pull() {
  // si hay cambios sin subir, mandan los de este móvil
  if (localStorage.getItem(LS_DIRTY)) return push();
  try {
    const r = await fetch('/api/kv/gym', { credentials: 'same-origin', cache: 'no-store' });
    if (r.status === 401) { await showLock(); return pull(); }
    if (!r.ok) throw new Error(r.status);
    const txt = await r.text();
    if (txt !== JSON.stringify(D())) { state.data = normalize(JSON.parse(txt)); rev++; saveLocal(); render(); }
    setSync('ok', 'Guardado');
  } catch (e) { setSync('err', 'Sin conexión'); }
}
window.addEventListener('online', () => pull());

/* ================= fotos y vídeos ================= */
const mediaUrls = new Map(), mediaLoading = new Map();
const isMediaRef = p => typeof p === 'string' && p.startsWith('m:');
async function loadMedia(ref) {
  if (mediaUrls.has(ref)) return mediaUrls.get(ref);
  if (mediaLoading.has(ref)) return mediaLoading.get(ref);
  const p = (async () => {
    const url = '/api/media/' + ref.slice(2);
    let res = null, cache = null;
    try { cache = await caches.open('sets-media'); res = await cache.match(url); } catch (e) {}
    if (!res) {
      res = await fetch(url, { credentials: 'same-origin' });
      if (res.status === 401) { await showLock(); res = await fetch(url, { credentials: 'same-origin' }); }
      if (!res.ok) throw new Error('media ' + res.status);
      try { if (cache) await cache.put(url, res.clone()); } catch (e) {}
    }
    const obj = URL.createObjectURL(await res.blob());
    mediaUrls.set(ref, obj);
    return obj;
  })();
  mediaLoading.set(ref, p);
  try { return await p; } finally { mediaLoading.delete(ref); }
}
// Pinta los <img>/<video> marcados con data-media una vez descargados.
function hydrate(root = document) {
  $$('[data-media]', root).forEach(el => {
    const ref = el.getAttribute('data-media');
    if (mediaUrls.has(ref)) { el.src = mediaUrls.get(ref); el.removeAttribute('data-media'); return; }
    loadMedia(ref).then(u => { el.src = u; el.removeAttribute('data-media'); }).catch(() => {});
  });
}
function mediaTag(photo, name, pos, isVideo, contain) {
  if (!photo) return null;
  const src = isMediaRef(photo) ? (mediaUrls.get(photo) || '') : photo;
  const attr = isMediaRef(photo) && !mediaUrls.has(photo) ? ` data-media="${esc(photo)}"` : '';
  if (isVideo) return `<video src="${esc(src)}"${attr} muted loop autoplay playsinline></video>`;
  const op = !contain && pos ? ` style="object-position:${pos.x}% ${pos.y}%"` : '';
  return `<img src="${esc(src)}"${attr} alt="${esc(name)}"${op} loading="lazy">`;
}
function thumb(ex, cls = '') {
  const m = ex && mediaTag(ex.photo, ex.name, ex.photoPos, ex.isVideo);
  return `<div class="thumb ${cls} g-${ex ? ex.group : 'custom'}${m ? ' has' : ''}">${m || esc(initials(ex ? ex.name : '?'))}</div>`;
}
async function uploadBlob(blob) {
  const id = uid();
  const r = await fetch('/api/media/' + id, { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': blob.type || 'image/jpeg' }, body: blob });
  if (r.status === 401) { await showLock(); return uploadBlob(blob); }
  if (!r.ok) { let m = 'Error ' + r.status; try { m = (await r.json()).error || m; } catch (e) {} throw new Error(m); }
  const ref = 'm:' + id;
  try { const c = await caches.open('sets-media'); await c.put('/api/media/' + id, new Response(blob, { headers: { 'Content-Type': blob.type } })); } catch (e) {}
  mediaUrls.set(ref, URL.createObjectURL(blob));
  return ref;
}
function deleteMediaRef(ref) { if (isMediaRef(ref)) fetch('/api/media/' + ref.slice(2), { method: 'DELETE', credentials: 'same-origin' }).catch(() => {}); }
async function dataUrlToBlob(u) { return (await fetch(u)).blob(); }
// Sube a Cloudflare cualquier foto que aún viva dentro de los datos (importaciones o fotos hechas sin conexión).
async function extractInlineMedia(onStep) {
  if (state.offlineOnly) return 0;
  const list = D().exercises.filter(e => typeof e.photo === 'string' && e.photo.startsWith('data:'));
  let n = 0;
  for (const e of list) {
    onStep && onStep(`Subiendo fotos y vídeos… ${n + 1}/${list.length}`);
    try { e.photo = await uploadBlob(await dataUrlToBlob(e.photo)); n++; } catch (err) { console.warn('No se pudo subir', e.name, err); }
  }
  if (n) save();
  return n;
}
function compressImage(file, maxDim = 1200) {
  return new Promise(resolve => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const sc = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => resolve(b || file), 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}
const blobToDataUrl = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });

/* ================= historial y récords ================= */
let histCache = { rev: -1, map: null };
// exerciseId -> [{date, sets:[{w,r,t}], best, volume}] en orden cronológico
function history() {
  if (histCache.rev === rev && histCache.map) return histCache.map;
  const map = {};
  Object.keys(D().sessions).sort().forEach(k => {
    sessionsOf(k).forEach(s => s.exercises.forEach(e => {
      const sets = (e.logs || []).filter(l => l && l.done);
      if (!sets.length && !e.done) return;
      const best = sets.reduce((m, l) => Math.max(m, num(l.w)), 0);
      const volume = sets.reduce((m, l) => m + num(l.w) * num(l.r), 0);
      (map[e.exerciseId] ||= []).push({ date: k, sets, best, volume, logType: e.logType });
    }));
  });
  histCache = { rev, map };
  return map;
}
const lastBefore = (id, k) => (history()[id] || []).filter(h => h.date < k && h.sets.length).pop() || null;
const prBefore = (id, k) => (history()[id] || []).filter(h => h.date < k).reduce((m, h) => Math.max(m, h.best), 0);
const prAll = id => (history()[id] || []).reduce((m, h) => Math.max(m, h.best), 0);
function setsText(sets, logType) {
  if (!sets || !sets.length) return '';
  if (logType === 'time') return sets.map(l => fmtClock(l.t || 0)).join(' · ');
  if (logType === 'none' || sets.every(l => !num(l.w) && !l.r)) return `${sets.length} ${sets.length === 1 ? 'ronda' : 'rondas'}`;
  const same = sets.every(l => num(l.w) === num(sets[0].w));
  return same && num(sets[0].w) ? `${fmtKg(num(sets[0].w))} kg × ${sets.map(l => l.r || '–').join(', ')}` : sets.map(l => `${num(l.w) ? fmtKg(num(l.w)) + '×' : ''}${l.r || '–'}`).join(' · ');
}

/* ================= creación de entrenos (rotación por músculo) ================= */
const matchesEquip = (ex, f) => !f || !f.length || !ex.equipment || f.includes(ex.equipment);
const byGroupOrder = list => list.map((e, i) => ({ e, i })).sort((a, b) => ((GROUP_ORDER[a.e.group] ?? 4) - (GROUP_ORDER[b.e.group] ?? 4)) || a.i - b.i).map(o => o.e);
function poolFor(type) { return type === 'fullbody' ? D().exercises.filter(e => e.group !== 'abs') : D().exercises.filter(e => e.group === type); }
function groupByMuscle(list) { const m = {}; list.forEach(e => (m[e.muscle || 'General'] ||= []).push(e)); return m; }
function pickFromCategory(rt, muscle, cands) {
  cands = cands.slice().sort((a, b) => a.id < b.id ? -1 : 1);
  const key = rt + '|' + muscle, idx = (D().rotation[key] || 0) % cands.length;
  D().rotation[key] = (idx + 1) % cands.length;
  return cands[idx];
}
function pickMain(type, pool, target) {
  const cats = groupByMuscle(pool), keys = Object.keys(cats).sort(), n = keys.length;
  if (!n) return [];
  target = target || n;
  const picked = [];
  if (target >= n) {
    keys.forEach(m => picked.push(pickFromCategory(type, m, cats[m])));
    let rem = target - n, guard = 0;
    while (rem > 0 && guard++ < 300) {
      let any = false;
      for (const m of keys) {
        if (rem <= 0) break;
        const left = cats[m].filter(e => !picked.includes(e));
        if (!left.length) continue;
        picked.push(pickFromCategory(type, m, left)); rem--; any = true;
      }
      if (!any) break;
    }
  } else {
    const ok = type + '|catorder', start = (D().rotation[ok] || 0) % n;
    D().rotation[ok] = (start + target) % n;
    for (let j = 0; j < target; j++) { const m = keys[(start + j) % n]; picked.push(pickFromCategory(type, m, cats[m])); }
  }
  return picked;
}
function pickAbsBonus(f) {
  const pool = poolFor('abs').filter(e => matchesEquip(e, f)).sort((a, b) => a.id < b.id ? -1 : 1);
  if (pool.length <= 3) return pool;
  const start = (D().rotation['abs-bonus'] || 0) % pool.length;
  D().rotation['abs-bonus'] = (start + 3) % pool.length;
  return [0, 1, 2].map(i => pool[(start + i) % pool.length]);
}
function pickSession(type, target, f) {
  let picked = pickMain(type, poolFor(type).filter(e => matchesEquip(e, f)), target);
  if (type !== 'abs') picked = picked.concat(pickAbsBonus(f).filter(e => !picked.includes(e)));
  return picked;
}
function newLogs(ex) {
  const n = parseSets(ex.sets);
  return Array.from({ length: n }, () => ex.logType === 'time' ? { t: parseSeconds(ex.reps), done: false } : { w: '', r: '', done: false });
}
function snapshot(ex) {
  return { exerciseId: ex.id, name: ex.name, muscle: ex.muscle, sets: ex.sets, reps: ex.reps, notes: ex.notes, group: ex.group, equipment: ex.equipment || '', logType: ex.logType || 'weight', done: false, logs: newLogs(ex) };
}
function inferType(list) {
  const has = g => list.some(e => e.group === g);
  if (has('fullbody') || (has('upper') && has('lower'))) return 'fullbody';
  if (has('upper')) return 'upper'; if (has('lower')) return 'lower'; if (has('abs')) return 'abs';
  return 'custom';
}
function createSession(k, type, ids, target, f, routineId) {
  let src, stored;
  if (type === 'custom') { src = ids.map(exById).filter(Boolean); stored = inferType(src); }
  else { src = byGroupOrder(pickSession(type, target, f)); stored = type; }
  if (!src.length) return null;
  const s = { id: uid(), type: stored, routineId: routineId || null, finished: false, createdAt: Date.now(), exercises: src.map(snapshot) };
  (D().sessions[k] ||= []).push(s);
  state.sessIdx[k] = D().sessions[k].length - 1;
  save();
  return s;
}
function addMore(k, s, count) {
  const have = s.exercises.map(e => e.exerciseId);
  const pool = (s.type === 'custom' ? D().exercises : poolFor(s.type)).filter(e => !have.includes(e.id));
  const extra = pickMain(s.type, pool, count);
  if (!extra.length) { toast('No quedan más ejercicios de este tipo.'); return; }
  s.exercises.push(...extra.map(snapshot));
  save(); render();
}

/* ================= estadísticas ================= */
const finishedDays = () => Object.keys(D().sessions).filter(k => sessionsOf(k).some(s => s.finished)).sort();
function weekStreak() {
  // semanas seguidas (hasta esta) cumpliendo la meta; la semana actual cuenta si ya la cumples
  const goal = D().settings.weeklyGoal || 3, days = finishedDays();
  const perWeek = {}; days.forEach(k => { const w = mondayOf(k); perWeek[w] = (perWeek[w] || 0) + 1; });
  let w = mondayOf(todayKey()), n = 0;
  if ((perWeek[w] || 0) >= goal) n++;
  w = shiftKey(w, -7);
  while ((perWeek[w] || 0) >= goal) { n++; w = shiftKey(w, -7); }
  return n;
}
const weekDone = () => { const m = mondayOf(todayKey()); return finishedDays().filter(k => k >= m && k <= shiftKey(m, 6)).length; };
function sessionStats(k, s) {
  let sets = 0, volume = 0, done = 0; const prs = [];
  s.exercises.forEach(e => {
    const ls = (e.logs || []).filter(l => l.done);
    if (e.done) done++;
    sets += ls.length;
    volume += ls.reduce((m, l) => m + num(l.w) * num(l.r), 0);
    const best = ls.reduce((m, l) => Math.max(m, num(l.w)), 0), before = prBefore(e.exerciseId, k);
    if (best > 0 && before > 0 && best > before) prs.push({ name: e.name, w: best, before });
  });
  const dur = s.startedAt && s.finishedAt ? s.finishedAt - s.startedAt : 0;
  return { sets, volume, done, total: s.exercises.length, prs, dur };
}

/* ================= interfaz: navegación y render ================= */
const view = () => $('#view');
function setTab(t) {
  state.tab = t;
  $$('.nav [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  render(); scrollTo({ top: 0 });
}
function render() {
  if (!D()) return;
  const v = view();
  v.innerHTML = state.tab === 'today' ? renderToday() : state.tab === 'calendar' ? renderCalendar() : state.tab === 'library' ? renderLibrary() : renderProgress();
  hydrate(v);
  afterRender();
}
let afterFns = [];
function afterRender() { const f = afterFns; afterFns = []; f.forEach(fn => fn()); }

/* ---------- Entreno (hoy) ---------- */
function curSession(k) {
  const list = sessionsOf(k);
  if (!list.length) return { s: null, i: -1 };
  let i = state.sessIdx[k];
  if (i == null || i >= list.length) { i = list.findIndex(s => !s.finished); if (i < 0) i = list.length - 1; }
  return { s: list[i], i };
}
function renderToday() {
  const k = state.day, rel = relDay(k), list = sessionsOf(k);
  const { s, i } = curSession(k);
  let h = `<div class="daynav">
    <button class="icon-btn" data-act="day" data-n="-1" aria-label="Día anterior">‹</button>
    <div class="mid"><b>${esc(rel || fmtHuman(k).split(',')[0])}</b><small>${esc(fmtHuman(k).split(', ')[1])}</small></div>
    <button class="icon-btn" data-act="day" data-n="1" aria-label="Día siguiente">›</button></div>`;
  if (k !== todayKey()) h += `<div style="text-align:center;margin:-6px 0 14px"><button class="pill" data-act="go-today">Volver a hoy</button></div>`;
  if (list.length > 1) h += `<div class="seg" style="margin-bottom:14px">${list.map((x, j) => `<button class="${j === i ? 'on' : ''}" data-act="sess-idx" data-i="${j}">${esc(LABEL[x.type])}${x.finished ? ' ✓' : ''}</button>`).join('')}</div>`;
  if (!s) return h + renderStart(k);
  if (s.finished) return h + renderFinished(k, s, i);
  return h + renderActive(k, s, i);
}
function renderStart(k) {
  const routines = D().routines;
  let h = `<div class="card fade" style="text-align:center;padding:26px 18px">
    <div style="font-size:40px">🏋️</div>
    <h1 class="title" style="margin-top:6px">${k === todayKey() ? '¿Entrenamos?' : 'Sin entreno'}</h1>
    <p class="sub" style="margin:6px 0 16px">Elige uno rápido o créalo a tu medida.</p>
    <button class="btn full" data-act="new-session">Crear entreno</button></div>`;
  h += `<div class="sec"><h2>Rápido</h2><small>~16 ejercicios</small></div><div class="quick">${['upper', 'lower', 'fullbody', 'abs'].map(t => `<button class="qbtn g-${t}" data-act="quick" data-type="${t}"><span class="gdot"></span><span><b>${LABEL[t]}</b><br><small>${poolFor(t).length} ejercicios en tu lista</small></span></button>`).join('')}</div>`;
  if (routines.length) h += `<div class="sec"><h2>Tus rutinas</h2><small>${routines.length}</small></div><div class="stack">${routines.map(r => routineCard(r, true)).join('')}</div>`;
  return h;
}
function renderActive(k, s, si) {
  const key = k + '|' + si, total = s.exercises.length, doneN = s.exercises.filter(e => e.done).length;
  const pending = s.exercises.filter(e => !e.done);
  let h = '';
  if (!pending.length) {
    h += `<div class="more-prompt fade"><p>🎉 ¡Todo hecho! ¿Añadimos más?</p><div class="chips" style="justify-content:center">${[2, 4, 6].map(n => `<button class="chip" data-act="more" data-n="${n}">+${n}</button>`).join('')}</div>
      <button class="btn full" style="margin-top:14px" data-act="finish">👑 Terminar entreno</button></div>`;
  }
  const full = !!state.fullView[key] || !pending.length;
  if (!full) {
    let fid = state.focusId[key];
    if (!pending.some(e => e.exerciseId === fid)) fid = pending[0].exerciseId;
    state.focusId[key] = fid;
    const pi = pending.findIndex(e => e.exerciseId === fid);
    h += focusCard(k, s, pending, pi, doneN, total);
    const next = pending.slice(pi + 1, pi + 3);
    if (next.length) h += `<div class="upnext">${next.map(e => { const ex = exById(e.exerciseId) || e; return `<button data-act="focus" data-id="${esc(e.exerciseId)}">${thumb(ex, 'sm')}<span class="grow"><small>Después</small><b>${esc(e.name)}</b></span>${ICON_CHEV}</button>`; }).join('')}</div>`;
  }
  h += `<div class="toolbar"><span class="segbar g-${s.type}" style="--c:var(--${s.type === 'custom' ? 'custom' : s.type})">${s.exercises.map(e => `<i class="${e.done ? 'on' : ''}"></i>`).join('')}</span><span class="num" style="font-weight:700;font-size:14px">${doneN}/${total}</span>
    ${pending.length ? `<button class="btn sm light" data-act="toggle-full">${full ? 'Vista enfocada' : 'Ver todos'}</button>` : ''}</div>`;
  if (full) h += sessList(k, s, s.exercises, true);
  else {
    const done = s.exercises.filter(e => e.done);
    if (done.length) {
      const open = !!state.showDone[key];
      h += `<button class="sec" style="width:100%;margin-top:18px" data-act="toggle-done"><h2 style="font-size:16px">Hechos (${done.length})</h2><small>${open ? 'Ocultar' : 'Mostrar'}</small></button>`;
      if (open) h += sessList(k, s, done, false);
    }
  }
  h += `<div class="btns">${doneN && pending.length ? `<button class="btn line" data-act="finish">Terminar ya</button>` : ''}<button class="btn danger" data-act="del-session" data-i="${si}">Eliminar entreno</button></div>`;
  if (!full) afterFns.push(() => bindSwipe(k, s, pending));
  return h;
}
function focusCard(k, s, pending, pi, doneN, total) {
  const e = pending[pi], ex = exById(e.exerciseId) || e;
  const m = mediaTag(ex.photo, ex.name, null, ex.isVideo, true);
  const last = lastBefore(e.exerciseId, k), pr = prBefore(e.exerciseId, k);
  const pos = Math.min(total, doneN + pi + 1);
  let h = `<article class="focus fade g-${e.group}" id="focusCard">
    <div class="f-media${m ? ' has' : ''}" ${m ? `data-act="lightbox" data-id="${esc(e.exerciseId)}"` : ''}>${m || esc(initials(e.name))}<span class="f-count num">${pos}/${total}</span></div>
    <div class="f-body">
      <div class="f-kick"><span class="gdot"></span>${esc(GROUP_NAME[e.group] || '')}${e.muscle ? ' · ' + esc(e.muscle) : ''}</div>
      <h2 class="f-name">${esc(e.name)}</h2>
      <div class="f-target"><span>${esc(e.sets)} × ${esc(e.reps)}</span>${e.equipment && EQUIP[e.equipment] ? `<span>${EQUIP[e.equipment]}</span>` : ''}</div>
      ${e.notes ? `<p class="f-note">${esc(e.notes)}</p>` : ''}
      ${last ? `<div class="f-last"><span>Última vez <b>${fmtShort(last.date)}</b>: ${esc(setsText(last.sets, e.logType))}</span>${pr && e.logType === 'weight' ? `<span class="pr">🏆 ${fmtKg(pr)} kg</span>` : ''}</div>` : ''}
      ${setsHtml(k, s, e)}
      <div class="f-actions">
        <button class="icon" data-act="focus-step" data-n="-1" ${pi === 0 ? 'disabled' : ''} aria-label="Anterior">‹</button>
        <button class="done-btn" data-act="ex-done" data-id="${esc(e.exerciseId)}">✓ Hecho</button>
        <button class="icon" data-act="focus-step" data-n="1" ${pi >= pending.length - 1 ? 'disabled' : ''} aria-label="Siguiente">›</button>
      </div>
    </div></article>`;
  return h;
}
function setsHtml(k, s, e) {
  const last = lastBefore(e.exerciseId, k);
  const id = esc(e.exerciseId), sid = esc(s.id);
  if (!e.logs || !e.logs.length) e.logs = newLogs(e);
  if (e.logType !== 'time') {
    // una fila de ticks, uno por ronda
    const ticks = e.logs.map((l, i) => `<button class="tick${l.done ? ' done' : ''}" data-act="set-check" data-sid="${sid}" data-id="${id}" data-i="${i}" aria-label="Ronda ${i + 1}${l.done ? ' hecha' : ''}">${l.done ? '✓' : i + 1}</button>`).join('');
    return `<div class="sets"><span class="lbl" style="margin:0">Rondas${e.reps ? ' · ' + esc(e.reps) + (e.logType === 'time' ? '' : ' reps') : ''}</span><div class="ticks">${ticks}<button class="tick add" data-act="set-add" data-sid="${sid}" data-id="${id}" aria-label="Añadir ronda">+</button>${e.logs.length > 1 ? `<button class="tick add" data-act="set-del" data-sid="${sid}" data-id="${id}" aria-label="Quitar ronda">−</button>` : ''}</div></div>`;
  }
  const rows = e.logs.map((l, i) => {
    const ref = last && (last.sets[i] || last.sets[last.sets.length - 1]);
    const cls = `set ${e.logType}${l.done ? ' done' : ''}`;
    const chk = `<button class="set-c" data-act="set-check" data-sid="${sid}" data-id="${id}" data-i="${i}" aria-label="Serie ${i + 1} hecha">✓</button>`;
    if (e.logType === 'time') {
      const run = timer && timer.kind === 'work' && timer.sid === s.id && timer.id === e.exerciseId && timer.i === i;
      return `<div class="${cls}"><span class="set-n">${i + 1}</span><button class="set-t${run ? ' run' : ''}" data-act="set-timer" data-sid="${sid}" data-id="${id}" data-i="${i}">${run ? '■ Parar' : '▶ ' + fmtClock(l.t || parseSeconds(e.reps))}</button>${chk}</div>`;
    }
    if (e.logType === 'none') return `<div class="${cls}"><span class="set-n">${i + 1}</span><span class="set-lbl">Serie ${i + 1}${e.reps ? ' · ' + esc(e.reps) : ''}</span>${chk}</div>`;
    const phW = ref && num(ref.w) ? fmtKg(num(ref.w)) : 'kg', phR = (ref && ref.r) || repsLow(e.reps) || 'reps';
    return `<div class="${cls}"><span class="set-n">${i + 1}</span>
      <label class="set-f"><input inputmode="decimal" enterkeyhint="next" data-inp="w" data-sid="${sid}" data-id="${id}" data-i="${i}" value="${esc(l.w)}" placeholder="${esc(phW)}" aria-label="Peso serie ${i + 1}"><span>kg</span></label>
      <label class="set-f"><input inputmode="numeric" enterkeyhint="done" data-inp="r" data-sid="${sid}" data-id="${id}" data-i="${i}" value="${esc(l.r)}" placeholder="${esc(phR)}" aria-label="Repeticiones serie ${i + 1}"><span>rep</span></label>${chk}</div>`;
  }).join('');
  return `<div class="sets">${rows}<div class="row"><button class="set-add" data-act="set-add" data-sid="${sid}" data-id="${id}">+ Serie</button>${e.logs.length > 1 ? `<button class="set-add" data-act="set-del" data-sid="${sid}" data-id="${id}">− Quitar</button>` : ''}</div></div>`;
}
function sessList(k, s, items, drag) {
  return `<div class="sess-list" data-list="${esc(s.id)}">${items.map(e => {
    const ex = exById(e.exerciseId) || e, logs = (e.logs || []).filter(l => l.done);
    return `<div class="srow${e.done ? ' done' : ''}" data-row="${esc(e.exerciseId)}">
      <button class="chk" data-act="row-check" data-id="${esc(e.exerciseId)}" aria-label="Marcar hecho">✓</button>
      ${thumb(ex, 'sm')}
      <button class="ex-m" style="text-align:left" data-act="row-open" data-id="${esc(e.exerciseId)}"><div class="ex-n">${esc(e.name)}</div><div class="logs">${logs.length ? esc(setsText(logs, e.logType)) : esc(`${e.muscle ? e.muscle + ' · ' : ''}${e.sets}×${e.reps}`)}</div></button>
      ${drag ? '<span class="handle" aria-label="Arrastra para ordenar">☰</span>' : ''}</div>`;
  }).join('')}</div>`;
}
function renderFinished(k, s, si) {
  const st = sessionStats(k, s);
  let h = `<div class="finish fade"><div class="crown">👑</div><h2>Entreno completado</h2><p class="sub">${esc(LABEL[s.type])}${s.routineId && D().routines.find(r => r.id === s.routineId) ? ' · ' + esc(D().routines.find(r => r.id === s.routineId).name) : ''}</p>
    <div class="kpis"><div><small>Duración</small><b>${st.dur ? fmtDur(st.dur) : '—'}</b></div><div><small>Ejercicios</small><b>${st.done}/${st.total}</b></div>
    <div><small>Series</small><b>${st.sets}</b></div><div><small>Volumen</small><b>${st.volume ? fmtKg(Math.round(st.volume)) + ' kg' : '—'}</b></div></div>
    ${st.prs.length ? `<div class="prs">${st.prs.map(p => `<div>🏆 ${esc(p.name)}<b>${fmtKg(p.w)} kg</b></div>`).join('')}</div>` : ''}
    <p class="note" style="margin-top:14px">Esta semana: ${weekDone()} de ${D().settings.weeklyGoal} entrenos.</p></div>`;
  h += `<div class="sec"><h2>Lo que hiciste</h2></div>` + sessList(k, s, s.exercises, false);
  h += `<div class="btns"><button class="btn light" data-act="reopen">Reabrir</button><button class="btn light" data-act="new-session">+ Otro entreno</button></div>
    <div class="btns" style="margin-top:10px"><button class="btn danger" data-act="del-session" data-i="${si}">Eliminar entreno</button></div>`;
  return h;
}
function routineCard(r, startBtn) {
  const exs = r.exerciseIds.map(exById).filter(Boolean), t = inferType(exs);
  return `<div class="card routine"><div class="row"><div class="grow"><h3>${esc(r.name || 'Sin nombre')}</h3><p class="sub">${exs.length} ejercicios · ${esc(LABEL[t] || 'Mixto')}</p></div>
    <div class="stackthumbs">${exs.slice(0, 4).map(e => thumb(e)).join('')}</div></div>
    <div class="btns" style="margin-top:12px"><button class="btn sm" data-act="start-routine" data-id="${esc(r.id)}">▶ Empezar</button>${startBtn ? '' : `<button class="btn sm light" data-act="edit-routine" data-id="${esc(r.id)}">Editar</button>`}</div></div>`;
}

/* ---------- Calendario ---------- */
function ringSvg(frac, size = 38) {
  const r = (size - 6) / 2, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac));
  return `<svg width="${size}" height="${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--line)" stroke-width="5"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--gold)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c * f} ${c}"/></svg>`;
}
function renderCalendar() {
  const y = state.calY, m = state.calM, goal = D().settings.weeklyGoal, wd = weekDone();
  const monthKey = `${y}-${pad2(m + 1)}`, monthN = finishedDays().filter(k => k.startsWith(monthKey)).length;
  let h = `<div class="stats3">
    <div class="stat"><small>Esta semana</small><div class="ring">${ringSvg(wd / goal)}<b>${wd}<em>/${goal}</em></b></div></div>
    <div class="stat"><small>Racha</small><b>${weekStreak()}<em> sem</em></b><small>con meta</small></div>
    <div class="stat"><small>En ${MONTHS[m]}</small><b>${monthN}</b><small>entrenos</small></div></div>`;
  h += `<div class="cal-h"><button class="icon-btn" data-act="cal" data-n="-1" aria-label="Mes anterior">‹</button><h2>${MONTHS[m]} ${y}</h2><button class="icon-btn" data-act="cal" data-n="1" aria-label="Mes siguiente">›</button></div>
    <div class="wk">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(d => `<span>${d}</span>`).join('')}</div><div class="cal">`;
  const first = new Date(y, m, 1), start = (first.getDay() + 6) % 7, dim = new Date(y, m + 1, 0).getDate();
  const cells = Math.ceil((start + dim) / 7) * 7, t = todayKey();
  for (let i = 0; i < cells; i++) {
    const d = new Date(y, m, i - start + 1), k = dateKey(d), out = d.getMonth() !== m, list = sessionsOf(k);
    const won = list.length && list.every(s => s.finished);
    h += `<button class="day${out ? ' out' : ''}${k === t ? ' today' : ''}${won ? ' won' : ''}" data-act="cal-day" data-k="${k}" aria-label="${fmtHuman(k)}${list.length ? ', ' + list.length + ' entreno' : ''}"><span class="d">${d.getDate()}</span>${won ? '<span class="crown">👑</span>' : ''}
      <span class="bars">${list.map(s => `<i class="g-${s.type}${s.finished ? '' : ' open'}"></i>`).join('')}</span></button>`;
  }
  h += `</div><div class="legend">${['upper', 'lower', 'fullbody', 'abs'].map(g => `<span class="g-${g}"><i class="gdot"></i>${LABEL[g]}</span>`).join('')}<span>👑 completado</span></div>`;
  return h;
}
function openDaySheet(k) {
  const list = sessionsOf(k);
  const body = (list.length ? list.map((s, i) => {
    const st = sessionStats(k, s);
    return `<div class="card" style="box-shadow:none"><div class="row"><span class="tag g-${s.type}">${esc(LABEL[s.type])}</span><span class="grow"></span><span class="sub">${s.finished ? '👑 Completado' : `${st.done}/${st.total} hechos`}</span></div>
      <p class="note" style="margin:10px 0 0">${s.exercises.slice(0, 6).map(e => esc(e.name)).join(' · ')}${s.exercises.length > 6 ? ' …' : ''}</p>
      ${st.dur ? `<p class="note">Duración ${fmtDur(st.dur)}${st.volume ? ' · ' + fmtKg(Math.round(st.volume)) + ' kg' : ''}</p>` : ''}
      <div class="btns"><button class="btn sm" data-act="open-day" data-k="${k}" data-i="${i}">Abrir</button></div></div>`;
  }).join('') : `<p class="empty">No hay entreno este día.</p>`) + `<button class="btn full ${list.length ? 'light' : ''}" style="margin-top:14px" data-act="new-session" data-k="${k}">${list.length ? '+ Añadir otro entreno' : 'Crear entreno'}</button>`;
  openSheet(fmtHuman(k), body);
}

/* ---------- Ejercicios y rutinas ---------- */
function renderLibrary() {
  let h = `<div class="row" style="margin-bottom:14px"><h1 class="title grow">${state.libTab === 'exercises' ? 'Ejercicios' : 'Rutinas'}</h1><button class="btn sm" data-act="${state.libTab === 'exercises' ? 'new-ex' : 'new-routine'}">+ Añadir</button></div>
    <div class="seg" style="margin-bottom:14px"><button class="${state.libTab === 'exercises' ? 'on' : ''}" data-act="lib-tab" data-t="exercises">Ejercicios · ${D().exercises.length}</button><button class="${state.libTab === 'routines' ? 'on' : ''}" data-act="lib-tab" data-t="routines">Rutinas · ${D().routines.length}</button></div>`;
  if (state.libTab === 'routines') {
    if (!D().routines.length) return h + `<div class="card empty"><b>Aún no tienes rutinas</b>Guarda tus combinaciones favoritas para empezarlas con un toque.</div>`;
    return h + `<div class="stack">${D().routines.map(r => routineCard(r, false)).join('')}</div>`;
  }
  h += `<label class="search">${ICON_SEARCH}<input class="inp" id="libQ" type="search" placeholder="Buscar ejercicio o músculo" value="${esc(state.libQ)}" autocomplete="off"></label>
    <div class="chips scroll" style="margin-top:12px">${['all', ...GROUPS].map(g => `<button class="chip${state.libGroup === g ? ' on' : ''} g-${g}" data-act="lib-group" data-g="${g}">${g === 'all' ? 'Todos' : `<i class="gdot"></i>${LABEL[g]}`}</button>`).join('')}</div>
    <div id="libList">${libList()}</div>`;
  return h;
}
function libList() {
  const q = state.libQ.trim().toLowerCase();
  let h = '';
  GROUPS.forEach(g => {
    if (state.libGroup !== 'all' && state.libGroup !== g) return;
    const items = D().exercises.filter(e => e.group === g && (!q || (e.name + ' ' + (e.muscle || '')).toLowerCase().includes(q)));
    if (!items.length) return;
    h += `<div class="grp-h g-${g}"><i class="gdot"></i>${GROUP_NAME[g]} <small>${items.length}</small></div><div class="ex-list">`;
    h += items.map(e => {
      const pr = prAll(e.id), times = (history()[e.id] || []).length;
      const sub = [e.muscle, `${e.sets} × ${e.reps}`, e.equipment && EQUIP[e.equipment]].filter(Boolean).join(' · ');
      return `<button class="ex" data-act="edit-ex" data-id="${esc(e.id)}">${thumb(e)}<div class="ex-m"><div class="ex-n">${esc(e.name)}</div><div class="ex-s">${esc(sub)}</div>${pr || times ? `<div class="ex-pr">${pr ? `🏆 ${fmtKg(pr)} kg · ` : ''}${times} ${times === 1 ? 'vez' : 'veces'}</div>` : ''}</div>${ICON_CHEV}</button>`;
    }).join('') + '</div>';
  });
  return h || `<div class="card empty" style="margin-top:14px"><b>Nada por aquí</b>${q ? 'Prueba con otra búsqueda.' : 'Añade tu primer ejercicio.'}</div>`;
}

/* ---------- Progreso ---------- */
function renderProgress() {
  const days = finishedDays(), goal = D().settings.weeklyGoal;
  const all = []; Object.keys(D().sessions).forEach(k => sessionsOf(k).forEach(s => s.finished && all.push({ k, s })));
  const durs = all.map(o => o.s.finishedAt && o.s.startedAt ? o.s.finishedAt - o.s.startedAt : 0).filter(d => d > 0 && d < 5 * 3600e3);
  const avg = durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : 0;
  const m30 = shiftKey(todayKey(), -29), last30 = days.filter(k => k >= m30).length;
  let h = `<h1 class="title" style="margin-bottom:14px">Progreso</h1>
    <div class="kpis" style="margin-top:0">
      <div class="stat"><small>Entrenos en total</small><b>${all.length}</b></div>
      <div class="stat"><small>Últimos 30 días</small><b>${last30}</b></div>
      <div class="stat"><small>Racha de semanas</small><b>${weekStreak()}</b></div>
      <div class="stat"><small>Duración media</small><b>${avg ? fmtDur(avg) : '—'}</b></div></div>`;
  // entrenos por semana (12 semanas)
  const weeks = []; let w = shiftKey(mondayOf(todayKey()), -77);
  for (let i = 0; i < 12; i++) { const end = shiftKey(w, 6); weeks.push({ w, n: days.filter(k => k >= w && k <= end).length }); w = shiftKey(w, 7); }
  h += `<div class="sec"><h2>Entrenos por semana</h2><small>Meta: ${goal}</small></div><div class="card">${weekChart(weeks, goal)}</div>`;
  // mezcla por tipo
  const mix = { upper: 0, lower: 0, fullbody: 0, abs: 0 }; all.forEach(o => { if (mix[o.s.type] != null) mix[o.s.type]++; });
  const tot = Object.values(mix).reduce((a, b) => a + b, 0);
  if (tot) h += `<div class="sec"><h2>Qué entrenas</h2><small>${tot} ${tot === 1 ? 'entreno' : 'entrenos'}</small></div><div class="card"><div class="mixbar">${GROUPS.filter(g => mix[g]).map(g => `<i class="g-${g}" style="flex:${mix[g]}" data-tip="${LABEL[g]}: ${mix[g]} (${Math.round(mix[g] / tot * 100)}%)"></i>`).join('')}</div>
    <div class="mixlegend">${GROUPS.map(g => `<span class="g-${g}"><i class="gdot"></i>${LABEL[g]}<b>${Math.round(mix[g] / tot * 100)}%</b></span>`).join('')}</div></div>`;
  // récords
  const hist = history();
  const recs = D().exercises.map(e => { const hs = (hist[e.id] || []).filter(x => x.best > 0); if (!hs.length) return null; const best = Math.max(...hs.map(x => x.best)); const when = hs.find(x => x.best === best).date; const first = hs[0].best; return { e, best, when, gain: best - first, n: hs.length }; }).filter(Boolean).sort((a, b) => b.when.localeCompare(a.when));
  h += `<div class="sec"><h2>Récords</h2><small>toca para ver la evolución</small></div>`;
  h += recs.length ? `<div class="ex-list">${recs.slice(0, 12).map(r => `<button class="ex" data-act="edit-ex" data-id="${esc(r.e.id)}">${thumb(r.e, 'sm')}<div class="ex-m"><div class="ex-n">${esc(r.e.name)}</div><div class="ex-s">${fmtShort(r.when)}${r.gain > 0 ? ` · +${fmtKg(r.gain)} kg desde el inicio` : ''}</div></div><b class="num" style="color:var(--gold)">${fmtKg(r.best)} kg</b></button>`).join('')}</div>`
    : `<div class="card empty"><b>Aún sin récords</b>Apunta el peso de cada serie en el entreno y aquí verás cómo subes.</div>`;
  // más entrenados
  const counts = D().exercises.map(e => ({ e, n: (hist[e.id] || []).length })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 5);
  if (counts.length) h += `<div class="sec"><h2>Tus básicos</h2><small>más repetidos</small></div><div class="ex-list">${counts.map(c => `<div class="ex">${thumb(c.e, 'sm')}<div class="ex-m"><div class="ex-n">${esc(c.e.name)}</div></div><b class="num">${c.n}×</b></div>`).join('')}</div>`;
  return h;
}
function weekChart(weeks, goal) {
  const W = 340, H = 150, padL = 22, padB = 22, max = Math.max(goal + 1, ...weeks.map(x => x.n)), bw = (W - padL) / weeks.length;
  const y = v => (H - padB) - v / max * (H - padB - 8);
  let s = `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Entrenos por semana, últimas 12 semanas">`;
  for (let v = 0; v <= max; v += Math.max(1, Math.ceil(max / 4))) s += `<line class="grid" x1="${padL}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${padL - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  weeks.forEach((wk, i) => {
    const x = padL + i * bw + bw * 0.22, w = bw * 0.56, top = y(wk.n), met = wk.n >= goal;
    if (wk.n) s += `<path d="M${x} ${H - padB} V${top + 4} q0 -4 4 -4 h${w - 8} q4 0 4 4 V${H - padB} Z" fill="${met ? 'var(--gold)' : 'var(--ink)'}" opacity="${met ? 1 : .8}"/>`;
    s += `<rect x="${padL + i * bw}" y="0" width="${bw}" height="${H - padB}" fill="transparent" data-tip="Semana del ${fmtShort(wk.w)}: ${wk.n} ${wk.n === 1 ? 'entreno' : 'entrenos'}"/>`;
    if (i % 3 === 0 || i === weeks.length - 1) s += `<text class="axis" x="${padL + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${i === weeks.length - 1 ? 'esta' : fmtShort(wk.w)}</text>`;
  });
  s += `<line x1="${padL}" x2="${W}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--gold)" stroke-width="1.5" stroke-dasharray="4 4"/>`;
  return s + `</svg></div><p class="note" style="margin-top:8px">En dorado, las semanas en que cumpliste tu meta (línea discontinua).</p>`;
}
function lineChart(points) {
  // points: [{date, v}] — un solo dato: sin leyenda, etiqueta solo en el último punto
  const W = 340, H = 140, padL = 30, padB = 20, padT = 14;
  const vs = points.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const min = Math.max(0, lo - span * 0.2), max = hi + span * 0.2;
  const x = i => padL + (points.length === 1 ? (W - padL) / 2 : i / (points.length - 1) * (W - padL - 8));
  const y = v => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
  let s = `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Peso máximo por entreno">`;
  [min, (min + max) / 2, max].forEach(v => { s += `<line class="grid" x1="${padL}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${padL - 6}" y="${y(v) + 4}" text-anchor="end">${fmtKg(Math.round(v))}</text>`; });
  s += `<path d="${points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.v)}`).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  points.forEach((p, i) => { s += `<circle cx="${x(i)}" cy="${y(p.v)}" r="4.5" fill="var(--ink)" stroke="var(--card)" stroke-width="2"/><circle cx="${x(i)}" cy="${y(p.v)}" r="16" fill="transparent" data-tip="${fmtShort(p.date)}: ${fmtKg(p.v)} kg"/>`; });
  const lp = points[points.length - 1];
  s += `<text class="axis" x="${x(points.length - 1)}" y="${y(lp.v) - 10}" text-anchor="end" style="fill:var(--ink);font-weight:700">${fmtKg(lp.v)} kg</text>`;
  s += `<text class="axis" x="${padL}" y="${H - 4}">${fmtShort(points[0].date)}</text><text class="axis" x="${W}" y="${H - 4}" text-anchor="end">${fmtShort(lp.date)}</text>`;
  return s + '</svg></div>';
}

/* ================= hojas (formularios) ================= */
let sheetClose = null;
function openSheet(title, html, onMount, onClose) {
  $('#sheetTitle').textContent = title;
  const b = $('#sheetBody'); b.innerHTML = html; b.scrollTop = 0;
  sheetClose = onClose || null;
  $('#scrim').classList.add('on'); $('#sheet').classList.add('on');
  hydrate(b);
  onMount && onMount(b);
}
function closeSheet() {
  $('#scrim').classList.remove('on'); $('#sheet').classList.remove('on');
  const f = sheetClose; sheetClose = null; f && f();
}
$('#scrim').addEventListener('click', closeSheet);

/* ---------- nuevo entreno ---------- */
function openNewSession(k) {
  const f = { k: k || state.day, mode: null, type: null, count: 16, equip: [], routineId: null, picked: [] };
  const paint = () => {
    const rs = D().routines.filter(r => { const e = r.exerciseIds.map(exById).filter(Boolean); return e.length && e.every(x => matchesEquip(x, f.equip)); });
    let h = `<div class="field"><label for="nsDate">Fecha</label><input class="inp" id="nsDate" type="date" value="${f.k}"></div>
      <div class="field"><span class="lbl">Material que tienes (opcional)</span><div class="chips">${Object.keys(EQUIP).map(q => `<button class="chip${f.equip.includes(q) ? ' on' : ''}" data-ns="equip" data-v="${q}">${EQUIP[q]}</button>`).join('')}</div></div>
      <div class="field"><span class="lbl">¿Cómo lo creamos?</span><div class="opts">
        <button class="opt${f.mode === 'random' ? ' on' : ''}" data-ns="mode" data-v="random"><b>🎲 Aleatorio</b><small>Rota por músculo</small></button>
        <button class="opt${f.mode === 'routine' ? ' on' : ''}" data-ns="mode" data-v="routine"><b>📋 Rutina</b><small>De tus guardadas</small></button>
        <button class="opt${f.mode === 'pick' ? ' on' : ''}" data-ns="mode" data-v="pick"><b>✍️ A mano</b><small>Eliges tú</small></button></div></div>`;
    if (f.mode === 'random') {
      h += `<div class="field"><span class="lbl">Tipo</span><div class="opts four">${GROUPS.map(g => `<button class="opt g-${g}${f.type === g ? ' on' : ''}" data-ns="type" data-v="${g}"><b><i class="gdot"></i>${LABEL[g]}</b><small>${poolFor(g).filter(e => matchesEquip(e, f.equip)).length} disponibles</small></button>`).join('')}</div></div>
        <div class="field"><span class="lbl">Duración</span><div class="opts">${[[12, 'Corto'], [16, 'Medio'], [20, 'Largo']].map(([n, l]) => `<button class="opt${f.count === n ? ' on' : ''}" data-ns="count" data-v="${n}"><b>${l}</b><small>~${n} ejercicios</small></button>`).join('')}</div></div>`;
    } else if (f.mode === 'routine') {
      h += `<div class="field"><span class="lbl">Tus rutinas</span>${rs.length ? `<div class="opts two">${rs.map(r => `<button class="opt${f.routineId === r.id ? ' on' : ''}" data-ns="routine" data-v="${esc(r.id)}"><b>${esc(r.name)}</b><small>${r.exerciseIds.length} ejercicios</small></button>`).join('')}</div>` : `<p class="note">No tienes rutinas${f.equip.length ? ' con ese material' : ''}. Elige “A mano” y guárdala con un nombre.</p>`}</div>`;
    } else if (f.mode === 'pick') {
      h += `<div class="field"><label for="nsName">Guardar como rutina (opcional)</label><input class="inp" id="nsName" placeholder="Ej. Rutina de viernes"></div>
        <div class="field"><span class="lbl">Ejercicios (${f.picked.length} elegidos)</span>${checksHtml(f.picked, f.equip)}</div>`;
    }
    h += `<p class="note" id="nsHint" style="color:var(--neg);min-height:18px"></p><button class="btn full" data-ns="go">Crear y empezar</button>`;
    const nameVal = $('#nsName') ? $('#nsName').value : '';
    openSheet('Nuevo entreno', h, b => {
      if ($('#nsName')) $('#nsName').value = nameVal;
      $('#nsDate').onchange = e => { f.k = e.target.value; };
      $$('[data-ns]', b).forEach(el => el.onclick = () => {
        const a = el.dataset.ns, v = el.dataset.v;
        if (a === 'equip') { f.equip = f.equip.includes(v) ? f.equip.filter(x => x !== v) : [...f.equip, v]; paint(); }
        else if (a === 'mode') { f.mode = v; if (v === 'pick' && !f.picked.length) f.picked = []; paint(); }
        else if (a === 'type') { f.type = v; paint(); }
        else if (a === 'count') { f.count = +v; paint(); }
        else if (a === 'routine') { f.routineId = v; paint(); }
        else if (a === 'go') go();
      });
      $$('input[data-pick]', b).forEach(cb => cb.onchange = () => { f.picked = cb.checked ? [...f.picked, cb.value] : f.picked.filter(x => x !== cb.value); const l = b.querySelector('.field:last-of-type .lbl'); if (l) l.textContent = `Ejercicios (${f.picked.length} elegidos)`; });
    });
  };
  const hint = t => { $('#nsHint').textContent = t; };
  const go = () => {
    if (!f.k) return hint('Elige una fecha.');
    let s = null;
    if (f.mode === 'random') {
      if (!f.type) return hint('Elige el tipo de entreno.');
      if (!poolFor(f.type).filter(e => matchesEquip(e, f.equip)).length) return hint('No hay ejercicios de ese tipo con ese material.');
      s = createSession(f.k, f.type, [], f.count, f.equip);
    } else if (f.mode === 'routine') {
      const r = D().routines.find(x => x.id === f.routineId); if (!r) return hint('Elige una rutina.');
      s = createSession(f.k, 'custom', r.exerciseIds, null, null, r.id);
    } else if (f.mode === 'pick') {
      if (!f.picked.length) return hint('Elige al menos un ejercicio.');
      const name = $('#nsName').value.trim(); let rid = null;
      if (name) { rid = uid(); D().routines.push({ id: rid, name, exerciseIds: f.picked.slice() }); }
      s = createSession(f.k, 'custom', f.picked, null, null, rid);
    } else return hint('Elige cómo lo creamos.');
    if (!s) return hint('No se pudo crear: no hay ejercicios.');
    closeSheet(); state.day = f.k; setTab('today'); toast('¡A darle! 💪');
  };
  paint();
}
function checksHtml(picked, equip) {
  let h = '<div class="checks">';
  GROUPS.forEach(g => {
    const items = D().exercises.filter(e => e.group === g && matchesEquip(e, equip));
    if (!items.length) return;
    h += `<div class="ttl">${GROUP_NAME[g]}</div>` + items.map(e => `<label>${thumb(e, 'sm')}<span class="grow"><b style="font-weight:600">${esc(e.name)}</b><br><small class="muted">${esc(e.muscle || LABEL[g])}</small></span><input type="checkbox" data-pick value="${esc(e.id)}"${picked.includes(e.id) ? ' checked' : ''}></label>`).join('');
  });
  return h + '</div>';
}
function quickStart(type) {
  const s = createSession(state.day, type, [], 16, []);
  if (!s) { toast('No tienes ejercicios de ese tipo todavía.'); return; }
  render(); toast('¡A darle! 💪');
}
function startRoutine(id) {
  const r = D().routines.find(x => x.id === id); if (!r) return;
  const k = state.tab === 'today' ? state.day : todayKey();
  const s = createSession(k, 'custom', r.exerciseIds, null, null, r.id);
  if (!s) { toast('Esta rutina no tiene ejercicios.'); return; }
  closeSheet(); state.day = k; setTab('today'); toast(`${r.name}: ¡a darle! 💪`);
}

/* ---------- ejercicio (detalle + edición) ---------- */
function openExercise(id) {
  const ex = id ? exById(id) : null;
  const f = ex ? { ...ex, photoPos: { ...(ex.photoPos || { x: 50, y: 50 }) } } : { id: null, group: state.libGroup !== 'all' ? state.libGroup : 'upper', name: '', muscle: '', sets: '3', reps: '10', notes: '', photo: null, photoPos: { x: 50, y: 50 }, isVideo: false, equipment: '', logType: 'weight' };
  let pendingBlob = null;
  const muscles = [...new Set(D().exercises.map(e => e.muscle).filter(Boolean))].sort();
  const hs = ex ? (history()[ex.id] || []) : [];
  const pts = hs.filter(h => h.best > 0).map(h => ({ date: h.date, v: h.best }));
  const preview = () => {
    const src = pendingBlob ? pendingBlob.url : f.photo;
    const m = src && mediaTag(src, f.name, f.photoPos, f.isVideo);
    return `<div class="photo-prev${m ? ' has' : ''}" id="phPrev">${m || esc(initials(f.name))}</div>`;
  };
  let h = '';
  if (ex && hs.length) {
    const last = hs[hs.length - 1];
    h += `<div class="kpis" style="margin:0 0 14px"><div class="stat"><small>Récord</small><b>${prAll(ex.id) ? fmtKg(prAll(ex.id)) + ' kg' : '—'}</b></div><div class="stat"><small>Veces</small><b>${hs.length}</b></div></div>
      ${pts.length >= 2 ? `<div class="card" style="margin-bottom:14px"><span class="lbl">Peso máximo por entreno</span>${lineChart(pts.slice(-20))}</div>` : ''}
      <div class="card" style="margin-bottom:18px"><span class="lbl">Historial</span>${hs.slice(-6).reverse().map(x => `<div class="list-row"><span class="grow">${fmtShort(x.date)}</span><span class="sub">${esc(setsText(x.sets, x.logType) || 'hecho')}</span></div>`).join('')}</div>`;
  }
  h += `<div class="field"><span class="lbl">Foto o vídeo</span><div class="photo-pick"><div id="phWrap">${preview()}</div><div class="stack grow">
      <button class="btn sm light full" id="phPick">${f.photo ? 'Cambiar' : 'Elegir foto o vídeo'}</button>
      <button class="btn sm danger full" id="phDel" ${f.photo ? '' : 'hidden'}>Quitar</button>
      <p class="note" id="phHint">${f.photo && !f.isVideo ? 'Arrastra la foto para encuadrarla.' : ''}</p></div></div></div>
    <div class="field"><label for="exName">Nombre</label><input class="inp" id="exName" value="${esc(f.name)}" placeholder="Ej. Remo con mancuernas"></div>
    <div class="field"><span class="lbl">Grupo</span><div class="chips">${GROUPS.map(g => `<button class="chip g-${g}${f.group === g ? ' on' : ''}" data-ef="group" data-v="${g}"><i class="gdot"></i>${LABEL[g]}</button>`).join('')}</div></div>
    <div class="field"><label for="exMuscle">Músculo</label><input class="inp" id="exMuscle" list="muscleList" value="${esc(f.muscle)}" placeholder="Ej. Espalda"><datalist id="muscleList">${muscles.map(m => `<option value="${esc(m)}">`).join('')}</datalist></div>
    <div class="field"><span class="lbl">Material</span><div class="chips"><button class="chip${!f.equipment ? ' on' : ''}" data-ef="equipment" data-v="">Sin material</button>${Object.keys(EQUIP).map(q => `<button class="chip${f.equipment === q ? ' on' : ''}" data-ef="equipment" data-v="${q}">${EQUIP[q]}</button>`).join('')}</div></div>
    <div class="field"><span class="lbl">Se apunta por</span><div class="seg">${Object.keys(LOGTYPE).map(t => `<button class="${f.logType === t ? 'on' : ''}" data-ef="logType" data-v="${t}">${LOGTYPE[t]}</button>`).join('')}</div></div>
    <div class="grid2"><div class="field"><label for="exSets">Series</label><input class="inp" id="exSets" inputmode="numeric" value="${esc(f.sets)}"></div>
      <div class="field"><label for="exReps" id="exRepsL">${f.logType === 'time' ? 'Duración' : 'Repeticiones'}</label><input class="inp" id="exReps" value="${esc(f.reps)}" placeholder="${f.logType === 'time' ? '30 seg' : '8-10'}"></div></div>
    <div class="field"><label for="exNotes">Notas</label><textarea class="inp" id="exNotes" placeholder="Técnica, variantes, recordatorios">${esc(f.notes)}</textarea></div>
    <p class="note" id="exHint" style="color:var(--neg);min-height:18px"></p>
    <div class="btns">${ex ? '<button class="btn danger" id="exDel">Eliminar</button>' : ''}<button class="btn" id="exSave">Guardar</button></div>`;
  openSheet(ex ? ex.name : 'Nuevo ejercicio', h, b => {
    const repaintPhoto = () => { $('#phWrap').innerHTML = preview(); hydrate($('#phWrap')); $('#phDel').hidden = !(pendingBlob || f.photo); $('#phHint').textContent = (pendingBlob || f.photo) && !f.isVideo ? 'Arrastra la foto para encuadrarla.' : ''; bindPan(); };
    const bindPan = () => {
      const el = $('#phPrev'); let d = null;
      el.onpointerdown = e => { if (!(pendingBlob || f.photo) || f.isVideo) return; d = { x: e.clientX, y: e.clientY, px: f.photoPos.x, py: f.photoPos.y }; el.setPointerCapture(e.pointerId); };
      el.onpointermove = e => { if (!d) return; const r = el.getBoundingClientRect(); f.photoPos = { x: Math.max(0, Math.min(100, d.px - (e.clientX - d.x) / r.width * 100)), y: Math.max(0, Math.min(100, d.py - (e.clientY - d.y) / r.height * 100)) }; const im = el.querySelector('img'); if (im) im.style.objectPosition = `${f.photoPos.x}% ${f.photoPos.y}%`; };
      el.onpointerup = el.onpointercancel = () => { d = null; };
    };
    bindPan();
    $$('[data-ef]', b).forEach(el => el.onclick = () => {
      f[el.dataset.ef] = el.dataset.v;
      $$(`[data-ef="${el.dataset.ef}"]`, b).forEach(x => x.classList.toggle('on', x === el));
      if (el.dataset.ef === 'logType') { $('#exRepsL').textContent = f.logType === 'time' ? 'Duración' : 'Repeticiones'; $('#exReps').placeholder = f.logType === 'time' ? '30 seg' : '8-10'; }
    });
    $('#exName').oninput = e => { f.name = e.target.value; if (!pendingBlob && !f.photo) $('#phPrev').textContent = initials(f.name); };
    $('#phPick').onclick = () => {
      const inp = $('#fileMedia');
      inp.onchange = async () => {
        const file = inp.files && inp.files[0]; inp.value = ''; if (!file) return;
        const isVideo = file.type.startsWith('video/');
        if (isVideo && file.size > 24 * 1024 * 1024) { toast(`El vídeo pesa ${Math.round(file.size / 1048576)} MB. Máximo 24 MB: grábalo más corto.`); return; }
        const blob = isVideo ? file : await compressImage(file);
        if (pendingBlob) URL.revokeObjectURL(pendingBlob.url);
        pendingBlob = { blob, url: URL.createObjectURL(blob) }; f.isVideo = isVideo; f.photoPos = { x: 50, y: 50 };
        repaintPhoto();
      };
      inp.click();
    };
    $('#phDel').onclick = () => { if (pendingBlob) URL.revokeObjectURL(pendingBlob.url); pendingBlob = null; f.photo = null; f.isVideo = false; repaintPhoto(); };
    if (ex) $('#exDel').onclick = () => {
      const snap = JSON.stringify(D());
      D().exercises = D().exercises.filter(e => e.id !== ex.id);
      D().routines.forEach(r => { r.exerciseIds = r.exerciseIds.filter(x => x !== ex.id); });
      save(); closeSheet(); render();
      toast(`“${ex.name}” eliminado`, 'Deshacer', () => { state.data = normalize(JSON.parse(snap)); save(); render(); });
    };
    $('#exSave').onclick = async () => {
      const name = $('#exName').value.trim();
      if (!name) { $('#exHint').textContent = 'Ponle un nombre.'; $('#exName').focus(); return; }
      const btn = $('#exSave');
      let photo = f.photo;
      if (pendingBlob) {
        btn.disabled = true; btn.textContent = 'Subiendo…';
        try { photo = await uploadBlob(pendingBlob.blob); }
        catch (err) {
          // sin conexión: se guarda dentro de los datos y se sube sola más tarde
          if (pendingBlob.blob.size > 3 * 1024 * 1024) { $('#exHint').textContent = 'No se pudo subir: ' + err.message; btn.disabled = false; btn.textContent = 'Guardar'; return; }
          photo = await blobToDataUrl(pendingBlob.blob); toast('Sin conexión: la foto se subirá sola más tarde.');
        }
      }
      const vals = { name, group: f.group, muscle: $('#exMuscle').value.trim(), sets: $('#exSets').value.trim() || '3', reps: $('#exReps').value.trim(), notes: $('#exNotes').value.trim(), photo, photoPos: f.photoPos, isVideo: !!(photo && f.isVideo), equipment: f.equipment, logType: f.logType };
      if (ex) { if (ex.photo !== photo) deleteMediaRef(ex.photo); Object.assign(ex, vals); }
      else D().exercises.push({ id: uid(), ...vals });
      save(); closeSheet(); render(); toast(ex ? 'Guardado' : 'Ejercicio añadido');
    };
  }, () => { if (pendingBlob) URL.revokeObjectURL(pendingBlob.url); });
}

/* ---------- rutina ---------- */
function openRoutine(id) {
  const r = id ? D().routines.find(x => x.id === id) : null;
  const f = { name: r ? r.name : '', ids: r ? r.exerciseIds.filter(x => exById(x)) : [], q: '' };
  const paint = () => {
    const name = $('#rtName') ? $('#rtName').value : f.name; f.name = name;
    const sel = f.ids.map(exById);
    let h = `<div class="field"><label for="rtName">Nombre</label><input class="inp" id="rtName" value="${esc(f.name)}" placeholder="Ej. Pierna y glúteo"></div>
      <div class="field"><span class="lbl">En la rutina (${sel.length}) · en este orden</span>${sel.length ? `<div class="checks">${sel.map((e, i) => `<label>${thumb(e, 'sm')}<span class="grow"><b style="font-weight:600">${esc(e.name)}</b><br><small class="muted">${esc(e.muscle || LABEL[e.group])}</small></span><span class="ord"><button data-rt="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Subir">↑</button><button data-rt="down" data-i="${i}" ${i === sel.length - 1 ? 'disabled' : ''} aria-label="Bajar">↓</button><button data-rt="rm" data-i="${i}" aria-label="Quitar">✕</button></span></label>`).join('')}</div>` : '<p class="note">Elige ejercicios abajo.</p>'}</div>
      <div class="field"><span class="lbl">Añadir</span>${checksHtml(f.ids, null)}</div>
      <p class="note" id="rtHint" style="color:var(--neg);min-height:18px"></p>
      <div class="btns">${r ? '<button class="btn danger" data-rt="del">Eliminar</button>' : ''}<button class="btn light" data-rt="save">Guardar</button></div>
      <button class="btn full" style="margin-top:10px" data-rt="start">▶ Guardar y empezar</button>`;
    const st = $('#sheetBody').scrollTop;
    openSheet(r ? 'Editar rutina' : 'Nueva rutina', h, b => {
      b.scrollTop = st;
      $$('[data-rt]', b).forEach(el => el.onclick = e => {
        e.preventDefault(); const a = el.dataset.rt, i = +el.dataset.i;
        f.name = $('#rtName').value;
        if (a === 'up' || a === 'down') { const j = a === 'up' ? i - 1 : i + 1; [f.ids[i], f.ids[j]] = [f.ids[j], f.ids[i]]; paint(); }
        else if (a === 'rm') { f.ids.splice(i, 1); paint(); }
        else if (a === 'del') { const snap = JSON.stringify(D()); D().routines = D().routines.filter(x => x.id !== r.id); save(); closeSheet(); render(); toast('Rutina eliminada', 'Deshacer', () => { state.data = normalize(JSON.parse(snap)); save(); render(); }); }
        else if (a === 'save' || a === 'start') {
          if (!f.name.trim()) { $('#rtHint').textContent = 'Ponle un nombre.'; return; }
          if (!f.ids.length) { $('#rtHint').textContent = 'Elige al menos un ejercicio.'; return; }
          let rid = r && r.id;
          if (r) { r.name = f.name.trim(); r.exerciseIds = f.ids.slice(); } else { rid = uid(); D().routines.push({ id: rid, name: f.name.trim(), exerciseIds: f.ids.slice() }); }
          save();
          if (a === 'start') startRoutine(rid); else { closeSheet(); render(); toast('Rutina guardada'); }
        }
      });
      $$('input[data-pick]', b).forEach(cb => cb.onchange = () => { f.name = $('#rtName').value; f.ids = cb.checked ? [...f.ids, cb.value] : f.ids.filter(x => x !== cb.value); paint(); });
    });
  };
  paint();
}

/* ---------- series de un ejercicio (desde la lista) ---------- */
function openSetsSheet(k, s, e) {
  const paint = () => openSheet(e.name, `${setsHtml(k, s, e)}<div class="btns"><button class="btn ${e.done ? 'light' : ''}" data-act="sheet-done" data-id="${esc(e.exerciseId)}">${e.done ? 'Marcar pendiente' : '✓ Hecho'}</button></div>`, null, () => { setsSheetCtx = null; });
  setsSheetCtx = { k, s, e, paint };
  paint();
}
let setsSheetCtx = null;

/* ---------- ajustes ---------- */
function openSettings() {
  const st = D().settings, r = st.reminder;
  const h = `<div class="card" style="box-shadow:none"><span class="lbl">Meta semanal</span><div class="row"><div class="stepper"><button data-st="goal" data-n="-1" aria-label="Menos">−</button><b class="num" id="stGoal">${st.weeklyGoal}</b><button data-st="goal" data-n="1" aria-label="Más">+</button></div><span class="sub">entrenos por semana</span></div></div>
    <div class="card" style="box-shadow:none"><span class="lbl">Descanso entre series</span><div class="chips">${[0, 45, 60, 90, 120, 180].map(s => `<button class="chip${st.rest === s ? ' on' : ''}" data-st="rest" data-v="${s}">${s ? fmtClock(s) : 'Sin temporizador'}</button>`).join('')}</div></div>
    <div class="card" style="box-shadow:none"><div class="row"><span class="grow"><b>Recordatorio para entrenar</b><br><span class="note">Solo si ese día aún no has entrenado.</span></span><button class="toggle${r.on ? ' on' : ''}" data-st="rem" role="switch" aria-checked="${r.on}" aria-label="Recordatorio"></button></div>
      <div ${r.on ? '' : 'hidden'} id="remOpts" style="margin-top:12px"><div class="row" style="margin-bottom:10px"><span class="grow sub">Hora</span><select class="inp" id="remHour" style="width:auto">${Array.from({ length: 17 }, (_, i) => i + 6).map(hh => `<option value="${hh}"${r.hour === hh ? ' selected' : ''}>${pad2(hh)}:00</option>`).join('')}</select></div>
      <div class="chips">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="chip${r.days.includes(d) ? ' on' : ''}" data-st="day" data-v="${d}" aria-label="${WDAYS[d]}">${WD_SHORT[d]}</button>`).join('')}</div>
      <p class="note" id="pushState" style="margin-top:12px">Comprobando avisos…</p><div class="btns" style="margin-top:8px"><button class="btn sm" data-st="push-on">Activar avisos en este móvil</button><button class="btn sm light" data-st="push-test">Probar</button></div></div></div>
    <div class="card" style="box-shadow:none"><span class="lbl">Tus datos</span><p class="note" style="margin-bottom:12px">${state.offlineOnly ? 'Ahora mismo solo están en este móvil (sin conexión).' : 'Guardados en tu Cloudflare, cifrados. Solo se abren con tu código. Se hace una copia diaria que se guarda 30 días.'}</p>
      <div class="stack"><button class="btn light full" data-st="export">⬇ Descargar copia (con fotos)</button><button class="btn light full" data-st="import">⬆ Importar copia</button><button class="btn light full" data-st="old">Traer datos de la app anterior</button><button class="btn line full" data-st="logout">Cerrar sesión en este móvil</button></div></div>
    <p class="note" style="text-align:center;margin-top:16px">SETS. · ${D().exercises.length} ejercicios · ${Object.keys(D().sessions).length} días entrenados</p>`;
  openSheet('Ajustes', h.replace(/class="card"/g, 'class="card" style="box-shadow:none;margin-bottom:12px"'), b => {
    paintPush();
    $$('[data-st]', b).forEach(el => el.onclick = async () => {
      const a = el.dataset.st;
      if (a === 'goal') { st.weeklyGoal = Math.max(1, Math.min(7, st.weeklyGoal + +el.dataset.n)); $('#stGoal').textContent = st.weeklyGoal; save(); render(); }
      else if (a === 'rest') { st.rest = +el.dataset.v; $$('[data-st=rest]', b).forEach(x => x.classList.toggle('on', x === el)); save(); }
      else if (a === 'rem') { r.on = !r.on; el.classList.toggle('on', r.on); el.setAttribute('aria-checked', r.on); $('#remOpts').hidden = !r.on; save(); if (r.on && (await pushStatus()) !== 'on') $('#pushState').textContent = 'Para recibirlo, activa los avisos en este móvil 👇'; }
      else if (a === 'day') { const d = +el.dataset.v; r.days = r.days.includes(d) ? r.days.filter(x => x !== d) : [...r.days, d]; el.classList.toggle('on', r.days.includes(d)); save(); }
      else if (a === 'push-on') { $('#pushState').textContent = 'Activando…'; try { const m = await enablePush(); if (m === 'ok') { toast('Avisos activados'); paintPush(); } else $('#pushState').textContent = m; } catch (e) { $('#pushState').textContent = 'No se pudo activar: ' + e.message; } }
      else if (a === 'push-test') { try { const x = await (await fetch('/api/push/test', { method: 'POST', credentials: 'same-origin' })).json(); toast(x.devices ? 'Aviso enviado' : 'Activa primero los avisos'); } catch (e) { toast('Sin conexión'); } }
      else if (a === 'export') exportData(el);
      else if (a === 'import') importFile();
      else if (a === 'old') { closeSheet(); showImport(true); }
      else if (a === 'logout') { try { await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }); } catch (e) {} location.reload(); }
    });
    const hr = $('#remHour'); if (hr) hr.onchange = () => { r.hour = +hr.value; save(); };
  });
}
async function paintPush() {
  const ps = $('#pushState'); if (!ps) return;
  const s = await pushStatus();
  ps.textContent = s === 'on' ? 'Avisos activados en este móvil.' : s === 'unsupported' ? (isIOS() && !isStandalone() ? 'En iPhone, instala la app (Safari → Compartir → Añadir a pantalla de inicio) para poder recibir avisos.' : 'Este navegador no admite avisos.') : 'Avisos desactivados en este móvil.';
}
async function exportData(btn) {
  const out = JSON.parse(JSON.stringify(D()));
  btn.disabled = true;
  for (const e of out.exercises) {
    if (isMediaRef(e.photo)) {
      btn.textContent = 'Preparando fotos…';
      try { await loadMedia(e.photo); const b = await (await fetch(mediaUrls.get(e.photo))).blob(); e.photo = await blobToDataUrl(b); } catch (err) { console.warn(err); }
    }
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = `sets-copia-${todayKey()}.json`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  btn.disabled = false; btn.textContent = '⬇ Descargar copia (con fotos)'; toast('Copia descargada');
}
function importFile() {
  const inp = $('#fileImport');
  inp.onchange = () => {
    const file = inp.files && inp.files[0]; inp.value = ''; if (!file) return;
    const fr = new FileReader();
    fr.onload = async () => {
      let p; try { p = JSON.parse(fr.result); } catch (e) { toast('Ese archivo no es válido.'); return; }
      if (!p || !Array.isArray(p.exercises) || !p.sessions) { toast('Ese archivo no tiene el formato esperado.'); return; }
      const snap = JSON.stringify(D());
      state.data = normalize(p); save(); closeSheet(); setTab('calendar');
      toast('Datos importados', 'Deshacer', () => { state.data = normalize(JSON.parse(snap)); save(); render(); });
      await extractInlineMedia(t => setSync('wait', t)); render();
    };
    fr.readAsText(file);
  };
  inp.click();
}

/* ================= descanso y temporizador ================= */
let timer = null, timerTick = null, audioCtx = null;
function beep(times = 3) {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime + i * 0.28;
      o.frequency.value = i === times - 1 ? 1175 : 880; o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.start(t); o.stop(t + 0.24);
    }
  } catch (e) {}
  try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) {}
}
function unlockAudio() { try { audioCtx ||= new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) {} }
function startTimer(t) {
  // t: {kind:'rest'|'work', secs, label, sid, id, i}
  unlockAudio();
  timer = { ...t, end: Date.now() + t.secs * 1000, total: t.secs };
  clearInterval(timerTick); timerTick = setInterval(paintTimer, 250);
  paintTimer();
}
function stopTimer() { timer = null; clearInterval(timerTick); $('#restBar').hidden = true; }
function paintTimer() {
  const bar = $('#restBar'); if (!timer) { bar.hidden = true; return; }
  const left = (timer.end - Date.now()) / 1000;
  if (left <= 0) {
    const t = timer; stopTimer(); beep();
    if (t.kind === 'work') { const e = findEx(t.sid, t.id); if (e && e.logs[t.i] && !e.logs[t.i].done) checkSet(t.sid, t.id, t.i, true); else render(); }
    else { toast('¡Siguiente serie! 💪'); }
    return;
  }
  const was = bar.hidden; bar.hidden = false;
  const label = timer.kind === 'rest' ? 'Descanso' : timer.label;
  const html = `<div class="r-t"><small>${esc(label)}</small><b>${fmtClock(Math.ceil(left))}</b></div>${timer.kind === 'rest' ? '<button data-act="timer-add">+15 s</button>' : ''}<button data-act="timer-skip">${timer.kind === 'rest' ? 'Saltar' : 'Parar'}</button><span class="rbar"><i style="width:${(1 - left / timer.total) * 100}%"></i></span>`;
  if (was || !bar.firstChild) bar.innerHTML = html;
  else { bar.querySelector('b').textContent = fmtClock(Math.ceil(left)); bar.querySelector('.rbar i').style.width = `${(1 - left / timer.total) * 100}%`; }
}

/* ================= acciones del entreno ================= */
function findSess(sid) { for (const k of Object.keys(D().sessions)) { const s = sessionsOf(k).find(x => x.id === sid); if (s) return { k, s }; } return null; }
function findEx(sid, id) { const f = findSess(sid); return f && f.s.exercises.find(e => e.exerciseId === id); }
function markStarted(s) { if (!s.startedAt) s.startedAt = Date.now(); }
function checkSet(sid, id, i, fromTimer) {
  const f = findSess(sid); if (!f) return;
  const e = f.s.exercises.find(x => x.exerciseId === id), l = e.logs[i];
  l.done = !l.done;
  if (l.done) {
    markStarted(f.s);
    const allDone = e.logs.every(x => x.done);
    if (allDone && !e.done) {
      e.done = true;
      const next = f.s.exercises.find(x => !x.done);
      if (next) toast(`Siguiente: ${next.name}`);
      if (setsSheetCtx) { closeSheet(); }
    }
    const rest = D().settings.rest;
    if (rest && f.s.exercises.some(x => !x.done)) startTimer({ kind: 'rest', secs: rest });
  } else if (e.done) e.done = false;
  save();
  if (setsSheetCtx && $('#sheet').classList.contains('on')) setsSheetCtx.paint();
  render();
}
function toggleExDone(k, s, id) {
  const e = s.exercises.find(x => x.exerciseId === id); if (!e) return;
  e.done = !e.done; if (e.done) markStarted(s);
  save(); render();
}
function finish(k, s) {
  s.finished = true; s.finishedAt = Date.now(); if (!s.startedAt) s.startedAt = s.createdAt || s.finishedAt;
  stopTimer(); save(); render(); scrollTo({ top: 0 }); beep(2);
  const st = sessionStats(k, s);
  toast(st.prs.length ? `¡${st.prs.length} récord${st.prs.length > 1 ? 's' : ''} nuevo${st.prs.length > 1 ? 's' : ''}! 👑` : '¡Entreno completado! 👑');
}
function bindSwipe(k, s, pending) {
  const card = $('#focusCard'); if (!card) return;
  let x0 = null, y0 = 0, dx = 0;
  card.addEventListener('pointerdown', e => { if (e.target.closest('button,input,label')) return; x0 = e.clientX; y0 = e.clientY; dx = 0; card.style.transition = 'none'; });
  card.addEventListener('pointermove', e => { if (x0 == null) return; dx = e.clientX - x0; if (Math.abs(dx) < Math.abs(e.clientY - y0)) return; card.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`; });
  const end = () => { if (x0 == null) return; x0 = null; card.style.transition = 'transform .2s'; card.style.transform = ''; if (Math.abs(dx) > 70) focusStep(k, s, pending, dx < 0 ? 1 : -1); };
  card.addEventListener('pointerup', end); card.addEventListener('pointercancel', end);
}
function focusStep(k, s, pending, n) {
  const key = k + '|' + curSession(k).i, i = pending.findIndex(e => e.exerciseId === state.focusId[key]);
  const j = Math.max(0, Math.min(pending.length - 1, i + n));
  if (j !== i) { state.focusId[key] = pending[j].exerciseId; render(); }
}
// arrastrar para ordenar (vista "Ver todos")
function bindDrag() {
  $$('.sess-list').forEach(list => {
    $$('.handle', list).forEach(hd => {
      const row = hd.closest('.srow'); let on = false, y0 = 0;
      hd.addEventListener('pointerdown', e => { e.preventDefault(); on = true; y0 = e.clientY; row.classList.add('dragging'); hd.setPointerCapture(e.pointerId); });
      hd.addEventListener('pointermove', e => {
        if (!on) return; row.style.transform = `translateY(${e.clientY - y0}px)`;
        const mid = row.getBoundingClientRect().top + row.offsetHeight / 2, nx = row.nextElementSibling, pv = row.previousElementSibling;
        if (nx && mid > nx.getBoundingClientRect().top + nx.offsetHeight / 2) { list.insertBefore(nx, row); y0 = e.clientY; row.style.transform = ''; }
        else if (pv && mid < pv.getBoundingClientRect().top + pv.offsetHeight / 2) { list.insertBefore(row, pv); y0 = e.clientY; row.style.transform = ''; }
      });
      const end = () => {
        if (!on) return; on = false; row.classList.remove('dragging'); row.style.transform = '';
        const f = findSess(list.dataset.list); if (!f) return;
        const order = $$('.srow', list).map(r => r.dataset.row), by = {}; f.s.exercises.forEach(e => by[e.exerciseId] = e);
        f.s.exercises = order.map(id => by[id]).filter(Boolean).concat(f.s.exercises.filter(e => !order.includes(e.exerciseId)));
        save();
      };
      hd.addEventListener('pointerup', end); hd.addEventListener('pointercancel', end);
    });
  });
}

/* ================= eventos ================= */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act, k = state.day, cs = curSession(k), s = cs.s;
  const act = {
    'settings': openSettings,
    'close-sheet': closeSheet,
    'close-lightbox': () => { $('#lightbox').classList.remove('on'); const v = $('#lbMedia video'); if (v) v.pause(); },
    'new-session': () => { closeSheet(); openNewSession(t.dataset.k || k); },
    'day': () => { state.day = shiftKey(k, +t.dataset.n); render(); },
    'go-today': () => { state.day = todayKey(); render(); },
    'sess-idx': () => { state.sessIdx[k] = +t.dataset.i; render(); },
    'quick': () => quickStart(t.dataset.type),
    'start-routine': () => startRoutine(t.dataset.id),
    'edit-routine': () => openRoutine(t.dataset.id),
    'new-routine': () => openRoutine(null),
    'more': () => s && addMore(k, s, +t.dataset.n),
    'finish': () => s && finish(k, s),
    'reopen': () => { if (!s) return; s.finished = false; delete s.finishedAt; save(); render(); },
    'del-session': () => {
      const snap = JSON.stringify(D()), i = +t.dataset.i;
      sessionsOf(k).splice(i, 1); if (!sessionsOf(k).length) delete D().sessions[k];
      delete state.sessIdx[k]; stopTimer(); save(); render();
      toast('Entreno eliminado', 'Deshacer', () => { state.data = normalize(JSON.parse(snap)); save(); render(); });
    },
    'toggle-full': () => { const key = k + '|' + cs.i; state.fullView[key] = !state.fullView[key]; render(); },
    'toggle-done': () => { const key = k + '|' + cs.i; state.showDone[key] = !state.showDone[key]; render(); },
    'focus': () => { state.focusId[k + '|' + cs.i] = t.dataset.id; render(); scrollTo({ top: 0, behavior: 'smooth' }); },
    'focus-step': () => s && focusStep(k, s, s.exercises.filter(x => !x.done), +t.dataset.n),
    'ex-done': () => { if (!s) return; const e2 = s.exercises.find(x => x.exerciseId === t.dataset.id); if (e2 && e2.logs) e2.logs.forEach(l => { l.done = true; }); toggleExDone(k, s, t.dataset.id); const nx = s.exercises.find(x => !x.done); if (nx) toast(`Siguiente: ${nx.name}`); },
    'row-check': () => { const f = findSess(t.closest('.sess-list').dataset.list); if (f) toggleExDone(f.k, f.s, t.dataset.id); },
    'row-open': () => { const f = findSess(t.closest('.sess-list').dataset.list); const e2 = f && f.s.exercises.find(x => x.exerciseId === t.dataset.id); if (e2) openSetsSheet(f.k, f.s, e2); },
    'sheet-done': () => { const c = setsSheetCtx; if (!c) return; c.e.done = !c.e.done; if (c.e.done) markStarted(c.s); save(); closeSheet(); render(); },
    'set-check': () => checkSet(t.dataset.sid, t.dataset.id, +t.dataset.i),
    'set-timer': () => {
      const e2 = findEx(t.dataset.sid, t.dataset.id), i = +t.dataset.i; if (!e2) return;
      if (timer && timer.kind === 'work' && timer.id === e2.exerciseId && timer.i === i) { stopTimer(); render(); return; }
      const f = findSess(t.dataset.sid); markStarted(f.s);
      startTimer({ kind: 'work', secs: e2.logs[i].t || parseSeconds(e2.reps), label: `${e2.name} · serie ${i + 1}`, sid: t.dataset.sid, id: e2.exerciseId, i });
      render();
    },
    'set-add': () => { const e2 = findEx(t.dataset.sid, t.dataset.id); if (!e2) return; const last = e2.logs[e2.logs.length - 1] || {}; e2.logs.push(e2.logType === 'time' ? { t: last.t || parseSeconds(e2.reps), done: false } : { w: last.w || '', r: last.r || '', done: false }); e2.done = false; save(); if (setsSheetCtx && $('#sheet').classList.contains('on')) setsSheetCtx.paint(); render(); },
    'set-del': () => { const e2 = findEx(t.dataset.sid, t.dataset.id); if (!e2 || e2.logs.length < 2) return; e2.logs.pop(); save(); if (setsSheetCtx && $('#sheet').classList.contains('on')) setsSheetCtx.paint(); render(); },
    'timer-add': () => { if (timer) { timer.end += 15000; timer.total += 15; paintTimer(); } },
    'timer-skip': () => { stopTimer(); render(); },
    'lightbox': () => { const ex = exById(t.dataset.id); if (ex) openLightbox(ex); },
    'cal': () => { state.calM += +t.dataset.n; if (state.calM < 0) { state.calM = 11; state.calY--; } if (state.calM > 11) { state.calM = 0; state.calY++; } render(); },
    'cal-day': () => openDaySheet(t.dataset.k),
    'open-day': () => { state.day = t.dataset.k; state.sessIdx[state.day] = +t.dataset.i; closeSheet(); setTab('today'); },
    'lib-tab': () => { state.libTab = t.dataset.t; render(); },
    'lib-group': () => { state.libGroup = t.dataset.g; render(); },
    'new-ex': () => openExercise(null),
    'edit-ex': () => openExercise(t.dataset.id)
  }[a];
  if (act) act();
});
$$('.nav [data-tab]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
// apuntar peso y repeticiones sin repintar (para no perder el foco del teclado)
document.addEventListener('change', e => {
  const t = e.target; if (!t.dataset || !t.dataset.inp) return;
  const ex = findEx(t.dataset.sid, t.dataset.id); if (!ex) return;
  ex.logs[+t.dataset.i][t.dataset.inp] = t.value.replace(',', '.').trim();
  save();
});
document.addEventListener('input', e => {
  if (e.target.id === 'libQ') { state.libQ = e.target.value; $('#libList').innerHTML = libList(); hydrate($('#libList')); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if ($('#lightbox').classList.contains('on')) $('#lightbox').classList.remove('on'); else if ($('#sheet').classList.contains('on')) closeSheet(); }
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.inp) {
    // "siguiente": del peso pasa a las repeticiones; de las repeticiones, marca la serie
    e.preventDefault(); const t = e.target;
    if (t.dataset.inp === 'w') { const r = t.closest('.set').querySelector('[data-inp=r]'); r && r.focus(); }
    else { t.blur(); const ex = findEx(t.dataset.sid, t.dataset.id); ex.logs[+t.dataset.i].r = t.value.trim(); if (!ex.logs[+t.dataset.i].done) checkSet(t.dataset.sid, t.dataset.id, +t.dataset.i); }
  }
});
// tooltips de las gráficas
const tipEl = $('#tip');
document.addEventListener('pointerover', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (!t) { tipEl.classList.remove('on'); return; } tipEl.textContent = t.dataset.tip; const r = t.getBoundingClientRect(); tipEl.classList.add('on'); const w = tipEl.offsetWidth; tipEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; tipEl.style.top = Math.max(8, r.top - 36) + 'px'; });
document.addEventListener('scroll', () => tipEl.classList.remove('on'), { passive: true });

function openLightbox(ex) {
  const m = mediaTag(ex.photo, ex.name, null, ex.isVideo, true).replace(' muted loop autoplay playsinline', ' controls autoplay loop playsinline');
  $('#lbMedia').innerHTML = m; $('#lbCap').textContent = ex.name; hydrate($('#lbMedia'));
  $('#lightbox').classList.add('on');
}
let toastT = null;
function toast(msg, actionLabel, fn) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button>${esc(actionLabel)}</button>` : ''}`;
  if (actionLabel) el.querySelector('button').onclick = () => { el.classList.remove('on'); fn(); };
  el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), actionLabel ? 6000 : 2800);
}
// tras cada render del entreno, activa el arrastre
const _render = render;
render = function () { _render(); bindDrag(); };

/* ================= código de acceso, importación y avisos ================= */
let lockPromise = null;
function showLock() {
  if (lockPromise) return lockPromise;
  lockPromise = new Promise(resolve => {
    const el = document.createElement('div'); el.className = 'lockscreen'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Código de acceso'); document.body.appendChild(el);
    let code = '', msg = '', until = 0, busy = false;
    const paint = () => {
      const wait = until > Date.now();
      el.innerHTML = `<div class="lock-in"><img src="/icons/icon-180.png" alt="" width="68" height="68" style="border-radius:18px"><h1>SETS<span>.</span></h1>
        <p class="note" aria-live="polite">${wait ? `Demasiados intentos. Vuelve a probar a las ${new Date(until).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}.` : (esc(msg) || 'Introduce tu código')}</p>
        <div class="pin">${Array.from({ length: Math.max(4, code.length) }, (_, i) => `<i class="${i < code.length ? 'on' : ''}"></i>`).join('')}</div>
        <div class="keypad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map(k => k ? `<button type="button" data-k="${k}" ${wait ? 'disabled' : ''} aria-label="${k === '⌫' ? 'Borrar' : k}">${k}</button>` : '<span></span>').join('')}</div>
        <button class="btn full" id="lockGo" ${wait || !code || busy ? 'disabled' : ''}>${busy ? 'Comprobando…' : 'Entrar'}</button></div>`;
      el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => press(b.dataset.k));
      el.querySelector('#lockGo').onclick = submit;
    };
    const press = k => { if (until > Date.now()) return; if (k === '⌫') code = code.slice(0, -1); else if (code.length < 12) code += k; msg = ''; paint(); };
    const submit = async () => {
      if (busy || !code) return; busy = true; paint();
      try {
        const r = await fetch('/api/login', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
        const d = await r.json().catch(() => ({}));
        if (r.ok) { document.removeEventListener('keydown', keys); el.remove(); lockPromise = null; resolve(); return; }
        code = ''; until = d.until || 0;
        msg = d.error === 'wrong' ? (d.left > 0 ? `Código incorrecto. Te quedan ${d.left} intentos.` : 'Código incorrecto.') : (d.error === 'locked' ? '' : (d.error || 'No se pudo comprobar.'));
        if (until > Date.now()) setTimeout(paint, until - Date.now() + 500);
      } catch (e) { msg = 'Sin conexión. Inténtalo cuando tengas internet.'; }
      busy = false; paint();
    };
    const keys = e => { if (/^[0-9]$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('⌫'); else if (e.key === 'Enter') submit(); };
    document.addEventListener('keydown', keys);
    paint();
  });
  return lockPromise;
}
async function fetchOldData() {
  let r;
  try { r = await fetch('/api/old-import', { credentials: 'same-origin', cache: 'no-store' }); }
  catch (e) { throw new Error('sin conexión con tu servidor'); }
  if (r.status === 401) { await showLock(); return fetchOldData(); }
  const txt = await r.text();
  if (!r.ok) { let m = 'error ' + r.status; try { m = JSON.parse(txt).error || m; } catch (e) {} throw new Error(m); }
  const rows = JSON.parse(txt);
  if (!rows.length || !rows[0].data) throw new Error('la app anterior no tiene datos guardados con ese nombre');
  return rows[0].data;
}
function showImport(again) {
  return new Promise(resolve => {
    const el = document.createElement('div'); el.className = 'lockscreen'; document.body.appendChild(el);
    el.innerHTML = `<div class="lock-in" style="max-width:420px"><div style="font-size:44px">📦</div><h1 style="font-size:28px">Trae tus entrenos</h1>
      <p class="note">${again ? 'Esto sustituye lo que hay ahora por lo que tenías en la app anterior. Puedes deshacerlo justo después.' : 'Tu espacio nuevo está vacío. Copio aquí, ya cifrados, tus ejercicios, fotos, rutinas y entrenos de la app anterior. Allí no se borra nada.'}</p>
      <button class="btn full" id="impGo">Importar de la app anterior</button>
      <button class="btn light full" id="impFile">Usar un archivo de copia</button>
      <button class="btn line full" id="impSkip">${again ? 'Cancelar' : 'Empezar desde cero'}</button>
      <p class="note" id="impMsg" aria-live="polite"></p></div>`;
    const done = () => { el.remove(); render(); resolve(); };
    const m = el.querySelector('#impMsg');
    el.querySelector('#impSkip').onclick = () => { if (!again && !D()) { state.data = defaultData(); save(); } done(); };
    el.querySelector('#impFile').onclick = () => { if (!D()) { state.data = defaultData(); } el.remove(); importFile(); resolve(); };
    el.querySelector('#impGo').onclick = async () => {
      const btn = el.querySelector('#impGo'); btn.disabled = true;
      try {
        m.textContent = 'Leyendo la app anterior…';
        const snap = D() ? JSON.stringify(D()) : null;
        state.data = normalize(await fetchOldData()); save();
        const n = await extractInlineMedia(t => m.textContent = t);
        await push();
        m.textContent = `Listo: ${D().exercises.length} ejercicios, ${Object.keys(D().sessions).length} días y ${n} fotos o vídeos.`;
        setTimeout(() => { done(); if (snap) toast('Datos importados', 'Deshacer', () => { state.data = normalize(JSON.parse(snap)); save(); render(); }); }, 900);
      } catch (e) { m.textContent = `Algo falló: ${e.message}. Si no se arregla, en la app anterior pulsa ⬇ para descargar tu copia y usa “Usar un archivo de copia”.`; btn.disabled = false; }
    };
  });
}
const urlB64ToU8 = s => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
async function pushStatus() {
  try { if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported'; const reg = await navigator.serviceWorker.getRegistration(); const s = reg && await reg.pushManager.getSubscription(); return s ? 'on' : 'off'; } catch (e) { return 'off'; }
}
async function enablePush() {
  if (isIOS() && !isStandalone()) return 'En iPhone los avisos solo funcionan con la app instalada: en Safari, Compartir → “Añadir a pantalla de inicio”, y ábrela desde el icono.';
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'Este navegador no admite avisos.';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'No hay permiso para avisos. Actívalo en Ajustes del móvil → Notificaciones → SETS.';
  const reg = await navigator.serviceWorker.ready;
  const { key } = await (await fetch('/api/push/key', { credentials: 'same-origin' })).json();
  if (!key) return 'Faltan las claves de avisos en el servidor. Vuelve a ejecutar “Configurar (una vez)” en GitHub.';
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToU8(key) });
  const r = await fetch('/api/push/subscribe', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON() }) });
  return r.ok ? 'ok' : 'No se pudo guardar la suscripción.';
}

/* ================= arranque ================= */
async function sessionStatus() {
  try { const r = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' }); return r.ok ? 'ok' : (r.status === 401 ? 'locked' : 'error'); } catch (e) { return 'offline'; }
}
async function boot() {
  view().innerHTML = '<div class="loading"><div class="spin"></div>Cargando…</div>';
  let local = null; try { local = JSON.parse(localStorage.getItem(LS_DATA) || 'null'); } catch (e) {}
  let st = await sessionStatus();
  if (st === 'locked') { await showLock(); st = 'ok'; }
  if (st !== 'ok') {
    // sin conexión: se entrena con la copia del móvil y se sube al volver la cobertura
    if (local) { state.data = normalize(local); setSync('err', 'Sin conexión'); render(); return; }
    await showLock(); st = 'ok';
  }
  if (localStorage.getItem(LS_DIRTY) && local) { state.data = normalize(local); render(); await push(); }
  else {
    try {
      const r = await fetch('/api/kv/gym', { credentials: 'same-origin', cache: 'no-store' });
      if (r.status === 404) { if (local) { state.data = normalize(local); save(); } else { await showImport(false); } }
      else if (r.ok) { state.data = normalize(JSON.parse(await r.text())); saveLocal(); }
      else throw new Error(r.status);
      setSync('ok', 'Guardado');
    } catch (e) { state.data = normalize(local || defaultData()); setSync('err', 'Sin conexión'); }
  }
  if (location.hash === '#hoy') state.day = todayKey();
  render();
  extractInlineMedia(t => setSync('wait', t)).then(n => { if (n) render(); });
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(e => console.warn('SW', e));
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); if (localStorage.getItem(LS_DIRTY)) push(); return; }
  if (timer) paintTimer();
  if (D() && Date.now() - hiddenAt > 30e3) { if (state.day !== todayKey() && hiddenAt && dateKey(new Date(hiddenAt)) === state.day) state.day = todayKey(); pull(); }
});
boot();
})();
