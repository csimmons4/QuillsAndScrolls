import * as cheerio from 'cheerio'
import { fetchPage } from '../fetcher.js'
import { bookTitle } from '../bookTitle.js'

const BASE = 'https://dnd5e.wikidot.com'
const SOURCE = { site: 'dnd5e.wikidot.com', license: 'CC BY-SA 3.0', url: '' }

// Backgrounds grouped by source book. The key becomes the `book` field in the output.
const BACKGROUND_SOURCES: { book: string; urls: string[] }[] = [
  {
    book: "Player's Handbook",
    urls: [
      '/background:acolyte', '/background:charlatan', '/background:criminal',
      '/background:entertainer', '/background:folk-hero', '/background:guild-artisan',
      '/background:hermit', '/background:noble', '/background:outlander',
      '/background:sage', '/background:sailor', '/background:soldier', '/background:urchin',
    ],
  },
  {
    book: "Sword Coast Adventurer's Guide",
    urls: [
      '/background:city-watch', '/background:clan-crafter', '/background:cloistered-scholar',
      '/background:courtier', '/background:faction-agent', '/background:far-traveler',
      '/background:inheritor', '/background:knight-of-the-order', '/background:mercenary-veteran',
      '/background:urban-bounty-hunter', '/background:uthgardt-tribe-member', '/background:waterdhavian-noble',
    ],
  },
  {
    book: "Strixhaven: A Curriculum of Chaos",
    urls: [
      '/background:lorehold-student', '/background:prismari-student', '/background:quandrix-student',
      '/background:silverquill-student', '/background:witherbloom-student',
    ],
  },
  {
    book: "Guildmasters' Guide to Ravnica",
    urls: [
      '/background:azorius-functionary', '/background:boros-legionnaire', '/background:dimir-operative',
      '/background:golgari-agent', '/background:gruul-anarch', '/background:izzet-engineer',
      '/background:orzhov-representative', '/background:rakdos-cultist', '/background:selesnya-initiate',
      '/background:simic-scientist',
    ],
  },
  {
    book: "The Wild Beyond the Witchlight",
    urls: [
      '/background:feylost', '/background:witchlight-hand',
    ],
  },
  {
    book: "Ghosts of Saltmarsh",
    urls: [
      '/background:fisher', '/background:marine', '/background:shipwright', '/background:smuggler',
    ],
  },
  {
    book: "Explorer's Guide to Wildemount",
    urls: [
      '/background:grinner', '/background:volstrucker-agent',
    ],
  },
  {
    book: "Mythic Odysseys of Theros",
    urls: [
      '/background:athlete',
    ],
  },
  {
    book: "Eberron: Rising from the Last War",
    urls: [
      '/background:house-agent',
    ],
  },
  {
    book: "Tomb of Annihilation",
    urls: [
      '/background:anthropologist', '/background:archaeologist',
    ],
  },
  {
    book: "Curse of Strahd",
    urls: [
      '/background:haunted-one',
    ],
  },
  {
    book: "Baldur's Gate: Descent into Avernus",
    urls: [
      '/background:faceless',
    ],
  },
  {
    book: "Acquisitions Incorporated",
    urls: [
      '/background:celebrity-adventurers-scion', '/background:failed-merchant',
      '/background:gambler', '/background:plaintiff', '/background:rival-intern',
    ],
  },
  {
    book: "Spelljammer: Adventures in Space",
    urls: [
      '/background:astral-drifter', '/background:wildspacer',
    ],
  },
  {
    book: "Planescape: Adventures in the Multiverse",
    urls: [
      '/background:gate-warden', '/background:planar-philosopher',
    ],
  },
  {
    book: "The Book of Many Things",
    urls: [
      '/background:rewarded', '/background:ruined',
    ],
  },
  {
    book: "Dragonlance: Shadow of the Dragon Queen",
    urls: [
      '/background:knight-of-solamnia', '/background:mage-of-high-sorcery',
    ],
  },
  {
    book: "Bigby Presents: Glory of the Giants",
    urls: [
      '/background:giant-foundling', '/background:rune-carver',
    ],
  },
  {
    book: "Adventurers League: Curse of Strahd",
    urls: [
      '/background:black-fist-double-agent', '/background:dragon-casualty', '/background:iron-route-bandit',
      '/background:phlan-insurgent', '/background:stojanow-prisoner', '/background:ticklebelly-nomad',
    ],
  },
  {
    book: "Adventurers League: Mulmaster",
    urls: [
      '/background:caravan-specialist', '/background:earthspur-miner', '/background:harborfolk',
      '/background:mulmaster-aristocrat', '/background:phlan-refugee',
    ],
  },
  {
    book: "Adventurers League: Hillsfar",
    urls: [
      '/background:cormanthor-refugee', '/background:gate-urchin', '/background:hillsfar-merchant',
      '/background:hillsfar-smuggler', '/background:secret-identity', '/background:shade-fanatic', '/background:trade-sheriff',
    ],
  },
  {
    book: "Van Richten's Guide to Ravenloft",
    urls: [
      '/background:investigator',
    ],
  },
]

