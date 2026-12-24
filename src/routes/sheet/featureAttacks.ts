// Attacks that class and subclass features give rather than items: a Soulknife's Psychic Blades, Path
// of the Beast's natural weapons, the Armorer's armor-model weapons, Arms of the Astral Self and
// Battlerager armor spikes. The sheet model adds them to its attack rows (useSheetModel's attackRows).
import type { Character } from '../../character/model'
import { abilityModFor, formatMod, profBonus, sneakAttackDice } from '../../character/derive'
import { subclassChoicePicks } from '../../data/subclassChoices'
import { fightingStyles, martialArtsDie } from './helpers'

/** Form of the Beast (TCoE p.24): the natural weapon taken for a rage */
export type BeastForm = 'bite' | 'claws' | 'tail'

/** One attack row a feature gives, in the attack rows' shape */
export interface FeatureAttackRow {
  key: string
  name: string
  toHit: string
  damage: string
  notes: string
  rider?: string
  extra?: Array<{ dice: string; type: string; when?: string }>
  /** Sneak Attack's dice, when it can go on this attack (a finesse or ranged weapon) */
  sneak?: string
}

/** What the rows depend on that the character doesn't say: the fight as it is now */
export interface FeatureAttackState {
  raging: boolean
  rageDamage: number
  /** The form taken for this rage (unset: not said, so every form shows) */
  beastForm?: BeastForm
  /** Arms of the Astral Self are summoned */
  astralArms: boolean
  /** Armor is worn (the Armorer's weapons are part of the arcane armor) */
  bodyArmor: boolean
  /** Dice added to every attack roll (Bless): " +1d4" */
  rollDice: string
  /** A concentration spell's damage on weapon hits (Hunter's Mark) */
  rider?: { dice: string; label: string }
  /** Every row that can apply, each saying when, whatever the fight (the printed sheet) */
  all?: boolean
}

/** When Sneak Attack's dice go on a hit (PHB p.96), said once under the attacks */
export const SNEAK_ATTACK_WHEN = 'once a turn, on a hit with a finesse or ranged weapon, with advantage on the attack roll or an ally within 5 ft of the target (and no disadvantage)'

/** Sneak Attack's dice ("3d6") on an attack with a finesse or ranged weapon; undefined otherwise */
export function sneakAttackOn(char: Pick<Character, 'classes'>, ws: { finesse?: boolean; ranged?: boolean }): string | undefined {
  const n = sneakAttackDice(char as Character)
  return n > 0 && (ws.finesse || ws.ranged) ? `${n}d6` : undefined
}

const join = (...notes: string[]) => notes.filter(Boolean).join(' · ')
const plus = (n: number) => (n !== 0 ? ` ${formatMod(n)}` : '')

const BEAST_FORMS: Array<{ key: BeastForm; name: string; die: string; type: string; note: (pb: number) => string }> = [
  { key: 'bite', name: 'Bite', die: '1d8', type: 'piercing', note: pb => `Once on each of your turns, when it damages a creature while you have fewer than half your hit points: regain ${pb} HP` },
  { key: 'claws', name: 'Claws', die: '1d6', type: 'slashing', note: () => 'A hand that holds nothing · once on each of your turns, attacking with a claw in the Attack action: one more claw attack' },
  { key: 'tail', name: 'Tail', die: '1d8', type: 'piercing', note: () => 'Reach 10 ft · reaction, when a creature you can see within 10 ft hits you with an attack roll: roll a d8 and add it to your AC against that attack' },
]
export const BEAST_FORM_NAMES: Record<BeastForm, string> = { bite: 'Bite', claws: 'Claws', tail: 'Tail' }

