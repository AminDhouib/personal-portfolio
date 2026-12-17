import { describe, expect, it } from "vitest";
import { CONTACT_SECTION_PATH, RESUME_FILE_PATH, funnelRedirectTarget } from "../funnel-routes";

describe("funnelRedirectTarget", () => {
  it("sends /resume and /resume.pdf to the resume PDF, with or without a trailing slash", () => {
    for (const path of ["/resume", "/resume/", "/resume.pdf", "/resume.pdf/"]) {
      expect(funnelRedirectTarget(path), path).toBe(RESUME_FILE_PATH);
    }
  });

  it("sends /contact to the contact section of the home page", () => {
    for (const path of ["/contact", "/contact/"]) {
      expect(funnelRedirectTarget(path), path).toBe(CONTACT_SECTION_PATH);
    }
  });

  it("names a real PDF and a real section anchor", () => {
    expect(RESUME_FILE_PATH).toBe("/Amin_Dhouib_Resume.pdf");
    expect(CONTACT_SECTION_PATH).toBe("/#contact");
  });

  it("leaves every other path alone, including lookalikes", () => {
    for (const path of [
      "/",
      "/resumes",
      "/resume/old",
      "/resume.pdf.bak",
      "/Amin_Dhouib_Resume.pdf",
      "/contacts",
      "/contact/us",
      "/blog/resume",
      "/work/contact",
    ]) {
      expect(funnelRedirectTarget(path), path).toBeNull();
    }
  });
});