const SKILL_MAP: Record<string, string> = {
  'acrobatics': 'acrobatics', 'animal handling': 'animalHandling', 'arcana': 'arcana',
  'athletics': 'athletics', 'deception': 'deception', 'history': 'history',
  'insight': 'insight', 'intimidation': 'intimidation', 'investigation': 'investigation',
  'medicine': 'medicine', 'nature': 'nature', 'perception': 'perception',
  'performance': 'performance', 'persuasion': 'persuasion', 'religion': 'religion',
  'sleight of hand': 'sleightOfHand', 'stealth': 'stealth', 'survival': 'survival',
}

/** Split on commas outside parentheses: "a trophy (a dagger, broken blade), a quill" → 2 parts. */
function splitTopLevel(s: string): string[] {
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    if (ch === ',' && depth === 0) { parts.push(cur); cur = '' }
    else cur += ch
  }
  parts.push(cur)
  return parts
}

/**
 * The "Equipment:" line, read from the HTML: from its <strong> label to the next <br> or the
 * end of the paragraph. Item names carry hover tooltips
 * (<span class="hover">crowbar<span>Value:2gp Weight:5lbs</span></span>), which are dropped.
 */
function equipmentLine($: cheerio.CheerioAPI, content: cheerio.Cheerio<any>): string {
  const label = content.find('strong').filter((_, el) => /^equipment:?$/i.test($(el).text().trim())).first()
  if (!label.length) return ''
  const nodes = label.parent().contents().toArray()
  let text = ''
  for (const node of nodes.slice(nodes.indexOf(label[0]) + 1)) {
    if (node.type === 'tag' && node.name === 'br') break
    const $node = $(node).clone()
    if ($node.is('.hover')) $node.children('span').remove()
    $node.find('.hover').children('span').remove()
    text += $node.text()
  }
  return text.replace(/\s+/g, ' ').trim()
}

const CHARACTERISTIC = /(personality traits?|ideals?|bonds?|flaws?)$/i
const CHARACTERISTIC_KEY: Record<string, 'personalityTraits' | 'ideals' | 'bonds' | 'flaws'> = {
  'personality trait': 'personalityTraits', 'personality traits': 'personalityTraits',
  ideal: 'ideals', ideals: 'ideals', bond: 'bonds', bonds: 'bonds', flaw: 'flaws', flaws: 'flaws',
}

const clean = (s: string) => s.replace(/ /g, ' ').replace(/\s+/g, ' ').trim()

/** A table as text: "d8 Specialty: 1. Blackmailer · 2. Burglar …" */
function tableText($: cheerio.CheerioAPI, table: cheerio.Cheerio<any>): string {
  const rows = table.find('tr').toArray().map(tr => $(tr).find('th, td').toArray().map(c => clean($(c).text())))
  if (!rows.length) return ''
  const [head, ...body] = rows
  return `${head.join(' ')}: ${body.map(r => r.length > 1 ? `${r[0]}. ${r.slice(1).join(' ')}` : r[0]).join(' · ')}`
}

