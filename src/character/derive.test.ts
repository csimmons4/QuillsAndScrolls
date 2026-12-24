import { describe, it, expect } from 'vitest'
import {
  abilityMod, proficiencyBonus, profBonus, hpMax, skillMod, saveMod, initiativeBonus, classSaveProficiencies,
  spellSaveDC, spellAttackBonus, sneakAttackDice, monkSpeedBonus, paladinAuraBonus, deriveClassResources,
  resourceMatchesFeature,
} from './derive'
import { content, makeChar } from '../test/fixtures'
import { raiseResources } from './levelUp'
import type { Character } from './model'

const resource = (c: ReturnType<typeof makeChar>, key: string) => deriveClassResources(c).find(r => r.key === key)

describe('ability modifiers and proficiency', () => {
  it('follows the PHB modifier table', () => {
    expect([1, 8, 9, 10, 11, 15, 20, 30].map(abilityMod)).toEqual([-5, -1, -1, 0, 0, 2, 5, 10])
  })
  it('raises the proficiency bonus at 5, 9, 13 and 17', () => {
    expect([1, 4, 5, 8, 9, 13, 17, 20].map(proficiencyBonus)).toEqual([2, 2, 3, 3, 4, 5, 6, 6])
    expect(profBonus(makeChar([{ classSlug: 'wizard', level: 3 }, { classSlug: 'cleric', level: 2 }]))).toBe(3)
  })
})

describe('hit points', () => {
  it('adds CON to every hit die', () => {
    const c = makeChar([{ classSlug: 'fighter', level: 3, hitDieRolls: [10, 6, 6] }], { con: 14 })
    expect(hpMax(c, content())).toBe(10 + 6 + 6 + 3 * 2)
  })
  it('uses the average for levels without a recorded roll', () => {
    const c = makeChar([{ classSlug: 'wizard', level: 2, hitDieRolls: [6] }], { con: 10 })
    expect(hpMax(c, content())).toBe(6 + 4)
  })
  it('adds 1 per sorcerer level for Draconic Resilience', () => {
    const c = makeChar([{ classSlug: 'sorcerer', subclassSlug: 'draconic', level: 3, hitDieRolls: [6, 4, 4] }])
    expect(hpMax(c, content())).toBe(14 + 3)
  })
  it('respects a maximum set by hand', () => {
    const c = makeChar([{ classSlug: 'fighter', level: 5 }], {}, { hp: { current: 1, temp: 0, maxOverride: 77 } })
    expect(hpMax(c, content())).toBe(77)
  })
})

