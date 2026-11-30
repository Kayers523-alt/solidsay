#!/usr/bin/env python3
"""Tier 2: Boundary, Corner & Negative Cases (80 tests: 16 feature areas x 5).

Tests security tampering, malformed inputs, passive copper:null designs, >200 C
model limits, quota limits, lock enforcement, offline fallbacks, XSS resilience,
CSP strictness, and mobile/desktop overflow boundaries.
"""

from __future__ import annotations

import re
from typing import List

from helpers import (
    TestCase,
    TestContext,
    TestRegistry,
    assert_no_horizontal_overflow,
    assert_strict_csp,
    make_mock_storage_js,
    open_guarded_page,
    require_file_exists,
    run_cli,
    run_node_json,
)

reg = TestRegistry(tier=2)


# =============================================================================
# F01 — Stripe Config Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F01-1", "F01", "isPlaceholderUrl flags placeholder URLs/empty values and returns false for real Stripe URLs")
def t2_f01_1(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        return {
          replaceMe: cfg.isPlaceholderUrl('https://buy.stripe.com/REPLACE_ME_pro'),
          placeholder: cfg.isPlaceholderUrl('https://buy.stripe.com/test_placeholder_123'),
          example: cfg.isPlaceholderUrl('https://example.com/pay'),
          empty: cfg.isPlaceholderUrl(''),
          nullVal: cfg.isPlaceholderUrl(null),
          realLike: cfg.isPlaceholderUrl('https://buy.stripe.com/a1b2c3d4e5f6g7h8'),
        };
        """
    )
    assert res["replaceMe"] is True
    assert res["placeholder"] is True
    assert res["example"] is True
    assert res["empty"] is True
    assert res["nullVal"] is True
    assert res["realLike"] is False, "Real-looking Stripe URL was incorrectly marked placeholder"


@reg.test("T2-F01-2", "F01", "getStripeLink('nonexistentSku') does not throw and returns null/safe fallback")
def t2_f01_2(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        const r1 = cfg.getStripeLink('nonexistentSku');
        const r2 = cfg.getStripeLink(null);
        return { r1: r1 === undefined ? null : r1, r2: r2 === undefined ? null : r2 };
        """
    )
    assert res["r1"] is None or isinstance(res["r1"], dict)
    assert res["r2"] is None or isinstance(res["r2"], dict)


@reg.test("T2-F01-3", "F01", "buildMailtoUrl safely encodes special characters (&, ?, %, newlines, quotes)")
def t2_f01_3(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        const uri = cfg.buildMailtoUrl('contactEmail', 'Q&A? 100% "Test"', 'Line 1\\nLine 2 & more=1');
        return { uri };
        """
    )
    uri = res["uri"]
    assert uri.startswith("mailto:"), f"Expected mailto: URI, got {uri!r}"
    assert "\n" not in uri, "Raw newline leaked into mailto URI"
    assert "%26" in uri or "%3F" in uri or "%25" in uri, f"Special characters not URI-encoded: {uri!r}"


@reg.test("T2-F01-4", "F01", "No Stripe link in STRIPE_LINKS uses http:// or javascript: schemes")
def t2_f01_4(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    links = run_node_json("return require('./monetization-config.js').STRIPE_LINKS;")
    for sku, entry in links.items():
        url = str(entry.get("url", "")).strip().lower()
        assert url.startswith("https://"), f"SKU {sku} has non-https URL: {url!r}"
        assert not url.startswith("javascript:"), f"SKU {sku} has javascript: URL"


@reg.test("T2-F01-5", "F01", "All outbound target=_blank links on monetization.html include rel=noopener")
def t2_f01_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html") as (page, guard):
        bad = page.evaluate(
            """() => {
              return Array.from(document.querySelectorAll("a[target='_blank']")).filter((a) => {
                const rel = (a.getAttribute("rel") || "").toLowerCase().split(/\\s+/);
                return !rel.includes("noopener");
              }).map((a) => a.getAttribute("href"));
            }"""
        )
        assert bad == [], f"Found target=_blank links missing rel=noopener: {bad}"
        guard.assert_clean("T2-F01-5")


# =============================================================================
# F02 — Offline License Key Security & Malformed Inputs (5 tests)
# =============================================================================

@reg.test("T2-F02-1", "F02", "Tampered payload in DEMO_KEYS.pro fails verifyLicenseKey and downgrades to Free")
def t2_f02_1(ctx: TestContext) -> None:
    require_file_exists("license.js")
    res = run_node_json(
        """
        const L = require('./license.js');
        const key = L.DEMO_KEYS.pro;
        const dot = key.indexOf('.');
        const payloadPart = key.slice(5, dot);
        const sigPart = key.slice(dot + 1);
        const ch = payloadPart[2] === 'A' ? 'B' : 'A';
        const tampered = 'SSAY-' + payloadPart.slice(0, 2) + ch + payloadPart.slice(3) + '.' + sigPart;
        return await L.verifyLicenseKey(tampered);
        """
    )
    assert res["valid"] is False, "Tampered payload must fail verification"
    assert res["entitlements"]["isPro"] is False, "Tampered payload must not grant Pro entitlements"


@reg.test("T2-F02-2", "F02", "Tampered signature in DEMO_KEYS.pro fails verifyLicenseKey")
def t2_f02_2(ctx: TestContext) -> None:
    require_file_exists("license.js")
    res = run_node_json(
        """
        const L = require('./license.js');
        const key = L.DEMO_KEYS.pro;
        const dot = key.indexOf('.');
        const sigPart = key.slice(dot + 1);
        const ch = sigPart[4] === 'A' ? 'B' : 'A';
        const tampered = key.slice(0, dot + 1) + sigPart.slice(0, 4) + ch + sigPart.slice(5);
        return await L.verifyLicenseKey(tampered);
        """
    )
    assert res["valid"] is False, "Tampered signature must fail verification"
    assert res["entitlements"]["isPro"] is False


@reg.test("T2-F02-3", "F02", "Expired license key (nowMs beyond payload.expires) does NOT grant Pro features")
def t2_f02_3(ctx: TestContext) -> None:
    require_file_exists("license.js")
    res = run_node_json(
        """
        const L = require('./license.js');
        const parsed = L.parseLicenseKey(L.DEMO_KEYS.pro);
        const farFuture = Date.UTC(2099, 0, 1);
        const expMs = parsed.payload && parsed.payload.expires ? Date.parse(parsed.payload.expires) + 86400000 : farFuture;
        const ver = await L.verifyLicenseKey(L.DEMO_KEYS.pro, expMs);
        const entDirect = L.getEntitlements(
          Object.assign({}, parsed.payload, { expires: '2020-01-01T00:00:00Z' }),
          Date.UTC(2025, 0, 1)
        );
        return { ver, entDirect };
        """
    )
    assert res["entDirect"]["active"] is False and res["entDirect"]["isPro"] is False, (
        f"Expired payload must not be active/Pro: {res['entDirect']}"
    )
    if res["ver"].get("payload") and res["ver"]["payload"].get("expires"):
        assert res["ver"]["valid"] is False or res["ver"]["entitlements"]["active"] is False


@reg.test("T2-F02-4", "F02", "Malformed license key inputs fail gracefully without throwing")
def t2_f02_4(ctx: TestContext) -> None:
    require_file_exists("license.js")
    res = run_node_json(
        """
        const L = require('./license.js');
        const badInputs = ['', null, undefined, 'not-a-key', 'SSAY-onlyonepart', 'SSAY-!!!.!!!', 'SSAY-e30.e30'];
        const results = [];
        for (const inp of badInputs) {
          const p = L.parseLicenseKey(inp);
          const v = await L.verifyLicenseKey(inp);
          results.push({ inp: String(inp), parseOk: !!(p && p.ok), valid: !!(v && v.valid), isPro: !!(v && v.entitlements && v.entitlements.isPro) });
        }
        return results;
        """
    )
    for r in res:
        assert r["valid"] is False and r["isPro"] is False, f"Malformed key {r['inp']!r} unexpectedly validated"


@reg.test("T2-F02-5", "F02", "Corrupted localStorage solidsay_license_v1 safely falls back to Free and does not crash index.html")
def t2_f02_5(ctx: TestContext) -> None:
    init_js = "localStorage.setItem('solidsay_license_v1', '{broken-json-and-bad-sig');"
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html", init_script=init_js) as (page, guard):
        res = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              if (!L) return { ok: false, reason: 'SolidSayLicense missing' };
              const r = await L.loadStoredLicense();
              return { ok: true, valid: r.valid, isPro: r.entitlements.isPro, tier: r.entitlements.tier };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["valid"] is False and res["isPro"] is False and res["tier"] == "free"
        guard.assert_clean("T2-F02-5")


# =============================================================================
# F03 — Pro Preset Packs Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F03-1", "F03", "getPackById('unknown-pack') returns null/undefined cleanly without throwing")
def t2_f03_1(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json("const r = require('./preset-packs.js').getPackById('unknown-pack'); return r === undefined ? null : r;")
    assert res is None, f"Expected null for unknown pack, got {res!r}"


@reg.test("T2-F03-2", "F03", "validatePackJson rejects null, {}, and wrong schema with valid:false and non-empty errors")
def t2_f03_2(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json(
        """
        const PP = require('./preset-packs.js');
        return [
          PP.validatePackJson(null),
          PP.validatePackJson({}),
          PP.validatePackJson({ schema: 'wrong', presets: [] }),
        ];
        """
    )
    for item in res:
        assert item["valid"] is False and len(item.get("errors", [])) >= 1, f"Expected validation failure, got {item}"


@reg.test("T2-F03-3", "F03", "validatePackJson rejects a pack containing a preset with missing required fields")
def t2_f03_3(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json(
        """
        const PP = require('./preset-packs.js');
        return PP.validatePackJson({
          schema: 'SolidSay-Pack-v1',
          id: 'bad-pack',
          name: 'Bad Pack',
          presets: [{ broken: true }],
        });
        """
    )
    assert res["valid"] is False and len(res.get("errors", [])) >= 1


@reg.test("T2-F03-4", "F03", "Free tier entitlements gate proPresetPacks (false)")
def t2_f03_4(ctx: TestContext) -> None:
    require_file_exists("license.js")
    res = run_node_json("return require('./license.js').getEntitlements(null).features.proPresetPacks;")
    assert res is False


@reg.test("T2-F03-5", "F03", "Loading and solving all Pro pack presets never mutates SolidSayPresets.PRESETS.length (50)")
def t2_f03_5(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const PP = require('./preset-packs.js');
        const before = P.PRESETS.length;
        for (const p of PP.getAllPackPresets()) {
          const d = P.designFromPreset(p);
          P.buildDesignMesh(d);
          T.solveThermal(d);
        }
        return { before, after: P.PRESETS.length };
        """
    )
    assert res["before"] == 50 and res["after"] == 50


