import { useState, useMemo } from 'react'
import { useContent } from '../content/ContentProvider'
import { cleanFeatDesc, FeatEffectBadges } from '../components/FeatPicker'
import { cleanHigherLevels } from '../components/SpellStatBlock'
import type { SpellDef, ItemDef, FeatDef, RaceDef, BackgroundDef, ClassDef } from '../content/loaders'
import { RACE_VARIANTS } from '../data/raceVariants'
import { CLASS_OPTIONS } from '../data/classData'
import { Paragraphs } from '../components/Paragraphs'
import { SKILL_LABELS, type Skill } from '../character/model'
import { chosenIncreasesText } from '../character/race'

type Category = 'all' | 'spells' | 'items' | 'feats' | 'races' | 'backgrounds' | 'classes'

const SCHOOL_COLORS: Record<string, string> = {
  abjuration: 'bg-blue-100 text-blue-700',
  conjuration: 'bg-yellow-100 text-yellow-700',
  divination: 'bg-cyan-100 text-cyan-700',
  enchantment: 'bg-pink-100 text-pink-700',
  evocation: 'bg-red-100 text-red-700',
  illusion: 'bg-purple-100 text-purple-700',
  necromancy: 'bg-stone-200 text-stone-700',
  transmutation: 'bg-green-100 text-green-700',
}

const RARITY_COLORS: Record<string, string> = {
  common: 'text-parchment-500',
  uncommon: 'bg-green-100 text-green-700',
  rare: 'bg-blue-100 text-blue-700',
  'very rare': 'bg-violet-100 text-violet-700',
  legendary: 'bg-amber-100 text-amber-700',
  artifact: 'bg-orange-100 text-orange-700',
}

