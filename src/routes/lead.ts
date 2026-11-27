import express from "express";
import {
  getAllLeads,
  getLeadById,
  createLead,
  importLeads,
  updateLead,
  reassignLead,
  deleteLead,
  getLeadNotes,
  addLeadNote,
  deleteLeadNote,
} from "../controllers/lead/leadController.js";

const leadRoutes = express.Router();

leadRoutes.get("/", getAllLeads);
leadRoutes.post("/", createLead);
leadRoutes.post("/import", importLeads);
leadRoutes.get("/:id", getLeadById);
leadRoutes.put("/:id", updateLead);
leadRoutes.patch("/:id", updateLead);
leadRoutes.patch("/:id/status", updateLead);
leadRoutes.patch("/:id/reassign", reassignLead);
leadRoutes.delete("/:id", deleteLead);

// Lead Notes Endpoints
leadRoutes.get("/:id/notes", getLeadNotes);
leadRoutes.post("/:id/notes", addLeadNote);
leadRoutes.delete("/:id/notes/:noteId", deleteLeadNote);

export default leadRoutes;
