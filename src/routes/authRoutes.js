import { Router } from "express";
import { z } from "zod";
import { DEMO_ACCOUNTS } from "../config/accounts.js";
import { env } from "../config/env.js";
import { signSession, SESSION_COOKIE, SESSION_LIFETIME_MS } from "../services/sessionService.js";
import { requireAuth } from "../middleware/auth.js";
import { createLoginRateLimit } from "../middleware/rateLimit.js";
import { validateEmptyRequest } from "../middleware/validateEmptyRequest.js";

const loginSchema = z.object({ accountId: z.string().trim().min(1).max(50) }).strict();

export function createAuthRouter({
  sessionSecret = env.SESSION_SECRET,
  now = () => Date.now(),
  enabled = env.ENABLE_DEMO_LOGIN,
  nodeEnv = env.NODE_ENV
} = {}) {
  const router = Router();
  router.post("/api/auth/demo-login", validateEmptyRequest({ query: true }), createLoginRateLimit(), (req, res) => {
    if (enabled !== true) return res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Route not found." } });
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: { code: "INVALID_INPUT", message: "Enter a valid account ID." } });
    const account = DEMO_ACCOUNTS[parsed.data.accountId];
    if (!account) return res.status(401).json({ ok: false, error: { code: "UNAUTHORIZED", message: "Invalid account ID." } });
    const token = signSession(account, sessionSecret, now());
    const secure = nodeEnv === "production";
    res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_LIFETIME_MS / 1000}${secure ? "; Secure" : ""}`);
    return res.status(200).json({ uid: account.uid, displayName: account.displayName, role: account.role });
  });

  router.post("/api/auth/logout", requireAuth({ sessionSecret }), validateEmptyRequest({ query: true, body: true }), (_req, res) => {
    res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${nodeEnv === "production" ? "; Secure" : ""}`);
    res.status(200).json({ ok: true });
  });

  router.get("/api/auth/me", requireAuth({ sessionSecret }), validateEmptyRequest({ query: true, body: true }), (req, res) => {
    const account = Object.values(DEMO_ACCOUNTS).find((entry) => entry.uid === req.user.uid);
    res.status(200).json({
      uid: req.user.uid,
      displayName: account?.displayName || req.user.uid,
      role: req.user.role
    });
  });
  return router;
}
