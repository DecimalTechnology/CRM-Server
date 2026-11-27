import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import Task, { type ITask } from "../../models/taskModel.js";
import TaskActivity from "../../models/taskActivityModel.js";
import TaskNotification from "../../models/taskNotificationModel.js";
import Admin from "../../models/adminModel.js";
import Lead from "../../models/leadModel.js";
import Contact from "../../models/contactModel.js";
import Deal from "../../models/dealModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";
import {
  TASK_TYPES,
  TASK_STATUSES,
  TASK_PRIORITIES,
  RELATED_TYPES,
  type TaskType,
  type TaskStatus,
  type TaskPriority,
  type RelatedType,
} from "../../constants/taskConstants.js";
import {
  sendTaskAssignedEmail,
  sendTaskReminderEmail,
} from "../../utils/emailService.js";

/**
 * Helper to check if task is overdue
 */
export const isTaskOverdue = (dueAt: Date, status: string): boolean => {
  if (status !== "Pending" && status !== "In Progress") return false;
  return new Date(dueAt).getTime() < Date.now();
};

/**
 * Format a Task document for client response with populated related record
 */
export const formatTaskForClient = async (task: any) => {
  const obj = task.toObject ? task.toObject() : { ...task };
  const overdue = isTaskOverdue(obj.dueAt, obj.status);

  let relatedSummary: any = null;
  if (obj.relatedType && obj.relatedId && mongoose.Types.ObjectId.isValid(obj.relatedId)) {
    try {
      if (obj.relatedType === "Lead") {
        const ld = await Lead.findById(obj.relatedId).select(
          "firstName lastName company phoneNumber email leadStatus leadStage"
        );
        if (ld) {
          relatedSummary = {
            id: ld._id,
            name: `${ld.firstName || ""} ${ld.lastName || ""}`.trim() || "Lead",
            company: ld.company || "",
            phoneNumber: ld.phoneNumber || "",
            email: ld.email || "",
            status: ld.leadStatus,
            stage: ld.leadStage,
          };
        }
      } else if (obj.relatedType === "Contact") {
        const ct = await Contact.findById(obj.relatedId).select(
          "firstName lastName company phoneNumber email designation contactType"
        );
        if (ct) {
          relatedSummary = {
            id: ct._id,
            name: `${ct.firstName || ""} ${ct.lastName || ""}`.trim() || "Contact",
            company: ct.company || "",
            phoneNumber: ct.phoneNumber || "",
            email: ct.email || "",
            designation: ct.designation || "",
            contactType: ct.contactType,
          };
        }
      } else if (obj.relatedType === "Deal") {
        const dl = await Deal.findById(obj.relatedId)
          .select("title service dealValue stage probability currency leadId contactId")
          .populate("leadId", "firstName lastName company")
          .populate("contactId", "firstName lastName company");
        if (dl) {
          relatedSummary = {
            id: dl._id,
            title: dl.title,
            service: dl.service,
            dealValue: dl.dealValue,
            currency: dl.currency,
            stage: dl.stage,
            probability: dl.probability,
            lead: dl.leadId,
            contact: dl.contactId,
          };
        }
      }
    } catch {
      // Ignore reference resolution error if document was deleted
      relatedSummary = null;
    }
  }

  const assignedToObj = obj.assignedTo;
  const assignedByObj = obj.assignedBy;
  const createdByObj = obj.createdBy;

  return {
    ...obj,
    id: obj._id,
    isOverdue: overdue,
    assignedToName: typeof assignedToObj === "object" ? assignedToObj?.name : "Employee",
    assignedToEmail: typeof assignedToObj === "object" ? assignedToObj?.email : null,
    assignedToRole: typeof assignedToObj === "object" ? assignedToObj?.role : "sub_admin",
    assignedByName: typeof assignedByObj === "object" ? assignedByObj?.name : "Main Admin",
    createdByName: typeof createdByObj === "object" ? createdByObj?.name : "Main Admin",
    relatedRecord: relatedSummary,
  };
};

/**
 * @desc    Create a new Task / Follow-up
 * @route   POST /api/v1/admin/tasks
 * @access  Main Admin only
 */
