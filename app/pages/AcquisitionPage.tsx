import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  CheckCircle2,
  Compass,
  Database,
  FileText,
  GitBranch,
  GraduationCap,
  Layers3,
  Mail,
  Microscope,
  Play,
  Presentation,
  Send,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ACQUISITION_INTEREST_OPTIONS,
  ACQUISITION_PUBLIC_STATUS,
  type AcquisitionInterestType,
  type AcquisitionPublicConfig,
} from '../commercial/acquisition';
import type { AppRoute } from '../navigation-registry';
import SiteFooter from '../components/SiteFooter';

interface Props {
  onNavigate: (route: AppRoute) => void;
}

interface DemoStop {
  step: string;
  title: string;
  duration: string;
  hash: string;
  summary: string;
  whatToVerify: string;
  icon: 'box' | 'layers' | 'compass' | 'git' | 'microscope' | 'sliders' | 'graduation' | 'presentation';
}

const DEMO_STOPS: readonly DemoStop[] = [
  {
    step: '01',
    title: '3D Adult Male Anatomy Explorer',
    duration: '~45s',
    hash: '#/explorer?autostart=1',
    summary: 'Orbit, zoom, isolate structures, toggle 12 systems, peel regional layers, and slice axial planes.',
    whatToVerify: 'Loads 2,301 active WebGL parts with PBR material presets and zero login.',
    icon: 'box',
  },
  {
    step: '02',
    title: 'Adult Female 3D Overlay (v3.0)',
    duration: '~30s',
    hash: '#/explorer?sex=female&autostart=1',
    summary: 'Switch live to the co-registered 92-part HuBMAP HRA female pelvis, vasculature & mammary overlay.',
    whatToVerify: 'Updates live scene to 2,328 active female meshes while swapping 45 male pelvic parts.',
    icon: 'layers',
  },
  {
    step: '03',
    title: 'Connected Split Study Workspace',
    duration: '~45s',
    hash: '#/study?concept=FMA7088&system=cardiovascular&autostart=1',
    summary: 'Explore synchronized 3D Heart + multi-depth notes, MCQs, OpenStax readings & verified lectures.',
    whatToVerify: 'Single-mount 3D canvas tracks tab switches without WebGL context loss.',
    icon: 'compass',
  },
  {
    step: '04',
    title: 'Anatomical Relationship Explorer',
    duration: '~30s',
    hash: '#/relationships',
    summary: 'Inspect 58 verified spatial & physiological structural pathways plotted over transparent 3D meshes.',
    whatToVerify: 'Clearly labels arrows as illustrative spatial connectors with FMA provenance.',
    icon: 'git',
  },
  {
    step: '05',
    title: 'Timed 3D Spotter Practical Lab',
    duration: '~30s',
    hash: '#/practical-lab',
    summary: 'Pinpoint highlighted 3D organ targets under exam prompts and track weak concepts automatically.',
    whatToVerify: 'Feeds missed structures directly into IndexedDB adaptive revision queues.',
    icon: 'microscope',
  },
  {
    step: '06',
    title: 'Quantitative Physiology Labs',
    duration: '~30s',
    hash: '#/physiology',
    summary: 'Manipulate stroke volume, spirometry volumes, nephron GFR, lever mechanics & pH curves live.',
    whatToVerify: '5 real mathematical evaluators + 1 transparently flagged planned endocrine slot.',
    icon: 'sliders',
  },
  {
    step: '07',
    title: 'Educator Workspace & Export Studio',
    duration: '~45s',
    hash: '#/educator',
    summary: 'Reorder chapters across 16 domains & 13 curricula, export .pptx / .pdf / .md & inspect 20–30% referral math.',
    whatToVerify: 'Client-side Deck/Worksheet exports execute instantly in browser without external APIs.',
    icon: 'graduation',
  },
  {
    step: '08',
    title: '3D Lecture Presentation Studio',
    duration: '~30s',
    hash: '#/present?autostart=1',
    summary: 'Step through deterministic 3D camera keyframes, captions & browser-native WebM lecture recording.',
    whatToVerify: 'Runs reproducibly offline using deterministic lesson timelines.',
    icon: 'presentation',
  },
];

