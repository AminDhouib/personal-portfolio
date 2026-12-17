"use client";

import { ChevronDown, ArrowRight, FileText, Mail } from "lucide-react";
import { BOOKING_URL } from "@/data/nav";
import { CLIENT_ENGAGEMENTS, profile } from "@/data/profile";
import { RESUME_FILE_PATH } from "@/lib/funnel-routes";
import { HeroPhoto } from "./hero-photo";

export function Hero() {
  const currentYear = new Date().getFullYear();

  return (
    <section id="hero" className="relative flex min-h-screen items-center overflow-hidden pt-16">
      <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
        <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-2 md:gap-10 lg:gap-12">
          {/* Left: Text content */}
          <div>
            <p className="mb-6 text-sm tracking-widest text-(--muted) uppercase">
              Portfolio / {currentYear}
            </p>

            <h1 className="mb-5 font-display" aria-label="Amin Dhouib">
              <span
                aria-hidden="true"
                className="block text-6xl leading-[0.9] font-black tracking-tighter sm:text-7xl md:text-6xl lg:text-8xl"
              >
                AMIN
              </span>
              <span
                aria-hidden="true"
                className="hero-name-suffix mt-2 block text-6xl leading-[0.9] font-extralight tracking-tighter sm:text-7xl md:text-6xl lg:text-8xl"
              >
                DHOUIB
              </span>
            </h1>

            {/* Role and proof, in the resume's own words (Summary, Founder & CEO bullet). */}
            <p className="mb-6 max-w-md text-base leading-relaxed text-(--foreground) sm:text-lg">
              Senior full-stack engineer specializing in AI/LLM-powered products. TypeScript, React,
              Next.js, Python. Ottawa, remote (Eastern Time). Founder of Devino Solutions: $1M+ in
              client project value delivered, {CLIENT_ENGAGEMENTS}+ client engagements.
            </p>

            {/* CTAs: the two a hiring manager reaches for (resume, email) sit beside Book a Call. */}
            <div className="mb-8 flex flex-wrap gap-3 sm:gap-4">
              <a
                href={RESUME_FILE_PATH}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-accent-green px-5 py-3 text-base font-semibold text-black hover:brightness-110 sm:px-6"
              >
                <FileText className="h-4 w-4" />
                Resume
              </a>
              <a
                href={`mailto:${profile.email}`}
                className="inline-flex items-center gap-2 rounded-lg border border-(--border) px-5 py-3 text-base font-medium text-(--foreground) transition-colors hover:border-(--muted) sm:px-6"
              >
                <Mail className="h-4 w-4" />
                Email
              </a>
              <a
                href={BOOKING_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-(--border) px-5 py-3 text-base font-medium text-(--foreground) transition-colors hover:border-(--muted) sm:px-6"
              >
                Book a Call
                <ArrowRight className="h-4 w-4" />
              </a>
              <a
                href="#work"
                className="inline-flex items-center gap-2 rounded-lg px-3 py-3 text-base font-medium text-(--muted) transition-colors hover:text-(--foreground)"
              >
                Explore
                <ChevronDown className="h-4 w-4" />
              </a>
            </div>

            {/* Role badges */}
            <div className="mb-6 flex flex-wrap gap-4">
              {[
                { label: "Engineer", color: "var(--color-accent-green)" },
                { label: "Founder", color: "var(--color-accent-blue)" },
                { label: "Builder", color: "var(--color-accent-purple)" },
              ].map((role) => (
                <div key={role.label} className="flex items-center gap-2">
                  <div className="h-0.5 w-6 rounded-full" style={{ backgroundColor: role.color }} />
                  <span className="text-sm font-medium text-(--muted)">{role.label}</span>
                </div>
              ))}
            </div>

            <p className="max-w-md text-lg leading-relaxed text-(--muted)">
              &ldquo;I build apps people actually use &mdash; then self-host them on my home
              server.&rdquo;
            </p>
          </div>

          {/* Right: Profile photo — order-first so it appears above text on mobile */}
          <div className="order-first flex justify-center md:order-last md:justify-end">
            <HeroPhoto />
          </div>
        </div>
      </div>
    </section>
  );
}
