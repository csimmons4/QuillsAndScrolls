import type { Ability, Character } from '../character/model'
import { BATTLE_MASTER_MANEUVERS } from './classData'
import { DRACONIC_ANCESTRIES } from './raceData'
import { DAMAGE_TYPES } from '../character/conditionEffects'

/** One option of a subclass choice (a divine affinity, an Arcane Shot) */
export interface SubclassChoiceOption {
  key: string
  name: string
  description?: string
  /** A spell it teaches: known, and not counted against spells known (Divine Soul's affinity spell) */
  spell?: { slug: string; name: string; level: number }
}

/** A choice a subclass (or a fighting style, or a pact boon) asks for, which the Creator's class step
 *  never did: saved as featuresChosen `key`, a list of picks. Its effects are worked out from the
 *  picks (subclassChoiceEffects), never stored on the character. */
export interface SubclassChoice {
  key: string
  /** The feature it belongs to, as its card names it */
  feature: string
  /** What to choose, shown above the picker */
  label: string
  kind: 'option' | 'skill' | 'skill-or-language' | 'language' | 'tool' | 'cantrip' | 'weapon'
  /** How many are known from each class level on: [[3, 2], [7, 3]] */
  counts: Array<[number, number]>
  classSlug: string
  subclassSlug?: string
  /** When this applies: in place of a subclass (a fighting style, a pact boon), or as well as it
   *  (Iron Mind's pick only with Wisdom saves already, the Tiger aspect's skills) */
  when?: (char: ChoiceChar) => boolean
  options?: SubclassChoiceOption[]
  /** Skills (keys), weapons (names) or cantrips (slugs) it may come from */
  from?: string[]
  /** Cantrips from this class's list (`any`: every list) */
  spellList?: string
  /** What the spells it teaches are cast with */
  ability?: Ability
  /** Its skills get expertise (Blessings of Knowledge) */
  expertise?: boolean
  /** Artisan's tools only (Student of War) */
  artisan?: boolean
  /** Gaming sets only (Master of Intrigue) */
  gaming?: boolean
}

/** What the choices look at: the classes and picks, and the saving throws when known */
export type ChoiceChar = Pick<Character, 'featuresChosen' | 'classes'> & { saveProficiencies?: string[] }

/** Iron Mind and Elegant Courtier: proficiency in INT or CHA saves for a character who already has WIS saves */
const SAVE_INSTEAD: SubclassChoiceOption[] = [
  { key: 'int', name: 'Intelligence saves', description: 'Proficiency in Intelligence saving throws' },
  { key: 'cha', name: 'Charisma saves', description: 'Proficiency in Charisma saving throws' },
]
const hasWisSaves = (c: ChoiceChar) => !!c.saveProficiencies?.includes('wis')

// Kensei weapons: simple or martial weapons without the heavy or special property, and the longbow (XGtE p.34)
const KENSEI_WEAPONS = ['Club', 'Dagger', 'Greatclub', 'Handaxe', 'Javelin', 'Light hammer', 'Mace', 'Quarterstaff', 'Sickle', 'Spear',
  'Light crossbow', 'Dart', 'Shortbow', 'Sling', 'Battleaxe', 'Flail', 'Longsword', 'Morningstar', 'Rapier', 'Scimitar', 'Shortsword',
  'Trident', 'War pick', 'Warhammer', 'Whip', 'Blowgun', 'Hand crossbow', 'Longbow']

