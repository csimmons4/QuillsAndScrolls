import { describe, it, expect } from 'vitest'
import { content, equipped, makeChar } from '../test/fixtures'
import { sumItemBonuses, withItemWeapons } from '../character/itemBonuses'
import { attunementSlots } from '../character/derive'
import type { Character } from '../character/model'
import { mergeItems } from './merge'
import { baseArmorChoices, baseWeaponChoices, computeFullAC, magicBonus, resolveArmor, resolveWeapon, weaponDamageMod, weaponExtraDamage, weaponMagicOf, weaponUseOf } from '../routes/sheet/helpers'

const data = content()
const item = (slug: string) => data.items.find(i => i.slug === slug)!

describe('magic items as the books have them', () => {
  it('every item has a name, a type and a rarity, and no index page is listed as an item', () => {
    const types = new Set(['Wondrous Item', 'Weapon', 'Armor', 'Ring', 'Potion', 'Rod', 'Staff', 'Wand', 'Scroll'])
    for (const i of data.items) {
      expect(i.name, i.slug).toBeTruthy()
      expect(types, `${i.slug}: ${i.type}`).toContain(i.type)
    }
    expect(data.items.some(i => /^(Magic Items|Homebrew Items|Wondrous Items)/i.test(i.name))).toBe(false)
    // Every item from a page has a rarity; the plain weapons and armor (PHB, the DMG's firearms) have none
    for (const i of data.items.filter(i => i.source.url)) expect(i.rarity, i.slug).toBeTruthy()
  })

  it('type, rarity and attunement come from the line under the source (DMG p.170)', () => {
    expect(item('flame-tongue')).toMatchObject({ type: 'Weapon', typeDetail: 'any sword', rarity: 'Rare', attunement: true })
    expect(item('armor-of-gleaming')).toMatchObject({ type: 'Armor', rarity: 'Common', attunement: false })
    expect(item('weapon-1-2-3').rarity).toBe('Varies')
    expect(item('ruidium-shield')).toMatchObject({ type: 'Armor', typeDetail: 'shield', rarity: 'Very Rare' })
    expect(item('robe-of-the-archmagi').attunementNote).toMatch(/sorcerer, warlock, or wizard/)
    // Giant's Bane needs attunement, the +1 doesn't
    expect(item('hammer-of-thunderbolts').attunement).toBe(false)
  })

  it('only rings count as rings (worn rings work without being equipped)', () => {
    for (const slug of ['boots-of-striding-and-springing', 'gloves-of-missile-snaring', 'earring-of-message', 'dawnbringer', 'staff-of-withering']) {
      expect(item(slug).type, slug).not.toBe('Ring')
    }
    expect(item('ring-of-protection').type).toBe('Ring')
  })

  it('descriptions keep their paragraphs and tables, and are never cut off', () => {
    expect(item('potion-of-resistance').description).toMatch(/\n1 · Acid\n2 · Cold\n/)
    expect(item('bag-of-holding').description.split('\n\n').length).toBeGreaterThan(2)
    expect(item('staff-of-the-magi').description).toMatch(/\n21 to 30 ft. away · 4 x the number of charges in the staff$/)
    for (const slug of ['deck-of-many-things', 'wand-of-wonder', 'moonblade']) {
      expect(item(slug).description, slug).toMatch(/[.!?)]$/)
    }
  })

  it('plain weapons and armor are named (PHB p.145–149)', () => {
    expect(item('longsword')).toMatchObject({ name: 'Longsword', type: 'Weapon', rarity: '' })
    expect(item('half-plate')).toMatchObject({ name: 'Half Plate', type: 'Armor' })
    expect(item('shield')).toMatchObject({ name: 'Shield', type: 'Armor', typeDetail: 'shield' })
  })

  it('a +1/+2/+3 item reads its base item’s page', () => {
    expect(item('wand-of-the-war-mage-2')).toMatchObject({ type: 'Wand', rarity: 'Rare' })
    expect(item('wand-of-the-war-mage-2').description).toBe(item('wand-of-the-war-mage').description)
    expect(item('wand-of-the-war-mage-2').attunementNote).toBe('by a spellcaster')
  })

  it('a magic weapon or armor of one kind has that kind’s stats (DMG p.216: Blackrazor is a greatsword)', () => {
    expect(item('blackrazor').weaponStats).toMatchObject({ damage: '2d6', damageType: 'slashing', twoHanded: true, label: 'Blackrazor' })
    expect(item('hammer-of-thunderbolts').weaponStats).toMatchObject({ damage: '2d6', damageType: 'bludgeoning', twoHanded: true })
    expect(item('sword-of-zariel').weaponStats).toMatchObject({ damage: '1d8', versatile: '1d10' })
    expect(item('armor-of-invulnerability').armorStats).toMatchObject({ acBase: 18, type: 'heavy', stealthDisadvantage: true })
    expect(item('dwarven-plate')).toMatchObject({ armorStats: { acBase: 18, stealthDisadvantage: true }, armorBonus: 2 })
    expect(item('sentinel-shield').armorStats).toMatchObject({ acBase: 2, type: 'shield' })
    // "Any sword" can't be told apart, so it keeps whatever the overlay gives
    expect(item('mithral-armor').armorStats).toBeUndefined()
  })

  it('bows and crossbows take two hands, the hand crossbow one (PHB p.149)', () => {
    for (const slug of ['shortbow', 'longbow', 'crossbow-light', 'crossbow-heavy']) expect(item(slug).weaponStats?.twoHanded, slug).toBe(true)
    expect(item('crossbow-hand').weaponStats?.twoHanded).toBeFalsy()
  })
})

