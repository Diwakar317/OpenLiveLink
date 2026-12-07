const RETRYABLE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

export async function fetchJcbJson(
  url,
  options = {},
  { timeoutMs = 12000, retries = 2, label = 'JCB API', emptyTextError } = {}
) {
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });

      if (!response.ok) {
        const err = new Error(`${label} Error: ${response.status} ${response.statusText}`);
        err.status = response.status;
        if (attempt < retries && RETRYABLE_STATUSES.has(response.status)) {
          lastError = err;
          await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
          continue;
        }
        throw err;
      }

      const rawText = await response.text();
      if (!rawText || (emptyTextError && rawText === emptyTextError)) {
        throw new Error(`${label} returned: ${rawText || 'empty response'}`);
      }

      try {
        return JSON.parse(rawText);
      } catch {
        const preview = rawText.slice(0, 120).replace(/\s+/g, ' ');
        throw new Error(`${label} returned non-JSON response: ${preview}`);
      }
    } catch (err) {
      lastError = err;
      const isAbortOrNetwork =
        err.name === 'AbortError' || err.name === 'TimeoutError' || err.name === 'TypeError';
      if (attempt < retries && (isAbortOrNetwork || RETRYABLE_STATUSES.has(err.status))) {
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}
