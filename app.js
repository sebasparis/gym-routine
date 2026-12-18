'use strict';

/* ================= constants & seed ================= */

const KEY = 'gymRoutine.v1';                       // storage key (kept from v1; the data format is state.version)
const PRE_UPGRADE_KEY = 'gymRoutine.backup-before-v'; // + target version: untouched copy of older data, written once before upgrading
const TAB_KEY = 'gymRoutine.tab';
const DATA_VERSION = 3;
const DAY_MS = 864e5;
const BACKUP_DAYS = 30;
const GROUPS = 'ABCDEFGH'.split('');
const PALETTE = 6;

// warm-up: [name, sets, reps, weight]   (bodyweight warm-ups have weight null)
// main:    [group, name, sets, repMin, repMax, startReps, weight, extra]   extra: { paused, increment }
const SEED = [
  {
    subtitle: 'Upper body',
    warmup: [['Upper body mobility'], ['Push-ups', 3, 10]],
    main: [
      ['A', 'Flat barbell bench press', 3, 8, 12, 8, 40],
      ['A', 'Pronated-grip pull-up', 3, 6, 10, 6, 0],
      ['B', 'Barbell overhead press', 3, 10, 15, 12, 20],
      ['B', 'Pronated barbell row', 3, 8, 12, 8, 20],
      ['C', 'Dumbbell lateral raise', 3, 12, 15, 12, 5],
      ['C', 'Hanging knee raise', 3, 10, 15, 10, 0, { increment: 0 }],
    ],
  },
  {
    subtitle: 'Lower body',
    warmup: [['Lower body mobility'], ['Alternating hip hinges', 3, 10]],
    main: [
      ['A', 'Smith machine squat', 3, 8, 12, 8, 20],
      ['A', 'Standing Smith calf raise', 3, 12, 20, 12, 30],
      ['B', 'Deadlift', 3, 8, 12, 12, 10, { paused: true }],
      ['B', 'Leg extension', 3, 12, 15, 12, 35],
      ['C', 'Lying leg curl', 3, 12, 15, 12, 35],
      ['C', 'Cable crunch', 3, 12, 15, 12, 20],
    ],
  },
  {
    subtitle: 'Upper body',
    warmup: [['Upper body mobility'], ['Burpees', 3, 8]],
    main: [
      ['A', 'Smith incline bench press', 3, 8, 12, 8, 40],
      ['A', 'Supinated-grip lat pulldown', 3, 8, 12, 8, 45],
      ['B', 'Flat dumbbell fly', 3, 12, 15, 12, 10],
      ['B', 'Cable rope face pull', 3, 12, 20, 15, 15],
      ['C', 'Alternating dumbbell hammer curl', 3, 8, 12, 8, 12.5],
      ['C', 'Overhead dumbbell triceps extension', 3, 10, 15, 12, 22.5],
    ],
  },
  {
    subtitle: 'Lower body (glutes and calves) + arms',
    warmup: [['Lower body mobility'], ['Bodyweight glute bridge', 3, 15]],
    main: [
      ['A', 'Barbell hip thrust', 3, 8, 12, 12, 30],
      ['A', 'Cable rope triceps pushdown', 3, 10, 15, 12, 20],
      ['B', 'Barbell lunge', 3, 10, 15, 12, 25],
      ['B', 'Barbell biceps curl', 3, 8, 12, 10, 15],
      ['C', 'Machine hip abduction', 3, 12, 20, 12, 20],
      ['C', 'Seated calf raise', 3, 12, 20, 12, 20],
    ],
  },
];
const DEFAULT_INCREMENT = 2.5;

/* ================= helpers ================= */

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const round2 = (n) => Math.round(n * 100) / 100;
const fmtNum = (n) => (n == null ? '' : String(round2(n)));
const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const numOrNull = (v) => num(v, null);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ================= data: seed, migration, normalization ================= */

const incrementOf = (extra) => (extra && extra.increment != null ? extra.increment : DEFAULT_INCREMENT);

function seedByName() {
  const m = {};
  SEED.forEach((d) => d.main.forEach(([, name, sets, repMin, repMax, start, weight, extra]) => {
    m[name.toLowerCase()] = { sets, repMin, repMax, start, weight, paused: !!(extra && extra.paused), increment: incrementOf(extra) };
  }));
  return m;
}

function buildSeed() {
  const now = new Date().toISOString();
  const history = [];
  const days = SEED.map((d, i) => {
    const exercises = [];
    d.warmup.forEach(([name, sets, reps, weight]) => {
      exercises.push({ id: uid(), name, warmup: true, group: '', weight: weight ?? null, sets: sets ?? null, reps: reps ?? null });
    });
    d.main.forEach(([group, name, sets, repMin, repMax, start, weight, extra]) => {
      const id = uid();
      exercises.push({ id, name, warmup: false, group, weight, sets, repMin, repMax, increment: incrementOf(extra), paused: !!(extra && extra.paused) });
      history.push({ type: 'session', exerciseId: id, date: now, weight, reps: Array(sets).fill(start) });
    });
    return { id: 'd' + (i + 1), name: 'Day ' + (i + 1), subtitle: d.subtitle, exercises };
  });
  return { version: DATA_VERSION, createdAt: now, lastBackup: null, backupSnoozeUntil: null, days, history, archived: [] };
}

function looksValid(s) {
  return !!s && Array.isArray(s.days) && s.days.length > 0 && Array.isArray(s.history) &&
    s.days.every((d) => d && Array.isArray(d.exercises) &&
      d.exercises.every((e) => e && typeof e.id === 'string' && typeof e.name === 'string')) &&
    s.history.every((h) => h && typeof h.exerciseId === 'string' && typeof h.date === 'string');
}

