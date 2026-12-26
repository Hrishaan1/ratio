// Ratio — UI, drawing and animation. Pure client-side; no network calls.

import {
  MOTOR_GROUPS,
  WHEEL_PRESETS,
  CUSTOM_MOTOR_ID,
  FIELD_12FT_IN,
  FIELD_10FT_IN,
  REAL_SPEED_FACTOR,
  findMotor,
  resolveMotor,
  stageRatio,
  computeDrivetrain,
  computeLift,
  toInches,
  fromInches,
  fmt,
  trim,
  fmtTime,
  OZIN_TO_KGCM,
} from './calc.js';
import { renderResults, renderMath, renderTitleBlock } from './views.js';
import { renderSchematic, setFigNote, initScenes } from './scenes.js';

// ---------------------------------------------------------------------------
// Constants and state
// ---------------------------------------------------------------------------

const STORE_CURRENT = 'ratio.current.v2';
const STORE_SAVED = 'ratio.saved.v2';
const STORE_THEME = 'ratio.theme.v1';
const MAX_STAGES = 5;
const MAX_SAVED = 10;

const MODE_INFO = {
  drive: { label: 'DRIVETRAIN', fig: 'DRIVETRAIN, SIDE VIEW', dwg: 'RATIO-DRV-01', defaultName: 'COMPETITION DRIVE' },
  lift: { label: 'LINEAR LIFT', fig: 'LINEAR LIFT — SPOOL & ROPE', dwg: 'RATIO-LFT-01', defaultName: 'LIFT ASSEMBLY' },
  arm: { label: 'ARM', fig: 'ARM — PIVOT & LOAD', dwg: 'RATIO-ARM-01', defaultName: 'ARM ASSEMBLY' },
};

function defaultState() {
  return {
    mode: 'drive',
    name: MODE_INFO.drive.defaultName,
    motorId: 'yj-312',
    customMotor: { rpm: '6000', stall: '100' },
    drive: {
      stages: [{ driven: '60', driving: '40', kind: 'gear' }],
      wheelPreset: '96mm',
      wheelCustom: { value: '3.5', unit: 'in' },
    },
    lift: {
      gearing: { driven: '45', driving: '15' },
      spool: { value: '0.5', unit: 'in' },
      height: { value: '12', unit: 'in' },
    },
    arm: {
      gearing: { driven: '60', driving: '12' },
      arm: { value: '12', unit: 'in' },
      height: { value: '8', unit: 'in' },
    },
  };
}

let state = defaultState();
let savedItems = [];

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

const cleanNum = (v, fallback) => {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return v.trim();
  return String(fallback);
};

const clone = (obj) => JSON.parse(JSON.stringify(obj));

const prefersReducedMotion = typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function ratioText(driven, driving) {
  const r = stageRatio(driven, driving);
  return r === null ? '— : 1' : `${fmt(r, 2)} : 1`;
}

function todayISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function stamp(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode or full: ignore */ }
}

// ---------------------------------------------------------------------------
// Hydrate / compute
// ---------------------------------------------------------------------------

