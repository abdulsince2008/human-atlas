import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowRight,
  Box,
  Compass,
  FileText,
  GitBranch,
  Globe2,
  GraduationCap,
  HelpCircle,
  Layers3,
  LayoutGrid,
  Microscope,
  Play,
  Presentation,
  Search,
  SlidersHorizontal,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react';
import { CURATED_DEMO_VISUAL_LESSONS } from '../ai/visual-diagram';
import type { Atlas } from '../anatomy';
import { CANONICAL_SYSTEMS, type CanonicalSystemId } from '../anatomy-systems';
import AiVisualBoard from '../components/AiVisualBoard';
import OnboardingExperience from '../components/OnboardingExperience';
import SiteFooter from '../components/SiteFooter';
import type { AppRoute } from '../components/SiteHeader';
import SpeakGuidanceButton from '../components/SpeakGuidanceButton';
import { useStudy } from '../components/StudyContext';
import { CURRICULUM_FRAMEWORKS, EDUCATION_TRACKS } from '../education/education-curricula';
import type { CurriculumAuthorityId, EducationDomainId } from '../education/education-types';
import { computeRegistryMetrics, REGISTRY_SUBJECTS } from '../registry/knowledge-registry';
import type { RegistrySubjectNode } from '../registry/registry-types';
import { ANATOMY_FLASHCARDS, isCardDue } from '../spaced-repetition';
import type { StudyContextInput } from '../study-context-engine';

interface Props {
  atlas: Atlas | null;
  onExplore: () => void;
  onNavigate: (route: AppRoute) => void;
  onInspectConcept: (conceptId: string) => void;
  onExploreSystem: (systemId: CanonicalSystemId) => void;
  onOpenSearchWithQuery?: (query: string) => void;
  onOpenDomain?: (domainId: EducationDomainId) => void;
  onOpenSyllabusFramework?: (frameworkId: CurriculumAuthorityId) => void;
  onOpenEducatorDomain?: (domainId: EducationDomainId) => void;
  onOpenStudyContext?: (input: StudyContextInput) => void;
}

type ShowcaseTab = 'dissection' | 'ai_teacher' | 'educator';
type DirectoryTab = 'systems' | 'subjects' | 'labs';
type DomainGroupFilter = 'all' | RegistrySubjectNode['group'];

const FEATURED_STRUCTURES = [
  { conceptId: 'FMA7088', name: 'Heart', subtitle: '4-chamber pump' },
  { conceptId: 'FMA50801', name: 'Brain', subtitle: 'Cortex & tracts' },
  { conceptId: 'FMA7309', name: 'Right lung', subtitle: 'Gas exchange' },
  { conceptId: 'FMA7197', name: 'Liver', subtitle: 'Metabolic hub' },
  { conceptId: 'FMA7203', name: 'Kidney', subtitle: 'Renal cortex' },
  { conceptId: 'FMA9611', name: 'Femur', subtitle: 'Long bone' },
];

const DOMAIN_GROUPS: { id: DomainGroupFilter; label: string }[] = [
  { id: 'all', label: 'All 16 Subjects' },
  { id: 'foundational_biosciences', label: 'Foundational Biosciences' },
  { id: 'organ_systems_and_function', label: 'Organ Systems & Function' },
  { id: 'disease_and_therapeutics', label: 'Disease & Therapeutics' },
  { id: 'clinical_and_practice', label: 'Clinical & Practice' },
];

const TRACK_SHORT_MAP = new Map(EDUCATION_TRACKS.map((t) => [t.id, t.shortLabel]));
const TRACK_LABEL_MAP = new Map(EDUCATION_TRACKS.map((t) => [t.id, t.label]));

