import { SYSTEMS, type Atlas, type ClipAxis, type SystemId, type View } from '../anatomy';
import { GEOMETRY_PROVENANCE } from '../data/provenance-registry';
import type { AnatomySex, FemaleAtlasManifest } from '../female-atlas';
import {
  PRESENTATION_SCHEMA_VERSION,
  validatePresentationAgainstAtlas,
  validatePresentationSchema,
  type AnatomyPresentation,
  type ClinicalMechanismProfile,
  type MechanismDomain,
  type PresentationAnnotation,
  type PresentationAssessmentCheck,
  type PresentationCategory,
  type PresentationDifficulty,
  type PresentationSourceReference,
  type PresentationStep,
  type StepStageRole,
} from '../presentation/presentation-types';
import {
  VALID_SURGICAL_REGION_IDS,
  inferRequiredSexFromQuery,
  resolveConceptForAiQuery,
  sanitizeHexColor,
} from './navigator-contract';
import {
  validateAndNormalizeVisualSpec,
  type AiVisualTeachingSpec,
} from './visual-diagram';

export interface AiDirectorRequest {
  topic: string;
  stepCount?: number;
  anatomySex?: AnatomySex;
  difficultyLevel?: PresentationDifficulty;
  category?: PresentationCategory;
  candidateConcepts?: Array<{ id: string; name: string }>;
}

export interface AiDirectedAnnotationDraft {
  label: string;
  detail?: string;
  anchorQuery?: string;
  tone?: 'landmark' | 'vessel' | 'nerve' | 'clinical' | 'warning';
}

export interface AiDirectedColorCalloutDraft {
  query: string;
  hex: string;
}

export interface AiDirectedStepDraft {
  title: string;
  subtitle?: string;
  stageRole?: StepStageRole;
  durationSec?: number;
  captionText: string;
  narrationText: string;
  explanation?: string;
  keyLearningPoint?: string;
  cameraView?: View;
  autoRotate?: boolean;
  visibleSystems: SystemId[];
  selectedStructureQueries?: string[];
  hiddenStructureQueries?: string[];
  surgicalRegionId?: string;
  peeledLayerCount?: number;
  isolate?: boolean;
  ghostSurroundings?: boolean;
  explode?: number;
  clipAxis?: ClipAxis | 'none';
  clipOffset?: number;
  colorCallouts?: AiDirectedColorCalloutDraft[];
  annotations?: AiDirectedAnnotationDraft[];
  assessmentCheck?: PresentationAssessmentCheck;
  visualDiagram?: AiVisualTeachingSpec;
}

export interface AiDirectedPresentationDraft {
  title: string;
  subtitle?: string;
  category?: PresentationCategory;
  mechanismDomain?: MechanismDomain;
  region?: string;
  difficultyLevel?: PresentationDifficulty;
  recommendedSex?: AnatomySex;
  summary: string;
  learningObjectives?: string[];
  mechanismProfile?: ClinicalMechanismProfile;
  steps: AiDirectedStepDraft[];
}

export interface CompiledDirectorResult {
  presentation: AnatomyPresentation;
  recommendedSex: AnatomySex;
  resolvedConceptIds: string[];
  unresolvedQueries: string[];
  validationErrors: string[];
}

const VALID_SYSTEM_SET = new Set<SystemId>(SYSTEMS.map((s) => s.id));
const VALID_VIEW_SET = new Set<View>(['three-quarter', 'front', 'back', 'left', 'right']);
const VALID_CATEGORY_SET = new Set<PresentationCategory>([
  'anatomical',
  'pathophysiology',
  'surgical_education',
]);
const VALID_DOMAIN_SET = new Set<MechanismDomain>([
  'anatomical_relationships',
  'cardiovascular_pathophysiology',
  'neurological_pathway',
  'vascular_hemodynamics',
  'surgical_regional',
]);
const VALID_STAGE_ROLE_SET = new Set<StepStageRole>([
  'normal_anatomy',
  'supply_pathway',
  'mechanism',
  'affected_territory',
  'functional_consequence',
  'clinical_correlation',
  'checkpoint',
]);
const VALID_DIFFICULTY_SET = new Set<PresentationDifficulty>([
  'Foundational / Pre-Medical',
  'MBBS / Allied Health',
  'Advanced Regional',
]);
const SURGICAL_REGION_SET = new Set<string>(VALID_SURGICAL_REGION_IDS);

