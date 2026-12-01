'use client';

import type { ReactNode } from 'react';
import type { CanvasNode } from '@/lib/types';
import { useCanvasTransientStore } from '../canvas-transient-store';

export function CanvasNodeFrame({
  node,
  selected,
  children,
}: {
  node: CanvasNode;
  selected: boolean;
  children: ReactNode;
}) {
  const geometry = useCanvasTransientStore(
    (state) => state.geometryByNodeId[node.id],
  );
  const offsetX =
    geometry?.x === undefined ? 0 : geometry.x - node.x;
  const offsetY =
    geometry?.y === undefined ? 0 : geometry.y - node.y;

  return (
    <div
      data-canvas-node-id={node.id}
      data-canvas-node-frame="1"
      data-canvas-node-selected={selected ? '1' : '0'}
      data-canvas-node-x={node.x}
      data-canvas-node-y={node.y}
      data-canvas-node-media-separation-parent={
        node.mediaSeparation?.parentNodeId
      }
      data-canvas-node-media-separation-kind={node.mediaSeparation?.kind}
      data-canvas-node-transient-x={geometry?.x}
      data-canvas-node-transient-y={geometry?.y}
      className="absolute overflow-visible"
      style={{
        left: node.x,
        top: node.y,
        width: geometry?.width ?? node.width,
        height: node.collapsed ? 64 : (geometry?.height ?? node.height),
        transform:
          offsetX || offsetY
            ? `translate3d(${offsetX}px, ${offsetY}px, 0)`
            : undefined,
      }}
    >
      {children}
    </div>
  );
}
