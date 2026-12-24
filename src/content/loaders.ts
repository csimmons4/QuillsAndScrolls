import { z } from 'zod'

const BASE = '/data/wikidot'

async function loadJson<T>(name: string): Promise<T[]> {
  try {
    const res = await fetch(`${BASE}/${name}.json`)
    if (!res.ok) return []
    return res.json()
  } catch {
    return []
  }
}

const SourceSchema = z.object({
  site: z.string(),
  license: z.string(),
  url: z.string(),
  book: z.string().optional(),   // "Player's Handbook", "Xanathar's Guide to Everything"
})

const ABILITY_VALUES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Normalize a spell's `classes` array into canonical lowercase slugs.
 *  Scraper output sometimes looks like ["Wizard (Tasha's)", "Cleric"] — strip
 *  parenthetical suffixes and lowercase so consumers can do `.includes('wizard')`. */
export function normalizeClassList(arr: string[]): string[] {
  return arr
    .map(c => c.toLowerCase().replace(/\s*\(.*?\)/g, '').trim())
    .filter(Boolean)
}

// ── Spell schema ────────────────────────────────────────────────────────────

const SpellComponentsSchema = z.object({
  v: z.boolean(),
  s: z.boolean(),
  m: z.boolean(),
  materialText: z.string().optional(),
})

const SpellSavingThrowSchema = z.object({
  ability: z.enum(ABILITY_VALUES),
  effectOnSave: z.enum(['half', 'none', 'negates']),
})

const SpellDamageSchema = z.object({
  dice: z.string(),
  type: z.string(),
  addMod: z.boolean().optional(),   // + the spellcasting ability modifier (Green-Flame Blade's leaping fire)
  note: z.string().optional(),      // who or when ("a second creature within 5 ft")
})

const SpellAreaSchema = z.object({
  shape: z.enum(['cone', 'sphere', 'cube', 'line', 'cylinder']),
  size: z.number(),
})

export const SpellSchema = z.object({
  slug: z.string(),
  name: z.string(),
  level: z.number(),
  school: z.string(),
  castingTime: z.string(),
  range: z.string(),
  components: z.string(),
  duration: z.string(),
  description: z.string(),
  higherLevels: z.string().optional(),
  classes: z.array(z.string()).default([]),
  source: SourceSchema,

  // Enrichment fields (all optional — populated by overlay or post-parse derivation)
  classLists: z.array(z.string()).optional(),
  ritual: z.boolean().optional(),
  concentration: z.boolean().optional(),
  componentsParsed: SpellComponentsSchema.optional(),
  damage: SpellDamageSchema.optional(),
  /** Damage of another type the spell deals too (Flame Strike's radiant, Ice Storm's cold) */
  damageAlso: z.array(SpellDamageSchema).optional(),
  savingThrow: SpellSavingThrowSchema.optional(),
  attackRoll: z.enum(['melee', 'ranged']).optional(),
  area: SpellAreaSchema.optional(),
}).transform(spell => ({
  ...spell,
  classLists: spell.classLists && spell.classLists.length > 0
    ? spell.classLists
    : normalizeClassList(spell.classes),
}))

export type SpellDef = z.infer<typeof SpellSchema>

// ── Feat schema ─────────────────────────────────────────────────────────────

export const FeatSpellSchema = z.object({
  slug: z.string(),
  name: z.string(),
  level: z.number(),
  usesPerLongRest: z.number().optional(),
  minLevel: z.number().optional(),   // character level the spell is gained at (racial "once you reach 3rd level")
  castLevel: z.number().optional(),  // cast with a slot of this level (Tiefling: Hellish Rebuke as a 2nd-level spell)
  // What a race's spell is cast with (Tiefling: CHA), or `any`: INT, WIS or CHA as the player picks
  // (the Monsters of the Multiverse races, featuresChosen `race-spell-ability`)
  ability: z.union([z.enum(ABILITY_VALUES), z.literal('any')]).optional(),
  shortRest: z.boolean().optional(),  // its free cast comes back on a short rest too (Firbolg Magic)
})
export type FeatSpell = z.infer<typeof FeatSpellSchema>

const FeatAbilityScoreIncreaseSchema = z.object({
  choose: z.number(),
  from: z.array(z.enum(ABILITY_VALUES)),
  max: z.number().optional(),
})

