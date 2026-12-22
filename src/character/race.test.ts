import { describe, it, expect } from 'vitest'
import { ORIGIN_SWAPS_KEY, RACE_SIZE_KEY, RACE_SPELL_ABILITY_KEY, applyOriginSwaps, raceResources, chosenIncreasesText, chosenRaceVariants, raceSizeChoices, raceSpellAbility, raceSpellAbilityChoice, applyRaceVariants, characterRace, fizbanBreath, originExpandedSpells, originSwapEntries, originSwaps, raceVariantGroups, raceVariantPicks } from './race'
import { RACE_VARIANTS } from '../data/raceVariants'
import { MOTM_VERSIONS } from '../data/motmRaces'
import { proficiencySources, profKey } from './proficiencies'
import { content, makeChar, equipped } from '../test/fixtures'
import { computeFullAC } from '../routes/sheet/helpers'
import type { Character } from './model'

const data = content()
const char = (raceSlug: string, subraceSlug: string | undefined, picks: Record<string, string> = {}, extra: Partial<Character> = {}) =>
  makeChar([{ classSlug: 'fighter', level: 5 }], {}, {
    raceSlug, subraceSlug,
    featuresChosen: [...Object.entries(picks).map(([key, value]) => ({ key: `race-variant-${key}`, value })), ...(extra.featuresChosen ?? [])],
  })
const raceOf = (c: Character) => characterRace(data.races, c)!
const subraceOf = (c: Character) => raceOf(c).subraces?.find(s => s.slug === c.subraceSlug)
const spellSlugs = (c: Character) => [...(raceOf(c).grantedSpells ?? []), ...(subraceOf(c)?.grantedSpells ?? [])].map(s => s.slug)