export const createTask = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin || req.admin.role !== "super_admin") {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Only Main Admin can create and assign tasks",
      });
      return;
    }

    const {
      title,
      subject,
      description,
      taskType = "Follow-up",
      relatedType = "General",
      relatedId = null,
      assignedTo,
      owner,
      dueAt,
      dueDate,
      dueTime,
      priority = "Medium",
      status = "Pending",

      // Zoho Reminder fields
      reminder = false,
      reminderEnabled,
      reminderType = "both",
      reminderAt,
      reminderTime,

      // Zoho Repeat fields
      repeat = false,
      repeatEnabled,
      repeatFrequency = null,
      repeatInterval = 1,
      repeatDays = [],
      repeatEnds = "Never",
      repeatCount = null,
      repeatUntil = null,

      // Zoho Contact Name / Lead lookup
      contactName,
      contactId,
    } = req.body;

    const finalTitle = (title || subject || "").trim();

    // Validations
    if (!finalTitle) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Subject / Task title is required",
      });
      return;
    }

    const finalDescription = (description && description.trim()) ? description.trim() : finalTitle;

    const finalAssignedTo = assignedTo || owner;
    if (!finalAssignedTo || !mongoose.Types.ObjectId.isValid(finalAssignedTo)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "A valid Task Owner / assignedTo employee ID is required",
      });
      return;
    }

    // Verify assigned admin exists and is active
    const targetAdmin = await Admin.findById(finalAssignedTo);
    if (!targetAdmin) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Assigned employee account not found",
      });
      return;
    }
    if (targetAdmin.status === "suspended") {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Cannot assign task to a suspended employee",
      });
      return;
    }

    // Determine due date
    let rawDue = dueAt || dueDate;
    if (!rawDue) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Due date (dueAt / dueDate) is required",
      });
      return;
    }

    if (dueTime && typeof rawDue === "string" && !rawDue.includes("T")) {
      rawDue = `${rawDue}T${dueTime}:00`;
    }

    const parsedDueAt = new Date(rawDue);
    if (isNaN(parsedDueAt.getTime())) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid dueAt / dueDate date format",
      });
      return;
    }

    // Validate related record if provided
    let validRelatedId: mongoose.Types.ObjectId | null = null;
    if (relatedType !== "General" && relatedId) {
      if (!mongoose.Types.ObjectId.isValid(relatedId)) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Invalid relatedId format",
        });
        return;
      }
      validRelatedId = new mongoose.Types.ObjectId(relatedId);
    }

    const isReminderActive = reminderEnabled !== undefined ? Boolean(reminderEnabled) : Boolean(reminder);
    const isRepeatActive = repeatEnabled !== undefined ? Boolean(repeatEnabled) : Boolean(repeat);

    const newTask = new Task({
      title: finalTitle,
      description: finalDescription,
      taskType: TASK_TYPES.includes(taskType as TaskType) ? taskType : "Follow-up",
      relatedType: RELATED_TYPES.includes(relatedType as RelatedType) ? relatedType : "General",
      relatedId: validRelatedId,
      assignedTo: targetAdmin._id,
      assignedBy: req.admin._id,
      dueAt: parsedDueAt,
      priority: TASK_PRIORITIES.includes(priority as TaskPriority) ? priority : "Medium",
      status: status === "Not Started" ? "Pending" : status,
      assignmentVersion: 1,

      reminderEnabled: isReminderActive,
      reminderType: reminderType || "both",
      reminderAt: reminderAt ? new Date(reminderAt) : (isReminderActive ? parsedDueAt : null),
      reminderTime: reminderTime || dueTime || null,

      repeatEnabled: isRepeatActive,
      repeatFrequency: isRepeatActive ? (repeatFrequency || "Daily") : null,
      repeatInterval: Number(repeatInterval) || 1,
      repeatDays: Array.isArray(repeatDays) ? repeatDays : [],
      repeatEnds: repeatEnds || "Never",
      repeatCount: repeatCount ? Number(repeatCount) : null,
      repeatUntil: repeatUntil ? new Date(repeatUntil) : null,

      contactName: contactName ? contactName.trim() : null,
      contactId: contactId && mongoose.Types.ObjectId.isValid(contactId) ? new mongoose.Types.ObjectId(contactId) : null,

      createdBy: req.admin._id,
      updatedBy: req.admin._id,
    });

    const savedTask = await newTask.save();

    // 1. Record activity history
    await TaskActivity.create({
      taskId: savedTask._id,
      action: "CREATED",
      performedBy: req.admin._id,
      newValues: {
        title: savedTask.title,
        taskType: savedTask.taskType,
        assignedTo: targetAdmin._id,
        dueAt: savedTask.dueAt,
        priority: savedTask.priority,
        status: savedTask.status,
      },
      notes: `Task created and assigned to ${targetAdmin.name}`,
    });

    // 2. Create notification for the assigned Sub-Admin
    await TaskNotification.create({
      taskId: savedTask._id,
      userId: targetAdmin._id,
      assignmentVersion: 1,
      type: "TASK_ASSIGNED",
      isDismissed: false,
    });

    // 3. Dispatch Email Notification & Console Output
    if (targetAdmin.email) {
      const repeatSummary = isRepeatActive
        ? `Repeats ${repeatFrequency || "Daily"} (Interval: ${repeatInterval || 1})`
        : undefined;

      sendTaskAssignedEmail({
        assignedToEmail: targetAdmin.email,
        assignedToName: targetAdmin.name,
        taskTitle: savedTask.title,
        dueDate: savedTask.dueAt,
        dueTime: dueTime || reminderTime || undefined,
        priority: savedTask.priority,
        assignedByName: req.admin.name || "Main Admin",
        relatedType: savedTask.relatedType,
        relatedRecordName: contactName || undefined,
        description: savedTask.description,
        reminderType: isReminderActive ? (reminderType || "both") : undefined,
        repeatDetails: repeatSummary,
      }).catch((emailErr) => console.error("[EMAIL SERVICE] Dispatch error:", emailErr));

      // If reminder enabled with email or both, dispatch reminder alert
      if (isReminderActive && (reminderType === "email" || reminderType === "both")) {
        sendTaskReminderEmail({
          recipientEmail: targetAdmin.email,
          recipientName: targetAdmin.name,
          taskTitle: savedTask.title,
          dueDate: savedTask.dueAt,
          dueTime: dueTime || reminderTime || undefined,
          priority: savedTask.priority,
          reminderType: reminderType || "both",
          reminderTime: reminderTime || dueTime,
          relatedType: savedTask.relatedType,
          relatedRecordName: contactName || undefined,
          description: savedTask.description,
        }).catch((remindErr) => console.error("[EMAIL SERVICE] Reminder dispatch error:", remindErr));
      }
    }

    const populated = await Task.findById(savedTask._id)
      .populate("assignedTo", "name email role")
      .populate("assignedBy", "name email")
      .populate("createdBy", "name email");

    const formatted = await formatTaskForClient(populated || savedTask);

    res.status(STATUS_CODES.CREATED).json({
      success: true,
      message: "Task created successfully",
      task: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get All Tasks with filtering, tabs, search, and pagination
 * @route   GET /api/v1/admin/tasks
 */
export const getAllTasks = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const {
      page = "1",
      limit = "25",
      search = "",
      tab = "all", // all, today, upcoming, overdue, completed, rejected
      status = "all",
      priority = "all",
      taskType = "all",
      relatedType = "all",
      assignedTo = "all",
      startDate,
      endDate,
      sortBy = "dueAt",
      sortOrder = "asc",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit as string, 10) || 25);
    const skip = (pageNum - 1) * limitNum;

    const query: Record<string, any> = {};

    // 1. Role-based scoping: Sub-admins only see tasks assigned to them
    if (req.admin?.role !== "super_admin") {
      query.assignedTo = req.admin?._id;
    } else if (assignedTo && assignedTo !== "all") {
      if (mongoose.Types.ObjectId.isValid(assignedTo as string)) {
        query.assignedTo = new mongoose.Types.ObjectId(assignedTo as string);
      }
    }

    const now = new Date();
    // UTC day boundaries for Today
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
    const todayEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));

    // 2. Tab filtering
    if (tab === "today") {
      query.dueAt = { $gte: todayStart, $lte: todayEnd };
      query.status = { $ne: "Cancelled" };
    } else if (tab === "upcoming") {
      query.dueAt = { $gt: todayEnd };
      query.status = { $in: ["Pending", "In Progress"] };
    } else if (tab === "overdue") {
      query.dueAt = { $lt: now };
      query.status = { $in: ["Pending", "In Progress"] };
    } else if (tab === "completed") {
      query.status = "Completed";
    } else if (tab === "rejected") {
      query.status = "Rejected";
    } else if (status && status !== "all") {
      query.status = status;
    }

    if (priority && priority !== "all") {
      query.priority = priority;
    }

    if (taskType && taskType !== "all") {
      query.taskType = taskType;
    }

    if (relatedType && relatedType !== "all") {
      query.relatedType = relatedType;
    }

    if (startDate || endDate) {
      const dateRange: Record<string, any> = {};
      if (startDate) dateRange.$gte = new Date(startDate as string);
      if (endDate) dateRange.$lte = new Date(endDate as string);
      query.dueAt = { ...(query.dueAt || {}), ...dateRange };
    }

    if (search && typeof search === "string" && search.trim()) {
      const regex = new RegExp(search.trim(), "i");
      query.$or = [{ title: regex }, { description: regex }];
    }

    const sortDir = sortOrder === "desc" ? -1 : 1;
    const sortField = (sortBy as string) || "dueAt";

    const [tasks, totalRecords] = await Promise.all([
      Task.find(query)
        .populate("assignedTo", "name email role")
        .populate("assignedBy", "name email")
        .populate("createdBy", "name email")
        .sort({ [sortField]: sortDir })
        .skip(skip)
        .limit(limitNum),
      Task.countDocuments(query),
    ]);

    const formattedTasks = await Promise.all(tasks.map(formatTaskForClient));

    res.status(STATUS_CODES.OK).json({
      success: true,
      totalRecords,
      totalPages: Math.ceil(totalRecords / limitNum) || 1,
      currentPage: pageNum,
      limit: limitNum,
      tasks: formattedTasks,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get Tasks KPI summary counts
 * @route   GET /api/v1/admin/tasks/summary
 */
export const getTasksSummary = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const baseQuery: Record<string, any> = {};

    if (req.admin?.role !== "super_admin") {
      baseQuery.assignedTo = req.admin?._id;
    } else if (req.query.assignedTo && req.query.assignedTo !== "all") {
      if (mongoose.Types.ObjectId.isValid(req.query.assignedTo as string)) {
        baseQuery.assignedTo = new mongoose.Types.ObjectId(req.query.assignedTo as string);
      }
    }

    const now = new Date();
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
    const todayEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));

    const [
      totalTasks,
      pending,
      inProgress,
      completed,
      rejected,
      overdue,
      today,
      upcoming,
    ] = await Promise.all([
      Task.countDocuments(baseQuery),
      Task.countDocuments({ ...baseQuery, status: "Pending" }),
      Task.countDocuments({ ...baseQuery, status: "In Progress" }),
      Task.countDocuments({ ...baseQuery, status: "Completed" }),
      Task.countDocuments({ ...baseQuery, status: "Rejected" }),
      Task.countDocuments({
        ...baseQuery,
        dueAt: { $lt: now },
        status: { $in: ["Pending", "In Progress"] },
      }),
      Task.countDocuments({
        ...baseQuery,
        dueAt: { $gte: todayStart, $lte: todayEnd },
        status: { $ne: "Cancelled" },
      }),
      Task.countDocuments({
        ...baseQuery,
        dueAt: { $gt: todayEnd },
        status: { $in: ["Pending", "In Progress"] },
      }),
    ]);

    res.status(STATUS_CODES.OK).json({
      success: true,
      summary: {
        totalTasks,
        pending,
        inProgress,
        completed,
        rejected,
        overdue,
        today,
        upcoming,
        actionable: pending + inProgress,
      },
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get single Task by ID
 * @route   GET /api/v1/admin/tasks/:id
 */
export const getTaskById = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid task ID format",
      });
      return;
    }

    const task = await Task.findById(id)
      .populate("assignedTo", "name email role")
      .populate("assignedBy", "name email")
      .populate("createdBy", "name email")
      .populate("updatedBy", "name email");

    if (!task) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Task not found",
      });
      return;
    }

    // Role-based visibility check: Sub-admins can only view their own tasks
    if (
      req.admin?.role !== "super_admin" &&
      String((task.assignedTo as any)._id || task.assignedTo) !== String(req.admin?._id)
    ) {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Access denied: You can only view tasks assigned to you",
      });
      return;
    }

    const formatted = await formatTaskForClient(task);

    res.status(STATUS_CODES.OK).json({
      success: true,
      task: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Update Task details (title, description, due date, etc.)
 * @route   PATCH /api/v1/admin/tasks/:id
 * @access  Main Admin only
 */
export const updateTask = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin || req.admin.role !== "super_admin") {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Only Main Admin can edit task details",
      });
      return;
    }

    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid task ID",
      });
      return;
    }

    const task = await Task.findById(id);
    if (!task) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Task not found",
      });
      return;
    }

    const {
      title,
      description,
      taskType,
      relatedType,
      relatedId,
      dueAt,
      priority,
    } = req.body;

    const previousValues: Record<string, any> = {};
    const newValues: Record<string, any> = {};

    if (title !== undefined && title.trim() !== task.title) {
      previousValues.title = task.title;
      task.title = title.trim();
      newValues.title = task.title;
    }

    if (description !== undefined && description.trim() !== task.description) {
      previousValues.description = task.description;
      task.description = description.trim();
      newValues.description = task.description;
    }

    if (taskType !== undefined && TASK_TYPES.includes(taskType as TaskType)) {
      if (taskType !== task.taskType) {
        previousValues.taskType = task.taskType;
        task.taskType = taskType as TaskType;
        newValues.taskType = taskType;
      }
    }

    if (priority !== undefined && TASK_PRIORITIES.includes(priority as TaskPriority)) {
      if (priority !== task.priority) {
        previousValues.priority = task.priority;
        task.priority = priority as TaskPriority;
        newValues.priority = priority;
      }
    }

    if (dueAt !== undefined) {
      const parsedDue = new Date(dueAt);
      if (!isNaN(parsedDue.getTime()) && parsedDue.getTime() !== new Date(task.dueAt).getTime()) {
        previousValues.dueAt = task.dueAt;
        task.dueAt = parsedDue;
        newValues.dueAt = parsedDue;
      }
    }

    if (relatedType !== undefined && RELATED_TYPES.includes(relatedType as RelatedType)) {
      previousValues.relatedType = task.relatedType;
      previousValues.relatedId = task.relatedId;
      task.relatedType = relatedType as RelatedType;

      if (relatedType === "General") {
        task.relatedId = null;
      } else if (relatedId && mongoose.Types.ObjectId.isValid(relatedId)) {
        task.relatedId = new mongoose.Types.ObjectId(relatedId);
      }
      newValues.relatedType = task.relatedType;
      newValues.relatedId = task.relatedId;
    }

    task.updatedBy = req.admin._id;
    const saved = await task.save();

    // Record activity log if changes were made
    if (Object.keys(newValues).length > 0) {
      await TaskActivity.create({
        taskId: task._id,
        action: "EDITED",
        performedBy: req.admin._id,
        previousValues,
        newValues,
        notes: "Task details updated by Main Admin",
      });
    }

    const populated = await Task.findById(saved._id)
      .populate("assignedTo", "name email role")
      .populate("assignedBy", "name email")
      .populate("createdBy", "name email");

    const formatted = await formatTaskForClient(populated || saved);

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Task updated successfully",
      task: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Update Task Status (Sub-Admin or Main Admin)
 * @route   PATCH /api/v1/admin/tasks/:id/status
 */
