import * as intakeAgent from "./intakeAgent.js";
import * as matchingAgent from "./matchingAgent.js";
import * as verificationAgent from "./verificationAgent.js";
import * as handoverAgent from "./handoverAgent.js";
import { logger } from "../services/logger.js";

export async function handleNewReport(payload, file, user, deps) {
  // Accept a combined-object form as well as positional arguments.
  if (payload && typeof payload === "object" && payload.input && !deps) {
    deps = file;
    file = payload.file;
    user = payload.user;
    payload = payload.input;
  }
  const runner = deps?.intakeAgent?.run || deps?.intakeAgent || intakeAgent.run;
  const result = await (typeof runner === "function"
    ? runner({ input: payload, file, user }, deps)
    : runner.run({ input: payload, file, user }, deps));
  const item = result?.item || result;
  let matches = [];
  const matcher = deps?.matchingAgent?.findMatchesForItem || deps?.matchingAgent || matchingAgent.findMatchesForItem;
  try {
    const now = typeof deps?.now === "function"
      ? deps.now()
      : (typeof deps?.now === "number" ? deps.now : Date.now());
    matches = await (typeof matcher === "function"
      ? matcher(item, deps, now)
      : matcher.findMatchesForItem(item, deps, now));
  } catch {
    try {
      const repository = deps?.repository || deps?.firestore;
      await repository?.addAgentLog({
        agentName: "MatchingAgent",
        action: "MATCH_FAILED",
        itemId: item?.id || null,
        claimId: null,
        usedGemini: false,
        summary: "Matching could not be completed for this report."
      });
    } catch {
      logger.error("MATCH_FAILED agent log could not be persisted");
    }
    matches = [];
  }
  return { item, matches };
}

export function handleStartClaim(input, deps, now) {
  const runner = deps?.verificationAgent?.startClaim || verificationAgent.startClaim;
  return runner(input, deps, now);
}

export function handleSubmitVerification(input, deps, now) {
  const runner = deps?.verificationAgent?.submitAnswers || verificationAgent.submitAnswers;
  return runner(input, deps, now);
}

export function handleHandoverSchedule(input, deps, now) {
  const runner = deps?.handoverAgent?.schedule || handoverAgent.schedule;
  return runner(input, deps, now);
}

export function handleHandoverConfirm(input, deps, now) {
  const runner = deps?.handoverAgent?.confirm || handoverAgent.confirm;
  return runner(input, deps, now);
}
