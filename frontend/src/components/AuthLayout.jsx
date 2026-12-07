import { PolicyLinks } from "./PolicyLinks";
import React from "react";
import { Moon, Sun } from "lucide-react";
import { Brand } from "./Brand";
import { useUIStore } from "../store/useUIStore";

// Project a stack of twisting loops onto the page, like the lines of an engraving.
function memoryContour(layer) {
  const height = layer / 85;
  const twist = height * Math.PI * 0.83;
  const radius = 112 + 17 * Math.cos(height * Math.PI * 2);
  const points = Array.from({ length: 121 }, (_, index) => {
    const angle = index * Math.PI / 60;
    const x = radius * Math.sign(Math.cos(angle)) * Math.abs(Math.cos(angle)) ** 0.65;
    const y = radius * Math.sign(Math.sin(angle)) * Math.abs(Math.sin(angle)) ** 0.65;
    const px = 254 + x * Math.cos(twist) - y * Math.sin(twist) + 25 * Math.sin(height * Math.PI * 2);
    const py = 292 - 196 * height + (x * Math.sin(twist) + y * Math.cos(twist)) * 0.39;
    return `${index ? "L" : "M"}${px.toFixed(2)} ${py.toFixed(2)}`;
  });
  return points.join(" ") + "Z";
}

const contours = Array.from({ length: 86 }, (_, i) => memoryContour(i));

export function AuthLayout({ title, description, children }) {
  const theme = useUIStore((s) => s.theme);
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  const themeLabel = `Switch to ${theme === "dark" ? "light" : "dark"} mode`;

  return (
    <div className="auth-shell">
      <header className="auth-masthead">
        <Brand />
        <button type="button" className="theme-control" onClick={toggleTheme} aria-label={themeLabel} title={themeLabel}>
          {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </header>
      <main className="auth-spread">
        <section className="auth-form-pane">
          <div className="auth-form">
            <h1 className="display-heading">{title}</h1>
            <p className="auth-description">{description}</p>
            <PolicyLinks className="mb-5" />
            {children}
          </div>
        </section>
        <figure className="memory-print">
          <svg className="memory-engraving" viewBox="0 0 510 390" aria-hidden="true">
            <path d="M254 22v343 M45 194h420" stroke="#668575" strokeDasharray="2 7" fill="none" />
            {contours.map((d, i) => <path key={i} d={d} fill="#193e32" stroke="#c4ddad" strokeWidth="1.05" />)}
            <use href="/nexus-mark.svg#mark" transform="matrix(1.6 -.36 .85 .61 215 90)" fill="#bad2a5" />
          </svg>
          <figcaption>
            <h2>Conversation memory</h2>
            <p>NexusAI keeps recent messages and a running summary of earlier turns in context.</p>
          </figcaption>
        </figure>
      </main>
    </div>
  );
}