function hydrate(raw) {
  const s = defaultState();
  if (!raw || typeof raw !== 'object') return s;

  if (MODE_INFO[raw.mode]) s.mode = raw.mode;
  if (typeof raw.name === 'string') s.name = raw.name.slice(0, 34);
  if (raw.motorId === CUSTOM_MOTOR_ID || findMotor(raw.motorId)) s.motorId = raw.motorId;
  if (raw.customMotor && typeof raw.customMotor === 'object') {
    s.customMotor = {
      rpm: cleanNum(raw.customMotor.rpm, '6000'),
      stall: cleanNum(raw.customMotor.stall, '100'),
    };
  }

  const d = raw.drive;
  if (d && typeof d === 'object') {
    if (Array.isArray(d.stages)) {
      s.drive.stages = d.stages.slice(0, MAX_STAGES).map((x) => ({
        driven: cleanNum(x?.driven, '1'),
        driving: cleanNum(x?.driving, '1'),
        kind: x?.kind === 'sprocket' ? 'sprocket' : 'gear',
      }));
    }
    if (typeof d.wheelPreset === 'string' && (d.wheelPreset === 'custom' || WHEEL_PRESETS.some((p) => p.id === d.wheelPreset))) {
      s.drive.wheelPreset = d.wheelPreset;
    }
    if (d.wheelCustom && typeof d.wheelCustom === 'object') {
      s.drive.wheelCustom = {
        value: cleanNum(d.wheelCustom.value, '3.5'),
        unit: d.wheelCustom.unit === 'mm' ? 'mm' : 'in',
      };
    }
  }

  for (const mode of ['lift', 'arm']) {
    const src = raw[mode];
    if (!src || typeof src !== 'object') continue;
    const dst = s[mode];
    if (src.gearing && typeof src.gearing === 'object') {
      dst.gearing = {
        driven: cleanNum(src.gearing.driven, dst.gearing.driven),
        driving: cleanNum(src.gearing.driving, dst.gearing.driving),
      };
    }
    if (src.height && typeof src.height === 'object') {
      dst.height = { value: cleanNum(src.height.value, dst.height.value), unit: src.height.unit === 'mm' ? 'mm' : 'in' };
    }
    if (mode === 'lift' && src.spool && typeof src.spool === 'object') {
      dst.spool = { value: cleanNum(src.spool.value, dst.spool.value), unit: src.spool.unit === 'mm' ? 'mm' : 'in' };
    }
    if (mode === 'arm' && src.arm && typeof src.arm === 'object') {
      dst.arm = { value: cleanNum(src.arm.value, dst.arm.value), unit: src.arm.unit === 'mm' ? 'mm' : 'in' };
    }
  }
  return s;
}

function resolveWheelIn(st) {
  const w = st.drive;
  if (w.wheelPreset === 'custom') return toInches(w.wheelCustom.value, w.wheelCustom.unit);
  const p = WHEEL_PRESETS.find((x) => x.id === w.wheelPreset) || WHEEL_PRESETS[0];
  return p.inch;
}

// Compute the active result for any state snapshot (used for saved summaries too).
function computeFor(st) {
  const motor = resolveMotor(st.motorId, { rpm: st.customMotor.rpm, stallOzIn: st.customMotor.stall });
  if (!motor) return { ok: false, reason: 'Enter a motor free speed > 0 and a stall torque ≥ 0.' };

  if (st.mode === 'drive') {
    return computeDrivetrain({
      motorRpm: motor.rpm,
      stallOzIn: motor.stallOzIn,
      stages: st.drive.stages.map((s) => ({ driven: s.driven, driving: s.driving })),
      wheelIn: resolveWheelIn(st),
    });
  }

  const m = st[st.mode];
  return computeLift({
    kind: st.mode,
    motorRpm: motor.rpm,
    stallOzIn: motor.stallOzIn,
    driven: m.gearing.driven,
    driving: m.gearing.driving,
    spoolIn: m.spool ? toInches(m.spool.value, m.spool.unit) : undefined,
    armIn: m.arm ? toInches(m.arm.value, m.arm.unit) : undefined,
    heightIn: toInches(m.height.value, m.height.unit),
  });
}

// ---------------------------------------------------------------------------
// Build fixed input widgets
// ---------------------------------------------------------------------------

function buildMotorSelect() {
  let html = '';
  for (const g of MOTOR_GROUPS) {
    html += `<optgroup label="${esc(g.label)}">`;
    for (const p of g.presets) {
      html += `<option value="${esc(p.id)}">${esc(p.label)} · ${esc(trim(p.rpm, 1))} RPM</option>`;
    }
    html += '</optgroup>';
  }
  html += '<optgroup label="Your own numbers"><option value="custom">Custom motor (free speed + stall torque)</option></optgroup>';
  $('motorSelect').innerHTML = html;
}

