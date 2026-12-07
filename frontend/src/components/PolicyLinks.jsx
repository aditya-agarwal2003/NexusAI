import React from "react";
import { Link } from "react-router-dom";

export function PolicyLinks({ className = "" }) {
  return (
    <nav aria-label="Policy information" className={`flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium underline underline-offset-4 ${className}`}>
      <Link to="/privacy">Privacy Policy</Link>
      <Link to="/terms">Terms</Link>
    </nav>
  );
}
