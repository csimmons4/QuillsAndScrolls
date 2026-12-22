import { describe, it, expect } from 'vitest'
import { computeFullAC, offHandWeapon, spellDurationMinutes, resolveWeapon, weaponAttackBonus, weaponDamageMod, isMonkWeapon, isWeaponProficient, baseWeaponOf, weaponUseOf, spellRole, spellHealing, computeUpcastDamage, spellDamageParts, spellDamageText, parseUpcastScaling } from './helpers'
import { content, makeChar, equipped } from '../../test/fixtures'
import type { Character } from '../../character/model'

const ac = (c: ReturnType<typeof makeChar>) => computeFullAC(c, 0, content().items, undefined).ac
const weapon = (slug: string) => resolveWeapon({ itemSlug: slug, name: slug }, content().items)!

describe('armor class', () => {
  it('is 10 + DEX with nothing on', () => {
    expect(ac(makeChar([{ classSlug: 'wizard', level: 1 }], { dex: 14 }))).toBe(12)
  })
  it('adds full DEX to light armor and caps it at +2 in medium', () => {
    expect(ac(makeChar([{ classSlug: 'rogue', level: 1 }], { dex: 16 }, { equipment: [equipped('leather')] }))).toBe(11 + 3)
    expect(ac(makeChar([{ classSlug: 'fighter', level: 1 }], { dex: 16 }, { equipment: [equipped('half-plate')] }))).toBe(15 + 2)
  })
  it('ignores DEX in heavy armor, and adds a shield and the Defense style', () => {
    const c = makeChar([{ classSlug: 'fighter', level: 1 }], { dex: 14 }, {
      equipment: [equipped('chain-mail'), equipped('shield')],
      featuresChosen: [{ key: 'fighting-style', value: 'defense' }],
    })
    expect(ac(c)).toBe(16 + 2 + 1)
  })
  it('uses the better Unarmored Defense: barbarian adds CON, monk adds WIS', () => {
    expect(ac(makeChar([{ classSlug: 'barbarian', level: 1 }], { dex: 14, con: 16 }))).toBe(10 + 2 + 3)
    expect(ac(makeChar([{ classSlug: 'monk', level: 1 }], { dex: 16, wis: 16 }))).toBe(10 + 3 + 3)
  })
  it('makes Mage Armor 13 + DEX, only without armor', () => {
    const wiz = makeChar([{ classSlug: 'wizard', level: 1 }], { dex: 14 })
    expect(computeFullAC(wiz, 0, content().items, undefined, 0, 2, true).ac).toBe(13 + 2)
    const armored = makeChar([{ classSlug: 'fighter', level: 1 }], { dex: 14 }, { equipment: [equipped('leather')] })
    expect(computeFullAC(armored, 0, content().items, undefined, 0, 2, true).ac).toBe(11 + 2)
  })
  it("loses the monk's Unarmored Defense with a shield, but not the barbarian's", () => {
    expect(ac(makeChar([{ classSlug: 'monk', level: 1 }], { dex: 16, wis: 16 }, { equipment: [equipped('shield')] }))).toBe(10 + 3 + 2)
    expect(ac(makeChar([{ classSlug: 'barbarian', level: 1 }], { dex: 14, con: 16 }, { equipment: [equipped('shield')] }))).toBe(10 + 2 + 3 + 2)
  })
})

