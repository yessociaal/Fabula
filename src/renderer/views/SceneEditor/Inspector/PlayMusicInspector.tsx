import type { CoreBlock } from '@shared/model'
import { channelAssetKind } from '@shared/audio'
import { VolumeSlider } from '../../../components/VolumeSlider'
import { AssetPicker } from '../../../components/AssetPicker'
import { NumberField } from '../../../components/NumberField'
import { ChannelSelect } from './ChannelSelect'
import { useBlockPatch, type InspectorProps } from './types'

type PlayMusic = Extract<CoreBlock, { type: 'playMusic' }>

export function PlayMusicInspector({ sceneId, block }: InspectorProps<PlayMusic>) {
  const patch = useBlockPatch<PlayMusic>(sceneId, block.id)
  return (
    <>
      <ChannelSelect
        value={block.channel}
        onChange={(channel) => patch(channelAssetKind(channel) === channelAssetKind(block.channel) ? { channel } : { channel, assetId: null })}
      />
      <div className="field">
        <span className="field-label">{block.channel === 'ambient' ? 'Ambient sound' : 'Track'}</span>
        <AssetPicker
          key={block.channel}
          kind={channelAssetKind(block.channel)}
          value={block.assetId}
          onChange={(assetId) => patch({ assetId })}
        />
      </div>
      <NumberField label="Fade in (seconds)" min={0} step={0.5} value={block.fadeIn} onChange={(fadeIn) => patch({ fadeIn })} />
      <VolumeSlider
        label="Volume"
        value={block.volume}
        onChange={(volume) => patch({ volume })}
        hint="How loud this track plays at most. Use a Volume block to change it later in the story."
      />
      <label className="check-row">
        <input type="checkbox" checked={block.loop} onChange={(e) => patch({ loop: e.target.checked })} />
        Loop
      </label>
    </>
  )
}
