# Explorer 2 (`m1_iter1_exp2`) Handoff — Milestone M1 (Config & Offline Licensing)

## 1. Exact Content Security Policy (CSP) in `index.html`

Located at `index.html:14-17` (via `<meta http-equiv="Content-Security-Policy">`, since GitHub Pages cannot set HTTP headers):

```html
<meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self';" />
```

**Implications for M1 (`monetization-config.js`, `license.js`):**
- `connect-src 'self'` and `form-action 'self'` strictly forbid outbound `fetch`/`XHR` or cross-origin form POSTs (e.g. to Stripe APIs).
- Outbound Stripe Payment Links (`https://buy.stripe.com/...`), partner/affiliate URLs, GitHub Sponsors, Ko-fi, YouTube, and `mailto:` links MUST be plain anchor links (`<a href="..." target="_blank" rel="noopener noreferrer">`) or `window.open`, never `fetch` or `<form action="https://...">`.
- License verification in `license.js` MUST be 100% offline using Web Crypto API (`crypto.subtle`) with an embedded ECDSA P-256 public JWK — zero network calls.
- `index.html:8` also sets `<meta name="referrer" content="strict-origin-when-cross-origin" />`.

---

## 2. Existing Branding, Pricing, Plans, URLs, and Contact Info

### Branding & Copy
- **Product Name:** `SolidSay` (stylized in topbar as `<b>Solid<span>Say</span></b>`)
- **Tagline / Title (`index.html:10,27,472`, `README.md:1`):** `SolidSay — Offline 3D Model & Thermal Design Studio`
- **Topbar Version Tag (`index.html:476`):** `v3 Power-Integrity Engine`
- **Footer Engine Note (`index.html:782`):** `Built on the SolidSay v25 offline engine`
- **Meta Description (`index.html:7`):** `SolidSay turns plain words into printable 3D models — chips, boards, heatsinks and enclosures — with a built-in thermal solver. 100% offline, no cloud.`
- **On-Device Promise (`index.html:480,769,788-794`):** `100% On-Device Solve · 0 Cloud Calls`, `Zero cloud egress. All simulations and exports execute 100% on this device.`, `Air-gapped by design`.

### URLs & Contact Info Found in Repo
- **Live GitHub Pages URL (`index.html:9,13,21,25`, `README.md:3`):** `https://kayers523-alt.github.io/solidsay/`
- **GitHub Repo URL (`git remote -v`):** `https://github.com/Kayers523-alt/solidsay` (remote `origin`: `https://github.com/Kayers523-alt/solidsay.git`)
- **Contact Emails:** None exist anywhere in `index.html`, `app.js`, `README.md`, or `exporters.js`. `monetization-config.js` should define clean, clearly documented placeholder/convention emails (e.g. `hello@solidsay.dev`, `creators@solidsay.dev`, `edu@solidsay.dev`, `sponsors@solidsay.dev` or similar — matching `EXTERNAL_LINKS`: `contactEmail`, `creatorEmail`, `eduEmail`, `sponsorEmail`).
- **Social / Sponsorship / Video Links:** None exist yet in the repo. `EXTERNAL_LINKS` should hold `repoUrl: "https://github.com/Kayers523-alt/solidsay"`, plus clearly marked placeholder/configurable URLs for `githubSponsors` (e.g. `https://github.com/sponsors/Kayers523-alt`), `kofi`, and `youtubeChannel`.

### Existing Plan / Pricing Copy in `index.html`
1. **Export & Plans Tab (`index.html:750-770`) — "Commercial Plans — Verified 100% Local Licensing":**
   - **Free Maker** — `$0 forever`: "100% on-device steady-state solver, parametric generators, 50 hardware presets, watertight .STL and .GLB export."
   - **Indie** — `$49 /mo`: "Unlimited local solves, high-heat ProtoFlow presets, KiCad .kicad_pcb S-expression parser, compact thermal model (CTM-JSON), and auto-optimization loops."
   - **Verified Report Pack** — `$99 one-time`: "Single-page PDF regression record with parameter diffs, thermal drops, and a per-design local-residual verification."
2. **Air-Gap Modal (`index.html:795`):**
   - **Enterprise SDK** — `$15k–$50k/yr`: "for teams embedding thermal checks inside their own CAD or EDA tools — deployed inside your network, under your control."
3. **Export Buttons (`index.html:734-735`):**
   - `Download .STL` subtitle: `Production mesh · Maker plan`
   - `Thermal audit PDF` subtitle: `1-page report · Verified Pack`
