import { spawn } from "child_process";
import axios from "axios";
import https from "https";
import { PassThrough } from "stream";

// HTTP KeepAlive giúp Google Drive stream nhanh hơn 40–80%
const agent = new https.Agent({
  keepAlive: true,
  maxSockets: 100,
});

/**
 * Lấy luồng video từ Google Drive
 * @param {string} fileId ID file Drive
 * @returns {PassThrough} Luồng PassThrough chứa dữ liệu video
 */
export async function getVideoStream(fileId) {
  const API_KEY = process.env.GOOGLE_API_KEY; // Kiểm tra API Key

  if (!API_KEY) {
    console.error("LỖI: Thiếu GOOGLE_API_KEY trong biến môi trường.");
    throw new Error("GOOGLE_API_KEY is missing.");
  }

  const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&key=${API_KEY}`;

  try {
    // BẮT BUỘC PHẢI CÓ RANGE — nếu không Drive throttling rất nặng
    const response = await axios.get(url, {
      responseType: "stream",
      headers: { Range: "bytes=0-" },
      httpsAgent: agent,
      maxBodyLength: Infinity,
    }); // PassThrough buffer để FFmpeg đọc mượt, không bị drop chunk

    const pass = new PassThrough();
    response.data.pipe(pass);

    return pass;
  } catch (error) {
    console.error("LỖI KHI LẤY VIDEO TỪ DRIVE:", error.message);
    throw new Error(
      `Failed to fetch video stream from Drive: ${error.message}`
    );
  }
}
