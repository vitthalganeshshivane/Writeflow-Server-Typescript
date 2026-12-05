import express from "express";
import {
  publicSubscribe,
  publicUnsubscribe,
} from "../controllers/admin/adminNewsletterController";

const router = express.Router();

router.post("/subscribe", publicSubscribe);
router.get("/unsubscribe", publicUnsubscribe);
router.post("/unsubscribe", publicUnsubscribe);

export default router;
