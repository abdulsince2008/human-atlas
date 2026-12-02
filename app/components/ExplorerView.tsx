import {
  Activity,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  Focus,
  GitBranch,
  Hand,
  Layers3,
  Maximize2,
  Minimize2,
  Move3d,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { flushSync } from 'react-dom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerAtlasTools } from '../agent-tools';
import {
  DEFAULT_VISIBLE,
  SYSTEMS,
  type Atlas,
  type ClipAxis,
  type Concept,
  type InteractionMode,
  type SceneState,
  type SystemId,
  type View,
} from '../anatomy';
import { CURATED_KNOWLEDGE, lookupStructureKnowledge } from '../anatomy-knowledge';
import { canonicalSystemForMeshSystem } from '../anatomy-systems';
import { resolveConceptForAiQuery, type AiAction } from '../ai/navigator-contract';
import { buildDissectionRegistry } from '../dissection-registry';
import {
  buildSceneStateFromEngine,
  computeClipPlaneEquation,
  createInitialEngineState,
  getAxisLabel,
  hideParts,
  resetEntireModel,
  restoreSingleStructure,
  setClippingState,
  setGroupExplosion,
  setOuterLayerOpacity,
  setRegionLayerDepth,
  setRegionalExplode,
  setStructureOpacity,
  setSystemOpacity,
  toggleIsolateParts,
  undoLastAction,
  type InteractionEngineState,
} from '../interaction-engine';
import AnatomyScene from '../scene';
import {
  SURGICAL_ANATOMY_REGIONS,
  SURGICAL_EDUCATION_DISCLAIMER,
  resolveSurgicalRegionLayers,
} from '../data/surgical-anatomy';
import {
  RENDER_QUALITY_PRESETS,
  type RenderQualityPresetId,
  type VisualizationMode,
} from '../tissue-materials';
import {
  LAYER_CLASSIFICATION_LABELS,
  getActiveConceptsForSex,
  getActivePartsForSex,
  getPartLayerClassification,
  getSystemDescriptionForSex,
  isFemaleSpecificTarget,
  isMaleOnlyTarget,
  isPartHiddenForSex,
  loadFemaleAtlasManifest,
  loadMaleEnhancementsManifest,
  loadOptionalPregnancyManifest,
  loadSharedEnhancementsManifest,
  readPersistedAnatomySex,
  writePersistedAnatomySex,
  type AnatomySex,
  type FemaleAtlasManifest,
  type OverlayManifest,
} from '../atlas-layers';
import {
  BRAIN_CAMERA_PRESETS,
  BRAIN_REGION_SPECS,
  FUNCTIONAL_MUSCLE_PILOTS,
  MISSING_BRAIN_ASSETS,
  MUSCLE_ROLE_META,
  resolveBrainRegions,
  resolveMusclePilotColors,
  resolvePartColorOverrides,
  type BrainCameraPreset,
  type MuscleFunctionalRole,
} from '../visualization-colors';
import AiNavigatorPanel from './AiNavigatorPanel';
import type { AppRoute } from './SiteHeader';
import { useStudy } from './StudyContext';
import StudyResourceList from './StudyResourceList';
import type { StudyContextInput } from '../study-context-engine';
import { Button } from '@/components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';

interface Props {
  atlas: Atlas | null;
  atlasError: string;
  initialFocusConceptId?: string | null;
  initialFocusPartId?: string | null;
  initialVisibleSystems?: SystemId[] | null;
  initialSex?: AnatomySex | null;
  initialView?: View | null;
  onClearExternalIntent: () => void;
  onOpenFullSearch: () => void;
  onOpenRelationships?: (conceptId: string) => void;
  onOpenActivity?: (route: AppRoute, targetId?: string) => void;
  onOpenStudyContext?: (input: StudyContextInput) => void;
  onLaunchAiPresentation?: (
    topic: string,
    options?: { autoplay?: boolean; record?: boolean },
  ) => void;
}

type RailTab = 'systems' | 'studio';
type StudioSubTab = 'depth' | 'brain' | 'surgical' | 'xray' | 'cutaway' | 'motion';

let cachedSoftwareGl: boolean | null = null;
function isSoftwareWebGL(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    cachedSoftwareGl = false;
  }
  return cachedSoftwareGl;
}

const CLIP_MODEL_BOUNDS: { min: [number, number, number]; max: [number, number, number] } = {
  min: [-0.42, -0.02, -0.22],
  max: [0.42, 1.78, 0.22],
};

