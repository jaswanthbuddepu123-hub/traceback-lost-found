import { applyVerificationResult, canTransitionClaim, canTransitionItem } from "../../src/domain/stateMachine.js";
import { MAX_PIN_ATTEMPTS } from "../../src/domain/pin.js";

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
  async listItemsPage(filters = {}) {
    let rows = await this.listItems(filters);
    if (filters.cursor) {
      const index = rows.findIndex((item) => item.id === filters.cursor);
      if (index < 0) return { items: [], nextCursor: null, invalidCursor: true };
      rows = rows.slice(index + 1);
    }
    const limit = filters.limit ?? 20;
    const page = rows.slice(0, limit);
    return {
      items: page,
      nextCursor: rows.length > limit ? page.at(-1)?.id || null : null,
      invalidCursor: false
    };
  }
  async getFeedSummary() {
    const items = [...this.items.values()];
    return {
      lost: items.filter((item) => item.polarity === "LOST").length,
      found: items.filter((item) => item.polarity === "FOUND").length,
      matched: items.filter((item) => ["Candidate_Matched", "Claim_Verified"].includes(item.state)).length,
      returned: items.filter((item) => item.state === "Handed_Over").length
    };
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
    return this.claims.find((claim) => claim.foundItemId === itemId && claim.claimantUid === uid && ["Verified", "Handover_Scheduled", "Completed"].includes(claim.state)) || null;
  }
  async findLockedFoundIdsForReporter(uid) {
    return new Set(this.claims
      .filter((claim) => claim.claimantUid === uid && claim.state === "Rejected_Locked")
      .map((claim) => claim.foundItemId));
  }
  async listClaims() { return this.claims.map((claim) => ({ ...claim })); }
  async getClaim(id) {
    const claim = this.claims.find((entry) => entry.id === id);
    return claim ? { ...claim } : null;
  }
  async findActiveClaim(claimantUid, foundItemId) {
    const claim = this.claims.find((claim) =>
      claim.claimantUid === claimantUid && claim.foundItemId === foundItemId &&
      ["Pending_Questions", "Verifying", "Verified", "Handover_Scheduled"].includes(claim.state)
    ) || null;
    return claim ? { ...claim } : null;
  }
  async createClaimIfNoActive(claim) {
    const active = this.claims.find((entry) =>
      entry.claimantUid === claim.claimantUid && entry.foundItemId === claim.foundItemId &&
      ["Pending_Questions", "Verifying", "Verified", "Handover_Scheduled"].includes(entry.state)
    );
    if (active) return { claim: active, created: false };
    const saved = { ...claim };
    this.claims.push(saved);
    return { claim: saved, created: true };
  }
  async saveClaim(claim) {
    const index = this.claims.findIndex((entry) => entry.id === claim.id);
    if (index < 0) this.claims.push({ ...claim });
    else this.claims[index] = { ...claim };
    return { ...claim };
  }
  async updateClaim(id, changes) {
    const index = this.claims.findIndex((claim) => claim.id === id);
    if (index < 0) return null;
    this.claims[index] = { ...this.claims[index], ...changes };
    return { ...this.claims[index] };
  }
  async recordClaimAttempt(id, { passed, verdicts, internalReasons, now = Date.now() }) {
    const claim = this.claims.find((entry) => entry.id === id);
    if (!claim) return null;
    if (claim.state !== "Verifying") {
      const error = new Error("Claim is no longer available for verification.");
      error.statusCode = claim.state === "Rejected_Locked" ? 423 : 409;
      throw error;
    }
    const result = applyVerificationResult(claim, passed);
    if (!canTransitionClaim(claim.state, result.state)) {
      const error = new Error("Invalid claim transition.");
      error.statusCode = 409;
      throw error;
    }
    const updated = {
      ...claim,
      ...result,
      attemptHistory: [
        ...(claim.attemptHistory || []),
        { attemptNo: result.attemptsUsed, verdicts, internalReasons, passed, ts: now }
      ],
      updatedAt: now
    };
    this.claims[this.claims.findIndex((entry) => entry.id === id)] = updated;
    return { ...updated };
  }
  async recordPinFailure(id, now = Date.now()) {
    const claim = this.claims.find((entry) => entry.id === id);
    if (!claim) return null;
    const pinAttempts = claim.pinAttempts || 0;
    if (pinAttempts >= MAX_PIN_ATTEMPTS) {
      const error = new Error("Too many wrong PIN entries. Ask staff to review.");
      error.statusCode = 423;
      throw error;
    }
    const updated = { ...claim, pinAttempts: pinAttempts + 1, updatedAt: now };
    this.claims[this.claims.findIndex((entry) => entry.id === id)] = updated;
    return { ...updated };
  }
  async completeHandover(id, now = Date.now()) {
    const claim = this.claims.find((entry) => entry.id === id);
    if (!claim) return null;
    if ((claim.pinAttempts || 0) >= MAX_PIN_ATTEMPTS) {
      const error = new Error("Too many wrong PIN entries. Ask staff to review.");
      error.statusCode = 423;
      throw error;
    }
    let nextState = claim.state;
    if (nextState === "Verified" && canTransitionClaim(nextState, "Handover_Scheduled")) {
      nextState = "Handover_Scheduled";
    }
    if (nextState !== "Handover_Scheduled" || !canTransitionClaim(nextState, "Completed")) {
      const error = new Error("Claim cannot be completed.");
      error.statusCode = 409;
      throw error;
    }
    const itemIds = [...new Set([claim.lostItemId, claim.foundItemId].filter(Boolean))];
    const items = itemIds.map((itemId) => this.items.get(itemId));
    if (items.some((item) => !item || (item.state !== "Handed_Over" && !canTransitionItem(item.state, "Handed_Over")))) {
      const error = new Error("An item cannot be marked as handed over.");
      error.statusCode = 409;
      throw error;
    }
    const updatedClaim = { ...claim, state: "Completed", completedAt: now, updatedAt: now };
    this.claims[this.claims.findIndex((entry) => entry.id === id)] = updatedClaim;
    const updatedItems = itemIds.map((itemId) => {
      const item = { ...this.items.get(itemId), state: "Handed_Over", updatedAt: now };
      this.items.set(itemId, item);
      return item;
    });
    return { claim: { ...updatedClaim }, items: updatedItems };
  }
  async deleteSeedData() {
    const seedIds = new Set([...this.items.values()].filter((item) => item.isSeed).map((item) => item.id));
    for (const id of seedIds) this.items.delete(id);
    for (const [id, secret] of this.secrets) if (secret.isSeed || seedIds.has(secret.itemId)) this.secrets.delete(id);
    const seedClaimIds = new Set(this.claims.filter((claim) => claim.isSeed).map((claim) => claim.id));
    this.claims = this.claims.filter((claim) => !claim.isSeed);
    for (const [id, match] of this.matches) {
      if (match.isSeed || seedIds.has(match.lostItemId) || seedIds.has(match.foundItemId)) this.matches.delete(id);
    }
    for (const [id, notice] of this.notifications) {
      if (notice.isSeed || seedIds.has(notice.relatedItemId) || seedClaimIds.has(notice.relatedClaimId)) this.notifications.delete(id);
    }
    this.logs = this.logs.filter((log) => !log.isSeed && !seedIds.has(log.itemId) && !seedClaimIds.has(log.claimId));
  }
  async listAgentLogs(limit = 50) {
    return this.logs.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, limit);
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
