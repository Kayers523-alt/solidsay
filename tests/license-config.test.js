/* Tests for Milestone M1: monetization-config.js, license.js, tools/keygen.js */
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const h = require("./harness.js");
const P = require("../presets.js");
const MC = require("../monetization-config.js");
const L = require("../license.js");

const REPO_ROOT = path.resolve(__dirname, "..");
const KEYGEN_PATH = path.join(REPO_ROOT, "tools", "keygen.js");
const LICENSE_PATH = path.join(REPO_ROOT, "license.js");

function runAsyncNodeScript(script, envExtra) {
  const out = execFileSync(process.execPath, ["-e", script], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: Object.assign({}, process.env, envExtra || {})
  });
  return out;
}

/* ==================================================================== */
/* Suite 1: monetization-config.js                                      */
/* ==================================================================== */
h.suite("monetization-config.js", function () {
  const EXPECTED_SKUS = [
    "proMonthly", "proLifetime", "verifiedReportPack", "verifiedAddon",
    "presetPackGpu", "presetPackPower", "presetPackLed",
    "marketplaceEnclosures", "marketplaceHeatsinks", "marketplaceBoards",
    "team5Seats", "enterpriseDeposit",
    "eduClassroomPack", "eduDepartmentPack",
    "customWorkDeposit", "sponsorSlot", "donationOneTime"
  ];

  h.test("STRIPE_LINKS exposes all 17 SKUs with valid swap-ready schema", function () {
    h.eq(Object.keys(MC.STRIPE_LINKS).length, 17, "expected 17 SKUs");
    EXPECTED_SKUS.forEach(function (sku) {
      const entry = MC.STRIPE_LINKS[sku];
      h.ok(entry && typeof entry === "object", "missing SKU: " + sku);
      h.ok(typeof entry.url === "string" && entry.url.indexOf("https://buy.stripe.com/REPLACE_WITH_") === 0, sku + " url placeholder");
      h.ok(typeof entry.label === "string" && entry.label.length > 0, sku + " label");
      h.ok(typeof entry.price === "string" && entry.price.indexOf("$") !== -1, sku + " price");
      h.ok(typeof entry.cadence === "string" && entry.cadence.length > 0, sku + " cadence");
      h.ok(typeof entry.tier === "string" && entry.tier.length > 0, sku + " tier");
      h.ok(typeof entry.description === "string" && entry.description.length > 10, sku + " description");
      h.eq(entry.placeholder, true, sku + " placeholder flag");
    });
    h.eq(MC.STRIPE_LINKS.verifiedReportPack.price, "$99", "verifiedReportPack price aligns with existing plan");
  });

  h.test("isPlaceholderUrl and getStripeLink handle placeholder, live, and unknown inputs", function () {
    h.eq(MC.isPlaceholderUrl(""), true, "empty string");
    h.eq(MC.isPlaceholderUrl(null), true, "null");
    h.eq(MC.isPlaceholderUrl("https://buy.stripe.com/REPLACE_WITH_PRO_MONTHLY"), true, "REPLACE_WITH_");
    h.eq(MC.isPlaceholderUrl("https://example.com/pay"), true, "example.com");
    h.eq(MC.isPlaceholderUrl("https://buy.stripe.com/live_abc123"), false, "live stripe URL");
    h.eq(MC.isPlaceholderUrl("https://github.com/sponsors/Kayers523-alt"), false, "github sponsors URL");

    const pro = MC.getStripeLink("proLifetime");
    h.ok(pro !== null, "proLifetime resolved");
    h.eq(pro.isPlaceholder, true, "proLifetime isPlaceholder");
    h.eq(pro.tier, "pro", "proLifetime tier");
    h.eq(MC.getStripeLink("nonexistentSku"), null, "unknown SKU returns null");
  });

  h.test("PARTNER_LINKS, EXTERNAL_LINKS, CREATOR_REVENUE_SPLIT, and AIRGAP_DEFAULT", function () {
    ["jlc3dp", "craftcloud", "digikey", "lcsc", "jlcpcb", "pcbway"].forEach(function (k) {
      const p = MC.PARTNER_LINKS[k];
      h.ok(p && typeof p.name === "string" && typeof p.baseUrl === "string" && p.baseUrl.indexOf("https://") === 0, "partner " + k);
    });
    ["githubSponsors", "kofi", "youtubeChannel", "contactEmail", "creatorEmail", "eduEmail", "sponsorEmail", "repoUrl"].forEach(function (k) {
      h.ok(typeof MC.EXTERNAL_LINKS[k] === "string" && MC.EXTERNAL_LINKS[k].length > 0, "external " + k);
    });
    h.eq(MC.EXTERNAL_LINKS.repoUrl, "https://github.com/Kayers523-alt/solidsay", "repoUrl exact match");
    h.eq(MC.CREATOR_REVENUE_SPLIT.creatorPct, 75, "creatorPct === 75");
    h.eq(MC.CREATOR_REVENUE_SPLIT.platformPct, 25, "platformPct === 25");
    h.eq(MC.AIRGAP_DEFAULT, false, "AIRGAP_DEFAULT === false");
  });

  h.test("TUTORIALS has 6-8 cards and every presetKey exists in presets.js FAMOUS_BOARDS", function () {
    h.ok(Array.isArray(MC.TUTORIALS), "TUTORIALS is array");
    h.ok(MC.TUTORIALS.length >= 6 && MC.TUTORIALS.length <= 8, "6-8 tutorials, got " + MC.TUTORIALS.length);
    const boardIds = new Set(P.FAMOUS_BOARDS.map(function (b) { return b.id; }));
    MC.TUTORIALS.forEach(function (t) {
      h.ok(typeof t.id === "string" && t.id.length > 0, "tutorial id");
      h.ok(typeof t.title === "string" && t.title.length > 0, "tutorial title");
      h.ok(typeof t.duration === "string" && t.duration.length > 0, "tutorial duration");
      h.ok(typeof t.level === "string" && t.level.length > 0, "tutorial level");
      h.ok(typeof t.summary === "string" && t.summary.length > 0, "tutorial summary");
      h.ok(typeof t.youtubeUrl === "string" && t.youtubeUrl.indexOf("https://") === 0, "tutorial youtubeUrl");
      h.ok(Array.isArray(t.tags) && t.tags.length > 0, "tutorial tags");
      h.ok(boardIds.has(t.presetKey), "presetKey must exist in FAMOUS_BOARDS: " + t.presetKey);
    });
  });

  h.test("buildPrintServiceUrl handles jlc3dp & craftcloud across heatsink, enclosure, and pcb", function () {
    const hs = MC.buildPrintServiceUrl("jlc3dp", { gen: "heatsink", W: 100, D: 80, baseT: 4, finH: 20, mat: "aluminum" });
    h.eq(hs.service, "jlc3dp");
    h.ok(hs.url.indexOf("https://") === 0, "jlc3dp https");
    h.eq(hs.dimensionsMm.W, 100);
    h.eq(hs.dimensionsMm.D, 80);
    h.eq(hs.dimensionsMm.H, 24);
    h.ok(/Al 6061/i.test(hs.note), "aluminum note");

    const encAuto = MC.buildPrintServiceUrl("craftcloud", { gen: "enclosure", W: 92, D: 62, encH: 0, finH: 12, mat: "fr4" });
    h.eq(encAuto.service, "craftcloud");
    h.ok(encAuto.url.indexOf("https://") === 0, "craftcloud https");
    h.eq(encAuto.dimensionsMm.H, 20, "auto encH = max(14, finH + 8)");

    const encExplicit = MC.buildPrintServiceUrl("craftcloud", { gen: "enclosure", W: 92, D: 62, encH: 34, finH: 12, mat: "fr4" });
    h.eq(encExplicit.dimensionsMm.H, 34, "explicit encH");

    const pcb = MC.buildPrintServiceUrl("jlc3dp", { gen: "pcb", W: 55, D: 55, mat: "copper", pcb: { boardT: 2.0 } });
    h.eq(pcb.dimensionsMm.H, 2.0, "pcb boardT");
    h.ok(/Copper C110/i.test(pcb.note), "copper note");

    h.throws(function () { MC.buildPrintServiceUrl("unknown_vendor", {}); }, "throws on unknown print service");
  });

  h.test("buildPartAffiliateUrl succeeds on all 24 SolidSayPresets.PARTS_CATALOG entries", function () {
    h.eq(P.PARTS_CATALOG.length, 24, "PARTS_CATALOG length 24");
    P.PARTS_CATALOG.forEach(function (part) {
      const res = MC.buildPartAffiliateUrl(part);
      h.ok(res !== null, "non-null for " + part.id);
      h.ok(typeof res.name === "string" && res.name.length > 0, "name for " + part.id);
      h.eq(res.mfr, part.mfr, "mfr for " + part.id);
      h.eq(res.mpn, part.mpn, "mpn for " + part.id);
      h.eq(res.priceUSD, part.priceUSD, "priceUSD for " + part.id);
      h.ok(typeof res.distributor === "string" && res.distributor.length > 0, "distributor for " + part.id);
      h.ok(typeof res.url === "string" && res.url.indexOf("https://") === 0, "https url for " + part.id + ": " + res.url);
    });
    h.eq(MC.buildPartAffiliateUrl(null), null, "null part returns null");
  });

  h.test("buildMailtoUrl resolves keys, raw emails, and encodes subject/body", function () {
    const u1 = MC.buildMailtoUrl("eduEmail", "Classroom Pack", "30 seats & syllabus");
    h.ok(u1.indexOf("mailto:" + MC.EXTERNAL_LINKS.eduEmail + "?") === 0, "eduEmail resolved");
    h.ok(u1.indexOf("subject=Classroom%20Pack") !== -1, "subject encoded");
    h.ok(u1.indexOf("body=30%20seats%20%26%20syllabus") !== -1, "body encoded");

    const u2 = MC.buildMailtoUrl("custom@example.org", "Hi");
    h.eq(u2, "mailto:custom@example.org?subject=Hi", "raw email preserved");

    // Hardening: reject query/header injection chars (?, \n, #) in raw email strings
    const uQuery = MC.buildMailtoUrl("evil@x.com?bcc=victim@y.com", "Hi", "Body");
    h.ok(uQuery.indexOf("mailto:" + MC.EXTERNAL_LINKS.contactEmail + "?") === 0, "query injection in raw email falls back to contactEmail");
    const uNewline = MC.buildMailtoUrl("evil@x.com\nBcc:victim@y.com", "Hi", "Body");
    h.ok(uNewline.indexOf("mailto:" + MC.EXTERNAL_LINKS.contactEmail + "?") === 0, "newline injection in raw email falls back to contactEmail");
    const uHash = MC.buildMailtoUrl("evil@x.com#frag", "Hi");
    h.ok(uHash.indexOf("mailto:" + MC.EXTERNAL_LINKS.contactEmail + "?") === 0, "fragment in raw email falls back to contactEmail");
  });

  h.test("buildPrintServiceUrl handles Infinity dimensions safely with finite positive fallbacks", function () {
    const hsInf = MC.buildPrintServiceUrl("jlc3dp", { gen: "heatsink", W: Infinity, D: Infinity, baseT: Infinity, finH: Infinity });
    h.ok(Number.isFinite(hsInf.dimensionsMm.W) && hsInf.dimensionsMm.W > 0, "heatsink W finite positive");
    h.ok(Number.isFinite(hsInf.dimensionsMm.D) && hsInf.dimensionsMm.D > 0, "heatsink D finite positive");
    h.ok(Number.isFinite(hsInf.dimensionsMm.H) && hsInf.dimensionsMm.H > 0, "heatsink H finite positive");
    h.eq(hsInf.dimensionsMm.W, 85);
    h.eq(hsInf.dimensionsMm.D, 56);
    h.eq(hsInf.dimensionsMm.H, 3);

    const encInf = MC.buildPrintServiceUrl("craftcloud", { gen: "enclosure", W: Infinity, D: -Infinity, encH: Infinity, finH: Infinity });
    h.ok(Number.isFinite(encInf.dimensionsMm.H) && encInf.dimensionsMm.H > 0, "enclosure H finite positive");
    h.eq(encInf.dimensionsMm.H, 14);

    const pcbInf = MC.buildPrintServiceUrl("jlc3dp", { gen: "pcb", W: 60, D: 40, pcb: { boardT: Infinity } });
    h.ok(Number.isFinite(pcbInf.dimensionsMm.H) && pcbInf.dimensionsMm.H > 0, "pcb H finite positive");
    h.eq(pcbInf.dimensionsMm.H, 1.6);
  });
});

