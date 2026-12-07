import { randomBytes, createHash } from "node:crypto";
import AuthChallenge from "../model/authChallengeSchema.js";
import { OAuth2Client } from "google-auth-library";
import User from "../model/userSchema.js";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { signupSchema, loginSchema, linkGoogleSchema, setPasswordSchema } from "../validators/userValidators.js";
import { z } from "zod";
import { deleteAccountData, exportAccountData } from "../service/accountDataService.js";
import { getCookieOptions, getClearCookieOptions } from "../utils/cookies.js";
import { resetUsageIfNeeded } from "../utils/userUsage.js";
import { AppError } from "../utils/errors.js";

const googleClient = new OAuth2Client();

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
  authProvider: user.authProvider || "local",
  hasPassword: user.authProvider !== "google",
  googleConnected: Boolean(user.googleId),
  emailVerified: Boolean(user.emailVerified),
  deletionPending: Boolean(user.deletionRequestedAt),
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
    if (!existingUser || !existingUser.password) {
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

export const session = async (req, res, next) => {
  try {
    const freshUser = await resetUsageIfNeeded(req.user);
    return res.status(200).json({
      authenticated: true,
      user: formatUser(freshUser || req.user),
    });
  } catch (err) {
    return next(err);
  }
};

const profileCorrection = z.object({
  name: z.string().trim().min(3).max(100).regex(/^[^\p{C}]+$/u),
}).strict();

export const correctProfile = async (req, res) => {
  const input = profileCorrection.safeParse(req.body);
  if (!input.success) throw new AppError("Enter a display name of 3 to 100 characters. Only the display name is editable here.", 400, "INVALID_PROFILE");

  const user = await User.findOneAndUpdate(
    { _id: req.user._id, deletionRequestedAt: { $exists: false } },
    { $set: { name: input.data.name } },
    { returnDocument: "after", runValidators: true }
  ).select("-password -consent.history");

  if (!user) throw new AppError("Account deletion is in progress.", 409, "ACCOUNT_DELETION_PENDING");
  res.set("Cache-Control", "no-store").json({ user: formatUser(user) });
};

export const exportPersonalData = async (req, res) => {
  const json = await exportAccountData(req.user._id);
  res.attachment("nexusai-personal-data.json").type("application/json").send(json);
};

export const deleteAccount = async (req, res) => {
  if (!req.is("application/json") || req.body?.confirmation !== "DELETE") {
    throw new AppError("Type DELETE to confirm permanent account deletion.", 400, "DELETE_CONFIRMATION_REQUIRED");
  }
  const age = Math.floor(Date.now() / 1000) - req.authenticatedAt;
  if (!Number.isFinite(age) || age < 0 || age > 5 * 60) {
    throw new AppError("Sign in again to confirm your identity before deleting your account.", 403, "RECENT_AUTH_REQUIRED");
  }

  try {
    await deleteAccountData(req.user._id);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("Account deletion could not be completed. Please retry deletion.", 503, "ACCOUNT_DELETION_INCOMPLETE");
  }
  res.clearCookie("token", getClearCookieOptions());
  res.status(200).json({ message: "Account deleted successfully" });
};

export const googleLogin = async (req, res, next) => {
  try {
    const { credential } = req.body || {};

    if (
      typeof credential !== "string" ||
      !credential ||
      credential.length > 10000
    ) {
      return res.status(400).json({
        message: "Invalid Google credential",
        code: "INVALID_GOOGLE_CREDENTIAL",
      });
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;

    if (!clientId || !process.env.JWT_SECRET) {
      return res.status(500).json({
        message: "Google authentication is not configured",
        code: "GOOGLE_AUTH_MISCONFIGURED",
      });
    }

    let payload;

    try {
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: clientId,
      });

      payload = ticket.getPayload();
    } catch {
      return res.status(401).json({
        message: "Google authentication failed",
        code: "INVALID_GOOGLE_TOKEN",
      });
    }

    if (
      !payload ||
      !payload.sub ||
      !payload.email ||
      payload.email_verified !== true
    ) {
      return res.status(401).json({
        message: "Google identity could not be verified",
        code: "GOOGLE_IDENTITY_UNVERIFIED",
      });
    }

    const googleId = payload.sub;
    const email = payload.email.trim().toLowerCase();
    const name =
      typeof payload.name === "string"
        ? payload.name.trim().slice(0, 100) || "NexusAI User"
        : "NexusAI User";

    let user = await User.findOne({ googleId });
    let isNewUser = false;

    if (!user) {
      const existingUser = await User.findOne({ email });

      if (existingUser) {
        return res.status(409).json({
          message:
            "Please sign in using your existing authentication method. To enable Google login, go to Settings > Account Security and connect your Google account.",
          code: "ACCOUNT_LINK_REQUIRED",
        });
      }

      user = await User.create({
        name,
        email,
        googleId,
        authProvider: "google",
        emailVerified: true,
      });

      isNewUser = true;
    }

    const freshUser = await resetUsageIfNeeded(user);

    const token = createToken(user._id, user.email);

    res.cookie("token", token, getCookieOptions());

    const safeUser = formatUser(freshUser || user);

    return res.status(isNewUser ? 201 : 200).json({
      message: isNewUser
        ? "Google account created successfully"
        : "Google login successful",
      isNewUser,
      user: safeUser,
      name: safeUser.name,
      age: safeUser.age,
      email: safeUser.email,
      usage: safeUser.usage,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        message: "Account already exists. Please try signing in again.",
        code: "ACCOUNT_EXISTS",
      });
    }

    return next(err);
  }
};

