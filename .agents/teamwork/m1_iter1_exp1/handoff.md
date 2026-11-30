# Explorer 1 Handoff — Milestone M1 (Config & Offline Licensing)

## 1. UMD Module Pattern Across Existing Modules

All four existing modules (`presets.js`, `thermal-solver.js`, `electrical-solver.js`, `exporters.js`) use the exact same strict-mode UMD IIFE boilerplate:

### Zero-Dependency Module (`presets.js:15-20`)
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

### Module with Dependencies (`thermal-solver.js:14-19`, `electrical-solver.js:19-27`, `exporters.js:10-18`)
```js
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./presets.js"));
  } else {
    root.SolidSayThermal = factory(root.SolidSayPresets);
  }
})(typeof self !== "undefined" ? self : this, function (P) {
  "use strict";
  // ...
  return { /* exports */ };
});
```

### Exact Globals for M1 Modules (per `PROJECT.md`)
- `monetization-config.js`: `root.SolidSayMonetizationConfig = factory();` (zero-dependency; accepts part/design objects as parameters to `buildPartAffiliateUrl(part)` and `buildPrintServiceUrl(service, design)` so it does not even require `presets.js` at load time, though it loads after `exporters.js` in `index.html` and standalone in `monetization.html`).
- `license.js`: `root.SolidSayLicense = factory();` (zero-dependency; uses `globalThis.crypto && globalThis.crypto.subtle` in browser & Node 22+, with fallback to `require("crypto").webcrypto.subtle` if needed in older Node).

---

## 2. Test Runner (`tests/run-tests.js`) & Harness (`tests/harness.js`)

### CRITICAL FINDING: 100% Synchronous Runner — NO Async / Promise Support!

- **Runtime**: Node `v22.23.5` (current baseline: `51 passed, 0 failed`).
- **`tests/run-tests.js`** (lines 7–11):
  ```js
  fs.readdirSync(__dirname).filter(function (f) { return /\.test\.js$/.test(f); }).sort().forEach(function (f) {
    require(path.join(__dirname, f));
  });
  console.log("\n" + h.results.pass + " passed, " + h.results.fail + " failed");
  if (h.results.fail) { console.log(h.results.failures.map(function (f) { return " - " + f; }).join("\n")); process.exit(1); }
  ```
- **`tests/harness.js`** (lines 4–14):
  ```js
  function test(name, fn) {
    try { fn(); results.pass++; console.log("  ✓ " + name); }
    catch (e) { results.fail++; results.failures.push(name + ": " + (e && e.message)); console.log("  ✗ " + name + "\n      " + ...); }
  }
  // Exports: { test, suite, ok, near, rel, eq, throws, results }
  ```

### Consequences for `tests/license-config.test.js`
1. **NEVER pass an `async function` directly to `test(name, async () => ...)`**: `fn()` returns a `Promise` synchronously without throwing, so `results.pass++` increments immediately before any `await` runs, and `run-tests.js` prints the final pass/fail summary and exits BEFORE the promise settles!
2. **Do NOT modify `tests/run-tests.js` or `tests/harness.js`** (outside M1 file ownership).
3. **Recommended Pattern for Testing Async `license.js` Functions (`verifyLicenseKey`, `loadStoredLicense`, `saveLicenseKey`)**:
   - Test all synchronous APIs directly inside `test(...)`:
     - All `monetization-config.js` exports and helpers (`STRIPE_LINKS`, `PARTNER_LINKS`, `EXTERNAL_LINKS`, `TUTORIALS`, `CREATOR_REVENUE_SPLIT`, `isPlaceholderUrl`, `getStripeLink`, `buildPrintServiceUrl`, `buildPartAffiliateUrl`, `buildMailtoUrl`).
     - Synchronous `license.js` exports (`PUBLIC_KEY_JWK`, `DEMO_KEYS`, `STORAGE_KEY`, `parseLicenseKey`, `getEntitlements`, `clearStoredLicense`).
     - `tools/keygen.js` CLI (`init`, `sign`, `verify`) via `child_process.execFileSync(process.execPath, [keygenPath, ...])`.
   - For the async `Promise`-returning functions (`verifyLicenseKey`, `loadStoredLicense`, `saveLicenseKey`), run a small synchronous helper inside `test(...)` using `child_process.execFileSync(process.execPath, ["-e", script], { encoding: "utf8" })` that `require()`s `license.js`, `await`s the real `Promise` methods (testing valid demo keys, tampered payload/sig, expired key, malformed key, storage persistence roundtrip, custom keygen-signed key), and throws / exits non-zero on any assertion failure.
   - Because `execFileSync` blocks synchronously, `h.results.pass` / `h.results.fail`, failure stack reporting, and `process.exit(1)` in `tests/run-tests.js` all work with 100% accuracy and zero race conditions.

