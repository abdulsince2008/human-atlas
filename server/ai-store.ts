import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  AI_SUBSCRIPTION_PLANS,
  canSpendCredits,
  estimateReserveCredits,
  getPlanById,
  provisionQuotaFromPayment,
  settleUsageCredits,
  toPublicQuotaSummary,
  type EntitlementAccount,
  type PublicQuotaSummary,
  type SubscriptionPlanId,
  type TokenUsageMetrics,
  type VerifiedPaymentEvent,
} from '../app/ai/quota';
import {
  buildAiSystemPrompt,
  validateAndNormalizeAiResponse,
  type AiExplorerContext,
  type AiNavigatorResponsePayload,
} from '../app/ai/navigator-contract';
import {
  buildAiDirectorSystemPrompt,
  estimateDirectorReserveCredits,
  type AiDirectorRequest,
} from '../app/ai/presentation-director';
import { getAsyncBillingStore } from './billing-store';

export const AI_MODEL_NAME = 'gemini-4-hydrogen';

const SIGNING_SECRET =
  process.env.AI_QUOTA_SIGNING_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const INTERNAL_DEV_WEBHOOK_SECRET =
  process.env.AI_BILLING_WEBHOOK_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export function getWebhookSecret(): { secret: string; configuredViaEnv: boolean } {
  const envSecret = process.env.AI_BILLING_WEBHOOK_SECRET?.trim();
  if (envSecret) {
    return { secret: envSecret, configuredViaEnv: true };
  }
  return { secret: INTERNAL_DEV_WEBHOOK_SECRET, configuredViaEnv: false };
}

export function isSubscriptionRequiredByDefault(): boolean {
  return process.env.AI_REQUIRE_SUBSCRIPTION?.trim().toLowerCase() === 'true';
}

export function isProductionMode(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.AI_BILLING_LIVE?.trim().toLowerCase() === 'true';
}

function hmacSign(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

export function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signAccountToken(accountId: string, issuedAt = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ accountId, issuedAt }), 'utf8').toString('base64url');
  const sig = hmacSign(body, SIGNING_SECRET);
  return `${body}.${sig}`;
}

export function verifyAccountToken(token: string | undefined | null): { accountId: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = hmacSign(body, SIGNING_SECRET);
  if (!safeEqualStrings(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      accountId?: unknown;
    };
    if (typeof parsed.accountId === 'string' && /^acct_[a-zA-Z0-9_-]{8,64}$/.test(parsed.accountId)) {
      return { accountId: parsed.accountId };
    }
    return null;
  } catch {
    return null;
  }
}

export function signWebhookPayload(rawPayload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(rawPayload).digest('hex');
}

export function verifyWebhookSignature(
  rawPayload: string,
  providedSignatureHeader: string | undefined,
  secret: string,
): boolean {
  if (!providedSignatureHeader || !secret) return false;
  const normalized = providedSignatureHeader.replace(/^sha256=/i, '').trim();
  const expected = signWebhookPayload(rawPayload, secret);
  return safeEqualStrings(normalized, expected);
}

export interface BillingProviderAdapter {
  readonly providerId: string;
  readonly displayName: string;
  createCheckoutSession(params: {
    accountId: string;
    planId: SubscriptionPlanId;
    originUrl: string;
  }): {
    checkoutSessionId: string;
    provider: string;
    planId: SubscriptionPlanId;
    amountUsdCents: number;
    creditsToProvision: number;
    checkoutUrl: string | null;
    webhookEndpoint: string;
    devPreviewEligible: boolean;
    integrationNote: string;
  };
}

