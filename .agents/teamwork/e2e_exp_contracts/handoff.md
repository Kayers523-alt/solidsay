# Requirement-Driven 4-Tier E2E Test Matrix Specification

**Project**: SolidSay Monetization (`/home/antigravity/Kayers523-alt/solidsay`)  
**Sources**: `ORIGINAL_REQUEST.md`, `PROJECT.md` (§ Architecture, § Feature Inventory, § Interface Contracts), existing baseline (`node tests/run-tests.js` = 51 passing tests, `index.html` strict CSP).  
**Environment Verified**: Node `v22.23.5`, Python `3.12.16`, Playwright installed (`import playwright` OK).

---

## 1. Opaque-Box Testing Principles & Resilience Rules

Because this E2E suite is authored independently in parallel with Milestones M1–M4, tests MUST remain strictly opaque-box:

1. **Contract-First Verification**: Assert exact symbols, return shapes, `localStorage` keys, CLI behavior, and UMD globals specified in `PROJECT.md` § Interface Contracts:
   - Globals on `index.html`: `window.SolidSayPresets`, `window.SolidSayThermal`, `window.SolidSayElectrical`, `window.SolidSayExporters`, `window.SolidSayMonetizationConfig`, `window.SolidSayLicense`, `window.SolidSayPresetPacks`, `window.SolidSayMarketplace`, `window.SolidSayProjects`, `window.SolidSayVerified`, `window.SolidSayEnterprise`, `window.SolidSayMCP`.
   - Globals on `monetization.html`: `window.SolidSayMonetizationConfig` (and optional pack/marketplace modules).
   - Storage keys: `solidsay_license_v1`, `solidsay_projects_v1`, `solidsay_private_library_v1`.
   - CommonJS `require(...)` compatibility for all 7 new/extended modules plus `tools/keygen.js` CLI.
2. **Resilient UI Locators (No Speculative CSS Selectors)**:
   - Use **known existing IDs** from `index.html` only where contractually preserved: `#hudTj`, `#statTj`, `#presetSelect`, `#presetApplyBtn`, `#stepBtn`, `#airgapSdkBtn`, `#leadModal`.
   - For newly built UI (M4), query via **accessible roles, visible text, semantic attributes, and URL patterns**:
     - `page.get_by_role("link", name=re.compile(...))`, `page.get_by_role("button", name=re.compile(...))`
     - `page.locator("a[href*='buy.stripe.com']")`, `page.locator("a[href*='monetization.html']")`, `page.locator("a[href*='index.html?preset=']")`, `page.locator("a[href^='mailto:']")`
     - `page.locator("a[href*='jlc3dp'], a[href*='craftcloud']")`
     - `page.get_by_text(re.compile("SPONSORED", re.I))`
     - `page.locator("meta[http-equiv='Content-Security-Policy']")`
3. **Global Page Invariants (checked on every Playwright load)**:
   - Serve repo via local static HTTP server (`http://127.0.0.1:<ephemeral_port>`) — never `file://` for primary Playwright tests (while also verifying pure-JS SHA-256 fallback in Node/browser).
   - Zero `pageerror` (uncaught JS exceptions).
   - Zero `console.error` messages (including CSP violations).
   - Zero outbound external network requests during page load and normal interaction (`request.url` must start with `http://127.0.0.1`, `data:`, or `blob:`).
   - Strict CSP `<meta http-equiv="Content-Security-Policy">` present on both `index.html` and `monetization.html` containing `connect-src 'self'` and `form-action 'self'`.
   - Zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth + 1`) at desktop `1280x800` and mobile `393x852`.
4. **Regression Guard**:
   - `node tests/run-tests.js` exits `0` with `0 failed` and `>= 51 passed`.
   - `SolidSayPresets.PRESETS.length === 50` (25 active copper + 25 passive `copper: null`).

---

## 2. Recommended `tests/e2e/` File Layout

```text
tests/e2e/
├── run_e2e.py              # CLI runner: starts local static HTTP server, runs Tier 1–4 (or --tier 1|2|3|4), prints summary & exits non-zero on failure
├── helpers.py              # Local HTTP server fixture, Node subprocess runner (`run_node_eval`, `run_cli`), Playwright browser/context factory with console/pageerror/network-guard collectors, viewport overflow checker, temp file/download helpers
├── tier1_features.py       # Tier 1: Regression guard + 16 feature areas × ≥5 happy-path tests (81+ tests)
├── tier2_boundaries.py     # Tier 2: 16 feature areas × ≥5 boundary/corner/negative tests (80+ tests)
├── tier3_combinations.py   # Tier 3: 12 cross-feature pairwise & multi-feature integration workflows
└── tier4_scenarios.py      # Tier 4: 8 full persona end-to-end journeys matching all 8 user personas
```

### Key `helpers.py` Utilities
- `StaticRepoServer(root_dir)`: `http.server.ThreadingHTTPServer` bound to `("127.0.0.1", 0)` in a daemon thread; yields `base_url`.
- `run_node_json(js_snippet, cwd=REPO_ROOT)`: runs `node -e ...` and parses JSON stdout; fails with stderr on non-zero exit.
- `run_cli(args, cwd=REPO_ROOT)`: runs `subprocess.run(["node", ...], capture_output=True, text=True)` and returns `(returncode, stdout, stderr)`.
- `open_guarded_page(context, url, viewport=(1280, 800))`: attaches `pageerror`, `console` (`error`), and `request` listeners; returns `(page, guard)` where `guard.assert_clean()` fails on any JS error, CSP error, or non-local network request.
- `assert_no_horizontal_overflow(page, tolerance_px=1)`: evaluates `document.documentElement.scrollWidth <= window.innerWidth + tolerance_px`.
- `load_page_with_license(context, base_url, demo_key_tier)`: seeds `localStorage.setItem("solidsay_license_v1", key)` via `add_init_script` before navigation, or activates via `window.SolidSayLicense.saveLicenseKey(...)`.

---

## 3. Feature Area Map (16 Features + Regression Guard)

| Area ID | Feature (from `PROJECT.md`) | Primary Surfaces Tested |
|---|---|---|
| `F00` | Existing 51-Test Regression Guard | `node tests/run-tests.js`, `presets.js` (50 presets), `index.html` (`#hudTj`, `#statTj`, `SolidSayMCP`) |
| `F01` | Centralized Stripe Payment Links Config | `monetization-config.js` (Node + `window.SolidSayMonetizationConfig`), `index.html`, `monetization.html` |
| `F02` | Offline License Key Verification & Pro Tier Entitlements | `license.js` (Node + `window.SolidSayLicense`), `tools/keygen.js`, `localStorage`, `index.html` UI |
| `F03` | Extra Preset Packs (Pro) | `preset-packs.js` (Node + `window.SolidSayPresetPacks`), `presets.js` mesh/solver checks, `index.html` UI |
| `F04` | Genuine STEP Export (ISO 10303-21) | `exporters.js` (`exportSTEP`), all 5 geometry generators, `index.html` download/UI |
| `F05` | Batch Export (ZIP) | `exporters.js` (`storeZip`, `exportBatchZip`), ZIP signature & manifest/CSV inspection, `index.html` UI |
| `F06` | Saved Projects & Comparison Reports | `projects.js` (Node + `window.SolidSayProjects`), `localStorage`, JSON/CSV export, `index.html` UI |
| `F07` | One-Click Engineering PDF Reports | `exporters.js` (`generatePDFReport` 4-arg & 5-arg), jsPDF output validation, `index.html` UI |
| `F08` | Premium Preset & Template Marketplace | `marketplace.js` (Node + `window.SolidSayMarketplace`), payout math, validator, pack JSON, UI |
| `F09` | Validated-Accuracy Upgrade ("SolidSay Verified") | `verified.js` (`runVerifiedSuite`), ThermoBench-5, ElectroBench-3, 32² vs 64², SHA-256 digest, UI |
| `F10` | Team & Enterprise License Features | `enterprise.js` (Node + `window.SolidSayEnterprise`), Private Library, On-Prem config, `#airgapSdkBtn`, MCP |
| `F11` | Print-on-Demand & Parts Affiliate Links | `monetization-config.js` (`buildPrintServiceUrl`, `buildPartAffiliateUrl`), `index.html` contextual links |
| `F12` | Sponsorships, Donations & Sponsored Preset Slot | `preset-packs.js` (`SPONSORED_PRESETS`), `monetization-config.js`, `index.html` badged slot, `monetization.html` |
| `F13` | Education Licenses | `monetization-config.js` (`eduClassroomPack`, `eduDepartmentPack`, `eduEmail`), `monetization.html#education` |
| `F14` | Paid Custom Work | `monetization-config.js` (`customWorkDeposit`, `contactEmail`), `monetization.html#custom-work`, `#leadModal`/`#stepBtn` |
| `F15` | Content: Tutorials & YouTube Hub | `monetization-config.js` (`TUTORIALS`), `monetization.html` cards, `index.html?preset=...` deep-links |
| `F16` | Dedicated Monetization Page & Navigation | `monetization.html` ↔ `index.html` cross-nav, theme tokens, strict CSP, desktop 1280×800 & mobile 393×852 |

