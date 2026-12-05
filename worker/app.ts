import {
  AI_SUBSCRIPTION_PLANS,
  canSpendCredits,
  estimateReserveCredits,
  getPlanById,
  provisionQuotaFromPayment,
  settleUsageCredits,
  toPublicQuotaSummary,
  type SubscriptionPlanId,
  type TokenUsageMetrics,
  type VerifiedPaymentEvent,
} from '../app/ai/quota';
import {
  buildAiSystemPrompt,
  validateAndNormalizeAiResponse,
  type AiExplorerContext,
} from '../app/ai/navigator-contract';
import {
  AI_DIRECTOR_REST_SCHEMA,
  buildAiDirectorSystemPrompt,
  estimateDirectorReserveCredits,
  type AiDirectorRequest,
} from '../app/ai/presentation-director';
import {
  ACQUISITION_PUBLIC_STATUS,
  validateAcquisitionEnquiryInput,
  type AcquisitionPublicConfig,
} from '../app/commercial/acquisition';
import {
  buildTeacherReferralDashboardSummary,
  normalizeReferralCode,
  resolveReferralTier,
  suggestReferralCode,
  type PublicReferralAttributionInfo,
} from '../app/commercial/referral-program';
import type { EdgeEnv } from './cf-types';
import { D1BillingStore } from './d1-billing-store';
import {
  getCommercialRuntimeSnapshotEdge,
  createHostedPortalSessionEdge,
  createWhopCheckoutConfigurationEdge,
  signBillingWebhookEdge,
  verifyAndProcessBillingWebhookEdge,
  type PriceCatalogTarget,
} from './edge-billing-service';
import {
  hmacSha256Hex,
  randomHexId,
  safeEqualStrings,
  signAccountTokenEdge,
  verifyAccountTokenEdge,
  verifyFirebaseIdTokenEdge,
} from './edge-crypto';

export const AI_MODEL_NAME = 'gemini-4-hydrogen';
const SESSION_COOKIE_NAME = 'a360_ai_sid';
const MAX_JSON_BODY_BYTES = 262_144;

// Lazily initialized per-isolate ephemeral keys used strictly in local/sandbox preview when env secrets are unset.
// Never call crypto.getRandomValues() at module global scope (Cloudflare Workers forbids RNG during startup, code 10021).
let ephemeralSandboxSigningSecret: string | null = null;
let ephemeralSandboxWebhookSecret: string | null = null;

const AI_NAVIGATOR_REST_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: {
      type: 'STRING',
      description: 'Concise, scientifically accurate student-facing explanation (2-5 sentences).',
    },
    studyTip: {
      type: 'STRING',
      description: 'Optional crisp exam or dissection pearl relevant to the question.',
    },
    followUpSuggestions: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'Up to 3 short follow-up prompts the student can tap next.',
    },
    actions: {
      type: 'ARRAY',
      description: 'Typed 3D Explorer actions to execute immediately.',
      items: {
        type: 'OBJECT',
        properties: {
          type: {
            type: 'STRING',
            description:
              'One of: switch_sex, focus_structure, hide_structure, color_structures, set_systems, set_camera_view, set_render_mode, surgical_dissection, play_animation, speak_narration, launch_presentation, reset_view, open_activity',
          },
          sex: { type: 'STRING', description: 'male or female when type is switch_sex' },
          query: {
            type: 'STRING',
            description: 'Structure name or FMA ID when type is focus_structure or hide_structure',
          },
          isolate: { type: 'BOOLEAN', description: 'Isolate selected structure in 3D' },
          ghost: { type: 'BOOLEAN', description: 'Make surrounding structures translucent' },
          entries: {
            type: 'ARRAY',
            description: 'Color-coding entries when type is color_structures',
            items: {
              type: 'OBJECT',
              properties: {
                query: { type: 'STRING' },
                hex: { type: 'STRING' },
              },
              required: ['query', 'hex'],
            },
          },
          clearExisting: { type: 'BOOLEAN' },
          mode: {
            type: 'STRING',
            description: 'only, show, hide, all, organs, or skeleton when type is set_systems',
          },
          systems: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description: 'SystemIds for set_systems',
          },
          view: {
            type: 'STRING',
            description: 'three-quarter, front, back, left, or right when type is set_camera_view',
          },
          ghostSurroundings: { type: 'BOOLEAN' },
          xrayOpacity: { type: 'NUMBER', description: '0.05 to 1.0' },
          explode: { type: 'NUMBER', description: '0.0 to 1.0' },
          clipAxis: { type: 'STRING', description: 'x, y, z, or none' },
          clipOffset: { type: 'NUMBER', description: '0.0 to 1.0' },
          visualizationMode: {
            type: 'STRING',
            description: 'natural, system_highlight, tissue_classification, or regional_brain',
          },
          regionId: { type: 'STRING' },
          peeledLayerCount: { type: 'INTEGER' },
          animationId: { type: 'STRING' },
          playing: { type: 'BOOLEAN' },
          speed: { type: 'NUMBER' },
          text: { type: 'STRING' },
          topic: { type: 'STRING' },
          autoplay: { type: 'BOOLEAN' },
          record: { type: 'BOOLEAN' },
          route: {
            type: 'STRING',
            description:
              'learn, quiz, practical-lab, relationships, physiology, histology, clinical, present, syllabus, or systems',
          },
          targetId: { type: 'STRING' },
          label: { type: 'STRING' },
        },
        required: ['type'],
      },
    },
    visualTeachingSpec: {
      type: 'OBJECT',
      description:
        'Optional interactive teaching diagram, cascade flowchart, comparison matrix, and checkpoint question accompanying the explanation.',
      properties: {
        diagramType: {
          type: 'STRING',
          description: 'pathway_flow, layered_hierarchy, comparison_matrix, or mechanism_cascade',
        },
        title: { type: 'STRING' },
        subtitle: { type: 'STRING' },
        nodes: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              id: { type: 'STRING' },
              label: { type: 'STRING' },
              role: {
                type: 'STRING',
                description: 'origin, pathway, target, clinical, or outcome',
              },
              detail: { type: 'STRING' },
              conceptQuery: { type: 'STRING', description: 'Optional FMA ID or organ name' },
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
        comparison: {
          type: 'OBJECT',
          properties: {
            leftHeading: { type: 'STRING' },
            rightHeading: { type: 'STRING' },
            rows: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  label: { type: 'STRING' },
                  left: { type: 'STRING' },
                  right: { type: 'STRING' },
                },
                required: ['label', 'left', 'right'],
              },
            },
          },
          required: ['leftHeading', 'rightHeading', 'rows'],
        },
        checkpoint: {
          type: 'OBJECT',
          properties: {
            question: { type: 'STRING' },
            options: { type: 'ARRAY', items: { type: 'STRING' } },
            correctIndex: { type: 'INTEGER' },
            explanation: { type: 'STRING' },
          },
          required: ['question', 'options', 'correctIndex', 'explanation'],
        },
      },
      required: ['diagramType', 'title', 'nodes', 'edges'],
    },
  },
  required: ['reply', 'actions', 'followUpSuggestions'],
};

const ytSearchCache = new Map<string, { at: number; items: unknown[] }>();
let ytWindowResetAt = 0;
let ytRequestsInWindow = 0;

const rateLimitWindow = new Map<string, number[]>();

