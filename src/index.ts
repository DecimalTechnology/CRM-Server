import app from "./app.js";
import { connectDB } from "./config/connectDB.js";
import { API_VERSION, DEV_BASE_URL, NODE_ENV, PORT, PROD_BASE_URL } from "./config/index.js";

const port = PORT || 5000;

const baseUrl = NODE_ENV === "production" ? PROD_BASE_URL : `${DEV_BASE_URL}:${port}`;

const apiUrl = `${baseUrl}/api/${API_VERSION}`;
connectDB()
app.listen(port, () => {
    console.log(`
========================================
🚀 GYM ON API Server
========================================
Environment : ${NODE_ENV}
Port        : ${port}
API URL     : ${apiUrl}
========================================
  `);
});
