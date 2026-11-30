-- Alphatomy Cloudflare D1 Initial Schema
-- Equivalent to server/billing-store.ts (SQLite) & src/db/schema.ts (PostgreSQL)

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE TABLE IF NOT EXISTS accounts (
  account_id TEXT PRIMARY KEY,
  firebase_uid TEXT UNIQUE,
  customer_email TEXT,
  provider_customer_id TEXT UNIQUE,
  active_plan_id TEXT NOT NULL DEFAULT 'free_explorer',
  billing_interval TEXT NOT NULL DEFAULT 'none',
  subscription_status TEXT NOT NULL DEFAULT 'free',
  provider_subscription_id TEXT,
  provider_transaction_id TEXT,
  product_id TEXT,
  price_id TEXT,
  current_period_start INTEGER,
  current_period_end INTEGER,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  canceled_at INTEGER,
  refund_status TEXT NOT NULL DEFAULT 'none',
  ai_plan_id TEXT NOT NULL DEFAULT 'free_preview',
  require_subscription INTEGER NOT NULL DEFAULT 0,
  credits_purchased INTEGER NOT NULL DEFAULT 0,
  credits_used INTEGER NOT NULL DEFAULT 0,
  queries_used INTEGER NOT NULL DEFAULT 0,
  ai_subscription_expires_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS billing_transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(account_id),
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL UNIQUE,
  provider_transaction_id TEXT,
  provider_subscription_id TEXT,
  product_id TEXT,
  price_id TEXT,
  plan_id TEXT NOT NULL,
  billing_kind TEXT NOT NULL,
  status TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  credits_granted INTEGER NOT NULL DEFAULT 0,
  provisioned_at INTEGER NOT NULL,
  expires_at INTEGER,
  refunded_at INTEGER
);

CREATE TABLE IF NOT EXISTS processed_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  provider TEXT NOT NULL,
  occurred_at INTEGER,
  account_id TEXT,
  outcome TEXT NOT NULL,
  summary TEXT NOT NULL,
  processed_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS affiliate_commission_ledger (
  entry_id TEXT PRIMARY KEY,
  affiliate_id TEXT NOT NULL,
  qualifying_transaction_id TEXT NOT NULL UNIQUE,
  internal_customer_id TEXT NOT NULL,
  commission_basis_cents INTEGER NOT NULL,
  commission_rate_bps INTEGER NOT NULL,
  commission_earned_cents INTEGER NOT NULL,
  refund_adjustment_cents INTEGER NOT NULL DEFAULT 0,
  chargeback_adjustment_cents INTEGER NOT NULL DEFAULT 0,
  amount_payable_cents INTEGER NOT NULL,
  amount_paid_cents INTEGER NOT NULL DEFAULT 0,
  settlement_status TEXT NOT NULL DEFAULT 'pending_payout',
  payment_date INTEGER,
  settlement_reference TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_accounts_provider_sub ON accounts(provider_subscription_id);
CREATE INDEX IF NOT EXISTS idx_accounts_firebase_uid ON accounts(firebase_uid);
CREATE INDEX IF NOT EXISTS idx_accounts_provider_cust ON accounts(provider_customer_id);
CREATE INDEX IF NOT EXISTS idx_billing_tx_account ON billing_transactions(account_id, provisioned_at DESC);
CREATE INDEX IF NOT EXISTS idx_billing_tx_provider_tx ON billing_transactions(provider_transaction_id);
CREATE INDEX IF NOT EXISTS idx_webhook_account ON processed_webhook_events(account_id, processed_at DESC);
