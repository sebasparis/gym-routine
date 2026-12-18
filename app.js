'use strict';

/* ================= constants & seed ================= */

const KEY = 'gymRoutine.v1';
const TAB_KEY = 'gymRoutine.tab';
const DAY_MS = 864e5;
const BACKUP_DAYS = 30;
const GROUPS = 'ABCDEFGH'.split('');
const PALETTE = 6;

// warm-up: [name, sets, reps, weight]   main: [group, name, sets, reps, weight]
const SEED = [
  {
    subtitle: 'Upper body',
    warmup: [['Upper body mobility'], ['Push-ups'], ['Plank shoulder taps'], ['Plank up-downs']],
    main: [
      ['A', 'Flat barbell bench press', 3, 8, 40],
      ['A', 'Pronated-grip pull-up', 3, 6, 0],
      ['B', 'Barbell overhead press', 3, 12, 20],
      ['B', 'Pronated barbell row', 3, 8, 20],
      ['C', 'Dumbbell lateral raise', 3, 12, 5],
    ],
  },
  {
    subtitle: 'Lower body',
    warmup: [['Lower body mobility'], ['Mountain climbers'], ['Alternating hip hinges']],
    main: [
      ['A', 'Smith machine squat', 3, 8, 20],
      ['A', 'Standing Smith calf raise', 3, 12, 30],
      ['B', 'Deadlift', 3, 12, 10],
      ['B', 'Leg extension', 3, 12, 35],
      ['C', 'Lying leg curl', 3, 12, 35],
    ],
  },
  {
    subtitle: 'Upper body',
    warmup: [['Upper body mobility'], ['Russian twist with plate', 3, 12, 10], ['Burpees', 3, 12, 0]],
    main: [
      ['A', 'Smith incline bench press', 3, 8, 40],
      ['A', 'Supinated-grip lat pulldown', 3, 8, 45],
      ['B', 'Flat dumbbell fly', 3, 12, 10],
      ['B', 'Cable rope face pull', 3, 15, 15],
      ['C', 'Alternating dumbbell hammer curl', 3, 8, 12.5],
      ['C', 'Overhead dumbbell triceps extension', 3, 12, 22.5],
    ],
  },
  {
    subtitle: 'Lower body (glutes) + arms',
    warmup: [['Lower body mobility'], ['Forearm plank hold'], ['Forearm plank with front taps'], ['Tuck crunches']],
    main: [
      ['A', 'Barbell hip thrust', 3, 12, 30],
      ['A', 'Cable rope triceps pushdown', 3, 12, 20],
      ['B', 'Barbell lunge', 3, 12, 25],
      ['B', 'Barbell biceps curl', 3, 10, 15],
      ['C', 'Machine hip abduction', 3, 12, 20],
      ['C', 'Moonwalk', 3, 16, 0],
    ],
  },
];

/* ================= helpers ================= */

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const round2 = (n) => Math.round(n * 100) / 100;
const fmtNum = (n) => (n == null ? '' : String(round2(n)));
const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ================= storage ================= */

function buildSeed() {
  const now = new Date().toISOString();
  const history = [];
  const days = SEED.map((d, i) => {
    const exercises = [];
    const add = (name, warmup, group, sets, reps, weight) => {
      const id = uid();
      exercises.push({ id, name, warmup, group });
      if (sets != null || reps != null || weight != null) {
        history.push({ exerciseId: id, date: now, weight: weight ?? null, reps: reps ?? null, sets: sets ?? null });
      }
    };
    d.warmup.forEach(([n, s, r, w]) => add(n, true, '', s, r, w));
    d.main.forEach(([g, n, s, r, w]) => add(n, false, g, s, r, w));
    return { id: 'd' + (i + 1), name: 'Day ' + (i + 1), subtitle: d.subtitle, exercises };
  });
  return { version: 1, createdAt: now, lastBackup: null, backupSnoozeUntil: null, days, history };
}

function isValid(s) {
  return !!s && Array.isArray(s.days) && s.days.length > 0 && Array.isArray(s.history) &&
    s.days.every((d) => d && Array.isArray(d.exercises) &&
      d.exercises.every((e) => e && typeof e.id === 'string' && typeof e.name === 'string')) &&
    s.history.every((h) => h && typeof h.exerciseId === 'string' && typeof h.date === 'string');
}

