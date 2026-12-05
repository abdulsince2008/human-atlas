import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync } from 'node:zlib';
import type { D1Database, D1PreparedStatement, D1Result, EdgeEnv, PagesFunctionContext } from './cf-types';
import { handleEdgeRequest } from './app';
import workerEntry from './index';
import { onRequest as pagesApiOnRequest } from '../functions/api/[[path]]';
import { signWhopStandardWebhookEdge } from './edge-billing-service';
import { hmacSha256Hex } from './edge-crypto';

function createMockD1Database(): { db: D1Database; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');
  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of migrationFiles) {
    const migrationSql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    raw.exec(migrationSql);
  }

  class MockPreparedStatement implements D1PreparedStatement {
    private params: unknown[] = [];

    constructor(
      private readonly sqlite: DatabaseSync,
      private readonly query: string,
    ) {}

    bind(...values: unknown[]): D1PreparedStatement {
      const next = new MockPreparedStatement(this.sqlite, this.query);
      next.params = values;
      return next;
    }

    private toSqlValues(): (string | number | Uint8Array | null)[] {
      return this.params.map((v) => {
        if (v === undefined || v === null) return null;
        if (typeof v === 'boolean') return v ? 1 : 0;
        if (typeof v === 'string' || typeof v === 'number' || v instanceof Uint8Array) return v;
        return String(v);
      });
    }

    async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
      const stmt = this.sqlite.prepare(this.query);
      const row = stmt.get(...this.toSqlValues()) as Record<string, unknown> | undefined;
      if (!row) return null;
      if (colName) {
        return ((row[colName] as T) ?? null) as T | null;
      }
      return row as T;
    }

    async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
      const stmt = this.sqlite.prepare(this.query);
      const rows = stmt.all(...this.toSqlValues()) as T[];
      return {
        results: rows,
        success: true,
        meta: { changes: 0 },
      };
    }

    async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
      const stmt = this.sqlite.prepare(this.query);
      const res = stmt.run(...this.toSqlValues());
      return {
        results: [],
        success: true,
        meta: { changes: Number(res.changes ?? 0) },
      };
    }

    execSync(): D1Result {
      const stmt = this.sqlite.prepare(this.query);
      const res = stmt.run(...this.toSqlValues());
      return {
        results: [],
        success: true,
        meta: { changes: Number(res.changes ?? 0) },
      };
    }
  }

  const db: D1Database = {
    prepare(query: string) {
      return new MockPreparedStatement(raw, query);
    },
    async batch<T = Record<string, unknown>>(
      statements: D1PreparedStatement[],
    ): Promise<D1Result<T>[]> {
      raw.exec('BEGIN IMMEDIATE;');
      try {
        const results: D1Result<T>[] = [];
        for (const stmt of statements) {
          const mock = stmt as MockPreparedStatement;
          results.push(mock.execSync() as D1Result<T>);
        }
        raw.exec('COMMIT;');
        return results;
      } catch (err) {
        raw.exec('ROLLBACK;');
        throw err;
      }
    },
  };

  return { db, raw };
}

function createBaseEnv(db: D1Database, overrides: Partial<EdgeEnv> = {}): EdgeEnv {
  return {
    DB: db,
    NODE_ENV: 'test',
    BILLING_PROVIDER: 'whop',
    BILLING_ENVIRONMENT: 'sandbox',
    AI_QUOTA_SIGNING_SECRET: 'test_signing_secret_32bytes_hex_00112233',
    BILLING_WEBHOOK_SECRET: 'whsec_dGVzdF93aG9wX3NlY3JldF9rZXlfMTIzNDU2',
    BILLING_APPROVED_DOMAIN: 'alphatomy.elysiumforge.solutions',
    BILLING_PRODUCT_STUDENT_PLUS: 'prod_student_plus',
    BILLING_PRICE_STUDENT_PLUS_MONTHLY: 'plan_student_mo',
    BILLING_PRICE_STUDENT_PLUS_ANNUAL: 'plan_student_yr',
    BILLING_PRODUCT_EDUCATOR_PLUS: 'prod_educator_plus',
    BILLING_PRICE_EDUCATOR_PLUS_MONTHLY: 'plan_educator_mo',
    BILLING_PRICE_EDUCATOR_PLUS_ANNUAL: 'plan_educator_yr',
    BILLING_PRODUCT_AI_MONTHLY: 'prod_ai_mo',
    BILLING_PRICE_AI_MONTHLY: 'plan_ai_mo',
    BILLING_PRODUCT_AI_BURST: 'prod_ai_burst',
    BILLING_PRICE_AI_BURST: 'plan_ai_burst',
    ...overrides,
  };
}

test('Cloudflare edge source files contain zero node:* runtime imports', () => {
  const dirsToScan = ['worker', 'functions'];
  for (const dir of dirsToScan) {
    const absDir = path.resolve(process.cwd(), dir);
    const walk = (current: string) => {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
          const content = fs.readFileSync(full, 'utf8');
          assert.equal(
            /from\s+['"]node:/.test(content),
            false,
            `${full} must not import Node built-in modules`,
          );
        }
      }
    };
    walk(absDir);
  }
});

