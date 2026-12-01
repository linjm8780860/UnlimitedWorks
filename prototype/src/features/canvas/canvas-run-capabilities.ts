import type { AssetItem, CanvasNode } from '@/lib/types';

export type CanvasRunAvailability = {
  enabled: boolean;
  reason?: string;
};

function hasUsableNodeInput(node: CanvasNode, inputAssets: AssetItem[]) {
  const prompt = `${node.prompt ?? ''}${node.content ?? ''}`.trim();
  switch (node.type) {
    case 'text':
      return Boolean(
        (node.fixedText && node.content.trim()) || prompt,
      );
    case 'image-gen':
      return Boolean(prompt);
    case 'video-gen':
      return Boolean(
        prompt ||
          inputAssets.some(
            (asset) => asset.kind === 'image' || asset.kind === 'video',
          ),
      );
    case 'audio-gen':
      return Boolean(
        prompt ||
          node.generation?.audioTitle?.trim() ||
          node.generation?.audioStyle?.trim(),
      );
    case '3d-gen':
      return Boolean(
        prompt || inputAssets.some((asset) => asset.kind === 'image'),
      );
    default:
      return true;
  }
}

export function resolveCanvasNodeRunAvailability({
  node,
  projectConnected,
  proUnlocked,
  inputAssets,
}: {
  node: CanvasNode;
  projectConnected: boolean;
  proUnlocked: boolean;
  inputAssets: AssetItem[];
}): CanvasRunAvailability {
  if (!projectConnected) {
    return { enabled: false, reason: '请先创建或加载工程' };
  }
  if (!proUnlocked) {
    return { enabled: false, reason: '请先激活 UW Pro' };
  }
  const runnableGenerationType = [
    'text',
    'image-gen',
    'video-gen',
    'audio-gen',
    '3d-gen',
  ].includes(node.type);
  if (!runnableGenerationType) return { enabled: true };
  if (!hasUsableNodeInput(node, inputAssets)) return { enabled: false };
  return { enabled: true };
}