describe('race variants', () => {
  it('a standard half-elf keeps Skill Versatility (PHB p.39)', () => {
    const race = raceOf(char('half-elf', undefined))
    expect(race.bonusSkills).toBe(2)
    expect(race.traits.some(t => t.startsWith('Skill Versatility'))).toBe(true)
  })

  it('a half-elf with Drow Magic trades Skill Versatility for the drow spells (SCAG p.116)', () => {
    const c = char('half-elf', undefined, { 'half-elf': 'drow-magic' })
    const race = raceOf(c)
    expect(race.bonusSkills).toBeUndefined()
    expect(race.traits.some(t => t.startsWith('Skill Versatility'))).toBe(false)
    expect(race.traits.some(t => t.startsWith('Drow Magic'))).toBe(true)
    expect(race.grantedSpells?.map(s => [s.slug, s.minLevel ?? 1])).toEqual([['dancing-lights', 1], ['faerie-fire', 3], ['darkness', 5]])
  })

  it('Fleet of Foot makes a half-elf’s speed 35 ft; Elf Weapon Training lists the weapons as a race grant', () => {
    expect(raceOf(char('half-elf', undefined, { 'half-elf': 'fleet-of-foot' })).speed).toBe(35)
    const trained = char('half-elf', undefined, { 'half-elf': 'elf-weapon-training' })
    expect(raceOf(trained).grantedWeapons).toEqual(['longswords', 'shortswords', 'shortbows', 'longbows'])
    expect(proficiencySources(trained, data, []).weapons.get(profKey('longswords'))).toEqual(expect.arrayContaining(['Half-Elf']))
  })

  it('a Feral, Winged tiefling has +2 DEX +1 INT, flies 30 ft and loses the Infernal Legacy spells (SCAG p.118)', () => {
    const c = char('tiefling', 'asmodeus', { 'tiefling-feral': 'feral', 'tiefling-legacy': 'winged' })
    const race = raceOf(c)
    expect(race.abilityBonuses).toEqual({ dex: 2, int: 1 })
    expect(subraceOf(c)?.abilityBonuses).toEqual({})
    expect(race.extraSpeeds).toEqual([{ mode: 'fly', feet: 30, notInHeavyArmor: true }])
    expect(spellSlugs(c)).toEqual([])
    expect([...race.traits, ...subraceOf(c)!.traits].some(t => t.startsWith('Infernal Legacy'))).toBe(false)
    // Still a tiefling otherwise
    expect(race.resistances).toEqual(['fire'])
  })

  it('Hellfire replaces only Hellish Rebuke: Burning Hands as a 2nd-level spell from 3rd level', () => {
    const c = char('tiefling', 'standard', { 'tiefling-legacy': 'hellfire' })
    expect(spellSlugs(c).sort()).toEqual(['burning-hands', 'darkness', 'thaumaturgy'])
    expect(raceOf(c).grantedSpells?.find(s => s.slug === 'burning-hands')).toMatchObject({ minLevel: 3, castLevel: 2, usesPerLongRest: 1 })
  })

  it('Devil’s Tongue gives Vicious Mockery, Charm Person and Enthrall in place of the legacy', () => {
    expect(spellSlugs(char('tiefling', 'asmodeus', { 'tiefling-legacy': 'devils-tongue' })).sort()).toEqual(['charm-person', 'enthrall', 'vicious-mockery'])
  })

  it('the Sword Coast tiefling variants are only for the Asmodeus bloodline', () => {
    expect(raceVariantGroups('tiefling', 'zariel')).toEqual([])
    expect(raceVariantGroups('tiefling', 'asmodeus').map(g => g.key)).toEqual(['tiefling-feral', 'tiefling-legacy'])
    // A pick saved for a bloodline that doesn't offer it changes nothing
    const c = char('tiefling', 'zariel', { 'tiefling-feral': 'feral', 'tiefling-legacy': 'winged' })
    expect(raceOf(c).abilityBonuses).toEqual({ cha: 2 })
    expect(spellSlugs(c)).toEqual(['thaumaturgy', 'searing-smite', 'branding-smite'])
  })

  it('each tiefling bloodline is +2 CHA from the race and its own +1 (MToF p.21)', () => {
    const tiefling = data.races.find(r => r.slug === 'tiefling')!
    const plus = (slug: string) => ({ ...tiefling.abilityBonuses, ...tiefling.subraces!.find(s => s.slug === slug)!.abilityBonuses })
    expect(plus('asmodeus')).toEqual({ cha: 2, int: 1 })
    expect(plus('zariel')).toEqual({ cha: 2, str: 1 })
    expect(plus('fierna')).toEqual({ cha: 2, wis: 1 })
    expect(plus('levistus')).toEqual({ cha: 2, con: 1 })
    expect(tiefling.subraces!.find(s => s.slug === 'mephistopheles')!.grantedSpells!.find(s => s.slug === 'flame-blade')!.castLevel).toBe(3)
  })

  it('a dragonborn resists their ancestry’s damage; a Draconblood or Ravenite doesn’t (EGtW p.168)', () => {
    const red = { featuresChosen: [{ key: 'dragonborn-ancestry', value: 'red' }] }
    const standard = char('dragonborn', undefined, {}, red)
    expect(raceOf(standard).resistances).toEqual(['fire'])
    const draconblood = char('dragonborn', undefined, { dragonborn: 'draconblood' }, red)
    expect(raceOf(draconblood).resistances ?? []).toEqual([])
    expect(raceOf(draconblood).abilityBonuses).toEqual({ int: 2, cha: 1 })
    expect(raceOf(char('dragonborn', undefined, { dragonborn: 'ravenite' }, red)).abilityBonuses).toEqual({ str: 2, con: 1 })
  })

  it('a human with a 1st-level feat is a Variant Human from before the pick was saved', () => {
    const c = makeChar([{ classSlug: 'fighter', level: 1 }], {}, { featuresChosen: [{ key: 'feat-l1', value: 'alert' }] })
    expect(raceVariantPicks(c)).toEqual({ human: 'variant' })
    expect(raceOf(c).abilityBonuses).toEqual({})
  })

  it('a Mark of Finding human trades every human trait for WIS +2, CON +1, darkvision and Goblin (ERLW p.41)', () => {
    const c = char('human', undefined, { human: 'mark-of-finding' })
    const race = raceOf(c)
    expect(race.abilityBonuses).toEqual({ wis: 2, con: 1 })
    expect(race.grantedLanguages).toEqual(['Common', 'Goblin'])
    expect(race.traits.some(t => /All Ability Scores|Extra Language/.test(t))).toBe(false)
    expect(race.traits).toContain('Darkvision 60ft')
    expect(race.grantedSpells?.map(s => [s.slug, s.minLevel ?? 1])).toEqual([['hunters-mark', 1], ['locate-object', 3]])
    expect([...originExpandedSpells(race, undefined)]).toEqual(expect.arrayContaining(['longstrider', 'commune-with-nature']))
  })

  it('a Mark of Finding half-orc loses Menacing’s Intimidation, Relentless Endurance and Savage Attacks', () => {
    const race = raceOf(char('half-orc', undefined, { 'half-orc': 'mark-of-finding' }))
    expect(race.grantedSkills).toEqual([])
    expect(race.traits.some(t => /Menacing|Relentless|Savage/.test(t))).toBe(false)
    expect(race.traits.filter(t => t.startsWith('Darkvision'))).toHaveLength(1)
  })

  it('half-elf dragonmarks replace the ability increase and Skill Versatility', () => {
    const detection = raceOf(char('half-elf', undefined, { 'half-elf': 'mark-of-detection' }))
    expect(detection.abilityBonuses).toEqual({ wis: 2 })
    expect(detection.chooseAbilityBonuses).toBe(1)
    expect(detection.bonusSkills).toBeUndefined()
    const storm = raceOf(char('half-elf', undefined, { 'half-elf': 'mark-of-storm' }))
    expect(storm.abilityBonuses).toEqual({ cha: 2, dex: 1 })
    expect(storm.chooseAbilityBonuses).toBeUndefined()
    expect(storm.resistances).toEqual(['lightning'])
  })

  it('a Mark of Warding dwarf keeps the dwarf’s CON +2 and adds the mark’s spells to a caster’s list', () => {
    const c = char('dwarf', 'mark-of-warding')
    expect(raceOf(c).abilityBonuses).toEqual({ con: 2 })
    expect(subraceOf(c)?.abilityBonuses).toEqual({ int: 1 })
    expect(spellSlugs(c)).toEqual(['alarm', 'mage-armor', 'arcane-lock'])
    expect(originExpandedSpells(raceOf(c), c.subraceSlug).has('glyph-of-warding')).toBe(true)
  })

  it('a Fizban’s dragonborn picks their increases and language, keeps the resistance and breathes PB times a long rest', () => {
    const c = char('dragonborn', undefined, { dragonborn: 'gem' }, { featuresChosen: [{ key: 'dragonborn-ancestry', value: 'amethyst' }] })
    const race = raceOf(c)
    expect(race.abilityBonuses).toEqual({})
    expect(race.chooseAbilityBonuses).toBe(3)
    expect(race.grantedLanguages).toEqual(['Common', 'one language of your choice'])
    expect(race.resistances).toEqual(['force'])
    expect(race.traits.some(t => t.startsWith('Breath Weapon'))).toBe(false)
    expect(fizbanBreath(c)).toEqual({ shape: '15ft cone' })
    expect(fizbanBreath(char('dragonborn', undefined, { dragonborn: 'chromatic' }))).toEqual({ shape: '30ft line, 5ft wide' })
    expect(fizbanBreath(char('dragonborn', undefined))).toBeUndefined()
  })

  it('Kobold Legacy: Craftiness is a skill pick, Defiance an advantage, Draconic Sorcery a sorcerer cantrip (MotM p.25)', () => {
    expect(raceOf(char('kobold', undefined, { kobold: 'craftiness' })).skillChoices).toEqual({ count: 1, from: ['arcana', 'investigation', 'medicine', 'sleightOfHand', 'survival'] })
    expect(raceOf(char('kobold', undefined, { kobold: 'defiance' })).advantages).toEqual(['Saving throws vs frightened'])
    const kobold = RACE_VARIANTS.kobold[0]
    expect(kobold.required).toBe(true)
    expect(kobold.options.find(o => o.slug === 'draconic-sorcery')?.grantedCantrip).toBe('sorcerer')
  })

  it('shifters, kobolds and eladrin use the Monsters of the Multiverse increases (+2 and +1 anywhere)', () => {
    for (const slug of ['shifter', 'kobold', 'eladrin']) {
      const race = data.races.find(r => r.slug === slug)!
      expect(race.abilityBonuses ?? {}).toEqual({})
      expect(race.chooseAbilityBonuses).toBe(3)
    }
    expect(RACE_VARIANTS.eladrin[0].changeable).toBeTruthy()
  })

  it('no race, subrace and option together lists a trait twice, and every spell they name exists', () => {
    const spells = new Set(data.spells.map(s => s.slug))
    for (const race of data.races) {
      for (const sub of [undefined, ...(race.subraces ?? []).map(s => s.slug)]) {
        const groups = raceVariantGroups(race.slug, sub)
        for (const option of [undefined, ...groups.flatMap(g => g.options)]) {
          const applied = applyRaceVariants(race, sub, option ? [option] : [])
          const subrace = applied.subraces?.find(s => s.slug === sub)
          const where = `${race.slug}/${sub ?? '-'}/${option?.slug ?? '-'}`
          expect(new Set(applied.traits).size, where).toBe(applied.traits.length)
          expect(new Set(subrace?.traits ?? []).size, where).toBe((subrace?.traits ?? []).length)
          for (const s of [...(applied.grantedSpells ?? []), ...(subrace?.grantedSpells ?? [])]) expect(spells.has(s.slug), `${where} ${s.slug}`).toBe(true)
          for (const s of originExpandedSpells(applied, sub)) expect(spells.has(s), `${where} ${s}`).toBe(true)
        }
      }
    }
  })
})

