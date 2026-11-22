import { useId } from 'react'
import { volumeOf } from '@shared/audio'
import { pauseHistory, resumeHistory } from '../store/projectStore'

interface VolumeSliderProps {
  label: string
  /** 0 to 1; undefined is full volume. */
  value: number | undefined
  onChange: (value: number) => void
  hint?: string
}

/** A 0–100 % slider. One drag is one undo step. */
export function VolumeSlider({ label, value, onChange, hint }: VolumeSliderProps) {
  const id = useId()
  const v = volumeOf(value)
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label} <span className="field-value">{Math.round(v * 100)}%</span>
      </label>
      <input
        id={id}
        type="range"
        className="range-input"
        min={0}
        max={100}
        step={1}
        value={Math.round(v * 100)}
        onPointerDown={() => pauseHistory()}
        onPointerUp={() => resumeHistory()}
        onPointerCancel={() => resumeHistory()}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
      />
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  )
}
