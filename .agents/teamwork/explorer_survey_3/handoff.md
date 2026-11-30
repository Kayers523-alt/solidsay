# Step 0 Survey Handoff — Build, Runtime, Testing & Commercial Integration Surfaces

**Core Summary:** SolidSay is a zero-build, pure static vanilla JS/HTML studio hosted on GitHub Pages with a strict offline CSP (`connect-src 'self'`, `form-action 'self'`). Unit tests run in ~1s via `node tests/run-tests.js` (51/51 passing), and E2E browser tests can run via Python Playwright + `/usr/bin/google-chrome` against `python3 -m http.server`. All 10 monetization ideas from `ORIGINAL_REQUEST.md` map cleanly to a centralized UMD Stripe Payment Links config, in-app features (Pro/Offline License, PDF Reports, Marketplace, Verified, Enterprise, Print-on-Demand & Parts Affiliates, Sponsored Preset slot), and a dedicated `monetization.html` page (Custom Work, Education, Content, Sponsorships/Donations, Pricing overview).

---

## 1. Observation

### 1.1 Repository Structure, Build & Git State
- **No `package.json`, no bundler, no CI workflows, no linter configs** in `/home/antigravity/Kayers523-alt/solidsay/` (`ls -la` confirmed only `.git`, `.agents`, `README.md`, `SolidSay-v25.html`, `index.html`, `app.js`, `presets.js`, `thermal-solver.js`, `electrical-solver.js`, `exporters.js`, `solidsay-icon.png`, `tests/`, `vendor/`).
- **Vendored libraries** (`vendor/`): `vendor/three.r128.min.js`, `vendor/jspdf.umd.min.js`, `vendor/LICENSE.jspdf`.
- **Script loading** (`index.html:864-870`): Classic `<script src="...">` tags in exact dependency order:
  1. `vendor/three.r128.min.js`
  2. `vendor/jspdf.umd.min.js`
  3. `presets.js` (UMD: `module.exports` in Node, `window.SolidSayPresets` in browser — `presets.js:15-19`)
  4. `thermal-solver.js`
  5. `electrical-solver.js`
  6. `exporters.js`
  7. `app.js`
- **Deployment** (`README.md:3`, `index.html:9`): GitHub Pages at `https://kayers523-alt.github.io/solidsay/`.
- **Git state**: Branch `main` tracking `origin/main`, latest commit `a1755f4 feat(ui): red theme + layout redesign (critic GO Nov 15)`. Clean working tree except untracked `.agents/`.

### 1.2 Runtime & Testing Environment
| Tool / Runtime | Path / Version | Verified Command & Result |
|---|---|---|
| Node.js | `v22.23.5` (`npm 12.2.2`) | `node tests/run-tests.js` → **`51 passed, 0 failed`** |
| Python | `Python 3.12.16` | `python3 -m http.server` available for static serving |
| Python Playwright | `/opt/pyenv/versions/3.12.16/lib/python3.12/site-packages/playwright/__init__.py` | Verified headless launch with `/usr/bin/google-chrome` (`Playwright+Chrome OK: OK`) |
| Google Chrome | `/usr/bin/google-chrome` (`158.0.8127.36`) | Headless `--no-sandbox` works; note `~/.cache/ms-playwright` is absent so pass `executable_path='/usr/bin/google-chrome'` |
| Global npm tools | `eslint@10.15.0`, `prettier@3.10.1`, `jest@30.5.2`, `mocha@12.0.3` | Installed globally under `/opt/nvm/versions/node/v22.23.5/lib` |

- **Existing unit test runner** (`tests/run-tests.js:1-12`, `tests/harness.js:1-15`): Zero-dependency Node script that auto-discovers and runs every `*.test.js` in `tests/` alphabetically. Exits `1` on any failure.
- **Critical existing test invariants**:
  - `tests/presets.test.js:7`: `eq(P.PRESETS.length, 50);`
  - `tests/presets.test.js:8`: `eq(P.PRESETS.filter(p => p.cat === 6).length, 4);`
  - `tests/electrical.test.js:167`: sweeps all 50 presets asserting 25 active (`<3%` KCL residual) and 25 passive (`copper: null`).
  - `tests/exporters.test.js:71-76`: verifies `E.generatePDFReport(d, res)` returns `pdfBlob || pdfArrayBuffer`.

