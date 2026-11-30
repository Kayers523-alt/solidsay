# M2 Explorer 2 Handoff — Geometry (`presets.js`) & Solvers (`thermal-solver.js`, `electrical-solver.js`)

## 1. `P.buildDesignMesh(design)` — Exact Return Shape & All 5 Generators

**Location**: `/home/antigravity/Kayers523-alt/solidsay/presets.js:861-882` (exported at line 1051).

### Return Shape
```js
{
  shells: Array<{
    role: string,           // "body" | "die" | "wall" | "boss" | "lid" | "board" | "base" | "component"
    positions: Float32Array, // flat [x0, y0, z0, x1, y1, z1, ...], length = 3 * vertexCount (in mm)
    indices: Uint32Array     // flat [a0, b0, c0, ...], length = 3 * triangleCount, 0-based into this shell's positions
  }>,
  warnings: string[],        // merged sanitizeDesign warnings + generator-specific warnings (hole skips, port skips, keepout)
  design: Object,            // sanitized design object from sanitizeDesign(design).design
  // Present ONLY when d.gen === "enclosure" (presets.js:873):
  keepout?: { ok: boolean, finH: number, interiorH: number, message: string },
  ports?: Array<{ wall: string, type: string, label: string, c: number, y0: number, y1: number, a0: number, a1: number }>,
  interiorH?: number
}
```

> **CRITICAL NAMING NOTE**: Each shell has `positions` (`Float32Array`) and `indices` (`Uint32Array`) — **NOT** `vertices` or `triangles`. `MeshBuilder.prototype.finish` (`presets.js:508-512`) constructs `{ role, positions: new Float32Array(this.pos), indices: new Uint32Array(this.idx) }`.

### Coordinate Units, Winding & Watertightness
- **Units**: Millimetres (`mm`), origin at plate centre, `+y` up, `x ∈ [-W/2, +W/2]`, `z ∈ [-D/2, +D/2]` (`presets.js:12-13`).
- **Winding**: `MeshBuilder.prototype.finish` (`presets.js:508-512`) computes `signedVolume(shell)` (`presets.js:513-523`) and calls `flipShell(shell)` (`presets.js:524-527`) if `signedVolume < 0`. Therefore every shell is **guaranteed outward-oriented (CCW from outside, positive signed volume)**.
- **Vertex isolation**: Each shell is built with its own `MeshBuilder` instance (`presets.js:495-507`); **shells never share vertex indices with each other**. Within a single shell, vertices are welded via `Math.round(x * 1e5) + "," + Math.round(y * 1e5) + "," + Math.round(z * 1e5)` (10 nm grid).
- **Watertightness checker**: `P.checkMesh(mesh)` (`presets.js:917-928`) calls `P.checkShell(shell)` (`presets.js:897-916`) on each shell:
  ```js
  // P.checkShell(shell) ->
  { watertight: boolean, empty: boolean, badEdges: number, orientationErrors: number,
    outward: boolean, volumeMm3: number, edgeCount: number, triangles: number }
  // P.checkMesh(mesh) ->
  { watertight: boolean, consistent: boolean, badEdges: number, orientationErrors: number,
    shells: number, triangles: number, perShell: CheckShellResult[] }
  ```
  - Verified empirically across all 50 `P.PRESETS`: **50/50 are `watertight: true` and `consistent: true`**, with **0 bad edges** and **0 orientation errors**.

### All 5 Generators & Representative Preset Keys

