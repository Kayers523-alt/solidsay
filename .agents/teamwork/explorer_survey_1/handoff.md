# Step 0 Survey Handoff — SolidSay Codebase & Monetization Integration Map

**Core Summary:** SolidSay is a zero-build, zero-dependency, 100% client-side vanilla HTML/JS web app (`index.html` + 5 UMD/classic scripts + 2 vendored libs) hosted on GitHub Pages with a strict CSP (`connect-src 'self'`), 51/51 passing Node tests, and several half-wired monetization stubs (`#gateModal`, `#leadModal`, `#stepBtn`, `#airgapSdkBtn`, static Commercial Plans cards, and `window.SolidSayMCP`). All 10 monetization streams from `ORIGINAL_REQUEST.md` map cleanly onto existing UI slots, `PARTS_CATALOG`, and solver benchmarks (`runThermoBench5`, `runElectroBench3`, `ASSUMPTIONS`)—provided new Pro/Marketplace/Sponsored presets are kept **outside** `SolidSayPresets.PRESETS` (which is locked at 50 items by unit tests).

---

## 1. Observation

### 1.1 Repository File Tree & Line Counts
Verified via `find_by_name`, `list_dir`, and `wc -l`:
- **No `package.json`, no bundler, no separate `.css` files.** Static HTML/JS served directly (README.md:3 cites `https://kayers523-alt.github.io/solidsay/`).
- Root files:
  - `index.html` (873 lines, 53.9 KB) — Single-page app with all CSS inline (`index.html:30–469`), HTML structure (`471–862`), and classic `<script>` tags (`864–870`).
  - `app.js` (912 lines, 37.8 KB) — IIFE application controller (`DOMContentLoaded` → `init()`).
  - `presets.js` (1,056 lines, 68.6 KB) — UMD (`window.SolidSayPresets` / CommonJS): materials, `PARTS_CATALOG` (23 items), `FAMOUS_BOARDS` (9 items), `PRESETS` (50 items), geometry builders, manifold check, BOM estimator, `SwapHistory`.
  - `thermal-solver.js` (696 lines, 40.7 KB) — UMD (`window.SolidSayThermal` / CommonJS): 32×32 FD solver, 1D resistance network, `autoOptimizeToTarget`, `ASSUMPTIONS` (line 53), `runThermoBench5()` (line 577).
  - `electrical-solver.js` (975 lines, 41.1 KB) — UMD (`window.SolidSayElectrical` / CommonJS): 32×32 nodal DC IR-drop solver, `ELECTRICAL_ASSUMPTIONS` (line 48, exported as `ASSUMPTIONS` at line 952), `runElectroBench3()` (line 693).
  - `exporters.js` (877 lines, 33.4 KB) — UMD (`window.SolidSayExporters` / CommonJS): KiCad `.kicad_pcb` parser, watertight binary STL exporter, iOS AR Quick Look USDZ generator, CTM-JSON exporter, Gist snapshot JSON exporter, jsPDF audit report (`generatePDFReport`), and `createSolidSayMCP`.
  - `SolidSay-v25.html` (1.81 MB) — Legacy standalone single-file build (light/dark `#6366F1` indigo theme, not loaded by `index.html`).
  - `solidsay-icon.png` (349 KB) — App icon / OG image.
  - `README.md` (26 lines).
- Vendored assets (`vendor/`):
  - `vendor/three.r128.min.js` (Three.js r128, MIT)
  - `vendor/jspdf.umd.min.js` + `vendor/LICENSE.jspdf` (jsPDF UMD)
- Test suite (`tests/`):
  - `tests/run-tests.js` (12 lines), `tests/harness.js` (14 lines)
  - `tests/presets.test.js` (168 lines), `tests/thermal-solver.test.js` (179 lines), `tests/electrical.test.js` (219 lines), `tests/exporters.test.js` (136 lines)
  - Executed `node tests/run-tests.js` → **51 passed, 0 failed** (exit code 0).

