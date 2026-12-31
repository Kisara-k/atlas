import { MoreHorizontal } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { DENSITY, TEXT_SIZE, ZOOM, type AppearanceSettings as Settings, type Density, type Mode, type NumberSetting, type PresetSummary, type SystemSwitch } from '../appearance'
import { ColorSwatch, SavedColorMenu } from './ColorPicker'
import { Combobox, Select } from './Combobox'
import { FieldRow } from './FieldRow'
import { installedFonts } from './fonts'
import { LevelSlider, type Level } from './LevelSlider'
import { LinkedSliders, type LinkedSliderRow } from './LinkedSliders'
import { Slider } from './Slider'
import { toast } from './toast'
import { ToggleBar } from './ToggleBar'
import { useAppearance, useReducedMotion } from './useAppearance'

const ACCENTS = [
  { label: 'Green', value: '#5fe0a8' }, { label: 'Blue', value: '#5b9cf5' }, { label: 'Orange', value: '#f5a25b' },
  { label: 'Pink', value: '#f06b8f' }, { label: 'Purple', value: '#a78bfa' },
]
const BACKGROUNDS = [
  { label: 'Green', value: '#2f6f5a' }, { label: 'Gray', value: '#5f6368' }, { label: 'Blue', value: '#3d5a80' }, { label: 'Purple', value: '#6a4c7a' },
]
const MODES: { label: string; value: Mode }[] = [{ label: 'System', value: 'system' }, { label: 'Light', value: 'light' }, { label: 'Dark', value: 'dark' }]
const SWITCH: { label: string; value: SystemSwitch }[] = [{ label: 'System', value: 'system' }, { label: 'On', value: 'on' }, { label: 'Off', value: 'off' }]
const DENSITIES: Level<Density>[] = (Object.keys(DENSITY) as Density[]).map((value) => ({
  value, label: value[0].toUpperCase() + value.slice(1), marked: value === 'comfortable' || value === 'compact' || value === 'dense',
}))

/**
 * Every appearance setting of the app in the surrounding AppearanceProvider, its presets and a
 * working preview. Put it in a panel; every change applies and is saved at once.
 */
export function AppearanceSettings() {
  const { state, error, patch, preview } = useAppearance()
  const reducedMotion = useReducedMotion()
  const id = useId()
  if (!state) return error ? <p className="field-problem" role="alert">{error}</p> : <p className="muted">Loading</p>
  const v = state.settings
  const switchRow = (key: 'animations' | 'transparency', label: string, systemOff: boolean) => (
    <FieldRow label={label} id={`${id}-${key}`} note={v[key] === 'system' && systemOff && 'Turned off in Windows settings'}>
      <ToggleBar aria-labelledby={`${id}-${key}`} value={v[key]} options={SWITCH} onChange={(value) => void patch({ [key]: value })} />
    </FieldRow>
  )
  const colorRow = (key: 'accent' | 'surface', label: string, choices: typeof ACCENTS) => (
    <FieldRow label={label} id={`${id}-${key}`}>
      <div className="swatches" role="group" aria-labelledby={`${id}-${key}`}>
        {choices.map((c) => <ColorSwatch key={c.value} label={c.label} color={c.value} selected={v[key] === c.value} onSelect={() => void patch({ [key]: c.value })} />)}
        <SavedColorMenu label={`Custom ${label.toLowerCase()}`} selection={choices.some((c) => c.value === v[key]) ? '' : v[key]}
          seed={v[key]} onSelect={(color) => void patch({ [key]: color })} />
      </div>
    </FieldRow>
  )
  const scrollbarRow = (key: 'scrollbar_opacity' | 'scrollbar_highlight', label: string) => (
    <FieldRow label={label}>
      <Slider aria-label={`Scrollbar ${label.toLowerCase()}`} min={0} max={100} unit="%" value={v[key]}
        onPreview={(value) => preview(key, value)} onChange={(value) => void patch({ [key]: value })} />
    </FieldRow>
  )
  return (
    <div className="stack">
      <FieldRow label="Preview"><Preview /></FieldRow>
      <PresetRows />
      <FieldRow label="Mode" id={`${id}-mode`}>
        <ToggleBar aria-labelledby={`${id}-mode`} value={v.mode} onChange={(mode) => void patch({ mode })} options={MODES} />
      </FieldRow>
      {switchRow('animations', 'Animation effects', reducedMotion)}
      {switchRow('transparency', 'Transparency effects', !state.transparency_available)}
      <FieldRow label="Increase contrast" htmlFor={`${id}-contrast`}>
        <input id={`${id}-contrast`} type="checkbox" role="switch" className="switch" checked={v.contrast === 'more'}
          onChange={(e) => void patch({ contrast: e.target.checked ? 'more' : 'standard' })} />
      </FieldRow>

      <h3 className="subhead">Text and layout</h3>
      <FieldRow label="Font" htmlFor={`${id}-font`}>
        <Combobox id={`${id}-font`} value={v.font} onChange={(font) => void patch({ font })} options={fontOptions(v.font)} />
      </FieldRow>
      {/* These apply on release: while dragging, the slider would move away from the pointer. */}
      <FieldRow label="Text size">
        <Slider aria-label="Text size" min={TEXT_SIZE.min} max={TEXT_SIZE.max} step={5} unit="%" value={v.text_size} onChange={(text_size) => void patch({ text_size })} />
      </FieldRow>
      {state.zoom_available && <FieldRow label="Zoom">
        <Slider aria-label="Zoom" min={ZOOM.min} max={ZOOM.max} step={5} unit="%" value={v.zoom} onChange={(zoom) => void patch({ zoom })} />
      </FieldRow>}
      <FieldRow label="Density">
        <LevelSlider aria-label="Density" value={v.density} onChange={(density) => void patch({ density })} levels={DENSITIES} />
      </FieldRow>

      <h3 className="subhead">Colors</h3>
      {colorRow('accent', 'Accent color', ACCENTS)}
      {colorRow('surface', 'Background color', BACKGROUNDS)}

      <h3 className="subhead">Corner rounding</h3>
      <Sliders what="corner rounding" max={20} unit="px" keys={['radius', 'field_corners', 'button_corners']} />
      <h3 className="subhead">Border opacity</h3>
      <Sliders what="border opacity" max={100} unit="%" keys={['panel_border', 'field_border', 'button_border']}
        fixed={v.contrast === 'more' ? { value: 100, note: 'Always 100% while Increase contrast is on' } : undefined} />

      <h3 className="subhead">Scrollbars</h3>
      {scrollbarRow('scrollbar_opacity', 'Opacity')}
      {scrollbarRow('scrollbar_highlight', 'Opacity on hover')}

      {error && <p className="field-problem" role="alert">{error}</p>}
      {state.warnings.length > 0 && <ul className="theme-warnings" aria-label="Problems with the settings files">
        {state.warnings.map((w) => <li key={w}>{w}</li>)}
      </ul>}
    </div>
  )
}