// Arcane Shot options (XGtE p.29). The save DC is 8 + proficiency bonus + INT; the damage grows at fighter 18.
const ARCANE_SHOTS: SubclassChoiceOption[] = [
  { key: 'banishing', name: 'Banishing Arrow', description: 'The creature hit makes a Charisma save or is banished to the Feywild: speed 0 and incapacitated, it reappears at the end of its next turn. At 18th level it also takes 2d6 force damage.' },
  { key: 'beguiling', name: 'Beguiling Arrow', description: 'The creature hit takes an extra 2d6 psychic damage (4d6 at 18th) and makes a Wisdom save or is charmed by an ally of yours within 30 feet of it until the start of your next turn; it ends if that ally harms it.' },
  { key: 'bursting', name: 'Bursting Arrow', description: 'The creature hit and every other creature within 10 feet of it take 2d6 force damage (4d6 at 18th).' },
  { key: 'enfeebling', name: 'Enfeebling Arrow', description: 'The creature hit takes an extra 2d6 necrotic damage (4d6 at 18th) and makes a Constitution save or its weapon attacks deal half damage until the start of your next turn.' },
  { key: 'grasping', name: 'Grasping Arrow', description: 'The creature hit takes an extra 2d6 poison damage, its speed drops by 10 feet, and it takes 2d6 slashing damage the first time each turn it moves 1 foot or more without teleporting (both 4d6 at 18th). It lasts 1 minute, or until a Strength (Athletics) check against your Arcane Shot DC removes it.' },
  { key: 'piercing', name: 'Piercing Arrow', description: 'No attack roll: the arrow flies in a 1-foot-wide, 30-foot line through objects and cover. Each creature in it makes a Dexterity save, taking the arrow’s damage plus 1d6 piercing (2d6 at 18th) on a failure, half on a success.' },
  { key: 'seeking', name: 'Seeking Arrow', description: 'No attack roll: choose a creature you’ve seen in the past minute. The arrow flies around corners to it (ignoring half and three-quarters cover); it makes a Dexterity save, taking the arrow’s damage plus 1d6 force (2d6 at 18th) and revealing where it is on a failure, half on a success.' },
  { key: 'shadow', name: 'Shadow Arrow', description: 'The creature hit takes an extra 2d6 psychic damage (4d6 at 18th) and makes a Wisdom save or can’t see anything farther than 5 feet away until the start of your next turn.' },
]

/** A fighting style the character knows, from a class or the Fighting Initiate feat */
const knowsStyle = (char: Pick<Character, 'featuresChosen'>, style: string) => char.featuresChosen.some(fc =>
  (fc.key === 'fighting-style' || fc.key.startsWith('fighting-style-') || fc.key === 'featpicks-fighting-initiate')
  && (Array.isArray(fc.value) ? fc.value.includes(style) : fc.value === style))

