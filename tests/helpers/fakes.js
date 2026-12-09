export class FakeRepository {
  constructor() {
    this.items = new Map();
    this.secrets = new Map();
    this.logs = [];
    this.claims = [];
  }
  async createItem(item) { this.items.set(item.id, { ...item }); return { ...this.items.get(item.id) }; }
  async getItem(id) { return this.items.has(id) ? { ...this.items.get(id) } : null; }
  async listItems(filters = {}) {
    let rows = [...this.items.values()];
    if (filters.polarity) rows = rows.filter((item) => item.polarity === filters.polarity);
    if (filters.category) rows = rows.filter((item) => item.category === filters.category);
    if (filters.state) rows = rows.filter((item) => item.state === filters.state);
    if (filters.mineOnly || filters.reporterUid) rows = rows.filter((item) => item.reporterUid === filters.reporterUid);
    return rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  async updateItemState(id, state) {
    if (!this.items.has(id)) return null;
    const item = { ...this.items.get(id), state, updatedAt: Date.now() };
    this.items.set(id, item);
    return { ...item };
  }
  async saveItemSecret(id, secret) { const value = { itemId: id, ...secret }; this.secrets.set(id, value); return { ...value }; }
  async getItemSecret(id) { return this.secrets.has(id) ? { ...this.secrets.get(id) } : null; }
  async addAgentLog(log) { this.logs.push({ ...log, id: `log-${this.logs.length + 1}` }); return this.logs.at(-1); }
  async findVerifiedClaimForItem(itemId, uid) {
    return this.claims.find((claim) => claim.foundItemId === itemId && claim.claimantUid === uid && claim.state === "Verified") || null;
  }
}

export class FakeStorage {
  constructor() { this.files = new Map(); }
  async uploadImage(buffer, contentType, itemId) {
    const path = `items/${itemId}/fake-image`;
    this.files.set(path, { buffer, contentType });
    return path;
  }
  async readImageStream(path) { return this.files.get(path)?.buffer || null; }
}

export class FakeGemini {
  constructor(profile = null) { this.profile = profile; this.calls = 0; }
  async extractItemProfile() {
    this.calls += 1;
    return this.profile;
  }
}
