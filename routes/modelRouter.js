import express from "express";
import { requireConsent } from "../middlewares/requireConsent.js";
import authUserMiddleware from "../middlewares/authUserMiddleware.js";
import { listModels } from "../controllers/modelController.js";

const modelRouter = express.Router();

modelRouter.use(authUserMiddleware, requireConsent);
modelRouter.get("/", listModels);

export default modelRouter;
