import * as intakeAgent from "./intakeAgent.js";

export function runMatchingHook() {
  // Matching is intentionally empty; matching and verification start in Phase 5.4.
  return null;
}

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
  runMatchingHook();
  return result;
}
