#!/usr/bin/env node
/* =====================================================================
   SolidSay · tools/keygen.js
   Owner-only zero-dependency Node CLI for generating ECDSA P-256 keys,
   signing offline license keys (SSAY-<payload>.<sig>), and verifying them.

   Uses Web Crypto API (crypto.subtle) so signatures are 64-byte IEEE P1363
   ECDSA P-256 (SHA-256), 100% compatible with browser license.js.

   NEVER commit generated private keys to git!

   Usage:
     node tools/keygen.js --init-keys --out-dir /tmp/solidsay-keys
     node tools/keygen.js --init-keys --pub /tmp/pub.jwk.json --priv /tmp/priv.jwk.json
     node tools/keygen.js --sign --priv /tmp/priv.jwk.json --tier pro --org "Acme" --email "a@acme.io" --seats 1 --verified --packs gpus,power-electronics --expires 2027-12-31T23:59:59Z
     node tools/keygen.js --verify "SSAY-..." [--pub /tmp/pub.jwk.json]
   ===================================================================== */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const nodeCrypto = require("node:crypto");

const VALID_TIERS = ["free", "pro", "team", "enterprise", "education"];
const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64_LOOKUP = (function () {
  const map = new Int16Array(128);
  map.fill(-1);
  for (let i = 0; i < B64_ALPHABET.length; i++) {
    map[B64_ALPHABET.charCodeAt(i)] = i;
  }
  return map;
})();

function getSubtle() {
  if (typeof globalThis !== "undefined" && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto.subtle;
  }
  if (nodeCrypto && nodeCrypto.webcrypto && nodeCrypto.webcrypto.subtle) {
    return nodeCrypto.webcrypto.subtle;
  }
  throw new Error("Web Crypto API (crypto.subtle) is not available in this Node runtime.");
}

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

async function generateKeyPair() {
  const subtle = getSubtle();
  const pair = await subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const rawPub = await subtle.exportKey("jwk", pair.publicKey);
  const rawPriv = await subtle.exportKey("jwk", pair.privateKey);
  const publicKeyJwk = {
    kty: rawPub.kty,
    crv: rawPub.crv,
    x: rawPub.x,
    y: rawPub.y
  };
  const privateKeyJwk = {
    kty: rawPriv.kty,
    crv: rawPriv.crv,
    x: rawPriv.x,
    y: rawPriv.y,
    d: rawPriv.d
  };
  return { publicKeyJwk: publicKeyJwk, privateKeyJwk: privateKeyJwk };
}

function buildPayload(opts) {
  const tier = opts.tier || "pro";
  if (VALID_TIERS.indexOf(tier) === -1) {
    throw new Error("Invalid --tier \"" + tier + "\". Expected one of: " + VALID_TIERS.join(", "));
  }
  const defaultSeats = tier === "team" ? 5 : tier === "enterprise" ? 25 : tier === "education" ? 30 : 1;
  const seats = opts.seats != null ? Number(opts.seats) : defaultSeats;
  if (!Number.isInteger(seats) || seats < 1) {
    throw new Error("Invalid --seats value: must be a positive integer.");
  }

  let packs = [];
  if (Array.isArray(opts.packs)) {
    packs = opts.packs.map(function (s) { return String(s).trim(); }).filter(Boolean);
  } else if (typeof opts.packs === "string" && opts.packs.trim()) {
    packs = opts.packs.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
  }

  let expires = null;
  if (opts.expires !== undefined && opts.expires !== null && opts.expires !== "" && opts.expires !== "null") {
    const rawExpires = String(opts.expires).trim();
    const isNumeric = /^\d+$/.test(rawExpires);
    const parsed = isNumeric ? Number(rawExpires) : Date.parse(rawExpires);
    if (!Number.isFinite(parsed)) {
      throw new Error("Invalid --expires value: \"" + opts.expires + "\"");
    }
    expires = isNumeric ? parsed : rawExpires;
  }

  const randomHex = nodeCrypto.randomBytes(4).toString("hex").toUpperCase();
  const id = (opts.id && String(opts.id).trim()) || ("SSAY-" + tier.toUpperCase() + "-" + randomHex);
  const issued = (opts.issued && String(opts.issued).trim()) || new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

  const payload = {
    v: 1,
    id: id,
    tier: tier,
    org: typeof opts.org === "string" ? opts.org : "",
    email: typeof opts.email === "string" ? opts.email : "",
    seats: seats,
    verified: Boolean(opts.verified),
    packs: packs,
    issued: issued,
    expires: expires
  };
  if (opts.demo) {
    payload.demo = true;
  }
  return payload;
}

