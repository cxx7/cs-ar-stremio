const { HttpCatalogProvider } = require('./http-provider');

function decodeHtmlEntities(s) {
  return String(s)
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/&nbsp;/g, ' ');
}

function extractAllJsonStrings(html, key) {
  const re = new RegExp('"' + key + '":"((?:[^"\\\\]|\\\\.)*)"', 'g');
  const out = [];
  let m;
  while ((m = re.exec(html)) !== null) {
    let v = m[1];
    try {
      v = JSON.parse('"' + v + '"');
    } catch {
      v = v.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\//g, '/');
    }
    out.push(v);
  }
  return out;
}

function cleanTitle(raw) {
  let t = String(raw || '').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(Movie|TV|OVA|ONA|Special)\s+\d{4}\s+/i, '');
  t = t.replace(/^\d+\s+(?:EP\s+)?/i, '');
  return t.trim() || raw;
}

function matchType(raw, type) {
  const r = String(raw || '');
  if (type === 'movie') return /^(Movie|OVA)\b/i.test(r);
  if (type === 'series') return /^(TV|ONA|Special)\b/i.test(r);
  return true;
}

class MiruroProvider extends HttpCatalogProvider {
  encodePath(path) {
    return Buffer.from(path, 'utf8').toString('base64url');
  }

  decodePath(encoded) {
    return Buffer.from(encoded, 'base64url').toString('utf8');
  }

