import type { CanvasNode } from '@/lib/types';

export type AlignmentAxis =
  | 'left'
  | 'hcenter'
  | 'right'
  | 'top'
  | 'vcenter'
  | 'bottom';

export function snapNodePosition({
  moving,
  proposedX,
  proposedY,
  otherNodes,
  zoom,
  grid = 8,
}: {
  moving: CanvasNode;
  proposedX: number;
  proposedY: number;
  otherNodes: CanvasNode[];
  zoom: number;
  grid?: number;
}) {
  const threshold = 7 / zoom;
  const movingXEdges = [
    proposedX,
    proposedX + moving.width / 2,
    proposedX + moving.width,
  ];
  const movingYEdges = [
    proposedY,
    proposedY + moving.height / 2,
    proposedY + moving.height,
  ];
  let bestX = threshold + 1;
  let bestY = threshold + 1;
  let x = proposedX;
  let y = proposedY;
  let guideX: number | undefined;
  let guideY: number | undefined;

  for (const other of otherNodes) {
    if (other.id === moving.id) continue;
    const targetXEdges = [other.x, other.x + other.width / 2, other.x + other.width];
    const targetYEdges = [other.y, other.y + other.height / 2, other.y + other.height];

    for (const sourceX of movingXEdges) {
      for (const targetX of targetXEdges) {
        const delta = targetX - sourceX;
        if (Math.abs(delta) < bestX) {
          bestX = Math.abs(delta);
          x += delta;
          guideX = targetX;
        }
      }
    }
    for (const sourceY of movingYEdges) {
      for (const targetY of targetYEdges) {
        const delta = targetY - sourceY;
        if (Math.abs(delta) < bestY) {
          bestY = Math.abs(delta);
          y += delta;
          guideY = targetY;
        }
      }
    }
  }

  if (bestX > threshold) x = Math.round(x / grid) * grid;
  if (bestY > threshold) y = Math.round(y / grid) * grid;
  return { x, y, guideX, guideY };
}

export function alignNodePositions(
  nodes: CanvasNode[],
  selectedIds: string[],
  axis: AlignmentAxis,
) {
  const selected = nodes.filter((node) => selectedIds.includes(node.id));
  if (selected.length < 2) return new Map<string, Pick<CanvasNode, 'x' | 'y'>>();
  const left = Math.min(...selected.map((node) => node.x));
  const right = Math.max(...selected.map((node) => node.x + node.width));
  const top = Math.min(...selected.map((node) => node.y));
  const bottom = Math.max(...selected.map((node) => node.y + node.height));
  const centerX =
    selected.reduce((sum, node) => sum + node.x + node.width / 2, 0) /
    selected.length;
  const centerY =
    selected.reduce((sum, node) => sum + node.y + node.height / 2, 0) /
    selected.length;
  return new Map(
    selected.map((node) => {
      if (axis === 'left') return [node.id, { x: left, y: node.y }];
      if (axis === 'right') {
        return [node.id, { x: right - node.width, y: node.y }];
      }
      if (axis === 'hcenter') {
        return [
          node.id,
          { x: centerX - node.width / 2, y: node.y },
        ];
      }
      if (axis === 'top') return [node.id, { x: node.x, y: top }];
      if (axis === 'bottom') {
        return [node.id, { x: node.x, y: bottom - node.height }];
      }
      return [
        node.id,
        { x: node.x, y: centerY - node.height / 2 },
      ];
    }),
  );
}

export function distributeNodePositions(
  nodes: CanvasNode[],
  selectedIds: string[],
  axis: 'horizontal' | 'vertical',
) {
  const selected = nodes.filter((node) => selectedIds.includes(node.id));
  if (selected.length < 3) {
    return new Map<string, Pick<CanvasNode, 'x' | 'y'>>();
  }
  const sorted = [...selected].sort((a, b) =>
    axis === 'horizontal'
      ? a.x + a.width / 2 - (b.x + b.width / 2)
      : a.y + a.height / 2 - (b.y + b.height / 2),
  );
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const interior = sorted.slice(1, -1);
  const positions = new Map<string, Pick<CanvasNode, 'x' | 'y'>>();

  if (axis === 'horizontal') {
    const span =
      last.x + last.width / 2 - (first.x + first.width / 2);
    const occupied = interior.reduce((sum, node) => sum + node.width, 0);
    const gap = (span - occupied) / (interior.length + 1);
    let cursor = first.x + first.width + gap;
    for (const node of interior) {
      positions.set(node.id, { x: cursor, y: node.y });
      cursor += node.width + gap;
    }
  } else {
    const span =
      last.y + last.height / 2 - (first.y + first.height / 2);
    const occupied = interior.reduce((sum, node) => sum + node.height, 0);
    const gap = (span - occupied) / (interior.length + 1);
    let cursor = first.y + first.height + gap;
    for (const node of interior) {
      positions.set(node.id, { x: node.x, y: cursor });
      cursor += node.height + gap;
    }
  }
  return positions;
}

export function arrangeNodePositions(nodes: CanvasNode[], selectedIds: string[]) {
  const targets =
    selectedIds.length >= 2 ? nodes.filter((node) => selectedIds.includes(node.id)) : nodes;
  if (targets.length < 2) return new Map<string, Pick<CanvasNode, 'x' | 'y'>>();
  const sorted = [...targets].sort((a, b) => a.y - b.y || a.x - b.x);
  const startX = Math.min(...targets.map((node) => node.x));
  const startY = Math.min(...targets.map((node) => node.y));
  const cellWidth = Math.max(...targets.map((node) => node.width)) + 80;
  const cellHeight = Math.max(...targets.map((node) => node.height)) + 100;
  const columns = Math.max(1, Math.ceil(Math.sqrt(sorted.length)));
  return new Map(
    sorted.map((node, index) => [
      node.id,
      {
        x: startX + (index % columns) * cellWidth,
        y: startY + Math.floor(index / columns) * cellHeight,
      },
    ]),
  );
}

export function findOpenNodePosition({
  anchor,
  width,
  height,
  nodes,
  horizontalGap = 72,
  verticalGap = 48,
}: {
  anchor: Pick<CanvasNode, 'id' | 'x' | 'y' | 'width' | 'height'>;
  width: number;
  height: number;
  nodes: CanvasNode[];
  horizontalGap?: number;
  verticalGap?: number;
}) {
  const others = nodes.filter((node) => node.id !== anchor.id);
  const startX = anchor.x + anchor.width + horizontalGap;
  const startY = anchor.y;
  const overlaps = (x: number, y: number) =>
    others.some(
      (node) =>
        x < node.x + node.width &&
        x + width > node.x &&
        y < node.y + node.height &&
        y + height > node.y,
    );

  for (let column = 0; column < 12; column += 1) {
    const x = startX + column * (width + horizontalGap);
    for (let row = 0; row < 24; row += 1) {
      const y = startY + row * (height + verticalGap);
      if (!overlaps(x, y)) return { x, y };
    }
  }
  return {
    x: startX,
    y: Math.max(...others.map((node) => node.y + node.height), anchor.y) + verticalGap,
  };
}

