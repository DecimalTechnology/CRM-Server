import express from "express";
import cors from "cors";
import morgan from "morgan";

import { errorHandler } from "./middleware/errorHandler.js";
import { API_VERSION } from "./config/index.js";
import adminRoutes from "./routes/admin.js";
import leadRoutes from "./routes/lead.js";
import contactRoutes from "./routes/contact.js";
import dealRoutes from "./routes/deal.js";
import salesTargetRoutes from "./routes/salesTarget.js";
import salesForecastRoutes from "./routes/salesForecast.js";
import taskRoutes from "./routes/task.js";
import taskNotificationRoutes from "./routes/taskNotification.js";
import meetingRoutes from "./routes/meeting.js";
import callRoutes from "./routes/call.js";
import dailyTaskRoutes from "./routes/dailyTask.js";
import smartSuggestionRoutes from "./routes/smartSuggestion.js";

const app = express();

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, server-to-server) or localhost
      if (!origin || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        callback(null, true);
      } else {
        callback(null, true); // Alternatively allow all in development
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Cookie"],
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan("dev"));

// Root & Health Check for Cloud Hosting (Render, Railway, etc.)
app.get("/", (_req, res) => {
  res.status(200).json({ status: "ok", message: "CRM Server is running" });
});
app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

const version = API_VERSION || "v1";
const apiPrefix = "api";

app.use(`/${apiPrefix}/${version}/admin`, adminRoutes);
app.use(`/${apiPrefix}/${version}/leads`, leadRoutes);
app.use(`/${apiPrefix}/${version}/lead`, leadRoutes);
app.use(`/${apiPrefix}/${version}/contacts`, contactRoutes);
app.use(`/${apiPrefix}/${version}/contact`, contactRoutes);
app.use(`/${apiPrefix}/${version}/deals`, dealRoutes);
app.use(`/${apiPrefix}/${version}/deal`, dealRoutes);
app.use(`/${apiPrefix}/${version}/sales-targets`, salesTargetRoutes);
app.use(`/${apiPrefix}/${version}/sales-forecast`, salesForecastRoutes);
app.use(`/${apiPrefix}/${version}/tasks`, taskRoutes);
app.use(`/${apiPrefix}/${version}/admin/tasks`, taskRoutes);
app.use(`/${apiPrefix}/${version}/task-notifications`, taskNotificationRoutes);
app.use(`/${apiPrefix}/${version}/admin/task-notifications`, taskNotificationRoutes);
app.use(`/${apiPrefix}/${version}/meetings`, meetingRoutes);
app.use(`/${apiPrefix}/${version}/meeting`, meetingRoutes);
app.use(`/${apiPrefix}/${version}/admin/meetings`, meetingRoutes);
app.use(`/${apiPrefix}/${version}/admin/meeting`, meetingRoutes);
app.use(`/${apiPrefix}/${version}/calls`, callRoutes);
app.use(`/${apiPrefix}/${version}/call`, callRoutes);
app.use(`/${apiPrefix}/${version}/admin/calls`, callRoutes);
app.use(`/${apiPrefix}/${version}/admin/call`, callRoutes);
app.use(`/${apiPrefix}/${version}/daily-tasks`, dailyTaskRoutes);
app.use(`/${apiPrefix}/${version}/daily-task`, dailyTaskRoutes);
app.use(`/${apiPrefix}/${version}/admin/daily-tasks`, dailyTaskRoutes);
app.use(`/${apiPrefix}/${version}/smart-suggestions`, smartSuggestionRoutes);
app.use(`/${apiPrefix}/${version}/admin/smart-suggestions`, smartSuggestionRoutes);

app.use(errorHandler);

export default app;
