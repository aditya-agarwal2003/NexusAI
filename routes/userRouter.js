import express from "express";
import { login, signup, profile, logout, deleteAccount } from "../controllers/userController.js";
import authUserMiddleware from "../middlewares/authUserMiddleware.js";
import { authLimiter } from "../middlewares/rateLimiters.js";

const userRouter = express.Router();

userRouter.post("/login", authLimiter, login);
userRouter.post("/logout", logout);
userRouter.post("/signup", authLimiter, signup);
userRouter.get("/profile", authUserMiddleware, profile);
userRouter.delete("/delete", authUserMiddleware, deleteAccount);

export default userRouter;
