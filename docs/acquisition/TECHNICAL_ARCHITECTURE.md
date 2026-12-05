# Alphatomy — Technical Architecture

## System Topology

Alphatomy uses a **dual-runtime architecture** sharing pure TypeScript domain logic (`app/*`), static gzipped 3D mesh assets (`public/models/*.bin.gz`), and deterministic educational engines across both edge deployment (**Cloudflare Workers + D1**) and portable container/Node deployment (**Express + SQLite / PostgreSQL via Drizzle ORM**).

```mermaid
flowchart TB
    Browser["Browser Client (React 19 + TypeScript + Vite 6)"]
    WebGL["Three.js 0.184 WebGL Engine\n(Merged-Batch Meshes, Clipping, Raycast)"]
    IDB["Browser IndexedDB / LocalStorage\n(Study State, Weak Queue, Custom Syllabi)"]
    Assets["Static Assets (public/models/*.bin.gz)\n2,401 Gzipped 3D Meshes & atlas.json"]

    Browser --> WebGL
    Browser --> IDB
    WebGL -->|Fetch on demand| Assets

    subgraph Edge["Production Edge Stack (Cloudflare)"]
        Worker["Cloudflare Worker (worker/index.ts)\n18 API Routes + Security Headers"]
        D1[("Cloudflare D1 (SQLite)\nbilling / referrals / acquisition_enquiries")]
        Worker --> D1
    end

    subgraph NodeRuntime["Portable Server Stack (Node.js / Cloud SQL)"]
        Express["Express Server (server.ts)\nVite Dev / Static Dist + Same 18 API Routes"]
        SQLStore[("node:sqlite OR PostgreSQL\nvia Drizzle ORM (src/db/schema.ts)")]
        Express --> SQLStore
    end

    Browser -->|"/api/*" Same-Origin Fetch| Worker
    Browser -->|"/api/*" Local / Node Runtime| Express

    subgraph ExternalServices["Optional Configured Integrations"]
        Firebase["Firebase Auth (Web SDK + firebase-admin)"]
        Whop["Whop Checkout & HMAC Webhooks"]
        Gemini["Google Gemini (@google/genai)\nServer-Side AI Proxy (/api/ai/*)"]
    end

    Worker --> Firebase
    Worker --> Whop
    Worker --> Gemini
    Express --> Firebase
    Express --> Whop
    Express --> Gemini
```

---

## Layer Breakdown

### 1. Client Application (`app/`)
- **Entry & Routing**: `index.html` -> `src/main.tsx` -> `app/page.tsx`. Supports hash routing (`#/route?params`) **and** clean path routing (`/acquisition`, `/explorer`, etc.) with `Suspense` lazy code splitting across heavy feature routes (`ExplorerView`, `PresentationStudioPage`, `UniversalStudyWorkspace`, `AcquisitionPage`, etc.).
- **3D Rendering (`app/components/ExplorerCanvas.tsx`, `app/anatomy*.ts`, `app/atlas-layers.ts`)**:
  - Parses gzipped binary meshes (`atlas.json` + `.bin` / `.bin.gz`) asynchronously.
  - Groups structures by system and renders with Three.js `0.184.0`, supporting male/female sex diffs (`applySexDiffManifest`), regional layer peeling, axial clipping planes, focus orbit interpolation, and `MediaRecorder` canvas capture.
- **Pure Domain Modules**:
  - `app/navigation-registry.ts`: Canonical map of all `27` routes (`AppRoute`), tool metadata, menus, and display names.
  - `app/commercial/billing.ts`, `app/commercial/referrals.ts`, `app/commercial/acquisition.ts`: Pure validation, tier mapping, `20%–30%` commission math, and acquisition enquiry validators—100% shared and unit-tested outside UI components.
  - `app/education/*`: Domain registry (`16` domains), curriculum frameworks (`13`), chapter package synthesizer (`280` chapters / `296` topics), MCQ question generators (`1,458`), and slide/PDF exporters (`pptxgen`/zip + `jspdf`).

### 2. Edge & Node Backends (`worker/` & `server.ts`)
Both backends expose **strictly matching route contracts** across `18` API endpoints:
- **Billing & Auth**: `GET /api/health`, `GET /api/billing/me`, `GET /api/billing/plans`, `POST /api/billing/checkout`, `POST /api/webhooks/whop`, `POST /api/referrals/code`, `GET /api/referrals/me`, `POST /api/referrals/claim`.
- **AI Studio Endpoints**: `GET /api/ai/status`, `POST /api/ai/navigator`, `POST /api/ai/presentation`, `POST /api/ai/tutor`, `POST /api/ai/tts`, `POST /api/ai/quiz`.
- **Utility / Proxy**: `GET /api/oembed`, `GET /api/curriculum/manifest`.
- **Acquisition Showcase**:
  - `GET /api/acquisition/config` (returns public status `"open_to_offers"`, pre-revenue flag, and optional configured `ACQUISITION_CONTACT_EMAIL`).
  - `POST /api/acquisition/enquiries` (validates Origin/custom header, checks IP rate limit `5 req / 10 min`, blocks honeypot spam, validates inputs, persists to DB, returns `ACQ-YYYY-XXXXXX` reference code). No public `GET /api/acquisition/enquiries` route exists to prevent PII enumeration.

### 3. Security Controls in Request Path
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and CORS allowlist check against `APP_BASE_URL` / localhost.
- Server-side Firebase ID token verification (RSA-256 against Google JWKS in Workers; `firebase-admin` in Node).
- Constant-time HMAC verification (`X-Whop-Signature`) on Whop webhooks + `webhook_events` idempotency table.
- Parameterized SQL statements across Cloudflare D1, `node:sqlite`, and Drizzle/PostgreSQL (`src/db/schema.ts`).
- `firestore.rules` explicitly configured as default-deny (`allow read, write: if false`).

---

## Repository Directory Structure

```text
.
├── app/                     # React SPA pages, components, pure logic, data & tests
│   ├── commercial/          # Pure billing, referral (20-30%), acquisition validation + tests
│   ├── components/          # Header, footer, 3D Explorer, Split Study Workspace, Billing modal
│   ├── data/                # Curated FMA notes, 58 relationships, 32 video links, simulations
│   ├── education/           # 16 domains, 13 syllabi, 1,458 MCQs, PPTX/PDF/MD exporters
│   └── pages/               # Routed workspaces (including AcquisitionPage.tsx)
├── docs/acquisition/        # Due diligence, architecture, DB, IP, security & handover docs
├── migrations/              # SQL schemas for Cloudflare D1 (0001..0003)
├── public/models/           # Compressed .bin.gz 3D geometry + atlas.json + sex manifests
├── scripts/                 # Asset builders, license checks, integrity validators
├── server/                  # Express billing stores (SQLite + PostgreSQL), AI, Whop & Auth
├── src/                     # Root Vite bootstrap (main.tsx) & Drizzle pgTable schema (src/db/)
├── worker/                  # Cloudflare Worker entry (index.ts), app router (app.ts), D1 store
├── server.ts                # Express server entry (dev middleware + production static host)
└── wrangler.jsonc           # Cloudflare Workers + D1 + Assets configuration
```
