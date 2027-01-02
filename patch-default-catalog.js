const fs = require('fs');

// 1) addon.js: import fetchCinemetaCatalog and use it when query is empty
let ap = 'src/addon.js';
let a = fs.readFileSync(ap, 'utf8');
a = a.replace(
  "const { searchCinemeta, getCinemetaMeta } = require('./services/cinemeta');",
  "const { searchCinemeta, fetchCinemetaCatalog, getCinemetaMeta } = require('./services/cinemeta');"
);
const oldEmpty = `      const metas = await searchAcrossProviders({ registry, cache, type, query: '' });
      return { metas };`;
const newEmpty = `      if (!onlyProviderId) {
        const topMetas = await fetchCinemetaCatalog(type, 'top');
        if (topMetas.length > 0) return { metas: topMetas };
      }
      const metas = await searchAcrossProviders({ registry, cache, type, query: '' });
      return { metas };`;
if (!a.includes(oldEmpty)) {
  console.error('addon empty catalog marker missing');
  process.exit(1);
}
a = a.replace(oldEmpty, newEmpty);
fs.writeFileSync(ap, a);
console.log('OK patched addon.js default catalog');

// 2) manifest.js: main addon is catalog+meta only (stream via /bee and /faselhd)
let mp = 'src/manifest.js';
let m = fs.readFileSync(mp, 'utf8');
if (m.includes("resources: ['catalog', 'meta', 'stream']")) {
  m = m.replace("resources: ['catalog', 'meta', 'stream']", "resources: ['catalog', 'meta']");
  fs.writeFileSync(mp, m);
  console.log('OK patched manifest.js resources -> catalog, meta');
} else if (m.includes("resources: ['catalog', 'meta']")) {
  console.log('SKIP manifest.js already catalog, meta');
} else {
  console.error('manifest resources marker missing');
  process.exit(1);
}
