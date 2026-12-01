'use client';

import { useEffect } from 'react';
import type { CanvasDocument } from '@/lib/types';
import { matchesShortcut } from '@/features/settings/keyboard-shortcuts';

type CanvasKeyboardOptions = {
  document: CanvasDocument;
  selectedIds: string[];
  setSelectedIds: (ids: string[]) => void;
  deleteSelection: (ids?: string[]) => void;
  copySelection: () => void;
  pasteSelection: () => void;
  cutSelection: () => void;
  duplicateSelected: (includeConnections?: boolean) => void;
  alignSelection: (axis: 'left') => void;
  openAlignMenu: () => void;
  openScaleMenu: () => void;
  normalizeSelectedSize: () => void;
  focusSelection: () => void;
  autoArrangeSelection: () => void;
  selectConnected: (all: boolean) => void;
  groupSelection: () => void;
  toggleGroupCollapse: () => void;
  createComment: () => void;
  toggleSplitConnectMode: () => void;
  openWorkflowAssetMenu: () => void;
  openAssetSelectMode: () => void;
  toggleChatPanel: () => void;
  toggleAssetPanel: () => void;
  undoDocument: () => void;
  redoDocument: () => void;
  onHelp: () => void;
};

function isEditableTarget(target: EventTarget | null) {
  const element = target as HTMLElement | null;
  return (
    element?.tagName === 'INPUT' ||
    element?.tagName === 'TEXTAREA' ||
    element?.isContentEditable === true
  );
}

export function useCanvasKeyboard({
  document,
  selectedIds,
  setSelectedIds,
  deleteSelection,
  copySelection,
  pasteSelection,
  cutSelection,
  duplicateSelected,
  alignSelection,
  openAlignMenu,
  openScaleMenu,
  normalizeSelectedSize,
  focusSelection,
  autoArrangeSelection,
  selectConnected,
  groupSelection,
  toggleGroupCollapse,
  createComment,
  toggleSplitConnectMode,
  openWorkflowAssetMenu,
  openAssetSelectMode,
  toggleChatPanel,
  toggleAssetPanel,
  undoDocument,
  redoDocument,
  onHelp,
}: CanvasKeyboardOptions) {
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return;
      const cmd = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (
        matchesShortcut(event, 'deleteNodes') ||
        event.key === 'Backspace' ||
        (!cmd && key === 'x')
      ) {
        event.preventDefault();
        deleteSelection(selectedIds);
        return;
      }
      if (cmd && key === 'a') {
        event.preventDefault();
        setSelectedIds(document.nodes.map((node) => node.id));
      }
      if (matchesShortcut(event, 'copyNodes')) {
        event.preventDefault();
        copySelection();
      }
      if (matchesShortcut(event, 'pasteNodes')) {
        event.preventDefault();
        pasteSelection();
      }
      if (matchesShortcut(event, 'cutNodes')) {
        event.preventDefault();
        cutSelection();
      }
      if (
        matchesShortcut(event, 'duplicateNodes') ||
        matchesShortcut(event, 'duplicateNodesNoEdges')
      ) {
        event.preventDefault();
        duplicateSelected(matchesShortcut(event, 'duplicateNodes'));
      }
      if (matchesShortcut(event, 'undo') || matchesShortcut(event, 'redo')) {
        event.preventDefault();
        if (matchesShortcut(event, 'redo')) redoDocument();
        else undoDocument();
      }
      if (matchesShortcut(event, 'alignMenu')) {
        event.preventDefault();
        openAlignMenu();
      }
      if (matchesShortcut(event, 'scaleMenu')) {
        event.preventDefault();
        openScaleMenu();
      }
      if (matchesShortcut(event, 'focusNodes')) {
        event.preventDefault();
        focusSelection();
      }
      if (matchesShortcut(event, 'autoArrange')) {
        event.preventDefault();
        autoArrangeSelection();
      }
      if (matchesShortcut(event, 'autoArrangeExpand')) {
        event.preventDefault();
        autoArrangeSelection();
      }
      if (matchesShortcut(event, 'selectDirectlyConnected')) {
        event.preventDefault();
        selectConnected(false);
      }
      if (matchesShortcut(event, 'selectAllConnected')) {
        event.preventDefault();
        selectConnected(true);
      }
      if (matchesShortcut(event, 'groupNodes')) {
        event.preventDefault();
        groupSelection();
      }
      if (matchesShortcut(event, 'collapseStack')) {
        event.preventDefault();
        toggleGroupCollapse();
      }
      if (matchesShortcut(event, 'createCommentBox')) {
        event.preventDefault();
        createComment();
      }
      if (matchesShortcut(event, 'separateMode')) {
        event.preventDefault();
        toggleSplitConnectMode();
      }
      if (matchesShortcut(event, 'workflowAssetMenu')) {
        event.preventDefault();
        openWorkflowAssetMenu();
      }
      if (matchesShortcut(event, 'assetSelectMode')) {
        event.preventDefault();
        openAssetSelectMode();
      }
      if (matchesShortcut(event, 'toggleChatPanel')) {
        event.preventDefault();
        toggleChatPanel();
      }
      if (matchesShortcut(event, 'toggleAssetPanel')) {
        event.preventDefault();
        toggleAssetPanel();
      }
      if (event.key === '?') onHelp();
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [
    alignSelection,
    autoArrangeSelection,
    copySelection,
    createComment,
    cutSelection,
    deleteSelection,
    document.nodes,
    duplicateSelected,
    focusSelection,
    groupSelection,
    normalizeSelectedSize,
    openAlignMenu,
    openScaleMenu,
    onHelp,
    openAssetSelectMode,
    openWorkflowAssetMenu,
    pasteSelection,
    redoDocument,
    selectConnected,
    selectedIds,
    setSelectedIds,
    toggleSplitConnectMode,
    toggleGroupCollapse,
    toggleAssetPanel,
    toggleChatPanel,
    undoDocument,
  ]);
}
