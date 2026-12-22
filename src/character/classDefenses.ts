import type { Ability, Character } from './model'
import { abilityModFor } from './derive'
import { subclassChoicePicks } from '../data/subclassChoices'

/** What the sheet knows right now that some class features depend on */
export interface ClassDefenseState {
  raging?: boolean
  bladesong?: boolean
  conditions?: string[]
  bodyArmor?: 'light' | 'medium' | 'heavy' | 'shield'
  shield?: boolean
  concentrating?: boolean
  /** Magic items attuned to (Soul of Artifice) */
  attuned?: number
}

/** A defence or bonus, with the feature that gives it */
export type Sourced = { name: string; source: string }

export interface ClassDefenses {
  resistances: Sourced[]
  immunities: Sourced[]
  conditionImmunities: Sourced[]
  /** Shown under "Advantage On" (saves against being frightened…) */
  advantages: Sourced[]
  /** Advantage on one ability's saving throws, marked on that save (Danger Sense) */
  saveAdvantage: { ability: Ability; source: string }[]
  /** Advantage on one skill's checks, marked on that skill (Bladesong's Acrobatics, the runes) */
  skillAdvantage: { skill: string; source: string }[]
  /** Other speeds; no `feet` = equal to the walking speed */
  speeds: { mode: 'fly' | 'swim' | 'climb'; feet?: number; source: string; when?: string }[]
  walkBonus: { feet: number; source: string }[]
  initiativeAdvantage: string[]
  acBonus: { bonus: number; source: string }[]
  /** Added to every saving throw (Durable Magic, Soul of Artifice) */
  saveBonus: { bonus: number; source: string }[]
  /** Added to Constitution saves to keep concentrating (Bladesong) */
  concentrationBonus: { bonus: number; source: string }[]
  /** Rules the sheet can't apply itself, said once (Evasion, Purity of Spirit) */
  notes: Sourced[]
}

const NONMAGICAL_BPS = 'bludgeoning, piercing and slashing from nonmagical attacks'
const PHYSICAL = ['bludgeoning', 'piercing', 'slashing']
/** Elemental Gift's resistance for each kind of genie (TCoE p.73) */
const GENIE_RESISTANCE: Record<string, string> = { dao: 'bludgeoning', djinni: 'thunder', efreeti: 'fire', marid: 'cold' }
/** Which skills each rune's passive gives advantage on (TCoE p.44) */
const RUNE_SKILLS: Record<string, string[]> = { cloud: ['sleightOfHand', 'deception'], frost: ['animalHandling', 'intimidation'], stone: ['insight'], storm: ['arcana'] }

/** Resistances, immunities, advantages, speeds and bonuses that class and subclass features give
 *  (PHB, XGtE, TCoE, SCAG), each naming its feature. Some depend on the moment: raging (Mindless
 *  Rage), Bladesong, the armor worn (Soul of the Forge), concentrating (Durable Magic). */
