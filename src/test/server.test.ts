// The real server (server.ts) against a throwaway folder: what it does to the files on disk when
// characters are saved, renamed, changed in two places at once, damaged, copied and deleted.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp } from '../../server'

let dir: string
let server: Server
let url: string

async function start() {
  const { app } = createApp(dir)
  server = await new Promise<Server>(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)) })
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}
const stop = () => new Promise(resolve => server.close(resolve))

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qs-server-'))
  await start()
})
afterEach(async () => {
  await stop()
  fs.rmSync(dir, { recursive: true, force: true })
})

const id = '1a2b3c4d-0000-4000-8000-000000000001'
const T0 = '2026-12-01T10:00:00.000Z', T1 = '2026-12-01T11:00:00.000Z', T2 = '2026-12-01T12:00:00.000Z'
const char = (over: Record<string, unknown> = {}) => ({ id, name: 'Bob', updatedAt: T0, ...over })
const charsDir = () => path.join(dir, 'characters')
const files = () => fs.readdirSync(charsDir()).filter(f => !f.startsWith('.')).sort()
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(charsDir(), file), 'utf8'))
const put = (c: Record<string, unknown>, headers: Record<string, string> = {}) => fetch(`${url}/api/characters/${c.id}`, {
  method: 'PUT', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(c),
})
const get = async (p: string) => (await fetch(`${url}${p}`)).json()
const post = (p: string, body: unknown) => fetch(`${url}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const history = (): { label: string }[] => get(`/api/characters/${id}/history`) as never

describe('saving a character', () => {
  it('writes the whole file and leaves no temporary file behind', async () => {
    expect((await put(char())).status).toBe(200)
    expect(files()).toEqual(['Bob_1a2b3c4d.json'])
    expect(read('Bob_1a2b3c4d.json')).toEqual(char())
    expect((await get('/api/characters')).characters).toEqual([char()])
  })

  it('renames by writing the new file before removing the old one', async () => {
    await put(char())
    await put(char({ name: 'Robert', updatedAt: T1 }))
    expect(files()).toEqual(['Robert_1a2b3c4d.json'])
    expect(read('Robert_1a2b3c4d.json').name).toBe('Robert')
  })

  it('keeps the old file when the new one can’t be written', async () => {
    await put(char())
    // Something in the way of the new name (here a folder): the write fails
    fs.mkdirSync(path.join(charsDir(), 'Robert_1a2b3c4d.json'))
    const res = await put(char({ name: 'Robert', updatedAt: T1 }))
    expect(res.status).toBe(500)
    expect(await res.json()).toMatchObject({ error: 'could not save' })   // a line, not a stack trace
    expect(read('Bob_1a2b3c4d.json').name).toBe('Bob')
    expect(files().some(f => f.endsWith('.tmp'))).toBe(false)
  })

  it('cuts a very long name short rather than failing to write it', async () => {
    const res = await put(char({ name: 'A long paragraph pasted into the name box '.repeat(10) }))
    expect(res.status).toBe(200)
    const [file] = files()
    expect(file.length).toBeLessThan(80)
    expect(file.endsWith('_1a2b3c4d.json')).toBe(true)
  })

  it('a change only in capitals keeps the character (one file on Mac and Windows)', async () => {
    await put(char({ name: 'bob' }))
    await put(char({ name: 'BOB', updatedAt: T1 }))
    expect(files()).toEqual(['BOB_1a2b3c4d.json'])
    expect(read('BOB_1a2b3c4d.json').name).toBe('BOB')
  })
})

describe('two devices saving the same character', () => {
  it('refuses a save made to a version that has changed since, and sends the saved one', async () => {
    await put(char({ updatedAt: T1, hp: 30 }))
    // This device's changes were made to T0, but T1 has been saved since (by the other device)
    const res = await put(char({ updatedAt: T2, hp: 12 }), { 'X-QS-Base': T0 })
    expect(res.status).toBe(409)
    expect((await res.json()).character).toMatchObject({ updatedAt: T1, hp: 30 })
    expect(read('Bob_1a2b3c4d.json').hp).toBe(30)
    // Made to the saved version: written
    expect((await put(char({ updatedAt: T2, hp: 12 }), { 'X-QS-Base': T1 })).status).toBe(200)
    expect(read('Bob_1a2b3c4d.json').hp).toBe(12)
  })

  it('a save that says nothing about its version is written (a new character, a restore)', async () => {
    await put(char({ updatedAt: T1 }))
    expect((await put(char({ updatedAt: T0 }))).status).toBe(200)
  })
})

describe('a damaged character file', () => {
  it('is reported with the version History can bring back, and bringing it back keeps the damaged file aside', async () => {
    await put(char({ level: 3 }))
    expect(await (await post(`/api/characters/${id}/history`, { label: 'Before level 4' })).json()).toEqual({ ok: true })
    // The computer switched off mid-save (before saves were written whole)
    fs.writeFileSync(path.join(charsDir(), 'Bob_1a2b3c4d.json'), '{"id":"1a2b3c4d-0000-4000-8000-000000000001","name":"Bo')
    const { characters, problems } = await get('/api/characters')
    expect(characters).toEqual([])
    expect(problems).toEqual([expect.objectContaining({ kind: 'unreadable', file: 'Bob_1a2b3c4d.json', id, name: 'Bob', lastVersion: expect.objectContaining({ label: 'Before level 4' }) })])
    // Not "deleted": it still has a file
    expect(await get('/api/deleted')).toEqual([])
    // Taking a snapshot of it doesn't fail the request
    expect(await (await post(`/api/characters/${id}/history`, { label: 'x' })).json()).toEqual({ ok: false })
    // Bringing back the last version
    const snap = await get(`/api/characters/${id}/history/${problems[0].lastVersion.stamp}`)
    expect((await put(snap.character)).status).toBe(200)
    expect((await get('/api/characters')).characters).toEqual([char({ level: 3 })])
    expect(files()).toEqual(['Bob_1a2b3c4d.json', expect.stringMatching(/^Bob_1a2b3c4d\.json\.damaged-\d+$/)])
    // And it saves as usual from then on
    expect((await put(char({ level: 3, updatedAt: T1 }))).status).toBe(200)
  })

  it('goes into the backup as it is', async () => {
    fs.writeFileSync(path.join(charsDir(), 'Bob_1a2b3c4d.json'), '{"id":')
    expect(await get('/api/not-loaded')).toEqual([{ file: 'Bob_1a2b3c4d.json', text: '{"id":' }])
  })
})

describe('a second file of a character (iCloud, OneDrive, a Finder duplicate)', () => {
  const copyFile = 'Bob_1a2b3c4d 2.json'
  const writeCopy = () => fs.writeFileSync(path.join(charsDir(), copyFile), JSON.stringify(char({ hp: 5 })))

  it('is reported beside the character, not listed as another one', async () => {
    await put(char({ updatedAt: T1, hp: 20 }))
    writeCopy()
    const { characters, problems } = await get('/api/characters')
    expect(characters).toEqual([char({ updatedAt: T1, hp: 20 })])
    expect(problems).toEqual([{ kind: 'copy', file: copyFile, id, name: 'Bob', mainFile: 'Bob_1a2b3c4d.json' }])
    expect((await get('/api/not-loaded')).map((f: { file: string }) => f.file)).toEqual([copyFile])
  })

  it('can be moved into the character’s History', async () => {
    await put(char({ updatedAt: T1 }))
    writeCopy()
    expect((await post(`/api/characters/${id}/copies`, { file: copyFile })).status).toBe(200)
    expect(files()).toEqual(['Bob_1a2b3c4d.json'])
    expect((await history())[0].label).toBe(`Extra copy (${copyFile})`)
    // Only a copy of this character, by its exact name
    expect((await post(`/api/characters/${id}/copies`, { file: '../Bob_1a2b3c4d.json' })).status).toBe(404)
  })

  it('goes too when the character is deleted (into History), so it can’t come back as the character', async () => {
    await put(char({ updatedAt: T1 }))
    writeCopy()
    await fetch(`${url}/api/characters/${id}`, { method: 'DELETE' })
    expect(files()).toEqual([])
    expect((await get('/api/characters')).characters).toEqual([])
    const [deleted] = await get('/api/deleted')
    expect(deleted).toMatchObject({ id, label: 'Deleted' })   // the newest: Restore brings back the character, not the copy
    expect((await history()).map(h => h.label)).toEqual(['Deleted', `Extra copy (${copyFile})`])
  })
})

describe('the server', () => {
  it('clears temporary files a crash left behind when it starts', async () => {
    await put(char())
    fs.writeFileSync(path.join(charsDir(), 'Bob_1a2b3c4d.json.4242.tmp'), '{"half":')
    await stop()
    await start()
    expect(files()).toEqual(['Bob_1a2b3c4d.json'])
  })

  it('answers a request it can’t read with a line, not a stack trace', async () => {
    const res = await fetch(`${url}/api/characters/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{not json' })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'bad request' })
  })

  it('refuses ids and copy names that aren’t a character’s', async () => {
    expect((await fetch(`${url}/api/characters/..%2F..%2Fetc`, { method: 'DELETE' })).status).toBe(400)
    expect((await put({ id: 'short', name: 'x' })).status).toBe(400)
  })
})
