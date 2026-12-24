import { describe, it, expect } from 'vitest'
import { featureAttackRows, sneakAttackOn, type FeatureAttackState } from './featureAttacks'
import { computeFullAC, dedicatedWeaponChoices, forgeBlessedIndex, forgeBlessingTargets, isMonkWeapon, magicBonus, martialArtsDie, monkWeaponDamage, resolveWeapon } from './helpers'
import { content, makeChar, equipped } from '../../test/fixtures'

const weapon = (slug: string) => resolveWeapon({ itemSlug: slug, name: slug }, content().items)!
const calm: FeatureAttackState = { raging: false, rageDamage: 2, astralArms: false, bodyArmor: false, rollDice: '' }
const rows = (c: ReturnType<typeof makeChar>, s: Partial<FeatureAttackState> = {}) => featureAttackRows(c, { ...calm, ...s })
const row = (c: ReturnType<typeof makeChar>, name: string, s: Partial<FeatureAttackState> = {}) => rows(c, s).find(r => r.name === name)

describe('Sneak Attack on the attack rows (PHB p.96)', () => {
  const rogue = makeChar([{ classSlug: 'rogue', level: 5 }], { dex: 16 })
  it('goes on a finesse or a ranged weapon, ceil(level / 2) d6', () => {
    expect(sneakAttackOn(rogue, weapon('rapier'))).toBe('3d6')
    expect(sneakAttackOn(rogue, weapon('shortbow'))).toBe('3d6')
    expect(sneakAttackOn(makeChar([{ classSlug: 'rogue', level: 1 }]), weapon('dagger'))).toBe('1d6')
  })
  it('not on other weapons, and only for a rogue', () => {
    expect(sneakAttackOn(rogue, weapon('club'))).toBeUndefined()
    expect(sneakAttackOn(rogue, weapon('handaxe'))).toBeUndefined()   // thrown, but a melee weapon
    expect(sneakAttackOn(makeChar([{ classSlug: 'fighter', level: 5 }]), weapon('rapier'))).toBeUndefined()
  })
})

describe('Soulknife: Psychic Blades (TCoE p.46)', () => {
  const knife = (level: number) => makeChar([{ classSlug: 'rogue', subclassSlug: 'soulknife', level }], { str: 10, dex: 16 })
  it('a 1d6 finesse, thrown blade and a 1d4 bonus-action one, both with Sneak Attack', () => {
    const main = row(knife(3), 'Psychic Blade')!
    expect(main.toHit).toBe('+5')
    expect(main.damage).toBe('1d6 +3 psychic')
    expect(main.sneak).toBe('2d6')
    expect(main.notes).toContain('Thrown 60 ft (no long range)')
    const bonus = row(knife(3), 'Psychic Blade (bonus action)')!
    expect(bonus.damage).toBe('1d4 +3 psychic')
    expect(bonus.sneak).toBe('2d6')
  })
  it('Soul Blades at 9th: Homing Strikes and Psychic Teleportation, with the Psionic Energy die', () => {
    expect(row(knife(3), 'Psychic Blade')!.notes).not.toContain('Homing Strikes')
    expect(row(knife(9), 'Psychic Blade')!.notes).toContain('Homing Strikes: on a miss, roll a Psionic Energy die (d8)')
    expect(row(knife(9), 'Psychic Blade (bonus action)')!.notes).toContain('Psychic Teleportation')
  })
  it('another rogue has none', () => {
    expect(rows(makeChar([{ classSlug: 'rogue', subclassSlug: 'thief', level: 3 }]))).toEqual([])
  })
})

describe('Path of the Beast: Form of the Beast (TCoE p.24)', () => {
  const beast = (level: number) => makeChar([{ classSlug: 'barbarian', subclassSlug: 'beast', level }], { str: 16, con: 14 })
  it('only while raging: bite, claws and tail with STR and Rage', () => {
    expect(rows(beast(3))).toEqual([])
    const raging = rows(beast(3), { raging: true })
    expect(raging.map(r => r.name)).toEqual(['Bite (Form of the Beast)', 'Claws (Form of the Beast)', 'Tail (Form of the Beast)'])
    expect(raging[0].toHit).toBe('+5')
    expect(raging[0].damage).toBe('1d8 +5 piercing')   // STR 3 + Rage 2
    expect(raging[1].damage).toBe('1d6 +5 slashing')
    expect(raging[2].notes).toContain('Reach 10 ft')
    expect(raging[0].sneak).toBeUndefined()
  })
  it('the form taken for the rage is the only one shown', () => {
    expect(rows(beast(3), { raging: true, beastForm: 'claws' }).map(r => r.name)).toEqual(['Claws (Form of the Beast)'])
  })
  it('Bestial Soul makes them magical at 6th; the printed sheet lists them all, saying when', () => {
    expect(row(beast(6), 'Bite (Form of the Beast)', { raging: true })!.notes).toContain('Magical (Bestial Soul)')
    const printed = rows(beast(3), { all: true })
    expect(printed).toHaveLength(3)
    expect(printed[0].damage).toBe('1d8 +3 piercing')
    expect(printed[0].notes).toMatch(/^While raging/)
  })
})

