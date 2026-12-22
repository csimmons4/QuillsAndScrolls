import { describe, it, expect } from 'vitest'
import { effectiveAbilityScores, itemIsActive, sumItemBonuses } from './itemBonuses'
import { content, equipped } from '../test/fixtures'

const items = content().items
const def = (slug: string) => items.find(i => i.slug === slug)!
const bonuses = (...equipment: ReturnType<typeof equipped>[]) => sumItemBonuses(equipment, items)

describe('when an item’s magic works (DMG p.136)', () => {
  it('worn or held, and attuned when it needs attunement', () => {
    expect(itemIsActive(equipped('cloak-of-protection', 'Cloak', { attuned: true }), def('cloak-of-protection'))).toBe(true)
    expect(itemIsActive(equipped('cloak-of-protection', 'Cloak'), def('cloak-of-protection'))).toBe(false)
    expect(itemIsActive(equipped('cloak-of-protection', 'Cloak', { equipped: false, attuned: true }), def('cloak-of-protection'))).toBe(false)
  })
  it('a ring counts as worn', () => {
    expect(itemIsActive(equipped('ring-of-protection', 'Ring', { equipped: false, attuned: true }), def('ring-of-protection'))).toBe(true)
  })
})

describe('the bonuses equipped items add', () => {
  it('Ring and Cloak of Protection: +1 AC and +1 to saves each, together +2', () => {
    expect(bonuses(equipped('ring-of-protection', 'Ring', { attuned: true }), equipped('cloak-of-protection', 'Cloak', { attuned: true })))
      .toMatchObject({ acBonus: 2, savingThrowBonus: 2 })
    expect(bonuses(equipped('cloak-of-protection', 'Cloak'))).toMatchObject({ acBonus: 0, savingThrowBonus: 0 })   // not attuned
  })
  it('Bracers of Defense: +2 AC only with no armor and no shield', () => {
    const bracers = equipped('bracers-of-defense', 'Bracers', { attuned: true })
    expect(bonuses(bracers).acBonus).toBe(2)
    expect(bonuses(bracers, equipped('shield', 'Shield')).acBonus).toBe(0)
    expect(bonuses(bracers, equipped('chain-mail', 'Chain Mail')).acBonus).toBe(0)
    expect(bonuses(bracers, equipped('shield', 'Shield', { equipped: false })).acBonus).toBe(2)   // carried, not held
  })
  it('Bracers of Defense do nothing under armor of no one kind, picked or not (Mithral)', () => {
    const bracers = equipped('bracers-of-defense', 'Bracers', { attuned: true })
    expect(bonuses(bracers, equipped('mithral-armor', 'Mithral Armor', { baseArmor: 'chain-mail' })).acBonus).toBe(0)
    expect(bonuses(bracers, equipped('mithral-armor', 'Mithral Armor')).acBonus).toBe(0)
  })
  it('Staff of Power: +2 to AC, saves and spell attacks, not to spell DC (DMG p.202)', () => {
    expect(bonuses(equipped('staff-of-power', 'Staff', { attuned: true }))).toMatchObject({ acBonus: 2, savingThrowBonus: 2, spellAttackBonus: 2, spellDCBonus: 0 })
  })
})

describe('ability scores from items', () => {
  it('Gauntlets of Ogre Power set STR to 19, only if it’s lower', () => {
    const b = bonuses(equipped('gauntlets-of-ogre-power', 'Gauntlets', { attuned: true }))
    expect(effectiveAbilityScores({ str: 12 }, b).str).toBe(19)
    expect(effectiveAbilityScores({ str: 20 }, b).str).toBe(20)
  })
  it('two that set the same score: the higher wins', () => {
    const b = bonuses(equipped('amulet-of-health', 'Amulet', { attuned: true }), equipped('belt-of-giant-strength', 'Belt', { attuned: true }))
    expect(effectiveAbilityScores({ con: 10, str: 10 }, b).con).toBe(19)
  })
  it('Belt of Dwarvenkind: CON +2, to a maximum of 20, never lowering a score above it', () => {
    const b = bonuses(equipped('belt-of-dwarvenkind', 'Belt', { attuned: true }))
    expect(effectiveAbilityScores({ con: 14 }, b).con).toBe(16)
    expect(effectiveAbilityScores({ con: 19 }, b).con).toBe(20)
    expect(effectiveAbilityScores({ con: 22 }, b).con).toBe(22)
  })
  it('nothing equipped leaves the scores object as it is', () => {
    const scores = { str: 10 }
    expect(effectiveAbilityScores(scores, bonuses())).toBe(scores)
  })
})