// v1 → v2: fixed reps become rep ranges + per-set logs; Moonwalk is replaced by Seated calf raise.
function migrateV1(s) {
  const now = new Date().toISOString();
  const seed = seedByName();
  const latest = {};
  s.history.forEach((h) => { latest[h.exerciseId] = h; });
  const isMain = {};

  const days = s.days.map((d, i) => ({
    id: d.id || 'd' + (i + 1),
    name: d.name || 'Day ' + (i + 1),
    subtitle: d.subtitle || '',
    exercises: d.exercises.map((e) => {
      const c = latest[e.id] || {};
      if (e.warmup) return { id: e.id, name: e.name, warmup: true, group: '', weight: numOrNull(c.weight), sets: numOrNull(c.sets), reps: numOrNull(c.reps) };
      isMain[e.id] = true;
      const sd = seed[e.name.trim().toLowerCase()];
      const reps = num(c.reps, sd ? sd.start : 8);
      return {
        id: e.id, name: e.name, warmup: false, group: GROUPS.includes(e.group) ? e.group : 'A',
        weight: num(c.weight, 0), sets: num(c.sets, sd ? sd.sets : 3),
        repMin: sd ? sd.repMin : reps, repMax: sd ? sd.repMax : reps + 4,
        increment: sd ? sd.increment : DEFAULT_INCREMENT, paused: sd ? sd.paused : false,
      };
    }),
  }));

  const history = s.history.map((h) => (isMain[h.exerciseId] && h.reps != null && h.sets != null
    ? { type: 'session', exerciseId: h.exerciseId, date: h.date, weight: num(h.weight, 0), reps: Array(h.sets).fill(h.reps) }
    : { type: 'change', exerciseId: h.exerciseId, date: h.date, weight: numOrNull(h.weight), sets: numOrNull(h.sets), reps: numOrNull(h.reps) }));

  const archived = [];
  const d4 = days[3];
  const hasCalf = days.some((d) => d.exercises.some((e) => /^seated calf raise$/i.test(e.name.trim())));
  const mw = d4 ? d4.exercises.findIndex((e) => /^moonwalk$/i.test(e.name.trim())) : -1;
  if (mw >= 0 && !hasCalf) {
    const old = d4.exercises[mw];
    archived.push({ ...old, dayId: d4.id, removedAt: now, note: 'Replaced by Seated calf raise (v2)' });
    const calf = { id: uid(), name: 'Seated calf raise', warmup: false, group: old.group, weight: 20, sets: 3, repMin: 12, repMax: 20, increment: DEFAULT_INCREMENT, paused: false };
    d4.exercises.splice(mw, 1, calf);
    history.push({ type: 'session', exerciseId: calf.id, date: now, weight: 20, reps: [12, 12, 12] });
  }
  if (d4 && d4.subtitle === 'Lower body (glutes) + arms') d4.subtitle = 'Lower body (glutes and calves) + arms';

  return {
    version: 2, createdAt: s.createdAt || now, lastBackup: s.lastBackup || null,
    backupSnoozeUntil: s.backupSnoozeUntil || null, days, history, archived,
  };
}

// v2 → v3: two warm-ups per day (others archived with their history kept), and the lone
// exercises on Days 1 and 2 get a core partner (C1/C2).
const V3_REMOVED_WARMUPS = ['plank shoulder taps', 'plank up-downs', 'mountain climbers', 'russian twist with plate',
  'forearm plank hold', 'forearm plank with front taps', 'tuck crunches'];
const V3_WARMUP_TARGETS = { 'push-ups': [3, 10], 'alternating hip hinges': [3, 10], burpees: [3, 8], 'bodyweight glute bridge': [3, 15] };
const V3_NEW_PARTNERS = [
  { day: 0, anchor: 'dumbbell lateral raise', name: 'Hanging knee raise', sets: 3, repMin: 10, repMax: 15, start: 10, weight: 0, increment: 0 },
  { day: 1, anchor: 'lying leg curl', name: 'Cable crunch', sets: 3, repMin: 12, repMax: 15, start: 12, weight: 20, increment: 2.5 },
];

function migrateV2(s) {
  const now = new Date().toISOString();
  const key = (n) => String(n).trim().toLowerCase();
  const exists = (name) => s.days.some((d) => d.exercises.some((e) => key(e.name) === key(name)));
  s.archived = Array.isArray(s.archived) ? s.archived : [];

  s.days.forEach((d) => {
    d.exercises = d.exercises.filter((e) => {
      if (!e.warmup || !V3_REMOVED_WARMUPS.includes(key(e.name))) return true;
      s.archived.push({ ...e, dayId: d.id, removedAt: now, note: 'Removed in v3 (slimmer warm-ups)' });
      return false;
    });
  });

  const d4 = s.days[3];
  if (d4 && !exists('Bodyweight glute bridge')) {
    let pos = 0;
    d4.exercises.forEach((e, i) => { if (e.warmup) pos = i + 1; });
    d4.exercises.splice(pos, 0, { id: uid(), name: 'Bodyweight glute bridge', warmup: true, group: '', weight: null, sets: null, reps: null });
  }

  // New warm-up targets (bodyweight: no weight unless one was added on purpose); recorded as a change.
  s.days.forEach((d) => d.exercises.forEach((e) => {
    const t = V3_WARMUP_TARGETS[key(e.name)];
    if (!e.warmup || !t) return;
    const weight = e.weight > 0 ? e.weight : null;
    if (e.sets === t[0] && e.reps === t[1] && e.weight === weight) return;
    Object.assign(e, { sets: t[0], reps: t[1], weight });
    s.history.push({ type: 'change', exerciseId: e.id, date: now, weight, sets: t[0], reps: t[1] });
  }));

  V3_NEW_PARTNERS.forEach((n) => {
    const d = s.days[n.day];
    if (!d || exists(n.name)) return;
    const anchor = d.exercises.find((e) => !e.warmup && key(e.name) === n.anchor);
    const ex = {
      id: uid(), name: n.name, warmup: false, group: anchor ? anchor.group : nextFreeGroup(d),
      weight: n.weight, sets: n.sets, repMin: n.repMin, repMax: n.repMax, increment: n.increment, paused: false,
    };
    d.exercises.splice(anchor ? d.exercises.indexOf(anchor) + 1 : d.exercises.length, 0, ex);
    s.history.push({ type: 'session', exerciseId: ex.id, date: now, weight: n.weight, reps: Array(n.sets).fill(n.start) });
  });

  s.version = 3;
  return s;
}

