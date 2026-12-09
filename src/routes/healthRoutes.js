import { Router } from "express";
import { env } from "../config/env.js";
import { getFirestore } from "../config/gcp.js";
import { validateEmptyRequest } from "../middleware/validateEmptyRequest.js";

const FIRESTORE_CHECK_TIMEOUT_MS = 2000;

/**
 * Checks Firestore reachability within a strict 2-second timeout.
 * Never throws so /api/health always reflects live process status.
 */
async function checkFirestoreReady() {
  let timerId = null;
  try {
    const firestore = getFirestore();
    const pingPromise = firestore
      .listCollections()
      .then(() => true)
      .catch(() => false);

    const timeoutPromise = new Promise((resolve) => {
      timerId = setTimeout(() => resolve(false), FIRESTORE_CHECK_TIMEOUT_MS);
      timerId.unref?.();
    });

    return await Promise.race([pingPromise, timeoutPromise]);
  } catch {
    return false;
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

export function createHealthRouter({ checkFirestore = checkFirestoreReady } = {}) {
  const router = Router();

  router.get("/api/health", validateEmptyRequest({ query: true, body: true }), async (_req, res) => {
    const geminiReady = Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.length > 0);
    const firestoreReady = await checkFirestore().catch(() => false);

    res.status(200).json({
      ok: true,
      service: "traceback",
      geminiReady,
      firestoreReady: Boolean(firestoreReady)
    });
  });

  return router;
}
