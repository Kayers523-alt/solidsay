"use strict";

const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { test, suite, ok, eq, near, throws } = require("./harness.js");

const REPO_ROOT = path.resolve(__dirname, "..");

const P = require("../presets.js");
const baselinePresetCount = P.PRESETS.length;

const T = require("../thermal-solver.js");
const EL = require("../electrical-solver.js");
const E = require("../exporters.js");
const MC = require("../monetization-config.js");
const L = require("../license.js");
const PP = require("../preset-packs.js");
const MKT = require("../marketplace.js");
const PRJ = require("../projects.js");
const VER = require("../verified.js");
const ENT = require("../enterprise.js");

function createMockStorage() {
  const map = new Map();
  return {
    getItem: function (k) { return map.has(k) ? map.get(k) : null; },
    setItem: function (k, v) { map.set(k, String(v)); },
    removeItem: function (k) { map.delete(k); }
  };
}

function runAsyncNodeScript(script) {
  return execFileSync(process.execPath, ["-e", script], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: Object.assign({}, process.env)
  });
}

function assertPresetPhysicsAndGeometry(preset, label) {
  ok(Object.prototype.hasOwnProperty.call(preset, "copper"), label + ": explicit copper property required");
  const d = P.designFromPreset(preset);
  const mesh = P.buildDesignMesh(d);
  const mc = P.checkMesh(mesh);
  ok(mc.watertight && mc.consistent, label + ": mesh must be watertight & consistent (bad=" + mc.badEdges + ", flips=" + mc.orientationErrors + ")");
  ok(mc.shells > 0, label + ": mesh must have >= 1 shell");
  mc.perShell.forEach(function (s, idx) {
    ok(!s.empty && s.volumeMm3 > 0, label + ": shell " + idx + " must be non-empty");
  });

  const tr = T.solveThermal(d);
  ok(tr.converged, label + ": thermal solver must converge");
  ok(isFinite(tr.localResidual) && tr.localResidual < 0.03, label + ": thermal localResidual < 0.03 (got " + tr.localResidual + ")");
  ok(tr.peak > d.amb, label + ": thermal peak must exceed ambient");

  const er = EL.solveElectrical(d, tr);
  ok(er.converged, label + ": electrical solver must converge");
  ok(isFinite(er.localResidual) && er.localResidual < 0.03, label + ": electrical localResidual < 0.03");
  if (preset.copper === null) {
    eq(er.hasPowerDelivery, false, label + ": passive preset must have hasPowerDelivery=false");
  } else {
    eq(er.hasPowerDelivery, true, label + ": active preset must have hasPowerDelivery=true");
    ok(isFinite(er.worstIrDropMv) && er.worstIrDropMv > 0, label + ": active preset must produce positive IR drop");
  }
}

suite("M3 Core Invariants", function () {
  test("P.PRESETS length remains exactly 50 after loading all M3 modules", function () {
    eq(baselinePresetCount, 50);
    eq(P.PRESETS.length, 50);
  });
});