test('Edge health, config, and Pages Functions adapter respond cleanly', async () => {
  const { db, raw } = createMockD1Database();
  try {
    const env = createBaseEnv(db);

    const healthRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/health'),
      env,
    );
    assert.equal(healthRes.status, 200);
    const healthText = await healthRes.text();
    assert.equal(healthText.includes('test_signing_secret'), false);
    assert.equal(healthText.includes('whsec_'), false);
    const healthJson = JSON.parse(healthText) as {
      ok: boolean;
      runtime: string;
      model: string;
      signingSecretConfigured: boolean;
      billingWebhookSecretConfigured: boolean;
      billingApiKeyConfigured: boolean;
      d1Configured: boolean;
    };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.runtime, 'cloudflare-edge');
    assert.equal(healthJson.model, 'gemini-4-hydrogen');
    assert.equal(healthJson.signingSecretConfigured, true);
    assert.equal(healthJson.billingWebhookSecretConfigured, true);
    assert.equal(healthJson.billingApiKeyConfigured, false);
    assert.equal(healthJson.d1Configured, true);

    const configRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/config'),
      env,
    );
    assert.equal(configRes.status, 200);
    const configJson = (await configRes.json()) as {
      ok: boolean;
      snapshot: { seller: { billingProvider: string }; sandboxReady: boolean };
    };
    assert.equal(configJson.ok, true);
    assert.equal(configJson.snapshot.seller.billingProvider, 'whop');
    assert.equal(configJson.snapshot.sandboxReady, true);

    const pagesRes = await pagesApiOnRequest({
      request: new Request('https://alphatomy.elysiumforge.solutions/api/ai/health'),
      env,
      params: { path: ['ai', 'health'] },
      waitUntil: () => {},
      next: async () => new Response('unused'),
    } as PagesFunctionContext);
    assert.equal(pagesRes.status, 200);
  } finally {
    raw.close();
  }
});

test('Production mode strictly enforces AI_QUOTA_SIGNING_SECRET and blocks sandbox simulator', async () => {
  const { db, raw } = createMockD1Database();
  try {
    const missingSecretEnv = createBaseEnv(db, {
      NODE_ENV: 'production',
      AI_QUOTA_SIGNING_SECRET: '',
    });
    const entRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/entitlements'),
      missingSecretEnv,
    );
    assert.equal(entRes.status, 503);
    const entJson = (await entRes.json()) as { code: string };
    assert.equal(entJson.code, 'SECRET_NOT_CONFIGURED');

    const prodEnv = createBaseEnv(db, { NODE_ENV: 'production' });
    const simRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/sandbox/simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-requested-with': 'Anatomy360',
        },
        body: JSON.stringify({ scenario: 'purchase_student_monthly' }),
      }),
      prodEnv,
    );
    assert.equal(simRes.status, 403);
    const simJson = (await simRes.json()) as { code: string };
    assert.equal(simJson.code, 'FORBIDDEN_IN_PRODUCTION');
  } finally {
    raw.close();
  }
});

