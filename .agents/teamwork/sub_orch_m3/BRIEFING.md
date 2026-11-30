# Milestone M3 Briefing (`sub_orch_m3`)

## Objective
Implement Milestone M3: Preset Packs, Marketplace, Projects, Verified & Enterprise Engines strictly conforming to `PROJECT.md` and `ORIGINAL_REQUEST.md`.

## Exclusive File Ownership
- `preset-packs.js` (`window.SolidSayPresetPacks` / CJS)
- `marketplace.js` (`window.SolidSayMarketplace` / CJS)
- `projects.js` (`window.SolidSayProjects` / CJS)
- `verified.js` (`window.SolidSayVerified` / CJS)
- `enterprise.js` (`window.SolidSayEnterprise` / CJS)
- `tests/packs-projects-verified.test.js`

## Critical Invariants
- DO NOT modify `presets.js` or mutate `SolidSayPresets.PRESETS` (MUST remain exact length 50).
- DO NOT touch any file outside the exclusive ownership list.
- Zero-build, zero-cloud, pure vanilla UMD JS compatible with strict CSP (`connect-src 'self'`, `script-src 'self'`) and Node CJS tests.
- `compareProjects` output must be directly consumable by `exporters.js` `generatePDFReport(..., { comparison })`.
- `runVerifiedSuite` output must be directly consumable by `exporters.js` `generatePDFReport(..., { verifiedCert })`.
- `verified.js` SHA-256 must support `crypto.subtle.digest` with a pure-JS SHA-256 fallback for non-secure (`file://`) contexts.
