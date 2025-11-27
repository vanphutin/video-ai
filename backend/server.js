import express from "express";
import dotenv from "dotenv";
import WebSocket from "ws";
import driveRoutes from "./src/routes/drive.routes.js";
import dubRoutes from "./src/routes/dub.routes.js";
import path from "path";
import { fileURLToPath } from "url";

// Fix __dirname cho ES module
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();
global.WebSocket = WebSocket;

const app = express();
app.use(express.json());

// CORS
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header(
    "Access-Control-Allow-Headers",
    "Origin, X-Requested-With, Content-Type, Accept"
  );
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(200);
  next();
});

app.use(express.static(path.join(__dirname, "../client")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "../client/index.html"));
});

app.use("/api/drive", driveRoutes);
app.use("/api/dub", dubRoutes);

app.get("/health", (req, res) => res.json({ status: "ok" }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log("Server running on port", PORT);
  console.log("Mở ngay: http://localhost:3000");
});
