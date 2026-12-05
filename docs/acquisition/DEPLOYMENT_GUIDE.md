# Alphatomy — Deployment Guide

Alphatomy supports two production deployment targets using the same frontend bundle and shared API contracts:
1. **Option A (Recommended Primary): Cloudflare Workers + D1 + Static Assets**
2. **Option B: Node.js + Express (`server.ts`) + SQLite or PostgreSQL**

---

## Option A: Cloudflare Workers + D1 (Zero-Maintenance Edge)

### Prerequisites
- Node.js `20+` and npm
- Cloudflare account + Wrangler CLI authenticated (`npx wrangler login`)

### 1. Provision & Migrate Cloudflare D1 Database
Inspect `wrangler.jsonc` and create your own D1 database under your buyer Cloudflare account:
```bash
npx wrangler d1 create alphatomy-db
```
Copy the returned `database_id` into `wrangler.jsonc` (`d1_databases[0].database_id`) and update `name` / custom `routes` if moving off `alphatomy.elysiumforge.solutions`.

Apply all `3` migrations in order:
```bash
npx wrangler d1 migrations apply alphatomy-db --remote
```
This provisions tables for:
- `user_entitlements`, `referrals`, `webhook_events`, `referral_clicks`, `referral_codes` (`0001_billing.sql`)
- `billing_state_snapshot` (`0002_billing_state_snapshot.sql`)
- `acquisition_enquiries` (`0003_acquisition_enquiries.sql`)

### 2. Configure Production Secrets & Environment Variables
Never commit secrets to git. Push server secrets via Wrangler:
```bash
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put WHOP_API_KEY
npx wrangler secret put WHOP_WEBHOOK_SECRET
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
# Optional:
npx wrangler secret put ACQUISITION_CONTACT_EMAIL
```
Set public runtime configuration in `wrangler.jsonc` `[vars]` or Cloudflare Dashboard:
- `APP_BASE_URL` (e.g., `https://yourdomain.com`)
- `BILLING_ENABLED` (`"true"` or `"false"`)
- `WHOP_PRODUCT_STUDENT_ID`, `WHOP_PRODUCT_EDUCATOR_ID`, `WHOP_PLAN_STUDENT_ID`, `WHOP_PLAN_EDUCATOR_ID`
- `VITE_FIREBASE_*` client public config (injected during Vite build if using Firebase Auth).

### 3. Build & Deploy
```bash
npm install
npm run validate:all
npm run build:cf
npx wrangler deploy
```
Cloudflare Workers automatically serves `dist/client/` with `"not_found_handling": "single-page-application"`, routing `/acquisition` and API calls (`/api/*`) through `worker/index.ts`.

---

## Option B: Node.js / Express Deployment (`server.ts`)

Use this option for Docker containers, Railway, Fly.io, Cloud Run, Render, or institutional on-premise servers.

### 1. Environment Setup
Copy `.env.example` to `.env` (or inject via host secret manager):
- Set `PORT=3000` (or platform `$PORT`).
- For **SQLite**: leave `DATABASE_URL` unset (auto-stores database in `./data/billing.sqlite` via built-in `node:sqlite`, or override via `BILLING_DB_PATH`).
- For **PostgreSQL**: set `DATABASE_URL=postgres://...` and push schema via Drizzle (`npx drizzle-kit push --config=src/db/drizzle.config.ts`).

### 2. Build & Start Production Server
```bash
npm install
npm run build
NODE_ENV=production npm start
```
`"start": "tsx server.ts"` boots Express, connects SQLite/Postgres, serves pre-built Vite static assets from `dist/client/`, and falls back to `index.html` for clean SPA paths such as `/acquisition`.

---

## Local Development Quickstart (No API Keys Required)

```bash
npm install
npm run dev
```
Open `http://localhost:3000/#/?autostart=1` or `http://localhost:3000/acquisition`.
All 3D models, curriculum modules, spotter exams, physiology sims, exports, and acquisition enquiry submissions run locally out of the box using local `node:sqlite` (`data/billing.sqlite`).
