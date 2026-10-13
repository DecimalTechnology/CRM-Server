import express from "express";
import { GymRepository } from "../repositories/gymRepository.js";
import { CustomerService } from "../services/customerServices.js";
import { CustomerControler } from "../controllers/customerController.js";

const customerRoutes = express.Router();

const gymRepository = new GymRepository();
const customerService = new CustomerService(gymRepository);
const customerController = new CustomerControler(customerService);

// GYMS
customerRoutes.get("/gyms", customerController.getGyms);
customerRoutes.get("/gyms/near-you", customerController.getNearbyGyms);
customerRoutes.get("/gyms/nearby", customerController.getNearbyGyms);
customerRoutes.get("/gyms/:id", customerController.getGymById);

export default customerRoutes;