// Ratio — SVG schematics (drivetrain, linear lift, arm) and the animation loop.
// Every scene is rebuilt from the computed result; the loop moves the drawing
// at the computed speed.

import {
  fmt,
  trim,
  fmtTime,
  stageRatio,
  resolveMotor,
} from './calc.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------------------
// Schematic (SVG) and animation
// ---------------------------------------------------------------------------

const anim = {
  scene: null,
  params: {},
  sig: '',
  last: 0,
  angle: 0,
  ground: 0,
  t: 0,
  result: null,
  note: '',
};

const reducedMotion = typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function defsMarkup() {
  return `<defs>
    <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="currentColor"/></marker>
    <marker id="arrAcc" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" class="s-accent"/></marker>
  </defs>`;
}

function floorMarkup(y, W, down = true) {
  let h = `<line x1="12" y1="${y}" x2="${W - 12}" y2="${y}" class="s-line"/>`;
  for (let x = 24; x <= W - 20; x += 11) {
    h += `<line x1="${x}" y1="${y}" x2="${x - 8}" y2="${y + (down ? 10 : -10)}" class="s-hatch"/>`;
  }
  return h;
}

function timing(tIdeal) {
  const tAnim = clamp(tIdeal, 0.35, 15);
  const factor = tIdeal / tAnim; // 1 = real time
  return { tAnim, pause: 0.7, factor };
}

export function schematicSignature(r, state) {
  if (!r.ok) return `${state.mode}|bad|${r.reason}`;
  if (state.mode === 'drive') {
    const st = state.drive.stages.map((s) => `${s.driven}/${s.driving}/${s.kind}`).join(',');
    const motor = resolveMotor(state.motorId, state.customMotor);
    return ['drive', st, r.wheelIn.toFixed(3), r.ratio.toFixed(4), r.outputRpm.toFixed(2), r.speedInS.toFixed(2), r.t144.toFixed(3), motor ? trim(motor.rpm, 1) : ''].join('|');
  }
  const motor = resolveMotor(state.motorId, state.customMotor);
  return [state.mode, r.ratio.toFixed(4), r.outputRpm.toFixed(2), (r.spoolIn || 0).toFixed(3), (r.armIn || 0).toFixed(3), r.heightIn.toFixed(3), r.timeIdeal.toFixed(4), (r.theta || 0).toFixed(4), motor ? trim(motor.rpm, 1) : ''].join('|');
}

export function renderSchematic(r, state) {
  const host = $('schematic');
  const sig = schematicSignature(r, state);
  anim.result = r;
  if (sig === anim.sig && host.firstElementChild) return;
  anim.sig = sig;
  anim.angle = 0;
  anim.ground = 0;
  anim.t = 0;

  host.classList.toggle('is-error', !r.ok);
  if (!r.ok) {
    anim.scene = null;
    host.innerHTML = `<p>No drawing yet — ${esc(r.reason)}</p>`;
    host.setAttribute('aria-label', `Schematic: ${r.reason}`);
    return;
  }

  if (state.mode === 'drive') buildDriveScene(host, r, state);
  else if (state.mode === 'lift') buildLiftScene(host, r, state);
  else buildArmScene(host, r, state);
}

export function setFigNote(r, state) {
  let note = 'ANIMATED AT COMPUTED SPEED';
  if (state.mode === 'drive') {
    note = 'WHEEL AT COMPUTED SPEED · NOT TO SCALE';
  } else if (r.ok) {
    const { factor } = timing(r.timeIdeal);
    if (Math.abs(factor - 1) > 0.02) note = `DEMO ${factor < 1 ? 'SLOWED' : 'SPEEDED'} ×${fmt(factor, 2)}`;
  }
  if ($('figNote').textContent !== note) $('figNote').textContent = note;
}

// ---- FIG. 1: drivetrain -----------------------------------------------------