test('Sandbox simulation persists upgrade, credit burst, cancellation, and refund in D1', async () => {
  const { db, raw } = createMockD1Database();
  try {
    const env = createBaseEnv(db);

    const initRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/entitlements'),
      env,
    );
    assert.equal(initRes.status, 200);
    const setCookie = initRes.headers.get('Set-Cookie') ?? '';
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /Secure/);
    assert.match(setCookie, /SameSite=None/);
    assert.match(setCookie, /Partitioned/);

    const initJson = (await initRes.json()) as {
      bearerToken: string;
      entitlement: {
        accountId: string;
        activePlanId: string;
        entitlements: { studentPlusFeatures: boolean };
      };
    };
    assert.ok(initJson.bearerToken.includes('.'));
    assert.equal(initJson.entitlement.activePlanId, 'free_explorer');
    assert.equal(initJson.entitlement.entitlements.studentPlusFeatures, false);

    // Upgrade to student_plus monthly
    const upgRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/sandbox/simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${initJson.bearerToken}`,
          'x-requested-with': 'Anatomy360',
        },
        body: JSON.stringify({ scenario: 'purchase_student_monthly' }),
      }),
      env,
    );
    assert.equal(upgRes.status, 200);
    const upgJson = (await upgRes.json()) as {
      entitlement: {
        activePlanId: string;
        hasActivePaidSubscription: boolean;
        entitlements: { studentPlusFeatures: boolean };
        aiQuota: { creditsRemaining: number };
      };
    };
    assert.equal(upgJson.entitlement.activePlanId, 'student_plus');
    assert.equal(upgJson.entitlement.hasActivePaidSubscription, true);
    assert.equal(upgJson.entitlement.entitlements.studentPlusFeatures, true);
    assert.equal(upgJson.entitlement.aiQuota.creditsRemaining, 262_000);

    // Add AI burst pack
    const burstRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/sandbox/simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${initJson.bearerToken}`,
          'x-requested-with': 'Anatomy360',
        },
        body: JSON.stringify({ scenario: 'purchase_ai_burst' }),
      }),
      env,
    );
    assert.equal(burstRes.status, 200);
    const burstJson = (await burstRes.json()) as {
      entitlement: { aiQuota: { creditsRemaining: number } };
    };
    assert.equal(burstJson.entitlement.aiQuota.creditsRemaining, 912_000);

    // Refund last transaction (AI burst) and confirm reversal
    const refundRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/sandbox/simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${initJson.bearerToken}`,
          'x-requested-with': 'Anatomy360',
        },
        body: JSON.stringify({ scenario: 'refund' }),
      }),
      env,
    );
    assert.equal(refundRes.status, 200);
    const refundJson = (await refundRes.json()) as {
      entitlement: {
        activePlanId: string;
        refundStatus: string;
        hasActivePaidSubscription: boolean;
      };
    };
    assert.equal(refundJson.entitlement.refundStatus, 'refunded');
    assert.equal(refundJson.entitlement.activePlanId, 'free_explorer');
    assert.equal(refundJson.entitlement.hasActivePaidSubscription, false);
  } finally {
    raw.close();
  }
});

test('Whop Standard Webhooks verify whsec_ & ws_ signatures, block replays, and grant D1 entitlements idempotently', async () => {
  const { db, raw } = createMockD1Database();
  try {
    const env = createBaseEnv(db, {
      BILLING_WEBHOOK_SECRET: 'ws_test_whop_secret_alpha_2026',
    });

    const entRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/entitlements'),
      env,
    );
    const { entitlement } = (await entRes.json()) as {
      entitlement: { accountId: string };
    };

    const webhookId = 'msg_whop_test_001';
    const tsSec = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({
      id: webhookId,
      type: 'payment.succeeded',
      created_at: new Date().toISOString(),
      data: {
        id: 'pay_whop_001',
        final_amount: 4.99,
        currency: 'usd',
        user: { id: 'user_whop_99' },
        membership: { id: 'mem_whop_99' },
        plan: { id: 'plan_student_mo' },
        product: { id: 'prod_student_plus' },
        metadata: { accountId: entitlement.accountId },
      },
    });

    // Reject missing signature
    const unauthRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/webhook/whop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      }),
      env,
    );
    assert.equal(unauthRes.status, 401);

    // Reject expired replay timestamp (>300s)
    const oldTs = tsSec - 600;
    const staleSig = await signWhopStandardWebhookEdge({
      webhookId,
      timestampSec: oldTs,
      rawBody: payload,
      secret: env.BILLING_WEBHOOK_SECRET!,
    });
    const staleRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/webhook/whop', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'webhook-id': webhookId,
          'webhook-timestamp': String(oldTs),
          'webhook-signature': staleSig,
        },
        body: payload,
      }),
      env,
    );
    assert.equal(staleRes.status, 401);

    // Accept valid Whop webhook
    const validSig = await signWhopStandardWebhookEdge({
      webhookId,
      timestampSec: tsSec,
      rawBody: payload,
      secret: env.BILLING_WEBHOOK_SECRET!,
    });
    const okRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/webhook/whop', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'webhook-id': webhookId,
          'webhook-timestamp': String(tsSec),
          'webhook-signature': validSig,
        },
        body: payload,
      }),
      env,
    );
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as { ok: boolean; code: string; accountId: string };
    assert.equal(okJson.ok, true);
    assert.equal(okJson.code, 'PROVISIONED');
    assert.equal(okJson.accountId, entitlement.accountId);

    // Duplicate delivery is idempotent
    const dupRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/webhook/whop', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'webhook-id': webhookId,
          'webhook-timestamp': String(tsSec),
          'webhook-signature': validSig,
        },
        body: payload,
      }),
      env,
    );
    assert.equal(dupRes.status, 200);
    const dupJson = (await dupRes.json()) as { code: string; alreadyProcessed: boolean };
    assert.equal(dupJson.code, 'ALREADY_PROCESSED');
    assert.equal(dupJson.alreadyProcessed, true);
  } finally {
    raw.close();
  }
});

test('AI Navigator enforces origin check, meters Gemini REST calls in D1, and settles AI webhooks', async () => {
  const { db, raw } = createMockD1Database();
  const originalFetch = globalThis.fetch;
  try {
    const env = createBaseEnv(db, {
      GEMINI_API_KEY: 'test_gemini_placeholder_key',
      AI_BILLING_WEBHOOK_SECRET: 'ai_webhook_test_secret_123',
    });

    // Reject state-changing POST without origin or custom header
    const csrfRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/navigate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Show the heart' }),
      }),
      env,
    );
    assert.equal(csrfRes.status, 403);
    const csrfJson = (await csrfRes.json()) as { code: string };
    assert.equal(csrfJson.code, 'FORBIDDEN_ORIGIN');

    const aiEntRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/entitlement'),
      env,
    );
    assert.equal(aiEntRes.status, 200);
    const aiEntJson = (await aiEntRes.json()) as {
      bearerToken: string;
      account: { accountId: string; creditsRemaining: number };
    };
    assert.equal(aiEntJson.account.creditsRemaining, 12_000);

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      reply: 'Focusing on the heart in 3D.',
                      studyTip: 'Notice the four chambers.',
                      followUpSuggestions: ['Show coronary arteries'],
                      actions: [{ type: 'focus_structure', query: 'Heart', isolate: true }],
                    }),
                  },
                ],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 400,
            candidatesTokenCount: 150,
            totalTokenCount: 550,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;

    const navRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/navigate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aiEntJson.bearerToken}`,
          Origin: 'https://alphatomy.elysiumforge.solutions',
        },
        body: JSON.stringify({
          prompt: 'Focus on the heart',
          context: { anatomySex: 'male', visibleSystems: ['cardiovascular'] },
        }),
      }),
      env,
    );
    assert.equal(navRes.status, 200);
    const navJson = (await navRes.json()) as {
      ok: boolean;
      usage: { creditsCharged: number };
      account: { creditsRemaining: number; queriesUsed: number };
    };
    assert.equal(navJson.ok, true);
    assert.equal(navJson.usage.creditsCharged, 1000);
    assert.equal(navJson.account.creditsRemaining, 11_000);
    assert.equal(navJson.account.queriesUsed, 1);

    // Top up AI quota via signed /api/ai/billing/webhook
    const aiPayBody = JSON.stringify({
      provider: 'whop',
      providerEventId: 'evt_ai_topup_001',
      accountId: aiEntJson.account.accountId,
      planId: 'student_monthly',
      status: 'paid',
      amountUsdCents: 499,
      paidAt: Date.now(),
    });
    const aiSig = await hmacSha256Hex(env.AI_BILLING_WEBHOOK_SECRET!, aiPayBody);
    const aiWhRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/billing/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-a360-webhook-signature': `sha256=${aiSig}`,
        },
        body: aiPayBody,
      }),
      env,
    );
    assert.equal(aiWhRes.status, 200);
    const aiWhJson = (await aiWhRes.json()) as {
      ok: boolean;
      provisioned: boolean;
      account: { creditsRemaining: number };
    };
    assert.equal(aiWhJson.ok, true);
    assert.equal(aiWhJson.provisioned, true);
    assert.equal(aiWhJson.account.creditsRemaining, 261_000);
  } finally {
    globalThis.fetch = originalFetch;
    raw.close();
  }
});