### 1.2 Module Dependency Graph & Script Loading
`index.html:864–870` loads classic `<script>` tags in strict dependency order (no ES modules):
1. `vendor/three.r128.min.js` → global `THREE`
2. `vendor/jspdf.umd.min.js` → global `window.jspdf.jsPDF`
3. `presets.js` → `window.SolidSayPresets` (0 dependencies)
4. `thermal-solver.js` → `window.SolidSayThermal` (depends on `SolidSayPresets`)
5. `electrical-solver.js` → `window.SolidSayElectrical` (depends on `SolidSayPresets`, `SolidSayThermal`)
6. `exporters.js` → `window.SolidSayExporters` (depends on `SolidSayPresets`, `SolidSayThermal`, `SolidSayElectrical`, optional `window.jspdf`)
7. `app.js` → IIFE consuming all four globals (`app.js:5–8`), attaching `window.SolidSayMCP` (`app.js:903`).

### 1.3 Security / CSP Constraint
`index.html:17`:
```html
<meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self';" />
```
- `connect-src 'self'` and `script-src 'self'` enforce zero external API/CDN calls (matching the "100% On-Device / 0 Cloud Calls" promise).
- Outbound `<a href="https://buy.stripe.com/..." target="_blank" rel="noopener noreferrer">` links (Stripe Payment Links, affiliate links, GitHub Sponsors/Ko-fi, YouTube, mailto) are standard link navigations and are **permitted** by this CSP without weakening `connect-src`.

### 1.4 UI Architecture, Styling System, Panels & Modals (`index.html` & `app.js`)
- **Theme ("warm charcoal + crimson")** (`index.html:31–87`):
  - Surfaces: `--bg:#150A0D`, `--panel:#241016`, `--panel2:#1C0D12`, `--line:#41222C`
  - Ink: `--ink:#F7F2F3`, `--dim:#C9B3B9`, `--faint:#A98D94`
  - Accent (crimson/rose): `--accent:#E11D48`, `--accent-btn:#BE123C`, `--accent-btn-hover:#E11D48`, `--accent-text:#FB7185`, `--accent-text-bright:#FDA4AF`, `--accent-soft:#3A0F1B`, `--accent-soft-line:#7A2440`
  - Warning/Flag (strictly amber, never red): `--flag:#FBBF24`, `--flag-bg:#3A2203`, `--flag-line:#92400E`
  - Pass/Verified: `--ok:#34D399`; Warm: `--warm:#FB923C`
  - **Three-way red separation rule** (`index.html:43–58`): UI accent = crimson (`#E11D48` family, never raw `#E11D48` as small text); Warnings = amber (`#FBBF24` + `⚠` + text); Heatmap = untouched blue→red gradient.
- **Layout structure** (`index.html:473–783`):
  - `<header class="topbar">` (`473–483`): `.brand` ("SolidSay / v3 Power-Integrity Engine"), `.spacer`, `#localBadge` (opens `#airgapModal`), `#recordBtn` ("● Recording view").
  - `#hotBanner` (`485–488`): Amber thermal bottleneck alert + `#autoOptBtn`.
  - `.layout` (`490–775`):
    - `.stage` (left on desktop ≥900px, top on mobile): `.viewport` (`#gl` WebGL canvas), `.view-toolbar` (`#spinBtn`, `#resetCamBtn`), `.readout-strip` (5 cards: `#hudTj`, `#hudTheta`, `#hudElec`, `#hudDeltaChip`, `#hudProbeChip`), `.legend-row`.
    - `<aside class="panel">` (right 420px fixed column on desktop, full-width below on mobile):
      - `.mode-switcher` (`519–524`): 4 view-mode pills (`#viewModeTop`, `#viewModeBottom`, `#viewModeStackup`, `#viewModeCompare`).
      - `<nav class="tabs">` (`525–530`): 4 tabs (`Boards`, `Design`, `Thermal & PDN`, `Export & Plans`) wired via `[data-tab]` in `app.js:651–656`. Notice `.tabs` has `overflow-x:auto` and `.tab` uses `flex:1 0 auto` (`index.html:271–284`), so adding a 5th tab or keeping 4 tabs is CSS-safe.
      - `.tabbody` (`531–773`): 4 `<section class="tabpage">` containers (`#tab-boards`, `#tab-design`, `#tab-thermal`, `#tab-export`).
  - `<footer class="statusbar">` (`777–783`): Currently hardcoded `Status: free public demo | Revenue: $0 | Paying clients: 0 | Network calls while solving: 0 | Built on the SolidSay v25 offline engine`.
