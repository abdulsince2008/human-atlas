import { AI_SUBSCRIPTION_PLANS, type SubscriptionPlanId } from '../app/ai/quota';
import {
  getDefaultCommercialRuntimeSnapshot,
  type BillingInterval,
  type BillingProviderChoice,
  type CommercialPlanId,
  type CommercialRuntimeSnapshot,
} from '../app/commercial/commercial-config';
import {
  canAttributeReferral,
  normalizeReferralCode,
  resolveReferralTier,
} from '../app/commercial/referral-program';
import type { EdgeEnv } from './cf-types';
import type {
  D1BillingStore,
  PaidTierPlanId,
  SubscriptionLifecycleStatus,
} from './d1-billing-store';
import {
  base64ToBytes,
  bytesToBase64,
  hexToBytes,
  hmacSha256Hex,
  hmacSha256Raw,
  safeEqualBytes,
  utf8ToBytes,
} from './edge-crypto';

function envBool(env: EdgeEnv, key: keyof EdgeEnv): boolean {
  const val = env[key];
  return typeof val === 'string' && val.trim().toLowerCase() === 'true';
}

function envStr(env: EdgeEnv, key: keyof EdgeEnv): string | null {
  const val = env[key];
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed : null;
}

function resolveProviderChoice(raw: string | null): BillingProviderChoice {
  const lower = raw?.toLowerCase();
  if (
    lower === 'whop' ||
    lower === 'creem' ||
    lower === 'paddle' ||
    lower === 'custom' ||
    lower === 'unselected'
  ) {
    return lower;
  }
  return 'whop';
}

