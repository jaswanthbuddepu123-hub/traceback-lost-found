import { Router } from "express";
import { z } from "zod";
import { requireRole } from "../middleware/auth.js";
import { toClaimDTO, toMatchDTO } from "../domain/privacy.js";
import { validateEmptyRequest } from "../middleware/validateEmptyRequest.js";

const logQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(50)
}).strict();

function logDTO(log) {
  return {
    id: log.id,
    agentName: log.agentName,
    action: log.action,
    itemId: log.itemId ?? null,
    claimId: log.claimId ?? null,
    usedGemini: Boolean(log.usedGemini),
    summary: log.summary,
    createdAt: log.createdAt
  };
}

export function createStaffRouter(deps = {}) {
  const router = Router();
  const repository = deps.repository || deps.firestore;
  const auth = requireRole("staff", deps.sessionSecret ? { sessionSecret: deps.sessionSecret } : {});

  router.get("/api/staff/triage", auth, validateEmptyRequest({ query: true, body: true }), async (_req, res, next) => {
    try {
      const [matches, claims] = await Promise.all([
        repository.listMatches(),
        repository.listClaims()
      ]);
      const lockedClaims = claims.filter((claim) => claim.state === "Rejected_Locked");
      const pendingHandovers = claims.filter((claim) => ["Verified", "Handover_Scheduled"].includes(claim.state));
      return res.status(200).json({
        matches: matches.filter((match) => ["High", "Medium"].includes(match.tier)).map((match) => toMatchDTO(match, "staff")),
        lockedClaims: lockedClaims.map((claim) => toClaimDTO(claim, { role: "staff" })),
        pendingHandovers: pendingHandovers.map((claim) => toClaimDTO(claim, { role: "staff" }))
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/api/staff/logs", auth, validateEmptyRequest({ body: true }), async (req, res, next) => {
    try {
      const parsed = logQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        return res.status(400).json({ ok: false, error: { code: "INVALID_QUERY", message: "Invalid log limit." } });
      }
      const limit = Math.min(50, parsed.data.limit);
      const logs = await repository.listAgentLogs(limit);
      return res.status(200).json({ logs: logs.slice(0, limit).map(logDTO) });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/api/staff/seed", auth, validateEmptyRequest({ query: true, body: true }), async (_req, res, next) => {
    if (deps.enabledDemoSeed !== true) {
      return res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Route not found." } });
    }
    try {
      const seeder = deps.seedService?.seed || deps.seedService;
      if (typeof seeder !== "function") throw new TypeError("Seed service is not configured.");
      const result = await seeder(typeof deps.now === "function" ? deps.now() : Date.now());
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
