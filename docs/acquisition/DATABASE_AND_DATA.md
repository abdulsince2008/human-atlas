# Alphatomy — Database, Client Persistence & 3D Data Model

Alphatomy separates **server-authoritative commercial/enquiry persistence** (SQL via Cloudflare D1, SQLite, or PostgreSQL) from **zero-latency client study persistence** (IndexedDB + LocalStorage) and **static versioned anatomical datasets**.

---

## 1. Server SQL Schema (D1 / SQLite / PostgreSQL Parity)

SQL migrations live in `/migrations/` (Cloudflare D1) and mirror both `server/billing-store.ts` (`node:sqlite`) and `src/db/schema.ts` (Drizzle ORM PostgreSQL):

### Tables

1. **`user_entitlements`** (`migrations/0001_billing.sql`)
   - Stores server-authoritative plan tier (`free_explorer`, `student_pro`, `educator_plus`), billing status, Whop membership ID, current period timestamps, and referral linkage.
2. **`referral_codes`** (`migrations/0001_billing.sql`)
   - Maps unique teacher invite codes (`owner_uid`, `code`, `created_at`).
3. **`referrals`** (`migrations/0001_billing.sql`)
   - Records buyer-to-educator attribution, gross amount, calculated commission rate (`20%`, `25%`, or `30%`), and settlement state.
4. **`referral_clicks`** (`migrations/0001_billing.sql`)
   - Tracks referral attribution clicks cleanly without exposing private referrer info.
5. **`webhook_events`** (`migrations/0001_billing.sql`)
   - Idempotency log (`event_id` primary key, `provider`, `event_type`, `processed_at`) ensuring replay-safe Whop webhooks.
6. **`billing_state_snapshot`** (`migrations/0002_billing_state_snapshot.sql`)
   - Fast transactional snapshot JSON per D1 partition for deterministic Worker reads/writes.
7. **`acquisition_enquiries`** (`migrations/0003_acquisition_enquiries.sql`)
   - Columns: `id` (TEXT PK), `reference_code` (`ACQ-YYYY-XXXXXX`), `name`, `email`, `organization`, `interest_type`, `budget_range`, `message`, `user_agent`, `created_at` (`idx_acquisition_enquiries_created`).
   - Written via `POST /api/acquisition/enquiries`. **No unauthenticated GET endpoint exists**—acquirers inspect submissions directly via Wrangler D1 CLI or SQL console.

Querying enquiries on Cloudflare D1:
```bash
npx wrangler d1 execute alphatomy-db --remote \
  --command "SELECT reference_code, name, email, interest_type, budget_range, created_at FROM acquisition_enquiries ORDER BY created_at DESC LIMIT 50;"
```

---

## 2. Browser Client Storage (`app/study-context-engine.ts` & IndexedDB)

- Keeps learner data (`studyProgress`, completed chapters, OSPE weak-structures queue, flashcards, notes, bookmarks, custom educator syllabi, active sex mode) responsive offline without forcing sign-up.
- Includes explicit schema sanitization (`validateAndSanitizeStudyState`) plus JSON export/import.

---

## 3. 3D Model & Knowledge Graph Assets (`public/models/` & `app/data/`)

| Asset Group | Location | Count | Format |
|---|---|---|---|
| Base Male Atlas | `public/models/atlas.json` + `part-*.bin.gz` | **2,234** | JSON index + gzipped typed-array meshes |
| Shared HuBMAP Enhancements | `public/models/shared/` | **47** | Manifest + `.bin.gz` |
| Adult Male HuBMAP Enhancements | `public/models/male/` | **20** | Manifest + `.bin.gz` |
| Adult Female Overlay v3.0 | `public/models/female/` (`84` HuBMAP + `8` procedural) | **92** | Manifest + `.bin.gz` (`133.8k` triangles) |
| Optional Pregnancy & Placenta | `public/models/placenta/` (OFF by default) | **8** | Manifest + `.bin.gz` |
| **Total Bundled 3D Meshes** | **Across all layers** | **2,401** | Verified by `app/female-atlas.test.ts` |
| FMA Concept Catalog | `app/data/` + `atlas.json` | **3,432** | Anatomical concept graph |
| Verified Relationships | `app/data/anatomical-relationships.ts` | **58** | Structured origin/insertion/vascular/nerve links |
| Practice Questions | `app/education/` | **1,458** | MCQs across 16 domains |
