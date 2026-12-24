// An item's charges, read from its page: how many it has ("This wand has 7 charges"), how they come
// back ("The wand regains 1d6 + 1 expended charges daily at dawn") and what spending the last one does
// ("If you expend the wand's last charge, roll a d20. On a 1, the wand crumbles into ashes…").
import type { ItemDef } from './loaders'

export type ItemCharges = NonNullable<ItemDef['charges']>

// "1d6 + 1", "1d4 − 1", "2d8+4", "1d20"
const DICE = /(\d+)\s*d\s*(\d+)(?:\s*([+\-−–])\s*(\d+)(?!\s*d))?/i

/** Dice as the books print them: "1d6 + 4", "1d4 − 1" */
function diceText(m: RegExpMatchArray): string {
  const base = `${m[1]}d${m[2]}`
  if (!m[4]) return base
  return `${base} ${m[3] === '+' ? '+' : '−'} ${m[4]}`
}

/** The page's sentences, one per line of a list and leaving out table rows (cells joined by " · "),
 *  whose charges belong to one entry of the table (a tooth of Dahlver-Nar) */
function sentencesOf(description: string): string[] {
  return description.split(/\n+/)
    .filter(line => !line.includes(' · '))
    .flatMap(line => line.replace(/^\s*•\s*/, '').split(/(?<=[.!?;:])\s+/))
    .map(s => s.trim())
    .filter(Boolean)
}

/** How many charges the item has: "has 7 charges", "starts with 36 charges", "1 of its 10 charges";
 *  or a number the player rolls when the item is found ("The sword has 1d8 + 1 charges": `roll`, with
 *  `max` the most it can come to). A roll that can come to 0 (the Luck Blade's 1d4 − 1) isn't read. */
function maxOf(sentences: string[]): { max: number; roll?: string } | undefined {
  for (const s of sentences) {
    const m = s.match(/\b(?:has|have|starts with)\s+(\d+)\s+charges\b/i) ?? s.match(/\b\d+ of (?:its|their|the [\w'’ ]+?['’]s?) (\d+) charges\b/i)
    if (m && Number(m[1]) > 0) return { max: Number(m[1]) }
    const rolled = s.match(/\b(?:has|have|starts with)\s+(\d+\s*d\s*\d+(?:\s*[+\-−–]\s*\d+)?)\s+charges\b/i)?.[1].match(DICE)
    if (rolled) {
      const mod = rolled[4] ? Number(rolled[4]) * (rolled[3] === '+' ? 1 : -1) : 0
      if (Number(rolled[1]) + mod >= 1) return { max: Number(rolled[1]) * Number(rolled[2]) + mod, roll: diceText(rolled) }
    }
  }
  return undefined
}

/** How the charges come back: the first sentence that says it at a time of day (or a long rest) */
function regainOf(sentences: string[]): Pick<ItemCharges, 'regain' | 'at'> {
  for (const s of sentences) {
    const at = s.match(/\b(dawn|dusk|midnight|long rest)\b/i)?.[1].toLowerCase() as ItemCharges['at'] | undefined
    // "regains 1d6 + 4 expended charges", "regains all expended charges", "and to regains 1d3…"
    const r = s.match(/\bregains?\b([^.]*?)\bcharges?\b/i)
    if (!at || !r) continue
    const amount = r[1]
    if (/\ball\b/i.test(amount)) return { regain: 'all', at }
    const dice = amount.match(DICE)
    if (dice) return { regain: diceText(dice), at }
    const fixed = amount.match(/\b(\d+)\b/)
    if (fixed && Number(fixed[1]) > 0) return { regain: Number(fixed[1]), at }
  }
  return {}
}

/** What spending the last charge does: its sentence, and the d20's results that follow it */
function lastChargeOf(sentences: string[]): string | undefined {
  const i = sentences.findIndex(s => /\b(?:last|final) charge\b/i.test(s) && !/\bisn['’]t at risk\b/i.test(s))
  if (i < 0) return undefined
  const out = [sentences[i]]
  if (/\broll a d20\b/i.test(sentences[i])) {
    for (const next of sentences.slice(i + 1, i + 3)) {
      if (!/^On (?:a|the)\b/i.test(next)) break
      out.push(next)
    }
  }
  return out.join(' ')
}

/** The item's charges from its page, or undefined when the page gives no number of them */
export function readItemCharges(description: string): ItemCharges | undefined {
  const sentences = sentencesOf(description)
  const count = maxOf(sentences)
  if (!count) return undefined
  const lastCharge = lastChargeOf(sentences)
  return { ...count, ...regainOf(sentences), ...(lastCharge ? { lastCharge } : {}) }
}

/** mergeItems' step: an item whose overlay doesn't set its charges gets them from its page */
export function withCharges(it: ItemDef): ItemDef {
  if (it.charges !== undefined) return it
  const charges = readItemCharges(it.description ?? '')
  return charges ? { ...it, charges } : it
}
