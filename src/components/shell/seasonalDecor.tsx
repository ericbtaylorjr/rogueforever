import type { ComponentType } from 'react';
import type { SeasonId } from '../../lib/seasons';
import type { Theme } from '../../state/ThemeProvider';
import { Flake, Garland, SantaHat, Snowfall } from './Christmas';
import { Bunting, FallingStar, NewYearHat, NewYearSky } from './NewYear';

interface SeasonDecor {
  /** Strung across the top of the page. */
  Garland: ComponentType;
  /** Fixed layer over (or behind) the whole page. */
  Scene: ComponentType;
  /** Sits on the logo. */
  Hat: ComponentType<{ size?: number }>;
  /** Falls off the hero's rule, in place of the poison drips. */
  HeroDrop: ComponentType<{ className?: string; style?: React.CSSProperties }>;
}

const DECOR: Record<SeasonId, SeasonDecor> = {
  christmas: { Garland, Scene: Snowfall, Hat: SantaHat, HeroDrop: Flake },
  newyear: { Garland: Bunting, Scene: NewYearSky, Hat: NewYearHat, HeroDrop: FallingStar },
};

/** The current theme's decorations, or null in dark and light. */
export const decorFor = (theme: Theme): SeasonDecor | null =>
  theme === 'light' || theme === 'dark' ? null : DECOR[theme];
