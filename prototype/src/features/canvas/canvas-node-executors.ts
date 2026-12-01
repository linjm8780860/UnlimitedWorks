import {
  audioModels,
  imageModels,
  modelCatalog,
  videoModels,
} from '@/lib/catalog';
import {
  requestAudioGeneration,
  requestChatCompletion,
  requestImageGeneration,
} from '@/lib/api';
import { createId } from '@/lib/id';
import type { AssetItem, CanvasNode, CanvasNodeType } from '@/lib/types';
import { resolveChatRuntimeConfig } from '@/features/chat/chat-service';
import { threeDProviderCapability } from './three-d-generation-capabilities';
import { audioProviderCapability } from './audio-generation-capabilities';
import {
  runTripoGeneration,
  runTripoPostProcess,
} from '@/lib/tripo-service';
import {
  normalizeTripoSettings,
  type TripoPostProcessOperation,
} from '@/lib/tripo-generation';
import { separateAudioWithRunningHub } from '@/lib/runninghub-audio-separation';
import {
  runningHubActiveKey,
  runningHubBaseUrl,
  useWorkflowAppStore,
} from '@/features/workflows/workflow-app-store';
import { useSettingsStore } from '@/features/settings/settings-store';
import {
  downloadProviderAsset,
  runGenerationTask,
  runByteDanceTask,
} from '@/lib/provider-generation';
import { resolveGenerationProvider } from '@/lib/generation-provider';
import { runSunoAudioTask } from '@/lib/audio-generation';
import { enhanceVideoWithProvider } from '@/lib/video-enhance';
import { resolveVideoEnhanceProvider } from '@/lib/video-enhance-provider';
import { normalizeTripoModelDataUrl } from './tripo-model-file';
import { readVideoAssetDuration } from './canvas-video-media';
import {
  configuredModelMediaUploadMode,
  prepareProviderMediaSources,
} from '@/lib/media-upload';
import {
  videoReferenceCapabilities,
  videoReferenceLimitError,
} from './video-reference-capabilities';

export type CanvasNodeExecutionResult = {
  content: string;
  asset?: AssetItem;
  toast?: string;
  toastTitle?: string;
  provider?: string;
  providerTaskId?: string;
  apiBaseUrl?: string;
  tripo?: CanvasNode['tripo'];
};

export type CanvasNodeExecutionContext = {
  node: CanvasNode;
  selectedModel: string;
  operation?: 'video-quality-enhance';
  signal: AbortSignal;
  inputAssets?: AssetItem[];
  onProgress?: (message: string) => void;
  onProviderTask?: (
    taskId: string,
    baseUrl: string,
    provider?: string,
  ) => void;
};

type CanvasNodeExecutor = (
  context: CanvasNodeExecutionContext,
) => Promise<CanvasNodeExecutionResult | null>;

function abortError() {
  const error = new Error('Canvas node execution aborted');
  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw abortError();
}

function wait(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, milliseconds);
    const abort = () => {
      window.clearTimeout(timer);
      reject(abortError());
    };
    signal.addEventListener('abort', abort, { once: true });
  });
}

function resolveGenerationRuntime(type: 'Video' | 'Audio' | '3D', displayName: string) {
  const settings = useSettingsStore.getState();
  const models =
    type === 'Video' ? videoModels : type === 'Audio' ? audioModels : modelCatalog.filter((model) => model.type === '3D');
  const modelConfig =
    models.find((model) => model.displayName === displayName) ??
    models.find((model) => model.modelName === displayName) ??
    models[0];
  const override = modelConfig ? settings.modelOverrides[modelConfig.id] : undefined;
  const byteDanceChannel = settings.apiChannels.bytedance;
  const runningHubChannel = settings.apiChannels.runninghub;
  const byteDanceModel =
    Boolean(modelConfig && /Volcengine|ByteDance|影眸/.test(modelConfig.provider)) ||
    /seedance|seed3d|hyper3d|seed-audio/i.test(modelConfig?.modelName ?? displayName);
  const candidateBaseUrl =
    override?.url || modelConfig?.url || settings.globalBaseUrl;
  let runningHubModel = false;
  try {
    const hostname = new URL(candidateBaseUrl).hostname.toLowerCase();
    runningHubModel =
      hostname === 'runninghub.ai' ||
      hostname.endsWith('.runninghub.ai') ||
      hostname === 'runninghub.cn' ||
      hostname.endsWith('.runninghub.cn');
  } catch {
    runningHubModel = false;
  }
  const baseUrl =
    override?.url ||
    (runningHubModel && runningHubChannel.baseUrl.trim()
      ? runningHubChannel.baseUrl
      : '') ||
    (byteDanceModel && byteDanceChannel.baseUrl.trim()
      ? byteDanceChannel.baseUrl
      : modelConfig?.url || settings.globalBaseUrl);
  const apiKey =
    override?.key ||
    (runningHubModel && runningHubChannel.apiKey.trim()
      ? runningHubChannel.apiKey
      : '') ||
    (byteDanceModel && byteDanceChannel.apiKey.trim()
      ? byteDanceChannel.apiKey
      : settings.globalApiKey);
  return {
    modelConfig,
    model: override?.modelName || modelConfig?.modelName || displayName,
    baseUrl,
    apiKey,
    byteDanceModel,
  };
}

