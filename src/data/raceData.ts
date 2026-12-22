import type { FeatSpell, FeatUse, NaturalWeapon, RaceToolChoice, RaceWeaponChoice } from '../content/loaders'
import { DRAGONMARKS, type Dragonmark } from './dragonmarks'
import type { DragonFamily, ExtraSpeed } from './raceVariants'
import type { Ability } from '../character/model'

export interface SubraceDef {
  slug: string
  name: string
  abilityBonuses: Partial<Record<string, number>>
  traits: string[]
  grantedCantrip?: string // e.g. high elf
  grantedSpells?: FeatSpell[]
  hpBonusPerLevel?: number
  speed?: number  // replaces the race's walking speed
  grantedWeapons?: string[]
  grantedArmor?: string[]
  grantedTools?: string[]
  extraLanguages?: number  // languages of the player's choice (High Elf's Extra Language)
  expandedSpells?: string[]  // a dragonmark's Spells of the Mark, added to a spellcaster's class list
  uses?: FeatUse[]           // limited uses the subrace gives (an aasimar's transformation)
  resistances?: string[]     // added to the race's (Stout Resilience)
  advantages?: string[]      // added to the race's (Duergar Resilience)
}

export type RaceCategory = 'Common' | 'Uncommon' | 'Exotic'

export interface RaceOptionsDef {
  category?: RaceCategory
  subraces?: SubraceDef[]
  abilityBonuses?: Partial<Record<string, number>>
  hasVariant?: boolean
  chooseAbilityBonuses?: number
  /** chooseAbilityBonuses 3 without the newer books' alternative of +1 to three scores */
  onlyTwoAndOne?: boolean
  /** Replaces the scraped size: a race modelled on its older book, where it was Medium, though the
   *  page's newer version (read first) lets the player choose Small or Medium */
  size?: string
  bonusSkills?: number
  grantsFeat?: boolean
  hasDraconicAncestry?: boolean
  traits?: string[]
  grantedSkills?: string[]
  skillChoices?: { count: number; from: string[] }
  grantedTools?: string[]
  toolChoice?: RaceToolChoice      // tools the player picks in the Creator (the dwarf's, the warforged's)
  grantedWeapons?: string[]  // weapon training (proficiency strings like 'longswords')
  weaponChoice?: RaceWeaponChoice  // weapons the player picks (the hobgoblin's two martial weapons)
  grantedArmor?: string[]
  grantedLanguages?: string[]
  speed?: number  // replaces the scraped walking speed (Grung 25)
  extraSpeeds?: ExtraSpeed[]
  naturalArmor?: { base: number; addDex: boolean; ability?: Ability }   // Loxodon: 12 + CON
  acBonus?: number                 // AC on top of whatever is worn (Warforged +1)
  uses?: FeatUse[]                 // limited uses (Relentless Endurance 1/LR, Rabbit Hop PB/LR)
  naturalWeapons?: NaturalWeapon[] // claws, horns, a bite: attack rows of their own
  initiativePb?: boolean           // adds the proficiency bonus to initiative (Hare-Trigger)
  resistances?: string[]
  immunities?: string[]
  conditionImmunities?: string[]
  advantages?: string[]
  grantedSpells?: FeatSpell[]
  hpBonusPerLevel?: number
}

const SPELL_NAMES: Record<string, string> = {
  'thaumaturgy': 'Thaumaturgy', 'friends': 'Friends', 'minor-illusion': 'Minor Illusion', 'ray-of-frost': 'Ray of Frost', 'mage-hand': 'Mage Hand',
  'hellish-rebuke': 'Hellish Rebuke', 'ray-of-sickness': 'Ray of Sickness', 'disguise-self': 'Disguise Self', 'charm-person': 'Charm Person',
  'armor-of-agathys': 'Armor of Agathys', 'tensers-floating-disk': "Tenser's Floating Disk", 'burning-hands': 'Burning Hands', 'searing-smite': 'Searing Smite',
  'darkness': 'Darkness', 'crown-of-madness': 'Crown of Madness', 'detect-thoughts': 'Detect Thoughts', 'suggestion': 'Suggestion',
  'invisibility': 'Invisibility', 'arcane-lock': 'Arcane Lock', 'flame-blade': 'Flame Blade', 'branding-smite': 'Branding Smite',
}

/**
 * A tiefling bloodline: +1 to one score (on top of the race's +2 CHA) and its legacy, a cantrip,
 * a 1st-level spell cast as a 2nd-level one from 3rd level and a 2nd-level spell from 5th
 * (Mephistopheles and Zariel cast theirs as 3rd-level spells), each once per long rest, with CHA.
 */
function tieflingBloodline(slug: string, name: string, ability: string, legacy: string, cantrip: string, first: string, second: string, secondCastLevel?: number): SubraceDef {
  const spell = (s: string) => SPELL_NAMES[s] ?? s
  return {
    slug, name,
    abilityBonuses: { [ability]: 1 },
    traits: [`${legacy}: ${spell(cantrip)} cantrip → ${spell(first)} (L3) → ${spell(second)} (L5), CHA-based`],
    grantedSpells: [
      { slug: cantrip, name: spell(cantrip), level: 0, ability: 'cha' },
      { slug: first,   name: spell(first),   level: 1, usesPerLongRest: 1, minLevel: 3, castLevel: 2, ability: 'cha' },
      { slug: second,  name: spell(second),  level: 2, usesPerLongRest: 1, minLevel: 5, ...(secondCastLevel ? { castLevel: secondCastLevel } : {}), ability: 'cha' },
    ],
  }
}

/** A dragonmark as a subrace (Eberron: Rising from the Last War): its +1, traits and spells */
function markSubrace(slug: string, mark: Dragonmark, abilityBonuses: Partial<Record<string, number>>): SubraceDef {
  return { slug, name: mark.name, abilityBonuses, traits: mark.traits, grantedSpells: mark.grantedSpells, expandedSpells: mark.expandedSpells }
}

