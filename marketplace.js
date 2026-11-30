/* SolidSay — Premium Preset & Template Marketplace (v1.0.0)
 * Curated enclosure, heatsink, and board templates, 75/25 creator revenue-split
 * calculator, full geometry+thermal+electrical submission validator, and
 * SolidSay-Pack-v1 JSON import/export.
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    var mc = null, pp = null;
    try { mc = require("./monetization-config.js"); } catch (_) { mc = null; }
    try { pp = require("./preset-packs.js"); } catch (_) { pp = null; }
    module.exports = factory(
      require("./presets.js"),
      require("./thermal-solver.js"),
      require("./electrical-solver.js"),
      mc,
      pp
    );
  } else {
    root.SolidSayMarketplace = factory(
      root.SolidSayPresets,
      root.SolidSayThermal,
      root.SolidSayElectrical,
      root.SolidSayMonetizationConfig || null,
      root.SolidSayPresetPacks || null
    );
  }
})(typeof self !== "undefined" ? self : this, function (P, T, EL, MC, PP) {
  "use strict";
  if (!P) throw new Error("marketplace.js needs presets.js loaded first");
  if (!T) throw new Error("marketplace.js needs thermal-solver.js loaded first");
  if (!EL) throw new Error("marketplace.js needs electrical-solver.js loaded first");

  var VALID_CATEGORIES = ["enclosure", "heatsink", "board"];

  var MARKETPLACE_TEMPLATES = [
    {
      id: "mkt_enc_din_rail",
      name: "DIN-Rail Industrial IoT Enclosure",
      category: "enclosure",
      creator: "NordicMech Studio",
      priceUSD: 24,
      sku: "marketplaceEnclosures",
      description: "Extruded aluminum DIN-rail telemetry housing with natural-convection heat dissipation and clean port clearance.",
      tags: ["din-rail", "industrial", "iot", "passive"],
      preset: {
        id: "preset_mkt_din_rail",
        name: "DIN-Rail Industrial IoT Enclosure",
        short: "DIN-Rail IoT",
        gen: "enclosure",
        W: 96, D: 68, fins: 0, finH: 14, finT: 1.5, baseT: 2.5,
        dies: 1, power: 10, powerPeak: 14,
        mat: "aluminum", air: "natural", rjc: 0.5, encH: 26,
        railV: null,
        copper: null
      }
    },
    {
      id: "mkt_enc_field_telemetry",
      name: "Sealed Field Telemetry Enclosure",
      category: "enclosure",
      creator: "ApexEnclosure Lab",
      priceUSD: 24,
      sku: "marketplaceEnclosures",
      description: "Rugged 12V-powered field telemetry enclosure with integrated copper PDN bus and conductive aluminum walls.",
      tags: ["telemetry", "sealed", "12v", "active"],
      preset: {
        id: "preset_mkt_field_telemetry",
        name: "Sealed Field Telemetry Enclosure",
        short: "Field Telemetry Box",
        gen: "enclosure",
        W: 110, D: 76, fins: 0, finH: 12, finT: 1.5, baseT: 3,
        dies: 1, power: 14, powerPeak: 18,
        mat: "aluminum", air: "natural", rjc: 0.4, encH: 28,
        railV: 12.0,
        copper: { traceWidthMm: 8, copperOz: 1, layers: 4, vias: 120 }
      }
    },
    {
      id: "mkt_hs_skived_1u",
      name: "Skived Copper 1U Server Heatsink",
      category: "heatsink",
      creator: "CryoFin Thermal",
      priceUSD: 29,
      sku: "marketplaceHeatsinks",
      description: "High-density skived Cu C110 1U server heatsink tuned for 105 W/m²K forced chassis airflow.",
      tags: ["1u", "server", "copper", "forced-air"],
      preset: {
        id: "preset_mkt_skived_1u",
        name: "Skived Copper 1U Server Heatsink",
        short: "1U Skived Cu",
        gen: "heatsink",
        W: 115, D: 85, fins: 20, finH: 20, finT: 1.2, baseT: 4,
        dies: 1, power: 165, powerPeak: 200,
        mat: "copper", air: "forced", hForced: 105, rjc: 0.08,
        railV: null,
        copper: null
      }
    },
    {
      id: "mkt_hs_class_a_amp",
      name: "Fanless Class-A Audio Amplifier Heatsink",
      category: "heatsink",
      creator: "HarmonicThermal",
      priceUSD: 29,
      sku: "marketplaceHeatsinks",
      description: "Silent natural-convection Al 6061-T6 fin bank engineered for continuous Class-A audio dissipation.",
      tags: ["audio", "fanless", "natural-convection", "aluminum"],
      preset: {
        id: "preset_mkt_class_a_amp",
        name: "Fanless Class-A Audio Amplifier Heatsink",
        short: "Class-A Audio Sink",
        gen: "heatsink",
        W: 150, D: 90, fins: 16, finH: 32, finT: 2.0, baseT: 5,
        dies: 1, power: 55, powerPeak: 70,
        mat: "aluminum", air: "natural", rjc: 0.2,
        railV: null,
        copper: null
      }
    },
    {
      id: "mkt_brd_bms_48v",
      name: "48V 16S LiFePO4 BMS Carrier Board",
      category: "board",
      creator: "VoltCraft EDA",
      priceUSD: 39,
      sku: "marketplaceBoards",
      description: "6-layer 2 oz battery management carrier board with MOSFET switching bank and precision current shunt.",
      tags: ["bms", "48v", "battery", "pcb"],
      preset: {
        id: "preset_mkt_bms_48v",
        name: "48V 16S LiFePO4 BMS Carrier Board",
        short: "48V BMS Board",
        gen: "pcb",
        W: 120, D: 75, fins: 0, finH: 0, dies: 1, power: 16, powerPeak: 24,
        mat: "fr4", air: "natural", rjc: 0.5,
        railV: 48.0,
        copper: { traceWidthMm: 14, copperOz: 2, layers: 6, vias: 280 },
        pcb: {
          outline: "rect", boardT: 1.6, layers: 6, copperOz: 2, planeCount: 4, coverage: 0.65, standoffH: 6,
          holes: [
            { x: -54, z: -31, d: 3.2 }, { x: 54, z: -31, d: 3.2 },
            { x: -54, z: 31, d: 3.2 }, { x: 54, z: 31, d: 3.2 }
          ],
          components: [
            { ref: "Q1", name: "Charge/Discharge MOSFET Bank", x: -16, z: 0, w: 18, d: 14, h: 2.4, power: 9.0, rjc: 0.9 },
            { ref: "R1", name: "High-Current Shunt Resistor", x: 16, z: 0, w: 14, d: 10, h: 2.0, power: 4.5, rjc: 1.8 },
            { ref: "U1", name: "16S AFE + MCU Controller", x: 0, z: 18, w: 14, d: 14, h: 1.6, power: 2.5, rjc: 4.5 }
          ]
        }
      }
    },
    {
      id: "mkt_brd_foc_motor",
      name: "Dual-Axis FOC BLDC Motor Controller PCB",
      category: "board",
      creator: "DriveLogic Systems",
      priceUSD: 39,
      sku: "marketplaceBoards",
      description: "24V dual-axis field-oriented motor drive board with 2 oz power planes and forced-air cooling.",
      tags: ["motor-control", "foc", "robotics", "pcb"],
      preset: {
        id: "preset_mkt_foc_motor",
        name: "Dual-Axis FOC BLDC Motor Controller PCB",
        short: "Dual FOC Motor PCB",
        gen: "pcb",
        W: 105, D: 72, fins: 0, finH: 0, dies: 1, power: 24, powerPeak: 40,
        mat: "fr4", air: "forced", hForced: 40, rjc: 0.4,
        railV: 24.0,
        copper: { traceWidthMm: 16, copperOz: 2, layers: 6, vias: 340 },
        pcb: {
          outline: "rect", boardT: 1.6, layers: 6, copperOz: 2, planeCount: 4, coverage: 0.7, standoffH: 6,
          holes: [
            { x: -46, z: -30, d: 3.2 }, { x: 46, z: -30, d: 3.2 },
            { x: -46, z: 30, d: 3.2 }, { x: 46, z: 30, d: 3.2 }
          ],
          components: [
            { ref: "U1", name: "Axis-A 3-Phase Power Stage", x: -20, z: 0, w: 16, d: 14, h: 2.0, power: 10.5, rjc: 0.8 },
            { ref: "U2", name: "Axis-B 3-Phase Power Stage", x: 20, z: 0, w: 16, d: 14, h: 2.0, power: 10.5, rjc: 0.8 },
            { ref: "U3", name: "FOC DSP Controller", x: 0, z: 18, w: 14, d: 14, h: 1.6, power: 3.0, rjc: 4.0 }
          ]
        }
      }
    }
  ];

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function defaultPlatformPct() {
    if (MC && MC.CREATOR_REVENUE_SPLIT && typeof MC.CREATOR_REVENUE_SPLIT.platformPct === "number") {
      return MC.CREATOR_REVENUE_SPLIT.platformPct;
    }
    return 25;
  }

  function calculateCreatorPayout(priceUSD, platformPct) {
    var pct = platformPct === undefined ? defaultPlatformPct() : platformPct;
    if (typeof pct !== "number" || !isFinite(pct) || pct < 0 || pct > 100) {
      pct = defaultPlatformPct();
    }
    var creatorPct = round2(100 - pct);
    if (typeof priceUSD !== "number" || !isFinite(priceUSD) || priceUSD < 0) {
      return {
        grossUSD: 0,
        platformFeeUSD: 0,
        creatorPayoutUSD: 0,
        platformPct: pct,
        creatorPct: creatorPct,
        valid: false,
        error: "priceUSD must be a finite non-negative number"
      };
    }
    var gross = round2(priceUSD);
    var fee = round2(gross * (pct / 100));
    var payout = round2(gross - fee);
    return {
      grossUSD: gross,
      platformFeeUSD: fee,
      creatorPayoutUSD: payout,
      platformPct: pct,
      creatorPct: creatorPct
    };
  }

  function validateTemplateSubmission(templateObj) {
    var errors = [];
    if (!templateObj || typeof templateObj !== "object" || Array.isArray(templateObj)) {
      return { valid: false, errors: ["Submission must be an object"] };
    }
    if (typeof templateObj.name !== "string" || !templateObj.name.trim()) {
      errors.push("Missing or empty 'name'");
    }
    if (VALID_CATEGORIES.indexOf(templateObj.category) === -1) {
      errors.push("Invalid 'category' (must be one of: " + VALID_CATEGORIES.join(", ") + ")");
    }
    if (typeof templateObj.creator !== "string" || !templateObj.creator.trim()) {
      errors.push("Missing or empty 'creator'");
    }
    if (typeof templateObj.priceUSD !== "number" || !isFinite(templateObj.priceUSD) || templateObj.priceUSD < 0) {
      errors.push("'priceUSD' must be a finite non-negative number");
    }
    if (!templateObj.preset || typeof templateObj.preset !== "object" || Array.isArray(templateObj.preset)) {
      errors.push("Missing or invalid 'preset' object");
      return { valid: false, errors: errors };
    }

    var p = templateObj.preset;
    if (p.gen !== undefined && P.GENERATORS.indexOf(p.gen) === -1) {
      errors.push("Unsupported preset generator '" + p.gen + "'");
    }
    if (p.mat !== undefined && !P.MATERIALS[p.mat]) {
      errors.push("Unsupported preset material '" + p.mat + "'");
    }
    if (p.W !== undefined && (typeof p.W !== "number" || !isFinite(p.W) || p.W < P.LIMITS.W[0] || p.W > P.LIMITS.W[1])) {
      errors.push("Preset 'W' out of valid range [" + P.LIMITS.W[0] + ", " + P.LIMITS.W[1] + "]");
    }
    if (p.D !== undefined && (typeof p.D !== "number" || !isFinite(p.D) || p.D < P.LIMITS.D[0] || p.D > P.LIMITS.D[1])) {
      errors.push("Preset 'D' out of valid range [" + P.LIMITS.D[0] + ", " + P.LIMITS.D[1] + "]");
    }

    var meshCheck = null;
    var thermalCheck = null;
    var electricalCheck = null;

    try {
      var d = P.designFromPreset(p);
      var mesh = P.buildDesignMesh(d);
      var mc = P.checkMesh(mesh);
      var allNonEmpty = mc.shells > 0 && mc.perShell.every(function (s) {
        return !s.empty && s.volumeMm3 > 0;
      });
      meshCheck = {
        watertight: mc.watertight,
        consistent: mc.consistent,
        shells: mc.shells,
        triangles: mc.triangles,
        badEdges: mc.badEdges,
        orientationErrors: mc.orientationErrors,
        allNonEmpty: allNonEmpty
      };
      if (!mc.watertight || !mc.consistent || !allNonEmpty) {
        errors.push("Mesh check failed (watertight=" + mc.watertight + ", consistent=" + mc.consistent + ", shells=" + mc.shells + ")");
      }

      var tr = T.solveThermal(d);
      thermalCheck = {
        converged: tr.converged,
        peakTj: tr.peak,
        peakTjDisplay: T.formatPeakTjShort(tr.peak),
        localResidual: tr.localResidual,
        thetaJA: tr.thetaJA
      };
      if (!tr.converged || !isFinite(tr.localResidual) || tr.localResidual >= T.RESIDUAL_LIMIT) {
        errors.push("Thermal solver check failed (converged=" + tr.converged + ", localResidual=" + tr.localResidual + ")");
      }

      var er = EL.solveElectrical(d, tr);
      electricalCheck = {
        hasPowerDelivery: er.hasPowerDelivery,
        converged: er.converged,
        localResidual: er.localResidual,
        status: er.status,
        worstIrDropMv: er.hasPowerDelivery ? er.worstIrDropMv : null
      };
      if (!er.converged || !isFinite(er.localResidual) || er.localResidual >= EL.RESIDUAL_LIMIT) {
        errors.push("Electrical solver check failed (converged=" + er.converged + ", localResidual=" + er.localResidual + ")");
      }
    } catch (err) {
      errors.push("Solver/geometry evaluation error: " + (err && err.message ? err.message : String(err)));
    }

    return {
      valid: errors.length === 0,
      errors: errors,
      meshCheck: meshCheck,
      thermalCheck: thermalCheck,
      electricalCheck: electricalCheck
    };
  }

  function exportPackJson(meta, presets) {
    var m = meta && typeof meta === "object" ? meta : {};
    var payload = {
      schema: "SolidSay-Pack-v1",
      id: typeof m.id === "string" && m.id.trim() ? m.id.trim() : "custom-pack",
      name: typeof m.name === "string" && m.name.trim() ? m.name.trim() : "Custom SolidSay Pack",
      description: typeof m.description === "string" ? m.description : "",
      author: typeof m.author === "string" ? m.author : (typeof m.creator === "string" ? m.creator : ""),
      version: typeof m.version === "string" ? m.version : "1.0",
      exportedAt: typeof m.exportedAt === "string" ? m.exportedAt : new Date().toISOString(),
      presets: Array.isArray(presets) ? presets : []
    };
    return JSON.stringify(payload, null, 2);
  }

  function fallbackValidatePack(packObj) {
    var errors = [];
    if (!packObj || typeof packObj !== "object" || Array.isArray(packObj)) {
      return { valid: false, errors: ["Pack payload must be a JSON object"] };
    }
    if (packObj.schema !== "SolidSay-Pack-v1") errors.push("Invalid schema");
    if (typeof packObj.id !== "string" || !packObj.id.trim()) errors.push("Missing pack id");
    if (typeof packObj.name !== "string" || !packObj.name.trim()) errors.push("Missing pack name");
    if (!Array.isArray(packObj.presets) || packObj.presets.length === 0) errors.push("Missing presets array");
    if (errors.length > 0) return { valid: false, errors: errors };
    return { valid: true, errors: [], normalized: packObj };
  }

  function importPackJson(jsonStr) {
    if (typeof jsonStr !== "string" || !jsonStr.trim()) {
      return { valid: false, errors: ["Pack JSON string is empty"] };
    }
    var parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (err) {
      return { valid: false, errors: ["Invalid JSON: " + (err && err.message ? err.message : String(err))] };
    }
    var validator = PP && typeof PP.validatePackJson === "function" ? PP.validatePackJson : fallbackValidatePack;
    var res = validator(parsed);
    if (!res.valid) {
      return { valid: false, errors: res.errors };
    }
    return { valid: true, errors: [], pack: res.normalized };
  }

  function getTemplatesByCategory(category) {
    if (!category || category === "all") return MARKETPLACE_TEMPLATES.slice();
    return MARKETPLACE_TEMPLATES.filter(function (t) { return t.category === category; });
  }

  return {
    VALID_CATEGORIES: VALID_CATEGORIES,
    MARKETPLACE_TEMPLATES: MARKETPLACE_TEMPLATES,
    getTemplatesByCategory: getTemplatesByCategory,
    calculateCreatorPayout: calculateCreatorPayout,
    validateTemplateSubmission: validateTemplateSubmission,
    exportPackJson: exportPackJson,
    importPackJson: importPackJson
  };
});
