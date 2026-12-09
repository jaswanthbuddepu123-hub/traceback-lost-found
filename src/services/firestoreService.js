import crypto from "node:crypto";
import { applyVerificationResult, canTransitionClaim, canTransitionItem } from "../domain/stateMachine.js";
import { MAX_PIN_ATTEMPTS } from "../domain/pin.js";

const ACTIVE_CLAIM_STATES = new Set(["Pending_Questions", "Verifying", "Verified", "Handover_Scheduled"]);

export function createFirestoreService({ db }) {
  if (!db) throw new TypeError("Firestore db is required.");
  function collection(name) { return db.collection(name); }
  async function createItem(item) {
    const id = item.id || (item.polarity === "FOUND" ? "F-" : "L-") + crypto.randomUUID();
    const document = { ...item, id, createdAt: item.createdAt ?? Date.now(), updatedAt: Date.now() };
    await collection("items").doc(id).set(document);
    return document;
  }
  async function getItem(itemId) {
    const snapshot = await collection("items").doc(itemId).get();
    return snapshot.exists ? { id: snapshot.id, ...snapshot.data() } : null;
  }
  async function listItems(filters = {}) {
    const snapshot = await collection("items").get();
    let rows = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    if (filters.polarity) rows = rows.filter((item) => item.polarity === filters.polarity);
    if (filters.category) rows = rows.filter((item) => item.category === filters.category);
    if (filters.state) rows = rows.filter((item) => item.state === filters.state);
    if (filters.mineOnly && filters.reporterUid) rows = rows.filter((item) => item.reporterUid === filters.reporterUid);
    return rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  async function listItemsPage(filters = {}) {
    const limit = filters.limit ?? 20;
    let query = collection("items").orderBy("createdAt", "desc");
    if (filters.cursor) {
      const cursor = await collection("items").doc(filters.cursor).get();
      if (!cursor.exists) return { items: [], nextCursor: null, invalidCursor: true };
      query = query.startAfter(cursor);
    }
    const snapshot = await query.limit(limit + 1).get();
    const pageDocs = snapshot.docs.slice(0, limit);
    let items = pageDocs.map((doc) => ({ id: doc.id, ...doc.data() }));
    if (filters.polarity) items = items.filter((item) => item.polarity === filters.polarity);
    if (filters.category) items = items.filter((item) => item.category === filters.category);
    if (filters.state) items = items.filter((item) => item.state === filters.state);
    const nextCursor = snapshot.docs.length > limit ? pageDocs.at(-1)?.id || null : null;
    return { items, nextCursor, invalidCursor: false };
  }
  async function getFeedSummary() {
    const count = async (query) => (await query.count().get()).data().count;
    const [lost, found, matched, returned] = await Promise.all([
      count(collection("items").where("polarity", "==", "LOST")),
      count(collection("items").where("polarity", "==", "FOUND")),
      count(collection("items").where("state", "in", ["Candidate_Matched", "Claim_Verified"])),
      count(collection("items").where("state", "==", "Handed_Over"))
    ]);
    return { lost, found, matched, returned };
  }
  async function updateItemState(itemId, state) {
    const item = await getItem(itemId);
    if (!item) return null;
    await collection("items").doc(itemId).set({ ...item, state, updatedAt: Date.now() }, { merge: true });
    return { ...item, state, updatedAt: Date.now() };
  }
  async function saveItemSecret(itemId, secret) {
    const document = { itemId, ...secret, createdAt: Date.now() };
    await collection("item_secrets").doc(itemId).set(document);
    return document;
  }
  async function getItemSecret(itemId) {
    const snapshot = await collection("item_secrets").doc(itemId).get();
    return snapshot.exists ? snapshot.data() : null;
  }
  async function addAgentLog(log) {
    const id = crypto.randomUUID();
    const document = { id, ...log, createdAt: log.createdAt ?? Date.now() };
    await collection("agent_logs").doc(id).set(document);
    return document;
  }
  async function findVerifiedClaimForItem(itemId, uid) {
    // SIMPLE queries only: fetch one collection or a single field, then filter in code.
    // This deliberately avoids composite Firestore indexes.
    const snapshot = await collection("claims").get();
    const claim = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })).find((row) =>
      row.foundItemId === itemId &&
      row.claimantUid === uid &&
      ["Verified", "Handover_Scheduled", "Completed"].includes(row.state)
    );
    return claim || null;
  }
  async function findLockedFoundIdsForReporter(uid) {
    const snapshot = await collection("claims").get();
    return new Set(snapshot.docs
      .map((doc) => doc.data())
      .filter((claim) => claim.claimantUid === uid && claim.state === "Rejected_Locked")
      .map((claim) => claim.foundItemId)
      .filter((id) => typeof id === "string"));
  }
  async function listClaims() {
    const snapshot = await collection("claims").get();
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  }
  async function getClaim(claimId) {
    const snapshot = await collection("claims").doc(claimId).get();
    return snapshot.exists ? { id: snapshot.id, ...snapshot.data() } : null;
  }
  async function findActiveClaim(claimantUid, foundItemId) {
    const claims = await listClaims();
    return claims.find((claim) =>
      claim.claimantUid === claimantUid &&
      claim.foundItemId === foundItemId &&
      ACTIVE_CLAIM_STATES.has(claim.state)
    ) || null;
  }
  async function createClaimIfNoActive(claim) {
    return db.runTransaction(async (transaction) => {
      const byClaimant = collection("claims").where("claimantUid", "==", claim.claimantUid);
      const snapshot = await transaction.get(byClaimant);
      const existing = snapshot.docs
        .map((doc) => ({ id: doc.id, ...doc.data() }))
        .find((row) => row.foundItemId === claim.foundItemId && ACTIVE_CLAIM_STATES.has(row.state));
      if (existing) return { claim: existing, created: false };
      const ref = collection("claims").doc(claim.id);
      transaction.create(ref, claim);
      return { claim, created: true };
    });
  }
  async function saveClaim(claim) {
    await collection("claims").doc(claim.id).set(claim);
    return claim;
  }
  async function updateClaim(claimId, changes) {
    const current = await getClaim(claimId);
    if (!current) return null;
    const updated = { ...current, ...changes };
    await collection("claims").doc(claimId).set(updated, { merge: true });
    return updated;
  }
  async function recordClaimAttempt(claimId, { passed, verdicts, internalReasons, now = Date.now() }) {
    return db.runTransaction(async (transaction) => {
      const ref = collection("claims").doc(claimId);
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) return null;
      const claim = { id: snapshot.id, ...snapshot.data() };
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
      transaction.set(ref, updated);
      return updated;
    });
  }
  async function recordPinFailure(claimId, now = Date.now()) {
    return db.runTransaction(async (transaction) => {
      const ref = collection("claims").doc(claimId);
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) return null;
      const claim = { id: snapshot.id, ...snapshot.data() };
      const pinAttempts = claim.pinAttempts || 0;
      if (pinAttempts >= MAX_PIN_ATTEMPTS) {
        const error = new Error("Too many wrong PIN entries. Ask staff to review.");
        error.statusCode = 423;
        throw error;
      }
      const updated = { ...claim, pinAttempts: pinAttempts + 1, updatedAt: now };
      transaction.set(ref, { pinAttempts: updated.pinAttempts, updatedAt: now }, { merge: true });
      return updated;
    });
  }
  async function completeHandover(claimId, now = Date.now()) {
    return db.runTransaction(async (transaction) => {
      const claimRef = collection("claims").doc(claimId);
      const claimSnapshot = await transaction.get(claimRef);
      if (!claimSnapshot.exists) return null;
      const claim = { id: claimSnapshot.id, ...claimSnapshot.data() };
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
      const itemRefs = itemIds.map((id) => collection("items").doc(id));
      const itemSnapshots = await Promise.all(itemRefs.map((ref) => transaction.get(ref)));
      const items = itemSnapshots.map((snapshot) =>
        snapshot.exists ? { id: snapshot.id, ...snapshot.data() } : null
      );
      if (items.some((item) => !item || (item.state !== "Handed_Over" && !canTransitionItem(item.state, "Handed_Over")))) {
        const error = new Error("An item cannot be marked as handed over.");
        error.statusCode = 409;
        throw error;
      }

      const updatedClaim = { ...claim, state: "Completed", completedAt: now, updatedAt: now };
      transaction.set(claimRef, updatedClaim);
      for (let index = 0; index < itemRefs.length; index += 1) {
        transaction.set(itemRefs[index], { state: "Handed_Over", updatedAt: now }, { merge: true });
      }
      return { claim: updatedClaim, items: items.map((item) => ({ ...item, state: "Handed_Over", updatedAt: now })) };
    });
  }
  async function deleteSeedData() {
    const names = ["items", "item_secrets", "claims", "matches", "notifications", "agent_logs"];
    const snapshots = await Promise.all(names.map((name) => collection(name).get()));
    const byName = new Map(names.map((name, index) => [name, snapshots[index].docs]));
    const seedItemIds = new Set(byName.get("items").filter((doc) => doc.data().isSeed).map((doc) => doc.id));
    const seedClaimIds = new Set(byName.get("claims").filter((doc) => doc.data().isSeed).map((doc) => doc.id));
    const deleteRefs = [];
    for (const doc of byName.get("items")) if (seedItemIds.has(doc.id)) deleteRefs.push(doc.ref);
    for (const doc of byName.get("item_secrets")) {
      const data = doc.data();
      if (data.isSeed || seedItemIds.has(data.itemId)) deleteRefs.push(doc.ref);
    }
    for (const doc of byName.get("claims")) if (doc.data().isSeed) deleteRefs.push(doc.ref);
    for (const doc of byName.get("matches")) {
      const data = doc.data();
      if (data.isSeed || seedItemIds.has(data.lostItemId) || seedItemIds.has(data.foundItemId)) deleteRefs.push(doc.ref);
    }
    for (const doc of byName.get("notifications")) {
      const data = doc.data();
      if (data.isSeed || seedItemIds.has(data.relatedItemId) || seedClaimIds.has(data.relatedClaimId)) deleteRefs.push(doc.ref);
    }
    for (const doc of byName.get("agent_logs")) {
      const data = doc.data();
      if (data.isSeed || seedItemIds.has(data.itemId) || seedClaimIds.has(data.claimId)) deleteRefs.push(doc.ref);
    }
    for (let offset = 0; offset < deleteRefs.length; offset += 400) {
      const batch = db.batch();
      for (const ref of deleteRefs.slice(offset, offset + 400)) batch.delete(ref);
      await batch.commit();
    }
  }
  async function listAgentLogs(limit = 50) {
    const snapshot = await collection("agent_logs").get();
    return snapshot.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, limit);
  }
  async function listMatches() {
    const snapshot = await collection("matches").get();
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  }
  async function getMatch(matchId) {
    const snapshot = await collection("matches").doc(matchId).get();
    return snapshot.exists ? { id: snapshot.id, ...snapshot.data() } : null;
  }
  async function saveMatch(match) {
    await collection("matches").doc(match.id).set(match);
    return match;
  }
  async function updateMatch(matchId, changes) {
    const current = await getMatch(matchId);
    if (!current) return null;
    const updated = { ...current, ...changes };
    await collection("matches").doc(matchId).set(updated, { merge: true });
    return updated;
  }
  async function createNotification(notification) {
    const id = notification.id || crypto.randomUUID();
    const document = { ...notification, id };
    await collection("notifications").doc(id).set(document);
    return document;
  }
  async function listNotifications() {
    const snapshot = await collection("notifications").get();
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  }
  async function getNotification(notificationId) {
    const snapshot = await collection("notifications").doc(notificationId).get();
    return snapshot.exists ? { id: snapshot.id, ...snapshot.data() } : null;
  }
  async function updateNotificationRead(notificationId, read) {
    const current = await getNotification(notificationId);
    if (!current) return null;
    const updated = { ...current, read: Boolean(read) };
    await collection("notifications").doc(notificationId).set({ read: updated.read }, { merge: true });
    return updated;
  }
  return {
    createItem, getItem, listItems, listItemsPage, getFeedSummary, updateItemState, saveItemSecret, getItemSecret,
    addAgentLog, findVerifiedClaimForItem, findLockedFoundIdsForReporter,
    listMatches, getMatch, saveMatch, updateMatch,
    createNotification, listNotifications, getNotification, updateNotificationRead,
    listClaims, getClaim, findActiveClaim, createClaimIfNoActive, saveClaim, updateClaim,
    recordClaimAttempt, recordPinFailure, completeHandover, deleteSeedData, listAgentLogs
  };
}
