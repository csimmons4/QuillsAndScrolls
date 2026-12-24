import type { z } from 'zod'
import {
  SpellSchema, FeatSchema, ItemSchema, RaceSchema, BackgroundSchema, ClassSchema,
  type SpellDef, type FeatDef, type ItemDef, type RaceDef, type BackgroundDef, type ClassDef,
} from './loaders'
import { enrichSpell } from './spellDerivation'
import { withCharges } from './itemCharges'

const HOMEBREW_SOURCE = { site: 'homebrew', license: 'homebrew', url: '' }

/** Merge a partial overlay into an entry, with the overlay winning on conflict. */
function mergeOverlay<T extends { slug: string }>(entry: T, overlay: Partial<T> | undefined): T {
  if (!overlay) return entry
  return { ...entry, ...overlay }
}

/** Apply a slug-keyed overlay to a list of entries.
 *  Overlay-only entries (slugs not in `entries`) are appended at the end so curated
 *  content can introduce items the scraper never saw. */
function applyOverlay<T extends { slug: string }>(
  entries: T[],
  overlay: Record<string, Partial<T>>,
): T[] {
  const seen = new Set(entries.map(e => e.slug))
  const merged = entries.map(e => mergeOverlay(e, overlay[e.slug]))
  for (const [slug, patch] of Object.entries(overlay)) {
    if (!seen.has(slug)) merged.push({ slug, ...patch } as T)
  }
  return merged
}

/** Zod-parse an array of unknowns. In dev, log entries that fail validation
 *  and drop them; in prod, drop silently so a single bad row doesn't crash the app. */
function safeParseArray<T extends z.ZodTypeAny>(
  schema: T,
  raw: unknown[],
  label: string,
): z.infer<T>[] {
  const out: z.infer<T>[] = []
  for (const item of raw) {
    const r = schema.safeParse(item)
    if (r.success) {
      out.push(r.data)
    } else if (import.meta.env.DEV) {
      const slug = (item as { slug?: unknown } | null)?.slug
      console.warn(`[content] ${label} parse failed for slug=${slug ?? '?'}`, r.error.issues)
    }
  }
  return out
}

// ── Spells ──────────────────────────────────────────────────────────────────

export function mergeSpells(
  rawOfficial: unknown[],
  rawHomebrew: unknown[],
  overlay: Record<string, Partial<SpellDef>> = {},
): SpellDef[] {
  const official = safeParseArray(SpellSchema, rawOfficial, 'spell').map(enrichSpell)
  const officialWithOverlay = applyOverlay(official, overlay)

  const homebrewStamped = rawHomebrew.map(h => {
    const raw = h as Partial<SpellDef> & { name?: string }
    return { ...raw, source: HOMEBREW_SOURCE, slug: raw.slug ?? `hb-${raw.name ?? 'spell'}` }
  })
  const homebrew = safeParseArray(SpellSchema, homebrewStamped, 'homebrew spell').map(enrichSpell)

  const hbSlugs = new Set(homebrew.map(h => h.slug))
  return [...officialWithOverlay.filter(o => !hbSlugs.has(o.slug)), ...homebrew]
}

// ── Feats ───────────────────────────────────────────────────────────────────

export function mergeFeats(
  rawOfficial: unknown[],
  rawHomebrew: unknown[],
  overlay: Record<string, Partial<FeatDef>> = {},
): FeatDef[] {
  const official = safeParseArray(FeatSchema, rawOfficial, 'feat')
  const officialWithOverlay = applyOverlay(official, overlay)
  officialWithOverlay.forEach((f, i, all) => { all[i] = withSpellAbility(f, all) })

  const homebrewStamped = rawHomebrew.map(h => {
    const raw = h as Partial<FeatDef> & { name?: string }
    return { ...raw, source: HOMEBREW_SOURCE, slug: raw.slug ?? `hb-${raw.name ?? 'feat'}` }
  })
  const homebrew = safeParseArray(FeatSchema, homebrewStamped, 'homebrew feat')

  const hbSlugs = new Set(homebrew.map(h => h.slug))
  return [...officialWithOverlay.filter(o => !hbSlugs.has(o.slug)), ...homebrew]
}