describe("Tasha's Customizing Your Origin", () => {
  it('moves the increases and swaps skills, weapons and languages for others of the same kind', () => {
    const elf = data.races.find(r => r.slug === 'elf')!
    const swapped = applyOriginSwaps(elf, 'high-elf', { 'asi:dex': 'con', 'asi:int': 'wis', 'skill:perception': 'stealth', 'weapon:longswords': 'Rapier', 'lang:Elvish': 'Dwarvish' })
    expect(swapped.abilityBonuses).toEqual({ con: 2 })
    expect(swapped.subraces?.find(s => s.slug === 'high-elf')?.abilityBonuses).toEqual({ wis: 1 })
    expect(swapped.grantedSkills).toEqual(['stealth'])
    expect(swapped.subraces?.find(s => s.slug === 'high-elf')?.grantedWeapons).toContain('Rapier')
    expect(swapped.grantedLanguages).toContain('Dwarvish')
    expect(swapped.grantedLanguages).not.toContain('Elvish')
    expect(swapped.traits.at(-1)).toMatch(/Customized origin.*Perception → Stealth|Customized origin.*perception → stealth/i)
  })

  it('the swaps are saved with the character and the sheet uses them', () => {
    const c = char('elf', 'wood-elf', {}, { featuresChosen: [{ key: ORIGIN_SWAPS_KEY, value: originSwapEntries({ 'skill:perception': 'survival', 'asi:dex': 'str' }) }] })
    expect(originSwaps(c)).toEqual({ 'skill:perception': 'survival', 'asi:dex': 'str' })
    const race = characterRace(data.races, c)!
    expect(race.grantedSkills).toEqual(['survival'])
    expect(race.abilityBonuses).toEqual({ str: 2 })
  })
})