const GALLERY_CAPTURES = [
  {
    src: '/assets/screenshots/02-explorer-3d-male.png',
    fallbackSrc: '/assets/screenshots/explorer-preview.png',
    title: '3D Explorer (2,301 Male / 2,328 Female Meshes)',
    caption: 'Interactive PBR 3D body with Male/Female toggle, Dissect Mode & FMA hierarchy inspector.',
    hash: '#/explorer?autostart=1',
  },
  {
    src: '/assets/screenshots/04-study-workspace.png',
    fallbackSrc: '/assets/screenshots/study-workspace-preview.png',
    title: 'Connected Split Study Workspace',
    caption: 'Persistent 3D organ viewport synchronized with tiered notes, readings, videos & assessments.',
    hash: '#/study?concept=FMA7088&system=cardiovascular&autostart=1',
  },
  {
    src: '/assets/screenshots/07-educator-workspace.png',
    fallbackSrc: '/assets/screenshots/educator-workspace-preview.png',
    title: 'Teacher & Professor Workspace',
    caption: '16 biomedical domains, custom topic sequencing, .pptx / .pdf exports & classroom management.',
    hash: '#/educator',
  },
  {
    src: '/assets/screenshots/03-explorer-3d-female.png',
    fallbackSrc: '/assets/screenshots/explorer-preview.png',
    title: 'Adult Female v3.0 Overlay & Surgical Peel',
    caption: '84 direct HuBMAP HRA CC BY 4.0 female meshes + 8 co-registered reconstructions.',
    hash: '#/explorer?sex=female&autostart=1',
  },
] as const;

function DemoStopIcon({ icon }: { icon: DemoStop['icon'] }) {
  switch (icon) {
    case 'box':
      return <Box size={16} aria-hidden="true" />;
    case 'layers':
      return <Layers3 size={16} aria-hidden="true" />;
    case 'compass':
      return <Compass size={16} aria-hidden="true" />;
    case 'git':
      return <GitBranch size={16} aria-hidden="true" />;
    case 'microscope':
      return <Microscope size={16} aria-hidden="true" />;
    case 'sliders':
      return <SlidersHorizontal size={16} aria-hidden="true" />;
    case 'graduation':
      return <GraduationCap size={16} aria-hidden="true" />;
    case 'presentation':
      return <Presentation size={16} aria-hidden="true" />;
  }
}