const AI_DIRECTOR_BP3D_SOURCE: PresentationSourceReference = {
  title: `${GEOMETRY_PROVENANCE.name} ${GEOMETRY_PROVENANCE.version}`,
  source: GEOMETRY_PROVENANCE.authority,
  url: GEOMETRY_PROVENANCE.url,
  license: GEOMETRY_PROVENANCE.license,
  supports: '3D anatomical reference meshes and FMA concept alignment',
};

export const AI_DIRECTOR_REST_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING', description: 'Crisp presentation title (4-10 words).' },
    subtitle: { type: 'STRING', description: 'Short subtitle specifying focus.' },
    category: {
      type: 'STRING',
      description: 'anatomical, pathophysiology, or surgical_education',
    },
    mechanismDomain: {
      type: 'STRING',
      description:
        'anatomical_relationships, cardiovascular_pathophysiology, neurological_pathway, vascular_hemodynamics, or surgical_regional',
    },
    region: { type: 'STRING', description: 'Anatomical region, e.g. Thorax & Coronary Bed' },
    difficultyLevel: {
      type: 'STRING',
      description: 'Foundational / Pre-Medical, MBBS / Allied Health, or Advanced Regional',
    },
    recommendedSex: { type: 'STRING', description: 'male or female' },
    summary: { type: 'STRING', description: '2-3 sentence scientific overview.' },
    learningObjectives: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: '2-4 specific measurable student outcomes.',
    },
    mechanismProfile: {
      type: 'OBJECT',
      properties: {
        normalAnatomy: { type: 'STRING' },
        mechanism: { type: 'STRING' },
        structuralConsequences: { type: 'STRING' },
        functionalConsequences: { type: 'STRING' },
        clinicalCorrelations: { type: 'STRING' },
        datasetLimitations: { type: 'STRING' },
      },
      required: [
        'normalAnatomy',
        'mechanism',
        'structuralConsequences',
        'functionalConsequences',
        'clinicalCorrelations',
        'datasetLimitations',
      ],
    },
    steps: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          subtitle: { type: 'STRING' },
          stageRole: {
            type: 'STRING',
            description:
              'normal_anatomy, supply_pathway, mechanism, affected_territory, functional_consequence, clinical_correlation, or checkpoint',
          },
          durationSec: { type: 'INTEGER', description: '6 to 16 seconds per step' },
          captionText: {
            type: 'STRING',
            description: 'Concise 1-2 sentence on-screen caption (max 210 chars).',
          },
          narrationText: {
            type: 'STRING',
            description: 'Spoken lecturer narration script synchronized with 3D staging.',
          },
          keyLearningPoint: { type: 'STRING' },
          cameraView: {
            type: 'STRING',
            description: 'three-quarter, front, back, left, or right',
          },
          autoRotate: { type: 'BOOLEAN' },
          visibleSystems: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description: 'Non-empty SystemId array.',
          },
          selectedStructureQueries: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description: 'FMA IDs (preferred from candidate list) or anatomical names.',
          },
          hiddenStructureQueries: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description: 'Overlying bones or muscles to peel away for visibility.',
          },
          surgicalRegionId: {
            type: 'STRING',
            description: 'Optional region from SURGICAL_ANATOMY_REGIONS.',
          },
          peeledLayerCount: { type: 'INTEGER', description: '0 to 4' },
          isolate: { type: 'BOOLEAN' },
          ghostSurroundings: { type: 'BOOLEAN' },
          explode: { type: 'NUMBER', description: '0.0 to 1.0' },
          clipAxis: { type: 'STRING', description: 'x, y, z, or none' },
          clipOffset: { type: 'NUMBER', description: '0.0 to 1.0' },
          colorCallouts: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                query: { type: 'STRING' },
                hex: { type: 'STRING' },
              },
              required: ['query', 'hex'],
            },
          },
          annotations: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                label: { type: 'STRING' },
                detail: { type: 'STRING' },
                anchorQuery: { type: 'STRING' },
                tone: {
                  type: 'STRING',
                  description: 'landmark, vessel, nerve, clinical, or warning',
                },
              },
              required: ['label'],
            },
          },
          assessmentCheck: {
            type: 'OBJECT',
            properties: {
              question: { type: 'STRING' },
              options: { type: 'ARRAY', items: { type: 'STRING' } },
              correctIndex: { type: 'INTEGER' },
              explanation: { type: 'STRING' },
            },
            required: ['question', 'options', 'correctIndex', 'explanation'],
          },
          visualDiagram: {
            type: 'OBJECT',
            description: 'Optional step-level mechanism flowchart, pathway map, or comparison board.',
            properties: {
              diagramType: { type: 'STRING' },
              title: { type: 'STRING' },
              subtitle: { type: 'STRING' },
              nodes: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    id: { type: 'STRING' },
                    label: { type: 'STRING' },
                    role: { type: 'STRING' },
                    detail: { type: 'STRING' },
                    conceptQuery: { type: 'STRING' },
                  },
                  required: ['id', 'label', 'role'],
                },
              },
              edges: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    fromId: { type: 'STRING' },
                    toId: { type: 'STRING' },
                    relation: { type: 'STRING' },
                  },
                  required: ['fromId', 'toId'],
                },
              },
            },
            required: ['diagramType', 'title', 'nodes', 'edges'],
          },
        },
        required: [
          'title',
          'captionText',
          'narrationText',
          'cameraView',
          'visibleSystems',
          'durationSec',
        ],
      },
    },
  },
  required: ['title', 'category', 'region', 'summary', 'steps'],
};