export default function HomePage({
  atlas,
  onExplore,
  onNavigate,
  onInspectConcept,
  onExploreSystem,
  onOpenSearchWithQuery,
  onOpenDomain,
  onOpenSyllabusFramework,
  onOpenEducatorDomain,
  onOpenStudyContext,
}: Props) {
  const {
    state,
    revisionQueue,
    setExperienceDepth,
  } = useStudy();

  const [heroSearch, setHeroSearch] = useState('');
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTab>('dissection');
  const [directoryTab, setDirectoryTab] = useState<DirectoryTab>('systems');
  const [groupFilter, setGroupFilter] = useState<DomainGroupFilter>('all');
  const [trackModalOpen, setTrackModalOpen] = useState(false);
  const [imgErrorMap, setImgErrorMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!trackModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTrackModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [trackModalOpen]);

  const metrics = useMemo(() => computeRegistryMetrics(atlas), [atlas]);

  const partCountsByMesh = useMemo(() => {
    const map = new Map<string, number>();
    if (atlas) {
      for (const p of atlas.parts) {
        map.set(p.system, (map.get(p.system) ?? 0) + 1);
      }
    }
    return map;
  }, [atlas]);

  const visibleSubjects = useMemo(
    () =>
      groupFilter === 'all'
        ? REGISTRY_SUBJECTS
        : REGISTRY_SUBJECTS.filter((s) => s.group === groupFilter),
    [groupFilter],
  );

  const dueCardsCount = useMemo(() => {
    const now = Date.now();
    return ANATOMY_FLASHCARDS.filter((c) => isCardDue(state.flashcardReviews[c.id], now)).length;
  }, [state.flashcardReviews]);

  const weakCount = Object.keys(state.weakConcepts).length;
  const hasSavedHistory =
    Boolean(state.lastStudyContext) ||
    state.completedTopicIds.length > 0 ||
    state.quizProgress.answeredIds.length > 0 ||
    state.practicalAttempts.length > 0 ||
    Object.keys(state.flashcardReviews).length > 0 ||
    state.customSyllabi.length > 0;

  const pathwaySummaryLabel = useMemo(() => {
    if (state.audienceRole === 'teaching') {
      return 'Teaching Track · Educator Tools';
    }
    if (state.audienceRole === 'learning') {
      const trackName =
        (state.educationTrackId && TRACK_LABEL_MAP.get(state.educationTrackId)) ||
        state.profile.track;
      return `Learning Track · ${trackName}`;
    }
    if (state.trackSelected) {
      return `Track · ${state.profile.track}`;
    }
    return 'Open Exploration · Change track anytime';
  }, [state.audienceRole, state.educationTrackId, state.profile.track, state.trackSelected]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (onOpenSearchWithQuery) {
      onOpenSearchWithQuery(heroSearch.trim());
    } else {
      onNavigate('search');
    }
  };

  const launchStartLearning = () => {
    if (state.audienceRole === 'teaching') {
      onNavigate('educator');
      return;
    }
    if (onOpenStudyContext) {
      onOpenStudyContext(
        state.lastStudyContext ?? {
          conceptId: 'FMA7088',
          topicId: 'topic-cardio-heart-chambers',
          systemId: 'cardiovascular',
          domainId: 'human_anatomy',
          sourceModule: 'home',
        },
      );
      return;
    }
    onNavigate('learn');
  };

  const handleVisualNodeFocus = (query: string) => {
    if (/^FMA\d+$/i.test(query.trim())) {
      onInspectConcept(query.trim());
      return;
    }
    if (onOpenSearchWithQuery) {
      onOpenSearchWithQuery(query);
      return;
    }
    onExplore();
  };

  const heroVoiceSummary =
    state.audienceRole === 'teaching'
      ? 'Welcome to Alphatomy Educator Mode. Present synchronized 3D lectures with visual flowcharts, align subjects to your syllabus, and export handouts.'
      : 'Welcome to Alphatomy. Dissect over 2,300 3D anatomical structures, learn through AI-generated visual flowcharts and microscopy plates, and practice timed spotter exams with zero login required.';

  const heroDemoSpec = CURATED_DEMO_VISUAL_LESSONS[0].spec;

  return (
    <div className="a360-page" data-testid="saas-home-page">
      {/* SECTION 1 — Conversion-Focused SaaS Hero */}
      <section
        className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10"
        aria-label="Alphatomy interactive 3D anatomy platform"
      >
        <div className="flex flex-col justify-center lg:col-span-6">
          <p className="a360-kicker">
            3D Human Anatomy · AI Visual Tutor · OSPE Exam Lab
          </p>
          <h1 className="text-balance text-[2.2rem] font-bold leading-[1.08] tracking-[-0.03em] text-slate-900 sm:text-[2.7rem] lg:text-[3.05rem]">
            {state.audienceRole === 'teaching'
              ? 'Teach human body sciences with live 3D & visual flows.'
              : 'Master human anatomy in 3D—with AI visual diagrams.'}
          </h1>
          <p className="mt-4 max-w-xl text-[15.5px] leading-relaxed text-slate-600">
            Dissect {metrics.atlasMeshesCount.toLocaleString()}+ Male and Female body parts, trace
            clinical cascades with synchronized 3D flowcharts and microscopy plates, and drill
            timed OSPE spotter exams—free in your browser with no sign-up required.
          </p>

          {/* Primary Decision Block — single clear primary action */}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="a360-btn-primary"
              onClick={onExplore}
              data-testid="hero-launch-explorer-btn"
            >
              <Box size={16} aria-hidden="true" />
              <span>Launch 3D Explorer</span>
            </button>
            <button
              type="button"
              className="a360-btn-secondary"
              onClick={
                hasSavedHistory
                  ? launchStartLearning
                  : () => onNavigate('practical-lab')
              }
              data-testid="hero-secondary-cta-btn"
            >
              {hasSavedHistory ? (
                <>
                  <Play size={15} aria-hidden="true" />
                  <span>Continue Study Plan</span>
                </>
              ) : (
                <>
                  <HelpCircle size={15} aria-hidden="true" />
                  <span>Start 60s OSPE Spotter</span>
                </>
              )}
            </button>
            <SpeakGuidanceButton text={heroVoiceSummary} label="Listen" stopLabel="Stop" />
          </div>

          {/* Global Hero Search */}
          <form onSubmit={handleSearchSubmit} className="mt-6 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex flex-1 items-center">
              <Search
                size={16}
                className="pointer-events-none absolute left-3.5 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={heroSearch}
                onChange={(e) => setHeroSearch(e.target.value)}
                placeholder="Search any organ, topic, or syllabus (e.g., Heart, Brachial Plexus)…"
                aria-label="Search any anatomical structure, topic, or syllabus"
                className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-900 px-4 text-sm font-medium text-white transition hover:bg-slate-800"
            >
              <span>Search</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </form>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            <span>Jump to:</span>
            {['Heart', 'Brain', 'Kidney', 'Pharmacology', 'Acid-Base'].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() =>
                  onOpenSearchWithQuery ? onOpenSearchWithQuery(q) : onNavigate('search')
                }
                className="font-medium text-teal-800 hover:underline"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Quiet Inline Personalization Strip (non-blocking) */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-semibold text-slate-800">{pathwaySummaryLabel}</strong>
              <span aria-hidden="true">·</span>
              <span>
                {state.experienceDepth === 'guided' ? 'Guided depth' : 'Full medical depth'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
                role="group"
                aria-label="Explanation depth"
              >
                <button
                  type="button"
                  onClick={() => setExperienceDepth('guided')}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    state.experienceDepth === 'guided'
                      ? 'bg-teal-800 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Guided
                </button>
                <button
                  type="button"
                  onClick={() => setExperienceDepth('full')}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    state.experienceDepth === 'full'
                      ? 'bg-teal-800 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Full
                </button>
              </div>
              <button
                type="button"
                onClick={() => setTrackModalOpen(true)}
                data-testid="open-personalize-track-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 transition hover:border-teal-700 hover:text-teal-900"
              >
                <SlidersHorizontal size={12} aria-hidden="true" />
                <span>Personalize Track</span>
              </button>
            </div>
          </div>
        </div>

        {/* Dominant Interactive Product Stage */}
        <div
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-6"
          data-testid="hero-product-stage"
        >
          <div
            className="flex items-center border-b border-slate-200 bg-slate-50 px-3 py-2.5"
            role="tablist"
            aria-label="Interactive platform preview"
          >
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'dissection', label: '3D Dissection', icon: Box },
                  { id: 'ai_teacher', label: 'AI Visual Teacher', icon: Sparkles },
                  { id: 'educator', label: 'Educator & Labs', icon: Presentation },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = showcaseTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setShowcaseTab(tab.id)}
                    data-testid={`hero-tab-${tab.id}`}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-teal-800 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    <Icon size={13} aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {showcaseTab === 'dissection' && (
            <div>
              <div className="aspect-[16/10] w-full overflow-hidden border-b border-slate-200 bg-slate-900">
                {!imgErrorMap['explorer'] ? (
                  <img
                    src="/assets/screenshots/explorer-preview.png"
                    alt="Alphatomy 3D Human Body Explorer showing interactive WebGL organ dissection and anatomical inspector"
                    referrerPolicy="no-referrer"
                    onError={() => setImgErrorMap((prev) => ({ ...prev, explorer: true }))}
                    className="h-full w-full object-cover object-top"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-slate-300">
                    Interactive 3D Anatomy Atlas · Male &amp; Female Models
                  </div>
                )}
              </div>
              <div className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-800">
                    Quick-inspect any organ directly in 3D
                  </p>
                  <button
                    type="button"
                    onClick={onExplore}
                    className="text-xs font-semibold text-teal-800 hover:underline"
                  >
                    Open full viewer →
                  </button>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {FEATURED_STRUCTURES.map((item) => (
                    <button
                      key={item.conceptId}
                      type="button"
                      onClick={() => onInspectConcept(item.conceptId)}
                      className="flex flex-col rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-left transition hover:border-teal-700 hover:bg-white"
                    >
                      <strong className="text-xs font-semibold text-slate-900">{item.name}</strong>
                      <span className="text-[11px] text-slate-500">{item.subtitle}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {showcaseTab === 'ai_teacher' && (
            <div className="flex flex-col">
              <div className="max-h-[410px] overflow-y-auto p-3.5">
                <AiVisualBoard
                  spec={heroDemoSpec}
                  compact
                  onFocusConceptQuery={handleVisualNodeFocus}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5">
                <span className="text-xs text-slate-600">
                  Interactive flow nodes open FMA structures directly in 3D
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('present')}
                  className="text-xs font-semibold text-teal-800 hover:underline"
                >
                  Open 3D Presentation Studio →
                </button>
              </div>
            </div>
          )}

          {showcaseTab === 'educator' && (
            <div>
              <div className="aspect-[16/10] w-full overflow-hidden border-b border-slate-200 bg-slate-900">
                {!imgErrorMap['educator'] ? (
                  <img
                    src="/assets/screenshots/educator-workspace-preview.png"
                    alt="Alphatomy Educator Workspace with syllabus sequencer and 3D lecture studio exports"
                    referrerPolicy="no-referrer"
                    onError={() => setImgErrorMap((prev) => ({ ...prev, educator: true }))}
                    className="h-full w-full object-cover object-top"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-slate-300">
                    Educator Lecture Studio &amp; Syllabus Exports
                  </div>
                )}
              </div>
              <div className="p-4">
                <p className="text-xs leading-relaxed text-slate-600">
                  Sequence chapters across {metrics.subjectsCount} biomedical subjects, run live 3D
                  lecture flows with speaker teleprompters, or earn 20%–30% recurring commissions
                  via the Teacher Referral Program.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="a360-btn-primary"
                    onClick={() => onNavigate('educator')}
                  >
                    <GraduationCap size={15} aria-hidden="true" />
                    <span>Open Educator Workspace</span>
                  </button>
                  <button
                    type="button"
                    className="a360-btn-secondary"
                    onClick={() => onNavigate('present')}
                  >
                    <Play size={14} aria-hidden="true" />
                    <span>3D Presentation Studio</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2 — Tabular Proof Metrics Strip */}
      <section
        className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0"
        aria-label="Verified dataset and curriculum metrics"
      >
        <div className="p-5">
          <strong className="block font-mono text-2xl font-bold tabular-nums text-slate-900">
            {metrics.atlasMeshesCount.toLocaleString()}
          </strong>
          <span className="mt-1 block text-xs text-slate-600">
            Selectable 3D Parts (2,301 Male / 2,328 Female)
          </span>
        </div>
        <div className="p-5">
          <strong className="block font-mono text-2xl font-bold tabular-nums text-slate-900">
            {metrics.atlasConceptsCount.toLocaleString()}
          </strong>
          <span className="mt-1 block text-xs text-slate-600">
            Named FMA Anatomical Concepts
          </span>
        </div>
        <div className="p-5">
          <strong className="block font-mono text-2xl font-bold tabular-nums text-slate-900">
            {metrics.subjectsCount} · {metrics.topicsCount}
          </strong>
          <span className="mt-1 block text-xs text-slate-600">
            Biomedical Subjects &amp; Guided Topics
          </span>
        </div>
        <div className="p-5">
          <strong className="block font-mono text-2xl font-bold tabular-nums text-slate-900">
            {metrics.curriculumFrameworksCount} · {metrics.totalAssessmentQuestionsCount}
          </strong>
          <span className="mt-1 block text-xs text-slate-600">
            Global Curricula &amp; Practice Questions
          </span>
        </div>
      </section>

      {/* SECTION 3 — Compact Study Continuity / Quick Start Strip */}
      <section
        className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 md:flex-row md:items-center"
        aria-labelledby="section-continue"
      >
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-800">
            {hasSavedHistory ? 'Pick Up Where You Left Off' : 'Recommended First Lesson'}
          </p>
          <h2 id="section-continue" className="mt-0.5 text-base font-bold text-slate-900">
            {hasSavedHistory
              ? 'Continue Your Personal Study Plan'
              : 'New Here? Inspect the Heart & Coronary Perfusion in 3D'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            {hasSavedHistory
              ? `${state.completedTopicIds.length} topics completed · ${dueCardsCount} flashcards ready · ${weakCount} weak spotter ${weakCount === 1 ? 'area' : 'areas'} · ${state.customSyllabi.length} custom ${state.customSyllabi.length === 1 ? 'syllabus' : 'syllabi'}`
              : 'Open side-by-side plain-language and clinical notes next to the live interactive 3D heart.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" className="a360-btn-primary" onClick={launchStartLearning}>
            <Play size={14} aria-hidden="true" />
            <span>{hasSavedHistory ? 'Resume Study Workspace' : 'Start Guided Heart Lesson'}</span>
          </button>
          {hasSavedHistory ? (
            <>
              <button
                type="button"
                className="a360-btn-secondary"
                onClick={() => onNavigate('revision')}
              >
                Review ({revisionQueue.length})
              </button>
              <button
                type="button"
                className="a360-btn-secondary"
                onClick={() => onNavigate('dashboard')}
              >
                Progress
              </button>
            </>
          ) : (
            <button
              type="button"
              className="a360-btn-secondary"
              onClick={() => onNavigate('study')}
            >
              Open Study Workspace
            </button>
          )}
        </div>
      </section>

      {/* SECTION 4 — Asymmetric Bento Capabilities */}
      <section className="space-y-4" aria-labelledby="section-how-it-works">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <p className="a360-kicker">Workflow Architecture</p>
            <h2 id="section-how-it-works" className="text-2xl font-bold tracking-tight text-slate-900">
              Built as an interactive teaching engine, not a static textbook
            </h2>
          </div>
          <button type="button" className="a360-text-link" onClick={() => onNavigate('tools')}>
            <span>Browse All 21 Tools</span>
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          {/* Marquee Bento Card */}
          <article className="flex flex-col justify-between gap-5 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800">
                <Sparkles size={14} aria-hidden="true" />
                <span>AI Visual Director &amp; Synchronized 3D</span>
              </div>
              <h3 className="mt-2 text-lg font-bold text-slate-900">
                Ask any clinical question or build an animated 3D lecture in seconds
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Alphatomy pairs live 3D camera highlighting with structured pathway diagrams,
                differential comparison tables, bundled histology micrographs &amp; radiology plates,
                and instant recall checks inside both the 3D Explorer and Presentation Studio.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                className="a360-btn-primary"
                onClick={() => onNavigate('present')}
              >
                <Presentation size={15} aria-hidden="true" />
                <span>Open 3D Presentation Studio</span>
              </button>
              <button
                type="button"
                className="a360-btn-secondary"
                onClick={() => onInspectConcept('FMA7088')}
              >
                <Compass size={15} aria-hidden="true" />
                <span>Open 3D + AI Guide</span>
              </button>
            </div>
          </article>

          {/* OSPE Practical Card */}
          <article className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800">
                <HelpCircle size={14} aria-hidden="true" />
                <span>Timed OSPE &amp; Spotter Lab</span>
              </div>
              <h3 className="mt-2 text-base font-bold text-slate-900">
                Pin organs in 3D &amp; track weak spots
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Identify real structures under countdown pressure, auto-queue missed concepts into
                spaced flashcards, and test {metrics.totalAssessmentQuestionsCount} peer-reviewed
                questions.
              </p>
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 pt-3">
              <button
                type="button"
                className="a360-card-btn"
                onClick={() => onNavigate('practical-lab')}
              >
                Open Spotter Lab
              </button>
              <button
                type="button"
                className="a360-card-link"
                onClick={() => onNavigate('quiz')}
              >
                MCQs
              </button>
            </div>
          </article>

          {/* Private Syllabus Matcher Card */}
          <article className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800">
                <Globe2 size={14} aria-hidden="true" />
                <span>Private Syllabus Matcher</span>
              </div>
              <h3 className="mt-2 text-base font-bold text-slate-900">
                Paste any school or MBBS syllabus
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Upload a <code>.txt</code>/<code>.md</code>/<code>.csv</code> outline privately in
                your browser or browse {metrics.curriculumFrameworksCount} frameworks from Grade 6
                through MBBS/MD.
              </p>
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 pt-3">
              <button
                type="button"
                className="a360-card-btn"
                onClick={() => onNavigate('syllabus')}
              >
                Match Syllabus
              </button>
              <button
                type="button"
                className="a360-card-link"
                onClick={() => onNavigate('educator')}
              >
                Educator Export
              </button>
            </div>
          </article>
        </div>
      </section>

      {/* SECTION 5 — Unified Directory Switcher (Eliminates 60-card sprawl) */}
      <section className="space-y-4" aria-labelledby="section-directory">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
          <div>
            <p className="a360-kicker">Complete Biomedical Atlas</p>
            <h2 id="section-directory" className="text-2xl font-bold tracking-tight text-slate-900">
              Browse by System, Subject, or Specialist Lab
            </h2>
          </div>

          <div
            className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1"
            role="tablist"
            aria-label="Browse Alphatomy catalog"
          >
            {(
              [
                { id: 'systems', label: '12 Body Systems' },
                { id: 'subjects', label: `${metrics.subjectsCount} Biomedical Subjects` },
                { id: 'labs', label: 'Specialists, Syllabi & Labs' },
              ] as const
            ).map((tab) => {
              const active = directoryTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setDirectoryTab(tab.id)}
                  data-testid={`directory-tab-${tab.id}`}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-teal-800 text-white'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Panel A: 12 Body Systems */}
        {directoryTab === 'systems' && (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4" data-testid="directory-panel-systems">
            {CANONICAL_SYSTEMS.map((sys) => {
              const count = sys.meshSystems.reduce(
                (acc, m) => acc + (partCountsByMesh.get(m) ?? 0),
                0,
              );
              return (
                <article
                  key={sys.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ background: sys.color }}
                        aria-hidden="true"
                      />
                      <h3 className="text-sm font-bold text-slate-900">{sys.name.en}</h3>
                    </div>
                    <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                      {sys.coverageLabel} ·{' '}
                      {atlas === null
                        ? 'Loading 3D index…'
                        : count > 0
                          ? `${count.toLocaleString()} 3D parts`
                          : 'Planned'}
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {sys.shortSummary.en}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
                    <button
                      type="button"
                      className="a360-card-btn"
                      onClick={() => onExploreSystem(sys.id)}
                    >
                      Explore in 3D
                    </button>
                    <button
                      type="button"
                      className="a360-card-link"
                      onClick={() => onNavigate('systems')}
                    >
                      Parts &amp; notes
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Panel B: 16 Biomedical Subjects */}
        {directoryTab === 'subjects' && (
          <div className="space-y-4" data-testid="directory-panel-subjects">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter subjects by category">
              {DOMAIN_GROUPS.map((g) => {
                const active = groupFilter === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGroupFilter(g.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'border-teal-800 bg-teal-800 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {visibleSubjects.map((subj) => {
                const trackSummary = subj.targetTracks
                  .map((t) => TRACK_SHORT_MAP.get(t) ?? t)
                  .slice(0, 2)
                  .join(' · ');

                return (
                  <article
                    key={subj.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
                  >
                    <div>
                      <p className="font-mono text-[11px] tabular-nums text-slate-500">
                        {subj.code} · {subj.chapterIds.length} ch · {subj.topicCount} topics
                      </p>
                      <h3 className="mt-1 text-sm font-bold text-slate-900">{subj.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">{subj.overview}</p>
                    </div>

                    <div className="flex flex-col gap-2 border-t border-slate-100 pt-2.5">
                      <p className="text-[11px] text-slate-500">
                        {subj.coverageLabel} · {trackSummary}
                      </p>
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          className="a360-card-btn"
                          onClick={() =>
                            onOpenDomain ? onOpenDomain(subj.domainId) : onNavigate('learn')
                          }
                        >
                          Open Subject
                        </button>
                        <button
                          type="button"
                          className="a360-card-link"
                          onClick={() =>
                            onOpenEducatorDomain
                              ? onOpenEducatorDomain(subj.domainId)
                              : onNavigate('educator')
                          }
                        >
                          Educator Plan
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* Panel C: Specialists, Syllabi & Labs */}
        {directoryTab === 'labs' && (
          <div className="space-y-5" data-testid="directory-panel-labs">
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  route: 'physiology' as const,
                  icon: Activity,
                  title: 'Physiology Simulations',
                  desc: 'Interactive cardiac output, ventilation, nephron filtration, lever torque, and acid-base models.',
                },
                {
                  route: 'histology' as const,
                  icon: Microscope,
                  title: 'Histology Micrographs',
                  desc: 'Verified stained tissue micrographs and radiology reference imaging linked to 3D organs.',
                },
                {
                  route: 'clinical' as const,
                  icon: Stethoscope,
                  title: 'Clinical Reasoning Cases',
                  desc: 'Applied bedside cases linking surface findings, vascular territories, and 3D inspection.',
                },
                {
                  route: 'relationships' as const,
                  icon: GitBranch,
                  title: 'Anatomical Connections',
                  desc: 'Trace muscle attachments, joint articulations, blood supply, and innervation pathways.',
                },
                {
                  route: 'revision' as const,
                  icon: Layers3,
                  title: 'Flashcards & Weak Areas',
                  desc: 'Spaced repetition review cards synced automatically with missed OSPE practical answers.',
                },
                {
                  route: 'atlases' as const,
                  icon: FileText,
                  title: '3D Models & Dataset Info',
                  desc: 'Inspect Male (2,301) and Female (2,328) mesh coverage, FMA ontology links, and licenses.',
                },
              ].map((lab) => {
                const Icon = lab.icon;
                return (
                  <button
                    key={lab.route}
                    type="button"
                    onClick={() => onNavigate(lab.route)}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-teal-700"
                  >
                    <div>
                      <Icon size={18} className="text-teal-800" aria-hidden="true" />
                      <h3 className="mt-2 text-sm font-bold text-slate-900">{lab.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">{lab.desc}</p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800">
                      Open lab <ArrowRight size={12} aria-hidden="true" />
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Supported School &amp; Medical Curricula ({metrics.curriculumFrameworksCount})
                  </h3>
                  <p className="text-xs text-slate-600">
                    Click any framework to inspect mapped chapters and topic coverage
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('syllabus')}
                  className="text-xs font-semibold text-teal-800 hover:underline"
                >
                  View all &amp; paste custom syllabus →
                </button>
              </div>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {CURRICULUM_FRAMEWORKS.slice(0, 6).map((fw) => (
                  <button
                    key={fw.id}
                    type="button"
                    onClick={() =>
                      onOpenSyllabusFramework
                        ? onOpenSyllabusFramework(fw.id)
                        : onNavigate('syllabus')
                    }
                    className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-left transition hover:border-teal-700 hover:bg-white"
                  >
                    <div>
                      <p className="font-mono text-[11px] text-slate-500">
                        {fw.country} · {fw.applicableGradesOrYears}
                      </p>
                      <strong className="mt-0.5 block text-xs font-semibold text-slate-900">
                        {fw.title}
                      </strong>
                    </div>
                    <span className="mt-2 text-[11px] font-medium text-teal-800">
                      {fw.authority} →
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 6 — Final Conversion Band */}
      <section
        className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-6 py-6 md:flex-row md:items-center"
        aria-label="Get started with Alphatomy"
      >
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Start dissecting in 3D right now—zero login required.
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Explore Male &amp; Female WebGL anatomy, generate AI teaching flows, or review plans for classes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button type="button" className="a360-btn-primary" onClick={onExplore}>
            <Box size={15} aria-hidden="true" />
            <span>Launch 3D Explorer</span>
          </button>
          <button
            type="button"
            className="a360-btn-secondary"
            onClick={() => onNavigate('tools')}
          >
            <LayoutGrid size={15} aria-hidden="true" />
            <span>All 21 Tools</span>
          </button>
          <button
            type="button"
            className="a360-btn-secondary"
            onClick={() => onNavigate('pricing')}
          >
            <span>Plans &amp; Pricing</span>
          </button>
        </div>
      </section>

      <SiteFooter onNavigate={onNavigate} />

      {/* On-Demand Track Personalization Modal */}
      {trackModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Personalize your study or teaching track"
          data-testid="personalize-track-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTrackModalOpen(false);
          }}
        >
          <div className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
              <span className="text-xs font-semibold text-slate-700">
                Customize Your Study or Teaching Track
              </span>
              <button
                type="button"
                onClick={() => setTrackModalOpen(false)}
                aria-label="Close track personalization modal"
                data-testid="close-personalize-modal-btn"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="[&_.a360-onboarding-gateway]:border-0 [&_.a360-onboarding-gateway]:rounded-none">
              <OnboardingExperience
                onNavigate={onNavigate}
                onClose={() => setTrackModalOpen(false)}
                onStartGuidedStudy={() => {
                  setTrackModalOpen(false);
                  if (onOpenStudyContext) {
                    onOpenStudyContext({
                      conceptId: 'FMA7088',
                      topicId: 'topic-cardio-heart-chambers',
                      systemId: 'cardiovascular',
                      domainId: 'human_anatomy',
                      sourceModule: 'home',
                    });
                  } else {
                    onNavigate('learn');
                  }
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