/**
 * Every headed section of the page after the proficiency lines: its features, variants and the
 * rest (the overlay names which one is the background's feature), plus the Suggested
 * Characteristics tables and any table of spells added to a spellcaster's list (Ravnica guild
 * spells, Strixhaven college spells). Pages lay these out differently (h1 "Features" with h2s, an
 * h2 "Feature: Down Low", no heading at all), so every h1–h4 starts a section.
 */
function pageSections($: cheerio.CheerioAPI, content: cheerio.Cheerio<any>) {
  const sections: { name: string; description: string }[] = []
  const characteristics: Record<'personalityTraits' | 'ideals' | 'bonds' | 'flaws', string[]> = { personalityTraits: [], ideals: [], bonds: [], flaws: [] }
  const expandedSpells: { level: number; spells: string[] }[] = []
  let current: { name: string; parts: string[] } | null = null
  let table: keyof typeof characteristics | null = null
  const close = () => {
    if (current && !CHARACTERISTIC.test(current.name)) {
      sections.push({ name: current.name, description: current.parts.filter(Boolean).join('\n').slice(0, 2400) })
    }
    current = null
  }
  // Blocks in document order, leaving out those inside a table or list (read with their parent)
  const blocks = content.find('h1, h2, h3, h4, p, ul, ol, table').toArray().filter(el => $(el).parents('table, ul, ol').length === 0)
  for (const el of blocks) {
    const $el = $(el)
    const text = clean($el.text())
    if ($el.is('h1, h2, h3, h4')) {
      close()
      const heading = text.replace(/:$/, '')
      const key = heading.match(CHARACTERISTIC)?.[1].toLowerCase()
      table = key ? CHARACTERISTIC_KEY[key] : null
      if (!table && heading && !/^(features?|variants?|suggested characteristics)$/i.test(heading)) current = { name: heading, parts: [] }
      continue
    }
    if ($el.is('table')) {
      // A spell table's head row can sit under a caption row ("Prismari Spells")
      const head = clean($el.find('tr').slice(0, 2).text()).toLowerCase()
      if (/spell level/.test(head)) {
        for (const tr of $el.find('tr').toArray()) {
          const cells = $(tr).find('td').toArray()
          if (!cells.length) continue
          const level = /cantrip/i.test($(cells[0]).text()) ? 0 : parseInt($(cells[0]).text(), 10)
          const spells = $(tr).find('a[href*="/spell:"]').toArray().map(a => ($(a).attr('href') ?? '').split('/spell:')[1]).filter(Boolean)
          if (!Number.isNaN(level) && spells.length) expandedSpells.push({ level, spells })
        }
      } else if (table && characteristics[table].length === 0) {
        characteristics[table] = $el.find('tr').toArray().slice(1)
          .map(tr => clean($(tr).find('td').last().text())).filter(Boolean)
        continue
      }
      current?.parts.push(tableText($, $el))
      continue
    }
    if (!current) continue
    if ($el.is('ul, ol')) current.parts.push($el.children('li').toArray().map(li => `• ${clean($(li).text())}`).join('\n'))
    else current.parts.push(text)
  }
  close()
  return { sections, characteristics, expandedSpells }
}

function pageTitle($: cheerio.CheerioAPI): string {
  return $('.page-title span, .page-title').first().text().trim()
    || $('h1').first().text().replace(/- DND 5th Edition/i, '').trim()
}

