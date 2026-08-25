// Sevi brand mark. One continuous-feeling mark that fuses three ideas:
//  - a speech bubble (WhatsApp-native, "a message")
//  - a soundwave (the citizen's voice)
//  - an ear (செவி — "the one who listens")
// Stroke inherits `currentColor`, so it takes the brand blue (`text-teal`, which
// the Coinbase re-skin re-valued to blue) wherever it's placed, and inverts for
// dark/light for free. Keep it legible at 24px — it lives as a WhatsApp avatar.

export function SeviMark({
  size = 24,
  className,
  strokeWidth = 2,
}: {
  size?: number;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {/* speech bubble with a tail at the bottom-left */}
      <path d="M16 4C23.2 4 28.5 8.9 28.5 15.5C28.5 22.1 23.2 27 16 27C14.7 27 13.4 26.8 12.2 26.5L6 29.5L7.2 24.6C4.7 22.4 3.5 19.1 3.5 15.5C3.5 8.9 8.8 4 16 4Z" />
      {/* soundwave — the voice arriving */}
      <path d="M8 12.8V17.2" />
      <path d="M10.5 10.3V19.7" />
      <path d="M13 12V18" />
      {/* ear — the listener */}
      <path d="M15.5 20.5C14.3 15.8 16.7 11.5 21 11.5C24.6 11.5 27 14.4 26.2 17.6C25.7 19.8 23.7 20.2 23.4 21.9C23.2 23.2 22 24 20.7 23.6" />
      <path d="M19 18.2C18.6 16.4 19.9 15 21.6 15.4" />
    </svg>
  );
}

// Full horizontal lockup: mark + wordmark + Tamil + tagline. Used where there's
// room to introduce the brand (login, marketing). The sidebar composes the mark
// itself so it can keep its own tinted-square treatment.
export function SeviLockup({ className }: { className?: string }) {
  return (
    <span className={"flex items-center gap-3 " + (className ?? "")}>
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-tint text-teal">
        <SeviMark size={26} />
      </span>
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
