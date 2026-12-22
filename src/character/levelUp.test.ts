import { describe, it, expect } from 'vitest'
import { applyLevelUp, asiLevelsForClass, shiftBaselines } from './levelUp'
import { makeChar } from '../test/fixtures'

describe('applying a level (applyLevelUp)', () => {
  it('a level in a class it has: one more level and the hit die roll kept', () => {
    const c = applyLevelUp(makeChar([{ classSlug: 'fighter', level: 3 }]), { classSlug: 'fighter', hpRoll: 7 })
    expect(c.classes).toEqual([expect.objectContaining({ classSlug: 'fighter', level: 4 })])
    expect(c.classes[0].hitDieRolls.at(-1)).toBe(7)
  })
  it('an Ability Score Improvement: +2 to one or +1 to two, never above 20 (PHB p.15)', () => {
    const c = makeChar([{ classSlug: 'fighter', level: 3 }], { str: 19, dex: 14, con: 15 })
    expect(applyLevelUp(c, { classSlug: 'fighter', hpRoll: 6, asiOrFeat: { type: 'asi', ability1: 'str', ability2: 'str' } }).abilityScores.str).toBe(20)
    expect(applyLevelUp(c, { classSlug: 'fighter', hpRoll: 6, asiOrFeat: { type: 'asi', ability1: 'dex', ability2: 'con' } }).abilityScores).toMatchObject({ dex: 15, con: 16 })
  })
  it('a feat instead is recorded under a feat- key', () => {
    const c = applyLevelUp(makeChar([{ classSlug: 'wizard', level: 3 }]), { classSlug: 'wizard', hpRoll: 4, asiOrFeat: { type: 'feat', featSlug: 'war-caster' } })
    expect(c.featuresChosen.find(f => f.key.startsWith('feat-wizard-'))?.value).toBe('war-caster')
  })
  it('multiclassing gives the PHB p.164 proficiencies, never saving throws', () => {
    const wiz = makeChar([{ classSlug: 'wizard', level: 3 }], { str: 13, int: 16 })
    const c = applyLevelUp(wiz, { classSlug: 'fighter', hpRoll: 6 })
    expect(c.classes.map(k => [k.classSlug, k.level])).toEqual([['wizard', 3], ['fighter', 1]])
    expect(c.armorProficiencies.map(a => a.toLowerCase())).toEqual(expect.arrayContaining(['light armor', 'medium armor', 'shields']))
    expect(c.saveProficiencies).toEqual(wiz.saveProficiencies)
  })
  it('Primal Champion at barbarian 20: STR and CON +4, to a maximum of 24 (PHB p.49)', () => {
    const c = applyLevelUp(makeChar([{ classSlug: 'barbarian', level: 19 }], { str: 20, con: 18 }), { classSlug: 'barbarian', hpRoll: 7 })
    expect(c.abilityScores).toMatchObject({ str: 24, con: 22 })
  })
  it('a fighting style is kept per class, and the Champion’s second one under its own key', () => {
    const f9 = makeChar([{ classSlug: 'fighter', subclassSlug: 'champion', level: 9 }], {}, { featuresChosen: [{ key: 'fighting-style', value: 'defense' }] })
    const c = applyLevelUp(f9, { classSlug: 'fighter', hpRoll: 6, fightingStyle: 'archery' })
    expect(c.featuresChosen.filter(f => f.key.startsWith('fighting-style'))).toEqual([
      { key: 'fighting-style', value: 'defense' }, { key: 'fighting-style-champion', value: 'archery' },
    ])
  })
  it('Fighters and Rogues get their extra Ability Score Improvements (PHB pp.72, 96)', () => {
    expect(asiLevelsForClass('fighter')).toEqual([4, 6, 8, 12, 14, 16, 19])
    expect(asiLevelsForClass('rogue')).toEqual([4, 8, 10, 12, 16, 19])
    expect(asiLevelsForClass('cleric')).toEqual([4, 8, 12, 16, 19])
  })
  it('the score and save baselines move with a legitimate change, so it isn’t flagged as a hand edit', () => {
    const before = makeChar([{ classSlug: 'fighter', level: 3 }], { str: 16 })
    const after = applyLevelUp(before, { classSlug: 'fighter', hpRoll: 6, asiOrFeat: { type: 'asi', ability1: 'str', ability2: 'str' } })
    expect(shiftBaselines(before, after).abilityBaseline?.str).toBe(18)
  })
})
