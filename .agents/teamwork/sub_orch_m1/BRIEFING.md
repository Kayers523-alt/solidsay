# Milestone M1 Briefing: Config & Offline Licensing

## Scope & Exclusive File Ownership
- `monetization-config.js` (new UMD module, `window.SolidSayMonetizationConfig` / CommonJS)
- `license.js` (new UMD module, `window.SolidSayLicense` / CommonJS)
- `tools/keygen.js` (new zero-dep Node CLI)
- `tests/license-config.test.js` (new unit tests auto-discovered by `node tests/run-tests.js`)

## Key Requirements (from `PROJECT.md` & `ORIGINAL_REQUEST.md`)
1. `monetization-config.js`: Centralized Stripe Payment Links (17 SKUs with `placeholder: true` and `https://buy.stripe.com/REPLACE_WITH_...`), `PARTNER_LINKS`, `EXTERNAL_LINKS`, `TUTORIALS` (with real `presetKey`s), `CREATOR_REVENUE_SPLIT` (`75/25`), `AIRGAP_DEFAULT: false`, and helpers (`isPlaceholderUrl`, `getStripeLink`, `buildPrintServiceUrl`, `buildPartAffiliateUrl`, `buildMailtoUrl`).
2. `license.js`: 100% offline ECDSA P-256 (`crypto.subtle`) license verification (`SSAY-<base64url(canonicalJSON)>.<base64url(sig)>`), embedded `PUBLIC_KEY_JWK`, cryptographically signed `DEMO_KEYS` (`pro`, `verified`, `team`, `enterprise`, `education` with `demo: true`), `parseLicenseKey`, `verifyLicenseKey`, `getEntitlements`, `loadStoredLicense`, `saveLicenseKey`, `clearStoredLicense`, `STORAGE_KEY = "solidsay_license_v1"`. Graceful handling of missing `crypto.subtle`, tampered/expired/malformed tokens.
3. `tools/keygen.js`: Zero-dep Node CLI supporting `--init-keys`, `--sign` (`--tier`, `--org`, `--email`, `--seats`, `--verified`, `--packs`, `--expires`, `--demo`), and `--verify`.
4. `tests/license-config.test.js`: Comprehensive tests for config, URL builders, CLI round-trip, all `DEMO_KEYS`, negative cases, entitlements matrix, and `localStorage` persistence. All existing 51 tests + new tests pass via `node tests/run-tests.js`.

## Parent Orchestrator
- Parent conversation ID: `d496d34796d22ed4335d9cefece8ae70`
