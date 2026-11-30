# M3 Explorer 2 Handoff — `monetization-config.js`, `license.js`, `exporters.js`

Investigated files:
- `/home/antigravity/Kayers523-alt/solidsay/monetization-config.js`
- `/home/antigravity/Kayers523-alt/solidsay/license.js`
- `/home/antigravity/Kayers523-alt/solidsay/exporters.js`
- Cross-checked against `tests/license-config.test.js`, `tests/step-batch-pdf.test.js`, and `PROJECT.md`.

---

## 1. `monetization-config.js` (`window.SolidSayMonetizationConfig` / CJS)

### UMD & Module Resolution
- UMD wrapper (`monetization-config.js:12-16`):
  - Node CJS: `module.exports = factory()` -> load via `require("./monetization-config.js")`.
  - Browser: `root.SolidSayMonetizationConfig = factory()` -> loaded in `index.html` at script #7 (before `license.js` #8 and all M3 modules #9–#13, per `PROJECT.md:13-27`).
- M3 modules (`preset-packs.js`, `marketplace.js`, `enterprise.js`) should resolve it via their UMD factory arguments:
  ```js
  (function (root, factory) {
    "use strict";
    if (typeof module === "object" && module.exports) {
      module.exports = factory(
        require("./presets.js"),
        require("./monetization-config.js")
        // ...other deps as needed
      );
    } else {
      root.SolidSayPresetPacks = factory(
        root.SolidSayPresets,
        root.SolidSayMonetizationConfig
      );
    }
  })(typeof self !== "undefined" ? self : this, function (P, MC) { ... });
  ```
  Always guard `MC` defensively (e.g., `MC && MC.CREATOR_REVENUE_SPLIT ? MC.CREATOR_REVENUE_SPLIT.platformPct : 25`, `MC && MC.getStripeLink ? MC.getStripeLink(sku) : null`) in case a consumer loads a module standalone.

### Exact `STRIPE_LINKS` Keys (17 SKUs, `monetization-config.js:22-176`)
Every entry has shape:
`{ url: string, label: string, price: string, cadence: string, tier: string, description: string, placeholder: true }`

| SKU Key | `label` | `price` | `cadence` | `tier` | Relevant M3 Module |
|---|---|---|---|---|---|
| `proMonthly` | `"SolidSay Pro (Monthly)"` | `"$19/mo"` | `"monthly"` | `"pro"` | — |
| `proLifetime` | `"SolidSay Pro (Lifetime)"` | `"$149"` | `"one-time"` | `"pro"` | — |
| `verifiedReportPack` | `"Verified Report Pack"` | `"$99"` | `"one-time"` | `"verified"` | `verified.js` |
| `verifiedAddon` | `"SolidSay Verified Add-On"` | `"$49"` | `"one-time"` | `"verified"` | `verified.js` |
| **`presetPackGpu`** | `"Pro Pack: GPUs & AI Accelerators"` | `"$29"` | `"one-time"` | `"pack"` | `preset-packs.js` (`id: "gpus"`) |
| **`presetPackPower`** | `"Pro Pack: Power Electronics"` | `"$29"` | `"one-time"` | `"pack"` | `preset-packs.js` (`id: "power-electronics"`) |
| **`presetPackLed`** | `"Pro Pack: High-Power LED Drivers"` | `"$29"` | `"one-time"` | `"pack"` | `preset-packs.js` (`id: "led-drivers"`) |
| **`marketplaceEnclosures`** | `"Marketplace: Enclosure Templates"` | `"$24"` | `"one-time"` | `"marketplace"` | `marketplace.js` (`category: "enclosure"`) |
| **`marketplaceHeatsinks`** | `"Marketplace: Heatsink Templates"` | `"$29"` | `"one-time"` | `"marketplace"` | `marketplace.js` (`category: "heatsink"`) |
| **`marketplaceBoards`** | `"Marketplace: Board Templates"` | `"$39"` | `"one-time"` | `"marketplace"` | `marketplace.js` (`category: "board"`) |
| `team5Seats` | `"SolidSay Team (5 Seats)"` | `"$249/mo"` | `"monthly"` | `"team"` | `enterprise.js` |
| `enterpriseDeposit` | `"Enterprise SDK & On-Prem Deposit"` | `"$2,500"` | `"deposit"` | `"enterprise"` | `enterprise.js` |
| `eduClassroomPack` | `"Education Classroom Pack (30 Seats)"` | `"$199/yr"` | `"yearly"` | `"education"` | — |
| `eduDepartmentPack` | `"Education Department Pack (150 Seats)"` | `"$799/yr"` | `"yearly"` | `"education"` | — |
| `customWorkDeposit` | `"Custom Engineering Work Deposit"` | `"$500"` | `"deposit"` | `"services"` | — |
| **`sponsorSlot`** | `"Sponsored Preset Slot (Monthly)"` | `"$499/mo"` | `"monthly"` | `"sponsor"` | `preset-packs.js` (`SPONSORED_PRESETS`) |
| `donationOneTime` | `"Support SolidSay (One-Time)"` | `"$15"` | `"one-time"` | `"supporter"` | — |

