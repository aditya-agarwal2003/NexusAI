import { trackAccountWork } from "../service/accountWork.js";
import express from "express";
import { requireConsent } from "../middlewares/requireConsent.js";
import authUserMiddleware from "../middlewares/authUserMiddleware.js";
import { aiLimiter } from "../middlewares/rateLimiters.js";
import {
  runComparison,
  getComparisonHistory,
  voteComparison,
  deleteComparison,
} from "../controllers/comparisonController.js";

const comparisonRouter = express.Router();

comparisonRouter.use(authUserMiddleware, requireConsent);

comparisonRouter.post("/", aiLimiter, trackAccountWork(runComparison));
comparisonRouter.get("/history", getComparisonHistory);
comparisonRouter.patch("/:comparisonId/vote", trackAccountWork(voteComparison));
comparisonRouter.delete("/:comparisonId", trackAccountWork(deleteComparison));

export default comparisonRouter;