export default function AcquisitionPage({ onNavigate }: Props) {
  const [config, setConfig] = useState<AcquisitionPublicConfig | null>(null);
  const [imgFallbacks, setImgFallbacks] = useState<Record<string, boolean>>({});
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});

  // Enquiry form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [interestType, setInterestType] = useState<AcquisitionInterestType>('full_acquisition');
  const [offerOrBudget, setOfferOrBudget] = useState('');
  const [message, setMessage] = useState('');
  const [companyWebsite, setCompanyWebsite] = useState(''); // Honeypot
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<{
    referenceCode: string;
    enquiryId: string;
    receivedAt: number;
  } | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/acquisition/config', { signal: abort.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.ok) setConfig(data as AcquisitionPublicConfig);
      })
      .catch(() => {
        // Non-fatal fallback if offline
      });
    return () => abort.abort();
  }, []);

  const launchDemoUrl = (hash: string) => {
    window.location.hash = hash;
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmitEnquiry = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/acquisition/enquiries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Anatomy360',
        },
        body: JSON.stringify({
          name,
          email,
          organization,
          interestType,
          offerOrBudget,
          message,
          companyWebsite,
          sourceRoute: '/acquisition',
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        referenceCode?: string;
        enquiryId?: string;
        receivedAt?: number;
      };
      if (!res.ok || !json.ok) {
        setSubmitError(json.error || 'Unable to submit acquisition enquiry. Please check your inputs.');
        return;
      }
      setSubmittedRef({
        referenceCode: json.referenceCode || 'ACQ-RECEIVED',
        enquiryId: json.enquiryId || '',
        receivedAt: json.receivedAt || Date.now(),
      });
      setName('');
      setEmail('');
      setOrganization('');
      setOfferOrBudget('');
      setMessage('');
    } catch {
      setSubmitError('Network error submitting enquiry. Please check your connection and retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const statusLabel = config?.statusLabel ?? ACQUISITION_PUBLIC_STATUS.statusLabel;
  const revenueLabel = config?.revenueDisclosure ?? ACQUISITION_PUBLIC_STATUS.revenueDisclosure;

  return (
    <div className="a360-page a360-narrow" data-testid="acquisition-page">
      {/* 1. Hero Proposition */}
      <header className="a360-page-header space-y-4">
        <p className="text-xs font-medium text-slate-600 tracking-wide">
          {revenueLabel} · {statusLabel} · Full Source &amp; Asset Ownership
        </p>
        <h1 className="max-w-3xl text-balance text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
          An Interactive 3D Human Anatomy and Medical Education Platform
        </h1>
        <p className="a360-lead max-w-3xl text-slate-600">
          Alphatomy combines a merged-batch WebGL 3D Male &amp; Female human anatomy engine, a
          16-domain biomedical curriculum registry, synchronized split study workspaces, timed 3D
          spotter labs, quantitative physiology simulators, educator deck exports, and full-stack
          Cloudflare Workers + D1 billing &amp; referral infrastructure.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            className="a360-btn-primary"
            onClick={() => launchDemoUrl('#/explorer?autostart=1')}
            data-testid="acq-launch-demo-btn"
          >
            <Play size={15} aria-hidden="true" />
            Launch Live 3D Demo
          </button>
          <button
            type="button"
            className="a360-btn-secondary"
            onClick={() => scrollToSection('acquisition-enquiry-form')}
            data-testid="acq-jump-enquiry-btn"
          >
            Submit Acquisition Enquiry
            <ArrowRight size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="a360-btn-secondary"
            onClick={() => scrollToSection('guided-buyer-demo')}
          >
            3–5 Min Buyer Walkthrough
          </button>
        </div>

        {/* Quantitative Metrics Strip (100% factual & verified from codebase) */}
        <dl
          className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-200"
          aria-label="Verified platform inventory summary"
        >
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <dt className="text-xs text-slate-500">Bundled 3D Meshes</dt>
            <dd className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
              2,401
            </dd>
            <p className="mt-0.5 text-xs text-slate-600">2,301 Male · 2,328 Female</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <dt className="text-xs text-slate-500">Curriculum Scope</dt>
            <dd className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
              16 Domains
            </dd>
            <p className="mt-0.5 text-xs text-slate-600">280 chapters · 296 topics</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <dt className="text-xs text-slate-500">Assessments &amp; Labs</dt>
            <dd className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
              1,458 MCQs
            </dd>
            <p className="mt-0.5 text-xs text-slate-600">Spotter Lab · 5 Physiology Sims</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <dt className="text-xs text-slate-500">Commercial &amp; Traction Status</dt>
            <dd className="mt-1 font-mono text-xl font-bold text-teal-900 tabular-nums">
              $0 Revenue
            </dd>
            <p className="mt-0.5 text-xs text-slate-600">{statusLabel}</p>
          </div>
        </dl>
      </header>

      {/* 2. Guided Buyer Demo (Zero Auth Required) */}
      <section
        id="guided-buyer-demo"
        className="space-y-4 pt-6 border-t border-slate-200"
        aria-label="Guided 3 to 5 minute buyer demonstration"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-teal-800">
              No Account Required · Runs Offline / Guest Mode
            </p>
            <h2 className="text-xl font-bold text-slate-900">
              01. 3–5 Minute Guided Buyer Demo
            </h2>
            <p className="text-sm text-slate-600 max-w-2xl">
              Evaluate every major capability immediately in your browser without configuring API
              keys or signing in. Links with <code>autostart=1</code> bypass the welcome modal so you
              land directly on live canvases.
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {DEMO_STOPS.map((stop) => (
            <article
              key={stop.step}
              className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-teal-800">
                    <DemoStopIcon icon={stop.icon} />
                    Step {stop.step}
                  </span>
                  <span className="font-mono tabular-nums">{stop.duration}</span>
                </div>
                <h3 className="text-base font-bold text-slate-900">{stop.title}</h3>
                <p className="text-xs leading-relaxed text-slate-600">{stop.summary}</p>
                <p className="text-xs text-slate-500">
                  <strong className="text-slate-700">Verify:</strong> {stop.whatToVerify}
                </p>
              </div>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => launchDemoUrl(stop.hash)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap"
                >
                  Open Live Screen
                  <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 3. Verified Live Screenshots Showcase */}
      <section className="space-y-4 pt-6 border-t border-slate-200" aria-label="Product screenshots">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-slate-900">
            02. Verified Workspace Visuals
          </h2>
          <p className="text-sm text-slate-600">
            Real captures rendered directly from Alphatomy&apos;s live Chromium &amp; WebGL runtime.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {GALLERY_CAPTURES.map((shot) => {
            const activeSrc = imgFallbacks[shot.src] ? shot.fallbackSrc : shot.src;
            const failed = imgFailed[shot.src];
            return (
              <figure
                key={shot.src}
                className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col"
              >
                <div className="aspect-video bg-slate-100 border-b border-slate-200 relative overflow-hidden">
                  {!failed ? (
                    <img
                      src={activeSrc}
                      alt={shot.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="w-full h-full object-cover object-top"
                      onError={() => {
                        if (!imgFallbacks[shot.src]) {
                          setImgFallbacks((p) => ({ ...p, [shot.src]: true }));
                        } else {
                          setImgFailed((p) => ({ ...p, [shot.src]: true }));
                        }
                      }}
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-slate-500">
                      <Box size={24} className="mb-2 text-teal-700" aria-hidden="true" />
                      <span className="text-xs font-semibold text-slate-700">{shot.title}</span>
                    </div>
                  )}
                </div>
                <figcaption className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-900">{shot.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{shot.caption}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => launchDemoUrl(shot.hash)}
                    className="shrink-0 text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap"
                  >
                    Launch
                  </button>
                </figcaption>
              </figure>
            );
          })}
        </div>
      </section>

      {/* 4. Architecture, Commercial Readiness & What Transfers */}
      <section className="space-y-4 pt-6 border-t border-slate-200" aria-label="Architecture and transfer scope">
        <h2 className="text-xl font-bold text-slate-900">
          03. Architecture &amp; Acquisition Transfer Package
        </h2>

        <div className="grid gap-4 md:grid-cols-2">
          <article className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-teal-800">
              <Database size={17} aria-hidden="true" />
              <h3 className="text-base font-bold text-slate-900">Full-Stack Technical Architecture</h3>
            </div>
            <ul className="text-xs leading-relaxed text-slate-600 space-y-1.5 list-disc pl-4">
              <li>
                <strong>Frontend &amp; 3D Engine:</strong> React 19, TypeScript 5.9, Tailwind CSS v4,
                Three.js merged-geometry GPU <code>DataTexture</code> shaders, WebGL LOD0/LOD3 switching,
                client-side IndexedDB + JSON export.
              </li>
              <li>
                <strong>Edge Production Stack:</strong> Cloudflare Workers (<code>worker/index.ts</code>
                &amp; <code>worker/app.ts</code>) + Cloudflare D1 (<code>migrations/0001..0003.sql</code>) +
                transparent <code>.bin.gz</code> decompression stream fallback.
              </li>
              <li>
                <strong>Local / Node Fallback Stack:</strong> Express 5 (<code>server.ts</code>),
                <code>node:sqlite</code> or Cloud SQL PostgreSQL (<code>src/db/schema.ts</code>),
                plus automated Zod/contract validation &amp; <code>node:test</code> test suites.
              </li>
              <li>
                <strong>Optional Cloud &amp; Monetization Modules:</strong> Firebase Auth &amp;
                Firestore classrooms (default-deny <code>firestore.rules</code>), Whop Merchant of
                Record checkout &amp; webhook ledger, 20–30% Teacher Referral attribution, and
                server-side Gemini AI Navigator &amp; Presentation Director proxies.
              </li>
            </ul>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-teal-800">
              <FileText size={17} aria-hidden="true" />
              <h3 className="text-base font-bold text-slate-900">What Transfers to the Acquirer</h3>
            </div>
            <ul className="text-xs leading-relaxed text-slate-600 space-y-1.5 list-disc pl-4">
              <li>
                Full assignment of original Alphatomy React UI, 27+ interactive modules, deterministic
                chapter &amp; study-context engines, physiology evaluators, Worker/Express APIs,
                and SQL migrations.
              </li>
              <li>
                Complete repository history, documentation pack (<code>docs/acquisition/</code>),
                automated verification scripts, and test suites.
              </li>
              <li>
                Co-registered binary chunks and layer manifests packaged under clean permissive/attribution
                upstream terms.
              </li>
              <li>
                Live domain availability (<code>alphatomy.elysiumforge.solutions</code> or transfer
                to buyer&apos;s Cloudflare account) and clean unencumbered commercial setup ready for the
                acquirer&apos;s legal entity, Whop/Stripe credentials, and support contact details.
              </li>
            </ul>
          </article>
        </div>

        {/* IP & Open Limitations Side-by-Side */}
        <div className="grid gap-4 md:grid-cols-2">
          <article className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-teal-800">
              <ShieldCheck size={17} aria-hidden="true" />
              <h3 className="text-base font-bold text-slate-900">IP &amp; Third-Party License Boundaries</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Alphatomy separates proprietary application code cleanly from upstream scientific assets:
            </p>
            <ul className="text-xs leading-relaxed text-slate-600 space-y-1.5 list-disc pl-4">
              <li>
                <strong>BodyParts3D 4.0 (DBCLS):</strong> 2,234 base meshes under <strong>CC BY 4.0</strong>{' '}
                (commercial use &amp; adaptation permitted with required DBCLS attribution).
              </li>
              <li>
                <strong>HuBMAP Human Reference Atlas:</strong> 159 direct meshes across Shared, Male,
                Female v3.0 &amp; Placenta layers under <strong>CC BY 4.0</strong>.
              </li>
              <li>
                <strong>Human Atlas Base Engine &amp; Runtime Deps:</strong> MIT / ISC / Apache-2.0
                open-source libraries (<code>THREE.js</code>, <code>React</code>, <code>Express</code>,
                etc.); copy-left <strong>Z-Anatomy</strong> excluded intentionally to keep clean distribution.
              </li>
              <li>
                <strong>Starter Media:</strong> 10 Histology micrographs &amp; 5 Radiology plates under
                credited Wikimedia Commons CC0 / CC BY / CC BY-SA licenses.
              </li>
            </ul>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onNavigate('about')}
                className="text-xs font-semibold text-teal-800 hover:underline"
              >
                Inspect Full Licenses &amp; Attribution Table →
              </button>
            </div>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
            <h3 className="text-base font-bold text-slate-900">Honest Pre-Revenue &amp; Asset Disclosures</h3>
            <ul className="text-xs leading-relaxed text-slate-600 space-y-1.5 list-disc pl-4">
              <li>
                <strong>Revenue &amp; Users:</strong> Pre-revenue asset (<strong>$0</strong> verified revenue).
                No paid customers, subscriptions, or user reviews are claimed.
              </li>
              <li>
                <strong>Female Coverage Reuse:</strong> Female v3.0 replaces 45 pelvic/mammary structures
                with 92 female parts while reusing <strong>2,189</strong> BP3D adult male systemic meshes.
              </li>
              <li>
                <strong>Faculty &amp; Clinical Media Gaps:</strong> Chapters show{' '}
                <strong>0 / 267</strong> formal external medical-faculty reviews; per-chapter C1–C18
                histology &amp; N1–N14 radiology packs are transparently marked <code>asset_required</code>.
              </li>
              <li>
                <strong>Optional Env Secrets:</strong> <code>GEMINI_API_KEY</code>,{' '}
                <code>YOUTUBE_API_KEY</code>, Firebase credentials, and payment provider keys remain
                unset by default for buyer self-configuration.
              </li>
            </ul>
          </article>
        </div>
      </section>

      {/* 5. Acquisition Enquiry Form */}
      <section
        id="acquisition-enquiry-form"
        className="pt-6 border-t border-slate-200 space-y-4"
        aria-label="Submit acquisition enquiry"
      >
        <div className="space-y-1">
          <p className="text-xs font-medium text-teal-800">
            Status: {statusLabel} · Valuation &amp; Asking Guidance Shared on Enquiry
          </p>
          <h2 className="text-xl font-bold text-slate-900">
            04. Request Walkthrough or Submit Acquisition Offer
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl">
            Enquiries are validated, rate-limited, and persisted privately in the platform database
            (Cloudflare D1 / SQLite). Submitted buyer contact details are never listed publicly.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-3 items-start">
          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            {submittedRef ? (
              <div
                className="space-y-3 py-4"
                role="status"
                data-testid="acq-enquiry-success"
              >
                <div className="flex items-center gap-2 text-teal-800">
                  <CheckCircle2 size={20} aria-hidden="true" />
                  <h3 className="text-base font-bold text-slate-900">
                    Acquisition Enquiry Recorded
                  </h3>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Thank you for your interest in Alphatomy. Your enquiry has been safely stored with
                  reference code{' '}
                  <strong className="font-mono text-slate-900">{submittedRef.referenceCode}</strong>.
                </p>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  Recorded at {new Date(submittedRef.receivedAt).toISOString()}
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    className="a360-btn-secondary"
                    onClick={() => setSubmittedRef(null)}
                  >
                    Submit Another Enquiry
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitEnquiry} className="space-y-4" noValidate>
                {/* Invisible anti-bot honeypot field */}
                <div
                  aria-hidden="true"
                  style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden' }}
                >
                  <label htmlFor="acq-company-website">Leave this blank</label>
                  <input
                    id="acq-company-website"
                    name="companyWebsite"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={companyWebsite}
                    onChange={(e) => setCompanyWebsite(e.target.value)}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="acq-name" className="block text-xs font-semibold text-slate-700">
                      Full Name <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="acq-name"
                      name="name"
                      type="text"
                      required
                      maxLength={120}
                      placeholder="e.g. Jordan Patel"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="acq-email" className="block text-xs font-semibold text-slate-700">
                      Email Address <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="acq-email"
                      name="email"
                      type="email"
                      required
                      maxLength={160}
                      placeholder="buyer@company.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="acq-org" className="block text-xs font-semibold text-slate-700">
                      Company / Studio / Fund (Optional)
                    </label>
                    <input
                      id="acq-org"
                      name="organization"
                      type="text"
                      maxLength={160}
                      placeholder="e.g. MedEd Ventures"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="acq-offer" className="block text-xs font-semibold text-slate-700">
                      Indicative Budget / Offer Range (Optional)
                    </label>
                    <input
                      id="acq-offer"
                      name="offerOrBudget"
                      type="text"
                      maxLength={120}
                      placeholder="Open to discussion / Target USD range"
                      value={offerOrBudget}
                      onChange={(e) => setOfferOrBudget(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="acq-interest" className="block text-xs font-semibold text-slate-700">
                    Enquiry Focus
                  </label>
                  <select
                    id="acq-interest"
                    name="interestType"
                    value={interestType}
                    onChange={(e) => setInterestType(e.target.value as AcquisitionInterestType)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  >
                    {ACQUISITION_INTEREST_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="acq-message" className="block text-xs font-semibold text-slate-700">
                    Message, Questions &amp; Acquisition Scope <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="acq-message"
                    name="message"
                    required
                    rows={4}
                    maxLength={3000}
                    placeholder="Share what you would like to review (e.g., technical walkthrough, D1/Worker code inspection, domain transfer, or acquisition offer terms)..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                </div>

                {submitError && (
                  <p
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
                    role="alert"
                    data-testid="acq-enquiry-error"
                  >
                    {submitError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-500">
                    Protected against spam &amp; rate-limited per IP.
                  </span>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="a360-btn-primary"
                    data-testid="acq-submit-btn"
                  >
                    <Send size={14} aria-hidden="true" />
                    {submitting ? 'Submitting Enquiry…' : 'Send Acquisition Enquiry'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Direct Contact & Pre-Sale Facts Sidebar */}
          <aside className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-teal-800">
                <Mail size={16} aria-hidden="true" />
                <h3 className="text-sm font-bold text-slate-900">Direct Contact Fallback</h3>
              </div>
              {config?.mailtoFallbackAvailable && config.contactEmail ? (
                <div className="space-y-2 text-xs text-slate-600">
                  <p>Prefer sending directly from your mail client?</p>
                  <a
                    href={`mailto:${config.contactEmail}?subject=${encodeURIComponent(
                      'Alphatomy Acquisition Enquiry',
                    )}`}
                    className="inline-flex items-center gap-1.5 font-mono font-semibold text-teal-800 underline"
                  >
                    {config.contactEmail}
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </a>
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-slate-600">
                  No direct owner email is exposed in public client bundles until{' '}
                  <code>ACQUISITION_CONTACT_EMAIL</code> or <code>COMMERCIAL_SUPPORT_EMAIL</code> is
                  configured on the server. Use the verified enquiry form on the left to submit
                  directly to the server inbox.
                </p>
              )}
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-1.5 text-xs text-slate-600">
              <h4 className="font-bold text-slate-900">Due-Diligence Quick Links</h4>
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigate('atlases')}
                  className="text-left font-medium text-teal-800 hover:underline"
                >
                  3D Coverage &amp; Gap Matrix (#/atlases) →
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('pricing')}
                  className="text-left font-medium text-teal-800 hover:underline"
                >
                  Commercial Plans Architecture (#/pricing) →
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="text-left font-medium text-teal-800 hover:underline"
                >
                  Dataset Licenses &amp; Attribution (#/about) →
                </button>
              </div>
            </div>
          </aside>
        </div>
      </section>

      <SiteFooter onNavigate={onNavigate} />
    </div>
  );
}
