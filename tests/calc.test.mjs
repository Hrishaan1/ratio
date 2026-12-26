// Hand-checked examples for the Ratio calculation core.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOTOR_GROUPS,
  findMotor,
  resolveMotor,
  overallRatio,
  stageRatio,
  computeDrivetrain,
  computeLift,
  toInches,
  mmToIn,
  fmt,
  fmtTime,
} from '../calc.js';

const near = (actual, expected, tol, label = '') => {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label} expected ${expected}, got ${actual} (tol ${tol})`,
  );
};

test('stage and train ratios multiply', () => {
  assert.equal(stageRatio(60, 40), 1.5);
  assert.equal(overallRatio([{ driven: 60, driving: 40 }, { driven: 48, driving: 24 }]), 3);
  assert.equal(overallRatio([]), 1);
  assert.equal(overallRatio([{ driven: 60, driving: 0 }]), null);
  assert.equal(overallRatio([{ driven: -1, driving: 2 }]), null);
});

test('motor presets match published specs', () => {
  const yj312 = findMotor('yj-312');
  assert.equal(yj312.rpm, 312);
  assert.equal(yj312.gearbox, '19.2:1');
  near(yj312.stallOzIn, 338, 1e-9);
  near(yj312.stallOzIn * 0.07200779, 24.34, 0.05, '312 RPM stall in kg·cm');

  const yj435 = findMotor('yj-435');
  assert.equal(yj435.rpm, 435);
  assert.equal(yj435.stallOzIn, 260);

  const yj6000 = findMotor('yj-6000');
  assert.equal(yj6000.rpm, 6000);
  near(yj6000.stallOzIn, 20.45, 1e-9);

  const yj223 = findMotor('yj-223');
  assert.equal(yj223.rpm, 223);
  assert.equal(yj223.stallOzIn, 530);

  // 2232 RPM is not a real goBILDA option.
  assert.equal(findMotor('yj-2232'), null);
  const yjIds = MOTOR_GROUPS[0].presets.map((p) => p.rpm);
  assert.deepEqual(yjIds, [6000, 1620, 1150, 435, 312, 223]);
});

test('REV UltraPlanetary presets match REV published values', () => {
  // 5:1 -> actual 5.23:1, 1147 RPM, 0.55 N·m
  const up5 = findMotor('up-5');
  near(up5.actualRatio, 5.2308, 0.001);
  near(up5.rpm, 1147.1, 0.2);
  near(up5.stallNm, 0.55, 0.005);

  // 20:1 (4:1 x 5:1) -> actual 18.93:1, 317 RPM, 1.98 N·m
  const up20 = findMotor('up-20');
  near(up20.actualRatio, 18.9304, 0.001);
  near(up20.rpm, 316.95, 0.1);
  near(up20.stallNm, 1.9877, 0.005);

  // 60:1 (3:1 x 4:1 x 5:1) -> actual 54.84:1, 109.5 RPM, 5.75 N·m
  const up60 = findMotor('up-60');
  near(up60.actualRatio, 54.837, 0.01);
  near(up60.rpm, 109.42, 0.1);
  near(up60.stallNm, 5.7579, 0.01);

  // 16:1 = 4:1 x 4:1 -> 13.1:1
  const up16 = findMotor('up-16');
  near(up16.actualRatio, 13.0975, 0.001);
});

test('EXAMPLE 1 — 312 RPM Yellow Jacket, 60/40 stage, 96 mm wheel', () => {
  const m = resolveMotor('yj-312');
  const r = computeDrivetrain({
    motorRpm: m.rpm,
    stallOzIn: m.stallOzIn,
    stages: [{ driven: 60, driving: 40 }],
    wheelIn: mmToIn(96),
  });
  assert.equal(r.ok, true);
  // R = 60/40 = 1.5 ; RPM = 312/1.5 = 208
  near(r.ratio, 1.5, 1e-12);
  near(r.outputRpm, 208, 1e-9);
  // D = 96/25.4 = 3.779528 in ; C = pi*D = 11.87375 in
  near(r.circumferenceIn, 11.87375, 1e-4);
  // v = 208 * 11.87375 / 60 = 41.1623 in/s ; m/s = *0.0254 = 1.0455
  near(r.speedInS, 41.1623, 1e-3);
  near(r.speedMs, 1.04552, 1e-4);
  // 144 in / 41.1623 = 3.4983 s ; 120 in -> 2.9153 s
  near(r.t144, 3.4983, 1e-3);
  near(r.t120, 2.9153, 1e-3);
  near(r.t144Real, 3.4983 / 0.8, 1e-3);
  // stall = 338 * 1.5 = 507 oz-in = 3.5802 N·m = 36.51 kg·cm
  near(r.stallOutOzIn, 507, 1e-9);
  near(r.stallOutNm, 3.5802, 1e-3);
  near(r.stallOutKgCm, 36.508, 1e-2);
  near(r.workingOzIn, 253.5, 1e-9);
  assert.equal(r.freeTorqueOzIn, 0);
  // ground thrust at stall = 507 / 1.88976 in = 268.3 oz = 16.77 lbf
  near(r.stallForceLbf, 16.77, 0.01);
});

test('EXAMPLE 2 — REV UltraPlanetary 20:1, no extra stage, 104 mm wheel', () => {
  const m = resolveMotor('up-20');
  const r = computeDrivetrain({
    motorRpm: m.rpm,
    stallOzIn: m.stallOzIn,
    stages: [],
    wheelIn: mmToIn(104),
  });
  assert.equal(r.ok, true);
  near(r.ratio, 1, 1e-12);
  near(r.outputRpm, 316.95, 0.1);
  // D = 4.094488 in ; C = 12.86321 in ; v = 316.95 * 12.86321 / 60 = 67.954 in/s
  near(r.circumferenceIn, 12.86321, 1e-4);
  near(r.speedInS, 67.954, 0.01);
  near(r.speedMs, 1.7260, 0.001);
  near(r.t144, 2.1191, 0.002);
  near(r.t120, 1.7659, 0.002);
  near(r.stallOutNm, 1.9877, 0.002);
  near(r.stallOutOzIn, 281.44, 0.05);
});

test('EXAMPLE 3 — 312 RPM, two stages 60/40 and 48/24, 4 in wheel', () => {
  const r = computeDrivetrain({
    motorRpm: 312,
    stallOzIn: 338,
    stages: [{ driven: 60, driving: 40 }, { driven: 48, driving: 24 }],
    wheelIn: 4,
  });
  assert.equal(r.ok, true);
  near(r.ratio, 3, 1e-12);
  near(r.outputRpm, 104, 1e-9);
  // v = 104 * pi * 4 / 60 = 21.7823 in/s
  near(r.speedInS, 21.7823, 1e-3);
  near(r.t144, 6.6111, 1e-3);
  near(r.stallOutOzIn, 1014, 1e-9);
  near(r.stallOutNm, 7.1604, 1e-3);
  // thrust = 1014 / 2 / 16 = 31.6875 lbf
  near(r.stallForceLbf, 31.6875, 1e-4);
});

test('EXAMPLE 4 — 435 RPM motor, 3:1 extra gearing, 0.5 in spool, 12 in lift', () => {
  const r = computeLift({
    kind: 'lift',
    motorRpm: 435,
    stallOzIn: 260,
    driven: 45,
    driving: 15,
    spoolIn: 0.5,
    heightIn: 12,
  });
  assert.equal(r.ok, true);
  near(r.ratio, 3, 1e-12);
  near(r.outputRpm, 145, 1e-9);
  near(r.omega, 15.184366, 1e-3);        // 145 * 2pi / 60
  near(r.ropeSpeedInS, 7.592183, 1e-4);  // omega * 0.5
  near(r.ropeSpeedMs, 0.192841, 1e-4);
  near(r.timeIdeal, 1.580573, 1e-3);     // 12 / 7.592183
  near(r.timeReal, 1.580573 / 0.8, 1e-3);
  near(r.stallOutOzIn, 780, 1e-9);
  near(r.stallOutNm, 5.5080, 1e-3);
  near(r.stallForceOz, 1560, 1e-9);      // 780 / 0.5
  near(r.stallForceLbf, 97.5, 1e-9);     // 1560 / 16
  near(r.stallForceKg, 44.225, 0.01);
  near(r.revolutions, 12 / (Math.PI), 1e-9);
});

test('EXAMPLE 5 — 312 RPM motor, no extra gearing, 12 in arm, 8 in lift', () => {
  const r = computeLift({
    kind: 'arm',
    motorRpm: 312,
    stallOzIn: 338,
    driven: 1,
    driving: 1,
    armIn: 12,
    heightIn: 8,
  });
  assert.equal(r.ok, true);
  near(r.outputRpm, 312, 1e-9);
  near(r.omega, 32.6726, 1e-3);          // 312 * 2pi / 60
  near(r.tipSpeedInS, 392.07, 0.01);     // omega * 12
  near(r.theta, 0.729728, 1e-5);         // asin(8/12)
  near(r.thetaDeg, 41.8103, 1e-3);
  near(r.arcIn, 8.75673, 1e-4);          // 12 * theta
  near(r.timeIdeal, 0.022334, 1e-5);     // theta / omega
  near(r.timeReal, 0.022334 / 0.8, 1e-5);
  near(r.stallOutOzIn, 338, 1e-9);
  near(r.stallForceOz, 28.1667, 1e-3);   // 338 / 12
  near(r.stallForceLbf, 1.76042, 1e-4);
  near(r.stallForceKg, 0.79852, 1e-4);
  assert.equal(r.reachable, true);
});

test('arm cannot lift higher than its own length from level', () => {
  const r = computeLift({
    kind: 'arm',
    motorRpm: 312,
    stallOzIn: 338,
    driven: 1,
    driving: 1,
    armIn: 10,
    heightIn: 15,
  });
  assert.equal(r.ok, true);
  assert.equal(r.reachable, false);
  near(r.liftH, 10, 1e-9);
  near(r.theta, Math.PI / 2, 1e-9);
  near(r.timeIdeal, (Math.PI / 2) / (312 * 2 * Math.PI / 60), 1e-9);
});

test('bad input returns ok:false with a reason', () => {
  assert.equal(computeDrivetrain({ motorRpm: 312, stallOzIn: 338, stages: [{ driven: 0, driving: 20 }], wheelIn: 4 }).ok, false);
  assert.equal(computeDrivetrain({ motorRpm: 0, stallOzIn: 338, stages: [], wheelIn: 4 }).ok, false);
  assert.equal(computeDrivetrain({ motorRpm: 312, stallOzIn: 338, stages: [], wheelIn: -1 }).ok, false);
  assert.equal(computeLift({ kind: 'lift', motorRpm: 435, stallOzIn: 260, driven: 45, driving: 0, spoolIn: 0.5, heightIn: 12 }).ok, false);
  assert.equal(computeLift({ kind: 'lift', motorRpm: 435, stallOzIn: 260, driven: 1, driving: 1, spoolIn: 0, heightIn: 12 }).ok, false);
  assert.equal(computeLift({ kind: 'arm', motorRpm: 435, stallOzIn: 260, driven: 1, driving: 1, armIn: 0, heightIn: 12 }).ok, false);
  assert.equal(computeLift({ kind: 'lift', motorRpm: 435, stallOzIn: 260, driven: 1, driving: 1, spoolIn: 0.5, heightIn: 0 }).ok, false);
});

test('unit helpers and custom motor', () => {
  near(toInches(96, 'mm'), 96 / 25.4, 1e-12);
  near(toInches(4, 'in'), 4, 1e-12);
  const m = resolveMotor('custom', { rpm: 5000, stallOzIn: 100 });
  assert.equal(m.rpm, 5000);
  assert.equal(m.stallOzIn, 100);
  assert.equal(resolveMotor('custom', { rpm: 'x', stallOzIn: 100 }), null);
  assert.equal(fmt(1234.567, 1), '1,234.6');
  assert.equal(fmt(NaN), '—');
  assert.equal(fmtTime(3.4983), '3.50 s');
  assert.equal(fmtTime(12.34), '12.3 s');
  assert.equal(fmtTime(140), '140 s');
});