export const updateTaskStatus = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    const { status, completionNotes, rejectionReason } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid task ID",
      });
      return;
    }

    if (!TASK_STATUSES.includes(status as TaskStatus)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: `Invalid status. Allowed: ${TASK_STATUSES.join(", ")}`,
      });
      return;
    }

    const task = await Task.findById(id);
    if (!task) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Task not found",
      });
      return;
    }

    const isSuperAdmin = req.admin?.role === "super_admin";
    const isAssignee = String(task.assignedTo) === String(req.admin?._id);

    // Permission check
    if (!isSuperAdmin && !isAssignee) {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Access denied: You can only update tasks assigned to you",
      });
      return;
    }

    // Terminal rule for Sub-Admins: Cannot change already completed or rejected tasks unless reopened by Admin
    if (!isSuperAdmin && (task.status === "Completed" || task.status === "Rejected")) {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: `Task is already ${task.status}. Only Main Admin can reopen it.`,
      });
      return;
    }

    const previousStatus = task.status;
    let activityAction: any = "STATUS_CHANGED";
    let notes = `Status changed from ${previousStatus} to ${status}`;

    if (status === "Completed") {
      if (!completionNotes || !completionNotes.trim()) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Completion notes are mandatory when completing a task",
        });
        return;
      }
      task.status = "Completed";
      task.completionNotes = completionNotes.trim();
      task.completedAt = new Date();
      activityAction = "COMPLETED";
      notes = `Task completed: ${completionNotes.trim()}`;
    } else if (status === "Rejected") {
      if (!rejectionReason || !rejectionReason.trim()) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Rejection reason is mandatory when rejecting a task",
        });
        return;
      }
      task.status = "Rejected";
      task.rejectionReason = rejectionReason.trim();
      task.rejectedAt = new Date();
      activityAction = "REJECTED";
      notes = `Task rejected: ${rejectionReason.trim()}`;
    } else {
      task.status = status as TaskStatus;
    }

    task.updatedBy = (req.admin?._id as any) || null;
    const saved = await task.save();

    // Record activity
    await TaskActivity.create({
      taskId: task._id,
      action: activityAction,
      performedBy: (req.admin?._id as any),
      previousValues: { status: previousStatus },
      newValues: {
        status: task.status,
        completionNotes: task.completionNotes,
        rejectionReason: task.rejectionReason,
      },
      notes,
    });

    const populated = await Task.findById(saved._id)
      .populate("assignedTo", "name email role")
      .populate("assignedBy", "name email")
      .populate("createdBy", "name email");

    const formatted = await formatTaskForClient(populated || saved);

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: `Task status updated to ${status}`,
      task: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Reassign Task to another employee
 * @route   PATCH /api/v1/admin/tasks/:id/reassign
 * @access  Main Admin only
 */