test('AI Lecture Director enforces origin guard, key safety, and settles D1 credits', async () => {
  const { db, raw } = createMockD1Database();
  const originalFetch = globalThis.fetch;
  try {
    const envNoKey = createBaseEnv(db, { GEMINI_API_KEY: '' });
    const entRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/entitlement'),
      envNoKey,
    );
    const entJson = (await entRes.json()) as {
      bearerToken: string;
      account: { creditsRemaining: number };
    };
    assert.equal(entJson.account.creditsRemaining, 12_000);

    // 1. CSRF check blocks missing Origin / X-Requested-With
    const csrfRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/direct-presentation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: 'Coronary artery supply' }),
      }),
      envNoKey,
    );
    assert.equal(csrfRes.status, 403);

    // 2. Short topic returns 400
    const badRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/direct-presentation', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${entJson.bearerToken}`,
          Origin: 'https://alphatomy.elysiumforge.solutions',
        },
        body: JSON.stringify({ topic: 'ab' }),
      }),
      envNoKey,
    );
    assert.equal(badRes.status, 400);

    // 3. Missing key fails cleanly (503) without deducting credits
    const missingKeyRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/direct-presentation', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${entJson.bearerToken}`,
          Origin: 'https://alphatomy.elysiumforge.solutions',
        },
        body: JSON.stringify({ topic: 'Coronary artery supply', stepCount: 3 }),
      }),
      envNoKey,
    );
    assert.equal(missingKeyRes.status, 503);

    // 4. Configured Gemini key executes turn and settles D1 credits
    const envWithKey = createBaseEnv(db, {
      GEMINI_API_KEY: 'test_gemini_director_key',
    });
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      title: 'Coronary Artery Territory',
                      category: 'pathophysiology',
                      region: 'Thorax',
                      summary: '3D walkthrough of left coronary perfusion.',
                      recommendedSex: 'male',
                      steps: [
                        {
                          title: 'Thoracic Overview',
                          durationSec: 8,
                          captionText: 'Anterior view of thoracic viscera.',
                          narrationText: 'Begin by locating the heart inside the mediastinum.',
                          cameraView: 'front',
                          visibleSystems: ['cardiovascular'],
                          selectedStructureQueries: ['Heart'],
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 600,
            candidatesTokenCount: 250,
            totalTokenCount: 850,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;

    const dirRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/direct-presentation', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${entJson.bearerToken}`,
          Origin: 'https://alphatomy.elysiumforge.solutions',
        },
        body: JSON.stringify({
          topic: 'Coronary Artery Territory',
          stepCount: 3,
          anatomySex: 'male',
        }),
      }),
      envWithKey,
    );
    assert.equal(dirRes.status, 200);
    const dirJson = (await dirRes.json()) as {
      ok: boolean;
      draft: { title: string; steps: unknown[] };
      usage: { creditsCharged: number };
      account: { creditsRemaining: number; queriesUsed: number };
    };
    assert.equal(dirJson.ok, true);
    assert.equal(dirJson.draft.title, 'Coronary Artery Territory');
    assert.ok(dirJson.usage.creditsCharged >= 1200);
    assert.equal(dirJson.account.creditsRemaining, 12_000 - dirJson.usage.creditsCharged);
    assert.equal(dirJson.account.queriesUsed, 1);
  } finally {
    globalThis.fetch = originalFetch;
    raw.close();
  }
});

