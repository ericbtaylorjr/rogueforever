import { useState } from 'react';
import { gearSlots } from '../../content/content';
import { gear as copy } from '../../content/copy';
import { factionColor, levelingBrackets, qualityColor, wowheadUrl } from '../../content/gear';
import type { EndgameBuild, Faction, GearAlternative, GearItem, GearSetId, LevelingItem } from '../../content/types';
import { updatedAt } from '../../content/updated';
import { useHandbook, useShownBuild } from '../../state/HandbookProvider';
import { useTheme } from '../../state/ThemeProvider';
import { GameIcon } from '../ui/GameIcon';
import { LastUpdated } from '../ui/LastUpdated';
import { FilterPill, SegmentedTabs, Tag } from '../ui/Pill';
import { SectionHeading } from '../ui/SectionHeading';
import { Tip } from '../ui/Tip';
import { useTooltip } from '../ui/Tooltip';

const GRID = '104px minmax(0,1.5fr) minmax(0,1fr) 110px';
const LEVELING_GRID = '62px 92px minmax(0,1.5fr) minmax(0,1fr) 88px';

function ItemLink({ item }: { item: Omit<GearItem, 'enchant'> }) {
  const { bind } = useTooltip();
  const { tone } = useTheme();
  const inner = (
    <>
      <GameIcon name={`item:${item.itemId}`} size={24} />
      <span className="truncate">{item.name}</span>
      {item.boe && <Tag>BoE</Tag>}
      {item.bop && <Tag>BoP</Tag>}
      {item.crafted && <Tag>Crafted</Tag>}
    </>
  );
  const className = 'flex min-w-0 items-center gap-[10px] text-[13px] font-semibold';
  const style = { color: tone(qualityColor[item.quality]) };
  // Not on Wowhead yet: the same tooltip, built from the game database, but nothing to link to.
  if (item.noWowhead) {
    return (
      <span
        className={`cursor-help ${className}`}
        style={style}
        {...bind({ name: item.name, kind: item.slot, note: item.source, html: item.tooltip })}
      >
        {inner}
      </span>
    );
  }
  return (
    <a
      href={wowheadUrl(item.itemId)}
      target="_blank"
      rel="noreferrer"
      className={className}
      style={style}
      {...bind({ name: item.name, kind: item.slot, note: item.source, wowhead: { kind: 'item', id: item.itemId } })}
    >
      {inner}
    </a>
  );
}

function EnchantLink({ item }: { item: GearItem }) {
  const { bind } = useTooltip();
  if (!item.enchant) return <>—</>;
  if (!item.enchantSpellId) return <>{item.enchant}</>;
  return (
    <a
      href={`https://www.wowhead.com/forever/spell=${item.enchantSpellId}`}
      target="_blank"
      rel="noreferrer"
      className="underline decoration-line underline-offset-[3px] transition-colors hover:text-accent focus-visible:text-accent"
      {...bind({ name: item.enchant, kind: 'Enchant', wowhead: { kind: 'spell', id: item.enchantSpellId } })}
    >
      {item.enchant}
    </a>
  );
}

/** A source as text, with any quest or currency named in `sourceLinks` turned into its Wowhead link. */
function SourceText({ item }: { item: GearItem }) {
  const { bind } = useTooltip();
  const links = item.sourceLinks ?? [];
  if (!links.length) return <>{item.source}</>;
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = item.source.split(new RegExp(`(${links.map((l) => escape(l.text)).join('|')})`));
  return (
    <>
      {parts.map((part, i) => {
        const link = links.find((l) => l.text === part);
        if (!link) return part;
        return (
          <a
            key={i}
            href={link.href}
            target="_blank"
            rel="noreferrer"
            className="underline decoration-line underline-offset-[3px] transition-colors hover:text-accent focus-visible:text-accent"
            {...(link.wowhead ? bind({ name: part, wowhead: link.wowhead }) : {})}
          >
            {part}
          </a>
        );
      })}
    </>
  );
}

