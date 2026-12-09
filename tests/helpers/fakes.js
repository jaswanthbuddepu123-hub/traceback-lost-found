export class FakeRepository {
  constructor() {
    this.items = new Map();
    this.secrets = new Map();
    this.logs = [];
    this.claims = [];
    this.matches = new Map();
    this.notifications = new Map();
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
  async findLockedFoundIdsForReporter(uid) {
    return new Set(this.claims
      .filter((claim) => claim.claimantUid === uid && claim.state === "Rejected_Locked")
      .map((claim) => claim.foundItemId));
  }
  async listMatches() { return [...this.matches.values()].map((match) => ({ ...match })); }
  async getMatch(id) { return this.matches.has(id) ? { ...this.matches.get(id) } : null; }
  async saveMatch(match) { this.matches.set(match.id, { ...match }); return { ...match }; }
  async updateMatch(id, changes) {
    if (!this.matches.has(id)) return null;
    const updated = { ...this.matches.get(id), ...changes };
    this.matches.set(id, updated);
    return { ...updated };
  }
  async createNotification(notification) {
    const id = notification.id || `notification-${this.notifications.size + 1}`;
    const value = { ...notification, id };
    this.notifications.set(id, value);
    return { ...value };
  }
  async listNotifications() { return [...this.notifications.values()].map((notification) => ({ ...notification })); }
  async getNotification(id) { return this.notifications.has(id) ? { ...this.notifications.get(id) } : null; }
  async updateNotificationRead(id, read) {
    if (!this.notifications.has(id)) return null;
    const updated = { ...this.notifications.get(id), read: Boolean(read) };
    this.notifications.set(id, updated);
    return { ...updated };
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
  async readImageBuffer(path) { return this.files.get(path)?.buffer || null; }
}

export class FakeGemini {
  constructor(profile = null, comparison = null) {
    this.profile = profile;
    this.comparison = comparison;
    this.calls = 0;
    this.comparisonCalls = 0;
  }
  async extractItemProfile() {
    this.calls += 1;
    return this.profile;
  }
  async compareItems() {
    this.comparisonCalls += 1;
    return this.comparison;
  }
}