const executeTextNode: CanvasNodeExecutor = async ({
  node,
  selectedModel,
  signal,
}) => {
  if (node.fixedText && node.content.trim()) {
    return {
      content: node.content,
      toast: '固定文本保持不变。',
      toastTitle: node.title,
    };
  }

  const runtime = resolveChatRuntimeConfig(node.model || selectedModel);
  if (!runtime.apiKey.trim()) return null;

  const content = await requestChatCompletion(
    {
      baseUrl: runtime.baseUrl,
      apiKey: runtime.apiKey,
      model: runtime.modelName,
      messages: [
        {
          role: 'system',
          content:
            '你是 Unlimited Works 文本生成节点。直接输出节点结果，不要解释执行过程。',
        },
        {
          role: 'user',
          content: node.prompt || node.content || node.title,
        },
      ],
    },
    { signal },
  );
  throwIfAborted(signal);
  return {
    content,
    toast: `${node.title}执行完成。`,
  };
};

const executeImageNode: CanvasNodeExecutor = async ({
  node,
  signal,
  inputAssets = [],
}) => {
  const settings = useSettingsStore.getState();
  const modelConfig =
    imageModels.find((model) => model.displayName === node.model) ??
    imageModels[0];
  const override = modelConfig
    ? settings.modelOverrides[modelConfig.id]
    : undefined;
  const apiKey = override?.key || settings.globalApiKey;
  if (!apiKey.trim()) return null;
  const prompt = node.prompt || node.content || node.title;
  const cameraPrompt =
    node.actionModes?.['camera-pose'] && node.cameraPose
      ? `(Camera angle: azimuth ${node.cameraPose.azimuth}°, elevation ${node.cameraPose.elevation}°, distance ${node.cameraPose.distance}, photorealistic)`
      : '';
  const providerBaseUrl = override?.url || settings.globalBaseUrl;
  const referenceImages = await prepareProviderMediaSources(
    {
      sources: inputAssets
        .filter((asset) => asset.kind === 'image')
        .map((asset) => asset.dataUrl)
        .slice(0, 4),
      kind: 'image',
      mode: configuredModelMediaUploadMode(
        modelConfig,
        modelConfig ? settings.modelOverrides[modelConfig.id] : undefined,
      ),
      providerBaseUrl,
      cloudinaryConfig: {
        cloudName: settings.cloudinaryCloudName,
        apiKey: settings.cloudinaryApiKey,
        apiSecret: settings.cloudinaryApiSecret,
      },
      runningHubApiKey:
        settings.apiChannels.runninghub.apiKey || settings.globalApiKey,
    },
    { signal },
  );

  const imageUrl = await requestImageGeneration(
    {
      baseUrl: providerBaseUrl,
      apiKey,
      model: override?.modelName || modelConfig?.modelName || node.model,
      prompt: cameraPrompt ? `${prompt}, ${cameraPrompt}` : prompt,
      ...(referenceImages.length
        ? {
            operation: 'edit' as const,
            referenceImages,
          }
        : {}),
    },
    { signal },
  );
  throwIfAborted(signal);
  const asset: AssetItem = {
    id: createId('asset'),
    name: `${node.title}-${Date.now()}.png`,
    kind: 'image',
    mimeType: 'image/png',
    dataUrl: imageUrl,
    size: 0,
    createdAt: Date.now(),
  };
  return {
    content: '图片生成完成',
    asset,
    toast: `${node.title}生成完成。`,
  };
};