export const RACE_OPTIONS: Record<string, RaceOptionsDef> = {
  human: {
    category: 'Common',
    abilityBonuses: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 },
    hasVariant: true,
    grantedLanguages: ['Common', 'one language of your choice'],
    traits: ['All Ability Scores +1', 'Extra Language'],
  },
  'half-elf': {
    category: 'Common',
    abilityBonuses: { cha: 2 },
    chooseAbilityBonuses: 2,
    bonusSkills: 2,
    grantedLanguages: ['Common', 'Elvish', 'one language of your choice'],
    conditionImmunities: ['magical sleep'],
    advantages: ['Saving throws vs charm'],
    traits: ['Darkvision 60ft', 'Fey Ancestry (immune to magical sleep, adv vs charm)', 'Skill Versatility (2 skill proficiencies of choice)', 'Extra Language'],
  },
  dragonborn: {
    category: 'Common',
    abilityBonuses: { str: 2, cha: 1 },
    hasDraconicAncestry: true,
    grantedLanguages: ['Common', 'Draconic'],
    traits: ['Draconic Ancestry (a kind of dragon, chosen with the race)', 'Breath Weapon (2d6 damage, DEX/CON save)', 'Damage Resistance (ancestry type)', 'Languages: Common, Draconic'],
  },
  elf: {
    category: 'Common',
    abilityBonuses: { dex: 2 },
    grantedSkills: ['perception'],
    grantedLanguages: ['Common', 'Elvish'],
    conditionImmunities: ['magical sleep'],
    advantages: ['Saving throws vs charm'],
    traits: ['Darkvision 60ft', 'Keen Senses (Perception proficiency)', 'Fey Ancestry (immune to magical sleep, adv vs charm)', 'Trance (4hr rest instead of 8hr)', 'Extra Language'],
    subraces: [
      {
        slug: 'high-elf',
        extraLanguages: 1,
        grantedWeapons: ['longswords', 'shortswords', 'shortbows', 'longbows'],
        name: 'High Elf',
        abilityBonuses: { int: 1 },
        traits: ['Elf Weapon Training (longsword, shortsword, shortbow, longbow)', 'Extra Language', 'Cantrip (one Wizard cantrip, INT-based)'],
        grantedCantrip: 'wizard',
      },
      {
        slug: 'wood-elf',
        grantedWeapons: ['longswords', 'shortswords', 'shortbows', 'longbows'],
        name: 'Wood Elf',
        abilityBonuses: { wis: 1 },
        speed: 35,
        traits: ['Elf Weapon Training (longsword, shortsword, shortbow, longbow)', 'Fleet of Foot (speed 35ft)', 'Mask of the Wild (hide in natural phenomena)'],
      },
      {
        slug: 'dark-elf',
        grantedWeapons: ['rapiers', 'shortswords', 'hand crossbows'],
        name: 'Dark Elf (Drow)',
        abilityBonuses: { cha: 1 },
        traits: ['Superior Darkvision 120ft', 'Sunlight Sensitivity (disadv in sunlight)', 'Drow Magic (Dancing Lights → Faerie Fire → Darkness, CHA-based)', 'Drow Weapon Training (rapier, shortsword, hand crossbow)'],
        grantedSpells: [
          { slug: 'dancing-lights', name: 'Dancing Lights', level: 0, ability: 'cha' },
          { slug: 'faerie-fire',    name: 'Faerie Fire',    level: 1, usesPerLongRest: 1, minLevel: 3, ability: 'cha' },
          { slug: 'darkness',       name: 'Darkness',       level: 2, usesPerLongRest: 1, minLevel: 5, ability: 'cha' },
        ],
      },
      {
        slug: 'eladrin',
        name: 'Eladrin',
        abilityBonuses: { int: 1 },
        traits: ['Fey Step (bonus action teleport 30ft, 1/SR)'],
        uses: [{ key: 'fey-step', name: "Fey Step", max: 1, recharge: 'short' }],
      },
      {
        slug: 'pallid-elf',
        name: 'Pallid Elf',
        abilityBonuses: { wis: 1 },
        traits: ['Incisive Sense (advantage on Investigation and Insight checks)', 'Blessing of the Moonweaver (Light cantrip → Sleep (L3) → Invisibility on yourself (L5), WIS-based)'],
        grantedSpells: [
          { slug: 'light',        name: 'Light',        level: 0, ability: 'wis' },
          { slug: 'sleep',        name: 'Sleep',        level: 1, usesPerLongRest: 1, minLevel: 3, ability: 'wis' },
          { slug: 'invisibility', name: 'Invisibility', level: 2, usesPerLongRest: 1, minLevel: 5, ability: 'wis' },
        ],
      },
      markSubrace('mark-of-shadow', DRAGONMARKS.shadow, { cha: 1 }),
    ],
  },
  dwarf: {
    grantedWeapons: ['battleaxes', 'handaxes', 'light hammers', 'warhammers'],
    category: 'Common',
    abilityBonuses: { con: 2 },
    grantedLanguages: ['Common', 'Dwarvish'],
    resistances: ['poison'],
    advantages: ['Saving throws vs poison'],
    toolChoice: { label: 'Tool Proficiency: smith’s tools, brewer’s supplies or mason’s tools', from: ["Smith's tools", "Brewer's supplies", "Mason's tools"] },
    traits: ['Darkvision 60ft', 'Dwarven Resilience (poison resistance, adv on poison saves)', 'Dwarven Combat Training (battleaxe, handaxe, light hammer, warhammer)', 'Tool Proficiency (smith, brewer, or mason tools)', 'Stonecunning (bonus History for stonework)', 'Speed not reduced by heavy armor'],
    subraces: [
      {
        slug: 'hill-dwarf',
        name: 'Hill Dwarf',
        abilityBonuses: { wis: 1 },
        traits: ['Dwarven Toughness (+1 HP per level)'],
        hpBonusPerLevel: 1,
      },
      {
        slug: 'mountain-dwarf',
        grantedArmor: ['light', 'medium'],
        name: 'Mountain Dwarf',
        abilityBonuses: { str: 2 },
        traits: ['Dwarven Armor Training (light & medium armor proficiency)'],
      },
      {
        slug: 'duergar',
        name: 'Duergar (Gray Dwarf)',
        abilityBonuses: { str: 1 },
        advantages: ['Saving throws vs illusions', 'Saving throws vs charmed', 'Saving throws vs paralyzed'],
        traits: ['Superior Darkvision 120ft', 'Duergar Resilience (adv vs illusions, charm, paralysis)', 'Duergar Magic (Enlarge self (L3) → Invisibility self (L5), each 1/LR, INT-based, not in direct sunlight)', 'Sunlight Sensitivity'],
        grantedSpells: [
          { slug: 'enlarge-reduce', name: 'Enlarge/Reduce', level: 2, usesPerLongRest: 1, minLevel: 3, ability: 'int' },
          { slug: 'invisibility', name: 'Invisibility', level: 2, usesPerLongRest: 1, minLevel: 5, ability: 'int' },
        ],
      },
      markSubrace('mark-of-warding', DRAGONMARKS.warding, { int: 1 }),
    ],
  },
  gnome: {
    category: 'Common',
    grantedLanguages: ['Common', 'Gnomish'],
    abilityBonuses: { int: 2 },
    advantages: ['INT/WIS/CHA saving throws vs magic'],
    traits: ['Darkvision 60ft', 'Gnome Cunning (adv on INT/WIS/CHA saving throws vs magic)'],
    subraces: [
      {
        slug: 'forest-gnome',
        name: 'Forest Gnome',
        abilityBonuses: { dex: 1 },
        traits: ['Natural Illusionist (Minor Illusion cantrip, INT-based)', 'Speak with Small Beasts'],
        grantedSpells: [
          { slug: 'minor-illusion', name: 'Minor Illusion', level: 0, ability: 'int' },
        ],
      },
      {
        slug: 'rock-gnome',
        grantedTools: ["Tinker's tools"],
        name: 'Rock Gnome',
        abilityBonuses: { con: 1 },
        traits: ["Artificer's Lore (double prof bonus on magical item History checks)", 'Tinker (craft tiny clockwork devices)'],
      },
      {
        slug: 'deep-gnome',
        name: 'Deep Gnome (Svirfneblin)',
        abilityBonuses: { dex: 1 },
        traits: ['Superior Darkvision 120ft', 'Stone Camouflage (adv on Stealth in rocky terrain)', 'Extra Language (Undercommon)'],
      },
      markSubrace('mark-of-scribing', DRAGONMARKS.scribing, { cha: 1 }),
    ],
  },
  halfling: {
    category: 'Common',
    grantedLanguages: ['Common', 'Halfling'],
    abilityBonuses: { dex: 2 },
    advantages: ['Saving throws vs frightened'],
    traits: ['Lucky (reroll 1s on attack rolls, ability checks, saves)', 'Brave (adv vs frightened)', 'Halfling Nimbleness (move through space of larger creatures)'],
    subraces: [
      {
        slug: 'lightfoot',
        name: 'Lightfoot Halfling',
        abilityBonuses: { cha: 1 },
        traits: ['Naturally Stealthy (hide behind larger creatures)'],
      },
      {
        slug: 'stout',
        name: 'Stout Halfling',
        abilityBonuses: { con: 1 },
        traits: ['Stout Resilience (poison resistance & adv on poison saves)'],
        resistances: ['poison'],
        advantages: ['Saving throws vs poison'],
      },
      {
        slug: 'ghostwise',
        name: 'Ghostwise Halfling',
        abilityBonuses: { wis: 1 },
        traits: ['Silent Speech (speak telepathically to one creature within 30ft that shares a language with you)'],
      },
      {
        slug: 'lotusden',
        name: 'Lotusden Halfling',
        abilityBonuses: { wis: 1 },
        traits: ['Children of the Woods (Druidcraft cantrip → Entangle (L3) → Spike Growth (L5), WIS-based)', 'Timberwalk (checks to track you have disadvantage; nonmagical plants and undergrowth cost no extra movement)'],
        grantedSpells: [
          { slug: 'druidcraft',   name: 'Druidcraft',   level: 0, ability: 'wis' },
          { slug: 'entangle',     name: 'Entangle',     level: 1, usesPerLongRest: 1, minLevel: 3, ability: 'wis' },
          { slug: 'spike-growth', name: 'Spike Growth', level: 2, usesPerLongRest: 1, minLevel: 5, ability: 'wis' },
        ],
      },
      markSubrace('mark-of-healing', DRAGONMARKS.healing, { wis: 1 }),
      markSubrace('mark-of-hospitality', DRAGONMARKS.hospitality, { cha: 1 }),
    ],
  },
  tiefling: {
    category: 'Common',
    grantedLanguages: ['Common', 'Infernal'],
    abilityBonuses: { cha: 2 },
    resistances: ['fire'],
    traits: ['Darkvision 60ft', 'Hellish Resistance (fire damage resistance)'],
    // Each bloodline has its own +1 and legacy (Player's Handbook: Asmodeus; the rest Mordenkainen's Tome of Foes)
    subraces: [
      tieflingBloodline('standard', 'Standard (Asmodeus)', 'int', 'Infernal Legacy', 'thaumaturgy', 'hellish-rebuke', 'darkness'),
      tieflingBloodline('asmodeus', 'Asmodeus Tiefling', 'int', 'Infernal Legacy', 'thaumaturgy', 'hellish-rebuke', 'darkness'),
      tieflingBloodline('baalzebul', 'Baalzebul Tiefling', 'int', 'Legacy of Maladomini', 'thaumaturgy', 'ray-of-sickness', 'crown-of-madness'),
      tieflingBloodline('dispater', 'Dispater Tiefling', 'dex', 'Legacy of Dis', 'thaumaturgy', 'disguise-self', 'detect-thoughts'),
      tieflingBloodline('fierna', 'Fierna Tiefling', 'wis', 'Legacy of Phlegethos', 'friends', 'charm-person', 'suggestion'),
      tieflingBloodline('glasya', 'Glasya Tiefling', 'dex', 'Legacy of Malbolge', 'minor-illusion', 'disguise-self', 'invisibility'),
      tieflingBloodline('levistus', 'Levistus Tiefling', 'con', 'Legacy of Stygia', 'ray-of-frost', 'armor-of-agathys', 'darkness'),
      tieflingBloodline('mammon', 'Mammon Tiefling', 'int', 'Legacy of Minauros', 'mage-hand', 'tensers-floating-disk', 'arcane-lock'),
      tieflingBloodline('mephistopheles', 'Mephistopheles Tiefling', 'int', 'Legacy of Cania', 'mage-hand', 'burning-hands', 'flame-blade', 3),
      tieflingBloodline('zariel', 'Zariel Tiefling', 'str', 'Legacy of Avernus', 'thaumaturgy', 'searing-smite', 'branding-smite', 3),
    ],
  },
  aasimar: {
    size: 'Medium',   // the older book's (the page's Monsters of the Multiverse version chooses)
    category: 'Uncommon',
    grantedLanguages: ['Common', 'Celestial'],
    abilityBonuses: { cha: 2 },
    resistances: ['necrotic', 'radiant'],
    traits: ['Darkvision 60ft', 'Celestial Resistance (necrotic & radiant resistance)', 'Healing Hands (touch heal = level HP, 1/LR)', 'Light Bearer (Light cantrip)'],
    uses: [{ key: 'healing-hands', name: "Healing Hands", max: 1, recharge: 'long' }],
    grantedSpells: [
      { slug: 'light', name: 'Light', level: 0, ability: 'cha' },
    ],
    subraces: [
      {
        slug: 'protector',
        name: 'Protector Aasimar',
        abilityBonuses: { wis: 1 },
        traits: ['Radiant Soul (1 min: fly speed = walk speed, radiant damage on attacks = level, 1/LR)'],
        uses: [{ key: 'radiant-soul', name: "Radiant Soul", max: 1, recharge: 'long', minLevel: 3 }],
      },
      {
        slug: 'scourge',
        name: 'Scourge Aasimar',
        abilityBonuses: { con: 1 },
        traits: ['Radiant Consumption (1 min: aura of light, level radiant damage to nearby creatures & self, 1/LR)'],
        uses: [{ key: 'radiant-consumption', name: "Radiant Consumption", max: 1, recharge: 'long', minLevel: 3 }],
      },
      {
        slug: 'fallen',
        name: 'Fallen Aasimar',
        abilityBonuses: { str: 1 },
        traits: ['Necrotic Shroud (1 min: wings appear, nearby enemies frightened DC 13 CHA, necrotic bonus on attacks = level, 1/LR)'],
        uses: [{ key: 'necrotic-shroud', name: "Necrotic Shroud", max: 1, recharge: 'long', minLevel: 3 }],
      },
    ],
  },
  'half-orc': {
    category: 'Common',
    grantedLanguages: ['Common', 'Orc'],
    abilityBonuses: { str: 2, con: 1 },
    grantedSkills: ['intimidation'],
    traits: ['Darkvision 60ft', 'Menacing (Intimidation proficiency)', 'Relentless Endurance (drop to 1 HP instead of 0, 1/LR)', 'Savage Attacks (extra weapon damage die on melee crit)'],
    uses: [{ key: 'relentless-endurance', name: "Relentless Endurance", max: 1, recharge: 'long' }],
  },
  'sea-elf': {
    extraSpeeds: [{ mode: 'swim', feet: 30 }],
    category: 'Uncommon',
    grantedLanguages: ['Common', 'Elvish', 'Aquan'],
    abilityBonuses: { dex: 2, con: 1 },
    grantedSkills: ['perception'],
    conditionImmunities: ['magical sleep'],
    advantages: ['Saving throws vs charm'],
    grantedWeapons: ['spears', 'tridents', 'light crossbows', 'nets'],
    traits: ['Darkvision 60ft', 'Child of the Sea (swim speed 30ft, breathe water)', 'Keen Senses (Perception proficiency)', 'Fey Ancestry', 'Friend of the Sea (communicate with swimming beasts)', 'Sea Elf Training (spear, trident, light crossbow and net)'],
  },
  'shadar-kai': {
    category: 'Uncommon',
    grantedLanguages: ['Common', 'Elvish'],
    abilityBonuses: { dex: 2, con: 1 },
    grantedSkills: ['perception'],
    resistances: ['necrotic'],
    conditionImmunities: ['magical sleep'],
    advantages: ['Saving throws vs charm'],
    traits: ['Darkvision 60ft', 'Fey Ancestry', 'Necrotic Resistance', 'Blessing of the Raven Queen (teleport 30ft + resistance to all damage until next turn, 1/LR)'],
    uses: [{ key: 'blessing-of-the-raven-queen', name: "Blessing of the Raven Queen", max: 1, recharge: 'long' }],
  },
  // Monsters of the Multiverse; the season is a choice in raceVariants.ts
  eladrin: {
    category: 'Uncommon',
    grantedLanguages: ['Common', 'one language of your choice'],
    chooseAbilityBonuses: 3,
    grantedSkills: ['perception'],
    conditionImmunities: ['magical sleep'],
    advantages: ['Saving throws vs charm'],
    traits: ['Darkvision 60ft', 'Fey Ancestry (advantage on saves against being charmed)', 'Fey Step (bonus action: teleport 30ft, PB uses per long rest; your season adds an effect from 3rd level)', 'Keen Senses (Perception proficiency)', 'Trance (long rest in 4 hours; after it you can change your season and gain two weapon or tool proficiencies until your next long rest)'],
    uses: [{ key: 'fey-step', name: "Fey Step", max: 'pb', recharge: 'long' }],
  },
  'deep-gnome': {
    speed: 25,
    category: 'Uncommon',
    abilityBonuses: { int: 2, dex: 1 },
    advantages: ['INT/WIS/CHA saving throws vs magic'],
    traits: ['Superior Darkvision 120ft', 'Gnome Cunning', 'Stone Camouflage (adv Stealth in rocky terrain)'],
  },
  duergar: {
    speed: 25,
    category: 'Uncommon',
    abilityBonuses: { con: 2, str: 1 },
    resistances: ['poison'],
    advantages: ['Saving throws vs poison', 'Saving throws vs illusions', 'Saving throws vs charm', 'Saving throws vs paralysis'],
    traits: ['Superior Darkvision 120ft', 'Dwarven Resilience', 'Duergar Resilience (adv vs illusions, charm, paralysis)', 'Duergar Magic (Enlarge self (L3) → Invisibility self (L5), each 1/LR, INT-based, not in direct sunlight)', 'Sunlight Sensitivity', 'Extra Language (Undercommon)'],
    grantedSpells: [
      { slug: 'enlarge-reduce', name: 'Enlarge/Reduce', level: 2, usesPerLongRest: 1, minLevel: 3, ability: 'int' },
      { slug: 'invisibility', name: 'Invisibility', level: 2, usesPerLongRest: 1, minLevel: 5, ability: 'int' },
    ],
  },
  aarakocra: {
    speed: 25, extraSpeeds: [{ mode: 'fly', feet: 50, notInMediumArmor: true }],
    category: 'Exotic',
    grantedLanguages: ['Common', 'Aarakocra', 'Auran'],
    abilityBonuses: { dex: 2, wis: 1 },
    traits: ['Flight 50ft (not in medium or heavy armor)', 'Talons (unarmed strike 1d4 slashing)', 'Languages: Common, Aarakocra, Auran'],
    naturalWeapons: [{ name: 'Talons', damage: '1d4', damageType: 'slashing' }],
  },
  bugbear: {
    category: 'Exotic',
    abilityBonuses: { str: 2, dex: 1 },
    grantedSkills: ['stealth'],
    traits: ['Darkvision 60ft', 'Long-Limbed (+5ft reach with melee on your turn)', 'Powerful Build (count as Large for carry capacity)', 'Sneaky (Stealth proficiency)', 'Surprise Attack (+2d6 damage on first hit if target surprised)'],
  },
  centaur: {
    category: 'Exotic',
    abilityBonuses: { str: 2, wis: 1 },
    traits: ['Charge (after 30ft move, bonus action gore attack 1d8+STR, DC 14 STR or knocked prone)', 'Hooves (unarmed 1d4 bludgeoning)', 'Equine Build (Large carry capacity, climb penalty)', 'Survivor (one of Animal Handling, Medicine, Nature or Survival)', 'Speed 40ft'],
    skillChoices: { count: 1, from: ['animalHandling', 'medicine', 'nature', 'survival'] },
    naturalWeapons: [{ name: 'Hooves', damage: '1d4', damageType: 'bludgeoning' }],
  },
  changeling: {
    size: 'Medium',   // the older book's (the page's Monsters of the Multiverse version chooses)
    category: 'Uncommon',
    abilityBonuses: { cha: 2 },
    chooseAbilityBonuses: 1,
    skillChoices: { count: 2, from: ['deception', 'insight', 'intimidation', 'persuasion'] },
    traits: ['Shapechanger (alter appearance as an action)', 'Changeling Instincts (choose 2: Deception, Insight, Intimidation, or Persuasion)'],
  },
  fairy: {
    extraSpeeds: [{ mode: 'fly', notInMediumArmor: true }],
    category: 'Exotic',
    abilityBonuses: {},
    chooseAbilityBonuses: 3,
    traits: ['Flight (fly speed equal to walking, not in medium or heavy armor)', 'Fairy Magic (Druidcraft cantrip → Faerie Fire (L3) → Enlarge/Reduce (L5), INT, WIS or CHA as you choose)', 'Fey (creature type)'],
    grantedSpells: [
      { slug: 'druidcraft', name: 'Druidcraft', level: 0, ability: 'any' },
      { slug: 'faerie-fire', name: 'Faerie Fire', level: 1, usesPerLongRest: 1, minLevel: 3, ability: 'any' },
      { slug: 'enlarge-reduce', name: 'Enlarge/Reduce', level: 2, usesPerLongRest: 1, minLevel: 5, ability: 'any' },
    ],
  },
  firbolg: {
    category: 'Uncommon',
    abilityBonuses: { wis: 2, str: 1 },
    traits: ['Firbolg Magic (Detect Magic & Disguise Self 1/SR, no concentration)', 'Hidden Step (bonus action invisibility until next turn start, 1/SR)', 'Powerful Build (count as Large for carry capacity)', 'Speech of Beast and Leaf (communicate with beasts & plants)'],
    uses: [{ key: 'hidden-step', name: "Hidden Step", max: 1, recharge: 'short' }],
    grantedSpells: [
      { slug: 'detect-magic', name: 'Detect Magic', level: 1, usesPerLongRest: 1, shortRest: true, ability: 'wis' },
      { slug: 'disguise-self', name: 'Disguise Self', level: 1, usesPerLongRest: 1, shortRest: true, ability: 'wis' },
    ],
  },
  'genasi-air': {
    size: 'Medium',   // the older book's (the page's Monsters of the Multiverse version chooses)
    category: 'Uncommon',
    abilityBonuses: { dex: 2, con: 1 },
    traits: ['Unending Breath (hold breath indefinitely)', 'Mingle with the Wind (Levitate 1/LR, CON-based)'],
    grantedSpells: [
      { slug: 'levitate', name: 'Levitate', level: 2, usesPerLongRest: 1, ability: 'con' },
    ],
  },
  'genasi-earth': {
    size: 'Medium',   // the older book's (the page's Monsters of the Multiverse version chooses)
    category: 'Uncommon',
    abilityBonuses: { str: 2, con: 1 },
    traits: ['Earth Walk (move across difficult terrain of earth/stone without cost)', 'Merge with Stone (Pass without Trace 1/LR, CON-based)'],
    grantedSpells: [
      { slug: 'pass-without-trace', name: 'Pass without Trace', level: 2, usesPerLongRest: 1, ability: 'con' },
    ],
  },
  'genasi-fire': {
    size: 'Medium',   // the older book's (the page's Monsters of the Multiverse version chooses)
    category: 'Uncommon',
    abilityBonuses: { int: 1, con: 2 },
    resistances: ['fire'],
    traits: ['Darkvision 60ft', 'Fire Resistance', 'Reach to the Blaze (Produce Flame cantrip → Burning Hands (L3), CON-based)'],
    grantedSpells: [
      { slug: 'produce-flame', name: 'Produce Flame', level: 0, ability: 'con' },
      { slug: 'burning-hands', name: 'Burning Hands', level: 1, usesPerLongRest: 1, minLevel: 3, ability: 'con' },
    ],
  },
  'genasi-water': {
    extraSpeeds: [{ mode: 'swim', feet: 30 }],
    size: 'Medium',   // the older book's (the page's Monsters of the Multiverse version chooses)
    category: 'Uncommon',
    abilityBonuses: { wis: 1, con: 2 },
    resistances: ['acid'],
    traits: ['Acid Resistance', 'Amphibious (breathe air & water)', 'Swim 30ft', 'Call to the Wave (Shape Water cantrip → Create or Destroy Water as a 2nd-level spell (L3), CON-based)'],
    grantedSpells: [
      { slug: 'shape-water', name: 'Shape Water', level: 0, ability: 'con' },
      { slug: 'create-or-destroy-water', name: 'Create or Destroy Water', level: 1, usesPerLongRest: 1, minLevel: 3, castLevel: 2, ability: 'con' },
    ],
  },
  githyanki: {
    grantedArmor: ['light', 'medium'],
    grantedWeapons: ['shortswords', 'longswords', 'greatswords'],
    category: 'Exotic',
    grantedLanguages: ['Common', 'Gith', 'one language of your choice'],
    toolChoice: { label: 'Decadent Mastery: one skill or tool of your choice', kind: 'skill-or-tool' },
    abilityBonuses: { str: 2, int: 1 },
    traits: ['Decadent Mastery (one language, and one skill or tool, of your choice)', 'Martial Prodigy (light & medium armor, shortsword, longsword, greatsword prof)', 'Githyanki Psionics (Mage Hand → Jump (L3) → Misty Step (L5), INT-based)'],
    grantedSpells: [
      { slug: 'mage-hand', name: 'Mage Hand', level: 0, ability: 'int' },
      { slug: 'jump', name: 'Jump', level: 1, usesPerLongRest: 1, minLevel: 3, ability: 'int' },
      { slug: 'misty-step', name: 'Misty Step', level: 2, usesPerLongRest: 1, minLevel: 5, ability: 'int' },
    ],
  },
  githzerai: {
    category: 'Exotic',
    grantedLanguages: ['Common', 'Gith'],
    abilityBonuses: { wis: 2, int: 1 },
    advantages: ['Saving throws vs charmed', 'Saving throws vs frightened'],
    traits: ['Mental Discipline (adv on saves vs charmed & frightened)', 'Githzerai Psionics (Mage Hand → Shield (L3) → Detect Thoughts (L5), WIS-based)'],
    grantedSpells: [
      { slug: 'mage-hand', name: 'Mage Hand', level: 0, ability: 'wis' },
      { slug: 'shield', name: 'Shield', level: 1, usesPerLongRest: 1, minLevel: 3, ability: 'wis' },
      { slug: 'detect-thoughts', name: 'Detect Thoughts', level: 2, usesPerLongRest: 1, minLevel: 5, ability: 'wis' },
    ],
  },
  goblin: {
    category: 'Exotic',
    grantedLanguages: ['Common', 'Goblin'],
    abilityBonuses: { dex: 2, con: 1 },
    traits: ['Darkvision 60ft', 'Fury of the Small (extra damage = level to larger creature 1/SR)', 'Nimble Escape (Disengage or Hide as bonus action)', 'Speed 30ft'],
    uses: [{ key: 'fury-of-the-small', name: "Fury of the Small", max: 1, recharge: 'short' }],
  },
  goliath: {
    category: 'Uncommon',
    abilityBonuses: { str: 2, con: 1 },
    grantedSkills: ['athletics'],
    resistances: ['cold'],
    traits: ['Natural Athlete (Athletics proficiency)', "Stone's Endurance (reaction: reduce damage by 1d12+CON, 1/SR)", 'Powerful Build (count as Large for carry capacity)', 'Mountain Born (cold resistance, acclimated to high altitude)'],
    uses: [{ key: 'stones-endurance', name: "Stone's Endurance", max: 1, recharge: 'short' }],
  },
  harengon: {
    category: 'Exotic',
    abilityBonuses: {},
    chooseAbilityBonuses: 3,
    grantedSkills: ['perception'],
    traits: ['Hare-Trigger (add PB to initiative)', 'Leporine Senses (Perception proficiency)', 'Lucky Footwork (reaction: add a d4 to a failed DEX save; not while prone or at speed 0)', 'Rabbit Hop (bonus action: jump 5 × PB feet without provoking opportunity attacks, PB times per long rest)'],
    uses: [{ key: 'rabbit-hop', name: "Rabbit Hop", max: 'pb', recharge: 'long' }],
    initiativePb: true,
  },
  hobgoblin: {
    category: 'Exotic',
    grantedLanguages: ['Common', 'Goblin'],
    abilityBonuses: { con: 2, int: 1 },
    grantedArmor: ['light'],
    weaponChoice: { label: 'Martial Training: two martial weapons of your choice', count: 2, kind: 'martial' },
    traits: ['Darkvision 60ft', 'Martial Training (light armor + 2 martial weapons)', 'Saving Face (add missed d4s up to PB if an ally can see you, 1/SR)'],
    uses: [{ key: 'saving-face', name: "Saving Face", max: 1, recharge: 'short' }],
  },
  kalashtar: {
    category: 'Uncommon',
    grantedLanguages: ['Common', 'Quori', 'one language of your choice'],
    abilityBonuses: { wis: 2, cha: 1 },
    resistances: ['psychic'],
    conditionImmunities: ['spells and effects that need you to dream'],
    advantages: ['WIS saving throws'],
    traits: ['Dual Mind (adv on WIS saving throws)', 'Mental Discipline (psychic damage resistance)', 'Mind Link (telepathy up to 60ft to creatures you know)', 'Severed from Dreams (immune to spells and effects that need you to dream, like Dream; not to magical sleep)', 'Extra Language'],
  },
  kenku: {
    size: 'Medium',   // the older book's (the page's Monsters of the Multiverse version chooses)
    category: 'Uncommon',
    grantedLanguages: ['Common', 'Auran'],
    abilityBonuses: { dex: 2, wis: 1 },
    skillChoices: { count: 2, from: ['acrobatics', 'deception', 'stealth', 'sleightOfHand'] },
    traits: ['Expert Forgery (adv on checks to produce written fakes)', 'Kenku Training (2 skills from Acrobatics/Deception/Stealth/Sleight of Hand)', 'Mimicry (perfectly copy sounds & voices heard)'],
  },
  // Monsters of the Multiverse; the Kobold Legacy is a choice in raceVariants.ts
  kobold: {
    category: 'Exotic',
    chooseAbilityBonuses: 3,
    traits: ['Darkvision 60ft', 'Draconic Cry (bonus action: you and allies have advantage on attacks against enemies within 10ft that can hear you, until your next turn; PB uses per long rest)'],
    uses: [{ key: 'draconic-cry', name: "Draconic Cry", max: 'pb', recharge: 'long' }],
  },
  lizardfolk: {
    extraSpeeds: [{ mode: 'swim', feet: 30 }],
    category: 'Uncommon',
    abilityBonuses: { con: 2, wis: 1 },
    skillChoices: { count: 2, from: ['animalHandling', 'nature', 'perception', 'stealth', 'survival'] },
    naturalArmor: { base: 13, addDex: true },
    traits: ['Bite (1d6 piercing unarmed strike)', 'Cunning Artisan (bonus action craft shield/club/javelin from slain creature)', 'Hold Breath (15 minutes)', "Hunter's Lore (2 skills from Animal Handling/Nature/Perception/Stealth/Survival)", 'Natural Armor (AC 13+DEX when unarmored)', 'Hungry Jaws (bonus action bite for temp HP = CON mod min 1, 1/SR)'],
    uses: [{ key: 'hungry-jaws', name: "Hungry Jaws", max: 1, recharge: 'short' }],
    naturalWeapons: [{ name: 'Bite', damage: '1d6', damageType: 'piercing' }],
  },
  locathah: {
    naturalArmor: { base: 12, addDex: true }, extraSpeeds: [{ mode: 'swim', feet: 30 }],
    category: 'Exotic',
    abilityBonuses: { str: 2, dex: 1 },
    grantedSkills: ['athletics', 'perception'],
    advantages: ['Saving throws vs charmed', 'Saving throws vs frightened', 'Saving throws vs paralyzed', 'Saving throws vs poisoned', 'Saving throws vs stunned', 'Saving throws vs being put to sleep'],
    traits: ['Natural Armor (AC 12+DEX when unarmored)', 'Observant and Athletic (Athletics and Perception)', 'Leviathan Will (adv on saves vs charmed, frightened, paralyzed, poisoned, stunned or put to sleep)', 'Limited Amphibiousness (breathe water; survive 1 hour out of water)', 'Swim 30ft'],
  },
  minotaur: {
    category: 'Exotic',
    abilityBonuses: { str: 2, con: 1 },
    skillChoices: { count: 1, from: ['intimidation', 'persuasion'] },
    traits: ['Horns (1d6 piercing unarmed)', 'Goring Rush (Dash → bonus action horn attack)', 'Hammering Horns (shove after melee hit as bonus action)', 'Imposing Presence (Intimidation or Persuasion proficiency)'],
    naturalWeapons: [{ name: 'Horns', damage: '1d6', damageType: 'piercing' }],
  },
  orc: {
    category: 'Exotic',
    abilityBonuses: { str: 2, con: 1 },
    skillChoices: { count: 2, from: ['animalHandling', 'insight', 'intimidation', 'medicine', 'nature', 'perception', 'survival'] },
    traits: ['Darkvision 60ft', 'Aggressive (bonus action: move up to speed toward enemy)', 'Powerful Build (count as Large for carry capacity)', 'Primal Intuition (2 skills from Animal Handling/Insight/Intimidation/Medicine/Nature/Perception/Survival)'],
  },
  owlin: {
    extraSpeeds: [{ mode: 'fly', notInMediumArmor: true }],
    category: 'Exotic',
    abilityBonuses: {},
    chooseAbilityBonuses: 3,
    onlyTwoAndOne: true,
    traits: ['Darkvision 120ft', 'Flight (fly speed equal to walking, not in medium or heavy armor)', 'Silent Feathers (Stealth proficiency)', 'Languages: Common + one other'],
    grantedSkills: ['stealth'],
  },
  satyr: {
    category: 'Exotic',
    abilityBonuses: { cha: 2, dex: 1 },
    grantedSkills: ['performance', 'persuasion'],
    advantages: ['Saving throws vs spells and other magical effects'],
    traits: ['Fey (creature type)', 'Ram (1d4 bludgeoning unarmed)', 'Magic Resistance (adv on saves vs spells & magical effects)', 'Mirthful Leaps (roll 1d8 on jump & add to jump distance)', 'Reveler (Performance & Persuasion proficiency)'],
    naturalWeapons: [{ name: 'Ram', damage: '1d4', damageType: 'bludgeoning' }],
  },
  // Monsters of the Multiverse; the Shifting option is a choice in raceVariants.ts
  shifter: {
    category: 'Uncommon',
    chooseAbilityBonuses: 3,
    skillChoices: { count: 1, from: ['acrobatics', 'athletics', 'intimidation', 'survival'] },
    traits: ['Darkvision 60ft', 'Bestial Instincts (one of Acrobatics, Athletics, Intimidation or Survival)', 'Shifting (bonus action, 1 minute: temporary HP equal to twice your PB; PB uses per long rest)'],
    uses: [{ key: 'shifting', name: "Shifting", max: 'pb', recharge: 'long' }],
  },
  tabaxi: {
    extraSpeeds: [{ mode: 'climb', feet: 20 }],
    size: 'Medium',   // the older book's (the page's Monsters of the Multiverse version chooses)
    category: 'Uncommon',
    grantedLanguages: ['Common', 'one language of your choice'],
    abilityBonuses: { dex: 2, cha: 1 },
    grantedSkills: ['perception', 'stealth'],
    traits: ['Darkvision 60ft', 'Feline Agility (double speed until end of turn; must not move on next turn to use again)', "Cat's Claws (climb speed 20ft; unarmed strikes deal 1d4 + STR slashing)", "Cat's Talent (Perception & Stealth proficiency)"],
    naturalWeapons: [{ name: "Cat's Claws", damage: '1d4', damageType: 'slashing' }],
  },
  tortle: {
    size: 'Medium',   // the older book's (the page's Monsters of the Multiverse version chooses)
    category: 'Exotic',
    abilityBonuses: { str: 2, wis: 1 },
    grantedSkills: ['survival'],
    naturalArmor: { base: 17, addDex: false },
    traits: ['Claws (1d4 slashing unarmed)', 'Hold Breath (1 hour)', 'Natural Armor (AC 17 fixed, no shield)', 'Shell Defense (action: enter shell — AC 19, prone, only emerge on your turn, 1 action)', 'Survival Instinct (Survival proficiency)'],
    naturalWeapons: [{ name: 'Claws', damage: '1d4', damageType: 'slashing' }],
  },
  triton: {
    extraSpeeds: [{ mode: 'swim', feet: 30 }],
    category: 'Uncommon',
    grantedLanguages: ['Common', 'Primordial'],
    abilityBonuses: { str: 1, con: 1, cha: 1 },
    resistances: ['cold'],
    traits: ['Amphibious (breathe air & water)', 'Control Air and Water (Fog Cloud → Gust of Wind (L3) → Wall of Water (L5), CHA-based)', 'Darkvision 60ft', 'Emissary of the Sea (speak with beasts that breathe water)', 'Guardians of the Depths (cold resistance, immune to pressure)'],
    grantedSpells: [
      { slug: 'fog-cloud', name: 'Fog Cloud', level: 1, usesPerLongRest: 1, ability: 'cha' },
      { slug: 'gust-of-wind', name: 'Gust of Wind', level: 2, usesPerLongRest: 1, minLevel: 3, ability: 'cha' },
      { slug: 'wall-of-water', name: 'Wall of Water', level: 3, usesPerLongRest: 1, minLevel: 5, ability: 'cha' },
    ],
  },
  verdan: {
    category: 'Exotic',
    abilityBonuses: { con: 1, cha: 2 },
    advantages: ['WIS saving throws', 'CHA saving throws'],
    grantedSkills: ['persuasion'],
    traits: ['Black Blood Healing (reroll a 1 or 2 on a Hit Die spent in a short rest)', 'Limited Telepathy (speak simple ideas telepathically to a creature you can see within 30 ft)', 'Persuasive (Persuasion)', 'Telepathic Insight (adv on WIS & CHA saves)'],
  },
  warforged: {
    acBonus: 1,
    category: 'Uncommon',
    grantedLanguages: ['Common', 'one language of your choice'],
    abilityBonuses: { con: 2 },
    chooseAbilityBonuses: 1,
    skillChoices: { count: 1, from: ['acrobatics','animalHandling','arcana','athletics','deception','history','insight','intimidation','investigation','medicine','nature','perception','performance','persuasion','religion','sleightOfHand','stealth','survival'] },
    toolChoice: { label: 'Specialized Design: one tool of your choice', kind: 'any' },
    resistances: ['poison'],
    immunities: ['disease'],
    conditionImmunities: ['magical sleep'],
    advantages: ['Saving throws vs poison', 'Saving throws vs exhaustion'],
    traits: ['Constructed Resilience (adv vs poison, resistance to poison, immune to disease, no need to eat/drink/breathe, immune to magic sleep)', "Sentry's Rest (6hr inactive rest still counts as long rest)", 'Integrated Protection (+1 AC; armor integrates into body)', 'Specialized Design (1 tool proficiency + 1 skill proficiency)'],
  },
  'yuan-ti': {
    size: 'Medium',   // the older book's (the page's Monsters of the Multiverse version chooses)
    category: 'Exotic',
    grantedLanguages: ['Common', 'Abyssal', 'Draconic'],
    abilityBonuses: { cha: 2, int: 1 },
    immunities: ['poison'],
    conditionImmunities: ['poisoned'],
    advantages: ['Saving throws vs spells', 'Saving throws vs magical effects'],
    traits: ['Darkvision 60ft', 'Magic Resistance (adv on saves vs spells & magical effects)', 'Poison Immunity (immune to poison damage & poisoned condition)', 'Innate Spellcasting (Poison Spray cantrip; Animal Friendship at will, on snakes only; Suggestion 1/LR from 3rd level, CHA-based)'],
    grantedSpells: [
      { slug: 'poison-spray', name: 'Poison Spray', level: 0, ability: 'cha' },
      { slug: 'animal-friendship', name: 'Animal Friendship', level: 1, ability: 'cha' },   // at will, snakes only
      { slug: 'suggestion', name: 'Suggestion', level: 2, usesPerLongRest: 1, minLevel: 3, ability: 'cha' },
    ],
  },

  // ── Van Richten's Guide to Ravenloft ────────────────────────────────────────
  dhampir: {
    extraSpeeds: [{ mode: 'climb' }],
    category: 'Uncommon',
    chooseAbilityBonuses: 3,
    grantedLanguages: ['Common', 'one language of your choice'],
    traits: ['Darkvision 60ft', 'Ancestral Legacy (two skills of your choice)', 'Vampiric Bite (1d4 + CON piercing, a simple melee weapon; advantage at half HP or fewer; on a hit, empower yourself: temp HP or a bonus to a check or attack equal to the damage, PB times per long rest)', 'Spider Climb (climb speed equal to walking; walls and ceilings with your hands free from 3rd level)'],
    uses: [{ key: 'vampiric-bite', name: "Vampiric Bite (empower)", max: 'pb', recharge: 'long' }],
    skillChoices: { count: 2, from: ['acrobatics','animalHandling','arcana','athletics','deception','history','insight','intimidation','investigation','medicine','nature','perception','performance','persuasion','religion','sleightOfHand','stealth','survival'] },
    naturalWeapons: [{ name: 'Vampiric Bite', damage: '1d4', damageType: 'piercing', ability: 'con' }],
  },
  hexblood: {
    category: 'Uncommon',
    chooseAbilityBonuses: 3,
    grantedLanguages: ['Common', 'one language of your choice'],
    skillChoices: { count: 2, from: ['acrobatics','animalHandling','arcana','athletics','deception','history','insight','intimidation','investigation','medicine','nature','perception','performance','persuasion','religion','sleightOfHand','stealth','survival'] },
    traits: ['Darkvision 60ft', 'Ancestral Legacy (two skills of your choice)', 'Eerie Token (1/LR: create a token that sends a message from up to 10 miles)', 'Hex Magic (Disguise Self & Hex 1/LR, WIS/INT-based)'],
    uses: [{ key: 'eerie-token', name: "Eerie Token", max: 1, recharge: 'long' }],
    grantedSpells: [
      { slug: 'disguise-self', name: 'Disguise Self', level: 1, usesPerLongRest: 1, ability: 'any' },
      { slug: 'hex',           name: 'Hex',           level: 1, usesPerLongRest: 1, ability: 'any' },
    ],
  },
  reborn: {
    category: 'Uncommon',
    chooseAbilityBonuses: 3,
    grantedLanguages: ['Common', 'two languages of your choice'],
    skillChoices: { count: 2, from: ['acrobatics','animalHandling','arcana','athletics','deception','history','insight','intimidation','investigation','medicine','nature','perception','performance','persuasion','religion','sleightOfHand','stealth','survival'] },
    advantages: ['Saving throws vs disease', 'Saving throws vs poisoned', 'Death saving throws'],
    traits: ['Darkvision 60ft', 'Ancestral Legacy (two skills of your choice)', 'Deathless Nature (poison resistance; adv on saves vs disease and poisoned, and on death saves; no need to eat, drink, breathe or sleep, and magic can\'t put you to sleep)', 'Knowledge from a Past Life (add 1d6 to a skill check, PB times per long rest)'],
    uses: [{ key: 'knowledge-from-a-past-life', name: "Knowledge from a Past Life", max: 'pb', recharge: 'long' }],
    resistances: ['poison'],
    conditionImmunities: ['magical sleep'],
  },

  // ── Guildmaster's Guide to Ravnica ──────────────────────────────────────────
  loxodon: {
    category: 'Uncommon',
    abilityBonuses: { con: 2, wis: 1 },
    grantedLanguages: ['Common', 'Loxodon'],
    naturalArmor: { base: 12, addDex: false, ability: 'con' },
    traits: ['Natural Armor (AC 12+CON mod)', 'Trunk (dextrous appendage; smell 30ft, manipulate objects, hold one item)', 'Keen Smell (adv on Perception, Investigation, Survival using smell)', 'Powerful Build (count as Large)', "Loxodon Serenity (adv on saves vs being charmed or frightened)"],
    advantages: ['Saving throws vs charmed', 'Saving throws vs frightened'],
  },
  'simic-hybrid': {
    category: 'Uncommon',
    abilityBonuses: { con: 2 },
    chooseAbilityBonuses: 1,
    grantedLanguages: ['Common', 'Elvish or Merfolk'],
    traits: ['Darkvision 60ft', 'Animal Enhancement: choose 2 from Manta Glide / Nimble Climber / Underwater Adaptation / Grappling Appendages / Carapace / Acid Spit'],
  },
  vedalken: {
    category: 'Uncommon',
    abilityBonuses: { int: 2, wis: 1 },
    grantedLanguages: ['Common', 'Vedalken', 'two languages of your choice'],
    advantages: ['INT saving throws', 'WIS saving throws', 'CHA saving throws'],
    traits: ['Vedalken Dispassion (adv on all INT/WIS/CHA saves)', 'Tireless Precision (one of Arcana, History, Investigation, Medicine, Performance or Sleight of Hand, and one tool; add 1d4 to checks with them)', 'Partially Amphibious (hold breath 1 hour)', 'Extra Languages (total 4)'],
    uses: [{ key: 'partially-amphibious', name: "Partially Amphibious", max: 1, recharge: 'long' }],
    skillChoices: { count: 1, from: ['arcana', 'history', 'investigation', 'medicine', 'performance', 'sleightOfHand'] },
    toolChoice: { label: 'Tireless Precision: one tool of your choice', kind: 'any' },
  },

  // ── Spelljammer: Adventures in Space ───────────────────────────────────────
  autognome: {
    naturalArmor: { base: 13, addDex: true },
    category: 'Uncommon',
    chooseAbilityBonuses: 3,
    grantedLanguages: ['Common', 'Gnomish'],
    resistances: ['poison'],
    immunities: ['disease'],
    advantages: ['Saving throws vs paralyzed', 'Saving throws vs poisoned'],
    toolChoice: { label: 'Specialized Design: two tools of your choice', kind: 'any', count: 2 },
    traits: ['Built for Success (add 1d4 to an attack roll, check or save after seeing the d20, PB times per long rest)', 'Mechanical Nature (poison resistance, immune to disease, adv on saves vs paralyzed and poisoned; no need to eat, drink or breathe)', "Sentry's Rest (6hr inactive = long rest)", 'Specialized Design (two tools of your choice)', 'Armored Casing (AC 13 + DEX when unarmored)'],
    uses: [{ key: 'built-for-success', name: "Built for Success", max: 'pb', recharge: 'long' }],
  },
  giff: {
    extraSpeeds: [{ mode: 'swim' }],
    category: 'Exotic',
    abilityBonuses: {},
    chooseAbilityBonuses: 3,
    grantedLanguages: ['Common', 'Giff'],
    grantedWeapons: ['Firearms'],
    traits: ['Hippo Build (Powerful Build)', 'Firearms Mastery (proficiency with all firearms; ignore their loading property; no disadvantage attacking at long range with one)', 'Headfirst Charge (Dash + bonus action melee attack after moving 20ft straight)'],
    uses: [{ key: 'astral-spark', name: "Astral Spark", max: 'pb', recharge: 'long' }],
  },
  hadozee: {
    extraSpeeds: [{ mode: 'climb' }],
    category: 'Exotic',
    abilityBonuses: {},
    chooseAbilityBonuses: 3,
    grantedLanguages: ['Common', 'Hadozee'],
    traits: ['Glide (use reaction to glide when falling; 5ft horizontal per 1ft fallen)', 'Dexterous Feet (make DC 10 DEX check to use feet as a bonus action to do simple tasks)', 'Hadozee Resilience (reduce damage to 0 and not fall prone 1/LR when hit)'],
    uses: [{ key: 'hadozee-dodge', name: "Hadozee Dodge", max: 'pb', recharge: 'long' }],
  },
  plasmoid: {
    category: 'Exotic',
    chooseAbilityBonuses: 3,
    grantedLanguages: ['Common'],
    resistances: ['acid', 'poison'],
    advantages: ['Saving throws vs poisoned', 'Checks to start or escape a grapple'],
    traits: ['Amorphous (squeeze through 1-inch gaps; advantage on checks to start or escape a grapple)', 'Hold Breath (1 hour)', 'Natural Resilience (acid and poison resistance; adv on saves vs poisoned)', 'Shape Self (alter color and shape; advantage on Deception vs creatures seeing your true form)'],
  },
  'thri-kreen': {
    category: 'Exotic',
    chooseAbilityBonuses: 3,
    grantedLanguages: ['Thri-kreen (telepathic; can understand Common but cannot speak it)'],
    naturalArmor: { base: 13, addDex: true },
    traits: ['Darkvision 60ft', 'Secondary Arms (2 extra arms; hold/use light weapons & hand crossbows)', 'Sleepless (no need to sleep; can stay conscious during a long rest)', 'Carapace (natural AC 13+DEX)', 'Telepathy (60ft; no shared language required)'],
  },

  // Spelljammer: Astral Adventurer's Guide; the Astral Fire cantrip is a choice in raceVariants.ts
  'astral-elf': {
    category: 'Exotic',
    chooseAbilityBonuses: 3,
    grantedLanguages: ['Common', 'one language of your choice'],
    grantedSkills: ['perception'],
    conditionImmunities: ['magical sleep'],
    advantages: ['Saving throws vs charm'],
    traits: ['Darkvision 60ft', 'Fey Ancestry (advantage on saves against being charmed)', 'Keen Senses (Perception proficiency)', 'Starlight Step (bonus action: teleport 30ft, PB uses per long rest)', "Astral Trance (no sleep; long rest in 4 hours, after it gain one skill and one weapon or tool proficiency until your next long rest)", 'Counts as an elf for prerequisites'],
    uses: [{ key: 'starlight-step', name: "Starlight Step", max: 'pb', recharge: 'long' }],
  },

  // One Grung Above
  grung: {
    category: 'Exotic',
    abilityBonuses: { dex: 2, con: 1 },
    speed: 25,
    extraSpeeds: [{ mode: 'climb', feet: 25 }],
    grantedLanguages: ['Grung'],
    grantedSkills: ['perception'],
    immunities: ['poison'],
    conditionImmunities: ['poisoned'],
    traits: ['Arboreal Alertness (Perception proficiency)', 'Amphibious (breathe air and water)', 'Poison Immunity (poison damage and the poisoned condition)', 'Poisonous Skin (a creature touching you: DC 12 CON save or poisoned 1 minute; a piercing weapon you poison: DC 12 CON or 2d4 poison)', 'Standing Leap (long jump 25ft, high jump 15ft)', 'Water Dependency (immerse for 1 hour a day or gain a level of exhaustion)', 'Climb speed 25ft'],
  },

  // Tasha's Cauldron of Everything; the Variable Trait is a choice in raceVariants.ts
  'custom-lineage': {
    category: 'Common',
    chooseAbilityBonuses: 2,
    grantsFeat: true,
    grantedLanguages: ['Common', 'one language of your choice'],
    traits: ['Humanoid; Small or Medium (your choice)', 'Ability Score Increase (+2 to one score of your choice)', 'Feat (one of your choice)'],
  },

  // ── Mythic Odysseys of Theros ───────────────────────────────────────────────
  leonin: {
    category: 'Uncommon',
    abilityBonuses: { con: 2, str: 1 },
    grantedLanguages: ['Common', 'Leonin'],
    skillChoices: { count: 1, from: ['athletics', 'intimidation', 'perception', 'survival'] },
    traits: ['Darkvision 60ft', 'Claws (unarmed strikes deal 1d4 + STR slashing)', "Hunter's Instincts (one of Athletics, Intimidation, Perception or Survival)", 'Daunting Roar (bonus action: frighten enemies in 10ft until end of next turn, WIS save DC 8+PB+CON, 1/SR)', 'Speed 35ft'],
    uses: [{ key: 'daunting-roar', name: "Daunting Roar", max: 1, recharge: 'short' }],
    naturalWeapons: [{ name: 'Claws', damage: '1d4', damageType: 'slashing' }],
  },

  // ── Dragonlance: Shadow of the Dragon Queen ─────────────────────────────────
  kender: {
    category: 'Uncommon',
    abilityBonuses: {},
    chooseAbilityBonuses: 3,
    grantedLanguages: ['Common', 'one language of your choice'],
    traits: ['Fearless (advantage on saves to avoid or end being frightened; once per long rest, a failed one can succeed instead)', 'Kender Aptitude (one of Insight, Investigation, Sleight of Hand, Stealth or Survival)', 'Taunt (bonus action, 60 ft: on a failed WIS save (DC 8 + PB + INT, WIS or CHA) the target has disadvantage on attacks against anyone but you until your next turn; PB times per long rest)'],
    uses: [{ key: 'fearless', name: "Fearless", max: 1, recharge: 'long' }, { key: 'taunt', name: "Taunt", max: 'pb', recharge: 'long' }],
    skillChoices: { count: 1, from: ['insight', 'investigation', 'sleightOfHand', 'stealth', 'survival'] },
    advantages: ['Saving throws vs frightened'],
  },
}

