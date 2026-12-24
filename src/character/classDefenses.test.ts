import { describe, it, expect } from 'vitest'
import { classDefenses } from './classDefenses'
import { classSaveProficiencies, deriveClassResources, initiativeFeatures } from './derive'
import { damageAfterDefenses } from './conditionEffects'
import { raiseResources } from './levelUp'
import { CLASS_FORMS, classFormsOf, formCost } from './classForms'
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

describe('Totem Warrior (PHB p.50, SCAG p.122)', () => {
  const totem = (level: number, spirit: string, aspect?: string, attunement?: string) => char('barbarian', 'totem-warrior', level,
    { 'totem-spirit': spirit, ...(aspect ? { 'totem-aspect': aspect } : {}), ...(attunement ? { 'totem-attunement': attunement } : {}) }, { str: 16 })

  it('the Elk spirit adds 15 ft while raging, not in heavy armor; the Eagle’s Dash and opportunity attacks are a note', () => {
    expect(classDefenses(totem(3, 'elk'), { raging: true }).walkBonus).toEqual([{ feet: 15, source: 'Elk Spirit' }])
    expect(classDefenses(totem(3, 'elk')).walkBonus).toEqual([])
    expect(classDefenses(totem(3, 'elk'), { raging: true, bodyArmor: 'heavy' }).walkBonus).toEqual([])
    const eagle = classDefenses(totem(3, 'eagle'), { raging: true })
    expect(eagle.notes[0]).toMatchObject({ source: 'Eagle Spirit', name: expect.stringMatching(/disadvantage on opportunity attack rolls.*Dash action as a bonus action/) })
    expect(classDefenses(totem(3, 'eagle'), { raging: true, bodyArmor: 'heavy' }).notes).toEqual([])
  })

  it('the Eagle attunement flies at the walking speed while raging; the Bear aspect gives advantage; the Elk attunement’s DC', () => {
    const eagle = classDefenses(totem(14, 'bear', 'bear', 'eagle'), { raging: true })
    expect(eagle.speeds).toEqual([{ mode: 'fly', source: 'Eagle Attunement', when: expect.stringMatching(/short bursts/) }])
    expect(classDefenses(totem(14, 'bear', 'bear', 'eagle')).speeds).toEqual([])
    expect(eagle.advantages).toContainEqual({ name: 'Strength checks made to push, pull, lift or break objects', source: 'Aspect of the Bear' })
    // DC 8 + STR 3 + PB 5; 1d12 + STR
    expect(classDefenses(totem(14, 'bear', 'bear', 'elk'), { raging: true }).notes[0].name).toMatch(/DC 16 Strength save.*1d12 \+3 bludgeoning/)
  })
})

