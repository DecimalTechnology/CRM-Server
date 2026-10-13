import express from "express";
import cors from "cors";
import morgan from "morgan";
import customerRoutes from "./routes/customer.js";
import providerRoutes from "./routes/provider.js";
import adminRoutes from "./routes/admin.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { API_VERSION } from "./config/index.js";

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan("dev"));

const version = API_VERSION;
const apiPrefix = "api";
app.use(`/${apiPrefix}/${version}/customer`, customerRoutes);
app.use(`/${apiPrefix}/${version}/provider`, providerRoutes);
app.use(`/${apiPrefix}/${version}/admin`, adminRoutes);

app.use(errorHandler);

export default app;

