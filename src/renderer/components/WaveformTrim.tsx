import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Play, Square } from 'lucide-react'
import { soundRange, volumeOf } from '@shared/audio'
import type { Asset } from '@shared/model'
import { api } from '../api'
import { NumberField } from './NumberField'
import './waveform.css'

const BUCKETS = 400

interface Decoded {
  peaks: number[]
  duration: number
}

/** Decoded files are kept while the editor runs, so going back to a block does not decode its sound again. */
const cache = new Map<string, Promise<Decoded>>()

async function decode(url: string): Promise<Decoded> {
  const data = await (await fetch(url)).arrayBuffer()
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new Ctx()
  try {
    const buffer = await ctx.decodeAudioData(data)
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
    const size = Math.max(1, Math.floor(buffer.length / BUCKETS))
    const peaks: number[] = []
    for (let b = 0; b < BUCKETS; b++) {
      let max = 0
      const from = b * size
      const to = Math.min(buffer.length, from + size)
      for (const ch of channels) {
        for (let i = from; i < to; i += 4) {
          const v = Math.abs(ch[i])
          if (v > max) max = v
        }
      }
      peaks.push(max)
    }
    const top = Math.max(...peaks, 0.0001)
    return { peaks: peaks.map((p) => p / top), duration: buffer.duration }
  } finally {
    void ctx.close()
  }
}

function load(url: string): Promise<Decoded> {
  let p = cache.get(url)
  if (!p) {
    p = decode(url)
    cache.set(url, p)
    p.catch(() => cache.delete(url))
  }
  return p
}

interface WaveformTrimProps {
  asset: Asset
  dir: string
  start: number | undefined
  end: number | null | undefined
  fadeIn?: number
  volume?: number
  /** Live while dragging. */
  onChange: (range: { start: number; end: number | null }) => void
  onDragStart?: () => void
  onDragEnd?: () => void
}

const round = (n: number): number => Math.round(n * 100) / 100

/**
 * The sound drawn as a waveform with two handles: where it starts and where it stops. The part outside is dimmed.
 * Play listens to just that part (with the block's fade-in and volume).
 */
