# M2 Explorer 3 Handoff — Tests, jsPDF in Node & Interface Contracts

**Explorer**: `m2_exp3_tests_contracts`  
**Scope**: `tests/run-tests.js`, `tests/harness.js`, `tests/exporters.test.js` (+ exporter checks in `tests/electrical.test.js`), `vendor/jspdf.umd.min.js` in Node, and `PROJECT.md § Interface Contracts` for `exporters.js` (M2).

---

## 1. Test Runner (`tests/run-tests.js`) & Harness (`tests/harness.js`)

### `tests/run-tests.js` (12 lines)
- **Discovery**: Synchronously reads `__dirname` (`tests/`) via `fs.readdirSync(__dirname)`, filters for `/\.test\.js$/`, sorts alphabetically (`.sort()`), and runs `require(path.join(__dirname, f))` on each match (`tests/run-tests.js:7-9`).
  - Therefore, adding `tests/step-batch-pdf.test.js` will be **automatically discovered and executed** by `node tests/run-tests.js` with zero edits to `run-tests.js`.
  - **Important**: The runner is **100% synchronous** — it prints summary counts immediately after the `.forEach(require)` loop (`tests/run-tests.js:10-11`) and calls `process.exit(1)` if `h.results.fail` is non-zero. All M2 exporter functions (`exportSTEP`, `storeZip`, `exportBatchZip`, `generatePDFReport`) are synchronous, so `step-batch-pdf.test.js` should use synchronous `test(name, fn)` callbacks.
- **Current baseline**: `node tests/run-tests.js` runs 4 files (`electrical.test.js`, `exporters.test.js`, `presets.test.js`, `thermal-solver.test.js`) -> **51 passed, 0 failed**.

### `tests/harness.js` (15 lines)
Exports `{ test, suite, ok, near, rel, eq, throws, results }` (`tests/harness.js:14`):
- `suite(name, fn)` (`L8`): prints `\n<name>` and invokes `fn()` synchronously.
- `test(name, fn)` (`L4-7`): runs `fn()` inside `try/catch`; increments `results.pass` (logs `  ✓ <name>`) or `results.fail` + pushes `"<name>: <msg>"` to `results.failures` (logs `  ✗ <name>` + first 3 stack lines).
- `ok(cond, msg)` (`L9`): truthy check (`if (!cond) throw`).
- `near(a, b, tol, msg)` (`L10`): absolute tolerance `Math.abs(a - b) <= tol` (also catches `NaN` via `!(...)`).
- `rel(a, b, tol, msg)` (`L11`): relative tolerance `Math.abs(a - b) / Math.max(1e-12, Math.abs(b)) <= tol`.
- `eq(a, b, msg)` (`L12`): strict `===` equality.
- `throws(fn, msg)` (`L13`): asserts `fn()` throws synchronously.
- `results` (`L3`): `{ pass: 0, fail: 0, failures: [] }`.
- Note: There is **no** `assert` or `deepEqual` helper exported — use `ok`, `eq`, `near`, `rel`, `throws`.

---

## 2. Existing Exporter Tests & Backward-Compatibility Constraints

### A. `tests/exporters.test.js` (136 lines, 8 tests across 3 suites)

1. **Suite: `exporters.js — KiCad S-Expression parser`** (`L7-35`)
   - `L8-30`: `E.parseKiCadPcb(sampleKiCad)` -> asserts `res.W === 100`, `res.D === 80`, `res.components.length === 2`, `res.components[0].ref === "U1"`, `res.components[1].ref === "R1"`.
   - `L32-34`: `throws(() => E.parseKiCadPcb("(invalid_root)"))`.

2. **Suite: `exporters.js — Watertight STL & iOS Quick Look USDZ`** (`L37-57`)
   - `L38-45`: `E.exportSTL(d, res)` on `P.FAMOUS_BOARDS[0]` (Raspberry Pi 5):
     - `ok(stl.isWatertight)`
     - `eq(stl.badEdges, 0)`
     - `ok(stl.buffer.byteLength > 84)`
   - `L47-56`: `E.generateUSDZ(d, res)` on `P.FAMOUS_BOARDS[0]`:
     - `eq(usdz.scale, 0.001)`
     - `ok(usdz.usda.includes("metersPerUnit = 1"))`
     - `ok(usdz.zip.byteLength > 0)` (internally calls `storeZip(files)` with 1 arg — **must keep 64-byte alignment default `align64 = true`**)
     - `ok(usdz.anchorHtml.includes('<a rel="ar"'))`
     - `ok(usdz.anchorHtml.includes('<img'))`

