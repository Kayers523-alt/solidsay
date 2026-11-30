# M2 Explorer 1 Handoff: `exporters.js` Deep Dive

**Target file inspected:** `/home/antigravity/Kayers523-alt/solidsay/exporters.js` (877 lines, 33,399 bytes)
**Also inspected for caller/test context:** `tests/exporters.test.js` (136 lines), `app.js` (lines 855–905), and live Node verification against `vendor/jspdf.umd.min.js`.

---

## 1. UMD Wrapper, Dependencies & Exported API

### UMD Wrapper (`exporters.js:10-18`)
```js
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory(
      require("./presets.js"),
      require("./thermal-solver.js"),
      require("./electrical-solver.js")
    );
  } else {
    root.SolidSayExporters = factory(
      root.SolidSayPresets,
      root.SolidSayThermal,
      root.SolidSayElectrical
    );
  }
})(typeof self !== "undefined" ? self : this, function (P, T, EL) {
  "use strict";
```

### Dependencies
- **`P`** (`presets.js` / `window.SolidSayPresets`): used for `P.buildDesignMesh(design)`, `P.checkMesh(mesh)`, `P.MATERIALS`, `P.heatsinkBodyMassG(d)`, `P.DESIGN_DEFAULTS`, `P.estimateBomUSD(d)`.
- **`T`** (`thermal-solver.js` / `window.SolidSayThermal`): used for `T.tempColor(val, lo, hi)`, `T.resistanceNetwork(d, result)`, `T.formatPeakTj(peak)`, `T.solveThermal(d)`, `T.TJ_MODEL_LIMIT_C`. (For M2 PDF enhancements: `T.ASSUMPTIONS` is also available on `T`.)
- **`EL`** (`electrical-solver.js` / `window.SolidSayElectrical`): guarded with `EL && EL.solveElectrical` in `buildElectricalSummary`, `generatePDFReport`, and `createSolidSayMCP`; also uses `EL.DISCLAIMER`, `EL.formatResidualPct(val)`. (For M2 PDF enhancements: `EL.ASSUMPTIONS` is also available on `EL`.)
- **`jsPDF`**: **NOT** passed into the UMD factory; resolved lazily inside `generatePDFReport` (`exporters.js:657-666`, details in Section 4).

### Exact Exported API (`exporters.js:861-875`)
```js
return {
  VERSION: "2.0.0",
  tokenizeSExpr: tokenizeSExpr,
  parseSExprTokens: parseSExprTokens,
  parseKiCadPcb: parseKiCadPcb,
  exportSTL: exportSTL,
  generateUSDZ: generateUSDZ,
  bakeThermalGrid512: bakeThermalGrid512,
  encodeRawPNG: encodeRawPNG,
  storeZip: storeZip,
  exportCTM: exportCTM,
  exportGistSnapshot: exportGistSnapshot,
  generatePDFReport: generatePDFReport,
  createSolidSayMCP: createSolidSayMCP
};
```
**Note:** `buildElectricalSummary` (`exporters.js:525-568`) is currently an internal (unexported) helper. M2 must preserve every existing export (including `VERSION: "2.0.0"` and `createSolidSayMCP`) and add `exportSTEP` and `exportBatchZip` to the returned object.

---

## 2. `storeZip` and `generateUSDZ` Implementation Details

### `generateUSDZ(design, result)` (`exporters.js:369-452`)
- Calls `P.buildDesignMesh(design)`.
- Scales all vertices by `S3 = 0.001` (mm → meters) for iOS AR Quick Look (`metersPerUnit = 1`, `upAxis = "Y"`).
- Builds flat per-triangle `pts`, `nors`, `uvs` (planar UV across `design.W` and `design.D`), `counts` (all `3`), `inds`.
- Generates ASCII `#usda 1.0` string (`exporters.js:410-433`) referencing `@thermal.png@`.
- Bakes thermal heatmap via `bakeThermalGrid512(result, design)` → `encodeRawPNG(baked.data, baked.width, baked.height)`.
- Calls `storeZip(files)` with 2 entries:
  1. `{ name: "design.usda", data: new TextEncoder().encode(usda) }`
  2. `{ name: "thermal.png", data: pngBytes }`