---

## 3. `presets.js` Schemas & Real Preset Keys

### 3.1 How Presets Are Indexed & Looked Up
`presets.js` exports two preset arrays:
1. **`FAMOUS_BOARDS`** (9 entries) — every entry has a stable string `id` and `name`:
   - `"pi5"` (`Raspberry Pi 5`, `gen: "heatsink"`)
   - `"esp32"` (`ESP32-S3 DevKit`, `gen: "enclosure"`)
   - `"orin"` (`NVIDIA Orin Nano`, `gen: "heatsink"`)
   - `"mi300x"` (`AMD MI300X`, `gen: "chiplet"`)
   - `"nema17"` (`NEMA-17 Bracket`, `gen: "bracket"`)
   - `"preset_eth_gateway"` (`Industrial Ethernet + CAN-FD Gateway`, `gen: "pcb"`)
   - `"preset_robot_io_24v"` (`Industrial 24 V Robot Peripheral I/O Controller`, `gen: "pcb"`)
   - `"preset_robot_joint_foc"` (`Hollow-Shaft Robot Joint FOC Controller`, `gen: "pcb"`)
   - `"preset_drone_fc_305"` (`30.5 mm Drone Flight Controller + 4-in-1 ESC`, `gen: "pcb"`)

2. **`PRESETS`** (50 entries — MUST remain exact length 50):
   - Indices `0..45` (46 legacy presets): have **`name`**, **`cat`** (`0..5`), and **`n`** (`1..46`), and **NO `id` field**.
   - Indices `46..49` (4 ProtoFlow boards, `cat: 6`): cloned from `PROTOFLOW_BOARDS`, so they have **`id`**, **`boardId`**, **`name`**, **`short`**, **`cat: 6`**, and **`n`** (`47..50`).
   - In `app.js`, `FAMOUS_BOARDS` is rendered as quick-tap pills (`b.id`), and `PRESETS` is rendered in `#presetSelect` by array index `i`.
   - `designFromPreset(p, base)` sets `d.presetName = p.name || null` and `d.board = p.boardId || p.id || null`.

### 3.2 Diverse Real Preset Keys for `TUTORIALS[].presetKey`
To make `index.html?preset=<presetKey>` deep-linking trivial and unambiguous in M4, use `FAMOUS_BOARDS` `id`s (which also match `PRESETS` 46..49) or exact `PRESETS[].name` strings. Representative real entries across all categories:

| `presetKey` (Board `id` or exact `PRESETS[].name`) | Category (`cat`) | Generator (`gen`) | Dimensions (`W×D` mm) | Power / Copper |
|---|---|---|---|---|
| `"pi5"` (or `"Raspberry Pi 5 Board"`) | Circuit boards & power (1) | `heatsink` | 85×56 | 12 W, active copper |
| `"esp32"` (or `"ESP32-S3 Board"`) | Circuit boards & power (1) | `enclosure` | 62×28 | 5 W, active copper |
| `"orin"` (or `"NVIDIA Orin Nano Module"`) | Circuit boards & power (1) | `heatsink` | 100×79 | 25 W, active copper |
| `"mi300x"` (or `"AMD MI300X Chiplet Mockup"`) | Circuit boards & power (1) | `chiplet` | 110×110 | 750 W, active copper |
| `"preset_eth_gateway"` | ProtoFlow high-heat boards (6) | `pcb` | 100×80 | 8.5 W, 6L 2oz |
| `"preset_robot_io_24v"` | ProtoFlow high-heat boards (6) | `pcb` | 100×80 | 14 W, 4L 1oz |
| `"preset_robot_joint_foc"` | ProtoFlow high-heat boards (6) | `pcb` | 55×55 (annulus) | 28 W / 65 W peak, 6L 2oz |
| `"preset_drone_fc_305"` | ProtoFlow high-heat boards (6) | `pcb` | 36×36 | 35 W / 110 W peak, 6L 2oz |
| `"Extruded Fin Heatsink"` | Cooling (2) | `heatsink` | 100×80 | 60 W, passive (`copper: null`) |
| `"Cold Plate"` | Cooling (2) | `heatsink` | 70×70 | 80 W, passive (`copper: null`) |
| `"Pin-Fin Heatsink"` | Cooling (2) | `heatsink` | 65×65 | 22 W, passive (`copper: null`) |
| `"Snap-Fit PCB Enclosure"` | Enclosures & 3D-print parts (3) | `enclosure` | 95×65 | 8 W, passive (`copper: null`) |
| `"Raspberry Pi Case"` | Enclosures & 3D-print parts (3) | `enclosure` | 92×62 | 12 W, passive (`copper: null`) |
| `"Power Stage / Buck Converter Board"` | Circuit boards & power (1) | `heatsink` | 85×60 | 20 W, 12 V 2oz |
| `"EV Charger Power Board"` | Circuit boards & power (1) | `heatsink` | 120×90 | 180 W, 48 V 2oz |
| `"Motor Driver Board"` | Circuit boards & power (1) | `heatsink` | 85×60 | 30 W, 24 V 2oz |
| `"GPU Die"` | Microchip & packaging (0) | `chiplet` | 70×60 | 250 W, 12 V 2oz |
| `"nema17"` (or `"L-Bracket / NEMA-17 Stepper Mount"`) | Enclosures / Bracket (3) | `bracket` | 56×56 | 8 W, passive (`copper: null`) |

**Recommendation for `TUTORIALS[].presetKey`**: Prefer the stable `FAMOUS_BOARDS` IDs (`"pi5"`, `"orin"`, `"mi300x"`, `"preset_eth_gateway"`, `"preset_robot_joint_foc"`, `"preset_drone_fc_305"`, `"esp32"`, `"nema17"`) or exact `PRESETS[].name` strings (like `"Extruded Fin Heatsink"`, `"Snap-Fit PCB Enclosure"`, `"EV Charger Power Board"`), because M4's `?preset=` loader can check `FAMOUS_BOARDS.find(b => b.id === key)` first and then `PRESETS.find(p => p.id === key || p.name === key)`.

### 3.3 `PARTS_CATALOG` Schema (24 entries in `presets.js:59-127`)
Every part object has:
- Common fields:
  - `id`: string (e.g. `"tim_3m_8810"`, `"hs_wakefield_637_20abpe"`, `"fan_noctua_nfa4x10_5v"`, `"pkg_lm2576hvsx"`, `"cu_weight_2oz"`)
  - `kind`: `"tim" | "heatsink" | "fan" | "package" | "copper"`
  - `mfr`: string (e.g. `"3M"`, `"Wakefield-Vette"`, `"Noctua"`, `"Texas Instruments"`, `"IPC-4562"`, or `"—"` for `tim_dry_contact`)
  - `mpn`: string (e.g. `"8810"`, `"637-20ABPE"`, `"NF-A4x10 5V"`, `"LM2576HVSX-5.0/NOPB"`, `"CU-FOIL-2.0OZ"`, or `"(none)"`)
  - `desc`: string (human-readable description — note: parts do NOT have a `name` field; display name is `part.mfr + " " + part.mpn` or `part.desc`)
  - `priceUSD`: number (`0` for `tim_dry_contact` and `cu_weight_05oz`)
  - `distributor`: **either `null`** (for `tim_dry_contact`, `hs_al6061_machined`, `hs_c110_skived`) **OR `{ name: string, query: string }`**.
    - Exact `distributor.name` values present in `PARTS_CATALOG`:
      - `"DigiKey"` (10 parts)
      - `"LCSC"` (3 parts: `tim_honeywell_ptm7950`, `pkg_lm2576hvsx`, `pkg_stm32h743`)
      - `"Retail"` (5 parts: `tim_arctic_mx4`, `tim_tg_kryonaut`, `hs_rpi_active_cooler`, `fan_noctua_nfa4x10_5v`, `fan_noctua_nfa4x20_5v`)
      - `"JLCPCB / PCBWay"` (3 parts: `cu_weight_05oz`, `cu_weight_1oz`, `cu_weight_2oz`)
      - `null` (3 parts: `tim_dry_contact`, `hs_al6061_machined`, `hs_c110_skived`)
