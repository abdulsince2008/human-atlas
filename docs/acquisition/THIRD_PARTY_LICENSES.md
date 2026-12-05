# Alphatomy — Third-Party Licenses & Intellectual Property Separation

A clear 5-layer ownership separation protects both seller and buyer during source transfer:

---

## 5-Layer IP Ownership Breakdown

### Layer 1 — Original Proprietary Source Code (**100% Transferred to Buyer**)
All original application code written for Alphatomy transfers cleanly with full copyright ownership to the buyer upon closing:
- React 19 UI components, pages, CSS design tokens, routing, Split Study Workspace, and `/acquisition` showcase
- Three.js merged-batch loader, sex-diff compiler, layer peel engine, clipping planes, and presentation timeline director
- 16-domain curriculum schema, educator exporters (`.pptx`, `.pdf`, `.md`), physiology mathematical evaluators, referral commission engine, Cloudflare Worker router, Express parity server, D1 migrations, and unit tests.

### Layer 2 — Open-Licensed 3D Anatomical Meshes (**Retained Under Permissive Open Licenses**)
No proprietary anatomical mesh paywalls exist; attribution must be preserved in `/ATTRIBUTION.md` and UI `About & Licenses`:
- **BodyParts3D (DBCLS / RIKEN)**: Licensed under **CC BY-SA 2.1 Japan** (`2,234` adult male structural meshes, mapped to FMA IDs). *(Requirement: Retain credit & share derivative mesh modifications under CC BY-SA 2.1 JP.)*
- **HuBMAP Human Reference Atlas (HRA v1.3 / v1.4+)**: Licensed under **CC BY 4.0** (`47` Shared + `20` Male + `84` Female co-registered organ/pelvic/mammary + `8` Placenta enhancements).
- **Procedural Female Pelvic Floor / Supporting Meshes (`8` parts)**: Original procedural geometry generated in codebase (`app/female-atlas*`).

### Layer 3 — Open Educational Reference Text & Video Links
- **OpenStax Anatomy & Physiology 2e / OpenStax Microbiology / Chemistry**: Referenced concepts under **CC BY 4.0** attribution (`https://openstax.org`).
- **Curated External Video Links (`32` entries in `app/data/video-resources.ts`)**: Public YouTube links verified via oEmbed; copyright of videos remains with respective third-party creators (embedded/linked, never re-hosted).

### Layer 4 — Runtime & Development NPM Packages (`package.json`)
All JavaScript/TypeScript dependencies are standard permissive open-source licenses (`MIT`, `Apache-2.0`, `ISC`, `BSD-2-Clause`, `BSD-3-Clause`):
- **Core UI & 3D**: `react ^19.2.1`, `react-dom ^19.2.1`, `three ^0.184.0`, `lucide-react ^0.577.0`, `jszip ^3.10.1`, `jspdf ^4.2.1`
- **Backend, Auth, AI & Commercial**: `express ^4.21.2`, `dotenv ^17.2.3`, `@google/genai ^1.29.0`, `@whop/checkout ^0.0.48`, `firebase ^12.11.0`, `firebase-admin ^13.8.0`, `drizzle-orm ^0.45.2`, `pg ^8.20.0`, `better-sqlite3 ^12.4.1`
- **Tooling & Build**: `vite ^6.2.0`, `@vitejs/plugin-react ^5.0.4`, `typescript ~5.8.2`, `wrangler ^4.77.0`, `tsx ^4.21.0`, `tailwindcss ^4.1.14`, `@tailwindcss/vite ^4.1.14`, `vite-plugin-pwa ^1.2.0`

### Layer 5 — Brand & Domain
- **Alphatomy** name, UI identity, and configured custom domain routing (`alphatomy.elysiumforge.solutions`) transfer as agreed in the Asset Purchase Agreement (APA). Note: `metadata.json` retains internal applet identifier `"Anatomy 360"` cleanly for AI Studio compatibility.

See root [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md) and [public/ATTRIBUTION.md](../../public/ATTRIBUTION.md) for machine-validated license records (`npm run validate:licenses`).
