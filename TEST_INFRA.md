# SolidSay Monetization — Independent E2E Test Infrastructure (`TEST_INFRA.md`)

## 1. Test Philosophy
This End-to-End (E2E) test suite is **requirement-driven** and **opaque-box**, derived strictly from `ORIGINAL_REQUEST.md` and `PROJECT.md` (§ Architecture, § Feature Inventory, § Interface Contracts) without inspecting or coupling to internal implementation details of Milestones M1–M4.

Core testing principles:
- **Contract-First Verification**: Tests assert exact public contracts specified in `PROJECT.md` — UMD globals (`window.SolidSay*`), CommonJS `require(...)` exports, `localStorage` keys (`solidsay_license_v1`, `solidsay_projects_v1`, `solidsay_private_library_v1`), CLI behavior (`tools/keygen.js`), and observable browser DOM/download/navigation behaviors.
- **Resilient UI Locators**: Only contractually preserved existing IDs (`#hudTj`, `#statTj`, `#presetSelect`, `#presetApplyBtn`, `#stepBtn`, `#airgapSdkBtn`, `#leadModal`) are referenced by ID. Newly built UI surfaces are verified through accessible roles, semantic attributes (`href`, `target`, `rel`, `meta[http-equiv='Content-Security-Policy']`), visible text, and URL patterns.
- **Strict Offline / Zero-Cloud Invariant**: Every Playwright browser test enforces:
  - Zero uncaught JS exceptions (`pageerror`).
  - Zero `console.error` messages (including CSP violations; benign Chromium WebGL `ReadPixels` performance warnings are ignored).
  - Zero `securitypolicyviolation` DOM events.
  - Zero outbound external network requests during page load and in-app actions (every `request.url` must originate from `http://127.0.0.1:<port>`, `data:`, or `blob:`).
- **Responsive Design Verification**: Desktop (`1280x800`) and mobile (`393x852`) viewports are checked for zero horizontal overflow (`scrollWidth <= innerWidth + 1`) and usable interactive layout.
- **Non-Interference with Existing Unit Tests**: All E2E files reside in `tests/e2e/`, completely isolated from `node tests/run-tests.js` (which scans only top-level `tests/*.test.js`).

---

## 2. Feature Inventory Coverage Map
All 16 features from `PROJECT.md § Feature Inventory` plus the existing 51-test regression guard are mapped across Tiers 1–4:

| Area ID | Feature (from `PROJECT.md`) | Tier 1 (Happy Path) | Tier 2 (Boundaries) | Tier 3 (Combinations) | Tier 4 (Scenarios) |
|---|---|---|---|---|---|
| `F00` | Existing 51-Test Regression Guard & 50-Preset Invariant | 2 | — | T3-09 | T4-01 |
| `F01` | Centralized Stripe Payment Links Config (`monetization-config.js`) | 5 | 5 | T3-01, T3-05 | T4-01, T4-06, T4-07 |
| `F02` | Offline License Key Verification & Entitlements (`license.js`, `tools/keygen.js`) | 6 | 5 | T3-01, T3-03, T3-04, T3-06, T3-07, T3-12 | T4-02, T4-03, T4-04, T4-06 |
| `F03` | Extra Preset Packs — Pro (`preset-packs.js`) | 5 | 5 | T3-01 | T4-02 |
| `F04` | Genuine STEP Export ISO 10303-21 (`exporters.js`) | 5 | 5 | T3-01, T3-08 | T4-02 |
| `F05` | Batch Export ZIP (`exporters.js`) | 5 | 5 | T3-01, T3-03, T3-08 | T4-02 |
| `F06` | Saved Projects & Comparison Reports (`projects.js`) | 5 | 5 | T3-02, T3-06, T3-08, T3-09, T3-12 | T4-01, T4-02 |
| `F07` | One-Click Engineering PDF Reports (`exporters.js`) | 5 | 5 | T3-02, T3-03, T3-08, T3-09, T3-10 | T4-01, T4-02, T4-03 |
| `F08` | Premium Preset & Template Marketplace (`marketplace.js`) | 5 | 5 | T3-04 | T4-05 |
| `F09` | Validated-Accuracy Upgrade — SolidSay Verified (`verified.js`) | 5 | 5 | T3-03, T3-08 | T4-03 |
| `F10` | Team & Enterprise License Features (`enterprise.js`) | 5 | 5 | T3-04, T3-07, T3-12 | T4-04 |
| `F11` | Print-on-Demand & Parts Affiliate Links | 5 | 5 | T3-05, T3-10 | T4-01 |
| `F12` | Sponsorships, Donations & Sponsored Preset Slot | 5 | 5 | T3-10 | T4-08 |
| `F13` | Education Licenses (`monetization.html#education`) | 5 | 5 | T3-11 | T4-06 |
| `F14` | Paid Custom Work (`monetization.html#custom-work`, `#leadModal`) | 5 | 5 | T3-11 | T4-07 |
| `F15` | Content: Tutorials & YouTube Hub (`index.html?preset=...`) | 5 | 5 | T3-05, T3-11 | T4-08 |
| `F16` | Dedicated Monetization Page & Navigation (`monetization.html`) | 5 | 5 | T3-05, T3-11 | T4-01, T4-06, T4-07, T4-08 |

---

## 3. Test Architecture

