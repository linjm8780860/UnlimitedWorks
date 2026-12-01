'use client';

import {
  CheckCircle2,
  CircleHelp,
  Download,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Image as ImageIcon,
  Link2,
  Map as MapIcon,
  MessageSquare,
  MousePointer2,
  Package,
  Paperclip,
  Pencil,
  Plus,
  Save,
  Settings2,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useShellStore } from '@/features/app-shell/shell-store';
import { useAssetStore } from '@/features/assets/asset-store';
import { createAssetFromFile } from '@/features/assets/asset-service';
import {
  assetFolderBreadcrumbs,
  assetFolderChildren,
  normalizeAssetFolderPath,
} from '@/features/assets/asset-folder-model';
import { useChatStore } from '@/features/chat/chat-store';
import {
  cancelActiveChatRun,
  useChatSender,
} from '@/features/chat/chat-service';
import { useSettingsStore } from '@/features/settings/settings-store';
import { useWorkspaceStore } from '@/features/workspace/workspace-store';
import { useSkillsStore } from '@/features/skills/skills-store';
import { withSkillSystemPrompt } from '@/features/skills/skill-runtime';
import { AgentTeamAction } from '@/features/plugins/agent-team-action';
import { ChatJobsAction } from '@/features/chat/chat-jobs-action';
import { ChatSubagentsAction } from '@/features/chat/chat-subagents-action';
import { AgentPresetLabel } from '@/features/chat/agent-preset-label';
import { ChatTrajectoryView } from '@/features/chat/chat-trajectory-view';
import { ChatUsageMeter } from '@/features/chat/chat-usage-meter';
import { usePluginsStore } from '@/features/plugins/plugins-store';
import { usePluginPermissionsStore } from '@/features/plugins/plugin-permissions-store';
import {
  buildPluginAgentTools,
  invokePluginAgentTool,
} from '@/features/plugins/plugin-agent-tools';
import type { PluginHostBridge } from '@/features/plugins/plugin-runtime';
import type { ChatToolCall } from '@/lib/api';
import type { ChatAttachment } from '@/lib/types';
import { Modal } from '@/components/ui/modal';
import { reviewToolCall } from '@/features/plugins/auto-review-runtime';

type GlobalPanel = 'assets' | 'chat' | 'projects' | 'save' | null;

