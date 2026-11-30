# Project: SolidSay Monetization

## Architecture
SolidSay is a zero-build, zero-cloud, pure static vanilla HTML/JS engineering studio hosted on GitHub Pages with a strict Content Security Policy (`connect-src 'self'`, `script-src 'self'`, `form-action 'self'`). All monetization features preserve the 100% offline/on-device guarantee:
- **Payments**: Centralized outbound **Stripe Payment Links** (`https://buy.stripe.com/...` via `<a target="_blank" rel="noopener noreferrer">`) in `monetization-config.js` so the owner can swap live URLs in one file without touching app logic or relaxing CSP.
- **Licensing**: 100% offline cryptographic license verification (ECDSA P-256 via Web Crypto API `crypto.subtle`) in `license.js`, with an owner-only Node CLI (`tools/keygen.js`) and built-in signed demo keys for immediate offline testing.
- **Core Invariants**:
  - `presets.js` `SolidSayPresets.PRESETS` MUST remain exact length `50` (25 active copper + 25 passive `copper: null`) so all 51 existing tests in `node tests/run-tests.js` stay green. All Pro preset packs, Marketplace templates, Sponsored presets, and Private Enterprise presets live in dedicated UMD modules.
  - `app.js` MUST preserve single `#hudTj`/`#statTj` `textContent` assignment patterns checked by `tests/thermal-solver.test.js:156-167`.
  - `exporters.js` MUST preserve backward-compatible `generatePDFReport(d, res, base, elec)` 4-arg behavior, `storeZip` 64-byte alignment default for USDZ, and `createSolidSayMCP` v2.0.0 interface.
  - All UI surfaces follow SolidSay's warm-charcoal + crimson design system (`--bg:#150A0D`, `--panel:#241016`, `--accent:#E11D48`, `--accent-text:#FB7185`, `--flag:#FBBF24`, `--ok:#34D399`), never using raw `#E11D48` for small text and keeping amber strictly for warnings.

### Script Load Order (`index.html`)
1. `vendor/three.r128.min.js`
2. `vendor/jspdf.umd.min.js`
3. `presets.js` (`window.SolidSayPresets`)
4. `thermal-solver.js` (`window.SolidSayThermal`)
5. `electrical-solver.js` (`window.SolidSayElectrical`)
6. `exporters.js` (`window.SolidSayExporters`)
7. `monetization-config.js` (`window.SolidSayMonetizationConfig`)
8. `license.js` (`window.SolidSayLicense`)
9. `preset-packs.js` (`window.SolidSayPresetPacks`)
10. `marketplace.js` (`window.SolidSayMarketplace`)
11. `projects.js` (`window.SolidSayProjects`)
12. `verified.js` (`window.SolidSayVerified`)
13. `enterprise.js` (`window.SolidSayEnterprise`)
14. `app.js` (IIFE studio controller)

`monetization.html` loads `monetization-config.js` (and optionally `preset-packs.js` / `marketplace.js` if needed) with the same strict CSP and warm-charcoal + crimson design system.

