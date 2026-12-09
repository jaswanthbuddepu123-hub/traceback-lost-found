import {
  confirmHandover,
  getAgentLogs,
  getClaim,
  getJson,
  getNotifications,
  getStaffTriage,
  markNotificationRead,
  patchJson,
  postJson,
  postItem,
  scheduleHandover,
  seedDemoData,
  setUnauthorizedHandler,
  verifyClaim
} from "./api.js";
import { getCurrentUser, renderLogin, restoreSession, setCurrentUser, signOut } from "./auth.js";
import {
  button,
  errorPanel,
  emptyMessage,
  feedSummary,
  field,
  feedControls,
  handoverSummary,
  icon,
  itemCard,
  ledgerEntry,
  loadingMessage,
  lockedClaimCard,
  matchCard,
  notificationCard,
  pendingHandoverCard,
  reportForm,
  rankedMatchCard,
  sectionError,
  simulatedOutbox,
  staffSection,
  stateBadge,
  toast,
  verificationForm,
  verificationResultBanner
} from "./views.js";
import {
  el,
  parseHashRoute,
  relativeTime,
  validateEventTime,
  validateImageFile,
  validateNote,
  validateTitle,
  validateDescription,
  claimActionMessage,
  validatePickupText,
  validatePin,
  verificationResultVariant
} from "./utils.js";
const main = document.getElementById("main-content");
const userArea = document.getElementById("user-area");
const navigation = document.getElementById("primary-nav");
const globalStatus = document.getElementById("global-status");
const dialog = document.getElementById("confirm-dialog");
let pendingToast = null;
const verificationResults = new Map();
let lastUnreadCount = null;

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
      lastUnreadCount = null;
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
        ["My Cases", "cases"], ["Alerts", "alerts"]
      ];
  navigation.append(...links.map(([label, path]) => routeLink(label, path, route)));
  if (user.role !== "staff") refreshUnreadCount(user);
}

async function refreshUnreadCount(user) {
  try {
    const data = await getNotifications();
    if (getCurrentUser()?.uid !== user.uid) return;
    const count = (data.notifications || []).filter((notification) => !notification.read).length;
    const alertsLink = navigation.querySelector('a[href="#alerts"]');
    if (alertsLink) alertsLink.textContent = `Alerts (${count} unread)`;
    if (lastUnreadCount !== count) {
      announce(`You have ${count} unread alerts.`);
      lastUnreadCount = count;
    }
  } catch {
    if (getCurrentUser()?.uid === user.uid) announce("Unread alert count could not be loaded.");
  }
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
  return el("div", {
    className: "item-grid",
    "aria-busy": "true",
    "aria-label": "Loading items",
    role: "status",
    "aria-live": "polite"
  },
    Array.from({ length: count }, () => el("div", { className: "card skeleton-card", "aria-hidden": "true" }, [
      el("span", { className: "skeleton skeleton--short" }),
      el("span", { className: "skeleton skeleton--title" }),
      el("span", { className: "skeleton skeleton--line" }),
      el("span", { className: "skeleton skeleton--line" })
    ]))
  );
}

