import type { CharacterClass } from '../character/model'

// ── Multiclass Spellcasting ────────────────────────────────────────────────

export type CasterType = 'full' | 'half-up' | 'half' | 'third' | 'pact' | 'none'
// half-up: Artificer (rounds up); half: Paladin, Ranger; third: Eldritch Knight, Arcane Trickster

export const CASTER_TYPE: Record<string, CasterType | ((sub?: string) => CasterType)> = {
  artificer: 'half-up',
  bard:      'full',
  cleric:    'full',
  druid:     'full',
  fighter:   (sub?: string) => sub === 'eldritch-knight'  ? 'third' : 'none',
  monk:      'none',
  paladin:   'half',
  ranger:    'half',
  rogue:     (sub?: string) => sub === 'arcane-trickster' ? 'third' : 'none',
  sorcerer:  'full',
  warlock:   'pact',
  wizard:    'full',
}

// PHB p.165 Multiclass Spellcaster table
// index = effective caster level - 1; columns = L1..L9 slots
export const MULTICLASS_SLOT_TABLE: readonly number[][] = [
  [2, 0, 0, 0, 0, 0, 0, 0, 0], // 1
  [3, 0, 0, 0, 0, 0, 0, 0, 0], // 2
  [4, 2, 0, 0, 0, 0, 0, 0, 0], // 3
  [4, 3, 0, 0, 0, 0, 0, 0, 0], // 4
  [4, 3, 2, 0, 0, 0, 0, 0, 0], // 5
  [4, 3, 3, 0, 0, 0, 0, 0, 0], // 6
  [4, 3, 3, 1, 0, 0, 0, 0, 0], // 7
  [4, 3, 3, 2, 0, 0, 0, 0, 0], // 8
  [4, 3, 3, 3, 1, 0, 0, 0, 0], // 9
  [4, 3, 3, 3, 2, 0, 0, 0, 0], // 10
  [4, 3, 3, 3, 2, 1, 0, 0, 0], // 11
  [4, 3, 3, 3, 2, 1, 0, 0, 0], // 12
  [4, 3, 3, 3, 2, 1, 1, 0, 0], // 13
  [4, 3, 3, 3, 2, 1, 1, 0, 0], // 14
  [4, 3, 3, 3, 2, 1, 1, 1, 0], // 15
  [4, 3, 3, 3, 2, 1, 1, 1, 0], // 16
  [4, 3, 3, 3, 2, 1, 1, 1, 1], // 17
  [4, 3, 3, 3, 3, 1, 1, 1, 1], // 18
  [4, 3, 3, 3, 3, 2, 1, 1, 1], // 19
  [4, 3, 3, 3, 3, 2, 2, 1, 1], // 20
]

export function resolveCasterType(cc: CharacterClass): CasterType {
  const def = CASTER_TYPE[cc.classSlug]
  if (!def) return 'none'
  return typeof def === 'function' ? def(cc.subclassSlug) : def
}

/** Classes that contribute to the combined spell slot table (not pact, not none). */
export function spellcastingClasses(classes: CharacterClass[]): CharacterClass[] {
  return classes.filter(cc => {
    const t = resolveCasterType(cc)
    return t !== 'none' && t !== 'pact'
  })
}

/** True when the PHB multiclass spellcaster table should be used (2+ non-pact casters). */
export function isMulticlassSpellcaster(classes: CharacterClass[]): boolean {
  return spellcastingClasses(classes).length >= 2
}

/** Sum effective caster levels for the multiclass slot table. */
export function effectiveCasterLevel(classes: CharacterClass[]): number {
  let total = 0
  for (const cc of classes) {
    switch (resolveCasterType(cc)) {
      case 'full':    total += cc.level; break
      case 'half-up': total += Math.ceil(cc.level / 2); break
      case 'half':    total += Math.floor(cc.level / 2); break
      case 'third':   total += Math.floor(cc.level / 3); break
    }
  }
  return total
}

/**
 * Compute max spell slots from the PHB multiclass table.
 * Returns spell level → max count. Only use when isMulticlassSpellcaster() is true.
 */
export function multiclassSpellSlotsMax(classes: CharacterClass[]): Record<string, number> {
  const level = Math.min(20, effectiveCasterLevel(classes))
  if (level === 0) return {}
  const row = MULTICLASS_SLOT_TABLE[level - 1]
  const slots: Record<string, number> = {}
  row.forEach((count, i) => { if (count > 0) slots[String(i + 1)] = count })
  return slots
}

// ── Weapons & Classes ──────────────────────────────────────────────────────

export interface FightingStyle {
  slug: string
  name: string
  description: string
}

/** A spell a subclass grants as "always prepared" (domain/oath/circle/patron
 *  spells). `level` is the spell's level; `grantedAtLevel` is the class level at
 *  which it becomes available. These don't count against prepared/known limits. */
export interface SubclassGrantedSpell {
  slug: string
  name: string
  level: number
  grantedAtLevel: number
}

export interface SubclassDef {
  slug: string
  name: string
  description: string
  level: number
  /** Whole class spell lists the subclass's spells may also come from (Divine Soul: the cleric's) */
  extraSpellLists?: string[]
  features?: { level: number; name: string; description: string }[]
  grantedSpells?: SubclassGrantedSpell[]
  /** Spells added to the class's list for this subclass (a warlock patron's Expanded Spell List), as slugs */
  expandedSpells?: string[]
  /** Fixed proficiencies a subclass grants (skills as camelCase SKILLS slugs,
   *  tools as display names). Auto-applied when the subclass is chosen.
   *  `languages` is a count of free language choices, surfaced as a note. */
  grantedProficiencies?: { skills?: string[]; tools?: string[]; languages?: number }
}

export interface SubclassProficiencies { armor?: string[]; weapons?: string[]; skills?: string[]; tools?: string[]; languages?: string[] }

// Armor, weapon and language proficiencies a subclass grants outright (no choice involved).
// Skills and tools mostly live on the subclass's own `grantedProficiencies`.
const SUBCLASS_EXTRA_PROFICIENCIES: Record<string, SubclassProficiencies> = {
  'cleric:life':      { armor: ['heavy'] },
  'cleric:nature':    { armor: ['heavy'] },
  'cleric:order':     { armor: ['heavy'] },
  'cleric:forge':     { armor: ['heavy'], tools: ["Smith's tools"] },
  'cleric:tempest':   { armor: ['heavy'], weapons: ['martial'] },
  'cleric:war':       { armor: ['heavy'], weapons: ['martial'] },
  'cleric:twilight':  { armor: ['heavy'], weapons: ['martial'] },
  'cleric:death':     { weapons: ['martial'] },
  'bard:valor':       { armor: ['medium', 'shields'], weapons: ['martial'] },
  'bard:swords':      { armor: ['medium'], weapons: ['scimitars'] },
  'warlock:hexblade': { armor: ['medium', 'shields'], weapons: ['martial'] },
  'wizard:bladesinging':   { armor: ['light'] },
  'artificer:alchemist':   { tools: ["Alchemist's supplies"] },
  'artificer:artillerist': { tools: ["Woodcarver's tools"] },
  'artificer:armorer':     { armor: ['heavy'], tools: ["Smith's tools"] },
  'artificer:battle-smith': { weapons: ['martial'], tools: ["Smith's tools"] },
  'rogue:scout':      { skills: ['nature', 'survival'] },
  'sorcerer:draconic': { languages: ['Draconic'] },
}

/** Everything a subclass grants outright when it's chosen. */
export function subclassProficiencies(classSlug: string, subclassSlug: string): SubclassProficiencies {
  const own = CLASS_OPTIONS[classSlug]?.subclasses.find(s => s.slug === subclassSlug)?.grantedProficiencies
  const extra = SUBCLASS_EXTRA_PROFICIENCIES[`${classSlug}:${subclassSlug}`] ?? {}
  return {
    armor: extra.armor ?? [], weapons: extra.weapons ?? [], languages: extra.languages ?? [],
    skills: [...(own?.skills ?? []), ...(extra.skills ?? [])],
    tools: [...(own?.tools ?? []), ...(extra.tools ?? [])],
  }
}

/** Compact builder for subclass granted spells: `gs(classLevel, spellLevel, name)`.
 *  Slug is derived from the name to match the scraped spell data (kebab-case,
 *  apostrophes dropped, non-alphanumerics collapsed to hyphens). */
/**
 * Tasha's Cauldron of Everything's optional class features. A player takes one with their DM's
 * permission (featuresChosen `optional-features`, a list of `<class>:<slug>`); one that `replaces`
 * class features (Favored Foe for Favored Enemy) shows them as replaced.
 */
export interface OptionalClassFeature {
  slug: string
  classSlug: string
  level: number
  name: string
  description: string
  replaces?: string[]
}

export const OPTIONAL_FEATURES_KEY = 'optional-features'

export const OPTIONAL_CLASS_FEATURES: OptionalClassFeature[] = [
  { slug: 'primal-knowledge', classSlug: 'barbarian', level: 3, name: "Primal Knowledge", description: "And again at 10th level, you gain proficiency in one skill of your choice from the list of skills available to barbarians at 1st level." },
  { slug: 'instinctive-pounce', classSlug: 'barbarian', level: 7, name: "Instinctive Pounce", description: "As part of the bonus action you take to enter your rage, you can move up to half your speed." },
  { slug: 'magical-inspiration', classSlug: 'bard', level: 2, name: "Magical Inspiration", description: "If a creature has a Bardic Inspiration die from you and casts a spell that restores hit points or deals damage, the creature can roll that die and choose a target affected by the spell. Add the number rolled as a bonus to the hit points regained or the damage dealt. The Bardic Inspiration die is then lost." },
  { slug: 'bardic-versatility', classSlug: 'bard', level: 4, name: "Bardic Versatility", description: "Whenever you reach a level in this class that grants the Ability Score Improvement feature, you can do one of the following, representing a change in focus as you use your skills and magic: Replace one of the skills you chose for the Expertise feature with one of your other skill proficiencies that isn't benefiting from Expertise. Replace one cantrip you learned from this class's Spellcasting feature with another cantrip from the bard spell list ." },
  { slug: 'harness-divine-power', classSlug: 'cleric', level: 2, name: "Harness Divine Power", description: "You can expend a use of your Channel Divinity to fuel your spells. As a bonus action, you touch your holy symbol, utter a prayer, and regain one expended spell slot, the level of which can be no higher than half your proficiency bonus (rounded up). The number of times you can use this feature is based on the level you've reached in this class: 2nd level, once; 6th level, twice; and 18th level, thrice. You regain all expended uses when you finish a long rest." },
  { slug: 'cantrip-versatility', classSlug: 'cleric', level: 4, name: "Cantrip Versatility", description: "Whenever you reach a level in this class that grants the Ability Score Improvement feature, you can replace one cantrip you learned from this class's Spellcasting feature with another cantrip from the cleric spell list ." },
  { slug: 'blessed-strikes', classSlug: 'cleric', level: 8, name: "Blessed Strikes", replaces: ["Divine Strike", "Potent Spellcasting"], description: "You are blessed with divine might in battle. When a creature takes damage from one of your cantrips or weapon attacks, you can also deal 1d8 radiant damage to that creature. Once you deal this damage, you can't use this feature again until the start of your next turn." },
  { slug: 'wild-companion', classSlug: 'druid', level: 2, name: "Wild Companion", description: "You gain the ability to summon a spirit that assumes an animal form: as an action, you can expend a use of your Wild Shape feature to cast the Find Familiar spell, without material components. When you cast the spell in this way, the familiar is a fey instead of a beast, and the familiar disappears after a number of hours equal to half your druid level." },
  { slug: 'cantrip-versatility', classSlug: 'druid', level: 4, name: "Cantrip Versatility", description: "Whenever you reach a level in this class that grants the Ability Score Improvement feature, you can replace one cantrip you learned from this class's Spellcasting feature with another cantrip from the druid spell list." },
  { slug: 'martial-versatility', classSlug: 'fighter', level: 4, name: "Martial Versatility", description: "Whenever you reach a level in this class that grants the Ability Score Improvement feature, you can do one of the following, as you shift the focus of your martial practice: Replace a fighting style you know with another fighting style available to fighters. If you know any maneuvers from the Battle Master archetype, you can replace one maneuver you know with a different maneuver." },
  { slug: 'dedicated-weapon', classSlug: 'monk', level: 2, name: "Dedicated Weapon", description: "You train yourself to use a variety of weapons as monk weapons, not just simple melee weapons and shortswords. Whenever you finish a short or long rest, you can touch one weapon, focus your ki on it, and then count that weapon as a monk weapon until you use this feature again. The chosen weapon must meet these criteria: The weapon must be a simple or martial weapon. You must be proficient with it. It must lack the heavy and special properties." },
  { slug: 'ki-fueled-attack', classSlug: 'monk', level: 3, name: "Ki-Fueled Attack", description: "If you spend 1 ki point or more as part of your action on your turn, you can make one attack with an unarmed strike or a monk weapon as a bonus action before the end of the turn." },
  { slug: 'quickened-healing', classSlug: 'monk', level: 4, name: "Quickened Healing", description: "As an action, you can spend 2 ki points and roll a Martial Arts die. You regain a number of hit points equal to the number rolled plus your proficiency bonus." },
  { slug: 'focused-aim', classSlug: 'monk', level: 5, name: "Focused Aim", description: "When you miss with an attack roll, you can spend 1 to 3 ki points to increase your attack roll by 2 for each of these ki points you spend, potentially turning the miss into a hit." },
  { slug: 'harness-divine-power', classSlug: 'paladin', level: 3, name: "Harness Divine Power", description: "You can expend a use of your Channel Divinity to fuel your spells. As a bonus action, you touch your holy symbol, utter a prayer, and regain one expended spell slot, the level of which can be no higher than half your proficiency bonus (rounded up). The number of times you can use this feature is based on the level you've reached in this class: 3rd level, once; 7th level, twice; and 15th level, thrice. You regain all expended uses when you finish a long rest." },
  { slug: 'martial-versatility', classSlug: 'paladin', level: 4, name: "Martial Versatility", description: "Whenever you reach a level in this class that grants the Ability Score Improvement feature, you can replace a fighting style you know with another fighting style available to paladins. This replacement represents a shift of focus in your martial practice." },
  { slug: 'favored-foe', classSlug: 'ranger', level: 1, name: "Favored Foe", replaces: ["Favored Enemy"], description: "When you hit a creature with an attack roll, you can call on your mystical bond with nature to mark the target as your favored enemy for 1 minute or until you lose your concentration (as if you were concentrating on a spell). The first time on each of your turns that you hit the favored enemy and deal damage to it, including when you mark it, you increase that damage by 1d4. You can use this feature to mark a favored enemy a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest. This feature's extra damage increases when you reach certain levels in this class: to 1d6 at 6th level and to 1d8 at 14th level." },
  { slug: 'deft-explorer', classSlug: 'ranger', level: 1, name: "Deft Explorer", replaces: ["Natural Explorer"], description: "You are an unsurpassed explorer and survivor, both in the wilderness and in dealing with others on your travels. You gain the Canny benefit below, and you gain an additional benefit when you reach 6th level and 10th level in this class. Canny (1st Level) Choose one of your skill proficiencies. Your proficiency bonus is doubled for any ability check you make using the chosen skill. You can also speak, read, and write 2 additional languages of your choice. Roving (6th Level) Your walking speed increases by 5, and you gain a climbing speed and a swimming speed equal to your walking speed. Tireless (10th Level) As an action, you can give yourself a number of temporary hit points equal to 1d8 + your Wisdom modifier (minimum of 1 temporary hit point). You can use this action a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest. In addition, whenever you finish a short rest, your exhaustion level, if any, is decreased by 1." },
  { slug: 'primal-awareness', classSlug: 'ranger', level: 3, name: "Primal Awareness", replaces: ["Primeval Awareness"], description: "You can focus your awareness through the interconnections of nature: you learn additional spells when you reach certain levels in this class if you don't already know them, as shown in the Primal Awareness Spells table. These spells don't count against the number of ranger spells you know. Primal Awareness Spells Ranger Level Spell 3rd Speak with Animals 5th Beast Sense 9th Speak with Plants 13th Locate Creature 17th Commune with Nature You can cast each of these spells once without expending a spell slot. Once you cast a spell in this way, you can't do so again until you finish a long rest." },
  { slug: 'martial-versatility', classSlug: 'ranger', level: 4, name: "Martial Versatility", description: "Whenever you reach a level in this class that grants the Ability Score Improvement feature, you can replace a fighting style you know with another fighting style available to rangers. This replacement represents a shift of focus in your martial practice." },
  { slug: 'natures-veil', classSlug: 'ranger', level: 10, name: "Nature's Veil", replaces: ["Hide in Plain Sight"], description: "You draw on the powers of nature to hide yourself from view briefly. As a bonus action, you can magically become invisible, along with any equipment you are wearing or carrying, until the start of your next turn. You can use this feature a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest." },
  { slug: 'steady-aim', classSlug: 'rogue', level: 3, name: "Steady Aim", description: "As a bonus action, you give yourself advantage on your next attack roll on the current turn. You can use this bonus action only if you haven't moved during this turn, and after you use the bonus action, your speed is 0 until the end of the current turn." },
  { slug: 'sorcerous-versatility', classSlug: 'sorcerer', level: 4, name: "Sorcerous Versatility", description: "When you reach a level in this class that grants the Ability Score Improvement feature, you can do one of the following, representing the magic within you flowing in new ways: Replace one of the options you chose for the Metamagic feature with a different Metamagic option available to you. Replace one cantrip you learned from this class' spellcasting feature with another cantrip from the sorcerer spell list." },
  { slug: 'magical-guidance', classSlug: 'sorcerer', level: 5, name: "Magical Guidance", description: "You can tap into your inner wellspring of magic to try and conjure success from failure. When you make an ability check that fails, you can spend 1 sorcery point to reroll the d20, and you must use the new roll, potentially turning the failure into a success." },
  { slug: 'eldritch-versatility', classSlug: 'warlock', level: 4, name: "Eldritch Versatility", description: "Whenever you reach a level in this class that grants the Ability Score Improvement feature, you can do one of the following, representing a change of focus in your occult studies: Replace one cantrip you learned from this class's Pact Magic feature with another cantrip from the warlock spell list. Replace the option you chose for the Pact Boon feature with one of that feature's other options. If you're 12th level or higher, replace one spell from your Mystic Arcanum feature with another warlock spell of the same level. If this change makes you ineligible for any of your Eldritch Invocations, you must also replace them now, choosing invocations for which you qualify." },
  { slug: 'cantrip-formulas', classSlug: 'wizard', level: 3, name: "Cantrip Formulas", description: "You have scribed a set of arcane formulas in your spellbook that you can use to formulate a cantrip in your mind. Whenever you finish a long rest and consult those formulas in your spellbook, you can replace one wizard cantrip you know with another cantrip from the wizard spell list." },
]

/** The optional features a character has taken, as `<class>:<slug>` */
export function optionalFeaturesTaken(char: { featuresChosen: { key: string; value: string | string[] }[] }): Set<string> {
  const v = char.featuresChosen.find(f => f.key === OPTIONAL_FEATURES_KEY)?.value
  return new Set(Array.isArray(v) ? v : v ? [v] : [])
}

/** The Genie patron's expanded spells for each kind of genie (TCoE p.73), beside the six all of them share */
export const GENIE_KIND_SPELLS: Record<string, string[]> = {
  dao: ['sanctuary', 'spike-growth', 'meld-into-stone', 'stone-shape', 'wall-of-stone'],
  djinni: ['thunderwave', 'gust-of-wind', 'wind-wall', 'greater-invisibility', 'seeming'],
  efreeti: ['burning-hands', 'scorching-ray', 'fireball', 'fire-shield', 'flame-strike'],
  marid: ['fog-cloud', 'blur', 'sleet-storm', 'control-water', 'cone-of-cold'],
}

/** The spells a subclass adds to its class's list: a warlock patron's Expanded Spell List (the
 *  Genie's by the kind chosen, featuresChosen `genie-kind`), and every spell of a whole list it may
 *  choose from (Divine Soul: the cleric's), given the spells */
export function subclassExpandedSpells(classSlug: string, subclassSlug: string | undefined,
  spells: { slug: string; classLists?: string[] }[] = [], featuresChosen: { key: string; value: string | string[] }[] = []): string[] {
  const sub = CLASS_OPTIONS[classSlug]?.subclasses.find(sc => sc.slug === subclassSlug)
  if (!sub) return []
  const kind = sub.slug === 'genie' ? featuresChosen.find(f => f.key === 'genie-kind')?.value : undefined
  const lists = sub.extraSpellLists ?? []
  return [
    ...(sub.expandedSpells ?? []),
    ...(typeof kind === 'string' ? GENIE_KIND_SPELLS[kind] ?? [] : Array.isArray(kind) ? GENIE_KIND_SPELLS[kind[0]] ?? [] : []),
    ...(lists.length ? spells.filter(s => (s.classLists ?? []).some(l => lists.includes(l))).map(s => s.slug) : []),
  ]
}

function gs(grantedAtLevel: number, level: number, name: string): SubclassGrantedSpell {
  const slug = name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return { slug, name, level, grantedAtLevel }
}

export interface ClassFeatureDef {
  level: number
  name: string
  description: string
}

export interface ClassOptionsDef {
  // Spellcasting
  cantripsKnown?: number
  spellsKnownAtL1?: number
  preparedCaster?: boolean
  pactMagic?: boolean
  fightingStyles?: FightingStyle[]
  expertiseAt?: number[]
  expertiseCount?: number
  subclasses: SubclassDef[]
  features: ClassFeatureDef[]
  cantripsAtLevel?: number[]      // levels beyond L1 where a new cantrip is gained
  spellsKnownTable?: number[]     // total spells known at each level (index=level-1); omit for prepared casters
  invocationsAtLevel?: number[]       // warlock only: total invocations known at each level
  metamagicAtLevel?: number[]         // sorcerer only: total metamagic options at each level
  infusionsKnownAtLevel?: number[]    // artificer only: total infusions known at each level
  infusionsActiveAtLevel?: number[]   // artificer only: max active infused items at each level

  isSpellbookCaster?: boolean  // true for Wizard: spells persist unprepared in the spellbook

  // Class summary metadata (shown on character sheet)
  hitDie: number
  primaryAbility: string
  savingThrows: [string, string]
  armorTraining: string
  weaponTraining: string
  toolProficiency?: string
  skillChoices: string[]
  numSkillChoices: number
}

// ── Fighting Styles ────────────────────────────────────────────────────────

const FIGHTER_STYLES: FightingStyle[] = [
  { slug: 'archery', name: 'Archery', description: '+2 to attack rolls with ranged weapons.' },
  { slug: 'defense', name: 'Defense', description: '+1 to AC while wearing armor.' },
  { slug: 'dueling', name: 'Dueling', description: '+2 to damage rolls when wielding a melee weapon in one hand with no other weapons.' },
  { slug: 'great-weapon', name: 'Great Weapon Fighting', description: 'Reroll 1s and 2s on damage dice for two-handed or versatile weapons.' },
  { slug: 'protection', name: 'Protection', description: 'Use reaction to impose disadvantage on an attack against an ally within 5ft (requires shield).' },
  { slug: 'two-weapon', name: 'Two-Weapon Fighting', description: 'Add ability modifier to the damage of your off-hand attack.' },
  { slug: 'blind-fighting', name: 'Blind Fighting', description: 'Blindsight 10ft — can see invisible creatures within range.' },
  { slug: 'interception', name: 'Interception', description: 'Use reaction to reduce damage to a creature within 5ft by 1d10 + proficiency bonus.' },
  { slug: 'superior-technique', name: 'Superior Technique', description: 'Learn one Battle Master maneuver and gain one superiority die (d6).' },
  { slug: 'thrown-weapon', name: 'Thrown Weapon Fighting', description: '+2 to damage with thrown weapons; draw thrown weapons as part of the attack.' },
  { slug: 'unarmed-fighting', name: 'Unarmed Fighting', description: 'Unarmed strikes deal 1d6 (1d8 with free hand); grappled creature takes 1d4 bludgeoning at start of its turn.' },
]

const PALADIN_STYLES: FightingStyle[] = [
  { slug: 'defense', name: 'Defense', description: '+1 to AC while wearing armor.' },
  { slug: 'dueling', name: 'Dueling', description: '+2 to damage rolls when wielding a melee weapon in one hand.' },
  { slug: 'great-weapon', name: 'Great Weapon Fighting', description: 'Reroll 1s and 2s on damage dice for two-handed or versatile weapons.' },
  { slug: 'protection', name: 'Protection', description: 'Use reaction to impose disadvantage on an attack against an ally within 5ft (requires shield).' },
  { slug: 'blind-fighting', name: 'Blind Fighting', description: 'Blindsight 10ft.' },
  { slug: 'interception', name: 'Interception', description: 'Use reaction to reduce damage to a creature within 5ft by 1d10 + proficiency bonus.' },
  { slug: 'blessed-warrior', name: 'Blessed Warrior', description: 'Learn two Cleric cantrips. They count as paladin spells, and CHA is your spellcasting ability for them.' },
]

const RANGER_STYLES: FightingStyle[] = [
  { slug: 'archery', name: 'Archery', description: '+2 to attack rolls with ranged weapons.' },
  { slug: 'defense', name: 'Defense', description: '+1 to AC while wearing armor.' },
  { slug: 'dueling', name: 'Dueling', description: '+2 to damage rolls when wielding a melee weapon in one hand.' },
  { slug: 'two-weapon', name: 'Two-Weapon Fighting', description: 'Add ability modifier to the damage of your off-hand attack.' },
  { slug: 'blind-fighting', name: 'Blind Fighting', description: 'Blindsight 10ft.' },
  { slug: 'druidic-warrior', name: 'Druidic Warrior', description: 'Learn two Druid cantrips. WIS is your spellcasting modifier for them.' },
  { slug: 'thrown-weapon', name: 'Thrown Weapon Fighting', description: '+2 to damage with thrown weapons.' },
]

// ── Class Definitions ──────────────────────────────────────────────────────

export const CLASS_OPTIONS: Record<string, ClassOptionsDef> = {

  artificer: {
    hitDie: 8,
    primaryAbility: 'Intelligence',
    savingThrows: ['Constitution', 'Intelligence'],
    armorTraining: 'Light & medium armor, shields',
    weaponTraining: 'Simple weapons; hand crossbows, heavy crossbows',
    toolProficiency: "Thieves' tools, tinker's tools, one artisan's tool of choice",
    skillChoices: ['Arcana', 'History', 'Investigation', 'Medicine', 'Nature', 'Perception', 'Sleight of Hand'],
    numSkillChoices: 2,
    cantripsKnown: 2,
    cantripsAtLevel: [10, 14],
    preparedCaster: true,
    // index = level-1; values = total infusions known / max active
    infusionsKnownAtLevel:  [0,4,4,4,4,6,6,6,6,8,8,8,8,10,10,10,10,12,12,12],
    infusionsActiveAtLevel: [0,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,6,6,6],
    subclasses: [
      { slug: 'alchemist', name: 'Alchemist', level: 3, grantedSpells: [
        gs(3,1,'Healing Word'), gs(3,1,'Ray of Sickness'), gs(5,2,'Flaming Sphere'), gs(5,2,"Melf's Acid Arrow"), gs(9,3,'Gaseous Form'), gs(9,3,'Mass Healing Word'), gs(13,4,'Blight'), gs(13,4,'Death Ward'), gs(17,5,'Cloudkill'), gs(17,5,'Raise Dead'),
      ], description: 'Brew experimental elixirs that grant random benefits, and fling vials of corrosive or restorative fluid.', features: [
        { level: 3, name: 'Alchemist Spells', description: 'You always have Healing Word, Ray of Sickness, Flaming Sphere, Melf\'s Acid Arrow, Gaseous Form, Mass Healing Word, Blight, Death Ward, Cloudkill, and Raise Dead prepared (gaining each pair at levels 3, 5, 9, 13, 17).' },
        { level: 3, name: 'Experimental Elixir', description: 'When you finish a long rest, you can magically produce an experimental elixir in an empty flask you touch (two at 6th level, three at 15th), rolling on the Experimental Elixir table for each: Healing (the drinker regains 2d4 + your INT modifier HP), Swiftness (+10 ft walking speed for 1 hour), Resilience (+1 AC for 10 minutes), Boldness (add 1d4 to attack rolls and saving throws for 1 minute), Flight (10 ft flying speed for 10 minutes), or Transformation (as Alter Self for 10 minutes). Drinking one takes an action; an elixir lasts until drunk or your next long rest. As an action you can make another by expending a spell slot of 1st level or higher, choosing its effect.' },
        { level: 5, name: 'Alchemical Savant', description: 'Whenever you cast a spell using your alchemist\'s supplies as the spellcasting focus, you gain a bonus equal to your INT modifier (minimum +1) to one roll of the spell that restores hit points or deals acid, fire, necrotic, or poison damage.' },
        { level: 9, name: 'Restorative Reagents', description: 'Whenever a creature drinks one of your experimental elixirs, it gains temporary hit points equal to 2d6 + your INT modifier (minimum 1). You can also cast Lesser Restoration without a spell slot or preparing it, using alchemist\'s supplies as the focus, a number of times equal to your INT modifier (minimum once) per long rest.' },
        { level: 15, name: 'Chemical Mastery', description: 'You gain resistance to acid and poison damage and immunity to the poisoned condition. You can cast Greater Restoration and Heal without a spell slot, preparing them, or their material components, using alchemist\'s supplies as the focus; each once per long rest.' },
      ] },
      { slug: 'armorer', name: 'Armorer', level: 3, grantedSpells: [
        gs(3,1,'Magic Missile'), gs(3,1,'Thunderwave'), gs(5,2,'Mirror Image'), gs(5,2,'Shatter'), gs(9,3,'Hypnotic Pattern'), gs(9,3,'Lightning Bolt'), gs(13,4,'Fire Shield'), gs(13,4,'Greater Invisibility'), gs(17,5,'Passwall'), gs(17,5,'Wall of Force'),
      ], description: 'Infuse your armor for Guardian mode (thunder gauntlets, defensive field) or Infiltrator mode (lightning launcher, dampening field).', features: [
        { level: 3, name: 'Arcane Armor', description: 'As an action with smith\'s tools, you turn a suit of armor you are wearing into Arcane Armor. It ignores any Strength requirement, works as a spellcasting focus for your artificer spells, can\'t be removed against your will, covers your whole body (the helmet retracts or deploys as a bonus action), and replaces any missing limbs. You can don or doff it as an action.' },
        { level: 3, name: 'Armor Model', description: 'Choose Guardian or Infiltrator; you can change it with smith\'s tools at the end of a short or long rest. Each model\'s special weapon uses your INT modifier for attack and damage rolls. Guardian: Thunder Gauntlets (1d8 thunder damage; a creature hit has disadvantage on attack rolls against targets other than you until the start of your next turn) and Defensive Field (bonus action: gain temporary hit points equal to your artificer level, proficiency bonus times per long rest). Infiltrator: Lightning Launcher (ranged, 90/300 ft, 1d6 lightning damage, and once on each of your turns an extra 1d6 lightning to a creature you hit), Powered Steps (+5 ft walking speed), and Dampening Field (advantage on Dexterity (Stealth) checks).' },
        { level: 5, name: 'Extra Attack', description: 'You can attack twice, instead of once, whenever you take the Attack action on your turn.' },
        { level: 9, name: 'Armor Modifications', description: 'For your infusions, your Arcane Armor counts as separate items: the armor (chest piece), boots, helmet, and the special weapon. Each can bear one infusion, and you can infuse two more items than normal, as long as the extra ones are part of your armor.' },
        { level: 15, name: 'Perfected Armor', description: 'Guardian: when a Huge or smaller creature you can see ends its turn within 30 ft of you, you can use your reaction to make it succeed on a STR save against your spell save DC or be pulled up to 25 ft toward you; if it ends within 5 ft of you, you can make a melee weapon attack against it as part of the reaction. Proficiency bonus uses per long rest. Infiltrator: a creature that takes lightning damage from your Lightning Launcher glimmers until the start of your next turn: it sheds dim light in a 5 ft radius, has disadvantage on attack rolls against you, and the next attack roll against it has advantage and deals an extra 1d6 lightning damage if it hits.' },
      ] },
      { slug: 'artillerist', name: 'Artillerist', level: 3, grantedSpells: [
        gs(3,1,'Shield'), gs(3,1,'Thunderwave'), gs(5,2,'Scorching Ray'), gs(5,2,'Shatter'), gs(9,3,'Fireball'), gs(9,3,'Wind Wall'), gs(13,4,'Ice Storm'), gs(13,4,'Wall of Fire'), gs(17,5,'Cone of Cold'), gs(17,5,'Wall of Force'),
      ], description: 'Create an eldritch cannon: a flamethrower, a force ballista, or a protector that grants temporary hit points.', features: [
        { level: 3, name: 'Eldritch Cannon', description: 'As an action with woodcarver\'s or smith\'s tools, create a Small or Tiny eldritch cannon in an unoccupied space within 5 ft (AC 18, hit points 5 × your artificer level, immune to poison and psychic damage). It lasts 1 hour, until reduced to 0 HP, or until you dismiss it as an action; you can have only one. As a bonus action you can activate it if it is within 60 ft (it can also move up to 15 ft if it has legs). Choose its type: Flamethrower (15 ft cone, DEX save against your spell save DC, 2d8 fire damage or half on a success), Force Ballista (ranged spell attack at a creature or object within 120 ft, 2d8 force damage and pushed up to 5 ft), or Protector (it and each creature of your choice within 10 ft gain 1d8 + your INT modifier (minimum +1) temporary hit points). Once you create a cannon, you can\'t again until you finish a long rest or expend a spell slot to create one.' },
        { level: 5, name: 'Arcane Firearm', description: 'After a long rest, you can use woodcarver\'s tools to carve sigils into a wand, staff, or rod, making it your arcane firearm. When you cast an artificer spell through it, roll a d8 and add it to one of the spell\'s damage rolls.' },
        { level: 9, name: 'Explosive Cannon', description: 'Your eldritch cannon\'s damage rolls increase by 1d8. As an action, you can command a cannon within 60 ft to detonate, destroying it: each creature within 20 ft of it makes a DEX save against your spell save DC, taking 3d8 force damage on a failure or half as much on a success.' },
        { level: 15, name: 'Fortified Position', description: 'You and your allies have half cover while within 10 ft of a cannon you create. You can now have two cannons at the same time: you can create both with the same action (but not the same spell slot) and activate both with the same bonus action.' },
      ] },
      { slug: 'battle-smith', name: 'Battle Smith', level: 3, grantedSpells: [
        gs(3,1,'Heroism'), gs(3,1,'Shield'), gs(5,2,'Branding Smite'), gs(5,2,'Warding Bond'), gs(9,3,'Aura of Vitality'), gs(9,3,'Conjure Barrage'), gs(13,4,'Aura of Purity'), gs(13,4,'Fire Shield'), gs(17,5,'Banishing Smite'), gs(17,5,'Mass Cure Wounds'),
      ], description: 'Forge a Steel Defender construct companion and use INT for weapon attacks with your magic items.', features: [
        { level: 3, name: 'Battle Ready', description: 'You gain proficiency with martial weapons. When you attack with a magic weapon, you can use INT instead of STR or DEX for the attack and damage rolls.' },
        { level: 3, name: 'Steel Defender', description: 'With smith\'s tools you build a steel defender (Medium construct, AC 15, hit points 2 + your INT modifier + 5 × your artificer level). It takes its turn right after yours; it moves and uses its reaction on its own, but takes only the Dodge action unless you use a bonus action to command it. It can attack with Force-Empowered Rend (your spell attack, 1d8 + PB force damage), use Repair three times a day (it or a construct or object within 5 ft regains 2d8 + PB hit points), and use its reaction, Deflect Attack, to give an attack against a creature within 5 ft of it disadvantage. Mending heals it 2d6. If it died within the last hour, you can revive it as an action with smith\'s tools and a spell slot of 1st level or higher. At the end of a long rest you can build a new one; any other you have dies.' },
        { level: 5, name: 'Extra Attack', description: 'You can attack twice, instead of once, whenever you take the Attack action on your turn.' },
        { level: 9, name: 'Arcane Jolt', description: 'When you hit a target with a magic weapon attack or your steel defender hits a target, you can channel magic through the strike: the target takes an extra 2d6 force damage, or a creature or object you can see within 30 ft of the target regains 2d6 hit points. You can do so a number of times equal to your INT modifier (minimum once) per long rest, but no more than once a turn.' },
        { level: 15, name: 'Improved Defender', description: 'Your Arcane Jolt\'s extra damage and healing increase to 4d6. Your steel defender gains a +2 bonus to AC, and whenever it uses its Deflect Attack, the attacker takes force damage equal to 1d4 + your INT modifier.' },

      ] },
    ],
    features: [
      { level: 1, name: 'Magical Tinkering', description: 'With thieves\' tools or artisan\'s tools in hand, touch a Tiny nonmagical object and give it one magical property: it sheds bright light in a 5 ft radius and dim light for 5 more; it plays a recorded message of up to 6 seconds when tapped; it gives off an odor or a nonverbal sound; or a static picture or text appears on it. You can have a number of objects equal to your INT modifier (minimum one) affected at once.' },
      { level: 1, name: 'Spellcasting (INT)', description: 'Prepare spells from the Artificer list equal to INT mod + half Artificer level (min 1). Cast using INT.' },
      { level: 2, name: 'Infuse Item', description: 'Learn 4 infusions at L2 (more as you level) and keep 2 active at once (more as you level). Most put magic into a nonmagical item you carry (Enhanced Weapon, Enhanced Defense, Repeating Shot…); Homunculus Servant creates a creature and Replicate Magic Item makes a magic item. Manage them on the Inventory tab.' },
      { level: 3, name: 'Artificer Specialist', description: 'Choose your Artificer subclass (Alchemist, Armorer, Artillerist, or Battle Smith).' },
      { level: 3, name: 'The Right Tool for the Job', description: 'With thieves\' tools or artisan\'s tools in hand, you can magically create one set of artisan\'s tools in an unoccupied space within 5 ft. It takes 1 hour of uninterrupted work, which can coincide with a short or long rest. The tools vanish if you use this feature again.' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 6, name: 'Tool Expertise', description: 'Double your proficiency bonus on any ability check using a tool you are proficient with.' },
      { level: 7, name: 'Flash of Genius', description: 'Reaction: when you or a creature within 30ft makes an ability check or saving throw, add your INT modifier to the roll. INT mod uses per long rest.' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 10, name: 'Magic Item Adept', description: 'Attune to up to 4 magic items. Crafting a common or uncommon magic item takes you a quarter of the normal time and costs you half as much gold.' },
      { level: 11, name: 'Spell-Storing Item', description: 'When you finish a long rest, you can store a 1st- or 2nd-level artificer spell with a casting time of 1 action in a simple or martial weapon or a spellcasting focus you touch. A creature holding it can take an action to cast the spell from it, using your spellcasting ability modifier, until it has been used twice your INT modifier times (minimum twice) or you store another spell.' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 14, name: 'Magic Item Savant', description: 'Attune to up to 5 magic items. Ignore all class, race, spell, and level requirements on magic items.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 18, name: 'Magic Item Master', description: 'Attune to up to 6 magic items.' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Soul of Artifice', description: '+1 bonus to all saving throws per magic item you are currently attuned to (max +6). If you are reduced to 0 HP, you can use a reaction to end one of your infusions and drop to 1 HP instead.' },
    ],
  },

  barbarian: {
    hitDie: 12,
    primaryAbility: 'Strength',
    savingThrows: ['Strength', 'Constitution'],
    armorTraining: 'Light & medium armor, shields',
    weaponTraining: 'Simple and martial weapons',
    skillChoices: ['Animal Handling', 'Athletics', 'Intimidation', 'Nature', 'Perception', 'Survival'],
    numSkillChoices: 2,
    subclasses: [
      { slug: 'berserker', name: 'Path of the Berserker', level: 3, description: 'Frenzy: extra bonus action attack each turn of rage (gain exhaustion). Mindless Rage: immune to charmed/frightened while raging.', features: [
        { level: 3, name: 'Frenzy', description: 'While raging, you can enter a frenzy. For the duration of your rage you can make one melee weapon attack as a bonus action each turn. When your rage ends, you gain one level of exhaustion.' },
        { level: 6, name: 'Mindless Rage', description: 'You can\'t be charmed or frightened while raging. If you are charmed or frightened when you enter your rage, the effect is suspended for the duration of the rage.' },
        { level: 10, name: 'Intimidating Presence', description: 'As an action, frighten a creature you can see within 30 ft that can see or hear you: it makes a WIS save (DC 8 + PB + CHA modifier) or is frightened of you until the end of your next turn. On later turns you can use your action to extend it to the end of your next turn. It ends if the creature ends its turn out of your sight or more than 60 ft away. If it succeeds on the save, you can\'t use this feature on it again for 24 hours.' },
        { level: 14, name: 'Retaliation', description: 'When you take damage from a creature within 5ft, you can use your reaction to make one melee weapon attack against that creature.' },
      ] },
      { slug: 'totem-warrior', name: 'Path of the Totem Warrior', level: 3, description: 'Bond with a totem animal at 3rd, 6th and 14th level: Bear (resistance to all damage but psychic while raging), Eagle, Elk, Tiger or Wolf.', features: [
        { level: 3, name: 'Spirit Seeker', description: 'You can cast Beast Sense and Speak with Animals as rituals.' },
        { level: 3, name: 'Totem Spirit', description: 'Choose a totem animal: Bear (while raging, resistance to all damage except psychic), Eagle (while raging and not in heavy armor, other creatures have disadvantage on opportunity attacks against you, and you can Dash as a bonus action), Elk (while raging and not in heavy armor, +15 ft walking speed), Tiger (while raging, +10 ft to your long jumps and +3 ft to your high jumps), or Wolf (while raging, your friends have advantage on melee attack rolls against any creature within 5 ft of you that is hostile to you).' },
        { level: 6, name: 'Aspect of the Beast', description: 'Choose a totem animal: Bear (double carrying capacity; advantage on STR checks to push, pull, lift, or break objects), Eagle (see up to 1 mile away clearly; dim light doesn\'t give disadvantage on Wisdom (Perception) checks), Elk (mounted or on foot, your travel pace is doubled, as is that of up to ten companions within 60 ft), Tiger (proficiency in two of Athletics, Acrobatics, Stealth, and Survival), or Wolf (track at a fast pace; move stealthily at a normal pace).' },
        { level: 10, name: 'Spirit Walker', description: 'Cast Commune with Nature as a ritual, calling on your totem spirits.' },
        { level: 14, name: 'Totemic Attunement', description: 'Choose a totem animal: Bear (while raging, any creature within 5 ft of you that is hostile to you has disadvantage on attack rolls against targets other than you or another such barbarian; not one that can\'t see or hear you or can\'t be frightened), Eagle (while raging, a flying speed equal to your walking speed; you fall if you end your turn in the air with nothing else holding you aloft), Elk (while raging, bonus action: move through the space of a Large or smaller creature, which makes a STR save (DC 8 + STR modifier + PB) or is knocked prone and takes 1d12 + STR modifier bludgeoning damage), Tiger (while raging, if you move at least 20 ft in a straight line toward a Large or smaller target right before attacking it, you can make one more melee weapon attack against it as a bonus action), or Wolf (while raging, when you hit a Large or smaller creature with a melee weapon attack, bonus action: knock it prone).' },
      ] },
      { slug: 'ancestral-guardian', name: 'Path of the Ancestral Guardian', level: 3, description: 'Ancestral Protectors: first creature you hit while raging has disadvantage on attacks vs targets other than you.', features: [
        { level: 3, name: 'Ancestral Protectors', description: 'While raging, the first creature you hit on each turn is beset by spectral warriors. That creature has disadvantage on attack rolls against targets other than you, and other creatures have resistance to the damage it deals (until start of your next turn).' },
        { level: 6, name: 'Spirit Shield', description: 'While raging, when another creature you can see within 30 ft takes damage, you can use your reaction to reduce that damage by 2d6 (3d6 at 10th level, 4d6 at 14th).' },
        { level: 10, name: 'Consult the Spirits', description: 'You can cast Augury or Clairvoyance without a spell slot or material components (WIS is your spellcasting ability); Clairvoyance\'s sensor is one of your ancestral spirits. Once you cast either this way, you can\'t again until you finish a short or long rest.' },
        { level: 14, name: 'Vengeful Ancestors', description: 'When Spirit Shield reduces damage to a creature, the attacker takes the same amount of force damage.' },
      ] },
      { slug: 'storm-herald', name: 'Path of the Storm Herald', level: 3, description: 'Aura of elemental fury while raging: Desert (fire damage to everyone else nearby), Sea (lightning at one creature), Tundra (temporary hit points for allies).', features: [
        { level: 3, name: 'Storm Aura', description: 'While raging you emanate a 10 ft aura of your environment: Desert, Sea, or Tundra (you can change it whenever you gain a barbarian level). It activates when you enter your rage, and you can activate it again as a bonus action on each of your turns while raging. Saves against it use DC 8 + PB + CON modifier. Desert: each other creature in the aura takes 2 fire damage (3 at 5th level, 4 at 10th, 5 at 15th, 6 at 20th). Sea: one other creature in the aura makes a DEX save, taking 1d6 lightning damage on a failure or half on a success (2d6 at 10th level, 3d6 at 15th, 4d6 at 20th). Tundra: each creature of your choice in the aura gains 2 temporary hit points (3 at 5th level, 4 at 10th, 5 at 15th, 6 at 20th).' },
        { level: 6, name: 'Storm Soul', description: 'Desert: resistance to fire damage; you don\'t suffer the effects of extreme heat; and as an action you can set alight a flammable object you touch that isn\'t worn or carried. Sea: resistance to lightning damage; you can breathe underwater; and a 30 ft swimming speed. Tundra: resistance to cold damage; you don\'t suffer the effects of extreme cold; and as an action you can turn a 5 ft cube of water you touch into ice, which melts after 1 minute.' },
        { level: 10, name: 'Shielding Storm', description: 'Each creature of your choice has the damage resistance you gained from Storm Soul while it is in your aura.' },
        { level: 14, name: 'Raging Storm', description: 'Desert: immediately after a creature in your aura hits you with an attack, you can use your reaction to make it make a DEX save; on a failure it takes fire damage equal to half your barbarian level. Sea: when you hit a creature in your aura with an attack, you can use your reaction to make it make a STR save or be knocked prone. Tundra: whenever your aura activates, you can choose one creature you can see in it; it makes a STR save or its speed is 0 until the start of your next turn.' },
      ] },
      { slug: 'zealot', name: 'Path of the Zealot', level: 3, description: 'Divine Fury: first hit each turn while raging deals extra necrotic or radiant damage (1d6 + half barbarian level). Rage Beyond Death (14th): you don\'t die while raging.', features: [
        { level: 3, name: 'Divine Fury', description: 'While raging, on your first hit each turn, deal an extra 1d6 + half your Barbarian level (round down) necrotic or radiant damage (your choice when you take this path).' },
        { level: 3, name: 'Warrior of the Gods', description: 'If a spell, such as Raise Dead, has the sole effect of restoring you to life (but not undeath), the caster doesn\'t need material components to cast it on you.' },
        { level: 6, name: 'Fanatical Focus', description: 'If you fail a saving throw while raging, you can reroll it, and you must use the new roll. You can use this ability only once per rage.' },
        { level: 10, name: 'Zealous Presence', description: 'As a bonus action, unleash a battle cry. Up to 10 creatures of your choice within 60ft that can hear you gain advantage on attack rolls and saving throws until the start of your next turn. Once used, you must finish a long rest to use it again.' },
        { level: 14, name: 'Rage Beyond Death', description: 'While raging, having 0 hit points doesn\'t knock you unconscious. You still make death saving throws and suffer the normal effects of taking damage at 0 HP, but if you would die from failing them, you don\'t die until your rage ends, and you die then only if you still have 0 hit points.' },
      ] },
      { slug: 'beast', name: 'Path of the Beast', level: 3, description: 'Form of the Beast: grow claws (2 attacks, 1d6 slashing), bite (1d8 piercing + temp HP), or tail (1d8 piercing + reaction trip).', features: [
        { level: 3, name: 'Form of the Beast', description: 'When you enter your rage, you manifest a natural weapon of your choice until it ends. It counts as a simple melee weapon, and you add your STR modifier to its attack and damage rolls. Bite: 1d8 piercing; once on each of your turns when you damage a creature with it, you regain hit points equal to your proficiency bonus if you have fewer than half your hit points. Claws: 1d6 slashing each; when you attack with a claw as part of the Attack action, you can make one more claw attack as part of the same action. Tail: reach, 1d8 piercing; when a creature you can see within 10 ft hits you with an attack roll, you can use your reaction to roll a d8 and add it to your AC against that attack.' },
        { level: 6, name: 'Bestial Soul', description: 'Your natural weapons count as magical. When you finish a short or long rest, choose one: a swimming speed equal to your walking speed, and you can breathe underwater; a climbing speed equal to your walking speed, and you can climb difficult surfaces, upside down on ceilings included, without an ability check; or, when you jump, you can make a STR (Athletics) check and extend the jump by the check\'s total in feet (once per turn).' },
        { level: 10, name: 'Infectious Fury', description: 'When you hit a creature with your natural weapons while raging, you can curse it: it must succeed on a WIS save (DC 8 + your CON modifier + your proficiency bonus) or suffer one of these, your choice: it uses its reaction to make a melee attack against another creature of your choice that you can see, or it takes 2d12 psychic damage. Proficiency bonus uses per long rest.' },
        { level: 14, name: 'Call the Hunt', description: 'When you enter your rage, you can choose a number of other willing creatures you can see within 30 ft equal to your CON modifier (minimum one). You gain 5 temporary hit points for each one that accepts. Until the rage ends, each of them can, once on each of its turns, roll a d6 and add it to the damage of an attack roll that hits. Proficiency bonus uses per long rest.' },

      ] },
      { slug: 'wild-magic', name: 'Path of Wild Magic', level: 3, description: 'Magic Awareness: sense spells and magic items within 60 ft. Wild Surge: a random magical effect when you enter your rage (necrotic tendrils, teleporting, exploding spirits, a force weapon, and more).', features: [
        { level: 3, name: 'Magic Awareness', description: 'As an action, you open your awareness to concentrated magic: until the end of your next turn, you know the location of any spell or magic item within 60 ft that isn\'t behind total cover, and you learn the school of any spell you sense. Proficiency bonus uses per long rest.' },
        { level: 3, name: 'Wild Surge', description: 'When you enter your rage, roll a d8 on the Wild Magic table (saves against it use DC 8 + PB + CON modifier); an effect that lasts ends with your rage. 1: each creature of your choice you can see within 30 ft makes a CON save or takes 1d12 necrotic damage, and you gain 1d12 temporary hit points. 2: you teleport up to 30 ft to an unoccupied space you can see; until your rage ends, you can do so again as a bonus action on each of your turns. 3: a spirit appears within 5 ft of a creature of your choice within 30 ft and explodes at the end of the turn (each creature within 5 ft of it makes a DEX save or takes 1d6 force damage); until your rage ends, you can summon another as a bonus action on each of your turns. 4: a weapon you hold deals force damage and gains the light and thrown (20/60 ft) properties, reappearing in your hand at the end of the turn if it leaves it. 5: whenever a creature hits you with an attack roll, it takes 1d6 force damage. 6: you gain +1 AC, and allies within 10 ft of you gain the same bonus. 7: the ground within 15 ft of you is difficult terrain for your enemies. 8: another creature you can see within 30 ft makes a CON save or takes 1d6 radiant damage and is blinded until the start of your next turn; until your rage ends, you can do so again as a bonus action on each of your turns.' },
        { level: 6, name: 'Bolstering Magic', description: 'Action: touch a creature (yourself included) and give it one of these: for 10 minutes, whenever it makes an attack roll or an ability check it can roll a d3 and add the number to the roll; or it rolls a d3 and regains one expended spell slot of that level or lower (a creature can receive this only once per long rest). Proficiency bonus uses per long rest.' },
        { level: 10, name: 'Unstable Backlash', description: 'While raging, immediately after you take damage or fail a saving throw, you can use your reaction to roll on the Wild Magic table; its effect replaces your current Wild Magic effect.' },
        { level: 14, name: 'Controlled Surge', description: 'Whenever you roll on the Wild Magic table, you can roll twice and choose which effect to use. If both rolls are the same, ignore the table and choose any effect.' },
      ] },
      { slug: 'battlerager', name: 'Path of the Battlerager', level: 3, description: 'Dwarves only, unless your DM allows otherwise (Sword Coast). Battlerager Armor: while raging in spiked armor, a bonus-action spike attack (1d4 piercing) and 3 piercing damage when you grapple. Reckless Abandon temp HP, dash as a bonus action while raging, Spiked Retribution.', features: [
        { level: 3, name: 'Battlerager Armor', description: 'While wearing spiked armor and raging, use a bonus action to make one melee weapon attack with your armor spikes against a target within 5 ft: 1d4 piercing damage, using STR for attack and damage. When you use the Attack action to grapple a creature, it takes 3 piercing damage if the grapple succeeds.' },
        { level: 6, name: 'Reckless Abandon', description: 'When you use Reckless Attack while raging, you gain temporary hit points equal to your CON modifier (minimum 1). They vanish when your rage ends.' },
        { level: 10, name: 'Battlerager Charge', description: 'You can take the Dash action as a bonus action while raging.' },
        { level: 14, name: 'Spiked Retribution', description: 'When a creature within 5 ft hits you with a melee attack, it takes 3 piercing damage if you are raging, not incapacitated and wearing spiked armor.' },
      ] },
      { slug: 'giant', name: 'Path of the Giant', level: 3, grantedProficiencies: { languages: 1 }, description: "Bigby's Glory of the Giants. Giant's Power: Giant (or another language) and Druidcraft or Thaumaturgy (WIS). Giant's Havoc: rage makes you Large with +5 ft reach and adds rage damage to thrown weapons. Elemental Cleaver, Mighty Impel, Demiurgic Colossus.", features: [
        { level: 3, name: "Giant's Power", description: 'You learn Giant (or another language of your choice if you know Giant) and the Druidcraft or Thaumaturgy cantrip (your choice; add it on the Spells tab). Wisdom is your spellcasting ability for it.' },
        { level: 3, name: "Giant's Havoc", description: 'While raging: Crushing Throw (add your Rage Damage to ranged attacks with a thrown weapon using STR) and Giant Stature (your reach increases by 5 ft and, if smaller than Large, you become Large if there is room).' },
        { level: 6, name: 'Elemental Cleaver', description: 'When you enter your rage, infuse a weapon you hold with acid, cold, fire, thunder or lightning: its damage becomes that type, it deals +1d6 of that type, and it gains the thrown property (20/60 ft), returning to your hand after it hits or misses. As a bonus action while raging you can change the type.' },
        { level: 10, name: 'Mighty Impel', description: 'Bonus action while raging: move a Medium or smaller creature within reach to an unoccupied space within 30 ft. An unwilling creature makes a STR save (DC 8 + PB + STR modifier); if it lands where nothing supports it, it falls and lands prone.' },
        { level: 14, name: 'Demiurgic Colossus', description: 'When you rage your reach increases by 10 ft, you can become Large or Huge, Mighty Impel works on Large or smaller creatures, and Elemental Cleaver deals 2d6.' },
      ] },
    ],
    features: [
      { level: 1, name: 'Rage', description: 'Bonus action: rage for 1 minute while not wearing heavy armor. While raging you have advantage on STR checks and saves, add your rage damage to melee weapon attacks using STR, and have resistance to bludgeoning, piercing, and slashing damage; you can\'t cast or concentrate on spells. It ends early if you are knocked unconscious or your turn ends without you having attacked a hostile creature or taken damage since your last turn. Rage damage: +2 (L1), +3 (L9), +4 (L16). Uses per long rest: 2 (L1), 3 (L3), 4 (L6), 5 (L12), 6 (L17), unlimited (L20).' },
      { level: 1, name: 'Unarmored Defense', description: 'AC = 10 + DEX mod + CON mod when not wearing armor.' },
      { level: 2, name: 'Reckless Attack', description: 'When you make your first attack on your turn, you can attack recklessly: you have advantage on melee weapon attack rolls using STR during this turn, but attack rolls against you have advantage until your next turn.' },
      { level: 2, name: 'Danger Sense', description: 'Advantage on DEX saving throws against effects you can see (traps, spells, environmental hazards). Doesn\'t work blinded/deafened/incapacitated.' },
      { level: 3, name: 'Primal Path', description: 'Choose your Barbarian subclass.' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 5, name: 'Extra Attack', description: 'Attack twice per Attack action.' },
      { level: 5, name: 'Fast Movement', description: '+10ft movement speed while not wearing heavy armor.' },
      { level: 6, name: 'Subclass Feature', description: 'Your Primal Path grants an additional feature.' },
      { level: 7, name: 'Feral Instinct', description: 'Advantage on initiative rolls. If surprised, you can act on your first turn as long as you enter rage before taking any actions.' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 9, name: 'Brutal Critical', description: 'Roll one extra weapon damage die on a critical hit with a melee attack (+2 dice at L13, +3 at L17).' },
      { level: 10, name: 'Subclass Feature', description: 'Your Primal Path grants an additional feature.' },
      { level: 11, name: 'Relentless Rage', description: 'If you drop to 0 HP while raging and don\'t die outright, you can make a DC 10 CON save to drop to 1 HP instead. Each later use raises the DC by 5; it resets to 10 when you finish a short or long rest.' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 14, name: 'Subclass Feature', description: 'Your Primal Path grants an additional feature.' },
      { level: 15, name: 'Persistent Rage', description: 'Your rage only ends early if you fall unconscious or choose to end it — no longer requires attacking or taking damage each turn.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 17, name: 'Brutal Critical', description: 'Now roll 3 extra damage dice on critical hits.' },
      { level: 18, name: 'Indomitable Might', description: 'If your total for a STR check is less than your STR score, use your STR score instead.' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Primal Champion', description: '+4 STR and +4 CON, and your maximum for those scores is now 24. Rages are now unlimited.' },
    ],
  },

  bard: {
    hitDie: 8,
    primaryAbility: 'Charisma',
    savingThrows: ['Dexterity', 'Charisma'],
    armorTraining: 'Light armor',
    weaponTraining: 'Simple weapons; hand crossbows, longswords, rapiers, shortswords',
    skillChoices: ['Acrobatics', 'Animal Handling', 'Arcana', 'Athletics', 'Deception', 'History', 'Insight', 'Intimidation', 'Investigation', 'Medicine', 'Nature', 'Perception', 'Performance', 'Persuasion', 'Religion', 'Sleight of Hand', 'Stealth', 'Survival'],
    numSkillChoices: 3,
    cantripsKnown: 2,
    cantripsAtLevel: [4, 10],
    spellsKnownAtL1: 4,
    spellsKnownTable: [4,5,6,7,8,9,10,11,12,14,15,15,16,18,19,19,20,22,22,22],
    expertiseAt: [3, 10],
    expertiseCount: 2,
    subclasses: [
      { slug: 'lore', name: 'College of Lore', level: 3, description: 'Cutting Words (reaction: subtract Bardic Inspiration die from enemy\'s roll). 3 bonus skill proficiencies. Magical Secrets at L6.', features: [
        { level: 3, name: 'Bonus Proficiencies', description: 'Gain proficiency in three skills of your choice.' },
        { level: 3, name: 'Cutting Words', description: 'Reaction: when a creature you can see within 60ft makes an attack roll, ability check, or damage roll, expend a Bardic Inspiration die to subtract the result from the roll. You can do so after the roll but before the DM says whether it succeeds, or before the damage is dealt. A creature that can\'t hear you or can\'t be charmed is immune.' },
        { level: 6, name: 'Additional Magical Secrets', description: 'Learn two spells of your choice from any class\'s list, each a cantrip or of a level you can cast. They count as bard spells for you but don\'t count against your spells known.' },
        { level: 14, name: 'Peerless Skill', description: 'When you make an ability check, you can expend one Bardic Inspiration die and add it to the roll, after rolling the check but before the DM says whether you succeed.' },
      ] },
      { slug: 'valor', name: 'College of Valor', level: 3, description: 'Combat Inspiration (inspire allies\' weapon damage or AC). Martial weapon & shield proficiency. Extra Attack at L6.', features: [
        { level: 3, name: 'Bonus Proficiencies', description: 'Gain proficiency with medium armor, shields, and martial weapons.' },
        { level: 3, name: 'Combat Inspiration', description: 'A creature that has a Bardic Inspiration die from you can roll it and add the result to a weapon damage roll or to its AC against one attack (as a reaction).' },
        { level: 6, name: 'Extra Attack', description: 'Attack twice per Attack action.' },
        { level: 14, name: 'Battle Magic', description: 'When you use your action to cast a Bard spell, you can make one weapon attack as a bonus action.' },
      ] },
      { slug: 'glamour', name: 'College of Glamour', level: 3, description: 'Mantle of Inspiration: spend Bardic Inspiration to grant temp HP + free movement to multiple allies.', features: [
        { level: 3, name: 'Mantle of Inspiration', description: 'As a bonus action, expend one Bardic Inspiration use and choose up to your CHA modifier (minimum one) creatures you can see within 60 ft. Each gains 5 temporary hit points (8 at 5th level, 11 at 10th, 14 at 15th) and can immediately use its reaction to move up to its speed without provoking opportunity attacks.' },
        { level: 3, name: 'Enthralling Performance', description: 'After performing for at least 1 minute, choose up to your CHA modifier (minimum one) humanoids within 60 ft that watched and listened to all of it. Each makes a WIS save against your spell save DC or is charmed by you for 1 hour: it idolizes you, speaks glowingly of you, and hinders anyone who opposes you. It ends early if the target takes damage, you attack it, or it sees you attack or damage its allies. Once per short or long rest.' },
        { level: 6, name: 'Mantle of Majesty', description: 'Bonus action: cast Command without a spell slot and take on an unearthly appearance for 1 minute or until your concentration ends (as if concentrating on a spell). Until then, you can cast Command as a bonus action on each of your turns without a slot, and a creature charmed by you automatically fails its save against it. Once per long rest.' },
        { level: 14, name: 'Unbreakable Majesty', description: 'Bonus action: take on a majestic presence for 1 minute or until you are incapacitated. The first time each turn a creature attacks you, it makes a CHA save against your spell save DC: on a failure it can\'t attack you this turn and must choose a new target or waste the attack; on a success it can attack you, but has disadvantage on saves against your spells on your next turn. Once per short or long rest.' },
      ] },
      { slug: 'swords', name: 'College of Swords', level: 3, description: 'Blade Flourishes: spend Bardic Inspiration to deal extra damage + push, defend, or distract. Fighting Style.', features: [
        { level: 3, name: 'Bonus Proficiencies', description: 'Gain proficiency with medium armor and scimitars.' },
        { level: 3, name: 'Fighting Style', description: 'Choose Dueling or Two-Weapon Fighting.' },
        { level: 3, name: 'Blade Flourish', description: 'When you take the Attack action, your walking speed increases by 10ft this turn. When you hit with a weapon attack, you can expend one Bardic Inspiration die: Defensive Flourish (add the die to the damage and to your AC until the start of your next turn), Slashing Flourish (add the die to the damage against the target and deal that much damage to each other creature of your choice you can see within 5 ft of you), or Mobile Flourish (add the die to the damage and push the target up to 5 ft plus the die\'s number in feet; then you can use your reaction to move up to your walking speed to a space within 5 ft of it). Only one Blade Flourish a turn.' },
        { level: 6, name: 'Extra Attack', description: 'Attack twice per Attack action.' },
        { level: 14, name: 'Master\'s Flourish', description: 'When you use a Blade Flourish option, roll a d6 instead of expending a Bardic Inspiration die.' },
      ] },
      { slug: 'whispers', name: 'College of Whispers', level: 3, description: 'Psychic Blades: spend Bardic Inspiration to deal extra psychic damage on a hit. Words of Terror. Shadow Lore.', features: [
        { level: 3, name: 'Psychic Blades', description: 'When you hit a creature with a weapon attack, you can expend one use of Bardic Inspiration to deal an extra 2d6 psychic damage (3d6 at 5th level, 5d6 at 10th, 8d6 at 15th). Once per round, on your turn.' },
        { level: 3, name: 'Words of Terror', description: 'After speaking to a humanoid alone for at least 1 minute, you can make it make a WIS save against your spell save DC. On a failure it is frightened of you or another creature of your choice for 1 hour, until it is attacked or damaged, or until it sees its allies attacked or damaged. On a success it has no hint you tried. Once per short or long rest.' },
        { level: 6, name: 'Mantle of Whispers', description: 'When a humanoid dies within 30 ft of you, you can use your reaction to capture its shadow. As an action, you can wear it as a disguise for 1 hour or until you end it as a bonus action: you look like the person and know what it would freely share with a casual acquaintance. A creature can see through it with a Wisdom (Insight) check contested by your Charisma (Deception) check, to which you add 5. Once per short or long rest.' },
        { level: 14, name: 'Shadow Lore', description: 'Action: whisper to a creature within 30 ft that can hear you and understands a language you know. It makes a WIS save against your spell save DC or is charmed by you for 8 hours or until you or your allies attack or damage it: believing you know its most mortifying secret, it obeys your commands for fear of it, though not to risk its life or fight for you. On a success it has no hint you tried. Once per long rest.' },
      ] },
      { slug: 'creation', name: 'College of Creation', level: 3, description: 'Mote of Potential: extra effects when using Bardic Inspiration. Performance of Creation: create a nonmagical item (Medium or smaller, larger as you level).', features: [
        { level: 3, name: 'Mote of Potential', description: 'When a creature uses a Bardic Inspiration die you gave, its mote adds: on an ability check, it rolls the die twice and chooses; on an attack roll, the target and each creature of your choice within 5 ft of it make a CON save against your spell save DC or take thunder damage equal to the die roll; on a saving throw, it gains temporary hit points equal to the die roll + your CHA modifier (minimum 1).' },
        { level: 3, name: 'Performance of Creation', description: 'Action: create one nonmagical item in an unoccupied space within 10 ft, Medium or smaller (Large at 6th level, Huge at 14th) and worth no more than 20 × your bard level gp. It lasts a number of hours equal to your proficiency bonus. Once per long rest, or again by expending a spell slot of 2nd level or higher.' },
        { level: 6, name: 'Animating Performance', description: 'Action: animate a Large or smaller nonmagical item within 30 ft that isn\'t worn or carried. It becomes a Dancing Item (AC 16, hit points 10 + 5 × your bard level, immune to poison and psychic damage) friendly to you for 1 hour; it acts right after you and takes only the Dodge action unless you command it with a bonus action. Once per long rest, or again by expending a spell slot of 3rd level or higher.' },
        { level: 14, name: 'Creative Crescendo', description: 'When you use Performance of Creation, you can create a number of items equal to your CHA modifier (minimum two); only one can be of the maximum size, and the rest are Small or Tiny. Your items are no longer limited by gold value.' },
      ] },
      { slug: 'eloquence', name: 'College of Eloquence', level: 3, description: 'Silver Tongue: treat 9 or lower as 10 on Persuasion/Deception. Unsettling Words: subtract Bardic Inspiration from a save. A creature that fails a roll with your Bardic Inspiration keeps the die.', features: [
        { level: 3, name: 'Silver Tongue', description: 'You are a master of persuasion. On a Persuasion or Deception check, you can treat a d20 roll of 9 or lower as a 10.' },
        { level: 3, name: 'Unsettling Words', description: 'Bonus action: expend one use of Bardic Inspiration and choose one creature you can see within 60ft. Roll the Bardic Inspiration die; the creature subtracts the number rolled from the next saving throw it makes before the start of your next turn.' },
        { level: 6, name: 'Unfailing Inspiration', description: 'When a creature uses your Bardic Inspiration die and fails the check or attack, they don\'t expend the die.' },
        { level: 6, name: 'Universal Speech', description: 'Action: choose up to your CHA modifier (minimum one) creatures within 60 ft. For 1 hour they can magically understand you, whatever language you speak. Once per long rest, or again by expending a spell slot.' },
        { level: 14, name: 'Infectious Inspiration', description: 'When a creature uses your Bardic Inspiration die and succeeds, as a reaction you can grant a new Bardic Inspiration die to a different creature within 60ft who can hear you. You can use this reaction a number of times equal to your CHA mod (min 1) per long rest.' },
      ] },
      { slug: 'spirits', name: 'College of Spirits', level: 3, grantedSpells: [gs(3,0,'Guidance')], description: "Van Richten's Guide to Ravenloft. Guidance (60 ft range), a Spiritual Focus (candle, crystal ball, skull, spirit board or tarokka deck), Tales from Beyond told with Bardic Inspiration, Spirit Session rituals.", features: [
        { level: 3, name: 'Guiding Whispers', description: "You learn the Guidance cantrip, which doesn't count against your bard cantrips. For you its range is 60 ft." },
        { level: 3, name: 'Spiritual Focus', description: 'A candle, crystal ball, skull, spirit board or tarokka deck can be your spellcasting focus for bard spells. From 6th level, when you cast a bard spell that deals damage or restores hit points through it, roll a d6 and add it to one damage or healing roll.' },
        { level: 3, name: 'Tales from Beyond', description: 'Bonus action while holding your Spiritual Focus: spend a Bardic Inspiration and roll your Bardic Inspiration die on the Spirit Tales table (Tale of the Clever Animal, Renowned Duelist, Beloved Friends, Runaway, Avenger, Traveler, Beguiler, Phantom, Brute, Dragon, Angel, Mind-Bender). Use an action to bestow it on a creature within 30 ft (you included). You keep one tale at a time until a rest.' },
        { level: 6, name: 'Spirit Session', description: 'An hour-long ritual (during a short or long rest) with up to PB willing creatures: temporarily learn one Divination or Necromancy spell from any class, of a level no higher than the number of participants and one you can cast. It counts as a bard spell until a long rest. Once per long rest.' },
        { level: 14, name: 'Mystical Connection', description: 'When you roll on the Spirit Tales table, roll twice and choose; doubles let you choose any tale.' },
      ] },
    ],
    features: [
      { level: 1, name: 'Spellcasting (CHA)', description: 'Cast Bard spells using CHA. Know a limited number of spells that can be swapped when you level up.' },
      { level: 1, name: 'Bardic Inspiration', description: 'Bonus action: grant one creature a Bardic Inspiration die to add to one roll within the next 10 minutes. Uses = CHA mod/LR. Die: d6 (L1), d8 (L5), d10 (L10), d12 (L15).' },
      { level: 2, name: 'Jack of All Trades', description: 'Add half your proficiency bonus (rounded down) to any ability check you aren\'t proficient in.' },
      { level: 2, name: 'Song of Rest', description: 'During a short rest, allies who hear you regain extra HP when spending Hit Dice: 1d6 (L2), 1d8 (L9), 1d10 (L13), 1d12 (L17).' },
      { level: 3, name: 'Bard College', description: 'Choose your Bard subclass.' },
      { level: 3, name: 'Expertise', description: 'Choose two of your skill proficiencies: your proficiency bonus is doubled for any ability check you make with them.' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 5, name: 'Font of Inspiration', description: 'Regain all expended Bardic Inspiration uses on a short rest (not just long rest).' },
      { level: 5, name: 'Bardic Inspiration', description: 'Bardic Inspiration die becomes d8.' },
      { level: 6, name: 'Countercharm', description: 'As an action, start a performance. Until end of your next turn, all friendly creatures within 30ft have advantage on saves vs charmed and frightened.' },
      { level: 6, name: 'Subclass Feature', description: 'Your Bard College grants an additional feature.' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 10, name: 'Magical Secrets', description: 'Learn 2 spells from any class\'s spell list. They count as Bard spells for you. (Repeat at L14 and L18.)' },
      { level: 10, name: 'Bardic Inspiration', description: 'Bardic Inspiration die becomes d10.' },
      { level: 10, name: 'Expertise', description: 'Choose two more of your skill proficiencies to gain Expertise.' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 14, name: 'Magical Secrets', description: 'Learn 2 more spells from any class list.' },
      { level: 14, name: 'Subclass Feature', description: 'Your Bard College grants an additional feature.' },
      { level: 15, name: 'Bardic Inspiration', description: 'Bardic Inspiration die becomes d12.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 18, name: 'Magical Secrets', description: 'Learn 2 more spells from any class list.' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Superior Inspiration', description: 'When you roll initiative with no Bardic Inspiration remaining, you regain one use.' },
    ],
  },

  cleric: {
    hitDie: 8,
    primaryAbility: 'Wisdom',
    savingThrows: ['Wisdom', 'Charisma'],
    armorTraining: 'Light & medium armor, shields (heavy armor with some domains)',
    weaponTraining: 'Simple weapons',
    skillChoices: ['History', 'Insight', 'Medicine', 'Persuasion', 'Religion'],
    numSkillChoices: 2,
    cantripsKnown: 3,
    cantripsAtLevel: [4, 10],
    preparedCaster: true,
    subclasses: [
      { slug: 'life', name: 'Life Domain', level: 1, grantedSpells: [
        gs(1,1,'Bless'), gs(1,1,'Cure Wounds'), gs(3,2,'Lesser Restoration'), gs(3,2,'Spiritual Weapon'),
        gs(5,3,'Beacon of Hope'), gs(5,3,'Revivify'), gs(7,4,'Death Ward'), gs(7,4,'Guardian of Faith'),
        gs(9,5,'Mass Cure Wounds'), gs(9,5,'Raise Dead'),
      ], description: 'Heavy armor. Disciple of Life: healing spells restore 2 + spell level extra HP. Preserve Life Channel Divinity: restore HP to multiple creatures. Blessed Healer: regain HP when you heal others.', features: [
        { level: 1, name: 'Bonus Proficiency', description: 'Gain proficiency with heavy armor.' },
        { level: 1, name: 'Disciple of Life', description: 'Whenever you use a spell of 1st level or higher to restore HP to a creature, it regains additional HP equal to 2 + the spell\'s level.' },
        { level: 2, name: 'Preserve Life', description: 'Channel Divinity: as an action, restore HP to any number of creatures within 30ft, dividing up to 5 × Cleric level HP among them. Can\'t restore a creature above half its HP maximum.' },
        { level: 6, name: 'Blessed Healer', description: 'When you cast a healing spell of 1st level or higher that restores HP to another creature, you regain HP equal to 2 + the spell\'s level.' },
        { level: 8, name: 'Divine Strike', description: 'Once per turn when you hit with a weapon attack, deal an extra 1d8 radiant damage (2d8 at L14).' },
        { level: 17, name: 'Supreme Healing', description: 'When you would normally roll one or more dice to restore HP with a spell, instead use the highest number possible for each die.' },
      ] },
      { slug: 'light', name: 'Light Domain', level: 1, grantedSpells: [
        gs(1,0,'Light'),   // Bonus Cantrip (PHB p.60)
        gs(1,1,'Burning Hands'), gs(1,1,'Faerie Fire'), gs(3,2,'Flaming Sphere'), gs(3,2,'Scorching Ray'),
        gs(5,3,'Daylight'), gs(5,3,'Fireball'), gs(7,4,'Guardian of Faith'), gs(7,4,'Wall of Fire'),
        gs(9,5,'Flame Strike'), gs(9,5,'Scrying'),
      ], description: 'Warding Flare: reaction to impose disadvantage on attack vs you or ally. Radiance of the Dawn: Channel Divinity to dispel darkness and deal radiant damage.', features: [
        { level: 1, name: 'Bonus Cantrip', description: 'Gain the Light cantrip if you don\'t already know it.' },
        { level: 1, name: 'Warding Flare', description: 'Reaction: when a creature you can see within 30 ft attacks you, impose disadvantage on the attack roll with a flash of light (not on a creature that can\'t be blinded). WIS modifier uses (minimum once) per long rest.' },
        { level: 2, name: 'Radiance of the Dawn', description: 'Channel Divinity: as an action, dispel magical darkness within 30ft and deal 2d10 + Cleric level radiant damage to hostile creatures within 30ft (CON save for half, DC = your spell save DC).' },
        { level: 6, name: 'Improved Flare', description: 'You can also use Warding Flare when a creature you can see within 30 ft attacks a creature other than you.' },
        { level: 8, name: 'Potent Spellcasting', description: 'Add your WIS modifier to the damage you deal with any Cleric cantrip.' },
        { level: 17, name: 'Corona of Light', description: 'As an action, activate an aura of sunlight for 1 minute or until you dismiss it with another action: bright light in a 60 ft radius and dim light 30 ft beyond. Your enemies in the bright light have disadvantage on saving throws against any spell that deals fire or radiant damage.' },
      ] },
      { slug: 'trickery', name: 'Trickery Domain', level: 1, grantedSpells: [
        gs(1,1,'Charm Person'), gs(1,1,'Disguise Self'), gs(3,2,'Mirror Image'), gs(3,2,'Pass without Trace'),
        gs(5,3,'Blink'), gs(5,3,'Dispel Magic'), gs(7,4,'Dimension Door'), gs(7,4,'Polymorph'),
        gs(9,5,'Dominate Person'), gs(9,5,'Modify Memory'),
      ], description: 'Blessing of the Trickster: touch ally to give advantage on Stealth. Invoke Duplicity: create an illusion duplicate.', features: [
        { level: 1, name: 'Blessing of the Trickster', description: 'As an action, touch a willing creature other than yourself to give it advantage on Dexterity (Stealth) checks for 1 hour or until you use this feature again.' },
        { level: 2, name: 'Invoke Duplicity', description: 'Channel Divinity: as an action, create a perfect illusion of yourself in an unoccupied space you can see within 30 ft, for 1 minute or until you lose concentration (as if concentrating on a spell). As a bonus action you can move it up to 30 ft, keeping it within 120 ft of you. You can cast spells as though you were in its space, and when you and it are both within 5 ft of a creature that can see it, you have advantage on attack rolls against that creature.' },
        { level: 6, name: 'Cloak of Shadows', description: 'Channel Divinity: as an action, become invisible until end of next turn or until you attack or cast a spell.' },
        { level: 8, name: 'Divine Strike', description: 'Once per turn when you hit with a weapon attack, deal an extra 1d8 poison damage (2d8 at L14).' },
        { level: 17, name: 'Improved Duplicity', description: 'Create up to four duplicates with Invoke Duplicity instead of one. As a bonus action, move any number of them up to 30ft each.' },
      ] },
      { slug: 'knowledge', name: 'Knowledge Domain', level: 1, grantedSpells: [
        gs(1,1,'Command'), gs(1,1,'Identify'), gs(3,2,'Augury'), gs(3,2,'Suggestion'),
        gs(5,3,'Nondetection'), gs(5,3,'Speak with Dead'), gs(7,4,'Arcane Eye'), gs(7,4,'Confusion'),
        gs(9,5,'Legend Lore'), gs(9,5,'Scrying'),
      ], description: 'Know Languages. Blessings of Knowledge: expertise in 2 INT skills. Read Thoughts Channel Divinity.', features: [
        { level: 1, name: 'Blessings of Knowledge', description: 'Learn two languages of your choice. Gain proficiency and expertise (double PB) in two of the following: Arcana, History, Nature, or Religion.' },
        { level: 2, name: 'Knowledge of the Ages', description: 'Channel Divinity: as an action, choose one skill or tool. For 10 minutes, you have proficiency with it.' },
        { level: 6, name: 'Channel Divinity: Read Thoughts', description: 'As an action, choose a creature you can see within 60 ft; it makes a WIS save (on a success, you can\'t use this on it again until a long rest). On a failure, you can read its surface thoughts for 1 minute while it is within 60 ft, and you can use your action to end this and cast Suggestion on it without a spell slot; it automatically fails its save against the spell.' },
        { level: 8, name: 'Potent Spellcasting', description: 'Add your WIS modifier to the damage you deal with any Cleric cantrip.' },
        { level: 17, name: 'Visions of the Past', description: 'After at least 1 minute of meditation and prayer, you receive dreamlike visions for up to a number of minutes equal to your WIS score (concentrating, as on a spell). Object Reading: holding an object, you see its previous owner, how it was lost, and recent significant events involving it. Area Reading: you see significant events in your surroundings within a number of days equal to your WIS score. Once per short or long rest.' },
      ] },
      { slug: 'nature', name: 'Nature Domain', level: 1, grantedSpells: [
        gs(1,1,'Animal Friendship'), gs(1,1,'Speak with Animals'), gs(3,2,'Barkskin'), gs(3,2,'Spike Growth'),
        gs(5,3,'Plant Growth'), gs(5,3,'Wind Wall'), gs(7,4,'Dominate Beast'), gs(7,4,'Grasping Vine'),
        gs(9,5,'Insect Plague'), gs(9,5,'Tree Stride'),
      ], description: 'Acolyte of Nature: druid cantrip + 1 skill. Heavy armor. Charm Animals and Plants Channel Divinity.', features: [
        { level: 1, name: 'Acolyte of Nature', description: 'Learn one Druid cantrip and one skill proficiency from Animal Handling, Nature, or Survival.' },
        { level: 1, name: 'Bonus Proficiency', description: 'Gain proficiency with heavy armor.' },
        { level: 2, name: 'Charm Animals and Plants', description: 'Channel Divinity: as an action, charm beasts and plants within 30ft for 1 minute (WIS save negates). Charmed creatures are friendly and won\'t attack you or your allies.' },
        { level: 6, name: 'Dampen Elements', description: 'Reaction: when you or a creature within 30ft takes acid, cold, fire, lightning, or thunder damage, grant resistance to that damage for this instance.' },
        { level: 8, name: 'Divine Strike', description: 'Once per turn when you hit with a weapon attack, deal an extra 1d8 cold, fire, or lightning damage (your choice each time; 2d8 at L14).' },
        { level: 17, name: 'Master of Nature', description: 'While creatures are charmed by your Charm Animals and Plants, you can take a bonus action on your turn to verbally command what each of them will do on its next turn.' },
      ] },
      { slug: 'tempest', name: 'Tempest Domain', level: 1, grantedSpells: [
        gs(1,1,'Fog Cloud'), gs(1,1,'Thunderwave'), gs(3,2,'Gust of Wind'), gs(3,2,'Shatter'),
        gs(5,3,'Call Lightning'), gs(5,3,'Sleet Storm'), gs(7,4,'Control Water'), gs(7,4,'Ice Storm'),
        gs(9,5,'Destructive Wave'), gs(9,5,'Insect Plague'),
      ], description: 'Heavy armor, martial weapons. Wrath of the Storm: reaction lightning/thunder damage when hit. Destructive Wrath: maximize lightning/thunder damage with Channel Divinity.', features: [
        { level: 1, name: 'Bonus Proficiencies', description: 'Gain proficiency with heavy armor and martial weapons.' },
        { level: 1, name: 'Wrath of the Storm', description: 'Reaction: when a creature within 5ft hits you, deal 2d8 lightning or thunder damage to it (DEX save for half, DC = spell save DC). Uses = WIS modifier per long rest.' },
        { level: 2, name: 'Destructive Wrath', description: 'Channel Divinity: when you roll lightning or thunder damage, maximize the damage instead of rolling.' },
        { level: 6, name: 'Thunderous Strike', description: 'When you deal lightning damage to a Large or smaller creature, push it up to 10ft away.' },
        { level: 8, name: 'Divine Strike', description: 'Once per turn when you hit with a weapon attack, deal an extra 1d8 thunder damage (2d8 at L14).' },
        { level: 17, name: 'Stormborn', description: 'Gain a flying speed equal to your current walking speed when not underground or indoors.' },
      ] },
      { slug: 'war', name: 'War Domain', level: 1, grantedSpells: [
        gs(1,1,'Divine Favor'), gs(1,1,'Shield of Faith'), gs(3,2,'Magic Weapon'), gs(3,2,'Spiritual Weapon'),
        gs(5,3,'Crusader\'s Mantle'), gs(5,3,'Spirit Guardians'), gs(7,4,'Freedom of Movement'), gs(7,4,'Stoneskin'),
        gs(9,5,'Flame Strike'), gs(9,5,'Hold Monster'),
      ], description: 'Heavy armor, martial weapons. War Priest: bonus action weapon attack (WIS mod/LR). Guided Strike: +10 to hit with Channel Divinity.', features: [
        { level: 1, name: 'Bonus Proficiencies', description: 'Gain proficiency with heavy armor and martial weapons.' },
        { level: 1, name: 'War Priest', description: 'When you use the Attack action, you can make one weapon attack as a bonus action. Uses = WIS modifier (min 1) per long rest.' },
        { level: 2, name: 'Guided Strike', description: 'Channel Divinity: when you make an attack roll, gain +10 to it (after seeing the roll, before the DM says whether it hits).' },
        { level: 6, name: "War God's Blessing", description: 'Channel Divinity: when a creature within 30 ft of you makes an attack roll, you can use your reaction to give it +10 to the roll (after seeing the roll, before the DM says whether it hits).' },
        { level: 8, name: 'Divine Strike', description: 'Once per turn when you hit with a weapon attack, deal an extra 1d8 damage of the same type as the weapon (2d8 at L14).' },
        { level: 17, name: 'Avatar of Battle', description: 'Gain resistance to bludgeoning, piercing, and slashing damage from nonmagical weapons.' },
      ] },
      { slug: 'arcana', name: 'Arcana Domain', level: 1, grantedProficiencies: { skills: ['arcana'] }, grantedSpells: [
        gs(1,1,'Detect Magic'), gs(1,1,'Magic Missile'), gs(3,2,'Magic Weapon'), gs(3,2,'Nystul\'s Magic Aura'),
        gs(5,3,'Dispel Magic'), gs(5,3,'Magic Circle'), gs(7,4,'Arcane Eye'), gs(7,4,'Leomund\'s Secret Chest'),
        gs(9,5,'Planar Binding'), gs(9,5,'Teleportation Circle'),
      ], description: 'Arcane Initiate: 2 Wizard cantrips. Arcane Abjuration Channel Divinity: turn/banish extraplanar creatures.', features: [
        { level: 1, name: 'Arcane Initiate', description: 'Gain proficiency in Arcana and two Wizard cantrips of your choice. They count as Cleric cantrips for you.' },
        { level: 2, name: 'Arcane Abjuration', description: 'Channel Divinity: as an action, one celestial, elemental, fey, or fiend within 30 ft that can hear you makes a WIS save or is turned for 1 minute or until it takes damage. From 5th level, one whose CR is at or below a threshold is banished for 1 minute instead, as Banishment without concentration (CR 1/2 at L5, CR 1 at L8, CR 2 at L11, CR 3 at L14, CR 4 at L17).' },
        { level: 6, name: 'Spell Breaker', description: 'When you restore HP to an ally with a healing spell, you can also end one spell on that ally of a level equal to or less than the healing spell\'s level.' },
        { level: 8, name: 'Potent Spellcasting', description: 'Add your WIS modifier to the damage you deal with any Cleric cantrip.' },
        { level: 17, name: 'Arcane Mastery', description: 'Choose 4 spells from the Wizard list (1 each of 6th, 7th, 8th, and 9th level). They are always prepared and count as Cleric spells for you.' },
      ] },
      { slug: 'death', name: 'Death Domain', level: 1, grantedSpells: [
        gs(1,1,'False Life'), gs(1,1,'Ray of Sickness'), gs(3,2,'Blindness/Deafness'), gs(3,2,'Ray of Enfeeblement'),
        gs(5,3,'Animate Dead'), gs(5,3,'Vampiric Touch'), gs(7,4,'Blight'), gs(7,4,'Death Ward'),
        gs(9,5,'Antilife Shell'), gs(9,5,'Cloudkill'),
      ], description: 'Reaper: necromancy cantrips can target a second creature. Touch of Death Channel Divinity: 5 + 2 × cleric level necrotic on a melee hit.', features: [
        { level: 1, name: 'Bonus Proficiency', description: 'Gain proficiency with martial weapons.' },
        { level: 1, name: 'Reaper', description: 'You learn one necromancy cantrip of your choice from any spell list. When you cast a necromancy cantrip that normally targets only one creature, it can instead target two creatures within range and within 5 ft of each other.' },
        { level: 2, name: 'Touch of Death', description: 'Channel Divinity: when you hit a creature with a melee attack, deal extra necrotic damage equal to 5 + twice your cleric level.' },
        { level: 6, name: 'Inescapable Destruction', description: 'Necrotic damage dealt by your cleric spells and Channel Divinity options ignores resistance to necrotic damage.' },
        { level: 8, name: 'Divine Strike', description: 'Once per turn when you hit with a weapon attack, deal an extra 1d8 necrotic damage (2d8 at L14).' },
        { level: 17, name: 'Improved Reaper', description: 'When you cast a necromancy spell of 1st through 5th level that targets only one creature, it can instead target two creatures within range and within 5 ft of each other. If the spell consumes material components, you must provide them for each target.' },
      ] },
      { slug: 'forge', name: 'Forge Domain', level: 1, grantedSpells: [
        gs(1,1,'Identify'), gs(1,1,'Searing Smite'), gs(3,2,'Heat Metal'), gs(3,2,'Magic Weapon'),
        gs(5,3,'Elemental Weapon'), gs(5,3,'Protection from Energy'), gs(7,4,'Fabricate'), gs(7,4,'Wall of Fire'),
        gs(9,5,'Animate Objects'), gs(9,5,'Creation'),
      ], description: 'Artisan\'s Blessing Channel Divinity: craft small metal items. Blessing of the Forge: bless one weapon or armor with +1.', features: [
        { level: 1, name: 'Bonus Proficiencies', description: 'Gain proficiency with heavy armor and smith\'s tools.' },
        { level: 1, name: 'Blessing of the Forge', description: 'At the end of a long rest, touch one nonmagical weapon or piece of armor. It becomes magical and gains +1 to attack/damage (if weapon) or +1 AC (if armor) until your next long rest.' },
        { level: 2, name: "Artisan's Blessing", description: 'Channel Divinity: in an hour-long ritual, create a nonmagical item that includes some metal (a simple or martial weapon, a suit of armor, ten pieces of ammunition, a set of tools, or another metal object) worth no more than 100 gp, laying out metal such as coins of the same value.' },
        { level: 6, name: 'Soul of the Forge', description: 'Gain resistance to fire damage. While wearing heavy armor, gain +1 to AC.' },
        { level: 8, name: 'Divine Strike', description: 'Once per turn when you hit with a weapon attack, deal an extra 1d8 fire damage (2d8 at L14).' },
        { level: 17, name: 'Saint of Forge and Fire', description: 'Gain immunity to fire damage. While wearing heavy armor, you have resistance to bludgeoning, piercing, and slashing damage from nonmagical weapons.' },
      ] },
      { slug: 'grave', name: 'Grave Domain', level: 1, grantedSpells: [
        gs(1,1,'Bane'), gs(1,1,'False Life'), gs(3,2,'Gentle Repose'), gs(3,2,'Ray of Enfeeblement'),
        gs(5,3,'Revivify'), gs(5,3,'Vampiric Touch'), gs(7,4,'Blight'), gs(7,4,'Death Ward'),
        gs(9,5,'Antilife Shell'), gs(9,5,'Raise Dead'),
      ], description: 'Circle of Mortality: maximize healing for creatures at 0 HP. Sentinel at Death\'s Door: reaction to turn a critical hit into a normal hit.', features: [
        { level: 1, name: 'Circle of Mortality', description: 'When you would roll dice to restore hit points with a spell to a creature at 0 hit points, you use the highest number possible for each die instead. You also learn Spare the Dying, which doesn\'t count against your cleric cantrips, has a range of 30 ft for you, and can be cast as a bonus action.' },
        { level: 1, name: 'Eyes of the Grave', description: 'As an action, you know the location of any undead within 60 ft that isn\'t behind total cover and isn\'t protected from divination magic, until the end of your next turn. Uses = WIS modifier (minimum 1) per long rest.' },
        { level: 2, name: 'Channel Divinity: Path to the Grave', description: 'As an action, you curse one creature you can see within 30 ft until the end of your next turn. The next time you or an ally hits it with an attack, it has vulnerability to all of that attack\'s damage, and then the curse ends.' },
        { level: 6, name: "Sentinel at Death's Door", description: 'Reaction: when you or a creature you can see within 30 ft suffers a critical hit, you can turn it into a normal hit; any effects triggered by the critical hit are canceled. Uses = WIS modifier (minimum 1) per long rest.' },
        { level: 8, name: 'Potent Spellcasting', description: 'Add your WIS modifier to the damage you deal with any Cleric cantrip.' },
        { level: 17, name: 'Keeper of Souls', description: 'When an enemy you can see dies within 60 ft of you, you or one creature of your choice within 60 ft of you regains hit points equal to the enemy\'s number of Hit Dice. You can\'t use this while incapacitated, and once you use it, you can\'t again until the start of your next turn.' },

      ] },
      { slug: 'order', name: 'Order Domain', level: 1, grantedSpells: [
        gs(1,1,'Command'), gs(1,1,'Heroism'), gs(3,2,'Hold Person'), gs(3,2,'Zone of Truth'),
        gs(5,3,'Mass Healing Word'), gs(5,3,'Slow'), gs(7,4,'Compulsion'), gs(7,4,'Locate Creature'),
        gs(9,5,'Commune'), gs(9,5,'Dominate Person'),
      ], description: 'Voice of Authority: when you cast a spell with a slot on an ally, they can make one weapon attack as reaction.', features: [
        { level: 1, name: 'Domain Spells', description: 'Always prepared: Command, Heroism (L1); Hold Person, Zone of Truth (L3); Mass Healing Word, Slow (L5); Compulsion, Locate Creature (L7); Commune, Dominate Person (L9).' },
        { level: 1, name: 'Bonus Proficiency', description: 'You gain proficiency with heavy armor.' },
        { level: 1, name: 'Voice of Authority', description: 'When you cast a spell of 1st level or higher using a spell slot on an ally, that ally can use their reaction to make one weapon attack against a creature of your choice within range.' },
        { level: 2, name: 'Channel Divinity: Order\'s Demand', description: 'Action: present your holy symbol. Each creature of your choice within 30ft that can see you must succeed on a WIS save or be charmed until the end of your next turn or until it takes damage. Charmed creatures drop whatever they\'re holding.' },
        { level: 6, name: 'Embodiment of the Law', description: 'When you cast an enchantment spell of 1st level or higher with a casting time of 1 action, you can change its casting time to a bonus action for that casting. WIS modifier uses (minimum once) per long rest.' },
        { level: 8, name: 'Divine Strike', description: 'Once per turn when you hit with a weapon attack, you deal an extra 1d8 psychic damage (2d8 at level 14).' },
        { level: 17, name: 'Order\'s Wrath', description: 'Once per turn, when you deal your Divine Strike damage to a creature, you can curse it until the start of your next turn. The next time one of your allies hits it with an attack, it takes an extra 2d8 psychic damage and the curse ends.' },
      ] },
      { slug: 'peace', name: 'Peace Domain', level: 1, grantedSpells: [
        gs(1,1,'Heroism'), gs(1,1,'Sanctuary'), gs(3,2,'Aid'), gs(3,2,'Warding Bond'),
        gs(5,3,'Beacon of Hope'), gs(5,3,'Sending'), gs(7,4,'Aura of Purity'), gs(7,4,'Otiluke\'s Resilient Sphere'),
        gs(9,5,'Greater Restoration'), gs(9,5,'Rary\'s Telepathic Bond'),
      ], description: 'Emboldening Bond: bond PB creatures; once a turn each adds 1d4 to an attack roll, save, or ability check while within 30 ft of another.', features: [
        { level: 1, name: 'Domain Spells', description: 'Always prepared: Heroism, Sanctuary (L1); Aid, Warding Bond (L3); Beacon of Hope, Sending (L5); Aura of Purity, Otiluke\'s Resilient Sphere (L7); Greater Restoration, Rary\'s Telepathic Bond (L9).' },
        { level: 1, name: 'Implement of Peace', description: 'You gain proficiency in the Insight, Performance, or Persuasion skill (your choice).' },
        { level: 1, name: 'Emboldening Bond', description: 'As an action, bond a number of willing creatures within 30 ft (yourself included) equal to your proficiency bonus, for 10 minutes or until you use this again. While within 30 ft of another bonded creature, each can add 1d4 to an attack roll, ability check, or saving throw it makes, once per turn. PB uses per long rest.' },
        { level: 2, name: 'Channel Divinity: Balm of Peace', description: 'As an action, move up to your speed without provoking opportunity attacks. When you move within 5 ft of any other creature during this action, you can restore 2d6 + your WIS modifier (minimum 1) hit points to it; each creature only once per use.' },
        { level: 6, name: 'Protective Bond', description: 'When a creature bonded by your Emboldening Bond is about to take damage, another bonded creature within 30 ft of it can use its reaction to teleport to an unoccupied space within 5 ft of it and take all of that damage instead.' },
        { level: 8, name: 'Potent Spellcasting', description: 'Add your WIS modifier to the damage you deal with Cleric cantrips.' },
        { level: 17, name: 'Expansive Bond', description: 'The range of your Emboldening Bond and Protective Bond becomes 60 ft, and a creature that uses Protective Bond to take another\'s damage has resistance to it.' },
      ] },
      { slug: 'twilight', name: 'Twilight Domain', level: 1, grantedSpells: [
        gs(1,1,'Faerie Fire'), gs(1,1,'Sleep'), gs(3,2,'Moonbeam'), gs(3,2,'See Invisibility'),
        gs(5,3,'Aura of Vitality'), gs(5,3,'Leomund\'s Tiny Hut'), gs(7,4,'Aura of Life'), gs(7,4,'Greater Invisibility'),
        gs(9,5,'Circle of Power'), gs(9,5,'Mislead'),
      ], description: 'Darkvision 300ft. Twilight Sanctuary Channel Divinity: 30ft aura granting temp HP or ending charmed/frightened.', features: [
        { level: 1, name: 'Domain Spells', description: 'Always prepared: Faerie Fire, Sleep (L1); Moonbeam, See Invisibility (L3); Aura of Vitality, Leomund\'s Tiny Hut (L5); Aura of Life, Greater Invisibility (L7); Circle of Power, Mislead (L9).' },
        { level: 1, name: 'Bonus Proficiencies', description: 'You gain proficiency with martial weapons and heavy armor.' },
        { level: 1, name: 'Eyes of Night', description: 'You have darkvision out to 300 ft. As an action, you can share it with willing creatures you can see within 10 ft, up to your WIS modifier (minimum one), for 1 hour. Once per long rest, or again by expending a spell slot.' },
        { level: 1, name: 'Vigilant Blessing', description: 'As an action, give one creature you touch (yourself included) advantage on its next initiative roll. It ends right after that roll or when you use this feature again.' },
        { level: 2, name: 'Channel Divinity: Twilight Sanctuary', description: 'As an action, a 30 ft sphere of dim light emanates from you for 1 minute or until you are incapacitated or die, moving with you. Whenever a creature (you included) ends its turn in the sphere, you can give it one benefit: 1d6 + your cleric level temporary hit points, or end one effect causing it to be charmed or frightened.' },
        { level: 6, name: 'Steps of Night', description: 'While in dim light or darkness, as a bonus action you gain a flying speed equal to your walking speed for 1 minute. PB uses per long rest.' },
        { level: 8, name: 'Divine Strike', description: 'Once per turn when you hit with a weapon attack, you deal an extra 1d8 radiant damage (2d8 at level 14).' },
        { level: 17, name: 'Twilight Shroud', description: 'The sphere from Twilight Sanctuary also provides half cover to all creatures inside it.' },
      ] },
    ],
    features: [
      { level: 1, name: 'Spellcasting (WIS)', description: 'Prepare WIS mod + Cleric level spells from the Cleric list each long rest. Cast using WIS.' },
      { level: 1, name: 'Divine Domain', description: 'Choose your Cleric subclass. Gain bonus spells always prepared (domain spells) and a domain feature.' },
      { level: 2, name: 'Channel Divinity', description: '1 use per short or long rest (2/rest at L6, 3/rest at L18). Use Turn Undead (force undead to flee) or your domain\'s Channel Divinity.' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 5, name: 'Destroy Undead', description: 'When you turn undead, creatures of CR 1/2 or lower are destroyed instead. CR threshold rises as you level (CR 1 at L8, CR 2 at L11, CR 3 at L14, CR 4 at L17).' },
      { level: 6, name: 'Channel Divinity', description: 'You now have 2 uses of Channel Divinity per rest.' },
      { level: 6, name: 'Subclass Feature', description: 'Your Divine Domain grants an additional feature.' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 8, name: 'Subclass Feature', description: 'Your Divine Domain grants a Potent Spellcasting or Divine Strike feature.' },
      { level: 10, name: 'Divine Intervention', description: 'Call on your deity for miraculous help. 1% chance × Cleric level of succeeding. 1/week if it works; recharges on long rest otherwise. Automatically succeeds at L20.' },
      { level: 11, name: 'Destroy Undead', description: 'Now destroys undead of CR 2 or lower.' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 14, name: 'Destroy Undead', description: 'Now destroys undead of CR 3 or lower.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 17, name: 'Destroy Undead', description: 'Now destroys undead of CR 4 or lower.' },
      { level: 17, name: 'Subclass Feature', description: 'Your Divine Domain grants an additional feature.' },
      { level: 18, name: 'Channel Divinity', description: 'You now have 3 uses of Channel Divinity per rest.' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Divine Intervention', description: 'Your Divine Intervention now succeeds automatically every 7 days.' },
    ],
  },

  druid: {
    hitDie: 8,
    primaryAbility: 'Wisdom',
    savingThrows: ['Intelligence', 'Wisdom'],
    armorTraining: 'Light & medium armor, shields (non-metal only)',
    weaponTraining: 'Clubs, daggers, darts, javelins, maces, quarterstaffs, scimitars, sickles, slings, spears',
    skillChoices: ['Arcana', 'Animal Handling', 'Insight', 'Medicine', 'Nature', 'Perception', 'Religion', 'Survival'],
    numSkillChoices: 2,
    cantripsKnown: 2,
    cantripsAtLevel: [4, 10],
    preparedCaster: true,
    subclasses: [
      { slug: 'land', name: 'Circle of the Land', level: 2, description: 'Natural Recovery: recover spell slots on SR. Bonus spells from chosen terrain (Arctic, Coast, Desert, Forest, Grassland, Mountain, Swamp, Underdark).', features: [
        { level: 2, name: 'Bonus Cantrip', description: 'Learn one additional Druid cantrip of your choice.' },
        { level: 2, name: 'Natural Recovery', description: 'Once per long rest, during a short rest, recover expended spell slots with a combined level of up to half your Druid level (rounded up). None can be 6th level or higher.' },
        { level: 2, name: 'Circle Spells', description: 'Choose a land (Arctic, Coast, Desert, Forest, Grassland, Mountain, Swamp, or Underdark). At 3rd, 5th, 7th, and 9th level you gain its circle spells, always prepared and not counted against your prepared spells.' },
        { level: 6, name: "Land's Stride", description: 'Moving through nonmagical difficult terrain costs no extra movement. Moving through nonmagical plants won\'t slow you or deal damage. Advantage on saves vs magical plants.' },
        { level: 10, name: "Nature's Ward", description: 'Immune to poison and disease; immune to charm and frightened effects by elementals and fey.' },
        { level: 14, name: "Nature's Sanctuary", description: 'Beasts and plants must succeed on a WIS save or fail to attack you. If they fail, they must choose a different target. On a success, they\'re immune to this effect for 24 hours.' },
      ] },
      { slug: 'moon', name: 'Circle of the Moon', level: 2, description: 'Combat Wild Shape: transform as bonus action; CR up to 1 at L2 (scales). Elemental Form (CR 5 elementals) at L10.', features: [
        { level: 2, name: 'Combat Wild Shape', description: 'You can Wild Shape as a bonus action rather than an action. While transformed, you can use a bonus action to expend a spell slot and regain 1d8 hit points per level of the slot.' },
        { level: 2, name: 'Circle Forms', description: 'Wild Shape maximum CR = Druid level ÷ 3 (rounded down, min 1) instead of the standard limit. At L2 this means CR 1; CR 3 at L9, etc.' },
        { level: 6, name: 'Primal Strike', description: 'Your Wild Shape attacks count as magical for the purpose of overcoming resistance and immunity to nonmagical attacks and damage.' },
        { level: 10, name: 'Elemental Wild Shape', description: 'Expend two uses of Wild Shape to transform into an Air, Earth, Fire, or Water Elemental (CR 5) instead of a beast.' },
        { level: 14, name: 'Thousand Forms', description: 'You can cast Alter Self at will.' },
      ] },
      { slug: 'dreams', name: 'Circle of Dreams', level: 2, description: 'Balm of the Summer Court: heal as a bonus action from a pool of fey healing dice. Hearth of Moonlight and Shadow (a hidden campsite). Walker in Dreams (magic at the end of a short rest).', features: [
        { level: 2, name: 'Balm of the Summer Court', description: 'You have a pool of d6s equal to your druid level, regained on a long rest. As a bonus action, choose a creature you can see within 120 ft and spend up to half your druid level in dice: it regains hit points equal to the total rolled and gains 1 temporary hit point per die spent.' },
        { level: 6, name: 'Hearth of Moonlight and Shadow', description: 'When you start a short or long rest, you can ward a 30 ft sphere around you. Inside it, you and your allies get +5 to Dexterity (Stealth) and Wisdom (Perception) checks, and light from open flames in it can\'t be seen from outside. It ends when the rest ends or you leave it.' },
        { level: 10, name: 'Hidden Paths', description: 'Bonus action: teleport up to 60ft to an unoccupied space you can see. Or as an action, teleport a willing creature within 5ft to an unoccupied space you can see within 30ft. Uses = WIS modifier per long rest.' },
        { level: 14, name: 'Walker in Dreams', description: 'When you finish a short rest, you can cast Dream (with you as the messenger), Scrying, or Teleportation Circle without a spell slot or material components. Teleportation Circle opens to the last place you finished a long rest on your current plane. Once per long rest.' },
      ] },
      { slug: 'shepherd', name: 'Circle of the Shepherd', level: 2, description: 'Speech of the Woods: speak with beasts, know Sylvan. Spirit Totem: summon Bear (HP aura), Hawk (attack bonus), Unicorn (healing) spirit as bonus action.', features: [
        { level: 2, name: 'Speech of the Woods', description: 'You learn to speak, read, and write Sylvan. Beasts can understand your speech, and you can decipher their noises and motions.' },
        { level: 2, name: 'Spirit Totem', description: 'Bonus action: summon a spirit to a point you can see within 60 ft, creating a 30 ft aura for 1 minute or until you are incapacitated (a bonus action moves it up to 60 ft). Once per short or long rest. Bear: each creature of your choice in the aura when it appears gains 5 + your druid level temporary hit points, and you and your allies have advantage on STR checks and saves while in it. Hawk: when a creature makes an attack roll against a target in the aura, you can use your reaction to give it advantage; you and your allies have advantage on Wisdom (Perception) checks while in it. Unicorn: you and your allies have advantage on checks to detect creatures in the aura, and when you cast a spell with a slot that restores hit points, each creature of your choice in the aura also regains hit points equal to your druid level.' },
        { level: 6, name: 'Mighty Summoner', description: 'Beasts and fey you summon or create with spells have 2 extra HP per HD, and their natural weapons count as magical.' },
        { level: 10, name: 'Guardian Spirit', description: 'Whenever a beast or fey you summoned or created with a spell ends its turn in your Spirit Totem\'s aura, it regains hit points equal to half your druid level.' },
        { level: 14, name: 'Faithful Summons', description: 'When you are reduced to 0 hit points or incapacitated against your will, you can immediately gain the benefits of Conjure Animals as if cast with a 9th-level slot: four beasts of your choice, challenge rating 2 or lower, appear within 20 ft of you and protect you if given no commands. They last 1 hour, with no concentration needed. Once per long rest.' },
      ] },
      { slug: 'spores', name: 'Circle of Spores', level: 2, grantedSpells: [
        gs(2,0,'Chill Touch'), gs(3,2,'Blindness/Deafness'), gs(3,2,'Gentle Repose'),
        gs(5,3,'Animate Dead'), gs(5,3,'Gaseous Form'), gs(7,4,'Blight'), gs(7,4,'Confusion'),
        gs(9,5,'Cloudkill'), gs(9,5,'Contagion'),
      ], description: 'Halo of Spores: reaction to deal necrotic damage (1d4, rising to 1d10) to a creature that moves within 10 ft of you or starts its turn there. Symbiotic Entity: spend a Wild Shape use for temporary hit points, a stronger halo, and +1d6 necrotic on melee weapon hits.', features: [
        { level: 2, name: 'Halo of Spores', description: 'Reaction: when a creature you can see moves into a space within 10 ft of you or starts its turn there, deal 1d4 necrotic damage to it unless it succeeds on a CON save against your spell save DC. Damage increases: 1d6 (L6), 1d8 (L10), 1d10 (L14).' },
        { level: 2, name: 'Symbiotic Entity', description: 'As an action, expend a use of Wild Shape to awaken your spores rather than transforming: you gain 4 temporary hit points per druid level. While they last, your Halo of Spores damage die is rolled twice and added together, and your melee weapon attacks deal an extra 1d6 necrotic damage on a hit. It lasts 10 minutes, until those temporary hit points are gone, or until you Wild Shape again.' },
        { level: 6, name: 'Fungal Infestation', description: 'Reaction: when a Small or Medium beast or humanoid dies within 10 ft, animate it as a zombie with 1 hit point. It takes its turn right after yours, obeys your mental commands, and its only action is one melee attack. It lasts 1 hour, then collapses and dies. WIS modifier uses (minimum once) per long rest.' },
        { level: 10, name: 'Spreading Spores', description: 'Bonus action while your Symbiotic Entity is active: hurl spores up to 30 ft, where they swirl in a 10 ft cube for 1 minute. A creature that moves into the cube or starts its turn there takes your Halo of Spores damage unless it succeeds on a CON save against your spell save DC (once per turn), and meanwhile you can\'t use your Halo of Spores reaction. The cube ends early if you hurl it again, dismiss it as a bonus action, or your Symbiotic Entity ends.' },
        { level: 14, name: 'Fungal Body', description: 'Spores infuse you permanently. You gain immunity to the blinded, deafened, frightened, and poisoned conditions. Critical hits against you become normal hits.' },
      ] },
      { slug: 'stars', name: 'Circle of Stars', level: 2, grantedSpells: [gs(2,0,'Guidance'), gs(2,1,'Guiding Bolt')], description: 'Star Map (bonus Guidance/Guiding Bolt). Starry Form: Archer (bonus radiant), Chalice (bonus healing), Dragon (a low concentration or INT/WIS roll counts as 10).', features: [
        { level: 2, name: 'Star Map', description: 'You\'ve studied the stars and created a star map (a celestial chart, staff, orb, or similar). It serves as a spellcasting focus. While holding it, you know Guidance and can cast it at will. You also prepare Guiding Bolt and can cast it a number of times equal to your PB per long rest without a slot.' },
        { level: 2, name: 'Starry Form', description: 'As a bonus action, expend a use of Wild Shape to take on a starry form for 10 minutes rather than transforming (you shed bright light in 10 ft). Archer: when you take the form, and as a bonus action on later turns, a ranged spell attack within 60 ft for 1d8 + WIS radiant damage. Chalice: whenever you cast a spell with a slot that restores hit points, you or another creature within 30 ft regains 1d8 + WIS hit points. Dragon: when you make an INT or WIS check, or a CON save to keep concentrating, you can treat a d20 roll of 9 or lower as a 10.' },
        { level: 6, name: 'Cosmic Omen', description: 'When you finish a long rest, roll a die. Even (Weal): when a creature you can see within 30 ft is about to make an attack roll, saving throw, or ability check, you can use your reaction to roll a d6 and add it to the total. Odd (Woe): the same, but subtract the d6. Proficiency bonus uses per long rest.' },
        { level: 10, name: 'Twinkling Constellations', description: 'The 1d8 of your Archer and Chalice forms becomes 2d8, and in the Dragon form you have a 20 ft flying speed and can hover. At the start of each of your turns in Starry Form, you can change its constellation.' },
        { level: 14, name: 'Full of Stars', description: 'While in your starry form, you become partially incorporeal, giving you resistance to bludgeoning, piercing, and slashing damage.' },
      ] },
      { slug: 'wildfire', name: 'Circle of Wildfire', level: 2, grantedSpells: [
        gs(2,1,'Burning Hands'), gs(2,1,'Cure Wounds'), gs(3,2,'Flaming Sphere'), gs(3,2,'Scorching Ray'),
        gs(5,3,'Plant Growth'), gs(5,3,'Revivify'), gs(7,4,'Aura of Life'), gs(7,4,'Fire Shield'),
        gs(9,5,'Flame Strike'), gs(9,5,'Mass Cure Wounds'),
      ], description: 'Summon Wildfire Spirit (bonus action) that assists with healing teleport (60ft) and fire damage. Wildfire spells always prepared.', features: [
        { level: 2, name: 'Wildfire Spirit', description: 'As an action, expend one use of Wild Shape to summon your wildfire spirit in an unoccupied space within 30 ft; each creature within 10 ft of it (other than you) must succeed on a DEX save against your spell save DC or take 2d6 fire damage. It lasts 1 hour, until it drops to 0 hit points, until you summon it again or until you die, and acts on your initiative, right after you, as you command (a bonus action). Wildfire Spirit: AC 13, HP 5 + 5 × your druid level, flying 30 ft, immune to fire. Flame Seed: ranged spell attack, 60 ft, 1d6 + your proficiency bonus fire. Fiery Teleportation: it and each willing creature of your choice within 5 ft of it teleport up to 15 ft; each creature within 5 ft of the space it left must succeed on a DEX save or take 1d6 + your proficiency bonus fire damage.' },
        { level: 6, name: 'Enhanced Bond', description: 'While your wildfire spirit is summoned, whenever you cast a spell that deals fire damage or restores hit points, roll a d8 and add it to one damage or healing roll of the spell. A spell you cast with a range other than self can originate from you or your spirit.' },
        { level: 10, name: 'Cauterizing Flames', description: 'When a Small or larger creature dies within 30 ft of you or your wildfire spirit, a spectral flame flickers in its space for 1 minute. When a creature you can see enters that space, you can use your reaction to extinguish the flame and either heal the creature or deal fire damage to it, equal to 2d10 + your WIS modifier. Proficiency bonus uses per long rest.' },
        { level: 14, name: 'Blazing Revival', description: 'If your wildfire spirit is within 120 ft of you when you are reduced to 0 hit points and fall unconscious, you can cause the spirit to drop to 0 hit points; you then regain half your hit points and rise to your feet. Once per long rest.' },

      ] },
    ],
    features: [
      { level: 1, name: 'Druidic', description: 'Know the secret Druidic language — hidden messages in normal speech, only Druids can find them. Also serves as a sign of recognition.' },
      { level: 1, name: 'Spellcasting (WIS)', description: 'Prepare WIS mod + Druid level spells from the Druid list each long rest. Cast using WIS.' },
      { level: 2, name: 'Wild Shape', description: 'Transform into a beast you\'ve seen. 2 uses/SR. L2: CR 1/4 (no fly/swim). L4: CR 1/2, swim speed. L8: CR 1, fly speed. Duration = half Druid level hours.' },
      { level: 2, name: 'Druid Circle', description: 'Choose your Druid subclass.' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 4, name: 'Wild Shape Improvement', description: 'Can now Wild Shape into CR 1/2 beasts (swim speed allowed).' },
      { level: 6, name: 'Subclass Feature', description: 'Your Druid Circle grants an additional feature.' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 8, name: 'Wild Shape Improvement', description: 'Can now Wild Shape into CR 1 beasts (fly speed allowed).' },
      { level: 10, name: 'Subclass Feature', description: 'Your Druid Circle grants an additional feature.' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 14, name: 'Subclass Feature', description: 'Your Druid Circle grants an additional feature.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 18, name: 'Timeless Body', description: 'For every 10 years that pass, your body ages only 1 year.' },
      { level: 18, name: 'Beast Spells', description: 'You can cast many of your druid spells in any shape you assume using Wild Shape: you can perform their somatic and verbal components in beast shape, but you can\'t provide material components.' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Archdruid', description: 'Wild Shape uses are unlimited. You can ignore the verbal and somatic components of your Druid spells, and any material components that lack a cost and aren\'t consumed, in your normal shape and your beast shape.' },
    ],
  },

  fighter: {
    hitDie: 10,
    primaryAbility: 'Strength or Dexterity',
    savingThrows: ['Strength', 'Constitution'],
    armorTraining: 'All armor and shields',
    weaponTraining: 'Simple and martial weapons',
    skillChoices: ['Acrobatics', 'Animal Handling', 'Athletics', 'History', 'Insight', 'Intimidation', 'Perception', 'Survival'],
    numSkillChoices: 2,
    fightingStyles: FIGHTER_STYLES,
    subclasses: [
      { slug: 'champion', name: 'Champion', level: 3, description: 'Improved Critical (crit on 19-20 at L3, 18-20 at L15). Remarkable Athlete: add half PB to STR/DEX/CON checks. Additional Fighting Style at L10.', features: [
        { level: 3, name: 'Improved Critical', description: 'Score a critical hit on a roll of 19 or 20 (18-20 at L15).' },
        { level: 7, name: 'Remarkable Athlete', description: 'Add half your Proficiency Bonus (rounded up) to any STR, DEX, or CON check not already using your proficiency bonus. Your running long jumps also reach a number of feet farther equal to your STR modifier.' },
        { level: 10, name: 'Additional Fighting Style', description: 'Choose a second Fighting Style option.' },
        { level: 15, name: 'Superior Critical', description: 'Critical hit range expands to 18-20.' },
        { level: 18, name: 'Survivor', description: 'At the start of each of your turns, regain hit points equal to 5 + your CON modifier if you have no more than half of your hit points left (but not if you have 0).' },
      ] },
      { slug: 'battle-master', name: 'Battle Master', level: 3, description: 'Superiority Dice (d8 → d10 → d12). Learn 3 Maneuvers (trip, disarm, feint, commander\'s strike, etc.). Save DC = 8 + PB + STR or DEX mod.', features: [
        { level: 3, name: 'Combat Superiority', description: 'Learn 3 maneuvers from the Battle Master list, and 2 more at L7, L10, and L15. Gain 4 Superiority Dice (d8), one more at L7 and at L15; they become d10 at L10 and d12 at L18. Maneuver save DC = 8 + PB + STR or DEX mod. Regain all dice on a short or long rest.' },
        { level: 3, name: 'Student of War', description: 'Gain proficiency with one artisan\'s tool of your choice.' },
        { level: 7, name: 'Know Your Enemy', description: 'Spend 1 minute observing or interacting with another creature outside combat. The DM tells you if the creature is your equal, superior, or inferior in two of the following: STR, DEX, CON, AC, current HP, total class levels, Fighter levels.' },
        { level: 15, name: 'Relentless', description: 'When you roll initiative and have no Superiority Dice remaining, regain 1 die.' },
      ] },
      { slug: 'eldritch-knight', name: 'Eldritch Knight', level: 3, description: 'Spellcasting (INT, Abjuration & Evocation). Weapon Bond (can\'t be disarmed, teleport weapon to hand). War Magic at L7 (attack after cantrip).', features: [
        { level: 3, name: 'Spellcasting (INT)', description: 'Cast wizard spells using INT: two cantrips (three at L10), and spells known from 3 (L3) to 13 (L20). They must be Abjuration or Evocation spells, except one of your first three and the ones learned at L8, L14, and L20, which can be from any school.' },
        { level: 3, name: 'Weapon Bond', description: 'In a 1-hour ritual (which can be during a short rest), bond with a weapon within reach; you can have up to two. You can\'t be disarmed of a bonded weapon unless you are incapacitated, and if it is on the same plane, you can summon it to your hand as a bonus action.' },
        { level: 7, name: 'War Magic', description: 'When you use your action to cast a cantrip, you can make one weapon attack as a bonus action.' },
        { level: 10, name: 'Eldritch Strike', description: 'When you hit a creature with a weapon attack, the creature has disadvantage on its next saving throw against a spell you cast before the end of your next turn.' },
        { level: 15, name: 'Arcane Charge', description: 'When you use Action Surge, you can teleport up to 30ft to an unoccupied space you can see, either before or after the additional action.' },
        { level: 18, name: 'Improved War Magic', description: 'When you use your action to cast a spell, you can make one weapon attack as a bonus action.' },
      ] },
      { slug: 'arcane-archer', name: 'Arcane Archer', level: 3, description: 'Arcane Shot (2 uses per short rest): Banishing, Beguiling, Bursting, Enfeebling, Grasping, Piercing, Seeking, and Shadow Arrow.', features: [
        { level: 3, name: 'Arcane Archer Lore', description: 'Gain proficiency in Arcana or Nature, and learn the Prestidigitation or Druidcraft cantrip (your choices).' },
        { level: 3, name: 'Arcane Shot', description: 'Learn 2 Arcane Shot options (one more at L7, L10, L15, and L18; you can replace one when you learn a new one). Once per turn, when you fire a magic arrow from a shortbow or longbow as part of the Attack action, you can apply an option after the attack hits (unless it says otherwise). 2 uses per short or long rest. Saves use DC 8 + PB + INT modifier. Banishing Arrow: CHA save or banished to the Feywild until the end of its next turn. Beguiling Arrow: +2d6 psychic, and WIS save or charmed by an ally of your choice within 30 ft until the start of your next turn. Bursting Arrow: the target and each creature within 10 ft of it take 2d6 force damage. Enfeebling Arrow: +2d6 necrotic, and CON save or its weapon attacks deal half damage until the start of your next turn. Grasping Arrow: +2d6 poison, its speed drops by 10 ft, and it takes 2d6 slashing the first time each turn it moves without teleporting, for 1 minute or until brambles are pulled off (Athletics check). Piercing Arrow: no attack roll; each creature in a 1 ft wide, 30 ft line makes a DEX save, taking the arrow\'s damage + 1d6 piercing, or half on a success. Seeking Arrow: no attack roll; a creature you have seen in the past minute makes a DEX save, taking the arrow\'s damage + 1d6 force, or half on a success, and you learn where it is. Shadow Arrow: +2d6 psychic, and WIS save or it can\'t see beyond 5 ft until the start of your next turn. At L18 the extra damage increases (2d6 to 4d6, 1d6 to 2d6; Banishing Arrow also deals 2d6 force).' },
        { level: 7, name: 'Magic Arrow', description: 'When you fire a nonmagical arrow, you can make it magical for that attack.' },
        { level: 7, name: 'Curving Shot', description: 'When you make an attack roll with a magic arrow and miss, you can use a bonus action to reroll the attack against a different target within 60 ft of the original one.' },
        { level: 15, name: 'Ever-Ready Shot', description: 'When you roll initiative and have no Arcane Shot uses remaining, regain 1 use.' },
      ] },
      { slug: 'cavalier', name: 'Cavalier', level: 3, description: 'Bonus Proficiency (a skill or a language). Born to the Saddle: hard to unseat, quick to mount. Unwavering Mark: a marked foe has disadvantage against others, and you strike back if it hurts them.', features: [
        { level: 3, name: 'Bonus Proficiency', description: 'Gain proficiency in one of Animal Handling, History, Insight, Performance, or Persuasion, or learn one language of your choice.' },
        { level: 3, name: 'Born to the Saddle', description: 'You have advantage on saving throws to avoid falling off your mount, and if you fall off and descend no more than 10 ft, you can land on your feet if you aren\'t incapacitated. Mounting or dismounting costs you only 5 ft of movement.' },
        { level: 3, name: 'Unwavering Mark', description: 'When you hit a creature with a melee weapon attack, you can mark it until the end of your next turn. While it is within 5 ft of you, it has disadvantage on attack rolls against creatures other than you. If it deals damage to anyone other than you, you can make a special melee weapon attack against it as a bonus action on your next turn, with advantage, dealing extra damage equal to half your fighter level. STR modifier uses (minimum once) per long rest.' },
        { level: 7, name: 'Warding Maneuver', description: 'When you or a creature you can see within 5 ft of you is hit by an attack, you can roll 1d8 as a reaction if you are wielding a melee weapon or a shield: add it to the target\'s AC against that attack, and if it still hits, the target has resistance to its damage. CON modifier uses (minimum once) per long rest.' },
        { level: 10, name: 'Hold the Line', description: 'Creatures provoke an opportunity attack from you when they move 5 ft or more while within your reach, and when you hit one with an opportunity attack, its speed drops to 0 until the end of the current turn.' },
        { level: 15, name: 'Ferocious Charger', description: 'If you move at least 10 ft in a straight line right before attacking a creature and hit it, it must succeed on a STR save (DC 8 + PB + STR modifier) or be knocked prone. Once on each of your turns.' },
        { level: 18, name: 'Vigilant Defender', description: 'You get a special reaction that you can take once on every creature\'s turn except yours, only for an opportunity attack, and not on the same turn you take your normal reaction.' },
      ] },
      { slug: 'echo-knight', name: 'Echo Knight', level: 3, description: 'Manifest Echo: create a magical duplicate 15ft away. Attack from its space, swap positions with it, use it to watch for ambushes. Unleash Incarnation: extra attacks through echo.', features: [
        { level: 3, name: 'Manifest Echo', description: 'Bonus action: a translucent gray image of you appears in an unoccupied space you can see within 15 ft, until it is destroyed, you dismiss it, you manifest another, or you are incapacitated. It has AC 14 + your proficiency bonus and 1 hit point, is immune to all conditions, uses your saving throw bonuses, and is destroyed if it ends your turn more than 30 ft from you. As a bonus action you can move it up to 30 ft, or swap places with it by spending 15 ft of movement. When you take the Attack action, any attack can come from its space, and you can make opportunity attacks as if you were in its space.' },
        { level: 3, name: 'Unleash Incarnation', description: 'When you take the Attack action, you can make one additional melee attack from the echo\'s position. CON modifier uses per long rest.' },
        { level: 7, name: 'Echo Avatar', description: 'As an action, you can transfer your consciousness to your echo for up to 10 minutes: you see and hear through it but not your own body (you are blinded and deafened), and it can be up to 1,000 ft away without being destroyed. You can end this at any time (no action).' },
        { level: 10, name: 'Shadow Martyr', description: 'Before a creature you can see makes an attack roll against another creature, you can make your echo teleport (no action) to an unoccupied space within 5 ft of the target; the attack targets the echo instead. Once per short or long rest.' },
        { level: 15, name: 'Reclaim Potential', description: 'When one of your echoes is destroyed by taking damage, you can gain 2d6 + your CON modifier temporary hit points, if you don\'t already have temporary hit points. CON modifier uses (minimum once) per long rest.' },
        { level: 18, name: 'Legion of One', description: 'You can have two echoes at once (creating a third destroys both), and you can do from either one\'s position what you could do from an echo\'s. When you roll initiative with no uses of Unleash Incarnation left, you regain one.' },
      ] },
      { slug: 'psi-warrior', name: 'Psi Warrior', level: 3, description: 'Psionic Energy dice (twice your proficiency bonus; regain one as a bonus action once per short rest). Protective Field: expend die to reduce damage. Psionic Strike: extra force damage. Telekinetic Movement: move object or willing creature.', features: [
        { level: 3, name: 'Psionic Energy Dice', description: 'You have Psionic Energy dice equal to twice your proficiency bonus (d6; d8 at 5th, d10 at 11th, d12 at 17th level). You regain all of them on a long rest, and as a bonus action you can regain one, once per short or long rest.' },
        { level: 3, name: 'Protective Field', description: 'Reaction: when you or another creature within 30ft takes damage, expend one Psionic Energy die and reduce the damage by the number rolled + INT modifier (minimum 1).' },
        { level: 3, name: 'Psionic Strike', description: 'Once per turn, immediately after hitting with a weapon attack, expend one Psionic Energy die to deal extra force damage equal to the roll + INT modifier.' },
        { level: 3, name: 'Telekinetic Movement', description: 'Action: move one loose object or one willing creature, Large or smaller, that you can see within 30 ft up to 30 ft to an unoccupied space you can see (or a Tiny object to or from your hand). Once per short or long rest, unless you expend a Psionic Energy die to use it again.' },
        { level: 7, name: 'Telekinetic Adept', description: 'Psi-Powered Leap: bonus action, a flying speed equal to twice your walking speed until the end of the turn; once per short or long rest, unless you expend a Psionic Energy die. Telekinetic Thrust: when you deal damage with Psionic Strike, the target makes a STR save (DC 8 + PB + INT modifier) or you knock it prone or move it up to 10 ft horizontally.' },
        { level: 10, name: 'Guarded Mind', description: 'You have resistance to psychic damage. If you start your turn charmed or frightened, you can expend a Psionic Energy die to end every effect on you causing those conditions.' },
        { level: 15, name: 'Bulwark of Force', description: 'Bonus action: up to your INT modifier (minimum one) creatures you can see within 30 ft, you included, have half cover for 1 minute or until you are incapacitated. Once per long rest, unless you expend a Psionic Energy die.' },
        { level: 18, name: 'Telekinetic Master', description: 'You can cast Telekinesis without components (INT is your spellcasting ability), and on each of your turns while concentrating on it you can make one weapon attack as a bonus action. Once per long rest, unless you expend a Psionic Energy die.' },
      ] },
      { slug: 'rune-knight', name: 'Rune Knight', level: 3, grantedProficiencies: { tools: ['Smith\'s tools'] }, description: 'Giant\'s Might (bonus action: grow Large, advantage STR, extra weapon die). Inscribe runes: Cloud, Fire, Frost, Stone, Storm runes for various bonuses.', features: [
        { level: 3, name: 'Bonus Proficiencies', description: 'You gain proficiency with smith\'s tools and learn to speak, read, and write Giant.' },
        { level: 3, name: 'Rune Carving', description: 'You know two runes (Cloud, Fire, Frost, or Stone; Hill and Storm from 7th level), three at 7th level, four at 10th and five at 15th. When you finish a long rest, you can inscribe each on a weapon, armor, a shield or jewelry you touch. Each gives a benefit while you wear or carry the object, and you can invoke each rune once per short or long rest.' },
        { level: 3, name: 'Giant\'s Might', description: 'As a bonus action, you become Large (if there is room) for 1 minute: advantage on STR checks and saves, and once on each of your turns one of your weapon attacks or unarmed strikes deals an extra 1d6 damage on a hit. Uses = proficiency bonus per long rest.' },
        { level: 7, name: 'Runic Shield', description: 'When another creature you can see within 60 ft is hit by an attack roll, you can use your reaction to force the attacker to reroll the d20 and use the new roll. Uses = proficiency bonus per long rest.' },
        { level: 10, name: 'Great Stature', description: 'You grow 3d4 inches taller, and Giant\'s Might\'s extra damage increases to 1d8.' },
        { level: 15, name: 'Master of Runes', description: 'You can invoke each rune you know twice, rather than once, and regain all uses on a short or long rest.' },
        { level: 18, name: 'Runic Juggernaut', description: 'Giant\'s Might\'s extra damage increases to 1d10, and you can become Huge as well as Large; while Huge, your reach increases by 5 ft.' },

      ] },
      { slug: 'samurai', name: 'Samurai', level: 3, description: 'Bonus proficiency (History, Insight, Performance, or Persuasion). Fighting Spirit (bonus action: advantage on attacks this turn + 5 temp HP, 3/LR). Elegant Courtier (WIS to Persuasion).', features: [
        { level: 3, name: 'Bonus Proficiency', description: 'You gain proficiency in one of the following: History, Insight, Performance, or Persuasion. Alternatively, learn one language of your choice.' },
        { level: 3, name: 'Fighting Spirit', description: 'Bonus action: until end of your turn, advantage on all weapon attack rolls and gain 5 temp HP (increases to 10 at L10, 15 at L15). 3 uses per long rest.' },
        { level: 7, name: 'Elegant Courtier', description: 'Whenever you make a Charisma (Persuasion) check, add your WIS modifier to it. You also gain proficiency in Wisdom saving throws, or in Intelligence or Charisma saves (your choice) if you already have it.' },
        { level: 10, name: 'Tireless Spirit', description: 'When you roll initiative and have no uses of Fighting Spirit remaining, you regain one use.' },
        { level: 15, name: 'Rapid Strike', description: 'If you take the Attack action and have advantage on an attack roll against one of the targets, you can forgo the advantage for that roll to make an additional weapon attack against that target as part of the same action. Once per turn.' },
        { level: 18, name: 'Strength Before Death', description: 'Reaction: when you take damage that reduces you to 0 HP, delay falling unconscious and immediately take an extra turn, interrupting the current one. While you have 0 HP during that turn, taking damage causes death saving throw failures as normal. 1 use per long rest.' },
      ] },
      { slug: 'banneret', name: 'Banneret (Purple Dragon Knight)', level: 3, description: "Sword Coast Adventurer's Guide. Rallying Cry heals allies when you use Second Wind; Royal Envoy (Persuasion, doubled proficiency); Inspiring Surge gives an ally an attack when you Action Surge; Bulwark shares Indomitable.", features: [
        { level: 3, name: 'Rallying Cry', description: 'When you use Second Wind, up to three allies within 60 ft who can see or hear you each regain hit points equal to your fighter level.' },
        { level: 7, name: 'Royal Envoy', description: 'You gain proficiency in Persuasion (or, if you have it, one of Animal Handling, Insight, Intimidation or Performance). Your proficiency bonus is doubled for Persuasion checks.' },
        { level: 10, name: 'Inspiring Surge', description: 'When you use Action Surge, one ally within 60 ft who can see or hear you can make one melee or ranged weapon attack with its reaction. From 18th level, two allies.' },
        { level: 15, name: 'Bulwark', description: 'When you use Indomitable to reroll an INT, WIS or CHA save, one ally within 60 ft who failed its save against the same effect can reroll too (if it can see or hear you).' },
      ] },
    ],
    features: [
      { level: 1, name: 'Fighting Style', description: 'Choose a fighting style that enhances your combat role.' },
      { level: 1, name: 'Second Wind', description: 'Bonus action: regain 1d10 + Fighter level HP. 1 use/SR.' },
      { level: 2, name: 'Action Surge', description: 'Take one additional action on your turn. 1 use/SR (2 uses/SR at L17).' },
      { level: 3, name: 'Martial Archetype', description: 'Choose your Fighter subclass.' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 5, name: 'Extra Attack', description: 'Attack twice per Attack action. (3× at L11, 4× at L20.)' },
      { level: 6, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 7, name: 'Subclass Feature', description: 'Your Martial Archetype grants an additional feature.' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 9, name: 'Indomitable', description: 'Reroll one failed saving throw per long rest (2/LR at L13, 3/LR at L17). Must use the new roll.' },
      { level: 10, name: 'Subclass Feature', description: 'Your Martial Archetype grants an additional feature.' },
      { level: 11, name: 'Extra Attack', description: 'Now attack 3 times per Attack action.' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 14, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 15, name: 'Subclass Feature', description: 'Your Martial Archetype grants an additional feature.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 17, name: 'Action Surge', description: 'Action Surge now gives 2 extra actions per rest.' },
      { level: 18, name: 'Subclass Feature', description: 'Your Martial Archetype grants an additional feature.' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Extra Attack', description: 'Now attack 4 times per Attack action.' },
    ],
  },

  monk: {
    hitDie: 8,
    primaryAbility: 'Dexterity & Wisdom',
    savingThrows: ['Strength', 'Dexterity'],
    armorTraining: 'None',
    weaponTraining: 'Simple weapons and shortswords',
    skillChoices: ['Acrobatics', 'Athletics', 'History', 'Insight', 'Religion', 'Stealth'],
    numSkillChoices: 2,
    subclasses: [
      { slug: 'open-hand', name: 'Way of the Open Hand', level: 3, description: 'Open Hand Technique: after Flurry of Blows hit, force DEX save or prone/push 15ft, or deny reaction. Wholeness of Body: heal self 3× Monk level/LR.', features: [
        { level: 3, name: 'Open Hand Technique', description: 'Whenever you hit with one of the attacks from Flurry of Blows, apply one of three effects: DEX save or knocked prone; STR save or pushed up to 15ft away; or the target can\'t take reactions until start of your next turn.' },
        { level: 6, name: 'Wholeness of Body', description: 'As an action, heal yourself for 3 × your Monk level HP. 1 use per long rest.' },
        { level: 11, name: 'Tranquility', description: 'At the end of a long rest, you gain the effect of a Sanctuary spell (save DC 8 + PB + WIS) that lasts until the start of your next long rest; it can end early as the spell does.' },
        { level: 17, name: 'Quivering Palm', description: 'When you hit a creature with an unarmed strike, you can spend 3 ki to start vibrations in it that last a number of days equal to your monk level. Within that time, you can use your action to end them: the creature makes a CON save, dropping to 0 hit points on a failure or taking 10d10 necrotic damage on a success. Only one creature at a time; you can also end the vibrations harmlessly (no action).' },
      ] },
      { slug: 'shadow', name: 'Way of Shadow', level: 3, description: 'Shadow Arts: cast Darkness, Darkvision, Pass without Trace, Silence at 2 ki each (no spell slot). Shadow Step: teleport between dim light/darkness as bonus action.', features: [
        { level: 3, name: 'Shadow Arts', description: 'Spend 2 ki to cast Darkness, Darkvision, Pass without Trace, or Silence, without material components. You also gain the Minor Illusion cantrip if you don\'t already know it.' },
        { level: 6, name: 'Shadow Step', description: 'When in dim light or darkness, bonus action to teleport up to 60 ft to an unoccupied space you can see that is also in dim light or darkness. You then have advantage on the first melee attack you make before the end of the turn.' },
        { level: 11, name: 'Cloak of Shadows', description: 'When in dim light or darkness, use an action to become invisible. Lasts until you attack, cast a spell, or are in bright light.' },
        { level: 17, name: 'Opportunist', description: 'Whenever a creature within 5ft is hit by an attack made by someone other than you, use your reaction to make a melee attack against that creature.' },
      ] },
      { slug: 'four-elements', name: 'Way of the Four Elements', level: 3, description: 'Elemental Disciplines: spend ki to replicate spells (Burning Hands, Thunderwave, Water Whip, etc.). You know Elemental Attunement plus one discipline of your choice at L3, and learn one more at L6, L11 and L17.', features: [
        { level: 3, name: 'Disciple of the Elements', description: 'You know the Elemental Attunement discipline and one other of your choice, and learn one more at L6, L11, and L17; whenever you learn one, you can also replace one you know. Each lets you spend ki to cast a spell or create an effect, using your ki save DC. You can spend extra ki to cast a discipline\'s spell at a higher level (one level per point), up to a total of 3 ki per spell from 5th level, 4 from 9th, 5 from 13th, and 6 from 17th. Some disciplines need a higher monk level: 6th (Clench of the North Wind, Gong of the Summit), 11th (Flames of the Phoenix, Mist Stance, Ride the Wind), 17th (Breath of Winter, Eternal Mountain Defense, River of Hungry Flame, Wave of Rolling Earth).' },
        { level: 6, name: 'Additional Disciplines', description: 'Learn 1 additional Elemental Discipline (3 with Elemental Attunement), and you can replace one you know. Clench of the North Wind and Gong of the Summit are now open to you.' },
        { level: 11, name: 'Additional Disciplines', description: 'Learn 1 additional Elemental Discipline (4 with Elemental Attunement), and you can replace one you know. Flames of the Phoenix, Mist Stance, and Ride the Wind are now open to you.' },
        { level: 17, name: 'Additional Disciplines', description: 'Learn 1 additional Elemental Discipline (5 with Elemental Attunement), and you can replace one you know. Breath of Winter, Eternal Mountain Defense, River of Hungry Flame, and Wave of Rolling Earth are now open to you.' },
      ] },
      { slug: 'mercy', name: 'Way of Mercy', level: 3, description: 'Implements of Mercy: Insight, Medicine, and the herbalism kit. Hand of Healing: spend 1 ki to heal a Martial Arts die + WIS. Hand of Harm: spend 1 ki for extra necrotic damage (a Martial Arts die + WIS).', features: [
        { level: 3, name: 'Implements of Mercy', description: 'Gain proficiency in Insight and Medicine. Gain proficiency with the Herbalism Kit. Gain a mask associated with your practice.' },
        { level: 3, name: 'Hand of Healing', description: 'As an action, spend 1 ki to touch a creature and restore hit points equal to a roll of your Martial Arts die + your WIS modifier. When you use Flurry of Blows, you can replace one of its unarmed strikes with this, without spending ki for the healing.' },
        { level: 3, name: 'Hand of Harm', description: 'Once per turn, when you hit a creature with an unarmed strike and deal damage, you can spend 1 ki to deal extra necrotic damage equal to a roll of your Martial Arts die + your WIS modifier.' },
        { level: 6, name: 'Physician\'s Touch', description: 'Hand of Healing can also end one disease or one condition on the creature: blinded, deafened, paralyzed, poisoned, or stunned. When you use Hand of Harm, you can make the target poisoned until the end of your next turn.' },
        { level: 11, name: 'Flurry of Healing and Harm', description: 'When you use Flurry of Blows, you can replace each of its unarmed strikes with a use of Hand of Healing, without spending ki for the healing; and when you make an unarmed strike with Flurry of Blows, you can use Hand of Harm with it without spending ki (still once per turn). WIS modifier uses (minimum once) per long rest.' },
        { level: 17, name: 'Hand of Ultimate Mercy', description: 'As an action, touch the corpse of a creature that died within the past 24 hours and spend 5 ki: it returns to life with hit points equal to 4d10 + your WIS modifier, free of the blinded, deafened, paralyzed, poisoned, and stunned conditions. Once per long rest.' },
      ] },
      { slug: 'astral-self', name: 'Way of the Astral Self', level: 3, description: 'Arms of the Astral Self: spend 1 ki for spectral arms (reach, WIS for attacks, force damage). Visage of the Astral Self (L6): darkvision 120 ft, advantage on Insight and Intimidation.', features: [
        { level: 3, name: 'Arms of the Astral Self', description: 'Bonus action, 1 ki: summon spectral arms for 10 minutes, until you are incapacitated or dismiss them. When they appear, each creature of your choice within 10 ft makes a DEX save or takes force damage equal to two rolls of your Martial Arts die. While they are out you can use WIS instead of STR for STR checks and saves, and make unarmed strikes with the arms: +5 ft reach, WIS instead of STR or DEX for attack and damage rolls, and force damage.' },
        { level: 6, name: 'Visage of the Astral Self', description: 'Bonus action, 1 ki (or as part of summoning the arms): a spectral visage for 10 minutes. Astral Sight: darkvision 120 ft, which sees through magical darkness. Wisdom of the Spirit: advantage on Wisdom (Insight) and Charisma (Intimidation) checks. Word of the Spirit: your voice carries to one creature within 60 ft so only it hears you, or booms to everyone within 600 ft.' },
        { level: 11, name: 'Body of the Astral Self', description: 'While your arms and visage are both out: Deflect Energy (reaction when you take acid, cold, fire, force, lightning, or thunder damage: reduce it by 1d10 + your WIS modifier) and Empowered Arms (once on each of your turns, when you hit with the arms, deal extra damage equal to a roll of your Martial Arts die).' },
        { level: 17, name: 'Awakened Astral Self', description: 'Bonus action, 5 ki, with arms and visage out: awaken your astral self for 10 minutes. Armor of the Spirit: +2 AC. Astral Barrage: when you use Extra Attack, you can attack three times instead of twice if every attack is made with the arms.' },
      ] },
      { slug: 'drunken-master', name: 'Way of the Drunken Master', level: 3, grantedProficiencies: { skills: ['performance'], tools: ['Brewer\'s supplies'] }, description: 'Bonus proficiency in Performance and Brewer\'s Supplies. Drunken Technique: Flurry of Blows includes free Disengage; move 10ft when an enemy misses you.', features: [
        { level: 3, name: 'Bonus Proficiencies', description: 'You gain proficiency with the Performance skill and Brewer\'s Supplies if you don\'t already have them.' },
        { level: 3, name: 'Drunken Technique', description: 'When you use Flurry of Blows, you gain the benefit of the Disengage action and your walking speed increases by 10ft until end of your turn.' },
        { level: 6, name: 'Tipsy Sway', description: 'Leap to Your Feet: you can stand from prone by spending 5ft of movement instead of half your speed. Redirect Attack: when a creature misses you with a melee attack roll, spend 1 ki as a reaction to make that attack hit one creature of your choice, other than the attacker, that you can see within 5 ft of you.' },
        { level: 11, name: 'Drunkard\'s Luck', description: 'You always seem to get a lucky bounce at the right moment. When you make an ability check, attack roll, or saving throw and have disadvantage, spend 2 ki to cancel the disadvantage.' },
        { level: 17, name: 'Intoxicated Frenzy', description: 'When you use Flurry of Blows, you can make up to 3 additional attacks with it (for a total of 5 Flurry strikes), provided each Flurry strike targets a different creature.' },
      ] },
      { slug: 'kensei', name: 'Way of the Kensei', level: 3, description: 'Kensei weapons: two weapon types (more as you level) become monk weapons. Agile Parry: +2 AC after an unarmed strike while holding a melee kensei weapon. Kensei\'s Shot: ranged kensei weapon attacks deal +1d4.', features: [
        { level: 3, name: 'Path of the Kensei', description: 'Choose two types of weapons as kensei weapons, one melee and one ranged: simple or martial weapons without the heavy or special property (the longbow is allowed). You gain proficiency with them and they are monk weapons for you; you choose another type at L6, L11, and L17. Agile Parry: if you make an unarmed strike as part of the Attack action while holding a melee kensei weapon, +2 AC until the start of your next turn while you hold it and aren\'t incapacitated. Kensei\'s Shot: bonus action, your ranged attacks with a kensei weapon deal an extra 1d4 damage on a hit this turn. Way of the Brush: proficiency with calligrapher\'s supplies or painter\'s supplies.' },
        { level: 6, name: 'One with the Blade', description: 'Magic Kensei Weapons: your attacks with kensei weapons count as magical. Deft Strike: once on each of your turns, when you hit with a kensei weapon, spend 1 ki to deal extra damage equal to a roll of your Martial Arts die.' },
        { level: 11, name: 'Sharpen the Blade', description: 'Bonus action: grant your kensei weapon a bonus to attack and damage rolls of +1, +2, or +3 by spending 1, 2, or 3 ki points. Effect lasts 1 minute. Does not stack with existing magic bonuses.' },
        { level: 17, name: 'Unerring Accuracy', description: 'Once per turn when you miss with a monk weapon attack, you can reroll the attack roll and use the new result.' },
      ] },
      { slug: 'sun-soul', name: 'Way of the Sun Soul', level: 3, description: 'Radiant Sun Bolt: ranged spell attack (30 ft, DEX, radiant damage of a d4 or your Martial Arts die). Spend ki for extra bolts. Searing Arc Strike (L6): cast Burning Hands after the Attack action.', features: [
        { level: 3, name: 'Radiant Sun Bolt', description: 'A ranged spell attack (30 ft) you are proficient with, using DEX for its attack and damage rolls: radiant damage equal to a d4 or your Martial Arts die, whichever is higher. When you take the Attack action, you can use it in place of any attack, and if you do, you can spend 1 ki to make it twice more as a bonus action.' },
        { level: 6, name: 'Searing Arc Strike', description: 'Immediately after you take the Attack action, you can spend 2 ki to cast Burning Hands as a bonus action, and spend more ki to raise its level by one per point; the total ki can\'t exceed half your monk level.' },
        { level: 11, name: 'Searing Sunburst', description: 'Action: create an orb at a point within 150 ft; each creature in a 20 ft radius sphere makes a CON save (DC 8 + PB + WIS) or takes 2d6 radiant damage (none on a success; total cover protects). You can spend 1–3 ki to add 2d6 per ki point to the damage.' },
        { level: 17, name: 'Sun Shield', description: 'You shed bright light in a 30 ft radius and dim light 30 ft beyond (bonus action to put it out or relight it). While it is lit, when a creature within 5 ft hits you with a melee attack, you can use your reaction to deal 5 + WIS modifier radiant damage to it.' },
      ] },
      { slug: 'long-death', name: 'Way of the Long Death', level: 3, description: "Sword Coast Adventurer's Guide. Touch of Death gives temp HP when you drop a creature; Hour of Reaping frightens everyone within 30 ft; Mastery of Death spends ki to stay at 1 HP; Touch of the Long Death deals 2d10 necrotic per ki.", features: [
        { level: 3, name: 'Touch of Death', description: 'When you reduce a creature within 5 ft to 0 hit points, gain temporary hit points equal to your WIS modifier + monk level (minimum 1).' },
        { level: 6, name: 'Hour of Reaping', description: 'Action: each creature within 30 ft that can see you makes a WIS save or is frightened of you until the end of your next turn.' },
        { level: 11, name: 'Mastery of Death', description: 'When you are reduced to 0 hit points, spend 1 ki point (no action) to have 1 hit point instead.' },
        { level: 17, name: 'Touch of the Long Death', description: 'Action: touch a creature within 5 ft and spend 1 to 10 ki points. It makes a CON save, taking 2d10 necrotic per ki point on a failure, or half on a success.' },
      ] },
      { slug: 'ascendant-dragon', name: 'Way of the Ascendant Dragon', level: 3, grantedProficiencies: { languages: 1 }, description: "Fizban's Treasury of Dragons. Draconic Disciple (Draconic Presence, elemental unarmed strikes, Draconic), Breath of the Dragon instead of an attack, spectral wings with Step of the Wind, Aspect of the Wyrm, Ascendant Aspect.", features: [
        { level: 3, name: 'Draconic Disciple', description: 'Draconic Presence: when you fail an Intimidation or Persuasion check, use your reaction to reroll it (once it turns a failure into a success, not again until a long rest). Draconic Strike: your unarmed strikes can deal acid, cold, fire, lightning or poison damage. Tongue of Dragons: you learn Draconic or another language.' },
        { level: 3, name: 'Breath of the Dragon', description: 'When you take the Attack action, replace one attack with a 20-ft cone or 30-ft line (5 ft wide) of acid, cold, fire, lightning or poison: DEX save against your ki save DC, two rolls of your Martial Arts die (three from 11th level) on a failure, half on a success. PB uses per long rest; 2 ki for another when out.' },
        { level: 6, name: 'Wings Unfurled', description: 'When you use Step of the Wind, spectral wings give you a flying speed equal to your walking speed until the end of your turn. PB uses per long rest.' },
        { level: 11, name: 'Aspect of the Wyrm', description: 'Bonus action: a 10-ft aura for 1 minute, either Frightful Presence (frighten a creature in it, WIS save against your ki save DC) or Resistance (you and allies in it resist acid, cold, fire, lightning or poison). Once per long rest, or 3 ki.' },
        { level: 17, name: 'Ascendant Aspect', description: 'Augment Breath (1 ki: a 60-ft cone or 90-ft line, four Martial Arts dice), Blindsight 10 ft, and Explosive Fury: activating Aspect of the Wyrm deals 3d10 of a draconic type to creatures you choose in it (DEX save).' },
      ] },
    ],
    features: [
      { level: 1, name: 'Unarmored Defense', description: 'AC = 10 + DEX mod + WIS mod when not wearing armor or using a shield.' },
      { level: 1, name: 'Martial Arts', description: 'Use DEX instead of STR for monk weapon/unarmed attacks. Unarmed strikes deal 1d4 (L1-4), 1d6 (L5-10), 1d8 (L11-16), 1d10 (L17+). Bonus unarmed strike after weapon attack.' },
      { level: 2, name: 'Ki', description: 'Ki points = Monk level. Flurry of Blows (2 bonus unarmed strikes, 1ki), Patient Defense (Dodge as bonus action, 1ki), Step of the Wind (Dash/Disengage as bonus action, 1ki). Recharge on SR.' },
      { level: 2, name: 'Unarmored Movement', description: '+10ft movement speed when not wearing armor (+15ft L6, +20ft L10, +25ft L14, +30ft L18).' },
      { level: 3, name: 'Monastic Tradition', description: 'Choose your Monk subclass.' },
      { level: 3, name: 'Deflect Missiles', description: 'Reaction when hit by a ranged weapon attack: reduce the damage by 1d10 + DEX + Monk level. If that reduces it to 0, you can catch the missile (if it fits in one hand and you have a hand free) and spend 1 ki to throw it back as part of the reaction: a ranged attack (20/60 ft) with proficiency, as a monk weapon.' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 4, name: 'Slow Fall', description: 'Reaction: reduce falling damage by 5 × Monk level.' },
      { level: 5, name: 'Extra Attack', description: 'Attack twice per Attack action.' },
      { level: 5, name: 'Stunning Strike', description: 'Spend 1 ki after hitting with a melee attack — target must CON save (DC 8 + PB + WIS) or be Stunned until end of your next turn.' },
      { level: 6, name: 'Ki-Empowered Strikes', description: 'Unarmed strikes count as magical for overcoming resistance and immunity to non-magical damage.' },
      { level: 6, name: 'Subclass Feature', description: 'Your Monastic Tradition grants an additional feature.' },
      { level: 7, name: 'Evasion', description: 'When you succeed on a DEX save against a damaging effect, you take no damage (half on a failure).' },
      { level: 7, name: 'Stillness of Mind', description: 'Action: end one charmed or frightened condition on yourself.' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 9, name: 'Unarmored Movement Improvement', description: 'Can move along vertical surfaces and across liquids on your turn without falling.' },
      { level: 10, name: 'Purity of Body', description: 'Immune to disease and poison.' },
      { level: 11, name: 'Subclass Feature', description: 'Your Monastic Tradition grants an additional feature.' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 13, name: 'Tongue of the Sun and Moon', description: 'Understand any spoken language. Any creature that understands a language can understand what you say.' },
      { level: 14, name: 'Diamond Soul', description: 'Proficient in all saving throws. Spend 1 ki to reroll any failed saving throw.' },
      { level: 15, name: 'Timeless Body', description: 'No longer suffer the effects of aging, can\'t be aged magically. Still die of old age. No need for food or water.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 17, name: 'Subclass Feature', description: 'Your Monastic Tradition grants an additional feature.' },
      { level: 18, name: 'Empty Body', description: 'Spend 4 ki: become invisible for 1 min + resistance to all damage except force. Spend 8 ki: Astral Projection (as the spell).' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Perfect Self', description: 'When you roll initiative and have no ki points remaining, you regain 4 ki.' },
    ],
  },

  paladin: {
    hitDie: 10,
    primaryAbility: 'Strength & Charisma',
    savingThrows: ['Wisdom', 'Charisma'],
    armorTraining: 'All armor and shields',
    weaponTraining: 'Simple and martial weapons',
    skillChoices: ['Athletics', 'Insight', 'Intimidation', 'Medicine', 'Persuasion', 'Religion'],
    numSkillChoices: 2,
    fightingStyles: PALADIN_STYLES,
    preparedCaster: true,
    subclasses: [
      { slug: 'devotion', name: 'Oath of Devotion', level: 3, grantedSpells: [
        gs(3,1,'Protection from Evil and Good'), gs(3,1,'Sanctuary'), gs(5,2,'Lesser Restoration'), gs(5,2,'Zone of Truth'),
        gs(9,3,'Beacon of Hope'), gs(9,3,'Dispel Magic'), gs(13,4,'Freedom of Movement'), gs(13,4,'Guardian of Faith'),
        gs(17,5,'Commune'), gs(17,5,'Flame Strike'),
      ], description: 'Sacred Weapon (Channel Divinity: +CHA to weapon attacks 1 min), Turn the Unholy, Aura of Devotion (you and allies can\'t be charmed), Purity of Spirit (always protected from evil and good), Holy Nimbus.', features: [
        { level: 3, name: 'Sacred Weapon', description: 'Channel Divinity: as an action, imbue one weapon you are holding with positive energy for 1 minute: add your CHA modifier (minimum +1) to attack rolls with it, it counts as magical, and it sheds bright light in 20 ft and dim light 20 ft beyond. It ends if you drop the weapon or fall unconscious, or you can end it (no action).' },
        { level: 3, name: 'Turn the Unholy', description: 'Channel Divinity: as an action, each fiend or undead within 30 ft that can see or hear you makes a WIS save or is turned for 1 minute or until it takes damage.' },
        { level: 7, name: 'Aura of Devotion', description: 'You and friendly creatures within 10ft (30ft at L18) can\'t be charmed while you are conscious.' },
        { level: 15, name: 'Purity of Spirit', description: 'Always under the effects of Protection from Evil and Good.' },
        { level: 20, name: 'Holy Nimbus', description: 'As an action, emanate an aura of sunlight for 1 minute: bright light in a 30 ft radius and dim light 30 ft beyond. Whenever an enemy creature starts its turn in the bright light, it takes 10 radiant damage. You also have advantage on saving throws against spells cast by fiends or undead. Once per long rest.' },
      ] },
      { slug: 'ancients', name: 'Oath of the Ancients', level: 3, grantedSpells: [
        gs(3,1,'Ensnaring Strike'), gs(3,1,'Speak with Animals'), gs(5,2,'Moonbeam'), gs(5,2,'Misty Step'),
        gs(9,3,'Plant Growth'), gs(9,3,'Protection from Energy'), gs(13,4,'Ice Storm'), gs(13,4,'Stoneskin'),
        gs(17,5,'Commune with Nature'), gs(17,5,'Tree Stride'),
      ], description: 'Nature\'s Wrath (Channel Divinity: restrain target), Turn the Faithless, Aura of Warding (resistance to spell damage). Undying Sentinel (drop to 1 HP once/LR).', features: [
        { level: 3, name: "Nature's Wrath", description: 'Channel Divinity: as an action, spectral vines restrain a creature within 10ft (STR or DEX save or restrained; save again each turn to escape).' },
        { level: 3, name: 'Turn the Faithless', description: 'Channel Divinity: as an action, each fey or fiend within 30 ft that can hear you makes a WIS save or is turned for 1 minute or until it takes damage; one in an illusory or shapechanged form shows its true form.' },
        { level: 7, name: 'Aura of Warding', description: 'You and friendly creatures within 10ft (30ft at L18) have resistance to damage from spells.' },
        { level: 15, name: 'Undying Sentinel', description: 'Once per long rest, when you are reduced to 0 HP and not killed outright, drop to 1 HP instead. You also suffer none of the drawbacks of old age, and you can\'t be aged magically.' },
        { level: 20, name: 'Elder Champion', description: 'As an action, take on the form of an ancient force of nature for 1 minute: you regain 10 hit points at the start of each of your turns; when you cast a paladin spell with a casting time of 1 action, you can cast it as a bonus action instead; and enemies within 10 ft of you have disadvantage on saving throws against your paladin spells and Channel Divinity options. Once per long rest.' },
      ] },
      { slug: 'vengeance', name: 'Oath of Vengeance', level: 3, grantedSpells: [
        gs(3,1,'Bane'), gs(3,1,'Hunter\'s Mark'), gs(5,2,'Hold Person'), gs(5,2,'Misty Step'),
        gs(9,3,'Haste'), gs(9,3,'Protection from Energy'), gs(13,4,'Banishment'), gs(13,4,'Dimension Door'),
        gs(17,5,'Hold Monster'), gs(17,5,'Scrying'),
      ], description: 'Vow of Enmity (Channel Divinity: advantage on all attacks vs one creature), Abjure Enemy (Channel Divinity: frighten/slow), Relentless Avenger (free move after OA).', features: [
        { level: 3, name: 'Abjure Enemy', description: 'Channel Divinity: as an action, one creature you can see within 60 ft makes a WIS save (fiends and undead with disadvantage). On a failure it is frightened of you for 1 minute or until it takes damage, and its speed is 0; on a success its speed is halved for 1 minute or until it takes damage.' },
        { level: 3, name: 'Vow of Enmity', description: 'Channel Divinity: as a bonus action, gain advantage on all attack rolls against one creature within 10ft for 1 min (or until it drops to 0 HP or you are incapacitated).' },
        { level: 7, name: 'Relentless Avenger', description: 'When you hit with an opportunity attack, move up to half your speed as part of the same reaction. This movement doesn\'t provoke opportunity attacks.' },
        { level: 15, name: 'Soul of Vengeance', description: 'When a creature under Vow of Enmity makes an attack, use your reaction to make one melee weapon attack against it if it is within range.' },
        { level: 20, name: 'Avenging Angel', description: 'As an action, transform for 1 hour: wings give you a 60 ft flying speed, and you emanate a 30 ft aura of menace. The first time an enemy enters the aura or starts its turn there during a battle, it makes a WIS save (your spell save DC) or is frightened of you for 1 minute or until it takes damage; attack rolls against a frightened creature have advantage. Once per long rest.' },
      ] },
      { slug: 'conquest', name: 'Oath of Conquest', level: 3, grantedSpells: [
        gs(3,1,'Armor of Agathys'), gs(3,1,'Command'), gs(5,2,'Hold Person'), gs(5,2,'Spiritual Weapon'),
        gs(9,3,'Bestow Curse'), gs(9,3,'Fear'), gs(13,4,'Dominate Beast'), gs(13,4,'Stoneskin'),
        gs(17,5,'Cloudkill'), gs(17,5,'Dominate Person'),
      ], description: 'Conquering Presence (Channel Divinity: frighten creatures in 30ft), Guided Strike, Aura of Conquest (frightened creatures take psychic damage, speed 0).', features: [
        { level: 3, name: 'Conquering Presence', description: 'Channel Divinity: as an action, each creature of your choice within 30 ft makes a WIS save or is frightened of you for 1 minute, repeating the save at the end of each of its turns.' },
        { level: 3, name: 'Guided Strike', description: 'Channel Divinity: when you make an attack roll, gain +10 to the roll (after seeing the d20, before learning if it hits). Same as War Domain.' },
        { level: 7, name: 'Aura of Conquest', description: 'Creatures frightened of you that start their turn within 10ft (30ft at L18) take psychic damage equal to half your Paladin level and their speed becomes 0.' },
        { level: 15, name: 'Scornful Rebuke', description: 'When a creature hits you with an attack while you are not incapacitated, it takes psychic damage equal to your CHA modifier (min 1).' },
        { level: 20, name: 'Invincible Conqueror', description: 'As an action, gain invincible form for 1 min (1/LR): resistance to all damage; make one additional attack when using Attack action; your critical hit range is 19-20.' },
      ] },
      { slug: 'redemption', name: 'Oath of Redemption', level: 3, grantedSpells: [
        gs(3,1,'Sanctuary'), gs(3,1,'Sleep'), gs(5,2,'Calm Emotions'), gs(5,2,'Hold Person'),
        gs(9,3,'Counterspell'), gs(9,3,'Hypnotic Pattern'), gs(13,4,'Otiluke\'s Resilient Sphere'), gs(13,4,'Stoneskin'),
        gs(17,5,'Hold Monster'), gs(17,5,'Wall of Force'),
      ], description: 'Emissary of Peace (Channel Divinity: +5 Persuasion), Rebuke the Violent (Channel Divinity: deal damage back to an attacker), Aura of the Guardian (take damage for allies within 10 ft).', features: [
        { level: 3, name: 'Emissary of Peace', description: 'Channel Divinity: as a bonus action, gain +5 to Charisma (Persuasion) checks for 10 minutes.' },
        { level: 3, name: 'Rebuke the Violent', description: 'Channel Divinity: immediately after an attacker within 30 ft deals damage with an attack to a creature other than you, you can use your reaction to make it make a WIS save: it takes radiant damage equal to the damage it just dealt, or half as much on a success.' },
        { level: 7, name: 'Aura of the Guardian', description: 'When a creature within 10 ft (30 ft at L18) takes damage, you can use your reaction to magically take that damage instead. It can\'t be transferred to another creature or reduced in any way.' },
        { level: 15, name: 'Protective Spirit', description: 'At the end of each of your turns, if you have less than half of your hit points and aren\'t incapacitated, you regain hit points equal to 1d6 + half your paladin level.' },
        { level: 20, name: 'Emissary of Redemption', description: 'You have resistance to all damage dealt by other creatures, and whenever a creature hits you with an attack, it takes radiant damage equal to half the damage you take from it. If you attack a creature, cast a spell on it, or damage it other than with this feature, neither benefit works against it until you finish a long rest.' },
      ] },
      { slug: 'glory', name: 'Oath of Glory', level: 3, grantedSpells: [
        gs(3,1,'Guiding Bolt'), gs(3,1,'Heroism'), gs(5,2,'Enhance Ability'), gs(5,2,'Magic Weapon'),
        gs(9,3,'Haste'), gs(9,3,'Protection from Energy'), gs(13,4,'Compulsion'), gs(13,4,'Freedom of Movement'),
        gs(17,5,'Commune'), gs(17,5,'Flame Strike'),
      ], description: 'Peerless Athlete (Channel Divinity: advantage on Athletics/Acrobatics and +10 ft jumps for 10 min), Aura of Alacrity (you and nearby allies get +10 ft speed).', features: [
        { level: 3, name: 'Oath Spells', description: 'Always prepared: Guiding Bolt, Heroism (L3), Enhance Ability, Magic Weapon (L5), Haste, Protection from Energy (L9), Compulsion, Freedom of Movement (L13), Commune, Flame Strike (L17).' },
        { level: 3, name: 'Peerless Athlete', description: 'Channel Divinity: as a bonus action, for 10 minutes you have advantage on Strength (Athletics) and Dexterity (Acrobatics) checks, can carry, push, drag, and lift twice the normal weight, and your long and high jumps reach 10 ft farther.' },
        { level: 3, name: 'Inspiring Smite', description: 'Channel Divinity: immediately after Divine Smite, distribute temp HP equal to 2d8 + Paladin level among creatures within 30ft (including yourself).' },
        { level: 7, name: 'Aura of Alacrity', description: 'Your walking speed increases by 10 ft. While you aren\'t incapacitated, an ally who starts its turn within 5 ft of you (10 ft at L18) gains +10 ft to its walking speed until the end of that turn.' },
        { level: 15, name: 'Glorious Defense', description: 'Reaction: when you or another creature you can see within 10 ft is hit by an attack roll, add your CHA modifier (minimum +1) to the target\'s AC against it; if it then misses, you can make one weapon attack against the attacker if it is within range. CHA modifier uses (minimum once) per long rest.' },
        { level: 20, name: 'Living Legend', description: 'Bonus action, for 1 minute: you have advantage on all Charisma checks; once on each of your turns when you make a weapon attack and miss, you can make it hit instead; and when you fail a saving throw, you can use your reaction to reroll it, using the new roll. Once per long rest, or again by expending a 5th-level spell slot.' },
      ] },
      { slug: 'watchers', name: 'Oath of the Watchers', level: 3, grantedSpells: [
        gs(3,1,'Alarm'), gs(3,1,'Detect Magic'), gs(5,2,'Moonbeam'), gs(5,2,'See Invisibility'),
        gs(9,3,'Counterspell'), gs(9,3,'Nondetection'), gs(13,4,'Aura of Purity'), gs(13,4,'Banishment'),
        gs(17,5,'Hold Monster'), gs(17,5,'Scrying'),
      ], description: 'Watcher\'s Will (Channel Divinity: advantage on INT, WIS and CHA saves for 1 min), Abjure the Extraplanar, Aura of the Sentinel (+PB to initiative for you and nearby allies).', features: [
        { level: 3, name: 'Oath Spells', description: 'Always prepared: Alarm, Detect Magic (L3), Moonbeam, See Invisibility (L5), Counterspell, Nondetection (L9), Aura of Purity, Banishment (L13), Hold Monster, Scrying (L17).' },
        { level: 3, name: 'Watcher\'s Will', description: 'Channel Divinity: as an action, choose up to your CHA modifier (minimum one) creatures you can see within 30 ft, which can include you. For 1 minute you and they have advantage on INT, WIS, and CHA saving throws.' },
        { level: 3, name: 'Abjure the Extraplanar', description: 'Channel Divinity: present your holy symbol and speak a prayer. Each aberration, celestial, elemental, fey, or fiend within 30ft that can hear you must make a WIS save or be turned for 1 minute or until it takes damage.' },
        { level: 7, name: 'Aura of the Sentinel', description: 'You and friendly creatures within 10ft (L18: 30ft) gain a bonus to initiative rolls equal to your PB.' },
        { level: 15, name: 'Vigilant Rebuke', description: 'Reaction: when you or a creature you can see within 30ft succeeds on an INT, WIS, or CHA save, deal 2d8+CHA force damage to the creature that forced the save.' },
        { level: 20, name: 'Mortal Bulwark', description: 'Bonus action, for 1 minute: truesight 120 ft; advantage on attack rolls against aberrations, celestials, elementals, fey, and fiends; and when you hit one of them, you can make it succeed on a CHA save against your spell save DC or be sent back to its native plane, if it isn\'t there. Once per long rest, or again by expending a 5th-level spell slot.' },
      ] },
      { slug: 'oathbreaker', name: 'Oathbreaker', level: 3, grantedSpells: [
        gs(3,1,'Hellish Rebuke'), gs(3,1,'Inflict Wounds'), gs(5,2,'Crown of Madness'), gs(5,2,'Darkness'),
        gs(9,3,'Animate Dead'), gs(9,3,'Bestow Curse'), gs(13,4,'Blight'), gs(13,4,'Confusion'),
        gs(17,5,'Contagion'), gs(17,5,'Dominate Person'),
      ], description: 'Channel Divinity: Dreadful Aspect (frighten) or Control Undead. Aura of Hate (+CHA to damage for self + undead/fiend allies). Supernatural Resistance (resistance to B/P/S from non-magical).', features: [
        { level: 3, name: 'Oath Spells', description: 'Always prepared: Hellish Rebuke, Inflict Wounds (L3), Crown of Madness, Darkness (L5), Animate Dead, Bestow Curse (L9), Blight, Confusion (L13), Contagion, Dominate Person (L17).' },
        { level: 3, name: 'Control Undead', description: 'Channel Divinity: as an action, one undead you can see within 30 ft makes a WIS save; on a failure it obeys your commands for 24 hours or until you use this again. An undead whose challenge rating is equal to or greater than your paladin level is immune.' },
        { level: 3, name: 'Dreadful Aspect', description: 'Channel Divinity: as an action, each creature of your choice within 30 ft that can see you makes a WIS save or is frightened of you for 1 minute. A frightened creature that ends its turn more than 30 ft from you can repeat the save, ending the effect on a success.' },
        { level: 7, name: 'Aura of Hate', description: 'You and friendly fiends and undead within 10ft (L18: 30ft) gain a bonus to melee weapon attack damage rolls equal to your CHA modifier (minimum +1).' },
        { level: 15, name: 'Supernatural Resistance', description: 'You gain resistance to bludgeoning, piercing, and slashing damage from nonmagical weapons.' },
        { level: 20, name: 'Dread Lord', description: 'As an action, a 30 ft aura of gloom surrounds you for 1 minute, turning bright light in it dim. An enemy frightened of you that starts its turn in the aura takes 4d10 psychic damage. You and creatures of your choice in it are draped in shadow: creatures that rely on sight have disadvantage on attack rolls against them. While it lasts, a bonus action makes the shadows attack one creature in it: a melee spell attack, 3d10 + CHA modifier necrotic damage on a hit. Once per long rest.' },
      ] },
      { slug: 'crown', name: 'Oath of the Crown', level: 3, grantedSpells: [
        gs(3,1,'Command'), gs(3,1,'Compelled Duel'), gs(5,2,'Warding Bond'), gs(5,2,'Zone of Truth'),
        gs(9,3,'Aura of Vitality'), gs(9,3,'Spirit Guardians'), gs(13,4,'Banishment'), gs(13,4,'Guardian of Faith'),
        gs(17,5,'Circle of Power'), gs(17,5,'Geas'),
      ], description: "Sword Coast Adventurer's Guide. Tenets of law, loyalty, courage and responsibility. Channel Divinity: Champion Challenge and Turn the Tide. Divine Allegiance takes damage for an ally; Unyielding Spirit; Exalted Champion.", features: [
        { level: 3, name: 'Tenets of the Crown', description: 'Law: the law is paramount. Loyalty: your word is your bond. Courage: do what must be done for the sake of order. Responsibility: deal with the consequences of your actions and fulfil your duties.' },
        { level: 3, name: 'Channel Divinity: Champion Challenge', description: "Bonus action: creatures of your choice within 30 ft make a WIS save or can't willingly move more than 30 ft away from you (ends if you're incapacitated or die, or it's more than 30 ft away)." },
        { level: 3, name: 'Channel Divinity: Turn the Tide', description: 'Bonus action: each creature of your choice within 30 ft that can hear you regains 1d6 + your CHA modifier (minimum 1) hit points if it has no more than half its hit points.' },
        { level: 7, name: 'Divine Allegiance', description: "Reaction: when a creature within 5 ft takes damage, you take it instead. That damage can't be reduced or prevented." },
        { level: 15, name: 'Unyielding Spirit', description: 'Advantage on saving throws against being paralyzed or stunned.' },
        { level: 20, name: 'Exalted Champion', description: 'Action, for 1 hour: resistance to bludgeoning, piercing and slashing from nonmagical weapons; allies within 30 ft have advantage on death saves; you and allies within 30 ft have advantage on WIS saves. Once per long rest.' },
      ] },
    ],
    features: [
      { level: 1, name: 'Divine Sense', description: 'Action: detect celestials, fiends, and undead within 60ft until end of your next turn. Uses = 1 + CHA mod per long rest.' },
      { level: 1, name: 'Lay on Hands', description: 'Pool of HP = 5 × Paladin level. Spend 1 point to restore 1 HP, or 5 points to cure one disease or poison. Recharges on long rest.' },
      { level: 2, name: 'Fighting Style', description: 'Choose a fighting style.' },
      { level: 2, name: 'Spellcasting (CHA)', description: 'Prepare CHA mod + half Paladin level spells from the Paladin list each long rest. Cast using CHA.' },
      { level: 2, name: 'Divine Smite', description: 'When you hit with a melee weapon attack, spend a spell slot to deal extra radiant damage: 2d8 for a 1st-level slot +1d8 per slot level above 1st (max 5d8). +1d8 extra vs undead and fiends.' },
      { level: 3, name: 'Divine Health', description: 'Immune to disease.' },
      { level: 3, name: 'Sacred Oath', description: 'Choose your Paladin subclass. Gain Oath Spells (always prepared) and Channel Divinity powers.' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 5, name: 'Extra Attack', description: 'Attack twice per Attack action.' },
      { level: 6, name: 'Aura of Protection', description: 'Add your CHA modifier (min +1) to all saving throws for you and friendly creatures within 10ft (30ft at L18), as long as you are conscious.' },
      { level: 7, name: 'Aura of Courage', description: 'You and friendly creatures within 10ft (30ft at L18) can\'t be frightened while you are conscious.' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 9, name: 'Subclass Feature', description: 'Your Sacred Oath grants an additional feature.' },
      { level: 11, name: 'Improved Divine Smite', description: 'Whenever you hit with a melee weapon attack, deal an extra 1d8 radiant damage (in addition to any slots spent on Divine Smite).' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 13, name: 'Subclass Feature', description: 'Your Sacred Oath grants an additional feature.' },
      { level: 14, name: 'Cleansing Touch', description: 'Action: end one spell on yourself or a willing creature you touch. Uses = CHA mod/LR.' },
      { level: 15, name: 'Subclass Feature', description: 'Your Sacred Oath grants an additional feature.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 18, name: 'Aura Expansion', description: 'All Paladin auras now extend to 30ft.' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Subclass Feature', description: 'Your Sacred Oath grants a capstone feature (Holy Nimbus, Elder Champion, Avenging Angel, etc.).' },
    ],
  },

  ranger: {
    hitDie: 10,
    primaryAbility: 'Dexterity & Wisdom',
    savingThrows: ['Strength', 'Dexterity'],
    armorTraining: 'Light & medium armor, shields',
    weaponTraining: 'Simple and martial weapons',
    skillChoices: ['Animal Handling', 'Athletics', 'Insight', 'Investigation', 'Nature', 'Perception', 'Stealth', 'Survival'],
    numSkillChoices: 3,
    fightingStyles: RANGER_STYLES,
    spellsKnownAtL1: 0,
    spellsKnownTable: [0,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11],
    subclasses: [
      { slug: 'hunter', name: 'Hunter', level: 3, description: 'Hunter\'s Prey: Colossus Slayer (+1d8 once a turn against a wounded creature), Giant Killer (reaction attack when a Large or larger creature attacks you), or Horde Breaker (another attack against a creature next to your target). Defensive Tactics at L7.', features: [
        { level: 3, name: "Hunter's Prey", description: 'Choose one: Colossus Slayer (once per turn, +1d8 damage when you hit a creature that is below its hit point maximum with a weapon attack); Giant Killer (when a Large or larger creature within 5 ft hits or misses you with an attack, you can use your reaction to attack it right after, if you can see it); or Horde Breaker (once on each of your turns when you make a weapon attack, you can make another attack with the same weapon against a different creature within 5 ft of the original target and within range).' },
        { level: 7, name: 'Defensive Tactics', description: 'Choose one: Escape the Horde (opportunity attacks against you have disadvantage); Multiattack Defense (when a creature hits you with an attack, you gain +4 AC against all its later attacks this turn); or Steel Will (advantage on saves against being frightened).' },
        { level: 11, name: 'Multiattack', description: 'Choose one: Volley (action: ranged attack against all creatures in a 10ft radius); or Whirlwind Attack (action: melee attack against all creatures within 5ft).' },
        { level: 15, name: 'Superior Hunter\'s Defense', description: 'Choose one: Evasion (on a DEX save for half damage, none on a success and half on a failure); Stand Against the Tide (when a hostile creature misses you with a melee attack, you can use your reaction to make it repeat the attack against another creature of your choice); or Uncanny Dodge (when an attacker you can see hits you, use your reaction to halve the attack\'s damage).' },
      ] },
      { slug: 'beast-master', name: 'Beast Master', level: 3, description: 'Primal Companion: a Beast of the Land, Sea, or Sky that acts right after you and follows your commands. Exceptional Training (L7), Bestial Fury (L11), Share Spells (L15).', features: [
        { level: 3, name: 'Primal Companion', description: 'Bond with a primal beast: Beast of the Land (climbing 40 ft, Charge), Sea (swimming 60 ft, amphibious, Binding Strike), or Sky (flying 60 ft, Flyby). It uses your proficiency bonus and has 5 + 5 × your ranger level hit points (Sky: 4 + 4 × your ranger level). It takes its turn right after yours and takes the Dodge action unless you use a bonus action to command it, or give up one of your attacks to have it take the Attack action; if you are incapacitated it acts as it likes. If it died within the last hour, you can revive it as an action with a spell slot of 1st level or higher. At the end of a long rest you can bond with another.' },
        { level: 7, name: 'Exceptional Training', description: 'On any of your turns when your beast companion doesn\'t attack, you can use a bonus action to command it to take the Dash, Disengage, Dodge, or Help action. Its attacks count as magical.' },
        { level: 11, name: 'Bestial Fury', description: 'When you command your beast to take the Attack action, it can make two attacks.' },
        { level: 15, name: 'Share Spells', description: 'When you cast a spell targeting yourself, you can also affect your companion with the spell if it is within 30ft.' },
      ] },
      { slug: 'gloom-stalker', name: 'Gloom Stalker', level: 3, grantedSpells: [gs(3,1,'Disguise Self'), gs(5,2,'Rope Trick'), gs(9,3,'Fear'), gs(13,4,'Greater Invisibility'), gs(17,5,'Seeming')], description: 'Dread Ambusher: +WIS to initiative, and on your first turn of combat +10 ft speed and an extra attack (+1d8). Umbral Sight: darkvision, and invisible in darkness to darkvision.', features: [
        { level: 3, name: 'Dread Ambusher', description: 'Add your WIS modifier to initiative. At the start of your first turn of each combat, your walking speed increases by 10 ft until the end of that turn, and if you take the Attack action on that turn, you can make one additional weapon attack as part of it; if it hits, it deals an extra 1d8 damage of the weapon\'s type.' },
        { level: 3, name: 'Umbral Sight', description: 'Gain darkvision to 60ft (or extend existing darkvision by 30ft). While in darkness, you are invisible to creatures that rely on darkvision to see you.' },
        { level: 7, name: 'Iron Mind', description: 'Gain proficiency in WIS saving throws. If already proficient, gain proficiency in INT or CHA saves instead.' },
        { level: 11, name: 'Stalker\'s Flurry', description: 'Once per turn when you miss with a weapon attack, you can immediately make another weapon attack as part of the same action.' },
        { level: 15, name: 'Shadowy Dodge', description: 'Whenever a creature makes an attack roll against you without advantage, you can use your reaction to impose disadvantage on it.' },
      ] },
      { slug: 'horizon-walker', name: 'Horizon Walker', level: 3, grantedSpells: [gs(3,1,'Protection from Evil and Good'), gs(5,2,'Misty Step'), gs(9,3,'Haste'), gs(13,4,'Banishment'), gs(17,5,'Teleportation Circle')], description: 'Detect Portal, Planar Warrior (bonus action: your next hit this turn deals force damage +1d8), Ethereal Step (Etherealness until the end of your turn, once per short rest), Distant Strike, Spectral Defense.', features: [
        { level: 3, name: 'Detect Portal', description: 'As an action, detect the distance and direction of any planar portal within 1 mile. 1 use per short rest.' },
        { level: 3, name: 'Planar Warrior', description: 'Bonus action: choose a creature you can see within 30 ft. The next time you hit it with a weapon attack this turn, all of the attack\'s damage becomes force damage, and it takes an extra 1d8 force damage (2d8 at L11).' },
        { level: 7, name: 'Ethereal Step', description: 'At the start of your turn, bonus action to cast Etherealness (no slot). Lasts until end of current turn. 1 use per short rest.' },
        { level: 11, name: 'Distant Strike', description: 'When you take the Attack action, you can teleport up to 10ft before each attack. If you attack two different creatures this turn, you can make one additional attack against a third creature.' },
        { level: 15, name: 'Spectral Defense', description: 'When you take damage from an attack, you can use your reaction to give yourself resistance to all of that attack\'s damage on this turn.' },
      ] },
      { slug: 'monster-slayer', name: 'Monster Slayer', level: 3, grantedSpells: [gs(3,1,'Protection from Evil and Good'), gs(5,2,'Zone of Truth'), gs(9,3,'Magic Circle'), gs(13,4,'Banishment'), gs(17,5,'Hold Monster')], description: 'Hunter\'s Sense (action: learn immunities/resistances/vulnerabilities), Slayer\'s Prey (bonus action: +1d6 on first hit vs target each turn), Supernatural Defense (extra d6 on saves vs target).', features: [
        { level: 3, name: 'Hunter\'s Sense', description: 'Action: choose one creature you can see within 60 ft. You learn whether it has any damage immunities, resistances, or vulnerabilities and what they are (unless it is protected from divination magic). WIS modifier uses (minimum once) per long rest.' },
        { level: 3, name: 'Slayer\'s Prey', description: 'Bonus action: mark one creature you can see within 60ft. The first time you hit it each turn, deal an extra 1d6 damage. The mark ends on a short/long rest or when you use this feature again.' },
        { level: 7, name: 'Supernatural Defense', description: 'Whenever the target of your Slayer\'s Prey forces you to make a saving throw, and whenever you make an ability check to escape its grapple, add 1d6 to your roll.' },
        { level: 11, name: 'Magic-User\'s Nemesis', description: 'Reaction: when a creature casts a spell or teleports within 60ft, you can attempt to foil it. The creature must succeed on a WIS save (DC 8+PB+WIS) or have the casting or teleportation fail. 1 use per short rest.' },
        { level: 15, name: 'Slayer\'s Counter', description: 'Reaction: when the target of your Slayer\'s Prey forces you to make a saving throw, make one weapon attack against it. If the attack hits, you automatically succeed on the saving throw, in addition to taking the attack\'s normal effects.' },
      ] },
      { slug: 'fey-wanderer', name: 'Fey Wanderer', level: 3, grantedSpells: [
        gs(3,1,'Charm Person'), gs(5,2,'Misty Step'), gs(9,3,'Dispel Magic'), gs(13,4,'Dimension Door'), gs(17,5,'Mislead'),
      ], description: 'Dreadful Strikes: +1d4 psychic on a weapon hit (once per turn). Otherworldly Glamour: +WIS to CHA checks. Beguiling Twist: turn a resisted charm or fright onto another creature. Misty Wanderer (L15): Misty Step with a companion.', features: [
        { level: 3, name: 'Dreadful Strikes', description: 'Once on each of your turns when you hit a creature with a weapon, deal an extra 1d4 psychic damage to it (1d6 at L11).' },
        { level: 3, name: 'Fey Wanderer Magic', description: 'Charm Person is always prepared. Additional spells: Misty Step (L5), Dispel Magic (L9), Dimension Door (L13), Mislead (L17); they count as ranger spells for you but not against your spells known.' },
        { level: 3, name: 'Otherworldly Glamour', description: 'Whenever you make a Charisma check, add your WIS modifier (minimum +1) to it. You also gain proficiency in one of Deception, Performance, or Persuasion.' },
        { level: 7, name: 'Beguiling Twist', description: 'You have advantage on saving throws against being charmed or frightened. When you or a creature you can see within 120 ft succeeds on a save against being charmed or frightened, you can use your reaction to make another creature you can see within 120 ft make a WIS save against your spell save DC or be charmed or frightened by you (your choice) for 1 minute, repeating the save at the end of each of its turns.' },
        { level: 11, name: 'Fey Reinforcements', description: 'You learn Summon Fey (not counted against your spells known) and can cast it without a material component, and once per long rest without a spell slot. Whenever you start casting it, you can make it need no concentration; it then lasts 1 minute.' },
        { level: 15, name: 'Misty Wanderer', description: 'As an action, cast Misty Step without a spell slot, bringing one willing creature you can see within 5 ft to an unoccupied space within 5 ft of your destination. WIS modifier uses (minimum once) per long rest.' },
      ] },
      { slug: 'swarmkeeper', name: 'Swarmkeeper', level: 3, grantedSpells: [
        gs(3,1,'Faerie Fire'), gs(3,0,'Mage Hand'), gs(5,2,'Web'), gs(9,3,'Gaseous Form'), gs(13,4,'Arcane Eye'), gs(17,5,'Insect Plague'),
      ], description: 'Gathered Swarm: once per turn, a hit deals an extra 1d6 piercing OR moves the target 15 ft OR moves you 5 ft. Writhing Tide: a 10 ft flying speed for 1 minute. Mighty Swarm: 1d8 damage, and the moved target falls prone.', features: [
        { level: 3, name: 'Gathered Swarm', description: 'A swarm of nature spirits inhabits your space. Once on each of your turns, after you hit a creature with an attack, choose one: it takes 1d6 piercing damage from the swarm; it makes a STR save against your spell save DC or is moved up to 15 ft horizontally; or you are moved 5 ft horizontally.' },
        { level: 3, name: 'Swarmkeeper Magic', description: 'You learn Mage Hand, and Faerie Fire is always prepared. Additional spells: Web (L5), Gaseous Form (L9), Arcane Eye (L13), Insect Plague (L17). When you cast Mage Hand, the hand takes the form of your swarm.' },
        { level: 7, name: 'Writhing Tide', description: 'Bonus action: your swarm lifts you — gain a flying speed of 10 ft and can hover for 1 minute. Uses = PB per long rest.' },
        { level: 11, name: 'Mighty Swarm', description: 'Your Gathered Swarm\'s damage becomes 1d8; a creature that fails the save against being moved is also knocked prone; and when the swarm moves you, you gain half cover until the start of your next turn.' },
        { level: 15, name: 'Swarming Dispersal', description: 'When you take damage, you can use your reaction to give yourself resistance to that damage, then teleport up to 30 ft to an unoccupied space you can see. PB uses per long rest.' },
      ] },
      { slug: 'drakewarden', name: 'Drakewarden', level: 3, grantedSpells: [gs(3,0,'Thaumaturgy')], grantedProficiencies: { languages: 1 }, description: "Fizban's Treasury of Dragons. A drake companion (summon it from its feature card), Thaumaturgy and Draconic; it gains wings and becomes a mount at 7th, Drake's Breath at 11th, and grows Large at 15th.", features: [
        { level: 3, name: 'Draconic Gift', description: 'You learn the Thaumaturgy cantrip (a ranger spell for you) and Draconic or another language.' },
        { level: 3, name: 'Drake Companion', description: 'Action: summon your drake (a Small dragon using your proficiency bonus) within 30 ft; choose its Draconic Essence (acid, cold, fire, lightning or poison). It acts after you and takes the Dodge action unless you use a bonus action to command it. It stays until it drops to 0 HP, you summon it again or you die. Once per long rest, or spend a spell slot.' },
        { level: 7, name: 'Bond of Fang and Scale', description: 'When summoned the drake has wings (flying speed equal to its walking speed) and is Medium, so you can ride it (not flying while ridden). Its Bite deals +1d6 of its essence type, and you have resistance to that type.' },
        { level: 11, name: "Drake's Breath", description: 'Action: you or the drake exhale a 30-ft cone of acid, cold, fire, lightning or poison: DEX save against your spell save DC, 8d6 (10d6 at 15th) on a failure, half on a success. Once per long rest, or spend a 3rd-level or higher slot.' },
        { level: 15, name: 'Perfected Bond', description: "The drake's Bite deals +2d6 of its essence type in all, it is Large (and can fly while ridden), and when you or the drake takes damage within 30 ft of each other you can use your reaction to give that one resistance to it (PB times per long rest)." },
      ] },
    ],
    features: [
      { level: 1, name: 'Favored Enemy', description: 'Choose a creature type. Advantage on Survival checks to track it and INT checks to recall lore about it. Bonus language associated with that type. Gain an additional enemy at L6 and L14.' },
      { level: 1, name: 'Natural Explorer', description: 'Choose a favored terrain type. Double proficiency on INT/WIS checks there; can\'t be lost by non-magical means; move normally through difficult terrain there; move stealthily at normal pace; find double food; know exact location. Additional terrain at L6 and L10.' },
      { level: 2, name: 'Fighting Style', description: 'Choose a fighting style.' },
      { level: 2, name: 'Spellcasting (WIS)', description: 'Cast Ranger spells using WIS. Know a limited number of spells; start with 2 at L2.' },
      { level: 3, name: 'Primeval Awareness', description: 'Spend a spell slot to concentrate (1 min per slot level) — sense the presence (not location) of certain creature types (aberrations, celestials, dragons, elementals, fey, fiends, undead) within 1 mile.' },
      { level: 3, name: 'Ranger Archetype', description: 'Choose your Ranger subclass.' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 5, name: 'Extra Attack', description: 'Attack twice per Attack action.' },
      { level: 6, name: 'Favored Enemy', description: 'Choose one more favored enemy and one more associated language.' },
      { level: 6, name: 'Natural Explorer', description: 'Choose one more favored terrain.' },
      { level: 7, name: 'Subclass Feature', description: 'Your Ranger Archetype grants an additional feature.' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 8, name: "Land's Stride", description: 'Moving through non-magical difficult terrain costs no extra movement. Can move through non-magical plants without being slowed or taking damage. Advantage on saves vs plant-based magic.' },
      { level: 10, name: 'Natural Explorer', description: 'Choose one more favored terrain.' },
      { level: 10, name: 'Hide in Plain Sight', description: 'Spend 1 min making camouflage from natural materials. Gain +10 bonus to Stealth while motionless in natural surroundings.' },
      { level: 11, name: 'Subclass Feature', description: 'Your Ranger Archetype grants an additional feature.' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 14, name: 'Favored Enemy', description: 'Choose one more favored enemy.' },
      { level: 14, name: 'Vanish', description: 'Hide as a bonus action. You can\'t be tracked by nonmagical means unless you choose to leave a trail.' },
      { level: 15, name: 'Subclass Feature', description: 'Your Ranger Archetype grants an additional feature.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 18, name: 'Feral Senses', description: 'In combat, aware of any invisible creature within 30ft that isn\'t behind total cover. No attack disadvantage against invisible creatures you are aware of.' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Foe Slayer', description: 'Once on each of your turns, add your WIS modifier to the attack roll or damage roll of an attack against one of your favored enemies, before or after the roll but before its effects apply.' },
    ],
  },

  rogue: {
    hitDie: 8,
    primaryAbility: 'Dexterity',
    savingThrows: ['Dexterity', 'Intelligence'],
    armorTraining: 'Light armor',
    weaponTraining: 'Simple weapons; hand crossbows, longswords, rapiers, shortswords',
    toolProficiency: "Thieves' tools",
    skillChoices: ['Acrobatics', 'Athletics', 'Deception', 'Insight', 'Intimidation', 'Investigation', 'Perception', 'Performance', 'Persuasion', 'Sleight of Hand', 'Stealth'],
    numSkillChoices: 4,
    expertiseAt: [1, 6],
    expertiseCount: 2,
    subclasses: [
      { slug: 'thief', name: 'Thief', level: 3, description: 'Fast Hands: bonus action with Use Object, Sleight of Hand, Thieves\' Tools, or disabling devices. Second-Story Work: climbing costs no extra movement; running jump adds DEX mod to distance. Use Magic Device at L13.', features: [
        { level: 3, name: 'Fast Hands', description: 'You can use the bonus action granted by Cunning Action to make a Dexterity (Sleight of Hand) check, use Thieves\' Tools to disarm a trap or open a lock, or take the Use an Object action.' },
        { level: 3, name: 'Second-Story Work', description: 'Climbing no longer costs you extra movement. When you make a running jump, the distance you cover increases by a number of feet equal to your DEX modifier.' },
        { level: 9, name: 'Supreme Sneak', description: 'Advantage on Dexterity (Stealth) checks while moving at half your speed or less.' },
        { level: 13, name: 'Use Magic Device', description: 'Ignore class, race, and level requirements on magic item usage.' },
        { level: 17, name: 'Thief\'s Reflexes', description: 'Take two turns during the first round of any combat. Take your first turn at your initiative and your second turn at initiative minus 10.' },
      ] },
      { slug: 'assassin', name: 'Assassin', level: 3, grantedProficiencies: { tools: ['Disguise kit', 'Poisoner\'s kit'] }, description: 'Assassinate: advantage on attacks vs creatures that haven\'t acted; auto-crit on surprised creatures. Infiltration Expertise: create false identities. Impostor: perfectly mimic another person.', features: [
        { level: 3, name: 'Bonus Proficiencies', description: 'Gain proficiency with the disguise kit and the poisoner\'s kit.' },
        { level: 3, name: 'Assassinate', description: 'Advantage on attack rolls against creatures that haven\'t taken a turn yet in combat. Any hit against a surprised creature is a critical hit.' },
        { level: 9, name: 'Infiltration Expertise', description: 'Spend 7 days and 25gp creating a false identity with forged documents, established contacts, and a disguise. You can\'t establish an identity for a real person.' },
        { level: 13, name: 'Impostor', description: 'After at least 3 hours studying a person\'s speech, handwriting, and mannerisms, you can mimic them flawlessly: a casual observer can\'t tell, and if a wary creature suspects something, you have advantage on any Charisma (Deception) check you make to avoid detection.' },
        { level: 17, name: 'Death Strike', description: 'When you attack and hit a creature during the first round of combat while it is surprised, it must make a CON save (DC 8+PB+DEX) or take double damage from the hit.' },
      ] },
      { slug: 'arcane-trickster', name: 'Arcane Trickster', level: 3, description: 'Spellcasting (INT, Enchantment & Illusion). Mage Hand Legerdemain: bonus action to control Mage Hand for pickpocketing, device use, stashing items. Magical Ambush: targets have disadvantage on saves vs your spells if you are hidden.', features: [
        { level: 3, name: 'Spellcasting (INT)', description: 'Cast wizard spells using INT: Mage Hand and two other cantrips (one more at L10), and spells known from 3 (L3) to 13 (L20). They must be Enchantment or Illusion spells, except one of your first three and the ones learned at L8, L14, and L20, which can be from any school.' },
        { level: 3, name: 'Mage Hand Legerdemain', description: 'When you cast Mage Hand, you can make the hand invisible and use it to stow an object in, or retrieve one from, a container another creature wears or carries, or to use thieves\' tools at range. You can do so without being noticed with a Dexterity (Sleight of Hand) check contested by the creature\'s Wisdom (Perception). You can control the hand with the bonus action from Cunning Action.' },
        { level: 9, name: 'Magical Ambush', description: 'If you are hidden when you cast a spell, the target has disadvantage on any saving throw against it this turn.' },
        { level: 13, name: 'Versatile Trickster', description: 'As a bonus action, use Mage Hand to distract a creature within 5ft of the hand. You have advantage on attack rolls against that creature until end of current turn.' },
        { level: 17, name: 'Spell Thief', description: 'Immediately after a creature casts a spell that targets you or includes you in its area, you can use your reaction to make it make a saving throw with its spellcasting ability modifier against your spell save DC. On a failure, you negate the spell\'s effect on you, and if the spell is at least 1st level and of a level you can cast, you steal it: for 8 hours you know it and can cast it with your spell slots, and the creature can\'t cast it. Once per long rest.' },
      ] },
      { slug: 'inquisitive', name: 'Inquisitive', level: 3, description: 'Ear for Deceit: treat 7 or lower as 8 on Insight for detecting lies. Eye for Detail: bonus action Perception/Investigation. Insightful Fighting: bonus action Insight vs target for Sneak Attack without needing ally.', features: [
        { level: 3, name: 'Ear for Deceit', description: 'When making a WIS (Insight) check to determine if a creature is lying, treat any roll of 7 or lower as an 8.' },
        { level: 3, name: 'Eye for Detail', description: 'As a bonus action, make a WIS (Perception) check to spot a hidden creature or object, or an INT (Investigation) check to uncover or decipher clues.' },
        { level: 3, name: 'Insightful Fighting', description: 'As a bonus action, make a WIS (Insight) check against a creature\'s CHA (Deception) check. On success, you can use Sneak Attack against that creature even without an ally nearby. This lasts 1 minute or until you successfully use Insightful Fighting against a different creature.' },
        { level: 9, name: 'Steady Eye', description: 'Advantage on Perception and Investigation checks when you move no more than half your speed this turn.' },
        { level: 13, name: 'Unerring Eye', description: 'As an action, you sense the presence of illusions, shapechangers not in their original form, and other magic meant to deceive the senses within 30 ft (if you aren\'t blinded or deafened). You sense that an effect is trying to trick you, but not what it hides. WIS modifier uses (minimum once) per long rest.' },
        { level: 17, name: 'Eye for Weakness', description: 'While Insightful Fighting is active, add 3d6 to Sneak Attack damage against the target.' },
      ] },
      { slug: 'mastermind', name: 'Mastermind', level: 3, grantedProficiencies: { tools: ['Disguise kit', 'Forgery kit'] }, description: 'Master of Intrigue: disguise kit, forgery kit, a gaming set, two languages, and mimicked speech. Master of Tactics: Help as bonus action from 30ft away. Misdirection: turn an attack onto the creature covering you.', features: [
        { level: 3, name: 'Master of Intrigue', description: 'Gain proficiency with the disguise kit, the forgery kit, and one gaming set of your choice, and learn two languages of your choice. You can unerringly mimic the speech patterns and accent of a creature you hear speak for at least 1 minute.' },
        { level: 3, name: 'Master of Tactics', description: 'You can use the Help action as a bonus action. Additionally, you can use the Help action to aid an ally in attacking a creature even if the ally and the creature are up to 30ft from you.' },
        { level: 9, name: 'Insightful Manipulator', description: 'If you spend at least 1 minute observing or interacting with a creature outside combat, you learn whether it is your equal, superior, or inferior in two of these (your choice): Intelligence score, Wisdom score, Charisma score, or class levels. You might also learn something of its history or personality.' },
        { level: 13, name: 'Misdirection', description: 'When you are targeted by an attack while a creature within 5 ft of you is granting you cover against it, you can use your reaction to have the attack target that creature instead.' },
        { level: 17, name: 'Soul of Deceit', description: 'Your thoughts can\'t be read by telepathy or other means unless you allow it, and you can present false thoughts with a Charisma (Deception) check contested by the reader\'s Wisdom (Insight). Magic that would tell whether you are lying shows that you are truthful if you so choose, and you can\'t be magically compelled to tell the truth.' },
      ] },
      { slug: 'scout', name: 'Scout', level: 3, description: 'Skirmisher: reaction to move half speed without OA when enemy ends turn adjacent. Survivalist: double proficiency in Nature and Survival. Superior Mobility (+10ft speed at L9), Ambush Master.', features: [
        { level: 3, name: 'Skirmisher', description: 'When an enemy ends its turn within 5ft of you, use your reaction to move up to half your speed without provoking opportunity attacks.' },
        { level: 3, name: 'Survivalist', description: 'Gain proficiency in Nature and Survival. Your proficiency bonus is doubled for these skills.' },
        { level: 9, name: 'Superior Mobility', description: 'Your walking, climbing, and swimming speeds increase by 10ft.' },
        { level: 13, name: 'Ambush Master', description: 'You have advantage on initiative rolls. The first creature you hit during the first round of a combat becomes easier to strike: attack rolls against it have advantage until the start of your next turn.' },
        { level: 17, name: 'Sudden Strike', description: 'When you take the Attack action, you can make one additional attack as a bonus action. This attack can benefit from Sneak Attack even if you already used it this turn, but only if the bonus attack targets a different creature.' },
      ] },
      { slug: 'soulknife', name: 'Soulknife', level: 3, description: 'Psionic Energy dice (twice your proficiency bonus): Psi-Bolstered Knack and Psychic Whispers. Psychic Blades: 1d6 psychic blades from your hand. Rend Mind: stun with Sneak Attack.', features: [
        { level: 3, name: 'Psionic Energy Dice', description: 'You have Psionic Energy dice equal to twice your proficiency bonus (d6; d8 at 5th, d10 at 11th, d12 at 17th level). You regain all of them on a long rest, and as a bonus action you can regain one, once per short or long rest. Psi-Bolstered Knack: when a check with a skill or tool you\'re proficient in fails, roll a die and add it, possibly turning it into a success; the die is spent only if it does. Psychic Whispers: as an action, speak telepathically with up to your proficiency bonus creatures for a number of hours equal to a die\'s roll; the first use after a long rest is free, later ones spend the die.' },
        { level: 3, name: 'Psychic Blades', description: 'Whenever you take the Attack action, you can manifest a psychic blade from your free hand and make the attack with it: a simple melee weapon with the finesse and thrown properties, normal range 60 ft, dealing psychic damage equal to 1d6 + the ability modifier you used for the attack. After you attack with it, you can make a melee or ranged attack with a second blade as a bonus action on the same turn, if your other hand is free; its damage die is 1d4.' },
        { level: 9, name: 'Soul Blades', description: 'Homing Strikes: if you make an attack roll with your psychic blade and miss, you can roll a Psionic Energy die and add it to the roll; the die is spent only if the attack then hits. Psychic Teleportation: as a bonus action, spend a die and throw a blade at an unoccupied space you can see up to 10 × the roll feet away, then teleport there.' },
        { level: 13, name: 'Psychic Veil', description: 'As an action, you become invisible, with anything you wear or carry, for 1 hour or until you dismiss it. It ends immediately after you deal damage to a creature or force one to make a saving throw. Once used, you can\'t again until a long rest, unless you spend a Psionic Energy die to use it again.' },
        { level: 17, name: 'Rend Mind', description: 'When you deal Sneak Attack damage with your psychic blades, you can force the target to make a WIS save (DC 8 + your proficiency bonus + your DEX modifier) or be stunned for 1 minute; it repeats the save at the end of each of its turns. Once used, you can\'t again until a long rest, unless you spend three Psionic Energy dice to use it again.' },

      ] },
      { slug: 'swashbuckler', name: 'Swashbuckler', level: 3, description: 'Fancy Footwork: no OA from creature you attack. Rakish Audacity: Sneak Attack if only you and target are adjacent (no ally needed); add CHA to initiative.', features: [
        { level: 3, name: 'Fancy Footwork', description: 'When you make a melee attack against a creature during your turn, that creature cannot make opportunity attacks against you for the rest of your turn.' },
        { level: 3, name: 'Rakish Audacity', description: 'Add CHA modifier to initiative. You can apply Sneak Attack when you are within 5ft of the target, no ally required — as long as no other creature is within 5ft of you.' },
        { level: 9, name: 'Panache', description: 'As an action, make a Charisma (Persuasion) check contested by the Wisdom (Insight) check of a creature that can hear you and shares a language with you. If you win and it is hostile, it has disadvantage on attack rolls against targets other than you and can\'t make opportunity attacks against them, for 1 minute, until your companions attack it or affect it with a spell, or until you are more than 60 ft apart. If you win and it isn\'t hostile, it is charmed by you for 1 minute, ending if you or your companions do anything harmful to it.' },
        { level: 13, name: 'Elegant Maneuver', description: 'On your turn, use a bonus action to gain advantage on your next Acrobatics or Athletics check.' },
        { level: 17, name: 'Master Duelist', description: 'When you roll an attack and miss, you can reroll it with advantage. Once used, requires a short/long rest.' },
      ] },
      { slug: 'phantom', name: 'Phantom', level: 3, description: 'Whispers of the Dead: gain a random skill/tool between rests. Wails from the Grave: expend Sneak Attack dice to deal necrotic to a second creature. Tokens of the Departed: take a soul trinket from a dying creature.', features: [
        { level: 3, name: 'Whispers of the Dead', description: 'When you finish a short or long rest, you can gain one skill or tool proficiency of your choice from a nearby corpse or spirit. You lose the previous proficiency from this feature.' },
        { level: 3, name: 'Wails from the Grave', description: 'Immediately after you deal Sneak Attack damage on your turn, you can target a second creature you can see within 30 ft of the first: roll half your Sneak Attack dice (rounded up) and deal that much necrotic damage to it. PB uses per long rest.' },
        { level: 9, name: 'Tokens of the Departed', description: 'When a creature you can see dies within 30 ft, you can use your reaction to make a soul trinket appear in your free hand; you can have up to your proficiency bonus of them. While one is on your person, you have advantage on death saving throws and CON saving throws. When you deal Sneak Attack damage, you can destroy a trinket on you to use Wails from the Grave without spending a use. As an action, you can destroy one to ask its spirit one question.' },
        { level: 13, name: 'Ghost Walk', description: 'Bonus action: assume a spectral form for 10 minutes. You gain a 10 ft flying speed and can hover, attack rolls against you have disadvantage, and you can move through creatures and objects as difficult terrain (taking 1d10 force damage if you end your turn inside one). Once per long rest, or again by destroying a soul trinket.' },
        { level: 17, name: 'Death\'s Friend', description: 'When you use Wails from the Grave, you can deal the necrotic damage to both the first and the second creature. At the end of a long rest, a soul trinket appears in your hand if you have none.' },
      ] },
    ],
    features: [
      { level: 1, name: 'Expertise', description: 'Choose 2 proficient skills (or Thieves\' Tools + 1 skill). Double your proficiency bonus for those checks.' },
      { level: 1, name: 'Sneak Attack', description: 'Once per turn, deal extra damage to a creature you hit with a finesse or ranged weapon attack when you have advantage on the attack OR another enemy of the target is within 5ft of it (and you don\'t have disadvantage). Scales: 1d6 (L1), 2d6 (L3), 3d6 (L5), 4d6 (L7), 5d6 (L9), 6d6 (L11), 7d6 (L13), 8d6 (L15), 9d6 (L17), 10d6 (L19).' },
      { level: 1, name: "Thieves' Cant", description: 'Know the secret language used by rogues. Hidden messages in normal conversation; takes 4× longer to convey the same info, but passes unnoticed.' },
      { level: 2, name: 'Cunning Action', description: 'Bonus action every turn to Dash, Disengage, or Hide.' },
      { level: 3, name: 'Roguish Archetype', description: 'Choose your Rogue subclass.' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 5, name: 'Uncanny Dodge', description: 'Reaction: halve the damage of one attack that hits you (must be able to see the attacker).' },
      { level: 6, name: 'Expertise', description: 'Gain Expertise in 2 more proficient skills.' },
      { level: 7, name: 'Evasion', description: 'When you succeed on a DEX saving throw against a damage-dealing effect, take 0 damage (half on failure).' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 9, name: 'Subclass Feature', description: 'Your Roguish Archetype grants an additional feature.' },
      { level: 10, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 11, name: 'Reliable Talent', description: 'Whenever you make an ability check with a skill or tool you are proficient in, treat any roll of 9 or lower as a 10.' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 13, name: 'Subclass Feature', description: 'Your Roguish Archetype grants an additional feature.' },
      { level: 14, name: 'Blindsense', description: 'If you can hear, you are aware of the location of any hidden or invisible creature within 10ft.' },
      { level: 15, name: 'Slippery Mind', description: 'Gain proficiency in WIS saving throws.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 17, name: 'Subclass Feature', description: 'Your Roguish Archetype grants an additional feature.' },
      { level: 18, name: 'Elusive', description: 'No attack roll has advantage against you while you are not incapacitated.' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Stroke of Luck', description: 'If your attack misses, you can turn it into a hit. Or if you fail an ability check, treat the d20 roll as a 20. 1 use per short or long rest.' },
    ],
  },

  sorcerer: {
    hitDie: 6,
    primaryAbility: 'Charisma',
    savingThrows: ['Constitution', 'Charisma'],
    armorTraining: 'None',
    weaponTraining: 'Daggers, darts, slings, quarterstaffs, light crossbows',
    skillChoices: ['Arcana', 'Deception', 'Insight', 'Intimidation', 'Persuasion', 'Religion'],
    numSkillChoices: 2,
    cantripsKnown: 4,
    cantripsAtLevel: [4, 10],
    spellsKnownAtL1: 2,
    spellsKnownTable: [2,3,4,5,6,7,8,9,10,11,12,12,13,13,14,14,15,15,15,15],
    metamagicAtLevel:  [0,0,2,2,2,2,2,2,2,3,3,3,3,3,3,3,4,4,4,4],
    subclasses: [
      { slug: 'draconic', name: 'Draconic Bloodline', level: 1, description: 'Draconic Resilience: +1 HP/level, AC 13+DEX when unarmored. Elemental Affinity (L6): +CHA to damage of spells matching ancestry; resistance to that type. Dragon Wings (L14). Draconic Presence (L18).', features: [
        { level: 1, name: 'Dragon Ancestor', description: 'Choose a dragon type (Black, Blue, Brass, Bronze, Copper, Gold, Green, Red, Silver, White); its damage type is used by later features. You speak, read, and write Draconic, and when you make a Charisma check to interact with dragons, your proficiency bonus is doubled if it applies.' },
        { level: 1, name: 'Draconic Resilience', description: 'Your HP maximum increases by 1 per Sorcerer level. When not wearing armor, your AC = 13 + DEX modifier.' },
        { level: 6, name: 'Elemental Affinity', description: 'When you cast a spell dealing the damage type of your ancestry, add CHA modifier to one damage roll. Spend 1 sorcery point to gain resistance to that damage type for 1 hour.' },
        { level: 14, name: 'Dragon Wings', description: 'As a bonus action, sprout dragon wings from your back: a flying speed equal to your current speed until you dismiss them as a bonus action. Not while you wear armor unless it is made to fit them.' },
        { level: 18, name: 'Draconic Presence', description: 'As an action, spend 5 sorcery points to exude an aura of awe or fear (your choice) to 60 ft for 1 minute or until you lose concentration (as if concentrating on a spell). Each hostile creature that starts its turn in it makes a WIS save against your spell save DC or is charmed (awe) or frightened (fear) until the aura ends; one that succeeds is immune to your aura for 24 hours.' },
      ] },
      { slug: 'wild-magic', name: 'Wild Magic Surge', level: 1, description: 'Wild Magic Surge: DM can have you roll on the Wild Magic table after casting L1+ spell. Tides of Chaos: advantage on any roll 1/LR; DM can then force surge. Bend Luck (L6), Controlled Chaos (L14), Spell Bombardment (L18).', features: [
        { level: 1, name: 'Wild Magic Surge', description: 'After casting a 1st-level or higher spell, the DM can have you roll a d20. On a 1, roll on the Wild Magic Surge table. Results include beneficial and harmful effects (fireballs, random teleport, healing, etc.).' },
        { level: 1, name: 'Tides of Chaos', description: 'Gain advantage on one attack roll, ability check, or saving throw. 1 use per long rest. Before then, the DM can have you roll on the Wild Magic Surge table right after you cast a sorcerer spell of 1st level or higher; you then regain the use.' },
        { level: 6, name: 'Bend Luck', description: 'Spend 2 sorcery points as a reaction: add or subtract 1d4 from any creature\'s attack roll, ability check, or saving throw that you can see.' },
        { level: 14, name: 'Controlled Chaos', description: 'When you roll on the Wild Magic Surge table, roll twice and use either result.' },
        { level: 18, name: 'Spell Bombardment', description: 'Once per turn when you roll damage for a spell and any die shows the highest possible result, choose one of those dice, roll it again, and add it to the damage.' },
      ] },
      { slug: 'divine-soul', name: 'Divine Soul', level: 1, extraSpellLists: ['cleric'], description: 'Divine Magic: learn sorcerer spells from the cleric list too, and an affinity spell. Favored by the Gods: add 2d4 to a failed save or missed attack.', features: [
        { level: 1, name: 'Divine Magic', description: 'When you learn or replace a sorcerer cantrip or spell, you can choose it from the cleric spell list as well as the sorcerer list; it becomes a sorcerer spell for you. Choose an affinity for your divine power, which teaches you a spell that doesn\'t count against your spells known: Good, Cure Wounds; Evil, Inflict Wounds; Law, Bless; Chaos, Bane; Neutrality, Protection from Evil and Good.' },
        { level: 1, name: 'Favored by the Gods', description: 'If you fail a saving throw or miss with an attack roll, you can roll 2d4 and add it to the total, possibly changing the outcome. Once per short or long rest.' },
        { level: 6, name: 'Empowered Healing', description: 'When you or an ally within 5 feet rolls dice for the hit points a spell restores, you can spend 1 sorcery point to reroll any number of those dice once, if you aren\'t incapacitated. Once per turn.' },
        { level: 14, name: 'Otherworldly Wings', description: 'As a bonus action, manifest spectral wings: a flying speed of 30 feet until you\'re incapacitated, die, or dismiss them as a bonus action. Eagle wings for good or law, bat wings for evil or chaos, dragonfly wings for neutrality.' },
        { level: 18, name: 'Unearthly Recovery', description: 'As a bonus action when you have fewer than half your hit points, regain hit points equal to half your hit point maximum. Once per long rest.' },
      ] },
      { slug: 'shadow', name: 'Shadow Magic', level: 1, description: 'Superior Darkvision (120 ft). Eyes of the Dark: Darkness for 2 sorcery points, and you see through it. Strength of the Grave (L1): when damage drops you to 0 HP, a CHA save (DC 5 + the damage) leaves you at 1 HP instead. Hound of Ill Omen (L6).', features: [
        { level: 1, name: 'Eyes of the Dark', description: 'You have darkvision out to 120 ft. At 3rd level you learn Darkness (not counted against your spells known) and can cast it by spending 2 sorcery points or a spell slot; cast with sorcery points, you can see through its darkness.' },
        { level: 1, name: 'Strength of the Grave', description: 'When damage reduces you to 0 HP, you can make a CHA saving throw (DC 5 + the damage taken); on a success you drop to 1 HP instead. Not if the damage is radiant or from a critical hit. After a success, you can\'t use it again until you finish a long rest.' },
        { level: 6, name: 'Hound of Ill Omen', description: 'As a bonus action, spend 3 sorcery points to summon a hound to hunt one creature you can see within 120 ft. It uses the dire wolf\'s statistics but is Medium and a monstrosity, appears within 30 ft of the target, and gains temporary hit points equal to half your sorcerer level. It can only move toward and attack its target, moving through creatures and objects as difficult terrain. While it is within 5 ft of the target, the target has disadvantage on saves against your spells. It lasts 5 minutes, until it or its target drops to 0 HP, or until you dismiss it as an action.' },
        { level: 14, name: 'Shadow Walk', description: 'In dim light or darkness, bonus action to teleport up to 120ft to another dim or dark unoccupied space you can see.' },
        { level: 18, name: 'Umbral Form', description: 'Spend 6 sorcery points: transform for 1 minute. Gain resistance to all damage except force and radiant; move through other creatures and objects as difficult terrain (take 5 force damage if you end your turn inside a solid object).' },
      ] },
      { slug: 'storm', name: 'Storm Sorcery', level: 1, description: 'Tempestuous Magic (L1): bonus action fly 10ft when you cast L1+ spell. Heart of the Storm (L6): resistance to lightning/thunder; creatures within 10ft take damage when you cast those spells. Storm Guide (L6). Storm\'s Fury (L14).', features: [
        { level: 1, name: 'Wind Speaker', description: 'Learn the Primordial language and its dialects (Aquan, Auran, Ignan, Terran).' },
        { level: 1, name: 'Tempestuous Magic', description: 'Immediately before or after casting a 1st-level or higher spell, use a bonus action to fly 10ft without provoking opportunity attacks.' },
        { level: 6, name: 'Heart of the Storm', description: 'Gain resistance to lightning and thunder damage. When you cast a 1st-level or higher spell that deals lightning or thunder damage, deal lightning or thunder damage (your choice) to creatures within 10ft equal to half your Sorcerer level.' },
        { level: 6, name: 'Storm Guide', description: 'Stop rain within 20ft of you as an action (until you stop). As a bonus action, choose the direction of wind in a 100ft radius around you (until your next turn).' },
        { level: 14, name: "Storm's Fury", description: 'Reaction: when hit with a melee attack, deal lightning damage equal to your Sorcerer level to the attacker. The attacker must also succeed on a STR save (your spell save DC) or be pushed up to 20ft away.' },
        { level: 18, name: 'Wind Soul', description: 'You gain immunity to lightning and thunder damage and a magical flying speed of 60 ft. As an action, you can reduce your flying speed to 30 ft for 1 hour and choose up to 3 + your CHA modifier creatures within 30 ft: they gain a 30 ft flying speed for 1 hour. Once per short or long rest.' },
      ] },
      { slug: 'aberrant-mind', name: 'Aberrant Mind', level: 1, grantedSpells: [
        gs(1,0,'Mind Sliver'), gs(1,1,'Arms of Hadar'), gs(1,1,'Dissonant Whispers'), gs(3,2,'Calm Emotions'), gs(3,2,'Detect Thoughts'),
        gs(5,3,'Hunger of Hadar'), gs(5,3,'Sending'), gs(7,4,'Evard\'s Black Tentacles'), gs(7,4,'Summon Aberration'),
        gs(9,5,'Rary\'s Telepathic Bond'), gs(9,5,'Telekinesis'),
      ], description: 'Psionic Spells (extra spells known, swappable). Telepathic Speech (L1): telepathy with a creature you can see within 30 ft. Psionic Sorcery (L6): cast your psionic spells with sorcery points and no components. Psychic Defenses (L6).', features: [
        { level: 1, name: 'Psionic Spells', description: 'Always have the Mind Sliver cantrip and these spells known (they don\'t count against spells known): Arms of Hadar, Dissonant Whispers (L1); Calm Emotions, Detect Thoughts (L3); Hunger of Hadar, Sending (L5); Evard\'s Black Tentacles, Summon Aberration (L7); Rary\'s Telepathic Bond, Telekinesis (L9). Whenever you gain a sorcerer level, you can replace one with a divination or enchantment spell of the same level from the sorcerer, warlock, or wizard list.' },
        { level: 1, name: 'Telepathic Speech', description: 'Bonus action: choose one creature you can see within 30 ft. You and it can speak telepathically while within a number of miles equal to your CHA modifier (minimum 1), for a number of minutes equal to your sorcerer level (you must share a language to understand each other). It ends early if you use this on another creature.' },
        { level: 6, name: 'Psionic Sorcery', description: 'When you cast a spell of 1st level or higher from your Psionic Spells, you can spend sorcery points equal to its level instead of a spell slot; cast this way, it needs no verbal or somatic components, and no material components unless they are consumed or have a cost.' },
        { level: 6, name: 'Psychic Defenses', description: 'Gain resistance to psychic damage. Advantage on saves against being charmed or frightened.' },
        { level: 14, name: 'Revelation in Flesh', description: 'Bonus action: spend 1 or more sorcery points for 10 minutes, gaining one benefit per point: see any invisible creature within 60 ft that isn\'t behind total cover; a flying speed equal to your walking speed, and you can hover; a swimming speed equal to twice your walking speed, and you can breathe underwater; or you can move through spaces 1 inch wide and spend 5 ft of movement to escape nonmagical restraints or a grapple.' },
        { level: 18, name: 'Warping Implosion', description: 'As an action, teleport to an unoccupied space you can see within 120 ft. Each creature within 30 ft of the space you left makes a STR save against your spell save DC: on a failure it takes 3d10 force damage and is pulled toward that space, on a success half damage. Once per long rest, or again by spending 5 sorcery points.' },
      ] },
      { slug: 'clockwork-soul', name: 'Clockwork Soul', level: 1, grantedSpells: [
        gs(1,1,'Alarm'), gs(1,1,'Protection from Evil and Good'), gs(3,2,'Aid'), gs(3,2,'Lesser Restoration'),
        gs(5,3,'Dispel Magic'), gs(5,3,'Protection from Energy'), gs(7,4,'Freedom of Movement'), gs(7,4,'Summon Construct'),
        gs(9,5,'Greater Restoration'), gs(9,5,'Wall of Force'),
      ], description: 'Clockwork Magic (extra spells, swappable). Restore Balance (L1): cancel advantage or disadvantage on a roll near you (PB/LR). Bastion of Law (L6): spend sorcery points to create damage-absorbing ward. Trance of Order (L14).', features: [
        { level: 1, name: 'Clockwork Magic', description: 'Always have these spells known (they don\'t count against spells known): Alarm, Protection from Evil and Good (L1); Aid, Lesser Restoration (L3); Dispel Magic, Protection from Energy (L5); Freedom of Movement, Summon Construct (L7); Greater Restoration, Wall of Force (L9). Whenever you gain a sorcerer level, you can replace one with an abjuration or transmutation spell of the same level from the sorcerer, warlock, or wizard list.' },
        { level: 1, name: 'Restore Balance', description: 'Reaction: when a creature you can see within 60ft is about to roll with advantage or disadvantage, cancel that advantage or disadvantage. PB uses per long rest.' },
        { level: 6, name: 'Bastion of Law', description: 'As an action, spend 1 to 5 sorcery points to ward yourself or another creature you can see within 30 ft with that many d8s. When the warded creature takes damage, it can expend any number of those dice, rolling them and reducing the damage by the total. The ward lasts until you finish a long rest or use this again.' },
        { level: 14, name: 'Trance of Order', description: 'Bonus action, for 1 minute: attack rolls against you can\'t benefit from advantage, and whenever you make an attack roll, ability check, or saving throw, you can treat a d20 roll of 9 or lower as a 10. Once per long rest, or again by spending 5 sorcery points.' },
        { level: 18, name: 'Clockwork Cavalcade', description: 'As an action, summon spirits of order in a 30 ft cube originating from you: they restore up to 100 hit points, divided as you choose among creatures of your choice in it; repair every damaged object entirely within it; and end every spell of 6th level or lower on creatures and objects of your choice in it. Once per long rest, or again by spending 7 sorcery points.' },
      ] },
      { slug: 'lunar-sorcery', name: 'Lunar Sorcery', level: 1, grantedSpells: [
        gs(1,0,'Sacred Flame'), gs(1,1,'Shield'), gs(1,1,'Ray of Sickness'), gs(1,1,'Color Spray'),
        gs(3,2,'Lesser Restoration'), gs(3,2,'Blindness/Deafness'), gs(3,2,'Alter Self'),
        gs(5,3,'Dispel Magic'), gs(5,3,'Vampiric Touch'), gs(5,3,'Phantom Steed'),
        gs(7,4,'Death Ward'), gs(7,4,'Confusion'), gs(7,4,'Hallucinatory Terrain'),
        gs(9,5,"Rary's Telepathic Bond"), gs(9,5,'Hold Monster'), gs(9,5,'Mislead'),
      ], description: 'Dragonlance: Shadow of the Dragon Queen. Lunar Embodiment: the Full, New and Crescent Moon spells, and after each long rest a phase whose 1st-level spell you can cast free. Moon Fire (Sacred Flame on two targets), Lunar Boons, Waxing and Waning, Lunar Empowerment, Lunar Phenomenon.', features: [
        { level: 1, name: 'Lunar Embodiment', description: "You learn the Lunar Spells (Full Moon, New Moon and Crescent Moon) at the levels shown; they don't count against your spells known. After a long rest choose a phase; you can cast that phase's 1st-level spell once without a slot (one per phase from 6th level)." },
        { level: 1, name: 'Moon Fire', description: "You learn Sacred Flame (not counted against your cantrips). It can target one creature, or two within 5 ft of each other." },
        { level: 6, name: 'Lunar Boons', description: 'When you use Metamagic on a spell of your phase\'s schools (Full: Abjuration and Divination; New: Enchantment and Necromancy; Crescent: Illusion and Transmutation), it costs 1 sorcery point less. PB times per long rest.' },
        { level: 6, name: 'Waxing and Waning', description: 'Bonus action, 1 sorcery point: change your phase. You can cast one 1st-level lunar spell of each phase once without a slot, while in that phase.' },
        { level: 14, name: 'Lunar Empowerment', description: "Your phase's benefit: Full Moon, shed bright light 10 ft and you and chosen creatures have advantage on Investigation and Perception in it; New Moon, advantage on Stealth and attacks against you have disadvantage while you're in darkness; Crescent Moon, resistance to necrotic and radiant damage." },
        { level: 18, name: 'Lunar Phenomenon', description: "Bonus action (or as you change phase): Full Moon, creatures of your choice within 30 ft make a CON save or are blinded, and one regains 3d8 HP; New Moon, creatures within 30 ft make a DEX save or take 3d10 necrotic and speed 0, and you turn invisible; Crescent Moon, teleport 60 ft with a willing creature and gain resistance to all damage until your next turn. Once per long rest, or 5 sorcery points." },
      ] },
    ],
    features: [
      { level: 1, name: 'Spellcasting (CHA)', description: 'Cast Sorcerer spells using CHA. Know a fixed number of spells; swap one when you level up. Spells Known: 2 (L1) scaling to 15 (L15+).' },
      { level: 1, name: 'Sorcerous Origin', description: 'Choose your Sorcerer subclass at level 1.' },
      { level: 2, name: 'Font of Magic', description: 'Sorcery Points = Sorcerer level (2 at L2 → 20 at L20). Flexible Casting: convert slots to points (slot level in points) or points to slots (1st: 2pts, 2nd: 3pts, 3rd: 5pts, 4th: 6pts, 5th: 7pts). Recharges on long rest.' },
      { level: 3, name: 'Metamagic', description: 'Choose 2 Metamagic options (3 at L10, 4 at L17). Options: Careful (allies pass saves), Distant (double range), Empowered (reroll damage dice), Extended (double duration), Heightened (disadv on save), Quickened (cast with bonus action), Subtle (no verbal/somatic), Twinned (target second creature).' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 6, name: 'Subclass Feature', description: 'Your Sorcerous Origin grants an additional feature.' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 10, name: 'Metamagic', description: 'Learn a third Metamagic option.' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 14, name: 'Subclass Feature', description: 'Your Sorcerous Origin grants an additional feature.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 17, name: 'Metamagic', description: 'Learn a fourth Metamagic option.' },
      { level: 18, name: 'Subclass Feature', description: 'Your Sorcerous Origin grants an additional feature.' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Sorcerous Restoration', description: 'Regain 4 expended Sorcery Points when you finish a short rest.' },
    ],
  },

  warlock: {
    hitDie: 8,
    primaryAbility: 'Charisma',
    savingThrows: ['Wisdom', 'Charisma'],
    armorTraining: 'Light armor',
    weaponTraining: 'Simple weapons',
    skillChoices: ['Arcana', 'Deception', 'History', 'Intimidation', 'Investigation', 'Nature', 'Religion'],
    numSkillChoices: 2,
    cantripsKnown: 2,
    cantripsAtLevel: [4, 10],
    spellsKnownAtL1: 2,
    spellsKnownTable: [2,3,4,5,6,7,8,9,10,10,11,11,12,12,13,13,14,14,15,15],
    invocationsAtLevel: [0,2,2,2,3,3,4,4,5,5,5,6,6,6,7,7,7,8,8,8],
    pactMagic: true,
    subclasses: [
      { slug: 'archfey', name: 'The Archfey', level: 1, expandedSpells: ['faerie-fire', 'sleep', 'calm-emotions', 'phantasmal-force', 'blink', 'plant-growth', 'dominate-beast', 'greater-invisibility', 'dominate-person', 'seeming'], description: 'Fey Presence (Channel Divinity-like: charm or frighten in 10ft cube, WIS save). Misty Escape (L6): reaction to go invisible + Misty Step when hit. Beguiling Defenses (L10): immune to charm, redirect to attacker.', features: [
        { level: 1, name: 'Fey Presence', description: 'Action: 10ft cube aura; each creature in the area must succeed on a WIS save (spell save DC) or be charmed or frightened (your choice) until end of your next turn. 1 use per short rest.' },
        { level: 6, name: 'Misty Escape', description: 'Reaction: when you take damage, become invisible and teleport up to 60ft (as Misty Step). Invisible until start of your next turn or until you attack/cast a spell. 1 use per short rest.' },
        { level: 10, name: 'Beguiling Defenses', description: 'Immune to being charmed. When a creature tries to charm you, use your reaction to turn the charm back on it (WIS save or charmed by you for 1 minute or until it takes damage).' },
        { level: 14, name: 'Dark Delirium', description: 'As an action, choose a creature you can see within 60 ft. It makes a WIS save against your spell save DC or is charmed or frightened by you (your choice) for 1 minute or until your concentration ends (as if concentrating on a spell), ending early if it takes damage. Until then it believes it is lost in a misty realm of your choosing, and can see and hear only itself, you, and the illusion. Once per short or long rest.' },
      ] },
      { slug: 'fiend', name: 'The Fiend', level: 1, expandedSpells: ['burning-hands', 'command', 'blindness-deafness', 'scorching-ray', 'fireball', 'stinking-cloud', 'fire-shield', 'wall-of-fire', 'flame-strike', 'hallow'], description: "Dark One's Blessing: gain temp HP = CHA mod + Warlock level on kills. Dark One's Own Luck (L6): add d10 to ability check or save 1/SR. Fiendish Resilience (L10): resistance to one damage type.", features: [
        { level: 1, name: "Dark One's Blessing", description: 'When you reduce a hostile creature to 0 HP, gain temp HP = CHA modifier + Warlock level.' },
        { level: 6, name: "Dark One's Own Luck", description: 'When you make an ability check or saving throw, add 1d10 to the roll (after seeing the d20, before learning the result). 1 use per short rest.' },
        { level: 10, name: 'Fiendish Resilience', description: 'After a short or long rest, choose one damage type. Gain resistance to that damage until you choose a different type. Damage from magical weapons or silver weapons ignores this resistance.' },
        { level: 14, name: 'Hurl Through Hell', description: 'When you hit a creature with an attack, you can send it hurtling through the lower planes. It disappears and returns at the end of your next turn to the space it left (or the nearest unoccupied one). If it isn\'t a fiend, it takes 10d10 psychic damage from the experience. Once per long rest.' },
      ] },
      { slug: 'great-old-one', name: 'The Great Old One', level: 1, expandedSpells: ['dissonant-whispers', 'tashas-hideous-laughter', 'detect-thoughts', 'phantasmal-force', 'clairvoyance', 'sending', 'dominate-beast', 'evards-black-tentacles', 'dominate-person', 'telekinesis'], description: 'Awakened Mind: telepathy within 30ft. Entropic Ward (L6): reaction to impose disadvantage on attack vs you; advantage on next attack if miss. Thought Shield (L10): psychic resistance.', features: [
        { level: 1, name: 'Awakened Mind', description: 'You can speak telepathically to any creature you can see within 30 ft. You needn\'t share a language, but it must understand at least one language.' },
        { level: 6, name: 'Entropic Ward', description: 'Reaction: when a creature makes an attack roll against you, impose disadvantage on the roll. If the attack misses, your next attack roll against that creature has advantage if you make it before the end of your next turn. Once per short or long rest.' },
        { level: 10, name: 'Thought Shield', description: 'Your thoughts cannot be read by telepathy or magic. Gain resistance to psychic damage. When you take psychic damage, the attacker takes the same amount.' },
        { level: 14, name: 'Create Thrall', description: 'As an action, touch an incapacitated humanoid: it is charmed by you until Remove Curse is cast on it, the charmed condition is removed from it, or you use this feature again. You can communicate with it telepathically while you are both on the same plane of existence.' },
      ] },
      { slug: 'celestial', name: 'The Celestial', level: 1, expandedSpells: ['cure-wounds', 'guiding-bolt', 'flaming-sphere', 'lesser-restoration', 'daylight', 'revivify', 'guardian-of-faith', 'wall-of-fire', 'flame-strike', 'greater-restoration'], grantedSpells: [gs(1,0,'Light'), gs(1,0,'Sacred Flame')], description: 'Expanded Spell List (healing/radiant spells). Bonus Cantrips: Light and Sacred Flame. Healing Light: pool of d6s (1+Warlock level) to heal (bonus action). Radiant Soul (L6): +CHA to fire/radiant damage.', features: [
        { level: 1, name: 'Bonus Cantrips', description: 'Learn Light and Sacred Flame. They count as Warlock cantrips and don\'t count against your cantrips known.' },
        { level: 1, name: 'Healing Light', description: 'Pool of d6s = 1 + Warlock level, regained on a long rest. Bonus action: heal one creature you can see within 60 ft by spending dice from the pool, up to your CHA modifier (minimum one) at a time; it regains hit points equal to the total rolled.' },
        { level: 6, name: 'Radiant Soul', description: 'Resistance to radiant damage. When you cast a spell dealing fire or radiant damage, add CHA modifier to one damage roll.' },
        { level: 10, name: 'Celestial Resilience', description: 'Gain temp HP equal to Warlock level + CHA modifier whenever you finish a short or long rest. 5 creatures of your choice also gain temp HP equal to half your Warlock level + CHA modifier.' },
        { level: 14, name: 'Searing Vengeance', description: 'When you have to make a death saving throw at the start of your turn, you can instead spring back to your feet: you regain hit points equal to half your hit point maximum and can stand up. Each creature of your choice within 30 ft takes 2d8 + your CHA modifier radiant damage and is blinded until the end of the current turn. Once per long rest.' },
      ] },
      { slug: 'hexblade', name: 'The Hexblade', level: 1, expandedSpells: ['shield', 'wrathful-smite', 'blur', 'branding-smite', 'blink', 'elemental-weapon', 'phantasmal-killer', 'staggering-smite', 'banishing-smite', 'cone-of-cold'], description: "Hexblade's Curse (bonus action: curse target; crit on 19-20 vs them, +PB to damage, regain HP = Warlock level + CHA on kill, 1/SR). Hex Warrior: CHA for weapon attacks with one weapon. Accursed Specter (L6).", features: [
        { level: 1, name: "Hexblade's Curse", description: 'Bonus action: curse a creature you can see within 30ft (1/SR). While cursed: +PB to damage vs it; crit on 19-20 vs it; if it dies while cursed, regain HP = Warlock level + CHA modifier. Curse lasts 1 min or until you die.' },
        { level: 1, name: 'Hex Warrior', description: 'Gain proficiency with medium armor, shields, and martial weapons. Whenever you finish a long rest, touch one weapon you are proficient with that lacks the two-handed property: until your next long rest you can use CHA instead of STR or DEX for its attack and damage rolls. With Pact of the Blade, this also works for every pact weapon you conjure, whatever its type.' },
        { level: 6, name: 'Accursed Specter', description: 'When you slay a humanoid, you can make its spirit rise as a specter in an unoccupied space within 5 ft of its corpse. It gains temporary hit points equal to half your warlock level, adds your CHA modifier (minimum +0) to its attack rolls, and obeys your verbal commands, acting on its own initiative. It stays until the end of your next long rest. Once per long rest.' },
        { level: 10, name: 'Armor of Hexes', description: 'If the target of your Hexblade\'s Curse hits you with an attack roll, you can use your reaction to roll a d6. On a 4 or higher, the attack misses you, whatever its roll.' },
        { level: 14, name: 'Master of Hexes', description: 'When the creature cursed by your Hexblade\'s Curse dies, you can apply the curse to a different creature you can see within 30 ft, if you aren\'t incapacitated. You don\'t regain hit points from the first creature\'s death when you do.' },
      ] },
      { slug: 'genie', name: 'The Genie', level: 1, expandedSpells: ['detect-evil-and-good', 'phantasmal-force', 'create-food-and-water', 'phantasmal-killer', 'creation', 'wish'], description: 'Choose genie type (Dao/Djinni/Efreeti/Marid). Genie\'s Vessel: a focus you can retreat into (Bottled Respite), and extra damage of your genie\'s type (Genie\'s Wrath). Elemental Gift (L6): resistance + fly speed. Sanctuary Vessel (L10): others come in and rest with you.', features: [
        { level: 1, name: 'Genie\'s Vessel', description: 'Your patron gives you a Tiny magic vessel (a lamp, ring, urn or the like): a spellcasting focus for you, with AC equal to your spell save DC, hit points equal to your warlock level + PB, and immunity to poison and psychic damage. If it is lost or destroyed, a 1-hour ceremony makes a new one. Bottled Respite: as an action, vanish into the vessel, a 20 ft radius cylinder 20 ft high inside; you can stay up to twice your proficiency bonus hours and leave as a bonus action. Once per long rest. Genie\'s Wrath: once on each of your turns when you hit with an attack roll, deal extra damage equal to your proficiency bonus of your genie\'s type (Dao bludgeoning, Djinni thunder, Efreeti fire, Marid cold).' },
        { level: 6, name: 'Elemental Gift', description: 'Resistance to a damage type based on genie type (Dao: bludgeoning, Djinni: thunder, Efreeti: fire, Marid: cold). As a bonus action, fly speed 30ft for 10 minutes. Uses = PB per long rest.' },
        { level: 10, name: 'Sanctuary Vessel', description: 'When you enter your vessel with Bottled Respite, up to five willing creatures within 30 ft can come with you, and as a bonus action you can eject any of them. Anyone who stays inside for 10 minutes gains the benefit of a short rest, and adds your proficiency bonus to hit points regained by spending Hit Dice there.' },
        { level: 14, name: 'Limited Wish', description: 'As an action, ask your patron for the effect of one spell of 6th level or lower with a casting time of 1 action, from any class\'s spell list. You needn\'t meet its requirements, costly components included; the spell simply takes effect. Then 1d4 long rests until you can use this again.' },
      ] },
      { slug: 'fathomless', name: 'The Fathomless', level: 1, expandedSpells: ['create-or-destroy-water', 'thunderwave', 'gust-of-wind', 'silence', 'lightning-bolt', 'sleet-storm', 'control-water', 'summon-elemental', 'bigbys-hand', 'cone-of-cold'], description: 'Tentacle of the Deeps (bonus action, L1): a spectral tentacle that strikes for cold damage and slows. Gift of the Sea: swim speed + breathing water. Oceanic Soul (L6): cold resistance + underwater communication.', features: [
        { level: 1, name: 'Tentacle of the Deeps', description: 'Bonus action: create a 10 ft spectral tentacle at a point you can see within 60 ft, for 1 minute or until you create another. When it appears, you can make a melee spell attack against a creature within 10 ft of it: on a hit, 1d8 cold damage (2d8 at L10) and its speed drops by 10 ft until the start of your next turn. As a bonus action on later turns, you can move the tentacle up to 30 ft and repeat the attack. Uses = PB per long rest.' },
        { level: 1, name: 'Gift of the Sea', description: 'Gain a swim speed of 40ft and the ability to breathe underwater.' },
        { level: 6, name: 'Oceanic Soul', description: 'Resistance to cold damage. When fully submerged, any creature also fully submerged can understand your speech and you can understand theirs.' },
        { level: 6, name: 'Guardian Coil', description: 'When you or a creature within 10ft of your Tentacle of the Deeps takes damage, use your reaction to have the tentacle reduce that damage by 1d8 (2d8 at L10).' },
        { level: 10, name: 'Grasping Tentacles', description: 'You learn Evard\'s Black Tentacles (not counted against your spells known) and can cast it once per long rest without a spell slot. Whenever you cast it, you gain temporary hit points equal to your warlock level, and damage can\'t break your concentration on it.' },
        { level: 14, name: 'Fathomless Plunge', description: 'Action: you and up to five willing creatures you can see within 30 ft teleport up to 1 mile to a body of water you have seen (pond-sized or larger), each to an unoccupied space within 30 ft of the others. Once per short or long rest.' },
      ] },
      { slug: 'undead', name: 'The Undead', level: 1, expandedSpells: ['bane', 'false-life', 'blindness-deafness', 'phantasmal-force', 'phantom-steed', 'speak-with-dead', 'death-ward', 'greater-invisibility', 'antilife-shell', 'cloudkill'], description: "Van Richten's Guide to Ravenloft. Form of Dread (temp HP, frighten on a hit, immune to frightened), Grave Touched necrotic damage, Necrotic Husk, Spirit Projection.", features: [
        { level: 1, name: 'Form of Dread', description: 'Bonus action, for 1 minute: gain 1d10 + warlock level temporary hit points; once on each of your turns when you hit, the target makes a WIS save or is frightened of you until the end of your next turn; you are immune to being frightened. PB uses per long rest.' },
        { level: 6, name: 'Grave Touched', description: "You don't need to eat, drink or breathe. Once per turn when you hit, you can make the damage necrotic; in your Form of Dread, roll one extra damage die." },
        { level: 10, name: 'Necrotic Husk', description: 'Resistance to necrotic damage (immunity in your Form of Dread). When reduced to 0 hit points, use your reaction to drop to 1 instead; creatures of your choice within 30 ft take 2d10 + warlock level necrotic damage and you gain a level of exhaustion. Then not again until you finish 1d4 long rests.' },
        { level: 14, name: 'Spirit Projection', description: 'Action: project your spirit for up to 1 hour (concentration), your body unconscious. While projecting, your spirit has resistance to bludgeoning, piercing and slashing, can fly and move through creatures and objects, and your necromancy and conjuration spells need no components.' },
      ] },
      { slug: 'undying', name: 'The Undying', level: 1, expandedSpells: ['false-life', 'ray-of-sickness', 'blindness-deafness', 'silence', 'feign-death', 'speak-with-dead', 'aura-of-life', 'death-ward', 'contagion', 'legend-lore'], grantedSpells: [gs(1,0,'Spare the Dying')], description: "Sword Coast Adventurer's Guide. Among the Dead (Spare the Dying, undead hesitate to harm you), Defy Death, Undying Nature, Indestructible Life.", features: [
        { level: 1, name: 'Among the Dead', description: 'You learn Spare the Dying (a warlock cantrip for you) and have advantage on saves against disease. An undead that targets you directly with an attack or harmful spell makes a WIS save against your spell save DC or must choose a new target; on a success it is immune for 24 hours.' },
        { level: 6, name: 'Defy Death', description: 'When you succeed on a death saving throw or stabilize a creature with Spare the Dying, regain 1d8 + your CON modifier hit points (minimum 1). Once per long rest.' },
        { level: 10, name: 'Undying Nature', description: "You can hold your breath indefinitely and don't need food, water or sleep (you still rest). You age a year for every 10 and can't be magically aged." },
        { level: 14, name: 'Indestructible Life', description: 'Bonus action: regain 1d8 + warlock level hit points, reattaching a severed body part you hold in place. Once per short or long rest.' },
      ] },
    ],
    features: [
      { level: 1, name: 'Otherworldly Patron', description: 'Choose your Warlock subclass at level 1. You gain expanded spell list and unique features from your patron.' },
      { level: 1, name: 'Pact Magic', description: 'Warlock spell slots recharge on SHORT rest. Slots: 1×L1 (L1), 2×L1 (L2), 2×L2 (L3), 2×L3 (L5), 2×L4 (L7), 2×L5 (L9), 3×L5 (L11), 4×L5 (L17). All slots are the same level, scaling with you.' },
      { level: 2, name: 'Eldritch Invocations', description: 'Choose 2 invocations (more as you level). Key options: Agonizing Blast (+CHA to Eldritch Blast), Devil\'s Sight (see in magical darkness), Eldritch Spear (EB range 300ft), Book of Ancient Secrets, One with Shadows, Repelling Blast, etc.' },
      { level: 3, name: 'Pact Boon', description: 'Choose: Pact of the Blade (create a pact weapon as an action, which you are proficient with and which counts as magical, or bond a magic weapon to you), Pact of the Chain (Find Familiar as a ritual, with the imp, pseudodragon, quasit, or sprite forms; it can attack with its reaction when you give up one of your attacks), Pact of the Tome (Book of Shadows: 3 cantrips from any class\'s list), or Pact of the Talisman (an amulet that adds a d4 to a failed ability check, PB uses per long rest).' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 5, name: 'Eldritch Blast', description: 'Eldritch Blast now fires 2 beams (each 1d10 force). 3 beams at L11, 4 beams at L17.' },
      { level: 5, name: 'Eldritch Invocation', description: 'Learn an additional Eldritch Invocation.' },
      { level: 6, name: 'Subclass Feature', description: 'Your Otherworldly Patron grants an additional feature.' },
      { level: 7, name: 'Eldritch Invocation', description: 'Learn an additional Eldritch Invocation.' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 9, name: 'Eldritch Invocation', description: 'Learn an additional Eldritch Invocation.' },
      { level: 10, name: 'Subclass Feature', description: 'Your Otherworldly Patron grants an additional feature.' },
      { level: 11, name: 'Mystic Arcanum', description: 'Choose one 6th-level spell from the Warlock list as your Mystic Arcanum. Cast it once without a spell slot per long rest.' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 12, name: 'Eldritch Invocation', description: 'Learn an additional Eldritch Invocation.' },
      { level: 13, name: 'Mystic Arcanum', description: 'Choose one 7th-level spell. Cast it once per long rest.' },
      { level: 14, name: 'Subclass Feature', description: 'Your Otherworldly Patron grants an additional feature.' },
      { level: 15, name: 'Mystic Arcanum', description: 'Choose one 8th-level spell. Cast it once per long rest.' },
      { level: 15, name: 'Eldritch Invocation', description: 'Learn an additional Eldritch Invocation.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 17, name: 'Mystic Arcanum', description: 'Choose one 9th-level spell. Cast it once per long rest.' },
      { level: 18, name: 'Eldritch Invocation', description: 'Learn an additional Eldritch Invocation.' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Eldritch Master', description: 'Spend 1 minute in earnest entreaty to your patron to regain all expended Pact Magic spell slots. 1 use per long rest.' },
    ],
  },

  wizard: {
    hitDie: 6,
    primaryAbility: 'Intelligence',
    savingThrows: ['Intelligence', 'Wisdom'],
    armorTraining: 'None',
    weaponTraining: 'Daggers, darts, slings, quarterstaffs, light crossbows',
    skillChoices: ['Arcana', 'History', 'Insight', 'Investigation', 'Medicine', 'Religion'],
    numSkillChoices: 2,
    cantripsKnown: 3,
    cantripsAtLevel: [4, 10],
    spellsKnownAtL1: 6,
    preparedCaster: true,
    isSpellbookCaster: true,
    subclasses: [
      { slug: 'abjuration', name: 'School of Abjuration', level: 2, description: 'Abjuration Savant (copy abjuration spells at half cost). Arcane Ward (casting abjuration spells creates a HP ward = 2 × Wizard level + INT that absorbs damage). Projected Ward (L6). Improved Abjuration (L10).', features: [
        { level: 2, name: 'Abjuration Savant', description: 'Copy Abjuration spells into your spellbook at half the gold and time cost.' },
        { level: 2, name: 'Arcane Ward', description: 'When you cast an Abjuration spell of 1st level or higher, you can create a magical ward on yourself that lasts until you finish a long rest (once per long rest). Ward HP maximum = 2 × Wizard level + INT modifier. Damage to you is taken by the ward first; at 0 hit points it stays. Whenever you cast an Abjuration spell of 1st level or higher, the ward regains hit points equal to twice the spell\'s level (up to its maximum).' },
        { level: 6, name: 'Projected Ward', description: 'When a creature within 30ft takes damage, use your reaction to have your Arcane Ward absorb that damage instead.' },
        { level: 10, name: 'Improved Abjuration', description: 'Add your proficiency bonus to the ability check when casting Counterspell or Dispel Magic.' },
        { level: 14, name: 'Spell Resistance', description: 'Advantage on saving throws against spells. Resistance to damage from spells.' },
      ] },
      { slug: 'conjuration', name: 'School of Conjuration', level: 2, description: 'Conjuration Savant. Minor Conjuration (L2): conjure a 3-ft, 10lb mundane object for 1 hr. Benign Transposition (L6): teleport 30ft or swap places with a willing creature, again after a long rest or a conjuration spell. Focused Conjuration (L10). Durable Summons (L14).', features: [
        { level: 2, name: 'Conjuration Savant', description: 'Copy Conjuration spells at half cost.' },
        { level: 2, name: 'Minor Conjuration', description: 'Action: conjure an inanimate, nonmagical object you have seen, no larger than 3 ft on a side and no heavier than 10 pounds, in your hand or on the ground within 10 ft. It is visibly magical, shedding dim light out to 5 ft, and disappears after 1 hour, when you use this again, or if it takes any damage.' },
        { level: 6, name: 'Benign Transposition', description: 'Action: teleport up to 30 ft to an unoccupied space you can see, OR swap places with a willing Small or Medium creature within 30 ft. Then not again until you finish a long rest or cast a Conjuration spell of 1st level or higher.' },
        { level: 10, name: 'Focused Conjuration', description: 'While concentrating on a Conjuration spell, concentration can\'t be broken by taking damage.' },
        { level: 14, name: 'Durable Summons', description: 'Any creature you summon or create with a Conjuration spell has 30 extra temporary hit points.' },
      ] },
      { slug: 'divination', name: 'School of Divination', level: 2, description: 'Divination Savant. Portent (L2): roll 2d20 after long rest; replace any creature\'s roll with one of these until next rest. Expert Divination (L6): recover slots when casting divination spells. Third Eye (L10). Greater Portent (L14: 3 dice).', features: [
        { level: 2, name: 'Divination Savant', description: 'Copy Divination spells at half cost.' },
        { level: 2, name: 'Portent', description: 'When you finish a long rest, roll 2d20 and record the numbers. You can replace any attack roll, saving throw, or ability check made by you or a creature you can see with one of them, choosing before the roll. Each number can be used once; unused ones are lost at your next long rest.' },
        { level: 6, name: 'Expert Divination', description: 'When you cast a Divination spell of 2nd level or higher using a spell slot, regain one expended spell slot of a lower level (not 5th or higher).' },
        { level: 10, name: 'The Third Eye', description: 'Action: gain one of these until you are incapacitated or take a short or long rest: darkvision 60 ft; see into the Ethereal Plane within 60 ft; read any language; or see invisible creatures and objects within 10 ft that are within your line of sight. Then not again until you finish a short or long rest.' },
        { level: 14, name: 'Greater Portent', description: 'Roll 3d20 for Portent dice instead of 2.' },
      ] },
      { slug: 'enchantment', name: 'School of Enchantment', level: 2, description: 'Enchantment Savant. Hypnotic Gaze (L2): action to charm and incapacitate one creature within 5ft (WIS save), kept up with your action each turn. Instinctive Charm (L6). Split Enchantment (L10). Alter Memories (L14).', features: [
        { level: 2, name: 'Enchantment Savant', description: 'Copy Enchantment spells at half cost.' },
        { level: 2, name: 'Hypnotic Gaze', description: 'Action: one creature you can see within 5 ft that can see or hear you makes a WIS save against your spell save DC or is charmed by you until the end of your next turn: its speed is 0 and it is incapacitated. On later turns you can use your action to keep it up. It ends if you move more than 5 ft away, it can neither see nor hear you, or it takes damage. Once it ends, or if the creature succeeds on its first save, you can\'t use this on that creature again until you finish a long rest.' },
        { level: 6, name: 'Instinctive Charm', description: 'Reaction: when a creature you can see within 30 ft makes an attack roll against you, you can divert it if another creature is within the attack\'s range. The attacker makes a WIS save against your spell save DC; on a failure it targets the creature closest to it, other than you or itself. On a success you can\'t use this on it again until you finish a long rest. Choose before knowing whether the attack hits. Creatures that can\'t be charmed are immune.' },
        { level: 10, name: 'Split Enchantment', description: 'When you cast an Enchantment spell of 1st level or higher that targets only one creature, you can have it target a second creature.' },
        { level: 14, name: 'Alter Memories', description: 'When you cast an Enchantment spell to charm one or more creatures, you can make one of them unaware of being charmed. Once before the spell ends, you can use your action to make it forget some of the time it spent charmed: it makes an INT save against your spell save DC or loses up to 1 + your CHA modifier (minimum 1) hours of memories.' },
      ] },
      { slug: 'evocation', name: 'School of Evocation', level: 2, description: 'Evocation Savant. Sculpt Spells (L2): choose 1 + the spell\'s level creatures to auto-succeed on saves against your evocation spells; they take no damage even on success. Potent Cantrip (L6). Empowered Evocation (L10): +INT to evocation damage rolls. Overchannel (L14).', features: [
        { level: 2, name: 'Evocation Savant', description: 'Copy Evocation spells at half cost.' },
        { level: 2, name: 'Sculpt Spells', description: 'When you cast an Evocation spell, choose a number of creatures up to 1 + the spell\'s level. Those creatures automatically succeed on saves against the spell, and they take no damage even if they would normally take half.' },
        { level: 6, name: 'Potent Cantrip', description: 'When a creature succeeds on a save against your cantrip, it takes half damage from the cantrip (instead of none).' },
        { level: 10, name: 'Empowered Evocation', description: 'Add your INT modifier to one damage roll of any Wizard Evocation spell you cast.' },
        { level: 14, name: 'Overchannel', description: 'When you cast a Wizard spell of 1st through 5th level that deals damage, you can deal maximum damage with it. The first time, no adverse effect. Each use after that before a long rest, you take 2d12 necrotic damage per spell level right after casting it, 1d12 more per level each further time; it ignores resistance and immunity.' },
      ] },
      { slug: 'illusion', name: 'School of Illusion', level: 2, description: 'Illusion Savant. Improved Minor Illusion (L2): Minor Illusion creates both sound and image. Malleable Illusions (L6): change an illusion of 1 minute or longer with your action. Illusory Self (L10). Illusory Reality (L14): make part of an illusion real for 1 min.', features: [
        { level: 2, name: 'Illusion Savant', description: 'Copy Illusion spells at half cost.' },
        { level: 2, name: 'Improved Minor Illusion', description: 'Learn Minor Illusion (or, if you know it, another wizard cantrip); it doesn\'t count against your cantrips known. When you cast Minor Illusion, you can create both a sound and an image with a single casting.' },
        { level: 6, name: 'Malleable Illusions', description: 'When you cast an Illusion spell with a duration of 1 minute or longer, you can use your action to change the nature of that illusion (using the spell\'s normal parameters), provided you can see it.' },
        { level: 10, name: 'Illusory Self', description: 'Reaction: when a creature makes an attack roll against you, interpose an illusory duplicate: the attack automatically misses you. Recharges on short or long rest.' },
        { level: 14, name: 'Illusory Reality', description: 'When you cast an Illusion spell of 1st level or higher, you can choose one inanimate, nonmagical object that is part of the illusion and make it real, as a bonus action on your turn while the spell lasts. It stays real for 1 minute and can\'t deal damage or otherwise directly harm anyone.' },
      ] },
      { slug: 'necromancy', name: 'School of Necromancy', level: 2, description: 'Necromancy Savant. Grim Harvest (L2): regain HP = 2× (3× for necromancy) spell level when a spell kills a creature. Undead Thralls (L6). Inured to Undead (L10). Command Undead (L14).', features: [
        { level: 2, name: 'Necromancy Savant', description: 'Copy Necromancy spells at half cost.' },
        { level: 2, name: 'Grim Harvest', description: 'Once per turn when you kill one or more creatures with a spell of 1st level or higher, regain HP equal to twice the spell\'s level (three times for Necromancy spells). Not for killing constructs or undead.' },
        { level: 6, name: 'Undead Thralls', description: 'Add Animate Dead to your spellbook if it isn\'t there. When you cast it, you can target one additional corpse or pile of bones. Undead you create with a Necromancy spell add your Wizard level to their hit point maximum and your proficiency bonus to their weapon damage rolls.' },
        { level: 10, name: 'Inured to Undeath', description: 'Resistance to necrotic damage. Maximum HP can\'t be reduced.' },
        { level: 14, name: 'Command Undead', description: 'Action: one undead you can see within 60 ft makes a CHA save against your spell save DC. On a success, you can\'t use this on it again. On a failure, it becomes friendly to you and obeys your commands until you use this feature again. An undead with INT 8 or higher has advantage on the save; one with INT 12 or higher can repeat it at the end of every hour until it succeeds.' },
      ] },
      { slug: 'transmutation', name: 'School of Transmutation', level: 2, description: 'Transmutation Savant. Minor Alchemy (L2): turn an object of wood, stone, iron, copper, or silver into another of those for 1 hr. Transmuter\'s Stone (L6): create a stone granting a benefit (darkvision, speed, CON saves, or a resistance). Shapechanger (L10). Master Transmuter (L14).', features: [
        { level: 2, name: 'Transmutation Savant', description: 'Copy Transmutation spells at half cost.' },
        { level: 2, name: 'Minor Alchemy', description: 'Change a nonmagical object made entirely of wood, stone (not a gemstone), iron, copper, or silver into another of those materials, up to 1 cubic foot for each 10 minutes you spend. It reverts after 1 hour, or sooner if you lose your concentration (as if concentrating on a spell).' },
        { level: 6, name: "Transmuter's Stone", description: 'Spend 8 hours creating a Transmuter\'s Stone (making a new one ends the old). Whoever carries it gains a benefit of your choice: darkvision 60ft; +10ft speed while unencumbered; proficiency in CON saves; or resistance to acid, cold, fire, lightning, or thunder (choose one). Each time you cast a Transmutation spell of 1st level or higher, you can change the benefit if the stone is on your person.' },
        { level: 10, name: 'Shapechanger', description: 'Add Polymorph to your spellbook (if not already). You can cast it without a spell slot, targeting only yourself, to become a beast of challenge rating 1 or lower. Then not again until you finish a short or long rest (you can still cast it with a slot).' },
        { level: 14, name: 'Master Transmuter', description: 'Action: use up the magic in your Transmuter\'s Stone for one of: Major Transformation (over 10 minutes, change a nonmagical object no larger than a 5 ft cube into another of similar size and mass and equal or lesser value); Panacea (a creature you touch with the stone is cured of all curses, diseases, and poisons and regains all its hit points); Restore Life (cast Raise Dead on a creature you touch with the stone, without a slot); or Restore Youth (a willing creature\'s apparent age drops by 3d10 years, to no less than 13). The stone is destroyed and can\'t be remade until you finish a long rest.' },
      ] },
      { slug: 'bladesinging', name: 'Bladesinging', level: 2, description: 'Training in War and Song (light armor + Performance). Bladesong (L2, bonus action, PB/LR): +INT to AC & concentration saves, +10ft speed, advantage on Acrobatics. Extra Attack (L6). Song of Defense (L10). Song of Victory (L14).', features: [
        { level: 2, name: 'Training in War and Song', description: 'Gain proficiency with light armor and one one-handed melee weapon. Gain proficiency in the Performance skill if not already proficient.' },
        { level: 2, name: 'Bladesong', description: 'Bonus action: start a Bladesong for 1 minute, a number of times equal to your proficiency bonus per long rest, while you wear no medium or heavy armor and carry no shield. While it lasts: +INT modifier (minimum +1) to AC; +10 ft walking speed; advantage on Dexterity (Acrobatics) checks; +INT modifier (minimum +1) to Constitution saves to keep concentrating. It ends early if you are incapacitated, don medium or heavy armor or a shield, or attack with a weapon in two hands; or you can end it at any time.' },
        { level: 6, name: 'Extra Attack', description: 'Attack twice per Attack action. One attack can be replaced by a cantrip.' },
        { level: 10, name: 'Song of Defense', description: 'When you take damage while Bladesong is active, reaction: expend a spell slot to reduce the damage by 5 × slot level.' },
        { level: 14, name: 'Song of Victory', description: 'While Bladesong is active, add INT modifier (min 1) to melee weapon attack damage.' },
      ] },
      { slug: 'order-of-scribes', name: 'Order of Scribes', level: 2, description: 'Wizardly Quill and Awakened Spellbook (L2): copy spells quickly, and your spellbook changes a spell\'s damage type. Manifest Mind (L6): cast spells through your spellbook\'s spectral mind. Master Scrivener (L10). One with the Word (L14).', features: [
        { level: 2, name: 'Wizardly Quill', description: 'Bonus action: conjure a Tiny magical quill in your hand. It needs no ink, writes in any colour, and lets you copy a spell into your spellbook in 2 minutes per spell level. As a bonus action you can erase anything it wrote. It vanishes if you conjure another or die.' },
        { level: 2, name: 'Awakened Spellbook', description: 'Your spellbook is a spellcasting focus for your wizard spells. When you cast a wizard spell with a spell slot, you can replace its damage type with one that appears in another spell of the slot\'s level in your book. Once per long rest, you can cast a wizard spell as a ritual in its normal casting time rather than 10 minutes longer.' },
        { level: 6, name: 'Manifest Mind', description: 'Bonus action: your spellbook\'s spectral mind appears within 60 feet. It sheds dim light in 10 feet, sees with darkvision 60 feet and hears, and can\'t be harmed; as a bonus action it moves up to 30 feet, and it vanishes if it is more than 300 feet from you. When you cast a wizard spell, you can cast it as if you were in the mind\'s space, using its senses, a number of times equal to your proficiency bonus per long rest. Once manifested, you can\'t manifest it again until a long rest unless you expend a spell slot.' },
        { level: 10, name: 'Master Scrivener', description: 'When you finish a long rest, you can copy a 1st- or 2nd-level spell with a casting time of 1 action from your spellbook onto a blank scroll. It counts as one level higher, only you can read it, and it vanishes when cast or at your next long rest. You also craft spell scrolls in half the usual time and gold.' },
        { level: 14, name: 'One with the Word', description: 'You have advantage on Intelligence (Arcana) checks. If you take damage while the spectral mind is manifested, you can use your reaction to dismiss it and prevent all of that damage; your spellbook then loses spells of your choice whose levels add up to at least 3d6, which return after 1d6 long rests. Once per long rest.' },
      ] },
      { slug: 'war-magic', name: 'War Magic', level: 2, description: 'Arcane Deflection (L2, reaction): +2 AC or +4 to save; can only cast cantrips next turn. Tactical Wit (L2): +INT to initiative. Power Surge (L6): store power when you end spells with Counterspell or Dispel Magic, for bonus force damage. Durable Magic (L10). Deflecting Shroud (L14).', features: [
        { level: 2, name: 'Arcane Deflection', description: 'Reaction: when hit by an attack, gain +2 AC against that attack; or when failing a save, gain +4 to the save. If you use this, the only spells you can cast next turn are cantrips.' },
        { level: 2, name: 'Tactical Wit', description: 'Gain a bonus to initiative rolls equal to your INT modifier.' },
        { level: 6, name: 'Power Surge', description: 'You gain a power surge whenever you successfully end a spell with Counterspell or Dispel Magic, and can store up to your INT modifier (min 1); a long rest resets them to one. Once per turn when you deal damage to a creature or object with a Wizard spell, spend a surge to deal extra force damage to that target equal to half your Wizard level.' },
        { level: 10, name: 'Durable Magic', description: 'While concentrating on a spell, gain +2 bonus to AC and all saving throws.' },
        { level: 14, name: 'Deflecting Shroud', description: 'When you use Arcane Deflection, magical energy arcs from you: up to three creatures of your choice you can see within 60 ft each take force damage equal to half your Wizard level.' },
      ] },
      { slug: 'chronurgy', name: 'Chronurgy Magic', level: 2, description: 'Chronal Shift (L2): reaction to force a reroll (2/LR). Temporal Awareness (L2): +INT to initiative. Momentary Stasis (L6): action to restrain a creature (CON save; scales). Arcane Abeyance (L10). Convergent Future (L14).', features: [
        { level: 2, name: 'Chronal Shift', description: 'Reaction: after you or a creature you can see within 30 ft makes an attack roll, ability check, or saving throw, force it to reroll and use the new roll. You decide after seeing whether the roll succeeds or fails. 2 uses per long rest.' },
        { level: 2, name: 'Temporal Awareness', description: 'Add INT modifier to initiative rolls.' },
        { level: 6, name: 'Momentary Stasis', description: 'Action: a Large or smaller creature you can see within 60 ft makes a CON save against your spell save DC or is encased in magical stasis until the end of your next turn or until it takes any damage: it is incapacitated and its speed is 0. INT modifier uses per long rest.' },
        { level: 10, name: 'Arcane Abeyance', description: 'When you cast a spell with a slot of 4th level or lower, you can condense it into a gray bead (Tiny, AC 15, 1 HP, immune to poison and psychic damage) for 1 hour. A creature holding the bead can use its action to release the spell, using your spell attack bonus and save DC. If the hour ends or the bead is destroyed, the spell is lost. Once per short or long rest.' },
        { level: 14, name: 'Convergent Future', description: 'Reaction: when you or a creature you can see within 60 ft makes an attack roll, ability check, or saving throw, ignore the die roll and decide whether the number rolled is the minimum needed to succeed or one less. You gain one level of exhaustion each time, which only a long rest removes.' },
      ] },
      { slug: 'graviturgy', name: 'Graviturgy Magic', level: 2, description: 'Adjust Density (L2): halve or double a creature\'s or object\'s weight. Gravity Well (L6): move creatures after spells. Violent Attraction (L10). Event Horizon (L14).', features: [
        { level: 2, name: 'Adjust Density', description: 'Action: halve or double the weight of one Large or smaller object or creature you can see within 30 ft, for up to 1 minute or until your concentration ends (as if concentrating on a spell). Halved: its speed increases by 10 ft, it can jump twice as far, and it has disadvantage on STR checks and saves. Doubled: its speed drops by 10 ft and it has advantage on STR checks and saves. From 10th level, Huge or smaller.' },
        { level: 6, name: 'Gravity Well', description: 'Whenever you cast a spell on a creature, you can move it 5 ft to an unoccupied space of your choice if it is willing, the spell hits it with an attack, or it fails a saving throw against the spell.' },
        { level: 10, name: 'Violent Attraction', description: 'Reaction: when another creature you can see within 60 ft hits with a weapon attack, the target takes an extra 1d10 damage of the weapon\'s type; or when a creature within 60 ft takes damage from a fall, increase it by 2d10. INT modifier uses per long rest.' },
        { level: 14, name: 'Event Horizon', description: 'Action (concentration, 1 min): whenever a hostile creature starts its turn within 30 ft of you, it makes a STR save against your spell save DC. On a failure it takes 2d10 force damage and its speed is 0 until the start of its next turn; on a success, half damage and each foot it moves this turn costs 2 extra feet. Once per long rest, or by expending a spell slot of 3rd level or higher.' },
      ] },
    ],
    features: [
      { level: 1, name: 'Spellcasting (INT)', description: 'Prepare INT mod + Wizard level spells from your spellbook each long rest. Spellbook starts with 6 + INT mod spells. Cast using INT. Copy spells from scrolls/books (2hr + 50gp per level).' },
      { level: 1, name: 'Arcane Recovery', description: 'Once per long rest during a short rest: recover spell slots totaling up to half Wizard level (rounded up). No slot recovered may be 6th level or higher.' },
      { level: 2, name: 'Arcane Tradition', description: 'Choose your Wizard subclass (school of magic or tradition).' },
      { level: 4, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 6, name: 'Subclass Feature', description: 'Your Arcane Tradition grants an additional feature.' },
      { level: 8, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 10, name: 'Subclass Feature', description: 'Your Arcane Tradition grants an additional feature.' },
      { level: 12, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 14, name: 'Subclass Feature', description: 'Your Arcane Tradition grants an additional feature.' },
      { level: 16, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 18, name: 'Spell Mastery', description: 'Choose one 1st-level and one 2nd-level wizard spell in your spellbook. While you have them prepared, you can cast them at their lowest level without expending a spell slot (with a slot to cast them higher). Spend 8 hours in study to exchange one or both for other spells of the same levels.' },
      { level: 19, name: 'Ability Score Improvement', description: '+2 to one ability score or +1 to two (max 20), or choose a feat.' },
      { level: 20, name: 'Signature Spells', description: 'Choose two 3rd-level wizard spells in your spellbook as Signature Spells: they are always prepared and don\'t count against your prepared spells, and you can cast each once at 3rd level without a slot per short or long rest.' },
    ],
  },
}

// ── Pact Magic Slots (Warlock) ─────────────────────────────────────────────
// [slotLevel, numSlots] for each Warlock level (index = warlockLevel - 1)
export const PACT_SLOT_TABLE: readonly [number, number][] = [
  [1, 1], [1, 2], [2, 2], [2, 2], [3, 2],  // L1-5
  [3, 2], [4, 2], [4, 2], [5, 2], [5, 2],  // L6-10
  [5, 3], [5, 3], [5, 3], [5, 3], [5, 3],  // L11-15
  [5, 3], [5, 4], [5, 4], [5, 4], [5, 4],  // L16-20
]

// ── Spell Slots ────────────────────────────────────────────────────────────

export const INITIAL_SPELL_SLOTS: Record<string, Record<string, { max: number; used: number }>> = {
  artificer: { '1': { max: 2, used: 0 } },
  bard:      { '1': { max: 2, used: 0 } },
  cleric:    { '1': { max: 2, used: 0 } },
  druid:     { '1': { max: 2, used: 0 } },
  sorcerer:  { '1': { max: 2, used: 0 } },
  wizard:    { '1': { max: 2, used: 0 } },
  warlock:   {},  // Pact Magic slots live in char.pactSlots (see PACT_SLOT_TABLE)
  paladin:   {},
  ranger:    {},
  fighter:   {},
  barbarian: {},
  monk:      {},
  rogue:     {},
}

// PHB third-caster table (Eldritch Knight fighter, Arcane Trickster rogue)
// index = class level - 1; columns = L1..L4 slots
export const THIRD_CASTER_SLOT_TABLE: readonly number[][] = [
  [0,0,0,0],[0,0,0,0],[2,0,0,0],[3,0,0,0],[3,0,0,0],[3,0,0,0],
  [4,2,0,0],[4,2,0,0],[4,2,0,0],[4,3,0,0],[4,3,0,0],[4,3,0,0],
  [4,3,2,0],[4,3,2,0],[4,3,2,0],[4,3,3,0],[4,3,3,0],[4,3,3,0],
  [4,3,3,1],[4,3,3,1],
]

export function slotsForLevel(
  classSlug: string,
  newLevel: number,
  spellSlotTable?: number[][],
  subclassSlug?: string,
): Record<string, { max: number; used: number }> | null {
  if (classSlug === 'warlock') return null
  // Third casters (Eldritch Knight, Arcane Trickster) are only casters with their subclass
  const table = spellSlotTable ?? (
    resolveCasterType({ classSlug, subclassSlug, level: newLevel, hitDieRolls: [] }) === 'third'
      ? THIRD_CASTER_SLOT_TABLE as number[][]
      : null
  )
  if (!table) return null
  const row = table[newLevel - 1]
  if (!row) return null
  const slots: Record<string, { max: number; used: number }> = {}
  row.forEach((count, i) => {
    if (count > 0) slots[String(i + 1)] = { max: count, used: 0 }
  })
  return slots
}

// ── Ranger choices ─────────────────────────────────────────────────────────

export const FAVORED_ENEMY_TYPES = ['Aberrations', 'Beasts', 'Celestials', 'Constructs', 'Dragons', 'Elementals', 'Fey', 'Fiends', 'Giants', 'Humanoids', 'Monstrosities', 'Oozes', 'Plants', 'Undead', 'Two humanoid types']
export const FAVORED_TERRAINS = ['Arctic', 'Coast', 'Desert', 'Forest', 'Grassland', 'Mountain', 'Swamp', 'Underdark']

// ── Spell progression per class entry ──────────────────────────────────────

export interface SpellProgression {
  spellList: string            // the class list its spells come from
  startLevel: number           // class level spellcasting starts at
  cantripsKnown: number        // cantrips known when casting starts
  cantripsAtLevel: number[]    // class levels that each add one more cantrip
  spellsKnownTable?: number[]  // known casters only: total known per class level (index = level - 1)
  preparedCaster: boolean
  isSpellbookCaster: boolean
}

// Eldritch Knight (PHB p.75) and Arcane Trickster (PHB p.98) learn wizard spells by class level
const THIRD_CASTER_SPELLS_KNOWN = [0, 0, 3, 4, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 12, 13]

/** How a class entry learns spells — its class's rules, or its subclass's for Eldritch Knight
 *  and Arcane Trickster. Null for entries that don't cast. */
export function spellProgression(classSlug: string, subclassSlug?: string): SpellProgression | null {
  const type = resolveCasterType({ classSlug, subclassSlug, level: 1, hitDieRolls: [] })
  if (type === 'none') return null
  if (type === 'third') {
    return {
      spellList: 'wizard', startLevel: 3,
      // Arcane Tricksters get Mage Hand plus two cantrips; Eldritch Knights get two
      cantripsKnown: classSlug === 'rogue' ? 3 : 2, cantripsAtLevel: [10],
      spellsKnownTable: THIRD_CASTER_SPELLS_KNOWN, preparedCaster: false, isSpellbookCaster: false,
    }
  }
  const opts = CLASS_OPTIONS[classSlug]
  // College of Lore's Additional Magical Secrets (level 6) are two spells beyond the bard table
  const loreBard = classSlug === 'bard' && subclassSlug === 'lore'
  return {
    spellList: classSlug, startLevel: type === 'half' ? 2 : 1,
    cantripsKnown: opts?.cantripsKnown ?? 0,
    // Circle of the Land's Bonus Cantrip at 2nd (PHB p.68): one more druid cantrip
    cantripsAtLevel: [...(opts?.cantripsAtLevel ?? []), ...(classSlug === 'druid' && subclassSlug === 'land' ? [2] : [])].sort((a, b) => a - b),
    spellsKnownTable: loreBard ? opts?.spellsKnownTable?.map((n, i) => (i >= 5 ? n + 2 : n)) : opts?.spellsKnownTable,
    preparedCaster: !!opts?.preparedCaster, isSpellbookCaster: !!opts?.isSpellbookCaster,
  }
}

/** Bard levels whose new spells may come from any class's list (Magical Secrets, PHB p.54;
 *  College of Lore also at 6). */
export function hasMagicalSecretsAt(classSlug: string, subclassSlug: string | undefined, level: number): boolean {
  return classSlug === 'bard' && ([10, 14, 18].includes(level) || (subclassSlug === 'lore' && level === 6))
}

/** Mystic Arcanum (PHB p.108): warlock level → the spell level its arcanum is. Each is one
 *  spell cast once per long rest without a slot, stored as a spell entry with this freeUseKey. */
export const MYSTIC_ARCANUM_LEVELS: Record<number, number> = { 11: 6, 13: 7, 15: 8, 17: 9 }
export const mysticArcanumKey = (spellLevel: number) => `mystic-arcanum-${spellLevel}`

/** A Mystic Arcanum spell entry for the character's spell list. */
export function mysticArcanumEntry(spell: { slug: string; name: string; level: number }) {
  return {
    spellSlug: spell.slug, name: spell.name, classSlug: 'warlock', prepared: true, isHomebrew: false,
    usesPerLongRest: 1, freeUseKey: mysticArcanumKey(spell.level),
  }
}

/** Total cantrips a class entry knows at `level`. */
export function cantripsKnownAt(p: SpellProgression | null, level: number): number {
  if (!p || !p.cantripsKnown || level < p.startLevel) return 0
  return p.cantripsKnown + p.cantripsAtLevel.filter(l => l <= level).length
}

/** Highest spell level a class entry can learn or prepare at `level`, as if single-classed
 *  (PHB p.164: multiclass characters pick spells for each class separately). */
export function maxSpellLevelAt(classSlug: string, level: number, spellSlotTable?: number[][], subclassSlug?: string): number {
  if (level < 1) return 0
  if (classSlug === 'warlock') return PACT_SLOT_TABLE[Math.min(level, 20) - 1][0]
  const slots = slotsForLevel(classSlug, level, spellSlotTable, subclassSlug) ?? {}
  const fromTable = Math.max(0, ...Object.keys(slots).map(k => parseInt(k, 10)))
  return fromTable || (INITIAL_SPELL_SLOTS[classSlug]?.['1'] ? 1 : 0)
}

// ── Artificer Infusions ────────────────────────────────────────────────────

export interface InfusionDef {
  slug: string
  name: string
  description: string
  levelRequirement?: number
  itemType?: string
  cost?: string
  attunement?: boolean      // the infused item requires attunement
  // The infused item becomes +1 to attack and damage (weapons) or AC (armor, shields), or to spell
  // attacks made through it ('spellAttack'); +2 from artificer level 10 when bonusAt10
  bonus?: 'item' | 'spellAttack'
  bonusAt10?: boolean
  // What infusing does: put the infusion in one of your items (default), create the Homunculus
  // Servant ('creature'), or make the replicated magic item ('replicate')
  kind?: 'item' | 'creature' | 'replicate'
  replicates?: string       // 'replicate': the magic item's slug in the item list
  charges?: number          // the infused item gets this many charges, regained at dawn
  damageTypes?: string[]    // Resistant Armor: one resistance, chosen when the item is infused
}

// Tasha's Cauldron of Everything, Replicate Magic Item tables: [artificer level, item slug, name]
const REPLICABLE_ITEMS: [number, string, string][] = [
  [2, 'alchemy-jug', 'Alchemy Jug'], [2, 'bag-of-holding', 'Bag of Holding'], [2, 'cap-of-water-breathing', 'Cap of Water Breathing'],
  [2, 'goggles-of-night', 'Goggles of Night'], [2, 'rope-of-climbing', 'Rope of Climbing'], [2, 'sending-stones', 'Sending Stones'],
  [2, 'wand-of-magic-detection', 'Wand of Magic Detection'], [2, 'wand-of-secrets', 'Wand of Secrets'],
  [6, 'boots-of-elvenkind', 'Boots of Elvenkind'], [6, 'cloak-of-elvenkind', 'Cloak of Elvenkind'], [6, 'cloak-of-the-manta-ray', 'Cloak of the Manta Ray'],
  [6, 'eyes-of-charming', 'Eyes of Charming'], [6, 'gloves-of-thievery', 'Gloves of Thievery'], [6, 'lantern-of-revealing', 'Lantern of Revealing'],
  [6, 'pipes-of-haunting', 'Pipes of Haunting'], [6, 'ring-of-water-walking', 'Ring of Water Walking'],
  [10, 'boots-of-striding-and-springing', 'Boots of Striding and Springing'], [10, 'boots-of-the-winterlands', 'Boots of the Winterlands'],
  [10, 'bracers-of-archery', 'Bracers of Archery'], [10, 'brooch-of-shielding', 'Brooch of Shielding'], [10, 'cloak-of-protection', 'Cloak of Protection'],
  [10, 'eyes-of-the-eagle', 'Eyes of the Eagle'], [10, 'gauntlets-of-ogre-power', 'Gauntlets of Ogre Power'],
  [10, 'gloves-of-missile-snaring', 'Gloves of Missile Snaring'], [10, 'gloves-of-swimming-and-climbing', 'Gloves of Swimming and Climbing'],
  [10, 'hat-of-disguise', 'Hat of Disguise'], [10, 'headband-of-intellect', 'Headband of Intellect'], [10, 'helm-of-telepathy', 'Helm of Telepathy'],
  [10, 'medallion-of-thoughts', 'Medallion of Thoughts'], [10, 'necklace-of-adaptation', 'Necklace of Adaptation'],
  [10, 'periapt-of-wound-closure', 'Periapt of Wound Closure'], [10, 'pipes-of-the-sewers', 'Pipes of the Sewers'], [10, 'quiver-of-ehlonna', 'Quiver of Ehlonna'],
  [10, 'ring-of-jumping', 'Ring of Jumping'], [10, 'ring-of-mind-shielding', 'Ring of Mind Shielding'],
  [10, 'slippers-of-spider-climbing', 'Slippers of Spider Climbing'], [10, 'ventilating-lungs', 'Ventilating Lungs'], [10, 'winged-boots', 'Winged Boots'],
  [14, 'amulet-of-health', 'Amulet of Health'], [14, 'arcane-propulsion-arm', 'Arcane Propulsion Arm'], [14, 'belt-of-giant-strength', 'Belt of Hill Giant Strength'],
  [14, 'boots-of-levitation', 'Boots of Levitation'], [14, 'boots-of-speed', 'Boots of Speed'], [14, 'bracers-of-defense', 'Bracers of Defense'],
  [14, 'cloak-of-the-bat', 'Cloak of the Bat'], [14, 'dimensional-shackles', 'Dimensional Shackles'], [14, 'gem-of-seeing', 'Gem of Seeing'],
  [14, 'horn-of-blasting', 'Horn of Blasting'], [14, 'ring-of-free-action', 'Ring of Free Action'], [14, 'ring-of-protection', 'Ring of Protection'],
  [14, 'ring-of-the-ram', 'Ring of the Ram'],
]

// Tasha's Cauldron of Everything, Artificer Infusions
export const ARTIFICER_INFUSIONS: InfusionDef[] = [
  // No prerequisite
  { slug: 'enhanced-weapon', name: 'Enhanced Weapon', itemType: 'A simple or martial weapon', bonus: 'item', bonusAt10: true,
    description: '+1 to attack and damage rolls made with this magic weapon (+2 from artificer level 10).' },
  { slug: 'enhanced-defense', name: 'Enhanced Defense', itemType: 'A suit of armor or a shield', bonus: 'item', bonusAt10: true,
    description: '+1 to Armor Class while wearing the armor or wielding the shield (+2 from artificer level 10).' },
  { slug: 'enhanced-arcane-focus', name: 'Enhanced Arcane Focus', itemType: 'A rod, staff, or wand', bonus: 'spellAttack', bonusAt10: true, attunement: true,
    description: 'While holding it, +1 to spell attack rolls, which ignore half cover (+2 from artificer level 10).' },
  { slug: 'returning-weapon', name: 'Returning Weapon', itemType: 'A simple or martial weapon with the thrown property', bonus: 'item',
    description: '+1 to attack and damage rolls, and it returns to the wielder\'s hand right after it\'s used for a ranged attack.' },
  { slug: 'repeating-shot', name: 'Repeating Shot', itemType: 'A simple or martial weapon with the ammunition property', bonus: 'item', attunement: true,
    description: '+1 to attack and damage rolls with ranged attacks. Ignores the loading property, and makes its own magic ammunition when fired without any (it vanishes after the attack).' },
  { slug: 'armor-magical-strength', name: 'Armor of Magical Strength', itemType: 'A suit of armor', attunement: true, charges: 6,
    description: '6 charges (regains 1d6 at dawn). Spend 1 to add your Intelligence modifier to a Strength check or saving throw, or as a reaction to avoid being knocked prone.' },
  { slug: 'homunculus-servant', name: 'Homunculus Servant', itemType: 'A gem or crystal worth at least 100 gp', cost: '100 gp gem or crystal', kind: 'creature',
    description: 'Creates a Tiny homunculus (AC 13, HP 1 + INT mod + artificer level, fly 30 ft) that acts on your initiative. Force Strike: ranged spell attack, 1d4 + PB force. Channel Magic: it can deliver your touch spells.' },
  { slug: 'mind-sharpener', name: 'Mind Sharpener', itemType: 'A suit of armor or robes', attunement: true, charges: 4,
    description: '4 charges (regains 1d4 at dawn). When the wearer fails a Constitution save to keep concentration, it can use its reaction and 1 charge to succeed instead.' },
  // 6th-level artificer
  { slug: 'boots-winding-path', name: 'Boots of the Winding Path', itemType: 'A pair of boots', levelRequirement: 6, attunement: true,
    description: 'Bonus action: the wearer teleports up to 15 ft to an unoccupied space it can see that it occupied earlier this turn.' },
  { slug: 'radiant-weapon', name: 'Radiant Weapon', itemType: 'A simple or martial weapon', levelRequirement: 6, bonus: 'item', attunement: true, charges: 4,
    description: '+1 to attack and damage rolls; sheds bright light 30 ft and dim light 30 ft more on command. 4 charges (regains 1d4 at dawn): when hit, use a reaction and 1 charge to blind the attacker until the end of its next turn unless it makes a CON save against your spell save DC.' },
  { slug: 'repulsion-shield', name: 'Repulsion Shield', itemType: 'A shield', levelRequirement: 6, bonus: 'item', attunement: true, charges: 4,
    description: '+1 to Armor Class. 4 charges (regains 1d4 at dawn): when hit by a melee attack, use a reaction and 1 charge to push the attacker up to 15 ft away.' },
  { slug: 'resistant-armor', name: 'Resistant Armor', itemType: 'A suit of armor', levelRequirement: 6, attunement: true,
    damageTypes: ['acid', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'poison', 'psychic', 'radiant', 'thunder'],
    description: 'Resistance to one damage type, chosen when you infuse it: acid, cold, fire, force, lightning, necrotic, poison, psychic, radiant or thunder.' },
  { slug: 'spell-refueling-ring', name: 'Spell-Refueling Ring', itemType: 'A ring', levelRequirement: 6, attunement: true, charges: 1,
    description: 'As an action, the wearer recovers one expended spell slot of 3rd level or lower. Once per dawn.' },
  // 10th-level artificer
  { slug: 'helm-of-awareness', name: 'Helm of Awareness', itemType: 'A helmet', levelRequirement: 10, attunement: true,
    description: 'Advantage on initiative rolls, and the wearer can\'t be surprised while it isn\'t incapacitated.' },
  // 14th-level artificer
  { slug: 'arcane-propulsion-armor', name: 'Arcane Propulsion Armor', itemType: 'A suit of armor', levelRequirement: 14, attunement: true,
    description: 'Speed +5 ft. Its gauntlets are magic melee weapons (1d8 force, thrown 20/60 ft, fly back after a ranged attack) usable only with an empty hand. It can\'t be removed against the wearer\'s will and replaces missing limbs.' },
  // Replicate Magic Item: learned once per item, making that item
  ...REPLICABLE_ITEMS.map(([level, item, name]): InfusionDef => ({
    slug: `replicate:${item}`, name: `Replicate: ${name}`, kind: 'replicate', replicates: item, itemType: `Makes a ${name}`,
    description: `Replicate Magic Item: create a ${name}. Learn this infusion again to replicate another item.`,
    ...(level > 2 ? { levelRequirement: level } : {}),
  })),
]

/** An infusion by the slug it's known or stored under. A stored infusion may carry its choice after
 *  "@" (Resistant Armor: "resistant-armor@fire"); "bag-of-holding" is the old slug for replicating one. */
export function findInfusion(slug: string | undefined): InfusionDef | undefined {
  if (!slug) return undefined
  const s = slug.split('@')[0]
  return ARTIFICER_INFUSIONS.find(i => i.slug === (s === 'bag-of-holding' ? 'replicate:bag-of-holding' : s))
}

/** The +N an artificer infusion gives the item it's in: 0 for no infusion, an infusion without a
 *  numeric bonus, a different kind of bonus, or one that needs attunement the item doesn't have. */
export function infusionBonus(item: { infusion?: string; attuned: boolean }, artificerLevel: number, kind: 'item' | 'spellAttack' = 'item'): number {
  const inf = findInfusion(item.infusion)
  if (!inf || inf.bonus !== kind || (inf.attunement && !item.attuned)) return 0
  return inf.bonusAt10 && artificerLevel >= 10 ? 2 : 1
}

// ── Eldritch Invocations ───────────────────────────────────────────────────

export interface InvocationDef {
  slug: string
  name: string
  description: string
  levelRequirement?: number
  prerequisite?: string
  /** A use per rest (or `pb` uses: Bond of the Talisman) */
  limitedUse?: { recharge: 'short' | 'long'; uses?: 'pb' }
}

export const ELDRITCH_INVOCATIONS: InvocationDef[] = [
  { slug: 'agonizing-blast', name: 'Agonizing Blast', description: 'Add your CHA modifier to the damage of Eldritch Blast.', prerequisite: 'Eldritch Blast cantrip' },
  { slug: 'armor-of-shadows', name: 'Armor of Shadows', description: 'Cast Mage Armor on yourself at will, without a spell slot.' },
  { slug: 'ascendant-step', name: 'Ascendant Step', description: 'Cast Levitate on yourself at will, without a spell slot.', levelRequirement: 9 },
  { slug: 'beast-speech', name: 'Beast Speech', description: 'Cast Speak with Animals at will, without a spell slot.' },
  { slug: 'beguiling-influence', name: 'Beguiling Influence', description: 'Gain proficiency in Deception and Persuasion.' },
  { slug: 'bewitching-whispers', name: 'Bewitching Whispers', description: 'Cast Compulsion once using a warlock spell slot; then not again until you finish a long rest.', levelRequirement: 7, limitedUse: { recharge: 'long' } },
  { slug: 'book-of-ancient-secrets', name: 'Book of Ancient Secrets', description: 'Inscribe two 1st-level ritual spells from any class\'s list in your Book of Shadows, cast only as rituals; you can copy in other rituals of up to half your warlock level (rounded up).', prerequisite: 'Pact of the Tome' },
  { slug: 'chains-of-carceri', name: 'Chains of Carceri', description: 'Cast Hold Monster at will on celestials, fiends, or elementals — no slot. 1/creature per LR.', levelRequirement: 15, prerequisite: 'Pact of the Chain', limitedUse: { recharge: 'long' } },
  { slug: 'devils-sight', name: "Devil's Sight", description: 'See normally in darkness (magical and nonmagical) out to 120ft.' },
  { slug: 'dreadful-word', name: 'Dreadful Word', description: 'Cast Confusion once using a warlock spell slot; then not again until you finish a long rest.', levelRequirement: 7, limitedUse: { recharge: 'long' } },
  { slug: 'eldritch-sight', name: 'Eldritch Sight', description: 'Cast Detect Magic at will, without a spell slot.' },
  { slug: 'eldritch-spear', name: 'Eldritch Spear', description: 'Eldritch Blast has a range of 300ft.', prerequisite: 'Eldritch Blast cantrip' },
  { slug: 'eyes-of-the-rune-keeper', name: 'Eyes of the Rune Keeper', description: 'You can read all writing.' },
  { slug: 'fiendish-vigor', name: 'Fiendish Vigor', description: 'Cast False Life on yourself at will at 1st level, without a slot or material components.' },
  { slug: 'gaze-of-two-minds', name: 'Gaze of Two Minds', description: 'Action: touch a willing humanoid and perceive through its senses until the end of your next turn (extended with your action each turn while on the same plane), blinded and deafened to your own surroundings.' },
  { slug: 'grasp-of-hadar', name: 'Grasp of Hadar', description: 'Once per turn when you hit with Eldritch Blast, pull the target up to 10ft closer.', prerequisite: 'Eldritch Blast cantrip' },
  { slug: 'lance-of-lethargy', name: 'Lance of Lethargy', description: "Once per turn when you hit with Eldritch Blast, reduce the target's speed by 10ft until next turn.", prerequisite: 'Eldritch Blast cantrip' },
  { slug: 'lifedrinker', name: 'Lifedrinker', description: 'Your pact weapon deals extra necrotic damage equal to your CHA modifier.', levelRequirement: 12, prerequisite: 'Pact of the Blade' },
  { slug: 'mask-of-many-faces', name: 'Mask of Many Faces', description: 'Cast Disguise Self at will, without a spell slot.' },
  { slug: 'master-of-myriad-forms', name: 'Master of Myriad Forms', description: 'Cast Alter Self at will, without a spell slot.', levelRequirement: 15 },
  { slug: 'minions-of-chaos', name: 'Minions of Chaos', description: 'Cast Conjure Elemental once using a warlock spell slot; then not again until you finish a long rest.', levelRequirement: 9, limitedUse: { recharge: 'long' } },
  { slug: 'mire-the-mind', name: 'Mire the Mind', description: 'Cast Slow once using a warlock spell slot; then not again until you finish a long rest.', levelRequirement: 5, limitedUse: { recharge: 'long' } },
  { slug: 'misty-visions', name: 'Misty Visions', description: 'Cast Silent Image at will, without a spell slot.' },
  { slug: 'one-with-shadows', name: 'One with Shadows', description: 'While in dim light or darkness, become invisible as an action. Ends when you move or act.', levelRequirement: 5 },
  { slug: 'otherworldly-leap', name: 'Otherworldly Leap', description: 'Cast Jump on yourself at will, without a spell slot.', levelRequirement: 9 },
  { slug: 'repelling-blast', name: 'Repelling Blast', description: 'When you hit with Eldritch Blast, push the target up to 10ft away.', prerequisite: 'Eldritch Blast cantrip' },
  { slug: 'sculptor-of-flesh', name: 'Sculptor of Flesh', description: 'Cast Polymorph once using a warlock spell slot; then not again until you finish a long rest.', levelRequirement: 7, limitedUse: { recharge: 'long' } },
  { slug: 'sign-of-ill-omen', name: 'Sign of Ill Omen', description: 'Cast Bestow Curse once using a warlock spell slot; then not again until you finish a long rest.', levelRequirement: 5, limitedUse: { recharge: 'long' } },
  { slug: 'thief-of-five-fates', name: 'Thief of Five Fates', description: 'Cast Bane once using a warlock spell slot; then not again until you finish a long rest.', limitedUse: { recharge: 'long' } },
  { slug: 'thirsting-blade', name: 'Thirsting Blade', description: 'Attack twice with your pact weapon when you take the Attack action.', levelRequirement: 5, prerequisite: 'Pact of the Blade' },
  { slug: 'visions-of-distant-realms', name: 'Visions of Distant Realms', description: 'Cast Arcane Eye at will, without a spell slot.', levelRequirement: 15 },
  { slug: 'voice-of-the-chain-master', name: 'Voice of the Chain Master', description: 'While on the same plane, communicate telepathically with your familiar and perceive through its senses, and speak through it in your own voice while you do.', prerequisite: 'Pact of the Chain' },
  { slug: 'whispers-of-the-grave', name: 'Whispers of the Grave', description: 'Cast Speak with Dead at will, without a spell slot.', levelRequirement: 9 },
  { slug: 'witch-sight', name: 'Witch Sight', description: 'See the true form of shapechangers and entities disguised by illusion within 30ft.', levelRequirement: 15 },
  // Xanathar's Guide to Everything
  { slug: 'aspect-of-the-moon', name: 'Aspect of the Moon', description: "You don't need to sleep and can't be magically put to sleep; you rest by doing light activity.", prerequisite: 'Pact of the Tome' },
  { slug: 'cloak-of-flies', name: 'Cloak of Flies', description: 'Bonus action: a 5ft aura of flies until you are incapacitated or dismiss it; advantage on Intimidation, disadvantage on other CHA checks, and creatures starting their turn in it take poison damage equal to your CHA modifier.', levelRequirement: 5, limitedUse: { recharge: 'short' } },
  { slug: 'eldritch-smite', name: 'Eldritch Smite', description: 'Once per turn when you hit with your pact weapon, spend a warlock slot: +1d8 force damage plus 1d8 per slot level, and a Huge or smaller target is knocked prone.', levelRequirement: 5, prerequisite: 'Pact of the Blade' },
  { slug: 'ghostly-gaze', name: 'Ghostly Gaze', description: 'Action: see through solid objects to 30ft for 1 minute (concentration), with darkvision there.', levelRequirement: 7, limitedUse: { recharge: 'short' } },
  { slug: 'gift-of-the-depths', name: 'Gift of the Depths', description: 'Breathe underwater, swim speed equal to your walking speed; cast Water Breathing once without a slot (1/LR).', levelRequirement: 5, limitedUse: { recharge: 'long' } },
  { slug: 'gift-of-the-ever-living-ones', name: 'Gift of the Ever-Living Ones', description: 'While your familiar is within 100ft, dice you roll to regain hit points count as their maximum.', prerequisite: 'Pact of the Chain' },
  { slug: 'improved-pact-weapon', name: 'Improved Pact Weapon', description: 'Your pact weapon is a spellcasting focus, gets +1 to attack and damage unless it is already magic, and can be a shortbow, longbow or light or heavy crossbow.', prerequisite: 'Pact of the Blade' },
  { slug: 'maddening-hex', name: 'Maddening Hex', description: 'Bonus action: the target of your Hex or curse and creatures of your choice within 5ft of it take psychic damage equal to your CHA modifier (minimum 1).', levelRequirement: 5, prerequisite: 'Hex spell or a warlock feature that curses' },
  { slug: 'relentless-hex', name: 'Relentless Hex', description: 'Bonus action: teleport up to 30ft to a space within 5ft of the target of your Hex or curse.', levelRequirement: 7, prerequisite: 'Hex spell or a warlock feature that curses' },
  { slug: 'shroud-of-shadow', name: 'Shroud of Shadow', description: 'Cast Invisibility at will, without a spell slot.', levelRequirement: 15 },
  { slug: 'tomb-of-levistus', name: 'Tomb of Levistus', description: 'Reaction when you take damage: gain 10 temporary hit points per warlock level, which take as much of it as they can; then you are vulnerable to fire, speed 0 and incapacitated until the ice melts at the end of your next turn, when any temporary hit points left end too.', levelRequirement: 5, limitedUse: { recharge: 'short' } },
  { slug: 'tricksters-escape', name: "Trickster's Escape", description: 'Cast Freedom of Movement on yourself once without a slot (1/LR).', levelRequirement: 7, limitedUse: { recharge: 'long' } },
  // Tasha's Cauldron of Everything
  { slug: 'bond-of-the-talisman', name: 'Bond of the Talisman', description: "Action: teleport to an unoccupied space next to your talisman's wearer, or the wearer to you (PB uses per long rest).", levelRequirement: 12, prerequisite: 'Pact of the Talisman', limitedUse: { recharge: 'long', uses: 'pb' } },
  { slug: 'eldritch-mind', name: 'Eldritch Mind', description: 'Advantage on Constitution saves to keep concentration on a spell.' },
  { slug: 'far-scribe', name: 'Far Scribe', description: 'Up to PB creatures can write their names in your Book of Shadows; cast Sending to one of them without a slot or components, writing the message on the page.', levelRequirement: 5, prerequisite: 'Pact of the Tome' },
  { slug: 'gift-of-the-protectors', name: 'Gift of the Protectors', description: 'Up to PB creatures can write their names in your Book of Shadows; when one drops to 0 hit points but isn\'t killed outright, it drops to 1 instead (once per long rest).', levelRequirement: 9, prerequisite: 'Pact of the Tome', limitedUse: { recharge: 'long' } },
  { slug: 'investment-of-the-chain-master', name: 'Investment of the Chain Master', description: 'Your familiar gains a 40ft fly or swim speed, attacks when you command it as a bonus action, its attacks are magical, uses your spell save DC, and you can give it resistance to damage with your reaction.', prerequisite: 'Pact of the Chain' },
  { slug: 'protection-of-the-talisman', name: 'Protection of the Talisman', description: "When the talisman's wearer fails a saving throw, they can add a d4 to it (PB uses per long rest).", levelRequirement: 7, prerequisite: 'Pact of the Talisman', limitedUse: { recharge: 'long', uses: 'pb' } },
  { slug: 'rebuke-of-the-talisman', name: 'Rebuke of the Talisman', description: "Reaction when the talisman's wearer is hit by an attacker within 30ft of you: the attacker takes psychic damage equal to your PB and is pushed up to 10ft away.", prerequisite: 'Pact of the Talisman' },
  { slug: 'undying-servitude', name: 'Undying Servitude', description: 'Cast Animate Dead without a slot (1/LR).', levelRequirement: 5, limitedUse: { recharge: 'long' } },
]

// ── Metamagic ──────────────────────────────────────────────────────────────

export interface MetamagicDef {
  slug: string
  name: string
  description: string
}

export const METAMAGIC_OPTIONS: MetamagicDef[] = [
  { slug: 'careful', name: 'Careful Spell', description: '1 SP: up to CHA mod creatures automatically succeed on saves against your spell.' },
  { slug: 'distant', name: 'Distant Spell', description: '1 SP: double a spell\'s range. Touch spells become 30ft range.' },
  { slug: 'empowered', name: 'Empowered Spell', description: '1 SP: reroll up to CHA mod damage dice; must use new rolls. Combinable with other metamagic.' },
  { slug: 'extended', name: 'Extended Spell', description: '1 SP: double a spell\'s duration (max 24 hours).' },
  { slug: 'heightened', name: 'Heightened Spell', description: '3 SP: one target of a spell that forces a save has disadvantage on its first save against it.' },
  { slug: 'quickened', name: 'Quickened Spell', description: '2 SP: change casting time from 1 action to a bonus action.' },
  { slug: 'seeking', name: 'Seeking Spell', description: '2 SP: reroll a spell attack that missed; must use the new roll. (Tasha\'s)' },
  { slug: 'subtle', name: 'Subtle Spell', description: '1 SP: cast without verbal or somatic components.' },
  { slug: 'transmuted', name: 'Transmuted Spell', description: '1 SP: change the spell\'s damage type among acid/cold/fire/lightning/poison/thunder. (Tasha\'s)' },
  { slug: 'twinned', name: 'Twinned Spell', description: '1 SP per spell level (min 1): target a second creature with a single-target spell.' },
]

// ── Battle Master Maneuvers ──────────────────────────────────────────────────

export interface ManeuverDef {
  slug: string
  name: string
  description: string
}

export const BATTLE_MASTER_MANEUVERS: ManeuverDef[] = [
  { slug: 'ambush', name: 'Ambush', description: 'Add a Superiority Die to a DEX (Stealth) or initiative roll.' },
  { slug: 'bait-and-switch', name: 'Bait and Switch', description: 'Swap places with a willing ally within 5ft (no OA). One of you gains +AC equal to the die until start of your next turn.' },
  { slug: 'brace', name: 'Brace', description: 'Reaction: when a creature enters your reach, make one weapon attack against it and add the die to damage.' },
  { slug: 'commanders-strike', name: "Commander's Strike", description: 'Forgo one attack; use a bonus action to direct an ally to attack, adding the Superiority Die to damage.' },
  { slug: 'disarming-attack', name: 'Disarming Attack', description: 'Add die to damage; target STR save or drops one item it holds (your choice) at its feet.' },
  { slug: 'distracting-strike', name: 'Distracting Strike', description: 'Add die to damage; the next attack roll against this target by an attacker other than you, before the start of your next turn, has advantage.' },
  { slug: 'evasive-footwork', name: 'Evasive Footwork', description: 'Add die to AC while you move.' },
  { slug: 'feinting-attack', name: 'Feinting Attack', description: 'Bonus action: feint a creature within 5ft; advantage on your next attack roll against it this turn, adding the die to damage if it hits.' },
  { slug: 'goading-attack', name: 'Goading Attack', description: 'Add die to damage; WIS save or target has disadvantage attacking anyone other than you until your next turn.' },
  { slug: 'lunging-attack', name: 'Lunging Attack', description: 'Increase reach by 5ft for one attack; add die to damage.' },
  { slug: 'maneuvering-attack', name: 'Maneuvering Attack', description: 'Add die to damage; ally can use reaction to move half speed without provoking OA from target.' },
  { slug: 'menacing-attack', name: 'Menacing Attack', description: 'Add die to damage; WIS save or target is frightened until your next turn.' },
  { slug: 'parry', name: 'Parry', description: 'Reaction: reduce damage from a melee hit by die + DEX mod.' },
  { slug: 'precision-attack', name: 'Precision Attack', description: 'Add die to an attack roll (before or after roll, before outcome known).' },
  { slug: 'pushing-attack', name: 'Pushing Attack', description: 'Add die to damage; a Large or smaller target makes a STR save or is pushed up to 15ft away.' },
  { slug: 'quick-toss', name: 'Quick Toss', description: 'Bonus action: draw and make a ranged attack with a thrown weapon, adding die to damage.' },
  { slug: 'rally', name: 'Rally', description: 'Bonus action: ally gains temporary HP = die + CHA mod.' },
  { slug: 'riposte', name: 'Riposte', description: 'Reaction: when a creature misses you in melee, make one attack and add die to damage.' },
  { slug: 'sweeping-attack', name: 'Sweeping Attack', description: 'After a melee weapon hit: if the original attack roll would hit another creature within 5ft of the target and within your reach, it takes damage equal to the die roll, of the same type.' },
  { slug: 'tactical-assessment', name: 'Tactical Assessment', description: 'Add die to an Intelligence (Investigation), Intelligence (History), or Wisdom (Insight) check.' },
  { slug: 'trip-attack', name: 'Trip Attack', description: 'Add die to damage; Large-or-smaller target STR save or knocked prone.' },
  // Tasha's Cauldron of Everything
  { slug: 'commanding-presence', name: 'Commanding Presence', description: 'Add a Superiority Die to a CHA (Intimidation, Performance or Persuasion) check.' },
  { slug: 'grappling-strike', name: 'Grappling Strike', description: 'After you hit with a melee attack, use a bonus action to grapple the target, adding the die to the STR (Athletics) check.' },
]

// ── Multiclass Proficiency Grants (PHB p.164) ────────────────────────────────
// What proficiencies a character gains when MULTICLASSING INTO a class for the first time.
// These are the restricted subset, not the full starting proficiencies.

export interface MulticlassProfGrant {
  armor?: string[]
  weapons?: string[]
  tools?: string[]
  skills?: { count: number; from: string[] }  // pick N from list
  toolChoice?: 'musical instrument'            // pick one (the bard's; the list is MUSICAL_INSTRUMENTS)
}

export const MULTICLASS_PROF_GRANTS: Record<string, MulticlassProfGrant> = {
  artificer:  { armor: ['Light Armor', 'Medium Armor', 'Shields'], tools: ["Thieves' tools", "Tinker's tools"] }, // TCoE p.10
  barbarian:  { armor: ['Shields'], weapons: ['Simple Weapons', 'Martial Weapons'] },
  bard:       { armor: ['Light Armor'], skills: { count: 1, from: [] }, toolChoice: 'musical instrument' }, // any skill
  cleric:     { armor: ['Light Armor', 'Medium Armor', 'Shields'] },
  druid:      { armor: ['Light Armor', 'Medium Armor', 'Shields'] },
  fighter:    { armor: ['Light Armor', 'Medium Armor', 'Shields'], weapons: ['Simple Weapons', 'Martial Weapons'] },
  monk:       { weapons: ['Simple Weapons', 'Shortswords'] },
  paladin:    { armor: ['Light Armor', 'Medium Armor', 'Shields'], weapons: ['Simple Weapons', 'Martial Weapons'] },
  ranger:     { armor: ['Light Armor', 'Medium Armor', 'Shields'], weapons: ['Simple Weapons', 'Martial Weapons'], skills: { count: 1, from: ['Animal Handling', 'Athletics', 'Insight', 'Investigation', 'Nature', 'Perception', 'Stealth', 'Survival'] } },
  rogue:      { armor: ['Light Armor'], tools: ["Thieves' tools"], skills: { count: 1, from: ['Acrobatics', 'Athletics', 'Deception', 'Insight', 'Intimidation', 'Investigation', 'Perception', 'Performance', 'Persuasion', 'Sleight of Hand', 'Stealth'] } },
  sorcerer:   {},
  warlock:    { armor: ['Light Armor'], weapons: ['Simple Weapons'] },
  wizard:     {},
}

// ── Circle of the Land spells ─────────────────────────────────────────────

export const LAND_CIRCLE_SPELLS: Record<string, SubclassGrantedSpell[]> = {
  arctic: [
    gs(3, 2, 'Hold Person'), gs(3, 2, 'Spike Growth'),
    gs(5, 3, 'Sleet Storm'), gs(5, 3, 'Slow'),
    gs(7, 4, 'Freedom of Movement'), gs(7, 4, 'Ice Storm'),
    gs(9, 5, 'Commune with Nature'), gs(9, 5, 'Cone of Cold'),
  ],
  coast: [
    gs(3, 2, 'Mirror Image'), gs(3, 2, 'Misty Step'),
    gs(5, 3, 'Water Breathing'), gs(5, 3, 'Water Walk'),
    gs(7, 4, 'Control Water'), gs(7, 4, 'Freedom of Movement'),
    gs(9, 5, 'Conjure Elemental'), gs(9, 5, 'Scrying'),
  ],
  desert: [
    gs(3, 2, 'Blur'), gs(3, 2, 'Silence'),
    gs(5, 3, 'Create Food and Water'), gs(5, 3, 'Protection from Energy'),
    gs(7, 4, 'Blight'), gs(7, 4, 'Hallucinatory Terrain'),
    gs(9, 5, 'Insect Plague'), gs(9, 5, 'Wall of Stone'),
  ],
  forest: [
    gs(3, 2, 'Barkskin'), gs(3, 2, 'Spider Climb'),
    gs(5, 3, 'Call Lightning'), gs(5, 3, 'Plant Growth'),
    gs(7, 4, 'Divination'), gs(7, 4, 'Freedom of Movement'),
    gs(9, 5, 'Commune with Nature'), gs(9, 5, 'Tree Stride'),
  ],
  grassland: [
    gs(3, 2, 'Invisibility'), gs(3, 2, 'Pass without Trace'),
    gs(5, 3, 'Daylight'), gs(5, 3, 'Haste'),
    gs(7, 4, 'Divination'), gs(7, 4, 'Wind Wall'),
    gs(9, 5, 'Dream'), gs(9, 5, 'Insect Plague'),
  ],
  mountain: [
    gs(3, 2, 'Spider Climb'), gs(3, 2, 'Spike Growth'),
    gs(5, 3, 'Lightning Bolt'), gs(5, 3, 'Meld into Stone'),
    gs(7, 4, 'Stone Shape'), gs(7, 4, 'Stoneskin'),
    gs(9, 5, 'Passwall'), gs(9, 5, 'Wall of Stone'),
  ],
  swamp: [
    gs(3, 2, 'Darkness'), gs(3, 2, "Melf's Acid Arrow"),
    gs(5, 3, 'Water Walk'), gs(5, 3, 'Stinking Cloud'),
    gs(7, 4, 'Freedom of Movement'), gs(7, 4, 'Locate Creature'),
    gs(9, 5, 'Insect Plague'), gs(9, 5, 'Scrying'),
  ],
  underdark: [
    gs(3, 2, 'Spider Climb'), gs(3, 2, 'Web'),
    gs(5, 3, 'Gaseous Form'), gs(5, 3, 'Stinking Cloud'),
    gs(7, 4, 'Greater Invisibility'), gs(7, 4, 'Stone Shape'),
    gs(9, 5, 'Cloudkill'), gs(9, 5, 'Insect Plague'),
  ],
}

// ── Rune Knight runes ─────────────────────────────────────────────────────

export interface RuneDef {
  slug: string
  name: string
  description: string
  /** Fighter level the rune can first be learned at (Hill and Storm: 7th). */
  minLevel?: number
}

export const RUNE_KNIGHT_RUNES: RuneDef[] = [
  { slug: 'cloud', name: 'Cloud Rune', description: 'Passive: advantage on Dexterity (Sleight of Hand) and Charisma (Deception) checks. Invoke (reaction): when you or a creature you can see within 30 ft is hit by an attack roll, choose a different creature within 30 ft of you, other than the attacker: it becomes the target, using the same roll.' },
  { slug: 'fire', name: 'Fire Rune', description: 'Passive: your proficiency bonus is doubled for ability checks that use your proficiency with a tool. Invoke: when you hit a creature with a weapon attack, it takes an extra 2d6 fire damage and makes a STR save or is restrained for 1 minute, taking 2d6 fire damage at the start of each of its turns (it repeats the save at the end of each of its turns).' },
  { slug: 'frost', name: 'Frost Rune', description: 'Passive: advantage on Wisdom (Animal Handling) and Charisma (Intimidation) checks. Invoke (bonus action, 10 minutes): +2 to all ability checks and saving throws that use Strength or Constitution.' },
  { slug: 'hill', name: 'Hill Rune', minLevel: 7, description: 'Passive: advantage on saving throws against being poisoned, and resistance to poison damage. Bonus action (1 minute): resistance to bludgeoning, piercing, and slashing damage.' },
  { slug: 'stone', name: 'Stone Rune', description: 'Passive: advantage on Wisdom (Insight) checks and darkvision out to 120 ft. Invoke (reaction): when a creature you can see ends its turn within 30 ft of you, it makes a WIS save or is charmed by you for 1 minute: its speed is 0 and it is incapacitated (it repeats the save at the end of each of its turns).' },
  { slug: 'storm', name: 'Storm Rune', minLevel: 7, description: 'Passive: advantage on Intelligence (Arcana) checks, and you can\'t be surprised while you aren\'t incapacitated. Invoke (bonus action, 1 minute): when you or another creature you can see within 60 ft makes an attack roll, saving throw, or ability check, you can use your reaction to give the roll advantage or disadvantage.' },
]

// ── Hunter subclass feature choices ───────────────────────────────────────

export interface HunterChoiceDef {
  slug: string
  name: string
  description: string
}

// ── Barbarian Totem Warrior choices ───────────────────────────────────────

export interface TotemAnimalDef {
  slug: string
  name: string
  tierDescs: Record<'spirit' | 'aspect' | 'attunement', string>
}

export const TOTEM_ANIMALS: TotemAnimalDef[] = [
  { slug: 'bear', name: 'Bear', tierDescs: {
    spirit: 'Resistance to all damage except psychic while raging.',
    aspect: 'Carrying capacity (maximum load and lift included) doubled; advantage on STR checks to push, pull, lift, or break objects.',
    attunement: 'While raging, any hostile creature within 5ft has disadvantage on attacks vs. targets other than you or another character with this feature (not if it can\'t see or hear you or can\'t be frightened).',
  }},
  { slug: 'eagle', name: 'Eagle', tierDescs: {
    spirit: 'While raging and not in heavy armor: other creatures have disadvantage on opportunity attacks against you, and you can Dash as a bonus action.',
    aspect: 'See up to 1 mile away, making out fine details as if no more than 100ft away. Dim light doesn\'t impose disadvantage on your Wisdom (Perception) checks.',
    attunement: 'While raging, a flying speed equal to your walking speed, in short bursts: you fall if you end your turn in the air with nothing else holding you aloft.',
  }},
  { slug: 'wolf', name: 'Wolf', tierDescs: {
    spirit: 'Allies have advantage on melee attack rolls vs. creatures within 5ft of you while raging.',
    aspect: 'Track at fast pace without penalty; move stealthily at normal pace.',
    attunement: 'While raging, bonus action to knock a Large or smaller creature prone on a hit.',
  }},
  { slug: 'elk', name: 'Elk', tierDescs: {
    spirit: '+15ft walking speed while raging and not in heavy armor.',
    aspect: 'Your travel pace is doubled, mounted or on foot, as is that of up to ten companions within 60ft while you aren\'t incapacitated.',
    attunement: 'While raging, bonus action during your move to pass through a Large or smaller creature\'s space: it makes a STR save (DC 8 + STR modifier + PB) or is knocked prone and takes 1d12 + STR modifier bludgeoning damage.',
  }},
  { slug: 'tiger', name: 'Tiger', tierDescs: {
    spirit: 'While raging, +10ft to your long jump distance and +3ft to your high jump distance.',
    aspect: 'Proficiency in two skills from Athletics, Acrobatics, Stealth, and Survival.',
    attunement: 'While raging, if you move at least 20ft in a straight line toward a Large or smaller target right before a melee weapon attack against it, you can make another melee weapon attack against it as a bonus action.',
  }},
]

// Tier keys match featuresChosen keys: 'totem-spirit' (L3), 'totem-aspect' (L6), 'totem-attunement' (L14)
export const TOTEM_TIER_LEVELS: Record<string, number> = {
  'totem-spirit': 3,
  'totem-aspect': 6,
  'totem-attunement': 14,
}

// ── Barbarian Storm Herald aura choices ───────────────────────────────────

export interface StormAuraDef {
  slug: string
  name: string
  description: string
  soulDesc: string
}

export const STORM_AURA_OPTIONS: StormAuraDef[] = [
  { slug: 'desert', name: 'Desert', description: 'Aura (10ft), when you rage and as a bonus action on later turns: every other creature in it takes 2 fire damage (3 at 5th level, 4 at 10th, 5 at 15th, 6 at 20th).', soulDesc: 'Fire resistance; no effects of extreme heat; as an action, set a flammable object no one wears or carries on fire.' },
  { slug: 'sea', name: 'Sea', description: 'Aura (10ft), when you rage and as a bonus action on later turns: one other creature you can see in it makes a DEX save (DC 8 + PB + CON modifier) or takes 1d6 lightning damage, half on a success (2d6 at 10th level, 3d6 at 15th, 4d6 at 20th).', soulDesc: 'Lightning resistance; breathe underwater; 30ft swim speed.' },
  { slug: 'tundra', name: 'Tundra', description: 'Aura (10ft), when you rage and as a bonus action on later turns: each creature of your choice in it gains 2 temporary hit points (3 at 5th level, 4 at 10th, 5 at 15th, 6 at 20th).', soulDesc: 'Cold resistance; no effects of extreme cold; as an action, turn a 5ft cube of water you touch to ice for 1 minute.' },
]

// ── Monk Way of the Four Elements disciplines ──────────────────────────────

export interface FourElementsDisciplineDef {
  slug: string
  name: string
  ki: string
  description: string
  /** Monk level the discipline can first be learned at (none = 3rd). */
  level?: number
}

export const FOUR_ELEMENTS_DISCIPLINES: FourElementsDisciplineDef[] = [
  { slug: 'breath-of-winter', name: 'Breath of Winter', ki: '6 ki', level: 17, description: 'Cast Cone of Cold.' },
  { slug: 'clench-of-north-wind', name: 'Clench of the North Wind', ki: '3 ki', level: 6, description: 'Cast Hold Person.' },
  { slug: 'eternal-mountain-defense', name: 'Eternal Mountain Defense', ki: '5 ki', level: 17, description: 'Cast Stoneskin on yourself.' },
  { slug: 'fangs-of-fire-snake', name: 'Fangs of the Fire Snake', ki: '1 ki', description: 'When you take the Attack action: your unarmed strikes reach 10ft further for the rest of the turn and deal fire damage instead of bludgeoning. Spend 1 more ki when one hits to deal an extra 1d10 fire damage.' },
  { slug: 'fist-of-four-thunders', name: 'Fist of Four Thunders', ki: '2 ki', description: 'Cast Thunderwave.' },
  { slug: 'fist-of-unbroken-air', name: 'Fist of Unbroken Air', ki: '2 ki', description: 'Action: a creature within 30ft makes a STR save (your Ki save DC). On a failure, 3d10 bludgeoning damage (+1d10 per extra ki spent), and you can push it up to 20ft away and knock it prone; on a success, half damage only.' },
  { slug: 'flames-of-the-phoenix', name: 'Flames of the Phoenix', ki: '4 ki', level: 11, description: 'Cast Fireball.' },
  { slug: 'gong-of-the-summit', name: 'Gong of the Summit', ki: '3 ki', level: 6, description: 'Cast Shatter.' },
  { slug: 'mist-stance', name: 'Mist Stance', ki: '4 ki', level: 11, description: 'Cast Gaseous Form on yourself.' },
  { slug: 'ride-the-wind', name: 'Ride the Wind', ki: '4 ki', level: 11, description: 'Cast Fly on yourself.' },
  { slug: 'river-of-hungry-flame', name: 'River of Hungry Flame', ki: '5 ki', level: 17, description: 'Cast Wall of Fire.' },
  { slug: 'rush-of-the-gale-spirits', name: 'Rush of the Gale Spirits', ki: '2 ki', description: 'Cast Gust of Wind.' },
  { slug: 'shape-the-flowing-river', name: 'Shape the Flowing River', ki: '1 ki', description: 'Action: choose an area of ice or water no larger than 30ft on a side within 120ft. Turn water to ice and back, and reshape the ice: raise or lower it, dig or fill a trench, raise or flatten a wall, or form a pillar, by up to half the area\'s largest side. You can\'t trap or injure a creature with it.' },
  { slug: 'sweeping-cinder-strike', name: 'Sweeping Cinder Strike', ki: '2 ki', description: 'Cast Burning Hands.' },
  { slug: 'water-whip', name: 'Water Whip', ki: '2 ki', description: 'Bonus action: a creature you can see within 30ft makes a DEX save (your Ki save DC). On a failure, 3d10 bludgeoning damage (+1d10 per extra ki spent), and you can knock it prone or pull it up to 25ft closer; on a success, half damage only.' },
  { slug: 'wave-of-rolling-earth', name: 'Wave of Rolling Earth', ki: '6 ki', level: 17, description: 'Cast Wall of Stone.' },
]

export const HUNTER_CHOICES: Record<number, HunterChoiceDef[]> = {
  3: [
    { slug: 'colossus-slayer', name: 'Colossus Slayer', description: 'Once per turn, deal an extra 1d8 damage when you hit a creature that is below its hit point maximum.' },
    { slug: 'giant-killer', name: 'Giant Killer', description: 'Reaction: when a Large or larger creature within 5ft hits or misses you with an attack, attack it immediately after, if you can see it.' },
    { slug: 'horde-breaker', name: 'Horde Breaker', description: 'Once on each of your turns when you make a weapon attack, make another attack with the same weapon against a different creature within 5ft of the original target and within your weapon\'s range.' },
  ],
  7: [
    { slug: 'escape-the-horde', name: 'Escape the Horde', description: 'Opportunity attacks against you are made with disadvantage.' },
    { slug: 'multiattack-defense', name: 'Multiattack Defense', description: 'When a creature hits you, gain +4 AC against all subsequent attacks from that creature this turn.' },
    { slug: 'steel-will', name: 'Steel Will', description: 'Advantage on saving throws against being frightened.' },
  ],
  11: [
    { slug: 'volley', name: 'Volley', description: 'Action: make a ranged attack against any number of creatures within 10ft of a point you can see within your weapon\'s range, with ammunition and a separate attack roll for each.' },
    { slug: 'whirlwind-attack', name: 'Whirlwind Attack', description: 'Action: make a melee attack against any number of creatures within 5ft of you, with a separate attack roll for each.' },
  ],
  15: [
    { slug: 'evasion', name: 'Evasion', description: 'When an effect lets you make a DEX save to take only half damage, you take no damage on a success and only half on a failure.' },
    { slug: 'stand-against-the-tide', name: 'Stand Against the Tide', description: 'Reaction: when a hostile creature misses you with a melee attack, force it to repeat the same attack against another creature (other than itself) of your choice.' },
    { slug: 'uncanny-dodge', name: 'Uncanny Dodge', description: 'Reaction: when an attacker you can see hits you with an attack, halve the attack\'s damage against you.' },
  ],
}
