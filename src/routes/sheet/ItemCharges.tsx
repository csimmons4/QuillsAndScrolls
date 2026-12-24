import { useState } from 'react'
import type { EquipmentItem } from '../../character/model'
import { bookCharges, bookRegain, chargesLeft, chargesSpent, diceMax, regainCharges, regainText } from '../../character/itemCharges'
import { NumberInput } from '../../components/NumberInput'
import { useSheet } from './SheetContext'

const TIME_LABEL = { dawn: 'Dawn', dusk: 'Dusk', midnight: 'Midnight' } as const

/** The item card's charges: spend and regain them, the maximum, and how they come back. An item
 *  whose page gives its charges gets them filled in (useSheetModel), how they come back at dawn
 *  (a roll the player makes, or all of them) and what its last charge does. */
export function ItemCharges({ idx, item }: { idx: number; item: EquipmentItem }) {
  const { char, patch, content, offerUndo } = useSheet()
  const [rolling, setRolling] = useState(false)
  const [roll, setRoll] = useState<number | null>(null)
  const book = bookCharges(item, content.items)
  const regain = bookRegain(book)
  const setItem = (next: EquipmentItem) => { const eq = [...char.equipment]; eq[idx] = next; patch({ equipment: eq }) }
  const btn = 'w-5 h-5 rounded border border-parchment-200 text-parchment-500 hover:border-parchment-400 text-xs font-bold'

  // A number of charges rolled when the item is found (Nine Lives Stealer's 1d8 + 1): the player's roll
  if (item.chargesMax === undefined && book?.roll) {
    return (
      <div className="flex items-center gap-2 flex-wrap text-xs">
        <span className="text-amber-700">Charges: roll {book.roll} for how many it has</span>
        <NumberInput min={1} max={book.max} value={roll} placeholder="roll"
          aria-label={`${item.name} charges rolled`} className="input text-xs py-0.5 w-12 text-center tabular-nums"
          onValue={setRoll} />
        <button type="button" className="btn-primary text-xs px-2 py-0.5" disabled={roll === null}
          onClick={() => { if (roll !== null) { setItem({ ...item, chargesMax: roll, charges: roll }); setRoll(null) } }}>Set</button>
      </div>
    )
  }
  if (item.chargesMax === undefined) {
    return (
      <button type="button" className="text-xs text-parchment-400 hover:text-parchment-700"
        onClick={() => setItem({ ...item, chargesMax: 1, charges: 1 })}>＋ Add charges</button>
    )
  }
  const left = chargesLeft(item)
  // Dawn (or the time the page names) without a long rest: this item's charges come back
  const time = regain && regain.at !== 'long rest' ? regain.at : undefined
  const dawn = (amount: number | 'all') => {
    offerUndo(`${item.name}: charges back`)
    setItem(regainCharges(item, amount))
    setRolling(false); setRoll(null)
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-parchment-600 shrink-0">Charges:</span>
        <button type="button" className={btn} aria-label="Spend a charge"
          onClick={() => setItem({ ...item, charges: Math.max(0, left - 1) })}>−</button>
        <span className="text-sm font-semibold w-5 text-center tabular-nums">{left}</span>
        <span className="text-xs text-parchment-400">/</span>
        <NumberInput min={1} max={999} className="input text-xs py-0.5 w-12 text-center tabular-nums" aria-label="Most charges"
          value={item.chargesMax}
          onValue={max => setItem({ ...item, chargesMax: max })} />
        <button type="button" className={btn} aria-label="Regain a charge"
          onClick={() => setItem({ ...item, charges: Math.min(item.chargesMax!, left + 1) })}>+</button>
        {regain ? (
          <span className="text-xs text-parchment-500">Regains {regainText(book)}</span>
        ) : (
          // Charges set up by hand (or a page that doesn't say how they come back)
          <label className="flex items-center gap-1 text-xs cursor-pointer ml-1">
            <input type="checkbox" checked={!!item.rechargesOnLongRest}
              onChange={e => setItem({ ...item, rechargesOnLongRest: e.target.checked })} />
            <span>Recharge LR</span>
          </label>
        )}
        {time && !rolling && (
          <button type="button" disabled={!chargesSpent(item)}
            title={`It's ${time}: this item's charges come back`}
            className="text-xs px-2 py-0.5 rounded border border-parchment-300 text-parchment-600 hover:border-parchment-500 disabled:opacity-40"
            onClick={() => regain!.regain.kind === 'roll' ? setRolling(true) : dawn(regain!.regain.kind === 'all' ? 'all' : regain!.regain.amount)}>
            {TIME_LABEL[time]}
          </button>
        )}
        {!book && (
          <button type="button" className="text-xs text-parchment-300 hover:text-red-500 ml-auto"
            onClick={() => setItem({ ...item, chargesMax: undefined, charges: undefined, rechargesOnLongRest: undefined })}>✕ charges</button>
        )}
      </div>
      {rolling && regain?.regain.kind === 'roll' && (
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <span className="text-parchment-600">Roll {regain.regain.dice}:</span>
          <NumberInput min={0} max={diceMax(regain.regain.dice)} value={roll} placeholder="roll" autoFocus
            aria-label={`${item.name} charges rolled`} className="input text-xs py-0.5 w-12 text-center tabular-nums"
            onValue={setRoll} />
          <button type="button" className="btn-primary text-xs px-2 py-0.5" disabled={roll === null}
            onClick={() => roll !== null && dawn(roll)}>Regain</button>
          <button type="button" className="btn-ghost text-xs px-2 py-0.5" onClick={() => { setRolling(false); setRoll(null) }}>Cancel</button>
        </div>
      )}
      {book?.lastCharge && (
        <p className={`text-[11px] leading-snug ${left === 0 ? 'text-amber-700' : 'text-parchment-500'}`}>
          <span className="font-semibold">Last charge:</span> {book.lastCharge}
        </p>
      )}
    </div>
  )
}