---

## 4. Tier 1: Feature Coverage Matrix (Happy-Path — ≥5 Tests per Feature Area, 82 Tests Total)

### `F00` — Regression Guard (2 tests)
- **T1-F00-1**: Run `node tests/run-tests.js` → exit code `0`, stdout reports `0 failed` and `>= 51 passed`.
- **T1-F00-2**: Load `index.html` in Playwright → `SolidSayPresets.PRESETS.length === 50` (25 with `copper !== null`, 25 with `copper === null`), `#hudTj` and `#statTj` populated with non-empty values, `window.SolidSayMCP` v2.0.0 present, zero console/page/network errors.

### `F01` — Centralized Stripe Payment Links Config (5 tests)
- **T1-F01-1**: Node `require('./monetization-config.js')` exports `STRIPE_LINKS`, `PARTNER_LINKS`, `EXTERNAL_LINKS`, `TUTORIALS`, `CREATOR_REVENUE_SPLIT`, `AIRGAP_DEFAULT === false`, and all 5 helper functions.
- **T1-F01-2**: All 17 required SKUs exist in `STRIPE_LINKS` (`proMonthly`, `proLifetime`, `verifiedReportPack`, `verifiedAddon`, `presetPackGpu`, `presetPackPower`, `presetPackLed`, `marketplaceEnclosures`, `marketplaceHeatsinks`, `marketplaceBoards`, `team5Seats`, `enterpriseDeposit`, `eduClassroomPack`, `eduDepartmentPack`, `customWorkDeposit`, `sponsorSlot`, `donationOneTime`) with `{ url, label, price, cadence, tier, description }` and valid `https://buy.stripe.com/...` URLs.
- **T1-F01-3**: `getStripeLink('proMonthly')` returns structured object with `isPlaceholder` boolean matching `isPlaceholderUrl(link.url)`.
- **T1-F01-4**: `CREATOR_REVENUE_SPLIT` equals `{ creatorPct: 75, platformPct: 25 }` (within 20–30% platform cut) and `buildMailtoUrl('contactEmail', 'Hello', 'Body')` returns a properly URI-encoded `mailto:` string.
- **T1-F01-5**: Browser (`index.html` and `monetization.html`) exposes `window.SolidSayMonetizationConfig` and outbound Stripe `<a>` links carry `target="_blank"` and `rel` containing `noopener` and `noreferrer`.

### `F02` — Offline License Key Verification & Pro Tier Entitlements (6 tests)
- **T1-F02-1**: `license.js` exports `PUBLIC_KEY_JWK` (ECDSA P-256: `kty: "EC"`, `crv: "P-256"`), `STORAGE_KEY === "solidsay_license_v1"`, and `DEMO_KEYS` containing `pro`, `verified`, `team`, `enterprise`, `education`.
- **T1-F02-2**: Every built-in `DEMO_KEYS[k]` parses via `parseLicenseKey()` (`ok: true`, `SSAY-<payload>.<sig>` format) and verifies cryptographically via `await verifyLicenseKey(key)` (`valid: true`, `entitlements.active === true`, `entitlements.isDemo === true`).
- **T1-F02-3**: Entitlement matrix accuracy across tiers: Free (`isPro: false`, `maxSavedProjects: 3`, paid features `false`), Pro (`isPro: true`, `stepExport`, `batchExport`, `proPresetPacks`, `fullEngineeringPdf`, `comparisonReports`, `unlimitedProjects`), Verified (`isVerified: true`, `verifiedSuite: true`), Team/Enterprise (`isTeam`/`isEnterprise`, `privatePresetLibrary: true`, `onPremConfig: true`), Education (`isEducation: true`).
- **T1-F02-4**: `saveLicenseKey` → `loadStoredLicense` → `clearStoredLicense` lifecycle persists and clears `solidsay_license_v1` in `localStorage` across a full Playwright page reload (`page.reload()`).
- **T1-F02-5**: `tools/keygen.js` CLI generates a fresh keypair (in a temp dir so repo is untouched), signs a custom `pro` key, and verifies it with exit code `0` and `valid: true`.
- **T1-F02-6**: Browser license UI on `index.html` allows activating a demo Pro key (via UI or `saveLicenseKey` + UI sync) and visibly reflects active Pro/Demo license status without making any network calls.

