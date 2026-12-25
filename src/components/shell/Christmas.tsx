/** Flakes with fixed, hand-picked numbers (no Math.random), so the snow looks the same on every render. */
const FLAKES = Array.from({ length: 56 }, (_, i) => ({
  left: `${(i * 37 + 11) % 100}%`,
  size: 3 + ((i * 5) % 7),
  opacity: 0.45 + ((i * 7) % 5) / 10,
  duration: 10 + ((i * 3) % 11),
  delay: -((i * 2.3) % 21),
  drift: `${((i % 2 ? 1 : -1) * (20 + ((i * 11) % 60))).toString()}px`,
}));

/**
 * The holiday theme's falling snow. MotionToggle.tsx pauses it and the lights. Reduced-motion visitors get
 * no snow at all (styles/index.css) and the lights hold still.
 */
export function Snowfall() {
  return (
    <div className="xmas-snow" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="xmas-flake"
          style={
            {
              '--l': f.left,
              '--s': `${f.size}px`,
              '--o': f.opacity,
              '--d': `${f.duration}s`,
              '--dl': `${f.delay}s`,
              '--x': f.drift,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** A string of lights swagged across the top of the page. */
export function Garland() {
  return (
    <div className="xmas-garland" aria-hidden="true">
      {Array.from({ length: 28 }, (_, i) => (
        <span key={i} className="xmas-bulb-unit" style={{ '--i': i } as React.CSSProperties} />
      ))}
    </div>
  );
}

/** A Santa hat tipped over the corner of the logo. */
export function SantaHat({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="pointer-events-none absolute"
      style={{ left: -size * 0.28, top: -size * 0.62, transform: 'rotate(-18deg)' }}
    >
      <path d="M3 17C4 7 11 2 19 5c-2 2-1 5 3 8l-1 4z" fill="#e0303c" />
      <rect x="1.5" y="15" width="21" height="5" rx="2.5" fill="#fff7ea" />
      <circle cx="20" cy="6" r="2.8" fill="#fff7ea" />
    </svg>
  );
}

/** One snowflake for the hero rule: six arms with a pair of barbs each. */
export function Flake({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#cfeeff"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
      style={style}
    >
      <path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7" />
      <path d="m9 4.5 3 2.5 3-2.5M9 19.5l3-2.5 3 2.5" />
    </svg>
  );
}
