# Existing Studio DOM, CSP & Presets Surface — Exploration Handoff

## 1. `index.html` Inspection

### Exact CSP Meta Header (`index.html:17`)
```html
<meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self';" />
```
- Key strictness directives: `connect-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`. Zero external network fetches permitted.

### CSS Design Tokens (`index.html:61-87`)
- Surfaces: `--bg:#150A0D`, `--panel:#241016`, `--panel2:#1C0D12`, `--line:#41222C`
- Text: `--ink:#F7F2F3`, `--dim:#C9B3B9`, `--faint:#A98D94`
- UI Accent (crimson/rose): `--accent:#E11D48`, `--accent-btn:#BE123C`, `--accent-btn-hover:#E11D48`, `--accent-btn-pressed:#9F1239`, `--accent-text:#FB7185`, `--accent-text-bright:#FDA4AF`, `--accent-soft:#3A0F1B`, `--accent-soft-line:#7A2440`, `--focus:#FDA4AF` (note: raw `#E11D48` is never used for small text; use `--accent-text` / `--accent-text-bright`)
- Warning / Limit Flag (amber + `⚠` icon + text): `--flag:#FBBF24`, `--flag-text:#FDE68A`, `--flag-bg:#3A2203`, `--flag-line:#92400E`, `--flag-btn:#92400E`, `--flag-btn-hover:#B45309`
- Warm band (80–100 °C): `--warm:#FB923C`
- Pass / Cool / Verified: `--ok:#34D399`
- Radius: `--radius:10px`

### Mobile & Desktop Responsive Breakpoints (`index.html:387-468`)
- `@media (min-width:560px)` — modal `.scrim` centers `.sheet` (`border-radius:16px`) instead of bottom sheet.
- `@media (max-width:600px)` — hides `.brand .tag`, stacks `.banner` vertically.
- `@media (max-width:899px)` — mobile scrollable page shell (`body { height:auto; min-height:100dvh; overflow-y:auto }`), `.viewport { height:230px }`, `.readout-strip` uses auto-fit grid (`minmax(110px,1fr)`).
- `@media (min-width:900px)` — desktop fixed-height side-by-side `.layout` (`flex-direction:row`), `.panel { flex:0 0 420px }`, single-row `.topbar`, 2×2 `.mode-switcher` grid, wrapped `.pills`, flex `.statusbar`.

### Existing Element IDs & Classes
- **Header / Navigation (`index.html:473-483`)**:
  - `header.topbar`, `.brand` (`SolidSay` + `.tag` `v3 Power-Integrity Engine`), `#localBadge` (`.badge-local`, `#localBadgeText`), `#recordBtn`
  - No navigation link to `monetization.html` yet.
- **Bottleneck Banner (`index.html:485-488`)**: `#hotBanner.banner`, `#autoOptBtn`
- **3D Stage & Readouts (`index.html:491-516`)**:
  - `#gl`, `#glFallback`, `#bigTemp`, `#bigTempLabel`
  - `.view-toolbar`: `#spinBtn`, `#resetCamBtn`
  - `.readout-strip`: `#hudTj`, `#hudTheta`, `#hudElec`, `#hudDeltaChip`/`#hudDelta`, `#hudProbeChip`/`#hudProbe`
  - `.legend-row`: `#legendLo`, `#legendBar`, `#legendHi`
- **Panel Mode Switcher & Tabs (`index.html:518-530`)**:
  - `.mode-switcher`: `#viewModeTop`, `#viewModeBottom`, `#viewModeStackup`, `#viewModeCompare`
  - `nav.tabs` (`role="tablist"`): `#tabbtn-boards` (`#tab-boards`), `#tabbtn-design` (`#tab-design`), `#tabbtn-thermal` (`#tab-thermal`), `#tabbtn-export` (`#tab-export`)
- **Boards Tab (`index.html:534-568`)**:
  - `#boardPills` (famous hardware pills), `#promptInput`, `#promptBuildBtn`, `#promptMsg`
  - `#kicadFileInput`, `#kicadUploadBtn`, `#kicadMsg`
  - Presets selector: `#presetSelect` (`<select>` with 7 optgroups), `#presetApplyBtn`, `#presetNote`
- **Thermal & PDN Tab (`index.html:625-720`)**:
  - `#statTj`, `#statTheta`, `#statMs`, `#grid2d`, `#autoOptBtn2`, `#optMsg`
  - `#elecSection`, `#elecDisclaimer`, `#elecNullNotice`, `#elecActiveControls`, `#statIrDrop`, `#statCurrDensity`, `#statElecStatus`, `#statElecRes`, `#inTraceW`, `#copperSwapSeg`, `#copperUndoBtn`, `#copperSwapMsg`
