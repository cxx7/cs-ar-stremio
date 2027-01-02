const { addonBuilder } = require('stremio-addon-sdk');
const manifest = require('./manifest');
const { createDefaultRegistry } = require('./providers');
const { MemoryCache } = require('./services/cache');
const { searchAcrossProviders } = require('./services/search');
const { searchCinemeta, fetchCinemetaCatalog, getCinemetaMeta } = require('./services/cinemeta');

function providerLabel(provider) {
  if (provider.id === 'faselhd') return 'فاصل';
  if (provider.id === 'bee') return 'Bee';
  return provider.name || provider.id;
}

function normalizeTitle(s) {
  return String(s || '').toLowerCase().split(' ').filter(Boolean).join(' ').trim();
}

function createAddon({ registry = createDefaultRegistry(), cache = new MemoryCache(), onlyProviderId = null, manifestOverride = null } = {}) {
  const activeManifest = manifestOverride ? Object.assign({}, manifest, manifestOverride) : manifest;
  const resources = Array.isArray(activeManifest.resources) ? activeManifest.resources : [];
  const catalogs = Array.isArray(activeManifest.catalogs) ? activeManifest.catalogs : [];

  const builder = new addonBuilder(activeManifest);

  function getProviders() {
    const active = registry.activeProviders();
    if (!onlyProviderId) return active;
    return active.filter((p) => p.id === onlyProviderId);
  }

  function getStreamProviders() {
    const active = registry.activeProviders();
    if (onlyProviderId) return active.filter((p) => p.id === onlyProviderId);
    const envList = String(process.env.STREAM_PROVIDERS || 'bee')
      .split(',')
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);
    return active.filter((p) => envList.includes(p.id));
  }

  if (resources.includes('catalog') && catalogs.length > 0) {
    builder.defineCatalogHandler(async ({ type, extra = {} }) => {
      const query = String(extra.search || '').trim();
      if (query) {
        const [cinemetaMetas, providerMetas] = await Promise.all([
          searchCinemeta(type, query),
          searchAcrossProviders({ registry, cache, type, query }),
        ]);
        const seen = new Set(cinemetaMetas.map((m) => normalizeTitle(m.name)));
        const merged = cinemetaMetas.slice();
        for (const m of providerMetas) {
          const key = normalizeTitle(m.name);
          if (seen.has(key)) continue;
          seen.add(key);
          merged.push(m);
          if (merged.length >= 30) break;
        }
        return { metas: merged };
      }
      if (!onlyProviderId) {
        const topMetas = await fetchCinemetaCatalog(type, 'top');
        if (topMetas.length > 0) return { metas: topMetas };
      }
      const metas = await searchAcrossProviders({ registry, cache, type, query: '' });
      return { metas };
    });
  }

  if (resources.includes('meta')) {
    builder.defineMetaHandler(async ({ type, id }) => {
      if (id && String(id).startsWith('tt')) {
        const meta = await getCinemetaMeta(type, id);
        if (meta) return { meta };
      }
      for (const provider of getProviders()) {
        try {
          const meta = await provider.getMeta({ type, id });
          if (meta) return { meta };
        } catch {}
      }
      return { meta: null };
    });
  }

  if (resources.includes('stream')) {
    builder.defineStreamHandler(async ({ type, id }) => {
      const streams = [];
      const providers = getStreamProviders();

      async function withTimeout(promise, ms) {
        let timer;
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('timeout')), ms);
        });
        try {
          return await Promise.race([promise, timeout]);
        } finally {
          clearTimeout(timer);
        }
      }

      if (id && String(id).startsWith('tt')) {
        const cm = await getCinemetaMeta(type, id);
        const title = cm && cm.name ? String(cm.name) : '';
        if (title) {
          const normTitle = normalizeTitle(title);
          const perProvider = await Promise.allSettled(
            providers.map(async (provider) => {
              try {
                const candidates = await withTimeout(
                  provider.search({ type, query: title }),
                  25000
                );
                if (!Array.isArray(candidates) || candidates.length === 0) return [];
                let best = candidates.find((c) => normalizeTitle(c.name) === normTitle);
                if (!best) {
                  best = candidates.find((c) => {
                    const n = normalizeTitle(c.name);
                    return n && (n.startsWith(normTitle) || normTitle.startsWith(n) || n.includes(normTitle));
                  });
                }
                if (!best) best = candidates[0];
                const found = await withTimeout(
                  provider.getStreams({ type, id: best.id }),
                  30000
                );
                const label = providerLabel(provider);
                return (Array.isArray(found) ? found : []).map((st) =>
                  Object.assign({}, st, { name: label })
                );
              } catch {
                return [];
              }
            })
          );
          for (const res of perProvider) {
            if (res.status === 'fulfilled' && Array.isArray(res.value)) {
              streams.push(...res.value);
            }
          }
        }
        return { streams };
      }

      const perProvider = await Promise.allSettled(
        providers.map(async (provider) => {
          try {
            const found = await withTimeout(
              provider.getStreams({ type, id }),
              30000
            );
            const label = providerLabel(provider);
            return Array.isArray(found)
              ? found.map((st) => Object.assign({}, st, { name: label }))
              : [];
          } catch {
            return [];
          }
        })
      );
      for (const res of perProvider) {
        if (res.status === 'fulfilled' && Array.isArray(res.value)) {
          streams.push(...res.value);
        }
      }
      return { streams };
    });
  }

  return { interface: builder.getInterface(), registry, cache };
}

module.exports = { createAddon };
