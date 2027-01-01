const PROVIDER_STATES = Object.freeze({
  ACTIVE: 'ACTIVE',
  DISABLED: 'DISABLED',
  NOT_IMPLEMENTED: 'NOT_IMPLEMENTED',
  ERROR: 'ERROR'
});

class BaseProvider {
  constructor({ id, name, state = PROVIDER_STATES.NOT_IMPLEMENTED, reason = '' }) {
    this.id = id;
    this.name = name;
    this.state = state;
    this.reason = reason;
    this.lastError = null;
    this.latencyMs = null;
  }

  async search() {
    return [];
  }

  async getMeta() {
    return null;
  }

  async getStreams() {
    return [];
  }
}

module.exports = { BaseProvider, PROVIDER_STATES };
