'use client';

import {
  ChevronDown,
  LoaderCircle,
  Settings2,
  Split,
  WandSparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { modelCatalog } from '@/lib/catalog';
import type { AssetItem, CanvasNode } from '@/lib/types';
import {
  isTripoP2Model,
  isTripoSplatModel,
  normalizeTripoSettings,
  type TripoGenerationSettings,
  type TripoPostProcessOperation,
} from '@/lib/tripo-generation';
import { useShellStore } from '@/features/app-shell/shell-store';
import { executeTripoNodePostProcess } from '../canvas-node-executors';
import { useGenerationTaskStore } from '../generation-task-store';

const numberFieldClassName =
  'w-full rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-[10px] outline-none focus:border-cyan-500/60 dark:border-white/10 dark:bg-black/10';
const textAreaClassName =
  'w-full resize-none rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-[10px] outline-none focus:border-cyan-500/60 dark:border-white/10 dark:bg-black/10';

function TripoNumberField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value?: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number | undefined) => void;
}) {
  return (
    <label className="space-y-1 text-[10px]">
      <span className="opacity-70">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value ?? ''}
        onChange={(event) =>
          onChange(
            event.target.value === ''
              ? undefined
              : Number(event.target.value),
          )
        }
        className={numberFieldClassName}
      />
    </label>
  );
}

function TripoSelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <label className="space-y-1 text-[10px]">
      <span className="opacity-70">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={numberFieldClassName}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function TripoToggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      className={`flex items-center justify-between gap-3 text-[11px] ${
        disabled ? 'opacity-40' : ''
      }`}
    >
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="accent-cyan-500"
      />
    </label>
  );
}

