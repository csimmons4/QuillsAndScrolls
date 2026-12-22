import { useState, useEffect, useId, isValidElement, cloneElement, type ReactElement } from 'react'
import { HomebrewStore } from '../storage/localStore'
import { loadHomebrewFromDisk, saveHomebrewEntry, deleteHomebrewEntry, problemText, HomebrewCategory } from '../storage/charApi'
import { exportHomebrew, importHomebrew, stableJson } from '../storage/ioFile'
import { useContent } from '../content/ContentProvider'
import type { SpellDef } from '../content/loaders'

type Category = 'items' | 'spells' | 'feats' | 'races' | 'classes' | 'backgrounds'

const CATEGORY_LABELS: Record<Category, string> = {
  items: 'Items', spells: 'Spells', feats: 'Feats', races: 'Races', classes: 'Classes', backgrounds: 'Backgrounds',
}
const CATEGORY_SINGULAR: Record<Category, string> = {
  items: 'Item', spells: 'Spell', feats: 'Feat', races: 'Race', classes: 'Class', backgrounds: 'Background',
}

const SKILLS = [
  'acrobatics','animal-handling','arcana','athletics','deception',
  'history','insight','intimidation','investigation','medicine',
  'nature','perception','performance','persuasion','religion',
  'sleight-of-hand','stealth','survival',
] as const
type Skill = typeof SKILLS[number]
const SKILL_LABELS: Record<Skill, string> = {
  'acrobatics': 'Acrobatics', 'animal-handling': 'Animal Handling', 'arcana': 'Arcana',
  'athletics': 'Athletics', 'deception': 'Deception', 'history': 'History',
  'insight': 'Insight', 'intimidation': 'Intimidation', 'investigation': 'Investigation',
  'medicine': 'Medicine', 'nature': 'Nature', 'perception': 'Perception',
  'performance': 'Performance', 'persuasion': 'Persuasion', 'religion': 'Religion',
  'sleight-of-hand': 'Sleight of Hand', 'stealth': 'Stealth', 'survival': 'Survival',
}

const RARITIES = ['Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact']
const ITEM_TYPES = ['Wondrous Item', 'Weapon', 'Armor', 'Ring', 'Rod', 'Staff', 'Wand', 'Potion', 'Scroll', 'Shield', 'Ammunition', 'Gear']
const DAMAGE_TYPES = ['acid','bludgeoning','cold','fire','force','lightning','necrotic','piercing','poison','psychic','radiant','slashing','thunder']
const SCHOOLS = ['Abjuration','Conjuration','Divination','Enchantment','Evocation','Illusion','Necromancy','Transmutation']
const SPELL_LEVELS = ['Cantrip (0)','1st','2nd','3rd','4th','5th','6th','7th','8th','9th']
const ABILITY_KEYS = ['str','dex','con','int','wis','cha'] as const
const ABILITY_LABELS: Record<string, string> = { str:'STR', dex:'DEX', con:'CON', int:'INT', wis:'WIS', cha:'CHA' }
const SIZES = ['Tiny','Small','Medium','Small or Medium','Large','Huge','Gargantuan']
const HIT_DIES = ['4','6','8','10','12']
const SAVE_KEYS = ['str','dex','con','int','wis','cha']
const CLASS_SLUGS = ['artificer','barbarian','bard','cleric','druid','fighter','monk','paladin','ranger','rogue','sorcerer','warlock','wizard']

function autoSlug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

// ─── Shared UI primitives ──────────────────────────────────────────────────

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  // A single control (input, select, textarea, NumInput) gets the label pointed at it
  const id = useId()
  const single = isValidElement(children) && (typeof children.type !== 'string' || ['input', 'select', 'textarea'].includes(children.type))
  return (
    <div>
      <label className="label" htmlFor={single ? id : undefined}>{label}</label>
      {hint && <p className="text-[11px] text-parchment-400 mb-1">{hint}</p>}
      {single ? cloneElement(children as ReactElement<{ id?: string }>, { id }) : children}
    </div>
  )
}

/** The entry's ID ("slug"): made from the name when saved (empty `value` = automatic), shown small,
 *  editable on request. An existing entry keeps its ID when renamed. */
function SlugField({ value, name, onChange }: { value: string; name: string; onChange: (v: string) => void }) {
  const [editing, setEditing] = useState(false)
  if (editing) return (
    <Field label="ID" hint="Matches this entry to characters and the reference data. Homebrew with the same ID as official content replaces it.">
      <input className="input font-mono text-sm" value={value} onChange={e => onChange(e.target.value)} autoFocus />
    </Field>
  )
  return (
    <p className="text-[11px] text-parchment-500 -mt-2">
      ID <code className="font-mono text-parchment-600">{value || autoSlug(name) || '—'}</code>{' '}
      <button type="button" className="underline hover:text-parchment-800" onClick={() => { if (!value) onChange(autoSlug(name)); setEditing(true) }}>change</button>
    </p>
  )
}

function Section({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div className="border border-parchment-200 rounded-lg overflow-hidden">
      <button type="button" onClick={onToggle}
        className="w-full flex items-center justify-between px-3 py-2 bg-parchment-50 hover:bg-parchment-100 text-left">
        <span className="text-xs font-bold text-parchment-700 uppercase tracking-wider">{title}</span>
        <span className="text-parchment-400 text-xs">{open ? '▲' : '▼'}</span>
      </button>
      {open && <div className="px-3 py-3 space-y-3">{children}</div>}
    </div>
  )
}

function NumInput({ value, onChange, placeholder, min, max, id }: { value: string; onChange: (v: string) => void; placeholder?: string; min?: number; max?: number; id?: string }) {
  return (
    <input type="number" id={id} className="input w-24 text-sm" value={value} min={min} max={max}
      placeholder={placeholder ?? '0'} onChange={e => onChange(e.target.value)} />
  )
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer select-none">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="text-sm text-parchment-700">{label}</span>
    </label>
  )
}

