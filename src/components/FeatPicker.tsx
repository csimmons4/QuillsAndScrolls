import { useState, useRef, useLayoutEffect } from 'react'
import type { FeatDef } from '../content/loaders'
import { useContent } from '../content/ContentProvider'

export function cleanFeatDesc(raw: string | undefined): string {
  if (!raw) return ''
  // The scraper reads a feat's source and prerequisite into their own fields; only text that still
  // opens with them (older data, pasted homebrew) needs them cut off
  if (!/^\s*(Sour?ces?|Prerequisites?)\s*:/i.test(raw)) return raw.trim()
  const match = raw.match(
    /\b(You\s+(?:have|gain|can|are|may|must)|Whenever\s+|When\s+(?:you|a\s)|Choose\s+|As a bonus|Once\s+(?:per|on)|While\s+|Your\s+|Starting\s+|Each\s+|Through\s+|By\s+|This\s+feat|Prerequisite[s]?:)/i
  )
  if (match?.index && match.index < 350) return raw.slice(match.index).trim()
  return raw
}

export function FeatEffectBadges({ slug }: { slug: string }) {
  const { feats } = useContent()
  const effect = feats.find(f => f.slug === slug)
  if (!effect) return null
  const badges: { label: string; color: string }[] = []
  if (effect.abilityScoreIncrease)      badges.push({ label: `+1 ${effect.abilityScoreIncrease.from.map(a => a.toUpperCase()).join('/')}`, color: 'bg-blue-50 text-blue-700' })
  if (effect.initiativeBonus)           badges.push({ label: `+${effect.initiativeBonus} Initiative`,          color: 'bg-blue-100 text-blue-700' })
  if (effect.speedBonus)                badges.push({ label: `+${effect.speedBonus}ft Speed`,                  color: 'bg-green-100 text-green-700' })
  if (effect.hpBonusPerLevel)           badges.push({ label: `+${effect.hpBonusPerLevel} HP/level`,            color: 'bg-red-100 text-red-700' })
  if (effect.passivePerceptionBonus)    badges.push({ label: `+${effect.passivePerceptionBonus} Passive Perc.`, color: 'bg-parchment-100 text-parchment-700' })
  if (effect.passiveInvestigationBonus) badges.push({ label: `+${effect.passiveInvestigationBonus} Passive Inv.`, color: 'bg-parchment-100 text-parchment-700' })
  if (effect.naturalArmorBase)          badges.push({ label: `Natural Armor (${effect.naturalArmorBase}+DEX)`, color: 'bg-parchment-100 text-parchment-700' })
  if (effect.concentrationAdvantage)    badges.push({ label: 'Adv. on Concentration',                          color: 'bg-amber-100 text-amber-700' })
  if (effect.grantedExpertise)          badges.push({ label: `Expertise ×${effect.grantedExpertise}`,          color: 'bg-indigo-100 text-indigo-700' })
  effect.resistances?.forEach(r =>      badges.push({ label: `Resist: ${r}`,                                   color: 'bg-blue-100 text-blue-700' }))
  effect.immunities?.forEach(r =>       badges.push({ label: `Immune: ${r}`,                                   color: 'bg-purple-100 text-purple-700' }))
  effect.conditionImmunities?.forEach(r => badges.push({ label: `Immune: ${r}`,                               color: 'bg-purple-100 text-purple-700' }))
  const granted = [...(effect.grantedCantrips ?? []), ...(effect.grantedSpells ?? [])]
  if (badges.length === 0 && !granted.length) return null
  return (
    <div className="flex flex-wrap gap-1 mt-1">
      {badges.map(b => (
        <span key={b.label} className={`text-xs rounded px-1.5 py-0.5 font-medium ${b.color}`}>{b.label}</span>
      ))}
      {granted.map(s => (
        <span key={s.slug} className="text-xs bg-indigo-100 text-indigo-700 rounded px-1.5 py-0.5">
          {s.name}{s.usesPerLongRest ? ` (${s.usesPerLongRest}/LR)` : s.level === 0 ? '' : ' (at will)'}
        </span>
      ))}
    </div>
  )
}

// ── Inner card (needs its own ref + layout effect) ─────────────────────────

/** What a feat's prerequisites are checked against: the race (and subrace), and the ability
 *  scores once they're known (Level Up; the Creator picks a race's feat before the scores) */
