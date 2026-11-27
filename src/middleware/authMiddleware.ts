import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import Admin, { type IAdmin } from "../models/adminModel.js";
import { ForbiddenError, UnAuthorizedError } from "../constants/customErrors.js";

// Extended Request type with authenticated admin attached
export interface AuthenticatedRequest extends Request {
  admin?: IAdmin;
}

// Utility to parse cookies directly from the Cookie header
const getCookie = (cookieHeader: string | undefined, name: string): string | null => {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(new RegExp(`(^|;\\s*)(${name})=([^;]*)`));
  return match && match[3] ? decodeURIComponent(match[3]) : null;
};

/**
 * Protect routes by verifying JWT from Authorization header or cookies
 */
export const protectAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    let token: string | null = null;

    // 1. Check Bearer token in Authorization header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.split(" ")[1] ?? null;
    }

    // 2. Fallback to crm_access_token cookie
    if (!token) {
      const cookieHeader = req.headers.cookie;
      token = getCookie(cookieHeader, "crm_access_token");
    }

    if (!token) {
      throw new UnAuthorizedError("Authentication token is required. Please login.");
    }

    // Verify token
    const jwtSecret = (process.env.JWT_SECRET as string) || "access_secret";
    let decoded: any;
    try {
      decoded = jwt.verify(token, jwtSecret);
    } catch (err: any) {
      if (err.name === "TokenExpiredError") {
        throw new UnAuthorizedError("Authentication token expired. Please login again.");
      }
      throw new UnAuthorizedError("Invalid authentication token.");
    }

    if (!decoded || !decoded.id) {
      throw new UnAuthorizedError("Invalid token payload.");
    }

    // Find admin in database
    const admin = await Admin.findById(decoded.id);
    if (!admin) {
      throw new UnAuthorizedError("Admin associated with this token no longer exists.");
    }

    // Check account status
    if (admin.status === "suspended") {
      throw new ForbiddenError("Your admin account is suspended. Please contact super admin.");
    }

    // Attach admin to request
    req.admin = admin;
    next();
  } catch (error: any) {
    next(error);
  }
};

/**
 * Authorize only Super Admins
 */
export const requireSuperAdmin = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.admin) {
    return next(new UnAuthorizedError("Unauthorized. Please login."));
  }

  if (req.admin.role !== "super_admin") {
    return next(new ForbiddenError("Access denied. Only Super Admins can perform this action."));
  }

  next();
};

/**
 * Authorize Super Admin or Sub Admin with `manageUsers: true`
 */
export const requireManageUsersPermission = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.admin) {
    return next(new UnAuthorizedError("Unauthorized. Please login."));
  }

  const isSuperAdmin = req.admin.role === "super_admin";
  const hasManageUsers = req.admin.permissions?.manageUsers === true;

  if (!isSuperAdmin && !hasManageUsers) {
    return next(
      new ForbiddenError("Access denied. You do not have permission to manage sub-admins.")
    );
  }

  next();
};