function SkillPicker({ label, selected, onChange, disabledSkills }: {
  label: string; selected: string[]; onChange: (v: string[]) => void; disabledSkills?: string[]
}) {
  const toggle = (s: string) => {
    onChange(selected.includes(s) ? selected.filter(x => x !== s) : [...selected, s])
  }
  return (
    <div>
      <label className="label">{label}</label>
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 mt-1">
        {SKILLS.map(s => {
          const disabled = disabledSkills?.includes(s)
          return (
            <label key={s} className={`flex items-center gap-1.5 text-sm cursor-pointer ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}>
              <input type="checkbox" disabled={disabled} checked={selected.includes(s)}
                onChange={() => !disabled && toggle(s)} />
              <span>{SKILL_LABELS[s]}</span>
            </label>
          )
        })}
      </div>
    </div>
  )
}

// ─── Item Form ─────────────────────────────────────────────────────────────

interface ItemFormState {
  slug: string; name: string; type: string; rarity: string; attunement: boolean
  description: string; cost: string; weight: string
  // weapon
  showWeaponStats: boolean
  wsDamageDie: string; wsDamageType: string
  wsFinesse: boolean; wsRanged: boolean; wsTwoHanded: boolean; wsLight: boolean; wsVersatile: string
  wsHeavy: boolean; wsReach: boolean; wsThrown: boolean; wsLoading: boolean; wsAmmunition: boolean; wsRange: string
  weaponBonus: string
  extraDamage: Array<{ dice: string; type: string; when: string }>
  // armor
  showArmorStats: boolean
  asAcBase: string; asType: string; asStealthDisadvantage: boolean; asMinStrength: string
  // passive bonuses
  acBonus: string; savingThrowBonus: string; abilityCheckBonus: string
  spellDCBonus: string; spellAttackBonus: string
  // ability score mods
  abBonusStr: string; abBonusDex: string; abBonusCon: string
  abBonusInt: string; abBonusWis: string; abBonusCha: string
  abOverrideStr: string; abOverrideDex: string; abOverrideCon: string
  abOverrideInt: string; abOverrideWis: string; abOverrideCha: string
  // granted abilities
  grantedSkillProficiencies: string[]; grantedSkillExpertise: string[]
  grantedResistances: string; grantedImmunities: string; grantedConditionImmunities: string
}

function emptyItemForm(): ItemFormState {
  return {
    slug: '', name: '', type: 'Wondrous Item', rarity: 'Common', attunement: false,
    description: '', cost: '', weight: '',
    showWeaponStats: false,
    wsDamageDie: '1d6', wsDamageType: 'slashing',
    wsFinesse: false, wsRanged: false, wsTwoHanded: false, wsLight: false, wsVersatile: '',
    wsHeavy: false, wsReach: false, wsThrown: false, wsLoading: false, wsAmmunition: false, wsRange: '',
    weaponBonus: '', extraDamage: [],
    showArmorStats: false,
    asAcBase: '', asType: 'light', asStealthDisadvantage: false, asMinStrength: '',
    acBonus: '', savingThrowBonus: '', abilityCheckBonus: '', spellDCBonus: '', spellAttackBonus: '',
    abBonusStr:'',abBonusDex:'',abBonusCon:'',abBonusInt:'',abBonusWis:'',abBonusCha:'',
    abOverrideStr:'',abOverrideDex:'',abOverrideCon:'',abOverrideInt:'',abOverrideWis:'',abOverrideCha:'',
    grantedSkillProficiencies: [], grantedSkillExpertise: [],
    grantedResistances: '', grantedImmunities: '', grantedConditionImmunities: '',
  }
}

function deserializeItem(entry: Record<string, unknown>): ItemFormState {
  const ws = entry.weaponStats as Record<string, unknown> | undefined
  const as_ = entry.armorStats as Record<string, unknown> | undefined
  const abBonus = (entry.abilityScoreBonus as Record<string, number>) ?? {}
  const abOverride = (entry.abilityScoreOverride as Record<string, number>) ?? {}
  const s = (k: unknown) => String(k ?? '')
  return {
    slug: s(entry.slug), name: s(entry.name), type: s(entry.type) || 'Wondrous Item',
    rarity: s(entry.rarity) || 'Common', attunement: Boolean(entry.attunement),
    description: s(entry.description), cost: s(entry.cost ?? ''), weight: s(entry.weight ?? ''),
    showWeaponStats: !!ws,
    wsDamageDie: s(ws?.damage ?? ws?.damageDie ?? '1d6'), wsDamageType: s(ws?.damageType ?? 'slashing'),
    wsFinesse: Boolean(ws?.finesse), wsRanged: Boolean(ws?.ranged),
    wsTwoHanded: Boolean(ws?.twoHanded), wsLight: Boolean(ws?.light), wsVersatile: s(ws?.versatile ?? ''),
    wsHeavy: Boolean(ws?.heavy), wsReach: Boolean(ws?.reach), wsThrown: Boolean(ws?.thrown),
    wsLoading: Boolean(ws?.loading), wsAmmunition: Boolean(ws?.ammunition), wsRange: s(ws?.range ?? ''),
    weaponBonus: s(entry.weaponBonus ?? ''),
    extraDamage: ((entry.extraDamage as Array<{ dice: string; type?: string; when?: string }>) ?? []).map(x => ({ dice: x.dice, type: x.type ?? '', when: x.when ?? '' })),
    showArmorStats: !!as_,
    asAcBase: s(as_?.acBase ?? ''), asType: s(as_?.type ?? 'light'),
    asStealthDisadvantage: Boolean(as_?.stealthDisadvantage), asMinStrength: s(as_?.minStrength ?? ''),
    acBonus: s(entry.acBonus ?? ''), savingThrowBonus: s(entry.savingThrowBonus ?? ''),
    abilityCheckBonus: s(entry.abilityCheckBonus ?? ''),
    spellDCBonus: s(entry.spellDCBonus ?? ''), spellAttackBonus: s(entry.spellAttackBonus ?? ''),
    abBonusStr: s(abBonus.str ?? ''), abBonusDex: s(abBonus.dex ?? ''), abBonusCon: s(abBonus.con ?? ''),
    abBonusInt: s(abBonus.int ?? ''), abBonusWis: s(abBonus.wis ?? ''), abBonusCha: s(abBonus.cha ?? ''),
    abOverrideStr: s(abOverride.str ?? ''), abOverrideDex: s(abOverride.dex ?? ''), abOverrideCon: s(abOverride.con ?? ''),
    abOverrideInt: s(abOverride.int ?? ''), abOverrideWis: s(abOverride.wis ?? ''), abOverrideCha: s(abOverride.cha ?? ''),
    grantedSkillProficiencies: (entry.grantedSkillProficiencies as string[]) ?? [],
    grantedSkillExpertise: (entry.grantedSkillExpertise as string[]) ?? [],
    grantedResistances: ((entry.grantedResistances as string[]) ?? []).join(', '),
    grantedImmunities: ((entry.grantedImmunities as string[]) ?? []).join(', '),
    grantedConditionImmunities: ((entry.grantedConditionImmunities as string[]) ?? []).join(', '),
  }
}

function serializeItem(f: ItemFormState): Record<string, unknown> {
  const slug = f.slug || autoSlug(f.name)
  const n = (s: string) => { const v = parseInt(s); return isNaN(v) ? undefined : v }
  const entry: Record<string, unknown> = {
    slug, name: f.name, type: f.type, rarity: f.rarity, attunement: f.attunement,
    description: f.description, source: { site: 'homebrew', license: 'homebrew', url: '' },
  }
  if (f.cost) entry.cost = f.cost
  if (f.weight) entry.weight = parseFloat(f.weight) || undefined
  if (f.showWeaponStats && f.wsDamageDie && f.wsDamageType) {
    const ws: Record<string, unknown> = { damage: f.wsDamageDie, damageType: f.wsDamageType, label: f.name }
    if (f.wsFinesse) ws.finesse = true
    if (f.wsRanged) ws.ranged = true
    if (f.wsTwoHanded) ws.twoHanded = true
    if (f.wsLight) ws.light = true
    if (f.wsVersatile) ws.versatile = f.wsVersatile
    if (f.wsHeavy) ws.heavy = true
    if (f.wsReach) ws.reach = true
    if (f.wsThrown) ws.thrown = true
    if (f.wsLoading) ws.loading = true
    if (f.wsAmmunition) ws.ammunition = true
    if (f.wsRange.trim()) ws.range = f.wsRange.trim()
    entry.weaponStats = ws
    if (n(f.weaponBonus)) entry.weaponBonus = n(f.weaponBonus)
    const extra = f.extraDamage.filter(x => x.dice.trim())
      .map(x => ({ dice: x.dice.trim(), ...(x.type ? { type: x.type } : {}), ...(x.when.trim() ? { when: x.when.trim() } : {}) }))
    if (extra.length) entry.extraDamage = extra
  }
  if (f.showArmorStats && f.asAcBase) {
    const as_: Record<string, unknown> = { acBase: parseInt(f.asAcBase) || 10, type: f.asType }
    if (f.asStealthDisadvantage) as_.stealthDisadvantage = true
    if (f.asMinStrength) as_.minStrength = parseInt(f.asMinStrength)
    entry.armorStats = as_
  }
  if (n(f.acBonus)) entry.acBonus = n(f.acBonus)
  if (n(f.savingThrowBonus)) entry.savingThrowBonus = n(f.savingThrowBonus)
  if (n(f.abilityCheckBonus)) entry.abilityCheckBonus = n(f.abilityCheckBonus)
  if (n(f.spellDCBonus)) entry.spellDCBonus = n(f.spellDCBonus)
  if (n(f.spellAttackBonus)) entry.spellAttackBonus = n(f.spellAttackBonus)
  const abBonus: Record<string, number> = {}
  const abOverride: Record<string, number> = {}
  const bMap = { str: f.abBonusStr, dex: f.abBonusDex, con: f.abBonusCon, int: f.abBonusInt, wis: f.abBonusWis, cha: f.abBonusCha }
  const oMap = { str: f.abOverrideStr, dex: f.abOverrideDex, con: f.abOverrideCon, int: f.abOverrideInt, wis: f.abOverrideWis, cha: f.abOverrideCha }
  for (const [k, v] of Object.entries(bMap)) { const x = n(v); if (x !== undefined) abBonus[k] = x }
  for (const [k, v] of Object.entries(oMap)) { const x = n(v); if (x !== undefined) abOverride[k] = x }
  if (Object.keys(abBonus).length) entry.abilityScoreBonus = abBonus
  if (Object.keys(abOverride).length) entry.abilityScoreOverride = abOverride
  if (f.grantedSkillProficiencies.length) entry.grantedSkillProficiencies = f.grantedSkillProficiencies
  if (f.grantedSkillExpertise.length) entry.grantedSkillExpertise = f.grantedSkillExpertise
  const csv = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean)
  if (f.grantedResistances) entry.grantedResistances = csv(f.grantedResistances)
  if (f.grantedImmunities) entry.grantedImmunities = csv(f.grantedImmunities)
  if (f.grantedConditionImmunities) entry.grantedConditionImmunities = csv(f.grantedConditionImmunities)
  return entry
}

function ItemForm({ initial, onSave, onCancel }: { initial?: Record<string, unknown>; onSave: (e: Record<string, unknown>) => void; onCancel?: () => void }) {
  const [f, setF] = useState<ItemFormState>(initial ? deserializeItem(initial) : emptyItemForm())
  const [sections, setSections] = useState({ weapon: false, armor: false, bonuses: false, granted: false })
  const up = (k: keyof ItemFormState, v: unknown) => setF(prev => ({ ...prev, [k]: v }))
  const sec = (k: keyof typeof sections) => setSections(s => ({ ...s, [k]: !s[k] }))

  const abBonusKeys = { str: 'abBonusStr', dex: 'abBonusDex', con: 'abBonusCon', int: 'abBonusInt', wis: 'abBonusWis', cha: 'abBonusCha' } as const
  const abOverrideKeys = { str: 'abOverrideStr', dex: 'abOverrideDex', con: 'abOverrideCon', int: 'abOverrideInt', wis: 'abOverrideWis', cha: 'abOverrideCha' } as const

  return (
    <div className="space-y-3">
      {/* Basic info */}
      <Field label="Name">
        <input className="input" value={f.name} onChange={e => {
          const name = e.target.value
          setF(prev => ({ ...prev, name }))
        }} />
      </Field>
      <SlugField value={f.slug} name={f.name} onChange={v => up('slug', v)} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <select className="input" value={f.type} onChange={e => up('type', e.target.value)}>
            {ITEM_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Rarity">
          <select className="input" value={f.rarity} onChange={e => up('rarity', e.target.value)}>
            {RARITIES.map(r => <option key={r}>{r}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Cost (e.g. 500 gp)">
          <input className="input" value={f.cost} onChange={e => up('cost', e.target.value)} />
        </Field>
        <Field label="Weight (lbs)">
          <input type="number" className="input" min={0} value={f.weight} onChange={e => up('weight', e.target.value)} />
        </Field>
      </div>
      <Toggle checked={f.attunement} onChange={v => up('attunement', v)} label="Requires Attunement" />
      <Field label="Description">
        <textarea className="input min-h-[80px]" value={f.description} onChange={e => up('description', e.target.value)} />
      </Field>

      {/* Weapon Stats */}
      <Section title="Weapon Stats" open={sections.weapon} onToggle={() => sec('weapon')}>
        <Toggle checked={f.showWeaponStats} onChange={v => up('showWeaponStats', v)} label="This item has weapon stats" />
        {f.showWeaponStats && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Damage Die (e.g. 1d8)">
                <input className="input" value={f.wsDamageDie} onChange={e => up('wsDamageDie', e.target.value)} placeholder="1d6" />
              </Field>
              <Field label="Damage Type">
                <select className="input" value={f.wsDamageType} onChange={e => up('wsDamageType', e.target.value)}>
                  {DAMAGE_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Versatile Die (e.g. 1d10, leave blank if not versatile)">
              <input className="input" value={f.wsVersatile} onChange={e => up('wsVersatile', e.target.value)} placeholder="1d10" />
            </Field>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              <Toggle checked={f.wsFinesse} onChange={v => up('wsFinesse', v)} label="Finesse" />
              <Toggle checked={f.wsRanged} onChange={v => up('wsRanged', v)} label="Ranged" />
              <Toggle checked={f.wsTwoHanded} onChange={v => up('wsTwoHanded', v)} label="Two-Handed" />
              <Toggle checked={f.wsLight} onChange={v => up('wsLight', v)} label="Light" />
              <Toggle checked={f.wsHeavy} onChange={v => up('wsHeavy', v)} label="Heavy" />
              <Toggle checked={f.wsReach} onChange={v => up('wsReach', v)} label="Reach" />
              <Toggle checked={f.wsThrown} onChange={v => up('wsThrown', v)} label="Thrown" />
              <Toggle checked={f.wsAmmunition} onChange={v => up('wsAmmunition', v)} label="Ammunition" />
              <Toggle checked={f.wsLoading} onChange={v => up('wsLoading', v)} label="Loading" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Range (feet)" hint="Normal/long, e.g. 80/320; a thrown weapon's too">
                <input className="input" value={f.wsRange} onChange={e => up('wsRange', e.target.value)} placeholder="80/320" />
              </Field>
              <Field label="Magic bonus" hint="To attack and damage rolls, e.g. 1 for a +1 weapon">
                <NumInput value={f.weaponBonus} onChange={v => up('weaponBonus', v)} placeholder="0" min={0} max={5} />
              </Field>
            </div>
            <div>
              <p className="label">Extra damage on a hit</p>
              {f.extraDamage.map((x, i) => {
                const set = (k: 'dice' | 'type' | 'when', v: string) => up('extraDamage', f.extraDamage.map((y, j) => j === i ? { ...y, [k]: v } : y))
                return (
                  <div key={i} className="grid grid-cols-[5rem_8rem_1fr_auto] gap-2 mt-1 items-center">
                    <input className="input" aria-label="Extra damage dice" value={x.dice} onChange={e => set('dice', e.target.value)} placeholder="2d6" />
                    <select className="input" aria-label="Extra damage type" value={x.type} onChange={e => set('type', e.target.value)}>
                      <option value="">the weapon's</option>
                      {DAMAGE_TYPES.map(t => <option key={t}>{t}</option>)}
                    </select>
                    <input className="input" aria-label="When it applies" value={x.when} onChange={e => set('when', e.target.value)} placeholder="when (optional): vs undead" />
                    <button type="button" className="btn-ghost text-xs" onClick={() => up('extraDamage', f.extraDamage.filter((_, j) => j !== i))}>Remove</button>
                  </div>
                )
              })}
              <button type="button" className="btn-ghost text-xs mt-1" onClick={() => up('extraDamage', [...f.extraDamage, { dice: '', type: '', when: '' }])}>+ Add extra damage</button>
            </div>
          </>
        )}
      </Section>

      {/* Armor Stats */}
      <Section title="Armor Stats" open={sections.armor} onToggle={() => sec('armor')}>
        <Toggle checked={f.showArmorStats} onChange={v => up('showArmorStats', v)} label="This item has armor stats" />
        {f.showArmorStats && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Base AC">
                <NumInput value={f.asAcBase} onChange={v => up('asAcBase', v)} placeholder="13" min={1} max={30} />
              </Field>
              <Field label="Armor Type">
                <select className="input" value={f.asType} onChange={e => up('asType', e.target.value)}>
                  <option value="light">Light</option>
                  <option value="medium">Medium</option>
                  <option value="heavy">Heavy</option>
                  <option value="shield">Shield</option>
                </select>
              </Field>
            </div>
            <Field label="Min Strength (leave blank if none)">
              <NumInput value={f.asMinStrength} onChange={v => up('asMinStrength', v)} placeholder="—" min={1} max={30} />
            </Field>
            <Toggle checked={f.asStealthDisadvantage} onChange={v => up('asStealthDisadvantage', v)} label="Stealth Disadvantage" />
          </>
        )}
      </Section>

      {/* Passive Bonuses */}
      <Section title="Passive Bonuses (while equipped)" open={sections.bonuses} onToggle={() => sec('bonuses')}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="AC Bonus"><NumInput value={f.acBonus} onChange={v => up('acBonus', v)} /></Field>
          <Field label="All Saving Throws"><NumInput value={f.savingThrowBonus} onChange={v => up('savingThrowBonus', v)} /></Field>
          <Field label="All Ability Checks"><NumInput value={f.abilityCheckBonus} onChange={v => up('abilityCheckBonus', v)} /></Field>
          <Field label="Spell Save DC"><NumInput value={f.spellDCBonus} onChange={v => up('spellDCBonus', v)} /></Field>
          <Field label="Spell Attack Rolls"><NumInput value={f.spellAttackBonus} onChange={v => up('spellAttackBonus', v)} /></Field>
        </div>
        <div>
          <p className="label">Ability Score Bonus (+X, stacks, max 20)</p>
          <div className="grid grid-cols-3 gap-2 mt-1">
            {ABILITY_KEYS.map(k => (
              <label key={k} className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-parchment-600 w-8">{ABILITY_LABELS[k]}</span>
                <NumInput value={(f as unknown as Record<string,string>)[abBonusKeys[k]]}
                  onChange={v => up(abBonusKeys[k] as keyof ItemFormState, v)} />
              </label>
            ))}
          </div>
        </div>
        <div>
          <p className="label">Ability Score Override (sets score to X if higher)</p>
          <div className="grid grid-cols-3 gap-2 mt-1">
            {ABILITY_KEYS.map(k => (
              <label key={k} className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-parchment-600 w-8">{ABILITY_LABELS[k]}</span>
                <NumInput value={(f as unknown as Record<string,string>)[abOverrideKeys[k]]}
                  onChange={v => up(abOverrideKeys[k] as keyof ItemFormState, v)} placeholder="—" min={1} max={30} />
              </label>
            ))}
          </div>
        </div>
      </Section>

      {/* Granted Abilities */}
      <Section title="Granted Abilities (while equipped)" open={sections.granted} onToggle={() => sec('granted')}>
        <SkillPicker label="Skill Proficiencies" selected={f.grantedSkillProficiencies}
          onChange={v => up('grantedSkillProficiencies', v)} />
        <SkillPicker label="Skill Expertise (double proficiency)"
          selected={f.grantedSkillExpertise}
          onChange={v => up('grantedSkillExpertise', v)}
          disabledSkills={f.grantedSkillProficiencies.length === 0 ? undefined : undefined} />
        <Field label="Damage/Condition Resistances" hint="Comma-separated, e.g. fire, cold">
          <input className="input" value={f.grantedResistances} onChange={e => up('grantedResistances', e.target.value)} />
        </Field>
        <Field label="Damage Immunities" hint="Comma-separated">
          <input className="input" value={f.grantedImmunities} onChange={e => up('grantedImmunities', e.target.value)} />
        </Field>
        <Field label="Condition Immunities" hint="e.g. charmed, frightened">
          <input className="input" value={f.grantedConditionImmunities} onChange={e => up('grantedConditionImmunities', e.target.value)} />
        </Field>
      </Section>

      <div className="flex gap-2 pt-1">
        <button className="btn-primary flex-1" onClick={() => onSave(serializeItem(f))}>
          {initial ? 'Update' : 'Add Item'}
        </button>
        {onCancel && <button className="btn-secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  )
}

// ─── Spell Form ───────────────────────────────────────────────────────────

interface SpellFormState {
  slug: string; name: string; level: string; school: string
  castingTime: string; castingTimeCustom: string
  range: string; rangeCustom: string
  compV: boolean; compS: boolean; compM: boolean; material: string
  duration: string; durationCustom: string
  concentration: boolean; ritual: boolean
  classes: string[]
  description: string; higherLevels: string
}

function emptySpellForm(): SpellFormState {
  return {
    slug: '', name: '', level: '0', school: 'Evocation',
    castingTime: '1 action', castingTimeCustom: '',
    range: 'Self', rangeCustom: '',
    compV: true, compS: true, compM: false, material: '',
    duration: 'Instantaneous', durationCustom: '',
    concentration: false, ritual: false,
    classes: [],
    description: '', higherLevels: '',
  }
}

function deserializeSpell(entry: Record<string, unknown>): SpellFormState {
  const s = (k: unknown) => String(k ?? '')
  const compStr = s(entry.components ?? 'V, S')
  const classes = Array.isArray(entry.classes) ? entry.classes.map(String) : []
  const CAST_OPTS = ['1 action', '1 bonus action', '1 reaction', '1 minute', '10 minutes', '1 hour']
  const RANGE_OPTS = ['Self', 'Touch', '30 feet', '60 feet', '120 feet', '150 feet', '300 feet', '1 mile', 'Unlimited']
  const DUR_OPTS = ['Instantaneous', '1 round', '1 minute', '10 minutes', '1 hour', '8 hours', '24 hours', 'Until dispelled']
  const ct = s(entry.castingTime ?? '1 action')
  const rng = s(entry.range ?? 'Self')
  const dur = s(entry.duration ?? 'Instantaneous')
  return {
    slug: s(entry.slug), name: s(entry.name),
    level: s(entry.level ?? '0'), school: s(entry.school ?? 'Evocation'),
    castingTime: CAST_OPTS.includes(ct) ? ct : 'custom', castingTimeCustom: CAST_OPTS.includes(ct) ? '' : ct,
    range: RANGE_OPTS.includes(rng) ? rng : 'custom', rangeCustom: RANGE_OPTS.includes(rng) ? '' : rng,
    compV: compStr.includes('V'), compS: compStr.includes('S'), compM: compStr.includes('M'),
    material: s(entry.material ?? ''),
    duration: DUR_OPTS.includes(dur) ? dur : 'custom', durationCustom: DUR_OPTS.includes(dur) ? '' : dur,
    concentration: Boolean(entry.concentration), ritual: Boolean(entry.ritual),
    classes,
    description: s(entry.description), higherLevels: s(entry.higherLevels ?? ''),
  }
}

function serializeSpell(f: SpellFormState): Record<string, unknown> {
  const slug = f.slug || autoSlug(f.name)
  const ct = f.castingTime === 'custom' ? f.castingTimeCustom : f.castingTime
  const rng = f.range === 'custom' ? f.rangeCustom : f.range
  const dur = f.duration === 'custom' ? f.durationCustom : f.duration
  const comps = [f.compV && 'V', f.compS && 'S', f.compM && 'M'].filter(Boolean).join(', ')
  const entry: Record<string, unknown> = {
    slug, name: f.name, level: parseInt(f.level) || 0, school: f.school,
    castingTime: ct, range: rng, components: comps + (f.compM && f.material ? ` (${f.material})` : ''),
    duration: dur, concentration: f.concentration, ritual: f.ritual,
    classes: f.classes,
    description: f.description,
    source: { site: 'homebrew', license: 'homebrew', url: '' },
  }
  if (f.higherLevels) entry.higherLevels = f.higherLevels
  if (f.compM && f.material) entry.material = f.material
  return entry
}

function SpellForm({ initial, onSave, onCancel }: { initial?: Record<string, unknown>; onSave: (e: Record<string, unknown>) => void; onCancel?: () => void }) {
  const [f, setF] = useState<SpellFormState>(initial ? deserializeSpell(initial) : emptySpellForm())
  const up = (k: keyof SpellFormState, v: unknown) => setF(prev => ({ ...prev, [k]: v }))

  const CAST_OPTS = ['1 action', '1 bonus action', '1 reaction', '1 minute', '10 minutes', '1 hour', 'custom']
  const RANGE_OPTS = ['Self', 'Touch', '30 feet', '60 feet', '120 feet', '150 feet', '300 feet', '1 mile', 'Unlimited', 'custom']
  const DUR_OPTS = ['Instantaneous', '1 round', '1 minute', '10 minutes', '1 hour', '8 hours', '24 hours', 'Until dispelled', 'custom']

  const toggleClass = (c: string) => up('classes', f.classes.includes(c) ? f.classes.filter(x => x !== c) : [...f.classes, c])

  return (
    <div className="space-y-3">
      <Field label="Name">
        <input className="input" value={f.name} onChange={e => {
          const name = e.target.value
          setF(prev => ({ ...prev, name }))
        }} />
      </Field>
      <SlugField value={f.slug} name={f.name} onChange={v => up('slug', v)} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Level">
          <select className="input" value={f.level} onChange={e => up('level', e.target.value)}>
            {SPELL_LEVELS.map((l, i) => <option key={i} value={String(i)}>{l}</option>)}
          </select>
        </Field>
        <Field label="School">
          <select className="input" value={f.school} onChange={e => up('school', e.target.value)}>
            {SCHOOLS.map(s => <option key={s}>{s}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Casting Time">
        <select className="input mb-1" value={f.castingTime} onChange={e => up('castingTime', e.target.value)}>
          {CAST_OPTS.map(o => <option key={o} value={o}>{o === 'custom' ? 'Custom…' : o}</option>)}
        </select>
        {f.castingTime === 'custom' && <input className="input" placeholder="e.g. 8 hours" value={f.castingTimeCustom} onChange={e => up('castingTimeCustom', e.target.value)} />}
      </Field>
      <Field label="Range">
        <select className="input mb-1" value={f.range} onChange={e => up('range', e.target.value)}>
          {RANGE_OPTS.map(o => <option key={o} value={o}>{o === 'custom' ? 'Custom…' : o}</option>)}
        </select>
        {f.range === 'custom' && <input className="input" placeholder="e.g. 500 feet" value={f.rangeCustom} onChange={e => up('rangeCustom', e.target.value)} />}
      </Field>
      <Field label="Components">
        <div className="flex items-center gap-4 mb-2">
          <Toggle checked={f.compV} onChange={v => up('compV', v)} label="Verbal (V)" />
          <Toggle checked={f.compS} onChange={v => up('compS', v)} label="Somatic (S)" />
          <Toggle checked={f.compM} onChange={v => up('compM', v)} label="Material (M)" />
        </div>
        {f.compM && <input className="input" placeholder="Material components (e.g. a pinch of sulfur)" value={f.material} onChange={e => up('material', e.target.value)} />}
      </Field>
      <Field label="Duration">
        <select className="input mb-1" value={f.duration} onChange={e => up('duration', e.target.value)}>
          {DUR_OPTS.map(o => <option key={o} value={o}>{o === 'custom' ? 'Custom…' : o}</option>)}
        </select>
        {f.duration === 'custom' && <input className="input" placeholder="e.g. Until dispelled or triggered" value={f.durationCustom} onChange={e => up('durationCustom', e.target.value)} />}
      </Field>
      <div className="flex gap-6">
        <Toggle checked={f.concentration} onChange={v => up('concentration', v)} label="Concentration" />
        <Toggle checked={f.ritual} onChange={v => up('ritual', v)} label="Ritual" />
      </div>
      <Field label="Available to Classes">
        <div className="grid grid-cols-3 gap-x-3 gap-y-0.5 mt-1">
          {CLASS_SLUGS.map(c => (
            <label key={c} className="flex items-center gap-1.5 text-sm cursor-pointer capitalize">
              <input type="checkbox" checked={f.classes.includes(c)} onChange={() => toggleClass(c)} />
              {c}
            </label>
          ))}
        </div>
      </Field>
      <Field label="Description">
        <textarea className="input min-h-[100px]" value={f.description} onChange={e => up('description', e.target.value)} />
      </Field>
      <Field label="At Higher Levels (optional)">
        <textarea className="input min-h-[60px]" value={f.higherLevels} onChange={e => up('higherLevels', e.target.value)} />
      </Field>
      <div className="flex gap-2 pt-1">
        <button className="btn-primary flex-1" onClick={() => onSave(serializeSpell(f))}>
          {initial ? 'Update' : 'Add Spell'}
        </button>
        {onCancel && <button className="btn-secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  )
}

// ─── Feat Form ────────────────────────────────────────────────────────────

interface FeatFormState {
  slug: string; name: string; prerequisite: string; description: string
  grantedSkillProficiencies: string[]; grantedSkillExpertise: string[]
  abilityScoreIncrease: string[]  // abilities the feat's +1 can go to (empty = no increase)
}

const FEAT_ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const

function emptyFeatForm(): FeatFormState {
  return { slug: '', name: '', prerequisite: '', description: '', grantedSkillProficiencies: [], grantedSkillExpertise: [], abilityScoreIncrease: [] }
}

/** Read a saved feat's ASI: the structured { choose, from } shape, or the free text older
 *  versions of this form saved (e.g. "+1 STR or DEX"), which FeatSchema can't load. */
function parseFeatAsi(raw: unknown): string[] {
  if (raw && typeof raw === 'object' && Array.isArray((raw as { from?: unknown }).from)) {
    return ((raw as { from: unknown[] }).from).filter((a): a is string => typeof a === 'string')
  }
  if (typeof raw !== 'string' || !raw.trim()) return []
  const text = raw.toLowerCase()
  if (/\bany\b/.test(text)) return [...FEAT_ABILITIES]
  const names: Record<string, string> = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' }
  return FEAT_ABILITIES.filter(a => new RegExp(`\\b${a}\\b`).test(text) || Object.entries(names).some(([n, k]) => k === a && text.includes(n)))
}

function deserializeFeat(entry: Record<string, unknown>): FeatFormState {
  const s = (k: unknown) => String(k ?? '')
  return {
    slug: s(entry.slug), name: s(entry.name), prerequisite: s(entry.prerequisite ?? ''),
    description: s(entry.description),
    grantedSkillProficiencies: (entry.grantedSkillProficiencies as string[]) ?? [],
    grantedSkillExpertise: (entry.grantedSkillExpertise as string[]) ?? [],
    abilityScoreIncrease: parseFeatAsi(entry.abilityScoreIncrease),
  }
}

function serializeFeat(f: FeatFormState): Record<string, unknown> {
  const slug = f.slug || autoSlug(f.name)
  const entry: Record<string, unknown> = {
    slug, name: f.name, description: f.description,
    source: { site: 'homebrew', license: 'homebrew', url: '' },
  }
  if (f.prerequisite) entry.prerequisite = f.prerequisite
  if (f.grantedSkillProficiencies.length) entry.grantedSkillProficiencies = f.grantedSkillProficiencies
  if (f.grantedSkillExpertise.length) entry.grantedSkillExpertise = f.grantedSkillExpertise
  if (f.abilityScoreIncrease.length) entry.abilityScoreIncrease = { choose: 1, from: f.abilityScoreIncrease, max: 20 }
  return entry
}

function FeatForm({ initial, onSave, onCancel }: { initial?: Record<string, unknown>; onSave: (e: Record<string, unknown>) => void; onCancel?: () => void }) {
  const [f, setF] = useState<FeatFormState>(initial ? deserializeFeat(initial) : emptyFeatForm())
  const [sections, setSections] = useState({ skills: false })
  const up = (k: keyof FeatFormState, v: unknown) => setF(prev => ({ ...prev, [k]: v }))
  return (
    <div className="space-y-3">
      <Field label="Name">
        <input className="input" value={f.name} onChange={e => {
          const name = e.target.value
          setF(prev => ({ ...prev, name }))
        }} />
      </Field>
      <SlugField value={f.slug} name={f.name} onChange={v => up('slug', v)} />
      <Field label="Prerequisite (optional)">
        <input className="input" value={f.prerequisite} onChange={e => up('prerequisite', e.target.value)} placeholder="e.g. Strength 13 or higher" />
      </Field>
      <Field label="Ability Score Increase (optional)" hint="Half-feat: +1 to one of the ticked abilities (the player picks when they take it). Tick one for a fixed +1.">
        <div className="flex flex-wrap gap-1.5">
          {FEAT_ABILITIES.map(a => {
            const on = f.abilityScoreIncrease.includes(a)
            return (
              <button key={a} type="button"
                onClick={() => up('abilityScoreIncrease', on ? f.abilityScoreIncrease.filter(x => x !== a) : [...f.abilityScoreIncrease, a])}
                className={`px-2.5 py-1 rounded border text-xs font-semibold uppercase transition-colors ${on ? 'bg-parchment-600 text-parchment-50 border-parchment-600' : 'border-parchment-300 text-parchment-600 hover:border-parchment-500'}`}
              >{a}</button>
            )
          })}
        </div>
      </Field>
      <Field label="Description">
        <textarea className="input min-h-[100px]" value={f.description} onChange={e => up('description', e.target.value)} />
      </Field>
      <Section title="Granted Skill Proficiencies" open={sections.skills} onToggle={() => setSections(s => ({ ...s, skills: !s.skills }))}>
        <SkillPicker label="Proficiencies" selected={f.grantedSkillProficiencies} onChange={v => up('grantedSkillProficiencies', v)} />
        <SkillPicker label="Expertise" selected={f.grantedSkillExpertise} onChange={v => up('grantedSkillExpertise', v)} />
      </Section>
      <div className="flex gap-2 pt-1">
        <button className="btn-primary flex-1" onClick={() => onSave(serializeFeat(f))}>
          {initial ? 'Update' : 'Add Feat'}
        </button>
        {onCancel && <button className="btn-secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  )
}

// ─── Race Form ────────────────────────────────────────────────────────────

interface RaceFormState {
  slug: string; name: string; size: string; speed: string
  str: string; dex: string; con: string; int: string; wis: string; cha: string
  traits: string; languages: string
  grantedSkills: string[]; resistances: string
  // Innate spells: from what level, once per long rest or at will, and cast with which ability
  spells: Array<{ slug: string; name: string; minLevel: string; perLongRest: boolean; ability: string }>
}

function emptyRaceForm(): RaceFormState {
  return { slug:'',name:'',size:'Medium',speed:'30',str:'',dex:'',con:'',int:'',wis:'',cha:'',traits:'',languages:'',grantedSkills:[],resistances:'',spells:[] }
}

function deserializeRace(entry: Record<string, unknown>): RaceFormState {
  const s = (k: unknown) => String(k ?? '')
  const ab = (entry.abilityBonuses as Record<string,number>) ?? {}
  return {
    slug: s(entry.slug), name: s(entry.name), size: s(entry.size ?? 'Medium'), speed: s(entry.speed ?? '30'),
    str: s(ab.str ?? ''), dex: s(ab.dex ?? ''), con: s(ab.con ?? ''),
    int: s(ab.int ?? ''), wis: s(ab.wis ?? ''), cha: s(ab.cha ?? ''),
    traits: (Array.isArray(entry.traits) ? entry.traits.join(', ') : s(entry.traits ?? '')),
    languages: (Array.isArray(entry.languages) ? entry.languages.join(', ') : s(entry.languages ?? '')),
    grantedSkills: (entry.grantedSkills as string[]) ?? [],
    resistances: (Array.isArray(entry.resistances) ? entry.resistances.join(', ') : s(entry.resistances ?? '')),
    spells: ((entry.grantedSpells as Array<{ slug: string; name: string; minLevel?: number; usesPerLongRest?: number; ability?: string }>) ?? [])
      .map(x => ({ slug: x.slug, name: x.name, minLevel: String(x.minLevel ?? 1), perLongRest: !!x.usesPerLongRest, ability: x.ability ?? '' })),
  }
}

function serializeRace(f: RaceFormState, spellDefs: SpellDef[] = []): Record<string, unknown> {
  const slug = f.slug || autoSlug(f.name)
  const n = (s: string) => parseInt(s) || undefined
  const abilityBonuses: Record<string,number> = {}
  const ab = { str:f.str,dex:f.dex,con:f.con,int:f.int,wis:f.wis,cha:f.cha }
  for (const [k,v] of Object.entries(ab)) { const x = n(v); if (x !== undefined) abilityBonuses[k] = x }
  const csv = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean)
  return {
    slug, name: f.name, size: f.size, speed: parseInt(f.speed) || 30,
    abilityBonuses,
    traits: csv(f.traits), languages: csv(f.languages),
    grantedSkills: f.grantedSkills,
    resistances: f.resistances ? csv(f.resistances) : undefined,
    grantedSpells: f.spells.filter(x => x.slug).map(x => {
      const level = spellDefs.find(d => d.slug === x.slug)?.level ?? 0
      const minLevel = parseInt(x.minLevel) || 1
      return {
        slug: x.slug, name: x.name, level,
        ...(minLevel > 1 ? { minLevel } : {}),
        ...(x.perLongRest && level > 0 ? { usesPerLongRest: 1 } : {}),
        ...(x.ability ? { ability: x.ability } : {}),
      }
    }),
    subraces: [], proficiencies: [],
    source: { site: 'homebrew', license: 'homebrew', url: '' },
  }
}

function RaceForm({ initial, onSave, onCancel }: { initial?: Record<string, unknown>; onSave: (e: Record<string, unknown>) => void; onCancel?: () => void }) {
  const { spells: spellDefs } = useContent()
  const [f, setF] = useState<RaceFormState>(initial ? deserializeRace(initial) : emptyRaceForm())
  const setSpell = (i: number, change: Partial<RaceFormState['spells'][number]>) =>
    setF(prev => ({ ...prev, spells: prev.spells.map((x, j) => j === i ? { ...x, ...change } : x) }))
  const up = (k: keyof RaceFormState, v: unknown) => setF(prev => ({ ...prev, [k]: v }))
  const abKeys = ['str','dex','con','int','wis','cha'] as const
  return (
    <div className="space-y-3">
      <Field label="Name">
        <input className="input" value={f.name} onChange={e => {
          const name = e.target.value
          setF(prev => ({ ...prev, name }))
        }} />
      </Field>
      <SlugField value={f.slug} name={f.name} onChange={v => up('slug', v)} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Size">
          <select className="input" value={f.size} onChange={e => up('size', e.target.value)}>
            {SIZES.map(s => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Speed (ft)">
          <NumInput value={f.speed} onChange={v => up('speed', v)} placeholder="30" min={0} />
        </Field>
      </div>
      <div>
        <p className="label">Ability Score Bonuses</p>
        <div className="grid grid-cols-3 gap-2 mt-1">
          {abKeys.map(k => (
            <label key={k} className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-parchment-600 w-8">{ABILITY_LABELS[k]}</span>
              <NumInput value={(f as unknown as Record<string,string>)[k]} onChange={v => up(k as keyof RaceFormState, v)} />
            </label>
          ))}
        </div>
      </div>
      <SkillPicker label="Granted Skill Proficiencies" selected={f.grantedSkills} onChange={v => up('grantedSkills', v)} />
      <Field label="Damage Resistances" hint="Comma-separated, e.g. fire, necrotic">
        <input className="input" value={f.resistances} onChange={e => up('resistances', e.target.value)} />
      </Field>
      <Field label="Racial Traits" hint="Comma-separated trait names">
        <input className="input" value={f.traits} onChange={e => up('traits', e.target.value)} />
      </Field>
      <Field label="Languages" hint="Comma-separated">
        <input className="input" value={f.languages} onChange={e => up('languages', e.target.value)} placeholder="Common, Elvish" />
      </Field>
      <div>
        <p className="label">Innate spells</p>
        <datalist id="hb-race-spells">{spellDefs.map(d => <option key={d.slug} value={d.name} />)}</datalist>
        {f.spells.map((x, i) => (
          <div key={i} className="grid grid-cols-2 sm:grid-cols-[1fr_7rem_9rem_8rem_auto] gap-2 mt-1 items-center">
            <input className="input col-span-2 sm:col-span-1" list="hb-race-spells" aria-label="Spell" value={x.name} placeholder="Spell name"
              onChange={e => {
                const name = e.target.value
                const def = spellDefs.find(d => d.name.toLowerCase() === name.trim().toLowerCase())
                setSpell(i, { name: def?.name ?? name, slug: def?.slug ?? '' })
              }} />
            <select className="input" aria-label="From level" value={x.minLevel} onChange={e => setSpell(i, { minLevel: e.target.value })}>
              {[1, 3, 5, 7, 9].map(l => <option key={l} value={l}>{l === 1 ? 'From 1st level' : `From level ${l}`}</option>)}
            </select>
            <select className="input" aria-label="Uses" value={x.perLongRest ? 'lr' : 'will'} onChange={e => setSpell(i, { perLongRest: e.target.value === 'lr' })}>
              <option value="will">At will</option>
              <option value="lr">Once per long rest</option>
            </select>
            <select className="input" aria-label="Spellcasting ability" value={x.ability} onChange={e => setSpell(i, { ability: e.target.value })}>
              <option value="">Class's ability</option>
              {(['int', 'wis', 'cha', 'con'] as const).map(a => <option key={a} value={a}>{ABILITY_LABELS[a]}</option>)}
              <option value="any">INT/WIS/CHA, player picks</option>
            </select>
            <button type="button" className="btn-ghost text-xs" onClick={() => up('spells', f.spells.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        {f.spells.some(x => x.name && !x.slug) && <p className="text-xs text-amber-700 mt-1">Pick each spell from the list so the sheet can find it.</p>}
        <button type="button" className="btn-ghost text-xs mt-1" onClick={() => up('spells', [...f.spells, { slug: '', name: '', minLevel: '1', perLongRest: false, ability: '' }])}>+ Add a spell</button>
      </div>
      <div className="flex gap-2 pt-1">
        <button className="btn-primary flex-1" onClick={() => onSave(serializeRace(f, spellDefs))}>
          {initial ? 'Update' : 'Add Race'}
        </button>
        {onCancel && <button className="btn-secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  )
}

// ─── Class Form ───────────────────────────────────────────────────────────

interface ClassFormState {
  slug: string; name: string; hitDie: string; spellcastingAbility: string
  saves: string[]; armorProfs: string; weaponProfs: string; toolProfs: string
  skillChoices: string; numSkillChoices: string
}

function emptyClassForm(): ClassFormState {
  return { slug:'',name:'',hitDie:'8',spellcastingAbility:'',saves:[],armorProfs:'',weaponProfs:'',toolProfs:'',skillChoices:'',numSkillChoices:'2' }
}

function deserializeClass(entry: Record<string, unknown>): ClassFormState {
  const s = (k: unknown) => String(k ?? '')
  const arr = (k: unknown) => Array.isArray(k) ? k.map(String) : []
  return {
    slug: s(entry.slug), name: s(entry.name), hitDie: s(entry.hitDie ?? '8'),
    spellcastingAbility: s(entry.spellcastingAbility ?? ''),
    saves: arr(entry.saveProficiencies),
    armorProfs: arr(entry.armorProficiencies).join(', '),
    weaponProfs: arr(entry.weaponProficiencies).join(', '),
    toolProfs: arr(entry.toolProficiencies).join(', '),
    skillChoices: arr(entry.skillChoices).join(', '),
    numSkillChoices: s(entry.numSkillChoices ?? '2'),
  }
}

function serializeClass(f: ClassFormState): Record<string, unknown> {
  const slug = f.slug || autoSlug(f.name)
  const csv = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean)
  return {
    slug, name: f.name, hitDie: parseInt(f.hitDie) || 8,
    spellcastingAbility: f.spellcastingAbility || undefined,
    saveProficiencies: f.saves,
    armorProficiencies: csv(f.armorProfs),
    weaponProficiencies: csv(f.weaponProfs),
    toolProficiencies: csv(f.toolProfs),
    skillChoices: csv(f.skillChoices),
    numSkillChoices: parseInt(f.numSkillChoices) || 2,
    startingEquipment: [], features: [], subclasses: [],
    source: { site: 'homebrew', license: 'homebrew', url: '' },
  }
}

function ClassForm({ initial, onSave, onCancel }: { initial?: Record<string, unknown>; onSave: (e: Record<string, unknown>) => void; onCancel?: () => void }) {
  const [f, setF] = useState<ClassFormState>(initial ? deserializeClass(initial) : emptyClassForm())
  const up = (k: keyof ClassFormState, v: unknown) => setF(prev => ({ ...prev, [k]: v }))
  const toggleSave = (k: string) => up('saves', f.saves.includes(k) ? f.saves.filter(s => s !== k) : [...f.saves, k])
  return (
    <div className="space-y-3">
      <Field label="Name">
        <input className="input" value={f.name} onChange={e => {
          const name = e.target.value
          setF(prev => ({ ...prev, name }))
        }} />
      </Field>
      <SlugField value={f.slug} name={f.name} onChange={v => up('slug', v)} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Hit Die">
          <select className="input" value={f.hitDie} onChange={e => up('hitDie', e.target.value)}>
            {HIT_DIES.map(d => <option key={d} value={d}>d{d}</option>)}
          </select>
        </Field>
        <Field label="Spellcasting Ability">
          <select className="input" value={f.spellcastingAbility} onChange={e => up('spellcastingAbility', e.target.value)}>
            <option value="">None</option>
            <option value="int">Intelligence</option>
            <option value="wis">Wisdom</option>
            <option value="cha">Charisma</option>
          </select>
        </Field>
      </div>
      <div>
        <p className="label">Saving Throw Proficiencies</p>
        <div className="flex gap-3 flex-wrap mt-1">
          {SAVE_KEYS.map(k => (
            <label key={k} className="flex items-center gap-1.5 text-sm cursor-pointer uppercase">
              <input type="checkbox" checked={f.saves.includes(k)} onChange={() => toggleSave(k)} />
              {k}
            </label>
          ))}
        </div>
      </div>
      <Field label="Armor Proficiencies" hint="Comma-separated, e.g. light, medium, shields">
        <input className="input" value={f.armorProfs} onChange={e => up('armorProfs', e.target.value)} />
      </Field>
      <Field label="Weapon Proficiencies" hint="Comma-separated, e.g. simple weapons, martial weapons">
        <input className="input" value={f.weaponProfs} onChange={e => up('weaponProfs', e.target.value)} />
      </Field>
      <Field label="Tool Proficiencies (optional)">
        <input className="input" value={f.toolProfs} onChange={e => up('toolProfs', e.target.value)} placeholder="e.g. thieves' tools" />
      </Field>
      <Field label="Eligible Skill Choices" hint="Comma-separated list of skills players can choose from">
        <input className="input" value={f.skillChoices} onChange={e => up('skillChoices', e.target.value)} />
      </Field>
      <Field label="Number of Skill Choices">
        <NumInput value={f.numSkillChoices} onChange={v => up('numSkillChoices', v)} min={1} max={6} />
      </Field>
      <div className="flex gap-2 pt-1">
        <button className="btn-primary flex-1" onClick={() => onSave(serializeClass(f))}>
          {initial ? 'Update' : 'Add Class'}
        </button>
        {onCancel && <button className="btn-secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  )
}

// ─── Background Form ──────────────────────────────────────────────────────

interface BgFormState {
  slug: string; name: string
  skillProficiencies: string[]
  toolProficiencies: string
  languages: string
  featureName: string; featureDescription: string
  startingGold: string
  startingEquipment: string
}

function emptyBgForm(): BgFormState {
  return { slug:'',name:'',skillProficiencies:[],toolProficiencies:'',languages:'0',featureName:'',featureDescription:'',startingGold:'',startingEquipment:'' }
}

function deserializeBg(entry: Record<string, unknown>): BgFormState {
  const s = (k: unknown) => String(k ?? '')
  const feature = (entry.feature as { name?: string; description?: string }) ?? {}
  return {
    slug: s(entry.slug), name: s(entry.name),
    skillProficiencies: (entry.skillProficiencies as string[]) ?? [],
    toolProficiencies: (Array.isArray(entry.toolProficiencies) ? (entry.toolProficiencies as string[]).join(', ') : s(entry.toolProficiencies ?? '')),
    languages: s(entry.languages ?? '0'),
    featureName: s(feature.name ?? ''),
    featureDescription: s(feature.description ?? ''),
    startingGold: s(entry.startingGold ?? ''),
    startingEquipment: (Array.isArray(entry.startingEquipment) ? (entry.startingEquipment as string[]).join(', ') : s(entry.startingEquipment ?? '')),
  }
}

function serializeBg(f: BgFormState): Record<string, unknown> {
  const slug = f.slug || autoSlug(f.name)
  const csv = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean)
  return {
    slug, name: f.name,
    skillProficiencies: f.skillProficiencies,
    toolProficiencies: csv(f.toolProficiencies),
    languages: parseInt(f.languages) || 0,
    feature: { name: f.featureName, description: f.featureDescription },
    startingGold: parseFloat(f.startingGold) || 0,
    startingEquipment: csv(f.startingEquipment),
    source: { site: 'homebrew', license: 'homebrew', url: '' },
  }
}

function BackgroundForm({ initial, onSave, onCancel }: { initial?: Record<string, unknown>; onSave: (e: Record<string, unknown>) => void; onCancel?: () => void }) {
  const [f, setF] = useState<BgFormState>(initial ? deserializeBg(initial) : emptyBgForm())
  const up = (k: keyof BgFormState, v: unknown) => setF(prev => ({ ...prev, [k]: v }))
  return (
    <div className="space-y-3">
      <Field label="Name">
        <input className="input" value={f.name} onChange={e => {
          const name = e.target.value
          setF(prev => ({ ...prev, name }))
        }} />
      </Field>
      <SlugField value={f.slug} name={f.name} onChange={v => up('slug', v)} />
      <SkillPicker label="Skill Proficiencies (pick 2)" selected={f.skillProficiencies} onChange={v => up('skillProficiencies', v)} />
      <Field label="Tool Proficiencies" hint="Comma-separated (e.g. Thieves' tools, One musical instrument)">
        <input className="input" value={f.toolProficiencies} onChange={e => up('toolProficiencies', e.target.value)} placeholder="e.g. Disguise kit, Forgery kit" />
      </Field>
      <Field label="Bonus Languages">
        <select className="input w-24 text-sm" value={f.languages} onChange={e => up('languages', e.target.value)}>
          <option value="0">0</option>
          <option value="1">1</option>
          <option value="2">2</option>
        </select>
      </Field>
      <Field label="Feature Name">
        <input className="input" value={f.featureName} onChange={e => up('featureName', e.target.value)} placeholder="e.g. Researcher" />
      </Field>
      <Field label="Feature Description">
        <textarea className="input min-h-[80px]" value={f.featureDescription} onChange={e => up('featureDescription', e.target.value)} />
      </Field>
      <Field label="Starting Gold (gp)">
        <input type="number" className="input w-24 text-sm" value={f.startingGold} min={0} onChange={e => up('startingGold', e.target.value)} placeholder="0" />
      </Field>
      <Field label="Starting Equipment" hint="Comma-separated item names">
        <textarea className="input min-h-[60px]" value={f.startingEquipment} onChange={e => up('startingEquipment', e.target.value)} placeholder="e.g. Ink bottle, Quill, Small knife" />
      </Field>
      <div className="flex gap-2 pt-1">
        <button className="btn-primary flex-1" onClick={() => onSave(serializeBg(f))}>
          {initial ? 'Update' : 'Add Background'}
        </button>
        {onCancel && <button className="btn-secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  )
}

// ─── Entry List ───────────────────────────────────────────────────────────

function EntryList({ category, entries, editIdx, onEdit, onDelete }: {
  category: Category
  entries: Record<string, unknown>[]
  editIdx: number | null
  onEdit: (idx: number) => void
  onDelete: (idx: number) => void
}) {
  // ✕ asks first: deleting removes the entry's file from disk
  const [confirmIdx, setConfirmIdx] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const RARITY_EDGE: Record<string, string> = {
    uncommon: 'border-l-green-400', rare: 'border-l-blue-400', 'very rare': 'border-l-violet-500', legendary: 'border-l-amber-500', artifact: 'border-l-orange-500',
  }
  const rarityColor = (r: string) => {
    const rl = String(r ?? '').toLowerCase()
    if (rl === 'uncommon') return 'text-green-600'
    if (rl === 'rare') return 'text-blue-600'
    if (rl === 'very rare') return 'text-violet-600'
    if (rl === 'legendary') return 'text-amber-600'
    if (rl === 'artifact') return 'text-orange-600'
    return 'text-parchment-400'
  }
  if (entries.length === 0) return <p className="text-parchment-400 text-sm italic">None yet. Fill in the form to make one.</p>
  const q = query.trim().toLowerCase()
  return (
    <div className="space-y-2">
      {entries.length > 6 && (
        <input className="input text-sm py-1.5" placeholder={`Search ${CATEGORY_LABELS[category].toLowerCase()}…`} aria-label="Search"
          value={query} onChange={e => setQuery(e.target.value)} />
      )}
      {entries.map((entry, idx) => {
        if (q && !String(entry.name ?? '').toLowerCase().includes(q)) return null
        const editing = idx === editIdx
        const desc = String(entry.description ?? (entry.feature as { description?: string } | undefined)?.description ?? '').replace(/\s+/g, ' ').trim()
        return (
        <div key={idx} className={`flex items-center gap-2 p-3 rounded-lg border border-l-4 transition-colors ${
          editing ? 'border-[rgb(var(--accent))] bg-parchment-50 shadow-sm' : 'border-parchment-200 hover:bg-parchment-50'
        } ${category === 'items' ? (RARITY_EDGE[String(entry.rarity ?? '').toLowerCase()] ?? 'border-l-parchment-300') : 'border-l-parchment-300'}`}>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-parchment-900 truncate">{String(entry.name ?? '(unnamed)')}</span>
              {editing && <span className="text-[10px] font-bold uppercase tracking-wide text-[rgb(var(--accent))]">Editing</span>}
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              {category === 'items' && !!entry.rarity && (
                <span className={`text-[10px] font-bold uppercase ${rarityColor(String(entry.rarity))}`}>{String(entry.rarity)}</span>
              )}
              {category === 'items' && !!entry.type && (
                <span className="text-[10px] text-parchment-400">{String(entry.type)}</span>
              )}
              {category === 'spells' && (
                <span className="text-[10px] text-parchment-400">
                  {entry.level === 0 ? 'Cantrip' : `Level ${entry.level}`} · {String(entry.school ?? '')}
                </span>
              )}
              {category === 'races' && (
                <span className="text-[10px] text-parchment-400">{String(entry.size ?? 'Medium')} · {String(entry.speed ?? 30)} ft</span>
              )}
              {category === 'classes' && (
                <span className="text-[10px] text-parchment-400">d{String(entry.hitDie ?? 8)} hit die</span>
              )}
              {category === 'backgrounds' && (
                <span className="text-[10px] text-parchment-400">
                  {((entry.skillProficiencies as string[]) ?? []).slice(0, 2).join(', ')}
                  {(entry.startingGold as number) > 0 ? ` · ${entry.startingGold} gp` : ''}
                </span>
              )}
            </div>
            {desc && <p className="text-xs text-parchment-500 truncate mt-0.5">{desc}</p>}
          </div>
          {confirmIdx === idx ? (
            <>
              <span className="text-xs text-red-700 shrink-0">Delete?</span>
              <button className="btn-danger text-xs shrink-0" onClick={() => { setConfirmIdx(null); onDelete(idx) }}>Delete</button>
              <button className="btn-secondary text-xs shrink-0" onClick={() => setConfirmIdx(null)}>Keep</button>
            </>
          ) : (
            <>
              <button className="btn-secondary text-xs shrink-0" onClick={() => onEdit(idx)}>Edit</button>
              <button className="text-xs text-red-400 hover:text-red-600 transition-colors shrink-0 px-1" title="Delete" onClick={() => setConfirmIdx(idx)}>✕</button>
            </>
          )}
        </div>
        )
      })}
    </div>
  )
}

// ─── Main Homebrew Component ───────────────────────────────────────────────

export default function Homebrew() {
  const [category, setCategory] = useState<Category>('items')
  const [store, setStore] = useState<HomebrewStore>({ items: [], spells: [], feats: [], races: [], classes: [], backgrounds: [] })
  const [editEntry, setEditEntry] = useState<Record<string, unknown> | null>(null)
  const [editIdx, setEditIdx] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')   // what an import added or left alone
  const { reload } = useContent()

  // Until your entries are read, nothing is saved or imported: the page couldn't tell which IDs are taken
  const [loadProblem, setLoadProblem] = useState('')
  useEffect(() => {
    loadHomebrewFromDisk().then(setStore).catch(err => setLoadProblem(`Couldn’t read your homebrew: ${problemText(err)} Then reload this page.`))
  }, [])
  useEffect(() => { setEditEntry(null); setEditIdx(null); setError('') }, [category])

  async function refreshStore() {
    const fresh = await loadHomebrewFromDisk().catch(() => null)
    if (!fresh) return   // what was saved is saved; the list catches up on the next read
    setStore(fresh)
    reload()
  }

  async function handleSave(entry: Record<string, unknown>) {
    if (!String(entry.name ?? '').trim()) { setError('Name is required.'); return }
    // Entries are files named by ID: never write over a different entry that has this ID already
    const slug = String(entry.slug ?? '')
    const previousSlug = editEntry ? String(editEntry.slug ?? '') : null
    const clash = (store[category] as Record<string, unknown>[]).find(e => e.slug === slug && slug !== previousSlug)
    if (clash) {
      setError(`There's already a homebrew entry with the ID “${slug}” (${String(clash.name ?? slug)}). Change the name, or change the ID.`)
      return
    }
    if (loadProblem) { setError(loadProblem); return }
    setError('')
    try {
      await saveHomebrewEntry(category as HomebrewCategory, entry)
      // The ID was changed while editing: the old file goes, or the entry would be there twice
      if (previousSlug && previousSlug !== slug) await deleteHomebrewEntry(category as HomebrewCategory, previousSlug)
    } catch (err) {
      setError(`Couldn’t save ${String(entry.name)}: ${problemText(err)}`)
      return
    }
    await refreshStore()
    setEditEntry(null)
    setEditIdx(null)
  }

  function handleEdit(idx: number) {
    setEditEntry(store[category][idx] as Record<string, unknown>)
    setEditIdx(idx)
  }

  async function handleDelete(idx: number) {
    const entry = store[category][idx] as Record<string, unknown>
    try { await deleteHomebrewEntry(category as HomebrewCategory, String(entry.slug ?? '')) } catch (err) {
      setError(`Couldn’t delete ${String(entry.name ?? entry.slug)}: ${problemText(err)}`)
      return
    }
    setError('')
    await refreshStore()
    if (editIdx === idx) { setEditEntry(null); setEditIdx(null) }
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (loadProblem) { setError(loadProblem); e.target.value = ''; return }
    let data: HomebrewStore
    try { data = await importHomebrew(file) as HomebrewStore } catch {
      setError('Failed to import — check the file is a valid homebrew entry or pack.')
      e.target.value = ''
      return
    }
    try {
      const isSingleEntry = data && !Array.isArray(data) && 'name' in data
      const categories: HomebrewCategory[] = ['spells', 'items', 'feats', 'races', 'classes', 'backgrounds']
      const incoming: [HomebrewCategory, Record<string, unknown>][] = isSingleEntry
        ? [[category as HomebrewCategory, data as unknown as Record<string, unknown>]]
        : categories.flatMap(cat => ((data[cat] ?? []) as Record<string, unknown>[]).map(e => [cat, e] as [HomebrewCategory, Record<string, unknown>]))
      // Never write over an entry you have with the same ID: identical ones are skipped, different
      // ones keep your version (delete yours first to take the imported one)
      const added: string[] = [], kept: string[] = []
      for (const [cat, raw] of incoming) {
        const entry: Record<string, unknown> = { ...raw, slug: String(raw.slug || autoSlug(String(raw.name ?? ''))) }
        if (!entry.slug) continue
        const mine = (store[cat] as Record<string, unknown>[]).find(e => e.slug === entry.slug)
        if (!mine) { await saveHomebrewEntry(cat, entry); added.push(String(entry.name ?? entry.slug)) }
        else if (stableJson(mine) !== stableJson(entry)) kept.push(String(entry.name ?? entry.slug))
      }
      await refreshStore()
      setError('')
      setNotice([
        added.length ? `Imported ${added.length} entr${added.length > 1 ? 'ies' : 'y'}: ${added.join(', ')}.` : 'Nothing new to import.',
        kept.length ? `Kept your version of ${kept.join(', ')} (the file has a different one; delete yours first to take it).` : '',
      ].filter(Boolean).join(' '))
    } catch (err) {
      // Entries saved before it stopped are there; importing again adds only what's still missing
      await refreshStore()
      setError(`The import stopped part way: ${problemText(err, 'check the file is a valid homebrew entry or pack.')}`)
    }
    e.target.value = ''
  }

  const entries = store[category] as Record<string, unknown>[]

  const formProps = { onSave: handleSave, onCancel: editIdx !== null ? () => { setEditEntry(null); setEditIdx(null) } : undefined }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-bold text-parchment-800">Homebrew Editor</h1>
        <div className="flex gap-2">
          <button className="btn-secondary text-sm" onClick={() => exportHomebrew(store)}>Export All</button>
          <label className="btn-secondary text-sm cursor-pointer">
            Import
            <input type="file" accept=".json" className="hidden" onChange={handleImport} />
          </label>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex gap-4 border-b border-parchment-200 mb-6">
        {(Object.keys(CATEGORY_LABELS) as Category[]).map(cat => (
          <button key={cat} onClick={() => setCategory(cat)}
            className={`pb-2 text-sm font-medium ${category === cat ? 'tab-active' : 'tab-inactive'}`}>
            {CATEGORY_LABELS[cat]} ({(store[cat] as unknown[]).length})
          </button>
        ))}
      </div>

      {(error || loadProblem) && <div role="alert" className="mb-4 p-3 rounded bg-red-50 border border-red-200 text-red-700 text-sm">{error || loadProblem}</div>}
      {notice && <div className="mb-4 p-3 rounded bg-green-50 border border-green-200 text-green-800 text-sm">{notice}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Form panel */}
        <div className={`card ${editIdx !== null ? 'ring-2 ring-[rgb(var(--accent))]' : ''}`}>
          <h2 className="section-header mb-4">
            {editIdx !== null ? `Editing: ${String(editEntry?.name ?? CATEGORY_SINGULAR[category])}` : `New ${CATEGORY_SINGULAR[category]}`}
          </h2>
          {category === 'items' && <ItemForm key={editIdx ?? 'new'} initial={editEntry ?? undefined} {...formProps} />}
          {category === 'spells' && <SpellForm key={editIdx ?? 'new'} initial={editEntry ?? undefined} {...formProps} />}
          {category === 'feats' && <FeatForm key={editIdx ?? 'new'} initial={editEntry ?? undefined} {...formProps} />}
          {category === 'races' && <RaceForm key={editIdx ?? 'new'} initial={editEntry ?? undefined} {...formProps} />}
          {category === 'classes' && <ClassForm key={editIdx ?? 'new'} initial={editEntry ?? undefined} {...formProps} />}
          {category === 'backgrounds' && <BackgroundForm key={editIdx ?? 'new'} initial={editEntry ?? undefined} {...formProps} />}
        </div>

        {/* List panel */}
        <div>
          <h2 className="section-header mb-4">Existing {CATEGORY_LABELS[category]} ({entries.length})</h2>
          <EntryList category={category} entries={entries} editIdx={editIdx} onEdit={handleEdit} onDelete={handleDelete} />
        </div>
      </div>

      <p className="mt-8 text-xs text-parchment-400">
        Homebrew is stored on disk and can be exported/imported as JSON to share between devices.
      </p>
    </div>
  )
}