export function getCommercialRuntimeSnapshotEdge(env: EdgeEnv): CommercialRuntimeSnapshot {
  const base = getDefaultCommercialRuntimeSnapshot();
  const billingProvider = resolveProviderChoice(envStr(env, 'BILLING_PROVIDER'));
  const billingEnv =
    envStr(env, 'BILLING_ENVIRONMENT')?.toLowerCase() === 'production' ? 'production' : 'sandbox';
  const clientToken = envStr(env, 'BILLING_CLIENT_TOKEN');
  const apiKey = envStr(env, 'BILLING_API_KEY');
  const webhookSecret = envStr(env, 'BILLING_WEBHOOK_SECRET');
  const portalUrl = envStr(env, 'BILLING_PORTAL_URL');

  const seller = {
    tradingName: envStr(env, 'COMMERCIAL_TRADING_NAME') ?? 'Alphatomy',
    legalSellerName: envStr(env, 'COMMERCIAL_SELLER_NAME'),
    sellerType: envStr(env, 'COMMERCIAL_SELLER_TYPE'),
    sellerCountry: envStr(env, 'COMMERCIAL_SELLER_COUNTRY'),
    supportEmail: envStr(env, 'COMMERCIAL_SUPPORT_EMAIL'),
    supportPhone: envStr(env, 'COMMERCIAL_SUPPORT_PHONE'),
    approvedDomain: envStr(env, 'BILLING_APPROVED_DOMAIN'),
    pricingConfirmed: envBool(env, 'COMMERCIAL_PRICING_CONFIRMED'),
    sellerApprovedByProvider: envBool(env, 'COMMERCIAL_SELLER_APPROVED'),
    domainApprovedByProvider: envBool(env, 'COMMERCIAL_DOMAIN_APPROVED'),
    policiesPublished: env.COMMERCIAL_POLICIES_PUBLISHED
      ? envBool(env, 'COMMERCIAL_POLICIES_PUBLISHED')
      : true,
    billingProvider,
    billingEnvironment: billingEnv as 'sandbox' | 'production',
    billingClientConfigured: Boolean(clientToken),
    portalUrl,
    liveCheckoutEnabled: false,
  };

  const billingCatalog: CommercialRuntimeSnapshot['billingCatalog'] = {
    free_explorer: {
      productId: null,
      monthlyPriceId: null,
      annualPriceId: null,
      monthlyCheckoutUrl: null,
      annualCheckoutUrl: null,
    },
    student_plus: {
      productId: envStr(env, 'BILLING_PRODUCT_STUDENT_PLUS'),
      monthlyPriceId: envStr(env, 'BILLING_PRICE_STUDENT_PLUS_MONTHLY'),
      annualPriceId: envStr(env, 'BILLING_PRICE_STUDENT_PLUS_ANNUAL'),
      monthlyCheckoutUrl: envStr(env, 'BILLING_CHECKOUT_URL_STUDENT_PLUS_MONTHLY'),
      annualCheckoutUrl: envStr(env, 'BILLING_CHECKOUT_URL_STUDENT_PLUS_ANNUAL'),
    },
    educator_plus: {
      productId: envStr(env, 'BILLING_PRODUCT_EDUCATOR_PLUS'),
      monthlyPriceId: envStr(env, 'BILLING_PRICE_EDUCATOR_PLUS_MONTHLY'),
      annualPriceId: envStr(env, 'BILLING_PRICE_EDUCATOR_PLUS_ANNUAL'),
      monthlyCheckoutUrl: envStr(env, 'BILLING_CHECKOUT_URL_EDUCATOR_PLUS_MONTHLY'),
      annualCheckoutUrl: envStr(env, 'BILLING_CHECKOUT_URL_EDUCATOR_PLUS_ANNUAL'),
    },
    institution_custom: {
      productId: null,
      monthlyPriceId: null,
      annualPriceId: null,
      monthlyCheckoutUrl: null,
      annualCheckoutUrl: null,
    },
  };

  const aiAddonsCatalog: CommercialRuntimeSnapshot['aiAddonsCatalog'] = {
    student_monthly: {
      productId: envStr(env, 'BILLING_PRODUCT_AI_MONTHLY'),
      priceId: envStr(env, 'BILLING_PRICE_AI_MONTHLY'),
      checkoutUrl: envStr(env, 'BILLING_CHECKOUT_URL_AI_MONTHLY'),
    },
    exam_prep_pack: {
      productId: envStr(env, 'BILLING_PRODUCT_AI_BURST'),
      priceId: envStr(env, 'BILLING_PRICE_AI_BURST'),
      checkoutUrl: envStr(env, 'BILLING_CHECKOUT_URL_AI_BURST'),
    },
  };

  const missingRequirements: string[] = [];
  if (billingProvider === 'unselected') {
    missingRequirements.push(
      'Payment provider / Merchant of Record (e.g., Whop, Creem, Paddle, or another processor) has not yet been finalized by the owner.',
    );
  }
  if (!seller.legalSellerName || !seller.sellerType || !seller.sellerCountry) {
    missingRequirements.push('Seller legal name, seller type, and country must be supplied.');
  }
  if (!seller.supportEmail || !seller.supportPhone) {
    missingRequirements.push('Owner-confirmed support email and support phone number are missing.');
  }
  if (!seller.pricingConfirmed) {
    missingRequirements.push('Draft subscription prices must be confirmed by the owner.');
  }
  if (!seller.sellerApprovedByProvider) {
    missingRequirements.push('Payment provider seller onboarding & KYC verification are not yet approved.');
  }
  if (!seller.domainApprovedByProvider || !seller.approvedDomain) {
    missingRequirements.push('Production domain approval and BILLING_APPROVED_DOMAIN are not yet configured.');
  }
  if (
    (!billingCatalog.student_plus.monthlyPriceId && !billingCatalog.student_plus.monthlyCheckoutUrl) ||
    (!billingCatalog.educator_plus.monthlyPriceId && !billingCatalog.educator_plus.monthlyCheckoutUrl)
  ) {
    missingRequirements.push('Provider catalog product/price IDs or hosted checkout URLs are not configured yet.');
  }
  if (!webhookSecret || (!apiKey && !clientToken && !billingCatalog.student_plus.monthlyCheckoutUrl)) {
    missingRequirements.push('Provider webhook secret and API/checkout credentials are not configured.');
  }

  const hasAnySandboxProduct = Boolean(
    billingCatalog.student_plus.monthlyPriceId ||
      billingCatalog.student_plus.monthlyCheckoutUrl ||
      billingCatalog.educator_plus.monthlyPriceId ||
      billingCatalog.educator_plus.monthlyCheckoutUrl ||
      aiAddonsCatalog.student_monthly.priceId,
  );
  const sandboxReady = Boolean(
    billingProvider !== 'unselected' && billingEnv === 'sandbox' && hasAnySandboxProduct,
  );

  const liveCheckoutAllowed = Boolean(
    envBool(env, 'COMMERCIAL_LIVE_CHECKOUT_ENABLED') &&
      billingProvider !== 'unselected' &&
      billingEnv === 'production' &&
      missingRequirements.length === 0,
  );
  seller.liveCheckoutEnabled = liveCheckoutAllowed;

  return {
    ...base,
    seller,
    billingCatalog,
    aiAddonsCatalog,
    missingRequirements,
    sandboxReady,
    liveCheckoutAllowed,
    providerReadinessState: {
      providerSelection: billingProvider === 'unselected' ? 'BLOCKED_OWNER_PROVIDER_CHOICE' : 'READY',
      sellerAccount: seller.sellerApprovedByProvider ? 'READY' : 'BLOCKED_HUMAN_INPUT',
      productCategory: envBool(env, 'COMMERCIAL_PRODUCT_CATEGORY_APPROVED')
        ? 'READY'
        : 'BLOCKED_PROVIDER_CONFIRMATION',
      educatorAffiliateProgramme: 'DISABLED_PENDING_PROVIDER_WRITTEN_APPROVAL',
    },
  };
}

export interface PriceCatalogTarget {
  kind: 'subscription' | 'ai_credit_pack';
  planId: CommercialPlanId | SubscriptionPlanId;
  interval: BillingInterval;
  productId: string | null;
  creditsBonus: number;
  validityDays: number | null;
}