const executeVideoNode: CanvasNodeExecutor = async ({
  node,
  operation,
  signal,
  inputAssets = [],
  onProgress,
  onProviderTask,
}) => {
  if (operation === 'video-quality-enhance') {
    const source = inputAssets.find((asset) => asset.kind === 'video');
    if (!source) {
      throw new Error('视频画质增强需要连接一个视频输入节点');
    }
    const settings = useSettingsStore.getState();
    const qualityModelConfig = videoModels.find(
      (model) => model.id === 'video-quality-enhance',
    );
    const rhUpscaleConfig = videoModels.find(
      (model) => model.id === 'rh-upscale',
    );
    const rhOverride = rhUpscaleConfig
      ? settings.modelOverrides[rhUpscaleConfig.id]
      : undefined;
    const rhProvider = (() => {
      try {
        return resolveVideoEnhanceProvider(
          rhOverride?.url?.trim() || rhUpscaleConfig?.url?.trim() || '',
        ).provider;
      } catch {
        return null;
      }
    })();
    const useRhUpscale = rhProvider === 'rh-upscale';
    const modelConfig = useRhUpscale
      ? rhUpscaleConfig
      : qualityModelConfig;
    const override = modelConfig
      ? settings.modelOverrides[modelConfig.id]
      : undefined;
    const configuredBaseUrl =
      override?.url?.trim() || modelConfig?.url?.trim() || '';
    const configuredProvider = (() => {
      try {
        return resolveVideoEnhanceProvider(configuredBaseUrl).provider;
      } catch {
        return null;
      }
    })();
    const useDirectProvider =
      configuredProvider !== null &&
      configuredProvider !== 'runninghub';
    const workflow = useWorkflowAppStore.getState();
    const apiKey = useDirectProvider
      ? override?.key?.trim() ||
        settings.apiChannels.bytedance.apiKey.trim() ||
        settings.globalApiKey.trim()
      : runningHubActiveKey(
          workflow.runningHubWorkflowConfig,
        ).key.trim();
    if (!apiKey) {
      throw new Error(
        useDirectProvider
          ? '视频画质增强 API Key 未配置'
          : 'RunningHUB API Key 未配置',
      );
    }
    const baseUrl = useDirectProvider
      ? configuredBaseUrl
      : runningHubBaseUrl(
          workflow.runningHubWorkflowConfig.activeSite,
        );
    const modelName =
      override?.modelName?.trim() || modelConfig?.modelName || '';
    const version = node.generation?.videoEnhanceVersion ?? 'generative';
    const resolution = node.generation?.videoEnhanceResolution ?? '1080p';
    onProgress?.(
      useDirectProvider
        ? '提交视频画质增强任务'
        : '提交 RunningHUB 视频画质增强任务',
    );
    const task = await enhanceVideoWithProvider({
      baseUrl,
      apiKey,
      sourceUrl: source.dataUrl,
      version,
      resolution,
      modelName,
      ...(useRhUpscale
        ? {
            durationSec: await readVideoAssetDuration(source.dataUrl),
            rhUpscaleModel: 'max' as const,
            outputFps: '1x',
          }
        : {}),
      signal,
    });
    onProviderTask?.(
      task.taskId,
      task.apiBaseUrl,
      task.provider ?? (useDirectProvider ? configuredProvider : 'runninghub'),
    );
    onProgress?.('下载视频画质增强结果');
    const dataUrl = await downloadProviderAsset(task.outputUrl, signal);
    throwIfAborted(signal);
    const extension =
      task.fileformat === 'webm' || task.fileformat === 'mov'
        ? task.fileformat
        : 'mp4';
    return {
      content: `视频画质增强完成 · ${resolution.toUpperCase()}`,
      asset: {
        id: createId('asset'),
        name: `${node.title}-enhanced-${Date.now()}.${extension}`,
        kind: 'video',
        mimeType:
          extension === 'webm'
            ? 'video/webm'
            : extension === 'mov'
              ? 'video/quicktime'
              : 'video/mp4',
        dataUrl,
        size: 0,
        createdAt: Date.now(),
      },
      provider:
        task.provider ??
        (useDirectProvider ? configuredProvider : 'runninghub') ??
        undefined,
      providerTaskId: task.taskId,
      apiBaseUrl: task.apiBaseUrl,
      toast: `${node.title}视频画质增强完成。`,
    } satisfies CanvasNodeExecutionResult;
  }
  const runtime = resolveGenerationRuntime('Video', node.model);
  if (!runtime.apiKey.trim() || !runtime.baseUrl.trim()) return null;
  const durationText =
    runtime.modelConfig?.durations?.find((duration) => duration === '5s') ??
    runtime.modelConfig?.durations?.[0] ??
    '5s';
  const duration =
    node.generation?.duration ?? (Number.parseFloat(durationText) || 5);
  const referenceOrder =
    node.generation?.videoAdvanced?.referenceOrder ?? [];
  const orderedInputAssets = inputAssets
    .map((asset, index) => ({
      asset,
      index,
      order:
        referenceOrder.indexOf(asset.id) === -1
          ? Number.MAX_SAFE_INTEGER
          : referenceOrder.indexOf(asset.id),
    }))
    .sort((left, right) =>
      left.order === right.order
        ? left.index - right.index
        : left.order - right.order,
    )
    .map((item) => item.asset);
  const referenceCapabilities = videoReferenceCapabilities({
    model: runtime.model,
    framesMode:
      node.generation?.seedanceFramesMode === true ||
      node.generation?.videoAdvanced?.framesMode === true,
    multiReference:
      node.generation?.videoAdvanced?.veoMultiRef === true,
    klingMode: node.generation?.videoAdvanced?.klingMode,
    klingReferenceMode:
      node.generation?.videoAdvanced?.klingReferenceMode === true,
    motionTransferMode:
      node.generation?.videoAdvanced?.motionTransferMode === true,
  });
  const referenceLimitError = videoReferenceLimitError({
    capabilities: referenceCapabilities,
    counts: {
      image: orderedInputAssets.filter((asset) => asset.kind === 'image')
        .length,
      video: orderedInputAssets.filter((asset) => asset.kind === 'video')
        .length,
      audio: orderedInputAssets.filter((asset) => asset.kind === 'audio')
        .length,
    },
  });
  if (referenceLimitError) throw new Error(referenceLimitError);
  const images = await prepareProviderMediaSources(
    {
      sources: orderedInputAssets
        .filter((asset) => asset.kind === 'image')
        .map((asset) => asset.dataUrl)
        .slice(0, referenceCapabilities.image),
      kind: 'image',
      mode: configuredModelMediaUploadMode(
        runtime.modelConfig,
        runtime.modelConfig
          ? useSettingsStore.getState().modelOverrides[
              runtime.modelConfig.id
            ]
          : undefined,
      ),
      providerBaseUrl: runtime.baseUrl,
      cloudinaryConfig: {
        cloudName: useSettingsStore.getState().cloudinaryCloudName,
        apiKey: useSettingsStore.getState().cloudinaryApiKey,
        apiSecret: useSettingsStore.getState().cloudinaryApiSecret,
      },
      runningHubApiKey: runtime.apiKey,
    },
    { signal },
  );
  const settingsSnapshot = useSettingsStore.getState();
  const mediaUploadMode = configuredModelMediaUploadMode(
    runtime.modelConfig,
    runtime.modelConfig
      ? settingsSnapshot.modelOverrides[runtime.modelConfig.id]
      : undefined,
  );
  const cloudinaryConfig = {
    cloudName: settingsSnapshot.cloudinaryCloudName,
    apiKey: settingsSnapshot.cloudinaryApiKey,
    apiSecret: settingsSnapshot.cloudinaryApiSecret,
  };
  const videos = await prepareProviderMediaSources(
    {
      sources: orderedInputAssets
        .filter((asset) => asset.kind === 'video')
        .map((asset) => asset.dataUrl)
        .slice(0, referenceCapabilities.video),
      kind: 'video',
      mode: mediaUploadMode,
      providerBaseUrl: runtime.baseUrl,
      cloudinaryConfig,
      runningHubApiKey: runtime.apiKey,
    },
    { signal },
  );
  const audios = await prepareProviderMediaSources(
    {
      sources: orderedInputAssets
        .filter((asset) => asset.kind === 'audio')
        .map((asset) => asset.dataUrl)
        .slice(0, referenceCapabilities.audio),
      kind: 'audio',
      mode: mediaUploadMode,
      providerBaseUrl: runtime.baseUrl,
      cloudinaryConfig,
      runningHubApiKey: runtime.apiKey,
    },
    { signal },
  );
  onProgress?.('提交视频生成任务');
  const provider = resolveGenerationProvider({
    kind: 'video',
    baseUrl: runtime.baseUrl,
    model: runtime.model,
  });
  const task = await runGenerationTask({
    provider,
    kind: 'video',
    baseUrl: runtime.baseUrl,
    apiKey: runtime.apiKey,
    model: runtime.model,
    prompt: node.prompt || node.content || node.title,
    images,
    videos,
    audios,
    duration,
    ratio: node.generation?.ratio ?? '16:9',
    resolution:
      node.generation?.resolution ??
      (runtime.modelConfig?.resolutions?.includes('720P')
        ? '720P'
        : runtime.modelConfig?.resolutions?.[0] ?? '720P'),
    parameters: {
      seedanceFramesMode:
        node.generation?.seedanceFramesMode === true,
      miniMaxH3FramesMode:
        node.generation?.videoAdvanced?.framesMode === true,
      rhSeedance25Settings: {
        generateAudio:
          node.generation?.videoAdvanced?.generateAudio ?? true,
        returnLastFrame:
          node.generation?.videoAdvanced?.returnLastFrame ?? false,
        bitrateMode:
          node.generation?.videoAdvanced?.bitrateMode ?? 'standard',
        seed: node.generation?.videoAdvanced?.seed ?? -1,
        outputFormat:
          node.generation?.videoAdvanced?.outputFormat ?? 'mp4',
        webSearch:
          node.generation?.videoAdvanced?.webSearch ?? false,
        realPersonMode:
          node.generation?.videoAdvanced?.realPersonMode ?? true,
      },
      videoProviderSettings: {
        soraHd: node.generation?.videoAdvanced?.soraHd === true,
        veoFramesMode:
          node.generation?.videoAdvanced?.veoFramesMode === true,
        veoMultiRef:
          node.generation?.videoAdvanced?.veoMultiRef === true,
        klingMode:
          node.generation?.videoAdvanced?.klingMode ?? 'std',
        negativePrompt:
          node.generation?.videoAdvanced?.negativePrompt ?? '',
        klingCfgScale:
          node.generation?.videoAdvanced?.klingCfgScale ?? 0.5,
        soundEnabled:
          node.generation?.videoAdvanced?.soundEnabled === true,
        multiShotEnabled:
          node.generation?.videoAdvanced?.multiShotEnabled === true,
        shotType:
          node.generation?.videoAdvanced?.shotType ?? 'customize',
        multiPrompt:
          node.generation?.videoAdvanced?.multiPrompt ?? [],
        elementList:
          node.generation?.videoAdvanced?.elementList ?? [],
        keepOriginalSound:
          node.generation?.videoAdvanced?.keepOriginalSound !== false,
        motionTransferMode:
          node.generation?.videoAdvanced?.motionTransferMode === true,
        motionTransferOrientation:
          node.generation?.videoAdvanced?.motionTransferOrientation ??
          'video',
        rhChannel:
          (runtime.modelConfig
            ? settingsSnapshot.modelOverrides[runtime.modelConfig.id]
                ?.rhChannel
            : undefined) ??
          runtime.modelConfig?.rhChannel ??
          'standard',
      },
    },
    signal,
    onProgress,
    onTaskCreated: onProviderTask,
  });
  if (!task.fileUrl) throw new Error('视频任务完成但没有返回文件地址');
  onProgress?.('下载视频结果');
  const dataUrl = await downloadProviderAsset(task.fileUrl, signal);
  throwIfAborted(signal);
  const extension = task.fileFormat || 'mp4';
  return {
    content: '视频生成完成',
    asset: {
      id: createId('asset'),
      name: `${node.title}-${Date.now()}.${extension}`,
      kind: 'video',
      mimeType: extension === 'webm' ? 'video/webm' : 'video/mp4',
      dataUrl,
      size: 0,
      createdAt: Date.now(),
    },
    provider: task.provider ?? provider,
    providerTaskId: task.taskId,
    apiBaseUrl: task.baseUrl,
    toast: `${node.title}视频生成完成。`,
  } satisfies CanvasNodeExecutionResult;
};

