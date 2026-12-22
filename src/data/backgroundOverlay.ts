import type { BackgroundDef } from '../content/loaders'

/**
 * Background enrichment overlay. Keyed by background slug.
 *
 * The scraper reads each background page into headed `sections` (features, variants and
 * characteristic tables alike), so this names which section is the background's feature
 * (`featureName`) and which others are features too (`alsoFeatures`); merge.ts fills in their
 * text from the page. `grantsFeat` is a feat the background gives (one of several when it lists
 * more: the player picks).
 */
export const BACKGROUND_OVERLAY: Record<string, Partial<BackgroundDef>> = {

  // ── Player's Handbook ─────────────────────────────────────────────────────

  'acolyte': { featureName: 'Shelter of the Faithful' },
  'charlatan': { featureName: 'False Identity' },
  'criminal': {
    featureName: 'Criminal Contact',
    variants: [{ slug: 'spy', name: 'Spy', section: 'Spy',
      gains: ['The same skills, tools and Criminal Contact, learned as an espionage agent'], givesUp: ['Nothing: a different story for the same background'] }],
  },
  'entertainer': {
    featureName: 'By Popular Demand',
    variants: [{ slug: 'gladiator', name: 'Gladiator', section: 'Gladiator',
      gains: ['An inexpensive but unusual weapon (such as a trident or net) in your equipment', 'By Popular Demand in arenas and fighting pits'],
      givesUp: ['The musical instrument in your equipment'],
      equipment: [{ from: 'A musical instrument', to: ['An inexpensive but unusual weapon (such as a trident or net)'] }] }],
  },
  'folk-hero': { featureName: 'Rustic Hospitality' },
  'guild-artisan': {
    featureName: 'Guild Membership',
    variants: [
      { slug: 'guild-merchant', name: 'Guild Merchant', section: 'Guild Merchant',
        gains: ["Proficiency with navigator's tools", 'A mule and a cart'],
        givesUp: ["Proficiency with a type of artisan's tools", "The artisan's tools in your equipment"],
        toolProficiencies: ["Navigator's tools"], equipment: [{ from: "A set of artisan's tools", to: ['A mule', 'A cart'] }] },
      { slug: 'guild-merchant-language', name: 'Guild Merchant (a language)', section: 'Guild Merchant',
        gains: ['One more language of your choice', 'A mule and a cart'],
        givesUp: ["Proficiency with a type of artisan's tools", "The artisan's tools in your equipment"],
        toolProficiencies: [], languages: 2, equipment: [{ from: "A set of artisan's tools", to: ['A mule', 'A cart'] }] },
    ],
  },
  'hermit': { featureName: 'Discovery' },
  'noble': {
    featureName: 'Position of Privilege',
    variants: [
      { slug: 'knight', name: 'Knight', section: 'Noble: Knight', featureName: 'Retainers',
        gains: ['Retainers: three retainers loyal to your family, one of them a noble squire'], givesUp: ['Position of Privilege'] },
      { slug: 'retainers', name: 'Retainers', featureName: 'Retainers',
        gains: ['Retainers: three commoner retainers loyal to your family'], givesUp: ['Position of Privilege'] },
    ],
  },
  'outlander': { featureName: 'Wanderer' },
  'sage': { featureName: 'Researcher' },
  'sailor': {
    featureName: "Ship's Passage",
    variants: [{ slug: 'pirate', name: 'Pirate', section: 'Pirate', featureName: 'Bad Reputation',
      gains: ['Bad Reputation: people fear you, so you get away with minor crimes in civilized settlements'], givesUp: ["Ship's Passage"] }],
  },
  'soldier': { featureName: 'Military Rank' },
  'urchin': { featureName: 'City Secrets' },

  // ── Sword Coast Adventurer's Guide ────────────────────────────────────────

  'city-watch': {
    featureName: "Watcher's Eye",
    variants: [{ slug: 'investigator', name: 'Investigator', section: 'Investigator', skillProficiencies: ['insight', 'investigation'],
      gains: ['Investigation proficiency'], givesUp: ['Athletics proficiency'] }],
  },
  'clan-crafter': { featureName: 'Respect of the Stout Folk' },
  // SCAG p.151: History, plus one of Arcana, Nature and Religion (the scraper read all three as given)
  'cloistered-scholar': { featureName: 'Library Access', skillProficiencies: ['history'], skillChoices: { count: 1, from: ['arcana', 'nature', 'religion'] } },
  'courtier': { featureName: 'Court Functionary' },
  // Insight and one Intelligence, Wisdom or Charisma skill suited to the faction
  'faction-agent': { featureName: 'Safe Haven', skillChoices: { count: 1, from: ['arcana', 'history', 'investigation', 'nature', 'religion', 'animalHandling', 'insight', 'medicine', 'perception', 'survival', 'deception', 'intimidation', 'performance', 'persuasion'] } },
  'far-traveler': { featureName: 'All Eyes on You' },
  // SCAG p.150: Survival, plus one of Arcana, History and Religion
  'inheritor': { featureName: 'Inheritance', skillProficiencies: ['survival'], skillChoices: { count: 1, from: ['arcana', 'history', 'religion'] } },
  // SCAG p.153: Persuasion, plus one of Arcana, History, Nature and Religion
  'knight-of-the-order': { featureName: 'Knightly Regard', skillProficiencies: ['persuasion'], skillChoices: { count: 1, from: ['arcana', 'history', 'nature', 'religion'] } },
  'mercenary-veteran': { featureName: 'Mercenary Life' },
  // SCAG p.153: two of Deception, Insight, Persuasion and Stealth
  'urban-bounty-hunter': { featureName: 'Ear to the Ground', skillProficiencies: [], skillChoices: { count: 2, from: ['deception', 'insight', 'persuasion', 'stealth'] } },
  'uthgardt-tribe-member': { featureName: 'Uthgardt Heritage' },
  'waterdhavian-noble': { featureName: 'Kept in Style' },

  // ── Strixhaven: A Curriculum of Chaos ─────────────────────────────────────
  // Each gives the Strixhaven Initiate feat for its college; the college's spells join a caster's list

  'lorehold-student': { featureName: 'Lorehold Initiate', grantsFeat: { slugs: ['strixhaven-initiate'], choice: 'lorehold' } },
  'prismari-student': { featureName: 'Prismari Initiate', grantsFeat: { slugs: ['strixhaven-initiate'], choice: 'prismari' } },
  'quandrix-student': { featureName: 'Quandrix Initiate', grantsFeat: { slugs: ['strixhaven-initiate'], choice: 'quandrix' } },
  'silverquill-student': { featureName: 'Silverquill Initiate', grantsFeat: { slugs: ['strixhaven-initiate'], choice: 'silverquill' } },
  'witherbloom-student': { featureName: 'Witherbloom Initiate', grantsFeat: { slugs: ['strixhaven-initiate'], choice: 'witherbloom' } },

  // ── Guildmasters' Guide to Ravnica ────────────────────────────────────────

  'azorius-functionary': { featureName: 'Legal Authority', alsoFeatures: ['Azorius Guild Spells'] },
  'boros-legionnaire': { featureName: 'Legion Station', alsoFeatures: ['Boros Guild Spells'] },
  'dimir-operative': { featureName: 'False Identity', alsoFeatures: ['Dimir Guild Spells'] },
  'golgari-agent': { featureName: 'Undercity Paths', alsoFeatures: ['Golgari Guild Spells'] },
  'gruul-anarch': { featureName: 'Rubblebelt Refuge', alsoFeatures: ['Gruul Guild Spells'] },
  'izzet-engineer': { featureName: 'Urban Infrastructure', alsoFeatures: ['Izzet Guild Spells'] },
  'orzhov-representative': { featureName: 'Leverage', alsoFeatures: ['Orzhov Guild Spells'] },
  'rakdos-cultist': { featureName: 'Fearsome Reputation', alsoFeatures: ['Rakdos Guild Spells'] },
  'selesnya-initiate': { featureName: "Conclave's Shelter", alsoFeatures: ['Selesnya Guild Spells'] },
  'simic-scientist': { featureName: 'Researcher', alsoFeatures: ['Simic Guild Spells'] },

  // ── The Wild Beyond the Witchlight ────────────────────────────────────────

  'feylost': { featureName: 'Feywild Connection' },
  'witchlight-hand': { featureName: 'Carnival Fixture' },

  // ── Ghosts of Saltmarsh ───────────────────────────────────────────────────

  'fisher': { featureName: 'Harvest the Water', alsoFeatures: ['Fishing Tale'] },
  'marine': { featureName: 'Steady' },
  'shipwright': { featureName: "I'll Patch It!" },
  'smuggler': { featureName: 'Down Low' },

  // ── Explorer's Guide to Wildemount ────────────────────────────────────────

  'grinner': { featureName: 'Ballad of the Grinning Fool' },
  'volstrucker-agent': { featureName: 'Shadow Network' },

  // ── Mythic Odysseys of Theros ─────────────────────────────────────────────

  'athlete': { featureName: 'Echoes of Victory' },

  // ── Eberron: Rising from the Last War ─────────────────────────────────────

  'house-agent': { featureName: 'House Connection' },

  // ── Tomb of Annihilation ──────────────────────────────────────────────────

  'anthropologist': { featureName: 'Adept Linguist' },
  'archaeologist': { featureName: 'Historical Knowledge' },

  // ── Curse of Strahd ───────────────────────────────────────────────────────

  // CoS p.209: two of Arcana, Investigation, Religion and Survival
  'haunted-one': { featureName: 'Heart of Darkness', skillProficiencies: [], skillChoices: { count: 2, from: ['arcana', 'investigation', 'religion', 'survival'] } },

  // ── Baldur's Gate: Descent into Avernus ───────────────────────────────────

  'faceless': { featureName: 'Dual Personalities' },

  // ── Acquisitions Incorporated ─────────────────────────────────────────────

  'celebrity-adventurers-scion': { featureName: 'Name Dropping' },
  'failed-merchant': { featureName: 'Supply Chain' },
  'gambler': { featureName: 'Never Tell Me the Odds' },
  'plaintiff': { featureName: 'Legalese' },
  'rival-intern': { featureName: 'Inside Informant' },

  // ── Spelljammer: Adventures in Space ──────────────────────────────────────

  'astral-drifter': { featureName: 'Divine Contact', alsoFeatures: ['Longevity'], grantsFeat: { slugs: ['magic-initiate'], choice: 'cleric' } },
  'wildspacer': { featureName: 'Wildspace Adaptation', grantsFeat: { slugs: ['tough'] } },

  // ── Planescape: Adventures in the Multiverse ──────────────────────────────

  'gate-warden': { featureName: 'Planar Infusion', grantsFeat: { slugs: ['scion-of-the-outer-planes'] } },
  // Arcana and the faction's skill (Sigil Faction Affinities) or one of your choice
  'planar-philosopher': { featureName: 'Conviction', grantsFeat: { slugs: ['scion-of-the-outer-planes'] }, skillChoices: { count: 1, from: ['acrobatics', 'animalHandling', 'athletics', 'deception', 'history', 'insight', 'intimidation', 'investigation', 'medicine', 'nature', 'perception', 'performance', 'persuasion', 'religion', 'sleightOfHand', 'stealth', 'survival'] } },

  // ── The Book of Many Things ───────────────────────────────────────────────

  'rewarded': { featureName: "Fortune's Favor", grantsFeat: { slugs: ['lucky', 'magic-initiate', 'skilled'] } },
  'ruined': { featureName: 'Still Standing', grantsFeat: { slugs: ['alert', 'skilled', 'tough'] } },

  // ── Dragonlance: Shadow of the Dragon Queen ───────────────────────────────

  'knight-of-solamnia': { featureName: 'Squire of Solamnia', grantsFeat: { slugs: ['squire-of-solamnia'] } },
  'mage-of-high-sorcery': { featureName: 'Initiate of High Sorcery', grantsFeat: { slugs: ['initiate-of-high-sorcery'] } },

  // ── Bigby Presents: Glory of the Giants ───────────────────────────────────

  'giant-foundling': { featureName: 'Strike of the Giants', grantsFeat: { slugs: ['strike-of-the-giants'] } },
  'rune-carver': { featureName: 'Rune Shaper', grantsFeat: { slugs: ['rune-shaper'] } },

  // The Adventurers League backgrounds name their feature on the page ("Feature: Double Agent")

  'hillsfar-merchant': {
    variants: [{ slug: 'trade-contact', name: 'Trade Contact', featureName: 'Trade Contact',
      gains: ['Trade Contact: once per session, family contacts give you local news or pass a message (Moonsea and Sword Coast)'], givesUp: ['Factor'] }],
  },

  // ── Van Richten's Guide to Ravenloft ──────────────────────────────────────

  // Two of Insight, Investigation and Perception
  'investigator': { featureName: 'Official Inquiry', skillProficiencies: [], skillChoices: { count: 2, from: ['insight', 'investigation', 'perception'] } },
}
