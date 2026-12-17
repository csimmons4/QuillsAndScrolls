import { describe, it, expect } from 'vitest'
import { content, equipped } from '../test/fixtures'
import { baseWeaponChoices, magicBonus, resolveWeapon, weaponExtraDamage, weaponMagicOf } from '../routes/sheet/helpers'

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
    for (const i of data.items.filter(i => i.source.site !== "Player's Handbook")) expect(i.rarity, i.slug).toBeTruthy()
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
    expect(item('dwarven-plate').armorStats).toMatchObject({ acBase: 20, stealthDisadvantage: true })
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
