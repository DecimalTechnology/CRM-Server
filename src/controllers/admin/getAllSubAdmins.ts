import type { Response, NextFunction } from "express";
import Admin from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";

const sanitizeAdmin = (admin: any) => {
  const adminObj = admin.toObject ? admin.toObject() : { ...admin };
  delete adminObj.password;
  return adminObj;
};

/**
 * @desc    Get all sub-admins with search, filter, and pagination
 * @route   GET /api/v1/admin/sub-admins
 * @access  Private (Super Admin or Admin with manageUsers permission)
 */
export const getAllSubAdmins = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { search, status, page = "1", limit = "10" } = req.query;

    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit as string, 10) || 10));
    const skip = (pageNum - 1) * limitNum;

    // Filter strictly for sub_admin role
    const query: Record<string, any> = { role: "sub_admin" };

    if (status && typeof status === "string") {
      query.status = status;
    }

    if (search && typeof search === "string" && search.trim()) {
      const searchRegex = new RegExp(search.trim(), "i");
      query.$or = [{ name: searchRegex }, { email: searchRegex }];
    }

    const [subAdmins, total] = await Promise.all([
      Admin.find(query)
        .populate("createdBy", "name email role")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      Admin.countDocuments(query),
    ]);

    res.status(STATUS_CODES.OK).json({
      success: true,
      count: subAdmins.length,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
      subAdmins: subAdmins.map(sanitizeAdmin),
    });
  } catch (error: any) {
    next(error);
  }
};

export default getAllSubAdmins;
