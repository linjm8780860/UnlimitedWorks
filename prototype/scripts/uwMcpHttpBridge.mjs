#!/usr/bin/env node

import process from 'node:process';
import readline from 'node:readline';

const [, , baseUrlArg, tokenArg] = process.argv;
const baseUrl = (baseUrlArg || '').trim();
const token = (tokenArg || '').trim();

if (!baseUrl || !token) {
  process.stderr.write(
    'Usage: node uwMcpHttpBridge.mjs <mcp-url> <token>\n',
  );
  process.exit(1);
}

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function parseSse(payload) {
  const messages = [];
  for (const block of payload.split(/\r?\n\r?\n/)) {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n');
    if (!data) continue;
    try {
      messages.push(JSON.parse(data));
    } catch {
      // A non-JSON event is ignored so one malformed event cannot stop stdio.
    }
  }
  return messages;
}

async function forward(message) {
  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify(message),
  });
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('text/event-stream')) {
    const payload = await response.text();
    const messages = parseSse(payload);
    for (const item of messages) send(item);
    return;
  }
  const payload = await response.text();
  if (!payload.trim()) return;
  try {
    send(JSON.parse(payload));
  } catch {
    send({
      jsonrpc: '2.0',
      id: message.id ?? null,
      error: {
        code: -32000,
        message: `Bridge received an invalid response (${response.status}).`,
      },
    });
  }
}

const lines = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

let chain = Promise.resolve();
lines.on('line', (line) => {
  if (!line.trim()) return;
  chain = chain
    .then(async () => {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        send({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' },
        });
        return;
      }
      await forward(message);
    })
    .catch((error) => {
      send({
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32000,
          message: error instanceof Error ? error.message : String(error),
        },
      });
    });
});
