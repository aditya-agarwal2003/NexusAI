import jwt from "jsonwebtoken";
import User from "../model/userSchema.js";
import { AppError } from "../utils/errors.js";

const authUserMiddleware = async (req, res, next) => {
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

    const existingUser = await User.findById(payload.id).select("-password");

    if (!existingUser) {
      return res.status(401).json({
        message: "User account no longer exists",
        code: "USER_NOT_FOUND",
      });
    }

    req.user = existingUser;
    return next();
  } catch (err) {
    return next(err);
  }
};

export default authUserMiddleware;
