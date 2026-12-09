export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = Object.freeze(["image/jpeg", "image/png", "image/webp"]);

// Keep this list in sync with src/config/zones.js.
export const ZONES = Object.freeze([
  { id: "central-library-1f", label: "Central Library 1F" },
  { id: "central-library-2f", label: "Central Library 2F" },
  { id: "engineering-block-a", label: "Engineering Block A" },
  { id: "engineering-block-b", label: "Engineering Block B" },
  { id: "main-cafeteria", label: "Main Cafeteria" },
  { id: "sports-complex", label: "Sports Complex" },
  { id: "main-gate", label: "Main Gate" },
  { id: "hostel-block-c", label: "Hostel Block C" },
  { id: "lecture-hall-4", label: "Lecture Hall 4" },
  { id: "exam-hall", label: "Exam Hall" }
]);

export const CATEGORIES = Object.freeze([
  "Electronics", "Wallet/ID", "Keys", "Bags", "Bottle/Gear", "Documents", "Other"
]);

const HASH_ROUTE_PATTERN = /^#(?:login|feed|report-lost|report-found|cases|matches(?:\?itemId=[A-Za-z0-9_-]{1,100})?|alerts|staff-triage|agent-ledger|verify\/[A-Za-z0-9_-]{1,100}|verify-result\/[A-Za-z0-9_-]{1,100}|handover\/[A-Za-z0-9_-]{1,100}|main-content)$/;
const SAFE_TAGS = new Set([
  "a", "article", "aside", "button", "dd", "dialog", "div", "dl", "dt", "fieldset",
  "footer", "form", "h1", "h2", "h3", "header", "img", "input", "label", "legend",
  "li", "main", "nav", "ol", "option", "output", "p", "progress", "section", "select", "small",
  "span", "strong", "svg", "path", "circle", "line", "rect", "polyline", "textarea",
  "time", "ul"
]);
const SAFE_PROPERTIES = new Set([
  "accept", "alt", "autocomplete", "checked", "className", "colSpan", "decoding",
  "disabled", "hidden", "htmlFor", "id", "loading", "max", "maxLength", "method",
  "inputMode", "min", "minLength", "multiple", "name", "noValidate", "open", "pattern",
  "placeholder", "required", "role", "rows", "selected", "step", "tabIndex", "textContent",
  "title", "type", "value"
]);

export function validateTitle(value) {
  const length = String(value ?? "").trim().length;
  return length >= 3 && length <= 80 ? null : "Enter a short title (3–80 characters).";
}

export function validateDescription(value) {
  const length = String(value ?? "").trim().length;
  if (length < 10) return "Describe the item in at least 10 characters.";
  if (length > 500) return "Description must be 500 characters or fewer.";
  return null;
}

export function validateNote(value) {
  return String(value ?? "").trim().length <= 300 ? null : "Private clue must be 300 characters or fewer.";
}

export function validatePin(value) {
  return /^\d{6}$/.test(String(value ?? "")) ? null : "Enter the 6-digit recovery PIN.";
}

export function validatePickupText(value) {
  const length = String(value ?? "").trim().length;
  return length >= 3 && length <= 80 ? null : "Enter 3–80 characters.";
}

export function claimActionMessage(status) {
  const messages = {
    400: "PIN did not match. Ask the claimant to confirm their 6-digit code.",
    423: "Too many incorrect PIN attempts. Ask staff to review.",
    429: "Too many requests. Wait a moment and try again.",
    503: "Verification could not run right now. No attempt was used."
  };
  return messages[status] || "This action could not be completed. Please try again.";
}

export function verificationResultVariant(result) {
  if (result?.state === "Verified" && result?.passed === true) return "verified";
  if (result?.state === "Rejected_Locked" || Number(result?.attemptsRemaining) <= 0) return "locked";
  return "retry";
}

export function validateImageFile(file) {
  if (!file) return null;
  if (file.size > MAX_IMAGE_BYTES || !ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return "Upload a JPEG, PNG, or WebP image under 5 MB.";
  }
  return null;
}

export function validateEventTime(value, now = Date.now(), polarity = "LOST") {
  const timestamp = typeof value === "number" ? value : new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Choose a valid date and time.";
  if (timestamp > now) return polarity === "LOST" ? "Lost time cannot be in the future." : "Found time cannot be in the future.";
  if (timestamp < now - 30 * 24 * 60 * 60 * 1000) return "The report time cannot be older than 30 days.";
  return null;
}