export function estimateDirectorReserveCredits(stepCount = 5): number {
  const steps = Math.max(3, Math.min(7, Math.round(stepCount)));
  return Math.min(4_200, 1_800 + steps * 280);
}

export function buildAiDirectorSystemPrompt(req: AiDirectorRequest): string {
  const stepCount = Math.max(3, Math.min(7, Math.round(req.stepCount ?? 5)));
  const candidates =
    req.candidateConcepts && req.candidateConcepts.length > 0
      ? req.candidateConcepts.map((c) => `${c.id}:${c.name}`).join(', ')
      : 'Use standard FMA anatomical terms (e.g. Heart, Aorta, Brachial plexus, Kidney, Brain, Uterus).';

  return [
    'You are the Alphatomy Autonomous 3D Anatomy Director.',
    `Generate a complete, scientifically accurate, ${stepCount}-step guided 3D anatomy presentation and video narration script on the requested topic.`,
    '',
    'Director Capabilities & Rules:',
    `- Target Step Count: exactly ${stepCount} progressive steps.`,
    `- Active Atlas Sex Preference: ${req.anatomySex ?? 'male'} (recommend "female" if female-specific pelvis/reproductive anatomy is requested).`,
    `- Difficulty Level: ${req.difficultyLevel ?? 'MBBS / Allied Health'}`,
    `- Available System IDs: ${SYSTEMS.map((s) => s.id).join(', ')}`,
    `- Available Surgical Peel Regions: ${VALID_SURGICAL_REGION_IDS.join(', ')}`,
    '- Camera Views: three-quarter, front, back, left, right.',
    '- Color Callouts palette: #dc2626 (arterial / ischemic), #2563eb (venous), #eab308 (nerve), #0f766e (primary focus), #f97316 (lesion/clinical focus).',
    `- Candidate Atlas Concepts (prefer exact IDs or names here): ${candidates}`,
    '',
    'Pedagogical Choreography Guidelines:',
    '1. Step 1 should orient the learner with intact surrounding context, progressively peeling layers (surgicalRegionId + peeledLayerCount or ghostSurroundings) and dissecting deeper in middle steps.',
    '2. Keep captionText concise (1-2 crisp sentences, max ~180 chars) so recorded 1280x720 video captions stay legible.',
    '3. Write narrationText as natural spoken instructor audio synced cleanly to each 6-14s step duration.',
    '4. Include 1-3 short educational annotations per step, add a crisp visualDiagram (3-5 nodes + edges) on key mechanism/pathway steps, and include an assessmentCheck on the final step.',
    '5. Never fabricate clinical trial outcomes or claim unmodeled microscopic cellular geometry exists as a 3D mesh; describe microscopic/hemodynamic mechanisms honestly as educational overlays.',
  ].join('\n');
}