const FeatGrantsSpellsSchema = z.object({
  fromList: z.string().optional(),       // class slug whose spell list to draw from
  fromClassChoice: z.array(z.string()).optional(), // player picks one of these classes
  fromSchool: z.union([z.string(), z.array(z.string())]).optional(), // spell school filter: 'enchantment', or either of several
  attackRollOnly: z.boolean().optional(), // only spells that make an attack roll (Spell Sniper's cantrip)
  explicit: z.array(FeatSpellSchema).optional(),  // pre-decided spells (no chooser)
  count: z.number().default(0),          // spells to choose (non-cantrip)
  maxLevel: z.number().optional(),       // max spell level eligible
  cantripsCount: z.number().optional(),  // separate count for cantrips
  usesPerLongRest: z.number().optional(),// applies to chosen non-cantrips
  abilityForCasting: z.enum(ABILITY_VALUES).optional(),
  fromLists: z.array(z.string()).optional(),   // any of these classes' lists (Strixhaven Initiate's 1st-level spell)
  cantripsFrom: z.array(z.string()).optional(), // cantrips only from these slugs
  cantripsFromList: z.string().optional(),       // cantrips from this class's list (Divinely Favored's cleric cantrip)
  spellsFrom: z.array(z.string()).optional(),   // leveled spells only from these slugs
  minLevel: z.number().optional(),             // lowest spell level eligible (an Adept's 2nd-level spell)
})
export type FeatGrantsSpells = z.infer<typeof FeatGrantsSpellsSchema>

/** A limited use a feat gives (Lucky's luck points, Squire of Solamnia's Precise Strike) */
const FeatUseSchema = z.object({
  key: z.string(),
  name: z.string(),
  max: z.union([z.number(), z.literal('pb')]),  // 'pb' = your proficiency bonus
  recharge: z.enum(['short', 'long']),
  minLevel: z.number().optional(),   // gained at this character level (a race's, at 3rd or 5th)
})
export type FeatUse = z.infer<typeof FeatUseSchema>

/** A race's natural weapon (a tabaxi's claws, a minotaur's horns): an unarmed strike with its own
 *  damage, made with STR unless it says otherwise (a dhampir's bite uses CON) */
const NaturalWeaponSchema = z.object({ name: z.string(), damage: z.string(), damageType: z.string(), ability: z.enum(ABILITY_VALUES).optional() })
export type NaturalWeapon = z.infer<typeof NaturalWeaponSchema>

/** One option of a feat that makes you choose (Scion of the Outer Planes' plane, Strixhaven Initiate's college) */
const FeatOptionSchema = z.object({
  key: z.string(),
  name: z.string(),
  summary: z.string().optional(),
  grantsSpells: FeatGrantsSpellsSchema.optional(),  // replaces the feat's own
  grantedCantrips: z.array(FeatSpellSchema).optional(),
  grantedSpells: z.array(FeatSpellSchema).optional(),
  resistances: z.array(z.string()).optional(),
  notes: z.array(z.string()).optional(),
  uses: z.array(FeatUseSchema).optional(),
  spellAbility: z.enum(ABILITY_VALUES).optional(),   // the ability the feat's spells are cast with (Rune Shaper's)
  description: z.string().optional(),   // the option's rules, shown when hovering it (a maneuver, an invocation)
  /** Only for a character with this class at this level (Eldritch Adept: an invocation with a prerequisite, warlocks only) */
  requires: z.object({ classSlug: z.string(), level: z.number(), text: z.string() }).optional(),
})
export type FeatOption = z.infer<typeof FeatOptionSchema>

/** Proficiencies a feat gives. Counts are chosen on the feat's card (featProficiencySlots); the
 *  `…Fixed` ones come with it. None are stored on the character: featProficiencies() works them out. */
const FeatGrantsProficienciesSchema = z.object({
  skills: z.number().optional(),
  skillsFrom: z.array(z.string()).optional(),   // the skills may only come from these (Squat Nimbleness)
  skillsOrTools: z.number().optional(),         // any mix of skills and tools (Skilled)
  tools: z.number().optional(),
  toolKind: z.literal('artisan').optional(),    // artisan's tools only (Artificer Initiate)
  toolsFixed: z.array(z.string()).optional(),   // Chef's cook's utensils
  languagesFixed: z.array(z.string()).optional(),
  weapons: z.number().optional(),               // simple or martial weapons of the player's choice (Weapon Master)
  weaponsFixed: z.array(z.string()).optional(), // Gunner: Firearms
  armor: z.array(z.enum(['light', 'medium', 'heavy', 'shield'])).optional(),
  saves: z.object({ count: z.number() }).optional(),
  languages: z.number().optional(),
})