### 1.3 CSP, Offline & Design System Constraints
- **Strict CSP** (`index.html:17`):
  ```html
  <meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self';" />
  ```
- **Offline / Zero-Cloud Promise** (`README.md:13`, `index.html:28-29`, `index.html:480`, `index.html:769`, `index.html:781`, `index.html:788-794`): Zero external scripts, zero fonts CDN, zero `fetch()`/`XHR`, zero analytics.
- **Design System** (`index.html:31-87`): Warm charcoal + crimson dark theme (`--bg:#150A0D`, `--panel:#241016`, `--panel2:#1C0D12`, `--line:#41222C`, `--ink:#F7F2F3`, `--dim:#C9B3B9`, `--faint:#A98D94`, `--accent:#E11D48`, `--accent-btn:#BE123C`, `--accent-btn-hover:#E11D48`, `--accent-text:#FB7185`, `--accent-text-bright:#FDA4AF`, `--accent-soft:#3A0F1B`, `--accent-soft-line:#7A2440`, `--flag:#FBBF24`, `--ok:#34D399`). System UI + monospace font stacks.
  - **Accessibility / Color Rule** (`index.html:43-58`, `index.html:66-70`): Never use raw `#E11D48` for small text (use `--accent-text` / `--accent-text-bright`); reserve amber `--flag` strictly for warnings/flags + icon + words, never for buttons/links.

### 1.4 Existing Commercial / Monetization Touchpoints
- **Export & Plans tab** (`index.html:723-771`):
  - Export buttons: `#expUsdz`, `#expUsdzDl`, `#expGlb`, `#expStl` ("Production mesh · Maker plan"), `#expPdf` ("Thermal audit PDF · Verified Pack"), `#expCtm`, `#expGist`.
  - Custom STEP/IGES button: `#stepBtn` (`index.html:748`) — **currently has NO click listener in `app.js`**.
  - Static plan cards (`index.html:751-770`): Free Maker ($0), Indie ($49/mo), Verified Report Pack ($99 one-time) — no checkout links or license key entry.
- **Modals in `index.html`**:
  - `#airgapModal` (`index.html:786-801`): Wired to `#localBadge` (`app.js:740-742`). Mentions Enterprise SDK ($15k–$50k/yr) and has `#airgapSdkBtn` (`index.html:797`) — **currently has NO click listener in `app.js`**.
  - `#gateModal` (`index.html:804-815`) with `#gateGoBtn`: Says "Payments are not turned on... $0 revenue, 0 paying clients" — **currently orphaned (NO listener in `app.js`)**.
  - `#leadModal` (`index.html:818-835`) with `#leadGoBtn`: Offline `.txt` request brief generator — **currently orphaned (NO listener in `app.js`)**.
- **Footer statusbar** (`index.html:777-783`): Displays `Status: free public demo | Revenue: $0 | Paying clients: 0 | Network calls while solving: 0`.
- **PDF footer** (`exporters.js:787`): Hardcodes `"SolidSay v3 · Commercial Licensing: Free Maker ($0) · Indie ($49/mo) · Verified Report Pack ($99)"`.
- **Parts catalog** (`presets.js:59-127`): `PARTS_CATALOG` has 24 items (TIMs, heatsinks, fans, packages, copper weights) with `mfr`, `mpn`, `priceUSD`, and `distributor: { name, query }` (DigiKey, LCSC, Retail, JLCPCB/PCBWay) — ideal foundation for contextual parts affiliate links!
- **Persistence** (`app.js:39`, `app.js:470-472`): Already uses `localStorage` (`STATE_HISTORY_KEY`) and URL hash state, so storing offline license keys / saved projects in `localStorage` fits existing patterns.

---

## 2. Logic Chain

1. **CSP & Offline Compatibility → Stripe Payment Links Architecture**:
   - Because `index.html:17` sets `script-src 'self' ...`, `connect-src 'self'`, and `form-action 'self'`, embedding Stripe.js or calling Stripe APIs directly would violate CSP and break the core "0 Cloud Calls / 100% On-Device" guarantee (`index.html:480`).
   - Standard `<a href="https://buy.stripe.com/..." target="_blank" rel="noopener noreferrer">` Stripe Payment Links are pure user-initiated navigation links. They make zero background requests, require no CSP relaxation, and work identically on GitHub Pages.
   - Similarly, custom work / education inquiry flows must avoid `<form action="https://...">` (blocked by `form-action 'self'`) and instead use `mailto:` links + client-side downloadable `.txt` brief generation (upgrading the existing `#leadModal` pattern) or outbound links to GitHub Discussions/Issues.

