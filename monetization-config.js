/* =====================================================================
   SolidSay · monetization-config.js
   Centralized Stripe Payment Links, partner/affiliate URLs, external
   contact links, tutorial catalog, and URL builders.

   - 100% client-side, zero dependencies, zero network calls.
   - Loads as a classic <script> (exposes window.SolidSayMonetizationConfig)
     or as a CommonJS module (module.exports) for Node tests.
   - Replace `REPLACE_WITH_*` Stripe Payment Link URLs in STRIPE_LINKS
     to go live without touching app logic or relaxing CSP.
   ===================================================================== */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SolidSayMonetizationConfig = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ------------------------------------------------------------------ */
  /* Centralized Stripe Payment Links (17 SKUs)                         */
  /* ------------------------------------------------------------------ */
  const STRIPE_LINKS = {
    proMonthly: {
      url: "https://buy.stripe.com/REPLACE_WITH_PRO_MONTHLY",
      label: "SolidSay Pro (Monthly)",
      price: "$19/mo",
      cadence: "monthly",
      tier: "pro",
      description: "Offline Pro license: STEP & Batch ZIP export, Pro Preset Packs, full Engineering PDF, unlimited Saved Projects & Comparison Reports.",
      placeholder: true
    },
    proLifetime: {
      url: "https://buy.stripe.com/REPLACE_WITH_PRO_LIFETIME",
      label: "SolidSay Pro (Lifetime)",
      price: "$149",
      cadence: "one-time",
      tier: "pro",
      description: "Perpetual offline Pro license key — pay once, keep forever on your workstation with zero cloud lock-in.",
      placeholder: true
    },
    verifiedReportPack: {
      url: "https://buy.stripe.com/REPLACE_WITH_VERIFIED_REPORT_PACK",
      label: "Verified Report Pack",
      price: "$99",
      cadence: "one-time",
      tier: "verified",
      description: "Single-click engineering PDF regression reports with ThermoBench-5, ElectroBench-3, grid-refinement checks, and SHA-256 verification certificates.",
      placeholder: true
    },
    verifiedAddon: {
      url: "https://buy.stripe.com/REPLACE_WITH_VERIFIED_ADDON",
      label: "SolidSay Verified Add-On",
      price: "$49",
      cadence: "one-time",
      tier: "verified",
      description: "Add calibrated/verified solver certification, derating envelope, and SHA-256 audit certificates to an existing Pro license.",
      placeholder: true
    },
    presetPackGpu: {
      url: "https://buy.stripe.com/REPLACE_WITH_PRESET_PACK_GPU",
      label: "Pro Pack: GPUs & AI Accelerators",
      price: "$29",
      cadence: "one-time",
      tier: "pack",
      description: "High-TDP GPU, chiplet interposer, vapor-chamber, and liquid cold-plate presets validated on the thermal solver.",
      placeholder: true
    },
    presetPackPower: {
      url: "https://buy.stripe.com/REPLACE_WITH_PRESET_PACK_POWER",
      label: "Pro Pack: Power Electronics",
      price: "$29",
      cadence: "one-time",
      tier: "pack",
      description: "SiC/GaN inverter stages, heavy-copper DC-DC converters, and EV charger thermal/IR-drop reference designs.",
      placeholder: true
    },
    presetPackLed: {
      url: "https://buy.stripe.com/REPLACE_WITH_PRESET_PACK_LED",
      label: "Pro Pack: High-Power LED Drivers",
      price: "$29",
      cadence: "one-time",
      tier: "pack",
      description: "MCPCB LED arrays, radial extruded luminaire heatsinks, and constant-current driver enclosure presets.",
      placeholder: true
    },
    marketplaceEnclosures: {
      url: "https://buy.stripe.com/REPLACE_WITH_MARKETPLACE_ENCLOSURES",
      label: "Marketplace: Enclosure Templates",
      price: "$24",
      cadence: "one-time",
      tier: "marketplace",
      description: "Production-ready DIN-rail, IP-rated, and vented electronics enclosure templates with port cutouts.",
      placeholder: true
    },
    marketplaceHeatsinks: {
      url: "https://buy.stripe.com/REPLACE_WITH_MARKETPLACE_HEATSINKS",
      label: "Marketplace: Heatsink Templates",
      price: "$29",
      cadence: "one-time",
      tier: "marketplace",
      description: "Skived copper, pin-fin, and CNC-machined heatsink templates tuned for natural and forced convection.",
      placeholder: true
    },
    marketplaceBoards: {
      url: "https://buy.stripe.com/REPLACE_WITH_MARKETPLACE_BOARDS",
      label: "Marketplace: Board Templates",
      price: "$39",
      cadence: "one-time",
      tier: "marketplace",
      description: "Multi-layer power-integrity and thermal reference board layouts with validated copper stackups.",
      placeholder: true
    },
    team5Seats: {
      url: "https://buy.stripe.com/REPLACE_WITH_TEAM_5_SEATS",
      label: "SolidSay Team (5 Seats)",
      price: "$249/mo",
      cadence: "monthly",
      tier: "team",
      description: "5 offline seats with Pro + Verified features, Private Preset Library, and air-gapped on-prem configuration export.",
      placeholder: true
    },
    enterpriseDeposit: {
      url: "https://buy.stripe.com/REPLACE_WITH_ENTERPRISE_DEPOSIT",
      label: "Enterprise SDK & On-Prem Deposit",
      price: "$2,500",
      cadence: "deposit",
      tier: "enterprise",
      description: "Project kickoff deposit credited toward $15k–$50k/yr Enterprise SDK, private preset library, and air-gapped on-prem deployment.",
      placeholder: true
    },
    eduClassroomPack: {
      url: "https://buy.stripe.com/REPLACE_WITH_EDU_CLASSROOM_PACK",
      label: "Education Classroom Pack (30 Seats)",
      price: "$199/yr",
      cadence: "yearly",
      tier: "education",
      description: "30 offline student seats + electronics thermal & PCB power-integrity lab syllabus and lesson plans.",
      placeholder: true
    },
    eduDepartmentPack: {
      url: "https://buy.stripe.com/REPLACE_WITH_EDU_DEPARTMENT_PACK",
      label: "Education Department Pack (150 Seats)",
      price: "$799/yr",
      cadence: "yearly",
      tier: "education",
      description: "Department-wide offline licensing for EE/ME labs with Verified benchmark suite and custom lab preset packs.",
      placeholder: true
    },
    customWorkDeposit: {
      url: "https://buy.stripe.com/REPLACE_WITH_CUSTOM_WORK_DEPOSIT",
      label: "Custom Engineering Work Deposit",
      price: "$500",
      cadence: "deposit",
      tier: "services",
      description: "Scoping & kickoff deposit for custom thermal/IR-drop solvers, proprietary preset libraries, or CAD/EDA integrations.",
      placeholder: true
    },
    sponsorSlot: {
      url: "https://buy.stripe.com/REPLACE_WITH_SPONSOR_SLOT",
      label: "Sponsored Preset Slot (Monthly)",
      price: "$499/mo",
      cadence: "monthly",
      tier: "sponsor",
      description: "Feature a clearly badged component-maker reference heatsink, TIM, fan, or power module preset inside SolidSay.",
      placeholder: true
    },
    donationOneTime: {
      url: "https://buy.stripe.com/REPLACE_WITH_DONATION_ONE_TIME",
      label: "Support SolidSay (One-Time)",
      price: "$15",
      cadence: "one-time",
      tier: "supporter",
      description: "Back independent, 100% offline open-engineering tooling with a one-time contribution.",
      placeholder: true
    }
  };

  /* ------------------------------------------------------------------ */
  /* Print-on-Demand & Electronic Parts Partner Links                   */
  /* ------------------------------------------------------------------ */
  const PARTNER_LINKS = {
    jlc3dp: {
      name: "JLC3DP",
      baseUrl: "https://jlc3dp.com/3d-printing-quote",
      affiliateParam: "ref",
      affiliateTag: "solidsay",
      note: "Upload your exported .STL or .STEP for SLA, MJF, SLS, or CNC metal fabrication."
    },
    craftcloud: {
      name: "Craftcloud",
      baseUrl: "https://craftcloud3d.com/upload",
      affiliateParam: "utm_source",
      affiliateTag: "solidsay",
      note: "Compare instant multi-vendor 3D printing and CNC metal quotes worldwide."
    },
    digikey: {
      name: "DigiKey",
      baseUrl: "https://www.digikey.com/",
      searchUrl: "https://www.digikey.com/en/products/result?keywords=",
      affiliateParam: "utm_source",
      affiliateTag: "solidsay",
      note: "Authorized distributor for heatsinks, TIMs, fans, and semiconductors."
    },
    lcsc: {
      name: "LCSC",
      baseUrl: "https://www.lcsc.com/",
      searchUrl: "https://www.lcsc.com/search?q=",
      affiliateParam: "utm_source",
      affiliateTag: "solidsay",
      note: "Direct component sourcing with tight JLCPCB assembly integration."
    },
    jlcpcb: {
      name: "JLCPCB",
      baseUrl: "https://cart.jlcpcb.com/quote",
      searchUrl: "https://jlcpcb.com/",
      affiliateParam: "utm_source",
      affiliateTag: "solidsay",
      note: "PCB fabrication for 0.5 oz, 1 oz, and 2 oz heavy-copper stackups."
    },
    pcbway: {
      name: "PCBWay",
      baseUrl: "https://www.pcbway.com/orderonline.aspx",
      searchUrl: "https://www.pcbway.com/",
      affiliateParam: "utm_source",
      affiliateTag: "solidsay",
      note: "Prototype and heavy-copper PCB fabrication plus CNC heatsink machining."
    }
  };

  /* ------------------------------------------------------------------ */
  /* External Links & Contact Addresses                                 */
  /* ------------------------------------------------------------------ */
  const EXTERNAL_LINKS = {
    githubSponsors: "https://github.com/sponsors/Kayers523-alt",
    kofi: "https://ko-fi.com/REPLACE_WITH_SOLIDSAY_KOFI",
    youtubeChannel: "https://www.youtube.com/@REPLACE_WITH_SOLIDSAY_CHANNEL",
    contactEmail: "hello@solidsay.dev",
    creatorEmail: "creators@solidsay.dev",
    eduEmail: "edu@solidsay.dev",
    sponsorEmail: "sponsors@solidsay.dev",
    repoUrl: "https://github.com/Kayers523-alt/solidsay"
  };

  /* ------------------------------------------------------------------ */
  /* Tutorials & YouTube Walkthroughs (linked to real FAMOUS_BOARDS)    */
  /* ------------------------------------------------------------------ */
  const TUTORIALS = [
    {
      id: "tut-pi5-cooling",
      title: "Raspberry Pi 5 Heatsink & TIM Sizing from Scratch",
      duration: "8 min",
      level: "Beginner",
      summary: "Compare passive extruded fins vs. forced airflow and TIM upgrades on a 12 W Raspberry Pi 5 thermal budget.",
      youtubeUrl: "https://www.youtube.com/watch?v=REPLACE_WITH_PI5_TUTORIAL",
      presetKey: "pi5",
      tags: ["heatsink", "TIM", "natural-convection"]
    },
    {
      id: "tut-esp32-enclosure",
      title: "Printable ESP32-S3 Enclosure with Venting & Port Cutouts",
      duration: "10 min",
      level: "Beginner",
      summary: "Generate a watertight 3D-printable enclosure, verify internal temperature rise, and export ready for JLC3DP or Craftcloud.",
      youtubeUrl: "https://www.youtube.com/watch?v=REPLACE_WITH_ESP32_TUTORIAL",
      presetKey: "esp32",
      tags: ["enclosure", "3d-print", "STL"]
    },
    {
      id: "tut-orin-forced-air",
      title: "NVIDIA Orin Nano 25 W Thermal Budget & Fan Tradeoffs",
      duration: "12 min",
      level: "Intermediate",
      summary: "Evaluate fin pitch, base thickness, and forced convection h-values to keep junction temperature under 85 °C.",
      youtubeUrl: "https://www.youtube.com/watch?v=REPLACE_WITH_ORIN_TUTORIAL",
      presetKey: "orin",
      tags: ["heatsink", "forced-air", "embedded-ai"]
    },
    {
      id: "tut-mi300x-chiplet",
      title: "750 W Multi-Die Chiplet Spreading Resistance Analysis",
      duration: "15 min",
      level: "Advanced",
      summary: "Model copper vs. aluminum base spreading across multi-die chiplets and export a Verified engineering PDF.",
      youtubeUrl: "https://www.youtube.com/watch?v=REPLACE_WITH_MI300X_TUTORIAL",
      presetKey: "mi300x",
      tags: ["chiplet", "copper", "high-tdp"]
    },
    {
      id: "tut-nema17-bracket",
      title: "Structural NEMA-17 Stepper Mount & STEP CAD Export",
      duration: "7 min",
      level: "Beginner",
      summary: "Parametrically size a stepper motor bracket, check conduction heat sinking, and export AP214 STEP for FreeCAD/SolidWorks.",
      youtubeUrl: "https://www.youtube.com/watch?v=REPLACE_WITH_NEMA17_TUTORIAL",
      presetKey: "nema17",
      tags: ["bracket", "STEP", "mechanical"]
    },
    {
      id: "tut-eth-gateway-pcb",
      title: "6-Layer Industrial Ethernet Gateway: Copper Weight & IR Drop",
      duration: "14 min",
      level: "Intermediate",
      summary: "Sweep 0.5 oz, 1 oz, and 2 oz copper planes to eliminate rail voltage sag and hot spots on a 6-layer PCB.",
      youtubeUrl: "https://www.youtube.com/watch?v=REPLACE_WITH_ETH_GATEWAY_TUTORIAL",
      presetKey: "preset_eth_gateway",
      tags: ["pcb", "ir-drop", "copper-weight"]
    },
    {
      id: "tut-robot-joint-foc",
      title: "Hollow-Shaft Robot Joint FOC: Continuous vs. Peak 65 W Bursts",
      duration: "16 min",
      level: "Advanced",
      summary: "Analyze annular PCB thermal resistance and high-current MOSFET busbars under peak torque transients.",
      youtubeUrl: "https://www.youtube.com/watch?v=REPLACE_WITH_FOC_TUTORIAL",
      presetKey: "preset_robot_joint_foc",
      tags: ["pcb", "robotics", "power-electronics"]
    },
    {
      id: "tut-drone-fc-esc",
      title: "30.5 mm Drone FC + 4-in-1 ESC: 110 W Peak IR-Drop Audit",
      duration: "13 min",
      level: "Advanced",
      summary: "Run DC power-integrity checks and grid-refinement verification on a compact high-current drone stack.",
      youtubeUrl: "https://www.youtube.com/watch?v=REPLACE_WITH_DRONE_ESC_TUTORIAL",
      presetKey: "preset_drone_fc_305",
      tags: ["pcb", "drone", "verified"]
    }
  ];

  /* ------------------------------------------------------------------ */
  /* Marketplace Revenue Split & Air-Gap Default                        */
  /* ------------------------------------------------------------------ */
  const CREATOR_REVENUE_SPLIT = {
    creatorPct: 75,
    platformPct: 25
  };

  const AIRGAP_DEFAULT = false;

  /* ------------------------------------------------------------------ */
  /* Helpers                                                            */
  /* ------------------------------------------------------------------ */
  function round1(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 10) / 10;
  }

  function isPlaceholderUrl(url) {
    if (typeof url !== "string") return true;
    const trimmed = url.trim();
    if (!trimmed) return true;
    if (!/^(https?:\/\/|mailto:)/i.test(trimmed)) return true;
    return /REPLACE_WITH_|example\.com|placeholder/i.test(trimmed);
  }

  function getStripeLink(skuKey) {
    if (typeof skuKey !== "string" || !Object.prototype.hasOwnProperty.call(STRIPE_LINKS, skuKey)) {
      return null;
    }
    const entry = STRIPE_LINKS[skuKey];
    return {
      url: entry.url,
      label: entry.label,
      price: entry.price,
      cadence: entry.cadence,
      tier: entry.tier,
      description: entry.description,
      isPlaceholder: isPlaceholderUrl(entry.url)
    };
  }

  function posFinite(val, fallback) {
    const n = Number(val);
    return (Number.isFinite(n) && n > 0) ? n : fallback;
  }

  function computeDesignDimensionsMm(design) {
    const d = (design && typeof design === "object") ? design : {};
    const W = round1(posFinite(d.W, 85));
    const D = round1(posFinite(d.D, 56));
    const gen = typeof d.gen === "string" ? d.gen : "heatsink";
    let rawH;
    if (gen === "enclosure") {
      const encH = posFinite(d.encH, 0);
      const finH = posFinite(d.finH, 0);
      rawH = encH > 0 ? encH : Math.max(14, finH + 8);
    } else if (gen === "pcb") {
      rawH = d.pcb ? posFinite(d.pcb.boardT, 1.6) : 1.6;
    } else {
      const baseT = posFinite(d.baseT, 3);
      const finH = posFinite(d.finH, 0);
      rawH = baseT + finH;
    }
    return { W: W, D: D, H: round1(rawH) };
  }

  function materialRecommendation(mat, gen) {
    if (mat === "aluminum") {
      return "Recommended process: CNC machining or SLM 3D printing in Al 6061-T6 / AlSi10Mg.";
    }
    if (mat === "copper") {
      return "Recommended process: CNC machining, skiving, or DMLS in Copper C110.";
    }
    if (gen === "pcb") {
      return "Recommended process: FR4 PCB fabrication (or SLA/MJF carrier fixture).";
    }
    return "Recommended process: SLA resin, MJF Nylon PA12, or FDM PETG/PLA.";
  }

  function appendQueryParams(baseUrl, params) {
    const sep = baseUrl.indexOf("?") === -1 ? "?" : "&";
    const pairs = [];
    Object.keys(params).forEach(function (k) {
      if (params[k] !== undefined && params[k] !== null && params[k] !== "") {
        pairs.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(params[k])));
      }
    });
    return pairs.length ? baseUrl + sep + pairs.join("&") : baseUrl;
  }

  function buildPrintServiceUrl(service, design) {
    if (service !== "jlc3dp" && service !== "craftcloud") {
      throw new Error("Unsupported print service: " + String(service) + " (expected \"jlc3dp\" or \"craftcloud\")");
    }
    const partner = PARTNER_LINKS[service];
    const d = (design && typeof design === "object") ? design : {};
    const gen = typeof d.gen === "string" ? d.gen : "heatsink";
    const mat = typeof d.mat === "string" ? d.mat : "aluminum";
    const dimensionsMm = computeDesignDimensionsMm(d);

    const params = {
      w: dimensionsMm.W,
      d: dimensionsMm.D,
      h: dimensionsMm.H,
      mat: mat,
      gen: gen
    };
    if (partner.affiliateParam && partner.affiliateTag) {
      params[partner.affiliateParam] = partner.affiliateTag;
    }

    const url = appendQueryParams(partner.baseUrl, params);
    const note = partner.note + " " + materialRecommendation(mat, gen) +
      " Envelope: " + dimensionsMm.W + " × " + dimensionsMm.D + " × " + dimensionsMm.H + " mm.";

    return {
      service: service,
      label: "Print with " + partner.name,
      url: url,
      note: note,
      dimensionsMm: dimensionsMm
    };
  }

  function buildPartAffiliateUrl(part) {
    if (!part || typeof part !== "object") return null;

    const mfr = typeof part.mfr === "string" ? part.mfr : "";
    const mpn = typeof part.mpn === "string" ? part.mpn : "";
    const name = part.name || part.desc || ((mfr + " " + mpn).trim()) || "Component";
    const priceUSD = (typeof part.priceUSD === "number" && Number.isFinite(part.priceUSD)) ? part.priceUSD : 0;

    const distObj = (part.distributor && typeof part.distributor === "object") ? part.distributor : null;
    const rawDistName = distObj && typeof distObj.name === "string" ? distObj.name : null;
    let query = distObj && typeof distObj.query === "string" && distObj.query.trim()
      ? distObj.query.trim()
      : (mfr && mpn && mpn !== "(none)" && mfr !== "—" ? (mfr + " " + mpn).trim() : (part.desc || name));

    let distributorLabel;
    let url;

    if (rawDistName === "DigiKey") {
      distributorLabel = "DigiKey";
      url = PARTNER_LINKS.digikey.searchUrl + encodeURIComponent(query);
      if (PARTNER_LINKS.digikey.affiliateParam && PARTNER_LINKS.digikey.affiliateTag) {
        url = appendQueryParams(url, { [PARTNER_LINKS.digikey.affiliateParam]: PARTNER_LINKS.digikey.affiliateTag });
      }
    } else if (rawDistName === "LCSC") {
      distributorLabel = "LCSC";
      url = PARTNER_LINKS.lcsc.searchUrl + encodeURIComponent(query);
      if (PARTNER_LINKS.lcsc.affiliateParam && PARTNER_LINKS.lcsc.affiliateTag) {
        url = appendQueryParams(url, { [PARTNER_LINKS.lcsc.affiliateParam]: PARTNER_LINKS.lcsc.affiliateTag });
      }
    } else if (rawDistName === "JLCPCB / PCBWay") {
      distributorLabel = "JLCPCB / PCBWay";
      url = appendQueryParams(PARTNER_LINKS.jlcpcb.baseUrl, {
        q: query,
        [PARTNER_LINKS.jlcpcb.affiliateParam]: PARTNER_LINKS.jlcpcb.affiliateTag
      });
    } else if (rawDistName === "Retail") {
      distributorLabel = "Retail (DigiKey Search)";
      url = PARTNER_LINKS.digikey.searchUrl + encodeURIComponent(query);
      if (PARTNER_LINKS.digikey.affiliateParam && PARTNER_LINKS.digikey.affiliateTag) {
        url = appendQueryParams(url, { [PARTNER_LINKS.digikey.affiliateParam]: PARTNER_LINKS.digikey.affiliateTag });
      }
    } else if (part.kind === "heatsink") {
      distributorLabel = "JLC3DP (CNC)";
      url = appendQueryParams(PARTNER_LINKS.jlc3dp.baseUrl, {
        part: mpn || query,
        [PARTNER_LINKS.jlc3dp.affiliateParam]: PARTNER_LINKS.jlc3dp.affiliateTag
      });
    } else {
      distributorLabel = "DigiKey";
      if (!query || query === "(none)" || query === "—") {
        query = "thermal interface material";
      }
      url = PARTNER_LINKS.digikey.searchUrl + encodeURIComponent(query);
      if (PARTNER_LINKS.digikey.affiliateParam && PARTNER_LINKS.digikey.affiliateTag) {
        url = appendQueryParams(url, { [PARTNER_LINKS.digikey.affiliateParam]: PARTNER_LINKS.digikey.affiliateTag });
      }
    }

    return {
      name: name,
      mfr: mfr,
      mpn: mpn,
      distributor: distributorLabel,
      priceUSD: priceUSD,
      url: url
    };
  }

  function buildMailtoUrl(emailKey, subject, body) {
    let address = EXTERNAL_LINKS.contactEmail;
    if (typeof emailKey === "string" && emailKey.trim()) {
      const key = emailKey.trim();
      if (Object.prototype.hasOwnProperty.call(EXTERNAL_LINKS, key) &&
          typeof EXTERNAL_LINKS[key] === "string" &&
          EXTERNAL_LINKS[key].indexOf("@") !== -1) {
        address = EXTERNAL_LINKS[key];
      } else if (/^[^\s@?#]+@[^\s@?#]+$/.test(key)) {
        address = key;
      }
    }

    const params = [];
    if (typeof subject === "string" && subject.length > 0) {
      params.push("subject=" + encodeURIComponent(subject));
    }
    if (typeof body === "string" && body.length > 0) {
      params.push("body=" + encodeURIComponent(body));
    }
    return "mailto:" + address + (params.length ? "?" + params.join("&") : "");
  }

  return {
    STRIPE_LINKS: STRIPE_LINKS,
    PARTNER_LINKS: PARTNER_LINKS,
    EXTERNAL_LINKS: EXTERNAL_LINKS,
    TUTORIALS: TUTORIALS,
    CREATOR_REVENUE_SPLIT: CREATOR_REVENUE_SPLIT,
    AIRGAP_DEFAULT: AIRGAP_DEFAULT,
    isPlaceholderUrl: isPlaceholderUrl,
    getStripeLink: getStripeLink,
    buildPrintServiceUrl: buildPrintServiceUrl,
    buildPartAffiliateUrl: buildPartAffiliateUrl,
    buildMailtoUrl: buildMailtoUrl
  };
});