describe('races added later', () => {
  it('Custom Lineage: +2 to one score, a feat, and a Variable Trait it must choose', () => {
    const r = data.races.find(x => x.slug === 'custom-lineage')!
    expect(r.chooseAbilityBonuses).toBe(2)
    expect(r.grantsFeat).toBe(true)
    const [trait] = raceVariantGroups('custom-lineage', undefined)
    expect(trait.required).toBe(true)
    const skill = applyRaceVariants(r, undefined, trait.options.filter(o => o.slug === 'skill'))
    expect(skill.skillChoices?.count).toBe(1)
    const dark = applyRaceVariants(r, undefined, trait.options.filter(o => o.slug === 'darkvision'))
    expect(dark.traits).toContain('Darkvision 60ft')
  })

  it('Astral Elf picks its Astral Fire cantrip; the grung climbs and shrugs off poison', () => {
    const elf = characterRace(data.races, char('astral-elf', undefined, { 'astral-fire': 'sacred-flame' }))!
    expect(elf.grantedSpells?.map(s => s.slug)).toEqual(['sacred-flame'])
    expect(elf.grantedSkills).toEqual(['perception'])
    const grung = data.races.find(x => x.slug === 'grung')!
    expect(grung.speed).toBe(25)
    expect(grung.extraSpeeds).toEqual([{ mode: 'climb', feet: 25 }])
    expect(grung.immunities).toContain('poison')
    expect(grung.abilityBonuses).toEqual({ dex: 2, con: 1 })
  })
})

describe('race size', () => {
  it('comes from the Size trait: Small, Medium, or a choice of the two', () => {
    const size = (slug: string) => data.races.find(r => r.slug === slug)?.size
    expect(['halfling', 'gnome', 'kobold', 'goblin'].map(size)).toEqual(['Small', 'Small', 'Small', 'Small'])
    expect(['human', 'bugbear', 'aarakocra', 'goliath'].map(size)).toEqual(['Medium', 'Medium', 'Medium', 'Medium'])
    expect(size('dhampir')).toBe('Small or Medium')
    expect(size('custom-lineage')).toBe('Small or Medium')
    // Races the app has from their older book, where they were Medium (the page's newer version chooses)
    expect(['tabaxi', 'aasimar', 'genasi-fire', 'yuan-ti'].map(size)).toEqual(['Medium', 'Medium', 'Medium', 'Medium'])
  })

  it('a race that lets the player choose takes the size they picked; a fixed size stays', () => {
    expect(raceSizeChoices('Small or Medium')).toEqual(['Small', 'Medium'])
    expect(raceSizeChoices('Medium')).toEqual([])
    const small = [{ key: RACE_SIZE_KEY, value: 'Small' }]
    expect(raceOf(char('dhampir', undefined, {}, { featuresChosen: small })).size).toBe('Small')
    expect(raceOf(char('dhampir', undefined)).size).toBe('Small or Medium')
    expect(raceOf(char('human', undefined, {}, { featuresChosen: small })).size).toBe('Medium')
  })

  it('the increases a race lets the player place are said as the Creator says them', () => {
    const race = (slug: string) => data.races.find(r => r.slug === slug)!
    expect(chosenIncreasesText(race('half-elf'))).toBe('+1 to two others')
    expect(chosenIncreasesText(race('custom-lineage'))).toBe('+2 to one score')
    expect(chosenIncreasesText(race('thri-kreen'))).toBe('+2 and +1 to scores you choose, or +1 to three')
    expect(chosenIncreasesText(race('owlin'))).toBe('+2 and +1 to scores you choose')   // its page has no +1 to three
    expect(chosenIncreasesText(race('dwarf'))).toBe('')
  })
})

