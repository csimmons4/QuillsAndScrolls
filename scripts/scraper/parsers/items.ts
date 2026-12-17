import * as cheerio from 'cheerio'
import { fetchPage } from '../fetcher.js'
import { bookTitle } from '../bookTitle.js'

const BASE = 'https://dnd5e.wikidot.com'
const SOURCE = { site: 'dnd5e.wikidot.com', license: 'CC BY-SA 3.0', url: '' }

// Index pages that actually exist on wikidot
const INDEX_PAGES = [
  '/wondrous-items',
  '/armor',
  '/weapons',
  '/adventuring-gear',
]

function pageTitle($: cheerio.CheerioAPI): string {
  return $('.page-title span, .page-title').first().text().trim()
    || $('h1').first().text().replace(/- DND 5th Edition/i, '').trim()
}

async function enumerateItemUrls(force: boolean): Promise<string[]> {
  const urls: string[] = []
  const seen = new Set<string>()

  for (const page of INDEX_PAGES) {
    try {
      const html = await fetchPage(`${BASE}${page}`, force)
      const $ = cheerio.load(html)
      $('a[href]').each((_, el) => {
        const href = $(el).attr('href') ?? ''
        // Accept wondrous-items:slug and magic-items:something:slug patterns
        if (
          (href.startsWith('/wondrous-items:') ||
           href.startsWith('/magic-items:') ||
           href.startsWith('/armor:') ||
           href.startsWith('/weapons:') ||
           href.startsWith('/adventuring-gear:')) &&
          href.split(':').length >= 2 &&
          !seen.has(href)
        ) {
          seen.add(href)
          urls.push(`${BASE}${href}`)
        }
      })
    } catch (err) {
      console.warn(`  WARN: could not fetch index ${page}: ${err}`)
    }
  }
  return urls
}

const clean = (s: string) => s.replace(/ /g, ' ').replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').trim()

/** A table as text, one row per line: "d10 · Damage Type", "1 · Acid", … */
function tableText($: cheerio.CheerioAPI, table: cheerio.Cheerio<any>): string {
  return table.find('tr').toArray()
    .map(tr => $(tr).find('th, td').toArray().map(c => clean($(c).text())).filter(Boolean).join(' · '))
    .filter(Boolean).join('\n')
}

const ITEM_TYPES: Record<string, string> = {
  'wondrous item': 'Wondrous Item', weapon: 'Weapon', armor: 'Armor', ring: 'Ring', potion: 'Potion',
  rod: 'Rod', staff: 'Staff', wand: 'Wand', scroll: 'Scroll', shield: 'Armor',
}
const titleCase = (s: string) => s.replace(/\b\w/g, c => c.toUpperCase())

/**
 * The line under an item's source: "Weapon (any sword), rare (requires attunement)",
 * "Armor (light, medium, or heavy), rare (+1), very rare (+2), or legendary (+3)",
 * "Wondrous item, rarity by figurine", "Wand, ??? (requires attunement by a spellcaster)".
 */
export function parseTypeLine(line: string) {
  const m = line.match(/^([A-Za-z ]+?)\s*(?:\(([^)]*)\))?\s*,\s*(.+)$/)
  const type = m && ITEM_TYPES[m[1].trim().toLowerCase()]
  if (!m || !type) return null
  const detail = m[2]?.trim().toLowerCase() || (/^shield$/i.test(m[1].trim()) ? 'shield' : '')
  const attune = m[3].match(/\(requires attunement\s*([^)]*)\)/i)
  const rest = m[3].replace(/\(requires attunement[^)]*\)/i, '')
  const rarities = [...new Set((rest.match(/\b(very rare|uncommon|common|rare|legendary|artifact|unique)\b/gi) ?? []).map(r => r.toLowerCase()))]
  const rarity = rarities.length === 1 ? titleCase(rarities[0])
    : rarities.length > 1 || /varies|rarity by/i.test(rest) ? 'Varies'
    : 'Unknown'
  return {
    type, ...(detail ? { typeDetail: detail } : {}), rarity,
    attunement: !!attune, ...(attune?.[1] ? { attunementNote: attune[1].trim() } : {}),
  }
}

/** An item, null when the page failed, or 'index' for a list of items (a book's, a type's) */
async function parseItem(url: string, force: boolean): Promise<Record<string, unknown> | 'index' | null> {
  try {
    const html = await fetchPage(url, force)
    const $ = cheerio.load(html)
    const content = $('#page-content')

    const name = bookTitle(pageTitle($) || content.find('strong').first().text().trim())
    if (!name || name.toLowerCase().includes('does not exist')) return null

    // Blocks in page order, leaving out those inside a table or list (read with their parent)
    const blocks = content.find('h1, h2, h3, h4, h5, p, ul, ol, table').toArray().filter(el => $(el).parents('table, ul, ol').length === 0)
    // "Source: Dungeon Master's Guide", then "Weapon (any sword), rare (requires attunement)",
    // sometimes in the same paragraph after a line break. Index pages (a book's item list) have neither.
    // A few pages start with the type line and name no source.
    let sourceAt = blocks.findIndex(el => /^Sources?\s*[:-]/i.test(clean($(el).text())))
    if (sourceAt < 0 && parseTypeLine(clean($(blocks[0]).text()))) sourceAt = -1
    else if (sourceAt < 0) return 'index'
    const sourceLines = sourceAt < 0 ? [] : ($(blocks[sourceAt]).html() ?? '').split(/<br\s*\/?>/i).map(h => clean(cheerio.load(h).text())).filter(Boolean)
    const typeLine = sourceLines.length > 1 ? sourceLines[1] : clean($(blocks[sourceAt + 1]).text())
    const header = parseTypeLine(typeLine)
    if (!header) return null

    const description = blocks.slice(sourceAt + (sourceLines.length > 1 ? 1 : 2)).map(el => {
      const $el = $(el)
      if ($el.is('table')) return tableText($, $el)
      if ($el.is('ul, ol')) return $el.children('li').toArray().map(li => `• ${clean($(li).text())}`).join('\n')
      return clean($el.text())
    }).filter(Boolean).join('\n\n')

    const book = sourceAt < 0 ? '' : (sourceLines[0] ?? '').replace(/^Sources?\s*[:-]\s*/i, '')
    const slugPart = url.split(':').pop() ?? ''
    return { slug: slugPart, name, ...header, description, source: { ...SOURCE, url, ...(book ? { book } : {}) } }
  } catch (err) {
    console.warn(`  WARN: failed to parse ${url}: ${err}`)
    return null
  }
}

export async function scrapeItems(force: boolean): Promise<{ results: unknown[]; failures: string[] }> {
  console.log('  Enumerating item URLs...')
  const urls = await enumerateItemUrls(force)
  console.log(`  Found ${urls.length} items`)
  const results: unknown[] = []
  const failures: string[] = []
  for (const url of urls) {
    const item = await parseItem(url, force)
    if (item === 'index') continue
    if (item) results.push(item)
    else failures.push(url)
  }
  return { results, failures }
}
