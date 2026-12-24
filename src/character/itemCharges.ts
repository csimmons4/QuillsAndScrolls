// Charges on the items a character carries: filled in from the item's page, and brought back at dawn
// (or the time the page names) and on a long rest. A rolled amount ("1d6 + 1") is the player's roll.
import type { ItemDef } from '../content/loaders'
import type { ItemCharges } from '../content/itemCharges'
import type { EquipmentItem } from './model'

/** How an item's charges come back: all of them, a fixed number, or a roll the player makes */
export type ChargeRegain = { kind: 'all' } | { kind: 'fixed'; amount: number } | { kind: 'roll'; dice: string }

/** The charges an item's page gives (undefined: it doesn't, so the player sets them up by hand) */
export function bookCharges(item: Pick<EquipmentItem, 'itemSlug'>, items: ItemDef[]): ItemCharges | undefined {
  return items.find(i => i.slug === item.itemSlug)?.charges ?? undefined
}

/** How the book's charges come back, and when (dawn unless the page names another time) */
export function bookRegain(charges: ItemDef['charges']): { regain: ChargeRegain; at: NonNullable<ItemCharges['at']> } | undefined {
  const r = charges?.regain
  if (r === undefined) return undefined
  const regain: ChargeRegain = r === 'all' ? { kind: 'all' } : typeof r === 'number' ? { kind: 'fixed', amount: r } : { kind: 'roll', dice: r }
  return { regain, at: charges?.at ?? 'dawn' }
}

/** "1d6 + 1 at dawn", "all at dawn", "1 at dusk" */
export function regainText(charges: ItemDef['charges']): string | undefined {
  const b = bookRegain(charges)
  if (!b) return undefined
  const amount = b.regain.kind === 'all' ? 'all' : b.regain.kind === 'fixed' ? String(b.regain.amount) : b.regain.dice
  return `${amount} ${b.at === 'long rest' ? 'on a long rest' : `at ${b.at}`}`
}

/** The most a roll of these dice can come to ("1d6 + 1": 7), the cap on what the player types */
export function diceMax(dice: string): number {
  const m = dice.match(/(\d+)\s*d\s*(\d+)(?:\s*([+\-−–])\s*(\d+))?/i)
  if (!m) return 99
  const mod = m[4] ? Number(m[4]) * (m[3] === '+' ? 1 : -1) : 0
  return Math.max(0, Number(m[1]) * Number(m[2]) + mod)
}

/** The charges an item has left (a missing count is full; never more than its maximum, which the
 *  player may have lowered below it) */
export function chargesLeft(item: EquipmentItem): number {
  const max = item.chargesMax ?? 0
  return Math.min(item.charges ?? max, max)
}

/** Whether the item has charges spent */
export function chargesSpent(item: EquipmentItem): boolean {
  return item.chargesMax !== undefined && chargesLeft(item) < item.chargesMax
}

/** The item with `amount` charges back (or all of them), up to its maximum */
export function regainCharges(item: EquipmentItem, amount: number | 'all'): EquipmentItem {
  if (item.chargesMax === undefined) return item
  const charges = amount === 'all' ? item.chargesMax : Math.min(item.chargesMax, chargesLeft(item) + Math.max(0, amount))
  return { ...item, charges }
}

/** Items whose page gives their charges, filled in (full) where the player hasn't set any up.
 *  Numbers already set are never touched. Null when nothing changes. */
export function withBookCharges(equipment: EquipmentItem[], items: ItemDef[]): EquipmentItem[] | null {
  let changed = false
  const next = equipment.map(e => {
    if (e.chargesMax !== undefined) return e
    const book = bookCharges(e, items)
    // A rolled number of charges waits for the player's roll (the item card asks for it)
    if (!book || book.roll) return e
    changed = true
    return { ...e, chargesMax: book.max, charges: book.max }
  })
  return changed ? next : null
}

/** What a long rest brings back for one item: its page's dawn (or long rest) rule, or the player's
 *  "Recharge LR" (all of them) for charges set up by hand. Items regaining at dusk or midnight are
 *  left to their card. */
export function longRestRegain(item: EquipmentItem, items: ItemDef[]): ChargeRegain | undefined {
  if (item.chargesMax === undefined) return undefined
  const book = bookRegain(bookCharges(item, items))
  if (book) return book.at === 'dawn' || book.at === 'long rest' ? book.regain : undefined
  return item.rechargesOnLongRest ? { kind: 'all' } : undefined
}

/** The items a long rest gives charges back to: only those with charges spent */
export function longRestCharges(equipment: EquipmentItem[], items: ItemDef[]): Array<{ idx: number; item: EquipmentItem; regain: ChargeRegain }> {
  return equipment.flatMap((item, idx) => {
    const regain = chargesSpent(item) ? longRestRegain(item, items) : undefined
    return regain ? [{ idx, item, regain }] : []
  })
}

/** The equipment after a long rest: all or a fixed number back, and for a rolled amount what the
 *  player rolled (by item index; none typed = nothing back) */
export function chargesAfterLongRest(equipment: EquipmentItem[], items: ItemDef[], rolls: Record<number, number | null | undefined>): EquipmentItem[] {
  const due = new Map(longRestCharges(equipment, items).map(d => [d.idx, d.regain]))
  return equipment.map((item, idx) => {
    const regain = due.get(idx)
    if (!regain) return item
    if (regain.kind === 'all') return regainCharges(item, 'all')
    if (regain.kind === 'fixed') return regainCharges(item, regain.amount)
    const rolled = rolls[idx]
    return rolled ? regainCharges(item, rolled) : item
  })
}
