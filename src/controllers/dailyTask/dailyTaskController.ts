import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import DailyTask135, {
  IDailyTask135,
  DailyTask135Priority,
  DailyTaskProgress,
  DailyDay135Review,
  IDailyDay135ReviewSummary,
} from "../../models/dailyTask135Model.js";
import Admin from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import {
  BadRequestError,
  NotFoundError,
  ForbiddenError,
  UnAuthorizedError,
} from "../../constants/customErrors.js";

// Helper: Get today's local date as YYYY-MM-DD
export const getTodayDateString = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

// Helper: Get next calendar day date as YYYY-MM-DD
export const getNextDayDateString = (dateStr: string): string => {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) {
    const now = new Date();
    now.setDate(now.getDate() + 1);
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

// Priority slot limits for 1-3-5 Rule
export const PRIORITY_LIMITS: Record<DailyTask135Priority, number> = {
  major: 1,
  medium: 3,
  low: 5,
};

const ALLOWED_PROGRESS_VALUES: DailyTaskProgress[] = [0, 25, 50, 75, 100];

/**
 * Resolve target user for 1-3-5 tasks:
 * - Normal sub-admins can only view/manage their own tasks.
 * - Super admins can view/manage their own tasks or pass userId to view/manage another admin's tasks.
 */
const resolveTargetUser = async (
  req: AuthenticatedRequest,
  requestedUserId?: string
): Promise<{ targetId: mongoose.Types.ObjectId; targetName: string }> => {
  if (!req.admin) {
    throw new UnAuthorizedError("Authentication required");
  }

  const currentAdmin = req.admin;
  const isSuperAdmin = currentAdmin.role === "super_admin";

  if (requestedUserId && isSuperAdmin && requestedUserId !== String(currentAdmin._id)) {
    if (!mongoose.Types.ObjectId.isValid(requestedUserId)) {
      throw new BadRequestError("Invalid user ID format");
    }
    const target = await Admin.findById(requestedUserId);
    if (!target) {
      throw new NotFoundError("Target user not found");
    }
    return {
      targetId: target._id as mongoose.Types.ObjectId,
      targetName: target.name || target.email,
    };
  }

  return {
    targetId: currentAdmin._id as mongoose.Types.ObjectId,
    targetName: currentAdmin.name || currentAdmin.email,
  };
};

/**
 * GET /api/v1/daily-tasks
 * Query: date (YYYY-MM-DD, defaults to today), userId (optional for Super Admin)
 */
export const getDailyTasks = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { date, userId } = req.query;
    const targetDate = typeof date === "string" && date.trim() ? date.trim() : getTodayDateString();
    const { targetId, targetName } = await resolveTargetUser(req, typeof userId === "string" ? userId : undefined);

    const tasks = await DailyTask135.find({
      user: targetId,
      date: targetDate,
    }).sort({ priority: 1, order: 1, createdAt: 1 });

    // Fetch Day Review Status
    const dayReview = await DailyDay135Review.findOne({
      user: targetId,
      date: targetDate,
    });

    const dayReviewStatus = dayReview?.dayReviewStatus || "Open";

    const majorTasks = tasks.filter((t) => t.priority === "major");
    const mediumTasks = tasks.filter((t) => t.priority === "medium");
    const lowTasks = tasks.filter((t) => t.priority === "low");

    const totalTarget = 9; // 1-3-5 framework targets 9 tasks (1 Major + 3 Medium + 5 Low)
    const activeTasksCount = tasks.length;
    const majorCompleted = majorTasks.filter((t) => t.completed || t.progressPercentage === 100).length;
    const mediumCompleted = mediumTasks.filter((t) => t.completed || t.progressPercentage === 100).length;
    const lowCompleted = lowTasks.filter((t) => t.completed || t.progressPercentage === 100).length;
    const totalCompleted = majorCompleted + mediumCompleted + lowCompleted;

    const partiallyCompleted = tasks.filter(
      (t) => !t.completed && t.progressPercentage > 0 && t.progressPercentage < 100
    ).length;
    const notDone = tasks.filter((t) => !t.completed && t.progressPercentage === 0).length;

    // Percentage reaches 100% ONLY when all 1 Major, 3 Medium, and 5 Low tasks are completed (total = 9)
    const percentage = Math.round((totalCompleted / totalTarget) * 100);

    res.status(200).json({
      success: true,
      date: targetDate,
      user: {
        id: String(targetId),
        name: targetName,
      },
      dayReviewStatus,
      dayStartedAt: dayReview?.startedAt || null,
      dayClosedAt: dayReview?.closedAt || null,
      dayReviewSummary: dayReview?.summary || null,
      major: majorTasks,
      medium: mediumTasks,
      low: lowTasks,
      stats: {
        total: totalTarget,
        activeTasksCount,
        completed: totalCompleted,
        pending: Math.max(0, totalTarget - totalCompleted),
        partiallyCompleted,
        notDone,
        majorCount: majorTasks.length,
        majorCompleted,
        mediumCount: mediumTasks.length,
        mediumCompleted,
        lowCount: lowTasks.length,
        lowCompleted,
        percentage,
        isFullyPlanned: majorTasks.length === 1 && mediumTasks.length === 3 && lowTasks.length === 5,
        isAllCompleted: totalCompleted === totalTarget,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/daily-tasks
 * Body: { date, priority, title, description, userId?, progressPercentage? }
 */
export const createDailyTask = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const { date, priority, title, description, userId, progressPercentage } = req.body;

    if (!title || typeof title !== "string" || !title.trim()) {
      throw new BadRequestError("Task title is required");
    }

    const validPriorities: DailyTask135Priority[] = ["major", "medium", "low"];
    if (!priority || !validPriorities.includes(priority)) {
      throw new BadRequestError("Priority must be one of: major (1), medium (3), low (5)");
    }

    const targetDate = typeof date === "string" && date.trim() ? date.trim() : getTodayDateString();
    const { targetId, targetName } = await resolveTargetUser(req, userId);

    // Enforce 1-3-5 capacity limit
    const currentCount = await DailyTask135.countDocuments({
      user: targetId,
      date: targetDate,
      priority,
    });

    const maxAllowed = PRIORITY_LIMITS[priority as DailyTask135Priority];
    if (currentCount >= maxAllowed) {
      const priorityLabel =
        priority === "major"
          ? "1 Major task"
          : priority === "medium"
          ? "3 Medium tasks"
          : "5 Low priority tasks";
      throw new BadRequestError(
        `Slot limit reached: You can only have up to ${priorityLabel} per day (1-3-5 rule).`
      );
    }

    const initialProgress: DailyTaskProgress =
      typeof progressPercentage === "number" && ALLOWED_PROGRESS_VALUES.includes(progressPercentage as DailyTaskProgress)
        ? (progressPercentage as DailyTaskProgress)
        : 0;

    const isCompleted = initialProgress === 100;

    const task = await DailyTask135.create({
      user: targetId,
      userName: targetName,
      date: targetDate,
      plannedDate: targetDate,
      priority,
      title: title.trim(),
      description: typeof description === "string" ? description.trim() : "",
      completed: isCompleted,
      completedAt: isCompleted ? new Date() : null,
      progressPercentage: initialProgress,
      isCarriedForward: false,
      originalTaskId: null,
      carriedForwardFrom: null,
      dayReviewStatus: "Open",
      order: currentCount,
      createdBy: req.admin._id,
    });

    res.status(201).json({
      success: true,
      message: "Daily task created successfully",
      task,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/v1/daily-tasks/:id
 * Body: { title?, description?, priority?, date?, completed?, progressPercentage? }
 */
export const updateDailyTask = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const id = req.params.id;
    if (!id || typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError("Invalid task ID");
    }

    const task = await DailyTask135.findById(id);
    if (!task) {
      throw new NotFoundError("Daily task not found");
    }

    // Permission check
    const isOwner = String(task.user) === String(req.admin._id);
    const isSuperAdmin = req.admin.role === "super_admin";
    if (!isOwner && !isSuperAdmin) {
      throw new ForbiddenError("You do not have permission to edit this task");
    }

    const { title, description, priority, date, completed, progressPercentage } = req.body;

    const newPriority = priority && ["major", "medium", "low"].includes(priority) ? priority : task.priority;
    const newDate = typeof date === "string" && date.trim() ? date.trim() : task.date;

    // If changing priority or date, check slot limits
    if (newPriority !== task.priority || newDate !== task.date) {
      const count = await DailyTask135.countDocuments({
        _id: { $ne: task._id },
        user: task.user,
        date: newDate,
        priority: newPriority,
      });

      const maxAllowed = PRIORITY_LIMITS[newPriority as DailyTask135Priority];
      if (count >= maxAllowed) {
        throw new BadRequestError(
          `Cannot move task: The ${newPriority} slot is already full (${maxAllowed}/${maxAllowed}) for ${newDate}.`
        );
      }

      task.priority = newPriority;
      task.date = newDate;
      task.plannedDate = newDate;
    }

    if (typeof title === "string" && title.trim()) {
      task.title = title.trim();
    }

    if (typeof description === "string") {
      task.description = description.trim();
    }

    // Synchronize progressPercentage and completed
    if (typeof progressPercentage === "number") {
      if (!ALLOWED_PROGRESS_VALUES.includes(progressPercentage as DailyTaskProgress)) {
        throw new BadRequestError("Progress percentage must be one of: 0, 25, 50, 75, 100");
      }
      task.progressPercentage = progressPercentage as DailyTaskProgress;
      if (task.progressPercentage === 100) {
        task.completed = true;
        task.completedAt = task.completedAt || new Date();
      } else {
        task.completed = false;
        task.completedAt = null;
      }
    } else if (typeof completed === "boolean") {
      task.completed = completed;
      task.progressPercentage = completed ? 100 : 0;
      task.completedAt = completed ? (task.completedAt || new Date()) : null;
    }

    task.updatedBy = req.admin._id as mongoose.Types.ObjectId;
    await task.save();

    res.status(200).json({
      success: true,
      message: "Daily task updated successfully",
      task,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/v1/daily-tasks/:id/toggle
 * Toggle completed status with box tick
 */
export const toggleDailyTask = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const id = req.params.id;
    if (!id || typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError("Invalid task ID");
    }

    const task = await DailyTask135.findById(id);
    if (!task) {
      throw new NotFoundError("Daily task not found");
    }

    const isOwner = String(task.user) === String(req.admin._id);
    const isSuperAdmin = req.admin.role === "super_admin";
    if (!isOwner && !isSuperAdmin) {
      throw new ForbiddenError("You do not have permission to update this task");
    }

    const explicitCompleted = req.body?.completed;
    if (typeof explicitCompleted === "boolean") {
      task.completed = explicitCompleted;
    } else {
      task.completed = !task.completed;
    }

    if (task.completed) {
      task.progressPercentage = 100;
      task.completedAt = new Date();
    } else {
      task.progressPercentage = 0;
      task.completedAt = null;
    }

    task.updatedBy = req.admin._id as mongoose.Types.ObjectId;
    await task.save();

    res.status(200).json({
      success: true,
      message: task.completed ? "Task marked as completed" : "Task marked as pending",
      task,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/v1/daily-tasks/:id/progress
 * Update task progress percentage (0, 25, 50, 75, 100)
 */
export const updateTaskProgress = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const id = req.params.id;
    if (!id || typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError("Invalid task ID");
    }

    const task = await DailyTask135.findById(id);
    if (!task) {
      throw new NotFoundError("Daily task not found");
    }

    const isOwner = String(task.user) === String(req.admin._id);
    const isSuperAdmin = req.admin.role === "super_admin";
    if (!isOwner && !isSuperAdmin) {
      throw new ForbiddenError("You do not have permission to update this task");
    }

    const { progressPercentage } = req.body;
    if (
      typeof progressPercentage !== "number" ||
      !ALLOWED_PROGRESS_VALUES.includes(progressPercentage as DailyTaskProgress)
    ) {
      throw new BadRequestError("progressPercentage must be one of: 0, 25, 50, 75, 100");
    }

    task.progressPercentage = progressPercentage as DailyTaskProgress;
    if (task.progressPercentage === 100) {
      task.completed = true;
      task.completedAt = task.completedAt || new Date();
    } else {
      task.completed = false;
      task.completedAt = null;
    }

    task.updatedBy = req.admin._id as mongoose.Types.ObjectId;
    await task.save();

    res.status(200).json({
      success: true,
      message: `Task progress updated to ${task.progressPercentage}%`,
      task,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/daily-tasks/start-day
 * Mark day as started
 */
export const startDay = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const { date, userId } = req.body;
    const targetDate = typeof date === "string" && date.trim() ? date.trim() : getTodayDateString();
    const { targetId, targetName } = await resolveTargetUser(req, userId);

    const existingReview = await DailyDay135Review.findOne({ user: targetId, date: targetDate });
    const startedAt = existingReview?.startedAt || new Date();

    const review = await DailyDay135Review.findOneAndUpdate(
      { user: targetId, date: targetDate },
      {
        userName: targetName,
        dayReviewStatus: "Open",
        startedAt,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.status(200).json({
      success: true,
      message: "Your day has started! Focus on your 1 Major goal first.",
      review,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/daily-tasks/reopen-day
 * Reopen a closed day
 */
export const reopenDay = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const { date, userId } = req.body;
    const targetDate = typeof date === "string" && date.trim() ? date.trim() : getTodayDateString();
    const { targetId, targetName } = await resolveTargetUser(req, userId);

    const review = await DailyDay135Review.findOneAndUpdate(
      { user: targetId, date: targetDate },
      {
        userName: targetName,
        dayReviewStatus: "Open",
        closedAt: null,
      },
      { upsert: true, new: true }
    );

    await DailyTask135.updateMany(
      { user: targetId, date: targetDate },
      { dayReviewStatus: "Open" }
    );

    res.status(200).json({
      success: true,
      message: "Day has been reopened successfully.",
      review,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/daily-tasks/close-day
 * Review and close day: updates task percentages, moves selected tasks to tomorrow, and closes day
 * Body: {
 *   date: string,
 *   userId?: string,
 *   taskUpdates?: Array<{ taskId: string, progressPercentage: DailyTaskProgress, moveToTomorrow: boolean }>,
 *   notes?: string
 * }
 */
export const closeDayAndReview = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const { date, userId, taskUpdates, notes } = req.body;
    const targetDate = typeof date === "string" && date.trim() ? date.trim() : getTodayDateString();
    const tomorrowDate = getNextDayDateString(targetDate);
    const { targetId, targetName } = await resolveTargetUser(req, userId);

    // 1. Process taskUpdates for current day
    const updateList: Array<{ taskId: string; progressPercentage: DailyTaskProgress; moveToTomorrow: boolean }> =
      Array.isArray(taskUpdates) ? taskUpdates : [];

    for (const update of updateList) {
      if (update.taskId && mongoose.Types.ObjectId.isValid(update.taskId)) {
        const task = await DailyTask135.findOne({
          _id: update.taskId,
          user: targetId,
          date: targetDate,
        });

        if (task) {
          if (ALLOWED_PROGRESS_VALUES.includes(update.progressPercentage)) {
            task.progressPercentage = update.progressPercentage;
            if (update.progressPercentage === 100) {
              task.completed = true;
              task.completedAt = task.completedAt || new Date();
            } else {
              task.completed = false;
              task.completedAt = null;
            }
          }
          task.updatedBy = req.admin._id as mongoose.Types.ObjectId;
          await task.save();
        }
      }
    }

    // 2. Fetch all current day tasks to analyze status
    const allTodayTasks = await DailyTask135.find({
      user: targetId,
      date: targetDate,
    });

    const totalTasks = allTodayTasks.length;
    const completedTasks = allTodayTasks.filter((t) => t.completed || t.progressPercentage === 100).length;
    const partiallyCompletedTasks = allTodayTasks.filter(
      (t) => !t.completed && t.progressPercentage > 0 && t.progressPercentage < 100
    ).length;
    const notDoneTasks = allTodayTasks.filter((t) => !t.completed && t.progressPercentage === 0).length;

    // 3. Identify tasks to move to tomorrow
    const moveIds = new Set(
      updateList.filter((u) => u.moveToTomorrow).map((u) => String(u.taskId))
    );

    const tasksToMove = allTodayTasks.filter(
      (t) => moveIds.has(String(t._id)) && !t.completed && t.progressPercentage < 100
    );

    // 4. Validate tomorrow's slot capacity (Edge Case 8)
    const existingTomorrowTasks = await DailyTask135.find({
      user: targetId,
      date: tomorrowDate,
    });

    // Determine tasks already carried forward to tomorrow (to ensure idempotency)
    const existingTomorrowOriginalIds = new Set(
      existingTomorrowTasks.map((t) => (t.originalTaskId ? String(t.originalTaskId) : String(t._id)))
    );

    const newTasksToMove = tasksToMove.filter(
      (t) => !existingTomorrowOriginalIds.has(String(t.originalTaskId || t._id))
    );

    const majorToMoveCount = newTasksToMove.filter((t) => t.priority === "major").length;
    const mediumToMoveCount = newTasksToMove.filter((t) => t.priority === "medium").length;
    const lowToMoveCount = newTasksToMove.filter((t) => t.priority === "low").length;

    const existingMajorCount = existingTomorrowTasks.filter((t) => t.priority === "major").length;
    const existingMediumCount = existingTomorrowTasks.filter((t) => t.priority === "medium").length;
    const existingLowCount = existingTomorrowTasks.filter((t) => t.priority === "low").length;

    if (existingMajorCount + majorToMoveCount > PRIORITY_LIMITS.major) {
      throw new BadRequestError(
        `Tomorrow's 1-3-5 planner already has ${existingMajorCount} Major task. Carrying forward ${majorToMoveCount} more would exceed the 1 Major task limit.`
      );
    }

    if (existingMediumCount + mediumToMoveCount > PRIORITY_LIMITS.medium) {
      throw new BadRequestError(
        `Tomorrow's 1-3-5 planner already has ${existingMediumCount} Medium task(s). Carrying forward ${mediumToMoveCount} more would exceed the 3 Medium tasks limit.`
      );
    }

    if (existingLowCount + lowToMoveCount > PRIORITY_LIMITS.low) {
      throw new BadRequestError(
        `Tomorrow's 1-3-5 planner already has ${existingLowCount} Low task(s). Carrying forward ${lowToMoveCount} more would exceed the 5 Low tasks limit.`
      );
    }

    // 5. Move selected tasks to tomorrow (Idempotent: update if existing, create if new)
    let movedToTomorrowCount = 0;
    let tomorrowOrder = existingTomorrowTasks.length;

    for (const task of tasksToMove) {
      const originalRef = task.originalTaskId || (task._id as mongoose.Types.ObjectId);

      // Check if already moved to tomorrow
      const existingTomorrowTask = await DailyTask135.findOne({
        user: targetId,
        date: tomorrowDate,
        originalTaskId: originalRef,
      });

      if (existingTomorrowTask) {
        existingTomorrowTask.title = task.title;
        existingTomorrowTask.description = task.description;
        existingTomorrowTask.priority = task.priority;
        existingTomorrowTask.progressPercentage = task.progressPercentage;
        existingTomorrowTask.completed = false;
        existingTomorrowTask.completedAt = null;
        existingTomorrowTask.carriedForwardFrom = targetDate;
        existingTomorrowTask.updatedBy = req.admin._id as mongoose.Types.ObjectId;
        await existingTomorrowTask.save();
        movedToTomorrowCount++;
      } else {
        await DailyTask135.create({
          user: targetId,
          userName: targetName,
          date: tomorrowDate,
          plannedDate: tomorrowDate,
          priority: task.priority,
          title: task.title,
          description: task.description,
          progressPercentage: task.progressPercentage,
          completed: false,
          completedAt: null,
          isCarriedForward: true,
          originalTaskId: originalRef,
          carriedForwardFrom: targetDate,
          dayReviewStatus: "Open",
          order: tomorrowOrder++,
          createdBy: req.admin._id,
          createdAt: task.createdAt, // Preserve original creation date!
        });
        movedToTomorrowCount++;
      }
    }

    // 6. Calculate summary metrics
    const remainingIncompleteCount = Math.max(0, totalTasks - completedTasks - movedToTomorrowCount);

    const summary: IDailyDay135ReviewSummary = {
      totalTasks,
      completedTasks,
      partiallyCompletedTasks,
      notDoneTasks,
      movedToTomorrowCount,
      remainingIncompleteCount,
    };

    // 7. Mark all tasks on current day as Closed
    await DailyTask135.updateMany(
      { user: targetId, date: targetDate },
      { dayReviewStatus: "Closed" }
    );

    // 8. Update Day Review
    const review = await DailyDay135Review.findOneAndUpdate(
      { user: targetId, date: targetDate },
      {
        userName: targetName,
        dayReviewStatus: "Closed",
        closedAt: new Date(),
        summary,
        notes: typeof notes === "string" ? notes.trim() : "",
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.status(200).json({
      success: true,
      message:
        "Your day has been successfully closed. Your unfinished tasks selected for tomorrow have been carried forward.",
      date: targetDate,
      tomorrowDate,
      summary,
      carriedForwardCount: movedToTomorrowCount,
      review,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/v1/daily-tasks/:id
 */
export const deleteDailyTask = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const id = req.params.id;
    if (!id || typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError("Invalid task ID");
    }

    const task = await DailyTask135.findById(id);
    if (!task) {
      throw new NotFoundError("Daily task not found");
    }

    const isOwner = String(task.user) === String(req.admin._id);
    const isSuperAdmin = req.admin.role === "super_admin";
    if (!isOwner && !isSuperAdmin) {
      throw new ForbiddenError("You do not have permission to delete this task");
    }

    await DailyTask135.findByIdAndDelete(id);

    res.status(200).json({
      success: true,
      message: "Daily task deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/daily-tasks/rollover
 * Roll over uncompleted tasks from fromDate to toDate (e.g. today to tomorrow)
 * Body: { fromDate, toDate, userId? }
 */
export const rolloverTasks = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      throw new UnAuthorizedError("Authentication required");
    }

    const { fromDate, toDate, userId } = req.body;
    if (!fromDate || !toDate) {
      throw new BadRequestError("Both fromDate and toDate are required (YYYY-MM-DD)");
    }

    const { targetId, targetName } = await resolveTargetUser(req, userId);

    // Find uncompleted tasks on fromDate
    const uncompletedTasks = await DailyTask135.find({
      user: targetId,
      date: fromDate,
      completed: false,
    });

    if (uncompletedTasks.length === 0) {
      res.status(200).json({
        success: true,
        message: "No uncompleted tasks to roll over.",
        rolledOverCount: 0,
        skippedCount: 0,
      });
      return;
    }

    // Check existing counts on toDate
    const existingToTasks = await DailyTask135.find({
      user: targetId,
      date: toDate,
    });

    let currentMajorCount = existingToTasks.filter((t) => t.priority === "major").length;
    let currentMediumCount = existingToTasks.filter((t) => t.priority === "medium").length;
    let currentLowCount = existingToTasks.filter((t) => t.priority === "low").length;

    let rolledOverCount = 0;
    let skippedCount = 0;
    let tomorrowOrder = existingToTasks.length;

    for (const task of uncompletedTasks) {
      const p = task.priority;
      const limit = PRIORITY_LIMITS[p];

      let current =
        p === "major" ? currentMajorCount : p === "medium" ? currentMediumCount : currentLowCount;

      if (current < limit) {
        const originalRef = task.originalTaskId || (task._id as mongoose.Types.ObjectId);

        // Check if already moved to tomorrow
        const existing = await DailyTask135.findOne({
          user: targetId,
          date: toDate,
          originalTaskId: originalRef,
        });

        if (!existing) {
          await DailyTask135.create({
            user: targetId,
            userName: targetName,
            date: toDate,
            plannedDate: toDate,
            priority: task.priority,
            title: task.title,
            description: task.description,
            progressPercentage: task.progressPercentage,
            completed: false,
            completedAt: null,
            isCarriedForward: true,
            originalTaskId: originalRef,
            carriedForwardFrom: fromDate,
            dayReviewStatus: "Open",
            order: tomorrowOrder++,
            createdBy: req.admin._id,
            createdAt: task.createdAt,
          });

          if (p === "major") currentMajorCount++;
          else if (p === "medium") currentMediumCount++;
          else currentLowCount++;

          rolledOverCount++;
        }
      } else {
        skippedCount++;
      }
    }

    res.status(200).json({
      success: true,
      message: `Rolled over ${rolledOverCount} task(s) to ${toDate}.${
        skippedCount > 0 ? ` (${skippedCount} task(s) skipped due to 1-3-5 limit on ${toDate})` : ""
      }`,
      rolledOverCount,
      skippedCount,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/daily-tasks/calendar
 * Query: month (YYYY-MM), userId?
 * Returns date-level completion stats for the monthly calendar
 */
export const getMonthlyCalendar = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { month, userId } = req.query;
    const targetMonth =
      typeof month === "string" && /^\d{4}-\d{2}$/.test(month.trim())
        ? month.trim()
        : getTodayDateString().slice(0, 7);

    const { targetId } = await resolveTargetUser(req, typeof userId === "string" ? userId : undefined);

    const regex = new RegExp(`^${targetMonth}`);
    const tasks = await DailyTask135.find({
      user: targetId,
      date: { $regex: regex },
    });

    const reviews = await DailyDay135Review.find({
      user: targetId,
      date: { $regex: regex },
    });

    const reviewMap = new Map(reviews.map((r) => [r.date, r.dayReviewStatus]));

    const dayMap: Record<
      string,
      {
        total: number;
        completed: number;
        major: number;
        medium: number;
        low: number;
        dayReviewStatus: "Open" | "Closed";
      }
    > = {};

    for (const t of tasks) {
      if (!dayMap[t.date]) {
        dayMap[t.date] = {
          total: 0,
          completed: 0,
          major: 0,
          medium: 0,
          low: 0,
          dayReviewStatus: reviewMap.get(t.date) || "Open",
        };
      }
      dayMap[t.date]!.total += 1;
      if (t.completed || t.progressPercentage === 100) dayMap[t.date]!.completed += 1;
      if (t.priority === "major") dayMap[t.date]!.major += 1;
      if (t.priority === "medium") dayMap[t.date]!.medium += 1;
      if (t.priority === "low") dayMap[t.date]!.low += 1;
    }

    res.status(200).json({
      success: true,
      month: targetMonth,
      calendar: dayMap,
    });
  } catch (error) {
    next(error);
  }
};