test('Worker entrypoint transparently decompresses /models/*.bin from .bin.gz static assets', async () => {
  const { db, raw } = createMockD1Database();
  try {
    const rawMeshBytes = new Uint8Array([10, 20, 30, 40, 50, 60]);
    const gzBytes = gzipSync(rawMeshBytes);

    const env = createBaseEnv(db, {
      ASSETS: {
        async fetch(input) {
          const reqUrl = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
          if (reqUrl.pathname === '/models/sample-part.bin.gz') {
            return new Response(gzBytes, {
              status: 200,
              headers: { 'Content-Type': 'application/gzip' },
            });
          }
          return new Response('Not Found', { status: 404 });
        },
      },
    });

    const res = await workerEntry.fetch(
      new Request('https://alphatomy.elysiumforge.solutions/models/sample-part.bin'),
      env,
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Content-Type'), 'application/octet-stream');
    const returned = new Uint8Array(await res.arrayBuffer());
    assert.deepEqual(Array.from(returned), Array.from(rawMeshBytes));
  } finally {
    raw.close();
  }
});

test('Worker entrypoint evaluates without calling crypto.getRandomValues or Math.random in global scope', async () => {
  const originalGetRandomValues = globalThis.crypto.getRandomValues.bind(globalThis.crypto);
  const originalMathRandom = Math.random;
  let globalRandomCalls = 0;

  Object.defineProperty(globalThis.crypto, 'getRandomValues', {
    configurable: true,
    value: () => {
      globalRandomCalls += 1;
      throw new Error('Disallowed operation called within global scope: crypto.getRandomValues');
    },
  });
  Math.random = () => {
    globalRandomCalls += 1;
    throw new Error('Disallowed operation called within global scope: Math.random');
  };

  try {
    const freshApp = await import(`./app.ts?globalScopeGuard=${Date.now()}`);
    assert.equal(typeof freshApp.handleEdgeRequest, 'function');
    assert.equal(globalRandomCalls, 0);
  } finally {
    Object.defineProperty(globalThis.crypto, 'getRandomValues', {
      configurable: true,
      value: originalGetRandomValues,
    });
    Math.random = originalMathRandom;
  }
});

test('Sandbox mode lazily creates and reuses ephemeral signing secret across requests', async () => {
  const { db, raw } = createMockD1Database();
  try {
    const sandboxEnv = createBaseEnv(db, {
      NODE_ENV: 'test',
      AI_QUOTA_SIGNING_SECRET: '',
    });
    const res1 = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/entitlement'),
      sandboxEnv,
    );
    assert.equal(res1.status, 200);
    const body1 = (await res1.json()) as { bearerToken: string; account: { accountId: string } };
    assert.ok(body1.bearerToken.includes('.'));

    const res2 = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/entitlement', {
        headers: { Authorization: `Bearer ${body1.bearerToken}` },
      }),
      sandboxEnv,
    );
    assert.equal(res2.status, 200);
    const body2 = (await res2.json()) as { account: { accountId: string } };
    assert.equal(body2.account.accountId, body1.account.accountId);
  } finally {
    raw.close();
  }
});

