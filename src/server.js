import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { GoogleGenAI } from "@google/genai";
import { getFirestore, getStorage, getBucket } from "./config/gcp.js";
import { createFirestoreService } from "./services/firestoreService.js";
import { createStorageService } from "./services/storageService.js";
import { createMemoryServices } from "./services/memoryService.js";
import { createGeminiService } from "./services/geminiService.js";
import { createSeedService } from "./services/seedService.js";
import { logger } from "./services/logger.js";

let geminiClient = null;
if (env.GEMINI_API_KEY) {
  geminiClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
}

let repository;
let storage;
let checkFirestore;
if (env.DATA_STORE === "memory") {
  ({ repository, storage } = createMemoryServices());
  checkFirestore = async () => false;
} else {
  repository = createFirestoreService({ db: getFirestore() });
  let bucket = null;
  try {
    bucket = getBucket();
  } catch {
    bucket = null;
  }
  storage = createStorageService({ bucket });
  checkFirestore = async () => {
    try {
      await getFirestore().listCollections();
      return true;
    } catch {
      return false;
    }
  };
}
const gemini = createGeminiService({
  client: geminiClient,
  apiKey: env.GEMINI_API_KEY,
  model: env.GEMINI_MODEL
});
const seedService = createSeedService({ repository });

const app = createApp({
  repository,
  storage,
  gemini,
  seedService,
  sessionSecret: env.SESSION_SECRET,
  pinSecret: env.PIN_SECRET,
  enabledDemoLogin: env.ENABLE_DEMO_LOGIN,
  enabledDemoSeed: env.ENABLE_DEMO_SEED,
  checkFirestore
});

const server = app.listen(env.PORT, () => {
  logger.info("TraceBack listening", { port: env.PORT, environment: env.NODE_ENV });
});

function shutdown(signal) {
  logger.info("HTTP server shutdown requested", { signal });
  server.close((err) => {
    if (err) {
      logger.error("HTTP server shutdown failed", err);
      process.exit(1);
    }
    process.exit(0);
  });

  // Force exit if active connections fail to drain within 10s
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
