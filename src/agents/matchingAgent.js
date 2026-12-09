import { countFiltered, ACTIVE_MATCH_STATES } from "../domain/prefilter.js";
import {
  classifyTier,
  computeLocationScore,
  computeMatchScore,
  computeTimeScore,
  tokenOverlapScore
} from "../domain/scoring.js";
import { canTransitionItem } from "../domain/stateMachine.js";
import { notify } from "./notificationAgent.js";

const FALLBACK_RATIONALE = "AI comparison unavailable - text/location fallback score; staff review recommended.";

function asSet(values) {
  if (values instanceof Set) return values;
  return new Set(Array.isArray(values) ? values : []);
}

function imageMimeType(item) {
  const path = item?.imageObjectPath || "";
  if (/\.png$/i.test(path)) return "image/png";
  if (/\.webp$/i.test(path)) return "image/webp";
  return "image/jpeg";
}

async function loadImage(item, storage) {
  if (!item?.hasImage || !item.imageObjectPath || typeof storage?.readImageBuffer !== "function") return null;
  return storage.readImageBuffer(item.imageObjectPath);
}

async function transitionToCandidate(item, repository) {
  if (item.state === "Candidate_Matched") return item;
  if (!canTransitionItem(item.state, "Candidate_Matched")) return item;
  return repository.updateItemState(item.id, "Candidate_Matched");
}

export async function findMatchesForItem(newItem, deps = {}, now = Date.now()) {
  const repository = deps.repository || deps.firestore;
  if (!repository) throw new TypeError("Matching repository is required.");
  const gemini = deps.gemini;
  const allItems = await repository.listItems();
  const activeOpposite = allItems.filter((item) =>
    item.id !== newItem.id &&
    item.polarity !== newItem.polarity &&
    ACTIVE_MATCH_STATES.includes(item.state)
  );
  const existingMatches = await repository.listMatches();
  const alreadyEvaluatedKeys = new Set(existingMatches.map((match) => match.id));
  const candidates = [];
  let skipped = 0;
  const imageReadCache = new Map();
  const getCachedImage = (item) => {
    if (!item?.hasImage || !item.imageObjectPath || typeof deps.storage?.readImageBuffer !== "function") {
      return Promise.resolve(null);
    }
    if (!imageReadCache.has(item.id)) imageReadCache.set(item.id, loadImage(item, deps.storage));
    return imageReadCache.get(item.id);
  };

  if (newItem.polarity === "LOST") {
    const lockedFoundIds = await repository.findLockedFoundIdsForReporter?.(newItem.reporterUid) || new Set();
    const filtered = countFiltered(newItem, activeOpposite, {
      lockedFoundIds: asSet(lockedFoundIds),
      alreadyEvaluatedKeys
    });
    candidates.push(...filtered.survivors.map((found) => ({ lost: newItem, found })));
    skipped += filtered.skipped;
  } else if (newItem.polarity === "FOUND") {
    const lockedByReporter = new Map();
    for (const lost of activeOpposite) {
      if (!lockedByReporter.has(lost.reporterUid)) {
        const ids = await repository.findLockedFoundIdsForReporter?.(lost.reporterUid) || new Set();
        lockedByReporter.set(lost.reporterUid, asSet(ids));
      }
      const filtered = countFiltered(lost, [newItem], {
        lockedFoundIds: lockedByReporter.get(lost.reporterUid),
        alreadyEvaluatedKeys
      });
      candidates.push(...filtered.survivors.map((found) => ({ lost, found })));
      skipped += filtered.skipped;
    }
  }

  await repository.addAgentLog({
    agentName: "MatchingAgent",
    action: "PREFILTER_SKIPPED",
    itemId: newItem.id,
    claimId: null,
    usedGemini: false,
    summary: `Skipped ${skipped} impossible pairs before calling Gemini`,
    createdAt: now
  });

  candidates.sort((a, b) => {
    const score = ({ lost, found }) =>
      computeTimeScore(lost.eventTimestamp, found.eventTimestamp) +
      computeLocationScore(lost.coords, found.coords);
    return score(b) - score(a);
  });

  const savedMatches = [];
  for (const { lost, found } of candidates.slice(0, 5)) {
    let lostImageBuffer = null;
    let foundImageBuffer = null;
    if (lost.hasImage && found.hasImage) {
      [lostImageBuffer, foundImageBuffer] = await Promise.all([
        getCachedImage(lost),
        getCachedImage(found)
      ]);
    }
    let comparison = null;
    if (typeof gemini?.compareItems === "function") {
      try {
        comparison = await gemini.compareItems({
          lost,
          found,
          lostImageBuffer,
          foundImageBuffer,
          lostImageContentType: imageMimeType(lost),
          foundImageContentType: imageMimeType(found)
        });
      } catch {
        comparison = null;
      }
    }
    if (!comparison) comparison = null;
    const fallbackUsed = comparison === null;
    const hasBothImages = Buffer.isBuffer(lostImageBuffer) && Buffer.isBuffer(foundImageBuffer);
    const imageScore = fallbackUsed || !hasBothImages
      ? null
      : comparison.imageScore;
    const descriptionScore = fallbackUsed
      ? tokenOverlapScore(
          [lost.title, ...(lost.tags || []), lost.publicSummary],
          [found.title, ...(found.tags || []), found.publicSummary]
        )
      : comparison.descriptionScore;
    const timeScore = computeTimeScore(lost.eventTimestamp, found.eventTimestamp);
    const locationScore = computeLocationScore(lost.coords, found.coords);
    const score = computeMatchScore({ imageScore, descriptionScore, timeScore, locationScore });
    const tier = classifyTier(score.total, { capAtMedium: fallbackUsed });
    if (tier === "Low") {
      await repository.addAgentLog({
        agentName: "MatchingAgent",
        action: "MATCH_SCORED",
        itemId: newItem.id,
        claimId: null,
        usedGemini: !fallbackUsed,
        summary: "Scored a low-confidence item pair; no match was saved.",
        createdAt: now
      });
      continue;
    }

    const id = `${lost.id}__${found.id}`;
    let match = await repository.saveMatch({
      id,
      lostItemId: lost.id,
      foundItemId: found.id,
      lostReporterUid: lost.reporterUid,
      foundReporterUid: found.reporterUid,
      scores: {
        image: imageScore,
        description: descriptionScore,
        time: timeScore,
        location: locationScore,
        total: score.total
      },
      usedFallbackWeights: score.usedFallbackWeights,
      tier,
      rationale: fallbackUsed ? FALLBACK_RATIONALE : comparison.rationale,
      status: "Pending",
      evaluatedAt: now
    });
    if (tier === "High") {
      await Promise.all([
        transitionToCandidate(lost, repository),
        transitionToCandidate(found, repository)
      ]);
      match = await repository.updateMatch(id, { status: "Promoted" });
      await notify({
        eventType: "MATCH_HIGH",
        recipientUid: lost.reporterUid,
        itemIds: [lost.id, found.id]
      }, { repository }, now);
    }
    savedMatches.push(match);
    await repository.addAgentLog({
      agentName: "MatchingAgent",
      action: "MATCH_SCORED",
      itemId: newItem.id,
      claimId: null,
      usedGemini: !fallbackUsed,
      summary: `Scored a ${tier.toLowerCase()}-confidence match (${score.total}/100).`,
      createdAt: now
    });
  }
  return savedMatches;
}

export const run = findMatchesForItem;
