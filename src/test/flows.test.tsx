// @vitest-environment jsdom
// Flow tests: click through the app as a player would and check what gets saved
import { describe, it, expect, vi } from 'vitest'
import { screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fakeServer, renderApp, saved } from './app'
import { cleanup, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { makeChar, equipped } from './fixtures'

/** Opens an inventory item's card by clicking its row */
const openItem = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await screen.findAllByText(name)
  const row = [...document.querySelectorAll<HTMLElement>('[data-item-idx]')].find(r => r.textContent!.includes(name))!
  await user.click(within(row).getAllByRole('button')[0])
}

// Rendering the whole app with the full reference data takes a moment
const SLOW = { timeout: 15000 }
const find = { timeout: 8000 }

const wizard = (level: number, extra: Parameters<typeof makeChar>[2] = {}) => makeChar(
  [{ classSlug: 'wizard', subclassSlug: 'evocation', level }],
  { int: 16, con: 14, dex: 14 },
  { name: 'Test Wizard', hp: { current: 20, temp: 0 }, ...extra },
)

describe('Vault', () => {
  it('opens a character sheet', async () => {
    const char = wizard(1)
    fakeServer([char])
    const user = userEvent.setup()
    renderApp('/')
    await user.click(await screen.findByText('Test Wizard', undefined, find))
    expect(((await screen.findByLabelText('Character name', undefined, find)) as HTMLInputElement).value).toBe('Test Wizard')
  }, SLOW.timeout)
})

