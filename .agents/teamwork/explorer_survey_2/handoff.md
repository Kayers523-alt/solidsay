# Explorer 2 Technical Survey Handoff (`explorer_survey_2`)

**Core Summary**: SolidSay is a zero-build, zero-cloud, UMD vanilla-JS engineering studio (`presets.js`, `thermal-solver.js`, `electrical-solver.js`, `exporters.js`, `app.js`, `index.html`) with vendored `three.r128.min.js` and `jspdf.umd.min.js` and 51 passing Node.js tests (`node tests/run-tests.js`). Every technical monetization feature — offline cryptographic license verification, Pro preset packs & template marketplace, genuine ISO 10303-21 STEP + multi-format/multi-preset batch ZIP export, persistent saved projects & delta comparison reports, enhanced multi-page Engineering PDF reports, and SolidSay Verified / Team-Enterprise private libraries & air-gapped on-prem config — can be built 100% client-side with zero external runtime dependencies while preserving all 51 existing tests and the strict CSP (`connect-src 'self'`).

---

## 1. Observation

### 1.1 Repository & Runtime Architecture
- **Stack**: Plain HTML/CSS/JS, zero bundler, zero npm dependencies, zero runtime network calls (`index.html:17,28-29,864-870`).
- **Node.js runtime**: `v22.23.5` (supports built-in `crypto` and `globalThis.crypto.subtle` Web Crypto API).
- **CSP (`index.html:17`)**:
  `default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self';`
  - **Implication**: `connect-src 'self'` and `form-action 'self'` forbid `fetch`/XHR or `<form>` posts to external origins, while standard `<a href="https://buy.stripe.com/..." target="_blank" rel="noopener noreferrer">` links are permitted without weakening CSP.
- **UMD Pattern**: All 4 core modules (`presets.js:15-19`, `thermal-solver.js:14-18`, `electrical-solver.js:19-26`, `exporters.js:10-17`) export via `module.exports` in Node and `window.SolidSay*` in browser. Dependency DAG is strictly acyclic:
  `presets.js` → `thermal-solver.js` → `electrical-solver.js` → `exporters.js` → `app.js`.
- **Vendored libraries**: `vendor/three.r128.min.js` (MIT) and `vendor/jspdf.umd.min.js` (MIT, `vendor/LICENSE.jspdf`).
- **Existing test suite**: `node tests/run-tests.js` executes all `tests/*.test.js` files (`electrical.test.js`, `exporters.test.js`, `presets.test.js`, `thermal-solver.test.js`). Verified run: **`51 passed, 0 failed`**.
- **Legacy artifact**: `SolidSay-v25.html` (1.81 MB, 22,568 lines) is an older single-file version; active app is `index.html` + modular JS files.

### 1.2 Geometry, Coordinate System & Preset Data Model (`presets.js`)
- **Coordinate convention (`presets.js:12-13`)**: Millimetres (`mm`), origin at plate centre, `+y` up, `x` spans width `W` (`-W/2..+W/2`), `z` spans depth `D` (`-D/2..+D/2`).
- **Design schema (`presets.js:140-158`)**:
  - `GENERATORS = ["heatsink", "enclosure", "chiplet", "bracket", "pcb"]`.
  - `DESIGN_DEFAULTS`: `{ gen, W, D, fins, finH, finT, baseT, dies, power, powerPeak, powerMode, amb, air, hNat, hForced, mat, mode, timId, rjc, srcW, srcD, encH, ports, pcb, railV, copper, heatsinkPartId, fanPartId, copperPartId, board, showcase, presetName }`.
  - `MATERIALS` (`presets.js:27-31`): `fr4` (k=0.3), `aluminum` (Al 6061-T6, k=167, ρ=2700, cp=896, $6.5/kg), `copper` (Cu C110, k=385, ρ=8940, cp=385, $14/kg).
  - `COPPER_OZ_TABLE` (`presets.js:37-41`): Locked at `0.5 oz = 17.5 µm`, `1 oz = 35 µm`, `2 oz = 70 µm`.
  - `PARTS_CATALOG` (`presets.js:59-127`): 23 datasheet parts (`tim`, `heatsink`, `fan`, `package`, `copper`) with `mfr`, `mpn`, `priceUSD`, and `distributor: { name, query }` (DigiKey, LCSC, Retail, JLCPCB/PCBWay).
  - `sanitizeDesign(input)` (`presets.js:176-223`): Clamps all numeric fields to `LIMITS`, enforces `maxFinsFor(W, finT)` with `MIN_FIN_GAP_MM = 0.3`, preserves explicit `copper: null` / `railV: null` for passive mechanical parts.