4. **Gate Modal (`index.html:804-815`):**
   - Currently says "Planned pricing — not live" / "Payments are not turned on." (Will be replaced in M4.)

**Consistency Note for `monetization-config.js`:**
- Keep `verifiedReportPack` aligned with `$99` (`one-time`) and Enterprise framing aligned with `$15k–$50k/yr` (with a Stripe deposit SKU `enterpriseDeposit`), while providing all required `STRIPE_LINKS` SKUs from `PROJECT.md`:
  `proMonthly`, `proLifetime`, `verifiedReportPack`, `verifiedAddon`, `presetPackGpu`, `presetPackPower`, `presetPackLed`, `marketplaceEnclosures`, `marketplaceHeatsinks`, `marketplaceBoards`, `team5Seats`, `enterpriseDeposit`, `eduClassroomPack`, `eduDepartmentPack`, `customWorkDeposit`, `sponsorSlot`, `donationOneTime`.

---

## 3. Preset Identification, Loading & URL Parameters in `app.js`

- **`?preset=` query parameter:** **Does NOT exist yet** in `app.js`.
- **Current URL state mechanism (`app.js:458-495`):** Only URL hash permalinks `#<base64(JSON)>` via `writeHash()` and `readHash()`, called once on init (`app.js:906-907`).
- **How presets are identified & loaded (`app.js:607-648`, `presets.js`):**
  - `P.FAMOUS_BOARDS` (9 entries) — every entry has a string `id`:
    - `'pi5'` (Raspberry Pi 5)
    - `'esp32'` (ESP32-S3 DevKit)
    - `'orin'` (NVIDIA Orin Nano)
    - `'mi300x'` (AMD MI300X)
    - `'nema17'` (NEMA-17 Bracket)
    - `'preset_eth_gateway'` (Industrial Ethernet + CAN-FD Gateway)
    - `'preset_robot_io_24v'` (Industrial 24 V Robot Peripheral I/O Controller)
    - `'preset_robot_joint_foc'` (Hollow-Shaft Robot Joint FOC Controller)
    - `'preset_drone_fc_305'` (30.5 mm Drone Flight Controller + 4-in-1 ESC)
  - `P.PRESETS` (exact length `50`) — loaded by numeric array index `0..49` in `#presetSelect`. Only indices `46..49` (the 4 ProtoFlow boards) have an `id` property; indices `0..45` have `name` (no `id`).
  - Both load via `P.designFromPreset(preset, S)` → `replaceStateInPlace(S, d)` → `refresh(false)`.
- **Implication for `TUTORIALS` in `monetization-config.js`:**
  - Use valid `FAMOUS_BOARDS` IDs (e.g. `"pi5"`, `"mi300x"`, `"orin"`, `"esp32"`, `"nema17"`, `"preset_drone_fc_305"`, `"preset_eth_gateway"`) as `presetKey` values so M4's `?preset=<presetKey>` deep-link handler resolves every tutorial cleanly against `P.FAMOUS_BOARDS` (and/or `P.PRESETS` index/name).

---

## 4. `localStorage` Keys & Storage Helpers in `app.js`

- **Existing keys:** Only **one** `localStorage` key exists in `app.js`:
  - `STATE_HISTORY_KEY = "solidsay_state_ring_v2"` (`app.js:33-41`) — stores a JSON array of the last 10 simulation states inside a `try { localStorage.setItem(...); } catch (e) {}` guard.
- **No generic storage wrapper** exists in `app.js`.
- **Naming convention:** `solidsay_<feature>_v<N>`, matching `PROJECT.md`'s `STORAGE_KEY = "solidsay_license_v1"` for `license.js`.
- **Note for `license.js`:** Always accept an optional `storage` parameter (defaulting to `typeof localStorage !== "undefined" ? localStorage : null`) and wrap `getItem`/`setItem`/`removeItem` in `try/catch` so it works cleanly in Node unit tests (with an in-memory mock storage) and in privacy-restricted browsers.

---

## 5. `PARTS_CATALOG`, Print Services & Design Dimensions

