import { listFilesInFolder } from "../services/drive.service.js";

export async function scanFolder(req, res) {
  try {
    const { folderId } = req.query;

    const files = await listFilesInFolder(folderId);

    const folders = files.filter(
      (f) => f.mimeType === "application/vnd.google-apps.folder"
    );
    const videos = files.filter((f) => f.mimeType.startsWith("video/"));
    const subtitles = files.filter((f) =>
      f.name.toLowerCase().endsWith(".srt")
    );

    res.json({
      folders,
      videos,
      subtitles,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Error scanning folder" });
  }
}
