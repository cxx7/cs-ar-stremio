const fs = require('fs');

const hpPath = 'src/providers/adapters/http-provider.js';
let hp = fs.readFileSync(hpPath, 'utf8');

if (hp.includes('fetchViaFlareSolverr')) {
  console.log('SKIP already patched');
  process.exit(0);
}

const fetchMarker = '  async fetchText(url, headers = {}) {';
if (!hp.includes(fetchMarker)) { console.error('fetchText marker missing'); process.exit(1); }

const helpers = `  getFlareSolverrUrl() {
    return String(process.env.FLARESOLVERR_URL || '').replace(/\\/+$/, '');
  }

  async fetchViaFlareSolverr(url) {
    const fsUrl = this.getFlareSolverrUrl();
    if (!fsUrl) throw new Error('FLARESOLVERR_URL not configured');
    const body = {
      cmd: 'request.get',
      url,
      maxTimeout: 60000,
    };
    const res = await fetch(fsUrl + '/v1', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) {
      throw new Error('FlareSolverr HTTP ' + res.status);
    }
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

`;

hp = hp.replace(fetchMarker, helpers + fetchMarker);

const oldFetchStart = hp.indexOf(fetchMarker);
const oldFetchEnd = hp.indexOf('\n  }', hp.indexOf('return res.text();', oldFetchStart)) + 3;
if (oldFetchStart === -1 || oldFetchEnd === -1) { console.error('fetchText body bounds missing'); process.exit(1); }

const newFetchText = `  async fetchText(url, headers = {}) {
    const baseHeaders = {
      'user-agent': 'Mozilla/5.0 (Android 14; Mobile; rv:128.0) Gecko/128.0 Firefox/128.0',
      'accept-language': 'ar,en-US;q=0.9,en;q=0.8',
      ...headers,
    };

    let directErr = null;
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: baseHeaders,
      });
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
`;

hp = hp.slice(0, oldFetchStart) + newFetchText + hp.slice(oldFetchEnd);
fs.writeFileSync(hpPath, hp);
console.log('OK patched http-provider.js with FlareSolverr fallback');
