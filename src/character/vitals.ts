// What follows from a saved character, worked out the way the sheet does it: feats, item bonuses,
// ability scores with items and running potions applied, every skill proficiency it has, and its
// resting numbers (maximum HP, AC, passive scores, spell save DC) for the Vault and the party page.
// Fight effects that live only in the sheet's session (Rage, Bless, spells cast on you) aren't
// here; the sheet adds those itself.
import type { Character } from './model'
import type { ContentData } from '../content/ContentProvider'
import { hpMax, totalLevel, passivePerception, skillMod, spellSaveDC } from './derive'
import { featChoicesOf, featPicksOf, sumFeatBonuses } from './featBonuses'
import { sumItemBonuses, effectiveAbilityScores } from './itemBonuses'
import { runningPotions, sumPotionEffects } from './potionEffects'
import { conditionEffects } from './conditionEffects'
import { featProficiencies } from './featProficiencies'
import { subclassChoiceEffects } from '../data/subclassChoices'
import { classDefenses } from './classDefenses'
import { infusionBonus } from '../data/classData'
import { artificerLevelOf, computeFullAC, resolveArmor, toSkillKey } from '../routes/sheet/helpers'
import { characterRace } from './race'
import { characterBackground } from './background'

type Content = ContentData
export type ItemBonuses = ReturnType<typeof sumItemBonuses>

/** Whether a `featuresChosen` key records a feat taken (`feat-l1`, `feat-background`, `feat-<class>-…`,
 *  `feat-manual-…`). `feat-expertise-<feat>` is the skill a feat's Expertise went to, not a feat. */
export function isFeatKey(key: string): boolean {
  return key.startsWith('feat-') && !key.startsWith('feat-expertise-')
}

/** The feats a character has taken (every `feat-…` choice) */
export function featSlugsOf(char: Pick<Character, 'featuresChosen'>): string[] {
  return char.featuresChosen
    .filter(fc => isFeatKey(fc.key))
    .map(fc => typeof fc.value === 'string' ? fc.value : fc.value[0])
}

/** Equipped items' passive bonuses, plus an attuned Enhanced Arcane Focus in hand (its +1/+2 to spell
 *  attacks, like a magic focus) and worn, attuned Resistant Armor ("resistant-armor@fire") */
export function itemBonusesOf(char: Character, content: Pick<ContentData, 'items'>): ItemBonuses {
  const b = sumItemBonuses(char.equipment, content.items)
  const artificerLevel = artificerLevelOf(char)
  const focus = Math.max(0, ...char.equipment.filter(e => e.equipped).map(e => infusionBonus(e, artificerLevel, 'spellAttack')))
  const resisted = char.equipment
    .filter(e => e.equipped && e.attuned && e.infusion?.startsWith('resistant-armor@'))
    .map(e => ({ name: e.infusion!.split('@')[1], source: `${e.name} (Resistant Armor)` }))
  if (!focus && resisted.length === 0) return b
  return {
    ...b, spellAttackBonus: b.spellAttackBonus + focus, resistances: [...new Set([...b.resistances, ...resisted.map(r => r.name)])],
    defenses: { ...b.defenses, resistances: [...b.defenses.resistances, ...resisted] },
  }
}

/** The character with items' and potions' ability score overrides and bonuses applied (the same
 *  object when nothing changes them) */
export function effectiveCharOf(char: Character, itemBonuses: ItemBonuses, potionOverrides: Record<string, number>): Character {
  const scoreOverrides = { ...itemBonuses.abilityScoreOverrides }
  for (const [ab, v] of Object.entries(potionOverrides)) scoreOverrides[ab] = Math.max(scoreOverrides[ab] ?? 0, v)
  const scores = effectiveAbilityScores(char.abilityScores as Record<string, number>, { ...itemBonuses, abilityScoreOverrides: scoreOverrides })
  return scores === (char.abilityScores as Record<string, number>) ? char : { ...char, abilityScores: scores as Character['abilityScores'] }
}

/** effectiveChar plus every skill proficiency and expertise it gets on its own (background, race,
 *  feats, items), so skill modifiers always come out right */
