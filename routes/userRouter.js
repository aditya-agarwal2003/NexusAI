import { reverseGeocode } from "../service/locationService.js";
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
import { authLimiter, locationLimiter } from "../middlewares/rateLimiters.js";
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


userRouter.post(
  "/location/reverse",
  authUserMiddleware,
  locationLimiter,
  async (req, res) => {
    res.set("Cache-Control", "no-store");

    if (req.body?.consent !== true) {
      return res.status(403).json({
        message: "Location consent is required.",
        code: "LOCATION_CONSENT_REQUIRED",
      });
    }

    const result = await reverseGeocode({
      latitude: req.body?.latitude,
      longitude: req.body?.longitude,
    });

    const statusCodes = {
      success: 200,
      invalid_coordinates: 400,
      not_configured: 503,
      provider_error: 502,
      location_unavailable: 404,
      timeout: 504,
      failed: 502,
    };

    return res.status(statusCodes[result.status] || 500)
      .json(result);
  }
);

export default userRouter;
