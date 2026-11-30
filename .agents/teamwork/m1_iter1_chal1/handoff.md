# Challenger 1 (`m1_iter1_chal1`) — Milestone M1 Adversarial Probe Report

## Verdict: **FAIL**

`license.js` passed all cryptographic, fuzzing, expiry-boundary, non-secure context, and storage edge-case probes (31/32 checks passed, 0 unhandled rejections), **but `tools/keygen.js` has a reproducible bug** when signing with a numeric epoch timestamp via `--expires <ms>` (e.g., `--expires 1900000000000`): `buildPayload()` explicitly validates `/^\d+$/` as a numeric timestamp, yet stores it as a string `"1900000000000"` in the signed payload, causing **both** `license.js` (`verifyLicenseKey`) and `tools/keygen.js --verify` to immediately reject the freshly signed key with `reason: "invalid_expiry"`.

---

## Blocking Finding

### Bug 1 — `tools/keygen.js` `buildPayload()` signs an unverifiable key when `--expires` is a numeric epoch string
- **Location**: `tools/keygen.js` lines 178–187
- **Root Cause**:
  ```js
  const parsed = Number.isFinite(Number(opts.expires)) && /^\d+$/.test(String(opts.expires))
    ? Number(opts.expires)
    : Date.parse(String(opts.expires));
  if (!Number.isFinite(parsed)) {
    throw new Error("Invalid --expires value: \"" + opts.expires + "\"");
  }
  expires = typeof opts.expires === "number" ? opts.expires : String(opts.expires);
  ```
  CLI arguments from `process.argv` are always strings. When a user runs `--sign --expires 1900000000000`, `/^\d+$/.test("1900000000000")` passes, `parsed` is `1900000000000`, and line 186 stores `"1900000000000"` (string) instead of `1900000000000` (number). When verified, `typeof payload.expires === "number"` is `false`, so `Date.parse("1900000000000")` evaluates to `NaN` → `invalid_expiry`.
- **Exact Reproduction**:
  ```bash
  TMP=$(mktemp -d)
  node tools/keygen.js --init-keys --out-dir "$TMP"
  KEY=$(node tools/keygen.js --sign --priv "$TMP/private.jwk.json" --tier pro --expires 1900000000000)
  node tools/keygen.js --verify "$KEY" --pub "$TMP/public.jwk.json"
  # Output: { "valid": false, "reason": "invalid_expiry", "payload": { ..., "expires": "1900000000000", ... } }
  # Exit code: 1
  rm -rf "$TMP"
  ```
- **Observed Probe Output**:
  ```
  [FAIL] [3.Expiry] keygen.js --sign --expires <epochMs-string> produces a verifiable key — license.js: valid=false reason=invalid_expiry (payload.expires="1900000000000"); keygen.js: valid=false reason=invalid_expiry
  ```
- **Recommended Fix**:
  In `tools/keygen.js` `buildPayload()`:
  ```js
  const isNumeric = /^\d+$/.test(String(opts.expires));
  const parsed = isNumeric ? Number(opts.expires) : Date.parse(String(opts.expires));
  if (!Number.isFinite(parsed)) {
    throw new Error("Invalid --expires value: \"" + opts.expires + "\"");
  }
  expires = isNumeric ? parsed : String(opts.expires);
  ```

---

## Informational Note (Non-Blocking)

- **Base64url unused trailing-bit malleability**: In `license.js` (`base64UrlDecode`, lines 78–117) and `tools/keygen.js` (`base64UrlDecode`, lines 69–108), non-zero unused trailing bits when `len % 4 === 2` (`(v1 & 0x0f) !== 0`) or `len % 4 === 3` (`(v2 & 0x03) !== 0`) are ignored. For a 64-byte signature (86 chars), changing the final char of `DEMO_KEYS.pro` from `w` to `x` decodes to the exact same 64 bytes and verifies as `valid: true`. This does not allow forging payload bytes or entitlements, but enforcing canonical zero trailing bits (RFC 4648 §3.5) is a quick hardening win if desired.

---

## Full Probe Execution Log

Temporary directory created via `mktemp -d /tmp/solidsay-m1-chal1-XXXXXX` (`/tmp/solidsay-m1-chal1-TtH5fO`), isolated probes executed, and directory removed (`rm -rf` verified via `CLEANUP_OK`). Zero repo files were modified.