export const defaultBillingAdapter: BillingProviderAdapter = {
  providerId: 'webhook_on_demand',
  displayName: 'On-Demand Webhook Billing',
  createCheckoutSession({ accountId, planId }) {
    const plan = getPlanById(planId);
    if (!plan || plan.id === 'free_preview') {
      throw new Error(`Cannot create checkout session for non-paid plan "${planId}".`);
    }
    const checkoutSessionId = `cs_${crypto.randomBytes(12).toString('hex')}`;
    const devPreviewEligible = !isProductionMode();
    return {
      checkoutSessionId,
      provider: this.providerId,
      planId: plan.id,
      amountUsdCents: plan.priceUsdCents,
      creditsToProvision: plan.creditsIncluded,
      checkoutUrl: null,
      webhookEndpoint: '/api/ai/billing/webhook',
      devPreviewEligible,
      integrationNote: devPreviewEligible
        ? `Ready for payment webhook confirmation. Attach Stripe/LemonSqueezy checkoutUrl here in production; in local preview, verified webhook provisioning can be triggered for ${accountId}.`
        : 'Configure external payment gateway checkoutUrl and AI_BILLING_WEBHOOK_SECRET in server environment.',
    };
  },
};

// In-memory short-window burst rate-limit tracker (sliding 60s window)
const rateLimitWindow = new Map<string, number[]>();

export async function getOrCreateAccount(
  accountId?: string,
  options?: { firebaseUid?: string | null; customerEmail?: string | null },
): Promise<{
  account: EntitlementAccount;
  bearerToken: string;
  isNew: boolean;
}> {
  const store = await getAsyncBillingStore();
  const { account: billingRec, isNew } = await store.getOrCreateAccount(accountId, {
    requireSubscriptionByDefault: isSubscriptionRequiredByDefault(),
    firebaseUid: options?.firebaseUid,
    customerEmail: options?.customerEmail,
  });
  return {
    account: await store.toLegacyAiEntitlementAccount(billingRec),
    bearerToken: signAccountToken(billingRec.accountId),
    isNew,
  };
}

export async function getQuotaSummaryForAccount(accountId: string): Promise<PublicQuotaSummary> {
  const { account } = await getOrCreateAccount(accountId);
  return toPublicQuotaSummary(account);
}

export function checkAndRecordRateLimit(accountId: string, nowMs = Date.now()): boolean {
  const windowMs = 60_000;
  const maxPerMinute = 15;
  if (rateLimitWindow.size > 500) {
    for (const [key, timestamps] of rateLimitWindow.entries()) {
      const fresh = timestamps.filter((ts) => nowMs - ts < windowMs);
      if (fresh.length === 0) {
        rateLimitWindow.delete(key);
      } else {
        rateLimitWindow.set(key, fresh);
      }
    }
  }
  const recent = (rateLimitWindow.get(accountId) ?? []).filter((ts) => nowMs - ts < windowMs);
  if (recent.length >= maxPerMinute) {
    rateLimitWindow.set(accountId, recent);
    return false;
  }
  recent.push(nowMs);
  rateLimitWindow.set(accountId, recent);
  return true;
}

export async function applyVerifiedPaymentToLedger(payment: VerifiedPaymentEvent): Promise<{
  ok: boolean;
  alreadyProcessed: boolean;
  summary?: PublicQuotaSummary;
  transactionId?: string;
  error?: string;
}> {
  const store = await getAsyncBillingStore();
  const { account } = await getOrCreateAccount(payment.accountId);
  const result = provisionQuotaFromPayment(account, payment);
  if (result.error) {
    return { ok: false, alreadyProcessed: false, error: result.error };
  }
  if (result.alreadyProcessed) {
    return {
      ok: true,
      alreadyProcessed: true,
      summary: toPublicQuotaSummary(result.account),
      transactionId: result.transaction?.id,
    };
  }

  const plan = getPlanById(payment.planId)!;
  const persisted = await store.applyAiQuotaPurchase({
    accountId: account.accountId,
    provider: payment.provider || 'billing_webhook',
    providerEventId: payment.providerEventId.trim(),
    aiPlanId: plan.id,
    amountCents: payment.amountUsdCents,
    creditsGranted: plan.creditsIncluded,
    validityDays: plan.validityDays,
    paidAt: payment.paidAt ?? Date.now(),
  });
  await store.recordProcessedWebhookEvent({
    eventId: payment.providerEventId.trim(),
    eventType: 'ai.quota.purchased',
    provider: payment.provider || 'billing_webhook',
    occurredAt: payment.paidAt ?? Date.now(),
    accountId: account.accountId,
    outcome: 'provisioned',
    summary: `Provisioned ${plan.id} (${plan.creditsIncluded} credits)`,
  });

  const updated = (await store.getAccount(account.accountId))!;
  return {
    ok: true,
    alreadyProcessed: persisted.alreadyProcessed,
    summary: toPublicQuotaSummary(await store.toLegacyAiEntitlementAccount(updated)),
    transactionId: persisted.transaction.id,
  };
}

let cachedGenAiClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  if (!apiKey) return null;
  if (!cachedGenAiClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedGenAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedGenAiClient;
}

const AI_NAVIGATOR_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Concise, scientifically accurate student-facing explanation (2-5 sentences).',
    },
    studyTip: {
      type: Type.STRING,
      description: 'Optional crisp exam or dissection pearl relevant to the question.',
    },
    followUpSuggestions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Up to 3 short follow-up prompts the student can tap next.',
    },
    actions: {
      type: Type.ARRAY,
      description: 'Typed 3D Explorer actions to execute immediately.',
      items: {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            description:
              'One of: switch_sex, focus_structure, hide_structure, color_structures, set_systems, set_camera_view, set_render_mode, surgical_dissection, play_animation, speak_narration, launch_presentation, reset_view, open_activity',
          },
          sex: { type: Type.STRING, description: 'male or female when type is switch_sex' },
          query: {
            type: Type.STRING,
            description: 'Structure name or FMA ID when type is focus_structure or hide_structure',
          },
          isolate: { type: Type.BOOLEAN, description: 'Isolate selected structure in 3D' },
          ghost: { type: Type.BOOLEAN, description: 'Make surrounding structures translucent' },
          entries: {
            type: Type.ARRAY,
            description: 'Color-coding entries when type is color_structures',
            items: {
              type: Type.OBJECT,
              properties: {
                query: { type: Type.STRING },
                hex: { type: Type.STRING },
              },
              required: ['query', 'hex'],
            },
          },
          clearExisting: { type: Type.BOOLEAN },
          mode: {
            type: Type.STRING,
            description: 'only, show, hide, all, organs, or skeleton when type is set_systems',
          },
          systems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'SystemIds for set_systems',
          },
          view: {
            type: Type.STRING,
            description: 'three-quarter, front, back, left, or right when type is set_camera_view',
          },
          ghostSurroundings: { type: Type.BOOLEAN },
          xrayOpacity: { type: Type.NUMBER, description: '0.05 to 1.0' },
          explode: { type: Type.NUMBER, description: '0.0 to 1.0' },
          clipAxis: { type: Type.STRING, description: 'x, y, z, or none' },
          clipOffset: { type: Type.NUMBER, description: '0.0 to 1.0' },
          visualizationMode: {
            type: Type.STRING,
            description: 'natural, system_highlight, tissue_classification, or regional_brain',
          },
          regionId: {
            type: Type.STRING,
            description: 'Surgical dissection regionId when type is surgical_dissection',
          },
          peeledLayerCount: {
            type: Type.INTEGER,
            description: '0 to 4 peeled anatomical layers when type is surgical_dissection',
          },
          animationId: {
            type: Type.STRING,
            description: 'Rigid animation ID when type is play_animation',
          },
          playing: { type: Type.BOOLEAN },
          speed: { type: Type.NUMBER, description: '0.25 to 2.0 animation speed' },
          text: { type: Type.STRING, description: 'Narration text when type is speak_narration' },
          topic: {
            type: Type.STRING,
            description: 'Presentation topic when type is launch_presentation',
          },
          autoplay: { type: Type.BOOLEAN },
          record: { type: Type.BOOLEAN },
          route: {
            type: Type.STRING,
            description:
              'learn, quiz, practical-lab, relationships, physiology, histology, clinical, present, syllabus, or systems',
          },
          targetId: { type: Type.STRING },
          label: { type: Type.STRING },
        },
        required: ['type'],
      },
    },
  },
  required: ['reply', 'actions', 'followUpSuggestions'],
};

