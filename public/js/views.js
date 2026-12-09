import { CATEGORIES, ZONES, el, relativeTime, scorePercent, tierLabel } from "./utils.js";

const ICON_PATHS = Object.freeze({
  check: ["M5 12l4 4L19 6"],
  lock: ["M6 10V7a6 6 0 0 1 12 0v3", "M5 10h14v11H5z"],
  warning: ["M12 3 2.8 20h18.4L12 3z", "M12 9v4", "M12 17h.01"],
  x: ["M6 6l12 12", "M18 6 6 18"],
  search: ["M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16z", "m17 17 4 4"],
  upload: ["M12 16V4", "m7 9 5-5 5 5", "M5 14v5h14v-5"],
  shield: ["M12 3 20 6v5c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10V6l8-3z", "m9 12 2 2 4-4"],
  electronics: ["M7 3h10v18H7z", "M11 18h2"],
  wallet: ["M3 6h18v14H3z", "M3 9h18", "M16 14h.01"],
  keys: ["M14 8a5 5 0 1 1-9.9 1", "M9 10l10 10", "M16 17l2-2", "M18 19l2-2"],
  bag: ["M5 8h14v13H5z", "M9 8V5a3 3 0 0 1 6 0v3"],
  bottle: ["M9 3h6", "M10 3v5l-3 3v10h10V11l-3-3V3"],
  documents: ["M6 3h9l3 3v15H6z", "M15 3v4h4", "M9 12h6", "M9 16h6"]
});

const CATEGORY_ICONS = Object.freeze({
  Electronics: "electronics",
  "Wallet/ID": "wallet",
  Keys: "keys",
  Bags: "bag",
  "Bottle/Gear": "bottle",
  Documents: "documents",
  Other: "search"
});

export function icon(name, className = "icon") {
  const paths = ICON_PATHS[name] || ICON_PATHS.search;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const data of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", data);
    svg.appendChild(path);
  }
  return svg;
}

export function button(label, {
  type = "button",
  className = "button",
  disabled = false,
  testId,
  ariaLabel
} = {}) {
  return el("button", {
    type,
    className,
    disabled,
    ...(testId ? { dataset: { testid: testId } } : {}),
    ...(ariaLabel ? { "aria-label": ariaLabel } : {})
  }, [String(label)]);
}

export function field({
  id,
  label,
  className = "field",
  type = "text",
  control = "input",
  value = "",
  hint = "",
  error = "",
  required = false,
  options = [],
  attributes = {}
}) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : "", errorId].filter(Boolean).join(" ");
  const controlProps = {
    id,
    name: id,
    ...(control === "input" ? { type } : {}),
    value,
    required,
    className: "field-control",
    "aria-required": required ? "true" : "false",
    "aria-invalid": error ? "true" : "false",
    "aria-describedby": describedBy,
    ...attributes
  };
  let input;
  if (control === "select") {
    input = el("select", controlProps, [
      el("option", { value: "", textContent: "Choose an option" }),
      ...options.map((option) => el("option", {
        value: option.value,
        textContent: option.label,
        selected: String(value) === String(option.value)
      }))
    ]);
  } else if (control === "textarea") {
    input = el("textarea", controlProps);
    input.value = String(value || "");
  } else {
    input = el("input", controlProps);
  }
  const labelNode = el("label", { htmlFor: id, textContent: label });
  const children = [labelNode, input];
  if (hint) children.push(el("p", { id: hintId, className: "field-hint", textContent: hint }));
  children.push(el("p", {
    id: errorId,
    className: "field-error",
    textContent: error,
    role: error ? "alert" : undefined,
    "aria-live": error ? "assertive" : undefined,
    "aria-atomic": error ? "true" : undefined
  }));
  return el("div", {
    className,
    dataset: { testid: `field-${id}` }
  }, children);
}

export function toast(message, kind = "info") {
  return el("div", {
    className: `toast toast--${kind}`,
    role: "status",
    "aria-live": "polite",
    "aria-atomic": "true",
    dataset: { testid: "toast-status" }
  }, [icon(kind === "error" ? "warning" : "check"), el("span", { textContent: message })]);
}

export function stateBadge(state) {
  const tone = state === "Candidate_Matched" || state === "Verified" || state === "Handed_Over"
    ? "success"
    : state === "Rejected_Locked" || state === "Closed_Expired"
      ? "danger"
      : "warning";
  const symbol = tone === "success" ? "check" : tone === "danger" ? "x" : "warning";
  return el("span", { className: `state-badge state-badge--${tone}` }, [
    icon(symbol),
    el("span", { textContent: String(state || "Unknown").replaceAll("_", " ") })
  ]);
}

