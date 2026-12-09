import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { createClaimActionRateLimit } from "../middleware/rateLimit.js";
import { toClaimDTO } from "../domain/privacy.js";
import {
  claimIdSchema,
  confirmHandoverSchema,
  scheduleHandoverSchema,
  startClaimSchema,
  verifyAnswersSchema
} from "../validators/claimValidator.js";
import {
  handleHandoverConfirm,
  handleHandoverSchedule,
  handleStartClaim,
  handleSubmitVerification
} from "../agents/orchestrator.js";
import { getClaimantPin } from "../agents/handoverAgent.js";
import { validateEmptyRequest } from "../middleware/validateEmptyRequest.js";

function invalid(res, message = "Invalid request.") {
  return res.status(400).json({ ok: false, error: { code: "INVALID_INPUT", message } });
}

export function createClaimRouter(deps = {}) {
  const router = Router();
  const repository = deps.repository || deps.firestore;
  const auth = requireAuth(deps.sessionSecret ? { sessionSecret: deps.sessionSecret } : {});
  const verifyLimit = deps.verifyRateLimit || createClaimActionRateLimit();
  const confirmLimit = deps.confirmRateLimit || createClaimActionRateLimit();

  router.post("/api/claims", auth, validateEmptyRequest({ query: true }), async (req, res, next) => {
    try {
      const parsed = startClaimSchema.safeParse(req.body);
      if (!parsed.success) return invalid(res, "A valid found item and optional lost item are required.");
      const result = await handleStartClaim(
        { user: req.user, ...parsed.data },
        deps,
        typeof deps.now === "function" ? deps.now() : Date.now()
      );
      return res.status(result.created ? 201 : 200).json({ claim: toClaimDTO(result.claim, req.user) });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/api/claims", auth, validateEmptyRequest({ query: true, body: true }), async (req, res, next) => {
    try {
      const claims = await repository.listClaims();
      const visible = [];
      const itemReadCache = new Map();
      const getCachedItem = (itemId) => {
        if (!itemReadCache.has(itemId)) itemReadCache.set(itemId, repository.getItem(itemId));
        return itemReadCache.get(itemId);
      };
      for (const claim of claims) {
        if (req.user.role === "staff" || claim.claimantUid === req.user.uid) {
          visible.push(claim);
          continue;
        }
        const found = await getCachedItem(claim.foundItemId);
        if (found?.reporterUid === req.user.uid) visible.push(claim);
      }
      return res.status(200).json({ claims: visible.map((claim) => toClaimDTO(claim, req.user)) });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/api/claims/:id", auth, validateEmptyRequest({ query: true, body: true }), async (req, res, next) => {
    try {
      const parsedId = claimIdSchema.safeParse(req.params.id);
      if (!parsedId.success) return invalid(res, "Invalid claim ID.");
      const claim = await repository.getClaim(parsedId.data);
      if (!claim) return res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Claim not found." } });
      const found = await repository.getItem(claim.foundItemId);
      const isClaimant = claim.claimantUid === req.user.uid;
      const isFinder = found?.reporterUid === req.user.uid;
      if (!isClaimant && !isFinder && req.user.role !== "staff") {
        return res.status(403).json({ ok: false, error: { code: "FORBIDDEN", message: "You do not have permission." } });
      }
      const response = { claim: toClaimDTO(claim, req.user) };
      if (isClaimant && req.user.role !== "staff") {
        const pin = getClaimantPin(claim, deps.pinSecret);
        if (pin) response.handoverPin = pin;
      }
      return res.status(200).json(response);
    } catch (error) {
      return next(error);
    }
  });

  router.post("/api/claims/:id/verify", auth, verifyLimit, validateEmptyRequest({ query: true }), async (req, res, next) => {
    try {
      const parsedId = claimIdSchema.safeParse(req.params.id);
      if (!parsedId.success) return invalid(res, "Invalid claim ID.");
      const parsedBody = verifyAnswersSchema.safeParse(req.body);
      if (!parsedBody.success) return invalid(res, "Please answer all 3 questions before submitting.");
      const result = await handleSubmitVerification({
        user: req.user,
        claimId: parsedId.data,
        answers: parsedBody.data.answers
      }, deps, typeof deps.now === "function" ? deps.now() : Date.now());
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.post("/api/claims/:id/handover/schedule", auth, validateEmptyRequest({ query: true }), async (req, res, next) => {
    try {
      const parsedId = claimIdSchema.safeParse(req.params.id);
      if (!parsedId.success) return invalid(res, "Invalid claim ID.");
      const parsedBody = scheduleHandoverSchema.safeParse(req.body);
      if (!parsedBody.success) return invalid(res, "Enter a pickup location and time window (3–80 characters each).");
      const result = await handleHandoverSchedule({
        user: req.user,
        claimId: parsedId.data,
        ...parsedBody.data
      }, deps, typeof deps.now === "function" ? deps.now() : Date.now());
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.post("/api/claims/:id/handover/confirm", auth, confirmLimit, validateEmptyRequest({ query: true }), async (req, res, next) => {
    try {
      const parsedId = claimIdSchema.safeParse(req.params.id);
      if (!parsedId.success) return invalid(res, "Invalid claim ID.");
      const parsedBody = confirmHandoverSchema.safeParse(req.body);
      if (!parsedBody.success) return invalid(res, "Enter the 6-digit recovery PIN.");
      const result = await handleHandoverConfirm({
        user: req.user,
        claimId: parsedId.data,
        pin: parsedBody.data.pin
      }, deps, typeof deps.now === "function" ? deps.now() : Date.now());
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