export function resolveCatalogPriceTargetEdge(
  priceOrProductId: string | null | undefined,
  snapshot: CommercialRuntimeSnapshot,
  extraOverrides?: Record<string, PriceCatalogTarget>,
): PriceCatalogTarget | null {
  if (!priceOrProductId) return null;
  if (extraOverrides && extraOverrides[priceOrProductId]) {
    return extraOverrides[priceOrProductId];
  }

  const sp = snapshot.billingCatalog.student_plus;
  if (sp.monthlyPriceId && priceOrProductId === sp.monthlyPriceId) {
    return {
      kind: 'subscription',
      planId: 'student_plus',
      interval: 'monthly',
      productId: sp.productId,
      creditsBonus: 250_000,
      validityDays: 30,
    };
  }
  if (sp.annualPriceId && priceOrProductId === sp.annualPriceId) {
    return {
      kind: 'subscription',
      planId: 'student_plus',
      interval: 'annual',
      productId: sp.productId,
      creditsBonus: 250_000,
      validityDays: 365,
    };
  }

  const ep = snapshot.billingCatalog.educator_plus;
  if (ep.monthlyPriceId && priceOrProductId === ep.monthlyPriceId) {
    return {
      kind: 'subscription',
      planId: 'educator_plus',
      interval: 'monthly',
      productId: ep.productId,
      creditsBonus: 500_000,
      validityDays: 30,
    };
  }
  if (ep.annualPriceId && priceOrProductId === ep.annualPriceId) {
    return {
      kind: 'subscription',
      planId: 'educator_plus',
      interval: 'annual',
      productId: ep.productId,
      creditsBonus: 500_000,
      validityDays: 365,
    };
  }

  const aiM = snapshot.aiAddonsCatalog.student_monthly;
  if (aiM.priceId && priceOrProductId === aiM.priceId) {
    const plan = AI_SUBSCRIPTION_PLANS.find((p) => p.id === 'student_monthly')!;
    return {
      kind: 'ai_credit_pack',
      planId: 'student_monthly',
      interval: 'monthly',
      productId: aiM.productId,
      creditsBonus: plan.creditsIncluded,
      validityDays: plan.validityDays,
    };
  }

  const aiB = snapshot.aiAddonsCatalog.exam_prep_pack;
  if (aiB.priceId && priceOrProductId === aiB.priceId) {
    const plan = AI_SUBSCRIPTION_PLANS.find((p) => p.id === 'exam_prep_pack')!;
    return {
      kind: 'ai_credit_pack',
      planId: 'exam_prep_pack',
      interval: 'none',
      productId: aiB.productId,
      creditsBonus: plan.creditsIncluded,
      validityDays: plan.validityDays,
    };
  }

  return null;
}

export async function signBillingWebhookEdge(
  rawBody: string,
  secret: string,
  timestampSec = Math.floor(Date.now() / 1000),
): Promise<string> {
  const signedPayload = `${timestampSec}:${rawBody}`;
  const digest = await hmacSha256Hex(secret, signedPayload);
  return `ts=${timestampSec};v1=${digest}`;
}

export async function signWhopStandardWebhookEdge(params: {
  webhookId: string;
  timestampSec?: number;
  rawBody: string;
  secret: string;
}): Promise<string> {
  const ts = params.timestampSec ?? Math.floor(Date.now() / 1000);
  const keyBytes = params.secret.startsWith('whsec_')
    ? base64ToBytes(params.secret.slice(6))
    : utf8ToBytes(params.secret);
  const signedContent = `${params.webhookId}.${ts}.${params.rawBody}`;
  const sigBytes = await hmacSha256Raw(keyBytes, signedContent);
  return `v1,${bytesToBase64(sigBytes)}`;
}

export async function verifySignedWebhookHeaderEdge(params: {
  rawBody: string;
  signatureHeader: string | undefined;
  timestampHeader?: string | undefined;
  webhookIdHeader?: string | undefined;
  secret: string;
  maxReplayAgeSeconds?: number;
}): Promise<{ ok: true } | { ok: false; code: string; error: string }> {
  if (!params.signatureHeader) {
    return {
      ok: false,
      code: 'MISSING_BILLING_SIGNATURE',
      error: 'Missing webhook signature header.',
    };
  }

  const maxAge = params.maxReplayAgeSeconds ?? 300;
  const header = params.signatureHeader.trim();

  if (params.webhookIdHeader && header.includes(',')) {
    const msgId = params.webhookIdHeader.trim();
    const rawTs = params.timestampHeader?.trim() ?? '';
    if (!/^\d+$/.test(rawTs)) {
      return {
        ok: false,
        code: 'WEBHOOK_TIMESTAMP_OUT_OF_RANGE',
        error: 'Whop Standard Webhook timestamp header is missing or invalid.',
      };
    }
    const tsNum = Number(rawTs);
    if (Math.abs(Math.floor(Date.now() / 1000) - tsNum) > maxAge) {
      return {
        ok: false,
        code: 'WEBHOOK_TIMESTAMP_OUT_OF_RANGE',
        error: 'Webhook signature timestamp is outside allowed replay window.',
      };
    }
    const signedContent = `${msgId}.${rawTs}.${params.rawBody}`;
    const keyBytes = params.secret.startsWith('whsec_')
      ? base64ToBytes(params.secret.slice(6))
      : utf8ToBytes(params.secret);
    const expectedDigest = await hmacSha256Raw(keyBytes, signedContent);

    const entries = header.split(/\s+/).filter(Boolean);
    let verified = false;
    for (const entry of entries) {
      const commaIdx = entry.indexOf(',');
      if (commaIdx === -1) continue;
      const version = entry.slice(0, commaIdx).trim();
      const b64Sig = entry.slice(commaIdx + 1).trim();
      if (version === 'v1' && b64Sig) {
        try {
          const providedDigest = base64ToBytes(b64Sig);
          if (safeEqualBytes(providedDigest, expectedDigest)) {
            verified = true;
            break;
          }
        } catch {
          // Ignore malformed base64 segment
        }
      }
    }
    if (!verified) {
      return {
        ok: false,
        code: 'INVALID_BILLING_SIGNATURE',
        error: 'Whop Standard Webhook signature verification failed.',
      };
    }
    return { ok: true };
  }

  let tsSec: number | null = null;
  let providedHex: string | null = null;

  if (header.includes(';') || header.includes(',')) {
    const tokens = header.split(/[;,]/).map((s) => s.trim());
    for (const tok of tokens) {
      const eq = tok.indexOf('=');
      if (eq === -1) continue;
      const k = tok.slice(0, eq).trim().toLowerCase();
      const v = tok.slice(eq + 1).trim();
      if ((k === 'ts' || k === 't') && /^\d+$/.test(v)) {
        tsSec = Number(v);
      } else if ((k === 'v1' || k === 'h1' || k === 'sig') && /^[a-fA-F0-9]{64}$/.test(v)) {
        providedHex = v.toLowerCase();
      }
    }
  } else {
    const cleaned = header.replace(/^sha256=/i, '').trim().toLowerCase();
    if (/^[a-f0-9]{64}$/.test(cleaned)) {
      providedHex = cleaned;
    }
    if (params.timestampHeader && /^\d+$/.test(params.timestampHeader.trim())) {
      tsSec = Number(params.timestampHeader.trim());
    }
  }

  if (!tsSec || Math.abs(Math.floor(Date.now() / 1000) - tsSec) > maxAge) {
    return {
      ok: false,
      code: 'WEBHOOK_TIMESTAMP_OUT_OF_RANGE',
      error: 'Webhook signature timestamp is missing or outside allowed replay window.',
    };
  }

  if (!providedHex) {
    return {
      ok: false,
      code: 'INVALID_BILLING_SIGNATURE',
      error: 'Webhook signature format is invalid.',
    };
  }

  const signedPayload = `${tsSec}:${params.rawBody}`;
  const expectedHex = (await hmacSha256Hex(params.secret, signedPayload)).toLowerCase();
  const bufA = hexToBytes(providedHex);
  const bufB = hexToBytes(expectedHex);
  if (!bufA || !bufB || !safeEqualBytes(bufA, bufB)) {
    return {
      ok: false,
      code: 'INVALID_BILLING_SIGNATURE',
      error: 'Webhook HMAC signature verification failed.',
    };
  }

  return { ok: true };
}

