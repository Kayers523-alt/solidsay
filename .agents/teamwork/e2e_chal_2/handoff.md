# Challenger 2 Adversarial Probe Report — Guard Sensitivity & Coverage Depth

**Verdict: `CONFIRMED`**

## Summary
Adversarial probes against `tests/e2e/helpers.py`, `tests/e2e/tier1_features.py`, `tests/e2e/tier2_boundaries.py`, `tests/e2e/tier3_combinations.py`, and `tests/e2e/tier4_scenarios.py` confirm:
1. **`PageGuard` and `assert_no_horizontal_overflow` are genuinely sensitive** to uncaught JS errors, `console.error`, CSP violations, external network requests, and mobile horizontal overflow, while passing cleanly on benign pages.
2. **All 12 Tier 3 cross-feature workflows and all 8 Tier 4 persona journeys** exercise real, multi-step end-to-end flows rather than shallow stubs.
3. **Complete `localStorage` / browser context isolation** is enforced across every browser test in all 4 tiers (100% use `open_guarded_page`, which creates and closes an isolated `BrowserContext` per call).

---

## 1. PageGuard & Overflow Sensitivity Probes (in `mktemp -d`, cleaned up on exit)

Using a temporary directory served via `StaticRepoServer(tmp_dir)` and headless `/usr/bin/google-chrome` via `BrowserSession()` + `open_guarded_page(...)`:

| Probe | Synthetic Fixture | Expected Behavior | Observed Result | Status |
|---|---|---|---|---|
| **Page A** | `<script>throw new Error("synthetic uncaught js error");</script>` | `guard.assert_clean()` FAILS | Raised `AssertionError: [PageA] pageerror(1): ['synthetic uncaught js error']; ...` | PASS |
| **Page B** | `<script>console.error("boom");</script>` | `guard.assert_clean()` FAILS | Raised `AssertionError: [PageB] console.error(1): ['boom']` | PASS |
| **Page C1 (CSP)** | Strict `<meta http-equiv="Content-Security-Policy">` + inline `<script>` + `<img src="https://example.com/pixel.png">` | `guard.assert_clean()` FAILS | Raised `AssertionError` capturing `csp_events=2` (`script-src-elem` inline + `img-src` external), `console_errors=2`, `ext_reqs=1` | PASS |
| **Page C2 (External Req)** | `<img src="https://example.com/pixel.png">` (no CSP) | `guard.assert_clean()` FAILS | Raised `AssertionError: [PageC2_EXT] external network requests(1): ['https://example.com/pixel.png']` | PASS |
| **Page D (Overflow)** | `<div style="width:2000px">` at `393x852` viewport | `assert_no_horizontal_overflow(page)` FAILS | Raised `AssertionError: Horizontal overflow detected: scrollWidth=2000px > innerWidth=393px (tolerance=1px)` | PASS |
| **Page E (Control)** | Clean responsive page at `393x852` | Both `guard.assert_clean()` and `assert_no_horizontal_overflow(page)` PASS | Passed cleanly with 0 errors | PASS |
| **Isolation Probe** | Context 1 writes `solidsay_license_v1`, `solidsay_projects_v1`, `solidsay_private_library_v1`; Context 2 opens same origin via `open_guarded_page` | Context 2 sees `localStorage.length === 0` and `null` for all 3 keys | Verified `{'lic': None, 'proj': None, 'priv': None, 'len': 0}` | PASS |

---

## 2. Tier 3 & Tier 4 Depth & Isolation Audit

### Context & `localStorage` Isolation Across All 4 Tiers
Static AST inspection across all 183 tests:
- `tier1_features.py`: 83 tests, 32 browser tests — **32/32** use `open_guarded_page`, **0** direct `.new_page()`/`.new_context()`, **32/32** call `assert_clean()`.
- `tier2_boundaries.py`: 80 tests, 19 browser tests — **19/19** use `open_guarded_page`, **0** direct `.new_page()`/`.new_context()`, **19/19** call `assert_clean()`.
- `tier3_combinations.py`: 12 tests, 12 browser tests — **12/12** use `open_guarded_page`, **0** direct `.new_page()`/`.new_context()`, **12/12** call `assert_clean()`.
- `tier4_scenarios.py`: 8 tests, 8 browser tests — **8/8** use `open_guarded_page`, **0** direct `.new_page()`/`.new_context()`, **8/8** call `assert_clean()`.
- All Node-side storage tests use fresh `makeMockStorage()` instances per test. No test relies on or leaks leftover `localStorage` state from any prior test.