async function signPayload(payload, privateKeyJwk) {
  if (!privateKeyJwk || privateKeyJwk.kty !== "EC" || privateKeyJwk.crv !== "P-256" || !privateKeyJwk.d) {
    throw new Error("Invalid ECDSA P-256 private key JWK.");
  }
  const subtle = getSubtle();
  const cleanPriv = {
    kty: privateKeyJwk.kty,
    crv: privateKeyJwk.crv,
    x: privateKeyJwk.x,
    y: privateKeyJwk.y,
    d: privateKeyJwk.d
  };
  const privKey = await subtle.importKey(
    "jwk",
    cleanPriv,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  const canon = canonicalJson(payload);
  const payloadBytes = new TextEncoder().encode(canon);
  const sigBuf = await subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privKey,
    payloadBytes
  );
  const sigBytes = new Uint8Array(sigBuf);
  if (sigBytes.length !== 64) {
    throw new Error("Unexpected ECDSA P-256 signature length: " + sigBytes.length);
  }
  return "SSAY-" + base64UrlEncode(payloadBytes) + "." + base64UrlEncode(sigBytes);
}

async function verifyKey(keyStr, publicKeyJwk, nowMs) {
  if (typeof keyStr !== "string") {
    return { valid: false, reason: "invalid_type" };
  }
  const trimmed = keyStr.trim();
  if (!trimmed.startsWith("SSAY-")) {
    return { valid: false, reason: "invalid_prefix" };
  }
  const body = trimmed.slice(5);
  const dotIdx = body.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== body.lastIndexOf(".") || dotIdx === body.length - 1) {
    return { valid: false, reason: "malformed_format" };
  }
  const payloadB64 = body.slice(0, dotIdx);
  const sigB64 = body.slice(dotIdx + 1);
  const payloadBytes = base64UrlDecode(payloadB64);
  const sigBytes = base64UrlDecode(sigB64);
  if (!payloadBytes || !sigBytes || sigBytes.length !== 64) {
    return { valid: false, reason: "invalid_encoding" };
  }

  let payload;
  try {
    const jsonStr = new TextDecoder("utf-8", { fatal: true }).decode(payloadBytes);
    payload = JSON.parse(jsonStr);
  } catch (e) {
    return { valid: false, reason: "invalid_json" };
  }
  if (!payload || typeof payload !== "object" || payload.v !== 1 ||
      typeof payload.id !== "string" || !payload.id.trim() ||
      VALID_TIERS.indexOf(payload.tier) === -1) {
    return { valid: false, reason: "invalid_schema", payload: payload };
  }

  const subtle = getSubtle();
  const cleanPub = {
    kty: publicKeyJwk.kty,
    crv: publicKeyJwk.crv,
    x: publicKeyJwk.x,
    y: publicKeyJwk.y
  };
  const pubKey = await subtle.importKey(
    "jwk",
    cleanPub,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"]
  );
  const sigOk = await subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    pubKey,
    sigBytes,
    payloadBytes
  );
  if (!sigOk) {
    return { valid: false, reason: "invalid_signature", payload: payload };
  }

  const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
  if (payload.expires !== null && payload.expires !== undefined && payload.expires !== "") {
    const expMs = typeof payload.expires === "number" ? payload.expires : Date.parse(payload.expires);
    if (!Number.isFinite(expMs)) {
      return { valid: false, reason: "invalid_expiry", payload: payload };
    }
    if (now >= expMs) {
      return { valid: false, reason: "expired", payload: payload };
    }
  }

  return { valid: true, payload: payload };
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === "--init-keys" || tok === "--sign" || tok === "--verified" || tok === "--demo" || tok === "--help" || tok === "-h") {
      args[tok.replace(/^-+/, "")] = true;
    } else if (tok.startsWith("--")) {
      const key = tok.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else {
      args._.push(tok);
    }
  }
  return args;
}

