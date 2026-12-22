import type { FeatDef, FeatOption } from '../content/loaders'
import { BATTLE_MASTER_MANEUVERS, CLASS_OPTIONS, ELDRITCH_INVOCATIONS, METAMAGIC_OPTIONS } from './classData'

/** A class option (a fighting style, maneuver, metamagic, invocation) as a feat's pick */
const classOption = (o: { slug: string; name: string; description: string }): FeatOption => ({ key: o.slug, name: o.name, description: o.description })

/** Eldritch Adept's invocations: one with a prerequisite of any kind only for a warlock who meets it;
 *  one with a use per rest brings its tracker */
const ADEPT_INVOCATIONS: FeatOption[] = ELDRITCH_INVOCATIONS.map(inv => ({
  ...classOption(inv),
  ...(inv.prerequisite || inv.levelRequirement ? { requires: {
    classSlug: 'warlock', level: inv.levelRequirement ?? 1,
    text: [inv.levelRequirement ? `warlock level ${inv.levelRequirement}` : 'a warlock', inv.prerequisite].filter(Boolean).join(', '),
  } } : {}),
  ...(inv.limitedUse ? { uses: [{ key: `inv-${inv.slug}`, name: inv.name, max: inv.limitedUse.uses === 'pb' ? 'pb' as const : 1, recharge: inv.limitedUse.recharge }] } : {}),
}))

/**
 * Curated overlay for feats. Keyed by feat slug.
 *
 * The scraper only extracts name + prerequisite + description; everything mechanical
 * (ability score increases, granted spells, proficiencies, passive bonuses, etc.)
 * lives here. Entries are merged on top of the scraped FeatDef at load time.
 *
 * For grants that require a player choice (e.g. Magic Initiate's "two spells from
 * a chosen class list"), populate `grantsSpells` — Creator.tsx and LevelUp.tsx
 * surface an inline chooser from this declaration via `resolveFeatGrants`.
 *
 * Audit via `npm run audit:content` to see which slugs still need filling.
 */