export const linkGoogle = async (req, res, next) => {
  try {
    const result = linkGoogleSchema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        message: "Invalid authentication details",
        code: "VALIDATION_ERROR",
      });
    }

    const { credential, password } = result.data;

    const user = await User.findById(req.user._id);

    if (!user || !user.password) {
      return res.status(403).json({
        message: "Password authentication required",
        code: "PASSWORD_REQUIRED",
      });
    }

    if (user.googleId) {
      return res.status(409).json({
        message: "Google account already connected",
        code: "GOOGLE_ALREADY_LINKED",
      });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.password
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Incorrect password",
        code: "INVALID_CREDENTIALS",
      });
    }

    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        message: "Google authentication unavailable",
        code: "GOOGLE_AUTH_MISCONFIGURED",
      });
    }

    let payload;

    try {
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });

      payload = ticket.getPayload();
    } catch {
      return res.status(401).json({
        message: "Google verification failed",
        code: "INVALID_GOOGLE_TOKEN",
      });
    }

    if (
      !payload?.sub ||
      !payload.email ||
      payload.email_verified !== true ||
      payload.email.trim().toLowerCase() !==
        user.email.trim().toLowerCase()
    ) {
      return res.status(403).json({
        message: "Please use a verified Google account with the same email",
        code: "GOOGLE_EMAIL_MISMATCH",
      });
    }

    const validChallenge = await consumeAuthChallenge({
      userId: user._id,
      nonce: payload.nonce,
      purpose: "link-google",
    });

    if (!validChallenge) {
      return res.status(403).json({
        message: "Verification expired. Please try again.",
        code: "INVALID_AUTH_CHALLENGE",
      });
    }

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        password: user.password,
        googleId: { $exists: false },
      },
      {
        $set: {
          googleId: payload.sub,
          authProvider: "both",
          emailVerified: true,
        },
      },
      { returnDocument: "after", runValidators: true }
    );

    if (!updatedUser) {
      return res.status(409).json({
        message: "Account state changed. Please try again.",
        code: "ACCOUNT_LINK_CONFLICT",
      });
    }

    return res.status(200).json({
      message: "Google account connected successfully",
      user: formatUser(updatedUser),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        message: "Google account is already connected",
        code: "GOOGLE_ACCOUNT_EXISTS",
      });
    }

    return next(err);
  }
};