export interface ProcessBillingWebhookResult {
  ok: boolean;
  httpStatus: number;
  code: string;
  eventId?: string;
  eventType?: string;
  alreadyProcessed?: boolean;
  accountId?: string;
  error?: string;
}

function parseIsoMs(value: unknown, fallback = Date.now()): number {
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return ms;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return fallback;
}

export async function verifyAndProcessBillingWebhookEdge(params: {
  rawBody: string;
  signatureHeader: string | undefined;
  timestampHeader?: string | undefined;
  webhookIdHeader?: string | undefined;
  webhookSecret: string | null;
  provider?: string;
  env: EdgeEnv;
  store: D1BillingStore;
  priceMapOverrides?: Record<string, PriceCatalogTarget>;
  maxReplayAgeSeconds?: number;
}): Promise<ProcessBillingWebhookResult> {
  const { store } = params;
  if (!params.webhookSecret) {
    return {
      ok: false,
      httpStatus: 503,
      code: 'WEBHOOK_SECRET_MISSING',
      error: 'BILLING_WEBHOOK_SECRET is not configured.',
    };
  }

  const sigCheck = await verifySignedWebhookHeaderEdge({
    rawBody: params.rawBody,
    signatureHeader: params.signatureHeader,
    timestampHeader: params.timestampHeader,
    webhookIdHeader: params.webhookIdHeader,
    secret: params.webhookSecret,
    maxReplayAgeSeconds: params.maxReplayAgeSeconds,
  });
  if (!sigCheck.ok) {
    return {
      ok: false,
      httpStatus: 401,
      code: sigCheck.code,
      error: sigCheck.error,
    };
  }

  let parsed: Record<string, unknown>;
  try {
    const obj = JSON.parse(params.rawBody);
    if (!obj || typeof obj !== 'object') throw new Error('Invalid JSON object');
    parsed = obj as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_WEBHOOK_PAYLOAD',
      error: 'Webhook request body must be valid JSON.',
    };
  }

  const eventId =
    typeof parsed.eventId === 'string'
      ? parsed.eventId
      : typeof parsed.event_id === 'string'
        ? parsed.event_id
        : typeof parsed.id === 'string'
          ? parsed.id
          : params.webhookIdHeader?.trim() || '';
  const eventType = String(
    parsed.eventType ?? parsed.event_type ?? parsed.type ?? parsed.action ?? '',
  );
  if (!eventId || !eventType) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'MISSING_EVENT_METADATA',
      error: 'Webhook payload must include eventId/event_id and eventType/event_type.',
    };
  }

  const occurredAt = parseIsoMs(
    parsed.occurredAt ?? parsed.occurred_at ?? parsed.created_at ?? parsed.timestamp,
  );
  const providerName =
    params.provider ??
    (typeof parsed.provider === 'string' && parsed.provider.trim()
      ? parsed.provider.trim()
      : 'whop');

  const prior = await store.hasProcessedWebhookEvent(eventId);
  if (prior) {
    return {
      ok: true,
      httpStatus: 200,
      code: 'ALREADY_PROCESSED',
      eventId,
      eventType,
      alreadyProcessed: true,
      accountId: prior.accountId ?? undefined,
    };
  }

  const data = (parsed.data ?? parsed.object ?? {}) as Record<string, unknown>;
  const whopUserObj = (data.user && typeof data.user === 'object' ? data.user : {}) as Record<
    string,
    unknown
  >;
  const whopMembershipObj = (
    data.membership && typeof data.membership === 'object' ? data.membership : {}
  ) as Record<string, unknown>;
  const whopMembershipMetadata =
    whopMembershipObj.metadata && typeof whopMembershipObj.metadata === 'object'
      ? (whopMembershipObj.metadata as Record<string, unknown>)
      : null;
  const primaryCustom =
    (data.customData && typeof data.customData === 'object' ? data.customData : null) ??
    (data.custom_data && typeof data.custom_data === 'object' ? data.custom_data : null) ??
    (data.metadata && typeof data.metadata === 'object' ? data.metadata : null);
  const customData: Record<string, unknown> = {
    ...(whopMembershipMetadata ?? {}),
    ...((primaryCustom as Record<string, unknown> | null) ?? {}),
  };
  const whopPlanObj = (data.plan && typeof data.plan === 'object' ? data.plan : {}) as Record<
    string,
    unknown
  >;
  const whopProductObj = (
    data.product && typeof data.product === 'object' ? data.product : {}
  ) as Record<string, unknown>;

  const providerCustomerId =
    typeof data.customerId === 'string'
      ? data.customerId
      : typeof data.customer_id === 'string'
        ? data.customer_id
        : typeof whopUserObj.id === 'string'
          ? whopUserObj.id
          : typeof data.user_id === 'string'
            ? data.user_id
            : null;
  const providerSubscriptionId =
    eventType.startsWith('subscription.') || eventType.startsWith('membership.')
      ? typeof data.id === 'string'
        ? data.id
        : null
      : typeof data.subscriptionId === 'string'
        ? data.subscriptionId
        : typeof data.subscription_id === 'string'
          ? data.subscription_id
          : typeof whopMembershipObj.id === 'string'
            ? whopMembershipObj.id
            : typeof data.membership_id === 'string'
              ? data.membership_id
              : null;
  const providerTransactionId =
    eventType.startsWith('transaction.') ||
    eventType.startsWith('payment.') ||
    eventType.startsWith('checkout.')
      ? typeof data.id === 'string'
        ? data.id
        : null
      : typeof data.transactionId === 'string'
        ? data.transactionId
        : typeof data.transaction_id === 'string'
          ? data.transaction_id
          : typeof data.payment_id === 'string'
            ? data.payment_id
            : null;

  let account =
    typeof customData.accountId === 'string'
      ? await store.getAccount(customData.accountId)
      : null;
  if (!account && typeof customData.firebaseUid === 'string') {
    account = await store.getAccountByFirebaseUid(customData.firebaseUid);
  }
  if (!account && providerSubscriptionId) {
    account = await store.getAccountByProviderSubscriptionId(providerSubscriptionId);
  }
  if (!account && providerCustomerId) {
    account = await store.getAccountByProviderCustomerId(providerCustomerId);
  }

  if (!account) {
    await store.recordProcessedWebhookEvent({
      eventId,
      eventType,
      provider: providerName,
      occurredAt,
      accountId: null,
      outcome: 'missing_account_mapping',
      summary: 'Rejected entitlement grant because event could not be mapped to an Alphatomy account.',
    });
    return {
      ok: false,
      httpStatus: 422,
      code: 'MISSING_ACCOUNT_MAPPING',
      eventId,
      eventType,
      error:
        'Webhook verified, but account mapping (metadata.accountId / customerId / subscriptionId) was not found.',
    };
  }

  const snapshot = getCommercialRuntimeSnapshotEdge(params.env);
  const items = Array.isArray(data.items) ? (data.items as Array<Record<string, unknown>>) : [];
  const firstItem = items[0] ?? {};
  const firstPriceObj = (firstItem.price ?? {}) as Record<string, unknown>;
  const priceOrProductId =
    typeof firstItem.priceId === 'string'
      ? firstItem.priceId
      : typeof firstItem.price_id === 'string'
        ? firstItem.price_id
        : typeof firstPriceObj.id === 'string'
          ? firstPriceObj.id
          : typeof whopPlanObj.id === 'string'
            ? whopPlanObj.id
            : typeof data.plan_id === 'string'
              ? data.plan_id
              : typeof data.planId === 'string'
                ? data.planId
                : typeof data.priceId === 'string'
                  ? data.priceId
                  : typeof data.price_id === 'string'
                    ? data.price_id
                    : typeof whopProductObj.id === 'string'
                      ? whopProductObj.id
                      : typeof data.productId === 'string'
                        ? data.productId
                        : typeof data.product_id === 'string'
                          ? data.product_id
                          : null;

  if (
    eventType === 'transaction.completed' ||
    eventType === 'transaction.paid' ||
    eventType === 'payment.completed' ||
    eventType === 'payment.succeeded' ||
    eventType === 'checkout.completed'
  ) {
    const target = resolveCatalogPriceTargetEdge(
      priceOrProductId,
      snapshot,
      params.priceMapOverrides,
    );
    if (!target) {
      await store.recordProcessedWebhookEvent({
        eventId,
        eventType,
        provider: providerName,
        occurredAt,
        accountId: account.accountId,
        outcome: 'unknown_price_id',
        summary: `Rejected transaction because plan/price/product ID "${priceOrProductId ?? 'none'}" is not mapped in catalog.`,
      });
      return {
        ok: false,
        httpStatus: 422,
        code: 'UNKNOWN_PRICE_ID',
        eventId,
        eventType,
        accountId: account.accountId,
        error: `Unknown provider plan/price/product ID "${priceOrProductId ?? 'none'}".`,
      };
    }

    const details = (data.details ?? {}) as Record<string, unknown>;
    const totals = (details.totals ?? {}) as Record<string, unknown>;
    let totalMinor = Number(totals.total ?? totals.grandTotal ?? data.amountCents ?? 0) || 0;
    if (!totalMinor) {
      const whopRawAmt =
        Number(data.final_amount ?? data.subtotal ?? data.total ?? data.amount ?? 0) || 0;
      totalMinor =
        Number.isInteger(whopRawAmt) && whopRawAmt >= 100
          ? whopRawAmt
          : Math.round(whopRawAmt * 100);
    }
    const currencyCode =
      typeof data.currencyCode === 'string'
        ? data.currencyCode
        : typeof data.currency_code === 'string'
          ? data.currency_code
          : typeof data.currency === 'string'
            ? data.currency
            : 'USD';
    const billingPeriod = (data.billingPeriod ?? data.billing_period ?? {}) as Record<
      string,
      unknown
    >;
    const periodStart =
      billingPeriod.startsAt ?? billingPeriod.starts_at
        ? parseIsoMs(billingPeriod.startsAt ?? billingPeriod.starts_at, occurredAt)
        : occurredAt;
    const periodEnd =
      billingPeriod.endsAt ?? billingPeriod.ends_at
        ? parseIsoMs(
            billingPeriod.endsAt ?? billingPeriod.ends_at,
            occurredAt + (target.validityDays ?? 30) * 86_400_000,
          )
        : occurredAt + (target.validityDays ?? 30) * 86_400_000;

    if (target.kind === 'ai_credit_pack') {
      await store.applyAiQuotaPurchase({
        accountId: account.accountId,
        provider: providerName,
        providerEventId: eventId,
        providerTransactionId,
        providerCustomerId,
        productId: target.productId,
        priceId: priceOrProductId,
        aiPlanId: target.planId as SubscriptionPlanId,
        amountCents: totalMinor,
        currency: currencyCode,
        creditsGranted: target.creditsBonus,
        validityDays: target.validityDays,
        paidAt: occurredAt,
      });
    } else {
      await store.applySubscriptionUpdate({
        accountId: account.accountId,
        provider: providerName,
        providerEventId: eventId,
        providerCustomerId,
        providerSubscriptionId,
        providerTransactionId,
        productId: target.productId,
        priceId: priceOrProductId,
        activePlanId: target.planId as PaidTierPlanId,
        billingInterval:
          target.interval === 'monthly' || target.interval === 'annual'
            ? target.interval
            : 'monthly',
        subscriptionStatus: 'active',
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        refundStatus: 'none',
        amountCents: totalMinor,
        currency: currencyCode,
        creditsBonus: target.creditsBonus,
        recordTransaction: true,
        occurredAt,
      });
    }

    const rawRefCode =
      typeof customData.referralCode === 'string'
        ? customData.referralCode
        : typeof customData.referral_code === 'string'
          ? customData.referral_code
          : typeof customData.ref === 'string'
            ? customData.ref
            : typeof data.referralCode === 'string'
              ? data.referralCode
              : null;
    const cleanRefCode = normalizeReferralCode(rawRefCode);
    if (cleanRefCode && totalMinor > 0) {
      const partner = await store.getReferralPartnerByCode(cleanRefCode);
      if (
        partner &&
        canAttributeReferral({
          partnerAccountId: partner.accountId,
          buyerAccountId: account.accountId,
          amountCents: totalMinor,
        }).ok
      ) {
        const partnerStats = await store.getAffiliateStatsForPartner(partner.affiliateId);
        const partnerTier = resolveReferralTier(partnerStats.netPaidReferrals);
        await store.recordAffiliateCommissionEntry({
          affiliateId: partner.affiliateId,
          qualifyingTransactionId: providerTransactionId || eventId,
          internalCustomerId: account.accountId,
          commissionBasisCents: totalMinor,
          commissionRateBps: partnerTier.rateBps,
        });
      }
    }

    await store.recordProcessedWebhookEvent({
      eventId,
      eventType,
      provider: providerName,
      occurredAt,
      accountId: account.accountId,
      outcome: 'provisioned',
      summary: `Provisioned ${target.planId} via ${eventType}`,
    });

    return {
      ok: true,
      httpStatus: 200,
      code: 'PROVISIONED',
      eventId,
      eventType,
      accountId: account.accountId,
    };
  }

  if (
    eventType === 'subscription.created' ||
    eventType === 'subscription.activated' ||
    eventType === 'subscription.active' ||
    eventType === 'subscription.updated' ||
    eventType === 'subscription.resumed' ||
    eventType === 'membership.activated' ||
    eventType === 'membership.went_valid'
  ) {
    const target = resolveCatalogPriceTargetEdge(
      priceOrProductId,
      snapshot,
      params.priceMapOverrides,
    );
    const activePlan: PaidTierPlanId =
      target && target.kind === 'subscription'
        ? (target.planId as PaidTierPlanId)
        : account.activePlanId;
    if (!target && priceOrProductId) {
      await store.recordProcessedWebhookEvent({
        eventId,
        eventType,
        provider: providerName,
        occurredAt,
        accountId: account.accountId,
        outcome: 'unknown_price_id',
        summary: `Rejected subscription update for unknown price/product ID "${priceOrProductId}".`,
      });
      return {
        ok: false,
        httpStatus: 422,
        code: 'UNKNOWN_PRICE_ID',
        eventId,
        eventType,
        accountId: account.accountId,
        error: `Unknown provider price/product ID "${priceOrProductId}".`,
      };
    }

    const rawStatus = String(data.status ?? 'active').toLowerCase();
    const subStatus: SubscriptionLifecycleStatus =
      rawStatus === 'trialing'
        ? 'trialing'
        : rawStatus === 'past_due'
          ? 'past_due'
          : rawStatus === 'paused'
            ? 'paused'
            : rawStatus === 'canceled' || rawStatus === 'cancelled'
              ? 'canceled'
              : 'active';

    const curPeriod = (data.currentBillingPeriod ?? data.current_billing_period ?? {}) as Record<
      string,
      unknown
    >;
    const schedChange = (data.scheduledChange ?? data.scheduled_change ?? null) as Record<
      string,
      unknown
    > | null;
    const cancelScheduled = schedChange?.action === 'cancel' || Boolean(data.cancel_at_period_end);
    const canceledAtVal = data.canceledAt ?? data.canceled_at;

    await store.applySubscriptionUpdate({
      accountId: account.accountId,
      provider: providerName,
      providerEventId: eventId,
      providerCustomerId,
      providerSubscriptionId,
      productId: target?.productId ?? account.productId,
      priceId: priceOrProductId ?? account.priceId,
      activePlanId: subStatus === 'canceled' ? 'free_explorer' : activePlan,
      billingInterval:
        target?.interval === 'monthly' || target?.interval === 'annual'
          ? target.interval
          : account.billingInterval,
      subscriptionStatus: subStatus,
      currentPeriodStart:
        curPeriod.startsAt ?? curPeriod.starts_at
          ? parseIsoMs(curPeriod.startsAt ?? curPeriod.starts_at)
          : account.currentPeriodStart,
      currentPeriodEnd:
        curPeriod.endsAt ?? curPeriod.ends_at
          ? parseIsoMs(curPeriod.endsAt ?? curPeriod.ends_at)
          : data.renewal_period_end
            ? parseIsoMs(data.renewal_period_end)
            : account.currentPeriodEnd,
      cancelAtPeriodEnd: cancelScheduled || Boolean(canceledAtVal),
      canceledAt: canceledAtVal ? parseIsoMs(canceledAtVal) : null,
      refundStatus: 'none',
      recordTransaction: false,
      occurredAt,
    });

    await store.recordProcessedWebhookEvent({
      eventId,
      eventType,
      provider: providerName,
      occurredAt,
      accountId: account.accountId,
      outcome: 'subscription_synced',
      summary: `Synced subscription status=${subStatus} for ${activePlan}`,
    });

    return {
      ok: true,
      httpStatus: 200,
      code: 'SUBSCRIPTION_SYNCED',
      eventId,
      eventType,
      accountId: account.accountId,
    };
  }

  if (
    eventType === 'subscription.canceled' ||
    eventType === 'subscription.cancelled' ||
    eventType === 'subscription.past_due' ||
    eventType === 'subscription.paused' ||
    eventType === 'membership.deactivated' ||
    eventType === 'membership.went_invalid'
  ) {
    const nextStatus: SubscriptionLifecycleStatus =
      eventType === 'subscription.past_due'
        ? 'past_due'
        : eventType === 'subscription.paused'
          ? 'paused'
          : 'canceled';

    const curPeriod = (data.currentBillingPeriod ?? data.current_billing_period ?? {}) as Record<
      string,
      unknown
    >;
    const periodEnd =
      curPeriod.endsAt ?? curPeriod.ends_at
        ? parseIsoMs(curPeriod.endsAt ?? curPeriod.ends_at)
        : data.renewal_period_end
          ? parseIsoMs(data.renewal_period_end)
          : account.currentPeriodEnd;
    const effectiveStillInPeriod =
      nextStatus === 'canceled' && periodEnd !== null && Date.now() < periodEnd;

    await store.applySubscriptionUpdate({
      accountId: account.accountId,
      provider: providerName,
      providerEventId: eventId,
      providerCustomerId,
      providerSubscriptionId,
      activePlanId: effectiveStillInPeriod ? account.activePlanId : 'free_explorer',
      billingInterval: effectiveStillInPeriod ? account.billingInterval : 'none',
      subscriptionStatus: nextStatus,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: nextStatus === 'canceled',
      canceledAt:
        nextStatus === 'canceled'
          ? parseIsoMs(data.canceledAt ?? data.canceled_at, occurredAt)
          : null,
      recordTransaction: false,
      occurredAt,
    });

    await store.recordProcessedWebhookEvent({
      eventId,
      eventType,
      provider: providerName,
      occurredAt,
      accountId: account.accountId,
      outcome: `status_${nextStatus}`,
      summary: `Subscription updated to ${nextStatus}`,
    });

    return {
      ok: true,
      httpStatus: 200,
      code: 'SUBSCRIPTION_LIFECYCLE_UPDATED',
      eventId,
      eventType,
      accountId: account.accountId,
    };
  }

  if (
    eventType === 'transaction.payment_failed' ||
    eventType === 'transaction.canceled' ||
    eventType === 'payment.failed'
  ) {
    await store.applySubscriptionUpdate({
      accountId: account.accountId,
      provider: providerName,
      providerEventId: eventId,
      providerCustomerId,
      providerSubscriptionId,
      providerTransactionId,
      activePlanId: 'free_explorer',
      billingInterval: 'none',
      subscriptionStatus: 'past_due',
      recordTransaction: true,
      occurredAt,
    });

    await store.recordProcessedWebhookEvent({
      eventId,
      eventType,
      provider: providerName,
      occurredAt,
      accountId: account.accountId,
      outcome: 'payment_failed',
      summary: `Handled ${eventType}; access paused until valid payment.`,
    });

    return {
      ok: true,
      httpStatus: 200,
      code: 'PAYMENT_FAILED_HANDLED',
      eventId,
      eventType,
      accountId: account.accountId,
    };
  }

  if (
    eventType === 'payment.refunded' ||
    eventType === 'refund.created' ||
    eventType === 'chargeback.created' ||
    eventType === 'dispute.created' ||
    eventType === 'adjustment.created' ||
    eventType === 'adjustment.updated'
  ) {
    const defaultAction =
      eventType.includes('chargeback') || eventType.includes('dispute')
        ? 'chargeback'
        : 'refund';
    const action = String(data.action ?? defaultAction).toLowerCase();
    const status = String(data.status ?? 'approved').toLowerCase();
    if (
      (action === 'refund' || action === 'chargeback' || action === 'chargeback_warning') &&
      status !== 'rejected'
    ) {
      const reversalKind = action.includes('chargeback') ? 'charged_back' : 'refunded';
      const targetTxId =
        typeof data.transactionId === 'string'
          ? data.transactionId
          : typeof data.transaction_id === 'string'
            ? data.transaction_id
            : typeof data.payment_id === 'string'
              ? data.payment_id
              : eventType === 'payment.refunded' && typeof data.id === 'string'
                ? data.id
                : null;
      await store.applyRefundOrChargeback({
        accountId: account.accountId,
        providerEventId: eventId,
        providerTransactionId: targetTxId,
        kind: reversalKind,
        occurredAt,
      });

      await store.recordProcessedWebhookEvent({
        eventId,
        eventType,
        provider: providerName,
        occurredAt,
        accountId: account.accountId,
        outcome: reversalKind,
        summary: `Applied ${reversalKind} reversal and revoked paid access / granted credits.`,
      });

      return {
        ok: true,
        httpStatus: 200,
        code: 'REVERSAL_APPLIED',
        eventId,
        eventType,
        accountId: account.accountId,
      };
    }
  }

  await store.recordProcessedWebhookEvent({
    eventId,
    eventType,
    provider: providerName,
    occurredAt,
    accountId: account.accountId,
    outcome: 'ignored_event_type',
    summary: `Acknowledged ${eventType} with no state change.`,
  });

  return {
    ok: true,
    httpStatus: 200,
    code: 'IGNORED_EVENT',
    eventId,
    eventType,
    accountId: account.accountId,
  };
}