- **Modals** (`index.html:786–861`, wired via `openModal`/`closeModals` in `app.js:575–580`):
  - `#airgapModal` (`786–801`): Opened by `#localBadge` (`app.js:741`).
  - `#gateModal` (`804–815`): Freemium gate modal — **currently UNWIRED in `app.js`**.
  - `#leadModal` (`818–835`): Custom STEP/IGES request brief modal — **currently UNWIRED in `app.js`**.
  - `#stackupModal` (`837–845`): Opened by `#viewModeStackup` (`app.js:768–779`).
  - `#compareModal` (`848–861`): Variant A/B/C comparison table, opened by `#viewModeCompare` (`app.js:780–813`).

### 1.5 Existing Monetization / Export / Enterprise Hooks (Exact Locations)
| Hook | Location | Current Status |
|---|---|---|
| Export grid buttons (`.USDZ`, `.GLB`, `.STL`, `PDF`, `CTM-JSON`, `Gist`) | `index.html:726–738`, `app.js:861–900` | `.STL` (`expStl`) and `PDF` (`expPdf`) download directly without gating; `.GLB` (`expGlb`, `app.js:867–869`) is a no-op message stub; `.STL` subtitle says `Maker plan`, `PDF` subtitle says `Verified Pack`. |
| Custom STEP / IGES CTA (`#stepBtn`) | `index.html:745–749` | **Unwired** in `app.js` (no click listener). |
| Commercial Plans cards (`Free Maker $0`, `Indie $49/mo`, `Verified Report Pack $99`) | `index.html:750–770` | Static display cards only, no CTAs or Stripe links, no license key input. |
| Footer statusbar (`free public demo`, `Revenue: $0`, `Paying clients: 0`) | `index.html:777–783` | Static text; conflicts with live monetization messaging and should be updated (e.g., show active license tier + link to Monetization page). |
| Air-gap / Enterprise SDK modal (`#airgapModal`, `#airgapSdkBtn`) | `index.html:786–801`, `app.js:740–742` | Mentions `Enterprise SDK ($15k–$50k/yr)`; `#airgapSdkBtn` is **unwired** in `app.js`. |
| Freemium Gate modal (`#gateModal`, `#gateGoBtn`) | `index.html:804–815` | **Unwired** in `app.js`; says "Planned pricing — not live". |
| Lead Capture modal (`#leadModal`, `#leadName`, `#leadNeed`, `#leadGoBtn`) | `index.html:818–835` | **Unwired** in `app.js`; designed to download an offline `.txt` request brief. |
| PDF Report footer & generator | `exporters.js:656–794` (footer at `787`) | Generates real A4 PDF via `jsPDF` with thermal summary, 1D resistance stackup, 2D DC PDN screener, and local-residual verification box. Hardcodes old plan names at line 787 (`Free Maker ($0) · Indie ($49/mo) · Verified Report Pack ($99)`). |
| Enterprise MCP interface (`window.SolidSayMCP`) | `exporters.js:799–859`, `app.js:902–903` | Deterministic `get_enterprise_project`, `update_enterprise_project`, `run_thermal_gate` (tested in `tests/exporters.test.js:78–95`). |
| Parts Catalog with distributor queries | `presets.js:59–127` | 23 real parts (TIMs, heatsinks, fans, packages, copper foils) with `mfr`, `mpn`, `priceUSD`, and `distributor: { name, query }` (DigiKey, LCSC, Retail, JLCPCB/PCBWay). **Not yet surfaced in UI** except copper weight swap. |
| Verification Benchmarks & Assumptions | `thermal-solver.js:53,577`, `electrical-solver.js:48,693` | `T.ASSUMPTIONS`, `T.runThermoBench5()`, `EL.ASSUMPTIONS`, `EL.runElectroBench3()` already exist and pass tests, ready to power SolidSay Verified & PDF design assumptions. |