3. **Suite: `exporters.js — CTM-JSON & PDF Report & SolidSayMCP`** (`L59-135`)
   - `L60-69`: `E.exportCTM(d, res)` on `P.FAMOUS_BOARDS[0]`:
     - `eq(ctm.schema, "SolidSay-CTM-v1")`
     - `ok(ctm.nodes.length >= 4)`
     - `ok(ctm.resistors.length >= 3)`
     - `ok(ctm.electrical && ctm.electrical.hasPowerDelivery === true)`
     - `ok(ctm.electrical.worstIrDropMv > 0 && ctm.electrical.worstCurrentDensityAmm2 > 0)`
   - `L71-76`: `E.generatePDFReport(d, res)` (2-arg call):
     - `ok(pdf.pdfBlob || pdf.pdfArrayBuffer)`
   - `L78-95`: `E.createSolidSayMCP()`:
     - `eq(mcp.get_enterprise_project().version, "2.0.0")`
     - `mcp.update_enterprise_project({ maxTjLimitC: 110.0 })` -> `eq(updated.maxTjLimitC, 110.0)`
     - `mcp.run_thermal_gate(coolDesign)` (Pi 5 with `air: "forced"`):
       - `ok(gateRes.checks.peakTj.pass)`
       - `ok(gateRes.checks.localResidual.pass)`
       - `ok(gateRes.result.peakTjDisplay)`
       - `ok(gateRes.result.electrical && gateRes.result.electrical.hasPowerDelivery === true)`
       - `ok(gateRes.result.electrical.disclaimer && gateRes.result.electrical.copper && gateRes.result.electrical.railV > 0)`
   - `L97-134`: Active (`P.FAMOUS_BOARDS[0]`) + Passive (`"Cold Plate"`, `copper: null`):
     - `E.exportGistSnapshot(dActive, rActive)`:
       - `eq(gistActive.app, "SolidSay v3 Power-Integrity")`
       - `ok(gistActive.result.peakTjDisplay)`
       - `eq(elA.hasPowerDelivery, true)`, `ok(elA.railV > 0)`, `ok(elA.copper && elA.copper.thicknessUm > 0 && elA.copper.crossSectionMm2 > 0)`, `ok(typeof elA.worstIrDropPctDisplay === "string")`, `ok(elA.disclaimer && /DC resistive screener/i.test(elA.disclaimer))`
     - `E.exportCTM(dNull, rNull)` & `E.exportGistSnapshot(dNull, rNull)`:
       - `hasPowerDelivery === false`, `copper === null`, `railV === null`, `status === "no power delivery in this part"`, `message === "no power delivery in this part"`, `disclaimer` truthy (and matches `/DC resistive screener/i` for CTM).
     - `E.generatePDFReport(dNull, rNull)`:
       - `ok(pdfNull.pdfBlob || pdfNull.pdfArrayBuffer)`.

### B. `tests/electrical.test.js` (`L188-218`) — Additional Exporter Assertions!
- Tests extreme GPU Die case (`railV: 0.8`, `copper: { traceWidthMm: 0.2, copperOz: 0.5, layers: 2, vias: 16 }`, Tj > 200 °C, IR drop > 100% of rail):
  - `E.exportCTM(dExtreme, trEx, erEx)`: `worstIrDropPct <= 100`, `/>100% of rail/.test(ctm.electrical.worstIrDropPctDisplay)`.
  - `E.exportGistSnapshot(dExtreme, trEx, erEx)`: `/>200 °C/.test(gist.result.peakTjDisplay)`, `/>100% of rail/.test(gist.result.electrical.worstIrDropPctDisplay)`.
  - `E.generatePDFReport(dExtreme, trEx, null, erEx)` (4-arg call with `baselineResult = null`): `ok(pdf.pdfArrayBuffer)`.
  - **Constraint**: `generatePDFReport` must NEVER leak raw `>100%` IR-drop percentages or raw `>200 °C` Tj values (always use `T.formatPeakTj(...)` and the `el.worstIrDropMv > el.railV * 1000` model-limit guard).

### C. `app.js` Existing Browser Callers (`app.js:548, 861-903`)
- `E.generatePDFReport(S, RESULT, BARE_RESULT, ELEC_RESULT)` -> checks `if (pdf && pdf.pdfBlob)` (`app.js:878-880`). Keep returning `doc`, `pdfBlob`, `pdfArrayBuffer` alongside new metadata fields (`filename`, `pageCount`, `hasAssumptions`, `hasVerifiedCert`, `hasComparison`).
- `E.generateUSDZ(S, RESULT)` -> uses `usdz.zip` (`app.js:548, 872-873`).
- `E.exportSTL(S, RESULT)` -> uses `stl.buffer`, `stl.triangleCount` (`app.js:862-864`).
- `E.exportCTM(S, RESULT, ELEC_RESULT)` & `E.exportGistSnapshot(S, RESULT, ELEC_RESULT)` (`app.js:886, 893`).
- `E.createSolidSayMCP({ design: S })` (`app.js:903`).

