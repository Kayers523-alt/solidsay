"use strict";
const { suite, test, ok, eq, throws } = require("./harness.js");
const P = require("../presets.js");
const T = require("../thermal-solver.js");
const EL = require("../electrical-solver.js");
const E = require("../exporters.js");

function parseZipEntries(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  const entries = [];
  let off = 0;
  while (off + 4 <= bytes.length && dv.getUint32(off, true) === 0x04034b50) {
    const compSize = dv.getUint32(off + 18, true);
    const uncompSize = dv.getUint32(off + 22, true);
    const nameLen = dv.getUint16(off + 26, true);
    const extraLen = dv.getUint16(off + 28, true);
    const name = dec.decode(bytes.subarray(off + 30, off + 30 + nameLen));
    const dataStart = off + 30 + nameLen + extraLen;
    const data = bytes.subarray(dataStart, dataStart + compSize);
    entries.push({ name, compSize, uncompSize, extraLen, dataStart, data });
    off = dataStart + compSize;
  }
  // Find EOCD at end of buffer
  const eocdOff = bytes.length - 22;
  const eocdSig = eocdOff >= 0 ? dv.getUint32(eocdOff, true) : 0;
  const totalEntries = eocdOff >= 0 ? dv.getUint16(eocdOff + 10, true) : 0;
  return { entries, eocdSig, totalEntries };
}

