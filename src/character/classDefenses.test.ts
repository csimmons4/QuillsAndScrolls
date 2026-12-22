import { describe, it, expect } from 'vitest'
import { classDefenses } from './classDefenses'
import { classSaveProficiencies, deriveClassResources, initiativeFeatures } from './derive'
import { damageAfterDefenses } from './conditionEffects'
import { raiseResources } from './levelUp'
import { makeChar } from '../test/fixtures'

const char = (classSlug: string, subclassSlug: string | undefined, level: number, chosen: Record<string, string[] | string> = {}, scores = {}) =>
  makeChar([{ classSlug, subclassSlug, level }], scores, { featuresChosen: Object.entries(chosen).map(([key, value]) => ({ key, value })) })
const names = (list: { name: string }[]) => list.map(d => d.name)

describe('class defences (PHB, XGtE, TCoE)', () => {
  it('resistances and immunities arrive at the levels the books give them', () => {
    expect(names(classDefenses(char('sorcerer', 'storm', 5)).resistances)).toEqual([])
    expect(names(classDefenses(char('sorcerer', 'storm', 6)).resistances)).toEqual(['lightning', 'thunder'])
    // Wind Soul's immunity replaces Heart of the Storm's resistance
    const wind = classDefenses(char('sorcerer', 'storm', 18))
    expect(names(wind.immunities)).toEqual(['lightning', 'thunder'])
    expect(wind.speeds).toEqual([{ mode: 'fly', feet: 60, source: 'Wind Soul' }])
    const monk = classDefenses(char('monk', 'open-hand', 10))
    expect(names(monk.immunities)).toEqual(['poison'])
    expect(names(monk.conditionImmunities)).toEqual(['poisoned', 'disease'])
    expect(names(classDefenses(char('paladin', 'devotion', 10)).conditionImmunities)).toEqual(['disease', 'frightened', 'charmed'])
    expect(classDefenses(char('cleric', 'war', 17)).resistances[0]).toEqual({ name: 'bludgeoning, piercing and slashing from nonmagical attacks', source: 'Avatar of Battle' })
  })

  it('the choices made count: a genie’s kind, Fiendish Resilience, Storm Soul, the Hill Rune', () => {
    expect(names(classDefenses(char('warlock', 'genie', 6, { 'genie-kind': ['marid'] })).resistances)).toEqual(['cold'])
    expect(names(classDefenses(char('warlock', 'genie', 5, { 'genie-kind': ['marid'] })).resistances)).toEqual([])
    expect(names(classDefenses(char('warlock', 'fiend', 10, { 'fiendish-resilience': ['fire'] })).resistances)).toEqual(['fire'])
    // magical and silvered weapons ignore it
    expect(names(classDefenses(char('warlock', 'fiend', 10, { 'fiendish-resilience': ['slashing'] })).resistances)).toEqual(['slashing from nonmagical attacks'])
    const sea = classDefenses(char('barbarian', 'storm-herald', 6, { 'storm-aura': 'sea' }))
    expect(names(sea.resistances)).toEqual(['lightning'])
    expect(sea.speeds).toEqual([{ mode: 'swim', feet: 30, source: 'Storm Soul' }])
    const runes = classDefenses(char('fighter', 'rune-knight', 7, { runes: ['hill', 'cloud'] }))
    expect(names(runes.resistances)).toEqual(['poison'])
    expect(runes.skillAdvantage.map(s => s.skill)).toEqual(['sleightOfHand', 'deception'])
  })

  it('Danger Sense marks DEX saves, but not while blinded; Mindless Rage only while raging', () => {
    expect(classDefenses(char('barbarian', undefined, 2)).saveAdvantage).toEqual([{ ability: 'dex', source: 'Danger Sense' }])
    expect(classDefenses(char('barbarian', undefined, 2), { conditions: ['Blinded'] }).saveAdvantage).toEqual([])
    expect(classDefenses(char('barbarian', undefined, 7)).initiativeAdvantage).toEqual(['Feral Instinct'])
    expect(names(classDefenses(char('barbarian', 'berserker', 6)).conditionImmunities)).toEqual([])
    expect(names(classDefenses(char('barbarian', 'berserker', 6), { raging: true }).conditionImmunities)).toEqual(['charmed', 'frightened'])
  })

  it('AC and save bonuses that depend on the moment: Soul of the Forge, Bladesong, Durable Magic, Soul of Artifice', () => {
    expect(classDefenses(char('cleric', 'forge', 6), { bodyArmor: 'heavy' }).acBonus).toEqual([{ bonus: 1, source: 'Soul of the Forge' }])
    expect(classDefenses(char('cleric', 'forge', 6), { bodyArmor: 'medium' }).acBonus).toEqual([])
    const blade = char('wizard', 'bladesinging', 2, {}, { int: 16 })
    const song = classDefenses(blade, { bladesong: true })
    expect(song.acBonus).toEqual([{ bonus: 3, source: 'Bladesong' }])
    expect(song.walkBonus).toEqual([{ feet: 10, source: 'Bladesong' }])
    expect(song.concentrationBonus).toEqual([{ bonus: 3, source: 'Bladesong' }])
    expect(song.skillAdvantage).toEqual([{ skill: 'acrobatics', source: 'Bladesong' }])
    // nothing in medium armor or with a shield
    expect(classDefenses(blade, { bladesong: true, shield: true }).acBonus).toEqual([])
    expect(classDefenses(char('wizard', 'war-magic', 10), { concentrating: true }).saveBonus).toEqual([{ bonus: 2, source: 'Durable Magic' }])
    expect(classDefenses(char('artificer', 'armorer', 20), { attuned: 4 }).saveBonus).toEqual([{ bonus: 4, source: 'Soul of Artifice' }])
  })

  it('speeds, saves and initiative from features', () => {
    expect(classDefenses(char('paladin', 'glory', 7)).walkBonus).toEqual([{ feet: 10, source: 'Aura of Alacrity' }])
    expect(classDefenses(char('rogue', 'scout', 9)).walkBonus).toEqual([{ feet: 10, source: 'Superior Mobility' }])
    expect(classDefenses(char('warlock', 'fathomless', 1)).speeds).toEqual([{ mode: 'swim', feet: 40, source: 'Gift of the Sea' }])
    expect(classDefenses(char('sorcerer', 'draconic', 14)).speeds[0]).toMatchObject({ mode: 'fly', source: 'Dragon Wings' })
    expect(classSaveProficiencies(char('ranger', 'gloom-stalker', 7))).toEqual({ wis: 'Iron Mind' })
    expect(classSaveProficiencies(char('fighter', 'samurai', 7))).toEqual({ wis: 'Elegant Courtier' })
    expect(classSaveProficiencies(char('wizard', 'transmutation', 6, { 'transmuters-stone': ['con-save'] }))).toEqual({ con: "Transmuter's Stone" })
    expect(initiativeFeatures(char('paladin', 'watchers', 7))).toEqual([{ name: 'Aura of the Sentinel', bonus: 3 }])
  })

  it('damage from spells is halved only when it comes from a spell, typed or not', () => {
    const aura = { resistances: ['damage from spells'], immunities: [] }
    expect(damageAfterDefenses(20, 'fire', aura, false)).toEqual({ taken: 20, askMagical: false, askSpell: true })
    expect(damageAfterDefenses(20, 'fire', aura, false, true)).toMatchObject({ taken: 10, how: 'resisted' })
    expect(damageAfterDefenses(21, '', aura, false, true)).toMatchObject({ taken: 10, how: 'resisted' })
    expect(damageAfterDefenses(20, 'fire', { resistances: ['fire'], immunities: [] }, false).askSpell).toBeUndefined()
  })
})

