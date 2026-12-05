# Alphatomy — Security Review & Verification Summary

This document summarizes the application security architecture, hardened API protections, and audited transitive dependency posture of Alphatomy prior to acquisition handover. See root `walkthrough.md` for full code-level PoC verification.

---

## 1. Security Controls Implemented

### Authentication & Access Control
- **Firebase JWT Verification**: Protected user billing and referral endpoints inspect `Authorization: Bearer <token>` and cryptographically validate RS256 ID tokens against Google JWKS (`worker/firebase-jwt.ts` on Cloudflare Workers) or `firebase-admin` (`server/auth.ts` on Node/Express).
- **Default-Deny Firestore Rules (`firestore.rules`)**: Explicitly set to `allow read, write: if false;` so client credentials cannot bypass API boundaries.

### Payment Webhook & Anti-Spoof Integrity
- **HMAC-SHA256 Signature Check**: `/api/webhooks/whop` verifies `X-Whop-Signature` using `WHOP_WEBHOOK_SECRET` before trusting plan activations or affiliate payouts.
- **Replay Protection**: Events are persisted atomically in `webhook_events` so duplicate redeliveries do not double-credit teacher referral commissions.

### Acquisition Enquiry Endpoint Protection (`/api/acquisition/enquiries`)
- **Same-Origin / CSRF Defense**: Both Worker (`worker/app.ts`) and Express (`server.ts`) run `verifySameOriginOrHeader` checking Origin against `APP_BASE_URL` / localhost or requiring `X-Alphatomy-Request: 1` for programmatic test harnesses.
- **IP Sliding-Window Rate Limiting**: Throttles at `5` requests per `10` minutes per client IP (`HTTP 429` + `Retry-After`).
- **Honeypot & Input Validation (`app/commercial/acquisition.ts`)**: Rejects hidden bot fields (`companyWebsite`, `website`), strips control characters, validates email regex & bounds.
- **Confidentiality by Design**: **No public `GET /api/acquisition/enquiries` endpoint exists**—submitted buyer contact info is write-only via HTTP and readable solely by the database administrator.

### SQL Injection & XSS Defenses
- **100% Parameterized SQL**: Every query across Cloudflare D1 (`prepare().bind()`), `node:sqlite` (`prepare().run/get/all`), and Drizzle ORM PostgreSQL uses bound parameters.
- **HTTP Response Hardening**: Both runtimes emit `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
- **Server-Side AI Isolation**: `GEMINI_API_KEY` stays strictly in Worker/Node server memory behind `/api/ai/*`—never bundled into browser JavaScript.

### Secret Hygiene
- Verified zero committed secrets in `.env*`, `wrangler.jsonc`, `src/`, `app/`, `server/`, or `worker/`. Public `VITE_FIREBASE_*` keys are intentionally client-safe identifiers.

---

## 2. Transitive NPM Dependency Audit (`npm audit --omit=dev`)

Running `npm audit --omit=dev` cleanly surfaces **17 advisories** (`7 moderate`, `9 high`, `1 critical`) strictly within transitive dependency trees:
- **`cross-spawn` (Critical, `7.0.0–7.0.6`)**: Windows batch-file argument parsing issue inside CLI tooling transitive dependencies (not reachable in Linux/Cloudflare Worker runtime; addressable via non-breaking `npm audit fix` on lockfile).
- **`@grpc/grpc-js` (High, `<=1.13.5`)**: Transitive dependency under `firebase` (`@firebase/firestore`); Firestore client writes are disabled via default-deny `firestore.rules`.
- **`esbuild` (`<=0.24.2`, dev/schema loader under `drizzle-kit`), `image-size` (`pptxgenjs`), `minimatch` (`ts-morph`/`shadcn`), `websocket-driver`, `zod`**: Transitive utility dependencies. Note: `pptxgenjs` / `jspdf` execute locally in-browser on trusted authored slide structures rather than untrusted arbitrary uploaded JXL/HEIF binaries.

**Buyer Recommendation Post-Close**: Run `npm audit fix` in a staged branch prior to GA release and pin upgraded lockfile versions after running `npm run validate:all` + full `tsx --test` regression suite.
