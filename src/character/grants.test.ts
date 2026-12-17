import { describe, it, expect } from 'vitest'
import { featUnmet } from '../components/FeatPicker'
import { FEAT_ABILITY_KEY, FEAT_CHOICE_KEY, FEAT_PICKS_KEY, featEntries, resolveFeatGrants, withFeatClassChoice } from './grants'
import { featAbilityOptions, featChoicesOf, featPickCount, featPicksOf, featResources, featSpellAbility, featWithChoice, sumFeatBonuses } from './featBonuses'
import { featSlugsOf } from './vitals'
import { content, makeChar } from '../test/fixtures'

const data = content()
const feat = (slug: string) => data.feats.find(f => f.slug === slug)!
const offered = (slug: string, cls?: string) => {
  const f = cls ? withFeatClassChoice(feat(slug), cls) : feat(slug)
  return resolveFeatGrants(f, data.spells).flatMap(p => p.kind === 'spells' ? p.fromSpells : [])
}

describe('feat spell choices', () => {
  it('Fey Touched offers 1st-level divination and enchantment spells (TCoE p.79)', () => {
    const spells = offered('fey-touched')
    expect(new Set(spells.map(s => s.school.toLowerCase()))).toEqual(new Set(['divination', 'enchantment']))
    expect(spells.every(s => s.level === 1)).toBe(true)
    expect(spells.map(s => s.slug)).toEqual(expect.arrayContaining(['bless', 'detect-magic']))
  })

  it('Shadow Touched offers 1st-level illusion and necromancy spells (TCoE p.80)', () => {
    const spells = offered('shadow-touched')
    expect(new Set(spells.map(s => s.school.toLowerCase()))).toEqual(new Set(['illusion', 'necromancy']))
    expect(spells.map(s => s.slug)).toEqual(expect.arrayContaining(['silent-image', 'inflict-wounds']))
  })

  it('Spell Sniper offers only cantrips that make an attack roll (PHB p.170)', () => {
    const spells = offered('spell-sniper', 'wizard')
    expect(spells.map(s => s.slug)).toEqual(expect.arrayContaining(['fire-bolt', 'ray-of-frost']))
    expect(spells.map(s => s.slug)).not.toContain('mage-hand')
    expect(spells.every(s => s.level === 0 && !!s.attackRoll)).toBe(true)
  })
})