- **Mesh representation (`presets.js:495-882`)**:
  - `buildDesignMesh(design)` returns `{ shells, warnings, design, keepout?, ports?, interiorH? }`.
  - Each shell is `{ role, positions: Float32Array, indices: Uint32Array }` where `role` ∈ `{"body", "die", "wall", "boss", "lid", "board", "base", "component"}`.
  - Every shell is a closed, consistently outward-oriented 2-manifold (`signedVolume(shell) > 0`, `checkShell` verifies every undirected edge has count 2 and 0 directed-edge flips).
  - Primitive builders: `boxShell`, `latheShell`, `buildMountingBossRing`, `extrudeGrid2D`, `plateWithHoles`, `buildHeatsink`, `voxelShell`, `buildEnclosure`, `buildPCB`, `buildChiplet`, `buildBracket`.
  - Mass & BOM: `massReport(mesh)` (`presets.js:930-937`) returns `{ volumeCm3, massFdmG, massAlG, massMetalG }`; `estimateBomUSD(design)` (`presets.js:965-985`) returns `{ totalUSD, lines }`.
- **Locked Test Invariants (`tests/presets.test.js:6-9,34-37`, `tests/electrical.test.js`)**:
  - `P.PRESETS.length === 50` (46 legacy + 4 ProtoFlow, `cat: 0..6`, 25 active copper + 25 passive `copper: null`).
  - `P.MI300X_OAM_POWER_W === 750`.
  - `P.PARTS_CATALOG.length >= 20`.

### 1.3 Thermal & Electrical Solvers (`thermal-solver.js`, `electrical-solver.js`)
- **Thermal (`thermal-solver.js`)**:
  - `solveThermal(design, opts)` (`thermal-solver.js:371-382`): Coarse-to-fine (8→16→32, configurable `grid: 64`, `tol`) 2D finite-difference plate solver with SOR + mean-mode energy balance + analytical fin efficiency `tanh(mH)/(mH)` + natural-convection choking below `2.2 mm`.
  - Returns `{ grid (Float64Array), nx, ny, design, peak, tj, plateMax, hottest, components, power, thetaJA, balance, residual, localResidual, converged, iterations, omega, conv, warnings, active, network, ms }`.
  - `TJ_MODEL_LIMIT_C = 200` (`thermal-solver.js:39-50`): Display-only cap via `formatPeakTj` / `formatPeakTjShort`; `result.peak` stays raw numeric.
  - `ASSUMPTIONS` (`thermal-solver.js:53-62`): 8 explicit engineering assumption strings.
  - `runThermoBench5()` (`thermal-solver.js:580-660`): 5 analytical/grid-convergence benchmarks (TB1–TB5) including independent hand-computed fin efficiency η and 32² vs 64² re-solve on 6 boards.
- **Electrical (`electrical-solver.js`)**:
  - `solveElectrical(design, thermalResult)` (`electrical-solver.js:619-668`): 32×32 2D nodal KCL DC IR-drop solver coupled sequentially to `thermalResult.grid` via `ρ(T) = 1.68e-8 * (1 + 0.00393 * (T - 20))`.
  - Passive parts (`copper: null`) return `{ hasPowerDelivery: false, status: "no power delivery in this part", ... }`.
  - Active parts return `{ hasPowerDelivery: true, railV, copper, vGrid, dropGridMv, jGrid, rhoGrid, totalCurrentA, worstIrDropMv, worstIrDropPct, worstIrDropDisplay, worstIrDropShort, worstCurrentDensityAmm2, worstCurrentDensityDisplay, worstCurrentDensityShort, irDropLimitPct: 5.0, currentDensityLimitAmm2: 20.0, irDropFlag, currentDensityFlag, overModelLimit, pass, converged, localResidual, ms, assumptions }`.
  - `ASSUMPTIONS` (`electrical-solver.js:48-53`) and `DISCLAIMER` (`electrical-solver.js:45`).
  - `runElectroBench3()` (`electrical-solver.js:677-887`): 3 hand-computed analytical benchmarks (EB1–EB3).

