import type { Character } from './model'
import type { BackgroundDef } from '../content/loaders'

/** featuresChosen key for the background variant taken (the criminal's Spy) */
export const BACKGROUND_VARIANT_KEY = 'background-variant'

export function backgroundVariantPick(char: Pick<Character, 'featuresChosen'>): string | undefined {
  const v = char.featuresChosen.find(f => f.key === BACKGROUND_VARIANT_KEY)?.value
  return typeof v === 'string' ? v : undefined
}

/** A background with a variant taken: its feature, skills, tools, languages and equipment replaced */
export function applyBackgroundVariant(bg: BackgroundDef, variantSlug: string | undefined): BackgroundDef {
  const v = bg.variants?.find(x => x.slug === variantSlug)
  if (!v) return bg
  return {
    ...bg,
    feature: v.feature ?? bg.feature,
    skillProficiencies: v.skillProficiencies ?? bg.skillProficiencies,
    toolProficiencies: v.toolProficiencies ?? bg.toolProficiencies,
    languages: v.languages ?? bg.languages,
    startingEquipment: bg.startingEquipment.flatMap(item => {
      const swap = v.equipment?.find(e => item.toLowerCase().startsWith(e.from.toLowerCase()))
      return swap ? swap.to : [item]
    }),
  }
}

/** The character's background as it applies to them, with their variant */
export function characterBackground(backgrounds: BackgroundDef[], char: Pick<Character, 'backgroundSlug' | 'featuresChosen'>): BackgroundDef | undefined {
  const bg = backgrounds.find(b => b.slug === char.backgroundSlug)
  return bg && applyBackgroundVariant(bg, backgroundVariantPick(char))
}