function buildWheelChips() {
  const list = [
    ...WHEEL_PRESETS.map((p) => ({ id: p.id, main: p.label, sub: p.note })),
    { id: 'custom', main: 'Custom', sub: 'any size' },
  ];
  $('wheelChips').innerHTML = list
    .map((w) => `<button type="button" class="chip" data-wheel="${esc(w.id)}" aria-pressed="false">${esc(w.main)}<small>${esc(w.sub)}</small></button>`)
    .join('');
}

function renderStages() {
  const wrap = $('stages');
  wrap.innerHTML = state.drive.stages.map((s, i) => `
    <div class="stage" data-index="${i}">
      <div class="stage-top">
        <span class="stage-name">STAGE ${String(i + 1).padStart(2, '0')}</span>
        <div class="seg" role="group" aria-label="Stage ${i + 1} type">
          <button type="button" data-kind="gear" aria-pressed="${s.kind !== 'sprocket'}">GEAR</button>
          <button type="button" data-kind="sprocket" aria-pressed="${s.kind === 'sprocket'}">SPROCKET</button>
        </div>
        <button type="button" class="icon-btn" data-act="remove" aria-label="Remove stage ${i + 1}" title="Remove stage ${i + 1}">×</button>
      </div>
      <div class="stage-grid">
        <label class="mini">DRIVEN TEETH
          <input data-field="driven" type="number" inputmode="numeric" min="1" step="1" value="${esc(s.driven)}" autocomplete="off">
        </label>
        <label class="mini">DRIVING TEETH
          <input data-field="driving" type="number" inputmode="numeric" min="1" step="1" value="${esc(s.driving)}" autocomplete="off">
        </label>
        <div class="stage-ratio">
          <span class="mini-label">RATIO</span>
          <output class="ratio-out">${ratioText(s.driven, s.driving)}</output>
        </div>
      </div>
    </div>`).join('');
  $('addStage').disabled = state.drive.stages.length >= MAX_STAGES;
}

// ---------------------------------------------------------------------------
// Sync inputs from state
// ---------------------------------------------------------------------------

function syncCustomMotor() {
  $('customMotor').hidden = state.motorId !== CUSTOM_MOTOR_ID;
}

function syncWheel() {
  document.querySelectorAll('#wheelChips .chip').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.wheel === state.drive.wheelPreset));
  });
  $('wheelCustom').hidden = state.drive.wheelPreset !== 'custom';
}

function activeMech() {
  return state[state.mode === 'arm' ? 'arm' : 'lift'];
}

function syncModeUI() {
  // Tabs
  document.querySelectorAll('.mode-tab').forEach((tab) => {
    const on = tab.dataset.mode === state.mode;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
  });

  // Mode-only fields
  document.querySelectorAll('[data-modes]').forEach((el) => {
    el.hidden = !el.dataset.modes.split(' ').includes(state.mode);
  });

  // Lift / arm labels and values
  const isArm = state.mode === 'arm';
  $('loadLabel').textContent = isArm ? 'Arm length' : 'Spool radius';
  $('loadHint').textContent = isArm ? 'pivot to load center' : 'axle center to rope';
  $('loadAria').textContent = isArm ? 'Arm length' : 'Spool radius';
  $('heightLabel').textContent = isArm ? 'Height to lift' : 'Lift height';
  $('heightHint').textContent = isArm ? 'arm starts level · max = arm length' : 'from start to finish';
  $('heightAria').textContent = isArm ? 'Height to lift' : 'Lift height';

  const m = activeMech();
  const load = m[isArm ? 'arm' : 'spool'];
  $('loadValue').value = load.value;
  $('loadUnit').value = load.unit;
  $('heightValue').value = m.height.value;
  $('heightUnit').value = m.height.unit;
  $('liftDriven').value = m.gearing.driven;
  $('liftDriving').value = m.gearing.driving;
  $('liftRatio').textContent = ratioText(m.gearing.driven, m.gearing.driving);

  $('figTitle').textContent = MODE_INFO[state.mode].fig;
}

function syncAllInputs() {
  $('motorSelect').value = state.motorId;
  syncCustomMotor();
  $('customRpm').value = state.customMotor.rpm;
  $('customStall').value = state.customMotor.stall;
  syncWheel();
  $('wheelCustomValue').value = state.drive.wheelCustom.value;
  $('wheelCustomUnit').value = state.drive.wheelCustom.unit;
  $('setupName').value = state.name;
  renderStages();
  syncModeUI();
}