const FeatGrantsFeatureSchema = z.object({
  name: z.string(),
  description: z.string(),
})

export const FeatSchema = z.object({
  slug: z.string(),
  name: z.string(),
  prerequisite: z.string().optional(),
  description: z.string(),
  source: SourceSchema,

  // Enrichment fields:
  abilityScoreIncrease: FeatAbilityScoreIncreaseSchema.optional(),
  grantsSpells: FeatGrantsSpellsSchema.optional(),
  grantsFeature: z.array(FeatGrantsFeatureSchema).optional(),
  grantsProficiencies: FeatGrantsProficienciesSchema.optional(),
  repeatable: z.boolean().optional(),
  /** An option the player picks when taking the feat; saved as featuresChosen `featchoice-<slug>` */
  choice: z.object({ label: z.string(), options: z.array(FeatOptionSchema) }).optional(),
  /** Several options picked on the feat's card, as many as `count` (`half-pb`: half the proficiency
   *  bonus, rounded down): Rune Shaper's runes. Saved as featuresChosen `featpicks-<slug>` */
  picks: z.object({ label: z.string(), count: z.union([z.number(), z.literal('half-pb')]), options: z.array(FeatOptionSchema) }).optional(),
  /** The ability the feat's own spells are cast with (their save DC and attack on the Spells tab); a
   *  `choice` option can set it (Rune Shaper: INT, WIS or CHA) */
  spellAbility: z.enum(ABILITY_VALUES).optional(),
  /** A feat whose spells' ability the player decides: `any` of INT, WIS or CHA (Strixhaven Initiate),
   *  `increased`, the one its +1 went to (Fey Touched), or `sameAs` another feat's (the Adept of the
   *  Robes feats use Initiate of High Sorcery's). Saved as featuresChosen `featability-<slug>`. Read
   *  from the feat's text by mergeFeats. */
  spellAbilityChoice: z.union([z.literal('any'), z.literal('increased'), z.object({ sameAs: z.string() })]).optional(),
  uses: z.array(FeatUseSchema).optional(),

  // Passive bonuses (migrated from src/data/featEffects.ts → FeatEffect)
  initiativeBonus: z.number().optional(),
  speedBonus: z.number().optional(),
  passivePerceptionBonus: z.number().optional(),
  passiveInvestigationBonus: z.number().optional(),
  hpBonusPerLevel: z.number().optional(),
  naturalArmorBase: z.number().optional(),
  concentrationAdvantage: z.boolean().optional(),
  grantedCantrips: z.array(FeatSpellSchema).optional(),
  grantedSpells: z.array(FeatSpellSchema).optional(),
  resistances: z.array(z.string()).optional(),
  immunities: z.array(z.string()).optional(),
  conditionImmunities: z.array(z.string()).optional(),
  advantages: z.array(z.string()).optional(),
  grantedExpertise: z.number().optional(),
  notes: z.array(z.string()).optional(),
  grantedSkillProficiencies: z.array(z.string()).optional(),
  grantedSkillExpertise: z.array(z.string()).optional(),
})

export type FeatDef = z.infer<typeof FeatSchema>

// ── Item schema ─────────────────────────────────────────────────────────────

export const WeaponStatsSchema = z.object({
  damage: z.string(),
  damageType: z.string(),
  finesse: z.boolean().optional(),
  ranged: z.boolean().optional(),
  versatile: z.string().optional(),
  twoHanded: z.boolean().optional(),
  light: z.boolean().optional(),
  heavy: z.boolean().optional(),   // a Small creature attacks with it at disadvantage
  range: z.string().optional(),    // normal/long range in feet, "80/320": ammunition's, or a thrown weapon's
  thrown: z.boolean().optional(),
  reach: z.boolean().optional(),   // +5 ft to its reach
  loading: z.boolean().optional(),
  ammunition: z.boolean().optional(),
  reload: z.number().optional(),       // shots before it must be reloaded (a modern or futuristic firearm)
  burstFire: z.boolean().optional(),   // can spray a 10-foot cube instead (DC 15 DEX, ten shots)
  firearm: z.boolean().optional(),     // a DMG firearm: Firearms proficiency (Gunner, the giff) covers it
  label: z.string().optional(),
  weight: z.number().optional(),
})
export type WeaponStats = z.infer<typeof WeaponStatsSchema>