### 1.6 Presets, Projects & State Persistence
- **Current Design State (`S`)**: Initialized from `P.clone(P.DESIGN_DEFAULTS)` (`app.js:20`), mutated in place via `replaceStateInPlace` (`app.js:27–30`).
- **URL Hash Permalink**: `writeHash()` / `readHash()` (`app.js:458–495`) base64-encodes a compact JSON snapshot of `S` into `location.hash`.
- **`localStorage`**: Only ONE key exists today — `solidsay_state_ring_v2` (`app.js:33–41`), storing the last 10 simulation states (write-only; not currently restored on load).
- **Variant A/B/C Store**: In-memory only (`const variants = { A: null, B: null, C: null }`, `app.js:44`). Not persisted to `localStorage`, no exportable comparison report yet.
- **Presets**:
  - `P.FAMOUS_BOARDS` (9 items: 5 boards + 4 `PROTOFLOW_BOARDS`, `presets.js:340–347`) → rendered as `#boardPills` (`app.js:608–624`).
  - `P.PRESET_CATS` (7 categories) + `P.PRESETS` (50 items, `presets.js:353–417`) → rendered into `<select id="presetSelect">` with `<optgroup>`s (`app.js:627–648`).
  - `P.designFromPreset(p, base)` (`presets.js:420–439`) safely clones and sanitizes any preset object into a valid design state `S`.

---

## 2. Logic Chain

1. **Test-suite invariants constrain how presets and `app.js` can be modified:**
   - Because `tests/presets.test.js:7` asserts `eq(P.PRESETS.length, 50)` and `tests/electrical.test.js` sweeps all 50 presets (25 active, 25 passive), **new Pro preset packs, Marketplace templates, Sponsored presets, and Enterprise private presets must NOT be appended to `P.PRESETS`**. Instead, they should live in a dedicated module (e.g., `monetization.js` / `monetization-config.js`) and be rendered into separate `<optgroup>`s or UI sections in `index.html`/`app.js`, still loaded via `P.designFromPreset(...)`.
   - Because `tests/thermal-solver.test.js:156–167` statically inspects `app.js` for exactly one `tjEl.textContent` assignment (`formatPeakTjShort`) and one `#statTj` `textContent` assignment (`formatPeakTj(tj)`), any new UI code in `app.js` must avoid matching those two string patterns.
   - Because `tests/exporters.test.js:78–95` tests `E.createSolidSayMCP()` with `version: "2.0.0"`, `maxTjLimitC`, and `run_thermal_gate`, existing MCP method signatures and return shapes must remain backward-compatible.
2. **CSP and "100% On-Device / Zero Cloud" promise dictate the Stripe + Licensing architecture:**
   - `index.html:17` locks `connect-src 'self'` and `script-src 'self'`. Therefore, Stripe integration must use **Stripe Payment Links** (`<a href="https://buy.stripe.com/..." target="_blank" rel="noopener noreferrer">`) centralized in one config file (e.g., `monetization-config.js`), and Pro/Verified/Team license activation must use **100% offline license key verification** (deterministic signed/checksummed key format verified locally via Web Crypto / pure JS and persisted in `localStorage`, e.g., `solidsay_license_v1`).