### `CREATOR_REVENUE_SPLIT`, `AIRGAP_DEFAULT`, and Helpers
- `CREATOR_REVENUE_SPLIT` (`monetization-config.js:333-336`):
  ```js
  { creatorPct: 75, platformPct: 25 }
  ```
  - `marketplace.js` `calculateCreatorPayout(priceUSD, platformPct?)` should default `platformPct` to `MC.CREATOR_REVENUE_SPLIT.platformPct` (`25`).
- `AIRGAP_DEFAULT` (`monetization-config.js:338`): `false`.
- `getStripeLink(skuKey)` (`monetization-config.js:357-371`):
  - Returns `{ url, label, price, cadence, tier, description, isPlaceholder: boolean }` or `null` if `skuKey` is unknown.
- `EXTERNAL_LINKS` (`monetization-config.js:233-242`):
  `{ githubSponsors, kofi, youtubeChannel, contactEmail, creatorEmail, eduEmail, sponsorEmail, repoUrl }`.
- `buildMailtoUrl(emailKey, subject, body)` (`monetization-config.js:524-545`): resolves keys like `"creatorEmail"` / `"sponsorEmail"` / `"contactEmail"` or raw email strings.

---

## 2. `license.js` (`window.SolidSayLicense` / CJS)

### License Payload Schema (`license.js:18, 33-39, 272-284, 336-391`)
- Valid tiers (`license.js:18`): `["free", "pro", "team", "enterprise", "education"]`.
- Payload fields:
  ```js
  {
    v: 1,                          // required, must be 1
    id: string,                    // required non-empty string, e.g. "SSAY-DEMO-ENT-0001"
    tier: "free"|"pro"|"team"|"enterprise"|"education", // required
    org: string,                   // optional, default ""
    email: string,                 // optional
    seats: number,                 // optional positive int; defaults: team=5, enterprise=25, education=30, else=1
    verified: boolean,             // optional; team & enterprise force isVerified=true
    packs: string[],               // optional array of non-empty strings, e.g. ["gpus","power-electronics","led-drivers"]
    issued: string,                // optional ISO-8601 timestamp
    expires: string | number | null, // optional; null/""/undefined => perpetual
    demo?: boolean                 // optional; true on built-in DEMO_KEYS
  }
  ```

