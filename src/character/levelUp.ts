import { ABILITIES, Character, CharacterClass, FeatureChoice, type Ability } from './model'
import { touchUpdated } from './create'
import { MULTICLASS_PROF_GRANTS, subclassProficiencies } from '../data/classData'
import { raiseScore, scoreMaximum, type ClassResource } from './derive'

export interface LevelUpChoices {
  classSlug: string
  hpRoll: number
  subclassSlug?: string
  asiOrFeat?: { type: 'asi'; ability1: string; ability2: string } | { type: 'feat'; featSlug: string }
  newSkillExpertise?: string[]
  fightingStyle?: string
  spellsKnown?: string[]
  featureChoices?: FeatureChoice[]
  // (Multiclassing never grants saving throw proficiencies — PHB p.164.)
  multiclassSkill?: string          // for multiclassing: skill prof picked from limited list
  multiclassTool?: string           // for multiclassing into bard: the musical instrument picked
  landTerrain?: string              // Druid Circle of the Land terrain choice
  runeChoices?: string[]            // Rune Knight: new rune slugs to add
  hunterChoice?: string             // Ranger Hunter: choice slug for this level
  totemTierKey?: string             // Totem Warrior: featuresChosen key ('totem-spirit'|'totem-aspect'|'totem-attunement')
  totemAnimal?: string              // Totem Warrior: chosen animal slug
  stormAura?: string                // Storm Herald: chosen aura slug (desert|sea|tundra)
  fourElementsDisciplines?: string[] // Four Elements Monk: discipline slugs to add
}

const ASI_LEVELS: Record<string, number[]> = {
  fighter: [4, 6, 8, 12, 14, 16, 19],
  rogue: [4, 8, 10, 12, 16, 19],
  default: [4, 8, 12, 16, 19],
}

export function asiLevelsForClass(classSlug: string): number[] {
  return ASI_LEVELS[classSlug] ?? ASI_LEVELS.default
}

/** Add the skills, tools, armor, weapons and languages a subclass grants outright. */
export function applySubclassProficiencies(char: Character, classSlug: string, subclassSlug: string): Character {
  const gp = subclassProficiencies(classSlug, subclassSlug)
  // Case-insensitive, so "Smith's Tools" isn't added next to "Smith's tools"
  const merge = (have: string[], add: string[] = []) => {
    const seen = new Set(have.map(x => x.toLowerCase()))
    return [...have, ...add.filter(x => !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()))]
  }
  return {
    ...char,
    skillProficiencies: merge(char.skillProficiencies, gp.skills),
    toolProficiencies: merge(char.toolProficiencies, gp.tools),
    armorProficiencies: merge(char.armorProficiencies, gp.armor),
    weaponProficiencies: merge(char.weaponProficiencies, gp.weapons),
    languages: merge(char.languages, gp.languages),
  }
}

/** Ability scores and saves changed by a level-up or a feat (not by hand) move the baselines the
 *  sheet's resets restore to by the same amount, so any hand edits stay flagged. */
export function shiftBaselines(
  before: Character,
  after: Pick<Character, 'abilityScores' | 'saveProficiencies'>,
): Pick<Character, 'abilityBaseline' | 'saveBaseline'> {
  const base = before.abilityBaseline ?? before.abilityScores
  const abilityBaseline = { ...base }
  for (const a of ABILITIES) abilityBaseline[a] = base[a] + after.abilityScores[a] - before.abilityScores[a]
  const gained = after.saveProficiencies.filter(s => !before.saveProficiencies.includes(s))
  return { abilityBaseline, saveBaseline: [...new Set([...(before.saveBaseline ?? before.saveProficiencies), ...gained])] }
}

/** A limited use whose maximum went up with the level gains the difference too (Ki 4 of 4 → 5 of 5,
 *  not 4 of 5; 2 of 4 → 3 of 5). Only stored counts change: a missing one already means full. */
export function raiseResources(stored: Record<string, number>, before: ClassResource[], after: ClassResource[]): Record<string, number> {
  const next = { ...stored }
  for (const r of after) {
    const old = before.find(b => b.key === r.key)
    // (an Arcane Ward's hit points don't grow with its maximum)
    if (next[r.key] === undefined || r.max === null || r.fades) continue
    if (old?.max === null || old === undefined) { delete next[r.key]; continue }   // new or unlimited before: full
    if (r.max > old.max) next[r.key] = Math.min(r.max, next[r.key] + r.max - old.max)
  }
  return next
}

