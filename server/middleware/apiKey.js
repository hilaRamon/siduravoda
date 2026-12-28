import crypto from "node:crypto";

function sha256(value) {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

/** Allows a server-to-server call that sends X-Api-Key equal to EXTERNAL_API_KEY. */
export function requireExternalApiKey(req, res, next) {
  const expected = process.env.EXTERNAL_API_KEY;
  if (!expected) {
    return res.status(503).json({ message: "External API is not configured" });
  }
  const provided = req.get("X-Api-Key");
  if (typeof provided !== "string" || !crypto.timingSafeEqual(sha256(provided), sha256(expected))) {
    return res.status(401).json({ message: "Invalid API key" });
  }
  return next();
}
