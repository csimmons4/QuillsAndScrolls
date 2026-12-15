import type { FeatDef } from '../content/loaders'
import type { SpellDef } from '../content/loaders'
import { resolveFeatGrants, withFeatClassChoice } from '../character/grants'
import { SpellChooser } from './SpellChooser'

interface Props {
  feat: FeatDef
  spells: SpellDef[]
  /** The class picked for a `fromClassChoice` feat, or the option picked for a `choice` feat */
  classChoice: string
  setClassChoice: (slug: string) => void
  picks: Record<string, string[]>
  setPicks: (next: Record<string, string[]>) => void
  /** The choice was made for the player (Astral Drifter's cleric Magic Initiate, a Strixhaven student's college) */
  locked?: boolean
}

/** Renders the chooser UI for a feat's `grantsSpells` and `choice`:
 *  - Neither → renders nothing.
 *  - `fromClassChoice` or `choice` set → a class or option picker first; SpellChoosers appear once chosen.
 *  - Otherwise → renders SpellChoosers immediately. */
export function FeatGrantsBlock({ feat, spells, classChoice, setClassChoice, picks, setPicks, locked }: Props) {
  if (!feat.grantsSpells && !feat.choice) return null

  const classChoices = feat.grantsSpells?.fromClassChoice
  const options = feat.choice?.options
  const label = feat.choice?.label ?? 'Spell list'
  const chosenName = options?.find(o => o.key === classChoice)?.name ?? classChoice
  if ((options?.length || classChoices?.length) && !classChoice) {
    return (
      <div className="mt-3 rounded border border-parchment-300 p-3 bg-parchment-50">
        <div className="text-sm font-semibold mb-2">{feat.name} — Choose {options ? `a ${label.toLowerCase()}` : 'a spell list'}</div>
        {options ? (
          <div className="grid sm:grid-cols-2 gap-1.5">
            {options.map(o => (
              <button
                key={o.key}
                type="button"
                onClick={() => { setClassChoice(o.key); setPicks({}) }}
                className="text-left text-sm px-3 py-1.5 rounded border border-parchment-300 hover:border-parchment-500 hover:bg-parchment-100"
              >
                <span className="font-medium">{o.name}</span>
                {o.summary && <span className="block text-xs text-parchment-500">{o.summary}</span>}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {classChoices!.map(c => (
              <button
                key={c}
                type="button"
                onClick={() => setClassChoice(c)}
                className="text-sm px-3 py-1.5 rounded border border-parchment-300 hover:border-parchment-500 hover:bg-parchment-50 capitalize"
              >
                {c}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  const resolved = classChoice ? withFeatClassChoice(feat, classChoice) : feat
  const prompts = resolveFeatGrants(resolved, spells)
  const chosen = (options || classChoices) && classChoice && (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-parchment-500">{label}:</span>
      <span className={`font-semibold ${options ? '' : 'capitalize'}`}>{chosenName}</span>
      {!locked && (
        <button
          type="button"
          onClick={() => { setClassChoice(''); setPicks({}) }}
          className="ml-2 text-parchment-500 underline hover:text-parchment-700"
        >
          change
        </button>
      )}
    </div>
  )
  if (prompts.length === 0) return chosen ? <div className="mt-3">{chosen}</div> : null

  return (
    <div className="mt-3 space-y-2">
      {chosen}
      {prompts.map(p => (
        <SpellChooser
          key={p.storageKey}
          prompt={p}
          value={picks[p.storageKey] ?? []}
          onChange={next => setPicks({ ...picks, [p.storageKey]: next })}
          label={`${feat.name} — Choose ${p.count} ${p.category}${p.count > 1 ? 's' : ''}${p.fromSpells.length > 12 ? ` from ${resolved.grantsSpells?.fromLists?.join(' or ') ?? p.classSlug}` : ''}`}
        />
      ))}
    </div>
  )
}
