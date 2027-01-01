module.exports = {
  id: 'org.cxx7.csar.stremio',
  version: '1.0.0',
  name: 'CS-AR Stremio',
  description: 'إضافة عربية لـ Stremio مبنية على سجل مصادر قابل للتوسع من مشروع cs-ar',
  resources: ['catalog', 'meta', 'stream'],
  types: ['movie', 'series'],
  catalogs: [
    {
      type: 'movie',
      id: 'csar-movies',
      name: 'أفلام CS-AR',
      extra: [{ name: 'search', isRequired: false }]
    },
    {
      type: 'series',
      id: 'csar-series',
      name: 'مسلسلات CS-AR',
      extra: [{ name: 'search', isRequired: false }]
    }
  ],
  idPrefixes: ['tt', 'csar:']
};
