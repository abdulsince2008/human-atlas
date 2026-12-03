-- Teacher 20-30% Referral & Partner Profiles Migration
-- Applies identically on Cloudflare D1 and local SQLite/Mock D1 tests.

CREATE TABLE IF NOT EXISTS teacher_referral_profiles (
  affiliate_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL UNIQUE REFERENCES accounts(account_id),
  referral_code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  institution_name TEXT,
  payout_email TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_teacher_referral_code ON teacher_referral_profiles(referral_code);
CREATE INDEX IF NOT EXISTS idx_affiliate_ledger_affiliate ON affiliate_commission_ledger(affiliate_id, created_at DESC);
