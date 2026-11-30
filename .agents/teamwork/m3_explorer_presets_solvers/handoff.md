# M3 Explorer 1 Handoff — `presets.js`, `thermal-solver.js`, `electrical-solver.js`

Scope investigated:
- `/home/antigravity/Kayers523-alt/solidsay/presets.js` (v3.0.0, 1056 lines)
- `/home/antigravity/Kayers523-alt/solidsay/thermal-solver.js` (v2.0.0, 696 lines)
- `/home/antigravity/Kayers523-alt/solidsay/electrical-solver.js` (v3.0.0, 975 lines)

Core invariant reminder (from `PROJECT.md`):
- `SolidSayPresets.PRESETS` **MUST remain exact length `50`** (25 active copper + 25 passive `copper: null`). Never mutate `PRESETS` from M3 modules.

---

## 1. Exact UMD Module Wrapper Pattern

All three files use the same strict UMD pattern supporting both classic browser `<script>` globals (`window.SolidSay*` via `typeof self !== "undefined" ? self : this`) and Node CommonJS (`module.exports`).

### Zero-dependency UMD (`presets.js:15-20`)
```js
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SolidSayPresets = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  // ...
  return { /* exports */ };
});
```

### Single-dependency UMD (`thermal-solver.js:14-20`)
```js
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory(require("./presets.js"));
  else root.SolidSayThermal = factory(root.SolidSayPresets);
})(typeof self !== "undefined" ? self : this, function (P) {
  "use strict";
  if (!P) throw new Error("thermal-solver.js needs presets.js loaded first");
  // ...
  return { /* exports */ };
});
```

### Multi-dependency UMD (`electrical-solver.js:19-29`)
```js
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./presets.js"), require("./thermal-solver.js"));
  } else {
    root.SolidSayElectrical = factory(root.SolidSayPresets, root.SolidSayThermal);
  }
})(typeof self !== "undefined" ? self : this, function (P, T) {
  "use strict";
  if (!P) throw new Error("electrical-solver.js needs presets.js loaded first");
  if (!T) throw new Error("electrical-solver.js needs thermal-solver.js loaded first");
  // ...
  return { /* exports */ };
});
```

M3 modules (`preset-packs.js`, `marketplace.js`, `projects.js`, `verified.js`, `enterprise.js`) should follow this exact wrapper pattern, exposing `window.SolidSayPresetPacks`, `window.SolidSayMarketplace`, `window.SolidSayProjects`, `window.SolidSayVerified`, and `window.SolidSayEnterprise`.

---

## 2. `presets.js` — Schema, Constants & APIs

### Valid Enums & Keys
- **`GENERATORS`** (`presets.js:140`): `["heatsink", "enclosure", "chiplet", "bracket", "pcb"]`
- **`MATERIALS`** (`presets.js:27-31`):
  - `"fr4"`: `{ id: "fr4", label: "FR4", k: 0.3, density: 1850, cp: 1100, usdPerKg: 0 }`
  - `"aluminum"`: `{ id: "aluminum", label: "Al 6061-T6", k: 167, density: 2700, cp: 896, usdPerKg: 6.5 }`
  - `"copper"`: `{ id: "copper", label: "Cu C110", k: 385, density: 8940, cp: 385, usdPerKg: 14 }`
- **`air`** (`presets.js:195`): `"natural"` | `"forced"`
- **`mode`** (`presets.js:196`): `"heatsink"` | `"bare"`
- **`powerMode`** (`presets.js:197`): `"continuous"` | `"peak"`
- **`timId`** (`presets.js:60-78, 198`): Any `id` in `PARTS_CATALOG` with `kind === "tim"` (default `"tim_3m_8810"`). Valid IDs: `tim_3m_8810`, `tim_bergquist_sp900s`, `tim_bergquist_gp3000s30`, `tim_laird_hd90000`, `tim_honeywell_ptm7950`, `tim_arctic_mx4`, `tim_tg_kryonaut`, `tim_fujipoly_xrm`, `tim_dry_contact`.
- **`COPPER_OZ_TABLE`** (`presets.js:37-41`): `0.5` (17.5 µm), `1` (35.0 µm), `2` (70.0 µm).
- **Important**: There is **NO `H` field** on design/preset objects. Vertical dimensions are controlled by `finH`, `baseT`, `encH` (enclosure interior height, `0` = auto `Math.max(14, finH + 8)`), `pcb.boardT`, `pcb.standoffH`, and `pcb.components[i].h`.

