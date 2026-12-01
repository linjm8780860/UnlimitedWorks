import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeTheme,
  Notification,
  shell,
} from 'electron';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { freemem, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { DesktopHostClient } from './host-client.mjs';
import { DesktopChatJobManager } from './chat-jobs.mjs';

const require = createRequire(import.meta.url);
const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const hostServerPath = join(
  projectRoot,
  'scripts',
  'desktop-host-server.mjs',
);
const preloadPath = join(projectRoot, 'desktop', 'electron-preload.cjs');
const appUrl = new URL(
  process.env.UW_NEXT_URL || 'http://127.0.0.1:4173',
).toString();
const appOrigin = new URL(appUrl).origin;

let window = null;
let hostClient = null;
let nextServer = null;
let quitting = false;
const chatJobs = new DesktopChatJobManager(appOrigin);

async function appIsReachable() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1_000);
  try {
    const response = await fetch(appUrl, {
      signal: controller.signal,
      cache: 'no-store',
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function waitForApp(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await appIsReachable()) return true;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return false;
}

async function ensureNextServer() {
  if (await appIsReachable()) return;
  if (process.env.UW_NEXT_AUTO_START === 'false') return;
  const nextBinary = require.resolve('next/dist/bin/next');
  const url = new URL(appUrl);
  nextServer = spawn(
    process.execPath,
    [
      nextBinary,
      'start',
      '--hostname',
      url.hostname,
      '--port',
      url.port || '4173',
    ],
    {
      cwd: projectRoot,
      env: process.env,
      stdio: 'ignore',
    },
  );
  nextServer.on('error', () => {
    nextServer = null;
  });
  await waitForApp();
}

function canvasStorePath() {
  return (
    process.env.UW_HOST_CANVAS_STORE ||
    join(app.getPath('userData'), 'desktop-canvas-workspace.json')
  );
}

function trustedSender(event) {
  const frameUrl = event.senderFrame?.url ?? '';
  try {
    return new URL(frameUrl).origin === appOrigin;
  } catch {
    return false;
  }
}

function registerIpc() {
  ipcMain.handle('uw:host:invoke', async (event, request) => {
    if (!trustedSender(event)) {
      throw new Error('Desktop host rejected an untrusted sender');
    }
    if (
      !request ||
      typeof request !== 'object' ||
      typeof request.command !== 'string' ||
      !request.command.trim()
    ) {
      throw new Error('Desktop host command is required');
    }
    const args =
      request.args &&
      typeof request.args === 'object' &&
      !Array.isArray(request.args)
        ? request.args
        : {};
    if (request.command === 'set_title_bar_theme') {
      nativeTheme.themeSource = args.dark === true ? 'dark' : 'light';
    }
    if (request.command === 'dialog:select-path') {
      const kind =
        args.kind === 'directory' || args.kind === 'any'
          ? args.kind
          : 'file';
      const options = {
        title:
          typeof args.title === 'string'
            ? args.title.slice(0, 200)
            : undefined,
        properties:
          kind === 'directory'
            ? ['openDirectory', 'createDirectory']
            : kind === 'any'
              ? ['openFile', 'openDirectory']
              : ['openFile'],
      };
      const result = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options);
      return {
        canceled: result.canceled,
        ...(!result.canceled && result.filePaths[0]
          ? { path: result.filePaths[0] }
          : {}),
      };
    }
    if (request.command === 'filesystem:open-path') {
      if (typeof args.path !== 'string' || !args.path.trim()) {
        throw new Error('Desktop host path is required');
      }
      const error = await shell.openPath(args.path);
      return error ? { ok: false, error } : { ok: true };
    }
    if (request.command === 'filesystem:move-to-trash') {
      if (typeof args.path !== 'string' || !args.path.trim()) {
        throw new Error('Desktop host path is required');
      }
      await shell.trashItem(args.path);
      return { ok: true, path: args.path };
    }
    if (request.command === 'notification:show') {
      const title =
        typeof args.title === 'string' ? args.title.trim().slice(0, 200) : '';
      if (!title) throw new Error('Notification title is required');
      if (Notification.isSupported()) {
        new Notification({
          title,
          body:
            typeof args.body === 'string'
              ? args.body.slice(0, 2_000)
              : '',
        }).show();
      }
      return {
        shown: Notification.isSupported(),
        title,
      };
    }
    if (request.command === 'chat:probe-jobs') {
      return chatJobs.probe();
    }
    if (request.command === 'chat:start-job') {
      return chatJobs.start(args.request);
    }
    if (request.command === 'chat:get-job') {
      return chatJobs.get(args.jobId);
    }
    if (request.command === 'chat:cancel-job') {
      return chatJobs.cancel(args.jobId);
    }
    if (request.command === 'chat:submit-job-tool-results') {
      return chatJobs.submitToolResults(args.jobId, args.results);
    }
    if (request.command === 'models:list-catalog') {
      if (
        typeof args.baseUrl !== 'string' ||
        !/^https?:\/\//i.test(args.baseUrl)
      ) {
        throw new Error('Provider base URL must use HTTP(S)');
      }
      const response = await fetch(`${appOrigin}/api/models`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: args.baseUrl,
          ...(typeof args.apiKey === 'string' && args.apiKey.trim()
            ? { apiKey: args.apiKey.trim().slice(0, 20_000) }
            : {}),
          providerHint:
            typeof args.providerHint === 'string'
              ? args.providerHint
              : 'auto',
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof payload.error === 'string'
            ? payload.error
            : `Provider catalog returned ${response.status}`,
        );
      }
      return {
        ...payload,
        supported: true,
      };
    }
    if (request.command === 'get_webview_memory_snapshot') {
      const metrics = app.getAppMetrics();
      const webviewProcessBytes = metrics.reduce((total, metric) => {
        const workingSetKb = metric.memory?.workingSetSize;
        return (
          total +
          (Number.isFinite(workingSetKb) ? Math.max(0, workingSetKb) : 0) *
            1024
        );
      }, 0);
      return {
        supported: true,
        sampledAt: Date.now(),
        webviewProcessBytes: Math.round(webviewProcessBytes),
        totalSystemBytes: totalmem(),
        availableSystemBytes: freemem(),
      };
    }
    const response = await hostClient.request(
      request.command.trim(),
      args,
    );
    if (!response.ok) {
      throw new Error(response.error || 'Desktop host command failed');
    }
    return response.result;
  });

  ipcMain.handle('uw:window-control', async (event, action) => {
    if (!trustedSender(event)) {
      throw new Error('Desktop host rejected an untrusted sender');
    }
    if (!window) return;
    if (action === 'minimize') window.minimize();
    else if (action === 'maximize') {
      if (window.isMaximized()) window.unmaximize();
      else window.maximize();
    } else if (action === 'close') window.close();
    else throw new Error(`Unknown window action: ${action}`);
  });
}

