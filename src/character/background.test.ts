import { describe, it, expect } from 'vitest'
import { BACKGROUND_VARIANT_KEY, applyBackgroundVariant, characterBackground } from './background'
import { content } from '../test/fixtures'

const data = content()
const bg = (slug: string) => data.backgrounds.find(b => b.slug === slug)!

describe('backgrounds as the books have them', () => {
  it('every background has its feature, with the text from its page', () => {
    for (const b of data.backgrounds) {
      expect(b.feature.name, b.slug).not.toBe('')
      expect(b.feature.description.length, `${b.slug}: ${b.feature.name}`).toBeGreaterThan(20)
    }
    // Names the app used to make up
    expect(bg('golgari-agent').feature.name).toBe('Undercity Paths')
    expect(bg('simic-scientist').feature.name).toBe('Researcher')
    expect(bg('faceless').feature.name).toBe('Dual Personalities')
    expect(bg('plaintiff').feature.name).toBe('Legalese')
    expect(bg('wildspacer').feature.description).toMatch(/Tough feat/)
  })

  it('a background whose page lists more than one feature shows them all (Ravnica guild spells, the astral drifter)', () => {
    expect(bg('golgari-agent').extraFeatures.map(f => f.name)).toEqual(['Golgari Guild Spells'])
    expect(bg('astral-drifter').feature.name).toBe('Divine Contact')
    expect(bg('astral-drifter').extraFeatures[0].description).toMatch(/20d6 years older/)
  })

  it('backgrounds that give a feat say which (the Rewarded and Ruined offer a choice)', () => {
    expect(bg('knight-of-solamnia').grantsFeat).toEqual({ slugs: ['squire-of-solamnia'] })
    expect(bg('astral-drifter').grantsFeat).toEqual({ slugs: ['magic-initiate'], choice: 'cleric' })
    expect(bg('lorehold-student').grantsFeat).toEqual({ slugs: ['strixhaven-initiate'], choice: 'lorehold' })
    expect(bg('rewarded').grantsFeat?.slugs).toEqual(['lucky', 'magic-initiate', 'skilled'])
    expect(bg('ruined').grantsFeat?.slugs).toEqual(['alert', 'skilled', 'tough'])
  })

  it('backgrounds that let you choose skills say which (VRGtR Investigator: two of Insight, Investigation, Perception)', () => {
    expect(bg('investigator').skillProficiencies).toEqual([])
    expect(bg('investigator').skillChoices).toEqual({ count: 2, from: ['insight', 'investigation', 'perception'] })
    expect(bg('faction-agent').skillProficiencies).toEqual(['insight'])
    expect(bg('faction-agent').skillChoices?.count).toBe(1)
    expect(bg('rewarded').toolProficiencies).toEqual(['One gaming set of your choice'])
  })

  it('"X, plus one from among A, B, C" gives X and a choice, not all of them (SCAG, CoS)', () => {
    expect(bg('knight-of-the-order')).toMatchObject({ skillProficiencies: ['persuasion'], skillChoices: { count: 1, from: ['arcana', 'history', 'nature', 'religion'] } })
    expect(bg('inheritor')).toMatchObject({ skillProficiencies: ['survival'], skillChoices: { count: 1, from: ['arcana', 'history', 'religion'] } })
    expect(bg('cloistered-scholar')).toMatchObject({ skillProficiencies: ['history'], skillChoices: { count: 1, from: ['arcana', 'nature', 'religion'] } })
    expect(bg('urban-bounty-hunter')).toMatchObject({ skillProficiencies: [], skillChoices: { count: 2, from: ['deception', 'insight', 'persuasion', 'stealth'] } })
    expect(bg('haunted-one')).toMatchObject({ skillProficiencies: [], skillChoices: { count: 2, from: ['arcana', 'investigation', 'religion', 'survival'] } })
  })

  it('starting gold comes from the equipment line (PHB p.127, SCAG p.148, AI p.46)', () => {
    expect(bg('acolyte').startingGold).toBe(15)
    expect(bg('hermit').startingGold).toBe(5)
    expect(bg('far-traveler').startingGold).toBe(5)
    expect(bg('clan-crafter').startingGold).toBe(5)  // not the gem worth 10 gp
    expect(bg('plaintiff').startingGold).toBe(20)
    expect(bg('orzhov-representative').startingGold).toBe(10)  // 1 pp
  })

  it('the suggested characteristics tables are filled in', () => {
    expect(bg('criminal').personalityTraits).toHaveLength(8)
    expect(bg('criminal').ideals[0]).toMatch(/^Honor\./)
    expect(bg('fisher').bonds.length).toBeGreaterThan(0)
  })

  it('guild and college spells join a spellcaster’s list, and every one exists', () => {
    const have = new Set(data.spells.map(s => s.slug))
    expect(bg('golgari-agent').expandedSpells?.find(l => l.level === 0)?.spells).toEqual(['dancing-lights', 'spare-the-dying'])
    expect(bg('prismari-student').expandedSpells?.find(l => l.level === 3)?.spells).toEqual(['haste', 'water-walk'])
    for (const b of data.backgrounds) for (const l of b.expandedSpells ?? []) for (const s of l.spells) expect(have, `${b.slug}: ${s}`).toContain(s)
  })
})

describe('background variants (PHB p.130–139, SCAG p.145)', () => {
  it('the city watch’s Investigator has Investigation instead of Athletics', () => {
    expect(applyBackgroundVariant(bg('city-watch'), 'investigator').skillProficiencies).toEqual(['insight', 'investigation'])
  })

  it('the Guild Merchant swaps the artisan’s tools for navigator’s tools and a mule and cart, or for a language', () => {
    const tools = applyBackgroundVariant(bg('guild-artisan'), 'guild-merchant')
    expect(tools.toolProficiencies).toEqual(["Navigator's tools"])
    expect(tools.startingEquipment.slice(0, 2)).toEqual(['A mule', 'A cart'])
    const lang = applyBackgroundVariant(bg('guild-artisan'), 'guild-merchant-language')
    expect(lang.toolProficiencies).toEqual([])
    expect(lang.languages).toBe(bg('guild-artisan').languages + 1)
  })

  it('a knight and a pirate take a different feature, with its text', () => {
    const knight = applyBackgroundVariant(bg('noble'), 'knight')
    expect(knight.feature.name).toBe('Retainers')
    expect(knight.feature.description).toMatch(/three retainers/)
    const pirate = applyBackgroundVariant(bg('sailor'), 'pirate')
    expect(pirate.feature.name).toBe('Bad Reputation')
    expect(pirate.feature.description).toMatch(/people are afraid of you/)
  })

  it('the gladiator’s unusual weapon replaces the musical instrument', () => {
    const g = applyBackgroundVariant(bg('entertainer'), 'gladiator')
    expect(g.startingEquipment[0]).toMatch(/unusual weapon/)
    expect(g.startingEquipment.some(e => /musical instrument/i.test(e))).toBe(false)
  })

  it('a character’s background has their variant; without one it’s unchanged', () => {
    const char = { backgroundSlug: 'city-watch', featuresChosen: [{ key: BACKGROUND_VARIANT_KEY, value: 'investigator' }] }
    expect(characterBackground(data.backgrounds, char)?.skillProficiencies).toContain('investigation')
    expect(characterBackground(data.backgrounds, { backgroundSlug: 'city-watch', featuresChosen: [] })?.skillProficiencies).toContain('athletics')
  })
})
