-- Acquisition Enquiry Capture Table (Phase 2)
-- Applies identically on Cloudflare D1 and test SQLite harness.

CREATE TABLE IF NOT EXISTS acquisition_enquiries (
  id TEXT PRIMARY KEY,
  reference_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  organization TEXT,
  interest_type TEXT NOT NULL,
  offer_or_budget TEXT,
  message TEXT NOT NULL,
  source_route TEXT NOT NULL DEFAULT '/acquisition',
  status TEXT NOT NULL DEFAULT 'received',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_acquisition_enquiries_created ON acquisition_enquiries(created_at DESC);