### `DEMO_KEYS` Decoded Payloads (`license.js:33-39`)
All 5 keys are real ECDSA P-256 signed keys with `demo: true`, `expires: null`, `issued: "2026-01-01T00:00:00Z"`, and `packs: ["gpus", "power-electronics", "led-drivers"]`:
- `DEMO_KEYS.pro`: `id: "SSAY-DEMO-PRO-0001"`, `tier: "pro"`, `verified: false`, `seats: 1`, `org: "SolidSay Offline Demo"`, `email: "demo@solidsay.dev"`
- `DEMO_KEYS.verified`: `id: "SSAY-DEMO-VERIFIED-0001"`, `tier: "pro"`, `verified: true`, `seats: 1`, `org: "SolidSay Verified Demo"`, `email: "verified-demo@solidsay.dev"`
- `DEMO_KEYS.team`: `id: "SSAY-DEMO-TEAM-0001"`, `tier: "team"`, `verified: true`, `seats: 5`, `org: "SolidSay Team Demo"`, `email: "team-demo@solidsay.dev"`
- `DEMO_KEYS.enterprise`: `id: "SSAY-DEMO-ENT-0001"`, `tier: "enterprise"`, `verified: true`, `seats: 25`, `org: "SolidSay Enterprise Demo"`, `email: "enterprise-demo@solidsay.dev"`
- `DEMO_KEYS.education`: `id: "SSAY-DEMO-EDU-0001"`, `tier: "education"`, `verified: false`, `seats: 30`, `org: "SolidSay University Lab Demo"`, `email: "edu-demo@solidsay.dev"`

Note: `packs` IDs (`"gpus"`, `"power-electronics"`, `"led-drivers"`) match `preset-packs.js` `PACK_CATALOG` IDs in `PROJECT.md:140`.

### `getEntitlements(payload, nowMs?)` Return Shape (`license.js:307-391`)
```js
{
  tier: "free" | "pro" | "team" | "enterprise" | "education",
  active: boolean,          // false for free/null/invalid/expired
  isPro: boolean,           // true for pro, team, enterprise, education
  isVerified: boolean,      // true for team, enterprise, or Boolean(payload.verified)
  isTeam: boolean,          // true for team, enterprise
  isEnterprise: boolean,    // true for enterprise
  isEducation: boolean,     // true for education
  isDemo: boolean,          // Boolean(payload.demo)
  seats: number,            // integer >= 1 (free=1, pro=1, team=5, enterprise=25, education=30 unless overridden)
  org: string,              // "" if missing
  packs: string[],          // filtered non-empty strings, [] if missing
  maxSavedProjects: number, // 3 for free, Infinity for active paid tiers
  features: {
    stepExport: boolean,          // isPro
    batchExport: boolean,         // isPro
    proPresetPacks: boolean,      // isPro
    fullEngineeringPdf: boolean,  // isPro
    comparisonReports: boolean,   // isPro
    unlimitedProjects: boolean,   // isPro
    verifiedSuite: boolean,       // isVerified
    privatePresetLibrary: boolean,// isTeam
    onPremConfig: boolean,        // isTeam
    marketplaceImport: boolean    // isPro
  }
}
```
`verifyLicenseKey(keyStr, nowMs?, opts?)` (`license.js:396-477`) returns:
`Promise<{ valid: boolean, payload?: object, entitlements: Entitlements, reason?: string, warning?: string }>`.

### Guidance for `enterprise.js` `generateOnPremConfig(licensePayload, opts)`
1. **Accept flexible license input** (matching `exporters.js:1139-1144`):
   - `null` / `undefined` / non-object -> gracefully generate a valid default/unlicensed air-gap config (`tier: "free"`, `seats: 1`, `org: ""` or `opts.org`, `licensed: false`, `demo: false`).
   - Full `VerificationResult` from `verifyLicenseKey` (`{ valid, payload, entitlements }`) -> unwrap `raw.payload || raw`.
   - Raw `payload` object (including partial objects like `{ tier: "enterprise", org: "Acme" }` missing `id`, `seats`, `email`, `packs`, `issued`, `expires`, `demo`) -> pass through `L.getEntitlements(payload)` (when `L` is available) to derive canonical `tier`, `seats`, `org`, `packs`, `isTeam`, `isEnterprise`, `isVerified`, `isDemo`, `features`, and fall back cleanly for optional metadata (`id: payload.id || null`, `email: payload.email || null`, `issued: payload.issued || null`, `expires: payload.expires ?? null`).
2. **Return shape** (per `PROJECT.md:177`):
   `{ filename: "solidsay-onprem-config.json", json: string, config: object }` where `json === JSON.stringify(config, null, 2)`.
3. **Zero network egress**: `config` should explicitly reflect air-gap / offline policy (`airGapMode: true` or `opts.airGap`, CSP `connect-src 'self'`, `telemetry: false`, `externalLinksDisabled`, private library metadata/lock state if passed via `opts` or read from storage).

