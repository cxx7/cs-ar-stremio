const { addonBuilder } = require('stremio-addon-sdk');
const manifest = require('./manifest');
const { createDefaultRegistry } = require('./providers');
const { MemoryCache } = require('./services/cache');
const { searchAcrossProviders } = require('./services/search');

function createAddon({ registry = createDefaultRegistry(), cache = new MemoryCache() } = {}) {
  const builder = new addonBuilder(manifest);

  builder.defineCatalogHandler(async ({ type, extra = {} }) => {
    const metas = await searchAcrossProviders({
      registry,
      cache,
      type,
      query: extra.search || ''
    });
    return { metas };
  });

  builder.defineMetaHandler(async ({ type, id }) => {
    for (const provider of registry.activeProviders()) {
      try {
        const meta = await provider.getMeta({ type, id });
        if (meta) return { meta };
      } catch {
        // عزل فشل المصدر
      }
    }
    return { meta: null };
  });

  builder.defineStreamHandler(async ({ type, id }) => {
    const streams = [];
    for (const provider of registry.activeProviders()) {
      try {
        const found = await provider.getStreams({ type, id });
        if (Array.isArray(found)) streams.push(...found);
      } catch {
        // عزل فشل المصدر
      }
    }
    return { streams };
  });

  return { interface: builder.getInterface(), registry, cache };
}

module.exports = { createAddon };
