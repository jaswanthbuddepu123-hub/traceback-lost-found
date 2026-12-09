import crypto from "node:crypto";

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
      row.foundItemId === itemId && row.claimantUid === uid && row.state === "Verified"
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
    createItem, getItem, listItems, updateItemState, saveItemSecret, getItemSecret,
    addAgentLog, findVerifiedClaimForItem, findLockedFoundIdsForReporter,
    listMatches, getMatch, saveMatch, updateMatch,
    createNotification, listNotifications, getNotification, updateNotificationRead
  };
}
