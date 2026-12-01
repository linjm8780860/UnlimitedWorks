import defaults from '@/data/app.default.json';
import type {
  ApiChannelId,
  BaseUrlPreset,
  RunningHubWorkflowConfig,
  WorkflowApp,
  WorkflowCategory,
  ModelMediaUploadMode,
} from '@/lib/types';
import type { ChatApiFormat } from '@/lib/api';
import type { ResponsesStoreMode } from '@/lib/api';

export type ModelConfig = {
  id: string;
  provider: string;
  displayName: string;
  modelName: string;
  type: string;
  key?: string;
  url?: string;
  useGlobalBaseUrl?: boolean;
  hidden?: boolean;
  settingsHidden?: boolean;
  durations?: string[];
  resolutions?: string[];
  channelAlias?: string;
  channelId?: ApiChannelId;
  rhChannel?: 'standard' | 'official' | 'official-ultra';
  source?: 'built-in' | 'catalog';
  catalogBaseUrl?: string;
  chatApiFormat?: ChatApiFormat;
  contextWindowTokens?: number;
  maxOutputTokens?: number;
  responsesStore?: 'auto' | 'on' | 'off';
  geminiChatApiFormat?: 'native' | 'openai-compat';
  mediaUploadMode?: ModelMediaUploadMode;
  gptImageUploadMode?: ModelMediaUploadMode;
  prismMediaUploadMode?: ModelMediaUploadMode;
  deepseekMediaUploadMode?: ModelMediaUploadMode;
  volcengineChatMediaUploadMode?: ModelMediaUploadMode;
  topazImageUploadMode?: ModelMediaUploadMode;
  topazVideoUploadMode?: ModelMediaUploadMode;
  volcengineImageEnhanceUploadMode?: ModelMediaUploadMode;
  comflyMediaUploadMode?: ModelMediaUploadMode;
  seedanceImageUploadMode?: ModelMediaUploadMode;
  seedreamImageUploadMode?: ModelMediaUploadMode;
  omniMediaUploadMode?: ModelMediaUploadMode;
  audioSeparationMediaUploadMode?: ModelMediaUploadMode;
};

type DefaultsShape = {
  apiConfigs: ModelConfig[];
  providerOrder?: string[];
  baseUrlPresets?: BaseUrlPreset[];
  workflowApiKeys?: Record<string, string>;
  runningHubWorkflowConfig?: RunningHubWorkflowConfig;
  workflowApps: WorkflowApp[];
  workflowCategories: WorkflowCategory[];
};

export const appDefaults = defaults as unknown as DefaultsShape;

export const modelCatalog = appDefaults.apiConfigs.filter((model) => !model.hidden);

export const baseUrlPresets = (appDefaults.baseUrlPresets ?? []).filter(
  (preset) => !('devOnly' in preset && preset.devOnly),
);

const providerLabels: Record<string, string> = {
  'GPT Image 2': 'OpenAI',
  'OpenAI': 'OpenAI',
  'Google Veo 3.1': 'Google',
  'Google Veo 3.1 Fast': 'Google',
  'Google Veo 3.1 Pro': 'Google',
  'Google Omni Flash': 'Google',
  'DeepSeek Flash': 'DeepSeek',
  'ByteDance Seedance 2.5': 'ByteDance',
  'Volcengine Doubao Audio': 'ByteDance',
  'Volcengine Doubao Seed 2.1 Pro': 'ByteDance',
  'Volcengine Doubao Seed 2.1 Turbo': 'ByteDance',
  'Volcengine Doubao Seed Evolving': 'ByteDance',
  'Volcengine Seedream 5.0': 'ByteDance',
  'Volcengine Seedream 5.0 Pro': 'ByteDance',
  'Volcengine Seedream 5.0 Flash': 'ByteDance',
  'Volcengine Seedream 4.5': 'ByteDance',
  'Volcengine Seedream 4.0': 'ByteDance',
  'Volcengine Seedance 1.5 Pro': 'ByteDance',
  'Volcengine Seedance 2.0': 'ByteDance',
  'Volcengine Seedance 2.0 Fast': 'ByteDance',
  'Volcengine Seedance 2.0 Mini': 'ByteDance',
  'Volcengine Seed3D': 'ByteDance',
  'Xiaomi MiMo V2.5 Pro': 'Xiaomi',
  'Xiaomi MiMo V2.5': 'Xiaomi',
  'Xiaomi MiMo V2 Flash': 'Xiaomi',
  'Xiaomi MiMo V2 TTS': 'Xiaomi',
  'Xiaomi MiMo V2.5 TTS': 'Xiaomi',
  'Xiaomi MiMo V2.5 TTS VoiceDesign': 'Xiaomi',
  'Xiaomi MiMo V2.5 TTS VoiceClone': 'Xiaomi',
  'Kuaishou Kling': 'Kuaishou',
  'MiniMax TTS': 'MiniMax',
  'Grok Imagine Video 1.5': 'xAI',
  'Grok Imagine Video 1.0': 'xAI',
  'Kimi': 'Kimi',
  'Zhipu GLM': '智谱',
  'Alibaba Wan': 'Alibaba',
  'Alibaba Qwen Image': 'Alibaba',
  'Alibaba': 'Alibaba',
};

