# Alphatomy — Acquisition Readiness Status

**Last Verified:** `2026-12-04`  
**Live Showcase Route:** `/acquisition` (`#/acquisition`)  
**Commercial Status:** **`$0 Revenue`** · **`Open to Acquisition Offers`**

---

## Asset Readiness Summary

| Track | Verification Status | Evidence |
|---|---|---|
| Core 3D Engine (Male `2,301` + Female v3.0 `2,328` = `2,401` total) | **Verified / Passing** | Real WebGL renders captured (`02-explorer-3d-male.png`, `03-explorer-3d-female.png`); `app/female-atlas.test.ts` passes (`6/6`) |
| Curriculum, Labs & Exporter Suite (`16` domains, `280` ch, `1,458` MCQs) | **Verified / Passing** | Live Chromium renders across Split Study, Relationships, Practical Lab, Physiology, Educator (`04`–`08`); `npm run validate:all` passes |
| Acquisition Showcase & 8-Stop Guest Demo | **Verified / Passing** | `/acquisition` & `#/acquisition` tested at `1440x900` (`desktop`) and `390x844` (`mobile`) with zero horizontal overflow & zero console errors |
| Acquisition Enquiry DB Persistence (`D1` / `SQLite` / `Postgres`) | **Verified / Passing** | Worker D1 integration tests pass; live Express -> Cloud SQL PostgreSQL form submission verified (`ACQ-4C6BDC` persisted & cleaned) |
| Documentation & Marketplace Transfer Pack | **Complete** | `18+` verified buyer, IP, DB, security, deployment, walkthrough, and marketplace listing documents authored |
| Automated Test Suite & Edge Production Build | **Verified / Passing** | `135 / 135` `tsx --test` assertions passing; `npm run validate:all` passing; `npm run build:cf` clean |

---

## Known Unconfigured Buyer-Supplied Credentials (Intentional)
- `GEMINI_API_KEY`: Unset (deterministic offline scripts active cleanly for demos).
- `WHOP_API_KEY` / `WHOP_WEBHOOK_SECRET` / `WHOP_PRODUCT_*`: Unset until buyer attaches merchant account (`BILLING_ENABLED=false`).
- `ACQUISITION_CONTACT_EMAIL`: Optional server var for `mailto:` fallback sidebar.
- `VITE_FIREBASE_*` / `FIREBASE_SERVICE_ACCOUNT_JSON`: Buyer configures their own Firebase project post-transfer.
