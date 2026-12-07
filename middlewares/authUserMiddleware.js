import jwt from "jsonwebtoken";
import User from "../model/userSchema.js";
import { AppError } from "../utils/errors.js";

const authenticate = (allowPendingDeletion = false) => async (req, res, next) => {
  try {
    const token = req.cookies?.token;

    if (!token) {
      return res.status(401).json({
        message: "You need to login first",
        code: "UNAUTHORIZED",
      });
    }

    if (!process.env.JWT_SECRET) {
      throw new AppError("Authentication service misconfigured", 500, "AUTH_MISCONFIGURED");
    }

    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch (jwtErr) {
      if (jwtErr.name === "TokenExpiredError") {
        return res.status(401).json({
          message: "Session expired. Please login again.",
          code: "TOKEN_EXPIRED",
        });
      }
      return res.status(401).json({
        message: "Invalid authentication token",
        code: "INVALID_TOKEN",
      });
    }

    const existingUser = await User.findById(payload.id).select("-password -consent.history").lean();

    if (!existingUser) {
      return res.status(401).json({
        message: "User account no longer exists",
        code: "USER_NOT_FOUND",
      });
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
export default authenticate();
