import express from "express";
import {
  createMeeting,
  getAllMeetings,
  getMeetingsSummary,
  getRelatedMeetings,
  getMeetingById,
  updateMeeting,
  updateMeetingStatus,
  deleteMeeting,
} from "../controllers/meeting/meetingController.js";
import { protectAdmin } from "../middleware/authMiddleware.js";

const meetingRoutes = express.Router();

meetingRoutes.use(protectAdmin);

meetingRoutes.post("/", createMeeting);
meetingRoutes.get("/", getAllMeetings);
meetingRoutes.get("/summary", getMeetingsSummary);
meetingRoutes.get("/related/:relatedType/:relatedId", getRelatedMeetings);
meetingRoutes.get("/:id", getMeetingById);
meetingRoutes.patch("/:id", updateMeeting);
meetingRoutes.put("/:id", updateMeeting);
meetingRoutes.patch("/:id/status", updateMeetingStatus);
meetingRoutes.delete("/:id", deleteMeeting);

export default meetingRoutes;