2. **Existing Test Invariant → Separate Catalogs for Paid / Sponsored Presets**:
   - `tests/presets.test.js:7` strictly asserts `P.PRESETS.length === 50` and `tests/electrical.test.js:167` sweeps those 50 presets.
   - Keeping `P.PRESETS` untouched (50 free core presets) and placing Pro Preset Packs, Marketplace Templates, and Sponsored Presets in a separate UMD module preserves 100% backward compatibility with all 51 existing tests while cleanly separating free core from commercial add-ons.

3. **Inventory & Placement Mapping of All 10 Monetization Ideas** (from `ORIGINAL_REQUEST.md:14-23` + user selections at `ORIGINAL_REQUEST.md:3-5, 33-34`):

| # | Idea (from `ORIGINAL_REQUEST.md`) | Primary Home | Cross-Link / Secondary Touchpoint | Stripe / External Integration |
|---|---|---|---|---|
| **1** | **Pro tier** (one-time license or subscription: extra preset packs for GPUs/power electronics/LED drivers, batch export, STEP export, saved projects, comparison reports, **offline license key verification**) | **In-App** (`index.html`: Export & Plans tab, Saved Projects, Batch/STEP export, Pro Preset Packs, Offline License Key modal/panel) | `monetization.html` Pricing section links back to `index.html#plans` + Stripe Payment Links | `STRIPE_LINKS.proMonthly`, `STRIPE_LINKS.proLifetime`, `STRIPE_LINKS.presetPackGpu`, `STRIPE_LINKS.presetPackPower`, `STRIPE_LINKS.presetPackLed` |
| **2** | **Engineering PDF reports** (one-click reports with thermal & IR-drop results, design assumptions, comparison diff) | **In-App** (`exporters.js` `generatePDFReport` + `index.html` `#expPdf`) | `monetization.html` Pricing card (Verified Report Pack / Pro) | `STRIPE_LINKS.verifiedReportPack` (plus unlocked via Pro/Verified offline key) |
| **3** | **Premium preset & template marketplace** (sell enclosure/heatsink/board templates + 20–30% creator revenue share) | **In-App** (Marketplace section/drawer in Boards or Export tab with template preview & load/unlock) | `monetization.html` Marketplace & Creator Submission section ("Sell your templates — 75% creator / 25% SolidSay split") | `STRIPE_LINKS.marketplace_*` per template + creator submission `mailto:` / link |
| **4** | **Validated-accuracy upgrade ("SolidSay Verified")** (calibrated/verified framing, formal verification report/badge for team & enterprise) | **In-App** (Verified status badge, Verified PDF framing, calibration/residual disclosure in Export & Plans) | `monetization.html` SolidSay Verified & Team/Enterprise tier comparison | `STRIPE_LINKS.verifiedAddon` / `STRIPE_LINKS.verifiedReportPack` |
| **5** | **Team & enterprise license** (offline installer, on-prem use, private preset library, `window.SolidSayMCP` SDK) | **In-App** (`#airgapModal` → `#airgapSdkBtn` wired; Team/Enterprise plan card + Private Preset Library JSON import/export) | `monetization.html` Team & Enterprise section (seat packs + inquiry brief) | `STRIPE_LINKS.team5Seats`, `STRIPE_LINKS.enterpriseDeposit` + inquiry `mailto:` / `.txt` brief |
| **6** | **Print-on-demand & parts affiliate links** ("Print this" for JLC3DP, Craftcloud + contextual heatsink/thermal-pad purchase links) | **In-App** (Export tab "Manufacture & Order Parts" panel: contextual JLC3DP & Craftcloud buttons using active `W×D×H`, material & STL export prompt + contextual DigiKey/LCSC/Retail links derived from `P.PARTS_CATALOG` & active TIM/heatsink/copper) | `monetization.html` Partner/Affiliate disclosure note | `PARTNER_LINKS.jlc3dp`, `PARTNER_LINKS.craftcloud`, `PARTNER_LINKS.digikey`, `PARTNER_LINKS.lcsc` in central config |
| **7** | **Sponsorships & donations** (GitHub Sponsors, Ko-fi + in-app "Sponsored preset" slot for component makers) | **Both**: In-App **"Sponsored Preset" slot** in Boards tab (clearly labeled `SPONSORED`, loads a real component-maker preset, plus subtle "Sponsor SolidSay" link); full **Sponsorships & Donations** section on `monetization.html` | Top bar / Export tab link to `monetization.html#sponsors` | `STRIPE_LINKS.donationOneTime`, `STRIPE_LINKS.sponsorSlot`, `EXTERNAL_LINKS.githubSponsors`, `EXTERNAL_LINKS.kofi` |
| **8** | **Education licenses** (classroom packs, lesson plans for electronics courses) | **Dedicated `monetization.html#education`** (classroom pack pricing, downloadable syllabus/lesson-plan outlines, instructor contact/brief) | Link from `index.html` Plans tab & header/footer nav | `STRIPE_LINKS.eduClassroomPack`, `STRIPE_LINKS.eduDepartmentPack` + `mailto:` |
| **9** | **Paid custom work** (custom solver, preset, or integration jobs for companies) | **Dedicated `monetization.html#custom-work`** (service tiers: custom preset, custom solver module, CAD/EDA integration, interactive offline inquiry brief builder + `mailto:`) | Wired from `#stepBtn` & `#airgapSdkBtn` in `index.html` to `#leadModal` and `monetization.html#custom-work` | `STRIPE_LINKS.customWorkDeposit` + `mailto:` / `.txt` brief download |
| **10** | **Content** (tutorials & YouTube videos linked to the tool) | **Dedicated `monetization.html#content`** (structured tutorial cards & YouTube walkthroughs, each with a deep-link button like `index.html#<encodedState>` or `?preset=...` that opens the exact design in the studio!) | Link from `index.html` header/footer nav (`monetization.html#content`) | `EXTERNAL_LINKS.youtubeChannel`, tutorial deep-links into `index.html` |

