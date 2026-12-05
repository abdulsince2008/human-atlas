# Third-Party Licenses & Attribution

This document records the audited origin, license, commercial-use status, and attribution requirements for every external dataset, open-source package, and font/asset used in **Alphatomy**.

## 1. 3D Anatomical Dataset & Meshes

### BodyParts3D 4.0
- **Asset Name:** BodyParts3D (Adult Male Reference Anatomy, `isa_BP3D_4.0_obj_99.zip`)
- **Copyright Holder:** © The Database Center for Life Science (DBCLS)
- **Source URL:** https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
- **Official License URL:** https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/)
- **Commercial Use Permitted:** Yes (CC BY 4.0 permits commercial use and adaptation with attribution)
- **Modification Permitted:** Yes (adapted to meters/Y-up, simplified via `meshoptimizer` with 0.2% relative error bound, quantized int16 normals, packed into 15 binary chunks under `public/models/`)
- **Required Attribution:**
  > "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International."
- **Where Used:** `public/models/atlas.json` and `public/models/body-0.bin.gz` through `public/models/body-14.bin.gz`, rendered in `app/scene.tsx`.
- **Source Publication:** Mitsuhashi et al. (2009), *BodyParts3D: 3D structure database for anatomical concepts*, Nucleic Acids Research, https://doi.org/10.1093/nar/gkn613

### HuBMAP Human Reference Atlas 3D Reference Library (Shared, Male, Female v3.0 & Optional Layers)
- **Asset Name:** HuBMAP HRA 3D Reference Organ Library (`159` direct CC BY 4.0 meshes) paired with `8` Anatomically Co-Registered Procedural Reconstructions:
  - **Shared Enhancements (`public/models/shared/`):** `47` meshes (`33,766` triangles) — Spinal Cord v1.1 (C1–S5), Liver v1.2 (porta hepatis + 6 ligaments), Palatine Tonsil v1.1 (bilateral), Kidney v1.2 (cortex/medulla/columns/hilum)
  - **Male Enhancements (`public/models/male/`):** `20` meshes (`16,969` triangles) — Male Pelvis v1.3 (coccyx), Bladder v1.2 (trigone/neck), Prostate v1.2 (13 zonal/ductal sub-parts), Male Vasculature v1.3 (4 rectal veins)
  - **Adult Female Overlay v3.0 (`public/models/female/`):** `84` direct HuBMAP meshes (`55` HRA v1.5 Visible Human Female `DOI: 10.48539/HBM352.BTSQ.586` + `16` HRA v1.1 Mammary Gland + `13` HRA v1.3 Female Pelvic Blood Vasculature) paired with `8` co-registered reconstructions (`HF_URETHRA`, `HF_ENDOMETRIUM`, `HF_CLITORIS`, `HF_VESTIBULAR_BULBS`, `HF_BARTHOLIN_GLANDS`, `HF_LABIA_MINORA`, `HF_LABIA_MAJORA`, `HF_MONS_PUBIS`) for `92` total female parts (`133,837` triangles) replacing `45` male-specific/pelvic parts
  - **Optional Full-Term Placenta Layer (`public/models/optional/`):** `8` meshes (`13,267` triangles) — HRA v1.1 Full-Term Placenta, Amnion & Umbilical Vessels (OFF by default)
- **Copyright Holder:** HuBMAP Consortium / Indiana University & U.S. National Library of Medicine
- **Source URL:** https://humanatlas.io/3d-reference-library
- **Official License URL:** https://creativecommons.org/licenses/by/4.0/
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/)
- **Commercial Use Permitted:** Yes (CC BY 4.0 permits commercial use and adaptation with attribution)
- **Modification Permitted:** Yes (co-registered into BP3D meter/Y-up coordinate frame, simplified via `meshoptimizer`)
- **Required Attribution:**
  > "HuBMAP Human Reference Atlas 3D Reference Organ Library, licensed under CC Attribution 4.0 International (CC BY 4.0)."
- **Where Used:** `public/models/shared/shared-enhancements.json`, `public/models/male/male-enhancements.json`, `public/models/female/female-atlas.json`, and `public/models/optional/pregnancy-placenta.json`, loaded dynamically in `app/scene.tsx` (`2,301` active Male parts / `2,328` active Female parts / `2,401` total distinct assets).

---

## 2. Base Application & Rendering Code

### Human Atlas
- **Repository:** https://github.com/ashemag/human-atlas
- **License:** MIT License (see `LICENSE`)
- **Commercial Use Permitted:** Yes
- **Modification Permitted:** Yes
- **Attribution Requirement:** Preserve copyright notice (`Copyright (c) 2026 ashemag`) and MIT license text in `LICENSE`.
- **Where Used:** Core Three.js merged-geometry + GPU `DataTexture` rendering engine (`app/scene.tsx`), binary loader (`app/model-download.ts`), explosion packing algorithm (`app/explosion-layout.ts`), and pointer tap disambiguation (`app/pointer-tap.ts`).