/* ==================================================================== */
/* Suite 2: license.js (synchronous APIs)                               */
/* ==================================================================== */
h.suite("license.js (sync APIs)", function () {
  h.test("PUBLIC_KEY_JWK, STORAGE_KEY, and all 5 DEMO_KEYS are present and well-formed", function () {
    h.eq(L.STORAGE_KEY, "solidsay_license_v1");
    h.eq(L.PUBLIC_KEY_JWK.kty, "EC");
    h.eq(L.PUBLIC_KEY_JWK.crv, "P-256");
    h.eq(L.base64UrlDecode(L.PUBLIC_KEY_JWK.x).length, 32, "x is 32 bytes");
    h.eq(L.base64UrlDecode(L.PUBLIC_KEY_JWK.y).length, 32, "y is 32 bytes");
    ["pro", "verified", "team", "enterprise", "education"].forEach(function (k) {
      h.ok(typeof L.DEMO_KEYS[k] === "string" && L.DEMO_KEYS[k].indexOf("SSAY-") === 0, "DEMO_KEYS." + k);
    });
  });

  h.test("parseLicenseKey parses valid keys and safely rejects malformed inputs", function () {
    ["pro", "verified", "team", "enterprise", "education"].forEach(function (k) {
      const parsed = L.parseLicenseKey("  " + L.DEMO_KEYS[k] + "\n");
      h.eq(parsed.ok, true, "parse DEMO_KEYS." + k);
      h.eq(parsed.payload.v, 1);
      h.eq(parsed.payload.demo, true);
      h.eq(parsed.sigBytes.length, 64, "64-byte P1363 sig");
      h.ok(parsed.payloadBytes instanceof Uint8Array && parsed.payloadBytes.length > 0);
    });

    const badInputs = [
      null,
      "",
      "   ",
      "INVALID-abc.def",
      "SSAY-nodot",
      "SSAY-a.b.c",
      "SSAY-!!!.!!!",
      "SSAY-e30.short",
      "SSAY-" + L.base64UrlEncode(Buffer.from('{"v":2,"id":"x","tier":"pro"}')) + "." + L.base64UrlEncode(new Uint8Array(64)),
      "SSAY-" + L.base64UrlEncode(Buffer.from('{"v":1,"id":"x","tier":"bogus"}')) + "." + L.base64UrlEncode(new Uint8Array(64)),
      "SSAY-" + L.base64UrlEncode(Buffer.from('{"v":1,"id":"","tier":"pro"}')) + "." + L.base64UrlEncode(new Uint8Array(64))
    ];
    badInputs.forEach(function (inp, idx) {
      const r = L.parseLicenseKey(inp);
      h.eq(r.ok, false, "bad input #" + idx + " should fail");
      h.ok(typeof r.error === "string" && r.error.length > 0, "error string for bad input #" + idx);
    });
  });

  h.test("base64UrlDecode and parseLicenseKey reject non-zero unused trailing bits (RFC 4648 §3.5)", function () {
    const keygenMod = require(KEYGEN_PATH);
    // 1 byte -> 2 base64url chars (rem === 2): canonical "AA" (v1=0), non-canonical "AB" (v1=1, lower 4 bits non-zero)
    h.ok(L.base64UrlDecode("AA") !== null, "canonical rem===2 accepted");
    h.eq(L.base64UrlDecode("AB"), null, "non-zero trailing bits rem===2 rejected in license.js");
    h.eq(keygenMod.base64UrlDecode("AB"), null, "non-zero trailing bits rem===2 rejected in keygen.js");

    // 2 bytes -> 3 base64url chars (rem === 3): canonical "AAA" (v2=0), non-canonical "AAB" (v2=1, lower 2 bits non-zero)
    h.ok(L.base64UrlDecode("AAA") !== null, "canonical rem===3 accepted");
    h.eq(L.base64UrlDecode("AAB"), null, "non-zero trailing bits rem===3 rejected in license.js");
    h.eq(keygenMod.base64UrlDecode("AAB"), null, "non-zero trailing bits rem===3 rejected in keygen.js");

    // Flipping unused trailing bit on last char of 64-byte signature (86 chars, 86 % 4 === 2)
    // DEMO_KEYS.pro ends with 'w' (value 48 = 0b110000); changing to 'x' (value 49 = 0b110001) sets bit 0
    const orig = L.DEMO_KEYS.pro;
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const lastIdx = alphabet.indexOf(orig.slice(-1));
    const mutated = orig.slice(0, -1) + alphabet[lastIdx ^ 1];
    const parsedMut = L.parseLicenseKey(mutated);
    h.eq(parsedMut.ok, false, "parseLicenseKey rejects signature with non-zero trailing bit");
    h.eq(parsedMut.error, "invalid_signature_encoding");
  });

  h.test("getEntitlements matches exact entitlement matrix across all tiers & expiry states", function () {
    const free = L.getEntitlements(null);
    h.eq(free.tier, "free");
    h.eq(free.active, false);
    h.eq(free.maxSavedProjects, 3);
    Object.keys(free.features).forEach(function (f) { h.eq(free.features[f], false, "free." + f); });

    const pro = L.getEntitlements({ v: 1, id: "1", tier: "pro", verified: false, seats: 1, packs: ["gpus"], expires: null });
    h.eq(pro.active, true);
    h.eq(pro.isPro, true);
    h.eq(pro.isVerified, false);
    h.eq(pro.isTeam, false);
    h.eq(pro.maxSavedProjects, Infinity);
    h.eq(pro.features.stepExport, true);
    h.eq(pro.features.batchExport, true);
    h.eq(pro.features.verifiedSuite, false);
    h.eq(pro.features.privatePresetLibrary, false);
    h.eq(pro.features.onPremConfig, false);
    h.eq(pro.features.marketplaceImport, true);

    const proVer = L.getEntitlements({ v: 1, id: "2", tier: "pro", verified: true, expires: null });
    h.eq(proVer.isVerified, true);
    h.eq(proVer.features.verifiedSuite, true);
    h.eq(proVer.features.privatePresetLibrary, false);

    const edu = L.getEntitlements({ v: 1, id: "3", tier: "education", verified: false, expires: null });
    h.eq(edu.isEducation, true);
    h.eq(edu.isPro, true);
    h.eq(edu.isVerified, false);
    h.eq(edu.seats, 30);
    h.eq(edu.features.verifiedSuite, false);
    h.eq(edu.features.privatePresetLibrary, false);

    const team = L.getEntitlements({ v: 1, id: "4", tier: "team", verified: false, expires: null });
    h.eq(team.isTeam, true);
    h.eq(team.isEnterprise, false);
    h.eq(team.isVerified, true, "team implies verified");
    h.eq(team.seats, 5);
    Object.keys(team.features).forEach(function (f) { h.eq(team.features[f], true, "team." + f); });

    const ent = L.getEntitlements({ v: 1, id: "5", tier: "enterprise", expires: null });
    h.eq(ent.isEnterprise, true);
    h.eq(ent.isTeam, true);
    h.eq(ent.seats, 25);
    Object.keys(ent.features).forEach(function (f) { h.eq(ent.features[f], true, "enterprise." + f); });

    const expired = L.getEntitlements({ v: 1, id: "6", tier: "pro", expires: "2025-01-01T00:00:00Z" }, Date.parse("2026-01-01T00:00:00Z"));
    h.eq(expired.tier, "free", "expired degrades to free");
    h.eq(expired.active, false);
    h.eq(expired.maxSavedProjects, 3);
  });

  h.test("clearStoredLicense removes key from storage and returns cleared free result", function () {
    const store = new Map([[L.STORAGE_KEY, L.DEMO_KEYS.pro]]);
    const mockStorage = {
      getItem: function (k) { return store.has(k) ? store.get(k) : null; },
      setItem: function (k, v) { store.set(k, v); },
      removeItem: function (k) { store.delete(k); }
    };
    const res = L.clearStoredLicense(mockStorage);
    h.eq(res.valid, false);
    h.eq(res.reason, "cleared");
    h.eq(res.entitlements.tier, "free");
    h.eq(store.has(L.STORAGE_KEY), false, "key removed from storage");
  });
});

