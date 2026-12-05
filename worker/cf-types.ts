export interface D1Meta {
  changes?: number;
  duration?: number;
  last_row_id?: number;
  rows_read?: number;
  rows_written?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1Meta;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface EdgeEnv {
  DB?: D1Database;
  ASSETS?: Fetcher;

  NODE_ENV?: string;
  FIREBASE_PROJECT_ID?: string;
  GEMINI_API_KEY?: string;
  YOUTUBE_API_KEY?: string;
  AI_QUOTA_SIGNING_SECRET?: string;
  AI_BILLING_WEBHOOK_SECRET?: string;
  AI_REQUIRE_SUBSCRIPTION?: string;
  AI_BILLING_LIVE?: string;

  BILLING_PROVIDER?: string;
  BILLING_ENVIRONMENT?: string;
  BILLING_CHECKOUT_MODE?: string;
  BILLING_CLIENT_TOKEN?: string;
  BILLING_API_KEY?: string;
  BILLING_WEBHOOK_SECRET?: string;
  BILLING_APPROVED_DOMAIN?: string;
  BILLING_PORTAL_URL?: string;

  BILLING_PRODUCT_STUDENT_PLUS?: string;
  BILLING_PRICE_STUDENT_PLUS_MONTHLY?: string;
  BILLING_PRICE_STUDENT_PLUS_ANNUAL?: string;
  BILLING_CHECKOUT_URL_STUDENT_PLUS_MONTHLY?: string;
  BILLING_CHECKOUT_URL_STUDENT_PLUS_ANNUAL?: string;

  BILLING_PRODUCT_EDUCATOR_PLUS?: string;
  BILLING_PRICE_EDUCATOR_PLUS_MONTHLY?: string;
  BILLING_PRICE_EDUCATOR_PLUS_ANNUAL?: string;
  BILLING_CHECKOUT_URL_EDUCATOR_PLUS_MONTHLY?: string;
  BILLING_CHECKOUT_URL_EDUCATOR_PLUS_ANNUAL?: string;

  BILLING_PRODUCT_AI_MONTHLY?: string;
  BILLING_PRICE_AI_MONTHLY?: string;
  BILLING_CHECKOUT_URL_AI_MONTHLY?: string;
  BILLING_PRODUCT_AI_BURST?: string;
  BILLING_PRICE_AI_BURST?: string;
  BILLING_CHECKOUT_URL_AI_BURST?: string;

  COMMERCIAL_SELLER_NAME?: string;
  COMMERCIAL_TRADING_NAME?: string;
  COMMERCIAL_SELLER_TYPE?: string;
  COMMERCIAL_SELLER_COUNTRY?: string;
  COMMERCIAL_SUPPORT_EMAIL?: string;
  COMMERCIAL_SUPPORT_PHONE?: string;
  COMMERCIAL_PRICING_CONFIRMED?: string;
  COMMERCIAL_SELLER_APPROVED?: string;
  COMMERCIAL_DOMAIN_APPROVED?: string;
  COMMERCIAL_PRODUCT_CATEGORY_APPROVED?: string;
  COMMERCIAL_POLICIES_PUBLISHED?: string;
  COMMERCIAL_LIVE_CHECKOUT_ENABLED?: string;
  ACQUISITION_CONTACT_EMAIL?: string;
}

export interface PagesFunctionContext {
  request: Request;
  env: EdgeEnv;
  params: Record<string, string | string[]>;
  waitUntil(promise: Promise<unknown>): void;
  next(input?: Request | string, init?: RequestInit): Promise<Response>;
}
