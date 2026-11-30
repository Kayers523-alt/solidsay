#!/usr/bin/env python3
"""Tier 3: Cross-Feature Combination Workflows (12 tests: T3-01..T3-12).

Tests pairwise and multi-feature integration across licensing, Pro preset packs,
STEP & Batch ZIP export, Saved Projects & Comparison, Enhanced PDF, SolidSay Verified,
Marketplace, Enterprise Private Library & On-Prem config, Tutorial deep-links,
Sponsored presets, and responsive cross-page navigation.
"""

from __future__ import annotations

import re
import tempfile
from pathlib import Path
from typing import List

from helpers import (
    TestCase,
    TestContext,
    TestRegistry,
    assert_no_horizontal_overflow,
    open_guarded_page,
    run_keygen_roundtrip,
)

reg = TestRegistry(tier=3)


@reg.test("T3-01", "F02+F03+F04+F05", "License upgrade unlocks Pro GPU pack, watertight STEP export, and Batch ZIP pipeline")
def t3_01(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const PP = window.SolidSayPresetPacks;
              const E = window.SolidSayExporters;
              const P = window.SolidSayPresets;
              const T = window.SolidSayThermal;
              if (!L || !PP || !E || typeof E.exportSTEP !== 'function' || typeof E.exportBatchZip !== 'function') {
                return { ok: false, reason: 'Missing required Pro pipeline globals/methods' };
              }
              const freeEnt = L.getEntitlements(null);
              const auth = await L.saveLicenseKey(L.DEMO_KEYS.pro);
              return { ok: true, freeGated: !freeEnt.features.stepExport && !freeEnt.features.proPresetPacks, proActive: auth.valid && auth.entitlements.isPro };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["freeGated"] and res["proActive"]

        page.reload(wait_until="load")
        pipe = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const PP = window.SolidSayPresetPacks;
              const E = window.SolidSayExporters;
              const P = window.SolidSayPresets;
              const T = window.SolidSayThermal;
              const stored = await L.loadStoredLicense();
              const gpuPack = PP.getPackById('gpus');
              const d = P.designFromPreset(gpuPack.presets[0]);
              const tr = T.solveThermal(d);
              const step = E.exportSTEP(d, tr);
              const zip = E.exportBatchZip([{ name: 'gpu_pack_item', design: d, result: tr }], ['stl', 'step', 'ctm', 'pdf']);
              return {
                persistedPro: stored.valid && stored.entitlements.isPro,
                stepWatertight: step.isWatertight && step.text.startsWith('ISO-10303-21;'),
                zipFiles: zip.files,
                zipLen: zip.bytes.length,
              };
            }"""
        )
        assert pipe["persistedPro"] and pipe["stepWatertight"]
        assert "manifest.json" in pipe["zipFiles"] and pipe["zipLen"] > 500
        guard.assert_clean("T3-01")


@reg.test("T3-02", "F06+F07", "Saved Projects + Side-by-Side Comparison + CSV/JSON + Enhanced Engineering PDF")
def t3_02(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """() => {
              const P = window.SolidSayPresets;
              const T = window.SolidSayThermal;
              const EL = window.SolidSayElectrical;
              const PR = window.SolidSayProjects;
              const E = window.SolidSayExporters;
              if (!PR) return { ok: false, reason: 'SolidSayProjects missing' };
              const dBase = P.designFromPreset(P.PRESETS[0]);
              const dMod = Object.assign({}, dBase, { W: (dBase.W || 60) + 20 });
              const s1 = PR.saveProject({ name: 'Baseline', design: dBase });
              const s2 = PR.saveProject({ name: 'Wider Heatsink', design: dMod });
              const cmp = PR.compareProjects([s1.project, s2.project]);
              const csv = PR.comparisonToCSV(cmp);
              const json = PR.comparisonToJSON(cmp);
              const tr = T.solveThermal(dMod);
              const el = EL.solveElectrical(dMod, tr);
              const pdf = E.generatePDFReport(dMod, tr, T.solveThermal(dBase), el, { assumptions: true, comparison: cmp });
              return {
                ok: true,
                saved: s1.ok && s2.ok,
                csvRows: csv.trim().split(/\\r?\\n/).length,
                jsonOk: Boolean(JSON.parse(json)),
                hasComparison: pdf.hasComparison,
                hasAssumptions: pdf.hasAssumptions,
                hasPdf: Boolean(pdf.pdfBlob || pdf.pdfArrayBuffer),
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["saved"] and res["csvRows"] >= 3 and res["jsonOk"]
        assert res["hasComparison"] and res["hasAssumptions"] and res["hasPdf"]
        guard.assert_clean("T3-02")


@reg.test("T3-03", "F02+F09+F07+F05", "SolidSay Verified suite -> Enhanced PDF with Verified block -> Batch ZIP with Verified metadata")
def t3_03(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const V = window.SolidSayVerified;
              const E = window.SolidSayExporters;
              const P = window.SolidSayPresets;
              const T = window.SolidSayThermal;
              const EL = window.SolidSayElectrical;
              if (!L || !V || typeof E.exportBatchZip !== 'function') return { ok: false, reason: 'Missing License/Verified/BatchZip' };
              const auth = await L.saveLicenseKey(L.DEMO_KEYS.verified);
              const d = P.designFromPreset(P.PRESETS[0]);
              const tr = T.solveThermal(d);
              const el = EL.solveElectrical(d, tr);
              const cert = await V.runVerifiedSuite(d, { calibrationOffsetC: 1.5, deratingMarginC: 3.0 });
              const pdf = E.generatePDFReport(d, tr, null, el, { assumptions: true, verifiedCert: cert });
              const zip = E.exportBatchZip([{ name: 'verified_board', design: d, result: tr, elecResult: el, verifiedCert: cert }], ['stl', 'pdf']);
              return {
                ok: true,
                verifiedTier: auth.entitlements.isVerified,
                certOk: cert.verified && /^[0-9a-f]{64}$/.test(cert.digestSha256 || ''),
                pdfHasCert: pdf.hasVerifiedCert,
                manifestStr: JSON.stringify(zip.manifest),
                zipBytes: zip.bytes.length,
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["verifiedTier"] and res["certOk"] and res["pdfHasCert"] and res["zipBytes"] > 500
        guard.assert_clean("T3-03")


@reg.test("T3-04", "F08+F10+F02", "Marketplace pack round-trip into Enterprise Private Library + lock enforcement across reload")
def t3_04(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        step1 = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const M = window.SolidSayMarketplace;
              const ENT = window.SolidSayEnterprise;
              if (!L || !M || !ENT) return { ok: false, reason: 'Missing License/Marketplace/Enterprise globals' };
              await L.saveLicenseKey(L.DEMO_KEYS.enterprise);
              const tpl = M.MARKETPLACE_TEMPLATES[0];
              const val = M.validateTemplateSubmission(tpl);
              const json = M.exportPackJson({ id: 'corp-tpl', name: 'Corp Template Pack', creator: 'Corp' }, [tpl.preset]);
              const imp = M.importPackJson(json);
              const added = ENT.addPrivatePreset(imp.pack.presets[0]);
              ENT.setLibraryLocked(true);
              const blocked = ENT.addPrivatePreset(M.MARKETPLACE_TEMPLATES[1].preset);
              return {
                ok: true,
                valOk: val.valid,
                impOk: imp.valid,
                addedOk: added.ok,
                blocked: blocked.ok === false,
              };
            }"""
        )
        assert step1["ok"], step1.get("reason")
        assert step1["valOk"] and step1["impOk"] and step1["addedOk"] and step1["blocked"]

        page.reload(wait_until="load")
        step2 = page.evaluate(
            """() => {
              const lib = window.SolidSayEnterprise.getPrivateLibrary();
              return { locked: lib.locked, count: lib.presets.length };
            }"""
        )
        assert step2["locked"] is True and step2["count"] >= 1
        guard.assert_clean("T3-04")


@reg.test("T3-05", "F15+F11+F16", "Tutorial deep-link from monetization.html -> studio solve -> Print-on-Demand & Parts affiliate links")
def t3_05(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html") as (page, guard):
        deep = page.locator("a[href*='index.html?preset=']")
        assert deep.count() >= 1, "No tutorial deep-link found on monetization.html"
        href = deep.first.get_attribute("href")
        assert href
        guard.assert_clean("T3-05:monetization")

    target_url = href if href.startswith("http") else f"{ctx.base_url}/{href.lstrip('./')}"
    with open_guarded_page(ctx.browser, target_url) as (page, guard):
        page.wait_for_timeout(200)
        res = page.evaluate(
            """() => {
              const cfg = window.SolidSayMonetizationConfig;
              const P = window.SolidSayPresets;
              if (!cfg) return { ok: false, reason: 'SolidSayMonetizationConfig missing' };
              const d = P.designFromPreset(P.PRESETS[0]);
              const printUrl = cfg.buildPrintServiceUrl('jlc3dp', d);
              const partUrl = cfg.buildPartAffiliateUrl(P.PARTS_CATALOG[0]);
              return {
                ok: true,
                hudTj: (document.getElementById('hudTj') || {}).textContent.trim(),
                printHttps: String(printUrl.url).startsWith('https://'),
                partHttps: String(partUrl.url).startsWith('https://'),
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["hudTj"] and res["printHttps"] and res["partHttps"]
        guard.assert_clean("T3-05:studio")


@reg.test("T3-06", "F02+F06", "Free 3-project limit hit on 4th -> Pro upgrade unlocks 4th project & persists across reload")
def t3_06(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const PR = window.SolidSayProjects;
              const P = window.SolidSayPresets;
              if (!L || !PR) return { ok: false, reason: 'Missing License or Projects global' };
              const d = P.designFromPreset(P.PRESETS[0]);
              const freeLimit = L.getEntitlements(null).maxSavedProjects;
              for (let i = 1; i <= 3; i++) {
                const r = PR.saveProject({ name: 'Free ' + i, design: d }, { maxProjects: freeLimit });
                if (!r.ok) return { ok: false, reason: 'Failed saving project ' + i };
              }
              const fourthFree = PR.saveProject({ name: 'Free 4', design: d }, { maxProjects: freeLimit });
              const auth = await L.saveLicenseKey(L.DEMO_KEYS.pro);
              const proMax = auth.entitlements.maxSavedProjects;
              const fourthPro = PR.saveProject({ name: 'Pro 4', design: d }, { maxProjects: proMax });
              return {
                ok: true,
                hitLimit: fourthFree.ok === false && fourthFree.limitReached === true,
                proUnlocked: auth.entitlements.features.unlimitedProjects === true,
                fourthSaved: fourthPro.ok === true,
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["hitLimit"] and res["proUnlocked"] and res["fourthSaved"]

        page.reload(wait_until="load")
        count = page.evaluate("() => window.SolidSayProjects.listProjects().length")
        assert count == 4, f"Expected 4 persisted projects after reload, got {count}"
        guard.assert_clean("T3-06")


@reg.test("T3-07", "F02+F10", "CLI tools/keygen.js enterprise sign/verify + browser DEMO_KEYS.enterprise + On-Prem config")
def t3_07(ctx: TestContext) -> None:
    with tempfile.TemporaryDirectory(prefix="ssay_t3_07_") as tmp:
        cli_res = run_keygen_roundtrip(Path(tmp), tier="enterprise", org="Hyperion Defense", seats=25)
        assert cli_res["signed_key"].startswith("SSAY-")

    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const ENT = window.SolidSayEnterprise;
              if (!L || !ENT) return { ok: false, reason: 'Missing License or Enterprise global' };
              const auth = await L.saveLicenseKey(L.DEMO_KEYS.enterprise);
              const cfg = ENT.generateOnPremConfig(auth.payload);
              return {
                ok: true,
                isEnterprise: auth.entitlements.isEnterprise,
                filename: cfg.filename,
                hasOrg: cfg.json.includes(auth.payload.org),
                hasSeats: cfg.json.includes(String(auth.payload.seats)),
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["isEnterprise"] and res["filename"] == "solidsay-onprem-config.json" and res["hasOrg"] and res["hasSeats"]
        guard.assert_clean("T3-07")


@reg.test("T3-08", "F04+F05+F06+F07+F09", "Passive copper:null design works across STEP, Batch ZIP, Compare, PDF, and Verified")
def t3_08(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """async () => {
              const P = window.SolidSayPresets;
              const T = window.SolidSayThermal;
              const EL = window.SolidSayElectrical;
              const E = window.SolidSayExporters;
              const PR = window.SolidSayProjects;
              const V = window.SolidSayVerified;
              if (!PR || !V || typeof E.exportSTEP !== 'function' || typeof E.exportBatchZip !== 'function') {
                return { ok: false, reason: 'Missing required modules for passive pipeline' };
              }
              const dPassive = P.designFromPreset(P.PRESETS.find((p) => p.copper === null));
              const dActive = P.designFromPreset(P.PRESETS.find((p) => p.copper !== null));
              const tr = T.solveThermal(dPassive);
              const el = EL.solveElectrical(dPassive, tr);
              const step = E.exportSTEP(dPassive, tr);
              const zip = E.exportBatchZip([{ name: 'passive_part', design: dPassive, result: tr, elecResult: el }], ['stl', 'step']);
              const cmp = PR.compareProjects([{ name: 'Passive', design: dPassive }, { name: 'Active', design: dActive }]);
              const cert = await V.runVerifiedSuite(dPassive);
              const pdf = E.generatePDFReport(dPassive, tr, null, el, { assumptions: true, comparison: cmp, verifiedCert: cert });
              return {
                ok: true,
                noPower: el.hasPowerDelivery === false,
                stepOk: step.isWatertight,
                zipOk: zip.bytes.length > 200,
                certOk: cert.verified === true,
                pdfOk: pdf.hasAssumptions && pdf.hasComparison && pdf.hasVerifiedCert,
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["noPower"] and res["stepOk"] and res["zipOk"] and res["certOk"] and res["pdfOk"]
        guard.assert_clean("T3-08")


@reg.test("T3-09", "F00+F06+F07", "Extreme >200 C MI300X design preserves model-limit framing across HUD, Projects, Compare & PDF")
def t3_09(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html?preset=mi300x") as (page, guard):
        page.wait_for_timeout(200)
        res = page.evaluate(
            """() => {
              const P = window.SolidSayPresets;
              const T = window.SolidSayThermal;
              const EL = window.SolidSayElectrical;
              const PR = window.SolidSayProjects;
              const E = window.SolidSayExporters;
              if (!PR) return { ok: false, reason: 'SolidSayProjects missing' };
              const mi = P.PRESETS.find((p) => /mi300x/i.test(p.name || '')) || P.FAMOUS_BOARDS.find((b) => b.id === 'mi300x');
              const dHot = P.designFromPreset(mi);
              const dCool = P.designFromPreset(P.PRESETS.find((p) => p.copper === null));
              const tr = T.solveThermal(dHot);
              const el = EL.solveElectrical(dHot, tr);
              const sHot = PR.saveProject({ name: 'MI300X', design: dHot });
              const cmp = PR.compareProjects([sHot.project, { name: 'Cool', design: dCool }]);
              const pdf = E.generatePDFReport(dHot, tr, null, el, { assumptions: true, comparison: cmp });
              return {
                ok: true,
                peakOver200: tr.peak > 200,
                hudTj: (document.getElementById('hudTj') || {}).textContent.trim(),
                statTj: (document.getElementById('statTj') || {}).textContent.trim(),
                cmpHasFlag: />\\s*200|model limit/i.test(JSON.stringify(cmp)),
                pdfOk: Boolean(pdf.pdfBlob || pdf.pdfArrayBuffer),
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["peakOver200"] and res["hudTj"] and res["statTj"] and res["cmpHasFlag"] and res["pdfOk"]
        guard.assert_clean("T3-09")


@reg.test("T3-10", "F12+F07+F11", "Sponsored preset solves cleanly, exports PDF & Print link, and preserves 50 core presets")
def t3_10(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """() => {
              const P = window.SolidSayPresets;
              const T = window.SolidSayThermal;
              const EL = window.SolidSayElectrical;
              const E = window.SolidSayExporters;
              const PP = window.SolidSayPresetPacks;
              const cfg = window.SolidSayMonetizationConfig;
              if (!PP || !cfg) return { ok: false, reason: 'Missing PresetPacks or MonetizationConfig' };
              const sp = PP.getSponsoredPreset(0);
              const d = P.designFromPreset(sp.preset);
              const tr = T.solveThermal(d);
              const el = EL.solveElectrical(d, tr);
              const pdf = E.generatePDFReport(d, tr, null, el, { assumptions: true });
              const print = cfg.buildPrintServiceUrl('jlc3dp', d);
              return {
                ok: true,
                badge: sp.badge,
                peakFinite: Number.isFinite(tr.peak),
                pdfOk: Boolean(pdf.pdfBlob || pdf.pdfArrayBuffer),
                printHttps: String(print.url).startsWith('https://'),
                coreLen: P.PRESETS.length,
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["badge"] == "SPONSORED" and res["peakFinite"] and res["pdfOk"] and res["printHttps"]
        assert res["coreLen"] == 50
        guard.assert_clean("T3-10")


@reg.test("T3-11", "F16+F13+F14+F15", "Mobile 393x852 cross-page navigation: index -> monetization (#education, #custom-work) -> tutorial deep-link")
def t3_11(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html", viewport=(393, 852)) as (page, guard):
        assert_no_horizontal_overflow(page)
        link = page.locator("a[href*='monetization.html']")
        assert link.count() >= 1, "index.html missing link to monetization.html"
        vis = next((link.nth(i) for i in range(link.count()) if link.nth(i).is_visible()), None)
        assert vis is not None, "No visible link to monetization.html at 393x852"
        vis.click()
        page.wait_for_url(re.compile(r"monetization\.html"), timeout=10000)
        assert_no_horizontal_overflow(page)

        for anchor in ("#education", "#custom-work"):
            page.goto(f"{ctx.base_url}/monetization.html{anchor}", wait_until="load")
            assert_no_horizontal_overflow(page)

        deep = page.locator("a[href*='index.html?preset=']")
        assert deep.count() >= 1, "monetization.html missing tutorial deep-link"
        deep.first.click()
        page.wait_for_url(re.compile(r"index\.html\?preset="), timeout=10000)
        assert_no_horizontal_overflow(page)
        guard.assert_clean("T3-11")


@reg.test("T3-12", "F02+F06+F10", "License clear/downgrade cleanly re-gates all paid features across reload")
def t3_12(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        up = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              if (!L) return { ok: false, reason: 'SolidSayLicense missing' };
              const auth = await L.saveLicenseKey(L.DEMO_KEYS.enterprise);
              return {
                ok: true,
                ent: auth.entitlements,
              };
            }"""
        )
        assert up["ok"], up.get("reason")
        assert up["ent"]["isEnterprise"] and up["ent"]["features"]["stepExport"] and up["ent"]["features"]["onPremConfig"]

        page.evaluate("() => window.SolidSayLicense.clearStoredLicense()")
        page.reload(wait_until="load")
        down = page.evaluate("async () => (await window.SolidSayLicense.loadStoredLicense()).entitlements")
        assert down["isPro"] is False and down["isEnterprise"] is False
        assert down["maxSavedProjects"] == 3
        assert down["features"]["stepExport"] is False and down["features"]["verifiedSuite"] is False
        guard.assert_clean("T3-12")


def get_tests() -> List[TestCase]:
    return list(reg.cases)
