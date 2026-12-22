import express, { type ErrorRequestHandler } from 'express'
import cors from 'cors'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
// Two ways to run: `npm run dev` (Vite serves the app on 5173 with live reload; this server is only
// the API, on 5174) and `npm start` (this server serves the built app from dist/ and the API, on 5173)
const SERVE_APP = process.argv.includes('--serve')
// QS_DATA_DIR / QS_API_PORT let a second copy run against a throwaway folder (tests, trying things)
const DATA_DIR = process.env.QS_DATA_DIR ? path.resolve(process.env.QS_DATA_DIR) : __dirname
const CATEGORIES = ['spells', 'items', 'feats', 'races', 'classes', 'backgrounds'] as const
type HBCategory = typeof CATEGORIES[number]

// Ids and homebrew slugs become file names, so anything else (a "../", an empty name) is refused:
// with phone access on, other devices on the Wi-Fi can reach these routes too
const isId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(id)
const isSlug = (slug: unknown): slug is string => typeof slug === 'string' && /^[A-Za-z0-9-]{1,120}$/.test(slug)
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** "<name>_<first 8 characters of the id>.json". The name part is kept short: a paragraph pasted
 *  into the name box would otherwise make a file name too long to write. */
function charFilename(char: { name?: unknown; id: string }): string {
  return `${String(char.name ?? '').replace(/[^a-z0-9]/gi, '_').slice(0, 60)}_${char.id.slice(0, 8)}.json`
}

/** The short id in a character file's name: "Bob_1a2b3c4d.json", and in the copies a sync service
 *  or the Finder makes beside it ("Bob_1a2b3c4d 2.json", "Bob_1a2b3c4d (1).json") */
