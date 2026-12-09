import { getJson, postJson } from "./api.js";
import { button, icon } from "./views.js";
import { el } from "./utils.js";

const PERSONAS = Object.freeze([
  { accountId: "aarav", name: "Aarav", role: "Student · Claimant", testId: "demo-login-aarav" },
  { accountId: "meera", name: "Meera", role: "Finder", testId: "demo-login-meera" },
  { accountId: "rajesh", name: "Rajesh", role: "Staff", testId: "demo-login-rajesh" }
]);

let currentUser = null;

export function getCurrentUser() {
  return currentUser;
}

export function setCurrentUser(user) {
  currentUser = user;
}

export async function restoreSession() {
  try {
    currentUser = await getJson("/api/auth/me");
    return currentUser;
  } catch (error) {
    if (error.status === 401) {
      currentUser = null;
      return null;
    }
    throw error;
  }
}

export async function signIn(accountId) {
  try {
    await postJson("/api/auth/demo-login", { accountId });
    currentUser = await getJson("/api/auth/me");
    return currentUser;
  } catch (error) {
    currentUser = null;
    if (error.status === 404) {
      throw { status: 404, message: "Sign-in is turned off on this server." };
    }
    throw error;
  }
}

export async function signOut() {
  let failure = null;
  try {
    await postJson("/api/auth/logout", {});
  } catch (error) {
    failure = error;
  } finally {
    currentUser = null;
  }
  if (failure) throw failure;
}

export function renderLogin(container, onSignedIn) {
  const status = el("p", {
    className: "login-status",
    role: "status",
    "aria-live": "polite",
    "aria-atomic": "true",
    id: "login-error"
  });
  const cards = PERSONAS.map((persona) => {
    const action = button(`Sign in as ${persona.name}`, {
      className: "persona-button",
      testId: persona.testId
    });
    action.append(
      el("span", { className: "persona-role", textContent: persona.role }),
      icon(persona.accountId === "rajesh" ? "shield" : "check")
    );
    action.addEventListener("click", async () => {
      for (const control of container.querySelectorAll("button")) control.disabled = true;
      status.textContent = "Signing in…";
      status.className = "login-status";
      try {
        const user = await signIn(persona.accountId);
        status.textContent = "";
        onSignedIn(user);
      } catch (error) {
        status.textContent = error.message || "Sign-in could not be completed.";
        status.className = "login-error";
        status.setAttribute("role", "alert");
        status.setAttribute("aria-live", "assertive");
        for (const control of container.querySelectorAll("button")) control.disabled = false;
      }
    });
    return action;
  });
  const screen = el("section", { className: "screen login-screen" }, [
    el("div", { className: "login-intro" }, [
      icon("shield", "icon icon--large"),
      el("p", { className: "eyebrow", textContent: "Blind-Vault privacy enabled" }),
      el("h1", { textContent: "Sign in to TraceBack", tabIndex: -1 }),
      el("p", { className: "lead", textContent: "Choose a demo role to browse reports, share a lost item, or help at the desk." })
    ]),
    el("div", { className: "persona-grid", role: "group", "aria-label": "Demo personas" }, cards),
    status
  ]);
  container.replaceChildren(screen);
  screen.querySelector("h1")?.focus();
}
