const { contextBridge, ipcRenderer } = require('electron');

const capabilities = Object.freeze({
  nativeFileSystem: true,
  nativeTerminal: false,
  windowControls: true,
  nativeDialogs: true,
  backgroundTasks: false,
  nativeMediaProcessing: true,
  nativeChatJobs: true,
  nativeCanvasDocuments: true,
  nativeCanvasTools: true,
  nativeMemoryTelemetry: true,
  nativeProviderCatalog: true,
  nativePluginRuntime: true,
  nativeBlenderLiveLink: false,
});

contextBridge.exposeInMainWorld(
  '__UNLIMITED_WORKS_HOST_CAPABILITIES__',
  capabilities,
);
contextBridge.exposeInMainWorld(
  'electronAPI',
  Object.freeze({
    invoke: (command, args) =>
      ipcRenderer.invoke('uw:host:invoke', { command, args }),
    windowControl: (action) =>
      ipcRenderer.invoke('uw:window-control', action),
    appInfo: () => ipcRenderer.invoke('uw:host:invoke', {
      command: 'app:get-info',
      args: {},
    }),
  }),
);
