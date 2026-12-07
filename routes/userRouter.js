import { CONSENT_PURPOSES } from "../config/privacy.js";
import { requireConsent } from "../middlewares/requireConsent.js";
import { reverseGeocode } from "../service/locationService.js";
import express from "express";

import {
  login,
  signup,
  profile,
  session,
  logout,
  deleteAccount,
  correctProfile,
  exportPersonalData,
  googleLogin,
  linkGoogle,
  setPassword,
  createAuthChallenge,
} from "../controllers/userController.js";

import authUserMiddleware, { authForDeletion, authForSession } from "../middlewares/authUserMiddleware.js";
import { authLimiter, exportLimiter, locationLimiter } from "../middlewares/rateLimiters.js";
import { googleAuthSecurity } from "../middlewares/googleAuthSecurity.js";

import { trackAccountWork } from "../service/accountWork.js";

const noStore = (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
};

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
  trackAccountWork(createAuthChallenge)
);

userRouter.post(
  "/link-google",
  authLimiter,
  googleAuthSecurity,
  authUserMiddleware,
  trackAccountWork(linkGoogle)
);

userRouter.post(
  "/set-password",
  authLimiter,
  googleAuthSecurity,
  authUserMiddleware,
  trackAccountWork(setPassword)
);

userRouter.get("/session", noStore, authForSession, session);
userRouter.get("/profile", noStore, authForDeletion, profile);
userRouter.patch("/profile", noStore, authUserMiddleware, correctProfile);
userRouter.get("/export", noStore, authUserMiddleware, exportLimiter, trackAccountWork(exportPersonalData));
userRouter.delete("/delete", noStore, authForDeletion, deleteAccount);


userRouter.post(
  "/location/reverse",
  authUserMiddleware,
  requireConsent,
  locationLimiter,
  trackAccountWork(async (req, res) => {
    res.set("Cache-Control", "no-store");

    if (req.body?.consent !== true || !req.consent.optional[CONSENT_PURPOSES.LOCATION] ||
      req.body.grant !== req.consent.optional[CONSENT_PURPOSES.LOCATION]) {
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
  })
);

export default userRouter;