export function classDefenses(char: Character, state: ClassDefenseState = {}): ClassDefenses {
  const out: ClassDefenses = {
    resistances: [], immunities: [], conditionImmunities: [], advantages: [], saveAdvantage: [], skillAdvantage: [],
    speeds: [], walkBonus: [], initiativeAdvantage: [], acBonus: [], saveBonus: [], concentrationBonus: [], notes: [],
  }
  const level = (cls: string, sub?: string) => char.classes.find(c => c.classSlug === cls && (!sub || c.subclassSlug === sub))?.level ?? 0
  const at = (cls: string, sub: string | undefined, lvl: number) => level(cls, sub) >= lvl
  const chosen = (key: string) => {
    const v = char.featuresChosen.find(f => f.key === key)?.value
    return v === undefined ? [] : Array.isArray(v) ? v : [v]
  }
  const conditions = new Set((state.conditions ?? []).map(c => c.toLowerCase()))
  const resist = (source: string, ...names: string[]) => names.forEach(name => out.resistances.push({ name, source }))
  const immune = (source: string, ...names: string[]) => names.forEach(name => out.immunities.push({ name, source }))
  const noCondition = (source: string, ...names: string[]) => names.forEach(name => out.conditionImmunities.push({ name, source }))
  const advantage = (source: string, name: string) => out.advantages.push({ name, source })
  const note = (source: string, name: string) => out.notes.push({ name, source })
  const heavy = state.bodyArmor === 'heavy'
  const intMod = Math.max(1, abilityModFor(char, 'int'))

  // ── Barbarian
  if (at('barbarian', undefined, 2)) {
    advantage('Danger Sense', 'DEX saving throws against effects you can see')
    // Not while blinded, deafened or incapacitated
    if (!['blinded', 'deafened', 'incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'].some(c => conditions.has(c))) {
      out.saveAdvantage.push({ ability: 'dex', source: 'Danger Sense' })
    }
  }
  if (at('barbarian', undefined, 7)) out.initiativeAdvantage.push('Feral Instinct')
  if (at('barbarian', 'berserker', 6) && state.raging) noCondition('Mindless Rage', 'charmed', 'frightened')
  if (at('barbarian', 'storm-herald', 6)) {
    const env = chosen('storm-aura')[0]
    if (env === 'desert') resist('Storm Soul', 'fire')
    if (env === 'sea') { resist('Storm Soul', 'lightning'); out.speeds.push({ mode: 'swim', feet: 30, source: 'Storm Soul' }); note('Storm Soul', 'You can breathe underwater') }
    if (env === 'tundra') resist('Storm Soul', 'cold')
  }

  // ── Cleric
  if (at('cleric', 'forge', 6)) {
    resist('Soul of the Forge', 'fire')
    if (heavy) out.acBonus.push({ bonus: 1, source: 'Soul of the Forge' })
  }
  if (at('cleric', 'forge', 17)) {
    immune('Saint of Forge and Fire', 'fire')
    if (heavy) resist('Saint of Forge and Fire', NONMAGICAL_BPS)
  }
  if (at('cleric', 'war', 17)) resist('Avatar of Battle', NONMAGICAL_BPS)
  if (at('cleric', 'tempest', 17)) out.speeds.push({ mode: 'fly', source: 'Stormborn', when: 'outdoors' })

  // ── Druid
  if (at('druid', 'land', 10)) {
    immune("Nature's Ward", 'poison'); noCondition("Nature's Ward", 'poisoned', 'disease')
    note("Nature's Ward", "Elementals and fey can't charm or frighten you")
  }
  if (at('druid', 'spores', 14)) noCondition('Fungal Body', 'blinded', 'deafened', 'frightened', 'poisoned')

  // ── Fighter
  if (level('fighter', 'rune-knight') >= 3) {
    const runes = chosen('runes')
    if (runes.includes('hill')) { resist('Hill Rune', 'poison'); advantage('Hill Rune', 'saving throws against being poisoned') }
    for (const [rune, skills] of Object.entries(RUNE_SKILLS)) {
      if (runes.includes(rune)) skills.forEach(skill => out.skillAdvantage.push({ skill, source: `${rune[0].toUpperCase()}${rune.slice(1)} Rune` }))
    }
    if (runes.includes('storm')) note('Storm Rune', "You can't be surprised while you aren't incapacitated")
  }

  // ── Monk and rogue
  if (at('monk', undefined, 10)) { immune('Purity of Body', 'poison'); noCondition('Purity of Body', 'poisoned', 'disease') }
  if (at('monk', undefined, 7) || at('rogue', undefined, 7)) note('Evasion', 'A DEX save for half damage: none on a success, half on a failure')
  if (at('rogue', 'scout', 9)) out.walkBonus.push({ feet: 10, source: 'Superior Mobility' })

  // ── Paladin (the auras work while you're conscious)
  if (at('paladin', undefined, 3)) noCondition('Divine Health', 'disease')
  if (at('paladin', undefined, 10)) noCondition('Aura of Courage', 'frightened')
  if (at('paladin', 'devotion', 7)) noCondition('Aura of Devotion', 'charmed')
  if (at('paladin', 'devotion', 15)) note('Purity of Spirit', 'You are always under the effects of Protection from Evil and Good')
  if (at('paladin', 'ancients', 7)) resist('Aura of Warding', 'damage from spells')
  if (at('paladin', 'glory', 7)) out.walkBonus.push({ feet: 10, source: 'Aura of Alacrity' })
  if (at('paladin', 'oathbreaker', 15)) resist('Supernatural Resistance', NONMAGICAL_BPS)
  if (at('paladin', 'crown', 15)) advantage('Unyielding Spirit', 'saving throws against being paralyzed or stunned')

  // ── Ranger
  if (at('ranger', 'hunter', 7) && chosen('hunter-7').includes('steel-will')) advantage('Steel Will', 'saving throws against being frightened')
  if (at('ranger', 'hunter', 15) && chosen('hunter-15').includes('evasion')) note('Evasion', 'A DEX save for half damage: none on a success, half on a failure')
  if (at('ranger', 'fey-wanderer', 7)) advantage('Beguiling Twist', 'saving throws against being charmed or frightened')
  if (at('ranger', 'drakewarden', 7)) {
    const essence = char.summons.find(s => s.templateKey === 'drake-companion')?.name.match(/\((\w+)\)/)?.[1]
    if (essence) resist('Bond of Fang and Scale', essence)
  }

  // ── Sorcerer
  if (at('sorcerer', 'draconic', 6)) {
    const ancestor = chosen('draconic-ancestor')[0]
    if (ancestor) note('Elemental Affinity', 'Spend 1 sorcery point when you cast a spell of your ancestry\'s damage type: resistance to that type for 1 hour')
  }
  if (at('sorcerer', 'draconic', 14)) out.speeds.push({ mode: 'fly', source: 'Dragon Wings', when: 'wings out' })
  if (at('sorcerer', 'divine-soul', 14)) out.speeds.push({ mode: 'fly', feet: 30, source: 'Otherworldly Wings', when: 'wings out' })
  if (at('sorcerer', 'storm', 18)) {
    immune('Wind Soul', 'lightning', 'thunder')
    out.speeds.push({ mode: 'fly', feet: 60, source: 'Wind Soul' })
  } else if (at('sorcerer', 'storm', 6)) resist('Heart of the Storm', 'lightning', 'thunder')

  // ── Warlock
  if (at('warlock', 'fiend', 10)) {
    // Magical and silvered weapons ignore it
    const type = chosen('fiendish-resilience')[0]
    if (type) resist('Fiendish Resilience', PHYSICAL.includes(type) ? `${type} from nonmagical attacks` : type)
  }
  if (at('warlock', 'archfey', 10)) noCondition('Beguiling Defenses', 'charmed')
  if (at('warlock', 'great-old-one', 10)) resist('Thought Shield', 'psychic')
  if (at('warlock', 'celestial', 6)) resist('Radiant Soul', 'radiant')
  if (at('warlock', 'fathomless', 1)) { out.speeds.push({ mode: 'swim', feet: 40, source: 'Gift of the Sea' }); note('Gift of the Sea', 'You can breathe underwater') }
  if (at('warlock', 'fathomless', 6)) resist('Oceanic Soul', 'cold')
  if (at('warlock', 'genie', 6)) {
    const kind = chosen('genie-kind')[0]
    if (kind && GENIE_RESISTANCE[kind]) resist('Elemental Gift', GENIE_RESISTANCE[kind])
  }
  if (at('warlock', 'undead', 10)) resist('Necrotic Husk', 'necrotic')
  if (at('warlock', 'undying', 1)) advantage('Among the Dead', 'saving throws against disease')

  // ── Wizard
  if (at('wizard', 'abjuration', 14)) {
    advantage('Spell Resistance', 'saving throws against spells')
    resist('Spell Resistance', 'damage from spells')
  }
  if (at('wizard', 'necromancy', 10)) resist('Inured to Undeath', 'necrotic')
  if (at('wizard', 'transmutation', 6)) {
    const stone = chosen('transmuters-stone')[0]
    if (stone === 'speed') out.walkBonus.push({ feet: 10, source: "Transmuter's Stone" })
    if (stone === 'darkvision') note("Transmuter's Stone", 'Darkvision out to 60 feet')
    if (stone?.startsWith('resist-')) resist("Transmuter's Stone", stone.slice('resist-'.length))
  }
  // Bladesong does nothing in medium or heavy armor or with a shield
  if (at('wizard', 'bladesinging', 2) && state.bladesong && state.bodyArmor !== 'medium' && !heavy && !state.shield) {
    out.acBonus.push({ bonus: intMod, source: 'Bladesong' })
    out.walkBonus.push({ feet: 10, source: 'Bladesong' })
    out.skillAdvantage.push({ skill: 'acrobatics', source: 'Bladesong' })
    out.concentrationBonus.push({ bonus: intMod, source: 'Bladesong' })
  }
  if (at('wizard', 'war-magic', 10) && state.concentrating) {
    out.acBonus.push({ bonus: 2, source: 'Durable Magic' })
    out.saveBonus.push({ bonus: 2, source: 'Durable Magic' })
  }
  if (at('wizard', 'order-of-scribes', 14)) out.skillAdvantage.push({ skill: 'arcana', source: 'One with the Word' })

  // ── Artificer
  if (at('artificer', 'alchemist', 15)) { resist('Chemical Mastery', 'acid', 'poison'); noCondition('Chemical Mastery', 'poisoned') }
  if (at('artificer', undefined, 20) && (state.attuned ?? 0) > 0) out.saveBonus.push({ bonus: state.attuned!, source: 'Soul of Artifice' })

  return out
}

/** The Draconic ancestor's damage type, for Elemental Affinity (sorcerer 6) */
export function elementalAffinityType(char: Character, ancestries: { slug: string; damageType: string }[]): string | undefined {
  if (!char.classes.some(c => c.classSlug === 'sorcerer' && c.subclassSlug === 'draconic' && c.level >= 6)) return undefined
  const slug = subclassChoicePicks(char, 'draconic-ancestor')[0]
  return ancestries.find(a => a.slug === slug)?.damageType.toLowerCase()
}