export interface FeatCheck {
  race?: { slug: string; name: string; size?: string; subraceSlug?: string; subraceName?: string }
  scores?: Partial<Record<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha', number>>
}

const ABILITY_WORDS: Record<string, 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'> = {
  strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha',
}
const RACE_WORDS = new Set(['dwarf', 'elf', 'gnome', 'halfling', 'half-elf', 'half-orc', 'human', 'dragonborn', 'tiefling'])

/** "Elf (drow)", "Dwarf or a Small race", "Half-Elf, Half-Orc or Human": met by any one of them.
 *  Null when the prerequisite isn't only races, so it isn't checked. */
function raceUnmet(prereq: string, race: NonNullable<FeatCheck['race']>): string | null {
  const parts = prereq.split(/,\s*|\s+or\s+/).map(t => t.trim().replace(/^a\s+/i, '')).filter(Boolean)
  const parsed = parts.map(t => t.match(/^([A-Za-z-]+(?: [A-Za-z-]+)?)(?:\s*\(([^)]+)\))?$/))
  const isRace = (m: RegExpMatchArray | null) => !!m && (RACE_WORDS.has(m[1].toLowerCase()) || /^small race$/i.test(m[1]))
  if (!parsed.length || !parsed.every(isRace)) return null
  const sub = `${race.subraceSlug ?? ''} ${race.subraceName ?? ''}`.toLowerCase()
  const met = parsed.some(m => {
    const base = m![1].toLowerCase(), detail = m![2]?.toLowerCase()
    if (base === 'small race') return /small/i.test(race.size ?? '')
    // A Deep Gnome is a gnome, a Duergar a dwarf (MotM gives them their own entries)
    const isBase = race.slug === base || (race.slug.endsWith(`-${base}`) && !race.slug.startsWith('half-')) || (base === 'gnome' && race.slug === 'deep-gnome') || (base === 'dwarf' && race.slug === 'duergar')
    if (!isBase) return false
    if (!detail) return true
    return sub.includes(detail) || race.slug === detail.replace(/\s+/g, '-') || (detail === 'drow' && sub.includes('dark-elf'))
  })
  return met ? null : `Needs to be ${parts.length > 1 ? 'one of: ' : 'a '}${prereq}`
}

/**
 * Why a character can't take a feat yet: a level it hasn't reached or a feat it doesn't have
 * ("4th Level, Strike of the Giants (Fire Strike) Feat"), a race it isn't, or an ability score
 * under 13. Other prerequisites (spellcasting, a proficiency, a campaign) are shown on the card for
 * the player to check, not enforced.
 */
export function featUnmet(feat: FeatDef, level: number, ownedFeatNames: string[], check: FeatCheck = {}): string | null {
  const p = feat.prerequisite ?? ''
  const lv = p.match(/(\d+)(?:st|nd|rd|th) level/i)
  if (lv && level < Number(lv[1])) return `Needs character level ${lv[1]}`
  const needs = p.match(/([A-Z][^,]*?)(?:\s*\([^)]*\))?\s+Feat\b/)
  if (needs && !ownedFeatNames.some(n => n.toLowerCase() === needs[1].trim().toLowerCase())) return `Needs the ${needs[1].trim()} feat`
  const score = p.match(/^([A-Za-z]+)(?: or ([A-Za-z]+))?(?: of)? 13 or higher$/i)
  if (score && check.scores) {
    const abilities = [score[1], score[2]].filter(Boolean).map(w => ABILITY_WORDS[w!.toLowerCase()])
    if (abilities.every(Boolean) && !abilities.some(a => (check.scores![a!] ?? 0) >= 13)) return `Needs ${p.replace(/ of 13/, ' 13')}`
  }
  if (check.race && p) return raceUnmet(p, check.race)
  return null
}

interface PickerCardProps {
  feat: FeatDef
  selected: boolean
  onClick: () => void
  /** Why it can't be taken (featUnmet): shown, and the card can't be chosen */
  unmet?: string | null
}

