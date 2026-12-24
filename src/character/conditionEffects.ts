import type { Ability } from './model'

/** The thirteen damage types (PHB p.196) */
export const DAMAGE_TYPES = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'] as const
export type DamageType = typeof DAMAGE_TYPES[number]

/** Whether a resistance or immunity, as the app writes them, covers a damage type: the type itself,
 *  "all damage", "all damage but psychic" (or "but force and radiant": Umbral Form), or one that only
 *  works against nonmagical attacks ("nonmagical damage", an elemental's "bludgeoning, piercing and
 *  slashing from nonmagical attacks") */
function covers(defense: string, type: DamageType): 'yes' | 'nonmagical' | 'no' {
  const d = defense.toLowerCase()
  if (d === type || d === 'all damage') return 'yes'
  const but = d.match(/^all damage (?:but|except) (\w+(?:(?:, | and | or )\w+)*)$/)
  if (but) return but[1].split(/, | and | or /).includes(type) ? 'no' : 'yes'
  if (/nonmagical/.test(d)) return d === 'nonmagical damage' || new RegExp(`\\b${type}\\b`).test(d) ? 'nonmagical' : 'no'
  return 'no'
}

export interface DamageTaken {
  taken: number
  how?: 'immune' | 'resisted'
  /** A defense that only works against nonmagical attacks applies, so whether the attack was magical matters */
  askMagical: boolean
  /** You resist damage from spells (Aura of Warding, Spell Resistance), so whether it came from one matters */
  askSpell?: boolean
}

/** How much of a hit you take (PHB p.197): immunity takes none, resistance halves it (rounded down).
 *  With no type picked the hit is taken as it is, unless it's from a spell and you resist those. */
export function damageAfterDefenses(amount: number, type: DamageType | '', defenses: { resistances: string[]; immunities: string[] }, magical: boolean, fromSpell = false): DamageTaken {
  const spellRes = defenses.resistances.some(d => d.toLowerCase() === 'damage from spells')
  const ask = spellRes ? { askSpell: true } : {}
  if (!type) return spellRes && fromSpell ? { taken: Math.floor(amount / 2), how: 'resisted', askMagical: false, ...ask } : { taken: amount, askMagical: false, ...ask }
  const check = (list: string[]) => {
    const found = list.map(d => covers(d, type))
    return { always: found.includes('yes'), nonmagical: found.includes('nonmagical') }
  }
  const imm = check(defenses.immunities), res = check(defenses.resistances)
  const askMagical = (imm.nonmagical && !imm.always) || (res.nonmagical && !res.always && !imm.always)
  if (imm.always || (imm.nonmagical && !magical)) return { taken: 0, how: 'immune', askMagical, ...ask }
  if (res.always || (res.nonmagical && !magical) || (spellRes && fromSpell)) return { taken: Math.floor(amount / 2), how: 'resisted', askMagical, ...ask }
  return { taken: amount, askMagical, ...ask }
}

/** Conditions that leave you incapacitated (PHB p.290-292), which ends concentration (PHB p.203) */
export const INCAPACITATING = ['Incapacitated', 'Paralyzed', 'Petrified', 'Stunned', 'Unconscious']

/** What the conditions and exhaustion you have change. Each list names its sources, for the hover text. */
export interface ConditionEffects {
  speedZero: string[]       // speed 0 (grappled, restrained, paralyzed…, exhaustion 5)
  speedHalved: string[]     // exhaustion 2
  maxHpHalved: boolean      // exhaustion 4
  checkDisadvantage: string[]   // every ability check (exhaustion 1, poisoned, frightened)
  attackDisadvantage: string[]  // attack rolls (exhaustion 3, poisoned, frightened, blinded, prone, restrained)
  attackAdvantage: string[]     // attack rolls (invisible)
  saveDisadvantage: Partial<Record<Ability, string[]>>  // exhaustion 3 (all), restrained (DEX)
  saveAutoFail: Partial<Record<Ability, string[]>>      // STR and DEX: paralyzed, petrified, stunned, unconscious
  resistAll: string[]       // petrified: resistance to all damage
  incapacitated: string[]   // conditions that incapacitate
  ignored: string[]         // conditions you have that you're immune to
}

const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha']

/** The conditions (PHB appendix A) and exhaustion levels (PHB p.291) as changes to the sheet. A
 *  condition you're immune to changes nothing. */
export function conditionEffects(conditions: string[], exhaustion: number, conditionImmunities: string[]): ConditionEffects {
  const immune = new Set(conditionImmunities.map(c => c.toLowerCase()))
  const has = (name: string) => conditions.includes(name) && !immune.has(name.toLowerCase())
  const fx: ConditionEffects = {
    speedZero: [], speedHalved: [], maxHpHalved: false, checkDisadvantage: [], attackDisadvantage: [], attackAdvantage: [],
    saveDisadvantage: {}, saveAutoFail: {}, resistAll: [], incapacitated: [],
    ignored: conditions.filter(c => immune.has(c.toLowerCase())),
  }
  const saveDis = (abilities: Ability[], from: string) => { for (const a of abilities) (fx.saveDisadvantage[a] ??= []).push(from) }
  const autoFail = (from: string) => { for (const a of ['str', 'dex'] as Ability[]) (fx.saveAutoFail[a] ??= []).push(from) }

  const ex = immune.has('exhaustion') ? 0 : exhaustion
  if (ex >= 1) fx.checkDisadvantage.push('Exhaustion 1')
  if (ex >= 2 && ex < 5) fx.speedHalved.push('Exhaustion 2')
  if (ex >= 3) { fx.attackDisadvantage.push('Exhaustion 3'); saveDis(ABILITIES, 'Exhaustion 3') }
  if (ex >= 4) fx.maxHpHalved = true
  if (ex >= 5) fx.speedZero.push('Exhaustion 5')

  if (has('Poisoned')) { fx.checkDisadvantage.push('Poisoned'); fx.attackDisadvantage.push('Poisoned') }
  if (has('Frightened')) {
    const from = 'Frightened (while you can see its source)'
    fx.checkDisadvantage.push(from); fx.attackDisadvantage.push(from)
  }
  if (has('Blinded')) fx.attackDisadvantage.push('Blinded')
  if (has('Prone')) fx.attackDisadvantage.push('Prone')
  if (has('Invisible')) fx.attackAdvantage.push('Invisible')
  if (has('Grappled')) fx.speedZero.push('Grappled')
  if (has('Restrained')) { fx.speedZero.push('Restrained'); fx.attackDisadvantage.push('Restrained'); saveDis(['dex'], 'Restrained') }
  for (const name of ['Paralyzed', 'Petrified', 'Stunned', 'Unconscious']) {
    if (!has(name)) continue
    fx.speedZero.push(name)
    autoFail(name)
  }
  if (has('Petrified')) fx.resistAll.push('Petrified')
  fx.incapacitated = INCAPACITATING.filter(has)
  return fx
}

/** Advantage, disadvantage and automatic failure on one kind of roll, each with what causes it */
export interface RollMark { adv: string[]; dis: string[]; autoFail: string[] }
export const noMark = (): RollMark => ({ adv: [], dis: [], autoFail: [] })
