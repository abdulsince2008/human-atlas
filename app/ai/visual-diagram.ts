import { HISTOLOGY_ENTRIES } from '../data/histology-data';
import { RADIOLOGY_CASES } from '../data/radiology-data';

export type VisualDiagramType =
  | 'pathway_flow'
  | 'layered_hierarchy'
  | 'comparison_matrix'
  | 'mechanism_cascade';

export type VisualNodeRole = 'origin' | 'pathway' | 'target' | 'clinical' | 'outcome';

export interface VisualDiagramNode {
  id: string;
  label: string;
  role: VisualNodeRole;
  detail?: string;
  conceptQuery?: string;
}

export interface VisualDiagramEdge {
  fromId: string;
  toId: string;
  relation?: string;
}

export interface VisualComparisonRow {
  label: string;
  left: string;
  right: string;
}

export interface VisualComparisonTable {
  leftHeading: string;
  rightHeading: string;
  rows: VisualComparisonRow[];
}

export interface VisualCheckpointCheck {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface AiVisualTeachingSpec {
  diagramType: VisualDiagramType;
  title: string;
  subtitle?: string;
  nodes: VisualDiagramNode[];
  edges: VisualDiagramEdge[];
  comparison?: VisualComparisonTable;
  checkpoint?: VisualCheckpointCheck;
  matchedPlateIds?: string[];
}

export interface VerifiedVisualPlate {
  id: string;
  title: string;
  kind: 'histology' | 'radiology';
  subtitle: string;
  imageUrl: string;
  credit: string;
  conceptIds: string[];
  keywords: string[];
}

const VALID_DIAGRAM_TYPES = new Set<VisualDiagramType>([
  'pathway_flow',
  'layered_hierarchy',
  'comparison_matrix',
  'mechanism_cascade',
]);

const VALID_NODE_ROLES = new Set<VisualNodeRole>([
  'origin',
  'pathway',
  'target',
  'clinical',
  'outcome',
]);

export const VERIFIED_VISUAL_PLATES: VerifiedVisualPlate[] = [
  ...HISTOLOGY_ENTRIES.filter(
    (entry) =>
      entry.specimenSlot.mediaStatus === 'verified_bundled_micrograph' &&
      Boolean(entry.specimenSlot.imageUrl),
  ).map((entry) => ({
    id: entry.id,
    title: entry.specimenSlot.title,
    kind: 'histology' as const,
    subtitle: `${entry.specimenSlot.stainProtocol} · ${entry.specimenSlot.expectedMagnification}`,
    imageUrl: entry.specimenSlot.imageUrl!,
    credit: entry.specimenSlot.attributionRequirement,
    conceptIds: entry.linkedConceptIds,
    keywords: [
      entry.title.toLowerCase(),
      entry.category.toLowerCase(),
      entry.canonicalSystem ?? '',
      ...entry.microscopicStructures.map((s) => s.toLowerCase()),
    ].filter(Boolean),
  })),
  ...RADIOLOGY_CASES.map((rad) => ({
    id: rad.id,
    title: rad.title,
    kind: 'radiology' as const,
    subtitle: `${rad.modality} · ${rad.planeOrProjection}`,
    imageUrl: rad.imageUrl,
    credit: `${rad.author} · ${rad.license}`,
    conceptIds: rad.linkedConceptIds,
    keywords: [
      rad.title.toLowerCase(),
      rad.modality.toLowerCase(),
      rad.canonicalSystem,
      ...rad.anatomicalLandmarks.map((l) => l.toLowerCase()),
    ],
  })),
];

const KEYWORD_SYNONYMS: Record<string, string[]> = {
  heart: ['cardiac', 'myocard', 'coronary', 'ventricle', 'atrium', 'chest', 'aorta'],
  brain: ['cerebr', 'cortex', 'cerebell', 'neural', 'stroke', 'mca', 'willis', 'ventricle', 'head', 'mri', 'ct'],
  lung: ['alveol', 'trachea', 'bronch', 'respirat', 'chest', 'pleura', 'oxygen'],
  kidney: ['renal', 'glomerul', 'nephron', 'tubule', 'ultrasound', 'urin'],
  liver: ['hepat', 'portal', 'lobule', 'bile', 'digest'],
  bone: ['osteon', 'femur', 'tibia', 'foot', 'skeletal', 'haversian', 'fracture'],
  artery: ['vascular', 'tunica', 'aorta', 'hemodynamic', 'ischemi'],
  skin: ['epiderm', 'dermis', 'keratin', 'integument'],
  lymph: ['lymph', 'spleen', 'follicle', 'immune'],
};

function sanitizeShortText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

export function validateAndNormalizeVisualSpec(
  raw: unknown,
): AiVisualTeachingSpec | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;

