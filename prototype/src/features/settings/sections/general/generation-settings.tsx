'use client';

import { useMemo } from 'react';
import {
  Segmented,
  SettingsRow,
  SettingsModelSelector,
  SettingsToggle,
  SliderSetting,
} from '@/features/settings/components/settings-controls';
import { useSettingsStore } from '@/features/settings/settings-store';
import { useAllModelConfigs } from '@/features/models/model-catalog-store';
import { usePromptsStore } from '@/features/settings/prompts-store';
import {
  defaultPromptOptimizationTemplates,
  defaultReversePromptTemplate,
} from '@/features/settings/prompt-optimization-templates';
import { McpSettings } from '@/features/settings/sections/general/mcp-settings';
import { generalProvider } from '@/lib/catalog';
import type {
  AppSettings,
  PromptOptimizationTarget,
} from '@/lib/types';

export function GenerationSettings() {
  const settings = useSettingsStore();
  const updateSettings = settings.updateSettings;
  const agents = usePromptsStore((state) => state.agents);
  const modelConfigs = useAllModelConfigs();
  const chatOptions = useMemo(
    () =>
      modelConfigs
        .filter((model) => ['Chat', 'Text'].includes(model.type))
        .map((model) => ({
          id: model.id,
          label: model.displayName,
          provider: generalProvider(model.provider),
        })),
    [modelConfigs],
  );
  const imageOptions = useMemo(
    () =>
      modelConfigs
        .filter((model) => model.type === 'Image')
        .map((model) => ({
          id: model.id,
          label: model.displayName,
          provider: generalProvider(model.provider),
        })),
    [modelConfigs],
  );
  const videoOptions = useMemo(
    () =>
      modelConfigs
        .filter((model) => model.type === 'Video')
        .map((model) => ({
          id: model.id,
          label: model.displayName,
          provider: generalProvider(model.provider),
        })),
    [modelConfigs],
  );
  const promptTargets: Array<{
    id: PromptOptimizationTarget;
    label: string;
  }> = [
    { id: 'image', label: '图像生成' },
    { id: 'video', label: '视频生成' },
    { id: 'audio', label: '音频生成' },
    { id: 'text', label: '文本生成' },
    { id: 'storyboardPolish', label: '分镜润色' },
    { id: 'storyboardAdd', label: '新增分镜' },
  ];
  const modelById = (id: string) =>
    chatOptions.find((option) => option.id === id);
  const updatePromptConfig = (
    target: PromptOptimizationTarget,
    patch: Partial<
      AppSettings['promptOptimizationConfigs'][PromptOptimizationTarget]
    >,
  ) => {
    const next = {
      ...settings.promptOptimizationConfigs[target],
      ...patch,
    };
    updateSettings({
      promptOptimizationConfigs: {
        ...settings.promptOptimizationConfigs,
        [target]: next,
      },
      promptModes: {
        ...settings.promptModes,
        [target]: next.mode,
      },
    });
  };
  return (
    <>
      <SettingsToggle
        title="智能引用 AutoLink"
        description="粘贴提示词或自动保存时，识别 @image1、@图片1、图片1、{{image1}} 等文字，以及 {{Image 5}}、{{Video 1}} 等带空格格式并转换为引用"
        checked={settings.autoLink}
        onChange={(autoLink) => updateSettings({ autoLink })}
      />
      <div className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
        <div className="text-sm font-semibold">ChatPanel Agent 默认模型</div>
        <p className="mt-1 text-[10px] leading-4 text-zinc-500">
          主 Agent 使用 ChatPanel 当前 Chat
          模型；这里用于主 Agent 派生的子 Agent 默认文本模型，以及默认生图/生视频模型
        </p>
        <div className="mt-3 space-y-2">
          <SettingsModelSelector
            label="子Agent默认文本模型"
            value={settings.defaultSubagentModel}
            options={chatOptions}
            onChange={(defaultSubagentModel) =>
              updateSettings({ defaultSubagentModel })
            }
          />
          <SettingsModelSelector
            label="默认生图模型"
            value={settings.defaultImageModel}
            options={imageOptions}
            onChange={(defaultImageModel) =>
              updateSettings({ defaultImageModel })
            }
          />
          <SettingsModelSelector
            label="默认生视频模型"
            value={settings.defaultVideoModel}
            options={videoOptions}
            onChange={(defaultVideoModel) =>
              updateSettings({ defaultVideoModel })
            }
          />
        </div>
      </div>
      <SettingsToggle
        title="Agent 创建节点后自动聚焦"
        description="AI 创建节点后，若节点在屏幕外则平移视图到该节点；在屏幕内则保持视图不动"
        checked={settings.agentFocusNewNodes}
        onChange={(agentFocusNewNodes) =>
          updateSettings({ agentFocusNewNodes })
        }
      />
      <SettingsToggle
        title="显示多个 AI 提示框"
        description="在节点上显示多个内联 AI 提示输入框"
        checked={settings.showMultiInlineAiPrompts}
        onChange={(showMultiInlineAiPrompts) =>
          updateSettings({ showMultiInlineAiPrompts })
        }
      />
      <div className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
        <SettingsToggle
          title="局部重绘"
          description="框选图片区域进行局部重绘，生成结果羽化合成回原图"
          checked={settings.localRepaint}
          onChange={(localRepaint) => updateSettings({ localRepaint })}
          boxed={false}
        />
        <SliderSetting
          title="羽化边缘（12px）"
          description="0px（硬边缘）至 48px（柔和过渡）"
          value={settings.localRepaintFeather}
          min={0}
          max={48}
          step={1}
          suffix="px"
          onChange={(localRepaintFeather) =>
            updateSettings({ localRepaintFeather })
          }
          compact
        />
        <SettingsToggle
          title="自动回填"
          description="生成完成后自动合成回填（仅当生成数量为 1 时生效）"
          checked={settings.localRepaintAutoFill}
          onChange={(localRepaintAutoFill) =>
            updateSettings({ localRepaintAutoFill })
          }
          boxed={false}
        />
      </div>
      <SettingsRow
        title="标记图片发送模式"
        description="当参考图片包含可视化标记时，控制发送给 AI 的图片内容"
        control={
          <Segmented
            value={settings.markedImageSendMode}
            options={[
              ['original', '仅原图'],
              ['marked', '仅标记图'],
              ['both', '原图+标记图'],
            ]}
            onChange={(markedImageSendMode) =>
              updateSettings({
                markedImageSendMode:
                  markedImageSendMode as AppSettings['markedImageSendMode'],
              })
            }
          />
        }
      />
      <SettingsToggle
        title="引用图序号水印"
        description="生图时自动在每张引用图左上角烧录序号，帮助模型区分多张引用图"
        checked={settings.referenceWatermark}
        onChange={(referenceWatermark) =>
          updateSettings({ referenceWatermark })
        }
      />
      <SettingsToggle
        title="引用图智能描述"
        description="生图前用识图模型自动描述每张引用图，注入 prompt 帮助模型理解图片内容"
        checked={settings.referenceAutoDescribe}
        onChange={(referenceAutoDescribe) =>
          updateSettings({ referenceAutoDescribe })
        }
      />
      {settings.referenceAutoDescribe && (
        <div>
          <div className="mb-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            描述模型
          </div>
          <SettingsModelSelector
            label="描述模型"
            value={
              modelById(settings.referenceDescriptionModelId)?.label ??
              settings.referenceDescriptionModelId
            }
            options={chatOptions}
            onChange={() => undefined}
            onSelectOption={(option) =>
              updateSettings({ referenceDescriptionModelId: option.id })
            }
          />
        </div>
      )}
      <SettingsRow
        title="多模态 Chat 图片识别"
        description="按需优先使用模型原生视觉，仅在工具调用或渠道传图失败时反推"
        control={
          <Segmented
            value={settings.multimodalImageRecognition}
            options={[
              ['disabled', '禁用'],
              ['onDemand', '按需'],
              ['forced', '强制'],
            ]}
            onChange={(multimodalImageRecognition) =>
              updateSettings({
                multimodalImageRecognition:
                  multimodalImageRecognition as AppSettings['multimodalImageRecognition'],
              })
            }
          />
        }
      />
      <SettingsRow
        title="反推提示词生成光效"
        description="反推提示词生成光效"
        control={
          <Segmented
            value={settings.promptLighting}
            options={[
              ['strong', '强'],
              ['weak', '弱'],
              ['off', '关闭'],
            ]}
            onChange={(promptLighting) =>
              updateSettings({
                promptLighting:
                  promptLighting as AppSettings['promptLighting'],
              })
            }
          />
        }
      />
      <div className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
        <div className="text-sm font-semibold">反推提示词</div>
        <p className="mt-1 text-[10px] leading-4 text-zinc-500">
          通过已选模型分析图片，反推生成提示词
        </p>
        <div className="mt-3">
          <div className="mb-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            默认模型
          </div>
          <SettingsModelSelector
            label="反推提示词默认模型"
            value={
              modelById(settings.reversePromptModelId)?.label ??
              settings.reversePromptModelId
            }
            options={chatOptions}
            onChange={() => undefined}
            onSelectOption={(option) =>
              updateSettings({ reversePromptModelId: option.id })
            }
          />
        </div>
        <div className="mt-3">
          <div className="mb-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            提示词模式
          </div>
          <Segmented
            value={settings.reversePromptMode}
            options={[
              ['default', '默认'],
              ['custom', '自定义'],
              ['agent', 'Agent'],
            ]}
            onChange={(reversePromptMode) =>
              updateSettings({
                reversePromptMode:
                  reversePromptMode as AppSettings['reversePromptMode'],
              })
            }
          />
        </div>
        {settings.reversePromptMode === 'default' && (
          <textarea
            value={defaultReversePromptTemplate}
            readOnly
            rows={4}
            aria-label="默认反推提示词模板"
            className="mt-2 w-full resize-y rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-500 dark:border-white/10 dark:bg-white/[.03] dark:text-zinc-400"
          />
        )}
        {settings.reversePromptMode === 'custom' && (
          <textarea
            value={settings.reversePromptCustomPrompt}
            onChange={(event) =>
              updateSettings({
                reversePromptCustomPrompt: event.target.value,
              })
            }
            rows={4}
            aria-label="自定义反推提示词"
            placeholder="输入自定义反推提示词..."
            className="mt-2 w-full resize-y rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/[.03]"
          />
        )}
        {settings.reversePromptMode === 'agent' && (
          <select
            value={settings.reversePromptAgentId}
            onChange={(event) =>
              updateSettings({ reversePromptAgentId: event.target.value })
            }
            aria-label="反推提示词 Agent"
            className="mt-2 h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-zinc-800"
          >
            <option value="">选择 Agent...</option>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        )}
        <div className="mt-3 space-y-2 border-t border-zinc-200 pt-3 dark:border-white/10">
          <SettingsToggle
            title="强制重新反推"
            description="忽略图片节点中已有的反推结果并重新请求模型。"
            checked={settings.reversePromptRewrite}
            onChange={(reversePromptRewrite) =>
              updateSettings({ reversePromptRewrite })
            }
            boxed={false}
          />
          <SettingsToggle
            title="分发反推结果"
            description="将反推结果创建为与图片输入节点相连的文本节点。"
            checked={settings.reversePromptDistribute}
            onChange={(reversePromptDistribute) =>
              updateSettings({ reversePromptDistribute })
            }
            boxed={false}
          />
          {settings.reversePromptDistribute ? (
            <div
              role="group"
              aria-label="反推结果分发格式"
              className="flex flex-wrap gap-1.5 pl-0.5"
            >
              {(
                [
                  ['zh', '中文'],
                  ['en', 'EN'],
                  ['json', 'JSON'],
                ] as const
              ).map(([format, label]) => (
                <button
                  key={format}
                  type="button"
                  aria-pressed={
                    settings.reversePromptDistributeFormats[format]
                  }
                  onClick={() =>
                    updateSettings({
                      reversePromptDistributeFormats: {
                        ...settings.reversePromptDistributeFormats,
                        [format]:
                          !settings.reversePromptDistributeFormats[format],
                      },
                    })
                  }
                  className={`h-7 rounded-lg border px-2.5 text-[10px] font-medium transition-colors ${
                    settings.reversePromptDistributeFormats[format]
                      ? 'border-violet-400 bg-violet-500/15 text-violet-600 dark:text-violet-300'
                      : 'border-zinc-200 text-zinc-500 dark:border-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <div className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
        <div className="text-sm font-semibold">Agent 提示词优化</div>
        <p className="mt-1 text-[10px] text-zinc-500">
          为不同类型的生成节点配置提示词优化模型和模式
        </p>
        <div className="mt-3">
          <div className="mb-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            模型
          </div>
          <SettingsModelSelector
            label="提示词优化模型"
            value={
              modelById(settings.promptOptimizationModelId)?.label ??
              settings.promptOptimizationModelId
            }
            options={chatOptions}
            onChange={() => undefined}
            onSelectOption={(option) =>
              updateSettings({
                promptOptimizationModelId: option.id,
              })
            }
          />
        </div>
        <div className="mt-3 space-y-2">
          {promptTargets.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-zinc-100 p-2.5 dark:border-white/[.06]"
            >
              <div className="mb-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {item.label}
              </div>
              <Segmented
                value={settings.promptOptimizationConfigs[item.id].mode}
                options={[
                  ['default', '默认'],
                  ['custom', '自定义'],
                  ['agent', 'Agent'],
                ]}
                onChange={(promptMode) =>
                  updatePromptConfig(item.id, {
                    mode: promptMode as AppSettings['promptMode'],
                  })
                }
              />
              {settings.promptOptimizationConfigs[item.id].mode ===
                'default' && (
                <textarea
                  value={defaultPromptOptimizationTemplates[item.id]}
                  readOnly
                  rows={3}
                  aria-label={`${item.label}默认提示词模板`}
                  className="mt-2 w-full resize-y rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-500 dark:border-white/10 dark:bg-white/[.03] dark:text-zinc-400"
                />
              )}
              {settings.promptOptimizationConfigs[item.id].mode ===
                'custom' && (
                <textarea
                  value={
                    settings.promptOptimizationConfigs[item.id].customPrompt
                  }
                  onChange={(event) =>
                    updatePromptConfig(item.id, {
                      customPrompt: event.target.value,
                    })
                  }
                  rows={3}
                  aria-label={`${item.label}自定义提示词`}
                  placeholder="输入自定义 System Prompt..."
                  className="mt-2 w-full resize-y rounded-lg border border-zinc-200 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[.03]"
                />
              )}
              {settings.promptOptimizationConfigs[item.id].mode ===
                'agent' && (
                <select
                  value={settings.promptOptimizationConfigs[item.id].agentId}
                  onChange={(event) =>
                    updatePromptConfig(item.id, {
                      agentId: event.target.value,
                    })
                  }
                  aria-label={`${item.label} Agent`}
                  className="mt-2 h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs dark:border-white/10 dark:bg-zinc-800"
                >
                  <option value="">选择 Agent...</option>
                  {agents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
        <div className="text-sm font-semibold">视频深度 Provider</div>
        <p className="mt-1 text-[10px] leading-4 text-zinc-500">
          配置后，“黑白深度视频”优先向兼容端点提交 `model + image +
          output_format`。未配置 Provider 时可启用本地神经深度模型；两者都不可用时才明确使用亮度近似。
        </p>
        <div className="mt-3 grid gap-2">
          <label>
            <span className="mb-1 block text-[10px] text-zinc-500">深度端点</span>
            <input
              aria-label="深度 Provider 端点"
              value={settings.depthProviderEndpoint}
              onChange={(event) =>
                updateSettings({ depthProviderEndpoint: event.target.value })
              }
              placeholder="https://provider.example/v1/depth"
              className="h-9 w-full rounded-lg border border-zinc-200 bg-transparent px-2.5 font-mono text-xs outline-none dark:border-white/10"
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label>
              <span className="mb-1 block text-[10px] text-zinc-500">模型</span>
              <input
                aria-label="深度 Provider 模型"
                value={settings.depthProviderModel}
                onChange={(event) =>
                  updateSettings({ depthProviderModel: event.target.value })
                }
                className="h-9 w-full rounded-lg border border-zinc-200 bg-transparent px-2.5 text-xs outline-none dark:border-white/10"
              />
            </label>
            <label>
              <span className="mb-1 block text-[10px] text-zinc-500">API Key</span>
              <input
                aria-label="深度 Provider API Key"
                type="password"
                value={settings.depthProviderApiKey}
                onChange={(event) =>
                  updateSettings({ depthProviderApiKey: event.target.value })
                }
                placeholder="sk-..."
                className="h-9 w-full rounded-lg border border-zinc-200 bg-transparent px-2.5 font-mono text-xs outline-none dark:border-white/10"
              />
            </label>
          </div>
        </div>
      </div>
      <div className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
        <SettingsToggle
          title="本地单目深度模型"
          description="使用 Transformers.js + Depth Anything V2 Small 在本地 Next 服务推理。首次使用会从镜像下载约 27 MB 的量化模型并缓存，不上传图片到第三方 Provider。"
          checked={settings.depthLocalEnabled}
          onChange={(depthLocalEnabled) =>
            updateSettings({ depthLocalEnabled })
          }
        />
        <label className="mt-3 block">
          <span className="mb-1 block text-[10px] text-zinc-500">
            Hugging Face 模型
          </span>
          <input
            aria-label="本地深度模型"
            value={settings.depthLocalModel}
            onChange={(event) =>
              updateSettings({ depthLocalModel: event.target.value })
            }
            disabled={!settings.depthLocalEnabled}
            className="h-9 w-full rounded-lg border border-zinc-200 bg-transparent px-2.5 font-mono text-xs outline-none disabled:opacity-45 dark:border-white/10"
          />
        </label>
      </div>
      <McpSettings />
    </>
  );
}
