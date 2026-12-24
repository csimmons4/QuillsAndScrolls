import { useState } from 'react'
import type { ClassDefenses } from '../../character/classDefenses'
import type { ClassFormDef } from '../../character/classForms'
import { formCost } from '../../character/classForms'
import { ABILITY_FULL } from './helpers'
import { useSheet } from './SheetContext'

const andList = (items: string[]) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** What features do right now, read from classDefs by the features' names: resistances, speeds,
 *  advantages, the Dragon's 10s and the rules the sheet can't apply. One line each. */
export function effectsOf(classDefs: ClassDefenses, sources: string[], walkSpeed: number): string[] {
  const from = (s: { source: string }) => sources.includes(s.source)
  const out: string[] = []
  const res = classDefs.resistances.filter(from).map(r => r.name)
  if (res.length) out.push(`Resistance to ${andList(res)}${res.some(r => r.startsWith('all damage')) ? '' : ' damage'}`)
  for (const s of classDefs.speeds.filter(from)) {
    out.push(`${capital(s.mode === 'fly' ? 'flying' : s.mode === 'swim' ? 'swimming' : 'climbing')} speed of ${s.feet ?? walkSpeed * (s.times ?? 1)} feet${s.hover ? ', and you can hover' : ''}${s.when ? ` (${s.when})` : ''}`)
  }
  for (const b of classDefs.walkBonus.filter(from)) out.push(`Your walking speed increases by ${b.feet} feet`)
  const adv = [
    ...classDefs.checkAdvantage.filter(from).map(c => `${ABILITY_FULL[c.ability]} checks`),
    ...classDefs.saveAdvantage.filter(from).map(c => `${ABILITY_FULL[c.ability]} saving throws`),
    ...classDefs.advantages.filter(from).map(a => a.name),
  ]
  if (adv.length) out.push(`Advantage on ${andList(adv)}`)
  const tens = classDefs.minimumTen.filter(from)
  if (tens.length) {
    const checks = tens.filter(t => t.on !== 'concentration').map(t => ABILITY_FULL[t.on])
    out.push(`On ${andList([...(checks.length ? [`${andList(checks)} checks`] : []), ...(tens.some(t => t.on === 'concentration') ? ['Constitution saves to keep concentrating'] : [])])}, a d20 roll of 9 or lower counts as a 10`)
  }
  for (const n of classDefs.notes.filter(from)) out.push(n.name)
  return out
}

/** The totem's effects while raging, by the names classDefenses gives them */
const TOTEM_SOURCES = ['Eagle Spirit', 'Elk Spirit', 'Tiger Spirit', 'Wolf Spirit', 'Bear Attunement', 'Eagle Attunement', 'Elk Attunement', 'Tiger Attunement', 'Wolf Attunement']

/** The Status card's class forms (Starry Form, Umbral Form, Revelation in Flesh, Steps of Night…):
 *  a button that spends the use and starts it, options to choose, and what it does while it's on. A
 *  Totem Warrior's totem effects show here while raging. */
