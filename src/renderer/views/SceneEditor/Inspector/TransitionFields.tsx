import type { Transition } from '@shared/model'
import { TRANSITION_DEFAULT_SECONDS, transitionSeconds } from '@shared/audio'
import { NumberField } from '../../../components/NumberField'
import { Select } from '../../../components/Select'
import { TRANSITION_OPTIONS } from '../editorHelpers'

interface TransitionFieldsProps {
  transition: Transition
  duration: number | null | undefined
  onChange: (patch: { transition?: Transition; duration?: number | null }) => void
}

/** The transition dropdown and, once one is picked, how long it takes (its own speed unless changed). */
export function TransitionFields({ transition, duration, onChange }: TransitionFieldsProps) {
  const standard = transition === 'none' ? null : TRANSITION_DEFAULT_SECONDS[transition]
  const custom = transition !== 'none' && duration !== null && duration !== undefined && duration > 0
  return (
    <>
      <Select<Transition> label="Transition" value={transition} options={TRANSITION_OPTIONS} onChange={(t) => onChange({ transition: t })} />
      {standard !== null && (
        <div className="field">
          <NumberField
            label={transition === 'hpunch' || transition === 'vpunch' ? 'Shake for (seconds)' : 'Duration (seconds)'}
            min={0.05}
            max={30}
            step={0.1}
            value={transitionSeconds(transition, duration)}
            onChange={(d) => onChange({ duration: Math.abs(d - standard) < 1e-9 ? null : d })}
          />
          <p className="field-hint">
            {custom ? (
              <>
                Normal speed is {standard} s.{' '}
                <button type="button" className="link-button" onClick={() => onChange({ duration: null })}>
                  Use normal speed
                </button>
              </>
            ) : (
              'Normal speed. Lower is faster, higher is slower.'
            )}
          </p>
        </div>
      )}
    </>
  )
}
