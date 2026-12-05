import express from "express";
import authUserMiddleware from "../middlewares/authUserMiddleware.js";
import { aiLimiter } from "../middlewares/rateLimiters.js";
import {
  runComparison,
  getComparisonHistory,
  voteComparison,
  deleteComparison,
} from "../controllers/comparisonController.js";

const comparisonRouter = express.Router();

comparisonRouter.use(authUserMiddleware);

comparisonRouter.post("/", aiLimiter, runComparison);
comparisonRouter.get("/history", getComparisonHistory);
comparisonRouter.patch("/:comparisonId/vote", voteComparison);
comparisonRouter.delete("/:comparisonId", deleteComparison);

export default comparisonRouter;
