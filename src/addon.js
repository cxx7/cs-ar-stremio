const { addonBuilder } = require('stremio-addon-sdk');
const manifest = require('./manifest');
const { createDefaultRegistry } = require('./providers');
const { MemoryCache } = require('./services/cache');
const { searchAcrossProviders } = require('./services/search');
const { searchCinemeta, getCinemetaMeta } = require('./services/cinemeta');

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
      const providers = getProviders();

      if (id && String(id).startsWith('tt')) {
        const cm = await getCinemetaMeta(type, id);
        const title = cm && cm.name ? String(cm.name) : '';
        if (title) {
          const normTitle = normalizeTitle(title);
          const perProvider = await Promise.all(
            providers.map(async (provider) => {
              try {
                const candidates = await provider.search({ type, query: title });
                if (!Array.isArray(candidates) || candidates.length === 0) return [];
                let best = candidates.find((c) => {
                  const n = normalizeTitle(c.name);
                  return n && (n.includes(normTitle) || normTitle.includes(n));
                });
                if (!best) best = candidates[0];
                const found = await provider.getStreams({ type, id: best.id });
                const label = providerLabel(provider);
                return (Array.isArray(found) ? found : []).map((s) => Object.assign({}, s, { name: label }));
              } catch {
                return [];
              }
            })
          );
          for (const arr of perProvider) streams.push(...arr);
        }
        return { streams };
      }

      for (const provider of providers) {
        try {
          const found = await provider.getStreams({ type, id });
          const label = providerLabel(provider);
          if (Array.isArray(found)) {
            streams.push(...found.map((s) => Object.assign({}, s, { name: label })));
          }
        } catch {}
      }
      return { streams };
    });
  }

  return { interface: builder.getInterface(), registry, cache };
}

module.exports = { createAddon };
