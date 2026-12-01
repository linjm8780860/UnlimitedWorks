import { createInterface } from 'node:readline';
import {
  DESKTOP_HOST_COMMANDS,
  dispatchDesktopHostCommand,
} from './desktop-host-command-runner.mjs';

const MAX_REQUEST_BYTES = 64 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 64 * 1024 * 1024;
const activeRequests = new Set();
let inputClosed = false;

function writeResponse(value) {
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_RESPONSE_BYTES) {
    process.stdout.write(
      `${JSON.stringify({
        id: value?.id ?? null,
        ok: false,
        error: 'Desktop host response exceeds the 64 MiB limit',
      })}\n`,
    );
    return;
  }
  process.stdout.write(`${serialized}\n`);
}

function requestId(value) {
  return typeof value === 'string' || typeof value === 'number'
    ? value
    : null;
}

async function handleLine(line) {
  const bytes = Buffer.byteLength(line, 'utf8');
  if (bytes > MAX_REQUEST_BYTES) {
    writeResponse({
      id: null,
      ok: false,
      error: 'Desktop host request exceeds the 64 MiB limit',
    });
    return;
  }
  if (!line.trim()) {
    writeResponse({
      id: null,
      ok: false,
      error: 'Desktop host request is empty',
    });
    return;
  }

  let request;
  try {
    request = JSON.parse(line);
  } catch {
    writeResponse({
      id: null,
      ok: false,
      error: 'Desktop host request is invalid JSON',
    });
    return;
  }
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    writeResponse({
      id: null,
      ok: false,
      error: 'Desktop host request must be an object',
    });
    return;
  }

  const id = requestId(request.id);
  if (id === null) {
    writeResponse({
      id: null,
      ok: false,
      error: 'Desktop host request id is required',
    });
    return;
  }

  const pending = (async () => {
    try {
      const result = await dispatchDesktopHostCommand(request);
      writeResponse({ id, ...result });
    } catch (error) {
      writeResponse({
        id,
        ok: false,
        error:
          error instanceof Error
            ? error.message.slice(0, 8_000)
            : String(error).slice(0, 8_000),
      });
    }
  })();
  activeRequests.add(pending);
  void pending.finally(() => activeRequests.delete(pending));
}

if (process.argv.includes('--contract')) {
  writeResponse({
    id: 'contract',
    ok: true,
    result: {
      protocol: 'uw-desktop-host.ndjson.v1',
      commands: DESKTOP_HOST_COMMANDS,
    },
  });
} else {
  const lines = createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });
  lines.on('line', (line) => {
    void handleLine(line);
  });
  lines.on('close', () => {
    inputClosed = true;
    if (activeRequests.size === 0) {
      process.exitCode = 0;
    }
  });
  process.on('beforeExit', () => {
    if (inputClosed && activeRequests.size === 0) {
      process.exitCode = 0;
    }
  });
}