describe('Sheet', () => {
  it('casting a spell spends a slot and saves it', async () => {
    const char = wizard(1, {
      spellSlots: { '1': { max: 2, used: 0 } },
      spells: [{ spellSlug: 'magic-missile', name: 'Magic Missile', classSlug: 'wizard', prepared: true, isHomebrew: false }],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Spells' }, find))
    const row = [...document.querySelectorAll<HTMLElement>('[data-spell-key]')]
      .find(r => !r.dataset.spellKey!.startsWith('lib:') && r.textContent!.includes('Magic Missile'))!
    await user.click(within(row).getAllByRole('button')[0])
    await user.click((await screen.findAllByTitle(/Cast Magic Missile with a 1st-level slot/, undefined, find))[0])
    const after = await saved(server, char.id, c => c.spellSlots['1'].used === 1)
    expect(after.spellSlots['1']).toEqual({ max: 2, used: 1 })
  }, SLOW.timeout)

  it('clearing the hit points box to retype it never drops the character to 0', async () => {
    const char = wizard(3, { concentratingOn: 'blur', hp: { current: 14, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    const hp = await screen.findByLabelText('Current hit points', undefined, find)
    await user.clear(hp)
    await new Promise(r => setTimeout(r, 1000))   // longer than the save delay
    const stored = () => server.characters.get(char.id)!
    expect(stored().hp.current).toBe(14)
    expect(stored().concentratingOn).toBe('blur')
    expect(screen.queryByText(/death saving throws/i)).toBeNull()
    await user.type(hp, '9')
    const after = await saved(server, char.id, c => c.hp.current === 9)
    expect(after.concentratingOn).toBe('blur')
    // Above the maximum counts as the maximum, and leaving the box shows it
    await user.clear(hp)
    await user.type(hp, '99')
    const full = await saved(server, char.id, c => c.hp.current > 9)
    expect(full.hp.current).toBeLessThan(99)
    await user.tab()
    expect((hp as HTMLInputElement).value).toBe(String(full.hp.current))
  }, SLOW.timeout)

  it('a long rest restores HP, and Undo puts it back', async () => {
    const char = wizard(3, { hp: { current: 3, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Long Rest' }, find))
    await user.click(screen.getByRole('button', { name: 'Begin Long Rest' }))
    await saved(server, char.id, c => c.hp.current > 3)
    await user.click(await screen.findByRole('button', { name: 'Undo' }))
    const after = await saved(server, char.id, c => c.hp.current === 3)
    expect(after.hp.current).toBe(3)
  }, SLOW.timeout)

  it('offers Shield under Spells on you only to a character who has the spell', async () => {
    // Shield only targets its caster; the others can be cast on you by an ally
    const druid = makeChar([{ classSlug: 'druid', level: 3 }], { wis: 16, con: 14 }, { name: 'Test Druid', hp: { current: 20, temp: 0 } })
    fakeServer([druid])
    renderApp(`/c/${druid.id}`)
    await screen.findByRole('button', { name: 'Shield of Faith' }, find)
    expect(screen.queryByRole('button', { name: 'Shield +5' })).toBeNull()
    cleanup()
    const caster = wizard(3, { spells: [{ spellSlug: 'shield', name: 'Shield', classSlug: 'wizard', prepared: true, isHomebrew: false }] })
    fakeServer([caster])
    const user = userEvent.setup()
    renderApp(`/c/${caster.id}`)
    const shield = await screen.findByRole('button', { name: 'Shield +5' }, find)
    await user.click(shield)
    expect(shield.getAttribute('aria-pressed')).toBe('true')
  }, SLOW.timeout)

  it('a spell slot made from sorcery points is extra, and a long rest ends it', async () => {
    const char = makeChar([{ classSlug: 'sorcerer', subclassSlug: 'draconic', level: 5 }], { cha: 16, con: 14 }, {
      name: 'Test Sorcerer', hp: { current: 30, temp: 0 },
      spellSlots: { '1': { max: 4, used: 0 }, '2': { max: 3, used: 0 }, '3': { max: 2, used: 0 } },
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Spells' }, find))
    await user.click(screen.getByRole('button', { name: /Create L1 slot/ }))
    const made = await saved(server, char.id, c => c.spellSlots['1'].used === -1)
    expect(made.spellSlots['1'].max).toBe(4)   // the table's four, plus one made
    expect(made.classResources['sorcery-points']).toBe(3)
    expect(screen.getAllByLabelText(/^1st-level slot \d of 5: available$/)).toHaveLength(5)
    // It used to raise the maximum, which the long rest then kept for good
    await user.click(screen.getByRole('button', { name: 'Long Rest' }))
    await user.click(screen.getByRole('button', { name: 'Begin Long Rest' }))
    const rested = await saved(server, char.id, c => c.spellSlots['1'].used === 0)
    expect(rested.spellSlots['1']).toEqual({ max: 4, used: 0 })
  }, SLOW.timeout)

  it('a multiclass sorcerer converts slots from the multiclass table', async () => {
    const char = makeChar([{ classSlug: 'paladin', subclassSlug: 'devotion', level: 6 }, { classSlug: 'sorcerer', subclassSlug: 'draconic', level: 2 }],
      { str: 16, cha: 16, con: 14 }, { name: 'Test Sorcadin', hp: { current: 60, temp: 0 }, classResources: { 'sorcery-points': 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Spells' }, find))
    // Paladin 6 + sorcerer 2 is a 5th-level caster (PHB p.165): 4 / 3 / 2
    await user.click(screen.getByRole('button', { name: /Expend L3 slot/ }))
    const after = await saved(server, char.id, c => c.spellSlots['3']?.used === 1)
    expect(after.spellSlots['3'].max).toBe(2)
    expect(after.classResources['sorcery-points']).toBe(2)   // the 5 gained are capped at sorcerer level 2
  }, SLOW.timeout)

  it('damage while concentrating asks for a concentration save', async () => {
    const char = wizard(3, { concentratingOn: 'blur', hp: { current: 20, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.type(await screen.findByLabelText(/Amount to damage/, undefined, find), '12')
    await user.click(screen.getByRole('button', { name: /^Damage/ }))
    // DC is half the damage, at least 10
    const dialog = (await screen.findByRole('heading', { name: 'Concentration Save' })).parentElement!
    expect(within(dialog).getByText('DC').nextElementSibling!.textContent).toBe('10')
    const after = await saved(server, char.id, c => c.hp.current === 8)
    expect(after.concentratingOn).toBe('blur')
  }, SLOW.timeout)

  it('Arcane Recovery gets spent slots back on a short rest', async () => {
    const char = wizard(5, { spellSlots: { '1': { max: 4, used: 2 }, '2': { max: 3, used: 1 }, '3': { max: 2, used: 1 } } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Short Rest' }, find))
    // Level 5 recovers up to 3 slot levels: one 3rd-level slot uses all of it
    await user.click(screen.getByRole('button', { name: 'Get back a 3rd-level slot' }))
    expect((screen.getByRole('button', { name: 'Get back a 1st-level slot' }) as HTMLButtonElement).disabled).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Finish Rest' }))
    const after = await saved(server, char.id, c => c.spellSlots['3'].used === 0)
    expect(after.spellSlots['1'].used).toBe(2)
    expect(after.classResources['arcane-recovery']).toBe(0)
  }, SLOW.timeout)

  it('Wild Shape takes damage first and the rest carries over', async () => {
    const char = makeChar([{ classSlug: 'druid', subclassSlug: 'moon', level: 4 }], { wis: 16, con: 14 },
      { name: 'Test Druid', hp: { current: 30, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: /Take a beast form/ }, find))
    await user.click(screen.getByRole('button', { name: /^Brown Bear/ }))
    const inForm = await saved(server, char.id, c => c.summons.some(s => s.templateKey === 'wild-shape'))
    expect(inForm.classResources['wild-shape']).toBe(1)
    // The bear's AC and speed replace the druid's
    expect(screen.getByText(/Brown Bear \(Wild Shape\)/)).toBeTruthy()
    expect(screen.getByText('40ft')).toBeTruthy()
    // 40 damage: the bear's 34 HP, then 6 to the druid
    await user.type(screen.getByLabelText(/Amount to damage/), '40')
    await user.click(screen.getByRole('button', { name: /^Damage/ }))
    const after = await saved(server, char.id, c => c.hp.current === 24)
    expect(after.summons.some(s => s.templateKey === 'wild-shape')).toBe(false)
  }, SLOW.timeout)

  it('drinking a Potion of Healing heals by the roll you type and uses one up', async () => {
    // 12 max HP (a full d10 + 2), so the 7 rolled all counts
    const char = makeChar([{ classSlug: 'fighter', level: 1, hitDieRolls: [10] }], { con: 14 }, {
      name: 'Test Fighter', hp: { current: 3, temp: 0 },
      equipment: [{ ...equipped('potion-of-healing', 'Potion of Healing', { equipped: false }), quantity: 2 }],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Inventory' }, find))
    await openItem(user, 'Potion of Healing')
    await user.click((await screen.findAllByRole('button', { name: /^Drink/ }))[0])
    // the open item shows in the side panel and under its row, so take the first
    const roll = (await screen.findAllByLabelText(/HP regained/))[0]
    await user.type(roll, '7')
    await user.click(within(roll.closest('.flex-col') as HTMLElement).getByRole('button', { name: 'Heal' }))
    const after = await saved(server, char.id, c => c.hp.current === 10)
    expect(after.equipment[0].quantity).toBe(1)
  }, SLOW.timeout)

  it('attuning a worn Cloak of Protection adds its +1 to AC', async () => {
    const char = makeChar([{ classSlug: 'wizard', level: 1 }], { dex: 14 }, {
      name: 'Test Wizard', hp: { current: 6, temp: 0 },
      equipment: [equipped('cloak-of-protection', 'Cloak of Protection', { slot: 'cloak' })],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    const acNow = () => document.querySelector('.stat-box')!.textContent!
    renderApp(`/c/${char.id}`)
    await screen.findByLabelText('Character name', undefined, find)
    expect(acNow()).toMatch(/^AC\s*12/)
    await user.click(screen.getByRole('button', { name: 'Inventory' }))
    await openItem(user, 'Cloak of Protection')
    await user.click((await screen.findAllByRole('button', { name: /Attune$/ }))[0])
    await saved(server, char.id, c => c.equipment[0].attuned)
    expect(acNow()).toMatch(/^AC\s*13/)
  }, SLOW.timeout)

  it('an artificer 10 attunes to a fourth item; anyone else stops at three', async () => {
    const gear = [
      equipped('ring-of-protection', 'Ring of Protection', { attuned: true }),
      equipped('cloak-of-protection', 'Cloak of Protection', { slot: 'cloak', attuned: true }),
      equipped('amulet-of-health', 'Amulet of Health', { slot: 'amulet', attuned: true }),
      equipped('bracers-of-defense', 'Bracers of Defense', { slot: 'bracers' }),
    ]
    const artificer = makeChar([{ classSlug: 'artificer', level: 10 }], { int: 16 }, { name: 'Test Artificer', hp: { current: 40, temp: 0 }, equipment: gear })
    const server = fakeServer([artificer])
    const user = userEvent.setup()
    renderApp(`/c/${artificer.id}`)
    await user.click(await screen.findByRole('button', { name: 'Inventory' }, find))
    await openItem(user, 'Bracers of Defense')
    await user.click((await screen.findAllByRole('button', { name: /Attune$/ }))[0])
    const after = await saved(server, artificer.id, c => c.equipment[3].attuned)
    expect(after.equipment.filter(e => e.attuned)).toHaveLength(4)
    cleanup()
    const wizard5 = makeChar([{ classSlug: 'wizard', level: 10 }], { int: 16 }, { name: 'Test Wizard', hp: { current: 40, temp: 0 }, equipment: gear })
    fakeServer([wizard5])
    renderApp(`/c/${wizard5.id}`)
    await user.click(await screen.findByRole('button', { name: 'Inventory' }, find))
    await openItem(user, 'Bracers of Defense')
    expect(((await screen.findAllByRole('button', { name: /Attune$/ }))[0] as HTMLButtonElement).disabled).toBe(true)
  }, SLOW.timeout)

  it('History puts an earlier version back, keeping the one it replaces', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 2 }], { con: 14 }, { name: 'Test Fighter', hp: { current: 20, temp: 0 } })
    const server = fakeServer([{ ...char, classes: [{ ...char.classes[0], level: 1 }], hp: { current: 12, temp: 0 } }])
    // a snapshot of the level 1 version, then the character as it is now (level 2)
    await fetch(`/api/characters/${char.id}/history`, { method: 'POST', body: JSON.stringify({ label: 'Before level 2' }) })
    server.characters.set(char.id, structuredClone(char))
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Character history' }, find))
    const dialog = await screen.findByRole('dialog', { name: /history/ })
    await user.click(await within(dialog).findByRole('button', { name: 'Restore' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Restore' }))
    const after = await saved(server, char.id, c => c.classes[0].level === 1)
    expect(after.hp.current).toBe(12)
    expect(server.snapshots.map(sn => sn.label)).toEqual(['Before level 2', 'Before restoring an earlier version'])
  }, SLOW.timeout)

  it('saves straight away when the tab is hidden, without waiting out the delay', async () => {
    const char = wizard(1, { hp: { current: 6, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.type(await screen.findByLabelText(/Amount to damage/, undefined, find), '2')
    await user.click(screen.getByRole('button', { name: /^Damage/ }))
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    try {
      document.dispatchEvent(new Event('visibilitychange'))
      // well inside the 800 ms the sheet otherwise waits
      await waitFor(() => expect(server.characters.get(char.id)!.hp.current).toBe(4), { timeout: 300 })
    } finally {
      delete (document as { visibilityState?: unknown }).visibilityState
    }
  }, SLOW.timeout)

  it('Escape closes the rest window and the History dialog', async () => {
    const char = wizard(1)
    fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Long Rest' }, find))
    expect(screen.getByRole('dialog', { name: 'Long rest' })).toBeTruthy()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Long rest' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Character history' }))
    expect(await screen.findByRole('dialog', { name: /history/ })).toBeTruthy()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: /history/ })).toBeNull()
  }, SLOW.timeout)

  it('says so when saving fails, and saves once the app is back', async () => {
    const char = wizard(1, { hp: { current: 6, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    server.failSaves = true
    await user.type(await screen.findByLabelText(/Amount to damage/, undefined, find), '2')
    await user.click(screen.getByRole('button', { name: /^Damage/ }))
    expect((await screen.findByRole('alert', undefined, find)).textContent).toMatch(/aren’t being saved.*isn’t answering/)
    server.failSaves = false
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByText(/aren’t being saved/)).toBeNull())
    expect(server.characters.get(char.id)!.hp.current).toBe(4)
  }, SLOW.timeout)

  it('says why when the app answers but can’t write the file: a full disk, a locked folder', async () => {
    const char = wizard(1, { hp: { current: 6, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    server.failSaves = 'ENOSPC'
    await user.type(await screen.findByLabelText(/Amount to damage/, undefined, find), '2')
    await user.click(screen.getByRole('button', { name: /^Damage/ }))
    const alert = await screen.findByRole('alert', undefined, find)
    expect(alert.textContent).toMatch(/disk is full/)
    expect(alert.textContent).not.toMatch(/isn’t answering|Start it again/)
    server.failSaves = 'EACCES'
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/won’t let the app change its files \(EACCES\)/))
  }, SLOW.timeout)

  it('a change saved on another device meanwhile isn’t written over: the player chooses, and the other goes into History', async () => {
    const char = wizard(1, { hp: { current: 6, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    const damage = async (n: string) => {
      await user.type(await screen.findByLabelText(/Amount to damage/, undefined, find), n)
      await user.click(screen.getByRole('button', { name: /^Damage/ }))
    }
    await screen.findByLabelText(/Amount to damage/, undefined, find)
    // Another device saves the character (healed to 8) while this sheet has it open
    server.characters.set(char.id, { ...server.characters.get(char.id)!, hp: { current: 8, temp: 0 }, updatedAt: '2030-01-01T00:00:00.000Z' })
    await damage('2')
    let dialog = await screen.findByRole('alertdialog', undefined, find)
    expect(dialog.textContent).toMatch(/changed somewhere else/)
    expect(server.characters.get(char.id)!.hp.current).toBe(8)   // not written over
    await user.click(within(dialog).getByRole('button', { name: 'Keep this page’s' }))
    await saved(server, char.id, c => c.hp.current === 4)
    expect(server.snapshots.find(s => s.label === 'Changes from another device (replaced)')?.character.hp.current).toBe(8)

    // Again, and this time the saved version is taken: this page's change goes into History
    server.characters.set(char.id, { ...server.characters.get(char.id)!, hp: { current: 10, temp: 0 }, updatedAt: '2030-01-02T00:00:00.000Z' })
    await damage('1')
    dialog = await screen.findByRole('alertdialog', undefined, find)
    await user.click(within(dialog).getByRole('button', { name: 'Use the saved version' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(server.snapshots.find(s => s.label === 'Changes made here (replaced)')?.character.hp.current).toBe(3)
    // The next change is made to the saved version, so it saves
    await damage('1')
    await saved(server, char.id, c => c.hp.current === 9)
  }, 30000)

  it('changes that couldn’t be saved before the page closed are brought back when it opens again', async () => {
    const char = wizard(1, { hp: { current: 6, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    const closeWhileAppIsDown = async (amount: string) => {
      renderApp(`/c/${char.id}`)
      server.failSaves = true
      await user.type(await screen.findByLabelText(/Amount to damage/, undefined, find), amount)
      await user.click(screen.getByRole('button', { name: /^Damage/ }))
      await screen.findByRole('alert', undefined, find)
      cleanup()
      server.failSaves = false
    }
    // Nothing else changed the character: the sheet carries on from them and saves them
    await closeWhileAppIsDown('2')
    renderApp(`/c/${char.id}`)
    expect(await screen.findByText(/were brought back and saved/, undefined, find)).toBeTruthy()
    await saved(server, char.id, c => c.hp.current === 4)
    cleanup()
    // Another device changed it meanwhile: they go into History instead of over it
    await closeWhileAppIsDown('1')
    server.characters.set(char.id, { ...server.characters.get(char.id)!, hp: { current: 9, temp: 0 }, updatedAt: '2030-01-01T00:00:00.000Z' })
    renderApp(`/c/${char.id}`)
    expect(await screen.findByText(/are in History/, undefined, find)).toBeTruthy()
    expect(server.characters.get(char.id)!.hp.current).toBe(9)
    expect(server.snapshots.find(s => s.label === 'Unsaved changes made on this device')?.character.hp.current).toBe(3)
  }, 30000)

  it('fight effects survive a page refresh', async () => {
    const char = wizard(1, { hp: { current: 6, temp: 0 } })
    fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Mage Armor' }, find))
    expect(document.querySelector('.stat-box')!.textContent).toMatch(/^AC\s*15/)
    cleanup()   // the page goes away and comes back
    renderApp(`/c/${char.id}`)
    await screen.findByLabelText('Character name', undefined, find)
    expect(document.querySelector('.stat-box')!.textContent).toMatch(/^AC\s*15/)
  }, SLOW.timeout)
})

describe('Sheet numbers', () => {
  it('Two-Weapon Fighting: the off-hand attack is on the Attacks table, with the style adding DEX', async () => {
    const twf = (style: string) => makeChar([{ classSlug: 'fighter', level: 1 }], { dex: 16 }, {
      name: 'Test Duelist',
      featuresChosen: [{ key: 'fighting-style', value: style }],
      equipment: [equipped('shortsword', 'Shortsword', { slot: 'main' }), equipped('dagger', 'Dagger', { slot: 'off' })],
    })
    const styled = twf('two-weapon')
    fakeServer([styled])
    renderApp(`/c/${styled.id}`)
    const row = (await screen.findByText('Dagger (off-hand)', undefined, find)).closest('tr')!
    expect(row.textContent).toContain('1d4 +3 piercing')
    cleanup()
    const plain = twf('defense')
    fakeServer([plain])
    renderApp(`/c/${plain.id}`)
    const plainRow = (await screen.findByText('Dagger (off-hand)', undefined, find)).closest('tr')!
    expect(plainRow.textContent).toContain('1d4 piercing')
    expect(plainRow.textContent).toContain('No +3 to damage')
  }, SLOW.timeout)

  it('Bless on you during a Potion of Heroism, or Haste during a Potion of Speed, adds once', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 1 }], { str: 16, dex: 14 }, {
      name: 'Test Hero',
      equipment: [equipped('longsword', 'Longsword', { slot: 'main' })],
      activePotions: [
        { id: 'p1', itemSlug: 'potion-of-heroism', name: 'Potion of Heroism', effect: 'Bless', duration: '1 hour', minutes: 60 },
        { id: 'p2', itemSlug: 'potion-of-speed', name: 'Potion of Speed', effect: 'Haste', duration: '1 minute', minutes: 1, roundsLeft: 10 },
      ],
    })
    fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    const row = () => screen.getAllByText('Longsword').map(el => el.closest('tr')).find(Boolean)!
    const ac = () => document.querySelector('.stat-box')!.textContent
    await screen.findByLabelText('Character name', undefined, find)
    expect(row().textContent).toContain('+5 +1d4')
    expect(ac()).toMatch(/^AC\s*14/)   // 12 (DEX) + 2 (Speed)
    await user.click(screen.getByRole('button', { name: 'Blessed' }))
    await user.click(screen.getByRole('button', { name: 'Haste' }))
    expect(row().textContent).toContain('+5 +1d4')
    expect(row().textContent).not.toMatch(/1d4.*1d4/)
    expect(ac()).toMatch(/^AC\s*14/)
  }, SLOW.timeout)

  it('a short rest ends concentration on a spell of an hour or less', async () => {
    const char = makeChar([{ classSlug: 'warlock', level: 3 }], { cha: 16 }, { name: 'Test Warlock', concentratingOn: 'hex', hp: { current: 10, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Short Rest' }, find))
    expect(screen.getByText(/your concentration on Hex ends/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Finish Rest' }))
    const after = await saved(server, char.id, c => c.concentratingOn === undefined)
    expect(after.concentratingOn).toBeUndefined()
  }, SLOW.timeout)

  it('Agonizing Blast adds CHA to each Eldritch Blast beam', async () => {
    const char = makeChar([{ classSlug: 'warlock', level: 5 }], { cha: 16 }, {
      name: 'Test Warlock',
      spells: [{ spellSlug: 'eldritch-blast', name: 'Eldritch Blast', classSlug: 'warlock', prepared: true, isHomebrew: false }],
      featuresChosen: [{ key: 'invocations', value: ['agonizing-blast'] }],
    })
    fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Spells' }, find))
    expect((await screen.findAllByText(/2× \(1d10 \+3\)/)).length).toBeGreaterThan(0)
  }, SLOW.timeout)

  it('a spell of two damage types shows both, and Green-Flame Blade its leaping fire', async () => {
    const char = makeChar([{ classSlug: 'cleric', level: 9 }, { classSlug: 'wizard', level: 1 }], { wis: 16, int: 14 }, {
      name: 'Test Cleric',
      spells: [
        { spellSlug: 'flame-strike', name: 'Flame Strike', classSlug: 'cleric', prepared: true, isHomebrew: false },
        { spellSlug: 'green-flame-blade', name: 'Green-Flame Blade', classSlug: 'wizard', prepared: true, isHomebrew: false },
      ],
    })
    fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Spells' }, find))
    expect((await screen.findAllByText('4d6 fire + 4d6 radiant')).length).toBeGreaterThan(0)
    // level 10: 1d8 on the target, 1d8 + INT (+2) on a second creature
    expect(screen.getAllByText('1d8 fire + 1d8 +2 fire').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: /Flame Strike/ }))
    expect((await screen.findAllByText('radiant damage')).length).toBeGreaterThan(0)
  }, SLOW.timeout)

  it('in Wild Shape, saves use the beast’s STR, DEX and CON', async () => {
    const char = makeChar([{ classSlug: 'druid', subclassSlug: 'moon', level: 4 }], { wis: 16, con: 12 },
      { name: 'Test Druid', hp: { current: 30, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    const conSave = async () => (await screen.findByLabelText('Constitution saving throw proficiency', undefined, find)).parentElement!.textContent
    expect(await conSave()).toContain('+1')
    await user.click(await screen.findByRole('button', { name: /Take a beast form/ }, find))
    await user.click(screen.getByRole('button', { name: /^Brown Bear/ }))
    await saved(server, char.id, c => c.summons.some(s => s.templateKey === 'wild-shape'))
    // The bear's CON 16: +3
    await waitFor(async () => expect(await conSave()).toContain('+3'))
  }, SLOW.timeout)
})

describe('Damage and conditions', () => {
  const fighter = (extra: Parameters<typeof makeChar>[2] = {}) => makeChar(
    [{ classSlug: 'fighter', level: 1, hitDieRolls: [10] }], { con: 14 },   // 12 max HP
    { name: 'Test Fighter', hp: { current: 12, temp: 0 }, ...extra },
  )

  it('a damage type halves the hit on a resistance, and Undo puts it back', async () => {
    const char = fighter({ name: 'Test Tiefling', raceSlug: 'tiefling', subraceSlug: 'asmodeus' })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.type(await screen.findByLabelText(/Amount to damage/, undefined, find), '9')
    // with no type it comes off as typed
    expect(screen.getByRole('button', { name: /^Damage/ }).textContent).toMatch(/→ 3/)
    await user.selectOptions(screen.getByLabelText('Damage type'), 'fire')
    expect(screen.getByText('Resisted: you take 4 of 9')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /^Damage/ }))
    await saved(server, char.id, c => c.hp.current === 8)
    await user.click(await screen.findByRole('button', { name: 'Undo' }))
    await saved(server, char.id, c => c.hp.current === 12)
  }, SLOW.timeout)

  it('Relentless Endurance asks before a hit drops a half-orc to 0', async () => {
    const char = fighter({ name: 'Test Half-Orc', raceSlug: 'half-orc' })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.type(await screen.findByLabelText(/Amount to damage/, undefined, find), '15')
    await user.click(screen.getByRole('button', { name: /^Damage/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Relentless Endurance' })
    await user.click(within(dialog).getByRole('button', { name: 'Drop to 1 hit point' }))
    const after = await saved(server, char.id, c => c.hp.current === 1)
    expect(after.classResources['race:relentless-endurance']).toBe(0)
    // used up, the next hit drops them without asking
    await user.type(screen.getByLabelText(/Amount to damage/), '3')
    await user.click(screen.getByRole('button', { name: /^Damage/ }))
    await saved(server, char.id, c => c.hp.current === 0)
    expect(screen.queryByRole('dialog', { name: 'Relentless Endurance' })).toBeNull()
  }, SLOW.timeout)

  it('exhaustion 4 halves max HP, 6 is death after asking', async () => {
    const char = fighter()
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Exhaustion 4' }, find))
    await saved(server, char.id, c => c.exhaustionLevel === 4 && c.hp.current === 6)
    expect(screen.getByTitle('Hit point maximum, halved by exhaustion 4').textContent).toBe('6')
    // exhaustion 2 (and 4) halve the speed: 30 → 15
    expect(screen.getByText('15ft')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Exhaustion 6' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Exhaustion 6' }))
    const after = await saved(server, char.id, c => c.exhaustionLevel === 6)
    expect(after.hp.current).toBe(0)
    expect(after.deathSaves.failures).toBe(3)
    expect(await screen.findByText('YOU HAVE DIED')).toBeTruthy()
  }, SLOW.timeout)

  it('conditions: speed 0, marks on saves and attacks, concentration ends, and an immunity is named', async () => {
    const char = wizard(3, { concentratingOn: 'blur', raceSlug: 'dwarf', subraceSlug: 'hill' })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    const add = await screen.findByLabelText('Add a condition', undefined, find)
    await user.selectOptions(add, 'Restrained')
    await saved(server, char.id, c => c.conditions.includes('Restrained'))
    expect(screen.getByText('0ft')).toBeTruthy()
    expect(screen.getByText(/Disadvantage on attack rolls: Restrained/)).toBeTruthy()
    // a paralyzed wizard drops concentration, and fails STR and DEX saves
    await user.selectOptions(screen.getByLabelText('Add a condition'), 'Paralyzed')
    const after = await saved(server, char.id, c => c.conditions.includes('Paralyzed'))
    expect(after.concentratingOn).toBeUndefined()
    expect(screen.getAllByTitle(/^Fails automatically: Paralyzed/).length).toBe(2)
  }, SLOW.timeout)

  it('a condition the character is immune to says so and changes nothing', async () => {
    const char = wizard(3, { name: 'Test Yuan-ti', raceSlug: 'yuan-ti' })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    const add = await screen.findByLabelText('Add a condition', undefined, find)
    expect(within(add).getByRole('option', { name: 'Poisoned (you’re immune)' })).toBeTruthy()
    await user.selectOptions(add, 'Poisoned')
    await saved(server, char.id, c => c.conditions.includes('Poisoned'))
    expect(screen.getByText('You’re immune: it has no effect on you.')).toBeTruthy()
    expect(screen.queryByText(/Disadvantage on attack rolls/)).toBeNull()
    expect(screen.queryAllByTitle(/^Disadvantage: Poisoned/)).toEqual([])
  }, SLOW.timeout)
})

describe('Feats that teach class options and proficiencies', () => {
  it('Skilled’s skills and Fighting Initiate’s style are chosen on their cards and count on the Stats tab', async () => {
    const char = makeChar([{ classSlug: 'rogue', level: 4 }], { dex: 16 }, {
      name: 'Test Rogue',
      featuresChosen: [{ key: 'feat-manual-1700000000000', value: 'skilled' }, { key: 'feat-manual-1700000000001', value: 'fighting-initiate' }],
      equipment: [equipped('shortbow', 'Shortbow')],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    const row = () => screen.getAllByText('Shortbow').map(el => el.closest('tr')).find(Boolean)!
    await screen.findByLabelText('Character name', undefined, find)
    expect(row().textContent).toContain('+5')   // DEX 3 + proficiency 2
    await user.click(screen.getByRole('button', { name: 'Features' }))
    const skilled = document.getElementById('feat-card-skilled')!
    expect(within(skilled).getByText(/Proficiencies: 0 of 3/)).toBeTruthy()
    await user.selectOptions(within(skilled).getByLabelText('Skilled: a skill or tool (1 of 3)'), 'skill:stealth')
    await user.selectOptions(within(skilled).getByLabelText('Skilled: a skill or tool (2 of 3)'), "tool:Thieves' tools")
    // a skill already chosen isn't offered again
    expect(within(within(skilled).getByLabelText('Skilled: a skill or tool (3 of 3)')).queryByRole('option', { name: 'Stealth' })).toBeNull()
    const initiate = document.getElementById('feat-card-fighting-initiate')!
    await user.click(within(initiate).getByRole('button', { name: /^Archery/ }))
    const after = await saved(server, char.id, c => c.featuresChosen.some(f => f.key === 'featpicks-fighting-initiate'))
    expect(after.featuresChosen.find(f => f.key === 'featprof-skilled')?.value).toEqual(['skill:stealth', "tool:Thieves' tools", ''])
    expect(after.skillProficiencies).not.toContain('stealth')   // counted from the feat, not stored
    await user.click(screen.getByRole('button', { name: 'Stats' }))
    expect((screen.getByRole('checkbox', { name: 'Stealth proficiency' }) as HTMLInputElement).checked).toBe(true)
    expect(row().textContent).toContain('+7')   // + Archery's 2
    expect(screen.getByTitle('From Skilled').textContent).toMatch(/Thieves' tools/i)
  }, SLOW.timeout)
})

describe('Class defences and trackers', () => {
  it('Bladesong spends a use and adds INT to AC and 10 ft to speed until it ends', async () => {
    const char = makeChar([{ classSlug: 'wizard', subclassSlug: 'bladesinging', level: 2 }], { int: 16, dex: 14 }, { name: 'Test Bladesinger' })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await screen.findByLabelText('Character name', undefined, find)
    expect(document.querySelector('.stat-box')!.textContent).toMatch(/^AC\s*12/)
    await user.click(screen.getByRole('button', { name: 'Bladesong (2 left)' }))
    await saved(server, char.id, c => c.classResources.bladesong === 1)
    expect(document.querySelector('.stat-box')!.textContent).toMatch(/^AC\s*15/)
    expect(screen.getByText('40ft')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Bladesong · end' }))
    expect(document.querySelector('.stat-box')!.textContent).toMatch(/^AC\s*12/)
  }, SLOW.timeout)

  it('an abjurer’s Arcane Ward appears with an abjuration spell and takes damage first', async () => {
    const char = makeChar([{ classSlug: 'wizard', subclassSlug: 'abjuration', level: 2 }], { int: 16 }, {
      name: 'Test Abjurer', hp: { current: 20, temp: 0 },
      spellSlots: { '1': { max: 3, used: 0 } },
      spells: [{ spellSlug: 'mage-armor', name: 'Mage Armor', classSlug: 'wizard', prepared: true, isHomebrew: false }],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Spells' }, find))
    const row = [...document.querySelectorAll<HTMLElement>('[data-spell-key]')]
      .find(r => !r.dataset.spellKey!.startsWith('lib:') && r.textContent!.includes('Mage Armor'))!
    await user.click(within(row).getAllByRole('button')[0])
    await user.click((await screen.findAllByTitle(/Cast Mage Armor with a 1st-level slot/, undefined, find))[0])
    // 2 × wizard level + INT modifier
    await saved(server, char.id, c => c.classResources['arcane-ward'] === 7)
    await user.type(screen.getByLabelText(/Amount to damage/), '10')
    expect(screen.getByRole('button', { name: /^Damage/ }).textContent).toMatch(/→ 17/)
    await user.click(screen.getByRole('button', { name: /^Damage/ }))
    const after = await saved(server, char.id, c => c.hp.current === 17)
    expect(after.classResources['arcane-ward']).toBe(0)
    expect(await screen.findByText(/Arcane Ward took 7/)).toBeTruthy()
  }, SLOW.timeout)

  it('a fiend warlock picks Fiendish Resilience, and the damage box resists that type', async () => {
    const char = makeChar([{ classSlug: 'warlock', subclassSlug: 'fiend', level: 10 }], { cha: 16 }, { name: 'Test Warlock', hp: { current: 40, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Features' }, find))
    const card = document.getElementById('subclass-choices')!
    await user.click(within(card).getByRole('button', { name: 'Fire' }))
    // one pick: choosing another swaps it
    await user.click(within(card).getByRole('button', { name: 'Cold' }))
    await saved(server, char.id, c => c.featuresChosen.some(f => f.key === 'fiendish-resilience' && f.value[0] === 'cold'))
    const defenses = document.getElementById('defenses-card')!
    expect(within(defenses).getByText('cold').getAttribute('title')).toBe('From Fiendish Resilience')
    await user.type(screen.getByLabelText(/Amount to damage/), '9')
    await user.selectOptions(screen.getByLabelText('Damage type'), 'cold')
    expect(screen.getByText('Resisted: you take 4 of 9')).toBeTruthy()
  }, SLOW.timeout)

  it('Danger Sense marks a barbarian’s DEX save with advantage', async () => {
    const char = makeChar([{ classSlug: 'barbarian', level: 2 }], { str: 16, con: 14 }, { name: 'Test Barbarian' })
    fakeServer([char])
    renderApp(`/c/${char.id}`)
    await screen.findByLabelText('Character name', undefined, find)
    expect(screen.getAllByTitle(/Danger Sense/).length).toBeGreaterThan(0)
  }, SLOW.timeout)
})

describe('Class forms', () => {
  it('Starry Form spends a Wild Shape use, changes constellation from 10th level, and a short rest ends it', async () => {
    const char = makeChar([{ classSlug: 'druid', subclassSlug: 'stars', level: 10 }], { wis: 16, con: 14 }, { name: 'Test Stargazer', hp: { current: 40, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Starry Form (2 Wild Shape uses left)' }, find))
    await user.click(screen.getByRole('button', { name: 'Dragon' }))
    await saved(server, char.id, c => c.classResources['wild-shape'] === 1)
    // The Dragon: INT and WIS checks treat a 9 or lower as a 10, and Twinkling Constellations gives flight
    expect(screen.getAllByTitle('Starry Form: treat a d20 roll of 9 or lower as a 10').length).toBeGreaterThan(0)
    expect(screen.getByText(/Fly 20ft \(Twinkling Constellations, hover\)/)).toBeTruthy()
    // A new constellation at the start of a turn: the Archer's arrow joins the attacks, 2d8 + WIS
    await user.click(screen.getByRole('button', { name: 'Archer' }))
    const arrow = screen.getAllByText('Luminous Arrow').map(el => el.closest('tr')).find(Boolean)!
    expect(arrow.textContent).toContain('2d8 +3 radiant')
    expect(screen.queryByText(/Fly 20ft/)).toBeNull()
    expect(server.characters.get(char.id)!.classResources['wild-shape']).toBe(1)
    await user.click(screen.getByRole('button', { name: 'Short Rest' }))
    await user.click(screen.getByRole('button', { name: 'Finish Rest' }))
    expect(await screen.findByRole('button', { name: 'Starry Form (2 Wild Shape uses left)' }, find)).toBeTruthy()
    expect(screen.queryAllByText('Luminous Arrow')).toEqual([])
  }, SLOW.timeout)

  it('Umbral Form spends 6 sorcery points: fire damage is halved, force damage isn’t', async () => {
    const char = makeChar([{ classSlug: 'sorcerer', subclassSlug: 'shadow', level: 18 }], { cha: 18 }, { name: 'Test Shadow', hp: { current: 80, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Umbral Form (6 sorcery points, 18 left)' }, find))
    await saved(server, char.id, c => c.classResources['sorcery-points'] === 12)
    await user.type(screen.getByLabelText(/Amount to damage/), '9')
    await user.selectOptions(screen.getByLabelText('Damage type'), 'fire')
    expect(screen.getByText('Resisted: you take 4 of 9')).toBeTruthy()
    await user.selectOptions(screen.getByLabelText('Damage type'), 'force')
    expect(screen.queryByText(/^Resisted/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Umbral Form · end' }))
    await user.selectOptions(screen.getByLabelText('Damage type'), 'fire')
    expect(screen.queryByText(/^Resisted/)).toBeNull()
  }, SLOW.timeout)

  it('Revelation in Flesh spends a sorcery point a benefit, and its speeds reach the Speed box', async () => {
    const char = makeChar([{ classSlug: 'sorcerer', subclassSlug: 'aberrant-mind', level: 14 }], { cha: 16 }, { name: 'Test Aberrant' })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Revelation in Flesh (1 sorcery point a benefit, 14 left)' }, find))
    await user.click(screen.getByRole('button', { name: 'Fly' }))
    await user.click(screen.getByRole('button', { name: 'Swim' }))
    await user.click(screen.getByRole('button', { name: 'Start: 2 sorcery points' }))
    await saved(server, char.id, c => c.classResources['sorcery-points'] === 12)
    expect(screen.getByText(/Fly 30ft \(Revelation in Flesh, hover\)/)).toBeTruthy()
    expect(screen.getByText(/Swim 60ft \(Revelation in Flesh\)/)).toBeTruthy()
  }, SLOW.timeout)
  it("Hexblade's Curse spends its use and adds the proficiency bonus to hits while it lasts", async () => {
    const char = makeChar([{ classSlug: 'warlock', subclassSlug: 'hexblade', level: 5 }], { cha: 16 }, { name: 'Test Hexblade' })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: "Hexblade's Curse (1 left)" }, find))
    await saved(server, char.id, c => c.classResources['hexblades-curse'] === 0)
    const spell = screen.getAllByText('Spell Attack').map(el => el.closest('tr')).find(Boolean)!
    expect(spell.textContent).toContain("+ 3 damage vs your Hexblade's Curse target")
    await user.click(screen.getByRole('button', { name: "Hexblade's Curse · end" }))
    expect(screen.getAllByText('Spell Attack').map(el => el.closest('tr')).find(Boolean)!.textContent).not.toContain('Hexblade')
  }, SLOW.timeout)
})


describe('Subclass choices', () => {
  it('a Mastermind chooses a gaming set and two languages; a Fey Wanderer adds WIS to Charisma checks', async () => {
    const mastermind = makeChar([{ classSlug: 'rogue', subclassSlug: 'mastermind', level: 3 }], { dex: 16 }, { name: 'Test Mastermind' })
    const fey = makeChar([{ classSlug: 'ranger', subclassSlug: 'fey-wanderer', level: 3 }], { wis: 16, cha: 10 }, { name: 'Test Fey Wanderer' })
    const server = fakeServer([mastermind, fey])
    const user = userEvent.setup()
    renderApp(`/c/${mastermind.id}`)
    await user.click(await screen.findByRole('button', { name: 'Features' }, find))
    const card = document.getElementById('subclass-choices')!
    // gaming sets only
    const set = within(card).getByLabelText('Master of Intrigue: a gaming set (1 of 1)')
    expect(within(set).queryByRole('option', { name: "Smith's tools" })).toBeNull()
    await user.selectOptions(set, 'Dice set')
    await user.selectOptions(within(card).getByLabelText('Master of Intrigue: a language (1 of 2)'), 'Elvish')
    await user.selectOptions(within(card).getByLabelText('Master of Intrigue: a language (2 of 2)'), 'Dwarvish')
    const after = await saved(server, mastermind.id, c => (c.featuresChosen.find(f => f.key === 'mastermind-languages')?.value.length ?? 0) === 2)
    expect(after.featuresChosen.find(f => f.key === 'mastermind-gaming-set')?.value).toEqual(['Dice set'])
    cleanup()
    renderApp(`/c/${fey.id}`)
    // Otherworldly Glamour: +3 (WIS) to the four Charisma skills
    const totals = await screen.findAllByTitle('+3 Otherworldly Glamour', undefined, find)
    expect(totals.map(el => el.textContent)).toEqual(['+3', '+3', '+3', '+3'])
  }, SLOW.timeout)

  it('Iron Mind gives WIS saves; with WIS saves already it asks for INT or CHA saves on the Features tab', async () => {
    const plain = makeChar([{ classSlug: 'ranger', subclassSlug: 'gloom-stalker', level: 7 }], { wis: 14 }, { name: 'Test Ranger', saveProficiencies: ['str', 'dex'] })
    const cleric = makeChar([{ classSlug: 'cleric', level: 1 }, { classSlug: 'ranger', subclassSlug: 'gloom-stalker', level: 7 }], { int: 12, wis: 14 }, { name: 'Test Cleric Ranger', saveProficiencies: ['wis', 'cha'] })
    const server = fakeServer([plain, cleric])
    const user = userEvent.setup()
    renderApp(`/c/${plain.id}`)
    const wis = await screen.findByRole('checkbox', { name: 'Wisdom saving throw proficiency' }, find) as HTMLInputElement
    expect(wis.checked && wis.disabled).toBe(true)
    expect(wis.title).toBe('Proficient from Iron Mind')
    await user.click(screen.getByRole('button', { name: 'Features' }))
    expect(document.getElementById('subclass-choices')).toBeNull()
    cleanup()
    renderApp(`/c/${cleric.id}`)
    await user.click(await screen.findByRole('button', { name: 'Features' }, find))
    const card = document.getElementById('subclass-choices')!
    expect(within(card).getByText(/Iron Mind/)).toBeTruthy()
    await user.click(within(card).getByRole('button', { name: 'Intelligence saves' }))
    await saved(server, cleric.id, c => c.featuresChosen.some(f => f.key === 'iron-mind' && f.value[0] === 'int'))
    await user.click(screen.getByRole('button', { name: 'Stats' }))
    const int = screen.getByRole('checkbox', { name: 'Intelligence saving throw proficiency' }) as HTMLInputElement
    expect(int.checked && int.disabled).toBe(true)
  }, SLOW.timeout)

  it('Level Up asks a Samurai who has WIS saves for Elegant Courtier’s pick at 7th level', async () => {
    const char = makeChar([{ classSlug: 'fighter', subclassSlug: 'samurai', level: 6 }], { str: 16, con: 14 }, {
      name: 'Test Samurai', saveProficiencies: ['str', 'con', 'wis'], featuresChosen: [{ key: 'samurai-proficiency', value: ['skill:insight'] }],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}/level-up`)
    const heading = await screen.findByRole('heading', { name: 'Subclass Choices' }, find)
    const card = heading.parentElement!
    expect(within(card).getByText(/Elegant Courtier/)).toBeTruthy()
    await user.click(within(card).getByRole('button', { name: 'Charisma saves' }))
    const apply = screen.getAllByRole('button', { name: 'Apply Level Up' })
    await user.click(apply[apply.length - 1])
    const after = await saved(server, char.id, c => c.classes[0].level === 7)
    expect(after.featuresChosen.find(f => f.key === 'elegant-courtier')?.value).toEqual(['cha'])
  }, SLOW.timeout)

  it('a Knowledge cleric chooses two skills with expertise and two languages on the Features tab', async () => {
    const char = makeChar([{ classSlug: 'cleric', subclassSlug: 'knowledge', level: 1 }], { wis: 16 }, { name: 'Test Cleric' })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Features' }, find))
    const card = document.getElementById('subclass-choices')!
    expect(within(card).getByText('Choices to make')).toBeTruthy()
    await user.click(within(card).getByRole('button', { name: 'Arcana' }))
    await user.click(within(card).getByRole('button', { name: 'History' }))
    // two is all it allows
    expect((within(card).getByRole('button', { name: 'Nature' }) as HTMLButtonElement).disabled).toBe(true)
    await user.selectOptions(within(card).getByLabelText('Blessings of Knowledge: a language (1 of 2)'), 'Draconic')
    await user.selectOptions(within(card).getByLabelText('Blessings of Knowledge: a language (2 of 2)'), 'Celestial')
    const after = await saved(server, char.id, c => (c.featuresChosen.find(f => f.key === 'knowledge-languages')?.value.length ?? 0) === 2)
    expect(after.featuresChosen.find(f => f.key === 'knowledge-skills')?.value).toEqual(['arcana', 'history'])
    expect(within(card).getByText('Your choices')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Stats' }))
    expect((screen.getByRole('checkbox', { name: 'Arcana proficiency' }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('checkbox', { name: 'Arcana expertise' }) as HTMLInputElement).checked).toBe(true)
  }, SLOW.timeout)

  it('Level Up asks a Kensei monk for a third Kensei weapon at 6th level', async () => {
    const char = makeChar([{ classSlug: 'monk', subclassSlug: 'kensei', level: 5 }], { dex: 16, wis: 14 }, {
      name: 'Test Monk', featuresChosen: [{ key: 'kensei-weapons', value: ['Longsword', 'Longbow'] }],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}/level-up`)
    const heading = await screen.findByRole('heading', { name: 'Subclass Choices' }, find)
    const card = heading.parentElement!
    expect(within(card).getByText(/2 of 3, choose 1 more/)).toBeTruthy()
    await user.click(within(card).getByRole('button', { name: 'Rapier' }))
    const apply = screen.getAllByRole('button', { name: 'Apply Level Up' })
    await user.click(apply[apply.length - 1])
    const after = await saved(server, char.id, c => c.classes[0].level === 6)
    expect(after.featuresChosen.find(f => f.key === 'kensei-weapons')?.value).toEqual(['Longsword', 'Longbow', 'Rapier'])
  }, SLOW.timeout)
})

describe('Attacks that features give', () => {
  /** The attack row (table row) whose name is `name` */
  const attackRow = async (name: string) => (await screen.findAllByText(name, undefined, find)).map(el => el.closest('tr')).find(Boolean)!

  it('a Soulknife has Psychic Blades rows, and Sneak Attack shows on them and a rapier but not a club', async () => {
    const char = makeChar([{ classSlug: 'rogue', subclassSlug: 'soulknife', level: 5 }], { dex: 16 }, {
      name: 'Test Soulknife', weaponProficiencies: ['simple', 'rapiers'],
      equipment: [equipped('rapier', 'Rapier', { slot: 'main' }), equipped('club', 'Club')],
    })
    fakeServer([char])
    renderApp(`/c/${char.id}`)
    const blade = await attackRow('Psychic Blade')
    expect(blade.textContent).toContain('+6')   // DEX 3 + proficiency 3
    expect(blade.textContent).toContain('1d6 +3 psychic')
    expect(blade.textContent).toContain('+ 3d6 Sneak Attack')
    expect((await attackRow('Psychic Blade (bonus action)')).textContent).toContain('1d4 +3 psychic')
    expect((await attackRow('Rapier')).textContent).toContain('3d6 Sneak Attack')
    expect((await attackRow('Club')).textContent).not.toContain('Sneak Attack')
    expect((await attackRow('Unarmed Strike')).textContent).not.toContain('Sneak Attack')
    expect(screen.getByText(/once a turn, on a hit with a finesse or ranged weapon/)).toBeTruthy()
  }, SLOW.timeout)

  it('a Path of the Beast barbarian gets the beast’s weapons once raging, and picks the form', async () => {
    const char = makeChar([{ classSlug: 'barbarian', subclassSlug: 'beast', level: 3 }], { str: 16, con: 14 }, { name: 'Test Beast' })
    fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await screen.findByLabelText('Character name', undefined, find)
    expect(screen.queryByText('Bite (Form of the Beast)')).toBeNull()
    await user.click(screen.getByRole('button', { name: /^Rage \(/ }))
    expect((await attackRow('Bite (Form of the Beast)')).textContent).toContain('1d8 +5 piercing')   // STR 3 + Rage 2
    expect(screen.getByText('Tail (Form of the Beast)')).toBeTruthy()
    await user.click(within(screen.getByRole('group', { name: 'Form of the Beast' })).getByRole('button', { name: 'Claws' }))
    expect(screen.queryByText('Bite (Form of the Beast)')).toBeNull()
    expect((await attackRow('Claws (Form of the Beast)')).textContent).toContain('1d6 +5 slashing')
    await user.click(screen.getByRole('button', { name: 'Raging · end' }))
    expect(screen.queryByText('Claws (Form of the Beast)')).toBeNull()
  }, SLOW.timeout)

  it('an Astral Self monk summons the arms with 1 ki and strikes with them using WIS', async () => {
    const char = makeChar([{ classSlug: 'monk', subclassSlug: 'astral-self', level: 3 }], { dex: 14, wis: 16 }, { name: 'Test Astral Monk' })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await screen.findByLabelText('Character name', undefined, find)
    expect(screen.queryByText('Astral Arms')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Astral Arms (1 ki)' }))
    await saved(server, char.id, c => c.classResources['ki-points'] === 2)
    const arms = await attackRow('Astral Arms')
    expect(arms.textContent).toContain('+5')   // WIS 3 + proficiency 2
    expect(arms.textContent).toContain('1d4 +3 force')
    await user.click(screen.getByRole('button', { name: 'Astral Arms · end' }))
    expect(screen.queryByText('Astral Arms')).toBeNull()
  }, SLOW.timeout)

  it('a monk 5’s dagger rolls the Martial Arts d6, and a dedicated longsword becomes a monk weapon', async () => {
    const char = makeChar([{ classSlug: 'monk', level: 5 }], { dex: 16, wis: 14 }, {
      name: 'Test Monk', weaponProficiencies: ['simple', 'shortswords', 'longswords'],
      equipment: [equipped('dagger', 'Dagger', { slot: 'main' }), equipped('longsword', 'Longsword')],
      featuresChosen: [{ key: 'optional-features', value: ['monk:dedicated-weapon'] }],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    const dagger = await attackRow('Dagger')
    expect(dagger.textContent).toContain('1d6 +3 piercing')
    expect(dagger.textContent).toContain('Martial Arts d6')
    expect((await attackRow('Longsword')).textContent).toContain('1d8 slashing')   // STR 10
    await user.click(screen.getByRole('button', { name: 'Features' }))
    await user.selectOptions(await screen.findByLabelText(/Your monk weapon/, undefined, find), 'longsword')
    await saved(server, char.id, c => c.featuresChosen.some(f => f.key === 'dedicated-weapon' && f.value === 'longsword'))
    await user.click(screen.getByRole('button', { name: 'Stats' }))
    const longsword = await attackRow('Longsword')
    expect(longsword.textContent).toContain('1d8 +3 slashing')   // DEX, as a monk weapon
    expect(longsword.textContent).toContain('Monk weapon')
  }, SLOW.timeout)

  it('Blessing of the Forge puts +1 on a nonmagical weapon until the next long rest', async () => {
    const char = makeChar([{ classSlug: 'cleric', subclassSlug: 'forge', level: 1 }], { str: 14, wis: 16 }, {
      name: 'Test Forge Cleric', weaponProficiencies: ['simple'], equipment: [equipped('mace', 'Mace', { slot: 'main' })],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    expect((await attackRow('Mace')).textContent).toContain('1d6 +2 bludgeoning')
    await user.click(screen.getByRole('button', { name: 'Features' }))
    await user.click(await screen.findByRole('button', { name: 'Bless it' }, find))
    await saved(server, char.id, c => c.classResources['blessing-of-the-forge'] === 0 && c.featuresChosen.some(f => f.key === 'forge-blessing'))
    expect(screen.getByText(/is blessed: \+1 to attack and damage rolls/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Stats' }))
    const mace = await attackRow('Mace')
    expect(mace.textContent).toContain('+5')   // STR 2 + proficiency 2 + 1
    expect(mace.textContent).toContain('1d6 +3 bludgeoning')
    expect(mace.textContent).toContain('Blessing of the Forge')
    await user.click(screen.getByRole('button', { name: 'Long Rest' }))
    await user.click(screen.getByRole('button', { name: 'Begin Long Rest' }))
    const after = await saved(server, char.id, c => !c.featuresChosen.some(f => f.key === 'forge-blessing'))
    expect(after.classResources['blessing-of-the-forge']).toBe(1)
  }, SLOW.timeout)

  it('an Armorer picks the Infiltrator model and gets the Lightning Launcher in armor', async () => {
    const char = makeChar([{ classSlug: 'artificer', subclassSlug: 'armorer', level: 3 }], { int: 16, dex: 12 }, {
      name: 'Test Armorer', equipment: [equipped('chain-mail', 'Chain Mail')],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await attackRow('Thunder Gauntlets')
    await user.click(screen.getByRole('button', { name: 'Features' }))
    await user.click(within(document.getElementById('subclass-choices')!).getByRole('button', { name: 'Infiltrator' }))
    await saved(server, char.id, c => c.featuresChosen.some(f => f.key === 'armorer-model' && f.value[0] === 'infiltrator'))
    await user.click(screen.getByRole('button', { name: 'Stats' }))
    const launcher = await attackRow('Lightning Launcher')
    expect(launcher.textContent).toContain('1d6 +3 lightning')
    expect(launcher.textContent).toContain('+ 1d6 lightning')
    expect(screen.queryByText('Thunder Gauntlets')).toBeNull()
  }, SLOW.timeout)
})

describe('Notes: campaign board', () => {
  it('saves a note’s new colour, and deletes a note cleanly', async () => {
    const char = wizard(1)
    const server = fakeServer([char])
    const warn = vi.spyOn(console, 'error')
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Notes' }, find))
    await user.click(await screen.findByRole('button', { name: /New Board/ }))
    await user.click(await screen.findByRole('button', { name: /Add Note/ }))
    const notesOf = (c = server.characters.get(char.id)!) => c.campaignBoard?.boards.flatMap(b => b.notes) ?? []
    await saved(server, char.id, c => notesOf(c).length === 1)
    await user.click(screen.getAllByRole('button', { name: 'pink note' })[0])
    await saved(server, char.id, c => notesOf(c)[0]?.color === 'pink')
    await user.click(screen.getByRole('button', { name: 'Delete note' }))
    await saved(server, char.id, c => notesOf(c).length === 0)
    expect(warn.mock.calls.filter(call => String(call[0]).includes('while rendering a different component'))).toEqual([])
    warn.mockRestore()
  }, SLOW.timeout)
})

describe('Vault: Recently deleted', () => {
  it('a deleted character can be brought back, or deleted for good', async () => {
    const char = wizard(1)
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp('/')
    await user.click(await screen.findByRole('button', { name: 'More actions for Test Wizard' }, find))
    await user.click(screen.getByRole('menuitem', { name: /^Delete/ }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(server.characters.has(char.id)).toBe(false))
    await user.click(await screen.findByText(/Recently deleted \(1\)/))
    await user.click(screen.getByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(server.characters.get(char.id)?.name).toBe('Test Wizard'))
    // delete again, then for good: the history goes too
    await user.click(await screen.findByRole('button', { name: 'More actions for Test Wizard' }))
    await user.click(screen.getByRole('menuitem', { name: /^Delete/ }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await user.click(await screen.findByText(/Recently deleted \(1\)/))
    await user.click(screen.getByRole('button', { name: 'Delete forever' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete forever' }))
    await waitFor(() => expect(server.snapshots).toEqual([]))
  }, SLOW.timeout)
})

describe('Vault: files that couldn’t be loaded', () => {
  it('a damaged character comes back from History, and a second file of one moves into History', async () => {
    const char = wizard(1)
    const server = fakeServer([])
    const lastVersion = { stamp: 's0001', savedAt: '2026-11-17T12:00:01.000Z', label: 'Before level 2' }
    server.snapshots.push({ id: char.id, ...lastVersion, character: char })
    server.problems.push({ kind: 'unreadable', file: `Test_Wizard_${char.id.slice(0, 8)}.json`, id: char.id, name: char.name, lastVersion })
    const user = userEvent.setup()
    renderApp('/')
    expect((await screen.findByText(/isn’t whole/, undefined, find)).textContent).toMatch(/cut off/)
    await user.click(screen.getByRole('button', { name: /Bring back the version from/ }))
    await waitFor(() => expect(server.characters.get(char.id)?.name).toBe('Test Wizard'))
    expect(server.problems).toEqual([])
    cleanup()

    // A sync service's copy beside the character's file
    const file = `Test_Wizard_${char.id.slice(0, 8)} 2.json`
    server.problems.push({ kind: 'copy', file, id: char.id, name: char.name, mainFile: `Test_Wizard_${char.id.slice(0, 8)}.json`, character: { ...char, hp: { current: 3, temp: 0 } } })
    renderApp('/')
    expect(await screen.findByText(/a second file of this character/, undefined, find)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Move to History' }))
    await waitFor(() => expect(server.problems).toEqual([]))
    expect(server.snapshots.find(s => s.label === `Extra copy (${file})`)?.character.hp.current).toBe(3)
  }, SLOW.timeout)
})

describe('Vault cards', () => {
  it('show each character’s numbers as the sheet works them out, and open the sheet', async () => {
    const char = wizard(3, {
      hp: { current: 9, temp: 2 }, conditions: ['Poisoned'],
      equipment: [equipped('cloak-of-protection', 'Cloak of Protection', { slot: 'cloak', attuned: true })],
    })
    fakeServer([char])
    const user = userEvent.setup()
    renderApp('/')
    const card = (await screen.findByText('Test Wizard', undefined, find)).closest('.card') as HTMLElement
    const stat = (label: string) => within(card).getByText(label).nextElementSibling!.textContent
    expect(stat('AC')).toBe('13')            // 10 + DEX 2 + the cloak's 1
    expect(stat('Spell DC')).toBe('13')      // 8 + proficiency 2 + INT 3
    expect(within(card).getByText('Poisoned')).toBeTruthy()
    expect(within(card).getByText(/\+2 temp/)).toBeTruthy()
    await user.click(within(card).getByRole('button', { name: 'Open' }))
    expect(((await screen.findByLabelText('Character name', undefined, find)) as HTMLInputElement).value).toBe('Test Wizard')
  }, SLOW.timeout)
})

describe('Settings: restore a backup', () => {
  it('brings back what is missing and never overwrites', async () => {
    const same = wizard(1, { name: 'Same Sam' })
    const changed = wizard(1, { name: 'Changed Cass' })
    const gone = wizard(2, { name: 'Gone Gwen' })
    const server = fakeServer([same, { ...changed, hp: { current: 1, temp: 0 } }])
    const mine = { slug: 'lucky-coin', name: 'Lucky Coin', type: 'Wondrous Item', rarity: 'Common' }
    server.homebrew.items.push(mine)
    // The backup: Sam as he is, Cass as she was, Gwen (not here any more) with two earlier versions,
    // a homebrew entry the app lacks and an older Lucky Coin
    const { default: JSZip } = await import('jszip')
    const zip = new JSZip()
    zip.file('homebrew.json', JSON.stringify({ items: [{ ...mine, rarity: 'Rare' }, { slug: 'old-map', name: 'Old Map', type: 'Wondrous Item', rarity: 'Common' }], spells: [] }))
    for (const c of [same, changed, gone]) zip.file(`characters/${c.name.replace(/ /g, '_')}_${c.id.slice(0, 8)}.json`, JSON.stringify(c))
    for (const stamp of ['2026-11-01T10-00-00-000Z', '2026-11-02T10-00-00-000Z']) {
      zip.file(`characters/.history/${gone.id}/${stamp}.json`, JSON.stringify({ label: 'Start of a session', savedAt: '2026-11-01T10:00:00.000Z', character: gone }))
    }
    const file = new File([await zip.generateAsync({ type: 'arraybuffer' })], 'backup.zip', { type: 'application/zip' })

    const user = userEvent.setup()
    renderApp('/settings')
    await user.upload(await screen.findByLabelText('Backup to restore', undefined, find), file)
    expect(await screen.findByText('Backup restored', undefined, find)).toBeTruthy()

    expect(server.characters.get(gone.id)?.name).toBe('Gone Gwen')
    expect(server.characters.get(changed.id)?.hp.current).toBe(1)                    // yours untouched
    expect([...server.characters.values()].filter(c => c.name === 'Changed Cass')).toHaveLength(2)   // the backup's beside it
    expect(server.characters.size).toBe(4)
    expect(server.homebrew.items.find(i => i.slug === 'lucky-coin')?.rarity).toBe('Common')     // yours kept
    expect(server.homebrew.items.map(i => i.slug).sort()).toEqual(['lucky-coin', 'old-map'])
    expect(server.snapshots.filter(sn => sn.id === gone.id)).toHaveLength(2)
    expect(screen.getByText(/1 character brought back \(Gone Gwen\)/)).toBeTruthy()
    expect(screen.getByText(/Kept your version of Lucky Coin/)).toBeTruthy()
  }, SLOW.timeout)

  it('stops, writing over nothing, when your homebrew can’t be read', async () => {
    const server = fakeServer([])
    server.homebrew.items.push({ slug: 'lucky-coin', name: 'Lucky Coin', type: 'Wondrous Item', rarity: 'Common' })
    server.failHomebrewRead = 'EACCES'
    const { default: JSZip } = await import('jszip')
    const zip = new JSZip()
    zip.file('homebrew.json', JSON.stringify({ items: [{ slug: 'lucky-coin', name: 'Lucky Coin', type: 'Wondrous Item', rarity: 'Rare' }] }))
    const file = new File([await zip.generateAsync({ type: 'arraybuffer' })], 'backup.zip', { type: 'application/zip' })
    const user = userEvent.setup()
    renderApp('/settings')
    await user.upload(await screen.findByLabelText('Backup to restore', undefined, find), file)
    expect(await screen.findByText(/The restore stopped part way: the computer won’t let the app change its files/, undefined, find)).toBeTruthy()
    expect(server.homebrew.items[0].rarity).toBe('Common')
  }, SLOW.timeout)
})

describe('Homebrew', () => {
  it('adds an item and edits it', async () => {
    const server = fakeServer([])
    const user = userEvent.setup()
    renderApp('/homebrew')
    const nameInput = () => screen.getByText('Name', { selector: 'label' }).parentElement!.querySelector('input')!
    await screen.findByRole('button', { name: 'Add Item' }, find)
    await user.type(nameInput(), 'Lucky Coin')
    await user.click(screen.getByRole('button', { name: 'Add Item' }))
    await waitFor(() => expect(server.homebrew.items.map(i => i.name)).toEqual(['Lucky Coin']))
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await user.clear(nameInput())
    await user.type(nameInput(), 'Very Lucky Coin')
    await user.click(screen.getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(server.homebrew.items.map(i => [i.name, i.slug])).toEqual([['Very Lucky Coin', 'lucky-coin']]))
  }, SLOW.timeout)

  it('a homebrew weapon gets heavy, reach, a thrown range, a magic bonus and extra damage, saved as the sheet reads them', async () => {
    const server = fakeServer([])
    const user = userEvent.setup()
    renderApp('/homebrew')
    await screen.findByRole('button', { name: 'Add Item' }, find)
    await user.type(screen.getByLabelText('Name'), 'Storm Spear')
    await user.selectOptions(screen.getByDisplayValue('Wondrous Item'), 'Weapon')
    await user.click(screen.getByRole('button', { name: /Weapon Stats/ }))
    await user.click(screen.getByRole('checkbox', { name: 'This item has weapon stats' }))
    await user.clear(screen.getByLabelText('Damage Die (e.g. 1d8)'))
    await user.type(screen.getByLabelText('Damage Die (e.g. 1d8)'), '1d8')
    await user.selectOptions(screen.getByLabelText('Damage Type'), 'piercing')
    for (const box of ['Heavy', 'Reach', 'Thrown']) await user.click(screen.getByRole('checkbox', { name: box }))
    await user.type(screen.getByLabelText('Range (feet)'), '20/60')
    await user.type(screen.getByLabelText('Magic bonus'), '1')
    await user.click(screen.getByRole('button', { name: '+ Add extra damage' }))
    await user.type(screen.getByLabelText('Extra damage dice'), '1d6')
    await user.selectOptions(screen.getByLabelText('Extra damage type'), 'lightning')
    await user.click(screen.getByRole('button', { name: 'Add Item' }))
    await waitFor(() => expect(server.homebrew.items).toHaveLength(1))
    expect(server.homebrew.items[0]).toMatchObject({
      weaponStats: { damage: '1d8', damageType: 'piercing', heavy: true, reach: true, thrown: true, range: '20/60' },
      weaponBonus: 1, extraDamage: [{ dice: '1d6', type: 'lightning' }],
    })
  }, SLOW.timeout)

  it('a homebrew race can give innate spells: from a level, once a long rest, with an ability', async () => {
    const server = fakeServer([])
    const user = userEvent.setup()
    renderApp('/homebrew')
    await user.click(await screen.findByRole('button', { name: /^Races/ }, find))
    await user.type(await screen.findByLabelText('Name'), 'Stormborn')
    await user.click(screen.getByRole('button', { name: '+ Add a spell' }))
    await user.type(screen.getByLabelText('Spell'), 'Thunderwave')
    await user.selectOptions(screen.getByLabelText('From level'), '3')
    await user.selectOptions(screen.getByLabelText('Uses'), 'lr')
    await user.selectOptions(screen.getByLabelText('Spellcasting ability'), 'cha')
    await user.click(screen.getByRole('button', { name: 'Add Race' }))
    await waitFor(() => expect(server.homebrew.races).toHaveLength(1))
    expect(server.homebrew.races[0].grantedSpells).toEqual([{ slug: 'thunderwave', name: 'Thunderwave', level: 1, minLevel: 3, usesPerLongRest: 1, ability: 'cha' }])
  }, SLOW.timeout)

  it('importing a pack adds what’s new and keeps your version of anything that differs', async () => {
    const server = fakeServer([])
    server.homebrew.items.push({ slug: 'pistol', name: 'Pistol', type: 'Weapon', rarity: 'Common', description: 'mine' })
    const pack = { items: [{ slug: 'pistol', name: 'Pistol', type: 'Weapon', rarity: 'Rare', description: 'theirs' }, { slug: 'old-map', name: 'Old Map', type: 'Wondrous Item', rarity: 'Common' }], spells: [] }
    const user = userEvent.setup()
    const { container } = renderApp('/homebrew')
    await screen.findByRole('button', { name: 'Add Item' }, find)
    await user.upload(container.querySelector('input[type=file][accept=".json"]') as HTMLInputElement,
      new File([JSON.stringify(pack)], 'pack.json', { type: 'application/json' }))
    expect(await screen.findByText(/Imported 1 entry: Old Map\. Kept your version of Pistol/)).toBeTruthy()
    expect(server.homebrew.items.find(i => i.slug === 'pistol')?.description).toBe('mine')
    expect(server.homebrew.items.map(i => i.slug).sort()).toEqual(['old-map', 'pistol'])
  }, SLOW.timeout)

  it('when your homebrew can’t be read, says why and imports nothing over it', async () => {
    const server = fakeServer([])
    server.homebrew.items.push({ slug: 'pistol', name: 'Pistol', type: 'Weapon', rarity: 'Common', description: 'mine' })
    server.failHomebrewRead = 'EACCES'
    const user = userEvent.setup()
    const { container } = renderApp('/homebrew')
    expect((await screen.findByRole('alert', undefined, find)).textContent).toMatch(/Couldn’t read your homebrew: the computer won’t let/)
    await user.upload(container.querySelector('input[type=file][accept=".json"]') as HTMLInputElement,
      new File([JSON.stringify({ items: [{ slug: 'pistol', name: 'Pistol', type: 'Weapon', rarity: 'Rare', description: 'theirs' }] })], 'pack.json', { type: 'application/json' }))
    expect(server.homebrew.items).toEqual([expect.objectContaining({ description: 'mine' })])
  }, SLOW.timeout)

  it('won’t overwrite another entry with the same ID, and changing an ID leaves one copy', async () => {
    const server = fakeServer([])
    server.homebrew.items.push({ slug: 'pistol', name: 'Pistol', type: 'Weapon', rarity: 'Common', description: 'mine' })
    const user = userEvent.setup()
    renderApp('/homebrew')
    const nameInput = () => screen.getByText('Name', { selector: 'label' }).parentElement!.querySelector('input')!
    await screen.findByRole('button', { name: 'Add Item' }, find)
    await user.type(nameInput(), 'Pistol')
    await user.click(screen.getByRole('button', { name: 'Add Item' }))
    expect(await screen.findByText(/already a homebrew entry with the ID “pistol”/)).toBeTruthy()
    expect(server.homebrew.items).toHaveLength(1)
    expect(server.homebrew.items[0].description).toBe('mine')
    // edit the real one and give it a new ID
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: 'change' }))
    const idInput = screen.getByLabelText('ID')
    await user.clear(idInput)
    await user.type(idInput, 'flintlock')
    await user.click(screen.getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(server.homebrew.items.map(i => i.slug)).toEqual(['flintlock']))
  }, SLOW.timeout)
})

describe('Level Up', () => {
  it('saves the new level and keeps a snapshot from before', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 1 }], { str: 16, con: 14 }, { name: 'Test Fighter', hp: { current: 12, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}/level-up`)
    const apply = await screen.findAllByRole('button', { name: 'Apply Level Up' }, find)
    await user.click(apply[apply.length - 1])
    const after = await saved(server, char.id, c => c.classes[0].level === 2)
    expect(after.classes[0].level).toBe(2)
    expect(server.snapshots.map(sn => [sn.id, sn.label])).toEqual([[char.id, 'Before level 2']])
  }, SLOW.timeout)

  it('a spent pool gains what its maximum does: Ki 2 of 4 becomes 3 of 5', async () => {
    const char = makeChar([{ classSlug: 'monk', subclassSlug: 'open-hand', level: 4 }], { dex: 16, wis: 14, con: 12 }, { name: 'Test Monk', hp: { current: 20, temp: 0 }, classResources: { 'ki-points': 2 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}/level-up`)
    const apply = await screen.findAllByRole('button', { name: 'Apply Level Up' }, find)
    await user.click(apply[apply.length - 1])
    const after = await saved(server, char.id, c => c.classes[0].level === 5)
    expect(after.classResources['ki-points']).toBe(3)
  }, SLOW.timeout)

  it('keeps a change made on the sheet just before opening Level Up', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 1, hitDieRolls: [10] }], { str: 16, con: 14 },
      { name: 'Test Fighter', hp: { current: 12, temp: 0 }, armorProficiencies: ['light'], weaponProficiencies: ['simple'], languages: ['Common'] })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    // Take 5 damage and go straight to Level Up, inside the sheet's save delay
    await user.type(await screen.findByLabelText(/Amount to damage/, undefined, find), '5')
    await user.click(screen.getByRole('button', { name: /^Damage/ }))
    await user.click(screen.getByRole('link', { name: 'Level Up' }))
    const apply = await screen.findAllByRole('button', { name: 'Apply Level Up' }, find)
    await user.click(apply[apply.length - 1])
    const after = await saved(server, char.id, c => c.classes[0].level === 2)
    await new Promise(r => setTimeout(r, 1000))   // nothing older lands afterwards
    expect(server.characters.get(char.id)!.classes[0].level).toBe(2)
    // 12 - 5 = 7, then the level's hit points (6 + CON 2) on top
    expect(after.hp.current).toBe(7 + 8)
  }, SLOW.timeout)

  it('takes a hit point roll that was cleared and retyped, and won’t apply without one', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 1, hitDieRolls: [10] }], { str: 16, con: 14 }, { name: 'Test Fighter', hp: { current: 12, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}/level-up`)
    await user.click(await screen.findByRole('radio', { name: 'Roll manually' }, find))
    expect(screen.getByText('⚠ Enter your hit point roll.')).toBeTruthy()
    const roll = screen.getByLabelText('Your roll (1–10)')
    await user.type(roll, '7')
    // Clearing the box used to put 1 in it, so typing 5 made 15 (saved as 10)
    await user.clear(roll)
    await user.type(roll, '5')
    const apply = screen.getAllByRole('button', { name: 'Apply Level Up' })
    await user.click(apply[apply.length - 1])
    const after = await saved(server, char.id, c => c.classes[0].level === 2)
    expect(after.classes[0].hitDieRolls).toEqual([10, 5])
    expect(after.hp.current).toBe(12 + 5 + 2)
  }, SLOW.timeout)

  it('warns when multiclassing without the PHB’s ability scores, and still applies', async () => {
    const char = makeChar([{ classSlug: 'wizard', level: 1 }], { int: 10, str: 10, con: 14 }, { name: 'Test Wizard', hp: { current: 8, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}/level-up`)
    await user.click(await screen.findByText('Multiclass into a new class...', undefined, find))
    await user.click(screen.getByRole('radio', { name: /Barbarian/ }))
    // Both sides of the rule: the class you have and the one you're taking
    const note = screen.getByText(/Multiclassing needs 13/)
    expect(note.textContent).toMatch(/Wizard needs INT 13 \(you have INT 10\)/)
    expect(note.textContent).toMatch(/Barbarian needs STR 13 \(you have STR 10\)/)
    const apply = screen.getAllByRole('button', { name: 'Apply Level Up' })
    await user.click(apply[apply.length - 1])
    const after = await saved(server, char.id, c => c.classes.length === 2)
    expect(after.classes.map(c => [c.classSlug, c.level])).toEqual([['wizard', 1], ['barbarian', 1]])
  }, SLOW.timeout)

  it('says so when the level-up can’t be saved, and stays on the page', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 1 }], { str: 16, con: 14 }, { name: 'Test Fighter', hp: { current: 12, temp: 0 } })
    const server = fakeServer([char])
    server.failSaves = true
    const user = userEvent.setup()
    renderApp(`/c/${char.id}/level-up`)
    const apply = await screen.findAllByRole('button', { name: 'Apply Level Up' }, find)
    await user.click(apply[apply.length - 1])
    expect((await screen.findByRole('alert')).textContent).toMatch(/Couldn’t save the level-up/)
    expect(server.characters.get(char.id)!.classes[0].level).toBe(1)
  }, SLOW.timeout)
})

describe('Creator', () => {
  it('won’t move on until each step is done, then builds the character', async () => {
    const server = fakeServer([])
    const user = userEvent.setup()
    renderApp('/new')
    const next = async () => user.click(screen.getByRole('button', { name: 'Next' }))

    await screen.findAllByRole('button', { name: /^Human\b/ }, find)
    await next()
    expect(screen.getByText(/Select a race\./)).toBeTruthy()
    await user.click(screen.getAllByRole('button', { name: /^Human\b/ })[0])
    await next()

    await user.click((await screen.findAllByRole('button', { name: /^Barbarian\b/ }))[0])
    await next()

    await user.click((await screen.findAllByRole('button', { name: /^Acolyte\b/ }))[0])
    await next()

    // Standard array, highest first
    const selects = (await screen.findAllByRole('combobox')).filter(s => within(s).queryByRole('option', { name: '15' }))
    for (const [i, v] of ['15', '14', '13', '12', '10', '8'].entries()) {
      const current = (await screen.findAllByRole('combobox')).filter(s => s.closest('.grid') === selects[0].closest('.grid'))
      await user.selectOptions(current[i], v)
    }
    await next()

    await user.click(await screen.findByRole('checkbox', { name: /^Athletics/ }))
    await user.click(screen.getByRole('checkbox', { name: /^Intimidation/ }))
    await next()

    await next()   // Equipment: the defaults need no picks

    await user.type(await screen.findByPlaceholderText(/Thalindra/), 'Test Barbarian')
    await next()

    // The review says what the character starts with: d12 + CON 2 (13 + Human's +1)
    expect((await screen.findByText(/Hit points:/)).closest('div')!.textContent).toMatch(/Hit points: 14 \(d12\)/)
    await user.click(await screen.findByRole('button', { name: 'Create Character' }))
    await waitFor(() => expect(server.characters.size).toBe(1), { timeout: 4000 })
    const made = [...server.characters.values()][0]
    expect(made.name).toBe('Test Barbarian')
    expect(made.classes).toMatchObject([{ classSlug: 'barbarian', level: 1 }])
    expect(made.abilityScores.str).toBe(16)   // 15 + Human's +1
    expect(made.hp.current).toBe(14)
    expect(made.skillProficiencies).toEqual(expect.arrayContaining(['athletics', 'intimidation', 'insight', 'religion']))
  }, 30000)

  it('a half-elf can trade Skill Versatility for a High Elf heritage cantrip', async () => {
    const server = fakeServer([])
    const user = userEvent.setup()
    renderApp('/new')
    const next = async () => user.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findAllByRole('button', { name: /^Half-Elf\b/ }, find)
    await waitFor(async () => {
      await user.click(screen.getAllByRole('button', { name: /^Half-Elf\b/ })[0])
      expect(screen.getByRole('button', { name: /^Standard Half-Elf/ })).toBeTruthy()
    }, find)
    // Standard: two skills of choice. The variant says what it costs, and the skills go
    expect(screen.getByText(/Race Skill Proficiencies/)).toBeTruthy()
    const cantrip = screen.getByRole('button', { name: /^Cantrip/ })
    expect(cantrip.textContent).toMatch(/You give up.*Skill Versatility: two skills of your choice/)
    await user.click(cantrip)
    expect(cantrip.getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText(/Race Skill Proficiencies/)).toBeNull()
    await user.click(screen.getByRole('checkbox', { name: 'Strength' }))
    await user.click(screen.getByRole('checkbox', { name: 'Constitution' }))
    await next()
    expect(screen.getByText(/Choose your Half-Elf cantrip\./)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Fire Bolt' }))
    await next()

    await user.click((await screen.findAllByRole('button', { name: /^Barbarian\b/ }))[0])
    await next()
    await user.click((await screen.findAllByRole('button', { name: /^Acolyte\b/ }))[0])
    await next()
    const selects = (await screen.findAllByRole('combobox')).filter(s => within(s).queryByRole('option', { name: '15' }))
    for (const [i, v] of ['15', '14', '13', '12', '10', '8'].entries()) {
      const current = (await screen.findAllByRole('combobox')).filter(s => s.closest('.grid') === selects[0].closest('.grid'))
      await user.selectOptions(current[i], v)
    }
    await next()
    await user.click(await screen.findByRole('checkbox', { name: /^Athletics/ }))
    await user.click(screen.getByRole('checkbox', { name: /^Intimidation/ }))
    await next()
    await next()
    await user.type(await screen.findByPlaceholderText(/Thalindra/), 'Test Half-Elf')
    await next()
    expect(screen.getByText(/Half-Elf · Cantrip/)).toBeTruthy()
    await user.click(await screen.findByRole('button', { name: 'Create Character' }))
    await waitFor(() => expect(server.characters.size).toBe(1), { timeout: 4000 })
    const made = [...server.characters.values()][0]
    expect(made.featuresChosen).toEqual(expect.arrayContaining([{ key: 'race-variant-half-elf', value: 'cantrip' }]))
    expect(made.spells).toEqual(expect.arrayContaining([expect.objectContaining({ spellSlug: 'fire-bolt', classSlug: 'wizard', grantedBy: 'race:half-elf' })]))
    expect(made.abilityScores).toMatchObject({ str: 16, con: 14, cha: 10 })   // the half-elf's +1s and +2 CHA
    expect(made.skillProficiencies.sort()).toEqual(['athletics', 'insight', 'intimidation', 'religion'])
  }, 30000)

  it('doesn’t offer a High Elf wizard the bonus cantrip again in the class list', async () => {
    fakeServer([])
    const user = userEvent.setup()
    renderApp('/new')
    await screen.findAllByRole('button', { name: /^Elf\b/ }, find)
    // The race cards are drawn again as the reference data finishes loading, so click until it takes
    await waitFor(async () => {
      await user.click(screen.getAllByRole('button', { name: /^Elf\b/ })[0])
      expect(screen.getByRole('button', { name: /^High Elf/ })).toBeTruthy()
    }, find)
    await user.click(screen.getByRole('button', { name: /^High Elf/ }))
    await user.click(await screen.findByRole('button', { name: 'Booming Blade' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click((await screen.findAllByRole('button', { name: /^Wizard\b/ }))[0])
    // It was offered here too, so picking it again wasted one of the wizard's three
    await screen.findByRole('checkbox', { name: 'Fire Bolt' })
    expect(screen.queryByRole('checkbox', { name: 'Booming Blade' })).toBeNull()
  }, SLOW.timeout)
})

describe('Race variants on the sheet', () => {
  it('a Drow Magic half-elf has the drow spells and the variant on the Features tab', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 5 }], { str: 16, cha: 14 }, {
      name: 'Test Half-Elf', raceSlug: 'half-elf', hp: { current: 40, temp: 0 },
      featuresChosen: [{ key: 'race-variant-half-elf', value: 'drow-magic' }],
    })
    fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Features' }, find))
    expect(await screen.findByText('Variant: Drow Magic')).toBeTruthy()
    expect(screen.queryByText(/^Skill Versatility/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Spells' }))
    const rows = [...document.querySelectorAll<HTMLElement>('[data-spell-key]')].filter(r => !r.dataset.spellKey!.startsWith('lib:')).map(r => r.textContent)
    for (const spell of ['Dancing Lights', 'Faerie Fire', 'Darkness']) expect(rows.some(t => t!.includes(spell))).toBe(true)
  }, SLOW.timeout)

  it('a Winged tiefling flies 30 ft, but not in heavy armor', async () => {
    const tiefling = (equipment: ReturnType<typeof equipped>[] = []) => makeChar([{ classSlug: 'fighter', level: 3 }], { str: 16 }, {
      name: 'Test Tiefling', raceSlug: 'tiefling', subraceSlug: 'asmodeus', hp: { current: 28, temp: 0 }, equipment,
      featuresChosen: [{ key: 'race-variant-tiefling-legacy', value: 'winged' }],
    })
    const light = tiefling()
    fakeServer([light])
    renderApp(`/c/${light.id}`)
    expect((await screen.findAllByTitle(/Fly 30ft/, undefined, find)).length).toBeGreaterThan(0)
    cleanup()
    const plate = tiefling([equipped('plate', 'Plate')])
    fakeServer([plate])
    renderApp(`/c/${plate.id}`)
    await screen.findByLabelText('Character name', undefined, find)
    expect(screen.queryAllByTitle(/Fly 30ft/)).toEqual([])
  }, SLOW.timeout)
})

describe('Dragonmarks, Fizban’s dragonborn and race choices', () => {
  it('a chromatic dragonborn breathes PB times a long rest, and a short rest doesn’t bring it back', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 5 }], { str: 16, con: 14 }, {
      name: 'Test Dragonborn', raceSlug: 'dragonborn', hp: { current: 44, temp: 0 },
      featuresChosen: [{ key: 'dragonborn-ancestry', value: 'red' }, { key: 'race-variant-dragonborn', value: 'chromatic' }],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    const row = (await screen.findAllByText('Breath Weapon', undefined, find))[0].closest('tr')!
    // 2d10 from 5th level; DC 8 + CON 2 + PB 3; three uses
    expect(row.textContent).toMatch(/DC 13 DEX save/)
    expect(row.textContent).toMatch(/2d10 fire/)
    expect(row.textContent).toMatch(/3\/3 left/)
    await user.click(within(row).getAllByRole('button', { name: 'Mark Used' })[0])  // shown twice in jsdom: under the name (phones) and in Notes
    await saved(server, char.id, c => c.classResources['breath-weapon-used'] === 1)
    await user.click(screen.getByRole('button', { name: 'Short Rest' }))
    await user.click(screen.getByRole('button', { name: 'Finish Rest' }))
    const rested = await saved(server, char.id, c => c.classResources['action-surge'] !== undefined)
    expect(rested.classResources['breath-weapon-used']).toBe(1)
    await user.click(screen.getByRole('button', { name: 'Long Rest' }))
    await user.click(screen.getByRole('button', { name: 'Begin Long Rest' }))
    await saved(server, char.id, c => c.classResources['breath-weapon-used'] === 0)
  }, SLOW.timeout)

  it('a kobold must choose a Kobold Legacy; Draconic Sorcery gives a sorcerer cantrip', async () => {
    const server = fakeServer([])
    const user = userEvent.setup()
    renderApp('/new')
    const next = async () => user.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findAllByRole('button', { name: /^Kobold\b/ }, find)
    await waitFor(async () => {
      await user.click(screen.getAllByRole('button', { name: /^Kobold\b/ })[0])
      expect(screen.getByRole('button', { name: /^Draconic Sorcery/ })).toBeTruthy()
    }, find)
    // A choice the race always makes: no "Standard Kobold" to keep
    expect(screen.queryByRole('button', { name: /^Standard Kobold/ })).toBeNull()
    await next()
    expect(screen.getByText(/Choose your Kobold Legacy\./)).toBeTruthy()
    expect(screen.getByText(/Choose where your race’s \+2 and \+1 go\./)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /^Draconic Sorcery/ }))
    await user.click(screen.getByRole('button', { name: 'Fire Bolt' }))
    await user.click(screen.getAllByRole('button', { name: /^Dexterity/ })[0])
    await user.click(screen.getAllByRole('button', { name: /^Constitution/ })[1])
    // Draconic Sorcery's cantrip is cast with INT, WIS or CHA as the player picks
    await next()
    expect(screen.getByText(/Choose the ability your race’s spells are cast with\./)).toBeTruthy()
    const abilities = screen.getByRole('heading', { name: 'Spellcasting Ability' }).parentElement as HTMLElement
    await user.click(within(abilities).getByRole('button', { name: /^Wisdom/ }))
    await next()

    await user.click((await screen.findAllByRole('button', { name: /^Barbarian\b/ }))[0])
    await next()
    await user.click((await screen.findAllByRole('button', { name: /^Acolyte\b/ }))[0])
    await next()
    const selects = (await screen.findAllByRole('combobox')).filter(s => within(s).queryByRole('option', { name: '15' }))
    for (const [i, v] of ['15', '14', '13', '12', '10', '8'].entries()) {
      const current = (await screen.findAllByRole('combobox')).filter(s => s.closest('.grid') === selects[0].closest('.grid'))
      await user.selectOptions(current[i], v)
    }
    await next()
    await user.click(await screen.findByRole('checkbox', { name: /^Athletics/ }))
    await user.click(screen.getByRole('checkbox', { name: /^Intimidation/ }))
    await next()
    await next()
    await user.type(await screen.findByPlaceholderText(/Thalindra/), 'Test Kobold')
    await next()
    await user.click(await screen.findByRole('button', { name: 'Create Character' }))
    await waitFor(() => expect(server.characters.size).toBe(1), { timeout: 4000 })
    const made = [...server.characters.values()][0]
    expect(made.featuresChosen).toEqual(expect.arrayContaining([{ key: 'race-variant-kobold', value: 'draconic-sorcery' }, { key: 'race-spell-ability', value: 'wis' }]))
    expect(made.spells).toEqual(expect.arrayContaining([expect.objectContaining({ spellSlug: 'fire-bolt', classSlug: 'sorcerer', grantedBy: 'race:kobold' })]))
    expect(made.abilityScores).toMatchObject({ dex: 16, con: 14 })   // 14 + 2 and 13 + 1
  }, 30000)

  it('a dhampir chooses Small or Medium in the Creator, and the size is saved', async () => {
    const server = fakeServer([])
    const user = userEvent.setup()
    renderApp('/new')
    const next = async () => user.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findAllByRole('button', { name: /^Dhampir\b/ }, find)
    await waitFor(async () => {
      await user.click(screen.getAllByRole('button', { name: /^Dhampir\b/ })[0])
      expect(screen.getByRole('heading', { name: 'Size' })).toBeTruthy()
    }, find)
    await next()
    expect(screen.getByText(/Choose your size \(Small or Medium\)\./)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /^Small$/ }))
    await user.click(screen.getAllByRole('button', { name: /^Dexterity/ })[0])
    await user.click(screen.getAllByRole('button', { name: /^Constitution/ })[1])
    // Ancestral Legacy: two skills of your choice when the lineage is taken at creation
    await user.click(screen.getByRole('checkbox', { name: 'Stealth' }))
    await user.click(screen.getByRole('checkbox', { name: 'Perception' }))
    await next()

    await user.click((await screen.findAllByRole('button', { name: /^Barbarian\b/ }))[0])
    await next()
    await user.click((await screen.findAllByRole('button', { name: /^Acolyte\b/ }))[0])
    await next()
    const selects = (await screen.findAllByRole('combobox')).filter(s => within(s).queryByRole('option', { name: '15' }))
    for (const [i, v] of ['15', '14', '13', '12', '10', '8'].entries()) {
      const current = (await screen.findAllByRole('combobox')).filter(s => s.closest('.grid') === selects[0].closest('.grid'))
      await user.selectOptions(current[i], v)
    }
    await next()
    await user.click(await screen.findByRole('checkbox', { name: /^Athletics/ }))
    await user.click(screen.getByRole('checkbox', { name: /^Intimidation/ }))
    await next()
    await next()
    await user.type(await screen.findByPlaceholderText(/Thalindra/), 'Test Dhampir')
    await next()
    expect(screen.getByText(/Dhampir · Small · Level 1/)).toBeTruthy()
    await user.click(await screen.findByRole('button', { name: 'Create Character' }))
    await waitFor(() => expect(server.characters.size).toBe(1), { timeout: 4000 })
    const made = [...server.characters.values()][0]
    expect(made.featuresChosen).toEqual(expect.arrayContaining([{ key: 'race-size', value: 'Small' }]))
    expect(made.skillProficiencies).toEqual(expect.arrayContaining(['stealth', 'perception', 'athletics', 'intimidation']))
  }, 30000)

  // Pick a race and make its choices, then take a barbarian acolyte to the end (standard array in order)
  const createWithRace = async (raceName: RegExp, choose: (user: ReturnType<typeof userEvent.setup>) => Promise<void>) => {
    const server = fakeServer([])
    const user = userEvent.setup()
    renderApp('/new')
    const next = async () => user.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findAllByRole('button', { name: raceName }, find)
    await waitFor(async () => {
      await user.click(screen.getAllByRole('button', { name: raceName })[0])
      expect(screen.getAllByRole('button', { name: raceName })[0].getAttribute('aria-pressed')).toBe('true')
    }, find)
    await choose(user)
    await next()
    await user.click((await screen.findAllByRole('button', { name: /^Barbarian\b/ }))[0])
    await next()
    await user.click((await screen.findAllByRole('button', { name: /^Acolyte\b/ }))[0])
    await next()
    const selects = (await screen.findAllByRole('combobox')).filter(s => within(s).queryByRole('option', { name: '15' }))
    for (const [i, v] of ['15', '14', '13', '12', '10', '8'].entries()) {
      const current = (await screen.findAllByRole('combobox')).filter(s => s.closest('.grid') === selects[0].closest('.grid'))
      await user.selectOptions(current[i], v)
    }
    await next()
    await user.click(await screen.findByRole('checkbox', { name: /^Athletics/ }))
    await user.click(screen.getByRole('checkbox', { name: /^Intimidation/ }))
    await next()
    await next()
    await user.type(await screen.findByPlaceholderText(/Thalindra/), 'Test Hero')
    await next()
    await user.click(await screen.findByRole('button', { name: 'Create Character' }))
    await waitFor(() => expect(server.characters.size).toBe(1), { timeout: 4000 })
    return [...server.characters.values()][0]
  }

  it('an autognome puts +1 into three scores and picks two tools', async () => {
    const made = await createWithRace(/^Autognome\b/, async user => {
      await user.click(screen.getByRole('button', { name: '+1 to three scores' }))
      for (const a of ['Strength', 'Dexterity', 'Constitution']) await user.click(screen.getAllByRole('button', { name: new RegExp(`^${a}`) })[0])
      await user.click(screen.getByRole('button', { name: "Smith's tools" }))
      await user.click(screen.getByRole('button', { name: 'Dice set' }))
      expect(screen.getByRole('button', { name: 'Lute' })).toHaveProperty('disabled', true)   // two at most
    })
    expect(made.abilityScores).toEqual({ str: 16, dex: 15, con: 14, int: 12, wis: 10, cha: 8 })
    expect(made.toolProficiencies).toEqual(expect.arrayContaining(["Smith's tools", 'Dice set']))
  }, 30000)

  it('a hobgoblin picks the two martial weapons of its Martial Training', async () => {
    const made = await createWithRace(/^Hobgoblin\b/, async user => {
      await user.click(screen.getByRole('button', { name: 'Longsword' }))
      await user.click(screen.getByRole('button', { name: 'Longbow' }))
    })
    expect(made.weaponProficiencies).toEqual(expect.arrayContaining(['Longsword', 'Longbow']))
    expect(made.armorProficiencies).toContain('light')
  }, 30000)

  it('a githyanki’s Decadent Mastery is a skill or a tool, one of them', async () => {
    const made = await createWithRace(/^Githyanki\b/, async user => {
      await user.click(screen.getByRole('button', { name: 'Dice set' }))
      await user.click(screen.getByRole('button', { name: 'Arcana' }))   // takes the place of the dice
      expect(screen.getByRole('button', { name: 'Dice set' }).getAttribute('aria-pressed')).toBe('false')
    })
    expect(made.skillProficiencies).toContain('arcana')
    expect(made.toolProficiencies).not.toContain('Dice set')
  }, 30000)

  it('taking the Monsters of the Multiverse githyanki drops the Decadent Mastery pick', async () => {
    const made = await createWithRace(/^Githyanki\b/, async user => {
      await user.click(screen.getByRole('button', { name: 'Arcana' }))
      await user.click(screen.getByRole('button', { name: /^Monsters of the Multiverse/ }))
      expect(screen.queryByRole('button', { name: 'Arcana' })).toBeNull()
      await user.click(screen.getAllByRole('button', { name: /^Dexterity/ })[0])
      await user.click(screen.getAllByRole('button', { name: /^Constitution/ })[1])
      await user.click(screen.getByRole('button', { name: 'Intelligence' }))   // its psionics' ability
    })
    expect(made.skillProficiencies).not.toContain('arcana')
  }, 30000)

  it("a tiefling wizard's Hellish Rebuke uses CHA for its DC, not the wizard's INT", async () => {
    const char = wizard(3, { name: 'Test Tiefling', raceSlug: 'tiefling', subraceSlug: 'asmodeus', abilityScores: { str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 12 } })
    fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Spells' }, find))
    // 8 + PB 2 + CHA 1 (INT would make it 13)
    const row = (await screen.findAllByText('Hellish Rebuke')).map(e => e.closest('[data-spell-key]')).find(Boolean)!
    expect(row.textContent).toMatch(/DEX 11/)
  }, SLOW.timeout)

  it('a tabaxi can take the Monsters of the Multiverse version: increases placed, Small or Medium, a climb speed', async () => {
    const server = fakeServer([])
    const user = userEvent.setup()
    renderApp('/new')
    const next = async () => user.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findAllByRole('button', { name: /^Tabaxi\b/ }, find)
    await waitFor(async () => {
      await user.click(screen.getAllByRole('button', { name: /^Tabaxi\b/ })[0])
      expect(screen.getByRole('button', { name: /^Monsters of the Multiverse/ })).toBeTruthy()
    }, find)
    await user.click(screen.getByRole('button', { name: /^Monsters of the Multiverse/ }))
    await next()
    expect(screen.getByText(/Choose your size \(Small or Medium\)\./)).toBeTruthy()
    expect(screen.getByText(/Choose where your race’s \+2 and \+1 go\./)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /^Small$/ }))
    await user.click(screen.getAllByRole('button', { name: /^Dexterity/ })[0])
    await user.click(screen.getAllByRole('button', { name: /^Constitution/ })[1])
    await next()
    await user.click((await screen.findAllByRole('button', { name: /^Barbarian\b/ }))[0])
    await next()
    await user.click((await screen.findAllByRole('button', { name: /^Acolyte\b/ }))[0])
    await next()
    const selects = (await screen.findAllByRole('combobox')).filter(s => within(s).queryByRole('option', { name: '15' }))
    for (const [i, v] of ['15', '14', '13', '12', '10', '8'].entries()) {
      const current = (await screen.findAllByRole('combobox')).filter(s => s.closest('.grid') === selects[0].closest('.grid'))
      await user.selectOptions(current[i], v)
    }
    await next()
    await user.click(await screen.findByRole('checkbox', { name: /^Athletics/ }))
    await user.click(screen.getByRole('checkbox', { name: /^Intimidation/ }))
    await next()
    await next()
    await user.type(await screen.findByPlaceholderText(/Thalindra/), 'Test Tabaxi')
    await next()
    await user.click(await screen.findByRole('button', { name: 'Create Character' }))
    await waitFor(() => expect(server.characters.size).toBe(1), { timeout: 4000 })
    const made = [...server.characters.values()][0]
    expect(made.featuresChosen).toEqual(expect.arrayContaining([{ key: 'race-variant-version', value: 'motm' }, { key: 'race-size', value: 'Small' }]))
    expect(made.abilityScores).toMatchObject({ dex: 16, con: 14 })   // 14 + 2 and 13 + 1, not the older +2 DEX +1 CHA
    expect(made.skillProficiencies).toEqual(expect.arrayContaining(['perception', 'stealth']))
  }, 30000)

  it('a Mark of Warding wizard can learn a Spells of the Mark spell from off the wizard list', async () => {
    const dwarf = (subraceSlug: string) => wizard(1, { name: 'Test Dwarf', raceSlug: 'dwarf', subraceSlug })
    const marked = dwarf('mark-of-warding')
    fakeServer([marked])
    renderApp(`/c/${marked.id}/level-up`)
    expect((await screen.findAllByRole('button', { name: /Armor of Agathys/ }, find)).length).toBeGreaterThan(0)
    cleanup()
    const plain = dwarf('hill-dwarf')
    fakeServer([plain])
    renderApp(`/c/${plain.id}/level-up`)
    await screen.findAllByRole('button', { name: /Magic Missile/ }, find)
    expect(screen.queryAllByRole('button', { name: /Armor of Agathys/ })).toEqual([])
  }, SLOW.timeout)
})

describe('Backgrounds, feats and optional rules', () => {
  // Human barbarian with the standard array, Athletics and Intimidation, through to Create
  const finishBarbarian = async (user: ReturnType<typeof userEvent.setup>, name: string, skills = [/^Athletics/, /^Intimidation/]) => {
    const next = async () => user.click(screen.getByRole('button', { name: 'Next' }))
    const selects = (await screen.findAllByRole('combobox')).filter(s => within(s).queryByRole('option', { name: '15' }))
    for (const [i, v] of ['15', '14', '13', '12', '10', '8'].entries()) {
      const current = (await screen.findAllByRole('combobox')).filter(s => s.closest('.grid') === selects[0].closest('.grid'))
      await user.selectOptions(current[i], v)
    }
    await next()
    for (const sk of skills) await user.click(await screen.findByRole('checkbox', { name: sk }))
    await next()
    await next()
    await user.type(await screen.findByPlaceholderText(/Thalindra/), name)
    await next()
    await user.click(await screen.findByRole('button', { name: 'Create Character' }))
  }

  it('a background that gives a feat asks for it (the Rewarded pick Lucky, Magic Initiate or Skilled)', async () => {
    const server = fakeServer([])
    const user = userEvent.setup()
    renderApp('/new')
    const next = async () => user.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findAllByRole('button', { name: /^Human\b/ }, find)
    await user.click(screen.getAllByRole('button', { name: /^Human\b/ })[0])
    await next()
    await user.click((await screen.findAllByRole('button', { name: /^Barbarian\b/ }))[0])
    await next()
    await user.click((await screen.findAllByRole('button', { name: /^Rewarded\b/ }))[0])
    await next()
    expect(screen.getByText(/Choose the feat your background gives you\./)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /^Lucky/ }))
    await user.selectOptions(screen.getByDisplayValue('— choose a tool —'), 'Dice set')
    await next()
    await finishBarbarian(user, 'Test Rewarded')
    await waitFor(() => expect(server.characters.size).toBe(1), { timeout: 4000 })
    const made = [...server.characters.values()][0]
    expect(made.featuresChosen).toEqual(expect.arrayContaining([{ key: 'feat-background', value: 'lucky' }]))
    expect(made.currency.gp).toBeGreaterThanOrEqual(18)
  }, 30000)

  it('a background variant and a customized origin change what the character gets', async () => {
    const server = fakeServer([])
    const user = userEvent.setup()
    renderApp('/new')
    const next = async () => user.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findAllByRole('button', { name: /^Elf\b/ }, find)
    await waitFor(async () => {
      await user.click(screen.getAllByRole('button', { name: /^Elf\b/ })[0])
      expect(screen.getByRole('button', { name: /^Wood Elf/ })).toBeTruthy()
    }, find)
    await user.click(screen.getByRole('button', { name: /^Wood Elf/ }))
    // Tasha's: the +2 DEX moves to STR, Keen Senses' Perception becomes Survival
    await user.click(screen.getByRole('checkbox', { name: /Customize your origin/ }))
    await user.selectOptions(screen.getByLabelText('+2 Dexterity becomes'), 'str')
    await user.selectOptions(screen.getByLabelText('Perception becomes'), 'survival')
    await next()
    await user.click((await screen.findAllByRole('button', { name: /^Barbarian\b/ }))[0])
    await next()
    await user.click((await screen.findAllByRole('button', { name: /^City Watch\b/ }))[0])
    // The variant (it says what you get), not the Investigator background's own card
    await user.click(await screen.findByRole('button', { name: /^Investigator\s*You get/ }))
    await next()
    await finishBarbarian(user, 'Test Investigator')
    await waitFor(() => expect(server.characters.size).toBe(1), { timeout: 4000 })
    const made = [...server.characters.values()][0]
    expect(made.abilityScores.str).toBe(17)   // 15 + the moved +2
    expect(made.abilityScores.dex).toBe(14)
    expect(made.skillProficiencies.sort()).toEqual(['athletics', 'insight', 'intimidation', 'investigation', 'survival'])
    expect(made.featuresChosen).toEqual(expect.arrayContaining([
      { key: 'background-variant', value: 'investigator' },
      { key: 'origin-swaps', value: ['asi:dex>str', 'skill:perception>survival'] },
    ]))
  }, 30000)

  it('an older character owed their background’s feat can add it from the Features tab', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 3 }], { str: 16, con: 14 }, {
      name: 'Test Wildspacer', backgroundSlug: 'wildspacer', hp: { current: 28, temp: 0 },
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Features' }, find))
    expect(await screen.findByText(/Your background gives you the Tough feat\./)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Add it' }))
    await saved(server, char.id, c => c.featuresChosen.some(f => f.key === 'feat-background' && f.value === 'tough'))
    expect(screen.queryByText(/Your background gives you the Tough feat\./)).toBeNull()
  }, SLOW.timeout)

  it("a ranger can switch on Tasha's Favored Foe, which replaces Favored Enemy and is tracked", async () => {
    const char = makeChar([{ classSlug: 'ranger', level: 5, subclassSlug: 'hunter' }], { dex: 16, wis: 14 }, {
      name: 'Test Ranger', hp: { current: 40, temp: 0 },
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Features' }, find))
    await user.click(await screen.findByText(/Tasha's optional features/))
    const card = screen.getAllByText('Favored Foe').map(el => el.closest<HTMLElement>('div.rounded')!).find(el => within(el).queryByRole('button', { name: 'Use it' }))!
    await user.click(within(card).getByRole('button', { name: 'Use it' }))
    await saved(server, char.id, c => c.featuresChosen.some(f => f.key === 'optional-features' && (f.value as string[]).includes('ranger:favored-foe')))
    expect((await screen.findAllByText(/replaced by Favored Foe/)).length).toBeGreaterThan(0)
    // Its uses (PB 3) join the Resources strip
    expect(screen.getAllByRole('button', { name: 'Favored Foe' }).length).toBeGreaterThan(0)
  }, SLOW.timeout)

  it('a Battle Smith builds the Steel Defender from its card, and the empty Summons tab points there', async () => {
    const char = makeChar([{ classSlug: 'artificer', level: 3, subclassSlug: 'battle-smith' }], { int: 16 }, {
      name: 'Test Smith', hp: { current: 20, temp: 0 },
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Summons' }, find))
    await user.click(await screen.findByRole('button', { name: 'Steel Defender →' }))
    // TCoE p.18: HP 2 + INT modifier + 5 × artificer level, AC 15, rend 1d8 + PB force
    await user.click(await screen.findByRole('button', { name: /Build the Steel Defender\s*HP 20 · AC 15/ }))
    await saved(server, char.id, c => c.summons.some(sm => sm.templateKey === 'steel-defender' && sm.hp.max === 20 && sm.ac === 15 && sm.attacks[0]?.damage === '1d8+2'))
  }, SLOW.timeout)

  it('a Custom Lineage character picks Small on the Features tab, and then a greatsword attacks at disadvantage', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 1 }], { str: 16 }, {
      name: 'Test Lineage', raceSlug: 'custom-lineage', hp: { current: 12, temp: 0 },
      equipment: [equipped('greatsword', 'Greatsword', { slot: 'both' })],
      featuresChosen: [{ key: 'race-variant-variable-trait', value: 'darkvision' }],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await screen.findByLabelText('Character name', undefined, find)
    expect(screen.queryAllByText(/Disadvantage \(heavy, you are Small\)/)).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Features' }))
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Size' }), 'Small')
    await saved(server, char.id, c => c.featuresChosen.some(f => f.key === 'race-size' && f.value === 'Small'))
    await user.click(screen.getByRole('button', { name: 'Stats' }))
    expect((await screen.findAllByText(/Disadvantage \(heavy, you are Small\)/)).length).toBeGreaterThan(0)
  }, SLOW.timeout)

  it("Flame Tongue is attuned from its card, and then its 2d6 fire shows on its attack row", async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 5 }], { str: 16 }, {
      name: 'Test Blade', hp: { current: 44, temp: 0 },
      equipment: [equipped('flame-tongue', 'Flame Tongue', { slot: 'main' })],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await screen.findByLabelText('Character name', undefined, find)
    expect(screen.queryAllByText(/\+ 2d6 fire/)).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Inventory' }))
    await openItem(user, 'Flame Tongue')
    expect((await screen.findAllByText(/While the sword is ablaze/)).length).toBeGreaterThan(0)   // its rules text
    await user.click((await screen.findAllByRole('button', { name: /Attune$/ }))[0])
    await saved(server, char.id, c => c.equipment[0].attuned)
    await user.click(screen.getByRole('button', { name: 'Stats' }))
    expect((await screen.findAllByText(/\+ 2d6 fire/, undefined, find)).length).toBeGreaterThan(0)
    expect(screen.getAllByText('while ablaze').length).toBeGreaterThan(0)
  }, SLOW.timeout)

  it("Rune Shaper's runes are picked on its card (half the proficiency bonus) and their spells join the sheet", async () => {
    const char = makeChar([{ classSlug: 'wizard', level: 9 }], { int: 16 }, {
      name: 'Test Runes', hp: { current: 40, temp: 0 },
      featuresChosen: [{ key: 'feat-manual-1700000000000', value: 'rune-shaper' }],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Features' }, find))
    // PB 4 at 9th level: two runes
    expect(await screen.findByText(/Runes: 0 of 2/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /^Cloud · Fog Cloud/ }))
    await user.click(screen.getByRole('button', { name: /^Storm · Thunderwave/ }))
    expect(screen.getByRole('button', { name: /^Fire · Burning Hands/ }).hasAttribute('disabled')).toBe(true)
    await saved(server, char.id, c => {
      const picks = c.featuresChosen.find(f => f.key === 'featpicks-rune-shaper')?.value
      return Array.isArray(picks) && picks.join() === 'cloud,storm'
    })
    await user.click(screen.getByRole('button', { name: 'Spells' }))
    expect((await screen.findAllByText('Fog Cloud')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Thunderwave').length).toBeGreaterThan(0)
  }, SLOW.timeout)

  it('Dragon Slayer says which weapon it is on its card, then attacks with that weapon’s stats, its +1 and 3d6 vs dragons', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 5 }], { str: 16 }, {
      name: 'Test Slayer', hp: { current: 44, temp: 0 },
      equipment: [equipped('dragon-slayer', 'Dragon Slayer', { slot: 'both' })],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await screen.findByLabelText('Character name', undefined, find)
    expect(screen.queryAllByText(/3d6 slashing/)).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Inventory' }))
    await openItem(user, 'Dragon Slayer')
    expect((await screen.findAllByText('Choose which weapon it is to see its attack.')).length).toBeGreaterThan(0)
    await user.selectOptions((await screen.findAllByRole('combobox', { name: /Which weapon\?/ }))[0], 'greatsword')
    await saved(server, char.id, c => c.equipment[0].baseWeapon === 'greatsword')
    await user.click(screen.getByRole('button', { name: 'Stats' }))
    // STR +3, proficiency +3, the weapon's +1
    const row = (await screen.findAllByText('Dragon Slayer', undefined, find)).map(e => e.closest('tr')).find(Boolean)!
    expect(within(row).getByText('+7')).toBeTruthy()
    expect(row.textContent).toMatch(/2d6 \+4 slashing/)
    expect(row.textContent).toMatch(/\+ 3d6 slashing\s*vs dragons/)
  }, SLOW.timeout)

  it("Rune Shaper: the ability is chosen on the card and sets its spells' DC; one rune can be replaced per level", async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 9 }], { str: 16, wis: 16 }, {
      name: 'Test Shaper', hp: { current: 70, temp: 0 },
      featuresChosen: [{ key: 'feat-manual-1700000000000', value: 'rune-shaper' }, { key: 'featpicks-rune-shaper', value: ['king', 'storm'] }],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Features' }, find))
    await user.selectOptions(await screen.findByRole('combobox', { name: /Spellcasting ability/ }), 'wis')
    await saved(server, char.id, c => c.featuresChosen.some(f => f.key === 'featchoice-rune-shaper' && f.value === 'wis'))
    // Known at the start of this level: drop King for Fire, and Storm then stays until the next level
    await user.click(screen.getByRole('button', { name: /^✓ King · Command/ }))
    await user.click(screen.getByRole('button', { name: /^Fire · Burning Hands/ }))
    expect(screen.getByRole('button', { name: /^✓ Storm · Thunderwave/ }).hasAttribute('disabled')).toBe(true)
    await saved(server, char.id, c => {
      const picks = c.featuresChosen.find(f => f.key === 'featpicks-rune-shaper')?.value
      return Array.isArray(picks) && picks.join() === 'storm,fire'
    })
    // Burning Hands: a DEX save against 8 + PB 4 + WIS 3
    await user.click(screen.getByRole('button', { name: 'Spells' }))
    const row = (await screen.findAllByText('Burning Hands')).map(e => e.closest('[data-spell-key]')).find(Boolean)!
    expect(row.textContent).toMatch(/DEX save DC 15/)
  }, SLOW.timeout)

  it("a wizard's Rune Shaper spells use the feat's ability for their DC, not INT", async () => {
    const char = makeChar([{ classSlug: 'wizard', level: 9 }], { int: 10, wis: 16 }, {
      name: 'Test Rune Wizard', hp: { current: 40, temp: 0 },
      featuresChosen: [
        { key: 'feat-manual-1700000000000', value: 'rune-shaper' },
        { key: 'featchoice-rune-shaper', value: 'wis' },
        { key: 'featpicks-rune-shaper', value: ['fire'] },
      ],
    })
    fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Spells' }, find))
    // 8 + PB 4 + WIS 3 (the class's own DC is 8 + 4 + INT 0 = 12)
    const row = (await screen.findAllByText('Burning Hands')).map(e => e.closest('[data-spell-key]')).find(Boolean)!
    expect(row.textContent).toMatch(/DEX 15/)
  }, SLOW.timeout)

  it('Mithral Armor says which armor it is on its card, and then gives that armor’s AC', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 3 }], { str: 14, dex: 12 }, {
      name: 'Test Mithral', hp: { current: 28, temp: 0 },
      equipment: [equipped('mithral-armor', 'Mithral Armor')],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    const acNow = () => document.querySelector('.stat-box')!.textContent!
    renderApp(`/c/${char.id}`)
    await screen.findByLabelText('Character name', undefined, find)
    expect(acNow()).toMatch(/^AC\s*11/)   // no armor known yet: 10 + DEX
    await user.click(screen.getByRole('button', { name: 'Inventory' }))
    await openItem(user, 'Mithral Armor')
    await user.selectOptions((await screen.findAllByRole('combobox', { name: /Which armor\?/ }))[0], 'chain-mail')
    await saved(server, char.id, c => c.equipment[0].baseArmor === 'chain-mail')
    await waitFor(() => expect(acNow()).toMatch(/^AC\s*16/))
    expect(acNow()).not.toMatch(/Stealth/)   // mithral: no Stealth disadvantage
  }, SLOW.timeout)

  it('Mithral Armor and a Giant Slayer are added from the pickers, and their kinds picked on their cards', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 3 }], { str: 14, dex: 12 }, { name: 'Test Pickers', hp: { current: 28, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Inventory' }, find))
    await user.click(screen.getByRole('button', { name: '+ Armor' }))
    await user.type(screen.getByPlaceholderText('Search armor…'), 'mithral')
    await user.click(screen.getByRole('button', { name: /^Mithral Armor/ }))
    await saved(server, char.id, c => c.equipment.some(e => e.itemSlug === 'mithral-armor'))
    expect(screen.getAllByText('Which armor?').length).toBeGreaterThan(0)
    await openItem(user, 'Mithral Armor')
    await user.selectOptions((await screen.findAllByRole('combobox', { name: /Which armor\?/ }))[0], 'breastplate')
    await saved(server, char.id, c => c.equipment.find(e => e.itemSlug === 'mithral-armor')?.baseArmor === 'breastplate')
    await user.click(screen.getByRole('button', { name: '+ Weapon' }))
    await user.type(screen.getByPlaceholderText('Search weapons…'), 'giant slayer')
    await user.click(screen.getByRole('button', { name: /^Giant Slayer/ }))
    await saved(server, char.id, c => c.equipment.some(e => e.itemSlug === 'giant-slayer'))
    await openItem(user, 'Giant Slayer')
    await user.selectOptions((await screen.findAllByRole('combobox', { name: /Which weapon\?/ }))[0], 'greataxe')
    await saved(server, char.id, c => c.equipment.find(e => e.itemSlug === 'giant-slayer')?.baseWeapon === 'greataxe')
  }, SLOW.timeout)

  it('a Spell Scroll and an Immovable Rod are in the Scroll and Rod pickers', async () => {
    const char = makeChar([{ classSlug: 'wizard', level: 3 }], { int: 16 }, { name: 'Test Scrolls', hp: { current: 18, temp: 0 } })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Inventory' }, find))
    await user.click(screen.getByRole('button', { name: '+ Scroll' }))
    await user.click(screen.getByRole('button', { name: /^Spell Scroll/ }))
    await user.click(screen.getByRole('button', { name: '+ Rod' }))
    await user.click(screen.getByRole('button', { name: /^Immovable Rod/ }))
    const after = await saved(server, char.id, c => c.equipment.length === 2)
    expect(after.equipment.map(e => e.itemSlug)).toEqual(['spell-scroll', 'immovable-rod'])
  }, SLOW.timeout)

  it("a Ring of Resistance's damage type is picked on its card and gives the resistance; Winged Boots give a fly speed", async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 3 }], { str: 14 }, {
      name: 'Test Ring', hp: { current: 28, temp: 0 },
      equipment: [equipped('ring-of-resistance', 'Ring of Resistance', { equipped: false, attuned: true }), equipped('winged-boots', 'Winged Boots', { slot: 'boots', attuned: true })],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    // Flying at the walking speed (a human's 30 ft)
    expect((await screen.findAllByText(/Fly 30ft \(Winged Boots/, undefined, find)).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Inventory' }))
    await openItem(user, 'Ring of Resistance')
    // (the item card's, not the Damage box's)
    const card = (await screen.findAllByText('Choose it to have its resistance.'))[0].closest('article')!
    await user.selectOptions(within(card).getByRole('combobox', { name: /Damage type/ }), 'fire')
    await saved(server, char.id, c => c.equipment[0].state === 'fire')
    await user.click(screen.getByRole('button', { name: 'Features' }))
    const chip = (await screen.findAllByTitle('From Ring of Resistance', undefined, find))[0]
    expect(chip.textContent).toBe('fire')
  }, SLOW.timeout)

  it('reading a Manual of Gainful Exercise raises Strength by 2 without marking it a hand edit', async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 3 }], { str: 15 }, {
      name: 'Test Reader', hp: { current: 28, temp: 0 },
      equipment: [equipped('manual-of-gainful-exercise', 'Manual of Gainful Exercise', { equipped: false })],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Inventory' }, find))
    await openItem(user, 'Manual of Gainful Exercise')
    await user.click((await screen.findAllByRole('button', { name: 'Read it: Strength +2' }))[0])
    const after = await saved(server, char.id, c => c.abilityScores.str === 17)
    expect(after.abilityBaseline?.str).toBe(17)
    expect(after.equipment[0].state).toBe('read')
    // …and its maximum, kept on the character (Level Up can take it to 22)
    expect(after.featuresChosen.find(f => f.key === 'score-max-raised')?.value).toEqual(['str'])
    expect((await screen.findAllByText(/its magic is spent/)).length).toBeGreaterThan(0)
  }, SLOW.timeout)

  it("Boots of Speed switched on go off on a long rest; Bracers of Archery's bows show as the item's proficiencies", async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 3 }], { str: 14 }, {
      name: 'Test Boots', hp: { current: 28, temp: 0 },
      equipment: [equipped('boots-of-speed', 'Boots of Speed', { slot: 'boots', attuned: true, state: 'on' }), equipped('bracers-of-archery', 'Bracers of Archery', { slot: 'bracers', attuned: true })],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    expect((await screen.findAllByText(/×2 Boots of Speed/, undefined, find)).length).toBeGreaterThan(0)
    const bows = screen.getAllByTitle('From Bracers of Archery').map(el => el.textContent)
    expect(bows).toEqual(expect.arrayContaining(['Longbow', 'Shortbow']))
    await user.click(screen.getByRole('button', { name: 'Long Rest' }))
    await user.click(screen.getByRole('button', { name: 'Begin Long Rest' }))
    await saved(server, char.id, c => c.equipment[0].state === 'off')
    expect(screen.queryAllByText(/×2 Boots of Speed/)).toEqual([])
  }, SLOW.timeout)

  it("Fey Touched's spells use the ability chosen on its card for their DC", async () => {
    const char = makeChar([{ classSlug: 'wizard', level: 4 }], { int: 16, wis: 10, cha: 14 }, {
      name: 'Test Fey', hp: { current: 20, temp: 0 },
      featuresChosen: [{ key: 'feat-wizard-1700000000000', value: 'fey-touched' }],
      spells: [{ spellSlug: 'command', name: 'Command', classSlug: 'feat', prepared: true, isHomebrew: false, usesPerLongRest: 1, freeUseKey: 'feat:fey-touched:command', grantedBy: 'feat:fey-touched' }],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Features' }, find))
    await user.selectOptions(await screen.findByRole('combobox', { name: /Its spells are cast with/ }), 'cha')
    await saved(server, char.id, c => c.featuresChosen.some(f => f.key === 'featability-fey-touched' && f.value === 'cha'))
    await user.click(screen.getByRole('button', { name: 'Spells' }))
    // 8 + PB 2 + CHA 2 (the wizard's INT would make it 13)
    const row = (await screen.findAllByText('Command')).map(e => e.closest('[data-spell-key]')).find(Boolean)!
    expect(row.textContent).toMatch(/WIS 12/)
  }, SLOW.timeout)

  it("a firbolg's Detect Magic comes back on a short rest, and a longbow's and dagger's ranges show on their attacks", async () => {
    const char = makeChar([{ classSlug: 'ranger', level: 3 }], { dex: 16, wis: 14 }, {
      name: 'Test Firbolg', raceSlug: 'firbolg', hp: { current: 24, temp: 0 },
      equipment: [equipped('longbow', 'Longbow', { slot: 'both' }), equipped('dagger', 'Dagger', { equipped: true, slot: undefined })],
      freeSpellUses: { 'race:firbolg::detect-magic': 1 },
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    expect((await screen.findAllByText(/Range 150\/600 ft/, undefined, find)).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Thrown 20\/60 ft/).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Short Rest' }))
    await user.click(screen.getByRole('button', { name: 'Finish Rest' }))
    await saved(server, char.id, c => !c.freeSpellUses?.['race:firbolg::detect-magic'])
  }, SLOW.timeout)

  it("a goliath spends Stone's Endurance and a short rest brings it back; a tabaxi's claws and a harengon's initiative", async () => {
    const goliath = makeChar([{ classSlug: 'fighter', level: 3 }], { str: 16, con: 14 }, { name: 'Test Goliath', raceSlug: 'goliath', hp: { current: 30, temp: 0 } })
    const server = fakeServer([goliath])
    const user = userEvent.setup()
    renderApp(`/c/${goliath.id}`)
    await user.click(await screen.findByRole('button', { name: /Stone's Endurance 1 of 1: available/ }, find))
    await saved(server, goliath.id, c => c.classResources['race:stones-endurance'] === 0)
    await user.click(screen.getByRole('button', { name: 'Short Rest' }))
    await user.click(screen.getByRole('button', { name: 'Finish Rest' }))
    await saved(server, goliath.id, c => c.classResources['race:stones-endurance'] === 1)
    cleanup()

    // Volo's tabaxi: claws are 1d4 + STR slashing unarmed strikes
    const tabaxi = makeChar([{ classSlug: 'fighter', level: 1 }], { str: 14 }, { name: 'Test Tabaxi', raceSlug: 'tabaxi', hp: { current: 12, temp: 0 } })
    fakeServer([tabaxi])
    renderApp(`/c/${tabaxi.id}`)
    const claws = (await screen.findAllByText("Cat's Claws", undefined, find)).map(e => e.closest('tr')).find(Boolean)!
    expect(claws.textContent).toMatch(/\+4/)
    expect(claws.textContent).toMatch(/1d4 \+2 slashing/)
    cleanup()

    // Hare-Trigger: DEX +2 and PB +2
    const harengon = makeChar([{ classSlug: 'fighter', level: 1 }], { dex: 14 }, { name: 'Test Harengon', raceSlug: 'harengon', hp: { current: 12, temp: 0 } })
    fakeServer([harengon])
    renderApp(`/c/${harengon.id}`)
    expect((await screen.findByText(/\+2 Hare-Trigger/, undefined, find)).closest('div')!.parentElement!.textContent).toMatch(/\+4/)
  }, SLOW.timeout)

  it("a Skill Expert's expertise pick isn't listed as a second feat", async () => {
    const char = makeChar([{ classSlug: 'rogue', level: 4 }], { dex: 16 }, {
      name: 'Test Expert', hp: { current: 30, temp: 0 }, skillProficiencies: ['perception'],
      featuresChosen: [{ key: 'feat-rogue-1700000000000', value: 'skill-expert' }, { key: 'feat-expertise-skill-expert', value: ['perception'] }],
    })
    fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Features' }, find))
    const feats = await screen.findByRole('heading', { name: 'Feats' })
    const card = feats.closest('#feats-card') as HTMLElement
    expect(within(card).getAllByRole('button', { name: 'Remove' })).toHaveLength(1)
    expect(within(card).getByText(/Expertise: Perception/)).toBeTruthy()
  }, SLOW.timeout)
})

describe('Item charges', () => {
  it("a Nine Lives Stealer asks for its rolled number of charges on its card", async () => {
    const char = makeChar([{ classSlug: 'fighter', level: 5 }], { str: 16 }, {
      name: 'Test Stealer', hp: { current: 40, temp: 0 },
      equipment: [equipped('nine-lives-stealer', 'Nine Lives Stealer', { equipped: false, attuned: true })],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Inventory' }, find))
    await openItem(user, 'Nine Lives Stealer')
    expect((await screen.findAllByText('Charges: roll 1d8 + 1 for how many it has')).length).toBeGreaterThan(0)
    await user.type(screen.getAllByLabelText('Nine Lives Stealer charges rolled')[0], '6')
    await user.click(screen.getAllByRole('button', { name: 'Set' })[0])
    const after = await saved(server, char.id, c => c.equipment[0].chargesMax === 6)
    expect(after.equipment[0].charges).toBe(6)
  }, SLOW.timeout)

  it('a Wand of Fireballs comes with 7 charges; a long rest takes the roll for 1d6 + 1, and Undo puts them back', async () => {
    const char = wizard(5)
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    await user.click(await screen.findByRole('button', { name: 'Inventory' }, find))
    await user.click(screen.getAllByRole('button', { name: '+ Wand' })[0])
    await user.click(await screen.findByRole('button', { name: /^Wand of Fireballs/ }))
    await saved(server, char.id, c => c.equipment[0]?.chargesMax === 7 && c.equipment[0].charges === 7)
    expect(await screen.findByTitle('Charges')).toHaveProperty('textContent', '7/7')
    // Spend three: the card's − (it shows in the side panel and under the row, so take the first)
    await openItem(user, 'Wand of Fireballs')
    expect((await screen.findAllByText(/Regains 1d6 \+ 1 at dawn/)).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/On a 1, the wand crumbles into ashes/).length).toBeGreaterThan(0)
    for (let i = 0; i < 3; i++) await user.click(screen.getAllByRole('button', { name: 'Spend a charge' })[0])
    await saved(server, char.id, c => c.equipment[0].charges === 4)
    // The long rest asks what the 1d6 + 1 came to
    await user.click(screen.getByRole('button', { name: 'Long Rest' }))
    const dialog = await screen.findByRole('dialog', { name: 'Long rest' })
    expect(within(dialog).getByText(/4\/7 · 1d6 \+ 1/)).toBeTruthy()
    await user.type(within(dialog).getByLabelText('Wand of Fireballs charges rolled'), '2')
    await user.click(within(dialog).getByRole('button', { name: 'Begin Long Rest' }))
    await saved(server, char.id, c => c.equipment[0].charges === 6)
    await user.click(await screen.findByRole('button', { name: 'Undo' }))
    await saved(server, char.id, c => c.equipment[0].charges === 4)
  }, SLOW.timeout)

  it("the card's Dawn takes the roll, or refills an item that regains all; an older item gets its charges when the sheet opens", async () => {
    const char = wizard(5, {
      equipment: [
        equipped('wand-of-fireballs', 'Wand of Fireballs', { equipped: false, chargesMax: 7, charges: 1 }),
        equipped('wand-of-smiles', 'Wand of Smiles', { equipped: false, chargesMax: 3, charges: 0 }),
        equipped('wand-of-magic-missiles', 'Wand of Magic Missiles', { equipped: false }),
      ],
    })
    const server = fakeServer([char])
    const user = userEvent.setup()
    renderApp(`/c/${char.id}`)
    // Carried before charges were read: filled in, full; the numbers already there stay
    await saved(server, char.id, c => c.equipment[2].chargesMax === 7 && c.equipment[2].charges === 7)
    expect(server.characters.get(char.id)!.equipment[0].charges).toBe(1)
    await user.click(await screen.findByRole('button', { name: 'Inventory' }, find))
    await openItem(user, 'Wand of Fireballs')
    await user.click((await screen.findAllByRole('button', { name: 'Dawn' }))[0])
    await user.type((await screen.findAllByLabelText('Wand of Fireballs charges rolled'))[0], '5')
    await user.click(screen.getAllByRole('button', { name: 'Regain' })[0])
    await saved(server, char.id, c => c.equipment[0].charges === 6)
    await openItem(user, 'Wand of Smiles')
    await user.click((await screen.findAllByRole('button', { name: 'Dawn' }))[0])
    await saved(server, char.id, c => c.equipment[1].charges === 3)
  }, SLOW.timeout)
})

describe('Error boundary', () => {
  it('shows what went wrong instead of a blank page', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const Broken = () => { throw new Error('the dice rolled off the table') }
    render(<MemoryRouter><ErrorBoundary><Broken /></ErrorBoundary></MemoryRouter>)
    expect(screen.getByRole('alert').textContent).toMatch(/Something went wrong.*the dice rolled off the table/s)
    expect(screen.getByRole('link', { name: 'Back to the Vault' })).toBeTruthy()
    quiet.mockRestore()
  })
})