## Code Layout
```
/home/antigravity/Kayers523-alt/solidsay/
├── index.html                    # Main studio SPA (M4)
├── monetization.html             # Dedicated Monetization, Pricing, Services, Education, Content & Sponsors page (M4)
├── app.js                        # Main studio controller (M4)
├── presets.js                    # Existing 50 core presets & geometry (DO NOT mutate PRESETS length)
├── thermal-solver.js             # Existing thermal FD solver + ThermoBench-5
├── electrical-solver.js          # Existing DC IR-drop solver + ElectroBench-3
├── exporters.js                  # Extended with exportSTEP, exportBatchZip, enhanced generatePDFReport (M2)
├── monetization-config.js        # Centralized Stripe Payment Links, partner/affiliate/external URLs, pricing copy (M1)
├── license.js                    # Offline ECDSA P-256 license key verification & entitlement engine (M1)
├── preset-packs.js               # Pro preset packs (GPUs, Power Electronics, LED Drivers) & Sponsored preset slot (M3)
├── marketplace.js                # Premium template marketplace catalog, 75/25 payout calc, creator submission validator (M3)
├── projects.js                   # Saved Projects CRUD (localStorage + JSON) & Comparison Report engine (M3)
├── verified.js                   # SolidSay Verified benchmark runner, grid-refinement check & SHA-256 certificate (M3)
├── enterprise.js                 # Private Preset Library (import/export/lock), org/seat metadata & Air-Gap On-Prem config (M3)
├── tools/
│   └── keygen.js                 # Owner-only zero-dep Node CLI to init keys, sign & verify offline license keys (M1)
├── tests/
│   ├── run-tests.js              # Existing auto-discovering Node unit test runner (node tests/run-tests.js)
│   ├── harness.js                # Existing test harness
│   ├── presets.test.js           # Existing (must stay 100% green)
│   ├── thermal-solver.test.js    # Existing (must stay 100% green)
│   ├── electrical.test.js        # Existing (must stay 100% green)
│   ├── exporters.test.js         # Existing (must stay 100% green)
│   ├── license-config.test.js    # M1 unit tests
│   ├── step-batch-pdf.test.js    # M2 unit tests
│   ├── packs-projects-verified.test.js # M3 unit tests
│   └── e2e/                      # Independent E2E test suite (Playwright + Node) owned by E2E Testing Track
└── vendor/
    ├── three.r128.min.js
    └── jspdf.umd.min.js
```

