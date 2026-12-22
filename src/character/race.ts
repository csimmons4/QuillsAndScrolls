import type { Ability, Character } from './model'
import { profBonus, totalLevel, type ClassResource } from './derive'
import type { BackgroundDef, FeatSpell, RaceDef } from '../content/loaders'
import { RACE_VARIANTS, type RaceVariantGroup, type RaceVariantOption } from '../data/raceVariants'
import { DRACONIC_ANCESTRIES } from '../data/raceData'

/** featuresChosen key prefix for a variant pick: `race-variant-<group key>` → option slug */
export const RACE_VARIANT_KEY = 'race-variant-'

/** The variant groups a race offers with this subrace */
export function raceVariantGroups(raceSlug: string | undefined, subraceSlug?: string): RaceVariantGroup[] {
  return (RACE_VARIANTS[raceSlug ?? ''] ?? []).filter(g => !g.subraces || (!!subraceSlug && g.subraces.includes(subraceSlug)))
}

/** The chosen options (group key → option slug), leaving out picks the race or subrace doesn't offer */
export function chosenRaceVariants(raceSlug: string | undefined, subraceSlug: string | undefined, picks: Record<string, string>): RaceVariantOption[] {
  return raceVariantGroups(raceSlug, subraceSlug).flatMap(g => g.options.filter(o => o.slug === picks[g.key]))
}

/**
 * A character's variant picks. A human with a 1st-level feat is a Variant Human made before
 * the pick was saved.
 */
export function raceVariantPicks(char: Pick<Character, 'raceSlug' | 'featuresChosen'>): Record<string, string> {
  const picks: Record<string, string> = {}
  for (const f of char.featuresChosen) {
    if (f.key.startsWith(RACE_VARIANT_KEY) && typeof f.value === 'string') picks[f.key.slice(RACE_VARIANT_KEY.length)] = f.value
  }
  if (char.raceSlug === 'human' && !picks.human && char.featuresChosen.some(f => f.key === 'feat-l1')) picks.human = 'variant'
  return picks
}

/**
 * A race with variant options applied: the traits, skills, ability increases and innate spells
 * they replace are gone and what they give is added. The chosen subrace inside `subraces` is
 * changed too, so code that finds it there sees the same thing.
 */