/** The fonts to choose from. One set by hand in the settings file is listed too, installed or not. */
function fontOptions(current: string) {
  const names = installedFonts()
  const all = current === 'system' || names.includes(current) ? names : [current, ...names]
  return [{ value: 'system', label: 'Windows default' }, ...all.map((name) => ({ value: name, label: name }))]
}

/** Panels, fields and buttons, each of the last two linked to the one above or on its own. */
function Sliders({ what, max, unit, keys, fixed }: {
  what: string; max: number; unit: string; keys: [NumberSetting, NumberSetting, NumberSetting]
  /** What Increase contrast sets the field value to. */
  fixed?: LinkedSliderRow['fixed']
}) {
  const { state, patch, preview } = useAppearance()
  if (!state) return null
  return <LinkedSliders what={what} min={0} max={max} unit={unit} rows={keys.map((key, i) => ({
    label: ['Panels', 'Input fields', 'Buttons'][i], value: state.effective[key], linked: i ? state.settings[key] === 'linked' : undefined,
    fixed: i === 1 ? fixed : undefined,
    onPreview: (value) => preview(key, value), onChange: (value) => void patch({ [key]: value ?? 'linked' } as Partial<Settings>),
  }))} />
}

const SYNC_HELP = 'On: your changes are saved to the preset, and every app synced with it gets them. '
  + 'Off: your changes stay in this app. Turning this on replaces your current settings with the preset.'

function PresetRows() {
  const { state, applyPreset, savePreset, reset, setSync } = useAppearance()
  const id = useId()
  if (!state) return null
  const preset = state.presets.find((p) => p.id === state.preset) ?? null
  return (
    <>
      <FieldRow label="Preset" htmlFor={`${id}-preset`}>
        <div className="row field-fill">
          <Select id={`${id}-preset`} value={preset?.id ?? ''} onChange={(next) => void applyPreset(next || null, state.synced)}
            options={[{ value: '', label: 'No preset' }, ...state.presets.map((p) => ({ value: p.id, label: p.name }))]} />
          <PresetMenu preset={preset} />
          {preset && state.modified && <span className="muted">Modified</span>}
          {preset && state.modified && <button className="btn" type="button" data-tooltip={`Save your changes to ${preset.name}`}
            onClick={() => void savePreset().then((ok) => { if (ok) toast(`Preset "${preset.name}" updated`) })}>Update preset</button>}
          {state.modified && <button className="btn ghost" type="button" onClick={() => void reset()}
            data-tooltip={preset ? `Go back to the settings saved in ${preset.name}` : undefined}>{preset ? 'Discard changes' : 'Reset to defaults'}</button>}
        </div>
      </FieldRow>
      <NewPresetRow />
      <FieldRow label="Sync with preset" htmlFor={`${id}-sync`}>
        <input id={`${id}-sync`} type="checkbox" role="switch" className="switch" checked={state.synced} disabled={!preset}
          aria-describedby={`${id}-note`} data-tooltip={SYNC_HELP} onChange={(e) => void setSync(e.target.checked)} />
        <span className="muted" id={`${id}-note`}>
          {!preset ? 'Select a preset first'
            : state.synced ? `Your changes are saved to ${preset.name} automatically`
              : `Your changes aren't saved to ${preset.name} automatically`}
        </span>
      </FieldRow>
    </>
  )
}

