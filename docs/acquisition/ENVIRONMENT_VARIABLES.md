# Alphatomy — Environment Variables & Secrets Reference

Alphatomy cleanly separates **public build-time client configuration (`VITE_*`)**, **non-secret server runtime vars**, and **private server secrets**. All defaults degrade gracefully if left unset during evaluation.

---

## 1. Public Client Build Variables (`VITE_*`)

| Variable | Required? | Purpose | Fallback When Unset |
|---|---|---|---|
| `VITE_FIREBASE_API_KEY` | Optional | Firebase Web Auth API key | Auth operates in local guest mode |
| `VITE_FIREBASE_AUTH_DOMAIN` | Optional | Firebase Auth domain | Auth operates in local guest mode |
| `VITE_FIREBASE_PROJECT_ID` | Optional | Firebase project identifier | Auth operates in local guest mode |
| `VITE_FIREBASE_APP_ID` | Optional | Firebase web app identifier | Auth operates in local guest mode |
| `VITE_BILLING_PREVIEW_OPEN` | Optional | Set `"true"` to preview unlocked workspace modules pre-checkout | Standard tier gating / preview notice |

*(Note: Frontend `VITE_FIREBASE_*` keys are intentionally public Web SDK client identifiers per Firebase design and are safe in client bundles. Default-deny `firestore.rules` protects Firestore.)*

---

## 2. Server Runtime Variables (Worker `wrangler.jsonc` `[vars]` or Node `.env`)

| Variable | Required? | Purpose | Fallback When Unset |
|---|---|---|---|
| `PORT` | Node only | HTTP listen port (`3000` default) | `3000` |
| `APP_BASE_URL` | Recommended | Canonical production origin for CORS allowlists & checkout redirects (e.g., `https://alphatomy.elysiumforge.solutions`) | Localhost / same-origin fallback |
| `BILLING_ENABLED` | Optional | Master flag enabling live Whop checkout links (`"true"` / `"false"`) | `"false"` (pre-commercial preview mode) |
| `WHOP_PRODUCT_STUDENT_ID` | For Billing | Whop Product ID for Student Pro | Returns `"Billing not configured"` HTTP 503 on live checkout |
| `WHOP_PRODUCT_EDUCATOR_ID` | For Billing | Whop Product ID for Educator Plus | Returns `"Billing not configured"` HTTP 503 on live checkout |
| `WHOP_PLAN_STUDENT_ID` | For Billing | Whop Plan ID for Student Pro | Unavailable until configured |
| `WHOP_PLAN_EDUCATOR_ID` | For Billing | Whop Plan ID for Educator Plus | Unavailable until configured |
| `BILLING_DB_PATH` | Node + SQLite | Override path to SQLite DB file | `./data/billing.sqlite` |
| `FIREBASE_PROJECT_ID` | For JWT Verify | Firebase Project ID used to verify RS256 Bearer tokens in Cloudflare Worker (`jose` / JWKS) | Auth endpoints treat session as anonymous/unverified unless token verify succeeds |
| `ACQUISITION_CONTACT_EMAIL` | Optional | Public buyer contact address returned by `GET /api/acquisition/config` for optional direct `mailto:` fallback | Omitted (`null`); form still saves enquiries cleanly to database |

---

## 3. Private Server Secrets (Never Commit — Set via Cloudflare Secrets / Host Manager)

| Secret | Required? | Purpose | Fallback When Unset |
|---|---|---|---|
| `GEMINI_API_KEY` | For Live AI | Server-side key for `@google/genai` routes (`/api/ai/navigator`, `/api/ai/presentation`, `/api/ai/tutor`, `/api/ai/tts`, `/api/ai/quiz`) | `/api/ai/status` reports `configured: false`; Presentation Studio & demos use deterministic offline lessons |
| `WHOP_API_KEY` | For Billing | Whop API key to create checkout sessions & fetch billing status | Live checkout disabled cleanly; `/api/billing/plans` & referral calculators remain functional |
| `WHOP_WEBHOOK_SECRET` | For Billing | Shared secret used to HMAC-verify `X-Whop-Signature` webhooks | Webhooks rejected (`401`/`503`) so spoofed payloads cannot grant tiers |
| `DATABASE_URL` | Node + Postgres | PostgreSQL connection string for `server/pg-billing-store.ts` & Drizzle | Falls back automatically to `node:sqlite` (`BILLING_DB_PATH`) |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Node Auth Verify | Service account JSON string for `firebase-admin` on Node/Express backend | Express falls back safely without crashing |

---

## `.env.example` Sync Status

`.env.example` documents every non-secret key name listed above cleanly with zero embedded credentials or API tokens.
