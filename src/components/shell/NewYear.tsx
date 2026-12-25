const GOLD = '#ffd76a';
const COLORS = [GOLD, '#ff8fc7', '#7fe3ff', '#c9a6ff', '#fff1c4'];

/** Everything here uses fixed numbers (no Math.random), so the sky looks the same on every render. */
const STARS = Array.from({ length: 70 }, (_, i) => ({
  left: `${(i * 61 + 7) % 100}%`,
  top: `${(i * 37 + 3) % 100}%`,
  size: 1.5 + ((i * 5) % 4) * 0.6,
  duration: 2.8 + ((i * 7) % 9) * 0.5,
  delay: -((i * 1.7) % 7),
}));

/** Delays are spaced so one is opening as the page loads and the rest follow in turn. `front` bursts go off over the page, small and faint; the rest are behind the cards. */
const BURSTS = [
  { left: '71%', top: '17%', size: 300, duration: 7, delay: -1.5, color: 0 },
  { left: '44%', top: '11%', size: 210, duration: 8.5, delay: -7.6, color: 1 },
  { left: '90%', top: '34%', size: 250, duration: 9, delay: -6.1, color: 2 },
  { left: '28%', top: '30%', size: 230, duration: 10, delay: -4.5, color: 3 },
  { left: '74%', top: '90%', size: 240, duration: 9.5, delay: -0.3, color: 4 },
  { left: '93%', top: '16%', size: 170, duration: 11, delay: -8.2, color: 1, front: true },
  { left: '26%', top: '72%', size: 150, duration: 13, delay: -4.4, color: 2, front: true },
  { left: '84%', top: '66%', size: 190, duration: 12, delay: -10.5, color: 0, front: true },
];

const BALLOONS = [
  { left: '3%', size: 34, duration: 27, delay: -4, sway: 26, color: '#ffd76a' },
  { left: '23%', size: 26, duration: 33, delay: -21, sway: -22, color: '#ff8fc7' },
  { left: '41%', size: 30, duration: 30, delay: -12, sway: 30, color: '#7fe3ff' },
  { left: '60%', size: 24, duration: 36, delay: -29, sway: -26, color: '#ffd76a' },
  { left: '78%', size: 32, duration: 29, delay: -8, sway: 20, color: '#c9a6ff' },
  { left: '94%', size: 36, duration: 31, delay: -17, sway: -30, color: '#ff8fc7' },
];

/** Rays of dots in three rings, every second ray shorter, tipped with sparks: a chrysanthemum shell. */
const RAYS = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2;
  const r = i % 2 ? 36 : 47;
  const at = (d: number) => [50 + Math.cos(a) * d, 50 + Math.sin(a) * d].map((n) => n.toFixed(1));
  return { from: at(r * 0.38), to: at(r * 0.86), tip: at(r) };
});