### Probe 1 Command & Output
`node /tmp/solidsay-m1-chal1-TtH5fO/probe.js` (exit code 1):
```text
[PASS] [1.Crypto] DEMO_KEYS.pro verifies cleanly — valid=true, tier=pro, reason=none
[PASS] [1.Crypto] DEMO_KEYS.verified verifies cleanly — valid=true, tier=pro, reason=none
[PASS] [1.Crypto] DEMO_KEYS.team verifies cleanly — valid=true, tier=team, reason=none
[PASS] [1.Crypto] DEMO_KEYS.enterprise verifies cleanly — valid=true, tier=enterprise, reason=none
[PASS] [1.Crypto] DEMO_KEYS.education verifies cleanly — valid=true, tier=education, reason=none
[PASS] [1.Crypto] Single-bit flips across every byte of payload (241 bytes x 8 bits = 1928 probes) — accepted=0/1928
[PASS] [1.Crypto] Single-bit flips across every byte of signature (64 bytes x 8 bits = 512 probes) — accepted=0/512
[PASS] [1.Crypto] Swapped payload(pro)+sig(enterprise) & payload(enterprise)+sig(pro) rejected — r1=invalid_signature, r2=invalid_signature
[PASS] [1.Crypto] Key signed by different keypair (keygen --init-keys) rejected by default PUBLIC_KEY_JWK — valid=false, reason=invalid_signature
[PASS] [1.Crypto] Key signed by alt keypair accepted when verified against alt publicKeyJwk — valid=true, tier=enterprise, seats=99
[PASS] [1.Crypto] CLI keygen --verify rejects altKey against default PUBLIC_KEY_JWK (non-zero exit) — exit=1
[PASS] [1.Crypto] CLI keygen --verify --pub accepts altKey — valid=true
[PASS] [1.Crypto] Generated private.jwk.json has restrictive permissions (0600) — mode=0600
[PASS] [2.Fuzz] Parser & verify fuzz matrix (34 adversarial inputs) — all rejected cleanly without throwing
[PASS] [2.Fuzz] Prototype pollution payload does not pollute Object.prototype and fails signature check — polluted=false, verify.reason=invalid_signature
[PASS] [2.Fuzz] getEntitlements on __proto__ payload does not leak isAdmin — polluted2=false
[PASS] [3.Expiry] expires: null is perpetual (valid far in future) — valid=true
[PASS] [3.Expiry] expires: "" treated as perpetual without crashing — valid=true
[PASS] [3.Expiry] expires: "not-a-date" rejected as invalid_expiry & free entitlements — verify.reason=invalid_expiry, ent.tier=free
[PASS] [3.Expiry] expires: NaN in getEntitlements returns free entitlements — ent.tier=free, active=false
[PASS] [3.Expiry] Exact boundary: nowMs === expMs - 1 is VALID, nowMs === expMs is EXPIRED — before=true, exact=false(expired), after=false(expired)
[FAIL] [3.Expiry] keygen.js --sign --expires <epochMs-string> produces a verifiable key — license.js: valid=false reason=invalid_expiry (payload.expires="1900000000000"); keygen.js: valid=false reason=invalid_expiry
[PASS] [4.NonSecure] VM context with crypto.subtle === undefined resolves cleanly to crypto_unavailable — valid=false, reason=crypto_unavailable
[PASS] [4.NonSecure] VM context with no crypto & no TextDecoder resolves cleanly to crypto_unavailable — valid=false, reason=crypto_unavailable, payload.tier=pro
[PASS] [4.NonSecure] Node with globalThis.crypto.subtle = undefined resolves cleanly to crypto_unavailable — valid=false, reason=crypto_unavailable
[PASS] [4.NonSecure] Verification recovers immediately after crypto.subtle is restored — valid=true
[PASS] [5.Storage] loadStoredLicense handles throwing getItem cleanly — reason=no_license
[PASS] [5.Storage] saveLicenseKey handles throwing setItem cleanly (still returns valid with storage warning) — valid=true, warning=Demo license active (offline evaluation). License verified for this session, but browser storage is unavailable.
[PASS] [5.Storage] clearStoredLicense handles throwing removeItem cleanly — reason=cleared
[PASS] [5.Storage] storage = null handled cleanly across load/save/clear — load=no_license, save=true, clear=cleared
[PASS] [5.Storage] saveLicenseKey with invalid or expired key does NOT overwrite existing valid stored key — afterBad=true, afterExp=true, reload.tier=enterprise
[PASS] [Global] Zero unhandled promise rejections across entire adversarial suite — count=0
```

### Probe 2 Command & Output
`node /tmp/solidsay-m1-chal1-TtH5fO/probe2.js && rm -rf /tmp/solidsay-m1-chal1-TtH5fO && test ! -e /tmp/solidsay-m1-chal1-TtH5fO && echo "CLEANUP_OK"` (exit code 0):
```text
[INFO] Base64url unused trailing-bit flip on sig: origLast=w mutatedLast=x valid=true reason=none
[CHECK] VM fallback utf8DecodeFatal invalid bytes: ok=false error=invalid_json
[CHECK] Throwing localStorage getter: load=no_license clear=cleared
[CHECK] Malformed publicKeyJwk: valid=false reason=crypto_error
CLEANUP_OK
```
