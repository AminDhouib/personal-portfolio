"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { motion, useInView, useMotionValue, useTransform, animate } from "framer-motion";
import { Star, Server } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { CLIENT_ENGAGEMENTS } from "@/data/profile";

interface CounterProps {
  target: number;
  prefix?: string;
  suffix?: string;
  label: string;
  subtitle: string;
  color: string;
  inView: boolean;
  decimals?: number;
}

function Counter({
  target,
  prefix = "",
  suffix = "",
  label,
  subtitle,
  color,
  inView,
  decimals = 0,
}: CounterProps) {
  // Start at the real figure so the server HTML (what crawlers, link previews
  // and no-JS readers get) never says "$0M+" or "0+ Clients". The client
  // resets to 0 before first paint, so visitors still see the count-up.
  const count = useMotionValue(target);
  const display = useTransform(count, (v) =>
    decimals > 0 ? v.toFixed(decimals) : Math.round(v).toString(),
  );

  useLayoutEffect(() => {
    count.set(0);
  }, [count]);

  useEffect(() => {
    if (inView) {
      const controls = animate(count, target, {
        duration: 2,
        ease: "easeOut",
      });
      return controls.stop;
    }
  }, [inView, count, target]);

  return (
    <div className="text-center">
      <div className="mb-1 font-display text-3xl font-black tracking-tight sm:text-4xl">
        {prefix}
        <motion.span>{display}</motion.span>
        {suffix}
      </div>
      <div className="mb-2 text-xs tracking-wider text-(--muted) uppercase">{label}</div>
      <div className="mx-auto mb-2 h-0.5 w-10 rounded-full" style={{ backgroundColor: color }} />
      <div className="mx-auto max-w-45 text-[11px] leading-snug text-(--muted)">{subtitle}</div>
    </div>
  );
}

export function ProofBar({ usersK }: { usersK: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-100px" });

  const metrics = [
    {
      target: 1,
      prefix: "$",
      suffix: "M+",
      label: "Project value",
      subtitle: "Delivered for clients through Devino",
      color: "var(--color-accent-green)",
    },
    {
      target: CLIENT_ENGAGEMENTS,
      suffix: "+",
      label: "Engagements",
      subtitle: "Client projects on Upwork and Contra",
      color: "var(--color-accent-blue)",
    },
    {
      target: usersK,
      suffix: "K+",
      label: "Users",
      subtitle: "Across my services",
      color: "var(--color-accent-cyan)",
    },
    {
      target: 5.0,
      suffix: "",
      label: "Rating",
      subtitle: "Avg across client reviews",
      color: "var(--color-accent-amber)",
      isStar: true,
    },
    {
      target: 99.99,
      suffix: "%",
      label: "Uptime",
      subtitle: "Across all hosted services",
      color: "var(--color-accent-green)",
      decimals: 2,
    },
  ];

  return (
    <section ref={ref} className="border-y border-(--border) py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Reveal
          className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:grid-cols-5"
          y={20}
          margin={-100}
          duration={0.6}
        >
          {metrics.map((m) => (
            <div key={m.label} className="flex flex-col items-center">
              {"isStar" in m && m.isStar ? (
                <div className="text-center">
                  <div className="mb-1 flex items-center justify-center gap-1 font-display text-3xl font-black tracking-tight sm:text-4xl">
                    5.0
                    <Star className="h-5 w-5 fill-accent-amber text-accent-amber" />
                  </div>
                  <div className="mb-2 text-xs tracking-wider text-(--muted) uppercase">
                    {m.label}
                  </div>
                  <div
                    className="mx-auto mb-2 h-0.5 w-10 rounded-full"
                    style={{ backgroundColor: m.color }}
                  />
                  <div className="mx-auto max-w-45 text-[11px] leading-snug text-(--muted)">
                    {m.subtitle}
                  </div>
                </div>
              ) : (
                <Counter
                  target={m.target}
                  prefix={m.prefix}
                  suffix={m.suffix}
                  label={m.label}
                  subtitle={m.subtitle}
                  color={m.color}
                  inView={inView}
                  decimals={"decimals" in m ? m.decimals : 0}
                />
              )}
            </div>
          ))}
        </Reveal>

        {/* Self-hosted callout */}
        <Reveal
          className="mt-12 flex flex-col items-center gap-2 text-center"
          margin={-100}
          duration={0.6}
          delay={0.4}
        >
          <div className="flex items-center gap-2 text-(--muted)">
            <Server className="h-4 w-4 shrink-0" />
            <span className="text-sm">Did you know this site runs on my home server?</span>
          </div>
          <p className="text-xs text-(--muted)">
            Docker Swarm &nbsp;/&nbsp; Tailscale &nbsp;/&nbsp; Cloudflared
          </p>
        </Reveal>
      </div>
    </section>
  );
}