test('Teacher 20-30% referral program handles enrollment, resolution, self-referral guard, 20% credit, and refund reversal', async () => {
  const { db, raw } = createMockD1Database();
  try {
    const env = createBaseEnv(db);

    // 1. Partner A enrolls with a custom code
    const enrollRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/referrals/enroll', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Anatomy360',
        },
        body: JSON.stringify({
          displayName: 'Dr. Ananya Rao',
          institutionName: 'St. Jude Medical College',
          referralCode: 'DR_RAO_2026',
        }),
      }),
      env,
    );
    assert.equal(enrollRes.status, 200);
    const enrollJson = (await enrollRes.json()) as {
      ok: boolean;
      bearerToken: string;
      summary: {
        enrolled: boolean;
        profile: { referralCode: string; affiliateId: string };
        tier: { ratePercent: number; rateBps: number };
        stats: { netPaidReferrals: number; pendingPayoutCents: number };
      };
    };
    assert.equal(enrollJson.ok, true);
    assert.equal(enrollJson.summary.enrolled, true);
    assert.equal(enrollJson.summary.profile.referralCode, 'DR_RAO_2026');
    assert.equal(enrollJson.summary.tier.ratePercent, 20);
    assert.equal(enrollJson.summary.tier.rateBps, 2000);

    const partnerBearer = enrollJson.bearerToken;

    // 2. Different user (Buyer B) tries to claim the same code -> 409 CODE_TAKEN
    const conflictRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/referrals/enroll', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Anatomy360',
        },
        body: JSON.stringify({
          displayName: 'Another Lecturer',
          referralCode: 'DR_RAO_2026',
        }),
      }),
      env,
    );
    assert.equal(conflictRes.status, 409);

    // 3. Public code resolution exposes no PII
    const resolveRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/referrals/resolve?code=dr_rao_2026'),
      env,
    );
    assert.equal(resolveRes.status, 200);
    const resolveJson = (await resolveRes.json()) as {
      ok: boolean;
      referral: { referralCode: string; displayName: string; commissionRatePercent: number };
    };
    assert.equal(resolveJson.ok, true);
    assert.equal(resolveJson.referral.referralCode, 'DR_RAO_2026');
    assert.equal(resolveJson.referral.displayName, 'Dr. Ananya Rao');
    assert.equal(resolveJson.referral.commissionRatePercent, 20);
    assert.equal('payoutEmail' in resolveJson.referral, false);
    assert.equal('accountId' in resolveJson.referral, false);

    // 4. Partner A self-referral sandbox purchase does NOT accrue commission
    const selfBuyRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/sandbox/simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Anatomy360',
          Authorization: `Bearer ${partnerBearer}`,
        },
        body: JSON.stringify({
          scenario: 'purchase_student_monthly',
          referralCode: 'DR_RAO_2026',
        }),
      }),
      env,
    );
    assert.equal(selfBuyRes.status, 200);

    const afterSelfRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/referrals/me', {
        headers: { Authorization: `Bearer ${partnerBearer}` },
      }),
      env,
    );
    const afterSelfJson = (await afterSelfRes.json()) as {
      summary: { stats: { netPaidReferrals: number; pendingPayoutCents: number } };
    };
    assert.equal(afterSelfJson.summary.stats.netPaidReferrals, 0);
    assert.equal(afterSelfJson.summary.stats.pendingPayoutCents, 0);

    // 5. Independent Buyer B purchases Educator Annual ($79.99) via Partner A's code -> $16.00 (20%) pending
    const buyerBuyRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/sandbox/simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Anatomy360',
        },
        body: JSON.stringify({
          scenario: 'purchase_educator_annual',
          referralCode: 'DR_RAO_2026',
        }),
      }),
      env,
    );
    assert.equal(buyerBuyRes.status, 200);
    const buyerBuyJson = (await buyerBuyRes.json()) as { bearerToken: string };

    const partnerAfterBuyRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/referrals/me', {
        headers: { Authorization: `Bearer ${partnerBearer}` },
      }),
      env,
    );
    const partnerAfterBuyJson = (await partnerAfterBuyRes.json()) as {
      summary: {
        stats: { netPaidReferrals: number; pendingPayoutCents: number; reversedCents: number };
        entries: Array<{
          commissionBasisCents: number;
          commissionRateBps: number;
          amountPayableCents: number;
          settlementStatus: string;
        }>;
      };
    };
    assert.equal(partnerAfterBuyJson.summary.stats.netPaidReferrals, 1);
    assert.equal(partnerAfterBuyJson.summary.stats.pendingPayoutCents, 1600);
    assert.equal(partnerAfterBuyJson.summary.entries.length, 1);
    assert.equal(partnerAfterBuyJson.summary.entries[0].commissionBasisCents, 7999);
    assert.equal(partnerAfterBuyJson.summary.entries[0].commissionRateBps, 2000);
    assert.equal(partnerAfterBuyJson.summary.entries[0].amountPayableCents, 1600);
    assert.equal(partnerAfterBuyJson.summary.entries[0].settlementStatus, 'pending_payout');

    // 6. Buyer B refunds -> Partner A's commission reverses automatically ($0 payable)
    const refundRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/sandbox/simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Anatomy360',
          Authorization: `Bearer ${buyerBuyJson.bearerToken}`,
        },
        body: JSON.stringify({ scenario: 'refund' }),
      }),
      env,
    );
    assert.equal(refundRes.status, 200);

    const partnerAfterRefundRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/referrals/me', {
        headers: { Authorization: `Bearer ${partnerBearer}` },
      }),
      env,
    );
    const partnerAfterRefundJson = (await partnerAfterRefundRes.json()) as {
      summary: {
        stats: {
          netPaidReferrals: number;
          reversedReferrals: number;
          pendingPayoutCents: number;
          reversedCents: number;
        };
        entries: Array<{ amountPayableCents: number; settlementStatus: string }>;
      };
    };
    assert.equal(partnerAfterRefundJson.summary.stats.netPaidReferrals, 0);
    assert.equal(partnerAfterRefundJson.summary.stats.reversedReferrals, 1);
    assert.equal(partnerAfterRefundJson.summary.stats.pendingPayoutCents, 0);
    assert.equal(partnerAfterRefundJson.summary.stats.reversedCents, 1600);
    assert.equal(partnerAfterRefundJson.summary.entries[0].settlementStatus, 'reversed');
    assert.equal(partnerAfterRefundJson.summary.entries[0].amountPayableCents, 0);
  } finally {
    raw.close();
  }
});