async function loadFeed(grid, filters, summary, more, state, append = false) {
  const requestId = ++state.requestId;
  const cursor = append ? state.nextCursor : null;
  if (!append) {
    state.items = [];
    state.nextCursor = null;
    grid.replaceChildren(...Array.from(loadingCards().children));
  } else {
    more.replaceChildren(loadingMessage("Loading more reports…"));
  }
  grid.setAttribute("aria-busy", "true");
  try {
    const params = new URLSearchParams({ limit: "20" });
    if (cursor) params.set("cursor", cursor);
    const data = await getJson(`/api/items?${params.toString()}`);
    if (requestId !== state.requestId) return;
    const items = data?.items || [];
    const existingIds = new Set(state.items.map((item) => item.id));
    state.items = append
      ? [...state.items, ...items.filter((item) => !existingIds.has(item.id))]
      : items;
    state.nextCursor = data?.nextCursor || null;
    summary.replaceChildren(...feedSummary(data?.summary || {}).childNodes);
    const activeItems = state.items.filter((item) =>
      !["Closed_Expired", "Handed_Over"].includes(item.state) &&
      (!filters.polarity || item.polarity === filters.polarity) &&
      (!filters.category || item.category === filters.category)
    );
    grid.removeAttribute("aria-busy");
    if (!activeItems.length && !state.nextCursor) {
      const empty = el("div", { className: "empty-state" }, [
        icon("search", "icon icon--large"),
        el("h2", { textContent: filters.polarity || filters.category ? "No reports match those filters" : "No active reports yet" }),
        el("p", {
          textContent: filters.polarity || filters.category
            ? "Try broadening your search or clear the filters to see all reports."
            : "New lost and found reports will appear here. Check back soon."
        })
      ]);
      if (filters.polarity || filters.category) {
        const clearButton = button("Clear filters", { className: "button button--secondary" });
        clearButton.addEventListener("click", () => {
          filters.polarity = "";
          filters.category = "";
          document.getElementById("filter-polarity").value = "";
          document.getElementById("filter-category").value = "";
          loadFeed(grid, filters, summary, more, state);
        });
        empty.append(clearButton);
      }
      grid.replaceChildren(empty);
    } else {
      activeItems.sort((left, right) => (right.createdAt || 0) - (left.createdAt || 0));
      grid.replaceChildren(...activeItems.map((item) => itemCard(item)));
      if (!activeItems.length) {
        grid.append(el("p", {
          className: "empty-state",
          role: "status",
          "aria-live": "polite",
          textContent: "No reports on this page match your filters. Load more reports or broaden your search."
        }));
      }
    }
    more.replaceChildren();
    if (state.nextCursor) {
      const loadMore = button("Load more reports", { className: "button button--secondary" });
      loadMore.addEventListener("click", () => loadFeed(grid, filters, summary, more, state, true));
      more.append(loadMore);
    }
  } catch (error) {
    if (requestId !== state.requestId) return;
    grid.removeAttribute("aria-busy");
    if (append) {
      more.replaceChildren(errorPanel(
        "We could not load more reports just now. Please try again.",
        () => loadFeed(grid, filters, summary, more, state, true)
      ));
    } else {
      grid.replaceChildren(errorPanel(
        error.message || "We could not load reports just now. Please try again.",
        () => loadFeed(grid, filters, summary, more, state)
      ));
    }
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
  const summary = feedSummary();
  const controls = feedControls();
  const grid = el("div", { className: "item-grid", dataset: { testid: "feed-grid" } });
  const more = el("div", { className: "feed-pagination" });
  const state = { items: [], nextCursor: null, requestId: 0 };
  const buttons = intro.querySelectorAll("button");
  buttons[0]?.addEventListener("click", () => go("#report-lost"));
  buttons[1]?.addEventListener("click", () => go("#report-found"));
  const filters = { polarity: "", category: "" };
  controls.querySelector("#filter-polarity")?.addEventListener("change", (event) => {
    filters.polarity = event.currentTarget.value;
    loadFeed(grid, filters, summary, more, state);
  });
  controls.querySelector("#filter-category")?.addEventListener("change", (event) => {
    filters.category = event.currentTarget.value;
    loadFeed(grid, filters, summary, more, state);
  });
  page.append(intro, summary, controls, el("h2", { className: "section-heading", textContent: "Latest reports" }), grid, more);
  loadFeed(grid, filters, summary, more, state);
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
    if (error) {
      error.textContent = message || "";
      if (message) {
        error.setAttribute("role", "alert");
        error.setAttribute("aria-live", "assertive");
        error.setAttribute("aria-atomic", "true");
      } else {
        error.removeAttribute("role");
        error.removeAttribute("aria-live");
        error.removeAttribute("aria-atomic");
      }
    }
  }
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
  const imageStatus = form.querySelector("#image-status");
  const imageError = form.querySelector("#image-error");
  const removePhotoButton = form.querySelector('[data-testid="remove-photo"]');
  let previewUrl = null;
  const clearPreview = (message = "No photo selected.") => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
    preview.replaceChildren();
    removePhotoButton.hidden = true;
    imageStatus.textContent = message;
  };

  window.addEventListener("hashchange", () => clearPreview(), { once: true });
  imageInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    imageInput.click();
  });
  imageInput.addEventListener("change", () => {
    const file = imageInput.files?.[0] || null;
    const error = validateImageFile(file);
    clearPreview(error ? "The selected file was not accepted." : "No photo selected.");
    imageError.textContent = error || "";
    imageInput.setAttribute("aria-invalid", error ? "true" : "false");
    if (error) {
      return;
    }
    if (!file) return;
    previewUrl = URL.createObjectURL(file);
    preview.append(el("img", {
      className: "upload-preview",
      src: previewUrl,
      alt: `Selected image preview: ${file.name}`,
      decoding: "async"
    }));
    imageStatus.textContent = `Selected ${file.name} (${formatFileSize(file.size)}).`;
    removePhotoButton.hidden = false;
  });
  removePhotoButton.addEventListener("click", () => {
    imageInput.value = "";
    imageInput.setAttribute("aria-invalid", "false");
    imageError.textContent = "";
    clearPreview();
    imageInput.focus();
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
    if (file) body.append(imageInput.name, file);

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
  Promise.all([getJson(path), getJson("/api/items?mineOnly=true")]).then(([data, ownItemData]) => {
    const matches = (data.matches || []).slice().sort((left, right) =>
      (right.scores?.total || 0) - (left.scores?.total || 0)
    );
    const user = getCurrentUser();
    const ownedLostIds = new Set((ownItemData.items || [])
      .filter((item) => item.polarity === "LOST")
      .map((item) => item.id));
    grid.removeAttribute("aria-busy");
    grid.replaceChildren();
    if (!matches.length) {
      grid.append(el("div", { className: "empty-state" }, [
        el("p", { textContent: "No matching items found yet. You will receive an alert automatically if a match appears." })
      ]));
      return;
    }
    for (const match of matches) {
      const canClaim = user?.role !== "staff" && ownedLostIds.has(match.lostItemId);
      const card = matchCard(match, canClaim ? {
        onAction(event) {
          startClaimForMatch(match, event.currentTarget);
        }
      } : {});
      grid.append(card);
    }
  }).catch((error) => {
    grid.removeAttribute("aria-busy");
    grid.replaceChildren(errorPanel(error.message || "Unable to load matches.", () => renderMatches(itemId)));
  });
}

function showWorkflowError(container, message) {
  let notice = container.querySelector(".request-error");
  if (!notice) {
    notice = el("p", {
      className: "error-summary request-error",
      role: "alert",
      "aria-live": "assertive",
      "aria-atomic": "true"
    });
    container.prepend(notice);
  }
  notice.textContent = message;
  notice.hidden = false;
}

function safeVerificationResult(result) {
  if (!result ||
      !["Verified", "Verifying", "Rejected_Locked"].includes(result.state) ||
      typeof result.passed !== "boolean" ||
      !Number.isInteger(result.attemptsRemaining) ||
      typeof result.message !== "string") {
    throw new Error("The verification result was invalid. Please try again from My Cases.");
  }
  return {
    state: result.state,
    passed: result.passed,
    attemptsRemaining: result.attemptsRemaining,
    message: result.message
  };
}

function renderVerificationResult(claimId) {
  const page = screen("Verification Result");
  const result = verificationResults.get(claimId);
  if (!result) {
    page.append(el("div", { className: "empty-state", role: "status" }, [
      icon("shield"),
      el("p", { textContent: "This result is no longer available in this session. Return to My Cases to continue." })
    ]));
    const back = button("Back to My Cases", { className: "button button--primary" });
    back.addEventListener("click", () => go("#cases"));
    page.append(back);
    return;
  }

  const variant = verificationResultVariant(result);
  page.append(verificationResultBanner(result, variant));
  const action = variant === "verified"
    ? button("Go to Handover", { className: "button button--primary" })
    : variant === "locked"
      ? button("Back to My Cases", { className: "button button--secondary" })
      : button("Try again with the same 3 questions", { className: "button button--primary" });
  action.addEventListener("click", () => {
    if (variant === "verified") go(`#handover/${claimId}`);
    else if (variant === "locked") go("#cases");
    else go(`#verify/${claimId}`);
  });
  page.append(action);
}

async function submitVerification(claimId, form, fields, submit, feedback) {
  const errors = {};
  const answers = [];
  for (const input of fields) {
    const answer = input.value.trim();
    answers.push(answer);
    if (answer.length < 1 || answer.length > 300) {
      errors[input.name] = "Enter an answer between 1 and 300 characters.";
    }
  }
  setFormErrors(form, errors);
  if (Object.values(errors).some(Boolean)) return;

  feedback.textContent = "Evaluating answers privately...";
  feedback.hidden = false;
  feedback.setAttribute("role", "status");
  feedback.setAttribute("aria-live", "polite");
  submit.disabled = true;
  submit.textContent = "Evaluating answers privately...";
  submit.setAttribute("aria-busy", "true");
  try {
    const result = safeVerificationResult(await verifyClaim(claimId, answers));
    verificationResults.set(claimId, result);
    go(`#verify-result/${claimId}`);
  } catch (error) {
    if (error.status === 423) {
      verificationResults.set(claimId, {
        state: "Rejected_Locked",
        passed: false,
        attemptsRemaining: 0,
        message: "Verification locked after 3 unsuccessful attempts. For owner safety, further attempts on this item are blocked and helpdesk staff have been notified."
      });
      go(`#verify-result/${claimId}`);
      return;
    }
    const message = error.status === 503
      ? claimActionMessage(503)
      : error.status === 429
        ? claimActionMessage(429)
        : error.status === 400
          ? "Please answer all 3 questions before submitting."
          : error.message || "Verification could not be completed. Please retry.";
    feedback.textContent = message;
    feedback.hidden = false;
    feedback.setAttribute("role", "alert");
    feedback.setAttribute("aria-live", "assertive");
    submit.disabled = false;
    submit.textContent = "Submit Verification Answers";
    submit.removeAttribute("aria-busy");
  }
}

function renderVerification(claimId) {
  const page = screen("Ownership Verification");
  const content = el("div", { className: "workflow-content", "aria-busy": "true" }, [
    loadingMessage("Loading verification questions…")
  ]);
  page.append(content);
  getClaim(claimId).then(({ claim }) => {
    if (claim.state === "Rejected_Locked") {
      verificationResults.set(claimId, {
        state: claim.state,
        passed: false,
        attemptsRemaining: claim.attemptsRemaining,
        message: "Verification locked after 3 unsuccessful attempts. For owner safety, further attempts on this item are blocked and helpdesk staff have been notified."
      });
      go(`#verify-result/${claimId}`);
      return;
    }
    if (!Array.isArray(claim.questions) || claim.questions.length !== 3) {
      throw new Error("The verification questions could not be loaded.");
    }
    const intro = el("p", {
      className: "lead",
      textContent: "Answer these 3 questions about your item. Questions stay the same if you need to retry."
    });
    const { form, fields, submit } = verificationForm(claim);
    const feedback = el("p", {
      className: "request-error",
      hidden: true,
      "aria-live": "polite",
      "aria-atomic": "true"
    });
    form.append(feedback);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitVerification(claimId, form, fields.map((wrapper) => wrapper.querySelector("textarea")), submit, feedback);
    });
    content.removeAttribute("aria-busy");
    content.replaceChildren(intro, form);
  }).catch((error) => {
    content.removeAttribute("aria-busy");
    content.replaceChildren(errorPanel(error.message || "Could not load verification questions. Retry.", () => renderVerification(claimId)));
  });
}

