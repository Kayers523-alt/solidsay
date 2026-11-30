# Forensic Audit Report — Milestone M1 Iteration 2 (Config & Offline Licensing)

- **Auditor**: `m1_iter2_auditor`
- **Audit Scope**: Intermediate milestone audit for M1 Iteration 2 (`monetization-config.js`, `license.js`, `tools/keygen.js`, `tests/license-config.test.js`)
- **Verdict**: **CLEAN**

---

## 1. Cryptographic Authenticity & Private Key Hygiene

### Code Inspection (`license.js` & `tools/keygen.js`)
- **`PUBLIC_KEY_JWK`** (`license.js:23-28`): Contains only public ECDSA P-256 coordinates `{ kty: "EC", crv: "P-256", x, y }` — no `"d"` private field.
- **`verifyLicenseKey`** (`license.js:396-477`):
  - Parses key format via `parseLicenseKey(keyStr)` (`license.js:400-407`).
  - Resolves `crypto.subtle` dynamically via `getSubtle()` (`license.js:409-418`), degrading safely to `{ valid: false, reason: "crypto_unavailable", entitlements: freeEntitlements }` if unavailable.
  - Unconditionally verifies every key (including all `DEMO_KEYS`) via `subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pubKey, parsed.sigBytes, parsed.payloadBytes)` (`license.js:424-429`).
  - Zero bypasses, zero allowlists, zero `demo` shortcuts, zero mocked crypto.
- **RFC 4648 §3.5 Canonical `base64UrlDecode` Hardening** (`license.js:95-109`, `tools/keygen.js:86-100`):
  - Enforces `(v1 & 0x0f) !== 0` rejection for `rem === 2` (4 unused trailing bits) and `(v2 & 0x03) !== 0` rejection for `rem === 3` (2 unused trailing bits) in both modules.
- **Numeric Epoch `--expires` Fix** (`tools/keygen.js:180-189`):
  - Correctly detects `/^\d+$/.test(rawExpires)`, validates `Number.isFinite(parsed)`, and stores numeric epoch timestamps as finite numbers in the signed payload so both `tools/keygen.js --verify` and `license.js` `verifyLicenseKey` verify and enforce exact boundary expiry (`now >= expMs`).

### Independent Cryptographic Verification of All 5 `DEMO_KEYS`
Command:
```bash
node -e '
const crypto = require("node:crypto");
const L = require("./license.js");
const pubObj = crypto.createPublicKey({ key: L.PUBLIC_KEY_JWK, format: "jwk" });
(async () => {
  const webPub = await crypto.webcrypto.subtle.importKey(
    "jwk",
    L.PUBLIC_KEY_JWK,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"]
  );
  for (const [name, token] of Object.entries(L.DEMO_KEYS)) {
    const [pB64, sB64] = token.slice(5).split(".");
    const payloadBuf = Buffer.from(pB64, "base64url");
    const sigBuf = Buffer.from(sB64, "base64url");
    const nativeOk = crypto.verify("sha256", payloadBuf, { key: pubObj, dsaEncoding: "ieee-p1363" }, sigBuf);
    const subtleOk = await crypto.webcrypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, webPub, sigBuf, payloadBuf);
    const badSig = Buffer.from(sigBuf);
    badSig[0] ^= 1;
    const nativeBad = crypto.verify("sha256", payloadBuf, { key: pubObj, dsaEncoding: "ieee-p1363" }, badSig);
    const subtleBad = await crypto.webcrypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, webPub, badSig, payloadBuf);
    const parsed = JSON.parse(payloadBuf.toString("utf8"));
    console.log(name, { sigLen: sigBuf.length, nativeOk, subtleOk, nativeBad, subtleBad, tier: parsed.tier, demo: parsed.demo });
    if (!nativeOk || !subtleOk || nativeBad || subtleBad) process.exit(2);
  }
  console.log("ALL_5_DEMO_KEYS_INDEPENDENTLY_VERIFIED");
})();
'
```
Result (exit code `0`):
- `pro`: `sigLen: 64`, `nativeOk: true`, `subtleOk: true`, `nativeBad: false`, `subtleBad: false`, `tier: 'pro'`, `demo: true`
- `verified`: `sigLen: 64`, `nativeOk: true`, `subtleOk: true`, `nativeBad: false`, `subtleBad: false`, `tier: 'pro'`, `demo: true`
- `team`: `sigLen: 64`, `nativeOk: true`, `subtleOk: true`, `nativeBad: false`, `subtleBad: false`, `tier: 'team'`, `demo: true`
- `enterprise`: `sigLen: 64`, `nativeOk: true`, `subtleOk: true`, `nativeBad: false`, `subtleBad: false`, `tier: 'enterprise'`, `demo: true`
- `education`: `sigLen: 64`, `nativeOk: true`, `subtleOk: true`, `nativeBad: false`, `subtleBad: false`, `tier: 'education'`, `demo: true`
- `ALL_5_DEMO_KEYS_INDEPENDENTLY_VERIFIED`

### Private Key Leak Scan
Command:
```bash
grep -rnE '"d"[[:space:]]*:|BEGIN .*PRIVATE KEY' --exclude-dir=.git --exclude-dir=node_modules . ; find . -maxdepth 5 \( -name '*.jwk*' -o -name '*.pem' -o -name '*.key' \) -not -path './.git/*' ; echo "SCAN_DONE"
```
Result:
- Zero private key material (`"d":` JWK fields, PEM `PRIVATE KEY` blocks, or `.jwk`/`.pem`/`.key` files) anywhere in the repository or `.agents/` (only two prose mentions of `"d":` in prior M1 review/audit handoff markdown files).

