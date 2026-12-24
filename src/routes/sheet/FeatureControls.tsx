// Controls for features that change the attack rows: the Status card's Arms of the Astral Self and
// Form of the Beast, the Blessing of the Forge feature card and Tasha's Dedicated Weapon pick.
import { useState } from 'react'
import { useSheet } from './SheetContext'
import { BEAST_FORM_NAMES, type BeastForm } from './featureAttacks'
import { DEDICATED_WEAPON_KEY, FORGE_BLESSING_KEY, dedicatedWeapon, dedicatedWeaponChoices, forgeBlessingTargets, resolveArmor } from './helpers'

/** Status card: summon the astral arms (1 ki), and the form a Path of the Beast barbarian takes for the rage */
export function FightFeatureControls() {
  const { char, classResources, astralArms, setAstralArms, startAstralArms, raging, barbarianLevel, beastForm, setBeastForm } = useSheet()
  const astral = char.classes.find(c => c.classSlug === 'monk' && c.subclassSlug === 'astral-self' && c.level >= 3)
  const beast = char.classes.some(c => c.classSlug === 'barbarian' && c.subclassSlug === 'beast' && c.level >= 3)
  const ki = classResources.find(r => r.key === 'ki-points')
  const showBeast = beast && raging && barbarianLevel > 0
  if (!astral && !showBeast) return null
  return (
    <div className="mb-4 -mt-2 space-y-2">
      {astral && (
        <div>
          <button type="button" onClick={astralArms ? () => setAstralArms(false) : startAstralArms} disabled={!astralArms && (ki?.current ?? 0) < 1}
            title={astralArms ? 'The arms vanish' : (ki?.current ?? 0) < 1 ? 'No ki left — a short or long rest restores it' : 'Summon the Arms of the Astral Self (bonus action, 1 ki, 10 minutes)'}
            className={`px-3 py-1 rounded-full border text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${astralArms ? 'bg-purple-600 border-purple-600 text-white shadow-[0_0_10px_rgba(147,51,234,0.45)]' : 'border-purple-300 text-purple-700 hover:bg-purple-50'}`}
          >{astralArms ? 'Astral Arms · end' : 'Astral Arms (1 ki)'}</button>
          {astralArms && (
            <p className="text-[11px] text-purple-700 mt-1.5 leading-snug">
              Unarmed strikes with the arms: WIS for attack and damage, force damage, 5 ft more reach on your turn · you can use WIS for Strength checks and saving throws
            </p>
          )}
        </div>
      )}
      {showBeast && (
        <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Form of the Beast">
          <span className="text-[11px] font-semibold text-red-800">Form of the Beast:</span>
          {(Object.keys(BEAST_FORM_NAMES) as BeastForm[]).map(f => (
            <button key={f} type="button" aria-pressed={beastForm === f} onClick={() => setBeastForm(beastForm === f ? undefined : f)}
              className={`text-xs rounded-full px-2 py-0.5 border transition-colors ${beastForm === f ? 'bg-red-100 border-red-300 text-red-800 font-semibold' : 'border-red-200 text-red-700 hover:bg-red-50'}`}
            >{BEAST_FORM_NAMES[f]}</button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Blessing of the Forge's feature card: the item it's on, or a pick of the nonmagical weapons and
 *  armor carried; blessing one spends the use, and the next long rest ends it */
export function ForgeBlessingPick() {
  const { char, content, classResources, patch, offerUndo, forgeBlessedItem } = useSheet()
  const [pick, setPick] = useState('')
  const use = classResources.find(r => r.key === 'blessing-of-the-forge')
  const targets = forgeBlessingTargets(char, content.items)
  const without = char.featuresChosen.filter(f => f.key !== FORGE_BLESSING_KEY)
  if (forgeBlessedItem) {
    const armor = resolveArmor(forgeBlessedItem, content.items)
    return (
      <div className="mt-2 flex items-center gap-2 flex-wrap rounded border border-orange-200 bg-orange-50 px-2 py-1.5 text-xs text-orange-800">
        <span><span className="font-semibold">{forgeBlessedItem.name}</span> is blessed: {armor ? '+1 to AC' : '+1 to attack and damage rolls'}, until your next long rest</span>
        <button type="button" className="ml-auto underline text-orange-700 hover:no-underline" onClick={() => patch({ featuresChosen: without })}>End it</button>
      </div>
    )
  }
  if (!use || use.current < 1) return null
  if (!targets.length) return <p className="mt-2 text-xs text-parchment-500 italic">No nonmagical weapon or armor in your inventory to bless.</p>
  const chosen = targets.includes(Number(pick)) ? Number(pick) : targets[0]
  const bless = () => {
    const item = char.equipment[chosen]
    offerUndo(`Blessing of the Forge on ${item.name}`)
    patch({
      featuresChosen: [...without, { key: FORGE_BLESSING_KEY, value: [String(chosen), item.name] }],
      classResources: { ...char.classResources, 'blessing-of-the-forge': use.current - 1 },
    })
  }
  return (
    <div className="mt-2 flex items-center gap-2 flex-wrap">
      <select className="input py-0.5 text-xs w-auto" value={String(chosen)} aria-label="Weapon or armor to bless" onChange={e => setPick(e.target.value)}>
        {targets.map(i => <option key={i} value={String(i)}>{char.equipment[i].name}</option>)}
      </select>
      <button type="button" className="btn-secondary text-xs py-0.5" onClick={bless}>Bless it</button>
    </div>
  )
}

/** Dedicated Weapon's card: the weapon counted as a monk weapon, changed after a rest */
export function DedicatedWeaponPick() {
  const { char, content, patch, profChar } = useSheet()
  const current = dedicatedWeapon(char)
  const choices = dedicatedWeaponChoices(profChar, content.items)
  // One dedicated before and no longer carried stays the choice until another is picked
  const options = current && !choices.some(c => c.slug === current)
    ? [{ slug: current, name: content.items.find(i => i.slug === current)?.name ?? current }, ...choices] : choices
  if (!options.length) return <p className="mt-2 text-xs text-parchment-500 italic">No weapon you carry can be dedicated: it must be a simple or martial weapon you're proficient with, without the heavy or special property.</p>
  return (
    <label className="mt-2 flex items-center gap-2 flex-wrap text-xs text-parchment-600">
      <span className="font-semibold">Your monk weapon:</span>
      <select className={`input py-0.5 text-xs w-auto ${current ? '' : 'border-amber-300'}`} value={current ?? ''}
        onChange={e => patch({ featuresChosen: [
          ...char.featuresChosen.filter(f => f.key !== DEDICATED_WEAPON_KEY),
          ...(e.target.value ? [{ key: DEDICATED_WEAPON_KEY, value: e.target.value }] : []),
        ] })}>
        <option value="">Choose a weapon…</option>
        {options.map(o => <option key={o.slug} value={o.slug}>{o.name}</option>)}
      </select>
    </label>
  )
}