export function validateReport({ title, description, note = "", file = null, eventTimestamp, polarity = "LOST" }, now = Date.now()) {
  const errors = {};
  const titleError = validateTitle(title);
  const descriptionError = validateDescription(description);
  const noteError = validateNote(note);
  const fileError = validateImageFile(file);
  const timeError = validateEventTime(eventTimestamp, now, polarity);
  if (titleError) errors.title = titleError;
  if (descriptionError) errors.description = descriptionError;
  if (noteError) errors.privateFinderNote = noteError;
  if (fileError) errors.image = fileError;
  if (timeError) errors.eventTimestamp = timeError;
  return errors;
}

export function parseHashRoute(hash = "") {
  const normalized = String(hash || "#login").startsWith("#")
    ? String(hash || "#login")
    : `#${hash}`;
  if (!HASH_ROUTE_PATTERN.test(normalized)) return { route: "not-found", params: {}, query: {} };

  const [routePath, queryString = ""] = normalized.slice(1).split("?", 2);
  const query = Object.fromEntries(new URLSearchParams(queryString));
  const match = routePath.match(/^(verify|verify-result|handover)\/([A-Za-z0-9_-]{1,100})$/);
  if (match) return { route: match[1], params: { id: match[2] }, query };
  if (routePath === "matches" && query.itemId && !/^[A-Za-z0-9_-]{1,100}$/.test(query.itemId)) {
    return { route: "not-found", params: {}, query: {} };
  }
  return { route: routePath, params: {}, query };
}

export function relativeTime(value, now = Date.now()) {
  const timestamp = typeof value === "number" ? value : new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Time unknown";
  const seconds = Math.round((timestamp - now) / 1000);
  if (Math.abs(seconds) < 60) return "just now";
  const units = [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60]
  ];
  const [unit, size] = units.find(([, unitSize]) => Math.abs(seconds) >= unitSize) || units[2];
  const amount = Math.round(seconds / size);
  return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(amount, unit);
}

export function tierLabel(tier, total) {
  const score = Math.max(0, Math.min(100, Math.round(Number(total) || 0)));
  const marker = tier === "High" ? "✓" : tier === "Medium" ? "!" : "×";
  const confidence = tier === "High" ? "High" : tier === "Medium" ? "Medium" : "Low";
  return `${marker} ${confidence} confidence · ${score}%`;
}

export function scorePercent(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value * 100)));
}

function isSafeHref(value) {
  return typeof value === "string" && HASH_ROUTE_PATTERN.test(value);
}

function isSafeSrc(value) {
  if (typeof value !== "string") return false;
  if (/^\/api\/items\/[A-Za-z0-9_-]{1,100}\/image$/.test(value) ||
      /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return true;
  if (!value.startsWith("blob:") || typeof globalThis.location?.origin !== "string") return false;
  try {
    const blobUrl = new URL(value);
    return blobUrl.protocol === "blob:" && blobUrl.origin === globalThis.location.origin;
  } catch {
    return false;
  }
}

function appendChild(parent, child) {
  if (child === null || child === undefined || child === false) return;
  if (typeof child === "string" || typeof child === "number") {
    parent.appendChild(document.createTextNode(String(child)));
  } else {
    parent.appendChild(child);
  }
}

export function el(tag, props = {}, children = []) {
  const safeTag = String(tag).toLowerCase();
  if (!SAFE_TAGS.has(safeTag)) throw new TypeError("Unsupported element type.");
  const node = document.createElement(safeTag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null) continue;
    if (key === "dataset") {
      for (const [dataKey, dataValue] of Object.entries(value)) {
        if (/^[A-Za-z][A-Za-z0-9]*$/.test(dataKey)) node.dataset[dataKey] = String(dataValue);
      }
      continue;
    }
    if (key === "href") {
      if (isSafeHref(value)) node.setAttribute("href", value);
      continue;
    }
    if (key === "src") {
      if (isSafeSrc(value)) node.setAttribute("src", value);
      continue;
    }
    if (key.startsWith("aria-") && /^[a-z-]+$/.test(key)) {
      node.setAttribute(key, String(value));
      continue;
    }
    if (!SAFE_PROPERTIES.has(key)) continue;
    if (key === "textContent") node.textContent = String(value);
    else if (key === "className") node.className = String(value);
    else if (key === "htmlFor") node.htmlFor = String(value);
    else if (typeof value === "boolean") node[key] = value;
    else node[key] = value;
  }
  for (const child of Array.isArray(children) ? children : [children]) appendChild(node, child);
  return node;
}
