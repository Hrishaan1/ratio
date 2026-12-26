// Ratio — pure calculation core.
// No DOM, no storage. Runs in the browser and in Node (for tests).

export const OZIN_TO_NM = 0.0070615518;      // 1 oz-in  = 0.00706155 N·m
export const OZIN_TO_KGCM = 0.07200779;      // 1 oz-in  = 0.0720078 kg·cm
export const OZIN_PER_NM = 1 / OZIN_TO_NM;   // 141.612 oz-in per N·m
export const IN_PER_MM = 1 / 25.4;
export const LB_PER_KG = 2.20462262;
export const LB_PER_OZ = 1 / 16;

// Rough "real robot" factor: a loaded FTC drivetrain usually runs at about
// 80% of its free speed. Used only for the optional expected-time number.
export const REAL_SPEED_FACTOR = 0.8;

export const FIELD_12FT_IN = 144; // 12 ft
export const FIELD_10FT_IN = 120; // 10 ft

export const WHEEL_PRESETS = [
  { id: '96mm', label: '96 mm', inch: 96 * IN_PER_MM, note: '3.78 in' },
  { id: '104mm', label: '104 mm', inch: 104 * IN_PER_MM, note: '4.09 in' },
  { id: '4in', label: '4 in', inch: 4, note: '101.6 mm' },
  { id: '3in', label: '3 in', inch: 3, note: '76.2 mm' },
];

// ---------------------------------------------------------------------------
// Motor presets. Every preset gives the speed and stall torque AT THE OUTPUT
// OF THE MOTOR'S OWN GEARBOX (12 V), so the gear train in the app is added
// on top of that output.
// ---------------------------------------------------------------------------

// goBILDA 5202 / 5203 Yellow Jacket. Numbers from goBILDA product spec tables.
const YELLOW_JACKET = [
  { id: 'yj-6000', rpm: 6000, gearbox: '1:1', stallOzIn: 20.45, label: 'Yellow Jacket 6000 RPM', note: '5203 only · the 5202 version is discontinued' },
  { id: 'yj-1620', rpm: 1620, gearbox: '3.7:1', stallOzIn: 75.8, label: 'Yellow Jacket 1620 RPM', note: '' },
  { id: 'yj-1150', rpm: 1150, gearbox: '5.2:1', stallOzIn: 109, label: 'Yellow Jacket 1150 RPM', note: '' },
  { id: 'yj-435', rpm: 435, gearbox: '13.7:1', stallOzIn: 260, label: 'Yellow Jacket 435 RPM', note: '' },
  { id: 'yj-312', rpm: 312, gearbox: '19.2:1', stallOzIn: 338, label: 'Yellow Jacket 312 RPM', note: '' },
  { id: 'yj-223', rpm: 223, gearbox: '26.9:1', stallOzIn: 530, label: 'Yellow Jacket 223 RPM', note: 'closest real option to 2232 RPM · goBILDA posts 38.0 kg·cm' },
];

// REV UltraPlanetary on the REV HD Hex motor (6000 RPM free, 0.105 N·m stall).
// Cartridge actual ratios (REV manual): 3:1 = 84:29, 4:1 = 76:21, 5:1 = 68:13.
// Overall gearbox ratio = product of the cartridge ratios. Free speed and stall
// torque at the gearbox output = motor values divided / multiplied by that ratio.
const HD_HEX_RPM = 6000;
const HD_HEX_STALL_NM = 0.105;
const UP_CARTRIDGES = [
  { nominal: 3, num: 84, den: 29 },
  { nominal: 4, num: 76, den: 21 },
  { nominal: 5, num: 68, den: 13 },
];

function ultraPlanetaryPresets() {
  const combos = [];
  const add = (list) => combos.push(list);
  for (const a of UP_CARTRIDGES) {
    add([a]);
    for (const b of UP_CARTRIDGES) {
      if (b.nominal < a.nominal) continue;
      add([a, b]);
      for (const c of UP_CARTRIDGES) {
        if (c.nominal < b.nominal) continue;
        add([a, b, c]);
      }
    }
  }
  return combos.map((combo) => {
    const nominal = combo.reduce((p, c) => p * c.nominal, 1);
    const actual = combo.reduce((p, c) => p * (c.num / c.den), 1);
    const rpm = HD_HEX_RPM / actual;
    const stallNm = HD_HEX_STALL_NM * actual;
    const stack = combo.map((c) => `${c.nominal}:1`).join(' × ');
    return {
      id: `up-${nominal}`,
      rpm,
      gearbox: actual.toFixed(2) + ':1',
      stallOzIn: stallNm * OZIN_PER_NM,
      stallNm,
      label: `UltraPlanetary ${nominal}:1 → ${actual.toFixed(2)}:1`,
      note: `cartridges ${stack}`,
      actualRatio: actual,
    };
  }).sort((a, b) => a.actualRatio - b.actualRatio);
}

