// Which Inventory section a carried item shows in, and which "+ Armor / + Weapon / + Rod…" pickers
// offer an item. The two are worked out separately and must agree, so every item can be added from
// the section it lands in (itemPickers.test.ts checks every item the app has).
import type { ItemDef } from '../../content/loaders'
import { resolveArmor, resolveWeapon } from './helpers'

export type ItemCat = 'armor' | 'potion' | 'ring' | 'rod' | 'scroll' | 'staff' | 'wand' | 'weapon' | 'wondrous' | 'gear'

/** Entries the pickers leave out: ones with tiered variants of their own (Wand of the War Mage +1/+2/+3)
 *  and the "+1, +2, or +3" pages that the plain weapons' and armors' +1/+2/+3 buttons stand for */
export const TIERED_BASE_SLUGS = new Set([
  'rod-of-the-pact-keeper', 'wand-of-the-war-mage',
  'amulet-of-the-devout', 'arcane-grimoire', 'moon-sickle',
  'shield-1-2-3', 'weapon-1-2-3', 'armor-1-2-3', 'ammunition',
  'shield-1', 'shield-2', 'shield-3',
])

/** The plain weapons and armor of the Player's Handbook tables, as the pickers group them */
export const PLAIN_WEAPON_GROUPS = [
  { label: 'Simple Melee',   keys: ['club', 'dagger', 'greatclub', 'handaxe', 'javelin', 'light-hammer', 'mace', 'quarterstaff', 'sickle', 'spear'] },
  { label: 'Simple Ranged',  keys: ['crossbow-light', 'dart', 'shortbow', 'sling'] },
  { label: 'Martial Melee',  keys: ['battleaxe', 'flail', 'glaive', 'greataxe', 'greatsword', 'halberd', 'lance', 'longsword', 'maul', 'morningstar', 'pike', 'rapier', 'scimitar', 'shortsword', 'trident', 'war-pick', 'warhammer', 'whip'] },
  { label: 'Martial Ranged', keys: ['blowgun', 'crossbow-hand', 'crossbow-heavy', 'longbow', 'net'] },
]
export const PLAIN_ARMOR_GROUPS = [
  { label: 'Light Armor',  keys: ['padded', 'leather', 'studded-leather'] },
  { label: 'Medium Armor', keys: ['hide', 'chain-shirt', 'scale-mail', 'breastplate', 'half-plate'] },
  { label: 'Heavy Armor',  keys: ['ring-mail', 'chain-mail', 'splint', 'plate'] },
  { label: 'Shield',       keys: ['shield'] },
]

const named = (re: RegExp, def: ItemDef) => re.test(def.name.toLowerCase())

/** The section a carried item shows in: Weapon when it has an attack (or is a weapon whose kind is
 *  still to be chosen, or ammunition), Armor likewise, else by the item's type. Plain gear and custom
 *  items, which have no entry, are Gear. */
export function itemCategory(item: { itemSlug: string; name: string; baseWeapon?: string; baseArmor?: string }, items: ItemDef[]): ItemCat {
  if (resolveWeapon(item, items)) return 'weapon'
  if (resolveArmor(item, items)) return 'armor'
  const def = items.find(i => i.slug === item.itemSlug && i.name)
  if (!def) return 'gear'
  if (def.type === 'Weapon') return 'weapon'
  if (def.type === 'Armor') return 'armor'
  if (def.type === 'Potion') return 'potion'
  if (def.type === 'Ring') return 'ring'
  const n = item.name.toLowerCase()
  if (def.type === 'Rod' || /^rod\b/.test(n)) return 'rod'
  if (def.type === 'Scroll' || /^scroll\b/.test(n)) return 'scroll'
  if (def.type === 'Staff' || /^staff\b/.test(n)) return 'staff'
  if (def.type === 'Wand' || /^wand\b/.test(n)) return 'wand'
  return 'wondrous'
}

/** The pickers that offer an item. A staff or rod you can fight with is offered under Staff or Rod and
 *  under Weapon (it shows with the weapons); anything of no type the pickers know is Wondrous. */
export function itemPickers(def: ItemDef): ItemCat[] {
  if (!def.name || TIERED_BASE_SLUGS.has(def.slug)) return []
  const out: ItemCat[] = []
  if (def.weaponStats || def.type === 'Weapon') out.push('weapon')
  else if (def.armorStats || def.type === 'Armor') out.push('armor')
  if (def.type === 'Potion') out.push('potion')
  if (def.type === 'Ring') out.push('ring')
  if (def.type === 'Rod' || named(/^rod\b/, def)) out.push('rod')
  if (def.type === 'Staff' || named(/^staff\b/, def)) out.push('staff')
  if (def.type === 'Wand' || named(/^wand\b/, def)) out.push('wand')
  if (def.type === 'Scroll' || named(/^scroll\b/, def)) out.push('scroll')
  if (!out.length) out.push('wondrous')
  return out
}
