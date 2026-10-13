import type { NextFunction, Request, Response } from "express";
import type { CustomerService } from "../services/customerServices.js";
import { BadRequestError } from "../constants/customErrors.js";
import { STATUS_CODES } from "../constants/statusCodes.js";

export class CustomerControler {
  constructor(private customerService: CustomerService) {}

  getNearbyGyms = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const latitude = req.query.latitude ? parseFloat(req.query.latitude as string) : undefined;
      const longitude = req.query.longitude ? parseFloat(req.query.longitude as string) : undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 4;

      const gyms = await this.customerService.getNearbyGyms(latitude, longitude, limit);

      res.status(STATUS_CODES.OK).json({
        success: true,
        count: gyms.length,
        data: gyms,
      });
    } catch (error) {
      next(error);
    }
  };

  getGyms = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const q = (req.query.q || req.query.search) as string | undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const gyms = await this.customerService.getGyms(q, limit);
      res.status(STATUS_CODES.OK).json({
        success: true,
        count: gyms.length,
        data: gyms,
      });
    } catch (error) {
      next(error);
    }
  };

  getGymById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = req.params.id;
      if (!id) {
        throw new BadRequestError("Gym ID is required");
      }
      const gym = await this.customerService.getGymById(id as any);
      res.status(STATUS_CODES.OK).json({
        success: true,
        data: gym,
      });
    } catch (error) {
      next(error);
    }
  };
}
