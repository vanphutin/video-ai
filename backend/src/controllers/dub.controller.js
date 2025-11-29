// src/controllers/dub.controller.js
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { loadLocalSRT } from "../services/subtitle.service.js";
import { buildAudioFromSRT } from "../services/audioBuilder.service.js";

export async function dubLocalVideo(req, res) {
  try {
    // 1. Lấy folderPath (từ upload hoặc query debug)
    let folderPath = req.folderPath || req.query?.folderPath;
    if (!folderPath) {
      return res.status(400).send("Missing folderPath");
    }

    const base = folderPath.replace(/\\/g, "/");
    console.log("Bắt đầu dub thư mục:", base);

    if (!fs.existsSync(base)) {
      return res.status(404).send("Thư mục không tồn tại trên server");
    }

    // 2. Tìm video + srt trong thư mục
    const files = fs.readdirSync(base);
    const videoFile = files.find((f) => /\.(mp4|mkv|avi|webm)$/i.test(f));
    const srtFile = files.find((f) => /\.srt$/i.test(f));

    if (!videoFile || !srtFile) {
      return res
        .status(404)
        .send(
          `Không tìm thấy video hoặc SRT\n` +
            `Video: ${videoFile || "Không có"}\n` +
            `SRT: ${srtFile || "Không có"}`
        );
    }

    const videoPath = path.join(base, videoFile);
    const srtPath = path.join(base, srtFile);

    console.log("Video:", videoPath);
    console.log("SRT:", srtPath);

    // 3. Load & build toàn bộ audio PCM từ SRT
    console.time("BUILD_AUDIO");
    const subs = await loadLocalSRT(srtPath);
    const audioPcm = await buildAudioFromSRT(subs); // ✅ buffer PCM 48kHz s16le mono
    console.timeEnd("BUILD_AUDIO");
    console.log("PCM length:", audioPcm.length);

    // 4. Spawn FFmpeg: stdin = PCM, input video = file, output = mp4 stream
    const ffmpeg = spawn(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",

        // AUDIO từ stdin
        "-f",
        "s16le",
        "-ar",
        "48000",
        "-ac",
        "1",
        "-i",
        "pipe:0",

        // VIDEO từ file
        "-i",
        videoPath,

        "-map",
        "1:v",
        "-map",
        "0:a",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "128k",

        "-movflags",
        "frag_keyframe+empty_moov",
        "-f",
        "mp4",
        "pipe:1",
      ],
      { stdio: ["pipe", "pipe", "pipe"] }
    );

    ffmpeg.stderr.on("data", (d) =>
      console.log("[FFmpeg]", d.toString().trim())
    );

    // 5. Set header & pipe video ra client
    res.writeHead(200, {
      "Content-Type": "video/mp4",
      "Transfer-Encoding": "chunked",
      "Cache-Control": "no-store",
    });

    ffmpeg.stdout.pipe(res);

    // 6. Gửi toàn bộ PCM vào stdin FFmpeg rồi đóng
    ffmpeg.stdin.write(audioPcm);
    ffmpeg.stdin.end();

    ffmpeg.on("close", (code) => {
      console.log("FFmpeg exit với code:", code);
      if (!res.writableEnded) {
        res.end();
      }
    });

    const cleanup = () => {
      try {
        ffmpeg.stdin.destroy();
      } catch {}
      try {
        ffmpeg.stdout.destroy();
      } catch {}
      try {
        ffmpeg.kill("SIGKILL");
      } catch {}
    };

    req.on("close", cleanup);
    res.on("close", cleanup);
  } catch (err) {
    console.error("Dub local error:", err);
    if (!res.headersSent) {
      res.status(500).send("Lỗi xử lý video");
    }
  }
}
