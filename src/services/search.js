const { normalizeQuery, deduplicateMetas } = require('../utils/normalize');

async function runWithTimeout(promise, timeoutMs) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timer);
  }
}

async function searchAcrossProviders({ registry, cache, type, query, timeoutMs = Number(process.env.SEARCH_TIMEOUT_MS) || 25000 }) {
  const normalized = normalizeQuery(query);
  const cacheKey = `search:${type}:${normalized}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const active = registry.activeProviders();
  const tasks = active.map(async (provider) => {
    const started = Date.now();
    try {
      const results = await runWithTimeout(provider.search({ type, query: normalized }), timeoutMs);
      registry.recordResult(provider.id, Date.now() - started, null);
      return Array.isArray(results) ? results : [];
    } catch (err) {
      registry.recordResult(provider.id, Date.now() - started, err);
      return [];
    }
  });

  const settled = await Promise.allSettled(tasks);
  const merged = [];
  for (const item of settled) {
    if (item.status === 'fulfilled') merged.push(...item.value);
  }
  const deduped = deduplicateMetas(merged);
  cache.set(cacheKey, deduped, 60 * 1000);
  return deduped;
}

module.exports = { searchAcrossProviders };
