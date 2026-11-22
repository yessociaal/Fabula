import type { AnyAudioChannel, AudioChannel } from '@shared/model'
import { ANY_CHANNELS, MUSIC_CHANNELS } from '@shared/audio'
import { Select } from '../../../components/Select'

/** The music channels: Music, two extra music layers that play at the same time, and Ambient. */
export function ChannelSelect({ value, onChange }: { value: AudioChannel; onChange: (v: AudioChannel) => void }) {
  return <Select<AudioChannel> label="Channel" value={value} options={MUSIC_CHANNELS} onChange={onChange} />
}

/** The music channels plus Sound effects (for Stop and Volume blocks). */
export function AnyChannelSelect({ value, onChange }: { value: AnyAudioChannel; onChange: (v: AnyAudioChannel) => void }) {
  return <Select<AnyAudioChannel> label="Channel" value={value} options={ANY_CHANNELS} onChange={onChange} />
}