- Returns (`exporters.js:445-451`):
  ```js
  {
    usda: string,
    png: Uint8Array,
    zip: Uint8Array,
    scale: 0.001,
    anchorHtml: '<a rel="ar" href="solidsay-design.usdz"><img src="solidsay-preview.png" alt="View in AR"></a>'
  }
  ```

### `storeZip(files)` (`exporters.js:454-523`)
- **Current signature:** `storeZip(files)` where `files` is `Array<{ name: string, data: Uint8Array }>`.
- **Encoding:** Uses `new TextEncoder()` to encode `f.name` to UTF-8 bytes (`nameB`).
- **CRC32 (`exporters.js:458-471`):** Standard IEEE 802.3 CRC-32 (`0xEDB88320` reflected polynomial, `0xFFFFFFFF` init & final XOR). Note: a duplicate `CRC_TABLE`/`crc32` also exists inside `encodeRawPNG` (`exporters.js:277-290`).
- **64-byte alignment extra field (`exporters.js:476-481`):**
  ```js
  let extraLen = 0;
  // 64-byte alignment for USDZ file contents
  if (fi === 0) {
    const rem = (30 + nameB.length) % 64;
    extraLen = rem === 0 ? 0 : 64 - rem;
  }
  ```
  Note that currently it ONLY pads `fi === 0` (the first entry) with `new Uint8Array(extraLen)` (all zeroes).
- **Local File Header (30 bytes, `exporters.js:482-491`):**
  - `0..3`: `0x04034b50` (LE) — LFH signature
  - `4..5`: `20` (version needed = 2.0)
  - `6..7`: `0` (general purpose bit flag)
  - `8..9`: `0` (compression method = STORE / uncompressed)
  - `10..13`: `0` (mod time / date)
  - `14..17`: `crc` (LE uint32)
  - `18..21`: `f.data.length` (compressed size)
  - `22..25`: `f.data.length` (uncompressed size)
  - `26..27`: `nameB.length` (file name length)
  - `28..29`: `extraLen` (extra field length)
  - Followed by `nameB`, `new Uint8Array(extraLen)`, `f.data`.
- **Central Directory File Header (46 bytes, `exporters.js:493-504`):**
  - `0..3`: `0x02014b50` (LE) — CDH signature
  - `4..5`: `20` (version made by)
  - `6..7`: `20` (version needed)
  - `16..19`: `crc`
  - `20..23`: `f.data.length` (compressed size)
  - `24..27`: `f.data.length` (uncompressed size)
  - `28..29`: `nameB.length`
  - `42..45`: `offset` (relative offset of local header)
  - Followed by `nameB`.
  - Advances `offset += 30 + nameB.length + extraLen + f.data.length`.
- **End of Central Directory (EOCD, 22 bytes, `exporters.js:507-515`):**
  - `0..3`: `0x06054b50` (LE) — EOCD signature
  - `8..9`: `files.length` (disk entries)
  - `10..11`: `files.length` (total entries)
  - `12..15`: `cenSize` (size of central directory)
  - `16..19`: `offset` (offset of start of central directory)
- **Concatenation (`exporters.js:516-522`):** Returns a single `Uint8Array`.

