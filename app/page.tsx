import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import type { Atlas, SystemId, View } from './anatomy';
import { CANONICAL_SYSTEMS, type CanonicalSystemId } from './anatomy-systems';
import type { AnatomySex } from './atlas-layers';
import SiteHeader, { type AppRoute } from './components/SiteHeader';
import { OfflineIndicator } from './components/PWAInstallControls';
import { FirebaseProvider } from './components/FirebaseContext';
import FirebaseErrorBoundary from './components/FirebaseErrorBoundary';
import { BillingProvider } from './components/BillingContext';
import { StudyProvider, useStudy } from './components/StudyContext';
import type { CurriculumAuthorityId, EducationDomainId } from './education/education-types';
import type { LearningCategoryId } from './learning-data';
import HomePage from './pages/HomePage';
import {
  encodeStudyContextHash,
  parseStudyContextFromHash,
  type StudyContextInput,
} from './study-context-engine';

const ExplorerView = lazy(() => import('./components/ExplorerView'));
const PresentationStudioPage = lazy(() => import('./pages/PresentationStudioPage'));
const UniversalStudyWorkspace = lazy(() => import('./components/UniversalStudyWorkspace'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const AllToolsPage = lazy(() => import('./pages/AllToolsPage'));
const AtlasManagerPage = lazy(() => import('./pages/AtlasManagerPage'));
const ClinicalPage = lazy(() => import('./pages/ClinicalPage'));
const ContactPage = lazy(() => import('./pages/ContactPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const EducatorPage = lazy(() => import('./pages/EducatorPage'));
const FeaturesPage = lazy(() => import('./pages/FeaturesPage'));
const HistologyPage = lazy(() => import('./pages/HistologyPage'));
const LearnPage = lazy(() => import('./pages/LearnPage'));
const PhysiologyPage = lazy(() => import('./pages/PhysiologyPage'));
const PracticalLabPage = lazy(() => import('./pages/PracticalLabPage'));
const PricingPage = lazy(() => import('./pages/PricingPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const QuizPage = lazy(() => import('./pages/QuizPage'));
const RefundPolicyPage = lazy(() => import('./pages/RefundPolicyPage'));
const RelationshipsPage = lazy(() => import('./pages/RelationshipsPage'));
const RevisionPage = lazy(() => import('./pages/RevisionPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const SyllabusNavigatorPage = lazy(() => import('./pages/SyllabusNavigatorPage'));
const SystemsPage = lazy(() => import('./pages/SystemsPage'));
const TermsPage = lazy(() => import('./pages/TermsPage'));
const AcquisitionPage = lazy(() => import('./pages/AcquisitionPage'));

function matchRouteSegment(seg: string): AppRoute | null {
  if (seg === 'study') return 'study';
  if (seg === 'explorer' || seg === '3d') return 'explorer';
  if (seg === 'present' || seg === 'presentation' || seg === 'studio') return 'present';
  if (seg === 'systems' || seg === 'reference') return 'systems';
  if (seg === 'relationships') return 'relationships';
  if (seg === 'learn') return 'learn';
  if (seg === 'practical-lab' || seg === 'lab') return 'practical-lab';
  if (seg === 'dashboard') return 'dashboard';
  if (seg === 'revision' || seg === 'flashcards') return 'revision';
  if (seg === 'bookmarks') return 'bookmarks';
  if (seg === 'physiology') return 'physiology';
  if (seg === 'histology') return 'histology';
  if (seg === 'clinical') return 'clinical';
  if (seg === 'quiz' || seg === 'quizzes') return 'quiz';
  if (seg === 'atlases') return 'atlases';
  if (seg === 'syllabus' || seg === 'syllabi' || seg === 'curricula') return 'syllabus';
  if (seg === 'educator' || seg === 'teacher' || seg === 'professor') return 'educator';
  if (seg === 'search') return 'search';
  if (seg === 'tools' || seg === 'all-tools') return 'tools';
  if (seg === 'about' || seg === 'licenses') return 'about';
  if (seg === 'features') return 'features';
  if (seg === 'pricing' || seg === 'plans') return 'pricing';
  if (seg === 'terms' || seg === 'terms-and-conditions') return 'terms';
  if (seg === 'privacy' || seg === 'privacy-policy') return 'privacy';
  if (seg === 'refunds' || seg === 'refund-policy') return 'refunds';
  if (seg === 'contact' || seg === 'support') return 'contact';
  if (seg === 'acquisition' || seg === 'acquire' || seg === 'buyer-demo') return 'acquisition';
  return null;
}

function parseRouteFromHash(): AppRoute {
  const hashSeg = window.location.hash.replace(/^#\/?/, '').split('?')[0].toLowerCase().trim();
  if (hashSeg) {
    return matchRouteSegment(hashSeg) ?? 'home';
  }
  const pathSeg = window.location.pathname
    .replace(/^\/+|\/+$/g, '')
    .split('/')[0]
    .toLowerCase()
    .trim();
  if (pathSeg) {
    return matchRouteSegment(pathSeg) ?? 'home';
  }
  return 'home';
}

function parseHashParams(): URLSearchParams {
  if (typeof window === 'undefined') return new URLSearchParams();
  const hashQuery = window.location.hash.split('?')[1];
  if (hashQuery) return new URLSearchParams(hashQuery);
  return new URLSearchParams(window.location.search);
}

function parsePresentationIdFromHash(): string | null {
  return parseHashParams().get('id');
}

interface EducatorIntentState {
  sourceKind?: 'domain' | 'framework' | 'custom_syllabus';
  domainId?: EducationDomainId;
  frameworkId?: CurriculumAuthorityId;
  customSyllabusId?: string;
}

function StudySessionTracker({
  route,
  studyInput,
}: {
  route: AppRoute;
  studyInput: StudyContextInput;
}) {
  const { ready, state, recordLastRoute, recordLastStudyContext, dismissOnboarding } = useStudy();

  useEffect(() => {
    if (!ready) return;
    recordLastRoute(route);
  }, [ready, route, recordLastRoute]);

  useEffect(() => {
    if (!ready || route !== 'study') return;
    if (studyInput.conceptId || studyInput.topicId || studyInput.domainId || studyInput.systemId) {
      recordLastStudyContext(studyInput);
    }
  }, [ready, route, studyInput, recordLastStudyContext]);

  useEffect(() => {
    if (!ready || state.onboardingDismissed || typeof window === 'undefined') return;
    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = parseHashParams();
    if (searchParams.get('autostart') === '1' || hashParams.get('autostart') === '1') {
      dismissOnboarding(true);
    }
  }, [ready, state.onboardingDismissed, dismissOnboarding]);

  return null;
}

export default function Home() {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined' ? parseRouteFromHash() : 'home',
  );
  const [presentationIntent, setPresentationIntent] = useState<{ id: string; seq: number } | null>(
    () => {
      const r = typeof window !== 'undefined' ? parseRouteFromHash() : 'home';
      const pid = parsePresentationIdFromHash();
      return r === 'present' && pid ? { id: pid, seq: 1 } : null;
    },
  );
  const [aiDirectorIntent, setAiDirectorIntent] = useState<{
    topic: string;
    autoplay?: boolean;
    record?: boolean;
    seq: number;
  } | null>(null);
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [atlasError, setAtlasError] = useState('');
  const [selectedSystem, setSelectedSystem] = useState<CanonicalSystemId>('cardiovascular');

  const [focusConceptId, setFocusConceptId] = useState<string | null>(null);
  const [focusPartId, setFocusPartId] = useState<string | null>(null);
  const [visibleMeshSystems, setVisibleMeshSystems] = useState<SystemId[] | null>(null);
  const [explorerSexIntent, setExplorerSexIntent] = useState<AnatomySex | null>(null);
  const [explorerViewIntent, setExplorerViewIntent] = useState<View | null>(null);

  const [learnCategoryIntent, setLearnCategoryIntent] = useState<LearningCategoryId | null>(null);
  const [learnDomainIntent, setLearnDomainIntent] = useState<EducationDomainId | null>(null);
  const [learnSystemIntent, setLearnSystemIntent] = useState<CanonicalSystemId | null>(null);
  const [learnTopicIntent, setLearnTopicIntent] = useState<string | null>(null);
  const [learnFrameworkIntent, setLearnFrameworkIntent] = useState<CurriculumAuthorityId | null>(
    null,
  );

  const [searchQueryIntent, setSearchQueryIntent] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    if (parseRouteFromHash() === 'search') return parseHashParams().get('q');
    return null;
  });
  const [syllabusFrameworkIntent, setSyllabusFrameworkIntent] =
    useState<CurriculumAuthorityId | null>(() => {
      if (typeof window === 'undefined') return null;
      if (parseRouteFromHash() === 'syllabus') {
        return (parseHashParams().get('id') as CurriculumAuthorityId | null) ?? null;
      }
      return null;
    });
  const [educatorIntent, setEducatorIntent] = useState<EducatorIntentState>({});

  const [relationshipConceptId, setRelationshipConceptId] = useState<string | null>(null);
  const [referenceConceptId, setReferenceConceptId] = useState<string | null>(null);
  const [flashcardSystemIntent, setFlashcardSystemIntent] = useState<CanonicalSystemId | 'all'>(
    'all',
  );
  const [physiologyIntent, setPhysiologyIntent] = useState<{
    moduleId?: string | null;
    systemId?: CanonicalSystemId | null;
  }>({});
  const [histologyIntent, setHistologyIntent] = useState<{
    entryId?: string | null;
    systemId?: CanonicalSystemId | null;
  }>({});
  const [clinicalIntent, setClinicalIntent] = useState<{
    caseId?: string | null;
    systemId?: CanonicalSystemId | null;
  }>({});
  const [practicalLabSystemIntent, setPracticalLabSystemIntent] =
    useState<CanonicalSystemId | null>(null);
  const [studyInputState, setStudyInputState] = useState<StudyContextInput>(() => {
    if (typeof window === 'undefined') return { conceptId: 'FMA7088', sourceModule: 'study' };
    return parseRouteFromHash() === 'study'
      ? parseStudyContextFromHash(window.location.hash)
      : { conceptId: 'FMA7088', sourceModule: 'study' };
  });
  const [studyReturnRoute, setStudyReturnRoute] = useState<AppRoute | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    fetch('/models/atlas.json', { signal: abort.signal })
      .then((r) => {
        if (!r.ok) throw new Error('The anatomy catalog could not be loaded.');
        return r.json();
      })
      .then((data) => setAtlas(data as Atlas))
      .catch((e) => {
        if (e.name !== 'AbortError') setAtlasError(e.message || 'Failed to load catalog.');
      });
    return () => abort.abort();
  }, []);

  useEffect(() => {
    const syncFromHash = (isHashChange: boolean) => {
      const nextRoute = parseRouteFromHash();
      const params = parseHashParams();
      if (isHashChange) {
        setRoute(nextRoute);
      }

      if (nextRoute === 'present') {
        const pid = params.get('id');
        if (pid) {
          if (isHashChange) {
            setPresentationIntent((prev) => ({ id: pid, seq: (prev?.seq ?? 0) + 1 }));
          }
        } else {
          setPresentationIntent(null);
        }
      } else if (isHashChange) {
        setPresentationIntent(null);
      }

      if (nextRoute === 'search') {
        const q = params.get('q');
        if (q !== null) setSearchQueryIntent(q);
      }

      if (nextRoute === 'syllabus') {
        const fid = params.get('id') as CurriculumAuthorityId | null;
        if (fid) setSyllabusFrameworkIntent(fid);
      }

      if (nextRoute === 'learn') {
        const dom = params.get('domain') as EducationDomainId | null;
        const tp = params.get('topic');
        const sys = params.get('system') as CanonicalSystemId | null;
        const fw = params.get('framework') as CurriculumAuthorityId | null;
        if (dom) {
          setLearnDomainIntent(dom);
          setLearnCategoryIntent(dom === 'human_anatomy' ? 'by-system' : 'curriculum-hub');
        }
        if (tp) setLearnTopicIntent(tp);
        if (sys) setLearnSystemIntent(sys);
        if (fw) setLearnFrameworkIntent(fw);
      }

      if (nextRoute === 'educator') {
        const dom = params.get('domain') as EducationDomainId | null;
        const fw = params.get('framework') as CurriculumAuthorityId | null;
        const custom = params.get('custom');
        if (custom) {
          setEducatorIntent({ sourceKind: 'custom_syllabus', customSyllabusId: custom });
        } else if (fw) {
          setEducatorIntent({ sourceKind: 'framework', frameworkId: fw });
        } else if (dom) {
          setEducatorIntent({ sourceKind: 'domain', domainId: dom });
        }
      }

      if (nextRoute === 'physiology') {
        setPhysiologyIntent({
          moduleId: params.get('module'),
          systemId: params.get('system') as CanonicalSystemId | null,
        });
      }
      if (nextRoute === 'histology') {
        setHistologyIntent({
          entryId: params.get('entry'),
          systemId: params.get('system') as CanonicalSystemId | null,
        });
      }
      if (nextRoute === 'clinical') {
        setClinicalIntent({
          caseId: params.get('case'),
          systemId: params.get('system') as CanonicalSystemId | null,
        });
      }
      if (nextRoute === 'practical-lab') {
        setPracticalLabSystemIntent(params.get('system') as CanonicalSystemId | null);
      }
      if (nextRoute === 'study') {
        setStudyInputState(parseStudyContextFromHash(window.location.hash));
      }

      if (nextRoute === 'explorer') {
        const concept = params.get('concept');
        const part = params.get('part');
        const systemsRaw = params.get('systems');
        const sexRaw = params.get('sex');
        const viewRaw = params.get('view');
        if (concept) setFocusConceptId(concept);
        if (part) setFocusPartId(part);
        if (systemsRaw) {
          const parsedSystems = systemsRaw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean) as SystemId[];
          if (parsedSystems.length > 0) setVisibleMeshSystems(parsedSystems);
        }
        if (sexRaw === 'male' || sexRaw === 'female') {
          setExplorerSexIntent(sexRaw);
        }
        if (
          viewRaw === 'three-quarter' ||
          viewRaw === 'front' ||
          viewRaw === 'back' ||
          viewRaw === 'left' ||
          viewRaw === 'right'
        ) {
          setExplorerViewIntent(viewRaw);
        }
      }
    };

    syncFromHash(false);
    const onHash = () => syncFromHash(true);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
    };
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    const targetHash = next === 'home' ? '#/' : `#/${next}`;
    if (window.location.pathname && window.location.pathname !== '/') {
      window.history.replaceState(null, '', `/${window.location.search || ''}${targetHash}`);
    } else if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setRoute(next);
    if (next !== 'explorer') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        route !== 'explorer' &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target instanceof HTMLSelectElement)
      ) {
        e.preventDefault();
        navigate('search');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [route, navigate]);

  const inspectConceptIn3D = useCallback(
    (conceptId: string) => {
      setFocusPartId(null);
      setVisibleMeshSystems(null);
      setFocusConceptId(conceptId);
      navigate('explorer');
    },
    [navigate],
  );

  const inspectPartIn3D = useCallback(
    (partId: string) => {
      setFocusConceptId(null);
      setVisibleMeshSystems(null);
      setFocusPartId(partId);
      navigate('explorer');
    },
    [navigate],
  );

  const exploreSystemIn3D = useCallback(
    (systemId: CanonicalSystemId) => {
      const sys = CANONICAL_SYSTEMS.find((s) => s.id === systemId);
      setFocusConceptId(null);
      setFocusPartId(null);
      setVisibleMeshSystems(sys ? sys.meshSystems : null);
      setSelectedSystem(systemId);
      navigate('explorer');
    },
    [navigate],
  );

  const clearExternalIntent = useCallback(() => {
    setFocusConceptId(null);
    setFocusPartId(null);
    setVisibleMeshSystems(null);
    setExplorerSexIntent(null);
    setExplorerViewIntent(null);
  }, []);

  const openActivityFromExplorer = useCallback(
    (nextRoute: AppRoute, targetId?: string) => {
      if (nextRoute === 'relationships' && targetId) {
        setRelationshipConceptId(targetId);
        navigate('relationships');
        return;
      }
      if (nextRoute === 'systems' && targetId) {
        setReferenceConceptId(targetId);
        navigate('systems');
        return;
      }
      if (nextRoute === 'present' && targetId) {
        setPresentationIntent((prev) => ({ id: targetId, seq: (prev?.seq ?? 0) + 1 }));
        window.location.hash = `#/present?id=${encodeURIComponent(targetId)}`;
        setRoute('present');
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        return;
      }
      if (nextRoute === 'learn') {
        setLearnDomainIntent('human_anatomy');
        if (targetId) setLearnTopicIntent(targetId);
        navigate('learn');
        return;
      }
      navigate(nextRoute);
    },
    [navigate],
  );

  const openSystemInLearn = useCallback(
    (systemId: CanonicalSystemId, topicId?: string) => {
      setLearnCategoryIntent('by-system');
      setLearnDomainIntent('human_anatomy');
      setLearnSystemIntent(systemId);
      setLearnTopicIntent(topicId ?? null);
      navigate('learn');
    },
    [navigate],
  );

  const openDomainInLearn = useCallback(
    (domainId: EducationDomainId, topicId?: string) => {
      setLearnDomainIntent(domainId);
      setLearnTopicIntent(topicId ?? null);
      setLearnFrameworkIntent(null);
      if (domainId === 'human_anatomy') {
        setLearnCategoryIntent('by-system');
      } else {
        setLearnCategoryIntent('curriculum-hub');
      }
      navigate('learn');
    },
    [navigate],
  );

  const openSearchWithQuery = useCallback((query: string) => {
    const trimmed = query.trim();
    setSearchQueryIntent(trimmed);
    const targetHash = trimmed ? `#/search?q=${encodeURIComponent(trimmed)}` : '#/search';
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setRoute('search');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const openSyllabusNavigator = useCallback((frameworkId?: CurriculumAuthorityId) => {
    setSyllabusFrameworkIntent(frameworkId ?? null);
    const targetHash = frameworkId
      ? `#/syllabus?id=${encodeURIComponent(frameworkId)}`
      : '#/syllabus';
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setRoute('syllabus');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const openEducatorWorkspace = useCallback((intent: EducatorIntentState = {}) => {
    setEducatorIntent(intent);
    const params = new URLSearchParams();
    if (intent.customSyllabusId) params.set('custom', intent.customSyllabusId);
    else if (intent.frameworkId) params.set('framework', intent.frameworkId);
    else if (intent.domainId) params.set('domain', intent.domainId);
    const qs = params.toString();
    const targetHash = qs ? `#/educator?${qs}` : '#/educator';
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setRoute('educator');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const openRelationships = useCallback(
    (conceptId: string) => {
      setRelationshipConceptId(conceptId);
      navigate('relationships');
    },
    [navigate],
  );

  const openReference = useCallback(
    (conceptId: string) => {
      setReferenceConceptId(conceptId);
      navigate('systems');
    },
    [navigate],
  );

  const openFlashcards = useCallback(
    (systemId: CanonicalSystemId) => {
      setFlashcardSystemIntent(systemId);
      navigate('revision');
    },
    [navigate],
  );

  const openPresentation = useCallback((presentationId: string) => {
    setPresentationIntent((prev) => ({ id: presentationId, seq: (prev?.seq ?? 0) + 1 }));
    const targetHash = `#/present?id=${encodeURIComponent(presentationId)}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setRoute('present');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const launchAiPresentationFromExplorer = useCallback(
    (topic: string, options?: { autoplay?: boolean; record?: boolean }) => {
      const clean = topic.trim();
      if (!clean) return;
      setAiDirectorIntent((prev) => ({
        topic: clean,
        autoplay: options?.autoplay ?? true,
        record: options?.record ?? false,
        seq: (prev?.seq ?? 0) + 1,
      }));
      if (window.location.hash !== '#/present') {
        window.location.hash = '#/present';
      }
      setRoute('present');
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    },
    [],
  );

  const openStudyContext = useCallback(
    (input: StudyContextInput, originRoute?: AppRoute) => {
      const rawOrigin = originRoute ?? route;
      const normalizedSource =
        rawOrigin === 'practical-lab' ? 'practical_lab' : rawOrigin;
      const normalized: StudyContextInput = {
        ...input,
        sourceModule: input.sourceModule ?? (normalizedSource as StudyContextInput['sourceModule']),
      };
      if (originRoute && originRoute !== 'study') {
        setStudyReturnRoute(originRoute);
      } else if (route !== 'study') {
        setStudyReturnRoute(route);
      }
      setStudyInputState(normalized);
      const targetHash = encodeStudyContextHash(normalized);
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
      setRoute('study');
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    },
    [route],
  );

  const updateStudyInput = useCallback((next: StudyContextInput) => {
    setStudyInputState(next);
    const targetHash = encodeStudyContextHash(next);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }, []);

  const openUniversalTopic = useCallback(
    (params: {
      route: AppRoute;
      domainId?: EducationDomainId;
      topicId?: string;
      systemId?: string;
      conceptId?: string;
      presentationId?: string;
      frameworkId?: CurriculumAuthorityId;
    }) => {
      if (params.route === 'explorer' && params.conceptId) {
        inspectConceptIn3D(params.conceptId);
        return;
      }
      if (params.route === 'present' && params.presentationId) {
        openPresentation(params.presentationId);
        return;
      }
      if (params.route === 'syllabus') {
        openSyllabusNavigator(params.frameworkId);
        return;
      }
      if (params.route === 'educator') {
        openEducatorWorkspace({
          sourceKind: 'domain',
          domainId: params.domainId ?? 'human_anatomy',
        });
        return;
      }
      if (params.route === 'learn') {
        if (params.domainId && params.domainId !== 'human_anatomy') {
          setLearnCategoryIntent('curriculum-hub');
          setLearnDomainIntent(params.domainId);
          setLearnTopicIntent(params.topicId ?? null);
          setLearnSystemIntent(null);
        } else if (params.systemId) {
          setLearnCategoryIntent('by-system');
          setLearnDomainIntent('human_anatomy');
          setLearnSystemIntent(params.systemId as CanonicalSystemId);
          setLearnTopicIntent(params.topicId ?? null);
        } else {
          setLearnCategoryIntent('curriculum-hub');
          setLearnDomainIntent(params.domainId ?? null);
          setLearnTopicIntent(params.topicId ?? null);
        }
        navigate('learn');
        return;
      }
      if (params.route === 'physiology') {
        setPhysiologyIntent({
          moduleId: params.topicId ?? null,
          systemId: (params.systemId as CanonicalSystemId | undefined) ?? null,
        });
        navigate('physiology');
        return;
      }
      if (params.route === 'histology') {
        setHistologyIntent({
          entryId: params.topicId ?? null,
          systemId: (params.systemId as CanonicalSystemId | undefined) ?? null,
        });
        navigate('histology');
        return;
      }
      if (params.route === 'clinical') {
        setClinicalIntent({
          caseId: params.topicId ?? null,
          systemId: (params.systemId as CanonicalSystemId | undefined) ?? null,
        });
        navigate('clinical');
        return;
      }
      if (params.route === 'practical-lab') {
        setPracticalLabSystemIntent((params.systemId as CanonicalSystemId | undefined) ?? null);
        navigate('practical-lab');
        return;
      }
      navigate(params.route);
    },
    [inspectConceptIn3D, navigate, openEducatorWorkspace, openPresentation, openSyllabusNavigator],
  );

  return (
    <FirebaseErrorBoundary>
      <StudyProvider>
        <FirebaseProvider>
          <BillingProvider>
            <StudySessionTracker route={route} studyInput={studyInputState} />
            <div className={`a360-shell ${route === 'explorer' ? 'is-explorer' : ''}`}>
            <SiteHeader
              route={route}
              onNavigate={navigate}
              onOpenSearch={() => openSearchWithQuery('')}
            />

            <OfflineIndicator />

            <main className="a360-main">
              {route === 'home' && (
                <HomePage
                  atlas={atlas}
                  onExplore={() => navigate('explorer')}
                  onNavigate={navigate}
                  onInspectConcept={inspectConceptIn3D}
                  onExploreSystem={exploreSystemIn3D}
                  onOpenSearchWithQuery={openSearchWithQuery}
                  onOpenDomain={(domainId) => openDomainInLearn(domainId)}
                  onOpenSyllabusFramework={(fwId) => openSyllabusNavigator(fwId)}
                  onOpenEducatorDomain={(domainId) =>
                    openEducatorWorkspace({ sourceKind: 'domain', domainId })
                  }
                  onOpenStudyContext={(input) => openStudyContext(input, 'home')}
                />
              )}

              <Suspense
                fallback={
                  route !== 'home' && route !== 'explorer' && route !== 'present' ? (
                    <div className="a360-explorer-fallback" role="status">
                      <strong>Loading workspace…</strong>
                      <span>Preparing curriculum and tools</span>
                    </div>
                  ) : null
                }
              >

              {route === 'study' && (
                <UniversalStudyWorkspace
                  atlas={atlas}
                  atlasError={atlasError}
                  studyInput={studyInputState}
                  returnLabel={
                    studyReturnRoute
                      ? studyReturnRoute.charAt(0).toUpperCase() + studyReturnRoute.slice(1)
                      : null
                  }
                  onReturnOrigin={
                    studyReturnRoute ? () => navigate(studyReturnRoute) : undefined
                  }
                  onChangeStudyInput={updateStudyInput}
                  onInspectInFullExplorer={inspectConceptIn3D}
                  onOpenRelationships={openRelationships}
                  onOpenPhysiology={(moduleId, systemId) => {
                    setPhysiologyIntent({ moduleId, systemId });
                    navigate('physiology');
                  }}
                  onOpenClinical={(caseId, systemId) => {
                    setClinicalIntent({ caseId, systemId });
                    navigate('clinical');
                  }}
                  onOpenHistology={(entryId, systemId) => {
                    setHistologyIntent({ entryId, systemId });
                    navigate('histology');
                  }}
                  onOpenPresentation={openPresentation}
                  onOpenSystemLesson={openSystemInLearn}
                />
              )}

              {route === 'syllabus' && (
                <SyllabusNavigatorPage
                  initialFrameworkId={syllabusFrameworkIntent}
                  onNavigate={navigate}
                  onOpenTopic={openUniversalTopic}
                  onOpenEducatorForFramework={(fwId) =>
                    openEducatorWorkspace({ sourceKind: 'framework', frameworkId: fwId })
                  }
                  onOpenEducatorForCustomSyllabus={(customId) =>
                    openEducatorWorkspace({ sourceKind: 'custom_syllabus', customSyllabusId: customId })
                  }
                />
              )}

              {route === 'educator' && (
                <EducatorPage
                  initialSourceKind={educatorIntent.sourceKind}
                  initialDomainId={educatorIntent.domainId}
                  initialFrameworkId={educatorIntent.frameworkId}
                  initialCustomSyllabusId={educatorIntent.customSyllabusId}
                  onNavigate={navigate}
                  onOpenTopic={openUniversalTopic}
                />
              )}

              {route === 'systems' && (
                <SystemsPage
                  atlas={atlas}
                  selectedSystem={selectedSystem}
                  initialConceptId={referenceConceptId}
                  onSelectSystem={setSelectedSystem}
                  onExploreSystem={exploreSystemIn3D}
                  onInspectPart={inspectPartIn3D}
                  onInspectConcept={inspectConceptIn3D}
                  onOpenRelationships={openRelationships}
                  onOpenLearnSystem={openSystemInLearn}
                  onOpenFlashcards={openFlashcards}
                  onOpenPracticalLab={() => navigate('practical-lab')}
                  onOpenStudyContext={(input) => openStudyContext(input, 'systems')}
                />
              )}

              {route === 'relationships' && (
                <RelationshipsPage
                  atlas={atlas}
                  initialConceptId={relationshipConceptId}
                  onInspectConcept={inspectConceptIn3D}
                  onOpenLearnSystem={openSystemInLearn}
                  onOpenReference={openReference}
                  onOpenStudyContext={(input) => openStudyContext(input, 'relationships')}
                />
              )}

              {route === 'learn' && (
                <LearnPage
                  atlas={atlas}
                  atlasError={atlasError}
                  initialCategory={learnCategoryIntent}
                  initialDomainId={learnDomainIntent}
                  initialSystemId={learnSystemIntent}
                  initialTopicId={learnTopicIntent}
                  initialFrameworkId={learnFrameworkIntent}
                  onInspectConcept={inspectConceptIn3D}
                  onNavigate={navigate}
                  onOpenPresentation={openPresentation}
                  onOpenEducatorWorkspace={(domainId) =>
                    openEducatorWorkspace({
                      sourceKind: 'domain',
                      domainId: domainId ?? 'human_anatomy',
                    })
                  }
                  onOpenStudyContext={(input) => openStudyContext(input, 'learn')}
                />
              )}

              {route === 'search' && (
                <SearchPage
                  atlas={atlas}
                  initialQuery={searchQueryIntent}
                  onInspectConcept={inspectConceptIn3D}
                  onInspectPart={inspectPartIn3D}
                  onOpenRelationships={openRelationships}
                  onOpenLearnSystem={openSystemInLearn}
                  onOpenFlashcards={openFlashcards}
                  onOpenPracticalLab={() => navigate('practical-lab')}
                  onOpenTopic={openUniversalTopic}
                  onOpenSyllabus={openSyllabusNavigator}
                  onOpenEducator={(domainId) =>
                    openEducatorWorkspace({
                      sourceKind: 'domain',
                      domainId: domainId ?? 'human_anatomy',
                    })
                  }
                  onOpenPresentation={openPresentation}
                  onOpenStudyContext={(input) => openStudyContext(input, 'search')}
                />
              )}

              {route === 'quiz' && (
                <QuizPage
                  atlas={atlas}
                  onInspectConcept={inspectConceptIn3D}
                  onOpenStudyContext={(input) => openStudyContext(input, 'quiz')}
                />
              )}

              {route === 'practical-lab' && (
                <PracticalLabPage
                  atlas={atlas}
                  atlasError={atlasError}
                  initialSystemId={practicalLabSystemIntent}
                  onInspectConcept={inspectConceptIn3D}
                  onOpenLearnSystem={openSystemInLearn}
                  onOpenStudyContext={(input) => openStudyContext(input, 'practical-lab')}
                />
              )}

              {route === 'dashboard' && (
                <DashboardPage
                  atlas={atlas}
                  onNavigate={navigate}
                  onInspectConcept={inspectConceptIn3D}
                  onOpenLearnSystem={openSystemInLearn}
                  onOpenStudyContext={(input) => openStudyContext(input, 'dashboard')}
                />
              )}

              {(route === 'revision' || route === 'bookmarks') && (
                <RevisionPage
                  key={route}
                  atlas={atlas}
                  initialTab={route === 'bookmarks' ? 'bookmarks' : 'flashcards'}
                  initialSystem={flashcardSystemIntent}
                  onInspectConcept={inspectConceptIn3D}
                  onOpenLearnSystem={openSystemInLearn}
                  onOpenPracticalLab={() => navigate('practical-lab')}
                  onOpenReference={openReference}
                  onOpenStudyContext={(input) => openStudyContext(input, route)}
                />
              )}

              {route === 'physiology' && (
                <PhysiologyPage
                  initialModuleId={physiologyIntent.moduleId}
                  initialSystemId={physiologyIntent.systemId}
                  onInspectConcept={inspectConceptIn3D}
                  onOpenLearnSystem={openSystemInLearn}
                  onOpenStudyContext={(input) => openStudyContext(input, 'physiology')}
                />
              )}

              {route === 'histology' && (
                <HistologyPage
                  initialEntryId={histologyIntent.entryId ?? undefined}
                  initialSystemId={histologyIntent.systemId ?? undefined}
                  onInspectConcept={inspectConceptIn3D}
                  onOpenLearnSystem={openSystemInLearn}
                  onOpenStudyContext={(input) => openStudyContext(input, 'histology')}
                />
              )}

              {route === 'clinical' && (
                <ClinicalPage
                  initialCaseId={clinicalIntent.caseId}
                  initialSystemId={clinicalIntent.systemId}
                  onInspectConcept={inspectConceptIn3D}
                  onOpenLearnSystem={openSystemInLearn}
                  onOpenPresentation={openPresentation}
                  onOpenStudyContext={(input) => openStudyContext(input, 'clinical')}
                />
              )}

              {route === 'atlases' && <AtlasManagerPage />}

              {route === 'tools' && <AllToolsPage onNavigate={navigate} />}

              {route === 'about' && (
                <AboutPage onExplore={() => navigate('explorer')} onNavigate={navigate} />
              )}

              {route === 'features' && <FeaturesPage onNavigate={navigate} />}

              {route === 'pricing' && <PricingPage onNavigate={navigate} />}

              {route === 'terms' && <TermsPage onNavigate={navigate} />}

              {route === 'privacy' && <PrivacyPage onNavigate={navigate} />}

              {route === 'refunds' && <RefundPolicyPage onNavigate={navigate} />}

              {route === 'contact' && <ContactPage onNavigate={navigate} />}

              {route === 'acquisition' && <AcquisitionPage onNavigate={navigate} />}

              {route === 'present' && (
                <Suspense
                  fallback={
                    <div className="a360-explorer-fallback" role="status">
                      <strong>Loading Guided 3D Presentation Studio…</strong>
                      <span>Initializing shared 3D anatomy viewport</span>
                    </div>
                  }
                >
                  <PresentationStudioPage
                    atlas={atlas}
                    atlasError={atlasError}
                    initialPresentationIntent={presentationIntent}
                    initialAiDirectorIntent={aiDirectorIntent}
                    onInspectConcept={inspectConceptIn3D}
                    onOpenClinical={() => navigate('clinical')}
                    onOpenStudyContext={(input) => openStudyContext(input, 'present')}
                  />
                </Suspense>
              )}

              {route === 'explorer' && (
                <Suspense
                  fallback={
                    <div className="a360-explorer-fallback" role="status">
                      <strong>Loading 3D Anatomy Engine…</strong>
                      <span>Initializing WebGL viewport</span>
                    </div>
                  }
                >
                  <ExplorerView
                    atlas={atlas}
                    atlasError={atlasError}
                    initialFocusConceptId={focusConceptId}
                    initialFocusPartId={focusPartId}
                    initialVisibleSystems={visibleMeshSystems}
                    initialSex={explorerSexIntent}
                    initialView={explorerViewIntent}
                    onClearExternalIntent={clearExternalIntent}
                    onOpenFullSearch={() => navigate('search')}
                    onOpenRelationships={openRelationships}
                    onOpenActivity={openActivityFromExplorer}
                    onLaunchAiPresentation={launchAiPresentationFromExplorer}
                    onOpenStudyContext={(input) => openStudyContext(input, 'explorer')}
                  />
                </Suspense>
              )}
              </Suspense>
            </main>
            </div>
          </BillingProvider>
        </FirebaseProvider>
      </StudyProvider>
    </FirebaseErrorBoundary>
  );
}