function PickerCard({ feat, selected, onClick, unmet }: PickerCardProps) {
  const ref = useRef<HTMLDivElement>(null)
  const effect = feat
  const description = cleanFeatDesc(feat.description)
  const hasStructured = !!(
    effect.notes?.length || effect.initiativeBonus || effect.speedBonus ||
    effect.hpBonusPerLevel || effect.concentrationAdvantage || effect.grantedExpertise ||
    effect.resistances?.length || effect.immunities?.length || effect.conditionImmunities?.length ||
    effect.grantedCantrips?.length || effect.grantedSpells?.length
  )

  // After the card expands (DOM committed), scroll it into view within its container.
  useLayoutEffect(() => {
    if (selected && ref.current) {
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [selected])

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={unmet && !selected ? -1 : 0}
      aria-pressed={selected}
      aria-disabled={!!unmet && !selected}
      onClick={() => { if (!unmet || selected) onClick() }}
      onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && (!unmet || selected)) { e.preventDefault(); onClick() } }}
      className={`p-2.5 rounded border transition-colors ${
        selected ? 'border-parchment-500 bg-parchment-50 cursor-pointer'
          : unmet ? 'border-parchment-100 opacity-50 cursor-not-allowed'
          : 'border-parchment-100 hover:border-parchment-400 cursor-pointer'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-sm">{feat.name}</span>
            {feat.prerequisite && (
              <span className="text-xs bg-amber-100 text-amber-700 rounded px-1.5 py-0.5">
                Req: {feat.prerequisite}
              </span>
            )}
          </div>
          {unmet && <div className="text-xs text-red-700 mt-0.5">{unmet}</div>}
          <FeatEffectBadges slug={feat.slug} />
          {selected && (
            <div className="mt-2 pt-2 border-t border-parchment-200">
              {effect.notes && effect.notes.length > 0 && (
                <ul className="text-xs text-parchment-700 list-disc list-inside space-y-0.5 mb-1">
                  {effect.notes.map(n => <li key={n}>{n}</li>)}
                </ul>
              )}
              {description && (
                <p className="text-xs text-parchment-500 leading-relaxed whitespace-pre-line">
                  {description.slice(0, 600)}{description.length > 600 ? '…' : ''}
                </p>
              )}
            </div>
          )}
          {!selected && !hasStructured && description && (
            <p className="text-xs text-parchment-400 mt-0.5 truncate">{description}</p>
          )}
        </div>
        {selected && <span aria-hidden className="pick-tick w-4 h-4 shrink-0 mt-0.5" />}
      </div>
    </div>
  )
}

// ── Public component ───────────────────────────────────────────────────────

interface FeatPickerProps {
  feats: FeatDef[]
  value: string
  onChange: (slug: string) => void
  /** Max-height class for the scrollable list, defaults to max-h-80 */
  maxHeightClass?: string
  /** The character's level once the feat is taken, the feats it has, its race and scores: feats
   *  needing more can't be chosen (featUnmet) */
  level?: number
  ownedFeatNames?: string[]
  check?: FeatCheck
}

/** Searchable selectable feat card list. Click a card to select; click again to deselect. */
export function FeatPicker({ feats, value, onChange, maxHeightClass = 'max-h-80', level, ownedFeatNames = [], check }: FeatPickerProps) {
  const [search, setSearch] = useState('')

  // Guard against malformed entries (e.g. an overlay-added feat missing a name)
  // so a single bad row can't crash name-based search and blank the page.
  const named = feats.filter(f => f.name)
  const filtered = named.filter(f => {
    if (!search) return true
    const q = search.toLowerCase()
    return (
      f.name.toLowerCase().includes(q) ||
      (f.prerequisite?.toLowerCase().includes(q) ?? false) ||
      (f.description?.toLowerCase().includes(q) ?? false)
    )
  })

  return (
    <div>
      <input
        className="input mb-2"
        placeholder="Search feats by name, prerequisite, or description…"
        value={search}
        onChange={e => setSearch(e.target.value)}
      />
      <div className={`space-y-1.5 overflow-y-auto pr-1 scroll-hint ${maxHeightClass}`}>
        {filtered.map(f => (
          <PickerCard
            key={f.slug}
            feat={f}
            selected={value === f.slug}
            unmet={level === undefined ? null : featUnmet(f, level, ownedFeatNames, check)}
            onClick={() => onChange(value === f.slug ? '' : f.slug)}
          />
        ))}
        {filtered.length === 0 && (
          <p className="text-xs text-parchment-400 text-center py-4">No feats match "{search}"</p>
        )}
      </div>
      {value && (
        <p className="text-sm text-parchment-600 mt-2">
          Selected: <strong>{feats.find(f => f.slug === value)?.name}</strong>
        </p>
      )}
    </div>
  )
}
