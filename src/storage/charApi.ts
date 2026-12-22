import { Character } from '../character/model'
import { migrate, NewerSaveError, type HomebrewStore } from './localStore'

/** A request the server answered with an error (rather than not answering at all) */
export class ApiError extends Error {
  constructor(public path: string, public status: number, public body: Record<string, unknown> | undefined) {
    super(`API ${path} returned ${status}`)
  }
}

/** The app didn't answer at all: it was closed, or the computer slept */
export class AppUnreachable extends Error {
  constructor(public path: string) { super(`No answer from the app (${path})`) }
}

async function apiFetch(path: string, options?: RequestInit) {
  let res: Response
  try { res = await fetch(path, options) } catch { throw new AppUnreachable(path) }
  if (!res.ok) {
    const body = await res.json().catch(() => undefined)
    // The app's server always explains an error of its own; an empty one is something in between
    // with nothing behind it (Vite's proxy while the server is down, in development)
    if (res.status >= 500 && body === undefined) throw new AppUnreachable(path)
    throw new ApiError(path, res.status, body)
  }
  return res.json()
}

/** Why a request to the app failed, as the end of a sentence a player can act on:
 *  `Couldn’t delete ${name}: ${problemText(err)}`. `otherwise` is said for an error that didn't come
 *  from a request (a damaged file being read, say). */
export function problemText(err: unknown, otherwise?: string): string {
  if (err instanceof ApiError) {
    const code = typeof err.body?.code === 'string' ? err.body.code : undefined
    // A request the running app doesn't know: it's an older copy than this page (updated while it ran)
    if (err.status === 404 && !err.body?.error) return 'the app that’s running is older than this page. Restart it (close the Start window and double-click Start again), then try once more.'
    if (code === 'ENOSPC') return 'the computer’s disk is full. Make some room, then try once more.'
    if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') return `the computer won’t let the app change its files (${code}). If the app’s folder is in iCloud Drive or OneDrive, wait for it to finish syncing; otherwise check that the folder isn’t locked or read-only. Then try once more.`
    if (code === 'EBUSY') return 'another program has the file open (often a sync app such as OneDrive). Try once more in a moment.'
    if (err.status === 413) return 'it’s larger than the app accepts.'
    if (err.status === 409) return 'it was changed on another device or tab meanwhile. Reload the page and try once more.'
    return `the app couldn’t do it (${code ?? `error ${err.status}`}). Try once more in a moment.`
  }
  if (err instanceof AppUnreachable) return 'the app isn’t answering. Start it again (double-click Start) and try once more.'
  if (otherwise) return otherwise
  return `something went wrong (${err instanceof Error ? err.message : String(err)}). Reload the page and try once more.`
}

/** problemText as a sentence of its own */
export const problemSentence = (err: unknown, otherwise?: string) => {
  const t = problemText(err, otherwise)
  return t[0].toUpperCase() + t.slice(1)
}

// ── Characters ───────────────────────────────────────────────────────────────

/** A character file that isn't in the list: its id and name as far as they could be read, and why */
export interface CharacterLoadFailure {
  /** Best-effort identity (may be missing if badly malformed). */
  id?: string
  name?: string
  /** Short, human-readable reason. */
  error: string
  /** `invalid`: the app can't read what's in it; `newer`: saved by a newer version of the app;
   *  `unreadable`: not a whole file (cut short by a crash); `copy`: a second file of a character */
  kind: 'invalid' | 'newer' | 'unreadable' | 'copy'
  /** The file's name in the characters folder (known for unreadable files and copies) */
  file?: string
  /** What the file holds, for the backup zip (invalid and newer ones) */
  raw?: unknown
  /** An unreadable character's newest snapshot in its History, which can bring it back */
  lastVersion?: { stamp: string; savedAt: string; label: string }
  /** A copy: the file the app uses for the character */
  mainFile?: string
}

export interface CharacterListResult {
  characters: Character[]
  failures: CharacterLoadFailure[]
}

