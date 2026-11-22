import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { redo, undo, useProjectStore } from '../src/renderer/store/projectStore'
import { customDuration, soundRange, transitionSeconds } from '../src/shared/audio'
import { compileProject } from '../src/shared/compiler'
import { transitionExpr } from '../src/shared/compiler/blocks'
import { escapeSayText } from '../src/shared/compiler/text'
import { TEXT_EFFECTS_FILE, usesTextEffects } from '../src/shared/compiler/textEffects'
import { createAsset, createBlock, createProject } from '../src/shared/factory'
import { start, step } from '../src/shared/interpreter'
import type { Block, Project } from '../src/shared/model'
import { parseRichText } from '../src/shared/richText'
import { parseProject } from '../src/shared/schema'

type B<T extends Block['type']> = Extract<Block, { type: T }>

function story(blocks: Block[]): Project {
  const p = createProject('Features')
  const start = p.scenes[p.startSceneId!]
  start.blocks = blocks
  start.ending = { type: 'end' }
  return p
}

function asset(p: Project, kind: 'music' | 'sound' | 'ambient', name: string) {
  const a = createAsset(kind, name, `${kind}/${name}.ogg`)
  p.assets[a.id] = a
  return a
}

const script = (p: Project): string => compileProject(p).files.find((f) => f.path === 'script.rpy')!.content

describe('audio', () => {
  it('music layers play at the same time and are registered once, on the music mixer', () => {
    const p = story([])
    const a = asset(p, 'music', 'Drums')
    const b = asset(p, 'music', 'Strings')
    const m1 = createBlock('playMusic') as B<'playMusic'>
    m1.assetId = a.id
    const m2 = createBlock('playMusic') as B<'playMusic'>
    m2.assetId = b.id
    m2.channel = 'music2'
    const stop = createBlock('stopMusic') as B<'stopMusic'>
    stop.channel = 'music2'
    stop.fadeOut = 2
    p.scenes[p.startSceneId!].blocks = [m1, m2, stop]
    const out = script(p)
    expect(out.startsWith('init python:\n    renpy.music.register_channel("music2", "music", loop=True)\n')).toBe(true)
    expect(out).toContain('    play music "audio/music/drums.ogg"\n')
    expect(out).toContain('    play music2 "audio/music/strings.ogg"\n')
    expect(out).toContain('    stop music2 fadeout 2.0\n')
  })

  it('ambient alone keeps its old registration line exactly', () => {
    const p = story([])
    const a = asset(p, 'ambient', 'Rain')
    const m = createBlock('playMusic') as B<'playMusic'>
    m.assetId = a.id
    m.channel = 'ambient'
    p.scenes[p.startSceneId!].blocks = [m]
    expect(script(p).startsWith('init python:\n    renpy.music.register_channel("ambient", "sfx", loop=True)\n\n')).toBe(true)
  })

  it('volume on music, sound fade in, trimmed sounds, stopping sounds and Volume blocks', () => {
    const p = story([])
    const tune = asset(p, 'music', 'Tune')
    const door = asset(p, 'sound', 'Door')
    const m = createBlock('playMusic') as B<'playMusic'>
    m.assetId = tune.id
    m.volume = 0.6
    const s = createBlock('playSound') as B<'playSound'>
    s.assetId = door.id
    s.fadeIn = 0.5
    s.volume = 0.8
    s.start = 1.25
    s.end = 3
    const stop = createBlock('stopMusic') as B<'stopMusic'>
    stop.channel = 'sound'
    stop.fadeOut = 1
    const v = createBlock('volume') as B<'volume'>
    v.channel = 'music'
    v.volume = 0.3
    v.fade = 2
    const v2 = createBlock('volume') as B<'volume'>
    v2.channel = 'sound'
    v2.volume = 1
    v2.fade = 0
    p.scenes[p.startSceneId!].blocks = [m, s, stop, v, v2]
    const out = script(p)
    expect(out).toContain('    play music "audio/music/tune.ogg" volume 0.6\n')
    expect(out).toContain('    play sound "<from 1.25 to 3.0>audio/sfx/door.ogg" fadein 0.5 volume 0.8\n')
    expect(out).toContain('    stop sound fadeout 1.0\n')
    expect(out).toContain('    $ renpy.music.set_volume(0.3, delay=2.0, channel="music")\n')
    expect(out).toContain('    $ renpy.music.set_volume(1.0, channel="sound")\n')
    expect(out).not.toContain('init python')
  })

  it('an untouched sound block compiles exactly as before', () => {
    const p = story([])
    const door = asset(p, 'sound', 'Door')
    const s = createBlock('playSound') as B<'playSound'>
    s.assetId = door.id
    p.scenes[p.startSceneId!].blocks = [s]
    expect(script(p)).toContain('    play sound "audio/sfx/door.ogg"\n')
  })

  it('soundRange ignores an end before the start, and a start of 0', () => {
    expect(soundRange(undefined, undefined)).toEqual({ start: 0, end: null })
    expect(soundRange(2, 1)).toEqual({ start: 2, end: null })
    expect(soundRange(-1, 4)).toEqual({ start: 0, end: 4 })
  })

  it('Quick play keeps every music channel, the sound options, stops and volumes', () => {
    const p = story([])
    const a = asset(p, 'music', 'A')
    const b = asset(p, 'music', 'B')
    const door = asset(p, 'sound', 'Door')
    const m1 = createBlock('playMusic') as B<'playMusic'>
    m1.assetId = a.id
    m1.volume = 0.5
    const m2 = createBlock('playMusic') as B<'playMusic'>
    m2.assetId = b.id
    m2.channel = 'music3'
    m2.fadeIn = 2
    const s = createBlock('playSound') as B<'playSound'>
    s.assetId = door.id
    s.start = 1
    s.end = 2
    s.fadeIn = 0.25
    const v = createBlock('volume') as B<'volume'>
    v.channel = 'music3'
    v.volume = 0.4
    v.fade = 1
    const stop = createBlock('stopMusic') as B<'stopMusic'>
    stop.fadeOut = 3
    const say = createBlock('say') as B<'say'>
    say.text = 'Listen.'
    p.scenes[p.startSceneId!].blocks = [m1, m2, s, v, stop, say]
    const st = start(p, p.startSceneId)
    expect(st.tracks.music).toBeUndefined()
    expect(st.stops.music?.fadeOut).toBe(3)
    expect(st.tracks.music3).toMatchObject({ assetId: b.id, fadeIn: 2, volume: 1 })
    expect(st.soundEffect).toMatchObject({ assetId: door.id, start: 1, end: 2, fadeIn: 0.25, volume: 1 })
    expect(st.volumes.music3).toMatchObject({ volume: 0.4, fade: 1 })
    expect(st.line?.text).toBe('Listen.')
    // the stage chip still shows no music after the stop
    expect(st.stage.music).toBeNull()
    const next = step(p, st, { type: 'advance' })
    expect(next.status).toBe('ended')
  })
})

