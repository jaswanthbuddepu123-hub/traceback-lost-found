import { canTransitionClaim } from "../domain/stateMachine.js";
import { derivePin, MAX_PIN_ATTEMPTS, verifyPin } from "../domain/pin.js";
import { env } from "../config/env.js";
import { notify } from "./notificationAgent.js";
import { confirmHandoverSchema, scheduleHandoverSchema } from "../validators/claimValidator.js";

function failure(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  error.publicMessage = message;
  return error;
}

function validate(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw failure(400, "INVALID_INPUT", result.error.issues[0]?.message || "Invalid request.");
  return result.data;
}

async function getClaimAndFound(claimId, repository) {
  const claim = await repository.getClaim(claimId);
  if (!claim) throw failure(404, "NOT_FOUND", "Claim not found.");
  const found = await repository.getItem(claim.foundItemId);
  if (!found) throw failure(404, "NOT_FOUND", "Found item not found.");
  return { claim, found };
}

function mayHandle(user, claim, found) {
  if (claim.claimantUid === user.uid) return false;
  return user.role === "staff" || found.reporterUid === user.uid;
}

export async function schedule({ user, claimId, pickupLocation, pickupWindow }, deps = {}, now = Date.now()) {
  const input = validate(scheduleHandoverSchema, { pickupLocation, pickupWindow });
  const repository = deps.repository || deps.firestore;
  const { claim, found } = await getClaimAndFound(claimId, repository);
  if (!mayHandle(user, claim, found)) throw failure(403, "FORBIDDEN", "Only the finder or staff can schedule handover.");
  if (claim.state !== "Verified") throw failure(409, "INVALID_STATE", "This claim is not ready for handover.");
  if (!canTransitionClaim(claim.state, "Handover_Scheduled")) {
    throw failure(409, "ILLEGAL_TRANSITION", "This claim cannot be scheduled for handover.");
  }
  const updated = await repository.updateClaim(claim.id, {
    state: "Handover_Scheduled",
    pickupLocation: input.pickupLocation,
    pickupWindow: input.pickupWindow,
    updatedAt: now
  });
  await notify({
    eventType: "HANDOVER_READY",
    recipientUid: claim.claimantUid,
    itemIds: [claim.foundItemId],
    claimId: claim.id,
    details: input
  }, { repository }, now);
  await repository.addAgentLog({
    agentName: "HandoverAgent",
    action: "HANDOVER_SCHEDULED",
    itemId: claim.foundItemId,
    claimId: claim.id,
    usedGemini: false,
    summary: "Finder or staff scheduled item pickup.",
    createdAt: now
  });
  return {
    claimId: updated.id,
    state: updated.state,
    pickupLocation: updated.pickupLocation,
    pickupWindow: updated.pickupWindow
  };
}

export async function confirm({ user, claimId, pin }, deps = {}, now = Date.now()) {
  const input = validate(confirmHandoverSchema, { pin });
  const repository = deps.repository || deps.firestore;
  const { claim, found } = await getClaimAndFound(claimId, repository);
  if (!mayHandle(user, claim, found)) throw failure(403, "FORBIDDEN", "The claimant cannot confirm their own handover.");
  if (claim.state !== "Handover_Scheduled" && !(user.role === "staff" && claim.state === "Verified")) {
    throw failure(409, "INVALID_STATE", "This claim is not ready for PIN confirmation.");
  }
  const pinSecret = deps.pinSecret || env.PIN_SECRET;
  if (!verifyPin(pinSecret, claim.id, input.pin)) {
    let updated;
    try {
      updated = await repository.recordPinFailure(claim.id, now);
    } catch (error) {
      if (error.statusCode === 423) throw failure(423, "PIN_LOCKED", "Too many wrong PIN entries. Ask staff to review.");
      throw error;
    }
    if (!updated) throw failure(404, "NOT_FOUND", "Claim not found.");
    throw failure(400, "INVALID_PIN", "Incorrect recovery PIN.");
  }

  if (typeof repository.completeHandover !== "function") {
    throw new TypeError("Atomic handover completion is not configured.");
  }
  let result;
  try {
    result = await repository.completeHandover(claim.id, now);
  } catch (error) {
    if (error.statusCode === 423) throw failure(423, "PIN_LOCKED", "Too many wrong PIN entries. Ask staff to review.");
    if (error.statusCode === 409) throw failure(409, "INVALID_STATE", "This claim cannot be completed.");
    throw error;
  }
  const updated = result?.claim;
  if (!updated) throw failure(409, "ILLEGAL_TRANSITION", "This claim cannot be completed.");
  for (const recipientUid of new Set([claim.claimantUid, found.reporterUid])) {
    await notify({
      eventType: "ITEM_RECOVERED",
      recipientUid,
      itemIds: [claim.foundItemId, claim.lostItemId].filter(Boolean),
      claimId: claim.id
    }, { repository }, now);
  }
  await repository.addAgentLog({
    agentName: "HandoverAgent",
    action: "PIN_CONFIRMED",
    itemId: claim.foundItemId,
    claimId: claim.id,
    usedGemini: false,
    summary: "Pickup PIN verified and item handover completed.",
    createdAt: now
  });
  return {
    claimId: updated.id,
    state: updated.state,
    recoveredItemIds: [claim.lostItemId, claim.foundItemId].filter(Boolean)
  };
}

export function getClaimantPin(claim, pinSecret = env.PIN_SECRET) {
  if (!["Verified", "Handover_Scheduled", "Completed"].includes(claim?.state)) return null;
  return derivePin(pinSecret, claim.id);
}

export const scheduleHandover = schedule;
export const confirmHandover = confirm;
