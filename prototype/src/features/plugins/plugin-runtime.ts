import type { Plugin, PluginToolDescriptor } from '@/lib/types';
import { executeDesktopPluginTool } from '@/platform/desktop-bridge';

type WorkerRequest =
  | { action: 'inspect'; code: string }
  | { action: 'invoke'; code: string; toolName: string; input: unknown };

type WorkerResponse =
  | { ok: true; tools: PluginToolDescriptor[] }
  | { ok: true; result: unknown }
  | { ok: false; error: string };

type WorkerHostRequest = {
  type: 'host-request';
  id: string;
  method: string;
  args: unknown[];
};

export type PluginHostBridge = {
  methods: Record<string, (args: unknown[]) => Promise<unknown> | unknown>;
};

export type PluginProgram = {
  format: 'uw-plugin-program.v1';
  code: string;
  hash: string;
  sourceBytes: number;
  compiledBytes: number;
};

export type PluginInvocationOptions = {
  pluginId: string;
  capabilities?: Plugin['capabilities'];
  host?: PluginHostBridge;
  settings?: Record<string, string | number | boolean>;
  timeoutMs?: number;
};

const RPC_CAPABILITIES: Record<
  string,
  NonNullable<Plugin['capabilities']>[number]
> = {
  clipboard: 'clipboard',
  canvas: 'canvas',
  filesystem: 'filesystem',
};

const PROGRAM_CACHE = new Map<string, Promise<PluginProgram>>();
const PROGRAM_CACHE_LIMIT = 24;
// These capabilities require a live browser adapter until the desktop host
// exposes equivalent typed callbacks or an OS-level sandbox.
const WORKER_ONLY_CAPABILITIES = new Set([
  'clipboard',
  'canvas',
  'filesystem',
  'network',
  'terminal',
]);

function diagnosticMessage(
  typescript: typeof import('typescript'),
  diagnostic: import('typescript').Diagnostic,
) {
  const position = diagnostic.file && diagnostic.start !== undefined
    ? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start)
    : undefined;
  const location = position
    ? `host.ts:${position.line + 1}:${position.character + 1} `
    : '';
  return `${location}${typescript.flattenDiagnosticMessageText(
    diagnostic.messageText,
    '\n',
  )}`;
}