export function skillCharOf(char: Character, effectiveChar: Character, content: Content, featSlugs: string[], itemBonuses: ItemBonuses): Character {
  const bg = characterBackground(content.backgrounds, char)?.skillProficiencies.map(toSkillKey) ?? []
  const race = characterRace(content.races, char)?.grantedSkills?.map(toSkillKey) ?? []
  const featProfs = [
    ...featSlugs.flatMap(slug => content.feats.find(f => f.slug === slug)?.grantedSkillProficiencies?.map(toSkillKey) ?? []),
    ...featProficiencies(char, content.feats, featSlugs).skills.map(s => toSkillKey(s.name)),   // chosen on the feat's card (Skilled)
  ]
  // A subclass's skill choices (Blessings of Knowledge's, with expertise)
  const choices = subclassChoiceEffects(char)
  const featExpert = [
    ...featSlugs.flatMap(slug => content.feats.find(f => f.slug === slug)?.grantedSkillExpertise?.map(toSkillKey) ?? []),
    ...choices.expertise.map(s => toSkillKey(s.name)),
  ]
  return {
    ...effectiveChar,
    skillProficiencies: [...new Set([...char.skillProficiencies, ...bg, ...race, ...featProfs, ...choices.skills.map(s => toSkillKey(s.name)), ...itemBonuses.skillProficiencies])],
    skillExpertise: [...new Set([...char.skillExpertise, ...featExpert, ...itemBonuses.skillExpertise])],
  }
}

export interface RestingVitals {
  maxHp: number
  ac: number
  acSource: string
  passivePerception: number
  passiveInvestigation: number
  passiveInsight: number
  /** The best spell save DC across the character's classes, or null for a non-caster */
  spellSaveDC: number | null
}

/** Maximum HP, AC, passives and spell save DC as the sheet shows them, minus session-only effects */
export function restingVitals(char: Character, content: Content): RestingVitals {
  const featSlugs = featSlugsOf(char)
  const featBonuses = sumFeatBonuses(featSlugs, content.feats, featChoicesOf(char), featPicksOf(char))
  const itemBonuses = itemBonusesOf(char, content)
  const fx = sumPotionEffects(runningPotions(char, content.items))
  const effectiveChar = effectiveCharOf(char, itemBonuses, fx.abilityOverrides)
  const skillChar = skillCharOf(char, effectiveChar, content, featSlugs, itemBonuses)
  const raceDef = characterRace(content.races, char)
  // A Wild Shape form (kept as a summon) brings its own AC
  const form = char.summons.find(s => s.templateKey === 'wild-shape')
  const armor = computeFullAC(effectiveChar, featBonuses.naturalArmorBase, content.items, raceDef, itemBonuses.acBonus, featSlugs.includes('medium-armor-master') ? 3 : 2)
  const dcs = char.classes.map(c => spellSaveDC(effectiveChar, c.classSlug, content)).filter(dc => dc > 0)
  // Class features that add to AC at rest: Soul of the Forge in heavy armor, Durable Magic while concentrating
  const worn = char.equipment.filter(e => e.equipped).map(e => resolveArmor(e, content.items)).filter(a => !!a)
  const classAc = form ? [] : classDefenses(effectiveChar, {
    bodyArmor: worn.find(a => a.type !== 'shield')?.type, shield: worn.some(a => a.type === 'shield'), concentrating: !!char.concentratingOn,
  }).acBonus
  return {
    // exhaustion 4 halves it, as on the sheet
    maxHp: Math.floor((hpMax(effectiveChar, content) + (featBonuses.hpBonusPerLevel + itemBonuses.hpBonusPerLevel) * totalLevel(char)) * fx.hpMultiplier
      / (conditionEffects(char.conditions, char.exhaustionLevel, []).maxHpHalved ? 2 : 1)),
    ac: (form ? form.ac : armor.ac) + fx.acBonus + classAc.reduce((s, b) => s + b.bonus, 0),
    acSource: (form ? `${form.name} (Wild Shape)` : armor.source) + (fx.acBonus ? ` +${fx.acBonus} potion` : '') + classAc.map(b => ` +${b.bonus} ${b.source}`).join(''),
    passivePerception: passivePerception(skillChar) + featBonuses.passivePerceptionBonus + itemBonuses.abilityCheckBonus,
    passiveInvestigation: 10 + skillMod(skillChar, 'investigation') + featBonuses.passiveInvestigationBonus + itemBonuses.abilityCheckBonus,
    passiveInsight: 10 + skillMod(skillChar, 'insight') + itemBonuses.abilityCheckBonus,
    spellSaveDC: dcs.length ? Math.max(...dcs) + itemBonuses.spellDCBonus : null,
  }
}