export function feedSummary(summary = {}) {
  const counts = [
    ["Lost", summary.lost || 0],
    ["Found", summary.found || 0],
    ["Matched", summary.matched || 0],
    ["Returned", summary.returned || 0]
  ];
  return el("dl", {
    className: "feed-summary",
    "aria-label": "Feed summary"
  }, counts.flatMap(([label, count]) => [
    el("div", { className: "feed-summary__item" }, [
      el("dt", { textContent: label }),
      el("dd", { textContent: String(count) })
    ])
  ]));
}

function categoryTile(category) {
  const normalized = Object.hasOwn(CATEGORY_ICONS, category) ? category : "Other";
  const categoryClass = normalized.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const label = String(category || "Other");
  return el("div", {
    className: `category-tile category-tile--${categoryClass}`,
    role: "img",
    "aria-label": `${label} category illustration; no photo available`
  }, [icon(CATEGORY_ICONS[normalized], "icon icon--large")]);
}

export function confidenceBadge(tier, total) {
  const tone = tier === "High" ? "high" : tier === "Medium" ? "medium" : "low";
  const symbol = tier === "High" ? "check" : tier === "Medium" ? "warning" : "x";
  return el("span", {
    className: `confidence-badge confidence-badge--${tone}`,
    dataset: { testid: "badge-confidence" }
  }, [icon(symbol), el("span", { textContent: tierLabel(tier, total) })]);
}

export function itemCard(item, { now = Date.now(), actionLabel, onAction } = {}) {
  const article = el("article", {
    className: "card item-card",
    dataset: { testid: `item-card-${item.id}` },
    "aria-labelledby": `title-${item.id}`
  });
  const heading = el("div", { className: "card-heading" }, [
    el("span", { className: "polarity-tag", textContent: item.polarity === "FOUND" ? "Found item" : "Lost item" }),
    stateBadge(item.state)
  ]);
  const image = item.imageAvailable && item.hasImage
    ? el("img", {
        className: "item-image",
        src: `/api/items/${item.id}/image`,
        alt: `Uploaded photo of ${item.title} reported at ${item.zoneName || "campus"}`,
        loading: "lazy",
        decoding: "async"
      })
    : categoryTile(item.category);
  const details = el("div", { className: "item-details" }, [
    el("h3", { id: `title-${item.id}`, textContent: item.title }),
    el("p", { className: "item-summary", textContent: item.publicSummary || "" }),
    el("span", { className: "privacy-chip" }, [icon("lock"), el("span", { textContent: "Private details protected" })]),
    el("p", { className: "item-meta", textContent: `${item.category || "Other"} · ${item.zoneName || "Campus"} · ${relativeTime(item.eventTimestamp, now)}` })
  ]);
  article.append(heading, image, details);
  if (actionLabel && typeof onAction === "function") {
    const action = button(actionLabel, { className: "button button--secondary" });
    action.addEventListener("click", onAction);
    article.append(action);
  }
  return article;
}

function scoreBar(label, score, weight) {
  const percent = scorePercent(score);
  return el("div", { className: "score-row" }, [
    el("div", { className: "score-label" }, [
      el("span", { textContent: label }),
      el("strong", { textContent: `${percent}% · ${weight}` })
    ]),
    el("progress", {
      className: "score-track",
      max: 100,
      value: percent,
      role: "progressbar",
      "aria-label": `${label} ${percent} percent`,
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": String(percent)
    })
  ]);
}

export function scoreBreakdown(scores = {}, fallback = false) {
  const rows = [];
  if (!fallback) rows.push(scoreBar("Image similarity", scores.image, "35%"));
  rows.push(scoreBar("Description match", scores.description, fallback ? "50%" : "30%"));
  rows.push(scoreBar("Location proximity", scores.location, fallback ? "30%" : "20%"));
  rows.push(scoreBar("Time proximity", scores.time, fallback ? "20%" : "15%"));
  return el("div", { className: "score-breakdown", dataset: { testid: "score-breakdown" } }, rows);
}

