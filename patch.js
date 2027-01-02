const fs = require('fs');

// --- patch http-provider.js: add debugSearch ---
const hpPath = 'src/providers/adapters/http-provider.js';
let hp = fs.readFileSync(hpPath, 'utf8');

if (!hp.includes('debugSearch')) {
  const marker = "  async search(input, maybeType = 'movie') {";
  if (!hp.includes(marker)) { console.error('marker not found in http-provider.js'); process.exit(1); }
  const method = `  async debugSearch(input, maybeType = 'movie') {
    const { query, type } =
      typeof input === 'object' && input !== null
        ? { query: input.query, type: input.type || 'movie' }
        : { query: input, type: maybeType };

    const baseUrl = this.getResolvedBaseUrl();
    const attempts = [];
    if (!baseUrl || !query) {
      return { baseUrl, query, type, attempts, error: 'missing baseUrl or query' };
    }
    const urls = this.buildSearchUrls(baseUrl, query, type);
    for (const url of urls) {
      const started = Date.now();
      try {
        const res = await fetch(url, {
          signal: AbortSignal.timeout(this.timeoutMs),
          headers: {
            'user-agent': 'Mozilla/5.0 (Android 14; Mobile; rv:128.0) Gecko/128.0 Firefox/128.0',
            'accept-language': 'ar,en-US;q=0.9,en;q=0.8',
          },
        });
        const text = await res.text();
        const items = this.extractCandidates(text, baseUrl, type);
        attempts.push({
          url,
          status: res.status,
          ok: res.ok,
          server: res.headers.get('server'),
          contentType: res.headers.get('content-type'),
          cfRay: res.headers.get('cf-ray'),
          cfMitigated: res.headers.get('cf-mitigated'),
          bodyLength: text.length,
          bodySample: text.slice(0, 400),
          candidates: items.length,
          tookMs: Date.now() - started,
        });
      } catch (err) {
        attempts.push({
          url,
          error: String(err && err.message ? err.message : err),
          tookMs: Date.now() - started,
        });
      }
    }
    return { baseUrl, query, type, attempts };
  }

`;
  hp = hp.replace(marker, method + marker);
  fs.writeFileSync(hpPath, hp);
  console.log('OK patched http-provider.js');
} else {
  console.log('SKIP http-provider.js already patched');
}

// --- patch server.js: add /debug routes ---
const srvPath = 'src/server.js';
let srv = fs.readFileSync(srvPath, 'utf8');

if (!srv.includes('/debug/search')) {
  const marker = "app.use('/', getRouter(addonInterface));";
  if (!srv.includes(marker)) { console.error('marker not found in server.js'); process.exit(1); }
  const routes = `app.get('/debug/search', async (req, res) => {
  try {
    const providerId = String(req.query.provider || 'faselhd').toLowerCase();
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

app.get('/debug/raw', async (req, res) => {
  const url = String(req.query.url || '');
  if (!url) return res.status(400).json({ error: 'url required' });
  try {
    const started = Date.now();
    const r = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: {
        'user-agent': 'Mozilla/5.0 (Android 14; Mobile; rv:128.0) Gecko/128.0 Firefox/128.0',
        'accept-language': 'ar,en-US;q=0.9,en;q=0.8',
      },
    });
    const text = await r.text();
    res.json({
      url,
      status: r.status,
      ok: r.ok,
      server: r.headers.get('server'),
      contentType: r.headers.get('content-type'),
      cfRay: r.headers.get('cf-ray'),
      cfMitigated: r.headers.get('cf-mitigated'),
      bodyLength: text.length,
      bodySample: text.slice(0, 1000),
      tookMs: Date.now() - started,
    });
  } catch (err) {
    res.status(500).json({ url, error: String(err.message || err) });
  }
});

`;
  srv = srv.replace(marker, routes + marker);
  fs.writeFileSync(srvPath, srv);
  console.log('OK patched server.js');
} else {
  console.log('SKIP server.js already patched');
}
