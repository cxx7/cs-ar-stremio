const test = require('node:test');
const assert = require('node:assert/strict');
const manifest = require('../src/manifest');
const { createAddon } = require('../src/addon');
const { BaseProvider, PROVIDER_STATES } = require('../src/providers/base-provider');
const { normalizeQuery } = require('../src/utils/normalize');

test('manifest has required Stremio fields and default providers are NOT_IMPLEMENTED', () => {
  assert.equal(manifest.id, 'org.cxx7.csar.stremio');
  assert.ok(manifest.resources.includes('catalog'));
  assert.ok(manifest.resources.includes('meta'));
  assert.ok(manifest.resources.includes('stream'));

  const { registry } = createAddon();
  const list = registry.list();
  assert.equal(list.length, 7);
  assert.ok(list.every((p) => p.state === PROVIDER_STATES.NOT_IMPLEMENTED));
});

test('search isolates failing provider, deduplicates results, and caches', async () => {
  const { interface: iface, registry, cache } = createAddon();

  class BrokenProvider extends BaseProvider {
    async search() {
      throw new Error('upstream down');
    }
  }
  class GoodProvider extends BaseProvider {
    async search() {
      return [
        { id: 'tt1234567', imdb_id: 'tt1234567', type: 'movie', name: 'Test Film' },
        { id: 'csar:dup', imdb_id: 'tt1234567', type: 'movie', name: 'Test Film Duplicate' }
      ];
    }
  }

  registry.register(new BrokenProvider({ id: 'broken', name: 'Broken', state: PROVIDER_STATES.ACTIVE }));
  registry.register(new GoodProvider({ id: 'good', name: 'Good', state: PROVIDER_STATES.ACTIVE }));

  const first = await iface.get('catalog', 'movie', 'csar-movies', { search: 'Test' });
  assert.equal(first.metas.length, 1);
  assert.equal(cache.get('search:movie:test').length, 1);
});

test('normalizeQuery handles Arabic diacritics and variants', () => {
  assert.equal(normalizeQuery('أفلامٌ إسلامية'), 'افلام اسلاميه');
});
