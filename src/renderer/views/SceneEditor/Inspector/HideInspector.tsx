import { useMemo } from 'react'
import type { CoreBlock } from '@shared/model'
import { CharacterSelect } from '../../../components/EntitySelects'
import { useProjectStore } from '../../../store/projectStore'
import { charactersForHideAt } from '../editorHelpers'
import { TransitionFields } from './TransitionFields'
import { useBlockPatch, type InspectorProps } from './types'

type Hide = Extract<CoreBlock, { type: 'hide' }>

export function HideInspector({ sceneId, block, path }: InspectorProps<Hide>) {
  const patch = useBlockPatch<Hide>(sceneId, block.id)
  const project = useProjectStore((s) => s.project)
  const firstGroup = useMemo(() => {
    if (!project) return undefined
    return { label: 'On stage now', ids: charactersForHideAt(project, sceneId, path).onStage, restLabel: 'Other characters' }
  }, [project, sceneId, path])
  return (
    <>
      <div className="field">
        <span className="field-label">Character</span>
        <CharacterSelect value={block.characterId} onChange={(characterId) => patch({ characterId })} firstGroup={firstGroup} aria-label="Character" />
      </div>
      <TransitionFields transition={block.transition} duration={block.duration} onChange={patch} />
    </>
  )
}
