/* SolidSay — Team & Enterprise Private Preset Library & Air-Gap On-Prem Config (v1.0.0)
 * Offline private preset library with lock enforcement, JSON import/export,
 * and zero-egress on-prem deployment config generator.
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    var lic = null, pp = null;
    try { lic = require("./license.js"); } catch (_) { lic = null; }
    try { pp = require("./preset-packs.js"); } catch (_) { pp = null; }
    module.exports = factory(require("./presets.js"), lic, pp);
  } else {
    root.SolidSayEnterprise = factory(
      root.SolidSayPresets,
      root.SolidSayLicense || null,
      root.SolidSayPresetPacks || null
    );
  }
})(typeof self !== "undefined" ? self : this, function (P, L, PP) {
  "use strict";
  if (!P) throw new Error("enterprise.js needs presets.js loaded first");

  var PRIVATE_LIB_KEY = "solidsay_private_library_v1";
  var PRIVATE_LIB_SCHEMA = "SolidSay-PrivateLibrary-v1";
  var ONPREM_SCHEMA = "SolidSay-OnPrem-v1";

  var OFFLINE_BUNDLE_MANIFEST = [
    "index.html",
    "monetization.html",
    "app.js",
    "presets.js",
    "thermal-solver.js",
    "electrical-solver.js",
    "exporters.js",
    "monetization-config.js",
    "license.js",
    "preset-packs.js",
    "marketplace.js",
    "projects.js",
    "verified.js",
    "enterprise.js",
    "vendor/three.r128.min.js",
    "vendor/jspdf.umd.min.js"
  ];

  var STRICT_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; form-action 'self'; object-src 'none'; base-uri 'self'";

  function resolveStorage(storage) {
    if (storage && typeof storage.getItem === "function" && typeof storage.setItem === "function") {
      return storage;
    }
    try {
      if (typeof globalThis !== "undefined" && globalThis.localStorage) {
        return globalThis.localStorage;
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  function deepClone(obj) {
    return obj == null ? obj : JSON.parse(JSON.stringify(obj));
  }

  function defaultLibrary() {
    return { org: "", locked: false, presets: [] };
  }

  function getPrivateLibrary(storage) {
    var st = resolveStorage(storage);
    if (!st) return defaultLibrary();
    try {
      var raw = st.getItem(PRIVATE_LIB_KEY);
      if (!raw) return defaultLibrary();
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return defaultLibrary();
      return {
        org: typeof parsed.org === "string" ? parsed.org : "",
        locked: Boolean(parsed.locked),
        presets: Array.isArray(parsed.presets) ? parsed.presets : []
      };
    } catch (_) {
      return defaultLibrary();
    }
  }

  function writeLibrary(lib, storage) {
    var st = resolveStorage(storage);
    if (!st) return false;
    try {
      st.setItem(PRIVATE_LIB_KEY, JSON.stringify(lib));
      return true;
    } catch (_) {
      return false;
    }
  }

  function normalizePrivatePreset(preset) {
    if (!preset || typeof preset !== "object" || Array.isArray(preset)) {
      return { ok: false, error: "Preset must be an object" };
    }
    var name = typeof preset.name === "string" && preset.name.trim() ? preset.name.trim() : "";
    var id = typeof preset.id === "string" && preset.id.trim() ? preset.id.trim() : "";
    if (!name && !id) {
      return { ok: false, error: "Preset must have a non-empty 'name' or 'id'" };
    }
    if (preset.gen !== undefined && P.GENERATORS.indexOf(preset.gen) === -1) {
      return { ok: false, error: "Unsupported generator '" + preset.gen + "'" };
    }
    if (preset.mat !== undefined && !P.MATERIALS[preset.mat]) {
      return { ok: false, error: "Unsupported material '" + preset.mat + "'" };
    }
    var copy = deepClone(preset);
    copy.id = id || ("priv_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6));
    copy.name = name || copy.id;
    if (!Object.prototype.hasOwnProperty.call(copy, "copper")) {
      copy.copper = null;
      copy.railV = null;
    }
    // Validate design sanitization cleanly
    P.designFromPreset(copy);
    return { ok: true, preset: copy };
  }

  function addPrivatePreset(preset, opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    var lib = getPrivateLibrary(options.storage);
    if (lib.locked) {
      return { ok: false, error: "Private library is locked" };
    }
    var norm = normalizePrivatePreset(preset);
    if (!norm.ok) {
      return { ok: false, error: norm.error };
    }
    if (typeof options.org === "string" && options.org.trim()) {
      lib.org = options.org.trim();
    }
    var idx = -1;
    for (var i = 0; i < lib.presets.length; i++) {
      if (lib.presets[i] && lib.presets[i].id === norm.preset.id) {
        idx = i;
        break;
      }
    }
    if (idx >= 0) {
      lib.presets[idx] = norm.preset;
    } else {
      lib.presets.push(norm.preset);
    }
    if (!writeLibrary(lib, options.storage)) {
      return { ok: false, error: "Unable to persist private library to storage" };
    }
    return { ok: true, library: deepClone(lib) };
  }

  function removePrivatePreset(id, opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    var storage = options.storage || (options.getItem ? options : undefined);
    var lib = getPrivateLibrary(storage);
    if (lib.locked) {
      return { ok: false, error: "Private library is locked" };
    }
    if (typeof id !== "string" || !id) {
      return { ok: false, error: "Preset id is required" };
    }
    var next = lib.presets.filter(function (p) { return p && p.id !== id; });
    if (next.length === lib.presets.length) {
      return { ok: false, error: "Preset not found: " + id };
    }
    lib.presets = next;
    if (!writeLibrary(lib, storage)) {
      return { ok: false, error: "Unable to persist private library to storage" };
    }
    return { ok: true, library: deepClone(lib) };
  }

  function setLibraryLocked(locked, storage) {
    var lib = getPrivateLibrary(storage);
    lib.locked = Boolean(locked);
    writeLibrary(lib, storage);
    return { ok: true, library: deepClone(lib) };
  }

  function importPrivateLibraryJson(jsonStr, opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    var storage = options.storage || (options.getItem ? options : undefined);
    var lib = getPrivateLibrary(storage);
    if (lib.locked) {
      return { ok: false, error: "Private library is locked" };
    }
    if (typeof jsonStr !== "string" || !jsonStr.trim()) {
      return { ok: false, error: "Library JSON string is empty" };
    }
    var parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (err) {
      return { ok: false, error: "Invalid JSON: " + (err && err.message ? err.message : String(err)) };
    }

    var incomingPresets = null;
    var incomingOrg = "";
    if (Array.isArray(parsed)) {
      incomingPresets = parsed;
    } else if (parsed && typeof parsed === "object") {
      if (parsed.schema === "SolidSay-Pack-v1" && PP && typeof PP.validatePackJson === "function") {
        var check = PP.validatePackJson(parsed);
        if (!check.valid) {
          return { ok: false, error: "Invalid SolidSay-Pack-v1 payload: " + check.errors.join("; ") };
        }
        incomingPresets = check.normalized.presets;
        incomingOrg = parsed.author || "";
      } else if (Array.isArray(parsed.presets)) {
        incomingPresets = parsed.presets;
        incomingOrg = typeof parsed.org === "string" ? parsed.org : "";
      }
    }

    if (!Array.isArray(incomingPresets) || incomingPresets.length === 0) {
      return { ok: false, error: "No presets found in library JSON" };
    }

    var normalizedList = [];
    for (var i = 0; i < incomingPresets.length; i++) {
      var res = normalizePrivatePreset(incomingPresets[i]);
      if (!res.ok) {
        return { ok: false, error: "presets[" + i + "]: " + res.error };
      }
      normalizedList.push(res.preset);
    }

    if (typeof options.org === "string" && options.org.trim()) {
      lib.org = options.org.trim();
    } else if (incomingOrg) {
      lib.org = incomingOrg;
    }

    var count = 0;
    for (var j = 0; j < normalizedList.length; j++) {
      var item = normalizedList[j];
      var existingIdx = -1;
      for (var k = 0; k < lib.presets.length; k++) {
        if (lib.presets[k] && lib.presets[k].id === item.id) {
          existingIdx = k;
          break;
        }
      }
      if (existingIdx >= 0) {
        lib.presets[existingIdx] = item;
      } else {
        lib.presets.push(item);
      }
      count++;
    }

    if (!writeLibrary(lib, storage)) {
      return { ok: false, error: "Unable to persist private library to storage" };
    }
    return { ok: true, count: count, library: deepClone(lib) };
  }

  function exportPrivateLibraryJson(storage) {
    var lib = getPrivateLibrary(storage);
    return JSON.stringify({
      schema: PRIVATE_LIB_SCHEMA,
      exportedAt: new Date().toISOString(),
      org: lib.org,
      locked: lib.locked,
      presets: lib.presets
    }, null, 2);
  }

  function fallbackEntitlements(raw) {
    var tier = raw && typeof raw.tier === "string" ? raw.tier : "free";
    var isEnterprise = tier === "enterprise";
    var isTeam = tier === "team" || isEnterprise;
    var isPro = tier === "pro" || isTeam || tier === "education";
    return {
      tier: tier,
      active: isPro,
      isPro: isPro,
      isVerified: isTeam || Boolean(raw && raw.verified),
      isTeam: isTeam,
      isEnterprise: isEnterprise,
      isEducation: tier === "education",
      isDemo: Boolean(raw && raw.demo),
      seats: (raw && typeof raw.seats === "number" && raw.seats >= 1) ? Math.floor(raw.seats) : (isEnterprise ? 25 : (isTeam ? 5 : 1)),
      org: (raw && typeof raw.org === "string") ? raw.org : "",
      packs: (raw && Array.isArray(raw.packs)) ? raw.packs.slice() : [],
      features: {
        stepExport: isPro,
        batchExport: isPro,
        proPresetPacks: isPro,
        fullEngineeringPdf: isPro,
        comparisonReports: isPro,
        unlimitedProjects: isPro,
        verifiedSuite: isTeam || Boolean(raw && raw.verified),
        privatePresetLibrary: isTeam,
        onPremConfig: isTeam,
        marketplaceImport: isPro
      }
    };
  }

  function generateOnPremConfig(licensePayload, opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    var raw = (licensePayload && typeof licensePayload === "object")
      ? (licensePayload.payload && typeof licensePayload.payload === "object" ? licensePayload.payload : licensePayload)
      : null;

    var ent = (L && typeof L.getEntitlements === "function")
      ? L.getEntitlements(raw)
      : fallbackEntitlements(raw);

    var lib = getPrivateLibrary(options.storage);
    var airgapMode = options.airgapMode !== undefined ? Boolean(options.airgapMode) : true;

    var config = {
      schema: ONPREM_SCHEMA,
      generatedAt: typeof options.generatedAt === "string" ? options.generatedAt : new Date().toISOString(),
      org: (typeof options.org === "string" && options.org.trim()) ? options.org.trim() : (ent.org || (raw && typeof raw.org === "string" ? raw.org : "")),
      tier: ent.tier,
      licensed: Boolean(ent.active),
      demo: Boolean(ent.isDemo),
      seats: ent.seats,
      licenseId: (raw && typeof raw.id === "string") ? raw.id : null,
      email: (raw && typeof raw.email === "string") ? raw.email : null,
      packs: Array.isArray(ent.packs) ? ent.packs.slice() : [],
      features: deepClone(ent.features),
      airgapMode: airgapMode,
      telemetry: false,
      externalLinksDisabled: airgapMode,
      cspPolicy: STRICT_CSP,
      offlineBundleManifest: OFFLINE_BUNDLE_MANIFEST.slice(),
      privateLibraryPolicy: {
        storageKey: PRIVATE_LIB_KEY,
        locked: lib.locked,
        presetCount: lib.presets.length
      }
    };

    return {
      filename: "solidsay-onprem-config.json",
      json: JSON.stringify(config, null, 2),
      config: config
    };
  }

  return {
    PRIVATE_LIB_KEY: PRIVATE_LIB_KEY,
    PRIVATE_LIB_SCHEMA: PRIVATE_LIB_SCHEMA,
    ONPREM_SCHEMA: ONPREM_SCHEMA,
    OFFLINE_BUNDLE_MANIFEST: OFFLINE_BUNDLE_MANIFEST,
    getPrivateLibrary: getPrivateLibrary,
    addPrivatePreset: addPrivatePreset,
    removePrivatePreset: removePrivatePreset,
    setLibraryLocked: setLibraryLocked,
    importPrivateLibraryJson: importPrivateLibraryJson,
    exportPrivateLibraryJson: exportPrivateLibraryJson,
    generateOnPremConfig: generateOnPremConfig
  };
});