suite("preset-packs.js — Pro Packs, Sponsored Slot & Schema Validation", function () {
  test("PACK_CATALOG contains 3 packs with matching IDs, SKUs, and >=4 presets each", function () {
    eq(PP.PACK_CATALOG.length, 3);
    const expected = {
      "gpus": "presetPackGpu",
      "power-electronics": "presetPackPower",
      "led-drivers": "presetPackLed"
    };
    Object.keys(expected).forEach(function (packId) {
      const pack = PP.getPackById(packId);
      ok(pack !== null, "pack exists: " + packId);
      eq(pack.sku, expected[packId]);
      ok(Boolean(MC.getStripeLink(pack.sku)), "SKU exists in monetization-config: " + pack.sku);
      ok(Array.isArray(pack.presets) && pack.presets.length >= 4, packId + " has >= 4 presets");
    });
    eq(PP.getPackById("nonexistent"), null);
  });

  test("All Pro pack presets pass watertight mesh, thermal convergence, and electrical checks", function () {
    const all = PP.getAllPackPresets();
    ok(all.length >= 12, "expected at least 12 total pack presets");
    let passiveCount = 0;
    let activeCount = 0;
    all.forEach(function (p) {
      if (p.copper === null) passiveCount++;
      else activeCount++;
      ok(typeof p.packId === "string" && p.packId.length > 0, "pack metadata preserved");
      assertPresetPhysicsAndGeometry(p, "Pack[" + p.packId + "] " + p.name);
    });
    ok(passiveCount >= 2, "packs include passive presets");
    ok(activeCount >= 6, "packs include active copper presets");
    eq(P.PRESETS.length, 50);
  });

  test("SPONSORED_PRESETS and getSponsoredPreset work and pass geometry/solver checks", function () {
    ok(Array.isArray(PP.SPONSORED_PRESETS) && PP.SPONSORED_PRESETS.length >= 1);
    const sp = PP.getSponsoredPreset();
    ok(sp !== null);
    eq(sp.badge, "SPONSORED");
    ok(typeof sp.sponsorName === "string" && sp.sponsorName.length > 0);
    ok(typeof sp.sponsorUrl === "string" && sp.sponsorUrl.startsWith("https://"));
    assertPresetPhysicsAndGeometry(sp.preset, "Sponsored: " + sp.preset.name);
    eq(PP.getSponsoredPreset(999), null);
    eq(PP.getSponsoredPreset(-1), null);
  });

  test("validatePackJson accepts valid SolidSay-Pack-v1 and rejects malformed inputs", function () {
    const validObj = {
      schema: "SolidSay-Pack-v1",
      id: "custom-test-pack",
      name: "Custom Thermal Pack",
      description: "Test pack",
      presets: [
        { name: "Test Sink", gen: "heatsink", W: 80, D: 60, fins: 10, finH: 15, power: 25, mat: "aluminum", copper: null, railV: null }
      ]
    };
    const okRes = PP.validatePackJson(validObj);
    eq(okRes.valid, true);
    eq(okRes.errors.length, 0);
    eq(okRes.normalized.id, "custom-test-pack");
    eq(okRes.normalized.presets.length, 1);

    const badSchema = PP.validatePackJson({ schema: "Wrong-v0", id: "x", name: "X", presets: [validObj.presets[0]] });
    eq(badSchema.valid, false);
    ok(badSchema.errors.length > 0);

    const badEmpty = PP.validatePackJson({ schema: "SolidSay-Pack-v1", id: "x", name: "X", presets: [] });
    eq(badEmpty.valid, false);

    const badGen = PP.validatePackJson({
      schema: "SolidSay-Pack-v1", id: "x", name: "X",
      presets: [{ name: "Bad", gen: "warpdrive", W: 50, D: 50 }]
    });
    eq(badGen.valid, false);
  });
});