function load() {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try {
      const s = JSON.parse(raw);
      if (isValid(s)) return s;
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

function currentMap() {
  const m = {};
  for (const h of state.history) m[h.exerciseId] = h; // history is chronological: last wins
  return m;
}
const currentOf = (id) => currentMap()[id] || null;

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

function valsHTML(v) {
  if (!v) return '';
  const parts = [];
  if (v.weight != null) parts.push(`<span><b>${fmtNum(v.weight)}</b><small>kg</small></span>`);
  if (v.sets != null && v.reps != null) parts.push(`<span><b>${v.sets}×${v.reps}</b></span>`);
  else if (v.sets != null) parts.push(`<span><b>${v.sets}</b><small>sets</small></span>`);
  else if (v.reps != null) parts.push(`<span><b>${v.reps}</b><small>reps</small></span>`);
  return parts.join('');
}

function listHTML(list, meta, cur) {
  return list.map((ex, i) => {
    const m = meta[ex.id];
    const cls = ex.warmup ? 'cw' : 'c' + m.color;
    const gap = !ex.warmup && i > 0 && list[i - 1].group !== ex.group ? ' gap' : '';
    const name = ex.name ? esc(ex.name) : 'Unnamed';
    return `<div class="row${gap}">
      <button class="card ${cls}" data-act="${ui.edit ? 'editEx' : 'log'}" data-id="${ex.id}">
        ${m ? `<span class="badge">${m.label}</span>` : ''}
        <span class="name${ex.name ? '' : ' empty'}">${name}</span>
        <span class="vals">${valsHTML(cur[ex.id])}</span>
      </button>
      ${ui.edit ? `<div class="move">
        <button data-act="up" data-id="${ex.id}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button data-act="down" data-id="${ex.id}" aria-label="Move down" ${i === list.length - 1 ? 'disabled' : ''}>↓</button>
      </div>` : ''}
    </div>`;
  }).join('');
}

function render() {
  const d = day();
  $$('.tab').forEach((b, i) => b.setAttribute('aria-selected', String(i === ui.tab)));
  $('#editBtn').setAttribute('aria-pressed', String(ui.edit));

  const cur = currentMap();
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
  if (ui.edit) html += `<p class="edit-hint">Tap an exercise to rename it, change its pair or delete it. Use the arrows to reorder.</p>`;

  if (warm.length || ui.edit) {
    html += `<h2 class="section-h">Warm-up</h2><div class="list">${listHTML(warm, meta, cur)}</div>`;
    if (ui.edit) html += `<button class="add-btn" data-act="add" data-sec="warm">+ Add warm-up exercise</button>`;
  }
  html += `<h2 class="section-h">Workout</h2><div class="list">${listHTML(main, meta, cur)}</div>`;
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
}
function closeSheet() { if (sheet.open) sheet.close(); }

sheet.addEventListener('close', () => {
  const f = onSheetClose;
  onSheetClose = null;
  if (f) f();
});
sheet.addEventListener('click', (e) => {
  if (e.target === sheet || e.target.closest('[data-close]')) closeSheet();
});

/* ---------- log sheet: steppers + history ---------- */

const FIELDS = [
  { key: 'weight', label: 'Weight', unit: 'kg', step: 2.5, mode: 'decimal', startAt: 0 },
  { key: 'reps', label: 'Reps', unit: '', step: 1, mode: 'numeric', startAt: 1 },
  { key: 'sets', label: 'Sets', unit: '', step: 1, mode: 'numeric', startAt: 1 },
];

function parseField(f, text) {
  const t = String(text).trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return undefined;
  return f.step === 1 ? Math.max(0, Math.round(n)) : Math.max(0, round2(n));
}

function openLog(id) {
  const ex = findEx(id);
  if (!ex) return;
  const meta = dayMeta(day())[id];
  const cur = currentOf(id) || { weight: null, reps: null, sets: null };
  const draft = { weight: cur.weight, reps: cur.reps, sets: cur.sets };
  const cls = ex.warmup ? 'cw' : 'c' + meta.color;

  const steppers = FIELDS.map((f) => `
    <div class="stepper" data-key="${f.key}">
      <label for="f-${f.key}">${f.label}${f.unit ? ` <small>${f.unit}</small>` : ''}</label>
      <div class="ctl">
        <button class="step" data-d="-1" aria-label="Decrease ${f.label.toLowerCase()}">−</button>
        <input id="f-${f.key}" inputmode="${f.mode}" autocomplete="off" enterkeyhint="done" placeholder="—" value="${fmtNum(draft[f.key])}">
        <button class="step" data-d="1" aria-label="Increase ${f.label.toLowerCase()}">+</button>
      </div>
    </div>`).join('');

  openSheet(`
    <div class="${cls}">
      <div class="sheet-head">
        ${meta ? `<span class="badge">${meta.label}</span>` : ''}
        <h3>${esc(ex.name || 'Unnamed')}</h3>
        <button class="done-btn" data-close autofocus>Done</button>
      </div>
      ${steppers}
      <section class="hist" id="hist"></section>
    </div>`, () => commitLog(id, draft));

  const body = $('#sheetBody');
  const fieldOf = (el) => FIELDS.find((f) => f.key === el.closest('.stepper').dataset.key);

  body.querySelectorAll('.step').forEach((btn) => btn.addEventListener('click', () => {
    const f = fieldOf(btn);
    const d = Number(btn.dataset.d);
    let v = draft[f.key];
    if (v == null) { if (d < 0) return; v = f.startAt; }
    else v = Math.max(0, round2(v + d * f.step));
    draft[f.key] = v;
    $(`#f-${f.key}`).value = fmtNum(v);
  }));
  body.querySelectorAll('.ctl input').forEach((inp) => {
    const f = fieldOf(inp);
    inp.addEventListener('input', () => {
      const v = parseField(f, inp.value);
      if (v !== undefined) draft[f.key] = v;
    });
    inp.addEventListener('blur', () => { inp.value = fmtNum(draft[f.key]); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    inp.addEventListener('focus', () => inp.select());
  });

  renderHistory(id, draft);
}

function commitLog(id, draft) {
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if (!state.days.some((d) => d.exercises.some((e) => e.id === id))) return;
  const cur = currentOf(id) || { weight: null, reps: null, sets: null };
  if (cur.weight === draft.weight && cur.reps === draft.reps && cur.sets === draft.sets) return;
  state.history.push({ exerciseId: id, date: new Date().toISOString(), weight: draft.weight, reps: draft.reps, sets: draft.sets });
  save();
  render();
  toast('Saved');
}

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
  const p = [];
  if (h.weight != null) p.push(`${fmtNum(h.weight)} kg`);
  if (h.sets != null && h.reps != null) p.push(`${h.sets} × ${h.reps}`);
  else if (h.sets != null) p.push(`${h.sets} sets`);
  else if (h.reps != null) p.push(`${h.reps} reps`);
  return p.join(' · ') || '<span class="muted">cleared</span>';
}

function renderHistory(id, draft) {
  const idx = [];
  state.history.forEach((h, i) => { if (h.exerciseId === id) idx.push(i); });
  const entries = idx.map((i) => state.history[i]);
  const weighted = entries.filter((h) => h.weight != null);
  let best = null;
  weighted.forEach((h) => { if (!best || h.weight > best.weight) best = h; });

  const el = $('#hist');
  if (!entries.length) {
    el.innerHTML = `<div class="hist-top"><h4>History</h4></div><p class="muted">No entries yet.</p>`;
    return;
  }
  el.innerHTML = `
    <div class="hist-top">
      <h4>History</h4>
      ${best ? `<span class="best">Best <b>${fmtNum(best.weight)} kg</b> <span class="muted">· ${fmtDate(best.date)}</span></span>` : ''}
    </div>
    ${sparkline(weighted)}
    <ul>${idx.slice().reverse().map((i) => {
      const h = state.history[i];
      return `<li><span class="d">${fmtDate(h.date)}</span><span class="v">${entryText(h)}</span>
        <button data-del="${i}" aria-label="Delete entry">✕</button></li>`;
    }).join('')}</ul>`;

  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.del);
    const h = state.history[i];
    if (!h || !confirm(`Delete the entry from ${fmtDate(h.date)} (${entryText(h).replace(/<[^>]+>/g, '')})?`)) return;
    state.history.splice(i, 1);
    save();
    // Reset the draft to the new current values so closing doesn't re-add the deleted entry.
    const cur = currentOf(id) || { weight: null, reps: null, sets: null };
    FIELDS.forEach((f) => { draft[f.key] = cur[f.key]; $(`#f-${f.key}`).value = fmtNum(cur[f.key]); });
    renderHistory(id, draft);
    render();
  }));
}

