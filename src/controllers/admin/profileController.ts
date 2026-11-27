import type { Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import Admin from "../../models/adminModel.js";
import Lead from "../../models/leadModel.js";
import Task from "../../models/taskModel.js";
import Deal from "../../models/dealModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { BadRequestError, NotFoundError, UnAuthorizedError } from "../../constants/customErrors.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";

const sanitizeAdmin = (admin: any) => {
  const adminObj = admin.toObject ? admin.toObject() : { ...admin };
  delete adminObj.password;
  return adminObj;
};

/**
 * @desc    Get current logged-in admin's profile and activity metrics
 * @route   GET /api/v1/admin/profile
 * @access  Private (protectAdmin)
 */
export const getAdminProfile = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const adminId = req.admin?._id;
    if (!adminId) {
      throw new UnAuthorizedError("Authentication required.");
    }

    const admin = await Admin.findById(adminId).select("-password");
    if (!admin) {
      throw new NotFoundError("Admin not found.");
    }

    // Compute live user stats
    const [
      assignedLeadsCount,
      openTasksCount,
      completedTasksCount,
      openDealsCount,
      wonDealsCount,
    ] = await Promise.all([
      // Leads assigned to user
      Lead.countDocuments({
        $or: [
          { leadOwner: admin.name },
          { leadOwner: admin.email },
          { leadOwner: admin._id.toString() },
        ],
      }),
      // Open Tasks
      Task.countDocuments({
        assignedTo: adminId,
        status: { $in: ["Pending", "In Progress"] },
      }),
      // Completed Tasks
      Task.countDocuments({
        assignedTo: adminId,
        status: "Completed",
      }),
      // Open Deals
      Deal.countDocuments({
        owner: adminId,
        stage: { $nin: ["Won", "Lost"] },
      }),
      // Won Deals
      Deal.countDocuments({
        owner: adminId,
        stage: "Won",
      }),
    ]);

    res.status(STATUS_CODES.OK).json({
      success: true,
      admin,
      stats: {
        assignedLeadsCount,
        openTasksCount,
        completedTasksCount,
        openDealsCount,
        wonDealsCount,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update current logged-in admin's profile (name, password)
 * @route   PATCH /api/v1/admin/profile
 * @access  Private (protectAdmin)
 */
export const updateAdminProfile = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const adminId = req.admin?._id;
    if (!adminId) {
      throw new UnAuthorizedError("Authentication required.");
    }

    const { name, currentPassword, newPassword } = req.body;

    const admin = await Admin.findById(adminId).select("+password");
    if (!admin) {
      throw new NotFoundError("Admin not found.");
    }

    // Update name
    if (name && typeof name === "string") {
      admin.name = name.trim();
    }

    // Update password if requested
    if (newPassword && typeof newPassword === "string") {
      if (!currentPassword) {
        throw new BadRequestError("Current password is required to set a new password.");
      }

      if (!admin.password) {
        throw new BadRequestError("Account has no password set; please contact super administrator.");
      }

      const isMatch = await bcrypt.compare(currentPassword, admin.password);
      if (!isMatch) {
        throw new BadRequestError("Current password is incorrect.");
      }

      if (newPassword.length < 5) {
        throw new BadRequestError("New password must be at least 5 characters long.");
      }

      const salt = await bcrypt.genSalt(10);
      admin.password = await bcrypt.hash(newPassword, salt);
    }

    const updated = await admin.save();

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Profile updated successfully.",
      admin: sanitizeAdmin(updated),
    });
  } catch (error) {
    next(error);
  }
};

