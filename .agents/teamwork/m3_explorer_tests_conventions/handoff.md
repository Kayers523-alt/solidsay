# Explorer 3 Handoff — Tests & Conventions (`m3_explorer_tests_conventions`)

## 1. Test Discovery Rules (`tests/run-tests.js`) & Harness API (`tests/harness.js`)

### Discovery Rules (`tests/run-tests.js:1-12`)
- Command: `node tests/run-tests.js`
- Discovery:
  ```js
  fs.readdirSync(__dirname)
    .filter(function (f) { return /\.test\.js$/.test(f); })
    .sort()
    .forEach(function (f) { require(path.join(__dirname, f)); });
  ```
- Only direct child files of `tests/` matching `/\.test\.js$/` are executed, in lexicographical (`Array.prototype.sort()`) order. Subdirectories such as `tests/e2e/` are **not** traversed.
- Adding `tests/packs-projects-verified.test.js` will automatically be discovered and executed by `node tests/run-tests.js`.
- Exit code: exits with `process.exit(1)` if `h.results.fail > 0` (`tests/run-tests.js:11`).

### Full API of `tests/harness.js` (`tests/harness.js:1-15`)
Exports: `{ test, suite, ok, near, rel, eq, throws, results }`
- `suite(name, fn)` (`L8`): logs `"\n" + name` and calls `fn()` **synchronously**.
- `test(name, fn)` (`L4-7`): executes `fn()` inside `try { fn(); results.pass++; ... } catch (e) { results.fail++; ... }`.
  - **CRITICAL — NO ASYNC / PROMISE SUPPORT**: `test()` does **not** `await` or inspect returned Promises. Passing an `async` function directly to `test(...)` will immediately record a pass before the Promise resolves, and any rejection will be unhandled after `run-tests.js` has already printed totals.
- `ok(cond, msg)` (`L9`): throws `Error(msg || "assertion failed")` if `!cond`.
- `near(a, b, tol, msg)` (`L10`): asserts `Math.abs(a - b) <= tol`.
- `rel(a, b, tol, msg)` (`L11`): asserts `Math.abs(a - b) / Math.max(1e-12, Math.abs(b)) <= tol`.
- `eq(a, b, msg)` (`L12`): strict equality `a === b`.
- `throws(fn, msg)` (`L13`): asserts synchronous `fn()` throws.
- `results` (`L3`): `{ pass: 0, fail: 0, failures: [] }`.

---

## 2. How Existing Tests Assert Core Invariants & Contracts

### 2.1 `P.PRESETS.length === 50`
- `tests/presets.test.js:6-9`:
  - `eq(P.PRESETS.length, 50);`
  - `eq(P.PRESETS.filter(p => p.cat === 6).length, 4);`
- `tests/presets.test.js:153-166`:
  - Every preset in `P.PRESETS` must have an explicit `copper` own property (`object` or `null`); active presets have `traceWidthMm > 0`, valid `COPPER_OZ_TABLE[copperOz]`, `layers >= 1`, `vias >= 1`, `typeof railV === "number" && railV > 0`; passive presets have `railV === null`.
- `tests/electrical.test.js:165-186`:
  - Iterates all `P.PRESETS` and asserts `eq(activeCount, 25)` and `eq(nullCount, 25)`.
- **Implication for M3**: `preset-packs.js`, `marketplace.js`, and `enterprise.js` MUST NEVER mutate `P.PRESETS`.

### 2.2 Mesh Watertightness (`P.buildDesignMesh` + `P.checkMesh` / `P.checkShell`)
- `tests/presets.test.js:69-76`:
  ```js
  const m = P.buildDesignMesh(P.designFromPreset(p));
  const c = P.checkMesh(m);
  ok(c.watertight && c.consistent, p.name + " bad=" + c.badEdges + " flips=" + c.orientationErrors);
  c.perShell.forEach(function (s, i) {
    ok(!s.empty && s.volumeMm3 > 0, p.name + " shell " + i + " (" + m.shells[i].role + ") empty");
  });
  ```
- Single-shell check (`tests/presets.test.js:80-82`): `P.checkShell(sh)` asserts `c.watertight && c.orientationErrors === 0 && c.outward`.
- Note: Passing a preset spec through `P.designFromPreset(p)` (or `P.sanitizeDesign(p).design`) before `P.buildDesignMesh(...)` is the standard pattern so defaults/clamping are applied consistently.

