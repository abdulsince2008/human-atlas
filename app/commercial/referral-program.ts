export type ReferralTierId = 'starter' | 'cohort' | 'department';

export interface TeacherReferralTierDefinition {
  id: ReferralTierId;
  label: string;
  ratePercent: 20 | 25 | 30;
  rateBps: 2000 | 2500 | 3000;
  minNetPaidReferrals: number;
  maxNetPaidReferrals: number | null;
  summary: string;
}

export const TEACHER_REFERRAL_TIERS: readonly TeacherReferralTierDefinition[] = [
  {
    id: 'starter',
    label: 'Starter Educator',
    ratePercent: 20,
    rateBps: 2000,
    minNetPaidReferrals: 0,
    maxNetPaidReferrals: 24,
    summary: 'Base partner commission for 0–24 active referred learners or faculty.',
  },
  {
    id: 'cohort',
    label: 'Cohort Builder',
    ratePercent: 25,
    rateBps: 2500,
    minNetPaidReferrals: 25,
    maxNetPaidReferrals: 74,
    summary: 'Unlocks automatically at 25 net paid referrals across classes and cohorts.',
  },
  {
    id: 'department',
    label: 'Department Partner',
    ratePercent: 30,
    rateBps: 3000,
    minNetPaidReferrals: 75,
    maxNetPaidReferrals: null,
    summary: 'Maximum 30% partner tier for departments, tutoring programs, and lead faculty.',
  },
] as const;

export interface ReferralTierResolution {
  id: ReferralTierId;
  label: string;
  ratePercent: 20 | 25 | 30;
  rateBps: 2000 | 2500 | 3000;
  netPaidReferrals: number;
  nextTierLabel: string | null;
  nextTierRatePercent: 25 | 30 | null;
  referralsToNextTier: number;
}

export interface TeacherReferralProfile {
  affiliateId: string;
  accountId: string;
  referralCode: string;
  displayName: string;
  institutionName: string | null;
  payoutEmail: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ReferralLedgerSummaryEntry {
  entryId: string;
  qualifyingTransactionId: string;
  commissionBasisCents: number;
  commissionRateBps: number;
  commissionEarnedCents: number;
  refundAdjustmentCents: number;
  chargebackAdjustmentCents: number;
  amountPayableCents: number;
  amountPaidCents: number;
  settlementStatus: 'pending_payout' | 'settled' | 'reversed';
  createdAt: number;
  updatedAt: number;
}

export interface TeacherReferralDashboardSummary {
  enrolled: boolean;
  profile: TeacherReferralProfile | null;
  tier: ReferralTierResolution;
  stats: {
    totalReferrals: number;
    netPaidReferrals: number;
    reversedReferrals: number;
    grossBasisCents: number;
    pendingPayoutCents: number;
    paidOutCents: number;
    reversedCents: number;
  };
  entries: ReferralLedgerSummaryEntry[];
  payoutApprovalStatus:
    | 'sandbox_tracking_active'
    | 'live_payouts_pending_provider_approval'
    | 'live_payouts_active';
  payoutDisclosure: string;
}

export interface PublicReferralAttributionInfo {
  referralCode: string;
  affiliateId: string;
  displayName: string;
  institutionName: string | null;
  tierLabel: string;
  commissionRatePercent: 20 | 25 | 30;
}

const RESERVED_CODES = new Set([
  'ADMIN',
  'ALPHATOMY',
  'API',
  'BILLING',
  'CHECKOUT',
  'LOGIN',
  'NULL',
  'SUPPORT',
  'SYSTEM',
  'UNDEFINED',
  'WEBHOOK',
  'WHOP',
]);

export function resolveReferralTier(netPaidReferrals: number): ReferralTierResolution {
  const count = Math.max(0, Math.floor(Number.isFinite(netPaidReferrals) ? netPaidReferrals : 0));
  if (count >= 75) {
    return {
      id: 'department',
      label: 'Department Partner',
      ratePercent: 30,
      rateBps: 3000,
      netPaidReferrals: count,
      nextTierLabel: null,
      nextTierRatePercent: null,
      referralsToNextTier: 0,
    };
  }
  if (count >= 25) {
    return {
      id: 'cohort',
      label: 'Cohort Builder',
      ratePercent: 25,
      rateBps: 2500,
      netPaidReferrals: count,
      nextTierLabel: 'Department Partner',
      nextTierRatePercent: 30,
      referralsToNextTier: 75 - count,
    };
  }
  return {
    id: 'starter',
    label: 'Starter Educator',
    ratePercent: 20,
    rateBps: 2000,
    netPaidReferrals: count,
    nextTierLabel: 'Cohort Builder',
    nextTierRatePercent: 25,
    referralsToNextTier: 25 - count,
  };
}

export function normalizeReferralCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_-]/g, '');
  if (normalized.length < 4 || normalized.length > 24) return null;
  if (!/[A-Z0-9]/.test(normalized)) return null;
  if (RESERVED_CODES.has(normalized)) return null;
  return normalized;
}

export function suggestReferralCode(displayName: string, accountId: string): string {
  const cleanedName = displayName
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 14);
  const suffix = accountId
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(-4)
    .padStart(4, 'X');
  const stem = cleanedName.length >= 2 ? cleanedName : 'EDUCATOR';
  return normalizeReferralCode(`${stem}_${suffix}`) ?? `EDU_${suffix}`;
}

