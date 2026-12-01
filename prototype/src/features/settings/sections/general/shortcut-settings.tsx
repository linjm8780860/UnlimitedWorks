'use client';

import { RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useShellStore } from '@/features/app-shell/shell-store';
import {
  canonicalShortcut,
  formatShortcut,
  shortcutCategoryLabels,
  shortcutDefinitions,
  type ShortcutCategory,
} from '@/features/settings/keyboard-shortcuts';
import { useShortcutStore } from '@/features/settings/shortcut-store';

const categories: ShortcutCategory[] = ['global', 'canvas', 'node'];

export function ShortcutSettings() {
  const overrides = useShortcutStore((state) => state.overrides);
  const setShortcut = useShortcutStore((state) => state.setShortcut);
  const resetShortcut = useShortcutStore((state) => state.resetShortcut);
  const resetAll = useShortcutStore((state) => state.resetAll);
  const pushToast = useShellStore((state) => state.pushToast);
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    if (!editingId) return;
    const keydown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setEditingId(null);
        return;
      }
      if (['Control', 'Meta', 'Alt', 'Shift'].includes(event.key)) return;
      const keys = canonicalShortcut(event);
      const definition = shortcutDefinitions.find((item) => item.id === editingId);
      if (!definition) return;
      const conflict = shortcutDefinitions.find((item) => {
        if (item.id === editingId) return false;
        const current = overrides[item.id] ?? item.keys;
        return formatShortcut(current) === formatShortcut(keys);
      });
      if (conflict) {
        pushToast(
          `该组合已用于「${conflict.label}」。`,
          'error',
          '快捷键冲突',
        );
        return;
      }
      setShortcut(editingId, keys);
      setEditingId(null);
      pushToast(
        `「${definition.label}」已设为 ${formatShortcut(keys)}。`,
        'success',
      );
    };
    window.addEventListener('keydown', keydown, true);
    return () => window.removeEventListener('keydown', keydown, true);
  }, [editingId, overrides, pushToast, setShortcut]);

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">快捷键设置</h3>
          <p className="mt-1 text-xs leading-5 text-zinc-500">
            点击编辑后直接按下新的组合键；Esc 取消。
          </p>
        </div>
        <button
          type="button"
          className="SettingsAction"
          onClick={() => {
            resetAll();
            pushToast('全部快捷键已恢复默认。', 'success');
          }}
        >
          <RotateCcw size={13} />
          全部恢复默认
        </button>
      </div>
      {categories.map((category) => (
        <div
          key={category}
          className="overflow-hidden rounded-xl border border-zinc-200 dark:border-white/10"
        >
          <div className="border-b border-zinc-200 px-3 py-2.5 text-xs font-semibold dark:border-white/10">
            {shortcutCategoryLabels[category]}
          </div>
          <div className="divide-y divide-zinc-100 dark:divide-white/[.07]">
            {shortcutDefinitions
              .filter((item) => item.category === category)
              .map((item) => {
                const keys = overrides[item.id] ?? item.keys;
                const overridden = Boolean(overrides[item.id]);
                return (
                  <div key={item.id} className="flex h-10 items-center gap-3 px-3">
                    <span className="min-w-0 flex-1 truncate text-xs text-zinc-600 dark:text-zinc-300">
                      {item.label}
                    </span>
                    <kbd
                      className={`rounded-md border px-2 py-1 font-mono text-[10px] ${
                        editingId === item.id
                          ? 'border-violet-500 bg-violet-500/10 text-violet-500'
                          : overridden
                            ? 'border-amber-500/30 bg-amber-500/[.06] text-amber-600 dark:text-amber-400'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-white/10 dark:bg-white/[.05]'
                      }`}
                    >
                      {editingId === item.id
                        ? '请按新组合键…'
                        : formatShortcut(keys)}
                    </kbd>
                    {overridden && (
                      <button
                        type="button"
                        title="恢复该快捷键默认值"
                        onClick={() => resetShortcut(item.id)}
                        className="grid size-6 place-items-center rounded text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <RotateCcw size={10} />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!item.editable}
                      onClick={() => setEditingId(item.id)}
                      className="text-[10px] text-violet-500 hover:text-violet-400 disabled:opacity-30"
                    >
                      {editingId === item.id ? '取消' : '编辑'}
                    </button>
                  </div>
                );
              })}
          </div>
        </div>
      ))}
    </>
  );
}
