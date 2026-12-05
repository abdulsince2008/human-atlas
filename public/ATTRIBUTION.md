# Alphatomy — Anatomy Data Attribution

## 1. Adult Male Base Reference (`BodyParts3D 4.0`)

BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.

- License: https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html (updated 2025-02-27)
- Dataset: https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
- License terms: https://creativecommons.org/licenses/by/4.0/
- Source geometry: `isa_BP3D_4.0_obj_99.zip`, BodyParts3D 4.0.
- English names and relationships: IS-A and PART-OF concept, element, and inclusion tables from the same archive.
- Publication: Mitsuhashi et al. (2009), BodyParts3D: 3D structure database for anatomical concepts. https://doi.org/10.1093/nar/gkn613

Adaptations: axes and units converted from millimeters/Z-up to meters/Y-up; translated to rest at the stage; geometry simplified using meshoptimizer with 0.2% relative error limit per structure; normals quantized to signed 16-bit; packed into 15 binary chunks (`public/models/body-0..14.bin.gz`); curated display system groupings and colors. The base source contains 2,234 individual OBJ meshes mapped across 3,432 named FMA hierarchy entries. Original source identity is preserved in the manifest.

## 2. Multi-Layer HuBMAP Human Reference Atlas Overlays (`CC BY 4.0`)

Current releases bundle **159 direct HuBMAP HRA 3D Reference Object Library meshes** (`CC BY 4.0`) paired with **8 co-registered female procedural reconstructions** across 4 overlay manifests (`2,401` total distinct bundled meshes; `2,301` active Male parts; `2,328` active Female parts):

- **Shared Enhancements (`public/models/shared/`):** `47` direct HuBMAP meshes (`Spinal Cord v1.1`, `Liver v1.2`, `Palatine Tonsil v1.1`, `Kidney v1.2`).
- **Male Enhancements (`public/models/male/`):** `20` direct HuBMAP meshes (`Male Pelvis v1.3`, `Bladder v1.2`, `Prostate v1.2`, `Male Vasculature v1.3`).
- **Adult Female Overlay v3.0 (`public/models/female/`):** `84` direct HuBMAP meshes (`55` HRA v1.5 Visible Human Female `DOI: 10.48539/HBM352.BTSQ.586` + `16` HRA v1.1 Mammary Gland + `13` HRA v1.3 Female Pelvic Blood Vasculature) paired with `8` co-registered procedural reconstructions (`HF_URETHRA`, `HF_ENDOMETRIUM`, `HF_CLITORIS`, `HF_VESTIBULAR_BULBS`, `HF_BARTHOLIN_GLANDS`, `HF_LABIA_MINORA`, `HF_LABIA_MAJORA`, `HF_MONS_PUBIS`) totaling `92` parts (`133,837` triangles), replacing `45` male-specific/pelvic meshes.
- **Optional Full-Term Placenta Layer (`public/models/optional/`):** `8` direct HuBMAP meshes (`HRA v1.1` placenta, amnion & umbilical vessels, toggled OFF by default).

Female 3D mode reuses `2,189` BodyParts3D adult male meshes outside the female pelvis, urinary bladder/urethra, female pelvic vessels, reproductive organs, and mammary glands. Alphatomy is an educational reference platform and is not a clinical or surgical planning tool.