export const SUBCLASS_CHOICES: SubclassChoice[] = [
  // Divine Soul (XGtE p.50): the affinity's spell is known and doesn't count against spells known
  { key: 'divine-soul-affinity', classSlug: 'sorcerer', subclassSlug: 'divine-soul', feature: 'Divine Magic', label: 'Your divine affinity', kind: 'option', counts: [[1, 1]], ability: 'cha', options: [
    { key: 'good', name: 'Good', description: 'You learn Cure Wounds.', spell: { slug: 'cure-wounds', name: 'Cure Wounds', level: 1 } },
    { key: 'evil', name: 'Evil', description: 'You learn Inflict Wounds.', spell: { slug: 'inflict-wounds', name: 'Inflict Wounds', level: 1 } },
    { key: 'law', name: 'Law', description: 'You learn Bless.', spell: { slug: 'bless', name: 'Bless', level: 1 } },
    { key: 'chaos', name: 'Chaos', description: 'You learn Bane.', spell: { slug: 'bane', name: 'Bane', level: 1 } },
    { key: 'neutrality', name: 'Neutrality', description: 'You learn Protection from Evil and Good.', spell: { slug: 'protection-from-evil-and-good', name: 'Protection from Evil and Good', level: 1 } },
  ] },
  // Draconic Bloodline (PHB p.102): the ancestor sets the damage type of Elemental Affinity (6th)
  { key: 'draconic-ancestor', classSlug: 'sorcerer', subclassSlug: 'draconic', feature: 'Dragon Ancestor', label: 'Your dragon ancestor', kind: 'option', counts: [[1, 1]],
    options: DRACONIC_ANCESTRIES.filter(a => ['black', 'blue', 'brass', 'bronze', 'copper', 'gold', 'green', 'red', 'silver', 'white'].includes(a.slug))
      .map(a => ({ key: a.slug, name: a.name, description: `${a.damageType} damage: Elemental Affinity adds your Charisma modifier to a spell's ${a.damageType.toLowerCase()} damage.` })) },
  // Fiendish Resilience (PHB p.109): a damage type chosen after each rest; magical and silvered weapons ignore it
  { key: 'fiendish-resilience', classSlug: 'warlock', subclassSlug: 'fiend', feature: 'Fiendish Resilience', label: 'Resistance until you change it after a rest', kind: 'option', counts: [[10, 1]],
    options: DAMAGE_TYPES.map(t => ({ key: t, name: `${t[0].toUpperCase()}${t.slice(1)}`, description: `Resistance to ${t} damage${['bludgeoning', 'piercing', 'slashing'].includes(t) ? ', but not from magical or silvered weapons' : ''}. Choose again when you finish a short or long rest.` })) },
  // Transmuter's Stone (PHB p.119): the benefit its carrier gets, changed when you cast a transmutation spell
  { key: 'transmuters-stone', classSlug: 'wizard', subclassSlug: 'transmutation', feature: "Transmuter's Stone", label: 'What the stone gives you while you carry it', kind: 'option', counts: [[6, 1]], options: [
    { key: 'darkvision', name: 'Darkvision', description: 'Darkvision out to 60 feet' },
    { key: 'speed', name: '+10 ft speed', description: 'Your speed increases by 10 feet while you are unencumbered' },
    { key: 'con-save', name: 'CON saves', description: 'Proficiency in Constitution saving throws' },
    ...['acid', 'cold', 'fire', 'lightning', 'thunder'].map(t => ({ key: `resist-${t}`, name: `${t[0].toUpperCase()}${t.slice(1)} resistance`, description: `Resistance to ${t} damage` })),
  ] },
  // Genie (TCoE p.73): the kind of genie sets Genie's Wrath's damage, the expanded spells and Elemental Gift's resistance
  { key: 'genie-kind', classSlug: 'warlock', subclassSlug: 'genie', feature: "Genie's Vessel", label: 'Your patron’s kind', kind: 'option', counts: [[1, 1]], options: [
    { key: 'dao', name: 'Dao', description: "Earth. Genie's Wrath: bludgeoning. Expanded spells: Sanctuary, Spike Growth, Meld into Stone, Stone Shape, Wall of Stone. Elemental Gift: resistance to bludgeoning." },
    { key: 'djinni', name: 'Djinni', description: "Air. Genie's Wrath: thunder. Expanded spells: Thunderwave, Gust of Wind, Wind Wall, Greater Invisibility, Seeming. Elemental Gift: resistance to thunder." },
    { key: 'efreeti', name: 'Efreeti', description: "Fire. Genie's Wrath: fire. Expanded spells: Burning Hands, Scorching Ray, Fireball, Fire Shield, Flame Strike. Elemental Gift: resistance to fire." },
    { key: 'marid', name: 'Marid', description: "Water. Genie's Wrath: cold. Expanded spells: Fog Cloud, Blur, Sleet Storm, Control Water, Cone of Cold. Elemental Gift: resistance to cold." },
  ] },
  // Armorer (TCoE p.15): the model of the arcane armor, which can change when a rest ends; its special
  // weapon gets an attack row (sheet/featureAttacks.ts)
  { key: 'armorer-model', classSlug: 'artificer', subclassSlug: 'armorer', feature: 'Armor Model', label: 'Your armor model, changed when you finish a short or long rest with smith’s tools in hand', kind: 'option', counts: [[3, 1]], options: [
    { key: 'guardian', name: 'Guardian', description: 'Thunder Gauntlets: each gauntlet counts as a simple melee weapon while you aren’t holding anything in it, and deals 1d8 thunder damage on a hit; a creature hit has disadvantage on attack rolls against targets other than you until the start of your next turn. Defensive Field: as a bonus action, temporary hit points equal to your artificer level (proficiency bonus times a long rest). You can use your Intelligence modifier for the gauntlets’ attack and damage rolls.' },
    { key: 'infiltrator', name: 'Infiltrator', description: 'Lightning Launcher: a simple ranged weapon (range 90/300 ft) that deals 1d6 lightning damage on a hit; once on each of your turns when you hit a creature with it, you can deal an extra 1d6 lightning damage. Powered Steps: your walking speed increases by 5 feet. Dampening Field: advantage on Dexterity (Stealth) checks. You can use your Intelligence modifier for the launcher’s attack and damage rolls.' },
  ] },
  // Knowledge Domain (PHB p.59)
  { key: 'knowledge-skills', classSlug: 'cleric', subclassSlug: 'knowledge', feature: 'Blessings of Knowledge', label: 'Two skills, with expertise', kind: 'skill', counts: [[1, 2]], from: ['arcana', 'history', 'nature', 'religion'], expertise: true },
  { key: 'knowledge-languages', classSlug: 'cleric', subclassSlug: 'knowledge', feature: 'Blessings of Knowledge', label: 'Two languages', kind: 'language', counts: [[1, 2]] },
  // Nature Domain (PHB p.62): the cantrip counts as a cleric cantrip but not against those known
  { key: 'nature-cantrip', classSlug: 'cleric', subclassSlug: 'nature', feature: 'Acolyte of Nature', label: 'A druid cantrip', kind: 'cantrip', counts: [[1, 1]], spellList: 'druid', ability: 'wis' },
  { key: 'nature-skill', classSlug: 'cleric', subclassSlug: 'nature', feature: 'Acolyte of Nature', label: 'A skill', kind: 'skill', counts: [[1, 1]], from: ['animalHandling', 'nature', 'survival'] },
  // Arcana Domain (SCAG p.125): two wizard cantrips that count as cleric cantrips
  { key: 'arcana-cantrips', classSlug: 'cleric', subclassSlug: 'arcana', feature: 'Arcane Initiate', label: 'Two wizard cantrips', kind: 'cantrip', counts: [[1, 2]], spellList: 'wizard', ability: 'wis' },
  // Order Domain (GGtR p.25) and Peace Domain (TCoE p.31)
  { key: 'order-skill', classSlug: 'cleric', subclassSlug: 'order', feature: 'Bonus Proficiencies', label: 'A skill', kind: 'skill', counts: [[1, 1]], from: ['intimidation', 'persuasion'] },
  { key: 'peace-skill', classSlug: 'cleric', subclassSlug: 'peace', feature: 'Implement of Peace', label: 'A skill', kind: 'skill', counts: [[1, 1]], from: ['insight', 'performance', 'persuasion'] },
  // Way of the Kensei (XGtE p.34): one melee and one ranged at 3rd, another at 6th, 11th and 17th
  { key: 'kensei-weapons', classSlug: 'monk', subclassSlug: 'kensei', feature: 'Path of the Kensei', label: 'Kensei weapons (at 3rd, one melee and one ranged)', kind: 'weapon', counts: [[3, 2], [6, 3], [11, 4], [17, 5]], from: KENSEI_WEAPONS },
  // Arcane Archer (XGtE p.28)
  { key: 'arcane-archer-lore-skill', classSlug: 'fighter', subclassSlug: 'arcane-archer', feature: 'Arcane Archer Lore', label: 'A skill', kind: 'skill', counts: [[3, 1]], from: ['arcana', 'nature'] },
  { key: 'arcane-archer-lore-cantrip', classSlug: 'fighter', subclassSlug: 'arcane-archer', feature: 'Arcane Archer Lore', label: 'A cantrip', kind: 'cantrip', counts: [[3, 1]], from: ['prestidigitation', 'druidcraft'], ability: 'int' },
  { key: 'arcane-shots', classSlug: 'fighter', subclassSlug: 'arcane-archer', feature: 'Arcane Shot', label: 'Arcane Shot options', kind: 'option', counts: [[3, 2], [7, 3], [10, 4], [15, 5], [18, 6]], options: ARCANE_SHOTS },
  // Cavalier and Samurai (XGtE p.30-31): a skill, or a language instead
  { key: 'cavalier-proficiency', classSlug: 'fighter', subclassSlug: 'cavalier', feature: 'Bonus Proficiency', label: 'A skill or a language', kind: 'skill-or-language', counts: [[3, 1]], from: ['animalHandling', 'history', 'insight', 'performance', 'persuasion'] },
  { key: 'samurai-proficiency', classSlug: 'fighter', subclassSlug: 'samurai', feature: 'Bonus Proficiency', label: 'A skill or a language', kind: 'skill-or-language', counts: [[3, 1]], from: ['history', 'insight', 'performance', 'persuasion'] },
  // Battle Master (PHB p.73)
  // Mastermind's Master of Intrigue (XGtE p.46): a gaming set and two languages (the disguise and forgery kits come with it)
  { key: 'mastermind-gaming-set', classSlug: 'rogue', subclassSlug: 'mastermind', feature: 'Master of Intrigue', label: 'A gaming set', kind: 'tool', counts: [[3, 1]], gaming: true },
  { key: 'mastermind-languages', classSlug: 'rogue', subclassSlug: 'mastermind', feature: 'Master of Intrigue', label: 'Two languages', kind: 'language', counts: [[3, 2]] },
  // Kensei's Way of the Brush (XGtE p.34): calligrapher's or painter's supplies
  { key: 'kensei-brush', classSlug: 'monk', subclassSlug: 'kensei', feature: 'Path of the Kensei', label: "Way of the Brush: calligrapher's or painter's supplies", kind: 'tool', counts: [[3, 1]], from: ["Calligrapher's supplies", "Painter's supplies"] },
  // Fey Wanderer's Otherworldly Glamour (TCoE p.59): one skill (and WIS to Charisma checks, classDefenses)
  { key: 'otherworldly-glamour', classSlug: 'ranger', subclassSlug: 'fey-wanderer', feature: 'Otherworldly Glamour', label: 'A skill', kind: 'skill', counts: [[3, 1]], from: ['deception', 'performance', 'persuasion'] },
  { key: 'student-of-war', classSlug: 'fighter', subclassSlug: 'battle-master', feature: 'Student of War', label: "A kind of artisan's tools", kind: 'tool', counts: [[3, 1]], artisan: true },
  // College of Swords (XGtE p.15): its key is a fighting style's, so fightingStyles() counts it
  { key: 'fighting-style-swords', classSlug: 'bard', subclassSlug: 'swords', feature: 'Fighting Style', label: 'A fighting style', kind: 'option', counts: [[3, 1]], options: [
    { key: 'dueling', name: 'Dueling', description: '+2 to damage rolls with a melee weapon in one hand and no other weapon.' },
    { key: 'two-weapon-fighting', name: 'Two-Weapon Fighting', description: 'Add your ability modifier to the damage of your off-hand attack.' },
  ] },
  // Iron Mind (XGtE p.42) and Elegant Courtier (XGtE p.31): Wisdom saves, or INT or CHA saves (your choice) if you already have them
  { key: 'iron-mind', classSlug: 'ranger', subclassSlug: 'gloom-stalker', when: hasWisSaves, feature: 'Iron Mind', label: 'You already have Wisdom saves: Intelligence or Charisma saves instead', kind: 'option', counts: [[7, 1]], options: SAVE_INSTEAD },
  { key: 'elegant-courtier', classSlug: 'fighter', subclassSlug: 'samurai', when: hasWisSaves, feature: 'Elegant Courtier', label: 'You already have Wisdom saves: Intelligence or Charisma saves instead', kind: 'option', counts: [[7, 1]], options: SAVE_INSTEAD },
  // Totem Warrior's Aspect of the Tiger (SCAG p.122): two skills
  { key: 'tiger-aspect-skills', classSlug: 'barbarian', subclassSlug: 'totem-warrior', when: c => subclassChoicePicks(c, 'totem-aspect')[0] === 'tiger', feature: 'Aspect of the Beast', label: 'Tiger: two skills', kind: 'skill', counts: [[6, 2]], from: ['athletics', 'acrobatics', 'stealth', 'survival'] },
  // Superior Technique, the fighting style (TCoE p.42): one maneuver (and a d6 superiority die, a class resource)
  { key: 'superior-technique-maneuver', classSlug: '', when: c => knowsStyle(c, 'superior-technique'), feature: 'Superior Technique', label: 'A maneuver', kind: 'option', counts: [[1, 1]],
    options: BATTLE_MASTER_MANEUVERS.map(m => ({ key: m.slug, name: m.name, description: m.description })) },
  // Pact of the Tome (PHB p.108): three cantrips from any class's list, not counted against those known
  { key: 'tome-cantrips', classSlug: 'warlock', when: c => c.featuresChosen.some(f => f.key === 'pact-boon' && f.value === 'tome'), feature: 'Pact Boon', label: 'Book of Shadows: three cantrips from any class', kind: 'cantrip', counts: [[3, 3]], spellList: 'any', ability: 'cha' },
]

