import { spawn } from 'node:child_process';

const MAX_RESPONSE_BYTES = 64 * 1024 * 1024;

export class DesktopHostClient {
  #child = null;
  #pending = new Map();
  #buffer = '';
  #sequence = 0;
  #closing = false;

  constructor({
    command = process.execPath,
    args = [],
    env = process.env,
    timeoutMs = 120_000,
  } = {}) {
    this.command = command;
    this.args = args;
    this.env = env;
    this.timeoutMs = timeoutMs;
  }

  async start() {
    if (this.#child) return;
    const child = spawn(this.command, this.args, {
      env: this.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.#child = child;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => this.#consume(chunk));
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', () => {
      // The parent process owns logging; protocol failures arrive on stdout.
    });
    child.on('error', (error) => this.#rejectAll(error));
    child.on('exit', (code, signal) => {
      if (this.#closing) return;
      this.#rejectAll(
        new Error(
          `Desktop host server exited${code !== null ? ` with code ${code}` : signal ? ` from ${signal}` : ''}`,
        ),
      );
    });
    await this.request('app:get-info').catch((error) => {
      child.kill('SIGKILL');
      throw error;
    });
  }

  request(command, args = {}) {
    if (!this.#child?.stdin.writable) {
      return Promise.reject(new Error('Desktop host client is not running'));
    }
    this.#sequence += 1;
    const id = `desktop-${this.#sequence}`;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`Desktop host request timed out: ${command}`));
      }, this.timeoutMs);
      this.#pending.set(id, { resolve, reject, timeout });
      this.#child.stdin.write(
        `${JSON.stringify({ id, command, args })}\n`,
      );
    });
  }

  async close() {
    const child = this.#child;
    if (!child) return;
    this.#beginClose();
    child.stdin.end();
    await new Promise((resolve) => {
      if (child.exitCode !== null) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve();
      }, 3_000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  terminate() {
    const child = this.#child;
    if (!child) return;
    this.#beginClose();
    child.stdin.end();
    child.kill('SIGTERM');
  }

  #beginClose() {
    this.#closing = true;
    this.#child = null;
    this.#rejectAll(new Error('Desktop host client closed'));
  }

  #consume(chunk) {
    this.#buffer += chunk;
    if (Buffer.byteLength(this.#buffer, 'utf8') > MAX_RESPONSE_BYTES) {
      this.#child?.kill('SIGKILL');
      this.#rejectAll(
        new Error('Desktop host response exceeds the 64 MiB limit'),
      );
      return;
    }
    for (;;) {
      const newline = this.#buffer.indexOf('\n');
      if (newline < 0) break;
      const line = this.#buffer.slice(0, newline);
      this.#buffer = this.#buffer.slice(newline + 1);
      if (!line.trim()) continue;
      let response;
      try {
        response = JSON.parse(line);
      } catch {
        this.#rejectAll(
          new Error('Desktop host server returned invalid JSON'),
        );
        this.#child?.kill('SIGKILL');
        return;
      }
      const request = this.#pending.get(response.id);
      if (!request) continue;
      this.#pending.delete(response.id);
      clearTimeout(request.timeout);
      request.resolve(response);
    }
  }

  #rejectAll(error) {
    for (const request of this.#pending.values()) {
      clearTimeout(request.timeout);
      request.reject(error);
    }
    this.#pending.clear();
  }
}
