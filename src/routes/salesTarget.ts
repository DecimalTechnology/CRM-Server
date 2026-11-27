import express from "express";
import {
  createSalesTarget,
  getAllSalesTargets,
  getSalesTargetById,
  updateSalesTarget,
  deleteSalesTarget,
} from "../controllers/sales/salesTargetController.js";
import { protectAdmin } from "../middleware/authMiddleware.js";

const salesTargetRoutes = express.Router();

// Require authentication for all sales target endpoints
salesTargetRoutes.use(protectAdmin);

salesTargetRoutes.post("/", createSalesTarget);
salesTargetRoutes.get("/", getAllSalesTargets);
salesTargetRoutes.get("/:id", getSalesTargetById);
salesTargetRoutes.put("/:id", updateSalesTarget);
salesTargetRoutes.patch("/:id", updateSalesTarget);
salesTargetRoutes.delete("/:id", deleteSalesTarget);

export default salesTargetRoutes;

