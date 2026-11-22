import type { CoreBlock } from '@shared/model'
import { AssetPicker } from '../../../components/AssetPicker'
import { useUiStore } from '../../../store/uiStore'
import { TransitionFields } from './TransitionFields'
import { useBlockPatch, type InspectorProps } from './types'

type Background = Extract<CoreBlock, { type: 'background' }>

export function BackgroundInspector({ sceneId, block }: InspectorProps<Background>) {
  const patch = useBlockPatch<Background>(sceneId, block.id)
  return (
    <>
      <div className="field">
        <span className="field-label">Picture</span>
        <AssetPicker kind="background" value={block.assetId} onChange={(assetId) => patch({ assetId })} noneLabel="None (black)" />
      </div>
      <TransitionFields transition={block.transition} duration={block.duration} onChange={patch} />
      <p className="field-hint">
        Scaling, position, zoom, the colour behind and blurred edges are set for all backgrounds, or for this picture only.{' '}
        <button type="button" className="link-button" onClick={() => useUiStore.getState().showBackgroundSettings(block.assetId)}>
          Change in Settings
        </button>
      </p>
    </>
  )
}
