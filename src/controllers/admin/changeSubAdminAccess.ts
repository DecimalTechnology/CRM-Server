import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import Admin from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { BadRequestError, NotFoundError } from "../../constants/customErrors.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";

const sanitizeAdmin = (admin: any) => {
  const adminObj = admin.toObject ? admin.toObject() : { ...admin };
  delete adminObj.password;
  return adminObj;
};

/**
 * @desc    Change access / permissions for a sub-admin
 * @route   PATCH /api/v1/admin/sub-admins/:id/access
 * @route   PATCH /api/v1/admin/sub-admins/:id/permissions
 * @access  Private
 */
export const changeSubAdminAccess = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params as any;
    const newPermissions = req.body.permissions ?? req.body;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError("Invalid sub-admin ID format.");
    }

    if (!newPermissions || typeof newPermissions !== "object") {
      throw new BadRequestError("Please provide the updated permissions object.");
    }

    const subAdmin = await Admin.findOne({ _id: id, role: "sub_admin" });
    if (!subAdmin) {
      throw new NotFoundError("Sub-admin not found.");
    }

    // Update permission flags
    subAdmin.permissions = {
      manageUsers:
        typeof newPermissions.manageUsers === "boolean"
          ? newPermissions.manageUsers
          : subAdmin.permissions.manageUsers,
      createAccounts:
        typeof newPermissions.createAccounts === "boolean"
          ? newPermissions.createAccounts
          : subAdmin.permissions.createAccounts,
      editAccounts:
        typeof newPermissions.editAccounts === "boolean"
          ? newPermissions.editAccounts
          : subAdmin.permissions.editAccounts,
      deleteAccounts:
        typeof newPermissions.deleteAccounts === "boolean"
          ? newPermissions.deleteAccounts
          : subAdmin.permissions.deleteAccounts,
      assignAccounts:
        typeof newPermissions.assignAccounts === "boolean"
          ? newPermissions.assignAccounts
          : subAdmin.permissions.assignAccounts,
      viewReports:
        typeof newPermissions.viewReports === "boolean"
          ? newPermissions.viewReports
          : subAdmin.permissions.viewReports,
    };

    await subAdmin.save();

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Sub-admin access permissions updated successfully",
      permissions: subAdmin.permissions,
      subAdmin: sanitizeAdmin(subAdmin),
    });
  } catch (error: any) {
    next(error);
  }
};

export default changeSubAdminAccess;
