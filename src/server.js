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

app.use('/', getRouter(addonInterface));

const port = Number(process.env.PORT) || 7000;
app.listen(port, '0.0.0.0', () => {
  console.log(`CS-AR Stremio listening on port ${port}`);
});