describe('weapon properties and extra damage', () => {
  it('heavy weapons are marked (PHB p.147), and magic ones made from them too', () => {
    for (const slug of ['glaive', 'greataxe', 'greatsword', 'halberd', 'maul', 'pike', 'crossbow-heavy', 'longbow', 'blackrazor', 'oathbow']) {
      expect(item(slug).weaponStats?.heavy, slug).toBe(true)
    }
    for (const slug of ['greatclub', 'shortbow', 'crossbow-light', 'longsword', 'lance']) expect(item(slug).weaponStats?.heavy, slug).toBeFalsy()
  })

  it('a magic weapon’s extra damage comes from its page, and only works attuned when it needs attunement', () => {
    for (const i of data.items.filter(i => i.extraDamage)) expect(i.type, i.slug).toBe('Weapon')
    const longsword = item('longsword').weaponStats!
    expect(weaponExtraDamage(equipped('flame-tongue', 'Flame Tongue'), data.items, longsword)).toBeUndefined()
    expect(weaponExtraDamage(equipped('flame-tongue', 'Flame Tongue', { attuned: true }), data.items, longsword))
      .toEqual([{ dice: '2d6', type: 'fire', when: 'while ablaze' }])
    // No attunement, and the extra damage is the weapon's own type
    expect(weaponExtraDamage(equipped('dragon-slayer', 'Dragon Slayer'), data.items, longsword))
      .toEqual([{ dice: '3d6', type: 'slashing', when: 'vs dragons' }])
    expect(item('holy-avenger').extraDamage).toEqual([{ dice: '2d10', type: 'radiant', when: 'vs fiends and undead' }])
    expect(item('sun-blade').extraDamage).toEqual([{ dice: '1d8', type: 'radiant', when: 'vs undead' }])
    expect(weaponExtraDamage(equipped('longsword', 'Longsword'), data.items, longsword)).toBeUndefined()
  })
})

