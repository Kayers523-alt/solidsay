#!/usr/bin/env python3
"""Tier 1: Feature Coverage Matrix (Happy-Path).

Covers Regression Guard (F00) + all 16 Feature Areas (F01..F16) from PROJECT.md.
Strictly opaque-box: verifies public UMD globals, CommonJS contracts, CLI behavior,
and observable browser DOM/download/navigation invariants.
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
    make_mock_storage_js,
    open_guarded_page,
    require_file_exists,
    run_cli,
    run_keygen_roundtrip,
    run_node_json,
)

reg = TestRegistry(tier=1)

REQUIRED_STRIPE_SKUS: List[str] = [
    "proMonthly",
    "proLifetime",
    "verifiedReportPack",
    "verifiedAddon",
    "presetPackGpu",
    "presetPackPower",
    "presetPackLed",
    "marketplaceEnclosures",
    "marketplaceHeatsinks",
    "marketplaceBoards",
    "team5Seats",
    "enterpriseDeposit",
    "eduClassroomPack",
    "eduDepartmentPack",
    "customWorkDeposit",
    "sponsorSlot",
    "donationOneTime",
]


# =============================================================================
# F00 — Existing 51-Test Regression Guard & 50-Preset Invariant
# =============================================================================

@reg.test("T1-F00-1", "F00", "Existing unit test suite `node tests/run-tests.js` passes >= 51 tests with 0 failures")
def t1_f00_1(ctx: TestContext) -> None:
    rc, stdout, stderr = run_cli(["tests/run-tests.js"], timeout=60)
    assert rc == 0, f"node tests/run-tests.js exited {rc}: {stderr or stdout}"
    combined = stdout + "\n" + stderr
    m = re.search(r"(\d+)\s+passed,\s*(\d+)\s+failed", combined)
    assert m, f"Could not parse pass/fail summary from run-tests.js output: {combined[-300:]!r}"
    passed, failed = int(m.group(1)), int(m.group(2))
    assert failed == 0, f"Expected 0 failed unit tests, got {failed}"
    assert passed >= 51, f"Expected >= 51 passed unit tests, got {passed}"


@reg.test("T1-F00-2", "F00", "index.html preserves 50 presets (25 active / 25 passive), #hudTj/#statTj, SolidSayMCP v2.0.0, zero errors")
def t1_f00_2(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        info = page.evaluate(
            """() => {
              const P = window.SolidSayPresets;
              const presets = P && Array.isArray(P.PRESETS) ? P.PRESETS : [];
              const active = presets.filter((p) => p && p.copper !== null && p.copper !== undefined).length;
              const passive = presets.filter((p) => p && p.copper === null).length;
              const hudTj = (document.getElementById("hudTj") || {}).textContent || "";
              const statTj = (document.getElementById("statTj") || {}).textContent || "";
              const mcp = window.SolidSayMCP || null;
              return {
                presetCount: presets.length,
                active,
                passive,
                hudTj: hudTj.trim(),
                statTj: statTj.trim(),
                mcpVersion: (mcp && typeof mcp.get_enterprise_project === "function") ? mcp.get_enterprise_project().version : (mcp ? mcp.version : null),
                hasRunThermalGate: !!(mcp && typeof mcp.run_thermal_gate === "function"),
              };
            }"""
        )
        assert info["presetCount"] == 50, f"Expected 50 core presets, got {info['presetCount']}"
        assert info["active"] == 25 and info["passive"] == 25, f"Expected 25 active / 25 passive, got {info['active']}/{info['passive']}"
        assert len(info["hudTj"]) > 0, "#hudTj textContent is empty"
        assert len(info["statTj"]) > 0, "#statTj textContent is empty"
        assert info["mcpVersion"] == "2.0.0", f"Expected SolidSayMCP v2.0.0, got {info['mcpVersion']!r}"
        assert info["hasRunThermalGate"], "SolidSayMCP.run_thermal_gate missing"
        guard.assert_clean("T1-F00-2")


# =============================================================================
# F01 — Centralized Stripe Payment Links Config
# =============================================================================

@reg.test("T1-F01-1", "F01", "monetization-config.js exports all required config objects and 5 helper functions")
def t1_f01_1(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        return {
          hasStripe: !!(cfg.STRIPE_LINKS && typeof cfg.STRIPE_LINKS === 'object'),
          hasPartner: !!(cfg.PARTNER_LINKS && typeof cfg.PARTNER_LINKS === 'object'),
          hasExternal: !!(cfg.EXTERNAL_LINKS && typeof cfg.EXTERNAL_LINKS === 'object'),
          hasTutorials: Array.isArray(cfg.TUTORIALS),
          hasSplit: !!(cfg.CREATOR_REVENUE_SPLIT && typeof cfg.CREATOR_REVENUE_SPLIT === 'object'),
          airgapDefault: cfg.AIRGAP_DEFAULT,
          fns: {
            isPlaceholderUrl: typeof cfg.isPlaceholderUrl,
            getStripeLink: typeof cfg.getStripeLink,
            buildPrintServiceUrl: typeof cfg.buildPrintServiceUrl,
            buildPartAffiliateUrl: typeof cfg.buildPartAffiliateUrl,
            buildMailtoUrl: typeof cfg.buildMailtoUrl,
          },
        };
        """
    )
    assert res["hasStripe"], "STRIPE_LINKS missing"
    assert res["hasPartner"], "PARTNER_LINKS missing"
    assert res["hasExternal"], "EXTERNAL_LINKS missing"
    assert res["hasTutorials"], "TUTORIALS array missing"
    assert res["hasSplit"], "CREATOR_REVENUE_SPLIT missing"
    assert res["airgapDefault"] is False, f"Expected AIRGAP_DEFAULT === false, got {res['airgapDefault']!r}"
    for fn_name, fn_type in res["fns"].items():
        assert fn_type == "function", f"Expected {fn_name} to be a function, got {fn_type!r}"


@reg.test("T1-F01-2", "F01", "All 17 required SKUs exist in STRIPE_LINKS with valid https://buy.stripe.com URLs and metadata")
def t1_f01_2(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        return cfg.STRIPE_LINKS;
        """
    )
    for sku in REQUIRED_STRIPE_SKUS:
        assert sku in res, f"Missing SKU in STRIPE_LINKS: {sku}"
        entry = res[sku]
        for field in ("url", "label", "price", "cadence", "tier", "description"):
            assert field in entry and entry[field] not in (None, ""), f"SKU {sku} missing field {field!r}"
        assert str(entry["url"]).startswith("https://buy.stripe.com/"), (
            f"SKU {sku} url must start with https://buy.stripe.com/, got {entry['url']!r}"
        )


@reg.test("T1-F01-3", "F01", "getStripeLink('proMonthly') returns structured object with isPlaceholder matching isPlaceholderUrl")
def t1_f01_3(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        const link = cfg.getStripeLink('proMonthly');
        return {
          link,
          check: link ? cfg.isPlaceholderUrl(link.url) : null,
        };
        """
    )
    link = res["link"]
    assert isinstance(link, dict), f"Expected object from getStripeLink('proMonthly'), got {link!r}"
    for field in ("url", "label", "price", "cadence", "tier", "description", "isPlaceholder"):
        assert field in link, f"getStripeLink result missing field {field!r}"
    assert isinstance(link["isPlaceholder"], bool), "isPlaceholder must be boolean"
    assert link["isPlaceholder"] == res["check"], "isPlaceholder must match isPlaceholderUrl(link.url)"