### 1.4 Export Pipeline (`exporters.js`) & Current UI Gaps (`app.js`, `index.html`)
- **Exact exports of `exporters.js:861-875`**:
  - `parseKiCadPcb(sexprStr)` (`exporters.js:85-180`): Client-side S-expression parser extracting `Edge.Cuts` bounding box and footprints.
  - `exportSTL(design, result)` (`exporters.js:185-247`): Binary STL from `P.buildDesignMesh(design)` + `P.checkMesh(mesh)` manifold validation. Returns `{ buffer, triangleCount, isWatertight, badEdges, orientationErrors, check }`.
  - `generateUSDZ(design, result)` (`exporters.js:369-452`): Uncompressed ZIP (`storeZip`) containing ASCII `design.usda` (scaled `0.001` mm→m, vertex UVs) + 512×512 baked thermal `thermal.png` (pure-JS `encodeRawPNG` with uncompressed zlib blocks).
  - `storeZip(files)` (`exporters.js:454-523`): Pure-JS ZIP writer (STORE method, CRC-32, 64-byte extra-field alignment on file index 0 for USDZ).
  - `exportCTM(design, result, elecResult)` (`exporters.js:573-630`): `SolidSay-CTM-v1` RC thermal network + `buildElectricalSummary`.
  - `exportGistSnapshot(design, result, elecResult)` (`exporters.js:635-651`): JSON state + thermal/electrical summary snapshot.
  - `generatePDFReport(design, result, baselineResult, elecResult)` (`exporters.js:656-794`): Uses vendored `jsPDF` (A4 portrait). Currently 1-page card with summary box, 1D resistance stackup, electrical screener lines, local-residual verification box, and outdated footer (`exporters.js:787`: `"Free Maker ($0) · Indie ($49/mo) · Verified Report Pack ($99)"`). Missing: `T.ASSUMPTIONS`, `EL.ASSUMPTIONS`, geometry/BOM/mass specs, embedded heatmap image, comparison deltas, and SolidSay Verified benchmark/calibration section.
  - `createSolidSayMCP(appState)` (`exporters.js:799-859`): Deterministic enterprise interface (`get_enterprise_project`, `update_enterprise_project`, `run_thermal_gate`), exposed as `window.SolidSayMCP` (`app.js:903`).
- **Observed Stubs / Unwired Controls**:
  - `app.js:867-869`: `#expGlb` only writes `".GLB download initiated."` — no `.glb` file is generated or downloaded.
  - `index.html:545` (`#promptBuildBtn`), `index.html:748` (`#stepBtn`), `index.html:797` (`#airgapSdkBtn`), `index.html:804-815` (`#gateModal`/`#gateGoBtn`), `index.html:818-835` (`#leadModal`/`#leadGoBtn`) have **no event listeners** in `app.js`.
  - `app.js:33-41`: `solidsay_state_ring_v2` stores last 10 states in `localStorage` with no UI; `variants = { A, B, C }` (`app.js:44,785-813`) is in-memory only and lost on reload.

---

## 2. Logic Chain

