import jwt from "jsonwebtoken";
import User from "../model/userSchema.js";
import { AppError } from "../utils/errors.js";

const authenticate = (allowPendingDeletion = false, sessionCheck = false) => async (req, res, next) => {
  const unauthorized = (message, code) => {
    if (sessionCheck) {
      return res.status(200).json({
        authenticated: false,
        user: null,
      });
    }
    return res.status(401).json({ message, code });
  };
  try {
    const token = req.cookies?.token;

    if (!token) {
      return unauthorized("You need to login first", "UNAUTHORIZED");
    }

    if (!process.env.JWT_SECRET) {
      throw new AppError("Authentication service misconfigured", 500, "AUTH_MISCONFIGURED");
    }

    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch (jwtErr) {
      if (jwtErr.name === "TokenExpiredError") {
        return unauthorized("Session expired. Please login again.", "TOKEN_EXPIRED");
      }
      return unauthorized("Invalid authentication token", "INVALID_TOKEN");
    }

    const existingUser = await User.findById(payload.id).select("-password -consent.history").lean();

    if (!existingUser) {
      return unauthorized("User account no longer exists", "USER_NOT_FOUND");
    }

    if (existingUser.deletionRequestedAt && !allowPendingDeletion) {
      throw new AppError("Account deletion is in progress.", 409, "ACCOUNT_DELETION_PENDING");
    }

    req.user = existingUser;
    req.authenticatedAt = payload.iat;
    return next();
  } catch (err) {
    return next(err);
  }
};

export const authForDeletion = authenticate(true);
export const authForSession = authenticate(true, true);
export default authenticate();
