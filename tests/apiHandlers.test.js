import test from 'node:test';
import assert from 'node:assert/strict';
import cronHandler from '../api/cron.js';
import aliasesHandler from '../api/aliases.js';
import paymentsHandler, {
  deduplicateBySourceHash,
  getMonthDateRange,
  sanitizePostgrestSearch,
} from '../api/payments.js';
import { saveLocationsToSupabase } from '../lib/jcbLocations.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
  return res;
}

test('cron handler enforces method whitelist, configured CRON_SECRET, and exact Bearer match', async () => {
  const prevSecret = process.env.CRON_SECRET;

  try {
    const methodRes = createMockRes();
    await cronHandler({ method: 'DELETE', headers: {} }, methodRes);
    assert.equal(methodRes.statusCode, 405);

    delete process.env.CRON_SECRET;
    const missingSecretRes = createMockRes();
    await cronHandler({ method: 'GET', headers: { authorization: 'Bearer test' } }, missingSecretRes);
    assert.equal(missingSecretRes.statusCode, 500);
    assert.match(missingSecretRes.body.error, /CRON_SECRET/);

    process.env.CRON_SECRET = 'super-secret-value';
    const badTokenRes = createMockRes();
    await cronHandler({ method: 'POST', headers: { authorization: 'Bearer wrong' } }, badTokenRes);
    assert.equal(badTokenRes.statusCode, 401);
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
  }
});

test('aliases and payments handlers reject unauthenticated requests without network calls', async () => {
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.VITE_SUPABASE_ANON_KEY;
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.VITE_SUPABASE_ANON_KEY = 'anon-key';

  try {
    const aliasRes = createMockRes();
    await aliasesHandler({ method: 'GET', headers: {} }, aliasRes);
    assert.equal(aliasRes.statusCode, 401);

    const payRes = createMockRes();
    await paymentsHandler({ method: 'GET', headers: {}, query: {} }, payRes);
    assert.equal(payRes.statusCode, 401);
  } finally {
    if (prevUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.VITE_SUPABASE_ANON_KEY;
    else process.env.VITE_SUPABASE_ANON_KEY = prevKey;
  }
});

test('payments and aliases handlers validate malformed payloads after auth', async () => {
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.VITE_SUPABASE_ANON_KEY;
  const originalFetch = globalThis.fetch;

  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.VITE_SUPABASE_ANON_KEY = 'anon-key';
  globalThis.fetch = async (url) => {
    if (String(url).includes('/auth/v1/user')) {
      return new Response(JSON.stringify({ id: 'u1', email: 'owner@example.com' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error(`Unexpected fetch to ${url}`);
  };

  try {
    const badAliasRes = createMockRes();
    await aliasesHandler(
      { method: 'POST', headers: { authorization: 'Bearer valid-jwt' }, body: { aliases: ['bad'] } },
      badAliasRes
    );
    assert.equal(badAliasRes.statusCode, 400);

    const badPutRes = createMockRes();
    await paymentsHandler(
      {
        method: 'PUT',
        headers: { authorization: 'Bearer valid-jwt' },
        body: { id: 12, amount: 'not-a-number' },
      },
      badPutRes
    );
    assert.equal(badPutRes.statusCode, 400);
    assert.equal(badPutRes.body.error, 'Invalid numeric amount');

    const badPostRes = createMockRes();
    await paymentsHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer valid-jwt' },
        body: { transactions: 'not-an-array' },
      },
      badPostRes
    );
    assert.equal(badPostRes.statusCode, 400);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.VITE_SUPABASE_ANON_KEY;
    else process.env.VITE_SUPABASE_ANON_KEY = prevKey;
  }
});

test('payments helper functions sanitize PostgREST filters, compute month boundaries, and dedupe hashes', () => {
  assert.equal(sanitizePostgrestSearch('foo,bar.ilike.%_baz()'), 'foo bar ilike \\%\\_baz');
  assert.deepEqual(getMonthDateRange('2024-02'), { start: '2024-02-01', end: '2024-02-29' });
  assert.deepEqual(getMonthDateRange('2026-04'), { start: '2026-04-01', end: '2026-04-30' });
  assert.equal(getMonthDateRange('2026-13'), null);

  const deduped = deduplicateBySourceHash([
    { source_hash: 'h1', amount: -100 },
    { source_hash: 'h1', amount: -100 },
    { source_hash: 'h2', amount: 250 },
    { amount: 999 },
  ]);
  assert.equal(deduped.length, 2);
  assert.deepEqual(
    deduped.map((d) => d.source_hash),
    ['h1', 'h2']
  );
});

test('saveLocationsToSupabase converts IST to UTC, skips malformed coords, and throws on active_dates error', async () => {
  const upsertedTables = [];
  const mockSupabase = {
    from(table) {
      return {
        async upsert(rows) {
          upsertedTables.push({ table, rows });
          if (table === 'active_dates') {
            return { error: { message: 'active_dates failure' } };
          }
          return { error: null };
        },
      };
    },
  };

  await assert.rejects(
    () =>
      saveLocationsToSupabase({
        supabase: mockSupabase,
        serialNumber: 'JCB001',
        dateString: '2026-12-05',
        data: [
          { transactionTime: '2026-12-05 10:00:00', latitude: '25.5', longitude: '82.5', parameterName: 'IGNITION ON' },
          { transactionTime: '2026-12-05 10:05:00', latitude: 'NaN', longitude: '82.5', parameterName: 'BAD' },
        ],
      }),
    /Failed to record active date: active_dates failure/
  );

  assert.equal(upsertedTables[0].table, 'machine_locations');
  assert.equal(upsertedTables[0].rows.length, 1);
  assert.equal(upsertedTables[0].rows[0].timestamp, '2026-12-05T04:30:00.000Z');
});