1. **Zero-Cloud & Test-Stability Constraints Drive Module Boundaries**:
   - Because `tests/presets.test.js:7` asserts `P.PRESETS.length === 50` and `tests/electrical.test.js` sweeps all 50 presets, **extra Pro preset packs, marketplace templates, and private enterprise presets MUST NOT mutate `P.PRESETS`**; they must live in dedicated UMD modules (`preset-packs.js`, `marketplace.js`, `enterprise.js`) that reuse `P.designFromPreset` and `P.sanitizeDesign`.
   - Because `index.html:17` enforces `connect-src 'self'` and `form-action 'self'` and `README.md:13` promises zero cloud calls, all payments must use external **Stripe Payment Links** via `<a href="..." target="_blank" rel="noopener noreferrer">` (centralized in `monetization-config.js`), and all license verification, STEP export, batch ZIP export, project storage, PDF generation, and benchmark verification must execute 100% locally.

2. **Offline License Key Verification Architecture (`license.js` + `tools/keygen.js`)**:
   - Web Crypto API (`crypto.subtle`) supports **ECDSA P-256 with SHA-256** across all modern browsers (Chrome, Firefox, Safari/iOS WebKit) AND Node.js 22 (`globalThis.crypto.subtle`), making it strictly more portable than Ed25519 in Web Crypto.
   - Token format `SSAY-<b64url(canonicalJSON)>.<b64url(sig64)>` carries `{ v, id, tier, org, email, seats, verified, packs, issued, expires, demo? }`. Only the **public key (JWK)** is embedded in `license.js`; the private key stays solely with the owner via `tools/keygen.js` (zero-dep Node CLI using built-in `crypto`).
   - Entitlements derive deterministically from `{ tier, verified, packs, expires }` against `Date.now()`:
     - `free`: 50 core presets, 3D viewer, thermal/IR-drop solver, STL/USDZ/CTM/Gist export, up to 3 saved projects, basic 1-page PDF preview/audit.
     - `pro` (one-time or subscription): unlocks Extra Preset Packs (GPUs, Power Electronics, LED Drivers), STEP export, Batch ZIP export, unlimited Saved Projects, Side-by-Side Comparison Reports (HTML/CSV/PDF), full Engineering PDF Reports.
     - `verified` (add-on or bundle flag `verified: true`): unlocks SolidSay Verified mode (on-device ThermoBench-5 + ElectroBench-3 + 64×64 grid-refinement verification certificate, calibration offset / derating envelope, Verified badge & certificate page in Engineering PDF).
     - `team` / `enterprise`: all Pro + Verified features + Private Preset Library (import/export/lock), org/seat license metadata in UI & PDF, Air-Gap On-Prem Config & Offline Deployment Bundle export, extended `window.SolidSayMCP`.
     - `education`: classroom seat count + Pro/lesson-pack entitlements.
   - **Secure Context Caveat (`file://`)**: On Chromium, `window.crypto.subtle` is `undefined` when opened directly via `file://` (works on HTTPS GitHub Pages, `http://localhost`, and Node 22). `license.js` should detect `!globalThis.crypto || !globalThis.crypto.subtle` and display a clear guidance message (or optionally include a ~180-line pure-JS Ed25519 verifier if `file://` double-click air-gap support is prioritized over Web Crypto P-256).

3. **Genuine Offline STEP Export (ISO 10303-21 AP214/AP203) & Batch Export**:
   - Because `P.buildDesignMesh(design)` (`presets.js:861-882`) already guarantees closed, outward-oriented 2-manifold triangle shells in millimetres (`+y` up), every shell maps 1-to-1 to a valid ISO 10303-21 **`FACETED_BREP`** solid:
     - Deduplicated `CARTESIAN_POINT`s from `shell.positions` → `POLY_LOOP` per triangle (3 point refs) → `FACE_OUTER_BOUND` → `FACE` → `CLOSED_SHELL` → `FACETED_BREP('<role>', #shell)`.
     - Wrapped in standard AP214 `AUTOMOTIVE_DESIGN` header, `SI_UNIT(.MILLI.,.METRE.)`, `GEOMETRIC_REPRESENTATION_CONTEXT(3)`, `FACETED_BREP_SHAPE_REPRESENTATION`, `PRODUCT_DEFINITION_SHAPE`, and `SHAPE_DEFINITION_REPRESENTATION`.
   - `FACETED_BREP` with `POLY_LOOP` is 3–5× smaller than `ADVANCED_FACE`/`EDGE_CURVE`, opens cleanly in FreeCAD, SolidWorks, Fusion 360, Onshape, and KiCad, and generates in <10 ms for typical SolidSay triangle counts (100–800 tris).
   - **Batch Export**: `exporters.js:454-523` already implements pure-JS `storeZip(files)`. Generalizing `storeZip(files, { align64: true })` (defaulting `align64: true` for USDZ backward compatibility, `false` for standard `.zip`) enables `exportBatchZip(items, formats, opts)` to bundle multi-format exports of the active design OR multi-preset/multi-project sweeps (STL, STEP, USDZ, CTM-JSON, Engineering PDF, Gist JSON + `manifest.json` + `summary.csv`) into a single offline `.zip` download.