describe('magic weapons: their own bonus, states and the weapon they are', () => {
  it('a weapon’s bonus comes from its page, unless it only applies sometimes', () => {
    expect(['holy-avenger', 'sun-blade', 'dragon-slayer', 'giant-slayer', 'defender'].map(s => item(s).weaponBonus)).toEqual([3, 2, 1, 1, 3])
    expect(item('flame-tongue').weaponBonus).toBeUndefined()
    expect(item('bloodrage-greataxe').weaponBonus).toBeUndefined()   // only at half your hit points or fewer
    // Only while attuned, when it needs attunement (DMG p.136)
    expect(magicBonus(equipped('holy-avenger', 'Holy Avenger', { attuned: true }), 0, data.items)).toBe(3)
    expect(magicBonus(equipped('holy-avenger', 'Holy Avenger'), 0, data.items)).toBe(0)
    expect(magicBonus(equipped('dragon-slayer', 'Dragon Slayer'), 0, data.items)).toBe(1)
    expect(magicBonus(equipped('longsword', 'Longsword +2'), 0, data.items)).toBe(2)
  })

  it('a growing weapon uses the state set on it (EGtW vestiges, Fizban’s Dragon’s Wrath), the first until then', () => {
    const wake = (state?: string) => weaponMagicOf(equipped('ruins-wake', "Ruin's Wake", { attuned: true, state }), data.items)
    expect(wake()).toEqual({ bonus: 1, extra: [{ dice: '1d8', type: 'piercing' }] })
    expect(wake('awakened')).toEqual({ bonus: 2, extra: [{ dice: '2d8', type: 'piercing' }] })
    expect(wake('exalted').bonus).toBe(3)
    const wrath = weaponMagicOf(equipped('dragons-wrath-weapon', "Dragon's Wrath Weapon", { attuned: true, state: 'wakened' }), data.items)
    expect(wrath.bonus).toBe(2)
    expect(wrath.extra[0]).toEqual({ dice: '2d6', type: "of the dragon's breath" })
    expect(weaponMagicOf(equipped('rakdos-riteknife', 'Rakdos Riteknife', { attuned: true, state: '3' }), data.items))
      .toEqual({ bonus: 1, extra: [{ dice: '3d4', type: 'necrotic' }] })
  })

  it('Hazirawn works unattuned (+1, 1d6 necrotic) and more attuned (+2, 2d6)', () => {
    expect(weaponMagicOf(equipped('hazirawn', 'Hazirawn'), data.items)).toEqual({ bonus: 1, extra: [{ dice: '1d6', type: 'necrotic' }] })
    expect(weaponMagicOf(equipped('hazirawn', 'Hazirawn', { attuned: true }), data.items)).toEqual({ bonus: 2, extra: [{ dice: '2d6', type: 'necrotic' }] })
  })

  it('a weapon of no one kind offers the plain weapons it can be, and takes the stats of the one picked', () => {
    const names = (slug: string) => baseWeaponChoices(item(slug), data.items).map(i => i.slug)
    expect(names('flame-tongue')).toEqual(['greatsword', 'longsword', 'rapier', 'scimitar', 'shortsword'])
    expect(names('vorpal-sword')).toEqual(['greatsword', 'longsword', 'scimitar'])      // any sword that deals slashing damage
    expect(names('giant-slayer')).toEqual(['battleaxe', 'greataxe', 'handaxe', 'greatsword', 'longsword', 'rapier', 'scimitar', 'shortsword'].sort((a, b) => item(a).name.localeCompare(item(b).name)))
    expect(names('dragonlance')).toEqual(['lance', 'pike'])
    expect(names('vicious-weapon').length).toBeGreaterThan(30)                          // any weapon
    expect(names('sun-blade')).toEqual([])                                               // its page says longsword
    expect(names('arrow-of-slaying')).toEqual([])
    expect(resolveWeapon(equipped('dragon-slayer', 'Dragon Slayer'), data.items)).toBeUndefined()
    expect(resolveWeapon(equipped('dragon-slayer', 'Dragon Slayer', { baseWeapon: 'greatsword' }), data.items)).toMatchObject({ damage: '2d6', heavy: true })
    expect(resolveWeapon(equipped('flame-tongue', 'Flame Tongue', { baseWeapon: 'scimitar' }), data.items)).toMatchObject({ damage: '1d6', finesse: true, light: true })
  })
})

