import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import SalesTarget from "../../models/salesTargetModel.js";
import Admin from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";
import { TARGET_TYPES, type TargetType } from "../../constants/salesConstants.js";

/**
 * Format sales target object for API response
 */
export const formatSalesTargetForClient = (target: any) => {
  const obj = target.toObject ? target.toObject() : { ...target };
  const assigned = obj.assignedTo;
  const isCompany = !assigned;

  return {
    ...obj,
    id: obj._id,
    isCompanyTarget: isCompany,
    assignedToName: isCompany ? "Company-Wide" : (assigned?.name || "Assigned User"),
    assignedToEmail: isCompany ? null : (assigned?.email || null),
    createdByName: obj.createdBy?.name || "Admin",
    updatedByName: obj.updatedBy?.name || null,
  };
};

/**
 * @desc    Create a new Sales Target
 * @route   POST /api/v1/admin/sales-targets
 * @access  Super Admin only
 */
export const createSalesTarget = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin || req.admin.role !== "super_admin") {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Only Global Admins can create sales targets",
      });
      return;
    }

    const {
      targetType = "Monthly",
      targetAmount,
      assignedTo = null,
      periodStart,
      periodEnd,
      note = "",
    } = req.body;

    // Validations
    if (!TARGET_TYPES.includes(targetType as TargetType)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: `Invalid targetType. Must be one of: ${TARGET_TYPES.join(", ")}`,
      });
      return;
    }

    const parsedAmount = Number(targetAmount);
    if (isNaN(parsedAmount) || parsedAmount < 0) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Target amount must be a non-negative number",
      });
      return;
    }

    if (!periodStart || !periodEnd) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Both periodStart and periodEnd dates are required",
      });
      return;
    }

    const startDate = new Date(periodStart);
    const endDate = new Date(periodEnd);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid periodStart or periodEnd date format",
      });
      return;
    }

    if (endDate < startDate) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "periodEnd must be greater than or equal to periodStart",
      });
      return;
    }

    // Validate assignedTo if provided
    let assignedToId: mongoose.Types.ObjectId | null = null;
    if (assignedTo && assignedTo !== "company" && assignedTo !== "all") {
      if (!mongoose.Types.ObjectId.isValid(assignedTo)) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Invalid assignedTo ID format",
        });
        return;
      }
      const adminExists = await Admin.findById(assignedTo);
      if (!adminExists) {
        res.status(STATUS_CODES.NOT_FOUND).json({
          success: false,
          message: "Assigned admin does not exist",
        });
        return;
      }
      assignedToId = new mongoose.Types.ObjectId(assignedTo);
    }

    // Check duplicate target for same owner, targetType, and periodStart
    const existing = await SalesTarget.findOne({
      assignedTo: assignedToId,
      targetType,
      periodStart: startDate,
    });

    if (existing) {
      res.status(STATUS_CODES.CONFLICT).json({
        success: false,
        message: `A ${targetType.toLowerCase()} sales target already exists for this ${
          assignedToId ? "user" : "company"
        } in the specified period`,
      });
      return;
    }

    const newTarget = new SalesTarget({
      targetType,
      targetAmount: parsedAmount,
      assignedTo: assignedToId,
      periodStart: startDate,
      periodEnd: endDate,
      createdBy: req.admin._id,
      updatedBy: req.admin._id,
      history: [
        {
          targetAmount: parsedAmount,
          targetType,
          periodStart: startDate,
          periodEnd: endDate,
          updatedBy: req.admin._id,
          updatedAt: new Date(),
          note: note || "Initial target created",
        },
      ],
    });

    const saved = await newTarget.save();

    const populated = await SalesTarget.findById(saved._id)
      .populate("assignedTo", "name email role")
      .populate("createdBy", "name email")
      .populate("updatedBy", "name email");

    res.status(STATUS_CODES.CREATED).json({
      success: true,
      message: "Sales target created successfully",
      target: formatSalesTargetForClient(populated || saved),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get all Sales Targets
 * @route   GET /api/v1/admin/sales-targets
 * @access  Super Admin & Sub-Admins (read permitted)
 */
export const getAllSalesTargets = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const {
      targetType = "all",
      assignedTo,
      year,
      page = "1",
      limit = "50",
      sortBy = "periodStart",
      sortOrder = "desc",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit as string, 10) || 50);
    const skip = (pageNum - 1) * limitNum;

    const query: Record<string, any> = {};

    // Role-based visibility:
    // Sub-admins can view company targets (assignedTo: null) and targets assigned to them
    if (req.admin?.role !== "super_admin") {
      query.$or = [{ assignedTo: null }, { assignedTo: req.admin?._id }];
    } else if (assignedTo) {
      if (assignedTo === "company" || assignedTo === "null") {
        query.assignedTo = null;
      } else if (assignedTo !== "all" && mongoose.Types.ObjectId.isValid(assignedTo as string)) {
        query.assignedTo = new mongoose.Types.ObjectId(assignedTo as string);
      }
    }

    if (targetType && targetType !== "all") {
      query.targetType = targetType;
    }

    if (year) {
      const yearNum = parseInt(year as string, 10);
      if (!isNaN(yearNum)) {
        const yearStart = new Date(Date.UTC(yearNum, 0, 1, 0, 0, 0, 0));
        const yearEnd = new Date(Date.UTC(yearNum, 11, 31, 23, 59, 59, 999));
        query.periodStart = { $gte: yearStart, $lte: yearEnd };
      }
    }

    const sortDir = sortOrder === "asc" ? 1 : -1;
    const sortField = (sortBy as string) || "periodStart";

    const [targets, totalRecords] = await Promise.all([
      SalesTarget.find(query)
        .populate("assignedTo", "name email role")
        .populate("createdBy", "name email")
        .populate("updatedBy", "name email")
        .sort({ [sortField]: sortDir })
        .skip(skip)
        .limit(limitNum),
      SalesTarget.countDocuments(query),
    ]);

    res.status(STATUS_CODES.OK).json({
      success: true,
      totalRecords,
      totalPages: Math.ceil(totalRecords / limitNum) || 1,
      currentPage: pageNum,
      limit: limitNum,
      targets: targets.map(formatSalesTargetForClient),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Get Sales Target by ID
 * @route   GET /api/v1/admin/sales-targets/:id
 */
export const getSalesTargetById = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid sales target ID",
      });
      return;
    }

    const target = await SalesTarget.findById(id)
      .populate("assignedTo", "name email role")
      .populate("createdBy", "name email")
      .populate("updatedBy", "name email")
      .populate("history.updatedBy", "name email");

    if (!target) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Sales target not found",
      });
      return;
    }

    // Sub-Admin check: can only view if company target or assigned to them
    if (
      req.admin?.role !== "super_admin" &&
      target.assignedTo &&
      String((target.assignedTo as any)._id || target.assignedTo) !== String(req.admin?._id)
    ) {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "You do not have permission to view this target",
      });
      return;
    }

    res.status(STATUS_CODES.OK).json({
      success: true,
      target: formatSalesTargetForClient(target),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Update Sales Target
 * @route   PATCH /api/v1/admin/sales-targets/:id or PUT /:id
 * @access  Super Admin only
 */
export const updateSalesTarget = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin || req.admin.role !== "super_admin") {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Only Global Admins can modify sales targets",
      });
      return;
    }

    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid sales target ID",
      });
      return;
    }

    const target = await SalesTarget.findById(id);
    if (!target) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Sales target not found",
      });
      return;
    }

    const { targetAmount, targetType, periodStart, periodEnd, assignedTo, note } = req.body;

    let newAmount = target.targetAmount;
    if (targetAmount !== undefined) {
      newAmount = Number(targetAmount);
      if (isNaN(newAmount) || newAmount < 0) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Target amount must be a non-negative number",
        });
        return;
      }
    }

    let newType = target.targetType;
    if (targetType) {
      if (!TARGET_TYPES.includes(targetType as TargetType)) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: `Invalid targetType. Must be one of: ${TARGET_TYPES.join(", ")}`,
        });
        return;
      }
      newType = targetType as TargetType;
    }

    let newStart = target.periodStart;
    if (periodStart) {
      const parsedStart = new Date(periodStart);
      if (isNaN(parsedStart.getTime())) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Invalid periodStart date",
        });
        return;
      }
      newStart = parsedStart;
    }

    let newEnd = target.periodEnd;
    if (periodEnd) {
      const parsedEnd = new Date(periodEnd);
      if (isNaN(parsedEnd.getTime())) {
        res.status(STATUS_CODES.BAD_REQUEST).json({
          success: false,
          message: "Invalid periodEnd date",
        });
        return;
      }
      newEnd = parsedEnd;
    }

    if (newEnd < newStart) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "periodEnd must be greater than or equal to periodStart",
      });
      return;
    }

    let newAssignedTo = target.assignedTo;
    if (assignedTo !== undefined) {
      if (assignedTo === null || assignedTo === "company" || assignedTo === "") {
        newAssignedTo = null;
      } else {
        if (!mongoose.Types.ObjectId.isValid(assignedTo)) {
          res.status(STATUS_CODES.BAD_REQUEST).json({
            success: false,
            message: "Invalid assignedTo ID format",
          });
          return;
        }
        newAssignedTo = new mongoose.Types.ObjectId(assignedTo);
      }
    }

    // Check duplicate if key fields changed
    const conflict = await SalesTarget.findOne({
      _id: { $ne: target._id },
      assignedTo: newAssignedTo,
      targetType: newType,
      periodStart: newStart,
    });

    if (conflict) {
      res.status(STATUS_CODES.CONFLICT).json({
        success: false,
        message: "Another target already exists with the same owner, type, and start period",
      });
      return;
    }

    // Record audit history before updating
    target.history.push({
      targetAmount: target.targetAmount,
      targetType: target.targetType,
      periodStart: target.periodStart,
      periodEnd: target.periodEnd,
      updatedBy: req.admin._id,
      updatedAt: new Date(),
      note: note || "Target updated",
    });

    target.targetAmount = newAmount;
    target.targetType = newType;
    target.periodStart = newStart;
    target.periodEnd = newEnd;
    target.assignedTo = newAssignedTo;
    target.updatedBy = req.admin._id;

    const saved = await target.save();

    const populated = await SalesTarget.findById(saved._id)
      .populate("assignedTo", "name email role")
      .populate("createdBy", "name email")
      .populate("updatedBy", "name email");

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Sales target updated successfully",
      target: formatSalesTargetForClient(populated || saved),
    });
  } catch (error: any) {
    next(error);
  }
};

/**
 * @desc    Delete Sales Target
 * @route   DELETE /api/v1/admin/sales-targets/:id
 * @access  Super Admin only
 */
export const deleteSalesTarget = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.admin || req.admin.role !== "super_admin") {
      res.status(STATUS_CODES.FORBIDDEN).json({
        success: false,
        message: "Only Global Admins can delete sales targets",
      });
      return;
    }

    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(STATUS_CODES.BAD_REQUEST).json({
        success: false,
        message: "Invalid sales target ID",
      });
      return;
    }

    const deleted = await SalesTarget.findByIdAndDelete(id);
    if (!deleted) {
      res.status(STATUS_CODES.NOT_FOUND).json({
        success: false,
        message: "Sales target not found",
      });
      return;
    }

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Sales target deleted successfully",
    });
  } catch (error: any) {
    next(error);
  }
};