export function applyRaceVariants(raceDef: RaceDef, subraceSlug: string | undefined, options: RaceVariantOption[]): RaceDef {
  if (options.length === 0) return raceDef
  // Another version of the race starts from nothing but its name and description
  const whole = options.find(o => o.replacesRace)
  const race: RaceDef = whole ? {
    ...raceDef, traits: [], subraces: [], grantedSpells: [], grantedSkills: [], skillChoices: undefined, bonusSkills: undefined,
    grantedTools: [], grantedWeapons: [], grantedArmor: [], resistances: [], immunities: [], conditionImmunities: [],
    advantages: [], extraSpeeds: [], naturalArmor: whole.naturalArmor, hpBonusPerLevel: undefined, expandedSpells: [],
    uses: [], naturalWeapons: [], initiativePb: undefined, toolChoice: undefined, weaponChoice: undefined,
    size: whole.size ?? raceDef.size,
  } : raceDef
  const dropped = (trait: string) => options.some(o => o.dropTraits?.some(d => trait.startsWith(d)))
  const dropSpells = options.map(o => o.dropSpells).filter(d => d !== undefined)
  const keepSpell = (s: FeatSpell) => !dropSpells.some(d => d === 'all' || d.includes(s.slug))
  // An option that changes the ability scores replaces the race's fixed and free increases both
  const asi = options.find(o => o.abilityBonuses)
  const abilityBonuses = asi?.abilityBonuses
  const speed = options.find(o => o.speed)?.speed
  const add = <T,>(have: T[] | undefined, pick: (o: RaceVariantOption) => T[] | undefined) => [...(have ?? []), ...options.flatMap(o => pick(o) ?? [])]
  return {
    ...race,
    traits: [...race.traits.filter(t => !dropped(t)), ...options.flatMap(o => o.traits)],
    subraces: race.subraces?.map(s => s.slug !== subraceSlug ? s : {
      ...s,
      traits: s.traits.filter(t => !dropped(t)),
      grantedSpells: s.grantedSpells?.filter(keepSpell),
      ...(abilityBonuses ? { abilityBonuses: {} } : {}),
      ...(speed ? { speed } : {}),
    }),
    abilityBonuses: abilityBonuses ?? race.abilityBonuses,
    chooseAbilityBonuses: asi ? asi.chooseAbilityBonuses : race.chooseAbilityBonuses,
    onlyTwoAndOne: asi ? undefined : race.onlyTwoAndOne,
    toolChoice: options.find(o => o.toolChoice)?.toolChoice ?? race.toolChoice,
    speed: speed ?? race.speed,
    bonusSkills: options.some(o => o.dropBonusSkills) ? undefined : race.bonusSkills,
    grantedSkills: [...(options.some(o => o.dropGrantedSkills) ? [] : race.grantedSkills ?? []), ...options.flatMap(o => o.grantedSkills ?? [])],
    size: options.find(o => o.size)?.size ?? race.size,
    naturalArmor: options.find(o => o.naturalArmor)?.naturalArmor ?? race.naturalArmor,
    skillChoices: options.find(o => o.skillChoices)?.skillChoices ?? race.skillChoices,
    grantedLanguages: options.find(o => o.grantedLanguages)?.grantedLanguages ?? race.grantedLanguages,
    grantedSpells: add(race.grantedSpells?.filter(keepSpell), o => o.grantedSpells),
    grantedWeapons: add(race.grantedWeapons, o => o.grantedWeapons),
    extraSpeeds: add(race.extraSpeeds, o => o.extraSpeeds),
    advantages: add(race.advantages, o => o.advantages),
    resistances: add(race.resistances, o => o.resistances),
    expandedSpells: add(race.expandedSpells, o => o.expandedSpells),
    uses: add(race.uses, o => o.uses),
    naturalWeapons: add(race.naturalWeapons, o => o.naturalWeapons),
    initiativePb: race.initiativePb || options.some(o => o.initiativePb) || undefined,
  }
}

/** The limited uses a character's race (with its subrace and variants) gives, tracked like class
 *  resources: key `race:<use key>`, classSlug `race`, shown on the Features tab's race card */
export function raceResources(char: Character, race: RaceDef | undefined): ClassResource[] {
  if (!race) return []
  const sub = race.subraces?.find(s => s.slug === char.subraceSlug)
  const pb = profBonus(char), level = totalLevel(char)
  return [...(race.uses ?? []), ...(sub?.uses ?? [])].filter(u => (u.minLevel ?? 1) <= level).map(u => {
    const max = u.max === 'pb' ? pb : u.max
    return { key: `race:${u.key}`, name: u.name, current: Math.min(max, char.classResources?.[`race:${u.key}`] ?? max), max, recharge: u.recharge, classSlug: 'race' }
  })
}

/** featuresChosen key for Tasha's Customizing Your Origin: swaps like "asi:dex>con", "skill:perception>stealth" */
export const ORIGIN_SWAPS_KEY = 'origin-swaps'

/** The size picked for a race that lets the player choose ("Small or Medium": Custom Lineage, the
 *  aasimar, genasi, tabaxi…), saved as featuresChosen `race-size` */
export const RACE_SIZE_KEY = 'race-size'

/** The sizes a race offers ("Small or Medium" → Small, Medium); none when its size is fixed */
export function raceSizeChoices(size: string | undefined): string[] {
  const m = size?.match(/^(\w+) or (\w+)$/)
  return m ? [m[1], m[2]] : []
}

/** The increases a race lets the player place, in words: `chooseAbilityBonuses` 1 is +1 to another score,
 *  2 is +2 to one (Custom Lineage) and 3 is +2 and +1 or +1 to three (the newer books' races; only +2
 *  and +1 with `onlyTwoAndOne`); the half-elf's own 2 is +1 to two others */
export function chosenIncreasesText(race: Pick<RaceDef, 'slug' | 'chooseAbilityBonuses' | 'onlyTwoAndOne'>): string {
  const n = race.chooseAbilityBonuses
  if (race.slug === 'half-elf' && n === 2) return '+1 to two others'
  if (n === 3) return race.onlyTwoAndOne ? '+2 and +1 to scores you choose' : THREE_INCREASES
  return n === 1 ? '+1 to another' : n === 2 ? '+2 to one score' : ''
}