### Adding `opts.align64` (default `true`) with Zero Byte Change for USDZ
Change signature to `function storeZip(files, opts)` and compute:
```js
const align64 = !(opts && opts.align64 === false);
```
Then replace `if (fi === 0)` at line 478 with:
```js
if (align64 && fi === 0) {
  const rem = (30 + nameB.length) % 64;
  extraLen = rem === 0 ? 0 : 64 - rem;
}
```
- When `opts` is omitted (as in `generateUSDZ` at line 444) or `opts.align64` is `true`, `align64` is `true` → **byte-for-byte identical** to current USDZ output.
- When `exportBatchZip` calls `storeZip(entries, { align64: false })`, `extraLen` is `0` for all entries, producing a clean standard STORE ZIP with no zero-filled extra fields (which strict ZIP tools can warn on if they expect structured extra-field headers).
- **Important detail for `storeZip` callers:** `f.data` MUST be a `Uint8Array` (it reads `f.data.length` and `f.data[i]`, and calls `out.set(a, p)`). If a caller passes a `string` or `ArrayBuffer`, `storeZip` should either normalize it (`typeof f.data === "string" ? enc.encode(f.data) : (f.data instanceof ArrayBuffer ? new Uint8Array(f.data) : f.data)`) or `exportBatchZip` must always pass `Uint8Array`. Normalizing inside `storeZip` is safe and does not affect `Uint8Array` callers.

---

## 3. `encodeRawPNG`, Thermal Heatmap Helpers & Portable Base64

### `bakeThermalGrid512(result, design)` (`exporters.js:252-273`)
- Hardcoded `width = 512, height = 512`, allocates `Uint8Array(512 * 512 * 4)`.
- Computes `lo = design.amb`, `hi = Math.max(result.peak, design.amb + 5)`, `gridN = result.nx || 32`.
- Nearest-neighbor samples `result.grid[gz * gridN + gx]` (falls back to `lo` if `!result.grid`), maps via `T.tempColor(val, lo, hi)` which returns `[r, g, b]` in `[0, 1]`, writes RGBA bytes (`alpha = 255`).
- Returns `{ width: 512, height: 512, data: Uint8Array }`.

### `encodeRawPNG(rgbaData, width, height)` (`exporters.js:276-367`)
- Pure JS, zero-dependency, **uncompressed** (stored deflate blocks, max 65,535 bytes per block) 8-bit RGBA PNG encoder.
- **Accepts arbitrary `width` and `height`** (not hardcoded to 512 despite the comment on line 275!).
- Writes PNG signature (`[137, 80, 78, 71, 13, 10, 26, 10]`), `IHDR` (bit depth 8, color type 6 = RGBA), `IDAT` (zlib header `0x78 0x01` + stored blocks + Adler-32), `IEND`.
- Returns `Uint8Array`.

### Size & Performance Note for PDF Heatmap Embedding
- Live test with `vendor/jspdf.umd.min.js` in Node showed:
  - `512×512` uncompressed PNG = **~1,049 KB** (`addImage` produced a **1,052,243-byte** PDF!).
  - Because `encodeRawPNG` is uncompressed, a `128×128` heatmap PNG is only **~65.8 KB**, and a `64×64` heatmap PNG (still 2× the 32×32 solver grid!) is only **~16.5 KB**.
- **Recommendation for M2:** Add a generalized internal helper `bakeThermalGrid(result, design, size)` (or optional `size` parameter) so `bakeThermalGrid512(result, design)` keeps returning 512×512 for USDZ, while `generatePDFReport` uses a `128×128` (or `96×96`) thermal heatmap PNG — keeping PDFs lightweight (~75 KB instead of >1 MB) and fast to generate in batch ZIPs!

### Portable PNG `Uint8Array` → Base64 Data URI (Node + Browser)
- Currently `exporters.js` has **no** base64 helper at all.
- **Live Node test finding:** `vendor/jspdf.umd.min.js` accepts **both** `doc.addImage(pngUint8Array, "PNG", x, y, w, h)` AND `doc.addImage("data:image/png;base64," + b64, "PNG", x, y, w, h)` in Node, producing identical byte counts (`1052243`).
- However, converting to a `data:image/png;base64,...` URI via a portable helper is safest across both Browser and Node builds of jsPDF:
  ```js
  function uint8ToBase64(u8) {
    if (typeof Buffer !== "undefined" && typeof Buffer.from === "function") {
      return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString("base64");
    }
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) {
      bin += String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + chunk, u8.length)));
    }
    return btoa(bin);
  }
  ```
  - Uses chunked `String.fromCharCode.apply` (32 KB chunks) so it never hits JS call-stack overflow on large `Uint8Array`s in browsers, and uses `Buffer.from` in Node where `btoa` may not exist on older Node versions (and `Buffer` is much faster).

