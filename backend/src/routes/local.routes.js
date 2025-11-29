import express from "express";
import {
  scanCourses,
  scanChapters,
  scanVideosInChapter,
} from "../services/folder.service.js";

const router = express.Router();

router.get("/courses", (req, res) => {
  const courses = scanCourses();
  res.json(courses);
});

router.get("/chapters", (req, res) => {
  const { coursePath } = req.query;
  if (!coursePath)
    return res.status(400).json({ error: "coursePath required" });
  const chapters = scanChapters(coursePath);
  res.json(chapters);
});

router.get("/chapter-content", (req, res) => {
  const { chapterPath } = req.query;
  if (!chapterPath)
    return res.status(400).json({ error: "chapterPath required" });
  const content = scanVideosInChapter(chapterPath);
  res.json(content);
});

export default router;
