"use client";

import * as React from "react";

import { GlobeIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { vpnCountryByCode, vpnCountryFromName } from "@/lib/vpn-country";

// Flags are drawn, not emoji: Windows has no flag glyphs, so an emoji renders as two
// letter boxes there. Each flag is a few rectangles and one optional mark — enough to
// recognise at 20px, and no network request.

type Mark = "canton" | "cross" | "nordic" | "disc" | "star" | "crescent" | "triangle" | "diamond" | "sun" | "brunei";

type Flag =
  | { kind: "stripes"; dir: "h" | "v"; colors: string[]; mark?: Mark; markColor?: string }
  | { kind: "disc"; field: string; disc: string };

const RED = "#c8102e";
const BLUE = "#012169";
const WHITE = "#ffffff";

const FLAGS: Record<string, Flag> = {
  ae: { kind: "stripes", dir: "h", colors: ["#00732f", WHITE, "#111111"], mark: "canton", markColor: RED },
  ar: { kind: "stripes", dir: "h", colors: ["#74acdf", WHITE, "#74acdf"], mark: "sun", markColor: "#f6b40e" },
  at: { kind: "stripes", dir: "h", colors: [RED, WHITE, RED] },
  au: { kind: "stripes", dir: "h", colors: [BLUE], mark: "canton" },
  be: { kind: "stripes", dir: "v", colors: ["#111111", "#fdda24", "#ef3340"] },
  bg: { kind: "stripes", dir: "h", colors: [WHITE, "#00966e", "#d62612"] },
  bn: { kind: "stripes", dir: "h", colors: ["#f7e017"], mark: "brunei" },
  br: { kind: "stripes", dir: "h", colors: ["#009c3b"], mark: "diamond", markColor: "#ffdf00" },
  ca: { kind: "stripes", dir: "v", colors: [RED, WHITE, RED], mark: "disc", markColor: RED },
  ch: { kind: "stripes", dir: "h", colors: [RED], mark: "cross", markColor: WHITE },
  cl: { kind: "stripes", dir: "h", colors: [WHITE, RED], mark: "canton", markColor: BLUE },
  cn: { kind: "stripes", dir: "h", colors: ["#de2910"], mark: "star", markColor: "#ffde00" },
  co: { kind: "stripes", dir: "h", colors: ["#fcd116", "#fcd116", "#003893", "#ce1126"] },
  cz: { kind: "stripes", dir: "h", colors: [WHITE, "#d7141a"], mark: "triangle", markColor: BLUE },
  de: { kind: "stripes", dir: "h", colors: ["#111111", "#dd0000", "#ffce00"] },
  dk: { kind: "stripes", dir: "h", colors: [RED], mark: "nordic", markColor: WHITE },
  ee: { kind: "stripes", dir: "h", colors: ["#0072ce", "#111111", WHITE] },
  es: { kind: "stripes", dir: "h", colors: [RED, "#ffc400", "#ffc400", RED] },
  fi: { kind: "stripes", dir: "h", colors: [WHITE], mark: "nordic", markColor: "#002f6c" },
  fr: { kind: "stripes", dir: "v", colors: [BLUE, WHITE, RED] },
  gb: { kind: "stripes", dir: "h", colors: [BLUE], mark: "canton" },
  gr: {
    kind: "stripes",
    dir: "h",
    colors: ["#0d5eaf", WHITE, "#0d5eaf", WHITE, "#0d5eaf"],
    mark: "canton",
    markColor: "#0d5eaf",
  },
  hk: { kind: "stripes", dir: "h", colors: ["#de2910"], mark: "disc", markColor: WHITE },
  hr: { kind: "stripes", dir: "h", colors: [RED, WHITE, "#171796"], mark: "disc", markColor: RED },
  hu: { kind: "stripes", dir: "h", colors: ["#ce2939", WHITE, "#477050"] },
  ie: { kind: "stripes", dir: "v", colors: ["#169b62", WHITE, "#ff883e"] },
  il: {
    kind: "stripes",
    dir: "h",
    colors: [WHITE, "#0038b8", WHITE, "#0038b8", WHITE],
    mark: "star",
    markColor: "#0038b8",
  },
  in: { kind: "stripes", dir: "h", colors: ["#ff9933", WHITE, "#138808"], mark: "disc", markColor: "#000080" },
  is: { kind: "stripes", dir: "h", colors: ["#02529c"], mark: "nordic", markColor: WHITE },
  it: { kind: "stripes", dir: "v", colors: ["#009246", WHITE, "#ce2b37"] },
  jp: { kind: "disc", field: WHITE, disc: "#bc002d" },
  kr: { kind: "disc", field: WHITE, disc: "#cd2e3a" },
  lt: { kind: "stripes", dir: "h", colors: ["#fdb913", "#006a44", "#c1272d"] },
  lu: { kind: "stripes", dir: "h", colors: [RED, WHITE, "#00a1de"] },
  lv: { kind: "stripes", dir: "h", colors: ["#9e3039", WHITE, "#9e3039"] },
  mx: { kind: "stripes", dir: "v", colors: ["#006847", WHITE, RED], mark: "disc", markColor: "#8a6d3b" },
  my: {
    kind: "stripes",
    dir: "h",
    colors: [RED, WHITE, RED, WHITE, RED, WHITE, RED],
    mark: "crescent",
    markColor: "#ffcc00",
  },
  nl: { kind: "stripes", dir: "h", colors: ["#ae1c28", WHITE, "#21468b"] },
  no: { kind: "stripes", dir: "h", colors: ["#ba0c2f"], mark: "nordic", markColor: WHITE },
  nz: { kind: "stripes", dir: "h", colors: [BLUE], mark: "canton" },
  pl: { kind: "stripes", dir: "h", colors: [WHITE, "#dc143c"] },
  pt: { kind: "stripes", dir: "v", colors: ["#006600", "#006600", RED, RED, RED], mark: "disc", markColor: "#ffcc00" },
  ro: { kind: "stripes", dir: "v", colors: ["#002b7f", "#fcd116", "#ce1126"] },
  rs: { kind: "stripes", dir: "h", colors: ["#c6363c", "#0c4076", WHITE], mark: "disc", markColor: "#c6363c" },
  se: { kind: "stripes", dir: "h", colors: ["#006aa7"], mark: "nordic", markColor: "#fecc00" },
  sg: { kind: "stripes", dir: "h", colors: [RED, WHITE], mark: "crescent", markColor: WHITE },
  si: { kind: "stripes", dir: "h", colors: [WHITE, "#005da4", RED], mark: "disc", markColor: WHITE },
  sk: { kind: "stripes", dir: "h", colors: [WHITE, "#0b4ea2", "#ee1c25"], mark: "disc", markColor: WHITE },
  th: { kind: "stripes", dir: "h", colors: [RED, WHITE, "#2d2a4a", "#2d2a4a", WHITE, RED] },
  tr: { kind: "stripes", dir: "h", colors: ["#e30a17"], mark: "crescent", markColor: WHITE },
  tw: { kind: "stripes", dir: "h", colors: ["#fe0000"], mark: "canton", markColor: "#000095" },
  ua: { kind: "stripes", dir: "h", colors: ["#0057b7", "#ffd700"] },
  us: { kind: "stripes", dir: "h", colors: [RED, WHITE, RED, WHITE, RED, WHITE, RED], mark: "canton", markColor: BLUE },
  za: {
    kind: "stripes",
    dir: "h",
    colors: [RED, WHITE, "#007a4d", WHITE, "#002395"],
    mark: "triangle",
    markColor: "#de3831",
  },
};

function Mark({ mark, color }: { mark: Mark; color: string }) {
  switch (mark) {
    case "canton":
      return <rect x="0" y="0" width="9" height="7" rx="0.6" fill={color} />;
    case "cross":
      return (
        <>
          <rect x="8.5" y="3" width="3" height="8" fill={color} />
          <rect x="5.5" y="5.5" width="9" height="3" fill={color} />
        </>
      );
    case "nordic":
      return (
        <>
          <rect x="6" y="0" width="3" height="14" fill={color} />
          <rect x="0" y="5.5" width="20" height="3" fill={color} />
        </>
      );
    case "disc":
      return <circle cx="10" cy="7" r="2.6" fill={color} />;
    case "star":
      return <circle cx="5" cy="4" r="2" fill={color} />;
    case "sun":
      return <circle cx="10" cy="7" r="1.6" fill={color} />;
    case "crescent":
      return (
        <>
          <circle cx="5" cy="7" r="2.6" fill={color} />
          <circle cx="6.2" cy="7" r="2.2" fill={color === WHITE ? RED : "#e30a17"} />
        </>
      );
    case "triangle":
      return <path d="M0 0 L9 7 L0 14 Z" fill={color} />;
    case "diamond":
      return <path d="M10 1.5 L18 7 L10 12.5 L2 7 Z" fill={color} />;
    case "brunei":
      return (
        <>
          <path d="M0 14 L20 2 L20 5.5 L0 17.5 Z" fill={WHITE} />
          <path d="M0 17.5 L20 6 L20 9.5 L0 21 Z" fill="#111111" />
          <path d="M0 12.5 L20 0.5 L20 2 L0 14 Z" fill={WHITE} />
          <circle cx="10" cy="7" r="2.6" fill="#cf1126" />
        </>
      );
  }
}

function FlagSvg({ code }: { code: string }) {
  const flag = FLAGS[code];
  if (!flag) return null;
  const h = 14;
  const w = 20;
  if (flag.kind === "disc") {
    return (
      <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="presentation" aria-hidden>
        <rect width={w} height={h} fill={flag.field} />
        <circle cx={w / 2} cy={h / 2} r={3.4} fill={flag.disc} />
      </svg>
    );
  }
  const step = (flag.dir === "h" ? h : w) / flag.colors.length;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="presentation" aria-hidden>
      {flag.colors.map((color, i) => (
        <rect
          key={i}
          x={flag.dir === "v" ? i * step : 0}
          y={flag.dir === "h" ? i * step : 0}
          width={flag.dir === "v" ? step : w}
          height={flag.dir === "h" ? step : h}
          fill={color}
        />
      ))}
      {flag.mark && <Mark mark={flag.mark} color={flag.markColor ?? WHITE} />}
    </svg>
  );
}

/** CountryFlag shows the country a VPN config belongs to, read from its name (or
 *  an explicit code override), or a globe when nothing recognisable was named. */
export function CountryFlag({ name = "", code, className }: { name?: string; code?: string; className?: string }) {
  const country = React.useMemo(() => (code ? vpnCountryByCode(code) : vpnCountryFromName(name)), [name, code]);
  return (
    <span
      title={country?.name}
      aria-label={country?.name}
      role="img"
      className={cn(
        "inline-flex h-3.5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border bg-muted",
        className,
      )}
    >
      {country ? <FlagSvg code={country.code} /> : <GlobeIcon className="size-3 text-muted-foreground" />}
    </span>
  );
}