function updateUnreadCount(notifications) {
  const count = notifications.filter((notification) => !notification.read).length;
  const alertsLink = navigation.querySelector('a[href="#alerts"]');
  if (alertsLink) alertsLink.textContent = `Alerts (${count} unread)`;
  if (lastUnreadCount !== count) {
    announce(`You have ${count} unread alerts.`);
    lastUnreadCount = count;
  }
}

function renderAlerts() {
  const page = screen("Notifications & Alert Outbox");
  const list = el("div", { className: "notification-list", "aria-busy": "true" }, [
    loadingMessage("Loading notifications…")
  ]);
  const outbox = el("div");
  page.append(
    el("section", { className: "alerts-section" }, [
      el("h2", { textContent: "In-app alerts" }),
      list
    ]),
    outbox
  );

  async function loadNotifications() {
    list.setAttribute("aria-busy", "true");
    list.replaceChildren(loadingMessage("Loading notifications…"));
    try {
      const data = await getNotifications();
      const notifications = data.notifications || [];
      list.removeAttribute("aria-busy");
      updateUnreadCount(notifications);
      list.replaceChildren(...(notifications.length
        ? notifications.map((notification) => notificationCard(notification, async (id, control) => {
            control.disabled = true;
            try {
              await markNotificationRead(id);
              announce("Notification marked as read.");
              await loadNotifications();
            } catch (error) {
              control.disabled = false;
              showWorkflowError(list, error.message || "Could not mark the notification as read.");
            }
          }))
        : [emptyMessage("You're all caught up — no notifications yet.")]));
      outbox.replaceChildren(simulatedOutbox(notifications));
    } catch (error) {
      list.removeAttribute("aria-busy");
      list.replaceChildren(errorPanel(error.message || "Could not load notifications. Retry.", loadNotifications));
    }
  }
  loadNotifications();
}

