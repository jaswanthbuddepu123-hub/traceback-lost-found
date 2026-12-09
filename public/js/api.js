const FRIENDLY_ERRORS = Object.freeze({
  400: "Check the highlighted information and try again.",
  401: "Your sign-in has expired. Please sign in again.",
  403: "You do not have permission to do that.",
  404: "That item could not be found.",
  409: "This action is no longer available. Refresh and try again.",
  413: "Upload a JPEG, PNG, or WebP image under 5 MB.",
  423: "This verification is locked. Please contact staff.",
  429: "Too many requests. Wait a moment and try again.",
  503: "Verification check could not run right now—no attempt was used. Please retry."
});

let unauthorizedHandler = () => {
  if (typeof window !== "undefined" && window.location.hash !== "#login") {
    window.location.hash = "#login";
  }
};

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === "function" ? handler : unauthorizedHandler;
}

export function friendlyMessage(status) {
  return FRIENDLY_ERRORS[status] || "Something went wrong. Please try again.";
}

async function responseBody(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      ...options,
      credentials: "same-origin"
    });
  } catch {
    throw { status: 0, message: "Unable to connect. Check your connection and try again." };
  }

  const body = await responseBody(response);
  if (response.status === 401) unauthorizedHandler();
  if (!response.ok) {
    throw {
      status: response.status,
      message: FRIENDLY_ERRORS[response.status] || "Something went wrong. Please try again."
    };
  }
  return body;
}

export function getJson(path) {
  return request(path, { method: "GET", headers: { Accept: "application/json" } });
}

export function sendJson(path, method, value) {
  return request(path, {
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    ...(value === undefined ? {} : { body: JSON.stringify(value) })
  });
}

export function postJson(path, value) {
  return sendJson(path, "POST", value);
}

export function patchJson(path, value) {
  return sendJson(path, "PATCH", value);
}

export function postItem(formData) {
  return request("/api/items", {
    method: "POST",
    headers: { Accept: "application/json" },
    body: formData
  });
}

export function getClaim(claimId) {
  return getJson(`/api/claims/${encodeURIComponent(claimId)}`);
}

export function verifyClaim(claimId, answers) {
  return postJson(`/api/claims/${encodeURIComponent(claimId)}/verify`, { answers });
}

export function scheduleHandover(claimId, pickupLocation, pickupWindow) {
  return postJson(`/api/claims/${encodeURIComponent(claimId)}/handover/schedule`, {
    pickupLocation,
    pickupWindow
  });
}

export function confirmHandover(claimId, pin) {
  return postJson(`/api/claims/${encodeURIComponent(claimId)}/handover/confirm`, { pin });
}

export function getNotifications() {
  return getJson("/api/notifications");
}

export function markNotificationRead(notificationId) {
  return patchJson(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {});
}

export function getStaffTriage() {
  return getJson("/api/staff/triage");
}

export function getAgentLogs() {
  return getJson("/api/staff/logs?limit=50");
}

export function seedDemoData() {
  return postJson("/api/staff/seed", {});
}
