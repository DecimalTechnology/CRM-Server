import dotenv from 'dotenv';

dotenv.config();


export const PORT = process.env.PORT;
export const DEV_BASE_URL=process.env.DEV_BASE_URL
export const PROD_BASE_URL=process.env.PROD_BASE_URL
export const NODE_ENV=process.env.NODE_ENV
export const API_VERSION = process.env.API_VERSION
export const MONGODB_CONNECTION_STRING=process.env.MONGODB_CONNECTON_STRING