  async search(input, maybeType = 'movie') {
    const { query, type } =
      typeof input === 'object' && input !== null
        ? { query: input.query, type: input.type || 'movie' }
        : { query: input, type: maybeType };

    const baseUrl = this.getResolvedBaseUrl();
    if (!baseUrl || !query) return [];

    const q = encodeURIComponent(query);
    const searchUrl = `${baseUrl}/search?q=${q}`;

    let html;
    try {
      html = await this.fetchText(searchUrl);
    } catch {
      return [];
    }

    const items = this.extractCandidates(html, baseUrl, type);
    const out = [];
    const seen = new Set();

    const queryTokens = String(query).toLowerCase().split(/\s+/).filter(Boolean);

    for (const item of items) {
      const rawTitle = item.title;
      if (!matchType(rawTitle, type)) continue;
      const hay = (rawTitle + ' ' + item.url).toLowerCase();
      if (queryTokens.length && !queryTokens.every((t) => hay.includes(t))) continue;

      let urlObj;
      try {
        urlObj = new URL(item.url);
      } catch {
        continue;
      }

      const path = urlObj.pathname;
      if (!/^\/info\//.test(path)) continue;

      const id = `csar:bee:${this.encodePath(path)}`;
      if (seen.has(id)) continue;
      seen.add(id);

      out.push({
        id,
        type,
        name: cleanTitle(rawTitle),
        url: item.url,
        poster: item.poster || undefined,
        provider: this.id,
        rank: out.length + 1,
      });

      if (out.length >= 25) break;
    }

    return out;
  }

  async getMeta({ type, id }) {
    if (!id || !id.startsWith('csar:bee:')) return null;

    const encoded = id.slice('csar:bee:'.length);
    let path;
    try {
      path = this.decodePath(encoded);
    } catch {
      return null;
    }
    if (!path || !/^\/info\//.test(path)) return null;

    const baseUrl = this.getResolvedBaseUrl();
    if (!baseUrl) return null;

    let html;
    try {
      html = await this.fetchText(baseUrl + path);
    } catch {
      return null;
    }

    let poster = null;
    const allImages = [];
    const ogAllRe = /<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/gi;
    let imMatch;
    while ((imMatch = ogAllRe.exec(html)) !== null) {
      allImages.push(decodeHtmlEntities(imMatch[1]));
    }
    const ogRevRe = /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/gi;
    while ((imMatch = ogRevRe.exec(html)) !== null) {
      allImages.push(decodeHtmlEntities(imMatch[1]));
    }
    const filteredImages = allImages.filter(
      (u) => u && !/icon-output\.png/i.test(u) && !/miruro\.tv\/icon/i.test(u)
    );
    if (filteredImages.length > 0) {
      poster = filteredImages.find((u) => /anilist|cdn|banner|cover|poster/i.test(u)) || filteredImages[0];
    }
    if (!poster) {
      const anilistImg = html.match(/https?:\/\/[^"'\s]+anilistcdn[^"'\s]+/i);
      if (anilistImg) poster = anilistImg[0];
    }

    if (!poster) {
      const twRe = /<meta[^>]+(?:property|name)=["']twitter:image["'][^>]+content=["']([^"']+)["']/i;
      const m2 = html.match(twRe);
      if (m2) poster = decodeHtmlEntities(m2[1]);
    }

    let title = null;
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (titleMatch) {
      title = decodeHtmlEntities(titleMatch[1]).replace(/\s*[-|]\s*Miruro.*$/i, '').trim();
    }
    const engs = extractAllJsonStrings(html, 'english').filter(Boolean);
    const roms = extractAllJsonStrings(html, 'romaji').filter(Boolean);
    if (engs.length) title = engs[0];
    else if (roms.length) title = roms[0];

    let description = null;
    const descs = extractAllJsonStrings(html, 'description')
      .filter((d) => d && !/Miruro - Watch Free Anime/i.test(d))
      .sort((a, b) => b.length - a.length);
    if (descs.length) description = descs[0];

    if (!description) {
      const md = html.match(/<meta[^>]+(?:name|property)=["']description["'][^>]+content=["']([^"']+)["']/i);
      if (md) description = decodeHtmlEntities(md[1]);
    }

    let episodeCount = 1;
    const ecMatch = html.match(/"episodeCount"\s*:\s*(\d+)/);
    if (ecMatch) episodeCount = parseInt(ecMatch[1], 10) || 1;
    if (episodeCount < 1) episodeCount = 1;

    const fallbackTitle = cleanTitle(path.split('/').pop().replace(/-/g, ' '));
    const meta = {
      id,
      type,
      name: title || fallbackTitle,
      poster: poster || undefined,
      background: poster || undefined,
      posterShape: 'landscape',
      description: description || undefined,
      releaseInfo: (html.match(/"seasonYear"\s*:\s*(\d{4})/) || [])[1] || undefined,
      videos: [],
    };

    if (type === 'series') {
      const count = episodeCount > 0 ? episodeCount : 1;
      for (let i = 1; i <= count; i++) {
        meta.videos.push({
          id: `${id}:${i}`,
          title: `Episode ${i}`,
          season: 1,
          episode: i,
        });
      }
    }

    return meta;
  }

  async getStreams({ type, id }) {
    if (!id || !id.startsWith('csar:bee:')) return [];

    let baseId = id;
    let ep = 1;
    const parts = id.split(':');
    if (parts.length >= 4 && /^\d+$/.test(parts[parts.length - 1])) {
      ep = parseInt(parts.pop(), 10) || 1;
      baseId = parts.join(':');
    }

    const encoded = baseId.slice('csar:bee:'.length);
    let infoPath;
    try {
      infoPath = this.decodePath(encoded);
    } catch {
      return [];
    }
    if (!infoPath || !/^\/info\//.test(infoPath)) return [];

    const baseUrl = this.getResolvedBaseUrl();
    if (!baseUrl) return [];

    const watchPath = infoPath.replace(/^\/info\//, '/watch/');
    const watchUrl = `${baseUrl}${watchPath}?ep=${ep}`;

    let html;
    try {
      html = await this.fetchText(watchUrl);
    } catch {
      return [];
    }

    const normalized = html.replace(/\\\//g, '/');

    const urls = new Set();
    const patterns = [
      /https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/g,
      /https?:\/\/[^\s"'<>\\]+\.mp4[^\s"'<>\\]*/g,
    ];
    for (const re of patterns) {
      let m;
      while ((m = re.exec(normalized)) !== null) {
        const u = m[0].replace(/[),.;]+$/g, '');
        if (/^https?:\/\//i.test(u)) urls.add(u);
      }
    }

    let referer = 'https://ultracloud.cc';
    let origin = 'https://ultracloud.cc';
    const hdrMatch = normalized.match(/headers:\{Origin:"([^"]+)",\s*Referer:"([^"]+)"\}/);
    if (hdrMatch) {
      origin = hdrMatch[1];
      referer = hdrMatch[2];
    }

    const streams = [];
    let idx = 0;
    for (const url of urls) {
      idx++;
      if (idx > 12) break;
      const qualityMatch = url.match(/(\d{3,4}p)/i);
      const isHls = /\.m3u8/i.test(url);
      const quality = qualityMatch ? qualityMatch[1] : null;
      const formatLabel = isHls ? 'HLS' : 'MP4';
      const titleParts = [formatLabel];
      if (quality && quality.toLowerCase() !== formatLabel.toLowerCase()) titleParts.push(quality);
      if (type === 'series') titleParts.push('EP ' + ep);
      streams.push({
        name: 'Bee',
        title: titleParts.join(' • '),
        url,
        behaviorHints: {
          notWebReady: true,
          proxyHeaders: {
            request: {
              Referer: referer,
              Origin: origin,
              'User-Agent': 'Mozilla/5.0 (Android 14; Mobile; rv:128.0) Gecko/128.0 Firefox/128.0',
            },
          },
        },
      });
    }

    streams.push({
      name: 'Bee',
      title: `Open on Miruro (EP ${ep})`,
      externalUrl: watchUrl,
    });

    return streams;
  }
}

module.exports = { MiruroProvider };