describe('what a race’s spells are cast with', () => {
  it('each innate spell names its ability, as the books do', () => {
    const spells = (c: Character) => [...(raceOf(c).grantedSpells ?? []), ...(subraceOf(c)?.grantedSpells ?? [])]
    expect(spells(char('tiefling', 'asmodeus')).map(s => s.ability)).toEqual(['cha', 'cha', 'cha'])
    expect(spells(char('elf', 'dark-elf')).every(s => s.ability === 'cha')).toBe(true)
    expect(spells(char('elf', 'pallid-elf')).every(s => s.ability === 'wis')).toBe(true)
    // A dragonmark's comes from its trait ("…, INT-based")
    expect(spells(char('dwarf', 'mark-of-warding')).every(s => s.ability === 'int')).toBe(true)
    expect(spells(char('human', undefined, { 'human-variant': 'mark-of-passage' })).every(s => s.ability === 'dex')).toBe(true)
  })
  it('a race that lets the player choose (hexblood, the kobold’s Draconic Sorcery) uses the pick', () => {
    const hex = char('hexblood', undefined)
    expect(raceSpellAbilityChoice(raceOf(hex), undefined, [])).toBe(true)
    expect(raceSpellAbility('any', hex)).toBeUndefined()
    expect(raceSpellAbility('any', char('hexblood', undefined, {}, { featuresChosen: [{ key: RACE_SPELL_ABILITY_KEY, value: 'wis' }] }))).toBe('wis')
    expect(raceSpellAbility('cha', hex)).toBe('cha')
    const kobold = char('kobold', undefined, { kobold: 'draconic-sorcery' })
    expect(raceSpellAbilityChoice(raceOf(kobold), undefined, chosenRaceVariants('kobold', undefined, raceVariantPicks(kobold)))).toBe(true)
    expect(raceSpellAbilityChoice(raceOf(char('tiefling', 'asmodeus')), 'asmodeus', [])).toBe(false)
  })
})

describe('innate spells of the races as the app has them (their older books)', () => {
  const spells = (c: Character) => [...(raceOf(c).grantedSpells ?? []), ...(subraceOf(c)?.grantedSpells ?? [])]
  const slugs = (c: Character) => spells(c).map(s => s.slug)
  it('each race gets its trait’s spells, at its levels, cast with its ability', () => {
    expect(slugs(char('aasimar', undefined))).toEqual(['light'])
    expect(slugs(char('githyanki', undefined))).toEqual(['mage-hand', 'jump', 'misty-step'])
    expect(spells(char('githyanki', undefined)).map(s => [s.minLevel ?? 1, s.ability])).toEqual([[1, 'int'], [3, 'int'], [5, 'int']])
    expect(spells(char('githzerai', undefined)).every(s => s.ability === 'wis')).toBe(true)
    expect(slugs(char('triton', undefined))).toEqual(['fog-cloud', 'gust-of-wind', 'wall-of-water'])
    expect(slugs(char('yuan-ti', undefined))).toEqual(['poison-spray', 'animal-friendship', 'suggestion'])
    expect(spells(char('yuan-ti', undefined))[1].usesPerLongRest).toBeUndefined()   // at will, on snakes
    expect(spells(char('genasi-water', undefined)).find(s => s.slug === 'create-or-destroy-water')).toMatchObject({ minLevel: 3, castLevel: 2, ability: 'con' })
    expect(slugs(char('genasi-fire', undefined))).toEqual(['produce-flame', 'burning-hands'])   // EEPC: no Flame Blade
    expect(slugs(char('gnome', 'forest-gnome'))).toEqual(['minor-illusion'])
    expect(slugs(char('duergar', undefined))).toEqual(['enlarge-reduce', 'invisibility'])
    expect(slugs(char('dwarf', 'duergar'))).toEqual(['enlarge-reduce', 'invisibility'])
    expect(spells(char('fairy', undefined)).every(s => s.ability === 'any')).toBe(true)
    // Firbolg Magic comes back on a short rest (VGtM p.107)
    expect(spells(char('firbolg', undefined)).map(s => [s.slug, s.shortRest])).toEqual([['detect-magic', true], ['disguise-self', true]])
  })
})

