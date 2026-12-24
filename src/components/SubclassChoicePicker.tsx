import { SKILL_LABELS } from '../character/model'
import type { SpellDef } from '../content/loaders'
import { ARTISAN_TOOLS, GAMING_SETS, MUSICAL_INSTRUMENTS, OTHER_TOOLS, profKey } from '../character/proficiencies'
import { LANGUAGES_EXOTIC, LANGUAGES_STANDARD } from '../data/raceData'
import type { SubclassChoice } from '../data/subclassChoices'

/** What the character already has: skills by key, the rest by profKey, spells by slug */
export interface AlreadyHas { skills: Set<string>; tools: Set<string>; languages: Set<string>; weapons: Set<string>; spells: Set<string> }

const TOOL_GROUPS = [["Artisan's tools", ARTISAN_TOOLS], ['Instruments', MUSICAL_INSTRUMENTS], ['Gaming sets', GAMING_SETS], ['Other tools', OTHER_TOOLS]] as const
const skillLabel = (s: string) => SKILL_LABELS[s as keyof typeof SKILL_LABELS] ?? s

/** One subclass choice (Blessings of Knowledge's skills, Kensei weapons, Arcane Shot options): toggle
 *  buttons for a short list, a select per pick for a long one. Amber until all are chosen. */
export function SubclassChoicePicker({ choice, count, picks, has, spells, onChange }: {
  choice: SubclassChoice
  count: number
  picks: string[]
  has: AlreadyHas
  spells: SpellDef[]
  onChange: (next: string[]) => void
}) {
  const short = picks.length < count
  const header = (
    <p className={`text-xs mb-1.5 ${short ? 'text-amber-700' : 'text-parchment-600'}`}>
      <span className="font-semibold">{choice.feature}</span>: {choice.label} · {picks.length} of {count}{short ? `, choose ${count - picks.length} more` : ''}
    </p>
  )
  const box = (body: React.ReactNode) => (
    <div className={`p-2 rounded border ${short ? 'border-amber-200 bg-amber-50' : 'border-parchment-200'}`} data-choice={choice.key}>
      {header}{body}
    </div>
  )

  // A short list: toggle buttons
  const toggles = (items: { key: string; name: string; title?: string; had?: boolean }[]) => box(
    <div className="flex flex-wrap gap-1">
      {items.map(o => {
        const on = picks.includes(o.key)
        // With only one to choose, picking another swaps it
        const full = !on && picks.length >= count && count > 1
        return (
          <button key={o.key} type="button" aria-pressed={on} disabled={full || (!on && o.had)}
            title={!on && o.had ? 'You already have it' : full ? `You know ${count}; drop one to choose another` : o.title}
            onClick={() => onChange(on ? picks.filter(k => k !== o.key) : count === 1 ? [o.key] : [...picks, o.key])}
            className={`text-xs rounded px-2 py-0.5 border transition-colors ${on ? 'bg-indigo-100 border-indigo-300 text-indigo-700 font-semibold' : 'border-parchment-300 text-parchment-700 hover:bg-parchment-100 disabled:opacity-40 disabled:hover:bg-transparent'}`}
          >{on ? '✓ ' : ''}{o.name}</button>
        )
      })}
    </div>,
  )

  // A long list: one select per pick
  const selects = (what: string, options: (current: string) => React.ReactNode) => box(
    <div className="flex flex-wrap gap-1.5">
      {Array.from({ length: count }, (_, i) => {
        const current = picks[i] ?? ''
        return (
          <select key={i} className={`input py-0.5 text-xs w-auto ${current ? '' : 'border-amber-300'}`} value={current}
            aria-label={`${choice.feature}: ${what} (${i + 1} of ${count})`}
            onChange={e => { const next = [...picks]; next[i] = e.target.value; onChange(next.filter(Boolean)) }}>
            <option value="">Choose {what}…</option>
            {options(current)}
          </select>
        )
      })}
    </div>,
  )
  const open = (value: string, current: string) => value === current || !picks.includes(value)

  switch (choice.kind) {
    case 'option':
      return toggles((choice.options ?? []).map(o => ({ key: o.key, name: o.name, title: o.description })))
    case 'skill':
      return toggles((choice.from ?? []).map(s => ({ key: s, name: skillLabel(s), had: has.skills.has(s) })))
    case 'weapon':
      return toggles((choice.from ?? []).map(w => ({ key: w, name: w, had: has.weapons.has(profKey(w)) })))
    case 'cantrip': {
      if (choice.from) return toggles(choice.from.map(slug => ({ key: slug, name: spells.find(s => s.slug === slug)?.name ?? slug, had: has.spells.has(slug) })))
      const list = spells.filter(s => s.level === 0 && (choice.spellList === 'any' || (s.classLists ?? []).includes(choice.spellList ?? '')))
        .sort((a, b) => a.name.localeCompare(b.name))
      return selects('a cantrip', current => list.filter(s => open(s.slug, current) && (s.slug === current || !has.spells.has(s.slug)))
        .map(s => <option key={s.slug} value={s.slug}>{s.name}</option>))
    }
    case 'language':
      return selects('a language', current => [['Standard', LANGUAGES_STANDARD], ['Exotic', LANGUAGES_EXOTIC]].map(([group, list]) => (
        <optgroup key={group as string} label={group as string}>
          {(list as string[]).filter(l => open(l, current) && (l === current || !has.languages.has(profKey(l)))).map(l => <option key={l} value={l}>{l}</option>)}
        </optgroup>
      )))
    case 'tool': {
      if (choice.from) return toggles(choice.from.map(t => ({ key: t, name: t, had: has.tools.has(profKey(t)) })))
      const groups = choice.artisan ? TOOL_GROUPS.slice(0, 1) : choice.gaming ? TOOL_GROUPS.slice(2, 3) : TOOL_GROUPS
      return selects(choice.artisan ? "artisan's tools" : choice.gaming ? 'a gaming set' : 'a tool', current => groups.map(([group, list]) => (
        <optgroup key={group} label={group}>
          {list.filter(t => open(t, current) && (t === current || !has.tools.has(profKey(t)))).map(t => <option key={t} value={t}>{t}</option>)}
        </optgroup>
      )))
    }
    case 'skill-or-language':
      return selects('a skill or language', current => [
        <optgroup key="skills" label="Skills">
          {(choice.from ?? []).map(s => `skill:${s}`).filter(v => open(v, current) && (v === current || !has.skills.has(v.slice(6))))
            .map(v => <option key={v} value={v}>{skillLabel(v.slice(6))}</option>)}
        </optgroup>,
        ...[['Standard languages', LANGUAGES_STANDARD], ['Exotic languages', LANGUAGES_EXOTIC]].map(([group, list]) => (
          <optgroup key={group as string} label={group as string}>
            {(list as string[]).map(l => `lang:${l}`).filter(v => open(v, current) && (v === current || !has.languages.has(profKey(v.slice(5)))))
              .map(v => <option key={v} value={v}>{v.slice(5)}</option>)}
          </optgroup>
        )),
      ])
  }
}