export const ArmorStatsSchema = z.object({
  acBase: z.number(),
  type: z.enum(['light', 'medium', 'heavy', 'shield']),
  stealthDisadvantage: z.boolean().optional(),
  minStrength: z.number().optional(),
  label: z.string().optional(),
  weight: z.number().optional(),
})
export type ArmorStats = z.infer<typeof ArmorStatsSchema>

/** Extra damage a magic weapon deals on a hit: `type` left out is the weapon's own; `when` is the condition, kept short */
const ExtraDamageSchema = z.array(z.object({
  dice: z.string(), type: z.string().optional(), when: z.string().optional(),
  belowHalfHp: z.boolean().optional(),   // only while below half your hit point maximum (Grovelthrash exalted)
}))
export type ExtraDamage = z.infer<typeof ExtraDamageSchema>[number]

export const ItemSchema = z.object({
  slug: z.string(),
  name: z.string(),
  type: z.string().default(''),
  typeDetail: z.string().optional(),            // "any sword", "light, medium, or heavy", "tattoo"
  rarity: z.string().default(''),
  attunement: z.boolean().default(false),
  attunementNote: z.string().optional(),        // "by a wizard", "by a creature of non-evil alignment"
  description: z.string().default(''),
  weight: z.number().optional(),
  cost: z.string().optional(),
  source: SourceSchema,

  // Enrichment fields (overlay-supplied)
  weaponStats: WeaponStatsSchema.optional(),
  armorStats: ArmorStatsSchema.optional(),
  /** A magic weapon's extra damage on a hit (Flame Tongue: 2d6 fire while ablaze) */
  extraDamage: ExtraDamageSchema.optional(),
  /** A magic weapon's bonus to attack and damage rolls (Holy Avenger's +3): read from its page by
   *  mergeItems ("You gain a +3 bonus to attack and damage rolls…") unless the overlay sets it */
  weaponBonus: z.number().optional(),
  /** Magic armor's or a shield's bonus to AC on top of its kind's (Elven Chain +1, Efreeti Chain +3):
   *  read from its page by mergeItems ("you gain a +1 bonus to AC") unless the overlay sets it. Only
   *  while attuned when it needs attunement. */
  armorBonus: z.number().optional(),
  /** Base AC while wearing no armor, plus DEX (Robe of the Archmagi: 15) */
  unarmoredAc: z.number().optional(),
  /** An item's charges, read from its page by mergeItems (itemCharges.ts) unless the overlay sets them
   *  (null: the page's charges aren't the item's). `regain`: all, a roll the player makes ('1d6 + 1')
   *  or a fixed number, at `at` (dawn when left out); `lastCharge`: what spending the last one does. */
  charges: z.object({
    max: z.number().int().min(1),
    // A number of charges the player rolls when the item is found ("1d8 + 1"); `max` is the most it can be
    roll: z.string().optional(),
    regain: z.union([z.literal('all'), z.number().int().min(1), z.string()]).optional(),
    at: z.enum(['dawn', 'dusk', 'midnight', 'long rest']).optional(),
    lastCharge: z.string().optional(),
  }).nullable().optional(),
  /** Properties a weapon can have beyond its own, several picked on its card (a moonblade's runes):
   *  each can make it finesse or thrown, add extra damage, or note what it does. Saved as the item's `properties`. */
  extraProperties: z.object({
    label: z.string(),
    options: z.array(z.object({
      key: z.string(), name: z.string(), note: z.string().optional(),
      finesse: z.boolean().optional(), thrown: z.string().optional(),   // thrown range, "20/60"
      extraDamage: ExtraDamageSchema.optional(),
    })),
  }).optional(),
  /** A weapon's bonus while its wielder has half their hit points or fewer (Bloodrage Greataxe's +2) */
  halfHpBonus: z.number().optional(),
  /** Armor that drops its kind's Stealth disadvantage and Strength requirement (Mithral Armor) */
  lightened: z.boolean().optional(),
  /** What a weapon that needs attunement still does without it (Hazirawn: +1 and 1d6 necrotic) */
  unattuned: z.object({ weaponBonus: z.number().optional(), extraDamage: ExtraDamageSchema.optional() }).optional(),
  /** A weapon that grows (a vestige's Dormant / Awakened / Exalted, Dragon's Wrath's Slumbering to
   *  Ascendant) or counts something (Rakdos Riteknife's souls). The player sets which on the item
   *  card (EquipmentItem `state`, the first until then); it replaces the weapon's bonus and extra damage. */
  states: z.object({
    label: z.string(),
    options: z.array(z.object({
      key: z.string(), name: z.string(), weaponBonus: z.number().optional(), extraDamage: ExtraDamageSchema.optional(),
      damageType: z.string().optional(),   // what it deals in this state (Duskcrusher's radiant head)
      speedMultiplier: z.number().optional(),   // a worn item switched on (Boots of Speed: walking speed ×2)
    })),
  }).optional(),

  // Passive effect fields — applied when the item is equipped
  acBonus: z.number().optional(),               // flat AC bonus (stacks with armor)
  requiresUnarmored: z.boolean().optional(),    // bonuses only apply with no armor or shield (Bracers of Defense)
  savingThrowBonus: z.number().optional(),       // bonus to all saving throws
  abilityCheckBonus: z.number().optional(),      // bonus to all ability checks (incl. skills)
  spellDCBonus: z.number().optional(),           // bonus to spell save DC
  spellAttackBonus: z.number().optional(),       // bonus to spell attack rolls
  abilityScoreOverride: z.record(z.string(), z.number()).optional(), // sets score to value when higher
  abilityScoreBonus: z.record(z.string(), z.number()).optional(),    // adds to score (capped at 20)
  grantedResistances: z.array(z.string()).optional(),
  grantedImmunities: z.array(z.string()).optional(),
  grantedConditionImmunities: z.array(z.string()).optional(),
  grantedSkillProficiencies: z.array(z.string()).optional(),
  grantedSkillExpertise: z.array(z.string()).optional(),
  // More passive effects, shown with the item's name as their source (itemBonuses.ts `defenses`)
  /** A resistance picked on the item's card (Ring of Resistance's damage type) or decided by a kind
   *  picked there (Dragon Scale Mail's dragon). Saved as the item's `state`; none until chosen. */
  resistanceChoice: z.object({
    label: z.string(),
    options: z.array(z.object({ key: z.string(), name: z.string(), resistance: z.string() })),
  }).optional(),
  /** Situational advantages, listed with the defences ("saving throws against spells") */
  advantages: z.array(z.string()).optional(),
  saveAdvantage: z.array(z.enum(ABILITY_VALUES)).optional(),        // marked on that save (Zephyr Armor: DEX)
  /** Advantage on a skill's checks, marked on the skill; `when` is the book's condition, in the hover text */
  skillAdvantage: z.array(z.object({ skill: z.string(), when: z.string().optional() })).optional(),
  initiativeAdvantage: z.boolean().optional(),                      // Sentinel Shield
  /** Other speeds (no `feet` = equal to the walking speed); `when` is the condition (hood up, 4 hours a day) */
  speeds: z.array(z.object({ mode: z.enum(['fly', 'swim', 'climb']), feet: z.number().optional(), when: z.string().optional() })).optional(),
  walkSpeedMin: z.number().optional(),                               // Boots of Striding and Springing: 30 ft unless higher
  /** What the sheet can't apply itself, listed with the defences (Brooch of Shielding and Magic Missile) */
  notes: z.array(z.string()).optional(),
  weaponProficiencies: z.array(z.string()).optional(),               // Bracers of Archery: longbow and shortbow
  /** A bonus to damage with some weapons, by slug (Bracers of Archery: +2 with longbows and shortbows) */
  weaponDamageBonus: z.object({ weapons: z.array(z.string()), bonus: z.number() }).optional(),
  hpBonusPerLevel: z.number().optional(),                            // while attuned (Berserker Axe: +1 per level)
  /** A manual or tome: reading it (on its card) raises this score by 2, and its maximum */
  readIncrease: z.enum(ABILITY_VALUES).optional(),

  // Potions & oils (overlay-supplied) — consumed with a Drink button instead of equipped.
  // `effect` is the short badge on the inventory row; `healing` is a dice formula the
  // player rolls physically and types in. Potions with a `duration` (label + length in
  // minutes; the maximum for rolled durations) go into the sheet's Active Potions box.
  potion: z.object({
    effect: z.string(),
    healing: z.string().optional(),
    duration: z.object({ label: z.string(), minutes: z.number() }).optional(),
    // What the potion lets you do while active (Fire Breath's exhale, Mind Control's Dominate…).
    // DCs are the potion's own, not the drinker's.
    action: z.object({
      name: z.string(),
      timing: z.string(),
      range: z.string().optional(),
      save: z.object({ ability: z.enum(ABILITY_VALUES), dc: z.number() }).optional(),
      damage: z.string().optional(),
      onSave: z.string().optional(),
      text: z.string().optional(),
    }).optional(),
    uses: z.number().optional(),               // limited uses; the effect ends when they're spent
    note: z.string().optional(),               // rules reminder shown while active
    abilityOverride: z.record(z.string(), z.number()).optional(), // sets the score while active, if higher
    hpMaxMultiplier: z.number().optional(),    // Giant Size doubles max HP (and current HP when drunk)
    tempHp: z.number().optional(),             // temporary HP gained when drunk (Heroism)
    // Effects applied to the sheet while the potion is running (see potionEffects.ts)
    acBonus: z.number().optional(),                       // Speed (Haste) +2
    speedMultiplier: z.number().optional(),               // Speed (Haste) ×2
    extraSpeeds: z.array(z.object({
      mode: z.enum(['fly', 'swim', 'climb']),
      feet: z.number().optional(),                        // omitted = equal to your walking speed
      hover: z.boolean().optional(),
    })).optional(),
    saveAdvantage: z.array(z.enum(ABILITY_VALUES)).optional(),
    saveDisadvantage: z.array(z.enum(ABILITY_VALUES)).optional(),
    checkAdvantage: z.array(z.enum(ABILITY_VALUES)).optional(),     // ability checks (skills) using these
    checkDisadvantage: z.array(z.enum(ABILITY_VALUES)).optional(),
    rollBonusDice: z.string().optional(),                 // Bless: added to attack rolls and saves
    asSpell: z.enum(['bless', 'haste']).optional(),       // the spell it is (Heroism, Speed): the same spell on you doesn't add twice
    weaponDamageDice: z.string().optional(),              // Enlarge '+1d4' / Reduce '−1d4'
    resistances: z.array(z.string()).optional(),
    conditionImmunities: z.array(z.string()).optional(),
    advantages: z.array(z.string()).optional(),           // situational advantages, listed under Defenses
    conditions: z.array(z.string()).optional(),           // conditions you have while it lasts (Invisible)
    // A choice made when drinking: a damage type (Resistance) or which weapon to coat (Sharpness)
    choice: z.object({ kind: z.enum(['damageType', 'weapon']), label: z.string(), options: z.array(z.string()).optional() }).optional(),
    weaponBonus: z.number().optional(),                   // +N to hit and damage with the chosen weapon
    onDrink: z.object({
      removeConditions: z.array(z.string()).optional(),   // Elixir of Health, Vitality
      clearExhaustion: z.boolean().optional(),            // Vitality
      // Damage on drinking (Poison): rolled by the player; a failed save adds a condition and
      // `ongoingDice` d-dice of damage each turn, shrinking by one per successful save.
      damage: z.object({
        dice: z.string(), type: z.string(),
        save: z.object({ ability: z.enum(ABILITY_VALUES), dc: z.number() }),
        failCondition: z.string().optional(),
        ongoingDice: z.number().optional(),
      }).optional(),
    }).optional(),
  }).optional(),
})
export type ItemDef = z.infer<typeof ItemSchema>

