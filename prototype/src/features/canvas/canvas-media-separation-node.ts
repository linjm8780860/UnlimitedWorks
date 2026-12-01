import { createId } from '@/lib/id';
import type { AssetItem, CanvasNode } from '@/lib/types';
import { findOpenNodePosition } from './geometry';

export type CanvasVocalSeparationMode = 'vocals' | 'background';

export function createVocalSeparationNode({
  sourceNode,
  asset,
  mode,
  taskId,
  apiBaseUrl,
  nodes,
}: {
  sourceNode: CanvasNode;
  asset: AssetItem;
  mode: CanvasVocalSeparationMode;
  taskId: string;
  apiBaseUrl: string;
  nodes: CanvasNode[];
}) {
  const width = sourceNode.width;
  const height = 280;
  const position = findOpenNodePosition({
    anchor: sourceNode,
    width,
    height,
    nodes,
  });
  return {
    id: createId('node'),
    type: 'audio-input' as const,
    title: `${sourceNode.title}-${mode === 'vocals' ? '人声' : '背景音'}`,
    x: position.x,
    y: position.y,
    width,
    height,
    prompt: '',
    content: asset.name,
    model: '音频输入',
    status: 'complete' as const,
    fixedText: false,
    assetId: asset.id,
    mediaSeparation: {
      parentNodeId: sourceNode.id,
      kind: mode,
      taskId,
      apiBaseUrl,
    },
    createdAt: Date.now(),
  } satisfies CanvasNode;
}