async function parseBackground(url: string, book: string, force: boolean): Promise<Record<string, unknown> | null> {
  try {
    const html = await fetchPage(`${BASE}${url}`, force)
    const $ = cheerio.load(html)
    const content = $('#page-content')
    const rawName = pageTitle($)
    if (!rawName) return null
    const name = bookTitle(rawName.replace(/^background:\s*/i, '').trim())
    const text = content.text()
    const slug = url.split('/background:')[1]

    const skillMatch = text.match(/skill proficiencies?:([^\n.]+)/i)
    const skillProficiencies: string[] = []
    if (skillMatch) {
      skillMatch[1].split(/,|\band\b/).forEach(s => {
        const key = SKILL_MAP[s.trim().toLowerCase()]
        if (key) skillProficiencies.push(key)
      })
    }

    const toolMatch = text.match(/tool proficiencies?:([^\n.]+)/i)
    const toolProficiencies: string[] = toolMatch
      ? toolMatch[1].replace(/\s*\(such as [^)]*\)/gi, '').split(',').map(s => s.trim().replace(/^and\s+/i, '').replace(/’/g, "'"))
        .filter(s => s.length > 1 && s.length < 60 && !/^special\b/i.test(s)).slice(0, 4)
      : []

    const langMatch = text.match(/languages?:([^\n.]+)/i)
    const langText = langMatch?.[1].toLowerCase() ?? ''
    const languageCount = !langMatch || /\bnone\b/.test(langText) ? 0
      : /\btwo\b|\b2\b/.test(langText) ? 2
      : 1

    // "A crowbar, a set of dark common clothes including a hood, and a pouch containing 15gp"
    // → ["A crowbar", "a set of dark common clothes including a hood", "a pouch"]
    // (the gold is startingGold)
    const equipment = equipmentLine($, content)
    // The coins: "a pouch containing 15 gp", "a leather pouch with 10 gp", "1pp (an Orzhov-minted
    // 10-zino coin)", or else the last amount that isn't something's worth ("and 5gp", "(10gp)")
    const gold = equipment.match(/\b(?:containing|with)\s+(\d+)\s*(gp|pp)\b/i)
      ?? [...equipment.matchAll(/(?<!worth\s)(\d+)\s*(gp|pp)\b/gi)].at(-1)
    const startingGold = gold ? Number(gold[1]) * (gold[2].toLowerCase() === 'pp' ? 10 : 1) : 0
    const startingEquipment = splitTopLevel(equipment)
      .map(s => s.trim().replace(/^and\s+/i, '').replace(/\s+containing\s+\d+\s*gp\.?$/i, '').replace(/\.$/, '').trim())
      .filter(s => s.length > 2 && !/^\d+\s*(?:gp|sp|cp)$/i.test(s))

    const { sections, characteristics, expandedSpells } = pageSections($, content)
    const featureSection = sections.find(s => /^feature:\s*\S/i.test(s.name))

    return {
      slug,
      name,
      book,
      skillProficiencies,
      toolProficiencies,
      languages: languageCount,
      startingEquipment,
      startingGold,
      // backgroundOverlay names the feature; its text comes from `sections` (merge.ts)
      feature: { name: featureSection?.name.replace(/^feature:\s*/i, '') ?? '', description: featureSection?.description ?? '' },
      sections,
      ...(expandedSpells.length ? { expandedSpells } : {}),
      ...characteristics,
      source: { ...SOURCE, url: `${BASE}${url}` },
    }
  } catch (err) {
    console.warn(`  WARN: failed to parse background ${url}: ${err}`)
    return null
  }
}

export async function scrapeBackgrounds(force: boolean): Promise<{ results: unknown[]; failures: string[] }> {
  const total = BACKGROUND_SOURCES.reduce((n, g) => n + g.urls.length, 0)
  console.log(`  Scraping ${total} backgrounds across ${BACKGROUND_SOURCES.length} source books...`)
  const results: unknown[] = []
  const failures: string[] = []
  for (const { book, urls } of BACKGROUND_SOURCES) {
    for (const url of urls) {
      const bg = await parseBackground(url, book, force)
      if (bg) results.push(bg)
      else failures.push(url)
    }
  }
  return { results, failures }
}
