'use client';

import {
  Eraser,
  GripHorizontal,
  Layers,
  Layers3,
  LoaderCircle,
  Lock,
  PanelTopOpen,
  Palette,
  Play,
  Plus,
  Replace,
  Sparkles,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  CanvasComment,
  CanvasGroup,
  CanvasNode,
  CanvasStructureColor,
} from '@/lib/types';
import { useCanvasTransientStore } from '../canvas-transient-store';
import {
  commentBounds,
  DEFAULT_COMMENT_COLOR,
  DEFAULT_COMMENT_FONT_COLOR,
  DEFAULT_GROUP_COLOR,
  groupBounds,
  normalizeStructureColor,
  structureColorToRgba,
} from '../canvas-structure-geometry';

const colorPresets: CanvasStructureColor[] = [
  { hex: '#ef4444', a: 0.14 },
  { hex: '#f97316', a: 0.14 },
  { hex: '#eab308', a: 0.14 },
  { hex: '#22c55e', a: 0.14 },
  { hex: '#14b8a6', a: 0.14 },
  { hex: '#06b6d4', a: 0.14 },
  { hex: '#3b82f6', a: 0.14 },
  { hex: '#6366f1', a: 0.14 },
  { hex: '#8b5cf6', a: 0.14 },
  { hex: '#ec4899', a: 0.14 },
  { hex: '#f43f5e', a: 0.14 },
  { hex: '#71717a', a: 0.14 },
];

function FloatingActionBar({
  children,
  attributes,
  className = '',
}: {
  children: React.ReactNode;
  attributes: Record<string, string>;
  className?: string;
}) {
  return (
    <div
      {...attributes}
      data-floating-action-dock="1"
      className={`flex items-center gap-1 rounded-full border border-white/10 bg-black/60 px-1 py-1 backdrop-blur ${className}`}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {children}
    </div>
  );
}

function ActionButton({
  title,
  icon,
  onClick,
  disabled,
  active,
  danger,
}: {
  title: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className={`grid size-7 shrink-0 place-items-center rounded-full border border-transparent transition-colors ${
        disabled
          ? 'cursor-not-allowed bg-white/5 text-white/30'
          : active
            ? 'bg-emerald-500/20 text-emerald-300'
          : danger
            ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
            : 'text-white/80 hover:border-white/[0.18] hover:bg-white/10 hover:text-zinc-200'
      }`}
    >
      {disabled ? <Lock size={12} /> : icon}
    </button>
  );
}