function Burst({ b }: { b: (typeof BURSTS)[number] }) {
  const main = COLORS[b.color];
  const alt = COLORS[(b.color + 4) % COLORS.length];
  return (
    <div
      className="ny-burst"
      style={
        {
          left: b.left,
          top: b.top,
          '--s': `${b.size}px`,
          '--d': `${b.duration}s`,
          '--dl': `${b.delay}s`,
          '--c': main,
        } as React.CSSProperties
      }
    >
      <span className="ny-rocket" />
      <svg className="ny-bloom" viewBox="0 0 100 100">
        {RAYS.map((r, i) => (
          <g key={i}>
            <path
              d={`M${r.from.join(' ')}L${r.to.join(' ')}`}
              stroke={i % 2 ? alt : main}
              strokeWidth="0.9"
              strokeLinecap="round"
              strokeDasharray={i % 2 ? '0.1 2.6' : undefined}
              opacity={i % 2 ? 1 : 0.7}
            />
            <circle cx={r.tip[0]} cy={r.tip[1]} r={i % 2 ? 0.9 : 1.3} fill={i % 2 ? main : alt} />
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * The New Year theme's sky: twinkling stars and fireworks behind the page, with balloons and a few small,
 * faint fireworks drifting in front of it. Reduced-motion visitors get the stars only, holding still.
 */
export function NewYearSky() {
  return (
    <>
      <div className="ny-sky ny-back" aria-hidden="true">
        {STARS.map((s, i) => (
          <span
            key={i}
            className="ny-star"
            style={{
              left: s.left,
              top: s.top,
              width: s.size,
              height: s.size,
              animationDuration: `${s.duration}s`,
              animationDelay: `${s.delay}s`,
            }}
          />
        ))}
        {BURSTS.filter((b) => !b.front).map((b) => (
          <Burst key={b.left} b={b} />
        ))}
      </div>
      <div className="ny-sky ny-front" aria-hidden="true">
        {BURSTS.filter((b) => b.front).map((b) => (
          <Burst key={b.left} b={b} />
        ))}
        {BALLOONS.map((b) => (
          <svg
            key={b.left}
            className="ny-balloon"
            viewBox="0 0 30 74"
            fill="none"
            style={
              {
                left: b.left,
                width: b.size,
                '--d': `${b.duration}s`,
                '--dl': `${b.delay}s`,
                '--x': `${b.sway}px`,
              } as React.CSSProperties
            }
          >
            <path d="M15 38c-5 9 5 14 0 22-2 4-1 8 1 12" stroke="#e8e6ff" strokeOpacity=".55" strokeWidth="1" />
            <path d="M15 1C6.5 1 1.5 7.5 1.5 15.5 1.5 25 9 34 15 35.5 21 34 28.5 25 28.5 15.5 28.5 7.5 23.5 1 15 1z" fill={b.color} />
            <path d="m15 35-3 4h6z" fill={b.color} />
            <path d="M7 15c0-4.5 2-7.5 5-9" stroke="#fff" strokeOpacity=".75" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        ))}
      </div>
    </>
  );
}

/** Pennants strung across the top of the page, with the new year spelled out on four of them. */
export function Bunting() {
  // December counts up to next year; January is already in it.
  const now = new Date();
  const year = String(now.getFullYear() + (now.getMonth() === 11 ? 1 : 0));
  return (
    <div className="ny-bunting" aria-hidden="true">
      {Array.from({ length: 36 }, (_, i) => (
        <span key={i} className="ny-pennant">
          {year[i - 1] ?? '★'}
        </span>
      ))}
    </div>
  );
}

/** A golden party hat tipped over the corner of the logo, glinting. */
export function NewYearHat({ size = 18 }: { size?: number }) {
  const s = size * 1.15;
  const spark = 'M0-3 .7-.7 3 0 .7.7 0 3-.7.7-3 0-.7-.7z';
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="pointer-events-none absolute overflow-visible"
      style={{ left: -s * 0.36, top: -s * 0.72, transform: 'rotate(-20deg)' }}
    >
      <path d="M12 3 3.5 20.500h17z" fill="#ffcf4d" />
      <path d="M12 3l1.5 17.500h7z" fill="#d99a1c" />
      <path d="M9.6 8l5.2 1.600M7.3 12.700l9.7 2.700M5 17.500l8 2.5" stroke="#fff6d2" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M2.5 20.800q9.5 3.2 19 0" stroke="#fff1c4" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <path d="M12-1.500l1.2 2.7 2.9-.4-1.7 2.4 1.7 2.4-2.9-.4L12 7.900l-1.2-2.7-2.9.4 1.7-2.400L7.9.8l2.9.4z" fill="#fff1c4" />
      <g fill="#fff">
        <g transform="translate(20.5 7)"><path className="ny-glint" d={spark} /></g>
        <g transform="translate(3.5 9.5) scale(.8)"><path className="ny-glint" style={{ animationDelay: '-.8s' }} d={spark} /></g>
        <g transform="translate(12.5 14.5) scale(.75)"><path className="ny-glint" style={{ animationDelay: '-1.500s' }} d={spark} /></g>
      </g>
    </svg>
  );
}

/** One four-pointed gold star for the hero rule. */
export function FallingStar({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill={GOLD} aria-hidden="true" className={className} style={style}>
      <path d="M12 0l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" />
    </svg>
  );
}
