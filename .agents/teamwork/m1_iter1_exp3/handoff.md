# M1 Explorer 3 Handoff — Node Crypto Environment, ECDSA P-256 Interop & Licensing Specification

## 1. Runtime Environment & Web Crypto Verification

Verified directly in `/home/antigravity/Kayers523-alt/solidsay`:
- **Node.js version**: `v22.23.5`
- **Available Web/Crypto globals in Node 22**:
  - `globalThis.crypto`: present (`true`)
  - `globalThis.crypto.subtle`: present (`true`)
  - `require('node:crypto').webcrypto.subtle`: present (`true`), strictly identical (`===`) to `globalThis.crypto.subtle`
  - `TextEncoder` / `TextDecoder`: globally available (`true`)
  - `atob` / `btoa`: globally available (`true`)

---

## 2. ECDSA P-256 Signing & Verification Interoperability

Empirically verified via `node -e` across Web Crypto `subtle` and Node `node:crypto`:

### 2.1 Key Format (Portable Minimal JWK)
- **Public key** (embedded in `license.js` as `PUBLIC_KEY_JWK`):
  ```js
  { kty: "EC", crv: "P-256", x: "<base64url-32B>", y: "<base64url-32B>" }
  ```
- **Private key** (stored locally by owner via `tools/keygen.js`, never committed):
  ```js
  { kty: "EC", crv: "P-256", x: "<base64url-32B>", y: "<base64url-32B>", d: "<base64url-32B>" }
  ```
- Stripping optional `key_ops` / `ext` fields produces a minimal portable JWK that imports cleanly in both Web Crypto (`subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"|"sign"])`) and Node `crypto.createPublicKey({ key: jwk, format: "jwk" })`.

### 2.2 Signature Format (Critical Interop Detail)
- **Web Crypto `ECDSA` + `SHA-256`** ALWAYS uses **IEEE P1363 raw `r || s`** — exactly **64 bytes** for P-256.
- **Node `crypto.sign("sha256", msg, privKey)`** defaults to **ASN.1 DER** (~70–72 bytes), which **FAILS** Web Crypto `subtle.verify` (empirically confirmed: `okNodeDerToSubtle: false`, `sigNodeDerLen: 70`).
- Passing `{ key: nodePriv, dsaEncoding: "ieee-p1363" }` produces 64-byte IEEE P1363 signatures that verify in Web Crypto (`okNodeP1363ToSubtle: true`).
- **Recommended cleanest zero-dep approach**:
  - Use `globalThis.crypto.subtle` (falling back to `require("node:crypto").webcrypto.subtle`) in **both** `tools/keygen.js` AND `license.js`!
  - Same algorithm descriptor on both sides:
    - Keygen: `subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])`
    - Sign: `subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, payloadBytes)`
    - Verify: `subtle.verify({ name: "ECDSA", hash: "SHA-256" }, publicKey, sigBytes, payloadBytes)`
  - Zero risk of DER vs P1363 mismatch, zero dependencies, 100% identical behavior in Node 22 and all modern browsers.
  - `license.js` should also reject any `sigBytes.length !== 64` early.

### 2.3 Pure-JS `base64url` Encode/Decode (No `Buffer`, No `atob`/`btoa`)
A self-contained `Uint8Array` table-based implementation works identically in browsers, Web Workers, and Node without `Buffer` or `btoa` UTF-16 binary-string bugs:
- Alphabet: `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_` (unpadded, RFC 4648 §5).
- Empirically verified 100% byte-for-byte match against `Buffer.from(bytes).toString("base64url")` and lossless round-trip.
- Decoder strictly validates:
  - Rejects non-string, empty string, or `str.length % 4 === 1`.
  - Rejects any character outside `[A-Za-z0-9_-]` (including `=`, `+`, `/`, whitespace).
  - Returns `null` on invalid input (never throws).

### 2.4 Deterministic Canonical JSON Serialization
Both `tools/keygen.js` and `license.js` should share the same recursive canonical JSON serializer (`canonicalJson(value)`):
- `null` / primitives (`boolean`, `number`, `string`): `JSON.stringify(value)`.
- Arrays: `"[" + value.map(v => v === undefined || typeof v === "function" || typeof v === "symbol" ? "null" : canonicalJson(v)).join(",") + "]"`.
- Plain objects: sort `Object.keys(value)` lexicographically, skip properties whose value is `undefined` / `function` / `symbol` (matching `JSON.stringify` semantics), serialize `"{" + keys.map(k => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}"`.
- Encode/decode UTF-8 via `new TextEncoder().encode(str)` and `new TextDecoder("utf-8", { fatal: true }).decode(bytes)` so malformed UTF-8 is rejected cleanly.
- Signing signs `payloadBytes = utf8Encode(canonicalJson(payload))`. Verification decodes `payloadBytes = base64UrlDecode(payloadB64)` and verifies `sigBytes` directly over `payloadBytes` (preserving exact signed bytes while ensuring any modification invalidates the signature).

