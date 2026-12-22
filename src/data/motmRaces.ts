import type { FeatSpell, FeatUse, NaturalWeapon } from '../content/loaders'
import type { ExtraSpeed, RaceVariantGroup, RaceVariantOption } from './raceVariants'

/**
 * Mordenkainen Presents: Monsters of the Multiverse (2022) rewrote these races. The app keeps each
 * one's older book as the standard race and offers this version as a whole-race option (the
 * `version` variant group): +2 and +1 (or +1 to three) to scores the player chooses, Common and one other language,
 * spells cast with INT, WIS or CHA as the player picks, and the traits below, from each race page's
 * Monsters of the Multiverse section.
 */
const MOTM = 'Mordenkainen Presents: Monsters of the Multiverse'

// The book each race's standard version comes from, for the Creator's "keep" card
const OLDER: Record<string, string> = {
  aarakocra: "Elemental Evil Player's Companion", aasimar: "Volo's Guide to Monsters", changeling: 'Eberron: Rising from the Last War',
  'deep-gnome': "Mordenkainen's Tome of Foes", duergar: "Mordenkainen's Tome of Foes", fairy: 'The Wild Beyond the Witchlight',
  firbolg: "Volo's Guide to Monsters", 'genasi-air': "Elemental Evil Player's Companion", 'genasi-earth': "Elemental Evil Player's Companion",
  'genasi-fire': "Elemental Evil Player's Companion", 'genasi-water': "Elemental Evil Player's Companion",
  githyanki: "Mordenkainen's Tome of Foes", githzerai: "Mordenkainen's Tome of Foes", goliath: "Volo's Guide to Monsters",
  harengon: 'The Wild Beyond the Witchlight', kenku: "Volo's Guide to Monsters", satyr: 'Mythic Odysseys of Theros',
  'sea-elf': "Mordenkainen's Tome of Foes", 'shadar-kai': "Mordenkainen's Tome of Foes", tabaxi: "Volo's Guide to Monsters",
  tortle: 'The Tortle Package', triton: "Volo's Guide to Monsters", bugbear: "Volo's Guide to Monsters",
  centaur: "Guildmasters' Guide to Ravnica", goblin: "Volo's Guide to Monsters", hobgoblin: "Volo's Guide to Monsters",
  lizardfolk: "Volo's Guide to Monsters", minotaur: "Guildmasters' Guide to Ravnica", orc: "Volo's Guide to Monsters",
  'yuan-ti': "Volo's Guide to Monsters",
}

interface Version {
  traits: string[]
  size?: string
  speed?: number
  extraSpeeds?: ExtraSpeed[]
  spells?: FeatSpell[]
  resistances?: string[]
  advantages?: string[]
  grantedSkills?: string[]
  skillChoices?: { count: number; from: string[] }
  naturalArmor?: { base: number; addDex: boolean }
  uses?: FeatUse[]
  naturalWeapons?: NaturalWeapon[]
  initiativePb?: boolean
}

// A spell a trait gives: from `minLevel`, once a long rest unless a cantrip, cast with the picked ability
const sp = (slug: string, name: string, level: number, minLevel = 1, ability: FeatSpell['ability'] = 'any'): FeatSpell =>
  ({ slug, name, level, ...(level > 0 ? { usesPerLongRest: 1 } : {}), ...(minLevel > 1 ? { minLevel } : {}), ability })
// A trait used PB times (or once) per long rest, and an unarmed strike with its own damage
const pbUses = (key: string, name: string): FeatUse => ({ key, name, max: 'pb', recharge: 'long' })
const nat = (name: string, damageType: string): NaturalWeapon => ({ name, damage: '1d6', damageType })
const fly: ExtraSpeed = { mode: 'fly', notInMediumArmor: true }   // equal to walking, not in medium or heavy armor
const NATURE = ['animalHandling', 'medicine', 'nature', 'perception', 'stealth', 'survival']
const DARK = 'Darkvision 60ft'
const FEY_ANCESTRY = 'Fey Ancestry (advantage on saves to avoid or end being charmed)'

