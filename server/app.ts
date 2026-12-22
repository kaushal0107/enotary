import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import multer from "multer";
import { ZodError } from "zod";
import { ApiError } from "./lib/errors.js";
import { pingDatabase } from "./db/index.js";
import { getSecrets } from "./lib/secrets.js";
import { currentUser, requireAuth, requireRole } from "./middleware/auth.js";
import * as auth from "./services/auth.js";
import * as requests from "./services/requests.js";
import * as documents from "./services/documents.js";
import * as payments from "./services/payments.js";
import {
  decisionSchema,
  loginSchema,
  paytmCallbackSchema,
  registerSchema,
  rejectSchema,
  requestCreateSchema,
} from "./lib/schemas.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Number(process.env.MAX_UPLOAD_MB ?? 8) * 1024 * 1024 },
});

export function createApp() {
  // Fail fast on missing or placeholder secrets instead of signing with defaults.
  getSecrets();

  const app = express();
  app.set("trust proxy", 1);
  app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",") ?? true, credentials: true }));
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true }));

  app.get("/api/health", async (_req, res) => {
    const database = await pingDatabase();
    res.status(database ? 200 : 503).json({ status: database ? "ok" : "degraded", database });
  });

  app.post("/api/auth/register", async (req, res, next) => {
    try {
      res.status(201).json(await auth.register(registerSchema.parse(req.body)));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/auth/login", async (req, res, next) => {
    try {
      const { email, password } = loginSchema.parse(req.body);
      res.json(await auth.login(email, password));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/auth/me", requireAuth, (req, res) => {
    res.json({ user: currentUser(req) });
  });

  app.get("/api/services", async (_req, res, next) => {
    try {
      res.json({ items: await requests.listServices() });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/requests", requireAuth, async (req, res, next) => {
    try {
      const input = requestCreateSchema.parse(req.body);
      res.status(201).json(await requests.createRequest(currentUser(req), input));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/requests/mine", requireAuth, async (req, res, next) => {
    try {
      res.json({ items: await requests.listMine(currentUser(req)) });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/requests/queue", requireAuth, requireRole("notary"), async (_req, res, next) => {
    try {
      res.json({ items: await requests.listQueue() });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/requests/:id", requireAuth, async (req, res, next) => {
    try {
      res.json(await requests.getRequest(Number(req.params.id), currentUser(req)));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/requests/:id/documents", requireAuth, upload.single("file"), async (req, res, next) => {
    try {
      if (!req.file) throw ApiError.badRequest("Choose a file to upload.");
      const kind = String(req.body?.kind ?? "supporting");
      const doc = await documents.attachDocument(
        Number(req.params.id),
        currentUser(req),
        req.file,
        kind,
      );
      res.status(201).json(doc);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/documents/:id", requireAuth, async (req, res, next) => {
    try {
      const { row, buffer } = await documents.readDocument(Number(req.params.id), currentUser(req));
      res.setHeader("Content-Type", row.mime_type);
      res.setHeader("Content-Disposition", `inline; filename="${row.original_name}"`);
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/requests/:id/submit", requireAuth, async (req, res, next) => {
    try {
      res.json(await requests.submitForPayment(Number(req.params.id), currentUser(req)));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/requests/:id/cancel", requireAuth, async (req, res, next) => {
    try {
      res.json(await requests.cancel(Number(req.params.id), currentUser(req)));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/requests/:id/approve", requireAuth, requireRole("notary"), async (req, res, next) => {
    try {
      const { note } = decisionSchema.parse(req.body ?? {});
      res.json(await requests.decide(Number(req.params.id), currentUser(req), "approved", note));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/requests/:id/reject", requireAuth, requireRole("notary"), async (req, res, next) => {
    try {
      const { note } = rejectSchema.parse(req.body ?? {});
      res.json(await requests.decide(Number(req.params.id), currentUser(req), "rejected", note));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/payments/start", requireAuth, async (req, res, next) => {
    try {
      const requestId = Number(req.body?.requestId);
      if (!Number.isInteger(requestId)) throw ApiError.badRequest("Missing request id.");
      res.json(await payments.startPayment(requestId, currentUser(req)));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/payments/mock/complete", requireAuth, async (req, res, next) => {
    try {
      const requestId = Number(req.body?.requestId);
      if (!Number.isInteger(requestId)) throw ApiError.badRequest("Missing request id.");
      res.json(await payments.completeMockPayment(requestId, currentUser(req)));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/payments/callback", async (req, res, next) => {
    try {
      const body = paytmCallbackSchema.passthrough().parse(req.body);
      res.json(await payments.handleCallback(body as Record<string, string>));
    } catch (error) {
      next(error);
    }
  });

  app.use((_req, _res, next) => next(ApiError.notFound("No such endpoint.")));

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof ZodError) {
      res.status(422).json({
        error: {
          code: "validation_failed",
          message: "Please check the submitted values.",
          details: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      });
      return;
    }
    if (error instanceof ApiError) {
      res.status(error.status).json({
        error: { code: error.code, message: error.message, details: error.details },
      });
      return;
    }
    if ((error as { code?: string }).code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        error: { code: "payload_too_large", message: "That file is too large." },
      });
      return;
    }
    console.error("unhandled error", error);
    res.status(500).json({ error: { code: "internal_error", message: "Something went wrong." } });
  });

  return app;
}
