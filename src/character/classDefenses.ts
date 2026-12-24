import type { Ability, Character } from './model'
import { abilityModFor, formatMod, profBonus } from './derive'
import { subclassChoicePicks } from '../data/subclassChoices'
import type { ClassForms } from './classForms'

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
  /** Class forms on (Starry Form's constellation, Revelation in Flesh's benefits): classForms.ts */
  forms?: ClassForms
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
  /** Advantage on one ability's checks, marked on its skills (Giant's Might's Strength) */
  checkAdvantage: { ability: Ability; source: string }[]
  /** A d20 roll of 9 or lower counts as a 10: an ability's checks, or the Constitution save to keep
   *  concentrating (Starry Form's Dragon) */
  minimumTen: { on: Ability | 'concentration'; source: string }[]
  /** Other speeds; no `feet` = the walking speed (`times` it: Revelation in Flesh's swim is twice) */
  speeds: { mode: 'fly' | 'swim' | 'climb'; feet?: number; times?: number; hover?: boolean; source: string; when?: string }[]
  walkBonus: { feet: number; source: string }[]
  initiativeAdvantage: string[]
  acBonus: { bonus: number; source: string }[]
  /** Added to one skill's checks, or to every check of an ability (Elegant Courtier's WIS to Persuasion,
   *  Otherworldly Glamour's to Charisma checks) */
  checkBonus: { skill?: string; ability?: Ability; bonus: number; source: string }[]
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
    resistances: [], immunities: [], conditionImmunities: [], advantages: [], saveAdvantage: [], skillAdvantage: [], checkAdvantage: [],
    minimumTen: [], speeds: [], walkBonus: [], initiativeAdvantage: [], acBonus: [], checkBonus: [], saveBonus: [], concentrationBonus: [], notes: [],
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
  const wisMod = abilityModFor(char, 'wis')
  const intMod = Math.max(1, abilityModFor(char, 'int'))
  /** The options of a class form that's on (undefined when it's off) */
  const form = (key: string) => state.forms?.[key]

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
  // Path of the Totem Warrior (PHB p.50, SCAG p.122): the spirit (3rd), aspect (6th) and attunement
  // (14th) chosen. The Bear spirit's resistances are added with Rage's.
  if (at('barbarian', 'totem-warrior', 3)) {
    const spirit = chosen('totem-spirit')[0]
    const aspect = at('barbarian', 'totem-warrior', 6) ? chosen('totem-aspect')[0] : undefined
    const attunement = at('barbarian', 'totem-warrior', 14) ? chosen('totem-attunement')[0] : undefined
    if (aspect === 'bear') advantage('Aspect of the Bear', 'Strength checks made to push, pull, lift or break objects')
    if (state.raging) {
      if (spirit === 'eagle' && !heavy) note('Eagle Spirit', 'Other creatures have disadvantage on opportunity attack rolls against you, and you can use the Dash action as a bonus action on your turn')
      if (spirit === 'elk' && !heavy) out.walkBonus.push({ feet: 15, source: 'Elk Spirit' })
      if (spirit === 'tiger') note('Tiger Spirit', 'You can add 10 feet to your long jump distance and 3 feet to your high jump distance')
      if (spirit === 'wolf') note('Wolf Spirit', 'Your friends have advantage on melee attack rolls against any creature within 5 feet of you that is hostile to you')
      if (attunement === 'bear') note('Bear Attunement', 'Any creature within 5 feet of you that’s hostile to you has disadvantage on attack rolls against targets other than you or another character with this feature, unless it can’t see or hear you or can’t be frightened')
      if (attunement === 'eagle') out.speeds.push({ mode: 'fly', source: 'Eagle Attunement', when: 'in short bursts: you fall if you end your turn in the air' })
      if (attunement === 'elk') {
        const str = abilityModFor(char, 'str')
        note('Elk Attunement', `As a bonus action on your turn, pass through the space of a Large or smaller creature: it makes a DC ${8 + str + profBonus(char)} Strength save or is knocked prone and takes 1d12 ${formatMod(str)} bludgeoning damage`)
      }
      if (attunement === 'tiger') note('Tiger Attunement', 'If you move at least 20 feet in a straight line toward a Large or smaller target right before a melee weapon attack against it, you can make another melee weapon attack against it as a bonus action')
      if (attunement === 'wolf') note('Wolf Attunement', 'When you hit a Large or smaller creature with a melee weapon attack, you can knock it prone as a bonus action')
    }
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
  if (at('fighter', 'psi-warrior', 10)) {
    resist('Guarded Mind', 'psychic')
    note('Guarded Mind', 'If you start your turn charmed or frightened, you can expend a Psionic Energy die and end every effect on yourself subjecting you to those conditions')
  }
  if (at('fighter', 'samurai', 7) && wisMod !== 0) out.checkBonus.push({ skill: 'persuasion', bonus: wisMod, source: 'Elegant Courtier' })

  // ── Monk and rogue
  if (at('monk', undefined, 10)) { immune('Purity of Body', 'poison'); noCondition('Purity of Body', 'poisoned', 'disease') }
  if (at('monk', undefined, 7) || at('rogue', undefined, 7)) note('Evasion', 'A DEX save for half damage: none on a success, half on a failure')
  if (at('rogue', undefined, 5)) note('Uncanny Dodge', "When an attacker you can see hits you with an attack, you can use your reaction to halve the attack's damage against you")
  if (at('rogue', 'phantom', 9)) advantage('Tokens of the Departed', 'death saving throws and Constitution saving throws, while a soul trinket is on your person')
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
  if (at('ranger', 'hunter', 15) && chosen('hunter-15').includes('uncanny-dodge')) note('Uncanny Dodge', "When an attacker you can see hits you with an attack, you can use your reaction to halve the attack's damage against you")
  if (at('ranger', 'gloom-stalker', 3)) note('Dread Ambusher', 'At the start of your first turn of each combat, your walking speed increases by 10 feet until the end of that turn, and if you take the Attack action on that turn, you can make one more weapon attack, which deals an extra 1d8 damage on a hit')
  if (at('ranger', 'fey-wanderer', 3)) out.checkBonus.push({ ability: 'cha', bonus: Math.max(1, wisMod), source: 'Otherworldly Glamour' })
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
  if (at('sorcerer', 'aberrant-mind', 6)) { resist('Psychic Defenses', 'psychic'); advantage('Psychic Defenses', 'saving throws against being charmed or frightened') }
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
  // The Infiltrator model's Powered Steps and Dampening Field, while the armor is worn
  if (at('artificer', 'armorer', 3) && chosen('armorer-model')[0] === 'infiltrator' && state.bodyArmor && state.bodyArmor !== 'shield') {
    out.walkBonus.push({ feet: 5, source: 'Powered Steps' })
    out.skillAdvantage.push({ skill: 'stealth', source: 'Dampening Field' })
  }
  if (at('artificer', 'alchemist', 15)) { resist('Chemical Mastery', 'acid', 'poison'); noCondition('Chemical Mastery', 'poisoned') }
  if (at('artificer', undefined, 20) && (state.attuned ?? 0) > 0) out.saveBonus.push({ bonus: state.attuned!, source: 'Soul of Artifice' })

  // ── Forms taken for a while (classForms.ts), while they're on
  const druid = level('druid', 'stars')
  const starry = druid >= 2 ? form('starry-form') : undefined
  if (starry) {
    const wis = abilityModFor(char, 'wis')
    const dice = druid >= 10 ? '2d8' : '1d8'
    const constellation = starry[0]
    if (constellation === 'archer') note('Starry Form', `Archer: when you take the form, and as a bonus action on your later turns, a ranged spell attack at a creature within 60 feet deals ${dice} ${formatMod(wis)} radiant damage on a hit`)
    if (constellation === 'chalice') note('Starry Form', `Chalice: whenever you cast a spell using a spell slot that restores hit points to a creature, you or another creature within 30 feet of you can regain ${dice} ${formatMod(wis)} hit points`)
    if (constellation === 'dragon') {
      for (const on of ['int', 'wis', 'concentration'] as const) out.minimumTen.push({ on, source: 'Starry Form' })
      if (druid >= 10) out.speeds.push({ mode: 'fly', feet: 20, hover: true, source: 'Twinkling Constellations' })
    }
    if (druid >= 14) resist('Full of Stars', ...PHYSICAL)
  }
  const spores = level('druid', 'spores')
  if (spores >= 2 && form('symbiotic-entity')) {
    const halo = spores >= 14 ? 'd10' : spores >= 10 ? 'd8' : spores >= 6 ? 'd6' : 'd4'
    note('Symbiotic Entity', `Your melee weapon attacks deal an extra 1d6 necrotic damage to any target they hit, and your Halo of Spores deals 2${halo} necrotic damage. It ends early if you lose all its temporary hit points`)
  }
  if (at('sorcerer', 'shadow', 18) && form('umbral-form')) {
    resist('Umbral Form', 'all damage but force and radiant')
    note('Umbral Form', 'You can move through other creatures and objects as if they were difficult terrain, taking 5 force damage if you end your turn inside an object')
  }
  const revelation = at('sorcerer', 'aberrant-mind', 14) ? form('revelation-in-flesh') ?? [] : []
  if (revelation.includes('sight')) note('Revelation in Flesh', 'You can see any invisible creature within 60 feet of you that isn’t behind total cover')
  if (revelation.includes('fly')) out.speeds.push({ mode: 'fly', hover: true, source: 'Revelation in Flesh' })
  if (revelation.includes('swim')) { out.speeds.push({ mode: 'swim', times: 2, source: 'Revelation in Flesh' }); note('Revelation in Flesh', 'You can breathe underwater') }
  if (revelation.includes('squeeze')) note('Revelation in Flesh', 'You can move through any space as narrow as 1 inch without squeezing, and spend 5 feet of movement to escape from nonmagical restraints or being grappled')
  if (at('cleric', 'twilight', 6) && form('steps-of-night')) out.speeds.push({ mode: 'fly', source: 'Steps of Night', when: 'in dim light or darkness' })
  if (at('ranger', 'swarmkeeper', 7) && form('writhing-tide')) out.speeds.push({ mode: 'fly', feet: 10, hover: true, source: 'Writhing Tide' })
  if (at('fighter', 'rune-knight', 3) && form('giants-might')) {
    const rk = level('fighter', 'rune-knight')
    out.saveAdvantage.push({ ability: 'str', source: "Giant's Might" })
    out.checkAdvantage.push({ ability: 'str', source: "Giant's Might" })
    note("Giant's Might", `You are Large${rk >= 18 ? ', or Huge if you choose (while Huge, your reach increases by 5 feet)' : ''}. Once on each of your turns, one of your attacks with a weapon or an unarmed strike can deal an extra ${rk >= 18 ? '1d10' : rk >= 10 ? '1d8' : '1d6'} damage to a target on a hit`)
  }
  if (at('paladin', 'vengeance', 20) && form('avenging-angel')) {
    out.speeds.push({ mode: 'fly', feet: 60, source: 'Avenging Angel' })
    note('Avenging Angel', 'The first time an enemy enters your 30-foot aura or starts its turn there during a battle, it makes a Wisdom save against your spell save DC or is frightened of you for 1 minute or until it takes any damage. Attack rolls against the frightened creature have advantage')
  }
  if (at('rogue', 'phantom', 13) && form('ghost-walk')) {
    out.speeds.push({ mode: 'fly', feet: 10, hover: true, source: 'Ghost Walk' })
    note('Ghost Walk', 'Attack rolls have disadvantage against you, and you can move through creatures and objects as if they were difficult terrain, taking 1d10 force damage if you end your turn inside one')
  }
  if (at('warlock', 'hexblade', 1) && form('hexblades-curse')) {
    note("Hexblade's Curse", `Against the cursed target you add ${formatMod(profBonus(char))} to damage rolls and score a critical hit on a 19 or 20 on the d20. If it dies, you regain ${Math.max(1, level('warlock') + abilityModFor(char, 'cha'))} hit points`)
  }
  if (at('paladin', 'conquest', 20) && form('invincible-conqueror')) {
    resist('Invincible Conqueror', 'all damage')
    note('Invincible Conqueror', 'When you take the Attack action on your turn, you can make one additional attack as part of it, and your melee weapon attacks score a critical hit on a roll of 19 or 20')
  }

  return out
}

/** The Draconic ancestor's damage type, for Elemental Affinity (sorcerer 6) */
export function elementalAffinityType(char: Character, ancestries: { slug: string; damageType: string }[]): string | undefined {
  if (!char.classes.some(c => c.classSlug === 'sorcerer' && c.subclassSlug === 'draconic' && c.level >= 6)) return undefined
  const slug = subclassChoicePicks(char, 'draconic-ancestor')[0]
  return ancestries.find(a => a.slug === slug)?.damageType.toLowerCase()
}