describe('skills, saves and initiative', () => {
  it('doubles proficiency for expertise', () => {
    const c = makeChar([{ classSlug: 'rogue', level: 1 }], { dex: 16 }, { skillProficiencies: ['stealth'], skillExpertise: ['stealth'] })
    expect(skillMod(c, 'stealth')).toBe(3 + 4)
  })
  it('gives a bard half proficiency (rounded down) on skills they lack, from level 2', () => {
    const bard1 = makeChar([{ classSlug: 'bard', level: 1 }])
    const bard5 = makeChar([{ classSlug: 'bard', level: 5 }])
    expect(skillMod(bard1, 'arcana')).toBe(0)
    expect(skillMod(bard5, 'arcana')).toBe(1)  // PB 3 → 1
  })
  it('gives a Champion 7 half proficiency rounded up on STR/DEX/CON checks, initiative included', () => {
    const c = makeChar([{ classSlug: 'fighter', subclassSlug: 'champion', level: 7 }], { dex: 14 })
    expect(initiativeBonus(c)).toBe(2 + 2)  // PB 3 → 2
    expect(skillMod(c, 'arcana')).toBe(0)   // INT isn't covered
  })
  it('adds proficiency only to proficient saves', () => {
    const c = makeChar([{ classSlug: 'fighter', level: 5 }], { str: 16, int: 8 }, { saveProficiencies: ['str', 'con'] })
    expect(saveMod(c, 'str')).toBe(3 + 3)
    expect(saveMod(c, 'int')).toBe(-1)
  })
  it('makes a monk 14 proficient in every save (Diamond Soul) and a rogue 15 in Wisdom (Slippery Mind)', () => {
    const monk = makeChar([{ classSlug: 'monk', level: 14 }], { int: 8 }, { saveProficiencies: ['str', 'dex'] })
    expect(saveMod(monk, 'int')).toBe(-1 + 5)
    expect(classSaveProficiencies(monk).cha).toBe('Diamond Soul')
    expect(saveMod(makeChar([{ classSlug: 'monk', level: 13 }], { int: 8 }), 'int')).toBe(-1)
    const rogue = makeChar([{ classSlug: 'rogue', level: 15 }], { wis: 12 }, { saveProficiencies: ['dex', 'int'] })
    expect(saveMod(rogue, 'wis')).toBe(1 + 5)
    expect(saveMod(rogue, 'cha')).toBe(0)
    expect(saveMod(makeChar([{ classSlug: 'rogue', level: 14 }], { wis: 12 }), 'wis')).toBe(1)
  })
  it('Iron Mind and Elegant Courtier give WIS saves, or the INT or CHA saves picked when WIS saves are had already (XGtE)', () => {
    const ranger = (saves: string[], pick?: string) => makeChar([{ classSlug: 'ranger', subclassSlug: 'gloom-stalker', level: 7 }], { int: 14, wis: 12 }, {
      saveProficiencies: saves, featuresChosen: pick ? [{ key: 'iron-mind', value: [pick] }] : [],
    })
    expect(classSaveProficiencies(ranger(['str', 'dex']))).toEqual({ wis: 'Iron Mind' })
    expect(saveMod(ranger(['str', 'dex']), 'wis')).toBe(1 + 3)
    // A cleric 1 / ranger: WIS saves already, so INT once picked, and nothing before
    expect(classSaveProficiencies(ranger(['wis', 'cha']))).toEqual({})
    expect(classSaveProficiencies(ranger(['wis', 'cha'], 'int'))).toEqual({ int: 'Iron Mind' })
    expect(saveMod(ranger(['wis', 'cha'], 'int'), 'int')).toBe(2 + 3)
    // A pick left from before doesn't count without the WIS saves
    expect(classSaveProficiencies(ranger(['str', 'dex'], 'int'))).toEqual({ wis: 'Iron Mind' })
    const samurai = makeChar([{ classSlug: 'fighter', subclassSlug: 'samurai', level: 7 }], {}, { saveProficiencies: ['str', 'con', 'wis'], featuresChosen: [{ key: 'elegant-courtier', value: ['cha'] }] })
    expect(classSaveProficiencies(samurai)).toEqual({ cha: 'Elegant Courtier' })
    expect(classSaveProficiencies({ ...samurai, classes: [{ ...samurai.classes[0], level: 6 }] })).toEqual({})
  })
  it('adds the subclass features that put an ability on initiative (XGtE)', () => {
    // Dread Ambusher (Gloom Stalker 3): WIS
    expect(initiativeBonus(makeChar([{ classSlug: 'ranger', subclassSlug: 'gloom-stalker', level: 3 }], { dex: 14, wis: 16 }))).toBe(2 + 3)
    expect(initiativeBonus(makeChar([{ classSlug: 'ranger', subclassSlug: 'gloom-stalker', level: 2 }], { dex: 14, wis: 16 }))).toBe(2)
    // Rakish Audacity (Swashbuckler 3): CHA
    expect(initiativeBonus(makeChar([{ classSlug: 'rogue', subclassSlug: 'swashbuckler', level: 3 }], { dex: 16, cha: 14 }))).toBe(3 + 2)
    // Tactical Wit (War Magic 2) and Temporal Awareness (Chronurgy 2): INT
    expect(initiativeBonus(makeChar([{ classSlug: 'wizard', subclassSlug: 'war-magic', level: 2 }], { dex: 12, int: 18 }))).toBe(1 + 4)
    expect(initiativeBonus(makeChar([{ classSlug: 'wizard', subclassSlug: 'chronurgy', level: 2 }], { int: 16 }))).toBe(0 + 3)
    // A negative modifier isn't taken
    expect(initiativeBonus(makeChar([{ classSlug: 'rogue', subclassSlug: 'swashbuckler', level: 3 }], { dex: 14, cha: 8 }))).toBe(2)
  })
})