### `F03` — Extra Preset Packs (Pro) (5 tests)
- **T1-F03-1**: `preset-packs.js` exports `PACK_CATALOG` containing all 3 required pack IDs: `"gpus"`, `"power-electronics"`, `"led-drivers"`, each with `{ id, name, sku, description, presets }` and non-empty `presets` array.
- **T1-F03-2**: `getPackById('gpus')` returns the GPU pack; `getAllPackPresets()` returns the flattened union of all pack presets; `SolidSayPresets.PRESETS.length` remains strictly `50`.
- **T1-F03-3**: Every preset across all 3 Pro packs builds a watertight mesh via `SolidSayPresets.buildDesignMesh` and solves cleanly with `SolidSayThermal.solveThermal` (finite `peak`, `thetaJA`) and `SolidSayElectrical.solveElectrical` (no crash on active or `copper: null`).
- **T1-F03-4**: `validatePackJson()` returns `{ valid: true, errors: [], normalized }` for a valid `SolidSay-Pack-v1` pack object.
- **T1-F03-5**: In Playwright (`index.html`), activating a Pro demo key unlocks Pro preset pack access in the UI / `window.SolidSayPresetPacks` and allows loading a Pro pack preset into the active studio state.

### `F04` — Genuine STEP Export (ISO 10303-21) (5 tests)
- **T1-F04-1**: `exportSTEP(design)` returns `{ text, bytes: Uint8Array, shellCount, faceCount, vertexCount, schema: "AP214", isWatertight }` with `text` starting with `ISO-10303-21;` and ending with `END-ISO-10303-21;`.
- **T1-F04-2**: STEP output contains valid `HEADER;`, `DATA;`, `FACETED_BREP`, `CLOSED_SHELL`, `ADVANCED_FACE`, and `CARTESIAN_POINT` entities, and `bytes` decodes to `text`.
- **T1-F04-3**: `exportSTEP` succeeds with `isWatertight: true`, `shellCount >= 1`, `faceCount > 0`, `vertexCount > 0` across all 5 geometry generators (`heatsink`, `board`/`pcb`, `enclosure`, `plate`, `bracket` — selected from `PRESETS` covering all distinct generators).
- **T1-F04-4**: `exportSTEP` succeeds for both an active-copper preset and a `copper: null` passive preset.
- **T1-F04-5**: In Playwright (`index.html`) with Pro license active, triggering STEP export succeeds offline (downloads `.step` blob or returns valid STEP payload) without external requests.

### `F05` — Batch Export (ZIP) (5 tests)
- **T1-F05-1**: `storeZip(files, { align64: true })` preserves 64-byte alignment (USDZ compatibility) and `storeZip(files, { align64: false })` produces a valid ZIP starting with `PK\x03\x04` and containing End-of-Central-Directory (`PK\x05\x06`).
- **T1-F05-2**: `exportBatchZip(items, ["stl", "step", "usdz", "ctm", "pdf", "gist"])` returns `{ bytes: Uint8Array, files: string[], manifest: object, summaryCsv: string }` containing all requested format files plus `manifest.json` and `summary.csv`.
- **T1-F05-3**: `manifest` includes item count, formats, and per-item metadata; `summaryCsv` contains a header row and one data row per exported item with thermal/geometry columns.
- **T1-F05-4**: Multi-preset batch export (3 distinct presets: active board + passive heatsink + enclosure) produces distinct filenames per preset with no collisions and valid ZIP bytes.
- **T1-F05-5**: In Playwright (`index.html`) with Pro license active, batch export executes cleanly via UI or `SolidSayExporters.exportBatchZip` with zero console/network errors.

### `F06` — Saved Projects & Comparison Reports (5 tests)
- **T1-F06-1**: `saveProject`, `listProjects`, `getProject`, `deleteProject` perform full CRUD against `solidsay_projects_v1` in `localStorage` and survive a Playwright page reload.
- **T1-F06-2**: `exportProjectJson(project)` produces valid JSON and `importProjectJson(jsonStr)` round-trips `{ ok: true, project }` preserving design parameters and metadata.
- **T1-F06-3**: `compareProjects([baseline, variantA, variantB])` computes geometry, mass, BOM, thermal (including `formatPeakTj`), electrical, and delta values relative to the first baseline entry.
- **T1-F06-4**: `comparisonToCSV(report)` returns valid multi-row CSV with headers and deltas; `comparisonToJSON(report)` returns parseable JSON matching the report structure.
- **T1-F06-5**: In Playwright (`index.html`), saving two designs and running a comparison displays or returns side-by-side comparison metrics cleanly.

### `F07` — One-Click Engineering PDF Reports (5 tests)
- **T1-F07-1**: Backward-compatible 4-arg call `generatePDFReport(d, res, base, elec)` succeeds and returns a valid PDF (`%PDF-` header in buffer/blob, `filename` ending `.pdf`, `pageCount >= 1`).
- **T1-F07-2**: Enhanced 5-arg call with `{ assumptions: true, includeHeatmap: true }` returns `hasAssumptions: true` and embeds `T.ASSUMPTIONS` / `EL.ASSUMPTIONS` content.
- **T1-F07-3**: Enhanced 5-arg call with `{ comparison }` returns `hasComparison: true` and includes comparison deltas.
- **T1-F07-4**: Enhanced 5-arg call with `{ verifiedCert }` returns `hasVerifiedCert: true` and includes Verified certificate metadata/digest.
- **T1-F07-5**: In Playwright (`index.html`), clicking/invoking PDF report generation with `vendor/jspdf.umd.min.js` loaded succeeds offline with zero JS errors.

### `F08` — Premium Preset & Template Marketplace (5 tests)
- **T1-F08-1**: `marketplace.js` exports `MARKETPLACE_TEMPLATES` covering all 3 categories (`"enclosure"`, `"heatsink"`, `"board"`), each with `{ id, name, category, creator, priceUSD, sku, description, tags, preset }`.
- **T1-F08-2**: `calculateCreatorPayout(100)` returns `{ grossUSD: 100, platformFeeUSD: 25, creatorPayoutUSD: 75, platformPct: 25, creatorPct: 75 }` (and respects custom `platformPct` e.g. `20` → `80/20`, `30` → `70/30`).
- **T1-F08-3**: `validateTemplateSubmission(validTemplate)` returns `{ valid: true, errors: [], meshCheck, thermalCheck, electricalCheck }` with passing mesh watertightness.
- **T1-F08-4**: `exportPackJson(meta, presets)` → `importPackJson(jsonStr)` round-trips `{ valid: true, errors: [], pack }` cleanly.
- **T1-F08-5**: In Playwright (`index.html` and/or `monetization.html`), Marketplace templates and Stripe purchase links (`marketplaceEnclosures`, `marketplaceHeatsinks`, `marketplaceBoards`) are accessible and well-formed.