4. **Extra Preset Packs & Premium Template Marketplace (`preset-packs.js`, `marketplace.js`)**:
   - All pack presets and marketplace templates use the exact `P.designFromPreset` / `P.sanitizeDesign` schema, with explicit `copper` (`object` or `null`) and `railV`, ensuring every single preset passes `P.checkMesh` (watertight) + `T.solveThermal` (`localResidual < 0.03`) + `EL.solveElectrical`.
   - Standardized **`SolidSay-Pack-v1`** JSON format serves three features with one validator: (a) Pro Preset Packs (GPUs, Power Electronics, LED Drivers + Sponsored Preset slot), (b) Marketplace Templates (enclosures, heatsinks, boards) with creator attribution, Stripe Payment Link, and 75%/25% (20–30% cut) revenue-split calculator + local `.solidsay-pack.json` submission export, and (c) Enterprise Private Preset Libraries (`visibility: "private"`, optional `locked: true`).

5. **Saved Projects & Comparison Reports (`projects.js`)**:
   - Persists named projects in `localStorage` (`solidsay_projects_v1`) with full JSON import/export (`.solidsay-project.json`) and migrates/upgrades the volatile A/B/C variant comparison (`app.js:44,785-813`) into a persistent side-by-side comparison engine.
   - Computes structured deltas across geometry (W, D, fins, finH, volume, FDM/Al mass, BOM USD), thermal (Peak Tj respecting `T.TJ_MODEL_LIMIT_C`, θJA, 4 resistance stages), and electrical (worst IR drop mV/%, worst J A/mm², pass/flag, handling `copper: null`), exportable as CSV, JSON, and multi-page Comparison PDF.

6. **Engineering PDF Reports & SolidSay Verified (`exporters.js` + `verified.js`)**:
   - `generatePDFReport` (`exporters.js:656-794`) already works in both browser and Node via `vendor/jspdf.umd.min.js`. Extending it with an optional `options` 5th argument (`generatePDFReport(design, result, baselineResult, elecResult, options)`) preserves 100% backward compatibility with `tests/exporters.test.js:71-76,132-133`.
   - New sections: Geometry/Mass/BOM table, embedded thermal heatmap PNG (using `encodeRawPNG` or canvas data URL), `T.ASSUMPTIONS` + `EL.ASSUMPTIONS`, optional Comparison Delta table, license/org header & updated footer, and (when `verified` is active) **SolidSay Verified Certificate** populated by real on-device `T.runThermoBench5()` + `EL.runElectroBench3()` + live 32²-vs-64² grid-refinement check on the active design + SHA-256 deterministic digest.

---

## 3. Caveats