/* ---------- edit-exercise sheet ---------- */

function openEditExercise(id, isNew) {
  const d = day();
  const ex = d.exercises.find((e) => e.id === id);
  if (!ex) return;
  const originalName = ex.name;
  let deleted = false;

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
      ${isNew ? '' : `<button class="btn danger" data-act="delete">Delete exercise</button>`}`;

    const name = $('#e-name');
    name.addEventListener('input', () => { ex.name = name.value; });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
    $$('[data-sec]', $('#sheetBody')).forEach((b) => b.addEventListener('click', () => {
      const warm = b.dataset.sec === 'warm';
      if (warm === !!ex.warmup) return;
      ex.warmup = warm;
      ex.group = warm ? '' : nextFreeGroup(d, ex.id);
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
      const n = state.history.filter((h) => h.exerciseId === ex.id).length;
      if (!confirm(`Delete "${ex.name}"${n ? ` and its ${n} history entr${n === 1 ? 'y' : 'ies'}` : ''}? This cannot be undone.`)) return;
      deleted = true;
      d.exercises.splice(d.exercises.indexOf(ex), 1);
      state.history = state.history.filter((h) => h.exerciseId !== ex.id);
      closeSheet();
    });
    if (isNew) setTimeout(() => name.focus(), 50);
  };

  openSheet('', () => {
    if (!deleted) {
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
  const warm = sec === 'warm';
  const ex = { id: uid(), name: '', warmup: warm, group: warm ? '' : nextFreeGroup(d) };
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
  const persisted = ui.persisted === true ? 'Storage is persistent: the browser will not clear it on its own.'
    : ui.persisted === false ? 'Storage is not marked persistent yet. Installing the app to the home screen usually fixes this.'
    : '';
  openSheet(`
    <div class="sheet-head"><h3>Backup</h3><button class="done-btn" data-close autofocus>Close</button></div>
    <p>Last backup: <b>${last}</b><br><span class="muted">${state.history.length} history entries stored on this phone.</span></p>
    <button class="btn" data-act="export">Export backup (JSON file)</button>
    <label class="btn">Import backup…<input type="file" id="importFile" accept="application/json,.json"></label>
    <p class="hint">Import replaces everything on this phone with the backup file.</p>
    ${persisted ? `<p class="hint">${persisted}</p>` : ''}`);
  $('#sheetBody [data-act="export"]').addEventListener('click', exportBackup);
  $('#importFile').addEventListener('change', (e) => { if (e.target.files[0]) importBackup(e.target.files[0]); });
}

function exportBackup() {
  const now = new Date();
  const data = { app: 'gym-routine', version: 1, exportedAt: now.toISOString(), createdAt: state.createdAt, days: state.days, history: state.history };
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
  if (!isValid(data)) { toast('That file is not a valid backup'); return; }
  const when = data.exportedAt ? fmtDate(data.exportedAt) : 'an unknown date';
  if (!confirm(`Replace ALL data on this phone with the backup from ${when}?\n\n${data.history.length} history entries, ${data.days.length} days.`)) return;
  state = {
    version: 1,
    createdAt: data.createdAt || new Date().toISOString(),
    lastBackup: new Date().toISOString(),
    backupSnoozeUntil: null,
    days: data.days.map((d, i) => ({
      id: d.id || 'd' + (i + 1),
      name: d.name || 'Day ' + (i + 1),
      subtitle: d.subtitle || '',
      exercises: d.exercises.map((e) => ({ id: e.id, name: e.name, warmup: !!e.warmup, group: e.warmup ? '' : (GROUPS.includes(e.group) ? e.group : 'A') })),
    })),
    history: data.history.map((h) => ({
      exerciseId: h.exerciseId, date: h.date,
      weight: h.weight ?? null, reps: h.reps ?? null, sets: h.sets ?? null,
    })),
  };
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
    case 'log': openLog(id); break;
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