### `DESIGN_DEFAULTS` & `LIMITS` (`presets.js:141-159`)
| Field | Default | `LIMITS` | Notes |
|---|---|---|---|
| `gen` | `"heatsink"` | `GENERATORS` | Fallback `"heatsink"` |
| `W` | `85` | `[10, 400]` | Width (x-span, mm) |
| `D` | `56` | `[10, 400]` | Depth (z-span, mm) |
| `fins` | `9` | `[0, 100]` | Integer; also capped by `maxFinsFor(W, finT)` |
| `finH` | `12` | `[0, 80]` | Fin height (mm) |
| `finT` | `1.5` | `[0.3, 6]` | Fin thickness (mm) |
| `baseT` | `3` | `[0.5, 20]` | Base plate thickness (mm) |
| `dies` | `4` | `[1, 16]` | Integer; used by `chiplet` generator |
| `power` | `12` | `[0, 2000]` | Continuous power (W) |
| `powerPeak` | `0` | `[0, 5000]` | Peak power (W) |
| `powerMode` | `"continuous"` | `"continuous" \| "peak"` | Always reset to `"continuous"` by `designFromPreset` |
| `amb` | `25` | `[-40, 125]` | Ambient temp (°C) |
| `air` | `"natural"` | `"natural" \| "forced"` | Convection mode |
| `hNat` | `9` | `[2, 25]` | Natural film coeff (W/m²K) |
| `hForced` | `55` | `[10, 250]` | Forced film coeff (W/m²K) |
| `mat` | `"aluminum"` | `MATERIALS` keys | Fallback `"aluminum"` |
| `mode` | `"heatsink"` | `"heatsink" \| "bare"` | Bare die vs heatsink |
| `timId` | `"tim_3m_8810"` | `PARTS_CATALOG` (`kind==="tim"`) | TIM material ID |
| `rjc` | `0.5` | `[0, 50]` | Junction-to-case (°C/W) |
| `srcW`, `srcD` | `0`, `0` | `[0, 400]` | `0` = auto heat-source footprint |
| `encH` | `0` | `[0, 200]` | `0` = auto `Math.max(14, finH + 8)` |
| `ports` | `null` | `null` or array | Enclosure port cutouts (`rj45`, `usbc`, `term2`, `term3`) |
| `pcb` | `null` | `null` or PCB object | Auto-populated with `DEFAULT_PCB` if `gen === "pcb"` |
| `railV` | `5.0` | `[0.3, 1000]` or `null` | Forced `null` when `copper === null` |
| `copper` | `{ traceWidthMm: 5, copperOz: 1, layers: 6, vias: 120 }` | object or `null` | See schema below |
| `heatsinkPartId`, `fanPartId`, `copperPartId` | `null` | part ID or `null` | Optional catalog links |
| `board` | `"pi5"` | string or `null` | Board identifier |
| `showcase` | `false` | boolean | Visual-only flag (quantum showcase) |
| `presetName` | `null` | string or `null` | Display name |

### `copper` Object Schema vs `copper: null` (`presets.js:205-221`)
- **Active power-delivery preset**:
  - `copper`: `{ traceWidthMm, copperOz, layers, vias }`
    - `traceWidthMm`: clamped `[0.1, 200]`, fallback `5`
    - `copperOz`: snapped to `{ 0.5, 1, 2 }` (`<= 0.75 -> 0.5`, `>= 1.5 -> 2`, else `1`)
    - `layers`: integer clamped `[1, 64]`, fallback `(d.pcb && d.pcb.layers) || 4`
    - `vias`: integer clamped `[1, 10000]`, fallback `64`
  - `railV`: clamped `[0.3, 1000]`, fallback `5.0`
- **Passive / non-power-delivery preset**:
  - **MUST explicitly set `copper: null, railV: null`** on the preset object!
  - **Gotcha (`presets.js:430-433`)**: `designFromPreset(p, base)` starts from `DESIGN_DEFAULTS` (which has an active `copper` object) and only sets `d.copper = null; d.railV = null` if `Object.prototype.hasOwnProperty.call(p, "copper") && p.copper === null`. Omitting `copper` silently makes the preset active!

