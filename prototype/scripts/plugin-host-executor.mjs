import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const MAX_PROGRAM_BYTES = 1024 * 1024;
const MAX_INPUT_BYTES = 4 * 1024 * 1024;
const MAX_RESULT_BYTES = 4 * 1024 * 1024;
const MAX_SETTINGS_BYTES = 64 * 1024;
const MAX_TIMEOUT_MS = 30_000;
const ALLOWED_CAPABILITIES = new Set();

function readRequest() {
  const text = readFileSync(0, 'utf8');
  if (!text.trim()) throw new Error('Plugin execution request is empty');
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('Plugin execution request is invalid JSON');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Plugin execution request must be an object');
  }
  return value;
}

function text(value, label, maxLength) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} is required`);
  }
  const normalized = value.trim();
  if (normalized.length > maxLength) {
    throw new Error(`${label} exceeds ${maxLength} characters`);
  }
  return normalized;
}

function byteLength(value) {
  return Buffer.byteLength(value, 'utf8');
}

function validateRequest(request) {
  const pluginId = text(request.pluginId, 'Plugin ID', 500);
  const toolName = text(request.toolName, 'Plugin tool name', 200);
  if (!/^[a-z][a-z0-9_-]*$/.test(toolName)) {
    throw new Error('Plugin tool name is invalid');
  }
  const program = request.program;
  if (!program || typeof program !== 'object' || Array.isArray(program)) {
    throw new Error('Plugin program is required');
  }
  if (program.format !== 'uw-plugin-program.v1') {
    throw new Error('Plugin program format is unsupported');
  }
  if (typeof program.code !== 'string' || !program.code.trim()) {
    throw new Error('Plugin program code is required');
  }
  const code = program.code;
  const codeBytes = byteLength(code);
  if (codeBytes > MAX_PROGRAM_BYTES) {
    throw new Error('Plugin program exceeds the 1 MiB limit');
  }
  const hash = text(program.hash, 'Plugin program hash', 100);
  const expectedHash = `sha256:${createHash('sha256')
    .update(`uw-plugin-program.v1\n${code}`)
    .digest('hex')}`;
  if (hash !== expectedHash) {
    throw new Error('Plugin program hash does not match the compiled code');
  }
  if (
    !Number.isSafeInteger(program.sourceBytes) ||
    program.sourceBytes < 1 ||
    program.sourceBytes > 256 * 1024 ||
    !Number.isSafeInteger(program.compiledBytes) ||
    program.compiledBytes !== codeBytes
  ) {
    throw new Error('Plugin program byte metadata is invalid');
  }
  const capabilities = request.capabilities;
  if (!Array.isArray(capabilities) ||
    capabilities.length > ALLOWED_CAPABILITIES.size ||
    new Set(capabilities).size !== capabilities.length ||
    capabilities.some((value) => !ALLOWED_CAPABILITIES.has(value))) {
    throw new Error('Plugin capabilities are unsupported by the native executor');
  }
  const settings = request.settings;
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error('Plugin settings snapshot is invalid');
  }
  const settingsText = JSON.stringify(settings);
  if (byteLength(settingsText) > MAX_SETTINGS_BYTES) {
    throw new Error('Plugin settings snapshot exceeds the 64 KiB limit');
  }
  for (const [key, value] of Object.entries(settings)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,199}$/.test(key)) {
      throw new Error('Plugin settings snapshot has an invalid key');
    }
    if (!['string', 'number', 'boolean'].includes(typeof value) ||
      (typeof value === 'number' && !Number.isFinite(value))) {
      throw new Error('Plugin settings snapshot has an invalid value');
    }
  }
  const input = request.input ?? null;
  const inputText = JSON.stringify(input);
  if (inputText === undefined || byteLength(inputText) > MAX_INPUT_BYTES) {
    throw new Error('Plugin input is invalid or exceeds the 4 MiB limit');
  }
  const timeoutMs = request.timeoutMs ?? 30_000;
  if (!Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 100 ||
    timeoutMs > MAX_TIMEOUT_MS) {
    throw new Error('Plugin execution timeout is invalid');
  }
  return {
    pluginId,
    toolName,
    code,
    sourceBytes: program.sourceBytes,
    compiledBytes: codeBytes,
    capabilities: [...capabilities],
    settings: { ...settings },
    input,
    timeoutMs,
  };
}

function boundedConsole() {
  const write = (level) => (...values) => {
    process.stderr.write(
      `[plugin-host:${level}] ${values.map(String).join(' ').slice(0, 2_000)}\n`,
    );
  };
  return Object.freeze({
    log: write('log'),
    info: write('info'),
    warn: write('warn'),
    error: write('error'),
    debug: write('debug'),
  });
}

function writeResponse(response) {
  const serialized = JSON.stringify(response);
  if (byteLength(serialized) > MAX_RESULT_BYTES) {
    process.stdout.write(
      JSON.stringify({
        ok: false,
        error: 'Plugin result exceeds the 4 MiB limit',
      }),
    );
    return;
  }
  process.stdout.write(serialized);
}

async function execute(request) {
  const validated = validateRequest(request);
  const module = { exports: {} };
  const settings = Object.freeze({ ...validated.settings });
  const uw = Object.freeze({
    settings: Object.freeze({
      snapshot: () => Object.freeze({ ...settings }),
      get: (id) => settings[String(id)],
    }),
  });
  const context = {
    module,
    exports: module.exports,
    uw,
    console: boundedConsole(),
  };
  const vmContext = vm.createContext(context, {
    name: `uw-plugin-${validated.pluginId}`,
    codeGeneration: { strings: false, wasm: false },
  });
  const script = new vm.Script(validated.code, {
    filename: `uw-plugin-${validated.pluginId}.cjs`,
  });
  script.runInContext(vmContext, {
    timeout: validated.timeoutMs,
    displayErrors: false,
  });
  const exports = module.exports;
  if (typeof exports.describe !== 'function') {
    throw new Error('Plugin must export describe()');
  }
  const description = exports.describe();
  const tools = Array.isArray(description?.tools) ? description.tools : [];
  const tool = tools.find(
    (candidate) =>
      candidate &&
      candidate.name === validated.toolName &&
      typeof candidate.handler === 'string',
  );
  if (!tool) throw new Error(`Plugin tool not found: ${validated.toolName}`);
  const handler = exports[tool.handler];
  if (typeof handler !== 'function') {
    throw new Error(`Plugin handler not found: ${tool.handler}`);
  }
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('Plugin execution timed out')),
      validated.timeoutMs,
    );
  });
  try {
    const result = await Promise.race([
      Promise.resolve().then(() => handler(validated.input)),
      timeout,
    ]);
    const serialized = JSON.stringify(result);
    if (serialized === undefined) {
      throw new Error('Plugin result must be JSON serializable');
    }
    if (byteLength(serialized) > MAX_RESULT_BYTES) {
      throw new Error('Plugin result exceeds the 4 MiB limit');
    }
    return JSON.parse(serialized);
  } finally {
    clearTimeout(timer);
  }
}

let request;
try {
  request = readRequest();
  const result = await execute(request);
  writeResponse({ ok: true, result, executionId: `native-${Date.now()}` });
} catch (error) {
  writeResponse({
    ok: false,
    error: error instanceof Error ? error.message.slice(0, 8_000) : String(error),
  });
}