test('Unified AI + Billing quota ledger stays synchronized across /api/billing/* and /api/ai/* endpoints', async () => {
  const { db, raw } = createMockD1Database();
  const originalFetch = globalThis.fetch;
  try {
    const env = createBaseEnv(db, {
      GEMINI_API_KEY: 'test_gemini_unified_key',
    });

    // 1. Start session on /api/billing/entitlements
    const billRes1 = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/entitlements'),
      env,
    );
    assert.equal(billRes1.status, 200);
    const billJson1 = (await billRes1.json()) as {
      bearerToken: string;
      entitlement: { accountId: string; aiQuota: { creditsRemaining: number } };
    };
    assert.equal(billJson1.entitlement.aiQuota.creditsRemaining, 12_000);

    // 2. Sandbox purchase on /api/billing/sandbox/simulate unlocks +250,000 credits
    const simRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/sandbox/simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Anatomy360',
          Authorization: `Bearer ${billJson1.bearerToken}`,
        },
        body: JSON.stringify({ scenario: 'purchase_student_monthly' }),
      }),
      env,
    );
    assert.equal(simRes.status, 200);

    // 3. /api/ai/entitlement sees the exact same account + 262,000 credits
    const aiEntRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/entitlement', {
        headers: { Authorization: `Bearer ${billJson1.bearerToken}` },
      }),
      env,
    );
    assert.equal(aiEntRes.status, 200);
    const aiEntJson = (await aiEntRes.json()) as {
      account: { accountId: string; creditsRemaining: number };
    };
    assert.equal(aiEntJson.account.accountId, billJson1.entitlement.accountId);
    assert.equal(aiEntJson.account.creditsRemaining, 262_000);

    // 4. Spend credits via /api/ai/navigate -> reflected immediately on /api/billing/entitlements
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      reply: 'Showing heart chambers.',
                      actions: [{ type: 'focus_structure', query: 'Heart', isolate: true }],
                      followUpSuggestions: [],
                    }),
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 120, totalTokenCount: 520 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;

    const navRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/ai/navigate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Anatomy360',
          Authorization: `Bearer ${billJson1.bearerToken}`,
        },
        body: JSON.stringify({ prompt: 'Show heart', context: { anatomySex: 'male', visibleSystems: ['cardiovascular'] } }),
      }),
      env,
    );
    assert.equal(navRes.status, 200);
    const navJson = (await navRes.json()) as { usage: { creditsCharged: number } };

    const billRes2 = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/entitlements', {
        headers: { Authorization: `Bearer ${billJson1.bearerToken}` },
      }),
      env,
    );
    const billJson2 = (await billRes2.json()) as {
      entitlement: { aiQuota: { creditsRemaining: number; queriesUsed: number } };
    };
    assert.equal(
      billJson2.entitlement.aiQuota.creditsRemaining,
      262_000 - navJson.usage.creditsCharged,
    );
    assert.equal(billJson2.entitlement.aiQuota.queriesUsed, 1);
  } finally {
    globalThis.fetch = originalFetch;
    raw.close();
  }
});

test('Whop webhook attributes accountId & teacher referralCode nested inside data.membership.metadata', async () => {
  const { db, raw } = createMockD1Database();
  try {
    const env = createBaseEnv(db, {
      BILLING_WEBHOOK_SECRET: 'ws_test_whop_nested_meta_secret_001',
    });

    // Enroll teacher partner
    const enrollRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/referrals/enroll', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Anatomy360',
        },
        body: JSON.stringify({
          displayName: 'Prof. Kabir Sen',
          referralCode: 'KABIR_LAB',
        }),
      }),
      env,
    );
    const enrollJson = (await enrollRes.json()) as { bearerToken: string };

    // Create independent student account
    const studentRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/entitlements'),
      env,
    );
    const studentJson = (await studentRes.json()) as { entitlement: { accountId: string } };

    // Send Whop payment.succeeded with top-level metadata={} and nested membership.metadata
    const webhookId = 'msg_whop_nested_001';
    const tsSec = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({
      id: webhookId,
      type: 'payment.succeeded',
      created_at: new Date().toISOString(),
      data: {
        id: 'pay_whop_nested_001',
        final_amount: 9.99,
        currency: 'usd',
        user: { id: 'user_whop_nested_1' },
        membership: {
          id: 'mem_whop_nested_1',
          metadata: {
            accountId: studentJson.entitlement.accountId,
            referralCode: 'KABIR_LAB',
          },
        },
        plan: { id: 'plan_educator_mo' },
        product: { id: 'prod_educator_plus' },
        metadata: {},
      },
    });
    const sig = await signWhopStandardWebhookEdge({
      webhookId,
      timestampSec: tsSec,
      rawBody: payload,
      secret: env.BILLING_WEBHOOK_SECRET!,
    });
    const whRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/billing/webhook/whop', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'webhook-id': webhookId,
          'webhook-timestamp': String(tsSec),
          'webhook-signature': sig,
        },
        body: payload,
      }),
      env,
    );
    assert.equal(whRes.status, 200);
    const whJson = (await whRes.json()) as { ok: boolean; code: string; accountId: string };
    assert.equal(whJson.ok, true);
    assert.equal(whJson.code, 'PROVISIONED');
    assert.equal(whJson.accountId, studentJson.entitlement.accountId);

    // Verify partner received 20% commission ($2.00 on $9.99 -> 200 cents)
    const partnerRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/referrals/me', {
        headers: { Authorization: `Bearer ${enrollJson.bearerToken}` },
      }),
      env,
    );
    const partnerJson = (await partnerRes.json()) as {
      summary: { stats: { netPaidReferrals: number; pendingPayoutCents: number } };
    };
    assert.equal(partnerJson.summary.stats.netPaidReferrals, 1);
    assert.equal(partnerJson.summary.stats.pendingPayoutCents, 200);
  } finally {
    raw.close();
  }
});

