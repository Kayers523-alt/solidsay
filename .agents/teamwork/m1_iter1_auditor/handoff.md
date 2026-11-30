# Forensic Audit Report — Milestone M1 (Config & Offline Licensing)

- **Auditor**: `m1_iter1_auditor`
- **Audit Scope**: Intermediate milestone audit for M1 (`monetization-config.js`, `license.js`, `tools/keygen.js`, `tests/license-config.test.js`)
- **Verdict**: **CLEAN**

---

## 1. Cryptographic Authenticity

### Line-by-Line Inspection of `license.js` & `tools/keygen.js`
- **`PUBLIC_KEY_JWK`** (`license.js:23-28`): Contains only `{ kty: "EC", crv: "P-256", x, y }`. No private key field (`d`).
- **`importPublicKey`** (`license.js:204-229`): Copies only `kty`, `crv`, `x`, `y` and calls `subtle.importKey("jwk", clean, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"])`.
- **`verifyLicenseKey`** (`license.js:394-475`):
  - Parses key format via `parseLicenseKey(keyStr)` (`license.js:398-405`).
  - Resolves `crypto.subtle` via `getSubtle()` (`license.js:407-416`), degrading safely to `{ valid: false, reason: "crypto_unavailable", entitlements: freeEntitlements }` when absent.
  - Unconditionally invokes `await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pubKey, parsed.sigBytes, parsed.payloadBytes)` (`license.js:422-427`) for **all** keys, including `DEMO_KEYS`.
  - Rejects failed signatures with `{ valid: false, reason: "invalid_signature", entitlements: freeEntitlements }` (`license.js:438-445`).
  - Checks expiry (`license.js:447-464`) before granting entitlements (`license.js:466-474`).
  - **No bypasses found**: No allowlist, no `if (payload.demo) return valid`, no stubbed `verify`, no hardcoded key shortcuts.
- **`tools/keygen.js`**: Genuine zero-dependency Node CLI using Web Crypto `ECDSA` P-256 (`SHA-256`) for `--init-keys`, `--sign`, and `--verify`. Writes private keys with `mode: 0o600` only to user-specified paths.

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
    console.log(name, { sigLen: sigBuf.length, nativeOk, subtleOk, nativeBad, payload: JSON.parse(payloadBuf.toString("utf8")).tier });
    if (!nativeOk || !subtleOk || nativeBad) process.exit(2);
  }
  console.log("ALL_5_DEMO_KEYS_INDEPENDENTLY_VERIFIED");
})();
'
```
Result (exit code `0`):
- `pro`: `sigLen: 64`, `nativeOk: true`, `subtleOk: true`, `nativeBad: false`, `payload: 'pro'`
- `verified`: `sigLen: 64`, `nativeOk: true`, `subtleOk: true`, `nativeBad: false`, `payload: 'pro'`
- `team`: `sigLen: 64`, `nativeOk: true`, `subtleOk: true`, `nativeBad: false`, `payload: 'team'`
- `enterprise`: `sigLen: 64`, `nativeOk: true`, `subtleOk: true`, `nativeBad: false`, `payload: 'enterprise'`
- `education`: `sigLen: 64`, `nativeOk: true`, `subtleOk: true`, `nativeBad: false`, `payload: 'education'`
- `ALL_5_DEMO_KEYS_INDEPENDENTLY_VERIFIED`

### Private Key Leak Scan
Commands:
```bash
grep -rnE '"d"\s*:|PRIVATE KEY|privateKeyJwk.*:' --exclude-dir=.git --exclude-dir=node_modules .
find . -maxdepth 4 \( -name '*.jwk*' -o -name '*.pem' -o -name '*.key' \) -not -path './.git/*' && grep -rn '"d"[[:space:]]*:' . --exclude-dir=.git --exclude-dir=node_modules || true
```
Result:
- Zero private key material (`"d":`, PEM `PRIVATE KEY`, `.jwk`, `.pem`, `.key`) anywhere in the repository or `.agents/teamwork/`.

---

## 2. Test Integrity & Independent Execution

### Inspection of `tests/license-config.test.js`
- 16 tests across 4 suites covering `monetization-config.js`, `license.js` sync APIs, `license.js` async verification/storage, and `tools/keygen.js` CLI round-trip & cross-verification with expiry.
- `runAsyncNodeScript` (`tests/license-config.test.js:18-25`) calls `execFileSync(process.execPath, ["-e", script], ...)`; each async test script attaches `.catch((e) => { console.error(e); process.exit(1); })`.
- Independently confirmed that an async `assert.equal(1, 2)` inside the same pattern exits with status `1` and throws from `execFileSync` (`execFileSync_propagates_async_failure: true`), so failures are never swallowed.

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

16 passed, 0 failed
```

---

## 3. Scope & Workspace Integrity

Command:
```bash
git status --short && git diff --stat -- tests/run-tests.js tests/harness.js presets.js
```
Output:
```text
 M exporters.js
?? .agents/
?? PROJECT.md
?? TEST_INFRA.md
?? license.js
?? monetization-config.js
?? tests/e2e/
?? tests/license-config.test.js
?? tests/step-batch-pdf.test.js
?? tools/
```
- `tests/run-tests.js`, `tests/harness.js`, and `presets.js` have **zero** modifications.
- M1's 4 named files (`monetization-config.js`, `license.js`, `tools/keygen.js`, `tests/license-config.test.js`) are genuine, complete, and match `PROJECT.md` contracts. (Other workspace changes belong to parallel M2 / E2E tracks.)

---

## 4. Final Verdict

**CLEAN** — All cryptographic checks, private-key leak checks, test-integrity checks, independent test execution (16/16 passing), and scope/workspace integrity checks passed with zero integrity violations.