| Generator (`gen`) | Builder (`presets.js`) | Shell Roles Emitted | Representative Preset (in `P.PRESETS` / `P.FAMOUS_BOARDS`) | Observed Counts (shells / verts / tris) | Bounding Box `x, y, z` (mm) |
|---|---|---|---|---|---|
| `heatsink` | `buildHeatsink` (`:678-693`) + die (`:866-870`) | `["body"]` (+ `["die"]` when `mode !== "bare"`) | `P.FAMOUS_BOARDS[0]` (`id: "pi5"`) / `P.PRESETS[12]` (`name: "Raspberry Pi 5 Board"`) | 2 shells / 116 verts / 224 tris | `x: [-42.5, 42.5]`, `y: [-2.5, 15.0]`, `z: [-28.0, 28.0]` |
| `enclosure` | `buildEnclosure` (`:752-810`) | `["wall", "boss"×4 (if bx>2 && bz>2), "die", "lid"]` | `P.FAMOUS_BOARDS[1]` (`id: "esp32"`) / `P.PRESETS[13]` (`name: "ESP32-S3 Board"`) *(active)*; `P.PRESETS[30]` (`name: "Snap-Fit PCB Enclosure"`) *(passive)* | 7 shells / 712 verts / 1416 tris (ESP32); 7 / 792 / 1580 (Snap-Fit) | `x: [-31.0, 31.0]`, `y: [0.0, 25.5]`, `z: [-14.0, 14.0]` |
| `chiplet` | `buildChiplet` (`:834-842`) | `["base", "die"×d.dies, "lid"]` (+ `["body"]` heatsink at `y0=7.0` if `fins > 0 && finH > 0 && mode !== "bare"`) | `P.FAMOUS_BOARDS[3]` (`id: "mi300x"`, has 20 fins → 11 shells) / `P.PRESETS[20]` (`name: "AMD MI300X Chiplet Mockup"`, `fins: 0` → 10 shells) | 11 shells / 320 verts / 596 tris (FAMOUS `mi300x`); 10 / 80 / 120 (`PRESETS[20]`) | `x: [-55.0, 55.0]`, `y: [0.0, 32.0]` (with fins) or `[0.0, 7.0]` |
| `bracket` | `buildBracket` (`:844-858`) | `["body", "wall"]` | `P.FAMOUS_BOARDS[4]` (`id: "nema17"`) / `P.PRESETS[34]` (`name: "L-Bracket / NEMA-17 Stepper Mount"`) | 2 shells / 432 verts / 876 tris | `x: [-28.0, 28.0]`, `y: [0.0, 29.0]`, `z: [-28.0, 28.0]` |
| `pcb` | `buildPCB` (`:812-832`) | Rect: `["board", "boss"×N_holes, "component"×N_comps]`; Annulus: `["board", "component"×N_comps]` | `P.PROTOFLOW_BOARDS[0]` (`id: "preset_eth_gateway"`, `P.PRESETS[46]`) *(rect)*; `P.PROTOFLOW_BOARDS[2]` (`id: "preset_robot_joint_foc"`, `P.PRESETS[48]`) *(annulus)* | 15 shells / 904 verts / 1780 tris (rect); 12 / 344 / 644 (annulus) | `x: [-50.0, 50.0]`, `y: [-6.0, 7.6]`, `z: [-40.0, 40.0]` (rect) |

*(Note: `P.PRESETS` is a 50-element array indexed 0–49 with `p.n = i + 1`, not a keyed map; `FAMOUS_BOARDS` has string `id` keys `"pi5"`, `"esp32"`, `"orin"`, `"mi300x"`, `"nema17"`, `"preset_eth_gateway"`, `"preset_robot_io_24v"`, `"preset_robot_joint_foc"`, `"preset_drone_fc_305"`.)*

---

## 2. `P.massReport(mesh)` and `P.estimateBomUSD(design)`

### `P.massReport(mesh)` — **Takes `mesh`, NOT `design`!**
- **Location**: `presets.js:929-937` (exported at line 1052).
- **Signature**: `P.massReport(mesh)` where `mesh` is the return value of `P.buildDesignMesh(design)` (it reads `mesh.design` and iterates `mesh.shells`).
- **Structural roles counted**: `STRUCTURAL_ROLES = { body: 1, wall: 1, boss: 1, lid: 1, board: 1, base: 1 }` (`presets.js:929`). Shells with role `"die"` or `"component"` are excluded from structural volume.
- **Return shape**:
  ```js
  {
    volumeCm3: number,  // total structural shell volume / 1000 (cm³)
    massFdmG: number,   // volumeCm3 * 1.24 * 0.35 (PLA @ 35% infill, g)
    massAlG: number,    // volumeCm3 * 2.70 (Al 6061-T6, g)
    massMetalG: number  // 0 for gen === "pcb"; else volumeCm3 * (MATERIALS[mat === "fr4" ? "aluminum" : mat].density / 1000) (g)
  }
  ```

