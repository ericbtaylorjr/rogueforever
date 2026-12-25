import { useEffect, useState } from 'react';
import { theme as copy } from '../../content/copy';

const STILL_KEY = 'rc:snow';

function PauseIcon({ playing }: { playing: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
      {playing ? (
        <>
          <rect x="2.5" y="2" width="3" height="10" rx="1" />
          <rect x="8.5" y="2" width="3" height="10" rx="1" />
        </>
      ) : (
        <path d="M3.5 1.8v10.4c0 .5.5.8.9.5l8-5.2c.4-.3.4-.8 0-1l-8-5.2c-.4-.3-.9 0-.9.5z" />
      )}
    </svg>
  );
}

/**
 * The button that pauses a seasonal theme's moving decorations (WCAG 2.2.2: moving content that starts on
 * its own and runs longer than five seconds needs a way to stop it). It sets `decor-still` on <html>, which
 * styles/index.css turns into paused animations. The choice carries over between seasonal themes.
 */
export function MotionToggle() {
  const [still, setStill] = useState(() => {
    try {
      return localStorage.getItem(STILL_KEY) === 'off';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('decor-still', still);
    return () => document.documentElement.classList.remove('decor-still');
  }, [still]);

  const toggle = () => {
    const next = !still;
    setStill(next);
    try {
      if (next) localStorage.setItem(STILL_KEY, 'off');
      else localStorage.removeItem(STILL_KEY);
    } catch {
      /* a preference, not a requirement */
    }
  };

  const label = still ? copy.playDecor : copy.pauseDecor;
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="fixed right-[14px] bottom-[calc(14px+env(safe-area-inset-bottom,0px))] z-[48] grid size-[38px] place-items-center rounded-full border border-line text-mute transition-colors hover:border-accent hover:text-accent"
      style={{ background: 'var(--surface-pop)' }}
    >
      <PauseIcon playing={!still} />
    </button>
  );
}