function renderHandover(claimId) {
  const page = screen("Handover & Recovery");
  const content = el("div", { className: "handover-content", "aria-busy": "true" }, [
    loadingMessage("Loading handover details…")
  ]);
  page.append(content);

  async function loadHandover() {
    content.setAttribute("aria-busy", "true");
    try {
      const response = await getClaim(claimId);
      const claim = response.claim;
      const itemResponse = await getJson(`/api/items/${encodeURIComponent(claim.foundItemId)}`);
      const item = itemResponse.item;
      const user = getCurrentUser();
      const isClaimant = typeof response.handoverPin === "string" && user?.role !== "staff";
      const pin = claim.state === "Completed" ? null : (isClaimant ? response.handoverPin : null);
      const children = [handoverSummary(claim, item, pin)];

      if (claim.state === "Completed") {
        children.push(el("div", {
          className: "result-banner result-banner--verified",
          role: "status",
          "aria-live": "polite"
        }, [icon("check"), el("p", { textContent: "Recovery Complete!" })]));
      } else if (!isClaimant && ["Verified", "Handover_Scheduled"].includes(claim.state)) {
        if (claim.state === "Verified") {
          const scheduleForm = el("form", { className: "workflow-form", noValidate: true }, [
            el("h2", { textContent: "Schedule pickup" }),
            field({
              id: "pickupLocation",
              label: "Pickup location",
              value: claim.pickupLocation || "",
              required: true,
              hint: "Enter 3 to 80 characters.",
              attributes: { minLength: 3, maxLength: 80 }
            }),
            field({
              id: "pickupWindow",
              label: "Pickup window",
              value: claim.pickupWindow || "",
              required: true,
              hint: "Enter 3 to 80 characters.",
              attributes: { minLength: 3, maxLength: 80 }
            }),
            button("Save Schedule", { type: "submit", className: "button button--primary" })
          ]);
          scheduleForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const location = scheduleForm.elements.namedItem("pickupLocation");
            const windowField = scheduleForm.elements.namedItem("pickupWindow");
            const locationError = validatePickupText(location.value);
            const windowError = validatePickupText(windowField.value);
            setFieldError(scheduleForm, location, locationError);
            setFieldError(scheduleForm, windowField, windowError);
            if (locationError || windowError) {
              showWorkflowError(scheduleForm, "Please correct the highlighted pickup fields.");
              return;
            }
            const control = scheduleForm.querySelector('[type="submit"]');
            control.disabled = true;
            try {
              await scheduleHandover(claimId, location.value.trim(), windowField.value.trim());
              announce("Pickup schedule saved.");
              await loadHandover();
            } catch (error) {
              control.disabled = false;
              showWorkflowError(scheduleForm, error.message || "Could not save the pickup schedule.");
            }
          });
          children.push(scheduleForm);
        }

        const confirmForm = el("form", { className: "workflow-form", noValidate: true }, [
          el("h2", { textContent: "Confirm handover" }),
          ...(claim.state === "Verified" && user?.role !== "staff"
            ? [el("p", {
                className: "field-hint",
                role: "status",
                textContent: "Schedule pickup before confirming the handover."
              })]
            : []),
          field({
            id: "handoverPin",
            label: "Claimant 6-digit PIN",
            required: true,
            hint: "Enter the 6-digit PIN shown by the claimant.",
            attributes: {
              inputMode: "numeric",
              maxLength: 6,
              autocomplete: "one-time-code",
              pattern: "[0-9]{6}"
            }
          }),
          button("Confirm Handover", {
            type: "submit",
            className: "button button--primary",
            disabled: claim.state === "Verified" && user?.role !== "staff"
          })
        ]);
        confirmForm.addEventListener("submit", async (event) => {
          event.preventDefault();
          const pinInput = confirmForm.elements.namedItem("handoverPin");
          const pinError = validatePin(pinInput.value);
          setFieldError(confirmForm, pinInput, pinError);
          if (pinError) {
            showWorkflowError(confirmForm, pinError);
            return;
          }
          const control = confirmForm.querySelector('[type="submit"]');
          control.disabled = true;
          try {
            await confirmHandover(claimId, pinInput.value);
            pinInput.value = "";
            announce("Recovery Complete!");
            await loadHandover();
          } catch (error) {
            control.disabled = false;
            showWorkflowError(confirmForm, error.status
              ? claimActionMessage(error.status)
              : error.message || "Handover could not be confirmed.");
          }
        });
        children.push(confirmForm);
      } else if (!isClaimant) {
        children.push(el("p", {
          className: "privacy-note",
          role: "status",
          textContent: "Handover actions are available after ownership is verified."
        }));
      }

      content.removeAttribute("aria-busy");
      content.replaceChildren(...children);
    } catch (error) {
      content.removeAttribute("aria-busy");
      content.replaceChildren(errorPanel(error.message || "Could not load handover details. Retry.", loadHandover));
    }
  }
  loadHandover();
}