describe('spellcasting numbers', () => {
  it('works out save DC and attack from the casting ability', () => {
    const c = makeChar([{ classSlug: 'wizard', level: 5 }], { int: 18 })
    expect(spellSaveDC(c, 'wizard', content())).toBe(8 + 3 + 4)
    expect(spellAttackBonus(c, 'wizard', content())).toBe(3 + 4)
  })
  it('lets an Eldritch Knight cast with INT', () => {
    const c = makeChar([{ classSlug: 'fighter', subclassSlug: 'eldritch-knight', level: 3 }], { int: 16 })
    expect(spellSaveDC(c, 'fighter', content())).toBe(8 + 2 + 3)
  })
})

describe('class features with numbers', () => {
  it('scales sneak attack, monk speed and the paladin aura', () => {
    expect(sneakAttackDice(makeChar([{ classSlug: 'rogue', level: 5 }]))).toBe(3)
    expect(monkSpeedBonus(makeChar([{ classSlug: 'monk', level: 6 }]))).toBe(15)
    expect(paladinAuraBonus(makeChar([{ classSlug: 'paladin', level: 5 }], { cha: 18 }))).toBe(0)
    expect(paladinAuraBonus(makeChar([{ classSlug: 'paladin', level: 6 }], { cha: 18 }))).toBe(4)
    expect(paladinAuraBonus(makeChar([{ classSlug: 'paladin', level: 6 }], { cha: 8 }))).toBe(1)
  })
})

describe('class resources', () => {
  it('gives barbarians the PHB number of rages, unlimited at 20', () => {
    const rages = [1, 3, 6, 12, 17].map(l => resource(makeChar([{ classSlug: 'barbarian', level: l }]), 'rage-uses')?.max)
    expect(rages).toEqual([2, 3, 4, 5, 6])
    expect(resource(makeChar([{ classSlug: 'barbarian', level: 20 }]), 'rage-uses')?.max).toBeNull()
  })
  it("doesn't hand a barbarian another class's resources", () => {
    const keys = deriveClassResources(makeChar([{ classSlug: 'barbarian', level: 6 }])).map(r => r.key)
    expect(keys).not.toContain('bardic-inspiration')
  })
  it('bases Bardic Inspiration on CHA and lets it come back on a short rest from level 5', () => {
    const b4 = resource(makeChar([{ classSlug: 'bard', level: 4 }], { cha: 16 }), 'bardic-inspiration')
    const b5 = resource(makeChar([{ classSlug: 'bard', level: 5 }], { cha: 16 }), 'bardic-inspiration')
    expect(b4).toMatchObject({ max: 3, recharge: 'long', display: 'd6' })
    expect(b5).toMatchObject({ max: 3, recharge: 'short', display: 'd8' })
    expect(resource(makeChar([{ classSlug: 'bard', level: 1 }], { cha: 8 }), 'bardic-inspiration')?.max).toBe(1)
  })
  it('gives ki and sorcery points equal to class level', () => {
    expect(resource(makeChar([{ classSlug: 'monk', level: 6 }]), 'ki-points')?.max).toBe(6)
    expect(resource(makeChar([{ classSlug: 'sorcerer', level: 5 }]), 'sorcery-points')?.max).toBe(5)
  })
  it('makes Lay on Hands a pool of 5 × paladin level', () => {
    expect(resource(makeChar([{ classSlug: 'paladin', level: 6 }]), 'lay-on-hands')?.max).toBe(30)
  })
  it('gives a Battle Master 4, 5, then 6 superiority dice', () => {
    const dice = [3, 7, 15].map(l => resource(makeChar([{ classSlug: 'fighter', subclassSlug: 'battle-master', level: l }]), 'superiority-dice')?.max)
    expect(dice).toEqual([4, 5, 6])
  })
  it('gives a cleric 1, 2, then 3 Channel Divinity uses', () => {
    const uses = [2, 6, 18].map(l => resource(makeChar([{ classSlug: 'cleric', level: l }]), 'channel-divinity')?.max)
    expect(uses).toEqual([1, 2, 3])
  })
  it('counts what is left from the saved counter, full when none is saved', () => {
    const fresh = makeChar([{ classSlug: 'monk', level: 4 }])
    const spent = makeChar([{ classSlug: 'monk', level: 4 }], {}, { classResources: { 'ki-points': 1 } })
    expect(resource(fresh, 'ki-points')?.current).toBe(4)
    expect(resource(spent, 'ki-points')?.current).toBe(1)
  })
})

