import type { Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import Admin, { type IAdminPermissions, type AdminStatus } from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { BadRequestError, ConflictError } from "../../constants/customErrors.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";

// Helper to remove password and sensitive fields
export const sanitizeAdmin = (admin: any) => {
  const adminObj = admin.toObject ? admin.toObject() : { ...admin };
  delete adminObj.password;
  return adminObj;
};

/**
 * @desc    Create a new sub-admin
 * @route   POST /api/v1/admin/sub-admins
 * @access  Private (Super Admin or Admin with manageUsers permission)
 */
export const createSubAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { name, email, password, permissions, status } = req.body;

    if (!name || !email || !password) {
      throw new BadRequestError("Please provide name, email, and password.");
    }

    if (typeof password !== "string" || password.length < 5) {
      throw new BadRequestError("Password must be at least 5 characters long.");
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check for existing admin with the same email
    const existing = await Admin.findOne({ email: normalizedEmail });
    if (existing) {
      throw new ConflictError("An admin account with this email already exists.");
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Default permissions if not supplied
    const defaultPermissions: IAdminPermissions = {
      manageUsers: false,
      createAccounts: false,
      editAccounts: true,
      deleteAccounts: false,
      assignAccounts: false,
      viewReports: true,
    };

    const mergedPermissions: IAdminPermissions = {
      ...defaultPermissions,
      ...(permissions && typeof permissions === "object" ? permissions : {}),
    };

    // Valid statuses: "pending", "active", "suspended"
    const validStatus: AdminStatus = ["pending", "active", "suspended"].includes(status)
      ? status
      : "active";

    const newSubAdmin = await Admin.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "sub_admin",
      status: validStatus,
      createdBy: req.admin?._id ?? null,
      permissions: mergedPermissions,
    });

    res.status(STATUS_CODES.CREATED).json({
      success: true,
      message: "Sub-admin created successfully",
      subAdmin: sanitizeAdmin(newSubAdmin),
    });
  } catch (error: any) {
    next(error);
  }
};

export default createSubAdmin;