### `P.estimateBomUSD(design)` — Takes `design`
- **Location**: `presets.js:965-985` (exported at line 1053).
- **Signature**: `P.estimateBomUSD(design)` (sanitizes `design` internally).
- **Return shape**:
  ```js
  {
    totalUSD: number,
    lines: Array<{ item: string, usd: number }>
  }
  ```
- **Behavior**:
  - Only adds heatsink + TIM lines when `d.mode !== "bare" && (d.gen === "heatsink" || (d.gen === "chiplet" && d.fins > 0))`.
  - Adds `fanPartId` and `copperPartId` lines if set and found in `PARTS_CATALOG`.
  - For enclosures, brackets, PCBs, and finless chiplets (without fan/copper part swaps), `lines` is `[]` and `totalUSD` is `0`.

---

## 3. `T.solveThermal(design, opts?)`, `T.ASSUMPTIONS`, `T.formatPeakTj(tj)` & 2D Thermal Field

**File**: `/home/antigravity/Kayers523-alt/solidsay/thermal-solver.js` (exports at lines 686–694).

### `T.solveThermal(design, opts?)`
- **Location**: `thermal-solver.js:344-382`.
- **Optional `opts`**: `{ grid?: number (default 32), tol?: number (default 2e-5) }`.
- **Exact return shape**:
  ```js
  {
    grid: Float32Array,       // length nx * ny (default 1024), row-major [j * nx + i], temperatures in °C (inactive cells = d.amb)
    nx: number,               // 32 by default
    ny: number,               // 32 by default
    active: Uint8Array,       // length nx * ny; 1 = active board cell, 0 = outside annulus/polygon
    design: Object,           // sanitized design
    peak: number,             // RAW peak Tj in °C (untouched by >200°C display cap!)
    tj: number,               // alias equal to peak
    plateMax: number,         // max temperature on active plate cells (°C)
    hottest: { ref, name, x, z, power, rjc, rTim, rBase, tPlate, tPlateAvg, tj } | null,
    components: Array<{ ref, name, x, z, power, rjc, rTim, rBase, tPlate, tPlateAvg, tj }>,
    power: number,            // total power W
    thetaJA: number,          // (tj - amb) / power (°C/W), or 0 if power === 0
    balance: number,          // total heatOut W
    residual: number,         // global balanceErr (fraction)
    localResidual: number,    // L1 local PDE residual / Ptot (fraction)
    converged: boolean,
    iterations: number,       // rounded sweeps
    omega: number,            // SOR factor
    conv: { h, Abase, AfinRaw, AfinEff, eta, mL, choke, s, Aeff, kPlate, tPlateMm, notes: string[] },
    network: {
      ref: string,
      stages: Array<{ id: "jc"|"tim"|"spread"|"conv", label: string, R: number, W: number, dT: number, frac: number }>,
      totalDT: number, tjNetwork: number, Rtotal: number, power: number, sourcePower: number,
      tjFD?: number, agreementPct?: number
    },
    warnings: string[],
    ms: number
  }
  ```

### `T.ASSUMPTIONS`
- **Location**: `thermal-solver.js:53-62` (exported at line 687).
- **Type**: `string[]` — exact length **8** plain-text assumption strings (steady state, 2D 32×32 plate + 1D through-thickness, constant film coefficient `h`, straight rectangular fins + 2.2 mm choking, radiation neglected, Lee–Song–Au–Moran spreading, TIM resistance, enclosure/bracket lumped screening).

