# Challenger 2 (`m1_iter1_chal2`) Handoff — Milestone M1 (`monetization-config.js` & Browser UMD Parity)

## Verdict: **PASS**

All required M1 contract behaviors and adversarial probe targets for Browser UMD parity (`monetization-config.js` + `license.js`) and `monetization-config.js` edge cases **passed**. Two low-severity defensive-validation hardening notes (`Infinity` dimensions in `buildPrintServiceUrl` and unvalidated `?`/`\n` in raw email strings for `buildMailtoUrl`) are documented below for optional follow-up.

---

## Probe Execution Summary

All probes were executed in isolated temporary directories created with `mktemp -d` and removed immediately after execution (`rm -rf "$TMPDIR"`). No repository files were modified.

### 1. Browser UMD Execution (No `module`, `require`, `Buffer`) — **PASS**
- Loaded `monetization-config.js` and `license.js` inside `vm.createContext(sandbox)` where `sandbox` exposed only `self`, `window`, `crypto` (`webcrypto`), `TextEncoder`, `TextDecoder`, `URL`, `encodeURIComponent`, `decodeURIComponent`, `localStorage` mock, and `console`.
- Verified inside the VM realm: `typeof module === "undefined"`, `typeof require === "undefined"`, `typeof Buffer === "undefined"`.
- Verified `window.SolidSayMonetizationConfig` and `window.SolidSayLicense` attached cleanly and matched CommonJS export keys 1:1.
- Verified `await window.SolidSayLicense.verifyLicenseKey(DEMO_KEYS.pro)` returned `{ valid: true, entitlements: { tier: "pro", isPro: true, isDemo: true, features: { stepExport: true, verifiedSuite: false, ... } } }`, and **all 5 `DEMO_KEYS`** (`pro`, `verified`, `team`, `enterprise`, `education`) verified cleanly.
- Verified `saveLicenseKey`, `loadStoredLicense`, and `clearStoredLicense` round-tripped against `window.localStorage`.
- Verified a second browser VM **without `crypto`** degraded gracefully to `{ valid: false, reason: "crypto_unavailable", entitlements: { tier: "free", ... } }`.

### 2. `monetization-config.js` Edge Cases — **PASS**
- **`isPlaceholderUrl`**:
  - Returned `true` for `null`, `undefined`, `""`, `"   "`, `12345`, `"https://buy.stripe.com/REPLACE_WITH_PRO"`, `"https://buy.stripe.com/replace_with_pro"`, `"javascript:alert(1)"`, `"JAVASCRIPT:alert(1)"`, `"data:text/html,hi"`, `"https://example.com/checkout"`, `"https://buy.stripe.com/placeholder123"`.
  - Returned `false` for `"https://buy.stripe.com/live_abc123"` and `"mailto:hello@solidsay.dev"`.
- **`getStripeLink`**:
  - Verified all **17 SKUs** exist (`proMonthly`, `proLifetime`, `verifiedReportPack`, `verifiedAddon`, `presetPackGpu`, `presetPackPower`, `presetPackLed`, `marketplaceEnclosures`, `marketplaceHeatsinks`, `marketplaceBoards`, `team5Seats`, `enterpriseDeposit`, `eduClassroomPack`, `eduDepartmentPack`, `customWorkDeposit`, `sponsorSlot`, `donationOneTime`), each returning valid `https://buy.stripe.com/...` URLs, non-empty metadata fields, and `isPlaceholder: true`.
  - Verified `"nonexistent_sku"`, `null`, `undefined`, `123`, `"__proto__"`, `"constructor"`, `"toString"`, `"hasOwnProperty"` all return `null` (safe `Object.prototype.hasOwnProperty.call` guard).
  - Verified returned object is a defensive copy (mutating it does not mutate `STRIPE_LINKS`).