- Kind-specific fields:
  - `tim`: `k` (W/m·K), `tMm` (mm)
  - `heatsink`: `thetaSA` (number | null), `geometryApprox` (boolean), `apply` (design overrides)
  - `fan`: `apply` (`{ air: "forced", hForced }`)
  - `package`: `thetaJC` (°C/W), `apply` (`{ rjc }`)
  - `copper`: `copperOz`, `tUm`, `tMm`, `apply` (`{ copperOz }`)

**Implications for `buildPartAffiliateUrl(part)`**:
- Handle `part.distributor === null` gracefully (e.g., return fallback distributor `"DigiKey"` or `null` URL / generic search for custom CNC parts, or search `part.mfr + " " + part.mpn` when `distributor` is null, and handle `tim_dry_contact` where `mpn === "(none)"`).
- Map `distributor.name` values (`"DigiKey"`, `"LCSC"`, `"JLCPCB / PCBWay"`, `"Retail"`) cleanly to `PARTNER_LINKS` (`digikey`, `lcsc`, `jlcpcb`, `pcbway`, or DigiKey/retail search fallback) using `encodeURIComponent(part.distributor.query || (part.mfr + " " + part.mpn))`.
- Populate returned `{ name, mfr, mpn, distributor, priceUSD, url }` with `name: part.name || (part.mfr + " " + part.mpn)` (or `part.desc`).

### 3.4 `design` Object Schema (`presets.js:141-153` & `730`)
```js
{
  gen: "heatsink" | "enclosure" | "chiplet" | "bracket" | "pcb",
  W: 85,             // width in mm [10..400]
  D: 56,             // depth in mm [10..400]
  fins: 9,           // fin count [0..100]
  finH: 12,          // fin height in mm [0..80]
  finT: 1.5,         // fin thickness in mm [0.3..6]
  baseT: 3,          // base thickness in mm [0.5..20]
  dies: 4,           // die count [1..16]
  power: 12,         // continuous power in W
  powerPeak: 0,      // peak power in W
  powerMode: "continuous" | "peak",
  amb: 25,           // ambient temp °C
  air: "natural" | "forced",
  hNat: 9, hForced: 55,
  mat: "fr4" | "aluminum" | "copper",
  mode: "heatsink" | "bare",
  timId: "tim_3m_8810",
  rjc: 0.5,
  srcW: 0, srcD: 0,
  encH: 0,           // 0 = auto enclosure interior height: Math.max(14, finH + 8)
  ports: null,
  pcb: null | { outline, boardT, layers, copperOz, planeCount, coverage, holes, standoffH, components },
  railV: 5.0 | null,
  copper: null | { traceWidthMm, copperOz, layers, vias },
  heatsinkPartId: null | string,
  fanPartId: null | string,
  copperPartId: null | string,
  board: "pi5" | null,
  showcase: false,
  presetName: null | string
}
```

**Implications for `buildPrintServiceUrl(service, design)`**:
- Width `W = Number(design.W) || 85`, Depth `D = Number(design.D) || 56`.
- Height `H` by generator:
  - `gen === "enclosure"`: `(design.encH > 0 ? design.encH : Math.max(14, (design.finH || 0) + 8)) + 4` (interior + floor/lid wall thickness, or `encH > 0 ? encH : Math.max(14, finH + 8)`).
  - `gen === "pcb"`: `(design.pcb && design.pcb.boardT) || 1.6` (plus standoff/component height if desired, or `boardT`).
  - `gen === "heatsink"` / `"chiplet"` / `"bracket"`: `(design.baseT || 3) + (design.fins > 0 ? (design.finH || 0) : (design.finH || 0))` (specifically `(design.baseT || 3) + (design.finH || 0)`).
- Material `design.mat` is `"fr4" | "aluminum" | "copper"` (map to human-readable material recommendation in `note`, e.g., `aluminum` → CNC / SLM Al 6061-T6, `copper` → CNC / DMLS Copper C110, `fr4` / enclosure → SLA / MJF / FDM PLA-PETG).
- `dimensionsMm`: e.g., `{ W, D, H }` (or string + numeric fields — check contract: `{ service, label, url, note, dimensionsMm }`, recommend `dimensionsMm: { W, D, H }` or string; wait — keep it clean and well-documented, e.g. `{ W, D, H }` with finite numbers rounded to 1 decimal).