export function generalProvider(provider: string) {
  if (providerLabels[provider]) return providerLabels[provider];
  if (provider.startsWith('Claude')) return 'Anthropic';
  if (provider.startsWith('GPT')) return 'OpenAI';
  if (provider.startsWith('Gemini') || provider.startsWith('Google')) return 'Google';
  if (provider.startsWith('Grok')) return 'xAI';
  if (provider.startsWith('DeepSeek')) return 'DeepSeek';
  if (provider.startsWith('Kimi')) return 'Kimi';
  if (provider.startsWith('Kuaishou')) return 'Kuaishou';
  if (provider.startsWith('Xiaomi')) return 'Xiaomi';
  if (provider.startsWith('MiniMax')) return 'MiniMax';
  if (provider.startsWith('Volcengine') || provider.startsWith('ByteDance')) return 'ByteDance';
  if (provider.startsWith('Alibaba')) return 'Alibaba';
  return provider;
}

export function apiConfigProviderGroup(provider: string) {
  const value = provider.trim().toLowerCase();
  if (
    value.includes('gemini') ||
    value.includes('google') ||
    value.includes('veo') ||
    value.includes('nano banana') ||
    value.includes('nano-banana')
  ) {
    return 'Google';
  }
  if (
    value.includes('gpt') ||
    value.includes('openai') ||
    value.includes('sora') ||
    value.includes('dall')
  ) {
    return 'OpenAI';
  }
  if (value.includes('minimax') || value.includes('hailuo')) {
    return 'MiniMax';
  }
  if (
    value.includes('alibaba') ||
    value.includes('阿里巴巴') ||
    value.includes('wan') ||
    value.includes('qwen') ||
    value.includes('万相') ||
    value.includes('通义') ||
    value.includes('happyhorse')
  ) {
    return '阿里巴巴';
  }
  if (
    value.includes('volcengine') ||
    value.includes('火山引擎') ||
    value.includes('doubao') ||
    value.includes('seedream') ||
    value.includes('seedance')
  ) {
    return '火山引擎';
  }
  if (value.includes('hyper3d') || value.includes('影眸')) {
    return '影眸科技';
  }
  if (value.includes('tripo')) return 'Tripo';
  if (value.includes('midjourney') || value.includes('mj')) {
    return 'Midjourney';
  }
  if (value.includes('grok')) return 'Grok';
  if (value.includes('glm') || value.includes('zhipu')) return '智谱';
  if (value.includes('deepseek')) return 'DeepSeek';
  if (value.includes('claude') || value.includes('anthropic')) {
    return 'Claude';
  }
  if (value.includes('flux')) return 'Flux';
  if (value.includes('topaz')) return 'Topaz';
  if (value.includes('suno')) return 'Suno';
  if (value.includes('runninghub') || value === 'rh') {
    return 'RunningHUB';
  }
  if (
    value.includes('kling') ||
    value.includes('kuaishou') ||
    value.includes('快手')
  ) {
    return 'Kuaishou';
  }
  if (value.includes('grsai')) return 'Grsai';
  if (value.includes('mimo') || value.includes('xiaomi')) {
    return 'Xiaomi MiMo';
  }
  if (value.includes('kimi') || value.includes('moonshot')) return 'Kimi';
  return 'Other';
}

export function apiConfigProviderIcon(providerOrGroup: string) {
  const group = apiConfigProviderGroup(providerOrGroup);
  const icons: Record<string, string> = {
    OpenAI: '/icons/providers/openai.svg',
    Google: '/icons/providers/google.svg',
    MiniMax: '/icons/providers/minimax.svg',
    阿里巴巴: '/icons/providers/alibaba-color.svg',
    火山引擎: '/icons/providers/volcengine.svg',
    影眸科技: '/icons/providers/yingmou.png',
    Tripo: '/icons/providers/tripo-color.svg',
    Midjourney: '/icons/providers/midjourney.svg',
    Grok: '/icons/providers/grok.svg',
    智谱: '/icons/providers/zhipu.avif',
    DeepSeek: '/icons/providers/deepseek.svg',
    Claude: '/icons/providers/claude.svg',
    Flux: '/icons/providers/flux.svg',
    Topaz: '/icons/providers/topazlabs.svg',
    Suno: '/icons/providers/suno.svg',
    RunningHUB: '/icons/providers/runninghub2.png',
    Kuaishou: '/icons/providers/kling.svg',
    Grsai: '/icons/providers/grsai.png',
    'Xiaomi MiMo': '/icons/providers/xiaomimimo.svg',
    Kimi: '/icons/providers/kimi.svg',
  };
  return icons[group] ?? '/icons/providers/uw.png';
}