### 2.5 Graceful Degradation When `crypto.subtle` Is Unavailable
In non-HTTPS `http://` (non-localhost) or restricted `file://` contexts, `crypto.subtle` is `undefined`.
- Resolve `subtle` via helper `getSubtle()` checking `globalThis.crypto?.subtle`, then `crypto?.subtle`, then Node `require("crypto").webcrypto?.subtle` (wrapped in `try/catch`).
- Cache the imported `CryptoKey` in a `WeakMap` keyed by the `subtle` instance (NOT a module-level singleton!) so unit tests that mock or remove `globalThis.crypto.subtle` always exercise the real fallback path.
- When `getSubtle()` returns `null`, `verifyLicenseKey(keyStr, nowMs)` **never throws**; it resolves to:
  ```js
  {
    valid: false,
    payload: parsed.ok ? parsed.payload : undefined,
    entitlements: getEntitlements(null, nowMs), // Free-tier entitlements
    reason: "crypto_unavailable",
    warning: "Web Crypto (crypto.subtle) is unavailable in this context. Serve over HTTPS or localhost to verify offline license keys."
  }
  ```

---

## 3. Payload Schema, `expires` Handling & Entitlement Matrix

### 3.1 Key Format & Payload Schema
- **Key string**: `SSAY-<base64url(canonicalJSON)>.<base64url(ecdsaP256Sig)>` (trimmed of surrounding whitespace before parsing).
- **Payload fields**:
  ```js
  {
    v: 1,                  // Required integer schema version (must be 1)
    id: "SSAY-PRO-0001",   // Required non-empty string license ID
    tier: "pro",           // Required: "free" | "pro" | "team" | "enterprise" | "education"
    org: "Acme Hardware",  // String (default "")
    email: "eng@acme.io",  // String (default "")
    seats: 1,              // Positive integer (default 1)
    verified: false,       // Boolean (SolidSay Verified add-on; implicit true for team/enterprise)
    packs: ["gpus", ...],  // Array of pack IDs (default [])
    issued: "2026-01-01T00:00:00Z", // ISO-8601 string or epoch ms
    expires: null,         // ISO-8601 string, epoch ms, or null (perpetual/lifetime)
    demo: true             // Optional boolean (true for built-in DEMO_KEYS)
  }
  ```
- **`DEMO_KEYS`**: `{ pro, verified, team, enterprise, education }` — all 5 are **real ECDSA P-256 signed keys** generated by `tools/keygen.js` against the matching private key for `PUBLIC_KEY_JWK`, with `demo: true` and `expires: null`.
  - `DEMO_KEYS.pro`: `tier: "pro", verified: false, seats: 1, packs: ["gpus", "power-electronics", "led-drivers"]`
  - `DEMO_KEYS.verified`: `tier: "pro", verified: true, seats: 1, packs: ["gpus", "power-electronics", "led-drivers"]`
  - `DEMO_KEYS.team`: `tier: "team", verified: true, seats: 5, packs: ["gpus", "power-electronics", "led-drivers"]`
  - `DEMO_KEYS.enterprise`: `tier: "enterprise", verified: true, seats: 25, packs: ["gpus", "power-electronics", "led-drivers"]`
  - `DEMO_KEYS.education`: `tier: "education", verified: false, seats: 30, packs: ["gpus", "power-electronics", "led-drivers"]`

### 3.2 `expires` Handling
- `nowMs` defaults to `Date.now()`.
- If `payload.expires == null || payload.expires === ""`: perpetual (never expires).
- Otherwise parse `expMs = typeof payload.expires === "number" ? payload.expires : Date.parse(payload.expires)`.
  - If `!Number.isFinite(expMs)`: invalid expiry → degraded to Free entitlements (`valid: false, reason: "invalid_expiry"`).
  - If `nowMs >= expMs`: expired → `getEntitlements` returns Free-tier entitlements (`active: false`, `tier: "free"`, `maxSavedProjects: 3`, all `features.* = false`), and `verifyLicenseKey` returns `{ valid: false, payload, entitlements: freeEntitlements, reason: "expired", warning: "License expired on ..." }`.

### 3.3 Exact `getEntitlements(payload, nowMs?)` Matrix

Return shape:
```js
{
  tier, active, isPro, isVerified, isTeam, isEnterprise, isEducation, isDemo,
  seats, org, packs, maxSavedProjects,
  features: {
    stepExport, batchExport, proPresetPacks, fullEngineeringPdf,
    comparisonReports, unlimitedProjects, verifiedSuite,
    privatePresetLibrary, onPremConfig, marketplaceImport
  }
}
```

