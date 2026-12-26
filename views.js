// Ratio — results readout, the step-by-step math and the title block.
// View code only: takes the state and the computed result, returns HTML strings.

import {
  REAL_SPEED_FACTOR,
  FIELD_12FT_IN,
  FIELD_10FT_IN,
  fmt,
  trim,
  fmtTime,
} from './calc.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

function tile(label, value, unit, sub, accent = false) {
  return `<div class="tile${accent ? ' is-accent' : ''}">
    <div class="tile-label">${label}</div>
    <div class="tile-value">${value}${unit ? `<span class="unit">${unit}</span>` : ''}</div>
    ${sub ? `<div class="tile-sub">${sub}</div>` : ''}
  </div>`;
}

export function renderResults(r, state) {
  const host = $('results');
  if (!r.ok) {
    host.innerHTML = `<p class="mini-note"><b>Waiting for numbers.</b> ${esc(r.reason)}</p>`;
    return;
  }

  if (r.kind === undefined) {
    // ---- Drivetrain ----
    const stageCount = r.stageRatios.length;
    const stageTxt = stageCount === 0
      ? 'no extra stages · direct drive'
      : `${stageCount} stage${stageCount > 1 ? 's' : ''} · ${state.drive.stages.map((s) => `${esc(trim(Number(s.driven), 1))}/${esc(trim(Number(s.driving), 1))}`).join(' × ')}`;
    host.innerHTML = `
      <div class="tiles">
        ${tile('Overall reduction', `${fmt(r.ratio, 2)}`, ': 1', stageTxt)}
        ${tile('Output shaft speed', fmt(r.outputRpm, 1), 'RPM', `= ${fmt(r.revPerSec, 2)} rev/s`, true)}
        ${tile('Wheel surface speed', fmt(r.speedInS, 2), 'in/s', `= ${fmt(r.speedMs, 3)} m/s · wheel ⌀ ${fmt(r.wheelIn, 2)} in (${fmt(r.wheelMm, 1)} mm)`)}
        ${tile('Stall torque · est.', fmt(r.stallOutOzIn, 0), 'oz-in', `= ${fmt(r.stallOutNm, 2)} N·m · ${fmt(r.stallOutKgCm, 1)} kg·cm`)}
      </div>
      <div class="field-times">
        <div class="ft-head"><span class="ft-title">TIME TO CROSS THE FIELD</span><span class="ft-note">straight line · full throttle</span></div>
        <div class="ft-row">
          <div class="ft-name">12 FT<small>144 in · full field</small></div>
          <div class="ft-ideal">${fmtTime(r.t144)}</div>
          <div class="ft-real">≈ <b>${fmtTime(r.t144Real)}</b> at ${Math.round(REAL_SPEED_FACTOR * 100)}% speed</div>
        </div>
        <div class="ft-row">
          <div class="ft-name">10 FT<small>120 in · room for the robot</small></div>
          <div class="ft-ideal">${fmtTime(r.t120)}</div>
          <div class="ft-real">≈ <b>${fmtTime(r.t120Real)}</b> at ${Math.round(REAL_SPEED_FACTOR * 100)}% speed</div>
        </div>
      </div>
      <p class="mini-note"><b>Torque:</b> free torque is 0 oz-in (no load). Rough working torque ≈ ½ stall = <b>${fmt(r.workingOzIn, 0)} oz-in</b> (${fmt(r.workingNm, 2)} N·m). Stall push at the ground ≈ <b>${fmt(r.stallForceLbf, 1)} lbf</b> for one motor, ideal with no slip.</p>`;
    return;
  }

  if (r.kind === 'lift') {
    const halfLbf = r.stallForceLbf / 2;
    host.innerHTML = `
      <div class="tiles">
        ${tile('Output shaft speed', fmt(r.outputRpm, 1), 'RPM', `= ${fmt(r.outputRpm / 60, 2)} rev/s`, true)}
        ${tile('Rope speed', fmt(r.ropeSpeedInS, 2), 'in/s', `= ${fmt(r.ropeSpeedMs, 3)} m/s · spool r ${fmt(r.spoolIn, 2)} in (${fmt(r.spoolMm, 1)} mm)`)}
        ${tile(`Time to lift ${fmt(r.heightIn, 2)} in`, fmtTime(r.timeIdeal), '', `≈ ${fmtTime(r.timeReal)} at ${Math.round(REAL_SPEED_FACTOR * 100)}% speed · ${fmt(r.revolutions, 2)} spool turns`)}
        ${tile('Stall torque at spool', fmt(r.stallOutOzIn, 0), 'oz-in', `= ${fmt(r.stallOutNm, 2)} N·m · ${fmt(r.stallOutKgCm, 1)} kg·cm`)}
        ${tile('Stall load on rope', fmt(r.stallForceLbf, 1), 'lbf', `≈ ${fmt(r.stallForceKg, 1)} kg · ideal, at full power`)}
      </div>
      <p class="mini-note"><b>How to read the load:</b> ${fmt(r.stallForceLbf, 1)} lbf is the hanging weight that stops the motor at full power. Free torque is 0 oz-in. A rough working load is ≈ ½ stall = <b>${fmt(halfLbf, 1)} lbf</b> (${fmt(halfLbf * 0.45359237, 1)} kg). Friction makes the real limit lower.</p>`;
    return;
  }

  // ---- Arm ----
  const halfLbf = r.stallForceLbf / 2;
  const timeTitle = r.reachable
    ? `Time to lift ${fmt(r.liftH, 2)} in`
    : `Time to reach ${fmt(r.liftH, 2)} in (max)`;
  host.innerHTML = `
    ${r.reachable ? '' : `<div class="warn">An arm that starts level can lift at most its own length: ${fmt(r.armIn, 2)} in. The numbers below are for ${fmt(r.liftH, 2)} in, the arm pointing straight up.</div>`}
    <div class="tiles">
      ${tile('Arm shaft speed', fmt(r.outputRpm, 1), 'RPM', `= ${fmt(r.outputRpm / 60, 2)} rev/s`, true)}
      ${tile('Tip speed', fmt(r.tipSpeedInS, 2), 'in/s', `= ${fmt(r.tipSpeedMs, 3)} m/s · arm L ${fmt(r.armIn, 2)} in`)}
      ${tile(timeTitle, fmtTime(r.timeIdeal), '', `= ${fmt(r.thetaDeg, 1)}° swing · ≈ ${fmtTime(r.timeReal)} at ${Math.round(REAL_SPEED_FACTOR * 100)}% speed · arc ${fmt(r.arcIn, 2)} in`)}
      ${tile('Stall torque at pivot', fmt(r.stallOutOzIn, 0), 'oz-in', `= ${fmt(r.stallOutNm, 2)} N·m · ${fmt(r.stallOutKgCm, 1)} kg·cm`)}
      ${tile('Stall force at tip', fmt(r.stallForceLbf, 2), 'lbf', `≈ ${fmt(r.stallForceKg, 2)} kg · arm level · ideal`)}
    </div>
    <p class="mini-note"><b>How to read the load:</b> the tip force is largest when the arm is level (horizontal). Free torque is 0 oz-in. A rough working load is ≈ ½ stall = <b>${fmt(halfLbf, 2)} lbf</b> (${fmt(halfLbf * 0.45359237, 2)} kg) at the tip with the arm level.</p>`;
}