/** Dragon ancestries; the gem dragons are Fizban's Treasury of Dragons' (gem dragonborn only, breath shape set by the variant) */
export const DRACONIC_ANCESTRIES: { slug: string; name: string; damageType: string; breathShape: string; saveType: string; family: DragonFamily }[] = [
  { slug: 'black',  name: 'Black',  damageType: 'Acid',      breathShape: '5×30ft line', saveType: 'DEX', family: 'chromatic' },
  { slug: 'blue',   name: 'Blue',   damageType: 'Lightning', breathShape: '5×30ft line', saveType: 'DEX', family: 'chromatic' },
  { slug: 'brass',  name: 'Brass',  damageType: 'Fire',      breathShape: '5×30ft line', saveType: 'DEX', family: 'metallic' },
  { slug: 'bronze', name: 'Bronze', damageType: 'Lightning', breathShape: '5×30ft line', saveType: 'DEX', family: 'metallic' },
  { slug: 'copper', name: 'Copper', damageType: 'Acid',      breathShape: '5×30ft line', saveType: 'DEX', family: 'metallic' },
  { slug: 'gold',   name: 'Gold',   damageType: 'Fire',      breathShape: '15ft cone',   saveType: 'DEX', family: 'metallic' },
  { slug: 'green',  name: 'Green',  damageType: 'Poison',    breathShape: '15ft cone',   saveType: 'CON', family: 'chromatic' },
  { slug: 'red',    name: 'Red',    damageType: 'Fire',      breathShape: '15ft cone',   saveType: 'DEX', family: 'chromatic' },
  { slug: 'silver', name: 'Silver', damageType: 'Cold',      breathShape: '15ft cone',   saveType: 'CON', family: 'metallic' },
  { slug: 'white',  name: 'White',  damageType: 'Cold',      breathShape: '15ft cone',   saveType: 'CON', family: 'chromatic' },
  { slug: 'amethyst', name: 'Amethyst', damageType: 'Force',     breathShape: '15ft cone',   saveType: 'DEX', family: 'gem' },
  { slug: 'crystal',  name: 'Crystal',  damageType: 'Radiant',   breathShape: '15ft cone',   saveType: 'DEX', family: 'gem' },
  { slug: 'emerald',  name: 'Emerald',  damageType: 'Psychic',   breathShape: '15ft cone',   saveType: 'DEX', family: 'gem' },
  { slug: 'sapphire', name: 'Sapphire', damageType: 'Thunder',   breathShape: '15ft cone',   saveType: 'DEX', family: 'gem' },
  { slug: 'topaz',    name: 'Topaz',    damageType: 'Necrotic',  breathShape: '15ft cone',   saveType: 'DEX', family: 'gem' },
]