// ── Race schema ─────────────────────────────────────────────────────────────

// Tools the player picks for a race: artisan's tools (Mark of Making), any tool (Warforged), one of a
// list (`from`: the dwarf's smith's, brewer's or mason's tools), or a skill or a tool (Decadent Mastery)
export const RaceToolChoiceSchema = z.object({
  label: z.string(),
  kind: z.enum(['artisan', 'any', 'skill-or-tool']).optional(),
  from: z.array(z.string()).optional(),
  count: z.number().optional(),            // default 1
})
export type RaceToolChoice = z.infer<typeof RaceToolChoiceSchema>
// Weapons the player picks for a race (the hobgoblin's two martial weapons)
export const RaceWeaponChoiceSchema = z.object({ label: z.string(), count: z.number(), kind: z.literal('martial') })
export type RaceWeaponChoice = z.infer<typeof RaceWeaponChoiceSchema>

const SubraceSchema = z.object({
  slug: z.string(),
  name: z.string(),
  traits: z.array(z.string()).default([]),
  abilityBonuses: z.record(z.string(), z.number()).optional(),
  grantedCantrip: z.string().optional(),   // class slug (e.g. 'wizard' → pick one)
  grantedSpells: z.array(FeatSpellSchema).optional(),
  hpBonusPerLevel: z.number().optional(),  // e.g. Hill Dwarf's Dwarven Toughness
  speed: z.number().optional(),            // replaces the race's walking speed (Wood Elf's Fleet of Foot)
  grantedWeapons: z.array(z.string()).optional(),
  grantedArmor: z.array(z.string()).optional(),
  grantedTools: z.array(z.string()).optional(),
  extraLanguages: z.number().optional(),   // languages of the player's choice
  expandedSpells: z.array(z.string()).optional(),  // a dragonmark's Spells of the Mark (slugs)
  uses: z.array(FeatUseSchema).optional(),           // limited uses (an aasimar's Radiant Soul)
  resistances: z.array(z.string()).optional(),       // added to the race's (Stout Resilience)
  advantages: z.array(z.string()).optional(),        // added to the race's (Duergar Resilience)
})

