import type { AnyAudioChannel, AssetKind, AudioChannel, Transition } from './model'

/** Music channels in the order the editor lists them. Layers 2 and 3 play at the same time as Music. */
export const MUSIC_CHANNELS: { value: AudioChannel; label: string }[] = [
  { value: 'music', label: 'Music' },
  { value: 'music2', label: 'Music layer 2 (plays with the music)' },
  { value: 'music3', label: 'Music layer 3 (plays with the music)' },
  { value: 'ambient', label: 'Ambient (plays under the music)' }
]

/** Every channel a Stop or Volume block can act on. */
export const ANY_CHANNELS: { value: AnyAudioChannel; label: string }[] = [...MUSIC_CHANNELS, { value: 'sound', label: 'Sound effects' }]

const SHORT: Record<AnyAudioChannel, string> = {
  music: 'music',
  music2: 'music layer 2',
  music3: 'music layer 3',
  ambient: 'ambient',
  sound: 'sound effects'
}

export function channelName(channel: AnyAudioChannel): string {
  return SHORT[channel] ?? channel
}

/** The kind of asset a music channel plays. */
export function channelAssetKind(channel: AudioChannel): Extract<AssetKind, 'music' | 'ambient'> {
  return channel === 'ambient' ? 'ambient' : 'music'
}

/** Channels Ren'Py does not have on its own; the game registers them before they are used. */
export const EXTRA_CHANNELS: Record<string, { mixer: 'music' | 'sfx' }> = {
  ambient: { mixer: 'sfx' },
  music2: { mixer: 'music' },
  music3: { mixer: 'music' }
}

/** A volume between 0 and 1. Missing means full volume. */
export function volumeOf(v: number | undefined): number {
  if (v === undefined || !Number.isFinite(v)) return 1
  return Math.min(1, Math.max(0, v))
}

export function percent(v: number | undefined): string {
  return `${Math.round(volumeOf(v) * 100)}%`
}

/** The part of a sound file that plays: start and end in seconds, end null = to the end of the file. */
export function soundRange(start: number | undefined, end: number | null | undefined): { start: number; end: number | null } {
  const s = start !== undefined && Number.isFinite(start) && start > 0 ? start : 0
  const e = end !== undefined && end !== null && Number.isFinite(end) && end > s ? end : null
  return { start: s, end: e }
}

/**
 * How long each transition lasts by default in Ren'Py (renpy/common/00definitions.rpy), in seconds.
 * hpunch / vpunch: the time the screen shakes.
 */
export const TRANSITION_DEFAULT_SECONDS: Record<Exclude<Transition, 'none'>, number> = {
  dissolve: 0.5,
  fade: 1,
  pixellate: 1,
  hpunch: 0.275,
  vpunch: 0.275,
  wipeleft: 1,
  wiperight: 1,
  slideleft: 1,
  slideright: 1,
  moveinleft: 0.5,
  moveinright: 0.5,
  moveoutleft: 0.5,
  moveoutright: 0.5,
  zoomin: 0.5,
  zoomout: 0.5
}

/** The duration a block asks for, or null when it uses the transition's own speed. */
export function customDuration(transition: Transition, duration: number | null | undefined): number | null {
  if (transition === 'none' || duration === null || duration === undefined || !Number.isFinite(duration) || duration <= 0) return null
  return Math.abs(duration - TRANSITION_DEFAULT_SECONDS[transition]) < 1e-9 ? null : duration
}

/** How long a transition takes, in seconds (0 for none). */
export function transitionSeconds(transition: Transition, duration: number | null | undefined): number {
  if (transition === 'none') return 0
  return customDuration(transition, duration) ?? TRANSITION_DEFAULT_SECONDS[transition]
}