describe('feats from later books', () => {
  const prompts = (slug: string, choice: string) => resolveFeatGrants(withFeatClassChoice(feat(slug), choice), data.spells)

  it('Strixhaven Initiate offers nothing until a college is chosen, then two of its three cantrips and a 1st-level spell from its two classes', () => {
    expect(resolveFeatGrants(feat('strixhaven-initiate'), data.spells)).toEqual([])
    const [cantrips, spells] = prompts('strixhaven-initiate', 'lorehold')
    expect(cantrips.count).toBe(2)
    expect(cantrips.fromSpells.map(s => s.slug).sort()).toEqual(['light', 'sacred-flame', 'thaumaturgy'])
    expect(spells.count).toBe(1)
    expect(spells.fromSpells.every(s => s.level === 1)).toBe(true)
    // Cleric or wizard: Bless is a cleric spell, Magic Missile a wizard one
    expect(spells.fromSpells.map(s => s.slug)).toEqual(expect.arrayContaining(['bless', 'magic-missile']))
    expect(spells.fromSpells.map(s => s.slug)).not.toContain('hunters-mark')
    expect(spells.usesPerLongRest).toBe(1)
  })

  it('Initiate of High Sorcery: a wizard cantrip and two of the moon’s four spells', () => {
    const [cantrips, spells] = prompts('initiate-of-high-sorcery', 'solinari')
    expect(cantrips.fromSpells.every(s => s.level === 0 && (s.classLists ?? []).includes('wizard'))).toBe(true)
    expect(spells.count).toBe(2)
    expect(spells.fromSpells.map(s => s.slug).sort()).toEqual(['comprehend-languages', 'detect-evil-and-good', 'protection-from-evil-and-good', 'shield'])
  })

  it('Divinely Favored: a cleric cantrip whatever the alignment, the 1st-level spell from the alignment’s class', () => {
    const [cantrips, spells] = prompts('divinely-favored', 'evil')
    expect(cantrips.fromSpells.every(s => (s.classLists ?? []).includes('cleric'))).toBe(true)
    expect(spells.fromSpells.map(s => s.slug)).toContain('hex')
  })

  it('An Adept of the Black Robes picks a 2nd-level enchantment or necromancy spell', () => {
    const [spells] = resolveFeatGrants(feat('adept-of-the-black-robes'), data.spells)
    expect(spells.fromSpells.every(s => s.level === 2 && ['enchantment', 'necromancy'].includes(s.school.toLowerCase()))).toBe(true)
    expect(spells.fromSpells.map(s => s.slug)).toContain('hold-person')
  })

  it('Scion of the Outer Planes: the plane gives a resistance and a cantrip', () => {
    const good = featWithChoice(feat('scion-of-the-outer-planes'), { 'scion-of-the-outer-planes': 'good' })
    expect(good.resistances).toEqual(['radiant'])
    expect(good.grantedCantrips?.map(s => s.slug)).toEqual(['sacred-flame'])
    const bonuses = sumFeatBonuses(['scion-of-the-outer-planes'], data.feats, { 'scion-of-the-outer-planes': 'outlands' })
    expect(bonuses.resistances).toEqual(['psychic'])
    expect(bonuses.grantedCantrips.map(s => s.slug)).toEqual(['mage-hand'])
    // No plane recorded: nothing
    expect(sumFeatBonuses(['scion-of-the-outer-planes'], data.feats).resistances).toEqual([])
  })

  it('the option a feat was taken with is saved beside it', () => {
    expect(featEntries('feat-l1', feat('scion-of-the-outer-planes'), 'evil')).toEqual([
      { key: 'feat-l1', value: 'scion-of-the-outer-planes' },
      { key: `${FEAT_CHOICE_KEY}scion-of-the-outer-planes`, value: 'evil' },
    ])
    expect(featEntries('feat-l1', feat('alert'), '')).toEqual([{ key: 'feat-l1', value: 'alert' }])
    expect(featChoicesOf({ featuresChosen: [{ key: `${FEAT_CHOICE_KEY}strike-of-the-giants`, value: 'fire' }] })).toEqual({ 'strike-of-the-giants': 'fire' })
  })

  it('feats with limited uses are tracked like class resources: Lucky 3, Squire of Solamnia PB', () => {
    const char = makeChar([{ classSlug: 'fighter', level: 5 }], {}, {
      featuresChosen: [{ key: 'feat-l1', value: 'lucky' }, { key: 'feat-background', value: 'squire-of-solamnia' }],
      classResources: { 'feat:luck-points': 1 },
    })
    const res = featResources(char, ['lucky', 'squire-of-solamnia'], data.feats)
    expect(res.map(r => [r.key, r.current, r.max, r.recharge])).toEqual([
      ['feat:luck-points', 1, 3, 'long'],
      ['feat:precise-strike', 3, 3, 'long'],
    ])
  })

  it('every spell a feat names exists, and so do the feats backgrounds give', () => {
    const have = new Set(data.spells.map(s => s.slug))
    for (const f of data.feats) {
      for (const x of [f, ...(f.choice?.options ?? [])]) {
        for (const s of [...(x.grantedSpells ?? []), ...(x.grantedCantrips ?? [])]) expect(have, `${f.slug}: ${s.slug}`).toContain(s.slug)
        for (const s of [...(x.grantsSpells?.cantripsFrom ?? []), ...(x.grantsSpells?.spellsFrom ?? [])]) expect(have, `${f.slug}: ${s}`).toContain(s)
      }
    }
    const feats = new Set(data.feats.map(f => f.slug))
    for (const bg of data.backgrounds) for (const s of bg.grantsFeat?.slugs ?? []) expect(feats, `${bg.slug}: ${s}`).toContain(s)
  })
})

