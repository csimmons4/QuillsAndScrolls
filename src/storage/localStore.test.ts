import { describe, it, expect } from 'vitest'
import { migrate, NewerSaveError } from './localStore'
import { importCharacter } from './ioFile'
import { SCHEMA_VERSION } from '../character/model'
import { makeChar } from '../test/fixtures'

describe('migrating saved characters', () => {
  it('tags v5 feat and Strixhaven spells with what granted them', () => {
    const v5 = {
      ...makeChar([{ classSlug: 'wizard', level: 3 }]),
      schemaVersion: 5,
      spells: [
        { spellSlug: 'misty-step', name: 'Misty Step', classSlug: 'wizard', prepared: true, isHomebrew: false, usesPerLongRest: 1, freeUseKey: 'feat:fey-touched:misty-step' },
        { spellSlug: 'guidance', name: 'Guidance', classSlug: 'strixhaven', prepared: true, isHomebrew: false },
        { spellSlug: 'shield', name: 'Shield', classSlug: 'wizard', prepared: true, isHomebrew: false },
      ],
    }
    const c = migrate(v5)
    expect(c.schemaVersion).toBe(SCHEMA_VERSION)
    expect(c.spells.map(s => s.grantedBy)).toEqual(['feat:fey-touched', 'strixhaven', undefined])
  })
  it("turns a Strixhaven student's old college picks into the Strixhaven Initiate feat (v6 → v7)", () => {
    const v6 = {
      ...makeChar([{ classSlug: 'artificer', level: 3 }]),
      schemaVersion: 6,
      backgroundSlug: 'quandrix-student',
      spells: [
        { spellSlug: 'guidance', name: 'Guidance', classSlug: 'strixhaven', prepared: true, isHomebrew: false, grantedBy: 'strixhaven' },
        { spellSlug: 'guiding-bolt', name: 'Guiding Bolt', classSlug: 'strixhaven', prepared: true, isHomebrew: false, grantedBy: 'strixhaven', usesPerLongRest: 1, freeUseKey: 'strixhaven-spell' },
        { spellSlug: 'catapult', name: 'Catapult', classSlug: 'artificer', prepared: true, isHomebrew: false },
      ],
      freeSpellUses: { 'strixhaven-spell': 1 },
    }
    const c = migrate(v6)
    expect(c.featuresChosen).toEqual(expect.arrayContaining([{ key: 'feat-background', value: 'strixhaven-initiate' }, { key: 'featchoice-strixhaven-initiate', value: 'quandrix' }]))
    expect(c.spells.map(s => s.grantedBy)).toEqual(['feat:strixhaven-initiate', 'feat:strixhaven-initiate', undefined])
    expect(c.spells[1].freeUseKey).toBe('feat:strixhaven-initiate:guiding-bolt')
    expect(c.freeSpellUses).toEqual({ 'feat:strixhaven-initiate:guiding-bolt': 1 })
    // Anyone else is left alone
    expect(migrate({ ...v6, backgroundSlug: 'sage' }).featuresChosen.some(f => f.key === 'feat-background')).toBe(false)
  })
  it('keeps the last copy of a choice saved more than once', () => {
    const c = migrate({
      ...makeChar([{ classSlug: 'artificer', level: 6 }]),
      featuresChosen: [{ key: 'infusions', value: ['a'] }, { key: 'infusions', value: ['a', 'b'] }],
    })
    expect(c.featuresChosen).toEqual([{ key: 'infusions', value: ['a', 'b'] }])
  })
  it('rejects something that isn’t a character', () => {
    expect(() => migrate({ name: 'not a character' })).toThrow()
  })
  it('won’t read a character saved by a newer version (its next save would drop what this one doesn’t know)', () => {
    const newer = { ...makeChar([{ classSlug: 'wizard', level: 3 }]), schemaVersion: SCHEMA_VERSION + 1, somethingNew: true }
    expect(() => migrate(newer)).toThrow(NewerSaveError)
    expect(() => migrate(newer)).toThrow(/newer version/)
  })
})

describe('importing a character file', () => {
  const file = (o: unknown) => new File([JSON.stringify(o)], 'char.json', { type: 'application/json' })
  it('a hand-made file whose id isn’t a uuid comes in with a fresh one (it used to be refused)', async () => {
    const c = await importCharacter(file({ ...makeChar([{ classSlug: 'fighter', level: 1 }]), id: 'bob' }))
    expect(c.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    const { id: _, ...noId } = makeChar([{ classSlug: 'fighter', level: 1 }])
    expect((await importCharacter(file(noId))).id).toHaveLength(36)
  })
  it('a uuid is kept', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 1 }])
    expect((await importCharacter(file(char))).id).toBe(char.id)
  })
})
