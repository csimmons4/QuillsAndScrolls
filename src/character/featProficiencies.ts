import type { Character } from './model'
import type { FeatDef } from '../content/loaders'
import { profKey } from './proficiencies'
import { subclassChoiceEffects } from '../data/subclassChoices'

/** featuresChosen key prefix for what a feat's proficiencies went to: `featprof-<feat slug>` → one
 *  entry per slot, `skill:<skill key>`, `tool:<name>`, `lang:<name>` or `weapon:<name>` ('' = not yet) */
export const FEAT_PROF_KEY = 'featprof-'

/** One proficiency a feat lets the player choose */
export type FeatProfSlot =
  | { kind: 'skill'; from?: string[] }
  | { kind: 'tool'; artisan?: boolean }
  | { kind: 'skill-or-tool' }
  | { kind: 'language' }
  | { kind: 'weapon' }

/** The proficiencies a feat asks the player to choose, one slot each (Skilled: three skills or tools) */
export function featProficiencySlots(feat: FeatDef | undefined): FeatProfSlot[] {
  const g = feat?.grantsProficiencies
  if (!g) return []
  const n = (count: number | undefined, slot: FeatProfSlot) => Array.from({ length: count ?? 0 }, () => slot)
  return [
    ...n(g.skillsOrTools, { kind: 'skill-or-tool' }),
    ...n(g.skills, { kind: 'skill', ...(g.skillsFrom ? { from: g.skillsFrom } : {}) }),
    ...n(g.tools, { kind: 'tool', ...(g.toolKind === 'artisan' ? { artisan: true } : {}) }),
    ...n(g.languages, { kind: 'language' }),
    ...n(g.weapons, { kind: 'weapon' }),
  ]
}

/** What the player chose for each feat's proficiency slots, by feat slug */
export function featProficiencyPicks(char: Pick<Character, 'featuresChosen'>): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const fc of char.featuresChosen) {
    if (fc.key.startsWith(FEAT_PROF_KEY)) out[fc.key.slice(FEAT_PROF_KEY.length)] = Array.isArray(fc.value) ? fc.value : [fc.value]
  }
  return out
}

export interface FeatProficiency { name: string; feat: string }

/** Every proficiency the character's feats give, fixed (Chef's cook's utensils, Gunner's firearms) or
 *  chosen on the feat's card. They count without being stored on the character, and go away with the feat. */
export function featProficiencies(char: Pick<Character, 'featuresChosen'>, feats: FeatDef[], featSlugs: string[]) {
  const picks = featProficiencyPicks(char)
  const out = { skills: [] as FeatProficiency[], tools: [] as FeatProficiency[], languages: [] as FeatProficiency[], weapons: [] as FeatProficiency[] }
  for (const slug of new Set(featSlugs)) {
    const feat = feats.find(f => f.slug === slug)
    if (!feat) continue
    const g = feat.grantsProficiencies
    for (const t of g?.toolsFixed ?? []) out.tools.push({ name: t, feat: feat.name })
    for (const l of g?.languagesFixed ?? []) out.languages.push({ name: l, feat: feat.name })
    for (const w of g?.weaponsFixed ?? []) out.weapons.push({ name: w, feat: feat.name })
    const slots = featProficiencySlots(feat)
    for (const [i, pick] of (picks[slug] ?? []).entries()) {
      if (i >= slots.length) break
      const m = pick.match(/^(skill|tool|lang|weapon):(.+)$/)
      if (!m) continue
      const list = m[1] === 'skill' ? out.skills : m[1] === 'tool' ? out.tools : m[1] === 'lang' ? out.languages : out.weapons
      list.push({ name: m[2], feat: feat.name })
    }
  }
  return out
}

/** Every proficiency the character's feats and subclass choices give (Linguist's languages, Kensei
 *  weapons, Student of War's tools), `feat` naming what gives each */
export function grantedProficiencies(char: Pick<Character, 'featuresChosen' | 'classes'>, feats: FeatDef[], featSlugs: string[]) {
  const fp = featProficiencies(char, feats, featSlugs)
  const sc = subclassChoiceEffects(char)
  const as = (list: { name: string; source: string }[]) => list.map(g => ({ name: g.name, feat: g.source }))
  return { skills: [...fp.skills, ...as(sc.skills)], tools: [...fp.tools, ...as(sc.tools)], languages: [...fp.languages, ...as(sc.languages)], weapons: [...fp.weapons, ...as(sc.weapons)] }
}

/** The character with the tools, languages and weapons its feats and subclass choices give (not
 *  their skills: skillCharOf adds those), for proficiency checks and lists */
export function withFeatProficiencies<C extends Pick<Character, 'featuresChosen' | 'classes' | 'toolProficiencies' | 'languages' | 'weaponProficiencies'>>(char: C, feats: FeatDef[], featSlugs: string[]): C {
  const fp = grantedProficiencies(char, feats, featSlugs)
  if (!fp.tools.length && !fp.languages.length && !fp.weapons.length) return char
  const add = (have: string[], more: FeatProficiency[]) => {
    const keys = new Set(have.map(profKey))
    return [...have, ...more.map(p => p.name).filter(n => { const k = profKey(n); if (keys.has(k)) return false; keys.add(k); return true })]
  }
  return {
    ...char,
    toolProficiencies: add(char.toolProficiencies, fp.tools),
    languages: add(char.languages, fp.languages),
    weaponProficiencies: add(char.weaponProficiencies, fp.weapons),
  }
}