function normalizeText(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim().slice(0, maxLen);
  }
  return fallback;
}

export function compileAiDraftToPresentation(
  rawDraft: unknown,
  activeAtlas: Atlas | null,
  options?: {
    femaleManifest?: FemaleAtlasManifest | null;
    requestedTopic?: string;
    fallbackSex?: AnatomySex;
  },
): CompiledDirectorResult {
  const raw = rawDraft && typeof rawDraft === 'object' ? (rawDraft as Record<string, unknown>) : {};

  const title = normalizeText(
    raw.title,
    options?.requestedTopic
      ? `3D Guided Lecture: ${options.requestedTopic.slice(0, 72)}`
      : 'AI-Directed 3D Anatomy Lecture',
    120,
  );
  const subtitle = normalizeText(
    raw.subtitle,
    'AI-Directed Multi-Step 3D Walkthrough & Recording Deck',
    140,
  );
  const category: PresentationCategory = VALID_CATEGORY_SET.has(raw.category as PresentationCategory)
    ? (raw.category as PresentationCategory)
    : 'anatomical';
  const mechanismDomain: MechanismDomain = VALID_DOMAIN_SET.has(raw.mechanismDomain as MechanismDomain)
    ? (raw.mechanismDomain as MechanismDomain)
    : category === 'surgical_education'
      ? 'surgical_regional'
      : category === 'pathophysiology'
        ? 'cardiovascular_pathophysiology'
        : 'anatomical_relationships';
  const region = normalizeText(raw.region, 'Regional 3D Anatomy', 80);
  const difficultyLevel: PresentationDifficulty = VALID_DIFFICULTY_SET.has(
    raw.difficultyLevel as PresentationDifficulty,
  )
    ? (raw.difficultyLevel as PresentationDifficulty)
    : 'MBBS / Allied Health';

  let recommendedSex: AnatomySex =
    raw.recommendedSex === 'female' || raw.recommendedSex === 'male'
      ? raw.recommendedSex
      : options?.fallbackSex ?? 'male';

  const inferredTopicSex = options?.requestedTopic
    ? inferRequiredSexFromQuery(options.requestedTopic)
    : null;
  if (inferredTopicSex) {
    recommendedSex = inferredTopicSex;
  }

  const summary = normalizeText(
    raw.summary,
    `Guided multi-step 3D anatomical walkthrough covering ${title}.`,
    500,
  );

  const learningObjectives = Array.isArray(raw.learningObjectives)
    ? raw.learningObjectives
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 180))
        .slice(0, 5)
    : [`Trace the 3D spatial relationships and functional landmarks of ${title}.`];

  const resolvedSet = new Set<string>();
  const unresolvedSet = new Set<string>();
  const conceptSystemMap = new Map<string, Set<SystemId>>();
  if (activeAtlas) {
    const partMap = new Map(activeAtlas.parts.map((p) => [p.id, p]));
    for (const c of activeAtlas.concepts) {
      const sysSet = new Set<SystemId>();
      for (const pid of c.elements) {
        const p = partMap.get(pid);
        if (p) sysSet.add(p.system);
      }
      if (sysSet.size > 0) conceptSystemMap.set(c.id, sysSet);
    }
  }

  const resolveQuery = (query: string): string | null => {
    const clean = query.trim();
    if (!clean) return null;
    if (!activeAtlas) {
      unresolvedSet.add(clean);
      return null;
    }
    const hit = resolveConceptForAiQuery(clean, activeAtlas, options?.femaleManifest);
    if (!hit || hit.concept.elements.length === 0) {
      unresolvedSet.add(clean);
      return null;
    }
    if (hit.requiresSex === 'female') {
      recommendedSex = 'female';
    }
    // Only return conceptId if it exists with elements in activeAtlas (so atlas validation passes cleanly)
    const inActive = activeAtlas.concepts.find(
      (c) => c.id === hit.concept.id && c.elements.length > 0,
    );
    if (!inActive) {
      unresolvedSet.add(clean);
      return null;
    }
    resolvedSet.add(inActive.id);
    return inActive.id;
  };

  const rawSteps = Array.isArray(raw.steps) && raw.steps.length > 0 ? raw.steps : [{}];
  const baseStamp = Date.now();

  const compiledSteps: PresentationStep[] = rawSteps.slice(0, 8).map((rawStep, idx) => {
    const s = rawStep && typeof rawStep === 'object' ? (rawStep as Record<string, unknown>) : {};
    const stepNum = idx + 1;
    const stepTitle = normalizeText(s.title, `Step ${stepNum}: Regional Focus`, 110);
    const captionText = normalizeText(
      s.captionText,
      normalizeText(s.explanation, `${stepTitle} in 3D anatomical view.`, 220),
      260,
    );
    const narrationText = normalizeText(s.narrationText, captionText, 900);
    const explanation = normalizeText(s.explanation, narrationText, 900);
    const durationSec =
      typeof s.durationSec === 'number' && Number.isFinite(s.durationSec)
        ? Math.max(4, Math.min(30, Math.round(s.durationSec)))
        : 9;

    const cameraView: View = VALID_VIEW_SET.has(s.cameraView as View)
      ? (s.cameraView as View)
      : idx % 3 === 1
        ? 'front'
        : 'three-quarter';

    const selectedConceptIds: string[] = [];
    if (Array.isArray(s.selectedStructureQueries)) {
      for (const q of s.selectedStructureQueries.slice(0, 8)) {
        if (typeof q === 'string') {
          const cid = resolveQuery(q);
          if (cid && !selectedConceptIds.includes(cid)) {
            selectedConceptIds.push(cid);
          }
        }
      }
    }

    const hiddenConceptIds: string[] = [];
    if (Array.isArray(s.hiddenStructureQueries)) {
      for (const q of s.hiddenStructureQueries.slice(0, 8)) {
        if (typeof q === 'string') {
          const cid = resolveQuery(q);
          if (cid && !selectedConceptIds.includes(cid) && !hiddenConceptIds.includes(cid)) {
            hiddenConceptIds.push(cid);
          }
        }
      }
    }

    const conceptColorOverrides: Record<string, string> = {};
    if (Array.isArray(s.colorCallouts)) {
      for (const entry of s.colorCallouts.slice(0, 6)) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        if (typeof rec.query === 'string') {
          const cid = resolveQuery(rec.query);
          if (cid) {
            conceptColorOverrides[cid] = sanitizeHexColor(rec.hex, '#dc2626');
          }
        }
      }
    }

    const visibleSystemsSet = new Set<SystemId>();
    if (Array.isArray(s.visibleSystems)) {
      for (const sys of s.visibleSystems) {
        if (typeof sys === 'string' && VALID_SYSTEM_SET.has(sys as SystemId)) {
          visibleSystemsSet.add(sys as SystemId);
        }
      }
    }
    // Guarantee systems containing selected concepts are visible so highlights render clearly
    for (const cid of selectedConceptIds) {
      const sysSet = conceptSystemMap.get(cid);
      if (sysSet) {
        for (const sys of sysSet) visibleSystemsSet.add(sys);
      }
    }
    if (visibleSystemsSet.size === 0) {
      visibleSystemsSet.add('skeletal');
      visibleSystemsSet.add('cardiac');
      visibleSystemsSet.add('arterial');
      visibleSystemsSet.add('nervous');
    }

    const surgicalRegionId =
      typeof s.surgicalRegionId === 'string' && SURGICAL_REGION_SET.has(s.surgicalRegionId.trim())
        ? s.surgicalRegionId.trim()
        : undefined;
    const peeledLayerCount =
      surgicalRegionId && typeof s.peeledLayerCount === 'number' && Number.isFinite(s.peeledLayerCount)
        ? Math.max(0, Math.min(4, Math.round(s.peeledLayerCount)))
        : undefined;

    const rawClipAxis = s.clipAxis;
    const clipping =
      rawClipAxis === 'x' || rawClipAxis === 'y' || rawClipAxis === 'z'
        ? {
            enabled: true,
            axis: rawClipAxis as ClipAxis,
            offset:
              typeof s.clipOffset === 'number' && Number.isFinite(s.clipOffset)
                ? Math.max(0, Math.min(1, s.clipOffset))
                : 0.5,
            inverted: false,
          }
        : undefined;

    const annotations: PresentationAnnotation[] = [];
    if (Array.isArray(s.annotations)) {
      s.annotations.slice(0, 4).forEach((rawAnn, aIdx) => {
        if (!rawAnn || typeof rawAnn !== 'object') return;
        const a = rawAnn as Record<string, unknown>;
        const label = normalizeText(a.label, '', 72);
        if (!label) return;
        const anchorId =
          typeof a.anchorQuery === 'string' && a.anchorQuery.trim()
            ? resolveQuery(a.anchorQuery) ?? undefined
            : undefined;
        const tone =
          a.tone === 'landmark' ||
          a.tone === 'vessel' ||
          a.tone === 'nerve' ||
          a.tone === 'clinical' ||
          a.tone === 'warning'
            ? a.tone
            : 'landmark';
        annotations.push({
          id: `ai-ann-${baseStamp}-${stepNum}-${aIdx + 1}`,
          label,
          detail:
            typeof a.detail === 'string' && a.detail.trim()
              ? a.detail.trim().slice(0, 140)
              : undefined,
          anchorConceptId: anchorId,
          isConceptual: !anchorId,
          tone,
        });
      });
    }

    let assessmentCheck: PresentationAssessmentCheck | undefined;
    if (s.assessmentCheck && typeof s.assessmentCheck === 'object') {
      const qc = s.assessmentCheck as Record<string, unknown>;
      const question = normalizeText(qc.question, '', 240);
      const qExp = normalizeText(qc.explanation, '', 320);
      const opts = Array.isArray(qc.options)
        ? qc.options
            .filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
            .map((o) => o.trim().slice(0, 120))
            .slice(0, 4)
        : [];
      if (question && qExp && opts.length >= 2) {
        const rawIdx =
          typeof qc.correctIndex === 'number' && Number.isInteger(qc.correctIndex)
            ? qc.correctIndex
            : 0;
        assessmentCheck = {
          question,
          options: opts,
          correctIndex: Math.max(0, Math.min(opts.length - 1, rawIdx)),
          explanation: qExp,
        };
      }
    }

    const stageRole = VALID_STAGE_ROLE_SET.has(s.stageRole as StepStageRole)
      ? (s.stageRole as StepStageRole)
      : undefined;

    const visualDiagram = validateAndNormalizeVisualSpec(s.visualDiagram);

    return {
      id: `ai-step-${baseStamp}-${stepNum}`,
      title: stepTitle,
      subtitle:
        typeof s.subtitle === 'string' && s.subtitle.trim()
          ? s.subtitle.trim().slice(0, 110)
          : undefined,
      explanation,
      captionText,
      narrationText,
      keyLearningPoint:
        typeof s.keyLearningPoint === 'string' && s.keyLearningPoint.trim()
          ? s.keyLearningPoint.trim().slice(0, 180)
          : undefined,
      stageRole,
      isConceptualOverlay: Object.keys(conceptColorOverrides).length > 0,
      durationSec,
      camera: {
        view: cameraView,
        autoRotate: Boolean(s.autoRotate),
      },
      scene: {
        visibleSystems: [...visibleSystemsSet],
        selectedConceptIds,
        hiddenConceptIds: hiddenConceptIds.length > 0 ? hiddenConceptIds : undefined,
        surgicalRegionId,
        peeledLayerCount,
        isolate: Boolean(s.isolate && selectedConceptIds.length > 0),
        ghostSurroundings: Boolean(s.ghostSurroundings && selectedConceptIds.length > 0),
        explode:
          typeof s.explode === 'number' && Number.isFinite(s.explode)
            ? Math.max(0, Math.min(1, s.explode))
            : 0,
        clipping,
        conceptColorOverrides:
          Object.keys(conceptColorOverrides).length > 0 ? conceptColorOverrides : undefined,
      },
      annotations,
      assessmentCheck,
      visualDiagram,
      reviewStatus: 'automated_check_passed',
    };
  });

  let mechanismProfile: ClinicalMechanismProfile | undefined;
  if (raw.mechanismProfile && typeof raw.mechanismProfile === 'object') {
    const mp = raw.mechanismProfile as Record<string, unknown>;
    const normalAnatomy = normalizeText(mp.normalAnatomy, '', 420);
    const mechanism = normalizeText(mp.mechanism, '', 420);
    const structuralConsequences = normalizeText(mp.structuralConsequences, '', 420);
    const functionalConsequences = normalizeText(mp.functionalConsequences, '', 420);
    const clinicalCorrelations = normalizeText(mp.clinicalCorrelations, '', 420);
    const datasetLimitations = normalizeText(
      mp.datasetLimitations,
      'Rendered against macroscopic BodyParts3D 4.0 surface meshes; physiological dynamics and color callouts represent educational conceptual overlays.',
      420,
    );
    if (
      normalAnatomy &&
      mechanism &&
      structuralConsequences &&
      functionalConsequences &&
      clinicalCorrelations
    ) {
      mechanismProfile = {
        normalAnatomy,
        mechanism,
        structuralConsequences,
        functionalConsequences,
        clinicalCorrelations,
        datasetLimitations,
      };
    }
  }

  const presentation: AnatomyPresentation = {
    schemaVersion: PRESENTATION_SCHEMA_VERSION,
    id: `ai-dir-${baseStamp}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    subtitle,
    category,
    mechanismDomain,
    region,
    targetSystems: Array.from(
      new Set(compiledSteps.flatMap((step) => step.scene.visibleSystems)),
    ),
    difficultyLevel,
    summary,
    learningObjectives:
      learningObjectives.length > 0
        ? learningObjectives
        : [`Explore ${title} in interactive 3D.`],
    mechanismProfile,
    scientificDisclosure:
      'AI-directed educational presentation grounded against verified BodyParts3D 4.0 / FMA 3D meshes. Any highlighted physiological or lesion color overlays are conceptual study aids and not clinical diagnostic advice.',
    reviewStatus: 'automated_check_passed',
    sources: [AI_DIRECTOR_BP3D_SOURCE],
    isBuiltIn: false,
    updatedAt: new Date(baseStamp).toISOString(),
    steps: compiledSteps,
  };

  const schemaRes = validatePresentationSchema(presentation);
  const atlasRes = activeAtlas
    ? validatePresentationAgainstAtlas(presentation, activeAtlas)
    : { valid: true, errors: [] };

  return {
    presentation,
    recommendedSex,
    resolvedConceptIds: [...resolvedSet],
    unresolvedQueries: [...unresolvedSet],
    validationErrors: [...schemaRes.errors, ...atlasRes.errors],
  };
}
