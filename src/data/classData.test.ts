import { describe, it, expect } from 'vitest'
import {
  effectiveCasterLevel, multiclassSpellSlotsMax, PACT_SLOT_TABLE, maxSpellLevelAt, CLASS_OPTIONS, OPTIONAL_CLASS_FEATURES, subclassExpandedSpells,
  FOUR_ELEMENTS_DISCIPLINES, RUNE_KNIGHT_RUNES, HUNTER_CHOICES,
} from './classData'
import { content } from '../test/fixtures'

const cls = (classSlug: string, level: number, subclassSlug?: string) => ({ classSlug, level, subclassSlug, hitDieRolls: [] })

describe('multiclass spell slots (PHB p.164)', () => {
  it('adds full casters, half of half casters and a third of third casters', () => {
    expect(effectiveCasterLevel([cls('wizard', 3), cls('cleric', 2)])).toBe(5)
    expect(effectiveCasterLevel([cls('paladin', 4), cls('sorcerer', 3)])).toBe(2 + 3)
    expect(effectiveCasterLevel([cls('fighter', 6, 'eldritch-knight'), cls('wizard', 1)])).toBe(2 + 1)
  })
  it('rounds the artificer up', () => {
    expect(effectiveCasterLevel([cls('artificer', 3), cls('wizard', 1)])).toBe(2 + 1)
  })
  it("doesn't count warlock levels (Pact Magic is separate)", () => {
    expect(effectiveCasterLevel([cls('warlock', 5), cls('sorcerer', 2)])).toBe(2)
  })
  it('uses the multiclass slot table', () => {
    expect(multiclassSpellSlotsMax([cls('wizard', 3), cls('cleric', 2)])).toMatchObject({ '1': 4, '2': 3, '3': 2 })
  })
})

describe('slot tables', () => {
  it('gives warlocks the PHB pact slots', () => {
    expect(PACT_SLOT_TABLE[0]).toEqual([1, 1])
    expect(PACT_SLOT_TABLE[4]).toEqual([3, 2])
    expect(PACT_SLOT_TABLE[10]).toEqual([5, 3])
  })
  it('caps the spell level a class can learn as if single-classed', () => {
    const table = (slug: string) => content().classes.find(c => c.slug === slug)?.spellSlotTable
    expect(maxSpellLevelAt('wizard', 5, table('wizard'))).toBe(3)
    expect(maxSpellLevelAt('paladin', 5, table('paladin'))).toBe(2)
    expect(maxSpellLevelAt('warlock', 11)).toBe(5)
  })
})

