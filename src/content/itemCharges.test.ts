import { describe, it, expect } from 'vitest'
import { content, equipped } from '../test/fixtures'
import { readItemCharges } from './itemCharges'
import { mergeItems } from './merge'
import {
  bookRegain, chargesAfterLongRest, chargesLeft, diceMax, longRestCharges, regainCharges, regainText, withBookCharges,
} from '../character/itemCharges'
import type { EquipmentItem } from '../character/model'

const data = content()
const charges = (slug: string) => data.items.find(i => i.slug === slug)!.charges

describe('item charges read from the page', () => {
  it('a rolled number of charges, rolled by the player when the item is found (DMG p.183, p.191)', () => {
    expect(charges('nine-lives-stealer')).toEqual({ max: 9, roll: '1d8 + 1' })
    expect(charges('stonemaker-war-pick')).toMatchObject({ max: 7, roll: '1d6 + 1' })
    // 1d4 − 1 can come to none: left to the player
    expect(charges('luck-blade')).toBeUndefined()
    // not filled in: the card asks for the roll
    expect(withBookCharges([equipped('nine-lives-stealer', 'Nine Lives Stealer')], data.items)).toBeNull()
  })

  it('a wand of fireballs has 7, regains 1d6 + 1 at dawn and may crumble on its last (DMG p.210)', () => {
    expect(charges('wand-of-fireballs')).toEqual({
      max: 7, regain: '1d6 + 1', at: 'dawn',
      lastCharge: "If you expend the wand's last charge, roll a d20. On a 1, the wand crumbles into ashes and is destroyed.",
    })
    expect(charges('wand-of-magic-missiles')).toMatchObject({ max: 7, regain: '1d6 + 1', at: 'dawn' })
    expect(charges('wand-of-magic-missiles')!.lastCharge).toMatch(/On a 1, the wand crumbles into ashes/)
  })

  it('staffs: 10 charges and 1d6 + 4, Charming\'s "1 of its 10 charges", Power\'s 20 and 2d8 + 4', () => {
    expect(charges('staff-of-healing')).toMatchObject({ max: 10, regain: '1d6 + 4', at: 'dawn' })
    expect(charges('staff-of-healing')!.lastCharge).toMatch(/vanishes in a flash of light/)
    expect(charges('staff-of-charming')).toMatchObject({ max: 10, regain: '1d8 + 2', at: 'dawn' })
    expect(charges('staff-of-power')).toMatchObject({ max: 20, regain: '2d8 + 4' })
    // Both results of the d20 are kept
    expect(charges('staff-of-power')!.lastCharge).toMatch(/On a 1, .* On a 20, the staff regain/)
    expect(charges('staff-of-the-magi')).toMatchObject({ max: 50, regain: '4d6 + 2' })
  })

  it('rings and cubes: the Ram 3 / 1d3 (its page\'s "and to regains"), the Cubic Gate 3 / 1d3, the Cube of Force 36 / 1d20', () => {
    expect(charges('ring-of-the-ram')).toEqual({ max: 3, regain: '1d3', at: 'dawn' })
    expect(charges('cubic-gate')).toEqual({ max: 3, regain: '1d3', at: 'dawn' })
    expect(charges('cube-of-force')).toEqual({ max: 36, regain: '1d20', at: 'dawn' })
    expect(charges('ring-of-puzzlers-wit')).toMatchObject({ regain: '1d4 − 1' })
  })

  it('all at dawn, a fixed number, dusk and midnight', () => {
    expect(charges('wand-of-smiles')).toMatchObject({ max: 3, regain: 'all', at: 'dawn' })
    expect(charges('rod-of-retribution')).toMatchObject({ max: 3, regain: 'all', at: 'dawn' })
    expect(charges('rod-of-resurrection')).toEqual({ max: 5, regain: 1, at: 'dawn' })
    expect(charges('gulthias-staff')).toMatchObject({ max: 10, regain: '1d6 + 4', at: 'dusk' })
    expect(charges('wand-of-viscid-globs')).toMatchObject({ max: 7, regain: '1d6 + 1', at: 'midnight' })
    // "Each night at midnight, Hazirawn regains 1d4 expended charges"
    expect(charges('hazirawn')).toMatchObject({ max: 4, regain: '1d4', at: 'midnight' })
  })

  it('charges that never come back, or come back another way, have a maximum only', () => {
    expect(charges('ring-of-three-wishes')).toEqual({ max: 3, lastCharge: 'The ring becomes nonmagical when you use the last charge.' })
    expect(charges('gem-of-brightness')).toEqual({ max: 50 })
    // "regains all of its expended charges after spending at least 1 hour in an elemental air node"
    expect(charges('wingwear')).toEqual({ max: 3 })
  })

  it('the overlay: the Blackstaff is a staff of power, Waythe a wand of enemy detection, a figurine has none of its own', () => {
    expect(charges('blackstaff')).toMatchObject({ max: 20, regain: '2d8 + 4', at: 'dawn' })
    expect(charges('waythe')).toEqual({ max: 7, regain: 'all', at: 'dawn' })
    expect(charges('figurine-of-wondrous-power')).toBeNull()
  })

  it('a roll that can come to none, a table row or a mention of charges is not read', () => {
    expect(charges('luck-blade')).toBeUndefined()             // "1d4- 1 charges"
    expect(charges('teeth-of-dahlver-nar')).toBeUndefined()   // each tooth's in the table
    expect(readItemCharges('If you named a magic item that has charges, you know how many charges it has remaining.')).toBeUndefined()
    expect(charges('longsword')).toBeUndefined()
  })

  it('almost every item whose page gives a number of charges has it read', () => {
    const mention = data.items.filter(i => /\b\d+ charges\b/.test(i.description ?? ''))
    const read = mention.filter(i => i.charges)
    expect(read.length).toBeGreaterThanOrEqual(155)
    expect(read.filter(i => i.charges!.regain).length).toBeGreaterThanOrEqual(145)
  })

  it('a homebrew item\'s charges are read from its text too, and set ones are kept', () => {
    const [hb] = mergeItems([], [{ slug: 'hb-rod', name: 'Rod of Sparks', type: 'Rod', description: 'The rod has 4 charges. It regains 1d4 expended charges daily at dawn.' }])
    expect(hb.charges).toEqual({ max: 4, regain: '1d4', at: 'dawn' })
    const [set] = mergeItems([], [{ slug: 'hb-rod', name: 'Rod', type: 'Rod', description: 'The rod has 4 charges.', charges: { max: 2 } }])
    expect(set.charges).toEqual({ max: 2 })
  })
})