async function createWindow() {
  window = new BrowserWindow({
    width: 1512,
    height: 828,
    minWidth: 390,
    minHeight: 600,
    show: false,
    frame: false,
    backgroundColor: '#09090b',
    title: 'Unlimited Works',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.once('ready-to-show', () => window?.show());
  window.on('closed', () => {
    window = null;
  });
  await window.loadURL(appUrl);
}

const hasLock = app.requestSingleInstanceLock();
if (!hasLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });

  app.whenReady().then(async () => {
    hostClient = new DesktopHostClient({
      args: [hostServerPath],
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        UW_HOST_CANVAS_STORE: canvasStorePath(),
      },
    });
    await hostClient.start();
    registerIpc();
    await ensureNextServer();
    if (!(await appIsReachable())) {
      await hostClient.close();
      hostClient = null;
      const error = new Error(
        `Unlimited Works Next runtime is unavailable at ${appUrl}`,
      );
      console.error(error.message);
      app.quit();
      return;
    }
    await createWindow();
  }).catch((error) => {
    console.error(
      `Failed to start the Unlimited Works desktop host: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    app.quit();
  });
}

app.on('before-quit', () => {
  quitting = true;
});

app.on('will-quit', () => {
  if (!quitting) return;
  nextServer?.kill('SIGTERM');
  nextServer = null;
  hostClient?.terminate();
  hostClient = null;
});

app.on('window-all-closed', () => {
  app.quit();
});