- **`file://` vs Secure Context for `crypto.subtle`**: Chromium restricts `window.crypto.subtle` on `file://` URLs (it works on GitHub Pages HTTPS, `http://localhost`, and Node 22). If air-gapped Enterprise users double-click `index.html` from disk without a local HTTP server, ECDSA via `crypto.subtle` will be unavailable unless a pure-JS verifier (e.g. pure-JS Ed25519 or P-256) is included as fallback. Decision should be confirmed during planning.
- **STEP Representation Fidelity**: `FACETED_BREP` produces genuine, standards-compliant ISO 10303-21 solid STEP files from SolidSay's watertight triangle meshes, which import as solid bodies in FreeCAD/SolidWorks/Fusion 360; however, curved features (mounting holes, bosses, annular PCBs) remain faceted polygons rather than analytical NURBS/cylindrical B-Rep surfaces. This should be honestly stated in UI copy.
- **Unwired Existing UI**: `#expGlb` (`app.js:867-869`) is currently a stub, and `#promptBuildBtn`, `#stepBtn`, `#airgapSdkBtn`, `#gateModal`, `#leadModal` are unwired in `app.js`. Implementing or cleaning these up should be scoped in the plan so no dead buttons remain.
- **jsPDF Image Embedding in Node vs Browser**: `doc.addImage(pngBytes, "PNG", ...)` in `vendor/jspdf.umd.min.js` should be verified in Node.js tests (some jsPDF builds expect base64 data URI `"data:image/png;base64,..."` rather than raw `Uint8Array`); `encodeRawPNG` already produces valid PNG bytes that can be base64-encoded in both browser and Node.
- **Single-File `SolidSay-v25.html`**: Not inspected beyond header; assumed to be a legacy archive not modified by this effort.

---

## 4. Conclusion

### Recommended Clean Module Boundaries (Zero Build, UMD Browser + Node)
Add the following self-contained UMD modules (loaded in `index.html` after `exporters.js` and before `app.js`, and testable directly via `node tests/run-tests.js`):

| Module | Depends On | Responsibilities |
|---|---|---|
| `monetization-config.js` | *(none)* | Single source of truth for Stripe Payment Links, pricing tiers, affiliate/print-on-demand URLs (JLC3DP, Craftcloud, DigiKey/LCSC), sponsorship/Ko-fi/GitHub Sponsors links, creator revenue-split rate (25% fee / 75% creator), contact email/links, and `airgapMode` flag. |
| `license.js` | `monetization-config.js` | Offline ECDSA P-256 (Web Crypto) key verification (`SSAY-<payload>.<sig>`), embedded public JWK, built-in demo keys, `localStorage` persistence, tier/pack/verified/seat entitlement resolver. |
| `tools/keygen.js` | Node `crypto` | Owner-only CLI to generate keypairs (`--init-keys`), sign customer/org/edu license keys (`--sign`), and verify keys (`--verify`). Never loaded in browser. |
| `preset-packs.js` | `presets.js` | Extra Pro preset packs (**GPUs**, **Power Electronics**, **LED Drivers**), **Sponsored Preset** slot(s), and `SolidSay-Pack-v1` schema validator. Keeps `P.PRESETS` at exact length 50. |
| `marketplace.js` | `presets.js`, `preset-packs.js`, `monetization-config.js` | Premium template catalog (enclosures, heatsinks, boards), Stripe link mapping, creator submission validator (watertight + solver residual check), 75/25 payout calculator, `.solidsay-pack.json` import/export. |
| `projects.js` | `presets.js`, `thermal-solver.js`, `electrical-solver.js` | `localStorage` saved project CRUD (`solidsay_projects_v1`), `.solidsay-project.json` import/export, persistent side-by-side comparison engine (geometry + thermal + electrical deltas, CSV/JSON export). |
| `verified.js` | `presets.js`, `thermal-solver.js`, `electrical-solver.js` | SolidSay Verified engine: runs `T.runThermoBench5()`, `EL.runElectroBench3()`, live 32²-vs-64² grid-refinement check on active design, optional thermocouple calibration offset & derating envelope, deterministic SHA-256 verification certificate. |
| `enterprise.js` | `presets.js`, `preset-packs.js`, `license.js` | Private Preset Library (`localStorage` + JSON import/export + lock toggle), org/seat metadata helpers, On-Prem Air-Gap Config generator (`solidsay-onprem-config.json` + offline deployment bundle manifest). |
| `exporters.js` *(extend)* | `presets.js`, `thermal-solver.js`, `electrical-solver.js` | Add `exportSTEP(design, result)` (ISO 10303-21 `FACETED_BREP`), generalize `storeZip` + add `exportBatchZip(items, formats, opts)`, enhance `generatePDFReport(..., options)` (assumptions, geometry/BOM, heatmap PNG, comparison deltas, Verified certificate, updated footer), and wire `SolidSayMCP` extensions. |
| `monetization.html` *(new page)* | `monetization-config.js` | Standalone Monetization & Licensing page hosting Stripe checkout links, tier comparison, Sponsorships/Donations, Education classroom packs & lesson plans, Paid Custom Work brief generator/contact, and Tutorials/YouTube content hub. |