describe('item charges on a character', () => {
  const wand = (extra: Partial<EquipmentItem> = {}) => equipped('wand-of-fireballs', 'Wand of Fireballs', extra)

  it('an item whose page gives charges gets them, full; set numbers and other items are left alone', () => {
    const filled = withBookCharges([wand(), equipped('longsword', 'Longsword')], data.items)!
    expect(filled[0]).toMatchObject({ chargesMax: 7, charges: 7 })
    expect(filled[1].chargesMax).toBeUndefined()
    // The player's own numbers stay: nothing to fill in
    expect(withBookCharges([wand({ chargesMax: 5, charges: 2 })], data.items)).toBeNull()
    expect(withBookCharges([equipped('longsword', 'Longsword')], data.items)).toBeNull()
    // A figurine's page charges aren't the item's
    expect(withBookCharges([equipped('figurine-of-wondrous-power', 'Figurine')], data.items)).toBeNull()
  })

  it('regained charges stop at the maximum; a lowered maximum caps what is left', () => {
    expect(regainCharges(wand({ chargesMax: 7, charges: 2 }), 4).charges).toBe(6)
    expect(regainCharges(wand({ chargesMax: 7, charges: 5 }), 6).charges).toBe(7)
    expect(regainCharges(wand({ chargesMax: 7, charges: 0 }), 'all').charges).toBe(7)
    expect(chargesLeft(wand({ chargesMax: 3, charges: 5 }))).toBe(3)
    expect(chargesLeft(wand({ chargesMax: 7 }))).toBe(7)
  })

  it('what a regain says and the most a roll can come to', () => {
    expect(regainText(charges('wand-of-fireballs'))).toBe('1d6 + 1 at dawn')
    expect(regainText(charges('wand-of-smiles'))).toBe('all at dawn')
    expect(regainText(charges('gulthias-staff'))).toBe('1d6 + 4 at dusk')
    expect(regainText(charges('gem-of-brightness'))).toBeUndefined()
    expect(bookRegain(charges('rod-of-resurrection'))).toEqual({ regain: { kind: 'fixed', amount: 1 }, at: 'dawn' })
    expect(diceMax('1d6 + 1')).toBe(7)
    expect(diceMax('2d8 + 4')).toBe(20)
    expect(diceMax('1d4 − 1')).toBe(3)
  })

  it('a long rest: all back, a fixed number back, a rolled amount as the player rolled it (none typed = none)', () => {
    const eq: EquipmentItem[] = [
      wand({ chargesMax: 7, charges: 1 }),                                                  // 1d6 + 1: rolled
      equipped('wand-of-smiles', 'Wand of Smiles', { chargesMax: 3, charges: 0 }),          // all
      equipped('rod-of-resurrection', 'Rod of Resurrection', { chargesMax: 5, charges: 2 }), // 1
      equipped('staff-of-healing', 'Staff of Healing', { chargesMax: 10, charges: 3 }),     // rolled, nothing typed
      equipped('gulthias-staff', 'Gulthias Staff', { chargesMax: 10, charges: 0 }),         // at dusk: its card
      equipped('wand-of-magic-missiles', 'Wand of Magic Missiles', { chargesMax: 7, charges: 7 }), // none spent
    ]
    expect(longRestCharges(eq, data.items).map(d => [d.idx, d.regain.kind])).toEqual([[0, 'roll'], [1, 'all'], [2, 'fixed'], [3, 'roll']])
    const after = chargesAfterLongRest(eq, data.items, { 0: 5 })
    expect(after.map(e => e.charges)).toEqual([6, 3, 3, 3, 0, 7])
    // A roll beyond what's spent fills it
    expect(chargesAfterLongRest(eq, data.items, { 0: 7 })[0].charges).toBe(7)
  })

  it('charges set up by hand: "Recharge LR" refills them; a page\'s own rule wins over it', () => {
    const custom = { ...equipped('custom-1', 'Lucky Coin'), chargesMax: 3, charges: 0, rechargesOnLongRest: true }
    const notTicked = { ...custom, rechargesOnLongRest: false }
    expect(chargesAfterLongRest([custom, notTicked], data.items, {}).map(e => e.charges)).toEqual([3, 0])
    // A wand set up by hand before its charges were read, with Recharge LR: the roll, not all
    expect(longRestCharges([wand({ chargesMax: 7, charges: 2, rechargesOnLongRest: true })], data.items)[0].regain).toEqual({ kind: 'roll', dice: '1d6 + 1' })
    // A page that doesn't say how they come back (Gem of Brightness) takes the tick
    const gem = equipped('gem-of-brightness', 'Gem of Brightness', { chargesMax: 50, charges: 10, rechargesOnLongRest: true })
    expect(chargesAfterLongRest([gem], data.items, {})[0].charges).toBe(50)
  })
})