/** The book an entry comes from, under its text */
function SourceBook({ book }: { book?: string }) {
  return book ? <p className="text-xs text-parchment-500 italic mt-3">Source: {book.replace(/\//g, ' / ')}</p> : null
}

function Tag({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <span className={`text-xs rounded px-1.5 py-0.5 ${className}`}>{children}</span>
}

/** An entry split into what the list row shows (title, tags) and what the reading pane shows */
interface Parts { title: string; meta: React.ReactNode; body: React.ReactNode }

function spellParts(spell: SpellDef): Parts {
  const levelLabel = spell.level === 0 ? 'Cantrip' : `Level ${spell.level}`
  const schoolColor = SCHOOL_COLORS[spell.school?.toLowerCase() ?? ''] ?? 'bg-parchment-100 text-parchment-600'
  const classes = spell.classLists?.length ? spell.classLists : spell.classes
  return {
    title: spell.name,
    meta: <>
      <Tag className="bg-parchment-100 text-parchment-600">{levelLabel}</Tag>
      <Tag className={schoolColor}>{spell.school}</Tag>
      {spell.ritual && <Tag className="bg-teal-100 text-teal-700">Ritual</Tag>}
      {spell.concentration && <Tag className="bg-orange-100 text-orange-700">Concentration</Tag>}
    </>,
    body: <>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 text-xs text-parchment-600 mb-2">
      <div><span className="font-medium text-parchment-800">Casting Time:</span> {spell.castingTime}</div>
      <div><span className="font-medium text-parchment-800">Range:</span> {spell.range}</div>
      <div><span className="font-medium text-parchment-800">Duration:</span> {spell.duration}</div>
      <div className="col-span-2 sm:col-span-3"><span className="font-medium text-parchment-800">Components:</span> {spell.components}</div>
      {classes.length > 0 && (
        <div className="col-span-2 sm:col-span-3">
          <span className="font-medium text-parchment-800">Classes:</span>{' '}
          {classes.map(c => c.charAt(0).toUpperCase() + c.slice(1)).join(', ')}
        </div>
      )}
    </div>
    <Paragraphs text={spell.description} className="text-sm text-parchment-700 leading-relaxed" />
    {spell.higherLevels && (
      <p className="text-sm text-parchment-600 mt-2 italic"><span className="font-medium not-italic text-parchment-800">At Higher Levels:</span> {cleanHigherLevels(spell.higherLevels)}</p>
    )}
    <SourceBook book={spell.source.book} />
    </>,
  }
}

function itemParts(item: ItemDef): Parts {
  const rarityClass = RARITY_COLORS[item.rarity?.toLowerCase() ?? ''] ?? 'text-parchment-500'
  return {
    title: item.name,
    meta: <>
      {item.type && <Tag className="bg-parchment-100 text-parchment-600">{item.type}{item.typeDetail && ` (${item.typeDetail})`}</Tag>}
      {item.rarity && <Tag className={rarityClass.includes('bg-') ? rarityClass : `bg-parchment-50 ${rarityClass}`}>{item.rarity}</Tag>}
      {item.attunement && <Tag className="bg-violet-100 text-violet-700">Attunement{item.attunementNote && ` ${item.attunementNote}`}</Tag>}
    </>,
    body: <>
    {item.weaponStats && (
      <div className="text-xs bg-red-50 border border-red-100 rounded p-2 mb-2 flex flex-wrap gap-3">
        <span><span className="font-medium">Damage:</span> {item.weaponStats.damage} {item.weaponStats.damageType}</span>
        {item.weaponStats.finesse && <span>Finesse</span>}
        {item.weaponStats.ranged && !item.weaponStats.range && <span>Ranged</span>}
        {item.weaponStats.versatile && <span>Versatile ({item.weaponStats.versatile})</span>}
        {item.weaponStats.heavy && <span>Heavy</span>}
        {item.weaponStats.range && <span>{item.weaponStats.thrown && !item.weaponStats.ranged ? 'Thrown' : 'Range'} {item.weaponStats.range} ft</span>}
        {item.weaponStats.reach && <span>Reach</span>}
        {item.weaponStats.ammunition && <span>Ammunition</span>}
        {item.weaponStats.loading && <span>Loading</span>}
        {item.weaponStats.twoHanded && <span>Two-handed</span>}
        {item.weaponStats.light && <span>Light</span>}
        {item.extraDamage?.map(x => <span key={x.dice + x.type}><span className="font-medium">Extra:</span> +{x.dice} {x.type ?? item.weaponStats!.damageType}{x.when ? ` ${x.when}` : ''}</span>)}
      </div>
    )}
    {item.armorStats && (
      <div className="text-xs bg-blue-50 border border-blue-100 rounded p-2 mb-2 flex flex-wrap gap-3">
        <span><span className="font-medium">AC:</span> {item.armorStats.acBase} ({item.armorStats.type})</span>
        {item.armorStats.stealthDisadvantage && <span>Stealth Disadvantage</span>}
        {item.armorStats.minStrength && <span>Min STR {item.armorStats.minStrength}</span>}
      </div>
    )}
    {item.description && <Paragraphs text={item.description} className="text-sm text-parchment-700 leading-relaxed" />}
    {!item.description && <p className="text-xs text-parchment-400 italic">No description available.</p>}
    <SourceBook book={item.source.book} />
    </>,
  }
}

function featParts(feat: FeatDef): Parts {
  const description = cleanFeatDesc(feat.description)
  return {
    title: feat.name,
    meta: <>
      {feat.prerequisite && <Tag className="bg-amber-100 text-amber-700">Req: {feat.prerequisite}</Tag>}
      <FeatEffectBadges slug={feat.slug} />
    </>,
    body: <>
    {feat.notes && feat.notes.length > 0 && (
      <div className="rounded border border-parchment-200 bg-parchment-100/60 px-3 py-2 mb-3">
        <div className="text-[10px] font-bold uppercase tracking-wider text-parchment-500 mb-1">In short</div>
        <ul className="text-sm text-parchment-700 list-disc list-inside space-y-0.5">
          {feat.notes.map(n => <li key={n}>{n}</li>)}
        </ul>
      </div>
    )}
    {description
      ? <Paragraphs text={description} className="text-sm text-parchment-700 leading-relaxed" />
      : <p className="text-xs text-parchment-400 italic">No description available.</p>
    }
    <SourceBook book={feat.source.book} />
    </>,
  }
}

const ABILITY_LABELS: Record<string, string> = {
  str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA',
}

function raceParts(race: RaceDef): Parts {
  const fixed = Object.entries(race.abilityBonuses ?? {}).filter(([, v]) => v !== 0)
  // The increases the player places, as the Creator says them (MotM races choose all of theirs)
  const flex = chosenIncreasesText(race)
  const bonuses = [
    fixed.length === 6 && fixed.every(([, v]) => v === 1) ? 'Every score +1'
      : fixed.map(([k, v]) => `${ABILITY_LABELS[k] ?? k.toUpperCase()} +${v}`).join(', '),
    flex,
  ].filter(Boolean).join(', ') || null
  const languages = race.grantedLanguages ?? race.languages
  return {
    title: race.name,
    meta: <>
      {race.category && <Tag className="bg-parchment-100 text-parchment-600">{race.category}</Tag>}
      {bonuses && <Tag className="bg-green-100 text-green-700">{bonuses}</Tag>}
      <Tag className="bg-parchment-50 text-parchment-500">{race.speed}ft</Tag>
    </>,
    body: <>
    {race.traits.length > 0 && (
      <div className="mb-2">
        <div className="text-xs font-medium text-parchment-700 mb-1">Traits</div>
        <div className="flex flex-wrap gap-1">
          {race.traits.map(t => <Tag key={t} className="bg-parchment-100 text-parchment-700">{t}</Tag>)}
        </div>
      </div>
    )}
    {race.resistances && race.resistances.length > 0 && (
      <div className="mb-2">
        <div className="text-xs font-medium text-parchment-700 mb-1">Resistances</div>
        <div className="flex flex-wrap gap-1">
          {race.resistances.map(r => <Tag key={r} className="bg-orange-100 text-orange-700">{r}</Tag>)}
        </div>
      </div>
    )}
    {race.grantedSkills && race.grantedSkills.length > 0 && (
      <div className="mb-2">
        <span className="text-xs font-medium text-parchment-700">Skill Proficiencies: </span>
        <span className="text-xs text-parchment-600">{race.grantedSkills.join(', ')}</span>
      </div>
    )}
    {languages.length > 0 && !race.traits.some(t => /^Languages:/.test(t)) && (
      <div className="mb-2">
        <span className="text-xs font-medium text-parchment-700">Languages: </span>
        <span className="text-xs text-parchment-600">{languages.join(', ')}</span>
      </div>
    )}
    {race.subraces && race.subraces.length > 0 && (
      <div className="mt-2 space-y-1">
        <div className="text-xs font-medium text-parchment-700">Subraces</div>
        {race.subraces.map(sr => {
          const srBonuses = sr.abilityBonuses
            ? Object.entries(sr.abilityBonuses).filter(([, v]) => v !== 0).map(([k, v]) => `${ABILITY_LABELS[k] ?? k.toUpperCase()} +${v}`).join(', ')
            : null
          return (
            <div key={sr.slug} className="pl-3 border-l-2 border-parchment-200">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-medium">{sr.name}</span>
                {srBonuses && <Tag className="bg-green-100 text-green-700">{srBonuses}</Tag>}
              </div>
              {sr.traits.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {sr.traits.map(t => <Tag key={t} className="bg-parchment-100 text-parchment-600">{t}</Tag>)}
                </div>
              )}
            </div>
          )
        })}
      </div>
    )}
    {/* Optional variant traits (each replaces a standard one) and choices the race makes */}
    {(RACE_VARIANTS[race.slug] ?? []).map(group => (
      <div key={group.key} className="mt-3 space-y-1">
        <div className="text-xs font-medium text-parchment-700">
          {group.required ? 'Choose one' : 'Variant'}: {group.title}
          {(group.source || group.subraces) && (
            <span className="font-normal italic text-parchment-500"> ({[group.source, group.subraces && `${group.subraces.map(s => race.subraces?.find(sr => sr.slug === s)?.name ?? s).join(' or ')} only`].filter(Boolean).join('; ')})</span>
          )}
        </div>
        {group.options.map(o => (
          <div key={o.slug} className="pl-3 border-l-2 border-parchment-200 text-xs">
            <span className="text-sm font-medium">{o.name}</span>
            {o.heritage && <span className="text-parchment-500"> · {o.heritage}</span>}
            {o.source && o.source !== group.source && <span className="italic text-parchment-500"> · {o.source}</span>}
            <div className="text-parchment-600">{o.gains.join('; ')}</div>
            {o.givesUp.length > 0 && <div className="text-parchment-500">In place of: {o.givesUp.join('; ')}</div>}
          </div>
        ))}
      </div>
    ))}
    </>,
  }
}

function backgroundParts(bg: BackgroundDef): Parts {
  const skill = (k: string) => SKILL_LABELS[k as Skill] ?? k
  const title = (slug: string) => slug.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
  const line = (label: string, text: string) => (
    <div className="text-xs text-parchment-600 mb-1"><span className="font-medium text-parchment-800">{label}: </span>{text}</div>
  )
  return {
    title: bg.name,
    meta: <>
      {bg.skillProficiencies.length > 0 && (
        <Tag className="bg-blue-100 text-blue-700">{bg.skillProficiencies.map(skill).join(', ')}</Tag>
      )}
    </>,
    body: <>
    {[bg.feature, ...bg.extraFeatures].filter(f => f.name).map(f => (
      <div key={f.name} className="mb-3">
        <div className="text-xs font-semibold text-parchment-800 mb-0.5">Feature: {f.name}</div>
        {f.description && <Paragraphs text={f.description} className="text-sm text-parchment-700" />}
      </div>
    ))}
    {bg.grantsFeat && line('Feat', `${bg.grantsFeat.slugs.map(title).join(', ')}${bg.grantsFeat.slugs.length > 1 ? ' (one of your choice)' : ''}${bg.grantsFeat.choice ? ` (${title(bg.grantsFeat.choice)})` : ''}`)}
    {bg.skillChoices && line('Skills to choose', `${bg.skillChoices.count} of ${bg.skillChoices.from.map(skill).join(', ')}`)}
    {bg.toolProficiencies.length > 0 && line('Tools', bg.toolProficiencies.join(', '))}
    {bg.languages > 0 && line('Languages', `${bg.languages} of your choice`)}
    {bg.startingEquipment.length > 0 && line('Equipment', bg.startingEquipment.filter(e => !e.includes('\n')).join(', ') + (bg.startingGold ? `, and ${bg.startingGold} gp` : ''))}
    {bg.variants?.length ? (
      <div className="mt-3">
        <div className="text-xs font-semibold text-parchment-800 mb-1">Variants</div>
        {bg.variants.map(v => (
          <div key={v.slug} className="text-xs mb-1.5">
            <span className="font-medium text-parchment-800">{v.name}</span>
            <div className="text-parchment-600">{v.gains.join('; ')}</div>
            <div className="text-parchment-500">In place of: {v.givesUp.join('; ')}</div>
          </div>
        ))}
      </div>
    ) : null}
    <SourceBook book={bg.book} />
    </>,
  }
}

function classParts(cls: ClassDef): Parts {
  // Class and subclass features live in classData (the scraped class pages don't list them)
  const opts = CLASS_OPTIONS[cls.slug]
  const features = opts?.features?.length ? opts.features : cls.features
  const line = (label: string, text: string) => (
    <div className="text-xs text-parchment-600 mb-1"><span className="font-medium text-parchment-800">{label}: </span>{text}</div>
  )
  const featureRows = (list: { level: number; name: string; description?: string }[]) => list.map(f => (
    <div key={`${f.level}-${f.name}`} className="pl-3 border-l-2 border-parchment-200">
      <div className="flex items-center gap-2">
        <Tag className="bg-parchment-100 text-parchment-500 shrink-0">Lvl {f.level}</Tag>
        <span className="text-sm font-medium text-parchment-800">{f.name}</span>
      </div>
      {f.description && <p className="text-xs text-parchment-600 mt-0.5">{f.description}</p>}
    </div>
  ))
  return {
    title: cls.name,
    meta: <>
      <Tag className="bg-parchment-100 text-parchment-600">d{cls.hitDie}</Tag>
      {cls.spellcastingAbility && (
        <Tag className="bg-violet-100 text-violet-700">Spellcasting ({(ABILITY_LABELS[cls.spellcastingAbility] ?? cls.spellcastingAbility).toUpperCase()})</Tag>
      )}
    </>,
    body: <>
    {cls.saveProficiencies.length > 0 && line('Saving Throws', cls.saveProficiencies.map(s => ABILITY_LABELS[s] ?? s.toUpperCase()).join(', '))}
    {cls.armorProficiencies.length > 0 && line('Armor', cls.armorProficiencies.join(', '))}
    {cls.weaponProficiencies.length > 0 && line('Weapons', cls.weaponProficiencies.join(', '))}
    {cls.toolProficiencies.length > 0 && line('Tools', cls.toolProficiencies.join(', '))}
    {cls.skillChoices.length > 0 && line(`Skills (choose ${cls.numSkillChoices})`, cls.skillChoices.map(k => SKILL_LABELS[k as Skill] ?? k).join(', '))}
    {features.length > 0 && (
      <div className="mt-3 space-y-1">
        <div className="text-xs font-semibold text-parchment-800 mb-1">Class Features</div>
        {featureRows(features)}
      </div>
    )}
    {opts?.subclasses.length ? (
      <div className="mt-4">
        <div className="text-xs font-semibold text-parchment-800 mb-1">Subclasses (from level {opts.subclasses[0].level})</div>
        <div className="space-y-1">
          {opts.subclasses.map(sc => (
            <details key={sc.slug} className="rounded border border-parchment-200 px-3 py-1.5">
              <summary className="cursor-pointer text-sm font-medium text-parchment-800">{sc.name}</summary>
              {sc.description && <p className="text-xs text-parchment-600 mt-1 mb-2">{sc.description}</p>}
              <div className="space-y-1 mb-1">{featureRows(sc.features ?? [])}</div>
            </details>
          ))}
        </div>
      </div>
    ) : null}
    </>,
  }
}

const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'spells', label: 'Spells' },
  { id: 'items', label: 'Items' },
  { id: 'feats', label: 'Feats' },
  { id: 'races', label: 'Races' },
  { id: 'backgrounds', label: 'Backgrounds' },
  { id: 'classes', label: 'Classes' },
]