/** Summarize a parse error into a short, display-friendly string. */
function describeLoadError(err: unknown): string {
  const issues = (err as { issues?: { path: (string | number)[]; message: string }[] })?.issues
  if (Array.isArray(issues) && issues.length) {
    const head = issues
      .slice(0, 3)
      .map(i => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ')
    return issues.length > 3 ? `${head}; +${issues.length - 3} more` : head
  }
  return err instanceof Error ? err.message : String(err)
}

interface FileProblem { kind: 'unreadable' | 'copy'; file: string; id?: string; name?: string; lastVersion?: CharacterLoadFailure['lastVersion']; mainFile?: string }

/**
 * Load every character file from disk. Files that fail to migrate/parse are not
 * silently dropped — they're returned in `failures` so the UI can tell the user
 * which characters are hidden and why. The underlying files are left untouched.
 * A save still on its way is waited for first, so a page opened straight after
 * another (the sheet, then Level Up) never loads the character from before it.
 */
export async function listCharactersFromDisk(): Promise<CharacterListResult> {
  await Promise.allSettled([...saving.values()])
  const reply: unknown[] | { characters: unknown[]; problems?: FileProblem[] } = await apiFetch('/api/characters')
  const raw = Array.isArray(reply) ? reply : reply.characters
  const characters: Character[] = []
  const failures: CharacterLoadFailure[] = []
  for (const r of raw) {
    try {
      characters.push(migrate(r))
    } catch (err) {
      const o = (r ?? {}) as Record<string, unknown>
      failures.push({
        id: typeof o.id === 'string' ? o.id : undefined,
        name: typeof o.name === 'string' ? o.name : undefined,
        error: describeLoadError(err),
        kind: err instanceof NewerSaveError ? 'newer' : 'invalid',
        raw: r,
      })
      console.warn('[storage] skipping unreadable character from disk:', err)
    }
  }
  for (const p of Array.isArray(reply) ? [] : reply.problems ?? []) {
    failures.push({
      ...p,
      error: p.kind === 'copy'
        ? `a second file of this character (${p.file}), made by a sync service such as iCloud or OneDrive or by copying it. The app uses ${p.mainFile}.`
        : `its file (${p.file}) isn’t whole: saving it was cut off, perhaps by the computer switching off.`,
    })
  }
  characters.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return { characters, failures }
}

/** The raw files the list leaves out (damaged ones, copies), for the backup zip */
export async function notLoadedFiles(): Promise<{ file: string; text: string }[]> {
  return apiFetch('/api/not-loaded')
}

/** Saving was refused because the character was changed elsewhere (another device or tab) after
 *  the version these changes were made to; `current` is the version that's saved now */
export class SaveConflict extends Error {
  constructor(public current: Character) { super('changed elsewhere') }
}

// Each character's saves go one after another, so a later one can never land first, and a load
// waits for them (listCharactersFromDisk)
const saving = new Map<string, Promise<void>>()

export interface SaveOptions {
  /** Send it even if the page is closing (browsers allow bodies under 64 KB). Sent straight away,
   *  not after a save still on its way, since a closing page can't wait. */
  keepalive?: boolean
  /** The `updatedAt` of the saved version these changes were made to (read when the save is sent,
   *  after the ones before it): the server refuses the save if its file has changed since. Without
   *  it the save is written whatever the file holds (a new character, a restore). */
  base?: string | (() => string | undefined)
}

export function saveCharacterToDisk(char: Character, opts: SaveOptions = {}): Promise<void> {
  const send = async () => {
    const body = JSON.stringify(char)
    const base = typeof opts.base === 'function' ? opts.base() : opts.base
    try {
      await apiFetch(`/api/characters/${char.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(base ? { 'X-QS-Base': base } : {}) },
        body,
        keepalive: !!opts.keepalive && new TextEncoder().encode(body).length < 60_000,
      })
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.body?.character) throw new SaveConflict(migrate(err.body.character))
      throw err
    }
  }
  const before = saving.get(char.id)
  const run = opts.keepalive || !before ? send() : before.catch(() => {}).then(send)
  saving.set(char.id, run)
  run.catch(() => {}).finally(() => { if (saving.get(char.id) === run) saving.delete(char.id) })
  return run
}

export async function deleteCharacterFromDisk(id: string): Promise<void> {
  await apiFetch(`/api/characters/${id}`, { method: 'DELETE' })
}

/** Puts a copy of a character (a second file beside its own) into its History and removes the file */
export async function moveCopyToHistory(id: string, file: string): Promise<void> {
  await apiFetch(`/api/characters/${id}/copies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file }),
  })
}