### `T.formatPeakTj(tj)` & `T.formatPeakTjShort(tj)`
- **Location**: `thermal-solver.js:39-50` (exported at line 688).
- **CRITICAL SIGNATURE**: Both take a **number `tj`** (e.g., `res.peak` or `res.tj`), **NOT** the `res` object! Passing an object returns `"—"`.
- **Constants**: `T.TJ_MODEL_LIMIT_C = 200`.
- **Exact behavior**:
  - Non-number or non-finite (`NaN`, `Infinity`, `null`, `undefined`, object) → `"—"`.
  - `tj <= 200`:
    - `formatPeakTj(tj)` → `tj.toFixed(1) + " °C"` (e.g., `"137.9 °C"`)
    - `formatPeakTjShort(tj)` → `tj.toFixed(1) + " °C"`
  - `tj > 200`:
    - `formatPeakTj(tj)` → `">200 °C — model limit, uncooled bare-die output, not a real temperature"`
    - `formatPeakTjShort(tj)` → `">200 °C"`

### 2D Temperature Field for Generating a Thermal Heatmap PNG
- **Field**: `res.grid` (`Float32Array`, length `res.nx * res.ny`, default `32 * 32 = 1024`).
- **Indexing**: `c = j * res.nx + i` where `i ∈ [0, nx-1]` maps to `x = (-0.5 + (i + 0.5)/nx) * d.W` (left→right) and `j ∈ [0, ny-1]` maps to `z = (-0.5 + (j + 0.5)/ny) * d.D` (top→bottom).
- **Masking**: `res.active[c] === 0` marks void cells (e.g., inner hole and outer corners of annular PCB `preset_robot_joint_foc`, where 700/1024 cells are active; inactive cells have `grid[c] === d.amb`). Heatmap PNG renderer should render inactive cells as background/transparent rather than ambient blue.
- **Color ramp helper**: `T.tempColor(t, lo, hi)` (`thermal-solver.js:665-672`, exported at line 693) returns `[r, g, b]` in **`[0, 1]`** (multiply by 255 and round for RGBA/PNG bytes), using a 6-stop blue→cyan→green→yellow→orange→red ramp. Use `lo = d.amb` and `hi = Math.max(d.amb + 1, res.plateMax)` (note: `grid` stores **plate** temperatures, so `res.plateMax` is the true max of `res.grid`, whereas `res.peak` includes `Rjc + Rtim + Rbase`!).
- **Bilinear sampling helper**: `T.sampleTemperature(result, xMm, zMm)` (`thermal-solver.js:674-684`) returns `number | null` (`null` outside active region).

---

## 4. `EL.solveElectrical(design, thermalResult?, opts?)`, `EL.ASSUMPTIONS` & Passive Designs

**File**: `/home/antigravity/Kayers523-alt/solidsay/electrical-solver.js` (exports at lines 938–973).

### `EL.solveElectrical(design, thermalResult?, opts?)`
- **Location**: `electrical-solver.js:373-668` (exported at line 967).
- **Thermal coupling**: If `thermalResult` is omitted or its `grid.length !== N*N`, `solveElectrical` automatically runs `T.solveThermal(d, { grid: N })` first (`electrical-solver.js:381-383`).
- **Exact return shape (active copper design, `d.copper !== null`)**:
  ```js
  {
    hasCopper: true, hasPowerDelivery: true, applicable: true,
    status: "PASS" | "FLAG",
    message: string,          // EL.DISCLAIMER
    disclaimer: string,       // EL.DISCLAIMER
    design: Object,
    railV: number,
    copper: { traceWidthMm, copperOz, thicknessUm, thicknessMm, crossSectionMm2, layers, vias, railV },
    vGrid: Float32Array,      // length nx*ny, node voltage [V]
    dropGridMv: Float32Array, // length nx*ny, IR drop [mV]
    jGrid: Float32Array,      // length nx*ny, current density [A/mm²]
    rhoGrid: Float32Array,    // length nx*ny, ρ(T) [Ω·m]
    nx: number, ny: number, active: Uint8Array,
    totalCurrentA: number,
    minVoltageV: number,
    worstIrDropMv: number, worstIrDropPct: number,
    worstIrDropDisplay: string, worstIrDropShort: string,
    worstCurrentDensityAmm2: number,
    worstCurrentDensityDisplay: string, worstCurrentDensityShort: string,
    irDropLimitPct: 5.0, irDropLimitMv: number, currentDensityLimitAmm2: 20.0,
    irDropFlag: boolean, currentDensityFlag: boolean, overModelLimit: boolean,
    pass: boolean, converged: boolean, localResidual: number, iterations: number,
    ms: number,
    assumptions: string[],    // same reference as EL.ASSUMPTIONS
    warnings: string[]
  }
  ```

