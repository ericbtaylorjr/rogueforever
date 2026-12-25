import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { track } from '../lib/analytics';
import { SEASONS, currentSeason, type Season, type SeasonId } from '../lib/seasons';
import { readableOnDark, readableOnLight } from '../lib/tone';

type PlainTheme = 'light' | 'dark';
export type Theme = PlainTheme | SeasonId;

interface ThemeState {
  theme: Theme;
  toggleTheme: () => void;
  /** Where the toggle goes next. */
  next: Theme;
  /** Content colour → a version that's legible in the current theme. */
  tone: (hex: string, min?: number) => string;
}

/**
 * A choice is saved as "<theme>@<season key>@<last light or dark>". During a season it only counts if it was
 * made in that season (the key names the season and year), so each seasonal theme is everyone's default once
 * a year. Keep the format and rules in sync with src/theme-init.js.
 */
const STORE_KEY = 'rc:theme';
const PLAIN_COLOR: Record<PlainTheme, string> = { dark: '#0B0B0D', light: '#EBDEB6' };

const isPlain = (t: string | undefined): t is PlainTheme => t === 'light' || t === 'dark';
const seasonOf = (theme: Theme) => SEASONS.find((s) => s.id === theme);

/** Dev server only: `?date=2026-12-28` shows the site as if it were that day. vite.config.ts does the same for theme-init.js. */
const PREVIEW_DATE = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('date') : null;
const seasonNow = () => currentSeason(PREVIEW_DATE ? new Date(`${PREVIEW_DATE}T12:00:00`) : new Date());

const Ctx = createContext<ThemeState | null>(null);

function readStored(): string[] {
  try {
    return (localStorage.getItem(STORE_KEY) ?? '').split('@');
  } catch {
    return [];
  }
}

/** The last light or dark the visitor picked, or null. */
function storedPlain(): PlainTheme | null {
  const [theme, , plain] = readStored();
  return isPlain(theme) ? theme : isPlain(plain) ? plain : null;
}

/** What to show given what's saved and the season. The same decision as theme-init.js. */
function resolveTheme(season: Season | null): Theme {
  if (season) {
    const [theme, key] = readStored();
    return key === season.key && isPlain(theme) ? theme : season.id;
  }
  return storedPlain() ?? (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
}

function initialTheme(): Theme {
  if (typeof document === 'undefined') return 'dark';
  // theme-init.js already resolved this before first paint; trust it so React can't disagree.
  const applied = document.documentElement.getAttribute('data-theme');
  if (applied && (isPlain(applied) || SEASONS.some((s) => s.id === applied))) return applied as Theme;
  return resolveTheme(seasonNow());
}

/** Dark → seasonal theme, if one is running → light → dark. */
function nextTheme(theme: Theme, season: Season | null): Theme {
  if (theme === 'light') return 'dark';
  return theme === 'dark' && season ? season.id : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [season, setSeason] = useState(seasonNow);
  const [theme, setTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const color = isPlain(theme) ? PLAIN_COLOR[theme] : seasonOf(theme)!.color;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }, [theme]);

  // A tab left open past a season's first or last day catches up when the visitor comes back to it.
  useEffect(() => {
    const check = () => {
      const now = seasonNow();
      if (document.visibilityState !== 'visible' || now?.key === season?.key) return;
      setSeason(now);
      setTheme(resolveTheme(now));
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [season]);

  const next = nextTheme(theme, season);

  const toggleTheme = useCallback(() => {
    const plain = isPlain(next) ? next : isPlain(theme) ? theme : (storedPlain() ?? '');
    try {
      localStorage.setItem(STORE_KEY, `${next}@${season?.key ?? ''}@${plain}`);
    } catch {
      /* a preference, not a requirement */
    }
    setTheme(next);
    track('theme_toggle', { theme: next });
  }, [theme, next, season]);

  const value = useMemo<ThemeState>(() => {
    const surface = seasonOf(theme)?.surface;
    const surfaces = surface ? [surface] : undefined;
    return {
      theme,
      next,
      toggleTheme,
      tone: (hex, min) => (theme === 'light' ? readableOnLight(hex, min) : readableOnDark(hex, min, surfaces)),
    };
  }, [theme, next, toggleTheme]);

  return <Ctx value={value}>{children}</Ctx>;
}

export function useTheme(): ThemeState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
