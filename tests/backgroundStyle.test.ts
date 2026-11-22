import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { redo, undo, useProjectStore } from '../src/renderer/store/projectStore'
import { DEFAULT_BACKGROUND_STYLE, blurApplies, isDefaultBackgroundStyle } from '../src/shared/backgroundStyle'
import { compileProject } from '../src/shared/compiler'
import { createAsset, createBlock, createProject } from '../src/shared/factory'
import type { Block, Project } from '../src/shared/model'
import { parseProject } from '../src/shared/schema'

function story(): Project {
  const p = createProject('Backgrounds')
  p.meta.width = 1280
  p.meta.height = 720
  const forest = createAsset('background', 'Forest', 'backgrounds/a.png', { width: 800, height: 600 })
  const room = createAsset('background', 'Room', 'backgrounds/b.jpg', { width: 1280, height: 720 })
  const unused = createAsset('background', 'Unused', 'backgrounds/c.png')
  p.assets[forest.id] = forest
  p.assets[room.id] = room
  p.assets[unused.id] = unused
  const start = p.scenes[p.startSceneId!]
  const b1 = createBlock('background') as Extract<Block, { type: 'background' }>
  b1.assetId = forest.id
  b1.transition = 'fade'
  const b2 = createBlock('background') as Extract<Block, { type: 'background' }>
  b2.assetId = room.id
  start.blocks = [b1, b2]
  start.ending = { type: 'end' }
  return p
}

const script = (p: Project): string => compileProject(p).files.find((f) => f.path === 'script.rpy')!.content

describe('story-wide background style', () => {
  it('writes nothing new while no style is saved, or the saved style equals the default', () => {
    const p = story()
    const before = script(p)
    expect(before).not.toContain('background_layout')
    expect(before).toContain('scene bg forest with fade')
    p.backgroundStyle = { ...DEFAULT_BACKGROUND_STYLE }
    expect(script(p)).toBe(before)
  })

  it('defines each used background on a coloured, screen-sized backdrop and leaves the scene lines alone', () => {
    const p = story()
    p.backgroundStyle = { color: '#1B2030', fit: 'contain', xalign: 0.5, yalign: 0.5, blur: 0 }
    const out = script(p)
    expect(out).toContain(
      [
        'transform background_layout:',
        '    xysize (1280, 720)',
        '    fit "contain"',
        '    xalign 0.5 yalign 0.5',
        '',
        'image bg forest = Fixed(Solid("#1b2030"), At("images/bg/bg forest.png", background_layout), xysize=(1280, 720))',
        'image bg room = Fixed(Solid("#1b2030"), At("images/bg/bg room.jpg", background_layout), xysize=(1280, 720))'
      ].join('\n')
    )
    expect(out).not.toContain('unused')
    expect(out).toContain('scene bg forest with fade')
    expect(out).not.toContain('background_blur')
    expect(out).not.toMatch(/#(?![0-9a-f]{6}")/i)
    // definitions come before the first label
    expect(out.indexOf('image bg forest')).toBeLessThan(out.indexOf('label start'))
  })

  it('real size keeps the picture unscaled and only aligns it', () => {
    const p = story()
    p.backgroundStyle = { color: '#000000', fit: 'original', xalign: 0, yalign: 0, blur: 0 }
    const out = script(p)
    expect(out).toContain('transform background_layout:\n    xalign 0.0 yalign 0.0\n')
    expect(out).not.toContain('fit "')
  })

  it('a blur adds a blurred, screen-filling copy behind the picture', () => {
    const p = story()
    p.backgroundStyle = { color: '#000000', fit: 'contain', xalign: 0.5, yalign: 0.5, blur: 24 }
    const out = script(p)
    expect(out).toContain('transform background_blur:\n    xysize (1280, 720)\n    fit "cover"\n    blur 24.0')
    expect(out).toContain(
      'image bg forest = Fixed(Solid("#000000"), At("images/bg/bg forest.png", background_blur), At("images/bg/bg forest.png", background_layout), xysize=(1280, 720))'
    )
  })

  it('blur is ignored when the picture already covers the screen', () => {
    const p = story()
    p.backgroundStyle = { color: '#000000', fit: 'cover', xalign: 0.5, yalign: 0.5, blur: 24 }
    expect(blurApplies(p.backgroundStyle)).toBe(false)
    expect(script(p)).not.toContain('background_blur')
    expect(script(p)).toContain('fit "cover"')
  })

  it('output is deterministic and has no comments or tool names', () => {
    const p = story()
    p.backgroundStyle = { color: '#334455', fit: 'fill', xalign: 1, yalign: 0.5, blur: 10 }
    const a = compileProject(p)
    expect(compileProject(p)).toEqual(a)
    for (const f of a.files) {
      expect(f.content).not.toMatch(/^\s*#/m)
      expect(f.content).not.toMatch(/fabula|generated/i)
    }
  })

  it('isDefaultBackgroundStyle', () => {
    expect(isDefaultBackgroundStyle(undefined)).toBe(true)
    expect(isDefaultBackgroundStyle({ ...DEFAULT_BACKGROUND_STYLE, color: '#000000' })).toBe(true)
    expect(isDefaultBackgroundStyle({ ...DEFAULT_BACKGROUND_STYLE, fit: 'cover' })).toBe(false)
  })
})

describe('older story files', () => {
  it('a story file without backgroundStyle still opens unchanged', () => {
    const raw = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'demo.fabula.json'), 'utf8'))
    expect(raw.backgroundStyle).toBeUndefined()
    const parsed = parseProject(raw)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.project.backgroundStyle).toBeUndefined()
  })

  it('a saved style round-trips through the schema', () => {
    const p = story()
    p.backgroundStyle = { color: '#123456', fit: 'cover', xalign: 0, yalign: 1, blur: 0 }
    const parsed = parseProject(JSON.parse(JSON.stringify(p)))
    expect(parsed.ok && parsed.project.backgroundStyle).toEqual(p.backgroundStyle)
  })
})

describe('store actions', () => {
  beforeEach(() => useProjectStore.getState().loadProject('C:/story', story()))

  it('setBackgroundStyle merges, undoes and redoes; reset removes it', () => {
    const S = () => useProjectStore.getState()
    S().setBackgroundStyle({ fit: 'contain' })
    expect(S().project!.backgroundStyle).toEqual({ ...DEFAULT_BACKGROUND_STYLE, fit: 'contain' })
    S().setBackgroundStyle({ color: '#ff0000' })
    expect(S().project!.backgroundStyle!.fit).toBe('contain')
    undo()
    expect(S().project!.backgroundStyle!.color).toBe('#000000')
    redo()
    expect(S().project!.backgroundStyle!.color).toBe('#ff0000')
    S().resetBackgroundStyle()
    expect(S().project!.backgroundStyle).toBeUndefined()
  })
})
