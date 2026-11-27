import express from "express";
import {
  createTask,
  getAllTasks,
  getTasksSummary,
  getTaskById,
  updateTask,
  updateTaskStatus,
  reassignTask,
  reopenTask,
  deleteTask,
  getTaskHistory,
  getRelatedTasks,
} from "../controllers/task/taskController.js";
import { protectAdmin } from "../middleware/authMiddleware.js";

const taskRoutes = express.Router();

taskRoutes.use(protectAdmin);

taskRoutes.post("/", createTask);
taskRoutes.get("/", getAllTasks);
taskRoutes.get("/summary", getTasksSummary);
taskRoutes.get("/related/:relatedType/:relatedId", getRelatedTasks);
taskRoutes.get("/:id", getTaskById);
taskRoutes.patch("/:id", updateTask);
taskRoutes.put("/:id", updateTask);
taskRoutes.patch("/:id/status", updateTaskStatus);
taskRoutes.patch("/:id/reassign", reassignTask);
taskRoutes.patch("/:id/reopen", reopenTask);
taskRoutes.delete("/:id", deleteTask);
taskRoutes.get("/:id/history", getTaskHistory);

export default taskRoutes;

