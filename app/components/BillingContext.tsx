import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  getCommercialPlanById,
  getDefaultCommercialRuntimeSnapshot,
  type CommercialRuntimeSnapshot,
} from '../commercial/commercial-config';
import {
  extractReferralCodeFromLocation,
  normalizeReferralCode,
  type PublicReferralAttributionInfo,
  type TeacherReferralDashboardSummary,
} from '../commercial/referral-program';
import type { PublicBillingEntitlementSummary } from '../../server/billing-store';
import { useFirebase } from './FirebaseContext';
import WhopCheckoutModal, { type ActiveWhopCheckout } from './WhopCheckoutModal';

export type SandboxScenario =
  | 'purchase_student_monthly'
  | 'purchase_student_annual'
  | 'purchase_educator_monthly'
  | 'purchase_educator_annual'
  | 'purchase_ai_burst'
  | 'cancel_subscription'
  | 'payment_failed'
  | 'refund'
  | 'chargeback';

interface EnrollPartnerInput {
  displayName: string;
  institutionName?: string;
  referralCode?: string;
  payoutEmail?: string;
}

interface BillingContextValue {
  config: CommercialRuntimeSnapshot;
  clientToken: string | null;
  devSandboxAllowed: boolean;
  entitlement: PublicBillingEntitlementSummary | null;
  loading: boolean;
  busy: boolean;
  statusMessage: string | null;
  backendReadinessNotice: string | null;
  referralCode: string | null;
  referralAttribution: PublicReferralAttributionInfo | null;
  referralDashboard: TeacherReferralDashboardSummary | null;
  referralLoading: boolean;
  buildAuthHeaders: (withJson?: boolean, tokenOverride?: string | null) => Promise<Record<string, string>>;
  absorbBearerToken: (token?: string | null) => void;
  refreshEntitlements: () => Promise<void>;
  refreshReferralDashboard: () => Promise<void>;
  enrollReferralPartner: (
    input: EnrollPartnerInput,
  ) => Promise<{ ok: boolean; error?: string }>;
  clearReferralAttribution: () => void;
  openCheckout: (
    planId: 'student_plus' | 'educator_plus' | 'student_monthly' | 'exam_prep_pack',
    interval: 'monthly' | 'annual' | 'none',
  ) => Promise<void>;
  openPortal: () => Promise<void>;
  simulateSandboxEvent: (scenario: SandboxScenario) => Promise<void>;
  clearStatusMessage: () => void;
}

const REFERRAL_STORAGE_KEY = 'a360_referral_code_v1';

function readStoredReferralCode(): string | null {
  if (typeof window === 'undefined') return null;
  const fromUrl = extractReferralCodeFromLocation(window.location.search, window.location.hash);
  if (fromUrl) {
    try {
      window.localStorage.setItem(REFERRAL_STORAGE_KEY, fromUrl);
    } catch {
      // Ignore storage quota / private mode
    }
    return fromUrl;
  }
  try {
    return normalizeReferralCode(window.localStorage.getItem(REFERRAL_STORAGE_KEY));
  } catch {
    return null;
  }
}

const BillingContext = createContext<BillingContextValue | null>(null);

