import type { FeatSpell, FeatUse, NaturalWeapon, RaceToolChoice } from '../content/loaders'
import { DRAGONMARKS, type Dragonmark } from './dragonmarks'
import { MOTM_VERSIONS } from './motmRaces'
import { SKILLS } from '../character/model'

/** A speed other than walking that a race trait gives (Winged's flight, Aquatic Elf heritage's swimming) */
export interface ExtraSpeed {
  mode: 'fly' | 'swim' | 'climb'
  feet?: number                 // omitted: equal to the walking speed
  notInHeavyArmor?: boolean
  notInMediumArmor?: boolean    // not in medium or heavy armor (most flight)
}

/** Dragon families a dragonborn's ancestry can come from (Fizban's Treasury of Dragons) */
export type DragonFamily = 'chromatic' | 'metallic' | 'gem'

/**
 * One optional variant trait a sourcebook offers for a race (or one of the choices a race must
 * make, like a shifter's Shifting option): what the player gains, what it replaces (both shown in
 * the Creator), and the rules changes that follow on the sheet.
 */
export interface RaceVariantOption {
  slug: string
  name: string
  heritage?: string           // shown beside the name ("Dark Elf heritage")
  source?: string             // when it differs from the group's
  gains: string[]
  givesUp: string[]
  traits: string[]            // lines added to the race's traits on the sheet

  // What it takes away
  dropTraits?: string[]       // race and subrace traits starting with these
  dropBonusSkills?: boolean   // the Half-Elf's Skill Versatility
  dropGrantedSkills?: boolean // the Half-Orc's Menacing
  dropResistances?: boolean   // the Dragonborn's resistance from their ancestry
  dropSpells?: string[] | 'all'  // innate spells it replaces (Hellfire: Hellish Rebuke only)

  /** A whole other version of the race (Monsters of the Multiverse): everything the race and its
   *  subrace give is dropped, traits, spells, skills, proficiencies, resistances, speeds and natural
   *  armor included, and the option's own take their place */
  replacesRace?: boolean
  size?: string               // replaces the race's ("Small or Medium" lets the player choose)
  naturalArmor?: { base: number; addDex: boolean }
  grantedSkills?: string[]    // added to the race's (Goliath: Athletics)
  uses?: FeatUse[]            // limited uses it adds (Chromatic Warding from 5th level)
  naturalWeapons?: NaturalWeapon[]
  initiativePb?: boolean

  // What it adds or replaces
  abilityBonuses?: Record<string, number>  // replaces the race's and subrace's fixed increases...
  chooseAbilityBonuses?: number            // ...and the race's free ones (1: +1 to one other score; 3: +2 and +1, or +1 to three)
  grantedLanguages?: string[]              // replaces the race's
  speed?: number
  extraSpeeds?: ExtraSpeed[]
  grantedSpells?: FeatSpell[]
  grantedCantrip?: string     // the class list one cantrip is picked from
  cantripAbility?: string     // its casting ability, if not Intelligence
  cantripSpellAbility?: 'any' // the player picks INT, WIS or CHA for it (featuresChosen `race-spell-ability`)
  grantedWeapons?: string[]
  skillChoices?: { count: number; from: string[] }
  toolChoice?: RaceToolChoice   // tools picked in the Creator (Mark of Making's artisan's tools)
  advantages?: string[]
  resistances?: string[]
  expandedSpells?: string[]   // Spells of the Mark: added to a spellcaster's class list
  breath?: { shape: string }  // Fizban's breath weapon: replaces an attack, 1d10 scaling, PB uses per long rest
  dragonFamily?: DragonFamily // the ancestries it allows
}

/** A set of options the player picks at most one of (or exactly one, when `required`) */
export interface RaceVariantGroup {
  key: string                 // featuresChosen `race-variant-<key>` holds the chosen option's slug
  title: string
  source?: string             // when every option shares it
  intro: string
  standard: string            // what keeping the standard race means (unused when `required`)
  required?: boolean          // a choice the race always makes (Kobold Legacy), with no standard option
  changeable?: string         // when it can be changed later, on the sheet (an eladrin's season)
  subraces?: string[]         // offered only with these subraces
  options: RaceVariantOption[]
}

const SKILL_VERSATILITY = {
  givesUp: ['Skill Versatility: two skills of your choice'],
  dropTraits: ['Skill Versatility'],
  dropBonusSkills: true,
}