### `EL.ASSUMPTIONS`
- **Location**: `electrical-solver.js:48-53` (exported as `ASSUMPTIONS: ELECTRICAL_ASSUMPTIONS` at line 952).
- **Type**: `string[]` — exact length **4** plain-text assumption strings (DC resistive nodal only, temperature-coupled `ρ(T)`, copper thickness table 0.5/1/2 oz, Pass/Flag thresholds 5.0% IR drop / 20.0 A/mm²).
- Also exported: `EL.DISCLAIMER` (string, line 45), `EL.NO_POWER_MESSAGE` (`"no power delivery in this part"`, line 46), `EL.formatIrDrop(mv, railV)`, `EL.formatCurrentDensity(j)`, `EL.formatResidualPct(frac)`.

### Passive Designs (`design.copper === null` vs omitted)
- **When `d.copper === null`** (`electrical-solver.js:386-428`):
  - Returns a **non-null object** (never throws, never returns `null`) with:
    - `hasCopper: false`, `hasPowerDelivery: false`, `applicable: false`
    - `status: "no power delivery in this part"`, `message: "no power delivery in this part"`
    - `railV: null`, `copper: null`, `vGrid: null`, `dropGridMv: null`, `jGrid: null`, `rhoGrid: null`
    - Numeric fields zeroed: `totalCurrentA: 0`, `minVoltageV: 0`, `worstIrDropMv: 0`, `worstIrDropPct: 0`, `worstCurrentDensityAmm2: 0`, `irDropLimitMv: 0`, `localResidual: 0`, `iterations: 0`
    - Display strings set to `"no power delivery in this part"` (`worstIrDropDisplay`, `worstIrDropShort`, `worstCurrentDensityDisplay`, `worstCurrentDensityShort`)
    - Flags: `irDropFlag: false`, `currentDensityFlag: false`, `overModelLimit: false`, `pass: true`, `converged: true`
    - `assumptions: ELECTRICAL_ASSUMPTIONS`, `warnings: []`.
- **CRITICAL EDGE CASE (`copper` omitted / `undefined` vs `copper: null`)**:
  - In `P.sanitizeDesign(input)` (`presets.js:177, 205-221`), `Object.assign(clone(DESIGN_DEFAULTS), clone(input))` is used. Because `JSON.stringify` strips `undefined` keys, **omitting `copper` or passing `copper: undefined` inherits `DESIGN_DEFAULTS.copper` (`{ traceWidthMm: 5, copperOz: 1, layers: 6, vias: 120 }`) and `railV: 5.0` — it does NOT become passive!**
  - A design is only passive when `copper: null` is explicitly set (as in the 25 passive presets in `P.PRESETS`). Exporters checking for passive designs should check `!elec || !elec.hasPowerDelivery || !elec.applicable` (and `!design.copper`).

---

## 5. Subtle Edge Cases for M2 (STEP, Batch ZIP & Engineering PDF)

