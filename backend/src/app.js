import fs from "node:fs";
import path from "node:path";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { getDb } from "./db/connection.js";
import { domainRedirectMiddleware } from "./middleware/domainRedirect.js";
import { errorHandler } from "./middleware/errorHandler.js";
import adminRoutes from "./routes/admin.js";
import authRoutes from "./routes/auth.js";
import notesRoutes from "./routes/notes.js";
import paymentsRoutes from "./routes/payments.js";
import publicRoutes from "./routes/public.js";
import studentRoutes from "./routes/student.js";
import testsRoutes from "./routes/tests.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(domainRedirectMiddleware);

  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      hsts: env.isProd ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'self'"],
          formAction: ["'self'", "https://checkout.razorpay.com"],
          scriptSrc: ["'self'", "'unsafe-inline'", "https://checkout.razorpay.com"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
          imgSrc: ["'self'", "data:", "blob:", "https://*.razorpay.com"],
          frameSrc: [
            "'self'",
            "https://api.razorpay.com",
            "https://checkout.razorpay.com",
            "https://drive.google.com",
          ],
          workerSrc: ["'self'", "blob:"],
          connectSrc: [
            "'self'",
            env.appUrl,
            env.wwwUrl,
            "https://api.razorpay.com",
            "https://lumberjack.razorpay.com",
            ...(env.isProd ? [] : ["http://localhost:5000", "http://localhost:5173", "ws://localhost:5173"]),
          ],
        },
      },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (env.allowedOrigins.includes(origin)) return callback(null, true);
        return callback(Object.assign(new Error("CORS origin not allowed"), { statusCode: 403 }));
      },
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Razorpay-Signature"],
      maxAge: 600,
    })
  );

  // Raw body required ONLY for Razorpay webhook signature verification
  app.use("/api/payments/webhook", express.raw({ type: "application/json", limit: "2mb" }));
  app.use(express.json({ limit: "100kb" }));
  app.use(express.urlencoded({ extended: false, limit: "100kb", parameterLimit: 100 }));

  app.use((req, res, next) => {
    const sanitizeValue = (value) => {
      if (typeof value === "string") {
        return value.replace(/\0/g, "").replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");
      }
      if (Array.isArray(value)) return value.map(sanitizeValue);
      if (value && typeof value === "object" && !Buffer.isBuffer(value)) {
        const out = {};
        for (const [key, nested] of Object.entries(value)) {
          out[key] = sanitizeValue(nested);
        }
        return out;
      }
      return value;
    };
    if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
      req.body = sanitizeValue(req.body);
    }
    return next();
  });

  app.get("/api/health", async (req, res) => {
    try {
      const db = getDb();
      await db.get("SELECT 1 AS ok");
      return res.json({
        status: "ok",
        brand: env.appName,
        domain: env.appUrl,
        database: db.isPostgres ? "postgresql" : "sqlite",
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(503).json({
        status: "error",
        error: err.message,
      });
    }
  });

  app.use("/api/public", publicRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/student", studentRoutes);
  app.use("/api/payments", paymentsRoutes);
  app.use("/api/notes", notesRoutes);
  app.use("/api/tests", testsRoutes);
  app.use("/api/admin", adminRoutes);

  // Explicit 404 for unknown API paths
  app.use("/api", (req, res) => {
    res.status(404).json({ error: "API endpoint not found" });
  });

  // Serve built React PWA in production or single-server deployments
  if (fs.existsSync(env.paths.frontendDist)) {
    app.use(
      express.static(env.paths.frontendDist, {
        maxAge: "7d",
        setHeaders: (res, filePath) => {
          if (filePath.endsWith("index.html") || filePath.endsWith("sw.js") || filePath.endsWith("manifest.webmanifest")) {
            res.setHeader("Cache-Control", "no-cache");
          }
        },
      })
    );

    app.get("*", (req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(env.paths.frontendDist, "index.html"));
    });
  }

  app.use(errorHandler);
  return app;
}
