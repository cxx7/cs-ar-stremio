const BASE = 'https://v3-cinemeta.strem.io';

async function fetchJson(url, timeoutMs = 15000) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'user-agent': 'Mozilla/5.0' },
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

function mapMeta(m, t) {
  return {
    id: m.id,
    type: m.type || t,
    name: m.name,
    poster: m.poster,
    background: m.background,
    releaseInfo: m.releaseInfo,
    imdbRating: m.imdbRating,
    description: m.description,
    provider: 'cinemeta',
  };
}

async function searchCinemeta(type, query) {
  if (!query) return [];
  const t = type === 'series' ? 'series' : 'movie';
  const url = BASE + '/catalog/' + t + '/top/search=' + encodeURIComponent(query) + '.json';
  try {
    const data = await fetchJson(url);
    const metas = Array.isArray(data.metas) ? data.metas : [];
    return metas.slice(0, 25).map((m) => mapMeta(m, t));
  } catch {
    return [];
  }
}

async function fetchCinemetaCatalog(type, catalog = 'top') {
  const t = type === 'series' ? 'series' : 'movie';
  const url = BASE + '/catalog/' + t + '/' + encodeURIComponent(catalog) + '.json';
  try {
    const data = await fetchJson(url);
    const metas = Array.isArray(data.metas) ? data.metas : [];
    return metas.slice(0, 30).map((m) => mapMeta(m, t));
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

module.exports = { searchCinemeta, fetchCinemetaCatalog, getCinemetaMeta };
