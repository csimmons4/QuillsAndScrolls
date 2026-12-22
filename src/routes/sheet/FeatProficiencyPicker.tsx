import { SKILLS, SKILL_LABELS } from '../../character/model'
import type { FeatDef } from '../../content/loaders'
import { ARTISAN_TOOLS, GAMING_SETS, MARTIAL_WEAPONS, MUSICAL_INSTRUMENTS, OTHER_TOOLS, WEAPON_NAMES, profKey } from '../../character/proficiencies'
import { LANGUAGES_EXOTIC, LANGUAGES_STANDARD } from '../../data/raceData'
import { featProficiencySlots, type FeatProfSlot } from '../../character/featProficiencies'

const TOOL_GROUPS = [["Artisan's tools", ARTISAN_TOOLS], ['Instruments', MUSICAL_INSTRUMENTS], ['Gaming sets', GAMING_SETS], ['Other tools', OTHER_TOOLS]] as const
const SIMPLE = WEAPON_NAMES.filter(w => !MARTIAL_WEAPONS.includes(w))

/** What the character already has, by kind: skills by key, the rest by profKey */
export interface ProficienciesHad { skills: Set<string>; tools: Set<string>; languages: Set<string>; weapons: Set<string> }

/** The proficiencies a feat lets the player choose (Skilled's three, Linguist's languages, Weapon
 *  Master's weapons), one select each, on the feat's card. Saved as featuresChosen `featprof-<slug>`. */
export function FeatProficiencyPicker({ feat, picks, have, onChange }: {
  feat: FeatDef
  picks: string[]
  have: ProficienciesHad
  onChange: (next: string[]) => void
}) {
  const slots = featProficiencySlots(feat)
  if (!slots.length) return null
  const done = slots.filter((_, i) => picks[i]).length
  const set = (i: number, value: string) => onChange(slots.map((_, j) => j === i ? value : picks[j] ?? ''))
  // Offer only what the character doesn't have yet (a slot keeps showing its own pick)
  const open = (value: string, current: string) => {
    if (value === current) return true
    const [kind, name] = [value.slice(0, value.indexOf(':')), value.slice(value.indexOf(':') + 1)]
    if (picks.includes(value)) return false
    return kind === 'skill' ? !have.skills.has(name)
      : kind === 'tool' ? !have.tools.has(profKey(name))
      : kind === 'lang' ? !have.languages.has(profKey(name))
      : !have.weapons.has(profKey(name))
  }
  const skillOptions = (from: string[] | undefined, current: string) => (from ?? [...SKILLS]).map(s => `skill:${s}`).filter(v => open(v, current))
    .map(v => <option key={v} value={v}>{SKILL_LABELS[v.slice(6) as keyof typeof SKILL_LABELS] ?? v.slice(6)}</option>)
  const toolGroups = (artisan: boolean, current: string) => (artisan ? TOOL_GROUPS.slice(0, 1) : TOOL_GROUPS).map(([group, list]) => (
    <optgroup key={group} label={group}>
      {list.map(t => `tool:${t}`).filter(v => open(v, current)).map(v => <option key={v} value={v}>{v.slice(5)}</option>)}
    </optgroup>
  ))
  const options = (slot: FeatProfSlot, current: string) => {
    switch (slot.kind) {
      case 'skill': return skillOptions(slot.from, current)
      case 'tool': return toolGroups(!!slot.artisan, current)
      case 'skill-or-tool': return [<optgroup key="skills" label="Skills">{skillOptions(undefined, current)}</optgroup>, ...toolGroups(false, current)]
      case 'language': return [['Standard', LANGUAGES_STANDARD], ['Exotic', LANGUAGES_EXOTIC]].map(([group, list]) => (
        <optgroup key={group as string} label={group as string}>
          {(list as string[]).map(l => `lang:${l}`).filter(v => open(v, current)).map(v => <option key={v} value={v}>{v.slice(5)}</option>)}
        </optgroup>
      ))
      case 'weapon': return [['Simple', SIMPLE], ['Martial', MARTIAL_WEAPONS]].map(([group, list]) => (
        <optgroup key={group as string} label={group as string}>
          {(list as string[]).map(w => `weapon:${w}`).filter(v => open(v, current)).map(v => <option key={v} value={v}>{v.slice(7)}</option>)}
        </optgroup>
      ))
    }
  }
  const what: Record<FeatProfSlot['kind'], string> = { skill: 'a skill', tool: 'a tool', 'skill-or-tool': 'a skill or tool', language: 'a language', weapon: 'a weapon' }
  return (
    <div className={`mt-2 p-2 rounded border ${done < slots.length ? 'border-amber-200 bg-amber-50' : 'border-parchment-200'}`}>
      <p className={`text-xs mb-1.5 ${done < slots.length ? 'text-amber-700' : 'text-parchment-600'}`}>
        Proficiencies: {done} of {slots.length}{done < slots.length ? `, choose ${slots.length - done} more` : ''}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {slots.map((slot, i) => {
          const current = picks[i] ?? ''
          return (
            <select key={i} className={`input py-0.5 text-xs w-auto ${current ? '' : 'border-amber-300'}`} value={current}
              aria-label={`${feat.name}: ${what[slot.kind]} (${i + 1} of ${slots.length})`}
              onChange={e => set(i, e.target.value)}>
              <option value="">Choose {what[slot.kind]}…</option>
              {options(slot, current)}
            </select>
          )
        })}
      </div>
    </div>
  )
}
