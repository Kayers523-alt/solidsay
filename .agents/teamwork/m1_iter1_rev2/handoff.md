# Reviewer 2 (`m1_iter1_rev2`) — Milestone M1 Strict Interface Contract Audit

## Verdict: `APPROVE`

All four M1 deliverables (`monetization-config.js`, `license.js`, `tools/keygen.js`, `tests/license-config.test.js`) conform strictly to `PROJECT.md § Interface Contracts`, preserve CSP/offline invariants, and pass all target-scoped verification checks.

---

## Independent Test Execution Log

### 1. M1-Scoped Unit Test Suite
**Command:**
```bash
node -e "require('./tests/license-config.test.js'); const h = require('./tests/harness.js'); console.log(h.results); if (h.results.fail) process.exit(1);"
```
**Output:**
```text
monetization-config.js
  ✓ STRIPE_LINKS exposes all 17 SKUs with valid swap-ready schema
  ✓ isPlaceholderUrl and getStripeLink handle placeholder, live, and unknown inputs
  ✓ PARTNER_LINKS, EXTERNAL_LINKS, CREATOR_REVENUE_SPLIT, and AIRGAP_DEFAULT
  ✓ TUTORIALS has 6-8 cards and every presetKey exists in presets.js FAMOUS_BOARDS
  ✓ buildPrintServiceUrl handles jlc3dp & craftcloud across heatsink, enclosure, and pcb
  ✓ buildPartAffiliateUrl succeeds on all 24 SolidSayPresets.PARTS_CATALOG entries
  ✓ buildMailtoUrl resolves keys, raw emails, and encodes subject/body

license.js (sync APIs)
  ✓ PUBLIC_KEY_JWK, STORAGE_KEY, and all 5 DEMO_KEYS are present and well-formed
  ✓ parseLicenseKey parses valid keys and safely rejects malformed inputs
  ✓ getEntitlements matches exact entitlement matrix across all tiers & expiry states
  ✓ clearStoredLicense removes key from storage and returns cleared free result

license.js (async verification & storage)
  ✓ all 5 DEMO_KEYS verify cryptographically via Web Crypto ECDSA P-256
  ✓ tampered payload, tampered signature, and malformed tokens are rejected
  ✓ missing crypto.subtle degrades gracefully to crypto_unavailable without throwing
  ✓ saveLicenseKey / loadStoredLicense round-trip & never overwrite valid key with invalid key

tools/keygen.js CLI
  ✓ --init-keys, --sign, --verify, and cross-verification with license.js (including expiry)
{ pass: 16, fail: 0, failures: [] }
```
**Exit code:** `0`

### 2. CLI Verification of All 5 `DEMO_KEYS`
**Command:**
```bash
node -e "const L = require('./license.js'); const { execFileSync } = require('node:child_process'); for (const [k, v] of Object.entries(L.DEMO_KEYS)) { const out = execFileSync(process.execPath, ['tools/keygen.js', '--verify', v], { encoding: 'utf8' }); const parsed = JSON.parse(out); console.log(k, '-> valid:', parsed.valid, 'tier:', parsed.payload.tier, 'verified:', parsed.payload.verified, 'demo:', parsed.payload.demo, 'seats:', parsed.payload.seats); if (!parsed.valid) process.exit(1); }"
```
**Output:**
```text
pro -> valid: true tier: pro verified: false demo: true seats: 1
verified -> valid: true tier: pro verified: true demo: true seats: 1
team -> valid: true tier: team verified: true demo: true seats: 5
enterprise -> valid: true tier: enterprise verified: true demo: true seats: 25
education -> valid: true tier: education verified: false demo: true seats: 30
```
**Exit code:** `0`

### 3. `TUTORIALS` `presetKey` Verification Against `presets.js`
**Command:**
```bash
node -e "const P = require('./presets.js'); const MC = require('./monetization-config.js'); const famousIds = new Set(P.FAMOUS_BOARDS.map(b => b.id)); const presetIds = new Set(P.PRESETS.map(p => p.id)); console.log('PRESETS.length:', P.PRESETS.length, 'FAMOUS_BOARDS.length:', P.FAMOUS_BOARDS.length); for (const t of MC.TUTORIALS) { console.log(t.id, 'presetKey:', t.presetKey, 'in FAMOUS_BOARDS:', famousIds.has(t.presetKey), 'in PRESETS:', presetIds.has(t.presetKey)); }"
```
**Output:**
```text
PRESETS.length: 50 FAMOUS_BOARDS.length: 9
tut-pi5-cooling presetKey: pi5 in FAMOUS_BOARDS: true in PRESETS: false
tut-esp32-enclosure presetKey: esp32 in FAMOUS_BOARDS: true in PRESETS: false
tut-orin-forced-air presetKey: orin in FAMOUS_BOARDS: true in PRESETS: false
tut-mi300x-chiplet presetKey: mi300x in FAMOUS_BOARDS: true in PRESETS: false
tut-nema17-bracket presetKey: nema17 in FAMOUS_BOARDS: true in PRESETS: false
tut-eth-gateway-pcb presetKey: preset_eth_gateway in FAMOUS_BOARDS: true in PRESETS: true
tut-robot-joint-foc presetKey: preset_robot_joint_foc in FAMOUS_BOARDS: true in PRESETS: true
tut-drone-fc-esc presetKey: preset_drone_fc_305 in FAMOUS_BOARDS: true in PRESETS: true
```
**Exit code:** `0`