const execute3DNode: CanvasNodeExecutor = async ({
  node,
  signal,
  inputAssets = [],
  onProgress,
  onProviderTask,
}) => {
  const runtime = resolveGenerationRuntime('3D', node.model);
  if (!runtime.apiKey.trim() || !runtime.baseUrl.trim()) return null;
  const capability = threeDProviderCapability(runtime.modelConfig);
  const images = inputAssets
    .filter((asset) => asset.kind === 'image')
    .map((asset) => asset.dataUrl)
    .slice(0, 4);
  onProgress?.('提交 3D 生成任务');
  if (capability === 'tripo') {
    const settings = normalizeTripoSettings(node.tripo?.settings);
    const task = await runTripoGeneration({
      baseUrl: runtime.baseUrl,
      apiKey: runtime.apiKey,
      modelName: runtime.model,
      prompt: node.prompt || node.content || node.title,
      images,
      mode: settings.mode,
      settings,
      signal,
    });
    onProviderTask?.(task.taskId, task.apiBaseUrl, 'tripo');
    onProgress?.('下载 3D 模型');
    const downloadedDataUrl = await downloadProviderAsset(task.fileUrl, signal);
    const model = await normalizeTripoModelDataUrl({
      dataUrl: downloadedDataUrl,
      preferredFormat: task.fileformat,
      sourceUrl: task.fileUrl,
    });
    return {
      content: 'Tripo 3D 模型生成完成',
      asset: {
        id: createId('asset'),
        name: `${node.title}-${Date.now()}.${model.extension}`,
        kind: '3d',
        mimeType:
          model.extension === 'gltf'
            ? 'model/gltf+json'
            : model.extension === 'glb'
              ? 'model/gltf-binary'
              : 'application/octet-stream',
        dataUrl: model.dataUrl,
        size: 0,
        createdAt: Date.now(),
      },
      provider: 'tripo',
      providerTaskId: task.taskId,
      apiBaseUrl: task.apiBaseUrl,
      tripo: {
        ...node.tripo,
        settings,
        sourceTaskId: task.taskId,
        segmentTaskId: undefined,
        lastOperation: undefined,
      },
      toast: `${node.title}Tripo 3D 模型生成完成。`,
    } satisfies CanvasNodeExecutionResult;
  }
  const task = await runByteDanceTask({
    kind: '3d',
    baseUrl: runtime.baseUrl,
    apiKey: runtime.apiKey,
    model: runtime.model,
    prompt: node.prompt || node.content || node.title,
    images,
    parameters: {
      subdivisionlevel: node.generation?.subdivisionLevel ?? 'medium',
      fileformat: node.generation?.fileFormat ?? 'glb',
    },
    signal,
    onProgress,
    onTaskCreated: onProviderTask,
  });
  if (!task.fileUrl) throw new Error('3D 任务完成但没有返回模型地址');
  onProgress?.('下载 3D 模型');
  const dataUrl = await downloadProviderAsset(task.fileUrl, signal);
  throwIfAborted(signal);
  const extension = task.fileFormat || 'glb';
  return {
    content: '3D 模型生成完成',
    asset: {
      id: createId('asset'),
      name: `${node.title}-${Date.now()}.${extension}`,
      kind: '3d',
      mimeType:
        extension === 'gltf' ? 'model/gltf+json' : 'model/gltf-binary',
      dataUrl,
      size: 0,
      createdAt: Date.now(),
    },
    provider: runtime.byteDanceModel ? 'bytedance' : runtime.modelConfig?.provider,
    providerTaskId: task.taskId,
    apiBaseUrl: task.baseUrl,
    toast: `${node.title}3D 模型生成完成。`,
  } satisfies CanvasNodeExecutionResult;
};