  const title = sanitizeShortText(obj.title, 120);
  if (!title) return undefined;

  const diagramType: VisualDiagramType = VALID_DIAGRAM_TYPES.has(
    obj.diagramType as VisualDiagramType,
  )
    ? (obj.diagramType as VisualDiagramType)
    : 'pathway_flow';

  const rawNodes = Array.isArray(obj.nodes) ? obj.nodes : [];
  const nodes: VisualDiagramNode[] = [];
  const nodeIds = new Set<string>();

  for (const item of rawNodes.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const label = sanitizeShortText(rec.label, 68);
    if (!label) continue;
    const rawId = sanitizeShortText(rec.id, 32) ?? `n${nodes.length + 1}`;
    const id = nodeIds.has(rawId) ? `${rawId}_${nodes.length + 1}` : rawId;
    nodeIds.add(id);

    const role: VisualNodeRole = VALID_NODE_ROLES.has(rec.role as VisualNodeRole)
      ? (rec.role as VisualNodeRole)
      : nodes.length === 0
        ? 'origin'
        : 'pathway';

    nodes.push({
      id,
      label,
      role,
      detail: sanitizeShortText(rec.detail, 140),
      conceptQuery: sanitizeShortText(rec.conceptQuery, 90),
    });
  }

  let comparison: VisualComparisonTable | undefined;
  if (obj.comparison && typeof obj.comparison === 'object') {
    const comp = obj.comparison as Record<string, unknown>;
    const leftHeading = sanitizeShortText(comp.leftHeading, 48);
    const rightHeading = sanitizeShortText(comp.rightHeading, 48);
    const rawRows = Array.isArray(comp.rows) ? comp.rows : [];
    const rows: VisualComparisonRow[] = [];
    for (const r of rawRows.slice(0, 5)) {
      if (!r || typeof r !== 'object') continue;
      const row = r as Record<string, unknown>;
      const label = sanitizeShortText(row.label, 44);
      const left = sanitizeShortText(row.left, 90);
      const right = sanitizeShortText(row.right, 90);
      if (label && left && right) {
        rows.push({ label, left, right });
      }
    }
    if (leftHeading && rightHeading && rows.length > 0) {
      comparison = { leftHeading, rightHeading, rows };
    }
  }

  // Must carry either >= 2 diagram nodes or a comparison matrix
  if (nodes.length < 2 && !comparison) return undefined;

  const edges: VisualDiagramEdge[] = [];
  if (Array.isArray(obj.edges)) {
    for (const e of obj.edges.slice(0, 10)) {
      if (!e || typeof e !== 'object') continue;
      const rec = e as Record<string, unknown>;
      const fromId = sanitizeShortText(rec.fromId, 32);
      const toId = sanitizeShortText(rec.toId, 32);
      if (fromId && toId && fromId !== toId && nodeIds.has(fromId) && nodeIds.has(toId)) {
        edges.push({
          fromId,
          toId,
          relation: sanitizeShortText(rec.relation, 44),
        });
      }
    }
  }

  // Auto-link sequential chain if nodes >= 2 and AI omitted edges on a flow/cascade diagram
  if (edges.length === 0 && nodes.length >= 2 && diagramType !== 'comparison_matrix') {
    for (let i = 0; i < nodes.length - 1; i += 1) {
      edges.push({ fromId: nodes[i].id, toId: nodes[i + 1].id });
    }
  }

