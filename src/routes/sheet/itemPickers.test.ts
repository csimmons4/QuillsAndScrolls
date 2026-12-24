import { describe, it, expect } from 'vitest'
import { itemCategory, itemPickers, TIERED_BASE_SLUGS } from './itemPickers'
import { content } from '../../test/fixtures'

const items = content().items
const def = (slug: string) => items.find(i => i.slug === slug)!
const added = (slug: string) => ({ itemSlug: slug, name: def(slug).name })

describe('the Inventory’s pickers', () => {
  it('offer every item the app has, in the section it then shows in', () => {
    for (const d of items) {
      if (TIERED_BASE_SLUGS.has(d.slug)) continue
      const pickers = itemPickers(d)
      expect(pickers.length, d.slug).toBeGreaterThan(0)
      expect(pickers, d.slug).toContain(itemCategory({ itemSlug: d.slug, name: d.name }, items))
    }
  })

  it('magic armor and weapons of no one kind are armor and weapons before their kind is picked', () => {
    for (const slug of ['mithral-armor', 'adamantine-armor', 'armor-of-resistance', 'mariners-armor', 'living-armor', 'ruidium-armor']) {
      expect(itemPickers(def(slug)), slug).toEqual(['armor'])
      expect(itemCategory(added(slug), items), slug).toBe('armor')
    }
    for (const slug of ['dragon-slayer', 'giant-slayer', 'vicious-weapon', 'weapon-of-warning', 'dragons-wrath-weapon', 'corpse-slayer', 'ruidium-weapon']) {
      expect(itemPickers(def(slug)), slug).toEqual(['weapon'])
      expect(itemCategory(added(slug), items), slug).toBe('weapon')
    }
    // Ammunition too, though it has no attack of its own
    expect(itemCategory(added('arrow-of-slaying'), items)).toBe('weapon')
  })

  it('rods, staffs, wands and scrolls go by their type, not how their name starts', () => {
    expect(itemPickers(def('spell-scroll'))).toEqual(['scroll'])
    expect(itemPickers(def('immovable-rod'))).toEqual(['rod'])
    expect(itemPickers(def('blackstaff'))).toEqual(['staff'])
    expect(itemPickers(def('radiance'))).toEqual(['wand'])
    // A staff you can fight with shows with the weapons, and is offered under both
    expect(itemPickers(def('sun-staff'))).toEqual(['weapon', 'staff'])
    expect(itemCategory(added('sun-staff'), items)).toBe('weapon')
    expect(itemPickers(def('voyager-staff'))).toContain('staff')
  })

  it('an entry with tiered variants is left out for them', () => {
    expect(itemPickers(def('wand-of-the-war-mage'))).toEqual([])
    expect(itemPickers(def('wand-of-the-war-mage-2'))).toEqual(['wand'])
  })

  it('carried things with no entry are gear', () => {
    expect(itemCategory({ itemSlug: 'gear-rope', name: 'Rope, hempen (50ft)' }, items)).toBe('gear')
  })
})
