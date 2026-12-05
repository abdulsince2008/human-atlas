# Alphatomy — Buyer Handover & Transfer Checklist

Use this step-by-step checklist from Letter of Intent (LOI) through Asset Purchase Agreement (APA) closing and 7-day post-close stabilization.

---

## Phase A: Technical Escrow / Verification (Before Signing)
- [ ] Review repository access, git commit history, and confirm all `test.ts` suites pass cleanly (`npm run validate:all` + `npx tsx --test`).
- [ ] Run local quickstart (`npm install && npm run dev`) and walk through all 8 stops of `BUYER_DEMO_GUIDE.md` (`/acquisition`).
- [ ] Inspect `public/models/` binary bundle sizes and third-party license notices (`THIRD_PARTY_LICENSES.md`, `public/ATTRIBUTION.md`).

## Phase B: Closing & Repository Transfer (Day 0)
- [ ] Ensure source lives in a seller-owned standalone private repository (re-point Cloudflare Workers/Pages CI to the private repo and delete any superseded public fork), then transfer ownership to the buyer GitHub organization.
- [ ] Execute Asset Purchase Agreement (APA) assigning 100% ownership of original Layer-1 code, curriculum schemas, and brand/domain assets.
- [ ] Transfer Cloudflare custom domain zone (`alphatomy.elysiumforge.solutions` or buyer custom domain).

## Phase C: Buyer Infrastructure Re-Provisioning (Day 1–2)
- [ ] Create new Cloudflare D1 database (`npx wrangler d1 create alphatomy-db`) under buyer Cloudflare account & update `wrangler.jsonc`.
- [ ] Run `npx wrangler d1 migrations apply alphatomy-db --remote` (`0001` through `0003`).
- [ ] Rotate & set buyer secrets via Wrangler / Host Secret Manager:
  - `GEMINI_API_KEY` (Google AI Studio / Gemini API)
  - `WHOP_API_KEY` & `WHOP_WEBHOOK_SECRET` (or swap for buyer Stripe/Paddle checkout)
  - `FIREBASE_SERVICE_ACCOUNT_JSON` + buyer `VITE_FIREBASE_*` project IDs
  - `ACQUISITION_CONTACT_EMAIL` (optional)
- [ ] Run `npm run build:cf && npx wrangler deploy` and verify `/api/health`, `/api/billing/plans`, and `/api/ai/status` on the buyer domain.

## Phase D: Commercial Launch & Growth Activation (Day 3–7)
- [ ] Configure Whop Products/Plans (`WHOP_PRODUCT_STUDENT_ID`, `WHOP_PRODUCT_EDUCATOR_ID`, `WHOP_PLAN_*`), set `BILLING_ENABLED="true"`, and verify test checkout webhook delivery against `/api/webhooks/whop`.
- [ ] Turn on custom DNS routing, TLS, sitemap verification (`public/sitemap.xml`, `public/robots.txt`), and privacy/terms contact details (`app/pages/ContactPage.tsx`, `PrivacyPage.tsx`, `TermsPage.tsx`).
- [ ] Optionally invite 2–5 anatomy educators to review high-traffic chapter packages (`awaiting_faculty_review` -> verified badges) and onboard early Teacher `20%–30%` referral partners.