suite("exporters.js — Genuine Offline STEP Export (ISO 10303-21 AP214)", () => {
  const repDesigns = [
    { label: "heatsink (Pi 5)", design: P.FAMOUS_BOARDS.find(b => b.id === "pi5") },
    { label: "enclosure (ESP32-S3)", design: P.FAMOUS_BOARDS.find(b => b.id === "esp32") },
    { label: "chiplet (MI300X)", design: P.FAMOUS_BOARDS.find(b => b.id === "mi300x") },
    { label: "bracket (NEMA-17)", design: P.FAMOUS_BOARDS.find(b => b.id === "nema17") },
    { label: "pcb (Eth Gateway)", design: P.PROTOFLOW_BOARDS[0] },
    { label: "pcb annulus (Robot Joint FOC)", design: P.PROTOFLOW_BOARDS[2] }
  ];

  test("exports valid AP214 STEP with exact shell and face counts across all 5 generators", () => {
    repDesigns.forEach(({ label, design }) => {
      ok(design, "representative design exists for " + label);
      const mesh = P.buildDesignMesh(design);
      let expectedTris = 0;
      mesh.shells.forEach(s => { expectedTris += s.indices.length / 3; });

      const step = E.exportSTEP(design);
      eq(step.schema, "AP214", label + " schema");
      eq(step.isWatertight, true, label + " watertight");
      ok(step.bytes instanceof Uint8Array && step.bytes.length > 500, label + " bytes");
      eq(step.shellCount, mesh.shells.length, label + " shellCount");
      eq(step.faceCount, expectedTris, label + " faceCount");
      ok(step.vertexCount >= 8, label + " vertexCount");

      const txt = step.text;
      ok(txt.startsWith("ISO-10303-21;\nHEADER;\n"), label + " starts with ISO-10303-21 HEADER");
      ok(txt.includes("AUTOMOTIVE_DESIGN"), label + " AP214 AUTOMOTIVE_DESIGN schema");
      ok(txt.includes("\nDATA;\n"), label + " DATA section");
      ok(txt.trim().endsWith("ENDSEC;\nEND-ISO-10303-21;"), label + " ends with ENDSEC/END-ISO-10303-21");
      ok(txt.includes("SI_UNIT(.MILLI.,.METRE.)"), label + " mm SI_UNIT");
      ok(txt.includes("FACETED_BREP_SHAPE_REPRESENTATION"), label + " FACETED_BREP_SHAPE_REPRESENTATION");
      ok(txt.includes("PRODUCT_DEFINITION_SHAPE"), label + " PRODUCT_DEFINITION_SHAPE");
      ok(txt.includes("SHAPE_DEFINITION_REPRESENTATION"), label + " SHAPE_DEFINITION_REPRESENTATION");

      const closedShellMatches = txt.match(/=CLOSED_SHELL\(/g) || [];
      const faceMatches = txt.match(/=FACE\(/g) || [];
      eq(closedShellMatches.length, mesh.shells.length, label + " CLOSED_SHELL count");
      eq(faceMatches.length, expectedTris, label + " FACE( count");

      ok(!/\bNaN\b/.test(txt), label + " no NaN in STEP");
      ok(!/\bInfinity\b/.test(txt), label + " no Infinity in STEP");
      ok(!/-0\.000000/.test(txt), label + " no -0.000000 in STEP");
    });
  });

  test("escapes single quotes and non-ASCII characters in STEP string literals", () => {
    const custom = Object.assign({}, P.FAMOUS_BOARDS[0], {
      presetName: "O'Reilly's 85°C Heatsink — Rev 2"
    });
    const step = E.exportSTEP(custom);
    ok(step.text.includes("O''Reilly''s"), "single quotes escaped as doubled single quotes");
    ok(!/[^\x0A\x0D\x20-\x7E]/.test(step.text), "STEP output is strictly printable ASCII");
  });
});

suite("exporters.js — Generalized storeZip & Batch ZIP Exporter", () => {
  test("storeZip preserves 64-byte alignment by default and disables it when align64: false", () => {
    const sample = [
      { name: "hello.txt", data: new TextEncoder().encode("Hello SolidSay") },
      { name: "second.txt", data: new TextEncoder().encode("Second file") }
    ];
    const aligned = E.storeZip(sample);
    const parsedAligned = parseZipEntries(aligned);
    eq(parsedAligned.eocdSig, 0x06054b50, "aligned EOCD signature");
    eq(parsedAligned.entries[0].dataStart % 64, 0, "default align64 pads first entry to 64-byte boundary");

    const unaligned = E.storeZip(sample, { align64: false });
    const parsedUnaligned = parseZipEntries(unaligned);
    eq(parsedUnaligned.eocdSig, 0x06054b50, "unaligned EOCD signature");
    eq(parsedUnaligned.entries[0].extraLen, 0, "align64: false sets extraLen to 0");
    ok(unaligned.length < aligned.length, "unaligned ZIP omits padding bytes");

    // Verify USDZ still gets 64-byte alignment
    const d = P.FAMOUS_BOARDS[0];
    const r = T.solveThermal(d);
    const usdz = E.generateUSDZ(d, r);
    const parsedUsdz = parseZipEntries(usdz.zip);
    eq(parsedUsdz.entries[0].dataStart % 64, 0, "USDZ first entry remains 64-byte aligned");
  });

  test("exportBatchZip bundles all 6 formats, manifest.json, summary.csv, active & passive items, and deduplicates names", () => {
    const activeDesign = P.FAMOUS_BOARDS[0]; // Raspberry Pi 5 (active copper)
    const passiveDesign = P.PRESETS.find(p => p.copper === null && p.gen === "enclosure");
    ok(passiveDesign, "found passive enclosure preset");

    const batch = E.exportBatchZip(
      [
        { name: "Pi 5 Active", design: activeDesign }, // omitted result & elecResult -> auto-solved
        { name: "Pi 5 Active", design: activeDesign }, // duplicate name -> deduplicated slug
        { name: "Passive Box", design: passiveDesign } // copper: null
      ],
      ["STL", "step", "usdz", "ctm", "pdf", "gist"]
    );

    ok(batch.bytes instanceof Uint8Array && batch.bytes.length > 2000, "batch ZIP bytes non-empty");
    // ZIP magic bytes PK\x03\x04
    eq(batch.bytes[0], 0x50, "ZIP magic P");
    eq(batch.bytes[1], 0x4b, "ZIP magic K");
    eq(batch.bytes[2], 0x03, "ZIP magic 0x03");
    eq(batch.bytes[3], 0x04, "ZIP magic 0x04");

    const parsed = parseZipEntries(batch.bytes);
    eq(parsed.eocdSig, 0x06054b50, "valid EOCD signature PK\\x05\\x06");
    eq(parsed.totalEntries, batch.files.length, "EOCD entry count matches files array");
    // 3 items * 6 formats + manifest.json + summary.csv = 20 files
    eq(batch.files.length, 20, "20 files in batch ZIP");
    eq(parsed.entries.length, 20, "parsed 20 local file headers");

    const names = parsed.entries.map(e => e.name);
    ok(names.includes("pi-5-active/pi-5-active.step"), "first item STEP present");
    ok(names.includes("pi-5-active-2/pi-5-active-2.step"), "duplicate item slug deduplicated");
    ok(names.includes("passive-box/passive-box.pdf"), "passive item PDF present");
    ok(names.includes("manifest.json"), "manifest.json present");
    ok(names.includes("summary.csv"), "summary.csv present");

    const manifestEntry = parsed.entries.find(e => e.name === "manifest.json");
    const manifestObj = JSON.parse(new TextDecoder().decode(manifestEntry.data));
    eq(manifestObj.generator, "SolidSay");
    eq(manifestObj.itemCount, 3);
    eq(manifestObj.items[0].hasCopper, true);
    eq(manifestObj.items[2].hasCopper, false);
    eq(manifestObj.items[2].irDropMv, null);

    const csvEntry = parsed.entries.find(e => e.name === "summary.csv");
    const csvText = new TextDecoder().decode(csvEntry.data);
    eq(csvText, batch.summaryCsv, "ZIP summary.csv matches returned summaryCsv");
    ok(!/\bNaN\b/.test(csvText), "summary.csv has no NaN");
    const csvLines = csvText.trim().split("\n");
    eq(csvLines.length, 4, "1 header + 3 item rows in summary.csv");

    // Verify embedded PDF inside ZIP starts with %PDF-
    const pdfEntry = parsed.entries.find(e => e.name === "pi-5-active/pi-5-active.pdf");
    const pdfHeader = new TextDecoder().decode(pdfEntry.data.subarray(0, 5));
    eq(pdfHeader, "%PDF-", "embedded PDF has valid %PDF- header");

    throws(() => E.exportBatchZip([], ["stl"]), "empty items throws");
  });
});

suite("exporters.js — Enhanced One-Click Engineering PDF Reports", () => {
  test("legacy 2-arg, 3-arg, and 4-arg generatePDFReport calls remain 100% backward compatible", () => {
    const d = P.FAMOUS_BOARDS[0];
    const res = T.solveThermal(d);
    const bareRes = T.solveThermal(Object.assign({}, d, { mode: "bare" }));
    const elRes = EL.solveElectrical(d, res);

    const pdf2 = E.generatePDFReport(d, res);
    ok(pdf2.doc && pdf2.pdfArrayBuffer && pdf2.pdfArrayBuffer.byteLength > 1000, "2-arg returns doc + pdfArrayBuffer");
    ok(typeof pdf2.filename === "string" && pdf2.filename.endsWith(".pdf"), "returns filename");
    ok(pdf2.pageCount >= 1, "pageCount >= 1");
    eq(pdf2.hasAssumptions, true, "hasAssumptions defaults true");
    eq(pdf2.hasComparison, false, "hasComparison false when omitted");
    eq(pdf2.hasVerifiedCert, false, "hasVerifiedCert false when omitted");

    const pdf3 = E.generatePDFReport(d, res, bareRes);
    ok(pdf3.pdfArrayBuffer && pdf3.pdfArrayBuffer.byteLength > 1000, "3-arg works");

    const pdf4 = E.generatePDFReport(d, res, bareRes, elRes);
    ok(pdf4.pdfArrayBuffer && pdf4.pdfArrayBuffer.byteLength > 1000, "4-arg works");
  });

  test("full options PDF embeds heatmap PNG, assumptions, comparison deltas, Verified cert, license, and updated footer", () => {
    const d = P.FAMOUS_BOARDS[0];
    const res = T.solveThermal(d);
    const elRes = EL.solveElectrical(d, res);

    const pdf = E.generatePDFReport(d, res, null, elRes, {
      title: "Custom Pro Engineering Audit",
      assumptions: true,
      includeHeatmap: true,
      license: {
        valid: true,
        payload: { tier: "enterprise", org: "Acme Robotics", seats: 10, demo: false }
      },
      comparison: {
        rows: [
          { name: "Baseline Pi 5", peakTj: 82.4, massG: 45.2, bomUSD: 6.50, irDropMv: 18.2, hasCopper: true },
          { name: "Copper Upgrade", peakTj: 68.1, deltaTjC: -14.3, massG: 72.0, bomUSD: 14.00, irDropMv: 9.1, hasCopper: true },
          { name: "Passive Enclosure", peakTj: 54.0, deltaTjC: -28.4, massG: 31.5, bomUSD: 0, hasCopper: false }
        ]
      },
      verifiedCert: {
        version: "1.0",
        verified: true,
        timestamp: "2026-11-28T00:00:00Z",
        designName: "Raspberry Pi 5",
        thermoBench: { pass: true },
        electroBench: { pass: true },
        gridRefinement: { tj32: 82.4, tj64: 81.9, deltaC: 0.5, pctDiff: 0.61, pass: true },
        calibration: { offsetC: 1.5, deratingMarginC: 5.0, adjustedTjC: 88.9 },
        digestSha256: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
        summary: "All analytical and grid-refinement checks passed."
      }
    });

    eq(pdf.hasAssumptions, true);
    eq(pdf.hasComparison, true);
    eq(pdf.hasVerifiedCert, true);
    ok(pdf.pageCount >= 2, "full report paginates cleanly across multiple pages");

    const rawPdf = Buffer.from(pdf.pdfArrayBuffer).toString("latin1");
    ok(rawPdf.startsWith("%PDF-"), "starts with %PDF-");
    ok(rawPdf.includes("/Subtype /Image"), "embeds thermal heatmap PNG image");
    ok(rawPdf.includes("Custom Pro Engineering Audit"), "custom title rendered");
    ok(rawPdf.includes("Acme Robotics"), "license org rendered");
    ok(rawPdf.includes("Design & Solver Assumptions"), "assumptions section rendered");
    ok(rawPdf.includes("Design Comparison & Delta Table"), "comparison table rendered");
    ok(rawPdf.includes("SolidSay Verified Accuracy Certificate"), "verified cert section rendered");
    ok(rawPdf.includes("a1b2c3d4e5f60718"), "SHA-256 digest rendered");
    ok(!rawPdf.includes("Indie ($49/mo)"), "old Indie ($49/mo) footer text removed");

    // Verify includeHeatmap: false omits image
    const noImg = E.generatePDFReport(d, res, null, elRes, { includeHeatmap: false, assumptions: false });
    const rawNoImg = Buffer.from(noImg.pdfArrayBuffer).toString("latin1");
    ok(!rawNoImg.includes("/Subtype /Image"), "includeHeatmap: false omits image");
    eq(noImg.hasAssumptions, false, "assumptions: false sets hasAssumptions false");
  });

  test("handles passive copper: null designs and caps extreme >200 C / >100% IR drop without leaking raw values", () => {
    // Passive design
    const passive = P.PRESETS.find(p => p.copper === null);
    const pRes = T.solveThermal(passive);
    const pEl = EL.solveElectrical(passive, pRes);
    const pPdf = E.generatePDFReport(passive, pRes, null, pEl, { includeHeatmap: false });
    const pRaw = Buffer.from(pPdf.pdfArrayBuffer).toString("latin1");
    ok(pRaw.includes("copper: null"), "passive PDF notes copper: null");

    // Extreme >200 C & >100% IR drop GPU Die
    const gpuDie = P.PRESETS.find(p => p.name === "GPU Die");
    const dExtreme = Object.assign({}, gpuDie, {
      railV: 0.8,
      copper: { traceWidthMm: 0.2, copperOz: 0.5, layers: 2, vias: 16 }
    });
    const exRes = T.solveThermal(dExtreme);
    const exEl = EL.solveElectrical(dExtreme, exRes);
    ok(exRes.peak > 1000, "sanity: raw GPU Die peak is >1000 C");
    ok(exEl.worstIrDropPct > 100, "sanity: raw IR drop pct is >100%");

    const exPdf = E.generatePDFReport(dExtreme, exRes, null, exEl, { includeHeatmap: false });
    const exRaw = Buffer.from(exPdf.pdfArrayBuffer).toString("latin1");
    ok(exRaw.includes(">200 degC"), "extreme PDF displays >200 degC model-limit cap");
    ok(exRaw.includes(">100% of rail"), "extreme PDF displays >100% of rail model-limit cap");
    ok(!exRaw.includes(exRes.peak.toFixed(1)), "extreme PDF never leaks raw >200 C peak Tj");
    ok(!exRaw.includes(exEl.worstIrDropPct.toFixed(2) + "%"), "extreme PDF never leaks raw >100% IR drop percentage");
  });
});