export function WaveformTrim({ asset, dir, start, end, fadeIn = 0, volume, onChange, onDragStart, onDragEnd }: WaveformTrimProps) {
  const url = api.assetUrl(dir, asset.file)
  const [decoded, setDecoded] = useState<Decoded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [playhead, setPlayhead] = useState<number | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const dragging = useRef<'start' | 'end' | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)
  const frame = useRef<number | null>(null)

  useEffect(() => {
    let alive = true
    setDecoded(null)
    setError(null)
    load(url).then(
      (d) => alive && setDecoded(d),
      () => alive && setError("This file can't be shown as a waveform. You can still type the times.")
    )
    return () => {
      alive = false
    }
  }, [url])

  const duration = decoded?.duration ?? 0
  const range = soundRange(start, end)
  const s = Math.min(range.start, duration || range.start)
  const e = range.end === null ? duration : Math.min(range.end, duration || range.end)

  // Draw the waveform; the selected part bright, the rest dim.
  useEffect(() => {
    const c = canvas.current
    if (!c || !decoded) return
    const w = c.clientWidth
    const h = c.clientHeight
    const ratio = window.devicePixelRatio || 1
    c.width = Math.round(w * ratio)
    c.height = Math.round(h * ratio)
    const g = c.getContext('2d')
    if (!g) return
    g.scale(ratio, ratio)
    g.clearRect(0, 0, w, h)
    const styles = getComputedStyle(c)
    const on = styles.getPropertyValue('--wave-on').trim() || '#7c9cff'
    const off = styles.getPropertyValue('--wave-off').trim() || '#4a4f5c'
    const bar = w / decoded.peaks.length
    decoded.peaks.forEach((p, i) => {
      const t = ((i + 0.5) / decoded.peaks.length) * decoded.duration
      g.fillStyle = t >= s && t <= e ? on : off
      const bh = Math.max(1, p * (h - 4))
      g.fillRect(i * bar, (h - bh) / 2, Math.max(1, bar - 0.5), bh)
    })
  }, [decoded, s, e])

  const stop = (): void => {
    audio.current?.pause()
    audio.current = null
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
    setPlayhead(null)
  }
  useEffect(() => stop, [url])

  const play = (): void => {
    stop()
    const el = new Audio(url)
    audio.current = el
    const target = volumeOf(volume)
    el.volume = fadeIn > 0 ? 0 : target
    el.currentTime = s
    void el.play().catch(() => stop())
    const began = performance.now()
    const tick = (): void => {
      if (audio.current !== el) return
      if (fadeIn > 0) el.volume = Math.min(target, (target * (performance.now() - began)) / (fadeIn * 1000))
      setPlayhead(el.currentTime)
      if (el.currentTime >= e || el.ended) {
        stop()
        return
      }
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }

  const timeAt = (clientX: number): number => {
    const rect = box.current?.getBoundingClientRect()
    if (!rect || rect.width === 0 || duration === 0) return 0
    return Math.min(duration, Math.max(0, ((clientX - rect.left) / rect.width) * duration))
  }

  const commit = (which: 'start' | 'end', t: number): void => {
    const minGap = Math.min(0.05, duration / 2)
    if (which === 'start') onChange({ start: round(Math.min(t, e - minGap)), end: range.end })
    else {
      const next = round(Math.max(t, s + minGap))
      onChange({ start: range.start, end: next >= duration - 0.005 ? null : next })
    }
  }

  const down = (ev: ReactPointerEvent<HTMLDivElement>): void => {
    if (!decoded) return
    const t = timeAt(ev.clientX)
    // grab the nearer handle
    const which = Math.abs(t - s) <= Math.abs(t - e) ? 'start' : 'end'
    dragging.current = which
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId)
    } catch {
      // not a real pointer
    }
    onDragStart?.()
    commit(which, t)
  }
  const move = (ev: ReactPointerEvent<HTMLDivElement>): void => {
    if (dragging.current) commit(dragging.current, timeAt(ev.clientX))
  }
  const up = (): void => {
    if (!dragging.current) return
    dragging.current = null
    onDragEnd?.()
  }

  const pct = (t: number): string => `${duration > 0 ? (t / duration) * 100 : 0}%`

  return (
    <div className="waveform">
      <div
        className={`waveform-box ${decoded ? '' : 'loading'}`}
        ref={box}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        title="Drag the handles to choose where the sound starts and stops"
        data-testid="waveform"
      >
        <canvas ref={canvas} className="waveform-canvas" aria-hidden />
        {decoded && (
          <>
            <div className="waveform-dim" style={{ left: 0, width: pct(s) }} />
            <div className="waveform-dim" style={{ left: pct(e), right: 0 }} />
            <div className="waveform-handle start" style={{ left: pct(s) }} aria-label="Start" />
            <div className="waveform-handle end" style={{ left: pct(e) }} aria-label="End" />
            {playhead !== null && <div className="waveform-playhead" style={{ left: pct(playhead) }} />}
          </>
        )}
        {!decoded && !error && <span className="waveform-note">Reading the sound…</span>}
        {error && <span className="waveform-note">{error}</span>}
      </div>
      <div className="waveform-row">
        <button type="button" className="tool-btn" onClick={playhead === null ? play : stop} title={playhead === null ? 'Listen to the chosen part' : 'Stop'} aria-label={playhead === null ? 'Play' : 'Stop'}>
          {playhead === null ? <Play size={14} /> : <Square size={14} />}
        </button>
        <NumberField
          label="Start (s)"
          min={0}
          step={0.1}
          value={round(range.start)}
          onChange={(v) => onChange({ start: Math.max(0, v), end: range.end })}
        />
        <NumberField
          label="End (s)"
          min={0}
          step={0.1}
          value={round(range.end ?? duration)}
          onChange={(v) => onChange({ start: range.start, end: duration > 0 && v >= duration ? null : v })}
        />
        {(range.start > 0 || range.end !== null) && (
          <button type="button" className="link-button" onClick={() => onChange({ start: 0, end: null })}>
            Whole sound
          </button>
        )}
      </div>
      {duration > 0 && <p className="field-hint">The file is {round(duration)} s long. Playing {round(e - s)} s of it.</p>}
    </div>
  )
}