---

## 4. `generatePDFReport` Current Implementation (`exporters.js:656-794`)

### Current Signature
```js
function generatePDFReport(design, result, baselineResult, elecResult)
```
(Called with 2 args in `tests/exporters.test.js:74,132` and with 4 args in `app.js:878`: `E.generatePDFReport(S, RESULT, BARE_RESULT, ELEC_RESULT)`.)

### jsPDF Resolution (`exporters.js:657-671`)
1. Browser: `typeof window !== "undefined" && window.jspdf && window.jspdf.jsPDF` → `window.jspdf.jsPDF`
2. Node: tries in order:
   - `require("./vendor/jspdf.umd.min.js").jsPDF`
   - `require("../vendor/jspdf.umd.min.js").jsPDF`
   - `require("jspdf").jsPDF`
3. Fallback if not found: returns `{ success: false, error: "jsPDF not loaded" }`.

### Available jsPDF Methods (Verified in Node on `vendor/jspdf.umd.min.js`)
- `doc.addImage`: `function` (works with both `Uint8Array` and `data:image/png;base64,...`)
- `doc.getNumberOfPages`: `function` (also `doc.internal.getNumberOfPages`)
- `doc.splitTextToSize`: `function` (essential for wrapping long assumption/disclaimer strings cleanly!)
- `doc.addPage()`: standard A4 portrait (`210 × 297 mm`), `doc.setPage(i)` for footers.
- `doc.output("blob")` works in Node 20+ (returns `Blob` object of `8164` bytes) and browser.
- `doc.output("arraybuffer")` returns `ArrayBuffer` (`8164` bytes).

### Line-by-Line Layout, Margins & Colors (`exporters.js:673-788`)
- **Page format:** A4 portrait (`unit: "mm"`, 210 × 297 mm). Left margin `x = 20`, content width `170 mm` (`20..190`), indented text `x = 25`.
- **Lines 679-686 (Title & Timestamp):**
  - `helvetica` bold 18pt: `"SolidSay Thermal & Power-Integrity Audit Card"` at `(20, 25)`
  - `helvetica` normal 10pt, gray `100`: `"Generated: " + ISO + " · 100% On-Device Compute"` at `(20, 32)`
- **Lines 689-709 (Thermal Verification Summary Box):**
  - Rect `(20, 38, 170, 35)`, stroke gray `200`, fill RGB `(248, 250, 252)`.
  - Text gray `20`: Title at `(25, 46)`, Design name/W×D/power at `(25, 54)`, Peak Tj (`T.formatPeakTj(result.peak)`) at `(25, 60)`, `θJA` at `(25, 66)`.
  - If `baselineResult`: bold `"Baseline ΔT: ±X.X °C vs. Previous"` (+ `" (model-limit values)"` if either peak `> T.TJ_MODEL_LIMIT_C`) at `(110, 60)`.
- **Lines 712-734 (1D Thermal Resistance Network Stackup):**
  - Header at `y = 85`, table headers at `y = 94` (`Stage` @ 25, `Resistance (°C/W)` @ 100, `ΔT (°C)` @ 140, `Fraction` @ 165), horizontal rule at `y = 96`, rows every `6 mm` starting `y = 102`.
