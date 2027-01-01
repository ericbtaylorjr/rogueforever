import { useState } from 'react';
import { encounterBis, encounterSimUrl } from '../../content/builds/raidBis';
import { raids } from '../../content/content';
import { raidsCopy as copy } from '../../content/copy';
import { factionColor, qualityColor, wowheadUrl } from '../../content/gear';
import type { Encounter, EncounterItem, Raid, StrategyPhase } from '../../content/types';
import { updatedAt } from '../../content/updated';
import { track } from '../../lib/analytics';
import { useHandbook } from '../../state/HandbookProvider';
import { useTheme } from '../../state/ThemeProvider';
import { Droplet } from '../ui/Droplet';
import { Tag } from '../ui/Pill';
import { GameIcon } from '../ui/GameIcon';
import { LastUpdated } from '../ui/LastUpdated';
import { SectionHeading } from '../ui/SectionHeading';
import { Tip } from '../ui/Tip';
import { WowheadText } from '../ui/WowheadText';
import { useTooltip } from '../ui/Tooltip';
import { GearTable } from './Gear';

/** A chevron in a ring, centred on the row; it turns over when the panel opens. */
function Caret({ open, size = 26 }: { open: boolean; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-full border transition-[transform,color,border-color] duration-[220ms]"
      style={{
        width: size,
        height: size,
        transform: open ? 'rotate(180deg)' : 'none',
        borderColor: open ? 'rgba(var(--accent-rgb),.5)' : 'var(--line)',
        color: open ? 'var(--accent)' : 'var(--faint)',
      }}
    >
      <svg width={size * 0.46} height={size * 0.46} viewBox="0 0 12 12" fill="none">
        <path
          d="M2.5 4.5 6 8l3.5-3.5"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

/** An item's icon and quality-coloured name, linked to Wowhead with a tooltip. Shared by the drops table and the gear list. */
function ItemLink({ item }: { item: EncounterItem }) {
  const { bind } = useTooltip();
  const { tone } = useTheme();
  return (
    <a
      href={wowheadUrl(item.itemId)}
      target="_blank"
      rel="noreferrer"
      className="flex min-w-0 items-center gap-[10px] text-[13px] font-semibold"
      style={{ color: tone(qualityColor[item.quality]) }}
      {...bind({ name: item.name, kind: 'Item', note: item.note, wowhead: { kind: 'item', id: item.itemId } })}
    >
      <GameIcon name={`item:${item.itemId}`} size={24} />
      <span className="truncate">{item.name}</span>
    </a>
  );
}

function FactionTag({ faction }: { faction: 'Alliance' | 'Horde' }) {
  const { tone } = useTheme();
  return <Tag tone={tone(factionColor[faction])}>{faction}</Tag>;
}

const DROPS_GRID = 'minmax(0,1fr) 64px';

/** One drop: the same icon and tooltip link as the gear table, then its slot. */
function DropRow({ item }: { item: EncounterItem }) {
  return (
    <div role="row" className="grid items-center border-t border-line py-[8px]" style={{ gridTemplateColumns: DROPS_GRID }}>
      <span role="cell" className="min-w-0">
        <ItemLink item={item} />
      </span>
      <span role="cell" className="text-[12.5px] text-prose">
        {item.slot ?? 'TBD'}
      </span>
    </div>
  );
}

function EncounterCard({
  title,
  hue,
  empty,
  action,
  children,
}: {
  title: string;
  hue: string;
  empty: boolean;
  /** A link or button at the right of the title. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="panel-inner p-[15px]" aria-label={title}>
      <div
        className="flex flex-wrap items-center justify-between gap-x-[12px] gap-y-[8px] border-b-2 pb-[7px]"
        style={{ borderColor: hue }}
      >
        <h6 className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-ink">{title}</h6>
        {action}
      </div>
      <div className="mt-[12px]">
        {empty ? (
          <p className="text-[12.5px] italic leading-[1.55] text-faint">{copy.soon}</p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function EncounterPanel({ e, hue }: { e: Encounter; hue: string }) {
  const { sweaty } = useHandbook();
  const best = encounterBis[e.name];
  const simUrl = encounterSimUrl(e.name);
  const bullets = (lines: StrategyPhase['lines']) => (
    <ul className="flex flex-col gap-[8px]">
      {lines
        .map((l) => (typeof l === 'string' ? { text: l, sweaty: false } : l))
        .filter((l) => sweaty || !l.sweaty)
        .map((l) => (
          <li
            key={l.text}
            className="flex items-baseline gap-[9px] text-[12.5px] leading-[1.55] text-prose"
          >
            {l.sweaty ? (
              <Droplet size={7} className="translate-y-[1px]" />
            ) : (
              <span
                aria-hidden="true"
                className="mt-[6px] size-[4px] shrink-0 rounded-full"
                style={{ background: hue }}
              />
            )}
            <span>
              <WowheadText text={l.text} />
            </span>
          </li>
        ))}
    </ul>
  );
  return (
    <div className="flex flex-col gap-[12px]">
      {e.tip && <Tip>{e.tip}</Tip>}
      <dl className="grid gap-[12px] [grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))]">
        {(
          [
            [copy.mobType, e.mobType],
            [copy.biome, e.biome],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="panel-inner flex items-baseline justify-between gap-[10px] px-[15px] py-[11px]">
            <dt className="shrink-0 whitespace-nowrap text-[11.5px] font-bold uppercase tracking-[0.12em] text-faint">{label}</dt>
            <dd className={`text-right text-[13px] font-semibold ${value ? 'text-ink' : 'italic text-faint'}`}>
              {value ?? copy.unknown}
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-[12px] [grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))]">
        <EncounterCard title={copy.strategy} hue={hue} empty={e.strategy.length === 0}>
          <div className="flex flex-col">
            {e.strategy.map((ph) => (
              <div
                key={ph.heading}
                className="flex flex-col gap-[8px] border-t border-line pt-[14px] mt-[14px] first:mt-0 first:border-0 first:pt-0"
              >
                <h5 className="text-[12.5px] font-semibold text-ink">{ph.heading}</h5>
                {bullets(ph.lines)}
              </div>
            ))}
          </div>
        </EncounterCard>
        <EncounterCard title={copy.drops} hue={hue} empty={e.drops.length === 0}>
          <div tabIndex={0} className="table-scroll">
            <div role="table" aria-label={copy.drops} style={{ minWidth: 240 }}>
              <div role="row" className="grid items-center pb-[6px]" style={{ gridTemplateColumns: DROPS_GRID }}>
                {[copy.dropCols.item, copy.dropCols.slot].map((c) => (
                  <span key={c} role="columnheader" className="t-eyebrow text-[10.5px] text-faint">
                    {c}
                  </span>
                ))}
              </div>
              {e.drops.map((i) => (
                <DropRow key={i.itemId} item={i} />
              ))}
            </div>
          </div>
        </EncounterCard>
      </div>
      {best && (
        <EncounterCard
          title={copy.bestSpec(best.spec)}
          hue={hue}
          empty={false}
          action={
            simUrl && (
              <a
                href={simUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-[6px] rounded-[7px] border border-line px-[10px] py-[5px] text-[12px] font-semibold leading-none text-mute transition-colors hover:border-accent hover:bg-accent-dim hover:text-accent"
              >
                {copy.viewSim}
                <span aria-hidden="true">↗</span>
                <span className="sr-only">{copy.viewSimLabel(e.name)}</span>
              </a>
            )
          }
        >
          <p className="mb-[12px] text-[12.5px] leading-[1.55] text-prose">{copy.bestSpecNote(best.seconds, best.flask)}</p>
          {best.note && (
            <div className="mb-[12px]">
              <Tip label={copy.noteLabel}>
                <WowheadText text={best.note} />
              </Tip>
            </div>
          )}
          <div tabIndex={0} role="region" aria-label={copy.bestSpecTable(e.name)} className="table-scroll">
            <GearTable items={best.gear} label={copy.bestSpecTable(e.name)} />
          </div>
          <LastUpdated at={updatedAt('boss', e.name)} className="mt-[12px]" />
        </EncounterCard>
      )}
      <EncounterCard title={copy.gear} hue={hue} empty={e.gear.length === 0}>
        <p className="mb-[12px] text-[12.5px] leading-[1.55] text-prose">{copy.gearNote}</p>
        <ul className="flex flex-wrap items-center gap-x-[20px] gap-y-[10px]">
          {e.gear.map((i) => (
            <li key={i.itemId} className="flex min-w-0 items-center gap-[8px]">
              <ItemLink item={i} />
              {i.faction && <FactionTag faction={i.faction} />}
            </li>
          ))}
        </ul>
      </EncounterCard>
    </div>
  );
}

/** Each encounter opens on its own; the raid's open state lives in the handbook, this one only while the raid is open. */
function Encounters({ raid, id }: { raid: Raid; id: string }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (name: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (!n.delete(name)) {
        n.add(name);
        track('encounter_open', { raid: raid.name, encounter: name });
      }
      return n;
    });

  return (
    <div>
      <h4 className="t-panel-label text-ink">
        {copy.encounters} <span className="text-faint">({raid.encounters.length})</span>
      </h4>
      <div className="mt-[10px] flex flex-col gap-[8px]">
        {raid.encounters.map((e, i) => {
          const isOpen = open.has(e.name);
          const panelId = `${id}-enc-${i}`;
          return (
            <div
              key={e.name}
              className="overflow-hidden rounded-[12px]"
              style={{
                border: `1px solid ${isOpen ? 'rgba(var(--accent-rgb),.34)' : 'var(--line)'}`,
                background: 'var(--panel)',
              }}
            >
              <h5>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggle(e.name)}
                  className="flex w-full items-center gap-[12px] px-[14px] py-[12px] text-left"
                >
                  <span className="t-num w-[22px] shrink-0 text-[11px] text-faint">{i + 1}</span>
                  <span className="min-w-0 flex-1 text-[13.5px] font-semibold text-ink">
                    {e.name}
                  </span>
                  <Caret open={isOpen} />
                </button>
              </h5>
              {isOpen && (
                <div id={panelId} className="animate-rise border-t border-line p-[14px]">
                  <EncounterPanel e={e} hue={raid.hue} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Raids() {
  const { openRaid, toggleRaid } = useHandbook();

  return (
    <section id="raid" aria-label="Raids">
      <SectionHeading id="raid" scope="all" />

      <p className="max-w-[70ch] text-[14px] leading-[1.6] text-mute">{copy.intro}</p>

      <div className="mt-[16px]">
        <Tip>{copy.tip}</Tip>
      </div>

      <div className="mt-[18px] flex flex-col gap-[12px]">
        {raids.map((r, i) => {
          const open = openRaid === i;
          const panelId = `raid-panel-${i}`;
          return (
            <article
              key={r.name}
              className="sheet overflow-hidden rounded-[14px]"
              style={{
                border: `1px solid ${open ? 'rgba(var(--accent-rgb),.34)' : 'var(--line)'}`,
                background: 'var(--panel)',
              }}
            >
              <h3>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() => {
                    if (!open) track('raid_open', { raid: r.name });
                    toggleRaid(i);
                  }}
                  className="flex w-full items-center gap-[14px] p-[16px] text-left"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-[42px] shrink-0 place-items-center rounded-[10px]"
                    style={{
                      background: `linear-gradient(140deg, ${r.hue}, var(--hue-end))`,
                      fontFamily: 'var(--font-brand)',
                      fontWeight: 900,
                      fontStretch: '80%',
                      fontSize: 13,
                      color: 'var(--on-hue)',
                    }}
                  >
                    {r.abbr}
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-[10px]">
                      <span className="t-card-title text-ink">{r.name}</span>
                      <span className="text-[12px] text-faint">{r.tag}</span>
                    </span>
                    <span className="mt-[4px] block text-[12px] leading-[1.5] text-faint">
                      {r.summary}
                    </span>
                  </span>

                  <Caret open={open} size={30} />
                </button>
              </h3>

              {open && (
                <div id={panelId} className="animate-rise border-t border-line p-[16px]">
                  {r.phases.length > 0 && (
                    <div className="mb-[18px] grid gap-[12px] [grid-template-columns:repeat(auto-fit,minmax(min(100%,268px),1fr))]">
                      {r.phases.map((p) => (
                        <div key={p.n} className="panel-inner p-[15px]">
                          <h4 className="text-[13px] font-semibold text-ink">{p.n}</h4>
                          <ul className="mt-[10px] flex flex-col gap-[8px]">
                            {p.lines.map((l) => (
                              <li
                                key={l}
                                className="flex items-baseline gap-[9px] text-[12.5px] leading-[1.55] text-prose"
                              >
                                <span
                                  aria-hidden="true"
                                  className="mt-[6px] size-[4px] shrink-0 rounded-full"
                                  style={{ background: r.hue }}
                                />
                                {l}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}

                  <Encounters raid={r} id={panelId} />
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
