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
 * @desc    Get single sub-admin by ID
 * @route   GET /api/v1/admin/sub-admins/:id
 * @access  Private
 */
export const getSubAdminById = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params as any;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError("Invalid sub-admin ID format.");
    }

    const subAdmin = await Admin.findOne({ _id: id, role: "sub_admin" }).populate(
      "createdBy",
      "name email role"
    );

    if (!subAdmin) {
      throw new NotFoundError("Sub-admin not found.");
    }

    res.status(STATUS_CODES.OK).json({
      success: true,
      subAdmin: sanitizeAdmin(subAdmin),
    });
  } catch (error: any) {
    next(error);
  }
};

export default getSubAdminById;