/** The newer books' increases (Monsters of the Multiverse and after), in words */
export const THREE_INCREASES = '+2 and +1 to scores you choose, or +1 to three'

/** INT, WIS or CHA picked for a race whose spells the player chooses the ability of (the Monsters
 *  of the Multiverse races, the hexblood, the astral elf, the kobold's Draconic Sorcery cantrip) */
export const RACE_SPELL_ABILITY_KEY = 'race-spell-ability'
const PICKABLE: Ability[] = ['int', 'wis', 'cha']

/** What a race's spell is cast with: its own ability, or the one picked for an `any` (undefined until then) */
export function raceSpellAbility(ability: FeatSpell['ability'], char: Pick<Character, 'featuresChosen'>): Ability | undefined {
  if (ability !== 'any') return ability
  const v = char.featuresChosen.find(f => f.key === RACE_SPELL_ABILITY_KEY)?.value
  return typeof v === 'string' && PICKABLE.includes(v as Ability) ? v as Ability : undefined
}

/** Whether the race (with its subrace and variant picks applied) lets the player pick its spells' ability */
export function raceSpellAbilityChoice(race: RaceDef | undefined, subraceSlug: string | undefined, options: RaceVariantOption[]): boolean {
  const sub = race?.subraces?.find(s => s.slug === subraceSlug)
  return [...(race?.grantedSpells ?? []), ...(sub?.grantedSpells ?? [])].some(s => s.ability === 'any')
    || options.some(o => o.grantedCantrip && o.cantripSpellAbility === 'any')
}

/** The sizes the character's race offers, with its variants applied (a Monsters of the Multiverse
 *  version can make it Small or Medium) but before the pick */
export function raceSizeOptions(races: RaceDef[], char: Pick<Character, 'raceSlug' | 'subraceSlug' | 'featuresChosen'>): string[] {
  const race = races.find(r => r.slug === char.raceSlug)
  if (!race) return []
  return raceSizeChoices(applyRaceVariants(race, char.subraceSlug, chosenRaceVariants(race.slug, char.subraceSlug, raceVariantPicks(char))).size)
}

export function raceSizePick(char: Pick<Character, 'featuresChosen'>): string | undefined {
  const v = char.featuresChosen.find(f => f.key === RACE_SIZE_KEY)?.value
  return typeof v === 'string' ? v : undefined
}
export type OriginSwapKind = 'asi' | 'skill' | 'weapon' | 'tool' | 'lang'

/** A character's origin swaps ("skill:perception" → "stealth") */
export function originSwaps(char: Pick<Character, 'featuresChosen'>): Record<string, string> {
  const v = char.featuresChosen.find(f => f.key === ORIGIN_SWAPS_KEY)?.value
  const out: Record<string, string> = {}
  for (const entry of Array.isArray(v) ? v : []) {
    const [from, to] = entry.split('>')
    if (from && to) out[from] = to
  }
  return out
}

/** Origin swaps as featuresChosen stores them */
export function originSwapEntries(swaps: Record<string, string>): string[] {
  return Object.entries(swaps).filter(([k, to]) => to && k.split(':')[1] !== to).map(([k, to]) => `${k}>${to}`)
}

const ABILITY_NAME: Record<string, string> = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' }

/**
 * Tasha's Customizing Your Origin: the race's (and subrace's) fixed ability score increases moved
 * to other scores, and its skills, weapons, tools and languages swapped for others of the same kind
 */