const executeAudioNode: CanvasNodeExecutor = async ({
  node,
  signal,
  inputAssets = [],
  onProgress,
  onProviderTask,
}) => {
  const runtime = resolveGenerationRuntime('Audio', node.model);
  if (!runtime.apiKey.trim() || !runtime.baseUrl.trim()) return null;
  const capability = audioProviderCapability(runtime.modelConfig);
  let audioUrl: string;
  let providerTaskId: string | undefined;
  let apiBaseUrl = runtime.baseUrl;
  let provider = runtime.byteDanceModel
    ? 'bytedance'
    : runtime.modelConfig?.provider;
  if (capability === 'separation') {
    const source = inputAssets.find(
      (asset) => asset.kind === 'audio' || asset.kind === 'video',
    );
    if (!source) throw new Error('音频分离需要连接音频或视频输入节点');
    const workflow = useWorkflowAppStore.getState();
    const key = runningHubActiveKey(workflow.runningHubWorkflowConfig).key.trim();
    if (!key) throw new Error('RunningHUB API Key 未配置');
    const hubBaseUrl = runningHubBaseUrl(
      workflow.runningHubWorkflowConfig.activeSite,
    );
    const mode = /background/i.test(runtime.model)
      ? 'background'
      : 'vocals';
    onProgress?.('提交 RunningHUB 音频分离任务');
    const task = await separateAudioWithRunningHub({
      baseUrl: hubBaseUrl,
      apiKey: key,
      sourceUrl: source.dataUrl,
      mode,
      signal,
    });
    providerTaskId = task.taskId;
    apiBaseUrl = task.apiBaseUrl;
    provider = 'runninghub';
    onProviderTask?.(task.taskId, task.apiBaseUrl, 'runninghub');
    onProgress?.('下载音频分离结果');
    audioUrl = await downloadProviderAsset(task.audioUrl, signal);
  } else if (runtime.byteDanceModel) {
    onProgress?.('提交音频生成任务');
    const task = await runByteDanceTask({
      kind: 'audio',
      baseUrl: runtime.baseUrl,
      apiKey: runtime.apiKey,
      model: runtime.model,
      prompt: node.prompt || node.content || node.title,
      parameters: {
        ...(node.generation?.voice
          ? { voice: node.generation.voice }
          : {}),
        ...(node.generation?.audioQuality
          ? { quality: node.generation.audioQuality }
          : {}),
      },
      signal,
      onProgress,
      onTaskCreated: onProviderTask,
    });
    if (!task.fileUrl) throw new Error('音频任务完成但没有返回文件地址');
    onProgress?.('下载音频结果');
    audioUrl = await downloadProviderAsset(task.fileUrl, signal);
    providerTaskId = task.taskId;
    apiBaseUrl = task.baseUrl;
  } else if (
    /suno/i.test(runtime.modelConfig?.provider ?? '') ||
    /suno/i.test(runtime.model)
  ) {
    onProgress?.('提交 Suno 音乐任务');
    const task = await runSunoAudioTask({
      baseUrl: runtime.baseUrl,
      apiKey: runtime.apiKey,
      prompt: node.prompt || node.content || node.title,
      title: node.generation?.audioTitle,
      style: node.generation?.audioStyle,
      version: node.generation?.audioVersion ?? '5.5',
      mode: node.generation?.audioMode ?? 'custom',
      instrumental: node.generation?.instrumental,
      signal,
      onProgress,
      onTaskCreated: (taskId) =>
        onProviderTask?.(taskId, runtime.baseUrl, 'suno'),
    });
    onProgress?.('下载 Suno 音频结果');
    audioUrl = await downloadProviderAsset(task.audioUrls[0], signal);
    providerTaskId = task.taskId;
    provider = 'suno';
  } else {
    onProgress?.('提交音频生成请求');
    audioUrl = await requestAudioGeneration(
      {
        baseUrl: runtime.baseUrl,
        apiKey: runtime.apiKey,
        model: runtime.model,
        prompt: node.prompt || node.content || node.title,
        voice: node.generation?.voice,
        quality: node.generation?.audioQuality,
        emotion: node.generation?.audioEmotion,
        version:
          node.generation?.audioProviderVersion ??
          node.generation?.audioVersion,
        stylePreset: node.generation?.audioStylePreset,
        instrumental: node.generation?.instrumental,
        provider: 'auto',
      },
      { signal },
    );
  }
  throwIfAborted(signal);
  return {
    content: '音频生成完成',
    asset: {
      id: createId('asset'),
      name: `${node.title}-${Date.now()}.mp3`,
      kind: 'audio',
      mimeType: 'audio/mpeg',
      dataUrl: audioUrl,
      size: 0,
      createdAt: Date.now(),
    },
    provider,
    providerTaskId,
    apiBaseUrl,
    toast: `${node.title}音频生成完成。`,
  } satisfies CanvasNodeExecutionResult;
};