function printUsage() {
  console.log([
    "SolidSay Offline License Keygen (ECDSA P-256)",
    "",
    "Commands:",
    "  --init-keys [--out-dir <dir>] [--pub <file>] [--priv <file>]",
    "  --sign --priv <priv.jwk.json> --tier <free|pro|team|enterprise|education>",
    "         [--id <id>] [--org <org>] [--email <email>] [--seats <n>]",
    "         [--verified] [--packs <csv>] [--issued <iso>] [--expires <iso|null>] [--demo]",
    "  --verify <SSAY-...> [--pub <pub.jwk.json>]"
  ].join("\n"));
}

async function runCli(argv) {
  const args = parseArgs(argv);

  if (args.help || args.h || (!args["init-keys"] && !args.sign && !args.verify)) {
    printUsage();
    process.exit(args.help || args.h ? 0 : 1);
  }

  if (args["init-keys"]) {
    const pair = await generateKeyPair();
    let pubPath = args.pub || null;
    let privPath = args.priv || null;
    if (args["out-dir"]) {
      const outDir = path.resolve(args["out-dir"]);
      fs.mkdirSync(outDir, { recursive: true });
      if (!pubPath) pubPath = path.join(outDir, "public.jwk.json");
      if (!privPath) privPath = path.join(outDir, "private.jwk.json");
    }
    if (pubPath || privPath) {
      if (pubPath) {
        fs.mkdirSync(path.dirname(path.resolve(pubPath)), { recursive: true });
        fs.writeFileSync(pubPath, JSON.stringify(pair.publicKeyJwk, null, 2) + "\n", "utf8");
      }
      if (privPath) {
        fs.mkdirSync(path.dirname(path.resolve(privPath)), { recursive: true });
        fs.writeFileSync(privPath, JSON.stringify(pair.privateKeyJwk, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
      }
      console.log(JSON.stringify({ publicKeyPath: pubPath, privateKeyPath: privPath, publicKeyJwk: pair.publicKeyJwk }, null, 2));
    } else {
      console.log(JSON.stringify(pair, null, 2));
    }
    return;
  }

  if (args.sign) {
    if (!args.priv || typeof args.priv !== "string") {
      throw new Error("--sign requires --priv <privJwkPath>");
    }
    const privJwk = JSON.parse(fs.readFileSync(args.priv, "utf8"));
    const payload = buildPayload({
      tier: args.tier,
      id: args.id,
      org: args.org,
      email: args.email,
      seats: args.seats,
      verified: Boolean(args.verified),
      packs: args.packs,
      issued: args.issued,
      expires: args.expires,
      demo: Boolean(args.demo)
    });
    const key = await signPayload(payload, privJwk);
    console.log(key);
    return;
  }

  if (args.verify) {
    const keyStr = typeof args.verify === "string" ? args.verify : args._[0];
    if (!keyStr) {
      throw new Error("--verify requires a license key string");
    }
    let pubJwk;
    if (args.pub && typeof args.pub === "string") {
      pubJwk = JSON.parse(fs.readFileSync(args.pub, "utf8"));
    } else {
      const licenseMod = require(path.join(__dirname, "..", "license.js"));
      pubJwk = licenseMod.PUBLIC_KEY_JWK;
    }
    const result = await verifyKey(keyStr, pubJwk);
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.valid ? 0 : 1);
  }
}

module.exports = {
  VALID_TIERS: VALID_TIERS,
  base64UrlEncode: base64UrlEncode,
  base64UrlDecode: base64UrlDecode,
  canonicalJson: canonicalJson,
  generateKeyPair: generateKeyPair,
  buildPayload: buildPayload,
  signPayload: signPayload,
  verifyKey: verifyKey,
  parseArgs: parseArgs
};

if (require.main === module) {
  runCli(process.argv.slice(2)).catch(function (err) {
    console.error("Error: " + (err && err.message ? err.message : String(err)));
    process.exit(1);
  });
}
