import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReferralInviteUrl,
  calculateCommissionCents,
  canAttributeReferral,
  extractReferralCodeFromLocation,
  normalizeReferralCode,
  resolveReferralTier,
  suggestReferralCode,
  TEACHER_REFERRAL_TIERS,
} from './referral-program';

test('TEACHER_REFERRAL_TIERS spans 20%, 25%, and 30%', () => {
  assert.deepEqual(
    TEACHER_REFERRAL_TIERS.map((t) => t.ratePercent),
    [20, 25, 30],
  );
  assert.deepEqual(
    TEACHER_REFERRAL_TIERS.map((t) => t.rateBps),
    [2000, 2500, 3000],
  );
});

test('resolveReferralTier steps through 20%, 25%, and 30% thresholds accurately', () => {
  const starter = resolveReferralTier(0);
  assert.equal(starter.id, 'starter');
  assert.equal(starter.ratePercent, 20);
  assert.equal(starter.rateBps, 2000);
  assert.equal(starter.referralsToNextTier, 25);
  assert.equal(starter.nextTierRatePercent, 25);

  const boundary24 = resolveReferralTier(24);
  assert.equal(boundary24.ratePercent, 20);
  assert.equal(boundary24.referralsToNextTier, 1);

  const cohort = resolveReferralTier(25);
  assert.equal(cohort.id, 'cohort');
  assert.equal(cohort.ratePercent, 25);
  assert.equal(cohort.rateBps, 2500);
  assert.equal(cohort.referralsToNextTier, 50);
  assert.equal(cohort.nextTierRatePercent, 30);

  const dept = resolveReferralTier(75);
  assert.equal(dept.id, 'department');
  assert.equal(dept.ratePercent, 30);
  assert.equal(dept.rateBps, 3000);
  assert.equal(dept.referralsToNextTier, 0);
  assert.equal(dept.nextTierLabel, null);
});

test('normalizeReferralCode validates length, characters, and reserved keywords', () => {
  assert.equal(normalizeReferralCode('dr_patel_med'), 'DR_PATEL_MED');
  assert.equal(normalizeReferralCode('prof smith 01'), 'PROF_SMITH_01');
  assert.equal(normalizeReferralCode('abc'), null);
  assert.equal(normalizeReferralCode('admin'), null);
  assert.equal(normalizeReferralCode('whop'), null);
  assert.equal(normalizeReferralCode('----'), null);
  assert.equal(normalizeReferralCode('THIS_CODE_IS_FAR_TOO_LONG_TO_BE_VALID'), null);
});

test('suggestReferralCode and buildReferralInviteUrl generate clean shareable links', () => {
  const code = suggestReferralCode('Dr. Ananya Rao', 'acct_1234abcd');
  assert.ok(code.startsWith('DR_ANANYA_RAO_'));
  assert.equal(normalizeReferralCode(code), code);

  const url = buildReferralInviteUrl('https://alphatomy.elysiumforge.solutions/', code);
  assert.equal(url, `https://alphatomy.elysiumforge.solutions/?ref=${code}#/pricing`);
});

test('extractReferralCodeFromLocation parses ?ref= from search or hash query', () => {
  assert.equal(extractReferralCodeFromLocation('?ref=prof_smith_20', '#/pricing'), 'PROF_SMITH_20');
  assert.equal(extractReferralCodeFromLocation('', '#/pricing?ref=cohort_99'), 'COHORT_99');
  assert.equal(extractReferralCodeFromLocation('', '#/pricing'), null);
  assert.equal(extractReferralCodeFromLocation('?ref=bad', '#/pricing'), null);
});

test('calculateCommissionCents and canAttributeReferral guard self-referrals and compute bps cleanly', () => {
  assert.equal(calculateCommissionCents(499, 2000), 100); // 20% of $4.99 -> $1.00
  assert.equal(calculateCommissionCents(7999, 2500), 2000); // 25% of $79.99 -> $20.00
  assert.equal(calculateCommissionCents(7999, 3000), 2400); // 30% of $79.99 -> $24.00
  assert.equal(calculateCommissionCents(0, 2000), 0);

  assert.equal(
    canAttributeReferral({ partnerAccountId: 'acct_1', buyerAccountId: 'acct_1', amountCents: 499 }).ok,
    false,
  );
  assert.equal(
    canAttributeReferral({ partnerAccountId: 'acct_1', buyerAccountId: 'acct_2', amountCents: 0 }).ok,
    false,
  );
  assert.equal(
    canAttributeReferral({ partnerAccountId: 'acct_1', buyerAccountId: 'acct_2', amountCents: 499 }).ok,
    true,
  );
});