  let checkpoint: VisualCheckpointCheck | undefined;
  if (obj.checkpoint && typeof obj.checkpoint === 'object') {
    const cp = obj.checkpoint as Record<string, unknown>;
    const question = sanitizeShortText(cp.question, 200);
    const explanation = sanitizeShortText(cp.explanation, 260);
    const opts = Array.isArray(cp.options)
      ? cp.options
          .filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
          .map((o) => o.trim().slice(0, 100))
          .slice(0, 4)
      : [];
    if (question && explanation && opts.length >= 2) {
      const rawIdx =
        typeof cp.correctIndex === 'number' && Number.isInteger(cp.correctIndex)
          ? cp.correctIndex
          : 0;
      checkpoint = {
        question,
        options: opts,
        correctIndex: Math.max(0, Math.min(opts.length - 1, rawIdx)),
        explanation,
      };
    }
  }

  const plateSet = new Set<string>();
  const validPlateIds = new Set(VERIFIED_VISUAL_PLATES.map((p) => p.id));
  if (Array.isArray(obj.matchedPlateIds)) {
    for (const pid of obj.matchedPlateIds.slice(0, 3)) {
      if (typeof pid === 'string' && validPlateIds.has(pid.trim())) {
        plateSet.add(pid.trim());
      }
    }
  }

  return {
    diagramType,
    title,
    subtitle: sanitizeShortText(obj.subtitle, 140),
    nodes,
    edges,
    comparison,
    checkpoint,
    matchedPlateIds: plateSet.size > 0 ? [...plateSet] : undefined,
  };
}

