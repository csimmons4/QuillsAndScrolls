import { afterEach, describe, it, expect, vi } from 'vitest'
import { ApiError, AppUnreachable, deleteCharacterFromDisk, loadHomebrewFromDisk, problemText } from './charApi'

const answer = (status: number, body?: unknown) => vi.stubGlobal('fetch', async () => ({
  ok: status < 400, status,
  json: async () => { if (body === undefined) throw new SyntaxError('not JSON'); return body },
}))
afterEach(() => { vi.unstubAllGlobals() })

describe('what a failed request says (problemText)', () => {
  it('no answer at all: start the app again', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch') })
    const err = await deleteCharacterFromDisk('1a2b3c4d-0000').catch(e => e)
    expect(err).toBeInstanceOf(AppUnreachable)
    expect(problemText(err)).toMatch(/isn’t answering\. Start it again/)
  })
  it('an empty 500 (Vite’s proxy with the API server down, in development) is no answer too', async () => {
    answer(500)
    expect(await deleteCharacterFromDisk('1a2b3c4d-0000').catch(e => e)).toBeInstanceOf(AppUnreachable)
  })
  it('the app’s own error replies say what happened, not “restart”', () => {
    const e = (status: number, body?: Record<string, unknown>) => problemText(new ApiError('/api/x', status, body))
    expect(e(500, { error: 'could not save', code: 'ENOSPC' })).toMatch(/disk is full/)
    expect(e(500, { error: 'could not save', code: 'EACCES' })).toMatch(/won’t let the app change its files \(EACCES\).*iCloud/)
    expect(e(500, { error: 'could not save', code: 'EBUSY' })).toMatch(/another program has the file open/)
    expect(e(413, { error: 'too large' })).toMatch(/larger than the app accepts/)
    expect(e(500, { error: 'could not save', code: 'EIO' })).toMatch(/couldn’t do it \(EIO\)/)
    for (const t of [e(500, { error: 'could not save', code: 'ENOSPC' }), e(404, { error: 'no such snapshot' })]) expect(t).not.toMatch(/Restart|isn’t answering/)
  })
  it('only a request the running app doesn’t know (Express’s bare 404) asks for a restart', () => {
    expect(problemText(new ApiError('/api/deleted', 404, undefined))).toMatch(/older than this page\. Restart it/)
  })
  it('anything else says what it was, or what the caller knows', () => {
    expect(problemText(new SyntaxError('Unexpected end of JSON'))).toMatch(/something went wrong \(Unexpected end of JSON\)/)
    expect(problemText(new SyntaxError('x'), 'a file in the backup is damaged.')).toBe('a file in the backup is damaged.')
  })
  it('homebrew that can’t be read is an error, never an empty list (a restore would write over it)', async () => {
    answer(500, { error: 'could not save', code: 'EACCES' })
    await expect(loadHomebrewFromDisk()).rejects.toBeInstanceOf(ApiError)
  })
})
