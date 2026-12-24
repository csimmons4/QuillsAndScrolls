import type { Character } from './model'

/** A class feature that changes you for a while once you start it, spending a use or points: Starry
 *  Form, Umbral Form, Revelation in Flesh, Steps of Night… Started from the Stats tab's Status card and
 *  on for the session only (sessionStorage `qs:forms:<id>`); a short or long rest ends it. What it does
 *  while on is worked out in classDefenses (state.forms), each effect naming its feature. */
export interface ClassFormDef {
  key: string
  name: string
  classSlug: string
  subclassSlug: string
  level: number
  /** The resource starting it spends, and how much: per benefit picked with `perOption` */
  cost: { resource: string; amount: number; perOption?: boolean }
  /** How long it lasts, in minutes */
  minutes: number
  /** A constellation to choose (`one`), or benefits to pick (`many`, each costing `cost.amount`) */
  options?: { key: string; name: string; description: string }[]
  pick?: 'one' | 'many'
  /** From this class level the option can be changed while it's on (Twinkling Constellations) */
  changeFrom?: number
  /** It takes a Wild Shape use in place of a beast form: not while in one, and taking one ends it */
  notInBeastForm?: boolean
  /** It ends if you're incapacitated */
  endsIncapacitated?: boolean
  /** Temporary hit points it gives when it starts, from the class level; it ends when they are gone (Symbiotic Entity) */
  tempHp?: (classLevel: number) => number
  /** The features whose effects it turns on, as classDefenses names them (its summary line) */
  sources: string[]
}

