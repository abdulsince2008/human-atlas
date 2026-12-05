# Alphatomy — Complete Product Feature Inventory

Every module listed below is implemented and routable in the running SPA (`#/route` or `/route`). Screenshots are verified live renders from Chromium (`1440x900`).

---

## 1. Interactive 3D Human Anatomy Engine (`#/explorer`)

- **Sex Switching (`Male` / `Female`)**:
  - **Adult Male**: `2,301` active WebGL meshes (`2,234` BP3D 4.0 + `47` Shared HuBMAP HRA + `20` Male HuBMAP enhancements).
  - **Adult Female (v3.0)**: `2,328` active WebGL meshes (`92` female-adapted/specific parts [`84` HuBMAP + `8` procedural] + `47` Shared HuBMAP + `2,189` unadapted BP3D donor structures, swapping out `45` male-specific pelvic/urogenital meshes). Includes an optional toggle for **Pregnancy & Placenta (`8` meshes, OFF by default)**.
- **Merged-Batch WebGL Architecture**: Compiles multi-part organ systems efficiently while keeping per-part picking (`Raycast`), highlight tinting, isolation, hide/restore undo stack, and **Explode Inventory slider (`0%–100%`)**.
- **Regional Layer Peeling & Axial Clipping Planes**: Peel outer muscular/fascial shells by anatomical region or slice dynamically across transverse/sagittal/coronal axes.
- **PBR Material Presets & Camera Presets**: Instant `3/4`, `F` (Front), `B` (Back), `L` (Left), `R` (Right) camera snaps, zoom controls, reset, and shareable deep-link hashes (`#/explorer?sex=female&concept=FMA7088`).

![3D Male Explorer](media/02-explorer-3d-male.png)
![3D Female Explorer](media/03-explorer-3d-female.png)

---

## 2. Connected Split Study Workspace (`#/study`)

- **Persistent Single-Mount 3D Canvas + 8-Tab Curriculum Pane**:
  - Switch between *What It Is (Overview)*, *How It Works*, *Connections*, *Microscope & Scans*, *Real Cases & 3D Tours*, *Practice Questions*, *Books & Videos*, and *What's Next* **without losing WebGL context**.
- **3 Reading Depth Tiers**: Instant toggle between *Simple (Grades 6–12)*, *Standard (Pre-Med / MBBS)*, and *Deep / Clinical* explanations.
- **Linked Sub-Structure Pinning**: Clicking any linked child structure card highlights and orbits the 3D viewport directly to that mesh.

![Connected Split Study Workspace](media/04-study-workspace.png)

---

## 3. Structure Relationship Explorer (`#/relationships`)

- **3D Spatial Network & 2D Radial Graph**: Covers **`58`** structures with verified `origin`, `insertion`, `articulation`, `arterial`, `venous`, `innervation`, and `antagonist` links.
- **Multi-Mode Inspection**: Switch seamlessly between *Full Network*, *Focal Organ Only*, *Natural Anatomy*, *Illustrative Connectors: On/Off*, and the interactive *2D Radial Graph*.

![Structure Relationship Explorer](media/05-relationships-3d.png)

---

## 4. Assessments, Revision & 3D Practical Lab

- **OSPE 3D Spotter Practical Lab (`#/practical-lab`)**:
  - **Mode A (Blind Spotter)**: Highlights an unlabeled 3D organ for student identification.
  - **Mode B (3D Pinpoint)**: Gives a prompt and scores the student's click directly on the 3D mesh.
  - **Mode C (Anatomical Knowledge)** & **Mixed Examination**: Timed or untimed sessions (`1-Click 60s OSPE Spotter`).
  - Automatic routing of missed organs into an IndexedDB **Weak Structures Queue**.
- **MCQ Quiz Engine (`#/quiz`)**: **`1,458`** questions tagged by difficulty, system, and curriculum authority with full explanations.
- **Spaced Repetition & Bookmarks (`#/revision`, `#/bookmarks`)**: Mastery tracking, SM-2–style review queues, JSON export/import, and browser study state persistence.

![Alphatomy Practical Lab](media/06-practical-lab.png)

---

## 5. Multi-Disciplinary Labs & Curricula

- **16 Biomedical Domains / 280 Chapters / 296 Topics (`#/learn`, `#/systems`, `#/syllabus`)**: Spans gross anatomy, embryology, histology, physiology, neuroanatomy, pathology, pharmacology, and regional/systemic coursework aligned across **13 international curriculum authorities** (MBBS, USMLE, PLAB, NCLEX, GCSE/A-Level, etc.).
- **Educational Physiology Simulations (`#/physiology`)**:
  - `5` real quantitative mathematical models (*Cardiovascular*, *Respiratory*, *Renal*, *Musculoskeletal*, *Acid–Base & O2 Dissociation Curve*) with interactive sliders, clinical presets, and direct 3D organ links.
  - `1` transparently labeled *Endocrine (Spec)* planned simulation tab.
- **Histology Plates (`#/histology`)** & **Clinical Cases (`#/clinical`)**: Microscopy correlates, differential reasoning, and synchronized 3D organ targets.
- **Universal Instant Search (`#/search`, keyboard shortcut `/`)**: Searches all `3,432` FMA concepts, `296` topics, systems, and tools simultaneously.

![Physiology Labs](media/08-physiology-labs.png)

---

## 6. Educator Workspace, 3D Presentation Studio & Teacher Referral System

- **Teacher, Lecturer & Professor Workspace (`#/educator`)**:
  - Inspect `16` biomedical subjects or `13` exam authorities, reorder chapter sequences, author custom institutional syllabi, and export **`.pptx` decks**, **`.pdf` printable worksheets**, and **`.md` lecture outlines** directly in the browser (`jszip` + `jspdf`).
- **3D Presentation Studio (`#/present`)**:
  - Step-by-step deterministic 3D camera keyframes + captions + WebGL canvas **WebM video recording** (`MediaRecorder`), plus optional AI Visual Director lesson generation when `GEMINI_API_KEY` is configured on the server.
- **20%–30% Teacher & Lecturer Referral Program (`#/educator`, `#/pricing`)**:
  - Starter Educator (`20%` on `0–24` referrals), Cohort Builder (`25%` on `25–74`), Department Partner (`30%` on `75+`), backed by Whop webhook commission attribution and server-verified ledgers.

![Educator Workspace](media/07-educator-workspace.png)

---

## 7. Buyer Showcase & Enquiry Funnel (`/acquisition`, `#/acquisition`)

- **Pre-Revenue Acquisition Showcase Page**: Built specifically for prospective software acquirers—includes a **3–5 minute no-login Guided Buyer Demo** (`?autostart=1` deep links), verified live screenshot gallery, full technology/IP disclosure, and a persistent acquisition enquiry form (`POST /api/acquisition/enquiries`).

![Acquisition Page](media/09-acquisition-page.png)