### `F09` — Validated-Accuracy Upgrade ("SolidSay Verified") (5 tests)
- **T1-F09-1**: `await runVerifiedSuite(design)` runs `ThermoBench-5` and `ElectroBench-3` and returns `{ version: "1.0", verified: true, timestamp, designName, thermoBench, electroBench, gridRefinement, calibration, digestSha256, summary }`.
- **T1-F09-2**: `gridRefinement` contains numeric `{ tj32, tj64, deltaC, pctDiff, pass }` computed from a live 32² vs 64² solve on the target design.
- **T1-F09-3**: `calibration` applies `{ calibrationOffsetC, deratingMarginC }` accurately (`adjustedTjC` reflects base Tj + offset/derating).
- **T1-F09-4**: `digestSha256` is a deterministic 64-char lowercase hex SHA-256 string (two runs with identical canonical input/timestamp or same deterministic payload structure produce valid 64-hex digests; works in both Node and browser).
- **T1-F09-5**: In Playwright (`index.html`) with `DEMO_KEYS.verified` active, Verified entitlement (`isVerified: true`, `features.verifiedSuite: true`) unlocks and executes the Verified suite cleanly.

### `F10` — Team & Enterprise License Features (5 tests)
- **T1-F10-1**: `enterprise.js` exports `PRIVATE_LIB_KEY === "solidsay_private_library_v1"` and `getPrivateLibrary`, `addPrivatePreset`, `removePrivatePreset`, `setLibraryLocked`, `importPrivateLibraryJson`, `exportPrivateLibraryJson`, `generateOnPremConfig`.
- **T1-F10-2**: Private Preset Library CRUD (`addPrivatePreset` → `getPrivateLibrary` → `removePrivatePreset`) persists in `localStorage` under `solidsay_private_library_v1`.
- **T1-F10-3**: `exportPrivateLibraryJson()` → `importPrivateLibraryJson(jsonStr)` round-trips private presets with `{ ok: true, count >= 1, library }`.
- **T1-F10-4**: `generateOnPremConfig(enterprisePayload)` returns `{ filename: "solidsay-onprem-config.json", json, config }` with org, seats, tier, and air-gap policy fields reflected in valid JSON.
- **T1-F10-5**: In Playwright (`index.html`), `#airgapSdkBtn` is visible/clickable and opens/triggers the Enterprise/Air-Gap/SDK workflow cleanly, and `window.SolidSayMCP` remains functional.

### `F11` — Print-on-Demand & Parts Affiliate Links (5 tests)
- **T1-F11-1**: `buildPrintServiceUrl('jlc3dp', design)` returns `{ service: "jlc3dp", label, url, note, dimensionsMm }` with valid HTTPS URL and non-zero `dimensionsMm` reflecting the active design.
- **T1-F11-2**: `buildPrintServiceUrl('craftcloud', design)` returns `{ service: "craftcloud", label, url, note, dimensionsMm }` with valid HTTPS URL.
- **T1-F11-3**: `buildPartAffiliateUrl(part)` accepts entries from `SolidSayPresets.PARTS_CATALOG` and returns `{ name, mfr, mpn, distributor, priceUSD, url }` with a valid HTTPS URL containing the part MPN/query.
- **T1-F11-4**: Changing active design dimensions updates `buildPrintServiceUrl(...).dimensionsMm` dynamically.
- **T1-F11-5**: In Playwright (`index.html`), "Print this" links (JLC3DP / Craftcloud) and contextual parts purchase links render with `target="_blank"` and `rel` containing `noopener`.

### `F12` — Sponsorships, Donations & Sponsored Preset Slot (5 tests)
- **T1-F12-1**: `preset-packs.js` exports `SPONSORED_PRESETS` (non-empty) and `getSponsoredPreset(0)` returning `{ id, sponsorName, sponsorTagline, sponsorUrl, badge: "SPONSORED", preset }`.
- **T1-F12-2**: The sponsored preset's `preset` builds a watertight mesh via `buildDesignMesh` and solves cleanly with `solveThermal` and `solveElectrical`.
- **T1-F12-3**: `monetization-config.js` includes `EXTERNAL_LINKS.githubSponsors`, `EXTERNAL_LINKS.kofi`, `EXTERNAL_LINKS.sponsorEmail`, and `STRIPE_LINKS.sponsorSlot` + `STRIPE_LINKS.donationOneTime`.
- **T1-F12-4**: In Playwright (`index.html`), the in-app Sponsored Preset slot is visibly badged with `"SPONSORED"` (never disguised as an organic preset) and allows loading the sponsored preset.
- **T1-F12-5**: In Playwright (`monetization.html`), Sponsorships & Donations section renders GitHub Sponsors, Ko-fi, Stripe donation/sponsor-slot links, and sponsor inquiry link.

### `F13` — Education Licenses (5 tests)
- **T1-F13-1**: `monetization-config.js` defines `STRIPE_LINKS.eduClassroomPack`, `STRIPE_LINKS.eduDepartmentPack`, and `EXTERNAL_LINKS.eduEmail`.
- **T1-F13-2**: `DEMO_KEYS.education` verifies offline (`valid: true`, `entitlements.isEducation === true`, `entitlements.tier === "education"`).
- **T1-F13-3**: `monetization.html#education` loads cleanly and displays Classroom Pack and Department Pack tiers with Stripe checkout links.
- **T1-F13-4**: `monetization.html#education` displays electronics-course syllabus / lesson-plan outlines and downloadable/accessible curriculum content.
- **T1-F13-5**: `monetization.html#education` includes an instructor contact `mailto:` link pointing to `EXTERNAL_LINKS.eduEmail`.

### `F14` — Paid Custom Work (5 tests)
- **T1-F14-1**: `monetization-config.js` defines `STRIPE_LINKS.customWorkDeposit` and `EXTERNAL_LINKS.contactEmail`.
- **T1-F14-2**: `monetization.html#custom-work` displays custom solver, preset, and CAD/EDA integration service tiers with Stripe deposit link and `mailto:` contact link.
- **T1-F14-3**: Interactive offline `.txt` brief generator on `monetization.html#custom-work` accepts project scope inputs and generates/downloads a structured `.txt` brief completely offline (zero network requests).
- **T1-F14-4**: In Playwright (`index.html`), `#stepBtn` and `#leadModal` are wired and interactive (opening/closing `#leadModal` without JS errors or form submission network calls).
- **T1-F14-5**: `form-action 'self'` CSP is preserved; brief/lead forms do not attempt external HTTP POSTs.

