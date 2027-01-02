const fs = require('fs');
const p = 'src/providers/adapters/miruro-provider.js';
let s = fs.readFileSync(p, 'utf8');

// 1) تحسين اختيار البوستر وتجاهل أيقونة Miruro العامة
const oldPosterBlock = `    let poster = null;
    const ogRe1 = /<meta[^>]+(?:property|name)=["']og:image["'][^>]+content=["']([^"']+)["']/i;
    const ogRe2 = /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:image["']/i;
    const m1 = html.match(ogRe1) || html.match(ogRe2);
    if (m1) poster = decodeHtmlEntities(m1[1]);`;

const newPosterBlock = `    let poster = null;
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
      (u) => u && !/icon-output\\.png/i.test(u) && !/miruro\\.tv\\/icon/i.test(u)
    );
    if (filteredImages.length > 0) {
      poster = filteredImages.find((u) => /anilist|cdn|banner|cover|poster/i.test(u)) || filteredImages[0];
    }
    if (!poster) {
      const anilistImg = html.match(/https?:\\/\\/[^"'\\s]+anilistcdn[^"'\\s]+/i);
      if (anilistImg) poster = anilistImg[0];
    }`;

if (!s.includes(oldPosterBlock)) {
  console.error('poster block marker missing');
  process.exit(1);
}
s = s.replace(oldPosterBlock, newPosterBlock);

// 2) إصلاح تكرار HLS في عنوان الرابط
const oldTitle = `      const quality = qualityMatch ? qualityMatch[1] : (isHls ? 'HLS' : 'MP4');
      streams.push({
        name: 'Bee/Miruro',
        title: \`\${isHls ? 'HLS' : 'MP4'} • \${quality} • EP \${ep}\`,`;

const newTitle = `      const quality = qualityMatch ? qualityMatch[1] : null;
      const formatLabel = isHls ? 'HLS' : 'MP4';
      const titleParts = [formatLabel];
      if (quality && quality.toLowerCase() !== formatLabel.toLowerCase()) titleParts.push(quality);
      titleParts.push('EP ' + ep);
      streams.push({
        name: 'Bee/Miruro',
        title: titleParts.join(' • '),`;

if (!s.includes(oldTitle)) {
  console.error('stream title marker missing');
  process.exit(1);
}
s = s.replace(oldTitle, newTitle);

fs.writeFileSync(p, s);
console.log('OK patched miruro-provider.js (poster + stream title)');
