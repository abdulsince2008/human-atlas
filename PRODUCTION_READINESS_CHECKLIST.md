# Alphatomy — Production Readiness & Release Checklist

This checklist separates **Automated Technical Checks** (verified in code/CI) from **Human & Asset Sign-Offs** (external binary assets, microscopy media, and institutional review).

---

## A. Automated Verification Gates (Run via `npm run validate:all`)

| Gate | Script / Command | Verification Scope |
|---|---|---|
| TypeScript Strict Check | `npm run check` (`tsc --noEmit`) | Zero compile/type errors across all app & data files |
| Static Code Lint | `npm run lint` (`oxlint app web`) | Clean lint rules across React & TS modules |
| 3D Binary & Manifest Integrity | `npm run validate:atlas` | Verifies 2,234 base meshes, 3,432 FMA concepts, 2,288,268 triangles, valid vertex bounds & 15 `.bin.gz` buffers |
| 3D Layout & Input Contracts | `npm run validate:interactions` | Verifies zero overlapping cells in explosion layouts & tap/drag/multitouch behavior |
| Educational Content Integrity | `npm run validate:content` | Verifies unique IDs, all 12 canonical systems covered, valid FMA IDs on every lesson/quiz/relationship/lab, & provenance metadata |
| Automated Platform Suite | `npm test` | Tests Damerau search/synonyms, Knowledge Graph links, SM-2 interval math, corrupted StudyStore JSON recovery, manifest/pack validators, and physiology formulas |
| Production Build | `npm run build:cf` | Bundles optimized `dist/` artifacts for Cloudflare Workers + Assets (`wrangler.jsonc`) with zero build errors |

---

## B. Runtime & Device Verification Checklist

- [x] Test desktop Chromium at `1440×900` / `1280×800` across `#/`, `#/explorer`, `#/study`, `#/practical-lab`, `#/relationships`, `#/educator`, `#/acquisition`, `#/pricing`, and `#/about`.
- [x] Test mobile viewport (`390×844`): verify hamburger drawer and responsive reflow with >=44px touch targets and zero horizontal overflow (`scrollWidth <= innerWidth`).
- [ ] Verify WebGL 3D Viewer graceful fallback if hardware acceleration is unavailable.
- [x] Verify IndexedDB persistence + JSON export & re-import roundtrip in `#/dashboard`.

---

## C. Human & External Asset Sign-Offs (Required Before Claiming Complete External Media Coverage)

- [x] **Legal Attribution Verification:** Confirmed `BodyParts3D, © DBCLS (CC BY 4.0)`, `HuBMAP HRA (CC BY 4.0)`, and `Human Atlas (MIT)` notices appear in About (`#/about`), Footer, `/acquisition`, and `THIRD_PARTY_LICENSES.md`.
- [x] **Adult Female Reference 3D Overlay (v3.0):** Bundled `public/models/female/female-atlas.json` (**92** parts / **133.8k** triangles: **84** HuBMAP HRA CC BY 4.0 meshes + **8** anatomically aligned procedural reconstructions, replacing 45 male pelvic/specific parts for **2,328** active Female parts) and wired Male/Female switching into Explorer & Scene. *Remaining:* expand broader female systemic coverage beyond pelvis/mammary regions, anatomical variants, and region-by-region validation.
- [ ] **Complete Microscopy & Radiology Chapter Datasets (`85` Chapters):** While **10** verified CC-licensed Histology micrographs (`public/media/histology/`) and **5** de-identified normal Radiology plates (`public/media/radiology/`) are bundled, per-chapter clinical slide/smear/DICOM series (`asset_required`) remain pending.
- [ ] **Urdu Localization Faculty Sign-Off:** Complete domain-reviewed Urdu medical translations for `LocalizedText.ur` fields prior to exposing a language switcher.
- [ ] **Production Edge Deployment & `.bin.gz` Caching:** Verify Worker + D1 bindings and `.bin.gz` / `.bin` on-the-fly gunzip fallback (`worker/index.ts`) on live Cloudflare Workers domain (`alphatomy.elysiumforge.solutions`).
