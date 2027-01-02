const express = require('express');
const { getRouter } = require('stremio-addon-sdk');
const manifest = require('./manifest');
const { createAddon } = require('./addon');

const { interface: addonInterface, registry } = createAddon();
const app = express();

app.disable('x-powered-by');

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    addon: manifest.name,
    version: manifest.version,
    providers: registry.list()
  });
});

app.get('/debug/solver', async (req, res) => {
  try {
    const providerId = String(req.query.provider || 'faselhd').toLowerCase();
    const provider = registry.providers.get(providerId);
    const solverUrl = provider && typeof provider.getFlareSolverrUrl === 'function'
      ? provider.getFlareSolverrUrl()
      : String(process.env.FLARESOLVERR_URL || '').replace(/\/+$/, '');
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



const port = Number(process.env.PORT) || 7000;

const mainRouter = getRouter(addonInterface);
const faselhdRouter = getRouter(faselhdAddon.interface);
const beeRouter = getRouter(beeAddon.interface);

app.use((req, res, next) => {
  if (req.path === '/faselhd' || req.path.startsWith('/faselhd/')) {
    req.url = req.url.replace(/^\/faselhd/, '') || '/';
    req.originalUrl = req.originalUrl.replace(/^\/faselhd/, '') || '/';
    return faselhdRouter(req, res, next);
  }
  if (req.path === '/bee' || req.path.startsWith('/bee/')) {
    req.url = req.url.replace(/^\/bee/, '') || '/';
    req.originalUrl = req.originalUrl.replace(/^\/bee/, '') || '/';
    return beeRouter(req, res, next);
  }
  return mainRouter(req, res, next);
});

app.listen(port, '0.0.0.0', () => {
  console.log(`CS-AR Stremio listening on port ${port}`);
});