export function matchCard(match, { onAction } = {}) {
  const item = match.otherItem || {};
  const fallback = Boolean(match.usedFallbackWeights);
  const card = el("article", { className: "card match-card" }, [
    el("div", { className: "card-heading" }, [
      el("h3", { textContent: item.title || `Possible match ${match.foundItemId}` }),
      confidenceBadge(match.tier, match.scores?.total)
    ]),
    el("p", { className: "item-summary", textContent: item.publicSummary || `${match.lostItemId} ↔ ${match.foundItemId}` }),
    el("p", { className: "match-rationale" }, [
      el("strong", { textContent: "Why this match: " }),
      el("q", { textContent: match.rationale || "The reports share some matching details." })
    ]),
    fallback
      ? el("p", { className: "fallback-note", textContent: "No-photo scoring used (Description 50% / Location 30% / Time 20%)" })
      : null,
    scoreBreakdown(match.scores, fallback),
    el("p", { className: "privacy-note" }, [
      icon("lock"),
      el("span", { textContent: "Details hidden to protect the owner. Answer 3 ownership questions to verify." })
    ])
  ]);
  if (typeof onAction === "function") {
    const label = match.tier === "Medium" ? "Promote & Verify" : "Verify Ownership & Claim Item";
    const action = button(label, { className: "button button--primary" });
    action.addEventListener("click", onAction);
    card.append(action);
  }
  return card;
}

export function reportForm(polarity, values = {}, errors = {}) {
  const found = polarity === "FOUND";
  const form = el("form", { id: "report-form", className: "report-form", noValidate: true });
  const summary = el("div", {
    id: "form-error-summary",
    className: "error-summary",
    role: "alert",
    "aria-live": "assertive",
    "aria-atomic": "true",
    tabIndex: -1,
    hidden: true
  });
  form.append(summary);
  const rows = [
    field({ id: "title", label: "Item title", value: values.title || "", error: errors.title, required: true, attributes: { maxLength: 80, autocomplete: "off" } }),
    field({
      id: "category", label: "Category", control: "select", value: values.category || "", error: errors.category, required: true,
      options: CATEGORIES.map((category) => ({ value: category, label: category }))
    }),
    field({
      id: "zoneId", label: "Campus zone", control: "select", value: values.zoneId || "", error: errors.zoneId, required: true,
      options: ZONES.map((zone) => ({ value: zone.id, label: zone.label }))
    }),
    field({
      id: "eventTimestamp",
      label: found ? "When did you find it?" : "When did you lose it?",
      type: "datetime-local",
      value: values.eventTimestamp || "",
      error: errors.eventTimestamp,
      required: true
    }),
    field({
      id: "description",
      className: "field field--wide",
      label: found ? "Public/general notes" : "Description",
      control: "textarea",
      value: values.description || "",
      error: errors.description,
      hint: "Mention general details. For lost items, include unique marks you remember.",
      required: true,
      attributes: { maxLength: 500, rows: 4 }
    })
  ];
  form.append(...rows);
  if (found) {
    form.append(el("aside", { className: "vault-banner" }, [
      icon("shield"),
      el("p", { textContent: "Photos and private clues are locked in our Blind Vault. Unverified users cannot see them." })
    ]));
    form.append(field({
      id: "privateFinderNote",
      className: "field field--wide",
      label: "Private clue (hidden)",
      control: "textarea",
      value: values.privateFinderNote || "",
      error: errors.privateFinderNote,
      hint: "Only used to quiz claimants. Never shown publicly.",
      attributes: { maxLength: 300, rows: 3 }
    }));
  }
  const uploadHintId = "image-hint";
  form.append(el("div", { className: "field upload-field" }, [
    el("input", {
      id: "item-photo",
      name: "image",
      type: "file",
      className: "visually-hidden-file",
      accept: "image/jpeg,image/png,image/webp",
      "aria-invalid": "false",
      "aria-describedby": `${uploadHintId} image-status image-error`
    }),
    el("label", { htmlFor: "item-photo", className: "upload-box", dataset: { testid: "upload-box" } }, [
      icon("upload"),
      el("span", { textContent: found ? "Item photo (recommended)" : "Reference photo (optional)" }),
      el("span", { className: "field-hint", textContent: "Choose a JPEG, PNG, or WebP image (up to 5 MB)" })
    ]),
    el("p", { id: uploadHintId, className: "field-hint", textContent: "Photos are private and shown only when permitted." }),
    el("p", {
      id: "image-status",
      className: "field-hint",
      role: "status",
      "aria-live": "polite",
      "aria-atomic": "true",
      textContent: "No photo selected."
    }),
    el("p", { id: "image-error", className: "field-error", textContent: errors.image }),
    el("div", { id: "image-preview" }),
    el("button", {
      type: "button",
      className: "button button--secondary",
      hidden: true,
      dataset: { testid: "remove-photo" },
      textContent: "Remove photo"
    })
  ]));
  const submit = button(found ? "Submit Found Report" : "Submit Lost Report", {
    type: "submit",
    className: "button button--primary",
    testId: "btn-submit-report"
  });
  form.append(submit);
  return form;
}