describe('Armorer: the armor model’s weapon (TCoE p.15)', () => {
  const armorer = (model?: string) => makeChar([{ classSlug: 'artificer', subclassSlug: 'armorer', level: 3 }], { str: 10, dex: 12, int: 16 },
    { featuresChosen: model ? [{ key: 'armorer-model', value: [model] }] : [] })
  it('needs the armor on; until a model is chosen both weapons show', () => {
    expect(rows(armorer('guardian'))).toEqual([])
    expect(rows(armorer(), { bodyArmor: true }).map(r => r.name)).toEqual(['Thunder Gauntlets', 'Lightning Launcher'])
  })
  it('Guardian: thunder gauntlets, 1d8 thunder, with INT', () => {
    const r = rows(armorer('guardian'), { bodyArmor: true })
    expect(r.map(x => x.name)).toEqual(['Thunder Gauntlets'])
    expect(r[0].toHit).toBe('+5')
    expect(r[0].damage).toBe('1d8 +3 thunder')
    expect(r[0].notes).toContain('disadvantage on attack rolls against targets other than you')
  })
  it('Infiltrator: the lightning launcher, 1d6 lightning at 90/300 ft and 1d6 more once a turn', () => {
    const r = rows(armorer('infiltrator'), { bodyArmor: true })
    expect(r.map(x => x.name)).toEqual(['Lightning Launcher'])
    expect(r[0].damage).toBe('1d6 +3 lightning')
    expect(r[0].extra).toEqual([{ dice: '1d6', type: 'lightning', when: 'once on each of your turns' }])
    expect(r[0].notes).toContain('Range 90/300 ft')
  })
})

describe('Way of the Astral Self: Arms of the Astral Self (TCoE p.50)', () => {
  const monk = (level: number) => makeChar([{ classSlug: 'monk', subclassSlug: 'astral-self', level }], { str: 10, dex: 14, wis: 16 })
  it('while summoned: unarmed strikes with WIS, the Martial Arts die, force damage, more reach', () => {
    expect(rows(monk(5))).toEqual([])
    const arms = row(monk(5), 'Astral Arms', { astralArms: true })!
    expect(arms.toHit).toBe('+6')
    expect(arms.damage).toBe('1d6 +3 force')
    expect(arms.notes).toContain('Reach 10 ft on your turn')
    expect(arms.notes).toContain('DC 14 DEX save or take 2d6 force')
    expect(arms.extra).toBeUndefined()
  })
  it('Empowered Arms at 11th: the Martial Arts die again, once a turn', () => {
    expect(row(monk(11), 'Astral Arms', { astralArms: true })!.extra).toEqual([{ dice: '1d8', type: 'force', when: 'once on each of your turns, with your astral body' }])
  })
})

describe('Battlerager armor spikes (SCAG p.121)', () => {
  const rager = makeChar([{ classSlug: 'barbarian', subclassSlug: 'battlerager', level: 3 }], { str: 16 })
  it('a bonus-action 1d4 piercing attack while raging, in spiked armor', () => {
    expect(rows(rager)).toEqual([])
    const spikes = row(rager, 'Armor Spikes', { raging: true })!
    expect(spikes.damage).toBe('1d4 +5 piercing')
    expect(spikes.notes).toContain('In spiked armor')
    expect(spikes.notes).toContain('3 piercing')
  })
})

describe('Martial Arts die on monk weapons (PHB p.78)', () => {
  const monk = (level: number) => makeChar([{ classSlug: 'monk', level }], { dex: 16 })
  it('by monk level: d4, d6 at 5th, d8 at 11th, d10 at 17th', () => {
    expect([1, 5, 11, 17].map(martialArtsDie)).toEqual(['1d4', '1d6', '1d8', '1d10'])
  })
  it('replaces a monk weapon’s die when bigger', () => {
    expect(monkWeaponDamage(monk(4), weapon('dagger'))).toEqual({ damage: '1d4', martialArts: false })
    expect(monkWeaponDamage(monk(5), weapon('dagger'))).toEqual({ damage: '1d6', martialArts: true })
    expect(monkWeaponDamage(monk(5), weapon('shortsword')).damage).toBe('1d6')
    expect(monkWeaponDamage(monk(11), weapon('shortsword'))).toEqual({ damage: '1d8', martialArts: true })
    expect(monkWeaponDamage(monk(11), weapon('quarterstaff')).damage).toBe('1d8')
  })
  it('not on other weapons, nor for anyone else', () => {
    expect(monkWeaponDamage(monk(17), weapon('longsword'))).toEqual({ damage: '1d8', martialArts: false })
    expect(monkWeaponDamage(makeChar([{ classSlug: 'fighter', level: 5 }]), weapon('dagger')).damage).toBe('1d4')
  })
})

