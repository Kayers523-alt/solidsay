# E2E Test Writer 2 Handoff — Targeted Fixes for Challenger 1 Findings

## Summary
Addressed all **6 findings** from Challenger 1 (`.agents/teamwork/e2e_chal_1/handoff.md`) strictly within exclusive ownership (`tests/e2e/tier1_features.py`, `tests/e2e/tier2_boundaries.py`, `tests/e2e/tier4_scenarios.py`). No implementation files, unit tests, or infrastructure docs were modified. Total discovered E2E tests remain **183**.

---

## Fixes Applied

1. **`T1-F15-4` (`tests/e2e/tier1_features.py`) — Live False Positive Fixed**
   - Picks a non-default tutorial `presetKey` (resolves `pi5` / `Raspberry Pi 5`), compares `#presetSelect` value/text against unmodified `index.html` default preset 0, and asserts that `#presetSelect` moved off the default preset and matches the requested `presetKey` / preset name tokens in addition to solving `#hudTj` / `#statTj`.

2. **`T2-F15-5` (`tests/e2e/tier2_boundaries.py`) — Live False Positive Fixed**
   - Asserts `#presetSelect` actually selected the NEMA-17 preset (`re.search(r"nema", ...)` on selected option value/text) AND inspects electrical readout elements specifically (`#hudElec`, `#statIrDrop`, `#statCurrDensity`) for passive electrical state (`no power delivery` / `passive` / `n/a` / `—`), removing the full-`<body>` `"copper"` regex match.

3. **`T2-F05-4` (`tests/e2e/tier2_boundaries.py`) — Crash Swallowing Fixed**
   - Captures `err.name` in JS and explicitly asserts `res["name"] not in ("TypeError", "ReferenceError")` when `mode == "threw"`, matching `T2-F11-1`.

4. **No-Op Button Pass Risks Fixed (`T1-F14-3`, `T4-07`, `T2-F13-4`, `T1-F14-4`)**
   - **`T1-F14-3` (`tier1_features.py`) & `T4-07` (`tier4_scenarios.py`)**: Snapshots `#custom-work` text and readonly/output elements before clicking the brief generator button, attaches a `page.on("download", ...)` listener, and asserts that EITHER a real offline download with non-empty filename/content occurred OR visible generated brief text containing the submitted input marker appeared in the DOM.
   - **`T2-F13-4` (`tier2_boundaries.py`)**: Strictly requires the syllabus/lesson-plan download or preview control in `#education` to exist and be visible (`assert dl_btn.count() > 0 and dl_btn.first.is_visible()`), clicks it, and asserts either an offline download occurred or visible syllabus preview content expanded/rendered (in-section or in a dialog), followed by `guard.assert_clean("T2-F13-4")`.
   - **`T1-F14-4` (`tier1_features.py`)**: Explicitly asserts `assert not modal.first.is_visible(), "#leadModal remained visible after closing"` after dismissing `#leadModal`.

5. **`T1-F02-6` (`tests/e2e/tier1_features.py`) — Future False Positive Fixed**
   - Verifies Free state (`not isPro`) and snapshots visible lines before activating `DEMO_KEYS.pro`; after `saveLicenseKey` + reload, asserts both `(a)` `loadStoredLicense()` returns `valid: true` and `entitlements.isPro: true`, AND `(b)` newly appearing visible UI text (diff against Free baseline) reflects the active license org or Pro/Demo/Active status — preventing static `"Upgrade to Pro"` copy from causing a false pass.

6. **`T1-F10-5` (`tests/e2e/tier1_features.py`) — Weak UI Effect Check Fixed**
   - Opens `#airgapModal` via `#localBadge` if `#airgapSdkBtn` is not yet visible, snapshots downloads, body text, URL, and visible dialogs before clicking `#airgapSdkBtn`, and asserts an observable download, modal, navigation, or DOM update occurred, in addition to verifying `window.SolidSayMCP.run_thermal_gate()` and `guard.assert_clean("T1-F10-5")`.

---

## Verification Commands & Verbatim Outputs

### 1. Syntax Check
```
$ python3 -m py_compile tests/e2e/*.py && echo "PY_COMPILE_OK"
PY_COMPILE_OK
(exit 0)
```