export const RaceSchema = z.object({
  slug: z.string(),
  name: z.string(),
  size: z.string().optional(),
  speed: z.number().default(30),
  traits: z.array(z.string()).default([]),
  languages: z.array(z.string()).default([]),
  proficiencies: z.array(z.string()).default([]),
  source: SourceSchema,

  // Enrichment fields (populated by overlay — scraped data lacks all of these):
  category: z.enum(['Common', 'Uncommon', 'Exotic']).optional(),
  abilityBonuses: z.record(z.string(), z.number()).optional(),
  subraces: z.array(SubraceSchema).optional(),
  uses: z.array(FeatUseSchema).optional(),                 // limited uses, tracked like class resources (Relentless Endurance)
  naturalWeapons: z.array(NaturalWeaponSchema).optional(), // attack rows of their own
  initiativePb: z.boolean().optional(),                    // adds the proficiency bonus to initiative (Hare-Trigger)
  chooseAbilityBonuses: z.number().optional(),
  onlyTwoAndOne: z.boolean().optional(),   // chooseAbilityBonuses 3 without the newer books' +1 to three scores (the owlin's page)
  bonusSkills: z.number().optional(),
  grantsFeat: z.boolean().optional(),
  hasDraconicAncestry: z.boolean().optional(),
  hasVariant: z.boolean().optional(),
  skillChoices: z.object({ count: z.number(), from: z.array(z.string()) }).optional(),
  grantedSkills: z.array(z.string()).optional(),
  grantedTools: z.array(z.string()).optional(),
  toolChoice: RaceToolChoiceSchema.optional(),
  grantedWeapons: z.array(z.string()).optional(),  // e.g. Dwarven Combat Training
  weaponChoice: RaceWeaponChoiceSchema.optional(),
  grantedArmor: z.array(z.string()).optional(),
  grantedLanguages: z.array(z.string()).optional(),
  // Base AC without armor: base + DEX (Lizardfolk 13), or + another ability (Loxodon 12 + CON)
  naturalArmor: z.object({ base: z.number(), addDex: z.boolean(), ability: z.enum(ABILITY_VALUES).optional() }).optional(),
  acBonus: z.number().optional(),   // added to AC whatever is worn (Warforged's Integrated Protection +1)
  resistances: z.array(z.string()).optional(),
  immunities: z.array(z.string()).optional(),
  conditionImmunities: z.array(z.string()).optional(),
  advantages: z.array(z.string()).optional(),
  grantedSpells: z.array(FeatSpellSchema).optional(),
  hpBonusPerLevel: z.number().optional(),
  // feet omitted = equal to the walking speed; notInMediumArmor = not in medium or heavy armor (flight)
  extraSpeeds: z.array(z.object({ mode: z.enum(['fly', 'swim', 'climb']), feet: z.number().optional(), notInHeavyArmor: z.boolean().optional(), notInMediumArmor: z.boolean().optional() })).optional(),
  expandedSpells: z.array(z.string()).optional(),  // spells added to a spellcaster's class list (a dragonmark variant)
})

