const { BaseProvider, PROVIDER_STATES } = require('./base-provider');
const { ProviderRegistry } = require('./registry');

const TARGET_SOURCES = [
  { id: 'faselhd', name: 'FaselHD', reason: 'لم يُنفذ بعد؛ يتطلب التحقق من النطاق الحالي واختبارات التكامل' },
  { id: 'akwam', name: 'Akwam', reason: 'لم يُنفذ بعد؛ يتطلب التحقق من البنية الحالية واختبارات التكامل' },
  { id: 'cimacloud', name: 'CimaCloud', reason: 'لم يُنفذ بعد؛ يعتمد على روابط ومستخرجات خارجية في Kotlin' },
  { id: 'animeslayer', name: 'AnimeSlayer', reason: 'لم يُنفذ بعد؛ يتطلب التحقق من واجهات الوصول واختبارات التكامل' },
  { id: 'arabseed', name: 'ArabSeed', reason: 'لم يُنفذ بعد؛ يتطلب التحقق من النطاق واختبارات التكامل' },
  { id: 'stardima', name: 'StarDima', reason: 'لم يُنفذ بعد؛ يتطلب التحقق من البنية واختبارات التكامل' },
  { id: 'egydead', name: 'EgyDead', reason: 'لم يُنفذ بعد؛ يتطلب التحقق من النطاق والمستخرجات واختبارات التكامل' }
];

function createDefaultRegistry() {
  const registry = new ProviderRegistry();
  for (const src of TARGET_SOURCES) {
    registry.register(
      new BaseProvider({
        id: src.id,
        name: src.name,
        state: PROVIDER_STATES.NOT_IMPLEMENTED,
        reason: src.reason
      })
    );
  }
  return registry;
}

module.exports = { createDefaultRegistry, TARGET_SOURCES };
