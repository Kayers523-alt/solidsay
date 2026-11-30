/* SolidSay — Saved Projects CRUD & Comparison Report Engine (v1.0.0)
 * Offline localStorage persistence (3-project Free limit, unlimited Pro),
 * .solidsay-project.json import/export, and side-by-side thermal / electrical /
 * geometry / BOM comparison with CSV, JSON, and PDF-ready output.
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory(
      require("./presets.js"),
      require("./thermal-solver.js"),
      require("./electrical-solver.js")
    );
  } else {
    root.SolidSayProjects = factory(
      root.SolidSayPresets,
      root.SolidSayThermal,
      root.SolidSayElectrical
    );
  }
})(typeof self !== "undefined" ? self : this, function (P, T, EL) {
  "use strict";
  if (!P) throw new Error("projects.js needs presets.js loaded first");
  if (!T) throw new Error("projects.js needs thermal-solver.js loaded first");
  if (!EL) throw new Error("projects.js needs electrical-solver.js loaded first");

  var STORAGE_KEY = "solidsay_projects_v1";
  var PROJECT_SCHEMA = "SolidSay-Project-v1";
  var FREE_LIMIT = 3;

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

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function round3(n) {
    return Math.round(n * 1000) / 1000;
  }

  function makeId() {
    return "proj_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  }

  function listProjects(storage) {
    var st = resolveStorage(storage);
    if (!st) return [];
    try {
      var raw = st.getItem(STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function writeProjects(projects, storage) {
    var st = resolveStorage(storage);
    if (!st) return false;
    try {
      st.setItem(STORAGE_KEY, JSON.stringify(projects));
      return true;
    } catch (_) {
      return false;
    }
  }

  function saveProject(projectInput, opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    if (!projectInput || typeof projectInput !== "object" || Array.isArray(projectInput)) {
      return { ok: false, error: "Project input must be an object" };
    }
    var rawDesign = projectInput.design || (projectInput.preset ? P.designFromPreset(projectInput.preset) : null);
    if (!rawDesign || typeof rawDesign !== "object") {
      return { ok: false, error: "Project 'design' object is required" };
    }

    var sanitized = P.sanitizeDesign(rawDesign).design;
    var projects = listProjects(options.storage);
    var id = (typeof projectInput.id === "string" && projectInput.id.trim()) ? projectInput.id.trim() : makeId();
    var existingIdx = -1;
    for (var i = 0; i < projects.length; i++) {
      if (projects[i] && projects[i].id === id) {
        existingIdx = i;
        break;
      }
    }

    var maxProjects = options.maxProjects === undefined ? FREE_LIMIT : options.maxProjects;
    if (maxProjects === null) maxProjects = Infinity;
    if (existingIdx === -1 && typeof maxProjects === "number" && isFinite(maxProjects) && projects.length >= maxProjects) {
      return {
        ok: false,
        limitReached: true,
        error: "Saved project limit (" + maxProjects + ") reached. Upgrade to SolidSay Pro for unlimited projects."
      };
    }

    var now = new Date().toISOString();
    var name = (typeof projectInput.name === "string" && projectInput.name.trim())
      ? projectInput.name.trim()
      : (sanitized.presetName || (sanitized.gen + " " + sanitized.W + "x" + sanitized.D + "mm"));

    var project = {
      id: id,
      name: name,
      notes: typeof projectInput.notes === "string" ? projectInput.notes : "",
      createdAt: existingIdx >= 0 && projects[existingIdx].createdAt ? projects[existingIdx].createdAt : now,
      updatedAt: now,
      design: deepClone(sanitized)
    };

    if (existingIdx >= 0) {
      projects[existingIdx] = project;
    } else {
      projects.push(project);
    }

    if (!writeProjects(projects, options.storage)) {
      return { ok: false, error: "Unable to persist project to storage" };
    }

    return { ok: true, project: deepClone(project) };
  }

  function getProject(id, storage) {
    if (typeof id !== "string" || !id) return null;
    var projects = listProjects(storage);
    for (var i = 0; i < projects.length; i++) {
      if (projects[i] && projects[i].id === id) {
        return deepClone(projects[i]);
      }
    }
    return null;
  }

  function deleteProject(id, storage) {
    if (typeof id !== "string" || !id) return false;
    var projects = listProjects(storage);
    var next = projects.filter(function (p) { return p && p.id !== id; });
    if (next.length === projects.length) return false;
    return writeProjects(next, storage);
  }

  function exportProjectJson(project) {
    if (!project || typeof project !== "object") {
      throw new Error("Project object is required for export");
    }
    var rawDesign = project.design || (project.preset ? P.designFromPreset(project.preset) : null);
    if (!rawDesign) {
      throw new Error("Project design is required for export");
    }
    var payload = {
      schema: PROJECT_SCHEMA,
      exportedAt: new Date().toISOString(),
      project: {
        id: project.id || makeId(),
        name: project.name || rawDesign.presetName || "Untitled Project",
        notes: typeof project.notes === "string" ? project.notes : "",
        createdAt: project.createdAt || new Date().toISOString(),
        updatedAt: project.updatedAt || new Date().toISOString(),
        design: P.sanitizeDesign(rawDesign).design
      }
    };
    return JSON.stringify(payload, null, 2);
  }

  function importProjectJson(jsonStr) {
    if (typeof jsonStr !== "string" || !jsonStr.trim()) {
      return { ok: false, error: "Project JSON string is empty" };
    }
    var parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (err) {
      return { ok: false, error: "Invalid JSON: " + (err && err.message ? err.message : String(err)) };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "Project payload must be a JSON object" };
    }

    var src = parsed;
    if (parsed.schema !== undefined) {
      if (parsed.schema !== PROJECT_SCHEMA) {
        return { ok: false, error: "Unsupported project schema '" + parsed.schema + "'" };
      }
      if (!parsed.project || typeof parsed.project !== "object") {
        return { ok: false, error: "Missing 'project' object in payload" };
      }
      src = parsed.project;
    }

    if (!src.design || typeof src.design !== "object" || Array.isArray(src.design)) {
      return { ok: false, error: "Project is missing a valid 'design' object" };
    }

    var sanitized = P.sanitizeDesign(src.design).design;
    var now = new Date().toISOString();
    var project = {
      id: typeof src.id === "string" && src.id.trim() ? src.id.trim() : makeId(),
      name: typeof src.name === "string" && src.name.trim()
        ? src.name.trim()
        : (sanitized.presetName || (sanitized.gen + " " + sanitized.W + "x" + sanitized.D + "mm")),
      notes: typeof src.notes === "string" ? src.notes : "",
      createdAt: typeof src.createdAt === "string" ? src.createdAt : now,
      updatedAt: now,
      design: sanitized
    };
    return { ok: true, project: project };
  }

  function compareProjects(entries) {
    var list = Array.isArray(entries) ? entries : [];
    var rows = [];

    for (var i = 0; i < list.length; i++) {
      var entry = list[i] || {};
      var d;
      if (entry.design && typeof entry.design === "object") {
        d = P.sanitizeDesign(entry.design).design;
      } else if (entry.preset && typeof entry.preset === "object") {
        d = P.designFromPreset(entry.preset);
      } else {
        d = P.sanitizeDesign(entry).design;
      }

      var name = (typeof entry.name === "string" && entry.name.trim())
        ? entry.name.trim()
        : (d.presetName || ("Variant " + (i + 1)));

      var mesh = P.buildDesignMesh(d);
      var mr = P.massReport(mesh);
      var primaryMassG = (d.mat === "fr4" || d.gen === "pcb")
        ? mr.massFdmG
        : (mr.massMetalG > 0 ? mr.massMetalG : mr.massFdmG);
      var massG = round2(primaryMassG);
      var bom = P.estimateBomUSD(d);
      var bomUSD = round2(bom.totalUSD);

      var tr = T.solveThermal(d);
      var overTjLimit = tr.peak > T.TJ_MODEL_LIMIT_C;
      var peakTj = round2(tr.peak);
      var peakTjDisplay = T.formatPeakTjShort(tr.peak);
      var peakTjFullDisplay = T.formatPeakTj(tr.peak);
      var thetaJA = round3(tr.thetaJA);

      var er = EL.solveElectrical(d, tr);
      var hasCopper = Boolean(er && er.hasPowerDelivery);
      var irDropMv = null;
      var irDropPct = null;
      var irDropDisplay = "N/A";
      var currentDensityAmm2 = null;

      if (hasCopper) {
        if (er.overModelLimit || er.worstIrDropPct > 100) {
          irDropMv = null;
          irDropPct = round2(er.worstIrDropPct);
          irDropDisplay = ">rail (>100%)";
          currentDensityAmm2 = round2(er.worstCurrentDensityAmm2);
        } else {
          irDropMv = round2(er.worstIrDropMv);
          irDropPct = round2(er.worstIrDropPct);
          irDropDisplay = er.worstIrDropMv.toFixed(1) + " mV";
          currentDensityAmm2 = round2(er.worstCurrentDensityAmm2);
        }
      }

      rows.push({
        id: entry.id || ("row_" + i),
        name: name,
        isBaseline: i === 0,
        geometry: {
          gen: d.gen,
          W: d.W,
          D: d.D,
          fins: d.fins,
          finH: d.finH,
          mat: d.mat,
          air: d.air,
          power: d.power
        },
        massG: massG,
        massReport: mr,
        bomUSD: bomUSD,
        peakTj: peakTj,
        peakTjDisplay: peakTjDisplay,
        peakTjFullDisplay: peakTjFullDisplay,
        overTjLimit: overTjLimit,
        thetaJA: thetaJA,
        thermalConverged: tr.converged,
        hasCopper: hasCopper,
        hasPowerDelivery: hasCopper,
        irDropMv: irDropMv,
        irDropPct: irDropPct,
        irDropDisplay: irDropDisplay,
        currentDensityAmm2: currentDensityAmm2,
        electrical: {
          hasPowerDelivery: hasCopper,
          status: er.status,
          worstIrDropMv: irDropMv,
          worstIrDropShort: irDropDisplay,
          worstCurrentDensityAmm2: currentDensityAmm2
        },
        deltaTjC: 0,
        deltaMassG: 0,
        deltaBomUSD: 0,
        deltaIrDropMv: 0,
        deltas: {
          peakTjC: 0,
          thetaJA: 0,
          massG: 0,
          bomUSD: 0,
          irDropMv: 0
        }
      });
    }

    var base = rows[0] || null;
    for (var j = 1; j < rows.length; j++) {
      var r = rows[j];
      var dTj = (r.overTjLimit || base.overTjLimit) ? null : round2(r.peakTj - base.peakTj);
      var dTheta = round3(r.thetaJA - base.thetaJA);
      var dMass = round2(r.massG - base.massG);
      var dBom = round2(r.bomUSD - base.bomUSD);
      var dIr = (r.irDropMv !== null && base.irDropMv !== null) ? round2(r.irDropMv - base.irDropMv) : null;

      r.deltaTjC = dTj;
      r.deltaMassG = dMass;
      r.deltaBomUSD = dBom;
      r.deltaIrDropMv = dIr;
      r.deltas = {
        peakTjC: dTj,
        thetaJA: dTheta,
        massG: dMass,
        bomUSD: dBom,
        irDropMv: dIr
      };
    }

    var summary = rows.length === 0
      ? "No designs to compare."
      : ("Compared " + rows.length + " design(s) against baseline '" + base.name + "' (" + base.peakTjDisplay + ", " + base.massG.toFixed(1) + " g, $" + base.bomUSD.toFixed(2) + ").");

    return {
      baseline: base,
      rows: rows,
      entries: rows,
      generatedAt: new Date().toISOString(),
      summary: summary
    };
  }

  function csvEscape(value) {
    if (value === null || value === undefined) return "";
    var s = String(value);
    if (/[",\r\n]/.test(s)) {
      return "\"" + s.replace(/"/g, "\"\"") + "\"";
    }
    return s;
  }

  function comparisonToCSV(report) {
    var rows = report && Array.isArray(report.rows) ? report.rows : [];
    var header = [
      "Name", "Generator", "W_mm", "D_mm", "Fins", "FinH_mm", "Power_W",
      "Peak_Tj", "Delta_Tj_C", "Mass_g", "Delta_Mass_g", "BOM_USD", "Delta_BOM_USD",
      "Has_Copper", "IR_Drop", "Delta_IR_Drop_mV"
    ];
    var lines = [header.join(",")];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var g = r.geometry || {};
      lines.push([
        csvEscape(r.name),
        csvEscape(g.gen),
        csvEscape(g.W),
        csvEscape(g.D),
        csvEscape(g.fins),
        csvEscape(g.finH),
        csvEscape(g.power),
        csvEscape(r.peakTjDisplay),
        csvEscape(r.isBaseline ? "0" : (r.deltaTjC === null ? "N/A" : r.deltaTjC)),
        csvEscape(r.massG),
        csvEscape(r.isBaseline ? "0" : r.deltaMassG),
        csvEscape(r.bomUSD),
        csvEscape(r.isBaseline ? "0" : r.deltaBomUSD),
        csvEscape(r.hasCopper ? "true" : "false"),
        csvEscape(r.irDropDisplay),
        csvEscape(r.isBaseline ? (r.hasCopper ? "0" : "N/A") : (r.deltaIrDropMv === null ? "N/A" : r.deltaIrDropMv))
      ].join(","));
    }
    return lines.join("\n");
  }

  function comparisonToJSON(report) {
    return JSON.stringify(report || { baseline: null, rows: [], entries: [] }, null, 2);
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    PROJECT_SCHEMA: PROJECT_SCHEMA,
    FREE_LIMIT: FREE_LIMIT,
    listProjects: listProjects,
    saveProject: saveProject,
    getProject: getProject,
    deleteProject: deleteProject,
    exportProjectJson: exportProjectJson,
    importProjectJson: importProjectJson,
    compareProjects: compareProjects,
    comparisonToCSV: comparisonToCSV,
    comparisonToJSON: comparisonToJSON
  };
});
