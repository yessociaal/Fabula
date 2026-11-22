import type { Block, Condition, Effect, Id, Project, Transition } from '../model'
import { replaceCodeRefs } from '../codeRefs'
import { conditionToPython } from '../conditions'
import type { NameTable } from '../naming'
import { audioPath, backgroundPath, lookupAsset, moviePath, spritePath } from './assets'
import type { AssetCopy } from './assets'
import type { LoadedKit } from '../kits/types'
import { emitKitBlock } from './kits'
import { EXTRA_CHANNELS, channelAssetKind, customDuration, soundRange, volumeOf } from '../audio'
import { escapeSayText, pythonDuration, pythonFloat, pythonNumber, pythonString, pythonValue } from './text'

export interface CompileContext {
  project: Project
  names: NameTable
  knownVariables: ReadonlySet<string>
  copies: Map<string, AssetCopy>
  /** Extra audio channels the story uses (ambient, music layers), so that each gets registered once. */
  channels: Set<string>
  /** Custom text effects used in dialogue ({shake}, {wave}), so that their code is written once. */
  textEffects: Set<string>
  /** The kits the story can use (loaded kit folders). Empty when none are installed. */
  kits: readonly LoadedKit[]
  /** Label of the scene being emitted, for kit templates. */
  sceneLabel: string
}

export function sayText(text: string, ctx: CompileContext): string {
  return `"${escapeSayText(text, ctx.knownVariables)}"`
}

export function variableName(ctx: CompileContext, id: Id | null): string | null {
  if (id === null) return null
  return ctx.names.variableRefs[id] ?? null
}

export function conditionPython(condition: Condition, ctx: CompileContext): string {
  const usable: Condition = {
    join: condition.join,
    clauses: condition.clauses.filter((c) => variableName(ctx, c.variableId) !== null)
  }
  return conditionToPython(usable, (id) => ctx.names.variableRefs[id])
}

const MOVE_SIDE: Partial<Record<Transition, string>> = {
  moveinleft: 'enter=offscreenleft',
  moveinright: 'enter=offscreenright',
  moveoutleft: 'leave=offscreenleft',
  moveoutright: 'leave=offscreenright'
}

/** The transition as Ren'Py writes it: its name, or the same transition with another duration. */
export function transitionExpr(transition: Transition, duration?: number | null): string {
  const d = customDuration(transition, duration)
  if (d === null) return transition
  const s = pythonDuration(Math.round(d * 1000) / 1000)
  switch (transition) {
    case 'dissolve':
      return `Dissolve(${s})`
    case 'fade': {
      const half = pythonDuration(Math.round((d / 2) * 1000) / 1000)
      return `Fade(${half}, 0.0, ${half})`
    }
    case 'pixellate':
      return `Pixellate(${s}, 5)`
    case 'wipeleft':
    case 'wiperight':
    case 'slideleft':
    case 'slideright':
      return `CropMove(${s}, "${transition}")`
    case 'moveinleft':
    case 'moveinright':
    case 'moveoutleft':
    case 'moveoutright':
      return `MoveTransition(${s}, ${MOVE_SIDE[transition]})`
    case 'zoomin':
      return `OldMoveTransition(${s}, enter_factory=ZoomInOut(0.01, 1.0))`
    case 'zoomout':
      return `OldMoveTransition(${s}, leave_factory=ZoomInOut(1.0, 0.01))`
    case 'hpunch':
      return `Move((15, 0), (-15, 0), 0.1, bounce=True, repeat=True, delay=${s})`
    case 'vpunch':
      return `Move((0, 10), (0, -10), 0.1, bounce=True, repeat=True, delay=${s})`
    default:
      return transition
  }
}

function withTransition(line: string, transition: Transition, duration?: number | null): string {
  return transition === 'none' ? line : `${line} with ${transitionExpr(transition, duration)}`
}

/** Seconds in an audio file spec, at most three decimals: 1.25 -> "1.25", 2 -> "2.0". */
function trimSeconds(n: number): string {
  return pythonDuration(Math.round(n * 1000) / 1000)
}

/** A Ren'Py volume: 0.0 to 1.0, at most two decimals. */
function pythonVolume(v: number | undefined): string {
  return pythonDuration(Math.round(volumeOf(v) * 100) / 100)
}

export function useAsset(ctx: CompileContext, assetId: Id, to: string): void {
  const asset = ctx.project.assets[assetId]
  if (!asset) return
  ctx.copies.set(to, { assetId, from: asset.file, to })
}

export function emitEffect(effect: Effect, ctx: CompileContext): string | null {
  const name = variableName(ctx, effect.variableId)
  if (name === null) return null
  switch (effect.op) {
    case 'set':
      return `$ ${name} = ${pythonValue(effect.value)}`
    case 'toggle':
      return `$ ${name} = not ${name}`
    case 'add':
    case 'subtract':
      if (typeof effect.value !== 'number') return null
      return `$ ${name} ${effect.op === 'add' ? '+=' : '-='} ${pythonValue(effect.value)}`
  }
}