/** A choice's picks so far */
export function subclassChoicePicks(char: Pick<Character, 'featuresChosen'>, key: string): string[] {
  const v = char.featuresChosen.find(f => f.key === key)?.value
  return v === undefined ? [] : (Array.isArray(v) ? v : [v]).filter(Boolean)
}

/** How many a choice allows at a class level (0 before it's gained) */
export function choiceCountAt(choice: SubclassChoice, level: number): number {
  return choice.counts.filter(([at]) => at <= level).at(-1)?.[1] ?? 0
}

/** The choices that apply to the character now, how many each allows, and what's picked */
export function subclassChoicesOf(char: ChoiceChar): Array<{ choice: SubclassChoice; count: number; picks: string[] }> {
  const total = char.classes.reduce((n, c) => n + c.level, 0)
  return SUBCLASS_CHOICES.flatMap(choice => {
    const cls = char.classes.find(c => c.classSlug === choice.classSlug)
    const ofClass = !choice.classSlug || (!!cls && (!choice.subclassSlug || cls.subclassSlug === choice.subclassSlug))
    const applies = ofClass && (!choice.when || choice.when(char))
    if (!applies) return []
    const count = choiceCountAt(choice, choice.classSlug ? cls?.level ?? 0 : total)
    return count > 0 ? [{ choice, count, picks: subclassChoicePicks(char, choice.key).slice(0, count) }] : []
  })
}

