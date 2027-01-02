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