- **Export & Plans Tab (`index.html:723-771`)**:
  - `.export-grid`: `#expUsdz` (`a.btn.primary[rel="ar"]`), `#arThumb`, `#arLabel`, `#expUsdzDl`, `#expGlb`, `#expStl`, `#expPdf` ("Thermal audit PDF"), `#expCtm`, `#expGist`, `#exportMsg`
  - Custom STEP/IGES section: `#stepBtn` ("Request custom STEP / IGES export")
  - Plans panel: `.price` cards for `Free Maker ($0 forever)`, `Indie ($49 /mo)`, `Verified Report Pack ($99 one-time)` (no Stripe links or license key input yet)
- **Footer Statusbar (`index.html:777-783`)**: `footer.statusbar` (displays `free public demo`, `$0`, `0`, `0`, `Built on the SolidSay v25 offline engine`)
- **Modals (`index.html:785-861`)**:
  - `#airgapModal` (`#airgapTitle`, `#airgapSdkBtn`, `[data-close]`) — opened by `#localBadge` in `app.js:741`
  - `#gateModal` (`#gateTitle`, `#gateBody`, `#gateGoBtn`, `[data-close]`) — currently **unwired** in `app.js`
  - `#leadModal` (`#leadTitle`, `#leadName`, `#leadNeed`, `#leadGoBtn`, `[data-close]`) — currently **unwired** in `app.js` (along with `#stepBtn` and `#airgapSdkBtn`)
  - `#stackupModal` (`#stackupContent`), `#compareModal` (`#saveVariantA/B/C`, `#compareTableContainer`)

### Existing Script Tags (`index.html:864-870`)
```html
<script src="vendor/three.r128.min.js"></script>
<script src="vendor/jspdf.umd.min.js"></script>
<script src="presets.js"></script>
<script src="thermal-solver.js"></script>
<script src="electrical-solver.js"></script>
<script src="exporters.js"></script>
<script src="app.js"></script>
```

---

## 2. `presets.js` Structure & Exports

- **UMD Global**: `window.SolidSayPresets` (CommonJS `module.exports`).
- **`PRESETS` Length**: Exactly **50** (`25` active copper + `25` passive `copper: null`; 46 legacy + 4 ProtoFlow boards in `cat: 6`).
- **`FAMOUS_BOARDS`** (9 entries):
  - Active copper (8): `pi5` (Raspberry Pi 5, `heatsink`, 12 W), `esp32` (ESP32-S3 DevKit, `enclosure`, 5 W), `orin` (NVIDIA Orin Nano, `heatsink`, 25 W), `mi300x` (AMD MI300X, `chiplet`, 750 W), `preset_eth_gateway` (`pcb`, 8.5 W), `preset_robot_io_24v` (`pcb`, 14 W), `preset_robot_joint_foc` (`pcb`, 28 W), `preset_drone_fc_305` (`pcb`, 35 W).
  - Passive `copper: null` (1): `nema17` (NEMA-17 Bracket, `bracket`, 8 W).
- **Sample Active Presets** (in `PRESETS`): `CPU Die` (125 W, 1.8 V), `GPU Die` (250 W, 12 V), `Neural Engine / NPU Die` (35 W, 1.8 V), `Chiplet Package (multi-die)` (180 W, 12 V), `HBM Memory Stack` (140 W, 5 V). Note: legacy presets have `name` (not `id`), while the 4 ProtoFlow presets have both `id` and `name`.
- **Sample Passive (`copper: null`) Presets** (in `PRESETS`): `Heat Spreader Lid`, `Extruded Fin Heatsink`, `Cold Plate`, `Fan Shroud (40mm)`, `Vapor Chamber`.
- **`>200 °C` Model-Limit Stress Presets** (30 of 50 presets trigger `peak > 200 °C` at default natural convection, including `GPU Die` ~5139 °C, `CPU Die` ~3680 °C, `AMD MI300X Chiplet Mockup` ~544 °C, `ESP32-S3 Board` ~330 °C, `Cold Plate` ~1945 °C, `preset_drone_fc_305` ~350 °C).
- **`PARTS_CATALOG` Shape**: Array of **24** items across 5 `kind`s (`"tim"`, `"heatsink"`, `"fan"`, `"package"`, `"copper"`). Each entry has `{ id, kind, mfr, mpn, desc, priceUSD, distributor: { name, query }, ...kindSpecificProps }`.
- **`buildDesignMesh(design)` Signature & Return**: Takes a sanitized design object (e.g., from `designFromPreset(p)` or `sanitizeDesign(d).design`) and returns `{ shells: Array<{ role, positions, indices }>, warnings: string[], design }`.