const VERSIONS: Record<string, Version> = {
  aarakocra: {
    naturalWeapons: [nat('Talons', 'slashing')],
    traits: ['Flight (fly speed equal to walking, not in medium or heavy armor)', 'Talons (unarmed strikes deal 1d6 + STR slashing)', 'Wind Caller (Gust of Wind from 3rd level, 1/LR)'],
    extraSpeeds: [fly], spells: [sp('gust-of-wind', 'Gust of Wind', 2, 3)],
  },
  aasimar: {
    uses: [{ key: 'healing-hands', name: 'Healing Hands', max: 1, recharge: 'long' }, { key: 'celestial-revelation', name: 'Celestial Revelation', max: 1, recharge: 'long', minLevel: 3 }],
    size: 'Small or Medium',
    traits: [DARK, 'Celestial Resistance (necrotic & radiant)', 'Healing Hands (action: heal PB d4s, 1/LR)', 'Light Bearer (Light cantrip, CHA)',
      'Celestial Revelation (from 3rd level, bonus action for 1 minute, 1/LR: Necrotic Shroud, Radiant Consumption or Radiant Soul)'],
    resistances: ['necrotic', 'radiant'], spells: [sp('light', 'Light', 0, 1, 'cha')],
  },
  changeling: {
    size: 'Small or Medium',
    traits: ['Fey (creature type)', 'Changeling Instincts (two of Deception, Insight, Intimidation, Performance, Persuasion)', 'Shapechanger (action: change appearance, voice and size between Medium and Small)'],
    skillChoices: { count: 2, from: ['deception', 'insight', 'intimidation', 'performance', 'persuasion'] },
  },
  'deep-gnome': {
    uses: [pbUses('svirfneblin-camouflage', 'Svirfneblin Camouflage')],
    size: 'Small',
    traits: ['Superior Darkvision 120ft', 'Gift of the Svirfneblin (Disguise Self from 3rd level, Nondetection from 5th, each 1/LR)', 'Gnomish Magic Resistance (advantage on INT, WIS and CHA saves against spells)', 'Svirfneblin Camouflage (advantage on a Stealth check, PB times per long rest)'],
    spells: [sp('disguise-self', 'Disguise Self', 1, 3), sp('nondetection', 'Nondetection', 3, 5)],
    advantages: ['INT, WIS and CHA saves vs spells'],
  },
  duergar: {
    traits: ['Superior Darkvision 120ft', 'Duergar Magic (Enlarge self from 3rd level, Invisibility self from 5th, each 1/LR)', 'Dwarven Resilience (poison resistance, advantage on saves against being poisoned)', 'Psionic Fortitude (advantage on saves against being charmed or stunned)'],
    spells: [sp('enlarge-reduce', 'Enlarge/Reduce', 2, 3), sp('invisibility', 'Invisibility', 2, 5)],
    resistances: ['poison'], advantages: ['Saves vs poisoned', 'Saves vs charmed', 'Saves vs stunned'],
  },
  fairy: {
    size: 'Small',
    traits: ['Fey (creature type)', 'Fairy Magic (Druidcraft cantrip → Faerie Fire (L3) → Enlarge/Reduce (L5), each 1/LR)', 'Flight (fly speed equal to walking, not in medium or heavy armor)'],
    extraSpeeds: [fly], spells: [sp('druidcraft', 'Druidcraft', 0), sp('faerie-fire', 'Faerie Fire', 1, 3), sp('enlarge-reduce', 'Enlarge/Reduce', 2, 5)],
  },
  firbolg: {
    uses: [pbUses('hidden-step', 'Hidden Step')],
    traits: ['Firbolg Magic (Detect Magic and Disguise Self, each 1/LR)', 'Hidden Step (bonus action: invisible until your next turn, PB times per long rest)', 'Powerful Build', 'Speech of Beast and Leaf (advantage on CHA checks to influence beasts and plants)'],
    spells: [sp('detect-magic', 'Detect Magic', 1), sp('disguise-self', 'Disguise Self', 1)],
  },
  'genasi-air': {
    size: 'Small or Medium', speed: 35,
    traits: [DARK, 'Unending Breath', 'Lightning Resistance', 'Mingle with the Wind (Shocking Grasp cantrip → Feather Fall (L3) → Levitate (L5), each 1/LR)'],
    resistances: ['lightning'], spells: [sp('shocking-grasp', 'Shocking Grasp', 0), sp('feather-fall', 'Feather Fall', 1, 3), sp('levitate', 'Levitate', 2, 5)],
  },
  'genasi-earth': {
    uses: [pbUses('merge-with-stone', 'Merge with Stone (Blade Ward as a bonus action)')],
    size: 'Small or Medium',
    traits: [DARK, 'Earth Walk (difficult terrain costs nothing extra on the ground)', 'Merge with Stone (Blade Ward cantrip, as a bonus action PB times per long rest → Pass without Trace (L5), 1/LR)'],
    spells: [sp('blade-ward', 'Blade Ward', 0), sp('pass-without-trace', 'Pass without Trace', 2, 5)],
  },
  'genasi-fire': {
    size: 'Small or Medium',
    traits: [DARK, 'Fire Resistance', 'Reach to the Blaze (Produce Flame cantrip → Burning Hands (L3) → Flame Blade (L5), each 1/LR)'],
    resistances: ['fire'], spells: [sp('produce-flame', 'Produce Flame', 0), sp('burning-hands', 'Burning Hands', 1, 3), sp('flame-blade', 'Flame Blade', 2, 5)],
  },
  'genasi-water': {
    size: 'Small or Medium', extraSpeeds: [{ mode: 'swim', feet: 30 }],
    traits: [DARK, 'Acid Resistance', 'Amphibious (breathe air and water)', 'Swim 30ft', 'Call to the Wave (Acid Splash cantrip → Create or Destroy Water (L3) → Water Walk (L5), each 1/LR)'],
    resistances: ['acid'], spells: [sp('acid-splash', 'Acid Splash', 0), sp('create-or-destroy-water', 'Create or Destroy Water', 1, 3), sp('water-walk', 'Water Walk', 3, 5)],
  },
  githyanki: {
    traits: ['Astral Knowledge (after each long rest: one skill and one weapon or tool proficiency until the next)', 'Githyanki Psionics (Mage Hand cantrip, invisible → Jump (L3) → Misty Step (L5), each 1/LR)', 'Psychic Resilience'],
    resistances: ['psychic'], spells: [sp('mage-hand', 'Mage Hand', 0), sp('jump', 'Jump', 1, 3), sp('misty-step', 'Misty Step', 2, 5)],
  },
  githzerai: {
    traits: ['Githzerai Psionics (Mage Hand cantrip, invisible → Shield (L3) → Detect Thoughts (L5), each 1/LR)', 'Mental Discipline (advantage on saves against being charmed or frightened)', 'Psychic Resilience'],
    resistances: ['psychic'], advantages: ['Saves vs charmed', 'Saves vs frightened'],
    spells: [sp('mage-hand', 'Mage Hand', 0), sp('shield', 'Shield', 1, 3), sp('detect-thoughts', 'Detect Thoughts', 2, 5)],
  },
  goliath: {
    uses: [pbUses('stones-endurance', "Stone's Endurance")],
    traits: ['Little Giant (Athletics; count as one size larger for carrying)', 'Mountain Born (cold resistance; acclimated to high altitude)', "Stone's Endurance (reaction: reduce damage by 1d12 + CON, PB times per long rest)"],
    resistances: ['cold'], grantedSkills: ['athletics'],
  },
  harengon: {
    uses: [pbUses('rabbit-hop', 'Rabbit Hop')], initiativePb: true,
    size: 'Small or Medium',
    traits: ['Hare-Trigger (add PB to initiative)', 'Leporine Senses (Perception)', 'Lucky Footwork (reaction: add 1d4 to a failed DEX save)', 'Rabbit Hop (bonus action: jump 5 × PB feet, PB times per long rest)'],
    grantedSkills: ['perception'],
  },
  kenku: {
    uses: [pbUses('kenku-recall', 'Kenku Recall')],
    size: 'Small or Medium',
    traits: ['Expert Duplication (advantage to copy writing or craftwork)', 'Kenku Recall (two skills of your choice; advantage on a skill check, PB times per long rest)', 'Mimicry (mimic sounds and voices; Insight against DC 8 + PB + CHA to tell)'],
    skillChoices: { count: 2, from: ['acrobatics', 'animalHandling', 'arcana', 'athletics', 'deception', 'history', 'insight', 'intimidation', 'investigation', 'medicine', 'nature', 'perception', 'performance', 'persuasion', 'religion', 'sleightOfHand', 'stealth', 'survival'] },
  },
  satyr: {
    naturalWeapons: [nat('Ram', 'bludgeoning')],
    speed: 35,
    traits: ['Fey (creature type)', 'Ram (unarmed strikes deal 1d6 + STR bludgeoning)', 'Magic Resistance (advantage on saves against spells)', 'Mirthful Leaps (add 1d8 feet to long and high jumps)', 'Reveler (Performance, Persuasion and one musical instrument)'],
    grantedSkills: ['performance', 'persuasion'], advantages: ['Saving throws vs spells'],
  },
  'sea-elf': {
    extraSpeeds: [{ mode: 'swim', feet: 30 }],
    traits: ['Child of the Sea (breathe air and water; cold resistance)', DARK, FEY_ANCESTRY, 'Friend of the Sea (speak simple ideas to beasts with a swimming speed)', 'Keen Senses (Perception)', 'Trance (long rest in 4 hours; two proficiencies until the next)', 'Swim 30ft'],
    resistances: ['cold'], grantedSkills: ['perception'], advantages: ['Saves vs charmed'],
  },
  'shadar-kai': {
    uses: [pbUses('blessing-of-the-raven-queen', 'Blessing of the Raven Queen')],
    traits: ['Blessing of the Raven Queen (bonus action: teleport 30 ft, PB times per long rest; from 3rd level, resistance to all damage until your next turn after)', DARK, FEY_ANCESTRY, 'Keen Senses (Perception)', 'Necrotic Resistance', 'Trance (long rest in 4 hours; two proficiencies until the next)'],
    resistances: ['necrotic'], grantedSkills: ['perception'], advantages: ['Saves vs charmed'],
  },
  tabaxi: {
    naturalWeapons: [nat("Cat's Claws", 'slashing')],
    size: 'Small or Medium', extraSpeeds: [{ mode: 'climb', feet: 30 }],
    traits: [DARK, "Cat's Claws (climb speed equal to walking; unarmed strikes deal 1d6 + STR slashing)", "Cat's Talent (Perception and Stealth)", 'Feline Agility (double speed for a turn; again after a turn without moving)'],
    grantedSkills: ['perception', 'stealth'],
  },
  tortle: {
    naturalWeapons: [nat('Claws', 'slashing')],
    size: 'Small or Medium', naturalArmor: { base: 17, addDex: false },
    traits: ['Claws (unarmed strikes deal 1d6 + STR slashing)', 'Hold Breath (1 hour)', 'Natural Armor (AC 17, no armor; a shield still adds)', "Nature's Intuition (one of Animal Handling, Medicine, Nature, Perception, Stealth, Survival)", 'Shell Defense (action: +4 AC and advantage on STR and CON saves, prone and speed 0, until you emerge)'],
    skillChoices: { count: 1, from: NATURE },
  },
  triton: {
    extraSpeeds: [{ mode: 'swim', feet: 30 }],
    traits: ['Amphibious (breathe air and water)', 'Control Air and Water (Fog Cloud → Gust of Wind (L3) → Water Walk (L5), each 1/LR)', DARK, 'Emissary of the Sea (speak simple ideas to swimming beasts, elementals and monstrosities)', 'Guardian of the Depths (cold resistance)', 'Swim 30ft'],
    resistances: ['cold'], spells: [sp('fog-cloud', 'Fog Cloud', 1), sp('gust-of-wind', 'Gust of Wind', 2, 3), sp('water-walk', 'Water Walk', 3, 5)],
  },
  bugbear: {
    traits: [DARK, FEY_ANCESTRY, 'Long-Limbed (+5 ft reach on your melee attacks on your turn)', 'Powerful Build', 'Sneaky (Stealth; move through spaces for a Small creature)', "Surprise Attack (+2d6 damage to a creature that hasn't had a turn yet this combat)"],
    grantedSkills: ['stealth'], advantages: ['Saves vs charmed'],
  },
  centaur: {
    naturalWeapons: [nat('Hooves', 'bludgeoning')],
    speed: 40,
    traits: ['Fey (creature type)', 'Charge (after moving 30 ft straight and hitting with a melee weapon: bonus-action hoof attack)', 'Equine Build (one size larger for carrying; climbing with hands and feet costs 4 extra feet)', 'Hooves (unarmed strikes deal 1d6 + STR bludgeoning)', 'Natural Affinity (one of Animal Handling, Medicine, Nature, Survival)'],
    skillChoices: { count: 1, from: ['animalHandling', 'medicine', 'nature', 'survival'] },
  },
  goblin: {
    uses: [pbUses('fury-of-the-small', 'Fury of the Small')],
    size: 'Small',
    traits: [DARK, FEY_ANCESTRY, 'Fury of the Small (extra damage equal to PB to a larger creature, PB times per long rest)', 'Nimble Escape (Disengage or Hide as a bonus action)'],
    advantages: ['Saves vs charmed'],
  },
  hobgoblin: {
    uses: [pbUses('fey-gift', 'Fey Gift'), pbUses('fortune-from-the-many', 'Fortune from the Many')],
    traits: [DARK, FEY_ANCESTRY, 'Fey Gift (Help as a bonus action, PB times per long rest; from 3rd level it also gives Hospitality, Passage or Spite)', 'Fortune from the Many (add the allies you can see within 30 ft, up to +3, to a missed roll, PB times per long rest)'],
    advantages: ['Saves vs charmed'],
  },
  lizardfolk: {
    uses: [pbUses('hungry-jaws', 'Hungry Jaws')], naturalWeapons: [nat('Bite', 'slashing')],
    naturalArmor: { base: 13, addDex: true }, extraSpeeds: [{ mode: 'swim', feet: 30 }],
    traits: ['Bite (unarmed strikes deal 1d6 + STR slashing)', 'Hold Breath (15 minutes)', 'Hungry Jaws (bonus action: a Bite that gives temporary HP equal to PB on a hit, PB times per long rest)', 'Natural Armor (AC 13 + DEX without armor)', "Nature's Intuition (two of Animal Handling, Medicine, Nature, Perception, Stealth, Survival)", 'Swim 30ft'],
    skillChoices: { count: 2, from: NATURE },
  },
  minotaur: {
    naturalWeapons: [nat('Horns', 'piercing')],
    traits: ['Horns (unarmed strikes deal 1d6 + STR piercing)', 'Goring Rush (after a 20-ft Dash: bonus-action Horns attack)', 'Hammering Horns (after a melee hit with the Attack action: bonus-action shove, STR save DC 8 + PB + STR)', 'Labyrinthine Recall (always know north; advantage on Survival to navigate or track)'],
  },
  orc: {
    uses: [pbUses('adrenaline-rush', 'Adrenaline Rush'), { key: 'relentless-endurance', name: 'Relentless Endurance', max: 1, recharge: 'long' }],
    traits: ['Adrenaline Rush (Dash as a bonus action and gain temporary HP equal to PB, PB times per long rest)', DARK, 'Powerful Build', 'Relentless Endurance (drop to 1 HP instead of 0, 1/LR)'],
  },
  'yuan-ti': {
    size: 'Small or Medium',
    traits: [DARK, 'Magic Resistance (advantage on saves against spells)', 'Poison Resilience (poison resistance; advantage on saves against being poisoned)', 'Serpentine Spellcasting (Poison Spray cantrip; Animal Friendship at will, on snakes only; Suggestion from 3rd level, 1/LR)'],
    resistances: ['poison'], advantages: ['Saving throws vs spells', 'Saves vs poisoned'],
    spells: [sp('poison-spray', 'Poison Spray', 0), { slug: 'animal-friendship', name: 'Animal Friendship', level: 1, ability: 'any' }, sp('suggestion', 'Suggestion', 2, 3)],
  },
}

