import express from "express";
import {
  createDeal,
  getAllDeals,
  getDealById,
  updateDeal,
  updateDealStage,
  deleteDeal,
  getDealsByLeadId,
  getDealsByContactId,
} from "../controllers/deal/dealController.js";
import { protectAdmin } from "../middleware/authMiddleware.js";

const dealRoutes = express.Router();

// Require authentication for all deal endpoints
dealRoutes.use(protectAdmin);

dealRoutes.post("/", createDeal);
dealRoutes.get("/", getAllDeals);
dealRoutes.get("/lead/:leadId", getDealsByLeadId);
dealRoutes.get("/contact/:contactId", getDealsByContactId);
dealRoutes.get("/:id", getDealById);
dealRoutes.put("/:id", updateDeal);
dealRoutes.patch("/:id", updateDeal);
dealRoutes.patch("/:id/stage", updateDealStage);
dealRoutes.delete("/:id", deleteDeal);

export default dealRoutes;