suite("marketplace.js — Templates, Payouts, Submission Validation & Pack I/O", function () {
  test("MARKETPLACE_TEMPLATES has >=6 templates (>=2 per category) with valid SKUs and solver checks", function () {
    ok(MKT.MARKETPLACE_TEMPLATES.length >= 6);
    const counts = { enclosure: 0, heatsink: 0, board: 0 };
    const expectedSku = {
      enclosure: "marketplaceEnclosures",
      heatsink: "marketplaceHeatsinks",
      board: "marketplaceBoards"
    };
    MKT.MARKETPLACE_TEMPLATES.forEach(function (tpl) {
      ok(counts[tpl.category] !== undefined, "valid category: " + tpl.category);
      counts[tpl.category]++;
      eq(tpl.sku, expectedSku[tpl.category]);
      ok(Boolean(MC.getStripeLink(tpl.sku)), "marketplace SKU exists in config");
      assertPresetPhysicsAndGeometry(tpl.preset, "Marketplace[" + tpl.id + "]");
    });
    ok(counts.enclosure >= 2, "at least 2 enclosure templates");
    ok(counts.heatsink >= 2, "at least 2 heatsink templates");
    ok(counts.board >= 2, "at least 2 board templates");
  });

  test("calculateCreatorPayout computes exact 75/25 split, custom %, rounding, and handles invalid prices", function () {
    const p1 = MKT.calculateCreatorPayout(29);
    eq(p1.platformPct, 25);
    eq(p1.creatorPct, 75);
    eq(p1.grossUSD, 29);
    eq(p1.platformFeeUSD, 7.25);
    eq(p1.creatorPayoutUSD, 21.75);
    near(p1.platformFeeUSD + p1.creatorPayoutUSD, p1.grossUSD, 1e-9);

    const p2 = MKT.calculateCreatorPayout(19.99, 20);
    eq(p2.platformPct, 20);
    eq(p2.creatorPct, 80);
    eq(p2.platformFeeUSD, 4);
    eq(p2.creatorPayoutUSD, 15.99);
    near(p2.platformFeeUSD + p2.creatorPayoutUSD, p2.grossUSD, 1e-9);

    const badNeg = MKT.calculateCreatorPayout(-10);
    eq(badNeg.valid, false);
    eq(badNeg.grossUSD, 0);

    const badNaN = MKT.calculateCreatorPayout(NaN);
    eq(badNaN.valid, false);
    eq(badNaN.creatorPayoutUSD, 0);
  });

  test("validateTemplateSubmission runs real geometry+thermal+electrical checks and rejects invalid submissions", function () {
    const validSub = MKT.validateTemplateSubmission(MKT.MARKETPLACE_TEMPLATES[0]);
    eq(validSub.valid, true);
    eq(validSub.errors.length, 0);
    ok(validSub.meshCheck && validSub.meshCheck.watertight && validSub.meshCheck.consistent);
    ok(validSub.thermalCheck && validSub.thermalCheck.converged && validSub.thermalCheck.localResidual < 0.03);
    ok(validSub.electricalCheck && validSub.electricalCheck.converged);

    const invalidCat = MKT.validateTemplateSubmission({
      name: "Bad Category Item",
      category: "invalid_cat",
      creator: "Tester",
      priceUSD: 15,
      preset: MKT.MARKETPLACE_TEMPLATES[0].preset
    });
    eq(invalidCat.valid, false);
    ok(invalidCat.errors.some(function (e) { return e.indexOf("category") !== -1; }));

    const invalidGeom = MKT.validateTemplateSubmission({
      name: "",
      category: "heatsink",
      creator: "",
      priceUSD: -5,
      preset: { name: "Tiny", gen: "heatsink", W: 2, D: 2, power: 10, copper: null, railV: null }
    });
    eq(invalidGeom.valid, false);
    ok(invalidGeom.errors.length >= 3);
  });

  test("exportPackJson and importPackJson round-trip cleanly and handle malformed JSON", function () {
    const json = MKT.exportPackJson(
      { id: "creator-pack-1", name: "Creator Thermal Bundle", author: "Alex Eng" },
      [MKT.MARKETPLACE_TEMPLATES[0].preset, MKT.MARKETPLACE_TEMPLATES[2].preset]
    );
    const imp = MKT.importPackJson(json);
    eq(imp.valid, true);
    eq(imp.errors.length, 0);
    eq(imp.pack.id, "creator-pack-1");
    eq(imp.pack.presets.length, 2);

    const badJson = MKT.importPackJson("{not valid json");
    eq(badJson.valid, false);
    ok(badJson.errors.length > 0);
  });
});

