import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, PanelRightClose, PanelRightOpen, Pencil, RotateCcw } from 'lucide-react'
import type { Id, Project } from '@shared/model'
import { CODE_BLOCK_NOTICE, CODE_ENDING_NOTICE, CODE_ENDING_TITLE, KIT_ENDING_NOTICE, kitBlockNotice, kitEndingTitle, start, step, type PlayInput, type PlayState } from '@shared/interpreter'
import { buildNameTable } from '@shared/naming'
import { dialogueFor, variableResolver } from '@shared/stageView'
import { api } from '../../api'
import { Button } from '../../components/Button'
import { Stage, stageBackgroundLayout } from '../../components/Stage'
import { useKitStore } from '../../store/kitStore'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import './playtest.css'

export const BANNER_TEXT = "Quick preview. Use Play in Ren'Py to see the real game."

function showValue(v: boolean | number | string): string {
  if (typeof v === 'boolean') return v ? 'True' : 'False'
  return typeof v === 'string' ? `"${v}"` : String(v)
}

/** Music and one-shot sounds through <audio>. Missing or unplayable files are ignored. */
function useQuickPlayAudio(project: Project, dir: string | null, state: PlayState): void {
  const music = useRef<HTMLAudioElement | null>(null)
  const trackUrl = useRef<string | null>(null)
  const musicId = state.stage.music
  const loop = state.musicLoop
  const ended = state.status === 'ended'

  useEffect(() => {
    const asset = musicId ? project.assets[musicId] : undefined
    const url = asset && dir ? api.assetUrl(dir, asset.file) : null
    if (!url) {
      music.current?.pause()
      trackUrl.current = null
      return
    }
    if (!music.current) music.current = new Audio()
    const el = music.current
    el.loop = loop
    if (trackUrl.current !== url) {
      trackUrl.current = url
      el.src = url
      el.play().catch(() => undefined)
    }
  }, [musicId, loop, project, dir])

  // The ambient track plays on its own second element, under the music.
  const ambientEl = useRef<HTMLAudioElement | null>(null)
  const ambientUrl = useRef<string | null>(null)
  const ambientId = state.ambient
  const ambientLoop = state.ambientLoop
  useEffect(() => {
    const asset = ambientId ? project.assets[ambientId] : undefined
    const url = asset && dir ? api.assetUrl(dir, asset.file) : null
    if (!url) {
      ambientEl.current?.pause()
      ambientUrl.current = null
      return
    }
    if (!ambientEl.current) ambientEl.current = new Audio()
    const el = ambientEl.current
    el.loop = ambientLoop
    if (ambientUrl.current !== url) {
      ambientUrl.current = url
      el.src = url
      el.play().catch(() => undefined)
    }
  }, [ambientId, ambientLoop, project, dir])

  // A voiced line plays once when its line appears; the next voiced line replaces it.
  const voiceEl = useRef<HTMLAudioElement | null>(null)
  useEffect(() => {
    if (state.voiceSeq === 0 || !state.voice || !dir) return
    const asset = project.assets[state.voice]
    if (!asset) return
    voiceEl.current?.pause()
    const el = new Audio(api.assetUrl(dir, asset.file))
    voiceEl.current = el
    el.play().catch(() => undefined)
    // only the counter should retrigger this
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.voiceSeq])

  useEffect(() => {
    if (ended) {
      music.current?.pause()
      trackUrl.current = null
      ambientEl.current?.pause()
      ambientUrl.current = null
      voiceEl.current?.pause()
    }
  }, [ended])

  useEffect(
    () => () => {
      music.current?.pause()
      music.current = null
      ambientEl.current?.pause()
      ambientEl.current = null
      voiceEl.current?.pause()
      voiceEl.current = null
    },
    []
  )

  useEffect(() => {
    if (state.soundSeq === 0 || !state.sound || !dir) return
    const asset = project.assets[state.sound]
    if (!asset) return
    const el = new Audio(api.assetUrl(dir, asset.file))
    el.play().catch(() => undefined)
    // only the counter should retrigger this
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.soundSeq])
}