3. **Existing half-wired UI hooks map directly to the 10 user requirements:**
   - **Pro Tier (Idea 1)**: Upgrade `#tab-export` ("Export & Plans") with a License Key activation box + tier badge, add Pro Preset Packs (GPUs, power electronics, LED drivers) in `#tab-boards`, add **Saved Projects** (persisted in `localStorage`) + **Comparison Report export** (enhancing `#compareModal` at `index.html:848–861`), and add **Batch Export** (ZIP via existing `E.storeZip` in `exporters.js:870`!) + **STEP Export** (AP214/AP203 parametric STEP generator or gated CAD export in `exporters.js`) gated by Pro license (with clear Free vs Pro preview/upgrade modal via `#gateModal`).
   - **Engineering PDF Reports (Idea 2)**: Enhance `E.generatePDFReport` (`exporters.js:656–794`) to include `T.ASSUMPTIONS` and `EL.ASSUMPTIONS`, optional comparison/baseline deltas, and updated licensing footer; keep 1-click button `#expPdf` with Pro/Verified gating or watermarked preview vs full Verified PDF.
   - **Preset & Template Marketplace (Idea 3)**: Add a dedicated Marketplace section/modal (accessible from `#tab-boards` and `#tab-export`) showcasing sellable enclosure/heatsink/board templates with Stripe Payment Links, creator revenue-share (70/30 or 80/20) submission CTA, and local JSON template import/preview (`P.designFromPreset`).
   - **SolidSay Verified (Idea 4)**: Add an on-device Verification Suite drawer/modal running live `T.runThermoBench5()` + `EL.runElectroBench3()`, displaying per-design PDE/KCL residuals, calibration status, and a "SolidSay Verified" badge/upgrade path for teams & enterprise (honest framing matching `README.md:15–17`).
   - **Team & Enterprise License (Idea 5)**: Wire `#airgapSdkBtn` (`index.html:797`), add a **Private Preset Library** (import/export local JSON library stored in `localStorage`, gated to Team/Enterprise or demo-able), offline bundle/installer info, and Enterprise MCP/SDK controls.
   - **Print-on-Demand & Parts Affiliate Links (Idea 6)**: Add a "Fabricate & Buy Parts" card in `#tab-export` (and/or `#tab-design`) with **"Print this"** buttons (JLC3DP, Craftcloud — downloading STL + opening service link) and dynamic **Heatsink / TIM / Fan / PCB purchase links** driven directly by `P.PARTS_CATALOG` (`presets.js:59–127`) with centralized affiliate query params in `monetization-config.js`.
   - **Sponsored Preset Slot (Idea 7 in-app)**: Add a clearly labeled **"Sponsored Preset"** slot in `#tab-boards` (above or beside Famous Hardware / Preset Library) with sponsor badge, component maker attribution, 1-tap load, and "Sponsor this slot" link to the Monetization page.
   - **Dedicated Monetization Page (`monetization.html`) (Ideas 7, 8, 9, 10 + full pricing overview)**: Add a standalone `monetization.html` sharing the exact same warm-charcoal + crimson CSS theme (`--bg:#150A0D`, `--accent:#E11D48`) and strict CSP, linked from `.topbar` (a clean nav link/button), `#tab-export`, and `.statusbar`. Covers:
     - Full pricing matrix (Free Core, Pro, SolidSay Verified, Team/Enterprise) with Stripe Payment Links
     - Preset Marketplace & Creator 20–30% rev-share submission
     - Sponsorships & Donations (GitHub Sponsors, Ko-fi, Sponsored Preset slot inquiry)
     - Education Licenses (classroom packs & lesson plans for electronics courses)
     - Paid Custom Work (custom solver, preset, or CAD/EDA integration)
     - Content Hub (tutorials & YouTube video links tied to specific SolidSay presets via `#` permalinks)
     - Wire `#leadModal` / `#stepBtn` for offline request-brief generation + contact links (`mailto:` / configurable URLs).

---

## 3. Caveats

- `SolidSay-v25.html` (1.81 MB) was only header-inspected (`head -n 25`) because `index.html` does not reference it and `index.html:782` only mentions it historically; assume it is an archived legacy artifact and do not modify it.
- `#promptBuildBtn` (`index.html:545`) and `#expGlb` (`app.js:867`) were observed to be unwired/stubbed in the existing repo; fixing them is out of scope unless needed for monetization, though worth noting so we don't assume they work.
- No live Stripe account keys exist in the repo; all Stripe Payment Links, affiliate IDs, GitHub Sponsors/Ko-fi URLs, YouTube links, and contact emails must live in a single well-documented config file with clearly marked placeholder URLs ready for the user to swap in.

---

