import crypto from "node:crypto";

export const SESSION_LIFETIME_MS = 8 * 60 * 60 * 1000;
export const SESSION_COOKIE = "traceback_session";

function encode(value) {
  return Buffer.from(value).toString("base64url");
}

function signature(payloadEncoded, secret) {
  return crypto.createHmac("sha256", String(secret)).update(payloadEncoded).digest("base64url");
}

export function signSession(payload, secret, nowMs = Date.now()) {
  if (!payload || typeof payload.uid !== "string" || typeof payload.role !== "string") return null;
  if (typeof secret !== "string" || !secret) return null;
  const exp = Math.floor((typeof nowMs === "number" ? nowMs : Date.now()) + SESSION_LIFETIME_MS);
  const body = encode(JSON.stringify({ uid: payload.uid, role: payload.role, exp }));
  return `${body}.${signature(body, secret)}`;
}

export function verifySession(token, secret, nowMs = Date.now()) {
  if (typeof token !== "string" || typeof secret !== "string" || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, suppliedSignature] = parts;
  if (!body || !suppliedSignature) return null;
  try {
    const expected = signature(body, secret);
    const a = Buffer.from(suppliedSignature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!payload || typeof payload.uid !== "string" || typeof payload.role !== "string") return null;
    if (!Number.isInteger(payload.exp)) return null;
    if (payload.exp <= Math.floor((typeof nowMs === "number" ? nowMs : Date.now()))) return null;
    return { uid: payload.uid, role: payload.role, exp: payload.exp };
  } catch {
    return null;
  }
}

export const signToken = signSession;
export const verifyToken = verifySession;
