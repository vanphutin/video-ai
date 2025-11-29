import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { dubLocalVideo } from "./dub.controller.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEMP_ROOT = path.join(__dirname, "../../temp-uploads");

if (!fs.existsSync(TEMP_ROOT)) {
  fs.mkdirSync(TEMP_ROOT, { recursive: true });
}

export async function dubFromUpload(req, res) {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).send("Không có file nào được upload");
    }

    const sessionId =
      Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const sessionDir = path.join(TEMP_ROOT, sessionId);
    fs.mkdirSync(sessionDir, { recursive: true });

    for (const file of req.files) {
      const filePath = path.join(sessionDir, file.originalname);
      fs.writeFileSync(filePath, file.buffer);
    }

    req.folderPath = sessionDir;

    return dubLocalVideo(req, res);
  } catch (err) {
    console.error("Lỗi dubFromUpload:", err);
    if (!res.headersSent) {
      res.status(500).send("Lỗi server");
    }
  }
}
