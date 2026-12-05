import express from "express";

import {
  login,
  signup,
  profile,
  logout,
  deleteAccount,
  googleLogin,
  linkGoogle,
  setPassword,
  createAuthChallenge,
} from "../controllers/userController.js";

import authUserMiddleware from "../middlewares/authUserMiddleware.js";
import { authLimiter } from "../middlewares/rateLimiters.js";
import { googleAuthSecurity } from "../middlewares/googleAuthSecurity.js";

const userRouter = express.Router();

userRouter.post("/login", authLimiter, login);
userRouter.post("/logout", logout);
userRouter.post("/signup", authLimiter, signup);

userRouter.post(
  "/google",
  authLimiter,
  googleAuthSecurity,
  googleLogin
);

userRouter.post(
  "/auth-challenge",
  authLimiter,
  googleAuthSecurity,
  authUserMiddleware,
  createAuthChallenge
);

userRouter.post(
  "/link-google",
  authLimiter,
  googleAuthSecurity,
  authUserMiddleware,
  linkGoogle
);

userRouter.post(
  "/set-password",
  authLimiter,
  googleAuthSecurity,
  authUserMiddleware,
  setPassword
);

userRouter.get("/profile", authUserMiddleware, profile);
userRouter.delete("/delete", authUserMiddleware, deleteAccount);

export default userRouter;
