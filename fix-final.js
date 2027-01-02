const fs = require('fs');

function replaceBetween(str, startMarker, endMarker, replacement, label) {
  const s = str.indexOf(startMarker);
  const e = str.indexOf(endMarker, s + startMarker.length);
  if (s === -1 || e === -1) {
    console.error('marker not found:', label, { s, e });
    process.exit(1);
  }
  return str.slice(0, s) + replacement + str.slice(e);
}

// 1) search.js: رفع مهلة البحث إلى 25 ثانية
let sp = fs.readFileSync('src/services/search.js', 'utf8');
if (sp.includes('timeoutMs = 4000')) {
  sp = sp.replace('timeoutMs = 4000', 'timeoutMs = Number(process.env.SEARCH_TIMEOUT_MS) || 25000');
  fs.writeFileSync('src/services/search.js', sp);
  console.log('OK search.js timeout=25000');
} else if (sp.includes('SEARCH_TIMEOUT_MS')) {
  console.log('SKIP search.js');
} else {
  console.error('timeoutMs marker missing in search.js'); process.exit(1);
}

// 2) registry.js: عدم تحويل المزوّد إلى ERROR عند فشل مؤقت
let rg = fs.readFileSync('src/providers/registry.js', 'utf8');
const oldReg = `    if (error) {
      provider.lastError = String(error.message || error).slice(0, 200);
      if (provider.state === PROVIDER_STATES.ACTIVE) {
        provider.state = PROVIDER_STATES.ERROR;
      }
    } else {
      provider.lastError = null;
    }`;
const newReg = `    if (error) {
      provider.lastError = String(error.message || error).slice(0, 200);
    } else {
      provider.lastError = null;
    }`;
if (rg.includes(oldReg)) {
  rg = rg.replace(oldReg, newReg);
  fs.writeFileSync('src/providers/registry.js', rg);
  console.log('OK registry.js keep ACTIVE');
} else if (rg.includes('provider.lastError = null;')) {
  console.log('SKIP registry.js');
} else {
  console.error('registry block missing'); process.exit(1);
}

// 3) http-provider.js: جعل debugSearch يستخدم FlareSolverr/Trawl عند 403
let hp = fs.readFileSync('src/providers/adapters/http-provider.js', 'utf8');
const dbgStart = "  async debugSearch(input, maybeType = 'movie') {";
const dbgEnd = "  async search(input, maybeType = 'movie') {";
const newDebug = `  async debugSearch(input, maybeType = 'movie') {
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

`;
hp = replaceBetween(hp, dbgStart, dbgEnd, newDebug, 'debugSearch');
fs.writeFileSync('src/providers/adapters/http-provider.js', hp);
console.log('OK http-provider.js debugSearch uses solver');

// 4) server.js: إضافة /debug/solver لفحص الوصول إلى النفق من Render
let srv = fs.readFileSync('src/server.js', 'utf8');
if (!srv.includes('/debug/solver')) {
  const marker = "app.get('/debug/search'";
  if (!srv.includes(marker)) { console.error('server marker missing'); process.exit(1); }
  const route = `app.get('/debug/solver', async (req, res) => {
  try {
    const providerId = String(req.query.provider || 'faselhd').toLowerCase();
    const provider = registry.providers.get(providerId);
    const solverUrl = provider && typeof provider.getFlareSolverrUrl === 'function'
      ? provider.getFlareSolverrUrl()
      : String(process.env.FLARESOLVERR_URL || '').replace(/\\/+$/, '');
    if (!solverUrl) return res.status(400).json({ error: 'FLARESOLVERR_URL not configured' });
    const started = Date.now();
    const r = await fetch(solverUrl + '/health', { signal: AbortSignal.timeout(30000) });
    const text = await r.text();
    res.json({ solverUrl, status: r.status, ok: r.ok, body: text.slice(0, 500), tookMs: Date.now() - started });
  } catch (err) {
    res.status(500).json({ error: String(err.message || err) });
  }
});

`;
  srv = srv.replace(marker, route + marker);
  fs.writeFileSync('src/server.js', srv);
  console.log('OK server.js added /debug/solver');
} else {
  console.log('SKIP server.js already has /debug/solver');
}