/** What a feat's spells are cast with, from its text: "Charisma is your spellcasting ability", "…is
 *  Intelligence, Wisdom, or Charisma (choose…)", "the ability increased by this feat", "the one chosen
 *  when you gained the Scion of the Outer Planes feat". One that "depends on the class you chose"
 *  (Magic Initiate) is left to that class. The overlay's own setting, or a `choice` that sets it (Rune
 *  Shaper), wins. */
function withSpellAbility(f: FeatDef, feats: FeatDef[]): FeatDef {
  if (f.spellAbility || f.spellAbilityChoice || f.choice?.options.some(o => o.spellAbility)) return f
  for (const sentence of f.description.split(/(?<=\.)\s+|\n/).filter(x => /spellcasting ability/i.test(x))) {
    const sameAs = sentence.match(/chosen when you gained the (.+?) feat/i)?.[1]
    const other = sameAs && feats.find(o => o.name.toLowerCase() === sameAs.toLowerCase())
    if (other) return { ...f, spellAbilityChoice: { sameAs: other.slug } }
    if (/(ability|score) (?:you )?increased (?:by|with) this feat/i.test(sentence)) return { ...f, spellAbilityChoice: 'increased' }
    if (/Intelligence, Wisdom,? or Charisma/i.test(sentence)) return { ...f, spellAbilityChoice: 'any' }
    const fixed = sentence.match(/\b(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) is your spellcasting ability/)?.[1]
    if (fixed) return { ...f, spellAbility: fixed.slice(0, 3).toLowerCase() as FeatDef['spellAbility'] }
  }
  return f
}

// ── Items ───────────────────────────────────────────────────────────────────

