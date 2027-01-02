const crypto = require('crypto');
const { BaseProvider, PROVIDER_STATES } = require('../base-provider');

const BLOCKED_PATH_REGEX =
  /\/(category|categories|tag|tags|genre|genres|year|years|country|actor|director|page|wp-content|wp-json|login|register|dmca|contact|privacy|terms|all-movies|dubbed-movies|asian-movies|anime-movies|movies_top_|series_top_|tvshows_top_|asian_top_|movies_collections|recent_series|recent_tvshows|recent_anime|tvshows|tvepisodes|asian-series|asian-episodes|anime-episodes)(\/|$|[?#])/i;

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

  getFlareSolverrUrl() {
    return String(process.env.FLARESOLVERR_URL || '').replace(/\/+$/, '');
  }

  async fetchViaFlareSolverr(url) {
    const fsUrl = this.getFlareSolverrUrl();
    if (!fsUrl) throw new Error('FLARESOLVERR_URL not configured');

    const apiKey = String(
      process.env.TRAWL_API_KEY || process.env.FLARESOLVERR_API_KEY || ''
    ).trim();

    const headers = { 'content-type': 'application/json' };
    if (apiKey) headers['Authorization'] = 'Bearer ' + apiKey;

    const body = {
      cmd: 'request.get',
      url,
      maxTimeout: 60000,
    };

    const res = await fetch(fsUrl + '/v1', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });

    if (!res.ok) throw new Error('FlareSolverr HTTP ' + res.status);
    const data = await res.json();
    if (data.status !== 'ok' || !data.solution) {
      throw new Error('FlareSolverr failed: ' + (data.message || 'unknown'));
    }

    return {
      text: data.solution.response || '',
      cookies: data.solution.cookies || [],
      userAgent: data.solution.userAgent || '',
    };
  }

  async fetchText(url, headers = {}) {
    const baseHeaders = {
      'user-agent': 'Mozilla/5.0 (Android 14; Mobile; rv:128.0) Gecko/128.0 Firefox/128.0',
      'accept-language': 'ar,en-US;q=0.9,en;q=0.8',
      ...headers,
    };
    let directErr = null;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(this.timeoutMs), headers: baseHeaders });
      const mitigated = res.headers.get('cf-mitigated');
      if (mitigated === 'challenge' || res.status === 403) {
        directErr = new Error('Cloudflare challenge detected (status ' + res.status + ')');
      } else if (!res.ok) {
        throw new Error('HTTP ' + res.status + ' from ' + this.id);
      } else {
        return await res.text();
      }
    } catch (err) {
      directErr = err;
    }
    if (this.getFlareSolverrUrl()) {
      try {
        const solved = await this.fetchViaFlareSolverr(url);
        if (solved.text) return solved.text;
        throw new Error('FlareSolverr returned empty body');
      } catch (fsErr) {
        throw new Error('Direct failed (' + (directErr && directErr.message) + '); FlareSolverr failed (' + fsErr.message + ')');
      }
    }
    throw directErr || new Error('Fetch failed');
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
    if (/\/(watch|video|episode|movie|series|anime|info)\/[^/]+/i.test(path)) score += 3;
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
      if (/^\/(movies|series|episodes|anime)$/i.test(normPath)) continue;
      if (BLOCKED_PATH_REGEX.test(urlObj.pathname + urlObj.search)) continue;

      const hasItemPath = /(?:\/(?:movies|series|episodes|anime|watch|video|info)\/[^/?#]+|(?:\/\d+|[-_]\d+|\.(?:html|php)$))/i.test(urlObj.pathname);
      if (!hasItemPath) continue;

      const text = match[2]
        .replace(/<[^>]+>/g, ' ')
        .replace(/&[#a-z0-9]+;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text || text.length < 2) continue;

      let poster = null;
      const imgMatch = match[2].match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i);
      if (imgMatch) poster = this.normalizeUrl(imgMatch[1], baseUrl);

      links.push({
        url: absUrl,
        title: text,
        poster,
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
      `${baseUrl}/search?q=${q}`,
      `${baseUrl}/?s=${q}&post_type=${typeParam}`,
      `${baseUrl}/?s=${q}`,
      `${baseUrl}/search/${q}`,
    ];
  }

  async debugSearch(input, maybeType = 'movie') {
    const { query, type } =
      typeof input === 'object' && input !== null
        ? { query: input.query, type: input.type || 'movie' }
        : { query: input, type: maybeType };

    const baseUrl = this.getResolvedBaseUrl();
    const solverUrl = this.getFlareSolverrUrl();
    const attempts = [];
    if (!baseUrl || !query) {
      return { baseUrl, query, type, solverUrl, attempts, error: 'missing baseUrl or query' };
    }
    const urls = this.buildSearchUrls(baseUrl, query, type);
    for (const url of urls) {
      const started = Date.now();
      const attempt = { url };
      try {
        let text = '';
        let usedSolver = false;
        try {
          const res = await fetch(url, {
            signal: AbortSignal.timeout(this.timeoutMs),
            headers: {
              'user-agent': 'Mozilla/5.0 (Android 14; Mobile; rv:128.0) Gecko/128.0 Firefox/128.0',
              'accept-language': 'ar,en-US;q=0.9,en;q=0.8',
            },
          });
          attempt.status = res.status;
          attempt.cfMitigated = res.headers.get('cf-mitigated');
          if (attempt.cfMitigated === 'challenge' || res.status === 403) {
            if (solverUrl) {
              const solved = await this.fetchViaFlareSolverr(url);
              text = solved.text;
              usedSolver = true;
            } else {
              text = await res.text();
            }
          } else {
            text = await res.text();
          }
        } catch (directErr) {
          attempt.directError = String(directErr && directErr.message ? directErr.message : directErr);
          if (solverUrl) {
            const solved = await this.fetchViaFlareSolverr(url);
            text = solved.text;
            usedSolver = true;
          } else {
            throw directErr;
          }
        }
        const items = this.extractCandidates(text, baseUrl, type);
        attempt.usedSolver = usedSolver;
        attempt.bodyLength = text.length;
        attempt.bodySample = text.slice(0, 300);
        attempt.candidates = items.length;
      } catch (err) {
        attempt.error = String(err && err.message ? err.message : err);
      }
      attempt.tookMs = Date.now() - started;
      attempts.push(attempt);
    }
    return { baseUrl, query, type, solverUrl, attempts };
  }

  async search(input, maybeType = 'movie') {
    const { query, type } =
      typeof input === 'object' && input !== null
        ? { query: input.query, type: input.type || 'movie' }
        : { query: input, type: maybeType };

    const baseUrl = this.getResolvedBaseUrl();
    if (!baseUrl || !query) return [];
    const urls = this.buildSearchUrls(baseUrl, query, type);

    for (const url of urls) {
      try {
        const html = await this.fetchText(url);
        const items = this.extractCandidates(html, baseUrl, type);
        if (items.length > 0) {
          return items.map((item, idx) => {
            const hash = crypto.createHash('sha1').update(item.url).digest('hex').slice(0, 16);
            return {
              id: `csar:${this.id}:${hash}`,
              type,
              name: item.title,
              url: item.url,
              provider: this.id,
              rank: idx + 1,
            };
          });
        }
      } catch {
        // انتقل للمسار البديل
      }
    }

    return [];
  }
}

module.exports = { HttpCatalogProvider };
