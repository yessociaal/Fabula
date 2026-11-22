import { useEffect, useState } from 'react'
import type { BackgroundFit, BackgroundStyle, Id } from '@shared/model'
import {
  BACKGROUND_FIT_OPTIONS,
  MAX_BACKGROUND_BLUR,
  backgroundStyleFor,
  backgroundStyleOf,
  blurApplies,
  isDefaultBackgroundStyle,
  zoomOf
} from '@shared/backgroundStyle'
import { Button } from '../../components/Button'
import { ColorField } from '../../components/ColorField'
import { Select } from '../../components/Select'
import { Stage, stageBackgroundLayout } from '../../components/Stage'
import { pauseHistory, resumeHistory, useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'

const ALIGN_STEPS = [0, 0.5, 1] as const
const ALIGN_NAMES = [
  ['Top left', 'Top', 'Top right'],
  ['Left', 'Centre', 'Right'],
  ['Bottom left', 'Bottom', 'Bottom right']
]

/** A slider whose whole drag is one undo step. */
function Slider({ id, label, value, min, max, step, onChange, disabled }: { id: string; label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onPointerDown={() => pauseHistory()}
        onPointerUp={() => resumeHistory()}
        onPointerCancel={() => resumeHistory()}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}

/** The controls for one layout (story-wide, or one picture's own). */
function LayoutFields({ style, onChange }: { style: BackgroundStyle; onChange: (patch: Partial<BackgroundStyle>) => void }) {
  const covers = style.fit === 'cover' || style.fit === 'fill'
  const zoom = zoomOf(style)
  return (
    <>
      <Select<BackgroundFit>
        label="Scaling"
        value={style.fit}
        options={BACKGROUND_FIT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
        onChange={(fit) => onChange({ fit })}
      />
      <p className="settings-note">{BACKGROUND_FIT_OPTIONS.find((o) => o.value === style.fit)?.hint}</p>

      <div className="field">
        <span className="field-label">Position</span>
        <div className="bg-align-grid" role="group" aria-label="Position">
          {ALIGN_STEPS.map((y, row) =>
            ALIGN_STEPS.map((x, col) => {
              const active = style.xalign === x && style.yalign === y
              return (
                <button
                  key={`${row}-${col}`}
                  type="button"
                  className={`bg-align-cell ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  title={ALIGN_NAMES[row][col]}
                  aria-label={ALIGN_NAMES[row][col]}
                  onClick={() => onChange({ xalign: x, yalign: y })}
                >
                  <span />
                </button>
              )
            })
          )}
        </div>
      </div>
      <Slider id="bg-x" label={`Left ↔ right (${Math.round(style.xalign * 100)}%)`} value={style.xalign} min={0} max={1} step={0.01} onChange={(xalign) => onChange({ xalign })} />
      <Slider id="bg-y" label={`Top ↕ bottom (${Math.round(style.yalign * 100)}%)`} value={style.yalign} min={0} max={1} step={0.01} onChange={(yalign) => onChange({ yalign })} />
      <Slider id="bg-zoom" label={`Zoom (${Math.round(zoom * 100)}%)`} value={zoom} min={0.25} max={3} step={0.01} onChange={(z) => onChange({ zoom: Math.abs(z - 1) < 0.005 ? 1 : z })} />

      <ColorField label="Colour behind the picture" value={style.color} onChange={(color) => onChange({ color })} />

      <Slider
        id="bg-blur"
        label={`Blurred edges ${style.blur > 0 ? `(${style.blur})` : '(off)'}`}
        value={style.blur}
        min={0}
        max={MAX_BACKGROUND_BLUR}
        step={1}
        disabled={covers && zoom >= 1}
        onChange={(blur) => onChange({ blur })}
      />
      <p className="settings-note">
        {covers && zoom >= 1
          ? 'Not needed: with Fill or Stretch the picture already covers the screen.'
          : blurApplies(style)
            ? 'The empty space is filled with a blurred, enlarged copy of the same picture.'
            : 'Drag to fill the empty space with a blurred copy of the picture instead of the plain colour.'}
      </p>
    </>
  )
}

/** Layout of background pictures: for all of them, or for one picture on its own. */
export function BackgroundStyleSection() {
  const project = useProjectStore((s) => s.project)!
  const dir = useProjectStore((s) => s.dir)
  const setStyle = useProjectStore((s) => s.setBackgroundStyle)
  const reset = useProjectStore((s) => s.resetBackgroundStyle)
  const setAssetDisplay = useProjectStore((s) => s.setAssetDisplay)
  const focusId = useUiStore((s) => s.backgroundFocusId)
  const backgrounds = Object.values(project.assets)
    .filter((a) => a.kind === 'background')
    .sort((a, b) => a.name.localeCompare(b.name))
  const [pictureId, setPictureId] = useState<Id | null>(focusId)
  const picture = backgrounds.find((a) => a.id === pictureId) ?? backgrounds[0] ?? null
  const [scope, setScope] = useState<'all' | 'one'>(picture?.display ? 'one' : 'all')

  // Coming from a Background block: show that picture, and its own layout when it has one.
  useEffect(() => {
    if (!focusId) return
    setPictureId(focusId)
    setScope(project.assets[focusId]?.display ? 'one' : 'all')
    useUiStore.setState({ backgroundFocusId: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId])

  const ownCount = backgrounds.filter((a) => a.display).length
  const storyStyle = backgroundStyleOf(project)
  const editing = scope === 'one' && picture ? backgroundStyleFor(project, picture) : storyStyle

  return (
    <section className="settings-section">
      <h2 className="settings-heading">Backgrounds</h2>
      <p className="settings-note">
        How background pictures sit on the {project.meta.width} × {project.meta.height} screen. Pictures that are smaller or a different shape leave empty
        space; choose what fills it. Set it for all pictures, and give single pictures their own layout where they need different spacing.
      </p>

      <div className="bg-style">
        <div className="bg-style-preview">
          {picture ? (
            <Stage
              stage={{ background: picture.id, sprites: [], music: null }}
              assets={project.assets}
              characters={project.characters}
              dir={dir}
              backgroundLayout={stageBackgroundLayout(project)}
            />
          ) : (
            <div className="bg-style-empty">Upload a background in Assets to see a preview here.</div>
          )}
          {backgrounds.length > 0 && (
            <Select<string>
              label="Picture"
              value={picture?.id ?? ''}
              options={backgrounds.map((a) => ({ value: a.id, label: a.display ? `${a.name} (own layout)` : a.name }))}
              onChange={(id) => {
                setPictureId(id)
                setScope(project.assets[id]?.display ? 'one' : 'all')
              }}
            />
          )}
        </div>

        <div className="bg-style-fields">
          {picture && (
            <div className="segmented" role="radiogroup" aria-label="Which pictures to change">
              <button type="button" role="radio" aria-checked={scope === 'all'} className={scope === 'all' ? 'active' : ''} onClick={() => setScope('all')}>
                All backgrounds
              </button>
              <button type="button" role="radio" aria-checked={scope === 'one'} className={scope === 'one' ? 'active' : ''} onClick={() => setScope('one')}>
                Only this picture
              </button>
            </div>
          )}

          {scope === 'one' && picture && !picture.display ? (
            <>
              <p className="settings-note">"{picture.name}" uses the layout for all backgrounds.</p>
              <Button onClick={() => setAssetDisplay(picture.id, {})}>Give this picture its own layout</Button>
            </>
          ) : (
            <LayoutFields
              key={scope === 'one' && picture ? picture.id : 'all'}
              style={editing}
              onChange={(patch) => (scope === 'one' && picture ? setAssetDisplay(picture.id, patch) : setStyle(patch))}
            />
          )}

          {scope === 'all' && ownCount > 0 && (
            <p className="settings-note">
              {ownCount === 1 ? '1 picture has' : `${ownCount} pictures have`} its own layout and {ownCount === 1 ? 'is' : 'are'} not changed here.
            </p>
          )}

          <div className="settings-actions">
            {scope === 'one' && picture?.display ? (
              <Button onClick={() => setAssetDisplay(picture.id, null)} title="Remove this picture's own layout">
                Use the layout for all backgrounds
              </Button>
            ) : scope === 'all' ? (
              <Button disabled={isDefaultBackgroundStyle(project.backgroundStyle)} onClick={reset} title="Real size, bottom centre, black: Ren'Py's own behaviour">
                Reset to Ren'Py default
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}