- **Lines 737-759 (2D DC Power-Integrity Screener):**
  - Header at `y + 6`, details at `5 mm` spacing.
  - Handles `el && el.hasPowerDelivery` vs `copper: null` (`"Power delivery: no power delivery in this part (copper: null)."`).
  - Note: line 754 prints `"Scope: " + el.disclaimer` on a single unwrapped line (can overflow the right margin — M2 should use `doc.splitTextToSize`).
- **Lines 762-782 (Per-Design Local-Residual Verification Box):**
  - Rect `(20, y, 170, 28)`, stroke RGB `(52, 211, 153)`, fill RGB `(236, 253, 245)`, text RGB `(6, 95, 70)`.
  - Displays `result.localResidual * 100` (4 decimals) and `EL.formatResidualPct(el.localResidual)` if active, plus solve time `result.ms`.
- **Lines 785-787 (Exact Current Footer Text):**
  ```js
  doc.setTextColor(150);
  doc.setFontSize(8);
  doc.text("SolidSay v3 · Commercial Licensing: Free Maker ($0) · Indie ($49/mo) · Verified Report Pack ($99)", 20, 280);
  ```
  - **Note for M2:** This old footer references outdated pricing (`Indie ($49/mo)`). Per `PROJECT.md`, M2 should update the footer to reflect the new monetization tiers/license status (e.g., licensed tier/org if `options.license` is provided, or Free/Pro/Verified/Team/Enterprise) and add page numbers (`Page X of Y`) across all pages when multi-page.
- **No pagination currently exists** — everything is placed sequentially on page 1, so adding geometry/mass/BOM, thermal heatmap PNG, `T.ASSUMPTIONS` + `EL.ASSUMPTIONS`, comparison deltas, and Verified cert block will require a clean `ensureSpace(neededMm)` helper that calls `doc.addPage()` when `y + neededMm > 272`.

### Exact Current Return Object (`exporters.js:789-793`)
```js
return {
  doc: doc,
  pdfBlob: doc.output("blob"),
  pdfArrayBuffer: doc.output("arraybuffer")
};
```
- **Contract check (`PROJECT.md:135` + `app.js:879` + `tests/exporters.test.js:75,133`):**
  - MUST keep `doc`, `pdfBlob`, and `pdfArrayBuffer` for 100% backward compatibility.
  - Add `filename`, `pageCount`, `hasAssumptions`, `hasVerifiedCert`, `hasComparison` per `PROJECT.md:135`.

---

## 5. Existing Exporters & Return Shapes (for `exportBatchZip`)

| Function | Line | Signature | Return Shape | How `exportBatchZip` Converts to `Uint8Array` |
|---|---|---|---|---|
| `exportSTL` | `185-247` | `exportSTL(design, result)` | `{ buffer: ArrayBuffer, triangleCount: number, isWatertight: boolean, badEdges: number, orientationErrors: number, check: object }` | `new Uint8Array(stl.buffer)` |
| `generateUSDZ` | `369-452` | `generateUSDZ(design, result)` | `{ usda: string, png: Uint8Array, zip: Uint8Array, scale: 0.001, anchorHtml: string }` | `usdz.zip` (already `Uint8Array`) |
| `exportCTM` | `573-630` | `exportCTM(design, result, elecResult)` | Plain JS object (`schema: "SolidSay-CTM-v1"`, `metadata`, `electrical`, `nodes`, `resistors`) | `enc.encode(JSON.stringify(ctm, null, 2))` |
| `exportGistSnapshot` | `635-651` | `exportGistSnapshot(design, result, elecResult)` | Plain JS object (`app: "SolidSay v3 Power-Integrity"`, `timestamp`, `design`, `result`) | `enc.encode(JSON.stringify(gist, null, 2))` |
| `generatePDFReport` | `656-794` | `generatePDFReport(design, result, baselineResult, elecResult, options)` | `{ doc, pdfBlob, pdfArrayBuffer, filename, pageCount, hasAssumptions, hasVerifiedCert, hasComparison }` | `new Uint8Array(pdf.pdfArrayBuffer)` |
| `exportSTEP` *(new in M2)* | — | `exportSTEP(design, result?)` | `{ text: string, bytes: Uint8Array, shellCount, faceCount, vertexCount, schema: "AP214", isWatertight }` | `step.bytes` (already `Uint8Array`) |