export type RaceDef = z.infer<typeof RaceSchema>

// ── Background schema ────────────────────────────────────────────────────────

const BackgroundSectionSchema = z.object({ name: z.string(), description: z.string().default('') })

/** A variant of a background (the criminal's Spy, the city watch's Investigator): what it changes */
const BackgroundVariantSchema = z.object({
  slug: z.string(),
  name: z.string(),
  /** The page section describing it; merge.ts copies its text into `description` */
  section: z.string().optional(),
  description: z.string().optional(),
  gains: z.array(z.string()),
  givesUp: z.array(z.string()),
  /** A different feature (a section of the page: "Retainers", "Bad Reputation"); merge.ts fills `feature` */
  featureName: z.string().optional(),
  feature: z.object({ name: z.string(), description: z.string() }).optional(),
  skillProficiencies: z.array(z.string()).optional(),
  toolProficiencies: z.array(z.string()).optional(),
  languages: z.number().optional(),
  /** Equipment swapped: the item starting with `from` becomes `to` */
  equipment: z.array(z.object({ from: z.string(), to: z.array(z.string()) })).optional(),
})
export type BackgroundVariant = z.infer<typeof BackgroundVariantSchema>

export const BackgroundSchema = z.object({
  slug: z.string(),
  name: z.string(),
  book: z.string().optional(),
  skillProficiencies: z.array(z.string()).default([]),
  toolProficiencies: z.array(z.string()).default([]).transform(
    arr => arr.filter(t => t.toLowerCase() !== 'none')
  ),
  languages: z.number().default(0),
  startingEquipment: z.array(z.string()).default([]),
  feature: z.object({ name: z.string(), description: z.string() })
    .default({ name: '', description: '' }),
  personalityTraits: z.array(z.string()).default([]),
  ideals: z.array(z.string()).default([]),
  bonds: z.array(z.string()).default([]),
  flaws: z.array(z.string()).default([]),
  /** Every headed section of the page (features, variants, …), for merge.ts to take features from */
  sections: z.array(BackgroundSectionSchema).default([]),
  /** Spells added to a spellcaster's class list (Ravnica guild spells, Strixhaven college spells) */
  expandedSpells: z.array(z.object({ level: z.number(), spells: z.array(z.string()) })).optional(),
  startingGold: z.number().default(0),
  source: SourceSchema,

  // Enrichment fields (overlay-supplied):
  grantsSpells: FeatGrantsSpellsSchema.optional(),
  /** Which section is the background's feature */
  featureName: z.string().optional(),
  /** Further sections that are features too (Ravnica's guild spells, the astral drifter's Longevity) */
  alsoFeatures: z.array(z.string()).optional(),
  /** `alsoFeatures` with their text, filled in by merge.ts */
  extraFeatures: z.array(BackgroundSectionSchema).default([]),
  /** A feat the background gives; with several slugs the player picks one. `choice` is made for the
   *  player: Magic Initiate's class (Astral Drifter), Strixhaven Initiate's college */
  grantsFeat: z.object({ slugs: z.array(z.string()), choice: z.string().optional() }).optional(),
  /** Skills the player picks (the Investigator's two of Insight, Investigation and Perception) */
  skillChoices: z.object({ count: z.number(), from: z.array(z.string()) }).optional(),
  /** Variants the player can take instead of the standard background (featuresChosen `background-variant`) */
  variants: z.array(BackgroundVariantSchema).optional(),
})