### Key Technical Risks & Mitigations
1. **Breaking the 51 existing tests**: Mitigate by never mutating `P.PRESETS`, keeping `generatePDFReport` 4-arg signature backward-compatible, and keeping `storeZip` 64-byte USDZ alignment default.
2. **CSP / Zero-Cloud Violations**: Mitigate by using only `<a target="_blank" rel="noopener noreferrer">` for Stripe/affiliate links, zero `fetch()` calls, and an `airgapMode` enterprise toggle that strips all external links.
3. **Model-Limit Leakage in Comparisons/PDFs**: Always route displayed Tj through `T.formatPeakTj`/`formatPeakTjShort` (200 °C cap) and electrical outputs through `EL.formatIrDrop`/`EL.formatCurrentDensity` (and handle `copper: null` cleanly).
4. **Heavy Computation Blocking UI**: `T.runThermoBench5()` + 64×64 grid refinement takes ~200–500 ms; run on-demand via explicit "Run SolidSay Verified Check" button (with progress state) rather than on every slider drag.

---

## 5. Verification Method

1. **Baseline Verification (already executed)**:
   ```bash
   cd /home/antigravity/Kayers523-alt/solidsay && node tests/run-tests.js
   ```
   Expected: `51 passed, 0 failed`.
2. **Inspect Cited Source Locations**:
   - `exporters.js:85-180` (KiCad parser), `185-247` (STL), `252-452` (USDZ + PNG), `454-523` (storeZip), `573-651` (CTM + Gist), `656-794` (jsPDF), `799-875` (SolidSayMCP + exports).
   - `presets.js:27-127` (materials/catalog), `140-223` (defaults/sanitize), `353-439` (50 presets), `495-882` (2-manifold mesh builders), `897-985` (checkMesh/mass/BOM).
   - `thermal-solver.js:39-62,371-382,600-660` (model limit, assumptions, solveThermal, ThermoBench-5).
   - `electrical-solver.js:31-53,619-668,870-974` (thresholds, assumptions, solveElectrical, ElectroBench-3).
   - `index.html:17,500-872` (CSP, UI structure, modals, scripts) and `app.js:32-45,785-911` (state ring, variants, exporters, stubs).
3. **Post-Implementation Automated Test Targets** (to be added in `tests/*.test.js` and run via `node tests/run-tests.js`):
   - `tests/license.test.js`: Sign with `tools/keygen.js` / Web Crypto, verify valid/tampered/expired keys, verify entitlement matrix for all tiers.
   - `tests/step-batch.test.js`: Validate ISO-10303-21 STEP output across all 5 generators (`heatsink`, `enclosure`, `chiplet`, `bracket`, `pcb`) — headers, `SI_UNIT(.MILLI.,.METRE.)`, `CLOSED_SHELL` count == `mesh.shells.length`, `FACE` count == total triangles, finite coordinates; validate batch ZIP structure & `manifest.json`/`summary.csv`.
   - `tests/packs-marketplace.test.js`: Validate every preset in GPUs / Power Electronics / LED Drivers / Marketplace / Sponsored packs is watertight (`checkMesh`), solves thermally (`localResidual < 0.03`), and solves electrically (valid copper or explicit `copper: null`); validate `P.PRESETS.length === 50` unchanged.
   - `tests/projects-verified.test.js`: Validate saved project CRUD + JSON round-trip, comparison delta math (including `>200 °C` and `copper: null`), Verified benchmark certificate generation, and enhanced Engineering PDF generation in Node.
