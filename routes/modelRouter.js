import express from "express";
import authUserMiddleware from "../middlewares/authUserMiddleware.js";
import { listModels } from "../controllers/modelController.js";

const modelRouter = express.Router();

modelRouter.use(authUserMiddleware);
modelRouter.get("/", listModels);

export default modelRouter;
