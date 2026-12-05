# Alphatomy

**Alphatomy** is a connected, searchable, syllabus-aware 3D human anatomy and human sciences learning platform for Grades 6–12, FSc pre-medical, MDCAT, CBSE, A-Level, MBBS/MD, nursing/allied health, BS/MPhil/PhD biosciences, and educators. Built with React 19, TypeScript 5.9, Three.js, Cloudflare Workers + D1 (`worker/app.ts`) alongside an Express 5 local server (`server.ts`), the **BodyParts3D 4.0** adult male reference dataset (**2,234** base meshes, **3,432** FMA concepts), shared/male anatomical enhancements (**+47** shared, **+20** male), an optional pregnancy/placenta layer (**+8** parts), and a co-registered **Female Anatomy Overlay v3.0** (**92** parts / **133.8k** triangles: **84** HuBMAP HRA CC BY 4.0 meshes + **8** anatomically aligned procedural reconstructions, replacing **45** male-specific/pelvic parts for **2,401** total distinct bundled meshes: **2,301** active male and **2,328** active female parts), it unites 3D anatomy with a **Universal Connected Study Workspace (`#/study?...`)**, a **Universal Knowledge & Curriculum Coverage Registry (`16` domains · `280` chapters · `296` topics: `243` 3D-mapped, `52` text/2D, `1` planned)**, a **Worldwide Syllabus Navigator** (`13` curriculum alignment references + custom syllabus local matching), unified cross-domain search, and a universal **Teacher & Professor Workspace**.

## Key Capabilities

