import rateLimit, { ipKeyGenerator } from "express-rate-limit";

export function createLoginRateLimit() {
  return rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
}

export function createItemRateLimit() {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: 15,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user?.uid || ipKeyGenerator(req.ip)
  });
}

export function createMatchRateLimit() {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user?.uid || ipKeyGenerator(req.ip)
  });
}

export function createClaimActionRateLimit() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user?.uid || ipKeyGenerator(req.ip)
  });
}

export const loginRateLimit = createLoginRateLimit();
export const itemRateLimit = createItemRateLimit();
