import express from "express";
import {
  createSeries,
  updateSeries,
  deleteSeries,
  getSeries,
  getUserSeries,
  toggleFavoriteSeries,
  getFavoriteSeries,
  getBlogSeriesContext,
} from "../controllers/seriesController";
import verifyJWT from "../middlewares/verifyJWT";

const router = express.Router();

router.post("/create", verifyJWT, createSeries);
router.post("/update", verifyJWT, updateSeries);
router.post("/delete", verifyJWT, deleteSeries);
router.post("/get", getSeries);
router.post("/user-series", getUserSeries);
router.post("/toggle-favorite", verifyJWT, toggleFavoriteSeries);
router.post("/favorites", verifyJWT, getFavoriteSeries);
router.post("/blog-series", getBlogSeriesContext);

export default router;