// Fill in any missing fields so the rest of the app can rely on them.
function normalize(s) {
  s.version = DATA_VERSION;
  s.archived = Array.isArray(s.archived) ? s.archived : [];
  s.days = s.days.map((d, i) => ({
    id: d.id || 'd' + (i + 1),
    name: d.name || 'Day ' + (i + 1),
    subtitle: d.subtitle || '',
    exercises: d.exercises.map((e) => (e.warmup
      ? { id: e.id, name: e.name, warmup: true, group: '', weight: numOrNull(e.weight), sets: numOrNull(e.sets), reps: numOrNull(e.reps) }
      : {
        id: e.id, name: e.name, warmup: false, group: GROUPS.includes(e.group) ? e.group : 'A',
        weight: num(e.weight, 0), sets: Math.max(1, num(e.sets, 3)),
        repMin: Math.max(1, num(e.repMin, 8)), repMax: Math.max(num(e.repMin, 8), num(e.repMax, 12)),
        increment: num(e.increment, DEFAULT_INCREMENT) >= 0 ? num(e.increment, DEFAULT_INCREMENT) : DEFAULT_INCREMENT,
        paused: !!e.paused,
      })),
  }));
  s.history = s.history
    .map((h) => (h.type === 'session' && Array.isArray(h.reps)
      ? { type: 'session', exerciseId: h.exerciseId, date: h.date, weight: num(h.weight, 0), reps: h.reps.map((r) => num(r, 0)) }
      : { ...h, type: 'change' }));
  return s;
}

function upgrade(s) {
  if (!(s.version >= 2)) s = migrateV1(s);
  if (s.version < 3) s = migrateV2(s);
  return normalize(s);
}

function load() {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try {
      const s = JSON.parse(raw);
      if (looksValid(s)) {
        const backupKey = PRE_UPGRADE_KEY + DATA_VERSION;
        if (!(s.version >= DATA_VERSION) && !localStorage.getItem(backupKey)) localStorage.setItem(backupKey, raw);
        const up = upgrade(s);
        localStorage.setItem(KEY, JSON.stringify(up));
        return up;
      }
    } catch { /* fall through */ }
    // Never silently drop data: keep the unreadable copy aside.
    localStorage.setItem(KEY + '.unreadable.' + Date.now(), raw);
  }
  const s = buildSeed();
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    toast('Could not save. Is storage full?');
  }
}

let state = load();
const ui = {
  tab: Math.min(Math.max(parseInt(localStorage.getItem(TAB_KEY), 10) || 0, 0), state.days.length - 1),
  edit: false,
  persisted: null,
};

if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persisted()
    .then((p) => p || navigator.storage.persist())
    .then((p) => { ui.persisted = p; })
    .catch(() => {});
}

/* ================= model queries ================= */

const day = () => state.days[ui.tab];
const findEx = (id) => day().exercises.find((e) => e.id === id);

function lastSession(id) {
  for (let i = state.history.length - 1; i >= 0; i--) {
    const h = state.history[i];
    if (h.type === 'session' && h.exerciseId === id) return h;
  }
  return null;
}

// Double progression: ready when the latest session at the current weight has every set >= repMax.
function readiness(ex) {
  if (ex.warmup || ex.paused) return null;
  const s = lastSession(ex.id);
  if (!s || s.weight !== ex.weight || s.reps.length < ex.sets) return null;
  if (!s.reps.every((r) => r >= ex.repMax)) return null;
  return ex.weight > 0 && ex.increment > 0
    ? { kind: 'kg', weight: round2(ex.weight + ex.increment), reps: ex.repMin }
    : { kind: 'bw' };
}

// Ramp-up hint for the first main exercise of a day: ~50% and ~75% of the working weight,
// rounded to 2.5 kg. Display only: never logged, no effect on progression.
const round25 = (n) => Math.round(n / 2.5) * 2.5;
function rampUp(d, ex, weight = ex.weight) {
  const first = d.exercises.find((e) => !e.warmup);
  if (!first || first.id !== ex.id || !(weight > 0)) return null;
  const w = [...new Set([round25(weight * 0.5), round25(weight * 0.75)])].filter((v) => v > 0 && v < weight);
  return w.length ? w : null;
}
const rampText = (w) => w.map((v) => `${fmtNum(v)} kg`).join(' and ');

// Labels (A1, A2, C) and color index for the main exercises of a day.
function dayMeta(d) {
  const mains = d.exercises.filter((e) => !e.warmup);
  const count = {};
  mains.forEach((e) => { count[e.group] = (count[e.group] || 0) + 1; });
  const seen = {};
  const meta = {};
  mains.forEach((e) => {
    seen[e.group] = (seen[e.group] || 0) + 1;
    const gi = Math.max(GROUPS.indexOf(e.group), 0);
    meta[e.id] = { label: count[e.group] > 1 ? e.group + seen[e.group] : e.group, color: gi % PALETTE };
  });
  return meta;
}

function nextFreeGroup(d, exceptId) {
  const used = new Set(d.exercises.filter((e) => !e.warmup && e.id !== exceptId).map((e) => e.group));
  return GROUPS.find((g) => !used.has(g)) || GROUPS[GROUPS.length - 1];
}