describe('limited uses from later books', () => {
  const uses = (c: Character) => Object.fromEntries(deriveClassResources(c).map(r => [r.key, r.max]))

  it("Tasha's optional features count only when taken: Favored Foe PB/LR, Harness Divine Power 1/2/3", () => {
    const ranger = makeChar([{ classSlug: 'ranger', level: 10 }])
    expect(uses(ranger)['favored-foe']).toBeUndefined()
    ranger.featuresChosen = [{ key: 'optional-features', value: ['ranger:favored-foe', 'ranger:natures-veil', 'ranger:deft-explorer'] }]
    expect(uses(ranger)).toMatchObject({ 'favored-foe': 4, 'natures-veil': 4, tireless: 4 })
    const cleric = makeChar([{ classSlug: 'cleric', level: 6, subclassSlug: 'life' }], {}, { featuresChosen: [{ key: 'optional-features', value: ['cleric:harness-divine-power'] }] })
    expect(uses(cleric)['harness-divine-power']).toBe(2)
    const paladin = makeChar([{ classSlug: 'paladin', level: 15, subclassSlug: 'devotion' }], {}, { featuresChosen: [{ key: 'optional-features', value: ['paladin:harness-divine-power'] }] })
    expect(uses(paladin)['harness-divine-power']).toBe(3)
  })

  it('Pact of the Talisman and the talisman invocations use the proficiency bonus', () => {
    const warlock = makeChar([{ classSlug: 'warlock', level: 12, subclassSlug: 'fiend' }], {}, {
      featuresChosen: [{ key: 'pact-boon', value: 'talisman' }, { key: 'invocations', value: ['bond-of-the-talisman', 'protection-of-the-talisman', 'tomb-of-levistus'] }],
    })
    expect(uses(warlock)).toMatchObject({ 'pact-talisman': 4, 'inv-bond-of-the-talisman': 4, 'inv-protection-of-the-talisman': 4, 'inv-tomb-of-levistus': 1 })
  })

  it("the new subclasses' uses: Form of Dread, Breath of the Dragon, Drake Companion, Lunar Embodiment", () => {
    expect(uses(makeChar([{ classSlug: 'warlock', level: 5, subclassSlug: 'undead' }]))['form-of-dread']).toBe(3)
    expect(uses(makeChar([{ classSlug: 'monk', level: 6, subclassSlug: 'ascendant-dragon' }]))).toMatchObject({ 'breath-of-the-dragon': 3, 'wings-unfurled': 3 })
    expect(uses(makeChar([{ classSlug: 'ranger', level: 11, subclassSlug: 'drakewarden' }]))).toMatchObject({ 'drake-companion': 1, 'drakes-breath': 1 })
    expect(uses(makeChar([{ classSlug: 'sorcerer', level: 1, subclassSlug: 'lunar-sorcery' }]))['lunar-embodiment']).toBe(1)
    expect(uses(makeChar([{ classSlug: 'sorcerer', level: 6, subclassSlug: 'lunar-sorcery' }]))['lunar-embodiment']).toBe(3)
  })
})

describe('level up and limited uses', () => {
  const uses = (cls: string, level: number) => deriveClassResources(makeChar([{ classSlug: cls, level }]))
  it('gives a spent pool the increase in its maximum', () => {
    // Ki 4 → 5 at monk 5: a monk with all 4 has 5, one with 2 left has 3
    expect(raiseResources({ 'ki-points': 4 }, uses('monk', 4), uses('monk', 5))).toEqual({ 'ki-points': 5 })
    expect(raiseResources({ 'ki-points': 2 }, uses('monk', 4), uses('monk', 5))).toEqual({ 'ki-points': 3 })
    // Lay on Hands 20 → 25
    expect(raiseResources({ 'lay-on-hands': 7 }, uses('paladin', 4), uses('paladin', 5))).toEqual({ 'lay-on-hands': 12 })
  })
  it('leaves full (missing) counts and unchanged maximums alone', () => {
    expect(raiseResources({}, uses('monk', 4), uses('monk', 5))).toEqual({})
    expect(raiseResources({ 'ki-points': 1 }, uses('monk', 5), uses('monk', 5))).toEqual({ 'ki-points': 1 })
  })
})