# =============================================================================
# F04 — STEP Export Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F04-1", "F04", "exportSTEP succeeds on copper:null passive design without touching undefined copper fields")
def t2_f04_1(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const E = require('./exporters.js');
        if (typeof E.exportSTEP !== 'function') throw new Error('exportSTEP missing');
        const passive = P.PRESETS.find((p) => p.copper === null);
        const out = E.exportSTEP(P.designFromPreset(passive));
        return { ok: out.isWatertight && out.faceCount > 0 && out.text.startsWith('ISO-10303-21;') };
        """
    )
    assert res["ok"] is True


@reg.test("T2-F04-2", "F04", "exportSTEP on extreme >200 C high-power 750W MI300X produces finite coordinates")
def t2_f04_2(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const E = require('./exporters.js');
        if (typeof E.exportSTEP !== 'function') throw new Error('exportSTEP missing');
        const mi = P.PRESETS.find((p) => /mi300x/i.test(p.name || '')) || P.FAMOUS_BOARDS.find((b) => b.id === 'mi300x');
        const out = E.exportSTEP(P.designFromPreset(mi));
        return {
          hasNaN: /NaN|Infinity|undefined/.test(out.text),
          faceCount: out.faceCount,
          isWatertight: out.isWatertight,
        };
        """
    )
    assert res["hasNaN"] is False and res["faceCount"] > 0 and res["isWatertight"] is True


@reg.test("T2-F04-3", "F04", "exportSTEP on extreme/clamped dimensions sanitized by presets.js produces valid STEP")
def t2_f04_3(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const E = require('./exporters.js');
        if (typeof E.exportSTEP !== 'function') throw new Error('exportSTEP missing');
        const raw = Object.assign({}, P.designFromPreset(P.PRESETS[0]), { W: 0.01, D: 99999, H: -5 });
        const san = P.sanitizeDesign(raw).design;
        const out = E.exportSTEP(san);
        return {
          startsOk: out.text.trim().startsWith('ISO-10303-21;'),
          endsOk: out.text.trim().endsWith('END-ISO-10303-21;'),
          hasBad: /NaN|Infinity|undefined/.test(out.text),
        };
        """
    )
    assert res["startsOk"] and res["endsOk"] and not res["hasBad"]


@reg.test("T2-F04-4", "F04", "exportSTEP output contains zero NaN, undefined, or Infinity tokens")
def t2_f04_4(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const E = require('./exporters.js');
        if (typeof E.exportSTEP !== 'function') throw new Error('exportSTEP missing');
        const bad = [];
        for (let i = 0; i < 5; i++) {
          const out = E.exportSTEP(P.designFromPreset(P.PRESETS[i]));
          if (/NaN|Infinity|undefined/.test(out.text)) bad.push(i);
        }
        return bad;
        """
    )
    assert res == [], f"Found NaN/Infinity/undefined in STEP output for presets: {res}"


@reg.test("T2-F04-5", "F04", "Free tier entitlements gate stepExport (false)")
def t2_f04_5(ctx: TestContext) -> None:
    require_file_exists("license.js")
    res = run_node_json("return require('./license.js').getEntitlements(null).features.stepExport;")
    assert res is False


