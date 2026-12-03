import { useEffect, useState, type FormEvent } from 'react';
import { Award, Check, Copy, Link2, RefreshCw } from 'lucide-react';
import { formatUsdCents } from '../commercial/commercial-config';
import {
  buildReferralInviteUrl,
  TEACHER_REFERRAL_TIERS,
} from '../commercial/referral-program';
import { useBilling } from './BillingContext';

export default function TeacherReferralPanel() {
  const {
    referralDashboard,
    referralLoading,
    refreshReferralDashboard,
    enrollReferralPartner,
  } = useBilling();

  const [displayName, setDisplayName] = useState('');
  const [institutionName, setInstitutionName] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [payoutEmail, setPayoutEmail] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSaved, setFormSaved] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    void refreshReferralDashboard();
  }, []);

  useEffect(() => {
    const p = referralDashboard?.profile;
    if (!p) return;
    setDisplayName((prev) => prev || p.displayName);
    setInstitutionName((prev) => prev || (p.institutionName ?? ''));
    setCustomCode((prev) => prev || p.referralCode);
    setPayoutEmail((prev) => prev || (p.payoutEmail ?? ''));
  }, [referralDashboard?.profile]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSaved(null);
    const res = await enrollReferralPartner({
      displayName: displayName.trim(),
      institutionName: institutionName.trim() || undefined,
      referralCode: customCode.trim() || undefined,
      payoutEmail: payoutEmail.trim() || undefined,
    });
    if (!res.ok) {
      setFormError(res.error ?? 'Unable to save referral profile.');
      return;
    }
    setFormSaved(
      referralDashboard?.enrolled
        ? 'Partner referral profile updated.'
        : 'Educator referral link activated.',
    );
  };

  const activeProfile = referralDashboard?.profile ?? null;
  const inviteUrl =
    activeProfile && typeof window !== 'undefined'
      ? buildReferralInviteUrl(window.location.origin, activeProfile.referralCode)
      : '';

  const handleCopyInvite = async () => {
    if (!inviteUrl || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard denied cleanly
    }
  };

  const tier = referralDashboard?.tier;
  const stats = referralDashboard?.stats;
  const entries = referralDashboard?.entries ?? [];

  return (
    <section
      id="referrals"
      data-testid="teacher-referral-panel"
      aria-labelledby="teacher-referral-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <p className="a360-kicker">Educator Partner Program · 20%–30% Commission</p>
          <h2 id="teacher-referral-heading" className="text-lg font-bold text-slate-900">
            Teacher &amp; Lecturer Referral Program
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600">
            Share your personal Alphatomy invite link with students, study cohorts, or fellow
            faculty. Paid referrals credit your ledger automatically after server webhook
            verification and scale from 20% up to 30% as your active cohort grows.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshReferralDashboard()}
          disabled={referralLoading}
          className="a360-mini-btn inline-flex items-center gap-1.5"
        >
          <RefreshCw size={13} aria-hidden="true" />
          <span>{referralLoading ? 'Syncing…' : 'Refresh Ledger'}</span>
        </button>
      </div>

      {/* Commission Tier Schedule */}
      <div className="grid gap-3 md:grid-cols-3" aria-label="Commission tier rates">
        {TEACHER_REFERRAL_TIERS.map((item) => {
          const isCurrent = tier?.id === item.id;
          return (
            <div
              key={item.id}
              data-testid={`referral-tier-${item.id}`}
              className={`rounded-lg border p-3.5 ${
                isCurrent ? 'border-teal-700 bg-teal-50/40' : 'border-slate-200 bg-slate-50/50'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <strong className="text-xs font-semibold text-slate-900">{item.label}</strong>
                <span className="font-mono text-lg font-bold tabular-nums text-teal-800">
                  {item.ratePercent}%
                </span>
              </div>
              <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-600">
                {item.maxNetPaidReferrals === null
                  ? `${item.minNetPaidReferrals}+ net paid referrals`
                  : `${item.minNetPaidReferrals}–${item.maxNetPaidReferrals} net paid referrals`}
              </p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">{item.summary}</p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Partner Enrollment / Code Editor */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/50 p-4 lg:col-span-5"
          data-testid="referral-enroll-form"
        >
          <h3 className="text-sm font-bold text-slate-900">
            {activeProfile ? 'Your Educator Referral Profile' : 'Generate Your Invite Link'}
          </h3>

          <div>
            <label htmlFor="ref-display-name" className="block text-xs font-semibold text-slate-700">
              Educator or Department Name *
            </label>
            <input
              id="ref-display-name"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g., Dr. Ananya Rao"
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ref-code-input" className="block text-xs font-semibold text-slate-700">
                Custom Referral Code
              </label>
              <input
                id="ref-code-input"
                type="text"
                maxLength={24}
                value={customCode}
                onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
                placeholder="Auto-generated if blank"
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ref-inst-input" className="block text-xs font-semibold text-slate-700">
                Institution (Optional)
              </label>
              <input
                id="ref-inst-input"
                type="text"
                maxLength={120}
                value={institutionName}
                onChange={(e) => setInstitutionName(e.target.value)}
                placeholder="e.g., St. Jude Medical College"
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ref-payout-email" className="block text-xs font-semibold text-slate-700">
              Payout Coordination Email (Optional)
            </label>
            <input
              id="ref-payout-email"
              type="email"
              maxLength={120}
              value={payoutEmail}
              onChange={(e) => setPayoutEmail(e.target.value)}
              placeholder="faculty@university.edu"
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-800 focus:outline-none"
            />
          </div>

          {formError && (
            <p className="text-xs font-medium text-red-700" role="alert">
              {formError}
            </p>
          )}
          {formSaved && (
            <p className="text-xs font-medium text-teal-800" role="status">
              {formSaved}
            </p>
          )}

          <button
            type="submit"
            disabled={referralLoading}
            data-testid="referral-enroll-submit-btn"
            className="a360-btn-primary w-full justify-center"
          >
            <Award size={14} aria-hidden="true" />
            <span>
              {referralLoading
                ? 'Saving Partner Profile…'
                : activeProfile
                  ? 'Update Referral Code & Details'
                  : 'Activate 20%–30% Referral Link'}
            </span>
          </button>
        </form>

        {/* Partner Link + Real Commission Metrics */}
        <div className="space-y-4 lg:col-span-7">
          {activeProfile ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Active Shareable Link
                  </span>
                  <p className="font-mono text-xs font-bold text-slate-900" data-testid="referral-active-code">
                    Code: {activeProfile.referralCode}
                    {tier ? ` · ${tier.ratePercent}% (${tier.label})` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyInvite()}
                  data-testid="copy-referral-link-btn"
                  className="a360-btn-secondary"
                >
                  {copiedLink ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                  <span>{copiedLink ? 'Copied Invite URL' : 'Copy Invite Link'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2">
                <Link2 size={14} className="shrink-0 text-teal-700" aria-hidden="true" />
                <code
                  className="flex-1 overflow-x-auto text-xs text-slate-800"
                  data-testid="referral-invite-url"
                >
                  {inviteUrl}
                </code>
              </div>

              {tier && tier.nextTierLabel && (
                <p className="text-[11px] text-slate-600">
                  <strong className="font-mono tabular-nums text-slate-800">
                    {tier.referralsToNextTier}
                  </strong>{' '}
                  more net paid {tier.referralsToNextTier === 1 ? 'referral' : 'referrals'} to unlock{' '}
                  <strong>
                    {tier.nextTierLabel} ({tier.nextTierRatePercent}%)
                  </strong>
                  .
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 text-xs text-slate-600">
              Complete the short form on the left to claim your educator code and unlock your
              server-tracked <code>?ref=</code> invite link. Self-referrals on your own account do
              not earn commission.
            </div>
          )}

          {/* Server Ledger Metrics (Tabular Numerals) */}
          <dl
            className="grid grid-cols-2 gap-3 sm:grid-cols-4"
            data-testid="referral-metrics-grid"
          >
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <dt className="text-[11px] font-medium text-slate-500">Net Paid Referrals</dt>
              <dd
                className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900"
                data-testid="referral-net-count"
              >
                {stats?.netPaidReferrals ?? 0}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <dt className="text-[11px] font-medium text-slate-500">Pending Payout</dt>
              <dd
                className="mt-1 font-mono text-lg font-bold tabular-nums text-teal-800"
                data-testid="referral-pending-cents"
              >
                {formatUsdCents(stats?.pendingPayoutCents ?? 0)}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <dt className="text-[11px] font-medium text-slate-500">Paid Out</dt>
              <dd className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
                {formatUsdCents(stats?.paidOutCents ?? 0)}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <dt className="text-[11px] font-medium text-slate-500">Reversed / Refunded</dt>
              <dd
                className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-700"
                data-testid="referral-reversed-cents"
              >
                {formatUsdCents(stats?.reversedCents ?? 0)}
              </dd>
            </div>
          </dl>

          {/* Recent Anonymous Commission Entries */}
          {entries.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Transaction</th>
                    <th className="px-3 py-2">Order Basis</th>
                    <th className="px-3 py-2">Tier Rate</th>
                    <th className="px-3 py-2">Net Payable</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.slice(0, 8).map((entry) => (
                    <tr key={entry.entryId}>
                      <td className="px-3 py-2 font-mono text-slate-700">
                        {entry.qualifyingTransactionId}
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums text-slate-700">
                        {formatUsdCents(entry.commissionBasisCents)}
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums text-slate-700">
                        {Math.round(entry.commissionRateBps / 100)}%
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold tabular-nums text-slate-900">
                        {formatUsdCents(entry.amountPayableCents)}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                        {entry.settlementStatus}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {referralDashboard?.payoutDisclosure && (
            <p className="text-[11px] leading-relaxed text-slate-500">
              <strong>Ledger &amp; Payout Status:</strong> {referralDashboard.payoutDisclosure}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