- **Universal Connected Study Workspace (`#/study?...`):** Synchronized desktop split workspace and single-mount mobile switcher connecting every 3D organ/structure, curriculum topic, verified anatomical relationship, MCQ/self-check, Practical Lab target, physiology simulation, histology micrograph, radiology plate, clinical case, and guided 3D presentation into one unified view (`Overview & Depth`, `Relationships`, `Physiology`, `Histology & Radiology`, `Clinical & 3D Tours`, `Assessments`, `Readings & Videos`, `Next Steps`) alongside a persistent, single-mount, sex-aware Three.js viewport (`Persistent3DPane`).
- **Curated External Readings & Live-oEmbed-Verified YouTube Lectures:** Ships **27** curated open-access textbooks/papers (within **63** verified source links), **32** live-oEmbed-verified embeddable educational YouTube videos (`youtube-nocookie.com/embed/...?rel=0` + direct YouTube links and browser fallback controls), and an optional Express `/api/youtube/search` proxy when `YOUTUBE_API_KEY` is configured in `.env`, strictly separated from collapsible Anatomy 360 original **narration storyboard scripts** (267 chapter storyboards).
- **Deterministic Adaptive Next Study Recommendations (`app/adaptive-study.ts`):** Computes prioritized, explainable next-study cards directly from missed quiz answers, Practical Lab weak concepts, due/lapsed/difficult SM-2 flashcards, saved bookmarks, and incomplete chapters across the Home Study Dashboard, Revision page, Quiz connected drawer, and Connected Study Workspace.
- **Homepage Gateway (`#/`):** Global unified search entry, **Section A — Find My Syllabus** (`#/syllabus`), **Section B — Browse All 16 Subjects**, **Section C — Explore the Human Body** (12 canonical 3D systems with Male/Female toggle), **Section D — Teacher & Professor Workspace** (`#/educator`) + connected study labs, and live-computed registry metrics.
- **Universal Knowledge Registry & 16-Domain Curriculum (`app/registry/`, `app/education/`):** Canonical `Domain (16) → Subject (16) → Chapter (280) → Topic (296)` hierarchy uniting 12 anatomical lesson chapters (28 topics), 267 chapters across **6 learning tracks** (`School 6–8`, `Secondary / Pre-Med 9–12`, `Medical Foundations`, `Clinical & Applied`, `Allied Health`, `Graduate / BS / MPhil / PhD`), and 1 planned Endocrine specification slot — with truthful coverage, review (`awaiting_academic_review` / `structured_reference` — zero false `expert_verified` claims), and honest asset-gap disclosures (10 bundled CC Histology micrographs and 5 bundled CC normal Radiology images alongside `asset_required` disclosures for complete chapter microscopy/smears/DICOM series).
- **Worldwide Syllabus Navigator (`#/syllabus`):** Browse **13 curriculum alignment references** (Pakistan NCC/PM&DC/UHS, India CBSE, England DfE, US AP Biology, China MOE, Western Australia SCSA, Harvard Pathways, Oxford Pre-Clinical, UK QAA Biosciences, and Anatomical Society Core Syllabi) with provenance URLs and explicit alignment-vs-endorsement notices — plus **"My syllabus is not listed"** local custom syllabus builder (metadata form, paste text or `.txt`/`.md`/`.csv` upload, editable topic rows, synonym/keyword matcher requiring manual confirmation on `suggested` hits, multi-to-multi topic remapping, honest `available` vs `partially_available` vs `not_available_yet` coverage report, and IndexedDB/`localStorage` persistence).
- **Unified Discovery Search (`#/search` or `/`):** Searches all 16 domains, 296 registry topics, learning outcomes, 3,432 FMA concepts, 2,401 bundled 3D meshes (`2,234` base + shared/male/female/pregnancy layers), 58 verified relationships, 63 external reading resources, 32 verified YouTube videos, 32 terminology entries, 6 physiology specs, 10 histology entries, 10 clinical cases, 5 guided 3D presentations, 1,478 MCQ items, 13 curriculum alignment references, and 12 educator guides with category/domain/track filters and zero duplicate entries.
- **Interactive 3D Anatomy Explorer (`#/explorer`):** Male & Female body selector (with explicit disclosure of remaining female vascular, nervous, visceral, anatomical-variant, and region-by-region validation gaps), Natural Anatomy default PBR rendering (per-part roughness/metalness, triplanar UVs, procedural tissue micro-detail maps, soft shadows, runtime LOD 0 ↔ LOD 3 switching), Orbit/Pan/Zoom, camera presets, 10-region progressive surgical dissection, structure isolation, ghost transparent body context, `0–100%` explosion layout, cutaway planes, and one-click Relationship / Connected Study Workspace jump.
- **Guided 3D Presentation & Video Studio (`#/present`):** Deterministic 3D anatomical walkthrough engine reusing the shared `AnatomyScene` WebGL renderer with 5 built-in presentations, clinical-to-presentation deep linking, separate narration & captions, timeline editor, `localStorage` persistence, JSON import/export, and browser-native local WebM recording.
- **Teacher & Professor Workspace (`#/educator`):** Plan courses across all 16 domains, all 13 curriculum alignment references, or saved custom syllabi; inspect chapter outcomes and coverage gaps; reorder custom teaching sequences (`educatorSequences` persisted locally); filter by `Grades 9–12`, `BS / MBBS`, or `MPhil / PhD Research`; and preview, copy, or download **Lecture Outlines**, **Chapter Decks**, and printable **Student Worksheets** in `.pptx`, `.pdf`, and `.md` formats.
- **Reference, Practical Lab, Study Dashboard & Interactive Labs (`#/systems`, `#/relationships`, `#/learn`, `#/practical-lab`, `#/dashboard`, `#/revision`, `#/physiology`, `#/histology`, `#/clinical`, `#/quiz`, `#/atlases`):**
  - *Physiology Simulations:* 5 live quantitative evaluators (Cardiac, Respiratory, Renal, Musculoskeletal, Acid-Base Henderson–Hasselbalch) + 1 planned Endocrine feedback specification slot.
  - *Histology & Radiology Starter Plates:* 10 organ microanatomy entries backed by 10 bundled CC-licensed light micrographs with zoomable `1×–4×` specimen viewer + 5 bundled CC-licensed de-identified normal radiology images in Domain N (`Visualise` tab), while remaining chapter-specific `C1–C18` and `N1–N14` datasets remain `asset_required`.
  - *Clinical Correlations:* 10 regional anatomy educational scenarios (3 linked to guided 3D presentations) with MCQ self-checks.
  - *Study Dashboard & Spaced Repetition:* Local IndexedDB/`localStorage` persistence for study progress, SM-2 flashcards, custom syllabi, educator sequences, bookmarks, and JSON Export / Import / Reset.

## Technology Stack