// ── Languages ──────────────────────────────────────────────────────────────

export const LANGUAGES_STANDARD = ['Common', 'Dwarvish', 'Elvish', 'Giant', 'Gnomish', 'Goblin', 'Halfling', 'Orc']
export const LANGUAGES_EXOTIC = ['Abyssal', 'Celestial', 'Draconic', 'Deep Speech', 'Infernal', 'Primordial', 'Sylvan', 'Undercommon']

const CHOICE_COUNT: Record<string, number> = { one: 1, two: 2, three: 3 }
const COUNT_WORD = ['', 'one', 'two', 'three']

/** How many picks a placeholder like "two languages of your choice" stands for (0 for a real language). */
export function languageChoiceCount(lang: string): number {
  const m = lang.match(/^(one|two|three)\b.*\bchoice\b/i)
  return m ? CHOICE_COUNT[m[1].toLowerCase()] : 0
}

/** The placeholder for `n` languages still to pick ("one language of your choice"), or null if none. */
export function languageChoicePlaceholder(n: number): string | null {
  if (n <= 0) return null
  return `${COUNT_WORD[n] ?? n} language${n > 1 ? 's' : ''} of your choice`
}

/**
 * A race's languages split into the fixed ones and how many the player picks. Races without a
 * curated list (most Monsters of the Multiverse races) speak Common plus one of their choice.
 */
export function splitRaceLanguages(granted: string[] | undefined): { fixed: string[]; choices: number } {
  const langs = granted ?? ['Common', 'one language of your choice']
  return {
    fixed: langs.filter(l => !languageChoiceCount(l)),
    choices: langs.reduce((n, l) => n + languageChoiceCount(l), 0),
  }
}