const INFERNAL_LEGACY = 'Infernal Legacy: Thaumaturgy, Hellish Rebuke from 3rd level and Darkness from 5th'

const WILDEMOUNT_DRAGONBORN = {
  source: 'Explorer’s Guide to Wildemount',
  givesUp: ['+2 Strength, +1 Charisma', 'Resistance to your ancestry’s damage type'],
  dropTraits: ['Damage Resistance'],
  dropResistances: true,
}

const BREATH_DICE = 'a 1d10 Dexterity save (2d10 at 5th level, 3d10 at 11th, 4d10 at 17th), proficiency bonus times per long rest'
const FIZBAN_DRAGONBORN = {
  source: 'Fizban’s Treasury of Dragons',
  givesUp: ['+2 Strength, +1 Charisma', 'The Player’s Handbook breath weapon (an action, 2d6, once per short rest)', 'Draconic as a set language'],
  dropTraits: ['Breath Weapon', 'Languages'],
  abilityBonuses: {},
  chooseAbilityBonuses: 3,
  grantedLanguages: ['Common', 'one language of your choice'],
}

/** A dragonmark taken as a variant: its traits and spells, plus what this race gives up for it */
function markOption(mark: Dragonmark, slug: string, o: Omit<RaceVariantOption, 'slug' | 'name' | 'traits' | 'source'>): RaceVariantOption {
  return {
    slug, name: mark.name, source: 'Eberron: Rising from the Last War', traits: mark.traits,
    ...o,
    grantedSpells: mark.grantedSpells,
    expandedSpells: mark.expandedSpells,
    gains: [...o.gains, 'Spells of the Mark: more spells on your class’s list, if you cast spells'],
  }
}
const HUMAN_ASI = { givesUp: ['+1 to every ability score'], dropTraits: ['All Ability Scores'] }
const FINDING_GAINS = ['+2 Wisdom, +1 Constitution', 'Darkvision 60 ft', 'A d4 on Perception and Survival checks', 'Hunter’s Mark once per long rest; Locate Object from 3rd level']

