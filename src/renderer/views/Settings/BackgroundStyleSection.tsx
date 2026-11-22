import { useState } from 'react'
import type { BackgroundFit, Id } from '@shared/model'
import { BACKGROUND_FIT_OPTIONS, MAX_BACKGROUND_BLUR, backgroundStyleOf, blurApplies, isDefaultBackgroundStyle } from '@shared/backgroundStyle'
import { Button } from '../../components/Button'
import { ColorField } from '../../components/ColorField'
import { Select } from '../../components/Select'
import { Stage, stageBackgroundLayout } from '../../components/Stage'
import { pauseHistory, resumeHistory, useProjectStore } from '../../store/projectStore'

const ALIGN_STEPS = [0, 0.5, 1] as const
const ALIGN_NAMES = [
  ['Top left', 'Top', 'Top right'],
  ['Left', 'Centre', 'Right'],
  ['Bottom left', 'Bottom', 'Bottom right']
]

/** Story-wide layout of background pictures: colour behind, scaling, position and a blurred fill. */
export function BackgroundStyleSection() {
  const project = useProjectStore((s) => s.project)!
  const dir = useProjectStore((s) => s.dir)
  const setStyle = useProjectStore((s) => s.setBackgroundStyle)
  const reset = useProjectStore((s) => s.resetBackgroundStyle)
  const style = backgroundStyleOf(project)
  const backgrounds = Object.values(project.assets)
    .filter((a) => a.kind === 'background')
    .sort((a, b) => a.name.localeCompare(b.name))
  const [previewId, setPreviewId] = useState<Id | null>(null)
  const preview = backgrounds.find((a) => a.id === previewId) ?? backgrounds[0] ?? null
  const blurOn = blurApplies(style)

  return (
    <section className="settings-section">
      <h2 className="settings-heading">Backgrounds</h2>
      <p className="settings-note">
        How every background picture sits on the screen, in every scene. Pictures that are smaller than the {project.meta.width} × {project.meta.height}{' '}
        screen, or a different shape, leave empty space; choose what fills it.
      </p>

      <div className="bg-style">
        <div className="bg-style-preview">
          {preview ? (
            <Stage
              stage={{ background: preview.id, sprites: [], music: null }}
              assets={project.assets}
              characters={project.characters}
              dir={dir}
              backgroundLayout={stageBackgroundLayout(project)}
            />
          ) : (
            <div className="bg-style-empty">Upload a background in Assets to see a preview here.</div>
          )}
          {backgrounds.length > 1 && (
            <Select<string>
              label="Preview with"
              value={preview?.id ?? ''}
              options={backgrounds.map((a) => ({ value: a.id, label: a.name }))}
              onChange={setPreviewId}
            />
          )}
        </div>

        <div className="bg-style-fields">
          <Select<BackgroundFit>
            label="Scaling"
            value={style.fit}
            options={BACKGROUND_FIT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            onChange={(fit) => setStyle({ fit })}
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
                      onClick={() => setStyle({ xalign: x, yalign: y })}
                    >
                      <span />
                    </button>
                  )
                })
              )}
            </div>
          </div>

          <ColorField label="Colour behind the picture" value={style.color} onChange={(color) => setStyle({ color })} />

          <div className="field">
            <label className="field-label" htmlFor="bg-blur">
              Blurred edges {style.blur > 0 ? `(${style.blur})` : '(off)'}
            </label>
            <input
              id="bg-blur"
              type="range"
              min={0}
              max={MAX_BACKGROUND_BLUR}
              step={1}
              value={style.blur}
              disabled={style.fit === 'cover' || style.fit === 'fill'}
              onPointerDown={() => pauseHistory()}
              onPointerUp={() => resumeHistory()}
              onChange={(e) => setStyle({ blur: Number(e.target.value) })}
            />
            <p className="settings-note">
              {style.fit === 'cover' || style.fit === 'fill'
                ? 'Not needed: with Fill or Stretch the picture already covers the screen.'
                : blurOn
                  ? 'The empty space is filled with a blurred, enlarged copy of the same picture.'
                  : 'Drag to fill the empty space with a blurred copy of the picture instead of the plain colour.'}
            </p>
          </div>

          <div className="settings-actions">
            <Button disabled={isDefaultBackgroundStyle(project.backgroundStyle)} onClick={reset} title="Real size, bottom centre, black: Ren'Py's own behaviour">
              Reset to Ren'Py default
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}
