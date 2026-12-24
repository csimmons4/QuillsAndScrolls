import { useEffect, useState, useCallback, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { Character, ABILITIES, SKILL_ABILITY, type Ability, type Skill, type Summon } from '../../character/model'
import type { Beast } from '../../data/wildShapeBeasts'
import { ApiError, SaveConflict, importSnapshot, listCharactersFromDisk, problemSentence, saveCharacterToDisk } from '../../storage/charApi'
import { forgetUnsaved, keepUnsaved, readUnsaved, savedUpTo } from '../../storage/unsaved'
import { migrate } from '../../storage/localStore'
import { useContent } from '../../content/ContentProvider'
import { attunementSlots, profBonus, saveMod, skillMod, hpMax, totalLevel, passivePerception, spellAttackBonus, spellSaveDC, abilityModFor, formatMod, deriveClassResources, featureKey, resourceMatchesFeature, hasBardJackOfAllTrades, monkSpeedBonus, sneakAttackDice, paladinAuraBonus, initiativeBonus, spellcastingAbilityFor, type ClassResource } from '../../character/derive'
import { touchUpdated } from '../../character/create'
import { CLASS_OPTIONS, LAND_CIRCLE_SPELLS, OPTIONAL_CLASS_FEATURES, isMulticlassSpellcaster, multiclassSpellSlotsMax, optionalFeaturesTaken } from '../../data/classData'
import { featChoicesOf, featPicksOf, featResources, featSpellAbility, featWithChoice, sumFeatBonuses } from '../../character/featBonuses'
import { featSlugsOf, itemBonusesOf, effectiveCharOf, skillCharOf } from '../../character/vitals'
import { grantedProficiencies, withFeatProficiencies } from '../../character/featProficiencies'
import { subclassChoiceEffects } from '../../data/subclassChoices'
import { classDefenses, elementalAffinityType } from '../../character/classDefenses'
import { CLASS_FORMS, classFormsOf, formCost, type ClassForms } from '../../character/classForms'
import { characterRace, chosenRaceVariants, fizbanBreath, raceResources, raceSpellAbility, raceVariantPicks } from '../../character/race'
import type { Coin } from '../../character/currency'
import { useRecentCharacter } from '../../storage/recentCharacter'
import { useConfirm } from '../../components/ConfirmDialog'
import { featArmorKinds } from '../../character/proficiencies'
import { runningPotions, sumPotionEffects } from '../../character/potionEffects'
import { withBookCharges } from '../../character/itemCharges'
import { addItemDefenses, itemIsActive, withItemWeapons } from '../../character/itemBonuses'
import { DAMAGE_TYPES, INCAPACITATING, conditionEffects, damageAfterDefenses, noMark, type DamageType, type RollMark } from '../../character/conditionEffects'
import type { ArmorStats } from '../../content/loaders'
import { ABILITY_LABELS, Tab, artificerLevelOf, computeFullAC, weaponAbility, deriveResistances, deriveSkillSources, missingProficiencies, resolveArmor, resolveWeapon, magicBonus, isWeaponProficient, weaponUseOf, weaponExtraDamage, weaponMagicOf, fightingStyles, offHandWeapon, weaponAttackBonus, weaponDamageMod, isMonkWeapon } from './helpers'
import { DRACONIC_ANCESTRIES } from '../../data/raceData'
import { NumberInput } from '../../components/NumberInput'
import { forgeBlessedIndex, monkWeaponDamage } from './helpers'
import { featureAttackRows, sneakAttackOn, type BeastForm } from './featureAttacks'

/** Everything the character sheet works from: its state, what follows from the character (AC,
 *  resources, spells…) and the actions that change it. The tabs read it through `useSheet()`. */
export function useSheetModel() {
  const { id } = useParams<{ id: string }>()
  const content = useContent()
  const [char, setChar] = useState<Character | null>(null)
  const [loadError, setLoadError] = useState('')
  const [tab, setTab] = useState<Tab>('stats')
  const [spellFilter, setSpellFilter] = useState('')
  const [itemFilter, setItemFilter] = useState('')
  const [addItemSlug, setAddItemSlug] = useState('')
  const [addSpellSlug, setAddSpellSlug] = useState('')
  const [addWeaponSlug, setAddWeaponSlug] = useState('')
  const [addArmorSlug, setAddArmorSlug] = useState('')
  const [addPanel, setAddPanel] = useState<string | null>(null)
  const [addPanelSearch, setAddPanelSearch] = useState('')
  const [ritualSearch, setRitualSearch] = useState('')
  const [spellBrowserSearch, setSpellBrowserSearch] = useState('')
  const [spellBrowserLevel, setSpellBrowserLevel] = useState<number | null>(null)
  const [browserSelectedSpell, setBrowserSelectedSpell] = useState<string | null>(null)
  const [showSpellLibrary, setShowSpellLibrary] = useState(false)
  // Brief highlight of the slot level a spell was just cast at (slug + slot level).
  const [castHighlight, setCastHighlight] = useState<{ slug: string; level: number } | null>(null)
  // The spell open in the Spells tab's side panel ('entry:<slug>' or 'free:<key>')
  const [selectedSpellKey, setSelectedSpellKey] = useState<string | null>(null)
  const [expandedInventoryItem, setExpandedInventoryItem] = useState<number | null>(null)
  const [inventorySearch, setInventorySearch] = useState('')
  const [saveFlash, setSaveFlash] = useState<'idle' | 'saved'>('idle')
  // A save that didn't reach the server (the app was closed, say): the sheet says so and keeps trying.
  // `answered`: the app is running but couldn't write the file (`why` says why: a full disk…)
  const [saveFailed, setSaveFailed] = useState<false | { answered: boolean; why: string }>(false)
  // The saved version this sheet's changes are made to (its `updatedAt`): each save sends it, and the
  // app refuses one whose file has changed since, on another device or in another tab
  const baseRef = useRef<string | undefined>(undefined)
  // That happened: the version saved now, for the player to choose between it and this sheet's
  const [conflict, setConflict] = useState<Character | null>(null)
  // Changes that hadn't been saved, found when the sheet opened: carried on from, or put in History
  const [recovered, setRecovered] = useState<'restored' | 'history' | null>(null)
  const persist = useCallback((c: Character, opts?: { keepalive?: boolean }) =>
    saveCharacterToDisk(c, { ...opts, base: () => baseRef.current }).then(
      () => { baseRef.current = c.updatedAt; savedUpTo(c.id, c.updatedAt); setSaveFailed(false); return true },
      err => {
        // Kept in this browser until a save gets through, so leaving the page doesn't lose them
        keepUnsaved(c, baseRef.current)
        if (err instanceof SaveConflict) { setConflict(err.current); setSaveFailed(false) }   // the app is answering
        else setSaveFailed({ answered: err instanceof ApiError, why: problemSentence(err) })
        return false
      }), [])
  const [journeyOpen, setJourneyOpen] = useState(true)
  // Feature descriptions show one line until clicked; "Show all text" flips the default for every card
  const [openFeatures, setOpenFeatures] = useState<Set<string>>(new Set())
  const [allFeaturesOpen, setAllFeaturesOpen] = useState(false)
  const [damageInput, setDamageInput] = useState('')
  // The Damage box's damage type ('' = taken as typed) and whether the attack was magical (for a
  // resistance to nonmagical attacks only)
  const [damageType, setDamageType] = useState<DamageType | ''>('')
  const [damageMagical, setDamageMagical] = useState(false)
  const [damageFromSpell, setDamageFromSpell] = useState(false)
  // A hit that would drop you to 0 with Relentless Endurance left: asks whether to use it
  const [enduranceOffer, setEnduranceOffer] = useState<{ amount: number; label: string } | null>(null)
  const [txAmount, setTxAmount] = useState('')
  const [txCoin, setTxCoin] = useState<Coin>('gp')
  const [txNote, setTxNote] = useState('')
  // "+25 gp" / "−30 sp" labels floating up from the purse balance
  const [purseFloats, setPurseFloats] = useState<{ id: number; text: string; kind: 'gain' | 'spend' }[]>([])
  // Purse ledger open/closed — remembered in this browser (localStorage, a UI convenience)
  const [ledgerOpen, setLedgerOpenState] = useState(() => {
    try { return localStorage.getItem('qs:ledgerOpen') !== 'false' } catch { return true }
  })
  const setLedgerOpen = (open: boolean) => {
    setLedgerOpenState(open)
    try { localStorage.setItem('qs:ledgerOpen', String(open)) } catch { /* storage unavailable */ }
  }
  // Marks where the tab bar sits before it pins to the top of the window
  const tabsAnchor = useRef<HTMLDivElement>(null)
  const [healInput, setHealInput] = useState('')
  const [shortRestOpen, setShortRestOpen] = useState(false)
  const [shortRestDice, setShortRestDice] = useState<Record<string, number>>({})
  const [shortRestRolls, setShortRestRolls] = useState<Record<string, string>>({})
  // Short rest extras: slots picked for Arcane / Natural Recovery (level → count), a Song of Rest roll
  const [recoverSlots, setRecoverSlots] = useState<Record<string, number>>({})
  const [songOfRestRoll, setSongOfRestRoll] = useState('')
  const [longRestOpen, setLongRestOpen] = useState(false)
  // Long rest: what the player rolled for each item regaining a rolled amount of charges (by item index)
  const [longRestChargeRolls, setLongRestChargeRolls] = useState<Record<number, number>>({})
  const { askConfirm, confirmDialog } = useConfirm()
  // All Proficiencies card: edit mode and the "Other…" boxes
  const [profEditing, setProfEditing] = useState(false)
  const [newToolText, setNewToolText] = useState('')
  const [newLangText, setNewLangText] = useState('')
  // Resistant Armor: the damage type picked before choosing the item to infuse
  const [infuseResistType, setInfuseResistType] = useState('fire')
  // Resource pips that just changed (pips from..to-1 of one resource) play the spend/restore animation
  const [pipFx, setPipFx] = useState<{ key: string; from: number; to: number; kind: 'spend' | 'restore' } | null>(null)
  // Concentration save owed after taking damage; the player rolls and reports the result
  const [concCheck, setConcCheck] = useState<{ spellName: string; dc: number; damage: number } | null>(null)
  const [activeSummonId, setActiveSummonId] = useState<string | null>(null)
  const [newSummonForm, setNewSummonForm] = useState<{ name: string; hp: string; ac: string } | null>(null)
  const [addFeatOpen, setAddFeatOpen] = useState(false)
  const [addFeatSearch, setAddFeatSearch] = useState('')
  const [spellTabClass, setSpellTabClass] = useState<string | null>(null)  // multiclass casters: class shown on Spells tab
  const [addFeatPending, setAddFeatPending] = useState<string | null>(null)  // half-feat awaiting its +1 pick
  const [addFeatAbility, setAddFeatAbility] = useState('')
  const [addFeatApplyAsi, setAddFeatApplyAsi] = useState(true)
  // Spells a feat lets you choose (Fey Touched, Magic Initiate, …)
  const [addFeatClass, setAddFeatClass] = useState('')
  // A feat owed by the background is added under `feat-background`, its option possibly fixed (a college)
  const [addFeatKey, setAddFeatKey] = useState<string | null>(null)
  const [addFeatLocked, setAddFeatLocked] = useState(false)
  const [addFeatGrants, setAddFeatGrants] = useState<Record<string, string[]>>({})
  const [newResourceName, setNewResourceName] = useState('')
  const [newResourceMax, setNewResourceMax] = useState('')
  const [newResourceRecharge, setNewResourceRecharge] = useState<'short' | 'long'>('long')
  const [addResourceOpen, setAddResourceOpen] = useState(false)
  // Healing potion being drunk (inventory index) + the HP the player rolled for it
  const [drinkingIdx, setDrinkingIdx] = useState<number | null>(null)
  const [drinkRoll, setDrinkRoll] = useState('')
  const [drinkChoice, setDrinkChoice] = useState('')         // Resistance damage type / weapon to coat
  const [drinkFailedSave, setDrinkFailedSave] = useState(false)  // Potion of Poison
  const saveFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const charRef = useRef<Character | null>(null)

  useEffect(() => {
    if (!id) return
    listCharactersFromDisk()
      .then(({ characters: chars }) => {
        let found = chars.find(c => c.id === id)
        if (!found) { setLoadError('Character not found — it may have been deleted.'); return }
        baseRef.current = found.updatedAt
        let changed = false
        // Changes this browser kept because they couldn't be saved (the app had stopped, or the page
        // closed first). If the saved version is still the one they were made to, carry on from them;
        // if it has changed since (another device), they go into History rather than over it.
        const kept = readUnsaved(found.id)
        if (kept) {
          let mine: Character | null = null
          try { mine = migrate(kept.character) } catch { /* not a character any more */ }
          if (!mine || mine.updatedAt === found.updatedAt) forgetUnsaved(found.id)   // the save got through after all
          else if (kept.base === found.updatedAt) { found = mine; changed = true; setRecovered('restored') }
          else {
            const lost = mine
            importSnapshot(found.id, lost.updatedAt.replace(/[:.]/g, '-'), { label: 'Unsaved changes made on this device', savedAt: lost.updatedAt, character: lost })
              .then(() => { forgetUnsaved(lost.id); setRecovered('history') }, () => {})
          }
        }
        // Characters made before skill/score/save tracking existed: their current values become the baseline
        if (!found.skillBaseline || !found.abilityBaseline || !found.saveBaseline) {
          found = {
            ...found,
            skillBaseline: found.skillBaseline ?? { proficiencies: [...found.skillProficiencies], expertise: [...found.skillExpertise] },
            abilityBaseline: found.abilityBaseline ?? { ...found.abilityScores },
            saveBaseline: found.saveBaseline ?? [...found.saveProficiencies],
          }
          changed = true
        }
        setChar(found)
        charRef.current = found
        if (changed) persist(found)
      })
      .catch(err => setLoadError(`Couldn’t open the character. ${problemSentence(err)}`))
  }, [id])

  const diskSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const save = useCallback((next: Character) => {
    let updated = touchUpdated(next)
    // Auto-reset death saves when healed from 0
    const prevHp = charRef.current?.hp.current ?? 0
    if (prevHp <= 0 && updated.hp.current > 0) {
      updated = { ...updated, deathSaves: { successes: 0, failures: 0 } }
    }
    // Auto-drop concentration when knocked to 0 HP (RAW)
    if (updated.hp.current === 0 && updated.concentratingOn) {
      updated = { ...updated, concentratingOn: undefined }
    }
    setChar(updated)
    charRef.current = updated
    if (diskSaveTimer.current) clearTimeout(diskSaveTimer.current)
    diskSaveTimer.current = setTimeout(() => {
      diskSaveTimer.current = null  // nothing waiting to be saved
      persist(updated)
    }, 800)
  }, [persist])

  // While saving fails, try again every few seconds: restarting the app brings the changes in
  useEffect(() => {
    if (!saveFailed) return
    const timer = setInterval(() => { if (charRef.current && !diskSaveTimer.current) persist(charRef.current) }, 5000)
    return () => clearInterval(timer)
  }, [saveFailed, persist])
  const retrySave = () => { if (charRef.current) persist(charRef.current) }

  /** Saving found the character changed elsewhere since this sheet's version: keep this sheet's
   *  changes or take the saved version. Whichever isn't kept goes into History, so neither is lost. */
  const resolveConflict = async (keep: 'mine' | 'theirs') => {
    const theirs = conflict, mine = charRef.current
    if (!theirs || !mine) return
    if (diskSaveTimer.current) { clearTimeout(diskSaveTimer.current); diskSaveTimer.current = null }
    const now = new Date().toISOString()
    const replaced = keep === 'mine'
      ? { label: 'Changes from another device (replaced)', character: theirs }
      : { label: 'Changes made here (replaced)', character: mine }
    await importSnapshot(mine.id, now.replace(/[:.]/g, '-'), { ...replaced, savedAt: now }).catch(() => {})
    setConflict(null)
    baseRef.current = theirs.updatedAt
    if (keep === 'mine') {
      const next = touchUpdated(mine)
      setChar(next)
      charRef.current = next
      persist(next)
    } else {
      setChar(theirs)
      charRef.current = theirs
      forgetUnsaved(mine.id)
    }
  }

  // Escape closes the rest and Add Feat windows, like their Cancel buttons (a confirmation on top
  // takes the Escape itself)
  useEffect(() => {
    if (!shortRestOpen && !longRestOpen && !addFeatOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('[role="alertdialog"]')) return
      setShortRestOpen(false); setShortRestDice({}); setShortRestRolls({}); setRecoverSlots({}); setSongOfRestRoll('')
      setLongRestOpen(false)
      setAddFeatOpen(false); setAddFeatPending(null); setAddFeatAbility(''); setAddFeatKey(null); setAddFeatLocked(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [shortRestOpen, longRestOpen, addFeatOpen])

  // Leaving or closing the tab during the 800 ms wait: save at once, so the last change isn't lost.
  // The same when the sheet closes for another page (Level Up, the Vault…): that page loads the
  // character straight away, and a save landing after it would be undone by the page's own save.
  useEffect(() => {
    const flush = (closing: boolean) => {
      if (!diskSaveTimer.current || !charRef.current) return
      clearTimeout(diskSaveTimer.current)
      diskSaveTimer.current = null
      // A closing page may be gone before the save is: the changes wait in this browser until it lands
      if (closing) keepUnsaved(charRef.current, baseRef.current)
      persist(charRef.current, { keepalive: closing })
    }
    const onPageHide = () => flush(true)
    const onHide = () => { if (document.visibilityState === 'hidden') flush(true) }
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onHide)
      flush(false)
    }
  }, [])

  // Another tab (or an outside edit) may have saved this character since this tab loaded it. When the
  // tab comes back into view, pick up the newer copy rather than later saving the stale one over it.
  useEffect(() => {
    if (!id) return
    const refresh = () => {
      if (document.visibilityState !== 'visible' || diskSaveTimer.current) return  // own edits still unsaved
      listCharactersFromDisk()
        .then(({ characters }) => {
          const disk = characters.find(c => c.id === id)
          // Saved since this sheet's version, and this sheet has no changes of its own waiting
          if (disk && charRef.current && !diskSaveTimer.current && !readUnsaved(id) && disk.updatedAt !== baseRef.current) {
            setChar(disk)
            charRef.current = disk
            baseRef.current = disk.updatedAt
          }
        })
        .catch(() => {})
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [id])

  function saveToFile() {
    if (!charRef.current) return
    persist(charRef.current).then(ok => {
      if (!ok) return
      setSaveFlash('saved')
      if (saveFlashTimer.current) clearTimeout(saveFlashTimer.current)
      saveFlashTimer.current = setTimeout(() => setSaveFlash('idle'), 2500)
    })
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault()
        saveToFile()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    charRef.current = char
  }, [char])

  // Remember this sheet so the nav bar can offer "← <name>" from other pages
  const { setRecent } = useRecentCharacter()
  useEffect(() => {
    if (char) setRecent({ id: char.id, name: char.name })
  }, [char?.id, char?.name, setRecent])

  // At 0 HP the death screen takes over the whole window — freeze the page underneath
  const dying = !!char && char.hp.current <= 0
  useEffect(() => {
    if (!dying) return
    const root = document.documentElement
    const prev = { overflow: root.style.overflow, gutter: root.style.scrollbarGutter }
    root.style.overflow = 'hidden'
    root.style.scrollbarGutter = 'auto'
    return () => { root.style.overflow = prev.overflow; root.style.scrollbarGutter = prev.gutter }
  }, [dying])

  // Older characters: fill in missing proficiencies/languages once, when the sheet first opens
  const backfilledId = useRef<string | null>(null)
  useEffect(() => {
    if (!char || content.loading || backfilledId.current === char.id) return
    backfilledId.current = char.id
    const updates = missingProficiencies(char, content)
    if (updates) save({ ...char, ...updates })
  }, [char, content, save])

  // Items whose page gives their charges (a wand's 7) get them, full, when added or when the sheet
  // opens; charges the player set up stay as they are. (From charRef: an effect above may have just saved.)
  useEffect(() => {
    const cur = charRef.current ?? char
    if (!cur || content.loading) return
    const equipment = withBookCharges(cur.equipment, content.items)
    if (equipment) save({ ...cur, equipment })
  }, [char, content, save])

  // Quick find (⌘K / Ctrl+K): jump to any spell, item, feature, feat or tab
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findIndex, setFindIndex] = useState(0)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setFindQuery(''); setFindIndex(0); setFindOpen(o => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Fight effects that last a minute: raging (barbarian) and being Blessed by an ally, plus spells someone
  // (maybe you) cast on you that change AC or speed. They aren't saved with the character and end on a
  // rest; the tab's sessionStorage keeps them through a page refresh (per character, `qs:fight:<id>`).
  type SpellOnYou = 'mage-armor' | 'shield' | 'shield-of-faith' | 'haste' | 'barkskin'
  // Also a Path of the Beast barbarian's form for this rage, and a monk's summoned Arms of the Astral Self
  type FightEffects = { raging?: boolean; bladesong?: boolean; blessed?: boolean; spellsOnYou?: SpellOnYou[]; beastForm?: BeastForm; astralArms?: boolean }
  const readFight = (charId: string | undefined): FightEffects => {
    try { return JSON.parse(sessionStorage.getItem(`qs:fight:${charId}`) ?? '{}') } catch { return {} }
  }
  const [fightFor, setFightFor] = useState(id)     // the character the effects below belong to
  const [raging, setRaging] = useState(() => !!readFight(id).raging)
  const [bladesong, setBladesong] = useState(() => !!readFight(id).bladesong)
  const [blessed, setBlessed] = useState(() => !!readFight(id).blessed)
  const [spellsOnYou, setSpellsOnYou] = useState<Set<SpellOnYou>>(() => new Set(readFight(id).spellsOnYou ?? []))
  const [beastForm, setBeastForm] = useState<BeastForm | undefined>(() => readFight(id).beastForm)
  const [astralArms, setAstralArms] = useState(() => !!readFight(id).astralArms)
  // The form of the beast is chosen anew each rage
  useEffect(() => { if (!raging) setBeastForm(undefined) }, [raging])
  const toggleSpellOnYou = (key: SpellOnYou) => setSpellsOnYou(prev => {
    const next = new Set(prev)
    if (next.has(key)) next.delete(key); else next.add(key)
    return next
  })
  // Another character opened on the same sheet: switch to its effects
  useEffect(() => {
    if (fightFor === id) return
    const f = readFight(id)
    setFightFor(id); setRaging(!!f.raging); setBladesong(!!f.bladesong); setBlessed(!!f.blessed); setSpellsOnYou(new Set(f.spellsOnYou ?? []))
    setBeastForm(f.beastForm); setAstralArms(!!f.astralArms)
  }, [id, fightFor])
  useEffect(() => {
    if (fightFor !== id) return   // mid-switch: these values are still the previous character's
    try {
      if (raging || bladesong || blessed || spellsOnYou.size || astralArms) sessionStorage.setItem(`qs:fight:${id}`, JSON.stringify({ raging, bladesong, blessed, spellsOnYou: [...spellsOnYou], beastForm, astralArms }))
      else sessionStorage.removeItem(`qs:fight:${id}`)
    } catch { /* storage unavailable: the effects just won't survive a refresh */ }
  }, [id, fightFor, raging, bladesong, blessed, spellsOnYou, beastForm, astralArms])
  // Class forms taken for a while (Starry Form, Umbral Form, Revelation in Flesh…, classForms.ts):
  // session state like the fight effects, kept per character in sessionStorage `qs:forms:<id>`
  const readForms = (charId: string | undefined): ClassForms => {
    try { return JSON.parse(sessionStorage.getItem(`qs:forms:${charId}`) ?? '{}') } catch { return {} }
  }
  const [formsFor, setFormsFor] = useState(id)
  const [classForms, setClassForms] = useState<ClassForms>(() => readForms(id))
  useEffect(() => {
    if (formsFor === id) return
    setFormsFor(id); setClassForms(readForms(id))
  }, [id, formsFor])
  useEffect(() => {
    if (formsFor !== id) return
    try {
      if (Object.keys(classForms).length) sessionStorage.setItem(`qs:forms:${id}`, JSON.stringify(classForms))
      else sessionStorage.removeItem(`qs:forms:${id}`)
    } catch { /* storage unavailable: the forms just won't survive a refresh */ }
  }, [id, formsFor, classForms])

  // Whether the tab bar is pinned to the top of the window (scrolled past its place); the status strip shows then
  const [tabsPinned, setTabsPinned] = useState(false)
  useEffect(() => {
    const onScroll = () => setTabsPinned((tabsAnchor.current?.getBoundingClientRect().top ?? 1) < 0)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // A few seconds to take back a slip (a removed spell, a deleted item, a rest taken by mistake): the
  // character as it was just before
  const [undo, setUndo] = useState<{ message: string; before: Character; id: number } | null>(null)
  useEffect(() => {
    if (!undo) return
    const t = window.setTimeout(() => setUndo(null), 7000)
    return () => window.clearTimeout(t)
  }, [undo])
  /** Call just before a change the player might regret; a toast offers to put the character back */
  const offerUndo = (message: string) => {
    if (charRef.current) setUndo({ message, before: charRef.current, id: Date.now() })
  }

  function patch(updates: Partial<Character>) {
    if (!char) return
    save({ ...char, ...updates })
  }

  if (!char) return { ready: false as const, loadError }

  const level = totalLevel(char)
  const pb = profBonus(char)

  // Collect all feat slugs and derive passive bonuses
  const featSlugs = featSlugsOf(char)
  // The character with the tools, languages and weapons its feats and subclass choices give (Chef,
  // Linguist, Gunner's firearms, Kensei weapons), which count without being stored: for proficiency
  // checks and the lists of proficiencies
  const featAndChoiceProfs = grantedProficiencies(char, content.feats, featSlugs)
  // …and the weapons worn items give (Bracers of Archery's bows), named after the item
  const grantedProfs = {
    ...featAndChoiceProfs,
    weapons: [...featAndChoiceProfs.weapons, ...char.equipment.flatMap(slot => {
      const def = content.items.find(i => i.slug === slot.itemSlug)
      return def?.weaponProficiencies && itemIsActive(slot, def) ? def.weaponProficiencies.map(name => ({ name, feat: def.name ?? slot.name })) : []
    })],
  }
  const profChar = withItemWeapons(withFeatProficiencies(char, content.feats, featSlugs), content.items)   // and items' (Bracers of Archery)
  const featBonuses = sumFeatBonuses(featSlugs, content.feats, featChoicesOf(char), featPicksOf(char))
  // Armor proficiency from feats (Heavily Armored, …): counted without being stored
  const featArmor = featArmorKinds(featSlugs, content)
  const artificerLevel = artificerLevelOf(char)
  // Items' bonuses, with an attuned Enhanced Arcane Focus and Resistant Armor (character/vitals.ts)
  const itemBonuses = itemBonusesOf(char, content)

  // Active potions still running (not out of rounds or uses), and everything they change
  const running = runningPotions(char, content.items)
  // Rage and Bless feed the same effects as potions: advantage, resistances and extra dice
  const barbarianLevel = char.classes.find(c => c.classSlug === 'barbarian')?.level ?? 0
  const rageDamage = barbarianLevel >= 16 ? 4 : barbarianLevel >= 9 ? 3 : 2
  const potionFx = (() => {
    const fx = sumPotionEffects(running)
    if (raging && barbarianLevel > 0) {
      fx.saveAdvantage.add('str')
      fx.checkAdvantage.add('str')
      // Totem Warrior (Bear): resistance to every damage type but psychic
      const bear = char.featuresChosen.some(fc => fc.key === 'totem-spirit' && fc.value === 'bear')
      const resist = bear
        ? ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'radiant', 'slashing', 'thunder']
        : ['bludgeoning', 'piercing', 'slashing']
      for (const r of resist) if (!fx.resistances.includes(r)) fx.resistances.push(r)
    }
    // Bless cast on you while a Potion of Heroism (Bless) runs is the same spell: it doesn't add twice
    if (blessed && !fx.spells.has('bless')) fx.rollBonusDice.push('+1d4')
    if (spellsOnYou.has('haste')) {
      fx.speedMultiplier = Math.max(fx.speedMultiplier, 2)
      fx.saveAdvantage.add('dex')
    }
    return fx
  })()
  // Concentration spells that add damage to your hits while they last (against the target they name)
  const CONCENTRATION_RIDERS: Record<string, { dice: string; label: string; weaponOnly?: boolean }> = {
    'hex': { dice: '1d6 necrotic', label: 'Hex' },
    'hunters-mark': { dice: '1d6', label: "Hunter's Mark", weaponOnly: true },
    'divine-favor': { dice: '1d4 radiant', label: 'Divine Favor', weaponOnly: true },
    'spirit-shroud': { dice: '1d8', label: 'Spirit Shroud' },
  }
  const concRider = char.concentratingOn ? CONCENTRATION_RIDERS[char.concentratingOn] : undefined
  const potionScoreOverrides = potionFx.abilityOverrides
  // Potion effects on a weapon's numbers, shared by the attacks table and the inventory cards:
  // Oil of Sharpness (+N to hit and damage on the coated weapon), Bless dice on attack rolls,
  // Enlarge/Reduce dice on damage
  const potionWeaponMods = (itemName: string) => ({
    bonus: potionFx.weaponBonus.get(itemName) ?? 0,
    attackDice: potionFx.rollBonusDice.map(d => ` ${d}`).join(''),
    damageDice: potionFx.weaponDamageDice.map(d => ` ${d}`).join(''),
  })

  // Apply ability score overrides/bonuses from equipped items and active potions (Giant Strength)
  const ownChar = effectiveCharOf(char, itemBonuses, potionScoreOverrides)
  // In Wild Shape the beast's STR, DEX and CON replace the druid's (PHB p.67), for saves, checks and
  // initiative; INT, WIS and CHA stay. Max HP is still worked out from the druid's own (ownChar).
  const wildShapeForm = char.summons.find(s => s.templateKey === 'wild-shape')
  const formScores = wildShapeForm?.abilityScores
  const effectiveChar: Character = formScores
    ? { ...ownChar, abilityScores: { ...ownChar.abilityScores, str: formScores.str, dex: formScores.dex, con: formScores.con } }
    : ownChar

  // The race with the character's variant traits applied (Drow Magic in place of Skill Versatility…)
  const raceDef = characterRace(content.races, char)

  // Armor worn affects movement features: Monk needs no armor or shield, Barbarian no heavy armor
  const wornArmor = char.equipment.filter(e => e.equipped).map(e => resolveArmor(e, content.items)).filter((a): a is ArmorStats => !!a)
  const bodyArmorType = wornArmor.find(a => a.type !== 'shield')?.type
  const shieldWorn = wornArmor.some(a => a.type === 'shield')

  // Class forms on (a form that takes a Wild Shape use isn't, while in a beast form)
  const formsOn: ClassForms = Object.fromEntries(Object.entries(classForms)
    .filter(([key]) => !(wildShapeForm && CLASS_FORMS.find(d => d.key === key)?.notInBeastForm)))
  // What class and subclass features give right now: resistances, advantages, speeds, AC and save
  // bonuses (Danger Sense, Aura of Courage, Bladesong, Durable Magic…), each naming its feature
  const classDefs = classDefenses(effectiveChar, {
    raging: raging && barbarianLevel > 0, bladesong, conditions: char.conditions,
    bodyArmor: bodyArmorType, shield: shieldWorn, concentrating: !!char.concentratingOn,
    attuned: char.equipment.filter(e => e.attuned).length, forms: formsOn,
  })
  // Items' advantages, speeds and defences join them, each named by its item (Sentinel Shield, Winged Boots…)
  addItemDefenses(classDefs, itemBonuses.defenses)

  // Starry Form's constellation (Circle of Stars 2): the Archer's arrow is an attack row, the Chalice's
  // healing shows on healing spells; 2d8 from druid 10 (Twinkling Constellations)
  const starsDruidLevel = char.classes.find(c => c.classSlug === 'druid' && c.subclassSlug === 'stars')?.level ?? 0
  const starryConstellation = starsDruidLevel >= 2 ? formsOn['starry-form']?.[0] : undefined
  const starryRoll = (() => {
    const wis = abilityModFor(effectiveChar, 'wis')
    return `${starsDruidLevel >= 10 ? '2d8' : '1d8'}${wis !== 0 ? ` ${formatMod(wis)}` : ''}`
  })()
  const starryChalice = starryConstellation === 'chalice' ? starryRoll : null

  // Conditions and exhaustion (PHB appendix A): what they change, unless you're immune. A beast
  // form's immunities count too (an elemental can't be grappled or poisoned).
  const baseDefenses = deriveResistances(raceDef, featBonuses, itemBonuses, potionFx, classDefs)
  const formImmunities = wildShapeForm?.immunities ?? []
  const conditionImmunities = [...baseDefenses.conditionImmunities, ...formImmunities.filter(i => !(DAMAGE_TYPES as readonly string[]).includes(i.toLowerCase()))]
  const conditionFx = conditionEffects(char.conditions, char.exhaustionLevel, conditionImmunities)

  // Advantage, disadvantage and automatic failure on each save, each ability's checks and attack
  // rolls, with what causes each: potions, Rage, Haste, a race's always-on advantage, conditions
  const saveMarks = Object.fromEntries(ABILITIES.map(a => [a, noMark()])) as Record<Ability, RollMark>
  const checkMarks = Object.fromEntries(ABILITIES.map(a => [a, noMark()])) as Record<Ability, RollMark>
  const attackMark: RollMark = { adv: [...conditionFx.attackAdvantage], dis: [...conditionFx.attackDisadvantage], autoFail: [] }
  for (const { active, def } of running) {
    if (!def) continue
    def.saveAdvantage?.forEach(a => saveMarks[a].adv.push(active.name))
    def.saveDisadvantage?.forEach(a => saveMarks[a].dis.push(active.name))
    def.checkAdvantage?.forEach(a => checkMarks[a].adv.push(active.name))
    def.checkDisadvantage?.forEach(a => checkMarks[a].dis.push(active.name))
  }
  if (raging && barbarianLevel > 0) { saveMarks.str.adv.push('Rage'); checkMarks.str.adv.push('Rage') }
  if (spellsOnYou.has('haste')) saveMarks.dex.adv.push('Haste')
  for (const adv of raceDef?.advantages ?? []) {
    const m = adv.match(/^(STR|DEX|CON|INT|WIS|CHA) saving throws$/)
    if (m) saveMarks[m[1].toLowerCase() as Ability].adv.push(raceDef?.name ?? 'Race')
  }
  for (const s of classDefs.saveAdvantage) saveMarks[s.ability].adv.push(s.source)
  for (const s of classDefs.checkAdvantage) checkMarks[s.ability].adv.push(s.source)
  // Advantage on one skill's checks (Bladesong's Acrobatics, a Rune Knight's runes)
  const skillAdvantages: Record<string, string[]> = {}
  for (const s of classDefs.skillAdvantage) (skillAdvantages[s.skill] ??= []).push(s.source)
  // Bonuses to every saving throw (Aura of Protection, Durable Magic, Soul of Artifice)
  const classSaveBonus = classDefs.saveBonus.reduce((sum, b) => sum + b.bonus, 0)
  // Bladesong is up and working (no medium or heavy armor, no shield); Song of Victory's damage at 14th
  const bladesongOn = classDefs.acBonus.some(b => b.source === 'Bladesong')
  const songOfVictory = bladesongOn && char.classes.some(c => c.classSlug === 'wizard' && c.subclassSlug === 'bladesinging' && c.level >= 14)
    ? Math.max(1, abilityModFor(effectiveChar, 'int')) : 0
  for (const a of ABILITIES) {
    checkMarks[a].dis.push(...conditionFx.checkDisadvantage)
    saveMarks[a].dis.push(...(conditionFx.saveDisadvantage[a] ?? []))
    saveMarks[a].autoFail.push(...(conditionFx.saveAutoFail[a] ?? []))
  }

  // A Fizban's dragonborn's breath weapon comes back on a long rest only
  const breath = fizbanBreath(char)
  const breathRecharge: 'short' | 'long' = breath ? 'long' : 'short'

  // effectiveCharSkills: merge ALL auto-granted skill profs/expertise so mods are always correct
  const effectiveCharSkills = skillCharOf(char, effectiveChar, content, featSlugs, itemBonuses)

  // Collect all free spells from feats + race/subrace
  // Single source of truth for granted/innate spells (feats, race, subclass) — rendered once.
  // `ability`: what it's cast with when that isn't the class's (a feat's own: Rune Shaper's choice)
  const freeSpells: Array<{ key: string; slug: string; name: string; level: number; source: string; usesPerLongRest?: number; alwaysPrepared?: boolean; castLevel?: number; ability?: Ability; shortRest?: boolean }> = []
  for (const slug of featSlugs) {
    const def = content.feats.find(f => f.slug === slug)
    if (!def) continue
    // With the option picked (Scion of the Outer Planes' cantrip comes from its plane)
    const e = featWithChoice(def, featChoicesOf(char), featPicksOf(char))
    const featName = e.name
    for (const s of [...(e.grantedCantrips ?? []), ...(e.grantedSpells ?? [])]) {
      freeSpells.push({ key: `feat:${slug}:${s.slug}`, slug: s.slug, name: s.name, level: s.level, source: featName, usesPerLongRest: s.usesPerLongRest, castLevel: s.castLevel, shortRest: s.shortRest, ability: featSpellAbility(def, char, content.feats) })
    }
  }
  const subraceOpts = raceDef?.subraces?.find(s => s.slug === char.subraceSlug)
  for (const s of [...(raceDef?.grantedSpells ?? []), ...(subraceOpts?.grantedSpells ?? [])]) {
    if ((s.minLevel ?? 1) > totalLevel(char)) continue
    freeSpells.push({ key: `race:${char.raceSlug}:${char.subraceSlug ?? ''}:${s.slug}`, slug: s.slug, name: s.name, level: s.level, source: raceDef?.name ?? char.raceSlug, usesPerLongRest: s.usesPerLongRest, castLevel: s.castLevel, ability: raceSpellAbility(s.ability, char), shortRest: s.shortRest })
  }
  /** What a spell on the character's list that something other than a class gave is cast with: a feat's
   *  ability, the kobold's picked one for its cantrip, a fighting style's (Druidic Warrior WIS, Blessed
   *  Warrior CHA). Undefined leaves it to the class list it was taken from (High Elf: wizard, INT). */
  const spellEntryAbility = (entry: Character['spells'][number]): Ability | undefined => {
    const by = entry.grantedBy ?? ''
    if (by.startsWith('feat:')) {
      const feat = content.feats.find(f => f.slug === by.slice(5))
      return feat && featSpellAbility(feat, char, content.feats)
    }
    if (by.startsWith('race:') && chosenRaceVariants(char.raceSlug, char.subraceSlug, raceVariantPicks(char)).some(o => o.grantedCantrip && o.cantripSpellAbility === 'any')) {
      return raceSpellAbility('any', char)
    }
    return by === 'style:druidic-warrior' ? 'wis' : by === 'style:blessed-warrior' ? 'cha' : undefined
  }
  // Subclass-granted "always prepared" spells (domain/oath/circle/patron), gated by class level.
  for (const cc of char.classes) {
    if (!cc.subclassSlug) continue
    const sub = CLASS_OPTIONS[cc.classSlug]?.subclasses.find(s => s.slug === cc.subclassSlug)
    if (!sub?.grantedSpells) continue
    for (const s of sub.grantedSpells) {
      if (s.grantedAtLevel > cc.level) continue
      freeSpells.push({ key: `subclass:${cc.classSlug}:${cc.subclassSlug}:${s.slug}`, slug: s.slug, name: s.name, level: s.level, source: sub.name, alwaysPrepared: true })
    }
  }

  // Spells a subclass choice teaches: Divine Soul's affinity spell, the Nature and Arcana Domains' and
  // the Arcane Archer's cantrips, Pact of the Tome's three (none counts against those known)
  for (const s of subclassChoiceEffects(char, new Map(content.spells.map(d => [d.slug, d.name]))).spells) {
    freeSpells.push({ key: `choice:${s.slug}`, slug: s.slug, name: s.name, level: s.level, source: s.source, alwaysPrepared: true, ability: s.ability })
  }

  // Tasha's Primal Awareness: a ranger's extra spells, each castable once per long rest without a slot
  const optionalTaken = optionalFeaturesTaken(char)
  const primalRanger = char.classes.find(c => c.classSlug === 'ranger')
  if (primalRanger && optionalTaken.has('ranger:primal-awareness')) {
    for (const [at, level, slug, name] of [[3, 1, 'speak-with-animals', 'Speak with Animals'], [5, 2, 'beast-sense', 'Beast Sense'], [9, 3, 'speak-with-plants', 'Speak with Plants'], [13, 4, 'locate-creature', 'Locate Creature'], [17, 5, 'commune-with-nature', 'Commune with Nature']] as const) {
      if (primalRanger.level >= at) freeSpells.push({ key: `optional:ranger:primal-awareness:${slug}`, slug, name, level, source: 'Primal Awareness', usesPerLongRest: 1, alwaysPrepared: true })
    }
  }

  // Circle of the Land terrain-based always-prepared spells
  const landDruid = char.classes.find(c => c.classSlug === 'druid' && c.subclassSlug === 'land')
  if (landDruid) {
    const terrainFC = char.featuresChosen.find(f => f.key === 'land-terrain')
    const terrain = typeof terrainFC?.value === 'string' ? terrainFC.value.toLowerCase() : ''
    for (const s of LAND_CIRCLE_SPELLS[terrain] ?? []) {
      if (s.grantedAtLevel > landDruid.level) continue
      freeSpells.push({ key: `subclass:druid:land:${s.slug}`, slug: s.slug, name: s.name, level: s.level, source: 'Circle of the Land', alwaysPrepared: true })
    }
  }

  const baseMaxHp = hpMax(ownChar, content) + (featBonuses.hpBonusPerLevel + itemBonuses.hpBonusPerLevel) * level   // Tough, a Berserker Axe
  // Giant Size doubles it; exhaustion 4 halves it (at a given level: maxHpAt). The druid's own
  // immunities only: an elemental form ignoring exhaustion doesn't keep the druid's maximum whole.
  const maxHpAt = (exhaustionLevel: number) => {
    const full = baseMaxHp * potionFx.hpMultiplier
    return conditionEffects(char.conditions, exhaustionLevel, baseDefenses.conditionImmunities).maxHpHalved ? Math.floor(full / 2) : full
  }
  const maxHp = maxHpAt(char.exhaustionLevel)

  // Conditions a potion added come off when it ends (unless something else still gives them)
  const conditionsWithout = (ending: typeof char.activePotions) => {
    const keep = new Set(char.activePotions.filter(p => !ending.includes(p)).flatMap(p => p.addedConditions ?? []))
    const drop = new Set(ending.flatMap(p => p.addedConditions ?? []).filter(c => !keep.has(c)))
    return char.conditions.filter(c => !drop.has(c))
  }

  // End an active potion. Giant Size: HP above the restored maximum become temporary HP.
  const endPotion = (id: string) => {
    const ending = char.activePotions.filter(p => p.id === id)
    const m = running.find(r => r.active.id === id)?.def?.hpMaxMultiplier
    let hp = char.hp
    if (m) {
      const newMax = Math.round(maxHp / m)
      if (hp.current > newMax) hp = { ...hp, current: newMax, temp: Math.max(hp.temp, hp.current - newMax) }
    }
    patch({ activePotions: char.activePotions.filter(p => p.id !== id), hp, conditions: conditionsWithout(ending) })
  }

  // Potions that run out during a rest of `restMinutes` (60 short, 480 long)
  const potionsAfterRest = (restMinutes: number) => {
    const ending = char.activePotions.filter(p => p.minutes <= restMinutes)
    return { activePotions: char.activePotions.filter(p => p.minutes > restMinutes), conditions: conditionsWithout(ending) }
  }

  const mediumDexCap = featSlugs.includes('medium-armor-master') ? 3 : 2
  // Wild Shape: the beast form (kept as a summon) brings its own AC and speed, and takes damage and healing first
  const { ac: armorAc, source: armorAcSource, stealthDisadv: armorStealthDisadv } = computeFullAC(effectiveChar, featBonuses.naturalArmorBase, content.items, raceDef, itemBonuses.acBonus, mediumDexCap, spellsOnYou.has('mage-armor'))
  // Haste cast on you while a Potion of Speed (Haste) runs is the same spell: its +2 counts once
  const hasteAc = spellsOnYou.has('haste') && !potionFx.spells.has('haste')
  const spellAc = (spellsOnYou.has('shield') ? 5 : 0) + (spellsOnYou.has('shield-of-faith') ? 2 : 0) + (hasteAc ? 2 : 0)
  // Class features: Soul of the Forge in heavy armor, Bladesong, Durable Magic (not in a beast form)
  const classAc = wildShapeForm ? [] : classDefs.acBonus
  const acBeforeBarkskin = (wildShapeForm ? wildShapeForm.ac : armorAc) + potionFx.acBonus + spellAc + classAc.reduce((s, b) => s + b.bonus, 0)  // potion of Speed (Haste) +2
  // Barkskin: AC can't be less than 16
  const ac = spellsOnYou.has('barkskin') ? Math.max(16, acBeforeBarkskin) : acBeforeBarkskin
  const stealthDisadv = !wildShapeForm && armorStealthDisadv
  const acSource = (wildShapeForm ? `${wildShapeForm.name} (Wild Shape)` : armorAcSource)
    + (potionFx.acBonus ? ` +${potionFx.acBonus} potion` : '')
    + (spellsOnYou.has('shield') ? ' + Shield spell' : '')
    + (spellsOnYou.has('shield-of-faith') ? ' + Shield of Faith' : '')
    + (hasteAc ? ' + Haste' : '')
    + classAc.map(b => ` +${b.bonus} ${b.source}`).join('')
    + (spellsOnYou.has('barkskin') && acBeforeBarkskin < 16 ? ' (Barkskin: 16)' : '')
  // Hare-Trigger (harengon): the proficiency bonus is added to initiative
  // A skill's total: its modifier, items' bonus to checks, and class bonuses to it (Elegant Courtier's
  // WIS to Persuasion, Otherworldly Glamour's to Charisma checks)
  const skillBonuses = (skill: Skill) => classDefs.checkBonus.filter(b => b.skill === skill || b.ability === SKILL_ABILITY[skill])
  const skillTotal = (skill: Skill) => skillMod(effectiveCharSkills, skill) + itemBonuses.abilityCheckBonus
    + skillBonuses(skill).reduce((n, b) => n + b.bonus, 0)
  const initiative = initiativeBonus(effectiveChar) + featBonuses.initiativeBonus + itemBonuses.abilityCheckBonus + (raceDef?.initiativePb ? pb : 0)
  const passive = passivePerception(effectiveCharSkills) + featBonuses.passivePerceptionBonus + itemBonuses.abilityCheckBonus
  const passiveInvestigation = 10 + skillMod(effectiveCharSkills, 'investigation') + featBonuses.passiveInvestigationBonus + itemBonuses.abilityCheckBonus
  const passiveInsight = 10 + skillMod(effectiveCharSkills, 'insight') + itemBonuses.abilityCheckBonus
  const raceSpeed = subraceOpts?.speed ?? raceDef?.speed ?? 30
  const monkMovement = !bodyArmorType && !shieldWorn ? monkSpeedBonus(char) : 0
  const fastMovement = char.classes.some(c => c.classSlug === 'barbarian' && c.level >= 5) && bodyArmorType !== 'heavy' ? 10 : 0
  // Deft Explorer's Roving (ranger 6): +5 ft, and climbing and swimming speeds equal to walking
  const roving = optionalTaken.has('ranger:deft-explorer') && (primalRanger?.level ?? 0) >= 6
  // Aura of Alacrity, Superior Mobility, Bladesong, a Transmuter's Stone
  const classWalk = classDefs.walkBonus.reduce((s, b) => s + b.feet, 0)
  // Boots of Striding and Springing: 30 ft unless it's higher
  const walkSpeed = Math.max(raceSpeed + featBonuses.speedBonus + monkMovement + fastMovement + (roving ? 5 : 0) + classWalk, itemBonuses.walkSpeedMin?.feet ?? 0)
  // Grappled, restrained, paralyzed… and exhaustion 5 make every speed 0; exhaustion 2 halves them
  const moveScale = (feet: number) => conditionFx.speedZero.length ? 0 : conditionFx.speedHalved.length ? Math.floor(feet / 2) : feet
  const speedSource = conditionFx.speedZero.length ? `0 (${conditionFx.speedZero.join(', ')})` : conditionFx.speedHalved.length ? `halved (${conditionFx.speedHalved.join(', ')})` : ''
  // Speed (Haste) doubles it, and so do Boots of Speed switched on (the two don't add up)
  const itemSpeedX = wildShapeForm ? 1 : itemBonuses.speedMultiplier?.factor ?? 1
  const speed = moveScale((wildShapeForm ? wildShapeForm.speed : walkSpeed) * Math.max(potionFx.speedMultiplier, itemSpeedX))
  // Fly/swim/climb speeds from potions ("equal to your walking speed" uses the current speed)
  const potionSpeedNotes = potionFx.extraSpeeds.map(s =>
    `${s.mode[0].toUpperCase()}${s.mode.slice(1)} ${s.feet !== undefined ? moveScale(s.feet) : speed}ft${s.hover ? ' (hover)' : ''}`)
  // Race speeds (a Winged tiefling's flight, which heavy armor grounds); a beast form has its own
  const raceSpeedNotes = wildShapeForm ? [] : [
    ...(raceDef?.extraSpeeds ?? [])
      .filter(s => !((s.notInHeavyArmor || s.notInMediumArmor) && bodyArmorType === 'heavy') && !(s.notInMediumArmor && bodyArmorType === 'medium'))
      .map(s => `${s.mode[0].toUpperCase()}${s.mode.slice(1)} ${moveScale(s.feet ?? walkSpeed)}ft`),
    ...(roving ? [`Climb ${moveScale(walkSpeed)}ft`, `Swim ${moveScale(walkSpeed)}ft`] : []),
  ]
  // Class speeds (Dragon Wings, Gift of the Sea, Wind Soul) and what adds to the walking speed
  const classSpeedNotes = wildShapeForm ? [] : [
    ...classDefs.walkBonus.map(b => `+${b.feet}ft ${b.source}`),
    // (and items': at least 30 ft, doubled)
    ...(itemBonuses.walkSpeedMin && walkSpeed === itemBonuses.walkSpeedMin.feet ? [`${walkSpeed}ft ${itemBonuses.walkSpeedMin.source}`] : []),
    ...(itemBonuses.speedMultiplier ? [`×${itemBonuses.speedMultiplier.factor} ${itemBonuses.speedMultiplier.source}`] : []),
    ...classDefs.speeds.map(s => `${s.mode[0].toUpperCase()}${s.mode.slice(1)} ${moveScale(s.feet ?? walkSpeed * (s.times ?? 1))}ft (${s.source}${s.hover ? ', hover' : ''}${s.when ? `, ${s.when}` : ''})`),
  ]
  const sneakDice = sneakAttackDice(char)
  const paladinAura = paladinAuraBonus(char)
  /** A saving throw's whole bonus: ability, proficiency, items, Aura of Protection and class features */
  const saveTotal = (a: Ability) => saveMod(effectiveChar, a) + itemBonuses.savingThrowBonus + paladinAura + classSaveBonus

  const attuned = char.equipment.filter(e => e.attuned).length
  const attuneMax = attunementSlots(char)
  const skillInfo = deriveSkillSources(char, content, raceDef, CLASS_OPTIONS, featSlugs)

  // Skill changes made by hand on the sheet, compared with creation/level-up (skillBaseline)
  const skillBaseProf = new Set(char.skillBaseline?.proficiencies ?? char.skillProficiencies)
  const skillBaseExpert = new Set(char.skillBaseline?.expertise ?? char.skillExpertise)
  const skillChanged = (skill: string) =>
    skillBaseProf.has(skill) !== char.skillProficiencies.includes(skill) ||
    skillBaseExpert.has(skill) !== char.skillExpertise.includes(skill)
  const resetSkill = (skill: string) => {
    const restore = (current: string[], base: Set<string>) =>
      base.has(skill) ? [...new Set([...current, skill])] : current.filter(s => s !== skill)
    patch({
      skillProficiencies: restore(char.skillProficiencies, skillBaseProf),
      skillExpertise: restore(char.skillExpertise, skillBaseExpert),
    })
  }
  const resetAllSkills = async () => {
    if (!(await askConfirm({ title: 'Reset Skills', message: 'Put every hand-changed skill back to what creation and level-ups gave you?', confirmLabel: 'Reset' }))) return
    patch({ skillProficiencies: [...skillBaseProf], skillExpertise: [...skillBaseExpert] })
  }
  // Ability scores and saving throws changed by hand, compared with abilityBaseline / saveBaseline
  const abilityBase = char.abilityBaseline ?? char.abilityScores
  const abilitiesChanged = ABILITIES.filter(a => char.abilityScores[a] !== abilityBase[a])
  const resetAllAbilities = async () => {
    const list = abilitiesChanged.map(a => `${ABILITY_LABELS[a]} ${char.abilityScores[a]} → ${abilityBase[a]}`).join(', ')
    if (!(await askConfirm({ title: 'Reset Ability Scores', message: `Put hand-changed scores back to what creation and level-ups gave you? (${list})`, confirmLabel: 'Reset' }))) return
    patch({ abilityScores: { ...abilityBase } })
  }
  const saveBase = new Set(char.saveBaseline ?? char.saveProficiencies)
  const savesChanged = ABILITIES.filter(a => saveBase.has(a) !== char.saveProficiencies.includes(a))
  const resetSave = (a: string) => {
    const s = new Set(char.saveProficiencies)
    saveBase.has(a) ? s.add(a) : s.delete(a)
    patch({ saveProficiencies: [...s] })
  }
  const resetAllSaves = async () => {
    if (!(await askConfirm({ title: 'Reset Saving Throws', message: 'Put hand-changed saving throw proficiencies back to what your class and feats gave you?', confirmLabel: 'Reset' }))) return
    patch({ saveProficiencies: [...saveBase] })
  }
  // Feats' limited uses (Lucky, Squire of Solamnia, …) sit with the class resources, so rests reset them
  const classResources = [...deriveClassResources(char), ...featResources(char, featSlugs, content.feats), ...raceResources(char, raceDef)]

  /** A resource's uses: gems for small counts, a gauge for big pools (Ki, Lay on Hands). The same
   *  tracker shows on the Resources card and on the class feature it belongs to. */
  const resourceTracker = (r: ClassResource, compact = false) => {
    const isPool = (r.max ?? 0) > 6  // large pools get a number input
    const current = r.current
    const max = r.max
    return (
      <>
      {isPool ? (
        // Filled gauge + controls for large pools (Ki, Sorcery Points, Lay on Hands)
        (() => {
          const cap = max ?? 9999
          const pct = cap > 0 ? Math.min(100, Math.round((current / cap) * 100)) : 0
          const setVal = (v: number) =>
            patch({ classResources: { ...char.classResources, [r.key]: Math.max(0, Math.min(cap, v)) } })
          // One line for the Resources strip: a short gauge beside the count
          if (compact) return (
            <div className="flex items-center gap-1">
              <div
                // On phones the number and −/+ are enough, and the pill fits the card
                className="res-pool-track relative h-2.5 w-20 rounded-full overflow-hidden cursor-pointer hidden sm:block"
                title="Click to set remaining"
                onClick={e => {
                  const rect = e.currentTarget.getBoundingClientRect()
                  setVal(Math.round(((e.clientX - rect.left) / rect.width) * cap))
                }}
              >
                <div className="res-pool-fill absolute inset-y-0 left-0 rounded-full transition-all duration-200" style={{ width: `${pct}%` }} />
              </div>
              <button className="btn-ghost px-1 py-0 text-sm" onClick={() => setVal(current - 1)} aria-label={`Spend 1 ${r.name}`}>−</button>
              <NumberInput
                min={0} max={max ?? 9999} aria-label={`${r.name} remaining`}
                className="w-11 text-center text-sm font-bold bg-transparent border border-parchment-300 rounded py-0"
                value={current}
                onValue={setVal}
              />
              <span className="text-xs text-parchment-400">/ {max ?? '∞'}</span>
              <button className="btn-ghost px-1 py-0 text-sm" onClick={() => setVal(current + 1)} aria-label={`Restore 1 ${r.name}`}>+</button>
            </div>
          )
          return (
            <div>
              <div
                className="res-pool-track relative h-4 rounded-full overflow-hidden cursor-pointer"
                title="Click to set remaining"
                onClick={e => {
                  const rect = e.currentTarget.getBoundingClientRect()
                  setVal(Math.round(((e.clientX - rect.left) / rect.width) * cap))
                }}
              >
                <div
                  className="res-pool-fill absolute inset-y-0 left-0 rounded-full transition-all duration-200"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex items-center gap-1 mt-1">
                <button className="btn-ghost px-1 text-sm" onClick={() => setVal(current - 1)}>−</button>
                <NumberInput
                  min={0} max={max ?? 9999} aria-label={`${r.name} remaining`}
                  className="w-12 text-center text-sm font-bold bg-transparent border border-parchment-300 rounded py-0.5"
                  value={current}
                  onValue={setVal}
                />
                <span className="text-xs text-parchment-400">/ {max ?? '∞'}</span>
                <button className="btn-ghost px-1 text-sm" onClick={() => setVal(current + 1)}>+</button>
              </div>
            </div>
          )
        })()
      ) : max === null ? (
        // Unlimited (Barbarian L20 rage)
        <div className="text-sm font-bold text-green-600">Unlimited</div>
      ) : (
        // Pip display for small counts (1–6)
        <div className="flex gap-1 flex-wrap items-center">
          {Array.from({ length: max }).map((_, i) => {
            const fx = pipFx?.key === r.key && i >= pipFx.from && i < pipFx.to ? pipFx : null
            const full = i < current
            return (
              <button
                key={i}
                type="button"
                className="res-pip"
                onClick={() => {
                  // Click pip to toggle — clicking a used pip restores it, clicking available uses it
                  const newVal = Math.min(max, full ? i : i + 1)
                  setPipFx(newVal < current
                    ? { key: r.key, from: newVal, to: current, kind: 'spend' }
                    : { key: r.key, from: current, to: newVal, kind: 'restore' })
                  patch({ classResources: { ...char.classResources, [r.key]: newVal } })
                }}
                onAnimationEnd={e => {
                  // The gem that finishes the ripple clears it (the pulse never ends)
                  if (!fx) return
                  const lastPip = fx.kind === 'spend' ? fx.from : fx.to - 1
                  if (i === lastPip && e.animationName === (fx.kind === 'spend' ? 'res-gem-spend' : 'res-gem-restore')) setPipFx(null)
                }}
                title={full ? 'Click to use' : 'Click to restore'}
                aria-label={`${r.name} ${i + 1} of ${max}: ${full ? 'available' : 'used'}`}
              >
                <span
                  // Class names spelled out in full so Tailwind keeps them
                  className={`res-gem ${full ? 'res-gem-full' : 'res-gem-spent'}${fx ? (fx.kind === 'spend' ? ' res-gem-spend' : ' res-gem-restore') : ''}`}
                  // Several gems at once ripple outward from the first one; at rest the
                  // pulse is staggered like the spell slots
                  style={fx
                    ? { animationDelay: `${(fx.kind === 'spend' ? fx.to - 1 - i : i - fx.from) * 60}ms` }
                    : full ? { animationDelay: `${i * 0.18}s` } : undefined}
                />
              </button>
            )
          })}
          <span className="text-xs text-parchment-400 ml-1">{current}/{max}</span>
        </div>
      )}
      </>
    )
  }

  // Each class resource belongs to a class or subclass feature (Rage → Rage, Superiority Dice →
  // Combat Superiority): the earliest matching feature card shows its tracker, and the resource's
  // name on the Resources card jumps there.
  const featureAnchor = (classSlug: string, f: { level: number; name: string }) =>
    `feature-${classSlug}-${f.level}-${featureKey(f.name).replace(/ /g, '-')}`
  const resourceAnchor = new Map<string, string>()
  for (const cc of char.classes) {
    const opts = CLASS_OPTIONS[cc.classSlug]
    const sub = opts?.subclasses.find(s => s.slug === cc.subclassSlug)
    const feats = [
      ...(opts?.features ?? content.classes.find(c => c.slug === cc.classSlug)?.features ?? []), ...(sub?.features ?? []),
      // Tasha's optional features taken (Favored Foe, Nature's Veil, Harness Divine Power)
      ...OPTIONAL_CLASS_FEATURES.filter(o => o.classSlug === cc.classSlug && optionalTaken.has(`${cc.classSlug}:${o.slug}`)),
    ]
      .filter(f => f.level <= cc.level)
      .sort((x, y) => x.level - y.level)
    for (const r of classResources) {
      if (r.classSlug !== cc.classSlug || resourceAnchor.has(r.key)) continue
      const f = feats.find(f => resourceMatchesFeature(r, f.name))
      if (f) resourceAnchor.set(r.key, featureAnchor(cc.classSlug, f))
    }
  }
  // A feat's uses show on its card in the Feats list
  for (const slug of featSlugs) {
    const f = content.feats.find(x => x.slug === slug)
    for (const u of (f ? featWithChoice(f, featChoicesOf(char)).uses : undefined) ?? []) resourceAnchor.set(`feat:${u.key}`, `feat-card-${slug}`)
  }
  // A race's uses (Relentless Endurance, Stone's Endurance) sit on the Features tab's race card
  for (const r of classResources) if (r.classSlug === 'race') resourceAnchor.set(r.key, 'race-card')
  const resourcesAt = (anchor: string) => classResources.filter(r => resourceAnchor.get(r.key) === anchor)
  const jumpToFeature = (anchor: string) => {
    setTab('features')
    window.setTimeout(() => {
      const el = document.getElementById(anchor)
      if (!el) return
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el.classList.remove('feature-flash')
      void el.offsetWidth  // restart the flash if it's already playing
      el.classList.add('feature-flash')
    }, 60)
  }
  /** The tracker a feature card shows for the resources it spends. Eldritch Cannon's card has its
   *  own "free creation" control for the same counter, so it doesn't get a second one. */
  const featureTrackers = (anchor: string, featureName: string) => resourcesAt(anchor).filter(r => r.key !== 'eldritch-cannon').map(r => (
    <div key={r.key} className="mt-2 flex items-center gap-2 flex-wrap">
      {!resourceMatchesFeature({ key: '', name: r.name }, featureName) && (
        <span className="text-xs font-semibold text-parchment-600">{r.name}</span>
      )}
      <span className={`text-xs rounded px-1 ${r.recharge === 'short' ? 'bg-blue-100 text-blue-600' : 'bg-amber-100 text-amber-600'}`}>
        {r.recharge === 'short' ? 'Short rest' : 'Long rest'}
      </span>
      <div className="min-w-[8rem]">{resourceTracker(r)}</div>
    </div>
  ))
  /** A feature's description: one line until clicked, so the Features tab reads as a list */
  const featureText = (anchor: string, text: string, className = '') => {
    const open = openFeatures.has(anchor) !== allFeaturesOpen
    return (
      <button type="button" aria-expanded={open} title={open ? undefined : 'Show the full text'}
        onClick={() => setOpenFeatures(prev => {
          const next = new Set(prev)
          if (next.has(anchor)) next.delete(anchor); else next.add(anchor)
          return next
        })}
        // line-clamp sets its own display, so `block` only when open
        className={`w-full text-left text-sm text-parchment-600 whitespace-pre-line ${open ? 'block' : 'line-clamp-1'} ${className}`}
      >{text}</button>
    )
  }
  const isMulticlassCaster = isMulticlassSpellcaster(char.classes)
  const multiclassMaxes = isMulticlassCaster ? multiclassSpellSlotsMax(char.classes) : null
  const jackOfAllTrades = hasBardJackOfAllTrades(char)
  // Petrified: resistance to all damage
  const resistances = conditionFx.resistAll.length ? { ...baseDefenses, resistances: [...new Set([...baseDefenses.resistances, 'all damage'])] } : baseDefenses
  const spellClass = char.classes.find(c => spellcastingAbilityFor(c, content))
  const spellClassSlug = spellClass?.classSlug

  const TABS: { key: Tab; label: string }[] = [
    { key: 'stats', label: 'Stats' },
    { key: 'spells', label: 'Spells' },
    { key: 'inventory', label: 'Inventory' },
    { key: 'features', label: 'Features' },
    { key: 'summons', label: 'Summons' },
    { key: 'notes', label: 'Notes' },
  ]
  // Switching tabs from the pinned bar further down the page starts the new tab at its top
  const selectTab = (key: Tab) => {
    setTab(key)
    const top = (tabsAnchor.current?.getBoundingClientRect().top ?? 0) + window.scrollY
    if (window.scrollY > top) window.scrollTo({ top })
  }

  // HP card derived values
  const hpPct = maxHp > 0 ? Math.min(100, Math.round(char.hp.current / maxHp * 100)) : 0
  const hpBarColor = hpPct > 50 ? 'bg-green-500' : hpPct > 25 ? 'bg-amber-400' : 'bg-red-500'
  const hpTextColor = hpPct > 50 ? 'text-green-700' : hpPct > 25 ? 'text-amber-600' : 'text-red-600'
  const quickN = parseInt(damageInput, 10)
  const quickValid = !isNaN(quickN) && quickN > 0
  // Your defenses against a hit (a beast form's too), and what the Damage box's hit comes to
  const damageDefenses = {
    resistances: [...resistances.resistances, ...(wildShapeForm?.resistances ?? [])],
    immunities: [...resistances.immunities, ...formImmunities],
  }
  const quickHit = quickValid ? damageAfterDefenses(quickN, damageType, damageDefenses, damageMagical, damageFromSpell) : null
  // An Arcane Ward takes damage before you do
  const wardHp = classResources.find(r => r.key === 'arcane-ward')?.current ?? 0
  const quickPast = quickHit ? Math.max(0, quickHit.taken - wardHp) : 0
  const quickAfterDamage = !quickHit ? null
    : wildShapeForm && quickPast < wildShapeForm.hp.current ? wildShapeForm.hp.current - quickPast
    : Math.max(0, char.hp.current - Math.max(0, quickPast - (wildShapeForm?.hp.current ?? 0) - char.hp.temp))
  const quickAfterHeal = !quickValid ? null
    : wildShapeForm ? Math.min(wildShapeForm.hp.max, wildShapeForm.hp.current + quickN)
    : Math.min(maxHp, char.hp.current + quickN)

  /** Healing: the beast form first if you're in one, otherwise you */
  function applyHealing(amount: number) {
    if (!char) return
    if (wildShapeForm) {
      patch({ summons: char.summons.map(s => s.id === wildShapeForm.id ? { ...s, hp: { ...s.hp, current: Math.min(s.hp.max, s.hp.current + amount) } } : s) })
      return
    }
    patch({ hp: { ...char.hp, current: Math.min(maxHp, char.hp.current + amount) } })
  }

  /** The Damage box: the amount typed, less what your resistances and immunities take off */
  function takeQuickDamage() {
    if (!quickHit) return
    const typed = damageType ? ` ${damageType}` : ''
    if (quickHit.taken > 0) {
      applyDamage(quickHit.taken, { label: quickHit.how === 'resisted' ? `Took ${quickHit.taken}${typed} damage (resisted, half of ${quickN})` : `Took ${quickHit.taken}${typed} damage` })
    }
    setDamageInput(''); setDamageType(''); setDamageMagical(false); setDamageFromSpell(false)
  }

  /** Takes damage: an Arcane Ward first, then the beast form, then temporary hit points, then you.
   *  `endurance` answers Relentless Endurance's offer (undefined: ask, if it would save you) */
  function applyDamage(total: number, opts: { label?: string; endurance?: boolean } = {}) {
    if (!char) return
    // The ward takes the damage instead of you; what's left over reaches you (PHB p.115)
    const ward = classResources.find(r => r.key === 'arcane-ward')
    const absorbed = ward ? Math.min(ward.current, total) : 0
    const amount = total - absorbed
    const wardUpdate = absorbed > 0 ? { classResources: { ...char.classResources, 'arcane-ward': ward!.current - absorbed } } : {}
    const wardNote = absorbed > 0 ? ` (Arcane Ward took ${absorbed})` : ''
    // In Wild Shape the beast takes it first; at 0 HP you change back and the rest carries over to you
    let hpDamage = amount
    let summons: Character['summons'] | undefined
    if (wildShapeForm && amount > 0) {
      if (amount < wildShapeForm.hp.current) {
        summons = char.summons.map(s => s.id === wildShapeForm.id ? { ...s, hp: { ...s.hp, current: s.hp.current - amount } } : s)
        hpDamage = 0
      } else {
        summons = char.summons.filter(s => s.id !== wildShapeForm.id)
        hpDamage = amount - wildShapeForm.hp.current
      }
    }
    const temp = char.hp.temp
    const overflow = temp > 0 ? Math.max(0, hpDamage - temp) : hpDamage
    const newTemp = temp > 0 ? Math.max(0, temp - hpDamage) : temp
    let newCurrent = Math.max(0, char.hp.current - overflow)
    // Massive damage (PHB p.197): damage left over after dropping to 0 that equals or exceeds
    // your hit point maximum kills outright
    const massive = char.hp.current > 0 && overflow - char.hp.current >= maxHp

    // Relentless Endurance (half-orc, orc): dropped to 0 but not killed outright, you can drop to 1
    // instead, once per long rest. Asked before anything changes.
    const endurance = classResources.find(r => r.key === 'race:relentless-endurance')
    const canEndure = newCurrent === 0 && char.hp.current > 0 && !massive && !!endurance && endurance.current > 0
    if (canEndure && opts.endurance === undefined) {
      setEnduranceOffer({ amount: total, label: opts.label ?? `Took ${total} damage` })
      return
    }
    const endured = canEndure && opts.endurance === true
    if (endured) newCurrent = 1

    const update: Partial<Character> = { hp: { ...char.hp, temp: newTemp, current: newCurrent }, ...(summons ? { summons } : {}), ...wardUpdate }
    if (endured) update.classResources = { ...(update.classResources ?? char.classResources), 'race:relentless-endurance': endurance!.current - 1 }
    if (massive) update.deathSaves = { successes: 0, failures: 3 }

    // Concentration check on damage (RAW: CON save DC = max(10, damage/2); auto-fail at 0 HP).
    // Damage soaked by temporary HP still counts, and the DC uses the whole hit.
    if (char.concentratingOn && amount > 0) {
      const spellName = content.spells.find(s => s.slug === char.concentratingOn)?.name ?? char.concentratingOn
      if (newCurrent === 0) {
        update.concentratingOn = undefined
      } else {
        setConcCheck({ spellName, dc: Math.max(10, Math.floor(amount / 2)), damage: amount })
      }
    }

    const label = (opts.label ?? `Took ${total} damage`) + wardNote
    offerUndo(endured ? `${label}; Relentless Endurance kept you at 1` : label)
    patch(update)
    // Symbiotic Entity ends when its temporary hit points are gone
    if (temp > 0 && newTemp === 0) endClassForms(d => !!d.tempHp)
  }

  /** Healing and temporary hit points from the Damage box, each undoable */
  function healBy(amount: number) {
    offerUndo(`Healed ${amount}`)
    applyHealing(amount)
  }
  function gainTempHp(amount: number) {
    if (!char) return
    offerUndo(`${amount} temporary hit points`)
    patch({ hp: { ...char.hp, temp: Math.max(char.hp.temp, amount) } })
  }

  /** Adds a condition; one that incapacitates you ends your concentration (PHB p.203) */
  function addCondition(name: string) {
    if (!char) return
    const ends = INCAPACITATING.includes(name) && !!char.concentratingOn
      && !conditionImmunities.some(c => c.toLowerCase() === name.toLowerCase())
    if (ends) {
      const spell = content.spells.find(s => s.slug === char.concentratingOn)?.name ?? char.concentratingOn
      offerUndo(`${name}: your concentration on ${spell} ended`)
    }
    patch({ conditions: [...char.conditions, name], ...(ends ? { concentratingOn: undefined } : {}) })
    // Starry Form and Umbral Form end if you're incapacitated
    if (INCAPACITATING.includes(name) && !conditionImmunities.some(c => c.toLowerCase() === name.toLowerCase())) endClassForms(d => !!d.endsIncapacitated)
  }

  /** Sets the exhaustion level. Exhaustion 4 halves your hit point maximum, so hit points above it
   *  come down; exhaustion 6 is death (PHB p.291), after asking */
  async function setExhaustion(level: number) {
    if (!char) return
    if (level >= 6 && char.exhaustionLevel < 6) {
      if (!(await askConfirm({ title: 'Exhaustion 6', message: `Six levels of exhaustion is death: ${char.name} dies.`, confirmLabel: 'Exhaustion 6', danger: true }))) return
      offerUndo('Exhaustion 6')
      patch({ exhaustionLevel: 6, hp: { ...char.hp, current: 0, temp: 0 }, deathSaves: { successes: 0, failures: 3 }, concentratingOn: undefined })
      return
    }
    const max = maxHpAt(level)
    patch({ exhaustionLevel: level, ...(char.hp.current > max ? { hp: { ...char.hp, current: max } } : {}) })
  }

  // Agonizing Blast: CHA added to each Eldritch Blast beam's damage
  const invocationSlugs = (() => {
    const v = char.featuresChosen.find(f => f.key === 'invocations')?.value
    return v === undefined ? [] : Array.isArray(v) ? v : [v]
  })()
  // Elemental Affinity (Draconic 6): CHA to one damage roll of a spell of the ancestor's damage type
  const affinityType = elementalAffinityType(char, DRACONIC_ANCESTRIES)
  // Radiant Soul (Celestial 6): CHA to one radiant or fire damage roll of a spell
  const radiantSoul = char.classes.some(c => c.classSlug === 'warlock' && c.subclassSlug === 'celestial' && c.level >= 6)
  const withSpellDamageMod = (slug: string, dice: string): string => {
    const spellType = content.spells.find(s => s.slug === slug)?.damage?.type?.toLowerCase()
    if ((affinityType && spellType === affinityType) || (radiantSoul && (spellType === 'radiant' || spellType === 'fire'))) {
      const cha = abilityModFor(effectiveChar, 'cha')
      return cha > 0 ? `${dice} ${formatMod(cha)}` : dice
    }
    if (slug !== 'eldritch-blast' || !invocationSlugs.includes('agonizing-blast')) return dice
    const cha = abilityModFor(effectiveChar, 'cha')
    if (cha === 0) return dice
    const beams = dice.match(/^(\d+)× (.+)$/)
    return beams ? `${beams[1]}× (${beams[2]} ${formatMod(cha)})` : `${dice} ${formatMod(cha)}`
  }

  /** Every attack the character can make right now, worked out once for the Stats tab and the
   *  printed sheet: to hit, damage (with Rage, potions, fighting styles) and what modifies it */
  type AttackRow = {
    key: string
    name: string
    toHit: string
    damage: string
    rider?: string                  // a concentration spell's extra damage against its target
    extra?: Array<{ dice: string; type: string; when?: string }>  // a magic weapon's own extra damage (Flame Tongue)
    sneak?: string                  // Sneak Attack's dice ("3d6"): a finesse or ranged weapon (SNEAK_ATTACK_WHEN)
    notes: string
    tone?: 'attuned' | 'unproficient'
    breath?: { used: number; max: number }  // Dragonborn Breath Weapon: once per short rest, or Fizban's PB per long rest
  }
  // Blessing of the Forge: the weapon or armor it's on has +1 (until the next long rest)
  const forgeIdx = forgeBlessedIndex(char)
  const forgeBlessedItem = forgeIdx !== undefined ? char.equipment[forgeIdx] : undefined
  // `allFeatures`: the attacks features give whatever the fight (the printed sheet's, each saying when)
  const buildAttackRows = (allFeatures: boolean): AttackRow[] => {
    // In Wild Shape you attack with the beast's natural weapons
    if (wildShapeForm) {
      return wildShapeForm.attacks.map((atk, i) => ({
        key: `beast-${i}`, name: atk.name,
        toHit: atk.toHit !== undefined ? formatMod(atk.toHit) : '—',
        damage: atk.damage ? `${atk.damage}${atk.damageType ? ` ${atk.damageType}` : ''}` : '—',
        notes: [`Wild Shape: ${wildShapeForm.name}`, atk.range ?? '', atk.notes ?? ''].filter(Boolean).join(' · '),
      }))
    }
    const rows: AttackRow[] = []
    const rollDice = potionFx.rollBonusDice.map(d => ` ${d}`).join('')
    // Damage a class form adds to hits while it's on: Hexblade's Curse (+PB against its target, weapons
    // and spells) and Symbiotic Entity (1d6 necrotic on melee weapon attacks)
    const formExtra = (melee: boolean, weapon = true): AttackRow['extra'] => [
      ...(formsOn['hexblades-curse'] ? [{ dice: `${pb}`, type: 'damage', when: "vs your Hexblade's Curse target" }] : []),
      ...(formsOn['symbiotic-entity'] && melee && weapon ? [{ dice: '1d6', type: 'necrotic', when: 'Symbiotic Entity' }] : []),
    ]
    const withExtra = (own: AttackRow['extra'], more: AttackRow['extra']) => {
      const all = [...(own ?? []), ...(more ?? [])]
      return all.length ? all : undefined
    }
    const strMod = abilityModFor(effectiveChar, 'str'), dexMod = abilityModFor(effectiveChar, 'dex')
    // Unarmed strike: monk Martial Arts die or Tavern Brawler's d4, otherwise a flat 1
    const monkLevel = char.classes.find(c => c.classSlug === 'monk')?.level ?? 0
    const tavernBrawler = featSlugs.includes('tavern-brawler')
    const unarmedDie = monkLevel ? (monkLevel >= 17 ? '1d10' : monkLevel >= 11 ? '1d8' : monkLevel >= 5 ? '1d6' : '1d4') : tavernBrawler ? '1d4' : '1'
    const atkMod = monkLevel ? Math.max(strMod, dexMod) : strMod
    const rageUnarmed = raging && barbarianLevel > 0 && strMod >= atkMod ? rageDamage : 0
    rows.push({
      key: 'unarmed', name: 'Unarmed Strike', toHit: formatMod(atkMod + pb) + rollDice,
      // A flat 1 + modifier is shown as its total (STR 8 → "0", not "1 -1")
      damage: (unarmedDie === '1' ? `${Math.max(0, 1 + atkMod + rageUnarmed)}` : `${unarmedDie}${atkMod + rageUnarmed !== 0 ? ` ${formatMod(atkMod + rageUnarmed)}` : ''}`) + ' bludgeoning',
      notes: [monkLevel ? `Monk ${unarmedDie.slice(1)}` : tavernBrawler ? 'Tavern Brawler' : '', rageUnarmed ? `Rage +${rageUnarmed}` : ''].filter(Boolean).join(' · '),
      extra: withExtra(undefined, formExtra(true)),
    })
    // A race's natural weapons (claws, horns, a bite): unarmed strikes with their own damage. A monk's
    // Martial Arts die is used when it's bigger; a dhampir's bite adds CON instead of STR.
    const dieSize = (d: string) => Number(d.match(/d(\d+)/)?.[1] ?? 1)
    for (const nw of raceDef?.naturalWeapons ?? []) {
      const mod = nw.ability ? abilityModFor(effectiveChar, nw.ability) : atkMod
      const monkDie = monkLevel > 0 && dieSize(unarmedDie) > dieSize(nw.damage)
      const rage = raging && barbarianLevel > 0 && !nw.ability && strMod >= atkMod ? rageDamage : 0
      rows.push({
        key: `natural-${nw.name}`, name: nw.name, toHit: formatMod(mod + pb) + rollDice,
        damage: `${monkDie ? unarmedDie : nw.damage}${mod + rage !== 0 ? ` ${formatMod(mod + rage)}` : ''} ${nw.damageType}`,
        notes: [`${raceDef?.name ?? 'Race'}: natural weapon`, monkDie ? `Monk ${unarmedDie.slice(1)}` : '', rage ? `Rage +${rage}` : ''].filter(Boolean).join(' · '),
      })
    }
    if (featSlugs.includes('dragon-hide')) {
      rows.push({ key: 'dragon-hide', name: 'Claws (Dragon Hide)', toHit: formatMod(strMod + pb) + rollDice, damage: `1d4 ${formatMod(strMod)} slashing`, notes: 'Natural weapon' })
    }
    // Weapons features give: Psychic Blades, Form of the Beast, the Armorer's, the astral arms, armor spikes
    rows.push(...featureAttackRows(effectiveChar, {
      raging: raging && barbarianLevel > 0, rageDamage, beastForm, astralArms, bodyArmor: !!bodyArmorType,
      rollDice, rider: concRider, all: allFeatures,
    }))
    const styles = fightingStyles(char)
    const equippedWeaponCount = char.equipment.filter(e => e.equipped && resolveWeapon(e, content.items)).length
    const offIdx = offHandWeapon(char, content.items)
    char.equipment.forEach((item, idx) => {
      if (!item.equipped) return
      const ws = resolveWeapon(item, content.items)
      if (!ws) return
      // Bloodrage Greataxe's +2 at half your hit points or fewer
      const magicCtx = { hp: char.hp.current, maxHp, forgeBlessed: item === forgeBlessedItem }
      const bonus = magicBonus(item, artificerLevel, content.items, magicCtx)
      // Dueling: a one-handed melee weapon and no other weapon held
      const dueling = styles.has('dueling') && !ws.ranged && !ws.twoHanded && item.slot !== 'both' && item.slot !== 'dual' && equippedWeaponCount === 1
      const pw = potionWeaponMods(item.name)
      // A magic weapon: a bonus, an infusion, or a magic item's own entry (Battle Ready)
      const use = weaponUseOf(profChar, item, content.items, bonus)
      const proficient = use.proficient
      const ability = weaponAbility(effectiveChar, ws, bonus, use)
      // Rage adds to melee attacks made with Strength
      const usesStr = !ws.ranged && !ability.label && (!(ws.finesse || isMonkWeapon(char, ws, use.base)) || strMod >= dexMod)
      const rageBonus = raging && barbarianLevel > 0 && usesStr ? rageDamage : 0
      // Song of Victory (Bladesinging 14): INT to melee weapon damage while Bladesong lasts
      const songBonus = songOfVictory && !ws.ranged ? songOfVictory : 0
      const atk = weaponAttackBonus(effectiveChar, ws, proficient ? pb : 0, bonus, use) + pw.bonus
      const dmgMod = weaponDamageMod(effectiveChar, ws, bonus, use) + (dueling ? 2 : 0) + pw.bonus + rageBonus + songBonus
      // A monk weapon rolls the Martial Arts die when it's bigger than its own
      const dice = monkWeaponDamage(char, ws, use.base)
      const sneak = ws.damage !== '—' ? sneakAttackOn(char, ws) : undefined
      rows.push({
        key: `weapon-${idx}`, name: item.name,
        toHit: formatMod(atk) + pw.attackDice,
        damage: ws.damage === '—' ? '—' : `${dice.damage}${dmgMod !== 0 ? ` ${formatMod(dmgMod)}` : ''}${pw.damageDice} ${ws.damageType}`,
        rider: concRider && ws.damage !== '—' ? concRider.dice : undefined,
        extra: withExtra(weaponExtraDamage(item, content.items, ws, magicCtx), ws.damage !== '—' ? formExtra(!ws.ranged) : undefined),
        sneak,
        notes: [
          proficient ? '' : '⚠ Not proficient',
          ws.heavy && raceDef?.size === 'Small' ? '⚠ Disadvantage (heavy, you are Small)' : '',
          ws.finesse ? 'Finesse' : '',
          isMonkWeapon(char, ws, use.base) ? (dice.martialArts ? `Monk weapon (Martial Arts ${dice.damage.slice(1)})` : 'Monk weapon') : '',
          magicCtx.forgeBlessed ? 'Blessing of the Forge' : '',
          ability.label ?? '',
          // Range (normal/long), a thrown melee weapon's, reach, loading
          ws.range ? `${ws.thrown && !ws.ranged ? 'Thrown' : 'Range'} ${ws.range} ft` : ws.ranged ? 'Ranged' : '',
          ws.reach ? 'Reach 10 ft' : '',
          ws.loading ? 'Loading' : '',
          ws.reload ? `Reload (${ws.reload} shots)` : '',
          ws.burstFire ? 'Burst fire: 10-ft cube, DC 15 DEX, 10 shots' : '',
          ws.versatile ? `Versatile (${ws.versatile})` : '',
          bonus ? `Magic +${bonus}` : '',
          weaponMagicOf(item, content.items, magicCtx).note ?? '',
          ws.ranged && styles.has('archery') ? 'Archery +2' : '',
          dueling ? 'Dueling +2 dmg' : '',
          rageBonus ? `Rage +${rageBonus}` : '',
          songBonus ? `Song of Victory +${songBonus}` : '',
          styles.has('great-weapon') && !ws.ranged && (ws.twoHanded || ws.versatile) ? `Great Weapon Fighting: reroll 1s and 2s${ws.twoHanded ? '' : ' when two-handed'}` : '',
          pw.bonus ? `Oil of Sharpness +${pw.bonus}` : '',
          item.attuned ? '✦ Attuned' : '',
          concRider ? `${concRider.label} target` : '',
        ].filter(Boolean).join(' · '),
        tone: item.attuned ? 'attuned' : !proficient ? 'unproficient' : undefined,
      })
      // Two-Weapon Fighting: the bonus-action attack with the off-hand weapon. No ability modifier to
      // its damage unless it's negative, or with the fighting style; the magic bonus and Rage still add.
      if (idx === offIdx && ws.damage !== '—') {
        const twfStyle = styles.has('two-weapon')
        const offMod = (twfStyle ? ability.mod : Math.min(0, ability.mod)) + bonus + pw.bonus + rageBonus + songBonus
        rows.push({
          key: `offhand-${idx}`, name: `${item.name} (off-hand)`,
          toHit: formatMod(atk) + pw.attackDice,
          damage: `${dice.damage}${offMod !== 0 ? ` ${formatMod(offMod)}` : ''}${pw.damageDice} ${ws.damageType}`,
          rider: concRider ? concRider.dice : undefined,
          extra: withExtra(weaponExtraDamage(item, content.items, ws, magicCtx), formExtra(!ws.ranged)),
          sneak,
          notes: [
            'Bonus action, after attacking with your other hand',
            twfStyle ? 'Two-Weapon Fighting style' : ability.mod > 0 ? `No ${formatMod(ability.mod)} to damage (Two-Weapon Fighting)` : '',
            bonus ? `Magic +${bonus}` : '',
            rageBonus ? `Rage +${rageBonus}` : '',
            proficient ? '' : '⚠ Not proficient',
          ].filter(Boolean).join(' · '),
          tone: item.attuned ? 'attuned' : !proficient ? 'unproficient' : undefined,
        })
      }
    })
    if (spellClassSlug) {
      rows.push({
        key: 'spell-attack', name: 'Spell Attack',
        toHit: formatMod(spellAttackBonus(effectiveChar, spellClassSlug, content) + itemBonuses.spellAttackBonus) + rollDice,
        damage: 'varies by spell',
        rider: concRider && !concRider.weaponOnly ? concRider.dice : undefined,
        extra: withExtra(undefined, formExtra(false, false)),
        notes: `Save DC ${spellSaveDC(effectiveChar, spellClassSlug, content) + itemBonuses.spellDCBonus}`,
      })
    }
    // Starry Form's Archer: a luminous arrow when you take the form, then a bonus action each turn
    if (starryConstellation === 'archer') {
      rows.push({
        key: 'starry-archer', name: 'Luminous Arrow',
        toHit: formatMod(spellAttackBonus(effectiveChar, 'druid', content) + itemBonuses.spellAttackBonus) + rollDice,
        damage: `${starryRoll} radiant`,
        rider: concRider && !concRider.weaponOnly ? concRider.dice : undefined,
        notes: 'Starry Form (Archer) · bonus action · ranged spell attack · 60 ft',
      })
    }
    if (char.raceSlug === 'dragonborn') {
      const choice = char.featuresChosen.find(fc => fc.key === 'dragonborn-ancestry')
      const dragon = typeof choice?.value === 'string' ? DRACONIC_ANCESTRIES.find(d => d.slug === choice.value) : undefined
      if (dragon) {
        const charLevel = totalLevel(char)
        const used = char.classResources['breath-weapon-used'] ?? 0
        const dc = 8 + abilityModFor(effectiveChar, 'con') + pb
        rows.push(breath ? {
          // Fizban's: in place of one attack, a DEX save, 1d10 more at 5th, 11th and 17th, PB uses a long rest
          key: 'breath', name: 'Breath Weapon',
          toHit: `DC ${dc} DEX save`,
          damage: `${charLevel >= 17 ? 4 : charLevel >= 11 ? 3 : charLevel >= 5 ? 2 : 1}d10 ${dragon.damageType.toLowerCase()}`,
          notes: `${breath.shape} · ${dragon.name} dragon · replaces one attack · ${pb}/LR`,
          breath: { used, max: pb },
        } : {
          key: 'breath', name: 'Breath Weapon',
          toHit: `DC ${dc} ${dragon.saveType} save`,
          damage: `${charLevel >= 16 ? '5d6' : charLevel >= 11 ? '4d6' : charLevel >= 6 ? '3d6' : '2d6'} ${dragon.damageType.toLowerCase()}`,
          notes: `${dragon.breathShape} · ${dragon.name} dragon · 1/SR`,
          breath: { used, max: 1 },
        })
      }
    }
    return rows
  }
  const attackRows = buildAttackRows(false)
  const printAttackRows = buildAttackRows(true)

  /** Summon the Arms of the Astral Self: a bonus action and 1 ki, for 10 minutes (a rest ends them) */
  const startAstralArms = () => {
    const ki = classResources.find(r => r.key === 'ki-points')
    if (!ki || ki.current < 1) return
    patch({ classResources: { ...char.classResources, 'ki-points': ki.current - 1 } })
    setAstralArms(true)
  }

  /** Take a beast form: spends a Wild Shape use. You keep your own INT, WIS and CHA. */
  const enterWildShape = (b: Beast | { name: string; hp: number; ac: number; speed: number }) => {
    const use = classResources.find(r => r.key === 'wild-shape')
    const beast = 'slug' in b ? b : null
    const cost = beast?.elemental ? 2 : 1   // Elemental Wild Shape takes both uses
    if (!use || (use.max !== null && use.current < cost)) return
    const form: Summon = {
      id: Math.random().toString(36).slice(2, 10),
      name: b.name, templateKey: 'wild-shape',
      hp: { current: b.hp, max: b.hp }, ac: b.ac, speed: b.speed,
      ...(beast ? { abilityScores: { str: beast.str, dex: beast.dex, con: beast.con, int: char.abilityScores.int, wis: char.abilityScores.wis, cha: char.abilityScores.cha } } : {}),
      saveProficiencies: [], immunities: beast?.immunities ?? [], resistances: beast?.resistances ?? [],
      attacks: beast ? beast.attacks.map(a => ({ name: a.name, toHit: a.toHit, damage: a.damage, damageType: a.damageType, range: 'Melee', notes: a.notes ?? '' })) : [],
      abilities: beast ? beast.traits : [],
      notes: beast?.otherSpeeds ? `Also ${beast.otherSpeeds}` : '',
    }
    patch({
      summons: [...char.summons.filter(s => s.templateKey !== 'wild-shape'), form],
      ...(use.max !== null ? { classResources: { ...char.classResources, 'wild-shape': use.current - cost } } : {}),
    })
    // Using Wild Shape again ends Starry Form and Symbiotic Entity
    endClassForms(d => !!d.notInBeastForm)
  }
  const revertWildShape = () => patch({ summons: char.summons.filter(s => s.templateKey !== 'wild-shape') })

  /** Start raging: spends a Rage, and ends concentration (a raging barbarian can't concentrate or cast) */
  const startRage = async () => {
    const rage = classResources.find(r => r.key === 'rage-uses')
    if (!rage || (rage.max !== null && rage.current <= 0)) return
    if (char.concentratingOn) {
      const conc = content.spells.find(s => s.slug === char.concentratingOn)?.name ?? char.concentratingOn
      if (!(await askConfirm({ title: 'Start Raging?', message: `Raging ends your concentration on ${conc}.`, confirmLabel: 'Rage' }))) return
    }
    patch({
      ...(rage.max !== null ? { classResources: { ...char.classResources, 'rage-uses': rage.current - 1 } } : {}),
      concentratingOn: undefined,
    })
    setRaging(true)
  }

  /** Start a Bladesong: spends one of its uses (a minute; a rest ends it) */
  const startBladesong = () => {
    const use = classResources.find(r => r.key === 'bladesong')
    if (!use || use.current <= 0) return
    patch({ classResources: { ...char.classResources, bladesong: use.current - 1 } })
    setBladesong(true)
  }

  // Class forms the character has (classForms.ts), started from the Status card
  const formsAvailable = classFormsOf(char)
  /** Start a class form with its options: spends its use or points (one a benefit for Revelation in
   *  Flesh) and gives its temporary hit points. One taking a Wild Shape use can't start in a beast form. */
  const startClassForm = (key: string, options: string[] = []) => {
    const f = formsAvailable.find(x => x.def.key === key)
    if (!f || (f.def.notInBeastForm && wildShapeForm) || (f.def.pick && !options.length)) return
    const cost = formCost(f.def, options)
    const use = classResources.find(r => r.key === f.def.cost.resource)
    if (!use || (use.max !== null && use.current < cost)) return
    const temp = f.def.tempHp?.(f.classLevel) ?? 0
    patch({
      ...(use.max !== null ? { classResources: { ...char.classResources, [use.key]: use.current - cost } } : {}),
      ...(temp > char.hp.temp ? { hp: { ...char.hp, temp } } : {}),
    })
    setClassForms(prev => ({ ...prev, [key]: options }))
  }
  /** Changes a form's options while it's on (Twinkling Constellations: a new constellation each turn) */
  const changeClassForm = (key: string, options: string[]) => setClassForms(prev => prev[key] ? { ...prev, [key]: options } : prev)
  function endClassForms(which: (def: (typeof CLASS_FORMS)[number]) => boolean = () => true) {
    setClassForms(prev => Object.fromEntries(Object.entries(prev).filter(([k]) => { const d = CLASS_FORMS.find(x => x.key === k); return !d || !which(d) })))
  }
  const endClassForm = (key: string) => endClassForms(d => d.key === key)

  /** Arcane Ward (Abjuration 2): casting an abjuration spell of 1st level or higher makes the ward at
   *  full strength the first time after a long rest, and after that restores 2 HP per spell level */
  const arcaneWardAfterCast = (spell: { school: string }, level: number): Partial<Character> => {
    const ward = classResources.find(r => r.key === 'arcane-ward')
    if (!ward || ward.max === null || level < 1 || spell.school.toLowerCase() !== 'abjuration') return {}
    const made = char.classResources['arcane-ward'] !== undefined
    return { classResources: { ...char.classResources, 'arcane-ward': made ? Math.min(ward.max, ward.current + 2 * level) : ward.max } }
  }

  return {
    ready: true as const,
    raging,
    setRaging,
    bladesong,
    setBladesong,
    startBladesong,
    classForms: formsOn,
    formsAvailable,
    startClassForm,
    changeClassForm,
    endClassForm,
    endClassForms,
    starryChalice,
    arcaneWardAfterCast,
    spellsOnYou,
    toggleSpellOnYou,
    setSpellsOnYou,
    blessed,
    setBlessed,
    barbarianLevel,
    rageDamage,
    concRider,
    startRage,
    recoverSlots,
    setRecoverSlots,
    songOfRestRoll,
    setSongOfRestRoll,
    wildShapeForm,
    enterWildShape,
    revertWildShape,
    applyHealing,
    attackRows,
    printAttackRows,
    skillTotal,
    skillBonuses,
    beastForm,
    setBeastForm,
    astralArms,
    setAstralArms,
    startAstralArms,
    forgeBlessedItem,
    withSpellDamageMod,
    attuneMax,
    id,
    content,
    char,
    setChar,
    loadError,
    setLoadError,
    tab,
    setTab,
    spellFilter,
    setSpellFilter,
    itemFilter,
    setItemFilter,
    addItemSlug,
    setAddItemSlug,
    addSpellSlug,
    setAddSpellSlug,
    addWeaponSlug,
    setAddWeaponSlug,
    addArmorSlug,
    setAddArmorSlug,
    addPanel,
    setAddPanel,
    addPanelSearch,
    setAddPanelSearch,
    ritualSearch,
    setRitualSearch,
    spellBrowserSearch,
    setSpellBrowserSearch,
    spellBrowserLevel,
    setSpellBrowserLevel,
    browserSelectedSpell,
    setBrowserSelectedSpell,
    showSpellLibrary,
    setShowSpellLibrary,
    castHighlight,
    setCastHighlight,
    selectedSpellKey,
    setSelectedSpellKey,
    expandedInventoryItem,
    setExpandedInventoryItem,
    inventorySearch,
    setInventorySearch,
    saveFlash,
    saveFailed,
    conflict,
    resolveConflict,
    recovered,
    setRecovered,
    retrySave,
    setSaveFlash,
    journeyOpen,
    setJourneyOpen,
    openFeatures,
    setOpenFeatures,
    allFeaturesOpen,
    setAllFeaturesOpen,
    damageInput,
    damageType,
    setDamageType,
    damageMagical,
    damageFromSpell,
    setDamageFromSpell,
    setDamageMagical,
    enduranceOffer,
    setEnduranceOffer,
    setDamageInput,
    txAmount,
    setTxAmount,
    txCoin,
    setTxCoin,
    txNote,
    setTxNote,
    purseFloats,
    setPurseFloats,
    ledgerOpen,
    setLedgerOpenState,
    setLedgerOpen,
    tabsAnchor,
    healInput,
    setHealInput,
    shortRestOpen,
    setShortRestOpen,
    shortRestDice,
    setShortRestDice,
    shortRestRolls,
    setShortRestRolls,
    longRestOpen,
    setLongRestOpen,
    longRestChargeRolls,
    setLongRestChargeRolls,
    askConfirm,
    confirmDialog,
    profEditing,
    setProfEditing,
    newToolText,
    setNewToolText,
    newLangText,
    setNewLangText,
    infuseResistType,
    setInfuseResistType,
    pipFx,
    setPipFx,
    concCheck,
    setConcCheck,
    activeSummonId,
    setActiveSummonId,
    newSummonForm,
    setNewSummonForm,
    addFeatOpen,
    setAddFeatOpen,
    addFeatSearch,
    setAddFeatSearch,
    spellTabClass,
    setSpellTabClass,
    addFeatPending,
    setAddFeatPending,
    addFeatAbility,
    setAddFeatAbility,
    addFeatApplyAsi,
    setAddFeatApplyAsi,
    addFeatClass,
    addFeatKey,
    setAddFeatKey,
    addFeatLocked,
    setAddFeatLocked,
    setAddFeatClass,
    addFeatGrants,
    setAddFeatGrants,
    newResourceName,
    setNewResourceName,
    newResourceMax,
    setNewResourceMax,
    newResourceRecharge,
    setNewResourceRecharge,
    addResourceOpen,
    setAddResourceOpen,
    drinkingIdx,
    setDrinkingIdx,
    drinkRoll,
    setDrinkRoll,
    drinkChoice,
    setDrinkChoice,
    drinkFailedSave,
    setDrinkFailedSave,
    saveFlashTimer,
    charRef,
    diskSaveTimer,
    save,
    saveToFile,
    setRecent,
    dying,
    backfilledId,
    findOpen,
    setFindOpen,
    findQuery,
    setFindQuery,
    findIndex,
    setFindIndex,
    tabsPinned,
    setTabsPinned,
    undo,
    setUndo,
    offerUndo,
    patch,
    level,
    pb,
    featSlugs,
    featBonuses,
    featArmor,
    artificerLevel,
    itemBonuses,
    running,
    potionFx,
    potionScoreOverrides,
    potionWeaponMods,
    effectiveChar,
    raceDef,
    effectiveCharSkills,
    freeSpells,
    spellEntryAbility,
    subraceOpts,
    landDruid,
    baseMaxHp,
    maxHp,
    conditionsWithout,
    endPotion,
    potionsAfterRest,
    mediumDexCap,
    armorAc,
    armorAcSource,
    stealthDisadv,
    ac,
    acSource,
    initiative,
    passive,
    passiveInvestigation,
    passiveInsight,
    raceSpeed,
    wornArmor,
    bodyArmorType,
    shieldWorn,
    monkMovement,
    fastMovement,
    walkSpeed,
    speed,
    potionSpeedNotes,
    raceSpeedNotes,
    classSpeedNotes,
    classDefs,
    saveTotal,
    skillAdvantages,
    breathRecharge,
    sneakDice,
    paladinAura,
    attuned,
    skillInfo,
    skillBaseProf,
    skillBaseExpert,
    skillChanged,
    resetSkill,
    resetAllSkills,
    abilityBase,
    abilitiesChanged,
    resetAllAbilities,
    saveBase,
    savesChanged,
    resetSave,
    resetAllSaves,
    classResources,
    resourceTracker,
    featureAnchor,
    resourceAnchor,
    resourcesAt,
    jumpToFeature,
    featureTrackers,
    featureText,
    isMulticlassCaster,
    multiclassMaxes,
    jackOfAllTrades,
    resistances,
    spellClass,
    spellClassSlug,
    TABS,
    selectTab,
    hpPct,
    hpBarColor,
    hpTextColor,
    quickN,
    quickValid,
    quickAfterDamage,
    quickAfterHeal,
    applyDamage,
    takeQuickDamage,
    healBy,
    gainTempHp,
    addCondition,
    setExhaustion,
    quickHit,
    conditionFx,
    conditionImmunities,
    saveMarks,
    checkMarks,
    attackMark,
    speedSource,
    grantedProfs,
    profChar,
    maxHpAt,
  }
}

export type SheetModel = Extract<ReturnType<typeof useSheetModel>, { ready: true }>