describe('feat prerequisites the pickers enforce', () => {
  const feat = (slug: string) => data.feats.find(f => f.slug === slug)!
  it('a feat needing 4th level or another feat can’t be taken without them (BGG p.53, PS p.36)', () => {
    expect(featUnmet(feat('ember-of-the-fire-giant'), 1, [])).toBe('Needs character level 4')
    expect(featUnmet(feat('ember-of-the-fire-giant'), 4, [])).toBe('Needs the Strike of the Giants feat')
    expect(featUnmet(feat('ember-of-the-fire-giant'), 4, ['Strike of the Giants'])).toBeNull()
    expect(featUnmet(feat('knight-of-the-rose'), 8, ['Squire of Solamnia'])).toBeNull()
    expect(featUnmet(feat('cartomancer'), 3, [])).toBe('Needs character level 4')
  })
  it('a race or an ability score of 13 is checked once it is known (XGtE p.73–75, PHB p.165)', () => {
    const race = (slug: string, subraceSlug?: string, subraceName?: string, size = 'Medium') => ({ race: { slug, name: slug, size, subraceSlug, subraceName } })
    expect(featUnmet(feat('elven-accuracy'), 4, [], race('half-elf'))).toBeNull()
    expect(featUnmet(feat('elven-accuracy'), 4, [], race('human'))).toMatch(/Elf or Half-Elf/)
    expect(featUnmet(feat('drow-high-magic'), 4, [], race('elf', 'dark-elf', 'Dark Elf (Drow)'))).toBeNull()
    expect(featUnmet(feat('drow-high-magic'), 4, [], race('elf', 'high-elf', 'High Elf'))).not.toBeNull()
    expect(featUnmet(feat('drow-high-magic'), 4, [], race('half-elf'))).not.toBeNull()
    expect(featUnmet(feat('squat-nimbleness'), 4, [], race('goblin', undefined, undefined, 'Small'))).toBeNull()
    expect(featUnmet(feat('prodigy'), 4, [], race('human'))).toBeNull()
    expect(featUnmet(feat('grappler'), 4, [], { scores: { str: 12 } })).toBe('Needs Strength 13 or higher')
    expect(featUnmet(feat('grappler'), 4, [], { scores: { str: 13 } })).toBeNull()
    expect(featUnmet(feat('grappler'), 4, [])).toBeNull()   // scores not known yet (the Creator's race feat)
  })
  it('other prerequisites are shown but not enforced', () => {
    expect(featUnmet(feat('elven-accuracy'), 1, [])).toBeNull()
    expect(featUnmet(feat('rune-shaper'), 1, [])).toBeNull()
    expect(featUnmet(feat('alert'), 1, [])).toBeNull()
    expect(featUnmet(feat('heavy-armor-master'), 4, [], { scores: { str: 8 } })).toBeNull()   // a proficiency
  })
})

