import { Character, CharacterSchema, SCHEMA_VERSION } from '../character/model'

/**
 * Per-version migration steps. Each entry upgrades a character object FROM that
 * version to the next (e.g. key `1` turns a v1 object into a v2 one). Most schema
 * changes have been additive — new fields are optional or carry Zod defaults. Add a
 * step here whenever a SCHEMA_VERSION bump needs existing saves filled in or reshaped.
 */
const MIGRATIONS: Record<number, (c: Record<string, unknown>) => Record<string, unknown>> = {
  // v5 → v6: spell entries record what granted them. Feat picks (freeUseKey "feat:<slug>:…") and
  // Strixhaven picks can be told apart; a feat's cantrips and the High Elf cantrip can't, so
  // only new picks are tagged for those.
  5: c => ({
    ...c,
    spells: ((c.spells as Record<string, unknown>[] | undefined) ?? []).map(s => {
      if (s.grantedBy) return s
      const key = typeof s.freeUseKey === 'string' ? s.freeUseKey : ''
      if (key.startsWith('feat:')) return { ...s, grantedBy: `feat:${key.split(':')[1]}` }
      if (s.classSlug === 'strixhaven') return { ...s, grantedBy: 'strixhaven' }
      return s
    }),
  }),
  // v6 → v7: a Strixhaven student's college picks become the Strixhaven Initiate feat the background
  // now gives, so the Features tab doesn't offer it again: the feat and its college are recorded, the
  // picks re-tagged, and the 1st-level spell's free cast moves to the feat's key.
  6: c => {
    const spells = (c.spells as Record<string, unknown>[] | undefined) ?? []
    const chosen = (c.featuresChosen as { key: string; value: unknown }[] | undefined) ?? []
    const college = String(c.backgroundSlug ?? '').match(/^(lorehold|prismari|quandrix|silverquill|witherbloom)-student$/)?.[1]
    if (!college || !spells.some(s => s.grantedBy === 'strixhaven') || chosen.some(f => f.key === 'feat-background')) return c
    const uses = { ...((c.freeSpellUses as Record<string, number> | undefined) ?? {}) }
    return {
      ...c,
      featuresChosen: [...chosen, { key: 'feat-background', value: 'strixhaven-initiate' }, { key: 'featchoice-strixhaven-initiate', value: college }],
      spells: spells.map(s => {
        if (s.grantedBy !== 'strixhaven') return s
        const old = typeof s.freeUseKey === 'string' ? s.freeUseKey : undefined
        const freeUseKey = old && `feat:strixhaven-initiate:${s.spellSlug}`
        if (old && freeUseKey && uses[old] !== undefined) { uses[freeUseKey] = uses[old]; delete uses[old] }
        return { ...s, grantedBy: 'feat:strixhaven-initiate', ...(freeUseKey ? { freeUseKey } : {}) }
      }),
      freeSpellUses: uses,
    }
  },
}

/** A character saved by a newer version of the app. Reading it here would drop what this version
 *  doesn't know about, and its next save would write it back without them, so it isn't read. */
export class NewerSaveError extends Error {
  constructor(public version: number) {
    super(`saved by a newer version of Quills & Scrolls (save format ${version}; this copy reads up to ${SCHEMA_VERSION}). Open it in the newer copy.`)
  }
}

/**
 * Upgrade a raw stored character to the current schema and validate it.
 * Throws if the result can't be parsed — callers decide whether to skip or surface.
 * Used by the disk load path (charApi) and file import (ioFile).
 */
export function migrate(raw: unknown): Character {
  let obj = { ...(raw as Record<string, unknown>) }
  let version = typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 0
  if (version > SCHEMA_VERSION) throw new NewerSaveError(version)
  while (version < SCHEMA_VERSION) {
    const step = MIGRATIONS[version]
    if (step) obj = step(obj)
    version++
  }
  obj.schemaVersion = SCHEMA_VERSION
  return repair(CharacterSchema.parse(obj))
}

/** Undo damage that earlier versions of the app could leave in a save. */
function repair(c: Character): Character {
  // A choice saved more than once under the same key (level-up used to append a new copy of
  // lists like infusions and maneuvers each time): the most recent copy is the real one.
  const lastIndex = new Map(c.featuresChosen.map((f, i) => [f.key, i]))
  const featuresChosen = c.featuresChosen.filter((f, i) => lastIndex.get(f.key) === i)
  // A class entry with no class (level-up could be applied with nothing selected)
  const classes = c.classes.filter(cc => cc.classSlug)
  const classesOk = classes.length > 0 && classes.length !== c.classes.length
  if (featuresChosen.length === c.featuresChosen.length && !classesOk) return c
  return { ...c, featuresChosen, ...(classesOk ? { classes } : {}) }
}

export interface HomebrewStore {
  items: unknown[]
  spells: unknown[]
  feats: unknown[]
  races: unknown[]
  classes: unknown[]
  backgrounds: unknown[]
}
