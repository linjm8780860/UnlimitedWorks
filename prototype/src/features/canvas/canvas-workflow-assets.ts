import { createId } from '@/lib/id';
import type {
  AssetItem,
  CanvasComment,
  CanvasDocument,
  CanvasGroup,
  CanvasWorkflowAsset,
} from '@/lib/types';

function dataUrlForWorkflow(payload: CanvasWorkflowAsset) {
  return `data:application/json;charset=utf-8,${encodeURIComponent(
    JSON.stringify(payload),
  )}`;
}

export function createCanvasWorkflowAsset({
  name,
  document,
  nodeIds,
}: {
  name: string;
  document: CanvasDocument;
  nodeIds: string[];
}): AssetItem {
  const selectedIds = new Set(nodeIds);
  const nodes = document.nodes.filter((node) => selectedIds.has(node.id));
  if (nodes.length === 0) throw new Error('请先选择要保存的节点。');
  const edges = document.edges.filter(
    (edge) => selectedIds.has(edge.from) && selectedIds.has(edge.to),
  );
  const groups = (document.groups ?? []).filter(
    (group) =>
      group.nodeIds.length > 0 &&
      group.nodeIds.every((nodeId) => selectedIds.has(nodeId)),
  );
  const comments = (document.comments ?? []).filter(
    (comment) =>
      (comment.nodeIds ?? []).length > 0 &&
      (comment.nodeIds ?? []).every((nodeId) => selectedIds.has(nodeId)),
  );
  const payload: CanvasWorkflowAsset = {
    version: 'uw-workflow-v1',
    name: name.trim() || `${document.name} 工作流`,
    nodes: structuredClone(nodes),
    edges: structuredClone(edges),
    groups: structuredClone(groups),
    comments: structuredClone(comments),
    createdAt: Date.now(),
  };
  const dataUrl = dataUrlForWorkflow(payload);
  const id = createId('workflow-asset');
  return {
    id,
    name: payload.name,
    kind: 'workflow',
    mimeType: 'application/vnd.unlimited-works.workflow+json',
    dataUrl,
    size: new Blob([JSON.stringify(payload)]).size,
    createdAt: Date.now(),
    workflowId: id,
  };
}

export function parseCanvasWorkflowAsset(asset: AssetItem) {
  if (asset.kind !== 'workflow') {
    throw new Error('该资产不是工作流资产。');
  }
  const prefix = 'data:application/json';
  if (!asset.dataUrl.toLowerCase().startsWith(prefix)) {
    throw new Error('工作流资产格式无效。');
  }
  const separator = asset.dataUrl.indexOf(',');
  if (separator < 0) throw new Error('工作流资产内容为空。');
  const encoded = asset.dataUrl.slice(separator + 1);
  const json = asset.dataUrl
    .slice(0, separator)
    .toLowerCase()
    .includes(';base64')
    ? atob(encoded)
    : decodeURIComponent(encoded);
  const parsed = JSON.parse(json) as Partial<CanvasWorkflowAsset>;
  if (
    parsed.version !== 'uw-workflow-v1' ||
    !Array.isArray(parsed.nodes) ||
    !Array.isArray(parsed.edges)
  ) {
    throw new Error('工作流资产版本不受支持。');
  }
  return {
    ...parsed,
    name: parsed.name || asset.name,
    groups: Array.isArray(parsed.groups) ? parsed.groups : [],
    comments: Array.isArray(parsed.comments) ? parsed.comments : [],
    createdAt: parsed.createdAt ?? asset.createdAt,
  } as CanvasWorkflowAsset;
}

export function instantiateCanvasWorkflowAsset(
  payload: CanvasWorkflowAsset,
  options: { offset?: { x: number; y: number } } = {},
) {
  const idMap = new Map<string, string>();
  payload.nodes.forEach((node) => {
    idMap.set(node.id, createId(node.type));
  });
  const minX = Math.min(...payload.nodes.map((node) => node.x));
  const minY = Math.min(...payload.nodes.map((node) => node.y));
  const targetX = options.offset?.x ?? 160;
  const targetY = options.offset?.y ?? 160;
  const nodes = payload.nodes.map((node) => ({
    ...structuredClone(node),
    id: idMap.get(node.id)!,
    x: targetX + node.x - minX,
    y: targetY + node.y - minY,
    status: 'idle' as const,
  }));
  const edges = payload.edges
    .filter((edge) => idMap.has(edge.from) && idMap.has(edge.to))
    .map((edge) => ({
      ...edge,
      id: createId('edge'),
      from: idMap.get(edge.from)!,
      to: idMap.get(edge.to)!,
    }));
  const remapIds = (ids: string[] | undefined) =>
    (ids ?? []).map((id) => idMap.get(id)).filter((id): id is string => Boolean(id));
  const groups: CanvasGroup[] = payload.groups.map((group) => ({
    ...structuredClone(group),
    id: createId('group'),
    nodeIds: remapIds(group.nodeIds),
  }));
  const comments: CanvasComment[] = payload.comments.map((comment) => ({
    ...structuredClone(comment),
    id: createId('comment'),
    nodeIds: remapIds(comment.nodeIds),
    x: targetX + comment.x - minX,
    y: targetY + comment.y - minY,
  }));
  return { nodes, edges, groups, comments };
}
