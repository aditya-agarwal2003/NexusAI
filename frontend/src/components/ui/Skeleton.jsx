import React from "react";

export const Skeleton = ({ className = "" }) => (
  <div
    className={`animate-pulse rounded-md bg-slate-200 dark:bg-slate-800 ${className}`}
    aria-hidden="true"
  />
);
