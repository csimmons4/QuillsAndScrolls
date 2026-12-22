import type { RollMark } from '../character/conditionEffects'

/** A roll's Adv / Disadv / Auto-fail chip, its causes in the hover text. Advantage and disadvantage
 *  together cancel out (PHB p.173), so they show nothing. */
export function RollMarkChip({ mark, small = false }: { mark: RollMark; small?: boolean }) {
  const size = small ? 'text-[10px] font-semibold' : 'text-xs'
  if (mark.autoFail.length) {
    return <span className={`${size} rounded px-1.5 py-0.5 bg-red-100 text-red-700 shrink-0`} title={`Fails automatically: ${mark.autoFail.join(', ')}`}>Auto-fail</span>
  }
  if (mark.adv.length && !mark.dis.length) {
    return <span className={`${size} rounded px-1.5 py-0.5 bg-teal-100 text-teal-700 shrink-0`} title={`Advantage: ${mark.adv.join(', ')}`}>Adv</span>
  }
  if (mark.dis.length && !mark.adv.length) {
    return <span className={`${size} rounded px-1.5 py-0.5 bg-red-100 text-red-700 shrink-0`} title={`Disadvantage: ${mark.dis.join(', ')}`}>Disadv</span>
  }
  return null
}

/** A line over a list of attacks when your attack rolls have advantage or disadvantage */
export function AttackRollNote({ mark, className = '' }: { mark: RollMark; className?: string }) {
  if (mark.adv.length && mark.dis.length) {
    return <p className={`text-xs text-parchment-600 mb-2 ${className}`}>Advantage ({mark.adv.join(', ')}) and disadvantage ({mark.dis.join(', ')}) on attack rolls cancel out.</p>
  }
  if (mark.dis.length) return <p className={`text-xs text-red-700 mb-2 ${className}`}>Disadvantage on attack rolls: {mark.dis.join(', ')}.</p>
  if (mark.adv.length) return <p className={`text-xs text-teal-700 mb-2 ${className}`}>Advantage on attack rolls: {mark.adv.join(', ')}.</p>
  return null
}