/** Variant traits and race choices by race slug, from the sourcebooks the race pages list them in */
export const RACE_VARIANTS: Record<string, RaceVariantGroup[]> = {
  human: [{
    key: 'human',
    title: 'Human Variants',
    intro: 'If your DM allows, a human can trade the +1 to every score for a feat (Variant Human) or for a dragonmark (Eberron).',
    standard: '+1 to every ability score',
    options: [
      {
        slug: 'variant', name: 'Variant Human', source: 'Player’s Handbook', ...HUMAN_ASI,
        gains: ['+1 to two ability scores of your choice', 'One skill proficiency of your choice', 'One feat of your choice'],
        traits: ['Variant Human: +1 to two ability scores, one skill and one feat, in place of +1 to every score'],
        abilityBonuses: {},
      },
      markOption(DRAGONMARKS.finding, 'mark-of-finding', {
        gains: FINDING_GAINS,
        givesUp: ['+1 to every ability score', 'Your extra language (you speak Common and Goblin)'],
        dropTraits: ['All Ability Scores', 'Extra Language'],
        abilityBonuses: { wis: 2, con: 1 },
        grantedLanguages: ['Common', 'Goblin'],
      }),
      markOption(DRAGONMARKS.handling, 'mark-of-handling', {
        gains: ['+2 Wisdom, +1 to one other score of your choice', 'A d4 on Animal Handling and Nature checks', 'Animal Friendship and Speak with Animals, each once per long rest'],
        ...HUMAN_ASI, abilityBonuses: { wis: 2 }, chooseAbilityBonuses: 1,
      }),
      markOption(DRAGONMARKS.making, 'mark-of-making', {
        gains: ['+2 Intelligence, +1 to one other score of your choice', 'A d4 on Arcana checks and checks with artisan’s tools', 'One type of artisan’s tools', 'The Mending cantrip, and Magic Weapon once per long rest'],
        ...HUMAN_ASI, abilityBonuses: { int: 2 }, chooseAbilityBonuses: 1,
        toolChoice: { label: 'Artisan’s Gift: one type of artisan’s tools', kind: 'artisan' },
      }),
      markOption(DRAGONMARKS.passage, 'mark-of-passage', {
        gains: ['+2 Dexterity, +1 to one other score of your choice', 'Walking speed 35 ft', 'A d4 on Acrobatics checks and land vehicle checks', 'Misty Step once per long rest'],
        ...HUMAN_ASI, abilityBonuses: { dex: 2 }, chooseAbilityBonuses: 1, speed: 35,
      }),
      markOption(DRAGONMARKS.sentinel, 'mark-of-sentinel', {
        gains: ['+2 Constitution, +1 Wisdom', 'A d4 on Insight and Perception checks', 'Shield once per long rest', 'Vigilant Guardian: take a hit meant for a creature next to you, once per long rest'],
        ...HUMAN_ASI, abilityBonuses: { con: 2, wis: 1 },
      }),
    ],
  }],

  'half-elf': [{
    key: 'half-elf',
    title: 'Half-Elf Variants',
    intro: 'A half-elf can trade Skill Versatility for a trait from their elf parent’s side (Sword Coast), or carry a dragonmark (Eberron), which also changes the ability scores.',
    standard: 'Skill Versatility: two skills of your choice',
    options: [
      {
        slug: 'elf-weapon-training', name: 'Elf Weapon Training', heritage: 'High or Wood Elf heritage', source: 'Sword Coast Adventurer’s Guide', ...SKILL_VERSATILITY,
        gains: ['Proficiency with the longsword, shortsword, shortbow and longbow'],
        traits: ['Elf Weapon Training (longsword, shortsword, shortbow, longbow)'],
        grantedWeapons: ['longswords', 'shortswords', 'shortbows', 'longbows'],
      },
      {
        slug: 'cantrip', name: 'Cantrip', heritage: 'High Elf heritage', source: 'Sword Coast Adventurer’s Guide', ...SKILL_VERSATILITY,
        gains: ['One cantrip of your choice from the wizard spell list, cast with Intelligence'],
        traits: ['Cantrip (one Wizard cantrip, INT-based)'],
        grantedCantrip: 'wizard',
      },
      {
        slug: 'fleet-of-foot', name: 'Fleet of Foot', heritage: 'Wood Elf heritage', source: 'Sword Coast Adventurer’s Guide', ...SKILL_VERSATILITY,
        gains: ['Walking speed 35 ft instead of 30 ft'],
        traits: ['Fleet of Foot (speed 35ft)'],
        speed: 35,
      },
      {
        slug: 'mask-of-the-wild', name: 'Mask of the Wild', heritage: 'Wood Elf heritage', source: 'Sword Coast Adventurer’s Guide', ...SKILL_VERSATILITY,
        gains: ['You can try to hide when only lightly obscured by foliage, heavy rain, falling snow, mist and other natural phenomena'],
        traits: ['Mask of the Wild (hide when only lightly obscured by nature)'],
      },
      {
        slug: 'drow-magic', name: 'Drow Magic', heritage: 'Dark Elf heritage', source: 'Sword Coast Adventurer’s Guide', ...SKILL_VERSATILITY,
        gains: ['The Dancing Lights cantrip', 'Faerie Fire once per long rest from 3rd level', 'Darkness once per long rest from 5th level', 'Charisma is the casting ability for them'],
        traits: ['Drow Magic (Dancing Lights → Faerie Fire (L3) → Darkness (L5), CHA-based)'],
        grantedSpells: [
          { slug: 'dancing-lights', name: 'Dancing Lights', level: 0, ability: 'cha' },
          { slug: 'faerie-fire',    name: 'Faerie Fire',    level: 1, usesPerLongRest: 1, minLevel: 3, ability: 'cha' },
          { slug: 'darkness',       name: 'Darkness',       level: 2, usesPerLongRest: 1, minLevel: 5, ability: 'cha' },
        ],
      },
      {
        slug: 'swim-speed', name: 'Swim Speed', heritage: 'Aquatic Elf heritage', source: 'Sword Coast Adventurer’s Guide', ...SKILL_VERSATILITY,
        gains: ['A swimming speed of 30 ft'],
        traits: ['Swim Speed (30ft)'],
        extraSpeeds: [{ mode: 'swim', feet: 30 }],
      },
      markOption(DRAGONMARKS.detection, 'mark-of-detection', {
        gains: ['+2 Wisdom, +1 to one other score of your choice', 'A d4 on Investigation and Insight checks', 'Detect Magic and Detect Poison and Disease, each once per long rest; See Invisibility from 3rd level'],
        givesUp: ['+2 Charisma, +1 to two other scores', 'Skill Versatility: two skills of your choice'],
        dropTraits: ['Skill Versatility'], dropBonusSkills: true,
        abilityBonuses: { wis: 2 }, chooseAbilityBonuses: 1,
      }),
      markOption(DRAGONMARKS.storm, 'mark-of-storm', {
        gains: ['+2 Charisma, +1 Dexterity', 'Lightning resistance', 'A d4 on Acrobatics checks and checks with navigator’s tools', 'The Gust cantrip, and Gust of Wind once per long rest from 3rd level'],
        givesUp: ['+1 to two scores of your choice', 'Skill Versatility: two skills of your choice'],
        dropTraits: ['Skill Versatility'], dropBonusSkills: true,
        abilityBonuses: { cha: 2, dex: 1 },
        resistances: ['lightning'],
      }),
    ],
  }],

  'half-orc': [{
    key: 'half-orc',
    title: 'Half-Orc Variant',
    source: 'Eberron: Rising from the Last War',
    intro: 'A half-orc with the Mark of Finding replaces every half-orc trait except speed and darkvision.',
    standard: '+2 Strength, +1 Constitution, Menacing, Relentless Endurance, Savage Attacks, and Orc as a language',
    options: [markOption(DRAGONMARKS.finding, 'mark-of-finding', {
      gains: FINDING_GAINS,
      givesUp: ['+2 Strength, +1 Constitution', 'Menacing (Intimidation)', 'Relentless Endurance', 'Savage Attacks', 'Orc (you speak Common and Goblin)'],
      dropTraits: ['Darkvision', 'Menacing', 'Relentless Endurance', 'Savage Attacks'],
      dropGrantedSkills: true,
      abilityBonuses: { wis: 2, con: 1 },
      grantedLanguages: ['Common', 'Goblin'],
    })],
  }],

  // Sword Coast Adventurer's Guide's variants are of the Player's Handbook tiefling (Asmodeus);
  // the other bloodlines have their own ability increases and legacies
  tiefling: [
    {
      key: 'tiefling-feral',
      title: 'Feral Tiefling',
      source: 'Sword Coast Adventurer’s Guide',
      intro: 'Swaps your ability score increase. You can take it along with one of the legacy variants below.',
      standard: '+2 Charisma, +1 Intelligence',
      subraces: ['standard', 'asmodeus'],
      options: [{
        slug: 'feral', name: 'Feral',
        gains: ['+2 Dexterity, +1 Intelligence'],
        givesUp: ['+2 Charisma, +1 Intelligence'],
        traits: ['Feral (+2 DEX, +1 INT in place of +2 CHA, +1 INT)'],
        abilityBonuses: { dex: 2, int: 1 },
      }],
    },
    {
      key: 'tiefling-legacy',
      title: 'Infernal Legacy',
      source: 'Sword Coast Adventurer’s Guide',
      intro: 'Devil’s Tongue, Hellfire and Winged each change your Infernal Legacy, so you can take only one.',
      standard: INFERNAL_LEGACY,
      subraces: ['standard', 'asmodeus'],
      options: [
        {
          slug: 'devils-tongue', name: 'Devil’s Tongue',
          gains: ['The Vicious Mockery cantrip', 'Charm Person once per long rest as a 2nd-level spell, from 3rd level', 'Enthrall once per long rest from 5th level'],
          givesUp: [INFERNAL_LEGACY],
          traits: ['Devil’s Tongue (Vicious Mockery → Charm Person as a 2nd-level spell (L3) → Enthrall (L5), CHA-based)'],
          dropTraits: ['Infernal Legacy'],
          dropSpells: 'all',
          grantedSpells: [
            { slug: 'vicious-mockery', name: 'Vicious Mockery', level: 0, ability: 'cha' },
            { slug: 'charm-person',    name: 'Charm Person',    level: 1, usesPerLongRest: 1, minLevel: 3, castLevel: 2, ability: 'cha' },
            { slug: 'enthrall',        name: 'Enthrall',        level: 2, usesPerLongRest: 1, minLevel: 5, ability: 'cha' },
          ],
        },
        {
          slug: 'hellfire', name: 'Hellfire',
          gains: ['Burning Hands once per long rest as a 2nd-level spell, from 3rd level'],
          givesUp: ['Hellish Rebuke (you keep Thaumaturgy and Darkness)'],
          traits: ['Infernal Legacy with Hellfire (Thaumaturgy → Burning Hands as a 2nd-level spell (L3) → Darkness (L5), CHA-based)'],
          dropTraits: ['Infernal Legacy'],
          dropSpells: ['hellish-rebuke'],
          grantedSpells: [{ slug: 'burning-hands', name: 'Burning Hands', level: 1, usesPerLongRest: 1, minLevel: 3, castLevel: 2, ability: 'cha' }],
        },
        {
          slug: 'winged', name: 'Winged',
          gains: ['Bat-like wings: a flying speed of 30 ft while you aren’t wearing heavy armor'],
          givesUp: [INFERNAL_LEGACY],
          traits: ['Winged (fly 30ft while not wearing heavy armor)'],
          dropTraits: ['Infernal Legacy'],
          dropSpells: 'all',
          extraSpeeds: [{ mode: 'fly', feet: 30, notInHeavyArmor: true }],
        },
      ],
    },
  ],

  dragonborn: [{
    key: 'dragonborn',
    title: 'Dragonborn Variants',
    intro: 'Other kinds of dragonborn: the draconblood and ravenite of Wildemount, and the chromatic, metallic and gem dragonborn of Fizban’s Treasury of Dragons.',
    standard: '+2 Strength, +1 Charisma, a 2d6 breath weapon once per short rest, and resistance to your ancestry’s damage type',
    options: [
      {
        slug: 'draconblood', name: 'Draconblood', ...WILDEMOUNT_DRAGONBORN,
        gains: ['+2 Intelligence, +1 Charisma', 'Darkvision 60 ft', 'Forceful Presence: advantage on one Intimidation or Persuasion check, once per long rest'],
        traits: ['Draconblood (Darkvision 60ft · Forceful Presence: advantage on an Intimidation or Persuasion check, 1/LR)'],
        abilityBonuses: { int: 2, cha: 1 },
      },
      {
        slug: 'ravenite', name: 'Ravenite', ...WILDEMOUNT_DRAGONBORN,
        gains: ['+2 Strength, +1 Constitution', 'Darkvision 60 ft', 'Vengeful Assault: when a creature in reach of your weapon damages you, attack it as a reaction, once per short rest'],
        traits: ['Ravenite (Darkvision 60ft · Vengeful Assault: reaction attack on a creature that damages you, 1/SR)'],
        abilityBonuses: { str: 2, con: 1 },
      },
      {
        slug: 'chromatic', name: 'Chromatic Dragonborn', ...FIZBAN_DRAGONBORN,
        gains: ['+2 to one ability score and +1 to another, your choice', 'A black, blue, green, red or white dragon ancestry', `Breath Weapon in place of one attack: a 30-ft line, ${BREATH_DICE}`, 'Chromatic Warding from 5th level: immune to your ancestry’s damage type for 1 minute, once per long rest', 'Common and one language of your choice'],
        traits: ['Chromatic Dragonborn: Breath Weapon replaces one attack (30ft line, 5ft wide), 1d10 scaling, PB uses per long rest · Chromatic Warding from 5th level (1 minute immunity to your ancestry’s damage type, 1/LR)'],
        uses: [{ key: 'chromatic-warding', name: 'Chromatic Warding', max: 1, recharge: 'long', minLevel: 5 }],
        breath: { shape: '30ft line, 5ft wide' },
        dragonFamily: 'chromatic',
      },
      {
        slug: 'metallic', name: 'Metallic Dragonborn', ...FIZBAN_DRAGONBORN,
        gains: ['+2 to one ability score and +1 to another, your choice', 'A brass, bronze, copper, gold or silver dragon ancestry', `Breath Weapon in place of one attack: a 15-ft cone, ${BREATH_DICE}`, 'Metallic Breath Weapon from 5th level: a second cone that incapacitates (CON save) or pushes 20 ft and knocks prone (STR save), once per long rest', 'Common and one language of your choice'],
        traits: ['Metallic Dragonborn: Breath Weapon replaces one attack (15ft cone), 1d10 scaling, PB uses per long rest · Metallic Breath Weapon from 5th level (Enervating: CON save or incapacitated; Repulsion: STR save or pushed 20ft and prone, 1/LR)'],
        uses: [{ key: 'metallic-breath-weapon', name: 'Metallic Breath Weapon', max: 1, recharge: 'long', minLevel: 5 }],
        breath: { shape: '15ft cone' },
        dragonFamily: 'metallic',
      },
      {
        slug: 'gem', name: 'Gem Dragonborn', ...FIZBAN_DRAGONBORN,
        gains: ['+2 to one ability score and +1 to another, your choice', 'An amethyst, crystal, emerald, sapphire or topaz dragon ancestry', `Breath Weapon in place of one attack: a 15-ft cone, ${BREATH_DICE}`, 'Psionic Mind: speak telepathically to a creature you can see within 30 ft', 'Gem Flight from 5th level: fly at your walking speed and hover for 1 minute, once per long rest', 'Common and one language of your choice'],
        traits: ['Gem Dragonborn: Breath Weapon replaces one attack (15ft cone), 1d10 scaling, PB uses per long rest · Psionic Mind (telepathy 30ft) · Gem Flight from 5th level (fly and hover for 1 minute, 1/LR)'],
        uses: [{ key: 'gem-flight', name: 'Gem Flight', max: 1, recharge: 'long', minLevel: 5 }],
        breath: { shape: '15ft cone' },
        dragonFamily: 'gem',
      },
    ],
  }],

  shifter: [{
    key: 'shifter',
    title: 'Shifting Option',
    source: 'Mordenkainen Presents: Monsters of the Multiverse',
    intro: 'Each time you shift you also get the benefit of one of these. Choose one.',
    standard: '',
    required: true,
    options: [
      { slug: 'beasthide', name: 'Beasthide', gains: ['1d6 extra temporary hit points when you shift', '+1 AC while shifted'], givesUp: [], traits: ['Beasthide (when you shift: +1d6 temporary HP, and +1 AC while shifted)'] },
      { slug: 'longtooth', name: 'Longtooth', gains: ['While shifted, a fang attack as a bonus action: 1d6 + Strength piercing'], givesUp: [], traits: ['Longtooth (while shifted: bonus action fang attack, 1d6 + STR piercing)'] },
      { slug: 'swiftstride', name: 'Swiftstride', gains: ['While shifted, +10 ft walking speed', 'A 10-ft reaction move when a creature ends its turn next to you'], givesUp: [], traits: ['Swiftstride (while shifted: +10ft speed, and a 10ft reaction move when a creature ends its turn within 5ft)'] },
      { slug: 'wildhunt', name: 'Wildhunt', gains: ['While shifted, advantage on Wisdom checks', 'No creature within 30 ft has advantage on attacks against you unless you’re incapacitated'], givesUp: [], traits: ['Wildhunt (while shifted: advantage on WIS checks; no advantage on attacks against you from within 30ft)'] },
    ],
  }],

  kobold: [{
    key: 'kobold',
    title: 'Kobold Legacy',
    source: 'Mordenkainen Presents: Monsters of the Multiverse',
    intro: 'Your connection to dragons shows in one of these ways. Choose one.',
    standard: '',
    required: true,
    options: [
      {
        slug: 'craftiness', name: 'Craftiness', gains: ['Proficiency in one of Arcana, Investigation, Medicine, Sleight of Hand or Survival'], givesUp: [],
        traits: ['Craftiness (one of Arcana, Investigation, Medicine, Sleight of Hand or Survival)'],
        skillChoices: { count: 1, from: ['arcana', 'investigation', 'medicine', 'sleightOfHand', 'survival'] },
      },
      {
        slug: 'defiance', name: 'Defiance', gains: ['Advantage on saving throws to avoid or end being frightened'], givesUp: [],
        traits: ['Defiance (advantage on saves against being frightened)'],
        advantages: ['Saving throws vs frightened'],
      },
      {
        slug: 'draconic-sorcery', name: 'Draconic Sorcery', gains: ['One cantrip of your choice from the sorcerer spell list, cast with Intelligence, Wisdom or Charisma'], givesUp: [],
        traits: ['Draconic Sorcery (one Sorcerer cantrip, cast with INT, WIS or CHA)'],
        grantedCantrip: 'sorcerer', cantripAbility: 'Intelligence, Wisdom or Charisma (choose one when you make the character)', cantripSpellAbility: 'any',
      },
    ],
  }],

  eladrin: [{
    key: 'eladrin-season',
    title: 'Season',
    source: 'Mordenkainen Presents: Monsters of the Multiverse',
    intro: 'Your season colours your mood and looks, and from 3rd level adds an effect to Fey Step. Any save it calls for is DC 8 + your proficiency bonus + your Intelligence, Wisdom or Charisma modifier.',
    standard: '',
    required: true,
    changeable: 'You can change your season when you finish a long rest.',
    options: [
      { slug: 'autumn', name: 'Autumn', gains: ['Peace and goodwill', 'From 3rd level, after you Fey Step up to two creatures within 10 ft must make a Wisdom save or be charmed for 1 minute'], givesUp: [], traits: ['Autumn (Fey Step from 3rd level: up to two creatures within 10ft, WIS save or charmed for 1 minute or until harmed)'] },
      { slug: 'winter', name: 'Winter', gains: ['Contemplation and dolor', 'From 3rd level, when you Fey Step one creature within 5 ft must make a Wisdom save or be frightened of you until the end of your next turn'], givesUp: [], traits: ['Winter (Fey Step from 3rd level: one creature within 5ft, WIS save or frightened until the end of your next turn)'] },
      { slug: 'spring', name: 'Spring', gains: ['Cheerfulness and celebration', 'From 3rd level, your Fey Step can teleport a willing creature within 5 ft instead of you'], givesUp: [], traits: ['Spring (Fey Step from 3rd level: teleport a willing creature within 5ft instead of you)'] },
      { slug: 'summer', name: 'Summer', gains: ['Boldness and aggression', 'From 3rd level, after you Fey Step creatures of your choice within 5 ft take fire damage equal to your proficiency bonus'], givesUp: [], traits: ['Summer (Fey Step from 3rd level: creatures of your choice within 5ft take fire damage equal to your proficiency bonus)'] },
    ],
  }],

  'astral-elf': [{
    key: 'astral-fire',
    title: 'Astral Fire',
    source: "Spelljammer: Astral Adventurer's Guide",
    intro: 'You know one of these cantrips. Intelligence, Wisdom or Charisma is your spellcasting ability for it (choose when you make the character).',
    standard: '',
    required: true,
    options: [
      { slug: 'dancing-lights', name: 'Dancing Lights', gains: ['The Dancing Lights cantrip'], givesUp: [], traits: ['Astral Fire (Dancing Lights cantrip)'], grantedSpells: [{ slug: 'dancing-lights', name: 'Dancing Lights', level: 0, ability: 'any' }] },
      { slug: 'light', name: 'Light', gains: ['The Light cantrip'], givesUp: [], traits: ['Astral Fire (Light cantrip)'], grantedSpells: [{ slug: 'light', name: 'Light', level: 0, ability: 'any' }] },
      { slug: 'sacred-flame', name: 'Sacred Flame', gains: ['The Sacred Flame cantrip'], givesUp: [], traits: ['Astral Fire (Sacred Flame cantrip)'], grantedSpells: [{ slug: 'sacred-flame', name: 'Sacred Flame', level: 0, ability: 'any' }] },
    ],
  }],

  'custom-lineage': [{
    key: 'variable-trait',
    title: 'Variable Trait',
    source: "Tasha's Cauldron of Everything",
    intro: 'You gain one of these options of your choice.',
    standard: '',
    required: true,
    options: [
      { slug: 'darkvision', name: 'Darkvision', gains: ['Darkvision with a range of 60 feet'], givesUp: [], traits: ['Darkvision 60ft'] },
      { slug: 'skill', name: 'Skill', gains: ['Proficiency in one skill of your choice'], givesUp: [], traits: ['Variable Trait (one skill of your choice)'],
        skillChoices: { count: 1, from: [...SKILLS] } },
    ],
  }],
}

// The Monsters of the Multiverse version of each race the app has from an older book (motmRaces.ts)
for (const [slug, group] of Object.entries(MOTM_VERSIONS)) RACE_VARIANTS[slug] = [group, ...(RACE_VARIANTS[slug] ?? [])]