- **`buildPrintServiceUrl`**:
  - Verified both `"jlc3dp"` and `"craftcloud"` across all 5 generators (`heatsink`, `enclosure`, `chiplet`, `bracket`, `pcb`) using real presets from `presets.js`: all returned valid `https://` URLs (`new URL(res.url)`), populated `service`, `label`, `note`, and finite positive `dimensionsMm` (`W`, `D`, `H`).
  - Verified `null` design, `{}` empty design, and `{ W: NaN, D: -5, baseT: -10, finH: NaN, gen: "heatsink" }` (plus negative `encH` / `pcb.boardT`) all fall back to valid positive dimensions and valid `https://` URLs.
  - Verified unknown service names (`"unknown_service"`, `null`, `"__proto__"`) throw an `Error`.
- **`buildPartAffiliateUrl`**:
  - Verified all **24 entries** in `presets.js` `PARTS_CATALOG`: every entry produced a valid `https://` URL (`new URL(res.url)`), non-empty `name` and `distributor`, string `mfr`/`mpn`, and finite non-negative `priceUSD`.
  - Verified `null`, `undefined`, `"string"` return `null`; `{}` returns valid fallback `https://` URL with `name: "Component"`, `priceUSD: 0`.
  - Verified special characters (`"ABC&DEF?GHI#JKL/MNO=100% +2"`) in `mpn` and `distributor.query` across DigiKey, LCSC, and JLC3DP CNC paths are percent-encoded cleanly with no URL fragment (`#`) or query parameter leakage (`url.searchParams.get(...)` round-trips identically).
- **`buildMailtoUrl`**:
  - Verified all 4 email keys (`contactEmail`, `creatorEmail`, `eduEmail`, `sponsorEmail`), raw email (`"custom@domain.org"`), unknown key (`"unknownKey"`), `"__proto__"`, non-email `EXTERNAL_LINKS` key (`"githubSponsors"`), and `null` fallback to `hello@solidsay.dev`.
  - Verified subjects & bodies containing newlines (`\n`, `\r\n`), `&`, `?`, `#`, `=`, unicode (`°C`, `Ω`, `日本語`, `🔥`), and empty strings encode cleanly and round-trip via `new URL(mailto).searchParams`.
- **`TUTORIALS`**:
  - Verified all **8 entries** have `presetKey` resolving to real entries in `presets.js` `FAMOUS_BOARDS` (`pi5`, `esp32`, `orin`, `mi300x`, `nema17`, `preset_eth_gateway`, `preset_robot_joint_foc`, `preset_drone_fc_305`), with the 3 PCB tutorials also present in `presets.PRESETS`.

---

## Minor Hardening Notes (Non-Blocking)

1. **`buildPrintServiceUrl` with `Infinity` dimensions (`monetization-config.js:373-391`)**:
   - `computeDesignDimensionsMm` checks `Number(d.W) > 0` without `Number.isFinite(...)`. Passing `Infinity` evaluates `Infinity > 0 === true`, then `round1(Infinity)` returns `0`.
   - Repro: `buildPrintServiceUrl("jlc3dp", { W: Infinity, D: Infinity, baseT: Infinity, finH: Infinity })` produces `dimensionsMm: { W: 0, D: 0, H: 0 }` and URL `...?w=0&d=0&h=0...` (same for `encH: Infinity` and `pcb.boardT: Infinity`).
   - Suggested fix: guard with `Number.isFinite(n) && n > 0` before accepting user dimensions.

2. **`buildMailtoUrl` raw email validation (`monetization-config.js:527-529`)**:
   - `else if (key.indexOf("@") !== -1)` accepts arbitrary strings containing `@`, including `?` or `\n`.
   - Repro: `buildMailtoUrl("evil@x.com?bcc=victim@y.com", "Hi", "Body")` returns `"mailto:evil@x.com?bcc=victim@y.com?subject=Hi&body=Body"`; `buildMailtoUrl("evil@x.com\nBcc:victim@y.com", "Hi", "Body")` retains the raw newline.
   - Suggested fix: validate raw email with `/^[^\s@?#]+@[^\s@?#]+$/` before accepting, otherwise fall back to `EXTERNAL_LINKS.contactEmail`.
