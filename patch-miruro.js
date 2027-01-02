const fs = require('fs');
const p = 'src/providers/adapters/http-provider.js';
let s = fs.readFileSync(p, 'utf8');

// 1) قبول /info/ في hasItemPath
const oldItemPath = '(?:\\/(?:movies|series|episodes|anime|watch|video)\\/[^/?#]+';
const newItemPath = '(?:\\/(?:movies|series|episodes|anime|watch|video|info)\\/[^/?#]+';
if (!s.includes(oldItemPath)) {
  console.error('hasItemPath marker missing');
  process.exit(1);
}
s = s.replace(oldItemPath, newItemPath);

// 2) منح نقاط لـ /info/ في scoreCandidate
const oldScore = 'if (/\\/(watch|video|episode|movie|series|anime)\\/[^/]+/i.test(path)) score += 3;';
const newScore = 'if (/\\/(watch|video|episode|movie|series|anime|info)\\/[^/]+/i.test(path)) score += 3;';
if (!s.includes(oldScore)) {
  console.error('scoreCandidate marker missing');
  process.exit(1);
}
s = s.replace(oldScore, newScore);

// 3) تقديم /search?q= لتفادي Cloudflare على ?s=
const oldUrls = `    return [
      \`\${baseUrl}/?s=\${q}&post_type=\${typeParam}\`,
      \`\${baseUrl}/?s=\${q}\`,
      \`\${baseUrl}/search/\${q}\`,
      \`\${baseUrl}/search?q=\${q}\`,
    ];`;
const newUrls = `    return [
      \`\${baseUrl}/search?q=\${q}\`,
      \`\${baseUrl}/?s=\${q}&post_type=\${typeParam}\`,
      \`\${baseUrl}/?s=\${q}\`,
      \`\${baseUrl}/search/\${q}\`,
    ];`;
if (!s.includes(oldUrls)) {
  console.error('buildSearchUrls marker missing');
  process.exit(1);
}
s = s.replace(oldUrls, newUrls);

fs.writeFileSync(p, s);
console.log('OK patched http-provider.js for /info/ + search?q= priority');
