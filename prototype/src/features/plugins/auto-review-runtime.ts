'use client';

import type { ChatToolCall } from '@/lib/api';
import { requestChatTurn } from '@/lib/api';
import { resolveChatRuntimeConfig } from '@/features/chat/chat-service';
import { usePluginsStore } from './plugins-store';
import { getPluginSettingsSnapshot } from './plugin-settings-store';
import {
  parseAutoReviewDecision,
  type AutoReviewDecision,
} from './auto-review-policy';

export { parseAutoReviewDecision, type AutoReviewDecision };

export async function reviewToolCall(
  call: ChatToolCall,
): Promise<AutoReviewDecision> {
  const plugin = usePluginsStore
    .getState()
    .plugins.find((item) => item.id === 'auto-review' && item.enabled);
  if (!plugin) {
    return { allow: false, reason: 'Auto review 插件未安装或未启用。' };
  }
  const settings = getPluginSettingsSnapshot(plugin);
  const requestedModel =
    typeof settings.model === 'string' ? settings.model.trim() : '';
  const config = resolveChatRuntimeConfig(requestedModel);
  if (!config.apiKey.trim()) {
    return { allow: false, reason: '自动审查需要配置 Chat API Key。' };
  }
  const args = call.function.arguments.slice(0, 20_000);
  try {
    const turn = await requestChatTurn({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.modelName,
      messages: [
        {
          role: 'system',
          content:
            '你是 Unlimited Works 的工具调用安全审查器。只返回 JSON：{"allow":true|false,"reason":"简短原因"}。拒绝破坏性删除、凭证外泄、越权访问、明显无关或高风险操作。不要调用工具。',
        },
        {
          role: 'user',
          content: `审查模式：${
            settings.strictReview !== false ? '严格' : '平衡'
          }\n工具：${call.function.name}\n参数：${args}`,
        },
      ],
      temperature: 0,
    });
    return parseAutoReviewDecision(turn.content);
  } catch (error) {
    return {
      allow: false,
      reason:
        error instanceof Error
          ? `自动审查失败：${error.message}`
          : String(error),
    };
  }
}