describe('class trackers added', () => {
  const keys = (c: ReturnType<typeof char>) => deriveClassResources(c).map(r => r.key)

  it('Bladesong is PB a long rest; the Fathomless, Genie, Transmutation and Scribes uses arrive at their levels', () => {
    expect(deriveClassResources(char('wizard', 'bladesinging', 2)).find(r => r.key === 'bladesong')).toMatchObject({ max: 2, recharge: 'long' })
    expect(keys(char('warlock', 'fathomless', 14))).toEqual(expect.arrayContaining(['tentacle-of-the-deeps', 'grasping-tentacles', 'fathomless-plunge']))
    expect(keys(char('warlock', 'fathomless', 9))).not.toContain('grasping-tentacles')
    expect(keys(char('warlock', 'genie', 14))).toEqual(expect.arrayContaining(['bottled-respite', 'limited-wish', 'elemental-gift']))
    expect(keys(char('wizard', 'transmutation', 10))).toContain('shapechanger')
    expect(keys(char('wizard', 'order-of-scribes', 6))).toEqual(expect.arrayContaining(['awakened-spellbook', 'manifest-mind']))
    expect(keys(char('barbarian', 'wild-magic', 3))).toContain('magic-awareness')
    expect(keys(char('cleric', 'forge', 1))).toContain('blessing-of-the-forge')
  })

  it('Arcane Ward: none until made, 2 × level + INT, and level-ups don’t refill it', () => {
    const abjurer = char('wizard', 'abjuration', 4, {}, { int: 16 })
    const ward = deriveClassResources(abjurer).find(r => r.key === 'arcane-ward')!
    expect(ward).toMatchObject({ current: 0, max: 11, fades: true })
    expect(ward.display).toMatch(/No ward yet/)
    const made = deriveClassResources({ ...abjurer, classResources: { 'arcane-ward': 5 } }).find(r => r.key === 'arcane-ward')!
    expect(made.current).toBe(5)
    const higher = { ...abjurer, classes: [{ ...abjurer.classes[0], level: 5 }] }
    expect(raiseResources({ 'arcane-ward': 5 }, deriveClassResources(abjurer), deriveClassResources(higher))).toEqual({ 'arcane-ward': 5 })
    expect(raiseResources({}, deriveClassResources(abjurer), deriveClassResources(higher))).toEqual({})
  })
})
