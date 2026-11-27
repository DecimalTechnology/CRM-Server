import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import TaskNotification from "../../models/taskNotificationModel.js";
import Task from "../../models/taskModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";
import { formatTaskForClient } from "./taskController.js";

/**
 * @desc    Get unseen / undismissed task notifications for the authenticated Sub-Admin
 * @route   GET /api/v1/admin/task-notifications/unseen
 */
export const getUnseenNotifications = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      res.status(STATUS_CODES.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    // Only Sub-Admins receive the automatic assignment popup
    if (req.admin.role === "super_admin") {
      res.status(STATUS_CODES.OK).json({
        success: true,
        count: 0,
        notifications: [],
      });
      return;
    }

    // Find all undismissed notifications for this Sub-Admin
    const notifications = await TaskNotification.find({
      userId: req.admin._id,
      isDismissed: false,
    })
      .populate({
        path: "taskId",
        populate: [
          { path: "assignedTo", select: "name email role" },
          { path: "assignedBy", select: "name email" },
          { path: "createdBy", select: "name email" },
        ],
      })
      .sort({ createdAt: -1 });

    const validNotifications: any[] = [];
    const staleNotificationIds: mongoose.Types.ObjectId[] = [];

    for (const notif of notifications) {
      const taskDoc: any = notif.taskId;

      // Filter out stale tasks: deleted, cancelled, completed, rejected, or reassigned away
      if (
        !taskDoc ||
        taskDoc.status === "Cancelled" ||
        taskDoc.status === "Completed" ||
        taskDoc.status === "Rejected" ||
        String(taskDoc.assignedTo?._id || taskDoc.assignedTo) !== String(req.admin._id)
      ) {
        staleNotificationIds.push(notif._id as any);
      } else {
        const formattedTask = await formatTaskForClient(taskDoc);
        validNotifications.push({
          id: notif._id,
          notificationId: notif._id,
          assignmentVersion: notif.assignmentVersion,
          type: notif.type,
          createdAt: notif.createdAt,
          task: formattedTask,
        });
      }
    }

    // Silently mark stale notifications as dismissed so they don't linger
    if (staleNotificationIds.length > 0) {
      await TaskNotification.updateMany(
        { _id: { $in: staleNotificationIds } },
        { isDismissed: true, dismissedAt: new Date() }
      );
    }

    res.status(STATUS_CODES.OK).json({
      success: true,
      count: validNotifications.length,
      notifications: validNotifications,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Dismiss task notifications for the authenticated Sub-Admin
 * @route   PATCH /api/v1/admin/task-notifications/dismiss
 */
export const dismissNotifications = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      res.status(STATUS_CODES.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const { notificationIds, all = false } = req.body;

    const filter: Record<string, any> = {
      userId: req.admin._id,
      isDismissed: false,
    };

    if (!all && Array.isArray(notificationIds) && notificationIds.length > 0) {
      const validIds = notificationIds
        .filter((id: string) => mongoose.Types.ObjectId.isValid(id))
        .map((id: string) => new mongoose.Types.ObjectId(id));

      if (validIds.length > 0) {
        filter._id = { $in: validIds };
      }
    }

    const result = await TaskNotification.updateMany(filter, {
      $set: {
        isDismissed: true,
        dismissedAt: new Date(),
      },
    });

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Notifications dismissed successfully",
      dismissedCount: result.modifiedCount,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get actionable task count for sidebar badge
 * @route   GET /api/v1/admin/task-notifications/count
 */
export const getActionableTaskCount = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin) {
      res.status(STATUS_CODES.UNAUTHORIZED).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    if (req.admin.role === "super_admin") {
      // Main Admin sees count of rejected tasks requiring review, plus overdue
      const [rejectedCount, overdueCount] = await Promise.all([
        Task.countDocuments({ status: "Rejected" }),
        Task.countDocuments({
          dueAt: { $lt: new Date() },
          status: { $in: ["Pending", "In Progress"] },
        }),
      ]);

      res.status(STATUS_CODES.OK).json({
        success: true,
        count: rejectedCount,
        rejectedCount,
        overdueCount,
      });
      return;
    }

    // Sub-Admin sees actionable tasks: Pending + In Progress
    const actionableCount = await Task.countDocuments({
      assignedTo: req.admin._id,
      status: { $in: ["Pending", "In Progress"] },
    });

    const overdueCount = await Task.countDocuments({
      assignedTo: req.admin._id,
      dueAt: { $lt: new Date() },
      status: { $in: ["Pending", "In Progress"] },
    });

    res.status(STATUS_CODES.OK).json({
      success: true,
      count: actionableCount,
      actionableCount,
      overdueCount,
    });
  } catch (error: any) {
    next(error);
  }
};