describe('the Monsters of the Multiverse version of a race', () => {
  const motm = (slug: string, subrace?: string, extra: Partial<Character> = {}) => raceOf(char(slug, subrace, { version: 'motm' }, extra))
  it('is offered for every race the app has from an older book, and names only real spells', () => {
    expect(Object.keys(MOTM_VERSIONS)).toHaveLength(30)
    for (const slug of Object.keys(MOTM_VERSIONS)) {
      expect(data.races.some(r => r.slug === slug), slug).toBe(true)
      expect(RACE_VARIANTS[slug][0].key).toBe('version')
      for (const sp of MOTM_VERSIONS[slug].options[0].grantedSpells ?? []) expect(data.spells.some(x => x.slug === sp.slug), `${slug}: ${sp.slug}`).toBe(true)
    }
  })
  it('replaces the whole race: increases placed, Common and one more, its own traits, spells, size and speeds', () => {
    const fire = motm('genasi-fire')
    expect(fire).toMatchObject({ abilityBonuses: {}, chooseAbilityBonuses: 3, grantedLanguages: ['Common', 'one language of your choice'], size: 'Small or Medium', resistances: ['fire'] })
    expect(fire.grantedSpells!.map(sp => [sp.slug, sp.minLevel ?? 1, sp.ability])).toEqual([['produce-flame', 1, 'any'], ['burning-hands', 3, 'any'], ['flame-blade', 5, 'any']])
    expect(fire.traits.some(t => /Flame Blade/.test(t))).toBe(true)
    expect(raceOf(char('genasi-fire', undefined)).grantedSpells!.map(sp => sp.slug)).toEqual(['produce-flame', 'burning-hands'])   // EEPC kept as standard
    // the older version's poison immunity is gone: resistance and advantage instead
    expect(motm('yuan-ti')).toMatchObject({ immunities: [], conditionImmunities: [], resistances: ['poison'] })
    expect(motm('aasimar', 'protector').subraces).toEqual([])
    expect(motm('tortle').naturalArmor).toEqual({ base: 17, addDex: false })
    expect(motm('goliath').grantedSkills).toEqual(['athletics'])
    expect(motm('genasi-air').speed).toBe(35)
    expect(motm('tabaxi').extraSpeeds).toEqual([{ mode: 'climb', feet: 30 }])
    expect(motm('tabaxi', undefined, { featuresChosen: [{ key: RACE_SIZE_KEY, value: 'Small' }] }).size).toBe('Small')
    expect(raceSpellAbilityChoice(motm('githyanki'), undefined, [])).toBe(true)
  })
})

describe('race traits with limited uses, natural weapons and initiative', () => {
  const at = (level: number, raceSlug: string, subraceSlug?: string, picks: Record<string, string> = {}) =>
    makeChar([{ classSlug: 'fighter', level }], {}, { raceSlug, subraceSlug, featuresChosen: Object.entries(picks).map(([key, value]) => ({ key: `race-variant-${key}`, value })) })
  const uses = (c: Character) => raceResources(c, raceOf(c)).map(r => [r.key, r.max, r.recharge])
  it('are tracked like class resources, with the uses and rests their books give', () => {
    expect(uses(at(1, 'half-orc'))).toEqual([['race:relentless-endurance', 1, 'long']])
    expect(uses(at(1, 'goliath'))).toEqual([['race:stones-endurance', 1, 'short']])
    // The newer goliath: PB times per long rest (PB 3 at 5th level)
    expect(uses(at(5, 'goliath', undefined, { version: 'motm' }))).toEqual([['race:stones-endurance', 3, 'long']])
    expect(uses(at(1, 'harengon'))).toEqual([['race:rabbit-hop', 2, 'long']])
    // An aasimar's transformation comes at 3rd level
    expect(uses(at(2, 'aasimar', 'protector'))).toEqual([['race:healing-hands', 1, 'long']])
    expect(uses(at(3, 'aasimar', 'protector')).map(u => u[0])).toEqual(['race:healing-hands', 'race:radiant-soul'])
    // Fizban's dragonborn: the 5th-level trait
    expect(uses(at(4, 'dragonborn', undefined, { dragonborn: 'chromatic' }))).toEqual([])
    expect(uses(at(5, 'dragonborn', undefined, { dragonborn: 'chromatic' }))).toEqual([['race:chromatic-warding', 1, 'long']])
    expect(raceResources(at(1, 'half-orc'), raceOf(at(1, 'half-orc')))[0]).toMatchObject({ classSlug: 'race', current: 1 })
  })
  it('natural weapons and Hare-Trigger', () => {
    expect(raceOf(at(1, 'tabaxi')).naturalWeapons).toEqual([{ name: "Cat's Claws", damage: '1d4', damageType: 'slashing' }])
    expect(raceOf(at(1, 'tabaxi', undefined, { version: 'motm' })).naturalWeapons).toEqual([{ name: "Cat's Claws", damage: '1d6', damageType: 'slashing' }])
    expect(raceOf(at(1, 'dhampir')).naturalWeapons![0]).toMatchObject({ damage: '1d4', ability: 'con' })
    expect(raceOf(at(1, 'harengon')).initiativePb).toBe(true)
    expect(raceOf(at(1, 'harengon', undefined, { version: 'motm' })).initiativePb).toBe(true)
    expect(raceOf(at(1, 'elf', 'high-elf')).initiativePb).toBeFalsy()
  })
})