---

## 3. `exporters.js` — `generatePDFReport` Exact Contract (`exporters.js:1101-1563`)

### Signature & Return Shape
```js
generatePDFReport(design, result, baselineResult?, elecResult?, options?)
// Returns:
{
  doc: jsPDFInstance,
  pdfBlob: Blob | null,
  pdfArrayBuffer: ArrayBuffer,
  filename: string,            // slugifyName(d.presetName || d.gen, "solidsay-report") + "-report.pdf"
  pageCount: number,
  hasAssumptions: boolean,     // true unless options.assumptions === false
  hasVerifiedCert: boolean,    // true when options.verifiedCert is a non-null object
  hasComparison: boolean       // true when options.comparison yields a non-empty row array
}
```
Note: `exportBatchZip(items, formats, opts)` (`exporters.js:876-889`) also forwards `item.verifiedCert || opts.verifiedCert` and `opts.license` into `generatePDFReport`.

### Exact Shape Read from `options.comparison` (`exporters.js:1400-1470`)
Container resolution (`exporters.js:1402-1405`):
- Accepts an Array directly, OR an object with `.rows`, `.entries`, or `.items` (checked in that exact order: `opts.comparison.rows || opts.comparison.entries || opts.comparison.items`).
- **Recommendation for `projects.js` `compareProjects(entries)`**: return an object with `rows` (and optionally alias or structure cleanly so `comparison.rows` is the primary array!).

Per-row fields read by `exporters.js:1427-1467`:
| Column | Exact Properties Read (in fallback order) | Notes / Formatting |
|---|---|---|
| **Design** | `row.name` → `row.designName` → `"Variant " + (idx + 1)` | Sanitized via `sanitizePdfText`, sliced to 28 chars |
| **Peak Tj** | `row.peakTjDisplay` → `fmtSafeTjShort(row.peakTj)` → `"N/A"` | `peakTjDisplay` sliced to 14 chars; numeric `peakTj` capped at `>200 degC` when `> T.TJ_MODEL_LIMIT_C` (200) |
| **dTj** | For `idx === 0`: renders `"Baseline"`. For `idx > 0`: `row.deltaTjC` (number) → `row.deltas.peakTjC` (number) → `"N/A"` | If `Math.abs(dVal) > 200`, renders `"limit"`; else `"+/-X.XC"` |
| **Mass (g)** | `row.massG` (number) → `row.mass` (number) → `"N/A"` | Rendered with `.toFixed(1)` |
| **BOM ($)** | `row.bomUSD` (number) → `row.bom` (number) → `"N/A"` | Rendered as `"$" + bVal.toFixed(2)` |
| **IR Drop** | 1. If `row.hasCopper === false \|\| row.hasPowerDelivery === false \|\| (row.electrical && row.electrical.hasPowerDelivery === false)` → `"N/A"`<br>2. `row.irDropDisplay` (sliced to 14 chars)<br>3. `row.electrical.worstIrDropShort` (sliced to 14 chars)<br>4. `row.irDropMv` (number → `X.X mV`)<br>5. `row.worstIrDropMv` (number → `X.X mV`)<br>6. `"N/A"` | **Important**: For extreme `>100%` IR drop designs, set `irDropDisplay` to a short capped string like `">rail (>100%)"` (≤14 chars) so raw unphysical mV values are never leaked! |

**Critical `projects.js` `compareProjects(entries)` alignment checklist**:
Each row in `report.rows` should include:
- `name`: string
- `peakTj`: number (raw or finite)
- `peakTjDisplay`: string (via `T.formatPeakTjShort(res.peak)` or `T.formatPeakTj(res.peak)` — note `exporters.js` slices `peakTjDisplay` to 14 chars, so `T.formatPeakTjShort(res.peak)` e.g. `"82.4 °C"` / `">200 °C"` fits cleanly without truncation!)
- `deltaTjC`: number | null (`0` or `null` for baseline `idx === 0`; `null` when either baseline or row exceeds `T.TJ_MODEL_LIMIT_C` so no unphysical delta is shown)
- `deltas`: `{ peakTjC, thetaJA, massG, bomUSD, irDropMv }` (satisfies both `row.deltaTjC` and `row.deltas.peakTjC`)
- `massG`: number
- `bomUSD`: number
- `hasCopper`: boolean (`!!(el && el.hasPowerDelivery)`)
- `irDropMv`: number | null (`null` when passive or over model limit)
- `irDropDisplay`: string | null (`null` or `"N/A"` when passive; `">rail"` when over model limit; e.g. `"18.2 mV"` otherwise)