### `F15` — Content: Tutorials & YouTube Hub (5 tests)
- **T1-F15-1**: `monetization-config.js` exports `TUTORIALS` (non-empty array), each item having `{ id, title, duration, level, summary, youtubeUrl, presetKey, tags }`.
- **T1-F15-2**: Every tutorial's `presetKey` resolves to a valid preset in `SolidSayPresets.PRESETS` (or known pack preset) so deep-links never dead-end.
- **T1-F15-3**: `monetization.html` renders tutorial cards with YouTube links (`target="_blank"`, `rel` containing `noopener`) and studio deep-links (`index.html?preset=...`).
- **T1-F15-4**: Navigating to `index.html?preset=<tutorial.presetKey>` in Playwright loads that exact target preset into the studio (reflected in `#presetSelect` / active design state) with zero JS errors.
- **T1-F15-5**: Navigating to `index.html?preset=<second_tutorial.presetKey>` loads a different preset and updates `#hudTj` / `#statTj` accordingly.

### `F16` — Dedicated Monetization Page & Navigation (5 tests)
- **T1-F16-1**: `monetization.html` returns HTTP 200, loads with zero JS/console/network errors, and enforces strict CSP (`connect-src 'self'`, `form-action 'self'`).
- **T1-F16-2**: `index.html` contains a visible link to `monetization.html`, and clicking it navigates cleanly to `monetization.html`.
- **T1-F16-3**: `monetization.html` contains a visible link back to `index.html`, and clicking it returns cleanly to the studio.
- **T1-F16-4**: `monetization.html` uses the warm-charcoal + crimson design system (`--bg` / dark background `#150A0D` / `#241016` family, crimson accent `#E11D48` / `#FB7185`, no light-mode flash).
- **T1-F16-5**: Both `index.html` and `monetization.html` render with zero horizontal overflow at desktop `1280x800` and mobile `393x852`.

---

## 5. Tier 2: Boundary, Corner & Negative Cases (≥5 Tests per Feature Area, 80 Tests Total)

### `F01` — Stripe Config Boundaries (5 tests)
- **T2-F01-1**: `isPlaceholderUrl()` returns `true` for placeholder Stripe URLs (`REPLACE_ME`, `placeholder`, `test_placeholder`, `example.com`, empty/null) and `false` for a real-looking `https://buy.stripe.com/a1b2c3d4e5f6g7h8`.
- **T2-F01-2**: `getStripeLink('nonexistentSku')` does not throw; returns null or safe fallback without uncaught exception.
- **T2-F01-3**: `buildMailtoUrl` safely encodes special characters (`&`, `?`, `%`, newlines, quotes) in subject and body without breaking URI syntax.
- **T2-F01-4**: No Stripe link in `STRIPE_LINKS` uses `http://` (all must be `https://`) or `javascript:` schemes.
- **T2-F01-5**: All outbound links on `monetization.html` with `target="_blank"` include `noopener` (no reverse-tabnabbing).

### `F02` — Offline License Key Security & Malformed Inputs (5 tests)
- **T2-F02-1**: Tampered payload (modifying 1 character in the base64url payload of `DEMO_KEYS.pro` while keeping signature) fails `verifyLicenseKey()` with `valid: false` and downgrades entitlements to Free.
- **T2-F02-2**: Tampered signature (flipping bytes in signature segment of `DEMO_KEYS.pro`) fails `verifyLicenseKey()` with `valid: false`.
- **T2-F02-3**: Expired license key (passing `nowMs` beyond `payload.expires`, or signing an expired key via `tools/keygen.js`) returns `valid: false` (or `entitlements.active === false`) and does NOT grant Pro features.
- **T2-F02-4**: Malformed inputs (`""`, `null`, `"not-a-key"`, `"SSAY-onlyonepart"`, `"SSAY-!!!.!!!"`, `"SSAY-e30.e30"`) fail gracefully in `parseLicenseKey` and `verifyLicenseKey` without throwing.
- **T2-F02-5**: Corrupted `localStorage` value under `solidsay_license_v1` (e.g., `"{broken-json"` or `"SSAY-bad.sig"`) safely falls back to Free entitlements in `loadStoredLicense()` and does not crash `index.html`.

### `F03` — Pro Preset Packs Boundaries (5 tests)
- **T2-F03-1**: `getPackById('unknown-pack')` returns `null` / `undefined` cleanly without throwing.
- **T2-F03-2**: `validatePackJson(null)`, `validatePackJson({})`, and `validatePackJson({ schema: "wrong", presets: [] })` return `{ valid: false, errors: [non-empty] }`.
- **T2-F03-3**: `validatePackJson` rejects a pack containing a preset with missing required fields or invalid generator type (`valid: false`, descriptive `errors`).
- **T2-F03-4**: Free tier entitlements (`getEntitlements(null).features.proPresetPacks === false`) properly gate Pro packs when no valid Pro+ license is active.
- **T2-F03-5**: Loading/solving Pro pack presets NEVER mutates `SolidSayPresets.PRESETS.length` (stays `50`).

### `F04` — STEP Export Boundaries (5 tests)
- **T2-F04-1**: `exportSTEP` on a `copper: null` passive design (e.g., pure heatsink or bracket) succeeds cleanly without referencing undefined `copper` fields.
- **T2-F04-2**: `exportSTEP` on an extreme high-power (>200 °C) design (e.g., 750 W MI300X) produces valid geometry without `NaN` or `Infinity` coordinates in `CARTESIAN_POINT`.
- **T2-F04-3**: `exportSTEP` on a design with clamped/extreme dimensions (tiny or huge inputs sanitized by `presets.js`) produces finite coordinates and valid STEP headers/footers.
- **T2-F04-4**: `exportSTEP` output contains zero `NaN`, `undefined`, or `Infinity` tokens anywhere in `text`.
- **T2-F04-5**: Free tier entitlements (`features.stepExport === false`) gate STEP export in the entitlement check.

### `F05` — Batch Export (ZIP) Boundaries (5 tests)
- **T2-F05-1**: `exportBatchZip` with mixed active-copper and `copper: null` passive items succeeds cleanly and marks passive items appropriately in `summaryCsv` / `manifest`.
- **T2-F05-2**: `exportBatchZip` with duplicate preset names deduplicates filenames in the ZIP archive so no entries overwrite each other.
- **T2-F05-3**: `exportBatchZip` with a single format subset (e.g., `["stl"]` only) includes only `.stl` + `manifest.json` + `summary.csv` (no extraneous formats).
- **T2-F05-4**: `exportBatchZip` with empty `items: []` or unknown format string handles gracefully (either throws a clean validation error or returns empty manifest without crashing).
- **T2-F05-5**: `storeZip` with `align64: true` ensures local file data offsets are 64-byte aligned, while `align64: false` produces smaller/valid standard ZIP bytes.