/* ==================================================================== */
/* Suite 3: license.js (async crypto & storage via execFileSync)        */
/* ==================================================================== */
h.suite("license.js (async verification & storage)", function () {
  h.test("all 5 DEMO_KEYS verify cryptographically via Web Crypto ECDSA P-256", function () {
    const script = `
      const assert = require("node:assert/strict");
      const L = require(${JSON.stringify(LICENSE_PATH)});
      (async () => {
        const expected = {
          pro:        { tier: "pro",        isVerified: false, isTeam: false, isEnterprise: false, isEducation: false },
          verified:   { tier: "pro",        isVerified: true,  isTeam: false, isEnterprise: false, isEducation: false },
          team:       { tier: "team",       isVerified: true,  isTeam: true,  isEnterprise: false, isEducation: false },
          enterprise: { tier: "enterprise", isVerified: true,  isTeam: true,  isEnterprise: true,  isEducation: false },
          education:  { tier: "education",  isVerified: false, isTeam: false, isEnterprise: false, isEducation: true  }
        };
        for (const [name, exp] of Object.entries(expected)) {
          const r = await L.verifyLicenseKey(L.DEMO_KEYS[name]);
          assert.equal(r.valid, true, name + " must verify");
          assert.equal(r.payload.demo, true, name + " demo flag");
          assert.ok(typeof r.warning === "string" && r.warning.length > 0, name + " demo warning");
          assert.equal(r.entitlements.tier, exp.tier, name + " tier");
          assert.equal(r.entitlements.isVerified, exp.isVerified, name + " isVerified");
          assert.equal(r.entitlements.isTeam, exp.isTeam, name + " isTeam");
          assert.equal(r.entitlements.isEnterprise, exp.isEnterprise, name + " isEnterprise");
          assert.equal(r.entitlements.isEducation, exp.isEducation, name + " isEducation");
        }
      })().catch((e) => { console.error(e); process.exit(1); });
    `;
    runAsyncNodeScript(script);
  });

  h.test("tampered payload, tampered signature, and malformed tokens are rejected", function () {
    const script = `
      const assert = require("node:assert/strict");
      const L = require(${JSON.stringify(LICENSE_PATH)});
      (async () => {
        const key = L.DEMO_KEYS.pro;
        const body = key.slice(5);
        const [pB64, sB64] = body.split(".");

        // Tamper payload: flip verified from false to true
        const pObj = JSON.parse(Buffer.from(pB64, "base64url").toString("utf8"));
        pObj.verified = true;
        const tamperedPayloadKey = "SSAY-" + L.base64UrlEncode(Buffer.from(L.canonicalJson(pObj))) + "." + sB64;
        const r1 = await L.verifyLicenseKey(tamperedPayloadKey);
        assert.equal(r1.valid, false);
        assert.equal(r1.reason, "invalid_signature");
        assert.equal(r1.entitlements.tier, "free");

        // Tamper signature: flip first byte
        const sigBytes = L.base64UrlDecode(sB64);
        sigBytes[0] ^= 0xff;
        const tamperedSigKey = "SSAY-" + pB64 + "." + L.base64UrlEncode(sigBytes);
        const r2 = await L.verifyLicenseKey(tamperedSigKey);
        assert.equal(r2.valid, false);
        assert.equal(r2.reason, "invalid_signature");
        assert.equal(r2.entitlements.tier, "free");

        // Malformed prefix
        const r3 = await L.verifyLicenseKey("BADPREFIX-abc.def");
        assert.equal(r3.valid, false);
        assert.equal(r3.reason, "invalid_prefix");
        assert.equal(r3.entitlements.tier, "free");
        // Non-zero unused trailing bit on last base64url char of signature
        const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
        const lastIdx = alphabet.indexOf(key.slice(-1));
        const trailingBitKey = key.slice(0, -1) + alphabet[lastIdx ^ 1];
        const r4 = await L.verifyLicenseKey(trailingBitKey);
        assert.equal(r4.valid, false);
        assert.equal(r4.reason, "invalid_signature_encoding");
        assert.equal(r4.entitlements.tier, "free");
      })().catch((e) => { console.error(e); process.exit(1); });
    `;
    runAsyncNodeScript(script);
  });

  h.test("missing crypto.subtle degrades gracefully to crypto_unavailable without throwing", function () {
    const script = `
      const assert = require("node:assert/strict");
      const L = require(${JSON.stringify(LICENSE_PATH)});
      (async () => {
        // First verify normally to populate any cache
        const okBefore = await L.verifyLicenseKey(L.DEMO_KEYS.pro);
        assert.equal(okBefore.valid, true);

        // Simulate non-secure context (no crypto.subtle)
        Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true, writable: true });
        const r = await L.verifyLicenseKey(L.DEMO_KEYS.pro);
        assert.equal(r.valid, false);
        assert.equal(r.reason, "crypto_unavailable");
        assert.equal(r.entitlements.tier, "free");
        assert.ok(typeof r.warning === "string" && r.warning.length > 0);
      })().catch((e) => { console.error(e); process.exit(1); });
    `;
    runAsyncNodeScript(script);
  });

  h.test("saveLicenseKey / loadStoredLicense round-trip & never overwrite valid key with invalid key", function () {
    const script = `
      const assert = require("node:assert/strict");
      const L = require(${JSON.stringify(LICENSE_PATH)});
      (async () => {
        const map = new Map();
        const storage = {
          getItem: (k) => (map.has(k) ? map.get(k) : null),
          setItem: (k, v) => map.set(k, v),
          removeItem: (k) => map.delete(k)
        };

        // Empty storage -> no_license
        const empty = await L.loadStoredLicense(storage);
        assert.equal(empty.valid, false);
        assert.equal(empty.reason, "no_license");

        // Save valid key
        const saved = await L.saveLicenseKey("  " + L.DEMO_KEYS.team + "  ", storage);
        assert.equal(saved.valid, true);
        assert.equal(saved.entitlements.tier, "team");
        assert.equal(map.get(L.STORAGE_KEY), L.DEMO_KEYS.team);

        // Load stored key
        const loaded = await L.loadStoredLicense(storage);
        assert.equal(loaded.valid, true);
        assert.equal(loaded.entitlements.isTeam, true);

        // Attempt to save invalid key -> rejected, existing valid key preserved
        const badSave = await L.saveLicenseKey("SSAY-invalid.key", storage);
        assert.equal(badSave.valid, false);
        assert.equal(map.get(L.STORAGE_KEY), L.DEMO_KEYS.team);

        // Clear
        const cleared = L.clearStoredLicense(storage);
        assert.equal(cleared.reason, "cleared");
        assert.equal(map.has(L.STORAGE_KEY), false);
      })().catch((e) => { console.error(e); process.exit(1); });
    `;
    runAsyncNodeScript(script);
  });
});

