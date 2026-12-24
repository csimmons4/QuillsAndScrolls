// Pure helpers and constants for the character sheet: weapon/armor resolution, AC, proficiency
// checks, resistances, skill sources, spell upcasting, conditions.
import { Character, SKILLS, type Ability } from '../../character/model'
import { useContent } from '../../content/ContentProvider'
import { abilityModFor } from '../../character/derive'
import { infusionBonus, MULTICLASS_PROF_GRANTS, optionalFeaturesTaken } from '../../data/classData'
import { languageChoicePlaceholder, splitRaceLanguages } from '../../data/raceData'
import { sumFeatBonuses } from '../../character/featBonuses'
import { itemIsActive, sumItemBonuses } from '../../character/itemBonuses'
import { armorKindsOf, type ArmorKind } from '../../character/proficiencies'
import { featProficiencies } from '../../character/featProficiencies'
import { kenseiWeapons, subclassChoiceEffects } from '../../data/subclassChoices'
import type { ClassDefenses, Sourced } from '../../character/classDefenses'
import { characterRace } from '../../character/race'
import { characterBackground } from '../../character/background'
import { cantripDiceAtLevel } from '../../data/spellMeta'
import type { WeaponStats, ArmorStats, ItemDef, SpellDef, ExtraDamage } from '../../content/loaders'

// ── Weapon / armor resolution ─────────────────────────────────────────────
// The lookup tables formerly defined here are now in `src/data/itemOverlay.ts`
// and merged into `ItemDef.weaponStats` / `ItemDef.armorStats` at load time.

export function slugify(s: string): string {
  return s.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
}

// True when `baseSlug` appears in `slug` as whole hyphen-separated words, so
// "flame-tongue-longsword" contains "longsword" but "nimbus-coronet" doesn't contain "net".
export function hasSlugWords(slug: string, baseSlug: string): boolean {
  return `-${slug}-`.includes(`-${baseSlug}-`)
}

export const AMMO_RE = /\b(bullets?|arrows?|bolts?|needles?|ammunition)\b/i

/** The extra properties picked for a weapon (a moonblade's runes), while its magic works */
export function weaponPropertiesOf(item: { itemSlug?: string; attuned?: boolean; properties?: string[] }, items: ItemDef[]): NonNullable<ItemDef['extraProperties']>['options'] {
  const def = item.itemSlug ? items.find(i => i.slug === item.itemSlug) : undefined
  if (!def?.extraProperties || !item.properties?.length || (def.attunement && !item.attuned)) return []
  return def.extraProperties.options.filter(o => item.properties!.includes(o.key))
}

export function resolveWeapon(item: { itemSlug: string; name: string; baseWeapon?: string; attuned?: boolean; state?: string; properties?: string[] }, items: ItemDef[]): WeaponStats | undefined {
  // A magic weapon of "any sword" the player said is a greatsword; a state can change what it deals
  // (Duskcrusher's radiant head)
  const own = (item.baseWeapon ? items.find(i => i.slug === item.baseWeapon)?.weaponStats : undefined)
    ?? items.find(i => i.slug === item.itemSlug)?.weaponStats
  if (own) {
    const magic = weaponMagicOf(item, items)
    // A moonblade's runes can make it finesse or thrown
    const props = weaponPropertiesOf(item, items)
    const thrown = props.find(p => p.thrown)?.thrown
    return {
      ...own, ...(magic.damageType ? { damageType: magic.damageType } : {}),
      ...(props.some(p => p.finesse) ? { finesse: true } : {}),
      ...(thrown && !own.range ? { thrown: true, range: thrown } : {}),
    }
  }
  const byName = items.find(i => i.slug === slugify(item.name))?.weaponStats
  if (byName) return byName
  // Fuzzy: for magic weapons like "Flame Tongue Longsword" match the base weapon.
  if (AMMO_RE.test(item.name)) return undefined
  const lower = slugify(item.name)
  for (const i of items) {
    if (i.weaponStats && hasSlugWords(lower, i.slug)) return i.weaponStats
  }
  return undefined
}

export function resolveArmor(item: { itemSlug: string; name: string; baseArmor?: string }, items: ItemDef[]): ArmorStats | undefined {
  // A magic armor of "medium or heavy" the player said is a breastplate (Mithral: no Stealth or STR drawback)
  const chosen = item.baseArmor ? items.find(i => i.slug === item.baseArmor)?.armorStats : undefined
  if (chosen) {
    return items.find(i => i.slug === item.itemSlug)?.lightened ? { ...chosen, stealthDisadvantage: false, minStrength: undefined } : chosen
  }
  const direct = items.find(i => i.slug === item.itemSlug)?.armorStats
  if (direct) return direct
  const byName = items.find(i => i.slug === slugify(item.name))?.armorStats
  if (byName) return byName
  const lower = slugify(item.name)
  for (const i of items) {
    if (i.armorStats && hasSlugWords(lower, i.slug)) return i.armorStats
  }
  return undefined
}

export type BodySlotKey = 'helmet' | 'eyes' | 'amulet' | 'cloak' | 'robe' | 'bracers' | 'gloves' | 'belt' | 'boots' | 'backpack'

export function slotFromWords(text: string): BodySlotKey | null {
  const n = text.toLowerCase()
  if (/\b(helm|helmet|crown|circlet|coronet|hat|cap|hood|headband|headdress|tiara|diadem|wreath|turban)\b/.test(n)) return 'helmet'
  if (/\b(goggles|mask|masque|spectacles|lenses|visor|monocle|eye ?patch|eyes of)\b/.test(n)) return 'eyes'
  if (/\b(amulet|necklace|periapt|pendant|talisman|choker|medallion|locket|torc|brooch|badge|medal|insignia|emblem|scarab)\b/.test(n)) return 'amulet'
  if (/\b(cloak|cape|mantle|shroud|wings)\b/.test(n)) return 'cloak'
  if (/\b(robes?|vestments|garb|clothes|clothing|apron|bib|suit|tunic)\b/.test(n)) return 'robe'
  if (/\b(bracers?|bracelets?|wristbands?|armbands?|vambraces?)\b/.test(n)) return 'bracers'
  if (/\b(gloves?|gauntlets?|claws)\b/.test(n)) return 'gloves'
  if (/(belt|girdle)\b|\bsash\b/.test(n)) return 'belt'
  if (/\b(boots?|slippers?|sandals|shoes|greaves)\b/.test(n)) return 'boots'
  if (/\b(bag of holding|haversack|sack of|portable hole|bag of tricks|backpack|pack)\b/.test(n)) return 'backpack'
  return null
}