function needsBackupReminder() {
  const now = Date.now();
  if (state.backupSnoozeUntil && Date.parse(state.backupSnoozeUntil) > now) return false;
  const ref = Date.parse(state.lastBackup || state.createdAt);
  return now - ref > BACKUP_DAYS * DAY_MS;
}

/* ================= rendering ================= */

function warmVals(e) {
  const parts = [];
  if (e.weight != null) parts.push(`<span><b>${fmtNum(e.weight)}</b><small>kg</small></span>`);
  if (e.sets != null && e.reps != null) parts.push(`<span><b>${e.sets}×${e.reps}</b></span>`);
  else if (e.sets != null) parts.push(`<span><b>${e.sets}</b><small>sets</small></span>`);
  else if (e.reps != null) parts.push(`<span><b>${e.reps}</b><small>reps</small></span>`);
  return parts.join('');
}

function cardHTML(ex, m, d) {
  const name = ex.name ? esc(ex.name) : 'Unnamed';
  const nameCls = 'name' + (ex.name ? '' : ' empty');
  if (ex.warmup) {
    return `<span class="${nameCls}">${name}</span><span class="vals">${warmVals(ex)}</span>`;
  }
  const s = lastSession(ex.id);
  const last = s && s.weight === ex.weight
    ? `<span class="last">${s.reps.join(' · ')}</span>`
    : s ? `<span class="muted">new weight</span>` : '';
  const ready = readiness(ex);
  const ramp = rampUp(d, ex);
  return `<span class="badge">${m.label}</span>
    <span class="body">
      <span class="l1"><span class="${nameCls}">${name}</span>
        <span class="vals"><span><b>${fmtNum(ex.weight)}</b><small>kg</small></span></span></span>
      <span class="l2"><span>${ex.sets} × ${ex.repMin}–${ex.repMax}</span>${last}
        ${ready ? '<span class="ready">Ready ↑</span>' : ex.paused ? '<span class="paused">Paused</span>' : ''}</span>
      ${ramp ? `<span class="ramp">Ramp-up: 1–2 light sets first · ${rampText(ramp)}</span>` : ''}
    </span>`;
}

function listHTML(list, meta, d) {
  return list.map((ex, i) => {
    const m = meta[ex.id];
    const cls = ex.warmup ? 'cw' : 'c' + m.color;
    const gap = !ex.warmup && i > 0 && list[i - 1].group !== ex.group ? ' gap' : '';
    return `<div class="row${gap}">
      <button class="card ${cls}${ex.warmup ? '' : ' main'}" data-act="${ui.edit ? 'editEx' : 'open'}" data-id="${ex.id}">${cardHTML(ex, m, d)}</button>
      ${ui.edit ? `<div class="move">
        <button data-act="up" data-id="${ex.id}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button data-act="down" data-id="${ex.id}" aria-label="Move down" ${i === list.length - 1 ? 'disabled' : ''}>↓</button>
      </div>` : ''}
    </div>`;
  }).join('');
}

function render() {
  const d = day();
  $$('.tab').forEach((b, i) => {
    b.setAttribute('aria-selected', String(i === ui.tab));
    const dd = state.days[i];
    const anyReady = !!dd && dd.exercises.some((e) => readiness(e));
    b.classList.toggle('has-ready', anyReady);
    b.setAttribute('aria-label', `Day ${i + 1}${anyReady ? ', has exercises ready to increase' : ''}`);
  });
  $('#editBtn').setAttribute('aria-pressed', String(ui.edit));

  const meta = dayMeta(d);
  const warm = d.exercises.filter((e) => e.warmup);
  const main = d.exercises.filter((e) => !e.warmup);

  let html = '';
  if (needsBackupReminder()) {
    html += `<div class="banner"><span>No backup in over ${BACKUP_DAYS} days.</span>
      <button class="primary" data-act="export">Export</button>
      <button data-act="snooze" aria-label="Remind me later">✕</button></div>`;
  }
  html += ui.edit
    ? `<input class="day-title-input" id="subtitle" value="${esc(d.subtitle || '')}" placeholder="Day title" aria-label="Day title">`
    : `<h1 class="day-title">${esc(d.subtitle || d.name)}</h1>`;
  if (ui.edit) html += `<p class="edit-hint">Tap an exercise to rename it, change its pair or remove it. Use the arrows to reorder.</p>`;

  if (warm.length || ui.edit) {
    html += `<h2 class="section-h">Warm-up</h2><div class="list">${listHTML(warm, meta, d)}</div>`;
    if (ui.edit) html += `<button class="add-btn" data-act="add" data-sec="warm">+ Add warm-up exercise</button>`;
  }
  html += `<h2 class="section-h">Workout</h2><div class="list">${listHTML(main, meta, d)}</div>`;
  if (ui.edit) html += `<button class="add-btn" data-act="add" data-sec="main">+ Add exercise</button>`;

  $('#main').innerHTML = html;
}

/* ================= bottom sheet ================= */

const sheet = $('#sheet');
let onSheetClose = null;

function openSheet(html, onClose) {
  $('#sheetBody').innerHTML = html;
  onSheetClose = onClose || null;
  if (!sheet.open) sheet.showModal();
  return $('#sheetBody').firstElementChild;
}
function runSheetClose() {
  const f = onSheetClose;
  onSheetClose = null;
  if (f) f();
}
// Run the close handler synchronously, so a late 'close' event can never fire a newer sheet's handler.
function closeSheet() {
  runSheetClose();
  if (sheet.open) sheet.close();
}
// Closes not started by closeSheet (Android back gesture, Esc). Ignore stale events if a new sheet is already open.
sheet.addEventListener('close', () => { if (!sheet.open) runSheetClose(); });
sheet.addEventListener('click', (e) => {
  if (e.target === sheet || e.target.closest('[data-close]')) closeSheet();
});

