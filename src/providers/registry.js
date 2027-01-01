const { PROVIDER_STATES } = require('./base-provider');

class ProviderRegistry {
  constructor() {
    this.providers = new Map();
  }

  register(provider) {
    this.providers.set(provider.id, provider);
  }

  setState(id, state, reason = '') {
    const provider = this.providers.get(id);
    if (!provider) return false;
    provider.state = state;
    if (reason) provider.reason = reason;
    return true;
  }

  recordResult(id, latencyMs, error = null) {
    const provider = this.providers.get(id);
    if (!provider) return;
    provider.latencyMs = latencyMs;
    if (error) {
      provider.lastError = String(error.message || error).slice(0, 200);
      if (provider.state === PROVIDER_STATES.ACTIVE) {
        provider.state = PROVIDER_STATES.ERROR;
      }
    } else {
      provider.lastError = null;
    }
  }

  list() {
    return Array.from(this.providers.values()).map((p) => ({
      id: p.id,
      name: p.name,
      state: p.state,
      reason: p.reason,
      latencyMs: p.latencyMs,
      lastError: p.lastError
    }));
  }

  activeProviders() {
    return Array.from(this.providers.values()).filter(
      (p) => p.state === PROVIDER_STATES.ACTIVE
    );
  }
}

module.exports = { ProviderRegistry };