/** An alternative takes the enchant of the item it stands in for, unless it names its own. */
function AlternativeRow({ slot, alt: own, parent }: { slot: string; alt: GearAlternative; parent: GearItem }) {
  const alt = { ...own, enchant: own.enchant ?? parent.enchant, enchantSpellId: own.enchant ? own.enchantSpellId : (own.enchantSpellId ?? parent.enchantSpellId) };
  return (
    <div
      role="row"
      className="grid items-start border-t border-line/50 px-[14px] py-[9px]"
      style={{ gridTemplateColumns: GRID, background: 'rgba(var(--fg-rgb),.03)' }}
    >
      <span role="rowheader" className="pl-[10px] text-[12px] text-faint">
        <span className="sm:hidden">{copy.alternatives.labelShort}</span>
        <span className="max-sm:hidden">{copy.alternatives.label}</span>
      </span>
      <div role="cell" className="min-w-0 pr-[12px]">
        <div className="flex min-w-0 flex-wrap items-center gap-x-[8px] gap-y-[4px]">
          <ItemLink item={{ ...alt, slot }} />
          {alt.faction && <FactionTag faction={alt.faction} />}
        </div>
        {alt.note && <p className="mt-[3px] pl-[34px] text-[12px] leading-[1.4] text-mute">{alt.note}</p>}
      </div>
      <span role="cell" className="truncate pr-[12px] text-[12px] text-faint">
        <SourceText item={{ ...alt, slot }} />
      </span>
      <span role="cell" className="truncate text-[12px] text-faint">
        {alt.enchant ? <EnchantLink item={{ ...alt, slot }} /> : '—'}
      </span>
    </div>
  );
}

function GearRow({ slot, items }: { slot: string; items: GearItem[] }) {
  const item = items.find((i) => i.slot === slot);
  const alts = item?.alternatives ?? [];
  const note = item?.alternativesNote;
  const [open, setOpen] = useState(false);
  const panelId = `alts-${slot.replace(/\s+/g, '-').toLowerCase()}`;

  return (
    <>
      <div
        role="row"
        className="grid items-center border-t border-line px-[14px] py-[11px]"
        style={{ gridTemplateColumns: GRID }}
      >
        <span role="rowheader" className="text-[12.5px] text-faint">
          {slot}
        </span>

        {item ? (
          <div role="cell" className="flex min-w-0 items-center gap-[10px] pr-[12px]">
            <div className="min-w-0">
              <ItemLink item={item} />
            </div>
            {(alts.length > 0 || note) && (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpen((o) => !o)}
                className="t-eyebrow flex shrink-0 items-center gap-[5px] rounded-[4px] border border-line px-[6px] py-[2px] text-[10.5px] text-faint transition-colors hover:text-accent focus-visible:text-accent"
              >
                <span className="sm:hidden">{alts.length > 0 ? copy.alternatives.chipShort(alts.length) : copy.alternatives.noteChip}</span>
                <span className="max-sm:hidden">{alts.length > 0 ? copy.alternatives.chip(alts.length) : copy.alternatives.noteChip}</span>
                <span aria-hidden="true">{open ? '▴' : '▾'}</span>
              </button>
            )}
          </div>
        ) : (
          <span role="cell" className="flex min-w-0 items-center gap-[10px]">
            <span className="truncate text-[12.5px] italic text-dim">{copy.empty}</span>
          </span>
        )}

        <span role="cell" className="truncate pr-[12px] text-[12px] text-faint">
          {item ? <SourceText item={item} /> : '—'}
        </span>
        <span role="cell" className="truncate text-[12px] text-faint">
          {item ? <EnchantLink item={item} /> : '—'}
        </span>
      </div>
      {open && (
        <div id={panelId} role="rowgroup">
          {note && (
            <div
              role="row"
              className="grid items-start border-t border-line/50 px-[14px] py-[9px]"
              style={{ gridTemplateColumns: GRID, background: 'rgba(var(--fg-rgb),.03)' }}
            >
              <span role="rowheader" className="pl-[10px] text-[12px] text-faint">
                <span className="sm:hidden">{copy.alternatives.labelShort}</span>
                <span className="max-sm:hidden">{copy.alternatives.label}</span>
              </span>
              <p role="cell" className="col-span-3 min-w-0 text-[12px] leading-[1.4] text-mute">
                {note}
              </p>
            </div>
          )}
          {alts.map((alt) => (
            <AlternativeRow key={alt.itemId} slot={slot} alt={alt} parent={item!} />
          ))}
        </div>
      )}
    </>
  );
}

