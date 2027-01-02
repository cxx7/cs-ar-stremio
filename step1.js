const fs = require('fs');

// 1) Cinemeta service
fs.writeFileSync('src/services/cinemeta.js', `const BASE = 'https://v3-cinemeta.strem.io';

async function fetchJson(url, timeoutMs = 15000) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'user-agent': 'Mozilla/5.0' },
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function searchCinemeta(type, query) {
  if (!query) return [];
  const t = type === 'series' ? 'series' : 'movie';
  const url = BASE + '/catalog/' + t + '/top/search=' + encodeURIComponent(query) + '.json';
  try {
    const data = await fetchJson(url);
    const metas = Array.isArray(data.metas) ? data.metas : [];
    return metas.slice(0, 25).map((m) => ({
      id: m.id,
      type: m.type || t,
      name: m.name,
      poster: m.poster,
      background: m.background,
      releaseInfo: m.releaseInfo,
      imdbRating: m.imdbRating,
      description: m.description,
      provider: 'cinemeta',
    }));
  } catch {
    return [];
  }
}

async function getCinemetaMeta(type, id) {
  if (!id || !String(id).startsWith('tt')) return null;
  const t = type === 'series' ? 'series' : 'movie';
  try {
    const data = await fetchJson(BASE + '/meta/' + t + '/' + encodeURIComponent(id) + '.json');
    return data.meta || null;
  } catch {
    return null;
  }
}

module.exports = { searchCinemeta, getCinemetaMeta };
`);

// 2) http-provider.js: poster in candidates + search output
let hp = fs.readFileSync('src/providers/adapters/http-provider.js', 'utf8');
const oldExtract = String.raw`      const text = match[2]
        .replace(/<[^>]+>/g, ' ')
        .replace(/&[#a-z0-9]+;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text || text.length < 2) continue;

      links.push({
        url: absUrl,
        title: text,
        score: this.scoreCandidate(urlObj, text, type),
      });`;
const newExtract = String.raw`      const text = match[2]
        .replace(/<[^>]+>/g, ' ')
        .replace(/&[#a-z0-9]+;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text || text.length < 2) continue;

      let poster = null;
      const imgMatch = match[2].match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i);
      if (imgMatch) {
        poster = this.normalizeUrl(imgMatch[1], baseUrl);
      }

      links.push({
        url: absUrl,
        title: text,
        poster,
        score: this.scoreCandidate(urlObj, text, type),
      });`;
if (!hp.includes(oldExtract)) { console.error('http-provider extractCandidates marker missing'); process.exit(1); }
hp = hp.replace(oldExtract, newExtract);

const oldMap = String.raw`          name: item.title,
          url: item.url,
          provider: this.id,`;
const newMap = String.raw`          name: item.title,
          url: item.url,
          poster: item.poster || undefined,
          provider: this.id,`;
if (!hp.includes(oldMap)) { console.error('http-provider search mapping marker missing'); process.exit(1); }
hp = hp.replace(oldMap, newMap);
fs.writeFileSync('src/providers/adapters/http-provider.js', hp);

// 3) miruro-provider.js: filter query, poster, movie stream title
let mp = fs.readFileSync('src/providers/adapters/miruro-provider.js', 'utf8');

const oldLoop = String.raw`    for (const item of items) {
      const rawTitle = item.title;
      if (!matchType(rawTitle, type)) continue;

      let urlObj;`;
const newLoop = String.raw`    const queryTokens = String(query).toLowerCase().split(/\s+/).filter(Boolean);

    for (const item of items) {
      const rawTitle = item.title;
      if (!matchType(rawTitle, type)) continue;

      const hay = (rawTitle + ' ' + item.url).toLowerCase();
      if (queryTokens.length && !queryTokens.every((t) => hay.includes(t))) continue;

      let urlObj;`;
if (!mp.includes(oldLoop)) { console.error('miruro loop marker missing'); process.exit(1); }
mp = mp.replace(oldLoop, newLoop);

const oldPush = String.raw`      out.push({
        id,
        type,
        name: cleanTitle(rawTitle),
        url: item.url,
        provider: this.id,
        rank: out.length + 1,
      });`;
const newPush = String.raw`      out.push({
        id,
        type,
        name: cleanTitle(rawTitle),
        url: item.url,
        poster: item.poster || undefined,
        provider: this.id,
        rank: out.length + 1,
      });`;
if (!mp.includes(oldPush)) { console.error('miruro push marker missing'); process.exit(1); }
mp = mp.replace(oldPush, newPush);

mp = mp.split("'Bee/Miruro'").join("'Bee'");
mp = mp.replace("titleParts.push('EP ' + ep);", "if (type === 'series') titleParts.push('EP ' + ep);");
mp = mp.replace("title: `Open on Miruro (EP ${ep})`,", "title: type === 'series' ? `Open on Miruro (EP ${ep})` : 'Open on Miruro',");
fs.writeFileSync('src/providers/adapters/miruro-provider.js', mp);

// 4) addon.js: Cinemeta catalog + tt stream support + provider labels
fs.writeFileSync('src/addon.js', `const { addonBuilder } = require('stremio-addon-sdk');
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
  return String(s || '')
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .join(' ')
    .trim();
}

function createAddon({ registry = createDefaultRegistry(), cache = new MemoryCache(), onlyProviderId = null, manifestOverride = null } = {}) {
  const activeManifest = manifestOverride ? Object.assign({}, manifest, manifestOverride) : manifest;
  const builder = new addonBuilder(activeManifest);

  function getProviders() {
    const active = registry.activeProviders();
    if (!onlyProviderId) return active;
    return active.filter((p) => p.id === onlyProviderId);
  }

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

  return { interface: builder.getInterface(), registry, cache };
}

module.exports = { createAddon };
`);

// 5) server.js: mount /faselhd and /bee stream addons
let srv = fs.readFileSync('src/server.js', 'utf8');
const oldCreate = `const { interface: addonInterface, registry } = createAddon();
const app = express();`;
const newCreate = `const { interface: addonInterface, registry } = createAddon();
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
const app = express();`;
if (!srv.includes(oldCreate)) { console.error('server create marker missing'); process.exit(1); }
srv = srv.replace(oldCreate, newCreate);

const oldRoot = "app.use('/', getRouter(addonInterface));";
const newRoot = `app.use('/faselhd', getRouter(faselhdAddon.interface));
app.use('/bee', getRouter(beeAddon.interface));
app.use('/', getRouter(addonInterface));`;
if (!srv.includes(oldRoot)) { console.error('server root marker missing'); process.exit(1); }
srv = srv.replace(oldRoot, newRoot);
fs.writeFileSync('src/server.js', srv);

console.log('OK step1 applied');