// ---------------------------------------------------------------------------
// Show the work
// ---------------------------------------------------------------------------

function step(no, title, formula, subst, note) {
  return `<div class="step">
    <div class="step-no">${no}</div>
    <div>
      <div class="step-title">${title}</div>
      <div class="formula">${formula}</div>
      ${subst ? `<div class="subst">${subst}</div>` : ''}
      ${note ? `<div class="note">${note}</div>` : ''}
    </div>
  </div>`;
}

const timeNum = (t) => fmt(t, t < 1 ? 3 : 2);

export function renderMath(r, motor, state) {
  const host = $('math');
  if (!r.ok) {
    host.innerHTML = `<div class="warn">${esc(r.reason)} Fix that value and the steps will appear here.</div>`;
    return;
  }

  if (r.kind === undefined) {
    const stages = state.drive.stages;
    const stageSteps = stages.map((s, i) => {
      const sr = r.stageRatios[i];
      return `R${i + 1} = ${esc(trim(Number(s.driven), 2))} ÷ ${esc(trim(Number(s.driving), 2))} = <em>${fmt(sr, 3)}</em>`;
    });

    let html = '';
    html += step('01', 'Stage ratios',
      'Rᵢ = teeth driven ÷ teeth driving',
      stageSteps.length ? stageSteps.join('<br>') : 'No gear stages → direct drive → R = <em>1.000</em>',
      '');

    html += step('02', 'Overall reduction',
      'R = R₁ × R₂ × … × Rₙ',
      stages.length === 1
        ? `R = R₁ = <em>${fmt(r.ratio, 3)} : 1</em>`
        : stages.length > 1
          ? `R = ${r.stageRatios.map((x) => fmt(x, 3)).join(' × ')} = <em>${fmt(r.ratio, 3)} : 1</em>`
          : 'R = <em>1.000 : 1</em>',
      motor && !motor.custom
        ? `The motor preset (${esc(motor.label)}) already includes its ${esc(motor.gearbox)} gearbox, so it is not multiplied again.`
        : '');

    html += step('03', 'Output shaft speed',
      'RPM_out = RPM_motor ÷ R',
      `RPM_out = ${esc(trim(r.motorRpm, 2))} RPM ÷ ${fmt(r.ratio, 3)} = <em>${fmt(r.outputRpm, 2)} RPM</em> = ${fmt(r.revPerSec, 2)} rev/s`);

    html += step('04', 'Wheel circumference',
      'D [in] = D [mm] × 0.03937 · C = π × D',
      `D = ${fmt(r.wheelMm, 2)} mm ÷ 25.4 = ${fmt(r.wheelIn, 4)} in<br>C = π × ${fmt(r.wheelIn, 4)} in = <em>${fmt(r.circumferenceIn, 4)} in</em>`);

    html += step('05', 'Wheel surface speed',
      'v [in/s] = RPM_out × C ÷ 60 · v [m/s] = v [in/s] × 0.0254',
      `v = ${fmt(r.outputRpm, 2)} rev/min × ${fmt(r.circumferenceIn, 4)} in/rev ÷ 60 s/min = <em>${fmt(r.speedInS, 3)} in/s</em><br>v = ${fmt(r.speedInS, 3)} × 0.0254 = <em>${fmt(r.speedMs, 4)} m/s</em>`);

    html += step('06', 'Stall torque at the wheel',
      'τ_stall = τ_motor × R · 1 oz-in = 0.0070616 N·m',
      `τ_stall = ${esc(trim(r.stallOzIn, 2))} oz-in × ${fmt(r.ratio, 3)} = <em>${fmt(r.stallOutOzIn, 1)} oz-in</em><br>= ${fmt(r.stallOutOzIn, 1)} × 0.0070616 = <em>${fmt(r.stallOutNm, 3)} N·m</em> = ${fmt(r.stallOutKgCm, 1)} kg·cm`,
      `Free torque = 0 oz-in (no load). Rough working torque ≈ ½ stall = ${fmt(r.workingOzIn, 1)} oz-in (${fmt(r.workingNm, 3)} N·m). Real torque is lower because of friction and gearbox losses.`);

    html += step('07', 'Time to cross the field',
      't = distance ÷ v',
      `12 ft = ${FIELD_12FT_IN} in → t = ${FIELD_12FT_IN} ÷ ${fmt(r.speedInS, 3)} = <em>${timeNum(r.t144)} s</em><br>10 ft = ${FIELD_10FT_IN} in → t = ${FIELD_10FT_IN} ÷ ${fmt(r.speedInS, 3)} = <em>${timeNum(r.t120)} s</em>`,
      `At ${Math.round(REAL_SPEED_FACTOR * 100)}% of free speed (a more realistic robot): ${timeNum(r.t144Real)} s over 12 ft and ${timeNum(r.t120Real)} s over 10 ft.`);

    html += `<p class="cite">Preset motor numbers come from the goBILDA and REV Robotics spec tables (12 V, free speed, stall torque). Ideal math: no friction, no load sag, flat ground, straight line.</p>`;
    host.innerHTML = html;
    return;
  }

  const g = state[state.mode === 'arm' ? 'arm' : 'lift'].gearing;
  const motorNote = motor && !motor.custom
    ? `The motor preset (${esc(motor.label)}) already includes its ${esc(motor.gearbox)} gearbox.`
    : '';

  let html = '';
  html += step('01', 'Extra gear ratio',
    'R_g = teeth driven ÷ teeth driving',
    `R_g = ${esc(trim(Number(g.driven), 2))} ÷ ${esc(trim(Number(g.driving), 2))} = <em>${fmt(r.ratio, 3)}</em>`,
    motorNote);

  html += step('02', 'Output shaft speed',
    'RPM_out = RPM_motor ÷ R_g · ω = RPM_out × 2π ÷ 60',
    `RPM_out = ${esc(trim(r.motorRpm, 2))} RPM ÷ ${fmt(r.ratio, 3)} = <em>${fmt(r.outputRpm, 2)} RPM</em><br>ω = ${fmt(r.outputRpm, 2)} × 2π ÷ 60 = <em>${fmt(r.omega, 3)} rad/s</em>`,
    'rad/s means radians per second. One full turn is 2π rad.');

  if (r.kind === 'lift') {
    html += step('03', 'Rope speed',
      'v = ω × r',
      `v = ${fmt(r.omega, 3)} rad/s × ${fmt(r.spoolIn, 3)} in = <em>${fmt(r.ropeSpeedInS, 3)} in/s</em><br>v = ${fmt(r.ropeSpeedInS, 3)} × 0.0254 = <em>${fmt(r.ropeSpeedMs, 4)} m/s</em>`);

    html += step('04', 'Time to lift',
      't = h ÷ v',
      `t = ${fmt(r.heightIn, 2)} in ÷ ${fmt(r.ropeSpeedInS, 3)} in/s = <em>${timeNum(r.timeIdeal)} s</em>`,
      `At ${Math.round(REAL_SPEED_FACTOR * 100)}% of free speed: ${timeNum(r.timeReal)} s. Spool turns needed: h ÷ (2π × r) = ${fmt(r.revolutions, 2)} rev.`);

    html += step('05', 'Stall torque at the spool',
      'τ_stall = τ_motor × R_g',
      `τ_stall = ${esc(trim(r.stallOzIn, 2))} oz-in × ${fmt(r.ratio, 3)} = <em>${fmt(r.stallOutOzIn, 1)} oz-in</em><br>= ${fmt(r.stallOutNm, 3)} N·m = ${fmt(r.stallOutKgCm, 1)} kg·cm`,
      'Free torque = 0 oz-in (no load).');

    html += step('06', 'Stall load on the rope',
      'F = τ_stall ÷ r · 16 oz = 1 lbf',
      `F = ${fmt(r.stallOutOzIn, 1)} oz-in ÷ ${fmt(r.spoolIn, 3)} in = ${fmt(r.stallForceOz, 1)} oz = <em>${fmt(r.stallForceLbf, 2)} lbf</em> ≈ ${fmt(r.stallForceKg, 2)} kg`,
      `This is the hanging weight that stalls the motor at full power, ideal with no friction. Rough working load ≈ ½ stall = ${fmt(r.stallForceLbf / 2, 2)} lbf (${fmt(r.stallForceKg / 2, 2)} kg).`);
  } else {
    html += step('03', 'Tip speed',
      'v_tip = ω × L',
      `v_tip = ${fmt(r.omega, 3)} rad/s × ${fmt(r.armIn, 3)} in = <em>${fmt(r.tipSpeedInS, 3)} in/s</em><br>v_tip = ${fmt(r.tipSpeedInS, 3)} × 0.0254 = <em>${fmt(r.tipSpeedMs, 4)} m/s</em>`);

    html += step('04', 'Lift angle',
      'θ = arcsin(h ÷ L)',
      r.reachable
        ? `θ = arcsin(${fmt(r.liftH, 2)} ÷ ${fmt(r.armIn, 2)}) = ${fmt(r.theta, 4)} rad = <em>${fmt(r.thetaDeg, 2)}°</em>`
        : `h is longer than L, so the arm reaches straight up: θ = 90° = ${fmt(r.theta, 4)} rad`,
      r.reachable ? 'The arm starts level. 1 rad = 57.30°.' : `An arm that starts level can lift at most L = ${fmt(r.armIn, 2)} in.`);

    html += step('05', 'Time to lift',
      't = θ ÷ ω',
      `t = ${fmt(r.theta, 4)} rad ÷ ${fmt(r.omega, 3)} rad/s = <em>${timeNum(r.timeIdeal)} s</em>`,
      `At ${Math.round(REAL_SPEED_FACTOR * 100)}% of free speed: ${timeNum(r.timeReal)} s. Tip arc: L × θ = ${fmt(r.arcIn, 3)} in.`);

    html += step('06', 'Stall torque at the pivot',
      'τ_stall = τ_motor × R_g',
      `τ_stall = ${esc(trim(r.stallOzIn, 2))} oz-in × ${fmt(r.ratio, 3)} = <em>${fmt(r.stallOutOzIn, 1)} oz-in</em><br>= ${fmt(r.stallOutNm, 3)} N·m = ${fmt(r.stallOutKgCm, 1)} kg·cm`,
      'Free torque = 0 oz-in (no load).');

    html += step('07', 'Stall force at the tip',
      'F = τ_stall ÷ L · 16 oz = 1 lbf',
      `F = ${fmt(r.stallOutOzIn, 1)} oz-in ÷ ${fmt(r.armIn, 3)} in = ${fmt(r.stallForceOz, 2)} oz = <em>${fmt(r.stallForceLbf, 3)} lbf</em> ≈ ${fmt(r.stallForceKg, 3)} kg`,
      `This force is for a level arm, where gravity pulls at 90° to the arm. Rough working load ≈ ½ stall = ${fmt(r.stallForceLbf / 2, 3)} lbf (${fmt(r.stallForceKg / 2, 3)} kg).`);
  }

  html += `<p class="cite">Preset motor numbers come from the goBILDA and REV Robotics spec tables (12 V, free speed, stall torque). Ideal math: no friction, no load sag, full throttle.</p>`;
  host.innerHTML = html;
}

