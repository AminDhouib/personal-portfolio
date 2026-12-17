import { describe, it, expect, vi } from "vitest";
import { renderToString } from "react-dom/server";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element -- server-render stand-in for next/image
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import { Hero } from "../hero";

// The hero is the LCP. Its server HTML must already be at the final state: nothing at opacity 0
// and no entrance offset, or the paint waits for hydration plus a fade.
describe("Hero server HTML", () => {
  const html = renderToString(<Hero />);

  it("renders the text and photo columns", () => {
    expect(html).toContain("Portfolio /");
    expect(html).toContain('src="/profile.png"');
  });

  it("puts the role-and-proof line, a Resume button and an Email button in the server HTML", () => {
    expect(html).toContain("Senior full-stack engineer specializing in AI/LLM-powered products");
    expect(html).toMatch(/<a[^>]*href="\/Amin_Dhouib_Resume\.pdf"[^>]*>(?:(?!<\/a>)[\s\S])*Resume/);
    expect(html).toMatch(/<a[^>]*href="mailto:hello@amindhou\.com"[^>]*>(?:(?!<\/a>)[\s\S])*Email/);
    expect(html).toContain(">Book a Call");
  });

  it("states the client count from the one source, never a retired figure", () => {
    expect(html.replaceAll("<!-- -->", "")).toContain("60+ client engagements");
    expect(html).not.toMatch(/100\+ clients|50\+|200\+ projects|98%|Satisfied Clients/);
  });

  it("has no inline style that hides or offsets any hero element", () => {
    const styles = [...html.matchAll(/\sstyle="([^"]*)"/g)].map((m) => m[1]);
    for (const style of styles) {
      expect(style).not.toMatch(/opacity\s*:\s*0(?![.\d])/);
      expect(style).not.toMatch(/transform|translate|scale/);
    }
  });
});