// ── Character history (snapshots kept by the server) ─────────────────────────

export interface Snapshot { stamp: string; label: string; savedAt: string; name?: string; level?: number; hp?: number }

export async function listHistory(id: string): Promise<Snapshot[]> {
  return apiFetch(`/api/characters/${id}/history`)
}

/** A snapshot's character, migrated like any load */
export async function loadSnapshot(id: string, stamp: string): Promise<Character> {
  const snap: { character: unknown } = await apiFetch(`/api/characters/${id}/history/${stamp}`)
  return migrate(snap.character)
}

/** Keep the character as it is now (Level Up does this first; restoring does it to what it replaces) */
export async function takeSnapshot(id: string, label: string): Promise<void> {
  await apiFetch(`/api/characters/${id}/history`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label }),
  })
}

/** Adds one snapshot from a backup unless one by that name exists; true if it was kept */
export async function importSnapshot(id: string, stamp: string, snapshot: unknown): Promise<boolean> {
  const r = await apiFetch(`/api/characters/${id}/history/${stamp}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(snapshot),
  })
  return !!r.added
}

/** Every snapshot of every character, raw, keyed by character id then file name (for the backup zip) */
export async function exportHistory(): Promise<Record<string, Record<string, unknown>>> {
  return apiFetch('/api/history')
}

// ── Recently deleted (characters whose history outlived them) ───────────────

export interface DeletedCharacter { id: string; stamp: string; label: string; savedAt: string; name?: string; level?: number }

export async function listDeleted(): Promise<DeletedCharacter[]> {
  return apiFetch('/api/deleted')
}

/** Brings a deleted character back as it was in its newest snapshot (taken just before deleting) */
export async function restoreDeleted(d: DeletedCharacter): Promise<void> {
  await saveCharacterToDisk(await loadSnapshot(d.id, d.stamp))
}

/** Removes a deleted character's history for good */
export async function forgetDeleted(id: string): Promise<void> {
  await apiFetch(`/api/deleted/${id}`, { method: 'DELETE' })
}

// ── Phones and tablets ───────────────────────────────────────────────────────

/** `lan`: the saved choice; `running`: whether the app was started with it on (it takes a restart) */
export interface NetworkSettings { lan: boolean; running: boolean; addresses: string[] }

export async function getNetworkSettings(): Promise<NetworkSettings> {
  return apiFetch('/api/settings/network')
}

/** Saved for the next start: the app only listens on the network after a restart */
export async function setNetworkAccess(lan: boolean): Promise<NetworkSettings> {
  return apiFetch('/api/settings/network', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lan }),
  })
}

// ── Homebrew ─────────────────────────────────────────────────────────────────

export type HomebrewCategory = 'spells' | 'items' | 'feats' | 'races' | 'classes' | 'backgrounds'

export const emptyHomebrew = (): HomebrewStore => ({ items: [], spells: [], feats: [], races: [], classes: [], backgrounds: [] })

/** Throws when it can't be read: an empty list in its place would let a restore or an import write
 *  over entries that are there */
export async function loadHomebrewFromDisk(): Promise<HomebrewStore> {
  const data = await apiFetch('/api/homebrew')
  return { ...emptyHomebrew(), ...data }
}

export async function saveHomebrewEntry(
  category: HomebrewCategory,
  entry: Record<string, unknown>
): Promise<void> {
  const slug = String(entry.slug || '').replace(/[^a-z0-9-]/gi, '-') || `entry-${Date.now()}`
  await apiFetch(`/api/homebrew/${category}/${slug}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry),
  })
}

export async function deleteHomebrewEntry(
  category: HomebrewCategory,
  slug: string
): Promise<void> {
  await apiFetch(`/api/homebrew/${category}/${slug}`, { method: 'DELETE' })
}