const AI_DIRECTOR_GENAI_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Crisp presentation title (4-10 words).' },
    subtitle: { type: Type.STRING, description: 'Short subtitle specifying focus.' },
    category: {
      type: Type.STRING,
      description: 'anatomical, pathophysiology, or surgical_education',
    },
    mechanismDomain: {
      type: Type.STRING,
      description:
        'anatomical_relationships, cardiovascular_pathophysiology, neurological_pathway, vascular_hemodynamics, or surgical_regional',
    },
    region: { type: Type.STRING },
    difficultyLevel: {
      type: Type.STRING,
      description: 'Foundational / Pre-Medical, MBBS / Allied Health, or Advanced Regional',
    },
    recommendedSex: { type: Type.STRING, description: 'male or female' },
    summary: { type: Type.STRING },
    learningObjectives: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    mechanismProfile: {
      type: Type.OBJECT,
      properties: {
        normalAnatomy: { type: Type.STRING },
        mechanism: { type: Type.STRING },
        structuralConsequences: { type: Type.STRING },
        functionalConsequences: { type: Type.STRING },
        clinicalCorrelations: { type: Type.STRING },
        datasetLimitations: { type: Type.STRING },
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
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          stageRole: { type: Type.STRING },
          durationSec: { type: Type.INTEGER },
          captionText: { type: Type.STRING },
          narrationText: { type: Type.STRING },
          keyLearningPoint: { type: Type.STRING },
          cameraView: { type: Type.STRING },
          autoRotate: { type: Type.BOOLEAN },
          visibleSystems: { type: Type.ARRAY, items: { type: Type.STRING } },
          selectedStructureQueries: { type: Type.ARRAY, items: { type: Type.STRING } },
          hiddenStructureQueries: { type: Type.ARRAY, items: { type: Type.STRING } },
          surgicalRegionId: { type: Type.STRING },
          peeledLayerCount: { type: Type.INTEGER },
          isolate: { type: Type.BOOLEAN },
          ghostSurroundings: { type: Type.BOOLEAN },
          explode: { type: Type.NUMBER },
          clipAxis: { type: Type.STRING },
          clipOffset: { type: Type.NUMBER },
          colorCallouts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                query: { type: Type.STRING },
                hex: { type: Type.STRING },
              },
              required: ['query', 'hex'],
            },
          },
          annotations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                detail: { type: Type.STRING },
                anchorQuery: { type: Type.STRING },
                tone: { type: Type.STRING },
              },
              required: ['label'],
            },
          },
          assessmentCheck: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              correctIndex: { type: Type.INTEGER },
              explanation: { type: Type.STRING },
            },
            required: ['question', 'options', 'correctIndex', 'explanation'],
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

export interface NavigateAiResult {
  status: number;
  ok: boolean;
  code?: string;
  error?: string;
  payload?: AiNavigatorResponsePayload;
  usage?: TokenUsageMetrics & { creditsCharged: number };
  quota: PublicQuotaSummary;
}

