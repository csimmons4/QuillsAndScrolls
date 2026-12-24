import { describe, it, expect } from 'vitest'
import { SUBCLASS_CHOICES, subclassChoiceEffects, subclassChoicesOf, kenseiWeapons } from './subclassChoices'
import { CLASS_OPTIONS, GENIE_KIND_SPELLS, cantripsKnownAt, spellProgression, subclassExpandedSpells } from './classData'
import { deriveClassResources } from '../character/derive'
import { effectiveCharOf, featSlugsOf, itemBonusesOf, skillCharOf } from '../character/vitals'
import { withFeatProficiencies } from '../character/featProficiencies'
import { fightingStyles, isMonkWeapon } from '../routes/sheet/helpers'
import { content, makeChar } from '../test/fixtures'

const data = content()
const char = (classSlug: string, subclassSlug: string | undefined, level: number, chosen: Record<string, string[] | string> = {}) =>
  makeChar([{ classSlug, subclassSlug, level }], {}, { featuresChosen: Object.entries(chosen).map(([key, value]) => ({ key, value })) })
const counts = (c: ReturnType<typeof char>) => Object.fromEntries(subclassChoicesOf(c).map(o => [o.choice.key, o.count]))

describe('subclass choices (PHB, XGtE, TCoE, SCAG)', () => {
  it('each applies from its level, growing where the book says', () => {
    expect(counts(char('monk', 'kensei', 2))).toEqual({})
    expect(counts(char('monk', 'kensei', 3))).toEqual({ 'kensei-weapons': 2, 'kensei-brush': 1 })
    expect(counts(char('monk', 'kensei', 6))).toEqual({ 'kensei-weapons': 3, 'kensei-brush': 1 })
    expect(counts(char('monk', 'kensei', 17))).toEqual({ 'kensei-weapons': 5, 'kensei-brush': 1 })
    expect(counts(char('fighter', 'arcane-archer', 10))).toMatchObject({ 'arcane-shots': 4, 'arcane-archer-lore-skill': 1, 'arcane-archer-lore-cantrip': 1 })
    expect(counts(char('fighter', 'arcane-archer', 18))['arcane-shots']).toBe(6)
    expect(counts(char('cleric', 'knowledge', 1))).toEqual({ 'knowledge-skills': 2, 'knowledge-languages': 2 })
    expect(counts(char('sorcerer', 'divine-soul', 1))).toEqual({ 'divine-soul-affinity': 1 })
    expect(counts(char('bard', 'swords', 3))).toEqual({ 'fighting-style-swords': 1 })
    // a fighting style or a pact boon in place of a subclass
    expect(counts(char('ranger', undefined, 2, { 'fighting-style-ranger': 'superior-technique' }))).toEqual({ 'superior-technique-maneuver': 1 })
    expect(counts(char('warlock', 'fiend', 3, { 'pact-boon': 'tome' }))).toEqual({ 'tome-cantrips': 3 })
    expect(counts(char('warlock', 'fiend', 3, { 'pact-boon': 'blade' }))).toEqual({})
  })

  it('Iron Mind and Elegant Courtier ask for INT or CHA saves only when WIS saves are had already', () => {
    const ranger = makeChar([{ classSlug: 'ranger', subclassSlug: 'gloom-stalker', level: 7 }], {}, { saveProficiencies: ['str', 'dex'] })
    expect(counts(ranger)).toEqual({})
    // A cleric's WIS saves, or Resilient (Wisdom)'s
    expect(counts({ ...ranger, saveProficiencies: ['str', 'dex', 'wis'] })).toEqual({ 'iron-mind': 1 })
    expect(counts({ ...ranger, saveProficiencies: ['wis'], classes: [{ ...ranger.classes[0], level: 6 }] })).toEqual({})
    // the choice doesn't come with another subclass, or without the saves known
    expect(counts(makeChar([{ classSlug: 'ranger', subclassSlug: 'hunter', level: 7 }], {}, { saveProficiencies: ['wis'] }))).toEqual({})
    expect(subclassChoicesOf({ featuresChosen: [], classes: ranger.classes })).toEqual([])
    expect(counts(makeChar([{ classSlug: 'fighter', subclassSlug: 'samurai', level: 7 }], {}, { saveProficiencies: ['wis'] }))).toEqual({ 'samurai-proficiency': 1, 'elegant-courtier': 1 })
  })

  it('the Tiger aspect’s two skills, only with the Tiger as the aspect, count without being stored', () => {
    expect(counts(char('barbarian', 'totem-warrior', 6, { 'totem-aspect': 'bear' }))).toEqual({})
    expect(counts(char('barbarian', 'totem-warrior', 6, { 'totem-aspect': 'tiger' }))).toEqual({ 'tiger-aspect-skills': 2 })
    const c = char('barbarian', 'totem-warrior', 6, { 'totem-aspect': 'tiger', 'tiger-aspect-skills': ['stealth', 'survival'] })
    const items = itemBonusesOf(c, data)
    expect(skillCharOf(c, effectiveCharOf(c, items, {}), data, featSlugsOf(c), items).skillProficiencies).toEqual(expect.arrayContaining(['stealth', 'survival']))
    expect(c.skillProficiencies).not.toContain('stealth')
  })

  it('every spell a choice names exists, and every choice names its subclass', () => {
    const slugs = new Set(data.spells.map(s => s.slug))
    for (const c of SUBCLASS_CHOICES) {
      for (const o of c.options ?? []) if (o.spell) expect(slugs.has(o.spell.slug), o.spell.slug).toBe(true)
      if (c.kind === 'cantrip') for (const s of c.from ?? []) expect(slugs.has(s), s).toBe(true)
      if (c.subclassSlug) expect(CLASS_OPTIONS[c.classSlug]?.subclasses.some(s => s.slug === c.subclassSlug), `${c.classSlug}:${c.subclassSlug}`).toBe(true)
    }
    for (const s of Object.values(GENIE_KIND_SPELLS).flat()) expect(slugs.has(s), s).toBe(true)
  })

  it('Blessings of Knowledge: two skills with expertise and two languages, counted without being stored', () => {
    const c = char('cleric', 'knowledge', 1, { 'knowledge-skills': ['arcana', 'history'], 'knowledge-languages': ['Draconic', 'Elvish'] })
    const items = itemBonusesOf(c, data)
    const skills = skillCharOf(c, effectiveCharOf(c, items, {}), data, featSlugsOf(c), items)
    expect(skills.skillProficiencies).toEqual(expect.arrayContaining(['arcana', 'history']))
    expect(skills.skillExpertise).toEqual(expect.arrayContaining(['arcana', 'history']))
    expect(withFeatProficiencies(c, data.feats, []).languages).toEqual(expect.arrayContaining(['Draconic', 'Elvish']))
    expect(c.skillProficiencies).not.toContain('arcana')
  })

  it('Divine Soul: the cleric list joins the sorcerer’s, and the affinity teaches its spell', () => {
    const list = subclassExpandedSpells('sorcerer', 'divine-soul', data.spells)
    expect(list).toEqual(expect.arrayContaining(['cure-wounds', 'spiritual-weapon', 'guidance', 'spirit-guardians']))
    expect(subclassExpandedSpells('sorcerer', 'draconic', data.spells)).toEqual([])
    const fx = subclassChoiceEffects(char('sorcerer', 'divine-soul', 1, { 'divine-soul-affinity': ['law'] }))
    expect(fx.spells).toEqual([{ slug: 'bless', name: 'Bless', level: 1, source: 'Divine Magic', ability: 'cha' }])
  })

  it('a Genie patron’s kind adds its five spells', () => {
    expect(subclassExpandedSpells('warlock', 'genie')).not.toContain('fireball')
    expect(subclassExpandedSpells('warlock', 'genie', [], [{ key: 'genie-kind', value: ['efreeti'] }])).toEqual(expect.arrayContaining(['detect-evil-and-good', 'burning-hands', 'fireball', 'flame-strike']))
  })

  it('Kensei weapons are proficient and count as monk weapons, a longbow included', () => {
    const c = char('monk', 'kensei', 3, { 'kensei-weapons': ['Longsword', 'Longbow'] })
    expect(kenseiWeapons(c)).toEqual(['Longsword', 'Longbow'])
    const longbow = data.items.find(i => i.slug === 'longbow')!.weaponStats!
    expect(isMonkWeapon(c, longbow, 'longbow')).toBe(true)
    expect(isMonkWeapon(char('monk', 'open-hand', 3), longbow, 'longbow')).toBe(false)
    expect(withFeatProficiencies(c, data.feats, []).weaponProficiencies).toEqual(expect.arrayContaining(['Longsword', 'Longbow']))
  })

  it('College of Swords’ style is a fighting style; Superior Technique brings a d6 superiority die', () => {
    expect(fightingStyles(char('bard', 'swords', 3, { 'fighting-style-swords': ['dueling'] })).has('dueling')).toBe(true)
    const st = deriveClassResources(char('fighter', undefined, 1, { 'fighting-style': 'superior-technique' }))
    expect(st.find(r => r.key === 'superior-technique')).toMatchObject({ max: 1, recharge: 'short' })
    expect(deriveClassResources(char('fighter', undefined, 1, { 'fighting-style': 'defense' })).some(r => r.key === 'superior-technique')).toBe(false)
  })

  it('bonus cantrips: Circle of the Land’s at 2nd counts, Light Domain gets Light', () => {
    expect(cantripsKnownAt(spellProgression('druid', 'land'), 1)).toBe(2)
    expect(cantripsKnownAt(spellProgression('druid', 'land'), 2)).toBe(3)
    expect(cantripsKnownAt(spellProgression('druid', 'land'), 4)).toBe(4)
    expect(cantripsKnownAt(spellProgression('druid', 'moon'), 2)).toBe(2)
    expect(CLASS_OPTIONS.cleric.subclasses.find(s => s.slug === 'light')!.grantedSpells).toEqual(expect.arrayContaining([expect.objectContaining({ slug: 'light', level: 0 })]))
  })

  it("Master of Intrigue's gaming set and languages, Way of the Brush's tool, Otherworldly Glamour's skill (XGtE p.46, p.34; TCoE p.59)", () => {
    const mastermind = char('rogue', 'mastermind', 3, { 'mastermind-gaming-set': ['Dice set'], 'mastermind-languages': ['Elvish', 'Dwarvish'] })
    expect(counts(mastermind)).toMatchObject({ 'mastermind-gaming-set': 1, 'mastermind-languages': 2 })
    const fx = subclassChoiceEffects(mastermind)
    expect(fx.tools).toEqual([{ name: 'Dice set', source: 'Master of Intrigue' }])
    expect(fx.languages.map(l => l.name)).toEqual(['Elvish', 'Dwarvish'])
    expect(SUBCLASS_CHOICES.find(c => c.key === 'mastermind-gaming-set')?.gaming).toBe(true)
    expect(subclassChoiceEffects(char('monk', 'kensei', 3, { 'kensei-brush': ["Painter's supplies"] })).tools.map(t => t.name)).toEqual(["Painter's supplies"])
    expect(SUBCLASS_CHOICES.find(c => c.key === 'kensei-brush')?.from).toEqual(["Calligrapher's supplies", "Painter's supplies"])
    const fey = char('ranger', 'fey-wanderer', 3, { 'otherworldly-glamour': ['persuasion'] })
    const feyItems = itemBonusesOf(fey, data)
    expect(skillCharOf(fey, effectiveCharOf(fey, feyItems, {}), data, featSlugsOf(fey), feyItems).skillProficiencies).toContain('persuasion')
    expect(counts(char('ranger', 'fey-wanderer', 2))).toEqual({})
  })
})
