import { type CookieOptions, type NextFunction, type Request, type Response } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import Admin from "../../models/adminModel.js";
import { BadRequestError, NotFoundError, UnAuthorizedError } from "../../constants/customErrors.js";

export const loginAdmin = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = req.body;
    console.log(req.body)
    if (!email || !password) {
      throw new BadRequestError("Please provide email and password");
    }

    const admin = await Admin.findOne({ email }).select("+password");
    if (!admin) {
      throw new NotFoundError("Admin not found");
    }

    if (!admin.password) {
      throw new UnAuthorizedError("Admin password not found");
    }

    const isPasswordMatch = await bcrypt.compare(password, admin.password);
    if (!isPasswordMatch) {
      throw new UnAuthorizedError("Invalid password");
    }

    const jwtSecret = (process.env.JWT_SECRET as string) || "access_secret";
    const jwtRefreshSecret = (process.env.JWT_REFRESH_SECRET as string) || jwtSecret;

    const accessToken = jwt.sign({ id: admin._id, role: admin.role }, jwtSecret, { expiresIn: "1d" });
    const refreshToken = jwt.sign({ id: admin._id, role: admin.role }, jwtRefreshSecret, { expiresIn: "7d" });

    // Prepare clean admin object without password
    const { password: _, ...adminWithoutPassword } = admin.toObject();

    const cookieOptions: CookieOptions = {
      maxAge: 24 * 60 * 60 * 1000,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
    };

    const refreshCookieOptions: CookieOptions = {
      ...cookieOptions,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    };

    res
      .status(200)
      .cookie("crm_access_token", accessToken, cookieOptions)
      .cookie("crm_refresh_token", refreshToken, refreshCookieOptions)
      .json({
        success: true,
        token: accessToken,
        accessToken,
        admin: adminWithoutPassword,
      });
  } catch (error: any) {
   next(error)
  }
};

