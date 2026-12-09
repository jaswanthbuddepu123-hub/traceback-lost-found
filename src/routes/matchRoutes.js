import { Router } from "express";
import { z } from "zod";
import { toMatchDTO, toPublicItemDTO } from "../domain/privacy.js";
import { canTransitionItem } from "../domain/stateMachine.js";
import { requireAuth } from "../middleware/auth.js";
import { createMatchRateLimit } from "../middleware/rateLimit.js";
import { validateEmptyRequest } from "../middleware/validateEmptyRequest.js";

const itemIdSchema = z.string().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/);
const matchIdSchema = z.string().min(3).max(202).regex(/^[A-Za-z0-9_-]+$/);
const querySchema = z.object({
  itemId: itemIdSchema.optional(),
  minTier: z.enum(["High", "Medium"]).optional()
}).strict();
const tierRank = Object.freeze({ Low: 0, Medium: 1, High: 2 });

export function createMatchRouter(deps = {}) {
  const router = Router();
  const repository = deps.repository || deps.firestore;
  const auth = requireAuth(deps.sessionSecret ? { sessionSecret: deps.sessionSecret } : {});
  const limiter = deps.matchRateLimit || createMatchRateLimit();

  router.get("/api/matches", auth, limiter, validateEmptyRequest({ body: true }), async (req, res, next) => {
    try {
      const parsed = querySchema.safeParse(req.query);
      if (!parsed.success) return res.status(400).json({ ok: false, error: { code: "INVALID_QUERY", message: "Invalid match query." } });
      let matches = await repository.listMatches();
      if (parsed.data.itemId) {
        matches = matches.filter((match) => match.lostItemId === parsed.data.itemId || match.foundItemId === parsed.data.itemId);
      }
      if (parsed.data.minTier) {
        const minimum = tierRank[parsed.data.minTier];
        matches = matches.filter((match) => (tierRank[match.tier] ?? -1) >= minimum);
      }
      if (req.user.role !== "staff") {
        matches = matches.filter((match) =>
          match.lostReporterUid === req.user.uid || match.foundReporterUid === req.user.uid
        );
      }
      const itemReadCache = new Map();
      const getCachedItem = (itemId) => {
        if (!itemReadCache.has(itemId)) itemReadCache.set(itemId, repository.getItem(itemId));
        return itemReadCache.get(itemId);
      };
      const results = await Promise.all(matches.map(async (match) => {
        const dto = toMatchDTO(match, req.user.role);
        if (req.user.role === "staff") return dto;
        const otherItemId = match.lostReporterUid === req.user.uid
          ? match.foundItemId
          : match.lostItemId;
        const otherItem = await getCachedItem(otherItemId);
        return {
          ...dto,
          otherItem: otherItem ? toPublicItemDTO(otherItem, req.user, { isVerifiedClaimant: false }) : null
        };
      }));
      return res.status(200).json({ matches: results });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/api/matches/:id/select", auth, validateEmptyRequest({ query: true, body: true }), async (req, res, next) => {
    try {
      const parsedId = matchIdSchema.safeParse(req.params.id);
      if (!parsedId.success) return res.status(400).json({ ok: false, error: { code: "INVALID_ID", message: "Invalid match ID." } });
      const match = await repository.getMatch(parsedId.data);
      if (!match) return res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Match not found." } });
      if (req.user.role !== "staff" && match.lostReporterUid !== req.user.uid) {
        return res.status(403).json({ ok: false, error: { code: "FORBIDDEN", message: "You do not have permission." } });
      }
      if (match.tier !== "Medium" || match.status === "Promoted") {
        return res.status(409).json({ ok: false, error: { code: "ILLEGAL_TRANSITION", message: "This match cannot be promoted." } });
      }
      const lost = await repository.getItem(match.lostItemId);
      const found = await repository.getItem(match.foundItemId);
      if (!lost || !found) return res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Match item not found." } });
      for (const item of [lost, found]) {
        if (item.state !== "Candidate_Matched" && !canTransitionItem(item.state, "Candidate_Matched")) {
          return res.status(409).json({ ok: false, error: { code: "ILLEGAL_TRANSITION", message: "This match cannot be promoted." } });
        }
      }
      await Promise.all([
        lost.state === "Candidate_Matched" ? Promise.resolve(lost) : repository.updateItemState(lost.id, "Candidate_Matched"),
        found.state === "Candidate_Matched" ? Promise.resolve(found) : repository.updateItemState(found.id, "Candidate_Matched")
      ]);
      const promoted = await repository.updateMatch(match.id, { status: "Promoted" });
      return res.status(200).json({ match: toMatchDTO(promoted, req.user.role) });
    } catch (error) {
      return next(error);
    }
  });
  return router;
}
