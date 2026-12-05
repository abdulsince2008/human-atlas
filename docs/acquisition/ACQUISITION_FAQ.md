# Alphatomy — Acquisition FAQ

**Q1: Why is Alphatomy currently at $0 revenue?**  
Alphatomy was built end-to-end as a high-craft software engineering and curriculum asset before commercial launch. Rather than inflating vanity user numbers or rushing unverified ad funnels, the creator completed the dual Male/Female 3D atlas, 16-domain curriculum, lab tools, and server-verified billing/referral codebase and is now offering it **clean, pre-revenue, and Open to Acquisition Offers**.

**Q2: How much does it cost to run in idle/low-traffic mode?**  
If deployed on **Cloudflare Workers + D1 + Assets** (`wrangler.jsonc`), idle hosting cost sits within Cloudflare's free / low-usage tiers (Static `.bin.gz` assets are served cleanly via Cloudflare Assets without paying external 3D CDN bandwidth surcharges up to plan limits). Adding live Gemini AI routes incurs token usage strictly per `/api/ai/*` request when `GEMINI_API_KEY` is configured.

**Q3: Do I need third-party API keys just to run the demo or host locally?**  
No. All 3D models (`2,401` meshes), Split Study Workspace, OSPE 3D Spotter Lab, Relationship Explorer, 5 quantitative Physiology simulations, Educator `.pptx`/`.pdf`/`.md` exports, and Acquisition Enquiry persistence run **100% locally and deterministically** without setting `GEMINI_API_KEY`, `WHOP_API_KEY`, or Firebase keys.

**Q4: Can I replace Whop with Stripe, Lemon Squeezy, or institutional SSO?**  
Yes. Billing tiers (`free_explorer`, `student_pro`, `educator_plus`) and the `20%–30%` Teacher Referral Commission Engine live in pure, isolated TypeScript modules (`app/commercial/billing.ts`, `app/commercial/referrals.ts`) behind `DurableBillingStore` / `AsyncBillingStore` interfaces. Swapping Whop checkout/webhooks (`server/whop.ts`, `worker/app.ts`) for Stripe Checkout or LMS LTI SSO takes minimal adapter changes without touching UI components.

**Q5: Can Alphatomy run on PostgreSQL or Cloud SQL instead of Cloudflare D1?**  
Yes. `server.ts` already supports switching seamlessly from `node:sqlite` (`server/billing-store.ts`) to PostgreSQL via Drizzle ORM (`src/db/schema.ts`, `server/pg-billing-store.ts`) simply by setting `DATABASE_URL`.

**Q6: Are the anatomical 3D models legally safe to distribute commercially?**  
Yes—provided standard open-license attributions are maintained. Adult base structures derive from DBCLS **BodyParts3D 4.0 (CC BY-SA 2.1 JP)** and co-registered enhancements from **HuBMAP Human Reference Atlas (CC BY 4.0)**, verified automatically by `npm run validate:licenses` (`THIRD_PARTY_LICENSES.md`, `public/ATTRIBUTION.md`). Keep proprietary SaaS code cleanly separated from underlying CC-BY-SA mesh files.

**Q7: Where do submitted buyer enquiries from `/acquisition` go?**  
Submissions to `POST /api/acquisition/enquiries` are rate-limited (`5 requests / 10 min / IP`), validated, honeypot-filtered, assigned a reference code (`ACQ-YYYY-XXXXXX`), and stored in the `acquisition_enquiries` table (D1, SQLite, or PostgreSQL). There is intentionally no public `GET` endpoint so buyer emails and messages remain strictly confidential.