### `pcb` Object Schema (`presets.js:228-231, 812-832`)
```js
{
  outline: "rect" | "annulus",   // "rect" default; "annulus" uses innerD
  innerD: 20,                    // only for outline: "annulus" (mm)
  boardT: 1.6,                   // board thickness >= 0.4 mm
  layers: 4,                     // copper layer count
  copperOz: 1,                   // plane copper weight
  planeCount: 2,                 // number of copper planes (for pcbInPlaneK)
  coverage: 0.5,                 // copper fill fraction [0, 1]
  standoffH: 6,                  // mounting boss height (mm)
  holes: [{ x, z, d }],          // mounting holes in mm
  components: [{ ref, name, x, z, w, d, h, power, rjc }]
}
```

### Concrete Preset Examples from `presets.js`

1. **Active copper (chiplet, forced air)** (`presets.js:386`):
```js
{
  name: "AMD MI300X Chiplet Mockup", cat: 1, gen: "chiplet",
  W: 110, D: 110, fins: 0, finH: 10, dies: 8, power: 750,
  mat: "copper", air: "forced", hForced: 120, rjc: 0.02,
  railV: 12.0, copper: { traceWidthMm: 36, copperOz: 2, layers: 12, vias: 1200 }
}
```

2. **Active copper (PCB with components & mounting holes)** (`presets.js:251-271`):
```js
{
  id: "preset_eth_gateway", name: "Industrial Ethernet + CAN-FD Gateway",
  short: "ETH/CAN-FD Gateway", gen: "pcb",
  W: 100, D: 80, fins: 0, finH: 0, dies: 1, power: 8.5, powerPeak: 8.5,
  mat: "fr4", air: "natural", note: "6-layer FR4, 2 oz planes",
  railV: 24.0, copper: { traceWidthMm: 4, copperOz: 2, layers: 6, vias: 140 },
  pcb: {
    outline: "rect", boardT: 1.6, layers: 6, copperOz: 2, planeCount: 4, coverage: 0.55, standoffH: 6,
    holes: [{ x: -46, z: -36, d: 3.2 }, { x: 46, z: -36, d: 3.2 }, { x: -46, z: 36, d: 3.2 }, { x: 46, z: 36, d: 3.2 }],
    components: [
      { ref: "U1", name: "STM32H743VIT6 MCU (LQFP100)", x: -12, z: 4, w: 14, d: 14, h: 1.6, power: 1.2, rjc: 7.0 }
      // ...
    ]
  }
}
```

3. **Passive (`copper: null`)** (`presets.js:389, 398`):
```js
// Heatsink:
{ name: "Extruded Fin Heatsink", cat: 2, gen: "heatsink", W: 100, D: 80, fins: 14, finH: 20, dies: 1, power: 60, mat: "aluminum", railV: null, copper: null }
// Enclosure:
{ name: "Snap-Fit PCB Enclosure", cat: 3, gen: "enclosure", W: 95, D: 65, fins: 0, finH: 10, dies: 1, power: 8, mat: "fr4", railV: null, copper: null }
```

### Key Function Signatures & Return Shapes (`presets.js`)
- **`sanitizeDesign(input)`** (`presets.js:176-223`) -> `{ design, warnings: string[] }`. Never throws; clamps all numeric fields to `LIMITS`, rounds `fins`/`dies`, caps `fins <= maxFinsFor(W, finT)`, sanitizes `copper`/`railV`.
- **`designFromPreset(p, base?)`** (`presets.js:420-439`) -> sanitized `design` object.
  - Copies whitelisted keys from `p`: `["gen", "W", "D", "fins", "finH", "finT", "baseT", "dies", "power", "powerPeak", "mat", "air", "hForced", "rjc", "srcW", "srcD", "encH", "showcase", "railV", "copperPartId"]`, plus `copper`, `pcb`, `presetName: p.name || null`, `board: p.boardId || p.id || null`.
  - Keeps `amb`, `timId`, `mode` from `base` if provided (NOTE: `timId`, `hNat`, `ports`, `heatsinkPartId`, `fanPartId`, `mode` on `p` are **not** copied by `designFromPreset`).
