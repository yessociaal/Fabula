import type { CoreBlock } from '@shared/model'
import { TransitionFields } from './TransitionFields'
import { useBlockPatch, type InspectorProps } from './types'

type TransitionBlock = Extract<CoreBlock, { type: 'transition' }>

export function TransitionInspector({ sceneId, block }: InspectorProps<TransitionBlock>) {
  const patch = useBlockPatch<TransitionBlock>(sceneId, block.id)
  return (
    <TransitionFields transition={block.transition} duration={block.duration} onChange={patch} />
  )
}