function setFieldError(form, control, message) {
  const error = form.querySelector(`#${control.id}-error`);
  control.setAttribute("aria-invalid", message ? "true" : "false");
  if (error) {
    error.textContent = message || "";
    if (message) {
      error.setAttribute("role", "alert");
      error.setAttribute("aria-live", "assertive");
      error.setAttribute("aria-atomic", "true");
    } else {
      error.removeAttribute("role");
      error.removeAttribute("aria-live");
      error.removeAttribute("aria-atomic");
    }
  }
}

function renderStaffTriage() {
  const page = screen("Staff Helpdesk Triage");
  const seedStatus = el("p", { className: "seed-status", role: "status", hidden: true });
  const seedButton = button("Reset / Seed Demo Data", { className: "button button--primary" });
  seedButton.addEventListener("click", async () => {
    if (!await confirmAction(seedButton, "Reset and seed demo data?", "Seeded demo records will be replaced.")) return;
    seedButton.disabled = true;
    try {
      const result = await seedDemoData();
      seedStatus.textContent = `Seeded ${result.seededCount} demo items.`;
      seedStatus.hidden = false;
      await loadTriage();
    } catch (error) {
      seedStatus.textContent = error.status === 404
        ? "Demo seeding is turned off on this server."
        : error.message || "Demo data could not be seeded.";
      seedStatus.hidden = false;
    } finally {
      seedButton.disabled = false;
    }
  });
  const pendingContent = el("div");
  const matchesContent = el("div");
  const lockedContent = el("div");
  const pendingSection = staffSection("Pending handovers", [pendingContent]);
  const matchesSection = staffSection("Ranked matches", [matchesContent]);
  const lockedSection = staffSection("Locked false-claim alerts", [lockedContent]);
  page.append(seedButton, seedStatus, pendingSection, matchesSection, lockedSection);

  async function loadTriage() {
    pendingContent.replaceChildren(loadingMessage("Loading handovers…"));
    matchesContent.replaceChildren(loadingMessage("Loading ranked matches…"));
    lockedContent.replaceChildren(loadingMessage("Loading locked claims…"));
    try {
      const data = await getStaffTriage();
      const handovers = data.pendingHandovers || [];
      const matches = (data.matches || []).slice().sort((left, right) =>
        (right.scores?.total || 0) - (left.scores?.total || 0)
      );
      const locked = data.lockedClaims || [];
      pendingContent.replaceChildren(...(handovers.length
        ? handovers.map((claim) => pendingHandoverCard(claim))
        : [emptyMessage("No pending handovers.")]));
      matchesContent.replaceChildren(...(matches.length
        ? matches.map(rankedMatchCard)
        : [emptyMessage("No ranked matches to review.")]));
      lockedContent.replaceChildren(...(locked.length
        ? locked.map(lockedClaimCard)
        : [emptyMessage("No locked false-claim alerts.")]));
    } catch (error) {
      const retry = () => loadTriage();
      pendingContent.replaceChildren(sectionError(error.message || "Could not load pending handovers.", retry));
      matchesContent.replaceChildren(sectionError(error.message || "Could not load ranked matches.", retry));
      lockedContent.replaceChildren(sectionError(error.message || "Could not load locked claims.", retry));
    }
  }
  loadTriage();
}