/** The Monsters of the Multiverse version of a race, as a whole-race option */
function motmOption(slug: string, v: Version): RaceVariantOption {
  return {
    slug: 'motm', name: 'Monsters of the Multiverse', replacesRace: true,
    gains: ['+2 and +1 to scores you choose, or +1 to three', 'Common and one language of your choice', ...(v.size ? [`Size: ${v.size}`] : []), ...v.traits],
    givesUp: [`The ${OLDER[slug]} version's traits, spells and ability increases`],
    traits: v.traits,
    abilityBonuses: {}, chooseAbilityBonuses: 3,
    grantedLanguages: ['Common', 'one language of your choice'],
    ...(v.size ? { size: v.size } : {}),
    speed: v.speed ?? 30,
    ...(v.extraSpeeds ? { extraSpeeds: v.extraSpeeds } : {}),
    ...(v.spells ? { grantedSpells: v.spells } : {}),
    ...(v.resistances ? { resistances: v.resistances } : {}),
    ...(v.advantages ? { advantages: v.advantages } : {}),
    ...(v.grantedSkills ? { grantedSkills: v.grantedSkills } : {}),
    ...(v.skillChoices ? { skillChoices: v.skillChoices } : {}),
    ...(v.naturalArmor ? { naturalArmor: v.naturalArmor } : {}),
    ...(v.uses ? { uses: v.uses } : {}),
    ...(v.naturalWeapons ? { naturalWeapons: v.naturalWeapons } : {}),
    ...(v.initiativePb ? { initiativePb: true } : {}),
  }
}

/** Per race, its `version` variant group: keep the older book's race, or take the 2022 one */
export const MOTM_VERSIONS: Record<string, RaceVariantGroup> = Object.fromEntries(Object.entries(VERSIONS).map(([slug, v]) => [slug, {
  key: 'version',
  title: 'Version',
  source: MOTM,
  intro: `Monsters of the Multiverse rewrote this race: you place its ability increases, speak Common and one other language, and its traits change.`,
  standard: `Keep the ${OLDER[slug]} version`,
  options: [motmOption(slug, v)],
}]))
