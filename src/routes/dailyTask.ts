import express from "express";
import {
  getDailyTasks,
  createDailyTask,
  updateDailyTask,
  toggleDailyTask,
  updateTaskProgress,
  deleteDailyTask,
  rolloverTasks,
  getMonthlyCalendar,
  startDay,
  reopenDay,
  closeDayAndReview,
} from "../controllers/dailyTask/dailyTaskController.js";
import { protectAdmin } from "../middleware/authMiddleware.js";

const dailyTaskRoutes = express.Router();

dailyTaskRoutes.use(protectAdmin);

dailyTaskRoutes.get("/", getDailyTasks);
dailyTaskRoutes.post("/", createDailyTask);
dailyTaskRoutes.post("/start-day", startDay);
dailyTaskRoutes.post("/reopen-day", reopenDay);
dailyTaskRoutes.post("/close-day", closeDayAndReview);
dailyTaskRoutes.post("/rollover", rolloverTasks);
dailyTaskRoutes.get("/calendar", getMonthlyCalendar);
dailyTaskRoutes.patch("/:id/toggle", toggleDailyTask);
dailyTaskRoutes.patch("/:id/progress", updateTaskProgress);
dailyTaskRoutes.patch("/:id", updateDailyTask);
dailyTaskRoutes.put("/:id", updateDailyTask);
dailyTaskRoutes.delete("/:id", deleteDailyTask);

export default dailyTaskRoutes;
