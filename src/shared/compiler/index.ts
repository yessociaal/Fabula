import type { Id, Project, Scene } from '../model'
import { sceneOrder } from '../naming'
import { scriptFilePath, usableScriptFiles } from '../scriptFiles'
import type { AssetCopy } from './assets'
import { lookupAsset, sidePath } from './assets'
import { emitBlocks, indentLines } from './blocks'
import type { CompileContext } from './blocks'
import { emitEnding } from './ending'
import { createCompileContext } from './context'
import { kitFiles } from './kits'
import { emitInterface } from './screens'
import type { KitContext } from '../kits/types'
import { pythonFloat, pythonString, pythonValue } from './text'
import { DEFAULT_BACKGROUND_STYLE, MAX_BACKGROUND_BLUR, blurApplies, isDefaultBackgroundStyle } from '../backgroundStyle'
import { clamp01 } from '../placement'

export interface CompileResult {
  files: { path: string; content: string }[]
  assetCopies: { assetId: Id; from: string; to: string }[]
  sceneLocations: Record<Id, { file: string; line: number }>
}

interface Section {
  text: string
  sceneId?: Id
}

function emitScene(scene: Scene, ctx: CompileContext): string {
  ctx.sceneLabel = ctx.names.sceneLabels[scene.id]
  const statements = emitBlocks(scene.blocks, ctx).map((text) => indentLines(text))
  const ending = emitEnding(scene.ending, ctx)
  if (ending !== null) statements.push(ending)
  return [`label ${ctx.names.sceneLabels[scene.id]}:`, ...statements].join('\n\n')
}

/**
 * The story-wide background layout. Each background picture used by the story gets an `image` definition that
 * places it on a coloured, screen-sized backdrop, so every `scene bg …` line stays as it is. Nothing is written
 * while the style is Ren'Py's own behaviour.
 */