suite("projects.js — Saved Projects CRUD, Free Limit & Comparison Engine", function () {
  test("CRUD operations, FREE_LIMIT=3 enforcement, in-place update at limit, and Pro unlimited", function () {
    eq(PRJ.STORAGE_KEY, "solidsay_projects_v1");
    eq(PRJ.FREE_LIMIT, 3);
    const st = createMockStorage();
    eq(PRJ.listProjects(st).length, 0);

    const baseDesign = P.designFromPreset(P.PRESETS[0]);
    const r1 = PRJ.saveProject({ id: "p1", name: "Design 1", design: baseDesign }, { storage: st });
    const r2 = PRJ.saveProject({ id: "p2", name: "Design 2", design: baseDesign }, { storage: st });
    const r3 = PRJ.saveProject({ id: "p3", name: "Design 3", design: baseDesign }, { storage: st });
    ok(r1.ok && r2.ok && r3.ok);
    eq(PRJ.listProjects(st).length, 3);

    // 4th new project blocked by FREE_LIMIT
    const r4Blocked = PRJ.saveProject({ id: "p4", name: "Design 4", design: baseDesign }, { storage: st });
    eq(r4Blocked.ok, false);
    eq(r4Blocked.limitReached, true);

    // Updating existing project at limit MUST succeed
    const r2Updated = PRJ.saveProject({ id: "p2", name: "Design 2 Rev B", design: baseDesign }, { storage: st });
    eq(r2Updated.ok, true);
    eq(PRJ.getProject("p2", st).name, "Design 2 Rev B");
    eq(PRJ.listProjects(st).length, 3);

    // Pro unlimited (maxProjects: Infinity) allows 4th project
    const r4Pro = PRJ.saveProject({ id: "p4", name: "Design 4 Pro", design: baseDesign }, { storage: st, maxProjects: Infinity });
    eq(r4Pro.ok, true);
    eq(PRJ.listProjects(st).length, 4);

    // Delete works
    eq(PRJ.deleteProject("p2", st), true);
    eq(PRJ.getProject("p2", st), null);
    eq(PRJ.deleteProject("missing", st), false);
    eq(PRJ.listProjects(st).length, 3);
  });

  test("exportProjectJson and importProjectJson round-trip cleanly", function () {
    const d = P.designFromPreset(P.PRESETS[1]);
    const json = PRJ.exportProjectJson({ id: "exp_1", name: "Pi 5 Thermal Study", notes: "Rev A", design: d });
    const imp = PRJ.importProjectJson(json);
    eq(imp.ok, true);
    eq(imp.project.id, "exp_1");
    eq(imp.project.name, "Pi 5 Thermal Study");
    eq(imp.project.design.W, d.W);

    const bad = PRJ.importProjectJson("not-json");
    eq(bad.ok, false);
  });

  test("compareProjects handles active copper, passive copper:null, >200C cap, CSV/JSON & PDF integration", function () {
    const activeDesign = P.designFromPreset(P.PRESETS[0]);
    const passivePreset = P.PRESETS.find(function (p) { return p.copper === null; });
    const passiveDesign = P.designFromPreset(passivePreset);
    const hotBareDesign = P.sanitizeDesign({
      gen: "heatsink", W: 40, D: 40, fins: 0, finH: 0, baseT: 2,
      power: 150, amb: 25, air: "natural", mat: "fr4", rjc: 1.0,
      copper: null, railV: null, presetName: "Extreme Uncooled Bare Die"
    }).design;

    const report = PRJ.compareProjects([
      { id: "c1", name: "Active, \"Baseline\"", design: activeDesign },
      { id: "c2", name: "Passive Mechanical", design: passiveDesign },
      { id: "c3", name: "Over-Limit Bare Die", design: hotBareDesign }
    ]);

    eq(report.rows.length, 3);
    eq(report.entries.length, 3);
    eq(report.rows[0].hasCopper, true);
    ok(report.rows[0].irDropMv > 0);
    eq(report.rows[1].hasCopper, false);
    eq(report.rows[1].hasPowerDelivery, false);
    eq(report.rows[1].irDropMv, null);
    eq(report.rows[1].irDropDisplay, "N/A");

    // >200C cap formatting
    ok(report.rows[2].peakTj > 200);
    eq(report.rows[2].peakTjDisplay, ">200 °C");
    ok(report.rows[2].peakTjFullDisplay.indexOf("model limit") !== -1);
    eq(report.rows[2].deltaTjC, null);

    // CSV RFC 4180 escaping
    const csv = PRJ.comparisonToCSV(report);
    ok(csv.indexOf("\"Active, \"\"Baseline\"\"\"") !== -1, "CSV escapes commas and quotes");
    ok(csv.indexOf(">200 °C") !== -1, "CSV uses capped >200 °C display");

    const jsonStr = PRJ.comparisonToJSON(report);
    const parsed = JSON.parse(jsonStr);
    eq(parsed.rows.length, 3);

    // Direct integration with exporters.js generatePDFReport
    const tr = T.solveThermal(activeDesign);
    const er = EL.solveElectrical(activeDesign, tr);
    const pdfOut = E.generatePDFReport(activeDesign, tr, null, er, { comparison: report });
    eq(pdfOut.hasComparison, true);
    ok(pdfOut.pageCount >= 1);
    ok(pdfOut.pdfArrayBuffer && pdfOut.pdfArrayBuffer.byteLength > 1000);
  });
});