## Feature Inventory
Every Survey feature and user requirement from `ORIGINAL_REQUEST.md` is assigned a milestone (none unassigned):

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Centralized Stripe Payment Links Config | Single swap-ready UMD config (`monetization-config.js`) holding all Stripe Payment Links (Pro Monthly/Lifetime, Verified, Preset Packs, Marketplace, Team/Enterprise, Education, Custom Work, Sponsorships/Donations), partner URLs & contact links | M1 (UI: M4) | ORIGINAL_REQUEST, survey |
| 2 | Offline License Key Verification & Pro Tier Entitlements | ECDSA P-256 offline verification (`SSAY-<payload>.<sig>`), embedded public JWK, built-in signed demo keys, `localStorage` persistence, owner CLI `tools/keygen.js`, Free/Pro/Verified/Team/Enterprise/Edu entitlement matrix | M1 (UI: M4) | ORIGINAL_REQUEST #1, survey |
| 3 | Extra Preset Packs (Pro) | Dedicated Pro preset packs for GPUs, Power Electronics, and LED Drivers (watertight, solver-verified, outside `P.PRESETS`) | M3 (UI: M4) | ORIGINAL_REQUEST #1, survey |
| 4 | Genuine STEP Export (ISO 10303-21) | Offline AP214 `FACETED_BREP` (`.step`) export from `P.buildDesignMesh` watertight shells across all 5 generators | M2 (UI: M4) | ORIGINAL_REQUEST #1, survey |
| 5 | Batch Export (ZIP) | Multi-format / multi-preset offline `.zip` bundle (STL, STEP, USDZ, CTM-JSON, PDF, Gist + `manifest.json` + `summary.csv`) via generalized `storeZip` | M2 (UI: M4) | ORIGINAL_REQUEST #1, survey |
| 6 | Saved Projects & Comparison Reports | Persistent `localStorage` project CRUD + `.solidsay-project.json` import/export + side-by-side thermal/IR-drop/geometry/BOM delta comparison (CSV/JSON/PDF) | M3 (PDF: M2, UI: M4) | ORIGINAL_REQUEST #1, survey |
| 7 | One-Click Engineering PDF Reports | Enhanced jsPDF report with thermal & IR-drop results, geometry/mass/BOM, embedded thermal heatmap PNG, `T.ASSUMPTIONS` + `EL.ASSUMPTIONS`, comparison deltas, Verified cert block, updated footer | M2 (UI: M4) | ORIGINAL_REQUEST #2, survey |
| 8 | Premium Preset & Template Marketplace | Curated enclosure/heatsink/board templates with Stripe links, creator 75%/25% (20-30% cut) revenue-split calculator, submission validator & `.solidsay-pack.json` import/export | M3 (UI: M4) | ORIGINAL_REQUEST #3, survey |
| 9 | Validated-Accuracy Upgrade ("SolidSay Verified") | On-device ThermoBench-5 + ElectroBench-3 + live 32²-vs-64² grid-refinement check, calibration offset/derating envelope, SHA-256 verification certificate & Verified framing | M3 (PDF: M2, UI: M4) | ORIGINAL_REQUEST #4, survey |
| 10 | Team & Enterprise License Features | Private Preset Library (import/export/lock in `localStorage`), org/seat license metadata, Air-Gap On-Prem config/deployment bundle export, wired `#airgapSdkBtn` & MCP | M3 (UI: M4) | ORIGINAL_REQUEST #5, survey |
| 11 | Print-on-Demand & Parts Affiliate Links | Contextual "Print this" buttons (JLC3DP, Craftcloud) with active dimensions/material + contextual heatsink/TIM/fan/copper purchase links from `P.PARTS_CATALOG` | M1 (builders), M4 (UI) | ORIGINAL_REQUEST #6, survey |
| 12 | Sponsorships, Donations & Sponsored Preset Slot | In-app clearly badged "Sponsored Preset" slot for component makers + GitHub Sponsors, Ko-fi, Stripe donation & sponsor-slot inquiry on `monetization.html` | M1 (config), M3 (preset), M4 (UI) | ORIGINAL_REQUEST #7, survey |
| 13 | Education Licenses (Monetization Page) | Classroom packs, department packs, downloadable electronics-course syllabus/lesson-plan outlines, Stripe links & instructor contact on `monetization.html#education` | M1 (config), M4 (page) | ORIGINAL_REQUEST #8, survey |
| 14 | Paid Custom Work (Monetization Page + Brief Modal) | Custom solver, preset, or CAD/EDA integration tiers, interactive offline `.txt` brief generator, `mailto:` contact & Stripe deposit link on `monetization.html#custom-work` + wired `#leadModal`/`#stepBtn` | M1 (config), M4 (page/UI) | ORIGINAL_REQUEST #9, survey |
| 15 | Content: Tutorials & YouTube Hub (Monetization Page) | Structured tutorials & YouTube walkthrough cards with working deep-links (`index.html?preset=...`) opening the target design in the studio | M1 (config), M4 (page/UI) | ORIGINAL_REQUEST #10, survey |
| 16 | Dedicated Monetization Page & Navigation | Standalone `monetization.html` matching warm-charcoal/crimson theme & strict CSP, seamless cross-navigation with `index.html` (desktop 1280×800 & mobile 393×852) | M4 | ORIGINAL_REQUEST, survey |
| 17 | Independent E2E Test Suite (Tiers 1-4) & Tier 5 Hardening | Requirement-driven opaque-box Playwright + Node E2E suite (`TEST_READY.md`) + full pass + white-box adversarial hardening | E2E Track + M5 | Project Pattern |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Config & Offline Licensing | `monetization-config.js`, `license.js`, `tools/keygen.js`, `tests/license-config.test.js` | none | DONE (Gate PASS Iter 2; 77/77 tests, Auditor CLEAN) |
| M2 | STEP, Batch ZIP & Engineering PDF Exporters | `exporters.js` extensions, `tests/step-batch-pdf.test.js` | none | DONE (Gate PASS Iter 1; 74/74 tests, Auditor CLEAN) |
| M3 | Packs, Marketplace, Projects, Verified & Enterprise | `preset-packs.js`, `marketplace.js`, `projects.js`, `verified.js`, `enterprise.js`, `tests/packs-projects-verified.test.js` | M1 | IN_PROGRESS |
| M4 | Studio UI Integration & Monetization Page | `index.html`, `app.js`, `monetization.html` | M1, M2, M3 | PLANNED |
| E2E | Independent E2E Testing Track | `TEST_INFRA.md`, `tests/e2e/*` (Tiers 1-4), `TEST_READY.md` | none (parallel) | IN_PROGRESS |
| M5 | Final Milestone: E2E Pass (Tiers 1-4) & Tier 5 Hardening | Pass 100% of E2E Tiers 1-4 + white-box Tier 5 adversarial loop | M4, E2E (`TEST_READY.md`) | PLANNED |

## Interface Contracts