// Which body slot an item can be worn in — from its name, or failing that from the
// "while wearing this X" wording in its description. Null = no fixed slot (just Equip).
export function detectBodySlot(name: string, description?: string): BodySlotKey | null {
  // Magic armor variants ("Mariner's Armor", "Mithral Plate") are armor, not a body-slot item.
  if (/\b(armor|mail|breastplate)\b/i.test(name)) return null
  const byName = slotFromWords(name)
  if (byName) return byName
  const worn = description?.match(/\bwear(?:ing)?\s+(?:this|these|the)\s+([a-z' -]{2,30}?)(?=[,.;:]|\s(?:and|you|or|on|to|for|while|over|around|that|it|in|of)\b)/i)
  if (!worn || /\b(armor|mail|breastplate)\b/i.test(worn[1])) return null
  return slotFromWords(worn[1])
}

// +1/+2/+3 bonus from magic weapon name ("Longsword +1", "+2 Longsword")
// "+1 Longsword", or an artificer infusion's bonus (infusions only go on nonmagical items, so the
// two never stack)
/** A magic item's bonus: "+1" in its name, an artificer's infusion, or a magic weapon's own (Holy
 *  Avenger's +3, a vestige's by its state), whichever is highest */
export function magicBonus(item: { name: string; infusion?: string; attuned: boolean; itemSlug?: string; state?: string }, artificerLevel: number, items: ItemDef[] = [], ctx: WeaponContext = {}): number {
  const m = item.name.match(/\+(\d)\b/)
  return Math.max(m ? parseInt(m[1]) : 0, infusionBonus(item, artificerLevel), weaponMagicOf(item, items, ctx).bonus, armorMagicOf(item, items), ctx.forgeBlessed ? 1 : 0)
}

/** Blessing of the Forge (Forge Domain 1, XGtE p.19): the nonmagical weapon or armor (a shield counts)
 *  a Forge cleric touched at the end of a long rest, a magic item with +1 until the next long rest.
 *  Saved as featuresChosen `forge-blessing` = [equipment index, item name]; the name finds the item
 *  again if the list has moved. */
export const FORGE_BLESSING_KEY = 'forge-blessing'
export function forgeBlessedIndex(char: Pick<Character, 'classes' | 'featuresChosen' | 'equipment'>): number | undefined {
  if (!char.classes.some(c => c.classSlug === 'cleric' && c.subclassSlug === 'forge')) return undefined
  const v = char.featuresChosen.find(f => f.key === FORGE_BLESSING_KEY)?.value
  if (!Array.isArray(v) || v.length < 2) return undefined
  const at = Number(v[0])
  if (char.equipment[at]?.name === v[1]) return at
  const byName = char.equipment.findIndex(e => e.name === v[1])
  return byName >= 0 ? byName : undefined
}
/** What Blessing of the Forge can go on: the weapons and armor carried that aren't magic (equipment indexes) */
export function forgeBlessingTargets(char: Pick<Character, 'equipment'>, items: ItemDef[]): number[] {
  return char.equipment.flatMap((item, idx) => {
    if (!resolveWeapon(item, items) && !resolveArmor(item, items)) return []
    const magic = !!items.find(i => i.slug === item.itemSlug)?.rarity || !!item.infusion || magicBonus(item, 0, items) > 0
    return magic ? [] : [idx]
  })
}

/** Magic armor's or a shield's own bonus to AC (Elven Chain +1), while attuned when it needs it */
function armorMagicOf(item: { itemSlug?: string; attuned: boolean }, items: ItemDef[]): number {
  const def = item.itemSlug ? items.find(i => i.slug === item.itemSlug) : undefined
  return def?.armorBonus && (!def.attunement || item.attuned) ? def.armorBonus : 0
}

/** What a weapon's magic can depend on besides the weapon: its wielder's hit points (Bloodrage
 *  Greataxe's +2 at half or fewer, Grovelthrash's 2d6 below half) */
export interface WeaponContext {
  hp?: number; maxHp?: number
  /** Blessing of the Forge is on the item: +1 (forgeBlessedIndex) */
  forgeBlessed?: boolean
}

/** A magic weapon's own magic as it's carried: its bonus to attack and damage rolls and its extra
 *  damage, in the state the player set (a vestige's Awakened; the first until then), and only while
 *  attuned when it needs attunement (Hazirawn keeps a weaker form without) */
export function weaponMagicOf(item: { itemSlug?: string; attuned?: boolean; state?: string; properties?: string[] }, items: ItemDef[], ctx: WeaponContext = {}): { bonus: number; extra: ExtraDamage[]; damageType?: string; note?: string } {
  const def = item.itemSlug ? items.find(i => i.slug === item.itemSlug) : undefined
  if (!def || (def.type !== 'Weapon' && !def.weaponStats)) return { bonus: 0, extra: [] }
  if (def.attunement && !item.attuned) return { bonus: def.unattuned?.weaponBonus ?? 0, extra: def.unattuned?.extraDamage ?? [] }
  const state = def.states && (def.states.options.find(o => o.key === item.state) ?? def.states.options[0])
  const hpKnown = ctx.hp !== undefined && !!ctx.maxHp
  const atHalf = hpKnown && ctx.hp! <= ctx.maxHp! / 2
  // Extra damage that needs you below half your hit point maximum shows only then (when the HP are known)
  const extraNow = (list: ExtraDamage[] = []) => list.filter(x => !x.belowHalfHp || !hpKnown || ctx.hp! < ctx.maxHp! / 2)
  // Picked properties (a moonblade's runes) add their damage and notes
  const props = weaponPropertiesOf(item, items)
  const propExtra = props.flatMap(p => p.extraDamage ?? [])
  const propNote = props.map(p => p.note).filter(Boolean).join(' · ') || undefined
  if (state) return { bonus: state.weaponBonus ?? 0, extra: [...extraNow(state.extraDamage), ...propExtra], damageType: state.damageType, note: propNote }
  // Bloodrage Greataxe: +2 only while you're at half your hit points or fewer
  const half = def.halfHpBonus ?? 0
  const halfNote = half ? (atHalf ? `+${half} at half HP or fewer` : `+${half} once at half HP or fewer`) : undefined
  return {
    bonus: (def.weaponBonus ?? 0) + (atHalf ? half : 0), extra: [...extraNow(def.extraDamage), ...propExtra],
    note: [halfNote, propNote].filter(Boolean).join(' · ') || undefined,
  }
}
export const artificerLevelOf = (char: Character) => char.classes.find(c => c.classSlug === 'artificer')?.level ?? 0

// Any skill spelling ("Animal Handling", "animal-handling", "animalHandling") → its SKILLS key,
// so granted skills from backgrounds/races/feats/items line up with char.skillProficiencies.
export const SKILL_KEY_BY_LETTERS = new Map<string, string>(SKILLS.map(s => [s.toLowerCase(), s]))
export function toSkillKey(s: string): string {
  return SKILL_KEY_BY_LETTERS.get(s.toLowerCase().replace(/[^a-z]/g, '')) ?? s
}

/**
 * For characters saved before proficiencies and languages were recorded: what to fill in from
 * their class, race and background. Only completely empty fields are filled, so nothing the
 * player set is overwritten. Unpicked language choices become a placeholder the sheet asks about.
 */
export function missingProficiencies(char: Character, content: ReturnType<typeof useContent>): Partial<Character> | null {
  const updates: Partial<Character> = {}
  const [primary, ...others] = char.classes
  if (primary && char.armorProficiencies.length === 0 && char.weaponProficiencies.length === 0) {
    const cls = content.classes.find(c => c.slug === primary.classSlug)
    const grants = others.map(c => MULTICLASS_PROF_GRANTS[c.classSlug]).filter(Boolean)
    const armor = [...(cls?.armorProficiencies ?? []), ...grants.flatMap(g => g.armor ?? [])]
    const weapons = [...(cls?.weaponProficiencies ?? []), ...grants.flatMap(g => g.weapons ?? [])]
    if (armor.length) updates.armorProficiencies = [...new Set(armor)]
    if (weapons.length) updates.weaponProficiencies = [...new Set(weapons)]
  }
  if (char.languages.length === 0) {
    const raceDef = characterRace(content.races, char)
    const race = splitRaceLanguages(raceDef?.grantedLanguages)
    race.choices += raceDef?.subraces?.find(sr => sr.slug === char.subraceSlug)?.extraLanguages ?? 0
    const bgChoices = characterBackground(content.backgrounds, char)?.languages ?? 0
    const hasClass = (slug: string) => char.classes.some(c => c.classSlug === slug)
    const secret = [...(hasClass('druid') ? ['Druidic'] : []), ...(hasClass('rogue') ? ["Thieves' Cant"] : [])]
    const toPick = languageChoicePlaceholder(race.choices + bgChoices)
    updates.languages = [...new Set([...race.fixed, ...secret, ...(toPick ? [toPick] : [])])]
  }
  return Object.keys(updates).length ? updates : null
}

// Fighting styles: picked in the Creator ('fighting-style') or at level-up ('fighting-style-<class>')
export function fightingStyles(char: Pick<Character, 'featuresChosen'>): Set<string> {
  return new Set(char.featuresChosen
    // the class's (and the Champion's second), and the one the Fighting Initiate feat taught
    .filter(fc => fc.key === 'fighting-style' || fc.key.startsWith('fighting-style-') || fc.key === 'featpicks-fighting-initiate')
    .map(fc => typeof fc.value === 'string' ? fc.value : fc.value[0])
    .filter(Boolean))
}

/** Martial Arts (Monk): shortswords and simple melee weapons that aren't two-handed can use DEX */
export function isMonkWeapon(char: Character, ws: WeaponStats, base?: string): boolean {
  if (!char.classes.some(c => c.classSlug === 'monk')) return false
  // A magic weapon counts as the plain one it's made from (Mace of Disruption: a mace)
  const slug = base ?? slugify(ws.label ?? '')
  // Kensei weapons are monk weapons, a longbow or a war pick included (XGtE p.34)
  if (kenseiWeapons(char).some(w => slugify(w) === slug)) return true
  // Tasha's Dedicated Weapon: the weapon the monk last focused their ki on
  if (slug && dedicatedWeapon(char) === slug) return true
  if (ws.ranged || ws.twoHanded) return false
  return slug === 'shortsword' || SIMPLE_WEAPON_SLUGS.has(slug)
}

/** Dedicated Weapon (Tasha's, monk 2): the kind of weapon (its plain slug) chosen after a rest as a
 *  monk weapon, featuresChosen `dedicated-weapon`; only while the optional feature is taken */
export const DEDICATED_WEAPON_KEY = 'dedicated-weapon'
export function dedicatedWeapon(char: Pick<Character, 'featuresChosen'>): string | undefined {
  if (!optionalFeaturesTaken(char).has('monk:dedicated-weapon')) return undefined
  const v = char.featuresChosen.find(f => f.key === DEDICATED_WEAPON_KEY)?.value
  return (typeof v === 'string' ? v : v?.[0]) || undefined
}
/** The carried weapons Dedicated Weapon can take: simple or martial, proficient, not heavy, not special
 *  (the lance, the net) and not a monk weapon already. Each with the slug it's saved as. */
export function dedicatedWeaponChoices(char: Character, items: ItemDef[]): Array<{ slug: string; name: string }> {
  const without = { ...char, featuresChosen: char.featuresChosen.filter(f => f.key !== DEDICATED_WEAPON_KEY) }
  const out = new Map<string, string>()
  for (const item of char.equipment) {
    const ws = resolveWeapon(item, items)
    if (!ws || ws.heavy || ws.firearm || ws.damage === '—') continue
    const slug = baseWeaponOf(item, items)?.slug ?? slugify(ws.label ?? '')
    if (!slug || slug === 'lance' || slug === 'net' || out.has(slug)) continue
    if (!isWeaponProficient(char, item, items) || isMonkWeapon(without, ws, slug)) continue
    out.set(slug, ws.label ?? item.name)
  }
  return [...out].map(([slug, name]) => ({ slug, name }))
}

/** Martial Arts (PHB p.78): the die a monk's unarmed strikes and monk weapons can use */
export function martialArtsDie(monkLevel: number): string {
  return monkLevel >= 17 ? '1d10' : monkLevel >= 11 ? '1d8' : monkLevel >= 5 ? '1d6' : '1d4'
}
const diceAverage = (d: string) => {
  const m = d.match(/^(\d+)d(\d+)$/)
  return m ? Number(m[1]) * (Number(m[2]) + 1) / 2 : Number(d) || 0
}
/** A weapon's damage dice as the character rolls them: a monk weapon uses the Martial Arts die in
 *  place of its own when that's bigger (a dagger's d6 at monk 5, a shortsword's d8 at 11) */
export function monkWeaponDamage(char: Character, ws: WeaponStats, base?: string): { damage: string; martialArts: boolean } {
  const monk = char.classes.find(c => c.classSlug === 'monk')?.level ?? 0
  if (!monk || ws.damage === '—' || !isMonkWeapon(char, ws, base)) return { damage: ws.damage, martialArts: false }
  const die = martialArtsDie(monk)
  return diceAverage(die) > diceAverage(ws.damage) ? { damage: die, martialArts: true } : { damage: ws.damage, martialArts: false }
}

/** What a weapon attack is made with: `magic` defaults to having a magic bonus (+1, an infusion),
 *  `proficient` to true; `damageBonus` is what other items add to its damage (Bracers of Archery) */
export interface WeaponUse { magic?: boolean; proficient?: boolean; base?: string; damageBonus?: number }

/** The ability a weapon attack uses: STR, DEX for ranged, the better for finesse and monk weapons,
 *  or INT with a magic weapon for a Battle Smith (Battle Ready, TCoE p.18) and CHA with a one-handed
 *  weapon for a Hexblade (Hex Warrior, XGtE p.55) when that's better. */
export function weaponAbility(char: Character, ws: WeaponStats, bonus = 0, use: WeaponUse = {}): { mod: number; label?: string } {
  const str = abilityModFor(char, 'str'), dex = abilityModFor(char, 'dex')
  let best: { mod: number; label?: string } = { mod: ws.ranged ? dex : (ws.finesse || isMonkWeapon(char, ws, use.base)) ? Math.max(str, dex) : str }
  const magic = use.magic ?? bonus > 0
  if (magic && char.classes.some(c => c.classSlug === 'artificer' && c.subclassSlug === 'battle-smith' && c.level >= 3)) {
    const int = abilityModFor(char, 'int')
    if (int > best.mod) best = { mod: int, label: 'Battle Ready: INT' }
  }
  if ((use.proficient ?? true) && !ws.twoHanded && char.classes.some(c => c.classSlug === 'warlock' && c.subclassSlug === 'hexblade')) {
    const cha = abilityModFor(char, 'cha')
    if (cha > best.mod) best = { mod: cha, label: 'Hex Warrior: CHA' }
  }
  return best
}

/** How a carried weapon is used: magic when it has a bonus, an infusion or a magic item's own entry
 *  (Battle Ready), and proficient or not. The attack rows and the inventory's weapon card both use it. */
export function weaponUseOf(char: Character, item: Character['equipment'][number], items: ItemDef[], bonus: number): WeaponUse & { magic: boolean; proficient: boolean } {
  const base = baseWeaponOf(item, items)?.slug
  // Worn items that add to this weapon's damage (Bracers of Archery: a longbow or shortbow, a magic one too)
  const slugs = [item.itemSlug, slugify(item.name), ...(base ? [base] : [])]
  const damageBonus = sumItemBonuses(char.equipment, items).weaponDamageBonus
    .filter(b => b.weapons.some(w => slugs.some(s => hasSlugWords(s, w)))).reduce((sum, b) => sum + b.bonus, 0)
  return {
    magic: bonus > 0 || !!item.infusion || !!items.find(i => i.slug === item.itemSlug)?.rarity,
    proficient: isWeaponProficient(char, item, items),
    base,
    ...(damageBonus ? { damageBonus } : {}),
  }
}

/** A magic weapon's extra damage on a hit (Flame Tongue's 2d6 fire), while its magic works (see
 *  `weaponMagicOf`). `type` is filled in with the weapon's own where the item leaves it out. */
export function weaponExtraDamage(item: Character['equipment'][number], items: ItemDef[], ws: WeaponStats, ctx: WeaponContext = {}): Array<{ dice: string; type: string; when?: string }> | undefined {
  const extra = weaponMagicOf(item, items, ctx).extra
  return extra.length ? extra.map(x => ({ dice: x.dice, type: x.type ?? ws.damageType, when: x.when })) : undefined
}

export function weaponAttackBonus(char: Character, ws: WeaponStats, pb: number, bonus = 0, use: WeaponUse = {}): number {
  return weaponAbility(char, ws, bonus, use).mod + pb + bonus + (ws.ranged && fightingStyles(char).has('archery') ? 2 : 0)
}

export function weaponDamageMod(char: Character, ws: WeaponStats, bonus = 0, use: WeaponUse = {}): number {
  return weaponAbility(char, ws, bonus, use).mod + bonus + (use.damageBonus ?? 0)
}

/** A spell's duration in minutes ("Concentration, up to 1 hour" → 60, "up to 6 rounds" → 1);
 *  Infinity when it has none in minutes, hours, days or rounds (Instantaneous, Until dispelled) */
export function spellDurationMinutes(duration: string): number {
  const m = duration.match(/(\d+)\s*(round|minute|hour|day)/i)
  if (!m) return Infinity
  const n = Number(m[1])
  return { round: n / 10, minute: n, hour: n * 60, day: n * 1440 }[m[2].toLowerCase() as 'round' | 'minute' | 'hour' | 'day']
}

/** The weapons held in each hand: a pair carried as one item ('dual') is in both; otherwise the main
 *  hand's (slot main or both, or equipped with no slot) and the off hand's. Equipment indexes. */
export function weaponsInHands(char: Character, items: ItemDef[]): { main?: number; off?: number; ws: Record<number, WeaponStats> } {
  const ws: Record<number, WeaponStats> = {}
  char.equipment.forEach((e, idx) => { const w = e.equipped ? resolveWeapon(e, items) : null; if (w) ws[idx] = w })
  const held = Object.keys(ws).map(Number)
  const dual = held.find(i => char.equipment[i].slot === 'dual')
  if (dual !== undefined) return { main: dual, off: dual, ws }
  const main = held.find(i => { const s = char.equipment[i].slot; return s === 'main' || s === 'both' || !s })
  const twoHands = main !== undefined && (char.equipment[main].slot === 'both' || (!char.equipment[main].slot && ws[main].twoHanded))
  return { main, off: twoHands ? undefined : held.find(i => char.equipment[i].slot === 'off'), ws }
}

function hasFeat(char: Character, slug: string): boolean {
  return char.featuresChosen.some(fc => fc.key.startsWith('feat-') && !fc.key.startsWith('feat-expertise-') && fc.value === slug)
}

/** Two-Weapon Fighting (PHB p.195): the off-hand weapon a bonus-action attack is made with, when a
 *  light melee weapon is held in each hand (any one-handed melee weapon with Dual Wielder). Its
 *  damage gets no ability modifier unless that's negative, or with the Two-Weapon Fighting style. */
export function offHandWeapon(char: Character, items: ItemDef[]): number | undefined {
  const { main, off, ws } = weaponsInHands(char, items)
  if (main === undefined || off === undefined) return undefined
  const dualWielder = hasFeat(char, 'dual-wielder')
  const fits = (w: WeaponStats) => !w.ranged && !w.twoHanded && (!!w.light || dualWielder)
  return fits(ws[main]) && fits(ws[off]) ? off : undefined
}

// Full AC: picks the best formula based on equipped armor, class, feats, and race
export function computeFullAC(
  char: Character,
  featNaturalArmorBase: number,
  items: ItemDef[],
  raceDef: { naturalArmor?: { base: number; addDex: boolean; ability?: Ability }; acBonus?: number } | undefined,
  itemAcBonus = 0,
  mediumDexCap = 2,  // 3 with Medium Armor Master
  mageArmor = false, // the Mage Armor spell is on (counts only without armor)
): { ac: number; source: string; stealthDisadv: boolean } {
  const dex = abilityModFor(char, 'dex')
  const equipped = char.equipment.filter(e => e.equipped)

  const artificerLevel = artificerLevelOf(char)
  let armorStat: ArmorStats | null = null
  let armorItem: Character['equipment'][number] | null = null
  let shieldAcBase = 0
  let shieldItem: Character['equipment'][number] | null = null

  for (const item of equipped) {
    const a = resolveArmor(item, items)
    if (!a) continue
    if (a.type === 'shield') { shieldAcBase = a.acBase; shieldItem = item; continue }
    if (!armorStat) { armorStat = a; armorItem = item }
  }
  const armorName = armorItem?.name ?? ''
  const hasShield = shieldAcBase > 0
  // Blessing of the Forge: +1 AC on the armor or shield it's on
  const forged = forgeBlessedIndex(char)
  const blessed = (item: Character['equipment'][number] | null) => !!item && forged !== undefined && char.equipment[forged] === item

  let baseAC: number
  let source: string
  let stealthDisadv = armorStat?.stealthDisadvantage ?? false

  if (armorStat) {
    const mb = armorItem ? magicBonus(armorItem, artificerLevel, items, { forgeBlessed: blessed(armorItem) }) : 0
    if (armorStat.type === 'light')       { baseAC = armorStat.acBase + dex + mb;             source = armorName }
    else if (armorStat.type === 'medium') { baseAC = armorStat.acBase + Math.min(dex, mediumDexCap) + mb; source = armorName }
    else                                  { baseAC = armorStat.acBase + mb;                    source = armorName }
    if (fightingStyles(char).has('defense')) { baseAC += 1; source += ' + Defense' }
  } else {
    // Unarmored — collect all candidates and take the best
    const candidates: Array<{ ac: number; label: string }> = []

    candidates.push({ ac: 10 + dex, label: 'Unarmored' })

    for (const cc of char.classes) {
      // Monk Unarmored Defense doesn't work with a shield (Barbarian's does)
      if (cc.classSlug === 'monk' && !hasShield) {
        candidates.push({ ac: 10 + dex + abilityModFor(char, 'wis'), label: 'Unarmored Defense (Monk)' })
      }
      if (cc.classSlug === 'barbarian') {
        candidates.push({ ac: 10 + dex + abilityModFor(char, 'con'), label: 'Unarmored Defense (Barbarian)' })
      }
      // Draconic Bloodline Sorcerer
      if (cc.classSlug === 'sorcerer' && cc.subclassSlug === 'draconic') {
        candidates.push({ ac: 13 + dex, label: 'Draconic Resilience' })
      }
      // Hexblade Warlock with Armor of Shadows invocation (we check featuresChosen)
      const hasArmorOfShadows = char.featuresChosen.some(fc =>
        typeof fc.value === 'string' ? fc.value === 'armor-of-shadows' : fc.value.includes('armor-of-shadows')
      )
      if (cc.classSlug === 'warlock' && hasArmorOfShadows) {
        candidates.push({ ac: 13 + dex, label: 'Armor of Shadows' })
      }
    }

    // Race natural armor
    const raceNatural = raceDef?.naturalArmor
    if (raceNatural) {
      candidates.push({
        ac: raceNatural.base + (raceNatural.addDex ? dex : 0) + (raceNatural.ability ? abilityModFor(char, raceNatural.ability) : 0),
        label: 'Natural Armor',
      })
    }

    // Feat natural armor (Dragon Hide)
    if (featNaturalArmorBase > 0) {
      candidates.push({ ac: featNaturalArmorBase + dex, label: 'Dragon Hide' })
    }

    if (mageArmor) candidates.push({ ac: 13 + dex, label: 'Mage Armor' })

    // A worn item that sets the base AC without armor (Robe of the Archmagi: 15 + DEX)
    for (const item of equipped) {
      const def = items.find(i => i.slug === item.itemSlug)
      if (def?.unarmoredAc && itemIsActive(item, def)) candidates.push({ ac: def.unarmoredAc + dex, label: item.name })
    }

    const best = candidates.reduce((a, b) => a.ac >= b.ac ? a : b)
    baseAC = best.ac
    source = best.label
  }

  if (hasShield) { baseAC += shieldAcBase + (shieldItem ? magicBonus(shieldItem, artificerLevel, items, { forgeBlessed: blessed(shieldItem) }) : 0); source += ' + Shield' }
  if (blessed(armorItem) || (hasShield && blessed(shieldItem))) source += ' (Blessing of the Forge)'
  // Dual Wielder: +1 AC while wielding a separate melee weapon in each hand
  if (hasFeat(char, 'dual-wielder')) {
    const { main, off, ws } = weaponsInHands(char, items)
    if (main !== undefined && off !== undefined && !ws[main].ranged && !ws[off].ranged) { baseAC += 1; source += ' + Dual Wielder' }
  }
  if (itemAcBonus > 0) { baseAC += itemAcBonus; source += ` +${itemAcBonus} item` }
  // Warforged's Integrated Protection: +1 whatever is worn
  if (raceDef?.acBonus) { baseAC += raceDef.acBonus; source += ` +${raceDef.acBonus} race` }
  return { ac: baseAC, source, stealthDisadv }
}

// ── Proficiency helpers ───────────────────────────────────────────────────

export const SIMPLE_WEAPON_SLUGS = new Set([
  'club','dagger','greatclub','handaxe','javelin','light-hammer','mace',
  'quarterstaff','sickle','spear','crossbow-light','dart','shortbow','sling',
])

/** The plain weapon a magic weapon is made from: the kind its page names (Sun Blade: a longsword), or
 *  for "any sword" the one plain weapon of that family with the stats the overlay gives it (Flame
 *  Tongue: a longsword). Proficiency with that weapon is proficiency with the magic one. */
export function baseWeaponOf(item: { itemSlug: string; baseWeapon?: string }, items: ItemDef[]): ItemDef | undefined {
  if (item.baseWeapon) return items.find(i => i.slug === item.baseWeapon && i.weaponStats)
  const def = items.find(i => i.slug === item.itemSlug)
  if (!def?.rarity || !def.typeDetail) return undefined
  const plain = items.filter(i => i.weaponStats && !i.rarity)
  const kind = def.typeDetail.toLowerCase()
  const named = plain.find(i => i.slug === kind.replace(/[^a-z0-9]+/g, '-') || i.name.toLowerCase() === kind)
  if (named || !def.weaponStats) return named
  const ws = def.weaponStats
  const family = kind.match(/\b(sword|axe|crossbow|bow|hammer|mace|spear)\b/)?.[1]
  const same = plain.filter(i => {
    const p = i.weaponStats!
    return p.damage === ws.damage && p.damageType === ws.damageType && (p.versatile ?? '') === (ws.versatile ?? '')
      && !!p.finesse === !!ws.finesse && !!p.ranged === !!ws.ranged && !!p.twoHanded === !!ws.twoHanded && !!p.heavy === !!ws.heavy
      && (!family || (i.slug.includes(family) && !(family === 'bow' && i.slug.includes('crossbow'))))
  })
  return same.length === 1 ? same[0] : undefined
}

const SWORDS = ['greatsword', 'longsword', 'rapier', 'scimitar', 'shortsword']
const AXES = ['battleaxe', 'greataxe', 'handaxe']

/** The plain weapons a magic weapon of no one kind can be ("any sword", "any axe or sword", "any
 *  weapon that deals bludgeoning damage", "any"): what the item card offers under "Which weapon?".
 *  Empty for a weapon whose page names its kind (Sun Blade, a longsword) and for ammunition. */
export function baseWeaponChoices(def: ItemDef | undefined, items: ItemDef[]): ItemDef[] {
  if (!def || def.type !== 'Weapon' || !def.rarity || !def.typeDetail) return []
  const kind = def.typeDetail.toLowerCase()
  if (/ammunition|arrow|bolt|bullet|needle/.test(kind)) return []
  const plain = items.filter(i => i.weaponStats && !i.rarity && i.weaponStats.damage !== '—')
  const named = (p: string) => plain.find(i => i.name.toLowerCase() === p || i.slug === p.replace(/[^a-z0-9]+/g, '-'))
  if (named(kind)) return []
  const out = new Set<ItemDef>()
  for (const p of kind.replace(/^any\b\s*/, '').split(/,? or /).map(x => x.trim())) {
    const one = named(p)
    if (one) { out.add(one); continue }
    let list = plain
    if (/\bsword/.test(p)) list = list.filter(i => SWORDS.includes(i.slug))
    else if (/\baxe/.test(p)) list = list.filter(i => AXES.includes(i.slug))
    else if (/\bcrossbow/.test(p)) list = list.filter(i => i.slug.startsWith('crossbow-'))
    else if (/\bbow/.test(p)) list = list.filter(i => i.slug === 'longbow' || i.slug === 'shortbow')
    else if (p && !/\bweapon\b/.test(p)) continue   // a firearm, or something the plain weapons don't have
    if (/one-handed/.test(p)) list = list.filter(i => !i.weaponStats!.twoHanded)
    if (/\bmelee\b/.test(p)) list = list.filter(i => !i.weaponStats!.ranged)
    if (/\bmartial\b/.test(p)) list = list.filter(i => !SIMPLE_WEAPON_SLUGS.has(i.slug))
    const type = p.match(/deals (\w+) damage/)?.[1]
    if (type) list = list.filter(i => i.weaponStats!.damageType === type)
    for (const i of list) out.add(i)
  }
  return [...out].sort((a, b) => a.name.localeCompare(b.name))
}

/** The plain armors a magic armor of no one kind can be ("light, medium, or heavy", "medium or heavy,
 *  but not hide", "breastplate, half plate, or plate"): what the item card offers under "Which armor?".
 *  Empty for one whose page names its kind (Dwarven Plate) and for shields. */
export function baseArmorChoices(def: ItemDef | undefined, items: ItemDef[]): ItemDef[] {
  if (!def || def.type !== 'Armor' || !def.rarity || !def.typeDetail) return []
  const kind = def.typeDetail.toLowerCase()
  const plain = items.filter(i => i.armorStats && !i.rarity && i.armorStats.type !== 'shield')
  const named = (p: string) => plain.find(i => i.name.toLowerCase() === p || i.slug === p.replace(/[^a-z0-9]+/g, '-'))
  if (/shield/.test(kind) || named(kind)) return []
  const names = kind.split(/,\s*(?:or\s+)?|\s+or\s+/).map(p => named(p.trim())).filter((i): i is ItemDef => !!i)
  if (names.length > 1) return names
  const types = (['light', 'medium', 'heavy'] as const).filter(t => new RegExp(`\\b${t}\\b`).test(kind))
  const list = plain.filter(i => (types.length ? (types as readonly string[]).includes(i.armorStats!.type) : /^any\b/.test(kind)))
    .filter(i => !(/(but not|except) hide/.test(kind) && i.slug === 'hide'))
  return list.sort((a, b) => a.armorStats!.acBase - b.armorStats!.acBase || a.name.localeCompare(b.name))
}

export function isWeaponProficient(char: Character, item: { itemSlug: string; name: string; baseWeapon?: string }, items: ItemDef[] = []): boolean {
  // The inventory slug and the name both count, so "+1 Longsword" or a renamed item still match, and
  // so does the plain weapon a magic one is made from
  const base = baseWeaponOf(item, items)
  const slugs = [item.itemSlug, slugify(item.name), ...(base ? [base.slug] : [])]
  const isA = (base: string) => slugs.some(s => hasSlugWords(s, base))
  const firearm = !!(base?.weaponStats?.firearm || items.find(i => i.slug === item.itemSlug)?.weaponStats?.firearm)
  for (const raw of char.weaponProficiencies) {
    const p = raw.toLowerCase().replace(/\s+weapons?$/, '').trim()
    if (p === 'martial') return true
    // Firearms proficiency (Gunner, the giff's Firearms Mastery) covers every DMG firearm
    if (p === 'firearms' || p === 'firearm') {
      if (firearm) return true
      continue
    }
    if (p === 'simple') {
      if ([...SIMPLE_WEAPON_SLUGS].some(isA)) return true
      continue
    }
    // A named weapon: "hand crossbows" covers the slug "crossbow-hand", "longswords" covers "longsword"
    const words = p.split(/[\s-]+/).map(w => w.replace(/s$/, ''))
    if (slugs.some(s => { const have = new Set(s.split('-')); return words.every(w => have.has(w)) })) return true
  }
  return false
}

export function isArmorProficient(char: Character, as_: ArmorStats, featArmor: Map<ArmorKind, string>): boolean {
  // Stored as "light" / "Light Armor" / "all" / "shields (non-metal)" depending on the source; armor
  // feats (Heavily Armored, …) count too. Heavy proficiency covers lighter armor, medium covers light.
  const kinds = armorKindsOf(char.armorProficiencies)
  for (const k of featArmor.keys()) kinds.add(k)
  if (as_.type === 'shield') return kinds.has('shields')
  if (kinds.has('heavy')) return true
  if (kinds.has('medium') && (as_.type === 'medium' || as_.type === 'light')) return true
  return kinds.has('light') && as_.type === 'light'
}

// Aggregate all resistances, immunities, condition immunities and advantages
export function deriveResistances(
  raceDef: { name?: string; resistances?: string[]; immunities?: string[]; conditionImmunities?: string[]; advantages?: string[] } | undefined,
  featBonuses: ReturnType<typeof sumFeatBonuses>,
  itemBonuses: { resistances: string[]; immunities: string[]; conditionImmunities: string[] },
  potionFx: { resistances: string[]; conditionImmunities: string[]; advantages: string[] },
  classDefs?: Pick<ClassDefenses, 'resistances' | 'immunities' | 'conditionImmunities' | 'advantages' | 'notes'>,
) {
  const unique = (arr: string[]) => [...new Set(arr.map(s => s.toLowerCase()))]
  const names = (list: Sourced[] | undefined) => (list ?? []).map(d => d.name)
  // What gives each one, where it's known: the race and class features (for the chips' hover text)
  const sources: Record<string, string[]> = {}
  const from = (name: string, source: string) => { const k = name.toLowerCase(); if (!(sources[k] ??= []).includes(source)) sources[k].push(source) }
  if (raceDef?.name) for (const n of [...(raceDef.resistances ?? []), ...(raceDef.immunities ?? []), ...(raceDef.conditionImmunities ?? []), ...(raceDef.advantages ?? [])]) from(n, raceDef.name)
  for (const d of [...(classDefs?.resistances ?? []), ...(classDefs?.immunities ?? []), ...(classDefs?.conditionImmunities ?? []), ...(classDefs?.advantages ?? [])]) from(d.name, d.source)
  return {
    resistances: unique([...(raceDef?.resistances ?? []), ...featBonuses.resistances, ...itemBonuses.resistances, ...potionFx.resistances, ...names(classDefs?.resistances)]),
    immunities: unique([...(raceDef?.immunities ?? []), ...featBonuses.immunities, ...itemBonuses.immunities, ...names(classDefs?.immunities)]),
    conditionImmunities: unique([...(raceDef?.conditionImmunities ?? []), ...featBonuses.conditionImmunities, ...itemBonuses.conditionImmunities, ...potionFx.conditionImmunities, ...names(classDefs?.conditionImmunities)]),
    advantages: unique([...(raceDef?.advantages ?? []), ...featBonuses.advantages, ...potionFx.advantages, ...names(classDefs?.advantages)]),
    sources,
    notes: classDefs?.notes.filter((n, i, all) => all.findIndex(o => o.name === n.name) === i) ?? [],
  }
}

export type SkillSourceTag = { label: string; kind: 'bg' | 'race' | 'class' | 'feat' | 'item' | 'manual' }

export interface SkillSourceInfo {
  profTags: Map<string, SkillSourceTag[]>
  expertTags: Map<string, SkillSourceTag[]>
  autoProfs: Set<string>
  autoExpert: Set<string>
}

export function deriveSkillSources(
  char: Character,
  content: import('../../content/ContentProvider').ContentData,
  raceDef: { grantedSkills?: string[] } | undefined,
  classOptions: Record<string, { name?: string; skillChoices?: string[] }>,
  featSlugs: string[],
): SkillSourceInfo {
  const profTags = new Map<string, SkillSourceTag[]>()
  const expertTags = new Map<string, SkillSourceTag[]>()
  const autoProfs = new Set<string>()
  const autoExpert = new Set<string>()

  const toSlug = toSkillKey

  const addProf = (skill: string, tag: SkillSourceTag) => {
    const s = toSlug(skill)
    if (!profTags.has(s)) profTags.set(s, [])
    profTags.get(s)!.push(tag)
  }
  const addExpert = (skill: string, tag: SkillSourceTag) => {
    const s = toSlug(skill)
    if (!expertTags.has(s)) expertTags.set(s, [])
    expertTags.get(s)!.push(tag)
  }

  // Background
  characterBackground(content.backgrounds, char)
    ?.skillProficiencies.forEach(s => { addProf(s, { label: 'BG', kind: 'bg' }); autoProfs.add(toSlug(s)) })

  // Race
  raceDef?.grantedSkills?.forEach(s => { addProf(s, { label: 'Race', kind: 'race' }); autoProfs.add(toSlug(s)) })

  // Feats with specific skill grants (homebrew feats using new fields)
  const featBySlug = new Map(content.feats.map(f => [f.slug, f]))
  for (const slug of featSlugs) {
    const feat = featBySlug.get(slug)
    if (!feat) continue
    feat.grantedSkillProficiencies?.forEach(s => { addProf(s, { label: feat.name, kind: 'feat' }); autoProfs.add(toSlug(s)) })
    feat.grantedSkillExpertise?.forEach(s => { addExpert(s, { label: feat.name, kind: 'feat' }); autoExpert.add(toSlug(s)) })
  }
  // Skills chosen on a feat's card (Skilled, Skill Expert, Prodigy)
  for (const s of featProficiencies(char, content.feats, featSlugs).skills) {
    addProf(s.name, { label: s.feat, kind: 'feat' }); autoProfs.add(toSlug(s.name))
  }
  // A subclass's skill choices (Blessings of Knowledge: with expertise)
  const choices = subclassChoiceEffects(char)
  for (const s of choices.skills) { addProf(s.name, { label: s.source, kind: 'class' }); autoProfs.add(toSlug(s.name)) }
  for (const s of choices.expertise) { addExpert(s.name, { label: s.source, kind: 'class' }); autoExpert.add(toSlug(s.name)) }

  // Equipped items
  const itemBySlug = new Map(content.items.map(i => [i.slug, i]))
  for (const slot of char.equipment) {
    const def = itemBySlug.get(slot.itemSlug)
    if (!def) continue
    const active = itemIsActive(slot, def)
    if (!active) continue
    def.grantedSkillProficiencies?.forEach(s => { addProf(s, { label: def.name, kind: 'item' }); autoProfs.add(toSlug(s)) })
    def.grantedSkillExpertise?.forEach(s => { addExpert(s, { label: def.name, kind: 'item' }); autoExpert.add(toSlug(s)) })
  }

  // Class — infer skills in char.skillProficiencies that match the class's eligible list
  const classSkillChoiceSet = new Set(
    char.classes.flatMap(cc => (classOptions[cc.classSlug]?.skillChoices ?? []).map(toSlug))
  )
  for (const skill of char.skillProficiencies) {
    if (autoProfs.has(skill)) continue
    if (classSkillChoiceSet.has(skill)) {
      const className = char.classes.length === 1
        ? (classOptions[char.classes[0].classSlug]?.name ?? char.classes[0].classSlug)
        : 'Class'
      addProf(skill, { label: className, kind: 'class' })
    }
  }

  // Expertise in char.skillExpertise: attribute to class or manual
  const classGrantsExpertise = char.classes.some(cc =>
    (cc.classSlug === 'rogue' && cc.level >= 1) || (cc.classSlug === 'bard' && cc.level >= 3)
  )
  for (const skill of char.skillExpertise) {
    if (autoExpert.has(skill)) continue
    addExpert(skill, { label: classGrantsExpertise ? 'Class' : 'Manual', kind: classGrantsExpertise ? 'class' : 'manual' })
  }

  return { profTags, expertTags, autoProfs, autoExpert }
}

export function parseUpcastScaling(higherLevels: string): { dice: string; type?: string } | null {
  const m = higherLevels.match(/(?:damage|healing)\s+increases?\s+by\s+(\d+d\d+)\s+for\s+each\s+(?:slot\s+)?level/i)
  if (m) {
    const typeM = higherLevels.match(/increases?\s+by\s+\d+d\d+\s+(radiant|necrotic|fire|cold|lightning|thunder|poison|acid|psychic|force)/i)
      ?? higherLevels.match(/\b(radiant|necrotic|fire|cold|lightning|thunder|poison|acid|psychic|force|bludgeoning|piercing|slashing)\s+damage\s+increases?\s+by/i)
    return { dice: m[1], type: typeM?.[1]?.toLowerCase() }
  }
  return null
}

export function computeUpcastDamage(baseDice: string, incDice: string, levelsAbove: number): string | null {
  // A flat amount stays as it is (Disintegrate: 10d6 +40 → 13d6 +40)
  const bm = baseDice.match(/^(\d+)(d\d+)( \+\d+)?$/)
  const im = incDice.match(/^(\d+)(d\d+)$/)
  if (!bm || !im || bm[2] !== im[2]) return null
  return `${parseInt(bm[1]) + parseInt(im[1]) * levelsAbove}${bm[2]}${bm[3] ?? ''}`
}

export function extractAoE(range: string): string | null {
  const m = range.match(/\(([^)]+)\)/)
  if (!m) return null
  return m[1].replace(/-foot-/g, '-foot ').replace(/-foot\b/g, ' ft').replace(/\bfoot\b/g, 'ft').replace(/\bfeet\b/g, 'ft')
}

export const DAMAGE_TYPE_STYLE: Record<string, { bg: string; text: string; border: string }> = {
  fire:        { bg: 'bg-orange-100', text: 'text-orange-800', border: 'border-orange-300' },
  cold:        { bg: 'bg-cyan-100',   text: 'text-cyan-800',   border: 'border-cyan-300'   },
  lightning:   { bg: 'bg-yellow-100', text: 'text-yellow-800', border: 'border-yellow-300' },
  thunder:     { bg: 'bg-indigo-100', text: 'text-indigo-800', border: 'border-indigo-300' },
  poison:      { bg: 'bg-green-100',  text: 'text-green-800',  border: 'border-green-300'  },
  acid:        { bg: 'bg-lime-100',   text: 'text-lime-800',   border: 'border-lime-300'   },
  psychic:     { bg: 'bg-purple-100', text: 'text-purple-800', border: 'border-purple-300' },
  necrotic:    { bg: 'bg-stone-200',  text: 'text-stone-800',  border: 'border-stone-400'  },
  radiant:     { bg: 'bg-amber-100',  text: 'text-amber-800',  border: 'border-amber-300'  },
  force:       { bg: 'bg-violet-100', text: 'text-violet-800', border: 'border-violet-300' },
  bludgeoning: { bg: 'bg-parchment-200', text: 'text-parchment-800', border: 'border-parchment-400' },
  piercing:    { bg: 'bg-parchment-200', text: 'text-parchment-800', border: 'border-parchment-400' },
  slashing:    { bg: 'bg-parchment-200', text: 'text-parchment-800', border: 'border-parchment-400' },
}

/** What a spell mostly does, for the small coloured mark on its row in the Spells tab: damage
 *  (coloured by its damage type), healing, control (a condition it inflicts), protection
 *  (abjuration) or anything else */
export type SpellRole = 'damage' | 'heal' | 'control' | 'ward' | 'utility'
const HEALS = /(?<!can['’]t |cannot )\bregains?\b[^.]{0,80}hit points?|\brestores?\b[^.]{0,40}hit points?|\breturns? to life|\bbecomes? stable|\bend either one disease or one condition|\bends? one of the following effects/i
const INFLICTS = /\b(charmed|frightened|paralyzed|restrained|incapacitated|stunned|blinded|deafened|prone|petrified|poisoned|unconscious)\b/i
// Spells the wording rules get wrong (they mention hit points or conditions in passing)
const ROLE_OVERRIDE: Record<string, SpellRole> = { wish: 'utility', 'temple-of-the-gods': 'utility' }

export function spellRole(def: Pick<SpellDef, 'slug' | 'school' | 'description' | 'damage' | 'savingThrow'>): SpellRole {
  if (ROLE_OVERRIDE[def.slug]) return ROLE_OVERRIDE[def.slug]
  if (def.damage) return 'damage'
  if (HEALS.test(def.description)) return 'heal'
  if (INFLICTS.test(def.description) && (def.savingThrow || /^(Enchantment|Illusion)$/i.test(def.school))) return 'control'
  if (/^Abjuration$/i.test(def.school)) return 'ward'
  return 'utility'
}

export interface SpellDamagePart { dice: string; type: string; note?: string }

/** A spell's damage as text, every part of it: cantrip dice at the character's level, a part that adds
 *  the spellcasting modifier given `mod` (Green-Flame Blade's second creature: just the modifier
 *  before 5th level), parts with nothing to roll yet left out. `mainDice` replaces the first part's
 *  dice when the caller has worked them out (a spell cast with a higher slot, Agonizing Blast). */
export function spellDamageParts(def: SpellDef, charLevel: number, mod: number, mainDice?: string): SpellDamagePart[] {
  const parts = [...(def.damage ? [def.damage] : []), ...(def.damageAlso ?? [])]
  return parts.flatMap((p, i) => {
    const dice = i === 0 && mainDice !== undefined ? mainDice
      : def.level === 0 ? cantripDiceAtLevel(def.slug, charLevel, p.dice) ?? p.dice : p.dice
    const text = p.addMod ? (dice ? `${dice} ${mod < 0 ? '-' : '+'}${Math.abs(mod)}` : `${Math.max(0, mod)}`) : dice
    return text ? [{ dice: text, type: p.type, ...(p.note ? { note: p.note } : {}) }] : []
  })
}

/** "4d6 fire + 4d6 radiant" */
export function spellDamageText(parts: SpellDamagePart[]): string {
  return parts.map(p => `${p.dice} ${p.type}`).join(' + ')
}

/** How much a healing spell heals, read from its text: "1d8 + your spellcasting ability modifier" → { dice: '1d8', addMod: true } */
export function spellHealing(def: Pick<SpellDef, 'description'>): { dice: string; addMod: boolean } | null {
  const m = def.description.match(/hit points equal to (\d+d\d+)( \+ your spellcasting ability modifier)?|\bregains? (\d+d\d+|\d+) hit points/i)
  return m ? { dice: m[1] ?? m[3], addMod: !!m[2] } : null
}

/** The mark's colours and what its tooltip says. Damage uses DAMAGE_TYPE_STYLE instead. */
export const SPELL_ROLE_STYLE: Record<Exclude<SpellRole, 'damage'>, { label: string; chip: string }> = {
  heal:    { label: 'Healing', chip: 'bg-green-100 text-green-700' },
  control: { label: 'Control', chip: 'bg-pink-100 text-pink-700' },
  ward:    { label: 'Protection', chip: 'bg-blue-100 text-blue-700' },
  // A fixed stone grey: the theme's own tint matched Healing in Forest and Control in Feywild
  utility: { label: 'Utility', chip: 'bg-stone-200 text-stone-600' },
}

export const ABILITY_LABELS: Record<string, string> = {
  str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA',
}

export const ABILITY_FULL: Record<string, string> = {
  str: 'Strength', dex: 'Dexterity', con: 'Constitution',
  int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma',
}

export type Tab = 'stats' | 'spells' | 'inventory' | 'features' | 'notes' | 'summons'

export const CONDITIONS: { name: string; effect: string }[] = [
  { name: 'Blinded',       effect: 'Fail sight checks; attacks vs you have adv, yours have disadv' },
  { name: 'Charmed',       effect: "Can't attack charmer; charmer has adv on social checks vs you" },
  { name: 'Deafened',      effect: 'Fail hearing checks; immune to effects requiring hearing' },
  { name: 'Frightened',    effect: "Disadv on rolls while source in sight; can't move closer to source" },
  { name: 'Grappled',      effect: 'Speed = 0; ends if grappler is incapacitated' },
  { name: 'Incapacitated', effect: "Can't take actions or reactions" },
  { name: 'Invisible',     effect: 'Unseen; attacks vs you have disadv, your attacks have adv' },
  { name: 'Paralyzed',     effect: 'Incapacitated; auto-fail STR/DEX saves; hits within 5ft crit' },
  { name: 'Petrified',     effect: 'Incapacitated; resistance all damage; auto-fail STR/DEX saves' },
  { name: 'Poisoned',      effect: 'Disadvantage on attack rolls and ability checks' },
  { name: 'Prone',         effect: 'Disadv on attacks; melee attacks vs you have adv; ranged attacks have disadv' },
  { name: 'Restrained',    effect: 'Speed 0; disadv on attacks and DEX saves; attacks vs you have adv' },
  { name: 'Stunned',       effect: 'Incapacitated; auto-fail STR/DEX saves; attacks vs you have adv' },
  { name: 'Unconscious',   effect: 'Incapacitated + prone; auto-fail STR/DEX; hits within 5ft crit' },
]