describe('forms taken for a while (classForms.ts)', () => {
  it('Starry Form: the Dragon’s 10s, its flight from 10th, Full of Stars from 14th; the Chalice and Archer with WIS', () => {
    const stars = (level: number) => char('druid', 'stars', level, {}, { wis: 16 })
    expect(classDefenses(stars(2)).minimumTen).toEqual([])
    const dragon = classDefenses(stars(2), { forms: { 'starry-form': ['dragon'] } })
    expect(dragon.minimumTen.map(m => m.on)).toEqual(['int', 'wis', 'concentration'])
    expect(dragon.speeds).toEqual([])
    expect(classDefenses(stars(10), { forms: { 'starry-form': ['dragon'] } }).speeds).toEqual([{ mode: 'fly', feet: 20, hover: true, source: 'Twinkling Constellations' }])
    expect(names(classDefenses(stars(13), { forms: { 'starry-form': ['archer'] } }).resistances)).toEqual([])
    expect(classDefenses(stars(14), { forms: { 'starry-form': ['archer'] } }).resistances).toEqual(['bludgeoning', 'piercing', 'slashing'].map(name => ({ name, source: 'Full of Stars' })))
    expect(classDefenses(stars(2), { forms: { 'starry-form': ['chalice'] } }).notes[0].name).toMatch(/regain 1d8 \+3 hit points/)
    expect(classDefenses(stars(10), { forms: { 'starry-form': ['archer'] } }).notes[0].name).toMatch(/2d8 \+3 radiant/)
    // another circle has no Starry Form
    expect(classDefenses(char('druid', 'moon', 10), { forms: { 'starry-form': ['dragon'] } }).minimumTen).toEqual([])
  })

  it('Umbral Form resists all damage but force and radiant, and the damage box halves fire but not force', () => {
    const shadow = char('sorcerer', 'shadow', 18)
    const umbral = classDefenses(shadow, { forms: { 'umbral-form': [] } })
    expect(umbral.resistances).toEqual([{ name: 'all damage but force and radiant', source: 'Umbral Form' }])
    expect(umbral.notes[0].name).toMatch(/move through other creatures and objects/)
    expect(classDefenses(char('sorcerer', 'shadow', 17), { forms: { 'umbral-form': [] } }).resistances).toEqual([])
    const defenses = { resistances: names(umbral.resistances), immunities: [] }
    expect(damageAfterDefenses(21, 'fire', defenses, true)).toMatchObject({ taken: 10, how: 'resisted' })
    expect(damageAfterDefenses(21, 'force', defenses, true).taken).toBe(21)
    expect(damageAfterDefenses(21, 'radiant', defenses, true).taken).toBe(21)
    // the Bear totem's one exception still works
    expect(damageAfterDefenses(21, 'psychic', { resistances: ['all damage but psychic'], immunities: [] }, true).taken).toBe(21)
  })

  it('Revelation in Flesh: each benefit picked, the swim speed twice the walking speed', () => {
    const aberrant = char('sorcerer', 'aberrant-mind', 14)
    const fx = classDefenses(aberrant, { forms: { 'revelation-in-flesh': ['fly', 'swim'] } })
    expect(fx.speeds).toEqual([{ mode: 'fly', hover: true, source: 'Revelation in Flesh' }, { mode: 'swim', times: 2, source: 'Revelation in Flesh' }])
    expect(fx.notes.map(n => n.name)).toEqual(['You can breathe underwater'])
    expect(classDefenses(aberrant, { forms: { 'revelation-in-flesh': ['sight'] } }).speeds).toEqual([])
    expect(classDefenses(char('sorcerer', 'aberrant-mind', 13), { forms: { 'revelation-in-flesh': ['fly'] } }).speeds).toEqual([])
  })

  it('Steps of Night, Writhing Tide, Giant’s Might, Avenging Angel and Invincible Conqueror', () => {
    expect(classDefenses(char('cleric', 'twilight', 6), { forms: { 'steps-of-night': [] } }).speeds).toEqual([{ mode: 'fly', source: 'Steps of Night', when: 'in dim light or darkness' }])
    expect(classDefenses(char('ranger', 'swarmkeeper', 7), { forms: { 'writhing-tide': [] } }).speeds).toEqual([{ mode: 'fly', feet: 10, hover: true, source: 'Writhing Tide' }])
    const giant = classDefenses(char('fighter', 'rune-knight', 10), { forms: { 'giants-might': [] } })
    expect(giant.saveAdvantage).toEqual([{ ability: 'str', source: "Giant's Might" }])
    expect(giant.checkAdvantage).toEqual([{ ability: 'str', source: "Giant's Might" }])
    expect(giant.notes[0].name).toMatch(/extra 1d8 damage/)
    expect(classDefenses(char('paladin', 'vengeance', 20), { forms: { 'avenging-angel': [] } }).speeds).toEqual([{ mode: 'fly', feet: 60, source: 'Avenging Angel' }])
    expect(names(classDefenses(char('paladin', 'conquest', 20), { forms: { 'invincible-conqueror': [] } }).resistances)).toEqual(['all damage'])
  })

  it('each form spends its own use or points, and Revelation in Flesh a point a benefit', () => {
    const forms = (c: ReturnType<typeof char>) => classFormsOf(c).map(f => f.def.key)
    expect(forms(char('druid', 'stars', 2))).toEqual(['starry-form'])
    expect(forms(char('druid', 'spores', 2))).toEqual(['symbiotic-entity'])
    expect(forms(char('sorcerer', 'shadow', 17))).toEqual([])
    const resources = new Set(deriveClassResources(char('sorcerer', 'aberrant-mind', 14)).map(r => r.key))
    for (const f of CLASS_FORMS) {
      const c = char(f.classSlug, f.subclassSlug, f.level)
      expect(deriveClassResources(c).some(r => r.key === f.cost.resource), `${f.key}: ${f.cost.resource}`).toBe(true)
    }
    const revelation = CLASS_FORMS.find(f => f.key === 'revelation-in-flesh')!
    expect(resources.has('sorcery-points')).toBe(true)
    expect(formCost(revelation, ['fly', 'swim', 'sight'])).toBe(3)
    expect(CLASS_FORMS.find(f => f.key === 'symbiotic-entity')!.tempHp!(5)).toBe(20)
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

  it('psychic resistances, Tokens of the Departed, Uncanny Dodge and Dread Ambusher (TCoE p.43, p.67, p.62; PHB p.96; XGtE p.42)', () => {
    expect(names(classDefenses(char('fighter', 'psi-warrior', 9)).resistances)).toEqual([])
    expect(names(classDefenses(char('fighter', 'psi-warrior', 10)).resistances)).toEqual(['psychic'])
    const aberrant = classDefenses(char('sorcerer', 'aberrant-mind', 6))
    expect(names(aberrant.resistances)).toEqual(['psychic'])
    expect(names(aberrant.advantages)).toEqual(['saving throws against being charmed or frightened'])
    expect(names(classDefenses(char('rogue', 'phantom', 9)).advantages)).toContain('death saving throws and Constitution saving throws, while a soul trinket is on your person')
    expect(classDefenses(char('rogue', 'thief', 5)).notes.map(n => n.source)).toEqual(['Uncanny Dodge'])
    expect(classDefenses(char('ranger', 'hunter', 15, { 'hunter-15': ['uncanny-dodge'] })).notes.map(n => n.source)).toContain('Uncanny Dodge')
    expect(classDefenses(char('ranger', 'gloom-stalker', 3)).notes.map(n => n.source)).toContain('Dread Ambusher')
  })

  it("Elegant Courtier's WIS to Persuasion and Otherworldly Glamour's to Charisma checks, at least +1 (XGtE p.31, TCoE p.59)", () => {
    expect(classDefenses(char('fighter', 'samurai', 7, {}, { wis: 14 })).checkBonus).toEqual([{ skill: 'persuasion', bonus: 2, source: 'Elegant Courtier' }])
    expect(classDefenses(char('fighter', 'samurai', 6, {}, { wis: 14 })).checkBonus).toEqual([])
    expect(classDefenses(char('ranger', 'fey-wanderer', 3, {}, { wis: 16 })).checkBonus).toEqual([{ ability: 'cha', bonus: 3, source: 'Otherworldly Glamour' }])
    expect(classDefenses(char('ranger', 'fey-wanderer', 3, {}, { wis: 8 })).checkBonus[0].bonus).toBe(1)
  })

  it("the Infiltrator's Powered Steps and Dampening Field while the armor is worn (TCoE p.17)", () => {
    const infiltrator = char('artificer', 'armorer', 3, { 'armorer-model': ['infiltrator'] })
    const worn = classDefenses(infiltrator, { bodyArmor: 'heavy' })
    expect(worn.walkBonus).toEqual([{ feet: 5, source: 'Powered Steps' }])
    expect(worn.skillAdvantage).toEqual([{ skill: 'stealth', source: 'Dampening Field' }])
    expect(classDefenses(infiltrator).walkBonus).toEqual([])
    expect(classDefenses(char('artificer', 'armorer', 3, { 'armorer-model': ['guardian'] }), { bodyArmor: 'heavy' }).walkBonus).toEqual([])
  })

  it("Ghost Walk and Hexblade's Curse while they're on (TCoE p.62, XGtE p.55)", () => {
    expect(classDefenses(char('rogue', 'phantom', 13), { forms: { 'ghost-walk': [] } }).speeds).toEqual([{ mode: 'fly', feet: 10, hover: true, source: 'Ghost Walk' }])
    expect(classDefenses(char('rogue', 'phantom', 13)).speeds).toEqual([])
    const hex = classDefenses(char('warlock', 'hexblade', 5, {}, { cha: 16 }), { forms: { 'hexblades-curse': [] } })
    expect(hex.notes.find(n => n.source === "Hexblade's Curse")?.name).toContain('add +3 to damage rolls')
    expect(hex.notes.find(n => n.source === "Hexblade's Curse")?.name).toContain('regain 8 hit points')
    expect(classFormsOf(char('warlock', 'hexblade', 1)).map(f => f.def.key)).toEqual(['hexblades-curse'])
  })
})
