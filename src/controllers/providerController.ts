import type { NextFunction, Request, Response } from "express";
import type { ProviderService } from "../services/providerServices.js";
import { STATUS_CODES } from "../constants/statusCodes.js";
import { NODE_ENV } from "../config/index.js";

export class ProviderController {
  constructor(private providerService: ProviderService) {}

  login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, password } = req.body;

      const { provider, accessToken, refreshToken } = await this.providerService.login(
        email,
        password
      );

      // Set cookies
      const cookieOptions = {
        httpOnly: true,
        secure: NODE_ENV === "production",
        sameSite: "strict" as const,
      };

      res.cookie("provider-access-token", accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000, // 15 minutes
      });

      res.cookie("provider-refresh-token", refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      });

      res.status(STATUS_CODES.OK).json({
        success: true,
        message: "Login successful",
        data: provider,
      });
    } catch (error) {
      next(error);
    }
  };
}
