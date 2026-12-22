import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useContent } from '../content/ContentProvider'
import { newCharacter, touchUpdated } from '../character/create'
import { applySubclassProficiencies } from '../character/levelUp'
import { problemText, saveCharacterToDisk } from '../storage/charApi'
import { Character, EquipmentItem, SpellEntry, SKILLS, SKILL_LABELS, AbilityScores, ABILITIES } from '../character/model'
import { abilityMod, hpMax } from '../character/derive'
import { sumFeatBonuses } from '../character/featBonuses'
import { featSlugsOf } from '../character/vitals'
import { v4 as uuidv4 } from 'uuid'
import { DRACONIC_ANCESTRIES, RaceCategory, LANGUAGES_STANDARD, LANGUAGES_EXOTIC, splitRaceLanguages, languageChoicePlaceholder } from '../data/raceData'
import { CLASS_OPTIONS, INITIAL_SPELL_SLOTS, PACT_SLOT_TABLE, FAVORED_ENEMY_TYPES, FAVORED_TERRAINS, OPTIONAL_FEATURES_KEY, subclassExpandedSpells } from '../data/classData'
import { CLASS_STARTING_GEAR, gearPickOptions, type GearItem, type GearPick } from '../data/startingGear'
import { ARTISAN_TOOLS, MUSICAL_INSTRUMENTS, GAMING_SETS, ALL_TOOLS, WEAPON_NAMES, MARTIAL_WEAPONS } from '../character/proficiencies'
import { FeatPicker, cleanFeatDesc } from '../components/FeatPicker'
import { FeatGrantsBlock } from '../components/FeatGrantsBlock'
import { InlinePicker } from '../components/InlinePicker'
import { resolveFeatGrants, applyGrantPicks, withFeatClassChoice, featAbilityPick, featEntries } from '../character/grants'
import { FeatAbilityPicker } from '../components/FeatAbilityPicker'
import { RACE_VARIANTS, type RaceVariantGroup, type RaceVariantOption } from '../data/raceVariants'
import { ORIGIN_SWAPS_KEY, RACE_SIZE_KEY, RACE_SPELL_ABILITY_KEY, RACE_VARIANT_KEY, chosenIncreasesText, raceSizeChoices, raceSpellAbilityChoice, applyOriginSwaps, applyRaceVariants, chosenRaceVariants, originExpandedSpells, originSwapEntries, raceVariantGroups, type OriginSwapKind } from '../character/race'
import type { RaceToolChoice, SpellDef } from '../content/loaders'
import { BACKGROUND_VARIANT_KEY, applyBackgroundVariant } from '../character/background'
import { subclassChoicesOf } from '../data/subclassChoices'
import { SubclassChoicePicker } from '../components/SubclassChoicePicker'

const STEPS = ['Race', 'Class', 'Background', 'Abilities', 'Skills', 'Equipment', 'Details', 'Review']

const STYLE_AT_LEVEL_1 = new Set(['fighter'])
const CLASS_SECRET_LANGUAGE: Record<string, string> = { druid: 'Druidic', rogue: "Thieves' Cant" }

/** The skills a race lets the player pick: from a set list (Kenku Training) or any skill (Half-Elf's Skill Versatility). */
/** What a race's tool pick offers: its list, artisan's tools, any tool, or (Decadent Mastery) the skills too */
function raceToolOptions(choice: RaceToolChoice): { value: string; label: string; skill?: boolean }[] {
  const tools = choice.from ?? (choice.kind === 'artisan' ? ARTISAN_TOOLS : ALL_TOOLS)
  const skills = choice.kind === 'skill-or-tool' ? SKILLS.map(sk => ({ value: sk as string, label: SKILL_LABELS[sk], skill: true })) : []
  return [...skills, ...tools.map(t => ({ value: t, label: t }))]
}

function raceSkillChoicesFor(race: { skillChoices?: { count: number; from: string[] }; bonusSkills?: number } | undefined) {
  if (race?.skillChoices) return race.skillChoices
  return race?.bonusSkills ? { count: race.bonusSkills, from: [...SKILLS] as string[] } : undefined
}

/** Whether a half-elf still has their own +2 CHA and +1 to two scores (a dragonmark replaces it) */
function isHalfElfAsi(raceSlug: string, options: RaceVariantOption[]): boolean {
  return raceSlug === 'half-elf' && !options.some(o => o.abilityBonuses)
}

/** What a class calls the subclass it picks at level 1. */
function level1SubclassLabel(classSlug: string): string {
  return ({ cleric: 'Divine Domain', sorcerer: 'Sorcerous Origin', warlock: 'Otherworldly Patron' } as Record<string, string>)[classSlug] ?? 'subclass'
}

const BG_ITEM_SKIP = [
  'or ', 'and ', 'but ', 'you ', 'your ', 'will ', 'people ', 'to ', 'these ',
  'if ', 'as ', 'who ', 'whom', 'which ', 'though', 'similar', 'inspired', 'instead',
  'burning', 'from ', 'including', 'like ', 'modifying', 'roll', 'includes ',
  'about ', 'when ', 'much ', 'for instance', 'discussing ', 'disbanded',
  'whether', 'behind', 'it ', 'here ', 'founded', 'in a ', 'in the ', 'perhaps ',
  'sending ', 'such as', 'by ', 'underground', 'overgrown', 'at the ',
  'hunt ', 'practiced', 'sailing', 'so they', 'determined', 'dangerous ',
  'a strong ', 'procure ', 'obstacles', 'expressions',
  'the rough', 'the harpers', 'the common', 'the mages', 'the knights',
  'the object', 'is beorun', 'they consider', 'after which', 'established',
]
function parseBgItems(raw: string[]): { name: string; notes: string }[] {
  return raw
    .filter(s => !s.includes('\n'))
    .map(s => s.replace(/Value:\s*[\d.]+\s*(?:gp|sp|cp|pp|lb)?\s*(?:Weight:\s*[\d.]+\s*(?:lbs?)?)?/gi, '').trim())
    .map(s => s.replace(/\s{2,}/g, ' ').trim())
    // Item names, not sentence fragments: drop the leading article and capitalise
    .map(s => s.replace(/^(?:an?|the)\s+/i, ''))
    .map(s => s.charAt(0).toUpperCase() + s.slice(1))
    .filter(s => {
      if (s.length < 4) return false
      const lower = s.toLowerCase()
      return !BG_ITEM_SKIP.some(p => lower.startsWith(p))
    })
    .map(s => {
      // "Pouch containing 10gp (Azorius 1-zino coins)": the coins are the background's starting gold
      if (/^pouch (?:containing|with)\b/i.test(s)) return { name: 'Pouch', notes: '' }
      // Flavour in brackets becomes the item's notes ("Holy symbol (a gift to you when you entered
      // the priesthood)"); "(one of your choice)" stays, so the tool picked can take its place
      const m = s.match(/^(.+?)\s*\(([^)]*)\)$/)
      return m && !/choice/i.test(m[2]) ? { name: m[1], notes: m[2].charAt(0).toUpperCase() + m[2].slice(1) } : { name: s, notes: '' }
    })
}


function bgToolOptions(choiceLabel: string): string[] {
  const lower = choiceLabel.toLowerCase()
  // Union of every category the label mentions ("artisan's tools or a musical instrument")
  const options = [
    ...(lower.includes('artisan') ? ARTISAN_TOOLS : []),
    ...(lower.includes('musical instrument') ? MUSICAL_INSTRUMENTS : []),
    ...(lower.includes('gaming') ? GAMING_SETS : []),
  ]
  return options.length ? options : [...ARTISAN_TOOLS, ...MUSICAL_INSTRUMENTS, ...GAMING_SETS]
}

const COUNT_WORDS: Record<string, number> = { one: 1, two: 2, three: 3 }

/** Split a class's scraped tool list into fixed tools and a "choose N" entry, e.g.
 *  ["Thieves' tools", "One type of artisan's tools"] or ["Three musical instruments"]. */
function classToolSplit(tools: string[]): { fixed: string[]; choice: { count: number; label: string; options: string[] } | null } {
  const fixed: string[] = []
  let choice: { count: number; label: string; options: string[] } | null = null
  for (const t of tools) {
    const count = COUNT_WORDS[t.trim().split(/\s+/)[0].toLowerCase()]
    if (count) choice = { count, label: t, options: bgToolOptions(t) }
    else fixed.push(t)
  }
  return { fixed, choice }
}

const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8]
const ABILITY_LABELS: Record<string, string> = {
  str: 'Strength', dex: 'Dexterity', con: 'Constitution',
  int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma',
}

/** Marks the chosen card in a pick-one list (the border change alone was easy to miss on a phone) */
function Picked({ on, small }: { on: boolean; small?: boolean }) {
  return on ? <span aria-hidden className={`pick-tick ${small ? 'w-3.5 h-3.5' : 'w-5 h-5'}`} /> : null
}

/** One choice among a race's or background's variants: its name and what you keep, get or give up */
function variantCard(o: { key: string; name: ReactNode; picked: boolean; wide: boolean; onPick: () => void; lines: [string, string[], string][] }) {
  return (
    <button
      key={o.key || 'standard'}
      type="button"
      onClick={o.onPick} aria-pressed={o.picked}
      className={`w-full flex flex-col text-left p-3 rounded border transition-colors ${o.wide ? 'sm:col-span-2' : ''} ${o.picked ? 'border-parchment-600 bg-parchment-100' : 'border-parchment-200 hover:border-parchment-400'}`}
    >
      <div className="font-medium flex items-start justify-between gap-2">
        <span>{o.name}</span>
        <Picked on={o.picked} />
      </div>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {o.lines.filter(([, items]) => items.length > 0).map(([label, items, tone]) => (
          <Fragment key={label}>
            <dt className={`text-[10px] uppercase tracking-wide whitespace-nowrap pt-0.5 ${tone}`}>{label}</dt>
            <dd className="text-parchment-700">{items.map(item => <div key={item}>{item}</div>)}</dd>
          </Fragment>
        ))}
      </dl>
    </button>
  )
}

