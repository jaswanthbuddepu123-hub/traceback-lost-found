import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { validateEmptyRequest } from "../middleware/validateEmptyRequest.js";

const notificationIdSchema = z.string().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/);

function toNotificationDTO(notification) {
  return {
    id: notification.id,
    eventType: notification.eventType,
    title: notification.title,
    message: notification.message,
    simulatedExternal: {
      channel: notification.simulatedExternal?.channel,
      emailText: notification.simulatedExternal?.emailText,
      smsText: notification.simulatedExternal?.smsText
    },
    relatedItemId: notification.relatedItemId ?? null,
    relatedClaimId: notification.relatedClaimId ?? null,
    read: Boolean(notification.read),
    createdAt: notification.createdAt
  };
}

export function createNotificationRouter(deps = {}) {
  const router = Router();
  const repository = deps.repository || deps.firestore;
  const auth = requireAuth(deps.sessionSecret ? { sessionSecret: deps.sessionSecret } : {});

  router.get("/api/notifications", auth, validateEmptyRequest({ query: true, body: true }), async (req, res, next) => {
    try {
      const all = await repository.listNotifications();
      const notifications = all.filter((notification) =>
        notification.recipientUid === req.user.uid ||
        (req.user.role === "staff" && notification.recipientUid === "STAFF_DESK")
      );
      return res.status(200).json({ notifications: notifications.map(toNotificationDTO) });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/api/notifications/:id/read", auth, validateEmptyRequest({ query: true, body: true }), async (req, res, next) => {
    try {
      const parsedId = notificationIdSchema.safeParse(req.params.id);
      if (!parsedId.success) return res.status(400).json({ ok: false, error: { code: "INVALID_ID", message: "Invalid notification ID." } });
      const notification = await repository.getNotification(parsedId.data);
      if (!notification) return res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Notification not found." } });
      const isDeskStaff = notification.recipientUid === "STAFF_DESK" && req.user.role === "staff";
      if (notification.recipientUid !== req.user.uid && !isDeskStaff) {
        return res.status(403).json({ ok: false, error: { code: "FORBIDDEN", message: "You do not have permission." } });
      }
      const updated = await repository.updateNotificationRead(notification.id, true);
      return res.status(200).json({ notification: toNotificationDTO(updated) });
    } catch (error) {
      return next(error);
    }
  });
  return router;
}
