// Monochrome category glyphs — one visual family, 16px, stroke=currentColor so
// they inherit the surrounding text colour (muted in cards, teal when active).
// Purely a scanning aid for staff triage; never sent to a citizen. Keep them
// neutral line icons — no fills, no colour of their own (see CONTEXT.md: the
// palette stays teal+gold, nothing an opponent can read as a party signal).

type Props = { category: string; className?: string };

const PATHS: Record<string, React.ReactNode> = {
  // droplet
  water: <path d="M8 1.8s4.2 4.3 4.2 7.3A4.2 4.2 0 0 1 8 13.3 4.2 4.2 0 0 1 3.8 9.1C3.8 6.1 8 1.8 8 1.8Z" />,
  // bolt
  electricity: <path d="M8.8 1.5 3.5 9h3.3l-1 5.5L12 6.6H8.4l.4-5.1Z" />,
  // road narrowing to a vanishing point, dashed centre line
  roads: (
    <>
      <path d="M5.5 14 3 2h10l-2.5 12" />
      <path d="M8 3.2v1.6M8 7v1.6M8 10.8v1.6" strokeDasharray="0.2 0" />
    </>
  ),
  // waves
  drainage: <path d="M2 5.5c1.2 0 1.2 1.2 2.4 1.2S5.6 5.5 6.8 5.5 8 6.7 9.2 6.7s1.2-1.2 2.4-1.2S12.8 6.7 14 6.7M2 10c1.2 0 1.2 1.2 2.4 1.2S5.6 10 6.8 10 8 11.2 9.2 11.2 10.4 10 11.6 10 12.8 11.2 14 11.2" />,
  // box / sack
  ration: <path d="M2.5 5 8 2.3 13.5 5v6L8 13.7 2.5 11V5Zm0 0L8 7.7m0 0 5.5-2.7M8 7.7v6" />,
  // heart (welfare)
  pension: <path d="M8 13.2S2.6 9.9 2.6 6.3A2.6 2.6 0 0 1 8 5.1a2.6 2.6 0 0 1 5.4 1.2c0 3.6-5.4 6.9-5.4 6.9Z" />,
  // document
  certificates: (
    <>
      <path d="M4 2h5l3 3v9H4V2Z" />
      <path d="M9 2v3h3M6 8.5h4M6 11h4" />
    </>
  ),
  // ellipsis (other)
  other: <path d="M4.5 8h.01M8 8h.01M11.5 8h.01" strokeWidth={2} strokeLinecap="round" />,
};

export function CategoryIcon({ category, className }: Props) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {PATHS[category] ?? PATHS.other}
    </svg>
  );
}