export function ClassFormsStatus() {
  const { formsAvailable, classForms, classResources, startClassForm, changeClassForm, endClassForm, classDefs, walkSpeed, wildShapeForm, raging } = useSheet()
  const [picking, setPicking] = useState<string | null>(null)
  const [benefits, setBenefits] = useState<string[]>([])
  const totem = raging ? effectsOf(classDefs, TOTEM_SOURCES, walkSpeed) : []
  if (!formsAvailable.length && !totem.length) return null

  const usesOf = (def: ClassFormDef) => {
    const use = classResources.find(r => r.key === def.cost.resource)
    return { left: !use ? 0 : use.max === null ? Infinity : use.current, unlimited: use?.max === null }
  }
  const costText = (def: ClassFormDef, left: number, unlimited: boolean) => {
    if (def.cost.resource === 'sorcery-points') return `${def.cost.perOption ? '1 sorcery point a benefit' : `${def.cost.amount} sorcery points`}, ${left} left`
    if (unlimited) return def.cost.resource === 'wild-shape' ? 'Wild Shape' : 'unlimited'
    return def.cost.resource === 'wild-shape' ? `${left} Wild Shape ${left === 1 ? 'use' : 'uses'} left` : `${left} left`
  }

  return (
    <div className="mb-4 space-y-3">
      {totem.length > 0 && (
        <div>
          <div className="text-[10px] font-bold uppercase tracking-widest text-parchment-500 mb-1">Your totem, while raging</div>
          <ul className="text-[11px] text-red-700 leading-snug space-y-0.5">{totem.map(t => <li key={t}>{t}</li>)}</ul>
        </div>
      )}
      {formsAvailable.map(({ def, classLevel }) => {
        const on = classForms[def.key]
        const { left, unlimited } = usesOf(def)
        const minCost = def.cost.amount
        const inBeast = !!def.notInBeastForm && !!wildShapeForm
        const blocked = inBeast ? `Not while you're in a beast form` : left < minCost ? `Not enough left${def.cost.resource === 'wild-shape' ? ' (a short rest restores Wild Shape)' : ''}` : null
        const optionName = (key: string) => def.options?.find(o => o.key === key)?.name ?? key
        const open = picking === def.key && !on
        const cost = formCost(def, benefits)
        return (
          <div key={def.key}>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" disabled={!on && !!blocked}
                onClick={() => {
                  if (on) { endClassForm(def.key); return }
                  if (def.pick) { setPicking(open ? null : def.key); setBenefits([]); return }
                  startClassForm(def.key)
                }}
                title={on ? `End ${def.name}` : blocked ?? `${def.name}: lasts ${def.minutes === 60 ? '1 hour' : `${def.minutes} minute${def.minutes > 1 ? 's' : ''}`}`}
                className={`px-3 py-1 rounded-full border text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${on ? 'bg-violet-600 border-violet-600 text-white shadow-[0_0_10px_rgba(124,58,237,0.45)]' : 'border-violet-300 text-violet-700 hover:bg-violet-50'}`}
              >{on ? `${def.name} · end` : open ? 'Cancel' : `${def.name} (${costText(def, left, unlimited)})`}</button>
              {/* While on: the constellation, which Twinkling Constellations lets you change each turn */}
              {on && def.pick === 'one' && (def.changeFrom !== undefined && classLevel >= def.changeFrom
                ? def.options?.map(o => (
                  <button key={o.key} type="button" aria-pressed={on[0] === o.key} onClick={() => changeClassForm(def.key, [o.key])} title={o.description}
                    className={`text-xs rounded-full px-2 py-0.5 border transition-colors ${on[0] === o.key ? 'bg-violet-100 border-violet-300 text-violet-700 font-semibold' : 'border-parchment-300 text-parchment-600 hover:bg-parchment-100'}`}
                  >{o.name}</button>
                ))
                : <span className="text-xs font-semibold text-violet-700">{optionName(on[0])}</span>)}
              {on && def.pick === 'many' && <span className="text-xs font-semibold text-violet-700">{on.map(optionName).join(', ')}</span>}
            </div>
            {/* Choosing: one constellation (spends the use), or the benefits (a point each) */}
            {open && def.pick === 'one' && (
              <div className="flex flex-wrap items-center gap-1 mt-1.5">
                <span className="text-[11px] text-parchment-600">Choose one:</span>
                {def.options?.map(o => (
                  <button key={o.key} type="button" title={o.description} onClick={() => { startClassForm(def.key, [o.key]); setPicking(null) }}
                    className="text-xs rounded-full px-2.5 py-0.5 border border-violet-300 text-violet-700 font-semibold hover:bg-violet-50">{o.name}</button>
                ))}
              </div>
            )}
            {open && def.pick === 'many' && (
              <div className="mt-1.5">
                <div className="flex flex-wrap gap-1">
                  {def.options?.map(o => {
                    const chosen = benefits.includes(o.key)
                    return (
                      <button key={o.key} type="button" aria-pressed={chosen} title={o.description}
                        onClick={() => setBenefits(b => chosen ? b.filter(k => k !== o.key) : [...b, o.key])}
                        className={`text-xs rounded-full px-2 py-0.5 border transition-colors ${chosen ? 'bg-violet-100 border-violet-300 text-violet-700 font-semibold' : 'border-parchment-300 text-parchment-700 hover:bg-parchment-100'}`}
                      >{chosen ? '✓ ' : ''}{o.name}</button>
                    )
                  })}
                </div>
                <button type="button" disabled={!benefits.length || cost > left} onClick={() => { startClassForm(def.key, benefits); setPicking(null) }}
                  className="mt-1.5 text-xs rounded-full px-2.5 py-0.5 border border-violet-400 text-violet-700 font-semibold hover:bg-violet-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >{benefits.length ? `Start: ${cost} sorcery ${cost === 1 ? 'point' : 'points'}` : 'Choose the benefits'}</button>
              </div>
            )}
            {on && (
              <ul className="text-[11px] text-violet-700 mt-1.5 leading-snug space-y-0.5">
                {effectsOf(classDefs, def.sources, walkSpeed).map(t => <li key={t}>{t}</li>)}
                <li className="text-parchment-500">Lasts {def.minutes === 60 ? '1 hour' : `${def.minutes} minute${def.minutes > 1 ? 's' : ''}`}; a rest ends it</li>
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** The pinned status strip's chip for each class form that's on: click to end it */
export function ClassFormChips({ pinned }: { pinned: boolean }) {
  const { formsAvailable, classForms, endClassForm } = useSheet()
  return (
    <>
      {formsAvailable.filter(f => classForms[f.def.key]).map(({ def }) => {
        const option = def.pick === 'one' ? def.options?.find(o => o.key === classForms[def.key]![0])?.name : undefined
        return (
          <button key={def.key} type="button" onClick={() => endClassForm(def.key)} tabIndex={pinned ? 0 : -1} title={`End ${def.name}`}
            className="rounded-full bg-violet-600 text-white text-xs font-semibold px-2 py-0.5 hover:bg-violet-700">{def.name}{option ? `: ${option}` : ''} ✕</button>
        )
      })}
    </>
  )
}
