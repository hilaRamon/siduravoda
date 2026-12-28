import express from "express";
import { isAdmin, isRegularUser } from "../config/permissions.js";
import { attachUser, requireAuth } from "../middleware/auth.js";
import * as transportationRequestController from "../controllers/transportationRequestController.js";

const router = express.Router();

router.use(attachUser);
router.use(requireAuth);

function requireRequestAccess(req, res, next) {
  if (isAdmin(req.user) || isRegularUser(req.user)) {
    return next();
  }
  return res.status(403).json({ message: "Forbidden" });
}

router.use(requireRequestAccess);

router.get("/", transportationRequestController.list);
router.get("/pending", transportationRequestController.listPending);
router.get("/:id", transportationRequestController.getById);
router.post("/:id/complete", transportationRequestController.complete);
router.post("/:id/cancel", transportationRequestController.cancel);
router.post("/:id/reopen", transportationRequestController.reopen);

export default router;
