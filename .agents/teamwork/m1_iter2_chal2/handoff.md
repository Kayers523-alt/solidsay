# Challenger 2 (`m1_iter2_chal2`) Handoff — Milestone M1 Iteration 2

## Verdict: PASS

All required Browser UMD parity checks, Iteration 2 hardening targets, and full catalog/SKU/tutorial sweeps passed (221/221 probe assertions passed in isolated `vm` and Node execution). Three minor non-blocking edge-case advisories are documented below for awareness.

---

## Probe Execution Summary

Probes were created in fresh temporary directories via `mktemp -d`, executed with Node, and removed with `rm -rf` immediately after execution. No repository working-tree files were modified.

### 1. Browser UMD Parity (`monetization-config.js` & `license.js`) — PASS
- Executed both modules inside an isolated `vm.createContext` sandbox with `typeof module === "undefined"`, `typeof require === "undefined"`, and `typeof Buffer === "undefined"` (with `window`/`self`, `crypto: webcrypto`, `TextDecoder`, and mock `localStorage`).
- **Exports**: `window.SolidSayMonetizationConfig` and `window.SolidSayLicense` expose the exact same sorted export keys as their CommonJS counterparts.
- **Crypto Verification**: All 5 built-in `DEMO_KEYS` (`pro`, `verified`, `team`, `enterprise`, `education`) verified `valid: true` in the isolated VM with byte-identical result/entitlements JSON compared to CommonJS.
- **Storage Round-Trip**: `saveLicenseKey` -> `loadStoredLicense` -> `clearStoredLicense` -> `loadStoredLicense` worked against global `localStorage` inside the VM.
- **Minimal / Non-Secure Context Fallback**:
  - Without `TextDecoder`, `parseLicenseKey(DEMO_KEYS.pro)` succeeded via the pure-JS UTF-8 decoder fallback.
  - Without `crypto` or with `crypto: {}` (no `crypto.subtle`, simulating plain HTTP), `verifyLicenseKey` failed safely with `{ valid: false, reason: "crypto_unavailable", entitlements: free }` without throwing.

### 2. `buildPrintServiceUrl` Adversarial Dimensions — PASS
- Tested both `"jlc3dp"` and `"craftcloud"` across 9 invalid/non-positive values (`Infinity`, `-Infinity`, `NaN`, `-100`, `-0.001`, `0`, `"NaN"`, `null`, `undefined`) and 8 design shapes (all-bad `heatsink`, all-bad `enclosure`, all-bad `pcb`, plus mixed single-field-bad cases across `W`, `D`, `baseT`, `finH`, `encH`, `pcb.boardT`) — 144 combinations total.
- Every combination produced finite positive `dimensionsMm` (`W > 0`, `D > 0`, `H > 0`) and valid `https://` URLs with no `NaN` or `Infinity` tokens.
- Unsupported service name (`"evil"`) threw as expected.

### 3. `buildMailtoUrl` Header-Injection Hardening — PASS
- Tested all specified header-injection and malformed inputs:
  - `"evil@x.com?bcc=victim@y.com"`
  - `"evil@x.com\nBcc:victim@y.com"`
  - `"evil@x.com\r\nBcc:victim@y.com"`
  - `"evil@x.com#frag"`
  - `"evil@x.com?subject=pwned"`, whitespace/tabs, missing user/domain, double `@`, `""`, `"   "`, `null`, `undefined`, `123`, `"__proto__"`, `"toString"`.
- Every case fell back safely to `mailto:hello@solidsay.dev?subject=Subj&body=Body` (`EXTERNAL_LINKS.contactEmail`).
- Valid keys (`contactEmail`, `creatorEmail`, `eduEmail`, `sponsorEmail`) and clean direct emails (`user@example.org`) resolved properly.

### 4. All 17 `STRIPE_LINKS` SKUs — PASS
- Verified exact count = 17 (`proMonthly`, `proLifetime`, `verifiedReportPack`, `verifiedAddon`, `presetPackGpu`, `presetPackPower`, `presetPackLed`, `marketplaceEnclosures`, `marketplaceHeatsinks`, `marketplaceBoards`, `team5Seats`, `enterpriseDeposit`, `eduClassroomPack`, `eduDepartmentPack`, `customWorkDeposit`, `sponsorSlot`, `donationOneTime`).
- All 17 return valid `https://buy.stripe.com/...` URLs via `getStripeLink(sku)`, `isPlaceholder === true`, and non-empty `label`, `price`, `cadence`, `tier`, `description`.
- Unknown keys (`"nonexistent"`, `"toString"`) return `null`.

### 5. All 24 `PARTS_CATALOG` Entries via `buildPartAffiliateUrl` — PASS
- Verified all 24 entries in `SolidSayPresets.PARTS_CATALOG` through `buildPartAffiliateUrl(part)`.
- Every entry returned a valid `https://` URL with affiliate parameters, finite numeric `priceUSD`, non-empty `name` and `distributor`, and no `undefined`/`NaN` tokens. `buildPartAffiliateUrl(null)` returned `null`.

### 6. All 8 `TUTORIALS` `presetKey`s — PASS
- Verified all 8 `TUTORIALS` entries have valid metadata, `https://` `youtubeUrl`, non-empty `tags`, and that all 8 `presetKey` values (`pi5`, `esp32`, `orin`, `mi300x`, `nema17`, `preset_eth_gateway`, `preset_robot_joint_foc`, `preset_drone_fc_305`) resolve directly to IDs in `SolidSayPresets.FAMOUS_BOARDS`.

---

## Non-Blocking Advisories (Low Severity)

1. **`buildMailtoUrl("youtubeChannel")`**: `EXTERNAL_LINKS.youtubeChannel` (`"https://www.youtube.com/@REPLACE_WITH_SOLIDSAY_CHANNEL"`) contains `"@"`, so line 530 (`EXTERNAL_LINKS[key].indexOf("@") !== -1`) matches it and returns `mailto:https://www.youtube.com/@REPLACE_WITH_SOLIDSAY_CHANNEL`. Checking `EXTERNAL_LINKS[key]` against the email regex (or restricting to `*Email` keys) would prevent this.
2. **`buildMailtoUrl` strictness on `%` / `,`**: Inputs with a single `@` plus percent-encoded `?` or comma (e.g., `"evil@x.com%3Fsubject=pwned"`, `"evil@x.com,foo"`) pass `/^[^\s@?#]+@[^\s@?#]+$/`. Tightening the regex to disallow `,`, `;`, `%`, `/`, `:` would harden it further.
3. **`buildPrintServiceUrl` extreme JS float boundaries**:
   - Sub-0.05 positive dimensions (`W: 0.01`) pass `posFinite` and then `round1(0.01)` rounds to `0` (`dimensionsMm: { W: 0, D: 0, H: 0 }`).
   - Extreme finite values near `Number.MAX_VALUE` (`W: 1e308`) pass `posFinite` and overflow `n * 10` in `round1` to `Infinity` (`w=Infinity`).
