import type { ItemDef } from '../content/loaders'
import type { Character, EquipmentItem } from './model'
import type { ClassDefenses } from './classDefenses'

/** What items give that the sheet shows with the item's name, in the shape class features give theirs:
 *  the model adds them to `classDefenses()` (defences with their sources, save and skill marks,
 *  initiative advantage, speeds, notes) */
export type ItemDefenses = Pick<ClassDefenses, 'resistances' | 'immunities' | 'conditionImmunities' | 'advantages' | 'saveAdvantage' | 'skillAdvantage' | 'speeds' | 'initiativeAdvantage' | 'notes'>

export interface ItemBonuses {
  acBonus: number
  savingThrowBonus: number
  abilityCheckBonus: number
  spellDCBonus: number
  spellAttackBonus: number
  abilityScoreOverrides: Record<string, number>
  abilityScoreBonuses: Record<string, number>
  resistances: string[]
  immunities: string[]
  conditionImmunities: string[]
  skillProficiencies: string[]
  skillExpertise: string[]
  defenses: ItemDefenses
  weaponProficiencies: string[]
  /** Extra damage with some weapons, by slug (Bracers of Archery: +2 with longbows and shortbows) */
  weaponDamageBonus: { weapons: string[]; bonus: number; source: string }[]
  /** Added to the hit point maximum for each character level (Berserker Axe) */
  hpBonusPerLevel: number
  /** The walking speed is at least this (Boots of Striding and Springing) */
  walkSpeedMin: { feet: number; source: string } | null
  /** The walking speed is multiplied by this (Boots of Speed, switched on) */
  speedMultiplier: { factor: number; source: string } | null
}

/** Whether an item's magic is working: it must be worn/held (rings count as worn) and,
 *  if it requires attunement, attuned. */
export function itemIsActive(slot: EquipmentItem, def: ItemDef | undefined): boolean {
  const worn = slot.equipped || def?.type === 'Ring'
  if (!worn) return false
  return !def?.attunement || slot.attuned
}

/** Aggregate passive mechanical bonuses from a character's equipped items. */
export function sumItemBonuses(equipment: EquipmentItem[], items: ItemDef[]): ItemBonuses {
  const out: ItemBonuses = {
    acBonus: 0, savingThrowBonus: 0, abilityCheckBonus: 0,
    spellDCBonus: 0, spellAttackBonus: 0,
    abilityScoreOverrides: {}, abilityScoreBonuses: {},
    resistances: [], immunities: [], conditionImmunities: [],
    skillProficiencies: [], skillExpertise: [],
    defenses: { resistances: [], immunities: [], conditionImmunities: [], advantages: [], saveAdvantage: [], skillAdvantage: [], speeds: [], initiativeAdvantage: [], notes: [] },
    weaponProficiencies: [], weaponDamageBonus: [], hpBonusPerLevel: 0, walkSpeedMin: null, speedMultiplier: null,
  }
  const d = out.defenses
  const bySlug = new Map(items.map(i => [i.slug, i]))
  // Armor of no one kind (Mithral, "medium or heavy") has no stats of its own: it's still armor,
  // whether or not its kind has been picked on its card
  const wearingArmorOrShield = equipment.some(e => {
    if (!e.equipped) return false
    const def = bySlug.get(e.itemSlug)
    return !!def?.armorStats || !!e.baseArmor || def?.type === 'Armor'
  })
  for (const slot of equipment) {
    const def = bySlug.get(slot.itemSlug)
    // "While you are attuned to this weapon, your hit point maximum increases" (Berserker Axe): held or not
    if (def?.hpBonusPerLevel && (def.attunement ? slot.attuned : itemIsActive(slot, def))) out.hpBonusPerLevel += def.hpBonusPerLevel
    if (!def || !itemIsActive(slot, def)) continue
    if (def.requiresUnarmored && wearingArmorOrShield) continue
    const source = slot.name || def.name
    out.acBonus            += def.acBonus            ?? 0
    out.savingThrowBonus   += def.savingThrowBonus   ?? 0
    out.abilityCheckBonus  += def.abilityCheckBonus  ?? 0
    out.spellDCBonus       += def.spellDCBonus       ?? 0
    out.spellAttackBonus   += def.spellAttackBonus   ?? 0
    if (def.abilityScoreOverride) {
      for (const [ab, val] of Object.entries(def.abilityScoreOverride)) {
        if ((out.abilityScoreOverrides[ab] ?? 0) < val) out.abilityScoreOverrides[ab] = val
      }
    }
    if (def.abilityScoreBonus) {
      for (const [ab, val] of Object.entries(def.abilityScoreBonus)) {
        out.abilityScoreBonuses[ab] = (out.abilityScoreBonuses[ab] ?? 0) + val
      }
    }
    // A resistance picked on the item's card (Ring of Resistance), none until it is
    const picked = def.resistanceChoice?.options.find(o => o.key === slot.state)?.resistance
    const resists = [...(def.grantedResistances ?? []), ...(picked ? [picked] : [])]
    out.resistances.push(...resists)
    if (def.grantedImmunities)            out.immunities.push(...def.grantedImmunities)
    if (def.grantedConditionImmunities)   out.conditionImmunities.push(...def.grantedConditionImmunities)
    if (def.grantedSkillProficiencies)    out.skillProficiencies.push(...def.grantedSkillProficiencies)
    if (def.grantedSkillExpertise)        out.skillExpertise.push(...def.grantedSkillExpertise)
    // The same, and the rest, with the item named as their source
    const from = (names: string[] = []) => names.map(name => ({ name, source }))
    d.resistances.push(...from(resists))
    d.immunities.push(...from(def.grantedImmunities))
    d.conditionImmunities.push(...from(def.grantedConditionImmunities))
    d.advantages.push(...from(def.advantages))
    d.notes.push(...from(def.notes))
    for (const ability of def.saveAdvantage ?? []) d.saveAdvantage.push({ ability, source })
    for (const a of def.skillAdvantage ?? []) d.skillAdvantage.push({ skill: a.skill, source: a.when ? `${source} (${a.when})` : source })
    if (def.initiativeAdvantage) d.initiativeAdvantage.push(source)
    for (const sp of def.speeds ?? []) d.speeds.push({ ...sp, source })
    if (def.walkSpeedMin && def.walkSpeedMin > (out.walkSpeedMin?.feet ?? 0)) out.walkSpeedMin = { feet: def.walkSpeedMin, source }
    // Switched on on its card (Boots of Speed)
    const factor = def.states?.options.find(o => o.key === slot.state)?.speedMultiplier
    if (factor && factor > (out.speedMultiplier?.factor ?? 1)) out.speedMultiplier = { factor, source }
    if (def.weaponProficiencies) out.weaponProficiencies.push(...def.weaponProficiencies)
    if (def.weaponDamageBonus) out.weaponDamageBonus.push({ ...def.weaponDamageBonus, source })
  }
  return out
}