/** Rename, reset or delete, and the folder for the chosen preset, in a popover beside the preset list. */
function PresetMenu({ preset }: { preset: PresetSummary | null }) {
  const { state, renamePreset, resetPreset, deletePreset, revealPresets } = useAppearance()
  const id = useId()
  const anchor = `--preset-menu-${id.replace(/[^a-zA-Z0-9]/g, '')}`
  const menu = useRef<HTMLDivElement>(null)
  const [name, setName] = useState(preset?.name ?? '')
  const [seen, setSeen] = useState(preset?.name)
  if (preset?.name !== seen) { setSeen(preset?.name); setName(preset?.name ?? '') }
  const close = () => menu.current?.hidePopover()
  return (
    <>
      <button type="button" className="btn ghost icon" popoverTarget={id} style={{ anchorName: anchor }} aria-label="Preset options" title="Preset options">
        <MoreHorizontal aria-hidden="true" />
      </button>
      <div ref={menu} id={id} popover="auto" className="popover menu preset-menu" style={{ positionAnchor: anchor }}>
        {preset && <form className="row" onSubmit={(e) => {
          e.preventDefault()
          if (name.trim() && name.trim() !== preset.name) void renamePreset(preset.id, name.trim()).then((ok) => { if (ok) toast('Preset renamed') })
          close()
        }}>
          <input className="input" value={name} maxLength={60} aria-label="Preset name" onChange={(e) => setName(e.target.value)} />
          <button className="btn" type="submit" disabled={!name.trim() || name.trim() === preset.name}>Rename</button>
        </form>}
        {preset && !preset.built_in && <button type="button" className="menu-item danger" onClick={() => {
          close()
          void deletePreset(preset.id).then((ok) => { if (ok) toast(`Preset "${preset.name}" deleted`) })
        }}>Delete preset</button>}
        {preset?.edited && <button type="button" className="menu-item" onClick={() => {
          close()
          void resetPreset(preset.id).then((ok) => { if (ok) toast('Default settings restored') })
        }}>Restore default settings</button>}
        <button type="button" className="menu-item" title={state?.paths.presets} onClick={() => { close(); void revealPresets() }}>Open presets folder</button>
      </div>
    </>
  )
}

const SAMPLE_OPTIONS = ['Option 1', 'Option 2', 'Option 3'].map((label) => ({ value: label, label }))

/** Working sample controls: hover, focus, press and choose show what the settings above do. Nothing here is saved. */
function Preview() {
  const [selected, setSelected] = useState(true)
  const [option, setOption] = useState(SAMPLE_OPTIONS[0].value)
  return (
    <div className="row field-fill appearance-preview" role="group" aria-label="Preview">
      <button type="button" className="btn primary">Primary</button>
      <button type="button" className="btn">Secondary</button>
      <button type="button" className="chip" aria-pressed={selected} onClick={() => setSelected(!selected)}>Toggle</button>
      <span className="badge accent">12</span>
      <input className="input" style={{ width: 80 }} defaultValue="Text" autoComplete="off" aria-label="Sample text field" />
      <Select aria-label="Sample dropdown" value={option} onChange={setOption} options={SAMPLE_OPTIONS} />
      <label className="check"><input type="checkbox" defaultChecked />Checkbox</label>
    </div>
  )
}

function NewPresetRow() {
  const { createPreset } = useAppearance()
  const id = useId()
  const [name, setName] = useState('')
  return (
    <FieldRow label="New preset" htmlFor={id}>
      <form className="row field-fill" onSubmit={(e) => {
        e.preventDefault()
        const saved = name.trim()
        if (saved) { void createPreset(saved).then((ok) => { if (ok) toast(`Preset "${saved}" saved`) }); setName('') }
      }}>
        <input id={id} className="input" value={name} maxLength={60} placeholder="Preset name" onChange={(e) => setName(e.target.value)} />
        <button className="btn" type="submit" disabled={!name.trim()}>Save as new preset</button>
      </form>
    </FieldRow>
  )
}
