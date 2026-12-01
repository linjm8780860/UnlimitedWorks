'use client';

import { useCallback } from 'react';
import { createId } from '@/lib/id';
import type { CanvasComment, CanvasDocument } from '@/lib/types';
import {
  COMMENT_MARGIN,
  COMMENT_TITLE_BAR_HEIGHT,
  DEFAULT_COMMENT_COLOR,
  DEFAULT_GROUP_COLOR,
  nodeBounds,
} from './canvas-structure-geometry';
import type { SetCanvasDocument } from './use-canvas-documents';

type CanvasStructureOptions = {
  document: CanvasDocument;
  setDocument: SetCanvasDocument;
  selectedIds: string[];
  setSelectedIds: (ids: string[]) => void;
  selectedGroupId: string | null;
  setSelectedGroupId: (id: string | null) => void;
  onGroupCreated?: (id: string) => void;
  onCommentCreated?: (id: string) => void;
};

export function useCanvasStructureCommands({
  document,
  setDocument,
  selectedIds,
  setSelectedIds,
  selectedGroupId,
  setSelectedGroupId,
  onGroupCreated,
  onCommentCreated,
}: CanvasStructureOptions) {
  const groupSelection = useCallback(() => {
    if (selectedIds.length < 2) return null;
    const id = createId('group');
    setDocument((current) => ({
      ...current,
      groups: [
        ...(current.groups ?? []),
        {
          id,
          title: '节点组',
          nodeIds: [...selectedIds],
          collapsed: false,
          padding: 40,
          color: DEFAULT_GROUP_COLOR,
        },
      ],
      updatedAt: Date.now(),
    }));
    setSelectedIds([]);
    setSelectedGroupId(id);
    onGroupCreated?.(id);
    return id;
  }, [
    onGroupCreated,
    selectedIds,
    setDocument,
    setSelectedGroupId,
    setSelectedIds,
  ]);

  const ungroup = useCallback(
    (id: string) => {
      setDocument((current) => ({
        ...current,
        groups: (current.groups ?? []).filter((group) => group.id !== id),
        updatedAt: Date.now(),
      }));
    },
    [setDocument],
  );

  const toggleGroupCollapse = useCallback(() => {
    setDocument((current) => {
      const groups = current.groups ?? [];
      const target =
        groups.find((group) => group.id === selectedGroupId) ??
        groups.find((group) =>
          group.nodeIds.some((id) => selectedIds.includes(id)),
        );
      if (target) {
        return {
          ...current,
          groups: groups.map((group) =>
            group.id === target.id
              ? { ...group, collapsed: !group.collapsed }
              : group,
          ),
          updatedAt: Date.now(),
        };
      }
      if (selectedIds.length === 0) return current;
      return {
        ...current,
        nodes: current.nodes.map((node) => {
          if (!selectedIds.includes(node.id)) return node;
          const collapsed = !node.collapsed;
          return {
            ...node,
            collapsed,
          };
        }),
        updatedAt: Date.now(),
      };
    });
  }, [selectedGroupId, selectedIds, setDocument]);

  const setSelectionCollapsed = useCallback(
    (collapsed: boolean) => {
      if (selectedIds.length === 0) return;
      const selected = new Set(selectedIds);
      setDocument((current) => ({
        ...current,
        nodes: current.nodes.map((node) =>
          selected.has(node.id) ? { ...node, collapsed } : node,
        ),
        updatedAt: Date.now(),
      }));
    },
    [selectedIds, setDocument],
  );

  const createComment = useCallback(() => {
    const selectedNodes = document.nodes.filter((node) =>
      selectedIds.includes(node.id),
    );
    if (selectedNodes.length === 0) return null;
    const id = createId('comment');
    const bounds = nodeBounds(selectedNodes);
    if (!bounds) return null;
    setDocument((current) => ({
      ...current,
      comments: [
        ...(current.comments ?? []),
        {
          id,
          text: '',
          title: '注释',
          nodeIds: [...selectedIds],
          x: bounds.left - COMMENT_MARGIN,
          y:
            bounds.top -
            COMMENT_MARGIN -
            COMMENT_TITLE_BAR_HEIGHT,
          width: bounds.width + COMMENT_MARGIN * 2,
          height:
            bounds.height +
            COMMENT_MARGIN * 2 +
            COMMENT_TITLE_BAR_HEIGHT,
          color: DEFAULT_COMMENT_COLOR,
          fontColor: { hex: '#ffffff', a: 0.8 },
          fontSize: 14,
        },
      ],
      updatedAt: Date.now(),
    }));
    onCommentCreated?.(id);
    return id;
  }, [document.nodes, onCommentCreated, selectedIds, setDocument]);

  const updateComment = useCallback(
    (id: string, patch: Partial<CanvasComment>) => {
      setDocument((current) => ({
        ...current,
        comments: (current.comments ?? []).map((comment) =>
          comment.id === id ? { ...comment, ...patch } : comment,
        ),
        updatedAt: Date.now(),
      }));
    },
    [setDocument],
  );

  const removeComment = useCallback(
    (id: string) => {
      setDocument((current) => ({
        ...current,
        comments: (current.comments ?? []).filter((comment) => comment.id !== id),
        updatedAt: Date.now(),
      }));
    },
    [setDocument],
  );

  return {
    groupSelection,
    ungroup,
    toggleGroupCollapse,
    setSelectionCollapsed,
    createComment,
    updateComment,
    removeComment,
  };
}
