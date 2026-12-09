import crypto from "node:crypto";
import { itemValidator } from "../validators/itemValidator.js";
import { getZoneById } from "../config/zones.js";
import { canTransitionItem } from "../domain/stateMachine.js";

function safeFallback(input) {
  const words = String(input.title).toLowerCase().match(/[a-z0-9]{3,}/g) || [];
  const tags = [...new Set(words)].slice(0, 8);
  return {
    category: input.category,
    tags,
    publicSummary: `${input.category} item reported near the campus zone.`,
    hiddenTraits: [],
    usedGemini: false
  };
}

export async function runIntake({ input, file, user }, deps = {}) {
  const parsed = itemValidator.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const error = new Error(issue?.message || "Invalid item report.");
    error.statusCode = 400;
    error.code = "INVALID_INPUT";
    error.publicMessage = issue?.message || "Invalid item report.";
    throw error;
  }
  const validated = parsed.data;
  const repository = deps.repository || deps.firestore;
  const storage = deps.storage;
  const gemini = deps.gemini;
  if (!repository) throw new TypeError("Repository dependency is required.");
  const zone = getZoneById(validated.zoneId);
  const id = `${validated.polarity === "FOUND" ? "F" : "L"}-${crypto.randomUUID()}`;
  let imageObjectPath = null;
  let contentType = null;
  if (file) {
    if (!storage?.uploadImage) throw new TypeError("Storage dependency is required.");
    contentType = file.detectedContentType || file.contentType || file.mimetype;
    imageObjectPath = await storage.uploadImage(file.buffer, contentType, id);
  }
  let profile = null;
  if (gemini?.extractItemProfile) {
    profile = await gemini.extractItemProfile({
      polarity: validated.polarity,
      title: validated.title,
      description: validated.description,
      category: validated.category,
      privateFinderNote: validated.privateFinderNote,
      file
    });
  }
  const fallback = safeFallback(validated);
  const usedGemini = Boolean(profile);
  const result = profile || fallback;
  const item = await repository.createItem({
    id,
    polarity: validated.polarity,
    reporterUid: user.uid,
    title: validated.title,
    category: result.category,
    publicSummary: result.publicSummary,
    rawDescription: validated.description,
    tags: result.tags,
    zoneId: validated.zoneId,
    zoneName: zone?.label || validated.zoneId,
    coords: zone ? { lat: zone.lat, lng: zone.lng } : null,
    eventTimestamp: validated.eventTimestamp,
    hasImage: Boolean(file),
    imageObjectPath,
    state: "Reported",
    createdAt: deps.now ? deps.now() : Date.now()
  });
  if (!canTransitionItem(item.state, "Triaged")) {
    const error = new Error("Item cannot be triaged.");
    error.statusCode = 409;
    throw error;
  }
  const triaged = await repository.updateItemState(item.id, "Triaged");
  if (validated.polarity === "FOUND") {
    await repository.saveItemSecret(item.id, {
      hiddenTraits: usedGemini ? result.hiddenTraits : (validated.privateFinderNote ? [validated.privateFinderNote] : []),
      privateFinderNote: validated.privateFinderNote || null,
      extractionSource: usedGemini ? "gemini" : "finder_note",
      needsStaffTraits: !usedGemini && !validated.privateFinderNote
    });
  }
  await repository.addAgentLog({
    agentName: "IntakeAgent",
    action: "ITEM_TRIAGED",
    itemId: item.id,
    claimId: null,
    usedGemini,
    summary: usedGemini ? "Intake profile extracted and item triaged." : "Fallback intake profile used; item triaged."
  });
  return { item: triaged, usedGemini };
}

export const run = runIntake;
