import { getJson, patchJson, postJson, postItem, setUnauthorizedHandler } from "./api.js";
import { getCurrentUser, renderLogin, restoreSession, setCurrentUser, signOut } from "./auth.js";
import {
  button,
  errorPanel,
  feedControls,
  itemCard,
  matchCard,
  placeholderPanel,
  reportForm,
  stateBadge,
  toast,
} from "./views.js";
import {
  el,
  parseHashRoute,
  relativeTime,
  validateEventTime,
  validateImageFile,
  validateNote,
  validateTitle,
  validateDescription
} from "./utils.js";

const main = document.getElementById("main-content");
const userArea = document.getElementById("user-area");
const navigation = document.getElementById("primary-nav");
const globalStatus = document.getElementById("global-status");
const dialog = document.getElementById("confirm-dialog");
let pendingToast = null;

function announce(message) {
  globalStatus.textContent = "";
  window.requestAnimationFrame(() => { globalStatus.textContent = message; });
}

function announceAndToast(message, kind = "success") {
  pendingToast = { message, kind };
  announce(message);
}

function go(hash) {
  if (window.location.hash === hash) {
    renderRoute();
  } else {
    window.location.hash = hash;
  }
}

function routeLink(label, route, activeRoute) {
  const link = el("a", {
    href: `#${route}`,
    className: `nav-link${activeRoute === route ? " is-active" : ""}`,
    ...(activeRoute === route ? { "aria-current": "page" } : {})
  }, [label]);
  return link;
}

function renderShell(user, route) {
  userArea.replaceChildren();
  navigation.replaceChildren();
  if (!user) return;

  const roleLabel = user.role === "staff" ? "Staff" : user.displayName === "Meera" ? "Finder" : "Claimant";
  userArea.append(
    el("span", { className: "user-pill", textContent: `${user.displayName} · ${roleLabel}` })
  );
  const signOutButton = button("Sign out", { className: "button button--quiet" });
  signOutButton.addEventListener("click", async () => {
    try {
      await signOut();
      announce("You are signed out.");
    } catch (error) {
      announce(error.message || "Sign out could not be completed.");
    } finally {
      go("#login");
    }
  });
  userArea.append(signOutButton);

  const links = user.role === "staff"
    ? [
        ["Feed", "feed"], ["Staff Triage", "staff-triage"],
        ["Agent Ledger", "agent-ledger"], ["Alerts", "alerts"], ["Report Found", "report-found"]
      ]
    : [
        ["Feed", "feed"], ["Report Lost", "report-lost"], ["Report Found", "report-found"],
        ["My Cases", "cases"], ["Matches", "matches"], ["Alerts", "alerts"]
      ];
  navigation.append(...links.map(([label, path]) => routeLink(label, path, route)));
}

function screen(title, children = []) {
  const page = el("section", { className: "screen" });
  const heading = el("h1", { textContent: title, tabIndex: -1 });
  page.append(heading, ...children);
  main.replaceChildren(page);
  heading.focus();
  return page;
}

function loadingCards(count = 4) {
  return el("div", { className: "item-grid", "aria-busy": "true", "aria-label": "Loading items" },
    Array.from({ length: count }, () => el("div", { className: "card skeleton-card", "aria-hidden": "true" }, [
      el("span", { className: "skeleton skeleton--short" }),
      el("span", { className: "skeleton skeleton--title" }),
      el("span", { className: "skeleton skeleton--line" }),
      el("span", { className: "skeleton skeleton--line" })
    ]))
  );
}