export default function ExplorerView({
  atlas,
  atlasError,
  initialFocusConceptId,
  initialFocusPartId,
  initialVisibleSystems,
  initialSex,
  initialView,
  onClearExternalIntent,
  onOpenFullSearch,
  onOpenRelationships,
  onOpenActivity,
  onOpenStudyContext,
  onLaunchAiPresentation,
}: Props) {
  const studioRef = useRef<HTMLDivElement>(null);
  const detailTitle = useRef<HTMLHeadingElement>(null);
  const {
    ready: studyReady,
    state: studyState,
    setPreferredSex,
    isBookmarked,
    toggleBookmark,
  } = useStudy();
  const userChangedSexRef = useRef(false);

  const [engine, setEngine] = useState<InteractionEngineState>(() =>
    createInitialEngineState(DEFAULT_VISIBLE),
  );
  const [tapToRemove, setTapToRemove] = useState(false);
  const [view, setView] = useState<View>('three-quarter');
  const [interactionMode, setInteractionMode] = useState<InteractionMode>('orbit');
  const [rotate, setRotate] = useState(false);
  const [zoomStep, setZoomStep] = useState<{ id: number; delta: number } | undefined>(undefined);

  const [railTab, setRailTab] = useState<RailTab>('systems');
  const [studioSubTab, setStudioSubTab] = useState<StudioSubTab>('depth');
  const [xraySystem, setXraySystem] = useState<SystemId>('skeletal');
  const [visualizationMode, setVisualizationMode] = useState<VisualizationMode>('natural');
  const [qualityPreset, setQualityPreset] = useState<RenderQualityPresetId>('balanced');
  const [brainRegionalColors, setBrainRegionalColors] = useState(false);
  const [activeBrainPresetId, setActiveBrainPresetId] = useState<string>('anterior');
  const [activeMusclePilotId, setActiveMusclePilotId] = useState<string | null>(null);
  const [activeSurgicalRegionId, setActiveSurgicalRegionId] = useState<string>(
    SURGICAL_ANATOMY_REGIONS[0].id,
  );
  const [surgicalLayerStep, setSurgicalLayerStep] = useState<number>(0);
  const surgicalHiddenIdsRef = useRef<string[]>([]);

  const [progress, setProgress] = useState(0);
  const [anatomySex, setAnatomySex] = useState<AnatomySex>(() => readPersistedAnatomySex());
  const [sharedOverlay, setSharedOverlay] = useState<OverlayManifest | null>(null);
  const [maleOverlay, setMaleOverlay] = useState<OverlayManifest | null>(null);
  const [femaleAtlas, setFemaleAtlas] = useState<FemaleAtlasManifest | null>(null);
  const [pregnancyOverlay, setPregnancyOverlay] = useState<OverlayManifest | null>(null);
  const [showPregnancyLayer, setShowPregnancyLayer] = useState(false);
  const [sceneError, setSceneError] = useState('');
  const [panel, setPanel] = useState<'layers' | 'search' | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPartColorOverrides, setAiPartColorOverrides] = useState<Record<string, string>>({});
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<{
    engine: InteractionEngineState;
    view: View;
    anatomySex: AnatomySex;
    chosen: Concept | null;
    visualizationMode: VisualizationMode;
    brainRegionalColors: boolean;
    aiPartColorOverrides: Record<string, string>;
  } | null>(null);
  const [details, setDetails] = useState(false);
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<Concept | null>(null);
  const [hudHidden, setHudHidden] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const shareTimeoutRef = useRef<number | null>(null);
  const [groupAnimTarget, setGroupAnimTarget] = useState<{
    groupId: string;
    startAmount: number;
    targetAmount: number;
    elapsed: number;
    duration: number;
  } | null>(null);

  const error = atlasError || sceneError;
  const activePregnancyEnabled = anatomySex === 'female' && showPregnancyLayer;

  const activeParts = useMemo(
    () =>
      atlas
        ? getActivePartsForSex(atlas, femaleAtlas, anatomySex, {
            shared: sharedOverlay,
            male: maleOverlay,
            optionalPregnancy: pregnancyOverlay,
            includePregnancy: activePregnancyEnabled,
          })
        : [],
    [atlas, femaleAtlas, anatomySex, sharedOverlay, maleOverlay, pregnancyOverlay, activePregnancyEnabled],
  );
  const activeConcepts = useMemo(
    () =>
      atlas
        ? getActiveConceptsForSex(atlas, femaleAtlas, anatomySex, {
            shared: sharedOverlay,
            male: maleOverlay,
            optionalPregnancy: pregnancyOverlay,
            includePregnancy: activePregnancyEnabled,
          })
        : [],
    [atlas, femaleAtlas, anatomySex, sharedOverlay, maleOverlay, pregnancyOverlay, activePregnancyEnabled],
  );
  const effectiveAtlas = useMemo(
    () => (atlas ? { ...atlas, sex: anatomySex, parts: activeParts, concepts: activeConcepts } : null),
    [atlas, anatomySex, activeParts, activeConcepts],
  );

  const registry = useMemo(
    () => (effectiveAtlas ? buildDissectionRegistry(effectiveAtlas) : null),
    [effectiveAtlas],
  );

  const parts = useMemo(() => new Map(activeParts.map((p) => [p.id, p])), [activeParts]);
  const conceptsById = useMemo(
    () => new Map(activeConcepts.map((c) => [c.id, c])),
    [activeConcepts],
  );

  const counts = useMemo(
    () =>
      Object.fromEntries(
        SYSTEMS.map((s) => [s.id, activeParts.filter((p) => p.system === s.id).length]),
      ),
    [activeParts],
  );
  const activeSystems = SYSTEMS.filter((s) => counts[s.id] > 0);

  const brainRegions = useMemo(
    () => (atlas ? resolveBrainRegions(atlas) : null),
    [atlas],
  );

  const activeSurgicalRegion = useMemo(
    () =>
      SURGICAL_ANATOMY_REGIONS.find((r) => r.id === activeSurgicalRegionId) ??
      SURGICAL_ANATOMY_REGIONS[0],
    [activeSurgicalRegionId],
  );

  const resolvedSurgicalLayers = useMemo(
    () => (atlas ? resolveSurgicalRegionLayers(activeSurgicalRegion, atlas) : []),
    [atlas, activeSurgicalRegion],
  );

  const applySurgicalLayerStep = useCallback(
    (nextStep: number, targetRegion = activeSurgicalRegion) => {
      if (!atlas) return;
      const layers = resolveSurgicalRegionLayers(targetRegion, atlas);
      const clampedStep = Math.max(0, Math.min(layers.length, nextStep));
      const prevSurgicalHidden = new Set(surgicalHiddenIdsRef.current);
      const nextSurgicalHidden = new Set<string>();
      for (let i = 0; i < clampedStep; i++) {
        for (const pid of layers[i].partIds) {
          nextSurgicalHidden.add(pid);
        }
      }
      surgicalHiddenIdsRef.current = Array.from(nextSurgicalHidden);
      setSurgicalLayerStep(clampedStep);
      setVisualizationMode('natural');
      setBrainRegionalColors(false);
      setEngine((st) => {
        const preservedHidden = st.hiddenPartIds.filter((id) => !prevSurgicalHidden.has(id));
        const mergedHidden = Array.from(new Set([...preservedHidden, ...nextSurgicalHidden]));
        return {
          ...st,
          visible: Array.from(new Set([...st.visible, ...targetRegion.highlightSystems])),
          hiddenPartIds: mergedHidden,
          isolate: false,
          ghostSurroundings: false,
          focusBox: {
            min: targetRegion.focusBounds.min,
            max: targetRegion.focusBounds.max,
            viewDirection: targetRegion.recommendedViewDirection,
            request: (st.focusBox?.request ?? 0) + 1,
          },
        };
      });
    },
    [atlas, activeSurgicalRegion],
  );

  const partColorOverrides = useMemo(() => {
    const base = effectiveAtlas
      ? resolvePartColorOverrides({
          atlas: effectiveAtlas,
          visualizationMode,
          brainRegionalEnabled: brainRegionalColors,
          activeMusclePilotId,
        })
      : undefined;
    if (Object.keys(aiPartColorOverrides).length === 0) {
      return base;
    }
    return { ...base, ...aiPartColorOverrides };
  }, [effectiveAtlas, visualizationMode, brainRegionalColors, activeMusclePilotId, aiPartColorOverrides]);

  const sceneState: SceneState = useMemo(() => {
    if (!atlas || !registry) {
      return {
        explode: engine.explode,
        visible: engine.visible,
        selected: engine.selected,
        isolate: engine.isolate,
        ghostSurroundings: engine.ghostSurroundings,
        partColorOverrides,
        qualityPreset,
        anatomySex,
        showPregnancyLayer: activePregnancyEnabled,
        interactionMode,
        view,
        rotate,
        reset: engine.resetCounter,
        zoomStep,
        focusRequest: engine.focusRequestCounter,
      };
    }
    return {
      ...buildSceneStateFromEngine(engine, registry, atlas, {
        interactionMode,
        view,
        rotate,
        zoomStep,
      }),
      partColorOverrides,
      qualityPreset,
      anatomySex,
      showPregnancyLayer: activePregnancyEnabled,
    };
  }, [
    atlas,
    registry,
    engine,
    interactionMode,
    view,
    rotate,
    zoomStep,
    partColorOverrides,
    qualityPreset,
    anatomySex,
    activePregnancyEnabled,
  ]);

  const hiddenSet = useMemo(() => new Set(engine.hiddenPartIds), [engine.hiddenPartIds]);

  const togglePregnancyLayer = useCallback(
    (enabled: boolean) => {
      setShowPregnancyLayer(enabled);
      if (enabled && !pregnancyOverlay) {
        void loadOptionalPregnancyManifest()
          .then(setPregnancyOverlay)
          .catch(() => {
            // Scene viewer surface reports fetch failure if unavailable
          });
      }
      if (!enabled) {
        setEngine((st) => {
          const nextSelected = st.selected.filter((id) => !id.startsWith('HO_'));
          if (nextSelected.length === st.selected.length) return st;
          return {
            ...st,
            selected: nextSelected,
            isolate: nextSelected.length > 0 ? st.isolate : false,
          };
        });
        if (engine.selected.some((id) => id.startsWith('HO_'))) {
          setDetails(false);
          setChosen(null);
        }
      }
    },
    [pregnancyOverlay, engine.selected],
  );

  const selectAnatomySex = useCallback(
    (nextSex: AnatomySex) => {
      userChangedSexRef.current = true;
      setAnatomySex(nextSex);
      writePersistedAnatomySex(nextSex);
      setPreferredSex(nextSex);
      if (nextSex === 'female' && !femaleAtlas) {
        void loadFemaleAtlasManifest()
          .then(setFemaleAtlas)
          .catch(() => {
            // Scene viewer surface reports fetch failure if unavailable
          });
      } else if (nextSex === 'male' && !maleOverlay) {
        void loadMaleEnhancementsManifest()
          .then(setMaleOverlay)
          .catch(() => {
            // Scene viewer surface reports fetch failure if unavailable
          });
      }
      const nextPreg = nextSex === 'female' && showPregnancyLayer;
      setEngine((st) => {
        const nextSelected = st.selected.filter((id) => !isPartHiddenForSex(id, nextSex, nextPreg));
        if (nextSelected.length === st.selected.length) return st;
        return {
          ...st,
          selected: nextSelected,
          isolate: nextSelected.length > 0 ? st.isolate : false,
        };
      });
      if (engine.selected.some((id) => isPartHiddenForSex(id, nextSex, nextPreg))) {
        const remaining = engine.selected.filter((id) => !isPartHiddenForSex(id, nextSex, nextPreg));
        if (remaining.length === 0) {
          setDetails(false);
          setChosen(null);
        }
      }
    },
    [femaleAtlas, maleOverlay, showPregnancyLayer, engine.selected, setPreferredSex],
  );

  // Sync persisted Sex from StudyContext on hydration and eagerly load layer manifests
  useEffect(() => {
    if (studyReady && !userChangedSexRef.current && studyState.preferredSex !== anatomySex) {
      setAnatomySex(studyState.preferredSex);
    }
  }, [studyReady, studyState.preferredSex, anatomySex]);

  useEffect(() => {
    if (!sharedOverlay) {
      void loadSharedEnhancementsManifest()
        .then(setSharedOverlay)
        .catch(() => {});
    }
    if (anatomySex === 'male' && !maleOverlay) {
      void loadMaleEnhancementsManifest()
        .then(setMaleOverlay)
        .catch(() => {});
    }
    if (anatomySex === 'female' && !femaleAtlas) {
      void loadFemaleAtlasManifest()
        .then(setFemaleAtlas)
        .catch(() => {});
    }
    if (activePregnancyEnabled && !pregnancyOverlay) {
      void loadOptionalPregnancyManifest()
        .then(setPregnancyOverlay)
        .catch(() => {});
    }
  }, [anatomySex, sharedOverlay, maleOverlay, femaleAtlas, activePregnancyEnabled, pregnancyOverlay]);

  const selectedParts = engine.selected
    .map((id) => parts.get(id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));
  const selected = selectedParts[0];
  const rawSystem = SYSTEMS.find((s) => s.id === selected?.system);
  const system = rawSystem
    ? {
        ...rawSystem,
        description: getSystemDescriptionForSex(rawSystem.id, rawSystem.description, anatomySex),
      }
    : undefined;
  const knowledge =
    chosen && selected ? lookupStructureKnowledge(chosen.id, chosen.name, selected.system) : null;
  const canonicalSys = selected ? canonicalSystemForMeshSystem(selected.system) : null;

  const visibleCount = useMemo(() => {
    if (!atlas) return 0;
    const visSet = new Set(engine.visible);
    const selSet = new Set(engine.selected);
    return activeParts.filter((p) => {
      if (hiddenSet.has(p.id)) return false;
      return engine.isolate ? selSet.has(p.id) : visSet.has(p.system) || selSet.has(p.id);
    }).length;
  }, [atlas, activeParts, engine.visible, engine.selected, engine.isolate, hiddenSet]);

  // Selected structure group + depth-layer info
  const selectedGroup = useMemo(() => {
    if (!registry || !selected) return null;
    const gid = registry.partToGroupId.get(selected.id);
    return gid ? registry.groups.find((g) => g.id === gid) ?? null : null;
  }, [registry, selected]);

  const selectedDepthTarget = useMemo(() => {
    if (!registry || !selected) return null;
    for (const region of registry.regions) {
      for (let idx = 0; idx < region.layers.length - 1; idx++) {
        if (region.layers[idx].partIds.includes(selected.id)) {
          return {
            region,
            currentLayerIndex: idx,
            nextDepth: idx + 1,
            nextLayer: region.layers[idx + 1],
          };
        }
      }
    }
    return null;
  }, [registry, selected]);

  const chooseConcept = useCallback((c: Concept, shouldFocus = true) => {
    setChosen(c);
    setEngine((st) => ({
      ...st,
      hiddenPartIds: st.hiddenPartIds.filter((id) => !c.elements.includes(id)),
      selected: c.elements,
      isolate: false,
      focusRequestCounter: shouldFocus ? st.focusRequestCounter + 1 : st.focusRequestCounter,
    }));
    setRotate(false);
    setDetails(true);
    setPanel(null);
  }, []);

  const choosePart = useCallback(
    (id: string, shouldFocus = false) => {
      const p = parts.get(id);
      if (!p) return;

      if (engine.dissectionMode && tapToRemove && !shouldFocus) {
        setEngine((st) => hideParts(st, [id]));
        setDetails(false);
        return;
      }

      setChosen({ id: p.conceptId, name: p.name, elements: [id] });
      setEngine((st) => ({
        ...st,
        selected: [id],
        isolate: false,
        focusRequestCounter: shouldFocus ? st.focusRequestCounter + 1 : st.focusRequestCounter,
      }));
      setRotate(false);
      setDetails(true);
      setPanel(null);
    },
    [parts, engine.dissectionMode, tapToRemove],
  );

  // Handle external navigation & deep-link requests (from Home, Systems, Learn, Quiz, Search, shared URLs)
  useEffect(() => {
    if (!atlas) return;
    if (initialSex && initialSex !== anatomySex) {
      selectAnatomySex(initialSex);
      return;
    }
    if (initialView && initialView !== view) {
      setView(initialView);
      setEngine((st) => ({ ...st, resetCounter: st.resetCounter + 1 }));
    }
    if (initialFocusConceptId) {
      if (isFemaleSpecificTarget(initialFocusConceptId, null) && anatomySex !== 'female') {
        selectAnatomySex('female');
        return;
      }
      if (
        isMaleOnlyTarget(atlas, initialFocusConceptId, null) &&
        anatomySex !== 'male'
      ) {
        selectAnatomySex('male');
        return;
      }
      if (isFemaleSpecificTarget(initialFocusConceptId, null) && !femaleAtlas) {
        return;
      }
      if (!sharedOverlay || (anatomySex === 'male' && !maleOverlay)) {
        return;
      }
      const c = conceptsById.get(initialFocusConceptId);
      if (c) {
        chooseConcept(c, true);
      }
      onClearExternalIntent();
    } else if (initialFocusPartId) {
      if (isFemaleSpecificTarget(null, initialFocusPartId) && anatomySex !== 'female') {
        selectAnatomySex('female');
        return;
      }
      if (isMaleOnlyTarget(atlas, null, initialFocusPartId) && anatomySex !== 'male') {
        selectAnatomySex('male');
        return;
      }
      if (isFemaleSpecificTarget(null, initialFocusPartId) && !femaleAtlas) {
        return;
      }
      if (initialFocusPartId.startsWith('HS_') && !sharedOverlay) return;
      if (initialFocusPartId.startsWith('HM_') && !maleOverlay) return;
      if (parts.has(initialFocusPartId)) {
        choosePart(initialFocusPartId, true);
      }
      onClearExternalIntent();
    } else if (initialVisibleSystems && initialVisibleSystems.length > 0) {
      setEngine((st) => ({
        ...st,
        visible: initialVisibleSystems,
        selected: [],
        isolate: false,
        ghostSurroundings: false,
      }));
      setChosen(null);
      setDetails(false);
      onClearExternalIntent();
    } else if (initialSex || initialView) {
      onClearExternalIntent();
    }
  }, [
    atlas,
    sharedOverlay,
    maleOverlay,
    femaleAtlas,
    anatomySex,
    view,
    conceptsById,
    parts,
    initialFocusConceptId,
    initialFocusPartId,
    initialVisibleSystems,
    initialSex,
    initialView,
    selectAnatomySex,
    chooseConcept,
    choosePart,
    onClearExternalIntent,
  ]);

  useEffect(() => {
    if (!effectiveAtlas) return;
    return registerAtlasTools(effectiveAtlas, (c) => flushSync(() => chooseConcept(c, true)));
  }, [effectiveAtlas, chooseConcept]);

  // Active animation playback loop (only runs when a supported rigid clip is actively playing)
  const activeAnimSpec = useMemo(
    () =>
      registry?.animations.find((a) => a.id === engine.activeAnimationId) ??
      registry?.animations[0] ??
      null,
    [registry, engine.activeAnimationId],
  );

  useEffect(() => {
    if (!engine.animationPlaying || !activeAnimSpec || activeAnimSpec.status !== 'supported_rigid') {
      return;
    }
    let raf = 0;
    let lastTs: number | null = null;
    let lastCommitTs = 0;
    const minStepMs = isSoftwareWebGL() ? 180 : 33;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (lastTs === null) {
        lastTs = now;
        return;
      }
      if (now - lastCommitTs < minStepMs) return;
      const dt = Math.max(0, Math.min((now - lastTs) / 1000, 0.25));
      lastTs = now;
      lastCommitTs = now;
      setEngine((st) => {
        if (!st.animationPlaying) return st;
        const deltaProg = (dt * st.animationSpeed) / Math.max(0.4, activeAnimSpec.durationSec);
        const rawNext = st.animationProgress + deltaProg;
        if (st.animationLoop) {
          return { ...st, animationProgress: rawNext % 1 };
        }
        if (rawNext >= 1) {
          return { ...st, animationProgress: 1, animationPlaying: false };
        }
        return { ...st, animationProgress: rawNext };
      });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine.animationPlaying, activeAnimSpec]);

  const getGroupSystems = useCallback(
    (partIds: string[]): SystemId[] => {
      if (activeParts.length === 0) return [];
      const setIds = new Set(partIds);
      const sysSet = new Set<SystemId>();
      for (const p of activeParts) {
        if (setIds.has(p.id)) sysSet.add(p.system);
      }
      return [...sysSet];
    },
    [activeParts],
  );

  const triggerAnimatedGroupExplode = useCallback(
    (groupId: string | null, explodeIt: boolean, frameCamera = true) => {
      if (!registry || !groupId) {
        setGroupAnimTarget(null);
        setEngine((st) => setGroupExplosion(st, null, 0, true));
        return;
      }
      const grp = registry.groups.find((g) => g.id === groupId);
      if (!grp) return;

      if (!explodeIt) {
        const startAmt =
          engine.groupExplosion?.groupId === groupId ? engine.groupExplosion.amount : 0;
        if (startAmt <= 0.02) {
          setGroupAnimTarget(null);
          setEngine((st) => setGroupExplosion(st, null, 0, true, grp.partIds));
          return;
        }
        setGroupAnimTarget({
          groupId,
          startAmount: startAmt,
          targetAmount: 0,
          elapsed: 0,
          duration: isSoftwareWebGL() ? 0.36 : 0.65,
        });
        return;
      }

      const ensureSystems = getGroupSystems(grp.partIds);
      if (frameCamera) {
        setView('three-quarter');
        setRotate(false);
      }
      setEngine((st) =>
        setGroupExplosion(
          st,
          grp.id,
          0.04,
          true,
          grp.partIds,
          frameCamera ? grp.extractedFocusBounds : undefined,
          ensureSystems,
        ),
      );
      setGroupAnimTarget({
        groupId: grp.id,
        startAmount: 0.04,
        targetAmount: 1.0,
        elapsed: 0,
        duration: isSoftwareWebGL() ? 0.56 : 1.05,
      });
    },
    [registry, engine.groupExplosion, getGroupSystems],
  );

  useEffect(() => {
    if (!groupAnimTarget || !registry) return;
    const grp = registry.groups.find((g) => g.id === groupAnimTarget.groupId);
    if (!grp) {
      setGroupAnimTarget(null);
      return;
    }
    const ensureSystems = getGroupSystems(grp.partIds);
    let raf = 0;
    let startTs: number | null = null;
    let lastCommitTs = 0;
    const minStepMs = isSoftwareWebGL() ? 270 : 30;
    const durationMs = Math.max(100, groupAnimTarget.duration * 1000);

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (startTs === null) {
        startTs = now - groupAnimTarget.elapsed * 1000;
        lastCommitTs = now;
        return;
      }
      if (now - lastCommitTs < minStepMs) return;
      lastCommitTs = now;
      const t = Math.max(0, Math.min(1, (now - startTs) / durationMs));
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const nextAmt =
        groupAnimTarget.startAmount +
        (groupAnimTarget.targetAmount - groupAnimTarget.startAmount) * eased;

      if (t >= 1) {
        const finalTarget = groupAnimTarget.targetAmount;
        setGroupAnimTarget(null);
        setEngine((st) =>
          setGroupExplosion(
            st,
            finalTarget <= 0.005 ? null : grp.id,
            finalTarget <= 0.005 ? 0 : finalTarget,
            false,
            grp.partIds,
            undefined,
            finalTarget <= 0.005 ? undefined : ensureSystems,
          ),
        );
        return;
      }

      setEngine((st) =>
        setGroupExplosion(st, grp.id, nextAmt, false, grp.partIds, undefined, ensureSystems),
      );
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [groupAnimTarget, registry, getGroupSystems]);

  // Keyboard shortcuts: / search, H toggle HUD, Ctrl/Cmd+Z Undo
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'z' &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        setGroupAnimTarget(null);
        setEngine((st) => undoLastAction(st));
        return;
      }
      if (
        e.key === '/' &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        setPanel('search');
        setDetails(false);
      } else if (
        (e.key === 'h' || e.key === 'H') &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        setHudHidden((v) => !v);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const searchResults = useMemo(() => {
    if (!atlas) return [];
    const term = query.toLowerCase().trim();
    if (!term) {
      const defaults =
        anatomySex === 'female'
          ? [
              'uterus',
              'left ovary',
              'female urinary bladder',
              'left mammary gland',
              'spinal cord (c1–s5 segments)',
              'left renal cortex',
              'porta hepatis (hepatic hilum)',
              'heart',
              'brain',
              'liver',
              'femur',
              'skull',
            ]
          : [
              'heart',
              'brain',
              'spinal cord (c1–s5 segments)',
              'left renal cortex',
              'porta hepatis (hepatic hilum)',
              'left peripheral zone of prostate',
              'frontal bone',
              'mandible',
              'liver',
              'stomach',
              'femur',
              'skull',
            ];
      return defaults
        .map((name) => activeConcepts.find((c) => c.name.toLowerCase() === name))
        .filter((x): x is Concept => Boolean(x));
    }

    const synonymHits = new Set<string>();
    for (const k of CURATED_KNOWLEDGE) {
      if (!k.inModel) continue;
      if (
        k.commonName.toLowerCase().includes(term) ||
        k.synonyms.some((syn) => syn.toLowerCase().includes(term))
      ) {
        synonymHits.add(k.conceptId);
      }
    }

    return activeConcepts
      .filter(
        (c) =>
          c.name.toLowerCase().includes(term) ||
          c.id.toLowerCase().includes(term) ||
          synonymHits.has(c.id),
      )
      .sort((a, b) => {
        const aExact = a.name.toLowerCase() === term ? -1 : 0;
        const bExact = b.name.toLowerCase() === term ? -1 : 0;
        if (aExact !== bExact) return aExact - bExact;
        return a.name.length - b.name.length;
      })
      .slice(0, 80);
  }, [atlas, activeConcepts, anatomySex, query]);

  const toggleSystem = (id: SystemId) => {
    setDetails(false);
    setEngine((st) => ({
      ...st,
      selected: [],
      isolate: false,
      ghostSurroundings: false,
      visible: st.visible.includes(id)
        ? st.visible.filter((x) => x !== id)
        : [...st.visible, id],
    }));
  };

  const reset = () => {
    setGroupAnimTarget(null);
    setEngine((st) => resetEntireModel(st, DEFAULT_VISIBLE));
    setVisualizationMode('natural');
    setBrainRegionalColors(false);
    setActiveMusclePilotId(null);
    setAiPartColorOverrides({});
    setView('three-quarter');
    setInteractionMode('orbit');
    setRotate(false);
    setTapToRemove(false);
    setChosen(null);
    setDetails(false);
    setPanel(null);
  };

  const copyShare3DLink = useCallback(async () => {
    const params = new URLSearchParams();
    params.set('sex', anatomySex);
    params.set('view', view);
    if (chosen) {
      params.set('concept', chosen.id);
    }
    if (engine.visible.length > 0 && engine.visible.length < activeSystems.length) {
      params.set('systems', engine.visible.join(','));
    }
    const shareHash = `#/explorer?${params.toString()}`;
    window.history.replaceState(null, '', shareHash);
    setShareCopied(true);
    if (shareTimeoutRef.current !== null) {
      window.clearTimeout(shareTimeoutRef.current);
    }
    shareTimeoutRef.current = window.setTimeout(() => {
      setShareCopied(false);
      shareTimeoutRef.current = null;
    }, 2400);
    const fullUrl = `${window.location.origin}${window.location.pathname}${shareHash}`;
    try {
      await navigator.clipboard?.writeText(fullUrl);
    } catch {
      // Fallback: hash is updated in the address bar for immediate copy
    }
  }, [anatomySex, view, chosen, engine.visible, activeSystems.length]);

  const openPanel = (next: 'layers' | 'search') => {
    setDetails(false);
    setAiOpen(false);
    setPanel((p) => (p === next ? null : next));
  };

  const executeAiActions = useCallback(
    async (actions: AiAction[]): Promise<string[]> => {
      setAiUndoSnapshot({
        engine,
        view,
        anatomySex,
        chosen,
        visualizationMode,
        brainRegionalColors,
        aiPartColorOverrides,
      });

      let workingSex = anatomySex;
      let loadedFemale = femaleAtlas;
      const appliedLabels: string[] = [];

      const buildSearchAtlas = (): Atlas | null => {
        if (!atlas) return null;
        return {
          ...atlas,
          parts: getActivePartsForSex(atlas, loadedFemale, workingSex, {
            shared: sharedOverlay,
            male: maleOverlay,
            optionalPregnancy: pregnancyOverlay,
            includePregnancy: workingSex === 'female' && showPregnancyLayer,
          }),
          concepts: getActiveConceptsForSex(atlas, loadedFemale, workingSex, {
            shared: sharedOverlay,
            male: maleOverlay,
            optionalPregnancy: pregnancyOverlay,
            includePregnancy: workingSex === 'female' && showPregnancyLayer,
          }),
        };
      };

      for (const action of actions) {
        if (action.type === 'switch_sex') {
          if (action.sex === 'female' && !loadedFemale) {
            try {
              loadedFemale = await loadFemaleAtlasManifest();
              setFemaleAtlas(loadedFemale);
            } catch {
              // Error banner handled by manifest loader
            }
          }
          workingSex = action.sex;
          selectAnatomySex(action.sex);
          appliedLabels.push(action.sex === 'female' ? 'Switched to Female model' : 'Switched to Male model');
        } else if (action.type === 'reset_view') {
          setGroupAnimTarget(null);
          setEngine((st) => resetEntireModel(st, DEFAULT_VISIBLE));
          setVisualizationMode('natural');
          setBrainRegionalColors(false);
          setActiveMusclePilotId(null);
          setAiPartColorOverrides({});
          setView('three-quarter');
          setInteractionMode('orbit');
          setRotate(false);
          setChosen(null);
          setDetails(false);
          appliedLabels.push('Reset 3D view');
        } else if (action.type === 'set_systems') {
          setEngine((st) => {
            let nextVisible = [...st.visible];
            if (action.mode === 'all') {
              nextVisible = activeSystems.map((s) => s.id);
            } else if (action.mode === 'skeleton') {
              nextVisible = ['skeletal'];
            } else if (action.mode === 'organs') {
              nextVisible = ['cardiac', 'respiratory', 'digestive', 'urinary', 'endocrine', 'reproductive'];
            } else if (action.mode === 'only' && action.systems.length > 0) {
              nextVisible = action.systems;
            } else if (action.mode === 'show') {
              nextVisible = Array.from(new Set([...st.visible, ...action.systems]));
            } else if (action.mode === 'hide') {
              const hideSet = new Set(action.systems);
              nextVisible = st.visible.filter((s) => !hideSet.has(s));
            }
            return {
              ...st,
              visible: nextVisible,
              isolate: false,
            };
          });
          appliedLabels.push(
            action.systems.length > 0
              ? `Systems (${action.mode}): ${action.systems.join(', ')}`
              : `Systems: ${action.mode}`,
          );
        } else if (action.type === 'focus_structure') {
          if (!atlas) continue;
          if (!loadedFemale) {
            try {
              loadedFemale = await loadFemaleAtlasManifest();
              setFemaleAtlas(loadedFemale);
            } catch {
              // Continue with base atlas
            }
          }
          const searchAtlas = buildSearchAtlas();
          const resolved = resolveConceptForAiQuery(action.query, searchAtlas, loadedFemale);
          if (resolved) {
            if (resolved.requiresSex && resolved.requiresSex !== workingSex) {
              workingSex = resolved.requiresSex;
              selectAnatomySex(resolved.requiresSex);
              appliedLabels.push(`Switched to ${resolved.requiresSex === 'female' ? 'Female' : 'Male'} model`);
            }
            setChosen(resolved.concept);
            setEngine((st) => ({
              ...st,
              hiddenPartIds: st.hiddenPartIds.filter((id) => !resolved.concept.elements.includes(id)),
              selected: resolved.concept.elements,
              isolate: action.isolate ?? st.isolate,
              ghostSurroundings: action.ghost ?? st.ghostSurroundings,
              focusRequestCounter: st.focusRequestCounter + 1,
            }));
            setRotate(false);
            setDetails(true);
            appliedLabels.push(`Focused ${resolved.concept.name}`);
          }
        } else if (action.type === 'hide_structure') {
          const searchAtlas = buildSearchAtlas();
          const resolved = resolveConceptForAiQuery(action.query, searchAtlas, loadedFemale);
          if (resolved) {
            setEngine((st) => hideParts(st, resolved.concept.elements));
            appliedLabels.push(`Peeled away ${resolved.concept.name}`);
          }
        } else if (action.type === 'color_structures') {
          const searchAtlas = buildSearchAtlas();
          if (searchAtlas) {
            const nextOverrides: Record<string, string> = action.clearExisting
              ? {}
              : { ...aiPartColorOverrides };
            const coloredNames: string[] = [];
            const systemsToEnsure = new Set<SystemId>();
            const partById = new Map(searchAtlas.parts.map((p) => [p.id, p]));
            for (const entry of action.entries) {
              const resolved = resolveConceptForAiQuery(entry.query, searchAtlas, loadedFemale);
              if (resolved) {
                for (const pid of resolved.concept.elements) {
                  nextOverrides[pid] = entry.hex;
                  const p = partById.get(pid);
                  if (p) systemsToEnsure.add(p.system);
                }
                coloredNames.push(resolved.concept.name);
              }
            }
            if (coloredNames.length > 0) {
              setAiPartColorOverrides(nextOverrides);
              if (systemsToEnsure.size > 0) {
                setEngine((st) => ({
                  ...st,
                  visible: Array.from(new Set([...st.visible, ...systemsToEnsure])),
                }));
              }
              appliedLabels.push(`Color-coded: ${coloredNames.slice(0, 3).join(', ')}`);
            }
          }
        } else if (action.type === 'surgical_dissection') {
          const region = SURGICAL_ANATOMY_REGIONS.find((r) => r.id === action.regionId);
          if (region) {
            setActiveSurgicalRegionId(region.id);
            setRailTab('studio');
            setStudioSubTab('surgical');
            applySurgicalLayerStep(action.peeledLayerCount, region);
            appliedLabels.push(`Surgical peel (${region.title}: layer ${action.peeledLayerCount})`);
          }
        } else if (action.type === 'play_animation') {
          const animSpec = registry?.animations.find((a) => a.id === action.animationId);
          if (animSpec) {
            setRailTab('studio');
            setStudioSubTab('motion');
            selectAndPlayAnimation(animSpec.id, !isSoftwareWebGL() && (action.playing ?? true));
            if (typeof action.speed === 'number') {
              setEngine((st) => ({ ...st, animationSpeed: action.speed! }));
            }
            appliedLabels.push(`Animation: ${animSpec.title}`);
          }
        } else if (action.type === 'speak_narration') {
          const mod = await import('../utils/speech-guidance');
          mod.speakGuidanceText(action.text);
          appliedLabels.push('Speaking guided narration');
        } else if (action.type === 'launch_presentation' && onLaunchAiPresentation) {
          appliedLabels.push(`Directing Studio lecture: ${action.topic}`);
          onLaunchAiPresentation(action.topic, {
            autoplay: action.autoplay,
            record: action.record,
          });
        } else if (action.type === 'set_camera_view') {
          setView(action.view);
          setRotate(false);
          setEngine((st) => ({ ...st, resetCounter: st.resetCounter + 1 }));
          appliedLabels.push(`View: ${action.view}`);
        } else if (action.type === 'set_render_mode') {
          if (action.visualizationMode) {
            setVisualizationMode(action.visualizationMode);
            setBrainRegionalColors(action.visualizationMode === 'regional_brain');
            appliedLabels.push(`Appearance: ${action.visualizationMode.replace('_', ' ')}`);
          }
          setEngine((st) => {
            let next = { ...st };
            if (typeof action.isolate === 'boolean') {
              next.isolate = action.isolate;
            }
            if (typeof action.ghostSurroundings === 'boolean') {
              next.ghostSurroundings = action.ghostSurroundings;
              if (action.ghostSurroundings) next.isolate = false;
            }
            if (typeof action.explode === 'number') {
              next.explode = action.explode;
            }
            if (typeof action.xrayOpacity === 'number' && st.selected.length > 0) {
              next = setStructureOpacity(next, st.selected, action.xrayOpacity, false);
            }
            if (action.clipAxis) {
              if (action.clipAxis === 'none') {
                next = setClippingState(next, { enabled: false });
              } else {
                next = setClippingState(next, {
                  enabled: true,
                  axis: action.clipAxis,
                  offset: action.clipOffset ?? 0.5,
                });
              }
            }
            return next;
          });
          if (typeof action.isolate === 'boolean') {
            appliedLabels.push(action.isolate ? 'Isolated structure' : 'Restored surroundings');
          }
          if (typeof action.ghostSurroundings === 'boolean') {
            appliedLabels.push(action.ghostSurroundings ? 'Transparent body' : 'Opaque body');
          }
          if (action.clipAxis && action.clipAxis !== 'none') {
            appliedLabels.push(`${getAxisLabel(action.clipAxis)} cross-section`);
          }
          if (typeof action.explode === 'number' && action.explode > 0) {
            appliedLabels.push(`Exploded ${Math.round(action.explode * 100)}%`);
          }
        } else if (action.type === 'open_activity' && onOpenActivity) {
          appliedLabels.push(`Opening ${action.label ?? action.route}`);
          onOpenActivity(action.route as AppRoute, action.targetId);
        }
      }

      return appliedLabels;
    },
    [
      engine,
      view,
      anatomySex,
      chosen,
      visualizationMode,
      brainRegionalColors,
      aiPartColorOverrides,
      femaleAtlas,
      selectAnatomySex,
      activeSystems,
      atlas,
      sharedOverlay,
      maleOverlay,
      pregnancyOverlay,
      showPregnancyLayer,
      applySurgicalLayerStep,
      registry,
      onOpenActivity,
      onLaunchAiPresentation,
    ],
  );

  const undoAiView = useCallback(() => {
    if (!aiUndoSnapshot) return;
    setEngine(aiUndoSnapshot.engine);
    setView(aiUndoSnapshot.view);
    if (aiUndoSnapshot.anatomySex !== anatomySex) {
      selectAnatomySex(aiUndoSnapshot.anatomySex);
    }
    setChosen(aiUndoSnapshot.chosen);
    setVisualizationMode(aiUndoSnapshot.visualizationMode);
    setBrainRegionalColors(aiUndoSnapshot.brainRegionalColors);
    setAiPartColorOverrides(aiUndoSnapshot.aiPartColorOverrides);
    setAiUndoSnapshot(null);
  }, [aiUndoSnapshot, anatomySex, selectAnatomySex]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && studioRef.current?.requestFullscreen) {
        await studioRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Embedded preview iframes may block fullscreen API.
    }
  };

  const triggerZoom = (delta: number) => {
    setZoomStep((z) => ({ id: (z?.id ?? 0) + 1, delta }));
  };

  const presetViews: { id: View; short: string; label: string }[] = [
    { id: 'three-quarter', short: '¾', label: 'Three-quarter view' },
    { id: 'front', short: 'F', label: 'Front (anterior) view' },
    { id: 'back', short: 'B', label: 'Back (posterior) view' },
    { id: 'left', short: 'L', label: 'Left lateral view' },
    { id: 'right', short: 'R', label: 'Right lateral view' },
  ];

  const activeRegion =
    registry?.regions.find((r) => r.id === engine.activeRegionId) ?? registry?.regions[0] ?? null;
  const activeDepthLevel = activeRegion
    ? engine.activeLayerDepthByRegion[activeRegion.id] ?? 0
    : 0;

  const selectedOpacity =
    selected ? engine.partOpacities[selected.id] ?? 1 : 1;

  const clipEq = computeClipPlaneEquation(engine.clipping, CLIP_MODEL_BOUNDS);

  const selectAndPlayAnimation = (animId: string, autoPlay = true) => {
    if (!registry) return;
    const spec = registry.animations.find((a) => a.id === animId);
    if (!spec || spec.status !== 'supported_rigid') {
      setEngine((st) => ({
        ...st,
        activeAnimationId: animId,
        animationPlaying: false,
      }));
      return;
    }
    setEngine((st) => {
      // Make sure skeletal/relevant parts are visible and not hidden
      const vis = new Set(st.visible);
      vis.add('skeletal');
      const hidden = st.hiddenPartIds.filter((id) => !spec.involvedPartIds.includes(id));
      return {
        ...st,
        visible: [...vis],
        hiddenPartIds: hidden,
        isolate: false,
        explode: 0,
        activeAnimationId: animId,
        animationPlaying: autoPlay,
        animationLoop: spec.defaultLoop,
        animationProgress: autoPlay && st.activeAnimationId !== animId ? 0 : st.animationProgress,
        focusBox: spec.focusBounds
          ? {
              min: [...spec.focusBounds.min],
              max: [...spec.focusBounds.max],
              request: st.focusRequestCounter + 1,
            }
          : st.focusBox,
        focusRequestCounter: spec.focusBounds ? st.focusRequestCounter + 1 : st.focusRequestCounter,
      };
    });
  };

  return (
    <div className="studio" ref={studioRef}>
      {atlas && (
        <AnatomyScene
          atlas={atlas}
          state={{ ...sceneState, inspectorOpen: details && selectedParts.length > 0 }}
          onSelect={(id) => choosePart(id, false)}
          onProgress={(n) => {
            setProgress(n);
            if (n === 100) setSceneError('');
          }}
          onError={setSceneError}
        />
      )}

      <div className="vignette" />

      {!hudHidden && (
        <>
          <div className="explorer-header">
            <div className="explorer-identity">
              <span className="explorer-title">3D Human Anatomy</span>
              <span className="explorer-meta" data-testid="explorer-visible-count">
                {activeParts.length.toLocaleString()} meshes ·{' '}
                {visibleCount.toLocaleString()} visible
                {engine.hiddenPartIds.length > 0
                  ? ` · ${engine.hiddenPartIds.length} dissected`
                  : ''}
                {engine.clipping.enabled ? ` · ${getAxisLabel(engine.clipping.axis)} cut` : ''}
              </span>
            </div>

            <div
              className="model-sex-switcher"
              role="group"
              aria-label="Select Male or Female 3D anatomical model"
              data-testid="model-sex-switcher"
            >
              <button
                type="button"
                data-testid="select-male-model-btn"
                className={anatomySex === 'male' ? 'active' : ''}
                aria-pressed={anatomySex === 'male'}
                onClick={() => selectAnatomySex('male')}
              >
                Male
              </button>
              <button
                type="button"
                data-testid="select-female-model-btn"
                className={anatomySex === 'female' ? 'active' : ''}
                aria-pressed={anatomySex === 'female'}
                onClick={() => selectAnatomySex('female')}
              >
                Female
              </button>
            </div>

            <div className="explorer-top-actions">
              <Button
                variant="ghost"
                data-testid="dissect-mode-btn"
                className={engine.dissectionMode ? 'active' : ''}
                aria-pressed={engine.dissectionMode}
                onClick={() => {
                  setEngine((st) => ({ ...st, dissectionMode: !st.dissectionMode }));
                  if (!engine.dissectionMode) {
                    setRailTab('studio');
                    setStudioSubTab('depth');
                  }
                }}
                title="Toggle Dissection Mode & Layer Lab"
              >
                <Scissors size={16} />
                <span>{engine.dissectionMode ? 'Dissecting' : 'Dissect'}</span>
              </Button>

              <Button
                variant="ghost"
                data-testid="undo-action-btn"
                disabled={engine.history.length === 0}
                onClick={() => {
                  setGroupAnimTarget(null);
                  setEngine((st) => undoLastAction(st));
                }}
                title="Undo last action (Ctrl+Z)"
                aria-label="Restore last action"
              >
                <Undo2 size={16} />
                <span>Restore Last</span>
              </Button>

              <Button
                variant="ghost"
                className={aiOpen ? 'active' : ''}
                aria-pressed={aiOpen}
                onClick={() => {
                  setPanel(null);
                  setAiOpen((v) => !v);
                }}
                aria-label="Open AI Study Navigator"
                data-testid="toggle-ai-navigator-btn"
              >
                <Sparkles size={16} />
                <span>AI Guide</span>
              </Button>

              <Button
                variant="ghost"
                className={panel === 'search' ? 'active' : ''}
                onClick={() => openPanel('search')}
                aria-label="Quick search structures"
              >
                <Search size={17} />
                <span>Find structure</span>
                <kbd>/</kbd>
              </Button>
              <Button
                variant="ghost"
                onClick={copyShare3DLink}
                data-testid="share-3d-view-btn"
                aria-label="Copy shareable 3D view link"
                title="Copy a direct link to this 3D structure and camera view"
              >
                <Share2 size={16} />
                <span>{shareCopied ? 'Copied Link' : 'Share'}</span>
              </Button>

              <Button
                variant="ghost"
                className="icon-button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen viewer'}
              >
                {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
              </Button>
            </div>
          </div>

          <section
            className={`layers-panel glass ${panel === 'layers' ? 'mobile-open' : ''}`}
            aria-label="Anatomical layers and dissection studio"
          >
            <div className="panel-heading">
              <div className="studio-rail-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={railTab === 'systems'}
                  className={railTab === 'systems' ? 'active' : ''}
                  onClick={() => setRailTab('systems')}
                >
                  Systems ({activeSystems.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="studio-tab-btn"
                  aria-selected={railTab === 'studio'}
                  className={railTab === 'studio' ? 'active' : ''}
                  onClick={() => setRailTab('studio')}
                >
                  Dissect Lab
                </button>
              </div>
              <Button
                variant="ghost"
                className="mobile-only icon-button"
                onClick={() => setPanel(null)}
                aria-label="Close panel"
              >
                <X size={18} />
              </Button>
            </div>

            {railTab === 'systems' ? (
              <>
                <div className="layer-presets">
                  <Button
                    variant="ghost"
                    aria-pressed={activeSystems.every((x) => engine.visible.includes(x.id))}
                    onClick={() =>
                      setEngine((st) => ({
                        ...st,
                        selected: [],
                        isolate: false,
                        ghostSurroundings: false,
                        visible: activeSystems.map((x) => x.id),
                      }))
                    }
                  >
                    All
                  </Button>
                  <Button
                    variant="ghost"
                    aria-pressed={engine.visible.length === 1 && engine.visible[0] === 'skeletal'}
                    onClick={() =>
                      setEngine((st) => ({
                        ...st,
                        selected: [],
                        isolate: false,
                        ghostSurroundings: false,
                        visible: ['skeletal'],
                      }))
                    }
                  >
                    Skeleton
                  </Button>
                  <Button
                    variant="ghost"
                    aria-pressed={
                      engine.visible.length === 6 &&
                      ['cardiac', 'respiratory', 'digestive', 'urinary', 'endocrine', 'reproductive'].every(
                        (id) => engine.visible.includes(id as SystemId),
                      )
                    }
                    onClick={() =>
                      setEngine((st) => ({
                        ...st,
                        selected: [],
                        isolate: false,
                        ghostSurroundings: false,
                        visible: [
                          'cardiac',
                          'respiratory',
                          'digestive',
                          'urinary',
                          'endocrine',
                          'reproductive',
                        ],
                      }))
                    }
                  >
                    Organs
                  </Button>
                </div>

                {engine.hiddenPartIds.length > 0 && (
                  <div className="dissected-banner">
                    <span>{engine.hiddenPartIds.length} hidden pieces</span>
                    <button
                      type="button"
                      data-testid="restore-all-hidden-btn"
                      onClick={() =>
                        setEngine((st) => restoreSingleStructure(st, st.hiddenPartIds))
                      }
                    >
                      Restore all
                    </button>
                  </div>
                )}

                <div className="system-list">
                  {activeSystems.map((s) => (
                    <div
                      className={`system-row ${engine.visible.includes(s.id) ? 'enabled' : ''}`}
                      key={s.id}
                    >
                      <Button
                        variant="ghost"
                        className="system-name"
                        title={`Show only ${s.name.toLowerCase()}`}
                        onClick={() =>
                          setEngine((st) => ({
                            ...st,
                            visible: [s.id],
                            isolate: false,
                            ghostSurroundings: false,
                            selected: [],
                          }))
                        }
                      >
                        <span className="system-dot" style={{ background: s.color }} />
                        {s.name}
                        <span className="system-count">{counts[s.id]}</span>
                      </Button>
                      <Switch
                        checked={engine.visible.includes(s.id)}
                        onCheckedChange={() => toggleSystem(s.id)}
                        aria-label={`Show ${s.name.toLowerCase()}`}
                      />
                    </div>
                  ))}
                </div>

                {anatomySex === 'female' && (
                  <div
                    className="px-2 py-2 mt-1 mb-1 rounded-lg border border-slate-200/80 bg-white/55 text-xs"
                    data-testid="optional-pregnancy-layer-box"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-800">Optional: Pregnancy &amp; Placenta</div>
                        <div className="text-[11px] text-slate-600">
                          HuBMAP full-term placenta &amp; umbilical cord (8 meshes, OFF by default)
                        </div>
                      </div>
                      <Switch
                        data-testid="toggle-pregnancy-layer"
                        checked={showPregnancyLayer}
                        onCheckedChange={togglePregnancyLayer}
                        aria-label="Toggle optional pregnancy and placenta layer"
                      />
                    </div>
                  </div>
                )}

                <div
                  className="px-2 py-1.5 mt-1 rounded-lg bg-slate-100/75 text-[11px] text-slate-600 leading-snug"
                  data-testid="layer-provenance-summary"
                >
                  {anatomySex === 'female'
                    ? `Active Female: ${activeParts.length.toLocaleString()} meshes (92 female-adapted/specific + 47 shared HuBMAP + 2,189 unadapted BP3D donor base${activePregnancyEnabled ? ' + 8 pregnancy' : ''}).`
                    : `Active Male: ${activeParts.length.toLocaleString()} meshes (2,234 BP3D 4.0 + 47 shared + 20 male HuBMAP enhancements).`}
                </div>

                <div className="panel-foot">
                  <span>{visibleCount.toLocaleString()} visible</span>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      setEngine((st) => ({
                        ...st,
                        visible: [],
                        selected: [],
                        isolate: false,
                        ghostSurroundings: false,
                      }))
                    }
                  >
                    Hide all
                  </Button>
                </div>
              </>
            ) : (
              <div className="studio-tab-body">
                <div className="studio-mode-bar" data-testid="visual-mode-bar">
                  <div className="studio-mode-grid">
                    <label className="studio-mini-field">
                      <span>Appearance</span>
                      <select
                        aria-label="Visualization mode"
                        data-testid="visual-mode-select"
                        className="studio-select studio-select-sm"
                        value={visualizationMode}
                        onChange={(e) => {
                          const next = e.target.value as VisualizationMode;
                          setVisualizationMode(next);
                          if (next === 'natural') {
                            setBrainRegionalColors(false);
                            setActiveMusclePilotId(null);
                          } else if (next === 'regional_brain') {
                            setBrainRegionalColors(true);
                          }
                        }}
                      >
                        <option value="natural">Natural Anatomy (Default)</option>
                        <option value="regional_brain">Regional Brain Overlay</option>
                        <option value="tissue_classification">Tissue Classification</option>
                        <option value="system_highlight">System Colors</option>
                      </select>
                    </label>
                    <label className="studio-mini-field">
                      <span>Quality</span>
                      <select
                        aria-label="Rendering quality preset"
                        data-testid="quality-preset-select"
                        className="studio-select studio-select-sm"
                        value={qualityPreset}
                        onChange={(e) =>
                          setQualityPreset(e.target.value as RenderQualityPresetId)
                        }
                      >
                        {(Object.keys(RENDER_QUALITY_PRESETS) as RenderQualityPresetId[]).map(
                          (pid) => (
                            <option key={pid} value={pid}>
                              {RENDER_QUALITY_PRESETS[pid].label}
                            </option>
                          ),
                        )}
                      </select>
                    </label>
                  </div>
                  {(visualizationMode !== 'natural' ||
                    brainRegionalColors ||
                    activeMusclePilotId !== null) && (
                    <button
                      type="button"
                      className="studio-natural-reset"
                      data-testid="return-natural-anatomy-btn"
                      onClick={() => {
                        setVisualizationMode('natural');
                        setBrainRegionalColors(false);
                        setActiveMusclePilotId(null);
                      }}
                    >
                      <RotateCcw size={12} /> Return to Natural Anatomy
                    </button>
                  )}
                </div>

                <div className="studio-subtabs" role="tablist">
                  <button
                    type="button"
                    data-testid="studio-subtab-depth"
                    className={studioSubTab === 'depth' ? 'active' : ''}
                    onClick={() => setStudioSubTab('depth')}
                  >
                    Depth
                  </button>
                  <button
                    type="button"
                    data-testid="studio-subtab-brain"
                    className={studioSubTab === 'brain' ? 'active' : ''}
                    onClick={() => setStudioSubTab('brain')}
                  >
                    Brain
                  </button>
                  <button
                    type="button"
                    data-testid="studio-subtab-surgical"
                    className={studioSubTab === 'surgical' ? 'active' : ''}
                    onClick={() => setStudioSubTab('surgical')}
                  >
                    Surgical
                  </button>
                  <button
                    type="button"
                    data-testid="studio-subtab-xray"
                    className={studioSubTab === 'xray' ? 'active' : ''}
                    onClick={() => setStudioSubTab('xray')}
                  >
                    X-Ray
                  </button>
                  <button
                    type="button"
                    data-testid="studio-subtab-cutaway"
                    className={studioSubTab === 'cutaway' ? 'active' : ''}
                    onClick={() => setStudioSubTab('cutaway')}
                  >
                    Cutaway
                  </button>
                  <button
                    type="button"
                    data-testid="studio-subtab-motion"
                    className={studioSubTab === 'motion' ? 'active' : ''}
                    onClick={() => setStudioSubTab('motion')}
                  >
                    Motion
                  </button>
                </div>

                <div className="studio-scroll">
                  {studioSubTab === 'depth' && registry && activeRegion && (
                    <div className="studio-section">
                      <div className="studio-row-between">
                        <label htmlFor="dissect-tap-mode" className="studio-label">
                          Tap directly removes mesh
                        </label>
                        <Switch
                          id="dissect-tap-mode"
                          checked={tapToRemove}
                          onCheckedChange={(v) => {
                            setTapToRemove(v);
                            if (v && !engine.dissectionMode) {
                              setEngine((st) => ({ ...st, dissectionMode: true }));
                            }
                          }}
                        />
                      </div>

                      <div className="studio-field">
                        <span className="studio-label">Dissection Region</span>
                        <select
                          aria-label="Dissection region"
                          data-testid="dissection-region-select"
                          className="studio-select"
                          value={activeRegion.id}
                          onChange={(e) => {
                            const regId = e.target.value;
                            setEngine((st) =>
                              setRegionLayerDepth(
                                st,
                                registry,
                                regId,
                                st.activeLayerDepthByRegion[regId] ?? 0,
                              ),
                            );
                          }}
                        >
                          {registry.regions.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="depth-stepper-bar">
                        <Button
                          variant="ghost"
                          data-testid="depth-prev-btn"
                          disabled={activeDepthLevel <= 0}
                          onClick={() =>
                            setEngine((st) =>
                              setRegionLayerDepth(
                                st,
                                registry,
                                activeRegion.id,
                                activeDepthLevel - 1,
                              ),
                            )
                          }
                        >
                          <ChevronLeft size={15} />
                          Restore Layer
                        </Button>
                        <span className="depth-step-badge">
                          {activeDepthLevel} / {activeRegion.layers.length - 1}
                        </span>
                        <Button
                          variant="ghost"
                          data-testid="depth-next-btn"
                          disabled={activeDepthLevel >= activeRegion.layers.length - 1}
                          onClick={() =>
                            setEngine((st) =>
                              setRegionLayerDepth(
                                st,
                                registry,
                                activeRegion.id,
                                activeDepthLevel + 1,
                              ),
                            )
                          }
                        >
                          Peel Next
                          <ChevronRight size={15} />
                        </Button>
                      </div>

                      <div className="depth-layer-list">
                        {activeRegion.layers.map((layer, idx) => {
                          const removed = idx < activeDepthLevel;
                          const current = idx === activeDepthLevel;
                          return (
                            <button
                              type="button"
                              key={layer.id}
                              data-testid={`depth-layer-${idx}`}
                              className={`depth-layer-item ${current ? 'current' : ''} ${
                                removed ? 'removed' : ''
                              }`}
                              onClick={() =>
                                setEngine((st) =>
                                  setRegionLayerDepth(st, registry, activeRegion.id, idx),
                                )
                              }
                            >
                              <div className="depth-layer-head">
                                <strong>{layer.label}</strong>
                                <span>{layer.partIds.length} meshes</span>
                              </div>
                              <p>{current ? layer.exposesSummary : layer.description}</p>
                              {layer.missingAssetNote && (
                                <em className="missing-note">{layer.missingAssetNote}</em>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {activeRegion.missingAssets.length > 0 && (
                        <div className="honest-asset-box">
                          <strong>Dataset asset boundaries</strong>
                          <ul>
                            {activeRegion.missingAssets.map((note) => (
                              <li key={note}>{note}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {studioSubTab === 'brain' && brainRegions && (
                    <div className="studio-section" data-testid="brain-studio-panel">
                      <div className="studio-row-between">
                        <label htmlFor="brain-regional-color-switch" className="studio-label">
                          Regional Brain Overlay (Optional)
                        </label>
                        <Switch
                          id="brain-regional-color-switch"
                          data-testid="brain-regional-color-switch"
                          checked={brainRegionalColors || visualizationMode === 'regional_brain'}
                          onCheckedChange={(checked) => {
                            setBrainRegionalColors(checked);
                            setVisualizationMode(checked ? 'regional_brain' : 'natural');
                          }}
                        />
                      </div>
                      <p className="studio-hint">
                        {brainRegionalColors || visualizationMode === 'regional_brain'
                          ? 'Optional colorblind-safe regional lobe overlay is active. Toggle off to return to Natural Anatomy.'
                          : 'Natural Anatomy active: realistic grey/white cortical & subcortical tissue tones (no rainbow lobes).'}
                      </p>

                      <div className="studio-preset-grid">
                        <Button
                          variant="ghost"
                          data-testid="brain-focus-btn"
                          onClick={() => {
                            const preset =
                              BRAIN_CAMERA_PRESETS.find((p) => p.id === activeBrainPresetId) ??
                              BRAIN_CAMERA_PRESETS[0];
                            setActiveMusclePilotId(null);
                            setEngine((st) => ({
                              ...st,
                              visible: Array.from(new Set([...st.visible, 'nervous', 'endocrine'])),
                              isolate: false,
                              ghostSurroundings: false,
                              systemOpacities: { ...st.systemOpacities, skeletal: 0.14, muscular: 0.08 },
                              clipping: preset.clipping ?? {
                                enabled: false,
                                axis: 'x',
                                offset: 0.5,
                                inverted: false,
                              },
                              focusBox: {
                                min: brainRegions.brainBounds.min,
                                max: brainRegions.brainBounds.max,
                                viewDirection: preset.viewDirection,
                                request: (st.focusBox?.request ?? 0) + 1,
                              },
                            }));
                          }}
                        >
                          X-Ray Skull
                        </Button>
                        <Button
                          variant="ghost"
                          data-testid="brain-isolate-btn"
                          onClick={() => {
                            setActiveMusclePilotId(null);
                            setEngine((st) => ({
                              ...st,
                              selected: brainRegions.allBrainPartIds,
                              isolate: true,
                              ghostSurroundings: false,
                              explode: 0,
                              focusBox: {
                                min: brainRegions.brainBounds.min,
                                max: brainRegions.brainBounds.max,
                                viewDirection: [0.35, 0.14, 1],
                                request: (st.focusBox?.request ?? 0) + 1,
                              },
                            }));
                          }}
                        >
                          Isolate Brain
                        </Button>
                      </div>

                      <div className="studio-field">
                        <span className="studio-label">7 Anatomical Brain Views</span>
                        <div className="brain-preset-grid">
                          {BRAIN_CAMERA_PRESETS.map((preset: BrainCameraPreset) => (
                            <button
                              key={preset.id}
                              type="button"
                              data-testid={`brain-preset-${preset.id}`}
                              className={activeBrainPresetId === preset.id ? 'active' : ''}
                              onClick={() => {
                                setActiveBrainPresetId(preset.id);
                                setEngine((st) => ({
                                  ...st,
                                  visible: Array.from(new Set([...st.visible, 'nervous'])),
                                  clipping: preset.clipping
                                    ? { ...preset.clipping }
                                    : { enabled: false, axis: 'x', offset: 0.5, inverted: false },
                                  focusBox: {
                                    min: brainRegions.brainBounds.min,
                                    max: brainRegions.brainBounds.max,
                                    viewDirection: preset.viewDirection,
                                    request: (st.focusBox?.request ?? 0) + 1,
                                  },
                                }));
                              }}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="studio-field">
                        <span className="studio-label">
                          Regional Legend ({brainRegions.totalMappedParts} verified meshes)
                        </span>
                        <div className="brain-legend-list">
                          {BRAIN_REGION_SPECS.map((spec) => {
                            const regionIds = brainRegions.partIdsByRegion.get(spec.id) ?? [];
                            if (regionIds.length === 0) return null;
                            return (
                              <button
                                key={spec.id}
                                type="button"
                                className="brain-legend-btn"
                                onClick={() => {
                                  const firstPart = parts.get(regionIds[0]);
                                  if (firstPart) {
                                    setChosen({
                                      id: firstPart.conceptId,
                                      name: spec.label,
                                      elements: regionIds,
                                    });
                                  }
                                  setEngine((st) => ({
                                    ...st,
                                    visible: Array.from(new Set([...st.visible, 'nervous'])),
                                    hiddenPartIds: st.hiddenPartIds.filter(
                                      (id) => !regionIds.includes(id),
                                    ),
                                    selected: regionIds,
                                    isolate: false,
                                    focusRequestCounter: st.focusRequestCounter + 1,
                                  }));
                                  setDetails(true);
                                }}
                              >
                                <span
                                  className="a360-swatch"
                                  style={{ backgroundColor: brainRegionalColors ? spec.color : '#d8b565' }}
                                  aria-hidden="true"
                                />
                                <span className="brain-legend-text">
                                  <strong>{spec.shortLabel}</strong>
                                  <span>{regionIds.length}</span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <p className="studio-hint">
                        <strong>Asset Coverage Disclosure:</strong> {MISSING_BRAIN_ASSETS[0]}.
                      </p>
                    </div>
                  )}

                  {studioSubTab === 'surgical' && (() => {
                    const region = activeSurgicalRegion;
                    const totalLayers = resolvedSurgicalLayers.length;
                    const totalRegionMeshes = resolvedSurgicalLayers.reduce(
                      (acc, l) => acc + l.partIds.length,
                      0,
                    );
                    const peeledMeshes = resolvedSurgicalLayers
                      .slice(0, surgicalLayerStep)
                      .reduce((acc, l) => acc + l.partIds.length, 0);

                    return (
                      <div className="studio-section" data-testid="surgical-studio-panel">
                        <div className="studio-field">
                          <span className="studio-label">
                            Surgical Learning Region ({SURGICAL_ANATOMY_REGIONS.length} Regions)
                          </span>
                          <select
                            aria-label="Select surgical anatomy region"
                            data-testid="surgical-region-select"
                            className="studio-select"
                            value={region.id}
                            onChange={(e) => {
                              const nextRegion =
                                SURGICAL_ANATOMY_REGIONS.find((r) => r.id === e.target.value) ??
                                SURGICAL_ANATOMY_REGIONS[0];
                              setActiveSurgicalRegionId(nextRegion.id);
                              applySurgicalLayerStep(0, nextRegion);
                            }}
                          >
                            {SURGICAL_ANATOMY_REGIONS.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.title}
                              </option>
                            ))}
                          </select>
                        </div>

                        <p className="studio-hint">{region.summary}</p>

                        <div className="studio-preset-grid">
                          <Button
                            variant="ghost"
                            data-testid="surgical-focus-btn"
                            onClick={() => applySurgicalLayerStep(surgicalLayerStep, region)}
                          >
                            <Focus size={14} /> Focus Region
                          </Button>
                          <Button
                            variant="ghost"
                            data-testid="surgical-peel-btn"
                            disabled={surgicalLayerStep >= totalLayers}
                            onClick={() => applySurgicalLayerStep(surgicalLayerStep + 1, region)}
                          >
                            Peel Next Layer
                          </Button>
                          <Button
                            variant="ghost"
                            data-testid="surgical-restore-btn"
                            disabled={surgicalLayerStep === 0}
                            onClick={() => applySurgicalLayerStep(surgicalLayerStep - 1, region)}
                          >
                            Restore Layer
                          </Button>
                          <Button
                            variant="ghost"
                            data-testid="surgical-reset-layers-btn"
                            disabled={surgicalLayerStep === 0}
                            onClick={() => applySurgicalLayerStep(0, region)}
                          >
                            Restore All
                          </Button>
                        </div>

                        <div className="studio-field">
                          <div className="studio-row-between">
                            <span className="studio-label">Progressive Mesh Dissection Layers</span>
                            <output className="studio-val" data-testid="surgical-layer-counter">
                              {peeledMeshes} / {totalRegionMeshes} meshes peeled
                            </output>
                          </div>
                          <div className="surgical-layer-list">
                            {resolvedSurgicalLayers.map((layer, idx) => {
                              const isPeeled = idx < surgicalLayerStep;
                              const isCurrent = idx === surgicalLayerStep;
                              return (
                                <button
                                  key={layer.id}
                                  type="button"
                                  data-testid={`surgical-layer-${idx}`}
                                  className={`surgical-layer-card text-left w-full cursor-pointer transition-colors ${
                                    isPeeled
                                      ? 'opacity-60 border-dashed'
                                      : isCurrent
                                        ? 'ring-1 ring-sky-500/60'
                                        : ''
                                  }`}
                                  onClick={() =>
                                    applySurgicalLayerStep(isPeeled ? idx : idx + 1, region)
                                  }
                                >
                                  <div className="studio-row-between">
                                    <strong>
                                      {idx + 1}. {layer.label}
                                    </strong>
                                    <span className="studio-val">
                                      {layer.partIds.length > 0
                                        ? isPeeled
                                          ? `Peeled (${layer.partIds.length})`
                                          : `${layer.partIds.length} meshes`
                                        : 'Conceptual'}
                                    </span>
                                  </div>
                                  <p>{layer.educationalNote}</p>
                                  {layer.missingAssetNote && (
                                    <p className="opacity-75">{layer.missingAssetNote}</p>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="studio-field">
                          <span className="studio-label">Key Landmarks &amp; Neurovascular Relations</span>
                          <div className="surgical-relations-box">
                            <div>
                              <strong>Vessels:</strong> {region.keyVessels.join(', ')}
                            </div>
                            <div>
                              <strong>Nerves:</strong> {region.keyNerves.join(', ')}
                            </div>
                            <div>
                              <strong>Landmarks:</strong> {region.criticalLandmarks.join(', ')}
                            </div>
                            <div>
                              <strong>Fascial Planes:</strong> {region.fascialPlanes.join(' · ')}
                            </div>
                            <div>
                              <strong>Cross-Section:</strong> {region.crossSectionNote}
                            </div>
                          </div>
                        </div>

                        {region.variations.length > 0 && (
                          <div className="studio-field">
                            <span className="studio-label">
                              Anatomical Variations (Concept-Only · No 3D Variant Mesh)
                            </span>
                            <div className="surgical-layer-list">
                              {region.variations.map((v) => (
                                <div key={v.id} className="surgical-layer-card">
                                  <strong>{v.name}</strong>
                                  <p>{v.variantAnatomy}</p>
                                  <p className="opacity-80">{v.clinicalRelevance}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="honest-asset-box" role="note" data-testid="surgical-disclaimer">
                          <strong>Educational Scope Only</strong>
                          <p>{SURGICAL_EDUCATION_DISCLAIMER}</p>
                        </div>
                      </div>
                    );
                  })()}

                  {studioSubTab === 'xray' && (
                    <div className="studio-section">
                      <div className="studio-field">
                        <div className="studio-row-between">
                          <span className="studio-label">Outer Layer (Body Surface)</span>
                          <output className="studio-val">
                            {Math.round(engine.outerLayerOpacity * 100)}%
                          </output>
                        </div>
                        <Slider
                          min={5}
                          max={100}
                          step={5}
                          aria-label="Outer layer opacity"
                          value={[Math.round(engine.outerLayerOpacity * 100)]}
                          onValueChange={(v) => {
                            const val = Array.isArray(v) ? v[0] : v;
                            setEngine((st) => setOuterLayerOpacity(st, val / 100, false));
                          }}
                        />
                      </div>

                      <div className="studio-field">
                        <div className="studio-row-between">
                          <span className="studio-label">System X-Ray</span>
                          <output className="studio-val">
                            {Math.round((engine.systemOpacities[xraySystem] ?? 1) * 100)}%
                          </output>
                        </div>
                        <select
                          aria-label="Select anatomical system for X-Ray"
                          data-testid="system-xray-select"
                          className="studio-select"
                          value={xraySystem}
                          onChange={(e) => setXraySystem(e.target.value as SystemId)}
                        >
                          {activeSystems.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        <Slider
                          min={5}
                          max={100}
                          step={5}
                          aria-label="System X-Ray opacity"
                          value={[Math.round((engine.systemOpacities[xraySystem] ?? 1) * 100)]}
                          onValueChange={(v) => {
                            const val = Array.isArray(v) ? v[0] : v;
                            setEngine((st) => setSystemOpacity(st, xraySystem, val / 100, false));
                          }}
                        />
                      </div>

                      {selected && (
                        <div className="studio-field">
                          <div className="studio-row-between">
                            <span className="studio-label">
                              Selected ({selected.name})
                            </span>
                            <output className="studio-val">
                              {Math.round(selectedOpacity * 100)}%
                            </output>
                          </div>
                          <Slider
                            min={5}
                            max={100}
                            step={5}
                            aria-label="Selected structure opacity"
                            value={[Math.round(selectedOpacity * 100)]}
                            onValueChange={(v) => {
                              const val = Array.isArray(v) ? v[0] : v;
                              setEngine((st) =>
                                setStructureOpacity(st, st.selected, val / 100, false),
                              );
                            }}
                          />
                        </div>
                      )}

                      <div className="studio-preset-grid">
                        <Button
                          variant="ghost"
                          data-testid="xray-skeleton-preset"
                          onClick={() =>
                            setEngine((st) => setSystemOpacity(st, 'skeletal', 0.22, true))
                          }
                        >
                          Ghost Skeleton (22%)
                        </Button>
                        <Button
                          variant="ghost"
                          data-testid="xray-restore-all"
                          onClick={() =>
                            setEngine((st) => ({
                              ...st,
                              partOpacities: {},
                              systemOpacities: {},
                              outerLayerOpacity: 1,
                              ghostSurroundings: false,
                            }))
                          }
                        >
                          Restore Solid
                        </Button>
                      </div>
                    </div>
                  )}

                  {studioSubTab === 'cutaway' && (
                    <div className="studio-section">
                      <div className="studio-row-between">
                        <label htmlFor="cutaway-switch" className="studio-label">
                          Cross-Section Clipping Plane
                        </label>
                        <Switch
                          id="cutaway-switch"
                          data-testid="cutaway-enable-switch"
                          checked={engine.clipping.enabled}
                          onCheckedChange={(enabled) =>
                            setEngine((st) => setClippingState(st, { enabled }, true))
                          }
                        />
                      </div>

                      <div className="studio-field">
                        <span className="studio-label">Anatomical Plane Orientation</span>
                        <div className="axis-segmented">
                          {(['x', 'y', 'z'] as ClipAxis[]).map((ax) => (
                            <button
                              type="button"
                              key={ax}
                              data-testid={`cutaway-axis-${ax}`}
                              className={engine.clipping.axis === ax ? 'active' : ''}
                              onClick={() =>
                                setEngine((st) =>
                                  setClippingState(st, { axis: ax, enabled: true }, true),
                                )
                              }
                            >
                              {getAxisLabel(ax)}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="studio-field">
                        <div className="studio-row-between">
                          <span className="studio-label">Plane Offset</span>
                          <output className="studio-val">
                            {clipEq.worldCoordinate.toFixed(2)} m
                          </output>
                        </div>
                        <Slider
                          min={2}
                          max={98}
                          step={1}
                          aria-label="Cross section slice position"
                          value={[Math.round(engine.clipping.offset * 100)]}
                          onValueChange={(v) => {
                            const val = Array.isArray(v) ? v[0] : v;
                            setEngine((st) =>
                              setClippingState(st, { offset: val / 100, enabled: true }, false),
                            );
                          }}
                        />
                      </div>

                      <div className="studio-field">
                        <span className="studio-label">Multiplanar Radiological Cutaway Presets</span>
                        <div className="studio-preset-grid">
                          {[
                            {
                              id: 'midsagittal-cranial',
                              label: 'Midsagittal Head (X 50%)',
                              axis: 'x' as ClipAxis,
                              offset: 0.5,
                              inverted: false,
                            },
                            {
                              id: 'axial-mediastinum',
                              label: 'Axial T4–T5 Thorax (Y 76%)',
                              axis: 'y' as ClipAxis,
                              offset: 0.76,
                              inverted: false,
                            },
                            {
                              id: 'axial-transpyloric',
                              label: 'Axial L1 Abdomen (Y 60%)',
                              axis: 'y' as ClipAxis,
                              offset: 0.6,
                              inverted: false,
                            },
                            {
                              id: 'coronal-torso',
                              label: 'Coronal Torso (Z 52%)',
                              axis: 'z' as ClipAxis,
                              offset: 0.52,
                              inverted: false,
                            },
                          ].map((preset) => (
                            <Button
                              key={preset.id}
                              variant="ghost"
                              data-testid={`cutaway-preset-${preset.id}`}
                              onClick={() =>
                                setEngine((st) =>
                                  setClippingState(
                                    st,
                                    {
                                      enabled: true,
                                      axis: preset.axis,
                                      offset: preset.offset,
                                      inverted: preset.inverted,
                                    },
                                    true,
                                  ),
                                )
                              }
                            >
                              {preset.label}
                            </Button>
                          ))}
                        </div>
                        <p className="studio-hint">
                          3D surface-mesh anatomical cross-section planes only — not registered clinical
                          CT or MRI DICOM volumes.
                        </p>
                      </div>

                      <div className="studio-preset-grid">
                        <Button
                          variant="ghost"
                          data-testid="cutaway-flip-btn"
                          onClick={() =>
                            setEngine((st) =>
                              setClippingState(
                                st,
                                { inverted: !st.clipping.inverted, enabled: true },
                                true,
                              ),
                            )
                          }
                        >
                          Reverse Cut Side
                        </Button>
                        <Button
                          variant="ghost"
                          data-testid="cutaway-reset-btn"
                          onClick={() =>
                            setEngine((st) =>
                              setClippingState(
                                st,
                                { enabled: false, axis: 'x', offset: 0.5, inverted: false },
                                true,
                              ),
                            )
                          }
                        >
                          Reset Cutaway
                        </Button>
                      </div>

                      <p className="studio-hint">
                        Clipped outer surfaces are excluded from raycasting so exposed internal organs can be clicked directly.
                      </p>

                      <div className="studio-field">
                        <span className="studio-label">Cross-Sectional &amp; Radiology Orientation</span>
                        <p className="studio-hint">
                          Sagittal (X), Axial/Transverse (Y), and Coronal/Frontal (Z) planes align with standard CT/MRI viewing axes for educational cross-sectional orientation (not clinical diagnostic imaging).
                        </p>
                        <a
                          className="source-link"
                          href="https://radiopaedia.org/articles/anatomical-planes"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Radiopaedia Anatomical Planes Reference <ArrowUpRight size={13} />
                        </a>
                      </div>
                    </div>
                  )}

                  {studioSubTab === 'motion' && registry && (
                    <div className="studio-section">
                      <div className="studio-field">
                        <div className="studio-row-between">
                          <span className="studio-label">3D Regional Separation</span>
                          <output className="studio-val">
                            {Math.round(engine.regionalExplode * 100)}%
                          </output>
                        </div>
                        <Slider
                          min={0}
                          max={100}
                          step={1}
                          aria-label="3D regional anatomical separation"
                          value={[Math.round(engine.regionalExplode * 100)]}
                          onValueChange={(v) => {
                            const val = Array.isArray(v) ? v[0] : v;
                            setEngine((st) => setRegionalExplode(st, val / 100, false));
                          }}
                        />
                      </div>

                      <div className="studio-field">
                        <div className="studio-row-between">
                          <span className="studio-label">Anatomical Group Explode</span>
                          <output className="studio-val" data-testid="group-explode-val">
                            {Math.round((engine.groupExplosion?.amount ?? 0) * 100)}%
                            {(engine.groupExplosion?.amount ?? 0) > 0.42
                              ? ' · Explode'
                              : (engine.groupExplosion?.amount ?? 0) > 0.01
                                ? ' · Emerge'
                                : ''}
                          </output>
                        </div>
                        <select
                          aria-label="Select anatomical group to explode"
                          data-testid="group-explode-select"
                          className="studio-select"
                          value={
                            engine.groupExplosion?.groupId ??
                            selectedGroup?.id ??
                            registry.groups[0].id
                          }
                          onChange={(e) => {
                            triggerAnimatedGroupExplode(e.target.value, true, true);
                          }}
                        >
                          {registry.groups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.label} ({g.partIds.length})
                            </option>
                          ))}
                        </select>
                        <Slider
                          min={0}
                          max={100}
                          step={1}
                          aria-label="Anatomical group separation"
                          value={[Math.round((engine.groupExplosion?.amount ?? 0) * 100)]}
                          onValueChange={(v) => {
                            const val = Array.isArray(v) ? v[0] : v;
                            const gid =
                              engine.groupExplosion?.groupId ??
                              selectedGroup?.id ??
                              registry.groups[0].id;
                            const grp = registry.groups.find((g) => g.id === gid);
                            const ensureSystems = grp ? getGroupSystems(grp.partIds) : undefined;
                            setGroupAnimTarget(null);
                            setEngine((st) =>
                              setGroupExplosion(
                                st,
                                gid,
                                val / 100,
                                false,
                                grp?.partIds,
                                undefined,
                                val > 0 ? ensureSystems : undefined,
                              ),
                            );
                          }}
                        />
                        <div className="studio-action-pair">
                          <Button
                            variant="ghost"
                            data-testid="motion-group-explode-btn"
                            onClick={() => {
                              const gid =
                                engine.groupExplosion?.groupId ??
                                selectedGroup?.id ??
                                registry.groups[0].id;
                              const isExpanded = (engine.groupExplosion?.amount ?? 0) > 0.05;
                              triggerAnimatedGroupExplode(gid, !isExpanded, true);
                            }}
                          >
                            {(engine.groupExplosion?.amount ?? 0) > 0.05
                              ? 'Assemble Group'
                              : 'Emerge & Explode'}
                          </Button>
                          <Button
                            variant="ghost"
                            data-testid="motion-group-reset-btn"
                            disabled={!engine.groupExplosion}
                            onClick={() => {
                              const gid = engine.groupExplosion?.groupId ?? null;
                              triggerAnimatedGroupExplode(gid, false, false);
                            }}
                          >
                            Reset Group
                          </Button>
                        </div>
                      </div>

                      {activeAnimSpec && (
                        <div className="anim-player">
                          <div className="studio-row-between">
                            <span className="studio-label">Animation Transport</span>
                            <output className="studio-val">
                              {Math.round(engine.animationProgress * 100)}%
                            </output>
                          </div>
                          <div className="anim-transport">
                            <Button
                              variant="ghost"
                              data-testid="anim-play-btn"
                              disabled={activeAnimSpec.status !== 'supported_rigid'}
                              onClick={() => {
                                if (!engine.activeAnimationId) {
                                  selectAndPlayAnimation(activeAnimSpec.id, true);
                                  return;
                                }
                                setEngine((st) => ({
                                  ...st,
                                  animationPlaying: !st.animationPlaying,
                                }));
                              }}
                            >
                              {engine.animationPlaying ? <Pause size={15} /> : <Play size={15} />}
                              {engine.animationPlaying ? 'Pause' : 'Play'}
                            </Button>

                            <Button
                              variant="ghost"
                              data-testid="anim-stop-btn"
                              disabled={activeAnimSpec.status !== 'supported_rigid'}
                              onClick={() =>
                                setEngine((st) => ({
                                  ...st,
                                  animationPlaying: false,
                                  animationProgress: 0,
                                }))
                              }
                            >
                              <Square size={14} />
                              Stop
                            </Button>

                            <select
                              aria-label="Animation playback speed"
                              className="studio-speed-select"
                              value={engine.animationSpeed}
                              onChange={(e) =>
                                setEngine((st) => ({
                                  ...st,
                                  animationSpeed: Number(e.target.value),
                                }))
                              }
                            >
                              <option value={0.5}>0.5×</option>
                              <option value={1}>1×</option>
                              <option value={1.5}>1.5×</option>
                            </select>
                          </div>

                          <Slider
                            min={0}
                            max={100}
                            step={1}
                            disabled={activeAnimSpec.status !== 'supported_rigid'}
                            aria-label="Animation timeline scrubber"
                            value={[Math.round(engine.animationProgress * 100)]}
                            onValueChange={(v) => {
                              const val = Array.isArray(v) ? v[0] : v;
                              setEngine((st) => ({
                                ...st,
                                activeAnimationId: activeAnimSpec.id,
                                animationPlaying: false,
                                animationProgress: val / 100,
                              }));
                            }}
                          />
                        </div>
                      )}

                      <div className="studio-field">
                        <span className="studio-label">Functional Muscle Role Pilots</span>
                        <div className="anim-list">
                          {FUNCTIONAL_MUSCLE_PILOTS.map((pilot) => {
                            const isActive = activeMusclePilotId === pilot.id;
                            return (
                              <button
                                key={pilot.id}
                                type="button"
                                data-testid={`muscle-pilot-${pilot.id}`}
                                className={`anim-item ${isActive ? 'active' : ''}`}
                                onClick={() => {
                                  if (isActive) {
                                    setActiveMusclePilotId(null);
                                    return;
                                  }
                                  setActiveMusclePilotId(pilot.id);
                                  if (atlas) {
                                    const resolved = resolveMusclePilotColors(atlas, pilot.id);
                                    setEngine((st) => ({
                                      ...st,
                                      visible: Array.from(
                                        new Set([...st.visible, 'skeletal', 'muscular']),
                                      ),
                                      isolate: false,
                                      selected: [],
                                      systemOpacities: { ...st.systemOpacities, integumentary: 0.05 },
                                      activeAnimationId: pilot.animationId ?? st.activeAnimationId,
                                      animationPlaying: !isSoftwareWebGL() && Boolean(pilot.animationId),
                                      animationProgress: isSoftwareWebGL() && pilot.animationId ? 0.55 : 0,
                                      focusBox: {
                                        min: pilot.focusBounds.min,
                                        max: pilot.focusBounds.max,
                                        viewDirection: [0.45, 0.14, 1],
                                        request: (st.focusBox?.request ?? 0) + 1,
                                      },
                                    }));
                                    if (resolved.matchedPartIds.length === 0) {
                                      setActiveMusclePilotId(null);
                                    }
                                  }
                                }}
                              >
                                <div className="anim-item-head">
                                  <strong>{pilot.title}</strong>
                                  <span className="anim-badge supported_rigid">
                                    {isActive ? 'Active' : 'Role Overlay'}
                                  </span>
                                </div>
                                <p>{pilot.summary}</p>
                              </button>
                            );
                          })}
                        </div>

                        {activeMusclePilotId && (
                          <div className="muscle-role-legend" data-testid="muscle-role-legend">
                            {(
                              ['agonist', 'antagonist', 'synergist', 'stabilizer'] as MuscleFunctionalRole[]
                            ).map((role) => (
                              <span key={role} className="a360-legend-item">
                                <span
                                  className="a360-swatch"
                                  style={{ backgroundColor: MUSCLE_ROLE_META[role].color }}
                                  aria-hidden="true"
                                />
                                {MUSCLE_ROLE_META[role].label}
                              </span>
                            ))}
                            <p className="studio-hint">
                              {
                                FUNCTIONAL_MUSCLE_PILOTS.find((p) => p.id === activeMusclePilotId)
                                  ?.scopeNote
                              }
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="studio-field">
                        <span className="studio-label">Registered Anatomical Animations</span>
                        <div className="anim-list">
                          {registry.animations.map((anim) => {
                            const isSelected = (engine.activeAnimationId ?? registry.animations[0].id) === anim.id;
                            const isSupported = anim.status === 'supported_rigid';
                            return (
                              <button
                                type="button"
                                key={anim.id}
                                data-testid={`anim-clip-${anim.id}`}
                                className={`anim-item ${isSelected ? 'active' : ''} ${
                                  !isSupported ? 'pending' : ''
                                }`}
                                onClick={() => selectAndPlayAnimation(anim.id, false)}
                              >
                                <div className="anim-item-head">
                                  <strong>{anim.title}</strong>
                                  <span className={`anim-badge ${anim.status}`}>
                                    {anim.status === 'supported_rigid'
                                      ? 'Rigid Rig'
                                      : anim.status === 'requires_rig'
                                        ? 'Needs Morph Rig'
                                        : 'Needs Asset'}
                                  </span>
                                </div>
                                <p>{anim.description}</p>
                                {anim.rigRequirementNote && (
                                  <em className="missing-note">{anim.rigRequirementNote}</em>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {panel === 'search' && (
            <section className="search-panel glass" aria-label="Find anatomical structure">
              <div className="panel-heading">
                <span>Find a structure</span>
                <Button
                  variant="ghost"
                  className="icon-button"
                  onClick={() => setPanel(null)}
                  aria-label="Close search"
                >
                  <X size={18} />
                </Button>
              </div>
              <Combobox<Concept>
                items={searchResults}
                value={null}
                onValueChange={(value) => {
                  if (value) chooseConcept(value, true);
                }}
                inputValue={query}
                onInputValueChange={setQuery}
                itemToStringLabel={(c) => c.name}
                filter={null}
                open
                onOpenChange={(open) => {
                  if (!open) setPanel(null);
                }}
              >
                <ComboboxInput
                  autoFocus
                  placeholder="Heart, frontal bone, mandible, thalamus…"
                  aria-label="Search named anatomical structures"
                  showTrigger={false}
                />
                <ComboboxContent className="anatomy-search-results">
                  <ComboboxEmpty>No 3D structures match your search.</ComboboxEmpty>
                  <ComboboxList>
                    {(c: Concept) => (
                      <ComboboxItem key={c.id} value={c}>
                        <span className="search-result-name">{c.name}</span>
                        <span className="small-number">
                          {c.elements.length} {c.elements.length === 1 ? 'piece' : 'pieces'}
                        </span>
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
              <div className="search-panel-foot">
                <p className="search-note">
                  {query
                    ? 'Showing up to 80 3D matches.'
                    : `Includes common names & ${activeConcepts.length.toLocaleString()} FMA concepts.`}
                </p>
                <button
                  type="button"
                  className="search-full-link"
                  onClick={() => {
                    setPanel(null);
                    onOpenFullSearch();
                  }}
                >
                  Full directory
                </button>
              </div>
            </section>
          )}

          <AiNavigatorPanel
            open={aiOpen}
            onClose={() => setAiOpen(false)}
            anatomySex={anatomySex}
            activeAtlas={effectiveAtlas}
            selectedConcept={chosen}
            visibleSystems={engine.visible}
            studyTrack={studyState.profile.track}
            activeSurgicalRegionId={activeSurgicalRegionId}
            surgicalLayerStep={surgicalLayerStep}
            activeAnimationId={engine.activeAnimationId}
            canUndoAiView={Boolean(aiUndoSnapshot)}
            onUndoAiView={undoAiView}
            onExecuteActions={executeAiActions}
            onLaunchStudioTopic={onLaunchAiPresentation}
          />

          <nav className="view-controls glass" aria-label="Camera controls">
            {presetViews.map((v) => (
              <Button
                variant="ghost"
                key={v.id}
                className={view === v.id ? 'active' : ''}
                aria-pressed={view === v.id}
                disabled={engine.explode > 0.8 && v.id !== 'front'}
                onClick={() => {
                  setView(v.id);
                  setRotate(false);
                  setEngine((st) => ({ ...st, resetCounter: st.resetCounter + 1 }));
                }}
                title={v.label}
                aria-label={v.label}
              >
                <span>{v.short}</span>
              </Button>
            ))}
            <i />
            <Button
              variant="ghost"
              onClick={() => triggerZoom(0.76)}
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn size={17} />
            </Button>
            <Button
              variant="ghost"
              onClick={() => triggerZoom(1.3)}
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut size={17} />
            </Button>
            <i />
            <Button
              variant="ghost"
              className={interactionMode === 'pan' ? 'active' : ''}
              aria-pressed={interactionMode === 'pan'}
              onClick={() => setInteractionMode((m) => (m === 'pan' ? 'orbit' : 'pan'))}
              title={
                interactionMode === 'pan'
                  ? 'Switch drag gesture to Orbit'
                  : 'Switch drag gesture to Pan'
              }
              aria-label={interactionMode === 'pan' ? 'Pan mode active' : 'Orbit mode active'}
            >
              {interactionMode === 'pan' ? <Hand size={17} /> : <Move3d size={17} />}
            </Button>
            <Button
              variant="ghost"
              disabled={engine.explode >= 0.4}
              aria-label={rotate ? 'Pause rotation' : 'Auto rotate body'}
              title="Auto rotate"
              className={rotate ? 'active' : ''}
              onClick={() => setRotate((r) => !r)}
            >
              {rotate ? <Pause size={17} /> : <RotateCw size={17} />}
            </Button>
            <Button
              variant="ghost"
              aria-label="Reset camera and layers"
              title="Reset view and layers"
              onClick={reset}
            >
              <RotateCcw size={17} />
            </Button>
          </nav>

          <div className="scene-caption">
            <span className="caption-line" />
            <span>
              {engine.isolate
                ? chosen?.name ?? 'SELECTED STRUCTURE'
                : engine.clipping.enabled
                  ? `${getAxisLabel(engine.clipping.axis).toUpperCase()} CROSS-SECTION`
                  : engine.explode > 0.95
                    ? 'ANATOMICAL INVENTORY'
                    : engine.regionalExplode > 0.05 || (engine.groupExplosion?.amount ?? 0) > 0.05
                      ? 'SEPARATED STRUCTURES'
                      : engine.dissectionMode
                        ? 'DISSECTION MODE ACTIVE'
                        : interactionMode === 'pan'
                          ? 'PAN MODE · DRAG TO MOVE'
                          : anatomySex === 'female'
                            ? activePregnancyEnabled
                              ? 'ADULT FEMALE + OPTIONAL PREGNANCY · BODYPARTS3D + HUBMAP HRA'
                              : 'ADULT FEMALE · BP3D + HUBMAP HRA (MIXED LAYER DISCLOSURE)'
                            : 'ADULT MALE · BODYPARTS3D 4.0 + HUBMAP HRA'}
            </span>
            <span className="caption-line" />
          </div>
        </>
      )}

      <div className={`bottom-dock-wrap ${hudHidden ? 'is-collapsed' : ''}`}>
        <button
          type="button"
          className="hud-collapse-pill"
          onClick={() => setHudHidden((v) => !v)}
          aria-label={hudHidden ? 'Show 3D controls' : 'Hide 3D controls'}
        >
          {hudHidden ? (
            <>
              <ChevronUp size={14} /> Show Controls
            </>
          ) : (
            <>
              <ChevronDown size={14} /> Hide Controls
            </>
          )}
        </button>

        {!hudHidden && (
          <div className="bottom-dock glass">
            <Button
              variant="ghost"
              className="mobile-only dock-layers"
              onClick={() => openPanel('layers')}
              aria-label="Open system layers and dissect lab"
            >
              <Layers3 size={19} />
              <span>Lab</span>
            </Button>

            <div className="explode-control">
              <div className="explode-label">
                <label id="explode-label">Explode inventory</label>
                <output>
                  {Math.round(engine.explode * 100)}
                  <span>%</span>
                </output>
              </div>
              <Slider
                aria-labelledby="explode-label"
                min={0}
                max={100}
                step={1}
                value={[engine.explode * 100]}
                onValueChange={(v) => {
                  const val = Array.isArray(v) ? v[0] : v;
                  setEngine((st) => ({
                    ...st,
                    explode: val / 100,
                    regionalExplode: 0,
                    groupExplosion: null,
                  }));
                  if (val > 80) setView('front');
                  setRotate(false);
                }}
              />
              <div className="slider-endpoints">
                <span>Assembled</span>
                <span>Every piece</span>
              </div>
            </div>

            <Button
              variant="ghost"
              className="dock-reset"
              data-testid="dock-reset-btn"
              onClick={reset}
              aria-label="Assemble and reset"
            >
              <RotateCcw size={17} />
              <span>Reset</span>
            </Button>
          </div>
        )}
      </div>

      {!hudHidden && (
        <div className="studio-footer">
          <span>
            {engine.explode > 0.8 || interactionMode === 'pan'
              ? 'Drag to pan'
              : 'Drag to orbit'}{' '}
            <b>·</b> Scroll / pinch to zoom <b>·</b>{' '}
            {tapToRemove ? 'Tap structure to remove' : 'Tap structure to dissect or inspect'}
          </span>
        </div>
      )}

      {progress < 100 && !error && (
        <div className="loading glass" role="status">
          <Activity size={18} />
          <div>
            <strong>Preparing 3D anatomy</strong>
            <span>
              {progress}% · Loading {activeParts.length.toLocaleString() || '2,234'} meshes
            </span>
            <div className="loading-track">
              <i style={{ width: `${progress}%` }} />
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="loading glass error" role="alert">
          <p>{error}</p>
          <Button variant="ghost" onClick={() => location.reload()}>
            Reload viewer
          </Button>
        </div>
      )}

      <Sheet
        open={details && selectedParts.length > 0}
        modal={false}
        disablePointerDismissal
        onOpenChange={setDetails}
      >
        <SheetContent
          initialFocus={detailTitle}
          className={`detail-sheet glass ${engine.isolate ? 'is-isolated' : ''}`}
          showCloseButton={true}
        >
          <div className="detail-header">
            <div className="detail-accent" style={{ background: system?.color }} />
            <div className="eyebrow">
              {canonicalSys?.name.en ?? system?.name ?? 'ANATOMY'}
            </div>
            <SheetTitle ref={detailTitle} tabIndex={-1} className="structure-title">
              {chosen?.name}
            </SheetTitle>
            {knowledge && knowledge.commonName !== chosen?.name && (
              <p className="detail-common-name">Common name: {knowledge.commonName}</p>
            )}
          </div>

          <div className="detail-scroll" key={`${chosen?.id}-${engine.isolate}`}>
            <div className="dissect-context-card">
              <div className="dissect-context-head">
                <SlidersHorizontal size={14} />
                <span>Dissection & Layer Controls</span>
                <span className="dissect-opacity-tag">
                  {Math.round(selectedOpacity * 100)}% solid
                </span>
              </div>
              <div className="dissect-context-grid">
                <Button
                  variant="ghost"
                  data-testid="detail-remove-btn"
                  className="utility-action remove-btn"
                  onClick={() => {
                    const targets = engine.selected;
                    setEngine((st) => hideParts(st, targets));
                    setDetails(false);
                  }}
                >
                  <Scissors size={14} />
                  Remove
                </Button>

                <Button
                  variant="ghost"
                  data-testid="detail-xray-btn"
                  className={`utility-action ${selectedOpacity < 0.9 ? 'active' : ''}`}
                  onClick={() => {
                    const nextAlpha = selectedOpacity < 0.9 ? 1.0 : 0.25;
                    setEngine((st) => setStructureOpacity(st, st.selected, nextAlpha, true));
                  }}
                >
                  <Eye size={14} />
                  {selectedOpacity < 0.9 ? 'Opaque' : 'X-Ray 25%'}
                </Button>

                {selectedDepthTarget && registry && (
                  <Button
                    variant="ghost"
                    data-testid="detail-deeper-btn"
                    className="utility-action deeper-btn"
                    onClick={() => {
                      setRailTab('studio');
                      setStudioSubTab('depth');
                      setEngine((st) =>
                        setRegionLayerDepth(
                          st,
                          registry,
                          selectedDepthTarget.region.id,
                          selectedDepthTarget.nextDepth,
                        ),
                      );
                      setDetails(false);
                    }}
                  >
                    <Layers3 size={14} />
                    Explore Deeper
                  </Button>
                )}

                {selectedGroup && (
                  <Button
                    variant="ghost"
                    data-testid="detail-explode-group-btn"
                    className={`utility-action ${
                      engine.groupExplosion?.groupId === selectedGroup.id ? 'active' : ''
                    }`}
                    onClick={() => {
                      const isExpanded = engine.groupExplosion?.groupId === selectedGroup.id;
                      triggerAnimatedGroupExplode(selectedGroup.id, !isExpanded, true);
                    }}
                  >
                    <Move3d size={14} />
                    {engine.groupExplosion?.groupId === selectedGroup.id
                      ? 'Assemble Group'
                      : 'Explode Group'}
                  </Button>
                )}
              </div>

              <div className="dissect-opacity-slider">
                <span>Structure Transparency</span>
                <Slider
                  min={5}
                  max={100}
                  step={5}
                  aria-label="Structure opacity"
                  value={[Math.round(selectedOpacity * 100)]}
                  onValueChange={(v) => {
                    const val = Array.isArray(v) ? v[0] : v;
                    setEngine((st) => setStructureOpacity(st, st.selected, val / 100, false));
                  }}
                />
              </div>
            </div>

            {knowledge && (
              <>
                <div className="detail-field">
                  <h4>Location</h4>
                  <SheetDescription className="structure-description">
                    {knowledge.location.en}
                  </SheetDescription>
                </div>

                <div className="detail-field">
                  <h4>Main Function</h4>
                  <p className="structure-description">{knowledge.mainFunction.en}</p>
                </div>

                {knowledge.classification && (
                  <div className="detail-field">
                    <h4>Classification</h4>
                    <p className="structure-description">{knowledge.classification}</p>
                  </div>
                )}

                {knowledge.primaryAction && (
                  <div className="detail-field">
                    <h4>Primary Action</h4>
                    <p className="structure-description">{knowledge.primaryAction}</p>
                  </div>
                )}

                {knowledge.characteristics.length > 0 && (
                  <div className="detail-field">
                    <h4>Key Characteristics</h4>
                    <ul className="detail-bullets">
                      {knowledge.characteristics.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {knowledge.terminology.length > 0 && (
                  <div className="detail-field">
                    <h4>Terminology</h4>
                    <ul className="detail-bullets">
                      {knowledge.terminology.map((t) => (
                        <li key={t.term}>
                          <strong>{t.term}:</strong> {t.meaning}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {!knowledge.verifiedCurated && (
                  <span className="context-note">
                    Verified 3D piece from BodyParts3D. Detailed per-piece educational notes are not
                    yet authored; showing verified system overview.
                  </span>
                )}
              </>
            )}

            <div className="structure-meta">
              <span>
                Atlas FMA ID<strong>{chosen?.id}</strong>
              </span>
              <span>
                Selected pieces<strong>{engine.selected.length.toLocaleString()}</strong>
              </span>
              {selected && (
                <span>
                  Layer provenance
                  <strong>{LAYER_CLASSIFICATION_LABELS[getPartLayerClassification(selected.id, anatomySex)]}</strong>
                </span>
              )}
            </div>

            {selectedGroup && (
              <div className="member-list">
                <h3>Anatomical group · {selectedGroup.label}</h3>
                {selectedGroup.partIds
                  .filter((id) => id !== selected?.id)
                  .slice(0, 10)
                  .map((pid) => {
                    const peer = parts.get(pid);
                    if (!peer) return null;
                    return (
                      <Button
                        variant="ghost"
                        key={pid}
                        onClick={() => choosePart(pid, true)}
                      >
                        <span>
                          {peer.name}
                          {hiddenSet.has(pid) ? ' (hidden)' : ''}
                        </span>
                        <ChevronRight size={14} />
                      </Button>
                    );
                  })}
              </div>
            )}

            {knowledge && knowledge.relatedConceptIds.length > 0 && (
              <div className="member-list">
                <h3>Related structures</h3>
                {knowledge.relatedConceptIds.map((rid) => {
                  const rc = conceptsById.get(rid);
                  if (!rc) return null;
                  return (
                    <Button
                      variant="ghost"
                      key={rid}
                      onClick={() => chooseConcept(rc, true)}
                    >
                      <span>{rc.name}</span>
                      <ChevronRight size={14} />
                    </Button>
                  );
                })}
              </div>
            )}

            {selectedParts.length > 1 && (
              <div className="member-list">
                <h3>Included pieces ({selectedParts.length})</h3>
                {selectedParts.slice(0, 40).map((p) => (
                  <Button
                    variant="ghost"
                    key={p.id}
                    onClick={() => choosePart(p.id, true)}
                  >
                    <span>{p.name}</span>
                    <ChevronRight size={14} />
                  </Button>
                ))}
                {selectedParts.length > 40 && (
                  <p className="context-note">
                    And {selectedParts.length - 40} more modeled pieces.
                  </p>
                )}
              </div>
            )}

            {chosen && (
              <StudyResourceList
                conceptId={chosen.id}
                canonicalSystem={canonicalSys?.id}
                module="explorer"
                limit={2}
                compact
              />
            )}

            <a
              className="source-link"
              href={selected?.id.startsWith('HF_') ? 'https://humanatlas.io/3d-reference-library' : 'https://lifesciencedb.jp/bp3d/'}
              target="_blank"
              rel="noreferrer"
            >
              {selected?.id.startsWith('HF_')
                ? 'HuBMAP HRA Female anatomical source (CC BY 4.0)'
                : 'BodyParts3D anatomical source'}{' '}
              <ArrowUpRight size={14} />
            </a>
          </div>

          <div className="detail-actions">
            <div className="detail-action-row">
              <Button
                variant="ghost"
                className="utility-action"
                onClick={() =>
                  setEngine((st) => ({
                    ...st,
                    focusRequestCounter: st.focusRequestCounter + 1,
                  }))
                }
              >
                <ZoomIn size={15} />
                Focus in 3D
              </Button>
              <Button
                variant="ghost"
                className={`utility-action ${engine.ghostSurroundings ? 'active' : ''}`}
                aria-pressed={Boolean(engine.ghostSurroundings)}
                onClick={() =>
                  setEngine((st) => ({
                    ...st,
                    isolate: false,
                    ghostSurroundings: !st.ghostSurroundings,
                  }))
                }
              >
                <Eye size={15} />
                {engine.ghostSurroundings ? 'Opaque body' : 'Transparent body'}
              </Button>
            </div>

            {chosen && (
              <div className="detail-action-row">
                <Button
                  variant="ghost"
                  className={`utility-action ${
                    isBookmarked('structure', chosen.id) ? 'active' : ''
                  }`}
                  aria-pressed={isBookmarked('structure', chosen.id)}
                  onClick={() =>
                    toggleBookmark({
                      kind: 'structure',
                      targetId: chosen.id,
                      title: chosen.name,
                      subtitle: canonicalSys?.name.en ?? system?.name ?? 'Anatomy 3D',
                      canonicalSystem: canonicalSys?.id,
                    })
                  }
                >
                  <Bookmark size={15} />
                  {isBookmarked('structure', chosen.id) ? 'Bookmarked' : 'Bookmark'}
                </Button>
                {onOpenRelationships && (
                  <Button
                    variant="ghost"
                    className="utility-action"
                    onClick={() => onOpenRelationships(chosen.id)}
                  >
                    <GitBranch size={15} />
                    Relationships
                  </Button>
                )}
                {onOpenStudyContext && (
                  <Button
                    variant="ghost"
                    className="utility-action"
                    onClick={() =>
                      onOpenStudyContext({
                        conceptId: chosen.id,
                        partId: selected?.id,
                        systemId: canonicalSys?.id,
                        sex: anatomySex,
                        sourceModule: 'explorer',
                      })
                    }
                  >
                    <BookOpen size={15} />
                    Study Workspace
                  </Button>
                )}
              </div>
            )}

            <Button
              data-testid="detail-isolate-btn"
              className={`primary-action ${engine.isolate ? 'active' : ''}`}
              onClick={() =>
                setEngine((st) => toggleIsolateParts(st, st.selected))
              }
            >
              <Focus size={17} />
              {engine.isolate ? 'Restore full model' : 'Isolate structure'}
              <ChevronRight size={16} />
            </Button>

            <Button
              variant="ghost"
              className="secondary-action"
              onClick={() => {
                setEngine((st) => ({
                  ...st,
                  selected: [],
                  isolate: false,
                  ghostSurroundings: false,
                }));
                setDetails(false);
              }}
            >
              Clear selection
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
