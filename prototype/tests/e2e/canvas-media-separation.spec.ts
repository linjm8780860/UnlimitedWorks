import { expect, test } from '@playwright/test';
import type { AssetItem, CanvasNode } from '../../src/lib/types';
import {
  createVocalSeparationNode,
} from '../../src/features/canvas/canvas-media-separation-node';

function sourceNode(overrides: Partial<CanvasNode> = {}): CanvasNode {
  return {
    id: 'source-audio',
    type: 'audio-input',
    title: 'Interview',
    x: 100,
    y: 80,
    width: 420,
    height: 280,
    prompt: '',
    content: 'interview.wav',
    model: '音频输入',
    status: 'complete',
    fixedText: false,
    createdAt: 1,
    assetId: 'source-asset',
    ...overrides,
  };
}

test('creates a connected vocal result node and avoids occupied space', () => {
  const source = sourceNode();
  const occupied = sourceNode({
    id: 'occupied',
    title: 'Occupied',
    x: 592,
    y: 80,
  });
  const asset: AssetItem = {
    id: 'vocals-asset',
    name: 'Interview-人声.wav',
    kind: 'audio',
    mimeType: 'audio/wav',
    dataUrl: 'data:audio/wav;base64,UklGRg==',
    size: 4,
    createdAt: 2,
    sourceNodeId: source.id,
  };
  const child = createVocalSeparationNode({
    sourceNode: source,
    asset,
    mode: 'vocals',
    taskId: 'rh-task',
    apiBaseUrl: 'https://www.runninghub.cn',
    nodes: [source, occupied],
  });

  expect(child).toMatchObject({
    type: 'audio-input',
    title: 'Interview-人声',
    width: source.width,
    height: 280,
    assetId: asset.id,
    status: 'complete',
    mediaSeparation: {
      parentNodeId: source.id,
      kind: 'vocals',
      taskId: 'rh-task',
      apiBaseUrl: 'https://www.runninghub.cn',
    },
  });
  expect(child.x).toBe(592);
  expect(child.y).toBeGreaterThan(occupied.y + occupied.height);
});