const EXECUTORS: Partial<Record<CanvasNodeType, CanvasNodeExecutor>> = {
  text: executeTextNode,
  'image-gen': executeImageNode,
  'video-gen': executeVideoNode,
  'audio-gen': executeAudioNode,
  '3d-gen': execute3DNode,
};

export async function executeTripoNodePostProcess({
  node,
  operation,
  signal,
  inputAssets = [],
  onProviderTask,
}: {
  node: CanvasNode;
  operation: TripoPostProcessOperation;
  signal: AbortSignal;
  inputAssets?: AssetItem[];
  onProviderTask?: (
    taskId: string,
    baseUrl: string,
    provider?: string,
  ) => void;
}) {
  const runtime = resolveGenerationRuntime('3D', node.model);
  if (threeDProviderCapability(runtime.modelConfig) !== 'tripo') return null;
  if (!runtime.apiKey.trim() || !runtime.baseUrl.trim()) {
    throw new Error('缺少 Tripo API Key 或 Base URL');
  }
  const sourceTaskId = node.tripo?.sourceTaskId?.trim();
  if (!sourceTaskId) throw new Error('请先完成一次 Tripo 模型生成');
  const settings = normalizeTripoSettings(node.tripo?.settings);
  const refImage = inputAssets.find((asset) => asset.kind === 'image')?.dataUrl;
  const task = await runTripoPostProcess({
    baseUrl: runtime.baseUrl,
    apiKey: runtime.apiKey,
    modelName: runtime.model,
    sourceTaskId,
    segmentTaskId: node.tripo?.segmentTaskId,
    operation,
    refImage,
    settings,
    signal,
  });
  onProviderTask?.(task.taskId, task.apiBaseUrl, 'tripo');
  throwIfAborted(signal);
  const downloadedDataUrl = await downloadProviderAsset(task.fileUrl, signal);
  throwIfAborted(signal);
  const model = await normalizeTripoModelDataUrl({
    dataUrl: downloadedDataUrl,
    preferredFormat: task.fileformat,
    sourceUrl: task.fileUrl,
  });
  const extension = model.extension;
  const isTextModel = extension === 'gltf';
  return {
    content:
      operation === 'segment'
        ? 'Tripo 网格分割完成'
        : operation === 'complete'
          ? 'Tripo 网格补全完成'
          : operation === 'decimate'
            ? 'Tripo 网格减面完成'
            : operation === 'convert'
              ? 'Tripo 格式转换完成'
              : 'Tripo 贴图生成完成',
    asset: {
      id: createId('asset'),
      name: `${node.title}-tripo-${operation}-${Date.now()}.${extension}`,
      kind: '3d' as const,
      mimeType: isTextModel
        ? 'model/gltf+json'
        : extension === 'glb'
          ? 'model/gltf-binary'
          : 'application/octet-stream',
      dataUrl: model.dataUrl,
      size: 0,
      createdAt: Date.now(),
    },
    provider: 'tripo',
    providerTaskId: task.taskId,
    apiBaseUrl: task.apiBaseUrl,
    tripo: {
      ...node.tripo,
      settings,
      sourceTaskId: task.taskId,
      segmentTaskId:
        operation === 'segment' ? task.taskId : node.tripo?.segmentTaskId,
      lastOperation: operation,
    },
    toast: `${node.title} ${operation} 后处理完成。`,
  } satisfies CanvasNodeExecutionResult;
}

export async function executeCanvasNode({
  node,
  selectedModel,
  operation,
  signal,
  inputAssets,
  onProgress,
  onProviderTask,
}: CanvasNodeExecutionContext) {
  const executor = EXECUTORS[node.type];
  const result = executor
    ? await executor({
        node,
        selectedModel,
        operation,
        signal,
        inputAssets,
        onProgress,
        onProviderTask,
      })
    : null;
  if (result) return result;

  await wait(1100, signal);
  throwIfAborted(signal);
  return {
    content:
      node.type === 'text'
        ? node.prompt ||
          node.content ||
          '这是本地模拟生成的文本结果。配置 API 密钥后可调用真实模型。'
        : `${node.title}已完成模拟生成。`,
    toast: `${node.title}执行完成。`,
  } satisfies CanvasNodeExecutionResult;
}