// ---------------------------------------------------------------------------
// Update: compute -> render everything
// ---------------------------------------------------------------------------

function update() {
  const motor = resolveMotor(state.motorId, { rpm: state.customMotor.rpm, stallOzIn: state.customMotor.stall });
  const result = computeFor(state);

  renderMotorSpec(motor);
  renderResults(result, state);
  renderMath(result, motor, state);
  renderTitleBlock(state, MODE_INFO[state.mode], todayISO());
  renderSchematic(result, state);
  setFigNote(result, state);

  storageSet(STORE_CURRENT, JSON.stringify(state));
}

function renderMotorSpec(motor) {
  const el = $('motorSpec');
  if (!motor) {
    el.innerHTML = '<b>Custom motor:</b> enter a free speed above 0 RPM and a stall torque of 0 oz-in or more.';
    return;
  }
  const kgcm = motor.stallOzIn * OZIN_TO_KGCM;
  const gear = motor.custom ? 'no gearbox' : `gearbox ${esc(motor.gearbox)}`;
  el.innerHTML = `<b>${esc(motor.label)}</b> · ${gear} · free <b>${esc(trim(motor.rpm, 1))} RPM</b> · stall <b>${esc(trim(motor.stallOzIn, 1))} oz-in</b> (${fmt(motor.stallNm, 2)} N·m, ${fmt(kgcm, 1)} kg·cm)` +
    (motor.note ? ` · ${esc(motor.note)}` : '');
}

// ---------------------------------------------------------------------------
// Saved setups (localStorage)
// ---------------------------------------------------------------------------

function loadSaved() {
  try {
    const parsed = JSON.parse(storageGet(STORE_SAVED) || '[]');
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x === 'object' && x.id && x.state) : [];
  } catch {
    return [];
  }
}

function persistSaved() {
  storageSet(STORE_SAVED, JSON.stringify(savedItems.slice(0, MAX_SAVED)));
}

function summarize(st, r) {
  if (!r.ok) return 'Incomplete setup';
  if (st.mode === 'drive') {
    return `${fmt(r.ratio, 2)}:1 · ${fmt(r.outputRpm, 1)} RPM · ${fmt(r.speedInS, 1)} in/s · ${fmtTime(r.t144)} over 12 ft`;
  }
  if (st.mode === 'lift') {
    return `${fmt(r.ratio, 2)}:1 · ${fmt(r.outputRpm, 1)} RPM · ${fmt(r.heightIn, 2)} in in ${fmtTime(r.timeIdeal)} · ${fmt(r.stallForceLbf, 1)} lbf stall`;
  }
  return `${fmt(r.ratio, 2)}:1 · ${fmt(r.outputRpm, 1)} RPM · ${fmt(r.liftH, 2)} in in ${fmtTime(r.timeIdeal)} · ${fmt(r.stallForceLbf, 2)} lbf at tip`;
}

function renderSaved() {
  const host = $('saved');
  $('savedCount').textContent = savedItems.length
    ? `${savedItems.length} SAVED ON THIS DEVICE`
    : 'SAVED ON THIS DEVICE';
  if (!savedItems.length) {
    host.innerHTML = '<p class="empty">No saved setups yet. Type a name in the spec sheet and press <b>SAVE SETUP</b>. Setups stay in this browser on this device, so they are here the next time you open Ratio at the field.</p>';
    return;
  }
  host.innerHTML = savedItems.map((it) => `
    <div class="saved-item">
      <div class="saved-info">
        <div class="saved-name">${esc(it.name || 'UNTITLED SETUP')}</div>
        <div class="saved-meta">${esc((MODE_INFO[it.mode] || MODE_INFO.drive).label)} · ${esc(stamp(it.savedAt))}<br>${esc(it.summary || '')}</div>
      </div>
      <div class="saved-actions">
        <button type="button" class="btn small" data-saved-act="load" data-id="${esc(it.id)}">LOAD</button>
        <button type="button" class="btn small danger" data-saved-act="delete" data-id="${esc(it.id)}" aria-label="Delete ${esc(it.name || 'setup')}">DELETE</button>
      </div>
    </div>`).join('');
}

