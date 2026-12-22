import type { Character } from '../character/model'

// Changes the sheet couldn't save (the app had stopped, or the page closed before the save went
// out) are kept in this browser until a save gets through. The sheet looks here when it opens a
// character: see `recoverUnsaved` in useSheetModel.

const key = (id: string) => `qs:unsaved:${id}`

/** A character's unsaved changes: the character as it was, and the saved version (`updatedAt`)
 *  the changes were made to */
export interface Unsaved { base?: string; character: unknown }

export function keepUnsaved(char: Character, base: string | undefined): void {
  try { localStorage.setItem(key(char.id), JSON.stringify({ base, character: char })) } catch { /* storage full or unavailable */ }
}

export function readUnsaved(id: string): Unsaved | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(id)) ?? 'null')
    return v && typeof v === 'object' && 'character' in v ? v as Unsaved : null
  } catch { return null }
}

export function forgetUnsaved(id: string): void {
  try { localStorage.removeItem(key(id)) } catch { /* unavailable */ }
}

/** A save of the character as at `updatedAt` reached the app: kept changes from no later are done with */
export function savedUpTo(id: string, updatedAt: string): void {
  const kept = readUnsaved(id)
  const at = (kept?.character as { updatedAt?: unknown } | undefined)?.updatedAt
  if (kept && (typeof at !== 'string' || at <= updatedAt)) forgetUnsaved(id)
}