### `F06` — Saved Projects & Comparison Boundaries (5 tests)
- **T2-F06-1**: Free 3-project limit: saving projects 1, 2, 3 succeeds (`ok: true`); saving a 4th project with `maxProjects: 3` (or Free default `FREE_LIMIT === 3`) returns `{ ok: false, limitReached: true }`.
- **T2-F06-2**: Updating an existing project (same `id`) when already at 3/3 projects succeeds without hitting `limitReached` (or deleting 1 project frees a slot).
- **T2-F06-3**: `importProjectJson` rejects malformed JSON (`"{bad"`), empty string, and missing-design objects with `{ ok: false, error }`.
- **T2-F06-4**: `compareProjects` handles a mix of active-copper preset, `copper: null` passive preset, and >200 °C model-limit preset (formats >200 °C via `formatPeakTj` without leaking raw unflagged model-limit claims, and never invents copper for `copper: null`).
- **T2-F06-5**: Corrupted `localStorage` data under `solidsay_projects_v1` (e.g., `"not-json"` or `"{}"`) causes `listProjects()` to recover safely to `[]` without throwing.

### `F07` — Engineering PDF Report Boundaries (5 tests)
- **T2-F07-1**: `generatePDFReport` on a `copper: null` passive design succeeds without crashing or inventing IR-drop numbers.
- **T2-F07-2**: `generatePDFReport` on a >200 °C model-limit design (e.g., 750 W GPU die) succeeds and uses `formatPeakTj` model-limit framing.
- **T2-F07-3**: `generatePDFReport` called with only 2 args `(design, result)` (minimal legacy call) still succeeds cleanly.
- **T2-F07-4**: `generatePDFReport` with `includeHeatmap: true` in headless Node (no DOM canvas) gracefully degrades without throwing `ReferenceError: document is not defined`.
- **T2-F07-5**: `generatePDFReport` with `comparison` containing passive + active designs and `verifiedCert` combined returns `hasComparison: true`, `hasVerifiedCert: true`, `hasAssumptions: true` cleanly.

### `F08` — Marketplace Boundaries (5 tests)
- **T2-F08-1**: `calculateCreatorPayout(0)` returns `0` fee and `0` creator payout; negative price or invalid `platformPct` (<0 or >100) is rejected or clamped safely without `NaN`.
- **T2-F08-2**: `calculateCreatorPayout(19.99, 25)` avoids floating-point drift (exact cent rounding: `platformFeeUSD + creatorPayoutUSD === grossUSD` within `$0.01`).
- **T2-F08-3**: `validateTemplateSubmission` rejects malformed/incomplete submissions (`null`, `{}`, missing `preset`, invalid `category`) with `valid: false` and non-empty `errors`.
- **T2-F08-4**: `importPackJson` rejects invalid JSON (`"{"`), wrong schema version, and empty `presets: []` with `{ valid: false, errors }`.
- **T2-F08-5**: Every `sku` referenced in `MARKETPLACE_TEMPLATES` exists in `SolidSayMonetizationConfig.STRIPE_LINKS`.

### `F09` — SolidSay Verified Boundaries (5 tests)
- **T2-F09-1**: `runVerifiedSuite` on a `copper: null` passive design completes cleanly without failing on missing electrical power delivery.
- **T2-F09-2**: `runVerifiedSuite` on a >200 °C high-power design completes cleanly with finite `tj32`, `tj64`, `deltaC`, and valid 64-hex `digestSha256`.
- **T2-F09-3**: Applying negative or zero `calibrationOffsetC` / `deratingMarginC` (e.g., `{ calibrationOffsetC: -2.5, deratingMarginC: 0 }`) computes exact `adjustedTjC` without `NaN`.
- **T2-F09-4**: Pure-JS SHA-256 fallback produces a valid 64-char hex digest even when `crypto.subtle` is absent (tested in Node by mocking/removing `globalThis.crypto` in an isolated VM or subprocess).
- **T2-F09-5**: Free and standard Pro (non-Verified) licenses have `entitlements.features.verifiedSuite === false`.

### `F10` — Team & Enterprise Boundaries (5 tests)
- **T2-F10-1**: When library is locked via `setLibraryLocked(true)`, `addPrivatePreset`, `removePrivatePreset`, and `importPrivateLibraryJson` all reject mutations with `{ ok: false, error }` leaving stored presets unchanged.
- **T2-F10-2**: Unlocking via `setLibraryLocked(false)` re-enables `addPrivatePreset` and `removePrivatePreset`.
- **T2-F10-3**: `importPrivateLibraryJson` rejects malformed JSON or non-array presets with `{ ok: false, error }`.
- **T2-F10-4**: `removePrivatePreset('nonexistent-id')` returns `{ ok: false }` gracefully without mutating existing presets.
- **T2-F10-5**: `generateOnPremConfig(null)` or Free payload handles missing org/seats safely without crashing (or marks non-enterprise status cleanly).

### `F11` — Print-on-Demand & Affiliate Boundaries (5 tests)
- **T2-F11-1**: `buildPrintServiceUrl('unknown-service', design)` handles invalid service gracefully (returns null/error object without uncaught throw).
- **T2-F11-2**: `buildPrintServiceUrl('jlc3dp', {})` (missing dimensions) falls back safely without `NaN` in `dimensionsMm` or `url`.
- **T2-F11-3**: `buildPartAffiliateUrl({})` or `buildPartAffiliateUrl(null)` handles missing fields gracefully without throwing.
- **T2-F11-4**: `buildPartAffiliateUrl` URL-encodes MPNs containing spaces, slashes, or `+` signs properly.
- **T2-F11-5**: All generated print/affiliate URLs use `https://` scheme only (no `javascript:` or `http://`).

### `F12` — Sponsorships & Sponsored Preset Boundaries (5 tests)
- **T2-F12-1**: `getSponsoredPreset(999)` (out-of-bounds index) wraps or returns a safe fallback/null without throwing.
- **T2-F12-2**: Every entry in `SPONSORED_PRESETS` explicitly has `badge === "SPONSORED"` and a valid `https://` `sponsorUrl`.
- **T2-F12-3**: Loading a sponsored preset never mutates `SolidSayPresets.PRESETS.length` (stays `50`).
- **T2-F12-4**: Sponsored preset badge in `index.html` is visually distinct and readable (not hidden via `display: none` when slot is rendered).
- **T2-F12-5**: External sponsor/donation links on `monetization.html` never trigger background network fetches on page load (strictly user-clicked `<a target="_blank">`).

