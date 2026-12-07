import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchJcbJson } from '../lib/jcbFetch.js';

test('fetchJcbJson retries transient 503 responses and parses JSON on recovery', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) {
      return new Response('Service Unavailable', { status: 503, statusText: 'Service Unavailable' });
    }
    return new Response(JSON.stringify({ ok: true, count: 3 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const data = await fetchJcbJson('https://example.invalid/jcb', { method: 'POST' }, { retries: 1 });
    assert.equal(calls, 2);
    assert.deepEqual(data, { ok: true, count: 3 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchJcbJson does not retry 401 unauthorized responses', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = async () => {
    calls += 1;
    return new Response('Unauthorized', { status: 401, statusText: 'Unauthorized' });
  };

  try {
    await assert.rejects(
      () => fetchJcbJson('https://example.invalid/jcb', {}, { retries: 2, label: 'Insights API' }),
      /Insights API Error: 401 Unauthorized/
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchJcbJson aborts slow requests after timeoutMs', async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (_url, { signal }) =>
    new Promise((_, reject) => {
      signal.addEventListener('abort', () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });

  try {
    await assert.rejects(
      () => fetchJcbJson('https://example.invalid/slow', {}, { timeoutMs: 25, retries: 0, label: 'Slow API' }),
      /Aborted|timed out/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchJcbJson surfaces clear error on HTML/non-JSON payloads', async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async () =>
    new Response('<html><body>502 Bad Gateway</body></html>', { status: 200 });

  try {
    await assert.rejects(
      () => fetchJcbJson('https://example.invalid/html', {}, { retries: 0, label: 'Util API' }),
      /Util API returned non-JSON response: <html><body>502 Bad Gateway/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
