# Alphatomy — Acquisition Readiness Audit Report

**Audit Date:** 2026-12-04  
**Product Name:** Alphatomy  
**Live Deployment Target:** `https://alphatomy.elysiumforge.solutions/` (`wrangler.jsonc` Worker `human-atlas`)  
**Repository Target:** Private Standalone Repository (seller-controlled private GitHub mirror prior to buyer transfer)  
**Revenue / Traction State:** Pre-revenue (`$0` verified revenue; live commercial checkout disabled pending owner confirmation & Merchant of Record approval)  

---

## 1. Audited Application Inventory (27 Existing Routes + 1 Planned `/acquisition`)

| Route Hash / Path | Component | Purpose | Access / Login Required |
|---|---|---|---|
| `#/` | `HomePage` | Platform gateway, track chooser, unified search, 16-subject & 12-system browser | Public guest |
| `#/explorer` | `ExplorerView` | Real-time 3D WebGL anatomy viewer (2,301 Male / 2,328 Female parts + 8 optional pregnancy) | Public guest |
| `#/study` | `UniversalStudyWorkspace` | Split-screen study workspace syncing 3D viewport with notes, relationships, quizzes, readings & videos | Public guest |
| `#/learn` | `LearnPage` | 16 biomedical domains, 267 curriculum chapters + 12 anatomical lessons (28 topics) | Public guest |
| `#/syllabus` | `SyllabusNavigatorPage` | 13 global curriculum alignment frameworks + custom syllabus text/file matcher | Public guest |
| `#/systems` | `SystemsPage` | Canonical body systems & FMA ontology structure directory | Public guest |
| `#/relationships` | `RelationshipsPage` | 58 verified anatomical/physiological spatial relationships with 3D vector overlays | Public guest |
| `#/practical-lab` | `PracticalLabPage` | Timed 3D Spotter Practical Lab with structure pinpointing & weak-concept tracking | Public guest |
| `#/quiz` | `QuizPage` | 43 core anatomy questions + 1,415 chapter MCQs with adaptive remediation | Public guest |
| `#/physiology` | `PhysiologyPage` | 5 live quantitative physiological simulators + 1 planned Endocrine slot | Public guest |
| `#/histology` | `HistologyPage` | 10 CC-licensed light microscopy plates with 1x–4x zoom viewer | Public guest |
| `#/clinical` | `ClinicalPage` | 10 regional clinical correlation cases linked to 3D views & self-checks | Public guest |
| `#/present` | `PresentationStudioPage` | Deterministic 3D lecture studio, caption timeline editor & WebM recorder | Public guest |
| `#/educator` | `EducatorPage` | Course sequence planner, `.pptx` / `.pdf` / `.md` exporter, classrooms & teacher referral panel | Mixed (local planner public; classroom/referral sync optional Sign-In) |
| `#/dashboard` | `DashboardPage` | Local IndexedDB analytics, streaks, Recharts progress charts, JSON export/import/reset | Public guest |
| `#/revision` | `RevisionPage` | SM-2 spaced repetition flashcard deck + study bookmarks | Public guest |
| `#/bookmarks` | `RevisionPage` (tab) | Saved anatomical structures & study bookmarks | Public guest |
| `#/atlases` | `AtlasManagerPage` | 3D atlas bundle coverage, FMA ontology diagnostics & gap disclosure matrix | Public guest |
| `#/search` | `SearchPage` | Cross-domain discovery search across meshes, FMA concepts, lessons, videos & MCQs | Public guest |
| `#/tools` | `AllToolsPage` | Categorized platform utility index across all 27 routes | Public guest |
| `#/about` | `AboutPage` | Dataset provenance, license attribution, coverage transparency & offline storage notes | Public guest |
| `#/features` | `FeaturesPage` | Public feature overview & pre-launch capability showcase | Public guest |
| `#/pricing` | `PricingPage` | Subscription tier architecture (Free Explorer, draft Student/Educator Plus, sandbox mode) | Public guest |
| `#/terms`, `#/privacy`, `#/refunds`, `#/contact` | Legal & support pages | Commercial policy pages & runtime owner-contact disclosure | Public guest |
| `#/acquisition` / `/acquisition` | `AcquisitionPage` *(to build in Phase 3)* | Buyer due-diligence overview, guided demo launcher, screenshots, IP/tech summary & enquiry form | Public guest |

---

## 2. Architecture & Runtime Split Observed

1. **Primary Production Target (Cloudflare Workers + D1 + Assets):** `wrangler.jsonc` serves built static assets (`./dist`) with `not_found_handling: "single-page-application"`, intercepts `/api/*` via `worker/app.ts`, and decompresses `.bin.gz` 3D geometry chunks on-the-fly for legacy `.bin` requests via `DecompressionStream('gzip')` in `worker/index.ts`. Worker state (`accounts`, `billing_transactions`, `processed_webhook_events`, `affiliate_commission_ledger`, `teacher_referral_profiles`) persists in Cloudflare D1 (`migrations/0001_init.sql`, `migrations/0002_teacher_referrals.sql`).
2. **Local Development & Node Fallback (`server.ts`):** Express 5 server mounts Vite in dev (`hmr: false`, custom `/@vite/client` WebSocket error patch), serves local SQLite (`server/billing-store.ts` via `node:sqlite`) by default or Cloud SQL PostgreSQL (`src/db/schema.ts` + `server/pg-billing-store.ts`) when `SQL_SSL` / `DATABASE_URL` is configured, and replicates the `.bin -> .bin.gz` gunzip fallback.
3. **Client Workspace & Persistence (`app/`):** React 19 + TypeScript 5.9 + Three.js merged-batch `DataTexture` renderer + Tailwind CSS v4 + Base UI / shadcn primitives + IndexedDB (`Anatomy360StudyDB`) with optional Firebase Auth + Firestore classrooms (`firestore.rules` set to default-deny for unauthenticated/unowned reads).

