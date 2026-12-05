import {
  AI_SUBSCRIPTION_PLANS,
  createEntitlementAccount,
  toPublicQuotaSummary,
  type EntitlementAccount,
  type PublicQuotaSummary,
  type QuotaTransaction,
  type SubscriptionPlanId,
} from '../app/ai/quota';
import {
  buildAcquisitionReferenceCode,
  type PersistedAcquisitionEnquiryRecord,
  type ValidatedAcquisitionEnquiry,
} from '../app/commercial/acquisition';
import type { CommercialPlanId } from '../app/commercial/commercial-config';
import {
  calculateCommissionCents,
  normalizeReferralCode,
  type TeacherReferralProfile,
} from '../app/commercial/referral-program';
import type { D1Database, D1PreparedStatement } from './cf-types';
import { randomHexId } from './edge-crypto';

export type PaidTierPlanId = 'free_explorer' | 'student_plus' | 'educator_plus';
export type SubscriptionLifecycleStatus =
  | 'free'
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'paused'
  | 'canceled'
  | 'refunded';

export type RefundReversalStatus = 'none' | 'refunded' | 'charged_back';

export interface AccountBillingRecord {
  accountId: string;
  firebaseUid: string | null;
  customerEmail: string | null;
  providerCustomerId: string | null;
  activePlanId: PaidTierPlanId;
  billingInterval: 'none' | 'monthly' | 'annual';
  subscriptionStatus: SubscriptionLifecycleStatus;
  providerSubscriptionId: string | null;
  providerTransactionId: string | null;
  productId: string | null;
  priceId: string | null;
  currentPeriodStart: number | null;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: number | null;
  refundStatus: RefundReversalStatus;
  aiPlanId: SubscriptionPlanId;
  requireSubscription: boolean;
  creditsPurchased: number;
  creditsUsed: number;
  queriesUsed: number;
  aiSubscriptionExpiresAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface BillingTransactionRecord {
  id: string;
  accountId: string;
  provider: string;
  providerEventId: string;
  providerTransactionId: string | null;
  providerSubscriptionId: string | null;
  productId: string | null;
  priceId: string | null;
  planId: string;
  billingKind: 'subscription' | 'ai_credit_pack';
  status: 'paid' | 'failed' | 'refunded' | 'charged_back';
  amountCents: number;
  currency: string;
  creditsGranted: number;
  provisionedAt: number;
  expiresAt: number | null;
  refundedAt: number | null;
}

export interface ProcessedWebhookLog {
  eventId: string;
  eventType: string;
  provider: string;
  occurredAt: number | null;
  accountId: string | null;
  outcome: string;
  summary: string;
  processedAt: number;
}

export interface AffiliateCommissionEntry {
  entryId: string;
  affiliateId: string;
  qualifyingTransactionId: string;
  internalCustomerId: string;
  commissionBasisCents: number;
  commissionRateBps: number;
  commissionEarnedCents: number;
  refundAdjustmentCents: number;
  chargebackAdjustmentCents: number;
  amountPayableCents: number;
  amountPaidCents: number;
  settlementStatus: 'pending_payout' | 'settled' | 'reversed';
  paymentDate: number | null;
  settlementReference: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PublicBillingEntitlementSummary {
  accountId: string;
  firebaseLinked: boolean;
  activePlanId: PaidTierPlanId;
  billingInterval: 'none' | 'monthly' | 'annual';
  subscriptionStatus: SubscriptionLifecycleStatus;
  hasActivePaidSubscription: boolean;
  providerCustomerId: string | null;
  providerSubscriptionId: string | null;
  productId: string | null;
  priceId: string | null;
  currentPeriodStart: number | null;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: number | null;
  refundStatus: RefundReversalStatus;
  entitlements: {
    core3dAnatomy: boolean;
    studentPlusFeatures: boolean;
    educatorPlusFeatures: boolean;
    educatorExports: boolean;
    educatorClassroomManager: boolean;
  };
  aiQuota: PublicQuotaSummary;
  transactions: BillingTransactionRecord[];
}

export function normalizePaidTier(planId: string | null | undefined): PaidTierPlanId {
  if (planId === 'student_plus' || planId === 'educator_plus') return planId;
  return 'free_explorer';
}

function rowToBillingRecord(row: Record<string, unknown>): AccountBillingRecord {
  return {
    accountId: String(row.account_id),
    firebaseUid: row.firebase_uid ? String(row.firebase_uid) : null,
    customerEmail: row.customer_email ? String(row.customer_email) : null,
    providerCustomerId: row.provider_customer_id ? String(row.provider_customer_id) : null,
    activePlanId: normalizePaidTier(row.active_plan_id ? String(row.active_plan_id) : 'free_explorer'),
    billingInterval:
      row.billing_interval === 'monthly' || row.billing_interval === 'annual'
        ? row.billing_interval
        : 'none',
    subscriptionStatus: (row.subscription_status as SubscriptionLifecycleStatus) || 'free',
    providerSubscriptionId: row.provider_subscription_id
      ? String(row.provider_subscription_id)
      : null,
    providerTransactionId: row.provider_transaction_id
      ? String(row.provider_transaction_id)
      : null,
    productId: row.product_id ? String(row.product_id) : null,
    priceId: row.price_id ? String(row.price_id) : null,
    currentPeriodStart: typeof row.current_period_start === 'number' ? row.current_period_start : null,
    currentPeriodEnd: typeof row.current_period_end === 'number' ? row.current_period_end : null,
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    canceledAt: typeof row.canceled_at === 'number' ? row.canceled_at : null,
    refundStatus: (row.refund_status as RefundReversalStatus) || 'none',
    aiPlanId:
      row.ai_plan_id === 'student_monthly' || row.ai_plan_id === 'exam_prep_pack'
        ? row.ai_plan_id
        : 'free_preview',
    requireSubscription: Boolean(row.require_subscription),
    creditsPurchased: Number(row.credits_purchased ?? 0),
    creditsUsed: Number(row.credits_used ?? 0),
    queriesUsed: Number(row.queries_used ?? 0),
    aiSubscriptionExpiresAt:
      typeof row.ai_subscription_expires_at === 'number' ? row.ai_subscription_expires_at : null,
    createdAt: Number(row.created_at ?? Date.now()),
    updatedAt: Number(row.updated_at ?? Date.now()),
  };
}

function rowToTransaction(row: Record<string, unknown>): BillingTransactionRecord {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    provider: String(row.provider),
    providerEventId: String(row.provider_event_id),
    providerTransactionId: row.provider_transaction_id
      ? String(row.provider_transaction_id)
      : null,
    providerSubscriptionId: row.provider_subscription_id
      ? String(row.provider_subscription_id)
      : null,
    productId: row.product_id ? String(row.product_id) : null,
    priceId: row.price_id ? String(row.price_id) : null,
    planId: String(row.plan_id),
    billingKind: row.billing_kind === 'ai_credit_pack' ? 'ai_credit_pack' : 'subscription',
    status: (row.status as BillingTransactionRecord['status']) || 'paid',
    amountCents: Number(row.amount_cents ?? 0),
    currency: String(row.currency ?? 'USD'),
    creditsGranted: Number(row.credits_granted ?? 0),
    provisionedAt: Number(row.provisioned_at ?? 0),
    expiresAt: typeof row.expires_at === 'number' ? row.expires_at : null,
    refundedAt: typeof row.refunded_at === 'number' ? row.refunded_at : null,
  };
}

function rowToReferralProfile(row: Record<string, unknown>): TeacherReferralProfile {
  return {
    affiliateId: String(row.affiliate_id),
    accountId: String(row.account_id),
    referralCode: String(row.referral_code),
    displayName: String(row.display_name),
    institutionName: row.institution_name ? String(row.institution_name) : null,
    payoutEmail: row.payout_email ? String(row.payout_email) : null,
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

function rowToAffiliateEntry(row: Record<string, unknown>): AffiliateCommissionEntry {
  return {
    entryId: String(row.entry_id),
    affiliateId: String(row.affiliate_id),
    qualifyingTransactionId: String(row.qualifying_transaction_id),
    internalCustomerId: String(row.internal_customer_id),
    commissionBasisCents: Number(row.commission_basis_cents ?? 0),
    commissionRateBps: Number(row.commission_rate_bps ?? 0),
    commissionEarnedCents: Number(row.commission_earned_cents ?? 0),
    refundAdjustmentCents: Number(row.refund_adjustment_cents ?? 0),
    chargebackAdjustmentCents: Number(row.chargeback_adjustment_cents ?? 0),
    amountPayableCents: Number(row.amount_payable_cents ?? 0),
    amountPaidCents: Number(row.amount_paid_cents ?? 0),
    settlementStatus: row.settlement_status as AffiliateCommissionEntry['settlementStatus'],
    paymentDate: typeof row.payment_date === 'number' ? row.payment_date : null,
    settlementReference: row.settlement_reference ? String(row.settlement_reference) : null,
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

export function buildLegacyAiEntitlementAccount(
  record: AccountBillingRecord,
  txs: BillingTransactionRecord[],
  processedEventIds: string[],
): EntitlementAccount {
  const legacyTxs: QuotaTransaction[] = txs
    .filter((t) => t.creditsGranted > 0)
    .map((t) => ({
      id: t.id,
      provider: t.provider,
      providerEventId: t.providerEventId,
      planId:
        t.planId === 'student_monthly' || t.planId === 'exam_prep_pack'
          ? t.planId
          : 'student_monthly',
      amountUsdCents: t.amountCents,
      creditsGranted: t.creditsGranted,
      provisionedAt: t.provisionedAt,
      expiresAt: t.expiresAt,
    }));

  return {
    ...createEntitlementAccount(record.accountId, record.requireSubscription, record.createdAt),
    accountId: record.accountId,
    planId: record.aiPlanId,
    requireSubscription: record.requireSubscription,
    creditsPurchased: record.creditsPurchased,
    creditsUsed: record.creditsUsed,
    queriesUsed: record.queriesUsed,
    subscriptionExpiresAt: record.aiSubscriptionExpiresAt,
    processedPaymentIds: [
      ...processedEventIds,
      ...txs.map((t) => t.providerEventId),
    ].slice(0, 50),
    transactions: legacyTxs,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function buildPublicEntitlementSummary(
  record: AccountBillingRecord,
  legacyAi: EntitlementAccount,
  txs: BillingTransactionRecord[],
  nowMs = Date.now(),
): PublicBillingEntitlementSummary {
  const aiQuota = toPublicQuotaSummary(legacyAi, nowMs);
  const periodValid = record.currentPeriodEnd === null || nowMs <= record.currentPeriodEnd;
  const paidActive =
    record.activePlanId !== 'free_explorer' &&
    (record.subscriptionStatus === 'active' ||
      record.subscriptionStatus === 'trialing' ||
      (record.subscriptionStatus === 'canceled' && record.cancelAtPeriodEnd && periodValid)) &&
    record.refundStatus === 'none';

  const effectiveTier: CommercialPlanId = paidActive ? record.activePlanId : 'free_explorer';

  return {
    accountId: record.accountId,
    firebaseLinked: Boolean(record.firebaseUid),
    activePlanId: normalizePaidTier(effectiveTier),
    billingInterval: paidActive ? record.billingInterval : 'none',
    subscriptionStatus: record.subscriptionStatus,
    hasActivePaidSubscription: paidActive,
    providerCustomerId: record.providerCustomerId,
    providerSubscriptionId: record.providerSubscriptionId,
    productId: record.productId,
    priceId: record.priceId,
    currentPeriodStart: record.currentPeriodStart,
    currentPeriodEnd: record.currentPeriodEnd,
    cancelAtPeriodEnd: record.cancelAtPeriodEnd,
    canceledAt: record.canceledAt,
    refundStatus: record.refundStatus,
    entitlements: {
      core3dAnatomy: true,
      studentPlusFeatures:
        paidActive && (effectiveTier === 'student_plus' || effectiveTier === 'educator_plus'),
      educatorPlusFeatures: paidActive && effectiveTier === 'educator_plus',
      educatorExports: paidActive && effectiveTier === 'educator_plus',
      educatorClassroomManager: paidActive && effectiveTier === 'educator_plus',
    },
    aiQuota,
    transactions: txs,
  };
}

export class D1BillingStore {
  constructor(private readonly db: D1Database) {}

  async upsertUser(uid: string, email: string): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO users (uid, email, created_at) VALUES (?, ?, ?)
         ON CONFLICT(uid) DO UPDATE SET email = excluded.email`,
      )
      .bind(uid, email, Date.now())
      .run();
  }

  async getAccount(accountId: string): Promise<AccountBillingRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM accounts WHERE account_id = ?')
      .bind(accountId)
      .first<Record<string, unknown>>();
    return row ? rowToBillingRecord(row) : null;
  }

  async getAccountByFirebaseUid(firebaseUid: string): Promise<AccountBillingRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM accounts WHERE firebase_uid = ?')
      .bind(firebaseUid)
      .first<Record<string, unknown>>();
    return row ? rowToBillingRecord(row) : null;
  }

  async getAccountByProviderCustomerId(
    providerCustomerId: string,
  ): Promise<AccountBillingRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM accounts WHERE provider_customer_id = ?')
      .bind(providerCustomerId)
      .first<Record<string, unknown>>();
    return row ? rowToBillingRecord(row) : null;
  }

  async getAccountByProviderSubscriptionId(
    providerSubscriptionId: string,
  ): Promise<AccountBillingRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM accounts WHERE provider_subscription_id = ?')
      .bind(providerSubscriptionId)
      .first<Record<string, unknown>>();
    return row ? rowToBillingRecord(row) : null;
  }

  async getOrCreateAccount(
    accountId?: string,
    options?: {
      requireSubscriptionByDefault?: boolean;
      firebaseUid?: string | null;
      customerEmail?: string | null;
    },
  ): Promise<{ account: AccountBillingRecord; isNew: boolean }> {
    if (options?.firebaseUid) {
      const byUid = await this.getAccountByFirebaseUid(options.firebaseUid);
      if (byUid) {
        return { account: byUid, isNew: false };
      }
    }

    if (accountId && /^acct_[a-zA-Z0-9_-]{8,64}$/.test(accountId)) {
      const existing = await this.getAccount(accountId);
      if (existing) {
        if (options?.firebaseUid && !existing.firebaseUid) {
          await this.linkFirebaseIdentity(
            existing.accountId,
            options.firebaseUid,
            options.customerEmail,
          );
          const refreshed = await this.getAccount(existing.accountId);
          return { account: refreshed!, isNew: false };
        }
        return { account: existing, isNew: false };
      }
    }

    const cleanId =
      accountId && /^acct_[a-zA-Z0-9_-]{8,64}$/.test(accountId)
        ? accountId
        : `acct_${randomHexId(12)}`;
    const now = Date.now();
    const requireSub = Boolean(options?.requireSubscriptionByDefault);
    const starterCredits = requireSub ? 0 : AI_SUBSCRIPTION_PLANS[0].creditsIncluded;

    await this.db
      .prepare(
        `INSERT INTO accounts (
          account_id, firebase_uid, customer_email, active_plan_id, billing_interval,
          subscription_status, require_subscription, ai_plan_id, credits_purchased,
          credits_used, queries_used, created_at, updated_at
        ) VALUES (?, ?, ?, 'free_explorer', 'none', 'free', ?, 'free_preview', ?, 0, 0, ?, ?)`,
      )
      .bind(
        cleanId,
        options?.firebaseUid ?? null,
        options?.customerEmail ?? null,
        requireSub ? 1 : 0,
        starterCredits,
        now,
        now,
      )
      .run();

    const created = await this.getAccount(cleanId);
    return { account: created!, isNew: true };
  }

  async linkFirebaseIdentity(
    accountId: string,
    firebaseUid: string,
    email?: string | null,
  ): Promise<void> {
    const existingForUid = await this.getAccountByFirebaseUid(firebaseUid);
    if (existingForUid && existingForUid.accountId !== accountId) {
      return;
    }
    await this.db
      .prepare(
        `UPDATE accounts SET firebase_uid = ?, customer_email = COALESCE(?, customer_email), updated_at = ?
         WHERE account_id = ?`,
      )
      .bind(firebaseUid, email ?? null, Date.now(), accountId)
      .run();
  }

  async hasProcessedWebhookEvent(eventId: string): Promise<ProcessedWebhookLog | null> {
    const row = await this.db
      .prepare('SELECT * FROM processed_webhook_events WHERE event_id = ?')
      .bind(eventId)
      .first<Record<string, unknown>>();
    if (!row) return null;
    return {
      eventId: String(row.event_id),
      eventType: String(row.event_type),
      provider: String(row.provider),
      occurredAt: typeof row.occurred_at === 'number' ? row.occurred_at : null,
      accountId: row.account_id ? String(row.account_id) : null,
      outcome: String(row.outcome),
      summary: String(row.summary),
      processedAt: Number(row.processed_at),
    };
  }

  async recordProcessedWebhookEvent(
    log: Omit<ProcessedWebhookLog, 'processedAt'>,
  ): Promise<boolean> {
    const res = await this.db
      .prepare(
        `INSERT OR IGNORE INTO processed_webhook_events (
          event_id, event_type, provider, occurred_at, account_id, outcome, summary, processed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        log.eventId,
        log.eventType,
        log.provider,
        log.occurredAt,
        log.accountId,
        log.outcome,
        log.summary.slice(0, 400),
        Date.now(),
      )
      .run();
    return Number(res.meta?.changes ?? 0) > 0;
  }

  async getTransactionsForAccount(
    accountId: string,
    limit = 16,
  ): Promise<BillingTransactionRecord[]> {
    const res = await this.db
      .prepare(
        'SELECT * FROM billing_transactions WHERE account_id = ? ORDER BY provisioned_at DESC LIMIT ?',
      )
      .bind(accountId, limit)
      .all<Record<string, unknown>>();
    return (res.results ?? []).map(rowToTransaction);
  }

  async getTransactionByProviderTxId(
    providerTxId: string,
  ): Promise<BillingTransactionRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM billing_transactions WHERE provider_transaction_id = ?')
      .bind(providerTxId)
      .first<Record<string, unknown>>();
    return row ? rowToTransaction(row) : null;
  }

  async saveAiUsageSettlement(
    accountId: string,
    creditsUsed: number,
    queriesUsed: number,
  ): Promise<void> {
    await this.db
      .prepare(
        'UPDATE accounts SET credits_used = ?, queries_used = ?, updated_at = ? WHERE account_id = ?',
      )
      .bind(creditsUsed, queriesUsed, Date.now(), accountId)
      .run();
  }

  async applyAiQuotaPurchase(params: {
    accountId: string;
    provider: string;
    providerEventId: string;
    providerTransactionId?: string | null;
    providerCustomerId?: string | null;
    productId?: string | null;
    priceId?: string | null;
    aiPlanId: SubscriptionPlanId;
    amountCents: number;
    currency?: string;
    creditsGranted: number;
    validityDays: number | null;
    paidAt: number;
  }): Promise<{ alreadyProcessed: boolean; transaction: BillingTransactionRecord }> {
    const existingTx = await this.db
      .prepare('SELECT * FROM billing_transactions WHERE provider_event_id = ?')
      .bind(params.providerEventId)
      .first<Record<string, unknown>>();
    if (existingTx) {
      return { alreadyProcessed: true, transaction: rowToTransaction(existingTx) };
    }

    const acct = await this.getAccount(params.accountId);
    if (!acct) {
      throw new Error(`Account "${params.accountId}" not found.`);
    }

    const priorRemaining = Math.max(0, acct.creditsPurchased - acct.creditsUsed);
    const nextPurchased = acct.creditsUsed + priorRemaining + params.creditsGranted;
    const expiresAt =
      params.validityDays !== null
        ? params.paidAt + params.validityDays * 24 * 60 * 60 * 1000
        : acct.aiSubscriptionExpiresAt;
    const txId = `btx_${randomHexId(10)}`;

    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO billing_transactions (
            id, account_id, provider, provider_event_id, provider_transaction_id, provider_subscription_id,
            product_id, price_id, plan_id, billing_kind, status, amount_cents, currency,
            credits_granted, provisioned_at, expires_at
          ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, 'ai_credit_pack', 'paid', ?, ?, ?, ?, ?)`,
        )
        .bind(
          txId,
          params.accountId,
          params.provider,
          params.providerEventId,
          params.providerTransactionId ?? null,
          params.productId ?? null,
          params.priceId ?? null,
          params.aiPlanId,
          params.amountCents,
          params.currency ?? 'USD',
          params.creditsGranted,
          params.paidAt,
          expiresAt,
        ),
      this.db
        .prepare(
          `UPDATE accounts SET
            provider_customer_id = COALESCE(?, provider_customer_id),
            provider_transaction_id = COALESCE(?, provider_transaction_id),
            ai_plan_id = ?,
            credits_purchased = ?,
            ai_subscription_expires_at = ?,
            refund_status = 'none',
            updated_at = ?
           WHERE account_id = ?`,
        )
        .bind(
          params.providerCustomerId ?? null,
          params.providerTransactionId ?? null,
          params.aiPlanId,
          nextPurchased,
          expiresAt,
          Date.now(),
          params.accountId,
        ),
    ]);

    const createdTx = await this.db
      .prepare('SELECT * FROM billing_transactions WHERE id = ?')
      .bind(txId)
      .first<Record<string, unknown>>();
    return {
      alreadyProcessed: false,
      transaction: rowToTransaction(createdTx!),
    };
  }

  async applySubscriptionUpdate(params: {
    accountId: string;
    provider: string;
    providerEventId: string;
    providerCustomerId?: string | null;
    providerSubscriptionId?: string | null;
    providerTransactionId?: string | null;
    customerEmail?: string | null;
    productId?: string | null;
    priceId?: string | null;
    activePlanId: PaidTierPlanId;
    billingInterval: 'none' | 'monthly' | 'annual';
    subscriptionStatus: SubscriptionLifecycleStatus;
    currentPeriodStart?: number | null;
    currentPeriodEnd?: number | null;
    cancelAtPeriodEnd?: boolean;
    canceledAt?: number | null;
    refundStatus?: RefundReversalStatus;
    amountCents?: number;
    currency?: string;
    creditsBonus?: number;
    recordTransaction?: boolean;
    occurredAt: number;
  }): Promise<{ account: AccountBillingRecord; transaction: BillingTransactionRecord | null }> {
    const acct = await this.getAccount(params.accountId);
    if (!acct) {
      throw new Error(`Account "${params.accountId}" not found.`);
    }

    const creditsBonus = Math.max(0, Math.round(params.creditsBonus ?? 0));
    const nextPurchased =
      creditsBonus > 0
        ? acct.creditsUsed + Math.max(0, acct.creditsPurchased - acct.creditsUsed) + creditsBonus
        : acct.creditsPurchased;

    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(
          `UPDATE accounts SET
            provider_customer_id = COALESCE(?, provider_customer_id),
            provider_subscription_id = COALESCE(?, provider_subscription_id),
            provider_transaction_id = COALESCE(?, provider_transaction_id),
            customer_email = COALESCE(?, customer_email),
            product_id = COALESCE(?, product_id),
            price_id = COALESCE(?, price_id),
            active_plan_id = ?,
            billing_interval = ?,
            subscription_status = ?,
            current_period_start = COALESCE(?, current_period_start),
            current_period_end = COALESCE(?, current_period_end),
            cancel_at_period_end = ?,
            canceled_at = COALESCE(?, canceled_at),
            refund_status = COALESCE(?, refund_status),
            credits_purchased = ?,
            updated_at = ?
           WHERE account_id = ?`,
        )
        .bind(
          params.providerCustomerId ?? null,
          params.providerSubscriptionId ?? null,
          params.providerTransactionId ?? null,
          params.customerEmail ?? null,
          params.productId ?? null,
          params.priceId ?? null,
          params.activePlanId,
          params.billingInterval,
          params.subscriptionStatus,
          params.currentPeriodStart ?? null,
          params.currentPeriodEnd ?? null,
          params.cancelAtPeriodEnd ? 1 : 0,
          params.canceledAt ?? null,
          params.refundStatus ?? null,
          nextPurchased,
          Date.now(),
          params.accountId,
        ),
    ];

    let existingTx: Record<string, unknown> | null = null;
    let newTxId: string | null = null;

    if (params.recordTransaction) {
      existingTx = await this.db
        .prepare('SELECT * FROM billing_transactions WHERE provider_event_id = ?')
        .bind(params.providerEventId)
        .first<Record<string, unknown>>();
      if (!existingTx) {
        newTxId = `btx_${randomHexId(10)}`;
        const txStatus =
          params.subscriptionStatus === 'past_due'
            ? 'failed'
            : params.subscriptionStatus === 'refunded'
              ? 'refunded'
              : 'paid';
        stmts.push(
          this.db
            .prepare(
              `INSERT INTO billing_transactions (
                id, account_id, provider, provider_event_id, provider_transaction_id, provider_subscription_id,
                product_id, price_id, plan_id, billing_kind, status, amount_cents, currency,
                credits_granted, provisioned_at, expires_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'subscription', ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              newTxId,
              params.accountId,
              params.provider,
              params.providerEventId,
              params.providerTransactionId ?? null,
              params.providerSubscriptionId ?? null,
              params.productId ?? null,
              params.priceId ?? null,
              params.activePlanId,
              txStatus,
              params.amountCents ?? 0,
              params.currency ?? 'USD',
              creditsBonus,
              params.occurredAt,
              params.currentPeriodEnd ?? null,
            ),
        );
      }
    }

    await this.db.batch(stmts);

    let insertedTx: BillingTransactionRecord | null = existingTx
      ? rowToTransaction(existingTx)
      : null;
    if (newTxId) {
      const txRow = await this.db
        .prepare('SELECT * FROM billing_transactions WHERE id = ?')
        .bind(newTxId)
        .first<Record<string, unknown>>();
      if (txRow) insertedTx = rowToTransaction(txRow);
    }

    return {
      account: (await this.getAccount(params.accountId))!,
      transaction: insertedTx,
    };
  }

  async applyRefundOrChargeback(params: {
    accountId: string;
    providerEventId: string;
    providerTransactionId?: string | null;
    kind: 'refunded' | 'charged_back';
    occurredAt: number;
  }): Promise<{ account: AccountBillingRecord; revokedCredits: number }> {
    const acct = await this.getAccount(params.accountId);
    if (!acct) {
      throw new Error(`Account "${params.accountId}" not found.`);
    }

    const matchingTx = params.providerTransactionId
      ? await this.getTransactionByProviderTxId(params.providerTransactionId)
      : null;
    const creditsToRevoke = matchingTx?.creditsGranted ?? 0;
    const nextPurchased = Math.max(acct.creditsUsed, acct.creditsPurchased - creditsToRevoke);

    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(
          `UPDATE accounts SET
            active_plan_id = 'free_explorer',
            billing_interval = 'none',
            subscription_status = 'refunded',
            refund_status = ?,
            cancel_at_period_end = 0,
            canceled_at = COALESCE(canceled_at, ?),
            credits_purchased = ?,
            ai_plan_id = CASE WHEN ? > 0 THEN 'free_preview' ELSE ai_plan_id END,
            updated_at = ?
           WHERE account_id = ?`,
        )
        .bind(
          params.kind,
          params.occurredAt,
          nextPurchased,
          creditsToRevoke,
          Date.now(),
          params.accountId,
        ),
    ];

    if (matchingTx) {
      stmts.push(
        this.db
          .prepare('UPDATE billing_transactions SET status = ?, refunded_at = ? WHERE id = ?')
          .bind(params.kind, params.occurredAt, matchingTx.id),
      );
    }

    if (params.providerTransactionId) {
      const affExisting = await this.db
        .prepare('SELECT * FROM affiliate_commission_ledger WHERE qualifying_transaction_id = ?')
        .bind(params.providerTransactionId)
        .first<Record<string, unknown>>();
      if (affExisting) {
        const earned = Number(affExisting.commission_earned_cents ?? 0);
        const refundAdj =
          params.kind === 'refunded' ? earned : Number(affExisting.refund_adjustment_cents ?? 0);
        const chargebackAdj =
          params.kind === 'charged_back'
            ? earned
            : Number(affExisting.chargeback_adjustment_cents ?? 0);
        const payable = Math.max(0, earned - refundAdj - chargebackAdj);
        stmts.push(
          this.db
            .prepare(
              `UPDATE affiliate_commission_ledger SET
                refund_adjustment_cents = ?,
                chargeback_adjustment_cents = ?,
                amount_payable_cents = ?,
                settlement_status = CASE WHEN ? = 0 THEN 'reversed' ELSE settlement_status END,
                updated_at = ?
               WHERE entry_id = ?`,
            )
            .bind(
              refundAdj,
              chargebackAdj,
              payable,
              payable,
              Date.now(),
              String(affExisting.entry_id),
            ),
        );
      }
    }

    await this.db.batch(stmts);

    return {
      account: (await this.getAccount(params.accountId))!,
      revokedCredits: creditsToRevoke,
    };
  }

  async getReferralPartnerByAccount(accountId: string): Promise<TeacherReferralProfile | null> {
    const row = await this.db
      .prepare('SELECT * FROM teacher_referral_profiles WHERE account_id = ?')
      .bind(accountId)
      .first<Record<string, unknown>>();
    return row ? rowToReferralProfile(row) : null;
  }

  async getReferralPartnerByCode(referralCode: string): Promise<TeacherReferralProfile | null> {
    const normalized = normalizeReferralCode(referralCode);
    if (!normalized) return null;
    const row = await this.db
      .prepare('SELECT * FROM teacher_referral_profiles WHERE referral_code = ?')
      .bind(normalized)
      .first<Record<string, unknown>>();
    return row ? rowToReferralProfile(row) : null;
  }

  async getReferralPartnerByAffiliateId(affiliateId: string): Promise<TeacherReferralProfile | null> {
    const row = await this.db
      .prepare('SELECT * FROM teacher_referral_profiles WHERE affiliate_id = ?')
      .bind(affiliateId)
      .first<Record<string, unknown>>();
    return row ? rowToReferralProfile(row) : null;
  }

  async upsertReferralPartner(params: {
    accountId: string;
    referralCode: string;
    displayName: string;
    institutionName?: string | null;
    payoutEmail?: string | null;
  }): Promise<
    { ok: true; profile: TeacherReferralProfile } | { ok: false; code: 'CODE_TAKEN'; error: string }
  > {
    const existingForCode = await this.getReferralPartnerByCode(params.referralCode);
    if (existingForCode && existingForCode.accountId !== params.accountId) {
      return {
        ok: false,
        code: 'CODE_TAKEN',
        error: `Referral code "${params.referralCode}" is already claimed by another educator.`,
      };
    }

    const existingForAccount = await this.getReferralPartnerByAccount(params.accountId);
    const now = Date.now();
    const cleanName = params.displayName.trim().slice(0, 80);
    const cleanInst = params.institutionName?.trim() ? params.institutionName.trim().slice(0, 120) : null;
    const cleanEmail = params.payoutEmail?.trim() ? params.payoutEmail.trim().slice(0, 120) : null;

    if (existingForAccount) {
      await this.db
        .prepare(
          `UPDATE teacher_referral_profiles SET
            referral_code = ?,
            display_name = ?,
            institution_name = ?,
            payout_email = ?,
            updated_at = ?
           WHERE account_id = ?`,
        )
        .bind(params.referralCode, cleanName, cleanInst, cleanEmail, now, params.accountId)
        .run();
      return {
        ok: true,
        profile: (await this.getReferralPartnerByAccount(params.accountId))!,
      };
    }

    const affiliateId = `partner_${randomHexId(10)}`;
    await this.db
      .prepare(
        `INSERT INTO teacher_referral_profiles (
          affiliate_id, account_id, referral_code, display_name, institution_name, payout_email, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        affiliateId,
        params.accountId,
        params.referralCode,
        cleanName,
        cleanInst,
        cleanEmail,
        now,
        now,
      )
      .run();

    return {
      ok: true,
      profile: (await this.getReferralPartnerByAccount(params.accountId))!,
    };
  }

  async recordAffiliateCommissionEntry(params: {
    affiliateId: string;
    qualifyingTransactionId: string;
    internalCustomerId: string;
    commissionBasisCents: number;
    commissionRateBps: number;
  }): Promise<AffiliateCommissionEntry> {
    const existing = await this.db
      .prepare('SELECT * FROM affiliate_commission_ledger WHERE qualifying_transaction_id = ?')
      .bind(params.qualifyingTransactionId)
      .first<Record<string, unknown>>();
    if (existing) {
      return rowToAffiliateEntry(existing);
    }

    const earned = calculateCommissionCents(params.commissionBasisCents, params.commissionRateBps);
    const entryId = `aff_${randomHexId(10)}`;
    const now = Date.now();
    await this.db
      .prepare(
        `INSERT INTO affiliate_commission_ledger (
          entry_id, affiliate_id, qualifying_transaction_id, internal_customer_id,
          commission_basis_cents, commission_rate_bps, commission_earned_cents,
          refund_adjustment_cents, chargeback_adjustment_cents, amount_payable_cents,
          amount_paid_cents, settlement_status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, 'pending_payout', ?, ?)`,
      )
      .bind(
        entryId,
        params.affiliateId,
        params.qualifyingTransactionId,
        params.internalCustomerId,
        params.commissionBasisCents,
        params.commissionRateBps,
        earned,
        earned,
        now,
        now,
      )
      .run();

    const row = await this.db
      .prepare('SELECT * FROM affiliate_commission_ledger WHERE entry_id = ?')
      .bind(entryId)
      .first<Record<string, unknown>>();
    return rowToAffiliateEntry(row!);
  }

  async applyAffiliateAdjustmentForTransaction(
    qualifyingTransactionId: string,
    kind: 'refund' | 'chargeback',
  ): Promise<void> {
    const affExisting = await this.db
      .prepare('SELECT * FROM affiliate_commission_ledger WHERE qualifying_transaction_id = ?')
      .bind(qualifyingTransactionId)
      .first<Record<string, unknown>>();
    if (!affExisting) return;

    const earned = Number(affExisting.commission_earned_cents ?? 0);
    const refundAdj = kind === 'refund' ? earned : Number(affExisting.refund_adjustment_cents ?? 0);
    const chargebackAdj =
      kind === 'chargeback' ? earned : Number(affExisting.chargeback_adjustment_cents ?? 0);
    const payable = Math.max(0, earned - refundAdj - chargebackAdj);
    await this.db
      .prepare(
        `UPDATE affiliate_commission_ledger SET
          refund_adjustment_cents = ?,
          chargeback_adjustment_cents = ?,
          amount_payable_cents = ?,
          settlement_status = CASE WHEN ? = 0 THEN 'reversed' ELSE settlement_status END,
          updated_at = ?
         WHERE entry_id = ?`,
      )
      .bind(refundAdj, chargebackAdj, payable, payable, Date.now(), String(affExisting.entry_id))
      .run();
  }

  async getAffiliateLedgerEntry(
    qualifyingTransactionId: string,
  ): Promise<AffiliateCommissionEntry | null> {
    const row = await this.db
      .prepare('SELECT * FROM affiliate_commission_ledger WHERE qualifying_transaction_id = ?')
      .bind(qualifyingTransactionId)
      .first<Record<string, unknown>>();
    return row ? rowToAffiliateEntry(row) : null;
  }

  async getAffiliateEntriesForPartner(
    affiliateId: string,
    limit = 25,
  ): Promise<AffiliateCommissionEntry[]> {
    const res = await this.db
      .prepare(
        'SELECT * FROM affiliate_commission_ledger WHERE affiliate_id = ? ORDER BY created_at DESC LIMIT ?',
      )
      .bind(affiliateId, limit)
      .all<Record<string, unknown>>();
    return (res.results ?? []).map(rowToAffiliateEntry);
  }

  async getAffiliateStatsForPartner(affiliateId: string): Promise<{
    totalReferrals: number;
    netPaidReferrals: number;
    reversedReferrals: number;
    grossBasisCents: number;
    pendingPayoutCents: number;
    paidOutCents: number;
    reversedCents: number;
  }> {
    const res = await this.db
      .prepare('SELECT * FROM affiliate_commission_ledger WHERE affiliate_id = ?')
      .bind(affiliateId)
      .all<Record<string, unknown>>();
    const rows = (res.results ?? []).map(rowToAffiliateEntry);
    let netPaidReferrals = 0;
    let reversedReferrals = 0;
    let grossBasisCents = 0;
    let pendingPayoutCents = 0;
    let paidOutCents = 0;
    let reversedCents = 0;
    for (const r of rows) {
      grossBasisCents += r.commissionBasisCents;
      if (r.settlementStatus === 'reversed' || r.amountPayableCents === 0) {
        reversedReferrals += 1;
        reversedCents += r.refundAdjustmentCents + r.chargebackAdjustmentCents;
      } else {
        netPaidReferrals += 1;
        pendingPayoutCents += Math.max(0, r.amountPayableCents - r.amountPaidCents);
        paidOutCents += r.amountPaidCents;
      }
    }
    return {
      totalReferrals: rows.length,
      netPaidReferrals,
      reversedReferrals,
      grossBasisCents,
      pendingPayoutCents,
      paidOutCents,
      reversedCents,
    };
  }

  async toLegacyAiEntitlementAccount(record: AccountBillingRecord): Promise<EntitlementAccount> {
    const txs = await this.getTransactionsForAccount(record.accountId, 20);
    const res = await this.db
      .prepare(
        'SELECT event_id FROM processed_webhook_events WHERE account_id = ? ORDER BY processed_at DESC LIMIT 50',
      )
      .bind(record.accountId)
      .all<{ event_id: string }>();

    return buildLegacyAiEntitlementAccount(
      record,
      txs,
      (res.results ?? []).map((r) => r.event_id),
    );
  }

  async toPublicEntitlementSummary(
    record: AccountBillingRecord,
    nowMs = Date.now(),
  ): Promise<PublicBillingEntitlementSummary> {
    const legacyAi = await this.toLegacyAiEntitlementAccount(record);
    const txs = await this.getTransactionsForAccount(record.accountId, 12);
    return buildPublicEntitlementSummary(record, legacyAi, txs, nowMs);
  }

  async createAcquisitionEnquiry(
    input: ValidatedAcquisitionEnquiry,
  ): Promise<PersistedAcquisitionEnquiryRecord> {
    const id = `inq_${randomHexId(10)}`;
    const referenceCode = buildAcquisitionReferenceCode(id);
    const now = Date.now();
    await this.db
      .prepare(
        `INSERT INTO acquisition_enquiries (
          id, reference_code, name, email, organization, interest_type,
          offer_or_budget, message, source_route, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', ?)`,
      )
      .bind(
        id,
        referenceCode,
        input.name,
        input.email,
        input.organization,
        input.interestType,
        input.offerOrBudget,
        input.message,
        input.sourceRoute,
        now,
      )
      .run();

    return {
      id,
      referenceCode,
      ...input,
      status: 'received',
      createdAt: now,
    };
  }
}