async function loadFeed(grid, filters, now = Date.now()) {
  grid.replaceChildren(...Array.from(loadingCards().children));
  grid.setAttribute("aria-busy", "true");
  const params = new URLSearchParams();
  if (filters.polarity) params.set("polarity", filters.polarity);
  if (filters.category) params.set("category", filters.category);
  const query = params.toString();
  try {
    const data = await getJson(`/api/items${query ? `?${query}` : ""}`);
    const activeItems = (data?.items || []).filter((item) => !["Closed_Expired", "Handed_Over"].includes(item.state));
    grid.removeAttribute("aria-busy");
    if (!activeItems.length) {
      grid.replaceChildren(el("div", { className: "empty-state" }, [
        el("p", { textContent: "No lost or found items match your filters right now." }),
        button("Clear filters", { className: "button button--secondary" })
      ]));
      grid.querySelector("button")?.addEventListener("click", () => {
        filters.polarity = "";
        filters.category = "";
        document.getElementById("filter-polarity").value = "";
        document.getElementById("filter-category").value = "";
        loadFeed(grid, filters);
      });
      return;
    }
    activeItems.sort((left, right) => (right.createdAt || 0) - (left.createdAt || 0));
    grid.replaceChildren(...activeItems.map((item) => itemCard(item, { now })));
  } catch (error) {
    grid.removeAttribute("aria-busy");
    grid.replaceChildren(errorPanel("Could not load items. Retry.", () => loadFeed(grid, filters)));
  }
}

function renderFeed() {
  const page = screen("Lost & Found Feed");
  const intro = el("div", { className: "page-intro" }, [
    el("p", { className: "lead", textContent: "Browse reports across campus. Private details stay hidden until ownership is verified." }),
    el("div", { className: "button-row" }, [
      button("Report Lost", { className: "button button--primary" }),
      button("Report Found", { className: "button button--secondary" })
    ])
  ]);
  const controls = feedControls();
  const grid = el("div", { className: "item-grid", dataset: { testid: "feed-grid" } });
  const buttons = intro.querySelectorAll("button");
  buttons[0]?.addEventListener("click", () => go("#report-lost"));
  buttons[1]?.addEventListener("click", () => go("#report-found"));
  const filters = { polarity: "", category: "" };
  controls.querySelector("#filter-polarity")?.addEventListener("change", (event) => {
    filters.polarity = event.currentTarget.value;
    loadFeed(grid, filters);
  });
  controls.querySelector("#filter-category")?.addEventListener("change", (event) => {
    filters.category = event.currentTarget.value;
    loadFeed(grid, filters);
  });
  page.append(intro, controls, el("h2", { className: "section-heading", textContent: "Latest reports" }), grid);
  loadFeed(grid, filters);
  return page;
}

function localDateTime(date) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function setFormErrors(form, errors) {
  const summary = form.querySelector("#form-error-summary");
  const messages = Object.values(errors).filter(Boolean);
  if (messages.length) {
    summary.textContent = `Please fix ${messages.length} highlighted ${messages.length === 1 ? "field" : "fields"} and try again.`;
    summary.hidden = false;
    summary.focus();
  } else {
    summary.textContent = "";
    summary.hidden = true;
  }
  for (const [name, message] of Object.entries(errors)) {
    const input = form.elements.namedItem(name);
    const error = form.querySelector(`#${name}-error`);
    if (input) input.setAttribute("aria-invalid", message ? "true" : "false");
    if (error) error.textContent = message || "";
  }
}

function readPreview(file, container) {
  container.replaceChildren();
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    if (typeof reader.result !== "string") return;
    container.replaceChildren(el("img", {
      className: "upload-preview",
      src: reader.result,
      alt: `Selected image preview: ${file.name}`,
      loading: "lazy",
      decoding: "async"
    }));
  });
  reader.readAsDataURL(file);
}

