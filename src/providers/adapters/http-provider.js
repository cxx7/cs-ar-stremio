const { BaseProvider, PROVIDER_STATES } = require('../base-provider');

const BLOCKED_PATH_REGEX =
  /\/(category|categories|tag|tags|genre|genres|year|years|country|actor|director|page|wp-content|wp-json|login|register|dmca|contact|privacy|terms)(\/|$|[?#])/i;

const MEDIA_HINT_REGEX =
  /(movie|film|series|show|episode|ep|watch|video|post|anime|play|view|title)/i;

class HttpCatalogProvider extends BaseProvider {
  constructor({ id, name, baseUrl = '', timeoutMs = 8000, state = PROVIDER_STATES.ACTIVE, reason = '' }) {
    super({ id, name, state, reason });
    this.baseUrl = baseUrl;
    this.timeoutMs = timeoutMs;
  }

  getResolvedBaseUrl() {
    const envKey = `CSAR_URL_${String(this.id).toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
    return String(process.env[envKey] || this.baseUrl || '').replace(/\/+$/, '');
  }

  async fetchText(url, headers = {}) {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(this.timeoutMs),
      headers: {
        'user-agent': 'Mozilla/5.0 (Android 14; Mobile; rv:128.0) Gecko/128.0 Firefox/128.0',
        'accept-language': 'ar,en-US;q=0.9,en;q=0.8',
        ...headers,
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${this.id}`);
    }
    return res.text();
  }

  normalizeUrl(href, baseUrl) {
    try {
      const resolved = new URL(href, `${baseUrl}/`);
      if (!/^https?:$/i.test(resolved.protocol)) return null;
      resolved.hash = '';
      return resolved.toString();
    } catch {
      return null;
    }
  }

  scoreCandidate(urlObj, title, type) {
    const path = urlObj.pathname.toLowerCase();
    let score = 0;

    if (MEDIA_HINT_REGEX.test(path)) score += 3;
    if (/\/(watch|video|episode|movie|series|anime)\/[^/]+/i.test(path)) score += 3;
    if (title.length >= 3 && title.length <= 140) score += 1;
    if (type === 'series' && /(series|show|season|episode|ep|مسلسل|حلقة|موسم)/i.test(`${path} ${title}`)) {
      score += 2;
    }
    if (type === 'movie' && /(movie|film|فيلم)/i.test(`${path} ${title}`)) {
      score += 2;
    }
    return score;
  }

  extractCandidates(html, baseUrl, type = 'movie') {
    const baseOrigin = new URL(`${baseUrl}/`).origin;
    const basePath = new URL(`${baseUrl}/`).pathname.replace(/\/+$/, '') || '/';
    const links = [];
    const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let match;

    while ((match = anchorRegex.exec(html)) !== null) {
      const absUrl = this.normalizeUrl(match[1], baseUrl);
      if (!absUrl) continue;

      const urlObj = new URL(absUrl);
      if (urlObj.origin !== baseOrigin) continue;

      const normPath = urlObj.pathname.replace(/\/+$/, '') || '/';
      if (normPath === '/' || normPath === basePath) continue;
      if (BLOCKED_PATH_REGEX.test(urlObj.pathname + urlObj.search)) continue;
      const hasSlugOrId = /(?:\/\d+|[-_]\d+|\.(?:html|php)$)/i.test(urlObj.pathname) || MEDIA_HINT_REGEX.test(urlObj.pathname);

      const text = match[2]
        .replace(/<[^>]+>/g, ' ')
        .replace(/&[#a-z0-9]+;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text || text.length < 2) continue;

      links.push({
        url: absUrl,
        title: text,
        score: this.scoreCandidate(urlObj, text, type),
      });
    }

    const seen = new Set();
    return links
      .filter((item) => {
        if (seen.has(item.url)) return false;
        seen.add(item.url);
        return true;
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 25);
  }

  buildSearchUrls(baseUrl, query, type) {
    const q = encodeURIComponent(query);
    const typeParam = type === 'series' ? 'series' : 'movie';
    return [
      `${baseUrl}/?s=${q}&post_type=${typeParam}`,
      `${baseUrl}/?s=${q}`,
      `${baseUrl}/search/${q}`,
      `${baseUrl}/search?q=${q}`,
    ];
  }

  async search(query, type = 'movie') {
    const baseUrl = this.getResolvedBaseUrl();
    if (!baseUrl) return [];
    const urls = this.buildSearchUrls(baseUrl, query, type);

    for (const url of urls) {
      try {
        const html = await this.fetchText(url);
        const items = this.extractCandidates(html, baseUrl, type);
        if (items.length > 0) {
          return items.map((item, idx) => ({
            id: `csar:${this.id}:${Buffer.from(item.url).toString('base64url').slice(0, 32)}`,
            type,
            name: item.title,
            url: item.url,
            provider: this.id,
            rank: idx + 1,
          }));
        }
      } catch {
        // انتقل للمسار البديل
      }
    }
    return [];
  }

  async getStreams(streamId) {
    const parts = String(streamId).split(':');
    if (parts.length < 3) return [];
    let targetUrl = '';
    try {
      targetUrl = Buffer.from(parts.slice(2).join(':'), 'base64url').toString('utf8');
    } catch {
      return [];
    }
    if (!/^https?:\/\//i.test(targetUrl)) return [];

    const html = await this.fetchText(targetUrl, { referer: this.getResolvedBaseUrl() });
    const streams = [];
    const mediaRegex = /(https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)(?:\?[^\s"'<>]*)?)/gi;
    const seen = new Set();
    let m;
    while ((m = mediaRegex.exec(html)) !== null) {
      const mediaUrl = m[1];
      if (seen.has(mediaUrl)) continue;
      seen.add(mediaUrl);
      streams.push({
        name: this.name,
        title: `${this.name} — رابط مباشر`,
        url: mediaUrl,
      });
    }
    return streams.slice(0, 10);
  }
}

module.exports = { HttpCatalogProvider };
