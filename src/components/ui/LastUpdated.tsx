import { lastUpdated } from '../../content/copy';
import { easternDate } from '../../lib/time';

/** "Last updated: Dec 26, 2026" under a table, the date in US Eastern time. Nothing without a date. */
export function LastUpdated({ at, className = '' }: { at: string | undefined; className?: string }) {
  if (!at) return null;
  return (
    <p className={`text-[12px] text-faint ${className}`}>
      {lastUpdated}:{' '}
      <time dateTime={at} className="t-num text-mute">
        {easternDate(new Date(at))}
      </time>
    </p>
  );
}
