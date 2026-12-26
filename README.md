# Ratio

A drivetrain and mechanism calculator for FTC robotics, drawn like an engineering sheet on blueprint paper. Built for Hrishaan, FTC team 28874 (Apex, NC).

**Pure client-side.** No backend, no accounts, no network calls at runtime. Recent setups are saved in the browser's `localStorage` on each device.

## What it does

- **Drivetrain mode** — pick a motor preset (goBILDA 5202/5203 Yellow Jacket, REV UltraPlanetary + HD Hex) or type custom values. Add one or more gear / sprocket stages (teeth on driven ÷ teeth on driving) and a wheel (96 mm, 104 mm, 4 in, 3 in, or custom). Output: overall reduction, output RPM, wheel surface speed in in/s and m/s, stall / working torque estimate, and the time to cross the FTC field (12 ft = 144 in and 10 ft = 120 in).
- **Linear lift mode** — spool radius, extra gearing, lift height. Output: output RPM, rope speed, time to lift, stall torque, and the stall load on the rope.
- **Arm mode** — arm length (pivot to load), extra gearing, height to lift. Output: arm shaft RPM, tip speed, swing angle and time, stall torque at the pivot, and stall force at the tip.
- **Show the work** — every result is repeated as numbered steps with formulas, substituted numbers and units.
- **Animation** — a side-view schematic (wheel, spool and rope, or swinging arm) that runs at the computed speed. When a lift would be too fast or too slow to watch, the figure header says the demo is slowed or speeded and by how much.
- **Title block** — setup name, drawing number, date, mode and sheet number.
- **Two papers** — blueprint blue and a clean vellum drafting paper.

## Motor data sources

All presets are at 12 V and give free speed and stall torque **at the output of the motor's own gearbox**.

| Preset | Gearbox | Free speed | Stall torque |
| --- | --- | --- | --- |
| goBILDA 5202/5203 Yellow Jacket | 1:1 | 6000 RPM | 20.45 oz-in (1.47 kg·cm) — 5203 only |
| goBILDA 5202/5203 Yellow Jacket | 3.7:1 | 1620 RPM | 75.8 oz-in (5.4 kg·cm) |
| goBILDA 5202/5203 Yellow Jacket | 5.2:1 | 1150 RPM | 109 oz-in (7.9 kg·cm) |
| goBILDA 5202/5203 Yellow Jacket | 13.7:1 | 435 RPM | 260 oz-in (18.7 kg·cm) |
| goBILDA 5202/5203 Yellow Jacket | 19.2:1 | 312 RPM | 338 oz-in (24.3 kg·cm) |
| goBILDA 5202/5203 Yellow Jacket | 26.9:1 | 223 RPM | 530 oz-in (38.0 kg·cm) |
| REV UltraPlanetary + HD Hex | 84:29 (3:1) up to 5 cartridges combined (125:1 nominal) | 6000 RPM ÷ actual ratio | 0.105 N·m × actual ratio |

Note: goBILDA does not sell a 2232 RPM Yellow Jacket. The real options are listed above; **223 RPM (26.9:1)** is the closest one and stands in for it. Custom motor values cover any other case.

UltraPlanetary cartridge actual ratios (REV manual): 3:1 = 84/29 = 2.8966, 4:1 = 76/21 = 3.6190, 5:1 = 68/13 = 5.2308. Every preset is built from these: actual ratio = product of cartridges, free speed = 6000 ÷ actual ratio, stall torque = 0.105 N·m × actual ratio. For example the 20:1 stack (4:1 × 5:1) gives 18.93:1, 317.0 RPM and 1.99 N·m, matching REV's published 317 RPM and 1.98 N·m.

## Math

- Stage ratio `Rᵢ = driven teeth ÷ driving teeth`; overall `R = R₁ × R₂ × …`
- `RPM_out = RPM_motor ÷ R`
- `C = π × D` (D in inches), `v [in/s] = RPM_out × C ÷ 60`, `v [m/s] = v [in/s] × 0.0254`
- `τ_stall = τ_motor × R`; working torque ≈ ½ stall; free torque = 0
- Field time `t = d ÷ v` for 144 in and 120 in, plus an "80% of free speed" estimate
- Lift (spool): `ω = RPM_out × 2π ÷ 60`, `v = ω × r`, `t = h ÷ v`, `F = τ_stall ÷ r`
- Arm: `v_tip = ω × L`, `θ = arcsin(h ÷ L)`, `t = θ ÷ ω`, `F = τ_stall ÷ L` (arm level)
- Unit constants: 1 oz-in = 0.00706155 N·m = 0.0720078 kg·cm; 1 in = 25.4 mm; 16 oz = 1 lbf; 1 lb = 0.4536 kg

Everything is ideal: no friction, no load sag, full throttle, flat ground, straight line.

## Files

- `index.html` — page structure
- `styles.css` — blueprint / vellum styling, responsive layout
- `calc.js` — pure math and motor presets (runs in the browser and in Node)
- `app.js` — state, inputs, saved setups and app wiring
- `views.js` — results readout, step-by-step math and title block
- `scenes.js` — SVG schematics (drivetrain, lift, arm) and the animation loop
- `tests/calc.test.mjs` — hand-checked examples (`npm test`)

## Run locally

```bash
python3 -m http.server 3000   # then open http://localhost:3000
npm test                      # math checks (Node 20+)
```

## Deploy

Static site. Vercel serves the repository root with no build step.