function Run({ project, dir, fromSceneId, onRestart }: { project: Project; dir: string | null; fromSceneId: Id | null; onRestart: () => void }) {
  const [state, setState] = useState<PlayState>(() => start(project, fromSceneId))
  const [panelOpen, setPanelOpen] = useState(true)
  const kits = useKitStore((s) => s.kits)
  const kitName = (id: string): string => kits.find((k) => k.id === id)?.manifest?.name ?? id
  const stateRef = useRef(state)
  stateRef.current = state

  const send = useCallback(
    (input: PlayInput) => {
      setState((s) => step(project, s, input))
    },
    [project]
  )

  useQuickPlayAudio(project, dir, state)

  const close = useCallback(() => useUiStore.getState().stopPlaytest(), [])

  const openInEditor = (): void => {
    const id = state.sceneId
    close()
    if (id && project.scenes[id]) useUiStore.getState().openScene(id)
  }

  // pause block with seconds: wait that long, then carry on
  const pauseSeconds = state.pause ? state.pause.seconds : undefined
  useEffect(() => {
    if (pauseSeconds === undefined || pauseSeconds === null) return
    const t = setTimeout(() => send({ type: 'advance' }), Math.max(0, pauseSeconds) * 1000)
    return () => clearTimeout(t)
  }, [state, pauseSeconds, send])

  // keyboard: Esc closes; Space / Enter advance; 1-9 pick choices. Nothing leaks to the editor underneath.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey) return
      const s = stateRef.current
      if (s.ask && e.key !== 'Escape') return
      e.stopPropagation()
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      } else if (e.key === ' ' || e.key === 'Enter') {
        if (s.menu || s.codeExits || s.kitEnding || s.screenEnding) return
        e.preventDefault()
        send({ type: 'advance' })
      } else if (/^[1-9]$/.test(e.key) && s.codeExits) {
        const exit = s.codeExits[Number(e.key) - 1]
        if (exit) {
          e.preventDefault()
          send({ type: 'exit', exitId: exit.id })
        }
      } else if (/^[1-9]$/.test(e.key) && s.kitEnding) {
        const exit = s.kitEnding.exits[Number(e.key) - 1]
        if (exit) {
          e.preventDefault()
          send({ type: 'exit', exitId: exit.id })
        }
      } else if (/^[1-9]$/.test(e.key) && s.menu) {
        const option = s.menu[Number(e.key) - 1]
        if (option) {
          e.preventDefault()
          send({ type: 'choose', optionId: option.id })
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [close, send])

  const resolveVariable = useMemo(() => variableResolver(project, state.variables), [project, state.variables])
  const sceneName = state.sceneId ? (project.scenes[state.sceneId]?.name ?? '') : ''
  const dialogue = state.line ? dialogueFor(project, state.line.characterId, state.line.text) : null
  const waitingForClick =
    state.status === 'running' && !state.menu && !state.codeExits && !state.kitEnding && !state.screenEnding && !state.ask && (state.line !== null || state.movie !== null || (state.pause !== null && state.pause.seconds === null))
  const refs = useMemo(() => buildNameTable(project).variableRefs, [project])
  // Designed screens are drawn for real: the ones a block or an action showed, then the one the scene ends with.
  const screenDefs = useMemo(() => {
    const ids = [...state.shownScreens]
    if (state.screenEnding && !ids.includes(state.screenEnding.screenId)) ids.push(state.screenEnding.screenId)
    return ids.flatMap((id) => (project.screens[id] ? [project.screens[id]] : []))
  }, [project, state.shownScreens, state.screenEnding])
  const variableNames = useMemo(() => Object.fromEntries(Object.entries(project.variables).map(([id, v]) => [id, v.name])), [project])

  return (
    <div className="playtest" role="dialog" aria-modal="true" aria-label="Quick play">
      <div className="playtest-banner">{BANNER_TEXT}</div>
      <div className="playtest-toolbar">
        <Button icon={<RotateCcw size={16} />} onClick={onRestart} title="Start again from the beginning">
          Restart
        </Button>
        <Button icon={<ArrowLeft size={16} />} onClick={close} title="Close Quick play (Esc)">
          Back to editor
        </Button>
        <Button icon={<Pencil size={16} />} onClick={openInEditor} disabled={!state.sceneId || !project.scenes[state.sceneId]} title="Close Quick play and open the current scene in the Scene Editor">
          Open this scene in editor
        </Button>
        <div className="topbar-spacer" />
        <Button
          variant="ghost"
          icon={panelOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
          onClick={() => setPanelOpen((o) => !o)}
          aria-expanded={panelOpen}
          title="Show or hide the variables panel"
        >
          Variables
        </Button>
      </div>
      <div className="playtest-body">
        <div
          className={`playtest-stage-wrap ${waitingForClick ? 'clickable' : ''}`}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('.stage-choice, .screen-layer')) return
            send({ type: 'advance' })
          }}
        >
          <Stage
            stage={state.stage}
            assets={project.assets}
            characters={project.characters}
            dir={dir}
            dialogue={dialogue}
            resolveVariable={resolveVariable}
            menu={state.menu}
            onChoose={(optionId) => send({ type: 'choose', optionId })}
            ambientName={state.ambient ? (project.assets[state.ambient]?.name ?? 'Missing sound') : null}
            movie={state.movie ? { name: state.movie.assetId ? (project.assets[state.movie.assetId]?.name ?? null) : null } : null}
            ask={state.ask ? { prompt: state.ask.prompt, defaultText: state.ask.defaultText, maxLength: state.ask.maxLength } : null}
            onAnswer={(text) => send({ type: 'answer', text })}
            backgroundLayout={stageBackgroundLayout(project)}
            screens={
              screenDefs.length > 0
                ? {
                    defs: screenDefs,
                    width: project.meta.width,
                    height: project.meta.height,
                    values: state.variables,
                    variableNames,
                    onElementClick: (screenId, elementId) => send({ type: 'screenAction', screenId, elementId })
                  }
                : null
            }
            fade
          />
          {state.status === 'running' && state.codeExits && (
            <div className="playtest-code-ending" role="group" aria-label={CODE_ENDING_TITLE}>
              <h2>{CODE_ENDING_TITLE}</h2>
              <p className="playtest-notice">{CODE_ENDING_NOTICE}</p>
              <div className="playtest-code-exits">
                {state.codeExits.map((x) => (
                  <Button key={x.id} variant="primary" onClick={() => send({ type: 'exit', exitId: x.id })}>
                    {x.text}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {state.status === 'running' && state.kitEnding && (
            <div className="playtest-code-ending" role="group" aria-label={kitEndingTitle(kitName(state.kitEnding.kitId))} data-testid="kit-ending-panel">
              <h2>{kitEndingTitle(kitName(state.kitEnding.kitId))}</h2>
              <p className="playtest-notice">{KIT_ENDING_NOTICE}</p>
              <div className="playtest-code-exits">
                {state.kitEnding.exits.map((x) => (
                  <Button key={x.id} variant="primary" onClick={() => send({ type: 'exit', exitId: x.id })}>
                    {x.text}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {waitingForClick && <div className="playtest-hint">Click, Space or Enter to continue</div>}
          {state.status === 'ended' && (
            <div className="playtest-end" role="status">
              <h2>End of story</h2>
              {state.notice && <p className="playtest-notice">{state.notice}</p>}
              <p className="playtest-trail">{state.history.join(' › ')}</p>
              <div className="playtest-end-actions">
                <Button icon={<RotateCcw size={16} />} onClick={onRestart}>
                  Restart
                </Button>
                <Button icon={<ArrowLeft size={16} />} onClick={close}>
                  Back to editor
                </Button>
              </div>
            </div>
          )}
        </div>
        {panelOpen && (
          <aside className="playtest-panel" aria-label="Quick play details">
            <section>
              <h3>Current scene</h3>
              <p className="playtest-scene" data-testid="current-scene">
                {sceneName || 'None'}
              </p>
              <p className="playtest-history">
                {state.history.map((h, i) => (
                  <span key={i}>
                    {i > 0 && <ChevronRight size={12} aria-hidden />}
                    {h}
                  </span>
                ))}
              </p>
            </section>
            {state.skippedCode && (
              <section>
                <h3>Ren'Py code</h3>
                <p className="playtest-notice" data-testid="code-notice">
                  {CODE_BLOCK_NOTICE}
                </p>
              </section>
            )}
            {state.skippedKits.length > 0 && (
              <section>
                <h3>Kits</h3>
                {state.skippedKits.map((id) => (
                  <p key={id} className="playtest-notice" data-testid="kit-notice">
                    {kitBlockNotice(kitName(id))}
                  </p>
                ))}
              </section>
            )}
            <section>
              <h3>Variables</h3>
              {project.variableOrder.length === 0 ? (
                <p className="playtest-none">This story has no variables.</p>
              ) : (
                <ul className="playtest-vars" data-testid="variables">
                  {project.variableOrder
                    .filter((id) => project.variables[id])
                    .map((id) => (
                      <li key={id}>
                        <span className="playtest-var-name">{refs[id] ?? project.variables[id].name}</span>
                        <span className="playtest-var-value">{state.variables[id] === undefined ? '' : showValue(state.variables[id])}</span>
                      </li>
                    ))}
                </ul>
              )}
            </section>
          </aside>
        )}
      </div>
    </div>
  )
}

/** Full-window Quick play over the Shell. Plays a snapshot of the story taken when it opened. */
export default function Playtest() {
  const playtest = useUiStore((s) => s.playtest)
  const dir = useProjectStore((s) => s.dir)
  const [run, setRun] = useState(0)
  const [snapshot, setSnapshot] = useState<Project | null>(null)

  useEffect(() => {
    setSnapshot(playtest ? useProjectStore.getState().project : null)
    setRun(0)
  }, [playtest])

  if (!playtest || !snapshot) return null
  const from = playtest.fromSceneId ?? snapshot.startSceneId
  return <Run key={run} project={snapshot} dir={dir} fromSceneId={from} onRestart={() => setRun((r) => r + 1)} />
}