describe('Dedicated Weapon (TCoE p.48)', () => {
  const monk = (featuresChosen: Array<{ key: string; value: string | string[] }>, level = 2) => makeChar([{ classSlug: 'monk', level }], { dex: 16 }, {
    weaponProficiencies: ['simple', 'martial'], featuresChosen,
    equipment: [equipped('longsword', 'Longsword'), equipped('greatsword', 'Greatsword'), equipped('dagger', 'Dagger'), equipped('net', 'Net'), equipped('shortbow', 'Shortbow')],
  })
  const taken = { key: 'optional-features', value: ['monk:dedicated-weapon'] }
  it('makes the chosen weapon a monk weapon while the feature is taken', () => {
    expect(isMonkWeapon(monk([taken, { key: 'dedicated-weapon', value: 'longsword' }]), weapon('longsword'))).toBe(true)
    expect(isMonkWeapon(monk([{ key: 'dedicated-weapon', value: 'longsword' }]), weapon('longsword'))).toBe(false)
    expect(isMonkWeapon(monk([taken]), weapon('longsword'))).toBe(false)
  })
  it('a dedicated shortbow takes the Martial Arts die too', () => {
    expect(monkWeaponDamage(monk([taken, { key: 'dedicated-weapon', value: 'shortbow' }], 11), weapon('shortbow')).damage).toBe('1d8')
  })
  it('offers carried weapons that are proficient, not heavy or special, and not monk weapons already', () => {
    expect(dedicatedWeaponChoices(monk([taken]), content().items).map(c => c.slug)).toEqual(['longsword', 'shortbow'])
  })
})

describe('Blessing of the Forge (XGtE p.19)', () => {
  const items = content().items
  const cleric = (equipment: ReturnType<typeof equipped>[], blessed?: [number, string]) => makeChar([{ classSlug: 'cleric', subclassSlug: 'forge', level: 1 }], { dex: 10 }, {
    equipment, featuresChosen: blessed ? [{ key: 'forge-blessing', value: [String(blessed[0]), blessed[1]] }] : [],
  })
  it('+1 on the item it is on, never stacking with a bonus of its own', () => {
    expect(magicBonus(equipped('longsword', 'Longsword'), 0, items, { forgeBlessed: true })).toBe(1)
    expect(magicBonus(equipped('longsword', 'Longsword +2'), 0, items, { forgeBlessed: true })).toBe(2)
  })
  it('finds its item by place, or by name when the list moved; only for a Forge cleric', () => {
    expect(forgeBlessedIndex(cleric([equipped('mace', 'Mace'), equipped('chain-mail', 'Chain Mail')], [1, 'Chain Mail']))).toBe(1)
    expect(forgeBlessedIndex(cleric([equipped('chain-mail', 'Chain Mail'), equipped('mace', 'Mace')], [1, 'Chain Mail']))).toBe(0)
    expect(forgeBlessedIndex(cleric([equipped('mace', 'Mace')], [1, 'Chain Mail']))).toBeUndefined()
    const life = makeChar([{ classSlug: 'cleric', subclassSlug: 'life', level: 1 }], {}, { equipment: [equipped('mace', 'Mace')], featuresChosen: [{ key: 'forge-blessing', value: ['0', 'Mace'] }] })
    expect(forgeBlessedIndex(life)).toBeUndefined()
  })
  it('adds 1 to AC on blessed armor or a blessed shield', () => {
    const ac = (c: ReturnType<typeof makeChar>) => computeFullAC(c, 0, items, undefined)
    expect(ac(cleric([equipped('chain-mail', 'Chain Mail'), equipped('shield', 'Shield')])).ac).toBe(16 + 2)
    expect(ac(cleric([equipped('chain-mail', 'Chain Mail'), equipped('shield', 'Shield')], [0, 'Chain Mail'])).ac).toBe(16 + 1 + 2)
    const shielded = ac(cleric([equipped('chain-mail', 'Chain Mail'), equipped('shield', 'Shield')], [1, 'Shield']))
    expect(shielded.ac).toBe(16 + 2 + 1)
    expect(shielded.source).toContain('Blessing of the Forge')
  })
  it('goes only on a nonmagical weapon or armor', () => {
    const c = cleric([equipped('longsword', 'Longsword'), equipped('longsword', 'Longsword +1'), equipped('flame-tongue', 'Flame Tongue'), equipped('rope-hempen-50-feet', 'Rope'), equipped('shield', 'Shield')])
    expect(forgeBlessingTargets(c, items)).toEqual([0, 4])
  })
})