- **`buildDesignMesh(design)`** (`presets.js:861-882`) -> `{ shells: Array<{ role, positions: Float32Array, indices: Uint32Array }>, warnings: string[], design, keepout?, ports?, interiorH? }` (the last 3 are present when `d.gen === "enclosure"`).
- **`checkMesh(mesh)`** (`presets.js:917-928`) -> `{ watertight: boolean, consistent: boolean, badEdges: number, orientationErrors: number, shells: number, triangles: number, perShell: Array<{ watertight, empty, badEdges, orientationErrors, outward, volumeMm3, edgeCount, triangles }> }`.
- **`massReport(mesh)`** (`presets.js:930-937`) -> `{ volumeCm3: number, massFdmG: number, massAlG: number, massMetalG: number }`. (Only sums `STRUCTURAL_ROLES`: `body`, `wall`, `boss`, `lid`, `board`, `base`; excludes `die` and `component`. `massMetalG` is `0` for `gen === "pcb"`.)
- **`estimateBomUSD(design)`** (`presets.js:965-985`) -> `{ totalUSD: number, lines: Array<{ item: string, usd: number }> }`.

---

## 3. `thermal-solver.js` — Exact API & Return Shapes

### Constants (`thermal-solver.js:22-40, 53-62, 687`)
- `VERSION`: `"2.0.0"`
- `GRID`: `32`
- `NAT_CHOKE_GAP_MM`: `2.2`
- `RESIDUAL_LIMIT`: `0.03` (3% local PDE residual acceptance)
- `TJ_MODEL_LIMIT_C`: `200`
- `ASSUMPTIONS`: `string[]` (8 entries, lines 53–62)

### `solveThermal(design, opts?)` (`thermal-solver.js:344-382`)
- **`opts`**: `{ grid?: number (default 32), tol?: number (default 2e-5) }`
  - Supports `{ grid: 32 }` and `{ grid: 64 }` (multilevel coarse-to-fine solver triggers when `nx % 2 === 0 && ny % 2 === 0 && nx >= 16 && ny >= 16`, line 266).
- **Return shape** (NOTE exact field names — `peak`/`tj`, NOT `peakTj`; ambient is `res.design.amb`, NOT `res.tAmb`):
  ```js
  {
    grid: Float32Array,        // length N * N (°C)
    nx: number,                // N
    ny: number,                // N
    design: object,            // sanitized design (ambient is design.amb)
    peak: number,              // raw peak Tj (°C) — physics value, never capped
    tj: number,                // alias of peak (°C)
    plateMax: number,          // max active plate cell temp (°C)
    hottest: { ref, name, x, z, power, rjc, rTim, rBase, tPlate, tPlateAvg, tj } | null,
    components: Array<{ ref, name, x, z, power, rjc, rTim, rBase, tPlate, tPlateAvg, tj }>,
    power: number,             // total dissipated power (W)
    thetaJA: number,           // (tj - d.amb) / Ptot (0 if Ptot <= 0)
    balance: number,           // heatOut (W)
    residual: number,          // global energy balance error |heatOut - Ptot| / Ptot
    localResidual: number,     // L1 local PDE residual / Ptot (target < 0.03)
    converged: boolean,        // localResidual < max(tol*10, 1e-3) && balanceErr < 0.03
    iterations: number,        // rounded sweep count
    omega: number,             // SOR relaxation factor
    conv: { h, Abase, AfinRaw, AfinEff, eta, mL, choke, s, Aeff, kPlate, tPlateMm, notes },
    warnings: string[],
    active: Uint8Array,        // length N * N (1 = active cell, 0 = outside outline)
    network: { ref, stages, totalDT, tjNetwork, Rtotal, power, sourcePower, tjFD, agreementPct },
    ms: number
  }
  ```

### `runThermoBench5()` (`thermal-solver.js:577-660`)
- Runs 5 benchmarks: `TB1` (isothermal plate), `TB2` (1-D Fourier slab), `TB3` (straight fin vs hand-computed η), `TB4` (32² vs 64² peak Tj grid independence on 6 reference boards), `TB5` (32² vs 64² plate rise on Pi 5).
- **Return shape**:
  ```js
  {
    cases: Array<{
      id: "TB1"|"TB2"|"TB3"|"TB4"|"TB5",
      name: string,
      analytic: number,
      numeric: number,
      errPct: number,
      tolPct: number,
      residualPct: number,   // localResidual * 100
      pass: boolean,         // errPct <= tolPct && !(residual > 0.03)
      detail: string | undefined
    }>,
    allPass: boolean,
    ms: number
  }
  ```

