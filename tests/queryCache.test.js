import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearSessionCaches,
  deleteCachedValue,
  fetchAllPaginated,
  getCachedValue,
  parseJsonResponse,
  setCachedValue,
} from '../src/utils/queryCache.js';

test('fetchAllPaginated fetches all pages until a partial page ends pagination', async () => {
  const calls = [];
  const rows = await fetchAllPaginated(async (from, to) => {
    calls.push([from, to]);
    if (from === 0) return { data: [{ id: 1 }, { id: 2 }], error: null };
    if (from === 2) return { data: [{ id: 3 }], error: null };
    return { data: [], error: null };
  }, 2);

  assert.deepEqual(calls, [
    [0, 1],
    [2, 3],
  ]);
  assert.deepEqual(rows, [{ id: 1 }, { id: 2 }, { id: 3 }]);
});

test('fetchAllPaginated propagates Supabase query errors', async () => {
  await assert.rejects(
    () => fetchAllPaginated(async () => ({ data: null, error: new Error('DB timeout') }), 10),
    /DB timeout/
  );
});

test('parseJsonResponse parses valid JSON and falls back cleanly on HTML/empty bodies', async () => {
  const jsonRes = new Response(JSON.stringify({ success: true, count: 4 }), { status: 200 });
  assert.deepEqual(await parseJsonResponse(jsonRes), { success: true, count: 4 });

  const htmlRes = new Response('  <html><body>Gateway Timeout</body></html>  ', { status: 504 });
  assert.deepEqual(await parseJsonResponse(htmlRes), {
    message: '<html><body>Gateway Timeout</body></html>',
  });

  const emptyRes = new Response(null, { status: 204 });
  assert.equal(await parseJsonResponse(emptyRes), null);
});

test('sessionCache helpers store, delete, and clear entries', () => {
  clearSessionCaches();
  setCachedValue('k1', [1, 2]);
  assert.deepEqual(getCachedValue('k1'), [1, 2]);
  deleteCachedValue('k1');
  assert.equal(getCachedValue('k1'), undefined);
  setCachedValue('k2', 'val');
  clearSessionCaches();
  assert.equal(getCachedValue('k2'), undefined);
});
