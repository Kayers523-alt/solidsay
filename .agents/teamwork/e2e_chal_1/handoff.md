# Challenger 1 Report — E2E CLI Edge Cases, False-Positive Probes & Resource Leak Checks

**Verdict: `ISSUES_FOUND`**

The CLI edge cases, process/socket cleanup, and keygen temp-file isolation are solid, **but** live execution against the partially built codebase (M1+M2 present, M3+M4 unbuilt) and static inspection uncovered **2 confirmed live false positives** (tests that PASS today for unbuilt M4 `?preset=` deep-linking) and **4 concrete weak-assertion / no-op false-positive bugs** across Tiers 1, 2, and 4.

---

## 1. CLI Edge Cases — PASS

All CLI edge cases behaved cleanly with no crashes or leaked resources:

| Command | Exit Code | Behavior |
|---|---|---|
| `python3 tests/e2e/run_e2e.py --tier 99` | `2` | Clean `argparse` error (`invalid choice: '99' (choose from 1, 2, 3, 4, all)`). |
| `python3 tests/e2e/run_e2e.py --tier 1 --filter NONEXISTENT_XYZ_999` | `2` | Clean message on stderr (`No tests matched --tier=1 --filter='NONEXISTENT_XYZ_999'`); exits before starting HTTP server or Chrome. |
| `python3 tests/e2e/run_e2e.py --list --tier 3` | `0` | Lists 12 Tier 3 tests cleanly. |
| `python3 tests/e2e/run_e2e.py --list --filter T4-01` | `0` | Lists 1 matching Tier 4 test cleanly. |
| `python3 tests/e2e/run_e2e.py --list --filter NONEXISTENT_XYZ_999` | `0` | Prints `Total discovered tests: 0` cleanly. |

---

## 2. Process, Socket & File Leak Checks — PASS

1. **Browser & HTTP server cleanup (`T1-F00-2` isolated run)**:
   - Runner PID `59844`, observed child PIDs `[59910]`, ephemeral server port `127.0.0.1:39597`.
   - After exit (`RC=0`): `ALIVE_AFTER_EXIT=[]`, `PORT_STILL_LISTENING=False`, `NEW_FILES_IN_REPO=[]`.
2. **Keygen temp-file isolation (`T1-F02-5` isolated run)**:
   - Ran `python3 tests/e2e/run_e2e.py --tier 1 --filter T1-F02-5` (`RC=0`, `PASS`).
   - Full repo file snapshot diff before vs after: `NEW_FILES=[]`, `REMOVED_FILES=[]`. No private/public keypair files leaked into `/home/antigravity/Kayers523-alt/solidsay`.

---

## 3. False-Positive & Weak-Assertion Audit — `ISSUES_FOUND`

Full baseline execution (`python3 tests/e2e/run_e2e.py --tier all`):
- **Result**: `72 passed, 111 failed` (`EXIT=1`, `183` total tests, `153.3s`, zero harness crashes).
- **Tier breakdown**: Tier 1 `33/83`, Tier 2 `39/80`, Tier 3 `0/12`, Tier 4 `0/8`.

### Issue 1 (HIGH — Live False Positive): `T1-F15-4` passes while `?preset=` deep-linking is unbuilt
- **Location**: `tests/e2e/tier1_features.py:1795-1810`
- **Reproduction**: `python3 tests/e2e/run_e2e.py --tier 1 --filter T1-F15-4` -> **`[PASS]`** today, even though `T1-F15-5` right below it FAILS with `Deep-linking 'pi5' vs 'esp32' produced identical studio state: {'sel': '0', 'hud': '126.3 °C'} vs {'sel': '0', 'hud': '126.3 °C'}` proving `?preset=` is not implemented in `app.js` yet.
- **Root Cause**: `T1-F15-4` only asserts `assert info["hudTj"] and info["statTj"]` — which is always non-empty on default preset 0 even when `?preset=` is completely ignored.
- **Fix**: Assert that the selected preset (`#presetSelect` value/text or active design name/dimensions) actually matches `preset_key` (or differs from the default preset when `preset_key` is non-default).