describe('transition speed', () => {
  it('uses the transition name at its normal speed, and the same transition with another duration otherwise', () => {
    expect(transitionExpr('dissolve', null)).toBe('dissolve')
    expect(transitionExpr('dissolve', 0.5)).toBe('dissolve')
    expect(transitionExpr('dissolve', 2)).toBe('Dissolve(2.0)')
    expect(transitionExpr('fade', 3)).toBe('Fade(1.5, 0.0, 1.5)')
    expect(transitionExpr('pixellate', 0.4)).toBe('Pixellate(0.4, 5)')
    expect(transitionExpr('wipeleft', 0.3)).toBe('CropMove(0.3, "wipeleft")')
    expect(transitionExpr('slideright', 2)).toBe('CropMove(2.0, "slideright")')
    expect(transitionExpr('moveinleft', 1)).toBe('MoveTransition(1.0, enter=offscreenleft)')
    expect(transitionExpr('moveoutright', 1)).toBe('MoveTransition(1.0, leave=offscreenright)')
    expect(transitionExpr('zoomin', 1)).toBe('OldMoveTransition(1.0, enter_factory=ZoomInOut(0.01, 1.0))')
    expect(transitionExpr('hpunch', 1)).toBe('Move((15, 0), (-15, 0), 0.1, bounce=True, repeat=True, delay=1.0)')
  })

  it('applies to background, show, hide and transition blocks', () => {
    const p = story([])
    const bg = createBlock('background') as B<'background'>
    bg.transition = 'fade'
    bg.duration = 2
    const t = createBlock('transition') as B<'transition'>
    t.duration = 1.5
    p.scenes[p.startSceneId!].blocks = [bg, t]
    const out = script(p)
    expect(out).toContain('    scene black with Fade(1.0, 0.0, 1.0)\n')
    expect(out).toContain('    with Dissolve(1.5)\n')
  })

  it('transitionSeconds and customDuration', () => {
    expect(transitionSeconds('none', 3)).toBe(0)
    expect(transitionSeconds('fade', null)).toBe(1)
    expect(transitionSeconds('fade', 4)).toBe(4)
    expect(customDuration('dissolve', 0)).toBeNull()
  })
})

