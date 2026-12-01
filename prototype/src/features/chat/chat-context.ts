import type {
  ChatContextCheckpoint,
  ChatMessage,
} from '@/lib/types';
import type { ChatCompletionMessage } from '@/lib/api';

type ContextHistoryMessage = ChatMessage & {
  role: 'user' | 'assistant';
};

export const DEFAULT_CONTEXT_TOKEN_BUDGET = 24_000;
const DEFAULT_RECENT_USER_TURNS = 4;
const SUMMARY_CHAR_LIMIT = 6_000;
const IMAGE_TOKEN_COST = 2_000;

function contentText(content: ChatCompletionMessage['content']) {
  return typeof content === 'string'
    ? content
    : content.map((part) => ('text' in part ? part.text : '')).join('');
}

export function estimateChatTokens(messages: ChatCompletionMessage[]) {
  let weightedCharacters = 0;
  for (const message of messages) {
    const text = contentText(message.content);
    for (const character of text) {
      weightedCharacters += /[\u3400-\u9fff\uf900-\ufaff]/.test(character)
        ? 1.5
        : 0.25;
    }
    if (Array.isArray(message.content)) {
      weightedCharacters +=
        message.content.filter((part) => part.type === 'image_url').length *
        IMAGE_TOKEN_COST *
        4;
    }
    if (message.tool_calls) {
      for (const call of message.tool_calls) {
        weightedCharacters +=
          call.function.name.length + call.function.arguments.length;
      }
    }
  }
  return Math.ceil(weightedCharacters);
}

function toContextMessage(message: ChatMessage): ChatCompletionMessage {
  return {
    role: message.role,
    content: message.content,
  };
}

function summarizeMessages(messages: ContextHistoryMessage[]) {
  const lines = messages.map((message) => {
    const limit = message.role === 'user' ? 400 : 220;
    const text = message.content.replace(/\s+/g, ' ').trim().slice(0, limit);
    return `- ${message.role === 'user' ? '用户' : '助手'}：${text}`;
  });
  const summary = [
    `已压缩 ${messages.length} 条较早消息。`,
    ...lines,
  ].join('\n');
  return summary.slice(0, SUMMARY_CHAR_LIMIT);
}

function recentTurnStart(
  messages: ContextHistoryMessage[],
  keepRecentTurns: number,
) {
  let userTurns = 0;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role !== 'user') continue;
    userTurns += 1;
    if (userTurns > keepRecentTurns) return index;
  }
  return 0;
}

function summaryMessage(summary: string): ChatCompletionMessage {
  return {
    role: 'user',
    content: `[上下文摘要]\n${summary}`,
  };
}

export function prepareChatContext({
  systemPrompt,
  history,
  userContent,
  checkpoint,
  maxTokens = DEFAULT_CONTEXT_TOKEN_BUDGET,
  keepRecentTurns = DEFAULT_RECENT_USER_TURNS,
  forceCompact = false,
}: {
  systemPrompt: string;
  history: ContextHistoryMessage[];
  userContent: ChatCompletionMessage['content'];
  checkpoint?: ChatContextCheckpoint;
  maxTokens?: number;
  keepRecentTurns?: number;
  forceCompact?: boolean;
}) {
  const checkpointIndex = checkpoint
    ? history.findIndex((message) => message.id === checkpoint.throughMessageId)
    : -1;
  const activeHistory = checkpointIndex >= 0
    ? history.slice(checkpointIndex + 1)
    : history;
  const existingSummary = checkpoint?.summary;
  const messages: ChatCompletionMessage[] = [
    { role: 'system', content: systemPrompt },
    ...(existingSummary ? [summaryMessage(existingSummary)] : []),
    ...activeHistory.map(toContextMessage),
    { role: 'user', content: userContent },
  ];
  const originalTokenEstimate = estimateChatTokens(messages);
  if (!forceCompact && originalTokenEstimate <= maxTokens) {
    return {
      messages,
      checkpoint: null,
      originalTokenEstimate,
      compactedTokenEstimate: originalTokenEstimate,
      compactedMessageCount: 0,
    };
  }

  const compactStart = Math.max(
    0,
    Math.min(
      activeHistory.length - 1,
      recentTurnStart(activeHistory, keepRecentTurns),
    ),
  );
  const compactedHistory = activeHistory.slice(0, compactStart);
  const recentHistory = activeHistory.slice(compactStart);
  if (compactedHistory.length === 0) {
    return {
      messages,
      checkpoint: null,
      originalTokenEstimate,
      compactedTokenEstimate: originalTokenEstimate,
      compactedMessageCount: 0,
    };
  }

  const summary = [
    ...(existingSummary ? [existingSummary] : []),
    summarizeMessages(compactedHistory),
  ].join('\n\n').slice(-SUMMARY_CHAR_LIMIT);
  const compactedMessages: ChatCompletionMessage[] = [
    { role: 'system', content: systemPrompt },
    summaryMessage(summary),
    ...recentHistory.map(toContextMessage),
    { role: 'user', content: userContent },
  ];
  const lastCompactedMessage = compactedHistory[compactedHistory.length - 1];
  return {
    messages: compactedMessages,
    checkpoint: {
      summary,
      throughMessageId: lastCompactedMessage.id,
      compactedMessageCount:
        (checkpoint?.compactedMessageCount ?? 0) + compactedHistory.length,
      originalTokenEstimate,
      compactedTokenEstimate: estimateChatTokens(compactedMessages),
      createdAt: Date.now(),
    } satisfies ChatContextCheckpoint,
    originalTokenEstimate,
    compactedTokenEstimate: estimateChatTokens(compactedMessages),
    compactedMessageCount: compactedHistory.length,
  };
}
