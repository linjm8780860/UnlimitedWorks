'use client';

import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  LayoutGrid,
  RotateCcw,
} from 'lucide-react';
import { useState } from 'react';
import {
  Segmented,
  SettingsRow,
  SettingsToggle,
  SliderSetting,
} from '@/features/settings/components/settings-controls';
import { useSettingsStore } from '@/features/settings/settings-store';
import { getCanvasNodeActions } from '@/features/canvas/canvas-node-actions';
import { nodeTypeCatalog } from '@/features/canvas/domain/canvas-document';
import type { AppSettings, CanvasNodeType } from '@/lib/types';

export function CanvasSettings() {
  const settings = useSettingsStore();
  const updateSettings = settings.updateSettings;
  const [dockEditorOpen, setDockEditorOpen] = useState(false);
  const [selectedType, setSelectedType] =
    useState<CanvasNodeType>('image-input');
  const actions = getCanvasNodeActions(selectedType);
  const currentPreference = settings.dockButtonPreferences[selectedType];
  const currentOrder = [
    ...(currentPreference?.order ?? []).filter((id) =>
      actions.some((action) => action.id === id),
    ),
    ...actions
      .map((action) => action.id)
      .filter(
        (id) => !(currentPreference?.order ?? []).includes(id),
      ),
  ];
  const hidden = new Set(currentPreference?.hidden ?? []);
  const orderedActions = currentOrder
    .map((id) => actions.find((action) => action.id === id))
    .filter((action): action is (typeof actions)[number] => Boolean(action));
  const updatePreference = (
    order: string[],
    nextHidden: string[] = [...hidden],
  ) => {
    updateSettings({
      dockButtonPreferences: {
        ...settings.dockButtonPreferences,
        [selectedType]: {
          order,
          hidden: nextHidden,
        },
      },
    });
  };
  return (
    <>
      <SettingsRow
        title="连线样式"
        description="节点之间连线的绘制方式"
        control={
          <Segmented
            value={settings.connectionStyle}
            options={[
              ['bezier', '贝塞尔'],
              ['straight', '直线'],
              ['orthogonal', '直角'],
            ]}
            onChange={(connectionStyle) =>
              updateSettings({
                connectionStyle:
                  connectionStyle as AppSettings['connectionStyle'],
              })
            }
          />
        }
      />
      <SettingsToggle
        title="显示小地图"
        description="在画布左下角显示缩略导航地图"
        checked={settings.showMiniMap}
        onChange={(showMiniMap) => updateSettings({ showMiniMap })}
      />
      <SettingsToggle
        title="命名路由幽灵连线"
        description="选中引用节点时，显示虚线指向对应的声明节点"
        checked={settings.namedRouteGhosts}
        onChange={(namedRouteGhosts) => updateSettings({ namedRouteGhosts })}
      />
      <SettingsToggle
        title="视频分析后自动聚焦到新节点"
        description="分镜分析完成后自动将画布视口平移到新生成的节点区域"
        checked={settings.autoFocusVideoAnalysis}
        onChange={(autoFocusVideoAnalysis) =>
          updateSettings({ autoFocusVideoAnalysis })
        }
      />
      <SettingsToggle
        title="Space+左键拖拽画布"
        description="按住空格键时，鼠标左键拖拽可平移画布（类似 Photoshop）"
        checked={settings.spacePan}
        onChange={(spacePan) => updateSettings({ spacePan })}
      />
      <SettingsToggle
        title="ALT 拖拽复制继承容器"
        description="复制节点时继承原节点所在的节点组和注释框；关闭后，复制节点不加入这些容器"
        checked={settings.duplicateInheritsContainer}
        onChange={(duplicateInheritsContainer) =>
          updateSettings({ duplicateInheritsContainer })
        }
      />
      <SettingsToggle
        title="灵动岛随画布缩放"
        description="开启后，普通节点与多选灵动岛在 100% 以下随画布缩放；关闭后始终保持固定屏幕尺寸"
        checked={settings.islandScales}
        onChange={(islandScales) => updateSettings({ islandScales })}
      />
      <SettingsRow
        title="灵动岛显示方式"
        description="选择靠近节点时显示，或仅在节点被选中时显示"
        control={
          <Segmented
            value={settings.islandVisibility}
            options={[
              ['hover', 'Hover 靠近显示'],
              ['selected', '选中节点显示'],
            ]}
            onChange={(islandVisibility) =>
              updateSettings({
                islandVisibility:
                  islandVisibility as AppSettings['islandVisibility'],
              })
            }
          />
        }
      />
      <SettingsRow
        title="画布鼠标滚轮"
        description="鼠标指向画布空白处时滚轮的行为；触控板可按住 Ctrl/⌘ 临时缩放。"
        control={
          <Segmented
            value={settings.wheelMode}
            options={[
              ['zoom', '缩放画布'],
              ['none', '不产生影响'],
              ['pan', '平移画面'],
            ]}
            onChange={(wheelMode) =>
              updateSettings({ wheelMode: wheelMode as AppSettings['wheelMode'] })
            }
          />
        }
      />
      <SliderSetting
        title="缩放灵敏度"
        description="越小越柔和，适合 Mac 触控板；也作用于 Ctrl/⌘ 临时缩放"
        value={settings.zoomSensitivity}
        min={0.1}
        max={2}
        step={0.1}
        displayValue={`${settings.zoomSensitivity.toFixed(1)}x`}
        suffix=""
        onChange={(zoomSensitivity) => updateSettings({ zoomSensitivity })}
      />
      <SliderSetting
        title="聚焦冗余"
        description="100% 为当前铺满；数值越小，聚焦后四周留白越多。会作用于选中节点的 F 聚焦和自动 fit 聚焦；未选中时的 F 全局聚焦固定为 100%"
        value={settings.focusPadding}
        min={0.25}
        max={1}
        step={0.05}
        displayValue={`${Math.round(settings.focusPadding * 100)}%`}
        suffix=""
        onChange={(focusPadding) => updateSettings({ focusPadding })}
      />
      <div className="py-3">
        <div className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
          默认创建节点大小
        </div>
        <div className="mb-3 mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          创建普通节点时使用的默认宽高。影视板、场次卡、故事板等专用尺寸节点不受影响
        </div>
        <Segmented
          value={settings.defaultNodeSizeMode}
          options={[
            ['default', '默认'],
            ['custom', '自定义'],
          ]}
          onChange={(mode) =>
            updateSettings({
              defaultNodeSizeMode:
                mode === 'custom' ? 'custom' : 'default',
              ...(mode === 'default'
                ? { defaultNodeWidth: 420, defaultNodeHeight: 280 }
                : {}),
            })
          }
        />
        {settings.defaultNodeSizeMode === 'custom' && (
          <div className="mt-4">
            <div className="flex items-center gap-3">
              <input
                type="range"
                aria-label="默认节点宽度"
                min={225}
                max={840}
                step={5}
                value={settings.defaultNodeWidth}
                onChange={(event) => {
                  const width = Number(event.target.value);
                  updateSettings({
                    defaultNodeWidth: width,
                    defaultNodeHeight:
                      Math.round(width / 1.5 / 5) * 5,
                  });
                }}
                className="h-2 flex-1 cursor-pointer appearance-none rounded-lg bg-zinc-300 accent-violet-500 dark:bg-zinc-700"
              />
              <span className="w-24 text-center font-mono text-sm text-zinc-700 dark:text-zinc-300">
                {settings.defaultNodeWidth}x{settings.defaultNodeHeight}
              </span>
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-zinc-400 dark:text-zinc-600">
              <span>225x150</span>
              <span>420x280</span>
              <span>840x560</span>
            </div>
          </div>
        )}
      </div>
      <SliderSetting
        title="灵动岛显示按钮数"
        description="节点上方灵动岛一次显示的最大按钮数量，超出部分可滚动查看"
        value={settings.islandButtonCount}
        min={5}
        max={15}
        step={1}
        suffix=""
        onChange={(islandButtonCount) => updateSettings({ islandButtonCount })}
      />
      <SettingsToggle
        title="灵动岛按钮模式持久化"
        description="新建节点时沿用上次启用的 RH、即梦 CLI 等灵动岛按钮模式"
        checked={settings.persistIslandModes}
        onChange={(persistIslandModes) => updateSettings({ persistIslandModes })}
      />
      <button
        type="button"
        onClick={() => setDockEditorOpen((current) => !current)}
        className="SettingsAction"
      >
        <LayoutGrid size={14} />
        {dockEditorOpen ? '收起灵动岛设置' : '自定义灵动岛按钮'}
      </button>
      {dockEditorOpen && (
        <section className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="选择节点类型"
              value={selectedType}
              onChange={(event) =>
                setSelectedType(event.target.value as CanvasNodeType)
              }
              className="h-8 min-w-[160px] rounded-lg border border-zinc-200 bg-transparent px-2 text-xs dark:border-white/10"
            >
              {nodeTypeCatalog
                .filter((item) => getCanvasNodeActions(item.type).length > 0)
                .map((item) => (
                  <option key={item.type} value={item.type}>
                    {item.label}
                  </option>
                ))}
            </select>
            <span className="text-[10px] text-zinc-500">
              顺序与隐藏项会应用到这类节点的工具栏
            </span>
            <div className="ml-auto flex gap-1">
              <button
                type="button"
                onClick={() => updatePreference(currentOrder, [])}
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[10px] text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <Eye size={12} />
                全部显示
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = { ...settings.dockButtonPreferences };
                  delete next[selectedType];
                  updateSettings({ dockButtonPreferences: next });
                }}
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[10px] text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <RotateCcw size={12} />
                恢复默认
              </button>
            </div>
          </div>
          <div className="mt-3 divide-y divide-zinc-100 rounded-lg border border-zinc-200 dark:divide-white/[.06] dark:border-white/10">
            {orderedActions.map((action, index) => {
              const ActionIcon = action.icon;
              const isHidden = hidden.has(action.id);
              return (
                <div
                  key={action.id}
                  className={`flex items-center gap-2 px-2.5 py-2 ${
                    isHidden ? 'opacity-45' : ''
                  }`}
                >
                  <span className="grid size-7 place-items-center rounded-md bg-black/[.04] text-zinc-500 dark:bg-white/[.06]">
                    {action.iconImage ? (
                      <img
                        src={action.iconImage.src}
                        alt={action.iconImage.alt ?? ''}
                        width={action.iconImage.width}
                        height={action.iconImage.height}
                        draggable={false}
                        className={action.iconImage.className}
                      />
                    ) : ActionIcon ? (
                      <ActionIcon size={action.iconSize ?? 13} />
                    ) : null}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs">{action.label}</div>
                    <div className="font-mono text-[9px] text-zinc-400">
                      {action.id}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={index === 0}
                    aria-label={`上移 ${action.label}`}
                    onClick={() => {
                      const next = [...currentOrder];
                      [next[index - 1], next[index]] = [
                        next[index],
                        next[index - 1],
                      ];
                      updatePreference(next);
                    }}
                    className="grid size-7 place-items-center rounded-md text-zinc-500 hover:bg-black/5 disabled:opacity-25 dark:hover:bg-white/10"
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    disabled={index === orderedActions.length - 1}
                    aria-label={`下移 ${action.label}`}
                    onClick={() => {
                      const next = [...currentOrder];
                      [next[index], next[index + 1]] = [
                        next[index + 1],
                        next[index],
                      ];
                      updatePreference(next);
                    }}
                    className="grid size-7 place-items-center rounded-md text-zinc-500 hover:bg-black/5 disabled:opacity-25 dark:hover:bg-white/10"
                  >
                    <ArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    aria-label={`${isHidden ? '显示' : '隐藏'} ${action.label}`}
                    onClick={() => {
                      const next = new Set(hidden);
                      if (isHidden) next.delete(action.id);
                      else next.add(action.id);
                      updatePreference(currentOrder, [...next]);
                    }}
                    className="grid size-7 place-items-center rounded-md text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    {isHidden ? <EyeOff size={12} /> : <Eye size={12} />}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => updateSettings({ dockButtonPreferences: {} })}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <RotateCcw size={11} />
              重置全部节点类型
            </button>
          </div>
        </section>
      )}
    </>
  );
}