---

## 3. How `jsPDF` Works in Node (`vendor/jspdf.umd.min.js`)

- **Version**: `jsPDF 2.5.2` (verified via `node -e`).
- **Loading mechanism** (`exporters.js:657-666`):
  - Browser: `window.jspdf && window.jspdf.jsPDF`.
  - Node: `require("./vendor/jspdf.umd.min.js").jsPDF` (with fallbacks `../vendor/jspdf.umd.min.js` and `jspdf`). Note `tests/exporters.test.js` does not manually load jsPDF; `exporters.js` resolves it automatically relative to `__dirname` (`./vendor/jspdf.umd.min.js`).
- **Verified capabilities in Node (v22.23.5, zero DOM/Canvas)**:
  - `doc.addImage(dataUri, "PNG", x, y, w, h)` where `dataUri = "data:image/png;base64," + base64` -> **WORKS** in Node without DOM/Canvas!
  - `doc.addImage(pngUint8Array, "PNG", x, y, w, h)` directly passing `Uint8Array` from `encodeRawPNG(...)` -> **WORKS** in Node without DOM/Canvas AND avoids base64 conversion (`Buffer`/`btoa` not even needed!).
  - **Size optimization note**: `bakeThermalGrid512` produces a 512×512 uncompressed RGBA PNG = **~1.05 MB** in PDF (`1,052,243` bytes). Baking a **128×128** (or 96×96) heatmap PNG for PDF embedding via `encodeRawPNG` produces only **~65 KB** (`65,737` bytes PNG -> `69,199` bytes PDF) — 16× smaller and much faster in batch ZIP exports, while keeping `bakeThermalGrid512` untouched for USDZ!
  - `doc.addPage()`, `doc.getNumberOfPages()`, `doc.splitTextToSize(str, maxWidth)` -> all **WORK** in Node.
  - `doc.output("blob")` & `doc.output("arraybuffer")` -> both **WORK** in Node (global `Blob` exists in Node ≥ 18).
  - **PDF text & image inspection in tests**: jsPDF writes uncompressed content streams by default, so `Buffer.from(pdf.pdfArrayBuffer).toString("latin1")` starts with `%PDF-`, contains searchable ASCII text strings, and contains `/Subtype /Image` when `doc.addImage(...)` is called.
  - **Unicode rendering**: Passing all strings from `T.ASSUMPTIONS` and `EL.ASSUMPTIONS` (which contain `—`, `·`, `°`, `µ`, `ρ`, `η`, `√`, `−`, `×`, `²`, `≤`) to `doc.splitTextToSize` + `doc.text` does NOT throw in Node. However, jsPDF's built-in `helvetica` uses WinAnsiEncoding, so non-WinAnsi glyphs (`ρ`, `η`, `√`, `−`, `≤`, `→`, `✓`, `θ`, `Δ`) may render oddly in PDF viewers; sanitizing or keeping ASCII/WinAnsi-safe equivalents where appropriate is good practice, while never throwing on arbitrary Unicode input.

---

## 4. `PROJECT.md § Interface Contracts` & Optional-Field Nuances

### Required M2 Exports on `SolidSayExporters` (`PROJECT.md:129-137`)
1. `exportSTEP(design, result?) -> { text, bytes: Uint8Array, shellCount, faceCount, vertexCount, schema: "AP214", isWatertight }`
2. `storeZip(files, opts?) -> Uint8Array`
   - `opts.align64` **MUST default to `true`** (`const align64 = !(opts && opts.align64 === false);`) so `generateUSDZ` (which calls `storeZip(files)` with 1 arg) preserves 64-byte alignment.
   - Note: In current `storeZip` (`exporters.js:478`), alignment is applied only when `fi === 0`; for `align64: false` (general ZIPs like `exportBatchZip`), `extraLen = 0` for all files. Also accept `f.data` as `Uint8Array` (or `ArrayBuffer` / `string` defensively converted via `TextEncoder`).
3. `exportBatchZip(items, formats, opts?) -> { bytes: Uint8Array, files: string[], manifest: object, summaryCsv: string }`
   - `items`: `Array<{ name, design, result?, elecResult?, verifiedCert? }>`
   - `formats`: subset of `["stl", "step", "usdz", "ctm", "pdf", "gist"]`
   - Must call `storeZip(..., { align64: false })`, include `manifest.json` and `summary.csv` inside the ZIP, and gracefully auto-compute `result = item.result || T.solveThermal(item.design)` and `elecResult = item.elecResult || EL.solveElectrical(item.design, result)` when omitted.
