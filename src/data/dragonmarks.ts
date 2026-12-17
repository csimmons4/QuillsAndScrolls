import type { FeatSpell } from '../content/loaders'

// Eberron: Rising from the Last War's dragonmarks. A dwarf, elf, gnome or halfling takes one as a
// subrace (raceData.ts); a human, half-elf or half-orc as a variant (raceVariants.ts).

export interface Dragonmark {
  name: string
  traits: string[]
  grantedSpells: FeatSpell[]
  expandedSpells: string[]   // Spells of the Mark: spell slugs a Spellcasting or Pact Magic class can take
}

const slugOf = (name: string) => name.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th']

/** A spell the mark lets you cast without a slot: a cantrip at will, anything else once per long rest */
const innate = (name: string, level: number, minLevel?: number): FeatSpell => ({
  slug: slugOf(name), name, level,
  ...(level > 0 ? { usesPerLongRest: 1 } : {}),
  ...(minLevel ? { minLevel } : {}),
})

function mark(name: string, traits: string[], grantedSpells: FeatSpell[], spellsOfTheMark: string[][]): Dragonmark {
  // The mark's spells are cast with the ability its trait names ("…, each 1/LR, INT-based")
  const ability = traits.join(' ').match(/\b(STR|DEX|CON|INT|WIS|CHA)-based/)?.[1].toLowerCase() as FeatSpell['ability']
  return {
    name,
    traits: [...traits, `Spells of the Mark (with Spellcasting or Pact Magic, these join your class's spell list): ${spellsOfTheMark.map((names, i) => `${ORDINAL[i]} ${names.join(', ')}`).join(' · ')}`],
    grantedSpells: grantedSpells.map(s => ({ ...s, ability })),
    expandedSpells: spellsOfTheMark.flat().map(slugOf),
  }
}