describe('Rune Shaper (Bigby Presents: Glory of the Giants)', () => {
  it('knows runes equal to half the proficiency bonus, each a 1st-level spell once a long rest', () => {
    const rs = feat('rune-shaper')
    expect([1, 9, 17].map(level => featPickCount(rs, makeChar([{ classSlug: 'wizard', level }])))).toEqual([1, 2, 3])
    expect(rs.picks!.options).toHaveLength(13)
    for (const o of rs.picks!.options) {
      for (const sp of o.grantedSpells ?? []) expect(data.spells.find(x => x.slug === sp.slug && x.level === 1), sp.slug).toBeTruthy()
    }
    const picks = featPicksOf({ featuresChosen: [{ key: `${FEAT_PICKS_KEY}rune-shaper`, value: ['cloud', 'storm'] }] })
    expect(picks).toEqual({ 'rune-shaper': ['cloud', 'storm'] })
    expect(featWithChoice(rs, {}, picks).grantedSpells!.map(s => [s.slug, s.usesPerLongRest]))
      .toEqual([['comprehend-languages', 1], ['fog-cloud', 1], ['thunderwave', 1]])
    expect(sumFeatBonuses(['rune-shaper'], data.feats, {}, { 'rune-shaper': ['frost'] }).grantedSpells.map(s => s.slug)).toContain('armor-of-agathys')
  })
  it('its spells are cast with the ability chosen with it', () => {
    expect(feat('rune-shaper').choice!.options.map(o => o.spellAbility)).toEqual(['int', 'wis', 'cha'])
    expect(featWithChoice(feat('rune-shaper'), { 'rune-shaper': 'wis' }).spellAbility).toBe('wis')
    expect(feat('rune-shaper').spellAbility).toBeUndefined()
  })
})

describe('feat keys', () => {
  it("a feat's expertise pick (feat-expertise-…) isn't a feat", () => {
    expect(featSlugsOf({ featuresChosen: [
      { key: 'feat-rogue-1700000000000', value: 'skill-expert' },
      { key: 'feat-expertise-skill-expert', value: ['perception'] },
      { key: 'feat-l1', value: 'alert' },
    ] })).toEqual(['skill-expert', 'alert'])
  })
})

describe('what a feat’s spells are cast with', () => {
  const chosen = (entries: Array<[string, string]>) => ({ featuresChosen: entries.map(([key, value]) => ({ key, value })) })
  it('is read from its text: fixed, picked, the +1, another feat’s, or the class chosen', () => {
    expect(feat('drow-high-magic').spellAbility).toBe('cha')
    expect(feat('aberrant-dragonmark').spellAbility).toBe('con')
    expect(feat('strixhaven-initiate').spellAbilityChoice).toBe('any')
    expect(feat('fey-touched').spellAbilityChoice).toBe('increased')
    expect(feat('adept-of-the-red-robes').spellAbilityChoice).toEqual({ sameAs: 'initiate-of-high-sorcery' })
    expect(feat('magic-initiate').spellAbility).toBeUndefined()   // the class's
    expect(feat('magic-initiate').spellAbilityChoice).toBeUndefined()
    expect(feat('rune-shaper').spellAbilityChoice).toBeUndefined() // chosen with its own option
    expect(featAbilityOptions(feat('fey-touched'))).toEqual(feat('fey-touched').abilityScoreIncrease!.from)
  })
  it('resolves for a character, and a +1 taken with Fey Touched is recorded as its ability', () => {
    expect(featSpellAbility(feat('drow-high-magic'), chosen([]), data.feats)).toBe('cha')
    expect(featSpellAbility(feat('strixhaven-initiate'), chosen([]), data.feats)).toBeUndefined()
    expect(featSpellAbility(feat('strixhaven-initiate'), chosen([[`${FEAT_ABILITY_KEY}strixhaven-initiate`, 'wis']]), data.feats)).toBe('wis')
    expect(featSpellAbility(feat('adept-of-the-red-robes'), chosen([[`${FEAT_ABILITY_KEY}initiate-of-high-sorcery`, 'int']]), data.feats)).toBe('int')
    expect(featSpellAbility(feat('rune-shaper'), chosen([[`${FEAT_CHOICE_KEY}rune-shaper`, 'cha']]), data.feats)).toBe('cha')
    expect(featEntries('feat-l1', feat('fey-touched'), '', 'wis')).toEqual([{ key: 'feat-l1', value: 'fey-touched' }, { key: `${FEAT_ABILITY_KEY}fey-touched`, value: 'wis' }])
    expect(featEntries('feat-l1', feat('alert'), '', 'wis')).toEqual([{ key: 'feat-l1', value: 'alert' }])
  })
})
