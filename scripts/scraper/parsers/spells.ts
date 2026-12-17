import * as cheerio from 'cheerio'
import { fetchPage } from '../fetcher.js'
import { bookTitle } from '../bookTitle.js'

const BASE = 'https://dnd5e.wikidot.com'
const SOURCE = { site: 'dnd5e.wikidot.com', license: 'CC BY-SA 3.0', url: '' }

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

async function enumerateSpellUrls(force: boolean): Promise<string[]> {
  const html = await fetchPage(`${BASE}/spells`, force)
  const $ = cheerio.load(html)
  const urls: string[] = []
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') ?? ''
    if (href.startsWith('/spell:')) {
      const full = `${BASE}${href}`
      if (!urls.includes(full)) urls.push(full)
    }
  })
  return urls
}

/** A spell, null when the page failed, or 'playtest' for Unearthed Arcana (left out, like UA races and feats) */
async function parseSpell(url: string, force: boolean): Promise<Record<string, unknown> | 'playtest' | null> {
  try {
    const html = await fetchPage(url, force)
    const $ = cheerio.load(html)
    const content = $('#page-content')

    let name = $('.page-title span, .page-title').first().text().trim()
      || $('h1').first().text().replace(/- DND 5th Edition/i, '').trim()
      || content.find('strong').first().text().trim()
    if (!name) return null
    name = bookTitle(name)

    const text = content.text()
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
    const book = lines.find(l => /^Sources?\s*[:-]/i.test(l))?.replace(/^Sources?\s*[:-]\s*/i, '').trim()
    if (book && /^Unearthed Arcana/i.test(book)) return 'playtest'

    let level = 0
    let school = ''
    let castingTime = ''
    let range = ''
    let components = ''
    let duration = ''
    let description = ''
    let higherLevels = ''
    const classes: string[] = []

    for (const line of lines) {
      const lower = line.toLowerCase()
      if (lower.startsWith('casting time:')) castingTime = line.replace(/casting time:/i, '').trim()
      else if (lower.startsWith('range:')) range = line.replace(/range:/i, '').trim()
      else if (lower.startsWith('components:')) components = line.replace(/components:/i, '').trim()
      else if (lower.startsWith('duration:')) duration = line.replace(/duration:/i, '').trim()
      else if (/^spell lists?\s*[.:]/.test(lower)) {
        const rest = line.replace(/spell lists?[:.]*/i, '').trim()
        rest.split(',').forEach(c => {
          // Normalize: lowercase, strip "(Optional)"/"(Dunamancy)"/"(Graviturgy)" etc., skip "None"
          const raw = c.trim()
          const normalized = raw.toLowerCase().replace(/\s*\(.*?\)/g, '').trim()
          if (normalized && normalized !== 'none') classes.push(normalized)
        })
      }
    }

    const levelMatch = text.match(/(\d+)(?:st|nd|rd|th)[- ]level\s+(\w+)/i)
    if (levelMatch) {
      level = parseInt(levelMatch[1], 10)
      school = levelMatch[2]
    } else if (/cantrip/i.test(text)) {
      level = 0
      const schoolMatch = text.match(/(\w+)\s+cantrip/i)
      if (schoolMatch) school = schoolMatch[1]
    }
    // "1st-level divination (ritual)" — the tag sits on the level/school line
    const ritual = /(?:\d+(?:st|nd|rd|th)[- ]level\s+\w+|\w+\s+cantrip)\s*\(ritual\)/i.test(text)
    // Normalize school to Title Case
    if (school) school = school.charAt(0).toUpperCase() + school.slice(1).toLowerCase()

    const descStart = text.indexOf(duration)
    if (descStart > -1) {
      const rest = text.slice(descStart + duration.length).trim()
      const higherIdx = rest.toLowerCase().indexOf('at higher levels')
      if (higherIdx > -1) {
        // "At Higher Levels" is one paragraph; anything after it (Summon Draconic Spirit's stat
        // block) belongs to the spell's text
        const hl = rest.slice(higherIdx).trim()
        const nl = hl.indexOf('\n')
        higherLevels = nl > -1 ? hl.slice(0, nl).trim() : hl
        description = [rest.slice(0, higherIdx).trim(), nl > -1 ? hl.slice(nl).trim() : ''].filter(Boolean).join('\n')
      } else {
        description = rest.trim()
      }
    }

    return {
      slug: url.split('/spell:')[1],
      name,
      level,
      school,
      castingTime,
      range,
      components,
      duration,
      description: description.replace(/\s*Spell Lists?\s*[.:].*$/is, '').trim().slice(0, 5000),
      // Drop the "At Higher Levels." label (the UI adds its own) and the trailing class list
      higherLevels: higherLevels.replace(/^At Higher Levels[.:]?\s*/i, '').replace(/\s*Spell Lists?[.:].*$/is, '').trim().slice(0, 1000) || undefined,
      classes,
      ...(ritual ? { ritual: true } : {}),
      source: { ...SOURCE, url, ...(book ? { book } : {}) },
    }
  } catch (err) {
    console.warn(`  WARN: failed to parse ${url}: ${err}`)
    return null
  }
}

export async function scrapeSpells(force: boolean): Promise<{ results: unknown[]; failures: string[] }> {
  console.log('  Enumerating spell URLs...')
  const urls = await enumerateSpellUrls(force)
  console.log(`  Found ${urls.length} spells`)
  const results: unknown[] = []
  const failures: string[] = []
  for (const url of urls) {
    const spell = await parseSpell(url, force)
    if (spell === 'playtest') continue
    if (spell) results.push(spell)
    else failures.push(url)
  }
  return { results, failures }
}
