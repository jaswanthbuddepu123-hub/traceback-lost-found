import { Router } from "express";
import { itemReportSchema, itemQuerySchema } from "../validators/itemValidator.js";
import { requireAuth } from "../middleware/auth.js";
import { createItemRateLimit } from "../middleware/rateLimit.js";
import { itemUpload, validateImageMagic } from "../middleware/upload.js";
import { toMatchDTO, toPublicItemDTO } from "../domain/privacy.js";
import { canTransitionItem } from "../domain/stateMachine.js";
import { handleNewReport } from "../agents/orchestrator.js";

function uploadHandler(req, res, next) {
  itemUpload(req, res, (error) => {
    if (!error) return next();
    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ ok: false, error: { code: "FILE_TOO_LARGE", message: "Upload a JPEG, PNG, or WebP image under 5 MB." } });
    }
    return res.status(400).json({ ok: false, error: { code: "INVALID_UPLOAD", message: "Upload a JPEG, PNG, or WebP image under 5 MB." } });
  });
}

export function createItemRouter(deps = {}) {
  const router = Router();
  const sessionSecret = deps.sessionSecret;
  const auth = requireAuth(sessionSecret ? { sessionSecret } : {});
  const itemLimit = deps.itemRateLimit || createItemRateLimit();
  const repository = deps.repository || deps.firestore;

  router.post("/api/items", auth, itemLimit, uploadHandler, validateImageMagic, async (req, res, next) => {
    try {
      const body = {
        ...req.body,
        eventTimestamp: typeof req.body.eventTimestamp === "string" ? Number(req.body.eventTimestamp) : req.body.eventTimestamp
      };
      const result = await handleNewReport(body, req.file, req.user, { ...deps, repository });
      const access = { isVerifiedClaimant: false };
      return res.status(201).json({
        item: toPublicItemDTO(result.item, req.user, access),
        matches: (result.matches || []).map((match) => toMatchDTO(match, req.user.role))
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/api/items", auth, async (req, res, next) => {
    try {
      const parsed = itemQuerySchema.safeParse(req.query);
      if (!parsed.success) return res.status(400).json({ ok: false, error: { code: "INVALID_QUERY", message: "Invalid item query." } });
      const filters = {
        ...parsed.data,
        reporterUid: parsed.data.mineOnly ? req.user.uid : undefined
      };
      const items = await repository.listItems(filters);
      const dtoItems = await Promise.all(items.map(async (item) => {
        let verified = false;
        if (repository.findVerifiedClaimForItem) {
          verified = Boolean(await repository.findVerifiedClaimForItem(item.id, req.user.uid));
        }
        return toPublicItemDTO(item, req.user, { isVerifiedClaimant: verified });
      }));
      return res.status(200).json({ items: dtoItems });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/api/items/:id", auth, async (req, res, next) => {
    try {
      const item = await repository.getItem(req.params.id);
      if (!item) return res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Item not found." } });
      const verified = item.polarity === "FOUND" && repository.findVerifiedClaimForItem
        ? Boolean(await repository.findVerifiedClaimForItem(item.id, req.user.uid))
        : false;
      return res.status(200).json({ item: toPublicItemDTO(item, req.user, { isVerifiedClaimant: verified }) });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/api/items/:id/image", auth, async (req, res, next) => {
    try {
      const item = await repository.getItem(req.params.id);
      if (!item) return res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Item not found." } });
      if (!item.imageObjectPath) return res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Image not found." } });
      const isOwner = item.reporterUid === req.user.uid;
      const isStaff = req.user.role === "staff";
      let isVerified = false;
      if (item.polarity === "FOUND" && repository.findVerifiedClaimForItem) {
        isVerified = Boolean(await repository.findVerifiedClaimForItem(item.id, req.user.uid));
      }
      const allowed = isStaff || isOwner || (item.polarity === "FOUND" && isVerified);
      if (!allowed) return res.status(403).json({ ok: false, error: { code: "FORBIDDEN", message: "You do not have permission to view this image." } });
      res.setHeader("Cache-Control", "private, no-store");
      const stream = await deps.storage.readImageStream(item.imageObjectPath);
      if (Buffer.isBuffer(stream)) return res.status(200).send(stream);
      if (stream?.pipe) return stream.pipe(res);
      return res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Image not found." } });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/api/items/:id/close", auth, async (req, res, next) => {
    try {
      const item = await repository.getItem(req.params.id);
      if (!item) return res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Item not found." } });
      if (item.reporterUid !== req.user.uid && req.user.role !== "staff") {
        return res.status(403).json({ ok: false, error: { code: "FORBIDDEN", message: "You do not have permission." } });
      }
      if (!canTransitionItem(item.state, "Closed_Expired")) {
        return res.status(409).json({ ok: false, error: { code: "ILLEGAL_TRANSITION", message: "This item cannot be closed." } });
      }
      const updated = await repository.updateItemState(item.id, "Closed_Expired");
      return res.status(200).json({ item: toPublicItemDTO(updated, req.user, { isVerifiedClaimant: false }) });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