describe('weapon attacks', () => {
  it('a Battle Smith attacks with INT using a magic weapon, a Hexblade with CHA using a one-handed one', () => {
    const smith = makeChar([{ classSlug: 'artificer', level: 3, subclassSlug: 'battle-smith' }], { str: 10, int: 16 })
    expect(weaponAttackBonus(smith, weapon('mace'), 2)).toBe(0 + 2)                        // plain mace: STR
    expect(weaponAttackBonus(smith, weapon('mace'), 2, 1)).toBe(3 + 2 + 1)                 // +1 mace: INT
    expect(weaponDamageMod(smith, weapon('flame-tongue'), 0, { magic: true })).toBe(3)    // a magic item without a bonus
    const hex = makeChar([{ classSlug: 'warlock', level: 1, subclassSlug: 'hexblade' }], { str: 10, cha: 16 })
    expect(weaponAttackBonus(hex, weapon('longsword'), 2)).toBe(3 + 2)
    expect(weaponAttackBonus(hex, weapon('greatsword'), 2)).toBe(0 + 2)                   // two-handed: no
    expect(weaponAttackBonus(hex, weapon('longsword'), 0, 0, { proficient: false })).toBe(0) // not proficient: no
  })
  it('uses STR for melee, the better of STR/DEX for finesse, DEX for ranged', () => {
    const c = makeChar([{ classSlug: 'fighter', level: 1 }], { str: 16, dex: 12 })
    expect(weaponAttackBonus(c, weapon('longsword'), 2)).toBe(3 + 2)
    const d = makeChar([{ classSlug: 'rogue', level: 1 }], { str: 10, dex: 16 })
    expect(weaponAttackBonus(d, weapon('rapier'), 2)).toBe(3 + 2)
    expect(weaponDamageMod(d, weapon('rapier'))).toBe(3)
    expect(weaponAttackBonus(d, weapon('shortbow'), 2)).toBe(3 + 2)
  })
  it('adds +2 to ranged attacks with the Archery style', () => {
    const c = makeChar([{ classSlug: 'fighter', level: 1 }], { dex: 16 }, { featuresChosen: [{ key: 'fighting-style', value: 'archery' }] })
    expect(weaponAttackBonus(c, weapon('longbow'), 2)).toBe(3 + 2 + 2)
  })
  it('lets a monk use DEX with monk weapons (Martial Arts), but not with others', () => {
    const monk = makeChar([{ classSlug: 'monk', level: 1 }], { str: 10, dex: 16 })
    expect(isMonkWeapon(monk, weapon('quarterstaff'))).toBe(true)
    expect(isMonkWeapon(monk, weapon('shortsword'))).toBe(true)
    expect(isMonkWeapon(monk, weapon('greatclub'))).toBe(false)  // two-handed
    expect(isMonkWeapon(monk, weapon('longsword'))).toBe(false)  // martial
    expect(weaponAttackBonus(monk, weapon('quarterstaff'), 2)).toBe(3 + 2)
    expect(weaponDamageMod(monk, weapon('quarterstaff'))).toBe(3)
    const fighter = makeChar([{ classSlug: 'fighter', level: 1 }], { str: 10, dex: 16 })
    expect(weaponAttackBonus(fighter, weapon('quarterstaff'), 2)).toBe(0 + 2)
  })
  it('checks weapon proficiency by category and by name', () => {
    const c = makeChar([{ classSlug: 'wizard', level: 1 }], {}, { weaponProficiencies: ['simple', 'Pistol'] })
    expect(isWeaponProficient(c, equipped('dagger'))).toBe(true)
    expect(isWeaponProficient(c, equipped('longsword'))).toBe(false)
  })
  it('counts a magic weapon as the plain weapon it is made from (a bard with Flame Tongue, PHB p.51)', () => {
    const items = content().items
    const bard = makeChar([{ classSlug: 'bard', level: 5 }], {}, { weaponProficiencies: ['simple', 'hand crossbows', 'longswords', 'rapiers', 'shortswords'] })
    expect(baseWeaponOf(equipped('sun-blade'), items)?.slug).toBe('longsword')       // its page says longsword
    expect(baseWeaponOf(equipped('flame-tongue'), items)?.slug).toBe('longsword')    // any sword, with a longsword's stats
    expect(baseWeaponOf(equipped('longsword'), items)).toBeUndefined()
    expect(isWeaponProficient(bard, equipped('flame-tongue', 'Flame Tongue'), items)).toBe(true)
    expect(isWeaponProficient(bard, equipped('sun-blade', 'Sun Blade'), items)).toBe(true)
    expect(isWeaponProficient(bard, equipped('hazirawn', 'Hazirawn'), items)).toBe(false)   // a greatsword
  })
  it('a monk uses DEX with a magic simple weapon (Mace of Disruption is a mace)', () => {
    const items = content().items
    const monk = makeChar([{ classSlug: 'monk', level: 5 }], { str: 10, dex: 18 }, { weaponProficiencies: ['simple', 'shortswords'] })
    const mace = equipped('mace-of-disruption', 'Mace of Disruption', { attuned: true })
    const use = weaponUseOf(monk, mace, items, 0)
    expect(use.base).toBe('mace')
    expect(weaponAttackBonus(monk, resolveWeapon(mace, items)!, 3, 0, use)).toBe(4 + 3)
    expect(isMonkWeapon(monk, resolveWeapon(mace, items)!)).toBe(false)   // by its own name it isn't
  })
})

describe('spell role (the coloured mark on a spell row)', () => {
  const role = (slug: string) => spellRole(content().spells.find(s => s.slug === slug)!)
  it('puts damage first, then healing, control, protection and the rest', () => {
    expect(role('fire-bolt')).toBe('damage')
    expect(role('vampiric-touch')).toBe('damage')       // heals too, but it's an attack
    expect(role('cure-wounds')).toBe('heal')
    expect(role('healing-word')).toBe('heal')
    expect(role('revivify')).toBe('heal')
    expect(role('lesser-restoration')).toBe('heal')
    expect(role('hold-person')).toBe('control')
    expect(role('sleep')).toBe('control')
    expect(role('shield')).toBe('ward')
    expect(role('counterspell')).toBe('ward')
    expect(role('detect-magic')).toBe('utility')
    expect(role('light')).toBe('utility')
    expect(role('wish')).toBe('utility')
  })
  it('reads how much a healing spell heals', () => {
    const heal = (slug: string) => spellHealing(content().spells.find(s => s.slug === slug)!)
    expect(heal('cure-wounds')).toEqual({ dice: '1d8', addMod: true })
    expect(heal('heal')).toEqual({ dice: '70', addMod: false })
    expect(heal('revivify')).toBeNull()
  })
})