export function applyOriginSwaps(race: RaceDef, subraceSlug: string | undefined, swaps: Record<string, string>): RaceDef {
  const entries = originSwapEntries(swaps)
  if (entries.length === 0) return race
  const to = (kind: OriginSwapKind, from: string) => swaps[`${kind}:${from}`] || from
  const moveBonuses = (b: Record<string, number> | undefined): Record<string, number> | undefined =>
    b && Object.fromEntries(Object.entries(b).map(([k, n]) => [to('asi', k), n]))
  const list = (kind: OriginSwapKind, items: string[] | undefined) => items?.map(i => to(kind, i))
  const label = (k: string, t: string) => {
    const [kind, from] = k.split(':')
    if (kind === 'asi') return `+${race.abilityBonuses?.[from] ?? race.subraces?.find(s => s.slug === subraceSlug)?.abilityBonuses?.[from] ?? ''} ${ABILITY_NAME[from] ?? from} → ${ABILITY_NAME[t] ?? t}`
    return `${from} → ${t}`
  }
  return {
    ...race,
    abilityBonuses: moveBonuses(race.abilityBonuses) ?? {},
    grantedSkills: list('skill', race.grantedSkills),
    grantedWeapons: list('weapon', race.grantedWeapons),
    grantedTools: list('tool', race.grantedTools),
    grantedLanguages: list('lang', race.grantedLanguages),
    traits: [...race.traits, `Customized origin (Tasha's): ${Object.entries(swaps).filter(([k, t]) => t && k.split(':')[1] !== t).map(([k, t]) => label(k, t)).join('; ')}`],
    subraces: race.subraces?.map(s => s.slug !== subraceSlug ? s : {
      ...s,
      abilityBonuses: moveBonuses(s.abilityBonuses) ?? {},
      grantedWeapons: list('weapon', s.grantedWeapons),
      grantedTools: list('tool', s.grantedTools),
    }),
  }
}

/**
 * Spells a character's origin adds to their spellcasting class's list: a dragonmark's Spells of the
 * Mark (race or subrace), a Ravnica guild's or Strixhaven college's spells (background)
 */
export function originExpandedSpells(race: RaceDef | undefined, subraceSlug: string | undefined, background?: BackgroundDef): Set<string> {
  return new Set([
    ...(race?.expandedSpells ?? []),
    ...(race?.subraces?.find(s => s.slug === subraceSlug)?.expandedSpells ?? []),
    ...(background?.expandedSpells ?? []).flatMap(l => l.spells),
  ])
}

/** A Fizban's dragonborn's breath weapon (shape), if the character has one */
export function fizbanBreath(char: Pick<Character, 'raceSlug' | 'subraceSlug' | 'featuresChosen'>): RaceVariantOption['breath'] {
  return chosenRaceVariants(char.raceSlug, char.subraceSlug, raceVariantPicks(char)).find(o => o.breath)?.breath
}

/** The race as it applies to this character: their variant traits, and a dragonborn's resistance from their ancestry */
/** The race with its chosen subrace's resistances and advantages added (Stout Resilience, Duergar
 *  Resilience). Done before the variants, so a whole other version of the race (`replacesRace`)
 *  starts without them, as it does without the subrace. */
function withSubraceDefences(race: RaceDef, subraceSlug: string | undefined): RaceDef {
  const sub = subraceSlug ? race.subraces?.find(s => s.slug === subraceSlug) : undefined
  if (!sub?.resistances?.length && !sub?.advantages?.length) return race
  return {
    ...race,
    resistances: [...new Set([...(race.resistances ?? []), ...(sub.resistances ?? [])])],
    advantages: [...new Set([...(race.advantages ?? []), ...(sub.advantages ?? [])])],
  }
}

export function characterRace(races: RaceDef[], char: Pick<Character, 'raceSlug' | 'subraceSlug' | 'featuresChosen'>): RaceDef | undefined {
  const race = races.find(r => r.slug === char.raceSlug)
  if (!race) return undefined
  const options = chosenRaceVariants(race.slug, char.subraceSlug, raceVariantPicks(char))
  const varied = applyOriginSwaps(applyRaceVariants(withSubraceDefences(race, char.subraceSlug), char.subraceSlug, options), char.subraceSlug, originSwaps(char))
  const size = raceSizePick(char)
  const applied = size && raceSizeChoices(varied.size).includes(size) ? { ...varied, size } : varied
  if (!race.hasDraconicAncestry || options.some(o => o.dropResistances)) return applied
  const pick = char.featuresChosen.find(f => f.key === 'dragonborn-ancestry')?.value
  const dragon = DRACONIC_ANCESTRIES.find(d => d.slug === pick)
  if (!dragon) return applied
  return { ...applied, resistances: [...new Set([...(applied.resistances ?? []), dragon.damageType.toLowerCase()])] }
}