let statusTimer = 0;
function setStatus(msg) {
  const el = $('saveStatus');
  el.textContent = msg;
  window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => { el.textContent = ''; }, 3200);
}

function saveCurrent() {
  let name = (state.name || '').trim();
  if (!name) {
    name = MODE_INFO[state.mode].defaultName;
    state.name = name;
    $('setupName').value = name;
  }
  const snap = clone(state);
  snap.name = name;
  const result = computeFor(snap);
  const item = {
    id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name,
    mode: snap.mode,
    savedAt: new Date().toISOString(),
    state: snap,
    summary: summarize(snap, result),
  };
  // Replace an older entry with the same name in the same mode.
  savedItems = savedItems.filter((x) => !(x.name.toLowerCase() === name.toLowerCase() && x.mode === snap.mode));
  savedItems.unshift(item);
  savedItems = savedItems.slice(0, MAX_SAVED);
  persistSaved();
  renderSaved();
  renderTitleBlock(state, MODE_INFO[state.mode], todayISO());
  setStatus(`SAVED ✓ “${name}”`);
}

function loadSetup(id) {
  const item = savedItems.find((x) => x.id === id);
  if (!item) return;
  state = hydrate(clone(item.state));
  syncAllInputs();
  update();
  setStatus(`LOADED “${item.name}”`);
  const target = document.querySelector('.drawing');
  if (target && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
  }
}

// ---------------------------------------------------------------------------
// Theme
// ---------------------------------------------------------------------------

function setTheme(theme) {
  const t = theme === 'vellum' ? 'vellum' : 'blueprint';
  document.documentElement.dataset.theme = t;
  $('themeBtn').textContent = t === 'vellum' ? 'PAPER: VELLUM' : 'PAPER: BLUEPRINT';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'vellum' ? '#efe8d6' : '#0a3568');
  storageSet(STORE_THEME, t);
}

// ---------------------------------------------------------------------------
// Mode switching
// ---------------------------------------------------------------------------