# =============================================================================
# F05 — Batch Export (ZIP) Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F05-1", "F05", "exportBatchZip handles mixed active-copper and copper:null passive items cleanly")
def t2_f05_1(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const EL = require('./electrical-solver.js');
        const E = require('./exporters.js');
        if (typeof E.exportBatchZip !== 'function') throw new Error('exportBatchZip missing');
        const dA = P.designFromPreset(P.PRESETS.find((p) => p.copper !== null));
        const dP = P.designFromPreset(P.PRESETS.find((p) => p.copper === null));
        const out = E.exportBatchZip([
          { name: 'active_one', design: dA, result: T.solveThermal(dA), elecResult: EL.solveElectrical(dA) },
          { name: 'passive_one', design: dP, result: T.solveThermal(dP), elecResult: EL.solveElectrical(dP) },
        ], ['stl', 'step']);
        return { files: out.files, csvLen: out.summaryCsv.trim().split(/\\r?\\n/).length };
        """
    )
    assert res["csvLen"] == 3 and "manifest.json" in res["files"]


@reg.test("T2-F05-2", "F05", "exportBatchZip deduplicates identical preset names so ZIP entries never collide")
def t2_f05_2(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const E = require('./exporters.js');
        if (typeof E.exportBatchZip !== 'function') throw new Error('exportBatchZip missing');
        const d = P.designFromPreset(P.PRESETS[0]);
        const out = E.exportBatchZip([
          { name: 'same_name', design: d },
          { name: 'same_name', design: d },
        ], ['stl']);
        return { files: out.files, unique: new Set(out.files).size };
        """
    )
    assert res["unique"] == len(res["files"]), f"Duplicate filenames in batch ZIP: {res['files']}"
    assert len([f for f in res["files"] if f.endswith(".stl")]) == 2


@reg.test("T2-F05-3", "F05", "exportBatchZip with single format ['stl'] includes only .stl + manifest.json + summary.csv")
def t2_f05_3(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const E = require('./exporters.js');
        if (typeof E.exportBatchZip !== 'function') throw new Error('exportBatchZip missing');
        const d = P.designFromPreset(P.PRESETS[0]);
        const out = E.exportBatchZip([{ name: 'only_stl', design: d }], ['stl']);
        return out.files;
        """
    )
    assert "manifest.json" in res and "summary.csv" in res
    assert any(f.endswith(".stl") for f in res)
    assert not any(f.endswith((".step", ".usdz", ".pdf")) for f in res), f"Extraneous formats included: {res}"


@reg.test("T2-F05-4", "F05", "exportBatchZip with empty items:[] handles gracefully without unhandled crash")
def t2_f05_4(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const E = require('./exporters.js');
        if (typeof E.exportBatchZip !== 'function') throw new Error('exportBatchZip missing');
        try {
          const out = E.exportBatchZip([], ['stl']);
          return { mode: 'returned', hasBytes: out && out.bytes instanceof Uint8Array };
        } catch (err) {
          return { mode: 'threw', name: err && err.name ? String(err.name) : '', msg: String(err.message || err) };
        }
        """
    )
    if res["mode"] == "returned":
        assert res["hasBytes"], f"exportBatchZip([], ['stl']) returned invalid result: {res}"
    else:
        assert res["mode"] == "threw", f"Unexpected mode: {res}"
        assert res["name"] not in ("TypeError", "ReferenceError"), (
            f"exportBatchZip([], ['stl']) crashed with {res['name']}: {res['msg']}"
        )
        assert len(res["msg"]) > 0, "Expected non-empty error message"


@reg.test("T2-F05-5", "F05", "storeZip align64:true aligns file data offsets to 64 bytes while align64:false produces compact ZIP")
def t2_f05_5(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const E = require('./exporters.js');
        const enc = new TextEncoder();
        const files = [
          { name: 'model.usda', data: enc.encode('abc') },
          { name: 'tex.png', data: enc.encode('1234567890') },
        ];
        const z64 = E.storeZip(files, { align64: true });
        const z0 = E.storeZip(files, { align64: false });
        // Parse first local file header data offset in z64
        const dv = new DataView(z64.buffer, z64.byteOffset, z64.byteLength);
        const nameLen = dv.getUint16(26, true);
        const extraLen = dv.getUint16(28, true);
        const dataOffset = 30 + nameLen + extraLen;
        return { dataOffsetMod64: dataOffset % 64, len64: z64.length, len0: z0.length };
        """
    )
    assert res["dataOffsetMod64"] == 0, f"Expected 64-byte aligned offset, got mod={res['dataOffsetMod64']}"
    assert res["len0"] <= res["len64"]


# =============================================================================
# F06 — Saved Projects & Comparison Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F06-1", "F06", "Free 3-project limit: 4th saveProject returns { ok: false, limitReached: true }")
def t2_f06_1(ctx: TestContext) -> None:
    require_file_exists("projects.js")
    res = run_node_json(
        make_mock_storage_js()
        + """
        const P = require('./presets.js');
        const PR = require('./projects.js');
        const st = makeMockStorage();
        const d = P.designFromPreset(P.PRESETS[0]);
        const r1 = PR.saveProject({ name: 'P1', design: d }, { storage: st, maxProjects: PR.FREE_LIMIT });
        const r2 = PR.saveProject({ name: 'P2', design: d }, { storage: st, maxProjects: PR.FREE_LIMIT });
        const r3 = PR.saveProject({ name: 'P3', design: d }, { storage: st, maxProjects: PR.FREE_LIMIT });
        const r4 = PR.saveProject({ name: 'P4', design: d }, { storage: st, maxProjects: PR.FREE_LIMIT });
        return { freeLimit: PR.FREE_LIMIT, r1: r1.ok, r2: r2.ok, r3: r3.ok, r4 };
        """
    )
    assert res["freeLimit"] == 3
    assert res["r1"] and res["r2"] and res["r3"]
    assert res["r4"]["ok"] is False and res["r4"].get("limitReached") is True, f"Expected limitReached on 4th project: {res['r4']}"


@reg.test("T2-F06-2", "F06", "Updating an existing project at 3/3 limit succeeds and deleting frees a slot")
def t2_f06_2(ctx: TestContext) -> None:
    require_file_exists("projects.js")
    res = run_node_json(
        make_mock_storage_js()
        + """
        const P = require('./presets.js');
        const PR = require('./projects.js');
        const st = makeMockStorage();
        const d = P.designFromPreset(P.PRESETS[0]);
        const r1 = PR.saveProject({ name: 'P1', design: d }, { storage: st, maxProjects: 3 });
        PR.saveProject({ name: 'P2', design: d }, { storage: st, maxProjects: 3 });
        PR.saveProject({ name: 'P3', design: d }, { storage: st, maxProjects: 3 });
        const upd = PR.saveProject({ id: r1.project.id, name: 'P1 Updated', design: d }, { storage: st, maxProjects: 3 });
        const del = PR.deleteProject(r1.project.id, st);
        const r4 = PR.saveProject({ name: 'P4 After Delete', design: d }, { storage: st, maxProjects: 3 });
        return { updOk: upd.ok, del, r4Ok: r4.ok, count: PR.listProjects(st).length };
        """
    )
    assert res["updOk"] and res["del"] and res["r4Ok"] and res["count"] == 3


@reg.test("T2-F06-3", "F06", "importProjectJson rejects malformed JSON, empty string, and missing-design objects")
def t2_f06_3(ctx: TestContext) -> None:
    require_file_exists("projects.js")
    res = run_node_json(
        """
        const PR = require('./projects.js');
        return [
          PR.importProjectJson('{bad'),
          PR.importProjectJson(''),
          PR.importProjectJson(JSON.stringify({ name: 'No design here' })),
        ];
        """
    )
    for r in res:
        assert r["ok"] is False and r.get("error"), f"Expected importProjectJson failure, got {r}"


@reg.test("T2-F06-4", "F06", "compareProjects handles mix of active, copper:null passive, and >200 C model-limit presets")
def t2_f06_4(ctx: TestContext) -> None:
    require_file_exists("projects.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const PR = require('./projects.js');
        const active = P.PRESETS.find((p) => p.copper !== null);
        const passive = P.PRESETS.find((p) => p.copper === null);
        const hot = P.PRESETS.find((p) => /mi300x|gpu die/i.test(p.name || '')) || P.PRESETS[0];
        const rep = PR.compareProjects([
          { name: 'Active', design: P.designFromPreset(active) },
          { name: 'Passive', design: P.designFromPreset(passive) },
          { name: 'Hot750W', design: P.designFromPreset(hot) },
        ]);
        const s = JSON.stringify(rep);
        return {
          hasModelLimit: />\\s*200|model limit/i.test(s),
          csv: PR.comparisonToCSV(rep),
        };
        """
    )
    assert res["hasModelLimit"], "compareProjects did not preserve >200 C model-limit formatting"
    assert len(res["csv"].strip().splitlines()) >= 4


