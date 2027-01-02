const fs = require('fs');
const p = 'src/providers/index.js';
let s = fs.readFileSync(p, 'utf8');

if (s.includes("id: 'krmzy'")) {
  console.log('SKIP already has candidates');
  process.exit(0);
}

const marker = "  { id: 'egydead', name: 'EgyDead', reason: 'Pending live domain / adapter verification' },\n];";
if (!s.includes(marker)) {
  console.error('TARGET_SOURCES marker not found');
  process.exit(1);
}

const addition = `  { id: 'egydead', name: 'EgyDead', reason: 'Pending live domain / adapter verification' },
  { id: 'krmzy', name: 'Krmzy', reason: 'Candidate from env URL' },
  { id: 'eishk', name: 'Eishk', reason: 'Candidate from env URL' },
  { id: 'alooy', name: 'AlooyTV', reason: 'Candidate from env URL' },
  { id: 'bee', name: 'Miruro', reason: 'Candidate from env URL' },
  { id: 'meowtv', name: 'MeowTV', reason: 'Candidate from env URL' },
  { id: 'animerift', name: 'AnimeRift', reason: 'Candidate from env URL' },
];`;

s = s.replace(marker, addition);
fs.writeFileSync(p, s);
console.log('OK added 6 candidate providers');
