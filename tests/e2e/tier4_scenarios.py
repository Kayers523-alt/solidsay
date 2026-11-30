#!/usr/bin/env python3
"""Tier 4: Real-World Persona Application Scenarios (8 complete journeys: T4-01..T4-08).

Each test simulates a realistic end-to-end user persona session with full
zero-pageerror, zero-console-error, zero-CSP-violation, and zero-external-network
enforcement.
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
    assert_strict_csp,
    open_guarded_page,
    run_keygen_roundtrip,
)

reg = TestRegistry(tier=4)


@reg.test("T4-01", "Persona:FreeMaker", "Free Maker browses 50 presets, hits 3-project limit, checks Print/Parts links, exports PDF, visits monetization.html")
def t4_01(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        assert_strict_csp(page, "T4-01:index")
        res = page.evaluate(
            """() => {
              const P = window.SolidSayPresets;
              const T = window.SolidSayThermal;
              const EL = window.SolidSayElectrical;
              const E = window.SolidSayExporters;
              const PR = window.SolidSayProjects;
              const cfg = window.SolidSayMonetizationConfig;
              if (!PR || !cfg) return { ok: false, reason: 'Missing SolidSayProjects or SolidSayMonetizationConfig' };

              const presetCount = P.PRESETS.length;
              const printable = P.PRESETS.find((p) => P.designFromPreset(p).gen === 'enclosure') || P.PRESETS[0];
              const d = P.designFromPreset(printable);
              const tr = T.solveThermal(d);
              const el = EL.solveElectrical(d, tr);

              const s1 = PR.saveProject({ name: 'Maker v1', design: d }, { maxProjects: PR.FREE_LIMIT });
              const s2 = PR.saveProject({ name: 'Maker v2', design: d }, { maxProjects: PR.FREE_LIMIT });
              const s3 = PR.saveProject({ name: 'Maker v3', design: d }, { maxProjects: PR.FREE_LIMIT });
              const s4 = PR.saveProject({ name: 'Maker v4', design: d }, { maxProjects: PR.FREE_LIMIT });

              const jlc = cfg.buildPrintServiceUrl('jlc3dp', d);
              const cc = cfg.buildPrintServiceUrl('craftcloud', d);
              const part = cfg.buildPartAffiliateUrl(P.PARTS_CATALOG[0]);
              const pdf = E.generatePDFReport(d, tr, null, el);

              return {
                ok: true,
                presetCount,
                hudTj: (document.getElementById('hudTj') || {}).textContent.trim(),
                statTj: (document.getElementById('statTj') || {}).textContent.trim(),
                savedThree: s1.ok && s2.ok && s3.ok,
                fourthBlocked: s4.ok === false && s4.limitReached === true,
                printOk: jlc.url.startsWith('https://') && cc.url.startsWith('https://'),
                partOk: part.url.startsWith('https://'),
                pdfOk: Boolean(pdf.pdfBlob || pdf.pdfArrayBuffer),
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["presetCount"] == 50 and res["hudTj"] and res["statTj"]
        assert res["savedThree"] and res["fourthBlocked"]
        assert res["printOk"] and res["partOk"] and res["pdfOk"]

        link = page.locator("a[href*='monetization.html']")
        assert link.count() >= 1, "index.html missing link to monetization.html"
        vis = next((link.nth(i) for i in range(link.count()) if link.nth(i).is_visible()), None)
        assert vis is not None, "No visible monetization.html link"
        vis.click()
        page.wait_for_url(re.compile(r"monetization\.html"), timeout=10000)
        assert page.locator("a[href*='buy.stripe.com']").count() >= 1
        guard.assert_clean("T4-01")


@reg.test("T4-02", "Persona:HardwareEngineer", "Hardware Engineer activates Pro offline, loads GPU pack, compares variants, exports STEP + Batch ZIP + Engineering PDF")
def t4_02(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        auth = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              if (!L) return { ok: false, reason: 'SolidSayLicense missing' };
              const r = await L.saveLicenseKey(L.DEMO_KEYS.pro);
              return { ok: true, valid: r.valid, isPro: r.entitlements.isPro };
            }"""
        )
        assert auth["ok"], auth.get("reason")
        assert auth["valid"] and auth["isPro"]

        page.reload(wait_until="load")
        journey = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const PP = window.SolidSayPresetPacks;
              const P = window.SolidSayPresets;
              const T = window.SolidSayThermal;
              const EL = window.SolidSayElectrical;
              const PR = window.SolidSayProjects;
              const E = window.SolidSayExporters;
              if (!PP || !PR || typeof E.exportSTEP !== 'function' || typeof E.exportBatchZip !== 'function') {
                return { ok: false, reason: 'Missing Pro engineer modules' };
              }
              const stored = await L.loadStoredLicense();
              const gpuPack = PP.getPackById('gpus');
              const dBase = P.designFromPreset(gpuPack.presets[0]);
              const dVar = Object.assign({}, dBase, { W: (dBase.W || 80) + 15 });

              const s1 = PR.saveProject({ name: 'GPU Baseline', design: dBase }, { maxProjects: stored.entitlements.maxSavedProjects });
              const s2 = PR.saveProject({ name: 'GPU Wider', design: dVar }, { maxProjects: stored.entitlements.maxSavedProjects });
              const cmp = PR.compareProjects([s1.project, s2.project]);
              const csv = PR.comparisonToCSV(cmp);
              const json = PR.comparisonToJSON(cmp);

              const tr = T.solveThermal(dVar);
              const el = EL.solveElectrical(dVar, tr);
              const step = E.exportSTEP(dVar, tr);
              const zip = E.exportBatchZip([{ name: 'gpu_variant', design: dVar, result: tr, elecResult: el }], ['stl', 'step', 'ctm', 'pdf']);
              const pdf = E.generatePDFReport(dVar, tr, T.solveThermal(dBase), el, { assumptions: true, includeHeatmap: true, comparison: cmp });

              return {
                ok: true,
                persisted: stored.valid && stored.entitlements.isPro,
                saved: s1.ok && s2.ok,
                cmpOk: csv.trim().split(/\\r?\\n/).length >= 3 && Boolean(JSON.parse(json)),
                stepOk: step.isWatertight && step.text.startsWith('ISO-10303-21;'),
                zipOk: zip.bytes.length > 500 && zip.files.includes('manifest.json'),
                pdfOk: pdf.hasAssumptions && pdf.hasComparison && Boolean(pdf.pdfBlob || pdf.pdfArrayBuffer),
              };
            }"""
        )
        assert journey["ok"], journey.get("reason")
        assert all(journey[k] for k in ("persisted", "saved", "cmpOk", "stepOk", "zipOk", "pdfOk")), f"Journey failed: {journey}"
        guard.assert_clean("T4-02")


@reg.test("T4-03", "Persona:ThermalLead", "Thermal Lead activates Verified, runs ThermoBench/ElectroBench/32v64/calibration, embeds SHA-256 cert in PDF")
def t4_03(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const V = window.SolidSayVerified;
              const P = window.SolidSayPresets;
              const T = window.SolidSayThermal;
              const EL = window.SolidSayElectrical;
              const E = window.SolidSayExporters;
              if (!L || !V) return { ok: false, reason: 'Missing SolidSayLicense or SolidSayVerified' };
              const auth = await L.saveLicenseKey(L.DEMO_KEYS.verified);
              const highPower = P.PRESETS.find((p) => p.copper !== null) || P.PRESETS[0];
              const d = P.designFromPreset(highPower);
              const tr = T.solveThermal(d);
              const el = EL.solveElectrical(d, tr);
              const cert = await V.runVerifiedSuite(d, { calibrationOffsetC: 2.0, deratingMarginC: 5.0 });
              const pdf = E.generatePDFReport(d, tr, null, el, { assumptions: true, includeHeatmap: true, verifiedCert: cert });
              return {
                ok: true,
                entitled: auth.valid && auth.entitlements.isVerified && auth.entitlements.features.verifiedSuite,
                certVerified: cert.verified,
                digestValid: /^[0-9a-f]{64}$/.test(cert.digestSha256 || ''),
                gridOk: typeof cert.gridRefinement.tj32 === 'number' && typeof cert.gridRefinement.tj64 === 'number',
                calOk: cert.calibration.offsetC === 2.0 && cert.calibration.deratingMarginC === 5.0,
                pdfOk: pdf.hasVerifiedCert && pdf.hasAssumptions && Boolean(pdf.pdfBlob || pdf.pdfArrayBuffer),
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert all(res[k] for k in ("entitled", "certVerified", "digestValid", "gridOk", "calOk", "pdfOk")), f"Thermal Lead failed: {res}"
        guard.assert_clean("T4-03")


@reg.test("T4-04", "Persona:EnterpriseArchitect", "Enterprise Architect runs CLI keygen, activates Enterprise, imports & locks Private Library, exports On-Prem config & checks MCP")
def t4_04(ctx: TestContext) -> None:
    with tempfile.TemporaryDirectory(prefix="ssay_t4_04_") as tmp:
        cli_res = run_keygen_roundtrip(Path(tmp), tier="enterprise", org="Aerospace Thermal Systems", seats=50)
        assert cli_res["signed_key"].startswith("SSAY-")

    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const ENT = window.SolidSayEnterprise;
              const P = window.SolidSayPresets;
              if (!L || !ENT) return { ok: false, reason: 'Missing SolidSayLicense or SolidSayEnterprise' };
              const auth = await L.saveLicenseKey(L.DEMO_KEYS.enterprise);
              const payloadJson = JSON.stringify({
                org: auth.payload.org,
                presets: [Object.assign({ id: 'ent_mod_1', name: 'Proprietary Avionics Module' }, P.PRESETS[0])],
              });
              const imp = ENT.importPrivateLibraryJson(payloadJson);
              ENT.setLibraryLocked(true);
              const blockedEdit = ENT.addPrivatePreset(Object.assign({ id: 'ent_mod_2', name: 'Unauthorized' }, P.PRESETS[1]));
              const onPrem = ENT.generateOnPremConfig(auth.payload);
              const mcp = window.SolidSayMCP ? window.SolidSayMCP.run_thermal_gate() : null;
              return {
                ok: true,
                entitled: auth.entitlements.isEnterprise && auth.entitlements.features.onPremConfig,
                impOk: imp.ok && imp.count >= 1,
                lockBlocked: blockedEdit.ok === false,
                onPremOk: onPrem.filename === 'solidsay-onprem-config.json' && onPrem.json.includes(auth.payload.org),
                mcpOk: Boolean(mcp && ((mcp.result && mcp.result.peakTjDisplay) || mcp.peakTjDisplay)),
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert all(res[k] for k in ("entitled", "impOk", "lockBlocked", "onPremOk", "mcpOk")), f"Enterprise Architect failed: {res}"

        badge = page.locator("#localBadge")
        if badge.count() > 0 and badge.first.is_visible():
            badge.first.click()
            page.wait_for_timeout(120)
        page.locator("#airgapSdkBtn").first.click()
        page.wait_for_timeout(120)
        guard.assert_clean("T4-04")


@reg.test("T4-05", "Persona:MarketplaceCreator", "Marketplace Creator validates template, verifies 75/25 payout, round-trips pack JSON, checks creator contact on monetization.html")
def t4_05(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """() => {
              const M = window.SolidSayMarketplace;
              const P = window.SolidSayPresets;
              if (!M) return { ok: false, reason: 'SolidSayMarketplace missing' };
              const customTpl = {
                id: 'creator-fin-sink-1',
                name: 'Creator Skived Heatsink',
                category: 'heatsink',
                creator: 'Alex Thermal',
                priceUSD: 40,
                sku: 'marketplaceHeatsinks',
                description: 'High-density skived aluminum heatsink template',
                tags: ['heatsink', 'skived'],
                preset: P.PRESETS.find((p) => p.copper === null) || P.PRESETS[0],
              };
              const val = M.validateTemplateSubmission(customTpl);
              const payout = M.calculateCreatorPayout(40);
              const packJson = M.exportPackJson({ id: 'alex-pack', name: 'Alex Pack', creator: 'Alex Thermal' }, [customTpl.preset]);
              const reimp = M.importPackJson(packJson);
              return {
                ok: true,
                valid: val.valid,
                payoutOk: payout.creatorPayoutUSD === 30 && payout.platformFeeUSD === 10 && payout.creatorPct === 75 && payout.platformPct === 25,
                reimpOk: reimp.valid && reimp.pack.presets.length === 1,
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["valid"] and res["payoutOk"] and res["reimpOk"]
        guard.assert_clean("T4-05:index")

    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html") as (page, guard):
        info = page.evaluate(
            """() => {
              const cfg = window.SolidSayMonetizationConfig;
              const mailtos = Array.from(document.querySelectorAll("a[href^='mailto:']")).map((a) => a.getAttribute("href") || "");
              return { creatorEmail: cfg ? cfg.EXTERNAL_LINKS.creatorEmail : '', mailtos };
            }"""
        )
        assert info["creatorEmail"] and any(info["creatorEmail"] in m for m in info["mailtos"]), (
            f"Creator contact email {info['creatorEmail']!r} not linked on monetization.html"
        )
        guard.assert_clean("T4-05:monetization")


@reg.test("T4-06", "Persona:Educator", "Educator visits monetization.html#education, checks Stripe packs & syllabus & mailto, activates DEMO_KEYS.education in studio")
def t4_06(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html#education") as (page, guard):
        sec = page.locator("#education")
        assert sec.count() >= 1, "#education section missing"
        assert sec.first.locator("a[href*='buy.stripe.com']").count() >= 2, "Expected Classroom & Department Stripe links"
        assert sec.first.locator("a[href^='mailto:']").count() >= 1, "Expected instructor mailto link"
        assert re.search(r"syllabus|lesson|curriculum|lab", sec.first.inner_text(), re.I)
        guard.assert_clean("T4-06:monetization")

    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              if (!L) return { ok: false, reason: 'SolidSayLicense missing' };
              const r = await L.saveLicenseKey(L.DEMO_KEYS.education);
              return { ok: true, valid: r.valid, isEducation: r.entitlements.isEducation, tier: r.entitlements.tier };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["valid"] and res["isEducation"] and res["tier"] == "education"
        guard.assert_clean("T4-06:studio")


@reg.test("T4-07", "Persona:ConsultingClient", "Consulting Client opens #leadModal via #stepBtn, visits monetization.html#custom-work, generates offline .txt brief")
def t4_07(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        exp_tab = page.locator("#tabbtn-export")
        if exp_tab.count() > 0 and exp_tab.first.is_visible():
            exp_tab.first.click()
            page.wait_for_timeout(100)
        page.locator("#stepBtn").first.click()
        page.wait_for_timeout(150)
        assert page.locator("#leadModal").first.is_visible(), "#leadModal did not open on #stepBtn click"
        guard.assert_clean("T4-07:index")

    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html#custom-work") as (page, guard):
        sec = page.locator("#custom-work")
        assert sec.count() >= 1, "#custom-work section missing"
        assert sec.first.locator("a[href*='buy.stripe.com']").count() >= 1, "Missing Stripe custom work deposit link"
        assert sec.first.locator("a[href^='mailto:']").count() >= 1, "Missing consulting mailto link"

        inputs = sec.first.locator("input[type='text'], input[type='email'], input:not([type]), textarea")
        marker = "Custom GaN Inverter Thermal Solver 1"
        filled_count = 0
        for i in range(min(inputs.count(), 4)):
            el = inputs.nth(i)
            if el.is_visible() and el.is_editable():
                filled_count += 1
                el.fill(f"Custom GaN Inverter Thermal Solver {filled_count}")
        assert filled_count >= 1, "#custom-work has no visible editable brief inputs"

        before_text = sec.first.inner_text()
        before_ro_vals = sec.first.evaluate(
            """(root) => Array.from(root.querySelectorAll('pre, output, textarea[readonly], [data-brief-output]'))
              .map((el) => (el.value !== undefined ? el.value : el.textContent) || '').join('\\n')"""
        )
        downloads = []
        page.on("download", lambda d: downloads.append(d))

        btn = sec.first.get_by_role("button", name=re.compile(r"brief|generate|download|export", re.I))
        assert btn.count() >= 1, "Missing brief generator button"
        btn.first.click()
        page.wait_for_timeout(300)

        download_ok = False
        if downloads:
            dl = downloads[0]
            fname = dl.suggested_filename or ""
            dl_path = dl.path()
            dl_text = Path(dl_path).read_text(encoding="utf-8", errors="replace") if dl_path else ""
            download_ok = bool(fname) and (marker in dl_text or len(dl_text.strip()) > 20)

        after_text = sec.first.inner_text()
        after_ro_vals = sec.first.evaluate(
            """(root) => Array.from(root.querySelectorAll('pre, output, textarea[readonly], [data-brief-output]'))
              .map((el) => (el.value !== undefined ? el.value : el.textContent) || '').join('\\n')"""
        )
        dom_brief_ok = (
            (after_text != before_text and marker in after_text)
            or (after_ro_vals != before_ro_vals and marker in after_ro_vals)
        )
        assert download_ok or dom_brief_ok, (
            "Clicking brief generator button neither triggered a .txt download nor rendered generated brief containing submitted input"
        )
        guard.assert_clean("T4-07:custom-work")


@reg.test("T4-08", "Persona:TutorialLearner", "YouTube Learner visits monetization.html on mobile 393x852, follows tutorial deep-link to studio, checks SPONSORED slot")
def t4_08(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html", viewport=(393, 852)) as (page, guard):
        assert_no_horizontal_overflow(page)
        deep = page.locator("a[href*='index.html?preset=']")
        assert deep.count() >= 1, "No tutorial deep-link on monetization.html"
        deep.first.click()
        page.wait_for_url(re.compile(r"index\.html\?preset="), timeout=10000)
        page.wait_for_timeout(250)
        assert_no_horizontal_overflow(page)

        hud = page.locator("#hudTj").inner_text().strip()
        stat = page.locator("#statTj").inner_text().strip()
        assert hud and stat, "Tutorial preset did not solve at mobile viewport"
        assert page.get_by_text(re.compile(r"\bSPONSORED\b", re.I)).count() >= 1, "SPONSORED preset slot not present"
        guard.assert_clean("T4-08")


def get_tests() -> List[TestCase]:
    return list(reg.cases)