type ResultEntry =
  | { kind: 'spell'; data: SpellDef }
  | { kind: 'item'; data: ItemDef }
  | { kind: 'feat'; data: FeatDef }
  | { kind: 'race'; data: RaceDef }
  | { kind: 'background'; data: BackgroundDef }
  | { kind: 'class'; data: ClassDef }

const KIND_LABEL: Record<string, string> = {
  spell: 'Spell', item: 'Item', feat: 'Feat', race: 'Race', background: 'Background', class: 'Class',
}
const KIND_COLOR: Record<string, string> = {
  spell: 'bg-violet-100 text-violet-700',
  item: 'bg-amber-100 text-amber-700',
  feat: 'bg-green-100 text-green-700',
  race: 'bg-teal-100 text-teal-700',
  background: 'bg-blue-100 text-blue-700',
  class: 'bg-red-100 text-red-700',
}

const partsOf = (entry: ResultEntry): Parts =>
  entry.kind === 'spell' ? spellParts(entry.data)
    : entry.kind === 'item' ? itemParts(entry.data)
    : entry.kind === 'feat' ? featParts(entry.data)
    : entry.kind === 'race' ? raceParts(entry.data)
    : entry.kind === 'background' ? backgroundParts(entry.data)
    : classParts(entry.data)
const keyOf = (entry: ResultEntry) => `${entry.kind}-${entry.data.slug}`
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export default function Lookup() {
  const { spells, items, feats, races, backgrounds, classes, loading } = useContent()
  const [category, setCategory] = useState<Category>('all')
  const [search, setSearch] = useState('')
  // Spell filters (Spells category only)
  const [spellLevel, setSpellLevel] = useState<number | 'all'>('all')
  const [spellClass, setSpellClass] = useState('')
  const [spellSchool, setSpellSchool] = useState('')
  // The entry shown in the reading pane (wide screens) or opened in place (narrow ones)
  const [selected, setSelected] = useState<string | null>(null)

  const spellClassOptions = useMemo(() =>
    [...new Set(spells.flatMap(s => s.classLists?.length ? s.classLists : s.classes).map(c => c.toLowerCase()))].sort(),
  [spells])
  const spellSchoolOptions = useMemo(() =>
    [...new Set(spells.map(s => s.school).filter(Boolean))].sort(),
  [spells])

  const results = useMemo((): ResultEntry[] => {
    const q = search.toLowerCase().trim()
    const matches = (s: string | null | undefined) => Boolean(s?.toLowerCase().includes(q))

    const out: ResultEntry[] = []

    if (category === 'all' || category === 'spells') {
      const filtered = category === 'spells'
      for (const s of spells) {
        if (filtered && spellLevel !== 'all' && s.level !== spellLevel) continue
        if (filtered && spellClass && !(s.classLists?.length ? s.classLists : s.classes).some(c => c.toLowerCase() === spellClass)) continue
        if (filtered && spellSchool && s.school !== spellSchool) continue
        if (!q || matches(s.name) || matches(s.description) || matches(s.school ?? '') || (s.classLists ?? []).some(c => matches(c))) {
          out.push({ kind: 'spell', data: s })
        }
      }
    }
    if (category === 'all' || category === 'items') {
      // Plain gear first, then by rarity, each by name (the wiki lists them by rarity, plain gear last)
      const RARITY_ORDER = ['', 'common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact', 'varies', 'unknown']
      const rank = (r: string) => { const i = RARITY_ORDER.indexOf(r.toLowerCase()); return i < 0 ? RARITY_ORDER.length : i }
      const sorted = [...items].sort((a, b) => rank(a.rarity) - rank(b.rarity) || a.name.localeCompare(b.name))
      for (const i of sorted) {
        if (!q || matches(i.name) || matches(i.description) || matches(i.type) || matches(i.rarity)) {
          out.push({ kind: 'item', data: i })
        }
      }
    }
    if (category === 'all' || category === 'feats') {
      for (const f of feats) {
        if (!q || matches(f.name) || matches(f.description) || matches(f.prerequisite ?? '')) {
          out.push({ kind: 'feat', data: f })
        }
      }
    }
    if (category === 'all' || category === 'races') {
      for (const r of races) {
        if (!q || matches(r.name) || r.traits.some(t => matches(t))) {
          out.push({ kind: 'race', data: r })
        }
      }
    }
    if (category === 'all' || category === 'backgrounds') {
      for (const b of backgrounds) {
        if (!q || matches(b.name) || b.skillProficiencies.some(s => matches(s) || matches(SKILL_LABELS[s as Skill])) || matches(b.feature.name) || matches(b.feature.description)) {
          out.push({ kind: 'background', data: b })
        }
      }
    }
    if (category === 'all' || category === 'classes') {
      for (const c of classes) {
        const opts = CLASS_OPTIONS[c.slug]
        const features = [...(opts?.features?.length ? opts.features : c.features), ...(opts?.subclasses ?? []).flatMap(sc => [{ name: sc.name, description: sc.description ?? '' }, ...(sc.features ?? [])])]
        if (!q || matches(c.name) || features.some(f => matches(f.name) || matches(f.description))) {
          out.push({ kind: 'class', data: c })
        }
      }
    }

    if (!q) return out
    // Best matches first: the exact name, then names starting with the search, then names holding it
    const rank = (e: ResultEntry) => {
      const name = e.data.name.toLowerCase()
      return name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : 3
    }
    return out.map((e, i) => ({ e, i, r: rank(e) })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.e)
  }, [search, category, spellLevel, spellClass, spellSchool, spells, items, feats, races, backgrounds, classes])

  const PAGE = 50
  const [page, setPage] = useState(1)
  const shown = results.slice(0, page * PAGE)
  const hasMore = results.length > shown.length
  const selectedEntry = selected ? results.find(e => keyOf(e) === selected) ?? null : null
  const selectedParts = selectedEntry ? partsOf(selectedEntry) : null

  // Reset page when search/category changes
  const handleSearch = (v: string) => { setSearch(v); setPage(1) }
  const handleCategory = (c: Category) => {
    setCategory(c)
    setSearch('')
    setPage(1)
  }
  const kindBadge = (entry: ResultEntry) =>
    <span className={`text-xs rounded px-1.5 py-0.5 shrink-0 ${KIND_COLOR[entry.kind]}`}>{KIND_LABEL[entry.kind]}</span>
  const filterSelect = 'input text-xs py-1 w-auto'

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold text-parchment-800">Compendium</h1>
        <span className="text-sm text-parchment-500">{results.length.toLocaleString()} entries</span>
      </div>

      <input
        type="text"
        className="input mb-3"
        placeholder="Search across all content…"
        value={search}
        onChange={e => handleSearch(e.target.value)}
      />

      <div className="flex flex-wrap items-center gap-1.5 mb-4">
        {CATEGORIES.map(cat => (
          <button
            key={cat.id}
            type="button"
            onClick={() => handleCategory(cat.id)}
            className={`text-xs px-3 py-1 rounded-full border transition-colors font-medium ${
              category === cat.id
                ? 'bg-parchment-800 text-parchment-100 border-parchment-800'
                : 'bg-parchment-50 text-parchment-600 border-parchment-300 hover:border-parchment-500 hover:text-parchment-800'
            }`}
          >
            {cat.label}
          </button>
        ))}
        {category === 'spells' && (
          <div className="flex flex-wrap items-center gap-1.5 sm:ml-3">
            <select className={filterSelect} aria-label="Spell level" value={spellLevel}
              onChange={e => { setSpellLevel(e.target.value === 'all' ? 'all' : Number(e.target.value)); setPage(1) }}>
              <option value="all">Any level</option>
              <option value={0}>Cantrip</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(l => <option key={l} value={l}>Level {l}</option>)}
            </select>
            <select className={filterSelect} aria-label="Spell class" value={spellClass}
              onChange={e => { setSpellClass(e.target.value); setPage(1) }}>
              <option value="">Any class</option>
              {spellClassOptions.map(c => <option key={c} value={c}>{titleCase(c)}</option>)}
            </select>
            <select className={filterSelect} aria-label="Spell school" value={spellSchool}
              onChange={e => { setSpellSchool(e.target.value); setPage(1) }}>
              <option value="">Any school</option>
              {spellSchoolOptions.map(sc => <option key={sc} value={sc}>{sc}</option>)}
            </select>
            {(spellLevel !== 'all' || spellClass || spellSchool) && (
              <button type="button" className="text-xs text-parchment-500 hover:text-parchment-800 underline"
                onClick={() => { setSpellLevel('all'); setSpellClass(''); setSpellSchool(''); setPage(1) }}>Clear filters</button>
            )}
          </div>
        )}
      </div>

      {loading && <p className="text-parchment-400 text-center py-8">Loading content…</p>}

      {/* List on the left; on wide screens the chosen entry reads in the pane on the right */}
      <div className="lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-5 lg:items-start">
        <div className="space-y-1.5">
          {shown.map(entry => {
            const key = keyOf(entry)
            const isSelected = key === selected
            const parts = partsOf(entry)
            return (
              <div key={key} className={`rounded border transition-colors ${isSelected ? 'border-parchment-500 bg-parchment-50 shadow-sm' : 'border-parchment-200 hover:border-parchment-400'}`}>
                <button type="button" className="w-full text-left px-3 py-2 flex items-start gap-3"
                  aria-expanded={isSelected}
                  onClick={() => setSelected(isSelected ? null : key)}>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-parchment-900">{parts.title}</span>
                      {parts.meta}
                    </div>
                  </div>
                  {category === 'all' && kindBadge(entry)}
                  <span className="text-parchment-400 text-xs shrink-0 mt-0.5 lg:hidden">{isSelected ? '▲' : '▼'}</span>
                </button>
                {/* Narrow screens open the entry in place */}
                {isSelected && (
                  <div className="lg:hidden px-3 pb-3 border-t border-parchment-100 pt-2">{parts.body}</div>
                )}
              </div>
            )
          })}

          {!loading && results.length === 0 && search && (
            <p className="text-parchment-400 text-center py-8">No results for "{search}"</p>
          )}
          {!loading && results.length === 0 && !search && category === 'spells' && (
            <p className="text-parchment-400 text-center py-8">No spells match these filters.</p>
          )}
          {!loading && results.length === 0 && !search && category !== 'spells' && (
            <p className="text-parchment-400 text-center py-8">
              No content loaded. Run <code className="bg-parchment-100 rounded px-1">npm run scrape</code> first.
            </p>
          )}

          {hasMore && (
            <button
              type="button"
              onClick={() => setPage(p => p + 1)}
              className="w-full py-2 text-sm text-parchment-500 hover:text-parchment-800 border border-parchment-200 hover:border-parchment-400 rounded transition-colors"
            >
              Show more ({results.length - shown.length} remaining)
            </button>
          )}
        </div>

        <aside className="hidden lg:block card sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto">
          {selectedEntry && selectedParts ? (
            <>
              <div className="flex items-start gap-2 mb-2">
                <h2 className="text-xl font-bold text-parchment-900 flex-1">{selectedParts.title}</h2>
                {kindBadge(selectedEntry)}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mb-3">{selectedParts.meta}</div>
              <div className="border-t border-parchment-100 pt-3">{selectedParts.body}</div>
            </>
          ) : (
            <p className="text-sm text-parchment-400 text-center py-10">Choose an entry to read it here.</p>
          )}
        </aside>
      </div>
    </div>
  )
}
