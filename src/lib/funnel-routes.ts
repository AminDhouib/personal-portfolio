/**
 * Short URLs a recruiter or founder is likely to type or guess after reading an application:
 * `/resume`, `/resume.pdf` and `/contact`. They used to answer 404. `/resume` and `/resume.pdf`
 * go to the resume PDF in `public/`; `/contact` goes to the contact section of the home page.
 * src/proxy.ts applies them, next to the removed-game redirect, as a temporary redirect (307):
 * the PDF's file name or the section anchor may change, and a cached permanent hop would outlive
 * that.
 */
const RESUME_PATH = /^\/resume(?:\.pdf)?\/?$/u;
const CONTACT_PATH = /^\/contact\/?$/u;

/** The resume PDF served from public/. The hero's Resume button links straight to it. */
export const RESUME_FILE_PATH = "/Amin_Dhouib_Resume.pdf";

/** The contact section of the home page. */
export const CONTACT_SECTION_PATH = "/#contact";

/**
 * The redirect target for a funnel short URL, or null for any other path. Matches the exact
 * path, with or without a trailing slash (`/resumes` and `/contact/us` are not matches).
 */
export function funnelRedirectTarget(pathname: string): string | null {
  if (RESUME_PATH.test(pathname)) return RESUME_FILE_PATH;
  if (CONTACT_PATH.test(pathname)) return CONTACT_SECTION_PATH;
  return null;
}
