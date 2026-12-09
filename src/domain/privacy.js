/**
 * Strict allowlist DTO mappers that build brand-new objects field by field.
 * Private fields (hiddenTraits, privateFinderNote, imageObjectPath, attemptHistory,
 * handoverPinHash) are never copied onto responses for unauthorized viewers.
 */

export function toPublicItemDTO(item, viewer = {}, access = {}) {
  const isMine = Boolean(viewer?.uid && item.reporterUid === viewer.uid);
  const isStaff = viewer?.role === "staff";
  const isVerifiedClaimant = Boolean(access?.isVerifiedClaimant);

  let imageAvailable = false;
  if (item.hasImage) {
    if (item.polarity === "LOST") {
      imageAvailable = isMine || isStaff;
    } else if (item.polarity === "FOUND") {
      imageAvailable = isMine || isStaff || isVerifiedClaimant;
    }
  }

  const dto = {
    id: item.id,
    polarity: item.polarity,
    title: item.title,
    category: item.category,
    publicSummary: item.publicSummary,
    tags: Array.isArray(item.tags) ? [...item.tags] : [],
    zoneId: item.zoneId,
    zoneName: item.zoneName,
    eventTimestamp: item.eventTimestamp,
    state: item.state,
    hasImage: Boolean(item.hasImage),
    imageAvailable,
    createdAt: item.createdAt,
    isMine
  };

  if (isMine || isStaff) {
    dto.rawDescription = item.rawDescription;
  }

  return dto;
}

export function toMatchDTO(match, _viewerRole) {
  return {
    id: match.id,
    lostItemId: match.lostItemId,
    foundItemId: match.foundItemId,
    scores: {
      image: match.scores?.image ?? null,
      description: match.scores?.description ?? 0,
      time: match.scores?.time ?? 0,
      location: match.scores?.location ?? 0,
      total: match.scores?.total ?? 0
    },
    usedFallbackWeights: Boolean(match.usedFallbackWeights),
    tier: match.tier,
    rationale: match.rationale,
    status: match.status,
    evaluatedAt: match.evaluatedAt
  };
}

export function toClaimDTO(claim, viewer = {}) {
  const isStaff = viewer?.role === "staff";
  const maxAttempts = claim.maxAttempts ?? 3;
  const attemptsUsed = claim.attemptsUsed ?? 0;

  const dto = {
    id: claim.id,
    matchId: claim.matchId ?? null,
    foundItemId: claim.foundItemId,
    lostItemId: claim.lostItemId ?? null,
    state: claim.state,
    questions: Array.isArray(claim.questions)
      ? claim.questions.map((q) => ({ id: q.id, prompt: q.prompt }))
      : [],
    attemptsRemaining: Math.max(0, maxAttempts - attemptsUsed),
    pickupLocation: claim.pickupLocation ?? null,
    pickupWindow: claim.pickupWindow ?? null
  };

  if (isStaff) {
    dto.attemptsUsed = attemptsUsed;
  }

  return dto;
}