function emitBackgroundStyle(project: Project, ctx: CompileContext): Section[] {
  const style = project.backgroundStyle
  if (!style || isDefaultBackgroundStyle(style)) return []
  const used = new Map<string, string>()
  for (const copy of ctx.copies.values()) {
    const name = ctx.names.backgrounds[copy.assetId]
    if (name !== undefined && copy.to.startsWith('images/bg/')) used.set(name, copy.to)
  }
  if (used.size === 0) return []
  const size = `(${Math.round(project.meta.width)}, ${Math.round(project.meta.height)})`
  const color = /^#[0-9a-fA-F]{6}$/.test(style.color) ? style.color.toLowerCase() : DEFAULT_BACKGROUND_STYLE.color
  const layout = ['transform background_layout:']
  if (style.fit !== 'original') layout.push(`    xysize ${size}`, `    fit "${style.fit}"`)
  layout.push(`    xalign ${pythonFloat(clamp01(style.xalign))} yalign ${pythonFloat(clamp01(style.yalign))}`)
  const sections: Section[] = [{ text: layout.join('\n') }]
  const blur = blurApplies(style)
  if (blur) {
    const amount = pythonFloat(Math.min(MAX_BACKGROUND_BLUR, style.blur))
    sections.push({ text: ['transform background_blur:', `    xysize ${size}`, '    fit "cover"', `    blur ${amount}`].join('\n') })
  }
  const images = [...used.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  const lines = images.map(([name, path]) => {
    const file = pythonString(path)
    const parts = [`Solid(${pythonString(color)})`]
    if (blur) parts.push(`At(${file}, background_blur)`)
    parts.push(`At(${file}, background_layout)`, `xysize=${size}`)
    return `image ${name} = Fixed(${parts.join(', ')})`
  })
  sections.push({ text: lines.join('\n') })
  return sections
}

/** Compile the story. Pass the loaded kits as `{ kits }`; without them kit blocks, kit endings and kit files are left out. */
export function compileProject(project: Project, context: KitContext = {}): CompileResult {
  const ctx = createCompileContext(project, context)
  const names = ctx.names

  const scenes = sceneOrder(project)
  const startFirst = (list: Scene[]): Scene[] => {
    const at = list.findIndex((s) => s.id === project.startSceneId)
    return at <= 0 ? list : [list[at], ...list.slice(0, at), ...list.slice(at + 1)]
  }
  const inChapter = (s: Scene): boolean => s.chapterId !== null && names.chapterFiles[s.chapterId] !== undefined
  const groups: { file: string; sections: Section[] }[] = []

  const scriptSections: Section[] = []
  const characterLines: string[] = []
  for (const id of project.characterOrder) {
    const c = project.characters[id]
    if (!c) continue
    const tag = names.characters[id]
    const parts = [pythonString(c.name)]
    if (c.mode === 'nvl') parts.push('kind=nvl')
    parts.push(`color=${pythonString(c.color)}`)
    const side = lookupAsset(project, c.sideAssetId)
    const sideTo = side ? sidePath(side, tag) : null
    if (side && sideTo !== null) {
      ctx.copies.set(sideTo, { assetId: side.id, from: side.file, to: sideTo })
      parts.push(`image=${pythonString(tag)}`)
    }
    characterLines.push(`define ${tag} = Character(${parts.join(', ')})`)
  }
  if (project.characterOrder.some((id) => project.characters[id]?.mode === 'nvl')) {
    characterLines.push('define narrator = nvl_narrator')
  }
  if (characterLines.length > 0) scriptSections.push({ text: characterLines.join('\n') })
  const variableLines: string[] = []
  for (const id of project.variableOrder) {
    const v = project.variables[id]
    if (!v) continue
    variableLines.push(`default ${names.variableRefs[id]} = ${pythonValue(v.defaultValue)}`)
  }
  if (variableLines.length > 0) scriptSections.push({ text: variableLines.join('\n') })
  const backgroundsAt = scriptSections.length
  for (const scene of startFirst(scenes.filter((s) => !inChapter(s)))) {
    scriptSections.push({ text: emitScene(scene, ctx), sceneId: scene.id })
  }
  groups.push({ file: 'script.rpy', sections: scriptSections })

  for (const chapterId of project.chapterOrder) {
    const file = names.chapterFiles[chapterId]
    if (file === undefined) continue
    const mine = startFirst(scenes.filter((s) => s.chapterId === chapterId))
    if (mine.length === 0) continue
    groups.push({ file, sections: mine.map((s) => ({ text: emitScene(s, ctx), sceneId: s.id })) })
  }

  const backgroundSections = emitBackgroundStyle(project, ctx)
  if (backgroundSections.length > 0) groups[0].sections.splice(backgroundsAt, 0, ...backgroundSections)

  if (ctx.usesAmbient) {
    groups[0].sections.unshift({ text: 'init python:\n    renpy.music.register_channel("ambient", "sfx", loop=True)' })
  }

  const files: CompileResult['files'] = []
  const sceneLocations: CompileResult['sceneLocations'] = {}
  for (const group of groups) {
    let content = ''
    group.sections.forEach((section, i) => {
      if (i > 0) content += section.sceneId === undefined ? '\n\n' : '\n\n\n'
      if (section.sceneId !== undefined) {
        sceneLocations[section.sceneId] = { file: group.file, line: content.split('\n').length }
      }
      content += section.text
    })
    files.push({ path: group.file, content: content === '' ? '' : `${content}\n` })
  }

  const interfaceText = emitInterface(ctx)
  if (interfaceText !== null) files.push({ path: 'interface.rpy', content: interfaceText })

  // Script files the author wrote: each goes out exactly as typed, under its own name.
  for (const file of usableScriptFiles(project)) files.push({ path: scriptFilePath(file.name), content: file.content })

  const taken = new Set(files.map((f) => f.path.toLowerCase()))
  files.push(...kitFiles(project, ctx.kits, taken))

  const assetCopies = [...ctx.copies.values()].sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0))
  return { files, assetCopies, sceneLocations }
}