export function extractReferralCodeFromLocation(search: string, hash: string): string | null {
  if (search) {
    const cleanSearch = search.startsWith('?') ? search.slice(1) : search;
    const sp = new URLSearchParams(cleanSearch);
    const candidate = normalizeReferralCode(sp.get('ref') ?? sp.get('partner'));
    if (candidate) return candidate;
  }
  if (hash) {
    const qIdx = hash.indexOf('?');
    if (qIdx >= 0) {
      const hp = new URLSearchParams(hash.slice(qIdx + 1));
      const candidate = normalizeReferralCode(hp.get('ref') ?? hp.get('partner'));
      if (candidate) return candidate;
    }
  }
  return null;
}

export function buildReferralInviteUrl(origin: string, referralCode: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const normalized = normalizeReferralCode(referralCode);
  if (!normalized) return `${cleanOrigin}/#/pricing`;
  return `${cleanOrigin}/?ref=${encodeURIComponent(normalized)}#/pricing`;
}

export function calculateCommissionCents(commissionBasisCents: number, rateBps: number): number {
  if (!Number.isFinite(commissionBasisCents) || commissionBasisCents <= 0) return 0;
  if (!Number.isFinite(rateBps) || rateBps <= 0) return 0;
  return Math.max(0, Math.round((commissionBasisCents * rateBps) / 10_000));
}

export function canAttributeReferral(params: {
  partnerAccountId: string;
  buyerAccountId: string;
  amountCents: number;
}): { ok: boolean; reason?: string } {
  if (!params.partnerAccountId || !params.buyerAccountId) {
    return { ok: false, reason: 'Missing partner or buyer account ID.' };
  }
  if (params.partnerAccountId === params.buyerAccountId) {
    return { ok: false, reason: 'Self-referrals are excluded from partner commission.' };
  }
  if (!Number.isFinite(params.amountCents) || params.amountCents <= 0) {
    return { ok: false, reason: 'Zero-amount or promotional charges do not accrue commission.' };
  }
  return { ok: true };
}

export function resolvePayoutApprovalStatus(params: {
  billingEnvironment: 'sandbox' | 'production';
  educatorAffiliateProgrammeState: string;
}): TeacherReferralDashboardSummary['payoutApprovalStatus'] {
  if (params.educatorAffiliateProgrammeState === 'ACTIVE' || params.educatorAffiliateProgrammeState === 'READY') {
    return 'live_payouts_active';
  }
  if (params.billingEnvironment === 'sandbox') {
    return 'sandbox_tracking_active';
  }
  return 'live_payouts_pending_provider_approval';
}

export function buildTeacherReferralDashboardSummary(params: {
  profile: TeacherReferralProfile | null;
  stats: {
    totalReferrals: number;
    netPaidReferrals: number;
    reversedReferrals: number;
    grossBasisCents: number;
    pendingPayoutCents: number;
    paidOutCents: number;
    reversedCents: number;
  } | null;
  entries: ReferralLedgerSummaryEntry[];
  billingEnvironment: 'sandbox' | 'production';
  educatorAffiliateProgrammeState: string;
}): TeacherReferralDashboardSummary {
  const stats = params.stats ?? {
    totalReferrals: 0,
    netPaidReferrals: 0,
    reversedReferrals: 0,
    grossBasisCents: 0,
    pendingPayoutCents: 0,
    paidOutCents: 0,
    reversedCents: 0,
  };
  const tier = resolveReferralTier(stats.netPaidReferrals);
  const payoutApprovalStatus = resolvePayoutApprovalStatus({
    billingEnvironment: params.billingEnvironment,
    educatorAffiliateProgrammeState: params.educatorAffiliateProgrammeState,
  });
  const payoutDisclosure =
    payoutApprovalStatus === 'live_payouts_active'
      ? 'Partner commission accrual and scheduled Whop payouts are active.'
      : payoutApprovalStatus === 'sandbox_tracking_active'
        ? 'Sandbox commission attribution and refund clawback ledger tracking are active (20%–30% tiers). Live cash disbursements unlock once Whop seller KYC & partner payout approval are completed.'
        : 'Referral attribution and commission accrual (20%–30% tiers) are recorded in the durable ledger; live cash disbursement remains held pending payment processor partner approval.';

  return {
    enrolled: Boolean(params.profile),
    profile: params.profile,
    tier,
    stats,
    entries: params.entries.map((e) => ({
      entryId: e.entryId,
      qualifyingTransactionId: e.qualifyingTransactionId,
      commissionBasisCents: e.commissionBasisCents,
      commissionRateBps: e.commissionRateBps,
      commissionEarnedCents: e.commissionEarnedCents,
      refundAdjustmentCents: e.refundAdjustmentCents,
      chargebackAdjustmentCents: e.chargebackAdjustmentCents,
      amountPayableCents: e.amountPayableCents,
      amountPaidCents: e.amountPaidCents,
      settlementStatus: e.settlementStatus,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
    })),
    payoutApprovalStatus,
    payoutDisclosure,
  };
}