export interface ChoiceGrant { name: string; source: string }
export interface ChoiceSpell { slug: string; name: string; level: number; source: string; ability?: Ability }

/** What the character's subclass choices give: skills (and expertise), languages, tools, weapons,
 *  and the spells they teach (cantrips, the affinity spell) */
export function subclassChoiceEffects(char: ChoiceChar, spellNames: Map<string, string> = new Map()) {
  const out = { skills: [] as ChoiceGrant[], expertise: [] as ChoiceGrant[], languages: [] as ChoiceGrant[], tools: [] as ChoiceGrant[], weapons: [] as ChoiceGrant[], spells: [] as ChoiceSpell[] }
  for (const { choice, picks } of subclassChoicesOf(char)) {
    const source = choice.feature
    for (const p of picks) {
      switch (choice.kind) {
        case 'skill':
          out.skills.push({ name: p, source })
          if (choice.expertise) out.expertise.push({ name: p, source })
          break
        case 'skill-or-language':
          if (p.startsWith('lang:')) out.languages.push({ name: p.slice(5), source })
          else out.skills.push({ name: p.replace(/^skill:/, ''), source })
          break
        case 'language': out.languages.push({ name: p, source }); break
        case 'tool': out.tools.push({ name: p, source }); break
        case 'weapon': out.weapons.push({ name: p, source }); break
        case 'cantrip': out.spells.push({ slug: p, name: spellNames.get(p) ?? p, level: 0, source, ability: choice.ability }); break
        case 'option': {
          const spell = choice.options?.find(o => o.key === p)?.spell
          if (spell) out.spells.push({ ...spell, source, ability: choice.ability })
        }
      }
    }
  }
  return out
}

/** Kensei weapons the character has chosen (they count as monk weapons) */
export const kenseiWeapons = (char: Pick<Character, 'featuresChosen' | 'classes'>) =>
  char.classes.some(c => c.classSlug === 'monk' && c.subclassSlug === 'kensei') ? subclassChoicePicks(char, 'kensei-weapons') : []