**Exact name gotcha:** The gist exporter is named **`exportGistSnapshot`** (NOT `exportGist`).

---

## 6. Edge Cases & Gotchas in `exporters.js`

1. **`result` may be omitted or `null` in `exportBatchZip` / `generatePDFReport` / `exportCTM`:**
   - `exportGistSnapshot` (line 637) safely falls back: `const res = result || T.solveThermal(d);`.
   - `exportCTM` (line 574), `generateUSDZ` (line 435 → `result.peak`), and `generatePDFReport` (line 674 → `result.design`) assume `result` is non-null! If `exportBatchZip` receives items with `{ name, design }` where `result` is omitted (per `PROJECT.md:133`: `{ name, design, result?, elecResult?, verifiedCert? }`), `exportBatchZip` MUST run `const res = item.result || T.solveThermal(item.design)` and `const elRes = item.elecResult || (EL && EL.solveElectrical ? EL.solveElectrical(item.design, res) : null)` before invoking sub-exporters.
2. **Unicode characters in jsPDF built-in Helvetica font:**
   - jsPDF's standard `helvetica` font uses WinAnsi encoding. Notice lines 702 (`θJA`, `→`), 708 (`ΔT`), 770 (`✓`), 745 (`µm`), 752 (`mm²`). Some glyphs like `θ`, `→`, `Δ`, `✓` are outside WinAnsi and render as garbled glyphs or dropped chars in raw PDF viewers (whereas `°`, `×`, `·`, `µ`, `²`, `±` are in Latin-1/WinAnsi). For new M2 PDF sections, prefer ASCII-safe equivalents (`degC`, `->`, `dT`, `[PASS]`/`[OK]`, `thetaJA`) or keep Latin-1 characters (`°`, `×`, `·`, `±`).
3. **Passive presets (`copper: null`):**
   - `EL.solveElectrical(d, res)` returns `{ hasPowerDelivery: false, copper: null, railV: null, status: "no power delivery in this part", ... }`.
   - `exportBatchZip` `summary.csv` and `manifest.json` MUST handle `el.hasPowerDelivery === false` without throwing on `el.worstIrDropMv` or `el.copper.copperOz`.
   - `exportCTM` line 576 maps `d.mat === "fr4"` → `P.MATERIALS["aluminum"]` (because `P.MATERIALS` may lack `cp` or entry for `"fr4"`). Good to keep in mind if reading `P.MATERIALS[d.mat]` in PDF BOM/material summary.
4. **Long lines in PDF (`el.disclaimer`, `T.ASSUMPTIONS`, `EL.ASSUMPTIONS`):**
   - Always wrap long strings with `doc.splitTextToSize(text, 165)` and advance `y` by `lines.length * lineHeight` with `ensureSpace(...)` page-break checks so text never clips off-page or collides with the footer at `y = 285`.
5. **Duplicate `name` or unsafe filename characters in `exportBatchZip`:**
   - Sanitize `item.name` (e.g., lowercase/alphanumeric/dash slug) and deduplicate folder/file prefixes if two items share a name so ZIP entries never collide.
6. **Non-`Uint8Array` data in `storeZip`:**
   - Currently `storeZip` assumes every `f.data` is a `Uint8Array`. Coercing `string` / `ArrayBuffer` inside `storeZip` prevents subtle bugs while preserving identical bytes for `Uint8Array`.
7. **`doc.output("blob")` in environments without global `Blob`:**
   - Node 18+ and browsers have global `Blob`, so `doc.output("blob")` works in current Node, but wrapping `let pdfBlob = null; try { pdfBlob = doc.output("blob"); } catch (_) {}` is safer if ever run in a minimal JS runtime.
