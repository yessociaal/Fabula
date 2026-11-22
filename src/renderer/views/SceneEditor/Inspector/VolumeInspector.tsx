import type { CoreBlock } from '@shared/model'
import { NumberField } from '../../../components/NumberField'
import { VolumeSlider } from '../../../components/VolumeSlider'
import { AnyChannelSelect } from './ChannelSelect'
import { useBlockPatch, type InspectorProps } from './types'

type VolumeBlock = Extract<CoreBlock, { type: 'volume' }>

/** Change how loud a channel is from this point on. */
export function VolumeInspector({ sceneId, block }: InspectorProps<VolumeBlock>) {
  const patch = useBlockPatch<VolumeBlock>(sceneId, block.id)
  return (
    <>
      <AnyChannelSelect value={block.channel} onChange={(channel) => patch({ channel })} />
      <VolumeSlider
        label="Volume"
        value={block.volume}
        onChange={(volume) => patch({ volume })}
        hint="100% is as loud as the track was started. It stays at this level, also for the next track on this channel, until another Volume block changes it."
      />
      <NumberField label="Fade to it over (seconds)" min={0} step={0.5} value={block.fade} onChange={(fade) => patch({ fade })} />
    </>
  )
}
