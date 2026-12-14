import { ZodError } from "zod";
import multer from "multer";

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof ZodError) {
    const first = err.errors[0];
    return res.status(400).json({
      error: first?.message || "Invalid request payload",
      details: err.errors.map((e) => ({ path: e.path.join("."), message: e.message })),
    });
  }

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ error: "Uploaded file exceeds maximum allowed size (60 MB)" });
    }
    if (err.code === "LIMIT_FILE_COUNT") {
      return res.status(400).json({ error: "Maximum 50 image pages can be combined per upload" });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }

  if (err?.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }

  console.error("[StudyNotes Error]", err);
  return res.status(500).json({ error: err?.message || "Internal server error" });
}