export function feedControls({ polarity = "", category = "" } = {}) {
  return el("div", { className: "filter-bar" }, [
    field({
      id: "filter-polarity",
      label: "Polarity",
      control: "select",
      value: polarity,
      options: [
        { value: "", label: "All items" },
        { value: "FOUND", label: "Found" },
        { value: "LOST", label: "Lost" }
      ]
    }),
    field({
      id: "filter-category",
      label: "Category",
      control: "select",
      value: category,
      options: [{ value: "", label: "All categories" }, ...CATEGORIES.map((value) => ({ value, label: value }))]
    })
  ]);
}

export function placeholderPanel(title, description = "Coming in the next build step.") {
  return el("section", { className: "screen" }, [
    el("h1", { textContent: title, tabIndex: -1 }),
    el("div", { className: "empty-state" }, [
      icon("shield"),
      el("p", { textContent: description })
    ])
  ]);
}

export function errorPanel(message, onRetry) {
  const panel = el("div", {
    className: "error-panel",
    role: "alert",
    "aria-live": "assertive",
    "aria-atomic": "true"
  }, [
    icon("warning"),
    el("p", { textContent: message })
  ]);
  if (onRetry) {
    const retry = button("Retry", { className: "button button--secondary" });
    retry.addEventListener("click", onRetry);
    panel.append(retry);
  }
  return panel;
}

export function verificationForm(claim) {
  const fields = claim.questions.map((question, index) => field({
    id: `verification-answer-${index + 1}`,
    label: `${index + 1}. ${question.prompt}`,
    control: "textarea",
    required: true,
    hint: "Enter 1 to 300 characters.",
    attributes: { minLength: 1, maxLength: 300, rows: 4 }
  }));
  const errorSummary = el("p", {
    id: "form-error-summary",
    className: "error-summary",
    role: "alert",
    "aria-live": "assertive",
    "aria-atomic": "true",
    tabIndex: -1,
    hidden: true
  });
  const submit = button("Submit Verification Answers", {
    type: "submit",
    className: "button button--primary"
  });
  const form = el("form", {
    className: "workflow-form",
    noValidate: true,
    dataset: { testid: "verification-form" }
  }, [
    errorSummary,
    el("p", {
      className: "attempt-count",
      role: "status",
      "aria-live": "polite",
      textContent: `Attempts remaining: ${claim.attemptsRemaining} of 3.`
    }),
    el("p", {
      className: "privacy-note",
      textContent: "For your privacy, details stay hidden. Questions stay the same if you need to retry."
    }),
    ...fields,
    submit
  ]);
  return { form, fields, errorSummary, submit };
}

export function verificationResultBanner(result, variant) {
  const heading = variant === "verified"
    ? "Ownership Verified"
    : variant === "locked"
      ? "Claim Locked"
      : "Verification unsuccessful";
  const symbol = variant === "verified" ? "check" : variant === "locked" ? "x" : "warning";
  return el("div", {
    className: `result-banner result-banner--${variant}`,
    role: variant === "verified" ? "status" : "alert",
    "aria-live": variant === "verified" ? "polite" : "assertive"
  }, [
    icon(symbol),
    el("div", { className: "result-copy" }, [
      el("h2", { textContent: heading }),
      el("p", {
        className: "result-fields",
        textContent: `State: ${result.state} · Passed: ${result.passed ? "Yes" : "No"} · Attempts remaining: ${result.attemptsRemaining}`
      }),
      el("p", { textContent: result.message })
    ])
  ]);
}

export function notificationCard(notification, onMarkRead) {
  const card = el("article", {
    className: `card notification-card${notification.read ? "" : " notification-card--unread"}`
  }, [
    el("div", { className: "card-heading" }, [
      el("h3", { textContent: notification.title }),
      el("span", { className: "notification-state", textContent: notification.read ? "Read" : "Unread" })
    ]),
    el("p", { textContent: notification.message }),
    el("p", {
      className: "item-meta",
      textContent: notification.createdAt ? new Date(notification.createdAt).toLocaleString() : ""
    })
  ]);
  if (!notification.read) {
    const markRead = button("Mark as read", { className: "button button--secondary" });
    markRead.addEventListener("click", () => onMarkRead(notification.id, markRead));
    card.append(markRead);
  }
  return card;
}