@reg.test("T1-F01-4", "F01", "CREATOR_REVENUE_SPLIT is 75/25 and buildMailtoUrl returns properly encoded mailto URI")
def t1_f01_4(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        return {
          split: cfg.CREATOR_REVENUE_SPLIT,
          mailto: cfg.buildMailtoUrl('contactEmail', 'Hello SolidSay', 'Line 1\\nLine 2'),
          contactEmail: cfg.EXTERNAL_LINKS.contactEmail,
        };
        """
    )
    split = res["split"]
    assert split.get("creatorPct") == 75 and split.get("platformPct") == 25, f"Unexpected CREATOR_REVENUE_SPLIT: {split}"
    mailto = res["mailto"]
    assert isinstance(mailto, str) and mailto.startswith("mailto:"), f"Invalid mailto URI: {mailto!r}"
    assert res["contactEmail"] in mailto, "mailto URI should include EXTERNAL_LINKS.contactEmail"
    assert "subject=" in mailto and "body=" in mailto, f"mailto URI missing subject/body params: {mailto!r}"


@reg.test("T1-F01-5", "F01", "Browser exposes window.SolidSayMonetizationConfig and Stripe links have target=_blank & rel=noopener noreferrer")
def t1_f01_5(ctx: TestContext) -> None:
    for path in ("/index.html", "/monetization.html"):
        with open_guarded_page(ctx.browser, f"{ctx.base_url}{path}") as (page, guard):
            info = page.evaluate(
                """() => {
                  const cfg = window.SolidSayMonetizationConfig || null;
                  const stripeAnchors = Array.from(document.querySelectorAll("a[href*='buy.stripe.com']")).map((a) => ({
                    href: a.getAttribute("href") || "",
                    target: a.getAttribute("target") || "",
                    rel: a.getAttribute("rel") || "",
                  }));
                  return { hasGlobal: !!cfg, stripeAnchors };
                }"""
            )
            assert info["hasGlobal"], f"window.SolidSayMonetizationConfig not exposed on {path}"
            assert len(info["stripeAnchors"]) >= 1, f"Expected >= 1 Stripe <a> link on {path}"
            for a in info["stripeAnchors"]:
                assert a["target"] == "_blank", f"Stripe link {a['href']} on {path} missing target='_blank'"
                rel_tokens = set(a["rel"].lower().split())
                assert "noopener" in rel_tokens and "noreferrer" in rel_tokens, (
                    f"Stripe link {a['href']} on {path} missing noopener noreferrer (rel={a['rel']!r})"
                )
            guard.assert_clean(f"T1-F01-5:{path}")


# =============================================================================
# F02 — Offline License Key Verification & Pro Tier Entitlements
# =============================================================================

@reg.test("T1-F02-1", "F02", "license.js exports ECDSA P-256 PUBLIC_KEY_JWK, STORAGE_KEY, and all 5 DEMO_KEYS")
def t1_f02_1(ctx: TestContext) -> None:
    require_file_exists("license.js")
    res = run_node_json(
        """
        const L = require('./license.js');
        return {
          jwk: L.PUBLIC_KEY_JWK,
          storageKey: L.STORAGE_KEY,
          demoKeys: L.DEMO_KEYS ? Object.keys(L.DEMO_KEYS) : [],
        };
        """
    )
    assert res["storageKey"] == "solidsay_license_v1", f"Unexpected STORAGE_KEY: {res['storageKey']!r}"
    jwk = res["jwk"]
    assert isinstance(jwk, dict) and jwk.get("kty") == "EC" and jwk.get("crv") == "P-256", f"Invalid PUBLIC_KEY_JWK: {jwk}"
    assert jwk.get("x") and jwk.get("y"), "PUBLIC_KEY_JWK missing x/y coordinates"
    for tier in ("pro", "verified", "team", "enterprise", "education"):
        assert tier in res["demoKeys"], f"DEMO_KEYS missing {tier!r}"


@reg.test("T1-F02-2", "F02", "Every DEMO_KEYS entry parses (SSAY-<payload>.<sig>) and verifies cryptographically offline")
def t1_f02_2(ctx: TestContext) -> None:
    require_file_exists("license.js")
    res = run_node_json(
        """
        const L = require('./license.js');
        const out = {};
        for (const k of ['pro', 'verified', 'team', 'enterprise', 'education']) {
          const keyStr = L.DEMO_KEYS[k];
          const parsed = L.parseLicenseKey(keyStr);
          const verified = await L.verifyLicenseKey(keyStr);
          out[k] = {
            formatOk: /^SSAY-[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$/.test(keyStr || ''),
            parsedOk: !!(parsed && parsed.ok),
            valid: !!(verified && verified.valid),
            active: !!(verified && verified.entitlements && verified.entitlements.active),
            isDemo: !!(verified && verified.entitlements && verified.entitlements.isDemo),
            tier: verified && verified.entitlements ? verified.entitlements.tier : null,
          };
        }
        return out;
        """
    )
    for k, v in res.items():
        assert v["formatOk"], f"DEMO_KEYS.{k} does not match SSAY-<payload>.<sig>"
        assert v["parsedOk"], f"parseLicenseKey failed for DEMO_KEYS.{k}"
        assert v["valid"], f"verifyLicenseKey failed for DEMO_KEYS.{k}"
        assert v["active"], f"entitlements.active is false for DEMO_KEYS.{k}"
        assert v["isDemo"], f"entitlements.isDemo is false for DEMO_KEYS.{k}"


@reg.test("T1-F02-3", "F02", "Entitlement matrix accurately maps Free, Pro, Verified, Team, Enterprise, Education tiers")
def t1_f02_3(ctx: TestContext) -> None:
    require_file_exists("license.js")
    res = run_node_json(
        """
        const L = require('./license.js');
        const free = L.getEntitlements(null);
        const pro = (await L.verifyLicenseKey(L.DEMO_KEYS.pro)).entitlements;
        const verified = (await L.verifyLicenseKey(L.DEMO_KEYS.verified)).entitlements;
        const team = (await L.verifyLicenseKey(L.DEMO_KEYS.team)).entitlements;
        const ent = (await L.verifyLicenseKey(L.DEMO_KEYS.enterprise)).entitlements;
        const edu = (await L.verifyLicenseKey(L.DEMO_KEYS.education)).entitlements;
        return { free, pro, verified, team, ent, edu };
        """
    )
    free = res["free"]
    assert free["isPro"] is False and free["maxSavedProjects"] == 3
    for feat in ("stepExport", "batchExport", "proPresetPacks", "verifiedSuite", "privatePresetLibrary", "onPremConfig"):
        assert free["features"][feat] is False, f"Free tier should not grant {feat}"

    pro = res["pro"]
    assert pro["isPro"] is True
    for feat in ("stepExport", "batchExport", "proPresetPacks", "fullEngineeringPdf", "comparisonReports", "unlimitedProjects"):
        assert pro["features"][feat] is True, f"Pro tier must grant {feat}"

    ver = res["verified"]
    assert ver["isVerified"] is True and ver["features"]["verifiedSuite"] is True

    team = res["team"]
    assert team["isTeam"] is True and team["features"]["privatePresetLibrary"] is True

    ent = res["ent"]
    assert ent["isEnterprise"] is True
    assert ent["features"]["privatePresetLibrary"] is True and ent["features"]["onPremConfig"] is True

    edu = res["edu"]
    assert edu["isEducation"] is True


@reg.test("T1-F02-4", "F02", "saveLicenseKey -> loadStoredLicense -> clearStoredLicense persists across Playwright page reload")
def t1_f02_4(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        has_lic = page.evaluate("() => !!window.SolidSayLicense")
        assert has_lic, "window.SolidSayLicense not exposed on index.html"

        saved = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const r = await L.saveLicenseKey(L.DEMO_KEYS.pro);
              return { valid: r.valid, raw: localStorage.getItem(L.STORAGE_KEY) };
            }"""
        )
        assert saved["valid"] and saved["raw"], "saveLicenseKey failed to store key in localStorage"

        page.reload(wait_until="load")
        loaded = page.evaluate("async () => await window.SolidSayLicense.loadStoredLicense()")
        assert loaded["valid"] and loaded["entitlements"]["isPro"], "License did not persist across page reload"

        cleared = page.evaluate(
            """() => {
              const L = window.SolidSayLicense;
              const r = L.clearStoredLicense();
              return { isPro: r.entitlements.isPro, raw: localStorage.getItem(L.STORAGE_KEY) };
            }"""
        )
        assert cleared["isPro"] is False and cleared["raw"] is None, "clearStoredLicense did not reset license"
        guard.assert_clean("T1-F02-4")


@reg.test("T1-F02-5", "F02", "tools/keygen.js CLI initializes temp keypair, signs custom pro key, and verifies it offline")
def t1_f02_5(ctx: TestContext) -> None:
    with tempfile.TemporaryDirectory(prefix="ssay_keygen_") as tmp:
        result = run_keygen_roundtrip(Path(tmp), tier="pro", org="SolidSay Test Lab", seats=3)
        assert result["signed_key"].startswith("SSAY-"), "keygen.js sign did not return SSAY- key"


@reg.test("T1-F02-6", "F02", "Browser license UI on index.html reflects active Pro/Demo license status offline")
def t1_f02_6(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        has_lic = page.evaluate("() => !!window.SolidSayLicense")
        assert has_lic, "window.SolidSayLicense not exposed on index.html"

        before_lic = page.evaluate(
            """async () => {
              const r = await window.SolidSayLicense.loadStoredLicense();
              return { valid: Boolean(r && r.valid), isPro: Boolean(r && r.entitlements && r.entitlements.isPro) };
            }"""
        )
        assert not before_lic["isPro"], f"Expected Free state before activation, got {before_lic}"
        before_body = page.locator("body").inner_text()
        before_lines = {ln.strip() for ln in before_body.splitlines() if ln.strip()}

        # Activate demo Pro key and reload so UI reflects persisted license state
        page.evaluate("async () => await window.SolidSayLicense.saveLicenseKey(window.SolidSayLicense.DEMO_KEYS.pro)")
        page.reload(wait_until="load")
        page.wait_for_timeout(300)

        after_lic = page.evaluate(
            """async () => {
              const r = await window.SolidSayLicense.loadStoredLicense();
              return {
                valid: Boolean(r && r.valid),
                isPro: Boolean(r && r.entitlements && r.entitlements.isPro),
                org: (r && r.payload && r.payload.org) || "",
                tier: (r && r.payload && r.payload.tier) || "",
              };
            }"""
        )
        assert after_lic["valid"] and after_lic["isPro"], f"loadStoredLicense() did not activate Pro: {after_lic}"

        after_body = page.locator("body").inner_text()
        after_lines = {ln.strip() for ln in after_body.splitlines() if ln.strip()}
        added_text = "\n".join(sorted(after_lines - before_lines))
        org = after_lic["org"]
        org_appeared = bool(org and org in after_body and org not in before_body)
        status_appeared = bool(re.search(r"pro|demo|active|licensed|unlocked|valid|entitled", added_text, re.I))
        assert org_appeared or status_appeared, (
            "Activating DEMO_KEYS.pro did not update visible license status UI on index.html "
            f"(added visible text: {added_text[:200]!r})"
        )
        guard.assert_clean("T1-F02-6")


# =============================================================================
# F03 — Extra Preset Packs (Pro)
# =============================================================================

@reg.test("T1-F03-1", "F03", "preset-packs.js exports PACK_CATALOG with gpus, power-electronics, and led-drivers packs")
def t1_f03_1(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json(
        """
        const PP = require('./preset-packs.js');
        return (PP.PACK_CATALOG || []).map((p) => ({
          id: p.id, name: p.name, sku: p.sku, description: p.description, count: Array.isArray(p.presets) ? p.presets.length : 0,
        }));
        """
    )
    by_id = {p["id"]: p for p in res}
    for pack_id in ("gpus", "power-electronics", "led-drivers"):
        assert pack_id in by_id, f"PACK_CATALOG missing pack {pack_id!r}"
        p = by_id[pack_id]
        assert p["name"] and p["sku"] and p["description"], f"Pack {pack_id} missing metadata"
        assert p["count"] >= 1, f"Pack {pack_id} has no presets"


@reg.test("T1-F03-2", "F03", "getPackById('gpus') & getAllPackPresets() work while SolidSayPresets.PRESETS stays length 50")
def t1_f03_2(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const PP = require('./preset-packs.js');
        const gpus = PP.getPackById('gpus');
        const all = PP.getAllPackPresets();
        const sumCounts = PP.PACK_CATALOG.reduce((a, p) => a + p.presets.length, 0);
        return {
          gpuId: gpus ? gpus.id : null,
          allLen: all.length,
          sumCounts,
          coreLen: P.PRESETS.length,
        };
        """
    )
    assert res["gpuId"] == "gpus", f"getPackById('gpus') returned {res['gpuId']!r}"
    assert res["allLen"] == res["sumCounts"] and res["allLen"] >= 3, "getAllPackPresets() should return union of all pack presets"
    assert res["coreLen"] == 50, f"Core PRESETS mutated: {res['coreLen']}"


@reg.test("T1-F03-3", "F03", "Every Pro pack preset builds a watertight mesh and solves cleanly thermally & electrically")
def t1_f03_3(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const EL = require('./electrical-solver.js');
        const PP = require('./preset-packs.js');
        const results = [];
        for (const preset of PP.getAllPackPresets()) {
          const d = P.designFromPreset(preset);
          const mesh = P.buildDesignMesh(d);
          const check = P.checkMesh(mesh);
          const tr = T.solveThermal(d);
          const el = EL.solveElectrical(d, tr);
          results.push({
            name: preset.name || preset.id,
            watertight: !!(check && check.ok !== false && check.watertight !== false),
            shells: mesh.shells.length,
            peakFinite: Number.isFinite(tr.peak),
            thetaFinite: Number.isFinite(tr.thetaJA),
            elecOk: !!(el && typeof el === 'object'),
          });
        }
        return results;
        """
    )
    assert len(res) >= 3, "Expected >= 3 Pro pack presets"
    for r in res:
        assert r["shells"] >= 1, f"Preset {r['name']} produced 0 shells"
        assert r["watertight"], f"Preset {r['name']} mesh is not watertight"
        assert r["peakFinite"] and r["thetaFinite"], f"Preset {r['name']} thermal solve non-finite"
        assert r["elecOk"], f"Preset {r['name']} electrical solve failed"


@reg.test("T1-F03-4", "F03", "validatePackJson returns valid=true for a valid SolidSay-Pack-v1 object")
def t1_f03_4(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json(
        """
        const PP = require('./preset-packs.js');
        const samplePreset = PP.getAllPackPresets()[0];
        const packObj = {
          schema: 'SolidSay-Pack-v1',
          id: 'test-pack',
          name: 'Test Pack',
          version: '1.0.0',
          presets: [samplePreset],
        };
        return PP.validatePackJson(packObj);
        """
    )
    assert res["valid"] is True, f"Expected valid=true, got errors={res.get('errors')}"
    assert res.get("errors") == [], f"Expected empty errors, got {res.get('errors')}"
    assert res.get("normalized") is not None, "Expected normalized pack object"


@reg.test("T1-F03-5", "F03", "Activating Pro license in browser exposes SolidSayPresetPacks and allows loading a Pro pack preset")
def t1_f03_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const PP = window.SolidSayPresetPacks;
              if (!L || !PP) return { ok: false, reason: 'Missing SolidSayLicense or SolidSayPresetPacks global' };
              const auth = await L.saveLicenseKey(L.DEMO_KEYS.pro);
              const gpuPack = PP.getPackById('gpus');
              const first = gpuPack && gpuPack.presets[0];
              const d = first ? window.SolidSayPresets.designFromPreset(first) : null;
              const tr = d ? window.SolidSayThermal.solveThermal(d) : null;
              return {
                ok: true,
                proUnlocked: !!(auth.entitlements && auth.entitlements.features.proPresetPacks),
                presetName: first ? first.name : null,
                peakFinite: !!(tr && Number.isFinite(tr.peak)),
                coreLen: window.SolidSayPresets.PRESETS.length,
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["proUnlocked"], "Pro demo key did not unlock proPresetPacks"
        assert res["presetName"] and res["peakFinite"], "Failed to solve GPU Pro pack preset in browser"
        assert res["coreLen"] == 50, "Core PRESETS length mutated in browser"
        guard.assert_clean("T1-F03-5")


# =============================================================================
# F04 — Genuine STEP Export (ISO 10303-21)
# =============================================================================

@reg.test("T1-F04-1", "F04", "exportSTEP returns AP214 ISO-10303-21 text & Uint8Array bytes with shell/face/vertex counts")
def t1_f04_1(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const E = require('./exporters.js');
        if (typeof E.exportSTEP !== 'function') throw new Error('exportSTEP not exported on exporters.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        const out = E.exportSTEP(d);
        return {
          startsOk: typeof out.text === 'string' && out.text.trim().startsWith('ISO-10303-21;'),
          endsOk: typeof out.text === 'string' && out.text.trim().endsWith('END-ISO-10303-21;'),
          isUint8: out.bytes instanceof Uint8Array,
          byteLen: out.bytes ? out.bytes.length : 0,
          shellCount: out.shellCount,
          faceCount: out.faceCount,
          vertexCount: out.vertexCount,
          schema: out.schema,
          isWatertight: out.isWatertight,
        };
        """
    )
    assert res["startsOk"] and res["endsOk"], "STEP text must start with ISO-10303-21; and end with END-ISO-10303-21;"
    assert res["isUint8"] and res["byteLen"] > 100, "STEP bytes must be non-empty Uint8Array"
    assert res["schema"] == "AP214", f"Expected schema AP214, got {res['schema']!r}"
    assert res["shellCount"] >= 1 and res["faceCount"] > 0 and res["vertexCount"] > 0
    assert res["isWatertight"] is True


@reg.test("T1-F04-2", "F04", "STEP output contains HEADER, DATA, FACETED_BREP, CLOSED_SHELL, ADVANCED_FACE, CARTESIAN_POINT and bytes match text")
def t1_f04_2(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const E = require('./exporters.js');
        if (typeof E.exportSTEP !== 'function') throw new Error('exportSTEP not exported');
        const d = P.designFromPreset(P.PRESETS[0]);
        const out = E.exportSTEP(d);
        const decoded = new TextDecoder().decode(out.bytes);
        return {
          matches: decoded === out.text,
          tokens: {
            header: out.text.includes('HEADER;'),
            data: out.text.includes('DATA;'),
            brep: out.text.includes('FACETED_BREP'),
            shell: out.text.includes('CLOSED_SHELL'),
            face: out.text.includes('ADVANCED_FACE') || out.text.includes('FACE_SURFACE') || out.text.includes('FACE_OUTER_BOUND'),
            point: out.text.includes('CARTESIAN_POINT'),
          },
        };
        """
    )
    assert res["matches"], "Decoded STEP bytes do not match out.text"
    for k, ok in res["tokens"].items():
        assert ok, f"STEP output missing required entity/section: {k}"


@reg.test("T1-F04-3", "F04", "exportSTEP succeeds with watertight shells across all 5 geometry generators")
def t1_f04_3(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const E = require('./exporters.js');
        if (typeof E.exportSTEP !== 'function') throw new Error('exportSTEP not exported');
        const byGen = {};
        for (const p of P.PRESETS) {
          const d = P.designFromPreset(p);
          const g = d.gen || d.type || 'unknown';
          if (!byGen[g]) byGen[g] = d;
        }
        const results = {};
        for (const [g, d] of Object.entries(byGen)) {
          const out = E.exportSTEP(d);
          results[g] = {
            shellCount: out.shellCount,
            faceCount: out.faceCount,
            vertexCount: out.vertexCount,
            isWatertight: out.isWatertight,
          };
        }
        return results;
        """
    )
    assert len(res) >= 5, f"Expected >= 5 distinct geometry generators, found {list(res.keys())}"
    for gen, info in res.items():
        assert info["isWatertight"] is True, f"Generator {gen} STEP output not watertight"
        assert info["shellCount"] >= 1 and info["faceCount"] > 0 and info["vertexCount"] > 0


@reg.test("T1-F04-4", "F04", "exportSTEP succeeds for both active-copper and copper:null passive presets")
def t1_f04_4(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const E = require('./exporters.js');
        if (typeof E.exportSTEP !== 'function') throw new Error('exportSTEP not exported');
        const activeP = P.PRESETS.find((p) => p.copper !== null);
        const passiveP = P.PRESETS.find((p) => p.copper === null);
        const a = E.exportSTEP(P.designFromPreset(activeP));
        const b = E.exportSTEP(P.designFromPreset(passiveP));
        return {
          activeOk: a.isWatertight && a.faceCount > 0 && a.text.includes('FACETED_BREP'),
          passiveOk: b.isWatertight && b.faceCount > 0 && b.text.includes('FACETED_BREP'),
        };
        """
    )
    assert res["activeOk"], "Active-copper STEP export failed"
    assert res["passiveOk"], "Passive copper:null STEP export failed"


@reg.test("T1-F04-5", "F04", "In browser with Pro license active, STEP export succeeds offline with zero external requests")
def t1_f04_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const E = window.SolidSayExporters;
              if (!L) return { ok: false, reason: 'SolidSayLicense missing' };
              if (!E || typeof E.exportSTEP !== 'function') return { ok: false, reason: 'SolidSayExporters.exportSTEP missing' };
              await L.saveLicenseKey(L.DEMO_KEYS.pro);
              const d = window.SolidSayPresets.designFromPreset(window.SolidSayPresets.PRESETS[0]);
              const out = E.exportSTEP(d);
              return {
                ok: true,
                startsOk: out.text.trim().startsWith('ISO-10303-21;'),
                isWatertight: out.isWatertight,
                byteLen: out.bytes.length,
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["startsOk"] and res["isWatertight"] and res["byteLen"] > 100
        guard.assert_clean("T1-F04-5")


# =============================================================================
# F05 — Batch Export (ZIP)
# =============================================================================

@reg.test("T1-F05-1", "F05", "storeZip supports align64:true (USDZ) and align64:false with valid PK signatures")
def t1_f05_1(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const E = require('./exporters.js');
        const enc = new TextEncoder();
        const files = [
          { name: 'a.txt', data: enc.encode('hello world') },
          { name: 'b.txt', data: enc.encode('solidsay batch') },
        ];
        const z64 = E.storeZip(files, { align64: true });
        const zStd = E.storeZip(files, { align64: false });
        function hasEocd(u8) {
          for (let i = u8.length - 22; i >= 0; i--) {
            if (u8[i] === 0x50 && u8[i+1] === 0x4b && u8[i+2] === 0x05 && u8[i+3] === 0x06) return true;
          }
          return false;
        }
        return {
          z64Pk: z64[0] === 0x50 && z64[1] === 0x4b && z64[2] === 0x03 && z64[3] === 0x04,
          zStdPk: zStd[0] === 0x50 && zStd[1] === 0x4b && zStd[2] === 0x03 && zStd[3] === 0x04,
          z64Eocd: hasEocd(z64),
          zStdEocd: hasEocd(zStd),
        };
        """
    )
    assert res["z64Pk"] and res["z64Eocd"], "align64:true ZIP missing PK header or EOCD"
    assert res["zStdPk"] and res["zStdEocd"], "align64:false ZIP missing PK header or EOCD"


@reg.test("T1-F05-2", "F05", "exportBatchZip produces ZIP bytes, all requested formats, manifest.json, and summary.csv")
def t1_f05_2(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const EL = require('./electrical-solver.js');
        const E = require('./exporters.js');
        if (typeof E.exportBatchZip !== 'function') throw new Error('exportBatchZip not exported');
        const d = P.designFromPreset(P.PRESETS[0]);
        const tr = T.solveThermal(d);
        const el = EL.solveElectrical(d, tr);
        const out = E.exportBatchZip([{ name: 'board_alpha', design: d, result: tr, elecResult: el }], ['stl', 'step', 'usdz', 'ctm', 'pdf', 'gist']);
        return {
          isUint8: out.bytes instanceof Uint8Array,
          pk: out.bytes[0] === 0x50 && out.bytes[1] === 0x4b,
          files: out.files,
          hasManifest: !!(out.manifest && typeof out.manifest === 'object'),
          hasCsv: typeof out.summaryCsv === 'string' && out.summaryCsv.length > 0,
        };
        """
    )
    assert res["isUint8"] and res["pk"], "exportBatchZip did not return valid ZIP bytes"
    assert res["hasManifest"] and res["hasCsv"], "exportBatchZip missing manifest or summaryCsv"
    files = res["files"]
    assert "manifest.json" in files, f"manifest.json missing from files: {files}"
    assert "summary.csv" in files, f"summary.csv missing from files: {files}"
    for ext in (".stl", ".step", ".usdz", ".json", ".pdf"):
        assert any(f.endswith(ext) for f in files), f"Expected a {ext} file in batch ZIP: {files}"


@reg.test("T1-F05-3", "F05", "Batch ZIP manifest and summaryCsv contain item metadata, header row, and data rows")
def t1_f05_3(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const E = require('./exporters.js');
        if (typeof E.exportBatchZip !== 'function') throw new Error('exportBatchZip not exported');
        const d1 = P.designFromPreset(P.PRESETS[0]);
        const d2 = P.designFromPreset(P.PRESETS[1]);
        const out = E.exportBatchZip([
          { name: 'item_one', design: d1, result: T.solveThermal(d1) },
          { name: 'item_two', design: d2, result: T.solveThermal(d2) },
        ], ['stl', 'step']);
        const csvLines = out.summaryCsv.trim().split(/\\r?\\n/);
        return {
          manifest: out.manifest,
          csvLineCount: csvLines.length,
          csvHeader: csvLines[0],
        };
        """
    )
    assert res["csvLineCount"] == 3, f"Expected 1 header + 2 data rows in summaryCsv, got {res['csvLineCount']}"
    assert "," in res["csvHeader"], f"Invalid CSV header: {res['csvHeader']!r}"
    manifest = res["manifest"]
    assert isinstance(manifest, dict) and len(manifest) > 0, "Manifest should be non-empty object"


@reg.test("T1-F05-4", "F05", "Multi-preset batch export (3 distinct presets) creates collision-free filenames")
def t1_f05_4(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const E = require('./exporters.js');
        if (typeof E.exportBatchZip !== 'function') throw new Error('exportBatchZip not exported');
        const active = P.PRESETS.find((p) => p.copper !== null);
        const passive = P.PRESETS.find((p) => p.copper === null);
        const enc = P.PRESETS.find((p) => P.designFromPreset(p).gen === 'enclosure') || P.PRESETS[2];
        const out = E.exportBatchZip([
          { name: 'active_board', design: P.designFromPreset(active) },
          { name: 'passive_sink', design: P.designFromPreset(passive) },
          { name: 'enclosure_box', design: P.designFromPreset(enc) },
        ], ['stl', 'step']);
        return {
          files: out.files,
          uniqueCount: new Set(out.files).size,
          byteLen: out.bytes.length,
        };
        """
    )
    assert res["uniqueCount"] == len(res["files"]), f"Filename collision detected in batch ZIP: {res['files']}"
    assert len([f for f in res["files"] if f.endswith(".step")]) == 3, "Expected 3 STEP files"
    assert len([f for f in res["files"] if f.endswith(".stl")]) == 3, "Expected 3 STL files"
    assert res["byteLen"] > 500


@reg.test("T1-F05-5", "F05", "In browser with Pro license active, exportBatchZip runs cleanly offline")
def t1_f05_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const E = window.SolidSayExporters;
              if (!L || !E || typeof E.exportBatchZip !== 'function') return { ok: false, reason: 'Missing License or exportBatchZip' };
              await L.saveLicenseKey(L.DEMO_KEYS.pro);
              const d = window.SolidSayPresets.designFromPreset(window.SolidSayPresets.PRESETS[0]);
              const tr = window.SolidSayThermal.solveThermal(d);
              const out = E.exportBatchZip([{ name: 'browser_batch', design: d, result: tr }], ['stl', 'step', 'ctm']);
              return { ok: true, files: out.files, byteLen: out.bytes.length };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert "manifest.json" in res["files"] and res["byteLen"] > 200
        guard.assert_clean("T1-F05-5")


# =============================================================================
# F06 — Saved Projects & Comparison Reports
# =============================================================================

@reg.test("T1-F06-1", "F06", "Saved Projects CRUD persists under solidsay_projects_v1 across Playwright reload")
def t1_f06_1(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        has_proj = page.evaluate("() => !!window.SolidSayProjects")
        assert has_proj, "window.SolidSayProjects not exposed on index.html"

        created = page.evaluate(
            """() => {
              const PR = window.SolidSayProjects;
              const d = window.SolidSayPresets.designFromPreset(window.SolidSayPresets.PRESETS[0]);
              const r = PR.saveProject({ name: 'Alpha Rev 1', design: d });
              return {
                storageKey: PR.STORAGE_KEY,
                ok: r.ok,
                id: r.project ? r.project.id : null,
                rawPresent: !!localStorage.getItem(PR.STORAGE_KEY),
              };
            }"""
        )
        assert created["storageKey"] == "solidsay_projects_v1"
        assert created["ok"] and created["id"] and created["rawPresent"]

        page.reload(wait_until="load")
        after = page.evaluate(
            """(id) => {
              const PR = window.SolidSayProjects;
              const got = PR.getProject(id);
              const listBefore = PR.listProjects().length;
              const del = PR.deleteProject(id);
              const listAfter = PR.listProjects().length;
              return { found: !!got, listBefore, del, listAfter };
            }""",
            created["id"],
        )
        assert after["found"] and after["listBefore"] == 1
        assert after["del"] is True and after["listAfter"] == 0
        guard.assert_clean("T1-F06-1")


@reg.test("T1-F06-2", "F06", "exportProjectJson -> importProjectJson round-trips project cleanly")
def t1_f06_2(ctx: TestContext) -> None:
    require_file_exists("projects.js")
    res = run_node_json(
        make_mock_storage_js()
        + """
        const P = require('./presets.js');
        const PR = require('./projects.js');
        const st = makeMockStorage();
        const d = P.designFromPreset(P.PRESETS[0]);
        const saved = PR.saveProject({ name: 'RoundTrip Design', design: d }, { storage: st });
        const json = PR.exportProjectJson(saved.project);
        const imp = PR.importProjectJson(json);
        return {
          ok: imp.ok,
          nameMatch: imp.project && imp.project.name === 'RoundTrip Design',
          hasDesign: !!(imp.project && imp.project.design),
        };
        """
    )
    assert res["ok"] and res["nameMatch"] and res["hasDesign"], f"Project JSON round-trip failed: {res}"


@reg.test("T1-F06-3", "F06", "compareProjects computes geometry, mass, BOM, thermal, electrical, and deltas vs baseline")
def t1_f06_3(ctx: TestContext) -> None:
    require_file_exists("projects.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const PR = require('./projects.js');
        const d0 = P.designFromPreset(P.PRESETS[0]);
        const d1 = P.designFromPreset(P.PRESETS[1]);
        const d2 = P.designFromPreset(P.PRESETS[2]);
        const rep = PR.compareProjects([
          { name: 'Baseline', design: d0 },
          { name: 'Variant A', design: d1 },
          { name: 'Variant B', design: d2 },
        ]);
        return {
          hasReport: !!(rep && typeof rep === 'object'),
          jsonLen: JSON.stringify(rep).length,
          entriesLen: Array.isArray(rep.entries) ? rep.entries.length : (Array.isArray(rep.rows) ? rep.rows.length : (Array.isArray(rep.projects) ? rep.projects.length : 0)),
        };
        """
    )
    assert res["hasReport"] and res["jsonLen"] > 100
    assert res["entriesLen"] == 3, f"Expected 3 compared entries, got {res['entriesLen']}"


@reg.test("T1-F06-4", "F06", "comparisonToCSV returns multi-row CSV and comparisonToJSON returns parseable JSON")
def t1_f06_4(ctx: TestContext) -> None:
    require_file_exists("projects.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const PR = require('./projects.js');
        const rep = PR.compareProjects([
          { name: 'Base', design: P.designFromPreset(P.PRESETS[0]) },
          { name: 'Alt', design: P.designFromPreset(P.PRESETS[1]) },
        ]);
        const csv = PR.comparisonToCSV(rep);
        const json = PR.comparisonToJSON(rep);
        const parsed = JSON.parse(json);
        return {
          csvLines: csv.trim().split(/\\r?\\n/).length,
          csvHasComma: csv.includes(','),
          jsonParsed: !!(parsed && typeof parsed === 'object'),
        };
        """
    )
    assert res["csvLines"] >= 3 and res["csvHasComma"], f"Invalid comparison CSV: {res}"
    assert res["jsonParsed"], "comparisonToJSON did not produce valid JSON"


@reg.test("T1-F06-5", "F06", "In browser, saving two designs and running compareProjects returns clean comparison metrics")
def t1_f06_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """() => {
              const PR = window.SolidSayProjects;
              const P = window.SolidSayPresets;
              if (!PR) return { ok: false, reason: 'SolidSayProjects missing' };
              const r1 = PR.saveProject({ name: 'Design 1', design: P.designFromPreset(P.PRESETS[0]) });
              const r2 = PR.saveProject({ name: 'Design 2', design: P.designFromPreset(P.PRESETS[1]) });
              const cmp = PR.compareProjects([r1.project, r2.project]);
              const csv = PR.comparisonToCSV(cmp);
              return { ok: true, saved: r1.ok && r2.ok, csvLines: csv.trim().split(/\\r?\\n/).length };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["saved"] and res["csvLines"] >= 3
        guard.assert_clean("T1-F06-5")


# =============================================================================
# F07 — One-Click Engineering PDF Reports
# =============================================================================

@reg.test("T1-F07-1", "F07", "Backward-compatible 4-arg generatePDFReport returns valid %PDF- bytes & metadata")
def t1_f07_1(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const EL = require('./electrical-solver.js');
        const E = require('./exporters.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        const tr = T.solveThermal(d);
        const el = EL.solveElectrical(d, tr);
        const out = E.generatePDFReport(d, tr, null, el);
        const buf = out.pdfArrayBuffer ? new Uint8Array(out.pdfArrayBuffer) : null;
        const header = buf ? new TextDecoder().decode(buf.slice(0, 5)) : '';
        return {
          hasOutput: !!(out.pdfBlob || out.pdfArrayBuffer),
          header,
          filename: out.filename || '',
          pageCount: out.pageCount || 0,
        };
        """
    )
    assert res["hasOutput"], "generatePDFReport did not return pdfBlob or pdfArrayBuffer"
    assert res["header"] == "%PDF-", f"Expected %PDF- header, got {res['header']!r}"
    assert res["filename"].endswith(".pdf"), f"Expected .pdf filename, got {res['filename']!r}"
    assert res["pageCount"] >= 1, f"Expected pageCount >= 1, got {res['pageCount']}"


@reg.test("T1-F07-2", "F07", "5-arg generatePDFReport with assumptions:true sets hasAssumptions:true")
def t1_f07_2(ctx: TestContext) -> None:
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const EL = require('./electrical-solver.js');
        const E = require('./exporters.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        const tr = T.solveThermal(d);
        const el = EL.solveElectrical(d, tr);
        const out = E.generatePDFReport(d, tr, null, el, { assumptions: true, includeHeatmap: true });
        return {
          hasAssumptions: out.hasAssumptions,
          pageCount: out.pageCount,
          byteLen: out.pdfArrayBuffer ? out.pdfArrayBuffer.byteLength : 0,
        };
        """
    )
    assert res["hasAssumptions"] is True, f"Expected hasAssumptions:true, got {res['hasAssumptions']!r}"
    assert res["byteLen"] > 500


@reg.test("T1-F07-3", "F07", "5-arg generatePDFReport with comparison sets hasComparison:true")
def t1_f07_3(ctx: TestContext) -> None:
    require_file_exists("projects.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const EL = require('./electrical-solver.js');
        const E = require('./exporters.js');
        const PR = require('./projects.js');
        const d0 = P.designFromPreset(P.PRESETS[0]);
        const d1 = P.designFromPreset(P.PRESETS[1]);
        const tr = T.solveThermal(d0);
        const el = EL.solveElectrical(d0, tr);
        const cmp = PR.compareProjects([{ name: 'Base', design: d0 }, { name: 'Alt', design: d1 }]);
        const out = E.generatePDFReport(d0, tr, null, el, { comparison: cmp });
        return { hasComparison: out.hasComparison, byteLen: out.pdfArrayBuffer ? out.pdfArrayBuffer.byteLength : 0 };
        """
    )
    assert res["hasComparison"] is True, f"Expected hasComparison:true, got {res['hasComparison']!r}"
    assert res["byteLen"] > 500


@reg.test("T1-F07-4", "F07", "5-arg generatePDFReport with verifiedCert sets hasVerifiedCert:true")
def t1_f07_4(ctx: TestContext) -> None:
    require_file_exists("verified.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const EL = require('./electrical-solver.js');
        const E = require('./exporters.js');
        const V = require('./verified.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        const tr = T.solveThermal(d);
        const el = EL.solveElectrical(d, tr);
        const cert = await V.runVerifiedSuite(d);
        const out = E.generatePDFReport(d, tr, null, el, { verifiedCert: cert });
        return { hasVerifiedCert: out.hasVerifiedCert, byteLen: out.pdfArrayBuffer ? out.pdfArrayBuffer.byteLength : 0 };
        """
    )
    assert res["hasVerifiedCert"] is True, f"Expected hasVerifiedCert:true, got {res['hasVerifiedCert']!r}"
    assert res["byteLen"] > 500


@reg.test("T1-F07-5", "F07", "In browser with jsPDF loaded, generatePDFReport succeeds offline with zero JS errors")
def t1_f07_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """() => {
              const P = window.SolidSayPresets;
              const T = window.SolidSayThermal;
              const EL = window.SolidSayElectrical;
              const E = window.SolidSayExporters;
              const d = P.designFromPreset(P.PRESETS[0]);
              const tr = T.solveThermal(d);
              const el = EL.solveElectrical(d, tr);
              const out = E.generatePDFReport(d, tr, null, el, { assumptions: true, includeHeatmap: true });
              return {
                hasJsPdf: !!(window.jspdf && window.jspdf.jsPDF),
                hasPdf: !!(out && (out.pdfBlob || out.pdfArrayBuffer)),
                filename: out ? out.filename : '',
                hasAssumptions: !!(out && out.hasAssumptions),
              };
            }"""
        )
        assert res["hasJsPdf"], "vendor/jspdf.umd.min.js not loaded"
        assert res["hasPdf"] and res["filename"].endswith(".pdf"), f"Browser PDF generation failed: {res}"
        assert res["hasAssumptions"], "Enhanced PDF report missing hasAssumptions:true in browser"
        guard.assert_clean("T1-F07-5")


# =============================================================================
# F08 — Premium Preset & Template Marketplace
# =============================================================================

@reg.test("T1-F08-1", "F08", "marketplace.js exports MARKETPLACE_TEMPLATES covering enclosure, heatsink, and board categories")
def t1_f08_1(ctx: TestContext) -> None:
    require_file_exists("marketplace.js")
    res = run_node_json(
        """
        const M = require('./marketplace.js');
        return M.MARKETPLACE_TEMPLATES;
        """
    )
    assert isinstance(res, list) and len(res) >= 3, "MARKETPLACE_TEMPLATES must have >= 3 templates"
    cats = {t["category"] for t in res}
    for cat in ("enclosure", "heatsink", "board"):
        assert cat in cats, f"MARKETPLACE_TEMPLATES missing category {cat!r}"
    for t in res:
        for field in ("id", "name", "category", "creator", "priceUSD", "sku", "description", "tags", "preset"):
            assert field in t, f"Template {t.get('id')} missing field {field!r}"


@reg.test("T1-F08-2", "F08", "calculateCreatorPayout computes exact 75/25 default split and custom 20%/30% platform cuts")
def t1_f08_2(ctx: TestContext) -> None:
    require_file_exists("marketplace.js")
    res = run_node_json(
        """
        const M = require('./marketplace.js');
        return {
          d25: M.calculateCreatorPayout(100),
          d20: M.calculateCreatorPayout(100, 20),
          d30: M.calculateCreatorPayout(100, 30),
        };
        """
    )
    assert res["d25"] == {"grossUSD": 100, "platformFeeUSD": 25, "creatorPayoutUSD": 75, "platformPct": 25, "creatorPct": 75}
    assert res["d20"]["creatorPayoutUSD"] == 80 and res["d20"]["platformFeeUSD"] == 20
    assert res["d30"]["creatorPayoutUSD"] == 70 and res["d30"]["platformFeeUSD"] == 30


@reg.test("T1-F08-3", "F08", "validateTemplateSubmission validates a well-formed template with passing mesh/thermal/electrical checks")
def t1_f08_3(ctx: TestContext) -> None:
    require_file_exists("marketplace.js")
    res = run_node_json(
        """
        const M = require('./marketplace.js');
        const sample = M.MARKETPLACE_TEMPLATES[0];
        return M.validateTemplateSubmission(sample);
        """
    )
    assert res["valid"] is True, f"Expected valid=true, got errors={res.get('errors')}"
    assert res.get("errors") == []
    assert res.get("meshCheck") is not None and res.get("thermalCheck") is not None


@reg.test("T1-F08-4", "F08", "exportPackJson -> importPackJson round-trips pack cleanly")
def t1_f08_4(ctx: TestContext) -> None:
    require_file_exists("marketplace.js")
    res = run_node_json(
        """
        const M = require('./marketplace.js');
        const json = M.exportPackJson(
          { id: 'creator-pack', name: 'Creator Heatsinks', creator: 'Jane Doe' },
          [M.MARKETPLACE_TEMPLATES[0].preset]
        );
        return M.importPackJson(json);
        """
    )
    assert res["valid"] is True, f"importPackJson failed: {res.get('errors')}"
    assert res.get("pack") is not None and len(res["pack"].get("presets", [])) == 1


@reg.test("T1-F08-5", "F08", "Browser exposes window.SolidSayMarketplace and Marketplace Stripe links on monetization.html")
def t1_f08_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        has_mkt = page.evaluate("() => !!(window.SolidSayMarketplace && Array.isArray(window.SolidSayMarketplace.MARKETPLACE_TEMPLATES))")
        assert has_mkt, "window.SolidSayMarketplace not exposed on index.html"
        guard.assert_clean("T1-F08-5:index")

    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html") as (page, guard):
        text = page.locator("body").inner_text()
        assert re.search(r"marketplace", text, re.I), "monetization.html missing Marketplace section"
        stripe_count = page.locator("a[href*='buy.stripe.com']").count()
        assert stripe_count >= 3, f"Expected Stripe purchase links on monetization.html, found {stripe_count}"
        guard.assert_clean("T1-F08-5:monetization")


# =============================================================================
# F09 — Validated-Accuracy Upgrade ("SolidSay Verified")
# =============================================================================

@reg.test("T1-F09-1", "F09", "runVerifiedSuite runs ThermoBench-5 & ElectroBench-3 and returns full v1.0 VerifiedCertificate")
def t1_f09_1(ctx: TestContext) -> None:
    require_file_exists("verified.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const V = require('./verified.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        return await V.runVerifiedSuite(d);
        """
    )
    assert res["version"] == "1.0", f"Expected version '1.0', got {res.get('version')!r}"
    assert res["verified"] is True, f"Expected verified:true, got {res.get('verified')!r}"
    for field in ("timestamp", "designName", "thermoBench", "electroBench", "gridRefinement", "calibration", "digestSha256", "summary"):
        assert field in res and res[field] is not None, f"VerifiedCertificate missing field {field!r}"


@reg.test("T1-F09-2", "F09", "Verified gridRefinement contains finite numeric tj32, tj64, deltaC, pctDiff, pass")
def t1_f09_2(ctx: TestContext) -> None:
    require_file_exists("verified.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const V = require('./verified.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        const cert = await V.runVerifiedSuite(d);
        return cert.gridRefinement;
        """
    )
    for k in ("tj32", "tj64", "deltaC", "pctDiff"):
        assert isinstance(res.get(k), (int, float)), f"gridRefinement.{k} must be numeric, got {res.get(k)!r}"
    assert isinstance(res.get("pass"), bool), f"gridRefinement.pass must be boolean, got {res.get('pass')!r}"


@reg.test("T1-F09-3", "F09", "Verified calibration accurately applies calibrationOffsetC and deratingMarginC to adjustedTjC")
def t1_f09_3(ctx: TestContext) -> None:
    require_file_exists("verified.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const V = require('./verified.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        const c0 = await V.runVerifiedSuite(d, { calibrationOffsetC: 0, deratingMarginC: 0 });
        const c1 = await V.runVerifiedSuite(d, { calibrationOffsetC: 3.5, deratingMarginC: 5.0 });
        return { base: c0.calibration, shifted: c1.calibration };
        """
    )
    base_tj = res["base"]["adjustedTjC"]
    shifted_tj = res["shifted"]["adjustedTjC"]
    assert res["shifted"]["offsetC"] == 3.5 and res["shifted"]["deratingMarginC"] == 5.0
    assert abs((shifted_tj - base_tj) - 8.5) < 0.05, f"Expected +8.5C shift, got {shifted_tj - base_tj}"


@reg.test("T1-F09-4", "F09", "Verified digestSha256 is a valid 64-character lowercase hex SHA-256 digest")
def t1_f09_4(ctx: TestContext) -> None:
    require_file_exists("verified.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const V = require('./verified.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        const c = await V.runVerifiedSuite(d);
        return { digest: c.digestSha256 };
        """
    )
    digest = res["digest"]
    assert isinstance(digest, str) and re.fullmatch(r"[0-9a-f]{64}", digest), f"Invalid SHA-256 digest: {digest!r}"


@reg.test("T1-F09-5", "F09", "In browser with DEMO_KEYS.verified active, Verified entitlement unlocks and runs suite cleanly")
def t1_f09_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """async () => {
              const L = window.SolidSayLicense;
              const V = window.SolidSayVerified;
              if (!L || !V) return { ok: false, reason: 'Missing SolidSayLicense or SolidSayVerified' };
              const auth = await L.saveLicenseKey(L.DEMO_KEYS.verified);
              const d = window.SolidSayPresets.designFromPreset(window.SolidSayPresets.PRESETS[0]);
              const cert = await V.runVerifiedSuite(d);
              return {
                ok: true,
                isVerified: auth.entitlements.isVerified,
                verifiedSuite: auth.entitlements.features.verifiedSuite,
                certVerified: cert.verified,
                digestOk: /^[0-9a-f]{64}$/.test(cert.digestSha256 || ''),
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["isVerified"] and res["verifiedSuite"] and res["certVerified"] and res["digestOk"]
        guard.assert_clean("T1-F09-5")


# =============================================================================
# F10 — Team & Enterprise License Features
# =============================================================================

@reg.test("T1-F10-1", "F10", "enterprise.js exports PRIVATE_LIB_KEY and all 7 Private Library & On-Prem functions")
def t1_f10_1(ctx: TestContext) -> None:
    require_file_exists("enterprise.js")
    res = run_node_json(
        """
        const ENT = require('./enterprise.js');
        return {
          key: ENT.PRIVATE_LIB_KEY,
          fns: {
            getPrivateLibrary: typeof ENT.getPrivateLibrary,
            addPrivatePreset: typeof ENT.addPrivatePreset,
            removePrivatePreset: typeof ENT.removePrivatePreset,
            setLibraryLocked: typeof ENT.setLibraryLocked,
            importPrivateLibraryJson: typeof ENT.importPrivateLibraryJson,
            exportPrivateLibraryJson: typeof ENT.exportPrivateLibraryJson,
            generateOnPremConfig: typeof ENT.generateOnPremConfig,
          },
        };
        """
    )
    assert res["key"] == "solidsay_private_library_v1", f"Unexpected PRIVATE_LIB_KEY: {res['key']!r}"
    for k, t in res["fns"].items():
        assert t == "function", f"enterprise.js missing function {k}"


@reg.test("T1-F10-2", "F10", "Private Preset Library CRUD persists under solidsay_private_library_v1 in browser localStorage")
def t1_f10_2(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        res = page.evaluate(
            """() => {
              const ENT = window.SolidSayEnterprise;
              const P = window.SolidSayPresets;
              if (!ENT) return { ok: false, reason: 'SolidSayEnterprise missing' };
              const preset = Object.assign({ id: 'priv_demo_1', name: 'Corp Power Module' }, P.PRESETS[0]);
              const added = ENT.addPrivatePreset(preset);
              const lib = ENT.getPrivateLibrary();
              const raw = localStorage.getItem(ENT.PRIVATE_LIB_KEY);
              const removed = ENT.removePrivatePreset(added.library.presets[0].id);
              const after = ENT.getPrivateLibrary();
              return {
                ok: true,
                addOk: added.ok,
                countAfterAdd: lib.presets.length,
                rawPresent: !!raw,
                remOk: removed.ok,
                countAfterRem: after.presets.length,
              };
            }"""
        )
        assert res["ok"], res.get("reason")
        assert res["addOk"] and res["countAfterAdd"] == 1 and res["rawPresent"]
        assert res["remOk"] and res["countAfterRem"] == 0
        guard.assert_clean("T1-F10-2")


@reg.test("T1-F10-3", "F10", "exportPrivateLibraryJson -> importPrivateLibraryJson round-trips presets cleanly")
def t1_f10_3(ctx: TestContext) -> None:
    require_file_exists("enterprise.js")
    res = run_node_json(
        make_mock_storage_js()
        + """
        const P = require('./presets.js');
        const ENT = require('./enterprise.js');
        const st1 = makeMockStorage();
        const st2 = makeMockStorage();
        ENT.addPrivatePreset(Object.assign({ id: 'corp_1', name: 'Corp Board 1' }, P.PRESETS[0]), { storage: st1 });
        const exported = ENT.exportPrivateLibraryJson(st1);
        const imported = ENT.importPrivateLibraryJson(exported, { storage: st2 });
        return {
          ok: imported.ok,
          count: imported.count,
          libLen: imported.library ? imported.library.presets.length : 0,
        };
        """
    )
    assert res["ok"] and res["count"] >= 1 and res["libLen"] >= 1, f"Private library JSON round-trip failed: {res}"


@reg.test("T1-F10-4", "F10", "generateOnPremConfig returns solidsay-onprem-config.json with org, seats, tier, and air-gap policy")
def t1_f10_4(ctx: TestContext) -> None:
    require_file_exists("enterprise.js")
    require_file_exists("license.js")
    res = run_node_json(
        """
        const L = require('./license.js');
        const ENT = require('./enterprise.js');
        const ver = await L.verifyLicenseKey(L.DEMO_KEYS.enterprise);
        const out = ENT.generateOnPremConfig(ver.payload);
        const parsed = JSON.parse(out.json);
        return {
          filename: out.filename,
          parsed,
          payloadOrg: ver.payload.org,
          payloadSeats: ver.payload.seats,
        };
        """
    )
    assert res["filename"] == "solidsay-onprem-config.json", f"Unexpected filename: {res['filename']!r}"
    cfg_str = str(res["parsed"])
    assert res["payloadOrg"] in cfg_str, "On-prem config should reflect license org"
    assert str(res["payloadSeats"]) in cfg_str, "On-prem config should reflect license seats"


@reg.test("T1-F10-5", "F10", "In browser, #airgapSdkBtn is wired and SolidSayMCP remains functional")
def t1_f10_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        sdk_btn = page.locator("#airgapSdkBtn")
        assert sdk_btn.count() >= 1, "#airgapSdkBtn not found in index.html"

        # Open Air-Gap modal via #localBadge if #airgapSdkBtn is not yet visible
        if not sdk_btn.first.is_visible():
            badge = page.locator("#localBadge")
            if badge.count() > 0 and badge.first.is_visible():
                badge.first.click()
                page.wait_for_timeout(150)

        assert sdk_btn.first.is_visible(), "#airgapSdkBtn is not visible even after opening #airgapModal"

        downloads = []
        page.on("download", lambda d: downloads.append(d))
        before_body = page.locator("body").inner_text()
        before_url = page.url
        before_modals = page.evaluate(
            """() => Array.from(document.querySelectorAll('[role="dialog"], .scrim, dialog'))
              .filter((el) => {
                const st = getComputedStyle(el);
                return st.display !== 'none' && st.visibility !== 'hidden' && el.offsetParent !== null;
              })
              .map((el) => el.id || el.className)"""
        )

        sdk_btn.first.click()
        page.wait_for_timeout(250)

        after_body = page.locator("body").inner_text()
        after_url = page.url
        after_modals = page.evaluate(
            """() => Array.from(document.querySelectorAll('[role="dialog"], .scrim, dialog'))
              .filter((el) => {
                const st = getComputedStyle(el);
                return st.display !== 'none' && st.visibility !== 'hidden' && el.offsetParent !== null;
              })
              .map((el) => el.id || el.className)"""
        )
        observable_effect = (
            len(downloads) >= 1
            or after_body != before_body
            or after_url != before_url
            or after_modals != before_modals
        )
        assert observable_effect, (
            "Clicking #airgapSdkBtn produced no observable download, modal, navigation, or DOM update"
        )

        mcp_ok = page.evaluate(
            """() => {
              const mcp = window.SolidSayMCP;
              if (!mcp || typeof mcp.run_thermal_gate !== 'function') return false;
              const r = mcp.run_thermal_gate();
              return !!(r && ((r.result && r.result.peakTjDisplay) || r.peakTjDisplay));
            }"""
        )
        assert mcp_ok, "SolidSayMCP.run_thermal_gate failed after #airgapSdkBtn interaction"
        guard.assert_clean("T1-F10-5")


# =============================================================================
# F11 — Print-on-Demand & Parts Affiliate Links
# =============================================================================

@reg.test("T1-F11-1", "F11", "buildPrintServiceUrl('jlc3dp', design) returns valid HTTPS URL and non-zero dimensionsMm")
def t1_f11_1(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const cfg = require('./monetization-config.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        return cfg.buildPrintServiceUrl('jlc3dp', d);
        """
    )
    assert res["service"] == "jlc3dp"
    assert str(res["url"]).startswith("https://"), f"Expected https URL, got {res['url']!r}"
    assert res.get("label") and res.get("dimensionsMm"), f"Missing label or dimensionsMm: {res}"


@reg.test("T1-F11-2", "F11", "buildPrintServiceUrl('craftcloud', design) returns valid HTTPS URL")
def t1_f11_2(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const cfg = require('./monetization-config.js');
        const d = P.designFromPreset(P.PRESETS[0]);
        return cfg.buildPrintServiceUrl('craftcloud', d);
        """
    )
    assert res["service"] == "craftcloud"
    assert str(res["url"]).startswith("https://"), f"Expected https URL, got {res['url']!r}"
    assert res.get("label") and res.get("dimensionsMm")


@reg.test("T1-F11-3", "F11", "buildPartAffiliateUrl accepts SolidSayPresets.PARTS_CATALOG entries and returns HTTPS URL with MPN")
def t1_f11_3(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const cfg = require('./monetization-config.js');
        const part = P.PARTS_CATALOG[0];
        return { part, out: cfg.buildPartAffiliateUrl(part) };
        """
    )
    out = res["out"]
    for field in ("name", "mfr", "mpn", "distributor", "priceUSD", "url"):
        assert field in out and out[field] not in (None, ""), f"buildPartAffiliateUrl missing {field!r}"
    assert str(out["url"]).startswith("https://"), f"Part affiliate URL not https: {out['url']!r}"


@reg.test("T1-F11-4", "F11", "Changing active design dimensions updates buildPrintServiceUrl().dimensionsMm dynamically")
def t1_f11_4(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const cfg = require('./monetization-config.js');
        const d1 = P.designFromPreset(P.PRESETS[0]);
        const d2 = Object.assign({}, d1, { W: (d1.W || 60) + 45, D: (d1.D || 60) + 30 });
        return {
          u1: cfg.buildPrintServiceUrl('jlc3dp', d1),
          u2: cfg.buildPrintServiceUrl('jlc3dp', d2),
        };
        """
    )
    assert res["u1"]["dimensionsMm"] != res["u2"]["dimensionsMm"], (
        f"Expected dimensionsMm to change with design dimensions: {res['u1']['dimensionsMm']} vs {res['u2']['dimensionsMm']}"
    )


@reg.test("T1-F11-5", "F11", "In index.html, Print-on-Demand (JLC3DP/Craftcloud) and parts links render with target=_blank & rel=noopener")
def t1_f11_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        links = page.evaluate(
            """() => {
              const all = Array.from(document.querySelectorAll("a[href]"));
              const printLinks = all.filter((a) => /jlc3dp|craftcloud/i.test(a.getAttribute("href") || "")).map((a) => ({
                href: a.getAttribute("href"),
                target: a.getAttribute("target") || "",
                rel: a.getAttribute("rel") || "",
              }));
              const partLinks = all.filter((a) => /digikey|lcsc|mouser|jlcpcb|pcbway/i.test(a.getAttribute("href") || "")).map((a) => ({
                href: a.getAttribute("href"),
                target: a.getAttribute("target") || "",
                rel: a.getAttribute("rel") || "",
              }));
              return { printLinks, partLinks };
            }"""
        )
        assert len(links["printLinks"]) >= 1, "No JLC3DP/Craftcloud print links found on index.html"
        assert len(links["partLinks"]) >= 1, "No parts affiliate links found on index.html"
        for a in links["printLinks"] + links["partLinks"]:
            assert a["target"] == "_blank", f"Link {a['href']} missing target='_blank'"
            assert "noopener" in a["rel"].lower(), f"Link {a['href']} missing rel='noopener'"
        guard.assert_clean("T1-F11-5")


# =============================================================================
# F12 — Sponsorships, Donations & Sponsored Preset Slot
# =============================================================================

@reg.test("T1-F12-1", "F12", "preset-packs.js exports SPONSORED_PRESETS and getSponsoredPreset(0) with badge === 'SPONSORED'")
def t1_f12_1(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json(
        """
        const PP = require('./preset-packs.js');
        return {
          len: Array.isArray(PP.SPONSORED_PRESETS) ? PP.SPONSORED_PRESETS.length : 0,
          first: PP.getSponsoredPreset(0),
        };
        """
    )
    assert res["len"] >= 1, "SPONSORED_PRESETS must be non-empty"
    s = res["first"]
    for field in ("id", "sponsorName", "sponsorTagline", "sponsorUrl", "badge", "preset"):
        assert field in s and s[field], f"Sponsored preset missing field {field!r}"
    assert s["badge"] == "SPONSORED", f"Expected badge === 'SPONSORED', got {s['badge']!r}"


@reg.test("T1-F12-2", "F12", "Sponsored preset builds a watertight mesh and solves cleanly thermally & electrically")
def t1_f12_2(ctx: TestContext) -> None:
    require_file_exists("preset-packs.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const T = require('./thermal-solver.js');
        const EL = require('./electrical-solver.js');
        const PP = require('./preset-packs.js');
        const sp = PP.getSponsoredPreset(0);
        const d = P.designFromPreset(sp.preset);
        const mesh = P.buildDesignMesh(d);
        const chk = P.checkMesh(mesh);
        const tr = T.solveThermal(d);
        const el = EL.solveElectrical(d, tr);
        return {
          watertight: !!(chk && chk.ok !== false && chk.watertight !== false),
          peakFinite: Number.isFinite(tr.peak),
          elecOk: !!(el && typeof el === 'object'),
        };
        """
    )
    assert res["watertight"] and res["peakFinite"] and res["elecOk"], f"Sponsored preset solve failed: {res}"


@reg.test("T1-F12-3", "F12", "monetization-config.js includes githubSponsors, kofi, sponsorEmail, sponsorSlot, donationOneTime")
def t1_f12_3(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        return {
          githubSponsors: cfg.EXTERNAL_LINKS.githubSponsors,
          kofi: cfg.EXTERNAL_LINKS.kofi,
          sponsorEmail: cfg.EXTERNAL_LINKS.sponsorEmail,
          sponsorSlot: cfg.STRIPE_LINKS.sponsorSlot,
          donationOneTime: cfg.STRIPE_LINKS.donationOneTime,
        };
        """
    )
    assert str(res["githubSponsors"]).startswith("https://")
    assert str(res["kofi"]).startswith("https://")
    assert "@" in str(res["sponsorEmail"])
    assert res["sponsorSlot"] and res["donationOneTime"]


@reg.test("T1-F12-4", "F12", "In index.html, Sponsored Preset slot is visibly badged SPONSORED")
def t1_f12_4(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        badge = page.get_by_text(re.compile(r"\bSPONSORED\b", re.I))
        assert badge.count() >= 1, "No visible SPONSORED badge found on index.html"
        guard.assert_clean("T1-F12-4")


@reg.test("T1-F12-5", "F12", "monetization.html renders GitHub Sponsors, Ko-fi, Stripe donation/sponsor links, and sponsor inquiry")
def t1_f12_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html") as (page, guard):
        info = page.evaluate(
            r"""() => {
              const hrefs = Array.from(document.querySelectorAll("a[href]")).map((a) => a.getAttribute("href") || "");
              return {
                hasGhSponsors: hrefs.some((h) => /github\.com\/sponsors/i.test(h)),
                hasKofi: hrefs.some((h) => /ko-fi\.com/i.test(h)),
                hasStripe: hrefs.some((h) => /buy\.stripe\.com/i.test(h)),
                hasMailto: hrefs.some((h) => h.startsWith("mailto:")),
              };
            }"""
        )
        assert info["hasGhSponsors"], "monetization.html missing GitHub Sponsors link"
        assert info["hasKofi"], "monetization.html missing Ko-fi link"
        assert info["hasStripe"], "monetization.html missing Stripe donation/sponsor link"
        assert info["hasMailto"], "monetization.html missing sponsor inquiry mailto link"
        guard.assert_clean("T1-F12-5")


# =============================================================================
# F13 — Education Licenses
# =============================================================================

@reg.test("T1-F13-1", "F13", "monetization-config.js defines eduClassroomPack, eduDepartmentPack, and eduEmail")
def t1_f13_1(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        return {
          classroom: cfg.STRIPE_LINKS.eduClassroomPack,
          dept: cfg.STRIPE_LINKS.eduDepartmentPack,
          eduEmail: cfg.EXTERNAL_LINKS.eduEmail,
        };
        """
    )
    assert res["classroom"] and str(res["classroom"]["url"]).startswith("https://buy.stripe.com/")
    assert res["dept"] and str(res["dept"]["url"]).startswith("https://buy.stripe.com/")
    assert "@" in str(res["eduEmail"])


@reg.test("T1-F13-2", "F13", "DEMO_KEYS.education verifies offline with isEducation === true and tier === 'education'")
def t1_f13_2(ctx: TestContext) -> None:
    require_file_exists("license.js")
    res = run_node_json(
        """
        const L = require('./license.js');
        return await L.verifyLicenseKey(L.DEMO_KEYS.education);
        """
    )
    assert res["valid"] is True
    assert res["entitlements"]["isEducation"] is True
    assert res["entitlements"]["tier"] == "education"


@reg.test("T1-F13-3", "F13", "monetization.html#education displays Classroom Pack & Department Pack with Stripe links")
def t1_f13_3(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html#education") as (page, guard):
        sec = page.locator("#education")
        assert sec.count() >= 1, "#education section missing on monetization.html"
        txt = sec.first.inner_text()
        assert re.search(r"classroom", txt, re.I), "#education missing Classroom Pack copy"
        assert re.search(r"department", txt, re.I), "#education missing Department Pack copy"
        assert sec.first.locator("a[href*='buy.stripe.com']").count() >= 2, "#education needs >= 2 Stripe checkout links"
        guard.assert_clean("T1-F13-3")


@reg.test("T1-F13-4", "F13", "monetization.html#education displays electronics-course syllabus / lesson-plan outlines")
def t1_f13_4(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html#education") as (page, guard):
        sec = page.locator("#education")
        assert sec.count() >= 1, "#education section missing on monetization.html"
        txt = sec.first.inner_text()
        assert re.search(r"syllabus|lesson|lab|curriculum", txt, re.I), "#education missing syllabus/lesson-plan content"
        guard.assert_clean("T1-F13-4")


@reg.test("T1-F13-5", "F13", "monetization.html#education includes instructor contact mailto link to EXTERNAL_LINKS.eduEmail")
def t1_f13_5(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html#education") as (page, guard):
        info = page.evaluate(
            """() => {
              const sec = document.getElementById("education");
              const cfg = window.SolidSayMonetizationConfig;
              if (!sec || !cfg) return { ok: false, reason: 'Missing #education or config' };
              const mailtos = Array.from(sec.querySelectorAll("a[href^='mailto:']")).map((a) => a.getAttribute("href") || "");
              return { ok: true, eduEmail: cfg.EXTERNAL_LINKS.eduEmail, mailtos };
            }"""
        )
        assert info["ok"], info.get("reason")
        assert any(info["eduEmail"] in m for m in info["mailtos"]), (
            f"#education missing mailto for {info['eduEmail']!r}; found {info['mailtos']}"
        )
        guard.assert_clean("T1-F13-5")


# =============================================================================
# F14 — Paid Custom Work
# =============================================================================

@reg.test("T1-F14-1", "F14", "monetization-config.js defines customWorkDeposit and contactEmail")
def t1_f14_1(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const cfg = require('./monetization-config.js');
        return {
          deposit: cfg.STRIPE_LINKS.customWorkDeposit,
          email: cfg.EXTERNAL_LINKS.contactEmail,
        };
        """
    )
    assert res["deposit"] and str(res["deposit"]["url"]).startswith("https://buy.stripe.com/")
    assert "@" in str(res["email"])


@reg.test("T1-F14-2", "F14", "monetization.html#custom-work displays service tiers, Stripe deposit link, and mailto contact")
def t1_f14_2(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html#custom-work") as (page, guard):
        sec = page.locator("#custom-work")
        assert sec.count() >= 1, "#custom-work section missing on monetization.html"
        txt = sec.first.inner_text()
        assert re.search(r"solver|preset|integration", txt, re.I), "#custom-work missing service tier copy"
        assert sec.first.locator("a[href*='buy.stripe.com']").count() >= 1, "#custom-work missing Stripe deposit link"
        assert sec.first.locator("a[href^='mailto:']").count() >= 1, "#custom-work missing mailto contact link"
        guard.assert_clean("T1-F14-2")


@reg.test("T1-F14-3", "F14", "Interactive offline .txt brief generator on monetization.html#custom-work works with zero network calls")
def t1_f14_3(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html#custom-work") as (page, guard):
        sec = page.locator("#custom-work")
        assert sec.count() >= 1, "#custom-work section missing"

        # Fill available text inputs / textareas inside #custom-work
        inputs = sec.first.locator("input[type='text'], input[type='email'], input:not([type]), textarea")
        assert inputs.count() >= 1, "#custom-work missing interactive brief inputs"
        marker = "SolidSay Custom Scope 1"
        filled_count = 0
        for i in range(min(inputs.count(), 4)):
            el = inputs.nth(i)
            if el.is_visible() and el.is_editable():
                filled_count += 1
                el.fill(f"SolidSay Custom Scope {filled_count}")
        assert filled_count >= 1, "#custom-work has no visible editable brief inputs"

        before_text = sec.first.inner_text()
        before_ro_vals = sec.first.evaluate(
            """(root) => Array.from(root.querySelectorAll('pre, output, textarea[readonly], [data-brief-output]'))
              .map((el) => (el.value !== undefined ? el.value : el.textContent) || '').join('\\n')"""
        )
        downloads = []
        page.on("download", lambda d: downloads.append(d))

        btn = sec.first.get_by_role("button", name=re.compile(r"brief|generate|download|export", re.I))
        assert btn.count() >= 1, "#custom-work missing brief generator button"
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
        guard.assert_clean("T1-F14-3")


@reg.test("T1-F14-4", "F14", "In index.html, #stepBtn opens #leadModal and closing it works cleanly without errors")
def t1_f14_4(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        # Switch to Export tab if #stepBtn is inside it
        exp_tab = page.locator("#tabbtn-export")
        if exp_tab.count() > 0 and exp_tab.first.is_visible():
            exp_tab.first.click()
            page.wait_for_timeout(100)

        step_btn = page.locator("#stepBtn")
        assert step_btn.count() >= 1, "#stepBtn missing on index.html"
        step_btn.first.click()
        page.wait_for_timeout(150)

        modal = page.locator("#leadModal")
        assert modal.count() >= 1, "#leadModal missing on index.html"
        is_open = modal.first.is_visible()
        assert is_open, "Clicking #stepBtn did not open #leadModal"

        close_btn = modal.first.locator("[data-close], button[aria-label*='close' i], button:has-text('Close')")
        if close_btn.count() > 0:
            close_btn.first.click()
        else:
            page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        assert not modal.first.is_visible(), "#leadModal remained visible after closing"
        guard.assert_clean("T1-F14-4")


@reg.test("T1-F14-5", "F14", "form-action 'self' CSP is enforced on both index.html and monetization.html")
def t1_f14_5(ctx: TestContext) -> None:
    for path in ("/index.html", "/monetization.html"):
        with open_guarded_page(ctx.browser, f"{ctx.base_url}{path}") as (page, guard):
            csp = assert_strict_csp(page, path)
            assert "form-action 'self'" in csp
            guard.assert_clean(f"T1-F14-5:{path}")


# =============================================================================
# F15 — Content: Tutorials & YouTube Hub
# =============================================================================

@reg.test("T1-F15-1", "F15", "monetization-config.js exports non-empty TUTORIALS with required fields")
def t1_f15_1(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json("return require('./monetization-config.js').TUTORIALS;")
    assert isinstance(res, list) and len(res) >= 2, f"Expected >= 2 tutorials, got {len(res) if isinstance(res, list) else res!r}"
    for t in res:
        for field in ("id", "title", "duration", "level", "summary", "youtubeUrl", "presetKey", "tags"):
            assert field in t and t[field], f"Tutorial {t.get('id')} missing field {field!r}"


@reg.test("T1-F15-2", "F15", "Every tutorial presetKey resolves to a valid preset in SolidSayPresets.PRESETS or packs")
def t1_f15_2(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    res = run_node_json(
        """
        const P = require('./presets.js');
        const cfg = require('./monetization-config.js');
        let packPresets = [];
        try { packPresets = require('./preset-packs.js').getAllPackPresets(); } catch (_) {}
        const all = P.PRESETS.concat(P.FAMOUS_BOARDS || [], packPresets);
        const keys = new Set();
        all.forEach((p, idx) => {
          if (p.id) keys.add(String(p.id).toLowerCase());
          if (p.name) keys.add(String(p.name).toLowerCase());
          keys.add(String(idx));
        });
        return cfg.TUTORIALS.map((t) => {
          const k = String(t.presetKey).toLowerCase();
          const matched = keys.has(k) || all.some((p) => (p.name && p.name.toLowerCase().includes(k)) || (p.id && p.id.toLowerCase() === k));
          return { id: t.id, presetKey: t.presetKey, matched };
        });
        """
    )
    for item in res:
        assert item["matched"], f"Tutorial {item['id']} presetKey={item['presetKey']!r} does not resolve to any valid preset"


@reg.test("T1-F15-3", "F15", "monetization.html renders tutorial cards with YouTube links and index.html?preset= deep-links")
def t1_f15_3(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html") as (page, guard):
        info = page.evaluate(
            """() => {
              const yt = Array.from(document.querySelectorAll("a[href*='youtube.com'], a[href*='youtu.be']")).map((a) => ({
                href: a.getAttribute("href"),
                target: a.getAttribute("target") || "",
                rel: a.getAttribute("rel") || "",
              }));
              const deep = Array.from(document.querySelectorAll("a[href*='index.html?preset=']")).map((a) => a.getAttribute("href"));
              return { yt, deep };
            }"""
        )
        assert len(info["yt"]) >= 1, "monetization.html missing YouTube tutorial links"
        for a in info["yt"]:
            assert a["target"] == "_blank" and "noopener" in a["rel"].lower(), f"YouTube link missing target/rel: {a}"
        assert len(info["deep"]) >= 1, "monetization.html missing index.html?preset= deep-links"
        guard.assert_clean("T1-F15-3")


@reg.test("T1-F15-4", "F15", "Navigating to index.html?preset=<tutorial.presetKey> loads that target preset cleanly")
def t1_f15_4(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    target = run_node_json(
        """
        const P = require('./presets.js');
        const cfg = require('./monetization-config.js');
        const defaultName = (P.PRESETS[0] && P.PRESETS[0].name || '').toLowerCase();
        const tut = cfg.TUTORIALS.find((t) => {
          const k = String(t.presetKey || '').toLowerCase();
          return k && k !== '0' && k !== defaultName;
        }) || cfg.TUTORIALS[0];
        const k = String(tut.presetKey).toLowerCase();
        const famous = (P.FAMOUS_BOARDS || []).find((b) => String(b.id || '').toLowerCase() === k);
        return {
          presetKey: tut.presetKey,
          expectedName: famous ? famous.name : tut.presetKey,
        };
        """
    )
    preset_key = target["presetKey"]
    expected_name = target["expectedName"]

    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (p_def, g_def):
        p_def.wait_for_timeout(200)
        default_sel = p_def.evaluate(
            """() => {
              const sel = document.getElementById("presetSelect");
              const opt = sel && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null;
              return {
                value: sel ? String(sel.value || "") : "",
                text: opt ? String(opt.textContent || "").trim() : "",
              };
            }"""
        )
        g_def.assert_clean("T1-F15-4:default")

    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html?preset={preset_key}") as (page, guard):
        page.wait_for_timeout(200)
        info = page.evaluate(
            """() => {
              const sel = document.getElementById("presetSelect");
              const opt = sel && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null;
              return {
                hudTj: (document.getElementById("hudTj") || {}).textContent.trim(),
                statTj: (document.getElementById("statTj") || {}).textContent.trim(),
                selValue: sel ? String(sel.value || "") : "",
                selText: opt ? String(opt.textContent || "").trim() : "",
                search: window.location.search,
              };
            }"""
        )
        assert info["hudTj"] and info["statTj"], "Studio did not solve preset from ?preset= deep-link"
        assert info["selValue"] != default_sel["value"] or info["selText"] != default_sel["text"], (
            f"?preset={preset_key!r} left #presetSelect stuck on default preset {default_sel}"
        )
        combined = f"{info['selValue']} {info['selText']}".lower()
        tokens = [t.lower() for t in re.split(r"[\s\-_/]+", f"{preset_key} {expected_name}") if len(t) >= 2]
        assert any(tok in combined for tok in tokens), (
            f"#presetSelect ({info['selValue']!r} / {info['selText']!r}) does not match requested preset {preset_key!r} ({expected_name!r})"
        )
        guard.assert_clean("T1-F15-4")


@reg.test("T1-F15-5", "F15", "Navigating to a second tutorial presetKey loads a different preset and updates #hudTj/#statTj")
def t1_f15_5(ctx: TestContext) -> None:
    require_file_exists("monetization-config.js")
    tuts = run_node_json("return require('./monetization-config.js').TUTORIALS;")
    assert len(tuts) >= 2, "Need at least 2 tutorials in TUTORIALS"
    k1, k2 = tuts[0]["presetKey"], tuts[1]["presetKey"]

    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html?preset={k1}") as (p1, g1):
        p1.wait_for_timeout(200)
        s1 = p1.evaluate("() => ({ sel: (document.getElementById('presetSelect')||{}).value, hud: (document.getElementById('hudTj')||{}).textContent.trim() })")
        g1.assert_clean("T1-F15-5:k1")

    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html?preset={k2}") as (p2, g2):
        p2.wait_for_timeout(200)
        s2 = p2.evaluate("() => ({ sel: (document.getElementById('presetSelect')||{}).value, hud: (document.getElementById('hudTj')||{}).textContent.trim() })")
        g2.assert_clean("T1-F15-5:k2")

    assert s1["hud"] and s2["hud"]
    if k1 != k2:
        assert s1["sel"] != s2["sel"] or s1["hud"] != s2["hud"], (
            f"Deep-linking {k1!r} vs {k2!r} produced identical studio state: {s1} vs {s2}"
        )


# =============================================================================
# F16 — Dedicated Monetization Page & Navigation
# =============================================================================

@reg.test("T1-F16-1", "F16", "monetization.html returns HTTP 200, zero errors, and enforces strict CSP")
def t1_f16_1(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html") as (page, guard):
        assert_strict_csp(page, "monetization.html")
        guard.assert_clean("T1-F16-1")


@reg.test("T1-F16-2", "F16", "index.html has a visible link to monetization.html and clicking navigates cleanly")
def t1_f16_2(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/index.html") as (page, guard):
        link = page.locator("a[href*='monetization.html']")
        assert link.count() >= 1, "index.html missing link to monetization.html"
        visible_link = next((link.nth(i) for i in range(link.count()) if link.nth(i).is_visible()), None)
        assert visible_link is not None, "No visible link to monetization.html on index.html"
        visible_link.click()
        page.wait_for_url(re.compile(r"monetization\.html"), timeout=10000)
        guard.assert_clean("T1-F16-2")


@reg.test("T1-F16-3", "F16", "monetization.html has a visible link back to index.html and clicking returns cleanly")
def t1_f16_3(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html") as (page, guard):
        link = page.locator("a[href*='index.html']")
        assert link.count() >= 1, "monetization.html missing link back to index.html"
        visible_link = next((link.nth(i) for i in range(link.count()) if link.nth(i).is_visible()), None)
        assert visible_link is not None, "No visible link back to index.html on monetization.html"
        visible_link.click()
        page.wait_for_url(re.compile(r"index\.html"), timeout=10000)
        guard.assert_clean("T1-F16-3")


@reg.test("T1-F16-4", "F16", "monetization.html uses warm-charcoal dark theme (no light-mode flash)")
def t1_f16_4(ctx: TestContext) -> None:
    with open_guarded_page(ctx.browser, f"{ctx.base_url}/monetization.html") as (page, guard):
        bg = page.evaluate("() => getComputedStyle(document.body).backgroundColor")
        m = re.match(r"rgba?\((\d+),\s*(\d+),\s*(\d+)", bg or "")
        assert m, f"Could not parse body backgroundColor: {bg!r}"
        r, g, b = int(m.group(1)), int(m.group(2)), int(m.group(3))
        assert r < 60 and g < 40 and b < 45, f"Expected warm-charcoal dark background (#150A0D family), got rgb({r},{g},{b})"
        guard.assert_clean("T1-F16-4")


@reg.test("T1-F16-5", "F16", "Both index.html and monetization.html have zero horizontal overflow at 1280x800 and 393x852")
def t1_f16_5(ctx: TestContext) -> None:
    for path in ("/index.html", "/monetization.html"):
        for vp in ((1280, 800), (393, 852)):
            with open_guarded_page(ctx.browser, f"{ctx.base_url}{path}", viewport=vp) as (page, guard):
                assert_no_horizontal_overflow(page)
                guard.assert_clean(f"T1-F16-5:{path}@{vp[0]}x{vp[1]}")


def get_tests() -> List[TestCase]:
    return list(reg.cases)