describe('two weapons', () => {
  const twf = (equipment: Character['equipment'], feat?: string) => makeChar([{ classSlug: 'fighter', level: 1 }], {}, {
    equipment, featuresChosen: feat ? [{ key: 'feat-manual-1', value: feat }] : [],
  })
  it('gives an off-hand attack with a light melee weapon in each hand', () => {
    const c = twf([equipped('shortsword', 'Shortsword', { slot: 'main' }), equipped('dagger', 'Dagger', { slot: 'off' })])
    expect(offHandWeapon(c, content().items)).toBe(1)
  })
  it('needs both light unless the character has Dual Wielder, and never a two-handed weapon', () => {
    const items = content().items
    const swords = [equipped('longsword', 'Longsword', { slot: 'main' }), equipped('shortsword', 'Shortsword', { slot: 'off' })]
    expect(offHandWeapon(twf(swords), items)).toBeUndefined()
    expect(offHandWeapon(twf(swords, 'dual-wielder'), items)).toBe(1)
    expect(offHandWeapon(twf([equipped('greatsword', 'Greatsword', { slot: 'both' }), equipped('dagger', 'Dagger', { slot: 'off' })], 'dual-wielder'), items)).toBeUndefined()
  })
  it('counts a pair carried as one item', () => {
    expect(offHandWeapon(twf([equipped('scimitar', 'Scimitars', { slot: 'dual' })]), content().items)).toBe(0)
  })
  it('gives Dual Wielder +1 AC only with a melee weapon in each hand', () => {
    const swords = [equipped('longsword', 'Longsword', { slot: 'main' }), equipped('shortsword', 'Shortsword', { slot: 'off' })]
    expect(ac(twf(swords, 'dual-wielder'))).toBe(10 + 1)
    expect(ac(twf([swords[0]], 'dual-wielder'))).toBe(10)
    expect(ac(twf(swords))).toBe(10)
  })
})

describe('spell durations', () => {
  it('reads minutes from a duration', () => {
    expect(spellDurationMinutes('Concentration, up to 1 hour')).toBe(60)
    expect(spellDurationMinutes('Concentration, up to 10 minutes')).toBe(10)
    expect(spellDurationMinutes('Concentration, Up to 8 hours')).toBe(480)
    expect(spellDurationMinutes('Concentration, up to 1 day')).toBe(1440)
    expect(spellDurationMinutes('Concentration, up to 6 rounds')).toBeLessThan(1)
    expect(spellDurationMinutes('Instantaneous')).toBe(Infinity)
  })
})

describe('spell damage as the PHB prints it', () => {
  const dmg = (slug: string) => content().spells.find(s => s.slug === slug)!.damage
  it('keeps a flat amount: Disintegrate 10d6 + 40, Finger of Death 7d8 + 30, three 1d4 + 1 missiles', () => {
    expect(dmg('disintegrate')).toEqual({ dice: '10d6 +40', type: 'force' })
    expect(dmg('finger-of-death')).toEqual({ dice: '7d8 +30', type: 'necrotic' })
    expect(dmg('magic-missile')).toEqual({ dice: '3× (1d4 +1)', type: 'force' })
  })
  it('upcasting adds dice and keeps the flat amount (Disintegrate at 8th: 16d6 + 40)', () => {
    expect(computeUpcastDamage('10d6 +40', '3d6', 2)).toBe('16d6 +40')
    expect(computeUpcastDamage('8d6', '1d6', 1)).toBe('9d6')
  })
})

describe('spells that deal more than one kind of damage', () => {
  const spell = (slug: string) => content().spells.find(s => s.slug === slug)!
  it('Flame Strike is 4d6 fire and 4d6 radiant, Ice Storm 2d8 bludgeoning and 4d6 cold (PHB)', () => {
    expect(spellDamageText(spellDamageParts(spell('flame-strike'), 9, 3))).toBe('4d6 fire + 4d6 radiant')
    expect(spellDamageText(spellDamageParts(spell('ice-storm'), 7, 3))).toBe('2d8 bludgeoning + 4d6 cold')
    expect(spellDamageText(spellDamageParts(spell('meteor-swarm'), 17, 5))).toBe('20d6 fire + 20d6 bludgeoning')
  })
  it('Green-Flame Blade: the modifier to a second creature, then 1d8s on both from 5th level (SCAG p.143)', () => {
    const gfb = spell('green-flame-blade')
    expect(spellDamageParts(gfb, 1, 3)).toEqual([{ dice: '3', type: 'fire', note: 'a second creature within 5 ft of it' }])
    expect(spellDamageText(spellDamageParts(gfb, 5, 3))).toBe('1d8 fire + 1d8 +3 fire')
    expect(spellDamageText(spellDamageParts(gfb, 17, 4))).toBe('3d8 fire + 3d8 +4 fire')
    expect(spellDamageText(spellDamageParts(gfb, 1, -1))).toBe('0 fire')
  })
  it('a higher slot raises the part its text names: Ice Knife’s cold, Ice Storm’s bludgeoning', () => {
    expect(parseUpcastScaling(spell('ice-knife').higherLevels!)).toEqual({ dice: '1d6', type: 'cold' })
    expect(parseUpcastScaling(spell('ice-storm').higherLevels!)).toEqual({ dice: '1d8', type: 'bludgeoning' })
  })
})
