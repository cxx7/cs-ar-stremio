const fs = require('fs');
let p = 'src/providers/adapters/miruro-provider.js';
let s = fs.readFileSync(p, 'utf8');

if (!s.includes('poster: item.poster')) {
  s = s.replace(
    /        name: cleanTitle\(rawTitle\),\n        url: item\.url,\n        provider: this\.id,/,
    "        name: cleanTitle(rawTitle),\n        url: item.url,\n        poster: item.poster || undefined,\n        provider: this.id,"
  );
}
if (!s.includes('queryTokens')) {
  s = s.replace(
    "    for (const item of items) {\n      const rawTitle = item.title;\n      if (!matchType(rawTitle, type)) continue;",
    "    const queryTokens = String(query).toLowerCase().split(/\\s+/).filter(Boolean);\n\n    for (const item of items) {\n      const rawTitle = item.title;\n      if (!matchType(rawTitle, type)) continue;\n      const hay = (rawTitle + ' ' + item.url).toLowerCase();\n      if (queryTokens.length && !queryTokens.every((t) => hay.includes(t))) continue;"
  );
}
s = s.split("'Bee/Miruro'").join("'Bee'");
s = s.replace("titleParts.push('EP ' + ep);", "if (type === 'series') titleParts.push('EP ' + ep);");
fs.writeFileSync(p, s);

let hp = 'src/providers/adapters/http-provider.js';
let h = fs.readFileSync(hp, 'utf8');
if (!h.includes('poster: item.poster || undefined')) {
  h = h.replace(
    /          name: item\.title,\n          url: item\.url,\n          provider: this\.id,/,
    "          name: item.title,\n          url: item.url,\n          poster: item.poster || undefined,\n          provider: this.id,"
  );
}
if (!h.includes('let poster = null;')) {
  h = h.replace(
    /      links\.push\(\{\n        url: absUrl,\n        title: text,\n        score: this\.scoreCandidate\(urlObj, text, type\),\n      \}\);/,
    "      let poster = null;\n      const imgMatch = match[2].match(/<img[^>]+(?:data-src|src)=[\"']([^\"']+)[\"']/i);\n      if (imgMatch) poster = this.normalizeUrl(imgMatch[1], baseUrl);\n\n      links.push({\n        url: absUrl,\n        title: text,\n        poster,\n        score: this.scoreCandidate(urlObj, text, type),\n      });"
  );
}
fs.writeFileSync(hp, h);
console.log('OK verified miruro & http-provider');