describe('magic armor of no one kind, firearms, and weapons whose bonus depends on something', () => {
  it('a magic armor of no one kind offers the plain armors it can be, by AC', () => {
    const names = (slug: string) => baseArmorChoices(item(slug), data.items).map(i => i.slug)
    // Mithral's page says "medium or heavy"; Adamantine's "medium or heavy, but not hide"
    expect(names('mithral-armor')).toEqual(['hide', 'chain-shirt', 'breastplate', 'ring-mail', 'scale-mail', 'half-plate', 'chain-mail', 'splint', 'plate'])
    expect(names('adamantine-armor')).toEqual(['chain-shirt', 'breastplate', 'ring-mail', 'scale-mail', 'half-plate', 'chain-mail', 'splint', 'plate'])
    expect(names('armor-of-resistance')).toContain('padded')
    expect(names('molten-bronze-skin')).toEqual(['breastplate', 'half-plate', 'plate'])
    expect(names('dwarven-plate')).toEqual([])          // its page says plate
    expect(names('sentinel-shield')).toEqual([])
    // Mithral drops the kind's Stealth disadvantage and Strength requirement (DMG p.182)
    expect(resolveArmor(equipped('mithral-armor', 'Mithral Armor', { baseArmor: 'chain-mail' }), data.items))
      .toMatchObject({ acBase: 16, type: 'heavy', stealthDisadvantage: false, minStrength: undefined })
    expect(resolveArmor(equipped('adamantine-armor', 'Adamantine Armor', { baseArmor: 'chain-mail' }), data.items))
      .toMatchObject({ acBase: 16, stealthDisadvantage: true, minStrength: 13 })
    expect(resolveArmor(equipped('mithral-armor', 'Mithral Armor'), data.items)).toBeUndefined()
  })

  it('the DMG’s pistol and musket are weapons, and magic firearms deal what their pages say', () => {
    expect(item('pistol').weaponStats).toMatchObject({ damage: '1d10', damageType: 'piercing', ranged: true })
    expect(item('musket').weaponStats).toMatchObject({ damage: '1d12', twoHanded: true })
    expect(item('pistol').source.site).toBe("Dungeon Master's Guide")
    expect(item('thunderbuss').weaponStats).toMatchObject({ damage: '1d10', damageType: 'thunder' })
    expect(item('lucent-destroyer').weaponStats).toMatchObject({ damage: '1d12', damageType: 'radiant' })
    expect(item('thunderbuss').weaponBonus).toBe(1)
  })

  it('Duskcrusher’s radiant head, Hammer of Runic Focus’s circle and Bloodrage Greataxe at half hit points', () => {
    const dusk = (state?: string) => equipped('duskcrusher', 'Duskcrusher', { attuned: true, state })
    expect(resolveWeapon(dusk(), data.items)?.damageType).toBe('bludgeoning')
    expect(resolveWeapon(dusk('on'), data.items)?.damageType).toBe('radiant')
    expect(weaponMagicOf(dusk('on'), data.items)).toMatchObject({ bonus: 2, extra: [{ dice: '1d8', type: 'radiant', when: 'vs undead' }] })
    expect(magicBonus(equipped('hammer-of-runic-focus', 'Hammer of Runic Focus', { attuned: true, state: 'inside' }), 0, data.items)).toBe(3)
    const axe = equipped('bloodrage-greataxe', 'Bloodrage Greataxe')
    expect(magicBonus(axe, 0, data.items)).toBe(0)
    expect(magicBonus(axe, 0, data.items, { hp: 20, maxHp: 40 })).toBe(2)
    expect(magicBonus(axe, 0, data.items, { hp: 21, maxHp: 40 })).toBe(0)
  })
})

