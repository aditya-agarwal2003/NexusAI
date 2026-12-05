const ONE_HOUR_MS = 60 * 60 * 1000;

export const getCookieOptions = () => {
  const isProd = process.env.NODE_ENV === "production";
  const secure =
    process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE === "true"
      : isProd;

  const sameSite = process.env.COOKIE_SAME_SITE || "lax";

  return {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
    maxAge: ONE_HOUR_MS,
  };
};

export const getClearCookieOptions = () => {
  const { httpOnly, secure, sameSite, path } = getCookieOptions();
  return {
    httpOnly,
    secure,
    sameSite,
    path,
  };
};
