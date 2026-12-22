import type { FeatDef, FeatSpell } from '../content/loaders'
import type { Ability, Character } from './model'
import { profBonus, type ClassResource } from './derive'
import { FEAT_ABILITY_KEY, FEAT_CHOICE_KEY, FEAT_PICKS_KEY, withFeatClassChoice } from './grants'

export interface FeatBonuses {
  initiativeBonus: number
  speedBonus: number
  passivePerceptionBonus: number
  passiveInvestigationBonus: number
  hpBonusPerLevel: number
  naturalArmorBase: number
  concentrationAdvantage: boolean
  grantedCantrips: FeatSpell[]
  grantedSpells: FeatSpell[]
  resistances: string[]
  immunities: string[]
  conditionImmunities: string[]
  advantages: string[]
  notes: Array<{ featSlug: string; lines: string[] }>
}

/** Aggregate passive mechanical bonuses from a character's feats. Feats come
 *  pre-merged from `useContent().feats` so the overlay has already been applied. */
/** The option picked for each choice feat (feat slug → option key) */
export function featChoicesOf(char: Pick<Character, 'featuresChosen'>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of char.featuresChosen) {
    if (f.key.startsWith(FEAT_CHOICE_KEY) && typeof f.value === 'string') out[f.key.slice(FEAT_CHOICE_KEY.length)] = f.value
  }
  return out
}

/** The options picked for each feat with `picks` (feat slug → option keys) */
export function featPicksOf(char: Pick<Character, 'featuresChosen'>): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const f of char.featuresChosen) {
    if (f.key.startsWith(FEAT_PICKS_KEY)) out[f.key.slice(FEAT_PICKS_KEY.length)] = Array.isArray(f.value) ? f.value : [f.value]
  }
  return out
}

/** How many options a feat's `picks` allows at this character's level */
export function featPickCount(feat: FeatDef, char: Character): number {
  const count = feat.picks?.count ?? 0
  return count === 'half-pb' ? Math.floor(profBonus(char) / 2) : count
}

/** A feat as it applies to this character: with the option they picked, if it has one, and the
 *  spells and uses of the options picked from its `picks` */
export function featWithChoice(feat: FeatDef, choices: Record<string, string>, picks: Record<string, string[]> = {}): FeatDef {
  const chosen = feat.choice && choices[feat.slug] ? withFeatClassChoice(feat, choices[feat.slug]) : feat
  const picked = feat.picks?.options.filter(o => picks[feat.slug]?.includes(o.key)) ?? []
  if (!picked.length) return chosen
  return {
    ...chosen,
    grantedCantrips: [...(chosen.grantedCantrips ?? []), ...picked.flatMap(o => o.grantedCantrips ?? [])],
    grantedSpells: [...(chosen.grantedSpells ?? []), ...picked.flatMap(o => o.grantedSpells ?? [])],
    uses: [...(chosen.uses ?? []), ...picked.flatMap(o => o.uses ?? [])],
  }
}

/** The abilities a feat lets the player cast its spells with (`spellAbilityChoice`) */
export function featAbilityOptions(feat: FeatDef): Ability[] {
  const c = feat.spellAbilityChoice
  return c === 'increased' ? (feat.abilityScoreIncrease?.from ?? []) as Ability[] : c === 'any' ? ['int', 'wis', 'cha'] : []
}

/** What a feat's spells are cast with for this character: the feat's own (Drow High Magic: CHA), the
 *  option taken with it (Rune Shaper), the ability picked for it or its +1 went to, or another feat's
 *  (the Adept of the Robes feats). Undefined when it's a class's (Magic Initiate) or isn't picked yet. */
export function featSpellAbility(feat: FeatDef, char: Pick<Character, 'featuresChosen'>, feats: FeatDef[], seen: string[] = []): Ability | undefined {
  const own = featWithChoice(feat, featChoicesOf(char)).spellAbility
  if (own) return own
  const c = feat.spellAbilityChoice
  if (c && typeof c === 'object') {
    const other = feats.find(f => f.slug === c.sameAs)
    return other && !seen.includes(other.slug) ? featSpellAbility(other, char, feats, [...seen, feat.slug]) : undefined
  }
  const v = char.featuresChosen.find(f => f.key === `${FEAT_ABILITY_KEY}${feat.slug}`)?.value
  return typeof v === 'string' && featAbilityOptions(feat).includes(v as Ability) ? v as Ability : undefined
}

/** The limited uses a character's feats give, tracked like class resources (classSlug `feat`) */
export function featResources(char: Character, featSlugs: string[], feats: FeatDef[]): ClassResource[] {
  const choices = featChoicesOf(char)
  const picks = featPicksOf(char)
  const pb = profBonus(char)
  const out: ClassResource[] = []
  for (const slug of new Set(featSlugs)) {
    const f = feats.find(x => x.slug === slug)
    if (!f) continue
    for (const u of featWithChoice(f, choices, picks).uses ?? []) {
      const max = u.max === 'pb' ? pb : u.max
      out.push({ key: `feat:${u.key}`, name: u.name, current: Math.min(max, char.classResources?.[`feat:${u.key}`] ?? max), max, recharge: u.recharge, classSlug: 'feat' })
    }
  }
  return out
}

export function sumFeatBonuses(featSlugs: string[], feats: FeatDef[], choices: Record<string, string> = {}, picks: Record<string, string[]> = {}): FeatBonuses {
  const out: FeatBonuses = {
    initiativeBonus: 0, speedBonus: 0, passivePerceptionBonus: 0,
    passiveInvestigationBonus: 0, hpBonusPerLevel: 0, naturalArmorBase: 0,
    concentrationAdvantage: false,
    grantedCantrips: [], grantedSpells: [],
    resistances: [], immunities: [],
    conditionImmunities: [], advantages: [],
    notes: [],
  }
  const bySlug = new Map(feats.map(f => [f.slug, f] as const))
  for (const slug of featSlugs) {
    const def = bySlug.get(slug)
    if (!def) continue
    const f = featWithChoice(def, choices, picks)
    out.initiativeBonus += f.initiativeBonus ?? 0
    out.speedBonus += f.speedBonus ?? 0
    out.passivePerceptionBonus += f.passivePerceptionBonus ?? 0
    out.passiveInvestigationBonus += f.passiveInvestigationBonus ?? 0
    out.hpBonusPerLevel += f.hpBonusPerLevel ?? 0
    if ((f.naturalArmorBase ?? 0) > out.naturalArmorBase) out.naturalArmorBase = f.naturalArmorBase!
    if (f.concentrationAdvantage) out.concentrationAdvantage = true
    if (f.grantedCantrips) out.grantedCantrips.push(...f.grantedCantrips)
    if (f.grantedSpells) out.grantedSpells.push(...f.grantedSpells)
    if (f.resistances) out.resistances.push(...f.resistances)
    if (f.immunities) out.immunities.push(...f.immunities)
    if (f.conditionImmunities) out.conditionImmunities.push(...f.conditionImmunities)
    if (f.advantages) out.advantages.push(...f.advantages)
    if (f.notes?.length) out.notes.push({ featSlug: slug, lines: f.notes })
  }
  return out
}
