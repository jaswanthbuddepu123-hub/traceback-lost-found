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
  return { createItem, getItem, listItems, updateItemState, saveItemSecret, getItemSecret, addAgentLog, findVerifiedClaimForItem };
}
