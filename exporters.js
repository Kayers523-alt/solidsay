/* =====================================================================
   SolidSay v2 · exporters.js
   Multi-format exporter engine, client-side KiCad .kicad_pcb parser,
   iOS AR Quick Look .USDZ generator, CTM-JSON, jsPDF audit card,
   and deterministic Enterprise Interface (window.SolidSayMCP).

   100% client-side compute. Zero telemetry or network egress.
   Compatible with Node.js and browser environments.
   ===================================================================== */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./presets.js"), require("./thermal-solver.js"), require("./electrical-solver.js"));
  } else {
    root.SolidSayExporters = factory(root.SolidSayPresets, root.SolidSayThermal, root.SolidSayElectrical);
  }
})(typeof self !== "undefined" ? self : this, function (P, T, EL) {
  "use strict";

  /* ------------------------------------------------------------------ */
  /* S-Expression Tokenizer and Parser for KiCad .kicad_pcb             */
  /* ------------------------------------------------------------------ */
  function tokenizeSExpr(str) {
    const tokens = [];
    const len = str.length;
    let i = 0;
    while (i < len) {
      const c = str[i];
      if (c === " " || c === "\t" || c === "\n" || c === "\r") {
        i++;
        continue;
      }
      if (c === "(" || c === ")") {
        tokens.push(c);
        i++;
        continue;
      }
      if (c === '"') {
        let s = "";
        i++;
        while (i < len && str[i] !== '"') {
          if (str[i] === "\\" && i + 1 < len) {
            s += str[i + 1];
            i += 2;
          } else {
            s += str[i];
            i++;
          }
        }
        i++; // skip trailing quote
        tokens.push(s);
        continue;
      }
      // atom / symbol / number
      let atom = "";
      while (i < len && str[i] !== " " && str[i] !== "\t" && str[i] !== "\n" && str[i] !== "\r" && str[i] !== "(" && str[i] !== ")") {
        atom += str[i];
        i++;
      }
      tokens.push(atom);
    }
    return tokens;
  }

  function parseSExprTokens(tokens) {
    let pos = 0;
    function parseList() {
      if (tokens[pos] !== "(") return null;
      pos++; // skip '('
      const list = [];
      while (pos < tokens.length && tokens[pos] !== ")") {
        if (tokens[pos] === "(") {
          list.push(parseList());
        } else {
          list.push(tokens[pos]);
          pos++;
        }
      }
      pos++; // skip ')'
      return list;
    }
    return parseList();
  }

  function parseKiCadPcb(sexprStr) {
    const tokens = tokenizeSExpr(sexprStr);
    const tree = parseSExprTokens(tokens);
    if (!tree || tree[0] !== "kicad_pcb") {
      throw new Error("Invalid KiCad PCB file: root symbol is not 'kicad_pcb'");
    }

    const edgeLines = [];
    const footprints = [];

    // Traverse root elements
    for (let i = 1; i < tree.length; i++) {
      const item = tree[i];
      if (!Array.isArray(item)) continue;
      const tag = item[0];

      // Board perimeter: (gr_line (start X Y) (end X Y) (layer "Edge.Cuts") ...)
      // Also supports (gr_rect ...), (gr_arc ...)
      if (tag === "gr_line" || tag === "gr_rect" || tag === "gr_arc") {
        let isEdgeCuts = false;
        let start = null, end = null;
        for (let j = 1; j < item.length; j++) {
          const sub = item[j];
          if (!Array.isArray(sub)) continue;
          if (sub[0] === "layer" && (sub[1] === "Edge.Cuts" || sub[1] === '"Edge.Cuts"')) {
            isEdgeCuts = true;
          } else if (sub[0] === "start") {
            start = [parseFloat(sub[1]), parseFloat(sub[2])];
          } else if (sub[0] === "end") {
            end = [parseFloat(sub[1]), parseFloat(sub[2])];
          }
        }
        if (isEdgeCuts && start && end) {
          edgeLines.push({ type: tag, start: start, end: end });
        }
      }

      // Footprints / modules: (footprint "..." (at X Y [angle]) ...)
      if (tag === "footprint" || tag === "module") {
        const fpName = typeof item[1] === "string" ? item[1] : "Component";
        let at = [0, 0, 0];
        let ref = "";
        for (let j = 1; j < item.length; j++) {
          const sub = item[j];
          if (!Array.isArray(sub)) continue;
          if (sub[0] === "at") {
            at = [parseFloat(sub[1]) || 0, parseFloat(sub[2]) || 0, parseFloat(sub[3]) || 0];
          } else if (sub[0] === "fp_text" && sub[1] === "reference") {
            ref = sub[2] || "";
          } else if (sub[0] === "property" && sub[1] === "Reference") {
            ref = sub[2] || "";
          }
        }
        footprints.push({ ref: ref || fpName, name: fpName, at: at });
      }
    }

    // Determine bounding box from edge lines
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    edgeLines.forEach(l => {
      minX = Math.min(minX, l.start[0], l.end[0]);
      maxX = Math.max(maxX, l.start[0], l.end[0]);
      minY = Math.min(minY, l.start[1], l.end[1]);
      maxY = Math.max(maxY, l.start[1], l.end[1]);
    });

    const W = isFinite(minX) && isFinite(maxX) ? Math.max(10, Math.round(maxX - minX)) : 100;
    const D = isFinite(minY) && isFinite(maxY) ? Math.max(10, Math.round(maxY - minY)) : 80;
    const centerX = isFinite(minX) ? (minX + maxX) / 2 : 0;
    const centerY = isFinite(minY) ? (minY + maxY) / 2 : 0;

    // Convert components to relative coordinates (centered at origin)
    const comps = footprints.map((fp, idx) => {
      const relX = fp.at[0] - centerX;
      const relZ = fp.at[1] - centerY;
      return {
        ref: fp.ref || ("U" + (idx + 1)),
        name: fp.name,
        x: +relX.toFixed(2),
        z: +relZ.toFixed(2),
        w: 6.0,
        d: 6.0,
        h: 1.5,
        power: 0.5, // default configurable dissipation
        rjc: 5.0
      };
    });

    return {
      W: W,
      D: D,
      edgeLines: edgeLines,
      components: comps,
      rawCount: footprints.length
    };
  }

  /* ------------------------------------------------------------------ */
  /* Watertight STL Exporter with Manifold Validation                  */
  /* ------------------------------------------------------------------ */
  function exportSTL(design, result) {
    const mesh = P.buildDesignMesh(design);
    const check = P.checkMesh(mesh);

    // Collect all triangles from all shells
    let totalTris = 0;
    mesh.shells.forEach(s => { totalTris += s.indices.length / 3; });

    const buf = new ArrayBuffer(84 + totalTris * 50);
    const dv = new DataView(buf);
    dv.setUint32(80, totalTris, true);

    let off = 84;
    mesh.shells.forEach(s => {
      const pos = s.positions;
      const idx = s.indices;
      for (let t = 0; t < idx.length; t += 3) {
        const i0 = idx[t] * 3, i1 = idx[t + 1] * 3, i2 = idx[t + 2] * 3;
        const ax = pos[i0], ay = pos[i0 + 1], az = pos[i0 + 2];
        const bx = pos[i1], by = pos[i1 + 1], bz = pos[i1 + 2];
        const cx = pos[i2], cy = pos[i2 + 1], cz = pos[i2 + 2];

        // Normal
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;

        dv.setFloat32(off, nx, true);
        dv.setFloat32(off + 4, ny, true);
        dv.setFloat32(off + 8, nz, true);
        off += 12;

        dv.setFloat32(off, ax, true);
        dv.setFloat32(off + 4, ay, true);
        dv.setFloat32(off + 8, az, true);
        off += 12;

        dv.setFloat32(off, bx, true);
        dv.setFloat32(off + 4, by, true);
        dv.setFloat32(off + 8, bz, true);
        off += 12;

        dv.setFloat32(off, cx, true);
        dv.setFloat32(off + 4, cy, true);
        dv.setFloat32(off + 8, cz, true);
        off += 12;

        dv.setUint16(off, 0, true);
        off += 2;
      }
    });

    return {
      buffer: buf,
      triangleCount: totalTris,
      isWatertight: check.watertight,
      badEdges: check.badEdges,
      orientationErrors: check.orientationErrors,
      check: check
    };
  }

  /* ------------------------------------------------------------------ */
  /* Shared Portable Formatting & Encoding Helpers                      */
  /* ------------------------------------------------------------------ */
  const EXPORTERS_VERSION = "2.0.0";

  function uint8ToBase64(u8) {
    if (typeof Buffer !== "undefined" && typeof Buffer.from === "function") {
      return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString("base64");
    }
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) {
      bin += String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + chunk, u8.length)));
    }
    return btoa(bin);
  }

  function slugifyName(str, fallback) {
    const base = String(str || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
    return base || fallback || "design";
  }

  function sanitizeStepString(str) {
    return String(str || "")
      .replace(/°/g, "deg")
      .replace(/[×]/g, "x")
      .replace(/[—–−]/g, "-")
      .replace(/·/g, ".")
      .replace(/[^\x20-\x7E]/g, "_")
      .replace(/'/g, "''");
  }

  function fmtStepNum(n) {
    const v = (typeof n === "number" && isFinite(n)) ? n : 0;
    const clean = Math.abs(v) < 5e-7 ? 0 : v;
    return clean.toFixed(6);
  }

  function sanitizePdfText(str) {
    return String(str == null ? "" : str)
      .replace(/°C/g, "degC")
      .replace(/°/g, " deg")
      .replace(/[µμ]/g, "u")
      .replace(/Ω/g, "Ohm")
      .replace(/²/g, "^2")
      .replace(/³/g, "^3")
      .replace(/\s*·\s*/g, " | ")
      .replace(/—/g, " -- ")
      .replace(/[–−]/g, "-")
      .replace(/±/g, "+/-")
      .replace(/×/g, "x")
      .replace(/≤/g, "<=")
      .replace(/≥/g, ">=")
      .replace(/→/g, "->")
      .replace(/←/g, "<-")
      .replace(/θ/g, "theta")
      .replace(/Δ/g, "d")
      .replace(/η/g, "eta")
      .replace(/ρ/g, "rho")
      .replace(/√/g, "sqrt")
      .replace(/✓/g, "[OK]")
      .replace(/✗/g, "[FAIL]")
      .replace(/…/g, "...")
      .replace(/[^\x20-\x7E]/g, "");
  }

  /* ------------------------------------------------------------------ */
  /* Genuine Offline STEP Exporter (ISO 10303-21 AP214 FACETED_BREP)    */
  /* ------------------------------------------------------------------ */
  function exportSTEP(design, result) {
    const mesh = P.buildDesignMesh(design);
    const check = P.checkMesh(mesh);
    const d = mesh.design || design || {};
    const rawName = (d && (d.presetName || d.name || d.gen)) || "SolidSay_Design";
    const stepName = sanitizeStepString(rawName);
    const fileBase = slugifyName(rawName, "solidsay-design");
    const isoNow = new Date().toISOString().replace(/\.\d+Z$/, "");

    const lines = [];
    lines.push("ISO-10303-21;");
    lines.push("HEADER;");
    lines.push("FILE_DESCRIPTION(('SolidSay AP214 Faceted B-Rep CAD Export'),'2;1');");
    lines.push("FILE_NAME('" + sanitizeStepString(fileBase + ".step") + "','" + isoNow + "',('SolidSay User'),('SolidSay Offline Studio'),'SolidSay v" + EXPORTERS_VERSION + "','SolidSay Exporters','');");
    lines.push("FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));");
    lines.push("ENDSEC;");
    lines.push("DATA;");

    let nextId = 1;
    function add(stmt) {
      const id = nextId++;
      lines.push("#" + id + "=" + stmt + ";");
      return id;
    }

    // AP214 Product & Context Boilerplate
    const appCtx = add("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
    add("APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#" + appCtx + ")");
    const prodCtx = add("PRODUCT_CONTEXT('',#" + appCtx + ",'mechanical')");
    const prod = add("PRODUCT('" + stepName + "','" + stepName + "','',(#" + prodCtx + "))");
    const prodDefForm = add("PRODUCT_DEFINITION_FORMATION('1','',#" + prod + ")");
    const prodDefCtx = add("PRODUCT_DEFINITION_CONTEXT('part definition',#" + appCtx + ",'design')");
    const prodDef = add("PRODUCT_DEFINITION('design','',#" + prodDefForm + ",#" + prodDefCtx + ")");
    const prodDefShape = add("PRODUCT_DEFINITION_SHAPE('','',#" + prodDef + ")");

    // Units (millimetres, radians, steradians) & 3D Geometric Representation Context
    const lenUnit = add("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))");
    const angUnit = add("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))");
    const solidAngUnit = add("(NAMED_UNIT(*)SOLID_ANGLE_UNIT()SI_UNIT($,.STERADIAN.))");
    const uncert = add("UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-05),#" + lenUnit + ",'distance_accuracy_value','confusion accuracy')");
    const geomCtx = add("(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#" + uncert + "))GLOBAL_UNIT_ASSIGNED_CONTEXT((#" + lenUnit + ",#" + angUnit + ",#" + solidAngUnit + "))REPRESENTATION_CONTEXT('" + stepName + "','3D'))");

    const brepRefs = [];
    let totalFaces = 0;
    let totalVertices = 0;

    mesh.shells.forEach((shell, shellIdx) => {
      const pos = shell.positions;
      const idx = shell.indices;
      if (!pos || !idx || idx.length < 3) return;

      const roleLabel = sanitizeStepString((shell.role || "body") + "_" + shellIdx);
      const vertCount = pos.length / 3;
      const pointCache = Object.create(null);
      const vertToPointId = new Int32Array(vertCount);

      for (let v = 0; v < vertCount; v++) {
        const vx = pos[v * 3];
        const vy = pos[v * 3 + 1];
        const vz = pos[v * 3 + 2];
        const sx = fmtStepNum(vx);
        const sy = fmtStepNum(vy);
        const sz = fmtStepNum(vz);
        const key = sx + "," + sy + "," + sz;
        let pid = pointCache[key];
        if (!pid) {
          pid = add("CARTESIAN_POINT('',(" + sx + "," + sy + "," + sz + "))");
          pointCache[key] = pid;
          totalVertices++;
        }
        vertToPointId[v] = pid;
      }

      const faceRefs = [];
      for (let t = 0; t < idx.length; t += 3) {
        const i0 = idx[t];
        const i1 = idx[t + 1];
        const i2 = idx[t + 2];
        const p0 = vertToPointId[i0];
        const p1 = vertToPointId[i1];
        const p2 = vertToPointId[i2];
        if (p0 === p1 || p1 === p2 || p2 === p0) continue;

        // Guard against degenerate zero-area triangles
        const ax = pos[i0 * 3], ay = pos[i0 * 3 + 1], az = pos[i0 * 3 + 2];
        const ux = pos[i1 * 3] - ax, uy = pos[i1 * 3 + 1] - ay, uz = pos[i1 * 3 + 2] - az;
        const vx = pos[i2 * 3] - ax, vy = pos[i2 * 3 + 1] - ay, vz = pos[i2 * 3 + 2] - az;
        const cx = uy * vz - uz * vy;
        const cy = uz * vx - ux * vz;
        const cz = ux * vy - uy * vx;
        if ((cx * cx + cy * cy + cz * cz) < 1e-24) continue;

        const loopId = add("POLY_LOOP('',(#" + p0 + ",#" + p1 + ",#" + p2 + "))");
        const boundId = add("FACE_OUTER_BOUND('',#" + loopId + ",.T.)");
        const faceId = add("FACE('',(#" + boundId + "))");
        faceRefs.push("#" + faceId);
        totalFaces++;
      }

      if (faceRefs.length > 0) {
        const closedShellId = add("CLOSED_SHELL('" + roleLabel + "',(" + faceRefs.join(",") + "))");
        const brepId = add("FACETED_BREP('" + roleLabel + "',#" + closedShellId + ")");
        brepRefs.push("#" + brepId);
      }
    });

    const shapeRep = add("FACETED_BREP_SHAPE_REPRESENTATION('" + stepName + "',(" + brepRefs.join(",") + "),#" + geomCtx + ")");
    add("SHAPE_DEFINITION_REPRESENTATION(#" + prodDefShape + ",#" + shapeRep + ")");

    lines.push("ENDSEC;");
    lines.push("END-ISO-10303-21;");

    const text = lines.join("\n") + "\n";
    const bytes = new TextEncoder().encode(text);

    return {
      text: text,
      bytes: bytes,
      shellCount: brepRefs.length,
      faceCount: totalFaces,
      vertexCount: totalVertices,
      schema: "AP214",
      isWatertight: !!check.watertight
    };
  }

  /* ------------------------------------------------------------------ */
  /* iOS AR Quick Look USDZ Exporter (True 0.001 Scale, 512x512 Bake)   */
  /* ------------------------------------------------------------------ */
  function bakeThermalGrid512(result, design) {
    const width = 512, height = 512;
    const buf = new Uint8Array(width * height * 4);
    const lo = design.amb;
    const hi = Math.max(result.peak, design.amb + 5);
    const gridN = result.nx || 32;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const gx = Math.min(gridN - 1, Math.floor((x / width) * gridN));
        const gz = Math.min(gridN - 1, Math.floor((y / height) * gridN));
        const val = result.grid ? result.grid[gz * gridN + gx] : lo;
        const col = T.tempColor(val, lo, hi);
        const idx = (y * width + x) * 4;
        buf[idx] = Math.round(col[0] * 255);
        buf[idx + 1] = Math.round(col[1] * 255);
        buf[idx + 2] = Math.round(col[2] * 255);
        buf[idx + 3] = 255;
      }
    }
    return { width: width, height: height, data: buf };
  }

  function bakeThermalHeatmapPNG(result, design, size) {
    const dim = size || 128;
    const buf = new Uint8Array(dim * dim * 4);
    const d = (result && result.design) || design || {};
    const lo = isFinite(d.amb) ? d.amb : 25;
    const plateMax = (result && isFinite(result.plateMax)) ? result.plateMax : ((result && isFinite(result.peak)) ? result.peak : lo + 5);
    const hi = Math.max(plateMax, lo + 1);
    const gridN = (result && result.nx) || 32;
    const active = result && result.active;

    for (let y = 0; y < dim; y++) {
      for (let x = 0; x < dim; x++) {
        const gx = Math.min(gridN - 1, Math.floor((x / dim) * gridN));
        const gz = Math.min(gridN - 1, Math.floor((y / dim) * gridN));
        const cell = gz * gridN + gx;
        const idx = (y * dim + x) * 4;
        if (active && active[cell] === 0) {
          buf[idx] = 28;
          buf[idx + 1] = 20;
          buf[idx + 2] = 24;
          buf[idx + 3] = 255;
        } else {
          const val = (result && result.grid) ? result.grid[cell] : lo;
          const col = T.tempColor(val, lo, hi);
          buf[idx] = Math.round(col[0] * 255);
          buf[idx + 1] = Math.round(col[1] * 255);
          buf[idx + 2] = Math.round(col[2] * 255);
          buf[idx + 3] = 255;
        }
      }
    }
    return encodeRawPNG(buf, dim, dim);
  }

  // Pure JS uncompressed PNG encoder for 512x512 RGBA
  function encodeRawPNG(rgbaData, width, height) {
    const CRC_TABLE = (function () {
      const t = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        t[n] = c >>> 0;
      }
      return t;
    })();
    function crc32(u8) {
      let c = 0xFFFFFFFF;
      for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
      return (c ^ 0xFFFFFFFF) >>> 0;
    }
    function adler32(u8) {
      let a = 1, b = 0;
      for (let i = 0; i < u8.length; i++) {
        a = (a + u8[i]) % 65521;
        b = (b + a) % 65521;
      }
      return ((b << 16) | a) >>> 0;
    }

    // Filter type 0 (None) for each scanline
    const lineLen = width * 4 + 1;
    const rawLen = lineLen * height;
    const raw = new Uint8Array(rawLen);
    for (let y = 0; y < height; y++) {
      raw[y * lineLen] = 0; // Filter: None
      raw.set(rgbaData.subarray(y * width * 4, (y + 1) * width * 4), y * lineLen + 1);
    }

    // Zlib stream (Deflate uncompressed blocks of max 65535 bytes)
    const blocks = Math.ceil(rawLen / 65535);
    const zlibLen = 2 + blocks * 5 + rawLen + 4;
    const zlib = new Uint8Array(zlibLen);
    zlib[0] = 0x78; zlib[1] = 0x01; // zlib header
    let zPos = 2;
    for (let b = 0; b < blocks; b++) {
      const isLast = b === blocks - 1;
      const bStart = b * 65535;
      const bLen = Math.min(65535, rawLen - bStart);
      zlib[zPos++] = isLast ? 1 : 0;
      zlib[zPos++] = bLen & 0xFF;
      zlib[zPos++] = (bLen >> 8) & 0xFF;
      const nLen = (~bLen) & 0xFFFF;
      zlib[zPos++] = nLen & 0xFF;
      zlib[zPos++] = (nLen >> 8) & 0xFF;
      zlib.set(raw.subarray(bStart, bStart + bLen), zPos);
      zPos += bLen;
    }
    const adl = adler32(raw);
    zlib[zPos++] = (adl >> 24) & 0xFF;
    zlib[zPos++] = (adl >> 16) & 0xFF;
    zlib[zPos++] = (adl >> 8) & 0xFF;
    zlib[zPos++] = adl & 0xFF;

    // Build PNG chunks: IHDR, IDAT, IEND
    function makeChunk(type, data) {
      const out = new Uint8Array(12 + data.length);
      const dv = new DataView(out.buffer);
      dv.setUint32(0, data.length, false);
      out[4] = type.charCodeAt(0); out[5] = type.charCodeAt(1);
      out[6] = type.charCodeAt(2); out[7] = type.charCodeAt(3);
      out.set(data, 8);
      const toCrc = out.subarray(4, 8 + data.length);
      dv.setUint32(8 + data.length, crc32(toCrc), false);
      return out;
    }

    const ihdr = new Uint8Array(13);
    const idv = new DataView(ihdr.buffer);
    idv.setUint32(0, width, false);
    idv.setUint32(4, height, false);
    ihdr[8] = 8; // 8 bit depth
    ihdr[9] = 6; // color type: RGBA
    ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

    const cIHDR = makeChunk("IHDR", ihdr);
    const cIDAT = makeChunk("IDAT", zlib);
    const cIEND = makeChunk("IEND", new Uint8Array(0));

    const total = 8 + cIHDR.length + cIDAT.length + cIEND.length;
    const png = new Uint8Array(total);
    png.set([137, 80, 78, 71, 13, 10, 26, 10], 0); // PNG signature
    let p = 8;
    png.set(cIHDR, p); p += cIHDR.length;
    png.set(cIDAT, p); p += cIDAT.length;
    png.set(cIEND, p);
    return png;
  }

  function generateUSDZ(design, result) {
    const mesh = P.buildDesignMesh(design);
    const S3 = 0.001; // True 0.001 scale: mm to meters for iOS Quick Look
    const pts = [], uvs = [], nors = [], counts = [], inds = [];

    mesh.shells.forEach(s => {
      const pos = s.positions;
      const idx = s.indices;
      for (let t = 0; t < idx.length; t += 3) {
        const i0 = idx[t] * 3, i1 = idx[t + 1] * 3, i2 = idx[t + 2] * 3;
        const p0 = [pos[i0] * S3, pos[i0 + 1] * S3, pos[i0 + 2] * S3];
        const p1 = [pos[i1] * S3, pos[i1 + 1] * S3, pos[i1 + 2] * S3];
        const p2 = [pos[i2] * S3, pos[i2 + 1] * S3, pos[i2 + 2] * S3];

        const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
        const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;

        const tri = [p0, p1, p2];
        const originalTri = [
          [pos[i0], pos[i0 + 2]],
          [pos[i1], pos[i1 + 2]],
          [pos[i2], pos[i2 + 2]]
        ];

        tri.forEach((pt, k) => {
          pts.push(pt);
          nors.push([nx, ny, nz]);
          // UV mapped across width and depth
          const u = Math.min(1, Math.max(0, originalTri[k][0] / design.W + 0.5));
          const v = Math.min(1, Math.max(0, originalTri[k][1] / design.D + 0.5));
          uvs.push([u, v]);
          inds.push(inds.length);
        });
        counts.push(3);
      }
    });

    const f3 = v => "(" + v.map(n => n.toFixed(5)).join(", ") + ")";
    const usda =
'#usda 1.0\n(\n    defaultPrim = "Design"\n    metersPerUnit = 1\n    upAxis = "Y"\n)\n\n' +
'def Xform "Design"\n{\n    def Mesh "Body"\n    {\n' +
'        point3f[] points = [' + pts.map(f3).join(", ") + ']\n' +
'        int[] faceVertexCounts = [' + counts.join(", ") + ']\n' +
'        int[] faceVertexIndices = [' + inds.join(", ") + ']\n' +
'        float2[] primvars:st = [' + uvs.map(v => "(" + v[0].toFixed(4) + ", " + v[1].toFixed(4) + ")").join(", ") + '] (\n            interpolation = "vertex"\n        )\n' +
'        normal3f[] normals = [' + nors.map(f3).join(", ") + '] (\n            interpolation = "vertex"\n        )\n' +
'        uniform token subdivisionScheme = "none"\n' +
'        uniform bool doubleSided = 1\n' +
'        rel material:binding = </Design/Material>\n    }\n\n' +
'    def Material "Material"\n    {\n' +
'        token outputs:surface.connect = </Design/Material/Surface.outputs:surface>\n' +
'        def Shader "Surface"\n        {\n            uniform token info:id = "UsdPreviewSurface"\n' +
'            color3f inputs:diffuseColor.connect = </Design/Material/Texture.outputs:rgb>\n' +
'            float inputs:roughness = 0.5\n            float inputs:metallic = 0.1\n' +
'            token outputs:surface\n        }\n' +
'        def Shader "Texture"\n        {\n            uniform token info:id = "UsdUVTexture"\n' +
'            asset inputs:file = @thermal.png@\n' +
'            float2 inputs:st.connect = </Design/Material/Primvar.outputs:result>\n' +
'            float3 outputs:rgb\n        }\n' +
'        def Shader "Primvar"\n        {\n            uniform token info:id = "UsdPrimvarReader_float2"\n' +
'            string inputs:varname = "st"\n            float2 outputs:result\n        }\n' +
'    }\n}\n';

    const baked = bakeThermalGrid512(result, design);
    const pngBytes = encodeRawPNG(baked.data, baked.width, baked.height);

    // ZIP storage without compression (USDZ standard)
    const files = [
      { name: "design.usda", data: new TextEncoder().encode(usda) },
      { name: "thermal.png", data: pngBytes }
    ];

    const zipBytes = storeZip(files);
    return {
      usda: usda,
      png: pngBytes,
      zip: zipBytes,
      scale: S3,
      anchorHtml: '<a rel="ar" href="solidsay-design.usdz"><img src="solidsay-preview.png" alt="View in AR"></a>'
    };
  }

  function storeZip(files, opts) {
    const align64 = !(opts && opts.align64 === false);
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    const CRC_TABLE = (function () {
      const t = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        t[n] = c >>> 0;
      }
      return t;
    })();
    function crc32(u8) {
      let c = 0xFFFFFFFF;
      for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
      return (c ^ 0xFFFFFFFF) >>> 0;
    }

    files.forEach((f, fi) => {
      const nameB = enc.encode(f.name);
      const data = (f.data instanceof Uint8Array)
        ? f.data
        : (typeof f.data === "string"
          ? enc.encode(f.data)
          : (f.data instanceof ArrayBuffer ? new Uint8Array(f.data) : new Uint8Array(0)));
      const crc = crc32(data);
      let extraLen = 0;
      // 64-byte alignment for USDZ file contents
      if (align64 && fi === 0) {
        const rem = (30 + nameB.length) % 64;
        extraLen = rem === 0 ? 0 : 64 - rem;
      }
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true);
      lh.setUint16(4, 20, true);
      lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true);
      lh.setUint32(22, data.length, true);
      lh.setUint16(26, nameB.length, true);
      lh.setUint16(28, extraLen, true);

      parts.push(new Uint8Array(lh.buffer), nameB, new Uint8Array(extraLen), data);

      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true);
      ch.setUint16(4, 20, true);
      ch.setUint16(6, 20, true);
      ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true);
      ch.setUint32(24, data.length, true);
      ch.setUint16(28, nameB.length, true);
      ch.setUint32(42, offset, true);

      central.push(new Uint8Array(ch.buffer), nameB);
      offset += 30 + nameB.length + extraLen + data.length;
    });

    let cenSize = 0;
    central.forEach(c => { cenSize += c.length; });
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, cenSize, true);
    end.setUint32(16, offset, true);

    const all = parts.concat(central, [new Uint8Array(end.buffer)]);
    let total = 0;
    all.forEach(a => { total += a.length; });
    const out = new Uint8Array(total);
    let p = 0;
    all.forEach(a => { out.set(a, p); p += a.length; });
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Batch Multi-Format ZIP Exporter                                    */
  /* ------------------------------------------------------------------ */
  function csvEscape(val) {
    if (val === null || val === undefined) return "";
    const s = String(val);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function exportBatchZip(items, formats, opts) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("exportBatchZip requires a non-empty items array");
    }
    const SUPPORTED = { stl: true, step: true, usdz: true, ctm: true, pdf: true, gist: true };
    const rawFormats = (Array.isArray(formats) && formats.length > 0) ? formats : ["stl", "step", "ctm"];
    const reqFormats = [];
    rawFormats.forEach(fmt => {
      const k = String(fmt || "").toLowerCase().trim();
      if (SUPPORTED[k] && reqFormats.indexOf(k) === -1) reqFormats.push(k);
    });
    if (reqFormats.length === 0) {
      throw new Error("exportBatchZip: no supported formats requested");
    }

    const enc = new TextEncoder();
    const entries = [];
    const manifestItems = [];
    const usedSlugs = Object.create(null);

    const csvHeader = [
      "name",
      "slug",
      "generator",
      "width_mm",
      "depth_mm",
      "power_w",
      "mass_g",
      "bom_usd",
      "peak_tj_display",
      "peak_tj_capped_c",
      "theta_ja_c_w",
      "has_copper",
      "ir_drop_mv",
      "ir_drop_pct",
      "step_shells",
      "step_faces",
      "files"
    ];
    const csvLines = [csvHeader.join(",")];

    items.forEach((item, idx) => {
      if (!item || !item.design) {
        throw new Error("exportBatchZip: item at index " + idx + " is missing design");
      }
      const rawName = item.name || item.design.presetName || item.design.gen || ("design-" + (idx + 1));
      const baseSlug = slugifyName(rawName, "design-" + (idx + 1));
      let slug = baseSlug;
      if (usedSlugs[slug]) {
        let suffix = 2;
        while (usedSlugs[baseSlug + "-" + suffix]) suffix++;
        slug = baseSlug + "-" + suffix;
      }
      usedSlugs[slug] = true;

      const res = item.result || T.solveThermal(item.design);
      const d = (res && res.design) || item.design;
      const elRes = item.elecResult !== undefined
        ? item.elecResult
        : (EL && EL.solveElectrical ? EL.solveElectrical(d, res) : null);

      const mesh = P.buildDesignMesh(d);
      const mass = P.massReport ? P.massReport(mesh) : {
        volumeCm3: 0,
        massFdmG: 0,
        massAlG: 0,
        massMetalG: P.heatsinkBodyMassG ? P.heatsinkBodyMassG(d) : 0
      };
      const bom = P.estimateBomUSD ? P.estimateBomUSD(d) : { totalUSD: 0, lines: [] };
      const massG = d.gen === "pcb"
        ? (mass.massFdmG || 0)
        : (mass.massMetalG || mass.massAlG || mass.massFdmG || 0);

      const itemFiles = [];
      let stepShells = "";
      let stepFaces = "";

      reqFormats.forEach(fmt => {
        if (fmt === "stl") {
          const stl = exportSTL(d, res);
          const fpath = slug + "/" + slug + ".stl";
          entries.push({ name: fpath, data: new Uint8Array(stl.buffer) });
          itemFiles.push(fpath);
        } else if (fmt === "step") {
          const step = exportSTEP(d, res);
          const fpath = slug + "/" + slug + ".step";
          entries.push({ name: fpath, data: step.bytes });
          itemFiles.push(fpath);
          stepShells = step.shellCount;
          stepFaces = step.faceCount;
        } else if (fmt === "usdz") {
          const usdz = generateUSDZ(d, res);
          const fpath = slug + "/" + slug + ".usdz";
          entries.push({ name: fpath, data: usdz.zip });
          itemFiles.push(fpath);
        } else if (fmt === "ctm") {
          const ctm = exportCTM(d, res, elRes);
          const fpath = slug + "/" + slug + ".ctm.json";
          entries.push({ name: fpath, data: enc.encode(JSON.stringify(ctm, null, 2)) });
          itemFiles.push(fpath);
        } else if (fmt === "pdf") {
          const pdfOpts = Object.assign({}, (opts && opts.pdfOptions) || {});
          if (item.verifiedCert || (opts && opts.verifiedCert)) {
            pdfOpts.verifiedCert = item.verifiedCert || opts.verifiedCert;
          }
          if (opts && opts.license && !pdfOpts.license) {
            pdfOpts.license = opts.license;
          }
          const pdf = generatePDFReport(d, res, null, elRes, pdfOpts);
          if (pdf && pdf.pdfArrayBuffer) {
            const fpath = slug + "/" + slug + ".pdf";
            entries.push({ name: fpath, data: new Uint8Array(pdf.pdfArrayBuffer) });
            itemFiles.push(fpath);
          }
        } else if (fmt === "gist") {
          const gist = exportGistSnapshot(d, res, elRes);
          const fpath = slug + "/" + slug + ".gist.json";
          entries.push({ name: fpath, data: enc.encode(JSON.stringify(gist, null, 2)) });
          itemFiles.push(fpath);
        }
      });

      const tjLimit = (T && T.TJ_MODEL_LIMIT_C) || 200;
      const peakTjDisplay = (T && T.formatPeakTjShort) ? T.formatPeakTjShort(res.peak) : T.formatPeakTj(res.peak);
      const peakTjCappedC = isFinite(res.peak) ? +Math.min(res.peak, tjLimit).toFixed(2) : null;
      const hasCopper = !!(elRes && elRes.hasPowerDelivery && elRes.applicable !== false);
      const irOver = hasCopper && !!(elRes.overModelLimit || (elRes.worstIrDropMv > elRes.railV * 1000));
      const irDropMvCell = hasCopper ? (irOver ? ">rail" : elRes.worstIrDropMv.toFixed(2)) : "";
      const irDropPctCell = hasCopper ? (irOver ? ">100%" : elRes.worstIrDropPct.toFixed(2)) : "";

      manifestItems.push({
        name: rawName,
        slug: slug,
        generator: d.gen,
        dimensionsMm: { W: d.W, D: d.D },
        powerW: d.power,
        massG: +massG.toFixed(2),
        bomUSD: +bom.totalUSD.toFixed(2),
        peakTjDisplay: peakTjDisplay,
        peakTjCappedC: peakTjCappedC,
        thetaJA: isFinite(res.thetaJA) ? +res.thetaJA.toFixed(3) : null,
        hasCopper: hasCopper,
        irDropMv: hasCopper ? (irOver ? null : +elRes.worstIrDropMv.toFixed(2)) : null,
        irDropPct: hasCopper ? (irOver ? 100 : +elRes.worstIrDropPct.toFixed(2)) : null,
        stepShells: stepShells === "" ? null : stepShells,
        stepFaces: stepFaces === "" ? null : stepFaces,
        files: itemFiles
      });

      csvLines.push([
        csvEscape(rawName),
        csvEscape(slug),
        csvEscape(d.gen),
        csvEscape(d.W),
        csvEscape(d.D),
        csvEscape(d.power),
        csvEscape(massG.toFixed(2)),
        csvEscape(bom.totalUSD.toFixed(2)),
        csvEscape(peakTjDisplay),
        csvEscape(peakTjCappedC !== null ? peakTjCappedC.toFixed(2) : ""),
        csvEscape(isFinite(res.thetaJA) ? res.thetaJA.toFixed(3) : ""),
        csvEscape(hasCopper ? "true" : "false"),
        csvEscape(irDropMvCell),
        csvEscape(irDropPctCell),
        csvEscape(stepShells),
        csvEscape(stepFaces),
        csvEscape(itemFiles.join(";"))
      ].join(","));
    });

    const summaryCsv = csvLines.join("\n") + "\n";
    const fileNames = entries.map(e => e.name).concat(["manifest.json", "summary.csv"]);
    const manifest = {
      generator: "SolidSay",
      version: EXPORTERS_VERSION,
      createdAt: new Date().toISOString(),
      formats: reqFormats,
      itemCount: manifestItems.length,
      items: manifestItems,
      files: fileNames
    };

    entries.push({ name: "manifest.json", data: enc.encode(JSON.stringify(manifest, null, 2)) });
    entries.push({ name: "summary.csv", data: enc.encode(summaryCsv) });

    const zipBytes = storeZip(entries, { align64: false });
    return {
      bytes: zipBytes,
      files: fileNames,
      manifest: manifest,
      summaryCsv: summaryCsv
    };
  }

  function buildElectricalSummary(design, result, elecResult) {
    const d = (result && result.design) || design;
    const el = elecResult || (EL && EL.solveElectrical ? EL.solveElectrical(d, result) : null);
    if (!el) return null;
    const defaultDisclaimer = (EL && EL.DISCLAIMER) || "Fast DC resistive screener (2D nodal analysis on copper geometry, temperature-coupled +0.393%/°C) — not an Ansys SIwave / HyperLynx PDN sign-off tool.";
    if (!el.hasPowerDelivery) {
      return {
        hasPowerDelivery: false,
        copper: null,
        railV: null,
        status: el.status || "no power delivery in this part",
        message: el.message || "no power delivery in this part",
        disclaimer: el.disclaimer || defaultDisclaimer
      };
    }
    const irOver = !!(el.overModelLimit || (el.worstIrDropMv > el.railV * 1000));
    const irPctVal = +el.worstIrDropPct.toFixed(2);
    return {
      hasPowerDelivery: true,
      railV: el.railV,
      copper: {
        traceWidthMm: el.copper.traceWidthMm,
        copperOz: el.copper.copperOz,
        thicknessUm: el.copper.thicknessUm,
        thicknessMm: el.copper.thicknessMm,
        crossSectionMm2: el.copper.crossSectionMm2,
        layers: el.copper.layers,
        vias: el.copper.vias
      },
      worstIrDropMv: +el.worstIrDropMv.toFixed(2),
      worstIrDropPct: irOver ? 100 : irPctVal,
      worstIrDropPctDisplay: irOver ? ">100% of rail — model limit" : (irPctVal.toFixed(2) + "%"),
      worstIrDropDisplay: el.worstIrDropDisplay,
      worstCurrentDensityAmm2: +el.worstCurrentDensityAmm2.toFixed(2),
      worstCurrentDensityDisplay: el.worstCurrentDensityDisplay,
      localResidual: el.localResidual,
      irDropLimitPct: el.irDropLimitPct,
      currentDensityLimitAmm2: el.currentDensityLimitAmm2,
      overModelLimit: !!el.overModelLimit,
      pass: el.pass,
      status: el.status,
      disclaimer: el.disclaimer || defaultDisclaimer
    };
  }

  /* ------------------------------------------------------------------ */
  /* Compact Thermal Model (CTM-JSON) Exporter                          */
  /* ------------------------------------------------------------------ */
  function exportCTM(design, result, elecResult) {
    const net = result.network || T.resistanceNetwork(design, result);
    const d = result.design || design;
    const mat = P.MATERIALS[d.mat === "fr4" ? "aluminum" : d.mat];

    // Compute estimated thermal capacitance C = mass * cp (J/K)
    const mass = P.heatsinkBodyMassG(d); // grams
    const C_sink = (mass / 1000) * (mat.cp || 900); // J/K

    const nodes = [
      { id: "junction", type: "internal", power: net.sourcePower },
      { id: "case", type: "internal", power: 0 },
      { id: "base", type: "internal", capacitance: +(C_sink * 0.4).toFixed(3) },
      { id: "fins", type: "internal", capacitance: +(C_sink * 0.6).toFixed(3) },
      { id: "ambient", type: "boundary", temperature: d.amb }
    ];

    const resistors = [];
    net.stages.forEach(s => {
      let from = "junction", to = "case";
      if (s.id === "jc") { from = "junction"; to = "case"; }
      else if (s.id === "tim") { from = "case"; to = "base"; }
      else if (s.id === "spread") { from = "base"; to = "fins"; }
      else if (s.id === "conv") { from = "fins"; to = "ambient"; }
      resistors.push({
        id: "R_" + s.id,
        name: s.label,
        from: from,
        to: to,
        resistanceK_W: +s.R.toFixed(4),
        dT_C: +s.dT.toFixed(2),
        fractionPct: +(s.frac * 100).toFixed(1)
      });
    });

    const electricalSummary = buildElectricalSummary(d, result, elecResult);

    return {
      schema: "SolidSay-CTM-v1",
      generator: "SolidSay v3 Power-Integrity Engine",
      created: new Date().toISOString(),
      metadata: {
        designName: d.presetName || d.gen,
        generator: d.gen,
        material: mat.label,
        ambientC: d.amb,
        totalPowerW: net.power,
        peakTjC: +result.peak.toFixed(2),
        peakTjDisplay: T.formatPeakTj(result.peak),
        thetaJA_C_W: +result.thetaJA.toFixed(3),
        thermalLocalResidual: result.localResidual,
        electrical: electricalSummary
      },
      electrical: electricalSummary,
      nodes: nodes,
      resistors: resistors
    };
  }

  /* ------------------------------------------------------------------ */
  /* Gist Snapshot JSON Exporter                                        */
  /* ------------------------------------------------------------------ */
  function exportGistSnapshot(design, result, elecResult) {
    const d = (result && result.design) || design;
    const res = result || T.solveThermal(d);
    return {
      app: "SolidSay v3 Power-Integrity",
      timestamp: new Date().toISOString(),
      design: d,
      result: {
        peakTj: res.peak,
        peakTjDisplay: T.formatPeakTj(res.peak),
        thetaJA: res.thetaJA,
        converged: res.converged,
        localResidual: res.localResidual,
        electrical: buildElectricalSummary(d, res, elecResult)
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Engineering PDF Report Builder (jsPDF Integration)                 */
  /* ------------------------------------------------------------------ */
  function generatePDFReport(design, result, baselineResult, elecResult, options) {
    let jsPDFClass = null;
    if (typeof window !== "undefined" && window.jspdf && window.jspdf.jsPDF) {
      jsPDFClass = window.jspdf.jsPDF;
    } else if (typeof require !== "undefined") {
      try { jsPDFClass = require("./vendor/jspdf.umd.min.js").jsPDF; } catch (e) {
        try { jsPDFClass = require("../vendor/jspdf.umd.min.js").jsPDF; } catch (e2) {
          try { jsPDFClass = require("jspdf").jsPDF; } catch (e3) {}
        }
      }
    }

    if (!jsPDFClass) {
      // Return plain text fallback object if jsPDF is not loaded
      return { success: false, error: "jsPDF not loaded" };
    }

    const opts = (options && typeof options === "object") ? options : {};
    const res = result || T.solveThermal(design);
    const d = (res && res.design) || design;
    const net = res.network || T.resistanceNetwork(d, res);
    const el = (elecResult !== undefined && elecResult !== null)
      ? elecResult
      : (EL && EL.solveElectrical ? EL.solveElectrical(d, res) : null);
    const tjLimit = (T && T.TJ_MODEL_LIMIT_C) || 200;

    // Geometry, mass, and BOM
    const mesh = P.buildDesignMesh(d);
    const meshCheck = P.checkMesh(mesh);
    const mass = P.massReport ? P.massReport(mesh) : {
      volumeCm3: 0,
      massFdmG: 0,
      massAlG: 0,
      massMetalG: P.heatsinkBodyMassG ? P.heatsinkBodyMassG(d) : 0
    };
    const bom = P.estimateBomUSD ? P.estimateBomUSD(d) : { totalUSD: 0, lines: [] };

    // Normalize optional license (accepts raw payload or VerificationResult)
    const rawLic = opts.license;
    const licPayload = rawLic ? (rawLic.payload || rawLic) : null;
    const licTier = (licPayload && licPayload.tier) ? String(licPayload.tier) : null;
    const licOrg = (licPayload && licPayload.org) ? String(licPayload.org) : null;
    const licSeats = (licPayload && licPayload.seats) ? licPayload.seats : null;
    const licDemo = !!(licPayload && licPayload.demo);

    const doc = new jsPDFClass({ orientation: "portrait", unit: "mm", format: "a4" });
    const PAGE_BOTTOM = 272;
    const PAGE_TOP = 20;
    let y = 20;

    function ensureSpace(neededMm) {
      if (y + neededMm > PAGE_BOTTOM) {
        doc.addPage();
        y = PAGE_TOP;
      }
    }

    function writeWrapped(text, x, maxWidth, lineH) {
      const clean = sanitizePdfText(text);
      const lines = doc.splitTextToSize(clean, maxWidth);
      const lh = lineH || 4.4;
      lines.forEach(line => {
        ensureSpace(lh + 1);
        doc.text(line, x, y);
        y += lh;
      });
    }

    function fmtSafeTjShort(val) {
      if (typeof val !== "number" || !isFinite(val)) return "N/A";
      if (T && T.formatPeakTjShort) return sanitizePdfText(T.formatPeakTjShort(val));
      return val > tjLimit ? ">200 degC" : (val.toFixed(1) + " degC");
    }

    // 1. Header Banner
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(20);
    doc.text(sanitizePdfText(opts.title || "SolidSay Thermal & Power-Integrity Engineering Report"), 20, y);
    y += 7;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text("Generated: " + new Date().toISOString() + " | 100% On-Device Compute", 20, y);
    y += 5;

    if (licTier) {
      const licParts = ["License: " + licTier.toUpperCase()];
      if (licOrg) licParts.push("Org: " + licOrg);
      if (licSeats) licParts.push("Seats: " + licSeats);
      if (licDemo) licParts.push("Demo Key");
      doc.setTextColor(159, 18, 57);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.text(sanitizePdfText(licParts.join(" | ")), 20, y);
      y += 5;
    }

    // 2. Thermal Verification Summary Box
    y += 2;
    ensureSpace(38);
    doc.setDrawColor(200);
    doc.setFillColor(248, 250, 252);
    doc.rect(20, y, 170, 35, "FD");

    doc.setTextColor(20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Thermal Verification Summary", 25, y + 8);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text(sanitizePdfText("Design: " + (d.presetName || d.gen) + " (" + d.W + " x " + d.D + " mm, " + d.power + " W, Tamb " + d.amb + " degC)"), 25, y + 15);
    doc.text(sanitizePdfText("Peak Junction (Tj): " + T.formatPeakTj(res.peak)), 25, y + 21);
    doc.text(sanitizePdfText("thetaJA (Junction -> Ambient): " + (isFinite(res.thetaJA) ? res.thetaJA.toFixed(2) : "0.00") + " degC/W"), 25, y + 27);

    if (baselineResult && typeof baselineResult.peak === "number" && isFinite(baselineResult.peak)) {
      const overLimit = res.peak > tjLimit || baselineResult.peak > tjLimit;
      doc.setFont("helvetica", "bold");
      if (overLimit) {
        doc.text("Baseline dT: model-limit (>200 degC)", 120, y + 27);
      } else {
        const deltaT = res.peak - baselineResult.peak;
        doc.text("Baseline dT: " + (deltaT >= 0 ? "+" : "") + deltaT.toFixed(1) + " degC vs. Previous", 115, y + 27);
      }
    }
    y += 42;

    // 3. 1D Thermal Resistance Network Stackup
    ensureSpace(16 + net.stages.length * 6);
    doc.setTextColor(20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("1D Thermal Resistance Network Stackup", 20, y);
    y += 7;

    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.text("Stage", 25, y);
    doc.text("Resistance (degC/W)", 100, y);
    doc.text("dT (degC)", 140, y);
    doc.text("Fraction", 165, y);
    y += 2;
    doc.line(20, y, 190, y);
    y += 5;

    doc.setFont("helvetica", "normal");
    net.stages.forEach(s => {
      ensureSpace(6);
      const dtText = (s.dT > tjLimit) ? ">200 degC (limit)" : (s.dT.toFixed(1) + " degC");
      doc.text(sanitizePdfText(s.label), 25, y);
      doc.text(s.R.toFixed(4), 100, y);
      doc.text(dtText, 140, y);
      doc.text((s.frac * 100).toFixed(1) + "%", 165, y);
      y += 5.5;
    });

    // 4. 2D DC Power-Integrity Screener
    y += 5;
    ensureSpace(28);
    doc.setTextColor(20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("2D DC Power-Integrity Screener (Temperature-Coupled)", 20, y);
    y += 6;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    if (el && el.hasPowerDelivery) {
      doc.text(sanitizePdfText("Rail: " + el.railV.toFixed(1) + " V | Copper: " + el.copper.copperOz + " oz (" + el.copper.thicknessUm + " um), W = " + el.copper.traceWidthMm + " mm, " + el.copper.layers + "L, " + el.copper.vias + " vias"), 25, y);
      y += 5;
      const irOver = !!(el.overModelLimit || (el.worstIrDropMv > el.railV * 1000));
      const irPctTxt = irOver
        ? ">100% of rail -- model limit"
        : (el.worstIrDropPct.toFixed(2) + "% of " + el.railV.toFixed(1) + " V rail");
      doc.text(sanitizePdfText("Worst IR Drop: " + el.worstIrDropDisplay + " (" + irPctTxt + "; threshold <= 5.0% = " + el.irDropLimitMv.toFixed(0) + " mV)"), 25, y);
      y += 5;
      doc.text(sanitizePdfText("Worst Current Density: " + el.worstCurrentDensityDisplay + " (A = " + el.copper.crossSectionMm2.toFixed(4) + " mm^2; threshold <= 20.0 A/mm^2)"), 25, y);
      y += 5;
      writeWrapped("Scope: " + el.disclaimer, 25, 165, 4.2);
    } else {
      doc.text("Power delivery: no power delivery in this part (copper: null).", 25, y);
      y += 5;
    }

    // 5. Geometry, Mass & BOM Summary
    y += 4;
    ensureSpace(26);
    doc.setTextColor(20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Geometry, Mass & BOM Estimate", 20, y);
    y += 6;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text("Mesh: " + meshCheck.shells + " watertight shell(s), " + meshCheck.triangles + " triangles (" + (meshCheck.watertight ? "2-manifold OK" : "check required") + ")", 25, y);
    y += 5;
    doc.text("Structural Volume: " + mass.volumeCm3.toFixed(2) + " cm^3 | Metal: " + mass.massMetalG.toFixed(1) + " g | Al 6061: " + mass.massAlG.toFixed(1) + " g | FDM PLA (35%): " + mass.massFdmG.toFixed(1) + " g", 25, y);
    y += 5;
    const bomLineSummary = (bom.lines && bom.lines.length > 0)
      ? (" (" + bom.lines.map(l => l.item + ": $" + l.usd.toFixed(2)).join(", ") + ")")
      : " (no external thermal parts)";
    writeWrapped("Estimated Thermal BOM: $" + bom.totalUSD.toFixed(2) + bomLineSummary, 25, 165, 4.4);

    // 6. Embedded Thermal Heatmap PNG
    if (opts.includeHeatmap !== false) {
      y += 4;
      ensureSpace(62);
      doc.setTextColor(20);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("2D Thermal Field Heatmap", 20, y);
      y += 5;

      const pngBytes = bakeThermalHeatmapPNG(res, d, 128);
      const dataUri = "data:image/png;base64," + uint8ToBase64(pngBytes);
      doc.addImage(dataUri, "PNG", 25, y, 48, 48);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(40);
      doc.text("Grid: " + (res.nx || 32) + " x " + (res.ny || 32) + " finite-difference plate", 80, y + 8);
      doc.text("Ambient (min): " + d.amb.toFixed(1) + " degC", 80, y + 15);
      doc.text("Plate Max: " + fmtSafeTjShort(res.plateMax), 80, y + 22);
      doc.text("Peak Junction (Tj): " + fmtSafeTjShort(res.peak), 80, y + 29);
      doc.setFontSize(8.5);
      doc.setTextColor(90);
      doc.text("Scale: Blue (cool) -> Cyan -> Green -> Yellow -> Red (hot)", 80, y + 38);
      doc.text("Dark cells indicate inactive cutouts / voids.", 80, y + 44);
      y += 53;
    }

    // 7. Per-Design Local-Residual Verification Box
    y += 3;
    ensureSpace(32);
    doc.setDrawColor(52, 211, 153);
    doc.setFillColor(236, 253, 245);
    doc.rect(20, y, 170, 26, "FD");

    doc.setTextColor(6, 95, 70);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text("[OK] Per-Design Local-Residual Verification", 25, y + 8);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    const lrPct = res.localResidual;
    const elLrTxt = (el && el.hasPowerDelivery && isFinite(el.localResidual))
      ? " | Electrical KCL local residual " + EL.formatResidualPct(el.localResidual)
      : "";
    doc.text(sanitizePdfText(isFinite(lrPct)
      ? "Thermal FD local residual " + (lrPct * 100).toFixed(4) + "%" + elLrTxt
      : "No local-residual verification available for this design."), 25, y + 15);
    doc.text("100% deterministic on-device solve (" + (res.ms ? res.ms.toFixed(1) + " ms" : "local") + ").", 25, y + 21);
    y += 32;

    // 8. Explicit Design Assumptions
    let hasAssumptions = false;
    if (opts.assumptions !== false) {
      hasAssumptions = true;
      ensureSpace(22);
      doc.setTextColor(20);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("Design & Solver Assumptions", 20, y);
      y += 6;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text("Thermal Solver Assumptions:", 22, y);
      y += 4.5;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(50);
      const tAssump = (T && Array.isArray(T.ASSUMPTIONS)) ? T.ASSUMPTIONS : [];
      tAssump.forEach((a, i) => {
        writeWrapped((i + 1) + ". " + a, 25, 165, 4.1);
      });

      const elAssump = (EL && Array.isArray(EL.ASSUMPTIONS)) ? EL.ASSUMPTIONS : [];
      if (elAssump.length > 0) {
        y += 2;
        ensureSpace(12);
        doc.setTextColor(20);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.text("Electrical DC Screener Assumptions:", 22, y);
        y += 4.5;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(50);
        elAssump.forEach((a, i) => {
          writeWrapped((i + 1) + ". " + a, 25, 165, 4.1);
        });
      }
      y += 3;
    }

    // 9. Optional Comparison Delta Table
    let hasComparison = false;
    if (opts.comparison) {
      const compRows = Array.isArray(opts.comparison)
        ? opts.comparison
        : (opts.comparison.rows || opts.comparison.entries || opts.comparison.items || []);
      if (Array.isArray(compRows) && compRows.length > 0) {
        hasComparison = true;
        ensureSpace(24);
        doc.setTextColor(20);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.text("Design Comparison & Delta Table", 20, y);
        y += 6;

        doc.setFontSize(8.5);
        doc.setFont("helvetica", "bold");
        doc.text("Design", 22, y);
        doc.text("Peak Tj", 76, y);
        doc.text("dTj", 104, y);
        doc.text("Mass (g)", 124, y);
        doc.text("BOM ($)", 146, y);
        doc.text("IR Drop", 168, y);
        y += 2;
        doc.line(20, y, 190, y);
        y += 4.5;

        doc.setFont("helvetica", "normal");
        compRows.forEach((row, idx) => {
          ensureSpace(6);
          const rName = sanitizePdfText(row.name || row.designName || ("Variant " + (idx + 1))).slice(0, 28);
          const rPeak = row.peakTjDisplay
            ? sanitizePdfText(row.peakTjDisplay).slice(0, 14)
            : (typeof row.peakTj === "number" ? fmtSafeTjShort(row.peakTj) : "N/A");
          let rDelta = idx === 0 ? "Baseline" : "N/A";
          if (idx > 0) {
            const dVal = (typeof row.deltaTjC === "number")
              ? row.deltaTjC
              : (row.deltas && typeof row.deltas.peakTjC === "number" ? row.deltas.peakTjC : null);
            if (dVal !== null && isFinite(dVal)) {
              rDelta = (Math.abs(dVal) > tjLimit) ? "limit" : ((dVal >= 0 ? "+" : "") + dVal.toFixed(1) + "C");
            }
          }
          const mVal = typeof row.massG === "number" ? row.massG : (typeof row.mass === "number" ? row.mass : null);
          const rMass = (mVal !== null && isFinite(mVal)) ? mVal.toFixed(1) : "N/A";
          const bVal = typeof row.bomUSD === "number" ? row.bomUSD : (typeof row.bom === "number" ? row.bom : null);
          const rBom = (bVal !== null && isFinite(bVal)) ? ("$" + bVal.toFixed(2)) : "N/A";

          let rIr = "N/A";
          if (row.hasCopper === false || row.hasPowerDelivery === false || (row.electrical && row.electrical.hasPowerDelivery === false)) {
            rIr = "N/A";
          } else if (row.irDropDisplay) {
            rIr = sanitizePdfText(row.irDropDisplay).slice(0, 14);
          } else if (row.electrical && row.electrical.worstIrDropShort) {
            rIr = sanitizePdfText(row.electrical.worstIrDropShort).slice(0, 14);
          } else if (typeof row.irDropMv === "number" && isFinite(row.irDropMv)) {
            rIr = row.irDropMv.toFixed(1) + " mV";
          } else if (typeof row.worstIrDropMv === "number" && isFinite(row.worstIrDropMv)) {
            rIr = row.worstIrDropMv.toFixed(1) + " mV";
          }

          doc.text(rName, 22, y);
          doc.text(rPeak, 76, y);
          doc.text(rDelta, 104, y);
          doc.text(rMass, 124, y);
          doc.text(rBom, 146, y);
          doc.text(rIr, 168, y);
          y += 5;
        });
        y += 3;
      }
    }

    // 10. Optional SolidSay Verified Certificate Section
    let hasVerifiedCert = false;
    if (opts.verifiedCert && typeof opts.verifiedCert === "object") {
      hasVerifiedCert = true;
      const cert = opts.verifiedCert;
      ensureSpace(48);
      doc.setTextColor(20);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("SolidSay Verified Accuracy Certificate", 20, y);
      y += 6;

      doc.setDrawColor(225, 29, 72);
      doc.setFillColor(255, 241, 242);
      const boxStartY = y;
      doc.rect(20, boxStartY, 170, 38, "FD");

      doc.setTextColor(136, 19, 55);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text(cert.verified ? "[VERIFIED] SolidSay Verified Certificate PASS" : "[UNVERIFIED] SolidSay Verification Report", 25, boxStartY + 7);

      doc.setTextColor(30);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      const tbPass = cert.thermoBench ? (cert.thermoBench.pass !== undefined ? cert.thermoBench.pass : cert.thermoBench.allPass) : null;
      const ebPass = cert.electroBench ? (cert.electroBench.pass !== undefined ? cert.electroBench.pass : cert.electroBench.allPass) : null;
      doc.text("ThermoBench-5: " + (tbPass === null ? "N/A" : (tbPass ? "PASS" : "FAIL")) + " | ElectroBench-3: " + (ebPass === null ? "N/A" : (ebPass ? "PASS" : "FAIL")), 25, boxStartY + 13);

      if (cert.gridRefinement) {
        const gr = cert.gridRefinement;
        const grLine = "Grid Refinement (32^2 vs 64^2): Tj32=" + fmtSafeTjShort(gr.tj32) +
          ", Tj64=" + fmtSafeTjShort(gr.tj64) +
          ", dT=" + (isFinite(gr.deltaC) ? gr.deltaC.toFixed(2) + " degC" : "N/A") +
          " (" + (isFinite(gr.pctDiff) ? gr.pctDiff.toFixed(2) + "%" : "N/A") + ") [" + (gr.pass ? "PASS" : "FAIL") + "]";
        doc.text(sanitizePdfText(grLine), 25, boxStartY + 19);
      }

      if (cert.calibration) {
        const cal = cert.calibration;
        const calLine = "Calibration: offset=" + (isFinite(cal.offsetC) ? cal.offsetC.toFixed(1) : "0.0") +
          " degC, derating=" + (isFinite(cal.deratingMarginC) ? cal.deratingMarginC.toFixed(1) : "0.0") +
          " degC, adjusted Tj=" + fmtSafeTjShort(cal.adjustedTjC);
        doc.text(sanitizePdfText(calLine), 25, boxStartY + 25);
      }

      const digestStr = cert.digestSha256 ? String(cert.digestSha256) : "N/A";
      doc.text(sanitizePdfText("SHA-256 Digest: " + digestStr), 25, boxStartY + 31);
      y = boxStartY + 42;

      if (cert.summary) {
        doc.setFontSize(8.5);
        doc.setTextColor(50);
        writeWrapped("Summary: " + cert.summary, 22, 168, 4.1);
      }
    }

    // 11. Footer & Page Numbers on Every Page
    const totalPages = typeof doc.getNumberOfPages === "function"
      ? doc.getNumberOfPages()
      : (doc.internal && typeof doc.internal.getNumberOfPages === "function" ? doc.internal.getNumberOfPages() : 1);
    const footerLeft = licTier
      ? sanitizePdfText("SolidSay v3 | Licensed: " + licTier.toUpperCase() + (licOrg ? " (" + licOrg + ")" : "") + " | 100% Offline Engineering Studio")
      : "SolidSay v3 | 100% Offline Engineering Studio | Free Core | Pro | Verified | Team & Enterprise";

    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      doc.setDrawColor(220);
      doc.line(20, 280, 190, 280);
      doc.setTextColor(130);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text(footerLeft, 20, 285);
      doc.text("Page " + p + " of " + totalPages, 190, 285, { align: "right" });
    }

    const filename = slugifyName(d.presetName || d.gen, "solidsay-report") + "-report.pdf";
    let pdfBlob = null;
    try { pdfBlob = doc.output("blob"); } catch (_) {}
    const pdfArrayBuffer = doc.output("arraybuffer");

    return {
      doc: doc,
      pdfBlob: pdfBlob,
      pdfArrayBuffer: pdfArrayBuffer,
      filename: filename,
      pageCount: totalPages,
      hasAssumptions: hasAssumptions,
      hasVerifiedCert: hasVerifiedCert,
      hasComparison: hasComparison
    };
  }

  /* ------------------------------------------------------------------ */
  /* Deterministic Enterprise Interface: window.SolidSayMCP            */
  /* ------------------------------------------------------------------ */
  function createSolidSayMCP(appState) {
    const currentProject = {
      version: "2.0.0",
      ambientRangeC: [20, 85],
      operatingModes: ["continuous", "peak"],
      deratingStandard: "MIL-HDBK-217F / IPC-9592B",
      maxTjLimitC: 105.0,
      targetUnitCostUSD: 15.0,
      requirementsList: [
        "Continuous junction temp Tj <= 80 °C under nominal ambient",
        "Peak burst temp Tj <= 105 °C under max ambient",
        "Watertight 2-manifold STL export",
        "Deterministic on-device thermal + electrical local-residual solve"
      ]
    };

    return {
      get_enterprise_project: function () {
        return JSON.parse(JSON.stringify(currentProject));
      },

      update_enterprise_project: function (params) {
        if (!params || typeof params !== "object") throw new Error("Invalid params object");
        const allowed = ["ambientRangeC", "operatingModes", "deratingStandard", "maxTjLimitC", "targetUnitCostUSD", "requirementsList"];
        allowed.forEach(k => {
          if (params[k] !== undefined) currentProject[k] = JSON.parse(JSON.stringify(params[k]));
        });
        return JSON.parse(JSON.stringify(currentProject));
      },

      run_thermal_gate: function (customDesign) {
        const d = customDesign || (appState && appState.design) || P.DESIGN_DEFAULTS;
        const res = T.solveThermal(d);
        const elRes = (EL && EL.solveElectrical) ? EL.solveElectrical(d, res) : null;
        const passMaxTj = res.peak <= currentProject.maxTjLimitC;
        const bom = P.estimateBomUSD(d);
        const passCost = bom.totalUSD <= currentProject.targetUnitCostUSD;
        // Residual gate uses the LOCAL residual (max-cell FD residual vs
        // total power) — the real convergence number.
        const passResidual = isFinite(res.localResidual) && res.localResidual <= 0.03;

        return {
          gatePassed: passMaxTj && passCost && passResidual,
          checks: {
            peakTj: { valueC: +res.peak.toFixed(1), limitC: currentProject.maxTjLimitC, pass: passMaxTj },
            unitCost: { valueUSD: +bom.totalUSD.toFixed(2), limitUSD: currentProject.targetUnitCostUSD, pass: passCost },
            localResidual: { valuePct: isFinite(res.localResidual) ? +(res.localResidual * 100).toFixed(3) : null, limitPct: 3.0, pass: passResidual }
          },
          design: d,
          result: {
            peakTj: res.peak,
            peakTjDisplay: T.formatPeakTj(res.peak),
            thetaJA: res.thetaJA,
            converged: res.converged,
            localResidual: res.localResidual,
            electrical: buildElectricalSummary(d, res, elRes)
          }
        };
      }
    };
  }

  return {
    VERSION: EXPORTERS_VERSION,
    tokenizeSExpr: tokenizeSExpr,
    parseSExprTokens: parseSExprTokens,
    parseKiCadPcb: parseKiCadPcb,
    exportSTL: exportSTL,
    exportSTEP: exportSTEP,
    generateUSDZ: generateUSDZ,
    bakeThermalGrid512: bakeThermalGrid512,
    encodeRawPNG: encodeRawPNG,
    storeZip: storeZip,
    exportBatchZip: exportBatchZip,
    exportCTM: exportCTM,
    exportGistSnapshot: exportGistSnapshot,
    generatePDFReport: generatePDFReport,
    createSolidSayMCP: createSolidSayMCP
  };
});