### `F13` — Education Licenses Boundaries (5 tests)
- **T2-F13-1**: Education license (`DEMO_KEYS.education`) does NOT silently grant `isEnterprise: true` or `onPremConfig: true` unless explicitly entitled.
- **T2-F13-2**: `monetization.html#education` renders with zero horizontal overflow on mobile `393x852`.
- **T2-F13-3**: Education Stripe links (`eduClassroomPack`, `eduDepartmentPack`) pass `isPlaceholderUrl` check cleanly and are `https://buy.stripe.com/...`.
- **T2-F13-4**: Education syllabus download/preview works 100% offline (blob/text/DOM, zero external network requests).
- **T2-F13-5**: `buildMailtoUrl('eduEmail', ...)` uses `EXTERNAL_LINKS.eduEmail` (not undefined).

### `F14` — Paid Custom Work Boundaries (5 tests)
- **T2-F14-1**: Submitting/generating a custom work brief on `monetization.html#custom-work` with empty optional fields does not produce `undefined` or `NaN` in the generated `.txt` brief.
- **T2-F14-2**: Special characters (`<script>alert(1)</script>`, quotes, Unicode) in custom work brief inputs are safely escaped/handled (no XSS execution, zero `pageerror`).
- **T2-F14-3**: Opening `#leadModal` via `#stepBtn` in `index.html` and dismissing it (Escape key or close button) restores focus/scroll cleanly without leaving stuck overlays.
- **T2-F14-4**: `monetization.html#custom-work` renders with zero horizontal overflow at mobile `393x852`.
- **T2-F14-5**: `tools/keygen.js` invoked with invalid subcommand or missing required flags exits non-zero with a helpful usage message (no unhandled stack trace crash).

### `F15` — Tutorials & Deep-Links Boundaries (5 tests)
- **T2-F15-1**: Navigating to `index.html?preset=nonexistent_preset_xyz_999` degrades gracefully (loads default preset, zero JS errors, `#hudTj` and `#statTj` remain valid).
- **T2-F15-2**: Navigating to `index.html?preset=` (empty query value) degrades gracefully with zero JS errors.
- **T2-F15-3**: Navigating to `index.html?preset=%3Cscript%3Ealert(1)%3C/script%3E` (XSS attempt in query param) executes no script and produces zero `pageerror`.
- **T2-F15-4**: Every tutorial in `TUTORIALS` has a valid `https://` `youtubeUrl` and non-empty `title`, `duration`, `level`.
- **T2-F15-5**: Navigating to `index.html?preset=<passive_copper_null_preset>` displays `"no power delivery in this part"` (or passive electrical state) without errors.

### `F16` — Monetization Page & CSP / Responsive Boundaries (5 tests)
- **T2-F16-1**: Zero external network requests on `index.html` across desktop (`1280x800`) and mobile (`393x852`), including after interacting with presets, modals, and license controls.
- **T2-F16-2**: Zero external network requests on `monetization.html` across desktop (`1280x800`) and mobile (`393x852`), including after interacting with all anchor sections (`#education`, `#custom-work`, etc.).
- **T2-F16-3**: Mobile `393x852` clipping/overflow check on `index.html`: `scrollWidth <= innerWidth + 1` and key interactive controls remain within viewport width.
- **T2-F16-4**: Mobile `393x852` clipping/overflow check on `monetization.html`: `scrollWidth <= innerWidth + 1` and no horizontal scrollbar.
- **T2-F16-5**: Strict CSP check on both `index.html` and `monetization.html`: `<meta http-equiv="Content-Security-Policy">` includes `connect-src 'self'`, `object-src 'none'`, and `form-action 'self'`.

---

## 6. Tier 3: Cross-Feature Combination Scenarios (12 Workflows)

1. **T3-01 — License Upgrade Unlocks Full Pro Pipeline (`F02 + F03 + F04 + F05`)**:
   Start as Free (verify Pro features gated) → activate `DEMO_KEYS.pro` via `saveLicenseKey` → reload `index.html` → load a preset from `gpus` Pro pack → export STEP (`isWatertight: true`) and Batch ZIP (`["stl", "step", "ctm", "pdf"]`) → verify ZIP manifest and zero errors.
2. **T3-02 — Saved Projects + Comparison Report + Enhanced PDF (`F06 + F07`)**:
   Save 2 variants of a design (baseline + modified heatsink/copper weight) in `localStorage` → run `compareProjects` → export CSV & JSON → pass comparison into `generatePDFReport(..., { assumptions: true, comparison })` → verify `hasComparison: true`, `hasAssumptions: true`, and valid PDF bytes.
3. **T3-03 — SolidSay Verified + Enhanced Engineering PDF + Batch ZIP (`F02 + F09 + F07 + F05`)**:
   Activate `DEMO_KEYS.verified` → run `runVerifiedSuite(design)` → verify `verified: true` & 64-hex `digestSha256` → embed `verifiedCert` into `generatePDFReport` (`hasVerifiedCert: true`) and into `exportBatchZip` item → verify manifest records Verified metadata.
4. **T3-04 — Marketplace Pack Round-Trip into Private Enterprise Library (`F08 + F10 + F02`)**:
   Activate `DEMO_KEYS.enterprise` → validate a custom template with `validateTemplateSubmission` → export via `exportPackJson` → import via `importPackJson` → add template preset into `SolidSayEnterprise` Private Library → lock library → verify mutation is blocked → reload page and confirm persistence.
5. **T3-05 — Tutorial Deep-Link → Studio Solve → Print-on-Demand & Parts Links (`F15 + F11 + F16`)**:
   Open `monetization.html` → extract first tutorial's `index.html?preset=...` deep-link → follow it to `index.html` → verify target preset loads and solves → verify `buildPrintServiceUrl('jlc3dp', activeDesign)` and `buildPartAffiliateUrl` reflect the loaded design's dimensions/parts.
6. **T3-06 — Free 3-Project Limit → Upgrade to Pro → Save 4th Project (`F02 + F06`)**:
   As Free user, save 3 projects → attempt 4th (`limitReached: true`) → activate `DEMO_KEYS.pro` (`unlimitedProjects: true`) → save 4th project (`ok: true`) → verify all 4 persist across reload.
7. **T3-07 — Owner CLI Keygen → Browser Offline Verification → Enterprise On-Prem Config (`F02 + F10`)**:
   In Node, inspect `tools/keygen.js` round-trip (init temp keys + sign enterprise payload with custom org/seats + verify) AND verify `DEMO_KEYS.enterprise` in browser `index.html` → call `generateOnPremConfig(payload)` → verify `solidsay-onprem-config.json` contains matching org & seats.
8. **T3-08 — Passive `copper: null` Design Across All Export & Analysis Modules (`F04 + F05 + F06 + F07 + F09`)**:
   Select a `copper: null` passive preset → run `exportSTEP`, `exportBatchZip`, `compareProjects` (against an active preset), `generatePDFReport`, and `runVerifiedSuite` → verify zero crashes and zero fabricated copper/IR-drop values.