### `monetization-config.js` (`window.SolidSayMonetizationConfig` / CommonJS)
- `STRIPE_LINKS`: object keyed by SKU (`proMonthly`, `proLifetime`, `verifiedReportPack`, `verifiedAddon`, `presetPackGpu`, `presetPackPower`, `presetPackLed`, `marketplaceEnclosures`, `marketplaceHeatsinks`, `marketplaceBoards`, `team5Seats`, `enterpriseDeposit`, `eduClassroomPack`, `eduDepartmentPack`, `customWorkDeposit`, `sponsorSlot`, `donationOneTime`), each `{ url, label, price, cadence, tier, description, placeholder: true }`.
- `PARTNER_LINKS`: `{ jlc3dp, craftcloud, digikey, lcsc, jlcpcb, pcbway }` base URLs + affiliate tag config.
- `EXTERNAL_LINKS`: `{ githubSponsors, kofi, youtubeChannel, contactEmail, creatorEmail, eduEmail, sponsorEmail, repoUrl }`.
- `TUTORIALS`: array of `{ id, title, duration, level, summary, youtubeUrl, presetKey, tags }`.
- `CREATOR_REVENUE_SPLIT`: `{ creatorPct: 75, platformPct: 25 }` (within 20-30% platform cut).
- `AIRGAP_DEFAULT`: `false`.
- Helpers:
  - `isPlaceholderUrl(url) -> boolean`
  - `getStripeLink(skuKey) -> { url, label, price, cadence, tier, description, isPlaceholder }`
  - `buildPrintServiceUrl(service, design) -> { service, label, url, note, dimensionsMm }` (`service` ∈ `"jlc3dp" | "craftcloud"`)
  - `buildPartAffiliateUrl(part) -> { name, mfr, mpn, distributor, priceUSD, url }` (accepts entry from `SolidSayPresets.PARTS_CATALOG`)
  - `buildMailtoUrl(emailKey, subject, body) -> string`

### `license.js` (`window.SolidSayLicense` / CommonJS)
- Key format: `SSAY-<base64url(canonicalJSON)>.<base64url(ecdsaP256Sig)>`.
- Payload schema: `{ v: 1, id, tier, org, email, seats, verified, packs, issued, expires, demo? }` where `tier` ∈ `"free" | "pro" | "team" | "enterprise" | "education"`.
- Exports:
  - `PUBLIC_KEY_JWK`: embedded ECDSA P-256 public key JWK.
  - `DEMO_KEYS`: `{ pro, verified, team, enterprise, education }` — real, cryptographically signed offline demo keys verifiable by `verifyLicenseKey` (marked `demo: true`).
  - `STORAGE_KEY`: `"solidsay_license_v1"`.
  - `parseLicenseKey(keyStr) -> { ok, payload?, sigBytes?, payloadBytes?, error? }`
  - `verifyLicenseKey(keyStr, nowMs?) -> Promise<{ valid, payload?, entitlements, reason?, warning? }>`
  - `getEntitlements(payload, nowMs?) -> { tier, active, isPro, isVerified, isTeam, isEnterprise, isEducation, isDemo, seats, org, packs, maxSavedProjects, features: { stepExport, batchExport, proPresetPacks, fullEngineeringPdf, comparisonReports, unlimitedProjects, verifiedSuite, privatePresetLibrary, onPremConfig, marketplaceImport } }`
  - `loadStoredLicense(storage?) -> Promise<VerificationResult>`
  - `saveLicenseKey(keyStr, storage?) -> Promise<VerificationResult>`
  - `clearStoredLicense(storage?) -> VerificationResult`

### `exporters.js` Extensions (`window.SolidSayExporters` / CommonJS)
- `exportSTEP(design, result?) -> { text, bytes: Uint8Array, shellCount, faceCount, vertexCount, schema: "AP214", isWatertight }`
- `storeZip(files, opts?) -> Uint8Array` (`opts.align64` defaults to `true` for USDZ backward compatibility; `false` for general ZIP)
- `exportBatchZip(items, formats, opts?) -> { bytes: Uint8Array, files: string[], manifest: object, summaryCsv: string }`
  - `items`: array of `{ name, design, result?, elecResult?, verifiedCert? }`
  - `formats`: subset of `["stl", "step", "usdz", "ctm", "pdf", "gist"]`
