import { useEffect, useRef } from 'react'
import { MUSIC_CHANNELS } from '@shared/audio'
import type { PlayState } from '@shared/interpreter'
import type { AnyAudioChannel, Project } from '@shared/model'
import { api } from '../../api'

/** Change an element's volume to `to` over `seconds` (at once when 0), then run `done`. A new ramp replaces the old one. */
function rampVolume(ramps: Map<HTMLAudioElement, number>, el: HTMLAudioElement, to: number, seconds: number, done?: () => void): void {
  const old = ramps.get(el)
  if (old !== undefined) window.clearInterval(old)
  ramps.delete(el)
  const target = Math.min(1, Math.max(0, to))
  if (seconds <= 0) {
    el.volume = target
    done?.()
    return
  }
  const from = el.volume
  const began = performance.now()
  const id = window.setInterval(() => {
    const t = Math.min(1, (performance.now() - began) / (seconds * 1000))
    el.volume = Math.min(1, Math.max(0, from + (target - from) * t))
    if (t >= 1) {
      window.clearInterval(id)
      ramps.delete(el)
      done?.()
    }
  }, 30)
  ramps.set(el, id)
}

interface Playing {
  el: HTMLAudioElement
  seq: number
  /** The track's own volume (from its Play block). */
  volume: number
}

/**
 * Quick play's mixer: every music channel (music, layers 2 and 3, ambient) on its own <audio> element, sound effects
 * (trimmed, faded in, at their volume), channel volumes from Volume blocks and fade-outs from Stop blocks.
 * Missing or unplayable files are ignored.
 */
export function useQuickPlayAudio(project: Project, dir: string | null, state: PlayState): void {
  const channels = useRef(new Map<string, Playing>())
  const sounds = useRef(new Set<HTMLAudioElement>())
  const ramps = useRef(new Map<HTMLAudioElement, number>())
  const channelVolume = useRef(new Map<AnyAudioChannel, number>())
  const seen = useRef({ volumes: new Map<string, number>(), soundStop: 0, sound: 0 })
  const voiceEl = useRef<HTMLAudioElement | null>(null)
  const ended = state.status === 'ended'

  const url = (assetId: string): string | null => {
    const asset = project.assets[assetId]
    return asset && dir ? api.assetUrl(dir, asset.file) : null
  }
  const level = (channel: AnyAudioChannel): number => channelVolume.current.get(channel) ?? 1

  const silence = (el: HTMLAudioElement, fade: number): void => {
    rampVolume(ramps.current, el, 0, fade, () => el.pause())
  }

  // Volume blocks first, so a track started in the same step already plays at the new level.
  useEffect(() => {
    for (const [channel, v] of Object.entries(state.volumes) as [AnyAudioChannel, NonNullable<PlayState['volumes'][AnyAudioChannel]>][]) {
      if (seen.current.volumes.get(channel) === v.seq) continue
      seen.current.volumes.set(channel, v.seq)
      channelVolume.current.set(channel, v.volume)
      if (channel === 'sound') {
        for (const el of sounds.current) rampVolume(ramps.current, el, v.volume, v.fade)
      } else {
        const p = channels.current.get(channel)
        if (p) rampVolume(ramps.current, p.el, p.volume * v.volume, v.fade)
      }
    }
  }, [state.volumes])

  // Music channels: start, replace or stop each one's track.
  useEffect(() => {
    for (const { value: channel } of MUSIC_CHANNELS) {
      const track = state.tracks[channel]
      const current = channels.current.get(channel)
      if (track && current?.seq === track.seq) continue
      if (!track) {
        if (current) {
          channels.current.delete(channel)
          silence(current.el, state.stops[channel]?.fadeOut ?? 0)
        }
        continue
      }
      if (current) {
        channels.current.delete(channel)
        silence(current.el, 0)
      }
      const src = url(track.assetId)
      if (!src) continue
      const el = new Audio(src)
      el.loop = track.loop
      const target = track.volume * level(channel)
      el.volume = track.fadeIn > 0 ? 0 : target
      el.play().catch(() => undefined)
      rampVolume(ramps.current, el, target, track.fadeIn)
      channels.current.set(channel, { el, seq: track.seq, volume: track.volume })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.tracks, state.stops, dir])

  // Sound effects: the chosen part of the file, faded in, at its volume. A Stop on Sound effects fades them out.
  useEffect(() => {
    const fx = state.soundEffect
    if (!fx || fx.seq === seen.current.sound) return
    seen.current.sound = fx.seq
    const src = url(fx.assetId)
    if (!src) return
    const el = new Audio(src)
    const target = fx.volume * level('sound')
    el.volume = fx.fadeIn > 0 ? 0 : target
    el.currentTime = fx.start
    sounds.current.add(el)
    const forget = (): void => {
      sounds.current.delete(el)
      el.pause()
    }
    el.addEventListener('ended', forget)
    if (fx.end !== null) {
      const end = fx.end
      el.addEventListener('timeupdate', () => {
        if (el.currentTime >= end) forget()
      })
    }
    el.play().catch(forget)
    rampVolume(ramps.current, el, target, fx.fadeIn)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.soundEffect])

  useEffect(() => {
    const stop = state.stops.sound
    if (!stop || stop.seq === seen.current.soundStop) return
    seen.current.soundStop = stop.seq
    for (const el of sounds.current) silence(el, stop.fadeOut)
    sounds.current.clear()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.stops])

  // A voiced line plays once when its line appears; the next voiced line replaces it.
  useEffect(() => {
    if (state.voiceSeq === 0 || !state.voice || !dir) return
    const src = url(state.voice)
    if (!src) return
    voiceEl.current?.pause()
    const el = new Audio(src)
    voiceEl.current = el
    el.play().catch(() => undefined)
    // only the counter should retrigger this
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.voiceSeq])

  const stopAll = (): void => {
    for (const id of ramps.current.values()) window.clearInterval(id)
    ramps.current.clear()
    for (const p of channels.current.values()) p.el.pause()
    channels.current.clear()
    for (const el of sounds.current) el.pause()
    sounds.current.clear()
    voiceEl.current?.pause()
    voiceEl.current = null
  }

  useEffect(() => {
    if (ended) stopAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => stopAll, [])
}