/* ==================================================================== */
/* Suite 4: tools/keygen.js CLI & cross-verification with license.js    */
/* ==================================================================== */
h.suite("tools/keygen.js CLI", function () {
  h.test("--init-keys, --sign, --verify, and cross-verification with license.js (including expiry)", function () {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "solidsay-keygen-test-"));
    try {
      const initOut = execFileSync(process.execPath, [KEYGEN_PATH, "--init-keys", "--out-dir", tmpDir], {
        cwd: REPO_ROOT,
        encoding: "utf8"
      });
      const initJson = JSON.parse(initOut);
      const pubPath = path.join(tmpDir, "public.jwk.json");
      const privPath = path.join(tmpDir, "private.jwk.json");
      h.ok(fs.existsSync(pubPath), "public.jwk.json created");
      h.ok(fs.existsSync(privPath), "private.jwk.json created");
      h.eq(initJson.publicKeyJwk.kty, "EC");
      h.eq(initJson.publicKeyJwk.crv, "P-256");

      // Sign a custom key with expiry in 2030
      const signedKey = execFileSync(process.execPath, [
        KEYGEN_PATH, "--sign",
        "--priv", privPath,
        "--tier", "team",
        "--org", "Test Hardware Lab",
        "--email", "lab@testhw.io",
        "--seats", "8",
        "--verified",
        "--packs", "gpus,power-electronics",
        "--expires", "2030-06-01T00:00:00Z"
      ], { cwd: REPO_ROOT, encoding: "utf8" }).trim();
      h.ok(signedKey.indexOf("SSAY-") === 0, "signed key starts with SSAY-");

      // Verify via CLI with --pub
      const verifyOut = execFileSync(process.execPath, [
        KEYGEN_PATH, "--verify", signedKey, "--pub", pubPath
      ], { cwd: REPO_ROOT, encoding: "utf8" });
      const verifyJson = JSON.parse(verifyOut);
      h.eq(verifyJson.valid, true, "CLI --verify valid");
      h.eq(verifyJson.payload.tier, "team");
      h.eq(verifyJson.payload.org, "Test Hardware Lab");
      h.eq(verifyJson.payload.seats, 8);
      h.eq(verifyJson.payload.verified, true);

      // Tampered key fails CLI --verify with non-zero exit
      const tampered = signedKey.slice(0, -4) + (signedKey.slice(-4) === "AAAA" ? "BBBB" : "AAAA");
      let cliFailed = false;
      try {
        execFileSync(process.execPath, [KEYGEN_PATH, "--verify", tampered, "--pub", pubPath], {
          cwd: REPO_ROOT,
          encoding: "utf8",
          stdio: "pipe"
        });
      } catch (e) {
        cliFailed = true;
      }
      h.eq(cliFailed, true, "tampered key exits non-zero in CLI --verify");

      // Also verify built-in DEMO_KEYS.pro via CLI without --pub (uses license.js PUBLIC_KEY_JWK)
      const demoVerifyOut = execFileSync(process.execPath, [
        KEYGEN_PATH, "--verify", L.DEMO_KEYS.pro
      ], { cwd: REPO_ROOT, encoding: "utf8" });
      h.eq(JSON.parse(demoVerifyOut).valid, true, "CLI verifies license.js DEMO_KEYS.pro");

      // Cross-verify CLI-signed key in license.js before & after expiry
      const crossScript = `
        const assert = require("node:assert/strict");
        const fs = require("node:fs");
        const L = require(${JSON.stringify(LICENSE_PATH)});
        const pubJwk = JSON.parse(fs.readFileSync(${JSON.stringify(pubPath)}, "utf8"));
        const key = ${JSON.stringify(signedKey)};
        (async () => {
          const before = await L.verifyLicenseKey(key, Date.parse("2028-01-01T00:00:00Z"), { publicKeyJwk: pubJwk });
          assert.equal(before.valid, true);
          assert.equal(before.entitlements.tier, "team");
          assert.equal(before.entitlements.seats, 8);
          assert.equal(before.entitlements.features.privatePresetLibrary, true);

          const after = await L.verifyLicenseKey(key, Date.parse("2030-06-01T00:00:00Z"), { publicKeyJwk: pubJwk });
          assert.equal(after.valid, false);
          assert.equal(after.reason, "expired");
          assert.equal(after.entitlements.tier, "free");
          assert.equal(after.entitlements.active, false);
        })().catch((e) => { console.error(e); process.exit(1); });
      `;
      runAsyncNodeScript(crossScript);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  h.test("--sign --expires with numeric epoch timestamp string produces a verifiable numeric expires key", function () {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "solidsay-keygen-epoch-"));
    try {
      execFileSync(process.execPath, [KEYGEN_PATH, "--init-keys", "--out-dir", tmpDir], {
        cwd: REPO_ROOT,
        encoding: "utf8"
      });
      const pubPath = path.join(tmpDir, "public.jwk.json");
      const privPath = path.join(tmpDir, "private.jwk.json");

      const epochKey = execFileSync(process.execPath, [
        KEYGEN_PATH, "--sign",
        "--priv", privPath,
        "--tier", "pro",
        "--expires", "1900000000000"
      ], { cwd: REPO_ROOT, encoding: "utf8" }).trim();

      // Verify via CLI --verify
      const cliOut = execFileSync(process.execPath, [
        KEYGEN_PATH, "--verify", epochKey, "--pub", pubPath
      ], { cwd: REPO_ROOT, encoding: "utf8" });
      const cliJson = JSON.parse(cliOut);
      h.eq(cliJson.valid, true, "CLI --verify accepts numeric epoch --expires key");
      h.eq(typeof cliJson.payload.expires, "number", "payload.expires stored as number");
      h.eq(cliJson.payload.expires, 1900000000000, "payload.expires equals 1900000000000");

      // Cross-verify in license.js before and at exact expiry timestamp
      const verifyScript = `
        const assert = require("node:assert/strict");
        const fs = require("node:fs");
        const L = require(${JSON.stringify(LICENSE_PATH)});
        const pubJwk = JSON.parse(fs.readFileSync(${JSON.stringify(pubPath)}, "utf8"));
        const key = ${JSON.stringify(epochKey)};
        (async () => {
          const validRes = await L.verifyLicenseKey(key, 1900000000000 - 1, { publicKeyJwk: pubJwk });
          assert.equal(validRes.valid, true);
          assert.equal(typeof validRes.payload.expires, "number");
          assert.equal(validRes.payload.expires, 1900000000000);
          assert.equal(validRes.entitlements.tier, "pro");

          const expRes = await L.verifyLicenseKey(key, 1900000000000, { publicKeyJwk: pubJwk });
          assert.equal(expRes.valid, false);
          assert.equal(expRes.reason, "expired");
          assert.equal(expRes.entitlements.tier, "free");
        })().catch((e) => { console.error(e); process.exit(1); });
      `;
      runAsyncNodeScript(verifyScript);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
