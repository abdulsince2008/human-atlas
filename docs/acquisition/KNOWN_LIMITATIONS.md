# Alphatomy — Known Limitations & Pre-Transfer Disclosures

Complete due-diligence transparency is core to Alphatomy's acquisition package. Prospective buyers should evaluate the items below before pricing or closing:

---

## 1. Pre-Revenue Commercial Status
- **Revenue & Users**: Current verified trailing revenue is **$0**, active paying subscribers = **0**, and Seller KYC / live Whop production checkout keys (`WHOP_API_KEY`, `WHOP_WEBHOOK_SECRET`, `WHOP_PRODUCT_*`) are **unconfigured** until a buyer attaches their merchant account.
- **Buyer Impact**: Commercial architecture is implemented and unit-tested, but monetization requires plugging in buyer Whop/Stripe merchant credentials and activating `BILLING_ENABLED=true`.

## 2. Female 3D Model Mixed-Layer Scope
- The **Female (v3.0)** 3D view combines `92` female-adapted/specific parts (`84` HuBMAP HRA + `8` procedural) + `47` shared HuBMAP overlays alongside `2,189` unadapted BP3D donor structures (swapping out `45` male pelvic parts -> `2,328` total active meshes).
- All UI notices (`ExplorerView.tsx`, `public/ATTRIBUTION.md`, tests) disclose this **Mixed-Layer Disclosure** transparently; full female skeletal anthropometry morphing was intentionally scoped out rather than distorted artificially.

## 3. Content & Faculty Verification Gaps
- **Faculty Review Sign-Off**: `0 / 267` generated chapter packages carry external clinician/faculty sign-off (`awaiting_faculty_review` provenance tags are surfaced openly in UI).
- **Chapter Storyboard External Videos**: `app/data/video-resources.ts` holds **`32`** live-oEmbed-verified YouTube lectures across major systems, whereas auto-generated per-chapter storyboard slots (`0 / 267`) gracefully use deterministic `unavailable_fallback_script` panels rather than inventing fake external URLs.

## 4. Physiology Simulations (`5 Live + 1 Planned Spec`)
- `5` simulations (*Cardiovascular*, *Respiratory*, *Renal*, *Musculoskeletal*, *Acid–Base & O2 Dissociation*) use real quantitative equations with documented assumptions.
- `1` tab (*Endocrine*) renders an explicit **Endocrine (Spec)** educational preview rather than claiming a validated PK/PD differential solver.

## 5. Offline vs Live AI Tutor Dependencies
- `GEMINI_API_KEY` is intentionally **unset** in public/demo configurations so visitors are never exposed to unexpected server quota bills or leaked credentials.
- Without `GEMINI_API_KEY`, **3D Presentation Studio** automatically executes deterministic offline scripts and recording; enabling live LLM generation requires adding a buyer `GEMINI_API_KEY` secret.

## 6. Browser WebGL Requirements & Client Persistence
- Smooth WebGL 3D dissection requires WebGL2-capable desktop or modern mobile browsers (`2,301–2,328` active meshes cleanly batched).
- Student progress, custom syllabi, and flashcards currently store in browser `IndexedDB` / `LocalStorage` (plus JSON export/import) rather than multi-device Firestore sync (`firestore.rules` is hardened to default-deny unless a buyer explicitly activates cloud user syncing).
