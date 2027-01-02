const fs = require('fs');
const path = 'src/providers/adapters/http-provider.js';
let hp = fs.readFileSync(path, 'utf8');

if (hp.includes('TRAWL_API_KEY')) {
  console.log('SKIP already patched');
  process.exit(0);
}

const startMarker = '  async fetchViaFlareSolverr(url) {';
const endMarker = '  async fetchText(url, headers = {}) {';
const start = hp.indexOf(startMarker);
const end = hp.indexOf(endMarker);
if (start === -1 || end === -1 || end <= start) {
  console.error('markers not found', { start, end });
  process.exit(1);
}

const newMethod = `  async fetchViaFlareSolverr(url) {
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

`;

hp = hp.slice(0, start) + newMethod + hp.slice(end);
fs.writeFileSync(path, hp);
console.log('OK patched http-provider.js with Bearer auth');