- `generatePDFReport(design, result, baselineResult?, elecResult?, options?) -> { pdfBlob?, pdfArrayBuffer?, filename, pageCount, hasAssumptions, hasVerifiedCert, hasComparison }`
  - `options`: `{ license?, assumptions?: boolean, includeHeatmap?: boolean, comparison?, verifiedCert?, title? }`
  - Calling with 2–4 args remains 100% backward-compatible with existing tests.

### `preset-packs.js` (`window.SolidSayPresetPacks` / CommonJS)
- `PACK_CATALOG`: array of pack metadata (`id`: `"gpus" | "power-electronics" | "led-drivers"`, `name`, `sku`, `description`, `presets`: array of valid preset specs).
- `SPONSORED_PRESETS`: array of sponsored preset entries (`id`, `sponsorName`, `sponsorTagline`, `sponsorUrl`, `badge: "SPONSORED"`, `preset`).
- `getPackById(id)`, `getAllPackPresets()`, `getSponsoredPreset(index?)`
- `validatePackJson(packObj) -> { valid, errors: string[], normalized? }` (for `SolidSay-Pack-v1` schema).

### `marketplace.js` (`window.SolidSayMarketplace` / CommonJS)
- `MARKETPLACE_TEMPLATES`: array of curated templates (`id`, `name`, `category`: `"enclosure" | "heatsink" | "board"`, `creator`, `priceUSD`, `sku`, `description`, `tags`, `preset`).
- `calculateCreatorPayout(priceUSD, platformPct?) -> { grossUSD, platformFeeUSD, creatorPayoutUSD, platformPct, creatorPct }`
- `validateTemplateSubmission(templateObj) -> { valid, errors, meshCheck?, thermalCheck?, electricalCheck? }`
- `exportPackJson(meta, presets) -> string`
- `importPackJson(jsonStr) -> { valid, errors, pack? }`

### `projects.js` (`window.SolidSayProjects` / CommonJS)
- `STORAGE_KEY`: `"solidsay_projects_v1"`, `FREE_LIMIT`: `3`.
- `listProjects(storage?) -> Project[]`
- `saveProject(projectInput, opts?) -> { ok, project?, error?, limitReached? }` (`opts`: `{ storage?, maxProjects? }`)
- `getProject(id, storage?) -> Project | null`
- `deleteProject(id, storage?) -> boolean`
- `exportProjectJson(project) -> string`
- `importProjectJson(jsonStr) -> { ok, project?, error? }`
- `compareProjects(entries) -> ComparisonReport` (computes geometry, mass, BOM, thermal with `formatPeakTj`, electrical handling `copper: null`, and deltas vs first baseline entry)
- `comparisonToCSV(report) -> string`
- `comparisonToJSON(report) -> string`

### `verified.js` (`window.SolidSayVerified` / CommonJS)
- `runVerifiedSuite(design, opts?) -> Promise<VerifiedCertificate>`
  - Runs `T.runThermoBench5()`, `EL.runElectroBench3()`, live 32²-vs-64² grid refinement on `design`, applies optional `calibrationOffsetC` / `deratingMarginC`, computes deterministic SHA-256 hex digest over canonical payload (using `crypto.subtle.digest` with pure-JS SHA-256 fallback so it works everywhere including `file://`).
  - Returns `{ version: "1.0", verified: boolean, timestamp, designName, thermoBench, electroBench, gridRefinement: { tj32, tj64, deltaC, pctDiff, pass }, calibration: { offsetC, deratingMarginC, adjustedTjC }, digestSha256, summary }`.

### `enterprise.js` (`window.SolidSayEnterprise` / CommonJS)
- `PRIVATE_LIB_KEY`: `"solidsay_private_library_v1"`.
- `getPrivateLibrary(storage?) -> { org, locked, presets }`
- `addPrivatePreset(preset, opts?) -> { ok, library?, error? }`
- `removePrivatePreset(id, opts?) -> { ok, library?, error? }`
- `setLibraryLocked(locked, storage?) -> { ok, library }`
- `importPrivateLibraryJson(jsonStr, opts?) -> { ok, count?, library?, error? }`
- `exportPrivateLibraryJson(storage?) -> string`
- `generateOnPremConfig(licensePayload, opts?) -> { filename: "solidsay-onprem-config.json", json: string, config: object }`