- **Frontend:** React 19, TypeScript 5.9, Vite 8, Tailwind CSS v4, Recharts 3.8, Lucide React
- **3D Engine:** Three.js (`OrbitControls`, `RoomEnvironment`, merged-geometry GPU `DataTexture` shader architecture)
- **Backend & Edge Runtime:** Cloudflare Workers + D1 (`worker/index.ts`, `worker/app.ts`) for production edge API + `.bin.gz` decompression; Express 5 (`server.ts`) + `node:sqlite` (or optional Cloud SQL PostgreSQL via Drizzle ORM) for local development & optional Node hosting
- **Optional Cloud & Commercial Integrations:** Firebase Auth + Firestore classrooms (`firestore.rules`), Whop embedded checkout & webhook verification (`@whop/checkout`), Gemini API study navigator proxy (`@google/genai`), YouTube Data API v3 proxy
- **Client Persistence:** IndexedDB (`Anatomy360StudyDB`) with automatic `localStorage` migration & fallback

## Installation & Commands

Requires **Node.js 22.13+** and **npm**.

```sh
npm install
npm run dev                  # Starts Express + Vite dev server on http://localhost:3000
npm run check                # TypeScript type-check (tsc --noEmit)
npm run lint                 # Static lint (oxlint app web)
npm run validate:atlas       # Verifies 2,234 base meshes, 3,432 concepts, and 15 binary buffers
npm run validate:interactions# Verifies non-overlapping explosion layout & tap/drag state
npm run validate:content     # Validates registry, FMA mappings, lessons, quizzes, & provenance
npm test                     # Runs automated unit & platform integrity tests
npx --yes tsx --test app/*.test.ts worker/*.test.ts server/*.test.ts
npm run validate:all         # Runs check + lint + all validations + tests
npm run build:cf             # Builds production bundle to dist/ for Cloudflare Workers + Assets
```

## Asset Organization, Acquisition & Architecture Guides

- [`docs/acquisition/BUYER_OVERVIEW.md`](docs/acquisition/BUYER_OVERVIEW.md) & `#/acquisition` — Interactive acquisition readiness showcase, live buyer demo guide & due-diligence documentation index (`docs/acquisition/`).
- [`CURRICULUM_ALIGNMENT.md`](CURRICULUM_ALIGNMENT.md) — Alignment and provenance across 13 national, board, regulator, and university references with geographic/adoption caveats.
- [`EDUCATION_COVERAGE_MATRIX.md`](EDUCATION_COVERAGE_MATRIX.md) — Coverage matrix across all 16 biomedical & clinical domains (A–P), including explicit `asset_missing` disclosures for Histology microscopy and Radiology imaging.
- [`EDUCATION_ARCHITECTURE.md`](EDUCATION_ARCHITECTURE.md) — Technical architecture of `app/education/`, `app/registry/`, `app/syllabus/`, unified search, and universal educator exports.
- [`CONTENT_PACK_GUIDE.md`](CONTENT_PACK_GUIDE.md) — Schema & authoring instructions for adding new anatomical structures, lessons, quizzes, histology slots, or additional 3D atlas bundles without modifying application code.
- [`PRODUCTION_READINESS_CHECKLIST.md`](PRODUCTION_READINESS_CHECKLIST.md) — Automated verification audit vs. manual release checks.
- [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md) — Complete audited attribution and license inventory (MIT, ISC, Apache-2.0, CC BY 4.0).

## Cloudflare Workers + D1 Deployment (`wrangler.jsonc`)

Alphatomy deploys as a **Cloudflare Worker (`human-atlas`) with Workers Assets (`./dist`) and Cloudflare D1 (`alphatomy-db`)**:

1. Apply D1 migrations: `npx wrangler d1 migrations apply alphatomy-db --remote`
2. Build static assets: `npm run build:cf`
3. Deploy Worker + Assets: `npx wrangler deploy`
4. Configure runtime secrets in Cloudflare Dashboard / Wrangler Secrets (`AI_QUOTA_SIGNING_SECRET`, optional `GEMINI_API_KEY`, `YOUTUBE_API_KEY`, `ACQUISITION_CONTACT_EMAIL`, and payment keys if activating live billing).

> **Educational Disclaimer:** Alphatomy is strictly an educational reference platform and is not intended for clinical diagnosis, patient treatment, or surgical planning.