export const MOTOR_GROUPS = [
  {
    key: 'gobilda',
    label: 'goBILDA 5202 / 5203 Yellow Jacket',
    presets: YELLOW_JACKET.map((m) => ({
      ...m,
      series: 'goBILDA 5202/5203',
      stallNm: m.stallOzIn * OZIN_TO_NM,
    })),
  },
  {
    key: 'rev',
    label: 'REV UltraPlanetary + HD Hex motor',
    presets: ultraPlanetaryPresets().map((m) => ({ ...m, series: 'REV UltraPlanetary' })),
  },
];

export const CUSTOM_MOTOR_ID = 'custom';

export function findMotor(id) {
  for (const group of MOTOR_GROUPS) {
    const hit = group.presets.find((p) => p.id === id);
    if (hit) return hit;
  }
  return null;
}

// Resolve the motor block: a preset, or the custom free speed + stall torque.
export function resolveMotor(motorId, custom = {}) {
  if (motorId === CUSTOM_MOTOR_ID) {
    const rpm = Number(custom.rpm);
    const stall = Number(custom.stallOzIn);
    if (!(rpm > 0) || !(stall >= 0)) return null;
    return {
      id: CUSTOM_MOTOR_ID,
      label: 'Custom motor',
      note: 'values you entered',
      gearbox: '—',
      rpm,
      stallOzIn: stall,
      stallNm: stall * OZIN_TO_NM,
      series: 'Custom',
      custom: true,
    };
  }
  return findMotor(motorId);
}

// ---------------------------------------------------------------------------
// Units helpers
// ---------------------------------------------------------------------------

export function toInches(value, unit) {
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  return unit === 'mm' ? n * IN_PER_MM : n;
}

export function fromInches(inches, unit) {
  return unit === 'mm' ? inches * 25.4 : inches;
}

export function mmToIn(mm) {
  return Number(mm) * IN_PER_MM;
}

// ---------------------------------------------------------------------------
// Gear train math
// ---------------------------------------------------------------------------

export function stageRatio(driven, driving) {
  const d = Number(driven);
  const g = Number(driving);
  if (!(d > 0) || !(g > 0)) return null;
  return d / g;
}

export function overallRatio(stages) {
  if (!Array.isArray(stages) || stages.length === 0) return 1;
  let total = 1;
  for (const s of stages) {
    const r = stageRatio(s.driven, s.driving);
    if (r === null) return null;
    total *= r;
  }
  return total;
}

// Drivetrain: motor output -> gear train -> wheel.
// Returns { ok: false, reason } when a value is missing or not physical.
export function computeDrivetrain({ motorRpm, stallOzIn, stages, wheelIn }) {
  const rpm = Number(motorRpm);
  const stall = Number(stallOzIn);
  const D = Number(wheelIn);
  const ratio = overallRatio(stages);

  if (ratio === null) {
    return { ok: false, reason: 'Each stage needs teeth on driven > 0 and teeth on driving > 0.' };
  }
  if (!(rpm > 0) || !(stall >= 0) || !(D > 0)) {
    return { ok: false, reason: 'Enter a motor free speed > 0, a stall torque ≥ 0, and a wheel diameter > 0.' };
  }

  const stageRatios = (stages || []).map((s) => stageRatio(s.driven, s.driving));
  const outputRpm = rpm / ratio;
  const circumferenceIn = Math.PI * D;
  const speedInS = (outputRpm * circumferenceIn) / 60;
  const speedMs = speedInS * 0.0254;

  const stallOutOzIn = stall * ratio;
  const stallOutNm = stallOutOzIn * OZIN_TO_NM;
  const stallOutKgCm = stallOutOzIn * OZIN_TO_KGCM;
  const workingOzIn = stallOutOzIn / 2;
  const workingNm = workingOzIn * OZIN_TO_NM;

  // Thrust the wheel can push with at stall (ideal, no slip):
  // torque [oz-in] / radius [in] = oz-force, / 16 = lbf.
  const stallForceLbf = (stallOutOzIn / (D / 2)) * LB_PER_OZ;

  const slow = speedInS * REAL_SPEED_FACTOR;

  return {
    ok: true,
    ratio,
    stageRatios,
    motorRpm: rpm,
    stallOzIn: stall,
    wheelIn: D,
    wheelMm: D * 25.4,
    outputRpm,
    revPerSec: outputRpm / 60,
    circumferenceIn,
    speedInS,
    speedMs,
    stallOutOzIn,
    stallOutNm,
    stallOutKgCm,
    workingOzIn,
    workingNm,
    freeTorqueOzIn: 0,
    stallForceLbf,
    t144: FIELD_12FT_IN / speedInS,
    t120: FIELD_10FT_IN / speedInS,
    t144Real: FIELD_12FT_IN / slow,
    t120Real: FIELD_10FT_IN / slow,
  };
}