function buildDriveScene(host, r, state) {
  const W = 520, H = 320, GY = 250, GEAR_Y = 94, PX = 26, WX = 452;
  const wheelR = clamp((r.wheelIn * PX) / 2, 16, 62);
  const wheelY = GY - wheelR;
  const motor = resolveMotor(state.motorId, state.customMotor);
  const rpmTxt = motor ? `${trim(motor.rpm, 0)} RPM` : '—';

  // Lay out the gear pairs from left to right.
  const shown = state.drive.stages.slice(0, 4);
  const more = state.drive.stages.length - shown.length;
  const pairs = [];
  let cursor = 146;
  for (const s of shown) {
    const ratio = stageRatio(s.driven, s.driving) ?? 1;
    const a = 7.5;
    const b = clamp(a * ratio, 6.5, 22);
    const driverCx = cursor + a;
    const drivenCx = driverCx + a + b;
    pairs.push({ a, b, driverCx, drivenCx, kind: s.kind, driven: Number(s.driven), driving: Number(s.driving) });
    cursor = drivenCx + b + 12;
  }

  // Shaft segments: motor -> stage 1 -> ... -> wheel axle.
  const shaft = [];
  let prevX = 118;
  for (const p of pairs) {
    shaft.push(`<line x1="${prevX}" y1="${GEAR_Y}" x2="${p.driverCx}" y2="${GEAR_Y}" class="s-line"/>`);
    prevX = p.drivenCx;
  }
  shaft.push(`<line x1="${prevX}" y1="${GEAR_Y}" x2="${WX}" y2="${GEAR_Y}" class="s-line"/>`);
  shaft.push(`<line x1="${WX}" y1="${GEAR_Y}" x2="${WX}" y2="${wheelY}" class="s-line s-dash"/>`);
  shaft.push(`<circle cx="${WX}" cy="${GEAR_Y}" r="4" class="s-fill"/>`);

  const gears = pairs.map((p) => {
    const teethCls = p.kind === 'sprocket' ? 's-thin s-dash' : 's-teeth';
    return `<g>
      <circle cx="${p.driverCx}" cy="${GEAR_Y}" r="${p.a}" class="s-fill-soft"/>
      <circle cx="${p.driverCx}" cy="${GEAR_Y}" r="${p.a + 1.7}" class="${teethCls}"/>
      <circle cx="${p.drivenCx}" cy="${GEAR_Y}" r="${p.b}" class="s-fill"/>
      <circle cx="${p.drivenCx}" cy="${GEAR_Y}" r="${p.b + 1.7}" class="${teethCls}"/>
      <circle cx="${p.drivenCx}" cy="${GEAR_Y}" r="2.4" class="s-accent"/>
      <text x="${(p.driverCx + p.drivenCx) / 2}" y="${GEAR_Y - 33}" text-anchor="middle" class="s-anno-sm">${esc(trim(p.driven, 1))}/${esc(trim(p.driving, 1))}</text>
    </g>`;
  }).join('') + (more > 0 ? `<text x="${WX}" y="${GEAR_Y - 33}" text-anchor="end" class="s-anno-sm">+${more} more</text>` : '');

  // Rotating wheel group.
  let spokeLines = '';
  for (let i = 0; i < 6; i++) {
    const ang = ((i * 60 - 90) * Math.PI) / 180;
    spokeLines += `<line x1="${WX}" y1="${wheelY}" x2="${(WX + Math.cos(ang) * wheelR * 0.86).toFixed(1)}" y2="${(wheelY + Math.sin(ang) * wheelR * 0.86).toFixed(1)}" class="s-line" stroke-width="2"/>`;
  }
  const wheelSpin = `<g id="wheelSpin">${spokeLines}<circle cx="${WX}" cy="${(wheelY - wheelR * 0.86).toFixed(1)}" r="4.6" class="s-accent"/></g>`;

  // Moving ground ticks.
  let ticks = '';
  for (let x = -16; x <= W + 16; x += 16) {
    ticks += `<line x1="${x}" y1="${GY - 1}" x2="${x}" y2="${GY + 5}"/>`;
  }

  // Wheel diameter dimension.
  const dimY = 292;
  const dim = `<g>
    <line x1="${WX - wheelR}" y1="${GY}" x2="${WX - wheelR}" y2="${dimY + 5}" class="s-thin s-faint"/>
    <line x1="${WX + wheelR}" y1="${GY}" x2="${WX + wheelR}" y2="${dimY + 5}" class="s-thin s-faint"/>
    <line x1="${WX - wheelR}" y1="${dimY}" x2="${WX + wheelR}" y2="${dimY}" class="s-dim" marker-start="url(#arrAcc)" marker-end="url(#arrAcc)"/>
    <text x="${W - 8}" y="${dimY + 17}" text-anchor="end" class="s-anno-accent">⌀ ${fmt(r.wheelIn, 2)} in (${fmt(r.wheelMm, 0)} mm)</text>
  </g>`;

  const topDim = `<g>
    <line x1="40" y1="24" x2="40" y2="36" class="s-thin s-faint"/>
    <line x1="492" y1="24" x2="492" y2="36" class="s-thin s-faint"/>
    <line x1="40" y1="30" x2="492" y2="30" class="s-dim" marker-start="url(#arrAcc)" marker-end="url(#arrAcc)"/>
    <text x="266" y="21" text-anchor="middle" class="s-anno-accent">12 ft = 144 in → ${fmtTime(r.t144)}</text>
  </g>`;

  const calloutX = WX - wheelR - 10;
  const svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    ${defsMarkup()}
    ${floorMarkup(GY, W)}
    <g class="s-thin" opacity="0.85">${ticks}</g>
    <g id="groundTicks" class="s-thin">${ticks}</g>
    <g class="s-motor">
      <rect x="20" y="${GEAR_Y - 30}" width="78" height="60" rx="5" class="s-fill"/>
      <rect x="98" y="${GEAR_Y - 17}" width="20" height="34" class="s-fill"/>
      <line x1="30" y1="${GEAR_Y - 30}" x2="30" y2="${GEAR_Y + 30}" class="s-thin s-faint"/>
      <line x1="42" y1="${GEAR_Y - 30}" x2="42" y2="${GEAR_Y + 30}" class="s-thin s-faint"/>
      <text x="68" y="${GEAR_Y - 4}" text-anchor="middle" class="s-anno-sm">MOTOR</text>
      <text x="70" y="${GEAR_Y + 12}" text-anchor="middle" class="s-anno">${esc(rpmTxt)}</text>
    </g>
    ${shaft.join('')}
    ${gears}
    <circle cx="${WX}" cy="${wheelY}" r="${wheelR}" class="s-line" stroke-width="3"/>
    <circle cx="${WX}" cy="${wheelY}" r="${(wheelR * 0.86).toFixed(1)}" class="s-thin"/>
    ${wheelSpin}
    <circle cx="${WX}" cy="${wheelY}" r="7" class="s-fill"/>
    <circle cx="${WX}" cy="${wheelY}" r="2.2" class="s-accent"/>
    <text x="${calloutX}" y="${wheelY - 4}" text-anchor="end" class="s-anno">ω ${fmt(r.outputRpm, 1)} RPM</text>
    <text x="${calloutX}" y="${wheelY + 13}" text-anchor="end" class="s-anno-accent">v ${fmt(r.speedInS, 2)} in/s</text>
    ${topDim}
    ${dim}
  </svg>`;

  host.innerHTML = svg;
  host.setAttribute('aria-label', `Side view: motor at ${rpmTxt}, ${shown.length} gear stage(s), wheel turning at ${fmt(r.outputRpm, 1)} RPM and travelling at ${fmt(r.speedInS, 2)} inches per second. Time over 12 feet: ${fmtTime(r.t144)}.`);
  anim.scene = 'drive';
  anim.params = {
    wheelSpin: host.querySelector('#wheelSpin'),
    groundTicks: host.querySelector('#groundTicks'),
    wx: WX,
    wy: wheelY,
    px: PX,
  };
}

// ---- FIG. 1: linear lift (spool and rope) ----------------------------------

function buildLiftScene(host, r, state) {
  const W = 520, H = 320, FLOOR = 292, CEIL = 48, WX = 400;
  const sx = 196, sy = 238;
  const rPx = clamp(r.spoolIn * 40, 11, 42);
  const ropeX = sx + rPx;
  const motor = resolveMotor(state.motorId, state.customMotor);
  const rpmTxt = motor ? `${trim(motor.rpm, 0)} RPM` : '—';

  const weightW = 56, weightH = 38, weightBaseTop = 248, travel = 150;

  // Spool spokes.
  let spoolSpokes = '';
  for (let i = 0; i < 4; i++) {
    const ang = (i * 45 * Math.PI) / 180;
    spoolSpokes += `<line x1="${(sx - Math.cos(ang) * rPx * 0.82).toFixed(1)}" y1="${(sy - Math.sin(ang) * rPx * 0.82).toFixed(1)}" x2="${(sx + Math.cos(ang) * rPx * 0.82).toFixed(1)}" y2="${(sy + Math.sin(ang) * rPx * 0.82).toFixed(1)}" class="s-line" stroke-width="2"/>`;
  }

  const dimX = 474;
  const dimTop = weightBaseTop - travel + weightH; // 136
  const dimBot = weightBaseTop + weightH;          // 286
  const dimMid = (dimTop + dimBot) / 2;

  const svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    ${defsMarkup()}
    ${floorMarkup(FLOOR, W)}
    ${floorMarkup(CEIL, W, false)}
    <!-- motor -->
    <g>
      <rect x="22" y="236" width="76" height="54" rx="5" class="s-fill"/>
      <rect x="98" y="250" width="20" height="26" class="s-fill"/>
      <line x1="32" y1="236" x2="32" y2="290" class="s-thin s-faint"/>
      <text x="64" y="259" text-anchor="middle" class="s-anno-sm">MOTOR</text>
      <text x="64" y="275" text-anchor="middle" class="s-anno">${esc(rpmTxt)}</text>
    </g>
    <line x1="118" y1="263" x2="${sx}" y2="${sy}" class="s-line"/>
    <!-- spool -->
    <circle cx="${sx}" cy="${sy}" r="${rPx}" class="s-fill"/>
    <circle cx="${sx}" cy="${sy}" r="${rPx + 1.8}" class="s-teeth"/>
    <g id="spoolSpin">${spoolSpokes}<circle cx="${sx + rPx * 0.82}" cy="${sy}" r="3.4" class="s-accent"/></g>
    <circle cx="${sx}" cy="${sy}" r="4.5" class="s-fill"/>
    <!-- rope: spool tangent -> ceiling -> pulley -> down -->
    <polyline points="${ropeX},${sy} ${ropeX},56 ${WX},56" class="s-line" stroke-width="1.8"/>
    <line id="ropeDown" x1="${WX}" y1="56" x2="${WX}" y2="${weightBaseTop}" class="s-line" stroke-width="1.8"/>
    <circle cx="${ropeX}" cy="58" r="6.5" class="s-fill"/>
    <circle cx="${ropeX}" cy="58" r="2" class="s-accent"/>
    <circle cx="${WX}" cy="60" r="9" class="s-fill"/>
    <circle cx="${WX}" cy="60" r="2.6" class="s-accent"/>
    <!-- moving weight -->
    <g id="liftWeight">
      <line x1="${WX}" y1="${weightBaseTop}" x2="${WX}" y2="${weightBaseTop + 6}" class="s-line"/>
      <rect x="${WX - weightW / 2}" y="${weightBaseTop + 4}" width="${weightW}" height="${weightH - 4}" class="s-fill-soft"/>
      <text x="${WX}" y="${weightBaseTop + 28}" text-anchor="middle" class="s-anno-sm">LOAD</text>
    </g>
    <!-- height dimension -->
    <line x1="${WX + weightW / 2 + 4}" y1="${dimTop}" x2="${dimX + 6}" y2="${dimTop}" class="s-thin s-faint s-dash"/>
    <line x1="${WX + weightW / 2 + 4}" y1="${dimBot}" x2="${dimX + 6}" y2="${dimBot}" class="s-thin s-faint s-dash"/>
    <line x1="${dimX}" y1="${dimTop}" x2="${dimX}" y2="${dimBot}" class="s-dim" marker-start="url(#arrAcc)" marker-end="url(#arrAcc)"/>
    <text x="${dimX - 11}" y="${dimMid}" text-anchor="middle" transform="rotate(-90 ${dimX - 11} ${dimMid})" class="s-anno-accent">h = ${fmt(r.heightIn, 2)} in</text>
    <!-- annotations -->
    <text x="16" y="24" class="s-anno">SPOOL r ${fmt(r.spoolIn, 2)} in · R ${fmt(r.ratio, 2)} : 1</text>
    <text x="${W - 14}" y="24" text-anchor="end" class="s-anno-accent">v ${fmt(r.ropeSpeedInS, 2)} in/s</text>
  </svg>`;

  host.innerHTML = svg;
  host.setAttribute('aria-label', `Side view: motor driving a spool of radius ${fmt(r.spoolIn, 2)} inches. Rope speed ${fmt(r.ropeSpeedInS, 2)} inches per second. The load rises ${fmt(r.heightIn, 2)} inches in ${fmtTime(r.timeIdeal)}.`);
  anim.scene = 'lift';
  const tm = timing(r.timeIdeal);
  anim.params = {
    cx: sx,
    cy: sy,
    spoolSpin: host.querySelector('#spoolSpin'),
    weight: host.querySelector('#liftWeight'),
    ropeDown: host.querySelector('#ropeDown'),
    ropeBaseY: weightBaseTop,
    travel,
    tAnim: tm.tAnim,
    pause: tm.pause,
  };
}