describe('subclasses and optional features', () => {
  const data = content()
  const have = new Set(data.spells.map(s => s.slug))

  it('every subclass spell exists, and patrons add their Expanded Spell List', () => {
    for (const [c, o] of Object.entries(CLASS_OPTIONS)) for (const sc of o.subclasses) {
      for (const g of sc.grantedSpells ?? []) expect(have, `${c}:${sc.slug} ${g.slug}`).toContain(g.slug)
      for (const g of sc.expandedSpells ?? []) expect(have, `${c}:${sc.slug} ${g}`).toContain(g)
    }
    expect(subclassExpandedSpells('warlock', 'fiend')).toEqual(expect.arrayContaining(['burning-hands', 'fireball', 'hallow']))
    expect(subclassExpandedSpells('warlock', 'undead')).toContain('speak-with-dead')
    expect(subclassExpandedSpells('wizard', 'evocation')).toEqual([])
  })

  it('the subclasses added from the Sword Coast, Van Richten’s, Fizban’s, Bigby’s and Dragonlance are there', () => {
    const subs = (c: string) => CLASS_OPTIONS[c].subclasses.map(s => s.slug)
    expect(subs('barbarian')).toEqual(expect.arrayContaining(['battlerager', 'giant']))
    expect(subs('bard')).toContain('spirits')
    expect(subs('fighter')).toContain('banneret')
    expect(subs('monk')).toEqual(expect.arrayContaining(['long-death', 'ascendant-dragon']))
    expect(subs('paladin')).toContain('crown')
    expect(subs('ranger')).toContain('drakewarden')
    expect(subs('sorcerer')).toContain('lunar-sorcery')
    expect(subs('warlock')).toEqual(expect.arrayContaining(['undead', 'undying']))
  })

  it('oath and circle spells match the books (Glory 17th: Commune, Flame Strike; Wildfire 5th: Plant Growth, Revivify)', () => {
    const spellsOf = (c: string, s: string, at: number) => CLASS_OPTIONS[c].subclasses.find(x => x.slug === s)!.grantedSpells!.filter(g => g.grantedAtLevel === at).map(g => g.slug)
    expect(spellsOf('paladin', 'glory', 17)).toEqual(['commune', 'flame-strike'])
    expect(spellsOf('druid', 'wildfire', 5)).toEqual(['plant-growth', 'revivify'])
    expect(spellsOf('druid', 'spores', 3)).toEqual(['blindness-deafness', 'gentle-repose'])
    expect(spellsOf('ranger', 'gloom-stalker', 3)).toEqual(['disguise-self'])
  })

  it('an optional feature that replaces one names a feature its class or a subclass really has', () => {
    for (const o of OPTIONAL_CLASS_FEATURES) {
      const opts = CLASS_OPTIONS[o.classSlug]
      const names = new Set([...opts.features, ...opts.subclasses.flatMap(s => s.features ?? [])].map(f => f.name))
      for (const r of o.replaces ?? []) expect(names, `${o.classSlug}:${o.slug} replaces ${r}`).toContain(r)
    }
  })

  it('features the books give once are listed once, at their level', () => {
    const at = (c: string, s: string | null, name: string) =>
      (s ? CLASS_OPTIONS[c].subclasses.find(x => x.slug === s)!.features! : CLASS_OPTIONS[c].features).filter(f => f.name === name).map(f => f.level)
    expect(at('cleric', 'knowledge', 'Channel Divinity: Read Thoughts')).toEqual([6])
    expect(at('cleric', 'war', "War God's Blessing")).toEqual([6])
    expect(at('paladin', null, 'Aura Expansion')).toEqual([18])
    expect(at('fighter', 'psi-warrior', 'Guarded Mind')).toEqual([10])
    expect(at('sorcerer', 'clockwork-soul', 'Trance of Order')).toEqual([14])
    expect(at('sorcerer', 'clockwork-soul', 'Clockwork Cavalcade')).toEqual([18])
    expect(at('warlock', null, 'Eldritch Invocation')).toEqual([5, 7, 9, 12, 15, 18])
  })
})

describe('class option lists', () => {
  it('Four Elements disciplines need the monk level the book gives (PHB p.80)', () => {
    const level = Object.fromEntries(FOUR_ELEMENTS_DISCIPLINES.map(d => [d.slug, d.level ?? 3]))
    expect(Object.entries(level).filter(([, l]) => l === 3).map(([s]) => s).sort()).toEqual([
      'fangs-of-fire-snake', 'fist-of-four-thunders', 'fist-of-unbroken-air', 'rush-of-the-gale-spirits',
      'shape-the-flowing-river', 'sweeping-cinder-strike', 'water-whip',
    ])
    expect(['clench-of-north-wind', 'gong-of-the-summit'].map(s => level[s])).toEqual([6, 6])
    expect(['flames-of-the-phoenix', 'mist-stance', 'ride-the-wind'].map(s => level[s])).toEqual([11, 11, 11])
    expect(['breath-of-winter', 'eternal-mountain-defense', 'river-of-hungry-flame', 'wave-of-rolling-earth'].map(s => level[s])).toEqual([17, 17, 17, 17])
  })
  it('Hill and Storm runes wait for 7th level (TCoE p.44)', () => {
    expect(RUNE_KNIGHT_RUNES.filter(r => (r.minLevel ?? 3) <= 3).map(r => r.slug)).toEqual(['cloud', 'fire', 'frost', 'stone'])
    expect(RUNE_KNIGHT_RUNES.filter(r => r.minLevel === 7).map(r => r.slug)).toEqual(['hill', 'storm'])
  })
  it("Superior Hunter's Defense offers Evasion, Stand Against the Tide and Uncanny Dodge (PHB p.93)", () => {
    expect(HUNTER_CHOICES[15].map(c => c.slug)).toEqual(['evasion', 'stand-against-the-tide', 'uncanny-dodge'])
  })
})