export function GlobalToolIslands() {
  const pathname = usePathname();
  const router = useRouter();
  const assets = useAssetStore((state) => state.assets);
  const folders = useAssetStore((state) => state.folders);
  const addAsset = useAssetStore((state) => state.addAsset);
  const createFolder = useAssetStore((state) => state.createFolder);
  const moveAssets = useAssetStore((state) => state.moveAssets);
  const projects = useWorkspaceStore((state) => state.projects);
  const conversations = useChatStore((state) => state.conversations);
  const chatRuns = useChatStore((state) => state.runs);
  const skills = useSkillsStore((state) => state.skills);
  const activeConversationId = useChatStore((state) => state.activeConversationId);
  const accessMode = useChatStore((state) => state.accessMode);
  const toolApprovalMode = useChatStore((state) => state.toolApprovalMode);
  const createConversation = useChatStore((state) => state.createConversation);
  const setActiveConversationId = useChatStore(
    (state) => state.setActiveConversationId,
  );
  const updateConversation = useChatStore((state) => state.updateConversation);
  const removeConversation = useChatStore((state) => state.removeConversation);
  const branchConversation = useChatStore((state) => state.branchConversation);
  const setToolApprovalMode = useChatStore(
    (state) => state.setToolApprovalMode,
  );
  const plugins = usePluginsStore((state) => state.plugins);
  const pluginPermissions = usePluginPermissionsStore(
    (state) => state.grants,
  );
  const pushToast = useShellStore((state) => state.pushToast);
  const sendMessage = useChatSender();
  const [panel, setPanel] = useState<GlobalPanel>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [chatView, setChatView] = useState<'chat' | 'trajectory'>('chat');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [assetFolderPath, setAssetFolderPath] = useState('');
  const [pendingGlobalToolApproval, setPendingGlobalToolApproval] =
    useState<ChatToolCall | null>(null);
  const toolApprovalResolverRef = useRef<((approved: boolean) => void) | null>(
    null,
  );

  // The reference only mounts the global canvas islands on Home. Canvas owns
  // its own viewport chrome, and library routes do not inherit this layer.
  if (pathname !== '/' || projects.length === 0) return null;

  const conversation = conversations.find((item) => item.id === activeConversationId);
  const pluginAgentTools =
    accessMode === 'full'
      ? buildPluginAgentTools(
          plugins.filter(
            (plugin) =>
              !(plugin.capabilities ?? []).some(
                (capability) =>
                  capability === 'canvas' || capability === 'filesystem',
              ),
          ),
          pluginPermissions,
        )
      : [];
  const pluginHostBridge: PluginHostBridge = {
    methods: {
      'clipboard.readText': () => navigator.clipboard.readText(),
      'clipboard.writeText': ([value]) =>
        navigator.clipboard.writeText(String(value ?? '')),
    },
  };
  const chatSending = Object.values(chatRuns).some(
    (run) => run.status === 'running' && run.conversationId === activeConversationId,
  );

  const requestGlobalToolApproval = (call: ChatToolCall) =>
    new Promise<boolean>((resolve) => {
      toolApprovalResolverRef.current = resolve;
      setPendingGlobalToolApproval(call);
    });

  const resolveGlobalToolApproval = (approved: boolean) => {
    toolApprovalResolverRef.current?.(approved);
    toolApprovalResolverRef.current = null;
    setPendingGlobalToolApproval(null);
  };

  const createGlobalConversation = () => {
    const projectId = useWorkspaceStore.getState().selectedProjectId;
    createConversation('新对话', projectId ?? undefined);
  };

  const renameGlobalConversation = () => {
    if (!conversation) return;
    const title = window.prompt('对话名称', conversation.title);
    if (title?.trim()) {
      updateConversation(conversation.id, { title: title.trim() });
    }
  };

  const toggleGlobalApprovalMode = () => {
    setToolApprovalMode(
      toolApprovalMode === 'ask'
        ? 'review'
        : toolApprovalMode === 'review'
          ? 'auto'
          : 'ask',
    );
  };

  const addAssetFile = async (file: File, folderPath = '') => {
    try {
      const asset = await createAssetFromFile(file, folderPath);
      await addAsset(asset);
      pushToast(`资源「${file.name}」已加入资产库。`, 'success');
    } catch (error) {
      pushToast(error instanceof Error ? error.message : String(error), 'error', '资源过大');
    }
  };

  const sendGlobalChat = async () => {
    const prompt = chatDraft.trim();
    if (!prompt) return;
    let conversationId = activeConversationId;
    if (!conversationId) {
      conversationId = createConversation(prompt.slice(0, 24) || '全局对话').id;
    }
    setChatDraft('');
    const latestConversation = useChatStore
      .getState()
      .conversations.find((item) => item.id === conversationId);
    const executeTool =
      pluginAgentTools.length > 0
        ? async (call: ChatToolCall) => {
            const binding = pluginAgentTools.find(
              (item) => item.callName === call.function.name,
            );
            if (!binding) {
              throw new Error(`未知全局工具：${call.function.name}`);
            }
            let args: unknown;
            try {
              args = JSON.parse(call.function.arguments || '{}');
            } catch {
              throw new Error('工具参数不是有效 JSON');
            }
            if (toolApprovalMode === 'ask') {
              const approved = await requestGlobalToolApproval(call);
              if (!approved) throw new Error('用户拒绝了该全局工具调用。');
            }
            if (toolApprovalMode === 'review') {
              const decision = await reviewToolCall(call);
              if (!decision.allow) {
                throw new Error(
                  `自动审查拒绝了该全局工具调用：${decision.reason}`,
                );
              }
            }
            return invokePluginAgentTool(binding, args, pluginHostBridge);
          }
        : undefined;
    await sendMessage({
      conversationId,
      prompt,
      history: conversation?.messages ?? [],
      systemPrompt: await withSkillSystemPrompt({
        skills,
        prompt,
        projectId:
          useWorkspaceStore.getState().selectedProjectId ?? undefined,
        systemPrompt:
          '你是 Unlimited Works 全局创作助手，请直接给出可执行建议。',
      }),
      localFallback:
        '当前没有配置 API 密钥，已使用本地模拟回复。请在设置中填写 API 配置以调用真实模型。',
      attachmentAssets: (latestConversation?.attachments ?? [])
        .map((attachment) =>
          assets.find((asset) => asset.id === attachment.assetId),
        )
        .filter((asset): asset is (typeof assets)[number] => Boolean(asset)),
      ...(pluginAgentTools.length > 0
        ? {
            tools: pluginAgentTools.map((binding) => binding.definition),
            executeTool,
          }
        : {}),
    });
  };

  const attachGlobalConversationFile = async (file: File) => {
    let conversationId = activeConversationId;
    if (!conversationId) {
      conversationId = createConversation('新对话').id;
    }
    const target = useChatStore
      .getState()
      .conversations.find((item) => item.id === conversationId);
    if (!target) throw new Error('无法创建会话附件。');
    const asset = await createAssetFromFile(file);
    await addAsset(asset);
    const attachment: ChatAttachment = {
      id: crypto.randomUUID(),
      assetId: asset.id,
      name: asset.name,
      kind: asset.kind,
      mimeType: asset.mimeType,
    };
    updateConversation(conversationId, {
      attachments: [...(target.attachments ?? []), attachment].slice(0, 8),
    });
  };

  const removeGlobalConversationAttachment = (attachmentId: string) => {
    if (!activeConversationId || !conversation) return;
    updateConversation(activeConversationId, {
      attachments: (conversation.attachments ?? []).filter(
        (attachment) => attachment.id !== attachmentId,
      ),
    });
  };

  const exportWorkspace = () => {
    const settings = useSettingsStore.getState();
    const blob = new Blob(
      [
        JSON.stringify(
          {
            projects,
            conversations,
            assets,
            settings: {
              ...settings,
              globalApiKey: settings.includeSecrets ? settings.globalApiKey : '',
              apiChannels: Object.fromEntries(
                Object.entries(settings.apiChannels).map(([id, channel]) => [
                  id,
                  {
                    ...channel,
                    apiKey: settings.includeSecrets ? channel.apiKey : '',
                  },
                ]),
              ),
              cloudinaryApiSecret: settings.includeSecrets
                ? settings.cloudinaryApiSecret
                : '',
            },
            exportedAt: new Date().toISOString(),
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement('a');
    anchor.href = url;
    anchor.download = 'unlimited-works-workspace.json';
    anchor.click();
    URL.revokeObjectURL(url);
    pushToast('工作区数据已导出。', 'success');
  };
  const normalizedAssetFolderPath = normalizeAssetFolderPath(assetFolderPath);
  const assetBreadcrumbs = assetFolderBreadcrumbs(normalizedAssetFolderPath);
  const visibleAssetFolders = assetFolderChildren(
    folders,
    normalizedAssetFolderPath,
  );
  const visibleAssets = assets.filter(
    (asset) =>
      normalizeAssetFolderPath(asset.folderPath ?? '') ===
      normalizedAssetFolderPath,
  );
  const moveDroppedAssets = (
    event: React.DragEvent<HTMLElement>,
    folderPath: string,
  ) => {
    event.preventDefault();
    const ids = (
      event.dataTransfer.getData('application/x-uw-assets') ||
      event.dataTransfer.getData('text/plain')
    )
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    if (ids.length === 0) return;
    void moveAssets(ids, folderPath).catch((error) =>
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '移动资产失败',
      ),
    );
  };

  return (
    <>
      <div
        className="pointer-events-none fixed top-10 z-[100] flex min-w-[188px] items-center gap-1.5 rounded-full border border-zinc-200 bg-white/95 px-2.5 py-1 shadow-[0_8px_32px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:border-white/10 dark:bg-[#1b1b1d]/95"
        style={{ left: 'calc(var(--uw-sidebar-width) + 12px)' }}
      >
        <img src="/logo_dark.ico" alt="" className="size-8" />
        <div className="pointer-events-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => router.push('/canvas')}
            className="flex h-7 min-w-[78px] items-center justify-center gap-1.5 rounded-lg px-2 text-sm text-zinc-500 hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-zinc-200"
          >
            <span className="size-2 rounded-full bg-orange-400" />
            未命名
          </button>
          <button
            type="button"
            aria-label="新建标签页"
            title="新建标签页"
            onClick={() => router.push('/canvas')}
            className="grid size-8 place-items-center rounded-full text-zinc-500 hover:bg-black/5 dark:hover:bg-white/5"
          >
            <Plus size={16} />
          </button>
        </div>
      </div>

      <div
        className="fixed top-1/2 z-[90] flex -translate-y-1/2 flex-col items-center gap-1 rounded-full border border-zinc-200 bg-white/95 px-1.5 py-2 shadow-[0_8px_32px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:border-white/10 dark:bg-[#0a0a0c]/95"
        style={{ left: 'calc(var(--uw-sidebar-width) + 24px)' }}
      >
        <GlobalToolButton
          title="资产"
          active={panel === 'assets'}
          icon={<Package size={20} />}
          onClick={() => setPanel(panel === 'assets' ? null : 'assets')}
        />
        <GlobalToolButton
          title="AI 对话"
          active={panel === 'chat'}
          icon={<MessageSquare size={20} />}
          onClick={() => setPanel(panel === 'chat' ? null : 'chat')}
        />
        <GlobalToolButton
          title="工程管理"
          active={panel === 'projects'}
          icon={<Settings2 size={20} />}
          onClick={() => setPanel(panel === 'projects' ? null : 'projects')}
        />
        <GlobalToolButton
          title="保存/导出"
          active={panel === 'save'}
          icon={<Save size={20} />}
          onClick={() => setPanel(panel === 'save' ? null : 'save')}
        />
      </div>

      <div
        className="absolute bottom-4 z-[95] flex h-8 items-center gap-1 rounded-full border border-zinc-200 bg-white/95 px-1.5 shadow-island backdrop-blur-xl dark:border-white/10 dark:bg-[#0a0a0c]/95"
        style={{ left: 'calc(var(--uw-sidebar-width) + 16px)' }}
      >
        <button
          type="button"
          title="显示/隐藏小地图"
          className="grid size-6 place-items-center rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
        >
          <MapIcon size={13} />
        </button>
        <button
          type="button"
          aria-label="隐藏节点连线"
          title="隐藏节点连线"
          className="grid size-6 place-items-center rounded-full text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <MousePointer2 size={13} />
        </button>
        <div className="h-4 w-px bg-zinc-200 dark:bg-white/10" />
        <button
          type="button"
          title="重置缩放"
          onClick={() => router.push('/canvas')}
          className="h-6 rounded-full px-2 font-mono text-xs font-semibold text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10"
        >
          100%
        </button>
        <div className="h-4 w-px bg-zinc-200 dark:bg-white/10" />
        <button
          type="button"
          title="帮助"
          onClick={() => {
            setPanel(null);
            router.push('/canvas');
          }}
          className="grid size-6 place-items-center rounded-full text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <CircleHelp size={13} />
        </button>
      </div>

      {panel === 'assets' && (
        <GlobalPanelShell title="资产库" onClose={() => setPanel(null)}>
          <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-2 dark:border-white/10">
            <div className="flex min-w-0 items-center gap-1 text-[10px]">
              <button
                type="button"
                aria-label="返回资产根目录"
                onClick={() => setAssetFolderPath('')}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => moveDroppedAssets(event, '')}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <FolderOpen size={12} />
                资产
              </button>
              {assetBreadcrumbs.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  aria-label={`打开文件夹 ${item.label}`}
                  onClick={() => setAssetFolderPath(item.path)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => moveDroppedAssets(event, item.path)}
                  className="max-w-24 truncate rounded-md px-1.5 py-1 text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
                >
                  / {item.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="新建文件夹"
                onClick={() => {
                  const name = window.prompt('文件夹名称', '');
                  if (!name?.trim()) return;
                  void createFolder(name, normalizedAssetFolderPath).catch(
                    (error) =>
                      pushToast(
                        error instanceof Error ? error.message : String(error),
                        'error',
                        '创建文件夹失败',
                      ),
                  );
                }}
                className="grid size-7 place-items-center rounded-md text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <FolderPlus size={12} />
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[10px] text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10">
                <Plus size={12} />
                添加资源
                <input
                  type="file"
                  accept="image/*,video/*,audio/*,.glb,.gltf,.obj,.fbx"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) {
                      void addAssetFile(file, normalizedAssetFolderPath);
                    }
                    event.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {visibleAssetFolders.length === 0 && visibleAssets.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-xs text-zinc-500">
                <Package size={26} className="mb-2 text-zinc-300 dark:text-zinc-600" />
                暂无资产
              </div>
            ) : (
              <div className="space-y-3">
                {visibleAssetFolders.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {visibleAssetFolders.map((folder) => (
                      <button
                        key={folder.path}
                        type="button"
                        aria-label={`打开文件夹 ${folder.name}`}
                        onClick={() => setAssetFolderPath(folder.path)}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) =>
                          moveDroppedAssets(event, folder.path)
                        }
                        className="flex min-w-0 items-center gap-2 rounded-lg border border-zinc-200 p-2 text-left dark:border-white/10"
                      >
                        <Folder
                          size={15}
                          className="shrink-0 text-amber-500"
                          fill="currentColor"
                          fillOpacity={0.14}
                        />
                        <span className="truncate text-[10px] font-medium">
                          {folder.name}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {visibleAssets.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {visibleAssets.map((asset) => (
                      <div
                        key={asset.id}
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.setData(
                            'application/x-uw-assets',
                            asset.id,
                          );
                          event.dataTransfer.setData('text/plain', asset.id);
                        }}
                        className="overflow-hidden rounded-lg border border-zinc-200 dark:border-white/10"
                      >
                        <div className="flex aspect-square items-center justify-center bg-zinc-100 dark:bg-white/[.04]">
                          {asset.kind === 'image' ? (
                            <img src={asset.dataUrl} alt={asset.name} className="h-full w-full object-cover" />
                          ) : (
                            <ImageIcon size={22} className="text-zinc-400" />
                          )}
                        </div>
                        <div className="truncate px-2 py-1.5 text-[10px]">{asset.name}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </GlobalPanelShell>
      )}

      {panel === 'chat' && (
        <GlobalPanelShell
          title={conversation?.title ?? 'Unlimited Works Copilot'}
          onClose={() => setPanel(null)}
          side="right"
          headerActions={
            <>
              <AgentPresetLabel conversation={conversation} />
              <ChatJobsAction conversationId={activeConversationId} />
              <ChatSubagentsAction conversationId={activeConversationId} />
              <AgentTeamAction conversationId={activeConversationId} />
            </>
          }
        >
          <div className="flex min-h-0 flex-1">
            {historyOpen && (
              <aside className="flex w-[178px] shrink-0 flex-col border-r border-zinc-200 bg-zinc-50/90 dark:border-white/10 dark:bg-white/[.025]">
                <div className="flex h-9 items-center justify-between border-b border-zinc-200 px-2 dark:border-white/10">
                  <span className="text-[10px] font-medium">历史对话</span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      aria-label="创建当前对话分支"
                      title="创建对话分支"
                      onClick={() =>
                        conversation && branchConversation(conversation.id)
                      }
                      className="grid size-6 place-items-center rounded-md text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <GitBranch size={10} />
                    </button>
                    <button
                      type="button"
                      aria-label="重命名对话"
                      title="重命名"
                      onClick={renameGlobalConversation}
                      className="grid size-6 place-items-center rounded-md text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <Pencil size={10} />
                    </button>
                    <button
                      type="button"
                      aria-label="关闭历史对话"
                      onClick={() => setHistoryOpen(false)}
                      className="grid size-6 place-items-center rounded-md text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <X size={11} />
                    </button>
                  </div>
                </div>
                <div className="p-1.5">
                  <button
                    type="button"
                    onClick={createGlobalConversation}
                    className="flex h-8 w-full items-center gap-1.5 rounded-lg px-2 text-[10px] text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]"
                  >
                    <Plus size={11} />
                    新建对话
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-1">
                  {conversations.length === 0 ? (
                    <div className="grid h-24 place-items-center text-[10px] text-zinc-400">
                      暂无历史对话
                    </div>
                  ) : (
                    conversations.map((item) => (
                      <div
                        key={item.id}
                        className={`group flex items-center rounded-md ${
                          item.id === conversation?.id
                            ? 'bg-black/[.06] dark:bg-white/[.08]'
                            : 'hover:bg-black/[.03] dark:hover:bg-white/[.05]'
                        }`}
                      >
                        <button
                          type="button"
                          aria-label={`创建对话分支 ${item.title}`}
                          title="创建对话分支"
                          onClick={() => branchConversation(item.id)}
                          className="grid size-6 shrink-0 place-items-center rounded-md text-zinc-400 opacity-0 hover:bg-black/5 hover:text-zinc-700 group-hover:opacity-100 dark:hover:bg-white/10 dark:hover:text-zinc-200"
                        >
                          <GitBranch size={10} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConversationId(item.id);
                            setHistoryOpen(false);
                          }}
                          className="flex h-8 min-w-0 flex-1 items-center px-1 text-left text-[10px] text-zinc-500 dark:text-zinc-400"
                        >
                          <span className="truncate">{item.title}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`删除对话 ${item.title}`}
                          title="删除对话"
                          onClick={() => removeConversation(item.id)}
                          className="grid size-6 shrink-0 place-items-center rounded-md text-zinc-400 opacity-0 hover:bg-rose-500/10 hover:text-rose-500 group-hover:opacity-100"
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </aside>
            )}
            <div className="flex min-w-0 flex-1 flex-col">
          <div
            role="tablist"
            aria-label="会话视图"
            className="flex h-8 shrink-0 items-end gap-6 border-b border-zinc-200 px-3 dark:border-white/10"
          >
            {[
              ['chat', '对话'],
              ['trajectory', '轨迹'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={chatView === value}
                onClick={() =>
                  setChatView(value as 'chat' | 'trajectory')
                }
                className={`h-7 border-b-2 pb-1 text-xs font-medium ${
                  chatView === value
                    ? 'border-sky-500 text-zinc-900 dark:text-white'
                    : 'border-transparent text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
            <div className="ml-auto flex items-center gap-0.5 pb-1">
              <button
                type="button"
                aria-label="切换工具审批模式"
                title="切换工具审批模式"
                onClick={toggleGlobalApprovalMode}
                className={`inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[9px] ${
                  toolApprovalMode === 'ask'
                    ? 'text-amber-500 hover:bg-amber-500/10'
                    : toolApprovalMode === 'review'
                      ? 'text-violet-500 hover:bg-violet-500/10'
                      : 'text-emerald-500 hover:bg-emerald-500/10'
                }`}
              >
                {toolApprovalMode === 'auto' ? (
                  <Zap size={10} />
                ) : (
                  <ShieldCheck size={10} />
                )}
                {toolApprovalMode === 'ask'
                  ? '审批'
                  : toolApprovalMode === 'review'
                    ? '审查'
                    : '自动'}
              </button>
              <button
                type="button"
                aria-label="历史对话"
                onClick={() => setHistoryOpen((current) => !current)}
                className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[9px] text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]"
              >
                <MessageSquare size={10} />
                历史
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {chatView === 'trajectory' ? (
              <ChatTrajectoryView conversation={conversation} />
            ) : !conversation?.messages.length ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <Sparkles size={24} className="text-violet-500" />
                <h3 className="mt-3 text-sm font-semibold">今天一起创作点什么？</h3>
                <p className="mt-1 text-[11px] text-zinc-500">全局对话会在所有页面保持。</p>
              </div>
            ) : (
              conversation.messages.map((message) => (
                <div
                  key={message.id}
                  className={`rounded-xl px-3 py-2 text-xs leading-5 ${
                    message.role === 'user'
                      ? 'ml-10 bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'mr-10 border border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[.04] dark:text-zinc-300'
                  }`}
                >
                  {message.content}
                </div>
              ))
            )}
          </div>
          {chatView === 'chat' && (
          <div className="border-t border-zinc-200 p-2 dark:border-white/10">
            <div className="flex items-center px-1 pb-1">
              <ChatUsageMeter conversation={conversation} />
            </div>
            {conversation?.origin === 'subagent' ? (
              <div className="flex min-h-[54px] items-center justify-center rounded-xl border-[.5px] border-zinc-200 bg-zinc-50 px-4 py-2.5 text-center text-xs leading-5 text-zinc-500 dark:border-white/10 dark:bg-white/[.035]">
                一次性子智能体记录，不支持继续发送消息。
              </div>
            ) : (
              <>
                {(conversation?.attachments ?? []).length > 0 && (
                  <div className="mb-1.5 flex flex-wrap gap-1.5">
                    {(conversation?.attachments ?? []).map((attachment) => (
                      <span
                        key={attachment.id}
                        className="inline-flex max-w-full items-center gap-1 rounded-md bg-black/[.04] px-1.5 py-1 text-[9px] text-zinc-500 dark:bg-white/[.06]"
                      >
                        <Paperclip size={9} className="shrink-0" />
                        <span className="max-w-28 truncate">
                          {attachment.name}
                        </span>
                        <button
                          type="button"
                          aria-label={`移除附件 ${attachment.name}`}
                          onClick={() =>
                            removeGlobalConversationAttachment(attachment.id)
                          }
                          className="grid size-4 place-items-center rounded text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                        >
                          <X size={9} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="relative">
                  <textarea
                    value={chatDraft}
                    onChange={(event) => setChatDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        (event.metaKey || event.ctrlKey) &&
                        event.key === 'Enter'
                      ) {
                        event.preventDefault();
                        void sendGlobalChat();
                      }
                    }}
                    placeholder="随心输入"
                    className="h-20 w-full resize-none rounded-xl border border-zinc-200 bg-white p-3 pb-8 text-xs outline-none dark:border-white/10 dark:bg-white/[.04]"
                  />
                  <label className="absolute bottom-2 left-2 inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-[9px] text-zinc-400 hover:bg-black/5 hover:text-zinc-700 dark:hover:bg-white/10 dark:hover:text-zinc-200">
                    <Paperclip size={11} />
                    附件
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*,video/*,audio/*,.pdf,.txt,.md,.json"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) {
                          void attachGlobalConversationFile(file).catch(
                            (error) =>
                              pushToast(
                                error instanceof Error
                                  ? error.message
                                  : String(error),
                                'error',
                                '添加附件失败',
                              ),
                          );
                        }
                        event.target.value = '';
                      }}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    chatSending
                      ? activeConversationId &&
                        cancelActiveChatRun(activeConversationId)
                      : void sendGlobalChat()
                  }
                  className={`mt-2 h-8 w-full rounded-lg text-xs font-medium ${
                    chatSending
                      ? 'bg-rose-500 text-white hover:bg-rose-600'
                      : 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                  }`}
                >
                  {chatSending ? '停止生成' : '发送'}
                </button>
              </>
            )}
          </div>
          )}
            </div>
          </div>
        </GlobalPanelShell>
      )}

      {panel === 'projects' && (
        <div
          className="absolute top-1/2 z-[110] w-[240px] -translate-y-1/2 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-2xl dark:border-white/10 dark:bg-[#1b1b1d]"
          style={{ left: 'calc(var(--uw-sidebar-width) + 98px)' }}
        >
          <div className="px-2.5 pb-1.5 pt-1 text-[10px] font-medium uppercase tracking-wide text-zinc-400">
            工程管理
          </div>
          <button
            type="button"
            onClick={() => router.push('/canvas')}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs hover:bg-black/5 dark:hover:bg-white/[.06]"
          >
            <Plus size={14} />
            创建工程
          </button>
          <button
            type="button"
            onClick={() => router.push('/projects')}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs hover:bg-black/5 dark:hover:bg-white/[.06]"
          >
            <FolderOpen size={14} />
            打开工程
          </button>
          <div className="my-1 h-px bg-black/5 dark:bg-white/10" />
          {projects.slice(0, 5).map((project) => (
            <button
              key={project.id}
              type="button"
              onClick={() => router.push(`/canvas?project=${encodeURIComponent(project.id)}`)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-black/5 dark:hover:bg-white/[.06]"
            >
              <FolderOpen size={13} className="shrink-0 text-zinc-400" />
              <span className="truncate">{project.name}</span>
              <CheckCircle2 size={12} className="ml-auto text-emerald-500" />
            </button>
          ))}
        </div>
      )}

      {panel === 'save' && (
        <div
          className="absolute top-[56%] z-[110] w-[220px] -translate-y-1/2 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-2xl dark:border-white/10 dark:bg-[#1b1b1d]"
          style={{ left: 'calc(var(--uw-sidebar-width) + 98px)' }}
        >
          <button
            type="button"
            onClick={() => router.push('/canvas')}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs hover:bg-black/5 dark:hover:bg-white/[.06]"
          >
            <Save size={14} />
            打开画布工程
          </button>
          <button
            type="button"
            onClick={exportWorkspace}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs hover:bg-black/5 dark:hover:bg-white/[.06]"
          >
            <Download size={14} />
            导出工作区
          </button>
          <button
            type="button"
            onClick={() => router.push('/canvas')}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs hover:bg-black/5 dark:hover:bg-white/[.06]"
          >
            <Link2 size={14} />
            画布连接
          </button>
        </div>
      )}

      <Modal
        open={Boolean(pendingGlobalToolApproval)}
        onClose={() => resolveGlobalToolApproval(false)}
        title="工具调用审批"
        width="max-w-lg"
      >
        <div className="space-y-4 p-5">
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/[.06] p-4">
            <div className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400">
              {pendingGlobalToolApproval?.function.name}
            </div>
            <pre className="mt-2 max-h-[220px] overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-5 text-zinc-600 dark:text-zinc-300">
              {pendingGlobalToolApproval?.function.arguments}
            </pre>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => resolveGlobalToolApproval(false)}
              className="h-9 rounded-lg border border-zinc-200 px-3 text-sm text-zinc-600 hover:bg-black/5 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/[.06]"
            >
              拒绝
            </button>
            <button
              type="button"
              onClick={() => resolveGlobalToolApproval(true)}
              className="h-9 rounded-lg bg-zinc-900 px-3 text-sm font-medium text-white dark:bg-white dark:text-zinc-900"
            >
              允许执行
            </button>
          </div>
        </div>
      </Modal>

      <button
        type="button"
        aria-label="展开 UW Agent ChatPanel"
        onClick={() => setPanel(panel === 'chat' ? null : 'chat')}
        className="fixed bottom-6 right-6 z-[108] flex size-11 items-center justify-center overflow-hidden rounded-full border border-zinc-600/50 bg-zinc-800 p-1 text-white shadow-xl transition-all hover:border-zinc-500"
      >
        <img
          src="/agent-motion/motion-slow.png"
          alt=""
          aria-hidden="true"
          className="size-8 rounded-full object-cover"
        />
      </button>
    </>
  );
}

function GlobalToolButton({
  title,
  icon,
  active,
  onClick,
}: {
  title: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={title}
      title={title}
      onClick={onClick}
      className={`grid size-10 place-items-center rounded-full border transition-all active:scale-[.92] ${
        active
          ? 'border-zinc-300 bg-zinc-100 text-zinc-900 dark:border-white/15 dark:bg-white/10 dark:text-white'
          : 'border-transparent text-zinc-400 hover:border-zinc-200 hover:bg-black/5 hover:text-zinc-900 dark:hover:border-white/10 dark:hover:bg-white/[.06] dark:hover:text-white'
      }`}
    >
      {icon}
    </button>
  );
}

function GlobalPanelShell({
  title,
  side = 'left',
  onClose,
  headerActions,
  children,
}: {
  title: string;
  side?: 'left' | 'right';
  onClose: () => void;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <aside
      data-global-panel={side}
      className={`absolute top-[90px] z-[105] flex h-[min(620px,calc(100%-130px))] w-[360px] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-white/10 dark:bg-[#1b1b1d]/95 ${
        side === 'right' ? 'right-4' : ''
      }`}
      style={side === 'left' ? { left: 'calc(var(--uw-sidebar-width) + 86px)' } : undefined}
    >
      <header className="flex h-11 shrink-0 items-center border-b border-zinc-200 px-3 dark:border-white/10">
        <span className="text-xs font-semibold">{title}</span>
        {headerActions && (
          <div className="ml-auto mr-1">{headerActions}</div>
        )}
        <button
          type="button"
          aria-label={`关闭${title}`}
          onClick={onClose}
          className={`${headerActions ? '' : 'ml-auto '}grid size-7 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10`}
        >
          <X size={14} />
        </button>
      </header>
      {children}
    </aside>
  );
}

