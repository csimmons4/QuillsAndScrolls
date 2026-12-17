import * as cheerio from 'cheerio'
import { fetchPage } from '../fetcher.js'
import { bookTitle } from '../bookTitle.js'

const BASE = 'https://dnd5e.wikidot.com'
const SOURCE = { site: 'dnd5e.wikidot.com', license: 'CC BY-SA 3.0', url: '' }

// dnd5e.wikidot.com has no single feats index page — enumerate by known slugs.
// PHB feats
const PHB_FEATS = [
  'alert', 'actor', 'athlete', 'charger', 'crossbow-expert', 'defensive-duelist',
  'dual-wielder', 'dungeon-delver', 'durable', 'elemental-adept', 'grappler', 'great-weapon-master',
  'healer', 'heavily-armored', 'heavy-armor-master', 'inspiring-leader', 'keen-mind',
  'lightly-armored', 'linguist', 'lucky', 'mage-slayer', 'magic-initiate', 'martial-adept',
  'medium-armor-master', 'mobile', 'moderately-armored', 'mounted-combatant', 'observant',
  'polearm-master', 'resilient', 'ritual-caster', 'savage-attacker', 'sentinel',
  'sharpshooter', 'shield-master', 'skilled', 'skulker', 'spell-sniper',
  'tavern-brawler', 'tough', 'war-caster', 'weapon-master',
]
// Xanathar's Guide to Everything
const XGTE_FEATS = [
  // The wiki's page for Dwarven Fortitude is feat:dwarven-resilience
  'bountiful-luck', 'dragon-fear', 'dragon-hide', 'drow-high-magic', 'dwarven-resilience',
  'elven-accuracy', 'fade-away', 'fey-teleportation', 'flames-of-phlegethos',
  'infernal-constitution', 'orcish-fury', 'prodigy', 'second-chance', 'squat-nimbleness',
  'wood-elf-magic',
]
// Tasha's Cauldron of Everything
const TCOE_FEATS = [
  'artificer-initiate', 'chef', 'crusher', 'eldritch-adept', 'fey-touched',
  'fighting-initiate', 'gunner', 'metamagic-adept', 'piercer', 'poisoner',
  'shadow-touched', 'skill-expert', 'slasher', 'telekinetic', 'telepathic',
]

// Later books: Eberron, Mordenkainen's Tome of Foes, Fizban's, Strixhaven, Dragonlance, Bigby's
// Glory of the Giants, Planescape, The Book of Many Things
const LATER_FEATS = [
  'aberrant-dragonmark', 'revenant-blade', 'svirfneblin-magic',
  'gift-of-the-chromatic-dragon', 'gift-of-the-gem-dragon', 'gift-of-the-metallic-dragon',
  'strixhaven-initiate', 'strixhaven-mascot',
  'adept-of-the-black-robes', 'adept-of-the-red-robes', 'adept-of-the-white-robes', 'divinely-favored',
  'initiate-of-high-sorcery', 'knight-of-the-crown', 'knight-of-the-rose', 'knight-of-the-sword', 'squire-of-solamnia',
  'ember-of-the-fire-giant', 'fury-of-the-frost-giant', 'guile-of-the-cloud-giant', 'keenness-of-the-stone-giant',
  'rune-shaper', 'soul-of-the-storm-giant', 'strike-of-the-giants', 'vigor-of-the-hill-giant',
  'agent-of-order', 'baleful-scion', 'cohort-of-chaos', 'outlands-envoy', 'planar-wanderer', 'righteous-heritor',
  'scion-of-the-outer-planes',
  'cartomancer',
]

/** Wiki pages whose slug isn't the feat's name */
const APP_SLUG: Record<string, string> = { 'dwarven-resilience': 'dwarven-fortitude' }

const ALL_FEAT_SLUGS = [...PHB_FEATS, ...XGTE_FEATS, ...TCOE_FEATS, ...LATER_FEATS]

function pageTitle($: cheerio.CheerioAPI): string {
  return $('.page-title span, .page-title').first().text().trim()
    || $('h1').first().text().replace(/- DND 5th Edition/i, '').trim()
}

async function parseFeat(slug: string, force: boolean): Promise<Record<string, unknown> | null> {
  const url = `${BASE}/feat:${slug}`
  try {
    const html = await fetchPage(url, force)
    const $ = cheerio.load(html)
    const content = $('#page-content')
    const name = bookTitle(pageTitle($))
    if (!name || name.toLowerCase().includes('404') || name.toLowerCase().includes('does not exist')) return null
    // The page's lines in order: "Source: …" and "Prerequisite: …" (sometimes one paragraph split
    // by a line break), then the feat's paragraphs, lists and tables
    const clean = (t: string) => t.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
    const blocks = content.find('p, ul, ol, table, h1, h2, h3, h4').toArray().filter(el => $(el).parents('table, ul, ol').length === 0)
    const lines = blocks.flatMap(el => {
      const $el = $(el)
      if ($el.is('ul, ol')) return [$el.children('li').toArray().map(li => `• ${clean($(li).text())}`).join('\n')]
      if ($el.is('table')) return [$el.find('tr').toArray().map(tr => $(tr).find('th, td').toArray().map(c => clean($(c).text())).join(' · ')).join('\n')]
      return ($el.html() ?? '').split(/<br\s*\/?>/i).map(h => clean(cheerio.load(h).text()))
    }).filter(Boolean)
    let book: string | undefined
    let prerequisite: string | undefined
    const body: string[] = []
    for (const line of lines) {
      const src = line.match(/^Sour?ces?\s*:\s*(.*)$/i)  // one page spells it "Souce"
      const pre = line.match(/^Prerequisites?\s*:\s*(.*)$/i)
      if (src && !book) book = src[1]
      else if (pre && !prerequisite) prerequisite = pre[1].replace(/\.$/, '')
      else body.push(line)
    }
    // A blank line between paragraphs; a list's items stay together
    const description = body.reduce((acc, line, i) => i === 0 ? line : acc + (line.startsWith('•') && body[i - 1].startsWith('•') ? '\n' : '\n\n') + line, '')

    return { slug: APP_SLUG[slug] ?? slug, name, prerequisite, description, source: { ...SOURCE, url, ...(book ? { book } : {}) } }
  } catch (err) {
    console.warn(`  WARN: failed to parse feat ${slug}: ${err}`)
    return null
  }
}

export async function scrapeFeats(force: boolean): Promise<{ results: unknown[]; failures: string[] }> {
  console.log(`  Scraping ${ALL_FEAT_SLUGS.length} feats...`)
  const results: unknown[] = []
  const failures: string[] = []
  for (const slug of ALL_FEAT_SLUGS) {
    const feat = await parseFeat(slug, force)
    if (feat) results.push(feat)
    else failures.push(slug)
  }
  return { results, failures }
}