### 2.3 Thermal Convergence (`T.solveThermal`)
- `tests/thermal-solver.test.js:33-42` & `tests/electrical.test.js:169-171`:
  ```js
  const res = T.solveThermal(d);
  ok(res.peak > d.amb);
  ok(res.thetaJA > 0);
  ok(res.converged);
  ok(res.localResidual < 0.03, "Local PDE residual must be < 3%");
  ```
- ThermoBench-5 (`tests/thermal-solver.test.js:90-98`):
  - `const tb = T.runThermoBench5();`
  - Asserts `tb.allPass`, `tb.cases.length === 5`, each case `c.pass` and `c.residualPct <= 3.0`.
- Peak Tj model-limit display (`tests/thermal-solver.test.js:131-154, 169-177`):
  - `T.TJ_MODEL_LIMIT_C === 200`.
  - `T.formatPeakTj(val)` / `T.formatPeakTjShort(val)` cap display at `>200 °C` without mutating numeric `res.peak`.

### 2.4 Electrical Solver (Active Copper vs Passive `copper: null`)
- Active copper (`tests/electrical.test.js:172-177`):
  ```js
  const er = EL.solveElectrical(d, tr);
  ok(er.hasPowerDelivery);
  ok(er.converged && er.localResidual < 0.03);
  ok(isFinite(er.worstIrDropMv) && er.worstIrDropMv > 0);
  ok(isFinite(er.worstCurrentDensityAmm2) && er.worstCurrentDensityAmm2 > 0);
  ```
- Passive `copper: null` (`tests/electrical.test.js:53-62, 178-182`):
  ```js
  eq(d.copper, null);
  const er = EL.solveElectrical(d, tr);
  eq(er.hasPowerDelivery, false);
  eq(er.message, "no power delivery in this part");
  eq(er.worstIrDropDisplay, "no power delivery in this part");
  ```
- ElectroBench-3 (`tests/electrical.test.js:83-95`):
  - `const eb = EL.runElectroBench3();`
  - Asserts `eb.allPass`, `eb.cases.length === 3`, each case `c.errPct < 0.5` and `c.residualPct < 3.0`.

### 2.5 `E.generatePDFReport` with `options.comparison` & `options.verifiedCert`
Exact fixture in `tests/step-batch-pdf.test.js:198-225` and exact consumer logic in `exporters.js:1399-1527`:

- **`options.comparison`** (`tests/step-batch-pdf.test.js:206-212`, `exporters.js:1401-1470`):
  - Accepted containers: an `Array` directly, OR an object with `.rows`, `.entries`, or `.items` (array).
  - Fields read per row by `exporters.js`:
    - Name: `row.name || row.designName`
    - Peak Tj: `row.peakTjDisplay` (preferred) or numeric `row.peakTj`
    - Delta Tj (for `idx > 0`; `idx === 0` renders `"Baseline"`): numeric `row.deltaTjC` or `row.deltas.peakTjC`
    - Mass: numeric `row.massG` or `row.mass`
    - BOM: numeric `row.bomUSD` or `row.bom`
    - Electrical / IR Drop:
      - Passive detection: `row.hasCopper === false || row.hasPowerDelivery === false || (row.electrical && row.electrical.hasPowerDelivery === false)` -> renders `"N/A"`
      - Active value: `row.irDropDisplay` -> `row.electrical.worstIrDropShort` -> `row.irDropMv` -> `row.worstIrDropMv`
  - Fixture from `tests/step-batch-pdf.test.js:206-212`:
    ```js
    comparison: {
      rows: [
        { name: "Baseline Pi 5", peakTj: 82.4, massG: 45.2, bomUSD: 6.50, irDropMv: 18.2, hasCopper: true },
        { name: "Copper Upgrade", peakTj: 68.1, deltaTjC: -14.3, massG: 72.0, bomUSD: 14.00, irDropMv: 9.1, hasCopper: true },
        { name: "Passive Enclosure", peakTj: 54.0, deltaTjC: -28.4, massG: 31.5, bomUSD: 0, hasCopper: false }
      ]
    }
    ```
  - **Contract alignment tip for `projects.js`**: Returning `rows` (or `entries`) with `{ name, peakTj, peakTjDisplay, deltaTjC, deltas: { peakTjC, ... }, massG, bomUSD, hasCopper, irDropMv, irDropDisplay }` guarantees 100% seamless pass-through from `compareProjects(entries)` directly into `E.generatePDFReport(d, res, null, elRes, { comparison: report })`.

