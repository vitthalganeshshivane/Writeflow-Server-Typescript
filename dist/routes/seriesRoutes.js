"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const seriesController_1 = require("../controllers/seriesController");
const verifyJWT_1 = __importDefault(require("../middlewares/verifyJWT"));
const router = express_1.default.Router();
router.post("/create", verifyJWT_1.default, seriesController_1.createSeries);
router.post("/update", verifyJWT_1.default, seriesController_1.updateSeries);
router.post("/delete", verifyJWT_1.default, seriesController_1.deleteSeries);
router.post("/get", seriesController_1.getSeries);
router.post("/user-series", seriesController_1.getUserSeries);
router.post("/toggle-favorite", verifyJWT_1.default, seriesController_1.toggleFavoriteSeries);
router.post("/favorites", verifyJWT_1.default, seriesController_1.getFavoriteSeries);
router.post("/blog-series", seriesController_1.getBlogSeriesContext);
exports.default = router;
