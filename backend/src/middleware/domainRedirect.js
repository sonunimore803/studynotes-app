import { env } from "../config/env.js";

export function domainRedirectMiddleware(req, res, next) {
  if (!env.isProd) {
    return next();
  }

  const host = (req.headers["x-forwarded-host"] || req.headers.host || "").split(":")[0].toLowerCase();
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim().toLowerCase();

  if (req.path === "/api/health" || req.path === "/health") {
    return next();
  }

  if (host === "www.studynotes.space" || (host.startsWith("www.") && host.includes("studynotes.space"))) {
    return res.redirect(301, `${env.appUrl}${req.originalUrl}`);
  }

  if (proto === "http" && host.endsWith("studynotes.space")) {
    return res.redirect(301, `${env.appUrl}${req.originalUrl}`);
  }

  return next();
}
