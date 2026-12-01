import {
  richEditorReferenceKind,
  type RichEditorMentionItem,
} from '@/components/composer/rich-composer-editor';
import type { AssetItem, CanvasEdge, CanvasNode } from '@/lib/types';

export function connectedCanvasInputNodeIds(
  nodeId: string,
  edges: CanvasEdge[],
) {
  return edges
    .filter((edge) => edge.to === nodeId)
    .map((edge) => edge.from);
}

export function canvasPromptMentionNodeIds(
  node: CanvasNode,
  edges: CanvasEdge[],
) {
  const connected = connectedCanvasInputNodeIds(node.id, edges);
  const ownsImageMarkers =
    richEditorReferenceKind(node.type) === 'image' &&
    Boolean(node.markers?.length);
  return ownsImageMarkers ? [...connected, node.id] : connected;
}

export function buildCanvasMentionCatalog(
  nodes: CanvasNode[],
  assets: AssetItem[],
  options: {
    preferredImageNodeIds?: Iterable<string>;
    markerNodeIds?: Iterable<string>;
  } = {},
) {
  const preferredImageNodeIds = new Set(
    options.preferredImageNodeIds ?? [],
  );
  const markerNodeIds = options.markerNodeIds
    ? new Set(options.markerNodeIds)
    : null;
  const assetById = new Map(assets.map((asset) => [asset.id, asset]));
  const orderedNodes = nodes
    .map((node, index) => ({ node, index }))
    .sort((left, right) => {
      const leftImage = richEditorReferenceKind(left.node.type) === 'image';
      const rightImage =
        richEditorReferenceKind(right.node.type) === 'image';
      const leftPreferred =
        leftImage && preferredImageNodeIds.has(left.node.id);
      const rightPreferred =
        rightImage && preferredImageNodeIds.has(right.node.id);
      const rank = (preferred: boolean, image: boolean) =>
        preferred ? 0 : image ? 1 : 2;
      return (
        rank(leftPreferred, leftImage) -
          rank(rightPreferred, rightImage) ||
        left.index - right.index
      );
    })
    .map(({ node }) => node);

  return orderedNodes.flatMap((node, nodeIndex) => {
    const asset = node.assetId ? assetById.get(node.assetId) : undefined;
    const items: RichEditorMentionItem[] = [
      {
        id: `mention:${node.id}`,
        nodeId: node.id,
        label: node.title || node.content || node.type,
        kind: richEditorReferenceKind(node.type),
        nodeType: node.type,
        description: node.type,
        menuDescription: node.type,
        menuSection: '全部节点',
        chipLabel: node.title || node.content || node.type,
        searchText: `${node.title} ${node.type} ${node.content}`,
        sortIndex: nodeIndex,
      },
    ];
    if (markerNodeIds && !markerNodeIds.has(node.id)) return items;
    for (const [markerIndex, marker] of (node.markers ?? []).entries()) {
      items.push({
        id: `mention:${node.id}:marker:${marker.id}`,
        nodeId: node.id,
        markerId: marker.id,
        nodeType: node.type,
        label: `${node.title} · ${marker.label}`,
        kind: 'marker',
        color: marker.color,
        thumbnailUrl:
          asset?.kind === 'image' ? asset.dataUrl : undefined,
        description: `标记 · ${Math.round(marker.x * 100)}, ${Math.round(
          marker.y * 100,
        )}`,
        menuDescription: `标记 · ${marker.label}`,
        menuSection: '全部节点',
        chipLabel: `${node.title} · ${marker.label}`,
        searchText: `${node.title} ${marker.label} marker 标记`,
        sortIndex: nodeIndex + markerIndex / 100,
      });
    }
    return items;
  });
}