describe('weapon range, reach and the rest of the PHB weapon table', () => {
  it('every plain weapon has its properties (PHB p.149), and the DMG’s firearms theirs (p.268)', () => {
    expect(item('longbow').weaponStats).toMatchObject({ ammunition: true, range: '150/600' })
    expect(item('dagger').weaponStats).toMatchObject({ thrown: true, range: '20/60' })
    expect(item('javelin').weaponStats).toMatchObject({ thrown: true, range: '30/120' })
    expect(['glaive', 'halberd', 'lance', 'pike', 'whip'].every(s => item(s).weaponStats?.reach)).toBe(true)
    expect(item('crossbow-hand').weaponStats).toMatchObject({ light: true, loading: true, range: '30/120' })
    expect(item('blowgun').weaponStats).toMatchObject({ damage: '1', loading: true, range: '25/100' })
    expect(item('revolver').weaponStats).toMatchObject({ damage: '2d8', reload: 6, range: '40/120' })
    expect(item('rifle-automatic').weaponStats).toMatchObject({ damage: '2d8', burstFire: true, reload: 30, twoHanded: true })
    expect(item('antimatter-rifle').weaponStats).toMatchObject({ damage: '6d8', damageType: 'necrotic', range: '120/360' })
  })

  it('a magic weapon has its kind’s range and reach', () => {
    expect(item('oathbow').weaponStats).toMatchObject({ range: '150/600', ammunition: true })          // a longbow
    expect(item('javelin-of-lightning').weaponStats).toMatchObject({ thrown: true, range: '30/120' })
    expect(item('dagger-of-venom').weaponStats).toMatchObject({ thrown: true, range: '20/60' })
    expect(item('blackrazor').weaponStats?.range).toBeUndefined()
    // Thunderbuss needs no ammunition and doesn't have loading
    expect(item('thunderbuss').weaponStats).toMatchObject({ range: '30/90' })
    expect(item('thunderbuss').weaponStats?.loading).toBeUndefined()
    // Thrown though their warhammer isn't (DMG p.167, WDH): 20/60, back to the hand
    expect(item('dwarven-thrower').weaponStats).toMatchObject({ damage: '1d8', thrown: true, range: '20/60' })
    expect(item('whelm').weaponStats).toMatchObject({ thrown: true, range: '20/60' })
    expect(item('storm-boomerang').weaponStats).toMatchObject({ damage: '1d4', ranged: true, range: '60/120' })
  })

  it('Grovelthrash’s exalted 2d6 only below half your hit points; a moonblade’s runes', () => {
    const grovel = equipped('grovelthrash', 'Grovelthrash', { attuned: true, state: 'exalted' })
    expect(weaponMagicOf(grovel, data.items, { hp: 30, maxHp: 40 }).extra).toHaveLength(1)
    expect(weaponMagicOf(grovel, data.items, { hp: 19, maxHp: 40 }).extra).toHaveLength(2)
    const blade = equipped('moonblade', 'Moonblade', { attuned: true, state: '2', properties: ['finesse', 'slashing', 'crit'] })
    expect(magicBonus(blade, 0, data.items)).toBe(2)
    expect(resolveWeapon(blade, data.items)).toMatchObject({ damage: '1d8', finesse: true })
    expect(weaponMagicOf(blade, data.items)).toMatchObject({ extra: [{ dice: '1d6', type: 'slashing' }], note: 'Critical hit on 19 or 20' })
    expect(resolveWeapon({ ...blade, attuned: false }, data.items)?.finesse).toBeFalsy()   // a plain longsword unattuned
  })
})