/** The attack rows the character's features give now (with `all`, every one that can apply) */
export function featureAttackRows(char: Character, s: FeatureAttackState): FeatureAttackRow[] {
  const rows: FeatureAttackRow[] = []
  const pb = profBonus(char)
  const str = abilityModFor(char, 'str'), dex = abilityModFor(char, 'dex')
  const levelIn = (cls: string, sub: string, from = 3) => {
    const c = char.classes.find(x => x.classSlug === cls)
    return c && c.subclassSlug === sub && c.level >= from ? c.level : 0
  }
  const sneak = sneakAttackDice(char) > 0 ? `${sneakAttackDice(char)}d6` : undefined
  const rider = s.rider?.dice
  const riderNote = s.rider ? `${s.rider.label} target` : ''
  const hit = (mod: number) => formatMod(mod + pb) + s.rollDice

  // Soulknife (TCoE p.46): a blade of psychic energy from a free hand, finesse and thrown
  const knife = levelIn('rogue', 'soulknife')
  if (knife) {
    const m = Math.max(str, dex)
    // Rage adds to a melee attack made with Strength (a barbarian multiclass)
    const rage = s.raging && str >= dex ? s.rageDamage : 0
    const psionicDie = knife >= 17 ? 'd12' : knife >= 11 ? 'd10' : knife >= 5 ? 'd8' : 'd6'
    const common = ['Finesse', 'Thrown 60 ft (no long range)', 'Vanishes after it hits or misses']
    rows.push({
      key: 'feature-psychic-blade', name: 'Psychic Blade', toHit: hit(m),
      damage: `1d6${plus(m + rage)} psychic`, rider, sneak,
      notes: join('When you take the Attack action, from a free hand', ...common,
        knife >= 9 ? `Homing Strikes: on a miss, roll a Psionic Energy die (${psionicDie}) and add it; it's spent only if the attack then hits` : '',
        knife >= 17 ? `Rend Mind: dealing Sneak Attack damage with it, the target makes a DC ${8 + pb + dex} WIS save or is stunned for 1 minute` : '',
        rage ? `Rage +${rage} (melee)` : '', riderNote),
    })
    rows.push({
      key: 'feature-psychic-blade-bonus', name: 'Psychic Blade (bonus action)', toHit: hit(m),
      damage: `1d4${plus(m + rage)} psychic`, rider, sneak,
      notes: join('Bonus action, after attacking with a psychic blade, if your other hand is free', ...common,
        knife >= 9 ? `Psychic Teleportation: instead, as a bonus action spend a Psionic Energy die (${psionicDie}): throw a blade at an unoccupied space up to 10 × the roll feet away and teleport there` : '',
        rage ? `Rage +${rage} (melee)` : '', riderNote),
    })
  }

  // Path of the Beast (TCoE p.24): a natural weapon while raging, its form chosen each rage
  const beast = levelIn('barbarian', 'beast')
  if (beast && (s.raging || s.all)) {
    const rage = s.raging ? s.rageDamage : 0
    for (const f of BEAST_FORMS) {
      if (s.raging && s.beastForm && s.beastForm !== f.key) continue
      rows.push({
        key: `feature-beast-${f.key}`, name: `${f.name} (Form of the Beast)`, toHit: hit(str),
        damage: `${f.die}${plus(str + rage)} ${f.type}`, rider,
        notes: join(!s.raging ? 'While raging, if you took this form for the rage' : s.beastForm ? '' : 'If you took this form for this rage',
          f.note(pb),
          beast >= 6 ? 'Magical (Bestial Soul)' : '',
          beast >= 10 ? `Infectious Fury: on a hit, the target makes a DC ${8 + pb + abilityModFor(char, 'con')} WIS save or takes 2d12 psychic (or attacks a creature you choose)` : '',
          rage ? `Rage +${rage}` : '', riderNote),
      })
    }
  }

  // Armorer (TCoE p.15): the armor model's weapon, while the arcane armor is worn. INT can replace
  // STR or DEX for its attack and damage rolls.
  const armorer = levelIn('artificer', 'armorer')
  if (armorer && (s.bodyArmor || s.all)) {
    const model = subclassChoicePicks(char, 'armorer-model')[0]
    const int = abilityModFor(char, 'int')
    const unpicked = model ? '' : 'choose your model on the Features tab'
    if (model !== 'infiltrator') {
      const m = Math.max(int, str)
      rows.push({
        key: 'feature-thunder-gauntlets', name: 'Thunder Gauntlets', toHit: hit(m),
        damage: `1d8${plus(m)} thunder`, rider,
        notes: join('Guardian armor model', unpicked, int >= str ? 'INT' : '', 'A gauntlet that holds nothing',
          'A creature hit has disadvantage on attack rolls against targets other than you until the start of your next turn', riderNote),
      })
    }
    if (model !== 'guardian') {
      const m = Math.max(int, dex)
      const archery = fightingStyles(char).has('archery') ? 2 : 0
      rows.push({
        key: 'feature-lightning-launcher', name: 'Lightning Launcher', toHit: hit(m + archery),
        damage: `1d6${plus(m)} lightning`, rider, sneak,
        extra: [{ dice: '1d6', type: 'lightning', when: 'once on each of your turns' }],
        notes: join('Infiltrator armor model', unpicked, int >= dex ? 'INT' : '', 'Range 90/300 ft',
          armorer >= 15 ? 'Perfected Armor: a creature it damages glimmers until the start of your next turn: disadvantage on attacks against you, and the next attack roll against it has advantage and deals 1d6 lightning more on a hit' : '',
          archery ? 'Archery +2' : '', riderNote),
      })
    }
  }

  // Way of the Astral Self (TCoE p.50): unarmed strikes with the summoned arms, WIS in place of STR or DEX
  const astral = levelIn('monk', 'astral-self')
  if (astral && (s.astralArms || s.all)) {
    const die = martialArtsDie(astral)
    const wis = abilityModFor(char, 'wis')
    const m = Math.max(wis, str, dex)
    rows.push({
      key: 'feature-astral-arms', name: 'Astral Arms',
      toHit: hit(m), damage: `${die}${plus(m)} force`,
      // Body of the Astral Self (11th): Empowered Arms
      extra: astral >= 11 ? [{ dice: die, type: 'force', when: 'once on each of your turns, with your astral body' }] : undefined,
      notes: join(s.astralArms ? '' : 'While the arms are summoned (bonus action, 1 ki, 10 minutes)',
        'Unarmed strike', wis >= Math.max(str, dex) ? 'WIS' : '', `Monk ${die.slice(1)}`, 'Reach 10 ft on your turn',
        `Summoning them: creatures you choose within 10 ft make a DC ${8 + pb + wis} DEX save or take 2${die.slice(1)} force`),
    })
  }

  // Path of the Battlerager (SCAG p.121): a bonus-action attack with the spikes while raging in spiked armor
  const rager = levelIn('barbarian', 'battlerager')
  if (rager && (s.raging || s.all)) {
    const rage = s.raging ? s.rageDamage : 0
    rows.push({
      key: 'feature-armor-spikes', name: 'Armor Spikes', toHit: hit(str),
      damage: `1d4${plus(str + rage)} piercing`, rider,
      notes: join(s.raging ? '' : 'While raging', 'In spiked armor', 'Bonus action, a target within 5 ft',
        'A grapple you start with the Attack action deals 3 piercing when it succeeds',
        rager >= 14 ? 'Spiked Retribution: a creature within 5 ft that hits you with a melee attack takes 3 piercing' : '',
        rage ? `Rage +${rage}` : '', riderNote),
    })
  }
  return rows
}
