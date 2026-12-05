# Security Summary

**Reviewed Files**: 22  
**Issues Resolved**: 2  

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Response Hardening Headers | `worker/index.ts`, `server.ts` | 40, 181 | HTTP responses did not emit `X-Content-Type-Options: nosniff` or `Referrer-Policy` headers. | Low | Fixed | Added baseline response header wrappers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`) across Worker and Express entrypoints while preserving iframe embed compatibility. |
| Buyer Enquiry Input Validation & Abuse Protection | `worker/app.ts`, `server.ts`, `app/commercial/acquisition.ts` | 2522, 1326, 72 | New acquisition enquiry submission handler needed strict bounds, automated bot filtering, origin protection, rate limiting, and non-exposure of buyer contact records. | Medium | Fixed | Enforced shared `validateAcquisitionEnquiryInput` (type/length/control-character sanitization, strict email format check, honeypot trap check), same-origin/header verification, sliding-window IP rate limit (5 requests per 10 minutes), parameterized D1/SQLite/PostgreSQL inserts, and omitted any unauthenticated public GET listing endpoint. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & Key Isolation | `worker/app.ts`, `server.ts`, `.env.example` | Server credentials (`GEMINI_API_KEY`, `YOUTUBE_API_KEY`, `BILLING_WEBHOOK_SECRET`, `AI_QUOTA_SIGNING_SECRET`, `ACQUISITION_CONTACT_EMAIL`) stay strictly server-side; zero keys are prefixed with `VITE_` or committed to source. |
| Parameterized Database Queries | `worker/d1-billing-store.ts`, `server/billing-store.ts`, `server/pg-billing-store.ts` | All D1, SQLite, and Drizzle PostgreSQL statements use bound parameters (`?` / typed ORM values) with zero string interpolation. |
| Firestore Access Controls | `firestore.rules` | Retains strict default-deny posture outside authenticated Firebase UID and teacher-classroom ownership boundaries. |
| Path Traversal Guard | `server.ts`, `worker/index.ts` | `.bin -> .bin.gz` model chunk resolution checks normalized path boundaries inside `public/models` / `dist/models` and rejects `..` segments. |
| Webhook & Token Verification | `worker/edge-billing-service.ts`, `server/billing-service.ts`, `worker/edge-crypto.ts` | Standard Webhooks / Whop HMAC signatures and signed HMAC session tokens use constant-time byte comparisons. |

---

## PoC Verification

### Acquisition Enquiry Rate Limit, Origin Check & SQL Injection Resistance

#### Summary
| Field | Value |
|---|---|
| Issue Type | Abuse Prevention, CSRF / Origin Guard & Database Query Parameterization |
| Impact | Medium |
| Affected File | `worker/app.ts:2522`, `server.ts:1326`, `app/commercial/acquisition.ts:72` |
| Test Scenario | Submitting cross-origin POST without header, honeypot-populated payload, invalid email, SQL injection string `"buyer@example.com'; DROP TABLE acquisition_enquiries; --"`, and 6 rapid POST requests from the same client IP against `POST /api/acquisition/enquiries`. |

#### How It Was Fixed
State-changing `POST /api/acquisition/enquiries` enforces same-origin (`Origin === Host`) or `X-Requested-With: Anatomy360` checks before reading JSON, limits each IP to 5 submissions per 10 minutes, rejects populated honeypot fields (`companyWebsite`), validates input lengths and strict email format in `validateAcquisitionEnquiryInput`, and stores entries using parameterized SQL bindings (`VALUES (?, ?, ?, ...)`). No public `GET` list endpoint exists to leak stored enquiries.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Cross-origin POST without `Origin === Host` or `X-Requested-With: Anatomy360` reaches `worker/app.ts:2523` / `server.ts:1326` | Rejected with `403 FORBIDDEN_ORIGIN` |
| 2 | 6th rapid request from the same IP reaches `checkEnquiryRateLimit` (`worker/app.ts:255`) / `allowEnquiryRate` (`server.ts:1294`) | Blocked with `429 ENQUIRY_RATE_LIMITED` |
| 3 | Request with honeypot `companyWebsite: "http://spam.example"` or SQL injection email enters `validateAcquisitionEnquiryInput` (`app/commercial/acquisition.ts:78`) | Rejected cleanly with `400` before touching DB |
| 4 | Validated message containing SQL quotes enters `createAcquisitionEnquiry` (`worker/d1-billing-store.ts:1129`, `server/billing-store.ts:1052`) | Safely stored as literal bound parameter (`?`) without executing SQL |

#### Conclusion
**Fix Verified** - Cross-origin spoofing, automated spam floods, malformed payloads, and query injection attempts are rejected or neutralized across both Cloudflare Worker + D1 and Node Express + SQLite/PostgreSQL runtimes.
