import { lockpickingCopy as copy } from '../../content/copy';
import { factionColor } from '../../content/gear';
import { useTheme } from '../../state/ThemeProvider';
import { SectionHeading } from '../ui/SectionHeading';

/** Where to level Lockpicking: one card per faction (Alliance first), branded in the faction's colour. */
export function Lockpicking() {
  const { tone } = useTheme();
  return (
    <section id="lockpicking" aria-label="Lockpicking">
      <SectionHeading id="lockpicking" scope="all" />

      <p className="max-w-[70ch] text-[14px] leading-[1.6] text-mute">{copy.intro}</p>

      <div className="mt-[18px] grid gap-[14px] [grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]">
        {copy.factions.map((f) => {
          const hue = tone(factionColor[f.faction]);
          return (
            <section
              key={f.faction}
              aria-label={`${f.faction} Lockpicking`}
              className="panel overflow-hidden p-0"
              style={{ border: `1px solid color-mix(in srgb, ${hue} 45%, var(--line))` }}
            >
              <h3
                className="border-b-2 px-[18px] py-[12px] text-[12px] font-bold uppercase tracking-[0.12em]"
                style={{ color: hue, borderColor: hue, background: `color-mix(in srgb, ${hue} 12%, transparent)` }}
              >
                {f.faction}
              </h3>
              <ul className="px-[18px] py-[6px]">
                {f.rows.map((r) => (
                  <li
                    key={r.range}
                    className="flex flex-wrap items-baseline gap-x-[10px] border-t border-line py-[11px] text-[13.5px] first:border-0"
                  >
                    <span className="t-num min-w-[68px] font-semibold text-ink">{r.range}</span>
                    <span aria-hidden="true" className="text-dim">=</span>
                    <span className="sr-only">: </span>
                    <span className="min-w-0 text-prose">
                      {r.zones.map((z, i) => (
                        <span key={z.name}>
                          {i > 0 && <span className="text-faint"> or </span>}
                          <a
                            href={z.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-ink underline decoration-line underline-offset-[3px] transition-colors hover:text-accent focus-visible:text-accent"
                          >
                            {z.name}
                          </a>
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}
