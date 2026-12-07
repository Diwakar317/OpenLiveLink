const sessionCache = new Map();

export function getCachedValue(key) {
  return sessionCache.get(key);
}

export function setCachedValue(key, value) {
  sessionCache.set(key, value);
}

export function deleteCachedValue(key) {
  sessionCache.delete(key);
}

export function clearSessionCaches() {
  sessionCache.clear();
}

export async function fetchAllPaginated(buildRangeQuery, pageSize = 1000) {
  const rows = [];
  let offset = 0;

  while (true) {
    const { data, error } = await buildRangeQuery(offset, offset + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    offset += pageSize;
  }

  return rows;
}

export async function parseJsonResponse(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text.slice(0, 160).trim() };
  }
}