### `formatPeakTj(tj)` & `formatPeakTjShort(tj)` (`thermal-solver.js:41-50`)
- If `typeof tj !== "number" || !isFinite(tj)` -> `"—"`
- If `tj <= 200` (`TJ_MODEL_LIMIT_C`) -> `tj.toFixed(1) + " °C"`
- If `tj > 200`:
  - `formatPeakTj(tj)` -> `">200 °C — model limit, uncooled bare-die output, not a real temperature"`
  - `formatPeakTjShort(tj)` -> `">200 °C"`

---

## 4. `electrical-solver.js` — Exact API & Return Shapes

### Constants (`electrical-solver.js:31-53, 939-952`)
- `VERSION`: `"3.0.0"`
- `GRID`: `32`
- `IR_DROP_LIMIT_PCT`: `5.0` (> 5% of `railV` = flag)
- `CURRENT_DENSITY_LIMIT_AMM2`: `20.0` (> 20 A/mm² = flag)
- `J_MODEL_LIMIT_AMM2`: `500.0`
- `RESIDUAL_LIMIT`: `0.03`
- `NO_POWER_MESSAGE`: `"no power delivery in this part"`
- `DISCLAIMER`: `"Fast DC resistive screener (2D nodal analysis on copper geometry, temperature-coupled +0.393%/°C) — not an Ansys SIwave / HyperLynx PDN sign-off tool."`
- `ASSUMPTIONS`: `string[]` (4 entries, lines 48–53, exported as `ASSUMPTIONS`)

### `solveElectrical(design, thermalResult?, opts?)` (`electrical-solver.js:373-668`)
- **`thermalResult`**: Optional. If omitted or `thermalResult.grid.length !== N * N`, internally runs `T.solveThermal(d, { grid: N })`.
- **`opts`**: `{ grid?: number, tol?: number (default 1e-7) }`.

#### Return shape when `design.copper` is active (non-null) (`electrical-solver.js:619-667`):
```js
{
  hasCopper: true,
  hasPowerDelivery: true,
  applicable: true,
  status: "PASS" | "FLAG",   // pass = !irDropFlag && !currentDensityFlag && sol.converged
  message: DISCLAIMER,
  disclaimer: DISCLAIMER,
  design: object,            // sanitized design
  railV: number,
  copper: { traceWidthMm, copperOz, thicknessUm, thicknessMm, crossSectionMm2, layers, vias, railV },
  vGrid: Float32Array,       // nodal voltage (V)
  dropGridMv: Float32Array,  // IR drop (mV)
  jGrid: Float32Array,       // current density (A/mm²)
  rhoGrid: Float32Array,     // temperature-coupled resistivity (Ω·m)
  nx: number,
  ny: number,
  active: Uint8Array,
  totalCurrentA: number,
  minVoltageV: number,
  worstIrDropMv: number,
  worstIrDropPct: number,
  worstIrDropDisplay: string,         // formatIrDrop(worstIrDropMv, railV)
  worstIrDropShort: string,           // formatIrDropShort(worstIrDropMv, railV)
  worstCurrentDensityAmm2: number,
  worstCurrentDensityDisplay: string, // formatCurrentDensity(worstCurrentDensityAmm2)
  worstCurrentDensityShort: string,   // formatCurrentDensityShort(worstCurrentDensityAmm2)
  irDropLimitPct: 5.0,
  irDropLimitMv: number,
  currentDensityLimitAmm2: 20.0,
  irDropFlag: boolean,
  currentDensityFlag: boolean,
  overModelLimit: boolean,
  pass: boolean,
  converged: boolean,
  localResidual: number,
  iterations: number,
  ms: number,
  assumptions: string[],
  warnings: string[]
}
```

#### Return shape when `design.copper === null` (passive part) (`electrical-solver.js:386-428`):
```js
{
  hasCopper: false,
  hasPowerDelivery: false,
  applicable: false,
  status: "no power delivery in this part",
  message: "no power delivery in this part",
  disclaimer: DISCLAIMER,
  design: object,
  railV: null,
  copper: null,
  vGrid: null,
  dropGridMv: null,
  jGrid: null,
  rhoGrid: null,
  nx: number,
  ny: number,
  active: Uint8Array,
  totalCurrentA: 0,
  minVoltageV: 0,
  worstIrDropMv: 0,
  worstIrDropPct: 0,
  worstIrDropDisplay: "no power delivery in this part",
  worstIrDropShort: "no power delivery in this part",
  worstCurrentDensityAmm2: 0,
  worstCurrentDensityDisplay: "no power delivery in this part",
  worstCurrentDensityShort: "no power delivery in this part",
  irDropLimitPct: 5.0,
  irDropLimitMv: 0,
  currentDensityLimitAmm2: 20.0,
  irDropFlag: false,
  currentDensityFlag: false,
  overModelLimit: false,
  pass: true,
  converged: true,
  localResidual: 0,
  iterations: 0,
  ms: number,
  assumptions: string[],
  warnings: []
}
```

