import { setTimeout } from 'node:timers/promises';

export function createLibraryApi(base, fetcher = fetch) {
  return async (route, body) => {
    // Connecting the same root is idempotent; never replay scan/classify writes.
    const attempts = !body || route === 'connect' ? 3 : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      let response, result;
      try {
        response = await fetcher(base + '/api/library/' + route, {
          method: body ? 'POST' : 'GET',
          headers: { connection: 'close', ...(body ? { 'content-type': 'application/json' } : {}) },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(30000),
        });
        result = await response.json();
      } catch (error) {
        if (attempt + 1 === attempts) throw error;
        await setTimeout(250 * (attempt + 1));
        continue;
      }
      if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
      return result;
    }
  };
}