### `PARTS_CATALOG` (`presets.js:59-127`)
- **Not directly referenced in `app.js`** (only `cu_weight_05oz`, `cu_weight_1oz`, `cu_weight_2oz` IDs are passed via `data-part` buttons to `P.previewSwap` at `app.js:681-682`).
- **24 entries** across 5 `kind` values: `"tim"`, `"heatsink"`, `"fan"`, `"package"`, `"copper"`.
- **Entry schema:**
  ```js
  {
    id: string,           // e.g. "tim_3m_8810", "hs_fischer_sk89", "fan_noctua_nfa4x10_5v", "cu_weight_2oz"
    kind: string,         // "tim" | "heatsink" | "fan" | "package" | "copper"
    mfr: string,          // e.g. "3M", "Fischer Elektronik", "Noctua", "IPC-4562", "—"
    mpn: string,          // e.g. "8810", "SK 89 75 SA", "(none)"
    desc: string,         // human description (NOTE: property is `desc`, NOT `name`!)
    priceUSD: number,     // numeric USD estimate
    distributor: { name: string, query: string } | null
  }
  ```
- **Distinct `distributor.name` values in `PARTS_CATALOG`:**
  - `"DigiKey"`
  - `"LCSC"`
  - `"Retail"`
  - `"JLCPCB / PCBWay"`
  - `null` (for `tim_dry_contact`, `hs_al6061_machined`, `hs_c110_skived`)
- **Important for `buildPartAffiliateUrl(part)` in `monetization-config.js`:**
  - `PARTS_CATALOG` entries have `desc` (not `name`), plus `mfr` and `mpn`. When returning `{ name, mfr, mpn, distributor, priceUSD, url }`, derive `name` from `part.name || part.desc || (part.mfr + " " + part.mpn)`.
  - Handle all 5 distributor cases cleanly:
    - `"DigiKey"` → `PARTNER_LINKS.digikey` + encoded `query`
    - `"LCSC"` → `PARTNER_LINKS.lcsc` + encoded `query`
    - `"JLCPCB / PCBWay"` → `PARTNER_LINKS.jlcpcb` (or `pcbway`)
    - `"Retail"` → fallback search URL (e.g. DigiKey or generic search with encoded `query`)
    - `null` → fallback to `PARTNER_LINKS.jlc3dp` or `null`/safe URL (handle gracefully without throwing).

### Print Services & Design Dimensions
- **No existing print service references** (`jlc3dp`, `craftcloud`) exist in `app.js` or `index.html`.
- **Design object fields (`presets.js:140-153`):**
  - Dimensions (mm): `W` (width, default `85`), `D` (depth, default `56`), `finH` (`12`), `baseT` (`3`), `encH` (`0` = auto).
  - Height calculation for bounding box (`dimensionsMm`): for `heatsink`/`chiplet`, approximate Z height is `(design.baseT || 3) + (design.finH || 0)`; for `enclosure`, `design.encH || 25`; otherwise `design.baseT || 10`.
  - Materials (`P.MATERIALS`): `"fr4"` (`FR4`), `"aluminum"` (`Al 6061-T6`), `"copper"` (`Cu C110`).
  - Generators (`P.GENERATORS`): `"heatsink"`, `"enclosure"`, `"chiplet"`, `"bracket"`, `"pcb"`.

---

## 6. Repository Structure & Runtime Check

- **`tools/` directory:** Does **NOT** exist yet. Must be created for `tools/keygen.js`.
- **`package.json`:** Does **NOT** exist (zero-build, zero-dependency repo). Do NOT add unnecessary npm dependencies.
- **Node.js runtime:** `v22.23.5`, with `globalThis.crypto` and `globalThis.crypto.subtle` available natively (Web Crypto ECDSA P-256 works out of the box in both Node and modern browsers).
- **Important Testing Discovery (`tests/run-tests.js` & `tests/harness.js`):**
  - `tests/run-tests.js` auto-discovers all `*.test.js` files in `tests/` and runs them **synchronously**, printing pass/fail totals and exiting immediately after `require()` returns!
  - `tests/harness.js` `test(name, fn)` does **not** `await` async functions.
  - Therefore, in `tests/license-config.test.js`, either:
    1. Keep synchronous assertions inside `h.test(...)` and ensure async `verifyLicenseKey` tests are also properly verified (e.g., if `license.js` provides Web Crypto async `verifyLicenseKey`, note that Node's `tests/run-tests.js` will finish its synchronous `console.log` before microtasks settle unless `tests/license-config.test.js` handles async completion cleanly or exits non-zero on unhandled rejection — Planner/Worker should design `tests/license-config.test.js` carefully so `node tests/run-tests.js` reliably catches async failures without breaking the existing 51 tests!).
