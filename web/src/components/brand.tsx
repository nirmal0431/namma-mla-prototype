// Sevi brand mark — the owner-designed infinity/loop with a solid dot, an
// endless "listening" loop. Shipped as a static asset (`/sevi-logo.png`, the
// owner's art rasterised to a transparent 512px PNG — ~31 KB, vs the 528 KB
// raster-in-SVG source) and referenced by <img>, so its weight stays out of the
// JS bundle. Blue-on-transparent, so it's designed to sit on a light/white tile
// in BOTH themes — the tile below gives it one.

export function SeviMark({
  size = 24,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static brand SVG, no next/image optimization wanted
    <img
      src="/sevi-logo.png"
      alt=""
      aria-hidden
      width={size}
      className={className}
      style={{ height: "auto" }}
    />
  );
}

// White app-icon tile that holds the mark so its blue always sits on light
// ground, in both themes. Shared by the sidebar and the login lockup.
export function SeviTile({
  size = 40,
  mark = 28,
  className,
}: {
  size?: number;
  mark?: number;
  className?: string;
}) {
  return (
    <span
      className={
        "flex items-center justify-center rounded-xl border border-border bg-white " +
        (className ?? "")
      }
      style={{ width: size, height: size }}
    >
      <SeviMark size={mark} />
    </span>
  );
}

// Full horizontal lockup: tile + wordmark + Tamil + tagline. Used where there's
// room to introduce the brand (login, marketing).
export function SeviLockup({ className }: { className?: string }) {
  return (
    <span className={"flex items-center gap-3 " + (className ?? "")}>
      <SeviTile size={44} mark={32} />
      <span className="leading-tight">
        <span className="flex items-baseline gap-2">
          <span className="font-display text-xl font-semibold text-foreground">
            Sevi
          </span>
          <span className="font-tamil text-sm text-muted">செவி</span>
        </span>
        <span className="block text-[12px] text-muted">the AI that listens</span>
      </span>
    </span>
  );
}