---

## 2. Iteration 2 Hardening & Regression Test Integrity

### `monetization-config.js` Hardening
- **`posFinite(val, fallback)`** (`monetization-config.js:373-376`) and `computeDesignDimensionsMm` (`monetization-config.js:378-396`): Rejects `Infinity`, `-Infinity`, `NaN`, `0`, and negative numbers for `W`, `D`, `baseT`, `finH`, `encH`, and `pcb.boardT`, returning finite positive fallbacks.
- **`buildMailtoUrl`** (`monetization-config.js:524-545`): Validates raw email strings against `/^[^\s@?#]+@[^\s@?#]+$/`, falling back to `EXTERNAL_LINKS.contactEmail` when `?`, `#`, or whitespace/newlines are injected.

### Test Integrity (`tests/license-config.test.js`)
- Contains 19 genuine tests across 4 suites (zero skipped, zero mocked verification, zero weakened assertions).
- New/extended Iteration 2 regression tests genuinely exercise production behavior:
  - `tests/license-config.test.js:149-156`: Rejects `?`, `\n`, `#` injection in raw email passed to `buildMailtoUrl`.
  - `tests/license-config.test.js:158-174`: Verifies `buildPrintServiceUrl` finite positive fallbacks for `Infinity` / `-Infinity` dimensions across heatsink, enclosure, and PCB.
  - `tests/license-config.test.js:222-243` & `376-383`: Verifies RFC 4648 §3.5 trailing-bit rejection in both `license.js` and `tools/keygen.js` (`rem === 2`, `rem === 3`, and mutated signature trailing bit).
  - `tests/license-config.test.js:544-594`: End-to-end CLI `--init-keys` -> `--sign --expires 1900000000000` -> `--verify` -> `license.js` cross-verification at `1900000000000 - 1` (valid) and `1900000000000` (expired).
- Independently verified async failure propagation via `execFileSync`:
  ```bash
  node -e 'const { execFileSync } = require("node:child_process"); let threw = false; try { execFileSync(process.execPath, ["-e", "(async () => { require(\"node:assert/strict\").equal(1, 2); })().catch((e) => { console.error(e.message); process.exit(1); });"], { stdio: "pipe" }); } catch (e) { threw = (e.status === 1); } console.log("async_failure_propagates:", threw); if (!threw) process.exit(2);'
  ```
  Output: `async_failure_propagates: true` (exit code `0`).

### Independent Target-Scoped Test Execution
Command:
```bash
node -e 'const h = require("./tests/harness.js"); require("./tests/license-config.test.js"); console.log("\n" + h.results.pass + " passed, " + h.results.fail + " failed"); if (h.results.fail) process.exit(1);'
```
Output (exit code `0`):
```text
monetization-config.js
  ✓ STRIPE_LINKS exposes all 17 SKUs with valid swap-ready schema
  ✓ isPlaceholderUrl and getStripeLink handle placeholder, live, and unknown inputs
  ✓ PARTNER_LINKS, EXTERNAL_LINKS, CREATOR_REVENUE_SPLIT, and AIRGAP_DEFAULT
  ✓ TUTORIALS has 6-8 cards and every presetKey exists in presets.js FAMOUS_BOARDS
  ✓ buildPrintServiceUrl handles jlc3dp & craftcloud across heatsink, enclosure, and pcb
  ✓ buildPartAffiliateUrl succeeds on all 24 SolidSayPresets.PARTS_CATALOG entries
  ✓ buildMailtoUrl resolves keys, raw emails, and encodes subject/body
  ✓ buildPrintServiceUrl handles Infinity dimensions safely with finite positive fallbacks

license.js (sync APIs)
  ✓ PUBLIC_KEY_JWK, STORAGE_KEY, and all 5 DEMO_KEYS are present and well-formed
  ✓ parseLicenseKey parses valid keys and safely rejects malformed inputs
  ✓ base64UrlDecode and parseLicenseKey reject non-zero unused trailing bits (RFC 4648 §3.5)
  ✓ getEntitlements matches exact entitlement matrix across all tiers & expiry states
  ✓ clearStoredLicense removes key from storage and returns cleared free result

license.js (async verification & storage)
  ✓ all 5 DEMO_KEYS verify cryptographically via Web Crypto ECDSA P-256
  ✓ tampered payload, tampered signature, and malformed tokens are rejected
  ✓ missing crypto.subtle degrades gracefully to crypto_unavailable without throwing
  ✓ saveLicenseKey / loadStoredLicense round-trip & never overwrite valid key with invalid key

tools/keygen.js CLI
  ✓ --init-keys, --sign, --verify, and cross-verification with license.js (including expiry)
  ✓ --sign --expires with numeric epoch timestamp string produces a verifiable numeric expires key

19 passed, 0 failed
```

---

## 3. Scope & Workspace Integrity

Command:
```bash
git diff HEAD -- tests/run-tests.js tests/harness.js presets.js && git status --porcelain -- tests/run-tests.js tests/harness.js presets.js
```
Result (exit code `0`, empty output):
- `tests/run-tests.js`, `tests/harness.js`, and `presets.js` are **100% untouched**.
- `git status -u` confirms no unexpected modifications outside M1's 4 owned files (`monetization-config.js`, `license.js`, `tools/keygen.js`, `tests/license-config.test.js`) and existing parallel M2 / E2E track artifacts.

---

## 4. Final Verdict

**CLEAN** — All cryptographic verification checks, private-key hygiene scans, Iteration 2 regression test integrity checks, independent test runs (19/19 passing), and workspace scope checks passed with zero integrity violations.