### Issue 2 (HIGH — Live False Positive): `T2-F15-5` passes while `?preset=nema17` deep-linking is unbuilt
- **Location**: `tests/e2e/tier2_boundaries.py:1283-1294`
- **Reproduction**: `python3 tests/e2e/run_e2e.py --tier 2 --filter T2-F15-5` -> **`[PASS]`** today on unmodified `index.html`.
- **Root Cause**: Asserts `re.search(r"no power delivery|passive|copper", body, re.I)` against the full `<body>` text. Unmodified `index.html` already contains static copy mentioning `"copper: null"`, `"no power delivery in this part"` (line 566), `"Copper · 385"` (line 641), and `"Copper weight swap"` (line 707) regardless of which preset is loaded.
- **Fix**: Verify that `nema17` was actually loaded (e.g., `#presetSelect` selected option text contains `NEMA` / `nema17`) AND check the electrical readout element specifically (not the entire `<body>` text or the word `"copper"`).

### Issue 3 (MEDIUM — Swallows `TypeError`/`ReferenceError`): `T2-F05-4`
- **Location**: `tests/e2e/tier2_boundaries.py:432-446`
- **Root Cause**: Catches any JS error from `exportBatchZip([], ['stl'])` and asserts `(res["mode"] == "returned" and res["hasBytes"]) or (res["mode"] == "threw" and len(res["msg"]) > 0)`. Unlike `T2-F11-1`, it does **not** reject `TypeError` or `ReferenceError`, so an unhandled crash like `TypeError: Cannot read properties of undefined` passes the test.
- **Fix**: Record `err.name` and assert `res["name"] not in ("TypeError", "ReferenceError")` when `mode == "threw"`, matching `T2-F11-1`.

### Issue 4 (MEDIUM — No-Op Button Pass Risks): `T1-F14-3`, `T4-07`, `T2-F13-4`, and `T1-F14-4`
- **`T1-F14-3` (`tier1_features.py:1675-1694`) & `T4-07` (`tier4_scenarios.py:318-327`)**: Click the brief generator button, wait 200ms, and call `guard.assert_clean()` without verifying that a `.txt` download was triggered (`page.expect_download`) OR that generated brief content appeared in the DOM. A dead/no-op button passes both tests.
- **`T2-F13-4` (`tier2_boundaries.py:1141-1150`)**: Wraps the syllabus button click in `if dl_btn.count() > 0 and dl_btn.first.is_visible():` — if the button is absent or hidden, the test silently passes without testing anything, and when clicked it never verifies any download/preview output.
- **`T1-F14-4` (`tier1_features.py:1696-1722`)**: Clicks close / presses Escape on `#leadModal` but never asserts `not modal.first.is_visible()` (unlike `T2-F14-3`).

### Issue 5 (MEDIUM — Future False Positive Once M4 Lands): `T1-F02-6`
- **Location**: `tests/e2e/tier1_features.py:357-370`
- **Root Cause**: Asserts `re.search(r"\bpro\b", body_text, re.I)` on the entire `<body>` after activating `DEMO_KEYS.pro`. Once M4 adds any static "Pro" tier card or "Upgrade to Pro" button to `index.html`, this regex will trivially match even if the license status UI fails to update from Free to Pro/Demo.
- **Fix**: Capture the relevant license badge/status text or compare the page before (Free) vs after activating `DEMO_KEYS.pro` (e.g., verify active/unlocked/demo indicator or org/tier status changes).

### Issue 6 (LOW — Weak UI Effect Check): `T1-F10-5`
- **Location**: `tests/e2e/tier1_features.py:1342-1365`
- **Observation**: Currently PASSES on unmodified `index.html` because `#airgapSdkBtn` already exists and `SolidSayMCP.run_thermal_gate()` already works, without checking that clicking `#airgapSdkBtn` produces any observable UI/download/modal effect.