describe('race armor class and speeds', () => {
  const ac = (raceSlug: string, scores: Partial<Character['abilityScores']>, equipment: Character['equipment'] = []) => {
    const c = makeChar([{ classSlug: 'fighter', level: 1 }], scores, { raceSlug, equipment })
    return computeFullAC(c, 0, data.items, characterRace(data.races, c)).ac
  }
  it('Loxodon natural armor is 12 + CON (GGtR p.19), not DEX', () => {
    expect(ac('loxodon', { dex: 10, con: 16 })).toBe(12 + 3)
  })
  it('Warforged adds +1 to whatever AC it has (ERLW p.36)', () => {
    expect(ac('warforged', { dex: 14 })).toBe(10 + 2 + 1)
    expect(ac('warforged', { dex: 14 }, [equipped('chain-mail')])).toBe(16 + 1)
  })
  it('Autognome is 13 + DEX unarmored (SAiS), Locathah 12 + DEX (LR)', () => {
    expect(ac('autognome', { dex: 14 })).toBe(13 + 2)
    expect(ac('locathah', { dex: 14 })).toBe(12 + 2)
  })
  it('older-book races have their fly, swim and climb speeds, and Duergar and Deep Gnome walk 25 (MToF)', () => {
    const speeds = (slug: string) => characterRace(data.races, makeChar([{ classSlug: 'fighter', level: 1 }], {}, { raceSlug: slug }))!
    expect(speeds('aarakocra')).toMatchObject({ speed: 25, extraSpeeds: [{ mode: 'fly', feet: 50, notInMediumArmor: true }] })
    expect(speeds('tabaxi').extraSpeeds).toEqual([{ mode: 'climb', feet: 20 }])
    for (const slug of ['triton', 'sea-elf', 'genasi-water', 'lizardfolk', 'locathah']) expect(speeds(slug).extraSpeeds, slug).toEqual([{ mode: 'swim', feet: 30 }])
    expect(speeds('giff').extraSpeeds).toEqual([{ mode: 'swim' }])        // equal to walking
    expect(speeds('dhampir').extraSpeeds).toEqual([{ mode: 'climb' }])
    expect(speeds('duergar').speed).toBe(25)
    expect(speeds('deep-gnome').speed).toBe(25)
    // …and their Monsters of the Multiverse versions walk 30
    expect(raceOf(char('duergar', undefined, { version: 'motm' })).speed).toBe(30)
  })
})

describe('race skills and defences as the books give them', () => {
  const race = (slug: string, subrace?: string, picks: Record<string, string> = {}) => raceOf(char(slug, subrace, picks))
  it('a skill picked from the trait’s list, not one fixed for everyone', () => {
    expect(race('leonin').grantedSkills ?? []).toEqual([])
    expect(race('leonin').skillChoices).toEqual({ count: 1, from: ['athletics', 'intimidation', 'perception', 'survival'] })   // MOoT
    expect(race('centaur').skillChoices?.from).toEqual(['animalHandling', 'medicine', 'nature', 'survival'])                   // GGtR
    expect(race('kender').skillChoices?.from).toEqual(['insight', 'investigation', 'sleightOfHand', 'stealth', 'survival'])    // DSotDQ
    expect(race('vedalken').skillChoices?.from).toEqual(['arcana', 'history', 'investigation', 'medicine', 'performance', 'sleightOfHand'])
    for (const slug of ['dhampir', 'hexblood', 'reborn']) expect(race(slug).skillChoices, slug).toMatchObject({ count: 2 })   // Ancestral Legacy
    expect(race('dhampir').skillChoices?.from).toHaveLength(18)
  })
  it('skills a trait gives outright', () => {
    expect(race('verdan').grantedSkills).toEqual(['persuasion'])
    expect(race('locathah').grantedSkills).toEqual(['athletics', 'perception'])
    expect(race('owlin').grantedSkills).toEqual(['stealth'])
  })
  it('no immunity a race doesn’t have', () => {
    expect(race('kalashtar').conditionImmunities).not.toContain('magical sleep')   // Severed from Dreams: not the Sleep spell
    expect(race('thri-kreen').conditionImmunities ?? []).not.toContain('magical sleep')
    expect(race('autognome').conditionImmunities ?? []).not.toContain('magical sleep')
    expect(race('reborn').conditionImmunities).toContain('magical sleep')         // Deathless Nature: magic can't put you to sleep
    expect(race('kender').conditionImmunities ?? []).not.toContain('frightened')
    expect(race('kender').advantages).toContain('Saving throws vs frightened')
    expect(race('plasmoid')).toMatchObject({ resistances: ['acid', 'poison'] })
    expect(race('plasmoid').immunities ?? []).toEqual([])
    expect(race('verdan').resistances ?? []).toEqual([])
  })
  it('the defences their traits give', () => {
    expect(race('autognome')).toMatchObject({ resistances: ['poison'], immunities: ['disease'] })
    expect(race('autognome').advantages).toEqual(['Saving throws vs paralyzed', 'Saving throws vs poisoned'])
    expect(race('gnome', 'rock-gnome').advantages).toEqual(['INT/WIS/CHA saving throws vs magic'])
    expect(race('halfling', 'lightfoot').advantages).toEqual(['Saving throws vs frightened'])
    expect(race('locathah').advantages).toContain('Saving throws vs being put to sleep')
    expect(race('satyr').advantages).toEqual(['Saving throws vs spells and other magical effects'])   // MOoT
    expect(race('satyr', undefined, { version: 'motm' }).advantages).toEqual(['Saving throws vs spells'])
  })
  it('a subrace’s defences join the race’s: Stout Resilience, Duergar Resilience', () => {
    expect(race('halfling', 'stout')).toMatchObject({ resistances: ['poison'], advantages: ['Saving throws vs frightened', 'Saving throws vs poison'] })
    expect(race('halfling', 'lightfoot').resistances ?? []).toEqual([])
    expect(race('dwarf', 'duergar').advantages).toEqual(expect.arrayContaining(['Saving throws vs poison', 'Saving throws vs illusions', 'Saving throws vs charmed', 'Saving throws vs paralyzed']))
    expect(race('dwarf', 'hill-dwarf').advantages).not.toContain('Saving throws vs illusions')
  })
})