1. **`P.massReport` parameter mismatch trap**: `P.massReport(mesh)` requires the output of `P.buildDesignMesh(design)`, **not** `design`. Calling `P.massReport(design)` will throw `TypeError: Cannot read properties of undefined (reading 'forEach')` because `design.shells` is undefined.
2. **`T.formatPeakTj` parameter mismatch trap**: `T.formatPeakTj(tj)` takes the numeric `res.peak` (or `res.tj`), **not** `res`. Passing `res` silently returns `"—"`.
3. **>200 °C designs are the majority (30 of 50 presets!)**: 30/50 presets have `res.peak > 200` (e.g., `CPU Die` 3679.7 °C, `GPU Die` 5139.4 °C, `AMD MI300X` 544.4 °C, `ESP32-S3 Board` 330.4 °C, `Hollow-Shaft Robot Joint FOC` 827.0 °C). Every PDF/CSV/summary text string showing peak `Tj` **must** use `T.formatPeakTj(res.peak)` or `T.formatPeakTjShort(res.peak)` and never print raw `>200 °C` values bare. Likewise, use `elec.worstIrDropDisplay` / `elec.worstCurrentDensityDisplay` (which guard `> railV*1000 mV` and `> 500 A/mm²`).
4. **Negative coordinates are normal in every generator**: `x` and `z` are centered at `0` (so half of all vertices have negative `x` or `z`). In addition, `y < 0` occurs in `heatsink` (`die` spans `y ∈ [-2.5, 0]`) and rectangular `pcb` (`boss` standoffs span `y ∈ [-standoffH, 0]`). STEP `CARTESIAN_POINT` formatting must preserve signs cleanly without `-0.0` artifacts (e.g., `Math.abs(v) < 1e-9 ? 0 : v`).
5. **`Float32Array` precision & vertex deduplication in STEP**: `shell.positions` is `Float32Array` (7 significant digits). When emitting STEP `CARTESIAN_POINT` / `VERTEX_POINT` / `EDGE_CURVE`, reuse the shell's indexed vertices directly (`shell.indices` already references deduplicated per-shell vertices from `MeshBuilder`), and emit one `CLOSED_SHELL` / `MANIFOLD_SOLID_BREP` (or `FACETED_BREP`) per shell in `mesh.shells` since shells never share vertices.
6. **Degenerate triangles**: `MeshBuilder.prototype.tri` (`presets.js:504-507`) drops triangles with duplicate vertex indices (`a === b || b === c || a === c`), and `extrudeGrid2D` drops caps with `|cross| < 1e-12`. Across all 50 presets there are **0** degenerate triangles (`|cross| < 1e-10`). Still, STEP face-normal computation should guard against zero-length normals (`len < 1e-12`) for arbitrary custom designs.
7. **Vertex/triangle scale is modest**: Across all 50 presets, the largest mesh is `preset_drone_fc_305` (**22 shells, 960 vertices, 1,864 triangles**). Even an extreme 100-fin `400×400 mm` heatsink is only **2 shells, 1,208 vertices, 2,408 triangles**. STEP generation in pure JS will be fast and compact (~few hundred KB).
8. **Zero-power (`power: 0`) & bare-mode (`mode: "bare"`) designs**:
   - `power: 0` → `res.peak === d.amb`, `res.plateMax === d.amb`, `res.thetaJA === 0`, `elec.totalCurrentA === 0`, `elec.worstIrDropMv === 0`. Heatmap scaling must avoid dividing by `0` (`hi = Math.max(d.amb + 1, res.plateMax)`).
   - `mode: "bare"` on `heatsink` → `buildDesignMesh` omits the `"die"` shell (1 shell `["body"]`); `estimateBomUSD` returns `$0` / `lines: []`.
9. **Annulus PCB heatmap masking**: `preset_robot_joint_foc` (`gen: "pcb"`, `pcb.outline: "annulus"`) has 324 inactive cells out of 1024 (`res.active[c] === 0`). The PDF heatmap PNG generator must check `res.active[c]` so the center hole and corners render cleanly rather than as ambient-colored solid pixels.
10. **UTF-8 / Latin-1 in jsPDF**: `T.ASSUMPTIONS`, `EL.ASSUMPTIONS`, and `T.formatPeakTj` contain Unicode characters (`°`, `—`, `→`, `·`, `η`, `√`, `Δ`, `×`, `–`, `ρ`, `Ω`, `µ`, `²`, `−`). Standard jsPDF built-in Helvetica font only covers WinAnsi/Latin-1 and corrupts Greek/math glyphs (`η`, `√`, `Δ`, `ρ`, `Ω`, `→`) unless sanitized to ASCII equivalents when writing to PDF.