### Tier 3 Cross-Feature Workflows (12/12 Verified Multi-Step)
- **T3-01 (`F02+F03+F04+F05`)**: Checks free gating -> activates `DEMO_KEYS.pro` -> reloads page -> verifies Pro persistence -> loads GPU pack preset -> solves thermal -> exports watertight STEP + Batch ZIP (`manifest.json`).
- **T3-02 (`F06+F07`)**: Saves baseline + modified wider heatsink projects -> compares -> exports CSV (>=3 rows) & JSON -> solves thermal & electrical -> generates Enhanced PDF with `assumptions` + `comparison`.
- **T3-03 (`F02+F09+F07+F05`)**: Activates `DEMO_KEYS.verified` -> solves thermal & electrical -> runs `runVerifiedSuite` with calibration offset & derating -> checks 64-hex SHA-256 digest -> embeds Verified cert in PDF & Batch ZIP.
- **T3-04 (`F08+F10+F02`)**: Activates Enterprise -> validates Marketplace template -> exports & re-imports pack JSON -> adds to Private Library -> locks library -> verifies add blocked -> reloads page -> verifies lock & count persisted.
- **T3-05 (`F15+F11+F16`)**: Opens `monetization.html` -> extracts tutorial deep-link -> navigates to `index.html?preset=...` -> checks `#hudTj` -> verifies JLC3DP Print-on-Demand & Parts Affiliate `https://` URLs.
- **T3-06 (`F02+F06`)**: Saves 3 Free projects -> confirms 4th hits `limitReached` -> upgrades to Pro -> saves 4th -> reloads page -> verifies 4 persisted projects.
- **T3-07 (`F02+F10`)**: Runs real `tools/keygen.js` CLI init/sign/verify in isolated temp dir -> activates `DEMO_KEYS.enterprise` in browser -> generates `solidsay-onprem-config.json` with org & seats.
- **T3-08 (`F04+F05+F06+F07+F09`)**: Exercises passive `copper: null` design end-to-end across `solveElectrical` (`hasPowerDelivery === false`), STEP, Batch ZIP, `compareProjects`, `runVerifiedSuite`, and Enhanced PDF.
- **T3-09 (`F00+F06+F07`)**: Deep-links `?preset=mi300x` -> verifies `peak > 200` -> checks `#hudTj`/`#statTj` -> saves & compares against cool preset -> checks `>200` / `model limit` framing -> generates PDF.
- **T3-10 (`F12+F07+F11`)**: Loads `getSponsoredPreset(0)` (`badge == "SPONSORED"`) -> solves thermal & electrical -> exports PDF & Print URL -> verifies `P.PRESETS.length == 50` invariant.
- **T3-11 (`F16+F13+F14+F15`)**: Mobile `393x852` flow: `index.html` -> clicks visible `monetization.html` link -> checks `#education` & `#custom-work` -> clicks tutorial deep-link back to `index.html?preset=...`, asserting zero overflow at every step.
- **T3-12 (`F02+F06+F10`)**: Upgrades to Enterprise -> verifies entitlements -> calls `clearStoredLicense()` -> reloads -> verifies clean downgrade back to Free (`maxSavedProjects == 3`, paid features false).

### Tier 4 Real-World Persona Journeys (8/8 Verified Multi-Step)
- **T4-01 (Free Maker)**: Strict CSP check -> 50-preset check -> solves printable enclosure -> saves 3 projects, blocked on 4th -> checks JLC3DP, Craftcloud & Parts affiliate links -> exports PDF -> clicks to `monetization.html` -> verifies Stripe links.
- **T4-02 (Hardware Engineer)**: Activates Pro -> reloads -> loads GPU pack -> compares baseline vs wider variant (CSV/JSON) -> exports watertight STEP + Batch ZIP + Enhanced Engineering PDF with heatmap & comparison.
- **T4-03 (Thermal Lead)**: Activates Verified -> solves active copper preset -> runs `runVerifiedSuite` (ThermoBench/ElectroBench/32²vs64²/calibration) -> validates 64-hex SHA-256 digest -> embeds cert in Engineering PDF.
- **T4-04 (Enterprise Architect)**: Runs `tools/keygen.js` CLI round-trip -> activates Enterprise -> imports & locks Private Library -> verifies blocked mutation -> exports `solidsay-onprem-config.json` -> invokes `SolidSayMCP.run_thermal_gate()` -> clicks `#localBadge` & `#airgapSdkBtn`.
- **T4-05 (Marketplace Creator)**: Validates custom heatsink submission -> checks 75%/25% payout ($30/$10 on $40) -> round-trips `.solidsay-pack.json` -> checks creator `mailto:` link on `monetization.html`.
- **T4-06 (Educator)**: Visits `monetization.html#education` -> checks >=2 Stripe links, `mailto:`, syllabus text -> activates `DEMO_KEYS.education` in `index.html`.
- **T4-07 (Consulting Client)**: Clicks `#stepBtn` in `index.html` -> asserts `#leadModal` visible -> visits `monetization.html#custom-work` -> checks Stripe deposit & `mailto:` -> fills brief generator inputs & clicks generate button.
- **T4-08 (Tutorial Learner)**: Visits `monetization.html` at mobile `393x852` (zero overflow) -> clicks tutorial deep-link to `index.html?preset=...` (zero overflow) -> verifies `#hudTj`/`#statTj` solved -> checks `SPONSORED` preset slot.

---

## 3. Non-Blocking Observations
- `assert_strict_csp` in `tests/e2e/helpers.py` checks `connect-src 'self'`, `object-src 'none'`, and `form-action 'self'`; adding `script-src 'self'` (mentioned in `PROJECT.md § Architecture`) would tighten it further, though `PageGuard` already catches any CSP violation or inline-script execution dynamically.
- All temporary probe files and directories were created inside `mktemp -d` with `trap 'rm -rf "$TMPDIR"' EXIT` and removed completely. The repository working tree was not modified.
