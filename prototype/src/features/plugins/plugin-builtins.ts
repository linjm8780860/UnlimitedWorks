import type {
  AutomationType,
  PluginCapability,
  PluginSettingDescriptor,
  PluginToolDescriptor,
} from '@/lib/types';
import { requestChatTurn } from '@/lib/api';
import { resolveChatRuntimeConfig } from '@/features/chat/chat-service';
import { useChatStore } from '@/features/chat/chat-store';
import {
  normalizeAgentTeamStatus,
  useAgentTeamStore,
} from './agent-team-store';
import { createAgentTeamTaskAutomation } from './agent-team-automation';
import { usePluginsStore } from './plugins-store';
import { getMissingPluginCapabilities } from './plugin-permissions-store';
import { getPluginSettingsSnapshot } from './plugin-settings-store';

const AUTOMATION_TYPES: AutomationType[] = [
  'after',
  'every',
  'daily',
  'weekly',
  'cron',
];
const LEGACY_AUTOMATION_TYPES = ['once', 'interval'] as const;

function stringArrayArgument(value: unknown, label: string) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`);
  if (value.some((item) => typeof item !== 'string')) {
    throw new Error(`${label} must contain only strings`);
  }
  return Array.from(new Set(value as string[]));
}

const teamTaskCreateSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    description: { type: 'string' },
    assignee: { type: 'string' },
    ownerId: { type: 'string' },
    status: {
      type: 'string',
      enum: ['todo', 'in-progress', 'blocked', 'done'],
    },
    dependencies: {
      type: 'array',
      items: { type: 'string' },
      description: 'Task IDs that must be completed first.',
    },
    writeScopes: {
      type: 'array',
      items: { type: 'string' },
      description: 'Workspace paths or resources this task may write.',
    },
    sessionId: { type: 'string' },
  },
  required: ['title'],
  additionalProperties: false,
};

const teamTaskClaimSchema = {
  type: 'object',
  properties: {
    task_id: { type: 'string' },
    owner_id: { type: 'string' },
  },
  required: ['task_id', 'owner_id'],
  additionalProperties: false,
};

const teamTaskCompleteSchema = {
  type: 'object',
  properties: {
    task_id: { type: 'string' },
  },
  required: ['task_id'],
  additionalProperties: false,
};

const videoInputSchema = {
  type: 'object',
  properties: {
    dataUrl: {
      type: 'string',
      description: 'Base64 video Data URL (MP4, WebM, MOV, or MKV).',
    },
  },
  required: ['dataUrl'],
  additionalProperties: false,
};

const webSearchInputSchema = {
  type: 'object',
  properties: {
    query: {
      type: 'string',
      description: 'Search query, 1-100 characters.',
    },
    result_count: {
      type: 'number',
      description:
        'Result count. Global supports up to 20; Custom web up to 50 and Custom image up to 5.',
    },
    type: {
      type: 'string',
      enum: ['web', 'image'],
      description: 'Search media type. Defaults to web.',
    },
    time_range: {
      type: 'string',
      description:
        'Custom only: OneDay, OneWeek, OneMonth, OneYear, or YYYY-MM-DD..YYYY-MM-DD.',
    },
    auth_level: {
      type: 'number',
      description:
        'Custom web only: 1 restricts results to authoritative sources.',
    },
    query_rewrite: {
      type: 'boolean',
      description: 'Custom only: request query rewriting.',
    },
  },
  required: ['query'],
  additionalProperties: false,
};

const webFetchInputSchema = {
  type: 'object',
  properties: {
    url: {
      type: 'string',
      description: 'Full public http/https URL to read.',
    },
    start_char: {
      type: 'number',
      description: 'Start character offset, default 0.',
    },
    max_chars: {
      type: 'number',
      description: 'Maximum returned characters, default 1,000,000.',
    },
  },
  required: ['url'],
  additionalProperties: false,
};

const BUILTIN_TOOLS: Record<string, PluginToolDescriptor[]> = {
  'video-processing': [
    {
      name: 'probe_video',
      description: 'Inspect video/audio streams, duration, and media metadata.',
      inputSchema: videoInputSchema,
      handler: 'builtin:probe_video',
    },
    {
      name: 'extract_video_frame',
      description: 'Extract a PNG frame at the requested timestamp.',
      inputSchema: {
        type: 'object',
        properties: {
          ...videoInputSchema.properties,
          timestamp: {
            type: 'number',
            description: 'Frame timestamp in seconds.',
          },
        },
        required: ['dataUrl'],
        additionalProperties: false,
      },
      handler: 'builtin:extract_video_frame',
    },
  ],
  'doubao-search': [
    {
      name: 'web_search',
      description:
        'Search Doubao web or image sources and return ranked URLs and snippets.',
      inputSchema: webSearchInputSchema,
      handler: 'builtin:doubao_web_search',
    },
    {
      name: 'web_fetch',
      description:
        'Read a public URL directly and return bounded text with continuation metadata.',
      inputSchema: webFetchInputSchema,
      handler: 'builtin:web_fetch',
    },
  ],
  'web-search': [
    {
      name: 'web_search',
      description:
        'Search through the configured provider and return ranked URLs and snippets.',
      inputSchema: webSearchInputSchema,
      handler: 'builtin:web_search',
    },
  ],
  'voice-input': [
    {
      name: 'transcribe_audio',
      description:
        'Transcribe a base64 audio Data URL through the configured speech endpoint.',
      inputSchema: {
        type: 'object',
        properties: {
          audioDataUrl: {
            type: 'string',
            description: 'Base64 audio Data URL.',
          },
          language: {
            type: 'string',
            description: 'Optional language hint.',
          },
        },
        required: ['audioDataUrl'],
        additionalProperties: false,
      },
      handler: 'builtin:transcribe_audio',
    },
  ],
  terminal: [
    {
      name: 'run_terminal_command',
      description:
        'Run an allowlisted development command without a shell inside the workspace.',
      inputSchema: {
        type: 'object',
        properties: {
          program: {
            type: 'string',
            description:
              'Allowlisted program: pwd, ls, rg, wc, uname, ffprobe, or read-only git.',
          },
          args: {
            type: 'array',
            items: { type: 'string' },
            description: 'Command arguments.',
          },
        },
        required: ['program'],
        additionalProperties: false,
      },
      handler: 'builtin:run_terminal_command',
    },
  ],
  'agent-loop': [],
  'auto-review': [],
  'agent-team': [
    {
      name: 'team_create_task',
      description: 'Create a task on the shared agent team board.',
      inputSchema: teamTaskCreateSchema,
      handler: 'builtin:team_create_task',
    },
    {
      name: 'team_list_tasks',
      description: 'List shared agent team tasks, optionally filtered by status.',
      inputSchema: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['todo', 'in-progress', 'blocked', 'done'],
          },
        },
        additionalProperties: false,
      },
      handler: 'builtin:team_list_tasks',
    },
    {
      name: 'team_update_task',
      description: 'Update a shared task status, assignee, title, or description.',
      inputSchema: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          assignee: { type: 'string' },
          status: {
            type: 'string',
            enum: ['todo', 'in-progress', 'blocked', 'done'],
          },
          dependencies: {
            type: 'array',
            items: { type: 'string' },
            description: 'Replacement task dependency IDs.',
          },
          writeScopes: {
            type: 'array',
            items: { type: 'string' },
            description: 'Replacement workspace write scopes.',
          },
        },
        required: ['taskId'],
        additionalProperties: false,
      },
      handler: 'builtin:team_update_task',
    },
    {
      name: 'team_create_automation',
      description:
        'Create or return an automation linked to an existing team task.',
      inputSchema: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          title: { type: 'string' },
          kind: {
            type: 'string',
            enum: AUTOMATION_TYPES,
            description: 'Reference automation schedule kind.',
          },
          type: {
            type: 'string',
            enum: ['once', 'interval', ...AUTOMATION_TYPES],
            description: 'Legacy schedule alias retained for compatibility.',
          },
          expression: {
            type: 'string',
            description:
              'Delay seconds, interval, HH:mm, weekly schedule, or cron expression.',
          },
          content: {
            type: 'string',
            description: 'Prompt content delivered to the conversation.',
          },
        },
        required: ['taskId'],
        additionalProperties: false,
      },
      handler: 'builtin:team_create_automation',
    },
    {
      name: 'team_task_create',
      description:
        'Create a shared task using the reference agent-team tool contract.',
      inputSchema: teamTaskCreateSchema,
      handler: 'builtin:team_task_create',
    },
    {
      name: 'team_task_claim',
      description:
        'Claim a ready shared task and assign it to the requesting owner.',
      inputSchema: teamTaskClaimSchema,
      handler: 'builtin:team_task_claim',
    },
    {
      name: 'team_task_complete',
      description: 'Mark a shared task complete.',
      inputSchema: teamTaskCompleteSchema,
      handler: 'builtin:team_task_complete',
    },
    {
      name: 'team_task_list',
      description: 'List shared tasks with status, owners, and dependencies.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      handler: 'builtin:team_task_list',
    },
  ],
  subagent: [
    {
      name: 'spawn_subagent',
      description:
        'Run a one-shot subagent completion with a dedicated system prompt and no tools.',
      inputSchema: {
        type: 'object',
        properties: {
          task: {
            type: 'string',
            description: 'Focused task or question for the subagent.',
          },
          context: {
            type: 'string',
            description: 'Optional bounded context for the task.',
          },
        },
        required: ['task'],
        additionalProperties: false,
      },
      handler: 'builtin:spawn_subagent',
    },
  ],
};

const BUILTIN_SETTINGS: Record<string, PluginSettingDescriptor[]> = {
  schedule: [
    {
      id: 'enabled',
      label: '启用自动化任务',
      description: '允许计划任务轮询并把到点提示词送入会话。',
      kind: 'boolean',
      defaultValue: true,
    },
    {
      id: 'maxItems',
      label: '最大计划数',
      description: '保留最近计划数量，范围 1-50。',
      kind: 'number',
      defaultValue: 20,
    },
  ],
  'web-search': [
    {
      id: 'provider',
      label: '搜索提供方',
      description: '选择 Agent 联网搜索使用的提供方；凭据请在豆包搜索插件中配置。',
      kind: 'select',
      defaultValue: 'byted',
      options: [
        { value: 'byted', label: '豆包搜索' },
        { value: 'off', label: '关闭' },
      ],
    },
  ],
  'doubao-search': [
    {
      id: 'primaryKey',
      label: '主 API Key',
      description: '火山引擎豆包搜索主 Key，支持 Global 或 Custom 版本。',
      kind: 'text',
      defaultValue: '',
    },
    {
      id: 'fallbackKey',
      label: '备用 API Key',
      description: '主 Key 失败时尝试的备用 Key。',
      kind: 'text',
      defaultValue: '',
    },
    {
      id: 'edition',
      label: '搜索版本',
      description: 'Global 或 Custom；Custom 支持时间范围、权威筛选和改写。',
      kind: 'select',
      defaultValue: 'global',
      options: [
        { value: 'global', label: 'Global' },
        { value: 'custom', label: 'Custom' },
      ],
    },
    {
      id: 'trafficTag',
      label: '流量标签',
      description: '可选，作为 X-Traffic-Tag 请求头发送。',
      kind: 'text',
      defaultValue: 'skill_web_search_common',
    },
  ],
  'voice-input': [
    {
      id: 'endpoint',
      label: '转写服务地址',
      description: '接收 multipart 音频并返回 text/transcript 的 HTTP 端点。',
      kind: 'text',
      defaultValue: '',
    },
    {
      id: 'apiKey',
      label: 'API Key',
      description: '可选，作为 Authorization: Bearer 发送。',
      kind: 'text',
      defaultValue: '',
    },
    {
      id: 'language',
      label: '识别语言',
      kind: 'select',
      defaultValue: 'auto',
      options: [
        { value: 'auto', label: '自动识别' },
        { value: 'zh', label: '中文' },
        { value: 'en', label: '英语' },
        { value: 'ja', label: '日语' },
      ],
    },
  ],
  terminal: [
    {
      id: 'timeoutMs',
      label: '命令超时',
      description: '范围 1000-30000 毫秒。',
      kind: 'number',
      defaultValue: 15_000,
    },
    {
      id: 'maxOutputBytes',
      label: '最大输出',
      description: '范围 4096-524288 bytes。',
      kind: 'number',
      defaultValue: 131_072,
    },
  ],
  'agent-loop': [
    {
      id: 'maxToolRounds',
      label: '最大工具循环',
      description: '单轮请求中最多允许的模型/工具往返次数，范围 1-12。',
      kind: 'number',
      defaultValue: 4,
    },
    {
      id: 'maxConsecutiveToolFailures',
      label: '连续工具失败上限',
      description: '连续失败达到该值时停止继续调用工具，范围 1-6。',
      kind: 'number',
      defaultValue: 2,
    },
  ],
  'auto-review': [
    {
      id: 'strictReview',
      label: '严格审查',
      description: '开启后优先拒绝高风险或不确定的工具调用。',
      kind: 'boolean',
      defaultValue: true,
    },
    {
      id: 'model',
      label: '审查模型',
      description: '留空时使用当前 Chat 模型。',
      kind: 'text',
      defaultValue: '',
    },
  ],
  'agent-team': [
    {
      id: 'shareTasks',
      label: '共享任务',
      description: '允许团队会话共享任务看板和依赖状态。',
      kind: 'boolean',
      defaultValue: true,
    },
    {
      id: 'maxMembers',
      label: '最大成员数',
      description: '会话头团队成员上限，范围 1-16。',
      kind: 'number',
      defaultValue: 8,
    },
    {
      id: 'maxTasks',
      label: '最大任务数',
      description: '保留最近任务数量，范围 1-200。',
      kind: 'number',
      defaultValue: 100,
    },
    {
      id: 'defaultAssignee',
      label: '默认成员',
      description: '创建任务时未指定成员则使用该名称。',
      kind: 'text',
      defaultValue: 'Unassigned',
    },
  ],
  subagent: [
    {
      id: 'model',
      label: '子智能体模型',
      description: '留空时继承当前 Chat 模型；可填写模型名称或 ID。',
      kind: 'text',
      defaultValue: '',
    },
    {
      id: 'systemPrompt',
      label: '子智能体 System Prompt',
      description: '用于独立子任务，不继承主 Agent 的工具集合。',
      kind: 'text',
      defaultValue:
        '你是 Unlimited Works 的单层子智能体。聚焦给定子任务，独立完成分析并返回可直接使用的结果，不要请求额外工具。',
    },
  ],
};

const BUILTIN_CAPABILITIES: Record<string, PluginCapability[]> = {
  'doubao-search': ['network'],
  terminal: ['terminal'],
};

export function builtinPluginTools(pluginId: string) {
  return BUILTIN_TOOLS[pluginId] ?? [];
}

export function builtinPluginSettings(pluginId: string) {
  return BUILTIN_SETTINGS[pluginId] ?? [];
}

export function builtinPluginCapabilities(pluginId: string) {
  return BUILTIN_CAPABILITIES[pluginId] ?? [];
}

export function hasBuiltinPluginTools(pluginId: string) {
  return builtinPluginTools(pluginId).length > 0;
}

export function isBuiltinPluginRuntimeEnabled(
  pluginId: string,
  settings: Record<string, string | number | boolean>,
) {
  return pluginId !== 'web-search' || settings.provider !== 'off';
}

async function invokeConfiguredWebSearch(
  args: Record<string, unknown>,
  settings: Record<string, string | number | boolean>,
) {
  const provider = settings.provider === 'off' ? 'off' : 'byted';
  if (provider === 'off') {
    throw new Error('联网搜索已关闭');
  }
  const plugins = usePluginsStore.getState().plugins;
  const doubaoPlugin = plugins.find((plugin) => plugin.id === 'doubao-search');
  if (!doubaoPlugin) {
    throw new Error('请先安装豆包搜索插件');
  }
  if (!doubaoPlugin.enabled) {
    throw new Error('豆包搜索插件已停用');
  }
  const missingCapabilities = getMissingPluginCapabilities(doubaoPlugin);
  if (missingCapabilities.length > 0) {
    throw new Error(
      `豆包搜索插件缺少能力：${missingCapabilities.join(', ')}`,
    );
  }
  const doubaoSettings = getPluginSettingsSnapshot(doubaoPlugin);
  const primaryKey =
    typeof doubaoSettings.primaryKey === 'string'
      ? doubaoSettings.primaryKey.trim()
      : '';
  const fallbackKey =
    typeof doubaoSettings.fallbackKey === 'string'
      ? doubaoSettings.fallbackKey.trim()
      : '';
  if (!primaryKey && !fallbackKey) {
    throw new Error('请进入插件 → 豆包搜索配置 API Key');
  }
  const resultCount =
    typeof args.result_count === 'number'
      ? args.result_count
      : typeof args.maxResults === 'number'
        ? args.maxResults
        : 5;
  const response = await fetch('/api/plugins/doubao-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: args.query,
      result_count: resultCount,
      type: args.type,
      time_range: args.time_range,
      auth_level: args.auth_level,
      query_rewrite: args.query_rewrite,
      edition:
        typeof doubaoSettings.edition === 'string'
          ? doubaoSettings.edition
          : 'global',
      trafficTag:
        typeof doubaoSettings.trafficTag === 'string'
          ? doubaoSettings.trafficTag
          : '',
      primaryKey,
      fallbackKey,
    }),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error || `联网搜索失败 (${response.status})`,
    );
  }
  return payload;
}

export async function invokeBuiltinPluginTool(
  pluginId: string,
  toolName: string,
  input: unknown,
  settings: Record<string, string | number | boolean> = {},
) {
  const args =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  if (pluginId === 'web-search' && toolName === 'web_search') {
    return invokeConfiguredWebSearch(args, settings);
  }
  if (pluginId === 'subagent' && toolName === 'spawn_subagent') {
    const task = typeof args.task === 'string' ? args.task.trim() : '';
    if (!task) throw new Error('Subagent task is required');
    const context =
      typeof args.context === 'string' ? args.context.trim() : '';
    if (task.length + context.length > 60_000) {
      throw new Error('Subagent context exceeds the 60,000 character limit');
    }
    const requestedModel =
      typeof settings.model === 'string' ? settings.model.trim() : '';
    const config = resolveChatRuntimeConfig(requestedModel);
    if (!config.apiKey.trim()) {
      throw new Error('Subagent requires a configured Chat API key');
    }
    const systemPrompt =
      typeof settings.systemPrompt === 'string' &&
      settings.systemPrompt.trim()
        ? settings.systemPrompt.trim()
        : '你是 Unlimited Works 的单层子智能体。独立完成给定子任务并返回结果。';
    const turn = await requestChatTurn({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.modelName,
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: context ? `${context}\n\n任务：${task}` : task,
        },
      ],
    });
    if (!turn.content.trim()) {
      throw new Error('Subagent returned an empty response');
    }
    const userContent = context ? `${context}\n\n任务：${task}` : task;
    const parentConversationId =
      useChatStore.getState().activeConversationId ?? undefined;
    const subagentConversation = parentConversationId
      ? useChatStore
          .getState()
          .createSubagentConversation(
            parentConversationId,
            `子智能体 · ${task.slice(0, 30)}`,
            userContent,
            turn.content.trim(),
            config.modelName,
          )
      : null;
    return {
      text: turn.content.trim(),
      model: config.modelName,
      task,
      conversationId: subagentConversation?.id,
    };
  }
  if (pluginId === 'agent-team') {
    const store = useAgentTeamStore.getState();
    const maxTasks =
      typeof settings.maxTasks === 'number' ? settings.maxTasks : 100;
    const createTaskFromArgs = () => {
      const title = typeof args.title === 'string' ? args.title.trim() : '';
      if (!title) throw new Error('Team task title is required');
      return store.createTask(
        {
          title,
          description:
            typeof args.description === 'string'
              ? args.description.trim()
              : '',
          assignee:
            typeof args.assignee === 'string' && args.assignee.trim()
              ? args.assignee.trim()
              : typeof args.ownerId === 'string' && args.ownerId.trim()
                ? args.ownerId.trim()
              : typeof settings.defaultAssignee === 'string'
                ? settings.defaultAssignee
                : 'Unassigned',
          status: normalizeAgentTeamStatus(args.status),
          dependencies:
            stringArrayArgument(args.dependencies, 'Team task dependencies') ??
            [],
          writeScopes:
            stringArrayArgument(args.writeScopes, 'Team task write scopes') ??
            [],
          sessionId:
            typeof args.sessionId === 'string' && args.sessionId.trim()
              ? args.sessionId.trim()
              : (useChatStore.getState().activeConversationId ?? undefined),
        },
        maxTasks,
      );
    };
    if (
      toolName === 'team_create_task' ||
      toolName === 'team_task_create'
    ) {
      const task = createTaskFromArgs();
      return { ok: true, task };
    }
    if (toolName === 'team_list_tasks' || toolName === 'team_task_list') {
      const status =
        typeof args.status === 'string'
          ? normalizeAgentTeamStatus(args.status)
          : undefined;
      return {
        tasks: store.tasks.filter((task) => !status || task.status === status),
        total: store.tasks.length,
      };
    }
    if (toolName === 'team_task_claim') {
      const taskId =
        typeof args.task_id === 'string' ? args.task_id.trim() : '';
      const ownerId =
        typeof args.owner_id === 'string' ? args.owner_id.trim() : '';
      if (!taskId) throw new Error('Team task ID is required');
      if (!ownerId) throw new Error('Team task owner ID is required');
      const task = store.updateTask(taskId, {
        status: 'in-progress',
        assignee: ownerId,
      });
      return { ok: true, task };
    }
    if (toolName === 'team_task_complete') {
      const taskId =
        typeof args.task_id === 'string' ? args.task_id.trim() : '';
      if (!taskId) throw new Error('Team task ID is required');
      return {
        ok: true,
        task: store.updateTask(taskId, { status: 'done' }),
      };
    }
    if (toolName === 'team_update_task') {
      const taskId =
        typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) throw new Error('Team task ID is required');
      const patch: Record<string, unknown> = {};
      for (const key of ['title', 'description', 'assignee'] as const) {
        if (typeof args[key] === 'string') patch[key] = args[key].trim();
      }
      if (args.status !== undefined) {
        patch.status = normalizeAgentTeamStatus(args.status);
      }
      if (args.dependencies !== undefined) {
        patch.dependencies = stringArrayArgument(
          args.dependencies,
          'Team task dependencies',
        );
      }
      if (args.writeScopes !== undefined) {
        patch.writeScopes = stringArrayArgument(
          args.writeScopes,
          'Team task write scopes',
        );
      }
      return {
        ok: true,
        task: store.updateTask(taskId, patch),
      };
    }
    if (toolName === 'team_create_automation') {
      const taskId =
        typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) throw new Error('Team task ID is required');
      if (
        args.kind !== undefined &&
        (typeof args.kind !== 'string' ||
          !AUTOMATION_TYPES.includes(args.kind as AutomationType))
      ) {
        throw new Error(`Unsupported automation kind: ${String(args.kind)}`);
      }
      if (
        args.type !== undefined &&
        (typeof args.type !== 'string' ||
          (!AUTOMATION_TYPES.includes(args.type as AutomationType) &&
            !LEGACY_AUTOMATION_TYPES.includes(
              args.type as (typeof LEGACY_AUTOMATION_TYPES)[number],
            )))
      ) {
        throw new Error(`Unsupported automation type: ${String(args.type)}`);
      }
      const kind =
        typeof args.kind === 'string'
          ? (args.kind as AutomationType)
          : undefined;
      const legacyType =
        typeof args.type === 'string'
          ? (args.type as AutomationType | 'once' | 'interval')
          : undefined;
      return {
        ok: true,
        ...createAgentTeamTaskAutomation(taskId, {
          title: typeof args.title === 'string' ? args.title : undefined,
          kind,
          type: legacyType,
          expression:
            typeof args.expression === 'string'
              ? args.expression
              : undefined,
          content:
            typeof args.content === 'string' ? args.content : undefined,
        }),
      };
    }
  }
  const endpoint =
    pluginId === 'video-processing'
      ? '/api/plugins/video-processing'
      : pluginId === 'doubao-search' && toolName === 'web_search'
        ? '/api/plugins/doubao-search'
        : pluginId === 'doubao-search' && toolName === 'web_fetch'
          ? '/api/plugins/web-fetch'
        : pluginId === 'voice-input' && toolName === 'transcribe_audio'
          ? '/api/plugins/voice-input'
          : pluginId === 'terminal' &&
              toolName === 'run_terminal_command'
            ? '/api/plugins/terminal'
        : undefined;
  if (!endpoint) {
    throw new Error(`Unknown built-in plugin tool: ${pluginId}/${toolName}`);
  }
  const body =
    pluginId === 'video-processing'
      ? {
          action:
            toolName === 'probe_video'
              ? 'probe'
              : toolName === 'extract_video_frame'
                ? 'frame'
                : undefined,
          dataUrl: args.dataUrl,
          timestamp: args.timestamp,
        }
      : pluginId === 'doubao-search'
        ? toolName === 'web_fetch'
          ? {
              url: args.url,
              start_char: args.start_char,
              max_chars: args.max_chars,
            }
          : {
            query: args.query,
            result_count: args.result_count,
            type: args.type,
            time_range: args.time_range,
            auth_level: args.auth_level,
            query_rewrite: args.query_rewrite,
            edition:
              typeof settings.edition === 'string'
                ? settings.edition
                : 'global',
            trafficTag:
              typeof settings.trafficTag === 'string'
                ? settings.trafficTag
                : '',
            primaryKey:
              typeof settings.primaryKey === 'string'
                ? settings.primaryKey
                : '',
            fallbackKey:
              typeof settings.fallbackKey === 'string'
                ? settings.fallbackKey
                : '',
            }
      : pluginId === 'voice-input'
          ? {
              audioDataUrl: args.audioDataUrl,
              endpoint: settings.endpoint,
              apiKey: settings.apiKey,
              language: args.language ?? settings.language ?? 'auto',
            }
          : {
              program: args.program,
              args: Array.isArray(args.args) ? args.args : [],
              timeoutMs: settings.timeoutMs,
              maxOutputBytes: settings.maxOutputBytes,
            };
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error || `Built-in plugin tool failed with ${response.status}`,
    );
  }
  return payload;
}