### `runElectroBench3()` (`electrical-solver.js:693-887`)
- Runs 3 hand-computed analytical benchmarks: `EB1` (single straight trace, 48.0 mV), `EB2` (two parallel traces, 25.6 mV, 2.0 A / 4.0 A), `EB3` (16 parallel PTH vias, 1.2445338 mV).
- **Return shape**:
  ```js
  {
    cases: Array<{
      id: "EB1"|"EB2"|"EB3",
      name: string,
      analytic: number,
      numeric: number,
      errPct: number,
      tolPct: number,        // 0.5 for all 3
      residualPct: number,   // localResidual * 100
      pass: boolean,         // errPct < tolPct && !(localResidual > 0.03)
      detail: string,
      // EB1 extras: jAnalyticAmm2, jNumericAmm2
      // EB2 extras: iA, iB, analyticIA, analyticIB, splitErrPct
      // EB3 extras: reqMohm, analyticReqMohm
    }>,
    allPass: boolean,
    worstErrPct: number,
    ms: number
  }
  ```

---

## 5. Geometry & Solver Constraints for M3 Presets / Validation

To guarantee every Pro pack preset, Marketplace template, and Sponsored preset passes `checkMesh` (`watertight === true && consistent === true`), `solveThermal` (`converged === true && localResidual < 0.03`), `solveElectrical` (`converged === true`), and 32²-vs-64² grid-refinement checks:

1. **Dimensions & Bounds**:
   - Keep `W`, `D` in `[20, 350]` (safe inside `[10, 400]`, avoids degenerate enclosure lids `W-6` / `D-6` and port skip warnings).
   - Keep `baseT >= 1.5`, `finT >= 0.5`, `finH` in `[0, 60]`.
2. **Fin Count & Spacing**:
   - Ensure `fins <= P.maxFinsFor(W, finT)` (i.e., `Math.floor((W + 0.3) / (finT + 0.3))`).
   - For natural-convection heatsinks, keep clear fin gap `(W - fins * finT) / (fins - 1) >= 2.2` mm to avoid natural-convection choking.
3. **Enclosures (`gen: "enclosure"`)**:
   - Leave `encH: 0` (auto `Math.max(14, finH + 8)`) or set `encH >= finH + 2` so `enclosureKeepout(d).ok === true`.
   - For default ports to fit without warnings, use `W >= 70, D >= 40` and interior height `>= 21` mm (or custom `ports` with >= 1 mm spacing between cutouts on the same wall).
4. **PCBs (`gen: "pcb"`)**:
   - Mounting holes: inset by `> (d/2) * 1.25 + 0.2` from edges (`4 mm` inset for `3.2 mm` M3 holes is safe) and avoid overlapping hole keep-out tiles (`plateWithHoles`, lines 636–651).
   - Annulus outline: `innerD / 2` must be in `[1, Math.min(W, D)/2 - 3]`.
   - Components: `w >= 0.5, d >= 0.5, h >= 0.3`, total component `power > 0` matching `design.power`, placed inside `[-W/2, W/2]` × `[-D/2, D/2]`.
5. **Thermal Convergence & 32²-vs-64² Grid Independence (`verified.js`)**:
   - `solveThermal` with default `tol: 2e-5` converges with `localResidual < 1e-4` (well below `0.03`) for all valid designs with `power >= 0`.
   - For 32²-vs-64² peak Tj agreement `< 3%`, avoid tiny point-like heat sources smaller than 1–2 grid cells (`W/32` × `D/32`) and extreme aspect ratios (`W/D > 4`).
6. **Active vs Passive Copper**:
   - Always explicitly include `copper: { traceWidthMm, copperOz, layers, vias }, railV` on active presets, and explicitly include `copper: null, railV: null` on passive presets (never omit `copper`).
   - Remember `copperOz` is snapped to `0.5 | 1 | 2` by `sanitizeDesign`.
