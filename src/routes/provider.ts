import express from "express";
import { ProviderRepository } from "../repositories/providerRepository.js";
import { ProviderService } from "../services/providerServices.js";
import { ProviderController } from "../controllers/providerController.js";

const providerRoutes = express.Router();

const providerRepository = new ProviderRepository();
const providerService = new ProviderService(providerRepository);
const providerController = new ProviderController(providerService);

// AUTH
providerRoutes.post("/login", providerController.login);

export default providerRoutes;