function renderAgentLedger() {
  const page = screen("Agent Activity Ledger");
  const content = el("div", { "aria-busy": "true" }, [
    loadingMessage("Loading agent activity…")
  ]);
  page.append(content);
  async function loadLogs() {
    content.setAttribute("aria-busy", "true");
    try {
      const data = await getAgentLogs();
      const logs = data.logs || [];
      content.removeAttribute("aria-busy");
      content.replaceChildren(...(logs.length
        ? [el("ol", {
            className: "agent-ledger",
            dataset: { testid: "agent-ledger-list" }
          }, logs.map(ledgerEntry))]
        : [emptyMessage("No agent activity has been recorded yet.")]));
    } catch (error) {
      content.removeAttribute("aria-busy");
      content.replaceChildren(errorPanel(error.message || "Could not load the agent ledger. Retry.", loadLogs));
    }
  }
  loadLogs();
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
  if (window.location.hash === "#main-content") {
    main.focus();
    return;
  }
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
    case "verify": renderVerification(parsed.params.id); break;
    case "verify-result": renderVerificationResult(parsed.params.id); break;
    case "alerts": renderAlerts(); break;
    case "handover": renderHandover(parsed.params.id); break;
    case "staff-triage": renderStaffTriage(); break;
    case "agent-ledger": renderAgentLedger(); break;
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