async function hashProgram(code: string) {
  const bytes = new TextEncoder().encode(`uw-plugin-program.v1\n${code}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return `sha256:${Array.from(digest)
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`;
}

async function compilePluginProgramUncached(
  source: string,
): Promise<PluginProgram> {
  if (!source.trim()) throw new Error('Plugin source is empty');
  const sourceBytes = new TextEncoder().encode(source).byteLength;
  if (sourceBytes > 256 * 1024) {
    throw new Error('Plugin source exceeds the 256 KiB limit');
  }
  const typescript = await import('typescript');
  const sourceFile = typescript.createSourceFile(
    'host.ts',
    source,
    typescript.ScriptTarget.ES2022,
    true,
  );
  const validateNode = (node: import('typescript').Node) => {
    const unsupported =
      typescript.isImportDeclaration(node) &&
        !node.importClause?.isTypeOnly ||
      (typescript.isExportDeclaration(node) &&
        Boolean(node.moduleSpecifier) &&
        !node.isTypeOnly) ||
      (typescript.isCallExpression(node) &&
        node.expression.kind === typescript.SyntaxKind.ImportKeyword) ||
      typescript.isImportEqualsDeclaration(node);
    if (unsupported) {
      throw new Error(
        'Plugin runtime imports are not supported; bundle dependencies into the source.',
      );
    }
    typescript.forEachChild(node, validateNode);
  };
  validateNode(sourceFile);
  const transpiled = typescript.transpileModule(source, {
    fileName: 'host.ts',
    reportDiagnostics: true,
    compilerOptions: {
      target: typescript.ScriptTarget.ES2022,
      module: typescript.ModuleKind.CommonJS,
      isolatedModules: true,
    },
  });
  const errors = (transpiled.diagnostics ?? []).filter(
    (diagnostic) =>
      diagnostic.category === typescript.DiagnosticCategory.Error,
  );
  if (errors.length > 0) {
    throw new Error(
      errors
        .map((diagnostic) => diagnosticMessage(typescript, diagnostic))
        .join('\n'),
    );
  }
  const compiledBytes = new TextEncoder().encode(transpiled.outputText).byteLength;
  if (compiledBytes > 1024 * 1024) {
    throw new Error('Plugin program exceeds the 1 MiB limit');
  }
  return {
    format: 'uw-plugin-program.v1',
    code: transpiled.outputText,
    hash: await hashProgram(transpiled.outputText),
    sourceBytes,
    compiledBytes,
  };
}

export async function compilePluginProgram(
  source: string,
): Promise<PluginProgram> {
  const cached = PROGRAM_CACHE.get(source);
  if (cached) return cached;
  const pending = compilePluginProgramUncached(source).catch((error) => {
    PROGRAM_CACHE.delete(source);
    throw error;
  });
  PROGRAM_CACHE.set(source, pending);
  while (PROGRAM_CACHE.size > PROGRAM_CACHE_LIMIT) {
    const oldest = PROGRAM_CACHE.keys().next().value;
    if (typeof oldest !== 'string') break;
    PROGRAM_CACHE.delete(oldest);
  }
  return pending;
}

function runWorker(
  request: WorkerRequest,
  capabilities: Plugin['capabilities'],
  host?: PluginHostBridge,
  timeoutMs = 30_000,
  settings: Record<string, string | number | boolean> = {},
) {
  return new Promise<WorkerResponse>((resolve, reject) => {
    const workerSource = `
      const capabilities = new Set(${JSON.stringify(capabilities ?? [])});
      const pluginSettings = Object.freeze(${JSON.stringify(settings)});
      const pending = new Map();
      let hostCallId = 0;
      const block = (name) => {
        try { Object.defineProperty(globalThis, name, { value: undefined, configurable: false }); } catch {}
      };
      ${capabilities?.includes('network') ? '' : "['fetch','WebSocket'].forEach(block);"}
      ['XMLHttpRequest','EventSource','importScripts'].forEach(block);

      const callHost = (method, ...args) => new Promise((resolve, reject) => {
        const id = String(++hostCallId);
        pending.set(id, { resolve, reject });
        self.postMessage({ type: 'host-request', id, method, args });
      });
      const hostNamespace = (capability, methods) => {
        if (!capabilities.has(capability)) return undefined;
        return Object.freeze(Object.fromEntries(methods.map((method) => [
          method,
          (...args) => callHost(capability + '.' + method, ...args),
        ])));
      };
      Object.defineProperty(globalThis, 'uw', {
        configurable: false,
        value: Object.freeze({
          clipboard: hostNamespace('clipboard', ['readText', 'writeText']),
          canvas: hostNamespace('canvas', [
            'summary', 'getNode', 'updateNode', 'createTextNode', 'deleteNode'
          ]),
          filesystem: hostNamespace('filesystem', ['list', 'readText', 'writeText']),
          settings: Object.freeze({
            snapshot: () => Object.freeze({ ...pluginSettings }),
            get: (id) => pluginSettings[String(id)],
          }),
        }),
      });

      self.onmessage = async (event) => {
        const data = event.data;
        if (data?.type === 'host-response') {
          const pendingCall = pending.get(data.id);
          if (!pendingCall) return;
          pending.delete(data.id);
          if (data.ok) pendingCall.resolve(data.result);
          else pendingCall.reject(new Error(data.error || 'Host call failed'));
          return;
        }
        const { action, code, toolName, input } = data;
        try {
          const module = { exports: {} };
          const exports = module.exports;
          const require = (name) => { throw new Error('Plugin imports are not enabled: ' + name); };
          const factory = new Function('exports','module','require', code);
          factory(exports, module, require);
          const describe = module.exports.describe;
          if (typeof describe !== 'function') throw new Error('Plugin must export describe()');
          const description = describe();
          const tools = Array.isArray(description?.tools) ? description.tools : [];
          const seen = new Set();
          for (const tool of tools) {
            if (!tool || typeof tool !== 'object') {
              throw new Error('Plugin tool descriptors must be objects');
            }
            if (typeof tool.name !== 'string' || !/^[a-z][a-z0-9_-]*$/.test(tool.name)) {
              throw new Error('Plugin tool names must use lowercase letters, numbers, underscore, or hyphen');
            }
            if (seen.has(tool.name)) {
              throw new Error('Duplicate plugin tool name: ' + tool.name);
            }
            seen.add(tool.name);
            if (typeof tool.description !== 'string' || !tool.description.trim()) {
              throw new Error('Plugin tool description is required: ' + tool.name);
            }
            if (typeof tool.handler !== 'string' || typeof module.exports[tool.handler] !== 'function') {
              throw new Error('Plugin tool handler not found: ' + String(tool.handler));
            }
            if (
              tool.inputSchema !== undefined &&
              (!tool.inputSchema || typeof tool.inputSchema !== 'object' || Array.isArray(tool.inputSchema))
            ) {
              throw new Error('Plugin tool inputSchema must be an object: ' + tool.name);
            }
          }
          if (action === 'inspect') {
            self.postMessage({ type: 'plugin-response', ok: true, tools });
            return;
          }
          const tool = tools.find((item) => item && item.name === toolName);
          if (!tool) throw new Error('Plugin tool not found: ' + toolName);
          const handler = module.exports[tool.handler];
          if (typeof handler !== 'function') throw new Error('Plugin handler not found: ' + tool.handler);
          const result = await handler(input);
          self.postMessage({ type: 'plugin-response', ok: true, result });
        } catch (error) {
          self.postMessage({
            type: 'plugin-response',
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      };
    `;
    const url = URL.createObjectURL(
      new Blob([workerSource], { type: 'application/javascript' }),
    );
    const worker = new Worker(url);
    const cleanup = () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('Plugin execution timed out'));
    }, timeoutMs);
    worker.onmessage = async (
      event: MessageEvent<WorkerResponse | WorkerHostRequest>,
    ) => {
      const data = event.data;
      if ('type' in data && data.type === 'host-request') {
        try {
          const namespace = data.method.split('.')[0] ?? '';
          const requiredCapability = RPC_CAPABILITIES[namespace];
          if (
            !requiredCapability ||
            !(capabilities ?? []).includes(requiredCapability)
          ) {
            throw new Error(`Plugin capability "${namespace}" is not granted`);
          }
          const handler = host?.methods[data.method];
          if (!handler) {
            throw new Error(`Plugin host method "${data.method}" is unavailable`);
          }
          const result = await handler(data.args);
          worker.postMessage({
            type: 'host-response',
            id: data.id,
            ok: true,
            result,
          });
        } catch (error) {
          worker.postMessage({
            type: 'host-response',
            id: data.id,
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          });
        }
        return;
      }
      window.clearTimeout(timer);
      cleanup();
      resolve(data as WorkerResponse);
    };
    worker.onerror = (event) => {
      window.clearTimeout(timer);
      cleanup();
      reject(new Error(event.message || 'Plugin worker failed'));
    };
    worker.postMessage(request);
  });
}

export async function inspectPluginSource(
  source: string,
  capabilities: Plugin['capabilities'] = [],
) {
  return inspectPluginProgram(
    await compilePluginProgram(source),
    capabilities,
  );
}

export async function inspectPluginProgram(
  program: PluginProgram,
  capabilities: Plugin['capabilities'] = [],
) {
  const response = await runWorker(
    {
      action: 'inspect',
      code: program.code,
    },
    capabilities,
  );
  if (!response.ok) throw new Error(response.error);
  if (!('tools' in response)) throw new Error('Plugin did not return tools');
  return response.tools satisfies PluginToolDescriptor[];
}

export async function invokePluginTool(
  source: string,
  toolName: string,
  input: unknown,
  options: PluginInvocationOptions,
) {
  const capabilities = options.capabilities ?? [];
  const settings = options.settings ?? {};
  const timeoutMs = options.timeoutMs ?? 30_000;
  const program = await compilePluginProgram(source);
  const requiresBrowserHostRpc = capabilities.some((capability) =>
    WORKER_ONLY_CAPABILITIES.has(capability),
  );
  if (!requiresBrowserHostRpc) {
    const nativeResult = await executeDesktopPluginTool({
      pluginId: options.pluginId,
      program,
      toolName,
      input,
      capabilities,
      settings,
      timeoutMs,
    });
    if (nativeResult) {
      if (!nativeResult.ok) throw new Error(nativeResult.error);
      return nativeResult.result;
    }
  }
  const response = await runWorker(
    {
      action: 'invoke',
      code: program.code,
      toolName,
      input,
    },
    capabilities,
    options.host,
    timeoutMs,
    settings,
  );
  if (!response.ok) throw new Error(response.error);
  return 'result' in response ? response.result : null;
}
