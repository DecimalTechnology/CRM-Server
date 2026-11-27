import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import Admin, { type AdminStatus } from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { BadRequestError, NotFoundError } from "../../constants/customErrors.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";

const sanitizeAdmin = (admin: any) => {
  const adminObj = admin.toObject ? admin.toObject() : { ...admin };
  delete adminObj.password;
  return adminObj;
};

/**
 * @desc    Change sub-admin status (active, suspended, pending)
 * @route   PATCH /api/v1/admin/sub-admins/:id/status
 * @access  Private
 */
export const changeSubAdminStatus = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params as any;
    const { status } = req.body;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError("Invalid sub-admin ID format.");
    }

    if (!status || !["pending", "active", "suspended"].includes(status)) {
      throw new BadRequestError("Invalid status. Allowed values: pending, active, suspended.");
    }

    const subAdmin = await Admin.findOne({ _id: id, role: "sub_admin" });
    if (!subAdmin) {
      throw new NotFoundError("Sub-admin not found.");
    }

    subAdmin.status = status as AdminStatus;
    await subAdmin.save();

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: `Sub-admin status changed to '${status}' successfully`,
      subAdmin: sanitizeAdmin(subAdmin),
    });
  } catch (error: any) {
    next(error);
  }
};

export default changeSubAdminStatus;