/**
 * Code the author typed, with `@scene(Scene name)` replaced by that scene's label. Only a name that exactly one scene has
 * is replaced; anything else stays as typed (the validator blocks the export first). Nothing else is touched.
 */
export function substituteSceneRefs(code: string, ctx: CompileContext): string {
  const byName = new Map<string, Id[]>()
  for (const scene of Object.values(ctx.project.scenes)) byName.set(scene.name, [...(byName.get(scene.name) ?? []), scene.id])
  return replaceCodeRefs(code, 'scene', [...byName.keys()], (name) => {
    const ids = byName.get(name)
    return ids !== undefined && ids.length === 1 ? (ctx.names.sceneLabels[ids[0]] ?? null) : null
  })
}

export const INDENT = '    '

/** Indent every non-empty line of a statement by one level. */
export function indentLines(text: string, levels = 1): string {
  const pad = INDENT.repeat(levels)
  return text
    .split('\n')
    .map((l) => (l === '' ? l : pad + l))
    .join('\n')
}

export function promptLine(prompt: { characterId: Id | null; text: string }, ctx: CompileContext): string | null {
  if (prompt.characterId === null) return sayText(prompt.text, ctx)
  const tag = ctx.names.characters[prompt.characterId]
  return tag === undefined ? null : `${tag} ${sayText(prompt.text, ctx)}`
}

/** The statements of a list of blocks (blocks that compile to nothing are left out). */
export function emitBlocks(blocks: Block[], ctx: CompileContext): string[] {
  const out: string[] = []
  for (const block of blocks) {
    const text = emitBlock(block, ctx)
    if (text !== null) out.push(text)
  }
  return out
}

/** A nested body: statements separated by a blank line, indented one level. An empty body is `pass`. */
function emitBody(blocks: Block[], ctx: CompileContext): string {
  const statements = emitBlocks(blocks, ctx)
  return indentLines(statements.length === 0 ? 'pass' : statements.join('\n\n'))
}