export function matchVerifiedVisualPlates(
  queryOrTerms: string,
  maxResults = 2,
  selectedConceptId?: string | null,
): VerifiedVisualPlate[] {
  const lower = queryOrTerms.toLowerCase();
  const expandedTerms = new Set<string>(
    lower
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3),
  );

  for (const [root, syns] of Object.entries(KEYWORD_SYNONYMS)) {
    if (lower.includes(root) || syns.some((s) => lower.includes(s))) {
      expandedTerms.add(root);
      for (const s of syns) expandedTerms.add(s);
    }
  }

  const scored = VERIFIED_VISUAL_PLATES.map((plate) => {
    let score = 0;
    if (selectedConceptId && plate.conceptIds.includes(selectedConceptId)) {
      score += 8;
    }
    const haystack = `${plate.title.toLowerCase()} ${plate.keywords.join(' ')}`;
    for (const term of expandedTerms) {
      if (haystack.includes(term)) score += 2;
    }
    return { plate, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, Math.max(1, maxResults)).map((s) => s.plate);
}

export interface VisualBoardPreset {
  id: string;
  label: string;
  spec: AiVisualTeachingSpec;
}

export const CURATED_DEMO_VISUAL_LESSONS: VisualBoardPreset[] = [
  {
    id: 'coronary_cascade',
    label: 'Coronary Perfusion & LAD Cascade',
    spec: {
      diagramType: 'mechanism_cascade',
      title: 'Left Coronary Perfusion & Anterior Ischemic Cascade',
      subtitle: 'Click any block to focus its FMA structure directly inside the 3D viewport',
      nodes: [
        {
          id: 'n1',
          label: 'Ascending Aorta',
          role: 'origin',
          detail: 'Left aortic sinus supplies left main coronary artery during diastole.',
          conceptQuery: 'FMA3736',
        },
        {
          id: 'n2',
          label: 'Heart (LAD Territory)',
          role: 'pathway',
          detail: 'Supplies anterior LV wall & anterior two-thirds of interventricular septum.',
          conceptQuery: 'FMA7088',
        },
        {
          id: 'n3',
          label: 'Sternum (Anterior Shield)',
          role: 'target',
          detail: 'Peel thoracic cage layers to expose pericardium & coronary sulci.',
          conceptQuery: 'FMA7485',
        },
        {
          id: 'n4',
          label: 'Subendocardial Ischemia',
          role: 'clinical',
          detail: 'ATP drops -> impaired LV relaxation -> precordial ST changes.',
          conceptQuery: 'FMA7088',
        },
      ],
      edges: [
        { fromId: 'n1', toId: 'n2', relation: 'coronary ostium' },
        { fromId: 'n2', toId: 'n3', relation: 'deep to' },
        { fromId: 'n2', toId: 'n4', relation: 'if occluded' },
      ],
      comparison: {
        leftHeading: 'LAD Territory',
        rightHeading: 'RCA Territory',
        rows: [
          { label: 'Myocardial Wall', left: 'Anterior LV & apex', right: 'Inferior LV & RV free wall' },
          { label: 'Conduction Node', left: 'Anterior bundle branches', right: 'SA node (~60%) & AV node (~85%)' },
        ],
      },
      checkpoint: {
        question: 'During which phase of the cardiac cycle does left ventricular myocardial perfusion peak?',
        options: ['Ventricular diastole', 'Isovolumetric contraction'],
        correctIndex: 0,
        explanation:
          'Systolic myocardial compression throttles intramural coronary vessels, so LV perfusion occurs predominantly in diastole.',
      },
      matchedPlateIds: ['hist-muscle-cardiac', 'rad-chest-pa-xray'],
    },
  },
  {
    id: 'neuro_circle_willis',
    label: 'Cerebral Circulation & Collateral Loop',
    spec: {
      diagramType: 'pathway_flow',
      title: 'Cerebral Parenchyma & Anterior-Posterior Collateral Flow',
      subtitle: 'Interactive neurovascular map with MRI/microscopy correlation',
      nodes: [
        {
          id: 'n1',
          label: 'Internal Carotid & Vertebral',
          role: 'origin',
          detail: 'Dual inflow meeting at skull base arterial ring.',
          conceptQuery: 'FMA3736',
        },
        {
          id: 'n2',
          label: 'Brain (Cerebral Cortex)',
          role: 'pathway',
          detail: 'Gray matter ribbon receives high-flow cortical arterial branches.',
          conceptQuery: 'FMA50801',
        },
        {
          id: 'n3',
          label: 'Cerebellum',
          role: 'target',
          detail: 'Posterior fossa perfusion via SCA, AICA, and PICA.',
          conceptQuery: 'FMA67944',
        },
      ],
      edges: [
        { fromId: 'n1', toId: 'n2', relation: 'anterior & middle' },
        { fromId: 'n1', toId: 'n3', relation: 'vertebrobasilar' },
      ],
      matchedPlateIds: ['rad-brain-mri-t2-axial', 'hist-nervous-cortex'],
    },
  },
  {
    id: 'renal_filtration',
    label: 'Renal Architecture & Filtration Gradient',
    spec: {
      diagramType: 'layered_hierarchy',
      title: 'Renal Cortex-to-Ureter Architecture',
      subtitle: 'Macroscopic ultrasound matched with glomerular microanatomy',
      nodes: [
        {
          id: 'n1',
          label: 'Kidney Parenchyma',
          role: 'origin',
          detail: 'Retroperitoneal cortex housing ~1 million nephrons per kidney.',
          conceptQuery: 'FMA7203',
        },
        {
          id: 'n2',
          label: 'Glomerular Capsule & PCT',
          role: 'pathway',
          detail: 'Ultrafiltration at podocyte slits followed by ~65% isotonic reabsorption.',
          conceptQuery: 'FMA7203',
        },
        {
          id: 'n3',
          label: 'Urinary Bladder Drainage',
          role: 'outcome',
          detail: 'Pelvis -> muscular ureter peristalsis -> detrusor reservoir.',
          conceptQuery: 'FMA15900',
        },
      ],
      edges: [
        { fromId: 'n1', toId: 'n2', relation: 'renal cortex' },
        { fromId: 'n2', toId: 'n3', relation: 'collecting ducts' },
      ],
      matchedPlateIds: ['hist-organ-renal-corpuscle', 'rad-kidney-ultrasound'],
    },
  },
];