4. **Centralized Config File Architecture**:
   - Create a single, clean UMD file (e.g., `monetization-config.js` or `stripe-config.js`, loaded right before `exporters.js` / `app.js` in `index.html` and also loaded in `monetization.html`) containing:
     - `STRIPE_LINKS`: every SKU (`proMonthly`, `proLifetime`, `verifiedReportPack`, `verifiedAddon`, `presetPackGpu`, `presetPackPower`, `presetPackLed`, `marketplaceTemplates`, `team5Seats`, `enterpriseLicense`, `eduClassroomPack`, `eduDepartmentPack`, `customWorkDeposit`, `sponsorSlot`, `donationOneTime`) with placeholder `https://buy.stripe.com/REPLACE_WITH_...` URLs, price display, billing cadence, and clear comments so the owner can swap live Stripe Payment Links in one place.
     - `PARTNER_LINKS`: JLC3DP, Craftcloud, DigiKey, LCSC affiliate/referral base URLs + query builders.
     - `EXTERNAL_LINKS`: GitHub Sponsors, Ko-fi, YouTube channel, Contact email (`mailto:`), GitHub repo/issues.
     - Helper functions (e.g., `isConfiguredStripeUrl(url)`, `buildPartAffiliateUrl(part)`, `buildPrintServiceUrl(service, design)`) testable in Node via `tests/`.

5. **Navigation & Cross-Linking (`index.html` ↔ `monetization.html`)**:
   - `index.html` topbar (`.topbar`) and Export & Plans tab should include a clear link to `monetization.html` (e.g., `Pricing & Services` / `Monetization`), respecting the tight 393px mobile header layout (`index.html:100-132`, where row 1 is `brand | actions` and row 2 is `.badge-local`).
   - `monetization.html` must reuse the exact same warm-charcoal + crimson CSS custom properties (`index.html:61-87`), strict CSP meta tag (`index.html:17`), favicon (`solidsay-icon.png`), and provide a sticky topbar with a prominent **"← Back to Studio"** link to `index.html`, plus section anchor links (`#pricing`, `#custom-work`, `#education`, `#content`, `#sponsors`).

---

## 3. Caveats