### 4. Browser UMD Global Exposure & `tools/keygen.js` All-Flags CLI Check
- `vm.runInNewContext` confirmed `window.SolidSayMonetizationConfig` exposes all 11 contract properties/helpers and `window.SolidSayLicense` exposes all contract constants/functions.
- `tools/keygen.js --init-keys --pub <file> --priv <file>`, `--sign` with `--priv`, `--tier`, `--id`, `--org`, `--email`, `--seats`, `--verified`, `--packs`, `--issued`, `--expires null`, `--demo`, and `--verify <key> --pub <file>` all succeeded with exit code `0` and exact payload round-trip.

---

## Interface Contract Checklist

### `monetization-config.js`
- [x] UMD global `window.SolidSayMonetizationConfig` + CommonJS `module.exports` (`L12-16`, `L542-555`).
- [x] `STRIPE_LINKS`: all 17 exact SKUs (`proMonthly`, `proLifetime`, `verifiedReportPack`, `verifiedAddon`, `presetPackGpu`, `presetPackPower`, `presetPackLed`, `marketplaceEnclosures`, `marketplaceHeatsinks`, `marketplaceBoards`, `team5Seats`, `enterpriseDeposit`, `eduClassroomPack`, `eduDepartmentPack`, `customWorkDeposit`, `sponsorSlot`, `donationOneTime`), each with `{ url, label, price, cadence, tier, description, placeholder: true }` (`L22-176`).
- [x] `PARTNER_LINKS`: all 6 partners (`jlc3dp`, `craftcloud`, `digikey`, `lcsc`, `jlcpcb`, `pcbway`) with base URLs + affiliate tag config (`L181-228`).
- [x] `EXTERNAL_LINKS`: all 8 fields (`githubSponsors`, `kofi`, `youtubeChannel`, `contactEmail`, `creatorEmail`, `eduEmail`, `sponsorEmail`, `repoUrl`) (`L233-242`).
- [x] `TUTORIALS`: 8 entries with `{ id, title, duration, level, summary, youtubeUrl, presetKey, tags }`; all 8 `presetKey` values match real entries in `SolidSayPresets.FAMOUS_BOARDS` (`L247-328`).
- [x] `CREATOR_REVENUE_SPLIT`: `{ creatorPct: 75, platformPct: 25 }` (`L333-336`).
- [x] `AIRGAP_DEFAULT`: `false` (`L338`).
- [x] All 5 helpers match exact signatures & return shapes:
  - `isPlaceholderUrl(url) -> boolean` (`L349-355`)
  - `getStripeLink(skuKey) -> { url, label, price, cadence, tier, description, isPlaceholder } | null` (`L357-371`)
  - `buildPrintServiceUrl(service, design) -> { service, label, url, note, dimensionsMm }` (`L417-449`)
  - `buildPartAffiliateUrl(part) -> { name, mfr, mpn, distributor, priceUSD, url } | null` (`L451-517`)
  - `buildMailtoUrl(emailKey, subject, body) -> string` (`L519-540`)

### `license.js`
- [x] UMD global `window.SolidSayLicense` + CommonJS `module.exports` (`L10-14`, `L542-556`).
- [x] `PUBLIC_KEY_JWK`: ECDSA P-256 public JWK (`kty: "EC"`, `crv: "P-256"`, 32-byte `x`/`y`, no private `d`) (`L23-28`).
- [x] `DEMO_KEYS`: `{ pro, verified, team, enterprise, education }`, all 5 cryptographically signed with `demo: true` (`L33-39`).
- [x] `STORAGE_KEY`: `"solidsay_license_v1"` (`L17`).
- [x] `parseLicenseKey(keyStr) -> { ok, payload?, sigBytes?, payloadBytes?, error? }` — never throws (`L234-289`).
- [x] `verifyLicenseKey(keyStr, nowMs?) -> Promise<{ valid, payload?, entitlements, reason?, warning? }>` — dynamic `crypto.subtle` lookup with per-`subtle` `WeakMap` cache, graceful `crypto_unavailable` fallback, expiry check, never throws (`L394-475`).
- [x] `getEntitlements(payload, nowMs?)` — exact 13 top-level fields and all 10 `features.*` flags (`stepExport`, `batchExport`, `proPresetPacks`, `fullEngineeringPdf`, `comparisonReports`, `unlimitedProjects`, `verifiedSuite`, `privatePresetLibrary`, `onPremConfig`, `marketplaceImport`) across `free`, `pro`, `pro+verified`, `team`, `enterprise`, `education`, and expired payloads (`L305-389`).
- [x] `loadStoredLicense`, `saveLicenseKey` (never overwrites valid key with invalid key), `clearStoredLicense` (`L490-540`).

### `tools/keygen.js`
- [x] Zero-dependency Node CLI using Web Crypto ECDSA P-256 SHA-256 (64-byte IEEE P1363 signatures).
- [x] `--init-keys` (`--out-dir`, `--pub`, `--priv`, `0o600` mode on private key) (`L359-383`).
- [x] `--sign` (all flags: `--priv`, `--tier`, `--id`, `--org`, `--email`, `--seats`, `--verified`, `--packs`, `--issued`, `--expires`, `--demo`) (`L385-405`).
- [x] `--verify` (optional `--pub`, defaults to `license.js` `PUBLIC_KEY_JWK`, exits `0`/`1`) (`L407-422`).

### Security, CSP & Quality
- [x] Zero network calls, zero `eval`/`new Function`, zero committed private keys.
- [x] `presets.js` `PRESETS` remains untouched at length 50.
- [x] `tests/license-config.test.js` cleanly cleans up temporary directories in `finally`.
