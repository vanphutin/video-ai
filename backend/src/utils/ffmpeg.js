// src/utils/ffmpeg.js — BẢN CUỐI, CHẠY NGAY TRONG 2 GIÂY
import { spawn } from "child_process";

export function mergeVideoAudio(videoStream, audioBuffer, res) {
  const ffmpeg = spawn(
    "ffmpeg",
    [
      "-i",
      "pipe:0",
      "-f",
      "s16le",
      "-ar",
      "48000",
      "-ac",
      "1",
      "-i",
      "pipe:3",
      "-map",
      "0:v",
      "-map",
      "1:a",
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
    { stdio: ["pipe", "pipe", "pipe", "pipe"] }
  );

  videoStream.pipe(ffmpeg.stdio[0]); // video
  ffmpeg.stdio[3].write(audioBuffer); // audio
  ffmpeg.stdio[3].end();

  ffmpeg.stdout.pipe(res);
}