- **`options.verifiedCert`** (`tests/step-batch-pdf.test.js:213-224`, `exporters.js:1474-1527`):
  - Exact shape consumed by `exporters.js`:
    ```js
    verifiedCert: {
      version: "1.0",
      verified: true,                       // boolean -> renders "[VERIFIED] SolidSay Verified Certificate PASS"
      timestamp: "2026-11-28T00:00:00Z",
      designName: "Raspberry Pi 5",
      thermoBench: { pass: true },          // reads .pass !== undefined ? .pass : .allPass
      electroBench: { pass: true },         // reads .pass !== undefined ? .pass : .allPass
      gridRefinement: { tj32, tj64, deltaC, pctDiff, pass },
      calibration: { offsetC, deratingMarginC, adjustedTjC },
      digestSha256: "<64-hex-chars>",       // rendered as "SHA-256 Digest: <digestSha256>"
      summary: "..."                        // rendered as "Summary: <summary>"
    }
    ```
  - Note: `exporters.js:1497-1498` accepts either `thermoBench.pass` or `thermoBench.allPass` (same for `electroBench`), so returning `{ pass: tb.allPass, allPass: tb.allPass, cases: tb.cases }` in `verified.js` satisfies both `exporters.js` and callers inspecting `allPass` or `pass`.
  - PDF output return shape: `{ doc, pdfArrayBuffer, filename, pageCount, hasAssumptions, hasComparison, hasVerifiedCert }` (plus `pdfBlob` in browser).

---

## 3. Current Test Suite Baseline & Patterns

### Baseline Run (`node tests/run-tests.js`)
- **Result**: **77 passed, 0 failed** (exit code `0`).
- Existing test files in `tests/`:
  1. `tests/electrical.test.js` (12 tests)
  2. `tests/exporters.test.js` (8 tests)
  3. `tests/license-config.test.js` (19 tests — M1)
  4. `tests/presets.test.js` (16 tests)
  5. `tests/step-batch-pdf.test.js` (7 tests — M2)
  6. `tests/thermal-solver.test.js` (15 tests)

### Mock `localStorage` Pattern (`tests/license-config.test.js:298-303, 415-420`)
Modules accept an optional `storage` argument (defaulting to `globalThis.localStorage` / `window.localStorage` if present) and tests pass a `Map`-backed mock:
```js
function createMockStorage() {
  const map = new Map();
  return {
    getItem: function (k) { return map.has(k) ? map.get(k) : null; },
    setItem: function (k, v) { map.set(k, String(v)); },
    removeItem: function (k) { map.delete(k); }
  };
}
```
Use this exact pattern in `projects.js` (`listProjects(storage?)`, `saveProject(input, { storage?, maxProjects? })`, `getProject(id, storage?)`, `deleteProject(id, storage?)`) and `enterprise.js` (`getPrivateLibrary(storage?)`, `addPrivatePreset(preset, { storage? })`, etc.).

### Async Testing Pattern (`tests/license-config.test.js:18-25, 315-451`)
Because `tests/harness.js` is strictly synchronous, `tests/license-config.test.js` tests async Promise-returning APIs by spawning Node synchronously via `execFileSync`:
```js
const { execFileSync } = require("node:child_process");
function runAsyncNodeScript(script, envExtra) {
  return execFileSync(process.execPath, ["-e", script], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: Object.assign({}, process.env, envExtra || {})
  });
}
```
Inside `script`, an `(async () => { ... })().catch((e) => { console.error(e); process.exit(1); });` runs `node:assert/strict` assertions. Any thrown assertion causes a non-zero exit code, which `execFileSync` rethrows into `harness.test(...)` as a real failure!
- **Use this pattern** in `tests/packs-projects-verified.test.js` to test `verified.js`'s async `runVerifiedSuite(...)` (including testing both native `crypto.subtle.digest` AND the pure-JS SHA-256 fallback by overriding `Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true, writable: true })`, mirroring `tests/license-config.test.js:389-408`).

---

## 4. Node Environment Details
- **Node version**: `v22.23.5`
- **`globalThis.crypto.subtle`**: `true` (native Web Crypto API available in Node).
- **`typeof window`**: `"undefined"` in Node.
- **UMD Pattern**: All studio modules expose via `if (typeof module !== "undefined" && module.exports) module.exports = api; if (typeof window !== "undefined") window.SolidSayX = api;` (and load sibling dependencies via `typeof window !== "undefined" && window.SolidSayPresets ? window.SolidSayPresets : (typeof require !== "undefined" ? require("./presets.js") : null)`).
- **Strict CSP / Zero-Cloud**: No network calls, no `eval`/`new Function`, pure static vanilla JS.