function FactionTag({ faction }: { faction: Faction }) {
  const { tone } = useTheme();
  return <Tag tone={faction === 'Both' ? undefined : tone(factionColor[faction])}>{faction}</Tag>;
}

function LevelingRow({ item }: { item: LevelingItem }) {
  return (
    <div
      role="row"
      className="grid items-center border-t border-line px-[14px] py-[11px]"
      style={{ gridTemplateColumns: LEVELING_GRID }}
    >
      <span role="rowheader" className="t-num text-[15px] text-accent">
        {item.level}
      </span>
      <span role="cell" className="truncate text-[12.5px] text-faint">
        {item.slot}
      </span>
      <div role="cell" className="min-w-0">
        <ItemLink item={item} />
      </div>
      <span role="cell" className="truncate text-[12px] text-faint">
        {item.source}
      </span>
      <span role="cell">
        <FactionTag faction={item.faction} />
      </span>
    </div>
  );
}

function LevelingHeader() {
  const c = copy.leveling.cols;
  return (
    <div role="row" className="grid items-center px-[14px] py-[10px]" style={{ gridTemplateColumns: LEVELING_GRID }}>
      {[c.level, c.slot, c.item, c.source, c.faction].map((h) => (
        <span key={h} role="columnheader" className="t-eyebrow text-[10.5px] text-faint">
          {h}
        </span>
      ))}
    </div>
  );
}

/** Unique per row: an item both factions reach by different quests appears twice at the same level and slot. */
const levelingKey = (i: LevelingItem) => [i.level, i.slot, i.itemId, i.faction, i.source].join('|');

