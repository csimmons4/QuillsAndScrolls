import { Character, CharacterClass, Ability, Skill, SKILL_ABILITY } from './model'
import type { ContentData } from '../content/ContentProvider'
import { ELDRITCH_INVOCATIONS, optionalFeaturesTaken, resolveCasterType } from '../data/classData'

export function abilityMod(score: number): number {
  return Math.floor((score - 10) / 2)
}

export function proficiencyBonus(totalLevel: number): number {
  return Math.ceil(totalLevel / 4) + 1
}

export function totalLevel(char: Character): number {
  return char.classes.reduce((s, c) => s + c.level, 0)
}

/** featuresChosen key: an ability for each +2 a manual or tome gave its maximum (one entry per book read) */
export const SCORE_MAX_KEY = 'score-max-raised'

/** An ability score's maximum: 20, 24 for STR and CON from Primal Champion (barbarian 20), and 2 more for
 *  each manual or tome of it read (DMG: "increases by 2, as does your maximum for that score") */
export function scoreMaximum(char: Pick<Character, 'classes' | 'featuresChosen'>, ability: Ability): number {
  const raised = char.featuresChosen.find(f => f.key === SCORE_MAX_KEY)?.value
  const books = (Array.isArray(raised) ? raised : raised ? [raised] : []).filter(a => a === ability).length
  const primal = (ability === 'str' || ability === 'con') && (char.classes.find(c => c.classSlug === 'barbarian')?.level ?? 0) >= 20
  return (primal ? 24 : 20) + 2 * books
}

/** A score raised by `by`, to at most `max`, and never lowered (a manual may have taken it past 20) */
export const raiseScore = (score: number, by: number, max: number) => Math.max(score, Math.min(max, score + by))

export function profBonus(char: Character): number {
  return proficiencyBonus(totalLevel(char))
}

export function abilityModFor(char: Character, ability: Ability): number {
  return abilityMod(char.abilityScores[ability])
}

export function hasBardJackOfAllTrades(char: Character): boolean {
  return char.classes.some(c => c.classSlug === 'bard' && c.level >= 2)
}

export function skillMod(char: Character, skill: Skill): number {
  const base = abilityModFor(char, SKILL_ABILITY[skill])
  const pb = profBonus(char)
  if (char.skillExpertise.includes(skill)) return base + pb * 2
  if (char.skillProficiencies.includes(skill)) return base + pb
  return base + halfProficiencyOn(char, SKILL_ABILITY[skill])
}

export function saveMod(char: Character, ability: Ability): number {
  const base = abilityModFor(char, ability)
  if (char.saveProficiencies.includes(ability) || classSaveProficiencies(char)[ability]) return base + profBonus(char)
  return base
}

/** Saving throws a class feature makes you proficient in, whatever is ticked on the sheet:
 *  Diamond Soul (monk 14) all of them, Slippery Mind (rogue 15) Wisdom. Ability → the feature. */
export function classSaveProficiencies(char: Character): Partial<Record<Ability, string>> {
  const out: Partial<Record<Ability, string>> = {}
  if (char.classes.some(c => c.classSlug === 'rogue' && c.level >= 15)) out.wis = 'Slippery Mind'
  // Iron Mind (Gloom Stalker 7) and Elegant Courtier (Samurai 7): Wisdom saves, or Intelligence or
  // Charisma saves when you already have Wisdom's (the subclass choice of the same key; none until picked)
  const wisOrPick = (cls: string, sub: string, key: string, feature: string) => {
    if (!char.classes.some(c => c.classSlug === cls && c.subclassSlug === sub && c.level >= 7)) return
    if (!char.saveProficiencies.includes('wis')) { out.wis = feature; return }
    const v = char.featuresChosen.find(f => f.key === key)?.value
    const pick = Array.isArray(v) ? v[0] : v
    if (pick === 'int' || pick === 'cha') out[pick] = feature
  }
  wisOrPick('ranger', 'gloom-stalker', 'iron-mind', 'Iron Mind')
  wisOrPick('fighter', 'samurai', 'elegant-courtier', 'Elegant Courtier')
  // A Transmuter's Stone set to Constitution saves
  const stone = char.featuresChosen.find(f => f.key === 'transmuters-stone')?.value
  if (char.classes.some(c => c.classSlug === 'wizard' && c.subclassSlug === 'transmutation' && c.level >= 6) && (Array.isArray(stone) ? stone[0] : stone) === 'con-save') out.con = "Transmuter's Stone"
  if (char.classes.some(c => c.classSlug === 'monk' && c.level >= 14)) {
    for (const a of ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const) out[a] = 'Diamond Soul'
  }
  return out
}

export function passivePerception(char: Character): number {
  return 10 + skillMod(char, 'perception')
}

/** Max HP from hit dice + CON, plus per-level race bonuses (Hill Dwarf) and Draconic
 *  Resilience. Feat bonuses (Tough) are added by the caller from FeatBonuses. */
export function hpMax(char: Character, content: ContentData | null): number {
  if (char.hp.maxOverride !== undefined) return char.hp.maxOverride
  const conMod = abilityModFor(char, 'con')
  let total = 0
  for (const cc of char.classes) {
    const classDef = content?.classes.find(c => c.slug === cc.classSlug)
    const hitDie = classDef?.hitDie ?? 8
    const rolls = cc.hitDieRolls
    for (let i = 0; i < cc.level; i++) {
      const roll = rolls[i] ?? Math.floor(hitDie / 2) + 1
      total += roll + conMod
    }
  }
  const race = content?.races.find(r => r.slug === char.raceSlug)
  const subrace = race?.subraces?.find(s => s.slug === char.subraceSlug)
  total += ((race?.hpBonusPerLevel ?? 0) + (subrace?.hpBonusPerLevel ?? 0)) * totalLevel(char)
  const draconic = char.classes.find(c => c.classSlug === 'sorcerer' && c.subclassSlug === 'draconic')
  if (draconic) total += draconic.level
  return Math.max(1, total)
}

/** Half proficiency on checks with `ability` that a character isn't proficient in — Jack of All
 *  Trades (Bard 2: any ability, rounded down) or Remarkable Athlete (Champion 7: STR, DEX and
 *  CON, rounded up). Initiative is a Dex check. */
function halfProficiencyOn(char: Character, ability: Ability): number {
  const pb = profBonus(char)
  const jack = hasBardJackOfAllTrades(char) ? Math.floor(pb / 2) : 0
  const athlete = ['str', 'dex', 'con'].includes(ability)
    && char.classes.some(c => c.classSlug === 'fighter' && c.subclassSlug === 'champion' && c.level >= 7)
    ? Math.ceil(pb / 2) : 0
  return Math.max(jack, athlete)
}

/** Initiative from DEX and class features. Feat and item bonuses are added by the caller. */
export function initiativeBonus(char: Character): number {
  return abilityModFor(char, 'dex') + halfProficiencyOn(char, 'dex')
    + initiativeFeatures(char).reduce((s, f) => s + f.bonus, 0)
}

/** Subclass features that add an ability modifier to initiative: Dread Ambusher (Gloom Stalker 3,
 *  WIS), Rakish Audacity (Swashbuckler 3, CHA), Tactical Wit (War Magic 2) and Temporal Awareness
 *  (Chronurgy 2), both INT. A negative modifier isn't taken. */
export function initiativeFeatures(char: Character): Array<{ name: string; bonus: number }> {
  const has = (cls: string, sub: string, lvl: number) => char.classes.some(c => c.classSlug === cls && c.subclassSlug === sub && c.level >= lvl)
  const out: Array<{ name: string; bonus: number }> = []
  const add = (name: string, ability: Ability) => out.push({ name, bonus: Math.max(0, abilityModFor(char, ability)) })
  if (has('ranger', 'gloom-stalker', 3)) add('Dread Ambusher', 'wis')
  if (has('rogue', 'swashbuckler', 3)) add('Rakish Audacity', 'cha')
  if (has('wizard', 'war-magic', 2)) add('Tactical Wit', 'int')
  if (has('wizard', 'chronurgy', 2)) add('Temporal Awareness', 'int')
  // Aura of the Sentinel (Oath of the Watchers 7): the proficiency bonus
  if (has('paladin', 'watchers', 7)) out.push({ name: 'Aura of the Sentinel', bonus: profBonus(char) })
  return out
}

/** How many magic items the character can be attuned to: 3, or an artificer's 4 at 10th level
 *  (Magic Item Adept), 5 at 14th (Magic Item Savant) and 6 at 18th (Magic Item Master) */
export function attunementSlots(char: Character): number {
  const art = char.classes.find(c => c.classSlug === 'artificer')?.level ?? 0
  return art >= 18 ? 6 : art >= 14 ? 5 : art >= 10 ? 4 : 3
}

export function monkSpeedBonus(char: Character): number {
  const entry = char.classes.find(c => c.classSlug === 'monk')
  if (!entry) return 0
  const lvl = entry.level
  if (lvl >= 18) return 30
  if (lvl >= 14) return 25
  if (lvl >= 10) return 20
  if (lvl >= 6) return 15
  if (lvl >= 2) return 10
  return 0
}

export function sneakAttackDice(char: Character): number {
  const entry = char.classes.find(c => c.classSlug === 'rogue')
  if (!entry) return 0
  return Math.ceil(entry.level / 2)
}

export function paladinAuraBonus(char: Character): number {
  const entry = char.classes.find(c => c.classSlug === 'paladin')
  if (!entry || entry.level < 6) return 0
  return Math.max(1, abilityModFor(char, 'cha'))
}

/** A class entry's spellcasting ability, or undefined if it doesn't cast. Eldritch Knight
 *  and Arcane Trickster cast with INT through their subclass (the scraped Fighter/Rogue have none). */
