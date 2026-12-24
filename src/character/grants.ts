import type { FeatDef, SpellDef } from '../content/loaders'
import type { Character, SpellEntry } from './model'

export interface SpellGrantPrompt {
  kind: 'spells'
  category: 'cantrip' | 'spell'
  /** Class slug used as `classSlug` on inserted SpellEntry, and as the filter source. */
  classSlug: string
  /** Spells the player can pick from (already filtered by class list + level cap). */
  fromSpells: SpellDef[]
  /** Number to pick. */
  count: number
  /** Uses per long rest (applied to non-cantrip picks via `char.freeSpellUses`). */
  usesPerLongRest?: number
  /** Stable key used to store these picks in local UI state or `featuresChosen`. */
  storageKey: string
}

/** The ability a half-feat's +1 goes to: the only option, or the player's pick if it's
 *  valid. Undefined if the feat has no ASI or the player hasn't picked yet. (Every
 *  half-feat in the data is `choose: 1`.) */
export function featAbilityPick(feat: FeatDef | undefined, picked: string | undefined): string | undefined {
  const asi = feat?.abilityScoreIncrease
  if (!asi) return undefined
  if (asi.from.length === 1) return asi.from[0]
  return picked && (asi.from as string[]).includes(picked) ? picked : undefined
}

/** Apply a half-feat's +1 (capped at its max, usually 20). Feats that grant a save
 *  proficiency alongside the ASI (Resilient) grant the save for the same ability. */
export function applyFeatAbilityIncrease(
  char: Pick<Character, 'abilityScores' | 'saveProficiencies'>,
  feat: FeatDef | undefined,
  picked: string | undefined,
): Pick<Character, 'abilityScores' | 'saveProficiencies'> {
  const ability = featAbilityPick(feat, picked)
  if (!feat || !ability) return { abilityScores: char.abilityScores, saveProficiencies: char.saveProficiencies }
  const scores = { ...char.abilityScores } as Record<string, number>
  // Never lowered: a manual may have taken the score past the feat's maximum
  scores[ability] = Math.max(scores[ability] ?? 10, Math.min(feat.abilityScoreIncrease?.max ?? 20, (scores[ability] ?? 10) + 1))
  const saveProficiencies = feat.grantsProficiencies?.saves
    ? [...new Set([...char.saveProficiencies, ability])]
    : char.saveProficiencies
  return { abilityScores: scores as Character['abilityScores'], saveProficiencies }
}

/** The featuresChosen entries for taking a feat: the feat, and the option picked for a `choice` feat */
export function featEntries(key: string, feat: FeatDef, choice: string, abilityPick?: string): Character['featuresChosen'] {
  return [
    { key, value: feat.slug },
    ...(feat.choice && choice ? [{ key: `${FEAT_CHOICE_KEY}${feat.slug}`, value: choice }] : []),
    ...featAbilityEntry(feat, abilityPick),
  ]
}

/** For a feat whose spells use the ability its +1 went to (Fey Touched), that ability: `featability-<slug>` */
export function featAbilityEntry(feat: FeatDef, abilityPick: string | undefined): Character['featuresChosen'] {
  const ability = feat.spellAbilityChoice === 'increased' ? featAbilityPick(feat, abilityPick) : undefined
  return ability ? [{ key: `${FEAT_ABILITY_KEY}${feat.slug}`, value: ability }] : []
}

/** featuresChosen key prefix for a feat's option: `featchoice-<feat slug>` → option key */
export const FEAT_CHOICE_KEY = 'featchoice-'
/** The options picked for a feat with `picks` (Rune Shaper's runes): featuresChosen `featpicks-<feat slug>` */
export const FEAT_PICKS_KEY = 'featpicks-'
/** The picks a feat's `picks` started the character's current level with, as [level, ...picks]: one may be replaced per level */
export const FEAT_PICKS_BASE_KEY = 'featpicksbase-'
/** The ability a feat's spells are cast with, when the player decides it (`spellAbilityChoice`): `featability-<feat slug>` */
export const FEAT_ABILITY_KEY = 'featability-'

/** The feat with the player's choice made: a class for a `fromClassChoice` feat (Magic Initiate)
 *  collapses into a `fromList` one; an option of a `choice` feat (Scion of the Outer Planes) adds
 *  its spells, resistances, notes and uses. No-op when the feat has neither or nothing is picked. */
