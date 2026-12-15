import { describe, it, expect } from 'vitest'
import { FEAT_CHOICE_KEY, featEntries, resolveFeatGrants, withFeatClassChoice } from './grants'
import { featChoicesOf, featResources, featWithChoice, sumFeatBonuses } from './featBonuses'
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