describe('race ability increases, tools and weapons as the books give them', () => {
  const race = (slug: string, subrace?: string, picks: Record<string, string> = {}) => raceOf(char(slug, subrace, picks))
  it('the newer books’ races place their increases; the Locathah is +2 STR, +1 DEX (LR)', () => {
    for (const slug of ['fairy', 'kender', 'giff', 'hadozee', 'harengon', 'owlin']) {
      expect(race(slug), slug).toMatchObject({ abilityBonuses: {}, chooseAbilityBonuses: 3 })
    }
    expect(race('owlin').onlyTwoAndOne).toBe(true)
    expect(race('kender').onlyTwoAndOne).toBeUndefined()
    expect(race('locathah').abilityBonuses).toEqual({ str: 2, dex: 1 })
  })
  it('tools picked for the race: the dwarf’s three, any for the warforged and vedalken, two for the autognome', () => {
    expect(race('dwarf', 'hill-dwarf').toolChoice?.from).toEqual(["Smith's tools", "Brewer's supplies", "Mason's tools"])
    expect(race('warforged').toolChoice?.kind).toBe('any')
    expect(race('warforged').grantedTools ?? []).toEqual([])   // no longer a tool called “one tool of your choice”
    expect(race('vedalken').toolChoice?.kind).toBe('any')
    expect(race('autognome').toolChoice).toMatchObject({ kind: 'any', count: 2 })
    expect(race('githyanki').toolChoice?.kind).toBe('skill-or-tool')   // Decadent Mastery
    expect(race('githyanki').grantedLanguages).toContain('one language of your choice')
    expect(race('human', undefined, { human: 'mark-of-making' }).toolChoice?.kind).toBe('artisan')
  })
  it('weapon and armor training: the hobgoblin’s light armor and two martial weapons, the sea elf’s four', () => {
    expect(race('hobgoblin')).toMatchObject({ grantedArmor: ['light'], weaponChoice: { count: 2, kind: 'martial' } })
    expect(race('sea-elf').grantedWeapons).toEqual(['spears', 'tridents', 'light crossbows', 'nets'])
  })
  it('a Monsters of the Multiverse version leaves the older book’s picks behind', () => {
    expect(race('hobgoblin', undefined, { version: 'motm' })).toMatchObject({ grantedArmor: [] })
    expect(race('hobgoblin', undefined, { version: 'motm' }).weaponChoice).toBeUndefined()
    expect(race('githyanki', undefined, { version: 'motm' }).toolChoice).toBeUndefined()
    expect(race('sea-elf', undefined, { version: 'motm' }).grantedWeapons).toEqual([])
  })
  it('the sheet names the dwarf’s picked tool as from the race', () => {
    const dwarf = makeChar([{ classSlug: 'fighter', level: 1 }], {}, { raceSlug: 'dwarf', subraceSlug: 'hill-dwarf', toolProficiencies: ["Mason's tools"] })
    expect(proficiencySources(dwarf, data, []).tools.get(profKey("Mason's tools"))).toEqual(['Dwarf'])
  })
})