4. `generatePDFReport(design, result, baselineResult?, elecResult?, options?) -> { doc, pdfBlob, pdfArrayBuffer, filename, pageCount, hasAssumptions, hasVerifiedCert, hasComparison }`
   - Preserve `doc`, `pdfBlob`, `pdfArrayBuffer` for full backward compatibility with `tests/exporters.test.js`, `tests/electrical.test.js`, and `app.js:879`.
   - Default behavior when `options` is omitted (2–4 args): must still work cleanly and return all new metadata fields (`filename`, `pageCount`, `hasAssumptions`, `hasVerifiedCert`, `hasComparison`).

### Existing Data Shapes & Cross-Module Optional Shapes (`generatePDFReport` `options`)

`options`: `{ license?, assumptions?: boolean, includeHeatmap?: boolean, comparison?, verifiedCert?, title? }`

1. **`T.ASSUMPTIONS` & `EL.ASSUMPTIONS`** (verified directly from modules):
   - `T.ASSUMPTIONS`: `string[]` (8 entries — steady-state, thin 2D plate 32×32, constant h, fins/choking, radiation, Lee-Song-Au-Moran spreading, TIM, enclosure/bracket lumped).
   - `EL.ASSUMPTIONS`: `string[]` (4 entries — DC nodal only, copper ρ(T), copper weight table, 5%/20 A/mm² pass/flag thresholds).
   - `P.estimateBomUSD(d)`: `{ totalUSD: number, lines: Array<{ item: string, usd: number }> }`.
   - `P.heatsinkBodyMassG(d)`: `number` (grams).

2. **`options.license`** (from `license.js`, `PROJECT.md:117, 123-124`):
   - Callers might pass **either**:
     - The raw **license payload**: `{ v: 1, id, tier, org, email, seats, verified, packs, issued, expires, demo? }`
     - OR the **`VerificationResult`** from `verifyLicenseKey`: `{ valid, payload?, entitlements, reason?, warning? }`
   - **Recommendation**: Normalize defensively in `generatePDFReport`:
     `const licPayload = options.license && (options.license.payload || options.license);`
     Extract `tier` (`licPayload.tier || "free"`), `org` (`licPayload.org`), `id` (`licPayload.id`), `demo` (`!!licPayload.demo`) safely without throwing if any field is missing.

3. **`options.verifiedCert`** (from `verified.js`, `PROJECT.md:165-167`):
   - Expected shape:
     ```js
     {
       version: "1.0",
       verified: boolean,
       timestamp: string,
       designName: string,
       thermoBench: { pass?: boolean, allPass?: boolean, cases?: [...] },
       electroBench: { pass?: boolean, allPass?: boolean, cases?: [...] },
       gridRefinement: { tj32: number, tj64: number, deltaC: number, pctDiff: number, pass: boolean },
       calibration: { offsetC: number, deratingMarginC: number, adjustedTjC: number },
       digestSha256: string,
       summary: string
     }
     ```
   - **Recommendation**: Render the Verified Certificate block whenever `options.verifiedCert` is a truthy object, setting `hasVerifiedCert = true`. Guard every nested property (`gridRefinement`, `calibration`, `thermoBench`, `electroBench`, `digestSha256`, `summary`) with optional/null checks so partial mock certs in unit tests render cleanly without throwing.

4. **`options.comparison`** (from `projects.js`, `PROJECT.md:160`):
   - `projects.js` is M3 (not yet written), so callers or tests may pass a `ComparisonReport` with slightly varied field names. Expected conceptual shape:
     - Baseline + candidate rows (e.g., `entries` or `rows` or `items` array, each having `name` / `designName`, `peakTj` / `peakTjDisplay`, `thetaJA`, `massG` / `mass`, `bomUSD` / `bom`, `irDropMv` / `worstIrDropMv` / `electrical`, and `deltas` / `deltaTjC` / `deltaBomUSD` / `deltaMassG`), plus optional `baseline` / `summary`.
   - **Recommendation**: Render the Comparison Table whenever `options.comparison` is truthy and has entries/rows (set `hasComparison = true`). Support both `comparison.rows` and `comparison.entries` (or an array passed directly), format numbers safely when `typeof v === "number" && isFinite(v)`, and display `"N/A"` for `copper: null` electrical columns.

5. **Footer Update (`PROJECT.md:77`, `exporters.js:787`)**:
   - Current hardcoded footer (`exporters.js:787`): `"SolidSay v3 · Commercial Licensing: Free Maker ($0) · Indie ($49/mo) · Verified Report Pack ($99)"`.
   - Update to reflect the new licensing/tier metadata (e.g., showing active license tier/org if provided, or `"SolidSay v3 · 100% On-Device Engineering Report · Free / Pro / Verified / Team / Enterprise"`), and render footer + page numbers (`Page X of Y`) on every page.