// ---- FIG. 1: arm ------------------------------------------------------------

function buildArmScene(host, r, state) {
  const W = 520, H = 320, FLOOR = 292, PX0 = 150, PY0 = 226;
  const Lpx = clamp(r.armIn * 11, 64, 190);
  const theta = r.theta; // rad above level at the target height
  const hPx = Lpx * Math.sin(theta);
  const motor = resolveMotor(state.motorId, state.customMotor);
  const rpmTxt = motor ? `${trim(motor.rpm, 0)} RPM` : '—';

  // Near-pivot angle arc and its label.
  const arcR = 46;
  const arcEndX = PX0 + arcR * Math.cos(theta);
  const arcEndY = PY0 - arcR * Math.sin(theta);
  const arc = theta > 0.04
    ? `<path d="M ${PX0 + arcR} ${PY0} A ${arcR} ${arcR} 0 0 0 ${arcEndX.toFixed(1)} ${arcEndY.toFixed(1)}" class="s-accent-stroke"/>
       <text x="${(PX0 + (arcR + 16) * Math.cos(theta / 2) - 2).toFixed(1)}" y="${(PY0 - (arcR + 16) * Math.sin(theta / 2) + 5).toFixed(1)}" class="s-anno-accent">θ ${fmt(r.thetaDeg, 1)}°</text>`
    : '';

  // Height dimension.
  const dimX = Math.min(W - 34, PX0 + Lpx + 54);
  const tipX = PX0 + Lpx * Math.cos(theta);
  const tipY = PY0 - hPx;
  const dim = `<g>
    <line x1="${PX0 + Lpx + 12}" y1="${PY0}" x2="${dimX + 6}" y2="${PY0}" class="s-thin s-faint s-dash"/>
    <line x1="${(tipX + 10).toFixed(1)}" y1="${tipY.toFixed(1)}" x2="${dimX + 6}" y2="${tipY.toFixed(1)}" class="s-thin s-faint s-dash"/>
    <line x1="${dimX}" y1="${tipY.toFixed(1)}" x2="${dimX}" y2="${PY0}" class="s-dim" marker-start="url(#arrAcc)" marker-end="url(#arrAcc)"/>
    <text x="${dimX - 10}" y="${((tipY + PY0) / 2).toFixed(1)}" text-anchor="middle" transform="rotate(-90 ${dimX - 10} ${((tipY + PY0) / 2).toFixed(1)})" class="s-anno-accent">h = ${fmt(r.liftH, 2)} in</text>
  </g>`;

  const svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    ${defsMarkup()}
    ${floorMarkup(FLOOR, W)}
    <!-- post + pivot gearbox -->
    <rect x="${PX0 - 12}" y="${PY0}" width="24" height="${FLOOR - PY0}" class="s-fill"/>
    <rect x="${PX0 - 32}" y="${FLOOR - 9}" width="64" height="9" class="s-fill"/>
    <circle cx="${PX0}" cy="${PY0}" r="22" class="s-fill"/>
    <circle cx="${PX0}" cy="${PY0}" r="23.8" class="s-teeth"/>
    <!-- motor -->
    <rect x="18" y="244" width="74" height="48" rx="5" class="s-fill"/>
    <text x="55" y="264" text-anchor="middle" class="s-anno-sm">MOTOR</text>
    <text x="55" y="280" text-anchor="middle" class="s-anno">${esc(rpmTxt)}</text>
    <line x1="92" y1="264" x2="${PX0 - 26}" y2="240" class="s-line s-dash"/>
    <!-- swing guide -->
    <path d="M ${PX0 + Lpx} ${PY0} A ${Lpx} ${Lpx} 0 0 0 ${PX0} ${PY0 - Lpx}" class="s-thin s-dash s-faint"/>
    <!-- rotating arm + load -->
    <g id="armRot">
      <line x1="${PX0}" y1="${PY0}" x2="${PX0 + Lpx}" y2="${PY0}" class="s-line" stroke-width="6"/>
      <line x1="${PX0}" y1="${PY0}" x2="${PX0 + Lpx}" y2="${PY0}" class="s-accent-stroke" stroke-dasharray="10 5" stroke-width="1.6"/>
      <circle cx="${PX0 + Lpx}" cy="${PY0}" r="5.5" class="s-fill"/>
      <line x1="${PX0 + Lpx}" y1="${PY0}" x2="${PX0 + Lpx}" y2="${PY0 + 10}" class="s-line"/>
      <rect x="${PX0 + Lpx - 19}" y="${PY0 + 10}" width="38" height="25" class="s-fill-soft"/>
      <text x="${PX0 + Lpx}" y="${PY0 + 27}" text-anchor="middle" class="s-anno-sm">LOAD</text>
    </g>
    <circle cx="${PX0}" cy="${PY0}" r="6" class="s-fill"/>
    <circle cx="${PX0}" cy="${PY0}" r="2.4" class="s-accent"/>
    ${arc}
    ${dim}
    <text x="16" y="24" class="s-anno">ARM L ${fmt(r.armIn, 2)} in · R ${fmt(r.ratio, 2)} : 1</text>
    <text x="${W - 14}" y="24" text-anchor="end" class="s-anno-accent">v_tip ${fmt(r.tipSpeedInS, 1)} in/s</text>
  </svg>`;

  host.innerHTML = svg;
  host.setAttribute('aria-label', `Side view: an arm ${fmt(r.armIn, 2)} inches long swings up from level. Tip speed ${fmt(r.tipSpeedInS, 2)} inches per second. It lifts ${fmt(r.liftH, 2)} inches in ${fmtTime(r.timeIdeal)}.`);
  anim.scene = 'arm';
  const tm = timing(r.timeIdeal);
  anim.params = {
    armRot: host.querySelector('#armRot'),
    px: PX0,
    py: PY0,
    thetaDeg: r.thetaDeg,
    tAnim: tm.tAnim,
    pause: tm.pause,
  };
}

// ---- Animation loop ---------------------------------------------------------

function frame(ts) {
  requestAnimationFrame(frame);
  const dt = anim.last ? Math.min((ts - anim.last) / 1000, 0.06) : 0;
  anim.last = ts;
  const res = anim.result;
  if (!res || !res.ok || !anim.scene || reducedMotion) return;
  const p = anim.params;

  if (anim.scene === 'drive') {
    anim.angle += ((res.outputRpm * Math.PI * 2) / 60) * dt;
    if (p.wheelSpin) p.wheelSpin.setAttribute('transform', `rotate(${(anim.angle * 180 / Math.PI) % 360} ${p.wx} ${p.wy})`);
    anim.ground = (anim.ground + res.speedInS * p.px * dt) % 16;
    if (p.groundTicks) p.groundTicks.setAttribute('transform', `translate(${-anim.ground.toFixed(2)} 0)`);
    return;
  }

  if (anim.scene === 'lift') {
    anim.t += dt;
    if (anim.t > p.tAnim + p.pause) anim.t = 0;
    const prog = Math.min(anim.t / p.tAnim, 1);
    const yOff = p.travel * prog;
    if (p.weight) p.weight.setAttribute('transform', `translate(0 ${-yOff.toFixed(2)})`);
    if (p.ropeDown) p.ropeDown.setAttribute('y2', (p.ropeBaseY - yOff).toFixed(2));
    anim.angle += res.omega * dt;
    if (p.spoolSpin) p.spoolSpin.setAttribute('transform', `rotate(${(anim.angle * 180 / Math.PI) % 360} ${p.cx} ${p.cy})`);
    return;
  }

  if (anim.scene === 'arm') {
    anim.t += dt;
    if (anim.t > p.tAnim + p.pause) anim.t = 0;
    const prog = Math.min(anim.t / p.tAnim, 1);
    if (p.armRot) p.armRot.setAttribute('transform', `rotate(${(-prog * p.thetaDeg).toFixed(2)} ${p.px} ${p.py})`);
  }
}

// Start the requestAnimationFrame loop (called once at boot).
export function initScenes() {
  requestAnimationFrame(frame);
}
