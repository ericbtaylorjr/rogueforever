import data from './updated.json';

/** When a build's stat weights, a gear list or a raid boss's Best Spec last changed (ISO). Written by `npm run dates`. */
export const updatedAt = (list: 'stats' | 'prebis' | 'bis' | 'boss', name: string): string | undefined =>
  (data as Record<string, { updated: string } | undefined>)[`${list}:${name}`]?.updated;
