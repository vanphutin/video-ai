// src/services/folder.service.js
import fs from "fs";
import path from "path";

const VIDEOS_ROOT = path.resolve("videos"); // Thư mục gốc chứa các khóa học

export function scanCourses() {
  if (!fs.existsSync(VIDEOS_ROOT)) {
    fs.mkdirSync(VIDEOS_ROOT, { recursive: true });
  }

  const courseFolders = fs.readdirSync(VIDEOS_ROOT).filter((f) => {
    const fullPath = path.join(VIDEOS_ROOT, f);
    return fs.statSync(fullPath).isDirectory();
  });

  return courseFolders.map((name) => ({
    id: name,
    name,
    folderPath: path.join(VIDEOS_ROOT, name).replace(/\\/g, "/"),
  }));
}

export function scanChapters(courseFolderPath) {
  const chapters = fs.readdirSync(courseFolderPath).filter((f) => {
    const fullPath = path.join(courseFolderPath, f);
    return fs.statSync(fullPath).isDirectory();
  });

  return chapters.map((name) => ({
    id: name,
    name,
    folderPath: path.join(courseFolderPath, name).replace(/\\/g, "/"),
  }));
}

export function scanVideosInChapter(chapterPath) {
  const files = fs.readdirSync(chapterPath);

  const videoExts = [".mp4", ".mkv", ".webm", ".avi"];
  const videos = files
    .filter((f) => videoExts.some((ext) => f.toLowerCase().endsWith(ext)))
    .map((f) => ({
      name: f,
      path: path.join(chapterPath, f).replace(/\\/g, "/"),
    }));

  const srtFiles = files
    .filter((f) => f.toLowerCase().endsWith(".srt"))
    .map((f) => ({
      name: f,
      path: path.join(chapterPath, f).replace(/\\/g, "/"),
    }));

  return { videos, subtitles: srtFiles };
}