export function mergeItems(
  rawOfficial: unknown[],
  rawHomebrew: unknown[],
  overlay: Record<string, Partial<ItemDef>> = {},
): ItemDef[] {
  const official = safeParseArray(ItemSchema, rawOfficial, 'item')
    .filter(it => !/^Magic Items?:/i.test(it.name))
  const bySlug = new Map(official.map(it => [it.slug, it]))
  const officialWithOverlay = applyOverlay(official, overlay).map(it => {
    if (bySlug.has(it.slug)) return it
    // Plain weapons and armor live only in the overlay (their stats): name them from the stats
    if (!it.name) {
      const label = it.weaponStats?.label ?? it.armorStats?.label?.replace(/\s*\(.*\)$/, '') ?? it.slug
      const shield = it.armorStats?.type === 'shield'
      return {
        ...it, name: label, type: it.weaponStats ? 'Weapon' : 'Armor', ...(shield ? { typeDetail: 'shield' } : {}),
        rarity: '', attunement: false, description: '', source: { site: "Player's Handbook", license: '', url: '' },
      }
    }
    // A +1/+2/+3 variant reads its base item's page (Wand of the War Mage +2 → Wand of the War Mage)
    const base = bySlug.get(it.slug.replace(/-\d$/, ''))
    return it.description || !base ? it : { ...it, description: base.description, attunementNote: base.attunementNote }
  })
  // A magic weapon or armor of one kind fights or protects as that kind (Blackrazor: "Weapon
  // (greatsword)", Armor of Invulnerability: "Armor (plate)"); "any sword" and the like stay as they are
  const plain = new Map<string, ItemDef>()
  for (const it of officialWithOverlay) {
    if (bySlug.has(it.slug) || !(it.weaponStats || it.armorStats)) continue
    plain.set(it.slug, it)
    plain.set(it.name.toLowerCase(), it)
  }
  const withBaseStats = officialWithOverlay.map(it => {
    if (it.weaponStats || it.armorStats || !bySlug.has(it.slug)) return it
    // A staff that can be "wielded as a magic quarterstaff" (Staff of the Woodlands, of Thunder and
    // Lightning) fights as one, and counts as one for proficiency
    if (it.type === 'Staff' && (it.typeDetail === 'quarterstaff' || /magic quarterstaff/i.test(it.description ?? ''))) {
      const q = plain.get('quarterstaff')
      return q?.weaponStats ? { ...it, typeDetail: 'quarterstaff', weaponStats: { ...q.weaponStats, label: it.name } } : it
    }
    if (!it.typeDetail) return it
    const kind = plain.get(it.typeDetail) ?? plain.get(it.typeDetail.replace(/[^a-z0-9]+/g, '-'))
    if (it.type === 'Weapon' && kind?.weaponStats) return { ...it, weaponStats: { ...kind.weaponStats, label: it.name } }
    if (it.type === 'Armor' && kind?.armorStats) return { ...it, armorStats: { ...kind.armorStats, label: it.name } }
    return it
  }).map(withWeaponBonus).map(withArmorBonus)

  // A magic weapon with stats of its own (Oathbow, Javelin of Lightning) has its kind's range, reach,
  // thrown and loading: from the kind its page names, else from the plain weapons with the same stats
  // when they agree. One that sets any of these itself (Thunderbuss: no loading) is left as it is.
  const plainWeapons = [...new Set(plain.values())].filter(p => p.weaponStats)
  const withRanges = withBaseStats.map(it => {
    const ws = it.weaponStats
    if (!ws || !bySlug.has(it.slug) || RANGE_PROPS.some(k => ws[k] !== undefined)) return it
    const named = it.typeDetail ? plain.get(it.typeDetail) ?? plain.get(it.typeDetail.replace(/[^a-z0-9]+/g, '-')) : undefined
    const like = named?.weaponStats ? [named] : plainWeapons.filter(p => {
      const b = p.weaponStats!
      return b.damage === ws.damage && b.damageType === ws.damageType && (b.versatile ?? '') === (ws.versatile ?? '')
        && !!b.finesse === !!ws.finesse && !!b.ranged === !!ws.ranged && !!b.twoHanded === !!ws.twoHanded
    })
    const ranges = like.map(p => Object.fromEntries(RANGE_PROPS.filter(k => p.weaponStats![k] !== undefined).map(k => [k, p.weaponStats![k]])))
    if (!ranges.length || new Set(ranges.map(r => JSON.stringify(r))).size > 1 || !Object.keys(ranges[0]).length) return it
    return { ...it, weaponStats: { ...ws, ...ranges[0] } }
  })

  const homebrewStamped = rawHomebrew.map(h => {
    const raw = h as Partial<ItemDef> & { name?: string }
    // The homebrew editor used to save a weapon's damage as `damageDie`, which the schema doesn't know:
    // read it as `damage`, or the whole item was dropped
    const ws = raw.weaponStats as (Partial<NonNullable<ItemDef['weaponStats']>> & { damageDie?: string }) | undefined
    const weaponStats = ws && !ws.damage && ws.damageDie ? { ...ws, damage: ws.damageDie, label: ws.label ?? raw.name } : ws
    return { ...raw, ...(weaponStats ? { weaponStats } : {}), source: HOMEBREW_SOURCE, slug: raw.slug ?? `hb-${raw.name ?? 'item'}` }
  })
  const homebrew = safeParseArray(ItemSchema, homebrewStamped, 'homebrew item')

  const hbSlugs = new Set(homebrew.map(h => h.slug))
  // Charges ("This wand has 7 charges…") are read from the text, homebrew's too
  return [...withRanges.filter(o => !hbSlugs.has(o.slug)), ...homebrew].map(withCharges)
}

const RANGE_PROPS = ['range', 'thrown', 'reach', 'loading', 'ammunition'] as const

/** A magic weapon's bonus to attack and damage rolls, from its page: the first sentence giving one
 *  that isn't conditional ("while you have half your hit points or fewer" is left to the player) */
function withWeaponBonus(it: ItemDef): ItemDef {
  // Weapons, and staffs and rods that fight as one (Staff of Power, Rod of Lordly Might)
  if ((it.type !== 'Weapon' && !it.weaponStats) || it.weaponBonus !== undefined || it.states) return it
  for (const sentence of (it.description ?? '').split(/(?<=\.)\s+|\n/)) {
    const m = sentence.match(/\+(\d) bonus (?:to|on) attack (?:rolls )?and damage rolls/i)
    if (m && !/\b(while|inside|if you|when you)\b/i.test(sentence)) return { ...it, weaponBonus: Number(m[1]) }
  }
  return it
}

/** Magic armor's or a shield's own bonus to AC, from the first sentence that gives one without a
 *  condition ("While wearing this armor, you gain a +1 bonus to AC"; not Arrow-Catching Shield's
 *  "against ranged attacks") */
