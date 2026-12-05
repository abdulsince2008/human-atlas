# Alphatomy — Buyer Overview

**Live Showcase & Acquisition Route:** `/acquisition` (`#/acquisition`)  
**Commercial Stage:** Pre-Revenue Software Asset (**$0** Verified Revenue) · **Open to Acquisition Offers**  
**Primary Technology Stack:** React 19, TypeScript, Vite 6, Three.js 0.184, Cloudflare Workers + D1, Express + SQLite / PostgreSQL (Drizzle ORM), Firebase Auth, Whop Billing, Google Gemini (`@google/genai`)

---

## Executive Summary

**Alphatomy** is an interactive 3D human anatomy and biomedical learning SaaS engineered for medical students, allied health learners, STEM classrooms, and anatomy educators. It combines a browser-native WebGL 3D dissection atlas (**2,401 total bundled anatomical meshes** across Adult Male and Adult Female modes) with a **16-domain, 280-chapter, 296-topic curriculum engine**, synchronized **Split Study Workspaces**, **OSPE 3D Spotter practical exams**, quantitative physiology simulations, slide/PDF lecture exports, and full-stack billing & teacher referral infrastructure.

The asset is offered **pre-revenue ($0 MRR, $0 trailing revenue)** as a complete, cleanly documented software and curriculum platform ready for a buyer to configure production credentials, attach distribution or institutional sales channels, and monetize immediately.

---

## What Is Included in the Acquisition

1. **Full Application Source Code**
   - Modular React 19 / TypeScript single-page application (`27` routed workspaces & pages).
   - High-performance Three.js WebGL renderer with merged-batch geometry optimization, axial clipping planes, region layer peeling, raycast pinning, and PBR material presets.
   - Dual-parity backend (`worker/app.ts` for Cloudflare Workers + D1; `server.ts` for Node/Express + SQLite or PostgreSQL via Drizzle ORM).

2. **Bundled Open-Licensed 3D Atlas & Curriculum Datasets**
   - `2,234` BodyParts3D 4.0 adult male structures + `47` Shared HuBMAP HRA enhancements + `20` Adult Male HuBMAP enhancements + `92` Adult Female v3.0 parts (`84` HuBMAP HRA + `8` procedural structures) + `8` Optional Pregnancy & Placenta overlays (**2,401 total bundled meshes**; gzipped `.bin.gz` static assets).
   - `3,432` FMA-aligned anatomical concept definitions, `58` multi-relation spatial/vascular/neural pathways, `1,458` MCQ practice questions, `32` live oEmbed-verified topic lectures, and curated biomedical notes grounded in CC-BY open textbooks (OpenStax, StatPearls).

3. **Commercial, Referral & AI Infrastructure**
   - **Whop Billing + Webhooks**: Server-authoritative tier provisioning (`free_explorer`, `student_pro`, `educator_plus`), HMAC-verified webhook ingestion, idempotent event logging, and entitlement snapshot sync.
   - **Teacher 20%–30% Tiered Referral Ledger**: Invite code generation, attribution tracking, Starter (`20%`), Cohort Builder (`25%`), and Department Partner (`30%`) commission calculation in pure domain code + database persistence.
   - **AI Visual Director & Tutor Proxy**: Server-side `/api/ai/*` endpoints using `@google/genai` with deterministic offline/unconfigured script fallbacks so core demos run even without external API keys.
   - **Acquisition Enquiry Capture**: Persistent `/api/acquisition/enquiries` endpoint backed by D1 / SQLite / Postgres with same-origin enforcement, honeypot rejection, and IP sliding-window rate limiting.

4. **Documentation, Verification & Handover Materials**
   - Comprehensive technical, security, database, licensing, deployment, demo, valuation, and marketplace handover documentation inside `docs/acquisition/` and the repository root.

---

## Verified Workspace Snapshots

![Alphatomy Home Overview](media/01-home-overview.png)
![3D Adult Male Explorer](media/02-explorer-3d-male.png)
![Connected Split Study Workspace](media/04-study-workspace.png)

---

## Ideal Acquirer Profiles

- **EdTech & Medical Test-Prep Companies**: Add a full 3D WebGL anatomy lab and 1,458-question OSPE/MCQ bank without 12–18 months of WebGL pipeline and FMA data normalization work.
- **HealthTech / Telehealth / Patient Education Teams**: Embed interactive 3D anatomy and physiological pathway explainers directly into clinician or patient portals.
- **Indie SaaS Operators & Growth Marketers**: Acquire a feature-complete, deployable Cloudflare Workers + D1 asset with low idle infrastructure cost and clear organic SEO / B2B teacher referral distribution levers.
- **Universities & Anatomy Faculty Consortia**: Customize the 13 curriculum authorities, educator deck exports (`.pptx` / `.pdf` / `.md`), and institutional cohorts with full source ownership.

---

## Honest Commercial & Content Status

| Metric | Current Verified Status |
|---|---|
| Trailing 12-Month Revenue | **$0** (Pre-revenue) |
| Active Paying Subscribers | **0** (No live Whop checkout enabled yet) |
| Pricing Status | **Open to Acquisition Offers** |
| Bundled 3D Meshes | **2,401** (`2,301` active Male / `2,328` active Female) |
| Female Overlay Transparency | Swaps `45` male pelvic parts with `92` female v3.0 parts while retaining `2,189` unadapted BP3D donor structures |
| Verified Faculty Reviews | **0 / 267** chapters formally signed off by external faculty (`awaiting_faculty_review`) |
| External Storyboard Videos | **32** oEmbed-verified YouTube lectures in `video-resources.ts`; `0 / 267` per-chapter storyboard external video URLs |

See [KNOWN_LIMITATIONS.md](./KNOWN_LIMITATIONS.md) and [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md) for complete transparency prior to offer discussions.
