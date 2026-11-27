import express from "express";
import {
  getSalesForecastOverview,
  getSalesForecastByOwner,
  getSalesForecastByService,
  getSalesPipeline,
  getSalesForecastHistory,
} from "../controllers/sales/salesForecastController.js";
import { protectAdmin } from "../middleware/authMiddleware.js";

const salesForecastRoutes = express.Router();

// Require authentication for all forecast endpoints
salesForecastRoutes.use(protectAdmin);

salesForecastRoutes.get("/overview", getSalesForecastOverview);
salesForecastRoutes.get("/by-owner", getSalesForecastByOwner);
salesForecastRoutes.get("/by-service", getSalesForecastByService);
salesForecastRoutes.get("/pipeline", getSalesPipeline);
salesForecastRoutes.get("/history", getSalesForecastHistory);

export default salesForecastRoutes;