@reg.test("T2-F06-5", "F06", "Corrupted localStorage under solidsay_projects_v1 recovers safely to []")
def t2_f06_5(ctx: TestContext) -> None:
    require_file_exists("projects.js")
    res = run_node_json(
        make_mock_storage_js()
        + """
        const PR = require('./projects.js');
        const s1 = makeMockStorage({ solidsay_projects_v1: 'not-json' });
        const s2 = makeMockStorage({ solidsay_projects_v1: '{}' });
        return { l1: PR.listProjects(s1), l2: PR.listProjects(s2) };
        """
    )
    assert res["l1"] == [] and res["l2"] == []


# =============================================================================
# F07 — Engineering PDF Report Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F07-1", "F07", "generatePDFReport on copper:null passive design succeeds without inventing IR-drop")
def t2_f07_1(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const EL = require('./electrical-solver.js');
        const E = require('./exporters.js');
        const passive = P.PRESETS.find((p) => p.copper === null);
        const d = P.designFromPreset(passive);
        const tr = T.solveThermal(d);
        const el = EL.solveElectrical(d, tr);
        const out = E.generatePDFReport(d, tr, null, el, { assumptions: true });
        return { ok: !!(out.pdfArrayBuffer || out.pdfBlob), pageCount: out.pageCount };
        """
    )
    assert res["ok"] and res["pageCount"] >= 1


@reg.test("T2-F07-2", "F07", "generatePDFReport on >200 C model-limit design succeeds cleanly")
def t2_f07_2(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const EL = require('./electrical-solver.js');
        const E = require('./exporters.js');
        const hot = P.PRESETS.find((p) => /gpu die|mi300x/i.test(p.name || '')) || P.PRESETS[0];
        const d = P.designFromPreset(hot);
        const tr = T.solveThermal(d);
        const el = EL.solveElectrical(d, tr);
        const out = E.generatePDFReport(d, tr, null, el, { assumptions: true });
        return { peak: tr.peak, ok: !!(out.pdfArrayBuffer || out.pdfBlob), hasAssumptions: out.hasAssumptions };
        """
    )
    assert res["peak"] > 200 and res["ok"] and res["hasAssumptions"]


