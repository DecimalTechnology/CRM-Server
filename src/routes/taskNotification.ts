import express from "express";
import {
  getUnseenNotifications,
  dismissNotifications,
  getActionableTaskCount,
} from "../controllers/task/taskNotificationController.js";
import { protectAdmin } from "../middleware/authMiddleware.js";

const taskNotificationRoutes = express.Router();

taskNotificationRoutes.use(protectAdmin);

taskNotificationRoutes.get("/unseen", getUnseenNotifications);
taskNotificationRoutes.patch("/dismiss", dismissNotifications);
taskNotificationRoutes.get("/count", getActionableTaskCount);

export default taskNotificationRoutes;