function checkAndRecordRateLimit(accountId: string, nowMs = Date.now()): boolean {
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

const enquiryRateLimitWindow = new Map<string, number[]>();

function checkEnquiryRateLimit(clientKey: string, nowMs = Date.now()): boolean {
  const windowMs = 600_000; // 10 minutes
  const maxPerWindow = 5;
  if (enquiryRateLimitWindow.size > 500) {
    for (const [k, ts] of enquiryRateLimitWindow.entries()) {
      const fresh = ts.filter((t) => nowMs - t < windowMs);
      if (fresh.length === 0) enquiryRateLimitWindow.delete(k);
      else enquiryRateLimitWindow.set(k, fresh);
    }
  }
  const key = `acq:${clientKey || 'anon'}`;
  const recent = (enquiryRateLimitWindow.get(key) ?? []).filter((t) => nowMs - t < windowMs);
  if (recent.length >= maxPerWindow) {
    enquiryRateLimitWindow.set(key, recent);
    return false;
  }
  recent.push(nowMs);
  enquiryRateLimitWindow.set(key, recent);
  return true;
}

function isProductionMode(env: EdgeEnv): boolean {
  return (
    env.NODE_ENV?.trim().toLowerCase() === 'production' ||
    env.BILLING_ENVIRONMENT?.trim().toLowerCase() === 'production' ||
    env.AI_BILLING_LIVE?.trim().toLowerCase() === 'true'
  );
}

function isSubscriptionRequiredByDefault(env: EdgeEnv): boolean {
  return env.AI_REQUIRE_SUBSCRIPTION?.trim().toLowerCase() === 'true';
}

function getSigningSecret(env: EdgeEnv): { secret: string; ok: boolean } {
  const configured = env.AI_QUOTA_SIGNING_SECRET?.trim();
  if (configured) {
    return { secret: configured, ok: true };
  }
  if (isProductionMode(env)) {
    return { secret: '', ok: false };
  }
  if (!ephemeralSandboxSigningSecret) {
    ephemeralSandboxSigningSecret = randomHexId(32);
  }
  return { secret: ephemeralSandboxSigningSecret, ok: true };
}

function getAiWebhookSecret(env: EdgeEnv): { secret: string; configuredViaEnv: boolean } {
  const configured = env.AI_BILLING_WEBHOOK_SECRET?.trim();
  if (configured) {
    return { secret: configured, configuredViaEnv: true };
  }
  if (!ephemeralSandboxWebhookSecret) {
    ephemeralSandboxWebhookSecret = randomHexId(32);
  }
  return { secret: ephemeralSandboxWebhookSecret, configuredViaEnv: false };
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function buildSessionCookieHeader(signedToken: string): string {
  return [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(signedToken)}`,
    'Path=/',
    'Max-Age=2592000',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
  ].join('; ');
}

function verifySameOriginOrHeader(request: Request): boolean {
  if (request.headers.get('x-requested-with') === 'Anatomy360') {
    return true;
  }
  const origin = request.headers.get('origin');
  const host =
    request.headers.get('x-forwarded-host') ||
    request.headers.get('host') ||
    new URL(request.url).host;
  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host === host) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

async function readRawBodyLimited(
  request: Request,
): Promise<{ ok: true; rawBody: string } | { ok: false; response: Response }> {
  const contentLenHeader = request.headers.get('content-length');
  if (contentLenHeader && Number(contentLenHeader) > MAX_JSON_BODY_BYTES) {
    return {
      ok: false,
      response: jsonResponse(
        { ok: false, code: 'PAYLOAD_TOO_LARGE', error: 'Request payload exceeds 256 KB limit.' },
        413,
      ),
    };
  }
  const rawBody = await request.text();
  if (rawBody.length > MAX_JSON_BODY_BYTES) {
    return {
      ok: false,
      response: jsonResponse(
        { ok: false, code: 'PAYLOAD_TOO_LARGE', error: 'Request payload exceeds 256 KB limit.' },
        413,
      ),
    };
  }
  return { ok: true, rawBody };
}

function parseJsonObjectSafe(rawBody: string): Record<string, unknown> {
  if (!rawBody.trim()) return {};
  const parsed = JSON.parse(rawBody);
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
}

async function resolveAuthenticatedAccount(
  request: Request,
  env: EdgeEnv,
  store: D1BillingStore,
  signingSecret: string,
  withFirebase: boolean,
): Promise<{
  accountId: string;
  bearerToken: string;
  shouldSetCookie: boolean;
  firebaseUid: string | null;
}> {
  let fbUid: string | null = null;
  let fbEmail: string | null = null;

  if (withFirebase) {
    const fbToken = request.headers.get('x-firebase-id-token');
    const verifiedFb = fbToken
      ? await verifyFirebaseIdTokenEdge(fbToken, env.FIREBASE_PROJECT_ID)
      : null;
    fbUid = verifiedFb?.uid ?? null;
    fbEmail = verifiedFb?.email ?? null;
    if (fbUid && fbEmail) {
      try {
        await store.upsertUser(fbUid, fbEmail);
      } catch (err) {
        console.error('Failed to upsert Firebase user into D1:', err);
      }
    }
  }

  const requireSub = isSubscriptionRequiredByDefault(env);
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const verified = await verifyAccountTokenEdge(authHeader.slice(7).trim(), signingSecret);
    if (verified) {
      const { account } = await store.getOrCreateAccount(verified.accountId, {
        requireSubscriptionByDefault: requireSub,
        firebaseUid: fbUid,
        customerEmail: fbEmail,
      });
      return {
        accountId: account.accountId,
        bearerToken: await signAccountTokenEdge(account.accountId, signingSecret),
        shouldSetCookie: false,
        firebaseUid: fbUid,
      };
    }
  }

  const cookies = parseCookies(request.headers.get('cookie'));
  const verifiedCookie = await verifyAccountTokenEdge(cookies[SESSION_COOKIE_NAME], signingSecret);
  if (verifiedCookie) {
    const { account } = await store.getOrCreateAccount(verifiedCookie.accountId, {
      requireSubscriptionByDefault: requireSub,
      firebaseUid: fbUid,
      customerEmail: fbEmail,
    });
    return {
      accountId: account.accountId,
      bearerToken: await signAccountTokenEdge(account.accountId, signingSecret),
      shouldSetCookie: false,
      firebaseUid: fbUid,
    };
  }

  const { account } = await store.getOrCreateAccount(undefined, {
    requireSubscriptionByDefault: requireSub,
    firebaseUid: fbUid,
    customerEmail: fbEmail,
  });
  return {
    accountId: account.accountId,
    bearerToken: await signAccountTokenEdge(account.accountId, signingSecret),
    shouldSetCookie: true,
    firebaseUid: fbUid,
  };
}

function requireDatabase(env: EdgeEnv): D1BillingStore | Response {
  if (!env.DB) {
    return jsonResponse(
      {
        ok: false,
        code: 'D1_BINDING_MISSING',
        error:
          'Cloudflare D1 binding "DB" is not configured yet. Bind your alphatomy-db D1 database to variable name "DB" in Cloudflare Workers/Pages Settings.',
      },
      503,
    );
  }
  return new D1BillingStore(env.DB);
}

function requireSigningSecretOrResponse(env: EdgeEnv): string | Response {
  const sec = getSigningSecret(env);
  if (!sec.ok) {
    return jsonResponse(
      {
        ok: false,
        code: 'SECRET_NOT_CONFIGURED',
        error:
          'AI_QUOTA_SIGNING_SECRET must be configured as a Cloudflare secret before running in production mode.',
      },
      503,
    );
  }
  return sec.secret;
}

export async function handleEdgeRequest(request: Request, env: EdgeEnv): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  // 1. GET /api/ai/health
  if (method === 'GET' && pathname === '/api/ai/health') {
    return jsonResponse({
      ok: true,
      runtime: 'cloudflare-edge',
      model: AI_MODEL_NAME,
      keyConfigured: Boolean(env.GEMINI_API_KEY?.trim()),
      youtubeKeyConfigured: Boolean(env.YOUTUBE_API_KEY?.trim()),
      signingSecretConfigured: Boolean(env.AI_QUOTA_SIGNING_SECRET?.trim()),
      billingWebhookSecretConfigured: Boolean(env.BILLING_WEBHOOK_SECRET?.trim()),
      billingApiKeyConfigured: Boolean(env.BILLING_API_KEY?.trim()),
      d1Configured: Boolean(env.DB),
      requireSubscription: isSubscriptionRequiredByDefault(env),
      devPreviewEligible: !isProductionMode(env),
    });
  }

  // 2. GET /api/youtube/search
  if (method === 'GET' && pathname === '/api/youtube/search') {
    const rawQuery = (url.searchParams.get('q') ?? '').trim();
    const apiKey = env.YOUTUBE_API_KEY?.trim();
    if (rawQuery.length < 2 || rawQuery.length > 120) {
      return jsonResponse(
        {
          ok: false,
          configured: Boolean(apiKey),
          code: 'INVALID_QUERY',
          error: 'Search query must be between 2 and 120 characters.',
          items: [],
        },
        400,
      );
    }

    if (!apiKey) {
      return jsonResponse({
        ok: true,
        configured: false,
        items: [],
        notice:
          'Server-side YOUTUBE_API_KEY is not configured. Showing curated verified lectures and direct YouTube search fallback.',
      });
    }

    const normalizedKey = rawQuery.toLowerCase();
    const cached = ytSearchCache.get(normalizedKey);
    if (cached && Date.now() - cached.at < 15 * 60_000) {
      return jsonResponse({ ok: true, configured: true, cached: true, items: cached.items });
    }

    if (Date.now() > ytWindowResetAt) {
      ytWindowResetAt = Date.now() + 3_600_000;
      ytRequestsInWindow = 0;
    }
    if (ytRequestsInWindow >= 45) {
      return jsonResponse(
        {
          ok: false,
          configured: true,
          code: 'QUOTA_GUARD',
          error:
            'Hourly YouTube API proxy quota safeguard reached. Use curated lectures or direct YouTube search.',
          items: [],
        },
        429,
      );
    }
    ytRequestsInWindow += 1;

    try {
      const eduQuery = `${rawQuery} anatomy physiology medical education`;
      const ytUrl = new URL('https://www.googleapis.com/youtube/v3/search');
      ytUrl.searchParams.set('part', 'snippet');
      ytUrl.searchParams.set('type', 'video');
      ytUrl.searchParams.set('videoEmbeddable', 'true');
      ytUrl.searchParams.set('safeSearch', 'strict');
      ytUrl.searchParams.set('relevanceLanguage', 'en');
      ytUrl.searchParams.set('maxResults', '4');
      ytUrl.searchParams.set('q', eduQuery);
      ytUrl.searchParams.set('key', apiKey);

      const ytRes = await fetch(ytUrl.toString());
      if (!ytRes.ok) {
        return jsonResponse(
          {
            ok: false,
            configured: true,
            code: 'UPSTREAM_ERROR',
            error: `YouTube Data API returned status ${ytRes.status}.`,
            items: [],
          },
          502,
        );
      }

      const data = (await ytRes.json()) as {
        items?: {
          id?: { videoId?: string };
          snippet?: { title?: string; channelTitle?: string; description?: string };
        }[];
      };

      const items = (data.items ?? [])
        .map((it) => {
          const vid = it.id?.videoId ?? '';
          if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) return null;
          return {
            youtubeId: vid,
            title: String(it.snippet?.title ?? 'Educational Lecture'),
            channelTitle: String(it.snippet?.channelTitle ?? 'YouTube'),
            description: String(it.snippet?.description ?? '').slice(0, 220),
            watchUrl: `https://www.youtube.com/watch?v=${vid}`,
            embedUrl: `https://www.youtube-nocookie.com/embed/${vid}?rel=0`,
          };
        })
        .filter(Boolean);

      if (ytSearchCache.size > 100) ytSearchCache.clear();
      ytSearchCache.set(normalizedKey, { at: Date.now(), items });

      return jsonResponse({ ok: true, configured: true, cached: false, items });
    } catch {
      return jsonResponse(
        {
          ok: false,
          configured: true,
          code: 'NETWORK_ERROR',
          error: 'Unable to reach YouTube Data API.',
          items: [],
        },
        502,
      );
    }
  }

  // 3. GET /api/billing/config
  if (method === 'GET' && pathname === '/api/billing/config') {
    const snapshot = getCommercialRuntimeSnapshotEdge(env);
    const publicClientToken = env.BILLING_CLIENT_TOKEN?.trim() || null;
    return jsonResponse({
      ok: true,
      snapshot,
      clientToken: publicClientToken,
      devSandboxAllowed: !isProductionMode(env),
    });
  }

  // 4. GET /api/ai/entitlement
  if (method === 'GET' && pathname === '/api/ai/entitlement') {
    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;
    const secretOrRes = requireSigningSecretOrResponse(env);
    if (secretOrRes instanceof Response) return secretOrRes;

    try {
      const resolved = await resolveAuthenticatedAccount(
        request,
        env,
        storeOrRes,
        secretOrRes,
        true,
      );
      const record = (await storeOrRes.getAccount(resolved.accountId))!;
      const legacyAi = await storeOrRes.toLegacyAiEntitlementAccount(record);
      return jsonResponse(
        {
          ok: true,
          bearerToken: resolved.bearerToken,
          keyConfigured: Boolean(env.GEMINI_API_KEY?.trim()),
          devPreviewEligible: !isProductionMode(env),
          account: toPublicQuotaSummary(legacyAi),
          plans: AI_SUBSCRIPTION_PLANS,
        },
        200,
        resolved.shouldSetCookie
          ? { 'Set-Cookie': buildSessionCookieHeader(resolved.bearerToken) }
          : undefined,
      );
    } catch (error) {
      console.error('Failed to retrieve AI entitlement:', error);
      return jsonResponse(
        { ok: false, code: 'AI_STORE_ERROR', error: 'Unable to load AI quota status.' },
        500,
      );
    }
  }

  // 5. POST /api/ai/navigate
  if (method === 'POST' && pathname === '/api/ai/navigate') {
    if (!verifySameOriginOrHeader(request)) {
      return jsonResponse(
        {
          ok: false,
          code: 'FORBIDDEN_ORIGIN',
          error: 'Origin validation failed for state-changing AI request.',
        },
        403,
      );
    }

    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;
    const secretOrRes = requireSigningSecretOrResponse(env);
    if (secretOrRes instanceof Response) return secretOrRes;

    try {
      const bodyResult = await readRawBodyLimited(request);
      if (!bodyResult.ok) return bodyResult.response;

      let body: Record<string, unknown>;
      try {
        body = parseJsonObjectSafe(bodyResult.rawBody);
      } catch {
        return jsonResponse({ ok: false, code: 'INVALID_JSON', error: 'Invalid JSON body.' }, 400);
      }

      const resolved = await resolveAuthenticatedAccount(
        request,
        env,
        storeOrRes,
        secretOrRes,
        true,
      );
      const cookieHdr = resolved.shouldSetCookie
        ? { 'Set-Cookie': buildSessionCookieHeader(resolved.bearerToken) }
        : undefined;

      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt || prompt.length > 600) {
        return jsonResponse(
          {
            ok: false,
            code: 'INVALID_PROMPT',
            error: 'Prompt must be between 1 and 600 characters.',
          },
          400,
          cookieHdr,
        );
      }

      const rawCtx =
        body.context && typeof body.context === 'object'
          ? (body.context as Record<string, unknown>)
          : {};
      const context: AiExplorerContext = {
        anatomySex: rawCtx.anatomySex === 'female' ? 'female' : 'male',
        selectedConceptId:
          typeof rawCtx.selectedConceptId === 'string'
            ? rawCtx.selectedConceptId.slice(0, 40)
            : null,
        selectedConceptName:
          typeof rawCtx.selectedConceptName === 'string'
            ? rawCtx.selectedConceptName.slice(0, 120)
            : null,
        visibleSystems: Array.isArray(rawCtx.visibleSystems)
          ? rawCtx.visibleSystems
              .filter((s): s is AiExplorerContext['visibleSystems'][number] => typeof s === 'string')
              .slice(0, 15)
          : [],
        studyTrack: typeof rawCtx.studyTrack === 'string' ? rawCtx.studyTrack.slice(0, 60) : undefined,
        activeSurgicalRegionId:
          typeof rawCtx.activeSurgicalRegionId === 'string'
            ? rawCtx.activeSurgicalRegionId.slice(0, 60)
            : null,
        surgicalLayerStep:
          typeof rawCtx.surgicalLayerStep === 'number' && Number.isFinite(rawCtx.surgicalLayerStep)
            ? Math.max(0, Math.min(4, Math.round(rawCtx.surgicalLayerStep)))
            : undefined,
        activeAnimationId:
          typeof rawCtx.activeAnimationId === 'string'
            ? rawCtx.activeAnimationId.slice(0, 60)
            : null,
        candidateConcepts: Array.isArray(rawCtx.candidateConcepts)
          ? rawCtx.candidateConcepts
              .filter(
                (c): c is { id: string; name: string } =>
                  Boolean(
                    c &&
                      typeof c === 'object' &&
                      typeof (c as { id?: unknown }).id === 'string' &&
                      typeof (c as { name?: unknown }).name === 'string',
                  ),
              )
              .slice(0, 24)
          : [],
      };

      const history = Array.isArray(body.history)
        ? body.history
            .filter(
              (h): h is { role: 'user' | 'assistant'; text: string } =>
                Boolean(
                  h &&
                    typeof h === 'object' &&
                    ((h as { role?: unknown }).role === 'user' ||
                      (h as { role?: unknown }).role === 'assistant') &&
                    typeof (h as { text?: unknown }).text === 'string',
                ),
            )
            .slice(-4)
        : [];

      const record = (await storeOrRes.getAccount(resolved.accountId))!;
      const account = await storeOrRes.toLegacyAiEntitlementAccount(record);
      const reserveCost = estimateReserveCredits(prompt);
      const gate = canSpendCredits(account, reserveCost);

      if (!gate.allowed) {
        return jsonResponse(
          {
            ok: false,
            bearerToken: resolved.bearerToken,
            code: gate.reason ?? 'QUOTA_EXHAUSTED',
            error:
              gate.reason === 'SUBSCRIPTION_REQUIRED'
                ? 'An active AI subscription pack is required. Activate a plan below to purchase your quota on the spot.'
                : 'Your AI study quota is exhausted. Top up or renew a student pack to continue.',
            account: toPublicQuotaSummary(account),
          },
          402,
          cookieHdr,
        );
      }

      if (!checkAndRecordRateLimit(account.accountId)) {
        return jsonResponse(
          {
            ok: false,
            bearerToken: resolved.bearerToken,
            code: 'RATE_LIMITED',
            error:
              'Too many requests in a short window. Please wait a few seconds before asking again.',
            account: toPublicQuotaSummary(account),
          },
          429,
          cookieHdr,
        );
      }

      const apiKey = env.GEMINI_API_KEY?.trim() ?? '';
      if (!apiKey) {
        return jsonResponse(
          {
            ok: false,
            bearerToken: resolved.bearerToken,
            code: 'AI_KEY_NOT_CONFIGURED',
            error:
              'GEMINI_API_KEY is not configured in the server environment yet. Set GEMINI_API_KEY in Cloudflare Worker Secrets to enable live Gemini 3D guidance.',
            account: toPublicQuotaSummary(account),
          },
          503,
          cookieHdr,
        );
      }

      const systemInstruction = buildAiSystemPrompt(context);
      const historyLines = history
        .map((h) => `${h.role === 'user' ? 'Student' : 'Assistant'}: ${h.text.slice(0, 350)}`)
        .join('\n');
      const userContents = historyLines
        ? `Recent conversation:\n${historyLines}\n\nStudent request: ${prompt}`
        : prompt;

      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(AI_MODEL_NAME)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: 'user', parts: [{ text: userContents }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema: AI_NAVIGATOR_REST_SCHEMA,
              thinkingConfig: { thinkingLevel: 'LOW' },
            },
          }),
        },
      );

      if (!geminiRes.ok) {
        const errBody = await geminiRes.text();
        const lower = errBody.toLowerCase();
        if (
          geminiRes.status === 403 ||
          lower.includes('permission_denied') ||
          lower.includes('api_key_invalid')
        ) {
          return jsonResponse(
            {
              ok: false,
              bearerToken: resolved.bearerToken,
              code: 'AI_KEY_INVALID',
              error:
                'The server Gemini API key was rejected (403/invalid). Please check GEMINI_API_KEY in Cloudflare Secrets. Your quota was not charged.',
              account: toPublicQuotaSummary(account),
            },
            502,
            cookieHdr,
          );
        }
        if (geminiRes.status === 429 || lower.includes('resource_exhausted')) {
          return jsonResponse(
            {
              ok: false,
              bearerToken: resolved.bearerToken,
              code: 'UPSTREAM_RATE_LIMIT',
              error:
                'Gemini rate/quota limit reached upstream. Please try again shortly. Your quota was not charged.',
              account: toPublicQuotaSummary(account),
            },
            429,
            cookieHdr,
          );
        }
        return jsonResponse(
          {
            ok: false,
            bearerToken: resolved.bearerToken,
            code: 'AI_UPSTREAM_ERROR',
            error: `AI request could not be completed (HTTP ${geminiRes.status}). Your quota was not charged.`,
            account: toPublicQuotaSummary(account),
          },
          502,
          cookieHdr,
        );
      }

      const geminiJson = (await geminiRes.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          totalTokenCount?: number;
        };
      };

      const rawText = (geminiJson.candidates?.[0]?.content?.parts ?? [])
        .filter((p) => !p.thought && typeof p.text === 'string')
        .map((p) => p.text ?? '')
        .join('')
        .trim();

      if (!rawText) {
        return jsonResponse(
          {
            ok: false,
            bearerToken: resolved.bearerToken,
            code: 'AI_EMPTY_RESPONSE',
            error: 'Gemini returned an empty response. Quota was not charged.',
            account: toPublicQuotaSummary(account),
          },
          502,
          cookieHdr,
        );
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        parsedJson = { reply: rawText, actions: [], followUpSuggestions: [] };
      }

      const normalizedPayload = validateAndNormalizeAiResponse(parsedJson);
      const meta = geminiJson.usageMetadata;
      const usageMetrics: TokenUsageMetrics = {
        promptTokens:
          meta?.promptTokenCount ?? Math.ceil((systemInstruction.length + userContents.length) / 4),
        candidatesTokens: meta?.candidatesTokenCount ?? Math.ceil(rawText.length / 4),
        totalTokens:
          meta?.totalTokenCount ??
          Math.ceil((systemInstruction.length + userContents.length + rawText.length) / 4),
      };

      const settled = settleUsageCredits(account, usageMetrics);
      await storeOrRes.saveAiUsageSettlement(
        account.accountId,
        settled.account.creditsUsed,
        settled.account.queriesUsed,
      );

      return jsonResponse(
        {
          ok: true,
          bearerToken: resolved.bearerToken,
          payload: normalizedPayload,
          usage: {
            ...usageMetrics,
            creditsCharged: settled.creditsCharged,
          },
          account: toPublicQuotaSummary(settled.account),
        },
        200,
        cookieHdr,
      );
    } catch (error) {
      console.error('Failed to execute AI navigation turn:', error);
      return jsonResponse(
        {
          ok: false,
          code: 'AI_STORE_ERROR',
          error: 'Unable to process AI navigation request.',
        },
        500,
      );
    }
  }

  // 5b. POST /api/ai/direct-presentation
  if (method === 'POST' && pathname === '/api/ai/direct-presentation') {
    if (!verifySameOriginOrHeader(request)) {
      return jsonResponse(
        {
          ok: false,
          code: 'FORBIDDEN_ORIGIN',
          error: 'Origin validation failed for state-changing AI request.',
        },
        403,
      );
    }

    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;
    const secretOrRes = requireSigningSecretOrResponse(env);
    if (secretOrRes instanceof Response) return secretOrRes;

    try {
      const bodyResult = await readRawBodyLimited(request);
      if (!bodyResult.ok) return bodyResult.response;

      let body: Record<string, unknown>;
      try {
        body = parseJsonObjectSafe(bodyResult.rawBody);
      } catch {
        return jsonResponse({ ok: false, code: 'INVALID_JSON', error: 'Invalid JSON body.' }, 400);
      }

      const resolved = await resolveAuthenticatedAccount(
        request,
        env,
        storeOrRes,
        secretOrRes,
        true,
      );
      const cookieHdr = resolved.shouldSetCookie
        ? { 'Set-Cookie': buildSessionCookieHeader(resolved.bearerToken) }
        : undefined;

      const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
      if (topic.length < 3 || topic.length > 260) {
        return jsonResponse(
          {
            ok: false,
            code: 'INVALID_TOPIC',
            error: 'Lecture topic must be between 3 and 260 characters.',
          },
          400,
          cookieHdr,
        );
      }

      const stepCount =
        typeof body.stepCount === 'number' && Number.isFinite(body.stepCount)
          ? Math.max(3, Math.min(7, Math.round(body.stepCount)))
          : 5;

      const candidateConcepts = Array.isArray(body.candidateConcepts)
        ? body.candidateConcepts
            .filter(
              (c): c is { id: string; name: string } =>
                Boolean(
                  c &&
                    typeof c === 'object' &&
                    typeof (c as { id?: unknown }).id === 'string' &&
                    typeof (c as { name?: unknown }).name === 'string',
                ),
            )
            .slice(0, 32)
        : [];

      const directorReq: AiDirectorRequest = {
        topic,
        stepCount,
        anatomySex: body.anatomySex === 'female' ? 'female' : 'male',
        difficultyLevel:
          body.difficultyLevel === 'Foundational / Pre-Medical' ||
          body.difficultyLevel === 'MBBS / Allied Health' ||
          body.difficultyLevel === 'Advanced Regional'
            ? body.difficultyLevel
            : 'MBBS / Allied Health',
        category:
          body.category === 'anatomical' ||
          body.category === 'pathophysiology' ||
          body.category === 'surgical_education'
            ? body.category
            : undefined,
        candidateConcepts,
      };

      const record = (await storeOrRes.getAccount(resolved.accountId))!;
      const account = await storeOrRes.toLegacyAiEntitlementAccount(record);
      const reserveCost = estimateDirectorReserveCredits(stepCount);
      const gate = canSpendCredits(account, reserveCost);

      if (!gate.allowed) {
        return jsonResponse(
          {
            ok: false,
            bearerToken: resolved.bearerToken,
            code: gate.reason ?? 'QUOTA_EXHAUSTED',
            error:
              gate.reason === 'SUBSCRIPTION_REQUIRED'
                ? 'An active AI subscription pack is required to generate 3D lectures.'
                : 'Your AI study quota is insufficient for a multi-step 3D lecture. Top up a pack to continue.',
            account: toPublicQuotaSummary(account),
          },
          402,
          cookieHdr,
        );
      }

      if (!checkAndRecordRateLimit(account.accountId)) {
        return jsonResponse(
          {
            ok: false,
            bearerToken: resolved.bearerToken,
            code: 'RATE_LIMITED',
            error:
              'Too many requests in a short window. Please wait a few seconds before directing another lecture.',
            account: toPublicQuotaSummary(account),
          },
          429,
          cookieHdr,
        );
      }

      const apiKey = env.GEMINI_API_KEY?.trim() ?? '';
      if (!apiKey) {
        return jsonResponse(
          {
            ok: false,
            bearerToken: resolved.bearerToken,
            code: 'AI_KEY_NOT_CONFIGURED',
            error:
              'GEMINI_API_KEY is not configured in the server environment yet. Set GEMINI_API_KEY in Cloudflare Worker Secrets to enable AI 3D Lecture Directing.',
            account: toPublicQuotaSummary(account),
          },
          503,
          cookieHdr,
        );
      }

      const systemInstruction = buildAiDirectorSystemPrompt(directorReq);
      const userContents = `Direct a guided 3D anatomy presentation and narration script about: ${directorReq.topic}`;

      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(AI_MODEL_NAME)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: 'user', parts: [{ text: userContents }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema: AI_DIRECTOR_REST_SCHEMA,
              thinkingConfig: { thinkingLevel: 'MEDIUM' },
            },
          }),
        },
      );

      if (!geminiRes.ok) {
        const errBody = await geminiRes.text();
        const lower = errBody.toLowerCase();
        if (
          geminiRes.status === 403 ||
          lower.includes('permission_denied') ||
          lower.includes('api_key_invalid')
        ) {
          return jsonResponse(
            {
              ok: false,
              bearerToken: resolved.bearerToken,
              code: 'AI_KEY_INVALID',
              error:
                'The server Gemini API key was rejected (403/invalid). Please check GEMINI_API_KEY in Cloudflare Secrets. Your quota was not charged.',
              account: toPublicQuotaSummary(account),
            },
            502,
            cookieHdr,
          );
        }
        if (geminiRes.status === 429 || lower.includes('resource_exhausted')) {
          return jsonResponse(
            {
              ok: false,
              bearerToken: resolved.bearerToken,
              code: 'UPSTREAM_RATE_LIMIT',
              error:
                'Gemini rate/quota limit reached upstream. Please try again shortly. Your quota was not charged.',
              account: toPublicQuotaSummary(account),
            },
            429,
            cookieHdr,
          );
        }
        return jsonResponse(
          {
            ok: false,
            bearerToken: resolved.bearerToken,
            code: 'AI_UPSTREAM_ERROR',
            error: `AI Director request could not be completed (HTTP ${geminiRes.status}). Your quota was not charged.`,
            account: toPublicQuotaSummary(account),
          },
          502,
          cookieHdr,
        );
      }

      const geminiJson = (await geminiRes.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          totalTokenCount?: number;
        };
      };

      const rawText = (geminiJson.candidates?.[0]?.content?.parts ?? [])
        .filter((p) => !p.thought && typeof p.text === 'string')
        .map((p) => p.text ?? '')
        .join('')
        .trim();

      if (!rawText) {
        return jsonResponse(
          {
            ok: false,
            bearerToken: resolved.bearerToken,
            code: 'AI_EMPTY_RESPONSE',
            error: 'Gemini returned an empty lecture draft. Quota was not charged.',
            account: toPublicQuotaSummary(account),
          },
          502,
          cookieHdr,
        );
      }

      let draft: Record<string, unknown>;
      try {
        const parsed = JSON.parse(rawText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('Expected JSON object.');
        }
        draft = parsed as Record<string, unknown>;
      } catch {
        return jsonResponse(
          {
            ok: false,
            bearerToken: resolved.bearerToken,
            code: 'AI_INVALID_JSON',
            error: 'AI Director output could not be parsed as valid JSON. Quota was not charged.',
            account: toPublicQuotaSummary(account),
          },
          502,
          cookieHdr,
        );
      }

      const meta = geminiJson.usageMetadata;
      const usageMetrics: TokenUsageMetrics = {
        promptTokens:
          meta?.promptTokenCount ?? Math.ceil((systemInstruction.length + userContents.length) / 4),
        candidatesTokens: meta?.candidatesTokenCount ?? Math.ceil(rawText.length / 4),
        totalTokens:
          meta?.totalTokenCount ??
          Math.ceil((systemInstruction.length + userContents.length + rawText.length) / 4),
      };

      const settled = settleUsageCredits(account, usageMetrics);
      await storeOrRes.saveAiUsageSettlement(
        account.accountId,
        settled.account.creditsUsed,
        settled.account.queriesUsed,
      );

      return jsonResponse(
        {
          ok: true,
          bearerToken: resolved.bearerToken,
          draft,
          usage: {
            ...usageMetrics,
            creditsCharged: settled.creditsCharged,
          },
          account: toPublicQuotaSummary(settled.account),
        },
        200,
        cookieHdr,
      );
    } catch (error) {
      console.error('Failed to direct AI 3D presentation:', error);
      return jsonResponse(
        {
          ok: false,
          code: 'AI_STORE_ERROR',
          error: 'Unable to generate AI 3D presentation.',
        },
        500,
      );
    }
  }

  // 6. POST /api/ai/checkout-intent
  if (method === 'POST' && pathname === '/api/ai/checkout-intent') {
    if (!verifySameOriginOrHeader(request)) {
      return jsonResponse(
        {
          ok: false,
          code: 'FORBIDDEN_ORIGIN',
          error: 'Origin validation failed for state-changing AI request.',
        },
        403,
      );
    }

    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;
    const secretOrRes = requireSigningSecretOrResponse(env);
    if (secretOrRes instanceof Response) return secretOrRes;

    try {
      const bodyResult = await readRawBodyLimited(request);
      if (!bodyResult.ok) return bodyResult.response;
      let body: Record<string, unknown>;
      try {
        body = parseJsonObjectSafe(bodyResult.rawBody);
      } catch {
        return jsonResponse({ ok: false, code: 'INVALID_JSON', error: 'Invalid JSON body.' }, 400);
      }

      const resolved = await resolveAuthenticatedAccount(
        request,
        env,
        storeOrRes,
        secretOrRes,
        true,
      );
      const cookieHdr = resolved.shouldSetCookie
        ? { 'Set-Cookie': buildSessionCookieHeader(resolved.bearerToken) }
        : undefined;

      const planId = typeof body.planId === 'string' ? (body.planId as SubscriptionPlanId) : null;
      if (!planId || (planId !== 'student_monthly' && planId !== 'exam_prep_pack')) {
        return jsonResponse(
          {
            ok: false,
            code: 'INVALID_PLAN',
            error: 'Select a valid purchasable plan (student_monthly or exam_prep_pack).',
          },
          400,
          cookieHdr,
        );
      }

      const plan = getPlanById(planId)!;
      const checkoutSessionId = `cs_${randomHexId(12)}`;
      const devPreviewEligible = !isProductionMode(env);

      return jsonResponse(
        {
          ok: true,
          bearerToken: resolved.bearerToken,
          session: {
            checkoutSessionId,
            provider: 'webhook_on_demand',
            planId: plan.id,
            amountUsdCents: plan.priceUsdCents,
            creditsToProvision: plan.creditsIncluded,
            checkoutUrl: null,
            webhookEndpoint: '/api/ai/billing/webhook',
            devPreviewEligible,
            integrationNote: devPreviewEligible
              ? `Ready for payment webhook confirmation for ${resolved.accountId}.`
              : 'Configure Whop / external payment gateway checkoutUrl and billing webhook secrets in Cloudflare Secrets.',
          },
        },
        200,
        cookieHdr,
      );
    } catch (error) {
      console.error('Failed to create AI checkout intent:', error);
      return jsonResponse(
        { ok: false, code: 'AI_STORE_ERROR', error: 'Unable to create checkout intent.' },
        500,
      );
    }
  }

  // 7. POST /api/ai/billing/webhook
  if (method === 'POST' && pathname === '/api/ai/billing/webhook') {
    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;

    try {
      const { secret, configuredViaEnv } = getAiWebhookSecret(env);
      if (isProductionMode(env) && !configuredViaEnv) {
        return jsonResponse(
          {
            ok: false,
            code: 'WEBHOOK_SECRET_MISSING',
            error: 'AI_BILLING_WEBHOOK_SECRET must be configured in production.',
          },
          503,
        );
      }

      const bodyResult = await readRawBodyLimited(request);
      if (!bodyResult.ok) return bodyResult.response;
      const rawBody = bodyResult.rawBody;

      const sigHeader = request.headers.get('x-a360-webhook-signature') ?? '';
      const normalizedSig = sigHeader.replace(/^sha256=/i, '').trim();
      const expectedSig = await hmacSha256Hex(secret, rawBody);
      if (!normalizedSig || !safeEqualStrings(normalizedSig, expectedSig)) {
        return jsonResponse(
          {
            ok: false,
            code: 'INVALID_WEBHOOK_SIGNATURE',
            error: 'Webhook HMAC signature verification failed.',
          },
          401,
        );
      }

      let body: Record<string, unknown>;
      try {
        body = parseJsonObjectSafe(rawBody);
      } catch {
        return jsonResponse(
          { ok: false, code: 'INVALID_WEBHOOK_PAYLOAD', error: 'Invalid JSON payload.' },
          400,
        );
      }

      const payment: VerifiedPaymentEvent = {
        provider: typeof body.provider === 'string' ? body.provider : 'billing_webhook',
        providerEventId: typeof body.providerEventId === 'string' ? body.providerEventId : '',
        accountId: typeof body.accountId === 'string' ? body.accountId : '',
        planId:
          typeof body.planId === 'string'
            ? (body.planId as SubscriptionPlanId)
            : 'student_monthly',
        status: body.status === 'paid' ? 'paid' : body.status === 'refunded' ? 'refunded' : 'failed',
        amountUsdCents: typeof body.amountUsdCents === 'number' ? body.amountUsdCents : 0,
        paidAt: typeof body.paidAt === 'number' ? body.paidAt : Date.now(),
      };

      const { account: billingRec } = await storeOrRes.getOrCreateAccount(payment.accountId, {
        requireSubscriptionByDefault: isSubscriptionRequiredByDefault(env),
      });
      const legacyAccount = await storeOrRes.toLegacyAiEntitlementAccount(billingRec);
      const result = provisionQuotaFromPayment(legacyAccount, payment);
      if (result.error) {
        return jsonResponse({ ok: false, code: 'PROVISION_REJECTED', error: result.error }, 400);
      }
      if (result.alreadyProcessed) {
        return jsonResponse({
          ok: true,
          provisioned: false,
          alreadyProcessed: true,
          transactionId: result.transaction?.id,
          account: toPublicQuotaSummary(result.account),
        });
      }

      const plan = getPlanById(payment.planId)!;
      const persisted = await storeOrRes.applyAiQuotaPurchase({
        accountId: billingRec.accountId,
        provider: payment.provider || 'billing_webhook',
        providerEventId: payment.providerEventId.trim(),
        aiPlanId: plan.id,
        amountCents: payment.amountUsdCents,
        creditsGranted: plan.creditsIncluded,
        validityDays: plan.validityDays,
        paidAt: payment.paidAt ?? Date.now(),
      });
      await storeOrRes.recordProcessedWebhookEvent({
        eventId: payment.providerEventId.trim(),
        eventType: 'ai.quota.purchased',
        provider: payment.provider || 'billing_webhook',
        occurredAt: payment.paidAt ?? Date.now(),
        accountId: billingRec.accountId,
        outcome: 'provisioned',
        summary: `Provisioned ${plan.id} (${plan.creditsIncluded} credits)`,
      });

      const updated = (await storeOrRes.getAccount(billingRec.accountId))!;
      return jsonResponse({
        ok: true,
        provisioned: !persisted.alreadyProcessed,
        alreadyProcessed: persisted.alreadyProcessed,
        transactionId: persisted.transaction.id,
        account: toPublicQuotaSummary(await storeOrRes.toLegacyAiEntitlementAccount(updated)),
      });
    } catch (error) {
      console.error('Failed to process AI billing webhook:', error);
      return jsonResponse(
        { ok: false, code: 'BILLING_STORE_ERROR', error: 'Unable to record AI billing webhook.' },
        500,
      );
    }
  }

  // 8. POST /api/ai/dev/activate-preview-pack
  if (method === 'POST' && pathname === '/api/ai/dev/activate-preview-pack') {
    if (!verifySameOriginOrHeader(request)) {
      return jsonResponse(
        {
          ok: false,
          code: 'FORBIDDEN_ORIGIN',
          error: 'Origin validation failed for state-changing AI request.',
        },
        403,
      );
    }
    if (isProductionMode(env)) {
      return jsonResponse(
        {
          ok: false,
          code: 'FORBIDDEN_IN_PRODUCTION',
          error:
            'Preview webhook activation is disabled in production; use verified external payment webhooks.',
        },
        403,
      );
    }

    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;
    const secretOrRes = requireSigningSecretOrResponse(env);
    if (secretOrRes instanceof Response) return secretOrRes;

    try {
      const bodyResult = await readRawBodyLimited(request);
      if (!bodyResult.ok) return bodyResult.response;
      let body: Record<string, unknown>;
      try {
        body = parseJsonObjectSafe(bodyResult.rawBody);
      } catch {
        return jsonResponse({ ok: false, code: 'INVALID_JSON', error: 'Invalid JSON body.' }, 400);
      }

      const resolved = await resolveAuthenticatedAccount(
        request,
        env,
        storeOrRes,
        secretOrRes,
        true,
      );
      const cookieHdr = resolved.shouldSetCookie
        ? { 'Set-Cookie': buildSessionCookieHeader(resolved.bearerToken) }
        : undefined;

      const planId =
        typeof body.planId === 'string'
          ? (body.planId as SubscriptionPlanId)
          : 'student_monthly';
      if (planId !== 'student_monthly' && planId !== 'exam_prep_pack') {
        return jsonResponse({ ok: false, error: 'Invalid planId.' }, 400, cookieHdr);
      }

      const plan = AI_SUBSCRIPTION_PLANS.find((p) => p.id === planId)!;
      const eventId = `evt_dev_${Date.now()}_${randomHexId(4)}`;
      const persisted = await storeOrRes.applyAiQuotaPurchase({
        accountId: resolved.accountId,
        provider: 'dev_preview_webhook',
        providerEventId: eventId,
        aiPlanId: plan.id,
        amountCents: plan.priceUsdCents,
        creditsGranted: plan.creditsIncluded,
        validityDays: plan.validityDays,
        paidAt: Date.now(),
      });
      await storeOrRes.recordProcessedWebhookEvent({
        eventId,
        eventType: 'ai.quota.purchased',
        provider: 'dev_preview_webhook',
        occurredAt: Date.now(),
        accountId: resolved.accountId,
        outcome: 'provisioned',
        summary: `Provisioned ${plan.id} (${plan.creditsIncluded} credits)`,
      });

      const updated = (await storeOrRes.getAccount(resolved.accountId))!;
      return jsonResponse(
        {
          ok: true,
          bearerToken: resolved.bearerToken,
          previewMode: true,
          transactionId: persisted.transaction.id,
          account: toPublicQuotaSummary(await storeOrRes.toLegacyAiEntitlementAccount(updated)),
        },
        200,
        cookieHdr,
      );
    } catch (error) {
      console.error('Failed to activate preview AI pack:', error);
      return jsonResponse(
        { ok: false, code: 'BILLING_STORE_ERROR', error: 'Unable to activate preview pack.' },
        500,
      );
    }
  }

  // 9. GET /api/billing/entitlements
  if (method === 'GET' && pathname === '/api/billing/entitlements') {
    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;
    const secretOrRes = requireSigningSecretOrResponse(env);
    if (secretOrRes instanceof Response) return secretOrRes;

    try {
      const resolved = await resolveAuthenticatedAccount(
        request,
        env,
        storeOrRes,
        secretOrRes,
        true,
      );
      const record = (await storeOrRes.getAccount(resolved.accountId))!;
      return jsonResponse(
        {
          ok: true,
          bearerToken: resolved.bearerToken,
          entitlement: await storeOrRes.toPublicEntitlementSummary(record),
        },
        200,
        resolved.shouldSetCookie
          ? { 'Set-Cookie': buildSessionCookieHeader(resolved.bearerToken) }
          : undefined,
      );
    } catch (error) {
      console.error('Failed to load billing entitlements:', error);
      return jsonResponse(
        { ok: false, code: 'BILLING_STORE_ERROR', error: 'Unable to load billing entitlements.' },
        500,
      );
    }
  }

  // 10. POST /api/billing/checkout-intent
  if (method === 'POST' && pathname === '/api/billing/checkout-intent') {
    if (!verifySameOriginOrHeader(request)) {
      return jsonResponse(
        {
          ok: false,
          code: 'FORBIDDEN_ORIGIN',
          error: 'Origin validation failed for state-changing billing request.',
        },
        403,
      );
    }

    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;
    const secretOrRes = requireSigningSecretOrResponse(env);
    if (secretOrRes instanceof Response) return secretOrRes;

    try {
      const bodyResult = await readRawBodyLimited(request);
      if (!bodyResult.ok) return bodyResult.response;
      let body: Record<string, unknown>;
      try {
        body = parseJsonObjectSafe(bodyResult.rawBody);
      } catch {
        return jsonResponse({ ok: false, code: 'INVALID_JSON', error: 'Invalid JSON body.' }, 400);
      }

      const resolved = await resolveAuthenticatedAccount(
        request,
        env,
        storeOrRes,
        secretOrRes,
        true,
      );
      const cookieHdr = resolved.shouldSetCookie
        ? { 'Set-Cookie': buildSessionCookieHeader(resolved.bearerToken) }
        : undefined;

      const planId = typeof body.planId === 'string' ? body.planId : '';
      const interval =
        body.interval === 'annual' ? 'annual' : body.interval === 'none' ? 'none' : 'monthly';
      const snapshot = getCommercialRuntimeSnapshotEdge(env);

      if (
        planId !== 'student_plus' &&
        planId !== 'educator_plus' &&
        planId !== 'student_monthly' &&
        planId !== 'exam_prep_pack'
      ) {
        return jsonResponse(
          {
            ok: false,
            code: 'INVALID_PLAN',
            error:
              'Select a valid paid plan (student_plus, educator_plus, student_monthly, or exam_prep_pack).',
          },
          400,
          cookieHdr,
        );
      }

      if (snapshot.seller.billingProvider === 'unselected') {
        return jsonResponse(
          {
            ok: false,
            code: 'BILLING_PROVIDER_UNSELECTED',
            error:
              'Checkout is disabled because the owner has not finalized the payment provider (e.g., Whop, Creem, Paddle, or another processor).',
            missingRequirements: snapshot.missingRequirements,
          },
          409,
          cookieHdr,
        );
      }

      if (snapshot.seller.billingEnvironment === 'production' && !snapshot.liveCheckoutAllowed) {
        return jsonResponse(
          {
            ok: false,
            code: 'LIVE_CHECKOUT_DISABLED',
            error:
              'Live production checkout is disabled until owner pricing confirmation, legal seller identity, provider approval, and catalog IDs are complete.',
            missingRequirements: snapshot.missingRequirements,
          },
          409,
          cookieHdr,
        );
      }

      if (snapshot.seller.billingEnvironment === 'sandbox' && !snapshot.sandboxReady) {
        return jsonResponse(
          {
            ok: false,
            code: 'BILLING_CATALOG_UNCONFIGURED',
            error:
              'Provider catalog IDs or hosted checkout URLs are not configured yet. Use Sandbox Webhook Simulation below or configure BILLING_* environment variables.',
            missingRequirements: snapshot.missingRequirements,
          },
          409,
          cookieHdr,
        );
      }

      let productId: string | null = null;
      let priceId: string | null = null;
      let checkoutUrl: string | null = null;
      if (planId === 'student_plus' || planId === 'educator_plus') {
        const mapping = snapshot.billingCatalog[planId];
        productId = mapping.productId;
        priceId = interval === 'annual' ? mapping.annualPriceId : mapping.monthlyPriceId;
        checkoutUrl =
          interval === 'annual' ? mapping.annualCheckoutUrl : mapping.monthlyCheckoutUrl;
      } else {
        const addon = snapshot.aiAddonsCatalog[planId];
        productId = addon.productId;
        priceId = addon.priceId;
        checkoutUrl = addon.checkoutUrl;
      }

      if (!priceId && !checkoutUrl) {
        return jsonResponse(
          {
            ok: false,
            code: 'PRICE_ID_NOT_CONFIGURED',
            error: `No provider price ID or checkout URL is configured for "${planId}" (${interval}).`,
          },
          409,
          cookieHdr,
        );
      }

      const acct = await storeOrRes.getAccount(resolved.accountId);
      const requestedRefCode = normalizeReferralCode(body.referralCode);
      const refPartner = requestedRefCode
        ? await storeOrRes.getReferralPartnerByCode(requestedRefCode)
        : null;
      const validReferralCode =
        refPartner && refPartner.accountId !== resolved.accountId
          ? refPartner.referralCode
          : null;

      const originHdr = request.headers.get('origin');
      const reqOrigin =
        originHdr && /^https?:\/\//i.test(originHdr)
          ? originHdr
          : snapshot.seller.approvedDomain
            ? `https://${snapshot.seller.approvedDomain.replace(/^https?:\/\//i, '')}`
            : null;
      const returnUrl = reqOrigin ? `${reqOrigin}/#/pricing?checkout=complete` : null;

      let sessionId: string | null = null;
      let resolvedCheckoutUrl = checkoutUrl;
      if (snapshot.seller.billingProvider === 'whop' && priceId) {
        const whopCfg = await createWhopCheckoutConfigurationEdge(env, {
          whopPlanId: priceId,
          accountId: resolved.accountId,
          firebaseUid: acct?.firebaseUid ?? null,
          referralCode: validReferralCode,
          returnUrl,
        });
        sessionId = whopCfg.sessionId;
        if (whopCfg.purchaseUrl && !resolvedCheckoutUrl) {
          resolvedCheckoutUrl = whopCfg.purchaseUrl;
        }
      }

      const mode =
        snapshot.seller.billingProvider === 'whop' && (sessionId || priceId)
          ? 'whop_embedded'
          : 'hosted_redirect';

      return jsonResponse(
        {
          ok: true,
          mode,
          bearerToken: resolved.bearerToken,
          provider: snapshot.seller.billingProvider,
          environment: snapshot.seller.billingEnvironment,
          productId,
          priceId,
          sessionId,
          checkoutUrl: resolvedCheckoutUrl,
          returnUrl,
          planId,
          interval,
          referralCode: validReferralCode,
          customData: {
            accountId: resolved.accountId,
            ...(acct?.firebaseUid ? { firebaseUid: acct.firebaseUid } : {}),
            ...(validReferralCode ? { referralCode: validReferralCode } : {}),
          },
        },
        200,
        cookieHdr,
      );
    } catch (error) {
      console.error('Failed to create billing checkout intent:', error);
      return jsonResponse(
        { ok: false, code: 'BILLING_STORE_ERROR', error: 'Unable to prepare checkout session.' },
        500,
      );
    }
  }

  // 11. POST /api/billing/webhook and /api/billing/webhook/:provider
  if (
    method === 'POST' &&
    (pathname === '/api/billing/webhook' || /^\/api\/billing\/webhook\/[^/]+$/.test(pathname))
  ) {
    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;

    try {
      const bodyResult = await readRawBodyLimited(request);
      if (!bodyResult.ok) return bodyResult.response;

      const providerParam =
        pathname.startsWith('/api/billing/webhook/')
          ? pathname.slice('/api/billing/webhook/'.length)
          : undefined;

      const signatureHeader =
        request.headers.get('webhook-signature') ||
        request.headers.get('x-billing-signature') ||
        request.headers.get('x-whop-signature') ||
        request.headers.get('creem-signature') ||
        request.headers.get('paddle-signature') ||
        undefined;
      const timestampHeader =
        request.headers.get('webhook-timestamp') ||
        request.headers.get('x-billing-timestamp') ||
        undefined;
      const webhookIdHeader = request.headers.get('webhook-id') || undefined;
      const webhookSecret = env.BILLING_WEBHOOK_SECRET?.trim() || null;

      const result = await verifyAndProcessBillingWebhookEdge({
        rawBody: bodyResult.rawBody,
        signatureHeader,
        timestampHeader,
        webhookIdHeader,
        webhookSecret,
        provider: providerParam || env.BILLING_PROVIDER?.trim() || 'whop',
        env,
        store: storeOrRes,
      });

      return jsonResponse(
        {
          ok: result.ok,
          code: result.code,
          eventId: result.eventId,
          eventType: result.eventType,
          alreadyProcessed: result.alreadyProcessed,
          accountId: result.accountId,
          error: result.error,
        },
        result.httpStatus,
      );
    } catch (error) {
      console.error('Failed to process billing webhook:', error);
      return jsonResponse(
        { ok: false, code: 'BILLING_STORE_ERROR', error: 'Unable to process billing webhook.' },
        500,
      );
    }
  }

  // 12. POST /api/billing/portal
  if (method === 'POST' && pathname === '/api/billing/portal') {
    if (!verifySameOriginOrHeader(request)) {
      return jsonResponse(
        {
          ok: false,
          code: 'FORBIDDEN_ORIGIN',
          error: 'Origin validation failed for state-changing billing request.',
        },
        403,
      );
    }

    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;
    const secretOrRes = requireSigningSecretOrResponse(env);
    if (secretOrRes instanceof Response) return secretOrRes;

    try {
      const resolved = await resolveAuthenticatedAccount(
        request,
        env,
        storeOrRes,
        secretOrRes,
        true,
      );
      const cookieHdr = resolved.shouldSetCookie
        ? { 'Set-Cookie': buildSessionCookieHeader(resolved.bearerToken) }
        : undefined;

      const record = await storeOrRes.getAccount(resolved.accountId);
      if (!record?.providerCustomerId) {
        return jsonResponse(
          {
            ok: false,
            code: 'NO_PROVIDER_CUSTOMER',
            error:
              'No provider customer record is linked to this account yet. Complete checkout once a live provider is active, or check your purchase confirmation receipt.',
          },
          404,
          cookieHdr,
        );
      }

      const portal = await createHostedPortalSessionEdge(env, record.providerCustomerId);
      if (!portal.ok) {
        return jsonResponse(
          {
            ok: false,
            code: 'PORTAL_UNAVAILABLE',
            error: portal.error,
          },
          503,
          cookieHdr,
        );
      }

      return jsonResponse(
        {
          ok: true,
          overviewUrl: portal.overviewUrl,
        },
        200,
        cookieHdr,
      );
    } catch (error) {
      console.error('Failed to open billing portal:', error);
      return jsonResponse(
        { ok: false, code: 'BILLING_STORE_ERROR', error: 'Unable to open customer portal.' },
        500,
      );
    }
  }

  // 13. POST /api/billing/sandbox/simulate
  if (method === 'POST' && pathname === '/api/billing/sandbox/simulate') {
    if (!verifySameOriginOrHeader(request)) {
      return jsonResponse(
        {
          ok: false,
          code: 'FORBIDDEN_ORIGIN',
          error: 'Origin validation failed for state-changing billing request.',
        },
        403,
      );
    }

    if (isProductionMode(env)) {
      return jsonResponse(
        {
          ok: false,
          code: 'FORBIDDEN_IN_PRODUCTION',
          error: 'Sandbox webhook simulation is strictly disabled in production mode.',
        },
        403,
      );
    }

    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;
    const secretOrRes = requireSigningSecretOrResponse(env);
    if (secretOrRes instanceof Response) return secretOrRes;

    try {
      const bodyResult = await readRawBodyLimited(request);
      if (!bodyResult.ok) return bodyResult.response;
      let body: Record<string, unknown>;
      try {
        body = parseJsonObjectSafe(bodyResult.rawBody);
      } catch {
        return jsonResponse({ ok: false, code: 'INVALID_JSON', error: 'Invalid JSON body.' }, 400);
      }

      const resolved = await resolveAuthenticatedAccount(
        request,
        env,
        storeOrRes,
        secretOrRes,
        true,
      );
      const cookieHdr = resolved.shouldSetCookie
        ? { 'Set-Cookie': buildSessionCookieHeader(resolved.bearerToken) }
        : undefined;

      const scenario =
        typeof body.scenario === 'string' ? body.scenario : 'purchase_student_monthly';
      const requestedRefCode = normalizeReferralCode(body.referralCode);
      const refPartner = requestedRefCode
        ? await storeOrRes.getReferralPartnerByCode(requestedRefCode)
        : null;
      const validReferralCode =
        refPartner && refPartner.accountId !== resolved.accountId
          ? refPartner.referralCode
          : null;
      const current = (await storeOrRes.getAccount(resolved.accountId))!;
      const nowIso = new Date().toISOString();
      const plus30DaysIso = new Date(Date.now() + 30 * 86_400_000).toISOString();
      const plus365DaysIso = new Date(Date.now() + 365 * 86_400_000).toISOString();
      const randSuffix = `${Date.now()}_${randomHexId(3)}`;

      const sandboxPriceOverrides: Record<string, PriceCatalogTarget> = {
        pri_sandbox_student_mo: {
          kind: 'subscription',
          planId: 'student_plus',
          interval: 'monthly',
          productId: 'pro_sandbox_student',
          creditsBonus: 250_000,
          validityDays: 30,
        },
        pri_sandbox_student_yr: {
          kind: 'subscription',
          planId: 'student_plus',
          interval: 'annual',
          productId: 'pro_sandbox_student',
          creditsBonus: 250_000,
          validityDays: 365,
        },
        pri_sandbox_educator_mo: {
          kind: 'subscription',
          planId: 'educator_plus',
          interval: 'monthly',
          productId: 'pro_sandbox_educator',
          creditsBonus: 500_000,
          validityDays: 30,
        },
        pri_sandbox_educator_yr: {
          kind: 'subscription',
          planId: 'educator_plus',
          interval: 'annual',
          productId: 'pro_sandbox_educator',
          creditsBonus: 500_000,
          validityDays: 365,
        },
        pri_sandbox_ai_burst: {
          kind: 'ai_credit_pack',
          planId: 'exam_prep_pack',
          interval: 'none',
          productId: 'pro_sandbox_ai_burst',
          creditsBonus: 650_000,
          validityDays: 90,
        },
      };

      const customerId =
        current.providerCustomerId ?? `ctm_sbx_${resolved.accountId.slice(5, 17)}`;
      const subId = current.providerSubscriptionId ?? `sub_sbx_${randSuffix}`;
      const lastPaidTxId = current.providerTransactionId ?? `txn_sbx_${randSuffix}`;
      const baseCustomData = {
        accountId: resolved.accountId,
        ...(validReferralCode ? { referralCode: validReferralCode } : {}),
      };

      let eventPayload: Record<string, unknown>;
      if (scenario === 'purchase_student_monthly' || scenario === 'purchase_student_annual') {
        const annual = scenario === 'purchase_student_annual';
        eventPayload = {
          event_id: `evt_sbx_${randSuffix}`,
          event_type: 'transaction.completed',
          occurred_at: nowIso,
          data: {
            id: `txn_sbx_${randSuffix}`,
            status: 'completed',
            customer_id: customerId,
            subscription_id: subId,
            currency_code: 'USD',
            custom_data: baseCustomData,
            billing_period: { starts_at: nowIso, ends_at: annual ? plus365DaysIso : plus30DaysIso },
            details: { totals: { total: annual ? '3999' : '499' } },
            items: [
              {
                price_id: annual ? 'pri_sandbox_student_yr' : 'pri_sandbox_student_mo',
                quantity: 1,
              },
            ],
          },
        };
      } else if (
        scenario === 'purchase_educator_monthly' ||
        scenario === 'purchase_educator_annual'
      ) {
        const annual = scenario === 'purchase_educator_annual';
        eventPayload = {
          event_id: `evt_sbx_${randSuffix}`,
          event_type: 'transaction.completed',
          occurred_at: nowIso,
          data: {
            id: `txn_sbx_${randSuffix}`,
            status: 'completed',
            customer_id: customerId,
            subscription_id: subId,
            currency_code: 'USD',
            custom_data: baseCustomData,
            billing_period: { starts_at: nowIso, ends_at: annual ? plus365DaysIso : plus30DaysIso },
            details: { totals: { total: annual ? '7999' : '999' } },
            items: [
              {
                price_id: annual ? 'pri_sandbox_educator_yr' : 'pri_sandbox_educator_mo',
                quantity: 1,
              },
            ],
          },
        };
      } else if (scenario === 'purchase_ai_burst') {
        eventPayload = {
          event_id: `evt_sbx_${randSuffix}`,
          event_type: 'transaction.completed',
          occurred_at: nowIso,
          data: {
            id: `txn_sbx_${randSuffix}`,
            status: 'completed',
            customer_id: customerId,
            currency_code: 'USD',
            custom_data: baseCustomData,
            details: { totals: { total: '999' } },
            items: [{ price_id: 'pri_sandbox_ai_burst', quantity: 1 }],
          },
        };
      } else if (scenario === 'cancel_subscription') {
        eventPayload = {
          event_id: `evt_sbx_${randSuffix}`,
          event_type: 'subscription.canceled',
          occurred_at: nowIso,
          data: {
            id: subId,
            status: 'canceled',
            customer_id: customerId,
            canceled_at: nowIso,
            current_billing_period: { starts_at: nowIso, ends_at: plus30DaysIso },
            custom_data: { accountId: resolved.accountId },
          },
        };
      } else if (scenario === 'payment_failed') {
        eventPayload = {
          event_id: `evt_sbx_${randSuffix}`,
          event_type: 'transaction.payment_failed',
          occurred_at: nowIso,
          data: {
            id: `txn_fail_${randSuffix}`,
            status: 'past_due',
            customer_id: customerId,
            subscription_id: subId,
            custom_data: { accountId: resolved.accountId },
          },
        };
      } else if (scenario === 'refund' || scenario === 'chargeback') {
        eventPayload = {
          event_id: `evt_sbx_${randSuffix}`,
          event_type: scenario === 'chargeback' ? 'chargeback.created' : 'refund.created',
          occurred_at: nowIso,
          data: {
            id: `adj_sbx_${randSuffix}`,
            transaction_id: lastPaidTxId,
            subscription_id: subId,
            customer_id: customerId,
            action: scenario === 'chargeback' ? 'chargeback' : 'refund',
            status: 'approved',
            custom_data: { accountId: resolved.accountId },
          },
        };
      } else {
        return jsonResponse(
          { ok: false, error: `Unsupported sandbox scenario "${scenario}".` },
          400,
          cookieHdr,
        );
      }

      const sandboxSecret =
        env.BILLING_WEBHOOK_SECRET?.trim() || getAiWebhookSecret(env).secret;
      const rawBody = JSON.stringify(eventPayload);
      const sigHeader = await signBillingWebhookEdge(rawBody, sandboxSecret);
      const result = await verifyAndProcessBillingWebhookEdge({
        rawBody,
        signatureHeader: sigHeader,
        webhookSecret: sandboxSecret,
        provider: 'sandbox_simulator',
        env,
        store: storeOrRes,
        priceMapOverrides: sandboxPriceOverrides,
      });

      const refreshed = (await storeOrRes.getAccount(resolved.accountId))!;
      return jsonResponse(
        {
          ok: result.ok,
          sandboxSimulated: true,
          bearerToken: resolved.bearerToken,
          scenario,
          webhookResult: result,
          entitlement: await storeOrRes.toPublicEntitlementSummary(refreshed),
        },
        result.httpStatus,
        cookieHdr,
      );
    } catch (error) {
      console.error('Failed to run sandbox billing simulation:', error);
      return jsonResponse(
        { ok: false, code: 'BILLING_STORE_ERROR', error: 'Unable to run sandbox simulation.' },
        500,
      );
    }
  }

  // 14. GET /api/referrals/me
  if (method === 'GET' && pathname === '/api/referrals/me') {
    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;
    const secretOrRes = requireSigningSecretOrResponse(env);
    if (secretOrRes instanceof Response) return secretOrRes;

    try {
      const resolved = await resolveAuthenticatedAccount(
        request,
        env,
        storeOrRes,
        secretOrRes,
        true,
      );
      const cookieHdr = resolved.shouldSetCookie
        ? { 'Set-Cookie': buildSessionCookieHeader(resolved.bearerToken) }
        : undefined;

      const profile = await storeOrRes.getReferralPartnerByAccount(resolved.accountId);
      const [stats, entries] = profile
        ? await Promise.all([
            storeOrRes.getAffiliateStatsForPartner(profile.affiliateId),
            storeOrRes.getAffiliateEntriesForPartner(profile.affiliateId, 25),
          ])
        : [null, []];
      const snapshot = getCommercialRuntimeSnapshotEdge(env);
      const summary = buildTeacherReferralDashboardSummary({
        profile,
        stats,
        entries,
        billingEnvironment: snapshot.seller.billingEnvironment,
        educatorAffiliateProgrammeState: snapshot.providerReadinessState.educatorAffiliateProgramme,
      });

      return jsonResponse(
        {
          ok: true,
          bearerToken: resolved.bearerToken,
          summary,
        },
        200,
        cookieHdr,
      );
    } catch (error) {
      console.error('Failed to load educator referral dashboard:', error);
      return jsonResponse(
        { ok: false, code: 'REFERRAL_STORE_ERROR', error: 'Unable to load referral partner summary.' },
        500,
      );
    }
  }

  // 15. POST /api/referrals/enroll
  if (method === 'POST' && pathname === '/api/referrals/enroll') {
    if (!verifySameOriginOrHeader(request)) {
      return jsonResponse(
        {
          ok: false,
          code: 'FORBIDDEN_ORIGIN',
          error: 'Origin validation failed for referral enrollment.',
        },
        403,
      );
    }

    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;
    const secretOrRes = requireSigningSecretOrResponse(env);
    if (secretOrRes instanceof Response) return secretOrRes;

    try {
      const bodyResult = await readRawBodyLimited(request);
      if (!bodyResult.ok) return bodyResult.response;
      let body: Record<string, unknown>;
      try {
        body = parseJsonObjectSafe(bodyResult.rawBody);
      } catch {
        return jsonResponse({ ok: false, code: 'INVALID_JSON', error: 'Invalid JSON body.' }, 400);
      }

      const resolved = await resolveAuthenticatedAccount(
        request,
        env,
        storeOrRes,
        secretOrRes,
        true,
      );
      const cookieHdr = resolved.shouldSetCookie
        ? { 'Set-Cookie': buildSessionCookieHeader(resolved.bearerToken) }
        : undefined;

      const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
      if (displayName.length < 2) {
        return jsonResponse(
          {
            ok: false,
            code: 'INVALID_DISPLAY_NAME',
            error: 'Enter your educator name or department title (at least 2 characters).',
          },
          400,
          cookieHdr,
        );
      }

      const hasExplicitCode =
        typeof body.referralCode === 'string' && body.referralCode.trim().length > 0;
      const referralCode = hasExplicitCode
        ? normalizeReferralCode(body.referralCode)
        : suggestReferralCode(displayName, resolved.accountId);
      if (!referralCode) {
        return jsonResponse(
          {
            ok: false,
            code: 'INVALID_REFERRAL_CODE',
            error:
              'Referral code must be 4–24 characters using letters, numbers, hyphens, or underscores (reserved words excluded).',
          },
          400,
          cookieHdr,
        );
      }

      const upsert = await storeOrRes.upsertReferralPartner({
        accountId: resolved.accountId,
        referralCode,
        displayName,
        institutionName: typeof body.institutionName === 'string' ? body.institutionName : null,
        payoutEmail: typeof body.payoutEmail === 'string' ? body.payoutEmail : null,
      });
      if (!upsert.ok) {
        return jsonResponse(
          {
            ok: false,
            code: 'CODE_TAKEN',
            error: upsert.error,
          },
          409,
          cookieHdr,
        );
      }

      const [stats, entries] = await Promise.all([
        storeOrRes.getAffiliateStatsForPartner(upsert.profile.affiliateId),
        storeOrRes.getAffiliateEntriesForPartner(upsert.profile.affiliateId, 25),
      ]);
      const snapshot = getCommercialRuntimeSnapshotEdge(env);
      const summary = buildTeacherReferralDashboardSummary({
        profile: upsert.profile,
        stats,
        entries,
        billingEnvironment: snapshot.seller.billingEnvironment,
        educatorAffiliateProgrammeState: snapshot.providerReadinessState.educatorAffiliateProgramme,
      });

      return jsonResponse(
        {
          ok: true,
          bearerToken: resolved.bearerToken,
          summary,
        },
        200,
        cookieHdr,
      );
    } catch (error) {
      console.error('Failed to enroll educator referral partner:', error);
      return jsonResponse(
        { ok: false, code: 'REFERRAL_STORE_ERROR', error: 'Unable to save referral partner profile.' },
        500,
      );
    }
  }

  // 16. GET /api/referrals/resolve?code=...
  if (method === 'GET' && pathname === '/api/referrals/resolve') {
    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;

    try {
      const codeParam = url.searchParams.get('code');
      const normalized = normalizeReferralCode(codeParam);
      if (!normalized) {
        return jsonResponse(
          {
            ok: false,
            code: 'INVALID_REFERRAL_CODE',
            error: 'Provide a valid 4–24 character referral code.',
          },
          400,
        );
      }

      const partner = await storeOrRes.getReferralPartnerByCode(normalized);
      if (!partner) {
        return jsonResponse(
          {
            ok: false,
            code: 'REFERRAL_NOT_FOUND',
            error: `Referral code "${normalized}" was not found.`,
          },
          404,
        );
      }

      const stats = await storeOrRes.getAffiliateStatsForPartner(partner.affiliateId);
      const tier = resolveReferralTier(stats.netPaidReferrals);
      const referral: PublicReferralAttributionInfo = {
        referralCode: partner.referralCode,
        affiliateId: partner.affiliateId,
        displayName: partner.displayName,
        institutionName: partner.institutionName,
        tierLabel: tier.label,
        commissionRatePercent: tier.ratePercent,
      };

      return jsonResponse({ ok: true, referral }, 200);
    } catch (error) {
      console.error('Failed to resolve referral code:', error);
      return jsonResponse(
        { ok: false, code: 'REFERRAL_STORE_ERROR', error: 'Unable to resolve referral code.' },
        500,
      );
    }
  }

  // 17. GET /api/acquisition/config (public metadata only — never exposes enquiries PII or secrets)
  if (method === 'GET' && pathname === '/api/acquisition/config') {
    const contactEmail =
      env.ACQUISITION_CONTACT_EMAIL?.trim() || env.COMMERCIAL_SUPPORT_EMAIL?.trim() || null;
    const payload: AcquisitionPublicConfig = {
      ok: true,
      status: ACQUISITION_PUBLIC_STATUS.statusCode,
      statusLabel: ACQUISITION_PUBLIC_STATUS.statusLabel,
      revenueDisclosure: ACQUISITION_PUBLIC_STATUS.revenueDisclosure,
      enquiryBackendReady: Boolean(env.DB),
      contactEmail,
      mailtoFallbackAvailable: Boolean(contactEmail),
    };
    return jsonResponse(payload, 200);
  }

  // 18. POST /api/acquisition/enquiries (origin-checked, honeypot-filtered, rate-limited D1 insert)
  if (method === 'POST' && pathname === '/api/acquisition/enquiries') {
    if (!verifySameOriginOrHeader(request)) {
      return jsonResponse(
        {
          ok: false,
          code: 'FORBIDDEN_ORIGIN',
          error: 'Origin validation failed for acquisition enquiry submission.',
        },
        403,
      );
    }

    const clientIp =
      request.headers.get('cf-connecting-ip') ||
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      'unknown';
    if (!checkEnquiryRateLimit(clientIp)) {
      return jsonResponse(
        {
          ok: false,
          code: 'ENQUIRY_RATE_LIMITED',
          error: 'Too many acquisition enquiries submitted recently. Please wait a few minutes and try again.',
        },
        429,
      );
    }

    const storeOrRes = requireDatabase(env);
    if (storeOrRes instanceof Response) return storeOrRes;

    try {
      const bodyResult = await readRawBodyLimited(request);
      if (!bodyResult.ok) return bodyResult.response;
      let body: Record<string, unknown>;
      try {
        body = parseJsonObjectSafe(bodyResult.rawBody);
      } catch {
        return jsonResponse({ ok: false, code: 'INVALID_JSON', error: 'Invalid JSON body.' }, 400);
      }

      const validated = validateAcquisitionEnquiryInput(body);
      if (!validated.ok) {
        return jsonResponse(
          {
            ok: false,
            code: validated.code,
            field: validated.field,
            error: validated.error,
          },
          400,
        );
      }

      const saved = await storeOrRes.createAcquisitionEnquiry(validated.value);
      return jsonResponse(
        {
          ok: true,
          enquiryId: saved.id,
          referenceCode: saved.referenceCode,
          receivedAt: saved.createdAt,
          status: saved.status,
        },
        201,
      );
    } catch (error) {
      console.error('Failed to persist acquisition enquiry:', error);
      return jsonResponse(
        {
          ok: false,
          code: 'ENQUIRY_STORE_ERROR',
          error: 'Unable to record acquisition enquiry right now.',
        },
        500,
      );
    }
  }

  return jsonResponse({ ok: false, code: 'NOT_FOUND', error: 'API route not found.' }, 404);
}