export function applyLevelUp(char: Character, choices: LevelUpChoices): Character {
  let next = { ...char }

  const existingEntry = next.classes.find(c => c.classSlug === choices.classSlug)
  if (existingEntry) {
    next = {
      ...next,
      classes: next.classes.map(c =>
        c.classSlug === choices.classSlug
          ? { ...c, level: c.level + 1, hitDieRolls: [...c.hitDieRolls, choices.hpRoll] }
          : c
      ),
    }
  } else {
    const newEntry: CharacterClass = {
      classSlug: choices.classSlug,
      level: 1,
      hitDieRolls: [choices.hpRoll],
    }
    next = { ...next, classes: [...next.classes, newEntry] }
  }

  if (choices.subclassSlug) {
    next = {
      ...next,
      classes: next.classes.map(c =>
        c.classSlug === choices.classSlug ? { ...c, subclassSlug: choices.subclassSlug } : c
      ),
    }
    // Auto-apply fixed proficiencies the subclass grants on selection.
    next = applySubclassProficiencies(next, choices.classSlug, choices.subclassSlug)
  }

  if (choices.asiOrFeat) {
    if (choices.asiOrFeat.type === 'asi') {
      const { ability1, ability2 } = choices.asiOrFeat
      const scores = { ...next.abilityScores } as Record<string, number>
      // To the score's maximum (20, or more after a manual or Primal Champion), never lowering it
      if (ability1 === ability2) {
        scores[ability1] = raiseScore(scores[ability1] ?? 10, 2, scoreMaximum(next, ability1 as Ability))
      } else {
        scores[ability1] = raiseScore(scores[ability1] ?? 10, 1, scoreMaximum(next, ability1 as Ability))
        scores[ability2] = raiseScore(scores[ability2] ?? 10, 1, scoreMaximum(next, ability2 as Ability))
      }
      next = { ...next, abilityScores: scores as Character['abilityScores'] }
    } else {
      const existingChoices = next.featuresChosen.filter(f => f.key !== 'feat')
      next = {
        ...next,
        featuresChosen: [
          ...existingChoices,
          { key: `feat-${choices.classSlug}-${Date.now()}`, value: choices.asiOrFeat.featSlug },
        ],
      }
    }
  }

  // Primal Champion (Barbarian 20): STR and CON +4, to a maximum of 24
  if (choices.classSlug === 'barbarian' && next.classes.find(c => c.classSlug === 'barbarian')?.level === 20) {
    const s = next.abilityScores
    next = { ...next, abilityScores: { ...s, str: raiseScore(s.str, 4, scoreMaximum(next, 'str')), con: raiseScore(s.con, 4, scoreMaximum(next, 'con')) } }
  }

  // Apply multiclass limited proficiency grants (armor, weapons, tools)
  const isMulticlass = next.classes.find(c => c.classSlug === choices.classSlug)?.level === 1
    && choices.hpRoll > 0
    && next.classes.length > 1
  if (isMulticlass) {
    const grant = MULTICLASS_PROF_GRANTS[choices.classSlug]
    if (grant) {
      if (grant.armor?.length) {
        next = { ...next, armorProficiencies: [...new Set([...next.armorProficiencies, ...grant.armor])] }
      }
      if (grant.weapons?.length) {
        next = { ...next, weaponProficiencies: [...new Set([...next.weaponProficiencies, ...grant.weapons])] }
      }
      if (grant.tools?.length) {
        next = { ...next, toolProficiencies: [...new Set([...next.toolProficiencies, ...grant.tools])] }
      }
    }
    if (choices.multiclassSkill) {
      next = { ...next, skillProficiencies: [...new Set([...next.skillProficiencies, choices.multiclassSkill])] }
    }
    if (choices.multiclassTool) {
      next = { ...next, toolProficiencies: [...new Set([...next.toolProficiencies, choices.multiclassTool])] }
    }
  }

  // Fighting style (picked at Fighter L1, Paladin/Ranger L2 — also for multiclass entry)
  if (choices.fightingStyle) {
    // Champion's Additional Fighting Style at fighter 10 is a second style, kept under its own key
    const entry = next.classes.find(c => c.classSlug === choices.classSlug)
    const champion = choices.classSlug === 'fighter' && entry?.subclassSlug === 'champion' && entry.level === 10
    const styleKey = champion ? 'fighting-style-champion' : `fighting-style-${choices.classSlug}`
    // The Creator's plain 'fighting-style' key belongs to the character's first class
    const hasStyle = next.featuresChosen.some(f =>
      f.key === styleKey || (!champion && f.key === 'fighting-style' && next.classes[0]?.classSlug === choices.classSlug))
    if (!hasStyle) {
      next = { ...next, featuresChosen: [...next.featuresChosen, { key: styleKey, value: choices.fightingStyle }] }
    }
  }

  // Circle of the Land terrain
  if (choices.landTerrain) {
    next = {
      ...next,
      featuresChosen: [...next.featuresChosen.filter(f => f.key !== 'land-terrain'), { key: 'land-terrain', value: choices.landTerrain }],
    }
  }

  // Rune Knight rune choices (merge with existing)
  if (choices.runeChoices?.length) {
    const existing = (() => {
      const fc = next.featuresChosen.find(f => f.key === 'runes')
      if (!fc) return []
      return Array.isArray(fc.value) ? fc.value : [fc.value]
    })()
    const merged = [...new Set([...existing, ...choices.runeChoices])]
    next = { ...next, featuresChosen: [...next.featuresChosen.filter(f => f.key !== 'runes'), { key: 'runes', value: merged }] }
  }

  // Totem Warrior animal choice (tier key distinguishes spirit/aspect/attunement)
  if (choices.totemTierKey && choices.totemAnimal) {
    next = { ...next, featuresChosen: [...next.featuresChosen.filter(f => f.key !== choices.totemTierKey!), { key: choices.totemTierKey, value: choices.totemAnimal }] }
  }

  // Storm Herald aura choice (one-time)
  if (choices.stormAura) {
    next = { ...next, featuresChosen: [...next.featuresChosen.filter(f => f.key !== 'storm-aura'), { key: 'storm-aura', value: choices.stormAura }] }
  }

  // Four Elements disciplines (accumulate)
  if (choices.fourElementsDisciplines?.length) {
    const existing = (() => {
      const fc = next.featuresChosen.find(f => f.key === 'four-elements')
      if (!fc) return []
      return Array.isArray(fc.value) ? fc.value : [fc.value]
    })()
    const merged = [...new Set([...existing, ...choices.fourElementsDisciplines])]
    next = { ...next, featuresChosen: [...next.featuresChosen.filter(f => f.key !== 'four-elements'), { key: 'four-elements', value: merged }] }
  }

  // Hunter subclass choice
  if (choices.hunterChoice) {
    const newLevel = next.classes.find(c => c.classSlug === choices.classSlug)?.level ?? 0
    const levelKey = `hunter-${newLevel}`
    next = { ...next, featuresChosen: [...next.featuresChosen.filter(f => f.key !== levelKey), { key: levelKey, value: choices.hunterChoice }] }
  }

  if (choices.newSkillExpertise?.length) {
    next = { ...next, skillExpertise: [...new Set([...next.skillExpertise, ...choices.newSkillExpertise])] }
  }

  if (choices.spellsKnown?.length) {
    const existing = new Set(next.spells.map(s => s.spellSlug))
    const newSpells = choices.spellsKnown
      .filter(slug => !existing.has(slug))
      .map(slug => ({
        spellSlug: slug,
        name: slug,
        classSlug: choices.classSlug,
        prepared: false,
        isHomebrew: false,
      }))
    next = { ...next, spells: [...next.spells, ...newSpells] }
  }

  if (choices.featureChoices?.length) {
    // Each key holds one value (the full list for invocations, infusions, maneuvers, …), so a
    // new value replaces the old one rather than sitting beside it
    const newKeys = new Set(choices.featureChoices.map(f => f.key))
    next = { ...next, featuresChosen: [...next.featuresChosen.filter(f => !newKeys.has(f.key)), ...choices.featureChoices] }
  }

  return touchUpdated(next)
}