suite("verified.js — SHA-256, ThermoBench-5, ElectroBench-3, Grid Refinement & PDF Cert", function () {
  test("sha256PureJs matches FIPS 180-4 standard test vectors", function () {
    eq(
      VER.sha256PureJs(""),
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    );
    eq(
      VER.sha256PureJs("abc"),
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
  });

  test("runVerifiedSuite runs real benchmarks, grid refinement, calibration, deterministic SHA-256 (WebCrypto == PureJS), and PDF cert", function () {
    const script = `
      const assert = require("node:assert/strict");
      const P = require("./presets.js");
      const T = require("./thermal-solver.js");
      const EL = require("./electrical-solver.js");
      const E = require("./exporters.js");
      const VER = require("./verified.js");

      (async () => {
        const d = P.designFromPreset(P.PRESETS[0]);
        const ts = "2026-11-28T12:00:00.000Z";

        // 1. Verify WebCrypto sha256Hex matches pure-JS sha256PureJs
        const hWeb = await VER.sha256Hex("abc");
        const hPure = await VER.sha256Hex("abc", { forcePureJs: true });
        assert.equal(hWeb, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert.equal(hWeb, hPure);

        // 2. Run full Verified suite via WebCrypto
        const cert1 = await VER.runVerifiedSuite(d, {
          timestamp: ts,
          calibrationOffsetC: 1.5,
          deratingMarginC: 5.0
        });
        assert.equal(cert1.version, "1.0");
        assert.equal(cert1.verified, true);
        assert.equal(cert1.thermoBench.pass, true);
        assert.equal(cert1.thermoBench.allPass, true);
        assert.equal(cert1.thermoBench.cases.length, 5);
        assert.equal(cert1.electroBench.pass, true);
        assert.equal(cert1.electroBench.allPass, true);
        assert.equal(cert1.electroBench.cases.length, 3);
        assert.equal(cert1.gridRefinement.pass, true);
        assert.ok(cert1.gridRefinement.tj32 > d.amb);
        assert.ok(cert1.gridRefinement.tj64 > d.amb);
        assert.equal(cert1.calibration.offsetC, 1.5);
        assert.equal(cert1.calibration.deratingMarginC, 5.0);
        assert.ok(Math.abs(cert1.calibration.adjustedTjC - (cert1.gridRefinement.tj64 + 6.5)) < 0.05);
        assert.match(cert1.digestSha256, /^[0-9a-f]{64}$/);

        // 3. Simulate non-secure context (no crypto.subtle) and verify identical deterministic digest
        const origCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
        Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true, writable: true });
        try {
          const cert2 = await VER.runVerifiedSuite(d, {
            timestamp: ts,
            calibrationOffsetC: 1.5,
            deratingMarginC: 5.0
          });
          assert.equal(cert2.digestSha256, cert1.digestSha256);
        } finally {
          if (origCrypto) Object.defineProperty(globalThis, "crypto", origCrypto);
        }

        // 4. Verify direct integration with exporters.js generatePDFReport
        const tr = T.solveThermal(d);
        const er = EL.solveElectrical(d, tr);
        const pdf = E.generatePDFReport(d, tr, null, er, { verifiedCert: cert1 });
        assert.equal(pdf.hasVerifiedCert, true);
        assert.ok(pdf.pdfArrayBuffer && pdf.pdfArrayBuffer.byteLength > 1000);
      })().catch((e) => {
        console.error(e);
        process.exit(1);
      });
    `;
    runAsyncNodeScript(script);
  });
});

suite("enterprise.js — Private Preset Library, Lock Enforcement & On-Prem Config", function () {
  test("Private library CRUD, lock enforcement, and JSON export/import round-trip", function () {
    eq(ENT.PRIVATE_LIB_KEY, "solidsay_private_library_v1");
    const st = createMockStorage();

    const empty = ENT.getPrivateLibrary(st);
    eq(empty.org, "");
    eq(empty.locked, false);
    eq(empty.presets.length, 0);

    const add1 = ENT.addPrivatePreset({
      id: "corp_hs_1",
      name: "Acme Custom Heatsink",
      gen: "heatsink", W: 100, D: 80, fins: 12, finH: 20, power: 40, mat: "aluminum",
      copper: null, railV: null
    }, { storage: st, org: "Acme Hardware" });
    eq(add1.ok, true);
    eq(add1.library.org, "Acme Hardware");
    eq(add1.library.presets.length, 1);

    // Export before locking
    const exportedJson = ENT.exportPrivateLibraryJson(st);
    ok(exportedJson.indexOf("Acme Custom Heatsink") !== -1);

    // Lock library and verify add/remove/import are all rejected
    const lockRes = ENT.setLibraryLocked(true, st);
    eq(lockRes.ok, true);
    eq(lockRes.library.locked, true);

    const addLocked = ENT.addPrivatePreset({ id: "corp_hs_2", name: "Blocked", gen: "heatsink", copper: null, railV: null }, { storage: st });
    eq(addLocked.ok, false);
    ok(addLocked.error.toLowerCase().indexOf("locked") !== -1);

    const remLocked = ENT.removePrivatePreset("corp_hs_1", { storage: st });
    eq(remLocked.ok, false);
    ok(remLocked.error.toLowerCase().indexOf("locked") !== -1);

    const impLocked = ENT.importPrivateLibraryJson(exportedJson, { storage: st });
    eq(impLocked.ok, false);
    ok(impLocked.error.toLowerCase().indexOf("locked") !== -1);

    // Unlock and remove
    ENT.setLibraryLocked(false, st);
    const remOk = ENT.removePrivatePreset("corp_hs_1", { storage: st });
    eq(remOk.ok, true);
    eq(remOk.library.presets.length, 0);

    // Import back from exported private library JSON
    const impOk = ENT.importPrivateLibraryJson(exportedJson, { storage: st });
    eq(impOk.ok, true);
    eq(impOk.count, 1);
    eq(impOk.library.presets[0].id, "corp_hs_1");

    // Also import a SolidSay-Pack-v1 payload
    const packJson = MKT.exportPackJson({ id: "ent-pack", name: "Ent Pack", author: "Acme" }, [PP.PACK_CATALOG[0].presets[0]]);
    const impPack = ENT.importPrivateLibraryJson(packJson, { storage: st });
    eq(impPack.ok, true);
    eq(impPack.count, 1);
    eq(impPack.library.presets.length, 2);
  });

  test("generateOnPremConfig handles full demo enterprise payload, VerificationResult wrapper, and null/partial payloads", function () {
    const st = createMockStorage();
    ENT.addPrivatePreset({ id: "p1", name: "Org Preset", gen: "heatsink", copper: null, railV: null }, { storage: st });
    ENT.setLibraryLocked(true, st);

    const parsedDemo = L.parseLicenseKey(L.DEMO_KEYS.enterprise);
    ok(parsedDemo.ok);

    // Full raw payload
    const cfg1 = ENT.generateOnPremConfig(parsedDemo.payload, { storage: st });
    eq(cfg1.filename, "solidsay-onprem-config.json");
    eq(cfg1.config.schema, "SolidSay-OnPrem-v1");
    eq(cfg1.config.tier, "enterprise");
    eq(cfg1.config.seats, 25);
    eq(cfg1.config.org, "SolidSay Enterprise Demo");
    eq(cfg1.config.airgapMode, true);
    eq(cfg1.config.telemetry, false);
    eq(cfg1.config.privateLibraryPolicy.locked, true);
    eq(cfg1.config.privateLibraryPolicy.presetCount, 1);
    ok(cfg1.config.offlineBundleManifest.indexOf("enterprise.js") !== -1);
    eq(cfg1.json, JSON.stringify(cfg1.config, null, 2));

    // VerificationResult wrapper shape ({ valid, payload })
    const cfg2 = ENT.generateOnPremConfig({ valid: true, payload: parsedDemo.payload }, { storage: st });
    eq(cfg2.config.tier, "enterprise");
    eq(cfg2.config.seats, 25);

    // Null / partial payload graceful handling
    const cfgNull = ENT.generateOnPremConfig(null, { storage: st });
    eq(cfgNull.config.tier, "free");
    eq(cfgNull.config.licensed, false);
    eq(cfgNull.config.seats, 1);
    eq(cfgNull.config.airgapMode, true);
  });
});
