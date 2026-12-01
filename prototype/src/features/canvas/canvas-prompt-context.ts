import type { CanvasNode } from '@/lib/types';

const maxReferenceContentLength = 1_200;

function compactContent(value: string) {
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxReferenceContentLength) return normalized;
  return `${normalized.slice(0, maxReferenceContentLength)}…`;
}

export function resolveCanvasPromptContext(
  node: CanvasNode,
  nodes: CanvasNode[],
): CanvasNode {
  if (!node.promptRefs?.length) return node;

  const references = node.promptRefs.flatMap((reference) => {
    const target = nodes.find((candidate) => candidate.id === reference.nodeId);
    if (!target) return [];
    const marker = reference.markerId
      ? target.markers?.find((candidate) => candidate.id === reference.markerId)
      : undefined;
    const label = marker
      ? `${reference.title} · ${marker.label}`
      : reference.title;
    const detail = marker
      ? `标记位置 ${(marker.x * 100).toFixed(1)}%, ${(marker.y * 100).toFixed(1)}%; 尺寸 ${(marker.width * 100).toFixed(1)}%, ${(marker.height * 100).toFixed(1)}%`
      : compactContent(target.prompt || target.content || target.title);
    return [`- ${label} (${target.type}): ${detail}`];
  });

  if (references.length === 0) return node;
  return {
    ...node,
    prompt: [
      node.prompt.trim(),
      '画布引用上下文：',
      ...references,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}