describe('subclass trackers at the books’ levels, maximums and rests', () => {
  const res = (cls: string, sub: string, level: number, scores: Parameters<typeof makeChar>[1] = {}) =>
    Object.fromEntries(deriveClassResources(makeChar([{ classSlug: cls, subclassSlug: sub, level }], scores)).map(r => [r.key, r]))
  it('Runic Shield is the Rune Knight fighter’s, from 7th level (TCoE p.45)', () => {
    expect(res('fighter', 'rune-knight', 7)['runic-shield']?.max).toBe(3)
    expect(res('fighter', 'rune-knight', 6)['runic-shield']).toBeUndefined()
    expect(res('fighter', 'rune-knight', 10)['giants-might'].display).toContain('1d8')
  })
  it('Path of the Beast: Infectious Fury at 10, Call the Hunt at 14 (TCoE p.24)', () => {
    expect(res('barbarian', 'beast', 9)['infectious-fury']).toBeUndefined()
    expect(res('barbarian', 'beast', 10)['infectious-fury']).toBeDefined()
    expect(res('barbarian', 'beast', 13)['call-the-hunt']).toBeUndefined()
    expect(res('barbarian', 'beast', 14)['call-the-hunt']).toBeDefined()
  })
  it('levels: Sentinel at Death’s Door 6, Walker in Dreams 14, Psychic Veil 13, Wind Soul 18, Fey Reinforcements 11, Arcane Jolt 9', () => {
    expect(res('cleric', 'grave', 5)['sentinel-at-deaths-door']).toBeUndefined()
    expect(res('cleric', 'grave', 6)['sentinel-at-deaths-door']).toBeDefined()
    expect(res('druid', 'dreams', 13)['walker-in-dreams']).toBeUndefined()
    expect(res('rogue', 'soulknife', 12)['psychic-veil']).toBeUndefined()
    expect(res('sorcerer', 'storm', 17)['wind-soul']).toBeUndefined()
    expect(res('ranger', 'fey-wanderer', 10)['fey-reinforcements']).toBeUndefined()
    expect(res('artificer', 'battle-smith', 8)['arcane-jolt']).toBeUndefined()
    expect(res('artificer', 'battle-smith', 15)['arcane-jolt'].display).toBe('4d6')
  })
  it('maximums: proficiency bonus for Cosmic Omen, Cauterizing Flames, Wails from the Grave and Swarming Dispersal; WIS for Hunter’s Sense', () => {
    expect(res('druid', 'stars', 10, { wis: 18 })['cosmic-omen'].max).toBe(4)
    expect(res('druid', 'wildfire', 10, { wis: 18 })['cauterizing-flames'].max).toBe(4)
    expect(res('rogue', 'phantom', 9, { wis: 8 })['wails-from-grave'].max).toBe(4)
    expect(res('ranger', 'swarmkeeper', 17)['swarming-dispersal'].max).toBe(6)
    expect(res('ranger', 'monster-slayer', 3, { wis: 16 })['hunters-sense']).toMatchObject({ max: 3, recharge: 'long' })
    expect(res('cleric', 'twilight', 1, { wis: 18 })['eyes-of-night'].max).toBe(1)
    expect([3, 6, 15].map(l => res('artificer', 'alchemist', l, { int: 18 })['experimental-elixir'].max)).toEqual([1, 2, 3])
    expect(res('fighter', 'arcane-archer', 18)['arcane-shot'].max).toBe(2)
  })
  it('a short or long rest brings back Unbreakable Majesty, Mantle of Whispers, Ethereal Step, Dark Delirium and Arcane Abeyance', () => {
    expect(res('bard', 'glamour', 14)['unbreakable-majesty'].recharge).toBe('short')
    expect(res('bard', 'whispers', 6)['mantle-of-whispers'].recharge).toBe('short')
    expect(res('ranger', 'horizon-walker', 7)['ethereal-step'].recharge).toBe('short')
    expect(res('warlock', 'archfey', 14)['dark-delirium'].recharge).toBe('short')
    expect(res('wizard', 'chronurgy', 10)['arcane-abeyance'].recharge).toBe('short')
  })
  it('Eldritch Cannon: one creation a long rest, even at 15th level (more take a spell slot) (TCoE p.18)', () => {
    expect(res('artificer', 'artillerist', 3)['eldritch-cannon'].max).toBe(1)
    expect(res('artificer', 'artillerist', 15)['eldritch-cannon'].max).toBe(1)
  })
  it('Chemical Mastery casts Greater Restoration and Heal once each a long rest (TCoE p.15)', () => {
    expect(res('artificer', 'alchemist', 15)['chemical-mastery']).toMatchObject({ max: 2, recharge: 'long' })
  })
  it("Armorer's Defensive Field: PB uses a long rest, artificer level temporary HP, on the Armor Model card (TCoE p.17)", () => {
    const field = res('artificer', 'armorer', 9)['defensive-field']
    expect(field).toMatchObject({ max: 4, recharge: 'long' })
    expect(field.display).toContain('9 temporary HP')
    expect(resourceMatchesFeature(field, 'Armor Model')).toBe(true)
  })
  it("The Guardian's trackers go once an Armorer picks the Infiltrator model (TCoE p.17)", () => {
    const armorer = (model?: string) => Object.fromEntries(deriveClassResources(makeChar(
      [{ classSlug: 'artificer', subclassSlug: 'armorer', level: 15 }], {},
      model ? { featuresChosen: [{ key: 'armorer-model', value: [model] }] } : {},
    )).map(r => [r.key, r]))
    for (const keys of [armorer(), armorer('guardian')]) {
      expect(keys['defensive-field']).toBeDefined()
      expect(keys['perfected-armor']).toBeDefined()
    }
    expect(armorer('infiltrator')['defensive-field']).toBeUndefined()
    expect(armorer('infiltrator')['perfected-armor']).toBeUndefined()
  })
  it('Wind Soul comes back on a short rest and lifts 3 + CHA creatures (XGtE p.52)', () => {
    const wind = res('sorcerer', 'storm', 18, { cha: 18 })['wind-soul']
    expect(wind.recharge).toBe('short')
    expect(wind.display).toContain('7 creatures')
  })
  it('Convergent Future has no use limit, only exhaustion (EGtW p.185)', () => {
    expect(res('wizard', 'chronurgy', 14, { int: 18 })['convergent-future']).toBeUndefined()
  })
  it('Flurry of Healing and Harm and Misty Wanderer: WIS uses a long rest (TCoE p.50, p.59)', () => {
    expect(res('monk', 'mercy', 10, { wis: 16 })['flurry-of-healing-and-harm']).toBeUndefined()
    expect(res('monk', 'mercy', 11, { wis: 16 })['flurry-of-healing-and-harm']).toMatchObject({ max: 3, recharge: 'long' })
    expect(res('ranger', 'fey-wanderer', 14, { wis: 16 })['misty-wanderer']).toBeUndefined()
    expect(res('ranger', 'fey-wanderer', 15, { wis: 16 })['misty-wanderer']).toMatchObject({ max: 3, recharge: 'long' })
  })
  it("Psi Warrior's once-a-rest powers and Soulknife's Rend Mind (TCoE p.43, p.63)", () => {
    const psi = res('fighter', 'psi-warrior', 18)
    expect(psi['telekinetic-movement'].recharge).toBe('short')
    expect(psi['psi-powered-leap'].recharge).toBe('short')
    expect(resourceMatchesFeature(psi['psi-powered-leap'], 'Telekinetic Adept')).toBe(true)
    expect(psi['bulwark-of-force'].recharge).toBe('long')
    expect(psi['telekinetic-master'].recharge).toBe('long')
    expect(res('fighter', 'psi-warrior', 14)['bulwark-of-force']).toBeUndefined()
    expect(res('rogue', 'soulknife', 16)['rend-mind']).toBeUndefined()
    expect(res('rogue', 'soulknife', 17)['rend-mind'].max).toBe(1)
  })
})
