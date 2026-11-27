import dotenv from "dotenv";

dotenv.config();

export const PORT = process.env.PORT || 5000;
export const DEV_BASE_URL = process.env.DEV_BASE_URL || "http://localhost";
export const PROD_BASE_URL = process.env.PROD_BASE_URL || "";
export const NODE_ENV = process.env.NODE_ENV || "development";
export const API_VERSION = process.env.API_VERSION || "v1";
export const MONGODB_CONNECTION_STRING =
  process.env.MONGODB_CONNECTION_STRING ||
  process.env.MONGODB_CONNECTON_STRING ||
  process.env.MONGODB_URI ||
  "";
