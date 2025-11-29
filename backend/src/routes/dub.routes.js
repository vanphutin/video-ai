import express from "express";
import { dubLocalVideo } from "../controllers/dub.controller.js";

const router = express.Router();

router.get("/local", dubLocalVideo);

export default router;
