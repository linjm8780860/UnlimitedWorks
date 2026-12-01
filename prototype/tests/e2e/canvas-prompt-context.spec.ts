import { expect, test } from '@playwright/test';
import type { CanvasNode } from '@/lib/types';
import { resolveCanvasPromptContext } from '@/features/canvas/canvas-prompt-context';

function node(patch: Partial<CanvasNode>): CanvasNode {
  return {
    id: 'node',
    type: 'text',
    title: 'Node',
    x: 0,
    y: 0,
    width: 420,
    height: 280,
    prompt: '',
    content: '',
    model: 'GPT 5.5',
    status: 'idle',
    fixedText: false,
    createdAt: 0,
    ...patch,
  };
}

test('resolves canvas prompt references into bounded execution context', () => {
  const markerNode = node({
    id: 'image-node',
    type: 'image-input',
    title: '参考图',
    markers: [
      {
        id: 'marker-1',
        label: '主体',
        x: 0.25,
        y: 0.3,
        width: 0.4,
        height: 0.5,
        color: '#f59e0b',
      },
    ],
  });
  const source = node({
    id: 'source',
    title: '产品文案',
    prompt: '  第一行\n第二行  ',
  });
  const promptNode = node({
    id: 'prompt',
    prompt: '生成一张海报',
    promptRefs: [
      {
        id: 'mention:source',
        nodeId: 'source',
        title: '产品文案',
        nodeType: 'text',
      },
      {
        id: 'mention:image-node:marker:marker-1',
        nodeId: 'image-node',
        title: '参考图',
        nodeType: 'image-input',
        markerId: 'marker-1',
      },
      {
        id: 'mention:missing',
        nodeId: 'missing',
        title: 'Missing',
        nodeType: 'text',
      },
    ],
  });

  const resolved = resolveCanvasPromptContext(promptNode, [
    source,
    markerNode,
    promptNode,
  ]);
  expect(resolved).not.toBe(promptNode);
  expect(resolved.prompt).toContain('生成一张海报');
  expect(resolved.prompt).toContain('- 产品文案 (text): 第一行 第二行');
  expect(resolved.prompt).toContain(
    '- 参考图 · 主体 (image-input): 标记位置 25.0%, 30.0%; 尺寸 40.0%, 50.0%',
  );
  expect(resolved.prompt).not.toContain('Missing');
});

test('leaves prompt nodes unchanged when every reference is stale', () => {
  const promptNode = node({
    prompt: '保持原样',
    promptRefs: [
      {
        id: 'mention:missing',
        nodeId: 'missing',
        title: 'Missing',
        nodeType: 'text',
      },
    ],
  });
  expect(resolveCanvasPromptContext(promptNode, [promptNode])).toBe(promptNode);
});