function renderReport(polarity) {
  const found = polarity === "FOUND";
  const page = screen(found ? "Report a Found Item" : "Report a Lost Item", [
    el("p", {
      className: "lead",
      textContent: found
        ? "Tell us what you found. Your photo and private clue are protected in the Blind Vault."
        : "Tell TraceBack what you lost so it can search found reports."
    })
  ]);
  const form = reportForm(polarity);
  page.append(form);
  const timestamp = form.elements.namedItem("eventTimestamp");
  const now = new Date();
  timestamp.value = localDateTime(now);
  timestamp.max = localDateTime(now);
  timestamp.min = localDateTime(new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000));

  const imageInput = form.elements.namedItem("image");
  const preview = form.querySelector("#image-preview");
  imageInput.addEventListener("change", () => {
    const file = imageInput.files?.[0] || null;
    const error = validateImageFile(file);
    const errorNode = form.querySelector("#image-error");
    errorNode.textContent = error || "";
    imageInput.setAttribute("aria-invalid", error ? "true" : "false");
    if (error) {
      preview.replaceChildren();
      return;
    }
    readPreview(file, preview);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = imageInput.files?.[0] || null;
    const timeValue = timestamp.value ? new Date(timestamp.value).getTime() : Number.NaN;
    const errors = {
      title: validateTitle(form.elements.namedItem("title").value),
      description: validateDescription(form.elements.namedItem("description").value),
      eventTimestamp: validateEventTime(timeValue, Date.now(), polarity),
      image: validateImageFile(file),
      ...(found ? { privateFinderNote: validateNote(form.elements.namedItem("privateFinderNote").value) } : {})
    };
    if (!form.elements.namedItem("category").value) errors.category = "Choose a category.";
    if (!form.elements.namedItem("zoneId").value) errors.zoneId = "Choose a campus zone.";
    setFormErrors(form, errors);
    if (Object.values(errors).some(Boolean)) return;

    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    submit.textContent = found ? "Saving in the Blind Vault…" : "Analyzing report and scanning matches…";
    submit.setAttribute("aria-busy", "true");
    announce(submit.textContent);
    const body = new FormData();
    body.append("polarity", polarity);
    body.append("title", form.elements.namedItem("title").value.trim());
    body.append("category", form.elements.namedItem("category").value);
    body.append("zoneId", form.elements.namedItem("zoneId").value);
    body.append("eventTimestamp", String(timeValue));
    body.append("description", form.elements.namedItem("description").value.trim());
    if (found) body.append("privateFinderNote", form.elements.namedItem("privateFinderNote").value.trim());
    if (file) body.append("image", file);

    try {
      const result = await postItem(body);
      if (found) {
        announceAndToast("Found item locked in Blind Vault. We will alert you when a verified owner claims it.");
        go("#cases");
      } else {
        const highCount = (result.matches || []).filter((match) => match.tier === "High").length;
        const message = highCount
          ? `Report triaged. Found ${highCount} High-confidence ${highCount === 1 ? "match" : "matches"}!`
          : "Report triaged. Review any possible matches.";
        announceAndToast(message);
        go(`#matches?itemId=${encodeURIComponent(result.item.id)}`);
      }
    } catch (error) {
      setFormErrors(form, {});
      const summary = form.querySelector("#form-error-summary");
      summary.textContent = error.message || "The report could not be submitted. Check the form and retry.";
      summary.hidden = false;
      summary.focus();
      submit.disabled = false;
      submit.textContent = found ? "Submit Found Report" : "Submit Lost Report";
      submit.removeAttribute("aria-busy");
    }
  });
  return page;
}

function confirmAction(trigger, title, message) {
  return new Promise((resolve) => {
    const heading = el("h2", { id: "modal-title", textContent: title });
    const copy = el("p", { textContent: message });
    const actions = el("div", { className: "button-row modal-actions" });
    const cancel = button("Cancel", { className: "button button--secondary" });
    const confirm = button("Confirm", { className: "button button--danger" });
    actions.append(cancel, confirm);
    dialog.replaceChildren(heading, copy, actions);
    cancel.addEventListener("click", () => dialog.close("cancel"));
    confirm.addEventListener("click", () => dialog.close("confirm"));
    dialog.addEventListener("close", () => {
      trigger.focus();
      resolve(dialog.returnValue === "confirm");
    }, { once: true });
    dialog.showModal();
    cancel.focus();
  });
}

async function closeCase(item, trigger) {
  const approved = await confirmAction(
    trigger,
    "Close this report?",
    "This report will no longer be considered for new matches."
  );
  if (!approved) return;
  try {
    await patchJson(`/api/items/${encodeURIComponent(item.id)}/close`);
    announceAndToast("Report closed.");
    go("#cases");
  } catch (error) {
    announce(error.message || "The report could not be closed.");
  }
}