---

## 3. Solver & Exporter UMD Globals & Signatures

| Module | UMD Global | Key Verified Exports & Signatures |
|---|---|---|
| `presets.js` | `window.SolidSayPresets` | `PRESETS` (50), `FAMOUS_BOARDS` (9), `PARTS_CATALOG` (24), `COPPER_OZ_TABLE`, `designFromPreset(p)`, `sanitizeDesign(d)`, `buildDesignMesh(design)`, `checkMesh(m)`, `checkShell(sh)`, `massReport`, `estimateBomUSD`, `applyPart`, `previewSwap`, `SwapHistory` |
| `thermal-solver.js` | `window.SolidSayThermal` | `TJ_MODEL_LIMIT_C` (`200`), `ASSUMPTIONS` (Array of 8 strings), `formatPeakTj(tj)`, `formatPeakTjShort(tj)`, `solveThermal(d)`, `solveGrid`, `solveGridMultilevel`, `resistanceNetwork`, `autoOptimizeToTarget`, `runThermoBench5()` |
| `electrical-solver.js` | `window.SolidSayElectrical` | `DISCLAIMER`, `NO_POWER_MESSAGE` (`"no power delivery in this part"`), `ASSUMPTIONS` (Array of 4 strings), `solveElectrical(d, tr?)`, `runElectroBench3()`, `formatIrDrop`, `formatCurrentDensity`, `formatResidualPct` |
| `exporters.js` | `window.SolidSayExporters` | `parseKiCadPcb`, `exportSTL`, `generateUSDZ`, `bakeThermalGrid512`, `encodeRawPNG`, `storeZip(files)`, `exportCTM`, `exportGistSnapshot`, `generatePDFReport(design, result, baselineResult, elecResult)`, `createSolidSayMCP(appState)` |

---

## 4. Existing Unit Test Suite & Critical Invariants

Ran `node tests/run-tests.js`: **51 passed, 0 failed**.

Critical invariants checked by existing tests that E2E and implementation must preserve:
1. **`tests/presets.test.js`**:
   - `P.PRESETS.length === 50` (46 legacy + 4 ProtoFlow `cat === 6`).
   - Every preset in `P.PRESETS` has explicit `copper` (object or `null`), builds a watertight outward-oriented mesh, and `MI300X` is 750 W everywhere.
   - `PARTS_CATALOG.length >= 20` with `mpn`, `mfr`, numeric `priceUSD`.
   - `COPPER_OZ_TABLE` locked (`0.5 -> 17.5 µm`, `1 -> 35.0 µm`, `2 -> 70.0 µm`).
2. **`tests/thermal-solver.test.js:156-167`**:
   - Reads `app.js` source text directly!
   - Requires **exactly 1** line containing `tjEl.textContent` AND that line must call `formatPeakTjShort`.
   - Requires **exactly 1** line containing both `statTj` and `textContent` AND that line must call `formatPeakTj(tj)` (without `Short`).
   - `RESULT.peak` stays numeric (`~5139.4` for GPU Die); `formatPeakTj` caps display at `>200 °C` with `"model limit"` and `"not a real temperature"`.
   - `runThermoBench5()` passes all 5 cases with residual ≤ 3%.
3. **`tests/electrical.test.js`**:
   - All 50 presets solve cleanly: 25 active (`localResidual < 0.03`) + 25 passive (`copper: null`, `hasPowerDelivery: false`, `message: "no power delivery in this part"`).
   - `runElectroBench3()` passes all 3 cases with `< 0.5%` error and `< 3%` KCL residual; reference literals must remain hand-computed literals (no solver helper calls inside `runElectroBench3`).
4. **`tests/exporters.test.js`**:
   - `generateUSDZ` uses `scale === 0.001`, `metersPerUnit = 1`, `<a rel="ar"` with `<img`.
   - `generatePDFReport(d, res)` (2 args) and `generatePDFReport(d, res, null, elec)` (4 args) both return `{ pdfBlob || pdfArrayBuffer }` for active and `copper: null` presets.
   - `createSolidSayMCP()` returns `version: "2.0.0"` and `run_thermal_gate` includes `peakTjDisplay` and complete `electrical` summary.