export const reassignTask = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin || req.admin.role !== "super_admin") {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Only Main Admin can reassign tasks",
      });
      return;
    }

    const id = String(req.params.id || "");
    const { assignedTo, dueAt, notes } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid task ID",
      });
      return;
    }

    if (!assignedTo || !mongoose.Types.ObjectId.isValid(assignedTo)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "A valid new assignee ID is required",
      });
      return;
    }

    const [task, newAssignee] = await Promise.all([
      Task.findById(id),
      Admin.findById(assignedTo),
    ]);

    if (!task) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Task not found",
      });
      return;
    }

    if (!newAssignee) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "New assignee employee account not found",
      });
      return;
    }

    const previousAssigneeId = task.assignedTo;
    const previousVersion = task.assignmentVersion || 1;
    const newVersion = previousVersion + 1;

    task.assignedTo = newAssignee._id;
    task.assignedBy = req.admin._id;
    task.assignmentVersion = newVersion;
    task.updatedBy = req.admin._id;

    if (dueAt) {
      const parsedDue = new Date(dueAt);
      if (!isNaN(parsedDue.getTime())) {
        task.dueAt = parsedDue;
      }
    }

    // If task was rejected, reset status to Pending upon reassignment
    if (task.status === "Rejected") {
      task.status = "Pending";
      task.rejectionReason = null;
      task.rejectedAt = null;
    }

    const saved = await task.save();

    // 1. Record activity
    await TaskActivity.create({
      taskId: task._id,
      action: "REASSIGNED",
      performedBy: req.admin._id,
      previousValues: { assignedTo: previousAssigneeId, version: previousVersion },
      newValues: { assignedTo: newAssignee._id, version: newVersion },
      notes: notes || `Task reassigned to ${newAssignee.name} by Main Admin`,
    });

    // 2. Mark any previous undismissed notifications for the OLD assignee as dismissed
    await TaskNotification.updateMany(
      { taskId: task._id, userId: previousAssigneeId, isDismissed: false },
      { isDismissed: true, dismissedAt: new Date() }
    );

    // 3. Create fresh notification for the NEW assignee with the incremented version
    await TaskNotification.create({
      taskId: task._id,
      userId: newAssignee._id,
      assignmentVersion: newVersion,
      type: "TASK_ASSIGNED",
      isDismissed: false,
    });

    const populated = await Task.findById(saved._id)
      .populate("assignedTo", "name email role")
      .populate("assignedBy", "name email")
      .populate("createdBy", "name email");

    const formatted = await formatTaskForClient(populated || saved);

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: `Task reassigned to ${newAssignee.name}`,
      task: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Reopen a Rejected or Completed task
 * @route   PATCH /api/v1/admin/tasks/:id/reopen
 * @access  Main Admin only
 */
