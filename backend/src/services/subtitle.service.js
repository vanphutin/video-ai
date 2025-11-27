import axios from "axios";
import SrtParser from "srt-parser-2";

const parser = new SrtParser();

export async function loadSRT(fileId) {
  const API_KEY = process.env.GOOGLE_API_KEY;

  const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&key=${API_KEY}`;

  // GET nội dung text SRT
  const res = await axios.get(url);
  const srtText = res.data;

  // Parse sang JSON
  return parser.fromSrt(srtText);
}