### 2. Test Discovery Count
```
$ python3 tests/e2e/run_e2e.py --list | tail -n 10
  T4-01        [Persona:FreeMaker] Free Maker browses 50 presets, hits 3-project limit, checks Print/Parts links, exports PDF, visits monetization.html
  T4-02        [Persona:HardwareEngineer] Hardware Engineer activates Pro offline, loads GPU pack, compares variants, exports STEP + Batch ZIP + Engineering PDF
  T4-03        [Persona:ThermalLead] Thermal Lead activates Verified, runs ThermoBench/ElectroBench/32v64/calibration, embeds SHA-256 cert in PDF
  T4-04        [Persona:EnterpriseArchitect] Enterprise Architect runs CLI keygen, activates Enterprise, imports & locks Private Library, exports On-Prem config & checks MCP
  T4-05        [Persona:MarketplaceCreator] Marketplace Creator validates template, verifies 75/25 payout, round-trips pack JSON, checks creator contact on monetization.html
  T4-06        [Persona:Educator] Educator visits monetization.html#education, checks Stripe packs & syllabus & mailto, activates DEMO_KEYS.education in studio
  T4-07        [Persona:ConsultingClient] Consulting Client opens #leadModal via #stepBtn, visits monetization.html#custom-work, generates offline .txt brief
  T4-08        [Persona:TutorialLearner] YouTube Learner visits monetization.html on mobile 393x852, follows tutorial deep-link to studio, checks SPONSORED slot

Total discovered tests: 183
(exit 0)
```

### 3. Previously False-Positive / Weak Tests Now FAIL Cleanly Against Unmodified M4
```
$ python3 tests/e2e/run_e2e.py --tier 1 --filter T1-F15-4
SolidSay E2E Runner | server=http://127.0.0.1:39311 | tests=1

--- Tier 1 — Feature Coverage (Happy-Path) ---
  [FAIL] T1-F15-4   (5254.3ms) Navigating to index.html?preset=<tutorial.presetKey> loads that target preset cleanly
         -> AssertionError: ?preset='pi5' left #presetSelect stuck on default preset {'value': '0', 'text': '1. CPU Die — chiplet, 54×54 mm, 125 W'}

================ E2E SUMMARY ================
  Tier 1: 0 passed, 1 failed
  TOTAL : 0 passed, 1 failed (6832.3ms)
=============================================
(exit 1)
```

```
$ python3 tests/e2e/run_e2e.py --tier 2 --filter T2-F15-5
SolidSay E2E Runner | server=http://127.0.0.1:36293 | tests=1

--- Tier 2 — Boundary, Corner & Negative Cases ---
  [FAIL] T2-F15-5   (4462.0ms) Deep-linking a passive copper:null preset renders passive electrical state without errors
         -> AssertionError: ?preset=nema17 did not select NEMA-17 preset in #presetSelect: '0' / '1. CPU Die — chiplet, 54×54 mm, 125 W'

================ E2E SUMMARY ================
  Tier 2: 0 passed, 1 failed
  TOTAL : 0 passed, 1 failed (6804.7ms)
=============================================
(exit 1)
```

```
$ python3 tests/e2e/run_e2e.py --tier 1 --filter T1-F10-5
SolidSay E2E Runner | server=http://127.0.0.1:46135 | tests=1

--- Tier 1 — Feature Coverage (Happy-Path) ---
  [FAIL] T1-F10-5   (4908.6ms) In browser, #airgapSdkBtn is wired and SolidSayMCP remains functional
         -> AssertionError: Clicking #airgapSdkBtn produced no observable download, modal, navigation, or DOM update

================ E2E SUMMARY ================
  Tier 1: 0 passed, 1 failed
  TOTAL : 0 passed, 1 failed (7012.9ms)
=============================================
(exit 1)
```

### 4. Built Tests & Regression Guards Still PASS
```
$ python3 tests/e2e/run_e2e.py --tier 1 --filter T1-F00
SolidSay E2E Runner | server=http://127.0.0.1:36359 | tests=2

--- Tier 1 — Feature Coverage (Happy-Path) ---
  [PASS] T1-F00-1   (8782.9ms) Existing unit test suite `node tests/run-tests.js` passes >= 51 tests with 0 failures
  [PASS] T1-F00-2   (1085.4ms) index.html preserves 50 presets (25 active / 25 passive), #hudTj/#statTj, SolidSayMCP v2.0.0, zero errors

================ E2E SUMMARY ================
  Tier 1: 2 passed, 0 failed
  TOTAL : 2 passed, 0 failed (11404.3ms)
=============================================
(exit 0)
```

```
$ python3 tests/e2e/run_e2e.py --tier 2 --filter T2-F05-4
SolidSay E2E Runner | server=http://127.0.0.1:33677 | tests=1

--- Tier 2 — Boundary, Corner & Negative Cases ---
  [PASS] T2-F05-4   ( 310.6ms) exportBatchZip with empty items:[] handles gracefully without unhandled crash

================ E2E SUMMARY ================
  Tier 2: 1 passed, 0 failed
  TOTAL : 1 passed, 0 failed (2520.6ms)
=============================================
(exit 0)
```

```
$ node tests/run-tests.js
...
77 passed, 0 failed
(exit 0)
```