## 4. Conclusion

The SolidSay codebase is cleanly modularized (UMD scripts, zero bundler, 51 passing Node tests) and well-suited for adding all 10 monetization streams without breaking its offline/air-gapped architecture.

**Recommended Architecture & Integration Boundaries:**
1. Create **`monetization-config.js`** (UMD, loaded before `app.js`): single source of truth for all Stripe Payment Links, affiliate partner URLs (JLC3DP, Craftcloud, DigiKey, LCSC), GitHub Sponsors / Ko-fi, YouTube tutorials, Education/Custom-Work/Sponsor contact links, and pricing copy.
2. Create **`monetization.js`** (UMD, loaded after `exporters.js` and before `app.js`): offline license key verifier & tier manager (`localStorage`), Pro preset packs (GPUs, power electronics, LED drivers), Marketplace template catalog + JSON import/export, Sponsored preset slot data, Private Team preset library (`localStorage`), Saved Projects store (`localStorage`), and SolidSay Verified runner (`runThermoBench5` + `runElectroBench3`).
3. Extend **`exporters.js`**: add **STEP (AP214)** parametric exporter, **Batch Export** (ZIP bundle of STL + CTM-JSON + PDF + README via existing `storeZip`), **Comparison Report** export (HTML/PDF/JSON for Variants A/B/C), and include `T.ASSUMPTIONS` + `EL.ASSUMPTIONS` in `generatePDFReport` (and update PDF footer pricing text at line 787).
4. Wire **`index.html` + `app.js`**:
   - Topbar: add a compact "Pricing & Pro" / "Monetization" link to `monetization.html` + license tier pill.
   - `#tab-boards`: add Sponsored Preset card, Pro Preset Packs & Marketplace browser, Saved Projects manager, and Team Private Library.
   - `#tab-export`: wire `#gateModal`, `#leadModal`, `#stepBtn`, `#airgapSdkBtn`; add License Key activation UI, Pro Batch/STEP export buttons, Print-on-Demand ("Print this" JLC3DP / Craftcloud) & Parts Affiliate links (from `P.PARTS_CATALOG`), SolidSay Verified modal trigger, and updated Stripe-backed Plan cards.
   - `#compareModal`: add "Export Comparison Report" button + persist variants to `localStorage`.
   - `.statusbar`: replace `$0 revenue / 0 paying clients` with live tier indicator + link to `monetization.html`.
5. Create **`monetization.html`**: standalone page matching SolidSay's warm-charcoal + crimson design system and CSP, hosting full pricing/Stripe links, Custom Work, Education Licenses, Content/Tutorials, Sponsorships/Donations, and back-navigation to `index.html`.
6. Preserve all 51 existing tests (`P.PRESETS.length === 50`, `app.js` `#hudTj`/`#statTj` assertions, `SolidSayMCP` schema) and add unit tests in `tests/` for the new monetization/license/exporter logic.

---

## 5. Verification Method

To independently verify every finding in this report:
1. Run the existing test suite:
   ```bash
   cd /home/antigravity/Kayers523-alt/solidsay && node tests/run-tests.js
   ```
   Expected: `51 passed, 0 failed`, exit code `0`.
2. Inspect key files and line numbers cited above:
   - CSP & CSS theme tokens: `index.html:17`, `index.html:30–87`
   - Script load order: `index.html:864–870`
   - Existing monetization/export/modal markup: `index.html:723–861`
   - Storage & event wiring: `app.js:33–45`, `app.js:458–495`, `app.js:604–908`
   - `PARTS_CATALOG` & `PRESETS`: `presets.js:59–127`, `presets.js:340–439`
   - `generatePDFReport` & `createSolidSayMCP`: `exporters.js:656–875`
   - Test locks: `tests/presets.test.js:6–9`, `tests/thermal-solver.test.js:156–167`, `tests/exporters.test.js:78–95`
3. Invalidation conditions: Any commit modifying `index.html`, `app.js`, `presets.js`, `exporters.js`, or `tests/*.test.js` after this survey may shift line numbers or add/remove hooks.