/** Items' defences, advantages, speeds and notes joined to what class features give (the sheet model
 *  shows both the same way, each with its source) */
export function addItemDefenses(into: ClassDefenses, items: ItemDefenses): ClassDefenses {
  into.resistances.push(...items.resistances)
  into.immunities.push(...items.immunities)
  into.conditionImmunities.push(...items.conditionImmunities)
  into.advantages.push(...items.advantages)
  into.saveAdvantage.push(...items.saveAdvantage)
  into.skillAdvantage.push(...items.skillAdvantage)
  into.speeds.push(...items.speeds)
  into.initiativeAdvantage.push(...items.initiativeAdvantage)
  into.notes.push(...items.notes)
  return into
}

/** The character with the weapons its working items make it proficient with (Bracers of Archery:
 *  longbow and shortbow), for proficiency checks; the same object when there are none */
export function withItemWeapons<C extends Pick<Character, 'weaponProficiencies' | 'equipment'>>(char: C, items: ItemDef[]): C {
  const have = new Set(char.weaponProficiencies.map(w => w.toLowerCase()))
  const more = [...new Set(sumItemBonuses(char.equipment, items).weaponProficiencies)].filter(w => !have.has(w.toLowerCase()))
  return more.length ? { ...char, weaponProficiencies: [...char.weaponProficiencies, ...more] } : char
}

/** Apply ability score overrides/bonuses from items to produce effective scores.
 *  Returns the original scores object if nothing changed (no allocation). */
export function effectiveAbilityScores(
  base: Record<string, number>,
  bonuses: ItemBonuses,
): Record<string, number> {
  const hasOverride = Object.keys(bonuses.abilityScoreOverrides).length > 0
  const hasBonus    = Object.keys(bonuses.abilityScoreBonuses).length > 0
  if (!hasOverride && !hasBonus) return base

  const scores = { ...base }
  for (const [ab, val] of Object.entries(bonuses.abilityScoreOverrides)) {
    if (val > (scores[ab] ?? 10)) scores[ab] = val
  }
  for (const [ab, bonus] of Object.entries(bonuses.abilityScoreBonuses)) {
    // Item bonuses cap at 20 but never lower a score that's already above it
    const current = scores[ab] ?? 10
    scores[ab] = Math.max(current, Math.min(20, current + bonus))
  }
  return scores
}