export const reopenTask = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin || req.admin.role !== "super_admin") {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Only Main Admin can reopen rejected tasks",
      });
      return;
    }

    const id = String(req.params.id || "");
    const { dueAt, notes } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid task ID",
      });
      return;
    }

    const task = await Task.findById(id);
    if (!task) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Task not found",
      });
      return;
    }

    const priorStatus = task.status;
    const priorRejectionReason = task.rejectionReason;

    task.status = "Pending";
    task.rejectionReason = null;
    task.rejectedAt = null;
    task.completedAt = null;
    task.completionNotes = null;
    task.assignmentVersion = (task.assignmentVersion || 1) + 1;
    task.updatedBy = req.admin._id;

    if (dueAt) {
      const parsedDue = new Date(dueAt);
      if (!isNaN(parsedDue.getTime())) {
        task.dueAt = parsedDue;
      }
    }

    const saved = await task.save();

    // 1. Record activity
    await TaskActivity.create({
      taskId: task._id,
      action: "REOPENED",
      performedBy: req.admin._id,
      previousValues: { status: priorStatus, rejectionReason: priorRejectionReason },
      newValues: { status: "Pending", dueAt: task.dueAt },
      notes: notes || `Task reopened by Main Admin (prior reason: ${priorRejectionReason || "N/A"})`,
    });

    // 2. Create fresh assignment notification for the assigned Sub-Admin
    await TaskNotification.create({
      taskId: task._id,
      userId: task.assignedTo,
      assignmentVersion: task.assignmentVersion,
      type: "TASK_ASSIGNED",
      isDismissed: false,
    });

    const populated = await Task.findById(saved._id)
      .populate("assignedTo", "name email role")
      .populate("assignedBy", "name email")
      .populate("createdBy", "name email");

    const formatted = await formatTaskForClient(populated || saved);

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Task reopened and set to Pending",
      task: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Delete or Cancel Task
 * @route   DELETE /api/v1/admin/tasks/:id
 * @access  Main Admin only
 */
