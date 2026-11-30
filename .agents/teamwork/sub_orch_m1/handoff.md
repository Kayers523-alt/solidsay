# Milestone M1 Handoff — Config & Offline Licensing (`sub_orch_m1`)

## Status: **COMPLETE — Strict AND Gate PASSED (Iteration 2)**

## Deliverables (Exclusive File Ownership)
1. **`/home/antigravity/Kayers523-alt/solidsay/monetization-config.js`** (`window.SolidSayMonetizationConfig` / CommonJS)
   - Zero-dep UMD module with all 17 `STRIPE_LINKS` SKUs (`https://buy.stripe.com/REPLACE_WITH_*`, `placeholder: true`), `PARTNER_LINKS` (`jlc3dp`, `craftcloud`, `digikey`, `lcsc`, `jlcpcb`, `pcbway`), `EXTERNAL_LINKS` (including `repoUrl: "https://github.com/Kayers523-alt/solidsay"`), 8 `TUTORIALS` mapped to real `FAMOUS_BOARDS` IDs in `presets.js`, `CREATOR_REVENUE_SPLIT` (`{ creatorPct: 75, platformPct: 25 }`), `AIRGAP_DEFAULT: false`.
   - Helpers: `isPlaceholderUrl`, `getStripeLink`, `buildPrintServiceUrl` (generator-aware dimensions, `Number.isFinite` positive guards, material recommendations), `buildPartAffiliateUrl` (verified across all 24 `SolidSayPresets.PARTS_CATALOG` entries), `buildMailtoUrl` (header-injection-safe raw email validation).
2. **`/home/antigravity/Kayers523-alt/solidsay/license.js`** (`window.SolidSayLicense` / CommonJS)
   - Zero-dep UMD module with 100% offline Web Crypto ECDSA P-256 (`SHA-256`, 64-byte IEEE P1363) verification (`SSAY-<base64url(canonicalJSON)>.<base64url(sig)>`), embedded public-only `PUBLIC_KEY_JWK`, and 5 genuinely signed `DEMO_KEYS` (`pro`, `verified`, `team`, `enterprise`, `education`, all `demo: true`).
   - Pure-JS RFC 4648 §3.5 canonical `base64url` encode/decode (rejecting non-zero trailing bits), deterministic key-sorted `canonicalJson`, fatal UTF-8 decode, per-`subtle` `WeakMap` key cache, graceful `crypto_unavailable` fallback without throwing, full `getEntitlements` matrix for all tiers & expiry states, and `STORAGE_KEY = "solidsay_license_v1"` (`loadStoredLicense`, `saveLicenseKey`, `clearStoredLicense`).
3. **`/home/antigravity/Kayers523-alt/solidsay/tools/keygen.js`** (Zero-dep Node CLI)
   - Web Crypto ECDSA P-256 CLI supporting `--init-keys` (private JWK written `0o600`), `--sign` (all flags including ISO & numeric epoch-ms `--expires`), and `--verify`. Zero private keys exist in the repository.
4. **`/home/antigravity/Kayers523-alt/solidsay/tests/license-config.test.js`**
   - 19 unit, async Web Crypto (`execFileSync`-backed for the synchronous `tests/run-tests.js` runner), storage, and CLI round-trip tests.

## Verification Evidence (Iteration 2 — Unanimous Pass)
- **Forensic Auditor (`m1_iter2_auditor`)**: **CLEAN** — 19/19 target tests pass, independent Node `crypto.verify` + `crypto.webcrypto.subtle.verify` confirmed all 5 `DEMO_KEYS` are genuine ECDSA P-256 signatures, zero bypasses, zero private keys in repo/state, `tests/run-tests.js` / `tests/harness.js` / `presets.js` untouched.
- **Reviewer 1 (`m1_iter2_rev1`)**: **APPROVE** — `node tests/run-tests.js` -> **77 passed, 0 failed** (exit 0).
- **Reviewer 2 (`m1_iter2_rev2`)**: **APPROVE** — 19/19 target tests, CLI `--verify` on all 5 `DEMO_KEYS`, numeric `--expires 1900000000000` round-trip, strict `PROJECT.md` contract compliance.
- **Challenger 1 (`m1_iter2_chal1`)**: **PASS** — Isolated probes verified numeric `--expires`, RFC 4648 §3.5 trailing-bit rejection, cryptographic tamper resistance, parser fuzzing, non-secure context fallback, and storage resilience.
- **Challenger 2 (`m1_iter2_chal2`)**: **PASS** — 221/221 isolated probe assertions passed (Browser UMD VM parity with no `module`/`require`/`Buffer`, 144 `Infinity`/bad dimension cases, `mailto:` header-injection fallback, all 17 SKUs, all 24 `PARTS_CATALOG` entries, all 8 `TUTORIALS` `presetKey`s).

## Downstream Notes for M3 & M4
- `monetization-config.js` and `license.js` are zero-dependency UMD modules exposing `window.SolidSayMonetizationConfig` and `window.SolidSayLicense` and matching `PROJECT.md § Interface Contracts`.
- `tests/run-tests.js` and `tests/harness.js` are synchronous (do not `await` Promises); async module tests in `tests/license-config.test.js` use `execFileSync` so `node tests/run-tests.js` reliably catches async failures.