export function simulatedOutbox(notifications) {
  const entries = notifications.map((notification) => el("article", {
    className: "card outbox-card"
  }, [
    el("h3", { textContent: notification.title }),
    el("p", { textContent: `Email preview: ${notification.simulatedExternal?.emailText || ""}` }),
    el("p", { textContent: `SMS preview: ${notification.simulatedExternal?.smsText || ""}` })
  ]));
  return el("section", { className: "outbox-section" }, [
    el("h2", { textContent: "Simulated external outbox" }),
    el("p", {
      className: "privacy-note",
      textContent: "Simulated: no real email or SMS sent."
    }),
    ...(entries.length ? entries : [el("p", { textContent: "No simulated messages yet." })])
  ]);
}

export function handoverSummary(claim, item, handoverPin) {
  const children = [
    el("div", { className: "card-heading" }, [
      el("h2", { textContent: `Recovery for ${claim.foundItemId}` }),
      stateBadge(claim.state)
    ])
  ];
  if (item?.imageAvailable) {
    children.push(el("img", {
      className: "item-image",
      src: `/api/items/${item.id}/image`,
      alt: `Uploaded photo of ${item.title} reported at ${item.zoneName || "campus"}`,
      loading: "lazy",
      decoding: "async"
    }));
  } else {
    children.push(el("p", {
      className: "item-meta",
      textContent: "No authorized item photo is available."
    }));
  }
  if (handoverPin) {
    children.push(
      el("div", { className: "pin-panel" }, [
        el("p", { className: "eyebrow", textContent: "Your 6-digit recovery PIN" }),
        el("p", { className: "recovery-pin", textContent: handoverPin }),
        el("p", {
          textContent: "Show your 6-digit recovery PIN at the pickup desk to collect your item."
        })
      ])
    );
  }
  if (claim.pickupLocation || claim.pickupWindow) {
    children.push(el("p", {
      className: "pickup-details",
      textContent: `Pickup: ${claim.pickupLocation || "Location not set"} · ${claim.pickupWindow || "Window not set"}`
    }));
  }
  return el("section", { className: "card handover-summary" }, children);
}

export function staffSection(title, content = []) {
  return el("section", { className: "staff-section" }, [
    el("h2", { textContent: title }),
    ...content
  ]);
}

export function pendingHandoverCard(claim) {
  const card = el("article", { className: "card staff-row" }, [
    el("div", { className: "card-heading" }, [
      el("h3", { textContent: `Handover for ${claim.foundItemId}` }),
      stateBadge(claim.state)
    ])
  ]);
  card.append(el("a", {
    href: `#handover/${encodeURIComponent(claim.id)}`,
    className: "button button--secondary"
  }, ["Open PIN confirmation"]));
  return card;
}

export function rankedMatchCard(match) {
  return el("article", { className: "card staff-row" }, [
    el("div", { className: "card-heading" }, [
      el("h3", { textContent: `${match.lostItemId} ↔ ${match.foundItemId}` }),
      confidenceBadge(match.tier, match.scores?.total)
    ]),
    el("p", { textContent: match.rationale || "Possible match awaiting review." })
  ]);
}

export function lockedClaimCard(claim) {
  return el("article", { className: "card staff-row" }, [
    el("div", { className: "card-heading" }, [
      el("h3", { textContent: `Locked claim for ${claim.foundItemId}` }),
      stateBadge(claim.state)
    ]),
    el("p", { textContent: "A false-claim attempt was locked for owner safety." })
  ]);
}

export function ledgerEntry(log) {
  const date = log.createdAt ? new Date(log.createdAt) : null;
  const timeText = date && Number.isFinite(date.getTime()) ? date.toLocaleString() : "Time unknown";
  return el("li", { className: "ledger-entry" }, [
    el("time", { textContent: timeText }),
    el("div", { className: "ledger-entry__details" }, [
      el("div", { className: "card-heading" }, [
        el("strong", { textContent: log.agentName || "Agent" }),
        el("span", { className: "ai-badge", textContent: `AI Used: ${log.usedGemini ? "Yes" : "No"}` })
      ]),
      el("p", { className: "ledger-action", textContent: log.action || "Activity" }),
      el("p", { textContent: log.summary || "" })
    ])
  ]);
}

export function loadingMessage(message) {
  return el("p", {
    className: "loading-message",
    role: "status",
    "aria-live": "polite",
    textContent: message
  });
}

export function emptyMessage(message) {
  return el("p", {
    className: "empty-state",
    role: "status",
    "aria-live": "polite",
    textContent: message
  });
}

export function sectionError(message, retry) {
  return errorPanel(message, retry);
}