const shortIdOf = (file: string) => file.match(/_([A-Za-z0-9-]{8})(?:[ (-][^_]*)?\.json$/)?.[1]
const nameFromFile = (file: string) => file.replace(/_[A-Za-z0-9-]{8}(?:[ (-][^_]*)?\.json$/, '').replace(/_+/g, ' ').trim() || undefined

/** A JSON file's contents, or null when it can't be read (cut short by a crash, or not JSON) */
function readJson(file: string): unknown {
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')) } catch { return null }
}

/** Writes a file whole or not at all: the data goes to a temporary file, which then takes the old
 *  one's place in one step, so a crash or a flat battery mid-save leaves the old file as it was */
function writeFileSafely(file: string, data: string) {
  const tmp = `${file}.${process.pid}.tmp`
  try {
    const fd = fs.openSync(tmp, 'w')
    try { fs.writeFileSync(fd, data); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    renameRetrying(tmp, file)
  } catch (err) {
    fs.rmSync(tmp, { force: true })
    throw err
  }
}

/** Windows can refuse a rename for a moment while a virus scanner or OneDrive has the file open */
function renameRetrying(from: string, to: string) {
  for (let attempt = 1; ; attempt++) {
    try { fs.renameSync(from, to); return } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (attempt >= 6 || !(code === 'EPERM' || code === 'EACCES' || code === 'EBUSY')) throw err
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 * attempt)
    }
  }
}

/** Temporary files a crash left behind mid-write (the file they were for is as it was) */
function removeLeftovers(dir: string) {
  if (!fs.existsSync(dir)) return
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.tmp')) fs.rmSync(path.join(dir, f), { force: true })
}

/** This computer's addresses on the local network (what a phone would type) */
function lanAddresses(): string[] {
  return Object.values(os.networkInterfaces()).flat()
    .filter((a): a is os.NetworkInterfaceInfo => !!a && !a.internal && (String(a.family) === 'IPv4' || String(a.family) === '4'))
    .map(a => a.address)
    .filter(a => !a.startsWith('169.254.'))
}

function readLocalSettings(dataDir: string): { lan?: boolean } {
  try { return JSON.parse(fs.readFileSync(path.join(dataDir, '.local-settings.json'), 'utf8')) } catch { return {} }
}

/** The API (and with `serveApp` the built app) over the characters and homebrew in `dataDir` */
export function createApp(dataDir: string, { serveApp = false } = {}) {
  const CHARS_DIR = path.join(dataDir, 'characters')
  const HOMEBREW_DIR = path.join(dataDir, 'homebrew')
  const HISTORY_DIR = path.join(CHARS_DIR, '.history')
  const LOCAL_SETTINGS = path.join(dataDir, '.local-settings.json')

  fs.mkdirSync(CHARS_DIR, { recursive: true })
  for (const cat of CATEGORIES) fs.mkdirSync(path.join(HOMEBREW_DIR, cat), { recursive: true })
  removeLeftovers(dataDir)
  removeLeftovers(CHARS_DIR)
  if (fs.existsSync(HISTORY_DIR)) for (const id of fs.readdirSync(HISTORY_DIR)) removeLeftovers(path.join(HISTORY_DIR, id))
  for (const cat of CATEGORIES) removeLeftovers(path.join(HOMEBREW_DIR, cat))

  const app = express()
  app.use(cors({ origin: [/^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/] }))
  app.use(express.json({ limit: '4mb' }))

  // ── Character files ────────────────────────────────────────────────────────

  interface CharFile { file: string; data: Record<string, unknown> | null; mtime: number }
  const readCharFile = (file: string): CharFile => {
    const full = path.join(CHARS_DIR, file)
    const data = readJson(full)
    return { file, data: isRecord(data) ? data : null, mtime: fs.statSync(full).mtimeMs }
  }
  const jsonFiles = () => fs.readdirSync(CHARS_DIR, { withFileTypes: true }).filter(d => d.isFile() && d.name.endsWith('.json')).map(d => d.name)
  const isMainName = (file: string, id: string) => file.endsWith(`_${id.slice(0, 8)}.json`)

  /** The file a character is kept in, and any copies of it. A copy holds the same id under another
   *  name (a sync service's "Bob_1a2b3c4d 2.json", or a rename that couldn't remove the old file).
   *  The file named "<name>_<id8>.json" is the character (the newest, if there are two); without
   *  one, the newest copy is. Only files that can be read count. */
  function filesOf(id: string, all?: CharFile[]): { main?: CharFile; copies: CharFile[] } {
    if (!isId(id)) return { copies: [] }
    const files = all ?? jsonFiles().filter(f => f.includes(`_${id.slice(0, 8)}`)).map(readCharFile)
    const mine = files.filter(f => f.data?.id === id).sort((a, b) => b.mtime - a.mtime)
    const main = mine.find(f => isMainName(f.file, id)) ?? mine[0]
    return { main, copies: mine.filter(f => f !== main) }
  }

  /** Whether any file is this character's, readable or not (a damaged file isn't "deleted") */
  const hasFile = (id: string) => !!filesOf(id).main || jsonFiles().some(f => isMainName(f, id))

  // ── Character history ────────────────────────────────────────────────────
  // Snapshots live in characters/.history/<id>/<stamp>.json: one automatically when a save comes in
  // more than 30 minutes after the last snapshot (so every sitting has a starting point to go back
  // to), one on request (Level Up takes one first), and the version being replaced whenever a
  // snapshot is restored. The newest 40 are kept. Deleting a character takes a "Deleted" snapshot
  // first and keeps the history, so the Vault's Recently deleted can bring it back.
  const SNAPSHOT_GAP_MS = 30 * 60 * 1000
  const MAX_SNAPSHOTS = 40

  const historyDir = (id: string) => {
    if (!isId(id)) throw new Error(`not a character id: ${id}`)
    return path.join(HISTORY_DIR, id)
  }
  const snapshotFiles = (id: string) => {
    if (!isId(id)) return []
    const dir = historyDir(id)
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().reverse() : []
  }
  const trimHistory = (id: string) => {
    for (const old of snapshotFiles(id).slice(MAX_SNAPSHOTS)) fs.rmSync(path.join(historyDir(id), old), { force: true })
  }

  /** Keeps a character file's contents in its history (the main file unless another is given) */
  function takeSnapshot(id: string, label: string, from = filesOf(id).main): boolean {
    if (!from?.data) return false
    const dir = historyDir(id)
    fs.mkdirSync(dir, { recursive: true })
    // Named by the time, a millisecond later when two are taken at once
    let t = Date.now()
    const stampAt = (ms: number) => new Date(ms).toISOString().replace(/[:.]/g, '-')
    while (fs.existsSync(path.join(dir, `${stampAt(t)}.json`))) t++
    const savedAt = new Date(t).toISOString()
    writeFileSafely(path.join(dir, `${stampAt(t)}.json`), JSON.stringify({ label: label.slice(0, 80), savedAt, character: from.data }))
    trimHistory(id)
    return true
  }

  function lastSnapshotAge(id: string): number {
    const newest = snapshotFiles(id)[0]
    return newest ? Date.now() - fs.statSync(path.join(historyDir(id), newest)).mtimeMs : Infinity
  }

  /** A history's newest snapshot, as the Vault shows it */
  function newestSnapshot(id: string) {
    const newest = snapshotFiles(id)[0]
    if (!newest) return undefined
    const snap = readJson(path.join(historyDir(id), newest))
    if (!isRecord(snap)) return undefined
    const c = isRecord(snap.character) ? snap.character : {}
    return {
      stamp: newest.replace(/\.json$/, ''), label: snap.label as string, savedAt: snap.savedAt as string, name: c.name as string | undefined,
      level: (Array.isArray(c.classes) ? c.classes : []).reduce((n: number, cc: { level?: number }) => n + (cc.level ?? 0), 0),
    }
  }

  // ── Characters ─────────────────────────────────────────────────────────────

  // Every character, and what kept a file from being one: a file that can't be read (cut short by a
  // crash; its history may still hold the character) and copies of a character beside its file
  app.get('/api/characters', (_req, res) => {
    const all = jsonFiles().map(readCharFile)
    const characters: unknown[] = []
    const problems: object[] = []
    const seen = new Set<string>()
    for (const f of all) {
      if (!f.data) {
        const short = shortIdOf(f.file)
        const ids = short && fs.existsSync(HISTORY_DIR) ? fs.readdirSync(HISTORY_DIR).filter(d => isId(d) && d.startsWith(short)) : []
        const id = ids.length === 1 ? ids[0] : undefined
        problems.push({ kind: 'unreadable', file: f.file, id, name: (id && newestSnapshot(id)?.name) || nameFromFile(f.file), lastVersion: id ? newestSnapshot(id) : undefined })
        continue
      }
      const id = f.data.id
      if (!isId(id)) { characters.push(f.data); continue }   // the app gives it a usable id when saved
      if (seen.has(id)) continue
      seen.add(id)
      const { main, copies } = filesOf(id, all)
      characters.push(main!.data)
      for (const c of copies) problems.push({ kind: 'copy', file: c.file, id, name: c.data!.name, mainFile: main!.file })
    }
    res.json({ characters, problems })
  })

  // The raw files that aren't characters in the list above (damaged ones, copies), for the backup zip
  app.get('/api/not-loaded', (_req, res) => {
    const all = jsonFiles().map(readCharFile)
    const shown = new Set(all.flatMap(f => isId(f.data?.id) ? [filesOf(f.data.id as string, all).main!.file] : f.data ? [f.file] : []))
    res.json(all.filter(f => !shown.has(f.file)).map(f => ({ file: f.file, text: fs.readFileSync(path.join(CHARS_DIR, f.file), 'utf-8') })))
  })

  // Every route with an :id refuses one that isn't a character id
  app.param('id', (_req, res, next, id) => {
    if (isId(id)) next(); else res.status(400).json({ error: 'not a character id' })
  })

  app.get('/api/characters/:id/history', (req, res) => {
    const dir = historyDir(req.params.id)
    res.json(snapshotFiles(req.params.id).flatMap(f => {
      const snap = readJson(path.join(dir, f))
      if (!isRecord(snap)) return []
      const c = isRecord(snap.character) ? snap.character : {}
      return [{
        stamp: f.replace(/\.json$/, ''), label: snap.label, savedAt: snap.savedAt, name: c.name,
        level: (Array.isArray(c.classes) ? c.classes : []).reduce((n: number, cc: { level?: number }) => n + (cc.level ?? 0), 0),
        hp: isRecord(c.hp) ? c.hp.current : undefined,
      }]
    }))
  })

  app.get('/api/characters/:id/history/:stamp', (req, res) => {
    const file = path.join(historyDir(req.params.id), `${req.params.stamp.replace(/[^a-zA-Z0-9-]/g, '')}.json`)
    if (!fs.existsSync(file)) { res.status(404).json({ error: 'no such snapshot' }); return }
    res.json(JSON.parse(fs.readFileSync(file, 'utf-8')))
  })

  // Restoring a backup: add a snapshot only if there isn't one by that name already (never overwrites)
  app.put('/api/characters/:id/history/:stamp', (req, res) => {
    const stamp = req.params.stamp.replace(/[^a-zA-Z0-9-]/g, '')
    const dir = historyDir(req.params.id)
    const file = path.join(dir, `${stamp}.json`)
    if (!stamp || !req.body?.character) { res.status(400).json({ error: 'not a snapshot' }); return }
    if (fs.existsSync(file)) { res.json({ added: false }); return }
    fs.mkdirSync(dir, { recursive: true })
    writeFileSafely(file, JSON.stringify(req.body))
    trimHistory(req.params.id)
    res.json({ added: fs.existsSync(file) })   // an old one may fall outside the newest 40 straight away
  })

  app.post('/api/characters/:id/history', (req, res) => {
    const ok = takeSnapshot(req.params.id, String(req.body?.label ?? 'Saved by hand'))
    res.json({ ok })
  })

  // A copy of a character beside its file goes into the character's History, then away (the Vault's
  // "Move to History"): nothing in it is lost, and the character stops having two files
  app.post('/api/characters/:id/copies', (req, res) => {
    const copy = filesOf(req.params.id).copies.find(c => c.file === req.body?.file)
    if (!copy) { res.status(404).json({ error: 'no such copy' }); return }
    takeSnapshot(req.params.id, `Extra copy (${copy.file})`, copy)
    fs.rmSync(path.join(CHARS_DIR, copy.file), { force: true })
    res.json({ ok: true })
  })

  app.put('/api/characters/:id', (req, res) => {
    const char = req.body
    const id = req.params.id
    if (!isRecord(char) || char.id !== id) { res.status(400).json({ error: 'missing or mismatched id' }); return }
    const { main, copies } = filesOf(id)
    // The page says which version its changes were made to. If the file has changed since (another
    // device or tab saved it), nothing is written: the page gets the file's version to choose from.
    const base = req.get('X-QS-Base')
    if (base && main && main.data!.updatedAt !== base) {
      res.status(409).json({ error: 'changed elsewhere', character: main.data })
      return
    }
    // The first save of a new sitting keeps the version it replaces
    if (main && lastSnapshotAge(id) > SNAPSHOT_GAP_MS) takeSnapshot(id, 'Start of a session', main)

    const filename = charFilename(char as { name?: unknown; id: string })
    const target = path.join(CHARS_DIR, filename)
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()   // Mac and Windows ignore case
    // A file of this character that can't be read is put aside rather than written over or left
    // to show as damaged (bringing back a version from History lands here)
    for (const f of jsonFiles()) {
      if (isMainName(f, id) && readJson(path.join(CHARS_DIR, f)) === null) {
        fs.renameSync(path.join(CHARS_DIR, f), path.join(CHARS_DIR, `${f}.damaged-${Date.now()}`))
      }
    }
    // A copy the new name would write over goes to History first
    const overwritten = copies.find(c => same(c.file, filename))
    if (overwritten) takeSnapshot(id, `Extra copy (${overwritten.file})`, overwritten)
    // A change only in capitals: the old and new names are one file on Mac and Windows, so rename it
    if (main && main.file !== filename && same(main.file, filename)) fs.renameSync(path.join(CHARS_DIR, main.file), target)
    writeFileSafely(target, JSON.stringify(char, null, 2))
    // A new name: the old file goes only once the new one is safely written
    if (main && !same(main.file, filename)) fs.rmSync(path.join(CHARS_DIR, main.file), { force: true })
    res.json({ ok: true, filename })
  })

  app.delete('/api/characters/:id', (req, res) => {
    const { main, copies } = filesOf(req.params.id)
    // Copies go into History too (or the newest would show up as the character again), before the
    // "Deleted" snapshot, which stays the newest: Recently deleted brings that one back
    for (const c of copies) {
      takeSnapshot(req.params.id, `Extra copy (${c.file})`, c)
      fs.rmSync(path.join(CHARS_DIR, c.file), { force: true })
    }
    if (main) {
      takeSnapshot(req.params.id, 'Deleted', main)
      fs.rmSync(path.join(CHARS_DIR, main.file), { force: true })
    }
    res.json({ ok: true })
  })

  // Every snapshot of every character (deleted ones too), for the backup zip: { id: { file: snapshot } }
  app.get('/api/history', (_req, res) => {
    const ids = fs.existsSync(HISTORY_DIR) ? fs.readdirSync(HISTORY_DIR).filter(isId) : []
    res.json(Object.fromEntries(ids.map(id => [id, Object.fromEntries(snapshotFiles(id).flatMap(f => {
      const snap = readJson(path.join(historyDir(id), f))
      return snap === null ? [] : [[f, snap]]
    }))])))
  })

  // Recently deleted: characters with history but no file, newest snapshot first
  app.get('/api/deleted', (_req, res) => {
    const ids = fs.existsSync(HISTORY_DIR) ? fs.readdirSync(HISTORY_DIR).filter(id => isId(id) && !hasFile(id)) : []
    const deleted = ids.flatMap(id => {
      const newest = newestSnapshot(id)
      return newest ? [{ id, ...newest }] : []
    })
    res.json(deleted.sort((a, b) => b.savedAt.localeCompare(a.savedAt)))
  })

  // Delete forever: only for a character that's really gone (its history is all that's left)
  app.delete('/api/deleted/:id', (req, res) => {
    if (hasFile(req.params.id)) { res.status(409).json({ error: 'character still exists' }); return }
    fs.rmSync(historyDir(req.params.id), { recursive: true, force: true })
    res.json({ ok: true })
  })

  // ── Homebrew ───────────────────────────────────────────────────────────────

  function readCategory(cat: HBCategory): unknown[] {
    const dir = path.join(HOMEBREW_DIR, cat)
    return fs.readdirSync(dir).filter(f => f.endsWith('.json')).flatMap(f => {
      const entry = readJson(path.join(dir, f))
      if (entry === null) { console.warn(`Could not parse homebrew/${cat}/${f}`); return [] }
      return [entry]
    })
  }

  // GET all homebrew merged into one store object
  app.get('/api/homebrew', (_req, res) => {
    res.json(Object.fromEntries(CATEGORIES.map(cat => [cat, readCategory(cat)])))
  })

  // PUT a single entry — homebrew/spells/locate-wikidot.json
  app.put('/api/homebrew/:category/:slug', (req, res) => {
    const { category, slug } = req.params
    if (!CATEGORIES.includes(category as HBCategory) || !isSlug(slug)) {
      res.status(400).json({ error: 'unknown category or bad id' }); return
    }
    writeFileSafely(path.join(HOMEBREW_DIR, category, `${slug}.json`), JSON.stringify(req.body, null, 2))
    res.json({ ok: true, file: `homebrew/${category}/${slug}.json` })
  })

  // DELETE a single entry
  app.delete('/api/homebrew/:category/:slug', (req, res) => {
    const { category, slug } = req.params
    if (!CATEGORIES.includes(category as HBCategory) || !isSlug(slug)) {
      res.status(400).json({ error: 'unknown category or bad id' }); return
    }
    fs.rmSync(path.join(HOMEBREW_DIR, category, `${slug}.json`), { force: true })
    res.json({ ok: true })
  })

  // ── Phones and tablets on your Wi-Fi ───────────────────────────────────────
  // Off unless switched on in Settings. The choice is kept in .local-settings.json and read when the
  // app starts (so it takes a restart): `npm start` then listens on the network, and with `npm run
  // dev` vite.config.ts lets Vite do so, with this server staying local behind its /api proxy.

  // `running`: whether the app was started with network access (it reads the setting once, at start)
  const lanAtStart = !!readLocalSettings(dataDir).lan

  app.get('/api/settings/network', (_req, res) => {
    res.json({ lan: !!readLocalSettings(dataDir).lan, running: lanAtStart, addresses: lanAddresses() })
  })

  app.put('/api/settings/network', (req, res) => {
    const next = { ...readLocalSettings(dataDir), lan: !!req.body?.lan }
    writeFileSafely(LOCAL_SETTINGS, JSON.stringify(next, null, 2))
    res.json({ lan: next.lan, running: lanAtStart, addresses: lanAddresses() })
  })

  // ── The built app (npm start) ──────────────────────────────────────────────

  if (serveApp) {
    const DIST = path.join(__dirname, 'dist')
    // Files with a hash in their name never change, so browsers may keep them; everything else is
    // checked each time, so an update shows up straight away
    app.use(express.static(DIST, {
      index: false,
      setHeaders: (res, file) => res.setHeader('Cache-Control',
        file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache'),
    }))
    // Every page of the app (/c/…, /party, …) is index.html; unknown /api paths stay 404
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache')
      res.sendFile(path.join(DIST, 'index.html'))
    })
  }

  // Anything that goes wrong is answered in a line the page can show (a full disk: ENOSPC), never
  // with Express's page of stack trace, which other devices on the Wi-Fi would see too
  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = typeof err?.status === 'number' ? err.status : 500
    if (status >= 500) console.error(err)
    res.status(status).json({ error: status === 413 ? 'too large' : status < 500 ? 'bad request' : 'could not save', code: err?.code })
  }
  app.use(onError)

  return { app, lanAtStart, charsDir: CHARS_DIR, homebrewDir: HOMEBREW_DIR }
}

// Imported by the tests, the server isn't started
if (!process.env.VITEST) {
  const { app, lanAtStart, charsDir, homebrewDir } = createApp(DATA_DIR, { serveApp: SERVE_APP })
  const PORT = Number(process.env.QS_API_PORT) || (SERVE_APP ? 5173 : 5174)
  // Only the built app is ever reachable from other devices (with phone access on); in development
  // Vite does that part and this server stays on this computer
  const HOST = SERVE_APP && lanAtStart ? '0.0.0.0' : '127.0.0.1'
  app.listen(PORT, HOST, () => {
    console.log(SERVE_APP ? `Quills & Scrolls → http://localhost:${PORT}` : `Character server → http://localhost:${PORT}`)
    if (SERVE_APP && lanAtStart) console.log(`Phones and tablets: ${lanAddresses().map(a => `http://${a}:${PORT}`).join(', ')}`)
    console.log(`Characters  → ${charsDir}`)
    console.log(`Homebrew    → ${homebrewDir}/`)
  })
}
