import express from "express";
import { requireExternalApiKey } from "../middleware/apiKey.js";
import * as transportationRequestController from "../controllers/transportationRequestController.js";

const router = express.Router();

router.post(
  "/transportation-requests",
  requireExternalApiKey,
  transportationRequestController.ingest,
);

export default router;