export const deleteTask = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin || req.admin.role !== "super_admin") {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Only Main Admin can delete tasks",
      });
      return;
    }

    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid task ID",
      });
      return;
    }

    const task = await Task.findByIdAndDelete(id);
    if (!task) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Task not found",
      });
      return;
    }

    // Clean up notifications and activities
    await Promise.all([
      TaskNotification.deleteMany({ taskId: id }),
      TaskActivity.deleteMany({ taskId: id }),
    ]);

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Task and related records deleted successfully",
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get Task Chronological Activity History
 * @route   GET /api/v1/admin/tasks/:id/history
 */
export const getTaskHistory = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid task ID",
      });
      return;
    }

    const task = await Task.findById(id);
    if (!task) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Task not found",
      });
      return;
    }

    // Sub-admins can only view history for tasks assigned to them
    if (
      req.admin?.role !== "super_admin" &&
      String(task.assignedTo) !== String(req.admin?._id)
    ) {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Access denied",
      });
      return;
    }

    const activities = await TaskActivity.find({ taskId: id })
      .populate("performedBy", "name email role")
      .sort({ createdAt: -1 });

    res.status(STATUS_CODES.OK).json({
      success: true,
      activities: activities.map((a: any) => ({
        id: a._id,
        action: a.action,
        performedByName: a.performedBy?.name || "Admin",
        performedByRole: a.performedBy?.role || "admin",
        notes: a.notes,
        previousValues: a.previousValues,
        newValues: a.newValues,
        createdAt: a.createdAt,
      })),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get tasks linked to a specific record (Lead, Contact, or Deal)
 * @route   GET /api/v1/admin/tasks/related/:relatedType/:relatedId
 */
export const getRelatedTasks = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { relatedType, relatedId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(String(relatedId || ""))) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid related record ID",
      });
      return;
    }

    const query: Record<string, any> = {
      relatedType,
      relatedId: new mongoose.Types.ObjectId(String(relatedId)),
    };

    if (req.admin?.role !== "super_admin") {
      query.assignedTo = req.admin?._id;
    }

    const tasks = await Task.find(query)
      .populate("assignedTo", "name email role")
      .populate("assignedBy", "name email")
      .sort({ dueAt: 1 });

    const formatted = await Promise.all(tasks.map(formatTaskForClient));

    res.status(STATUS_CODES.OK).json({
      success: true,
      tasks: formatted,
    });
  } catch (error: any) {
    next(error);
  }
};
