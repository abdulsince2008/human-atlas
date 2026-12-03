import {
  CheckCircle2,
  CreditCard,
  Film,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Undo2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Atlas, Concept, SystemId } from '../anatomy';
import { CURATED_KNOWLEDGE } from '../anatomy-knowledge';
import {
  resolveConceptForAiQuery,
  type AiAction,
  type AiNavigatorResponsePayload,
} from '../ai/navigator-contract';
import type {
  AiSubscriptionPlan,
  PublicQuotaSummary,
  SubscriptionPlanId,
} from '../ai/quota';
import {
  CURATED_DEMO_VISUAL_LESSONS,
  type AiVisualTeachingSpec,
} from '../ai/visual-diagram';
import type { AnatomySex } from '../female-atlas';
import { speakGuidanceText, stopSpeechGuidance } from '../utils/speech-guidance';
import { Button } from '@/components/ui/button';
import AiVisualBoard from './AiVisualBoard';
import { useBilling } from './BillingContext';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  promptTopic?: string;
  studyTip?: string;
  appliedActions?: string[];
  followUps?: string[];
  creditsCharged?: number;
  visualTeachingSpec?: AiVisualTeachingSpec;
}

interface Props {
  open: boolean;
  onClose: () => void;
  anatomySex: AnatomySex;
  activeAtlas: Atlas | null;
  selectedConcept: Concept | null;
  visibleSystems: SystemId[];
  studyTrack: string;
  activeSurgicalRegionId?: string | null;
  surgicalLayerStep?: number;
  activeAnimationId?: string | null;
  canUndoAiView: boolean;
  onUndoAiView: () => void;
  onExecuteActions: (actions: AiAction[]) => Promise<string[]>;
  onLaunchStudioTopic?: (
    topic: string,
    options?: { autoplay?: boolean; record?: boolean },
  ) => void;
}