export const CLASS_FORMS: ClassFormDef[] = [
  // Circle of Stars (TCoE p.38): a Wild Shape use, 10 minutes, one constellation
  { key: 'starry-form', name: 'Starry Form', classSlug: 'druid', subclassSlug: 'stars', level: 2, cost: { resource: 'wild-shape', amount: 1 }, minutes: 10,
    pick: 'one', changeFrom: 10, notInBeastForm: true, endsIncapacitated: true, sources: ['Starry Form', 'Twinkling Constellations', 'Full of Stars'], options: [
      { key: 'archer', name: 'Archer', description: 'When you take the form, and as a bonus action on your later turns, a ranged spell attack at a creature within 60 feet: radiant damage equal to 1d8 + your Wisdom modifier.' },
      { key: 'chalice', name: 'Chalice', description: 'Whenever you cast a spell using a spell slot that restores hit points to a creature, you or another creature within 30 feet of you can regain hit points equal to 1d8 + your Wisdom modifier.' },
      { key: 'dragon', name: 'Dragon', description: 'When you make an Intelligence or a Wisdom check or a Constitution saving throw to maintain concentration on a spell, you can treat a roll of 9 or lower on the d20 as a 10.' },
    ] },
  // Circle of Spores (TCoE p.36): a Wild Shape use, 10 minutes, 4 temporary hit points per druid level
  { key: 'symbiotic-entity', name: 'Symbiotic Entity', classSlug: 'druid', subclassSlug: 'spores', level: 2, cost: { resource: 'wild-shape', amount: 1 }, minutes: 10,
    notInBeastForm: true, tempHp: lvl => 4 * lvl, sources: ['Symbiotic Entity'] },
  // Shadow Magic (XGtE p.51): 6 sorcery points, 1 minute
  { key: 'umbral-form', name: 'Umbral Form', classSlug: 'sorcerer', subclassSlug: 'shadow', level: 18, cost: { resource: 'sorcery-points', amount: 6 }, minutes: 1,
    endsIncapacitated: true, sources: ['Umbral Form'] },
  // Aberrant Mind (TCoE p.67): a sorcery point per benefit, 10 minutes
  { key: 'revelation-in-flesh', name: 'Revelation in Flesh', classSlug: 'sorcerer', subclassSlug: 'aberrant-mind', level: 14, cost: { resource: 'sorcery-points', amount: 1, perOption: true }, minutes: 10,
    pick: 'many', sources: ['Revelation in Flesh'], options: [
      { key: 'sight', name: 'See the invisible', description: 'You can see any invisible creature within 60 feet of you, provided it isn’t behind total cover.' },
      { key: 'fly', name: 'Fly', description: 'You gain a flying speed equal to your walking speed, and you can hover.' },
      { key: 'swim', name: 'Swim', description: 'You gain a swimming speed equal to twice your walking speed, and you can breathe underwater.' },
      { key: 'squeeze', name: 'Slimy and pliable', description: 'You can move through any space as narrow as 1 inch without squeezing, and you can spend 5 feet of movement to escape from nonmagical restraints or being grappled.' },
    ] },
  // Twilight Domain (TCoE p.34): the proficiency bonus a long rest, 1 minute
  { key: 'steps-of-night', name: 'Steps of Night', classSlug: 'cleric', subclassSlug: 'twilight', level: 6, cost: { resource: 'steps-of-night', amount: 1 }, minutes: 1, sources: ['Steps of Night'] },
  // Swarmkeeper (TCoE p.60): the proficiency bonus a long rest, 1 minute
  { key: 'writhing-tide', name: 'Writhing Tide', classSlug: 'ranger', subclassSlug: 'swarmkeeper', level: 7, cost: { resource: 'writhing-tide', amount: 1 }, minutes: 1, sources: ['Writhing Tide'] },
  // Rune Knight (TCoE p.45): the proficiency bonus a long rest, 1 minute
  { key: 'giants-might', name: "Giant's Might", classSlug: 'fighter', subclassSlug: 'rune-knight', level: 3, cost: { resource: 'giants-might', amount: 1 }, minutes: 1, sources: ["Giant's Might"] },
  // Phantom (TCoE p.62): once a long rest (or by destroying a soul trinket), 10 minutes
  { key: 'ghost-walk', name: 'Ghost Walk', classSlug: 'rogue', subclassSlug: 'phantom', level: 13, cost: { resource: 'ghost-walk', amount: 1 }, minutes: 10, sources: ['Ghost Walk'] },
  // Hexblade (XGtE p.55): a short rest, 1 minute on one creature
  { key: 'hexblades-curse', name: "Hexblade's Curse", classSlug: 'warlock', subclassSlug: 'hexblade', level: 1, cost: { resource: 'hexblades-curse', amount: 1 }, minutes: 1, endsIncapacitated: true, sources: ["Hexblade's Curse"] },
  // Oath of Vengeance (PHB p.88), 1 hour, and Oath of Conquest (XGtE p.38), 1 minute: once a long rest
  { key: 'avenging-angel', name: 'Avenging Angel', classSlug: 'paladin', subclassSlug: 'vengeance', level: 20, cost: { resource: 'avenging-angel', amount: 1 }, minutes: 60, sources: ['Avenging Angel'] },
  { key: 'invincible-conqueror', name: 'Invincible Conqueror', classSlug: 'paladin', subclassSlug: 'conquest', level: 20, cost: { resource: 'invincible-conqueror', amount: 1 }, minutes: 1, sources: ['Invincible Conqueror'] },
]

/** Class forms on now, by key: the options chosen ([] for a form without any) */
export type ClassForms = Partial<Record<string, string[]>>

/** The class forms the character has, with the class level they come from */
export function classFormsOf(char: Pick<Character, 'classes'>): Array<{ def: ClassFormDef; classLevel: number }> {
  return CLASS_FORMS.flatMap(def => {
    const cc = char.classes.find(c => c.classSlug === def.classSlug && c.subclassSlug === def.subclassSlug)
    return cc && cc.level >= def.level ? [{ def, classLevel: cc.level }] : []
  })
}

/** What starting a form costs with these options: per benefit for Revelation in Flesh */
export const formCost = (def: ClassFormDef, options: string[]) => def.cost.perOption ? def.cost.amount * options.length : def.cost.amount
