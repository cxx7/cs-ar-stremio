const fs = require('fs');
const p = 'src/providers/index.js';
let s = fs.readFileSync(p, 'utf8');

if (!s.includes('MiruroProvider')) {
  const reqLine = "const { HttpCatalogProvider } = require('./adapters/http-provider');";
  if (!s.includes(reqLine)) {
    console.error('require marker missing');
    process.exit(1);
  }
  s = s.replace(reqLine, reqLine + "\nconst { MiruroProvider } = require('./adapters/miruro-provider');");

  const oldReg = `    if (url) {
      registry.register(
        new HttpCatalogProvider({
          id: src.id,
          name: src.name,
          baseUrl: url,
          state: PROVIDER_STATES.ACTIVE,
          reason: 'Configured via env URL',
        })
      );
    } else {`;

  const newReg = `    if (url) {
      const ProviderClass = src.id === 'bee' ? MiruroProvider : HttpCatalogProvider;
      registry.register(
        new ProviderClass({
          id: src.id,
          name: src.name,
          baseUrl: url,
          state: PROVIDER_STATES.ACTIVE,
          reason: 'Configured via env URL',
        })
      );
    } else {`;

  if (!s.includes(oldReg)) {
    console.error('registry block marker missing');
    process.exit(1);
  }

  s = s.replace(oldReg, newReg);
  fs.writeFileSync(p, s);
  console.log('OK patched index.js for MiruroProvider');
} else {
  console.log('SKIP index.js already patched');
}