export function withFeatClassChoice(feat: FeatDef, classSlug: string): FeatDef {
  const option = feat.choice?.options.find(o => o.key === classSlug)
  if (option) {
    return {
      ...feat,
      choice: undefined,  // made
      grantsSpells: option.grantsSpells ?? feat.grantsSpells,
      grantedCantrips: [...(feat.grantedCantrips ?? []), ...(option.grantedCantrips ?? [])],
      grantedSpells: [...(feat.grantedSpells ?? []), ...(option.grantedSpells ?? [])],
      resistances: [...(feat.resistances ?? []), ...(option.resistances ?? [])],
      notes: [...(option.summary ? [option.summary] : []), ...(feat.notes ?? []), ...(option.notes ?? [])],
      uses: [...(feat.uses ?? []), ...(option.uses ?? [])],
      spellAbility: option.spellAbility ?? feat.spellAbility,
    }
  }
  if (!feat.grantsSpells?.fromClassChoice?.length) return feat
  return {
    ...feat,
    grantsSpells: {
      ...feat.grantsSpells,
      fromList: classSlug,
      fromClassChoice: undefined,
    },
  }
}

/** Pure resolver: given a feat and the merged spell content, return the chooser
 *  prompts the player must respond to. Empty array if the feat has no spell grants,
 *  or if it's a class-choice feat where the player hasn't picked a class yet. */
export function resolveFeatGrants(
  feat: FeatDef,
  spells: SpellDef[],
  storagePrefix = '',
): SpellGrantPrompt[] {
  const out: SpellGrantPrompt[] = []
  const gs = feat.grantsSpells
  if (!gs) return out

  // Class-choice feats produce no prompts until the player picks a class via
  // `withFeatClassChoice`. Without that resolution, we'd be filtering against
  // an unknown class list and surface every spell — bail instead.
  if (gs.fromClassChoice?.length && !gs.fromList) return out
  // A choice feat (Strixhaven Initiate) offers nothing until its option is picked
  if (feat.choice) return out

  const classSlug = gs.fromList ?? gs.fromLists?.[0] ?? 'feat'
  let baseList = spells
  if (gs.fromList) {
    baseList = baseList.filter(s => (s.classLists ?? []).includes(gs.fromList!))
  }
  if (gs.fromLists) {
    baseList = baseList.filter(s => gs.fromLists!.some(c => (s.classLists ?? []).includes(c)))
  }
  if (gs.fromSchool) {
    const schools = (Array.isArray(gs.fromSchool) ? gs.fromSchool : [gs.fromSchool]).map(sc => sc.toLowerCase())
    baseList = baseList.filter(s => schools.includes(s.school.toLowerCase()))
  }
  if (gs.attackRollOnly) baseList = baseList.filter(s => !!s.attackRoll)

  if (gs.cantripsCount && gs.cantripsCount > 0) {
    out.push({
      kind: 'spells',
      category: 'cantrip',
      classSlug,
      fromSpells: (gs.cantripsFrom ? spells.filter(s => gs.cantripsFrom!.includes(s.slug))
        : gs.cantripsFromList ? spells.filter(s => (s.classLists ?? []).includes(gs.cantripsFromList!))
        : baseList).filter(s => s.level === 0),
      count: gs.cantripsCount,
      storageKey: `${storagePrefix}feat-grants:${feat.slug}:cantrips`,
    })
  }

  if (gs.count && gs.count > 0) {
    const maxLevel = gs.maxLevel ?? 9
    out.push({
      kind: 'spells',
      category: 'spell',
      classSlug,
      fromSpells: (gs.spellsFrom ? spells.filter(s => gs.spellsFrom!.includes(s.slug)) : baseList)
        .filter(s => s.level >= Math.max(1, gs.minLevel ?? 1) && s.level <= maxLevel),
      count: gs.count,
      usesPerLongRest: gs.usesPerLongRest,
      storageKey: `${storagePrefix}feat-grants:${feat.slug}:spells`,
    })
  }

  return out
}

/** Apply a player's chosen spells from a grant prompt directly to a Character.
 *  Mutates the patch object and returns it for chaining. */
export function applyGrantPicks(
  patch: Pick<Character, 'spells' | 'freeSpellUses'>,
  prompt: SpellGrantPrompt,
  picks: string[],
  feat: FeatDef,
): Pick<Character, 'spells' | 'freeSpellUses'> {
  const spells = [...patch.spells]
  const freeSpellUses = { ...patch.freeSpellUses }

  for (const slug of picks) {
    const spell = prompt.fromSpells.find(s => s.slug === slug)
    if (!spell) continue
    if (!spells.find(e => e.spellSlug === slug)) {
      const freeUseKey = (prompt.usesPerLongRest && prompt.category !== 'cantrip')
        ? `feat:${feat.slug}:${slug}`
        : undefined
      const entry: SpellEntry = {
        spellSlug: slug,
        name: spell.name,
        classSlug: prompt.classSlug,
        prepared: true,
        isHomebrew: false,
        grantedBy: `feat:${feat.slug}`,
        ...(freeUseKey ? { usesPerLongRest: prompt.usesPerLongRest, freeUseKey } : {}),
      }
      spells.push(entry)
    }
  }

  patch.spells = spells
  patch.freeSpellUses = freeSpellUses
  return patch
}