function setMode(mode) {
  if (!MODE_INFO[mode] || mode === state.mode) return;
  const oldDefault = MODE_INFO[state.mode].defaultName;
  const newDefault = MODE_INFO[mode].defaultName;
  const curName = (state.name || '').trim();
  if (!curName || curName.toUpperCase() === oldDefault.toUpperCase()) {
    state.name = newDefault;
    $('setupName').value = newDefault;
  }
  state.mode = mode;
  syncModeUI();
  update();
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

function convertEntryUnit(entry, newUnit) {
  const inches = toInches(entry.value, entry.unit);
  entry.unit = newUnit === 'mm' ? 'mm' : 'in';
  if (Number.isFinite(inches)) entry.value = String(Number(fromInches(inches, entry.unit).toFixed(3)));
}

function bindEvents() {
  // Mode tabs
  document.querySelectorAll('.mode-tab').forEach((tab) => {
    tab.addEventListener('click', () => setMode(tab.dataset.mode));
    tab.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const tabs = [...document.querySelectorAll('.mode-tab')];
      const i = tabs.indexOf(tab);
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
      next.focus();
      setMode(next.dataset.mode);
    });
  });

  // Theme
  $('themeBtn').addEventListener('click', () => {
    setTheme(document.documentElement.dataset.theme === 'vellum' ? 'blueprint' : 'vellum');
  });

  // Motor
  $('motorSelect').addEventListener('change', (e) => {
    state.motorId = e.target.value;
    syncCustomMotor();
    update();
  });
  $('customRpm').addEventListener('input', (e) => { state.customMotor.rpm = e.target.value; update(); });
  $('customStall').addEventListener('input', (e) => { state.customMotor.stall = e.target.value; update(); });

  // Wheel
  $('wheelChips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-wheel]');
    if (!btn) return;
    state.drive.wheelPreset = btn.dataset.wheel;
    syncWheel();
    update();
  });
  $('wheelCustomValue').addEventListener('input', (e) => { state.drive.wheelCustom.value = e.target.value; update(); });
  $('wheelCustomUnit').addEventListener('change', (e) => {
    convertEntryUnit(state.drive.wheelCustom, e.target.value);
    $('wheelCustomValue').value = state.drive.wheelCustom.value;
    update();
  });

  // Stages
  $('stages').addEventListener('input', (e) => {
    const row = e.target.closest('.stage');
    const field = e.target.dataset.field;
    if (!row || !field) return;
    const i = Number(row.dataset.index);
    if (!state.drive.stages[i]) return;
    state.drive.stages[i][field] = e.target.value;
    const s = state.drive.stages[i];
    const out = row.querySelector('.ratio-out');
    if (out) out.textContent = ratioText(s.driven, s.driving);
    update();
  });
  $('stages').addEventListener('click', (e) => {
    const row = e.target.closest('.stage');
    if (!row) return;
    const i = Number(row.dataset.index);
    if (!state.drive.stages[i]) return;
    const kindBtn = e.target.closest('[data-kind]');
    if (kindBtn) {
      state.drive.stages[i].kind = kindBtn.dataset.kind;
      row.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b === kindBtn)));
      update();
      return;
    }
    if (e.target.closest('[data-act="remove"]')) {
      state.drive.stages.splice(i, 1);
      renderStages();
      update();
    }
  });
  $('addStage').addEventListener('click', () => {
    if (state.drive.stages.length >= MAX_STAGES) return;
    state.drive.stages.push({ driven: '48', driving: '24', kind: 'gear' });
    renderStages();
    update();
    const rows = $('stages').querySelectorAll('.stage');
    const lastRow = rows[rows.length - 1];
    const input = lastRow && lastRow.querySelector('[data-field="driven"]');
    if (input) input.focus();
  });

  // Lift / arm inputs
  const loadKey = () => (state.mode === 'arm' ? 'arm' : 'spool');
  $('loadValue').addEventListener('input', (e) => { activeMech()[loadKey()].value = e.target.value; update(); });
  $('loadUnit').addEventListener('change', (e) => {
    convertEntryUnit(activeMech()[loadKey()], e.target.value);
    $('loadValue').value = activeMech()[loadKey()].value;
    update();
  });
  $('heightValue').addEventListener('input', (e) => { activeMech().height.value = e.target.value; update(); });
  $('heightUnit').addEventListener('change', (e) => {
    convertEntryUnit(activeMech().height, e.target.value);
    $('heightValue').value = activeMech().height.value;
    update();
  });
  $('liftDriven').addEventListener('input', (e) => {
    activeMech().gearing.driven = e.target.value;
    $('liftRatio').textContent = ratioText(activeMech().gearing.driven, activeMech().gearing.driving);
    update();
  });
  $('liftDriving').addEventListener('input', (e) => {
    activeMech().gearing.driving = e.target.value;
    $('liftRatio').textContent = ratioText(activeMech().gearing.driven, activeMech().gearing.driving);
    update();
  });

  // Setup name + save
  $('setupName').addEventListener('input', (e) => {
    state.name = e.target.value;
    update();
  });
  $('saveBtn').addEventListener('click', saveCurrent);

  // Saved list
  $('saved').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-saved-act]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.savedAct === 'load') {
      loadSetup(id);
    } else if (btn.dataset.savedAct === 'delete') {
      savedItems = savedItems.filter((x) => x.id !== id);
      persistSaved();
      renderSaved();
    }
  });
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

function init() {
  buildMotorSelect();
  buildWheelChips();
  setTheme(storageGet(STORE_THEME) || 'blueprint');
  savedItems = loadSaved();

  let stored = null;
  try { stored = JSON.parse(storageGet(STORE_CURRENT) || 'null'); } catch { stored = null; }
  state = hydrate(stored);

  bindEvents();
  syncAllInputs();
  renderSaved();
  update();
  initScenes();
}

init();
