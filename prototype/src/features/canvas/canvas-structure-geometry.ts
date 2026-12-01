import type {
  CanvasComment,
  CanvasGroup,
  CanvasNode,
  CanvasStructureColor,
} from '@/lib/types';
import type { CanvasNodeGeometry } from './canvas-transient-store';

export const GROUP_PADDING = 40;
export const GROUP_TOP_PADDING = 80;
export const COMMENT_MARGIN = 50;
export const COMMENT_TITLE_BAR_HEIGHT = 36;

export const DEFAULT_GROUP_COLOR: CanvasStructureColor = {
  hex: '#ec4899',
  a: 0.14,
};

export const DEFAULT_COMMENT_COLOR: CanvasStructureColor = {
  hex: '#6366f1',
  a: 0.08,
};

export const DEFAULT_COMMENT_FONT_COLOR: CanvasStructureColor = {
  hex: '#ffffff',
  a: 0.8,
};

export type CanvasBounds = {
  left: number;
  top: number;
  width: number;
  height: number;
};

function effectiveNode(
  node: CanvasNode,
  transient?: Record<string, CanvasNodeGeometry>,
) {
  return {
    ...node,
    ...transient?.[node.id],
    height: node.collapsed ? 64 : node.height,
  };
}

export function normalizeStructureColor(
  color: CanvasStructureColor | string | undefined,
  fallback: CanvasStructureColor,
): CanvasStructureColor {
  if (!color) return fallback;
  if (typeof color === 'string') return { ...fallback, hex: color };
  return {
    hex: color.hex || fallback.hex,
    a: Number.isFinite(color.a) ? color.a : fallback.a,
  };
}

export function structureColorToRgba(
  color: CanvasStructureColor | string | undefined,
  fallback: CanvasStructureColor,
  alpha = normalizeStructureColor(color, fallback).a,
) {
  const normalized = normalizeStructureColor(color, fallback);
  const raw = normalized.hex.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(raw)) return `rgba(99, 102, 241, ${alpha})`;
  return `rgba(${Number.parseInt(raw.slice(0, 2), 16)}, ${Number.parseInt(
    raw.slice(2, 4),
    16,
  )}, ${Number.parseInt(raw.slice(4, 6), 16)}, ${Math.max(
    0,
    Math.min(1, alpha),
  )})`;
}

export function nodeBounds(nodes: CanvasNode[]) {
  if (nodes.length === 0) return null;
  const left = Math.min(...nodes.map((node) => node.x));
  const top = Math.min(...nodes.map((node) => node.y));
  const right = Math.max(...nodes.map((node) => node.x + node.width));
  const bottom = Math.max(...nodes.map((node) => node.y + node.height));
  return {
    left,
    top,
    width: right - left,
    height: bottom - top,
  };
}

export function selectionBounds(
  nodes: CanvasNode[],
  selectedIds: string[],
  transient?: Record<string, CanvasNodeGeometry>,
) {
  return nodeBounds(
    nodes
      .filter((node) => selectedIds.includes(node.id))
      .map((node) => effectiveNode(node, transient)),
  );
}

export function groupBounds(
  group: CanvasGroup,
  nodes: CanvasNode[],
  transient?: Record<string, CanvasNodeGeometry>,
): CanvasBounds | null {
  const bounds = nodeBounds(
    nodes
      .filter((node) => group.nodeIds.includes(node.id))
      .map((node) => effectiveNode(node, transient)),
  );
  if (!bounds) return null;
  const horizontalPadding = group.padding ?? GROUP_PADDING;
  const topPadding = Math.max(horizontalPadding, GROUP_TOP_PADDING);
  return {
    left: bounds.left - horizontalPadding,
    top: bounds.top - topPadding,
    width: bounds.width + horizontalPadding * 2,
    height: bounds.height + topPadding + horizontalPadding,
  };
}

export function commentBounds(
  comment: CanvasComment,
  nodes: CanvasNode[],
  transient?: Record<string, CanvasNodeGeometry>,
): CanvasBounds {
  const memberIds = comment.nodeIds ?? [];
  const bounds = nodeBounds(
    nodes
      .filter((node) => memberIds.includes(node.id))
      .map((node) => effectiveNode(node, transient)),
  );
  if (!bounds) {
    return {
      left: comment.x,
      top: comment.y,
      width: comment.width,
      height: comment.height,
    };
  }
  return {
    left: bounds.left - COMMENT_MARGIN,
    top: bounds.top - COMMENT_MARGIN - COMMENT_TITLE_BAR_HEIGHT,
    width: bounds.width + COMMENT_MARGIN * 2,
    height: bounds.height + COMMENT_MARGIN * 2 + COMMENT_TITLE_BAR_HEIGHT,
  };
}