export function CanvasStructureOverlays({
  groups,
  comments,
  nodes,
  zoom,
  projectConnected,
  proUnlocked,
  selectedIds,
  selectedGroupId,
  selectedCommentId,
  highlightedCommentId,
  groupRunningId,
  reversePromptState,
  onSelectGroup,
  onGroupDrag,
  onUpdateGroup,
  onUngroup,
  onRunGroup,
  onReversePromptGroup,
  onGroupNodeAction,
  onSelectComment,
  onCommentDrag,
  onUpdateComment,
  onRemoveComment,
  onCommentNodeAction,
}: {
  groups: CanvasGroup[];
  comments: CanvasComment[];
  nodes: CanvasNode[];
  zoom: number;
  projectConnected: boolean;
  proUnlocked: boolean;
  selectedIds: string[];
  selectedGroupId: string | null;
  selectedCommentId: string | null;
  highlightedCommentId: string | null;
  groupRunningId: string | null;
  reversePromptState: {
    groupId: string;
    completed: number;
    total: number;
  } | null;
  onSelectGroup: (group: CanvasGroup) => void;
  onGroupDrag: (event: React.PointerEvent, group: CanvasGroup) => void;
  onUpdateGroup: (id: string, patch: Partial<CanvasGroup>) => void;
  onUngroup: (id: string) => void;
  onRunGroup: (group: CanvasGroup) => void;
  onReversePromptGroup: (group: CanvasGroup) => void;
  onGroupNodeAction: (
    group: CanvasGroup,
    action: 'replace' | 'add' | 'remove' | 'clear',
  ) => void;
  onSelectComment: (comment: CanvasComment) => void;
  onCommentDrag: (
    event: React.PointerEvent,
    comment: CanvasComment,
  ) => void;
  onUpdateComment: (id: string, patch: Partial<CanvasComment>) => void;
  onRemoveComment: (id: string) => void;
  onCommentNodeAction: (
    comment: CanvasComment,
    action: 'replace' | 'add' | 'remove' | 'clear',
  ) => void;
}) {
  const structureNodeIds = [
    ...new Set([
      ...groups.flatMap((group) => group.nodeIds),
      ...comments.flatMap((comment) => comment.nodeIds ?? []),
    ]),
  ].sort();
  const structureTransientKey = useCanvasTransientStore((state) =>
    structureNodeIds
      .map((nodeId) => {
        const geometry = state.geometryByNodeId[nodeId];
        return geometry
          ? `${nodeId}:${geometry.x ?? ''}:${geometry.y ?? ''}:${
              geometry.width ?? ''
            }:${geometry.height ?? ''}`
          : `${nodeId}:`;
      })
      .join('|'),
  );
  const transientGeometry = structureTransientKey
    ? useCanvasTransientStore.getState().geometryByNodeId
    : undefined;
  const [hoveredGroupId, setHoveredGroupId] = useState<string | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupTitle, setEditingGroupTitle] = useState('');
  const [groupColorEditorId, setGroupColorEditorId] = useState<string | null>(
    null,
  );
  const [hoveredCommentId, setHoveredCommentId] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentTitle, setEditingCommentTitle] = useState('');
  const [commentColorEditorId, setCommentColorEditorId] = useState<string | null>(
    null,
  );
  const showStructureChrome = zoom > 0.35;

  const commitGroupTitle = (group: CanvasGroup) => {
    const title = editingGroupTitle.trim();
    if (title) onUpdateGroup(group.id, { title });
    setEditingGroupId(null);
  };
  const commitCommentTitle = (comment: CanvasComment) => {
    const title = editingCommentTitle.trim();
    if (title) onUpdateComment(comment.id, { title, text: '' });
    setEditingCommentId(null);
  };

  return (
    <>
      {groups.map((group) => {
        const bounds = groupBounds(group, nodes, transientGeometry);
        if (!bounds) return null;
        const selected = selectedGroupId === group.id;
        const hovered = hoveredGroupId === group.id;
        const active = selected || hovered;
        const color = normalizeStructureColor(group.color, DEFAULT_GROUP_COLOR);
        const running = groupRunningId === group.id;
        const reversing = reversePromptState?.groupId === group.id;
        const hasImageInputs = group.nodeIds.some((nodeId) => {
          const node = nodes.find((item) => item.id === nodeId);
          return node?.type === 'image-input' && Boolean(node.assetId);
        });
        const runnable =
          projectConnected &&
          proUnlocked &&
          group.nodeIds.some((nodeId) => {
            const node = nodes.find((item) => item.id === nodeId);
            return Boolean(
              node &&
                [
                  'text',
                  'image-gen',
                  'video-gen',
                  'audio-gen',
                  '3d-gen',
                ].includes(node.type),
            );
          });
        if (group.collapsed) {
          const collapsedBounds = {
            left: bounds.left + bounds.width / 2 - 130,
            top: bounds.top + bounds.height / 2 - 100,
            width: 260,
            height: 200,
          };
          return (
            <section key={group.id}>
              <div
                data-group-id={group.id}
                className="absolute z-[30] flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/60 text-white/90 shadow-2xl backdrop-blur"
                style={{
                  left: collapsedBounds.left,
                  top: collapsedBounds.top,
                  width: collapsedBounds.width,
                  height: collapsedBounds.height,
                  outline: selected
                    ? `1px solid ${structureColorToRgba(
                        group.color,
                        DEFAULT_GROUP_COLOR,
                        0.55,
                      )}`
                    : undefined,
                }}
                onPointerEnter={() => setHoveredGroupId(group.id)}
                onPointerLeave={() => setHoveredGroupId(null)}
                onClick={() => onSelectGroup(group)}
                onDoubleClick={() => onUpdateGroup(group.id, { collapsed: false })}
              >
                <Layers3 size={28} className="text-white/35" />
                <button
                  type="button"
                  onClick={() => onSelectGroup(group)}
                  className="max-w-[180px] truncate text-xs font-bold tracking-wide"
                >
                  {group.title}
                </button>
                <span className="text-[10px] text-zinc-500">
                  {group.nodeIds.length} 个节点
                </span>
              </div>
              {showStructureChrome && (
                <div
                  className={`absolute z-[270] transition-opacity ${
                    hovered
                      ? 'pointer-events-auto opacity-100'
                      : 'pointer-events-none opacity-0'
                  }`}
                  style={{
                    left:
                      collapsedBounds.left + collapsedBounds.width / 2,
                    top: collapsedBounds.top,
                    transform: 'translate(-50%, -100%) translateY(-8px)',
                  }}
                  onPointerEnter={() => setHoveredGroupId(group.id)}
                  onPointerLeave={() => setHoveredGroupId(null)}
                >
                  <FloatingActionBar attributes={{ 'data-group-toolbar': '1' }}>
                    <ActionButton
                      title={running ? '停止运行' : '整组运行'}
                      icon={
                        running ? (
                          <X size={12} />
                        ) : (
                          <Play size={12} fill="currentColor" />
                        )
                      }
                      active={running}
                      disabled={!running && !runnable}
                      onClick={() => onRunGroup(group)}
                    />
                    <ActionButton
                      title={
                        reversing
                          ? `反推中 ${reversePromptState?.completed ?? 0}/${reversePromptState?.total ?? 0}`
                          : '批量反推提示词'
                      }
                      icon={
                        reversing ? (
                          <LoaderCircle
                            size={12}
                            className="animate-spin"
                          />
                        ) : (
                          <Sparkles size={12} />
                        )
                      }
                      active={reversing}
                      disabled={reversing || !hasImageInputs}
                      onClick={() => onReversePromptGroup(group)}
                    />
                    <ActionButton
                      title="解组"
                      icon={<Unlink size={12} />}
                      onClick={() => onUngroup(group.id)}
                    />
                    <ActionButton
                      title="取消折叠"
                      icon={<PanelTopOpen size={12} />}
                      onClick={() =>
                        onUpdateGroup(group.id, { collapsed: false })
                      }
                    />
                  </FloatingActionBar>
                </div>
              )}
            </section>
          );
        }
        return (
          <section key={group.id}>
            <div
              data-group-id={group.id}
              className="absolute z-[4] rounded-2xl transition-shadow"
              style={{
                left: bounds.left,
                top: bounds.top,
                width: bounds.width,
                height: bounds.height,
                background: structureColorToRgba(
                  group.color,
                  DEFAULT_GROUP_COLOR,
                ),
                outline: selected
                  ? `1px solid ${structureColorToRgba(
                      group.color,
                      DEFAULT_GROUP_COLOR,
                      0.55,
                    )}`
                  : undefined,
                outlineOffset: 0,
                pointerEvents: 'none',
              }}
            />

            {showStructureChrome && (
              <div
                data-group-toolbar="1"
                className={`absolute z-[260] flex items-center gap-1.5 text-white/90 transition-opacity ${
                  active ? 'opacity-100' : 'opacity-0'
                }`}
                style={{
                  left: bounds.left,
                  top: bounds.top,
                  transform: 'translateY(-100%) translateY(-8px)',
                }}
                onPointerEnter={() => setHoveredGroupId(group.id)}
                onPointerLeave={() => setHoveredGroupId(null)}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  onSelectGroup(group);
                }}
              >
                <button
                  type="button"
                  data-group-drag-handle="1"
                  className="cursor-grab"
                  onPointerDown={(event) => onGroupDrag(event, group)}
                  onClick={(event) => event.stopPropagation()}
                  title="拖动节点组"
                >
                  <Layers size={12} style={{ color: color.hex }} />
                </button>
                {editingGroupId === group.id ? (
                  <input
                    autoFocus
                    value={editingGroupTitle}
                    onChange={(event) =>
                      setEditingGroupTitle(event.target.value)
                    }
                    onBlur={() => commitGroupTitle(group)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        commitGroupTitle(group);
                      } else if (event.key === 'Escape') {
                        event.preventDefault();
                        setEditingGroupId(null);
                      }
                    }}
                    onPointerDown={(event) => event.stopPropagation()}
                    className="w-24 bg-transparent text-[11px] font-bold tracking-wide text-white/90 outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setEditingGroupId(group.id);
                      setEditingGroupTitle(group.title);
                    }}
                    className="max-w-[120px] cursor-text truncate text-[11px] font-bold tracking-wide"
                  >
                    {group.title}
                  </button>
                )}
              </div>
            )}

            {showStructureChrome && (
              <div
                className={`absolute z-[270] transition-opacity ${
                  hovered
                    ? 'pointer-events-auto opacity-100'
                    : 'pointer-events-none opacity-0'
                }`}
                style={{
                  left: bounds.left + bounds.width / 2,
                  top: bounds.top,
                  transform: 'translate(-50%, -100%) translateY(-8px)',
                }}
                onPointerEnter={() => setHoveredGroupId(group.id)}
                onPointerLeave={() => setHoveredGroupId(null)}
              >
                <FloatingActionBar attributes={{ 'data-group-toolbar': '1' }}>
                  <ActionButton
                    title={running ? '停止运行' : '整组运行'}
                    icon={
                      running ? (
                        <X size={12} />
                      ) : (
                        <Play size={12} fill="currentColor" />
                      )
                    }
                    active={running}
                    disabled={!running && !runnable}
                    onClick={() => onRunGroup(group)}
                  />
                  <ActionButton
                    title="解组"
                    icon={<Unlink size={12} />}
                    onClick={() => onUngroup(group.id)}
                  />
                  <ActionButton
                    title={
                      reversing
                        ? `反推中 ${reversePromptState?.completed ?? 0}/${reversePromptState?.total ?? 0}`
                        : '批量反推提示词'
                    }
                    icon={
                      reversing ? (
                        <LoaderCircle
                          size={12}
                          className="animate-spin"
                        />
                      ) : (
                        <Sparkles size={12} />
                      )
                    }
                    active={reversing}
                    disabled={reversing || !hasImageInputs}
                    onClick={() => onReversePromptGroup(group)}
                  />
                </FloatingActionBar>
              </div>
            )}

            {showStructureChrome && (
              <div
                className={`absolute z-[270] transition-opacity ${
                  active
                    ? 'pointer-events-auto opacity-100'
                    : 'pointer-events-none opacity-0'
                }`}
                style={{
                  left: bounds.left,
                  top: bounds.top + bounds.height + 4,
                }}
                onPointerEnter={() => setHoveredGroupId(group.id)}
                onPointerLeave={() => setHoveredGroupId(null)}
              >
                <FloatingActionBar
                  attributes={{ 'data-group-toolbar': '1' }}
                  className="relative"
                >
                  <ActionButton
                    title="R 替换节点"
                    icon={<Replace size={12} />}
                    disabled={selectedIds.length === 0}
                    onClick={() => onGroupNodeAction(group, 'replace')}
                  />
                  <ActionButton
                    title="+ 添加节点"
                    icon={<Plus size={12} />}
                    disabled={selectedIds.length === 0}
                    onClick={() => onGroupNodeAction(group, 'add')}
                  />
                  <ActionButton
                    title="X 移除节点"
                    icon={<X size={12} />}
                    disabled={selectedIds.length === 0}
                    onClick={() => onGroupNodeAction(group, 'remove')}
                  />
                  <ActionButton
                    title="C 清空节点"
                    icon={<Eraser size={12} />}
                    onClick={() => onGroupNodeAction(group, 'clear')}
                  />
                  <ActionButton
                    title="样式"
                    icon={<Palette size={12} />}
                    onClick={() =>
                      setGroupColorEditorId((current) =>
                        current === group.id ? null : group.id,
                      )
                    }
                  />
                  <ActionButton
                    title="删除节点组"
                    icon={<Trash2 size={12} />}
                    danger
                    onClick={() => onUngroup(group.id)}
                  />
                  {groupColorEditorId === group.id && (
                    <div
                      data-color-editor="1"
                      className="absolute left-0 top-full mt-2 w-[280px] rounded-xl border border-white/10 bg-zinc-900/95 p-3 shadow-xl backdrop-blur"
                    >
                      <div className="mb-2 text-[10px] text-white/50">背景</div>
                      <div className="grid grid-cols-8 gap-1.5">
                        {colorPresets.map((preset) => (
                          <button
                            key={preset.hex}
                            type="button"
                            title={preset.hex}
                            onClick={() =>
                              onUpdateGroup(group.id, { color: preset })
                            }
                            className="size-6 rounded border border-white/10 hover:scale-110"
                            style={{
                              background: structureColorToRgba(preset, preset),
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </FloatingActionBar>
              </div>
            )}

            {showStructureChrome && (
              <div
                data-group-drag-handle="1"
                className={`absolute z-[255] flex h-[22px] cursor-grab items-center justify-center rounded-t-2xl transition-opacity ${
                  active
                    ? 'pointer-events-auto opacity-100'
                    : 'pointer-events-none opacity-0'
                }`}
                style={{
                  left: bounds.left,
                  top: bounds.top,
                  width: bounds.width,
                }}
                onPointerEnter={() => setHoveredGroupId(group.id)}
                onPointerLeave={() => setHoveredGroupId(null)}
                onPointerDown={(event) => onGroupDrag(event, group)}
              >
                <GripHorizontal size={14} className="text-white/25" />
              </div>
            )}
          </section>
        );
      })}

      {comments.map((comment) => {
        const bounds = commentBounds(comment, nodes, transientGeometry);
        const selected = highlightedCommentId === comment.id;
        const activeSelected = selectedCommentId === comment.id;
        const hovered = hoveredCommentId === comment.id;
        const active = activeSelected || hovered;
        const title = comment.title || comment.text || '注释';
        const color = normalizeStructureColor(
          comment.color,
          DEFAULT_COMMENT_COLOR,
        );
        const titleColor = structureColorToRgba(
          comment.color,
          DEFAULT_COMMENT_COLOR,
          Math.min(1, color.a + 0.15),
        );
        const fontColor = structureColorToRgba(
          comment.fontColor,
          DEFAULT_COMMENT_FONT_COLOR,
        );
        return (
          <section key={comment.id}>
            <div
              data-comment-box-id={comment.id}
              className="absolute z-[1] overflow-visible"
              style={{
                left: bounds.left,
                top: bounds.top,
                width: bounds.width,
                height: bounds.height,
                pointerEvents: 'none',
              }}
              onPointerEnter={() => setHoveredCommentId(comment.id)}
              onPointerLeave={() => setHoveredCommentId(null)}
            >
              <div
                className="absolute inset-0 rounded-2xl"
                style={{
                  background: structureColorToRgba(
                    comment.color,
                    DEFAULT_COMMENT_COLOR,
                  ),
                  outline: selected
                    ? `2px solid ${structureColorToRgba(
                        comment.color,
                        DEFAULT_COMMENT_COLOR,
                        0.6,
                      )}`
                    : `1px solid ${structureColorToRgba(
                        comment.color,
                        DEFAULT_COMMENT_COLOR,
                        0.2,
                      )}`,
                }}
              />
              <div
                className="absolute left-0 right-0 flex select-none items-end rounded-t-2xl px-3 py-1.5"
                data-cbox-titlebar-id={comment.id}
                style={{
                  top: 0,
                  minHeight: 36,
                  background: titleColor,
                  pointerEvents: 'auto',
                  cursor: editingCommentId === comment.id ? 'text' : 'grab',
                }}
                onPointerDown={(event) => {
                  onSelectComment(comment);
                  if (editingCommentId !== comment.id) {
                    onCommentDrag(event, comment);
                  }
                }}
                onDoubleClick={(event) => {
                  event.stopPropagation();
                  setEditingCommentId(comment.id);
                  setEditingCommentTitle(title);
                }}
              >
                {editingCommentId === comment.id ? (
                  <textarea
                    autoFocus
                    rows={1}
                    value={editingCommentTitle}
                    onChange={(event) =>
                      setEditingCommentTitle(event.target.value)
                    }
                    onBlur={() => commitCommentTitle(comment)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault();
                        commitCommentTitle(comment);
                      } else if (event.key === 'Escape') {
                        event.preventDefault();
                        setEditingCommentId(null);
                      }
                      event.stopPropagation();
                    }}
                    onPointerDown={(event) => event.stopPropagation()}
                    className="min-h-6 w-full resize-none overflow-hidden border-none bg-transparent text-sm leading-[1.4] outline-none"
                    style={{ color: fontColor }}
                  />
                ) : (
                  <span
                    className="whitespace-pre-wrap break-words"
                    style={{
                      color: fontColor,
                      fontSize: comment.fontSize ?? 14,
                      lineHeight: 1.4,
                    }}
                  >
                    {title}
                  </span>
                )}
              </div>
            </div>

            {showStructureChrome && (
              <div
                className={`absolute z-[270] transition-opacity ${
                  active
                    ? 'pointer-events-auto opacity-100'
                    : 'pointer-events-none opacity-0'
                }`}
                style={{
                  left: bounds.left,
                  top: bounds.top + bounds.height + 4,
                }}
                onPointerEnter={() => setHoveredCommentId(comment.id)}
                onPointerLeave={() => setHoveredCommentId(null)}
              >
                <FloatingActionBar
                  attributes={{ 'data-cbox-toolbar': '1' }}
                  className="relative w-[166px]"
                >
                  <ActionButton
                    title="R 替换节点"
                    icon={<Replace size={12} />}
                    disabled={selectedIds.length === 0}
                    onClick={() => onCommentNodeAction(comment, 'replace')}
                  />
                  <ActionButton
                    title="+ 添加节点"
                    icon={<Plus size={12} />}
                    disabled={selectedIds.length === 0}
                    onClick={() => onCommentNodeAction(comment, 'add')}
                  />
                  <ActionButton
                    title="X 移除节点"
                    icon={<X size={12} />}
                    disabled={selectedIds.length === 0}
                    onClick={() => onCommentNodeAction(comment, 'remove')}
                  />
                  <ActionButton
                    title="C 清空节点"
                    icon={<Eraser size={12} />}
                    onClick={() => onCommentNodeAction(comment, 'clear')}
                  />
                  <ActionButton
                    title="样式"
                    icon={<Palette size={12} />}
                    onClick={() =>
                      setCommentColorEditorId((current) =>
                        current === comment.id ? null : comment.id,
                      )
                    }
                  />
                  <ActionButton
                    title="删除注释框"
                    icon={<Trash2 size={12} />}
                    danger
                    onClick={() => onRemoveComment(comment.id)}
                  />
                  {commentColorEditorId === comment.id && (
                    <div
                      data-color-editor="1"
                      className="absolute left-0 top-full mt-2 w-[280px] rounded-xl border border-white/10 bg-zinc-900/95 p-3 shadow-xl backdrop-blur"
                    >
                      <div className="mb-2 text-[10px] text-white/50">背景</div>
                      <div className="grid grid-cols-8 gap-1.5">
                        {colorPresets.map((preset) => (
                          <button
                            key={preset.hex}
                            type="button"
                            title={preset.hex}
                            onClick={() =>
                              onUpdateComment(comment.id, {
                                color: {
                                  ...preset,
                                  a: 0.08,
                                },
                              })
                            }
                            className="size-6 rounded border border-white/10 hover:scale-110"
                            style={{
                              background: structureColorToRgba(
                                { ...preset, a: 0.08 },
                                DEFAULT_COMMENT_COLOR,
                              ),
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </FloatingActionBar>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