export function spellcastingAbilityFor(cc: CharacterClass, content: ContentData | null): Ability | undefined {
  const fromClass = content?.classes.find(c => c.slug === cc.classSlug)?.spellcastingAbility as Ability | undefined
  if (fromClass) return fromClass
  return resolveCasterType(cc) === 'third' ? 'int' : undefined
}

function spellAbilityForClassSlug(char: Character, classSlug: string, content: ContentData | null): Ability | undefined {
  const cc = char.classes.find(c => c.classSlug === classSlug) ?? { classSlug, level: 1, hitDieRolls: [] }
  return spellcastingAbilityFor(cc, content)
}

export function spellSaveDC(char: Character, classSlug: string, content: ContentData | null): number {
  const spellAbility = spellAbilityForClassSlug(char, classSlug, content)
  if (!spellAbility) return 0
  return 8 + profBonus(char) + abilityModFor(char, spellAbility)
}

export function spellAttackBonus(char: Character, classSlug: string, content: ContentData | null): number {
  const spellAbility = spellAbilityForClassSlug(char, classSlug, content)
  if (!spellAbility) return 0
  return profBonus(char) + abilityModFor(char, spellAbility)
}


export function formatMod(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`
}

// ── Class resource derivation ──────────────────────────────────────────────

export interface ClassResource {
  key: string
  name: string
  current: number
  max: number | null  // null = unlimited (Barbarian L20 rage)
  recharge: 'short' | 'long' | 'dawn'
  display?: string    // e.g. "d8", "+3 dmg", "5×Lvl HP"
  classSlug: string
  /** A long rest takes it away rather than refilling it, and it starts at 0 (Arcane Ward: gone until
   *  an abjuration spell makes it again) */
  fades?: boolean
}

// Class features whose name doesn't match the resource they track
const RESOURCE_FEATURE: Record<string, string> = {
  'pact-talisman': 'Pact Boon',
  'tireless': 'Deft Explorer',
  'superiority-dice': 'Combat Superiority',
  'sorcery-points': 'Font of Magic',
  'soul-trinkets': 'Tokens of the Departed',
  'paladin-channel-divinity': 'Sacred Oath',
  'bottled-respite': "Genie's Vessel",
  'defensive-field': 'Armor Model',
  'psi-powered-leap': 'Telekinetic Adept',
}

/** A feature or resource name reduced for matching: "Channel Divinity (2/rest)" → "channel divinity",
 *  "The Third Eye" → "third eye" */
export const featureKey = (name: string) =>
  name.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z]+/g, ' ').trim().replace(/^the /, '')

/** Whether a class feature is the one a resource belongs to ("Ki" ↔ "Ki Points", "Rage" ↔ "Rage") */
export function resourceMatchesFeature(r: Pick<ClassResource, 'key' | 'name'>, featureName: string): boolean {
  const rk = featureKey(RESOURCE_FEATURE[r.key] ?? r.name), fk = featureKey(featureName)
  return rk === fk || rk.startsWith(fk + ' ') || fk.startsWith(rk + ' ')
}

/** The Armorer's armor model (the subclass choice `armorer-model`, data/subclassChoices.ts), if picked:
 *  the Guardian's trackers (Defensive Field, Perfected Armor's pull) show until Infiltrator is picked */
function armorerModel(char: Pick<Character, 'featuresChosen'>): string | undefined {
  const v = char.featuresChosen.find(f => f.key === 'armorer-model')?.value
  return Array.isArray(v) ? v[0] : v
}

export function deriveClassResources(char: Character): ClassResource[] {
  const resources: ClassResource[] = []
  const pb = profBonus(char)
  const stored = char.classResources ?? {}

  const get = (key: string, fallback: number) => stored[key] ?? fallback

  for (const cc of char.classes) {
    const { classSlug: slug, level: lvl } = cc

    switch (slug) {
      case 'barbarian': {
        const maxRage = lvl >= 20 ? null : lvl >= 17 ? 6 : lvl >= 12 ? 5 : lvl >= 6 ? 4 : lvl >= 3 ? 3 : 2
        const rageBonus = lvl >= 16 ? 4 : lvl >= 9 ? 3 : 2
        resources.push({
          key: 'rage-uses', name: 'Rage', classSlug: slug,
          current: get('rage-uses', maxRage ?? 6),
          max: maxRage, recharge: 'long',
          display: `+${rageBonus} dmg · B/P/S resist`,
        })
        // Subclass resources
        if (cc.subclassSlug === 'zealot' && lvl >= 10) {
          resources.push({
            key: 'zealous-presence', name: 'Zealous Presence', classSlug: slug,
            current: get('zealous-presence', 1), max: 1, recharge: 'long',
            display: 'Bonus action: 10 allies gain adv on attacks & saves 1 turn',
          })
        }
        if (cc.subclassSlug === 'beast' && lvl >= 10) {
          resources.push({
            key: 'infectious-fury', name: 'Infectious Fury', classSlug: slug,
            current: get('infectious-fury', pb), max: pb, recharge: 'long',
            display: 'On a hit with natural weapons: WIS save or it attacks a creature you choose, or takes 2d12 psychic',
          })
        }
        if (cc.subclassSlug === 'beast' && lvl >= 14) {
          const allies = Math.max(1, abilityModFor(char, 'con'))
          resources.push({
            key: 'call-the-hunt', name: 'Call the Hunt', classSlug: slug,
            current: get('call-the-hunt', pb), max: pb, recharge: 'long',
            display: `When you rage: ${allies} ${allies === 1 ? 'ally adds' : 'allies add'} 1d6 to one damage roll a turn; 5 temp HP for you per ally`,
          })
        }
        if (cc.subclassSlug === 'ancestral-guardian' && lvl >= 10) {
          resources.push({
            key: 'consult-the-spirits', name: 'Consult the Spirits', classSlug: slug,
            current: get('consult-the-spirits', 1), max: 1, recharge: 'short',
            display: 'Cast Augury or Clairvoyance (no slot)',
          })
        }
        if (cc.subclassSlug === 'wild-magic' && lvl >= 6) {
          resources.push({
            key: 'bolstering-magic', name: 'Bolstering Magic', classSlug: slug,
            current: get('bolstering-magic', pb), max: pb, recharge: 'long',
            display: 'Touch: +1d3 to attack rolls and ability checks for 10 min, or regain a spell slot of up to 1d3 level',
          })
        }
        break
      }
      case 'bard': {
        const chaMod = Math.max(1, abilityModFor(char, 'cha'))
        const die = lvl >= 15 ? 'd12' : lvl >= 10 ? 'd10' : lvl >= 5 ? 'd8' : 'd6'
        resources.push({
          key: 'bardic-inspiration', name: 'Bardic Inspiration', classSlug: slug,
          current: get('bardic-inspiration', chaMod),
          max: chaMod,
          recharge: lvl >= 5 ? 'short' : 'long',
          display: die,
        })
        if (cc.subclassSlug === 'glamour' && lvl >= 6) {
          resources.push({
            key: 'mantle-of-majesty', name: 'Mantle of Majesty', classSlug: slug,
            current: get('mantle-of-majesty', 1), max: 1, recharge: 'long',
            display: 'Bonus action: cast Command free each turn for 1 min (no slot)',
          })
        }
        if (cc.subclassSlug === 'glamour' && lvl >= 14) {
          resources.push({
            key: 'unbreakable-majesty', name: 'Unbreakable Majesty', classSlug: slug,
            current: get('unbreakable-majesty', 1), max: 1, recharge: 'short',
            display: 'Bonus action, 1 min: the first attack on you each turn: CHA save or the attacker must choose a new target',
          })
        }
        if (cc.subclassSlug === 'whispers' && lvl >= 6) {
          resources.push({
            key: 'mantle-of-whispers', name: 'Mantle of Whispers', classSlug: slug,
            current: get('mantle-of-whispers', 1), max: 1, recharge: 'short',
            display: 'Reaction: capture shadow of humanoid dying within 30ft',
          })
        }
        if (cc.subclassSlug === 'whispers' && lvl >= 14) {
          resources.push({
            key: 'shadow-lore', name: 'Shadow Lore', classSlug: slug,
            current: get('shadow-lore', 1), max: 1, recharge: 'long',
            display: 'Whisper to creature: WIS save or charmed 8 hr, follow commands',
          })
        }
        if (cc.subclassSlug === 'creation' && lvl >= 3) {
          resources.push({
            key: 'performance-of-creation', name: 'Performance of Creation', classSlug: slug,
            current: get('performance-of-creation', 1), max: 1, recharge: 'long',
            display: `Action: a nonmagical item worth up to ${20 * lvl} gp (${lvl >= 14 ? 'Huge' : lvl >= 6 ? 'Large' : 'Medium'} or smaller) for ${pb} hours; again with a 2nd-level or higher slot`,
          })
        }
        if (cc.subclassSlug === 'creation' && lvl >= 6) {
          resources.push({
            key: 'animating-performance', name: 'Animating Performance', classSlug: slug,
            current: get('animating-performance', 1), max: 1, recharge: 'long',
            display: 'Action: animate a Large or smaller nonmagical item as a Dancing Item for 1 hr; again with a 3rd-level or higher slot',
          })
        }
        if (cc.subclassSlug === 'eloquence' && lvl >= 6) {
          resources.push({
            key: 'universal-speech', name: 'Universal Speech', classSlug: slug,
            current: get('universal-speech', 1), max: 1, recharge: 'long',
            display: `${chaMod} creatures comprehend any language you speak for 1 hr`,
          })
        }
        if (cc.subclassSlug === 'eloquence' && lvl >= 14) {
          resources.push({
            key: 'infectious-inspiration', name: 'Infectious Inspiration', classSlug: slug,
            current: get('infectious-inspiration', chaMod), max: chaMod, recharge: 'long',
            display: 'Reaction: when a creature succeeds using your Bardic Inspiration, give another creature within 60 ft a die, free',
          })
        }
        if (cc.subclassSlug === 'glamour' && lvl >= 3) {
          resources.push({
            key: 'enthralling-performance', name: "Enthralling Performance", classSlug: slug,
            current: get('enthralling-performance', 1), max: 1, recharge: 'short',
            display: "Perform 1 min: charm up to CHA mod humanoids for 1 hr (WIS save)",
          })
        }
        break
      }
      case 'cleric': {
        if (lvl >= 2) {
          const cdMax = lvl >= 18 ? 3 : lvl >= 6 ? 2 : 1
          resources.push({
            key: 'channel-divinity', name: 'Channel Divinity', classSlug: slug,
            current: get('channel-divinity', cdMax),
            max: cdMax, recharge: 'short',
          })
        }
        if (lvl >= 10) {
          resources.push({
            key: 'divine-intervention', name: 'Divine Intervention', classSlug: slug,
            current: get('divine-intervention', 1),
            max: 1, recharge: 'long',
            display: lvl >= 20 ? 'auto-succeeds' : `${lvl}% chance`,
          })
        }
        // ── Subclass resources ──
        const clericWisMod = Math.max(1, abilityModFor(char, 'wis'))
        if (cc.subclassSlug === 'light') {
          resources.push({
            key: 'warding-flare', name: 'Warding Flare', classSlug: slug,
            current: get('warding-flare', clericWisMod), max: clericWisMod, recharge: 'long',
            display: 'Reaction: impose disadvantage on attack vs creature within 30ft',
          })
        }
        if (cc.subclassSlug === 'tempest') {
          resources.push({
            key: 'wrath-of-the-storm', name: 'Wrath of the Storm', classSlug: slug,
            current: get('wrath-of-the-storm', clericWisMod), max: clericWisMod, recharge: 'long',
            display: 'Reaction when hit: deal 2d8 lightning or thunder (DEX halves)',
          })
        }
        if (cc.subclassSlug === 'war') {
          resources.push({
            key: 'war-priest', name: 'War Priest', classSlug: slug,
            current: get('war-priest', clericWisMod), max: clericWisMod, recharge: 'long',
            display: 'When you take the Attack action: one weapon attack as a bonus action',
          })
        }
        if (cc.subclassSlug === 'grave') {
          resources.push({
            key: 'eyes-of-the-grave', name: 'Eyes of the Grave', classSlug: slug,
            current: get('eyes-of-the-grave', clericWisMod), max: clericWisMod, recharge: 'long',
            display: 'Action: detect undead within 60ft until end of next turn',
          })
        }
        if (cc.subclassSlug === 'order' && lvl >= 6) {
          resources.push({
            key: 'embodiment-of-the-law', name: 'Embodiment of the Law', classSlug: slug,
            current: get('embodiment-of-the-law', clericWisMod), max: clericWisMod, recharge: 'long',
            display: 'Cast an enchantment spell as a bonus action',
          })
        }
        if (cc.subclassSlug === 'peace') {
          resources.push({
            key: 'emboldening-bond', name: 'Emboldening Bond', classSlug: slug,
            current: get('emboldening-bond', pb), max: pb, recharge: 'long',
            display: `Bond ${pb} creatures: +d4 to attacks/saves/checks while within 30ft of each other`,
          })
        }
        if (cc.subclassSlug === 'twilight') {
          resources.push({
            key: 'eyes-of-night', name: 'Eyes of Night', classSlug: slug,
            current: get('eyes-of-night', 1), max: 1, recharge: 'long',
            display: `Share your 300 ft darkvision with ${clericWisMod} ${clericWisMod === 1 ? 'creature' : 'creatures'} within 10 ft for 1 hr (again with a spell slot)`,
          })
        }
        if (cc.subclassSlug === 'twilight' && lvl >= 6) {
          resources.push({
            key: 'steps-of-night', name: 'Steps of Night', classSlug: slug,
            current: get('steps-of-night', pb), max: pb, recharge: 'long',
            display: 'Bonus action: fly speed = walk speed for 1 min (dim light or darkness)',
          })
        }
        if (cc.subclassSlug === 'grave' && lvl >= 6) {
          const wisUses = Math.max(1, abilityModFor(char, 'wis'))
          resources.push({
            key: 'sentinel-at-deaths-door', name: "Sentinel at Death's Door", classSlug: slug,
            current: get('sentinel-at-deaths-door', wisUses), max: wisUses, recharge: 'long',
            display: "Reaction: turn a critical hit within 30 ft into a normal hit",
          })
        }
        if (cc.subclassSlug === 'knowledge' && lvl >= 17) {
          resources.push({
            key: 'visions-of-the-past', name: "Visions of the Past", classSlug: slug,
            current: get('visions-of-the-past', 1), max: 1, recharge: 'short',
            display: "Meditate 1 min: see an object's or place's recent past",
          })
        }
        break
      }
      case 'druid': {
        if (lvl >= 2) {
          let crThreshold: string
          if (cc.subclassSlug === 'moon') {
            crThreshold = `CR ${Math.max(1, Math.floor(lvl / 3))}`
          } else {
            crThreshold = lvl >= 8 ? 'CR 1' : lvl >= 4 ? 'CR 1/2' : 'CR 1/4'
          }
          resources.push({
            key: 'wild-shape', name: 'Wild Shape', classSlug: slug,
            current: get('wild-shape', 2),
            max: lvl >= 20 ? null : 2, recharge: 'short',
            display: crThreshold,
          })
        }
        if (cc.subclassSlug === 'land' && lvl >= 2) {
          resources.push({
            key: 'natural-recovery', name: 'Natural Recovery', classSlug: slug,
            current: get('natural-recovery', 1), max: 1, recharge: 'long',
            display: `≤${Math.ceil(lvl / 2)} slot levels (SR, no 6th+)`,
          })
        }
        if (cc.subclassSlug === 'dreams' && lvl >= 2) {
          resources.push({
            key: 'balm-summer-court', name: 'Balm of the Summer Court', classSlug: slug,
            current: get('balm-summer-court', lvl), max: lvl, recharge: 'long',
            display: `${lvl}d6 pool · bonus action: up to ${Math.floor(lvl / 2)} on a creature within 120 ft, healing the roll + 1 temp HP per die`,
          })
        }
        if (cc.subclassSlug === 'spores' && lvl >= 6) {
          const wisMod = Math.max(1, abilityModFor(char, 'wis'))
          resources.push({
            key: 'fungal-infestation', name: 'Fungal Infestation', classSlug: slug,
            current: get('fungal-infestation', wisMod), max: wisMod, recharge: 'long',
            display: 'Reaction: animate corpse as zombie (1 hr)',
          })
        }
        if (cc.subclassSlug === 'stars' && lvl >= 6) {
          resources.push({
            key: 'cosmic-omen', name: 'Cosmic Omen', classSlug: slug,
            current: get('cosmic-omen', pb), max: pb, recharge: 'long',
            display: 'Reaction: Woe (−1d6 to roll) or Weal (+1d6 to roll)',
          })
        }
        if (cc.subclassSlug === 'shepherd' && lvl >= 2) {
          resources.push({
            key: 'spirit-totem', name: 'Spirit Totem', classSlug: slug,
            current: get('spirit-totem', 1), max: 1, recharge: 'short',
            display: 'Bonus action: Bear/Hawk/Unicorn spirit aura (1 min)',
          })
        }
        if (cc.subclassSlug === 'wildfire' && lvl >= 10) {
          resources.push({
            key: 'cauterizing-flames', name: 'Cauterizing Flames', classSlug: slug,
            current: get('cauterizing-flames', pb), max: pb, recharge: 'long',
            display: 'Reaction: a creature enters a spectral flame left by a death within 30 ft: heal it or deal 2d10 + WIS fire',
          })
        }
        if (cc.subclassSlug === 'wildfire' && lvl >= 14) {
          resources.push({
            key: 'blazing-revival', name: 'Blazing Revival', classSlug: slug,
            current: get('blazing-revival', 1), max: 1, recharge: 'long',
            display: 'When dropped to 0 HP: spirit detonates, you regain half max HP',
          })
        }
        if (cc.subclassSlug === 'dreams' && lvl >= 14) {
          resources.push({
            key: 'walker-in-dreams', name: 'Walker in Dreams', classSlug: slug,
            current: get('walker-in-dreams', 1), max: 1, recharge: 'long',
            display: 'After SR: cast Teleportation Circle, Scrying, or Dream (no slot)',
          })
        }
        if (cc.subclassSlug === 'shepherd' && lvl >= 14) {
          resources.push({
            key: 'faithful-summons', name: 'Faithful Summons', classSlug: slug,
            current: get('faithful-summons', 1), max: 1, recharge: 'long',
            display: 'At 0 HP or incapacitated against your will: Conjure Animals at 9th level (four CR 2 beasts, 1 hr, no concentration)',
          })
        }
        if (cc.subclassSlug === 'dreams' && lvl >= 10) {
          const wisUses = Math.max(1, abilityModFor(char, 'wis'))
          resources.push({
            key: 'hidden-paths', name: "Hidden Paths", classSlug: slug,
            current: get('hidden-paths', wisUses), max: wisUses, recharge: 'long',
            display: "Bonus action: teleport 60 ft (or a willing creature 30 ft as an action)",
          })
        }
        if (cc.subclassSlug === 'stars' && lvl >= 2) {
          resources.push({
            key: 'star-map', name: "Star Map", classSlug: slug,
            current: get('star-map', pb), max: pb, recharge: 'long',
            display: "Cast Guiding Bolt without a slot",
          })
        }
        break
      }
      case 'fighter': {
        resources.push({
          key: 'second-wind', name: 'Second Wind', classSlug: slug,
          current: get('second-wind', 1),
          max: 1, recharge: 'short',
          display: `1d10+${lvl} HP`,
        })
        if (lvl >= 2) {
          const surgeMax = lvl >= 17 ? 2 : 1
          resources.push({
            key: 'action-surge', name: 'Action Surge', classSlug: slug,
            current: get('action-surge', surgeMax),
            max: surgeMax, recharge: 'short',
          })
        }
        if (lvl >= 9) {
          const indomMax = lvl >= 17 ? 3 : lvl >= 13 ? 2 : 1
          resources.push({
            key: 'indomitable', name: 'Indomitable', classSlug: slug,
            current: get('indomitable', indomMax),
            max: indomMax, recharge: 'long',
            display: 'reroll failed save',
          })
        }
        // ── Subclass resources ──
        if (cc.subclassSlug === 'battle-master' && lvl >= 3) {
          const sdMax = lvl >= 15 ? 6 : lvl >= 7 ? 5 : 4
          const die = lvl >= 18 ? 'd12' : lvl >= 10 ? 'd10' : 'd8'
          const maneuverDC = 8 + pb + Math.max(abilityModFor(char, 'str'), abilityModFor(char, 'dex'))
          resources.push({
            key: 'superiority-dice', name: 'Superiority Dice', classSlug: slug,
            current: get('superiority-dice', sdMax), max: sdMax, recharge: 'short',
            display: `${die} · save DC ${maneuverDC}`,
          })
        }
        if (cc.subclassSlug === 'arcane-archer' && lvl >= 3) {
          const aaMax = 2
          resources.push({
            key: 'arcane-shot', name: 'Arcane Shot', classSlug: slug,
            current: get('arcane-shot', aaMax), max: aaMax, recharge: 'short',
            display: 'choose an Arcane Shot option',
          })
        }
        if (cc.subclassSlug === 'psi-warrior') {
          const die = lvl >= 17 ? 'd12' : lvl >= 11 ? 'd10' : lvl >= 5 ? 'd8' : 'd6'
          resources.push({
            key: 'psi-warrior-energy', name: 'Psionic Energy Dice', classSlug: slug,
            current: get('psi-warrior-energy', 2 * pb), max: 2 * pb, recharge: 'long',
            display: `${die} · regain 1 as a bonus action, once a short rest`,
          })
        }
        if (cc.subclassSlug === 'rune-knight') {
          // Great Stature (10) makes the extra damage 1d8, Runic Juggernaut (18) 1d10
          resources.push({
            key: 'giants-might', name: "Giant's Might", classSlug: slug,
            current: get('giants-might', pb), max: pb, recharge: 'long',
            display: `Large · adv STR · +${lvl >= 18 ? '1d10' : lvl >= 10 ? '1d8' : '1d6'} dmg`,
          })
        }
        if (cc.subclassSlug === 'rune-knight' && lvl >= 7) {
          resources.push({
            key: 'runic-shield', name: 'Runic Shield', classSlug: slug,
            current: get('runic-shield', pb), max: pb, recharge: 'long',
            display: 'Reaction: a creature within 60 ft is hit by an attack: the attacker rerolls the d20',
          })
        }
        if (cc.subclassSlug === 'samurai') {
          const tempHp = lvl >= 15 ? 15 : lvl >= 10 ? 10 : 5
          resources.push({
            key: 'fighting-spirit', name: 'Fighting Spirit', classSlug: slug,
            current: get('fighting-spirit', 3), max: 3, recharge: 'long',
            display: `adv on attacks · +${tempHp} temp HP`,
          })
        }
        if (cc.subclassSlug === 'samurai' && lvl >= 18) {
          resources.push({
            key: 'strength-before-death', name: 'Strength Before Death', classSlug: slug,
            current: get('strength-before-death', 1), max: 1, recharge: 'long',
            display: 'Reaction: delay drop to 0 HP and take an immediate extra turn',
          })
        }
        if (cc.subclassSlug === 'cavalier' && lvl >= 3) {
          const strUses = Math.max(1, abilityModFor(char, 'str'))
          resources.push({
            key: 'unwavering-mark', name: "Unwavering Mark", classSlug: slug,
            current: get('unwavering-mark', strUses), max: strUses, recharge: 'long',
            display: "Bonus action: special attack on a marked creature that attacked someone else",
          })
        }
        if (cc.subclassSlug === 'cavalier' && lvl >= 7) {
          const conUses = Math.max(1, abilityModFor(char, 'con'))
          resources.push({
            key: 'warding-maneuver', name: "Warding Maneuver", classSlug: slug,
            current: get('warding-maneuver', conUses), max: conUses, recharge: 'long',
            display: "Reaction: +1d8 AC against one attack (you or an ally within 5 ft)",
          })
        }
        if (cc.subclassSlug === 'echo-knight' && lvl >= 3) {
          const conUses = Math.max(1, abilityModFor(char, 'con'))
          resources.push({
            key: 'unleash-incarnation', name: "Unleash Incarnation", classSlug: slug,
            current: get('unleash-incarnation', conUses), max: conUses, recharge: 'long',
            display: "Extra melee attack from your echo when you take the Attack action",
          })
        }
        if (cc.subclassSlug === 'echo-knight' && lvl >= 10) {
          resources.push({
            key: 'shadow-martyr', name: "Shadow Martyr", classSlug: slug,
            current: get('shadow-martyr', 1), max: 1, recharge: 'short',
            display: "Reaction: teleport your echo beside a creature about to be attacked; the attack targets the echo",
          })
        }
        if (cc.subclassSlug === 'echo-knight' && lvl >= 15) {
          const conUses = Math.max(1, abilityModFor(char, 'con'))
          resources.push({
            key: 'reclaim-potential', name: "Reclaim Potential", classSlug: slug,
            current: get('reclaim-potential', conUses), max: conUses, recharge: 'long',
            display: "When your echo is destroyed: gain 2d6 + CON temp HP",
          })
        }
        break
      }
      case 'monk': {
        // Ki starts at level 2 (PHB p.78)
        if (lvl >= 2) {
          resources.push({
            key: 'ki-points', name: 'Ki Points', classSlug: slug,
            current: get('ki-points', lvl),
            max: lvl, recharge: 'short',
            display: `Ki save DC ${8 + pb + abilityModFor(char, 'wis')}`,
          })
        }
        if (cc.subclassSlug === 'open-hand' && lvl >= 6) {
          resources.push({
            key: 'wholeness-of-body', name: 'Wholeness of Body', classSlug: slug,
            current: get('wholeness-of-body', 1), max: 1, recharge: 'long',
            display: `Action: heal self ${lvl * 3} HP`,
          })
        }
        if (cc.subclassSlug === 'mercy' && lvl >= 17) {
          resources.push({
            key: 'hand-of-ultimate-mercy', name: 'Hand of Ultimate Mercy', classSlug: slug,
            current: get('hand-of-ultimate-mercy', 1), max: 1, recharge: 'long',
            display: 'Action, 5 ki: touch a creature dead under 24 hours; it returns to life with 4d10 + WIS HP',
          })
        }
        break
      }
      case 'paladin': {
        const chaMod = Math.max(0, abilityModFor(char, 'cha'))
        resources.push({
          key: 'divine-sense', name: 'Divine Sense', classSlug: slug,
          current: get('divine-sense', 1 + chaMod),
          max: 1 + chaMod, recharge: 'long',
        })
        resources.push({
          key: 'lay-on-hands', name: 'Lay on Hands', classSlug: slug,
          current: get('lay-on-hands', 5 * lvl),
          max: 5 * lvl, recharge: 'long',
          display: `${5 * lvl} HP pool`,
        })
        if (lvl >= 3) {
          resources.push({
            key: 'paladin-channel-divinity', name: 'Channel Divinity', classSlug: slug,
            current: get('paladin-channel-divinity', 1),
            max: 1, recharge: 'short',
          })
        }
        if (lvl >= 14) {
          resources.push({
            key: 'cleansing-touch', name: 'Cleansing Touch', classSlug: slug,
            current: get('cleansing-touch', Math.max(1, chaMod)),
            max: Math.max(1, chaMod), recharge: 'long',
            display: 'end a spell',
          })
        }
        // ── Subclass resources ──
        const paladinCha = Math.max(1, abilityModFor(char, 'cha'))
        if (cc.subclassSlug === 'devotion' && lvl >= 20) {
          resources.push({
            key: 'holy-nimbus', name: 'Holy Nimbus', classSlug: slug,
            current: get('holy-nimbus', 1), max: 1, recharge: 'long',
            display: '1 min: bright light 30ft; enemies starting a turn in it take 10 radiant; adv on saves vs spells of fiends and undead',
          })
        }
        if (cc.subclassSlug === 'ancients' && lvl >= 15) {
          resources.push({
            key: 'undying-sentinel', name: 'Undying Sentinel', classSlug: slug,
            current: get('undying-sentinel', 1), max: 1, recharge: 'long',
            display: 'When reduced to 0 HP: drop to 1 HP instead',
          })
        }
        if (cc.subclassSlug === 'ancients' && lvl >= 20) {
          resources.push({
            key: 'elder-champion', name: 'Elder Champion', classSlug: slug,
            current: get('elder-champion', 1), max: 1, recharge: 'long',
            display: '1 min: regain 10 HP a turn, 1-action paladin spells as bonus actions, enemies within 10ft have disadv on saves vs your paladin spells and Channel Divinity',
          })
        }
        if (cc.subclassSlug === 'vengeance' && lvl >= 20) {
          resources.push({
            key: 'avenging-angel', name: 'Avenging Angel', classSlug: slug,
            current: get('avenging-angel', 1), max: 1, recharge: 'long',
            display: '1 hr: fly 60ft, fear aura 30ft (WIS save or frightened for 1 min)',
          })
        }
        if (cc.subclassSlug === 'conquest' && lvl >= 20) {
          resources.push({
            key: 'invincible-conqueror', name: 'Invincible Conqueror', classSlug: slug,
            current: get('invincible-conqueror', 1), max: 1, recharge: 'long',
            display: '1 min: extra attack, crit on 19-20, resistance to all damage',
          })
        }
        if (cc.subclassSlug === 'glory' && lvl >= 15) {
          resources.push({
            key: 'glorious-defense', name: 'Glorious Defense', classSlug: slug,
            current: get('glorious-defense', paladinCha), max: paladinCha, recharge: 'long',
            display: `Reaction: +${paladinCha} AC vs an attack on you or a creature within 10 ft; if it misses, attack the attacker`,
          })
        }
        if (cc.subclassSlug === 'glory' && lvl >= 20) {
          resources.push({
            key: 'living-legend', name: 'Living Legend', classSlug: slug,
            current: get('living-legend', 1), max: 1, recharge: 'long',
            display: 'Bonus action, 1 min: adv on CHA checks, a missed weapon attack hits once a turn, reaction to reroll a failed save; or spend a 5th-level slot',
          })
        }
        if (cc.subclassSlug === 'watchers' && lvl >= 20) {
          resources.push({
            key: 'mortal-bulwark', name: 'Mortal Bulwark', classSlug: slug,
            current: get('mortal-bulwark', 1), max: 1, recharge: 'long',
            display: 'Bonus action, 1 min: truesight 120ft, adv on attacks vs aberrations, celestials, elementals, fey and fiends, a hit can banish one (CHA save); or spend a 5th-level slot',
          })
        }
        if (cc.subclassSlug === 'oathbreaker' && lvl >= 20) {
          resources.push({
            key: 'dread-lord', name: 'Dread Lord', classSlug: slug,
            current: get('dread-lord', 1), max: 1, recharge: 'long',
            display: '1 min: 30ft aura of gloom; frightened enemies starting a turn in it take 4d10 psychic; bonus action shadow attack, 3d10 + CHA necrotic',
          })
        }
        break
      }
      case 'ranger': {
        // Primeval Awareness (3) spends a spell slot each time, so it has no uses to track
        // ── Subclass resources ──
        if (cc.subclassSlug === 'horizon-walker' && lvl >= 7) {
          resources.push({
            key: 'ethereal-step', name: 'Ethereal Step', classSlug: slug,
            current: get('ethereal-step', 1), max: 1, recharge: 'short',
            display: 'Bonus action: cast Etherealness lasting until end of your turn',
          })
        }
        if (cc.subclassSlug === 'monster-slayer' && lvl >= 3) {
          resources.push({
            key: 'hunters-sense', name: "Hunter's Sense", classSlug: slug,
            current: get('hunters-sense', Math.max(1, abilityModFor(char, 'wis'))), max: Math.max(1, abilityModFor(char, 'wis')), recharge: 'long',
            display: 'Action: learn a creature’s immunities, resistances and vulnerabilities (60 ft)',
          })
        }
        if (cc.subclassSlug === 'monster-slayer' && lvl >= 11) {
          resources.push({
            key: 'magic-users-nemesis', name: "Magic-User's Nemesis", classSlug: slug,
            current: get('magic-users-nemesis', 1), max: 1, recharge: 'short',
            display: 'Reaction: counter spellcast or teleportation within 60ft (WIS save)',
          })
        }
        if (cc.subclassSlug === 'swarmkeeper' && lvl >= 15) {
          resources.push({
            key: 'swarming-dispersal', name: 'Swarming Dispersal', classSlug: slug,
            current: get('swarming-dispersal', pb), max: pb, recharge: 'long',
            display: 'Reaction when you take damage: resistance to it, and teleport 30ft',
          })
        }
        if (cc.subclassSlug === 'fey-wanderer' && lvl >= 11) {
          resources.push({
            key: 'fey-reinforcements', name: 'Fey Reinforcements', classSlug: slug,
            current: get('fey-reinforcements', 1), max: 1, recharge: 'long',
            display: 'Cast Summon Fey without a slot (and, if you like, without concentration for 1 minute)',
          })
        }
        if (cc.subclassSlug === 'horizon-walker' && lvl >= 3) {
          resources.push({
            key: 'detect-portal', name: "Detect Portal", classSlug: slug,
            current: get('detect-portal', 1), max: 1, recharge: 'short',
            display: "Action: sense distance and direction of planar portals within 1 mile",
          })
        }
        if (cc.subclassSlug === 'swarmkeeper' && lvl >= 7) {
          resources.push({
            key: 'writhing-tide', name: "Writhing Tide", classSlug: slug,
            current: get('writhing-tide', pb), max: pb, recharge: 'long',
            display: "Bonus action: fly 10 ft and hover for 1 min",
          })
        }
        break
      }
      case 'rogue': {
        if (lvl >= 20) {
          resources.push({
            key: 'stroke-of-luck', name: 'Stroke of Luck', classSlug: slug,
            current: get('stroke-of-luck', 1),
            max: 1, recharge: 'short',
          })
        }
        // ── Subclass resources ──
        if (cc.subclassSlug === 'phantom' && lvl >= 3) {
          resources.push({
            key: 'wails-from-grave', name: 'Wails from the Grave', classSlug: slug,
            current: get('wails-from-grave', pb), max: pb, recharge: 'long',
            display: 'After SA: deal half SA dice necrotic to second creature 30ft',
          })
        }
        if (cc.subclassSlug === 'phantom' && lvl >= 9) {
          resources.push({
            key: 'soul-trinkets', name: 'Soul Trinkets', classSlug: slug,
            current: get('soul-trinkets', 0), max: pb, recharge: 'long',
            display: 'Reaction when a creature dies within 30ft: a trinket (adv on death and CON saves while you carry one)',
          })
        }
        if (cc.subclassSlug === 'phantom' && lvl >= 13) {
          resources.push({
            key: 'ghost-walk', name: 'Ghost Walk', classSlug: slug,
            current: get('ghost-walk', 1), max: 1, recharge: 'long',
            display: 'Bonus action, 10 min: fly 10ft, attacks against you have disadv, move through creatures and objects',
          })
        }
        if (cc.subclassSlug === 'soulknife') {
          const die = lvl >= 17 ? 'd12' : lvl >= 11 ? 'd10' : lvl >= 5 ? 'd8' : 'd6'
          resources.push({
            key: 'soulknife-energy', name: 'Psionic Energy Dice', classSlug: slug,
            current: get('soulknife-energy', 2 * pb), max: 2 * pb, recharge: 'long',
            display: `${die} · regain 1 as a bonus action, once a short rest`,
          })
        }
        if (cc.subclassSlug === 'swashbuckler' && lvl >= 17) {
          resources.push({
            key: 'master-duelist', name: 'Master Duelist', classSlug: slug,
            current: get('master-duelist', 1), max: 1, recharge: 'short',
            display: 'When you miss with an attack: reroll with advantage',
          })
        }
        if (cc.subclassSlug === 'inquisitive' && lvl >= 13) {
          const rogueWisMod = Math.max(1, abilityModFor(char, 'wis'))
          resources.push({
            key: 'unerring-eye', name: 'Unerring Eye', classSlug: slug,
            current: get('unerring-eye', rogueWisMod), max: rogueWisMod, recharge: 'long',
            display: 'Action: sense illusions, shapechangers and other deceiving magic within 30ft',
          })
        }
        if (cc.subclassSlug === 'arcane-trickster' && lvl >= 17) {
          resources.push({
            key: 'spell-thief', name: 'Spell Thief', classSlug: slug,
            current: get('spell-thief', 1), max: 1, recharge: 'long',
            display: 'Reaction to a spell on you: the caster saves or it fails on you, and you steal it for 8 hrs',
          })
        }
        if (cc.subclassSlug === 'soulknife' && lvl >= 13) {
          resources.push({
            key: 'psychic-veil', name: "Psychic Veil", classSlug: slug,
            current: get('psychic-veil', 1), max: 1, recharge: 'long',
            display: "Action: invisible for 1 hr (or spend a Psionic Energy die)",
          })
        }
        break
      }
      case 'sorcerer': {
        if (cc.subclassSlug === 'wild-magic') {
          resources.push({
            key: 'tides-of-chaos', name: 'Tides of Chaos', classSlug: slug,
            current: get('tides-of-chaos', 1), max: 1, recharge: 'long',
            display: 'adv on any roll · DM may trigger surge',
          })
        }
        if (lvl >= 2) {
          resources.push({
            key: 'sorcery-points', name: 'Sorcery Points', classSlug: slug,
            current: get('sorcery-points', lvl),
            max: lvl, recharge: 'long',
            display: 'Flexible Casting / Metamagic',
          })
        }
        if (cc.subclassSlug === 'shadow') {
          resources.push({
            key: 'strength-of-the-grave', name: 'Strength of the Grave', classSlug: slug,
            current: get('strength-of-the-grave', 1), max: 1, recharge: 'long',
            display: 'When damage drops you to 0 HP (not radiant or a critical hit): CHA save (DC 5 + damage) to drop to 1 HP instead',
          })
        }
        if (cc.subclassSlug === 'divine-soul') {
          resources.push({
            key: 'favored-by-the-gods', name: 'Favored by the Gods', classSlug: slug,
            current: get('favored-by-the-gods', 1), max: 1, recharge: 'short',
            display: 'Add 2d4 to a failed saving throw or missed attack roll',
          })
        }
        if (cc.subclassSlug === 'divine-soul' && lvl >= 18) {
          resources.push({
            key: 'unearthly-recovery', name: 'Unearthly Recovery', classSlug: slug,
            current: get('unearthly-recovery', 1), max: 1, recharge: 'long',
            display: 'Bonus action: regain half your max HP (when below half HP)',
          })
        }
        if (cc.subclassSlug === 'storm' && lvl >= 18) {
          resources.push({
            key: 'wind-soul', name: 'Wind Soul', classSlug: slug,
            current: get('wind-soul', 1), max: 1, recharge: 'short',
            display: `Action: your flying speed drops to 30ft for 1 hr, and ${3 + Math.max(0, abilityModFor(char, 'cha'))} creatures within 30ft get a 30ft flying speed`,
          })
        }
        if (cc.subclassSlug === 'aberrant-mind' && lvl >= 18) {
          resources.push({
            key: 'warping-implosion', name: 'Warping Implosion', classSlug: slug,
            current: get('warping-implosion', 1), max: 1, recharge: 'long',
            display: 'Teleport 120ft; old location deals 3d10 force and pulls creatures toward it',
          })
        }
        if (cc.subclassSlug === 'clockwork-soul') {
          resources.push({
            key: 'restore-balance', name: 'Restore Balance', classSlug: slug,
            current: get('restore-balance', pb), max: pb, recharge: 'long',
            display: 'Reaction: negate advantage or disadvantage on a d20 roll within 60ft',
          })
        }
        if (cc.subclassSlug === 'clockwork-soul' && lvl >= 14) {
          resources.push({
            key: 'trance-of-order', name: 'Trance of Order', classSlug: slug,
            current: get('trance-of-order', 1), max: 1, recharge: 'long',
            display: 'Bonus action, 1 min: attacks against you can\'t have advantage; treat a d20 of 9 or lower as 10; again for 5 sorcery points',
          })
        }
        if (cc.subclassSlug === 'clockwork-soul' && lvl >= 18) {
          resources.push({
            key: 'clockwork-cavalcade', name: 'Clockwork Cavalcade', classSlug: slug,
            current: get('clockwork-cavalcade', 1), max: 1, recharge: 'long',
            display: 'Action, 30ft cube: heal up to 100 HP, repair objects, end spells of 6th level or lower; again for 7 sorcery points',
          })
        }
        break
      }
      case 'warlock': {
        // Limited-use invocations (those with a 1/rest free cast)
        const invFC = cc.level >= 1 ? char.featuresChosen.find(f => f.key === 'invocations') : undefined
        if (invFC) {
          const invSlugs: string[] = Array.isArray(invFC.value) ? invFC.value : [invFC.value]
          for (const invSlug of invSlugs) {
            const inv = ELDRITCH_INVOCATIONS.find(i => i.slug === invSlug)
            if (inv?.limitedUse) {
              const key = `inv-${invSlug}`
              const max = inv.limitedUse.uses === 'pb' ? pb : 1
              const rest = inv.limitedUse.recharge.replace('long', 'LR').replace('short', 'SR')
              resources.push({
                key, name: inv.name, classSlug: slug,
                current: get(key, max), max, recharge: inv.limitedUse.recharge,
                display: `${max}/${rest}`,
              })
            }
          }
        }
        // Pact of the Talisman: the wearer adds a d4 to a failed ability check, PB times per long rest
        if (lvl >= 3 && char.featuresChosen.find(f => f.key === 'pact-boon')?.value === 'talisman') {
          resources.push({
            key: 'pact-talisman', name: 'Pact of the Talisman', classSlug: slug,
            current: get('pact-talisman', pb), max: pb, recharge: 'long',
            display: '+d4 to a failed ability check',
          })
        }
        // Mystic Arcanum uses are tracked on each arcanum spell (freeSpellUses), not here
        if (lvl >= 20) {
          resources.push({
            key: 'eldritch-master', name: 'Eldritch Master', classSlug: slug,
            current: get('eldritch-master', 1),
            max: 1, recharge: 'long',
            display: 'regain all pact slots (1 min)',
          })
        }
        // ── Subclass resources ──
        if (cc.subclassSlug === 'archfey') {
          resources.push({
            key: 'fey-presence', name: 'Fey Presence', classSlug: slug,
            current: get('fey-presence', 1), max: 1, recharge: 'short',
            display: 'Action: charm or frighten all in 10ft cube until end of next turn (WIS save)',
          })
        }
        if (cc.subclassSlug === 'archfey' && lvl >= 6) {
          resources.push({
            key: 'misty-escape', name: 'Misty Escape', classSlug: slug,
            current: get('misty-escape', 1), max: 1, recharge: 'short',
            display: 'Reaction when you take damage: invisible and teleport 60ft (until your next turn, or until you attack or cast a spell)',
          })
        }
        if (cc.subclassSlug === 'archfey' && lvl >= 14) {
          resources.push({
            key: 'dark-delirium', name: 'Dark Delirium', classSlug: slug,
            current: get('dark-delirium', 1), max: 1, recharge: 'short',
            display: 'Action: charm or frighten one creature for 1 min (WIS save, breaks on damage)',
          })
        }
        if (cc.subclassSlug === 'celestial') {
          resources.push({
            key: 'healing-light', name: 'Healing Light', classSlug: slug,
            current: get('healing-light', 1 + lvl), max: 1 + lvl, recharge: 'long',
            display: `Bonus action: spend up to ${Math.max(1, abilityModFor(char, 'cha'))} d6s from the ${1 + lvl}-die pool to heal a creature within 60ft`,
          })
        }
        if (cc.subclassSlug === 'celestial' && lvl >= 14) {
          resources.push({
            key: 'searing-vengeance', name: 'Searing Vengeance', classSlug: slug,
            current: get('searing-vengeance', 1), max: 1, recharge: 'long',
            display: 'Instead of a death save: regain half your max HP and stand; chosen creatures within 30ft take 2d8 + CHA radiant and are blinded',
          })
        }
        if (cc.subclassSlug === 'hexblade') {
          resources.push({
            key: 'hexblades-curse', name: "Hexblade's Curse", classSlug: slug,
            current: get('hexblades-curse', 1), max: 1, recharge: 'short',
            display: `Bonus action: curse target · crit 19-20 · +${pb} damage · regain HP on kill`,
          })
        }
        if (cc.subclassSlug === 'hexblade' && lvl >= 6) {
          resources.push({
            key: 'accursed-specter', name: 'Accursed Specter', classSlug: slug,
            current: get('accursed-specter', 1), max: 1, recharge: 'long',
            display: 'When you kill a humanoid: raise it as a specter under your command',
          })
        }
        if (cc.subclassSlug === 'fiend' && lvl >= 6) {
          resources.push({
            key: 'dark-ones-own-luck', name: "Dark One's Own Luck", classSlug: slug,
            current: get('dark-ones-own-luck', 1), max: 1, recharge: 'short',
            display: 'Add 1d10 to an ability check or saving throw',
          })
        }
        if (cc.subclassSlug === 'fiend' && lvl >= 14) {
          resources.push({
            key: 'hurl-through-hell', name: 'Hurl Through Hell', classSlug: slug,
            current: get('hurl-through-hell', 1), max: 1, recharge: 'long',
            display: 'After hitting: banish the target until the end of your next turn (10d10 psychic on return unless a fiend)',
          })
        }
        if (cc.subclassSlug === 'great-old-one' && lvl >= 6) {
          resources.push({
            key: 'entropic-ward', name: 'Entropic Ward', classSlug: slug,
            current: get('entropic-ward', 1), max: 1, recharge: 'short',
            display: 'Reaction: impose disadvantage on attack vs you; advantage on next attack if it misses',
          })
        }
        if (cc.subclassSlug === 'genie' && lvl >= 6) {
          resources.push({
            key: 'elemental-gift', name: "Elemental Gift", classSlug: slug,
            current: get('elemental-gift', pb), max: pb, recharge: 'long',
            display: "Bonus action: fly speed 30 ft for 10 min",
          })
        }
        break
      }
      case 'artificer': {
        if (lvl >= 9 && cc.subclassSlug === 'battle-smith') {
          const intMod = Math.max(1, abilityModFor(char, 'int'))
          const joltDice = lvl >= 15 ? '4d6' : '2d6'
          resources.push({
            key: 'arcane-jolt', name: 'Arcane Jolt', classSlug: slug,
            current: get('arcane-jolt', intMod),
            max: intMod, recharge: 'long',
            display: joltDice,
          })
        }
        if (lvl >= 7) {
          const intMod = Math.max(1, abilityModFor(char, 'int'))
          resources.push({
            key: 'flash-of-genius', name: 'Flash of Genius', classSlug: slug,
            current: get('flash-of-genius', intMod),
            max: intMod, recharge: 'long',
            display: `+${abilityModFor(char, 'int')} to save/check`,
          })
        }
        if (cc.subclassSlug === 'artillerist' && lvl >= 3) {
          // One creation a long rest; more with a spell slot (two cannons at once from 15th level)
          resources.push({
            key: 'eldritch-cannon', name: 'Eldritch Cannon', classSlug: slug,
            current: get('eldritch-cannon', 1), max: 1, recharge: 'long',
            display: `Create a cannon${lvl >= 15 ? ' (two at once)' : ''}: Flamethrower, Force Ballista, or Protector; again with a spell slot`,
          })
        }
        if (cc.subclassSlug === 'alchemist' && lvl >= 3) {
          const elixirs = lvl >= 15 ? 3 : lvl >= 6 ? 2 : 1
          resources.push({
            key: 'experimental-elixir', name: 'Experimental Elixir', classSlug: slug,
            current: get('experimental-elixir', elixirs), max: elixirs, recharge: 'long',
            display: `${elixirs} free ${elixirs === 1 ? 'elixir' : 'elixirs'} after a long rest (more with a spell slot): Healing/Swiftness/Resilience/Boldness/Flight/Transformation`,
          })
        }
        if (cc.subclassSlug === 'alchemist' && lvl >= 9) {
          const alchIntMod9 = Math.max(1, abilityModFor(char, 'int'))
          resources.push({
            key: 'restorative-reagents', name: 'Restorative Reagents', classSlug: slug,
            current: get('restorative-reagents', alchIntMod9), max: alchIntMod9, recharge: 'long',
            display: 'Cast Lesser Restoration without a slot (alchemist’s supplies as the focus)',
          })
        }
        if (cc.subclassSlug === 'alchemist' && lvl >= 15) {
          resources.push({
            key: 'chemical-mastery', name: 'Chemical Mastery', classSlug: slug,
            current: get('chemical-mastery', 2), max: 2, recharge: 'long',
            display: 'Cast Greater Restoration and Heal once each without a slot or material components (alchemist\'s supplies as the focus)',
          })
        }
        if (cc.subclassSlug === 'armorer' && lvl >= 15 && armorerModel(char) !== 'infiltrator') {
          resources.push({
            key: 'perfected-armor', name: 'Perfected Armor (Guardian)', classSlug: slug,
            current: get('perfected-armor', pb), max: pb, recharge: 'long',
            display: 'Reaction: a Huge or smaller creature ending its turn within 30ft makes a STR save or is pulled up to 30ft toward you; within 5ft, attack it',
          })
        }
        if (lvl >= 11) {
          const intUses = Math.max(2, 2 * abilityModFor(char, 'int'))
          resources.push({
            key: 'spell-storing-item', name: "Spell-Storing Item", classSlug: slug,
            current: get('spell-storing-item', intUses), max: intUses, recharge: 'long',
            display: "A creature holding the item casts the stored 1st/2nd-level spell",
          })
        }
        break
      }
      case 'wizard': {
        const recoveryLevels = Math.ceil(lvl / 2)
        resources.push({
          key: 'arcane-recovery', name: 'Arcane Recovery', classSlug: slug,
          current: get('arcane-recovery', 1), max: 1, recharge: 'long',
          display: `Use on SR · recover ≤${recoveryLevels} slot levels (no 6th+)`,
        })
        if (lvl >= 20) {
          resources.push({
            key: 'signature-spells', name: 'Signature Spells', classSlug: slug,
            current: get('signature-spells', 2), max: 2, recharge: 'short',
            display: 'Cast 2 chosen L3 spells free (no slot)',
          })
        }
        // ── Subclass resources ──
        if (cc.subclassSlug === 'divination' && lvl >= 2) {
          const portentMax = lvl >= 14 ? 3 : 2
          resources.push({
            key: 'portent', name: 'Portent', classSlug: slug,
            current: get('portent', portentMax), max: portentMax, recharge: 'long',
            display: `Roll ${portentMax}d20 after LR; replace any creature's roll with one of these`,
          })
        }
        if (cc.subclassSlug === 'divination' && lvl >= 10) {
          resources.push({
            key: 'third-eye', name: 'Third Eye', classSlug: slug,
            current: get('third-eye', 1), max: 1, recharge: 'short',
            display: 'Choose: darkvision 60ft, see the Ethereal Plane, read any language, or see invisibility within 10ft',
          })
        }
        if (cc.subclassSlug === 'conjuration' && lvl >= 6) {
          resources.push({
            key: 'benign-transposition', name: 'Benign Transposition', classSlug: slug,
            current: get('benign-transposition', 1), max: 1, recharge: 'long',
            display: 'Teleport 30ft or swap with willing Small/Medium creature (recharges on conjuration cast)',
          })
        }
        if (cc.subclassSlug === 'enchantment' && lvl >= 6) {
          resources.push({
            key: 'instinctive-charm', name: 'Instinctive Charm', classSlug: slug,
            current: get('instinctive-charm', 1), max: 1, recharge: 'short',
            display: 'Reaction: redirect attacker to nearest other creature within 30ft (WIS save)',
          })
        }
        if (cc.subclassSlug === 'evocation' && lvl >= 14) {
          resources.push({
            key: 'overchannel', name: 'Overchannel', classSlug: slug,
            current: get('overchannel', 1), max: 1, recharge: 'long',
            display: 'Maximize L1-L5 spell damage (2nd+ use per LR deals necrotic to you)',
          })
        }
        if (cc.subclassSlug === 'illusion' && lvl >= 10) {
          resources.push({
            key: 'illusory-self', name: 'Illusory Self', classSlug: slug,
            current: get('illusory-self', 1), max: 1, recharge: 'short',
            display: 'Reaction: create duplicate that intercepts an attack targeting you',
          })
        }
        if (cc.subclassSlug === 'war-magic' && lvl >= 6) {
          const warIntMod = Math.max(1, abilityModFor(char, 'int'))
          resources.push({
            key: 'power-surge', name: 'Power Surge', classSlug: slug,
            current: get('power-surge', 1), max: warIntMod, recharge: 'long',
            display: `Spend 1 surge: +${Math.floor(lvl / 2)} force damage with a wizard spell, once a turn · +1 surge per Dispel Magic/Counterspell`,
          })
        }
        if (cc.subclassSlug === 'chronurgy' && lvl >= 2) {
          resources.push({
            key: 'chronal-shift', name: 'Chronal Shift', classSlug: slug,
            current: get('chronal-shift', 2), max: 2, recharge: 'long',
            display: 'Reaction: after a d20 roll within 30ft succeeds or fails, force a reroll',
          })
        }
        if (cc.subclassSlug === 'chronurgy' && lvl >= 6) {
          const chronIntMod = Math.max(1, abilityModFor(char, 'int'))
          resources.push({
            key: 'momentary-stasis', name: 'Momentary Stasis', classSlug: slug,
            current: get('momentary-stasis', chronIntMod), max: chronIntMod, recharge: 'long',
            display: 'Action: a Large or smaller creature within 60ft makes a CON save or is incapacitated, speed 0, until your next turn ends or it takes damage',
          })
        }
        if (cc.subclassSlug === 'chronurgy' && lvl >= 10) {
          resources.push({
            key: 'arcane-abeyance', name: 'Arcane Abeyance', classSlug: slug,
            current: get('arcane-abeyance', 1), max: 1, recharge: 'short',
            display: 'Store L4 or lower spell in a glowing bead (lasts 1 hr, ally can cast it)',
          })
        }
        // Convergent Future (14) has no limit on uses: each costs a level of exhaustion
        if (cc.subclassSlug === 'graviturgy' && lvl >= 10) {
          const gravIntMod = Math.max(1, abilityModFor(char, 'int'))
          resources.push({
            key: 'violent-attraction', name: 'Violent Attraction', classSlug: slug,
            current: get('violent-attraction', gravIntMod), max: gravIntMod, recharge: 'long',
            display: 'Reaction: +1d10 to a weapon hit\'s damage, or +2d10 to fall damage',
          })
        }
        if (cc.subclassSlug === 'graviturgy' && lvl >= 14) {
          resources.push({
            key: 'event-horizon', name: 'Event Horizon', classSlug: slug,
            current: get('event-horizon', 1), max: 1, recharge: 'long',
            display: '1 min: hostile creatures starting a turn within 30ft STR save or take 2d10 force and speed 0; again with a 3rd-level or higher slot',
          })
        }
        break
      }
    }

    // Subclasses added later (Sword Coast, Van Richten's, Fizban's, Dragonlance): their limited uses
    const use = (key: string, name: string, max: number, recharge: ClassResource['recharge'], display: string) =>
      resources.push({ key, name, classSlug: slug, current: get(key, max), max, recharge, display })

    // Tasha's optional class features the player has taken
    const optional = optionalFeaturesTaken(char)
    const took = (feature: string) => optional.has(`${slug}:${feature}`)
    if (slug === 'ranger' && took('favored-foe')) use('favored-foe', 'Favored Foe', pb, 'long', `Mark a creature you hit (concentration): +${lvl >= 14 ? '1d8' : lvl >= 6 ? '1d6' : '1d4'} damage once per turn`)
    if (slug === 'ranger' && took('deft-explorer') && lvl >= 10) use('tireless', 'Tireless', pb, 'long', 'Action: 1d8 + WIS temporary hit points; a short rest also removes a level of exhaustion')
    if (slug === 'ranger' && took('natures-veil') && lvl >= 10) use('natures-veil', "Nature's Veil", pb, 'long', 'Bonus action: invisible until the start of your next turn')
    if (slug === 'cleric' && took('harness-divine-power') && lvl >= 2) {
      use('harness-divine-power', 'Harness Divine Power', lvl >= 18 ? 3 : lvl >= 6 ? 2 : 1, 'long', `Spend a Channel Divinity: regain a slot of level ${Math.ceil(pb / 2)} or lower`)
    }
    if (slug === 'paladin' && took('harness-divine-power') && lvl >= 3) {
      use('harness-divine-power', 'Harness Divine Power', lvl >= 15 ? 3 : lvl >= 7 ? 2 : 1, 'long', `Spend a Channel Divinity: regain a slot of level ${Math.ceil(pb / 2)} or lower`)
    }
    switch (`${slug}:${cc.subclassSlug ?? ''}`) {
      case 'bard:spirits':
        if (lvl >= 6) use('spirit-session', 'Spirit Session', 1, 'long', '1-hour ritual: temporarily learn a Divination or Necromancy spell')
        break
      case 'monk:ascendant-dragon':
        use('breath-of-the-dragon', 'Breath of the Dragon', pb, 'long', 'Replace an attack: 20ft cone or 30ft line, DEX save; 2 ki when out')
        use('draconic-presence', 'Draconic Presence', 1, 'long', 'Reroll a failed Intimidation or Persuasion check (1/LR once it succeeds)')
        if (lvl >= 6) use('wings-unfurled', 'Wings Unfurled', pb, 'long', 'Step of the Wind: fly speed until the end of your turn')
        if (lvl >= 11) use('aspect-of-the-wyrm', 'Aspect of the Wyrm', 1, 'long', '10ft aura for 1 minute; 3 ki to use again')
        break
      case 'paladin:crown':
        if (lvl >= 20) use('exalted-champion', 'Exalted Champion', 1, 'long', '1 hour: resist nonmagical weapons; allies get advantage on WIS and death saves')
        break
      case 'ranger:drakewarden':
        use('drake-companion', 'Drake Companion', 1, 'long', 'Summon your drake; or spend a spell slot')
        if (lvl >= 11) use('drakes-breath', "Drake's Breath", 1, 'long', `30ft cone, DEX save, ${lvl >= 15 ? 10 : 8}d6; or spend a 3rd-level slot`)
        if (lvl >= 15) use('reflexive-resistance', 'Perfected Bond', pb, 'long', 'Reaction: you or the drake resist one instance of damage')
        break
      case 'sorcerer:lunar-sorcery':
        use('lunar-embodiment', 'Lunar Embodiment', lvl >= 6 ? 3 : 1, 'long', lvl >= 6 ? "Free 1st-level lunar spell, one per phase" : "Free 1st-level spell of your phase")
        if (lvl >= 6) use('lunar-boons', 'Lunar Boons', pb, 'long', "-1 sorcery point on Metamagic for your phase's schools")
        if (lvl >= 18) use('lunar-phenomenon', 'Lunar Phenomenon', 1, 'long', "Bonus action: your phase's power; or spend 5 sorcery points")
        break
      case 'warlock:undead':
        use('form-of-dread', 'Form of Dread', pb, 'long', `Bonus action for 1 minute: 1d10+${lvl} temp HP, frighten on a hit`)
        if (lvl >= 10) use('necrotic-husk', 'Necrotic Husk', 1, 'long', 'At 0 HP: drop to 1 and erupt (2d10 + level necrotic); 1d4 long rests to recover')
        break
      case 'barbarian:wild-magic':
        if (lvl >= 3) use('magic-awareness', 'Magic Awareness', pb, 'long', 'Action: sense spells and magic items within 60 ft until the end of your next turn')
        break
      case 'monk:mercy':
        if (lvl >= 11) use('flurry-of-healing-and-harm', 'Flurry of Healing and Harm', Math.max(1, abilityModFor(char, 'wis')), 'long', 'Flurry of Blows: Hand of Healing in place of each strike, or Hand of Harm on a strike, without spending ki')
        break
      case 'ranger:fey-wanderer':
        if (lvl >= 15) use('misty-wanderer', 'Misty Wanderer', Math.max(1, abilityModFor(char, 'wis')), 'long', 'Cast Misty Step without a slot, bringing a willing creature within 5 ft')
        break
      case 'fighter:psi-warrior':
        use('telekinetic-movement', 'Telekinetic Movement', 1, 'short', 'Action: move a Large or smaller object or willing creature 30 ft; again for a Psionic Energy die')
        if (lvl >= 7) use('psi-powered-leap', 'Psi-Powered Leap', 1, 'short', 'Bonus action: fly at twice your walking speed until the end of the turn; again for a Psionic Energy die')
        if (lvl >= 15) use('bulwark-of-force', 'Bulwark of Force', 1, 'long', `Bonus action, 1 minute: half cover for ${Math.max(1, abilityModFor(char, 'int'))} creatures within 30 ft; again for a Psionic Energy die`)
        if (lvl >= 18) use('telekinetic-master', 'Telekinetic Master', 1, 'long', 'Cast Telekinesis without components, with a weapon attack as a bonus action each turn; again for a Psionic Energy die')
        break
      case 'rogue:soulknife':
        if (lvl >= 17) use('rend-mind', 'Rend Mind', 1, 'long', 'Sneak Attack with your psychic blades: WIS save or stunned for 1 minute; again for 3 Psionic Energy dice')
        break
      case 'artificer:armorer':
        if (lvl >= 3 && armorerModel(char) !== 'infiltrator') use('defensive-field', 'Defensive Field (Guardian)', pb, 'long', `Bonus action: ${lvl} temporary HP while you wear the armor (Guardian model)`)
        break
      case 'cleric:forge':
        use('blessing-of-the-forge', 'Blessing of the Forge', 1, 'long', 'End of a long rest: a nonmagical weapon gets +1 to attack and damage, or armor +1 AC, until your next long rest')
        break
      case 'warlock:fathomless':
        use('tentacle-of-the-deeps', 'Tentacle of the Deeps', pb, 'long', `Bonus action, 1 minute: a spectral tentacle; on a hit ${lvl >= 10 ? '2d8' : '1d8'} cold damage and speed −10 ft`)
        if (lvl >= 10) use('grasping-tentacles', 'Grasping Tentacles', 1, 'long', `Cast Evard's Black Tentacles without a slot: ${lvl} temporary HP, and damage can't break your concentration on it`)
        if (lvl >= 14) use('fathomless-plunge', 'Fathomless Plunge', 1, 'short', 'Action: you and five willing creatures within 30 ft teleport up to 1 mile to water you have seen')
        break
      case 'warlock:genie':
        use('bottled-respite', 'Bottled Respite', 1, 'long', `Action: vanish into your vessel for up to ${2 * pb} hours`)
        if (lvl >= 14) use('limited-wish', 'Limited Wish', 1, 'long', 'Action: the effect of a spell of 6th level or lower from any list, without components; then 1d4 long rests before you can again')
        break
      case 'wizard:transmutation':
        if (lvl >= 10) use('shapechanger', 'Shapechanger', 1, 'short', 'Cast Polymorph on yourself without a slot, into a beast of challenge rating 1 or lower')
        if (lvl >= 14) use('master-transmuter', 'Master Transmuter', 1, 'long', "Action: use up your transmuter's stone: Major Transformation, Panacea, Restore Life or Restore Youth")
        break
      case 'wizard:order-of-scribes':
        use('awakened-spellbook', 'Awakened Spellbook', 1, 'long', 'Cast a wizard ritual in its normal casting time')
        if (lvl >= 6) use('manifest-mind', 'Manifest Mind', pb, 'long', "Cast a wizard spell as if you were in the spectral mind's space")
        if (lvl >= 10) use('master-scrivener', 'Master Scrivener', 1, 'long', 'After a long rest: copy a 1st- or 2nd-level spell onto a scroll that casts it one level higher')
        if (lvl >= 14) use('one-with-the-word', 'One with the Word', 1, 'long', 'Reaction while the mind is out: prevent all the damage; spells worth 3d6 levels leave your book for 1d6 long rests')
        break
      case 'wizard:bladesinging': {
        const int = Math.max(1, abilityModFor(char, 'int'))
        if (lvl >= 2) use('bladesong', 'Bladesong', pb, 'long', `Bonus action, 1 minute: +${int} AC, +10 ft speed, advantage on Acrobatics, +${int} to concentration saves`)
        break
      }
      case 'wizard:abjuration':
        // The ward's hit points: none until an abjuration spell of 1st level or higher makes it, and a
        // long rest ends it (a missing value is no ward, not a full one)
        if (lvl >= 2) {
          const made = stored['arcane-ward'] !== undefined
          resources.push({
            key: 'arcane-ward', name: 'Arcane Ward', classSlug: slug, current: stored['arcane-ward'] ?? 0,
            max: 2 * lvl + abilityModFor(char, 'int'), recharge: 'long', fades: true,
            display: made ? 'Takes damage before you; an abjuration spell restores 2 HP per spell level' : 'No ward yet: cast an abjuration spell of 1st level or higher',
          })
        }
        break
      case 'warlock:undying':
        if (lvl >= 6) use('defy-death', 'Defy Death', 1, 'long', 'Regain 1d8 + CON when you succeed on a death save or stabilize with Spare the Dying')
        if (lvl >= 14) use('indestructible-life', 'Indestructible Life', 1, 'short', `Bonus action: regain 1d8+${lvl} HP`)
        break
    }
  }

  // Superior Technique, the fighting style (TCoE p.42), from a class or the Fighting Initiate feat:
  // one d6 superiority die, on top of any from elsewhere
  const styleKeys = (fc: { key: string }) => fc.key === 'fighting-style' || fc.key.startsWith('fighting-style-') || fc.key === 'featpicks-fighting-initiate'
  if (char.featuresChosen.some(fc => styleKeys(fc) && (Array.isArray(fc.value) ? fc.value.includes('superior-technique') : fc.value === 'superior-technique'))) {
    const classSlug = char.classes.find(c => c.classSlug === 'fighter')?.classSlug ?? char.classes[0]?.classSlug ?? 'fighter'
    resources.push({ key: 'superior-technique', name: 'Superior Technique', classSlug, current: get('superior-technique', 1), max: 1, recharge: 'short', display: 'a d6 superiority die for your maneuver' })
  }

  return resources
}

/** Return all resource keys that recharge on a short rest (or better). */
export function shortRestResourceKeys(resources: ClassResource[]): string[] {
  return resources.filter(r => r.recharge === 'short').map(r => r.key)
}

/** Return all resource keys (everything recharges on long rest). */
export function longRestResourceKeys(resources: ClassResource[]): string[] {
  return resources.map(r => r.key)
}
