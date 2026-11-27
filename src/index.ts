import app from "./app.js";
import { connectDB } from "./config/connectDB.js";
import { API_VERSION, DEV_BASE_URL, NODE_ENV, PORT, PROD_BASE_URL } from "./config/index.js";

const port = Number(process.env.PORT) || Number(PORT) || 5000;

const baseUrl = NODE_ENV === "production" ? PROD_BASE_URL : `${DEV_BASE_URL}:${port}`;
const apiUrl = `${baseUrl}/api/${API_VERSION || "v1"}`;

connectDB();

app.listen(port, "0.0.0.0", () => {
  console.log(`
========================================
🚀 Decimal CRM API Server
========================================
Environment : ${NODE_ENV || "development"}
Port        : ${port}
API URL     : ${apiUrl}
========================================
  `);
});