export default function AiNavigatorPanel({
  open,
  onClose,
  anatomySex,
  activeAtlas,
  selectedConcept,
  visibleSystems,
  studyTrack,
  activeSurgicalRegionId,
  surgicalLayerStep,
  activeAnimationId,
  canUndoAiView,
  onUndoAiView,
  onExecuteActions,
  onLaunchStudioTopic,
}: Props) {
  const [tab, setTab] = useState<'chat' | 'quota'>('chat');
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [sending, setSending] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [sampleBoardId, setSampleBoardId] = useState<string>(CURATED_DEMO_VISUAL_LESSONS[0].id);
  const [showSampleBoard, setShowSampleBoard] = useState<boolean>(false);
  const [expandedVisualSpec, setExpandedVisualSpec] = useState<{
    spec: AiVisualTeachingSpec;
    query?: string;
  } | null>(null);

  const {
    config,
    entitlement,
    buildAuthHeaders,
    absorbBearerToken,
    openCheckout,
    refreshEntitlements,
    referralAttribution,
    statusMessage: billingStatusMessage,
  } = useBilling();

  const [quota, setQuota] = useState<PublicQuotaSummary | null>(null);
  const [plans, setPlans] = useState<AiSubscriptionPlan[]>([]);
  const [keyConfigured, setKeyConfigured] = useState<boolean>(true);
  const [devPreviewEligible, setDevPreviewEligible] = useState<boolean>(false);
  const [loadingEntitlement, setLoadingEntitlement] = useState<boolean>(false);
  const [billingMessage, setBillingMessage] = useState<string>('');
  const [activatingPlanId, setActivatingPlanId] = useState<SubscriptionPlanId | null>(null);

  const scrollEndRef = useRef<HTMLDivElement>(null);

  const fetchEntitlement = useCallback(async (tokenOverride?: string) => {
    setLoadingEntitlement(true);
    try {
      const headers = await buildAuthHeaders(false, tokenOverride);
      const res = await fetch('/api/ai/entitlement', { headers });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        bearerToken?: string;
        keyConfigured?: boolean;
        devPreviewEligible?: boolean;
        account?: PublicQuotaSummary;
        plans?: AiSubscriptionPlan[];
      };
      absorbBearerToken(data.bearerToken);
      if (typeof data.keyConfigured === 'boolean') setKeyConfigured(data.keyConfigured);
      if (typeof data.devPreviewEligible === 'boolean') {
        setDevPreviewEligible(data.devPreviewEligible);
      }
      if (data.account) setQuota(data.account);
      if (Array.isArray(data.plans)) setPlans(data.plans);
    } catch {
      // Network status surfaced cleanly on interaction
    } finally {
      setLoadingEntitlement(false);
    }
  }, [absorbBearerToken, buildAuthHeaders]);

  useEffect(() => {
    if (entitlement?.aiQuota) {
      setQuota(entitlement.aiQuota);
    }
  }, [entitlement?.aiQuota]);

  useEffect(() => {
    if (open && (!quota || plans.length === 0)) {
      void fetchEntitlement();
    }
  }, [open, quota, plans.length, fetchEntitlement]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns.length, sending]);

  useEffect(() => {
    if (!open) {
      stopSpeechGuidance();
    }
    return () => {
      stopSpeechGuidance();
    };
  }, [open]);

  const starterPrompts = useMemo(() => {
    if (selectedConcept) {
      return [
        `Isolate ${selectedConcept.name} & color-code vessels`,
        `Show ${selectedConcept.name} in sagittal cross-section`,
        `Direct a 3D video lecture about ${selectedConcept.name}`,
      ];
    }
    if (anatomySex === 'female') {
      return [
        'Show female reproductive organs & isolate uterus',
        'Dissect pelvic floor layers & color-code arteries',
        'Direct a 3D lecture on uterine blood supply',
      ];
    }
    return [
      'Peel chest wall surgical layers to reveal heart & coronary arteries',
      'Play jaw TMJ opening animation and isolate mandible',
      'Switch to female model & isolate uterus',
    ];
  }, [anatomySex, selectedConcept]);

  const buildCandidateConcepts = useCallback(
    (promptText: string) => {
      if (!activeAtlas) return [];
      const hits: Array<{ id: string; name: string }> = [];
      const seen = new Set<string>();
      const pushConcept = (c: Concept | undefined | null) => {
        if (!c || seen.has(c.id)) return;
        seen.add(c.id);
        hits.push({ id: c.id, name: c.name });
      };

      const direct = resolveConceptForAiQuery(promptText, activeAtlas);
      if (direct) pushConcept(direct.concept);

      const words = promptText
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4);

      for (const word of words) {
        for (const c of activeAtlas.concepts) {
          if (c.name.toLowerCase().includes(word)) {
            pushConcept(c);
            if (hits.length >= 14) break;
          }
        }
        for (const k of CURATED_KNOWLEDGE) {
          if (
            k.commonName.toLowerCase().includes(word) ||
            k.synonyms.some((s) => s.toLowerCase().includes(word))
          ) {
            pushConcept(activeAtlas.concepts.find((c) => c.id === k.conceptId));
          }
        }
        if (hits.length >= 14) break;
      }

      return hits.slice(0, 14);
    },
    [activeAtlas],
  );

  const sendPrompt = async (promptOverride?: string) => {
    const prompt = (promptOverride ?? input).trim();
    if (!prompt || sending) return;

    if (!promptOverride) setInput('');
    setTab('chat');
    setSending(true);

    const userTurnId = `u_${Date.now()}`;
    setTurns((prev) => [...prev, { id: userTurnId, role: 'user', text: prompt }]);

    try {
      const headers = await buildAuthHeaders(true);

      const history = turns
        .filter((t) => t.role === 'user' || t.role === 'assistant')
        .slice(-4)
        .map((t) => ({ role: t.role as 'user' | 'assistant', text: t.text }));

      const res = await fetch('/api/ai/navigate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt,
          history,
          context: {
            anatomySex,
            selectedConceptId: selectedConcept?.id ?? null,
            selectedConceptName: selectedConcept?.name ?? null,
            visibleSystems,
            studyTrack,
            activeSurgicalRegionId,
            surgicalLayerStep,
            activeAnimationId,
            candidateConcepts: buildCandidateConcepts(prompt),
          },
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        bearerToken?: string;
        code?: string;
        error?: string;
        payload?: AiNavigatorResponsePayload;
        usage?: { creditsCharged?: number };
        account?: PublicQuotaSummary;
      };

      absorbBearerToken(data.bearerToken);
      if (data.account) {
        setQuota(data.account);
        void refreshEntitlements();
      }

      if (!res.ok || !data.ok || !data.payload) {
        if (res.status === 402) {
          setBillingMessage(data.error ?? 'AI quota reached. Activate a plan below.');
        }
        setTurns((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: 'error',
            text:
              data.error ??
              `Could not complete AI request (HTTP ${res.status}).`,
          },
        ]);
        return;
      }

      const appliedActions =
        data.payload.actions.length > 0
          ? await onExecuteActions(data.payload.actions)
          : [];

      const hasExplicitSpeech = data.payload.actions.some((a) => a.type === 'speak_narration');
      if (autoSpeak && !hasExplicitSpeech) {
        speakGuidanceText(data.payload.reply);
      }

      setTurns((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: data.payload!.reply,
          promptTopic: prompt,
          studyTip: data.payload!.studyTip,
          appliedActions,
          followUps: data.payload!.followUpSuggestions,
          creditsCharged: data.usage?.creditsCharged,
          visualTeachingSpec: data.payload!.visualTeachingSpec,
        },
      ]);
    } catch {
      setTurns((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'error',
          text: 'Network error reaching Alphatomy AI server. Please check connection and try again.',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const canLaunchHostedOrEmbeddedCheckout =
    config.liveCheckoutAllowed || config.sandboxReady;

  const handleCheckoutOrPreviewActivate = async (planId: SubscriptionPlanId) => {
    if (planId === 'free_preview' || activatingPlanId) return;
    setActivatingPlanId(planId);
    setBillingMessage('');
    try {
      if (canLaunchHostedOrEmbeddedCheckout) {
        await openCheckout(planId, planId === 'exam_prep_pack' ? 'none' : 'monthly');
        return;
      }

      const headers = await buildAuthHeaders(true);
      const checkoutRes = await fetch('/api/ai/checkout-intent', {
        method: 'POST',
        headers,
        body: JSON.stringify({ planId }),
      });
      const checkoutData = (await checkoutRes.json()) as {
        ok?: boolean;
        bearerToken?: string;
        session?: {
          checkoutSessionId: string;
          checkoutUrl: string | null;
          devPreviewEligible: boolean;
          integrationNote: string;
          creditsToProvision: number;
        };
        error?: string;
      };

      absorbBearerToken(checkoutData.bearerToken);

      if (!checkoutRes.ok || !checkoutData.ok || !checkoutData.session) {
        setBillingMessage(checkoutData.error ?? 'Could not initiate checkout session.');
        return;
      }

      if (checkoutData.session.devPreviewEligible) {
        const simRes = await fetch('/api/ai/dev/activate-preview-pack', {
          method: 'POST',
          headers: await buildAuthHeaders(true, checkoutData.bearerToken),
          body: JSON.stringify({ planId }),
        });
        const simData = (await simRes.json()) as {
          ok?: boolean;
          bearerToken?: string;
          transactionId?: string;
          account?: PublicQuotaSummary;
          error?: string;
        };
        absorbBearerToken(simData.bearerToken);
        if (simData.account) setQuota(simData.account);
        if (simRes.ok && simData.ok) {
          void refreshEntitlements();
          setBillingMessage(
            `Preview webhook verified (${simData.transactionId ?? 'provisioned'}). ${checkoutData.session.creditsToProvision.toLocaleString()} AI credits unlocked on the spot.`,
          );
          return;
        }
        setBillingMessage(simData.error ?? 'Preview webhook activation failed.');
        return;
      }

      setBillingMessage(checkoutData.session.integrationNote);
    } catch {
      setBillingMessage('Could not reach billing provisioning endpoint.');
    } finally {
      setActivatingPlanId(null);
    }
  };

  if (!open) return null;

  const pctRemaining =
    quota && quota.creditsPurchased > 0
      ? Math.max(0, Math.min(100, Math.round((quota.creditsRemaining / quota.creditsPurchased) * 100)))
      : 0;

  return (
    <aside
      className="ai-navigator-panel glass"
      aria-label="AI Anatomy Navigator"
      data-testid="ai-navigator-panel"
    >
      <div className="ai-nav-head">
        <div className="ai-nav-title-wrap">
          <span className="ai-nav-icon">
            <Sparkles size={15} />
          </span>
          <div>
            <strong>AI Study Navigator</strong>
            <span className="ai-nav-subtitle">
              {anatomySex === 'female' ? 'Female Model' : 'Male Model'}
              {selectedConcept ? ` · ${selectedConcept.name}` : ''}
            </span>
          </div>
        </div>
        <div className="ai-nav-head-actions">
          <Button
            variant="ghost"
            className={`ai-mini-btn ${autoSpeak ? 'active' : ''}`}
            aria-pressed={autoSpeak}
            onClick={() => {
              const next = !autoSpeak;
              setAutoSpeak(next);
              if (!next) stopSpeechGuidance();
            }}
            title={autoSpeak ? 'Mute AI auto voice narration' : 'Enable AI auto voice narration'}
            aria-label={autoSpeak ? 'Disable AI voice narration' : 'Enable AI voice narration'}
            data-testid="toggle-ai-voice-btn"
          >
            {autoSpeak ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </Button>
          {canUndoAiView && (
            <Button
              variant="ghost"
              className="ai-mini-btn"
              onClick={onUndoAiView}
              title="Undo last AI 3D change"
              aria-label="Undo last AI 3D change"
            >
              <Undo2 size={14} />
            </Button>
          )}
          <Button
            variant="ghost"
            className="ai-mini-btn"
            onClick={onClose}
            aria-label="Close AI Navigator"
            data-testid="close-ai-navigator-btn"
          >
            <X size={16} />
          </Button>
        </div>
      </div>

      <div className="ai-nav-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'chat'}
          className={tab === 'chat' ? 'active' : ''}
          onClick={() => setTab('chat')}
          data-testid="ai-tab-chat"
        >
          AI Guide
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'quota'}
          className={tab === 'quota' ? 'active' : ''}
          onClick={() => setTab('quota')}
          data-testid="ai-tab-quota"
        >
          <span>Quota &amp; Plans</span>
          {quota && (
            <span className="ai-quota-badge" data-testid="ai-quota-badge">
              {quota.estimatedQueriesRemaining} left
            </span>
          )}
        </button>
      </div>

      {quota && (
        <div className="ai-quota-strip">
          <div className="ai-quota-strip-row">
            <span>{quota.planName}</span>
            <strong>{quota.creditsRemaining.toLocaleString()} credits</strong>
          </div>
          <div className="ai-quota-bar" aria-hidden="true">
            <i style={{ width: `${pctRemaining}%` }} />
          </div>
        </div>
      )}

      {tab === 'chat' ? (
        <div className="ai-chat-body">
          {!keyConfigured && (
            <div className="ai-notice-banner" role="status" data-testid="ai-key-notice">
              <ShieldCheck size={15} />
              <span>
                Server <code>GEMINI_API_KEY</code> is not set yet. Configure it in{' '}
                <strong>Settings &gt; Secrets</strong> to run live Gemini responses; quota metering
                and on-the-spot billing controls below are active.
              </span>
            </div>
          )}

          <div className="ai-messages-scroll">
            {turns.length === 0 ? (
              <div className="ai-empty-state">
                {!showSampleBoard && (
                  <>
                    <p>
                      Ask anything or command the 3D scene directly: isolate organs, switch Male/Female
                      anatomy, slice cross-sections, or jump to quizzes and clinical walkthroughs.
                    </p>
                    <div className="ai-starter-list">
                      {starterPrompts.map((p) => (
                        <button
                          key={p}
                          type="button"
                          className="ai-starter-btn"
                          onClick={() => void sendPrompt(p)}
                          disabled={sending}
                        >
                          <Zap size={13} />
                          <span>{p}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                <div className={showSampleBoard ? 'pt-0.5' : 'mt-3 border-t border-slate-200 pt-3 pb-1'}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold leading-tight text-slate-700">
                      Interactive Visual Diagram Preview
                    </span>
                    <button
                      type="button"
                      data-testid="toggle-sample-diagram-btn"
                      onClick={() => setShowSampleBoard((v) => !v)}
                      className="shrink-0 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-50"
                    >
                      {showSampleBoard ? 'Back to Prompts' : 'Open Diagram Board'}
                    </button>
                  </div>
                  {showSampleBoard && (
                    <div className="mt-2.5 space-y-2">
                      <div className="flex flex-wrap gap-1">
                        {CURATED_DEMO_VISUAL_LESSONS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setSampleBoardId(preset.id)}
                            className={`rounded border px-2 py-1 text-[10px] font-medium ${
                              sampleBoardId === preset.id
                                ? 'border-teal-800 bg-teal-800 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      {(() => {
                        const activePreset =
                          CURATED_DEMO_VISUAL_LESSONS.find((p) => p.id === sampleBoardId) ??
                          CURATED_DEMO_VISUAL_LESSONS[0];
                        return (
                          <AiVisualBoard
                            spec={activePreset.spec}
                            selectedConceptId={selectedConcept?.id}
                            compact
                            onFocusConceptQuery={(q) => {
                              void onExecuteActions([
                                { type: 'focus_structure', query: q, isolate: false },
                              ]);
                            }}
                            onOpenModal={() =>
                              setExpandedVisualSpec({
                                spec: activePreset.spec,
                                query: activePreset.label,
                              })
                            }
                          />
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              turns.map((turn) => (
                <div key={turn.id} className={`ai-msg ai-msg-${turn.role}`}>
                  <p className="ai-msg-text">{turn.text}</p>
                  {turn.appliedActions && turn.appliedActions.length > 0 && (
                    <div className="ai-action-traces">
                      {turn.appliedActions.map((act, idx) => (
                        <span key={`${turn.id}-act-${idx}`} className="ai-action-chip">
                          <CheckCircle2 size={12} />
                          {act}
                        </span>
                      ))}
                    </div>
                  )}
                  {turn.visualTeachingSpec && (
                    <div className="mt-2.5">
                      <AiVisualBoard
                        spec={turn.visualTeachingSpec}
                        contextQuery={turn.promptTopic}
                        selectedConceptId={selectedConcept?.id}
                        compact
                        onFocusConceptQuery={(q) => {
                          void onExecuteActions([
                            { type: 'focus_structure', query: q, isolate: false },
                          ]);
                        }}
                        onOpenModal={() =>
                          setExpandedVisualSpec({
                            spec: turn.visualTeachingSpec!,
                            query: turn.promptTopic,
                          })
                        }
                      />
                    </div>
                  )}
                  {turn.studyTip && (
                    <p className="ai-study-tip">
                      <strong>Study pearl:</strong> {turn.studyTip}
                    </p>
                  )}
                  {turn.role === 'error' && quota?.status !== 'active_subscription' && (
                    <button
                      type="button"
                      className="ai-inline-upgrade-btn"
                      onClick={() => setTab('quota')}
                    >
                      Open Quota & On-The-Spot Plan
                    </button>
                  )}
                  {turn.followUps && turn.followUps.length > 0 && (
                    <div className="ai-followups">
                      {turn.followUps.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => void sendPrompt(f)}
                          disabled={sending}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  )}
                  {turn.role === 'assistant' && turn.promptTopic && onLaunchStudioTopic && (
                    <button
                      type="button"
                      className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                      onClick={() =>
                        onLaunchStudioTopic(turn.promptTopic!, { autoplay: true, record: false })
                      }
                    >
                      <Film size={12} /> Turn into 3D Lecture in Studio
                    </button>
                  )}
                  {typeof turn.creditsCharged === 'number' && (
                    <span className="ai-msg-meter">
                      Metered usage: {turn.creditsCharged.toLocaleString()} credits
                    </span>
                  )}
                </div>
              ))
            )}
            {sending && (
              <div className="ai-msg ai-msg-loading" role="status">
                Thinking & preparing 3D actions…
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          <form
            className="ai-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              void sendPrompt();
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask or command (e.g. Isolate uterus, Cut sagittal…)"
              aria-label="Ask AI Anatomy Navigator"
              data-testid="ai-navigator-input"
              maxLength={600}
              disabled={sending}
            />
            <Button
              type="submit"
              data-testid="ai-navigator-send"
              disabled={sending || !input.trim()}
              aria-label="Send prompt"
            >
              <Send size={15} />
            </Button>
          </form>
        </div>
      ) : (
        <div className="ai-quota-body" data-testid="ai-quota-panel">
          <div className="ai-arch-note">
            <CreditCard size={15} />
            <div>
              <strong>Metered AI Credit Add-Ons (Separate from Platform Subscriptions)</strong>
              <p>
                AI credits fund metered Gemini 3D assistant queries only and are provisioned solely
                after verified server webhook confirmation (<code>/api/billing/webhook</code>{' '}
                or dev preview webhook). Refunded transactions revoke granted credits. See{' '}
                <a href="#/pricing" className="underline">
                  Plans &amp; Pricing
                </a>
                .
              </p>
            </div>
          </div>

          {(billingMessage || billingStatusMessage) && (
            <div className="ai-billing-feedback" role="status" data-testid="ai-billing-feedback">
              {billingMessage || billingStatusMessage}
            </div>
          )}

          {referralAttribution && (
            <div className="mb-2.5 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-2 text-[11px] text-teal-950">
              Educator referral active: <strong>{referralAttribution.displayName}</strong> (
              <code>{referralAttribution.referralCode}</code>) will be credited on checkout.
            </div>
          )}

          {loadingEntitlement && !quota ? (
            <p className="ai-loading-note">Loading server entitlement status…</p>
          ) : (
            <div className="ai-plan-list">
              {plans.map((plan) => {
                const isCurrent = quota?.planId === plan.id;
                const isPaid = plan.id !== 'free_preview';
                return (
                  <div
                    key={plan.id}
                    className={`ai-plan-card ${isCurrent ? 'is-current' : ''}`}
                    data-testid={`ai-plan-${plan.id}`}
                  >
                    <div className="ai-plan-head">
                      <strong>{plan.name}</strong>
                      <span className="ai-plan-price">{plan.priceLabel}</span>
                    </div>
                    <p className="ai-plan-desc">{plan.summary}</p>
                    <div className="ai-plan-meta">
                      <span>{plan.creditsIncluded.toLocaleString()} credits</span>
                      <span>~{plan.estimatedQueries} queries</span>
                    </div>
                    {isPaid ? (
                      <Button
                        type="button"
                        className="ai-plan-action-btn"
                        disabled={activatingPlanId === plan.id}
                        data-testid={`activate-plan-${plan.id}`}
                        onClick={() => void handleCheckoutOrPreviewActivate(plan.id)}
                      >
                        {activatingPlanId === plan.id
                          ? 'Provisioning quota…'
                          : canLaunchHostedOrEmbeddedCheckout
                            ? 'Continue to Checkout'
                            : devPreviewEligible
                              ? 'Test Webhook Purchase & Unlock'
                              : 'Continue to Checkout'}
                      </Button>
                    ) : (
                      <span className="ai-plan-status-tag">
                        {quota?.requireSubscription ? 'Disabled (Strict Paid Mode)' : 'Active Starter Cap'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {quota && quota.transactions.length > 0 && (
            <div className="ai-tx-history" data-testid="ai-tx-history">
              <h4>Provisioned Quota Ledger</h4>
              {quota.transactions.map((tx) => (
                <div key={tx.id} className="ai-tx-row">
                  <span>
                    {tx.planId} · <code>{tx.id}</code>
                  </span>
                  <strong>+{tx.creditsGranted.toLocaleString()} cr</strong>
                </div>
              ))}
            </div>
          )}

          <div className="ai-quota-foot">
            <button
              type="button"
              className="ai-refresh-btn"
              onClick={() => void fetchEntitlement()}
              disabled={loadingEntitlement}
            >
              <RotateCcw size={13} />
              Refresh server quota
            </button>
          </div>
        </div>
      )}

      {expandedVisualSpec && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Expanded Visual Teaching Board"
        >
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-2">
              <strong className="text-sm font-semibold text-slate-900">
                Interactive Teaching Diagram &amp; Microanatomy Correlation
              </strong>
              <button
                type="button"
                onClick={() => setExpandedVisualSpec(null)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <X size={14} /> Close
              </button>
            </div>
            <AiVisualBoard
              spec={expandedVisualSpec.spec}
              contextQuery={expandedVisualSpec.query}
              selectedConceptId={selectedConcept?.id}
              onFocusConceptQuery={(q) => {
                void onExecuteActions([{ type: 'focus_structure', query: q, isolate: false }]);
                setExpandedVisualSpec(null);
              }}
            />
          </div>
        </div>
      )}
    </aside>
  );
}
