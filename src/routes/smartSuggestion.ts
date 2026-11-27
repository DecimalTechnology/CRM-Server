import express from "express";
import {
  getSmartSuggestions,
  getSmartSuggestionsCount,
  snoozeSuggestion,
  unsnoozeSuggestion,
  dismissSuggestion,
} from "../controllers/smartSuggestion/smartSuggestionController.js";
import { protectAdmin } from "../middleware/authMiddleware.js";

const smartSuggestionRoutes = express.Router();

smartSuggestionRoutes.use(protectAdmin);

smartSuggestionRoutes.get("/", getSmartSuggestions);
smartSuggestionRoutes.get("/count", getSmartSuggestionsCount);
smartSuggestionRoutes.post("/snooze", snoozeSuggestion);
smartSuggestionRoutes.post("/unsnooze", unsnoozeSuggestion);
smartSuggestionRoutes.post("/dismiss", dismissSuggestion);

export default smartSuggestionRoutes;