/* ---------- steppers ---------- */

function stepperHTML(key, label, unit = '', mode = 'numeric') {
  const lower = label.toLowerCase();
  return `<div class="stepper" data-key="${key}">
    <label for="f-${key}">${label}${unit ? ` <small>${unit}</small>` : ''}</label>
    <div class="ctl">
      <button class="step" data-d="-1" aria-label="Decrease ${lower}">−</button>
      <input id="f-${key}" inputmode="${mode}" autocomplete="off" enterkeyhint="done" placeholder="—">
      <button class="step" data-d="1" aria-label="Increase ${lower}">+</button>
    </div>
  </div>`;
}

// spec: { get, set, step (number|fn), min, max, int, nullable, start }
function clampSpec(s, v) {
  if (s.int) v = Math.round(v);
  v = round2(v);
  if (s.min != null) v = Math.max(s.min, v);
  if (s.max != null) v = Math.min(s.max, v);
  return v;
}

function bindSteppers(root, specFor, onChange) {
  const keyOf = (el) => el.closest('.stepper') && el.closest('.stepper').dataset.key;
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.step');
    if (!b) return;
    const key = keyOf(b);
    const s = specFor(key);
    if (!s) return;
    const d = Number(b.dataset.d);
    const step = typeof s.step === 'function' ? s.step() : s.step;
    let v = s.get();
    if (v == null) { if (d < 0) return; v = clampSpec(s, s.start ?? 0); }
    else v = clampSpec(s, v + d * step);
    s.set(v);
    onChange(key);
  });
  root.addEventListener('input', (e) => {
    const key = keyOf(e.target);
    const s = key && specFor(key);
    if (!s || e.target.tagName !== 'INPUT') return;
    const t = e.target.value.trim().replace(',', '.');
    if (t === '') { if (s.nullable) { s.set(null); onChange(key); } return; }
    const n = Number(t);
    if (!Number.isFinite(n)) return;
    s.set(clampSpec(s, n));
    onChange(key);
  });
  root.addEventListener('focusout', (e) => {
    if (e.target.matches('.ctl input')) { const k = keyOf(e.target); setTimeout(() => onChange(k, 'blur'), 0); }
  });
  root.addEventListener('focusin', (e) => { if (e.target.matches('.ctl input')) e.target.select(); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); });
}

// Write every stepper input from its spec, except the one being typed in.
function syncInputs(root, specFor) {
  $$('.stepper', root).forEach((st) => {
    const inp = $('input', st);
    const s = specFor(st.dataset.key);
    if (s && inp !== document.activeElement) inp.value = fmtNum(s.get());
  });
}

/* ---------- main exercise sheet: log session, settings, history ---------- */

function prefillReps(ex, weight, sets, repMin) {
  const s = lastSession(ex.id);
  const base = s && s.weight === weight ? s.reps : [];
  return Array.from({ length: sets }, (_, i) => base[i] ?? base[base.length - 1] ?? repMin);
}

function openExercise(id) {
  const ex = findEx(id);
  if (!ex) return;
  if (ex.warmup) openWarmup(ex);
  else openMain(ex);
}

