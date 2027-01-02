const express = require('express');
const { getRouter } = require('stremio-addon-sdk');
const manifest = require('./manifest');
const { createAddon } = require('./addon');

const { interface: addonInterface, registry } = createAddon();

const faselhdAddon = createAddon({
  onlyProviderId: 'faselhd',
  manifestOverride: {
    id: 'org.cxx7.csar.stremio.faselhd',
    name: 'فاصل',
    resources: ['stream'],
    catalogs: [],
  },
});

const beeAddon = createAddon({
  onlyProviderId: 'bee',
  manifestOverride: {
    id: 'org.cxx7.csar.stremio.bee',
    name: 'Bee',
    resources: ['stream'],
    catalogs: [],
  },
});

const app = express();
app.disable('x-powered-by');

app.get('/debug/solver', async (req, res) => {
  try {
    const solverUrl = String(process.env.FLARESOLVERR_URL || '').replace(/\/+$/, '');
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

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    addon: manifest.name,
    version: manifest.version,
    providers: registry.list()
  });
});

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

const port = Number(process.env.PORT) || 7000;
app.listen(port, '0.0.0.0', () => {
  console.log(`CS-AR Stremio listening on port ${port}`);
});
