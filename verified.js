/* SolidSay — Validated-Accuracy Suite ("SolidSay Verified", v1.0.0)
 * Runs ThermoBench-5, ElectroBench-3, live 32x32 vs 64x64 grid refinement,
 * calibration/derating envelope, and deterministic SHA-256 certificate digest
 * (Web Crypto API with FIPS 180-4 pure-JS fallback for file:// / offline use).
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
    root.SolidSayVerified = factory(
      root.SolidSayPresets,
      root.SolidSayThermal,
      root.SolidSayElectrical
    );
  }
})(typeof self !== "undefined" ? self : this, function (P, T, EL) {
  "use strict";
  if (!P) throw new Error("verified.js needs presets.js loaded first");
  if (!T) throw new Error("verified.js needs thermal-solver.js loaded first");
  if (!EL) throw new Error("verified.js needs electrical-solver.js loaded first");

  // FIPS 180-4 SHA-256 constants
  var SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function utf8ToBytes(str) {
    var s = String(str);
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(s);
    }
    var bytes = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) {
        bytes.push(c);
      } else if (c < 0x800) {
        bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        var c2 = s.charCodeAt(++i);
        var cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        bytes.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
      } else {
        bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return new Uint8Array(bytes);
  }

  function rotr(x, n) {
    return (x >>> n) | (x << (32 - n));
  }

  function sha256PureJs(input) {
    var msg = input instanceof Uint8Array ? input : utf8ToBytes(input);
    var bitLen = msg.length * 8;
    var padLen = ((msg.length + 9 + 63) & ~63);
    var buf = new Uint8Array(padLen);
    buf.set(msg);
    buf[msg.length] = 0x80;

    var hi = Math.floor(bitLen / 0x100000000);
    var lo = bitLen >>> 0;
    buf[padLen - 8] = (hi >>> 24) & 0xff;
    buf[padLen - 7] = (hi >>> 16) & 0xff;
    buf[padLen - 6] = (hi >>> 8) & 0xff;
    buf[padLen - 5] = hi & 0xff;
    buf[padLen - 4] = (lo >>> 24) & 0xff;
    buf[padLen - 3] = (lo >>> 16) & 0xff;
    buf[padLen - 2] = (lo >>> 8) & 0xff;
    buf[padLen - 1] = lo & 0xff;

    var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    var h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    var w = new Int32Array(64);

    for (var offset = 0; offset < padLen; offset += 64) {
      for (var i = 0; i < 16; i++) {
        var j = offset + i * 4;
        w[i] = (buf[j] << 24) | (buf[j + 1] << 16) | (buf[j + 2] << 8) | buf[j + 3];
      }
      for (var i2 = 16; i2 < 64; i2++) {
        var s0 = rotr(w[i2 - 15], 7) ^ rotr(w[i2 - 15], 18) ^ (w[i2 - 15] >>> 3);
        var s1 = rotr(w[i2 - 2], 17) ^ rotr(w[i2 - 2], 19) ^ (w[i2 - 2] >>> 10);
        w[i2] = (w[i2 - 16] + s0 + w[i2 - 7] + s1) | 0;
      }

      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (var r = 0; r < 64; r++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (h + S1 + ch + SHA256_K[r] + w[r]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) | 0;

        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }

      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }

    var words = [h0, h1, h2, h3, h4, h5, h6, h7];
    var hex = "";
    for (var k = 0; k < words.length; k++) {
      hex += (words[k] >>> 0).toString(16).padStart(8, "0");
    }
    return hex;
  }

  function sha256Hex(str, opts) {
    var forcePureJs = Boolean(opts && opts.forcePureJs);
    var bytes = utf8ToBytes(str);
    if (!forcePureJs && typeof globalThis !== "undefined" && globalThis.crypto && globalThis.crypto.subtle && typeof globalThis.crypto.subtle.digest === "function") {
      try {
        return globalThis.crypto.subtle.digest("SHA-256", bytes).then(function (ab) {
          var arr = new Uint8Array(ab);
          var out = "";
          for (var i = 0; i < arr.length; i++) {
            out += arr[i].toString(16).padStart(2, "0");
          }
          return out;
        }).catch(function () {
          return sha256PureJs(bytes);
        });
      } catch (_) {
        return Promise.resolve(sha256PureJs(bytes));
      }
    }
    return Promise.resolve(sha256PureJs(bytes));
  }

  function canonicalStringify(val) {
    if (val === null || typeof val !== "object") {
      return JSON.stringify(val);
    }
    if (Array.isArray(val)) {
      return "[" + val.map(canonicalStringify).join(",") + "]";
    }
    var keys = Object.keys(val).sort();
    var parts = [];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (val[k] === undefined) continue;
      parts.push(JSON.stringify(k) + ":" + canonicalStringify(val[k]));
    }
    return "{" + parts.join(",") + "}";
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function runVerifiedSuite(design, opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    var d = P.sanitizeDesign(design || {}).design;
    var tb = T.runThermoBench5();
    var eb = EL.runElectroBench3();

    var r32 = T.solveThermal(d, { grid: 32 });
    var r64 = T.solveThermal(d, { grid: 64 });
    var tj32 = round2(r32.peak);
    var tj64 = round2(r64.peak);
    var deltaC = round2(Math.abs(r64.peak - r32.peak));
    var riseRef = Math.max(1, Math.abs(r64.peak - d.amb));
    var pctDiff = round2((Math.abs(r64.peak - r32.peak) / riseRef) * 100);
    var maxPctDiff = typeof options.maxGridPctDiff === "number" ? options.maxGridPctDiff : 10.0;
    var gridPass = Boolean(
      r32.converged &&
      r64.converged &&
      r32.localResidual < T.RESIDUAL_LIMIT &&
      r64.localResidual < T.RESIDUAL_LIMIT &&
      (pctDiff <= maxPctDiff || deltaC <= 2.0)
    );

    var offsetC = (typeof options.calibrationOffsetC === "number" && isFinite(options.calibrationOffsetC))
      ? options.calibrationOffsetC : 0;
    var deratingMarginC = (typeof options.deratingMarginC === "number" && isFinite(options.deratingMarginC))
      ? options.deratingMarginC : 0;
    var adjustedTjC = round2(r64.peak + offsetC + deratingMarginC);

    var verified = Boolean(tb.allPass && eb.allPass && gridPass);
    var timestamp = typeof options.timestamp === "string" && options.timestamp ? options.timestamp : new Date().toISOString();
    var designName = d.presetName || (d.gen + " " + d.W + "x" + d.D + "mm");

    var gridRefinement = {
      tj32: tj32,
      tj64: tj64,
      deltaC: deltaC,
      pctDiff: pctDiff,
      residual32: r32.localResidual,
      residual64: r64.localResidual,
      pass: gridPass
    };

    var calibration = {
      offsetC: offsetC,
      deratingMarginC: deratingMarginC,
      adjustedTjC: adjustedTjC,
      adjustedTjDisplay: T.formatPeakTjShort(adjustedTjC)
    };

    var canonicalPayload = {
      version: "1.0",
      verified: verified,
      timestamp: timestamp,
      designName: designName,
      designFingerprint: {
        gen: d.gen, W: d.W, D: d.D, fins: d.fins, finH: d.finH, finT: d.finT, baseT: d.baseT,
        dies: d.dies, power: d.power, amb: d.amb, air: d.air, mat: d.mat, rjc: d.rjc,
        railV: d.railV, copper: d.copper
      },
      thermoBench: {
        pass: tb.allPass,
        cases: tb.cases.map(function (c) {
          return { id: c.id, pass: c.pass, errPct: round2(c.errPct) };
        })
      },
      electroBench: {
        pass: eb.allPass,
        cases: eb.cases.map(function (c) {
          return { id: c.id, pass: c.pass, errPct: round2(c.errPct) };
        })
      },
      gridRefinement: {
        tj32: tj32,
        tj64: tj64,
        deltaC: deltaC,
        pctDiff: pctDiff,
        pass: gridPass
      },
      calibration: {
        offsetC: offsetC,
        deratingMarginC: deratingMarginC,
        adjustedTjC: adjustedTjC
      }
    };

    var summary = (verified ? "VERIFIED PASS: " : "VERIFICATION INCOMPLETE: ") +
      "ThermoBench-5 " + (tb.allPass ? "PASS" : "FAIL") + ", " +
      "ElectroBench-3 " + (eb.allPass ? "PASS" : "FAIL") + ", " +
      "Grid 32^2 vs 64^2 delta " + deltaC.toFixed(2) + " C (" + pctDiff.toFixed(2) + "%), " +
      "Adjusted Tj " + T.formatPeakTjShort(adjustedTjC) + ".";

    return sha256Hex(canonicalStringify(canonicalPayload), { forcePureJs: Boolean(options.forcePureJs) }).then(function (digestSha256) {
      return {
        version: "1.0",
        verified: verified,
        timestamp: timestamp,
        designName: designName,
        thermoBench: {
          pass: tb.allPass,
          allPass: tb.allPass,
          cases: tb.cases,
          ms: tb.ms
        },
        electroBench: {
          pass: eb.allPass,
          allPass: eb.allPass,
          cases: eb.cases,
          worstErrPct: eb.worstErrPct,
          ms: eb.ms
        },
        gridRefinement: gridRefinement,
        calibration: calibration,
        digestSha256: digestSha256,
        summary: summary
      };
    });
  }

  return {
    sha256PureJs: sha256PureJs,
    sha256Hex: sha256Hex,
    canonicalStringify: canonicalStringify,
    runVerifiedSuite: runVerifiedSuite
  };
});
