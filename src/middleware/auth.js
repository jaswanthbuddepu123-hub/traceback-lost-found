import { verifySession } from "../services/sessionService.js";
import { env } from "../config/env.js";

function secretFrom(options) {
  if (typeof options === "string") return options;
  return options?.sessionSecret || options?.secret || env.SESSION_SECRET;
}

export function requireAuth(options = {}) {
  const secret = secretFrom(options);
  return function authMiddleware(req, res, next) {
    const cookieHeader = req.headers.cookie || "";
    let token = null;
    for (const part of cookieHeader.split(";")) {
      const index = part.indexOf("=");
      if (index < 0) continue;
      const name = part.slice(0, index).trim();
      if (name === "traceback_session") {
        token = part.slice(index + 1).trim();
        break;
      }
    }
    const user = verifySession(token, secret);
    if (!user) return res.status(401).json({ ok: false, error: { code: "UNAUTHORIZED", message: "Authentication required." } });
    req.user = { uid: user.uid, role: user.role };
    next();
  };
}

export function requireRole(role, options = {}) {
  const auth = requireAuth(options);
  return function roleMiddleware(req, res, next) {
    auth(req, res, () => {
      if (req.user?.role !== role) {
        return res.status(403).json({ ok: false, error: { code: "FORBIDDEN", message: "You do not have permission." } });
      }
      next();
    });
  };
}