// Lift or arm: motor output -> extra gearing -> spool (rope) or arm (pivot).
// kind: 'lift' = spool with rope, 'arm' = rotating arm that starts level.
export function computeLift({
  kind = 'lift',
  motorRpm,
  stallOzIn,
  driven = 1,
  driving = 1,
  spoolIn,
  armIn,
  heightIn,
}) {
  const rpm = Number(motorRpm);
  const stall = Number(stallOzIn);
  const ratio = stageRatio(driven, driving);
  const h = Number(heightIn);

  if (ratio === null) {
    return { ok: false, reason: 'Extra gearing needs teeth on driven > 0 and teeth on driving > 0. Use 1 / 1 for no extra gearing.' };
  }
  if (!(rpm > 0) || !(stall >= 0)) {
    return { ok: false, reason: 'Enter a motor free speed > 0 and a stall torque ≥ 0.' };
  }
  if (!(h > 0)) {
    return { ok: false, reason: 'Enter a height to lift > 0.' };
  }

  const outputRpm = rpm / ratio;
  const omega = (outputRpm * 2 * Math.PI) / 60; // rad/s
  const stallOutOzIn = stall * ratio;
  const stallOutNm = stallOutOzIn * OZIN_TO_NM;

  if (kind === 'arm') {
    const L = Number(armIn);
    if (!(L > 0)) {
      return { ok: false, reason: 'Enter an arm length > 0.' };
    }
    const reachable = h <= L + 1e-9;
    const liftH = Math.min(h, L);
    const theta = Math.asin(Math.min(liftH / L, 1)); // rad above level
    const arcIn = L * theta;
    const tipSpeedInS = omega * L;
    const timeIdeal = theta / omega;
    const timeReal = timeIdeal / REAL_SPEED_FACTOR;
    const stallForceOz = stallOutOzIn / L;
    const stallForceLbf = stallForceOz * LB_PER_OZ;
    return {
      ok: true,
      kind,
      ratio,
      motorRpm: rpm,
      stallOzIn: stall,
      armIn: L,
      heightIn: h,
      liftH,
      reachable,
      outputRpm,
      omega,
      tipSpeedInS,
      tipSpeedMs: tipSpeedInS * 0.0254,
      ropeSpeedInS: tipSpeedInS, // generic "output speed" slot for the UI
      arcIn,
      theta,
      thetaDeg: (theta * 180) / Math.PI,
      timeIdeal,
      timeReal,
      stallOutOzIn,
      stallOutNm,
      stallOutKgCm: stallOutOzIn * OZIN_TO_KGCM,
      stallForceOz,
      stallForceLbf,
      stallForceKg: stallForceLbf * 0.45359237,
      maxHeightIn: L,
    };
  }

  // Linear lift with a spool and rope.
  const r = Number(spoolIn);
  if (!(r > 0)) {
    return { ok: false, reason: 'Enter a spool radius > 0.' };
  }
  const speedInS = omega * r;
  const timeIdeal = h / speedInS;
  const timeReal = timeIdeal / REAL_SPEED_FACTOR;
  const stallForceOz = stallOutOzIn / r;
  const stallForceLbf = stallForceOz * LB_PER_OZ;
  return {
    ok: true,
    kind: 'lift',
    ratio,
    motorRpm: rpm,
    stallOzIn: stall,
    spoolIn: r,
    spoolMm: r * 25.4,
    heightIn: h,
    outputRpm,
    omega,
    ropeSpeedInS: speedInS,
    ropeSpeedMs: speedInS * 0.0254,
    tipSpeedInS: speedInS,
    timeIdeal,
    timeReal,
    revolutions: h / (2 * Math.PI * r),
    stallOutOzIn,
    stallOutNm,
    stallOutKgCm: stallOutOzIn * OZIN_TO_KGCM,
    stallForceOz,
    stallForceLbf,
    stallForceKg: stallForceLbf * 0.45359237,
  };
}

// ---------------------------------------------------------------------------
// Number formatting for the sheet
// ---------------------------------------------------------------------------

export function fmt(n, digits = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  if (abs !== 0 && abs < 0.01) return n.toExponential(2);
  return n.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

// Compact form for inputs and labels: up to `digits` decimals, no trailing zeros.
export function trim(n, digits = 3) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const s = Number(n).toFixed(digits);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

export function fmtTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  if (seconds >= 100) return fmt(seconds, 0) + ' s';
  if (seconds >= 10) return fmt(seconds, 1) + ' s';
  return fmt(seconds, 2) + ' s';
}
