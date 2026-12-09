import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import { createHealthRouter } from "./routes/healthRoutes.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { gzipResponses } from "./middleware/gzipResponses.js";
import { createAuthRouter } from "./routes/authRoutes.js";
import { createItemRouter } from "./routes/itemRoutes.js";
import { createMatchRouter } from "./routes/matchRoutes.js";
import { createNotificationRouter } from "./routes/notificationRoutes.js";
import { createClaimRouter } from "./routes/claimRoutes.js";
import { createStaffRouter } from "./routes/staffRoutes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "../public");

/**
 * Builds and returns the configured Express application without starting a listener,
 * allowing tests to bind to ephemeral ports cleanly.
 */
export function createApp({
  checkFirestore,
  sessionSecret,
  pinSecret,
  enabledDemoLogin,
  enabledDemoSeed,
  repository,
  firestore,
  storage,
  gemini,
  seedService,
  ...rest
} = {}) {
  const app = express();

  // Trust Cloud Run load balancer proxy headers for client IP / HTTPS detection
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"]
      }
    }
  }));
  app.use(express.json({ limit: "100kb" }));
  app.use(gzipResponses);

  app.use(createHealthRouter({ checkFirestore }));
  app.use(createAuthRouter({ sessionSecret, enabled: enabledDemoLogin }));
  const routeDependencies = {
    sessionSecret,
    pinSecret,
    enabledDemoSeed,
    repository: repository || firestore,
    storage,
    gemini,
    seedService,
    ...rest
  };
  app.use(createItemRouter(routeDependencies));
  app.use(createMatchRouter(routeDependencies));
  app.use(createNotificationRouter(routeDependencies));
  app.use(createClaimRouter(routeDependencies));
  app.use(createStaffRouter(routeDependencies));

  app.use(express.static(PUBLIC_DIR));

  // Return clean JSON 404 for unknown routes rather than default HTML error pages
  app.use((req, res) => {
    res.status(404).json({
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: `Route not found: ${req.method} ${req.originalUrl}`
      }
    });
  });

  app.use(errorHandler);

  return app;
}