describe('armor, staffs and robes as the DMG has them', () => {
  const acOf = (equipment: Character['equipment'], cls = 'fighter', scores = { dex: 14 }) =>
    computeFullAC(makeChar([{ classSlug: cls, level: 1 }], scores, { equipment }), 0, data.items, undefined).ac
  it('magic armor adds the bonus to AC its page gives, while attuned when it needs it', () => {
    expect(item('elven-chain').armorBonus).toBe(1)
    expect(acOf([equipped('elven-chain', 'Elven Chain')])).toBe(13 + 2 + 1)           // chain shirt (DMG p.168)
    expect(acOf([equipped('efreeti-chain', 'Efreeti Chain', { attuned: true })])).toBe(16 + 3)   // chain mail (DMG p.167)
    expect(acOf([equipped('efreeti-chain', 'Efreeti Chain')])).toBe(16)                // not attuned: plain chain mail
    expect(acOf([equipped('dragon-scale-mail', 'Dragon Scale Mail', { attuned: true })])).toBe(14 + 2 + 1)
    expect(acOf([equipped('dwarven-plate', 'Dwarven Plate')])).toBe(20)               // plate +2 (DMG p.167)
    expect(acOf([equipped('demon-armor', 'Demon Armor', { attuned: true })])).toBe(19)
    expect(acOf([equipped('glamoured-studded-leather', 'Glamoured Studded Leather')])).toBe(13 + 2)
    expect(acOf([equipped('shield-of-the-tortoise', 'Shield of the Tortoise', { attuned: true })])).toBe(12 + 2 + 1)
    // Arrow-Catching Shield's +2 is only against ranged attacks
    expect(item('arrow-catching-shield').armorBonus).toBeUndefined()
  })
  it('a staff wielded as a magic quarterstaff fights as one, with its bonus (DMG p.140)', () => {
    expect(item('staff-of-the-woodlands').weaponStats).toMatchObject({ damage: '1d6', versatile: '1d8' })
    expect(item('staff-of-thunder-and-lightning').weaponStats?.damage).toBe('1d6')
    expect(magicBonus(equipped('staff-of-power', 'Staff of Power', { attuned: true }), 0, data.items)).toBe(2)
    expect(magicBonus(equipped('staff-of-striking', 'Staff of Striking', { attuned: true }), 0, data.items)).toBe(3)
    expect(magicBonus(equipped('staff-of-the-woodlands', 'Staff of the Woodlands', { attuned: true }), 0, data.items)).toBe(2)
    expect(magicBonus(equipped('rod-of-lordly-might', 'Rod of Lordly Might', { attuned: true }), 0, data.items)).toBe(3)
    expect(magicBonus(equipped('staff-of-power', 'Staff of Power'), 0, data.items)).toBe(0)   // needs attunement
  })
  it('Staff of Power: +2 to AC, saves and spell attacks, not the DC; the Magi and the Woodlands +2 to spell attacks', () => {
    const power = sumItemBonuses([equipped('staff-of-power', 'Staff of Power', { attuned: true })], data.items)
    expect(power).toMatchObject({ acBonus: 2, savingThrowBonus: 2, spellAttackBonus: 2, spellDCBonus: 0 })
    expect(sumItemBonuses([equipped('staff-of-the-magi', 'Staff of the Magi', { attuned: true })], data.items)).toMatchObject({ spellAttackBonus: 2, spellDCBonus: 0 })
    expect(sumItemBonuses([equipped('staff-of-the-woodlands', 'Staff of the Woodlands', { attuned: true })], data.items).spellAttackBonus).toBe(2)
  })
  it('Robe of the Archmagi isn’t armor: 15 + DEX without armor, +2 to spell DC and attacks (DMG p.194)', () => {
    expect(item('robe-of-the-archmagi').armorStats).toBeUndefined()
    const robe = equipped('robe-of-the-archmagi', 'Robe of the Archmagi', { attuned: true })
    expect(acOf([robe], 'wizard')).toBe(15 + 2)
    expect(acOf([{ ...robe, attuned: false }], 'wizard')).toBe(10 + 2)
    expect(sumItemBonuses([robe], data.items)).toMatchObject({ spellDCBonus: 2, spellAttackBonus: 2 })
  })
  it('Bracers of Archery: proficiency with longbows and shortbows, and +2 to their damage, while worn and attuned (DMG p.152)', () => {
    const bow = equipped('longbow', 'Longbow')
    const archer = (bracers: Partial<Character['equipment'][number]>) => withItemWeapons(makeChar([{ classSlug: 'wizard', level: 1 }], { dex: 14 }, {
      equipment: [bow, equipped('bracers-of-archery', 'Bracers of Archery', bracers)],
    }), data.items)
    const ws = item('longbow').weaponStats!
    const on = archer({ attuned: true })
    const use = weaponUseOf(on, bow, data.items, 0)
    expect(use).toMatchObject({ proficient: true, damageBonus: 2 })
    expect(weaponDamageMod(on, ws, 0, use)).toBe(2 + 2)
    expect(weaponUseOf(on, equipped('oathbow', 'Oathbow', { attuned: true }), data.items, 3).damageBonus).toBe(2)   // a magic longbow
    expect(weaponUseOf(on, equipped('crossbow-light', 'Light Crossbow'), data.items, 0).damageBonus).toBeUndefined()
    const off = archer({ attuned: false })
    expect(weaponUseOf(off, bow, data.items, 0)).toMatchObject({ proficient: false })
    expect(weaponUseOf(off, bow, data.items, 0).damageBonus).toBeUndefined()
  })
  it('Smoldering Armor is any armor, which its card asks for (XGtE p.139)', () => {
    expect(baseArmorChoices(item('smoldering-armor'), data.items).map(a => a.slug)).toContain('plate')
  })
  it('an artificer attunes to 4 items at 10th level, 5 at 14th and 6 at 18th (TCoE p.14)', () => {
    expect([1, 9, 10, 14, 18].map(l => attunementSlots(makeChar([{ classSlug: 'artificer', level: l }])))).toEqual([3, 3, 4, 5, 6])
    expect(attunementSlots(makeChar([{ classSlug: 'wizard', level: 20 }]))).toBe(3)
  })
})

describe('homebrew items', () => {
  it('a weapon the editor saved with `damageDie` still loads, with its damage', () => {
    const [gun] = mergeItems([], [{ slug: 'old-gun', name: 'Old Gun', type: 'Weapon', rarity: 'Common', weaponStats: { damageDie: '1d10', damageType: 'piercing', ranged: true } }])
    expect(gun.weaponStats).toMatchObject({ damage: '1d10', damageType: 'piercing', ranged: true, label: 'Old Gun' })
  })
})
