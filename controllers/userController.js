import User from "../model/userSchema.js";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { signupSchema, loginSchema } from "../validators/userValidators.js";
import Chat from "../model/chatSchema.js";
import Message from "../model/messageSchema.js";
import Comparison from "../model/comparisonSchema.js";
import { getCookieOptions, getClearCookieOptions } from "../utils/cookies.js";
import { resetUsageIfNeeded } from "../utils/userUsage.js";
import { AppError } from "../utils/errors.js";

const createToken = (id, email) => {
  if (!process.env.JWT_SECRET) {
    throw new AppError("Authentication service misconfigured", 500, "AUTH_MISCONFIGURED");
  }

  return jwt.sign({ id, email }, process.env.JWT_SECRET, { expiresIn: "1h" });
};

const formatUser = (user) => ({
  id: user._id,
  name: user.name,
  age: user.age,
  email: user.email,
  usage: user.usage,
  createdAt: user.createdAt,
});

export const signup = async (req, res, next) => {
  try {
    const result = signupSchema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        message: result.error.issues[0].message,
        code: "VALIDATION_ERROR",
      });
    }

    const { name, age, email, password } = result.data;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({
        message: "Email ID already exists",
        code: "EMAIL_EXISTS",
      });
    }

    const hashPassword = await bcrypt.hash(password, 12);

    const userCreated = await User.create({
      name,
      age,
      email,
      password: hashPassword,
    });

    const token = createToken(userCreated._id, email);
    res.cookie("token", token, getCookieOptions());

    const safeUser = formatUser(userCreated);

    return res.status(201).json({
      message: "User created successfully",
      user: safeUser,
      name: safeUser.name,
      age: safeUser.age,
      email: safeUser.email,
      usage: safeUser.usage,
    });
  } catch (err) {
    return next(err);
  }
};

export const login = async (req, res, next) => {
  try {
    const result = loginSchema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        message: result.error.issues[0].message,
        code: "VALIDATION_ERROR",
      });
    }

    const { email, password } = result.data;

    const existingUser = await User.findOne({ email });
    if (!existingUser) {
      return res.status(401).json({
        message: "Invalid credentials",
        code: "INVALID_CREDENTIALS",
      });
    }

    const isMatch = await bcrypt.compare(password, existingUser.password);
    if (!isMatch) {
      return res.status(401).json({
        message: "Invalid credentials",
        code: "INVALID_CREDENTIALS",
      });
    }

    const freshUser = await resetUsageIfNeeded(existingUser);
    const token = createToken(existingUser._id, email);
    res.cookie("token", token, getCookieOptions());

    const safeUser = formatUser(freshUser || existingUser);

    return res.status(200).json({
      message: "User logged in successfully",
      user: safeUser,
      name: safeUser.name,
      age: safeUser.age,
      email: safeUser.email,
      usage: safeUser.usage,
    });
  } catch (err) {
    return next(err);
  }
};

export const logout = async (req, res) => {
  res.clearCookie("token", getClearCookieOptions());

  return res.status(200).json({
    message: "User logged out successfully",
  });
};

export const profile = async (req, res, next) => {
  try {
    const freshUser = await resetUsageIfNeeded(req.user);
    const safeUser = formatUser(freshUser || req.user);

    return res.status(200).json({
      ...safeUser,
      user: safeUser,
    });
  } catch (err) {
    return next(err);
  }
};

export const deleteAccount = async (req, res, next) => {
  try {
    const userId = req.user._id;

    await Promise.all([
      Message.deleteMany({ userId }),
      Chat.deleteMany({ userId }),
      Comparison.deleteMany({ userId }),
      User.deleteOne({ _id: userId }),
    ]);

    res.clearCookie("token", getClearCookieOptions());

    return res.status(200).json({
      message: "Account deleted successfully",
    });
  } catch (err) {
    return next(err);
  }
};