export const FEAT_OVERLAY: Record<string, Partial<FeatDef>> = {
  'alert': {
    initiativeBonus: 5,
    notes: [
      "Can't be surprised while conscious.",
      "Creatures don't gain advantage on attack rolls against you from being hidden.",
    ],
  },

  'mobile': {
    speedBonus: 10,
    notes: [
      "Difficult terrain costs no extra movement when you Dash.",
      "No opportunity attacks from creatures you attack this turn (hit or miss).",
    ],
  },

  'observant': {
    abilityScoreIncrease: { choose: 1, from: ['int', 'wis'], max: 20 },
    passivePerceptionBonus: 5,
    passiveInvestigationBonus: 5,
    notes: [
      "Can read lips if you can see a speaker's mouth and they speak a known language.",
    ],
  },

  'tough': {
    hpBonusPerLevel: 2,
    notes: [
      "HP maximum increases by 2 for every character level (applies retroactively).",
    ],
  },

  'war-caster': {
    concentrationAdvantage: true,
    notes: [
      "Advantage on CON saves to maintain concentration on a spell.",
      "Can perform somatic spell components even with weapons or shield in both hands.",
      "Reaction: cast a spell (1 action or less casting time) as an opportunity attack.",
    ],
  },

  'dragon-hide': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'con', 'cha'], max: 20 },
    naturalArmorBase: 13,
    notes: [
      "Natural armor: AC = 13 + DEX mod when not wearing armor.",
      "Claws are natural weapons dealing 1d4 slashing damage.",
    ],
  },

  'infernal-constitution': {
    abilityScoreIncrease: { choose: 1, from: ['con'], max: 20 },
    resistances: ['cold', 'poison'],
    advantages: ['Saving throws vs poisoned condition'],
    notes: [
      "Resistance to cold and poison damage.",
      "Advantage on saving throws against being poisoned.",
    ],
  },

  'squat-nimbleness': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex'], max: 20 },
    speedBonus: 5,
    grantsProficiencies: { skills: 1, skillsFrom: ['acrobatics', 'athletics'] },
    notes: [
      "Your walking speed increases by 5 feet.",
      "Proficiency in Acrobatics or Athletics (chosen below).",
      "Advantage on Strength (Athletics) or Dexterity (Acrobatics) checks to escape a grapple.",
    ],
  },

  // ── Feat Spells (explicit grants — no chooser needed) ────────────────────

  'drow-high-magic': {
    grantedSpells: [
      { slug: 'detect-magic', name: 'Detect Magic', level: 1 },
      { slug: 'levitate', name: 'Levitate', level: 2, usesPerLongRest: 1 },
      { slug: 'dispel-magic', name: 'Dispel Magic', level: 3, usesPerLongRest: 1 },
    ],
    notes: [
      "Detect Magic can be cast at will (no slot). Levitate and Dispel Magic 1/LR.",
    ],
  },

  'wood-elf-magic': {
    grantedCantrips: [{ slug: 'druidcraft', name: 'Druidcraft', level: 0 }],
    grantedSpells: [
      { slug: 'longstrider', name: 'Longstrider', level: 1, usesPerLongRest: 1 },
      { slug: 'pass-without-trace', name: 'Pass Without Trace', level: 2, usesPerLongRest: 1 },
    ],
    notes: [
      "Longstrider and Pass Without Trace can each be cast once per long rest without a slot.",
    ],
  },

  'fey-touched': {
    abilityScoreIncrease: { choose: 1, from: ['int', 'wis', 'cha'], max: 20 },
    grantedSpells: [
      { slug: 'misty-step', name: 'Misty Step', level: 2, usesPerLongRest: 1 },
    ],
    grantsSpells: {
      // 1st-level Enchantment OR Divination — pick one school via the overlay.
      // We default to Enchantment here; Divination players should re-pick the spell manually.
      fromSchool: ['divination', 'enchantment'],
      count: 1,
      maxLevel: 1,
      usesPerLongRest: 1,
    },
    notes: [
      "Misty Step can be cast once per long rest without expending a slot.",
      "Also learn one 1st-level Divination or Enchantment spell. Cast it once per long rest without a slot, or with your spell slots.",
    ],
  },

  'shadow-touched': {
    abilityScoreIncrease: { choose: 1, from: ['int', 'wis', 'cha'], max: 20 },
    grantedSpells: [
      { slug: 'invisibility', name: 'Invisibility', level: 2, usesPerLongRest: 1 },
    ],
    grantsSpells: {
      fromSchool: ['illusion', 'necromancy'],
      count: 1,
      maxLevel: 1,
      usesPerLongRest: 1,
    },
    notes: [
      "Invisibility can be cast once per long rest without expending a slot.",
      "Also learn one 1st-level Illusion or Necromancy spell. Cast it once per long rest without a slot, or with your spell slots.",
    ],
  },

  'fey-teleportation': {
    abilityScoreIncrease: { choose: 1, from: ['int', 'cha'], max: 20 },
    grantedSpells: [
      { slug: 'misty-step', name: 'Misty Step', level: 2, usesPerLongRest: 1, shortRest: true },
    ],
    spellAbility: 'int',
    notes: [
      "You learn Misty Step and can cast it once without a spell slot, regaining that on a short or long rest. Intelligence is your spellcasting ability for it.",
      "You learn to speak, read and write Sylvan.",
    ],
    grantsProficiencies: { languagesFixed: ['Sylvan'] },
  },

  'telepathic': {
    abilityScoreIncrease: { choose: 1, from: ['int', 'wis', 'cha'], max: 20 },
    grantedSpells: [
      { slug: 'detect-thoughts', name: 'Detect Thoughts', level: 2, usesPerLongRest: 1 },
    ],
    notes: [
      "Telepathy to any creature within 60ft you can see (no shared language needed).",
      "Detect Thoughts can be cast once per long rest without a slot.",
    ],
  },

  'telekinetic': {
    abilityScoreIncrease: { choose: 1, from: ['int', 'wis', 'cha'], max: 20 },
    grantedCantrips: [{ slug: 'mage-hand', name: 'Mage Hand (Improved)', level: 0 }],
    notes: [
      "Mage Hand is invisible and can be controlled as a bonus action.",
      "Can shove a creature within 30ft of the hand 5ft (as a bonus action).",
    ],
  },

  // ── Notes-only feats ─────────────────────────────────────────────────────

  'magic-initiate': {
    grantsSpells: {
      fromClassChoice: ['bard', 'cleric', 'druid', 'sorcerer', 'warlock', 'wizard'],
      cantripsCount: 2,
      count: 1,
      maxLevel: 1,
      usesPerLongRest: 1,
    },
    notes: [
      "Grants 2 cantrips and 1 1st-level spell from a chosen class list.",
      "The 1st-level spell can be cast once per long rest without a slot.",
    ],
  },

  'ritual-caster': {
    notes: [
      "Ritual book containing 2 ritual spells of your chosen class.",
      "Can cast spells from the book as rituals (without slots). Add new rituals from scrolls/books.",
    ],
  },

  'artificer-initiate': {
    grantsSpells: {
      fromList: 'artificer',
      cantripsCount: 1,
      count: 1,
      maxLevel: 1,
      usesPerLongRest: 1,
      abilityForCasting: 'int',
    },
    notes: [
      "Grants 1 Artificer cantrip and 1 1st-level Artificer spell.",
      "The 1st-level spell can be cast once per long rest without a slot (INT-based).",
      "Gain proficiency with one type of artisan's tools (chosen below).",
    ],
    grantsProficiencies: { tools: 1, toolKind: 'artisan' },
  },

  'lucky': {
    uses: [{ key: 'luck-points', name: 'Luck Points', max: 3, recharge: 'long' }],
    notes: [
      "3 luck points per long rest.",
      "Before a roll: spend a point to roll an extra d20, choose which result to use.",
      "Can also use a point to cancel advantage on an attack roll against you.",
    ],
  },

  // +1 to the chosen ability and proficiency in that ability's saving throw — the save
  // follows the ASI pick (see applyFeatAbilityIncrease).
  'resilient': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex', 'con', 'int', 'wis', 'cha'], max: 20 },
    grantsProficiencies: { saves: { count: 1 } },
  },

  'skilled': {
    grantsProficiencies: { skillsOrTools: 3 },
    notes: [
      "Proficiency in any combination of three skills or tools of your choice (chosen below).",
    ],
  },

  'skill-expert': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex', 'con', 'int', 'wis', 'cha'], max: 20 },
    grantedExpertise: 1,
    grantsProficiencies: { skills: 1 },
    notes: [
      "Proficiency in one skill of your choice (chosen below).",
      "Expertise in one skill you're proficient in: double your proficiency bonus for its checks (chosen below).",
    ],
  },

  'heavily-armored': {
    abilityScoreIncrease: { choose: 1, from: ['str'], max: 20 },
    grantsProficiencies: { armor: ['heavy'] },
    notes: ["Grants heavy armor proficiency."],
  },

  'lightly-armored': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex'], max: 20 },
    grantsProficiencies: { armor: ['light'] },
    notes: ["Grants light armor proficiency."],
  },

  'moderately-armored': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex'], max: 20 },
    grantsProficiencies: { armor: ['medium', 'shield'] },
    notes: ["Grants medium armor and shield proficiency."],
  },

  'weapon-master': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex'], max: 20 },
    grantsProficiencies: { weapons: 4 },
    notes: ["Proficiency with four simple or martial weapons of your choice (chosen below)."],
  },

  'linguist': {
    abilityScoreIncrease: { choose: 1, from: ['int'], max: 20 },
    grantsProficiencies: { languages: 3 },
    notes: ["You learn three languages of your choice (chosen below).", "You can write ciphers that others can't decipher unless you teach them, they succeed on an Intelligence check (DC your Intelligence score + your proficiency bonus), or they use magic."],
  },

  'great-weapon-master': {
    notes: [
      "On a crit or killing blow with a melee weapon, make one bonus action weapon attack.",
      "Before a heavy weapon attack: take −5 to hit, +10 to damage.",
    ],
  },

  'sharpshooter': {
    notes: [
      "Ignore half and three-quarters cover for ranged attacks.",
      "No disadvantage from attacking at long range.",
      "Before a ranged attack: take −5 to hit, +10 to damage.",
    ],
  },

  'polearm-master': {
    notes: [
      "Bonus action attack with the butt of a polearm (1d4 bludgeoning).",
      "Reaction: attack when a creature enters your reach.",
    ],
  },

  'crossbow-expert': {
    notes: [
      "Ignore the loading property of crossbows.",
      "No disadvantage on ranged attacks within 5ft.",
      "Bonus action: attack with a hand crossbow after a one-handed weapon attack.",
    ],
  },

  'sentinel': {
    notes: [
      "Opportunity attacks drop target speed to 0 for that turn.",
      "Can make OAs against creatures that Disengage.",
      "Reaction: attack when a creature within 5ft attacks someone other than you.",
    ],
  },

  'elven-accuracy': {
    abilityScoreIncrease: { choose: 1, from: ['dex', 'int', 'wis', 'cha'], max: 20 },
    notes: [
      "When you have advantage with a DEX, INT, WIS, or CHA attack roll, reroll one die and take the best of three.",
    ],
  },

  'inspiring-leader': {
    notes: [
      "Spend 10 min: grant up to 6 creatures (incl. yourself) temp HP = CHA mod + Proficiency Bonus.",
      "Recharges on short or long rest.",
    ],
  },

  'chef': {
    abilityScoreIncrease: { choose: 1, from: ['con', 'wis'], max: 20 },
    grantsProficiencies: { toolsFixed: ["Cook's utensils"] },
    notes: [
      "Proficiency with cook's utensils.",
      "During a short rest, with ingredients and cook's utensils, cook for up to 4 + your proficiency bonus creatures: at the end of the rest, each who eats and spends Hit Dice regains an extra 1d8 hit points.",
      "With an hour of work, or when you finish a long rest, cook a number of treats equal to your proficiency bonus (they last 8 hours). Eating one is a bonus action and gives temporary hit points equal to your proficiency bonus.",
    ],
  },

  'durable': {
    abilityScoreIncrease: { choose: 1, from: ['con'], max: 20 },
    notes: [
      "When rolling Hit Dice for short rest healing, minimum roll = 2 × CON mod.",
    ],
  },

  'mage-slayer': {
    notes: [
      "Reaction: attack a creature within 5ft when they cast a spell.",
      "Your attacks impose disadvantage on that creature's concentration save.",
      "Advantage on saving throws against spells cast by creatures within 5ft.",
    ],
  },

  'shield-master': {
    notes: [
      "Bonus action: shove a creature within 5ft after the Attack action.",
      "+2 to DEX saves while not incapacitated.",
      "Reaction: on a successful DEX save vs a damaging effect, take 0 instead of half.",
    ],
  },

  'tavern-brawler': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'con'], max: 20 },
    notes: [
      "Improvised weapons and unarmed strikes deal 1d4.",
      "Bonus action: attempt a grapple after hitting with an unarmed strike or improvised weapon.",
    ],
  },

  'heavy-armor-master': {
    abilityScoreIncrease: { choose: 1, from: ['str'], max: 20 },
    notes: [
      "Reduce B/P/S damage from non-magical attacks by 3 while wearing heavy armor.",
    ],
  },

  'charger': {
    notes: [
      "After using the Dash action, bonus action melee attack: +5 damage or push 10ft.",
    ],
  },

  'dungeon-delver': {
    notes: [
      "Advantage on Perception and Investigation checks to detect secret doors.",
      "Advantage on saves vs traps. Resistance to trap damage.",
      "Can search for traps while traveling at normal pace.",
    ],
  },

  'healer': {
    notes: [
      "Stabilize a creature with a healer's kit and restore 1 HP.",
      "Action: spend a healer's kit use to heal 1d6+4+creature's max hit dice HP (once per creature per SR).",
    ],
  },

  'savage-attacker': {
    notes: [
      "Once per turn when you roll weapon attack damage, roll the dice twice and take the higher result.",
    ],
  },

  'skulker': {
    notes: [
      "Can hide in dim light or darkness.",
      "Missing with a ranged attack while hidden doesn't reveal your position.",
      "Dim light doesn't impose disadvantage on Perception checks.",
    ],
  },

  'mounted-combatant': {
    notes: [
      "Advantage on melee attacks vs unmounted creatures smaller than your mount.",
      "Can redirect attacks targeting your mount to yourself.",
      "Mount takes 0 damage on a successful DEX save (half on fail).",
    ],
  },

  'martial-adept': {
    picks: { label: 'Maneuvers', count: 2, options: BATTLE_MASTER_MANEUVERS.map(classOption) },
    uses: [{ key: 'superiority-die', name: 'Superiority Die (d6)', max: 1, recharge: 'short' }],
    notes: [
      "You learn two maneuvers from the Battle Master's list (chosen below). A maneuver's saving throw DC is 8 + your proficiency bonus + your Strength or Dexterity modifier (your choice).",
      "You gain one superiority die, a d6, added to any you have from elsewhere. You regain it on a short or long rest.",
    ],
  },

  'grappler': {
    notes: [
      "Advantage on attack rolls vs creatures you are grappling.",
      "Can use an action to try to pin a grappled creature: both of you are restrained until the grapple ends.",
    ],
  },

  'spell-sniper': {
    grantsSpells: {
      fromClassChoice: ['bard', 'cleric', 'druid', 'sorcerer', 'warlock', 'wizard'],
      cantripsCount: 1,
      count: 0,
      attackRollOnly: true,
    },
    notes: [
      "Double the range of spells that require an attack roll.",
      "Ignore half-cover and three-quarters cover for spell attacks.",
      "Learn 1 cantrip that requires an attack roll, from the bard, cleric, druid, sorcerer, warlock or wizard list.",
    ],
  },

  'elemental-adept': {
    notes: [
      "Spells you cast ignore resistance to the chosen damage type.",
      "Treat 1s rolled on damage dice as 2s for that damage type.",
    ],
  },

  'fighting-initiate': {
    picks: { label: 'Fighting style', count: 1, options: (CLASS_OPTIONS.fighter.fightingStyles ?? []).map(classOption) },
    notes: [
      "You learn one Fighting Style from the fighter's list (chosen below), one you don't already have.",
      "Whenever you reach a level that grants an Ability Score Improvement, you can replace it with another you don't have.",
    ],
  },

  'eldritch-adept': {
    picks: { label: 'Eldritch Invocation', count: 1, options: ADEPT_INVOCATIONS },
    notes: [
      "You learn one Eldritch Invocation (chosen below). One with a prerequisite of any kind can be chosen only by a warlock who meets it.",
      "Whenever you reach a level that grants an Ability Score Improvement, you can replace it with another.",
    ],
  },

  'metamagic-adept': {
    picks: { label: 'Metamagic', count: 2, options: METAMAGIC_OPTIONS.map(classOption) },
    uses: [{ key: 'metamagic-points', name: 'Sorcery Points (Metamagic only)', max: 2, recharge: 'long' }],
    notes: [
      "You learn two Metamagic options (chosen below).",
      "You gain 2 sorcery points to spend only on Metamagic, added to any you have from elsewhere. You regain them on a long rest.",
      "Whenever you reach a level that grants an Ability Score Improvement, you can replace one of the options.",
    ],
  },

  'piercer': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex'], max: 20 },
    notes: [
      "Once per turn on a piercing damage hit, reroll one die and use either result.",
      "On a critical hit, roll one additional piercing damage die.",
    ],
  },

  'crusher': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'con'], max: 20 },
    notes: [
      "Once per turn on a bludgeoning hit, push the target 5ft.",
      "On a crit, all attacks vs that creature have advantage until start of your next turn.",
    ],
  },

  'slasher': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex'], max: 20 },
    notes: [
      "Once per turn on a slashing hit, reduce target speed by 10ft until start of your next turn.",
      "On a crit, target has disadvantage on attack rolls until start of your next turn.",
    ],
  },

  'poisoner': {
    grantsProficiencies: { toolsFixed: ["Poisoner's kit"] },
    notes: [
      "Proficiency with the poisoner's kit.",
      "When you make a damage roll that deals poison damage, it ignores resistance to poison damage.",
      "As a bonus action, coat a weapon or a piece of ammunition with poison; it lasts 1 minute or until you hit. A creature hit makes a DC 14 Constitution save or takes 2d8 poison damage and is poisoned until the end of your next turn.",
      "With an hour's work, a poisoner's kit and 50 gp of materials, make doses of this poison equal to your proficiency bonus.",
    ],
  },

  'gunner': {
    abilityScoreIncrease: { choose: 1, from: ['dex'], max: 20 },
    grantsProficiencies: { weaponsFixed: ['Firearms'] },
    notes: [
      "Proficiency with firearms.",
      "No disadvantage on ranged attacks within 5ft.",
      "Ignore the loading property of firearms.",
    ],
  },

  'dragon-fear': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'con', 'cha'], max: 20 },
    notes: [
      "Replace a Breath Weapon use: exhale fear in a 30ft cone (WIS DC 8+PB+CHA or frightened 1 min, saves each turn).",
    ],
  },

  'bountiful-luck': {
    notes: [
      "(Halfling only) Reaction: when a friendly creature within 30ft rolls a 1, they may reroll and must use the new result.",
    ],
  },

  'second-chance': {
    abilityScoreIncrease: { choose: 1, from: ['dex', 'con', 'cha'], max: 20 },
    notes: [
      "Reaction: when a creature hits you, force it to reroll the attack. 1 use per initiative.",
    ],
  },

  'fade-away': {
    abilityScoreIncrease: { choose: 1, from: ['dex', 'int'], max: 20 },
    notes: [
      "Reaction: become invisible when you take damage. Ends when you attack, deal damage, or force a save.",
    ],
  },

  'orcish-fury': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'con'], max: 20 },
    notes: [
      "Once per SR: on a weapon hit, deal one extra weapon damage die.",
      "When you use Relentless Endurance, make one weapon attack as a reaction.",
    ],
  },

  'flames-of-phlegethos': {
    abilityScoreIncrease: { choose: 1, from: ['int', 'cha'], max: 20 },
    notes: [
      "When you deal fire damage with a spell, reroll any 1s on the damage dice.",
      "When you cast a fire damage spell, wreath yourself in flames for 1 min (1d4 fire to melee attackers, sheds light).",
    ],
  },

  'prodigy': {
    grantedExpertise: 1,
    grantsProficiencies: { skills: 1, tools: 1, languages: 1 },
    notes: [
      "Proficiency in one skill and one tool of your choice, and one language of your choice (chosen below).",
      "Expertise in one skill you're proficient in: double your proficiency bonus for its checks (chosen below).",
    ],
  },

  'actor': {
    abilityScoreIncrease: { choose: 1, from: ['cha'], max: 20 },
    notes: [
      "Advantage on Deception and Performance checks when impersonating a creature or pretending to be someone else.",
      "Can mimic the speech of another person or sounds of creatures (WIS DC 17 to detect as fake on a contested check).",
    ],
  },

  'athlete': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex'], max: 20 },
    notes: [
      "Climb speed equals walking speed.",
      "Standing from prone costs only 5ft of movement.",
      "Running long jump and high jump require only 5ft of running start.",
    ],
  },

  'defensive-duelist': {
    notes: [
      "Reaction: when hit with a melee attack while wielding a finesse weapon you are proficient in, add your PB to AC for that attack.",
    ],
  },

  'dual-wielder': {
    notes: [
      "+1 to AC while wielding a weapon in each hand.",
      "Can use two-weapon fighting even if weapons aren't light.",
      "Draw or stow two weapons in the same time as one.",
    ],
  },

  'keen-mind': {
    abilityScoreIncrease: { choose: 1, from: ['int'], max: 20 },
    notes: [
      "Always know which direction is north.",
      "Always know the number of hours until sunrise or sunset.",
      "Perfectly recall anything you've seen or heard in the last month.",
    ],
  },

  'medium-armor-master': {
    notes: [
      "Wearing medium armor doesn't impose disadvantage on Stealth checks.",
      "DEX bonus to AC from medium armor increases to a maximum of +3 (instead of +2).",
    ],
  },

  // ── Racial feats from later books ─────────────────────────────────────────

  'dwarven-fortitude': {
    abilityScoreIncrease: { choose: 1, from: ['con'], max: 20 },
    notes: [
      "When you take the Dodge action in combat, you can spend one Hit Die to heal: roll it and add your CON modifier (minimum 1).",
    ],
  },

  'revenant-blade': {
    abilityScoreIncrease: { choose: 1, from: ['dex', 'str'], max: 20 },
    notes: [
      "+1 AC while you hold a double-bladed scimitar with two hands.",
      "A double-bladed scimitar has the finesse property for you.",
    ],
  },

  'svirfneblin-magic': {
    grantedSpells: [
      { slug: 'nondetection', name: 'Nondetection', level: 3 },
      { slug: 'blindness-deafness', name: 'Blindness/Deafness', level: 2, usesPerLongRest: 1 },
      { slug: 'blur', name: 'Blur', level: 2, usesPerLongRest: 1 },
      { slug: 'disguise-self', name: 'Disguise Self', level: 1, usesPerLongRest: 1 },
    ],
    notes: [
      "Nondetection on yourself at will, without its material component.",
      "Blindness/Deafness, Blur and Disguise Self once each per long rest.",
      "Intelligence is your spellcasting ability for these spells.",
    ],
  },

  // ── Eberron: Rising from the Last War ─────────────────────────────────────

  'aberrant-dragonmark': {
    abilityScoreIncrease: { choose: 1, from: ['con'], max: 20 },
    grantsSpells: { fromList: 'sorcerer', cantripsCount: 1, count: 1, maxLevel: 1, usesPerLongRest: 1 },
    notes: [
      "Learn a sorcerer cantrip and a 1st-level sorcerer spell. Cast the spell through your mark once per short or long rest (Constitution is your spellcasting ability for both).",
      "When you cast it through the mark, you can spend a Hit Die: an even roll gives you that many temporary hit points; an odd roll deals that much force damage to a random creature within 30 ft (you, if there's none).",
      "You develop a flaw (Aberrant Dragonmark Flaws table).",
    ],
  },

  // ── Fizban's Treasury of Dragons ──────────────────────────────────────────

  'gift-of-the-chromatic-dragon': {
    uses: [
      { key: 'chromatic-infusion', name: 'Chromatic Infusion', max: 1, recharge: 'long' },
      { key: 'reactive-resistance', name: 'Reactive Resistance', max: 'pb', recharge: 'long' },
    ],
    notes: [
      "Chromatic Infusion (bonus action, 1/LR): a simple or martial weapon you touch deals an extra 1d4 acid, cold, fire, lightning or poison damage (your choice) for 1 minute.",
      "Reactive Resistance (reaction, PB/LR): when you take acid, cold, fire, lightning or poison damage, you have resistance to that instance of it.",
    ],
  },

  'gift-of-the-gem-dragon': {
    abilityScoreIncrease: { choose: 1, from: ['int', 'wis', 'cha'], max: 20 },
    uses: [{ key: 'telekinetic-reprisal', name: 'Telekinetic Reprisal', max: 'pb', recharge: 'long' }],
    notes: [
      "Telekinetic Reprisal (reaction, PB/LR): when a creature within 10 ft damages you, it makes a STR save (DC 8 + PB + the increased ability's modifier): 2d8 force damage and pushed 10 ft on a failure, half and not pushed on a success.",
    ],
  },

  'gift-of-the-metallic-dragon': {
    grantedSpells: [{ slug: 'cure-wounds', name: 'Cure Wounds', level: 1, usesPerLongRest: 1 }],
    uses: [{ key: 'protective-wings', name: 'Protective Wings', max: 'pb', recharge: 'long' }],
    notes: [
      "Draconic Healing: Cure Wounds once per long rest without a slot, or with your slots (INT, WIS or CHA, chosen when you take the feat).",
      "Protective Wings (reaction, PB/LR): when you or a creature you can see within 5 ft is hit by an attack roll, add your proficiency bonus to its AC against that attack.",
    ],
  },

  // ── Strixhaven: A Curriculum of Chaos ─────────────────────────────────────

  'strixhaven-initiate': {
    choice: {
      label: 'College',
      options: [
        { key: 'lorehold', name: 'Lorehold', summary: 'Two of Light, Sacred Flame and Thaumaturgy; a 1st-level cleric or wizard spell',
          grantsSpells: { cantripsFrom: ['light', 'sacred-flame', 'thaumaturgy'], cantripsCount: 2, fromLists: ['cleric', 'wizard'], count: 1, maxLevel: 1, usesPerLongRest: 1 } },
        { key: 'prismari', name: 'Prismari', summary: 'Two of Fire Bolt, Prestidigitation and Ray of Frost; a 1st-level bard or sorcerer spell',
          grantsSpells: { cantripsFrom: ['fire-bolt', 'prestidigitation', 'ray-of-frost'], cantripsCount: 2, fromLists: ['bard', 'sorcerer'], count: 1, maxLevel: 1, usesPerLongRest: 1 } },
        { key: 'quandrix', name: 'Quandrix', summary: 'Two of Druidcraft, Guidance and Mage Hand; a 1st-level druid or wizard spell',
          grantsSpells: { cantripsFrom: ['druidcraft', 'guidance', 'mage-hand'], cantripsCount: 2, fromLists: ['druid', 'wizard'], count: 1, maxLevel: 1, usesPerLongRest: 1 } },
        { key: 'silverquill', name: 'Silverquill', summary: 'Two of Sacred Flame, Thaumaturgy and Vicious Mockery; a 1st-level bard or cleric spell',
          grantsSpells: { cantripsFrom: ['sacred-flame', 'thaumaturgy', 'vicious-mockery'], cantripsCount: 2, fromLists: ['bard', 'cleric'], count: 1, maxLevel: 1, usesPerLongRest: 1 } },
        { key: 'witherbloom', name: 'Witherbloom', summary: 'Two of Chill Touch, Druidcraft and Spare the Dying; a 1st-level druid or wizard spell',
          grantsSpells: { cantripsFrom: ['chill-touch', 'druidcraft', 'spare-the-dying'], cantripsCount: 2, fromLists: ['druid', 'wizard'], count: 1, maxLevel: 1, usesPerLongRest: 1 } },
      ],
    },
    notes: [
      "Cast the 1st-level spell once per long rest without a slot, or with your slots.",
      "Your spellcasting ability for these spells is INT, WIS or CHA (chosen when you take the feat).",
    ],
  },

  'strixhaven-mascot': {
    uses: [{ key: 'mascot-swap', name: 'Mascot Swap', max: 1, recharge: 'long' }],
    notes: [
      "Cast Find Familiar as a ritual; your familiar can take your college's mascot form.",
      "When you take the Attack action, you can forgo one attack to let your mascot make one attack with its reaction.",
      "As an action, swap places with your mascot within 60 ft (1/LR, or spend a 2nd-level or higher slot to do it again).",
    ],
  },

  // ── Dragonlance: Shadow of the Dragon Queen ───────────────────────────────

  'initiate-of-high-sorcery': {
    choice: {
      label: 'Moon',
      options: [
        { key: 'nuitari', name: 'Nuitari (black)', summary: 'Two of Dissonant Whispers, False Life, Hex and Ray of Sickness',
          grantsSpells: { cantripsFromList: 'wizard', cantripsCount: 1, spellsFrom: ['dissonant-whispers', 'false-life', 'hex', 'ray-of-sickness'], count: 2, maxLevel: 1, usesPerLongRest: 1 } },
        { key: 'lunitari', name: 'Lunitari (red)', summary: 'Two of Color Spray, Disguise Self, Feather Fall and Longstrider',
          grantsSpells: { cantripsFromList: 'wizard', cantripsCount: 1, spellsFrom: ['color-spray', 'disguise-self', 'feather-fall', 'longstrider'], count: 2, maxLevel: 1, usesPerLongRest: 1 } },
        { key: 'solinari', name: 'Solinari (white)', summary: 'Two of Comprehend Languages, Detect Evil and Good, Protection from Evil and Good and Shield',
          grantsSpells: { cantripsFromList: 'wizard', cantripsCount: 1, spellsFrom: ['comprehend-languages', 'detect-evil-and-good', 'protection-from-evil-and-good', 'shield'], count: 2, maxLevel: 1, usesPerLongRest: 1 } },
      ],
    },
    notes: [
      "Learn a wizard cantrip and two 1st-level spells of your moon. Cast each 1st-level spell once per long rest without a slot, or with your slots.",
      "Your spellcasting ability for these spells is INT, WIS or CHA (chosen when you take the feat).",
    ],
  },

  'adept-of-the-black-robes': {
    grantsSpells: { fromSchool: ['enchantment', 'necromancy'], count: 1, minLevel: 2, maxLevel: 2, usesPerLongRest: 1 },
    notes: [
      "Ambitious Magic: a 2nd-level Enchantment or Necromancy spell, once per long rest without a slot (or with your slots).",
      "Life Channel: when a creature within 60 ft fails a save against a damaging spell you cast, spend Hit Dice equal to the spell's level, roll them and add the total to the damage it takes.",
    ],
  },

  'adept-of-the-red-robes': {
    grantsSpells: { fromSchool: ['illusion', 'transmutation'], count: 1, minLevel: 2, maxLevel: 2, usesPerLongRest: 1 },
    uses: [{ key: 'magical-balance', name: 'Magical Balance', max: 'pb', recharge: 'long' }],
    notes: [
      "Insightful Magic: a 2nd-level Illusion or Transmutation spell, once per long rest without a slot (or with your slots).",
      "Magical Balance (PB/LR): when an attack roll or ability check's d20 shows 9 or lower, treat it as a 10.",
    ],
  },

  'adept-of-the-white-robes': {
    grantsSpells: { fromSchool: ['abjuration', 'divination'], count: 1, minLevel: 2, maxLevel: 2, usesPerLongRest: 1 },
    notes: [
      "Protective Magic: a 2nd-level Abjuration or Divination spell, once per long rest without a slot (or with your slots).",
      "Protective Ward (reaction, spend a slot): when you or a creature within 30 ft takes damage, reduce it by that many d6 (the slot's level) + your spellcasting ability modifier.",
    ],
  },

  'divinely-favored': {
    grantedSpells: [{ slug: 'augury', name: 'Augury', level: 2, usesPerLongRest: 1 }],
    choice: {
      label: 'Alignment',
      options: [
        { key: 'good', name: 'Good', summary: 'A cleric cantrip and a 1st-level cleric spell',
          grantsSpells: { cantripsFromList: 'cleric', cantripsCount: 1, fromList: 'cleric', count: 1, maxLevel: 1, usesPerLongRest: 1 } },
        { key: 'neutral', name: 'Neutral', summary: 'A cleric cantrip and a 1st-level druid spell',
          grantsSpells: { cantripsFromList: 'cleric', cantripsCount: 1, fromList: 'druid', count: 1, maxLevel: 1, usesPerLongRest: 1 } },
        { key: 'evil', name: 'Evil', summary: 'A cleric cantrip and a 1st-level warlock spell',
          grantsSpells: { cantripsFromList: 'cleric', cantripsCount: 1, fromList: 'warlock', count: 1, maxLevel: 1, usesPerLongRest: 1 } },
      ],
    },
    notes: [
      "Cast the 1st-level spell and Augury once per long rest each without a slot, or with your slots.",
      "Your spellcasting ability for these spells is INT, WIS or CHA (chosen when you take the feat); a holy symbol can be your spellcasting focus for spells using it.",
    ],
  },

  'squire-of-solamnia': {
    uses: [{ key: 'precise-strike', name: 'Precise Strike', max: 'pb', recharge: 'long' }],
    notes: [
      "Mount Up: mounting or dismounting costs only 5 ft of movement.",
      "Precise Strike (once per turn): give a weapon attack roll advantage; if it hits, add 1d8 to the damage. A use is spent only on a hit (PB/LR).",
    ],
  },

  'knight-of-the-crown': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex', 'con'], max: 20 },
    uses: [{ key: 'commanding-rally', name: 'Commanding Rally', max: 'pb', recharge: 'long' }],
    notes: [
      "Commanding Rally (bonus action, PB/LR): an ally within 30 ft who can see or hear you makes one weapon attack with its reaction, adding 1d8 to the damage if it hits.",
    ],
  },

  'knight-of-the-rose': {
    abilityScoreIncrease: { choose: 1, from: ['con', 'wis', 'cha'], max: 20 },
    uses: [{ key: 'bolstering-rally', name: 'Bolstering Rally', max: 'pb', recharge: 'long' }],
    notes: [
      "Bolstering Rally (bonus action, PB/LR): a creature within 30 ft (you included) gains 1d8 + PB + the increased ability's modifier temporary hit points.",
    ],
  },

  'knight-of-the-sword': {
    abilityScoreIncrease: { choose: 1, from: ['int', 'wis', 'cha'], max: 20 },
    uses: [{ key: 'demoralizing-strike', name: 'Demoralizing Strike', max: 'pb', recharge: 'long' }],
    notes: [
      "Demoralizing Strike (once per turn, PB/LR): when you hit with a weapon attack, the target makes a WIS save (DC 8 + PB + the increased ability's modifier) or is frightened of you until the end of your next turn; on a success it has disadvantage on its next attack roll.",
    ],
  },

  // ── Bigby Presents: Glory of the Giants ───────────────────────────────────

  'strike-of-the-giants': {
    uses: [{ key: 'giants-strike', name: 'Strike of the Giants', max: 'pb', recharge: 'long' }],
    choice: {
      label: 'Strike',
      options: [
        { key: 'cloud', name: 'Cloud Strike', summary: '+1d4 thunder; you turn invisible to it',
          notes: ["Cloud Strike: +1d4 thunder damage; on a failed WIS save you're invisible to the target until the start of your next turn, or until you attack or cast a spell."] },
        { key: 'fire', name: 'Fire Strike', summary: '+1d10 fire',
          notes: ['Fire Strike: +1d10 fire damage.'] },
        { key: 'frost', name: 'Frost Strike', summary: '+1d6 cold; its speed drops to 0',
          notes: ["Frost Strike: +1d6 cold damage; on a failed CON save the target's speed is 0 until the start of your next turn."] },
        { key: 'hill', name: 'Hill Strike', summary: "+1d6 of the weapon's type; knocked prone",
          notes: ["Hill Strike: +1d6 damage of the weapon's type; on a failed STR save the target is knocked prone."] },
        { key: 'stone', name: 'Stone Strike', summary: '+1d6 force; pushed 10 ft',
          notes: ['Stone Strike: +1d6 force damage; on a failed STR save the target is pushed 10 ft away from you.'] },
        { key: 'storm', name: 'Storm Strike', summary: '+1d6 lightning; disadvantage on its attacks',
          notes: ['Storm Strike: +1d6 lightning damage; on a failed CON save the target has disadvantage on attack rolls until the start of your next turn.'] },
      ],
    },
    notes: [
      "Once per turn, when you hit with a melee weapon attack or a thrown weapon (PB/LR). Save DC 8 + PB + your STR or CON modifier.",
    ],
  },

  'ember-of-the-fire-giant': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'con', 'wis'], max: 20 },
    resistances: ['fire'],
    uses: [{ key: 'searing-ignition', name: 'Searing Ignition', max: 'pb', recharge: 'long' }],
    notes: [
      "Born of Flame: resistance to fire damage.",
      "Searing Ignition (replaces an attack, once per turn, PB/LR): creatures you choose within 15 ft make a DEX save (DC 8 + PB + the increased ability's modifier): 1d8 + PB fire damage and blinded until the start of your next turn, or half damage on a success.",
    ],
  },

  'fury-of-the-frost-giant': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'con', 'wis'], max: 20 },
    resistances: ['cold'],
    uses: [{ key: 'frigid-retaliation', name: 'Frigid Retaliation', max: 'pb', recharge: 'long' }],
    notes: [
      "Born of Ice: resistance to cold damage.",
      "Frigid Retaliation (reaction, PB/LR): when a creature within 30 ft hits and damages you, it makes a CON save (DC 8 + PB + the increased ability's modifier) or takes 1d8 + PB cold damage and its speed is 0 until the end of its next turn.",
    ],
  },

  'guile-of-the-cloud-giant': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'con', 'cha'], max: 20 },
    uses: [{ key: 'cloudy-escape', name: 'Cloudy Escape', max: 'pb', recharge: 'long' }],
    notes: [
      "Cloudy Escape (reaction, PB/LR): when a creature hits you with an attack roll, you have resistance to its damage, then teleport up to 30 ft to a space you can see.",
    ],
  },

  'keenness-of-the-stone-giant': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'con', 'wis'], max: 20 },
    uses: [{ key: 'stone-throw', name: 'Stone Throw', max: 'pb', recharge: 'long' }],
    notes: [
      "Cavernous Sight: darkvision 60 ft (or 60 ft more if you already have it).",
      "Stone Throw (bonus action, PB/LR): a ranged spell attack (60 ft, the increased ability) with a rock: 1d10 force damage, and a STR save (DC 8 + PB + that modifier) or it's knocked prone.",
    ],
  },

  'soul-of-the-storm-giant': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'wis', 'cha'], max: 20 },
    uses: [{ key: 'maelstrom-aura', name: 'Maelstrom Aura', max: 'pb', recharge: 'long' }],
    notes: [
      "Maelstrom Aura (bonus action, PB/LR, until the start of your next turn): a 10-ft aura; you have resistance to lightning and thunder damage and attacks against you have disadvantage; a creature starting its turn in it makes a STR save (DC 8 + PB + the increased ability's modifier) or its speed is halved.",
    ],
  },

  'vigor-of-the-hill-giant': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'con', 'wis'], max: 20 },
    notes: [
      "Bulwark (reaction): when an effect would move you 5 ft or more or knock you prone, you aren't moved and don't fall prone.",
      "Iron Stomach: when you eat during a short rest and spend Hit Dice, regain extra hit points equal to your CON modifier + PB.",
    ],
  },

  'rune-shaper': {
    grantedSpells: [{ slug: 'comprehend-languages', name: 'Comprehend Languages', level: 1, usesPerLongRest: 1 }],
    choice: {
      label: 'Spellcasting ability',
      options: [
        { key: 'int', name: 'Intelligence', summary: 'Its spells are cast with Intelligence.', spellAbility: 'int' },
        { key: 'wis', name: 'Wisdom', summary: 'Its spells are cast with Wisdom.', spellAbility: 'wis' },
        { key: 'cha', name: 'Charisma', summary: 'Its spells are cast with Charisma.', spellAbility: 'cha' },
      ],
    },
    // Rune Magic: the runes known, each a spell (picked on the feat's card)
    picks: {
      label: 'Runes',
      count: 'half-pb',
      options: [
        { key: 'cloud', name: 'Cloud', summary: 'Fog Cloud', grantedSpells: [{ slug: 'fog-cloud', name: 'Fog Cloud', level: 1, usesPerLongRest: 1 }] },
        { key: 'death', name: 'Death', summary: 'Inflict Wounds', grantedSpells: [{ slug: 'inflict-wounds', name: 'Inflict Wounds', level: 1, usesPerLongRest: 1 }] },
        { key: 'dragon', name: 'Dragon', summary: 'Chromatic Orb', grantedSpells: [{ slug: 'chromatic-orb', name: 'Chromatic Orb', level: 1, usesPerLongRest: 1 }] },
        { key: 'enemy', name: 'Enemy', summary: 'Disguise Self', grantedSpells: [{ slug: 'disguise-self', name: 'Disguise Self', level: 1, usesPerLongRest: 1 }] },
        { key: 'fire', name: 'Fire', summary: 'Burning Hands', grantedSpells: [{ slug: 'burning-hands', name: 'Burning Hands', level: 1, usesPerLongRest: 1 }] },
        { key: 'friend', name: 'Friend', summary: 'Speak with Animals', grantedSpells: [{ slug: 'speak-with-animals', name: 'Speak with Animals', level: 1, usesPerLongRest: 1 }] },
        { key: 'frost', name: 'Frost', summary: 'Armor of Agathys', grantedSpells: [{ slug: 'armor-of-agathys', name: 'Armor of Agathys', level: 1, usesPerLongRest: 1 }] },
        { key: 'hill', name: 'Hill', summary: 'Goodberry', grantedSpells: [{ slug: 'goodberry', name: 'Goodberry', level: 1, usesPerLongRest: 1 }] },
        { key: 'journey', name: 'Journey', summary: 'Longstrider', grantedSpells: [{ slug: 'longstrider', name: 'Longstrider', level: 1, usesPerLongRest: 1 }] },
        { key: 'king', name: 'King', summary: 'Command', grantedSpells: [{ slug: 'command', name: 'Command', level: 1, usesPerLongRest: 1 }] },
        { key: 'mountain', name: 'Mountain', summary: 'Entangle', grantedSpells: [{ slug: 'entangle', name: 'Entangle', level: 1, usesPerLongRest: 1 }] },
        { key: 'stone', name: 'Stone', summary: 'Sanctuary', grantedSpells: [{ slug: 'sanctuary', name: 'Sanctuary', level: 1, usesPerLongRest: 1 }] },
        { key: 'storm', name: 'Storm', summary: 'Thunderwave', grantedSpells: [{ slug: 'thunderwave', name: 'Thunderwave', level: 1, usesPerLongRest: 1 }] },
      ],
    },
    notes: [
      "Comprehend Languages once per long rest without a slot, or with your slots.",
      "Rune Magic: you know runes equal to half your PB (rounded down). After a long rest, inscribe each on an object; while you carry it you know its spell, can cast it with your slots, and once per long rest without a slot or material components.",
      "Each time you gain a level, you can replace one rune you know with another.",
    ],
  },

  // ── Planescape: Adventures in the Multiverse ──────────────────────────────

  'scion-of-the-outer-planes': {
    choice: {
      label: 'Plane',
      options: [
        { key: 'chaotic', name: 'Chaotic Outer Plane', summary: 'Poison resistance, Minor Illusion',
          resistances: ['poison'], grantedCantrips: [{ slug: 'minor-illusion', name: 'Minor Illusion', level: 0 }] },
        { key: 'evil', name: 'Evil Outer Plane', summary: 'Necrotic resistance, Chill Touch',
          resistances: ['necrotic'], grantedCantrips: [{ slug: 'chill-touch', name: 'Chill Touch', level: 0 }] },
        { key: 'good', name: 'Good Outer Plane', summary: 'Radiant resistance, Sacred Flame',
          resistances: ['radiant'], grantedCantrips: [{ slug: 'sacred-flame', name: 'Sacred Flame', level: 0 }] },
        { key: 'lawful', name: 'Lawful Outer Plane', summary: 'Force resistance, Guidance',
          resistances: ['force'], grantedCantrips: [{ slug: 'guidance', name: 'Guidance', level: 0 }] },
        { key: 'outlands', name: 'The Outlands', summary: 'Psychic resistance, Mage Hand',
          resistances: ['psychic'], grantedCantrips: [{ slug: 'mage-hand', name: 'Mage Hand', level: 0 }] },
      ],
    },
    notes: [
      "Cast the cantrip without material components; your spellcasting ability for it is INT, WIS or CHA (chosen when you take the feat).",
    ],
  },

  'agent-of-order': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex', 'con', 'int', 'wis', 'cha'], max: 20 },
    uses: [{ key: 'stasis-strike', name: 'Stasis Strike', max: 'pb', recharge: 'long' }],
    notes: [
      "Stasis Strike (once per turn, PB/LR): when you damage a creature within 60 ft, deal an extra 1d8 force damage; it makes a WIS save (DC 8 + PB + your Scion spellcasting modifier) or is restrained until the start of your next turn.",
    ],
  },

  'baleful-scion': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex', 'con', 'int', 'wis', 'cha'], max: 20 },
    uses: [{ key: 'grasp-of-avarice', name: 'Grasp of Avarice', max: 'pb', recharge: 'long' }],
    notes: [
      "Grasp of Avarice (once per turn, PB/LR): when you damage a creature within 60 ft, deal an extra 1d6 + PB necrotic damage and regain that many hit points.",
    ],
  },

  'cohort-of-chaos': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex', 'con', 'int', 'wis', 'cha'], max: 20 },
    notes: [
      "Chaotic Flare: when you roll a 1 or a 20 on an attack roll or saving throw, roll a d4 (lasts until the end of your next turn; one at a time): 1 Battle Fury (a creature you see has advantage on attacks, disadvantage on checks), 2 Disruption Field (1d8 force to creatures starting within 5 ft), 3 Unbound (teleport with your movement), 4 Wailing Winds (disadvantage on WIS saves within 15 ft).",
    ],
  },

  'outlands-envoy': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex', 'con', 'int', 'wis', 'cha'], max: 20 },
    grantedSpells: [
      { slug: 'misty-step', name: 'Misty Step', level: 2, usesPerLongRest: 1 },
      { slug: 'tongues', name: 'Tongues', level: 3, usesPerLongRest: 1 },
    ],
    notes: [
      "Crossroads Emissary: Misty Step and Tongues (no material component) once each per long rest without a slot, or with your slots, using your Scion spellcasting ability.",
    ],
  },

  'planar-wanderer': {
    notes: [
      "Planar Adaptation: after each long rest, resistance to acid, cold or fire (your choice) until your next long rest.",
      "Portal Cracker (action): open or close a portal within 5 ft for 1 hour with a DC 20 INT (Arcana) check; on a failure take 3d8 psychic and can't try that portal again until a long rest.",
      "Portal Sense: you know the direction to the last portal you used; as an action (1/LR) sense portals within 30 ft.",
    ],
  },

  'righteous-heritor': {
    abilityScoreIncrease: { choose: 1, from: ['str', 'dex', 'con', 'int', 'wis', 'cha'], max: 20 },
    uses: [{ key: 'soothe-pain', name: 'Soothe Pain', max: 'pb', recharge: 'long' }],
    notes: [
      "Soothe Pain (reaction, PB/LR): when you or a creature within 30 ft takes damage, reduce it by 1d10 + PB.",
    ],
  },

  // ── The Book of Many Things ───────────────────────────────────────────────

  'cartomancer': {
    grantedCantrips: [{ slug: 'prestidigitation', name: 'Prestidigitation', level: 0 }],
    uses: [{ key: 'hidden-ace', name: 'Hidden Ace', max: 1, recharge: 'long' }],
    notes: [
      "A card deck can be your spellcasting focus. Card Tricks: Prestidigitation, its components hidden as conversation and card handling.",
      "Hidden Ace: after a long rest, imbue a card with a spell from your class list (casting time 1 action, a level you have slots for) for 8 hours; flourish it as a bonus action to cast it.",
    ],
  },
}
