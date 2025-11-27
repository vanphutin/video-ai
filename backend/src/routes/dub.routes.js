import express from "express";
import { dubVideo } from "../controllers/dub.controller.js";

const router = express.Router();
router.get("/", dubVideo);

export default router;
