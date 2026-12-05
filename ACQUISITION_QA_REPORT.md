# Alphatomy — Final Acquisition QA Report

**Audit & QA Completion Date:** `2026-12-04`  
**Build & Runtime Target:** Vite 6 + React 19 + Cloudflare Workers/D1 + Express/PostgreSQL Parity

---

## 1. Automated Verification Results (Observed After Last Code Change)

| Check Command / Gate | Result | Notes |
|---|---|---|
| `find app server worker -name "*.test.ts" -print0 \| xargs -0 npx --yes tsx --test` | **PASS (`135 / 135`)** | `0` failed, `0` skipped. Includes repaired `app/female-atlas.test.ts` (`.bin.gz` decompression), `app/commercial/acquisition-enquiry.test.ts`, and `worker/app.test.ts` acquisition D1 + rate-limit tests. |
| `npm run validate:all` | **PASS** | License validator (`validate:licenses`), inventory parity (`2,401` distinct bundled meshes, `2,301` Male / `2,328` Female), and `scripts/test-platform.mjs` all green. |
| `npm run build:cf` | **PASS** | Vite production bundle + Workbox PWA (`dist/index.html`, `dist/assets/AcquisitionPage-*.js`, `dist/sw.js`). |
| `compile_applet` + `lint_applet` | **PASS** | Zero TypeScript errors, zero lint errors. |

---

## 2. Live Browser & Visual Verification (`playwright-cli` Chromium)

Verified against running dev server (`http://localhost:3000`):
- **Home Overview (`/#/?autostart=1`)**: Clean typography, sharp hero preview, zero clipped buttons, zero console errors.
- **3D Male Explorer (`/#/explorer?autostart=1`) at `1440x900` & `1280x800`**: Verified CSS header fix (`globals.css`)—`Male | Female` switcher no longer overlaps `< Dissect` or action toolbar; `2,301` active meshes loaded (`2,296` visible); `scrollWidth === innerWidth` (`overflow: false`).
- **3D Female Overlay v3.0 (`/#/explorer?sex=female&autostart=1`)**: Live switch loads `2,328` active female meshes with transparent mixed-layer disclosure badge and optional Placenta (`8` meshes) toggle.
- **Connected Split Study (`/#/study?concept=FMA7088&system=cardiovascular&autostart=1`)**: Synchronized 3D Heart + surrounding arteries rendered in WebGL pane alongside Simple/Standard/Deep clinical notes.
- **Structure Relationships (`/#/relationships?autostart=1`), Practical Lab (`/#/practical-lab?autostart=1`), Physiology (`/#/physiology?autostart=1`), Educator (`/#/educator?autostart=1`)**: Verified rendering, crisp contrast, zero broken assets.
- **Acquisition Page (`/acquisition` & `#/acquisition`) at `1440x900` & `390x844`**:
  - All 4 gallery screenshots rendered with `naturalWidth: 1440` (`complete: true`).
  - Zero horizontal overflow on both `1440px` desktop and `390px` mobile.
  - Real browser form submission tested end-to-end -> Cloud SQL PostgreSQL schema synchronized via Drizzle (`acquisition_enquiries`), confirmed UI reference card rendered (`ACQ-4C6BDC`), database row verified via `ExecuteSql`, then test row removed so buyer inbox begins clean.
  - Zero console errors and zero broken network requests after schema sync.

---

## 3. Defects Fixed During Acquisition Hardening

1. **Test Suite Repair (`app/female-atlas.test.ts`)**: Updated mesh existence check to read & `gunzipSync` `.bin.gz` files (`female-0.bin.gz`) following compressed static asset migration.
2. **Explorer Narrow-Desktop Header Layout (`app/globals.css`)**: Added gap & flex distribution safeguards for `768px–1360px` so the Male/Female sex toggle never collides with `< Dissect`.
3. **Documentation & Attribution Reconciliation**: Synchronized `README.md`, `THIRD_PARTY_LICENSES.md`, `PRODUCTION_READINESS_CHECKLIST.md`, `REMAINING_TASKS.md`, `public/ATTRIBUTION.md`, and `app/pages/AboutPage.tsx` with exact repository counts (`2,401` total meshes, `92` female v3.0 parts, `32` oEmbed-verified topic lectures vs `0 / 267` per-chapter external storyboard URLs, `0 / 267` faculty reviews).
4. **Cloud SQL Schema Parity (`src/db/schema.ts` -> Cloud SQL)**: Pushed `acquisition_enquiries` table cleanly via `cloudsql.UpdateSchema` so both D1/SQLite and PostgreSQL backends persist `/acquisition` leads reliably.