export function BillingProvider({ children }: { children: ReactNode }) {
  const { user, isVerifiedUser } = useFirebase();
  const [config, setConfig] = useState<CommercialRuntimeSnapshot>(() =>
    getDefaultCommercialRuntimeSnapshot(),
  );
  const [clientToken, setClientToken] = useState<string | null>(null);
  const [devSandboxAllowed, setDevSandboxAllowed] = useState(false);
  const [entitlement, setEntitlement] = useState<PublicBillingEntitlementSummary | null>(null);
  const bearerTokenRef = useRef<string>('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [backendReadinessNotice, setBackendReadinessNotice] = useState<string | null>(null);
  const [activeCheckout, setActiveCheckout] = useState<ActiveWhopCheckout | null>(null);

  const [referralCode, setReferralCode] = useState<string | null>(() => readStoredReferralCode());
  const [referralAttribution, setReferralAttribution] =
    useState<PublicReferralAttributionInfo | null>(null);
  const [referralDashboard, setReferralDashboard] =
    useState<TeacherReferralDashboardSummary | null>(null);
  const [referralLoading, setReferralLoading] = useState(false);

  const absorbBearerToken = useCallback((token?: string | null) => {
    const clean = typeof token === 'string' ? token.trim() : '';
    if (clean) {
      bearerTokenRef.current = clean;
    }
  }, []);

  const buildHeaders = useCallback(
    async (withJson = false, tokenOverride?: string | null): Promise<Record<string, string>> => {
      const headers: Record<string, string> = {};
      if (withJson) {
        headers['Content-Type'] = 'application/json';
        headers['X-Requested-With'] = 'Anatomy360';
      }
      const activeTok = (tokenOverride ?? bearerTokenRef.current).trim();
      if (activeTok) {
        headers.Authorization = `Bearer ${activeTok}`;
      }
      if (user && isVerifiedUser) {
        try {
          const idTok = await user.getIdToken();
          if (idTok) headers['X-Firebase-Id-Token'] = idTok;
        } catch {
          // Proceed cleanly with session cookie/token
        }
      }
      return headers;
    },
    [user, isVerifiedUser],
  );

  // Sync URL ?ref= capture across SPA navigation
  useEffect(() => {
    const syncRefFromUrl = () => {
      const urlCode = extractReferralCodeFromLocation(window.location.search, window.location.hash);
      if (urlCode) {
        setReferralCode(urlCode);
        try {
          window.localStorage.setItem(REFERRAL_STORAGE_KEY, urlCode);
        } catch {
          // Ignore
        }
      }
    };
    window.addEventListener('hashchange', syncRefFromUrl);
    window.addEventListener('popstate', syncRefFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncRefFromUrl);
      window.removeEventListener('popstate', syncRefFromUrl);
    };
  }, []);

  // Resolve active buyer referral code from server
  useEffect(() => {
    if (!referralCode) {
      setReferralAttribution(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/referrals/resolve?code=${encodeURIComponent(referralCode)}`)
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as {
          ok?: boolean;
          referral?: PublicReferralAttributionInfo;
        };
        return data.ok && data.referral ? data.referral : null;
      })
      .then((info) => {
        if (cancelled) return;
        if (info) {
          setReferralAttribution(info);
        } else {
          setReferralAttribution(null);
        }
      })
      .catch(() => {
        if (!cancelled) setReferralAttribution(null);
      });
    return () => {
      cancelled = true;
    };
  }, [referralCode]);

  const clearReferralAttribution = useCallback(() => {
    setReferralCode(null);
    setReferralAttribution(null);
    try {
      window.localStorage.removeItem(REFERRAL_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const refreshReferralDashboard = useCallback(async () => {
    setReferralLoading(true);
    try {
      const res = await fetch('/api/referrals/me', { headers: await buildHeaders(false) });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        bearerToken?: string;
        summary?: TeacherReferralDashboardSummary;
      };
      absorbBearerToken(data.bearerToken);
      if (data.summary) setReferralDashboard(data.summary);
    } catch {
      // Non-fatal in static/offline preview
    } finally {
      setReferralLoading(false);
    }
  }, [absorbBearerToken, buildHeaders]);

  const enrollReferralPartner = useCallback(
    async (input: EnrollPartnerInput): Promise<{ ok: boolean; error?: string }> => {
      setReferralLoading(true);
      try {
        const res = await fetch('/api/referrals/enroll', {
          method: 'POST',
          headers: await buildHeaders(true),
          body: JSON.stringify(input),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          bearerToken?: string;
          summary?: TeacherReferralDashboardSummary;
          error?: string;
        };
        absorbBearerToken(data.bearerToken);
        if (data.summary) setReferralDashboard(data.summary);
        if (!res.ok || !data.ok) {
          return { ok: false, error: data.error ?? 'Unable to save referral partner profile.' };
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while saving referral profile.' };
      } finally {
        setReferralLoading(false);
      }
    },
    [absorbBearerToken, buildHeaders],
  );

  const refreshEntitlements = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, entRes] = await Promise.all([
        fetch('/api/billing/config'),
        fetch('/api/billing/entitlements', { headers: await buildHeaders(false) }),
      ]);
      if (cfgRes.ok) {
        const cfgData = (await cfgRes.json()) as {
          ok?: boolean;
          snapshot?: CommercialRuntimeSnapshot;
          clientToken?: string | null;
          devSandboxAllowed?: boolean;
        };
        if (cfgData.snapshot) setConfig(cfgData.snapshot);
        setClientToken(cfgData.clientToken ?? null);
        setDevSandboxAllowed(Boolean(cfgData.devSandboxAllowed));
      }
      if (entRes.ok) {
        const entData = (await entRes.json()) as {
          ok?: boolean;
          bearerToken?: string;
          entitlement?: PublicBillingEntitlementSummary;
        };
        absorbBearerToken(entData.bearerToken);
        if (entData.entitlement) setEntitlement(entData.entitlement);
        setBackendReadinessNotice(null);
      } else if (entRes.status === 503) {
        const errData = (await entRes.json().catch(() => ({}))) as {
          code?: string;
          error?: string;
        };
        if (errData.error) {
          setBackendReadinessNotice(errData.error);
        }
      }
    } catch {
      // Non-fatal in offline/static mode; default unconfigured state applies cleanly
    } finally {
      setLoading(false);
    }
  }, [absorbBearerToken, buildHeaders]);

  useEffect(() => {
    void refreshEntitlements();
  }, [user?.uid, isVerifiedUser]);

  const openCheckout = useCallback(
    async (
      planId: 'student_plus' | 'educator_plus' | 'student_monthly' | 'exam_prep_pack',
      interval: 'monthly' | 'annual' | 'none',
    ) => {
      setBusy(true);
      setStatusMessage(null);
      try {
        const activeRef = referralAttribution?.referralCode ?? referralCode;
        const res = await fetch('/api/billing/checkout-intent', {
          method: 'POST',
          headers: await buildHeaders(true),
          body: JSON.stringify({
            planId,
            interval,
            ...(activeRef ? { referralCode: activeRef } : {}),
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          mode?: 'whop_embedded' | 'hosted_redirect';
          provider?: string;
          environment?: 'sandbox' | 'production';
          bearerToken?: string;
          error?: string;
          priceId?: string | null;
          sessionId?: string | null;
          checkoutUrl?: string | null;
          returnUrl?: string | null;
        };
        absorbBearerToken(data.bearerToken);
        if (!res.ok || !data.ok) {
          setStatusMessage(
            data.error ??
              'Checkout is disabled until Whop plan credentials and owner details are configured.',
          );
          return;
        }
        if (data.mode === 'whop_embedded' && (data.sessionId || data.priceId)) {
          const planTitle =
            getCommercialPlanById(planId)?.name ??
            (planId === 'exam_prep_pack' ? 'Exam Prep Burst Pack' : 'Student Monthly AI Pass');
          setActiveCheckout({
            planId,
            planTitle,
            interval,
            whopPlanId: data.priceId ?? null,
            sessionId: data.sessionId ?? null,
            checkoutUrl: data.checkoutUrl ?? null,
            returnUrl: data.returnUrl ?? null,
            environment: data.environment ?? config.seller.billingEnvironment,
            buyerEmail: user?.email ?? null,
          });
          return;
        }
        if (data.checkoutUrl) {
          window.location.assign(data.checkoutUrl);
          return;
        }
        setStatusMessage(
          'Checkout session prepared on server. Configure Whop Plan IDs (plan_...) to open on-site checkout.',
        );
      } catch {
        setStatusMessage('Unable to start checkout right now. Please try again.');
      } finally {
        setBusy(false);
      }
    },
    [
      absorbBearerToken,
      buildHeaders,
      config.seller.billingEnvironment,
      referralAttribution?.referralCode,
      referralCode,
      user?.email,
    ],
  );

  const openPortal = useCallback(async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/billing/portal', {
        method: 'POST',
        headers: await buildHeaders(true),
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        overviewUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.overviewUrl) {
        setStatusMessage(
          data.error ??
            'Customer billing portal unavailable until a live payment provider is finalized. See Contact & Support.',
        );
        return;
      }
      window.location.assign(data.overviewUrl);
    } catch {
      setStatusMessage('Unable to reach Customer Billing Portal right now.');
    } finally {
      setBusy(false);
    }
  }, [buildHeaders]);

  const simulateSandboxEvent = useCallback(
    async (scenario: SandboxScenario) => {
      setBusy(true);
      setStatusMessage(null);
      try {
        const activeRef = referralAttribution?.referralCode ?? referralCode;
        const res = await fetch('/api/billing/sandbox/simulate', {
          method: 'POST',
          headers: await buildHeaders(true),
          body: JSON.stringify({
            scenario,
            ...(activeRef ? { referralCode: activeRef } : {}),
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          bearerToken?: string;
          entitlement?: PublicBillingEntitlementSummary;
          webhookResult?: { code?: string; eventType?: string; error?: string };
          error?: string;
        };
        absorbBearerToken(data.bearerToken);
        if (data.entitlement) setEntitlement(data.entitlement);
        if (!res.ok || !data.ok) {
          setStatusMessage(data.error ?? data.webhookResult?.error ?? 'Sandbox webhook simulation failed.');
          return;
        }
        const refNote = activeRef ? ` Partner attribution checked (${activeRef}).` : '';
        setStatusMessage(
          `Verified signed sandbox webhook processed (${data.webhookResult?.eventType ?? scenario} → ${data.webhookResult?.code ?? 'OK'}). Durable billing ledger updated.${refNote}`,
        );
        if (referralDashboard?.enrolled) {
          void refreshReferralDashboard();
        }
      } catch {
        setStatusMessage('Network error while running sandbox webhook simulation.');
      } finally {
        setBusy(false);
      }
    },
    [
      absorbBearerToken,
      buildHeaders,
      referralAttribution?.referralCode,
      referralCode,
      referralDashboard?.enrolled,
      refreshReferralDashboard,
    ],
  );

  const clearStatusMessage = useCallback(() => setStatusMessage(null), []);

  const value = useMemo<BillingContextValue>(
    () => ({
      config,
      clientToken,
      devSandboxAllowed,
      entitlement,
      loading,
      busy,
      statusMessage,
      backendReadinessNotice,
      referralCode,
      referralAttribution,
      referralDashboard,
      referralLoading,
      buildAuthHeaders: buildHeaders,
      absorbBearerToken,
      refreshEntitlements,
      refreshReferralDashboard,
      enrollReferralPartner,
      clearReferralAttribution,
      openCheckout,
      openPortal,
      simulateSandboxEvent,
      clearStatusMessage,
    }),
    [
      config,
      clientToken,
      devSandboxAllowed,
      entitlement,
      loading,
      busy,
      statusMessage,
      backendReadinessNotice,
      referralCode,
      referralAttribution,
      referralDashboard,
      referralLoading,
      buildHeaders,
      absorbBearerToken,
      refreshEntitlements,
      refreshReferralDashboard,
      enrollReferralPartner,
      clearReferralAttribution,
      openCheckout,
      openPortal,
      simulateSandboxEvent,
      clearStatusMessage,
    ],
  );

  const handleWhopCheckoutComplete = useCallback(() => {
    setActiveCheckout(null);
    setStatusMessage(
      'Payment submitted cleanly. Verifying signed Whop webhook confirmation with server...',
    );
    void refreshEntitlements();
    if (referralDashboard?.enrolled) {
      void refreshReferralDashboard();
    }
    setTimeout(() => {
      void refreshEntitlements();
      if (referralDashboard?.enrolled) {
        void refreshReferralDashboard();
      }
    }, 2500);
  }, [referralDashboard?.enrolled, refreshEntitlements, refreshReferralDashboard]);

  return (
    <BillingContext.Provider value={value}>
      {children}
      {activeCheckout && (
        <WhopCheckoutModal
          checkout={activeCheckout}
          onClose={() => setActiveCheckout(null)}
          onCheckoutComplete={handleWhopCheckoutComplete}
        />
      )}
    </BillingContext.Provider>
  );
}

export function useBilling(): BillingContextValue {
  const ctx = useContext(BillingContext);
  if (!ctx) {
    throw new Error('useBilling() must be called inside <BillingProvider>');
  }
  return ctx;
}
