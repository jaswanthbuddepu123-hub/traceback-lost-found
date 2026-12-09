import crypto from "node:crypto";
import { applyVerificationResult, canTransitionClaim, canTransitionItem } from "../domain/stateMachine.js";
import { MAX_PIN_ATTEMPTS } from "../domain/pin.js";

const ACTIVE_CLAIM_STATES = new Set(["Pending_Questions", "Verifying", "Verified", "Handover_Scheduled"]);

function copy(value) {
  return structuredClone(value);
}

export function createMemoryServices() {
  const items = new Map();
  const secrets = new Map();
  const claims = new Map();
  const matches = new Map();
  const notifications = new Map();
  const logs = new Map();
  const images = new Map();

  const repository = {
    async createItem(item) {
      const id = item.id || `${item.polarity === "FOUND" ? "F" : "L"}-${crypto.randomUUID()}`;
      const document = { ...copy(item), id, createdAt: item.createdAt ?? Date.now(), updatedAt: Date.now() };
      items.set(id, document);
      return copy(document);
    },
    async getItem(id) {
      return items.has(id) ? copy(items.get(id)) : null;
    },
    async listItems(filters = {}) {
      let rows = [...items.values()];
      if (filters.polarity) rows = rows.filter((item) => item.polarity === filters.polarity);
      if (filters.category) rows = rows.filter((item) => item.category === filters.category);
      if (filters.state) rows = rows.filter((item) => item.state === filters.state);
      if (filters.mineOnly && filters.reporterUid) {
        rows = rows.filter((item) => item.reporterUid === filters.reporterUid);
      }
      return copy(rows.sort((left, right) => (right.createdAt || 0) - (left.createdAt || 0)));
    },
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
        items: copy(page),
        nextCursor: rows.length > limit ? page.at(-1)?.id || null : null,
        invalidCursor: false
      };
    },
    async getFeedSummary() {
      const all = [...items.values()];
      return {
        lost: all.filter((item) => item.polarity === "LOST").length,
        found: all.filter((item) => item.polarity === "FOUND").length,
        matched: all.filter((item) => ["Candidate_Matched", "Claim_Verified"].includes(item.state)).length,
        returned: all.filter((item) => item.state === "Handed_Over").length
      };
    },
    async updateItemState(id, state) {
      const current = items.get(id);
      if (!current) return null;
      const updated = { ...current, state, updatedAt: Date.now() };
      items.set(id, updated);
      return copy(updated);
    },
    async saveItemSecret(id, secret) {
      const document = { itemId: id, ...copy(secret), createdAt: Date.now() };
      secrets.set(id, document);
      return copy(document);
    },
    async getItemSecret(id) {
      return secrets.has(id) ? copy(secrets.get(id)) : null;
    },
    async addAgentLog(log) {
      const id = log.id || crypto.randomUUID();
      const document = { ...copy(log), id, createdAt: log.createdAt ?? Date.now() };
      logs.set(id, document);
      return copy(document);
    },
    async findVerifiedClaimForItem(itemId, uid) {
      const claim = [...claims.values()].find((entry) =>
        entry.foundItemId === itemId &&
        entry.claimantUid === uid &&
        ["Verified", "Handover_Scheduled", "Completed"].includes(entry.state)
      );
      return claim ? copy(claim) : null;
    },
    async findLockedFoundIdsForReporter(uid) {
      return new Set([...claims.values()]
        .filter((claim) => claim.claimantUid === uid && claim.state === "Rejected_Locked")
        .map((claim) => claim.foundItemId)
        .filter((id) => typeof id === "string"));
    },
    async listClaims() {
      return copy([...claims.values()]);
    },
    async getClaim(id) {
      return claims.has(id) ? copy(claims.get(id)) : null;
    },
    async findActiveClaim(claimantUid, foundItemId) {
      const claim = [...claims.values()].find((entry) =>
        entry.claimantUid === claimantUid &&
        entry.foundItemId === foundItemId &&
        ACTIVE_CLAIM_STATES.has(entry.state)
      );
      return claim ? copy(claim) : null;
    },
    async createClaimIfNoActive(claim) {
      const active = [...claims.values()].find((entry) =>
        entry.claimantUid === claim.claimantUid &&
        entry.foundItemId === claim.foundItemId &&
        ACTIVE_CLAIM_STATES.has(entry.state)
      );
      if (active) return { claim: copy(active), created: false };
      const saved = copy(claim);
      claims.set(saved.id, saved);
      return { claim: copy(saved), created: true };
    },
    async saveClaim(claim) {
      claims.set(claim.id, copy(claim));
      return copy(claim);
    },
    async updateClaim(id, changes) {
      const current = claims.get(id);
      if (!current) return null;
      const updated = { ...current, ...copy(changes) };
      claims.set(id, updated);
      return copy(updated);
    },
    async recordClaimAttempt(id, { passed, verdicts, internalReasons, now = Date.now() }) {
      const claim = claims.get(id);
      if (!claim) return null;
      if (claim.state !== "Verifying") {
        const error = new Error("Claim is no longer available for verification.");
        error.statusCode = claim.state === "Rejected_Locked" ? 423 : 409;
        throw error;
      }
      const result = applyVerificationResult(claim, passed);
      if (!canTransitionClaim(claim.state, result.state)) {
        const error = new Error("Claim cannot transition to the verification result.");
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
      claims.set(id, updated);
      return copy(updated);
    },
    async recordPinFailure(id, now = Date.now()) {
      const claim = claims.get(id);
      if (!claim) return null;
      const pinAttempts = claim.pinAttempts || 0;
      if (pinAttempts >= MAX_PIN_ATTEMPTS) {
        const error = new Error("Too many wrong PIN entries. Ask staff to review.");
        error.statusCode = 423;
        throw error;
      }
      const updated = { ...claim, pinAttempts: pinAttempts + 1, updatedAt: now };
      claims.set(id, updated);
      return copy(updated);
    },
    async completeHandover(id, now = Date.now()) {
      const claim = claims.get(id);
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
      const itemRows = itemIds.map((itemId) => items.get(itemId));
      if (itemRows.some((item) => !item || (item.state !== "Handed_Over" && !canTransitionItem(item.state, "Handed_Over")))) {
        const error = new Error("An item cannot be marked as handed over.");
        error.statusCode = 409;
        throw error;
      }
      const updatedClaim = { ...claim, state: "Completed", completedAt: now, updatedAt: now };
      claims.set(id, updatedClaim);
      const updatedItems = itemIds.map((itemId) => {
        const updated = { ...items.get(itemId), state: "Handed_Over", updatedAt: now };
        items.set(itemId, updated);
        return updated;
      });
      return { claim: copy(updatedClaim), items: copy(updatedItems) };
    },
    async deleteSeedData() {
      const seedItemIds = new Set([...items.values()].filter((item) => item.isSeed).map((item) => item.id));
      const seedClaimIds = new Set([...claims.values()].filter((claim) => claim.isSeed).map((claim) => claim.id));
      for (const id of seedItemIds) items.delete(id);
      for (const [id, secret] of secrets) {
        if (secret.isSeed || seedItemIds.has(secret.itemId)) secrets.delete(id);
      }
      for (const id of seedClaimIds) claims.delete(id);
      for (const [id, match] of matches) {
        if (match.isSeed || seedItemIds.has(match.lostItemId) || seedItemIds.has(match.foundItemId)) matches.delete(id);
      }
      for (const [id, notification] of notifications) {
        if (notification.isSeed || seedItemIds.has(notification.relatedItemId) ||
            seedClaimIds.has(notification.relatedClaimId)) notifications.delete(id);
      }
      for (const [id, log] of logs) {
        if (log.isSeed || seedItemIds.has(log.itemId) || seedClaimIds.has(log.claimId)) logs.delete(id);
      }
    },
    async listAgentLogs(limit = 50) {
      return copy([...logs.values()]
        .sort((left, right) => (right.createdAt || 0) - (left.createdAt || 0))
        .slice(0, limit));
    },
    async listMatches() {
      return copy([...matches.values()]);
    },
    async getMatch(id) {
      return matches.has(id) ? copy(matches.get(id)) : null;
    },
    async saveMatch(match) {
      matches.set(match.id, copy(match));
      return copy(match);
    },
    async updateMatch(id, changes) {
      const current = matches.get(id);
      if (!current) return null;
      const updated = { ...current, ...copy(changes) };
      matches.set(id, updated);
      return copy(updated);
    },
    async createNotification(notification) {
      const id = notification.id || crypto.randomUUID();
      const document = { ...copy(notification), id };
      notifications.set(id, document);
      return copy(document);
    },
    async listNotifications() {
      return copy([...notifications.values()]);
    },
    async getNotification(id) {
      return notifications.has(id) ? copy(notifications.get(id)) : null;
    },
    async updateNotificationRead(id, read) {
      const current = notifications.get(id);
      if (!current) return null;
      const updated = { ...current, read: Boolean(read) };
      notifications.set(id, updated);
      return copy(updated);
    }
  };

  const storage = {
    async uploadImage(buffer, contentType, itemId) {
      if (!Buffer.isBuffer(buffer)) throw new TypeError("Image buffer is required.");
      const extension = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
      const path = `items/${itemId}/${crypto.randomUUID()}.${extension}`;
      images.set(path, { buffer: Buffer.from(buffer), contentType });
      return path;
    },
    async readImageStream(path) {
      const image = images.get(path);
      return image ? Buffer.from(image.buffer) : null;
    },
    async readImageBuffer(path) {
      const image = images.get(path);
      return image ? Buffer.from(image.buffer) : null;
    }
  };

  return { repository, storage };
}
