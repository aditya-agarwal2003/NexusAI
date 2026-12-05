import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MarkdownRenderer } from "../components/MarkdownRenderer";

describe("MarkdownRenderer", () => {
  it("renders markdown headings, lists, tables, and code blocks with copy button", () => {
    const md = `
# Title
- Item one
- Item two

| Col A | Col B |
| --- | --- |
| 1 | 2 |

\`\`\`js
const x = 42;
\`\`\`
`;
    render(<MarkdownRenderer content={md} />);
    expect(screen.getByText("Title")).toBeInTheDocument();
    expect(screen.getByText("Item one")).toBeInTheDocument();
    expect(screen.getByText("Col A")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /copy code/i })).toBeInTheDocument();
  });

  it("does not execute or render raw HTML script/img tags (XSS safety)", () => {
    const malicious = `Hello <script>window.__xss=true</script><img src="x" onerror="window.__xss=true" />`;
    const { container } = render(<MarkdownRenderer content={malicious} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(window.__xss).toBeUndefined();
  });
});