| Field / Feature | `free` (or `null` / expired) | `pro` (`verified: false`) | `pro` + `verified: true` | `education` (`verified: false` / `true`) | `team` | `enterprise` |
|---|---|---|---|---|---|---|
| `tier` | `"free"` | `"pro"` | `"pro"` | `"education"` | `"team"` | `"enterprise"` |
| `active` | `false` | `true` | `true` | `true` | `true` | `true` |
| `isPro` | `false` | `true` | `true` | `true` | `true` | `true` |
| `isVerified` | `false` | `false` | `true` | `Boolean(p.verified)` | `true` | `true` |
| `isTeam` | `false` | `false` | `false` | `false` | `true` | `true` |
| `isEnterprise` | `false` | `false` | `false` | `false` | `false` | `true` |
| `isEducation` | `false` | `false` | `false` | `true` | `false` | `false` |
| `isDemo` | `false` | `Boolean(p.demo)` | `Boolean(p.demo)` | `Boolean(p.demo)` | `Boolean(p.demo)` | `Boolean(p.demo)` |
| `seats` | `1` | `p.seats \|\| 1` | `p.seats \|\| 1` | `p.seats \|\| 30` | `p.seats \|\| 5` | `p.seats \|\| 25` |
| `org` | `""` | `p.org \|\| ""` | `p.org \|\| ""` | `p.org \|\| ""` | `p.org \|\| ""` | `p.org \|\| ""` |
| `packs` | `[]` | `p.packs \|\| []` | `p.packs \|\| []` | `p.packs \|\| []` | `p.packs \|\| []` | `p.packs \|\| []` |
| `maxSavedProjects` | `3` | `Infinity` | `Infinity` | `Infinity` | `Infinity` | `Infinity` |
| `features.stepExport` | `false` | `true` | `true` | `true` | `true` | `true` |
| `features.batchExport` | `false` | `true` | `true` | `true` | `true` | `true` |
| `features.proPresetPacks` | `false` | `true` | `true` | `true` | `true` | `true` |
| `features.fullEngineeringPdf` | `false` | `true` | `true` | `true` | `true` | `true` |
| `features.comparisonReports` | `false` | `true` | `true` | `true` | `true` | `true` |
| `features.unlimitedProjects` | `false` | `true` | `true` | `true` | `true` | `true` |
| `features.verifiedSuite` | `false` | `false` | `true` | `Boolean(p.verified)` | `true` | `true` |
| `features.privatePresetLibrary` | `false` | `false` | `false` | `false` | `true` | `true` |
| `features.onPremConfig` | `false` | `false` | `false` | `false` | `true` | `true` |
| `features.marketplaceImport` | `false` | `true` | `true` | `true` | `true` | `true` |

### 3.4 Storage Helpers (`STORAGE_KEY = "solidsay_license_v1"`)
- `saveLicenseKey(keyStr, storage?)`: verifies first; only calls `storage.setItem(STORAGE_KEY, keyStr.trim())` if `result.valid === true`. Never overwrites a valid key with an invalid/expired one.
- `loadStoredLicense(storage?)`: reads `STORAGE_KEY`; if missing or storage inaccessible, returns `{ valid: false, entitlements: freeEntitlements, reason: "no_license" }`; otherwise returns `await verifyLicenseKey(raw)`.
- `clearStoredLicense(storage?)`: removes `STORAGE_KEY` (in `try/catch`) and synchronously returns `{ valid: false, entitlements: freeEntitlements, reason: "cleared" }`.

---

## 4. Important Discovery: Existing Test Runner Is Synchronous!
Inspecting `tests/harness.js` and `tests/run-tests.js`:
- `tests/harness.js` `test(name, fn)` executes `fn()` synchronously and does **not** await returned Promises.
- `tests/run-tests.js` synchronously `require()`s every `*.test.js` and immediately prints `results.pass` / `results.fail` and exits.
- **Implication for `tests/license-config.test.js`**: Because `verifyLicenseKey`, `loadStoredLicense`, and `saveLicenseKey` return Promises, either:
  1. Extend `tests/harness.js` + `tests/run-tests.js` (backward-compatibly) to support `async` test functions (queuing promises and awaiting them before printing summary/exiting), **OR**
  2. Ensure `tests/license-config.test.js` registers async tests via an async-aware helper if `harness.js` is updated.
  Updating `tests/harness.js` + `tests/run-tests.js` to await promises returned by `test(name, async () => ...)` while keeping 100% compatibility with all 51 existing synchronous tests is the cleanest solution (and will also be needed in M3 for `verified.js`'s `async runVerifiedSuite`).