// ---------------------------------------------------------------------------
// Title block
// ---------------------------------------------------------------------------

export function renderTitleBlock(state, info, dateStr) {
  const name = (state.name || '').trim() || 'UNTITLED SETUP';
  $('titleblock').innerHTML = `
    <div class="tb-row tb-main">
      <div class="tb-cell tb-title"><span class="tb-label">TITLE</span><span class="tb-value">${esc(name)}</span></div>
      <div class="tb-cell tb-logo"><span class="tb-logo-word">RATIO</span><span class="tb-logo-sub">FTC 28874</span></div>
    </div>
    <div class="tb-row cols3">
      <div class="tb-cell"><span class="tb-label">DWG NO.</span><span class="tb-value">${info.dwg}</span></div>
      <div class="tb-cell"><span class="tb-label">DATE</span><span class="tb-value">${dateStr}</span></div>
      <div class="tb-cell"><span class="tb-label">DRAWN BY</span><span class="tb-value">HRISHAAN</span></div>
    </div>
    <div class="tb-row cols3">
      <div class="tb-cell"><span class="tb-label">MODE</span><span class="tb-value">${info.label}</span></div>
      <div class="tb-cell"><span class="tb-label">UNITS</span><span class="tb-value">IN · MM · RPM</span></div>
      <div class="tb-cell"><span class="tb-label">SHEET</span><span class="tb-value">1 OF 1</span></div>
    </div>`;
}