---

## 3. Verified Codebase, Data & Security Findings

| ID | Severity | Area | Verified Finding | Required Action |
|---|---|---|---|---|
| **AUD-01** | **High** | Automated Tests | `app/female-atlas.test.ts:45` FAILS under `npx tsx --test`: asserts uncompressed `public/models/female/female-0.bin` exists, whereas the repository stores compressed `public/models/female/female-0.bin.gz`. (All other 128 unit tests across 26 files pass.) | Update test to resolve `.bin` or decompress `.bin.gz` (matching `scripts/validate-platform-registries.mjs`) while preserving byte-length integrity assertions. |
| **AUD-02** | **High** | Documentation Truthfulness | `public/ATTRIBUTION.md` still describes HuBMAP female anatomy as *"Historical assets (not included in the current release)"* referencing an old 888-mesh GLB, contradicting the bundled 92-part Female v3.0 overlay (`2,328` active female parts). | Update `public/ATTRIBUTION.md` to accurately document BodyParts3D 4.0 + 4 multi-layer HuBMAP overlays (`2,401` distinct bundled parts). |
| **AUD-03** | **High** | Documentation Truthfulness | `PRODUCTION_READINESS_CHECKLIST.md` line 33 and `REMAINING_TASKS.md` line 9 state an outdated **79-part** (`71 + 8`) Female overlay and old **"Anatomy 360"** title, whereas live code bundles **92** parts (`84 + 8`). `README.md` §Cloudflare Pages Deployment falsely says *"Anatomy 360 compiles to a purely static bundle"* on Cloudflare Pages instead of documenting Cloudflare Workers + D1 + Assets (`wrangler.jsonc`). | Update `PRODUCTION_READINESS_CHECKLIST.md`, `REMAINING_TASKS.md`, and `README.md` to reflect Alphatomy's current architecture and exact verified asset counts. |
| **AUD-04** | **Medium** | UI / Marketing Accuracy | `app/pages/AboutPage.tsx:62` says `0 external videos are marked verified` without nuance, contradicting `validate:content` (`32 verified YouTube videos` in `app/data/video-resources.ts`) and Study Workspace UI (`4 verified videos`). | Clarify in `AboutPage.tsx` and `REMAINING_TASKS.md`: 0 chapter-level storyboard slots claim pre-verified videos (`unavailable_fallback_script`), whereas 32 topic-mapped YouTube lectures in `app/data/video-resources.ts` are oEmbed-verified. |
| **AUD-05** | **Medium** | Visual UI Spacing | In `public/assets/screenshots/explorer-preview.png`, the centered `.model-sex-switcher` sits tightly against `.explorer-top-actions` (`< Dissect`) at narrower desktop widths (`~1200–1360px`). | Audit and refine `.explorer-header` spacing/gap rules in `app/globals.css` and verify cleanly on `1440x900` and `1280x800` viewports. |
| **AUD-06** | **Medium** | Security / Dependencies | `npm audit --omit=dev` reports **17 advisories** (1 critical `cross-spawn`, 9 high `@grpc/grpc-js` / `image-size`, 7 moderate `esbuild` / `minimatch`) pulled transitively via `@firebase/firestore`, `drizzle-kit`, `shadcn`, and `pptxgenjs`. Most are build/CLI/Firestore transitive deps, not direct HTTP runtime exposure on Cloudflare Workers. | Document exact dependency risk assessment in `docs/acquisition/SECURITY_REVIEW.md` and `KNOWN_LIMITATIONS.md`; avoid unrequested breaking upgrades while moving build-only packages to devDependencies only if safe. |
| **AUD-07** | **Medium** | Commercial / IP Disclosure | Pre-revenue status (`$0`), pending owner legal KYC / Merchant of Record onboarding (`SELLER_READINESS.md`), unconfigured runtime contact fields, and `THIRD_PARTY_LICENSES.md` missing backend packages from `package.json` (`express`, `firebase`, `firebase-admin`, `@whop/checkout`, `drizzle-orm`, `pg`, `@google/genai`, `dotenv`, `vite-plugin-pwa`) and minor version drift (`jspdf ^4.2.0` -> `^4.2.1`). | Update `THIRD_PARTY_LICENSES.md` (and mirror in `docs/acquisition/THIRD_PARTY_LICENSES.md`) with exact `package.json` versions; surface honest pre-revenue status (`"Open to Acquisition Offers"`) everywhere. |
| **AUD-08** | **Low** | Server HTTP Headers & Enquiry Handling | Express (`server.ts`) and Worker (`worker/index.ts`) lack baseline response hardening headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`), and no dedicated acquisition enquiry endpoint exists yet. | Add safe default response headers cleanly without breaking iframe preview (`X-Frame-Options` intentionally omitted per preview/sandbox rules), and build rate-limited, honeypot-protected, origin-checked `POST /api/acquisition/enquiries` + `GET /api/acquisition/config` with zero public PII list endpoint. |

---

## 4. Confirmed Pre-Audit Safeguards
- **Secrets Scan:** Zero committed API keys, Firebase admin private keys, payment secrets, or tokens in application source (`app/`, `server/`, `worker/`, `src/`, `scripts/`).
- **Database Access:** All SQLite, D1, and Drizzle/Postgres statements use parameterized prepared queries or ORM builders.
- **Firestore Security Rules:** `firestore.rules` enforces default-deny outside authenticated user/classroom ownership and strictly validates role fields.
- **XSS / DOM Safety:** No raw HTML injection sinks (`innerHTML` / `dangerouslySetInnerHTML`) found in frontend components; clean URL & hash validation implemented in `study-context-engine.ts`.
