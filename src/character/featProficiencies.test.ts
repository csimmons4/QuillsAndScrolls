import { describe, it, expect } from 'vitest'
import { FEAT_PROF_KEY, featProficiencies, featProficiencySlots, withFeatProficiencies } from './featProficiencies'
import { FEAT_PICKS_KEY } from './grants'
import { featPicksOf, featResources, featWithChoice } from './featBonuses'
import { featSlugsOf, skillCharOf, itemBonusesOf, effectiveCharOf } from './vitals'
import { fightingStyles, isWeaponProficient } from '../routes/sheet/helpers'
import { content, makeChar, equipped } from '../test/fixtures'

const data = content()
const feat = (slug: string) => data.feats.find(f => f.slug === slug)!
const withFeats = (slugs: string[], more: { key: string; value: string | string[] }[] = [], classes = [{ classSlug: 'rogue', level: 4 }]) =>
  makeChar(classes, { dex: 16 }, { featuresChosen: [...slugs.map((s, i) => ({ key: `feat-manual-${1700000000000 + i}`, value: s })), ...more] })

describe('feats that give proficiencies (PHB, XGtE, TCoE)', () => {
  it('each feat asks for what the book gives', () => {
    expect(featProficiencySlots(feat('skilled'))).toEqual([{ kind: 'skill-or-tool' }, { kind: 'skill-or-tool' }, { kind: 'skill-or-tool' }])
    expect(featProficiencySlots(feat('prodigy')).map(s => s.kind)).toEqual(['skill', 'tool', 'language'])
    expect(featProficiencySlots(feat('skill-expert')).map(s => s.kind)).toEqual(['skill'])
    expect(featProficiencySlots(feat('squat-nimbleness'))).toEqual([{ kind: 'skill', from: ['acrobatics', 'athletics'] }])
    expect(featProficiencySlots(feat('linguist')).map(s => s.kind)).toEqual(['language', 'language', 'language'])
    expect(featProficiencySlots(feat('weapon-master')).length).toBe(4)
    expect(featProficiencySlots(feat('artificer-initiate'))).toEqual([{ kind: 'tool', artisan: true }])
    expect(featProficiencySlots(feat('alert'))).toEqual([])
  })

  it('fixed ones come with the feat, chosen ones from its card, and none is stored', () => {
    const char = withFeats(['chef', 'gunner', 'fey-teleportation', 'skilled'],
      [{ key: `${FEAT_PROF_KEY}skilled`, value: ['skill:stealth', "tool:Thieves' tools", ''] }])
    const fp = featProficiencies(char, data.feats, featSlugsOf(char))
    expect(fp.tools.map(t => t.name)).toEqual(["Cook's utensils", "Thieves' tools"])
    expect(fp.weapons).toEqual([{ name: 'Firearms', feat: 'Gunner' }])
    expect(fp.languages.map(l => l.name)).toEqual(['Sylvan'])
    expect(fp.skills).toEqual([{ name: 'stealth', feat: 'Skilled' }])
    // the skill counts as proficient; the character's stored lists stay as they were
    const items = itemBonusesOf(char, data)
    expect(skillCharOf(char, effectiveCharOf(char, items, {}), data, featSlugsOf(char), items).skillProficiencies).toContain('stealth')
    expect(char.skillProficiencies).not.toContain('stealth')
    const prof = withFeatProficiencies({ ...char, toolProficiencies: ["Cook's Utensils"] }, data.feats, featSlugsOf(char))
    expect(prof.toolProficiencies).toEqual(["Cook's Utensils", "Thieves' tools"])   // not added twice
    // removing the feat takes them away
    expect(featProficiencies(withFeats(['chef']), data.feats, []).tools).toEqual([])
  })

  it('Firearms proficiency covers the DMG firearms and nothing else', () => {
    const char = withFeats(['gunner'])
    const prof = withFeatProficiencies(char, data.feats, featSlugsOf(char))
    expect(isWeaponProficient(char, equipped('pistol', 'Pistol'), data.items)).toBe(false)
    expect(isWeaponProficient(prof, equipped('pistol', 'Pistol'), data.items)).toBe(true)
    expect(isWeaponProficient(prof, equipped('laser-rifle', 'Laser Rifle'), data.items)).toBe(true)
    expect(isWeaponProficient({ ...char, weaponProficiencies: ['Firearms'] }, equipped('longbow', 'Longbow'), data.items)).toBe(false)
  })
})

describe('feats that teach a class option (PHB, TCoE)', () => {
  it('Fighting Initiate’s style counts as a fighting style you know', () => {
    const char = withFeats(['fighting-initiate'], [{ key: `${FEAT_PICKS_KEY}fighting-initiate`, value: ['archery'] }])
    expect(fightingStyles(char).has('archery')).toBe(true)
    expect(feat('fighting-initiate').picks!.options.map(o => o.key)).toEqual(expect.arrayContaining(['archery', 'defense', 'dueling']))
  })

  it('Martial Adept and Metamagic Adept bring their dice and points; an Adept invocation its use', () => {
    const char = withFeats(['martial-adept', 'metamagic-adept', 'eldritch-adept'], [
      { key: `${FEAT_PICKS_KEY}martial-adept`, value: ['riposte', 'trip-attack'] },
      { key: `${FEAT_PICKS_KEY}eldritch-adept`, value: ['armor-of-shadows'] },
    ])
    const res = featResources(char, featSlugsOf(char), data.feats)
    expect(res.find(r => r.key === 'feat:superiority-die')).toMatchObject({ max: 1, recharge: 'short' })
    expect(res.find(r => r.key === 'feat:metamagic-points')).toMatchObject({ max: 2, recharge: 'long' })
    expect(feat('martial-adept').picks).toMatchObject({ count: 2 })
    expect(feat('metamagic-adept').picks).toMatchObject({ count: 2 })
    // An invocation with a prerequisite is for warlocks who meet it; one with a use per rest brings it
    const adept = feat('eldritch-adept').picks!.options
    expect(adept.find(o => o.key === 'agonizing-blast')?.requires?.classSlug).toBe('warlock')
    expect(adept.find(o => o.key === 'armor-of-shadows')?.requires).toBeUndefined()
    const withUse = adept.find(o => o.uses?.length)!
    const used = withFeats(['eldritch-adept'], [{ key: `${FEAT_PICKS_KEY}eldritch-adept`, value: [withUse.key] }])
    expect(featWithChoice(feat('eldritch-adept'), {}, featPicksOf(used)).uses?.map(u => u.key)).toEqual([`inv-${withUse.key}`])
  })
})
