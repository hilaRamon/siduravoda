import cors from "cors";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import express from "express";
import fs from "node:fs";
import mongoose from "mongoose";
import path from "node:path";
import { entityNames } from "./config/entities.js";
import entitiesRouter from "./routes/entities.js";
import uploadsRouter from "./routes/uploads.js";
import reportsRouter from "./routes/reports.js";
import reportDataRouter from "./routes/reportData.js";
import authRouter from "./routes/auth.js";
import publicRouter from "./routes/public.js";
import backupRouter from "./routes/backup.js";
import absenceRequestsRouter from "./routes/absenceRequests.js";
import farmerRequestsRouter from "./routes/farmerRequests.js";
import permissionRulesRouter from "./routes/permissionRules.js";
import assignmentsRouter from "./routes/assignments.js";
import publishedSchedulesRouter from "./routes/publishedSchedules.js";
import timeReportsRouter from "./routes/timeReports.js";
import studentsRouter from "./routes/students.js";
import workplaceLogisticsRouter from "./routes/workplaceLogistics.js";
import vehiclesRouter from "./routes/vehicles.js";
import farmsRouter from "./routes/farms.js";
import workplacesRouter from "./routes/workplaces.js";
import transportationSummariesRouter from "./routes/transportationSummaries.js";
import transportationRequestsRouter from "./routes/transportationRequests.js";
import externalRouter from "./routes/external.js";
import { ensureAdminUser } from "./lib/bootstrap.js";
import { migrateAssignmentWorkNumber } from "./lib/migrateAssignmentWorkNumber.js";
import { migrateTransportationSummaryIndex } from "./lib/migrateTransportationSummaryIndex.js";
import { migrateWorkplaceLogisticsUnique } from "./lib/migrateWorkplaceLogisticsUnique.js";
import { migrateLegacyUserRoles } from "./lib/migrateUserRoles.js";
import { ensurePermissionRulesSeeded } from "./services/permissionRuleService.js";

dotenv.config();

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = "development";
}

const app = express();
app.set("trust proxy", true);
const port = Number.parseInt(process.env.PORT || "4000", 10);
const mongoUri = process.env.MONGODB_URI;
const clientOrigin = process.env.CLIENT_ORIGIN || "http://localhost:5173";

if (!mongoUri) {
  throw new Error("Missing MONGODB_URI in environment variables.");
}

app.use(
  cors({
    origin: clientOrigin,
    credentials: true,
  }),
);
app.use(cookieParser());
app.use(express.json({ limit: "100mb" }));
app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api/auth", authRouter);
app.use("/api/public", publicRouter);
app.use("/api/entities", entitiesRouter);
app.use("/api/reports", reportDataRouter);
app.use("/api/integrations", uploadsRouter);
app.use("/api/integrations", reportsRouter);
app.use("/api/admin/backup", backupRouter);
app.use("/api/absence-requests", absenceRequestsRouter);
app.use("/api/farmer-requests", farmerRequestsRouter);
app.use("/api/permission-rules", permissionRulesRouter);
app.use("/api/assignments", assignmentsRouter);
app.use("/api/published-schedules", publishedSchedulesRouter);
app.use("/api/time-reports", timeReportsRouter);
app.use("/api/students", studentsRouter);
app.use("/api/workplace-logistics", workplaceLogisticsRouter);
app.use("/api/vehicles", vehiclesRouter);
app.use("/api/farms", farmsRouter);
app.use("/api/workplaces", workplacesRouter);
app.use("/api/transportation-summaries", transportationSummariesRouter);
app.use("/api/transportation-requests", transportationRequestsRouter);
app.use("/api/external", externalRouter);

const distDir = path.resolve(process.cwd(), "dist");
const hasFrontendBuild = fs.existsSync(path.join(distDir, "index.html"));

if (hasFrontendBuild) {
  app.use(express.static(distDir));

  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      return next();
    }
    if (req.path.startsWith("/api/") || req.path.startsWith("/uploads/")) {
      return next();
    }
    res.sendFile(path.join(distDir, "index.html"), (err) => {
      if (err) next(err);
    });
  });
}

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({
    message: error.message || "Internal server error",
  });
});

async function start() {
  await mongoose.connect(mongoUri);
  await migrateAssignmentWorkNumber();
  await migrateWorkplaceLogisticsUnique();
  await migrateTransportationSummaryIndex();
  await ensurePermissionRulesSeeded();
  await migrateLegacyUserRoles();
  await ensureAdminUser();
  app.listen(port, () => {
    console.log(
      `Server listening on http://localhost:${port} (${process.env.NODE_ENV})`,
    );
    console.log(
      `Registered entities (${entityNames.length}): ${entityNames.join(", ")}`,
    );
    if (hasFrontendBuild) {
      console.log(`Serving frontend from ${distDir}`);
    }
  });
}

start().catch((error) => {
  console.error("Failed to start server", error);
  process.exit(1);
});
