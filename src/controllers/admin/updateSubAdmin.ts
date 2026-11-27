import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import Admin, { type AdminStatus } from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../constants/customErrors.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";

const sanitizeAdmin = (admin: any) => {
  const adminObj = admin.toObject ? admin.toObject() : { ...admin };
  delete adminObj.password;
  return adminObj;
};

/**
 * @desc    Update sub-admin details (name, email, password, permissions, status)
 * @route   PUT /api/v1/admin/sub-admins/:id
 * @route   PATCH /api/v1/admin/sub-admins/:id
 * @access  Private
 */
export const updateSubAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params as any;
    const { name, email, password, permissions, status } = req.body;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError("Invalid sub-admin ID format.");
    }

    const subAdmin = await Admin.findOne({ _id: id, role: "sub_admin" }).select("+password");
    if (!subAdmin) {
      throw new NotFoundError("Sub-admin not found.");
    }

    // If updating email, check uniqueness
    if (email && typeof email === "string") {
      const normalizedEmail = email.toLowerCase().trim();
      if (normalizedEmail !== subAdmin.email) {
        const emailTaken = await Admin.findOne({
          email: normalizedEmail,
          _id: { $ne: id },
        });
        if (emailTaken) {
          throw new ConflictError("An admin account with this email already exists.");
        }
        subAdmin.email = normalizedEmail;
      }
    }

    if (name && typeof name === "string") {
      subAdmin.name = name.trim();
    }

    // Update password if provided
    if (password && typeof password === "string") {
      if (password.length < 5) {
        throw new BadRequestError("Password must be at least 5 characters long.");
      }
      subAdmin.password = await bcrypt.hash(password, 10);
    }

    // Update permissions if provided
    if (permissions && typeof permissions === "object") {
      subAdmin.permissions = {
        ...subAdmin.permissions,
        ...permissions,
      };
    }

    // Update status if provided
    if (status && ["pending", "active", "suspended"].includes(status)) {
      subAdmin.status = status as AdminStatus;
    }

    await subAdmin.save();

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: "Sub-admin updated successfully",
      subAdmin: sanitizeAdmin(subAdmin),
    });
  } catch (error: any) {
    next(error);
  }
};

export default updateSubAdmin;
