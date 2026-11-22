import type { CoreBlock } from '@shared/model'
import { AssetPicker } from '../../../components/AssetPicker'
import { NumberField } from '../../../components/NumberField'
import { VolumeSlider } from '../../../components/VolumeSlider'
import { WaveformTrim } from '../../../components/WaveformTrim'
import { pauseHistory, resumeHistory, useProjectStore } from '../../../store/projectStore'
import { useBlockPatch, type InspectorProps } from './types'

type PlaySound = Extract<CoreBlock, { type: 'playSound' }>

export function PlaySoundInspector({ sceneId, block }: InspectorProps<PlaySound>) {
  const patch = useBlockPatch<PlaySound>(sceneId, block.id)
  const dir = useProjectStore((s) => s.dir)
  const asset = useProjectStore((s) => (block.assetId ? s.project?.assets[block.assetId] : undefined))
  return (
    <>
      <div className="field">
        <span className="field-label">Sound</span>
        <AssetPicker kind="sound" value={block.assetId} onChange={(assetId) => patch({ assetId, start: undefined, end: undefined })} />
      </div>
      {asset && dir && (
        <div className="field">
          <span className="field-label">Part to play</span>
          <WaveformTrim
            key={asset.id}
            asset={asset}
            dir={dir}
            start={block.start}
            end={block.end}
            fadeIn={block.fadeIn}
            volume={block.volume}
            onChange={({ start, end }) => patch({ start, end })}
            onDragStart={pauseHistory}
            onDragEnd={resumeHistory}
          />
        </div>
      )}
      <NumberField label="Fade in (seconds)" min={0} step={0.1} value={block.fadeIn ?? 0} onChange={(fadeIn) => patch({ fadeIn })} />
      <VolumeSlider label="Volume" value={block.volume} onChange={(volume) => patch({ volume })} />
      <p className="field-hint">To fade a sound out, add a "Stop music / sound" block on the Sound effects channel with a fade out.</p>
    </>
  )
}