function renderCases() {
  const page = screen("My Reported Items & Active Claims");
  const content = el("div", { className: "case-list", "aria-busy": "true" });
  content.append(...Array.from({ length: 3 }, () => el("div", { className: "card skeleton-card", "aria-hidden": "true" }, [
    el("span", { className: "skeleton skeleton--title" }),
    el("span", { className: "skeleton skeleton--line" })
  ])));
  page.append(content);
  Promise.all([
    getJson("/api/items?mineOnly=true"),
    getJson("/api/claims"),
    getJson("/api/matches")
  ]).then(([itemData, claimData, matchData]) => {
    const items = itemData.items || [];
    const claims = claimData.claims || [];
    const matches = matchData.matches || [];
    content.removeAttribute("aria-busy");
    content.replaceChildren();
    if (!items.length && !claims.length) {
      content.append(el("div", { className: "empty-state" }, [
        el("p", { textContent: "You haven't reported any lost or found items yet." }),
        button("Report Lost", { className: "button button--primary" }),
        button("Report Found", { className: "button button--secondary" })
      ]));
      const actions = content.querySelectorAll("button");
      actions[0]?.addEventListener("click", () => go("#report-lost"));
      actions[1]?.addEventListener("click", () => go("#report-found"));
      return;
    }
    const ownIds = new Set(items.map((item) => item.id));
    if (items.length) content.append(el("h2", { className: "section-heading", textContent: "Your reported items" }));
    for (const item of items) {
      const row = el("article", { className: "card case-row" }, [
        el("div", { className: "card-heading" }, [
          el("h3", { textContent: item.title }),
          stateBadge(item.state)
        ]),
        el("p", { className: "item-meta", textContent: `${item.id} · ${item.polarity} · ${item.zoneName} · ${relativeTime(item.eventTimestamp)}` })
      ]);
      const itemMatches = matches
        .filter((match) => match.lostItemId === item.id || match.foundItemId === item.id)
        .sort((left, right) => (right.scores?.total || 0) - (left.scores?.total || 0));
      if (itemMatches.length) {
        row.append(el("p", { textContent: `Top match: ${itemMatches[0].scores.total}% ${itemMatches[0].tier}` }));
      }
      const actions = el("div", { className: "button-row" });
      const viewMatches = button("View matches", { className: "button button--secondary" });
      viewMatches.addEventListener("click", () => go(`#matches?itemId=${encodeURIComponent(item.id)}`));
      actions.append(viewMatches);
      if (["Triaged", "Candidate_Matched"].includes(item.state)) {
        const close = button("Close report", { className: "button button--quiet" });
        close.addEventListener("click", () => closeCase(item, close));
        actions.append(close);
      }
      row.append(actions);
      content.append(row);
    }
    if (claims.length) {
      content.append(el("h2", { className: "section-heading", textContent: "Active claims" }));
      for (const claim of claims) {
        const ownsLost = claim.lostItemId && ownIds.has(claim.lostItemId);
        const ownsFound = claim.foundItemId && ownIds.has(claim.foundItemId);
        const row = el("article", { className: "card case-row" }, [
          el("div", { className: "card-heading" }, [
            el("h3", { textContent: `Claim on ${claim.foundItemId}` }),
            stateBadge(claim.state)
          ]),
          el("p", { textContent: `${claim.attemptsRemaining} verification attempts remaining.` })
        ]);
        if (ownsLost && ["Pending_Questions", "Verifying"].includes(claim.state)) {
          const continueButton = button("Continue verification", { className: "button button--primary" });
          continueButton.addEventListener("click", () => go(`#verify/${claim.id}`));
          row.append(continueButton);
        }
        if ((ownsLost || ownsFound) && ["Verified", "Handover_Scheduled", "Completed"].includes(claim.state)) {
          const handover = button("View handover", { className: "button button--secondary" });
          handover.addEventListener("click", () => go(`#handover/${claim.id}`));
          row.append(handover);
        }
        content.append(row);
      }
    }
  }).catch(() => {
    content.removeAttribute("aria-busy");
    content.replaceChildren(errorPanel("Could not load your cases. Retry.", renderCases));
  });
}

async function startClaimForMatch(match, action) {
  action.disabled = true;
  action.textContent = "Starting verification…";
  try {
    if (match.tier === "Medium" && match.status !== "Promoted") {
      await postJson(`/api/matches/${encodeURIComponent(match.id)}/select`, {});
    }
    const result = await postJson("/api/claims", {
      foundItemId: match.foundItemId,
      lostItemId: match.lostItemId
    });
    announceAndToast("Claim started. Answer the ownership questions to continue.");
    go(`#verify/${result.claim.id}`);
  } catch (error) {
    announce(error.message || "Could not start verification.");
    action.disabled = false;
    action.textContent = match.tier === "Medium" ? "Promote & Verify" : "Verify Ownership & Claim Item";
  }
}

