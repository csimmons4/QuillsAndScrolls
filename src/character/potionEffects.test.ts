import { describe, it, expect } from 'vitest'
import { describePotionEffects, runningPotions, sumPotionEffects } from './potionEffects'
import { content, makeChar } from '../test/fixtures'
import type { Character } from './model'

const items = content().items
const potion = (slug: string, extra: Partial<Character['activePotions'][number]> = {}) =>
  ({ id: slug, itemSlug: slug, name: slug, effect: '', duration: '1 hour', minutes: 60, ...extra })
const fxOf = (...potions: ReturnType<typeof potion>[]) =>
  sumPotionEffects(runningPotions(makeChar([{ classSlug: 'fighter', level: 1 }], {}, { activePotions: potions }), items))

describe('what running potions change (DMG pp.187–188)', () => {
  it('Giant Strength sets STR (Hill 21, Fire 25); two at once, the higher', () => {
    expect(fxOf(potion('potion-of-giant-strength')).abilityOverrides).toEqual({ str: 21 })
    expect(fxOf(potion('potion-of-giant-strength'), potion('potion-of-fire-giant-strength')).abilityOverrides).toEqual({ str: 25 })
  })
  it('Speed: AC +2, speed doubled, advantage on DEX saves (as haste)', () => {
    const fx = fxOf(potion('potion-of-speed', { minutes: 1, roundsLeft: 10 }))
    expect(fx).toMatchObject({ acBonus: 2, speedMultiplier: 2 })
    expect([...fx.saveAdvantage]).toEqual(['dex'])
  })
  it('Growth (enlarge): +1d4 weapon damage, advantage on STR checks and saves', () => {
    const fx = fxOf(potion('potion-of-growth'))
    expect(fx.weaponDamageDice).toEqual(['+1d4'])
    expect([...fx.checkAdvantage]).toEqual(['str'])
    expect([...fx.saveAdvantage]).toEqual(['str'])
  })
  it('Heroism’s Bless die doesn’t stack with itself', () => {
    expect(fxOf(potion('potion-of-heroism'), potion('potion-of-heroism', { id: 'second' })).rollBonusDice).toEqual(['+1d4'])
  })
  it('Heroism is Bless and Speed is Haste, so the same spell cast on you doesn’t add twice', () => {
    expect([...fxOf(potion('potion-of-heroism')).spells]).toEqual(['bless'])
    expect([...fxOf(potion('potion-of-speed', { minutes: 1, roundsLeft: 10 })).spells]).toEqual(['haste'])
  })
  it('Resistance resists the type chosen when drunk; Invulnerability all damage', () => {
    expect(fxOf(potion('potion-of-resistance', { choice: 'fire' })).resistances).toEqual(['fire'])
    expect(fxOf(potion('potion-of-invulnerability', { minutes: 1, roundsLeft: 10 })).resistances).toEqual(['all damage'])
  })
  it('a potion out of rounds has ended', () => {
    expect(fxOf(potion('potion-of-speed', { minutes: 1, roundsLeft: 0 })).acBonus).toBe(0)
  })
  it('the Active Potions box: Flying is a fly speed equal to walking, with hover', () => {
    expect(describePotionEffects(items.find(i => i.slug === 'potion-of-flying')!.potion, undefined, 30)).toContain('Fly speed 30 ft (hover)')
  })
})
