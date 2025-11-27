import { loadSRT } from "../services/subtitle.service.js";
import { getVideoStream } from "../services/videoStream.service.js";
import { buildAudioFromSRT } from "../services/audioBuilder.service.js";
import { mergeVideoAudio } from "../utils/ffmpeg.js";

export async function dubVideo(req, res) {
  try {
    const { videoId, srtId } = req.query;
    if (!videoId || !srtId) return res.status(400).send("Bad request");

    const subtitles = await loadSRT(srtId);
    const audioBuffer = await buildAudioFromSRT(subtitles);
    const videoStream = await getVideoStream(videoId);

    res.writeHead(200, {
      "Content-Type": "video/mp4",
      "Transfer-Encoding": "chunked",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    });

    mergeVideoAudio(videoStream, audioBuffer, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.status(500).send("Error");
  }
}