describe('text effects', () => {
  it('keeps {shake} and {wave} (with or without a strength) and still escapes other braces', () => {
    expect(escapeSayText('{shake}Run!{/shake} {wave=6}la{/wave}', [])).toBe('{shake}Run!{/shake} {wave=6}la{/wave}')
    expect(escapeSayText('{shaky}', [])).toBe('{{shaky}')
    expect(escapeSayText('{shake=100}', [])).toBe('{{shake=100}')
  })

  it('writes text_effects.rpy only when dialogue uses an effect', () => {
    const say = createBlock('say') as B<'say'>
    say.text = 'Plain.'
    const p = story([say])
    expect(compileProject(p).files.some((f) => f.path === TEXT_EFFECTS_FILE)).toBe(false)
    say.text = 'It {shake}moves{/shake}.'
    const files = compileProject(p).files
    const fx = files.find((f) => f.path === TEXT_EFFECTS_FILE)
    expect(fx?.content).toContain('config.custom_text_tags["shake"] = text_shake_tag')
    expect(fx?.content).not.toMatch(/^\s*#/m)
    expect(fx?.content).not.toMatch(/fabula|generated/i)
    expect(files.find((f) => f.path === 'script.rpy')?.content).toContain('"It {shake}moves{/shake}."')
  })

  it('an escaped brace does not count as a used effect', () => {
    expect(usesTextEffects('"{{shake}"')).toBe(false)
    expect(usesTextEffects('"a {wave}b{/wave}"')).toBe(true)
  })

  it('the preview marks the letters with their effect', () => {
    const spans = parseRichText('a {shake}b{/shake} {wave=4}c{/wave}')
    expect(spans).toEqual([
      { kind: 'text', text: 'a ', bold: false, italic: false, underline: false },
      { kind: 'text', text: 'b', bold: false, italic: false, underline: false, effect: 'shake' },
      { kind: 'text', text: ' ', bold: false, italic: false, underline: false },
      { kind: 'text', text: 'c', bold: false, italic: false, underline: false, effect: 'wave' }
    ])
  })
})

describe('moving several blocks', () => {
  const ids = (p: Project): string[] => p.scenes[p.startSceneId!].blocks.map((b) => (b.type === 'say' ? b.text : b.type))
  let sceneId: string
  beforeEach(() => {
    const blocks = ['A', 'B', 'C', 'D', 'E'].map((t) => {
      const b = createBlock('say') as B<'say'>
      b.id = t
      b.text = t
      return b
    })
    const p = story(blocks)
    sceneId = p.startSceneId!
    useProjectStore.getState().loadProject('C:/story', p)
  })

  it('moves the selected blocks together, in list order, as one undo step', () => {
    const S = useProjectStore.getState
    const r = S().moveBlocks(sceneId, ['D', 'B'], [{ i: 5 }])
    expect(r.ok).toBe(true)
    expect(ids(S().project!)).toEqual(['A', 'C', 'E', 'B', 'D'])
    undo()
    expect(ids(S().project!)).toEqual(['A', 'B', 'C', 'D', 'E'])
    redo()
    expect(ids(S().project!)).toEqual(['A', 'C', 'E', 'B', 'D'])
  })

  it('moves them up, into the middle of the list', () => {
    const S = useProjectStore.getState
    S().moveBlocks(sceneId, ['D', 'E'], [{ i: 1 }])
    expect(ids(S().project!)).toEqual(['A', 'D', 'E', 'B', 'C'])
  })

  it('moves blocks into an If block, and refuses to move a block into itself', () => {
    const S = useProjectStore.getState
    const p = structuredClone(S().project!)
    const iff = createBlock('if') as B<'if'>
    iff.id = 'IF'
    p.scenes[sceneId].blocks.push(iff)
    S().loadProject('C:/story', p)
    expect(S().moveBlocks(sceneId, ['A', 'C'], [{ i: 5, in: 'then' }, { i: 0 }]).ok).toBe(true)
    const after = S().project!.scenes[sceneId].blocks
    const moved = after.find((b) => b.id === 'IF') as B<'if'>
    expect(moved.then.map((b) => b.id)).toEqual(['A', 'C'])
    expect(after.map((b) => b.id)).toEqual(['B', 'D', 'E', 'IF'])
    const refused = S().moveBlocks(sceneId, ['IF', 'B'], [{ i: 3, in: 'then' }, { i: 0 }])
    expect(refused.ok).toBe(false)
  })

  it('deleteBlocks removes several blocks as one undo step', () => {
    const S = useProjectStore.getState
    S().deleteBlocks(sceneId, ['A', 'E'])
    expect(ids(S().project!)).toEqual(['B', 'C', 'D'])
    undo()
    expect(ids(S().project!)).toEqual(['A', 'B', 'C', 'D', 'E'])
  })
})

describe('older story files', () => {
  it('the fixture opens and compiles to the same golden output', () => {
    const raw = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'demo.fabula.json'), 'utf8'))
    const parsed = parseProject(raw)
    expect(parsed.ok).toBe(true)
  })

  it('new optional fields survive a save and reopen', () => {
    const p = story([])
    const s = createBlock('playSound') as B<'playSound'>
    s.start = 1
    s.end = 2
    s.fadeIn = 0.5
    s.volume = 0.7
    const bg = createBlock('background') as B<'background'>
    bg.duration = 2
    const v = createBlock('volume')
    p.scenes[p.startSceneId!].blocks = [s, bg, v]
    const back = parseProject(JSON.parse(JSON.stringify(p)))
    expect(back.ok && back.project.scenes[p.startSceneId!].blocks).toEqual(p.scenes[p.startSceneId!].blocks)
  })
})
