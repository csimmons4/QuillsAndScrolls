import { describe, it, expect } from 'vitest'
import { conditionEffects, damageAfterDefenses } from './conditionEffects'

const none = { resistances: [], immunities: [] }

describe('damage and your defenses (PHB p.197)', () => {
  it('with no type picked, the hit is taken as it is', () => {
    expect(damageAfterDefenses(15, '', { resistances: ['fire'], immunities: [] }, false)).toEqual({ taken: 15, askMagical: false })
  })
  it('resistance halves it, rounding down; immunity takes none', () => {
    expect(damageAfterDefenses(15, 'fire', { resistances: ['fire'], immunities: [] }, false)).toMatchObject({ taken: 7, how: 'resisted' })
    expect(damageAfterDefenses(15, 'poison', { resistances: ['poison'], immunities: ['poison'] }, false)).toMatchObject({ taken: 0, how: 'immune' })
    expect(damageAfterDefenses(15, 'cold', { resistances: ['fire'], immunities: [] }, false)).toMatchObject({ taken: 15 })
    expect(damageAfterDefenses(15, 'cold', none, false).how).toBeUndefined()
  })
  it('resistance to all damage (Invulnerability, petrified), or all but one (a Bear totem barbarian’s)', () => {
    expect(damageAfterDefenses(9, 'psychic', { resistances: ['all damage'], immunities: [] }, false).taken).toBe(4)
    expect(damageAfterDefenses(9, 'psychic', { resistances: ['all damage but psychic'], immunities: [] }, false).taken).toBe(9)
    expect(damageAfterDefenses(9, 'fire', { resistances: ['all damage but psychic'], immunities: [] }, false).taken).toBe(4)
  })
  it('a resistance to nonmagical attacks asks whether the attack was magical', () => {
    const elemental = { resistances: ['bludgeoning, piercing and slashing from nonmagical attacks'], immunities: [] }
    expect(damageAfterDefenses(10, 'slashing', elemental, false)).toEqual({ taken: 5, how: 'resisted', askMagical: true })
    expect(damageAfterDefenses(10, 'slashing', elemental, true)).toEqual({ taken: 10, askMagical: true })
    expect(damageAfterDefenses(10, 'fire', elemental, false)).toEqual({ taken: 10, askMagical: false })
    // Gaseous Form: any nonmagical damage
    expect(damageAfterDefenses(10, 'fire', { resistances: ['nonmagical damage'], immunities: [] }, false)).toMatchObject({ taken: 5, askMagical: true })
    // …unless a resistance that always works covers it anyway
    expect(damageAfterDefenses(10, 'slashing', { resistances: ['slashing', ...elemental.resistances], immunities: [] }, true)).toEqual({ taken: 5, how: 'resisted', askMagical: false })
  })
})

describe('conditions and exhaustion (PHB appendix A, p.291)', () => {
  it('exhaustion builds up: checks, speed, attacks and saves, max HP, then speed 0', () => {
    expect(conditionEffects([], 1, [])).toMatchObject({ checkDisadvantage: ['Exhaustion 1'], speedHalved: [], maxHpHalved: false })
    expect(conditionEffects([], 2, []).speedHalved).toEqual(['Exhaustion 2'])
    const three = conditionEffects([], 3, [])
    expect(three.attackDisadvantage).toEqual(['Exhaustion 3'])
    expect(three.saveDisadvantage.wis).toEqual(['Exhaustion 3'])
    expect(conditionEffects([], 4, []).maxHpHalved).toBe(true)
    expect(conditionEffects([], 5, [])).toMatchObject({ speedZero: ['Exhaustion 5'], speedHalved: [] })
  })
  it('poisoned and frightened: disadvantage on checks and attacks; blinded and prone on attacks; invisible gives advantage', () => {
    const fx = conditionEffects(['Poisoned', 'Prone', 'Invisible'], 0, [])
    expect(fx.checkDisadvantage).toEqual(['Poisoned'])
    expect(fx.attackDisadvantage).toEqual(['Poisoned', 'Prone'])
    expect(fx.attackAdvantage).toEqual(['Invisible'])
    expect(conditionEffects(['Frightened'], 0, []).attackDisadvantage[0]).toMatch(/^Frightened \(while you can see its source\)/)
    expect(conditionEffects(['Blinded'], 0, []).attackDisadvantage).toEqual(['Blinded'])
  })
  it('grappled and restrained make speed 0; restrained also DEX saves and attacks', () => {
    expect(conditionEffects(['Grappled'], 0, []).speedZero).toEqual(['Grappled'])
    const fx = conditionEffects(['Restrained'], 0, [])
    expect(fx).toMatchObject({ speedZero: ['Restrained'], attackDisadvantage: ['Restrained'], saveDisadvantage: { dex: ['Restrained'] } })
  })
  it('paralyzed, petrified, stunned and unconscious: incapacitated, speed 0, STR and DEX saves fail; petrified resists all damage', () => {
    for (const c of ['Paralyzed', 'Petrified', 'Stunned', 'Unconscious']) {
      const fx = conditionEffects([c], 0, [])
      expect(fx.incapacitated, c).toEqual([c])
      expect(fx.speedZero, c).toEqual([c])
      expect(fx.saveAutoFail, c).toEqual({ str: [c], dex: [c] })
    }
    expect(conditionEffects(['Petrified'], 0, []).resistAll).toEqual(['Petrified'])
    expect(conditionEffects(['Incapacitated'], 0, []).incapacitated).toEqual(['Incapacitated'])
  })
  it('a condition you’re immune to changes nothing, and is named', () => {
    const fx = conditionEffects(['Poisoned', 'Grappled'], 0, ['poisoned'])
    expect(fx.checkDisadvantage).toEqual([])
    expect(fx.speedZero).toEqual(['Grappled'])
    expect(fx.ignored).toEqual(['Poisoned'])
    expect(conditionEffects([], 5, ['exhaustion']).speedZero).toEqual([])   // an elemental form
  })
})