---

## 3. Runtime, Backend & UI Dependencies (Audited against `package.json`)

| Package | Version in `package.json` | License | Purpose in Alphatomy |
|---|---|---|---|
| **three** | `^0.159.0` | MIT | WebGL 3D scene engine, OrbitControls, RoomEnvironment, Raycaster |
| **react** / **react-dom** | `19.2.6` | MIT | UI component runtime |
| **recharts** | `3.8.0` | MIT | Study Dashboard per-system bar charts |
| **lucide-react** | `1.31.0` | ISC | UI affordance iconography |
| **@base-ui/react** / **@shadcn/react** | `1.7.0` / `0.3.0` | MIT | Accessible UI primitives |
| **cmdk** / **input-otp** / **embla-carousel-react** / **react-day-picker** / **react-resizable-panels** | `1.1.1` / `1.4.2` / `8.5.2` / `9.8.1` / `4.5.8` | MIT | UI widget helpers |
| **date-fns** | `4.1.0` | MIT | Date/time formatting utilities |
| **tailwindcss** / **tw-animate-css** | `4.2.1` / `1.4.0` | MIT | CSS utility & design token system |
| **class-variance-authority** / **clsx** / **tailwind-merge** | `0.7.1` / `2.1.1` / `3.6.0` | Apache-2.0 / MIT | Class composition helpers |
| **pptxgenjs** / **jspdf** | `^4.0.1` / `^4.2.1` | MIT | Client-side PowerPoint (`.pptx`) & PDF (`.pdf`) exports |
| **express** | `^5.3.0` | MIT | Local Node development/API server (`server.ts`) |
| **firebase** / **firebase-admin** | `^13.4.0` / `^14.5.1` | Apache-2.0 | Optional Auth, Firestore classrooms & server ID token verification |
| **@whop/checkout** | `^0.7.0` | MIT | Embedded Whop billing checkout component |
| **@google/genai** | `^3.6.1` | Apache-2.0 | Gemini API type/SDK support |
| **drizzle-orm** / **pg** / **dotenv** | `^0.45.4` / `^8.23.1` / `^18.0.10` | Apache-2.0 / MIT / BSD-2-Clause | Optional Cloud SQL PostgreSQL ORM & env loader |
| **meshoptimizer** / **vite-plugin-pwa** / **tsx** / **eslint** / **oxlint** / **drizzle-kit** | Dev & build tooling | MIT / Apache-2.0 | Build-time mesh optimization, PWA manifest, linting & migrations |

### Wikimedia Commons CC-Licensed Educational Media (`public/media/`)
- **Histology Light Micrographs (`public/media/histology/`):** 10 verified Creative Commons (`CC0` / `CC BY` / `CC BY-SA`) light-microscopy images, credited per-image inside `app/data/histology-data.ts`.
- **De-Identified Normal Radiology Plates (`public/media/radiology/`):** 5 verified Creative Commons (`CC0` / `CC BY` / `CC BY-SA`) normal reference scans, credited per-image inside `app/data/radiology-data.ts`.

---

## 4. Fonts & Browser Storage

- **Typography:** Plus Jakarta Sans, DM Sans, and IBM Plex Mono (Open Font License 1.1 / system sans-serif fallbacks).
- **Client Persistence:** Browser-native **IndexedDB** (`Anatomy360StudyDB`) and **Web Storage** (`localStorage`), keeping all student progress and bookmarks on the user's device unless signed into optional Firebase Classroom sync.

---

## 5. Unavailable / Excluded Assets (Honest Scope Disclosure)

- **Female & Shared Coverage Disclosures:** Systemic female cranium/thorax/limbs (`2,189` base parts, `94.0%`) remain reused from BodyParts3D adult male meshes while the `92`-part Female v3.0 overlay handles female bony pelvis, urinary bladder/urethra, female pelvic vessels, reproductive viscera, external vulva, and mammary glands (`2,328` active Female parts). Remaining open gaps across Male (`79` gap meshes) and Female (`113` gap meshes) are documented in `ANATOMY360_COMPLETE_ANATOMY_COVERAGE_AUDIT.md`.
- **Pediatric Reference 3D Model:** Not bundled in `public/models/`.
- **Per-Chapter Clinical Microscopy & Radiology Libraries:** `public/media/histology/` (10 starter micrographs) and `public/media/radiology/` (5 normal starter plates) supplement written modules, while complete per-chapter `C1–C18` and `N1–N14` clinical slide/smear/DICOM series remain `asset_required`.
- **Z-Anatomy (`Z-Anatomy/Models`):** Excluded pending per-asset license harmonization so Alphatomy maintains clean MIT + CC BY 4.0 distribution terms.