9. **T3-09 — Extreme >200 °C Model-Limit Design Across Solver, Projects, Compare & PDF (`F00 + F06 + F07`)**:
   Load the 750 W MI300X preset (triggers >200 °C model-limit flag) → verify `#hudTj` short flag & `#statTj` full flag preserved → save project → compare against a cool board → generate enhanced PDF → verify model-limit framing is preserved throughout.
10. **T3-10 — Sponsored Preset Slot → Solve → Export PDF & Print Service (`F12 + F07 + F11`)**:
    Load `getSponsoredPreset(0)` → verify `badge === "SPONSORED"` → build mesh & solve thermal/electrical → generate PDF report and JLC3DP print link → verify `SolidSayPresets.PRESETS.length` remains `50`.
11. **T3-11 — Cross-Page Navigation & Hash Anchors on Desktop & Mobile (`F16 + F13 + F14 + F15`)**:
    Start on `index.html` at `393x852` → navigate to `monetization.html` → jump to `#education` and `#custom-work` → check zero overflow & zero external requests → follow a tutorial deep-link back to `index.html?preset=...` → check zero overflow & zero errors.
12. **T3-12 — License Clear / Downgrade Re-Gates Paid Features (`F02 + F06 + F10`)**:
    Activate `DEMO_KEYS.enterprise` → verify all paid entitlements `true` → call `clearStoredLicense()` → reload `index.html` → verify entitlements revert cleanly to Free (`isPro: false`, `maxSavedProjects: 3`, `stepExport: false`, `verifiedSuite: false`).

---

## 7. Tier 4: Real-World Persona Application Scenarios (8 Complete Journeys)

Each Tier 4 test simulates a realistic end-to-end user session in Playwright (plus Node/CLI where applicable) with full console/pageerror/CSP/network-isolation checks:

1. **T4-01 — Persona 1: Free Maker (`index.html` core + Print/Parts + Free Project Limit)**:
   Lands on `index.html` (no license) → browses core 50 presets → loads a 3D-printable enclosure/heatsink → inspects Peak Tj (`#hudTj`/`#statTj`) → saves 3 design iterations to `localStorage` → hits the 3-project Free limit on the 4th → checks JLC3DP/Craftcloud "Print this" link and part affiliate link → generates a standard PDF report → clicks through to `monetization.html` to view Pro upgrade pricing.
2. **T4-02 — Persona 2: Hardware Engineer (Pro Upgrade → GPU Pack → STEP + Batch ZIP + Compare)**:
   Opens `index.html` → activates `DEMO_KEYS.pro` offline → reloads to confirm persistence → loads a preset from the Pro `gpus` pack → saves baseline + tweaked variant as projects → runs side-by-side comparison (CSV + JSON) → exports watertight ISO 10303-21 `.step` and multi-format Batch `.zip` (`stl`, `step`, `ctm`, `pdf`) → generates enhanced Engineering PDF with assumptions & comparison deltas.
3. **T4-03 — Persona 3: Thermal Lead (SolidSay Verified Calibration & Sign-Off Report)**:
   Opens `index.html` → activates `DEMO_KEYS.verified` → loads a high-power board → runs `SolidSay Verified` suite (`ThermoBench-5`, `ElectroBench-3`, 32² vs 64² grid refinement, calibration offset + derating margin) → verifies `verified: true` and 64-char SHA-256 certificate digest → generates sign-off Engineering PDF embedding the Verified certificate block and full solver assumptions.
4. **T4-04 — Persona 4: Enterprise Architect (Air-Gap On-Prem, Private Library & CLI Keygen)**:
   Verifies `tools/keygen.js` CLI can initialize an isolated keypair and sign/verify an Enterprise multi-seat license offline → in browser (`index.html`), activates `DEMO_KEYS.enterprise` → imports a company Private Preset Library JSON → locks the library so accidental edits are rejected → exports `solidsay-onprem-config.json` → opens `#airgapSdkBtn` / checks `window.SolidSayMCP` → confirms zero external network calls across the entire session.
5. **T4-05 — Persona 5: Marketplace Creator (Template Validation, 75/25 Payout & Pack Export)**:
   Designs/validates a custom heatsink template via `validateTemplateSubmission` (passes watertight mesh + thermal + electrical checks) → calculates creator revenue split via `calculateCreatorPayout` (verifies 75% creator / 25% platform cut) → exports a `SolidSay-Pack-v1` `.solidsay-pack.json` bundle → re-imports it cleanly → checks creator submission contact link on `monetization.html`.
6. **T4-06 — Persona 6: Educator (Classroom Pack, Syllabus & Education License)**:
   Navigates to `monetization.html#education` → inspects Classroom Pack and Department Pack Stripe links (`eduClassroomPack`, `eduDepartmentPack`) → reviews/downloads electronics-course lesson plan outline offline → checks instructor `mailto:` link → opens `index.html`, activates `DEMO_KEYS.education`, and verifies Education tier entitlements active offline.
7. **T4-07 — Persona 7: Consulting Client (Paid Custom Work Brief & Lead Modal)**:
   Opens `index.html`, clicks `#stepBtn` to inspect `#leadModal` → navigates to `monetization.html#custom-work` → reviews custom solver/preset/CAD integration tiers and Stripe deposit link → fills out the interactive offline project brief form → generates/downloads the `.txt` brief completely offline with zero network calls and verified `mailto:` contact link.
8. **T4-08 — Persona 8: YouTube / Tutorial Learner (Content Hub → Deep-Link → Mobile & Desktop)**:
   Opens `monetization.html` on mobile (`393x852`, zero overflow) → browses Tutorials & YouTube Hub cards → clicks a tutorial deep-link (`index.html?preset=...`) → lands in `index.html` with the exact tutorial preset loaded and solved (`#hudTj`/`#statTj` populated, zero overflow) → inspects the badged `SPONSORED` preset slot → verifies zero JS/CSP/network errors.

---

## 8. Summary Counts

| Tier | Scope | Test Count |
|---|---|---|
| Regression Guard | `node tests/run-tests.js` (51 unit tests) + 50-preset invariant | 2 |
| Tier 1 (Feature Coverage) | 16 feature areas × 5–6 happy-path tests | 80 |
| Tier 2 (Boundary & Corner Cases) | 16 feature areas × 5 boundary/negative tests | 80 |
| Tier 3 (Cross-Feature Combinations) | Pairwise & multi-feature integration workflows | 12 |
| Tier 4 (Real-World Scenarios) | 8 complete persona journeys | 8 |
| **Total E2E Test Cases** | **Full 4-Tier Matrix** | **182** |
