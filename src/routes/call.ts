import express from "express";
import {
  createCall,
  getAllCalls,
  getCallsSummary,
  getRelatedCalls,
  getCallById,
  updateCall,
  updateCallStatus,
  deleteCall,
} from "../controllers/call/callController.js";
import { protectAdmin } from "../middleware/authMiddleware.js";

const callRoutes = express.Router();

callRoutes.use(protectAdmin);

callRoutes.post("/", createCall);
callRoutes.get("/", getAllCalls);
callRoutes.get("/summary", getCallsSummary);
callRoutes.get("/related/:relatedType/:relatedId", getRelatedCalls);
callRoutes.get("/:id", getCallById);
callRoutes.patch("/:id", updateCall);
callRoutes.put("/:id", updateCall);
callRoutes.patch("/:id/status", updateCallStatus);
callRoutes.delete("/:id", deleteCall);

export default callRoutes;