/** One level range of milestones, e.g. 21–40. Items are already sorted by level. */
function LevelingBracket({ from, to, items, filtered }: { from: number; to: number; items: LevelingItem[]; filtered: boolean }) {
  const range = `${from}–${to}`;

  return (
    <div className="panel">
      <div className="px-[18px] pt-[16px] pb-[6px]">
        <h4 className="t-panel-label text-ink">
          {copy.leveling.bracket} <span className="t-num text-accent">{range}</span>
        </h4>
      </div>
      <div tabIndex={0} className="table-scroll">
        <div role="table" aria-label={`${copy.leveling.tableLabel}, ${copy.leveling.bracket.toLowerCase()} ${range}`} style={{ minWidth: 640 }}>
          <LevelingHeader />
          {items.length ? (
            items.map((item) => <LevelingRow key={levelingKey(item)} item={item} />)
          ) : (
            <div role="row" className="border-t border-line px-[14px] py-[14px]">
              <span role="cell" className="text-[12.5px] italic text-dim">
                {filtered ? copy.leveling.bracketEmptyFiltered : copy.leveling.bracketEmpty}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function LevelingPanel({ items }: { items: LevelingItem[] }) {
  const { filter } = copy.leveling;
  const [slotFilter, setSlotFilter] = useState<string>('all');
  // Only offer slots this build has items for, each with its count.
  const groups = filter.groups
    .map((g) => ({ ...g, count: items.filter((i) => (g.slots as readonly string[]).includes(i.slot)).length }))
    .filter((g) => g.count > 0);
  // A build without the chosen slot falls back to everything rather than an empty list.
  const active = groups.find((g) => g.id === slotFilter);
  const shown = active ? items.filter((i) => (active.slots as readonly string[]).includes(i.slot)) : items;

  return (
    <div className="mt-[16px] flex flex-col gap-[16px]">
      {/* Headings, so screen reader users can jump between brackets. */}
      <h3 className="t-panel-label text-ink">{copy.leveling.itemsTitle}</h3>
      {items.length > 0 && (
        <>
          <div role="group" aria-label={filter.label} className="flex flex-wrap gap-[8px]">
            <FilterPill label={filter.all} count={items.length} selected={!active} onSelect={() => setSlotFilter('all')} />
            {groups.map((g) => (
              <FilterPill key={g.id} label={g.label} count={g.count} selected={active?.id === g.id} onSelect={() => setSlotFilter(g.id)} />
            ))}
          </div>
          <p role="status" className="sr-only">
            {`Showing ${shown.length} item${shown.length === 1 ? '' : 's'}${active ? `, ${active.label.toLowerCase()} only` : ''}`}
          </p>
        </>
      )}
      {items.length ? (
        levelingBrackets.map(({ from, to }) => (
          <LevelingBracket
            key={from}
            from={from}
            to={to}
            items={shown.filter((i) => i.level >= from && i.level <= to)}
            filtered={!!active}
          />
        ))
      ) : (
        <div className="panel px-[18px] py-[16px]">
          <span className="text-[12.5px] italic text-dim">{copy.leveling.empty}</span>
        </div>
      )}
    </div>
  );
}

/** One row per gear slot. Shared by the Gear section and each raid encounter's Best in Slot; the caller supplies the scroll area. */
export function GearTable({ items, label }: { items: GearItem[]; label: string }) {
  return (
    <div role="table" aria-label={label} style={{ minWidth: 600 }}>
      <div role="row" className="grid items-center px-[14px] py-[10px]" style={{ gridTemplateColumns: GRID }}>
        {[copy.cols.slot, copy.cols.item, copy.cols.source, copy.cols.enchant].map((c) => (
          <span key={c} role="columnheader" className="t-eyebrow text-[10.5px] text-faint">
            {c}
          </span>
        ))}
      </div>
      {gearSlots.map((slot) => (
        <GearRow key={slot} slot={slot} items={items} />
      ))}
    </div>
  );
}

/** Pre-raid BiS and BiS tabs for a level 60 build. A list with no items says it's coming. */
function EndgameGear({ build }: { build: EndgameBuild }) {
  const { gearSet: current, setGearSet, jump } = useHandbook();
  const items = build.gear[current];

  return (
    <>
      <div className="mb-[16px]">
        <SegmentedTabs
          tabs={copy.tabs as unknown as { id: string; label: string }[]}
          value={current}
          onChange={(id) => setGearSet(id as GearSetId)}
          label="Gear list"
        />
      </div>

      {current === 'bis' && !!items.length && (
        <Tip>
          {copy.bisTip.before}
          <a
            href="#raid"
            onClick={(e) => {
              e.preventDefault();
              jump('raid');
            }}
            className="text-accent underline underline-offset-2"
          >
            {copy.bisTip.link}
          </a>
          {copy.bisTip.after}
        </Tip>
      )}

      {!items.length ? (
        <div
          id={`panel-${current}`}
          role="tabpanel"
          aria-labelledby={`tab-${current}`}
          className="panel p-[18px]"
        >
          <span className="t-panel-label text-ink">{copy.comingSoon.title}</span>
          <p className="mt-[10px] max-w-[70ch] text-[13px] leading-[1.6] text-prose">{copy.comingSoon.text}</p>
        </div>
      ) : (
        <div
          id={`panel-${current}`}
          role="tabpanel"
          aria-labelledby={`tab-${current}`}
          tabIndex={0}
          className="table-scroll panel mt-[16px]"
        >
          <GearTable items={items} label={copy.tableLabel} />
          <LastUpdated at={updatedAt(current, `${build.spec}/${build.id}`)} className="border-t border-line px-[14px] py-[12px]" />
        </div>
      )}
    </>
  );
}

/** Follows the active build: milestone items while leveling, pre-raid BiS and BiS at 60. */
export function Gear() {
  const build = useShownBuild();

  return (
    <section id="gear" aria-label="Gear">
      <SectionHeading id="gear" scope="spec" />

      {build.phase === 'leveling' ? (
        <>
          <Tip>{copy.status.text}</Tip>
          <LevelingPanel items={build.gear} />
        </>
      ) : (
        <EndgameGear build={build} />
      )}
    </section>
  );
}
