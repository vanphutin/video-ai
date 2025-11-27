import express from "express";
import { scanFolder } from "../controllers/drive.controller.js";

const router = express.Router();

router.get("/folders", scanFolder);

export default router;