test('Acquisition enquiry endpoints enforce security controls, persist cleanly in D1, and rate limit IP bursts', async () => {
  const { db, raw } = createMockD1Database();
  try {
    const env = createBaseEnv(db, {
      ACQUISITION_CONTACT_EMAIL: 'deals@alphatomy.example',
    });

    // 1. Public config exposes open-to-offers status without leaking secrets
    const cfgRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/acquisition/config'),
      env,
    );
    assert.equal(cfgRes.status, 200);
    const cfgJson = (await cfgRes.json()) as {
      ok: boolean;
      status: string;
      statusLabel: string;
      enquiryBackendReady: boolean;
      contactEmail: string | null;
    };
    assert.equal(cfgJson.ok, true);
    assert.equal(cfgJson.status, 'open_to_offers');
    assert.equal(cfgJson.statusLabel, 'Open to Acquisition Offers');
    assert.equal(cfgJson.enquiryBackendReady, true);
    assert.equal(cfgJson.contactEmail, 'deals@alphatomy.example');

    // 2. Worker wrapper adds baseline hardening headers
    const wrappedRes = await workerEntry.fetch(
      new Request('https://alphatomy.elysiumforge.solutions/api/acquisition/config'),
      env,
    );
    assert.equal(wrappedRes.status, 200);
    assert.equal(wrappedRes.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(wrappedRes.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');

    // 3. GET /api/acquisition/enquiries must remain closed (404) so PII cannot be enumerated publicly
    const listRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/acquisition/enquiries'),
      env,
    );
    assert.equal(listRes.status, 404);

    // 4. Reject missing Origin / custom header
    const csrfRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/acquisition/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.10' },
        body: JSON.stringify({
          name: 'Buyer One',
          email: 'buyer1@firm.com',
          message: 'Interested in full codebase acquisition.',
        }),
      }),
      env,
    );
    assert.equal(csrfRes.status, 403);

    // 5. Reject honeypot traps cleanly
    const spamRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/acquisition/enquiries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://alphatomy.elysiumforge.solutions',
          'cf-connecting-ip': '198.51.100.11',
        },
        body: JSON.stringify({
          name: 'Spam Bot',
          email: 'spam@firm.com',
          message: 'Interested in buying everything right now.',
          companyWebsite: 'https://spam-link.invalid',
        }),
      }),
      env,
    );
    assert.equal(spamRes.status, 400);
    const spamJson = (await spamRes.json()) as { code: string };
    assert.equal(spamJson.code, 'HONEYPOT_TRIGGERED');

    // 6. Valid enquiry with SQL quotes persists safely to D1 and returns ACQ- reference code
    const okRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/acquisition/enquiries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://alphatomy.elysiumforge.solutions',
          'cf-connecting-ip': '198.51.100.12',
        },
        body: JSON.stringify({
          name: "Dr. Sarah O'Neil",
          email: 'sarah@medlearn.org',
          organization: "St. Jude's Anatomy Dept",
          interestType: 'full_acquisition',
          offerOrBudget: 'Flexible — request diligence call',
          message: "Reviewing Alphatomy's WebGL asset pipeline and curriculum data pack for acquisition.",
        }),
      }),
      env,
    );
    assert.equal(okRes.status, 201);
    const okJson = (await okRes.json()) as {
      ok: boolean;
      enquiryId: string;
      referenceCode: string;
      status: string;
    };
    assert.equal(okJson.ok, true);
    assert.match(okJson.referenceCode, /^ACQ-[A-Z0-9]{6}$/);
    assert.equal(okJson.status, 'received');

    const storedRow = raw
      .prepare('SELECT id, reference_code, name, email, organization FROM acquisition_enquiries WHERE id = ?')
      .get(okJson.enquiryId) as { id: string; reference_code: string; name: string; email: string; organization: string } | undefined;
    assert.ok(storedRow);
    assert.equal(storedRow.reference_code, okJson.referenceCode);
    assert.equal(storedRow.name, "Dr. Sarah O'Neil");
    assert.equal(storedRow.email, 'sarah@medlearn.org');
    assert.equal(storedRow.organization, "St. Jude's Anatomy Dept");

    // 7. Rate limit enforces 5 submissions per IP window and returns 429 on 6th attempt
    const burstIp = '198.51.100.77';
    for (let i = 0; i < 5; i++) {
      const r = await handleEdgeRequest(
        new Request('https://alphatomy.elysiumforge.solutions/api/acquisition/enquiries', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'Anatomy360',
            'cf-connecting-ip': burstIp,
          },
          body: JSON.stringify({
            name: `Burst Buyer ${i}`,
            email: `buyer${i}@example.org`,
            message: 'Checking rate limit thresholds for security diligence.',
          }),
        }),
        env,
      );
      assert.equal(r.status, 201);
    }

    const blockedRes = await handleEdgeRequest(
      new Request('https://alphatomy.elysiumforge.solutions/api/acquisition/enquiries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Anatomy360',
          'cf-connecting-ip': burstIp,
        },
        body: JSON.stringify({
          name: 'Burst Buyer 6',
          email: 'buyer6@example.org',
          message: 'Should be rejected by sliding-window IP rate limit.',
        }),
      }),
      env,
    );
    assert.equal(blockedRes.status, 429);
    const blockedJson = (await blockedRes.json()) as { code: string };
    assert.equal(blockedJson.code, 'ENQUIRY_RATE_LIMITED');
  } finally {
    raw.close();
  }
});