function withArmorBonus(it: ItemDef): ItemDef {
  if (it.type !== 'Armor' || !it.armorStats || it.armorBonus !== undefined) return it
  for (const sentence of (it.description ?? '').split(/(?<=\.)\s+|\n/)) {
    const m = sentence.match(/\+(\d) bonus to (?:AC|Armor Class)\b(?! against)/i)
    if (m) return { ...it, armorBonus: Number(m[1]) }
  }
  return it
}

// ── Races ────────────────────────────────────────────────────────────────────

export function mergeRaces(
  rawOfficial: unknown[],
  rawHomebrew: unknown[],
  overlay: Record<string, Partial<RaceDef>> = {},
): RaceDef[] {
  const official = safeParseArray(RaceSchema, rawOfficial, 'race')
  const officialWithOverlay = applyOverlay(official, overlay)

  const homebrewStamped = rawHomebrew.map(h => {
    const raw = h as Partial<RaceDef> & { name?: string }
    return { ...raw, source: HOMEBREW_SOURCE, slug: raw.slug ?? `hb-${raw.name ?? 'race'}` }
  })
  const homebrew = safeParseArray(RaceSchema, homebrewStamped, 'homebrew race')

  const hbSlugs = new Set(homebrew.map(h => h.slug))
  return [...officialWithOverlay.filter(o => !hbSlugs.has(o.slug)), ...homebrew]
}

// ── Classes ───────────────────────────────────────────────────────────────────

export function mergeClasses(rawOfficial: unknown[], rawHomebrew: unknown[] = []): ClassDef[] {
  const official = safeParseArray(ClassSchema, rawOfficial, 'class')
  const homebrewStamped = rawHomebrew.map(h => {
    const raw = h as Partial<ClassDef> & { name?: string }
    return { ...raw, source: HOMEBREW_SOURCE, slug: raw.slug ?? `hb-${raw.name ?? 'class'}` }
  })
  const homebrew = safeParseArray(ClassSchema, homebrewStamped, 'homebrew class')
  const hbSlugs = new Set(homebrew.map(h => h.slug))
  return [...official.filter(o => !hbSlugs.has(o.slug)), ...homebrew]
}

// ── Backgrounds ──────────────────────────────────────────────────────────────

// "Feature: Down Low", "Variant Feature: Retainers", "Alternative: Bad Reputation" → the feature's name
const sectionKey = (name: string) => name.toLowerCase()
  .replace(/^(?:(?:variant|alternate|alternative)\s*)?(?:feature\s*)?:\s*/, '')
  .replace(/[’‘]/g, "'").replace(/[!.:]+$/, '').trim()

/** The feature the overlay names (and any further ones), with their text from the page's sections */
export function withBackgroundFeatures(bg: BackgroundDef): BackgroundDef {
  const section = (name: string) => bg.sections.find(s => sectionKey(s.name) === sectionKey(name))
  const name = bg.featureName ?? bg.feature.name
  const description = section(name)?.description
    ?? (sectionKey(bg.feature.name) === sectionKey(name) ? bg.feature.description : '')
  return {
    ...bg,
    feature: { name, description },
    extraFeatures: (bg.alsoFeatures ?? []).map(n => ({ name: n, description: section(n)?.description ?? '' })),
    variants: bg.variants?.map(v => ({
      ...v,
      description: v.description ?? (v.section ? section(v.section)?.description : undefined),
      feature: v.feature ?? (v.featureName ? { name: v.featureName, description: section(v.featureName)?.description ?? '' } : undefined),
    })),
  }
}

export function mergeBackgrounds(
  rawOfficial: unknown[],
  rawHomebrew: unknown[],
  overlay: Record<string, Partial<BackgroundDef>> = {},
): BackgroundDef[] {
  const official = safeParseArray(BackgroundSchema, rawOfficial, 'background')
  const officialWithOverlay = applyOverlay(official, overlay).map(withBackgroundFeatures)

  const homebrewStamped = rawHomebrew.map(h => {
    const raw = h as Partial<BackgroundDef> & { name?: string }
    return { ...raw, source: HOMEBREW_SOURCE, slug: raw.slug ?? `hb-${raw.name ?? 'background'}` }
  })
  const homebrew = safeParseArray(BackgroundSchema, homebrewStamped, 'homebrew background')

  const hbSlugs = new Set(homebrew.map(h => h.slug))
  return [...officialWithOverlay.filter(o => !hbSlugs.has(o.slug)), ...homebrew]
}
