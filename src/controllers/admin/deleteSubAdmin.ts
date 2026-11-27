import type { Response, NextFunction } from "express";
import mongoose from "mongoose";
import Admin from "../../models/adminModel.js";
import { type AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { BadRequestError, NotFoundError } from "../../constants/customErrors.js";
import { STATUS_CODES } from "../../constants/statusCodes.js";

/**
 * @desc    Delete a sub-admin
 * @route   DELETE /api/v1/admin/sub-admins/:id
 * @access  Private
 */
export const deleteSubAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params as any;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError("Invalid sub-admin ID format.");
    }

    // Prevent self-deletion
    if (req.admin && req.admin._id.toString() === id) {
      throw new BadRequestError("You cannot delete your own admin account.");
    }

    const subAdmin = await Admin.findOne({ _id: id, role: "sub_admin" });
    if (!subAdmin) {
      throw new NotFoundError("Sub-admin not found.");
    }

    await Admin.findByIdAndDelete(id);

    res.status(STATUS_CODES.OK).json({
      success: true,
      message: `Sub-admin '${subAdmin.name}' (${subAdmin.email}) deleted successfully.`,
    });
  } catch (error: any) {
    next(error);
  }
};

export default deleteSubAdmin;