### Runtime Requirements
- **Python**: Python 3.12+ with `playwright.sync_api` (no `pytest` dependency; standalone stdlib runner).
- **Browser**: `/usr/bin/google-chrome` launched with `headless=True` and `args=["--no-sandbox"]` (mandatory because `~/.cache/ms-playwright` is not installed).
- **Node.js**: Node v22+ (with built-in `crypto.subtle`) for CommonJS UMD module checks, `tools/keygen.js` CLI checks, and `node tests/run-tests.js` regression guard.
- **Static HTTP Server**: In-process `http.server.ThreadingHTTPServer(("127.0.0.1", 0), ...)` bound to an ephemeral port in a daemon thread serving `/home/antigravity/Kayers523-alt/solidsay`, cleanly torn down in `try/finally`. (`127.0.0.1` is a Secure Context so `crypto.subtle` is available in Chromium.)

### Directory Layout
```text
tests/e2e/
├── run_e2e.py              # CLI runner supporting --tier 1|2|3|4|all, --list, --filter, --json-report
├── helpers.py              # StaticRepoServer, Playwright browser/guard factory, Node eval/CLI helpers, overflow checks
├── tier1_features.py       # Tier 1: Regression guard (2) + 16 feature areas × 5–6 happy-path tests (83 tests)
├── tier2_boundaries.py     # Tier 2: 16 feature areas × 5 boundary/corner/negative tests (80 tests)
├── tier3_combinations.py   # Tier 3: 12 cross-feature pairwise & multi-feature integration workflows
└── tier4_scenarios.py      # Tier 4: 8 complete real-world persona end-to-end journeys
```

### Runner CLI & Pass/Fail Semantics
```bash
# Discover all tests without running them
python3 tests/e2e/run_e2e.py --list

# Run individual tiers sequentially (recommended for Final Milestone gating)
python3 tests/e2e/run_e2e.py --tier 1
python3 tests/e2e/run_e2e.py --tier 2
python3 tests/e2e/run_e2e.py --tier 3
python3 tests/e2e/run_e2e.py --tier 4

# Run all 4 tiers (default)
python3 tests/e2e/run_e2e.py --tier all

# Optional substring filter for focused debugging
python3 tests/e2e/run_e2e.py --tier 1 --filter T1-F02
```

- **Exit code `0`**: Every executed test in the requested tier(s) passed with zero harness errors.
- **Exit code `1`**: One or more test assertions failed (each failure reports test ID, tier, concise failure reason, and duration).
- **Exit code `2`**: Harness/CLI usage error (e.g., invalid `--tier` argument or browser launch failure).
- **Clean failure on unbuilt features**: When run while implementation milestones are still in progress, tests targeting unbuilt modules/UI fail cleanly with descriptive assertion messages rather than crashing the runner or leaking server/browser processes.

---

## 4. Real-World Application Scenarios (Tier 4)
1. **T4-01 — Free Maker**: Browses core 50 presets, loads a 3D-printable design, checks Peak Tj (`#hudTj`/`#statTj`), saves 3 projects, hits Free 3-project limit on 4th, inspects JLC3DP/Craftcloud & parts affiliate links, exports standard PDF, and navigates to `monetization.html`.
2. **T4-02 — Hardware Engineer**: Activates `DEMO_KEYS.pro` offline, reloads to confirm persistence, loads a Pro GPU pack preset, saves baseline + variant, runs side-by-side comparison (CSV/JSON), exports watertight `.step` + Batch `.zip`, and generates enhanced Engineering PDF.
3. **T4-03 — Thermal Lead**: Activates `DEMO_KEYS.verified`, runs `SolidSay Verified` suite (`ThermoBench-5`, `ElectroBench-3`, 32² vs 64² grid refinement, calibration offset + derating margin), validates 64-hex SHA-256 certificate digest, and embeds Verified block in Engineering PDF.
4. **T4-04 — Enterprise Architect**: Verifies `tools/keygen.js` offline keypair init + sign + verify in an isolated temp dir, activates `DEMO_KEYS.enterprise` in browser, imports Private Preset Library, locks library against mutations, exports `solidsay-onprem-config.json`, exercises `#airgapSdkBtn` / `SolidSayMCP`, with zero external network requests.
5. **T4-05 — Marketplace Creator**: Validates a custom template via `validateTemplateSubmission`, verifies 75%/25% creator payout calculation, exports and re-imports `.solidsay-pack.json`, and checks creator submission contact on `monetization.html`.
6. **T4-06 — Educator**: Visits `monetization.html#education`, verifies Classroom & Department Pack Stripe links, inspects/downloads electronics-course lesson plan outline offline, checks instructor `mailto:` link, and activates `DEMO_KEYS.education` in `index.html`.
7. **T4-07 — Consulting Client**: Opens `#leadModal` via `#stepBtn` in `index.html`, navigates to `monetization.html#custom-work`, inspects service tiers & Stripe deposit link, fills the interactive offline brief generator, and generates a `.txt` brief with zero external network requests.
8. **T4-08 — YouTube / Tutorial Learner**: Opens `monetization.html` at mobile `393x852` (zero overflow), follows a tutorial deep-link (`index.html?preset=...`), verifies target preset loads and solves cleanly at mobile viewport, and inspects the badged `SPONSORED` preset slot.

---

## 5. Coverage Thresholds & Gate Criteria
- **Total E2E Test Cases**: **183** (Tier 1: 83 [including 2 regression guards], Tier 2: 80, Tier 3: 12, Tier 4: 8).
- **Per-Feature Minimums**: ≥5 happy-path tests (Tier 1) and ≥5 boundary/corner tests (Tier 2) for every one of the 16 feature areas.
- **Final Milestone Pass Requirement**: 100% pass rate across Tiers 1–4 (`183/183`), 0 uncaught JS errors, 0 CSP violations, 0 external network requests, and `node tests/run-tests.js` ≥51 passed / 0 failed.