export async function createWhopCheckoutConfigurationEdge(
  env: EdgeEnv,
  params: {
    whopPlanId: string;
    accountId: string;
    firebaseUid?: string | null;
    referralCode?: string | null;
    returnUrl?: string | null;
  },
): Promise<{ sessionId: string | null; purchaseUrl: string | null }> {
  const apiKey = envStr(env, 'BILLING_API_KEY');
  if (!apiKey || !params.whopPlanId) {
    return { sessionId: null, purchaseUrl: null };
  }

  const metadata: Record<string, string> = {
    accountId: params.accountId,
    source: 'alphatomy_embedded_checkout',
  };
  if (params.firebaseUid) {
    metadata.firebaseUid = params.firebaseUid;
  }
  const cleanRef = normalizeReferralCode(params.referralCode);
  if (cleanRef) {
    metadata.referralCode = cleanRef;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch('https://api.whop.com/api/v1/checkout_configurations', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        plan_id: params.whopPlanId,
        metadata,
        ...(params.returnUrl ? { redirect_url: params.returnUrl } : {}),
      }),
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { sessionId: null, purchaseUrl: null };
    }
    const json = (await res.json()) as { id?: unknown; purchase_url?: unknown };
    return {
      sessionId: typeof json.id === 'string' && json.id.trim() ? json.id.trim() : null,
      purchaseUrl:
        typeof json.purchase_url === 'string' && json.purchase_url.trim()
          ? json.purchase_url.trim()
          : null,
    };
  } catch {
    return { sessionId: null, purchaseUrl: null };
  }
}

export async function createHostedPortalSessionEdge(
  env: EdgeEnv,
  providerCustomerId: string,
): Promise<{ ok: boolean; overviewUrl?: string; error?: string }> {
  const configuredPortalUrl = envStr(env, 'BILLING_PORTAL_URL') ?? 'https://whop.com/orders';
  const snapshot = getCommercialRuntimeSnapshotEdge(env);
  if (snapshot.seller.billingProvider === 'unselected') {
    return {
      ok: false,
      error:
        'Billing customer portal is unavailable until a payment provider is selected. Use Contact & Support.',
    };
  }
  const url = new URL(configuredPortalUrl);
  url.searchParams.set('customer', providerCustomerId);
  return {
    ok: true,
    overviewUrl: url.toString(),
  };
}