export async function executeAiNavigationTurn(params: {
  accountId: string;
  prompt: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  context: AiExplorerContext;
}): Promise<NavigateAiResult> {
  const { account } = await getOrCreateAccount(params.accountId);
  const reserveCost = estimateReserveCredits(params.prompt);
  const gate = canSpendCredits(account, reserveCost);

  if (!gate.allowed) {
    return {
      status: 402,
      ok: false,
      code: gate.reason ?? 'QUOTA_EXHAUSTED',
      error:
        gate.reason === 'SUBSCRIPTION_REQUIRED'
          ? 'An active AI subscription pack is required. Activate a plan below to purchase your quota on the spot.'
          : 'Your AI study quota is exhausted. Top up or renew a student pack to continue.',
      quota: toPublicQuotaSummary(account),
    };
  }

  if (!checkAndRecordRateLimit(account.accountId)) {
    return {
      status: 429,
      ok: false,
      code: 'RATE_LIMITED',
      error: 'Too many requests in a short window. Please wait a few seconds before asking again.',
      quota: toPublicQuotaSummary(account),
    };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      status: 503,
      ok: false,
      code: 'AI_KEY_NOT_CONFIGURED',
      error:
        'GEMINI_API_KEY is not configured in the server environment yet. Set GEMINI_API_KEY in Settings > Secrets to enable live Gemini 3D guidance.',
      quota: toPublicQuotaSummary(account),
    };
  }

  const systemInstruction = buildAiSystemPrompt(params.context);
  const historyLines = (params.history ?? [])
    .slice(-4)
    .map((h) => `${h.role === 'user' ? 'Student' : 'Assistant'}: ${h.text.slice(0, 350)}`)
    .join('\n');

  const userContents = historyLines
    ? `Recent conversation:\n${historyLines}\n\nStudent request: ${params.prompt}`
    : params.prompt;

  try {
    const response = await ai.models.generateContent({
      model: AI_MODEL_NAME,
      contents: userContents,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: AI_NAVIGATOR_RESPONSE_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return {
        status: 502,
        ok: false,
        code: 'AI_EMPTY_RESPONSE',
        error: 'Gemini returned an empty response. Quota was not charged.',
        quota: toPublicQuotaSummary(account),
      };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      parsedJson = { reply: rawText, actions: [], followUpSuggestions: [] };
    }

    const normalizedPayload = validateAndNormalizeAiResponse(parsedJson);
    const meta = response.usageMetadata;
    const usageMetrics: TokenUsageMetrics = {
      promptTokens: meta?.promptTokenCount ?? Math.ceil((systemInstruction.length + userContents.length) / 4),
      candidatesTokens: meta?.candidatesTokenCount ?? Math.ceil(rawText.length / 4),
      totalTokens:
        meta?.totalTokenCount ??
        Math.ceil((systemInstruction.length + userContents.length + rawText.length) / 4),
    };

    const settled = settleUsageCredits(account, usageMetrics);
    const billingStore = await getAsyncBillingStore();
    await billingStore.saveAiUsageSettlement(
      account.accountId,
      settled.account.creditsUsed,
      settled.account.queriesUsed,
    );

    return {
      status: 200,
      ok: true,
      payload: normalizedPayload,
      usage: {
        ...usageMetrics,
        creditsCharged: settled.creditsCharged,
      },
      quota: toPublicQuotaSummary(settled.account),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upstream Gemini request failed.';
    const lower = message.toLowerCase();
    if (lower.includes('permission_denied') || lower.includes('403') || lower.includes('api_key_invalid')) {
      return {
        status: 502,
        ok: false,
        code: 'AI_KEY_INVALID',
        error:
          'The server Gemini API key was rejected (403/invalid). Please check GEMINI_API_KEY in Settings > Secrets. Your quota was not charged.',
        quota: toPublicQuotaSummary(account),
      };
    }
    if (lower.includes('resource_exhausted') || lower.includes('429')) {
      return {
        status: 429,
        ok: false,
        code: 'UPSTREAM_RATE_LIMIT',
        error: 'Gemini rate/quota limit reached upstream. Please try again shortly. Your quota was not charged.',
        quota: toPublicQuotaSummary(account),
      };
    }
    return {
      status: 502,
      ok: false,
      code: 'AI_UPSTREAM_ERROR',
      error: `AI request could not be completed (${message}). Your quota was not charged.`,
      quota: toPublicQuotaSummary(account),
    };
  }
}

export interface DirectPresentationAiResult {
  status: number;
  ok: boolean;
  code?: string;
  error?: string;
  draft?: Record<string, unknown>;
  usage?: TokenUsageMetrics & { creditsCharged: number };
  quota: PublicQuotaSummary;
}

export async function executeAiDirectorTurn(params: {
  accountId: string;
  request: AiDirectorRequest;
}): Promise<DirectPresentationAiResult> {
  const { account } = await getOrCreateAccount(params.accountId);
  const reserveCost = estimateDirectorReserveCredits(params.request.stepCount);
  const gate = canSpendCredits(account, reserveCost);

  if (!gate.allowed) {
    return {
      status: 402,
      ok: false,
      code: gate.reason ?? 'QUOTA_EXHAUSTED',
      error:
        gate.reason === 'SUBSCRIPTION_REQUIRED'
          ? 'An active AI subscription pack is required to generate 3D lectures.'
          : 'Your AI study quota is insufficient for a multi-step 3D lecture. Top up a pack to continue.',
      quota: toPublicQuotaSummary(account),
    };
  }

  if (!checkAndRecordRateLimit(account.accountId)) {
    return {
      status: 429,
      ok: false,
      code: 'RATE_LIMITED',
      error: 'Too many requests in a short window. Please wait a few seconds before directing another lecture.',
      quota: toPublicQuotaSummary(account),
    };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      status: 503,
      ok: false,
      code: 'AI_KEY_NOT_CONFIGURED',
      error:
        'GEMINI_API_KEY is not configured in the server environment yet. Set GEMINI_API_KEY in Settings > Secrets to enable AI 3D Lecture Directing.',
      quota: toPublicQuotaSummary(account),
    };
  }

  const systemInstruction = buildAiDirectorSystemPrompt(params.request);
  const userContents = `Direct a guided 3D anatomy presentation and narration script about: ${params.request.topic}`;

  try {
    const response = await ai.models.generateContent({
      model: AI_MODEL_NAME,
      contents: userContents,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: AI_DIRECTOR_GENAI_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return {
        status: 502,
        ok: false,
        code: 'AI_EMPTY_RESPONSE',
        error: 'Gemini returned an empty lecture draft. Quota was not charged.',
        quota: toPublicQuotaSummary(account),
      };
    }

    let draft: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Expected JSON object.');
      }
      draft = parsed as Record<string, unknown>;
    } catch {
      return {
        status: 502,
        ok: false,
        code: 'AI_INVALID_JSON',
        error: 'AI Director output could not be parsed as valid JSON. Quota was not charged.',
        quota: toPublicQuotaSummary(account),
      };
    }

    const meta = response.usageMetadata;
    const usageMetrics: TokenUsageMetrics = {
      promptTokens: meta?.promptTokenCount ?? Math.ceil((systemInstruction.length + userContents.length) / 4),
      candidatesTokens: meta?.candidatesTokenCount ?? Math.ceil(rawText.length / 4),
      totalTokens:
        meta?.totalTokenCount ??
        Math.ceil((systemInstruction.length + userContents.length + rawText.length) / 4),
    };

    const settled = settleUsageCredits(account, usageMetrics);
    const billingStore = await getAsyncBillingStore();
    await billingStore.saveAiUsageSettlement(
      account.accountId,
      settled.account.creditsUsed,
      settled.account.queriesUsed,
    );

    return {
      status: 200,
      ok: true,
      draft,
      usage: {
        ...usageMetrics,
        creditsCharged: settled.creditsCharged,
      },
      quota: toPublicQuotaSummary(settled.account),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upstream Gemini request failed.';
    const lower = message.toLowerCase();
    if (lower.includes('permission_denied') || lower.includes('403') || lower.includes('api_key_invalid')) {
      return {
        status: 502,
        ok: false,
        code: 'AI_KEY_INVALID',
        error:
          'The server Gemini API key was rejected (403/invalid). Please check GEMINI_API_KEY in Settings > Secrets. Your quota was not charged.',
        quota: toPublicQuotaSummary(account),
      };
    }
    if (lower.includes('resource_exhausted') || lower.includes('429')) {
      return {
        status: 429,
        ok: false,
        code: 'UPSTREAM_RATE_LIMIT',
        error: 'Gemini rate/quota limit reached upstream. Please try again shortly. Your quota was not charged.',
        quota: toPublicQuotaSummary(account),
      };
    }
    return {
      status: 502,
      ok: false,
      code: 'AI_UPSTREAM_ERROR',
      error: `AI Director request could not be completed (${message}). Your quota was not charged.`,
      quota: toPublicQuotaSummary(account),
    };
  }
}

export function getPublicPlansCatalog() {
  return AI_SUBSCRIPTION_PLANS;
}
