import { cn } from "@/lib/utils";

// Pixel-block wordmark. Built from glyph cells instead of an image file: it
// inherits the current text colour, stays sharp at every zoom level and needs
// no /public asset. Glyphs are 4 columns wide and 5 rows tall; lowercase r/t/x
// only fill the lower rows so "ArtHEHx" keeps its mixed case.
const GLYPHS: Record<string, readonly string[]> = {
  A: [" ██ ", "█  █", "████", "█  █", "█  █"],
  r: ["    ", "    ", "██▀ ", "█   ", "█   "],
  t: [" █  ", "███ ", " █  ", " █  ", " ▀█ "],
  H: ["█  █", "█  █", "████", "█  █", "█  █"],
  E: ["████", "█   ", "███ ", "█   ", "████"],
  x: ["    ", "    ", "█  █", " ██ ", "█  █"],
};

const WORDMARK = "ArtHEHx";

// One line per row, glyphs separated by a space, so the art reads right no
// matter how the caller scales it (font size stays the only knob).
const ART = [0, 1, 2, 3, 4].map((row) =>
  WORDMARK.split("")
    .map((c) => GLYPHS[c]?.[row] ?? "    ")
    .join(" "),
);

// Compact form for the icon-collapsed sidebar: the leading letter only.
const MARK = GLYPHS.A;

export function AsciiLogo({
  compact = false,
  className,
}: {
  readonly compact?: boolean;
  readonly className?: string;
}) {
  const lines = compact ? MARK : ART;
  return (
    <pre
      role="img"
      aria-label={compact ? "A" : WORDMARK}
      className={cn("pointer-events-none select-none font-mono leading-[1.06] whitespace-pre", className)}
    >
      {lines.join("\n")}
    </pre>
  );
}