export const DRAGONMARKS = {
  detection: mark('Mark of Detection', [
    'Deductive Intuition (add a d4 to Investigation and Insight checks)',
    'Magical Detection (Detect Magic and Detect Poison and Disease, and See Invisibility from 3rd level, each 1/LR, INT-based)',
  ], [innate('Detect Magic', 1), innate('Detect Poison and Disease', 1), innate('See Invisibility', 2, 3)],
  [['Detect Magic', 'Detect Poison and Disease'], ['Detect Thoughts', 'Find Traps'], ['Clairvoyance', 'Nondetection'], ['Arcane Eye', 'Divination'], ['Legend Lore']]),

  finding: mark('Mark of Finding', [
    'Darkvision 60ft',
    "Hunter's Intuition (add a d4 to Perception and Survival checks)",
    "Finder's Magic (Hunter's Mark, and Locate Object from 3rd level, each 1/LR, WIS-based)",
  ], [innate("Hunter's Mark", 1), innate('Locate Object', 2, 3)],
  [['Faerie Fire', 'Longstrider'], ['Locate Animals or Plants', 'Locate Object'], ['Clairvoyance', 'Speak with Plants'], ['Divination', 'Locate Creature'], ['Commune with Nature']]),

  handling: mark('Mark of Handling', [
    'Wild Intuition (add a d4 to Animal Handling and Nature checks)',
    'Primal Connection (Animal Friendship and Speak with Animals, each 1/LR, WIS-based)',
    'The Bigger They Are (from 3rd level, those two spells can also target a beast or monstrosity with INT 3 or lower)',
  ], [innate('Animal Friendship', 1), innate('Speak with Animals', 1)],
  [['Animal Friendship', 'Speak with Animals'], ['Beast Sense', 'Calm Emotions'], ['Beacon of Hope', 'Conjure Animals'], ['Aura of Life', 'Dominate Beast'], ['Awaken']]),

  healing: mark('Mark of Healing', [
    'Medical Intuition (add a d4 to Medicine checks and checks with an herbalism kit)',
    'Healing Touch (Cure Wounds, and Lesser Restoration from 3rd level, each 1/LR, WIS-based)',
  ], [innate('Cure Wounds', 1), innate('Lesser Restoration', 2, 3)],
  [['Cure Wounds', 'Healing Word'], ['Lesser Restoration', 'Prayer of Healing'], ['Aura of Vitality', 'Mass Healing Word'], ['Aura of Purity', 'Aura of Life'], ['Greater Restoration']]),

  hospitality: mark('Mark of Hospitality', [
    "Ever Hospitable (add a d4 to Persuasion checks and checks with brewer's supplies or cook's utensils)",
    "Innkeeper's Magic (Prestidigitation cantrip; Purify Food and Drink and Unseen Servant, each 1/LR, CHA-based)",
  ], [innate('Prestidigitation', 0), innate('Purify Food and Drink', 1), innate('Unseen Servant', 1)],
  [['Goodberry', 'Sleep'], ['Aid', 'Calm Emotions'], ['Create Food and Water', "Leomund's Tiny Hut"], ['Aura of Purity', "Mordenkainen's Private Sanctum"], ['Hallow']]),

  making: mark('Mark of Making', [
    "Artisan's Intuition (add a d4 to Arcana checks and checks with artisan's tools)",
    "Artisan's Gift (proficiency with one type of artisan's tools)",
    'Spellsmith (Mending cantrip; Magic Weapon 1/LR, lasting 1 hour without concentration, INT-based)',
  ], [innate('Mending', 0), innate('Magic Weapon', 2)],
  [['Identify', "Tenser's Floating Disk"], ['Continual Flame', 'Magic Weapon'], ['Conjure Barrage', 'Elemental Weapon'], ['Fabricate', 'Stone Shape'], ['Creation']]),

  passage: mark('Mark of Passage', [
    "Courier's Speed (walking speed 35ft)",
    'Intuitive Motion (add a d4 to Acrobatics checks and checks to drive or maintain a land vehicle)',
    'Magical Passage (Misty Step 1/LR, DEX-based)',
  ], [innate('Misty Step', 2)],
  [['Expeditious Retreat', 'Jump'], ['Misty Step', 'Pass without Trace'], ['Blink', 'Phantom Steed'], ['Dimension Door', 'Freedom of Movement'], ['Teleportation Circle']]),

  scribing: mark('Mark of Scribing', [
    "Gifted Scribe (add a d4 to History checks and checks with calligrapher's supplies)",
    "Scribe's Insight (Message cantrip; Comprehend Languages, and Magic Mouth from 3rd level, each 1/LR, INT-based)",
  ], [innate('Message', 0), innate('Comprehend Languages', 1), innate('Magic Mouth', 2, 3)],
  [['Comprehend Languages', 'Illusory Script'], ['Animal Messenger', 'Silence'], ['Sending', 'Tongues'], ['Arcane Eye', 'Divination'], ['Dream']]),

  sentinel: mark('Mark of Sentinel', [
    "Sentinel's Intuition (add a d4 to Insight and Perception checks)",
    "Guardian's Shield (Shield 1/LR, WIS-based)",
    'Vigilant Guardian (reaction: when a creature within 5ft is hit, swap places and take the hit, 1/LR)',
  ], [innate('Shield', 1)],
  [['Compelled Duel', 'Shield of Faith'], ['Warding Bond', 'Zone of Truth'], ['Counterspell', 'Protection from Energy'], ['Death Ward', 'Guardian of Faith'], ["Bigby's Hand"]]),

  shadow: mark('Mark of Shadow', [
    'Cunning Intuition (add a d4 to Stealth and Performance checks)',
    'Shape Shadows (Minor Illusion cantrip, and Invisibility 1/LR from 3rd level, CHA-based)',
  ], [innate('Minor Illusion', 0), innate('Invisibility', 2, 3)],
  [['Disguise Self', 'Silent Image'], ['Darkness', 'Pass without Trace'], ['Clairvoyance', 'Major Image'], ['Greater Invisibility', 'Hallucinatory Terrain'], ['Mislead']]),

  storm: mark('Mark of Storm', [
    "Windwright's Intuition (add a d4 to Acrobatics checks and checks with navigator's tools)",
    "Storm's Boon (lightning resistance)",
    'Headwinds (Gust cantrip, and Gust of Wind 1/LR from 3rd level, CHA-based)',
  ], [innate('Gust', 0), innate('Gust of Wind', 2, 3)],
  [['Feather Fall', 'Fog Cloud'], ['Gust of Wind', 'Levitate'], ['Sleet Storm', 'Wind Wall'], ['Conjure Minor Elementals', 'Control Water'], ['Conjure Elemental']]),

  warding: mark('Mark of Warding', [
    "Warder's Intuition (add a d4 to Investigation checks and checks with thieves' tools)",
    'Wards and Seals (Alarm and Mage Armor, and Arcane Lock from 3rd level, each 1/LR, INT-based)',
  ], [innate('Alarm', 1), innate('Mage Armor', 1), innate('Arcane Lock', 2, 3)],
  [['Alarm', 'Armor of Agathys'], ['Arcane Lock', 'Knock'], ['Glyph of Warding', 'Magic Circle'], ["Leomund's Secret Chest", "Mordenkainen's Faithful Hound"], ['Antilife Shell']]),
} satisfies Record<string, Dragonmark>
