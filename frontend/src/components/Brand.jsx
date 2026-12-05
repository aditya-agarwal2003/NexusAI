import React from "react";

export function BrandMark({ className = "" }) {
  return <span className={`brand-mark ${className}`} aria-hidden="true" />;
}

export function Brand() {
  return <span className="brand"><BrandMark />NexusAI</span>;
}