export function CanvasTripoSettings({
  node,
  inputAssets,
  onUpdate,
  onAddAsset,
}: {
  node: CanvasNode;
  inputAssets: AssetItem[];
  onUpdate: (patch: Partial<CanvasNode>) => void;
  onAddAsset: (asset: AssetItem) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [processing, setProcessing] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const pushToast = useShellStore((state) => state.pushToast);
  const model = modelCatalog.find(
    (item) => item.type === '3D' && item.displayName === node.model,
  );
  const modelName = model?.modelName ?? node.model;
  const settings = normalizeTripoSettings(node.tripo?.settings);
  const isSplat = isTripoSplatModel(`${model?.provider ?? ''} ${modelName}`);
  const isP2 = isTripoP2Model(modelName);
  const canPostProcess = Boolean(node.tripo?.sourceTaskId);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  const updateSettings = (patch: Partial<TripoGenerationSettings>) => {
    const next = { ...settings, ...patch };
    if (patch.generateParts === true) {
      next.texture = false;
      next.pbr = false;
    }
    onUpdate({
      tripo: {
        ...node.tripo,
        settings: normalizeTripoSettings(next),
      },
    });
  };

  const runPostProcess = async (operation: TripoPostProcessOperation) => {
    if (!canPostProcess || processing) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const previousStatus = node.status;
    const taskId = useGenerationTaskStore.getState().startTask({
      nodeId: node.id,
      nodeType: node.type,
      kind: '3d',
      title: node.title,
      model: node.model,
      prompt: `Tripo ${operation}`,
    });
    setProcessing(true);
    onUpdate({
      status: 'running',
      content: `Tripo ${operation} 后处理中`,
    });
    try {
      const result = await executeTripoNodePostProcess({
        node,
        operation,
        inputAssets,
        signal: controller.signal,
        onProviderTask: (providerTaskId, apiBaseUrl, provider) =>
          useGenerationTaskStore.getState().updateTask(taskId, {
            providerTaskId,
            apiBaseUrl,
            provider,
          }),
      });
      if (!result?.asset) {
        throw new Error('当前节点不是 Tripo 模型');
      }
      await onAddAsset(result.asset);
      onUpdate({
        status: 'complete',
        content: result.content,
        assetId: result.asset.id,
        ...(result.tripo ? { tripo: result.tripo } : {}),
      });
      useGenerationTaskStore.getState().updateTask(taskId, {
        status: 'succeeded',
        provider: result.provider,
        providerTaskId: result.providerTaskId,
        apiBaseUrl: result.apiBaseUrl,
        assetId: result.asset.id,
      });
      if (result.toast) pushToast(result.toast, 'success');
    } catch (error) {
      if (controller.signal.aborted) {
        useGenerationTaskStore.getState().updateTask(taskId, {
          status: 'cancelled',
        });
        onUpdate({ status: previousStatus });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      useGenerationTaskStore.getState().updateTask(taskId, {
        status: 'failed',
        error: message,
      });
      onUpdate({ status: previousStatus });
      pushToast(
        message,
        'error',
        'Tripo 后处理失败',
      );
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setProcessing(false);
    }
  };

  const postOperation = settings.postOperation;

  return (
    <div className="relative shrink-0" data-node-no-drag="1">
      <button
        type="button"
        title="Tripo 生成与后处理设置"
        data-generation-control="tripo-settings"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((current) => !current);
        }}
        className="flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold text-gray-200 hover:bg-white/10"
      >
        <Settings2 size={14} className="text-cyan-400" />
        <span>Tripo 设置</span>
        <ChevronDown
          size={12}
          className={`transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open ? (
        <div
          data-tripo-settings-panel="1"
          role="dialog"
          aria-label="Tripo 生成与后处理设置"
          className="absolute right-0 top-full z-[120] mt-2 w-[420px] rounded-xl border border-zinc-200 bg-white p-3 text-zinc-800 shadow-2xl dark:border-white/10 dark:bg-[#171717] dark:text-zinc-200"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onWheel={(event) => event.stopPropagation()}
        >
          <div className="mb-3 flex rounded-lg bg-black/10 p-1 text-[11px]">
            <button
              type="button"
              onClick={() => updateSettings({ tab: 'generate' })}
              className={`flex-1 rounded-md px-3 py-1.5 ${
                settings.tab === 'generate'
                  ? 'bg-cyan-500/20 text-cyan-400'
                  : 'opacity-65'
              }`}
            >
              生成参数
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ tab: 'post' })}
              className={`flex-1 rounded-md px-3 py-1.5 ${
                settings.tab === 'post'
                  ? 'bg-cyan-500/20 text-cyan-400'
                  : 'opacity-65'
              }`}
            >
              模型后处理
            </button>
          </div>

          <div className="max-h-[440px] overflow-y-auto pr-1">
            {settings.tab === 'generate' ? (
              <div className="space-y-3">
                {isSplat ? (
                  <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-3 py-2 text-[11px] text-cyan-400">
                    官方图生 Splat，固定读取第一张参考图。
                  </div>
                ) : (
                  <TripoSelectField
                    label="生成模式"
                    value={settings.mode}
                    options={[
                      { value: 'auto', label: '自动判断' },
                      { value: 'text', label: '文生 3D' },
                      { value: 'image', label: '单图生 3D' },
                      { value: 'multiview', label: '多视图生 3D' },
                    ]}
                    onChange={(mode) =>
                      updateSettings({
                        mode: mode as TripoGenerationSettings['mode'],
                      })
                    }
                  />
                )}
                {!isSplat ? (
                  <label className="block space-y-1 text-[10px]">
                    <span className="opacity-70">负向提示词</span>
                    <textarea
                      rows={2}
                      value={settings.negativePrompt}
                      onChange={(event) =>
                        updateSettings({ negativePrompt: event.target.value })
                      }
                      className={textAreaClassName}
                    />
                  </label>
                ) : null}
                <div className="grid grid-cols-3 gap-2">
                  <TripoNumberField
                    label="模型种子"
                    value={settings.modelSeed}
                    min={0}
                    onChange={(modelSeed) => updateSettings({ modelSeed })}
                  />
                  {!isSplat ? (
                    <>
                      <TripoNumberField
                        label="图像种子"
                        value={settings.imageSeed}
                        min={0}
                        onChange={(imageSeed) => updateSettings({ imageSeed })}
                      />
                      <TripoNumberField
                        label="目标面数"
                        value={settings.faceLimit}
                        min={1}
                        onChange={(faceLimit) => updateSettings({ faceLimit })}
                      />
                      <TripoNumberField
                        label="贴图种子"
                        value={settings.textureSeed}
                        min={0}
                        onChange={(textureSeed) =>
                          updateSettings({ textureSeed })
                        }
                      />
                    </>
                  ) : null}
                </div>
                {!isSplat ? (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <TripoSelectField
                        label="贴图质量"
                        value={settings.textureQuality}
                        options={[
                          { value: 'standard', label: '标准' },
                          { value: 'detailed', label: '精细' },
                          { value: 'extreme', label: '极致' },
                        ]}
                        onChange={(textureQuality) =>
                          updateSettings({
                            textureQuality:
                              textureQuality as TripoGenerationSettings['textureQuality'],
                          })
                        }
                      />
                      {!isP2 ? (
                        <TripoSelectField
                          label="几何质量"
                          value={settings.geometryQuality}
                          options={[
                            { value: 'standard', label: '标准' },
                            { value: 'detailed', label: '精细' },
                          ]}
                          onChange={(geometryQuality) =>
                            updateSettings({
                              geometryQuality:
                                geometryQuality as TripoGenerationSettings['geometryQuality'],
                            })
                          }
                        />
                      ) : null}
                      <TripoSelectField
                        label="贴图对齐"
                        value={settings.textureAlignment}
                        options={[
                          { value: 'original_image', label: '原图对齐' },
                          { value: 'geometry', label: '几何对齐' },
                        ]}
                        onChange={(textureAlignment) =>
                          updateSettings({
                            textureAlignment:
                              textureAlignment as TripoGenerationSettings['textureAlignment'],
                          })
                        }
                      />
                      <TripoSelectField
                        label="模型朝向"
                        value={settings.orientation}
                        options={[
                          { value: 'default', label: '默认' },
                          { value: 'align_image', label: '对齐图片' },
                        ]}
                        onChange={(orientation) =>
                          updateSettings({
                            orientation:
                              orientation as TripoGenerationSettings['orientation'],
                          })
                        }
                      />
                      <TripoSelectField
                        label="导出方向"
                        value={settings.exportOrientation}
                        options={[
                          { value: '+x', label: '+X' },
                          { value: '-x', label: '-X' },
                          { value: '+y', label: '+Y' },
                          { value: '-y', label: '-Y' },
                        ]}
                        onChange={(exportOrientation) =>
                          updateSettings({
                            exportOrientation:
                              exportOrientation as TripoGenerationSettings['exportOrientation'],
                          })
                        }
                      />
                    </div>
                    {settings.generateParts ? (
                      <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[10px] leading-relaxed text-amber-300">
                        Tripo 的“可编辑分件”任务只返回无材质的分件网格；生成贴图、PBR
                        材质、四边面和智能低模与分件模式互斥。关闭“可编辑分件”后，才能在同一轮生成这些效果。
                      </div>
                    ) : null}
                    <div className="grid grid-cols-2 gap-x-5 gap-y-2 rounded-lg border border-white/10 p-3">
                      <TripoToggle
                        label="生成贴图"
                        checked={
                          settings.generateParts ? false : settings.texture
                        }
                        disabled={settings.generateParts}
                        onChange={(texture) => updateSettings({ texture })}
                      />
                      <TripoToggle
                        label="PBR 材质"
                        checked={settings.generateParts ? false : settings.pbr}
                        disabled={settings.generateParts}
                        onChange={(pbr) => updateSettings({ pbr })}
                      />
                      <TripoToggle
                        label="自动尺寸"
                        checked={settings.autoSize}
                        onChange={(autoSize) => updateSettings({ autoSize })}
                      />
                      <TripoToggle
                        label="四边面"
                        checked={
                          settings.generateParts ? false : settings.quad
                        }
                        disabled={settings.generateParts}
                        onChange={(quad) => updateSettings({ quad })}
                      />
                      <TripoToggle
                        label="智能低模"
                        checked={
                          settings.generateParts
                            ? false
                            : settings.smartLowPoly
                        }
                        disabled={isP2 || settings.generateParts}
                        onChange={(smartLowPoly) =>
                          updateSettings({ smartLowPoly })
                        }
                      />
                      <TripoToggle
                        label="可编辑分件"
                        checked={settings.generateParts}
                        disabled={isP2}
                        onChange={(generateParts) =>
                          updateSettings({ generateParts })
                        }
                      />
                      <TripoToggle
                        label="图片自动修复"
                        checked={settings.enableImageAutofix}
                        onChange={(enableImageAutofix) =>
                          updateSettings({ enableImageAutofix })
                        }
                      />
                      <TripoToggle
                        label="导出 UV"
                        checked={settings.exportUv}
                        onChange={(exportUv) => updateSettings({ exportUv })}
                      />
                      <TripoToggle
                        label="几何压缩"
                        checked={settings.compress === 'geometry'}
                        disabled={isP2}
                        onChange={(checked) =>
                          updateSettings({
                            compress: checked ? 'geometry' : undefined,
                          })
                        }
                      />
                    </div>
                  </>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3">
                <TripoSelectField
                  label="后处理功能"
                  value={postOperation}
                  options={[
                    { value: 'texture', label: '生成贴图' },
                    { value: 'segment', label: '网格分割' },
                    { value: 'complete', label: '网格补全' },
                    { value: 'decimate', label: '网格减面' },
                    { value: 'convert', label: '格式转换' },
                  ]}
                  onChange={(operation) =>
                    updateSettings({
                      postOperation:
                        operation as TripoPostProcessOperation,
                    })
                  }
                />
                {postOperation === 'texture' ? (
                  <>
                    <label className="block space-y-1 text-[10px]">
                      <span className="opacity-70">贴图提示词</span>
                      <textarea
                        rows={2}
                        value={settings.texturePrompt}
                        onChange={(event) =>
                          updateSettings({ texturePrompt: event.target.value })
                        }
                        className={textAreaClassName}
                      />
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      <TripoNumberField
                        label="贴图种子"
                        value={settings.textureSeed}
                        min={0}
                        onChange={(textureSeed) =>
                          updateSettings({ textureSeed })
                        }
                      />
                      <TripoSelectField
                        label="贴图质量"
                        value={settings.textureQuality}
                        options={[
                          { value: 'standard', label: '标准' },
                          { value: 'detailed', label: '精细' },
                          { value: 'extreme', label: '极致' },
                        ]}
                        onChange={(textureQuality) =>
                          updateSettings({
                            textureQuality:
                              textureQuality as TripoGenerationSettings['textureQuality'],
                          })
                        }
                      />
                      <TripoSelectField
                        label="贴图对齐"
                        value={settings.textureAlignment}
                        options={[
                          { value: 'original_image', label: '原图' },
                          { value: 'geometry', label: '几何' },
                        ]}
                        onChange={(textureAlignment) =>
                          updateSettings({
                            textureAlignment:
                              textureAlignment as TripoGenerationSettings['textureAlignment'],
                          })
                        }
                      />
                    </div>
                  </>
                ) : null}
                {postOperation === 'texture' ||
                postOperation === 'complete' ||
                postOperation === 'decimate' ||
                postOperation === 'convert' ? (
                  <label className="block space-y-1 text-[10px]">
                    <span className="opacity-70">分件名称（逗号分隔）</span>
                    <input
                      value={settings.partNames.join(', ')}
                      onChange={(event) =>
                        updateSettings({
                          partNames: event.target.value
                            .split(',')
                            .map((name) => name.trim())
                            .filter(Boolean),
                        })
                      }
                      className={numberFieldClassName}
                    />
                  </label>
                ) : null}
                {postOperation === 'segment' ? (
                  <TripoSelectField
                    label="分割粒度"
                    value={settings.segmentationGranularity}
                    options={[
                      { value: 'simple', label: '简单' },
                      { value: 'balanced', label: '均衡' },
                      { value: 'detailed', label: '精细' },
                    ]}
                    onChange={(segmentationGranularity) =>
                      updateSettings({
                        segmentationGranularity:
                          segmentationGranularity as TripoGenerationSettings['segmentationGranularity'],
                      })
                    }
                  />
                ) : null}
                {postOperation === 'complete' ? (
                  <TripoSelectField
                    label="补全模式"
                    value={settings.completionMode}
                    options={[
                      { value: 'ai_completion', label: 'AI 补全' },
                      { value: 'quick_cap', label: '快速封口' },
                    ]}
                    onChange={(completionMode) =>
                      updateSettings({
                        completionMode:
                          completionMode as TripoGenerationSettings['completionMode'],
                      })
                    }
                  />
                ) : null}
                {postOperation === 'convert' ? (
                  <TripoSelectField
                    label="导出格式"
                    value={settings.convertFormat}
                    options={[
                      { value: 'GLTF', label: 'GLTF' },
                      { value: 'FBX', label: 'FBX' },
                      { value: 'USDZ', label: 'USDZ' },
                      { value: 'OBJ', label: 'OBJ' },
                      { value: 'STL', label: 'STL' },
                      { value: '3MF', label: '3MF' },
                    ]}
                    onChange={(convertFormat) =>
                      updateSettings({
                        convertFormat:
                          convertFormat as TripoGenerationSettings['convertFormat'],
                      })
                    }
                  />
                ) : null}
                {postOperation === 'decimate' ||
                postOperation === 'convert' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <TripoNumberField
                      label="目标面数"
                      value={settings.faceLimit}
                      min={postOperation === 'decimate' ? 500 : 1}
                      max={
                        postOperation === 'decimate'
                          ? settings.quad
                            ? 10_000
                            : 20_000
                          : undefined
                      }
                      onChange={(faceLimit) => updateSettings({ faceLimit })}
                    />
                    {postOperation === 'convert' ? (
                      <TripoNumberField
                        label="缩放系数"
                        value={settings.scaleFactor}
                        step={0.1}
                        onChange={(scaleFactor) =>
                          updateSettings({ scaleFactor })
                        }
                      />
                    ) : null}
                  </div>
                ) : null}
                {postOperation === 'convert' ? (
                  <div className="grid grid-cols-3 gap-2">
                    <TripoNumberField
                      label="贴图尺寸"
                      value={settings.textureSize}
                      min={1}
                      onChange={(textureSize) => updateSettings({ textureSize })}
                    />
                    <TripoNumberField
                      label="压底阈值"
                      value={settings.flattenBottomThreshold}
                      step={0.01}
                      onChange={(flattenBottomThreshold) =>
                        updateSettings({ flattenBottomThreshold })
                      }
                    />
                    <TripoSelectField
                      label="贴图格式"
                      value={settings.textureFormat}
                      options={[
                        { value: 'PNG', label: 'PNG' },
                        { value: 'JPEG', label: 'JPEG' },
                      ]}
                      onChange={(textureFormat) =>
                        updateSettings({
                          textureFormat:
                            textureFormat as TripoGenerationSettings['textureFormat'],
                        })
                      }
                    />
                    <TripoSelectField
                      label="导出方向"
                      value={settings.exportOrientation}
                      options={[
                        { value: '+x', label: '+X' },
                        { value: '-x', label: '-X' },
                        { value: '+y', label: '+Y' },
                        { value: '-y', label: '-Y' },
                      ]}
                      onChange={(exportOrientation) =>
                        updateSettings({
                          exportOrientation:
                            exportOrientation as TripoGenerationSettings['exportOrientation'],
                        })
                      }
                    />
                    {settings.convertFormat === 'FBX' ? (
                      <TripoSelectField
                        label="FBX 预设"
                        value={settings.fbxPreset}
                        options={[
                          { value: 'blender', label: 'Blender' },
                          { value: '3dsmax', label: '3ds Max' },
                          { value: 'mixamo', label: 'Mixamo' },
                          { value: 'bake_scale', label: 'Bake Scale' },
                        ]}
                        onChange={(fbxPreset) =>
                          updateSettings({
                            fbxPreset:
                              fbxPreset as TripoGenerationSettings['fbxPreset'],
                          })
                        }
                      />
                    ) : null}
                  </div>
                ) : null}
                <div className="grid grid-cols-2 gap-x-5 gap-y-2 rounded-lg border border-white/10 p-3">
                  {postOperation === 'segment' ? (
                    <TripoToggle
                      label="按连通性拆分"
                      checked={settings.splitByConnectivity}
                      onChange={(splitByConnectivity) =>
                        updateSettings({ splitByConnectivity })
                      }
                    />
                  ) : null}
                  {postOperation === 'texture' ||
                  postOperation === 'decimate' ||
                  postOperation === 'convert' ? (
                    <TripoToggle
                      label="烘焙贴图"
                      checked={settings.bake}
                      onChange={(bake) => updateSettings({ bake })}
                    />
                  ) : null}
                  {postOperation === 'decimate' ||
                  postOperation === 'convert' ? (
                    <TripoToggle
                      label="四边面"
                      checked={settings.quad}
                      onChange={(quad) => updateSettings({ quad })}
                    />
                  ) : null}
                  {postOperation === 'convert' ? (
                    <>
                      <TripoToggle
                        label="强制对称"
                        checked={settings.forceSymmetry}
                        onChange={(forceSymmetry) =>
                          updateSettings({ forceSymmetry })
                        }
                      />
                      <TripoToggle
                        label="压平底部"
                        checked={settings.flattenBottom}
                        onChange={(flattenBottom) =>
                          updateSettings({ flattenBottom })
                        }
                      />
                      <TripoToggle
                        label="重新打包 UV"
                        checked={settings.packUv}
                        onChange={(packUv) => updateSettings({ packUv })}
                      />
                      <TripoToggle
                        label="导出顶点色"
                        checked={settings.exportVertexColors}
                        onChange={(exportVertexColors) =>
                          updateSettings({ exportVertexColors })
                        }
                      />
                      <TripoToggle
                        label="轴心到底部中心"
                        checked={settings.pivotToCenterBottom}
                        onChange={(pivotToCenterBottom) =>
                          updateSettings({ pivotToCenterBottom })
                        }
                      />
                      <TripoToggle
                        label="包含动画"
                        checked={settings.withAnimation}
                        onChange={(withAnimation) =>
                          updateSettings({ withAnimation })
                        }
                      />
                      {settings.withAnimation ? (
                        <TripoToggle
                          label="原地动画"
                          checked={settings.animateInPlace}
                          onChange={(animateInPlace) =>
                            updateSettings({ animateInPlace })
                          }
                        />
                      ) : null}
                    </>
                  ) : null}
                </div>
                <button
                  type="button"
                  data-tripo-post-process={postOperation}
                  disabled={!canPostProcess || processing}
                  onClick={() => void runPostProcess(postOperation)}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-[11px] font-semibold ${
                    canPostProcess && !processing
                      ? 'bg-cyan-600 text-white hover:bg-cyan-500'
                      : 'cursor-not-allowed bg-zinc-500/15 text-zinc-500'
                  }`}
                  title={
                    canPostProcess
                      ? '基于当前 Tripo 任务执行后处理'
                      : '请先完成一次 Tripo 模型生成'
                  }
                >
                  {processing ? (
                    <LoaderCircle size={14} className="animate-spin" />
                  ) : postOperation === 'segment' ? (
                    <Split size={14} />
                  ) : (
                    <WandSparkles size={14} />
                  )}
                  {processing
                    ? '处理中…'
                    : `执行${
                        {
                          texture: '生成贴图',
                          segment: '网格分割',
                          complete: '网格补全',
                          decimate: '网格减面',
                          convert: '格式转换',
                        }[postOperation]
                      }`}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
