import express from "express";
import { loginAdmin } from "../controllers/admin/login.js";
import {
  getAdminProfile,
  updateAdminProfile,
} from "../controllers/admin/profileController.js";
import { getDashboardSummary } from "../controllers/dashboard/dashboardController.js";
import { getProfitAnalytics } from "../controllers/profit/profitController.js";
import {
  createSubAdmin,
  getAllSubAdmins,
  getSubAdminById,
  updateSubAdmin,
  changeSubAdminAccess,
  changeSubAdminStatus,
  deleteSubAdmin,
} from "../controllers/admin/subAdminController.js";
import {
  protectAdmin,
  requireManageUsersPermission,
} from "../middleware/authMiddleware.js";
import salesTargetRoutes from "./salesTarget.js";
import dealRoutes from "./deal.js";
import salesForecastRoutes from "./salesForecast.js";
import taskRoutes from "./task.js";
import taskNotificationRoutes from "./taskNotification.js";

const adminRoutes = express.Router();

// ==================== AUTH & PROFILE ROUTES ====================
adminRoutes.post("/login", loginAdmin);
adminRoutes.get("/profile", protectAdmin, getAdminProfile);
adminRoutes.patch("/profile", protectAdmin, updateAdminProfile);
adminRoutes.get("/dashboard", protectAdmin, getDashboardSummary);
adminRoutes.get("/profit", protectAdmin, getProfitAnalytics);

// ==================== SUB-ADMIN ROUTES ====================
// Sub-router for sub-admin management
const subAdminRouter = express.Router();

// Require authentication and user management permissions
subAdminRouter.use(protectAdmin, requireManageUsersPermission);

subAdminRouter.post("/", createSubAdmin);
subAdminRouter.get("/", getAllSubAdmins);
subAdminRouter.get("/:id", getSubAdminById);
subAdminRouter.put("/:id", updateSubAdmin);
subAdminRouter.patch("/:id", updateSubAdmin);
subAdminRouter.patch("/:id/access", changeSubAdminAccess);
subAdminRouter.patch("/:id/permissions", changeSubAdminAccess);
subAdminRouter.patch("/:id/status", changeSubAdminStatus);
subAdminRouter.delete("/:id", deleteSubAdmin);

// Mount on both `/sub-admins` and `/subadmins` for frontend compatibility
adminRoutes.use("/sub-admins", subAdminRouter);
adminRoutes.use("/subadmins", subAdminRouter);

// ==================== SALES TARGET & FORECAST ROUTES ====================
adminRoutes.use("/sales-targets", salesTargetRoutes);
adminRoutes.use("/deals", dealRoutes);
adminRoutes.use("/sales-forecast", salesForecastRoutes);

// ==================== TASKS & NOTIFICATIONS ROUTES ====================
adminRoutes.use("/tasks", taskRoutes);
adminRoutes.use("/task-notifications", taskNotificationRoutes);

export default adminRoutes;