function openMain(ex) {
  const meta = dayMeta(day())[ex.id];
  const draft = {
    weight: ex.weight, sets: ex.sets, repMin: ex.repMin, repMax: ex.repMax,
    increment: ex.increment, paused: !!ex.paused,
  };
  draft.reps = prefillReps(ex, draft.weight, draft.sets, draft.repMin);
  let touched = false; // reps edited but not logged
  let logged = false;

  const root = openSheet(`<div class="sheet c${meta.color}">
    <div class="sheet-head">
      <span class="badge">${meta.label}</span>
      <h3>${esc(ex.name || 'Unnamed')}</h3>
      <button class="done-btn ghost" data-close autofocus>Close</button>
    </div>
    <div id="ready"></div>
    ${stepperHTML('weight', 'Weight', 'kg', 'decimal')}
    <p class="hint ramp-hint" id="rampHint"></p>
    <div class="sub-h" id="targetH"></div>
    <div id="setRows"></div>
    <button class="btn primary" id="logBtn">Log session</button>
    <details id="settings">
      <summary>Settings</summary>
      ${stepperHTML('sets', 'Sets')}
      ${stepperHTML('repMin', 'Min reps')}
      ${stepperHTML('repMax', 'Max reps')}
      ${stepperHTML('increment', 'Increment', 'kg', 'decimal')}
      <label class="toggle"><input type="checkbox" id="paused"><span>Pause progression</span></label>
      <p class="hint">While paused, no "ready to increase" badge is shown.</p>
    </details>
    <section class="hist" id="hist"></section>
  </div>`, onClose);

  const specs = {
    weight: { get: () => draft.weight, set: (v) => { draft.weight = v; if (!touched) draft.reps = prefillReps(ex, v, draft.sets, draft.repMin); }, step: () => draft.increment || DEFAULT_INCREMENT, min: 0, start: 0 },
    sets: { get: () => draft.sets, set: (v) => { draft.sets = v; resizeReps(); }, step: 1, min: 1, max: 12, int: true, start: 3 },
    repMin: { get: () => draft.repMin, set: (v) => { draft.repMin = v; if (draft.repMax < v) draft.repMax = v; }, step: 1, min: 1, max: 100, int: true },
    repMax: { get: () => draft.repMax, set: (v) => { draft.repMax = v; if (draft.repMin > v) draft.repMin = v; }, step: 1, min: 1, max: 100, int: true },
    increment: { get: () => draft.increment, set: (v) => { draft.increment = v; }, step: 0.5, min: 0, max: 50 },
  };
  const specFor = (key) => {
    if (specs[key]) return specs[key];
    const m = /^rep(\d+)$/.exec(key || '');
    if (!m) return null;
    const i = Number(m[1]);
    return { get: () => draft.reps[i], set: (v) => { draft.reps[i] = v; touched = true; }, step: 1, min: 0, max: 200, int: true, start: draft.repMin };
  };

  function resizeReps() {
    const r = draft.reps;
    while (r.length < draft.sets) r.push(r.length ? r[r.length - 1] : draft.repMin);
    r.length = draft.sets;
  }

  function refresh() {
    const r = readiness({ ...ex, ...draft });
    $('#ready', root).innerHTML = !r ? '' : r.kind === 'kg'
      ? `<div class="ready-box"><p><b>Ready to increase.</b> Next: <b>${fmtNum(r.weight)} kg</b>, aim for ${r.reps} reps.</p>
         <button class="apply-btn" id="applyBtn">Apply</button></div>`
      : `<div class="ready-box"><p><b>Ready to progress.</b> Add reps beyond ${draft.repMax}, or add weight.</p></div>`;
    const ramp = rampUp(day(), ex, draft.weight);
    const rh = $('#rampHint', root);
    rh.hidden = !ramp;
    rh.textContent = ramp ? `Ramp-up: 1–2 light sets first (~50% and ~75% of working weight): ${rampText(ramp)}. Not logged.` : '';
    $('#targetH', root).innerHTML = `Reps per set <span class="muted">· target ${draft.repMin}–${draft.repMax}</span>`;
    const rows = $('#setRows', root);
    if (rows.children.length !== draft.sets) {
      rows.innerHTML = draft.reps.map((_, i) => stepperHTML('rep' + i, `Set ${i + 1}`)).join('');
    }
    $('#paused', root).checked = draft.paused;
    syncInputs(root, specFor);
    const apply = $('#applyBtn', root);
    if (apply) apply.onclick = applySuggestion;
  }

  function applySuggestion() {
    const r = readiness({ ...ex, ...draft });
    if (!r || r.kind !== 'kg') return;
    draft.weight = r.weight;
    draft.reps = Array(draft.sets).fill(draft.repMin);
    touched = false;
    commitSettings(ex, draft, false);
    save();
    render();
    refresh();
    renderHistory(ex.id, root);
    toast(`Weight set to ${fmtNum(r.weight)} kg`);
  }

  function logSession() {
    commitSettings(ex, draft, true);
    state.history.push({ type: 'session', exerciseId: ex.id, date: new Date().toISOString(), weight: draft.weight, reps: draft.reps.slice(0, draft.sets) });
    logged = true;
    save();
    render();
    toast('Session logged');
  }

  function onClose() {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (logged || !state.days.some((d) => d.exercises.includes(ex))) return;
    if (touched && confirm(`Log this session?\n\n${fmtNum(draft.weight)} kg · ${draft.reps.join(' · ')}`)) {
      logSession();
      return;
    }
    if (commitSettings(ex, draft, false)) { save(); render(); }
  }

  bindSteppers(root, specFor, () => refresh());
  $('#paused', root).addEventListener('change', (e) => { draft.paused = e.target.checked; refresh(); });
  $('#logBtn', root).addEventListener('click', () => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    logSession();
    closeSheet();
  });
  refresh();
  renderHistory(ex.id, root);
}

// Apply draft settings to the exercise. Records a 'change' history entry when weight, sets,
// range or increment changed (a weight change that comes with a logged session is recorded by the session itself).
function commitSettings(ex, draft, withSession) {
  const settingsChanged = ['sets', 'repMin', 'repMax', 'increment'].some((k) => ex[k] !== draft[k]);
  const weightChanged = ex.weight !== draft.weight;
  const pausedChanged = !!ex.paused !== draft.paused;
  if (!settingsChanged && !weightChanged && !pausedChanged) return false;
  Object.assign(ex, { weight: draft.weight, sets: draft.sets, repMin: draft.repMin, repMax: draft.repMax, increment: draft.increment, paused: draft.paused });
  if (settingsChanged || (weightChanged && !withSession)) {
    state.history.push({ type: 'change', exerciseId: ex.id, date: new Date().toISOString(), weight: ex.weight, sets: ex.sets, repMin: ex.repMin, repMax: ex.repMax, increment: ex.increment });
  }
  return true;
}

/* ---------- warm-up sheet ---------- */

function openWarmup(ex) {
  const draft = { weight: ex.weight, reps: ex.reps, sets: ex.sets };
  const root = openSheet(`<div class="sheet cw">
    <div class="sheet-head">
      <h3>${esc(ex.name || 'Unnamed')}</h3>
      <button class="done-btn" data-close autofocus>Done</button>
    </div>
    ${stepperHTML('weight', 'Weight', 'kg', 'decimal')}
    ${stepperHTML('reps', 'Reps')}
    ${stepperHTML('sets', 'Sets')}
    <p class="hint">Leave a field empty if it doesn't apply.</p>
    <section class="hist" id="hist"></section>
  </div>`, () => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (!state.days.some((d) => d.exercises.includes(ex))) return;
    if (ex.weight === draft.weight && ex.reps === draft.reps && ex.sets === draft.sets) return;
    Object.assign(ex, draft);
    state.history.push({ type: 'change', exerciseId: ex.id, date: new Date().toISOString(), weight: ex.weight, sets: ex.sets, reps: ex.reps });
    save();
    render();
    toast('Saved');
  });
  const specs = {
    weight: { get: () => draft.weight, set: (v) => { draft.weight = v; }, step: DEFAULT_INCREMENT, min: 0, nullable: true, start: 0 },
    reps: { get: () => draft.reps, set: (v) => { draft.reps = v; }, step: 1, min: 0, int: true, nullable: true, start: 1 },
    sets: { get: () => draft.sets, set: (v) => { draft.sets = v; }, step: 1, min: 0, int: true, nullable: true, start: 1 },
  };
  const specFor = (k) => specs[k];
  bindSteppers(root, specFor, () => syncInputs(root, specFor));
  syncInputs(root, specFor);
  renderHistory(ex.id, root);
}