- **Live Stripe / Affiliate / Contact URLs**: No real Stripe Payment Links, affiliate IDs, YouTube video IDs, Ko-fi handle, or contact email exist in the repo yet. All external URLs must be cleanly parameterized in the single centralized config file with explicit placeholder markers and a clear UX notice/handling if a placeholder URL is clicked (or clean fallback so nothing silently 404s without context).
- **Mobile 393px Header Regression Risk**: Git history (`76c87d8`, `a1755f4`) shows careful layout engineering for 393px mobile viewports. Adding a `Pricing / Services` link to `.topbar` must be tested at both 393×852 and 1280×800 in Playwright to ensure zero overflow or badge clipping.
- **Playwright Browser Binary**: `~/.cache/ms-playwright` is not installed; any Playwright E2E script MUST pass `executable_path="/usr/bin/google-chrome"` (verified working).
- **Existing `#expGlb` stub**: Observed at `app.js:867-869` that `#expGlb` only updates `#exportMsg` without triggering a download; noted for awareness, outside monetization scope unless touched.
- **`SolidSay-v25.html`**: Legacy 1.8 MB single-file archive in repo root; do not modify it unless explicitly requested.

---

## 4. Conclusion

The codebase is ideally suited for a clean, zero-dependency, CSP-compliant monetization architecture:
1. **Centralized Config (`stripe-config.js` / `monetization-config.js`)**: UMD module holding all Stripe Payment Links (all 10 ideas' SKUs), affiliate/POD link builders, and sponsorship/contact/YouTube URLs in one swap-ready file.
2. **In-App Features (`index.html`, `app.js`, `exporters.js`, + new UMD module(s))**: Keep the 50 core presets in `presets.js` intact (preserving all 51 unit tests); add offline license key verification, Pro preset packs, Marketplace templates, Sponsored preset slot, contextual Print-on-Demand (JLC3DP/Craftcloud) & Parts Affiliate links (leveraging `P.PARTS_CATALOG`), enhanced Engineering PDF & Batch/STEP export, Saved Projects + Comparison reports, Private Preset Library (Team/Enterprise), and wire the currently orphaned `#stepBtn`, `#airgapSdkBtn`, `#gateModal`, and `#leadModal`.
3. **Dedicated Monetization Page (`monetization.html`)**: Matching warm-charcoal/crimson design system + strict CSP, hosting Pricing overview (Stripe Payment Links), Paid Custom Work (with offline inquiry brief generator + `mailto:`), Education Licenses (classroom packs + lesson plans), Content (tutorials & YouTube links with studio deep-links), Sponsorships & Donations (GitHub Sponsors, Ko-fi, Sponsored Preset inquiry), and seamless navigation back to `index.html`.
4. **Testing Strategy**:
   - Unit tests: Add `tests/monetization.test.js` (auto-discovered by `node tests/run-tests.js`) covering config schema, offline license key generation/verification, Pro/Marketplace/Sponsored presets watertightness & solver compatibility, contextual affiliate/POD URL generation, and enhanced PDF/STEP/batch exports.
   - E2E tests: Serve with `python3 -m http.server` and run Python Playwright with `executable_path="/usr/bin/google-chrome"` at desktop (1280×800) and mobile (393×852) viewports, asserting zero console errors, zero CSP violations, zero network calls during solve, and working cross-navigation between `index.html` and `monetization.html`.

---

## 5. Verification Method

Run these commands from `/home/antigravity/Kayers523-alt/solidsay`:

1. **Verify existing unit tests (baseline 51/51)**:
   ```bash
   node tests/run-tests.js
   ```
2. **Verify headless Playwright + Chrome E2E capability**:
   ```bash
   python3 -c "from playwright.sync_api import sync_playwright
   with sync_playwright() as p:
       b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
       page = b.new_page()
       page.set_content('<h1>OK</h1>')
       assert page.locator('h1').text_content() == 'OK'
       b.close()
   print('E2E ready')"
   ```
3. **Inspect key referenced files**:
   - CSP & theme tokens: `index.html:17`, `index.html:61-87`
   - Existing commercial UI & orphaned modals: `index.html:723-835`, `app.js:740-904`
   - Preset count test invariant: `tests/presets.test.js:7`, `tests/electrical.test.js:167`
   - Parts catalog for affiliate links: `presets.js:59-127`
   - PDF licensing footer: `exporters.js:787`
4. **Invalidation conditions**: If `package.json` or a bundler is added later, or if CSP in `index.html:17` is relaxed, the build/CSP sections of this survey should be re-evaluated.
