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

describe('what items give beyond bonuses, named by the item', () => {
  it('resistances and immunities while worn and attuned (DMG): Winterlands, Warmth, Shielding, Efreeti Chain, Invulnerability', () => {
    const b = bonuses(
      equipped('boots-of-the-winterlands', 'Boots of the Winterlands', { attuned: true }),
      equipped('brooch-of-shielding', 'Brooch of Shielding', { attuned: true }),
      equipped('efreeti-chain', 'Efreeti Chain', { attuned: true }),
      equipped('armor-of-invulnerability', 'Armor of Invulnerability', { attuned: true }),
    )
    expect(b.resistances).toEqual(expect.arrayContaining(['cold', 'force', 'nonmagical damage']))
    expect(b.immunities).toContain('fire')
    expect(b.defenses.resistances).toContainEqual({ name: 'cold', source: 'Boots of the Winterlands' })
    expect(b.defenses.notes.map(n => n.source)).toContain('Brooch of Shielding')
    // Not attuned, or not worn: nothing
    expect(bonuses(equipped('boots-of-the-winterlands', 'Boots', { attuned: false })).resistances).toEqual([])
    expect(bonuses(equipped('ring-of-warmth', 'Ring of Warmth', { attuned: true })).resistances).toEqual(['cold'])   // a ring needs no equipping
  })
  it('Ring of Resistance, Armor of Resistance and Dragon Scale Mail resist what was picked on their card, nothing before', () => {
    expect(bonuses(equipped('ring-of-resistance', 'Ring', { attuned: true })).resistances).toEqual([])
    expect(bonuses(equipped('ring-of-resistance', 'Ring', { attuned: true, state: 'psychic' })).resistances).toEqual(['psychic'])
    expect(bonuses(equipped('armor-of-resistance', 'Armor', { attuned: true, baseArmor: 'plate', state: 'fire' })).resistances).toEqual(['fire'])
    const scale = bonuses(equipped('dragon-scale-mail', 'Dragon Scale Mail', { attuned: true, state: 'silver' }))
    expect(scale.resistances).toEqual(['cold'])
    expect(scale.defenses.advantages[0].name).toMatch(/breath weapons of dragons/)
    expect(def('ring-of-resistance').resistanceChoice!.options.map(o => o.key)).toEqual(['acid', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'poison', 'psychic', 'radiant', 'thunder'])
  })
  it('advantage: Sentinel Shield on initiative and Perception; Elvenkind and Eagle keep their condition', () => {
    const shield = bonuses(equipped('sentinel-shield', 'Sentinel Shield'))
    expect(shield.defenses.initiativeAdvantage).toEqual(['Sentinel Shield'])
    expect(shield.defenses.skillAdvantage).toEqual([{ skill: 'perception', source: 'Sentinel Shield' }])
    expect(bonuses(equipped('sentinel-shield', 'Sentinel Shield', { equipped: false })).defenses.initiativeAdvantage).toEqual([])   // carried, not held
    expect(bonuses(equipped('boots-of-elvenkind', 'Boots of Elvenkind')).defenses.skillAdvantage)
      .toEqual([{ skill: 'stealth', source: 'Boots of Elvenkind (checks that rely on moving silently)' }])
    expect(bonuses(equipped('zephyr-armor', 'Zephyr Armor', { attuned: true })).defenses.saveAdvantage).toEqual([{ ability: 'dex', source: 'Zephyr Armor' }])
    expect(bonuses(equipped('mantle-of-spell-resistance', 'Mantle', { attuned: true })).defenses.advantages).toEqual([{ name: 'saving throws against spells', source: 'Mantle' }])
  })
  it('speeds: Winged Boots fly at the walking speed, Ring of Swimming 40, Striding and Springing at least 30', () => {
    const [fly] = bonuses(equipped('winged-boots', 'Winged Boots', { attuned: true })).defenses.speeds
    expect(fly).toMatchObject({ mode: 'fly', source: 'Winged Boots' })
    expect(fly.feet).toBeUndefined()
    expect(bonuses(equipped('ring-of-swimming', 'Ring of Swimming')).defenses.speeds).toMatchObject([{ mode: 'swim', feet: 40 }])
    expect(bonuses(equipped('cloak-of-arachnida', 'Cloak', { attuned: true })).defenses.speeds).toMatchObject([{ mode: 'climb' }])
    expect(bonuses(equipped('boots-of-striding-and-springing', 'Boots', { attuned: true })).walkSpeedMin).toEqual({ feet: 30, source: 'Boots' })
  })
  it('Boots of Speed double the walking speed only while switched on', () => {
    expect(bonuses(equipped('boots-of-speed', 'Boots of Speed', { attuned: true })).speedMultiplier).toBeNull()
    expect(bonuses(equipped('boots-of-speed', 'Boots of Speed', { attuned: true, state: 'on' })).speedMultiplier).toEqual({ factor: 2, source: 'Boots of Speed' })
    expect(bonuses(equipped('boots-of-speed', 'Boots of Speed', { attuned: false, state: 'on' })).speedMultiplier).toBeNull()
  })
  it('Bracers of Archery: longbow and shortbow, +2 to their damage; Berserker Axe: +1 HP a level while attuned, held or not', () => {
    const bracers = bonuses(equipped('bracers-of-archery', 'Bracers of Archery', { attuned: true }))
    expect(bracers.weaponProficiencies).toEqual(['Longbow', 'Shortbow'])
    expect(bracers.weaponDamageBonus).toEqual([{ weapons: ['longbow', 'shortbow'], bonus: 2, source: 'Bracers of Archery' }])
    expect(bonuses(equipped('berserker-axe', 'Berserker Axe', { attuned: true, equipped: false })).hpBonusPerLevel).toBe(1)
    expect(bonuses(equipped('berserker-axe', 'Berserker Axe')).hpBonusPerLevel).toBe(0)
  })
})
