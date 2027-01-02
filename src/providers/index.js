const { BaseProvider, PROVIDER_STATES } = require('./base-provider');
const { ProviderRegistry } = require('./registry');
const { HttpCatalogProvider } = require('./adapters/http-provider');
const { MiruroProvider } = require('./adapters/miruro-provider');
const extraSources = require('./adapters/extra-sources.json');

const TARGET_SOURCES = [
  { id: 'faselhd', name: 'FaselHD', reason: 'Pending live domain / adapter verification' },
  { id: 'akwam', name: 'Akwam', reason: 'Pending live domain / adapter verification' },
  { id: 'cimacloud', name: 'CimaCloud', reason: 'Pending live domain / adapter verification' },
  { id: 'animeslayer', name: 'AnimeSlayer', reason: 'Pending live domain / adapter verification' },
  { id: 'arabseed', name: 'ArabSeed', reason: 'Pending live domain / adapter verification' },
  { id: 'stardima', name: 'StarDima', reason: 'Pending live domain / adapter verification' },
  { id: 'egydead', name: 'EgyDead', reason: 'Pending live domain / adapter verification' },
  { id: 'krmzy', name: 'Krmzy', reason: 'Candidate from env URL' },
  { id: 'eishk', name: 'Eishk', reason: 'Candidate from env URL' },
  { id: 'alooy', name: 'AlooyTV', reason: 'Candidate from env URL' },
  { id: 'bee', name: 'Miruro', reason: 'Candidate from env URL' },
  { id: 'meowtv', name: 'MeowTV', reason: 'Candidate from env URL' },
  { id: 'animerift', name: 'AnimeRift', reason: 'Candidate from env URL' },
];

function getDisabledSet() {
  return new Set(
    String(process.env.DISABLED_PROVIDERS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

function resolveSourceUrl(id) {
  const envKey = `CSAR_URL_${String(id).toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
  return String(process.env[envKey] || '').trim();
}

function createDefaultRegistry() {
  const registry = new ProviderRegistry();
  const disabled = getDisabledSet();

  const merged = [
    ...TARGET_SOURCES,
    ...extraSources.map((s) => ({
      id: s.id,
      name: s.name,
      reason: 'Extra source; set CSAR_URL_<ID> to activate',
    })),
  ];

  const seen = new Set();
  for (const src of merged) {
    if (seen.has(src.id)) continue;
    seen.add(src.id);

    const url = resolveSourceUrl(src.id);
    if (disabled.has(src.id)) {
      registry.register(
        new BaseProvider({
          id: src.id,
          name: src.name,
          state: PROVIDER_STATES.DISABLED,
          reason: 'Disabled via DISABLED_PROVIDERS',
        })
      );
      continue;
    }

    if (url) {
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
    } else {
      registry.register(
        new BaseProvider({
          id: src.id,
          name: src.name,
          state: PROVIDER_STATES.NOT_IMPLEMENTED,
          reason: src.reason,
        })
      );
    }
  }

  return registry;
}

module.exports = { createDefaultRegistry, TARGET_SOURCES };