/** One statement for a block (several lines are relative to the block's own indent), or null when the block is skipped. */
export function emitBlock(block: Block, ctx: CompileContext): string | null {
  const { project, names } = ctx
  switch (block.type) {
    case 'say': {
      let speaker = ''
      if (block.characterId !== null) {
        const tag = names.characters[block.characterId]
        if (tag === undefined) return null
        speaker = `${tag} `
      }
      const line = `${speaker}${sayText(block.text, ctx)}`
      const voice = lookupAsset(project, block.voiceAssetId)
      const voiceTo = voice && voice.kind === 'voice' ? audioPath(voice, names) : null
      if (!voice || voiceTo === null) return line
      useAsset(ctx, voice.id, voiceTo)
      return `voice ${pythonString(voiceTo)}\n${line}`
    }
    case 'background': {
      if (block.assetId === null) return withTransition('scene black', block.transition, block.duration)
      const asset = lookupAsset(project, block.assetId)
      const to = asset ? backgroundPath(asset, names) : null
      if (!asset || to === null) return null
      useAsset(ctx, asset.id, to)
      return withTransition(`scene ${names.backgrounds[asset.id]}`, block.transition, block.duration)
    }
    case 'show': {
      if (block.characterId === null || block.expressionId === null) return null
      const character = project.characters[block.characterId]
      const tag = names.characters[block.characterId]
      const expression = character?.expressions.find((e) => e.id === block.expressionId)
      const attribute = names.expressions[block.expressionId]
      if (!character || tag === undefined || !expression || attribute === undefined) return null
      const asset = lookupAsset(project, expression.assetId)
      const to = asset ? spritePath(asset, tag, attribute) : null
      if (!asset || to === null) return null
      useAsset(ctx, asset.id, to)
      const layer = block.zorder !== 0 ? ` zorder ${pythonNumber(block.zorder)}` : ''
      if (block.placement.mode === 'custom') {
        const p = block.placement
        const lines = [`show ${tag} ${attribute}${layer}:`, `    xalign ${pythonFloat(p.xalign)}`, `    yalign ${pythonFloat(p.yalign)}`]
        if (p.zoom !== 1) lines.push(`    zoom ${pythonNumber(p.zoom)}`)
        if (p.rotate !== 0) lines.push(`    rotate ${pythonNumber(p.rotate)}`)
        if (p.alpha !== 1) lines.push(`    alpha ${pythonNumber(p.alpha)}`)
        if (block.transition !== 'none') lines.push(`with ${transitionExpr(block.transition, block.duration)}`)
        return lines.join('\n')
      }
      return withTransition(`show ${tag} ${attribute} at ${block.position}${layer}`, block.transition, block.duration)
    }
    case 'hide': {
      if (block.characterId === null) return null
      const tag = names.characters[block.characterId]
      if (tag === undefined) return null
      return withTransition(`hide ${tag}`, block.transition, block.duration)
    }
    case 'playMusic': {
      const kind = channelAssetKind(block.channel)
      const asset = lookupAsset(project, block.assetId)
      const to = asset && asset.kind === kind ? audioPath(asset, names) : null
      if (!asset || to === null) return null
      useAsset(ctx, asset.id, to)
      if (EXTRA_CHANNELS[block.channel]) ctx.channels.add(block.channel)
      let line = `play ${block.channel} ${pythonString(to)}`
      if (block.fadeIn > 0) line += ` fadein ${pythonDuration(block.fadeIn)}`
      if (volumeOf(block.volume) < 1) line += ` volume ${pythonVolume(block.volume)}`
      if (!block.loop) line += ' noloop'
      return line
    }
    case 'stopMusic': {
      if (EXTRA_CHANNELS[block.channel]) ctx.channels.add(block.channel)
      const line = `stop ${block.channel}`
      return block.fadeOut > 0 ? `${line} fadeout ${pythonDuration(block.fadeOut)}` : line
    }
    case 'playSound': {
      const asset = lookupAsset(project, block.assetId)
      const to = asset && asset.kind === 'sound' ? audioPath(asset, names) : null
      if (!asset || to === null) return null
      useAsset(ctx, asset.id, to)
      const range = soundRange(block.start, block.end)
      const spec: string[] = []
      if (range.start > 0) spec.push(`from ${trimSeconds(range.start)}`)
      if (range.end !== null) spec.push(`to ${trimSeconds(range.end)}`)
      let line = `play sound ${pythonString(spec.length > 0 ? `<${spec.join(' ')}>${to}` : to)}`
      if (block.fadeIn !== undefined && block.fadeIn > 0) line += ` fadein ${pythonDuration(block.fadeIn)}`
      if (volumeOf(block.volume) < 1) line += ` volume ${pythonVolume(block.volume)}`
      return line
    }
    case 'volume': {
      if (EXTRA_CHANNELS[block.channel]) ctx.channels.add(block.channel)
      const delay = block.fade > 0 ? `, delay=${pythonDuration(block.fade)}` : ''
      return `$ renpy.music.set_volume(${pythonVolume(block.volume)}${delay}, channel=${pythonString(block.channel)})`
    }
    case 'setVariable':
      return emitEffect(block.effect, ctx)
    case 'pause':
      return block.seconds === null ? 'pause' : `pause ${pythonDuration(block.seconds)}`
    case 'transition':
      return block.transition === 'none' ? null : `with ${transitionExpr(block.transition, block.duration)}`
    case 'ask': {
      const variable = block.variableId === null ? undefined : project.variables[block.variableId]
      const name = variableName(ctx, block.variableId)
      if (!variable || variable.type !== 'text' || name === null) return null
      const length = block.maxLength > 0 ? `, length=${pythonNumber(Math.floor(block.maxLength))}` : ''
      return `$ ${name} = renpy.input(${sayText(block.prompt, ctx)}, default=${pythonString(block.defaultText)}${length}).strip()`
    }
    case 'movie': {
      const asset = lookupAsset(project, block.assetId)
      const to = asset ? moviePath(asset, names) : null
      if (!asset || to === null) return null
      useAsset(ctx, asset.id, to)
      return `$ renpy.movie_cutscene(${pythonString(to)})`
    }
    case 'window':
      return `window ${block.action}`
    case 'clearPage':
      return 'nvl clear'
    case 'visit': {
      const label = block.sceneId === null ? undefined : names.sceneLabels[block.sceneId]
      return label === undefined || !project.scenes[block.sceneId as Id] ? null : `call ${label}`
    }
    case 'if': {
      const lines = [`if ${conditionPython(block.condition, ctx)}:`, emitBody(block.then, ctx)]
      if (block.otherwise.length > 0 && emitBlocks(block.otherwise, ctx).length > 0) {
        lines.push('else:', emitBody(block.otherwise, ctx))
      }
      return lines.join('\n')
    }
    case 'inlineChoice': {
      if (block.options.length === 0) return null
      const items: string[] = []
      if (block.prompt) {
        const line = promptLine(block.prompt, ctx)
        if (line !== null) items.push(indentLines(line))
      }
      for (const option of block.options) {
        const guard = option.condition ? ` if ${conditionPython(option.condition, ctx)}` : ''
        items.push(`${indentLines(`${sayText(option.text, ctx)}${guard}:`)}\n${indentLines(emitBody(option.blocks, ctx))}`)
      }
      return ['menu:', ...items].join('\n\n')
    }
    case 'screen': {
      const name = block.screenId === null ? undefined : names.screens[block.screenId]
      return name === undefined ? null : `${block.action} screen ${name}`
    }
    case 'kit':
      return emitKitBlock(block, ctx)
    case 'code':
      return block.code.trim() === '' ? null : substituteSceneRefs(block.code, ctx)
    default:
      return null
  }
}
