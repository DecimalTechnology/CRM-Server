import express from "express";
import {
  getAllContacts,
  getContactById,
  getContactByLeadId,
  createContact,
  updateContact,
  reassignContact,
  deleteContact,
} from "../controllers/contact/contactController.js";

const contactRoutes = express.Router();

contactRoutes.get("/", getAllContacts);
contactRoutes.post("/", createContact);
contactRoutes.get("/lead/:leadId", getContactByLeadId);
contactRoutes.get("/:id", getContactById);
contactRoutes.put("/:id", updateContact);
contactRoutes.patch("/:id", updateContact);
contactRoutes.patch("/:id/reassign", reassignContact);
contactRoutes.delete("/:id", deleteContact);

export default contactRoutes;