### Exact Shape Read from `options.verifiedCert` (`exporters.js:1473-1527`)
```js
{
  version: "1.0",
  verified: boolean,                // line 1492: "[VERIFIED] SolidSay Verified Certificate PASS" vs "[UNVERIFIED] SolidSay Verification Report"
  timestamp: string,                // ISO-8601
  designName: string,
  thermoBench: {
    pass: boolean,                  // line 1497: reads .pass !== undefined ? .pass : .allPass
    // ...can include full T.runThermoBench5() result fields
  },
  electroBench: {
    pass: boolean,                  // line 1498: reads .pass !== undefined ? .pass : .allPass
    // ...can include full EL.runElectroBench3() result fields
  },
  gridRefinement: {                 // lines 1501-1508
    tj32: number,                   // formatted via fmtSafeTjShort (caps >200 degC)
    tj64: number,                   // formatted via fmtSafeTjShort (caps >200 degC)
    deltaC: number,                 // formatted with .toFixed(2) + " degC"
    pctDiff: number,                // formatted with .toFixed(2) + "%"
    pass: boolean                   // "[PASS]" vs "[FAIL]"
  },
  calibration: {                    // lines 1510-1516
    offsetC: number,                // formatted with .toFixed(1)
    deratingMarginC: number,        // formatted with .toFixed(1)
    adjustedTjC: number             // formatted via fmtSafeTjShort (caps >200 degC)
  },
  digestSha256: string,             // lines 1518-1519: 64-char hex string
  summary: string                   // lines 1522-1526: rendered below box via writeWrapped
}
```
Notice how `exporters.js:1497-1498` handles both `.pass` and `.allPass` on `thermoBench` and `electroBench`, and `tests/step-batch-pdf.test.js:213-224` tests this exact shape! If `verified.js` returns this exact shape, `generatePDFReport(..., { verifiedCert })` will render every single field with zero `undefined` or `"N/A"` surprises.

### Exact Shape Read from `options.license` (`exporters.js:1138-1144, 1188-1198, 1533-1535`)
- Unwraps `const licPayload = rawLic ? (rawLic.payload || rawLic) : null`.
- Reads `licPayload.tier`, `licPayload.org`, `licPayload.seats`, `licPayload.demo`.

---

## 4. UMD / Node CJS Dependency Loading Pattern in `exporters.js` (`exporters.js:10-17`)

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
  // ...
});
```

Key conventions for all 5 M3 modules:
1. Use `(typeof self !== "undefined" ? self : this)` as `root` so it works in browsers, Web Workers, and Node.
2. In Node CJS (`typeof module === "object" && module.exports`), `require("./<dep>.js")` relative to repo root.
3. In browser, read `root.SolidSayPresets`, `root.SolidSayThermal`, `root.SolidSayElectrical`, `root.SolidSayMonetizationConfig`, `root.SolidSayLicense`, `root.SolidSayPresetPacks` matching the exact `index.html` script load order in `PROJECT.md:13-27`:
   - `presets.js` → `thermal-solver.js` → `electrical-solver.js` → `exporters.js` → `monetization-config.js` → `license.js` → `preset-packs.js` → `marketplace.js` → `projects.js` → `verified.js` → `enterprise.js`.
4. Notice `marketplace.js` loads *after* `preset-packs.js`, so `marketplace.js` can reuse `SolidSayPresetPacks.validatePackJson` if desired (with CJS `require("./preset-packs.js")` and browser `root.SolidSayPresetPacks`).
5. Never mutate `SolidSayPresets.PRESETS` (must remain length 50).
