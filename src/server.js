import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { GoogleGenAI } from "@google/genai";
import { getFirestore, getStorage, getBucket } from "./config/gcp.js";
import { createFirestoreService } from "./services/firestoreService.js";
import { createStorageService } from "./services/storageService.js";
import { createGeminiService } from "./services/geminiService.js";
import { createSeedService } from "./services/seedService.js";

let geminiClient = null;
if (env.GEMINI_API_KEY) {
  geminiClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
}

const firestore = createFirestoreService({ db: getFirestore() });
let bucket = null;
try {
  bucket = getBucket();
} catch {
  bucket = null;
}
const storage = createStorageService({ bucket });
const gemini = createGeminiService({
  client: geminiClient,
  apiKey: env.GEMINI_API_KEY,
  model: env.GEMINI_MODEL
});
const seedService = createSeedService({ repository: firestore });

const app = createApp({
  repository: firestore,
  storage,
  gemini,
  seedService,
  sessionSecret: env.SESSION_SECRET,
  pinSecret: env.PIN_SECRET,
  enabledDemoLogin: env.ENABLE_DEMO_LOGIN,
  enabledDemoSeed: env.ENABLE_DEMO_SEED,
  checkFirestore: async () => {
    try {
      await getFirestore().listCollections();
      return true;
    } catch {
      return false;
    }
  }
});

const server = app.listen(env.PORT, () => {
  console.log(`TraceBack listening on port ${env.PORT} (${env.NODE_ENV})`);
});

function shutdown(signal) {
  console.log(`Received ${signal}; shutting down HTTP server...`);
  server.close((err) => {
    if (err) {
      console.error("Error closing server:", err);
      process.exit(1);
    }
    process.exit(0);
  });

  // Force exit if active connections fail to drain within 10s
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