function renderMatches(itemId = "") {
  const page = screen(itemId ? `Match Results for ${itemId}` : "Your Match Results");
  const grid = el("div", { className: "match-list", "aria-busy": "true" });
  grid.append(el("p", { className: "loading-message", textContent: "Checking matches…" }));
  page.append(el("h2", { className: "section-heading", textContent: "Ranked possible matches" }), grid);
  const path = itemId ? `/api/matches?itemId=${encodeURIComponent(itemId)}` : "/api/matches";
  getJson(path).then((data) => {
    const matches = (data.matches || []).slice().sort((left, right) =>
      (right.scores?.total || 0) - (left.scores?.total || 0)
    );
    grid.removeAttribute("aria-busy");
    grid.replaceChildren();
    if (!matches.length) {
      grid.append(el("div", { className: "empty-state" }, [
        el("p", { textContent: "No matching items found yet. You will receive an alert automatically if a match appears." })
      ]));
      return;
    }
    for (const match of matches) {
      const card = matchCard(match, {
        onAction(event) {
          startClaimForMatch(match, event.currentTarget);
        }
      });
      grid.append(card);
    }
  }).catch((error) => {
    grid.removeAttribute("aria-busy");
    grid.replaceChildren(errorPanel(error.message || "Unable to load matches.", () => renderMatches(itemId)));
  });
}

function renderNotFound() {
  const page = screen("Page not found");
  const home = button("Go to feed", { className: "button button--primary" });
  home.addEventListener("click", () => go("#feed"));
  page.append(el("div", { className: "empty-state" }, [el("p", { textContent: "That page does not exist." }), home]));
}

function activeRouteName(parsed) {
  return parsed.route === "verify" || parsed.route === "verify-result" || parsed.route === "handover"
    ? parsed.route
    : parsed.route;
}

function renderRoute() {
  const parsed = parseHashRoute(window.location.hash || "#login");
  const user = getCurrentUser();
  if (parsed.route === "login") {
    renderShell(null, "login");
    renderLogin(main, (signedInUser) => {
      setCurrentUser(signedInUser);
      go(signedInUser.role === "staff" ? "#staff-triage" : "#feed");
    });
    return;
  }
  if (!user) {
    go("#login");
    return;
  }
  const route = activeRouteName(parsed);
  const staffOnly = ["staff-triage", "agent-ledger"].includes(route);
  if (staffOnly && user.role !== "staff") {
    go("#feed");
    return;
  }
  renderShell(user, route);
  switch (route) {
    case "feed": renderFeed(); break;
    case "report-lost": renderReport("LOST"); break;
    case "report-found": renderReport("FOUND"); break;
    case "cases": renderCases(); break;
    case "matches": renderMatches(parsed.query.itemId || ""); break;
    case "verify":
    case "verify-result":
    case "alerts":
    case "handover":
    case "staff-triage":
    case "agent-ledger":
      const placeholder = placeholderPanel({
        verify: "Ownership verification",
        "verify-result": "Verification result",
        alerts: "Notifications & simulated alerts",
        handover: "Handover & recovery",
        "staff-triage": "Staff helpdesk triage",
        "agent-ledger": "Agent activity ledger"
      }[route]);
      main.replaceChildren(placeholder);
      placeholder.querySelector("h1")?.focus();
      break;
    default: renderNotFound();
  }
  if (pendingToast) {
    const activeScreen = main.querySelector(".screen");
    activeScreen?.prepend(toast(pendingToast.message, pendingToast.kind));
    pendingToast = null;
  }
}

setUnauthorizedHandler(() => {
  setCurrentUser(null);
  if (window.location.hash !== "#login") window.location.hash = "#login";
});
window.addEventListener("hashchange", renderRoute);

async function start() {
  try {
    const user = await restoreSession();
    if (user && (!window.location.hash || window.location.hash === "#login")) {
      window.location.hash = user.role === "staff" ? "#staff-triage" : "#feed";
    } else {
      renderRoute();
    }
  } catch {
    setCurrentUser(null);
    renderRoute();
    announce("Session could not be restored. Choose a demo persona to sign in.");
  }
}

start();
