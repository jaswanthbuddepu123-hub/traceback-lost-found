import { Firestore } from "@google-cloud/firestore";
import { Storage } from "@google-cloud/storage";
import { env } from "./env.js";

let firestoreInstance = null;
let storageInstance = null;

/**
 * Lazily initializes and returns the Cloud Firestore client using ADC.
 */
export function getFirestore() {
  if (!firestoreInstance) {
    const options = env.GOOGLE_CLOUD_PROJECT
      ? { projectId: env.GOOGLE_CLOUD_PROJECT }
      : {};
    firestoreInstance = new Firestore(options);
  }
  return firestoreInstance;
}

/**
 * Lazily initializes and returns the Cloud Storage client using ADC.
 */
export function getStorage() {
  if (!storageInstance) {
    const options = env.GOOGLE_CLOUD_PROJECT
      ? { projectId: env.GOOGLE_CLOUD_PROJECT }
      : {};
    storageInstance = new Storage(options);
  }
  return storageInstance;
}

/**
 * Returns the configured private Cloud Storage bucket handle.
 */
export function getBucket() {
  if (!env.GCS_BUCKET) {
    throw new Error("GCS_BUCKET environment variable is not configured.");
  }
  return getStorage().bucket(env.GCS_BUCKET);
}
