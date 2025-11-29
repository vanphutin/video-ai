import express from "express";
import dotenv from "dotenv";
import WebSocket from "ws";
import path from "path";
import { fileURLToPath } from "url";
import multer from "multer";

import dubRoutes from "./src/routes/dub.routes.js";
import { dubFromUpload } from "./src/controllers/dub.upload.controller.js";

dotenv.config();
global.WebSocket = WebSocket;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

// CORS
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header(
    "Access-Control-Allow-Headers",
    "Origin, X-Requested-With, Content-Type, Accept, Authorization"
  );
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(200);
  next();
});

// Serve frontend
app.use(express.static(path.join(__dirname, "../client")));
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "../client/index.html"));
});

const upload = multer({ storage: multer.memoryStorage() });

// ROUTES
app.use("/api/dub", dubRoutes);
app.post("/api/dub/from-upload", upload.array("files"), dubFromUpload);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
