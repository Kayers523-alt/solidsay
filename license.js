/* =====================================================================
   SolidSay · license.js
   100% offline ECDSA P-256 license key verification & entitlement engine.

   - Zero dependencies, zero network calls (CSP connect-src 'self' safe).
   - Loads as a classic <script> (exposes window.SolidSayLicense) or as
     a CommonJS module (module.exports) for Node tests & tools/keygen.js.
   - Key format: SSAY-<base64url(canonicalJSON)>.<base64url(ecdsaP256Sig)>
   ===================================================================== */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SolidSayLicense = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const STORAGE_KEY = "solidsay_license_v1";
  const VALID_TIERS = ["free", "pro", "team", "enterprise", "education"];

  /* ------------------------------------------------------------------ */
  /* Embedded ECDSA P-256 Public Key (generated via tools/keygen.js)    */
  /* ------------------------------------------------------------------ */
  const PUBLIC_KEY_JWK = {
    kty: "EC",
    crv: "P-256",
    x: "vm3KeQ32if6CfV-PwKoXynKhKTffYMv970ZInVvhx4A",
    y: "4LmydCWjuwLTQ6XTOz2CGm30qqOOQVZjYaW535GrFoU"
  };

  /* ------------------------------------------------------------------ */
  /* Built-in Cryptographically Signed Offline Demo Keys (demo: true)   */
  /* ------------------------------------------------------------------ */
  const DEMO_KEYS = {
    pro: "SSAY-eyJkZW1vIjp0cnVlLCJlbWFpbCI6ImRlbW9Ac29saWRzYXkuZGV2IiwiZXhwaXJlcyI6bnVsbCwiaWQiOiJTU0FZLURFTU8tUFJPLTAwMDEiLCJpc3N1ZWQiOiIyMDI2LTAxLTAxVDAwOjAwOjAwWiIsIm9yZyI6IlNvbGlkU2F5IE9mZmxpbmUgRGVtbyIsInBhY2tzIjpbImdwdXMiLCJwb3dlci1lbGVjdHJvbmljcyIsImxlZC1kcml2ZXJzIl0sInNlYXRzIjoxLCJ0aWVyIjoicHJvIiwidiI6MSwidmVyaWZpZWQiOmZhbHNlfQ.FHLIrNN_q2IqUBGVEqxXVvkCNOhhsDstyuiM7_erCskrvea4IAwKy9npeCtOir6_IIhLXGU9XHox9aGLLi1W7w",
    verified: "SSAY-eyJkZW1vIjp0cnVlLCJlbWFpbCI6InZlcmlmaWVkLWRlbW9Ac29saWRzYXkuZGV2IiwiZXhwaXJlcyI6bnVsbCwiaWQiOiJTU0FZLURFTU8tVkVSSUZJRUQtMDAwMSIsImlzc3VlZCI6IjIwMjYtMDEtMDFUMDA6MDA6MDBaIiwib3JnIjoiU29saWRTYXkgVmVyaWZpZWQgRGVtbyIsInBhY2tzIjpbImdwdXMiLCJwb3dlci1lbGVjdHJvbmljcyIsImxlZC1kcml2ZXJzIl0sInNlYXRzIjoxLCJ0aWVyIjoicHJvIiwidiI6MSwidmVyaWZpZWQiOnRydWV9.K755YeZmHevjPHvwBlopdtYgIbSUCi6j7v0MhJZACllHWaQFLNfenpbFkg4y1hg0a83dU50Kqbwr5iakTtQDJQ",
    team: "SSAY-eyJkZW1vIjp0cnVlLCJlbWFpbCI6InRlYW0tZGVtb0Bzb2xpZHNheS5kZXYiLCJleHBpcmVzIjpudWxsLCJpZCI6IlNTQVktREVNTy1URUFNLTAwMDEiLCJpc3N1ZWQiOiIyMDI2LTAxLTAxVDAwOjAwOjAwWiIsIm9yZyI6IlNvbGlkU2F5IFRlYW0gRGVtbyIsInBhY2tzIjpbImdwdXMiLCJwb3dlci1lbGVjdHJvbmljcyIsImxlZC1kcml2ZXJzIl0sInNlYXRzIjo1LCJ0aWVyIjoidGVhbSIsInYiOjEsInZlcmlmaWVkIjp0cnVlfQ.N0anTFPhFodBlCGow1bfS_c3KdJdHKEy32fIpKu_H7A-u8yhuo1vwPgYeYsjU5VLTkVOPk9SRwGJTkD4eNUs4A",
    enterprise: "SSAY-eyJkZW1vIjp0cnVlLCJlbWFpbCI6ImVudGVycHJpc2UtZGVtb0Bzb2xpZHNheS5kZXYiLCJleHBpcmVzIjpudWxsLCJpZCI6IlNTQVktREVNTy1FTlQtMDAwMSIsImlzc3VlZCI6IjIwMjYtMDEtMDFUMDA6MDA6MDBaIiwib3JnIjoiU29saWRTYXkgRW50ZXJwcmlzZSBEZW1vIiwicGFja3MiOlsiZ3B1cyIsInBvd2VyLWVsZWN0cm9uaWNzIiwibGVkLWRyaXZlcnMiXSwic2VhdHMiOjI1LCJ0aWVyIjoiZW50ZXJwcmlzZSIsInYiOjEsInZlcmlmaWVkIjp0cnVlfQ.f7EkSJYYhBXVXstotHZ9Fy3jQTHJXCnKJLGTUrUfTYxwbbjXRrPhpkRg0uzolOzfMFRGNn8DgRHdgFH2AI1zmg",
    education: "SSAY-eyJkZW1vIjp0cnVlLCJlbWFpbCI6ImVkdS1kZW1vQHNvbGlkc2F5LmRldiIsImV4cGlyZXMiOm51bGwsImlkIjoiU1NBWS1ERU1PLUVEVS0wMDAxIiwiaXNzdWVkIjoiMjAyNi0wMS0wMVQwMDowMDowMFoiLCJvcmciOiJTb2xpZFNheSBVbml2ZXJzaXR5IExhYiBEZW1vIiwicGFja3MiOlsiZ3B1cyIsInBvd2VyLWVsZWN0cm9uaWNzIiwibGVkLWRyaXZlcnMiXSwic2VhdHMiOjMwLCJ0aWVyIjoiZWR1Y2F0aW9uIiwidiI6MSwidmVyaWZpZWQiOmZhbHNlfQ.irJTlY_fqG-_u-mAgndDYWuyiEMkywuJCu3-3aRLlR1YFppSD2eL-dmvHsBD0RQfI2ejZsq2Ieu5oWKEf1_IWA"
  };

  /* ------------------------------------------------------------------ */
  /* Pure-JS base64url & Canonical JSON                                 */
  /* ------------------------------------------------------------------ */
  const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const B64_LOOKUP = (function () {
    const map = new Int16Array(128);
    map.fill(-1);
    for (let i = 0; i < B64_ALPHABET.length; i++) {
      map[B64_ALPHABET.charCodeAt(i)] = i;
    }
    return map;
  })();

  function base64UrlEncode(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let out = "";
    let i = 0;
    for (; i + 2 < u8.length; i += 3) {
      const n = (u8[i] << 16) | (u8[i + 1] << 8) | u8[i + 2];
      out += B64_ALPHABET[(n >>> 18) & 63] +
             B64_ALPHABET[(n >>> 12) & 63] +
             B64_ALPHABET[(n >>> 6) & 63] +
             B64_ALPHABET[n & 63];
    }
    const rem = u8.length - i;
    if (rem === 1) {
      const n = u8[i];
      out += B64_ALPHABET[(n >>> 2) & 63] + B64_ALPHABET[(n << 4) & 63];
    } else if (rem === 2) {
      const n = (u8[i] << 8) | u8[i + 1];
      out += B64_ALPHABET[(n >>> 10) & 63] +
             B64_ALPHABET[(n >>> 4) & 63] +
             B64_ALPHABET[(n << 2) & 63];
    }
    return out;
  }

  function base64UrlDecode(str) {
    if (typeof str !== "string" || str.length === 0 || (str.length % 4) === 1) {
      return null;
    }
    const len = str.length;
    const outLen = Math.floor((len * 3) / 4);
    const out = new Uint8Array(outLen);
    let outIdx = 0;
    let i = 0;

    while (i < len) {
      const c0 = str.charCodeAt(i++);
      const c1 = str.charCodeAt(i++);
      const v0 = c0 < 128 ? B64_LOOKUP[c0] : -1;
      const v1 = c1 < 128 ? B64_LOOKUP[c1] : -1;
      if (v0 < 0 || v1 < 0) return null;

      if (i >= len) {
        if ((v1 & 0x0f) !== 0) return null;
        out[outIdx++] = (v0 << 2) | (v1 >>> 4);
        break;
      }
      const c2 = str.charCodeAt(i++);
      const v2 = c2 < 128 ? B64_LOOKUP[c2] : -1;
      if (v2 < 0) return null;

      if (i >= len) {
        if ((v2 & 0x03) !== 0) return null;
        out[outIdx++] = (v0 << 2) | (v1 >>> 4);
        out[outIdx++] = ((v1 & 15) << 4) | (v2 >>> 2);
        break;
      }
      const c3 = str.charCodeAt(i++);
      const v3 = c3 < 128 ? B64_LOOKUP[c3] : -1;
      if (v3 < 0) return null;

      out[outIdx++] = (v0 << 2) | (v1 >>> 4);
      out[outIdx++] = ((v1 & 15) << 4) | (v2 >>> 2);
      out[outIdx++] = ((v2 & 3) << 6) | v3;
    }
    return out.subarray(0, outIdx);
  }

  function canonicalJson(value) {
    if (value === null || typeof value !== "object") {
      return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
      return "[" + value.map(function (v) {
        if (v === undefined || typeof v === "function" || typeof v === "symbol") {
          return "null";
        }
        return canonicalJson(v);
      }).join(",") + "]";
    }
    const keys = Object.keys(value).sort();
    const parts = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = value[k];
      if (v === undefined || typeof v === "function" || typeof v === "symbol") {
        continue;
      }
      parts.push(JSON.stringify(k) + ":" + canonicalJson(v));
    }
    return "{" + parts.join(",") + "}";
  }

  function utf8DecodeFatal(bytes) {
    if (typeof TextDecoder === "function") {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    }
    // Pure-JS fallback for minimal environments lacking TextDecoder
    let out = "";
    let i = 0;
    while (i < bytes.length) {
      const b0 = bytes[i++];
      if (b0 < 0x80) {
        out += String.fromCharCode(b0);
      } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
        const b1 = bytes[i++];
        if ((b1 & 0xc0) !== 0x80) throw new Error("Invalid UTF-8");
        out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
      } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
        const b1 = bytes[i++];
        const b2 = bytes[i++];
        if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) throw new Error("Invalid UTF-8");
        out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
      } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
        const b1 = bytes[i++];
        const b2 = bytes[i++];
        const b3 = bytes[i++];
        if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) throw new Error("Invalid UTF-8");
        let cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
        cp -= 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      } else {
        throw new Error("Invalid UTF-8");
      }
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Dynamic Web Crypto Resolution & Per-Subtle Key Cache               */
  /* ------------------------------------------------------------------ */
  const subtleKeyCache = new WeakMap();

  function getSubtle() {
    try {
      if (typeof globalThis !== "undefined" && "crypto" in globalThis) {
        return (globalThis.crypto && globalThis.crypto.subtle) ? globalThis.crypto.subtle : null;
      }
      if (typeof crypto !== "undefined" && crypto && crypto.subtle) {
        return crypto.subtle;
      }
      if (typeof require === "function") {
        const nc = require("crypto");
        if (nc && nc.webcrypto && nc.webcrypto.subtle) {
          return nc.webcrypto.subtle;
        }
      }
    } catch (e) {
      return null;
    }
    return null;
  }

  async function importPublicKey(subtle, jwk) {
    const clean = {
      kty: jwk.kty,
      crv: jwk.crv,
      x: jwk.x,
      y: jwk.y
    };
    const cacheKey = clean.kty + "|" + clean.crv + "|" + clean.x + "|" + clean.y;
    let map = subtleKeyCache.get(subtle);
    if (!map) {
      map = new Map();
      subtleKeyCache.set(subtle, map);
    }
    if (map.has(cacheKey)) {
      return map.get(cacheKey);
    }
    const key = await subtle.importKey(
      "jwk",
      clean,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    map.set(cacheKey, key);
    return key;
  }

  /* ------------------------------------------------------------------ */
  /* Parsing & Schema Validation (never throws)                         */
  /* ------------------------------------------------------------------ */
  function parseLicenseKey(keyStr) {
    if (typeof keyStr !== "string") {
      return { ok: false, error: "invalid_type" };
    }
    const trimmed = keyStr.trim();
    if (!trimmed) {
      return { ok: false, error: "empty_key" };
    }
    if (trimmed.indexOf("SSAY-") !== 0) {
      return { ok: false, error: "invalid_prefix" };
    }
    const body = trimmed.slice(5);
    const dotIdx = body.indexOf(".");
    if (dotIdx <= 0 || dotIdx !== body.lastIndexOf(".") || dotIdx === body.length - 1) {
      return { ok: false, error: "malformed_format" };
    }

    const payloadB64 = body.slice(0, dotIdx);
    const sigB64 = body.slice(dotIdx + 1);
    const payloadBytes = base64UrlDecode(payloadB64);
    if (!payloadBytes) {
      return { ok: false, error: "invalid_payload_encoding" };
    }
    const sigBytes = base64UrlDecode(sigB64);
    if (!sigBytes || sigBytes.length !== 64) {
      return { ok: false, error: "invalid_signature_encoding" };
    }

    let payload;
    try {
      const jsonStr = utf8DecodeFatal(payloadBytes);
      payload = JSON.parse(jsonStr);
    } catch (e) {
      return { ok: false, error: "invalid_json" };
    }

    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return { ok: false, error: "invalid_payload" };
    }
    if (payload.v !== 1) {
      return { ok: false, error: "unsupported_version" };
    }
    if (typeof payload.id !== "string" || !payload.id.trim()) {
      return { ok: false, error: "missing_id" };
    }
    if (typeof payload.tier !== "string" || VALID_TIERS.indexOf(payload.tier) === -1) {
      return { ok: false, error: "invalid_tier" };
    }

    return {
      ok: true,
      payload: payload,
      sigBytes: sigBytes,
      payloadBytes: payloadBytes
    };
  }

  /* ------------------------------------------------------------------ */
  /* Expiry & Entitlements Matrix                                       */
  /* ------------------------------------------------------------------ */
  function parseExpiryMs(expires) {
    if (expires === null || expires === undefined || expires === "") {
      return { perpetual: true, valid: true, expMs: null };
    }
    const expMs = typeof expires === "number" ? expires : Date.parse(String(expires));
    if (!Number.isFinite(expMs)) {
      return { perpetual: false, valid: false, expMs: NaN };
    }
    return { perpetual: false, valid: true, expMs: expMs };
  }

  function makeFreeEntitlements() {
    return {
      tier: "free",
      active: false,
      isPro: false,
      isVerified: false,
      isTeam: false,
      isEnterprise: false,
      isEducation: false,
      isDemo: false,
      seats: 1,
      org: "",
      packs: [],
      maxSavedProjects: 3,
      features: {
        stepExport: false,
        batchExport: false,
        proPresetPacks: false,
        fullEngineeringPdf: false,
        comparisonReports: false,
        unlimitedProjects: false,
        verifiedSuite: false,
        privatePresetLibrary: false,
        onPremConfig: false,
        marketplaceImport: false
      }
    };
  }

  function getEntitlements(payload, nowMs) {
    if (!payload || typeof payload !== "object" || VALID_TIERS.indexOf(payload.tier) === -1) {
      return makeFreeEntitlements();
    }
    if (payload.tier === "free") {
      return makeFreeEntitlements();
    }

    const now = (typeof nowMs === "number" && Number.isFinite(nowMs)) ? nowMs : Date.now();
    const exp = parseExpiryMs(payload.expires);
    if (!exp.valid || (!exp.perpetual && now >= exp.expMs)) {
      return makeFreeEntitlements();
    }

    const tier = payload.tier;
    const isTeam = tier === "team" || tier === "enterprise";
    const isEnterprise = tier === "enterprise";
    const isEducation = tier === "education";
    const isPro = tier === "pro" || tier === "team" || tier === "enterprise" || tier === "education";
    const isVerified = isTeam || Boolean(payload.verified);
    const defaultSeats = tier === "team" ? 5 : tier === "enterprise" ? 25 : tier === "education" ? 30 : 1;
    const seats = (typeof payload.seats === "number" && Number.isFinite(payload.seats) && payload.seats > 0)
      ? Math.floor(payload.seats)
      : defaultSeats;
    const org = typeof payload.org === "string" ? payload.org : "";
    const packs = Array.isArray(payload.packs)
      ? payload.packs.filter(function (p) { return typeof p === "string" && p.length > 0; })
      : [];

    return {
      tier: tier,
      active: true,
      isPro: isPro,
      isVerified: isVerified,
      isTeam: isTeam,
      isEnterprise: isEnterprise,
      isEducation: isEducation,
      isDemo: Boolean(payload.demo),
      seats: seats,
      org: org,
      packs: packs,
      maxSavedProjects: Infinity,
      features: {
        stepExport: isPro,
        batchExport: isPro,
        proPresetPacks: isPro,
        fullEngineeringPdf: isPro,
        comparisonReports: isPro,
        unlimitedProjects: isPro,
        verifiedSuite: isVerified,
        privatePresetLibrary: isTeam,
        onPremConfig: isTeam,
        marketplaceImport: isPro
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Cryptographic Verification (async, never throws)                   */
  /* ------------------------------------------------------------------ */
  async function verifyLicenseKey(keyStr, nowMs, opts) {
    const now = (typeof nowMs === "number" && Number.isFinite(nowMs)) ? nowMs : Date.now();
    const freeEntitlements = makeFreeEntitlements();

    const parsed = parseLicenseKey(keyStr);
    if (!parsed.ok) {
      return {
        valid: false,
        entitlements: freeEntitlements,
        reason: parsed.error
      };
    }

    const subtle = getSubtle();
    if (!subtle) {
      return {
        valid: false,
        payload: parsed.payload,
        entitlements: freeEntitlements,
        reason: "crypto_unavailable",
        warning: "Web Crypto (crypto.subtle) is unavailable in this context. Serve over HTTPS or localhost to verify offline license keys."
      };
    }

    const pubJwk = (opts && opts.publicKeyJwk) ? opts.publicKeyJwk : PUBLIC_KEY_JWK;
    let sigValid = false;
    try {
      const pubKey = await importPublicKey(subtle, pubJwk);
      sigValid = await subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        pubKey,
        parsed.sigBytes,
        parsed.payloadBytes
      );
    } catch (e) {
      return {
        valid: false,
        payload: parsed.payload,
        entitlements: freeEntitlements,
        reason: "crypto_error",
        warning: e && e.message ? e.message : "Signature verification failed."
      };
    }

    if (!sigValid) {
      return {
        valid: false,
        payload: parsed.payload,
        entitlements: freeEntitlements,
        reason: "invalid_signature"
      };
    }

    const exp = parseExpiryMs(parsed.payload.expires);
    if (!exp.valid) {
      return {
        valid: false,
        payload: parsed.payload,
        entitlements: freeEntitlements,
        reason: "invalid_expiry"
      };
    }
    if (!exp.perpetual && now >= exp.expMs) {
      return {
        valid: false,
        payload: parsed.payload,
        entitlements: freeEntitlements,
        reason: "expired",
        warning: "License expired on " + new Date(exp.expMs).toISOString() + "."
      };
    }

    const result = {
      valid: true,
      payload: parsed.payload,
      entitlements: getEntitlements(parsed.payload, now)
    };
    if (parsed.payload.demo) {
      result.warning = "Demo license active (offline evaluation).";
    }
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Storage Helpers (localStorage-compatible, never throw)             */
  /* ------------------------------------------------------------------ */
  function resolveStorage(storage) {
    if (storage !== undefined) return storage;
    try {
      if (typeof localStorage !== "undefined") return localStorage;
    } catch (e) {
      return null;
    }
    return null;
  }

  async function loadStoredLicense(storage, nowMs, opts) {
    const store = resolveStorage(storage);
    let raw = null;
    if (store && typeof store.getItem === "function") {
      try {
        raw = store.getItem(STORAGE_KEY);
      } catch (e) {
        raw = null;
      }
    }
    if (!raw || typeof raw !== "string" || !raw.trim()) {
      return {
        valid: false,
        entitlements: makeFreeEntitlements(),
        reason: "no_license"
      };
    }
    return verifyLicenseKey(raw, nowMs, opts);
  }

  async function saveLicenseKey(keyStr, storage, nowMs, opts) {
    const result = await verifyLicenseKey(keyStr, nowMs, opts);
    if (result.valid) {
      const store = resolveStorage(storage);
      if (store && typeof store.setItem === "function") {
        try {
          store.setItem(STORAGE_KEY, String(keyStr).trim());
        } catch (e) {
          result.warning = (result.warning ? result.warning + " " : "") +
            "License verified for this session, but browser storage is unavailable.";
        }
      }
    }
    return result;
  }

  function clearStoredLicense(storage) {
    const store = resolveStorage(storage);
    if (store && typeof store.removeItem === "function") {
      try {
        store.removeItem(STORAGE_KEY);
      } catch (e) {
        // ignore storage errors
      }
    }
    return {
      valid: false,
      entitlements: makeFreeEntitlements(),
      reason: "cleared"
    };
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    PUBLIC_KEY_JWK: PUBLIC_KEY_JWK,
    DEMO_KEYS: DEMO_KEYS,
    base64UrlEncode: base64UrlEncode,
    base64UrlDecode: base64UrlDecode,
    canonicalJson: canonicalJson,
    parseLicenseKey: parseLicenseKey,
    verifyLicenseKey: verifyLicenseKey,
    getEntitlements: getEntitlements,
    loadStoredLicense: loadStoredLicense,
    saveLicenseKey: saveLicenseKey,
    clearStoredLicense: clearStoredLicense
  };
});
