/* SolidSay — Pro Preset Packs & Sponsored Preset Catalog (v1.0.0)
 * Pure static UMD module (zero-cloud, zero-build).
 * NEVER mutates SolidSayPresets.PRESETS (core 50 presets remain untouched).
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    var mc = null;
    try { mc = require("./monetization-config.js"); } catch (_) { mc = null; }
    module.exports = factory(require("./presets.js"), mc);
  } else {
    root.SolidSayPresetPacks = factory(
      root.SolidSayPresets,
      root.SolidSayMonetizationConfig || null
    );
  }
})(typeof self !== "undefined" ? self : this, function (P, MC) {
  "use strict";
  if (!P) throw new Error("preset-packs.js needs presets.js loaded first");

  var PACK_SCHEMA = "SolidSay-Pack-v1";

  var PACK_CATALOG = [
    {
      id: "gpus",
      name: "GPUs & AI Accelerators",
      sku: "presetPackGpu",
      description: "High-TDP AI accelerator chiplets, workstation GPU heatsinks, edge NPU PCIe boards, and passive server cold-plate fin arrays.",
      presets: [
        {
          id: "gpu_sxm_accelerator",
          name: "AI Accelerator SXM5 8-Die Module",
          short: "SXM5 AI Module",
          gen: "chiplet",
          W: 110, D: 110, fins: 0, finH: 12, finT: 1.5, baseT: 4,
          dies: 8, power: 680, powerPeak: 750,
          mat: "copper", air: "forced", hForced: 150, rjc: 0.02,
          railV: 48.0,
          copper: { traceWidthMm: 42, copperOz: 2, layers: 14, vias: 1600 },
          note: "48V multi-phase VRM feeding 8 compute/HBM chiplets under high-velocity cold-plate cooling"
        },
        {
          id: "gpu_workstation_heatsink",
          name: "Workstation GPU Copper Fin-Stack",
          short: "GPU Cu Fin-Stack",
          gen: "heatsink",
          W: 150, D: 95, fins: 22, finH: 24, finT: 1.4, baseT: 4,
          dies: 1, power: 300, powerPeak: 350,
          mat: "copper", air: "forced", hForced: 115, rjc: 0.04,
          railV: 12.0,
          copper: { traceWidthMm: 30, copperOz: 2, layers: 10, vias: 960 },
          note: "Dual-slot workstation GPU thermal module with 12V high-current PDN"
        },
        {
          id: "gpu_edge_npu_card",
          name: "Edge AI NPU PCIe Accelerator PCB",
          short: "Edge NPU Card",
          gen: "pcb",
          W: 120, D: 72, fins: 0, finH: 0, dies: 1, power: 28, powerPeak: 36,
          mat: "fr4", air: "forced", hForced: 50, rjc: 0.35,
          railV: 12.0,
          copper: { traceWidthMm: 14, copperOz: 2, layers: 8, vias: 360 },
          pcb: {
            outline: "rect", boardT: 1.6, layers: 8, copperOz: 2, planeCount: 4, coverage: 0.65, standoffH: 6,
            holes: [
              { x: -54, z: -30, d: 3.2 }, { x: 54, z: -30, d: 3.2 },
              { x: -54, z: 30, d: 3.2 }, { x: 54, z: 30, d: 3.2 }
            ],
            components: [
              { ref: "U1", name: "Edge NPU SoC (FCBGA)", x: 0, z: 0, w: 22, d: 22, h: 2.2, power: 20.0, rjc: 0.45 },
              { ref: "U2", name: "LPDDR5X DRAM Bank A", x: -24, z: 0, w: 12, d: 14, h: 1.2, power: 2.5, rjc: 2.2 },
              { ref: "U3", name: "LPDDR5X DRAM Bank B", x: 24, z: 0, w: 12, d: 14, h: 1.2, power: 2.5, rjc: 2.2 },
              { ref: "U4", name: "12V DrMOS VRM Stage", x: -38, z: -14, w: 12, d: 10, h: 3.0, power: 3.0, rjc: 1.8 }
            ]
          },
          note: "8-layer 2 oz PCIe accelerator card with NPU SoC and dual LPDDR5X banks"
        },
        {
          id: "gpu_passive_server_array",
          name: "Passive Server GPU Fin Array",
          short: "Server GPU Fin Array",
          gen: "heatsink",
          W: 120, D: 90, fins: 16, finH: 22, finT: 1.5, baseT: 4,
          dies: 1, power: 110, powerPeak: 140,
          mat: "aluminum", air: "forced", hForced: 85, rjc: 0.10,
          railV: null,
          copper: null,
          note: "Passive extruded aluminum server GPU heatsink (mechanical thermal assembly only)"
        }
      ]
    },
    {
      id: "power-electronics",
      name: "Power Electronics & Converters",
      sku: "presetPackPower",
      description: "GaN half-bridge inverters, SiC traction heatsinks, isolated DC-DC brick enclosures, and passive extruded IGBT thermal blocks.",
      presets: [
        {
          id: "pwr_gan_halfbridge",
          name: "650V GaN Half-Bridge Inverter PCB",
          short: "GaN Half-Bridge",
          gen: "pcb",
          W: 100, D: 70, fins: 0, finH: 0, dies: 1, power: 24, powerPeak: 36,
          mat: "fr4", air: "forced", hForced: 45, rjc: 0.4,
          railV: 48.0,
          copper: { traceWidthMm: 16, copperOz: 2, layers: 6, vias: 420 },
          pcb: {
            outline: "rect", boardT: 1.6, layers: 6, copperOz: 2, planeCount: 4, coverage: 0.7, standoffH: 6,
            holes: [
              { x: -44, z: -29, d: 3.2 }, { x: 44, z: -29, d: 3.2 },
              { x: -44, z: 29, d: 3.2 }, { x: 44, z: 29, d: 3.2 }
            ],
            components: [
              { ref: "Q1", name: "GaN HEMT High-Side", x: -12, z: 0, w: 10, d: 10, h: 1.6, power: 9.5, rjc: 0.6 },
              { ref: "Q2", name: "GaN HEMT Low-Side", x: 12, z: 0, w: 10, d: 10, h: 1.6, power: 9.5, rjc: 0.6 },
              { ref: "L1", name: "Output Filter Inductor", x: 0, z: 18, w: 16, d: 14, h: 8.5, power: 3.5, rjc: 2.5 },
              { ref: "U1", name: "Isolated Gate Driver", x: 0, z: -18, w: 10, d: 8, h: 1.8, power: 1.5, rjc: 6.0 }
            ]
          },
          note: "6-layer heavy-copper GaN inverter stage with thermal via farms"
        },
        {
          id: "pwr_sic_traction_heatsink",
          name: "SiC MOSFET Traction Inverter Heatsink",
          short: "SiC Traction Sink",
          gen: "heatsink",
          W: 140, D: 100, fins: 18, finH: 28, finT: 1.8, baseT: 5,
          dies: 1, power: 165, powerPeak: 240,
          mat: "aluminum", air: "forced", hForced: 95, rjc: 0.08,
          railV: 48.0,
          copper: { traceWidthMm: 26, copperOz: 2, layers: 4, vias: 520 },
          note: "High-flux SiC power stage mounted on forced-air extruded aluminum sink"
        },
        {
          id: "pwr_dcdc_brick_enclosure",
          name: "Isolated 48V-to-12V DC-DC Brick Enclosure",
          short: "48V DC-DC Brick",
          gen: "enclosure",
          W: 92, D: 66, fins: 0, finH: 14, finT: 1.5, baseT: 3,
          dies: 1, power: 16, powerPeak: 24,
          mat: "aluminum", air: "natural", rjc: 0.3, encH: 26,
          railV: 48.0,
          copper: { traceWidthMm: 14, copperOz: 2, layers: 6, vias: 240 },
          note: "Conductively cooled aluminum enclosure for industrial 48V-to-12V brick"
        },
        {
          id: "pwr_igbt_passive_block",
          name: "Passive Extruded IGBT Heatsink Block",
          short: "IGBT Passive Block",
          gen: "heatsink",
          W: 120, D: 80, fins: 14, finH: 25, finT: 1.6, baseT: 4.5,
          dies: 1, power: 60, powerPeak: 85,
          mat: "aluminum", air: "natural", rjc: 0.15,
          railV: null,
          copper: null,
          note: "Natural-convection extruded aluminum heatsink for chassis-mount IGBT modules"
        }
      ]
    },
    {
      id: "led-drivers",
      name: "High-Power LED Drivers & Luminaires",
      sku: "presetPackLed",
      description: "High-bay COB luminaire heatsinks, constant-current 48V LED driver PCBs, horticulture LED bars, and sealed IP67 driver enclosures.",
      presets: [
        {
          id: "led_cob_highbay",
          name: "High-Bay COB Luminaire Heatsink",
          short: "COB Luminaire Sink",
          gen: "heatsink",
          W: 120, D: 120, fins: 16, finH: 30, finT: 1.5, baseT: 4,
          dies: 1, power: 58, powerPeak: 65,
          mat: "aluminum", air: "natural", rjc: 0.25,
          railV: 36.0,
          copper: { traceWidthMm: 10, copperOz: 2, layers: 2, vias: 180 },
          note: "Natural-convection radial-equivalent fin bank for 36V COB LED array"
        },
        {
          id: "led_cc_driver_pcb",
          name: "Constant-Current 48V LED Driver PCB",
          short: "48V LED Driver PCB",
          gen: "pcb",
          W: 96, D: 62, fins: 0, finH: 0, dies: 1, power: 11, powerPeak: 14,
          mat: "fr4", air: "natural", rjc: 0.55,
          railV: 48.0,
          copper: { traceWidthMm: 8, copperOz: 2, layers: 4, vias: 160 },
          pcb: {
            outline: "rect", boardT: 1.6, layers: 4, copperOz: 2, planeCount: 2, coverage: 0.6, standoffH: 6,
            holes: [
              { x: -42, z: -25, d: 3.2 }, { x: 42, z: -25, d: 3.2 },
              { x: -42, z: 25, d: 3.2 }, { x: 42, z: 25, d: 3.2 }
            ],
            components: [
              { ref: "U1", name: "Buck-Boost CC Controller", x: -14, z: 0, w: 12, d: 12, h: 1.8, power: 4.5, rjc: 1.5 },
              { ref: "L1", name: "Shielded Power Inductor", x: 12, z: 0, w: 15, d: 15, h: 7.5, power: 4.0, rjc: 2.0 },
              { ref: "D1", name: "Schottky Freewheel Diode", x: -2, z: 16, w: 8, d: 6, h: 2.2, power: 2.5, rjc: 3.0 }
            ]
          },
          note: "4-layer 2 oz constant-current buck-boost LED driver with dimmed PWM output"
        },
        {
          id: "led_horticulture_bar",
          name: "Passive Extruded Horticulture LED Bar",
          short: "Horticulture LED Bar",
          gen: "heatsink",
          W: 180, D: 60, fins: 14, finH: 18, finT: 1.5, baseT: 3.5,
          dies: 1, power: 42, powerPeak: 50,
          mat: "aluminum", air: "natural", rjc: 0.3,
          railV: null,
          copper: null,
          note: "Passive aluminum linear extrusion for full-spectrum grow-light bars"
        },
        {
          id: "led_ip67_driver_enclosure",
          name: "Sealed IP67 LED Driver Enclosure",
          short: "IP67 LED Driver Box",
          gen: "enclosure",
          W: 105, D: 70, fins: 0, finH: 14, finT: 1.5, baseT: 3,
          dies: 1, power: 14, powerPeak: 18,
          mat: "aluminum", air: "natural", rjc: 0.4, encH: 26,
          railV: null,
          copper: null,
          note: "Potted outdoor luminaire driver housing (passive mechanical shell)"
        }
      ]
    }
  ];

  var SPONSORED_PRESETS = [
    {
      id: "sponsor_wakefield_637",
      sponsorName: "Wakefield Thermal",
      sponsorTagline: "Precision extruded aluminum heatsinks for natural & forced convection",
      sponsorUrl: "https://www.wakefieldthermal.com/",
      badge: "SPONSORED",
      sku: "sponsorSlot",
      preset: {
        id: "preset_sponsored_wakefield_637",
        name: "Wakefield 637-Series Reference Heatsink",
        short: "Wakefield 637 Ref",
        gen: "heatsink",
        W: 110, D: 85, fins: 15, finH: 24, finT: 1.5, baseT: 4,
        dies: 1, power: 50, powerPeak: 65,
        mat: "aluminum", air: "natural", rjc: 0.2,
        railV: null,
        copper: null,
        note: "Sponsored component-maker reference profile (Al 6061-T6, natural convection)"
      }
    }
  ];

  function deepClone(obj) {
    return obj == null ? obj : JSON.parse(JSON.stringify(obj));
  }

  function getPackById(id) {
    if (typeof id !== "string" || !id) return null;
    for (var i = 0; i < PACK_CATALOG.length; i++) {
      if (PACK_CATALOG[i].id === id) return PACK_CATALOG[i];
    }
    return null;
  }

  function getAllPackPresets() {
    var out = [];
    for (var i = 0; i < PACK_CATALOG.length; i++) {
      var pack = PACK_CATALOG[i];
      for (var j = 0; j < pack.presets.length; j++) {
        var copy = deepClone(pack.presets[j]);
        copy.packId = pack.id;
        copy.packName = pack.name;
        copy.packSku = pack.sku;
        out.push(copy);
      }
    }
    return out;
  }

  function getSponsoredPreset(index) {
    var idx = index === undefined ? 0 : index;
    if (typeof idx !== "number" || !isFinite(idx) || Math.floor(idx) !== idx) return null;
    if (idx < 0 || idx >= SPONSORED_PRESETS.length) return null;
    return SPONSORED_PRESETS[idx];
  }

  function validatePackJson(packObj) {
    var errors = [];
    if (!packObj || typeof packObj !== "object" || Array.isArray(packObj)) {
      return { valid: false, errors: ["Pack payload must be a JSON object"] };
    }
    if (packObj.schema !== PACK_SCHEMA) {
      errors.push("Invalid or missing schema (expected '" + PACK_SCHEMA + "')");
    }
    if (typeof packObj.id !== "string" || !packObj.id.trim()) {
      errors.push("Pack 'id' must be a non-empty string");
    }
    if (typeof packObj.name !== "string" || !packObj.name.trim()) {
      errors.push("Pack 'name' must be a non-empty string");
    }
    if (!Array.isArray(packObj.presets) || packObj.presets.length === 0) {
      errors.push("Pack 'presets' must be a non-empty array");
    }

    var normalizedPresets = [];
    if (Array.isArray(packObj.presets)) {
      for (var i = 0; i < packObj.presets.length; i++) {
        var p = packObj.presets[i];
        var prefix = "presets[" + i + "]: ";
        if (!p || typeof p !== "object" || Array.isArray(p)) {
          errors.push(prefix + "must be an object");
          continue;
        }
        if (typeof p.name !== "string" || !p.name.trim()) {
          errors.push(prefix + "'name' must be a non-empty string");
        }
        if (p.gen !== undefined && P.GENERATORS.indexOf(p.gen) === -1) {
          errors.push(prefix + "unsupported generator '" + p.gen + "'");
        }
        if (p.mat !== undefined && !P.MATERIALS[p.mat]) {
          errors.push(prefix + "unsupported material '" + p.mat + "'");
        }
        if (p.W !== undefined && (typeof p.W !== "number" || !isFinite(p.W) || p.W <= 0)) {
          errors.push(prefix + "'W' must be a positive number");
        }
        if (p.D !== undefined && (typeof p.D !== "number" || !isFinite(p.D) || p.D <= 0)) {
          errors.push(prefix + "'D' must be a positive number");
        }
        if (Object.prototype.hasOwnProperty.call(p, "copper") && p.copper !== null && (typeof p.copper !== "object" || Array.isArray(p.copper))) {
          errors.push(prefix + "'copper' must be an object or null");
        }
        var cloned = deepClone(p);
        if (!Object.prototype.hasOwnProperty.call(cloned, "copper")) {
          cloned.copper = null;
          cloned.railV = null;
        }
        normalizedPresets.push(cloned);
      }
    }

    if (errors.length > 0) {
      return { valid: false, errors: errors };
    }

    return {
      valid: true,
      errors: [],
      normalized: {
        schema: PACK_SCHEMA,
        id: packObj.id.trim(),
        name: packObj.name.trim(),
        description: typeof packObj.description === "string" ? packObj.description : "",
        version: typeof packObj.version === "string" ? packObj.version : "1.0",
        author: typeof packObj.author === "string" ? packObj.author : "",
        presets: normalizedPresets
      }
    };
  }

  return {
    PACK_SCHEMA: PACK_SCHEMA,
    PACK_CATALOG: PACK_CATALOG,
    SPONSORED_PRESETS: SPONSORED_PRESETS,
    getPackById: getPackById,
    getAllPackPresets: getAllPackPresets,
    getSponsoredPreset: getSponsoredPreset,
    validatePackJson: validatePackJson,
    getPackStripeLink: function (packId) {
      var pack = getPackById(packId);
      if (!pack || !MC || typeof MC.getStripeLink !== "function") return null;
      return MC.getStripeLink(pack.sku);
    }
  };
});