export type ChatModel = {
  id: string;
  name: string;
  provider: string;
  modelName: string;
  channelAlias?: string;
  channelId?: ApiChannelId;
  source?: ModelConfig['source'];
  chatApiFormat: ChatApiFormat;
  contextWindowTokens?: number;
  maxOutputTokens?: number;
  responsesStore: ResponsesStoreMode;
  geminiChatApiFormat?: 'native' | 'openai-compat';
};

export function buildChatModels(
  configs: ModelConfig[] = modelCatalog,
): ChatModel[] {
  return configs
    .filter((model) => model.type === 'Text' || model.type === 'Chat')
    .map((model) => ({
      id: model.id,
      name: model.displayName,
      provider: generalProvider(model.provider),
      modelName: model.modelName,
      channelAlias: model.channelAlias,
      channelId: model.channelId,
      source: model.source,
      chatApiFormat: model.chatApiFormat ?? 'chat-completions',
      contextWindowTokens: model.contextWindowTokens,
      maxOutputTokens: model.maxOutputTokens,
      responsesStore:
        model.responsesStore === 'on' ||
        model.responsesStore === 'off'
          ? model.responsesStore
          : 'auto',
      geminiChatApiFormat: model.geminiChatApiFormat,
    }));
}

export const chatModels = buildChatModels();

const providerOrder = [
  'DeepSeek',
  'OpenAI',
  'Google',
  'ByteDance',
  '智谱',
  'Kimi',
  'Anthropic',
  'Xiaomi',
  'MiniMax',
  'xAI',
];

export function buildChatProviders(configs: ModelConfig[] = modelCatalog) {
  const models = buildChatModels(configs);
  const discoveredProviders = Array.from(
    new Set(models.map((model) => model.provider)),
  ).filter((provider) => !providerOrder.includes(provider));
  return [...providerOrder, ...discoveredProviders]
    .map((provider) => ({
      provider,
      models: models.filter((model) => model.provider === provider),
    }))
    .filter((item) => item.models.length > 0);
}

export const chatProviders = buildChatProviders();

export const imageModels = modelCatalog.filter((model) => model.type === 'Image');
export const videoModels = modelCatalog.filter((model) => model.type === 'Video');
export const audioModels = modelCatalog.filter((model) => model.type === 'Audio');

export const pluginMarket = [
  {
    id: 'video-processing',
    name: '视频处理',
    version: '1.0.0',
    description:
      '为视频预检、视频分析与转码提供 ffmpeg 与 ffprobe；未安装时可在插件页或首次使用时下载。',
    tags: ['Video', 'FFmpeg', '官方'],
  },
  {
    id: 'doubao-search',
    name: '豆包搜索',
    version: '1.0.0',
    description:
      '火山引擎豆包搜索（原联网搜索 / SearchInfinity）。支持网页与图片搜索、Global / Custom 版本、主备 Key 回退；Custom 网页支持时间范围与权威筛选。',
    tags: ['联网搜索', '搜索', '火山引擎'],
  },
  {
    id: 'subagent',
    name: '子智能体',
    version: '0.1.0',
    description: '设置子智能体的递归层级、数量和模型。',
    tags: ['Agent', 'Subagent', '官方'],
  },
  {
    id: 'terminal',
    name: '终端',
    version: '0.1.0',
    description: '限制每条命令最多能跑多久、最多输出多少内容。',
    tags: ['Terminal', 'Shell', '官方'],
  },
  {
    id: 'agent-loop',
    name: 'Agent 循环',
    version: '0.1.0',
    description: '控制 Agent 派发工具调用的方式。',
    tags: ['Agent', 'Loop', 'Tools'],
  },
  {
    id: 'auto-review',
    name: 'Auto review',
    version: '0.2.0',
    description: '提供自动审查权限模式，由模型在每次工具调用前判断是否授权。',
    tags: ['Permission', 'Authorization', '官方'],
  },
  {
    id: 'schedule',
    name: '自动化任务',
    version: '0.1.0',
    description: '按设定的时间或周期，在会话中自动执行任务。',
    tags: ['Schedule', 'Cron', '官方'],
  },
  {
    id: 'agent-team',
    name: '智能体团队',
    version: '0.2.0',
    description: '启用团队协作、团队工具、成员列表和共享任务看板。',
    tags: ['Agent', 'Team', '官方'],
  },
  {
    id: 'web-search',
    name: '网页搜索',
    version: '0.1.0',
    description: '设置 DeepSeek 的搜索提供方。',
    tags: ['搜索', 'Search', '官方'],
  },
  {
    id: 'voice-input',
    name: '语音输入',
    version: '0.2.0',
    description: '在本机使用 SenseVoice 转写录音，首次使用需安装依赖。',
    tags: ['Voice', 'Speech', '官方'],
  },
] as const;