export default function Creator() {
  const navigate = useNavigate()
  const content = useContent()
  const { races, classes, backgrounds, feats, spells, items, loading } = content
  const [step, setStep] = useState(0)
  // Each step starts at its top (Next is pinned to the bottom, so the page may be scrolled far down)
  const firstStep = useRef(true)
  useEffect(() => {
    if (firstStep.current) { firstStep.current = false; return }
    window.scrollTo({ top: 0 })
  }, [step])
  const [char, setChar] = useState<Character>(() => newCharacter({ id: uuidv4() }))
  const [abilityMethod, setAbilityMethod] = useState<'standard' | 'pointbuy' | 'manual'>('standard')
  const [standardAssigned, setStandardAssigned] = useState<Record<string, number>>({})
  const [errors, setErrors] = useState<string[]>([])

  // Race option state. Variant picks are group key → option slug (none: the standard trait)
  const [raceVariants, setRaceVariants] = useState<Record<string, string>>({})
  const [variantAbility1, setVariantAbility1] = useState('')
  const [variantAbility2, setVariantAbility2] = useState('')
  const [variantSkill, setVariantSkill] = useState('')
  const [variantFeat, setVariantFeat] = useState('')
  const [variantFeatGrants, setVariantFeatGrants] = useState<Record<string, string[]>>({})
  const [variantFeatClass, setVariantFeatClass] = useState('')
  const [variantFeatAbility, setVariantFeatAbility] = useState('')  // half-feat +1 target
  // The feat a background gives (Wildspacer's Tough; Rewarded's pick of three) and its option and spells
  const [bgVariant, setBgVariant] = useState('')  // background variant slug ('' = standard)
  const [bgSkillPicks, setBgSkillPicks] = useState<string[]>([])  // a background's skills of choice (Investigator)
  // Customizing Your Origin (Tasha's): "asi:dex" → "con", "skill:perception" → "stealth", …
  const [customOrigin, setCustomOrigin] = useState(false)
  const [originSwapPicks, setOriginSwapPicks] = useState<Record<string, string>>({})
  const [bgFeat, setBgFeat] = useState('')
  const [bgFeatChoice, setBgFeatChoice] = useState('')
  const [bgFeatGrants, setBgFeatGrants] = useState<Record<string, string[]>>({})
  const [selectedSubrace, setSelectedSubrace] = useState('')
  const [halfElfAbilities, setHalfElfAbilities] = useState<string[]>([])
  const [flexAbility, setFlexAbility] = useState('')
  const [flexAbility2, setFlexAbility2] = useState('')
  // The newer books' other way: +1 to three different scores in place of +2 and +1
  const [flexThreeOnes, setFlexThreeOnes] = useState(false)
  const [flexOnes, setFlexOnes] = useState<string[]>([])
  const [dragonAncestry, setDragonAncestry] = useState('')
  // Small or Medium, for a race that lets the player choose
  const [raceSize, setRaceSize] = useState('')
  // INT, WIS or CHA for a race whose spells the player picks the ability of
  const [raceSpellAbilityPick, setRaceSpellAbilityPick] = useState('')
  const [raceCantrip, setRaceCantrip] = useState('')  // High Elf, a half-elf's High Elf heritage, Draconic Sorcery
  // Tools the race lets the player pick (the dwarf's, Mark of Making's artisan's tools, the warforged's;
  // a Decadent Mastery skill goes into raceSkillChoices) and weapons (the hobgoblin's Martial Training)
  const [raceToolPicks, setRaceToolPicks] = useState<string[]>([])
  const [raceWeaponPicks, setRaceWeaponPicks] = useState<string[]>([])

  // Search filters for selection steps
  const [raceSearch, setRaceSearch]   = useState('')
  // A pick's options sit under the whole list (thousands of pixels down on a phone), so a pick
  // scrolls to them unless they're already in view
  const raceDetails = useRef<HTMLDivElement>(null)
  const classDetails = useRef<HTMLDivElement>(null)
  const bgDetails = useRef<HTMLDivElement>(null)
  const [showDetails, setShowDetails] = useState<{ current: HTMLDivElement | null } | null>(null)
  useEffect(() => {
    const el = showDetails?.current
    // An empty box (a background with no tool to pick) is nothing to show
    if (el && el.offsetHeight > 0 && el.getBoundingClientRect().top > window.innerHeight * 0.6) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setShowDetails(null)
  }, [showDetails])
  const [classSearch, setClassSearch] = useState('')
  const [bgSearch, setBgSearch]       = useState('')

  // Race skill choices (for races that pick N from a list)
  const [raceSkillChoices, setRaceSkillChoices] = useState<string[]>([])
  // Starting equipment choices: choiceGroupIndex → selected option label ('a'|'b'|'c')
  const [gearChoices, setGearChoices] = useState<Record<number, string>>({})
  // "(your choice)" items: pick key (see gearPickSlots) → chosen item name
  const [gearPicks, setGearPicks] = useState<Record<string, string>>({})

  // Background tool-of-choice state
  const [bgToolChoiceLabel, setBgToolChoiceLabel] = useState('')
  const [bgToolChoice, setBgToolChoice] = useState('')

  // Class option state
  const [fightingStyle, setFightingStyle] = useState('')
  const [selectedCantrips, setSelectedCantrips] = useState<string[]>([])
  const [selectedL1Spells, setSelectedL1Spells] = useState<string[]>([])
  const [classToolPicks, setClassToolPicks] = useState<string[]>([])
  const [subclass, setSubclass] = useState('')  // only for classes that choose one at level 1
  // What a level-1 subclass asks for (Divine Soul's affinity, Blessings of Knowledge's skills…); the Features tab asks for any left
  const [subclassPicks, setSubclassPicks] = useState<Record<string, string[]>>({})
  const [favoredEnemy, setFavoredEnemy] = useState('')      // Ranger level 1
  const [favoredTerrain, setFavoredTerrain] = useState('')  // Ranger level 1
  // Tasha's optional ranger features taken instead (Favored Foe, Deft Explorer)
  const [rangerOptional, setRangerOptional] = useState<string[]>([])

  // Ability scores are kept as pre-racial base values (standard array / point buy / manual)
  // and combined with every racial bonus in one place. char.abilityScores mirrors the result.
  const [baseScores, setBaseScores] = useState<AbilityScores>(() => newCharacter().abilityScores)

  // The race with its chosen variant traits applied: what they replace (Skill Versatility, the
  // tiefling's ability increase…) is gone and what they give is added
  const raceBase = races.find(r => r.slug === char.raceSlug)
  // The background with its variant (the city watch's Investigator has Investigation, not Athletics)
  const bgBase = backgrounds.find(b => b.slug === char.backgroundSlug)
  const bgEff = bgBase && applyBackgroundVariant(bgBase, bgVariant)
  const variantOptions = chosenRaceVariants(char.raceSlug, selectedSubrace, raceVariants)
  const raceVaried = raceBase && applyRaceVariants(raceBase, selectedSubrace, variantOptions)
  // Tasha's Customizing Your Origin: the increases moved and proficiencies and languages swapped
  const raceOpts = raceVaried && (customOrigin ? applyOriginSwaps(raceVaried, selectedSubrace, originSwapPicks) : raceVaried)
  const humanVariant = char.raceSlug === 'human' && raceVariants.human === 'variant'
  // A feat at 1st level: Variant Human's, or a race that always gives one (Custom Lineage)
  const raceGivesFeat = humanVariant || !!raceOpts?.grantsFeat
  // A cantrip the race lets the player pick (from this class's list): the High Elf's, or a
  // half-elf's High Elf heritage
  const cantripSubrace = raceOpts?.subraces?.find(s => s.slug === selectedSubrace && s.grantedCantrip)
  const cantripVariant = variantOptions.find(o => o.grantedCantrip)
  const raceCantripFrom = cantripSubrace?.grantedCantrip ?? cantripVariant?.grantedCantrip
  const raceCantripSource = cantripSubrace?.name ?? raceOpts?.name ?? ''
  // The half-elf's own +1 to two scores, unless a dragonmark replaced it; otherwise the race's free
  // increases (a fixed +2 and one more +1, or +2 and +1 anywhere)
  const halfElfAsi = isHalfElfAsi(char.raceSlug, variantOptions)
  const flexCount = halfElfAsi ? 0 : raceOpts?.chooseAbilityBonuses ?? 0
  // Tools and weapons the race or its variant lets the player pick
  const raceToolChoice = raceOpts?.toolChoice
  const raceToolCount = raceToolChoice?.count ?? 1
  const raceWeaponChoice = raceOpts?.weaponChoice
  // +1 to three scores is offered alongside +2 and +1, unless the race's book gives only the latter
  const threeOnes = flexCount >= 3 && !raceOpts?.onlyTwoAndOne && flexThreeOnes
  // Fizban's dragonborn come from one family of dragons, and their breath's shape is the variant's
  const dragonFamily = variantOptions.find(o => o.dragonFamily)?.dragonFamily
  const fizbanBreathShape = variantOptions.find(o => o.breath)?.breath?.shape

  const racialBonuses = useMemo(() => {
    const base = races.find(r => r.slug === char.raceSlug)
    const out: Record<string, number> = {}
    const add = (ability: string, n: number) => { if (ability) out[ability] = (out[ability] ?? 0) + n }
    if (!base) return out
    // A variant that changes the increase (Feral, Draconblood, Variant Human) replaces the race's and subrace's
    const varied = applyRaceVariants(base, selectedSubrace, chosenRaceVariants(base.slug, selectedSubrace, raceVariants))
    const race = customOrigin ? applyOriginSwaps(varied, selectedSubrace, originSwapPicks) : varied
    for (const [k, v] of Object.entries(race.abilityBonuses ?? {})) add(k, v ?? 0)
    const subrace = race.subraces?.find(s => s.slug === selectedSubrace)
    for (const [k, v] of Object.entries(subrace?.abilityBonuses ?? {})) add(k, v ?? 0)
    if (humanVariant) {
      add(variantAbility1, 1)
      if (variantAbility2 !== variantAbility1) add(variantAbility2, 1)
    }
    if (isHalfElfAsi(base.slug, chosenRaceVariants(base.slug, selectedSubrace, raceVariants))) {
      halfElfAbilities.forEach(a => add(a, 1))
    } else if (race.chooseAbilityBonuses) {
      // 1: +1 to another score; 2: +2 to one (Custom Lineage); 3: +2 and +1, or +1 to three (the newer books)
      if (race.chooseAbilityBonuses >= 3 && flexThreeOnes && !race.onlyTwoAndOne) {
        new Set(flexOnes).forEach(a => add(a, 1))
      } else if (race.chooseAbilityBonuses >= 3) {
        add(flexAbility, 2)
        if (flexAbility2 !== flexAbility) add(flexAbility2, 1)
      } else {
        add(flexAbility, race.chooseAbilityBonuses)
      }
    }
    return out
  }, [races, char.raceSlug, selectedSubrace, raceVariants, humanVariant, variantAbility1, variantAbility2, halfElfAbilities, flexAbility, flexAbility2, flexThreeOnes, flexOnes, customOrigin, originSwapPicks])

  const scoresBeforeFeat = useMemo(() => {
    const scores = { ...baseScores } as Record<string, number>
    for (const a of ABILITIES) scores[a] = Math.min(20, baseScores[a] + (racialBonuses[a] ?? 0))
    return scores as AbilityScores
  }, [baseScores, racialBonuses])

  // Variant Human's bonus feat may be a half-feat (+1 to an ability)
  const variantFeatDef = raceGivesFeat ? feats.find(f => f.slug === variantFeat) : undefined
  const variantFeatPick = featAbilityPick(variantFeatDef, variantFeatAbility)

  const finalScores = useMemo(() => {
    if (!variantFeatPick) return scoresBeforeFeat
    const max = variantFeatDef?.abilityScoreIncrease?.max ?? 20
    const ability = variantFeatPick as keyof AbilityScores
    return { ...scoresBeforeFeat, [ability]: Math.min(max, scoresBeforeFeat[ability] + 1) }
  }, [scoresBeforeFeat, variantFeatPick, variantFeatDef])

  useEffect(() => {
    setChar(prev => ({ ...prev, abilityScores: finalScores }))
  }, [finalScores])

  function changeAbilityMethod(m: 'standard' | 'pointbuy' | 'manual') {
    setAbilityMethod(m)
    setStandardAssigned({})
    if (m === 'pointbuy') setBaseScores({ str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 })
    else if (m === 'standard') setBaseScores(newCharacter().abilityScores)
  }

  function update(patch: Partial<Character>) {
    setChar(prev => ({ ...prev, ...patch }))
  }

  function validate(): string[] {
    const errs: string[] = []
    if (step === 0) {
      if (!char.raceSlug) errs.push('Select a race.')
      const opts = raceOpts
      if (opts?.subraces?.length && !selectedSubrace) errs.push('Choose a subrace.')
      if (humanVariant) {
        if (!variantAbility1 || !variantAbility2) errs.push('Choose two ability scores for +1 (Variant Human).')
        if (!variantSkill) errs.push('Choose a bonus skill (Variant Human).')
      }
      if (raceGivesFeat) {
        if (!variantFeatDef) errs.push(`Choose your bonus feat (${humanVariant ? 'Variant Human' : raceOpts?.name}).`)
        if (variantFeatDef?.abilityScoreIncrease && !variantFeatPick) errs.push(`Choose which ability ${variantFeatDef.name} increases.`)
        if (variantFeatDef?.choice && !variantFeatClass) errs.push(`Choose ${variantFeatDef.name}'s ${variantFeatDef.choice.label.toLowerCase()}.`)
      }
      if (halfElfAsi && halfElfAbilities.length < 2) errs.push('Choose 2 ability scores for +1 (Half-Elf).')
      if (threeOnes && new Set(flexOnes).size < 3) errs.push('Choose three different ability scores for your race’s +1s.')
      if (flexCount >= 3 && !threeOnes && (!flexAbility || !flexAbility2)) errs.push('Choose where your race’s +2 and +1 go.')
      if (flexCount === 2 && !flexAbility) errs.push('Choose which ability score gets your race’s +2.')
      if (flexCount === 1 && !flexAbility) errs.push('Choose which ability score gets your race’s +1.')
      if (customOrigin) {
        // Each fixed increase goes to a different score
        const fixed = [...Object.keys(raceVaried?.abilityBonuses ?? {}), ...Object.keys(raceVaried?.subraces?.find(sr => sr.slug === selectedSubrace)?.abilityBonuses ?? {})]
        const targets = fixed.map(a => originSwapPicks[`asi:${a}`] || a)
        if (new Set(targets).size < targets.length) errs.push('Each of your race’s ability score increases must go to a different score.')
      }
      for (const g of raceVariantGroups(char.raceSlug, selectedSubrace)) {
        if (g.required && !raceVariants[g.key]) errs.push(`Choose your ${g.title}.`)
      }
      if (char.raceSlug === 'dragonborn' && !dragonAncestry) errs.push('Choose a Draconic Ancestry.')
      if (raceSizeChoices(raceVaried?.size).length && !raceSize) errs.push(`Choose your size (${raceVaried?.size}).`)
      if (raceSpellAbilityChoice(raceOpts, selectedSubrace, variantOptions) && !raceSpellAbilityPick) errs.push('Choose the ability your race’s spells are cast with.')
      if (raceCantripFrom && !raceCantrip) errs.push(`Choose your ${raceCantripSource} cantrip.`)
      const toolsPicked = raceToolPicks.length + (raceToolChoice?.kind === 'skill-or-tool' ? raceSkillChoices.length : 0)
      if (raceToolChoice && toolsPicked < raceToolCount) {
        const trait = raceToolChoice.label.split(':')[0]
        errs.push(raceToolChoice.kind === 'skill-or-tool' ? `Choose your ${trait} skill or tool.` : raceToolCount === 1 ? `Choose your ${trait} tool.` : `Choose your ${raceToolCount} ${trait} tools.`)
      }
      if (raceWeaponChoice && raceWeaponPicks.length < raceWeaponChoice.count) errs.push(`Choose your ${raceWeaponChoice.count} ${raceWeaponChoice.label.split(':')[0]} weapons.`)
      const raceSkillDef = raceSkillChoicesFor(opts)
      if (raceSkillDef && raceSkillChoices.length < raceSkillDef.count) {
        errs.push(`Choose ${raceSkillDef.count} skill${raceSkillDef.count > 1 ? 's' : ''} from your race trait.`)
      }
    }
    if (step === 1 && char.classes.length === 0) errs.push('Select a class.')
    if (step === 1 && char.classes.length > 0) {
      const slug = char.classes[0].classSlug
      const opts = CLASS_OPTIONS[slug]
      const toolChoice = classToolSplit(classes.find(c => c.slug === slug)?.toolProficiencies ?? []).choice
      if (toolChoice && classToolPicks.length < toolChoice.count) {
        errs.push(`Choose ${toolChoice.count} tool proficienc${toolChoice.count === 1 ? 'y' : 'ies'} (${toolChoice.label}).`)
      }
      if (opts?.subclasses[0]?.level === 1 && !subclass) errs.push(`Choose your ${level1SubclassLabel(slug)}.`)
      if (STYLE_AT_LEVEL_1.has(slug) && opts?.fightingStyles?.length && !fightingStyle) errs.push('Choose a fighting style.')
      if (slug === 'ranger' && !favoredEnemy && !rangerOptional.includes('favored-foe')) errs.push('Choose a favored enemy.')
      if (slug === 'ranger' && !favoredTerrain && !rangerOptional.includes('deft-explorer')) errs.push('Choose a favored terrain.')
      const onList = (lvl: number) => spells.filter(sp => sp.level === lvl && (sp.classLists ?? []).includes(slug)).length
      const cantripsNeeded = Math.min(opts?.cantripsKnown ?? 0, onList(0))
      if (selectedCantrips.length < cantripsNeeded) errs.push(`Choose ${cantripsNeeded} cantrips (${selectedCantrips.length} chosen).`)
      const spellsNeeded = Math.min(opts?.spellsKnownAtL1 ?? 0, onList(1))
      if (selectedL1Spells.length < spellsNeeded) errs.push(`Choose ${spellsNeeded} level 1 spells (${selectedL1Spells.length} chosen).`)
    }
    if (step === 2 && !char.backgroundSlug) errs.push('Select a background.')
    if (step === 2 && char.backgroundSlug && bgToolChoiceLabel && !bgToolChoice) errs.push('Choose the tool your background gives you.')
    if (step === 2 && bgEff?.skillChoices && bgSkillPicks.length < bgEff.skillChoices.count) {
      errs.push(`Choose ${bgEff.skillChoices.count} skill${bgEff.skillChoices.count > 1 ? 's' : ''} your background gives you.`)
    }
    if (step === 2 && backgrounds.find(b => b.slug === char.backgroundSlug)?.grantsFeat) {
      const def = feats.find(f => f.slug === bgFeat)
      if (!def) errs.push('Choose the feat your background gives you.')
      else if ((def.choice || def.grantsSpells?.fromClassChoice?.length) && !bgFeatChoice) errs.push(`Choose ${def.name}'s ${def.choice?.label.toLowerCase() ?? 'spell list'}.`)
    }
    if (step === 4) {
      const cls = classes.find(c => c.slug === char.classes[0]?.classSlug)
      const locked = lockedSkills()
      const chosen = char.skillProficiencies.filter(sk => !locked.has(sk)).length
      const open = (cls?.skillChoices ?? []).filter(sk => !locked.has(sk)).length
      const needed = Math.min(cls?.numSkillChoices ?? 0, open)
      if (chosen < needed) errs.push(`Choose ${needed} class skills (${chosen} chosen).`)
    }
    if (step === 3 && abilityMethod === 'standard' && Object.keys(standardAssigned).length < ABILITIES.length) {
      errs.push('Assign all six Standard Array values.')
    }
    if (step === 5) {
      const missing = gearPickSlots().filter(p => !gearPicks[p.key]).length
      if (missing) errs.push(`Choose ${missing} starting item${missing > 1 ? 's' : ''} marked “your choice”.`)
    }
    if (step === 6 && !char.name.trim()) errs.push('Enter a character name.')
    return errs
  }

  /** Every "(your choice)" unit in the chosen starting gear, one per item of quantity. */
  function gearPickSlots(): { key: string; pick: GearPick; name: string }[] {
    const gear = CLASS_STARTING_GEAR[char.classes[0]?.classSlug ?? '']
    if (!gear) return []
    const out: { key: string; pick: GearPick; name: string }[] = []
    const add = (prefix: string, list: GearItem[]) => list.forEach((it, ii) => {
      if (it.pick) for (let n = 0; n < (it.quantity ?? 1); n++) out.push({ key: `${prefix}:${ii}:${n}`, pick: it.pick, name: it.name })
    })
    add('f', gear.fixed)
    gear.choices.forEach((g, gi) => {
      const label = gearChoices[gi] ?? 'a'
      const opt = g.options.find(o => o.label === label) ?? g.options[0]
      if (opt) add(`${gi}${opt.label}`, opt.items)
    })
    return out
  }

  function next() {
    const errs = validate()
    if (errs.length) { setErrors(errs); return }
    setErrors([])
    setStep(s => s + 1)
  }

  /** Skills the character has from their background and race rather than their class picks. */
  function lockedSkills(): Set<string> {
    return new Set([...(bgEff?.skillProficiencies ?? []), ...bgSkillPicks, ...(raceOpts?.grantedSkills ?? []), ...raceSkillChoices])
  }

  function back() {
    setErrors([])
    setStep(s => Math.max(0, s - 1))
  }

  function selectRace(slug: string) {
    setSelectedSubrace('')
    setRaceVariants({})
    setCustomOrigin(false)
    setOriginSwapPicks({})
    setVariantAbility1('')
    setVariantAbility2('')
    setVariantSkill('')
    setVariantFeat('')
    setHalfElfAbilities([])
    setFlexAbility('')
    setFlexAbility2('')
    setFlexThreeOnes(false)
    setFlexOnes([])
    setRaceWeaponPicks([])
    setDragonAncestry('')
    setRaceSize('')
    setRaceSpellAbilityPick('')
    setRaceCantrip('')
    setRaceToolPicks([])
    setRaceSkillChoices([])

    const opts = races.find(r => r.slug === slug)
    const autoSkills = opts?.grantedSkills ?? []
    // Skills the previous race gave (granted or picked) go away, unless the background also gives them
    const prevRace = raceOpts
    const bgSkills = bgEff?.skillProficiencies ?? []
    const dropped = new Set([...(prevRace?.grantedSkills ?? []), ...raceSkillChoices].filter(sk => !bgSkills.includes(sk)))
    // Only the fixed languages; "one language of your choice" is picked on the Details step
    const { fixed: raceLangs } = splitRaceLanguages(opts?.grantedLanguages)
    const classLang = CLASS_SECRET_LANGUAGE[char.classes[0]?.classSlug ?? '']
    update({
      raceSlug: slug,
      subraceSlug: undefined,
      languages: [...new Set([...raceLangs, ...(classLang ? [classLang] : [])])],
      skillProficiencies: [...new Set([...char.skillProficiencies.filter(sk => !dropped.has(sk)), ...autoSkills])],
    })
  }

  function selectSubrace(subraceSlug: string) {
    clearOriginSwaps()
    setSelectedSubrace(subraceSlug)
    if (!raceBase?.subraces?.find(s => s.slug === subraceSlug)?.grantedCantrip) setRaceCantrip('')
    // Variants of one bloodline (Feral, Winged…) don't carry over to another
    const offered = new Set(raceVariantGroups(char.raceSlug, subraceSlug).map(g => g.key))
    setRaceVariants(prev => Object.fromEntries(Object.entries(prev).filter(([key]) => offered.has(key))))
    update({ subraceSlug })
  }

  /** Swap one of the race's increases, skills, weapons, tools or languages (Customizing Your Origin);
   *  the skills and languages already on the character move with it */
  function setOriginSwap(kind: OriginSwapKind, from: string, to: string) {
    const key = `${kind}:${from}`
    const was = originSwapPicks[key] || from
    const next = { ...originSwapPicks }
    if (to === from) delete next[key]
    else next[key] = to
    setOriginSwapPicks(next)
    const bgSkills = bgEff?.skillProficiencies ?? []
    if (kind === 'skill') update({ skillProficiencies: [...new Set([...char.skillProficiencies.filter(sk => sk !== was || bgSkills.includes(sk)), to])] })
    if (kind === 'lang') update({ languages: [...new Set([...char.languages.filter(l => l !== was), to])] })
  }

  /** Put the race back as it was before Customizing Your Origin (its skills and languages too) */
  function clearOriginSwaps(keepOn = true) {
    if (Object.keys(originSwapPicks).length) {
      const bgSkills = bgEff?.skillProficiencies ?? []
      let skills = char.skillProficiencies
      let languages = char.languages
      for (const [key, to] of Object.entries(originSwapPicks)) {
        const [kind, from] = key.split(':')
        if (kind === 'skill') skills = [...new Set([...skills.filter(sk => sk !== to || bgSkills.includes(sk)), from])]
        if (kind === 'lang') languages = [...new Set([...languages.filter(l => l !== to), from])]
      }
      update({ skillProficiencies: skills, languages })
      setOriginSwapPicks({})
    }
    if (!keepOn) setCustomOrigin(false)
  }

  /** Take a variant option ('' keeps the standard trait), clearing picks the old choice needed */
  function pickVariant(group: RaceVariantGroup, slug: string) {
    clearOriginSwaps()
    const picks = { ...raceVariants }
    if (slug) picks[group.key] = slug
    else delete picks[group.key]
    const before = group.options.find(o => o.slug === raceVariants[group.key])
    const after = group.options.find(o => o.slug === slug)
    setRaceVariants(picks)
    if (before?.abilityBonuses || after?.abilityBonuses) { setFlexAbility(''); setFlexAbility2(''); setFlexOnes([]); setHalfElfAbilities([]) }
    if (before?.skillChoices || after?.skillChoices || after?.dropBonusSkills) setRaceSkillChoices([])
    if (before?.grantedCantrip !== after?.grantedCantrip) setRaceCantrip('')
    if (before?.toolChoice || after?.toolChoice || after?.replacesRace || before?.replacesRace) setRaceToolPicks([])
    if (after?.replacesRace || before?.replacesRace) setRaceWeaponPicks([])
    // Another version of the race: its subrace, size, spell ability and skill picks (a Decadent Mastery skill included) start again
    if (after?.replacesRace || before?.replacesRace) { setSelectedSubrace(''); setRaceSize(''); setRaceSpellAbilityPick(''); setRaceSkillChoices([]) }
    const ancestry = DRACONIC_ANCESTRIES.find(a => a.slug === dragonAncestry)
    if (ancestry && (after?.dragonFamily ? ancestry.family !== after.dragonFamily : ancestry.family === 'gem')) setDragonAncestry('')
    if (before?.slug === 'variant' && group.key === 'human') {
      setVariantAbility1('')
      setVariantAbility2('')
      setVariantSkill('')
      setVariantFeat('')
      setVariantFeatGrants({})
      setVariantFeatClass('')
      setVariantFeatAbility('')
    }
    // The skills and languages a race gives straight away follow the variant (a Mark of Finding
    // half-orc speaks Goblin instead of Orc and loses Menacing's Intimidation)
    if (raceBase) {
      const was = applyRaceVariants(raceBase, selectedSubrace, chosenRaceVariants(char.raceSlug, selectedSubrace, raceVariants))
      const now = applyRaceVariants(raceBase, selectedSubrace, chosenRaceVariants(char.raceSlug, selectedSubrace, picks))
      const bgSkills = bgEff?.skillProficiencies ?? []
      const lostSkills = (was.grantedSkills ?? []).filter(sk => !(now.grantedSkills ?? []).includes(sk) && !bgSkills.includes(sk))
      const wasLangs = splitRaceLanguages(was.grantedLanguages).fixed
      const nowLangs = splitRaceLanguages(now.grantedLanguages).fixed
      update({
        skillProficiencies: [...new Set([...char.skillProficiencies.filter(sk => !lostSkills.includes(sk)), ...(now.grantedSkills ?? [])])],
        languages: [...new Set([...char.languages.filter(l => !wasLangs.includes(l) || nowLangs.includes(l)), ...nowLangs])],
      })
    }
  }

  function selectClass(slug: string) {
    const cls = classes.find(c => c.slug === slug)
    if (!cls) return
    setFightingStyle('')
    setSelectedCantrips([])
    setSelectedL1Spells([])
    setClassToolPicks([])
    setSubclass('')
    setSubclassPicks({})
    setFavoredEnemy('')
    setFavoredTerrain('')
    setGearChoices({})
    setGearPicks({})
    const initialSlots = INITIAL_SPELL_SLOTS[slug] ?? {}
    const prevSlug = char.classes[0]?.classSlug
    const secretLang = CLASS_SECRET_LANGUAGE[slug]
    const prevSecret = prevSlug ? CLASS_SECRET_LANGUAGE[prevSlug] : undefined
    // A different class has a different skill list — keep only background and race skills
    const locked = lockedSkills()
    update({
      classes: [{ classSlug: slug, level: 1, hitDieRolls: [cls.hitDie] }],
      saveProficiencies: cls.saveProficiencies,
      armorProficiencies: cls.armorProficiencies,
      weaponProficiencies: cls.weaponProficiencies,
      spellSlots: initialSlots,
      // Warlocks cast from Pact Magic slots instead
      pactSlots: slug === 'warlock' ? { level: PACT_SLOT_TABLE[0][0], max: PACT_SLOT_TABLE[0][1], used: 0 } : undefined,
      languages: [...new Set([...char.languages.filter(l => l !== prevSecret), ...(secretLang ? [secretLang] : [])])],
      ...(prevSlug && prevSlug !== slug ? { skillProficiencies: char.skillProficiencies.filter(sk => locked.has(sk)) } : {}),
    })
  }

  /** Choose a background, or (same slug) one of its variants: the skills and tools the previous
   *  choice gave go away and the new one's arrive (race skills stay) */
  function selectBackground(slug: string, variant = '') {
    const bg = backgrounds.find(b => b.slug === slug)
    if (!bg) return
    const next = applyBackgroundVariant(bg, variant)
    const isChoiceTool = (t: string) => /^one\b|^any\b/i.test(t.trim())
    const concreteTools = next.toolProficiencies.filter(t => !isChoiceTool(t))
    const choiceTool = next.toolProficiencies.find(isChoiceTool) ?? ''
    setBgToolChoiceLabel(choiceTool)
    if (choiceTool !== bgToolChoiceLabel || slug !== char.backgroundSlug) setBgToolChoice('')
    setBgVariant(variant)
    if (slug !== char.backgroundSlug) {
      setBgSkillPicks([])
      setBgFeat(bg.grantsFeat?.slugs.length === 1 ? bg.grantsFeat.slugs[0] : '')
      setBgFeatChoice(bg.grantsFeat?.choice ?? '')
      setBgFeatGrants({})
    }
    const prev = bgEff
    const raceSkills = new Set([...(raceOpts?.grantedSkills ?? []), ...raceSkillChoices])
    const prevSkills = new Set([...(prev?.skillProficiencies ?? []), ...(slug !== char.backgroundSlug ? bgSkillPicks : [])].filter(sk => !raceSkills.has(sk)))
    const prevTools = new Set(prev?.toolProficiencies ?? [])
    update({
      backgroundSlug: slug,
      skillProficiencies: [...new Set([...char.skillProficiencies.filter(sk => !prevSkills.has(sk)), ...next.skillProficiencies])],
      toolProficiencies: [...new Set([...char.toolProficiencies.filter(t => !prevTools.has(t)), ...concreteTools])],
    })
  }

  function toggleCantrip(slug: string, max: number) {
    setSelectedCantrips(prev =>
      prev.includes(slug) ? prev.filter(s => s !== slug) : prev.length < max ? [...prev, slug] : prev
    )
  }

  function toggleL1Spell(slug: string, max: number) {
    setSelectedL1Spells(prev =>
      prev.includes(slug) ? prev.filter(s => s !== slug) : prev.length < max ? [...prev, slug] : prev
    )
  }

  function toggleHalfElfAbility(ability: string) {
    setHalfElfAbilities(prev => {
      if (prev.includes(ability)) return prev.filter(a => a !== ability)
      if (prev.length < 2) return [...prev, ability]
      return prev
    })
  }

  async function finish() {
    let finalChar = { ...char, abilityScores: finalScores }

    // Apply race skill choices (Orc Primal Intuition, Kenku Training, etc.)
    if (raceSkillChoices.length > 0) {
      const skills = new Set(finalChar.skillProficiencies)
      raceSkillChoices.forEach(s => skills.add(s))
      finalChar.skillProficiencies = [...skills]
    }

    // Variant traits taken in place of standard ones (Drow Magic, Feral, Variant Human…)
    for (const g of raceVariantGroups(char.raceSlug, selectedSubrace)) {
      if (raceVariants[g.key]) finalChar.featuresChosen = [...finalChar.featuresChosen, { key: `${RACE_VARIANT_KEY}${g.key}`, value: raceVariants[g.key] }]
    }

    // Apply variant human choices (its +1/+1 is already in finalScores)
    if (humanVariant) {
      const skills = new Set(finalChar.skillProficiencies)
      if (variantSkill) skills.add(variantSkill)
      finalChar.skillProficiencies = [...skills]
    }
    // The race's feat (Variant Human, Custom Lineage)
    if (raceGivesFeat) {
      if (variantFeatDef) {
        finalChar.featuresChosen = [...finalChar.featuresChosen, ...featEntries('feat-l1', variantFeatDef, variantFeatClass, variantFeatPick)]
      }
      // Half-feat +1 is already in finalScores; Resilient also grants that ability's save
      if (variantFeatPick && variantFeatDef?.grantsProficiencies?.saves) {
        finalChar.saveProficiencies = [...new Set([...finalChar.saveProficiencies, variantFeatPick])]
      }
    }

    // Customizing Your Origin
    if (customOrigin && originSwapEntries(originSwapPicks).length) {
      finalChar.featuresChosen = [...finalChar.featuresChosen, { key: ORIGIN_SWAPS_KEY, value: originSwapEntries(originSwapPicks) }]
    }

    if (raceSize && raceSizeChoices(raceVaried?.size).includes(raceSize)) {
      finalChar.featuresChosen = [...finalChar.featuresChosen, { key: RACE_SIZE_KEY, value: raceSize }]
    }
    if (raceSpellAbilityPick && raceSpellAbilityChoice(raceOpts, selectedSubrace, variantOptions)) {
      finalChar.featuresChosen = [...finalChar.featuresChosen, { key: RACE_SPELL_ABILITY_KEY, value: raceSpellAbilityPick }]
    }

    // Record dragonborn ancestry
    if (dragonAncestry) {
      finalChar.featuresChosen = [...finalChar.featuresChosen, { key: 'dragonborn-ancestry', value: dragonAncestry }]
    }

    // Class tool proficiencies (fixed ones + the player's picks), and a variant's (Mark of Making)
    const classTools = classToolSplit(classes.find(c => c.slug === finalChar.classes[0]?.classSlug)?.toolProficiencies ?? [])
    finalChar.toolProficiencies = [...new Set([...finalChar.toolProficiencies, ...classTools.fixed, ...classToolPicks, ...(raceToolChoice ? raceToolPicks : [])])]

    // Subclass chosen at level 1 (Cleric, Sorcerer, Warlock) and the proficiencies it grants
    if (subclass && finalChar.classes[0]) {
      finalChar.classes = [{ ...finalChar.classes[0], subclassSlug: subclass }]
      finalChar = applySubclassProficiencies(finalChar, finalChar.classes[0].classSlug, subclass)
      for (const { choice } of subclassChoicesOf({ featuresChosen: [], classes: finalChar.classes })) {
        const picks = subclassPicks[choice.key]
        if (picks?.length) finalChar.featuresChosen = [...finalChar.featuresChosen.filter(f => f.key !== choice.key), { key: choice.key, value: picks }]
      }
    }

    // Weapon, armor and tool training from the race, subrace and variant (Dwarven Combat Training, …)
    {
      const race = raceOpts
      const sub = race?.subraces?.find(sr => sr.slug === finalChar.subraceSlug)
      const add = (have: string[], more: string[]) => [...new Set([...have, ...more])]
      finalChar.weaponProficiencies = add(finalChar.weaponProficiencies, [...(race?.grantedWeapons ?? []), ...(sub?.grantedWeapons ?? []), ...(raceWeaponChoice ? raceWeaponPicks : [])])
      finalChar.armorProficiencies = add(finalChar.armorProficiencies, [...(race?.grantedArmor ?? []), ...(sub?.grantedArmor ?? [])])
      finalChar.toolProficiencies = add(finalChar.toolProficiencies, [...(race?.grantedTools ?? []), ...(sub?.grantedTools ?? [])].filter(t => !/\bchoice\b/i.test(t)))
    }

    // Ranger level 1: Favored Enemy and Natural Explorer (same keys the Level Up wizard uses)
    if (finalChar.classes[0]?.classSlug === 'ranger') {
      if (favoredEnemy && !rangerOptional.includes('favored-foe')) finalChar.featuresChosen = [...finalChar.featuresChosen, { key: 'favored-enemy-1', value: favoredEnemy }]
      if (favoredTerrain && !rangerOptional.includes('deft-explorer')) finalChar.featuresChosen = [...finalChar.featuresChosen, { key: 'favored-terrain-1', value: favoredTerrain }]
      if (rangerOptional.length) {
        finalChar.featuresChosen = [...finalChar.featuresChosen, { key: OPTIONAL_FEATURES_KEY, value: rangerOptional.map(o => `ranger:${o}`) }]
        // Deft Explorer's Canny: two more languages (its expertise is picked on the Features tab)
        if (rangerOptional.includes('deft-explorer')) finalChar.languages = [...finalChar.languages, languageChoicePlaceholder(2)!]
      }
    }

    // Record fighting style
    if (fightingStyle) {
      finalChar.featuresChosen = [...finalChar.featuresChosen, { key: 'fighting-style', value: fightingStyle }]
    }

    // Add cantrips as spells
    const classSlug = finalChar.classes[0]?.classSlug ?? ''
    const cantripEntries: SpellEntry[] = selectedCantrips.map(slug => {
      const def = spells.find(s => s.slug === slug)
      return { spellSlug: slug, name: def?.name ?? slug, classSlug, prepared: true, isHomebrew: false }
    })
    // The race's cantrip (High Elf, or a half-elf's High Elf heritage)
    if (raceCantrip && raceCantripFrom) {
      const def = spells.find(s => s.slug === raceCantrip)
      const from = cantripSubrace ? selectedSubrace : char.raceSlug
      cantripEntries.push({ spellSlug: raceCantrip, name: def?.name ?? raceCantrip, classSlug: raceCantripFrom, prepared: true, isHomebrew: false, grantedBy: `race:${from}` })
    }
    // Add known L1 spells
    const l1Entries = selectedL1Spells.map(slug => {
      const def = spells.find(s => s.slug === slug)
      // Known casters always have their spells ready; a wizard's start unprepared in the spellbook
      return { spellSlug: slug, name: def?.name ?? slug, classSlug, prepared: !CLASS_OPTIONS[classSlug]?.preparedCaster, isHomebrew: false }
    })

    finalChar.spells = [...cantripEntries, ...l1Entries]

    // Apply variant-human feat grants (Magic Initiate, Fey Touched, etc.)
    if (variantFeat) {
      const featDef = feats.find(f => f.slug === variantFeat)
      if (featDef) {
        const resolved = variantFeatClass ? withFeatClassChoice(featDef, variantFeatClass) : featDef
        const prompts = resolveFeatGrants(resolved, spells)
        for (const p of prompts) {
          const picks = variantFeatGrants[p.storageKey] ?? []
          if (picks.length > 0) {
            applyGrantPicks(finalChar, p, picks, featDef)
          }
        }
      }
    }

    // The background's feat (feat-background) and the spells picked for it
    const bgFeatDef = feats.find(f => f.slug === bgFeat)
    if (bgFeatDef && backgrounds.find(b => b.slug === finalChar.backgroundSlug)?.grantsFeat?.slugs.includes(bgFeat)) {
      finalChar.featuresChosen = [...finalChar.featuresChosen, ...featEntries('feat-background', bgFeatDef, bgFeatChoice)]
      const resolved = bgFeatChoice ? withFeatClassChoice(bgFeatDef, bgFeatChoice) : bgFeatDef
      for (const p of resolveFeatGrants(resolved, spells)) {
        const picks = bgFeatGrants[p.storageKey] ?? []
        if (picks.length > 0) applyGrantPicks(finalChar, p, picks, bgFeatDef)
      }
    }

    // Apply structured starting gear (CLASS_STARTING_GEAR)
    const gear = CLASS_STARTING_GEAR[classSlug]
    if (gear) {
      const toAdd: EquipmentItem[] = []
      const makeItem = (name: string, slug: string | undefined, qty: number, notes: string): EquipmentItem => ({
        itemSlug: slug ?? `start-${name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
        name, quantity: qty, equipped: false, attuned: false, isHomebrew: false, notes,
      })
      // A "(your choice)" item becomes what the player picked, one per unit of quantity
      const addGear = (item: GearItem, key: string) => {
        if (!item.pick) { toAdd.push(makeItem(item.name, item.slug, item.quantity ?? 1, item.notes ?? '')); return }
        for (let n = 0; n < (item.quantity ?? 1); n++) {
          const chosen = gearPickOptions(item.pick).find(o => o.name === gearPicks[`${key}:${n}`])
          toAdd.push(chosen ? makeItem(chosen.name, chosen.slug, 1, '') : makeItem(item.name, item.slug, 1, item.notes ?? ''))
        }
      }
      gear.fixed.forEach((item, ii) => addGear(item, `f:${ii}`))
      for (let gi = 0; gi < gear.choices.length; gi++) {
        const label = gearChoices[gi] ?? 'a'
        const opt = gear.choices[gi].options.find(o => o.label === label) ?? gear.choices[gi].options[0]
        if (opt) opt.items.forEach((item, ii) => addGear(item, `${gi}${opt.label}:${ii}`))
      }
      // The same item twice (two shortswords) is one stack
      const existingNames = new Set(finalChar.equipment.map(e => e.name))
      const merged: EquipmentItem[] = []
      for (const item of toAdd) {
        const same = merged.find(m => m.name === item.name)
        if (same) same.quantity += item.quantity
        else if (!existingNames.has(item.name)) merged.push(item)
      }
      finalChar.equipment = [...finalChar.equipment, ...merged]
    }

    // Apply background starting equipment and gold (a variant's swaps: the gladiator's unusual weapon)
    const bgDef = bgEff
    if (bgVariant) finalChar.featuresChosen = [...finalChar.featuresChosen, { key: BACKGROUND_VARIANT_KEY, value: bgVariant }]
    if (bgDef) {
      const bgItems = parseBgItems(bgDef.startingEquipment)
      const existingNames = new Set(finalChar.equipment.map(e => e.name))
      for (const { name, notes } of bgItems) {
        if (!existingNames.has(name)) {
          finalChar.equipment = [...finalChar.equipment, {
            itemSlug: `bg-${name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
            name, quantity: 1, equipped: false, attuned: false, isHomebrew: false, notes,
          }]
          existingNames.add(name)
        }
      }
      if (bgDef.startingGold > 0) {
        finalChar.currency = { ...finalChar.currency, gp: finalChar.currency.gp + bgDef.startingGold }
      }
      // Apply tool-of-choice selection
      if (bgToolChoice) {
        finalChar.toolProficiencies = [...new Set([...finalChar.toolProficiencies, bgToolChoice])]
        // "A set of artisan's tools (one of your choice)" is the tool just picked
        const kind = ARTISAN_TOOLS.includes(bgToolChoice) ? /artisan/i
          : MUSICAL_INSTRUMENTS.includes(bgToolChoice) ? /instrument/i
          : GAMING_SETS.includes(bgToolChoice) ? /gaming set/i : null
        const at = kind ? finalChar.equipment.findIndex(e => e.itemSlug.startsWith('bg-') && kind.test(e.name) && /your choice/i.test(e.name)) : -1
        if (at >= 0) {
          finalChar.equipment = finalChar.equipment.map((e, i) => i === at
            ? { ...e, name: bgToolChoice, itemSlug: `bg-${bgToolChoice.toLowerCase().replace(/[^a-z0-9]/g, '-')}` }
            : e)
        }
      }
    }

    // Start wearing the best armor and shield the character can use, weapon in hand
    {
      const has = (kind: string) => finalChar.armorProficiencies.some(p => p.toLowerCase().startsWith(kind))
      const canWear = (t: string) => t === 'shield' ? has('shield')
        : has('all') || has('heavy') || (t !== 'heavy' && has('medium')) || (t === 'light' && has('light'))
      const statsOf = (e: EquipmentItem) => items.find(i => i.slug === e.itemSlug)
      const dex = abilityMod(finalChar.abilityScores.dex)
      const acOf = (a: { acBase: number; type: string }) => a.acBase + (a.type === 'light' ? dex : a.type === 'medium' ? Math.min(dex, 2) : 0)
      let armorAt = -1, armorAc = 0, shieldAt = -1, weaponAt = -1, weaponAvg = 0
      finalChar.equipment.forEach((e, i) => {
        const a = statsOf(e)?.armorStats
        if (a && canWear(a.type)) {
          if (a.type === 'shield') { if (shieldAt < 0) shieldAt = i }
          else if (acOf(a) > armorAc) { armorAt = i; armorAc = acOf(a) }
        }
      })
      // Best melee weapon that fits beside the shield (average damage die)
      finalChar.equipment.forEach((e, i) => {
        const w = statsOf(e)?.weaponStats
        if (!w || w.ranged || (w.twoHanded && shieldAt >= 0)) return
        const m = /^(\d+)d(\d+)$/.exec(w.damage)
        const avg = m ? Number(m[1]) * (Number(m[2]) + 1) / 2 : 0
        if (avg > weaponAvg) { weaponAt = i; weaponAvg = avg }
      })
      // Natural armor (Tortle, Lizardfolk) can beat the armor on offer
      const natural = races.find(r => r.slug === finalChar.raceSlug)?.naturalArmor
      const naturalBetter = !!natural && (natural.addDex ? natural.base + dex : natural.base) >= armorAc
      finalChar.equipment = finalChar.equipment.map((e, i) => {
        if (i === armorAt && !naturalBetter) return { ...e, equipped: true }
        if (i === shieldAt) return { ...e, equipped: true, slot: 'off' as const }
        if (i === weaponAt) return { ...e, equipped: true, slot: statsOf(e)?.weaponStats?.twoHanded ? 'both' as const : 'main' as const }
        return e
      })
    }

    // HP: first level always max hit die
    const cls = classes.find(c => c.slug === classSlug)
    if (cls && finalChar.classes.length > 0) {
      finalChar.classes = [{ ...finalChar.classes[0], hitDieRolls: [cls.hitDie] }]
      // Start at full HP: hit die + CON, plus Hill Dwarf, Draconic Resilience and Tough
      const featSlugs = featSlugsOf(finalChar)
      finalChar.hp = { current: hpMax(finalChar, content) + sumFeatBonuses(featSlugs, feats).hpBonusPerLevel, temp: 0 }
    }

    // The same tool from two sources ("thieves' tools" + "Thieves' tools") is listed once
    const seenTools = new Set<string>()
    finalChar.toolProficiencies = finalChar.toolProficiencies.filter(t => {
      const k = t.toLowerCase()
      if (seenTools.has(k)) return false
      seenTools.add(k)
      return true
    })

    finalChar.skillBaseline = { proficiencies: [...finalChar.skillProficiencies], expertise: [...finalChar.skillExpertise] }
    finalChar.abilityBaseline = { ...finalChar.abilityScores }
    finalChar.saveBaseline = [...finalChar.saveProficiencies]

    const final = touchUpdated(finalChar)
    try {
      await saveCharacterToDisk(final)
    } catch (err) {
      setErrors([`Couldn’t save the character: ${problemText(err)}`])
      return
    }
    navigate(`/c/${final.id}`)
  }

  if (loading) return <div className="text-center py-20 text-parchment-500">Loading content...</div>

  const raceSkillDef = raceSkillChoicesFor(raceOpts)
  const currentClassSlug = char.classes[0]?.classSlug ?? ''
  const currentClass = classes.find(c => c.slug === currentClassSlug)
  const classOpts = CLASS_OPTIONS[currentClassSlug]
  const cantripMax = classOpts?.cantripsKnown ?? 0
  const l1SpellMax = classOpts?.spellsKnownAtL1 ?? 0

  // A dragonmark's Spells of the Mark and a guild's or college's spells join a spellcaster's list
  // (and a warlock patron's Expanded Spell List)
  const originSpells = new Set([...originExpandedSpells(raceOpts, selectedSubrace, backgrounds.find(b => b.slug === char.backgroundSlug)), ...subclassExpandedSpells(currentClassSlug, subclass, spells, Object.entries(subclassPicks).map(([key, value]) => ({ key, value })))])
  const onClassList = (s: SpellDef) => (s.classLists ?? []).includes(currentClassSlug) || originSpells.has(s.slug)
  // A cantrip already known from the race isn't offered again (it would be a wasted pick)
  const classCantrips = spells.filter(s => s.level === 0 && onClassList(s) && s.slug !== raceCantrip)
  const classL1Spells = spells.filter(s => s.level === 1 && onClassList(s))
  const raceCantrips = raceCantripFrom ? spells.filter(s => s.level === 0 && (s.classLists ?? []).includes(raceCantripFrom)) : []

  /** One set of variant traits: keep the standard one or take a variant, each saying what you get and give up */
  /** The feat a race gives at 1st level (Variant Human, Custom Lineage), its +1 and its spells */
  const raceFeatPicker = () => (
    <div>
      <label className="label">Bonus feat</label>
      <FeatPicker
        feats={feats}
        level={1}
        check={{ race: { slug: char.raceSlug, name: raceBase?.name ?? '', size: raceSize || raceBase?.size, subraceSlug: selectedSubrace, subraceName: raceOpts?.subraces?.find(x => x.slug === selectedSubrace)?.name } }}
        value={variantFeat}
        onChange={slug => {
          setVariantFeat(slug)
          setVariantFeatGrants({})
          setVariantFeatClass('')
          setVariantFeatAbility('')
        }}
        maxHeightClass="max-h-72"
      />
      {variantFeatDef && (
        <>
          <FeatAbilityPicker feat={variantFeatDef} scores={scoresBeforeFeat} value={variantFeatAbility} onChange={setVariantFeatAbility} />
          <FeatGrantsBlock
            feat={variantFeatDef}
            spells={spells}
            classChoice={variantFeatClass}
            setClassChoice={setVariantFeatClass}
            picks={variantFeatGrants}
            setPicks={setVariantFeatGrants}
          />
        </>
      )}
    </div>
  )

  const variantSection = (group: RaceVariantGroup) => {
    const picked = raceVariants[group.key] ?? ''
    // A group that mixes books (Sword Coast and Eberron half-elves) names each option's
    const sources = [...new Set(group.options.map(o => o.source ?? group.source ?? ''))].filter(Boolean)
    const choice = (slug: string, name: string, heritage: string | undefined, lines: [string, string[], string][], wide: boolean, source?: string) => variantCard({
      key: slug, picked: picked === slug, wide, lines, onPick: () => pickVariant(group, slug),
      name: (
        <>
          {name}{heritage && <span className="font-normal text-sm text-parchment-500"> · {heritage}</span>}
          {source && sources.length > 1 && <span className="block font-normal text-xs italic text-parchment-500">{source}</span>}
        </>
      ),
    })
    return (
      <div key={group.key} className="py-4 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 mb-1">
          <h3 className="font-bold">{group.title}</h3>
          <span className="text-xs italic text-parchment-500">{sources.join(' · ')}</span>
        </div>
        <p className="text-sm text-parchment-500 mb-3">{group.intro}{group.changeable && ` ${group.changeable}`}</p>
        <div className="grid sm:grid-cols-2 gap-2">
          {/* A choice the race always makes (Kobold Legacy) has no standard to keep */}
          {!group.required && choice('', `Standard ${raceBase?.name ?? ''}`, undefined, [['You keep', [group.standard], 'text-parchment-500']], true)}
          {group.options.map(o => choice(o.slug, o.name, o.heritage, [['You get', o.gains, 'text-green-700'], ['You give up', o.givesUp, 'text-red-700']], !group.required && group.options.length === 1, o.source ?? group.source))}
        </div>
        {group.key === 'human' && humanVariant && (
          <div className="mt-3 space-y-3 pl-2 border-l-2 border-parchment-300">
            <div>
              <label className="label">First +1 ability score</label>
              <InlinePicker
                options={ABILITIES.map(a => ({ value: a, label: ABILITY_LABELS[a], sub: String(char.abilityScores[a as keyof typeof char.abilityScores]) }))}
                value={variantAbility1}
                onChange={setVariantAbility1}
                columns={3}
              />
            </div>
            <div>
              <label className="label">Second +1 ability score</label>
              <InlinePicker
                options={ABILITIES.filter(a => a !== variantAbility1).map(a => ({ value: a, label: ABILITY_LABELS[a], sub: String(char.abilityScores[a as keyof typeof char.abilityScores]) }))}
                value={variantAbility2}
                onChange={setVariantAbility2}
                columns={3}
              />
            </div>
            <div>
              <label className="label">Bonus skill proficiency</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                {SKILLS.map(s => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setVariantSkill(variantSkill === s ? '' : s)} aria-pressed={variantSkill === s}
                    className={`flex items-center justify-between gap-1.5 text-left px-2.5 py-1.5 rounded border text-sm transition-colors ${variantSkill === s ? 'border-parchment-600 bg-parchment-100 font-medium' : 'border-parchment-100 hover:border-parchment-400'}`}
                  >
                    {SKILL_LABELS[s as keyof typeof SKILL_LABELS] ?? s}
                    <Picked on={variantSkill === s} small />
                  </button>
                ))}
              </div>
            </div>
            {raceFeatPicker()}
          </div>
        )}
      </div>
    )
  }

  /**
   * Everything the chosen race asks for, opened under its row in the race list. `column` is the
   * card it points up at (0 left, 1 right, -1 none).
   */
  function raceOptionsPanel(column: number) {
    if (!raceOpts) return null
    // Variants a different subrace would offer (the Sword Coast tiefling variants are Asmodeus's)
    const otherSubraceVariants = (RACE_VARIANTS[char.raceSlug] ?? []).filter(g => g.subraces && !g.subraces.includes(selectedSubrace))
    return (
      <div key="race-options" ref={raceDetails} className="col-span-2 relative scroll-mt-24 my-1 rounded-lg border border-parchment-600 bg-parchment-50 shadow p-3 sm:p-4">
        {column >= 0 && (
          <span aria-hidden className={`absolute -top-[7px] h-3 w-3 rotate-45 border-l border-t border-parchment-600 bg-parchment-50 ${column ? 'left-3/4' : 'left-1/4'}`} />
        )}
        <div className="divide-y divide-parchment-200">
          {/* Subrace selection */}
          {raceOpts?.subraces && raceOpts.subraces.length > 0 && (
            <div className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-bold mb-3">Choose Subrace</h3>
              <div className="space-y-2">
                {raceOpts.subraces.map(sub => (
                  <button
                    key={sub.slug}
                    onClick={() => selectSubrace(sub.slug)} aria-pressed={selectedSubrace === sub.slug}
                    className={`w-full text-left p-3 rounded border transition-colors ${selectedSubrace === sub.slug ? 'border-parchment-600 bg-parchment-100' : 'border-parchment-200 hover:border-parchment-400'}`}
                  >
                    <div className="font-medium flex items-start justify-between gap-2">{sub.name}<Picked on={selectedSubrace === sub.slug} /></div>
                    <div className="text-sm text-parchment-500">
                      {Object.entries(sub.abilityBonuses ?? {}).filter(([,v]) => v && (v as number) > 0).map(([k,v]) => `+${v} ${ABILITY_LABELS[k] ?? k}`).join(', ')}
                      {sub.traits.length > 0 && ` · ${sub.traits.slice(0,2).join(' · ')}`}
                    </div>
                  </button>
                ))}
              </div>
              {/* Subrace innate spells (e.g. Dark Elf, Tiefling variants) */}
              {selectedSubrace && (() => {
                const sub = raceOpts?.subraces?.find(s => s.slug === selectedSubrace)
                if (!sub?.grantedSpells?.length) return null
                return (
                  <div className="mt-3 rounded border border-indigo-200 bg-indigo-50 p-3">
                    <div className="font-semibold text-sm mb-1.5">{sub.name} — Innate Spells</div>
                    <div className="flex flex-wrap gap-1">
                      {sub.grantedSpells.map(s => (
                        <span key={s.slug} className="text-xs bg-indigo-100 text-indigo-700 rounded px-2 py-0.5">
                          {s.name}{s.usesPerLongRest ? ` (${s.usesPerLongRest}/LR)` : s.level === 0 ? '' : ' (at will)'}
                        </span>
                      ))}
                    </div>
                  </div>
                )
              })()}

            </div>
          )}

          {otherSubraceVariants.length > 0 && (
            <p className="py-3 first:pt-0 last:pb-0 text-sm text-parchment-500">
              The {[...new Set(otherSubraceVariants.map(g => g.source))].join(' and ')} variants
              ({otherSubraceVariants.flatMap(g => g.options.map(o => o.name)).join(', ')}) are for
              the {[...new Set(otherSubraceVariants.flatMap(g => g.subraces ?? []))].map(slug => raceOpts.subraces?.find(sr => sr.slug === slug)?.name ?? slug).join(' or ')} subrace.
            </p>
          )}

          {/* Variant traits (Variant Human, the Sword Coast half-elf and tiefling, Wildemount dragonborn) */}
          {raceVariantGroups(char.raceSlug, selectedSubrace).map(variantSection)}

          {/* A race that always gives a feat (Custom Lineage) */}
          {raceOpts.grantsFeat && (
            <div className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-bold mb-1">Feat</h3>
              <p className="text-sm text-parchment-500 mb-3">You gain one feat of your choice for which you qualify.</p>
              {raceFeatPicker()}
            </div>
          )}

          {/* A cantrip of choice (High Elf, or a half-elf's High Elf heritage) */}
          {raceCantripFrom && (
            <div className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-bold mb-1">Cantrip</h3>
              <p className="text-sm text-parchment-500 mb-3">One cantrip from the {raceCantripFrom} spell list. {cantripVariant?.cantripAbility ?? 'Intelligence'} is your spellcasting ability for it.</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                {raceCantrips.filter(s => !selectedCantrips.includes(s.slug)).map(s => (
                  <button
                    key={s.slug}
                    type="button"
                    onClick={() => setRaceCantrip(raceCantrip === s.slug ? '' : s.slug)} aria-pressed={raceCantrip === s.slug}
                    className={`flex items-center justify-between gap-1.5 text-left px-2.5 py-1.5 rounded border text-sm transition-colors ${raceCantrip === s.slug ? 'border-parchment-600 bg-parchment-100 font-medium' : 'border-parchment-100 hover:border-parchment-400'}`}
                  >
                    {s.name}
                    <Picked on={raceCantrip === s.slug} small />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Tools of choice (the dwarf's, Mark of Making's, the warforged's; Decadent Mastery's skill or tool) */}
          {raceToolChoice && (() => {
            const skillOrTool = raceToolChoice.kind === 'skill-or-tool'
            const picked = (o: { value: string; skill?: boolean }) => o.skill ? raceSkillChoices.includes(o.value) : raceToolPicks.includes(o.value)
            const count = raceToolPicks.length + (skillOrTool ? raceSkillChoices.length : 0)
            const toggle = (o: { value: string; skill?: boolean }) => {
              if (picked(o)) {
                if (o.skill) setRaceSkillChoices(raceSkillChoices.filter(s => s !== o.value))
                else setRaceToolPicks(raceToolPicks.filter(t => t !== o.value))
              } else if (raceToolCount === 1) {
                // one pick: choosing another replaces it
                if (skillOrTool) setRaceSkillChoices(o.skill ? [o.value] : [])
                setRaceToolPicks(o.skill ? [] : [o.value])
              } else if (count < raceToolCount) {
                setRaceToolPicks([...raceToolPicks, o.value])
              }
            }
            return (
              <div className="py-4 first:pt-0 last:pb-0">
                <h3 className="font-bold mb-1">{skillOrTool ? 'Skill or Tool Proficiency' : raceToolCount === 1 ? 'Tool Proficiency' : 'Tool Proficiencies'}</h3>
                <p className="text-sm text-parchment-500 mb-3">{raceToolChoice.label}.{raceToolCount > 1 ? ` (${count}/${raceToolCount} chosen)` : ''}</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {raceToolOptions(raceToolChoice).map(o => {
                    const on = picked(o)
                    return (
                      <button key={o.value} type="button" aria-pressed={on} disabled={!on && raceToolCount > 1 && count >= raceToolCount}
                        onClick={() => toggle(o)}
                        className={`text-left text-sm px-2 py-1 rounded border transition-colors disabled:opacity-40 ${on ? 'border-parchment-600 bg-parchment-100 font-medium' : 'border-parchment-200 hover:border-parchment-400'}`}
                      >{o.label}</button>
                    )
                  })}
                </div>
              </div>
            )
          })()}

          {/* Weapons of choice (the hobgoblin's Martial Training) */}
          {raceWeaponChoice && (
            <div className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-bold mb-1">Weapon Proficiencies</h3>
              <p className="text-sm text-parchment-500 mb-3">{raceWeaponChoice.label}. ({raceWeaponPicks.length}/{raceWeaponChoice.count} chosen)</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {MARTIAL_WEAPONS.map(w => {
                  const on = raceWeaponPicks.includes(w)
                  return (
                    <button key={w} type="button" aria-pressed={on} disabled={!on && raceWeaponPicks.length >= raceWeaponChoice.count}
                      onClick={() => setRaceWeaponPicks(on ? raceWeaponPicks.filter(x => x !== w) : [...raceWeaponPicks, w])}
                      className={`text-left text-sm px-2 py-1 rounded border transition-colors disabled:opacity-40 ${on ? 'border-parchment-600 bg-parchment-100 font-medium' : 'border-parchment-200 hover:border-parchment-400'}`}
                    >{w}</button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Race skill choices (Kenku Training, Orc Primal Intuition, etc.) */}
          {raceSkillDef && (
            <div className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-bold mb-1">
                Race Skill Proficiencies — Choose {raceSkillDef.count}
              </h3>
              <p className="text-xs text-parchment-500 mb-3">{raceSkillChoices.length}/{raceSkillDef.count} selected</p>
              <div className="grid grid-cols-2 gap-1">
                {raceSkillDef.from.map(s => {
                  const selected = raceSkillChoices.includes(s)
                  const atMax = raceSkillChoices.length >= raceSkillDef.count
                  return (
                    <label
                      key={s}
                      className={`flex items-center gap-2 p-2 rounded border cursor-pointer text-sm
                        ${selected ? 'border-parchment-600 bg-parchment-100' : 'border-parchment-100'}
                        ${!selected && atMax ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={!selected && atMax}
                        onChange={() => {
                          const next = selected
                            ? raceSkillChoices.filter(x => x !== s)
                            : raceSkillChoices.length < raceSkillDef.count
                              ? [...raceSkillChoices, s]
                              : raceSkillChoices
                          setRaceSkillChoices(next)
                        }}
                      />
                      {SKILL_LABELS[s as keyof typeof SKILL_LABELS] ?? s}
                    </label>
                  )
                })}
              </div>
            </div>
          )}

          {/* Race-granted skills preview */}
          {raceOpts?.grantedSkills && raceOpts.grantedSkills.length > 0 && (
            <div className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-bold text-sm mb-1">Auto-granted Skill Proficiencies</h3>
              <div className="flex flex-wrap gap-1">
                {raceOpts.grantedSkills.map(s => (
                  <span key={s} className="text-xs bg-green-100 text-green-700 rounded px-2 py-0.5">
                    ✓ {SKILL_LABELS[s as keyof typeof SKILL_LABELS] ?? s}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Base race innate spells (e.g. Hexblood) */}
          {raceOpts?.grantedSpells && raceOpts.grantedSpells.length > 0 && (
            <div className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-bold text-sm mb-1">Innate Spells</h3>
              <div className="flex flex-wrap gap-1">
                {raceOpts.grantedSpells.map(s => (
                  <span key={s.slug} className="text-xs bg-indigo-100 text-indigo-700 rounded px-2 py-0.5">
                    {s.name}{s.usesPerLongRest ? ` (${s.usesPerLongRest}/LR)` : s.level === 0 ? '' : ' (at will)'}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Half-Elf: choose +1 to 2 abilities (unless a dragonmark replaced them) */}
          {halfElfAsi && (
            <div className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-bold mb-2">Half-Elf Ability Bonuses</h3>
              <p className="text-sm text-parchment-500 mb-3">Choose 2 ability scores to each get +1 (you already get +2 CHA).</p>
              <div className="grid grid-cols-3 gap-2">
                {ABILITIES.filter(a => a !== 'cha').map(a => (
                  <label key={a} className={`flex items-center gap-2 p-2 rounded border cursor-pointer ${halfElfAbilities.includes(a) ? 'border-parchment-600 bg-parchment-100' : 'border-parchment-200'}`}>
                    <input type="checkbox" checked={halfElfAbilities.includes(a)} onChange={() => toggleHalfElfAbility(a)} />
                    <span className="text-sm">{ABILITY_LABELS[a]}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Flex ability choice */}
          {flexCount > 0 && (
            <div className="py-4 first:pt-0 last:pb-0">
              {flexCount >= 3 && <h3 className="font-bold mb-1">Flexible Ability Scores</h3>}
              {flexCount >= 3 && !raceOpts?.onlyTwoAndOne && (
                <div className="flex flex-wrap gap-1.5 mb-2" role="group" aria-label="How your race's increases go">
                  {([[false, '+2 and +1'], [true, '+1 to three scores']] as const).map(([three, label]) => (
                    <button key={label} type="button" aria-pressed={flexThreeOnes === three}
                      onClick={() => { setFlexThreeOnes(three); setFlexAbility(''); setFlexAbility2(''); setFlexOnes([]) }}
                      className={`px-3 py-1 rounded-full border text-sm transition-colors ${flexThreeOnes === three ? 'border-parchment-600 bg-parchment-100 font-semibold' : 'border-parchment-200 hover:border-parchment-400'}`}
                    >{label}</button>
                  ))}
                </div>
              )}
              {threeOnes ? (
                <>
                  <p className="text-sm text-parchment-500 mb-3">Put +1 into three different ability scores. ({flexOnes.length}/3 chosen)</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {ABILITIES.map(a => {
                      const on = flexOnes.includes(a)
                      return (
                        <button key={a} type="button" aria-pressed={on} disabled={!on && flexOnes.length >= 3}
                          onClick={() => setFlexOnes(on ? flexOnes.filter(x => x !== a) : [...flexOnes, a])}
                          className={`text-left px-2.5 py-1.5 rounded border text-sm transition-colors disabled:opacity-40 ${on ? 'border-parchment-600 bg-parchment-50 font-semibold' : 'border-parchment-200 hover:border-parchment-400'}`}
                        >
                          <span className="text-parchment-900">{ABILITY_LABELS[a]}</span>
                          <span className="text-xs text-parchment-400 ml-1.5">{char.abilityScores[a as keyof typeof char.abilityScores]}</span>
                        </button>
                      )
                    })}
                  </div>
                </>
              ) : flexCount >= 3 ? (
                <>
                  <p className="text-sm text-parchment-500 mb-3">Put +2 into one ability score and +1 into a different one.</p>
                  <label className="label">+2 to</label>
                  <InlinePicker
                    options={ABILITIES.map(a => ({ value: a, label: ABILITY_LABELS[a], sub: String(char.abilityScores[a as keyof typeof char.abilityScores]) }))}
                    value={flexAbility}
                    onChange={v => { setFlexAbility(v); if (v === flexAbility2) setFlexAbility2('') }}
                    columns={3}
                  />
                  <label className="label mt-3">+1 to</label>
                  <InlinePicker
                    options={ABILITIES.filter(a => a !== flexAbility).map(a => ({ value: a, label: ABILITY_LABELS[a], sub: String(char.abilityScores[a as keyof typeof char.abilityScores]) }))}
                    value={flexAbility2}
                    onChange={setFlexAbility2}
                    columns={3}
                  />
                </>
              ) : (
                <>
                  <h3 className="font-bold mb-2">Bonus Ability Score</h3>
                  <p className="text-sm text-parchment-500 mb-3">{flexCount === 2 ? 'Choose 1 ability score to get +2.' : 'Choose 1 other ability score to get +1.'}</p>
                  <InlinePicker
                    options={ABILITIES.filter(a => !raceOpts?.abilityBonuses?.[a]).map(a => ({ value: a, label: ABILITY_LABELS[a], sub: String(char.abilityScores[a as keyof typeof char.abilityScores]) }))}
                    value={flexAbility}
                    onChange={setFlexAbility}
                    columns={3}
                  />
                </>
              )}
            </div>
          )}

          {/* Tasha's Customizing Your Origin */}
          {(() => {
            const sub = raceVaried?.subraces?.find(sr => sr.slug === selectedSubrace)
            const bonuses = [...Object.entries(raceVaried?.abilityBonuses ?? {}), ...Object.entries(sub?.abilityBonuses ?? {})].filter(([, n]) => n)
            const skills = raceVaried?.grantedSkills ?? []
            const weapons = [...(raceVaried?.grantedWeapons ?? []), ...(sub?.grantedWeapons ?? [])]
            const tools = [...(raceVaried?.grantedTools ?? []), ...(sub?.grantedTools ?? [])].filter(t => !/\bchoice\b/i.test(t))
            const langs = splitRaceLanguages(raceVaried?.grantedLanguages).fixed
            if (!bonuses.length && !skills.length && !weapons.length && !tools.length && !langs.length) return null
            const row = (kind: OriginSwapKind, from: string, label: string, options: { value: string; label: string }[]) => (
              <label key={`${kind}:${from}`} className="flex items-center gap-2 text-sm">
                <span className="w-40 shrink-0 text-parchment-700">{label}</span>
                <span aria-hidden className="text-parchment-400">→</span>
                <select className="input text-sm py-1" aria-label={`${label} becomes`} value={originSwapPicks[`${kind}:${from}`] || from}
                  onChange={e => setOriginSwap(kind, from, e.target.value)}>
                  {[...(options.some(o => o.value === from) ? [] : [{ value: from, label }]), ...options].map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
            )
            const abilityOptions = ABILITIES.map(a => ({ value: a, label: ABILITY_LABELS[a] }))
            const skillOptions = SKILLS.map(sk => ({ value: sk, label: SKILL_LABELS[sk as keyof typeof SKILL_LABELS] ?? sk }))
            return (
              <div className="py-4 first:pt-0 last:pb-0">
                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input type="checkbox" checked={customOrigin} onChange={e => e.target.checked ? setCustomOrigin(true) : clearOriginSwaps(false)} />
                  Customize your origin
                </label>
                <p className="text-sm text-parchment-500 mt-1">
                  Tasha&rsquo;s Cauldron of Everything: move your race&rsquo;s ability score increases to other scores (each to a different one),
                  and swap its skills, weapons, tools and languages for others of the same kind.
                </p>
                {customOrigin && (
                  <div className="mt-3 space-y-2">
                    {bonuses.map(([a, n]) => row('asi', a, `+${n} ${ABILITY_LABELS[a] ?? a}`, abilityOptions))}
                    {skills.map(sk => row('skill', sk, SKILL_LABELS[sk as keyof typeof SKILL_LABELS] ?? sk, skillOptions))}
                    {weapons.map(w => row('weapon', w, w.charAt(0).toUpperCase() + w.slice(1), WEAPON_NAMES.map(n => ({ value: n, label: n }))))}
                    {tools.map(t => row('tool', t, t, ALL_TOOLS.map(n => ({ value: n, label: n }))))}
                    {langs.map(l => row('lang', l, l, [...LANGUAGES_STANDARD, ...LANGUAGES_EXOTIC].map(n => ({ value: n, label: n }))))}
                  </div>
                )}
              </div>
            )
          })()}

          {/* Dragonborn ancestry */}
          {char.raceSlug === 'dragonborn' && (
            <div className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-bold mb-2">Draconic Ancestry</h3>
              <p className="text-sm text-parchment-500 mb-3">
                Determines your breath weapon’s damage type{variantOptions.some(o => o.dropResistances) ? '' : ' and your resistance'}.
                {fizbanBreathShape && ` Your breath is a ${fizbanBreathShape} whichever you choose.`}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {/* Fizban's dragonborn take their family's dragons; the gem dragons are theirs alone */}
                {DRACONIC_ANCESTRIES.filter(a => dragonFamily ? a.family === dragonFamily : a.family !== 'gem').map(a => (
                  <button
                    key={a.slug}
                    onClick={() => setDragonAncestry(a.slug)} aria-pressed={dragonAncestry === a.slug}
                    className={`flex items-start justify-between gap-2 text-left p-2 rounded border transition-colors text-sm ${dragonAncestry === a.slug ? 'border-parchment-600 bg-parchment-100' : 'border-parchment-200 hover:border-parchment-400'}`}
                  >
                    <span>
                      <span className="font-medium">{a.name}</span>
                      <span className="text-parchment-500"> — {a.damageType}{fizbanBreathShape ? '' : ` (${a.breathShape})`}</span>
                    </span>
                    <Picked on={dragonAncestry === a.slug} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* The ability the race's spells are cast with, when the player picks it */}
          {raceSpellAbilityChoice(raceOpts, selectedSubrace, variantOptions) && (
            <div className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-bold mb-2">Spellcasting Ability</h3>
              <p className="text-sm text-parchment-500 mb-3">Your race’s spells are cast with the ability you choose.</p>
              <div className="grid grid-cols-3 gap-2">
                {(['int', 'wis', 'cha'] as const).map(a => (
                  <button
                    key={a}
                    onClick={() => setRaceSpellAbilityPick(a)} aria-pressed={raceSpellAbilityPick === a}
                    className={`flex items-start justify-between gap-2 text-left p-2 rounded border transition-colors text-sm font-medium ${raceSpellAbilityPick === a ? 'border-parchment-600 bg-parchment-100' : 'border-parchment-200 hover:border-parchment-400'}`}
                  >
                    {ABILITY_LABELS[a]}
                    <Picked on={raceSpellAbilityPick === a} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Size, for a race that's Small or Medium as the player likes */}
          {raceSizeChoices(raceVaried?.size).length > 0 && (
            <div className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-bold mb-2">Size</h3>
              <p className="text-sm text-parchment-500 mb-3">You choose your size. A Small creature has disadvantage on attack rolls with heavy weapons.</p>
              <div className="grid grid-cols-2 gap-2">
                {raceSizeChoices(raceVaried?.size).map(sz => (
                  <button
                    key={sz}
                    onClick={() => setRaceSize(sz)} aria-pressed={raceSize === sz}
                    className={`flex items-start justify-between gap-2 text-left p-2 rounded border transition-colors text-sm font-medium ${raceSize === sz ? 'border-parchment-600 bg-parchment-100' : 'border-parchment-200 hover:border-parchment-400'}`}
                  >
                    {sz}
                    <Picked on={raceSize === sz} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto">
      {/* Progress: each step is labelled, and a finished one can be clicked to go back to it.
          Moving forward is always Next, so every step's choices get checked. */}
      <ol className="flex gap-1 mb-8">
        {STEPS.map((s, i) => {
          const done = i < step
          const current = i === step
          return (
            <li key={s} className="flex-1 min-w-0">
              <button type="button" disabled={!done} onClick={() => { setErrors([]); setStep(i) }}
                aria-current={current ? 'step' : undefined} title={done ? `Back to ${s}` : undefined}
                aria-label={done ? `Back to ${s}` : `Step ${i + 1}: ${s}`}
                className="group w-full text-left disabled:cursor-default">
                <div className={`h-1.5 rounded-full transition-opacity ${i <= step ? 'bg-[rgb(var(--accent))]' : 'bg-parchment-200'} ${done ? 'group-hover:opacity-70' : ''}`} />
                <div className={`hidden sm:block mt-1.5 text-[11px] truncate ${
                  current ? 'font-bold text-parchment-800' : done ? 'text-parchment-600 group-hover:text-parchment-900 group-hover:underline' : 'text-parchment-400'
                }`}>{i + 1}. {s}</div>
              </button>
            </li>
          )
        })}
      </ol>
      <h1 className="text-2xl font-bold text-parchment-800 mb-1">{STEPS[step]}</h1>
      <p className="text-sm text-parchment-500 mb-6">Step {step + 1} of {STEPS.length}</p>

      {/* ── Step 0: Race ── */}
      {step === 0 && (
        <div className="space-y-3">
          <input
            className="input"
            placeholder="Search races…"
            value={raceSearch}
            onChange={e => setRaceSearch(e.target.value)}
            autoFocus
          />
          {(() => {
            const filtered = races.filter(r => r.name.toLowerCase().includes(raceSearch.toLowerCase()))
            if (raceSearch && filtered.length === 0) {
              return <p className="text-parchment-400 text-sm text-center py-4">No races match "{raceSearch}"</p>
            }
            if (races.length === 0) {
              return <p className="text-parchment-400">No race data. Run <code>npm run scrape</code> first.</p>
            }
            const categories: RaceCategory[] = ['Common', 'Uncommon', 'Exotic']
            const categoryDesc: Record<RaceCategory, string> = {
              Common: 'Core PHB races',
              Uncommon: 'Xanathar\'s, Mordenkainen\'s, Eberron & more',
              Exotic: 'Volo\'s, Monsters of the Multiverse & beyond',
            }
            const grouped = new Map<RaceCategory | 'Other', typeof filtered>()
            for (const cat of [...categories, 'Other' as const]) grouped.set(cat, [])
            for (const race of filtered) {
              grouped.get(race.category ?? 'Other')!.push(race)
            }

            const raceCard = (race: typeof filtered[0]) => {
              const bonuses = race.abilityBonuses ?? {}
              const allSix = Object.keys(ABILITY_LABELS).every(k => bonuses[k as keyof typeof bonuses] === 1)
              // The increases the player places (MotM races choose all of them)
              const flexStr = chosenIncreasesText(race)
              const bonusStr = [
                allSix ? '+1 to every score' : Object.entries(bonuses)
                  .filter(([, v]) => v && v > 0)
                  .map(([k, v]) => `+${v} ${ABILITY_LABELS[k] ?? k}`)
                  .join(', '),
                flexStr,
              ].filter(Boolean).join(', ')
              return (
                <button
                  key={race.slug}
                  onClick={() => { selectRace(race.slug); setShowDetails(raceDetails) }} aria-pressed={char.raceSlug === race.slug}
                  className={`w-full text-left card hover:border-parchment-400 transition-colors ${char.raceSlug === race.slug ? 'border-parchment-600 bg-parchment-50' : ''}`}
                >
                  <div className="font-bold flex items-start justify-between gap-2">{race.name}<Picked on={char.raceSlug === race.slug} /></div>
                  <div className="text-sm text-parchment-500">
                    {race.size && race.size !== 'Medium' ? `${race.size} · ` : ''}Speed {race.speed}ft{bonusStr ? ` · ${bonusStr}` : ''}
                    {race.subraces?.length ? ` · ${race.subraces.length} subraces` : ''}
                    {RACE_VARIANTS[race.slug]?.some(g => !g.required) ? ' · Variants' : ''}
                  </div>
                </button>
              )
            }
            // Cards sit two to a row; the chosen race's options open under its row, pointing up at it
            const raceGrid = (list: typeof filtered) => {
              const at = list.findIndex(r => r.slug === char.raceSlug)
              const rowEnd = at < 0 ? -1 : Math.min(at - (at % 2) + 1, list.length - 1)
              return (
                <div className="grid grid-cols-2 gap-2">
                  {list.flatMap((race, i) => i === rowEnd ? [raceCard(race), raceOptionsPanel(at % 2)] : [raceCard(race)])}
                </div>
              )
            }

            return (
              <div className="space-y-4">
                {categories.map(cat => {
                  const list = grouped.get(cat)!
                  if (list.length === 0) return null
                  return (
                    <div key={cat}>
                      <div className="flex items-baseline gap-2 mb-2">
                        <h3 className="font-bold text-parchment-700">{cat}</h3>
                        <span className="text-xs text-parchment-400">{categoryDesc[cat]}</span>
                      </div>
                      {raceGrid(list)}
                    </div>
                  )
                })}
                {(grouped.get('Other')!.length > 0) && (
                  <div>
                    <h3 className="font-bold text-parchment-700 mb-2">Other</h3>
                    {raceGrid(grouped.get('Other')!)}
                  </div>
                )}
              </div>
            )
          })()}

          {/* A search that hides the chosen race keeps its options in sight */}
          {raceOpts && !raceOpts.name.toLowerCase().includes(raceSearch.toLowerCase()) && (
            <div className="grid grid-cols-2 mt-4">{raceOptionsPanel(-1)}</div>
          )}
        </div>
      )}

      {/* ── Step 1: Class ── */}
      {step === 1 && (
        <div className="space-y-3">
          <input
            className="input"
            placeholder="Search classes…"
            value={classSearch}
            onChange={e => setClassSearch(e.target.value)}
            autoFocus
          />
          <div className="grid grid-cols-2 gap-2">
          {classes
            .filter(c => c.name.toLowerCase().includes(classSearch.toLowerCase()))
            .map(cls => {
              const opts = CLASS_OPTIONS[cls.slug]
              return (
                <button
                  key={cls.slug}
                  onClick={() => { selectClass(cls.slug); setShowDetails(classDetails) }} aria-pressed={currentClassSlug === cls.slug}
                  className={`w-full text-left card hover:border-parchment-400 transition-colors ${currentClassSlug === cls.slug ? 'border-parchment-600 bg-parchment-50' : ''}`}
                >
                  <div className="font-bold flex items-start justify-between gap-2">{cls.name}<Picked on={currentClassSlug === cls.slug} /></div>
                  <div className="text-sm text-parchment-500">
                    Hit Die: d{cls.hitDie} · {cls.saveProficiencies.map(s => ABILITY_LABELS[s] ?? s).join(', ')} saves
                    {cls.spellcastingAbility ? ` · Spellcasting (${ABILITY_LABELS[cls.spellcastingAbility]})` : ''}
                  </div>
                  {opts?.subclasses[0] && (
                    <div className="text-xs text-parchment-400 mt-1">
                      Subclass at L{opts.subclasses[0].level} · e.g. {opts.subclasses.slice(0,3).map(s => s.name).join(', ')}
                    </div>
                  )}
                </button>
              )
            })}
          </div>
          {classSearch && classes.filter(c => c.name.toLowerCase().includes(classSearch.toLowerCase())).length === 0 && (
            <p className="text-parchment-400 text-sm text-center py-4">No classes match "{classSearch}"</p>
          )}

          {/* Class sub-options */}
          {currentClassSlug && (
            <div ref={classDetails} className="space-y-4 mt-2 scroll-mt-4">

              {/* Class features preview */}
              {classOpts?.features?.filter(f => f.level === 1).length > 0 && (
                <div className="card border-parchment-400">
                  <h3 className="font-bold mb-2">Level 1 Features</h3>
                  {classOpts.features.filter(f => f.level === 1).map(f => (
                    <div key={f.name} className="mb-2">
                      <div className="text-sm font-medium">{f.name}</div>
                      <div className="text-xs text-parchment-500">{f.description}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Tool proficiencies from the class */}
              {(() => {
                const { fixed, choice } = classToolSplit(currentClass?.toolProficiencies ?? [])
                if (!fixed.length && !choice) return null
                return (
                  <div className="card border-parchment-400">
                    <h3 className="font-bold mb-2">Tool Proficiencies</h3>
                    {fixed.length > 0 && <p className="text-sm text-parchment-600 mb-2">You're proficient with: <strong>{fixed.join(', ')}</strong></p>}
                    {choice && (
                      <>
                        <p className="text-sm text-parchment-500 mb-2">{choice.label}: choose {choice.count} ({classToolPicks.length}/{choice.count})</p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {/* Never offer a tool the class already gives (an artificer's tinker's tools) */}
                          {choice.options.filter(tool => !fixed.some(f => f.toLowerCase() === tool.toLowerCase())).map(tool => {
                            const picked = classToolPicks.includes(tool)
                            const full = classToolPicks.length >= choice.count
                            return (
                              <button key={tool} type="button" disabled={!picked && full} aria-pressed={picked}
                                onClick={() => setClassToolPicks(prev => picked ? prev.filter(t => t !== tool) : [...prev, tool])}
                                className={`text-left text-sm px-2 py-1 rounded border transition-colors disabled:opacity-40 ${picked ? 'border-parchment-600 bg-parchment-100 font-medium' : 'border-parchment-200 hover:border-parchment-400'}`}
                              >{tool}</button>
                            )
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )
              })()}

              {/* Subclass chosen at level 1 (Divine Domain, Sorcerous Origin, Otherworldly Patron) */}
              {classOpts?.subclasses[0]?.level === 1 && (
                <div className="card border-parchment-400">
                  <h3 className="font-bold mb-3">Choose your {level1SubclassLabel(currentClassSlug)}</h3>
                  <div className="space-y-2">
                    {classOpts.subclasses.map(sc => (
                      <button
                        key={sc.slug}
                        onClick={() => { if (sc.slug !== subclass) setSubclassPicks({}); setSubclass(sc.slug) }} aria-pressed={subclass === sc.slug}
                        className={`w-full text-left p-3 rounded border transition-colors ${subclass === sc.slug ? 'border-parchment-600 bg-parchment-50' : 'border-parchment-200 hover:border-parchment-400'}`}
                      >
                        <div className="font-medium text-sm flex items-start justify-between gap-2">{sc.name}<Picked on={subclass === sc.slug} /></div>
                        {sc.description && <div className="text-xs text-parchment-500">{sc.description}</div>}
                      </button>
                    ))}
                  </div>
                  {/* What the chosen subclass asks for at 1st level */}
                  {subclass && (() => {
                    const owed = subclassChoicesOf({ featuresChosen: [], classes: [{ classSlug: currentClassSlug, level: 1, subclassSlug: subclass, hitDieRolls: [] }] })
                    if (!owed.length) return null
                    const none = new Set<string>()
                    return (
                      <div className="mt-3 space-y-2">
                        {owed.map(({ choice, count }) => (
                          <SubclassChoicePicker key={choice.key} choice={choice} count={count} picks={subclassPicks[choice.key] ?? []} spells={spells}
                            has={{ skills: new Set(char.skillProficiencies), tools: none, languages: none, weapons: none, spells: new Set(selectedCantrips) }}
                            onChange={next => setSubclassPicks(p => ({ ...p, [choice.key]: next }))} />
                        ))}
                      </div>
                    )
                  })()}
                </div>
              )}

              {/* Ranger level 1: Favored Enemy and Natural Explorer */}
              {currentClassSlug === 'ranger' && (
                <div className="card border-parchment-400">
                  <h3 className="font-bold mb-3">Favored Enemy &amp; Natural Explorer</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      {rangerOptional.includes('favored-foe') ? (
                        <p className="text-sm text-parchment-600"><strong>Favored Foe</strong> instead: mark a creature you hit for extra damage, PB times per long rest.</p>
                      ) : (
                        <>
                          <label className="label">Favored enemy</label>
                          <select className="input text-sm" value={favoredEnemy} onChange={e => setFavoredEnemy(e.target.value)}>
                            <option value="">— choose a creature type —</option>
                            {FAVORED_ENEMY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </>
                      )}
                    </div>
                    <div>
                      {rangerOptional.includes('deft-explorer') ? (
                        <p className="text-sm text-parchment-600"><strong>Deft Explorer</strong> instead: Canny gives expertise in one skill (picked on the sheet) and two more languages; Roving and Tireless come later.</p>
                      ) : (
                        <>
                          <label className="label">Favored terrain</label>
                          <select className="input text-sm" value={favoredTerrain} onChange={e => setFavoredTerrain(e.target.value)}>
                            <option value="">— choose a terrain —</option>
                            {FAVORED_TERRAINS.map(t => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 space-y-1">
                    <div className="text-xs font-semibold text-parchment-600">Tasha's optional features (with your DM's permission)</div>
                    {([['favored-foe', 'Favored Foe instead of Favored Enemy'], ['deft-explorer', 'Deft Explorer instead of Natural Explorer']] as const).map(([slug, label]) => (
                      <label key={slug} className="flex items-center gap-2 text-sm cursor-pointer">
                        <input type="checkbox" checked={rangerOptional.includes(slug)}
                          onChange={e => setRangerOptional(prev => e.target.checked ? [...prev, slug] : prev.filter(x => x !== slug))} />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Fighting Style — Fighters pick at level 1; Paladins and Rangers pick at level 2 (Level Up) */}
              {classOpts?.fightingStyles && STYLE_AT_LEVEL_1.has(currentClassSlug) && (
                <div className="card border-parchment-400">
                  <h3 className="font-bold mb-3">Choose a Fighting Style</h3>
                  <div className="space-y-2">
                    {classOpts.fightingStyles.map(style => (
                      <button
                        key={style.slug}
                        onClick={() => setFightingStyle(style.slug)} aria-pressed={fightingStyle === style.slug}
                        className={`w-full text-left p-3 rounded border transition-colors ${fightingStyle === style.slug ? 'border-parchment-600 bg-parchment-50' : 'border-parchment-200 hover:border-parchment-400'}`}
                      >
                        <div className="font-medium text-sm flex items-start justify-between gap-2">{style.name}<Picked on={fightingStyle === style.slug} /></div>
                        <div className="text-xs text-parchment-500">{style.description}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Cantrip selection */}
              {cantripMax > 0 && (
                <div className="card border-parchment-400">
                  <h3 className="font-bold mb-1">Choose {cantripMax} Cantrips</h3>
                  <p className="text-xs text-parchment-500 mb-3">{selectedCantrips.length}/{cantripMax} selected</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                    {classCantrips.map(s => (
                      <label
                        key={s.slug}
                        className={`flex items-center gap-2 p-2 rounded border cursor-pointer text-sm ${selectedCantrips.includes(s.slug) ? 'border-parchment-600 bg-parchment-50' : 'border-parchment-100 hover:border-parchment-300'} ${!selectedCantrips.includes(s.slug) && selectedCantrips.length >= cantripMax ? 'opacity-40 cursor-not-allowed' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedCantrips.includes(s.slug)}
                          onChange={() => toggleCantrip(s.slug, cantripMax)}
                          disabled={!selectedCantrips.includes(s.slug) && selectedCantrips.length >= cantripMax}
                        />
                        {s.name}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Known spells at L1 */}
              {l1SpellMax > 0 && (
                <div className="card border-parchment-400">
                  <h3 className="font-bold mb-1">
                    Choose {l1SpellMax} Level 1 Spell{l1SpellMax !== 1 ? 's' : ''}
                    {classOpts?.preparedCaster ? ' for your Spellbook' : ' Known'}
                  </h3>
                  {classOpts?.preparedCaster && (
                    <p className="text-xs text-parchment-400 mb-2">As a prepared caster you can swap prepared spells on a long rest. This picks your starting spellbook.</p>
                  )}
                  <p className="text-xs text-parchment-500 mb-3">{selectedL1Spells.length}/{l1SpellMax} selected</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                    {classL1Spells.map(s => (
                      <label
                        key={s.slug}
                        className={`flex items-center gap-2 p-2 rounded border cursor-pointer text-sm ${selectedL1Spells.includes(s.slug) ? 'border-parchment-600 bg-parchment-50' : 'border-parchment-100 hover:border-parchment-300'} ${!selectedL1Spells.includes(s.slug) && selectedL1Spells.length >= l1SpellMax ? 'opacity-40 cursor-not-allowed' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedL1Spells.includes(s.slug)}
                          onChange={() => toggleL1Spell(s.slug, l1SpellMax)}
                          disabled={!selectedL1Spells.includes(s.slug) && selectedL1Spells.length >= l1SpellMax}
                        />
                        {s.name}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Subclass preview */}
              {classOpts?.subclasses && classOpts.subclasses[0]?.level !== 1 && (
                <div className="card border-parchment-400">
                  <h3 className="font-bold mb-2">
                    Subclass at Level {classOpts.subclasses[0]?.level} — preview
                  </h3>
                  <div className="space-y-2">
                    {classOpts.subclasses.slice(0, 4).map(sc => (
                      <div key={sc.slug} className="text-sm">
                        <span className="font-medium">{sc.name}</span>
                        <span className="text-parchment-500"> — {sc.description}</span>
                      </div>
                    ))}
                    {classOpts.subclasses.length > 4 && (
                      <p className="text-xs text-parchment-400">+ {classOpts.subclasses.length - 4} more options when you reach that level.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Step 2: Background ── */}
      {step === 2 && (() => {
        const bgMatchFilter = (bg: typeof backgrounds[0]) => {
          const q = bgSearch.toLowerCase()
          if (!q) return true
          if (bg.name.toLowerCase().includes(q)) return true
          return bg.skillProficiencies.some(s => {
            const label = SKILL_LABELS[s as keyof typeof SKILL_LABELS] ?? s
            return s.toLowerCase().includes(q) || label.toLowerCase().includes(q)
          })
        }
        const BgCard = (bg: typeof backgrounds[0]) => (
          <button
            key={bg.slug}
            onClick={() => { selectBackground(bg.slug); setShowDetails(bgDetails) }} aria-pressed={char.backgroundSlug === bg.slug}
            className={`w-full text-left card hover:border-parchment-400 transition-colors ${char.backgroundSlug === bg.slug ? 'border-parchment-600 bg-parchment-50' : ''}`}
          >
            <div className="font-bold flex items-start justify-between gap-2">{bg.name}<Picked on={char.backgroundSlug === bg.slug} /></div>
            <div className="text-sm text-parchment-500">
              Skills: {[...bg.skillProficiencies.map(s => SKILL_LABELS[s as keyof typeof SKILL_LABELS] ?? s), ...(bg.skillChoices ? [`${bg.skillChoices.count === 1 ? 'one' : 'two'} of your choice`] : [])].join(', ')}
            </div>
            <div className="text-xs text-parchment-400 mt-1">{bg.feature.name}</div>
            {bg.grantsFeat && (
              <div className="text-xs text-violet-600 mt-1">Feat: {bg.grantsFeat.slugs.map(sl => feats.find(f => f.slug === sl)?.name ?? sl).join(' or ')}</div>
            )}
          </button>
        )

        // Tool choice picker shown after a background is selected
        const ToolChoicePicker = char.backgroundSlug && bgToolChoiceLabel ? (
          <div className="mt-4 p-3 rounded border border-amber-200 bg-amber-50">
            <div className="text-xs font-bold text-amber-800 uppercase tracking-wider mb-1">Tool Proficiency Choice</div>
            <p className="text-sm text-parchment-600 mb-2">{bgToolChoiceLabel}</p>
            <select
              className="input text-sm"
              value={bgToolChoice}
              onChange={e => setBgToolChoice(e.target.value)}
            >
              <option value="">— choose a tool —</option>
              {/* Not one the class already gives (PHB p.125: pick another) */}
              {bgToolOptions(bgToolChoiceLabel).filter(t => ![...classToolPicks, ...classToolSplit(currentClass?.toolProficiencies ?? []).fixed].some(k => k.toLowerCase() === t.toLowerCase())).map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        ) : null

        // Skills the background lets the player choose (the Investigator's two of three)
        const toggleBgSkill = (sk: string) => {
          const on = bgSkillPicks.includes(sk)
          if (!on && bgSkillPicks.length >= (bgEff?.skillChoices?.count ?? 0)) return
          setBgSkillPicks(on ? bgSkillPicks.filter(x => x !== sk) : [...bgSkillPicks, sk])
          update({ skillProficiencies: on ? char.skillProficiencies.filter(x => x !== sk) : [...new Set([...char.skillProficiencies, sk])] })
        }
        const BgSkillPicker = bgEff?.skillChoices ? (
          <div className="mt-4 p-3 rounded border border-amber-200 bg-amber-50">
            <div className="text-xs font-bold text-amber-800 uppercase tracking-wider mb-1">Skill Proficiency Choice</div>
            <p className="text-sm text-parchment-600 mb-2">Choose {bgEff.skillChoices.count} ({bgSkillPicks.length}/{bgEff.skillChoices.count} chosen).</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
              {bgEff.skillChoices.from.map(sk => {
                const has = bgSkillPicks.includes(sk)
                const taken = !has && (char.skillProficiencies.includes(sk) || bgSkillPicks.length >= bgEff.skillChoices!.count)
                return (
                  <button key={sk} type="button" disabled={taken} aria-pressed={has} onClick={() => toggleBgSkill(sk)}
                    className={`flex items-center justify-between gap-1.5 text-left px-2.5 py-1.5 rounded border text-sm transition-colors disabled:opacity-40 ${has ? 'border-parchment-600 bg-parchment-100 font-medium' : 'border-parchment-200 bg-parchment-50 hover:border-parchment-400'}`}>
                    {SKILL_LABELS[sk as keyof typeof SKILL_LABELS] ?? sk}
                    <Picked on={has} small />
                  </button>
                )
              })}
            </div>
          </div>
        ) : null

        // A background's variants (the criminal's Spy, the noble's Retainers): keep it or take one
        const BgVariantPicker = bgBase?.variants?.length ? (
          <div className="mt-4">
            <div className="text-xs font-bold text-parchment-700 uppercase tracking-wider mb-1">Variant</div>
            <p className="text-sm text-parchment-500 mb-2">Keep the {bgBase.name} background as it is, or take a variant.</p>
            <div className="grid sm:grid-cols-2 gap-2">
              {variantCard({
                key: '', name: `Standard ${bgBase.name}`, picked: !bgVariant, wide: false,
                onPick: () => selectBackground(bgBase.slug, ''),
                lines: [['You keep', [bgBase.feature.name], 'text-parchment-500']],
              })}
              {bgBase.variants.map(v => variantCard({
                key: v.slug, name: v.name, picked: bgVariant === v.slug, wide: false,
                onPick: () => selectBackground(bgBase.slug, v.slug),
                lines: [['You get', v.gains, 'text-green-700'], ['You give up', v.givesUp, 'text-red-700']],
              }))}
            </div>
          </div>
        ) : null

        // The feat the background gives: which one (when it offers several) and its option and spells
        const bgDef = bgBase
        const bgFeatDef = feats.find(f => f.slug === bgFeat)
        const BgFeatPicker = bgDef?.grantsFeat ? (
          <div className="mt-4 p-3 rounded border border-violet-200 bg-violet-50">
            <div className="text-xs font-bold text-violet-800 uppercase tracking-wider mb-1">Background Feat · {bgDef.feature.name}</div>
            {bgDef.grantsFeat.slugs.length > 1 ? (
              <>
                <p className="text-sm text-parchment-600 mb-2">Choose one of these feats.</p>
                <div className="grid sm:grid-cols-3 gap-1.5">
                  {bgDef.grantsFeat.slugs.map(sl => (
                    <button key={sl} type="button" aria-pressed={bgFeat === sl}
                      onClick={() => { setBgFeat(sl); setBgFeatChoice(bgDef.grantsFeat?.choice ?? ''); setBgFeatGrants({}) }}
                      className={`flex items-center justify-between gap-1.5 text-left px-2.5 py-1.5 rounded border text-sm transition-colors ${bgFeat === sl ? 'border-parchment-600 bg-parchment-100 font-medium' : 'border-parchment-200 bg-parchment-50 hover:border-parchment-400'}`}>
                      {feats.find(f => f.slug === sl)?.name ?? sl}
                      <Picked on={bgFeat === sl} small />
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-sm text-parchment-600">You gain the <strong>{bgFeatDef?.name ?? bgFeat}</strong> feat.</p>
            )}
            {bgFeatDef && <p className="text-xs text-parchment-500 mt-2 line-clamp-3">{cleanFeatDesc(bgFeatDef.description)}</p>}
            {bgFeatDef && (
              <FeatGrantsBlock feat={bgFeatDef} spells={spells} classChoice={bgFeatChoice} setClassChoice={setBgFeatChoice}
                picks={bgFeatGrants} setPicks={setBgFeatGrants} locked={!!bgDef.grantsFeat.choice} />
            )}
          </div>
        ) : null

        // Flat filtered list when searching
        if (bgSearch) {
          const filtered = backgrounds.filter(bgMatchFilter)
          return (
            <div className="space-y-3">
              <input className="input" placeholder="Search by name or skill (e.g. Stealth, Arcana)…" value={bgSearch} onChange={e => setBgSearch(e.target.value)} autoFocus />
              {filtered.length > 0
                ? <div className="grid grid-cols-2 gap-2">{filtered.map(bg => BgCard(bg))}</div>
                : <p className="text-parchment-400 text-sm text-center py-4">No backgrounds match "{bgSearch}"</p>}
              <div ref={bgDetails} className="scroll-mt-4">{BgVariantPicker}{BgSkillPicker}{ToolChoicePicker}{BgFeatPicker}</div>
            </div>
          )
        }

        // Grouped by source book when not searching
        const bookOrder: string[] = []
        const byBook = new Map<string, typeof backgrounds>()
        for (const bg of backgrounds) {
          const book = bg.book ?? 'Other'
          if (!byBook.has(book)) { byBook.set(book, []); bookOrder.push(book) }
          byBook.get(book)!.push(bg)
        }

        return (
          <div className="space-y-1">
            <input className="input mb-3" placeholder="Search by name or skill (e.g. Stealth, Arcana)…" value={bgSearch} onChange={e => setBgSearch(e.target.value)} autoFocus />
            {backgrounds.length === 0 && <p className="text-parchment-400">No background data. Run <code>npm run scrape</code> first.</p>}
            {bookOrder.map(book => {
              const bgs = byBook.get(book)!
              return (
                <div key={book}>
                  <div className="text-xs font-bold text-parchment-500 uppercase tracking-wider mt-5 mb-2 px-1 border-b border-parchment-200 pb-1">
                    {book}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {bgs.map(bg => BgCard(bg))}
                  </div>
                </div>
              )
            })}
            <div ref={bgDetails} className="scroll-mt-4">{BgVariantPicker}{BgSkillPicker}{ToolChoicePicker}{BgFeatPicker}</div>
          </div>
        )
      })()}

      {/* ── Step 3: Abilities ── */}
      {step === 3 && (
        <div>
          <div className="flex gap-2 mb-6">
            {(['standard', 'pointbuy', 'manual'] as const).map(m => (
              <button
                key={m}
                onClick={() => changeAbilityMethod(m)}
                className={`btn ${abilityMethod === m ? 'btn-primary' : 'btn-secondary'} text-sm`}
              >
                {m === 'standard' ? 'Standard Array' : m === 'pointbuy' ? 'Point Buy' : 'Manual'}
              </button>
            ))}
          </div>

          {abilityMethod === 'standard' && (
            <div>
              <p className="text-sm text-parchment-500 mb-4">Assign 15, 14, 13, 12, 10, 8 to each ability (before racial bonuses).</p>
              <div className="grid grid-cols-3 gap-3">
                {ABILITIES.map(ability => {
                  return (
                    <div key={ability}>
                      <label className="label">{ABILITY_LABELS[ability]}</label>
                      <select
                        className="input" aria-label={ABILITY_LABELS[ability]}
                        value={standardAssigned[ability] ?? ''}
                        onChange={e => {
                          const val = parseInt(e.target.value, 10)
                          const newAssigned = { ...standardAssigned }
                          if (Number.isNaN(val)) delete newAssigned[ability]
                          else newAssigned[ability] = val
                          setStandardAssigned(newAssigned)
                          setBaseScores(prev => ({ ...prev, [ability]: Number.isNaN(val) ? 10 : val }))
                        }}
                      >
                        <option value="">—</option>
                        {STANDARD_ARRAY.map(v => {
                          const takenByOther = Object.entries(standardAssigned).some(([k, tv]) => k !== ability && tv === v)
                          return !takenByOther ? <option key={v} value={v}>{v}</option> : null
                        })}
                      </select>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {abilityMethod === 'manual' && (
            <div>
              <p className="text-sm text-parchment-500 mb-4">Enter each score before racial bonuses (e.g. what you rolled).</p>
              <div className="grid grid-cols-3 gap-3">
                {ABILITIES.map(ability => (
                  <div key={ability}>
                    <label className="label">{ABILITY_LABELS[ability]}</label>
                    <input
                      type="number" min={1} max={30} className="input" aria-label={ABILITY_LABELS[ability]}
                      value={baseScores[ability]}
                      onChange={e => {
                        const val = Math.max(1, Math.min(30, parseInt(e.target.value, 10) || 10))
                        setBaseScores(prev => ({ ...prev, [ability]: val }))
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {abilityMethod === 'pointbuy' && (
            <PointBuyPanel scores={baseScores} onChange={setBaseScores} />
          )}

          {/* Final scores: base + racial bonuses — exactly what the character will have */}
          <div className="mt-6">
            <div className="label">Final scores (with racial bonuses)</div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {ABILITIES.map(ability => {
                const bonus = racialBonuses[ability] ?? 0
                const final = finalScores[ability]
                return (
                  <div key={ability} className="stat-box">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-parchment-500">{ability}</span>
                    <span className="text-xl font-bold text-parchment-900">{final}</span>
                    <span className="text-xs text-parchment-600">{abilityMod(final) >= 0 ? '+' : ''}{abilityMod(final)}</span>
                    <span className="text-[10px] text-parchment-400 mt-0.5">
                      {baseScores[ability]}{bonus ? ` ${bonus > 0 ? '+' : '−'} ${Math.abs(bonus)} race` : ''}{variantFeatPick === ability ? ' + 1 feat' : ''}
                    </span>
                  </div>
                )
              })}
            </div>
            {!char.raceSlug && <p className="text-xs text-parchment-400 mt-2">Pick a race to see its bonuses applied.</p>}
          </div>
        </div>
      )}

      {/* ── Step 4: Skills ── */}
      {step === 4 && (() => {
        // The background's skills include the ones picked on the Background step (the Investigator's)
        const bgSkills = new Set([...(bgEff?.skillProficiencies ?? []), ...bgSkillPicks])
        const raceGrants = new Set(raceOpts?.grantedSkills ?? [])
        const raceChoicesSet = new Set(raceSkillChoices)
        // A skill the race let the player pick that the background or race gives anyway (picked on
        // step 1 before the background): PHB p.125 lets them choose another instead
        const doubled = raceSkillChoices.filter(sk => bgSkills.has(sk) || raceGrants.has(sk))
        const raceSkillOptions = (raceSkillDef?.from ?? (raceToolChoice?.kind === 'skill-or-tool' ? [...SKILLS] : [])).filter(sk => !bgSkills.has(sk) && !raceGrants.has(sk) && !raceChoicesSet.has(sk) && !char.skillProficiencies.includes(sk))
        const locked = new Set([...bgSkills, ...raceGrants, ...raceChoicesSet])

        // Count only skills chosen by the player (not from bg/race)
        const chosenByPlayer = char.skillProficiencies.filter(s => !locked.has(s))
        const limit = currentClass?.numSkillChoices ?? 0
        const atLimit = chosenByPlayer.length >= limit

        return (
          <div>
            {currentClass && (
              <div className="mb-4 p-3 bg-parchment-50 border border-parchment-200 rounded text-sm space-y-1">
                <p>Choose <strong>{limit}</strong> skills from your {currentClass.name} list. ({chosenByPlayer.length}/{limit} chosen)</p>
                {bgSkills.size > 0 && <p className="text-parchment-500 flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-blue-400" aria-hidden />Background: {[...bgSkills].map(s => SKILL_LABELS[s as keyof typeof SKILL_LABELS] ?? s).join(', ')}</p>}
                {raceGrants.size > 0 && <p className="text-parchment-500 flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-green-500" aria-hidden />Race (auto): {[...raceGrants].map(s => SKILL_LABELS[s as keyof typeof SKILL_LABELS] ?? s).join(', ')}</p>}
                {raceChoicesSet.size > 0 && <p className="text-parchment-500 flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-green-500" aria-hidden />Race (chosen): {[...raceChoicesSet].map(s => SKILL_LABELS[s as keyof typeof SKILL_LABELS] ?? s).join(', ')}</p>}
              </div>
            )}
            {doubled.map(sk => (
              <div key={sk} className="mb-4 p-3 bg-amber-50 border border-amber-300 rounded text-sm">
                <label className="block mb-2">
                  Your background already gives <strong>{SKILL_LABELS[sk as keyof typeof SKILL_LABELS] ?? sk}</strong>, the skill you picked for your race. Choose another for your race instead:
                </label>
                <select className="input text-sm" value="" aria-label={`A skill for your race in place of ${SKILL_LABELS[sk as keyof typeof SKILL_LABELS] ?? sk}`}
                  onChange={e => e.target.value && setRaceSkillChoices(raceSkillChoices.map(x => x === sk ? e.target.value : x))}>
                  <option value="">— choose a skill —</option>
                  {raceSkillOptions.map(o => <option key={o} value={o}>{SKILL_LABELS[o as keyof typeof SKILL_LABELS] ?? o}</option>)}
                </select>
              </div>
            ))}
            {classOpts?.expertiseAt?.includes(1) && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-300 rounded text-sm">
                <strong>Expertise:</strong> As a {currentClass?.name}, you also gain Expertise in {classOpts.expertiseCount} proficient skills (double PB). Pick them on the sheet's Features tab after creation.
              </div>
            )}
            {/* Two columns on phones: three left "Investigation" and the BG / Race tags spilling out */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {SKILLS.map(skill => {
                const fromBg = bgSkills.has(skill)
                const fromRace = raceGrants.has(skill) || raceChoicesSet.has(skill)
                const isLocked = fromBg || fromRace
                const inClassList = !currentClass || currentClass.skillChoices.includes(skill)
                const checked = char.skillProficiencies.includes(skill) || isLocked
                const canToggleOn = inClassList && !isLocked && (!atLimit || checked)
                const source = fromBg ? 'BG' : fromRace ? 'Race' : ''
                return (
                  <label
                    key={skill}
                    className={`flex items-center gap-2 p-2 rounded border cursor-pointer text-sm
                      ${checked ? 'border-parchment-500 bg-parchment-50' : 'border-parchment-200'}
                      ${isLocked ? 'opacity-70' : ''}
                      ${!inClassList && !isLocked && !checked ? 'opacity-30' : ''}
                      ${inClassList && !isLocked && !checked && atLimit ? 'opacity-50' : ''}
                    `}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isLocked || (!canToggleOn && !checked)}
                      onChange={e => {
                        const s = new Set(char.skillProficiencies)
                        e.target.checked ? s.add(skill) : s.delete(skill)
                        update({ skillProficiencies: [...s] })
                      }}
                    />
                    <span>{SKILL_LABELS[skill]}</span>
                    {source && <span className="text-xs ml-auto">{source}</span>}
                  </label>
                )
              })}
            </div>
          </div>
        )
      })()}

      {/* ── Step 5: Starting Equipment ── */}
      {step === 5 && (() => {
        const classSlug = char.classes[0]?.classSlug ?? ''
        const gear = CLASS_STARTING_GEAR[classSlug]
        if (!gear) {
          return (
            <div>
              <p className="text-sm text-parchment-500 mb-4">Starting equipment will be applied automatically. You can add more items from the character sheet.</p>
              <p className="text-parchment-400 text-sm">No structured equipment data for this class.</p>
            </div>
          )
        }
        return (
          <div>
            <p className="text-sm text-parchment-500 mb-4">Review your starting gear. For each choice, select an option — all items will be added to your inventory.</p>

            {/* Fixed items */}
            {gear.fixed.length > 0 && (
              <div className="mb-4">
                <div className="text-xs font-semibold text-parchment-600 uppercase mb-2">You always receive:</div>
                <div className="space-y-1">
                  {gear.fixed.map((item, i) => (
                    <div key={i} className="flex items-center gap-2 p-2 rounded border border-green-100 bg-green-50 text-sm">
                      <span className="text-green-600 font-bold">✓</span>
                      <span>{item.quantity && item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name}</span>
                      {item.notes && <span className="text-parchment-400 text-xs">— {item.notes}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Choice groups */}
            {gear.choices.map((group, gi) => (
              <div key={gi} className="mb-4">
                <div className="text-xs font-semibold text-parchment-600 uppercase mb-2">{gear.choices.length > 1 ? `Choice ${gi + 1}` : 'Choice'}:</div>
                <div className="space-y-2">
                  {group.options.map(opt => (
                    <label
                      key={opt.label}
                      className={`flex items-start gap-3 p-3 rounded border cursor-pointer ${(gearChoices[gi] ?? 'a') === opt.label ? 'border-parchment-500 bg-parchment-50' : 'border-parchment-200 hover:border-parchment-400'}`}
                    >
                      <input
                        type="radio"
                        name={`gear-${gi}`}
                        checked={(gearChoices[gi] ?? 'a') === opt.label}
                        onChange={() => setGearChoices(prev => ({ ...prev, [gi]: opt.label }))}
                        className="mt-0.5 shrink-0"
                      />
                      {(() => {
                        const contents = opt.items.map(item =>
                          item.quantity && item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name
                        ).join(', ')
                        return (
                          <div>
                            <div className="font-medium text-sm">{opt.desc}</div>
                            {/* What's in it, unless that's just the name again ("Quarterstaff") */}
                            {contents.toLowerCase() !== opt.desc.toLowerCase() && (
                              <div className="text-xs text-parchment-400 mt-0.5">{contents}</div>
                            )}
                          </div>
                        )
                      })()}
                    </label>
                  ))}
                </div>
              </div>
            ))}

            {/* "(your choice)" items: which weapon or instrument */}
            {gearPickSlots().length > 0 && (
              <div className="mb-4 p-3 rounded border border-amber-200 bg-amber-50">
                <div className="text-xs font-bold text-amber-800 uppercase tracking-wider mb-2">Your Choice</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {gearPickSlots().map(slot => (
                    <label key={slot.key} className="block">
                      <span className="text-sm text-parchment-600">{slot.name.replace(' (your choice)', '')}</span>
                      <select
                        className="input text-sm"
                        value={gearPicks[slot.key] ?? ''}
                        onChange={e => setGearPicks(prev => ({ ...prev, [slot.key]: e.target.value }))}
                      >
                        <option value="">— choose —</option>
                        {gearPickOptions(slot.pick).map(o => <option key={o.name} value={o.name}>{o.name}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* What the background adds, so the whole starting kit is on one page */}
            {bgEff && (parseBgItems(bgEff.startingEquipment).length > 0 || bgEff.startingGold > 0) && (
              <div className="mb-4">
                <div className="text-xs font-semibold text-parchment-600 uppercase mb-2">From your background ({bgEff.name}):</div>
                <div className="space-y-1">
                  {parseBgItems(bgEff.startingEquipment).map(({ name, notes }) => (
                    <div key={name} className="flex items-center gap-2 p-2 rounded border border-green-100 bg-green-50 text-sm">
                      <span className="text-green-600 font-bold">✓</span>
                      <span>{/your choice/i.test(name) && bgToolChoice ? bgToolChoice : name}</span>
                      {notes && <span className="text-parchment-400 text-xs">— {notes}</span>}
                    </div>
                  ))}
                  {bgEff.startingGold > 0 && (
                    <div className="flex items-center gap-2 p-2 rounded border border-amber-200 bg-amber-50 text-sm">
                      <span className="text-amber-600 font-bold">✓</span>
                      <span>{bgEff.startingGold} gp in your purse</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )
      })()}

      {/* ── Step 6: Details ── */}
      {step === 6 && (
        <div className="space-y-4">
          <div>
            <label className="label">Character Name *</label>
            <input className="input" value={char.name === 'Unnamed Adventurer' ? '' : char.name} onChange={e => update({ name: e.target.value })} placeholder="Thalindra Moonwhisper" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-3">
              <label className="label">Alignment</label>
              <div className="grid grid-cols-3 gap-1">
                {['Lawful Good','Neutral Good','Chaotic Good','Lawful Neutral','True Neutral','Chaotic Neutral','Lawful Evil','Neutral Evil','Chaotic Evil'].map(a => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => update({ alignment: char.alignment === a ? '' : a })} aria-pressed={char.alignment === a}
                    className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded border text-sm transition-colors ${char.alignment === a ? 'border-parchment-600 bg-parchment-50 font-medium' : 'border-parchment-200 hover:border-parchment-400'}`}
                  >
                    {a}
                    <Picked on={char.alignment === a} small />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label">Age</label>
              <input className="input" value={char.age} onChange={e => update({ age: e.target.value })} placeholder="25" />
            </div>
            <div>
              <label className="label">Height</label>
              <input className="input" value={char.height} onChange={e => update({ height: e.target.value })} placeholder='5&apos;8"' />
            </div>
            <div>
              <label className="label">Weight</label>
              <input className="input" value={char.weight} onChange={e => update({ weight: e.target.value })} placeholder="140 lbs" />
            </div>
          </div>

          {/* Languages */}
          <div>
            <label className="label">Languages</label>
            {(() => {
              const bgLangCount = bgEff?.languages ?? 0
              const langRace = raceOpts
              const raceLangCount = splitRaceLanguages(langRace?.grantedLanguages).choices
                + (langRace?.subraces?.find(sr => sr.slug === char.subraceSlug)?.extraLanguages ?? 0)
              const total = raceLangCount + bgLangCount
              if (total === 0) return null
              const sources = [
                raceLangCount ? `${raceLangCount} from your race` : '',
                bgLangCount ? `${bgLangCount} from your background` : '',
              ].filter(Boolean).join(' and ')
              return (
                <p className="text-xs text-parchment-500 mb-2 p-2 bg-parchment-50 rounded border border-parchment-200">
                  Pick {total} language{total > 1 ? 's' : ''} of your choice below ({sources}).
                </p>
              )
            })()}

            {/* Currently known */}
            {char.languages.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-3">
                {char.languages.map(lang => (
                  <span key={lang} className="inline-flex items-center gap-1 text-xs bg-parchment-200 text-parchment-800 border border-parchment-300 rounded-full px-2.5 py-1 font-medium">
                    {lang}
                    <button type="button" onClick={() => update({ languages: char.languages.filter(l => l !== lang) })}
                      className="text-parchment-400 hover:text-red-500 leading-none transition-colors">×</button>
                  </span>
                ))}
              </div>
            )}

            {/* Standard languages */}
            <div className="text-[10px] font-bold text-parchment-400 uppercase tracking-widest mb-1.5">Standard</div>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {LANGUAGES_STANDARD.map(lang => {
                const has = char.languages.includes(lang)
                return (
                  <button key={lang} type="button"
                    onClick={() => update({ languages: has ? char.languages.filter(l => l !== lang) : [...char.languages, lang] })}
                    className={`text-xs rounded-full px-2.5 py-1 border transition-colors ${has ? 'bg-parchment-700 text-white border-parchment-700' : 'border-parchment-200 text-parchment-500 hover:border-parchment-500 hover:text-parchment-800'}`}
                  >{lang}</button>
                )
              })}
            </div>

            {/* Exotic languages */}
            <div className="text-[10px] font-bold text-parchment-400 uppercase tracking-widest mb-1.5">Exotic</div>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {LANGUAGES_EXOTIC.map(lang => {
                const has = char.languages.includes(lang)
                return (
                  <button key={lang} type="button"
                    onClick={() => update({ languages: has ? char.languages.filter(l => l !== lang) : [...char.languages, lang] })}
                    className={`text-xs rounded-full px-2.5 py-1 border transition-colors ${has ? 'bg-indigo-600 text-white border-indigo-600' : 'border-parchment-200 text-parchment-500 hover:border-indigo-400 hover:text-indigo-700'}`}
                  >{lang}</button>
                )
              })}
            </div>

            {/* Custom language */}
            <input className="input text-sm" placeholder="Add custom language (press Enter)…"
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  const val = (e.target as HTMLInputElement).value.trim()
                  if (val && !char.languages.includes(val)) {
                    update({ languages: [...char.languages, val] })
                    ;(e.target as HTMLInputElement).value = ''
                  }
                }
              }}
            />
          </div>
          <div>
            <label className="label">Backstory</label>
            <textarea className="input min-h-[100px]" value={char.backstory} onChange={e => update({ backstory: e.target.value })} placeholder="Born in a small fishing village..." />
          </div>
        </div>
      )}

      {/* ── Step 7: Review ── */}
      {step === 7 && (
        <div className="space-y-4">
          <div className="card">
            <div className="text-xl font-bold">{char.name || 'Unnamed'}</div>
            <div className="text-sm text-parchment-500 mt-1">
              {humanVariant ? 'Variant ' : ''}{raceBase?.name ?? '—'}
              {selectedSubrace ? ` (${raceOpts?.subraces?.find(s => s.slug === selectedSubrace)?.name})` : ''}
              {variantOptions.filter(o => o.slug !== 'variant').map(o => ` · ${o.name}`).join('')}
              {char.raceSlug === 'dragonborn' && dragonAncestry ? ` · ${DRACONIC_ANCESTRIES.find(a => a.slug === dragonAncestry)?.name} Dragon` : ''}
              {raceSize ? ` · ${raceSize}` : ''}
              {' · '}Level 1 {classes.find(c => c.slug === currentClassSlug)?.name ?? '—'}
              {subclass ? ` (${classOpts?.subclasses.find(sc => sc.slug === subclass)?.name})` : ''}
              {' · '}{bgEff?.name ?? '—'}{bgVariant ? ` (${bgBase?.variants?.find(v => v.slug === bgVariant)?.name})` : ''}
              {char.alignment ? ` · ${char.alignment}` : ''}
            </div>
          </div>
          {(() => {
            // Hit points and tools as the character will start: the class's hit die at its maximum
            // (as finish() sets it), CON, and per-level extras (Hill Dwarf, Draconic Resilience, Tough)
            const cls = classes.find(c => c.slug === currentClassSlug)
            if (!cls) return null
            const hp = hpMax({ ...char, abilityScores: finalScores, classes: [{ ...char.classes[0], hitDieRolls: [cls.hitDie] }] }, content)
              + sumFeatBonuses([variantFeat, bgFeat].filter(Boolean), feats).hpBonusPerLevel
            const raceSub = raceOpts?.subraces?.find(x => x.slug === selectedSubrace)
            const tools = [...new Map([
              ...char.toolProficiencies, ...classToolSplit(currentClass?.toolProficiencies ?? []).fixed, ...classToolPicks,
              ...(bgToolChoice ? [bgToolChoice] : []), ...(raceToolChoice ? raceToolPicks : []),
              ...(raceOpts?.grantedTools ?? []), ...(raceSub?.grantedTools ?? []),
            ]
              .filter(t => !/one |of your choice/i.test(t)).map(t => [t.toLowerCase(), t])).values()]
            return (
              <div className="card">
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                  <div><span className="text-parchment-500">Hit points: </span><strong className="tabular-nums">{hp}</strong> <span className="text-parchment-500">(d{cls.hitDie})</span></div>
                  {tools.length > 0 && <div><span className="text-parchment-500">Tools: </span>{tools.join(', ')}</div>}
                </div>
              </div>
            )
          })()}
          <div className="card">
            <h3 className="section-header">Ability Scores</h3>
            <div className="grid grid-cols-6 gap-2 text-center">
              {ABILITIES.map(a => (
                <div key={a} className="stat-box">
                  <div className="text-xs uppercase text-parchment-500">{a}</div>
                  <div className="text-xl font-bold">{char.abilityScores[a]}</div>
                  <div className="text-sm text-parchment-600">{abilityMod(char.abilityScores[a]) >= 0 ? '+' : ''}{abilityMod(char.abilityScores[a])}</div>
                </div>
              ))}
            </div>
          </div>
          {(selectedCantrips.length > 0 || raceCantrip) && (
            <div className="card">
              <h3 className="section-header">Cantrips</h3>
              <div className="text-sm text-parchment-600">{[
                ...selectedCantrips.map(slug => spells.find(s => s.slug === slug)?.name ?? slug),
                ...(raceCantrip ? [`${spells.find(s => s.slug === raceCantrip)?.name ?? raceCantrip} (${raceCantripSource})`] : []),
              ].join(', ')}</div>
            </div>
          )}
          {selectedL1Spells.length > 0 && (
            <div className="card">
              <h3 className="section-header">Level 1 Spells</h3>
              <div className="text-sm text-parchment-600">{selectedL1Spells.map(slug => spells.find(s => s.slug === slug)?.name ?? slug).join(', ')}</div>
            </div>
          )}
          {fightingStyle && (
            <div className="card">
              <h3 className="section-header">Fighting Style</h3>
              <div className="text-sm text-parchment-600">{classOpts?.fightingStyles?.find(f => f.slug === fightingStyle)?.name}</div>
            </div>
          )}
          {(variantFeat || bgFeat) && (
            <div className="card">
              <h3 className="section-header">Feat{variantFeat && bgFeat ? 's' : ''}</h3>
              {variantFeat && <div className="text-sm text-parchment-600">{feats.find(f => f.slug === variantFeat)?.name}</div>}
              {bgFeat && <div className="text-sm text-parchment-600">{feats.find(f => f.slug === bgFeat)?.name} <span className="text-parchment-400">(background)</span></div>}
            </div>
          )}
          <div className="card">
            <h3 className="section-header">Skills</h3>
            <div className="text-sm text-parchment-600">
              {char.skillProficiencies.length > 0
                ? char.skillProficiencies.map(s => SKILL_LABELS[s as keyof typeof SKILL_LABELS] ?? s).join(', ')
                : 'None'}
            </div>
          </div>
          <div className="card">
            <h3 className="section-header">Languages</h3>
            <div className="flex flex-wrap gap-1.5">
              {char.languages.length > 0
                ? char.languages.map(l => (
                    <span key={l} className="text-xs bg-parchment-100 text-parchment-700 border border-parchment-200 rounded-full px-2.5 py-0.5">{l}</span>
                  ))
                : <span className="text-sm text-parchment-400">None selected</span>}
            </div>
          </div>
        </div>
      )}

      {/* Pinned to the bottom of the window, so a long step (the race list) never hides Next */}
      <div className="mt-8 sticky bottom-0 z-20 -mx-2 px-2 py-3 bg-parchment-100 border-t border-parchment-200">
        <div className="flex justify-between">
          <button className="btn-secondary" onClick={back} disabled={step === 0}>Back</button>
          {step < STEPS.length - 1 ? (
            <button className="btn-primary" onClick={next}>Next</button>
          ) : (
            <button className="btn-primary" onClick={finish}>Create Character</button>
          )}
        </div>
        {errors.length > 0 && (
          <div className="mt-3 p-3 bg-red-50 border border-red-300 rounded text-red-700 text-sm space-y-0.5">
            {errors.map(e => <div key={e}>⚠ {e}</div>)}
          </div>
        )}
      </div>
    </div>
  )
}

function PointBuyPanel({ scores, onChange }: { scores: AbilityScores; onChange: (s: AbilityScores) => void }) {
  const COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 }
  const budget = 27
  const total = ABILITIES.reduce((s, a) => s + (COST[scores[a]] ?? 0), 0)
  function set(ability: string, value: number) { onChange({ ...scores, [ability]: value } as AbilityScores) }
  return (
    <div>
      <div className="flex justify-between mb-4">
        <p className="text-sm text-parchment-500">Scores 8–15 before racial bonuses. 27 points total.</p>
        <span className={`font-bold text-sm ${total > budget ? 'text-red-600' : 'text-parchment-700'}`}>{total}/{budget} pts</span>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {ABILITIES.map(ability => (
          <div key={ability}>
            <label className="label">{ABILITY_LABELS[ability]}</label>
            <div className="flex items-center gap-2">
              <button className="btn-secondary px-2 py-1" aria-label={`Lower ${ABILITY_LABELS[ability]}`} onClick={() => set(ability, Math.max(8, scores[ability] - 1))}>−</button>
              <span className="w-8 text-center font-bold">{scores[ability]}</span>
              <button className="btn-secondary px-2 py-1" aria-label={`Raise ${ABILITY_LABELS[ability]}`} onClick={() => {
                const next = Math.min(15, scores[ability] + 1)
                if (total - (COST[scores[ability]] ?? 0) + (COST[next] ?? 9) <= budget) set(ability, next)
              }}>+</button>
              <span className="text-xs text-parchment-400">{abilityMod(scores[ability]) >= 0 ? '+' : ''}{abilityMod(scores[ability])}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
