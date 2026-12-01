import { randomUUID } from 'node:crypto';

const MAX_JOBS = 100;
const MAX_TOOL_ROUNDS = 12;

function boundedText(value, fallback = '') {
  return typeof value === 'string'
    ? value.slice(0, 2_000_000)
    : fallback;
}

function normalizedUsage(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const usage = value;
  const normalized = {
    ...(Number.isFinite(Number(usage.promptTokens))
      ? { promptTokens: Number(usage.promptTokens) }
      : {}),
    ...(Number.isFinite(Number(usage.completionTokens))
      ? { completionTokens: Number(usage.completionTokens) }
      : {}),
    ...(Number.isFinite(Number(usage.totalTokens))
      ? { totalTokens: Number(usage.totalTokens) }
      : {}),
    ...(Number.isFinite(Number(usage.cachedTokens))
      ? { cachedTokens: Number(usage.cachedTokens) }
      : {}),
  };
  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function normalizedToolCalls(value) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((candidate) => {
    if (!candidate || typeof candidate !== 'object') return [];
    const call = candidate;
    const fn =
      call.function && typeof call.function === 'object'
        ? call.function
        : {};
    const id = typeof call.id === 'string' ? call.id.trim() : '';
    const name = typeof fn.name === 'string' ? fn.name.trim() : '';
    const args =
      typeof fn.arguments === 'string'
        ? fn.arguments.slice(0, 1_000_000)
        : '';
    return id && name
      ? [{ id, type: 'function', function: { name, arguments: args } }]
      : [];
  });
}

function snapshot(job) {
  return {
    jobId: job.jobId,
    status: job.status,
    ...(job.content ? { content: job.content } : {}),
    ...(job.error ? { error: job.error } : {}),
    ...(job.responseId ? { responseId: job.responseId } : {}),
    ...(job.pendingToolCalls.length > 0
      ? { pendingToolCalls: job.pendingToolCalls }
      : {}),
    ...(job.usage ? { usage: job.usage } : {}),
  };
}

export class DesktopChatJobManager {
  #jobs = new Map();

  constructor(appOrigin) {
    this.appOrigin = new URL(appOrigin).origin;
  }

  probe() {
    return {
      available: true,
      supportsTools: true,
      version: 'electron-chat-jobs-1',
    };
  }

  start(request) {
    if (
      !request ||
      typeof request !== 'object' ||
      !Array.isArray(request.messages) ||
      request.messages.length === 0 ||
      typeof request.baseUrl !== 'string' ||
      typeof request.apiKey !== 'string' ||
      typeof request.model !== 'string'
    ) {
      throw new Error('Desktop Chat job request is invalid');
    }
    if (this.#jobs.size >= MAX_JOBS) {
      const settled = [...this.#jobs.values()].find(
        (job) =>
          job.status === 'completed' ||
          job.status === 'failed' ||
          job.status === 'cancelled',
      );
      if (settled) this.#jobs.delete(settled.jobId);
      else throw new Error('Desktop Chat job capacity is full');
    }
    const job = {
      jobId: `electron-chat-${randomUUID()}`,
      status: 'queued',
      request: structuredClone(request),
      messages: structuredClone(request.messages),
      content: '',
      error: '',
      responseId: request.previousResponseId ?? '',
      usage: undefined,
      pendingToolCalls: [],
      toolRounds: 0,
      controller: new AbortController(),
    };
    this.#jobs.set(job.jobId, job);
    queueMicrotask(() => void this.#run(job));
    return snapshot(job);
  }

  get(jobId) {
    const job = this.#jobs.get(String(jobId ?? ''));
    if (!job) throw new Error(`Unknown desktop Chat job: ${jobId}`);
    return snapshot(job);
  }

  cancel(jobId) {
    const job = this.#jobs.get(String(jobId ?? ''));
    if (!job) throw new Error(`Unknown desktop Chat job: ${jobId}`);
    job.controller.abort();
    job.status = 'cancelled';
    job.pendingToolCalls = [];
    return snapshot(job);
  }

  submitToolResults(jobId, results) {
    const job = this.#jobs.get(String(jobId ?? ''));
    if (!job) throw new Error(`Unknown desktop Chat job: ${jobId}`);
    if (job.status !== 'running' || job.pendingToolCalls.length === 0) {
      throw new Error('Desktop Chat job has no pending tool calls');
    }
    if (!Array.isArray(results) || results.length === 0) {
      throw new Error('Desktop Chat tool results are required');
    }
    const byId = new Map(
      results.map((result) => [
        typeof result?.toolCallId === 'string'
          ? result.toolCallId
          : '',
        result,
      ]),
    );
    for (const call of job.pendingToolCalls) {
      const result = byId.get(call.id);
      if (!result || typeof result.content !== 'string') {
        throw new Error(`Desktop Chat tool result is missing: ${call.id}`);
      }
      job.messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: result.content.slice(0, 4 * 1024 * 1024),
      });
    }
    job.pendingToolCalls = [];
    job.toolRounds += 1;
    if (job.toolRounds > MAX_TOOL_ROUNDS) {
      job.status = 'failed';
      job.error = 'Desktop Chat tool-round limit exceeded';
      return snapshot(job);
    }
    job.status = 'running';
    queueMicrotask(() => void this.#run(job));
    return snapshot(job);
  }

  async #run(job) {
    if (job.status === 'cancelled') return;
    job.status = 'running';
    try {
      const response = await fetch(`${this.appOrigin}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: job.controller.signal,
        body: JSON.stringify({
          baseUrl: job.request.baseUrl,
          apiKey: job.request.apiKey,
          model: job.request.model,
          messages: job.messages,
          apiFormat: job.request.apiFormat,
          previousResponseId: job.responseId || undefined,
          responsesStore: job.request.responsesStore,
          tools: job.request.tools,
          stream: false,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          boundedText(payload.error) ||
            `Desktop Chat provider returned ${response.status}`,
        );
      }
      const content = boundedText(payload.content);
      const toolCalls = normalizedToolCalls(payload.toolCalls);
      job.responseId = boundedText(payload.responseId, job.responseId);
      job.usage = normalizedUsage(payload.usage);
      if (toolCalls.length > 0) {
        job.messages.push({
          role: 'assistant',
          content,
          tool_calls: toolCalls,
        });
        job.pendingToolCalls = toolCalls;
        job.status = 'running';
        return;
      }
      if (!content.trim()) {
        throw new Error('Desktop Chat provider returned no content');
      }
      job.content = content;
      job.status = 'completed';
    } catch (error) {
      if (job.status === 'cancelled' || job.controller.signal.aborted) {
        job.status = 'cancelled';
        return;
      }
      job.status = 'failed';
      job.error =
        error instanceof Error
          ? error.message.slice(0, 20_000)
          : String(error).slice(0, 20_000);
    }
  }
}
