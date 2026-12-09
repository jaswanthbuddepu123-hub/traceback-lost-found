const TEMPLATES = Object.freeze({
  MATCH_HIGH: Object.freeze({
    title: "High-confidence match found",
    message: "A possible match was found for your lost item. Review the report to continue."
  }),
  VERIFICATION_PASSED: Object.freeze({
    title: "Ownership verified",
    message: "Your ownership check is complete. Review the next steps."
  }),
  VERIFICATION_FAILED: Object.freeze({
    title: "Ownership check needs another try",
    message: "Your ownership check was not confirmed. You may try again if attempts remain."
  }),
  CLAIM_LOCKED: Object.freeze({
    title: "Ownership check locked",
    message: "The ownership check is locked. Please contact staff for help."
  }),
  HANDOVER_READY: Object.freeze({
    title: "Item handover ready",
    message: "The item handover is ready. Review the pickup details in your account."
  }),
  ITEM_RECOVERED: Object.freeze({
    title: "Item recovery complete",
    message: "The item recovery has been marked complete."
  })
});

function timestamp(now) {
  if (typeof now === "number" && Number.isFinite(now)) return now;
  if (typeof now === "function") return now();
  return Date.now();
}

export async function notify({ eventType, recipientUid, itemIds = [], claimId = null, details }, deps = {}, now) {
  const template = TEMPLATES[eventType];
  if (!template) throw new TypeError("Unsupported notification event.");
  if (typeof recipientUid !== "string" || !recipientUid) throw new TypeError("Notification recipient is required.");
  const repository = deps.repository || deps.firestore || deps;
  if (typeof repository.createNotification !== "function") throw new TypeError("Notification store is required.");
  const createdAt = timestamp(now);
  const detailText = eventType === "HANDOVER_READY" && details
    ? ` Pickup location: ${String(details.pickupLocation || "").replace(/\b\d{6}\b/g, "[redacted]").slice(0, 80)}. Pickup window: ${String(details.pickupWindow || "").replace(/\b\d{6}\b/g, "[redacted]").slice(0, 80)}.`
    : "";
  const message = `${template.message}${detailText}`;
  const document = {
    eventType,
    recipientUid,
    title: template.title,
    message,
    simulatedExternal: {
      channel: "email_sms_simulated",
      emailText: `${template.title}. ${message}`,
      smsText: `${template.title}. ${message}`
    },
    relatedItemId: Array.isArray(itemIds) && itemIds.length ? itemIds[0] : null,
    relatedClaimId: claimId,
    read: false,
    createdAt
  };
  const saved = await repository.createNotification(document);
  await repository.addAgentLog({
    agentName: "NotificationAgent",
    action: "NOTIFICATION_DISPATCHED",
    itemId: document.relatedItemId,
    claimId,
    usedGemini: false,
    summary: `Dispatched ${eventType} notification.`
  });
  return saved;
}

export const EVENT_TEMPLATES = TEMPLATES;
