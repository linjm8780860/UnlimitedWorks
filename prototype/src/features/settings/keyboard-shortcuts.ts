import { useShortcutStore } from './shortcut-store';

export type ShortcutCategory = 'global' | 'canvas' | 'node';

export type ShortcutDefinition = {
  id: string;
  label: string;
  category: ShortcutCategory;
  keys: string[];
  editable: boolean;
};

export const shortcutDefinitions: ShortcutDefinition[] = [
  { id: 'toggleChatPanel', label: 'AI 对话面板', category: 'global', keys: ['Ctrl', 'Q'], editable: true },
  { id: 'saveCurrentTab', label: '保存工程', category: 'global', keys: ['Ctrl', 'S'], editable: false },
  { id: 'saveAllTabs', label: '保存所有标签', category: 'global', keys: ['Ctrl', 'Shift', 'S'], editable: false },
  { id: 'toggleAssetPanel', label: '资产面板', category: 'canvas', keys: ['Ctrl', 'B'], editable: true },
  { id: 'focusNodes', label: '聚焦节点', category: 'canvas', keys: ['F'], editable: true },
  { id: 'autoArrange', label: '节点自动整理', category: 'canvas', keys: ['Q'], editable: true },
  { id: 'autoArrangeExpand', label: '节点自动整理（展开组）', category: 'canvas', keys: ['Shift', 'Q'], editable: true },
  { id: 'alignMenu', label: '对齐/分布', category: 'canvas', keys: ['Alt', 'A'], editable: true },
  { id: 'scaleMenu', label: '统一尺寸', category: 'canvas', keys: ['Alt', 'S'], editable: true },
  { id: 'separateMode', label: '独立连线', category: 'canvas', keys: ['S'], editable: true },
  { id: 'workflowAssetMenu', label: '工作流资产菜单', category: 'canvas', keys: ['Shift', 'E'], editable: true },
  { id: 'assetSelectMode', label: '资产选择模式', category: 'canvas', keys: ['Tab'], editable: true },
  { id: 'duplicateNodes', label: '复制节点（带连线）', category: 'node', keys: ['Ctrl', 'D'], editable: true },
  { id: 'duplicateNodesNoEdges', label: '复制节点（不带连线）', category: 'node', keys: ['Shift', 'D'], editable: true },
  { id: 'copyNodes', label: '复制', category: 'node', keys: ['Ctrl', 'C'], editable: false },
  { id: 'pasteNodes', label: '粘贴', category: 'node', keys: ['Ctrl', 'V'], editable: false },
  { id: 'cutNodes', label: '剪切', category: 'node', keys: ['Ctrl', 'X'], editable: false },
  { id: 'deleteNodes', label: '删除', category: 'node', keys: ['Delete'], editable: true },
  { id: 'selectDirectlyConnected', label: '选中直接相连节点', category: 'node', keys: ['L'], editable: true },
  { id: 'selectAllConnected', label: '选中所有相连节点', category: 'node', keys: ['Ctrl', 'L'], editable: true },
  { id: 'groupNodes', label: '打组', category: 'node', keys: ['Ctrl', 'G'], editable: true },
  { id: 'collapseStack', label: '折叠/取消折叠叠卡', category: 'node', keys: ['Z'], editable: true },
  { id: 'undo', label: '撤销', category: 'node', keys: ['Ctrl', 'Z'], editable: false },
  { id: 'redo', label: '重做', category: 'node', keys: ['Ctrl', 'Shift', 'Z'], editable: false },
  { id: 'createCommentBox', label: '创建注释框', category: 'node', keys: ['C'], editable: true },
];

export const shortcutCategoryLabels: Record<ShortcutCategory, string> = {
  global: '全局操作',
  canvas: '画布操作',
  node: '节点操作',
};

export function canonicalShortcut(event: KeyboardEvent) {
  const keys: string[] = [];
  if (event.ctrlKey || event.metaKey) keys.push('Ctrl');
  if (event.altKey) keys.push('Alt');
  if (event.shiftKey) keys.push('Shift');
  const key =
    event.key === ' '
      ? 'Space'
      : event.key.length === 1
        ? event.key.toUpperCase()
        : event.key;
  keys.push(key);
  return keys;
}

export function formatShortcut(keys: string[]) {
  return keys
    .map((key) =>
      key === 'ArrowUp'
        ? '↑'
        : key === 'ArrowDown'
          ? '↓'
          : key === 'ArrowLeft'
            ? '←'
            : key === 'ArrowRight'
              ? '→'
              : key,
    )
    .join(' + ');
}

export function matchesShortcut(event: KeyboardEvent, actionId: string) {
  const configured =
    useShortcutStore.getState().overrides[actionId] ??
    shortcutDefinitions.find((item) => item.id === actionId)?.keys ??
    [];
  const current = canonicalShortcut(event);
  return (
    configured.length === current.length &&
    configured.every((key, index) => key === current[index])
  );
}