/* ---------- history ---------- */

function sparkline(points) {
  if (points.length < 2) return '';
  const W = 300, H = 56, P = 4;
  const ys = points.map((p) => p.weight);
  const min = Math.min(...ys), max = Math.max(...ys);
  const span = max - min || 1;
  const xy = points.map((p, i) => [
    P + (i * (W - 2 * P)) / (points.length - 1),
    max === min ? H / 2 : H - P - ((p.weight - min) * (H - 2 * P)) / span,
  ]);
  const path = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const [lx, ly] = xy[xy.length - 1];
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="Weight over time">
    <path d="${path}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
    <circle cx="${lx}" cy="${ly}" r="3" fill="currentColor"/></svg>`;
}

function entryText(h) {
  if (h.type === 'session') return `<b>${fmtNum(h.weight)} kg</b> · ${h.reps.join(' · ')}`;
  const p = [];
  if (h.weight != null) p.push(`${fmtNum(h.weight)} kg`);
  if (h.repMin != null) p.push(`${h.sets ?? '?'} × ${h.repMin}–${h.repMax}`);
  else if (h.sets != null && h.reps != null) p.push(`${h.sets} × ${h.reps}`);
  else if (h.sets != null) p.push(`${h.sets} sets`);
  else if (h.reps != null) p.push(`${h.reps} reps`);
  return `<span class="tag">Changed</span> ${p.join(' · ') || 'cleared'}`;
}

function renderHistory(id, root) {
  const idx = [];
  state.history.forEach((h, i) => { if (h.exerciseId === id) idx.push(i); });
  const sessions = idx.map((i) => state.history[i]).filter((h) => h.type === 'session');
  let best = null;
  sessions.forEach((h) => { if (!best || h.weight > best.weight) best = h; });

  const el = $('#hist', root);
  if (!idx.length) {
    el.innerHTML = `<div class="hist-top"><h4>History</h4></div><p class="muted">No entries yet.</p>`;
    return;
  }
  el.innerHTML = `
    <div class="hist-top">
      <h4>History</h4>
      ${best ? `<span class="best">Best <b>${fmtNum(best.weight)} kg</b> <span class="muted">· ${fmtDate(best.date)}</span></span>` : ''}
    </div>
    ${sparkline(sessions)}
    <ul>${idx.slice().reverse().map((i) => {
      const h = state.history[i];
      return `<li class="${h.type}"><span class="d">${fmtDate(h.date)}</span><span class="v">${entryText(h)}</span>
        <button data-del="${i}" aria-label="Delete entry">✕</button></li>`;
    }).join('')}</ul>`;

  $$('[data-del]', el).forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.del);
    const h = state.history[i];
    if (!h || !confirm(`Delete the entry from ${fmtDate(h.date)} (${entryText(h).replace(/<[^>]+>/g, '')})?`)) return;
    state.history.splice(i, 1);
    save();
    renderHistory(id, root);
    render();
  }));
}

/* ---------- edit-exercise sheet ---------- */

function openEditExercise(id, isNew) {
  const d = day();
  const ex = d.exercises.find((e) => e.id === id);
  if (!ex) return;
  const originalName = ex.name;
  let removed = false;

  const draw = () => {
    const meta = dayMeta(d)[ex.id];
    const groupBtns = GROUPS.map((g) =>
      `<button class="c${GROUPS.indexOf(g) % PALETTE}" data-group="${g}" aria-pressed="${ex.group === g}">${g}</button>`).join('');
    const label = meta ? meta.label : '';
    $('#sheetBody').innerHTML = `
      <div class="sheet-head">
        <h3>${isNew ? 'New exercise' : 'Edit exercise'}</h3>
        <button class="done-btn" data-close ${isNew ? '' : 'autofocus'}>Done</button>
      </div>
      <label class="field">Name
        <input id="e-name" value="${esc(ex.name)}" placeholder="e.g. Cable row" autocomplete="off" enterkeyhint="done">
      </label>
      <div class="field">Section
        <div class="seg">
          <button data-sec="warm" aria-pressed="${!!ex.warmup}">Warm-up</button>
          <button data-sec="main" aria-pressed="${!ex.warmup}">Workout</button>
        </div>
      </div>
      ${ex.warmup ? '' : `<div class="field">Pair group ${label ? `<span class="muted">· shows as ${label}</span>` : ''}
        <div class="seg">${groupBtns}</div>
        <p class="hint">Exercises with the same letter form a superset (A1, A2…) and share a color. A letter used once is a single exercise.</p>
      </div>`}
      ${isNew ? '' : `<button class="btn danger" data-act="delete">Remove exercise</button>`}`;

    const name = $('#e-name');
    name.addEventListener('input', () => { ex.name = name.value; });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
    $$('[data-sec]', $('#sheetBody')).forEach((b) => b.addEventListener('click', () => {
      const warm = b.dataset.sec === 'warm';
      if (warm === !!ex.warmup) return;
      if (warm) {
        Object.assign(ex, { warmup: true, group: '', reps: ex.repMin ?? null });
        ['repMin', 'repMax', 'increment', 'paused'].forEach((k) => delete ex[k]);
      } else {
        const repMin = ex.reps || 8;
        Object.assign(ex, {
          warmup: false, group: nextFreeGroup(d, ex.id), weight: ex.weight ?? 0, sets: ex.sets || 3,
          repMin, repMax: repMin + 4, increment: DEFAULT_INCREMENT, paused: false,
        });
        delete ex.reps;
      }
      // move to the end of its new section
      d.exercises.splice(d.exercises.indexOf(ex), 1);
      d.exercises.push(ex);
      draw();
    }));
    $$('[data-group]', $('#sheetBody')).forEach((b) => b.addEventListener('click', () => {
      ex.group = b.dataset.group;
      draw();
    }));
    const del = $('[data-act="delete"]', $('#sheetBody'));
    if (del) del.addEventListener('click', () => {
      if (!confirm(`Remove "${ex.name}" from the routine?\n\nIts history is kept and included in backups.`)) return;
      removed = true;
      d.exercises.splice(d.exercises.indexOf(ex), 1);
      state.archived.push({ ...ex, dayId: d.id, removedAt: new Date().toISOString() });
      closeSheet();
    });
    if (isNew) setTimeout(() => name.focus(), 50);
  };

  openSheet('', () => {
    if (!removed) {
      ex.name = ex.name.trim();
      if (!ex.name) {
        if (isNew) d.exercises.splice(d.exercises.indexOf(ex), 1);
        else ex.name = originalName;
      }
    }
    save();
    render();
  });
  draw();
}

function addExercise(sec) {
  const d = day();
  const ex = sec === 'warm'
    ? { id: uid(), name: '', warmup: true, group: '', weight: null, sets: null, reps: null }
    : { id: uid(), name: '', warmup: false, group: nextFreeGroup(d), weight: 0, sets: 3, repMin: 8, repMax: 12, increment: DEFAULT_INCREMENT, paused: false };
  d.exercises.push(ex);
  openEditExercise(ex.id, true);
}

function move(id, dir) {
  const d = day();
  const ex = d.exercises.find((e) => e.id === id);
  const same = d.exercises.filter((e) => !!e.warmup === !!ex.warmup);
  const j = same.indexOf(ex) + dir;
  if (j < 0 || j >= same.length) return;
  const a = d.exercises.indexOf(ex), b = d.exercises.indexOf(same[j]);
  [d.exercises[a], d.exercises[b]] = [d.exercises[b], d.exercises[a]];
  save();
  render();
}

/* ---------- backup sheet ---------- */

function openMenu() {
  const last = state.lastBackup ? fmtDate(state.lastBackup) : 'never';
  const sessions = state.history.filter((h) => h.type === 'session').length;
  const persisted = ui.persisted === true ? 'Storage is persistent: the browser will not clear it on its own.'
    : ui.persisted === false ? 'Storage is not marked persistent yet. Installing the app to the home screen usually fixes this.'
    : '';
  openSheet(`<div class="sheet">
    <div class="sheet-head"><h3>Backup</h3><button class="done-btn" data-close autofocus>Close</button></div>
    <p>Last backup: <b>${last}</b><br><span class="muted">${sessions} logged sessions stored on this phone.</span></p>
    <button class="btn" data-act="export">Export backup (JSON file)</button>
    <label class="btn">Import backup…<input type="file" id="importFile" accept="application/json,.json"></label>
    <p class="hint">Import replaces everything on this phone with the backup file. Backups from older versions are upgraded automatically.</p>
    ${persisted ? `<p class="hint">${persisted}</p>` : ''}
  </div>`);
  $('#sheetBody [data-act="export"]').addEventListener('click', exportBackup);
  $('#importFile').addEventListener('change', (e) => { if (e.target.files[0]) importBackup(e.target.files[0]); });
}

function exportBackup() {
  const now = new Date();
  const data = {
    app: 'gym-routine', version: DATA_VERSION, exportedAt: now.toISOString(), createdAt: state.createdAt,
    days: state.days, history: state.history, archived: state.archived,
  };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `gym-backup-${ymd(now)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  state.lastBackup = now.toISOString();
  state.backupSnoozeUntil = null;
  save();
  closeSheet();
  render();
  toast('Backup downloaded');
}

async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { data = null; }
  if (!looksValid(data)) { toast('That file is not a valid backup'); return; }
  const when = data.exportedAt ? fmtDate(data.exportedAt) : 'an unknown date';
  if (!confirm(`Replace ALL data on this phone with the backup from ${when}?\n\n${data.history.length} history entries, ${data.days.length} days.`)) return;
  const up = upgrade({ ...data, createdAt: data.createdAt || new Date().toISOString() });
  up.lastBackup = new Date().toISOString();
  up.backupSnoozeUntil = null;
  state = up;
  ui.tab = Math.min(ui.tab, state.days.length - 1);
  save();
  closeSheet();
  render();
  toast('Backup restored');
}

/* ================= events ================= */

$$('.tab').forEach((b) => b.addEventListener('click', () => {
  ui.tab = Number(b.dataset.tab);
  localStorage.setItem(TAB_KEY, String(ui.tab));
  render();
  window.scrollTo(0, 0);
}));

$('#editBtn').addEventListener('click', () => { ui.edit = !ui.edit; render(); });
$('#menuBtn').addEventListener('click', openMenu);

$('#main').addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const id = t.dataset.id;
  switch (t.dataset.act) {
    case 'open': openExercise(id); break;
    case 'editEx': openEditExercise(id, false); break;
    case 'up': move(id, -1); break;
    case 'down': move(id, 1); break;
    case 'add': addExercise(t.dataset.sec); break;
    case 'export': exportBackup(); break;
    case 'snooze':
      state.backupSnoozeUntil = new Date(Date.now() + 7 * DAY_MS).toISOString();
      save();
      render();
      break;
  }
});

$('#main').addEventListener('change', (e) => {
  if (e.target.id === 'subtitle') {
    day().subtitle = e.target.value.trim();
    save();
  }
});

render();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