export type BackgroundDef = z.infer<typeof BackgroundSchema>

// ── Class schema ─────────────────────────────────────────────────────────────

const ClassFeatureSchema = z.object({
  level: z.number(),
  name: z.string(),
  description: z.string().default(''),
})

const SubclassSchema = z.object({
  slug: z.string(),
  name: z.string(),
  features: z.array(ClassFeatureSchema).default([]),
})

export const ClassSchema = z.object({
  slug: z.string(),
  name: z.string(),
  hitDie: z.number(),
  spellcastingAbility: z.string().optional(),
  saveProficiencies: z.array(z.string()).default([]),
  armorProficiencies: z.array(z.string()).default([]),
  weaponProficiencies: z.array(z.string()).default([]),
  toolProficiencies: z.array(z.string()).default([]),
  skillChoices: z.array(z.string()).default([]),
  numSkillChoices: z.number().default(0),
  startingEquipment: z.array(z.string()).default([]),
  features: z.array(ClassFeatureSchema).default([]),
  spellSlotTable: z.array(z.array(z.number())).optional(),
  subclasses: z.array(SubclassSchema).optional(),
  source: SourceSchema,
})

export type ClassDef = z.infer<typeof ClassSchema>
export type ClassFeature = z.infer<typeof ClassFeatureSchema>
export type SubclassDef = z.infer<typeof SubclassSchema>

export interface DataMeta {
  scrapedAt: string
  counts: Record<string, number>
}

export async function loadAllContent() {
  const [spells, items, races, classes, backgrounds, feats] = await Promise.all([
    loadJson<unknown>('spells'),
    loadJson<unknown>('items'),
    loadJson<unknown>('races'),
    loadJson<unknown>('classes'),
    loadJson<unknown>('backgrounds'),
    loadJson<unknown>('feats'),
  ])
  let meta: DataMeta | null = null
  try {
    const res = await fetch(`${BASE}/meta.json`)
    if (res.ok) meta = await res.json()
  } catch { /* no meta yet */ }
  return { spells, items, races, classes, backgrounds, feats, meta }
}
