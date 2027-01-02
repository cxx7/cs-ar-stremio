const fs = require('fs');

let p = 'src/addon.js';
let s = fs.readFileSync(p, 'utf8');

if (!s.includes('getStreamProviders')) {
  s = s.replace(
    `  function getProviders() {
    const active = registry.activeProviders();
    if (!onlyProviderId) return active;
    return active.filter((p) => p.id === onlyProviderId);
  }`,
    `  function getProviders() {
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
  }`
  );
}

const startMarker = "  if (resources.includes('stream')) {";
const endMarker = "  return { interface: builder.getInterface(), registry, cache };";
const start = s.indexOf(startMarker);
const end = s.indexOf(endMarker);
if (start === -1 || end === -1) {
  console.error('stream handler markers not found');
  process.exit(1);
}

const newHandler = `  if (resources.includes('stream')) {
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

`;

s = s.slice(0, start) + newHandler + s.slice(end);
fs.writeFileSync(p, s);
console.log('OK patched addon.js stream handler');

let sp = 'src/server.js';
let sv = fs.readFileSync(sp, 'utf8');
if (!sv.includes('/debug/solver')) {
  const routeCode = `app.get('/debug/solver', async (req, res) => {
  try {
    const solverUrl = String(process.env.FLARESOLVERR_URL || '').replace(/\\/+$/, '');
    if (!solverUrl) return res.status(400).json({ error: 'FLARESOLVERR_URL not configured' });
    const started = Date.now();
    const r = await fetch(solverUrl + '/health', { signal: AbortSignal.timeout(30000) });
    const text = await r.text();
    res.json({ solverUrl, status: r.status, ok: r.ok, body: text.slice(0, 500), tookMs: Date.now() - started });
  } catch (err) {
    res.status(500).json({ error: String(err.message || err) });
  }
});

app.get('/debug/search', async (req, res) => {
  try {
    const providerId = String(req.query.provider || 'bee').toLowerCase();
    const query = String(req.query.q || 'Batman');
    const type = String(req.query.type || 'movie');
    const provider = registry.providers.get(providerId);
    if (!provider) return res.status(404).json({ error: 'provider not found', providerId });
    if (typeof provider.debugSearch !== 'function') {
      return res.status(400).json({ error: 'provider has no debugSearch' });
    }
    const result = await provider.debugSearch({ query, type });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: String(err.message || err) });
  }
});

`;
  sv = sv.replace("app.get('/health',", routeCode + "app.get('/health',");
  fs.writeFileSync(sp, sv);
  console.log('OK restored debug routes');
} else {
  console.log('SKIP debug routes already present');
}