const hashAuthNonce = (nonce) =>
  createHash("sha256").update(nonce).digest("hex");

export const createAuthChallenge = async (req, res, next) => {
  try {
    const purpose = req.body?.purpose;

    if (!["set-password", "link-google"].includes(purpose)) {
      return res.status(400).json({
        message: "Invalid authentication challenge purpose",
        code: "INVALID_CHALLENGE_PURPOSE",
      });
    }

    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(401).json({
        message: "Account not found",
        code: "UNAUTHORIZED",
      });
    }

    if (
      purpose === "set-password" &&
      (!user.googleId || user.password)
    ) {
      return res.status(409).json({
        message: "Password setup is not available",
        code: "PASSWORD_SETUP_UNAVAILABLE",
      });
    }

    if (
      purpose === "link-google" &&
      (!user.password || user.googleId)
    ) {
      return res.status(409).json({
        message: "Google linking is not available",
        code: "GOOGLE_LINK_UNAVAILABLE",
      });
    }

    const nonce = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await AuthChallenge.create({
      userId: user._id,
      nonceHash: hashAuthNonce(nonce),
      purpose,
      expiresAt,
    });

    res.set("Cache-Control", "no-store");

    return res.status(201).json({
      nonce,
      expiresAt,
    });
  } catch (err) {
    return next(err);
  }
};


const consumeAuthChallenge = async ({
  userId,
  nonce,
  purpose,
}) => {
  if (
    typeof nonce !== "string" ||
    !/^[a-f0-9]{64}$/.test(nonce)
  ) {
    return false;
  }

  const challenge = await AuthChallenge.findOneAndDelete({
    userId,
    nonceHash: hashAuthNonce(nonce),
    purpose,
    expiresAt: { $gt: new Date() },
  });

  return Boolean(challenge);
};


export const setPassword = async (req, res, next) => {
  try {
    const result = setPasswordSchema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        message: result.error.issues[0].message,
        code: "VALIDATION_ERROR",
      });
    }

    const { credential, password } = result.data;

    const user = await User.findById(req.user._id);

    if (!user || !user.googleId) {
      return res.status(403).json({
        message: "Google authentication required",
        code: "GOOGLE_REQUIRED",
      });
    }

    if (user.password) {
      return res.status(409).json({
        message: "Password is already configured",
        code: "PASSWORD_EXISTS",
      });
    }

    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        message: "Google authentication unavailable",
        code: "GOOGLE_AUTH_MISCONFIGURED",
      });
    }

    let payload;

    try {
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });

      payload = ticket.getPayload();
    } catch {
      return res.status(401).json({
        message: "Google verification failed",
        code: "INVALID_GOOGLE_TOKEN",
      });
    }

    if (
      !payload ||
      payload.sub !== user.googleId ||
      payload.email_verified !== true ||
      typeof payload.email !== "string" ||
      payload.email.trim().toLowerCase() !==
        user.email.trim().toLowerCase()
    ) {
      return res.status(403).json({
        message: "Google account verification failed",
        code: "GOOGLE_IDENTITY_MISMATCH",
      });
    }

    const validChallenge = await consumeAuthChallenge({
      userId: user._id,
      nonce: payload.nonce,
      purpose: "set-password",
    });

    if (!validChallenge) {
      return res.status(403).json({
        message: "Verification expired. Please try again.",
        code: "INVALID_AUTH_CHALLENGE",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        googleId: user.googleId,
        password: { $exists: false },
      },
      {
        $set: {
          password: hashedPassword,
          authProvider: "both",
        },
      },
      {
        returnDocument: "after",
        runValidators: true,
      }
    );

    if (!updatedUser) {
      return res.status(409).json({
        message: "Account state changed. Please try again.",
        code: "ACCOUNT_UPDATE_CONFLICT",
      });
    }

    return res.status(200).json({
      message: "Password configured successfully",
      user: formatUser(updatedUser),
    });
  } catch (err) {
    return next(err);
  }
};
