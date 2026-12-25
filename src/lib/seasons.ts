/**
 * Seasonal themes: when each one runs, in the visitor's own local date. This table is the only place dates
 * live. vite.config.ts copies it into the pre-paint script (src/theme-init.js), so the two can't disagree.
 *
 * Every seasonal theme behaves the same way:
 * - It can only be picked between `start` and `end` (both days included).
 * - On its first day it becomes the theme everyone sees, whatever they had picked before. That happens once
 *   a year: as soon as someone changes the theme, their choice wins for the rest of that season.
 * - When it ends it's gone from the toggle, and anyone still on it goes back to the last light or dark they
 *   picked (or their device's setting, if they never picked one).
 *
 * To add one: a row here, a `:root[data-theme="<id>"]` palette in styles/index.css, its decorations in
 * components/shell/seasonalDecor.tsx, its toggle icon in ThemeToggle.tsx and its toggle label in content/copy.ts. Windows must not overlap.
 */
export type SeasonId = 'christmas' | 'newyear';

export interface SeasonDef {
  id: SeasonId;
  /** Prefix of the once-a-year tag saved with a choice, e.g. `xmas` → `xmas26`. */
  tag: string;
  /** First and last day, as [month, day] with January = 1. `end` before `start` runs over New Year. */
  start: [number, number];
  end: [number, number];
  /** The browser's address bar colour (the palette's --bg). */
  color: string;
  /** The palette's lightest surface (its --panel2), which content colours must stay readable on. */
  surface: string;
}

export const SEASONS: SeasonDef[] = [
  { id: 'christmas', tag: 'xmas', start: [12, 1], end: [12, 25], color: '#0B1F15', surface: '#18402b' },
  { id: 'newyear', tag: 'newyear', start: [12, 26], end: [1, 14], color: '#0A0F2A', surface: '#1c2553' },
];

export interface Season extends SeasonDef {
  /** This season in this year, e.g. `newyear26` from 26 Dec 2026 to 14 Jan 2027. */
  key: string;
}

/** The season running on `now`, if any. Same rules as theme-init.js. */
export function currentSeason(now: Date = new Date()): Season | null {
  const day = (now.getMonth() + 1) * 100 + now.getDate();
  for (const s of SEASONS) {
    const start = s.start[0] * 100 + s.start[1];
    const end = s.end[0] * 100 + s.end[1];
    const wraps = end < start;
    if (wraps ? day >= start || day <= end : day >= start && day <= end) {
      // Named after the year it started in, so 1 January doesn't count as a new season.
      const year = now.getFullYear() - (wraps && day <= end ? 1 : 0);
      return { ...s, key: `${s.tag}${year % 100}` };
    }
  }
  return null;
}
