'use client';

import {
  useCallback,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { createId } from '@/lib/id';
import type { CanvasDocument, CanvasNode } from '@/lib/types';
import { snapNodePosition } from './geometry';
import type {
  RecordCurrentDocument,
  SetCanvasDocument,
} from './use-canvas-documents';
import { useCanvasTransientStore } from './canvas-transient-store';
import { useCanvasConnectionDraftStore } from './canvas-connection-draft-store';

type CanvasNodeInteractionOptions = {
  document: CanvasDocument;
  setDocument: SetCanvasDocument;
  recordCurrentDocument: RecordCurrentDocument;
  historyPausedRef: RefObject<boolean>;
};

type DragState = {
  nodeId: string;
  startX: number;
  startY: number;
  nodeX: number;
  nodeY: number;
  finalX: number;
  finalY: number;
  moved: boolean;
};

type ResizeState = {
  nodeId: string;
  startX: number;
  startY: number;
  width: number;
  height: number;
  edge: 'right' | 'bottom' | 'corner';
  finalWidth: number;
  finalHeight: number;
  moved: boolean;
};

export function useCanvasNodeInteractions({
  document,
  setDocument,
  recordCurrentDocument,
  historyPausedRef,
}: CanvasNodeInteractionOptions) {
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);

  const startNodeDrag = useCallback(
    (event: ReactPointerEvent, node: CanvasNode) => {
      event.stopPropagation();
      const drag: DragState = {
        nodeId: node.id,
        startX: event.clientX,
        startY: event.clientY,
        nodeX: node.x,
        nodeY: node.y,
        finalX: node.x,
        finalY: node.y,
        moved: false,
      };
      const transient = useCanvasTransientStore.getState();
      transient.clearGeometry(node.id);
      transient.clearGuides();
      let animationFrame: number | null = null;
      let pendingFrame: {
        geometry: { x: number; y: number };
        guides: { x?: number; y?: number };
      } | null = null;
      const flushFrame = () => {
        animationFrame = null;
        if (!pendingFrame) return;
        transient.setDragFrame(
          drag.nodeId,
          pendingFrame.geometry,
          pendingFrame.guides,
        );
        pendingFrame = null;
      };
      const move = (moveEvent: PointerEvent) => {
        if (!drag.moved) {
          recordCurrentDocument((current) => ({
            ...current,
            nodes: current.nodes.map((item) =>
              item.id === drag.nodeId
                ? { ...item, x: drag.nodeX, y: drag.nodeY }
                : item,
            ),
          }));
          historyPausedRef.current = true;
          drag.moved = true;
        }
        const dx = (moveEvent.clientX - drag.startX) / document.viewport.zoom;
        const dy = (moveEvent.clientY - drag.startY) / document.viewport.zoom;
        const moving = document.nodes.find((item) => item.id === drag.nodeId);
        const snapped = moving
          ? snapNodePosition({
              moving,
              proposedX: drag.nodeX + dx,
              proposedY: drag.nodeY + dy,
              otherNodes: document.nodes,
              zoom: document.viewport.zoom,
            })
          : {
              x: drag.nodeX + dx,
              y: drag.nodeY + dy,
              guideX: undefined,
              guideY: undefined,
            };
        drag.finalX = snapped.x;
        drag.finalY = snapped.y;
        pendingFrame = {
          geometry: { x: snapped.x, y: snapped.y },
          guides: { x: snapped.guideX, y: snapped.guideY },
        };
        if (animationFrame === null) {
          animationFrame = window.requestAnimationFrame(flushFrame);
        }
      };
      const finish = () => {
        if (animationFrame !== null) {
          window.cancelAnimationFrame(animationFrame);
          animationFrame = null;
        }
        flushFrame();
        if (drag.moved) {
          setDocument(
            (current) => ({
              ...current,
              nodes: current.nodes.map((item) =>
                item.id === drag.nodeId
                  ? { ...item, x: drag.finalX, y: drag.finalY }
                  : item,
              ),
              updatedAt: Date.now(),
            }),
            { recordHistory: false },
          );
          window.requestAnimationFrame(() => {
            transient.clearGeometry(drag.nodeId);
          });
        } else {
          transient.clearGeometry(drag.nodeId);
        }
        transient.clearGuides();
        historyPausedRef.current = false;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [
      document.nodes,
      document.viewport.zoom,
      historyPausedRef,
      recordCurrentDocument,
      setDocument,
    ],
  );

  const startNodeResize = useCallback(
    (
      event: ReactPointerEvent,
      node: CanvasNode,
      edge: 'right' | 'bottom' | 'corner',
    ) => {
      event.stopPropagation();
      const resize: ResizeState = {
        nodeId: node.id,
        startX: event.clientX,
        startY: event.clientY,
        width: node.width,
        height: node.height,
        edge,
        finalWidth: node.width,
        finalHeight: node.height,
        moved: false,
      };
      const transient = useCanvasTransientStore.getState();
      transient.clearGeometry(node.id);
      const move = (moveEvent: PointerEvent) => {
        if (!resize.moved) {
          recordCurrentDocument((current) => ({
            ...current,
            nodes: current.nodes.map((item) =>
              item.id === resize.nodeId
                ? {
                    ...item,
                    width: resize.width,
                    height: resize.height,
                  }
                : item,
            ),
          }));
          historyPausedRef.current = true;
          resize.moved = true;
        }
        const dx = (moveEvent.clientX - resize.startX) / document.viewport.zoom;
        const dy = (moveEvent.clientY - resize.startY) / document.viewport.zoom;
        resize.finalWidth = Math.max(
          220,
          resize.width + (resize.edge === 'bottom' ? 0 : dx),
        );
        resize.finalHeight = Math.max(
          140,
          resize.height + (resize.edge === 'right' ? 0 : dy),
        );
        transient.setGeometry(resize.nodeId, {
          width: resize.finalWidth,
          height: resize.finalHeight,
        });
      };
      const finish = () => {
        if (resize.moved) {
          setDocument(
            (current) => ({
              ...current,
              nodes: current.nodes.map((item) =>
                item.id === resize.nodeId
                  ? {
                      ...item,
                      width: resize.finalWidth,
                      height: resize.finalHeight,
                    }
                  : item,
              ),
              updatedAt: Date.now(),
            }),
            { recordHistory: false },
          );
          window.requestAnimationFrame(() => {
            transient.clearGeometry(resize.nodeId);
          });
        } else {
          transient.clearGeometry(resize.nodeId);
        }
        historyPausedRef.current = false;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [
      document.viewport.zoom,
      historyPausedRef,
      recordCurrentDocument,
      setDocument,
    ],
  );

  const connectTo = useCallback(
    (targetId: string) => {
      if (!connectingFrom || connectingFrom === targetId) {
        setConnectingFrom(null);
        return;
      }
      setDocument((current) => ({
        ...current,
        edges: current.edges.some(
          (edge) => edge.from === connectingFrom && edge.to === targetId,
        )
          ? current.edges
          : [
              ...current.edges,
              { id: createId('edge'), from: connectingFrom, to: targetId },
            ],
        updatedAt: Date.now(),
      }));
      useCanvasConnectionDraftStore.getState().clear();
      setConnectingFrom(null);
    },
    [connectingFrom, setDocument],
  );

  const startConnectionDrag = useCallback(
    (event: ReactPointerEvent, sourceId: string) => {
      event.preventDefault();
      event.stopPropagation();
      setConnectingFrom(sourceId);
      const surface = (event.currentTarget as HTMLElement).closest<HTMLElement>(
        '[data-canvas-surface]',
      );
      const surfaceRect = surface?.getBoundingClientRect();
      if (!surfaceRect) return;
      const outputRect = event.currentTarget.getBoundingClientRect();
      const draftStore = useCanvasConnectionDraftStore.getState();
      const updateDraft = (clientX: number, clientY: number) => {
        draftStore.setDraft({
          sourceId,
          startX: outputRect.right - surfaceRect.left,
          startY: outputRect.top + outputRect.height / 2 - surfaceRect.top,
          endX: clientX - surfaceRect.left,
          endY: clientY - surfaceRect.top,
        });
      };
      updateDraft(event.clientX, event.clientY);

      const finish = (upEvent: PointerEvent) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        const exactTarget = window.document
          .elementFromPoint(upEvent.clientX, upEvent.clientY)
          ?.closest<HTMLElement>(
            '[data-node-port-type="input"][data-node-port-node-id]',
          );
        let targetId = exactTarget?.dataset.nodePortNodeId;
        if (!targetId || targetId === sourceId) {
          let nearestDistance = 30;
          for (const candidate of window.document.querySelectorAll<HTMLElement>(
            '[data-node-port-type="input"][data-node-port-node-id]',
          )) {
            const candidateNodeId = candidate.dataset.nodePortNodeId;
            if (!candidateNodeId || candidateNodeId === sourceId) continue;
            const rect = candidate.getBoundingClientRect();
            const distance = Math.hypot(
              upEvent.clientX - (rect.left + rect.width / 2),
              upEvent.clientY - (rect.top + rect.height / 2),
            );
            if (distance <= nearestDistance) {
              nearestDistance = distance;
              targetId = candidateNodeId;
            }
          }
        }
        draftStore.clear();
        if (!targetId || targetId === sourceId) return;
        setDocument((current) => ({
          ...current,
          edges: current.edges.some(
            (edge) => edge.from === sourceId && edge.to === targetId,
          )
            ? current.edges
            : [...current.edges, { id: createId('edge'), from: sourceId, to: targetId }],
          updatedAt: Date.now(),
        }));
        setConnectingFrom(null);
      };
      const move = (moveEvent: PointerEvent) => {
        updateDraft(moveEvent.clientX, moveEvent.clientY);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [setDocument],
  );

  return {
    connectingFrom,
    setConnectingFrom,
    startNodeDrag,
    startNodeResize,
    startConnectionDrag,
    connectTo,
  };
}
