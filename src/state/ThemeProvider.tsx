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
import { CHRISTMAS_SURFACES, readableOnDark, readableOnLight } from '../lib/tone';

export type Theme = 'light' | 'dark' | 'christmas';

interface ThemeState {
  theme: Theme;
  toggleTheme: () => void;
  /** Where the toggle goes next. */
  next: Theme;
  /** Content colour → a version that's legible in the current theme. */
  tone: (hex: string, min?: number) => string;
}

const STORE_KEY = 'rc:theme';
/**
 * A choice is saved as "<theme>@<tag>" and only honoured while its tag is this one. Bumping the tag makes
 * every visitor see DEFAULT_THEME once more; their next toggle press saves a choice under the new tag.
 * Keep it in sync with src/theme-init.js.
 */
const CHOICE_TAG = 'xmas26';
const META_COLOR: Record<Theme, string> = { dark: '#0B0B0D', light: '#EBDEB6', christmas: '#0B1F15' };
/** Dark → holiday → light → dark. */
const NEXT: Record<Theme, Theme> = { dark: 'christmas', christmas: 'light', light: 'dark' };
/** What a first-time visitor gets. Any choice made with the toggle is stored and wins from then on. */
const DEFAULT_THEME: Theme = 'christmas';

const Ctx = createContext<ThemeState | null>(null);

/** A choice made with the toggle, if any. Anything else in storage is ignored. */
function readStored(): Theme | null {
  try {
    const [v, tag] = (localStorage.getItem(STORE_KEY) ?? '').split('@');
    return tag === CHOICE_TAG && (v === 'light' || v === 'dark' || v === 'christmas') ? v : null;
  } catch {
    return null;
  }
}

function initialTheme(): Theme {
  if (typeof document === 'undefined') return DEFAULT_THEME;
  // theme-init.js already resolved this before first paint; trust it so React can't disagree.
  const applied = document.documentElement.getAttribute('data-theme');
  if (applied === 'light' || applied === 'dark' || applied === 'christmas') return applied;
  return readStored() ?? DEFAULT_THEME;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLOR[theme]);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    const next = NEXT[theme];
    try {
      localStorage.setItem(STORE_KEY, `${next}@${CHOICE_TAG}`);
    } catch {
      /* a preference, not a requirement */
    }
    setTheme(next);
    track('theme_toggle', { theme: next });
  }, [theme]);

  const value = useMemo<ThemeState>(
    () => ({
      theme,
      next: NEXT[theme],
      toggleTheme,
      tone: (hex, min) =>
        theme === 'light'
          ? readableOnLight(hex, min)
          : readableOnDark(hex, min, theme === 'christmas' ? CHRISTMAS_SURFACES : undefined),
    }),
    [theme, toggleTheme],
  );

  return <Ctx value={value}>{children}</Ctx>;
}

export function useTheme(): ThemeState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