@reg.test("T2-F07-3", "F07", "Minimal legacy 2-arg generatePDFReport(design, result) still succeeds")
def t2_f07_3(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const E = require('./exporters.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        const tr = T.solveThermal(d);
        const out = E.generatePDFReport(d, tr);
        return { ok: !!(out.pdfArrayBuffer || out.pdfBlob) };
        """
    )
    assert res["ok"]


@reg.test("T2-F07-4", "F07", "generatePDFReport with includeHeatmap:true in headless Node degrades without ReferenceError")
def t2_f07_4(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const E = require('./exporters.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        const tr = T.solveThermal(d);
        const out = E.generatePDFReport(d, tr, null, null, { includeHeatmap: true, assumptions: true });
        return { ok: !!(out.pdfArrayBuffer || out.pdfBlob), pageCount: out.pageCount };
        """
    )
    assert res["ok"] and res["pageCount"] >= 1


@reg.test("T2-F07-5", "F07", "generatePDFReport combining comparison + verifiedCert + assumptions sets all 3 flags true")
def t2_f07_5(ctx: TestContext) -> None:
    require_file_exists("projects.js")
    require_file_exists("verified.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const EL = require('./electrical-solver.js');
        const E = require('./exporters.js');
        const PR = require('./projects.js');
        const V = require('./verified.js');
        const d0 = P.designFromPreset(P.PRESETS.find((p) => p.copper !== null));
        const d1 = P.designFromPreset(P.PRESETS.find((p) => p.copper === null));
        const tr = T.solveThermal(d0);
        const el = EL.solveElectrical(d0, tr);
        const cmp = PR.compareProjects([{ name: 'Active', design: d0 }, { name: 'Passive', design: d1 }]);
        const cert = await V.runVerifiedSuite(d0);
        const out = E.generatePDFReport(d0, tr, null, el, { assumptions: true, comparison: cmp, verifiedCert: cert });
        return {
          hasAssumptions: out.hasAssumptions,
          hasComparison: out.hasComparison,
          hasVerifiedCert: out.hasVerifiedCert,
        };
        """
    )
    assert res["hasAssumptions"] is True and res["hasComparison"] is True and res["hasVerifiedCert"] is True


# =============================================================================
# F08 — Marketplace Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F08-1", "F08", "calculateCreatorPayout handles 0, negative price, and invalid platformPct without NaN")
def t2_f08_1(ctx: TestContext) -> None:
    require_file_exists("marketplace.js")
    res = run_node_json(
        """
        const M = require('./marketplace.js');
        return {
          zero: M.calculateCreatorPayout(0),
          neg: M.calculateCreatorPayout(-50),
          overPct: M.calculateCreatorPayout(100, 150),
          negPct: M.calculateCreatorPayout(100, -10),
        };
        """
    )
    assert res["zero"]["platformFeeUSD"] == 0 and res["zero"]["creatorPayoutUSD"] == 0
    for k, v in res.items():
        for field in ("grossUSD", "platformFeeUSD", "creatorPayoutUSD"):
            assert isinstance(v[field], (int, float)) and v[field] >= 0, f"Invalid payout for {k}: {v}"


@reg.test("T2-F08-2", "F08", "calculateCreatorPayout(19.99, 25) avoids floating-point drift (sums within $0.01)")
def t2_f08_2(ctx: TestContext) -> None:
    require_file_exists("marketplace.js")
    res = run_node_json("return require('./marketplace.js').calculateCreatorPayout(19.99, 25);")
    total = round(res["platformFeeUSD"] + res["creatorPayoutUSD"], 2)
    assert abs(total - 19.99) <= 0.01, f"Cent drift detected: {res}"


@reg.test("T2-F08-3", "F08", "validateTemplateSubmission rejects null, {}, missing preset, and invalid category")
def t2_f08_3(ctx: TestContext) -> None:
    require_file_exists("marketplace.js")
    res = run_node_json(
        """
        const M = require('./marketplace.js');
        return [
          M.validateTemplateSubmission(null),
          M.validateTemplateSubmission({}),
          M.validateTemplateSubmission({ id: 'x', name: 'X', category: 'invalid-cat', preset: {} }),
        ];
        """
    )
    for r in res:
        assert r["valid"] is False and len(r.get("errors", [])) >= 1


@reg.test("T2-F08-4", "F08", "importPackJson rejects malformed JSON, wrong schema, and empty presets")
def t2_f08_4(ctx: TestContext) -> None:
    require_file_exists("marketplace.js")
    res = run_node_json(
        """
        const M = require('./marketplace.js');
        return [
          M.importPackJson('{'),
          M.importPackJson(JSON.stringify({ schema: 'bad-v99', presets: [] })),
          M.importPackJson(JSON.stringify({ schema: 'SolidSay-Pack-v1', id: 'empty', name: 'Empty', presets: [] })),
        ];
        """
    )
    for r in res:
        assert r["valid"] is False and len(r.get("errors", [])) >= 1


@reg.test("T2-F08-5", "F08", "Every SKU referenced in MARKETPLACE_TEMPLATES exists in STRIPE_LINKS")
def t2_f08_5(ctx: TestContext) -> None:
    require_file_exists("marketplace.js")
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const M = require('./marketplace.js');
        const cfg = require('./monetization-config.js');
        return M.MARKETPLACE_TEMPLATES.map((t) => ({ id: t.id, sku: t.sku, exists: Boolean(cfg.STRIPE_LINKS[t.sku]) }));
        """
    )
    for item in res:
        assert item["exists"], f"Template {item['id']} references unknown SKU {item['sku']!r}"


# =============================================================================
# F09 — SolidSay Verified Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F09-1", "F09", "runVerifiedSuite on copper:null passive design completes cleanly")
def t2_f09_1(ctx: TestContext) -> None:
    require_file_exists("verified.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const V = require('./verified.js');
        const passive = P.PRESETS.find((p) => p.copper === null);
        const cert = await V.runVerifiedSuite(P.designFromPreset(passive));
        return { verified: cert.verified, digest: cert.digestSha256 };
        """
    )
    assert res["verified"] is True and re.fullmatch(r"[0-9a-f]{64}", res["digest"] or "")


@reg.test("T2-F09-2", "F09", "runVerifiedSuite on >200 C high-power design returns finite gridRefinement & 64-hex digest")
def t2_f09_2(ctx: TestContext) -> None:
    require_file_exists("verified.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const V = require('./verified.js');
        const hot = P.PRESETS.find((p) => /gpu die|mi300x/i.test(p.name || '')) || P.PRESETS[0];
        const cert = await V.runVerifiedSuite(P.designFromPreset(hot));
        return {
          tj32: cert.gridRefinement.tj32,
          tj64: cert.gridRefinement.tj64,
          deltaC: cert.gridRefinement.deltaC,
          digest: cert.digestSha256,
        };
        """
    )
    assert all(isinstance(res[k], (int, float)) for k in ("tj32", "tj64", "deltaC"))
    assert re.fullmatch(r"[0-9a-f]{64}", res["digest"] or "")


@reg.test("T2-F09-3", "F09", "Negative calibrationOffsetC and zero deratingMarginC compute exact adjustedTjC without NaN")
def t2_f09_3(ctx: TestContext) -> None:
    require_file_exists("verified.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const V = require('./verified.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        const c0 = await V.runVerifiedSuite(d, { calibrationOffsetC: 0, deratingMarginC: 0 });
        const cNeg = await V.runVerifiedSuite(d, { calibrationOffsetC: -2.5, deratingMarginC: 0 });
        return { base: c0.calibration.adjustedTjC, neg: cNeg.calibration.adjustedTjC };
        """
    )
    assert abs((res["neg"] - res["base"]) - (-2.5)) < 0.05


@reg.test("T2-F09-4", "F09", "Pure-JS SHA-256 fallback produces valid 64-hex digest when crypto.subtle is unavailable")
def t2_f09_4(ctx: TestContext) -> None:
    require_file_exists("verified.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const V = require('./verified.js');
        const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
        Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
        try {
          const d = P.designFromPreset(P.PRESETS[0]);
          const cert = await V.runVerifiedSuite(d);
          return { digest: cert.digestSha256 };
        } finally {
          if (origDesc) Object.defineProperty(globalThis, 'crypto', origDesc);
        }
        """
    )
    assert re.fullmatch(r"[0-9a-f]{64}", res["digest"] or ""), f"Fallback SHA-256 failed: {res}"


@reg.test("T2-F09-5", "F09", "Free and standard Pro (non-Verified) licenses have verifiedSuite === false")
def t2_f09_5(ctx: TestContext) -> None:
    require_file_exists("license.js")
    res = run_node_json(
        """
        const L = require('./license.js');
        const free = L.getEntitlements(null);
        const pro = (await L.verifyLicenseKey(L.DEMO_KEYS.pro)).entitlements;
        return { freeVer: free.features.verifiedSuite, proVer: pro.features.verifiedSuite };
        """
    )
    assert res["freeVer"] is False and res["proVer"] is False


# =============================================================================
# F10 — Team & Enterprise Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F10-1", "F10", "Locked Private Library rejects add, remove, and import mutations leaving presets unchanged")
def t2_f10_1(ctx: TestContext) -> None:
    require_file_exists("enterprise.js")
    res = run_node_json(
        make_mock_storage_js()
        + """
        const P = require('./presets.js');
        const ENT = require('./enterprise.js');
        const st = makeMockStorage();
        const add1 = ENT.addPrivatePreset(Object.assign({ id: 'keep_1', name: 'Keep Me' }, P.PRESETS[0]), { storage: st });
        ENT.setLibraryLocked(true, st);
        const addBlocked = ENT.addPrivatePreset(Object.assign({ id: 'new_2', name: 'Blocked' }, P.PRESETS[1]), { storage: st });
        const remBlocked = ENT.removePrivatePreset(add1.library.presets[0].id, { storage: st });
        const impBlocked = ENT.importPrivateLibraryJson(JSON.stringify({ presets: [P.PRESETS[2]] }), { storage: st });
        const after = ENT.getPrivateLibrary(st);
        return {
          addBlocked: addBlocked.ok,
          remBlocked: remBlocked.ok,
          impBlocked: impBlocked.ok,
          count: after.presets.length,
          locked: after.locked,
        };
        """
    )
    assert res["locked"] is True and res["count"] == 1
    assert res["addBlocked"] is False and res["remBlocked"] is False and res["impBlocked"] is False


@reg.test("T2-F10-2", "F10", "Unlocking via setLibraryLocked(false) re-enables addPrivatePreset and removePrivatePreset")
def t2_f10_2(ctx: TestContext) -> None:
    require_file_exists("enterprise.js")
    res = run_node_json(
        make_mock_storage_js()
        + """
        const P = require('./presets.js');
        const ENT = require('./enterprise.js');
        const st = makeMockStorage();
        ENT.setLibraryLocked(true, st);
        ENT.setLibraryLocked(false, st);
        const added = ENT.addPrivatePreset(Object.assign({ id: 'u1', name: 'Unlocked' }, P.PRESETS[0]), { storage: st });
        const removed = ENT.removePrivatePreset(added.library.presets[0].id, { storage: st });
        return { addOk: added.ok, remOk: removed.ok };
        """
    )
    assert res["addOk"] is True and res["remOk"] is True


@reg.test("T2-F10-3", "F10", "importPrivateLibraryJson rejects malformed JSON and non-array presets")
def t2_f10_3(ctx: TestContext) -> None:
    require_file_exists("enterprise.js")
    res = run_node_json(
        make_mock_storage_js()
        + """
        const ENT = require('./enterprise.js');
        const st = makeMockStorage();
        return [
          ENT.importPrivateLibraryJson('{broken', { storage: st }),
          ENT.importPrivateLibraryJson(JSON.stringify({ presets: 'not-an-array' }), { storage: st }),
        ];
        """
    )
    for r in res:
        assert r["ok"] is False and r.get("error")


@reg.test("T2-F10-4", "F10", "removePrivatePreset('nonexistent-id') returns { ok: false } without mutating existing presets")
def t2_f10_4(ctx: TestContext) -> None:
    require_file_exists("enterprise.js")
    res = run_node_json(
        make_mock_storage_js()
        + """
        const P = require('./presets.js');
        const ENT = require('./enterprise.js');
        const st = makeMockStorage();
        ENT.addPrivatePreset(Object.assign({ id: 'real_1', name: 'Real' }, P.PRESETS[0]), { storage: st });
        const r = ENT.removePrivatePreset('nonexistent-id', { storage: st });
        return { ok: r.ok, count: ENT.getPrivateLibrary(st).presets.length };
        """
    )
    assert res["ok"] is False and res["count"] == 1


@reg.test("T2-F10-5", "F10", "generateOnPremConfig(null) handles missing org/seats safely without crashing")
def t2_f10_5(ctx: TestContext) -> None:
    require_file_exists("enterprise.js")
    res = run_node_json(
        """
        const ENT = require('./enterprise.js');
        const out = ENT.generateOnPremConfig(null);
        const parsed = JSON.parse(out.json);
        return { filename: out.filename, hasConfig: !!(parsed && typeof parsed === 'object') };
        """
    )
    assert res["filename"] == "solidsay-onprem-config.json" and res["hasConfig"]


# =============================================================================
# F11 — Print-on-Demand & Affiliate Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F11-1", "F11", "buildPrintServiceUrl('unknown-service', design) handles invalid service gracefully")
def t2_f11_1(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        try {
          const r = cfg.buildPrintServiceUrl('unknown-service', { W: 50, D: 50, H: 10 });
          return { mode: 'returned', val: r === undefined ? null : r };
        } catch (err) {
          return { mode: 'threw', name: err && err.name ? err.name : '', msg: String(err && err.message || err) };
        }
        """
    )
    if res["mode"] == "returned":
        assert res["val"] is None or isinstance(res["val"], dict)
    else:
        assert res["name"] not in ("TypeError", "ReferenceError"), f"Unexpected crash: {res}"
        assert len(res["msg"]) > 0, "Expected descriptive error message for unknown print service"


@reg.test("T2-F11-2", "F11", "buildPrintServiceUrl('jlc3dp', {}) falls back safely without NaN")
def t2_f11_2(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json("return require('./monetization-config.js').buildPrintServiceUrl('jlc3dp', {});")
    s = str(res)
    assert "NaN" not in s and "undefined" not in s
    assert str(res["url"]).startswith("https://")


@reg.test("T2-F11-3", "F11", "buildPartAffiliateUrl({}) and buildPartAffiliateUrl(null) handle missing fields without throwing")
def t2_f11_3(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        return {
          empty: cfg.buildPartAffiliateUrl({}) || null,
          nil: cfg.buildPartAffiliateUrl(null) || null,
        };
        """
    )
    assert res["empty"] is None or isinstance(res["empty"], dict)
    assert res["nil"] is None or isinstance(res["nil"], dict)


@reg.test("T2-F11-4", "F11", "buildPartAffiliateUrl properly URL-encodes MPNs with spaces, slashes, and plus signs")
def t2_f11_4(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        return cfg.buildPartAffiliateUrl({
          id: 't1', kind: 'tim', mfr: 'Test', mpn: 'PAD 100/20+PRO', desc: 'Thermal Pad', priceUSD: 4.5,
          distributor: { name: 'DigiKey', query: 'PAD 100/20+PRO' },
        });
        """
    )
    url = res["url"]
    assert url.startswith("https://")
    assert " " not in url, f"Unencoded space in affiliate URL: {url!r}"


@reg.test("T2-F11-5", "F11", "All generated print and affiliate URLs use https:// scheme only")
def t2_f11_5(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const cfg = require('./monetization-config.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        const urls = [
          cfg.buildPrintServiceUrl('jlc3dp', d).url,
          cfg.buildPrintServiceUrl('craftcloud', d).url,
          ...P.PARTS_CATALOG.map((p) => cfg.buildPartAffiliateUrl(p).url),
        ];
        return urls;
        """
    )
    assert len(res) >= 20
    for u in res:
        assert str(u).startswith("https://"), f"Non-https URL generated: {u!r}"


# =============================================================================
# F12 — Sponsorships & Sponsored Preset Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F12-1", "F12", "getSponsoredPreset(999) wraps or returns safe fallback without throwing")
def t2_f12_1(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json("const r = require('./preset-packs.js').getSponsoredPreset(999); return r === undefined ? null : r;")
    assert res is None or (isinstance(res, dict) and res.get("badge") == "SPONSORED")


@reg.test("T2-F12-2", "F12", "Every entry in SPONSORED_PRESETS has badge === 'SPONSORED' and valid https sponsorUrl")
def t2_f12_2(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json("return require('./preset-packs.js').SPONSORED_PRESETS;")
    assert len(res) >= 1
    for s in res:
        assert s.get("badge") == "SPONSORED"
        assert str(s.get("sponsorUrl", "")).startswith("https://")


@reg.test("T2-F12-3", "F12", "Loading and solving a sponsored preset never mutates SolidSayPresets.PRESETS.length (50)")
def t2_f12_3(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const PP = require('./preset-packs.js');
        const sp = PP.getSponsoredPreset(0);
        const d = P.designFromPreset(sp.preset);
        P.buildDesignMesh(d);
        T.solveThermal(d);
        return P.PRESETS.length;
        """
    )
    assert res == 50


@reg.test("T2-F12-4", "F12", "Sponsored preset badge on index.html is visibly rendered (not hidden)")
def t2_f12_4(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        badge = page.get_by_text(re.compile(r"\bSPONSORED\b", re.I))
        assert badge.count() >= 1, "No SPONSORED badge found on index.html"
        visible = any(badge.nth(i).is_visible() for i in range(badge.count()))
        assert visible, "SPONSORED badge exists in DOM but is hidden"
        guard.assert_clean("T2-F12-4")


@reg.test("T2-F12-5", "F12", "External sponsor/donation links on monetization.html trigger zero background network fetches")
def t2_f12_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html") as (page, guard):
        page.wait_for_timeout(300)
        assert guard.external_requests == [], f"Background external requests fired: {guard.external_requests}"
        guard.assert_clean("T2-F12-5")


# =============================================================================
# F13 — Education Licenses Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F13-1", "F13", "Education license does NOT silently grant isEnterprise or onPremConfig")
def t2_f13_1(ctx: TestContext) -> None:
    require_file_exists("license.js")
    res = run_node_json(
        """
        const L = require('./license.js');
        return (await L.verifyLicenseKey(L.DEMO_KEYS.education)).entitlements;
        """
    )
    assert res["isEducation"] is True
    assert res["isEnterprise"] is False
    assert res["features"]["onPremConfig"] is False


@reg.test("T2-F13-2", "F13", "monetization.html#education renders with zero horizontal overflow at mobile 393x852")
def t2_f13_2(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html#education", viewport=(393, 852)) as (page, guard):
        assert_no_horizontal_overflow(page)
        guard.assert_clean("T2-F13-2")


@reg.test("T2-F13-3", "F13", "Education Stripe links are https://buy.stripe.com/... and pass isPlaceholderUrl check")
def t2_f13_3(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        return {
          c: cfg.getStripeLink('eduClassroomPack'),
          d: cfg.getStripeLink('eduDepartmentPack'),
        };
        """
    )
    for k in ("c", "d"):
        assert res[k]["url"].startswith("https://buy.stripe.com/")
        assert isinstance(res[k]["isPlaceholder"], bool)


@reg.test("T2-F13-4", "F13", "Education syllabus download/preview on monetization.html#education works 100% offline")
def t2_f13_4(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html#education") as (page, guard):
        sec = page.locator("#education")
        assert sec.count() >= 1, "#education section missing"
        dl_btn = sec.first.locator(
            "button, a:not([href*='buy.stripe.com']):not([href^='mailto:'])"
        ).filter(has_text=re.compile(r"syllabus|lesson|download|outline", re.I))
        assert dl_btn.count() > 0 and dl_btn.first.is_visible(), (
            "#education missing visible syllabus/lesson-plan download or preview control"
        )

        before_text = sec.first.inner_text()
        downloads = []
        page.on("download", lambda d: downloads.append(d))

        dl_btn.first.click()
        page.wait_for_timeout(300)

        download_ok = len(downloads) >= 1 and bool(downloads[0].suggested_filename)
        after_text = sec.first.inner_text()
        preview_ok = (
            len(after_text) > len(before_text) + 20
            and bool(re.search(r"week|module|lab|lesson|syllabus|thermal|ir-drop|exercise", after_text, re.I))
        )
        modal_ok = page.evaluate(
            """() => Array.from(document.querySelectorAll('[role="dialog"], dialog[open]'))
              .some((el) => {
                const st = getComputedStyle(el);
                return st.display !== 'none' && st.visibility !== 'hidden' &&
                  /week|module|lab|lesson|syllabus|thermal|outline/i.test(el.innerText || '');
              })"""
        )
        assert download_ok or preview_ok or modal_ok, (
            "Clicking syllabus/lesson-plan control produced neither an offline download nor visible syllabus preview content"
        )
        guard.assert_clean("T2-F13-4")


@reg.test("T2-F13-5", "F13", "buildMailtoUrl('eduEmail', ...) uses EXTERNAL_LINKS.eduEmail")
def t2_f13_5(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        return {
          email: cfg.EXTERNAL_LINKS.eduEmail,
          uri: cfg.buildMailtoUrl('eduEmail', 'Classroom Pack', '30 seats'),
        };
        """
    )
    assert res["email"] in res["uri"] and "undefined" not in res["uri"]


# =============================================================================
# F14 — Paid Custom Work Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F14-1", "F14", "Generating custom work brief with empty optional fields produces no undefined/NaN")
def t2_f14_1(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html#custom-work") as (page, guard):
        sec = page.locator("#custom-work")
        assert sec.count() >= 1, "#custom-work section missing"
        btn = sec.first.get_by_role("button", name=re.compile(r"brief|generate|download|export", re.I))
        assert btn.count() >= 1, "#custom-work missing brief generator button"
        btn.first.click()
        page.wait_for_timeout(150)
        txt = sec.first.inner_text()
        assert "undefined" not in txt.lower() and "nan" not in re.findall(r"\bnan\b", txt.lower())
        guard.assert_clean("T2-F14-1")


@reg.test("T2-F14-2", "F14", "XSS payload in custom work brief inputs executes no script and causes zero pageerror")
def t2_f14_2(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html#custom-work") as (page, guard):
        sec = page.locator("#custom-work")
        assert sec.count() >= 1, "#custom-work section missing"
        payload = "<script>window.__xss_fired=1;</script>\"'&©"
        inputs = sec.first.locator("input[type='text'], textarea")
        assert inputs.count() >= 1, "#custom-work missing text inputs"
        for i in range(min(inputs.count(), 3)):
            el = inputs.nth(i)
            if el.is_visible() and el.is_editable():
                el.fill(payload)
        btn = sec.first.get_by_role("button", name=re.compile(r"brief|generate|download|export", re.I))
        if btn.count() > 0:
            btn.first.click()
            page.wait_for_timeout(150)
        xss_fired = page.evaluate("() => Boolean(window.__xss_fired)")
        assert not xss_fired, "XSS payload executed!"
        guard.assert_clean("T2-F14-2")


@reg.test("T2-F14-3", "F14", "Opening #leadModal via #stepBtn and dismissing via Escape/close leaves no stuck overlay")
def t2_f14_3(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        exp_tab = page.locator("#tabbtn-export")
        if exp_tab.count() > 0 and exp_tab.first.is_visible():
            exp_tab.first.click()
            page.wait_for_timeout(100)
        page.locator("#stepBtn").first.click()
        page.wait_for_timeout(150)
        modal = page.locator("#leadModal").first
        assert modal.is_visible(), "#leadModal did not open"
        close_btn = modal.locator("[data-close]")
        if close_btn.count() > 0 and close_btn.first.is_visible():
            close_btn.first.click()
        else:
            page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        assert not modal.is_visible(), "#leadModal remained stuck open after dismissal"
        guard.assert_clean("T2-F14-3")


@reg.test("T2-F14-4", "F14", "monetization.html#custom-work renders with zero horizontal overflow at mobile 393x852")
def t2_f14_4(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html#custom-work", viewport=(393, 852)) as (page, guard):
        assert_no_horizontal_overflow(page)
        guard.assert_clean("T2-F14-4")


@reg.test("T2-F14-5", "F14", "tools/keygen.js with invalid subcommand exits non-zero with helpful usage message")
def t2_f14_5(ctx: TestContext) -> None:
    require_file_exists("tools/keygen.js")
    rc, stdout, stderr = run_cli(["tools/keygen.js", "bogus-subcommand-xyz"])
    assert rc != 0, f"Expected non-zero exit for invalid subcommand, got {rc}"
    combined = (stdout + "\n" + stderr).strip()
    assert len(combined) > 0, "Expected usage/error output on invalid subcommand"
    assert "TypeError" not in combined and "ReferenceError" not in combined, f"Unhandled JS crash: {combined[:200]}"


# =============================================================================
# F15 — Tutorials & Deep-Links Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F15-1", "F15", "index.html?preset=nonexistent_preset_xyz_999 degrades gracefully with zero JS errors")
def t2_f15_1(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html?preset=nonexistent_preset_xyz_999") as (page, guard):
        hud = page.locator("#hudTj").inner_text().strip()
        stat = page.locator("#statTj").inner_text().strip()
        assert hud and stat
        guard.assert_clean("T2-F15-1")


@reg.test("T2-F15-2", "F15", "index.html?preset= (empty query value) degrades gracefully with zero JS errors")
def t2_f15_2(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html?preset=") as (page, guard):
        assert page.locator("#hudTj").inner_text().strip() != ""
        guard.assert_clean("T2-F15-2")


@reg.test("T2-F15-3", "F15", "XSS payload in ?preset= query param executes no script and produces zero pageerror")
def t2_f15_3(ctx: TestContext) -> None:
    url = f"{ctx.base_url}/index.html?preset=%3Cscript%3Ewindow.__xss_q%3D1%3C/script%3E"
    with open_guarded_page(ctx.browser, url) as (page, guard):
        assert not page.evaluate("() => Boolean(window.__xss_q)")
        guard.assert_clean("T2-F15-3")


@reg.test("T2-F15-4", "F15", "Every tutorial in TUTORIALS has https:// youtubeUrl and non-empty title, duration, level")
def t2_f15_4(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    tuts = run_node_json("return require('./monetization-config.js').TUTORIALS;")
    assert len(tuts) >= 1
    for t in tuts:
        assert str(t["youtubeUrl"]).startswith("https://")
        assert t["title"] and t["duration"] and t["level"]


@reg.test("T2-F15-5", "F15", "Deep-linking a passive copper:null preset renders passive electrical state without errors")
def t2_f15_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html?preset=nema17") as (page, guard):
        page.wait_for_timeout(200)
        # Switch to Thermal & PDN tab to inspect electrical readouts
        tab = page.locator("#tabbtn-thermal")
        if tab.count() > 0 and tab.first.is_visible():
            tab.first.click()
            page.wait_for_timeout(150)

        info = page.evaluate(
            """() => {
              const sel = document.getElementById("presetSelect");
              const opt = sel && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null;
              return {
                selValue: sel ? String(sel.value || "") : "",
                selText: opt ? String(opt.textContent || "").trim() : "",
                hudElec: (document.getElementById("hudElec") || {}).textContent.trim(),
                statIrDrop: (document.getElementById("statIrDrop") || {}).textContent.trim(),
                statCurrDensity: (document.getElementById("statCurrDensity") || {}).textContent.trim(),
              };
            }"""
        )
        assert re.search(r"nema", f"{info['selValue']} {info['selText']}", re.I), (
            f"?preset=nema17 did not select NEMA-17 preset in #presetSelect: {info['selValue']!r} / {info['selText']!r}"
        )
        passive_re = re.compile(r"no power delivery|passive|n/a|^—$|^-$", re.I)
        assert passive_re.search(info["hudElec"]), (
            f"#hudElec did not show passive electrical state for nema17: {info['hudElec']!r}"
        )
        assert info["statIrDrop"] in ("—", "-", "N/A", "n/a", "") or passive_re.search(info["statIrDrop"]), (
            f"#statIrDrop did not show passive state for nema17: {info['statIrDrop']!r}"
        )
        assert info["statCurrDensity"] in ("—", "-", "N/A", "n/a", "") or passive_re.search(info["statCurrDensity"]), (
            f"#statCurrDensity did not show passive state for nema17: {info['statCurrDensity']!r}"
        )
        guard.assert_clean("T2-F15-5")


# =============================================================================
# F16 — Monetization Page & CSP / Responsive Boundaries (5 tests)
# =============================================================================

@reg.test("T2-F16-1", "F16", "Zero external network requests on index.html at desktop 1280x800 and mobile 393x852")
def t2_f16_1(ctx: TestContext) -> None:
    for vp in ((1280, 800), (393, 852)):
        with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html", viewport=vp) as (page, guard):
            page.wait_for_timeout(200)
            guard.assert_clean(f"T2-F16-1@{vp[0]}x{vp[1]}")


@reg.test("T2-F16-2", "F16", "Zero external network requests on monetization.html at desktop 1280x800 and mobile 393x852")
def t2_f16_2(ctx: TestContext) -> None:
    for vp in ((1280, 800), (393, 852)):
        with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html", viewport=vp) as (page, guard):
            page.wait_for_timeout(200)
            guard.assert_clean(f"T2-F16-2@{vp[0]}x{vp[1]}")


@reg.test("T2-F16-3", "F16", "Mobile 393x852 clipping/overflow check on index.html")
def t2_f16_3(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html", viewport=(393, 852)) as (page, guard):
        assert_no_horizontal_overflow(page)
        guard.assert_clean("T2-F16-3")


@reg.test("T2-F16-4", "F16", "Mobile 393x852 clipping/overflow check on monetization.html")
def t2_f16_4(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html", viewport=(393, 852)) as (page, guard):
        assert_no_horizontal_overflow(page)
        guard.assert_clean("T2-F16-4")


@reg.test("T2-F16-5", "F16", "Strict CSP check on both index.html and monetization.html (connect-src, object-src, form-action)")
def t2_f16_5(ctx: TestContext) -> None:
    for path in ("/index.html", "/monetization.html"):
        with open_guarded_page(ctx.browser, f"{ctx.base_url}{path}") as (page, guard):
            assert_strict_csp(page, path)
            guard.assert_clean(f"T2-F16-5:{path}")


def get_tests() -> List[TestCase]:
    return list(reg.cases)
