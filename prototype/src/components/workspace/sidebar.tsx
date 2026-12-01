'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ChevronDown,
  Clock3,
  Ellipsis,
  FolderOpen,
  FolderPlus,
  House,
  LayoutDashboard,
  MessageSquare,
  Moon,
  Puzzle,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Popover, MenuItem } from '@/components/ui/popover';
import { Modal } from '@/components/ui/modal';
import { useShellStore } from '@/features/app-shell/shell-store';
import { useWorkspaceStore } from '@/features/workspace/workspace-store';
import { useChatStore } from '@/features/chat/chat-store';

const navItems = [
  { href: '/', label: '首页', icon: House },
  { href: '/projects', label: '项目', icon: FolderOpen },
  { href: '/canvas', label: '画布', icon: LayoutDashboard },
  { href: '/skills', label: '技能', icon: Sparkles },
  { href: '/plugins', label: '插件', icon: Puzzle },
  { href: '/automations', label: '自动化任务', icon: Clock3 },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const theme = useShellStore((state) => state.theme);
  const toggleTheme = useShellStore((state) => state.toggleTheme);
  const sidebarCollapsed = useShellStore((state) => state.sidebarCollapsed);
  const sidebarWidth = useShellStore((state) => state.sidebarWidth);
  const setSidebarWidth = useShellStore((state) => state.setSidebarWidth);
  const openSettings = useShellStore((state) => state.openSettings);
  const activeProjectId = useShellStore((state) => state.activeProjectId);
  const workspaceDialogOpen = useShellStore((state) => state.workspaceDialogOpen);
  const openWorkspaceDialog = useShellStore((state) => state.openWorkspaceDialog);
  const closeWorkspaceDialog = useShellStore((state) => state.closeWorkspaceDialog);
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const setSelectedWorkspaceId = useWorkspaceStore(
    (state) => state.setSelectedWorkspaceId,
  );
  const addWorkspace = useWorkspaceStore((state) => state.addWorkspace);
  const projects = useWorkspaceStore((state) => state.projects);
  const setSelectedProjectId = useWorkspaceStore(
    (state) => state.setSelectedProjectId,
  );
  const removeProject = useWorkspaceStore((state) => state.removeProject);
  const conversations = useChatStore((state) => state.conversations);
  const activeConversationId = useChatStore((state) => state.activeConversationId);
  const setActiveConversationId = useChatStore(
    (state) => state.setActiveConversationId,
  );
  const createConversation = useChatStore((state) => state.createConversation);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [viewOpen, setViewOpen] = useState(false);
  const [workspaceName, setWorkspaceName] = useState('');
  const [workspacePath, setWorkspacePath] = useState('');
  const [sortMode, setSortMode] = useState<'manual' | 'updated'>('manual');
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());
  const resizeRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const filteredConversations = conversations.filter((conversation) =>
    conversation.title.toLowerCase().includes(searchText.trim().toLowerCase()),
  );
  const connectedProject =
    activeProjectId
      ? projects.find((project) => project.id === activeProjectId) ?? null
      : null;
  const connectedProjectConversations = connectedProject
    ? filteredConversations.filter(
        (conversation) => conversation.projectId === connectedProject.id,
      )
    : [];

  const onResizeStart = (event: React.PointerEvent) => {
    if (sidebarCollapsed) return;
    resizeRef.current = { startX: event.clientX, startWidth: sidebarWidth };
    const onMove = (moveEvent: PointerEvent) => {
      if (!resizeRef.current) return;
      const next = Math.max(
        160,
        Math.min(280, resizeRef.current.startWidth + moveEvent.clientX - resizeRef.current.startX),
      );
      setSidebarWidth(next);
    };
    const onUp = () => {
      resizeRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const submitWorkspace = () => {
    const name = workspaceName.trim();
    if (!name) return;
    addWorkspace(name, workspacePath.trim() || `~/UnlimitedWorks/${name}`);
    closeWorkspaceDialog();
    setWorkspaceName('');
    setWorkspacePath('');
  };

  const workspaceModal = (
    <Modal
      open={workspaceDialogOpen}
      onClose={closeWorkspaceDialog}
      title="添加工作区"
      width="max-w-md"
    >
      <div className="space-y-4 p-5">
        <label className="block">
          <span className="mb-1.5 block text-xs text-zinc-500">工作区名称</span>
          <input
            value={workspaceName}
            onChange={(event) => setWorkspaceName(event.target.value)}
            autoFocus
            placeholder="我的工作区"
            className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm outline-none dark:border-white/10 dark:bg-white/[.04]"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs text-zinc-500">工程目录</span>
          <input
            value={workspacePath}
            onChange={(event) => setWorkspacePath(event.target.value)}
            placeholder="~/UnlimitedWorks/我的工作区"
            className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm outline-none dark:border-white/10 dark:bg-white/[.04]"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={closeWorkspaceDialog}
            className="h-9 rounded-lg px-3 text-sm text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
          >
            取消
          </button>
          <button
            type="button"
            onClick={submitWorkspace}
            className="h-9 rounded-lg bg-zinc-900 px-3 text-sm font-medium text-white dark:bg-white dark:text-zinc-900"
          >
            添加
          </button>
        </div>
      </div>
    </Modal>
  );

  if (sidebarCollapsed) {
    return (
      <>
      <aside
        id="workspace-sidebar"
        data-testid="workspace-sidebar"
        data-expanded="false"
        className="fixed bottom-0 left-0 top-8 z-[150] flex w-12 flex-col items-center border-r border-white/[.06] bg-[#141414] py-3 text-zinc-400 dark:border-white/[.06] dark:bg-[#141414] light:border-zinc-200 light:bg-white light:text-zinc-500"
      >
        <nav aria-label="主导航" className="flex flex-col gap-1">
          {navItems.map((item) => (
            <SidebarNavItem
              key={item.href}
              {...item}
              compact
              active={pathname === item.href}
            />
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-1">
          <button
            type="button"
            aria-label={theme === 'dark' ? '当前深色主题，切换为浅色' : '当前浅色主题，切换为深色'}
            title={theme === 'dark' ? '切换为浅色' : '切换为深色'}
            onClick={toggleTheme}
            className="grid size-9 place-items-center rounded-lg hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-white"
          >
            {theme === 'dark' ? (
              <Moon size={18} strokeWidth={1.6} />
            ) : (
              <Sun size={18} strokeWidth={1.6} />
            )}
          </button>
          <button
            type="button"
            aria-label="设置"
            title="设置"
            onClick={() => openSettings()}
            className="grid size-9 place-items-center rounded-lg hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-white"
          >
            <Settings size={18} strokeWidth={1.6} />
          </button>
        </div>
      </aside>
      {workspaceModal}
      </>
    );
  }

  return (
    <aside
      id="workspace-sidebar"
      data-testid="workspace-sidebar"
      data-expanded="true"
      className="fixed bottom-0 left-0 top-8 z-[150] flex flex-col border-r border-white/[.06] bg-[#141414] px-2 py-3 dark:border-white/[.06] dark:bg-[#141414] dark:text-zinc-200 light:border-zinc-200 light:bg-white light:text-zinc-800"
      style={{ width: sidebarWidth }}
    >
      <nav aria-label="主导航" className="flex flex-col gap-1">
        {navItems.map((item) => (
          <SidebarNavItem key={item.href} {...item} active={pathname === item.href} />
        ))}
      </nav>

      <div className="mt-2 flex min-h-0 flex-1 flex-col border-t border-white/[.06] pt-2 dark:border-white/[.06] light:border-zinc-200">
        <div className="flex items-center gap-0.5 px-1.5 pb-1">
          <span className="flex-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
            工作区
          </span>
          <button
            type="button"
            aria-label="搜索会话"
            onClick={() => setSearchOpen((current) => !current)}
            className="grid size-6 place-items-center rounded-md text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-zinc-100"
          >
            <Search size={14} strokeWidth={1.6} />
          </button>
          <Popover
            open={viewOpen}
            onClose={() => setViewOpen(false)}
            align="right"
            className="w-[190px]"
            trigger={
              <button
                type="button"
                aria-label="视图选项"
                aria-expanded={viewOpen}
                onClick={() => setViewOpen((current) => !current)}
                className="grid size-6 place-items-center rounded-md text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-zinc-100"
              >
                <SlidersHorizontal size={14} strokeWidth={1.6} />
              </button>
            }
          >
            <div className="px-2 pb-1 pt-1 text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-400">
              排序方式
            </div>
            <MenuItem
              title="手动排序"
              selected={sortMode === 'manual'}
              onClick={() => {
                setSortMode('manual');
                setViewOpen(false);
              }}
              trailing={sortMode === 'manual' ? <span>✓</span> : undefined}
            />
            <MenuItem
              title="最近更新"
              selected={sortMode === 'updated'}
              onClick={() => {
                setSortMode('updated');
                setViewOpen(false);
              }}
              trailing={sortMode === 'updated' ? <span>✓</span> : undefined}
            />
            <div className="my-1.5 h-px bg-black/5 dark:bg-white/10" />
            <MenuItem
              title="展开全部"
              onClick={() => {
                setCollapsedSections(new Set());
                setViewOpen(false);
              }}
            />
            <MenuItem
              title="折叠全部"
              onClick={() => {
                setCollapsedSections(new Set(workspaces.map((workspace) => workspace.id)));
                setViewOpen(false);
              }}
            />
            <div className="my-1.5 h-px bg-black/5 dark:bg-white/10" />
            <MenuItem title="只看当前工作区" trailing={<span className="text-zinc-400">⌘</span>} />
          </Popover>
          <button
            type="button"
            aria-label="添加工作区"
            title="添加工作区"
            onClick={openWorkspaceDialog}
            className="grid size-6 place-items-center rounded-md text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-zinc-100"
          >
            <FolderPlus size={14} strokeWidth={1.6} />
          </button>
        </div>

        {searchOpen && (
          <div className="mb-1 px-1.5">
            <input
              aria-label="搜索会话名称"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="搜索会话名称"
              className="h-8 w-full rounded-lg border border-zinc-200 bg-white px-2 text-xs outline-none placeholder:text-zinc-400 focus:border-zinc-300 dark:border-white/10 dark:bg-white/[.05] dark:focus:border-white/20"
              autoFocus
            />
          </div>
        )}

        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto chat-panel-scrollbar">
          {connectedProject ? (
            <ConnectedProjectSection
              project={connectedProject}
              conversations={connectedProjectConversations}
              activeConversationId={activeConversationId}
              collapsed={collapsedSections.has(connectedProject.id)}
              onToggle={() =>
                setCollapsedSections((current) => {
                  const next = new Set(current);
                  if (next.has(connectedProject.id)) {
                    next.delete(connectedProject.id);
                  } else {
                    next.add(connectedProject.id);
                  }
                  return next;
                })
              }
              onSelectProject={() =>
                setSelectedProjectId(connectedProject.id)
              }
              onNewSession={() => {
                createConversation('新对话', connectedProject.id);
                router.push('/');
              }}
              onSelectConversation={(conversationId) => {
                setActiveConversationId(conversationId);
                router.push('/');
              }}
              onSetPrimary={() =>
                setSelectedProjectId(connectedProject.id)
              }
              onRemove={() => removeProject(connectedProject.id)}
            />
          ) : workspaces.length === 0 ? (
            <div className="px-2.5 py-1 text-[11px] leading-4 text-zinc-500">
              用输入框上方的选择器添加工作区
            </div>
          ) : (
            workspaces.map((workspace) => {
              const isCollapsed = collapsedSections.has(workspace.id);
              const workspaceConversations = filteredConversations.filter(
                (conversation) => conversation.projectId === workspace.id,
              );
              return (
                <div key={workspace.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedWorkspaceId(workspace.id);
                      setCollapsedSections((current) => {
                        const next = new Set(current);
                        if (next.has(workspace.id)) next.delete(workspace.id);
                        else next.add(workspace.id);
                        return next;
                      });
                    }}
                    className="flex h-8 w-full items-center gap-2 rounded-md px-1.5 text-left text-xs text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-zinc-100"
                  >
                    <ChevronDown
                      size={12}
                      className={`transition-transform ${isCollapsed ? '-rotate-90' : ''}`}
                    />
                    <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
                  </button>
                  {!isCollapsed && (
                    <div className="ml-3 border-l border-white/[.06] pl-1 dark:border-white/[.06] light:border-zinc-200">
                      {workspaceConversations.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            const conversation = createConversation('新对话', workspace.id);
                            router.push('/');
                            setActiveConversationId(conversation.id);
                          }}
                          className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[11px] text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]"
                        >
                          <MessageSquare size={12} />
                          新建对话
                        </button>
                      ) : (
                        workspaceConversations.map((conversation) => (
                          <button
                            type="button"
                            key={conversation.id}
                            onClick={() => {
                              setActiveConversationId(conversation.id);
                              router.push('/');
                            }}
                            className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[11px] transition-colors ${
                              activeConversationId === conversation.id
                                ? 'bg-black/5 text-zinc-900 dark:bg-white/[.08] dark:text-white'
                                : 'text-zinc-500 hover:bg-black/5 hover:text-zinc-800 dark:hover:bg-white/[.06] dark:hover:text-zinc-200'
                            }`}
                          >
                            <MessageSquare size={12} />
                            <span className="truncate">{conversation.title}</span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="mt-auto flex flex-col gap-1 border-t border-white/[.06] pt-3 dark:border-white/[.06] light:border-zinc-200">
        <button
          type="button"
          aria-label={
            theme === 'dark' ? '当前深色主题，切换为浅色' : '当前浅色主题，切换为深色'
          }
          title={theme === 'dark' ? '当前深色主题，点击切换为浅色' : '当前浅色主题，点击切换为深色'}
          onClick={toggleTheme}
          className="flex h-9 w-full shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-zinc-100 light:text-zinc-500"
        >
          {theme === 'dark' ? (
            <Moon size={18} strokeWidth={1.6} />
          ) : (
            <Sun size={18} strokeWidth={1.6} />
          )}
          <span>{theme === 'dark' ? '深色模式' : '浅色模式'}</span>
        </button>
        <button
          type="button"
          aria-label="设置"
          onClick={() => openSettings()}
          className="flex h-9 w-full shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-zinc-100 light:text-zinc-500"
        >
          <Settings size={18} strokeWidth={1.6} />
          <span>设置</span>
        </button>
      </div>

      <div
        role="separator"
        aria-label="调整侧栏宽度"
        onPointerDown={onResizeStart}
        className="absolute inset-y-0 -right-[3px] z-20 w-[6px] cursor-col-resize bg-transparent"
      />
      {workspaceModal}
    </aside>
  );
}

function ConnectedProjectSection({
  project,
  conversations,
  activeConversationId,
  collapsed,
  onToggle,
  onSelectProject,
  onNewSession,
  onSelectConversation,
  onSetPrimary,
  onRemove,
}: {
  project: { id: string; name: string; path: string };
  conversations: Array<{ id: string; title: string }>;
  activeConversationId: string | null;
  collapsed: boolean;
  onToggle: () => void;
  onSelectProject: () => void;
  onNewSession: () => void;
  onSelectConversation: (id: string) => void;
  onSetPrimary: () => void;
  onRemove: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleTitle = collapsed ? '展开会话' : '折叠会话';
  const testPath = project.path.toLowerCase();

  return (
    <div>
      <div className="group group/workspace flex h-[34px] items-center rounded-lg px-2 text-zinc-100 hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-zinc-100">
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-label={toggleTitle}
          title={toggleTitle}
          data-testid={`sidebar-workspace-toggle-${testPath}`}
          onClick={onToggle}
          className="group/toggle flex h-5 w-4 shrink-0 items-center justify-center rounded-md"
        >
          <span className="inline-flex text-sky-500 group-hover/workspace:hidden group-focus-visible/toggle:hidden">
            <ProjectFolderIcon />
          </span>
          <span className="hidden group-hover/workspace:inline-flex group-focus-visible/toggle:inline-flex">
            <ProjectChevronIcon collapsed={collapsed} />
          </span>
        </button>
        <button
          type="button"
          title={project.path}
          onClick={onSelectProject}
          className="ml-1.5 flex min-w-0 flex-1 items-center gap-1.5 rounded-md py-0.5 text-left text-zinc-400"
        >
          <span className="truncate text-[12px]">{project.name}</span>
        </button>
        <button
          type="button"
          title="新会话"
          aria-label="新会话"
          data-testid={`sidebar-workspace-new-session-${testPath}`}
          onClick={onNewSession}
          className="ml-1.5 grid size-6 shrink-0 place-items-center rounded-md text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-zinc-100"
        >
          <Plus size={13} strokeWidth={1.8} />
        </button>
        <Popover
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          align="left"
          className="!mt-1.5 !w-[176px] !min-w-[176px] !translate-x-[2px] !rounded-xl !p-1"
          panelProps={{ role: 'menu' }}
          trigger={
            <button
              type="button"
              title="更多"
              aria-label="更多"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              data-testid={`sidebar-workspace-more-${testPath}`}
              onClick={() => setMenuOpen((current) => !current)}
              className="ml-0.5 grid size-6 shrink-0 place-items-center rounded-md text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-zinc-100"
            >
              <Ellipsis size={13} strokeWidth={1.8} />
            </button>
          }
        >
          <div className="text-[12px] text-zinc-300">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSetPrimary();
                setMenuOpen(false);
              }}
              className="flex h-7 w-full items-center rounded-md px-2.5 text-left hover:bg-black/5 dark:hover:bg-white/[.07]"
            >
              设为主工作区
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onRemove();
                setMenuOpen(false);
              }}
              className="flex h-7 w-full items-center rounded-md px-2.5 text-left hover:bg-black/5 dark:hover:bg-white/[.07]"
            >
              从列表移除
            </button>
          </div>
        </Popover>
      </div>

      {!collapsed && (
        <div className="ml-4 space-y-0.5 py-0.5">
          {conversations.length === 0 ? (
            <div className="px-2 py-1 text-[11px] text-zinc-500">
              暂无会话
            </div>
          ) : (
            conversations.map((conversation) => (
              <div
                key={conversation.id}
                className="group flex h-8 items-center gap-1"
              >
                <button
                  type="button"
                  title={conversation.title}
                  onClick={() => onSelectConversation(conversation.id)}
                  className={`flex h-7 min-w-0 flex-1 items-center rounded-md px-2 text-left text-[12px] transition-colors ${
                    activeConversationId === conversation.id
                      ? 'bg-black/5 text-zinc-900 dark:bg-white/[.08] dark:text-white'
                      : 'text-zinc-500 hover:bg-black/5 hover:text-zinc-800 dark:hover:bg-white/[.06] dark:hover:text-zinc-200'
                  }`}
                >
                  <span className="truncate">{conversation.title}</span>
                </button>
                <button
                  type="button"
                  title="更多"
                  aria-label="更多会话操作"
                  className="grid size-6 shrink-0 place-items-center rounded-md text-zinc-400 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/[.06]"
                >
                  <Ellipsis size={13} strokeWidth={1.8} />
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function ProjectFolderIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      strokeWidth="1"
    >
      <path
        d="M2.55912 7.93683C2.67584 7.49906 3.0723 7.19446 3.52536 7.19446H13.6491C14.3061 7.19446 14.7846 7.81725 14.6153 8.45209L13.4411 12.856C13.3244 13.2938 12.9279 13.5984 12.4748 13.5984H2.35113C1.69411 13.5984 1.21562 12.9756 1.38489 12.3407L2.55912 7.93683Z"
        fill="currentColor"
        opacity="0.16"
      />
      <path
        d="M13.6491 6.69446C14.6346 6.69453 15.3522 7.62895 15.0983 8.58118L13.9245 12.9845C13.7494 13.6412 13.1539 14.0988 12.4743 14.0988H2.35126C1.36574 14.0988 0.648153 13.1643 0.902044 12.212L2.07587 7.80774C2.25102 7.15128 2.84567 6.69455 3.52509 6.69446H13.6491ZM3.52509 7.69446C3.29865 7.69455 3.10004 7.84674 3.04169 8.06555L1.86786 12.4698C1.78345 12.7872 2.02285 13.0988 2.35126 13.0988H12.4743C12.7007 13.0988 12.8992 12.9463 12.9577 12.7277L14.1325 8.32336C14.2171 8.00598 13.9776 7.69453 13.6491 7.69446H3.52509Z"
        fill="currentColor"
      />
      <path
        d="M4.7666 1.90137C5.13227 1.90144 5.48571 2.03525 5.75977 2.27734L7.27246 3.61328C7.36379 3.69382 7.48174 3.73828 7.60352 3.73828H12.3994C13.2276 3.73841 13.8993 4.41005 13.8994 5.23828V6.7168C13.8183 6.70327 13.735 6.69436 13.6494 6.69434H12.8994V5.23828C12.8993 4.96233 12.6754 4.73841 12.3994 4.73828H7.60352C7.23781 4.73828 6.88446 4.60438 6.61035 4.3623L5.09766 3.02637C5.00636 2.94576 4.88838 2.90144 4.7666 2.90137H2.0498C1.77366 2.90137 1.5498 3.12523 1.5498 3.40137V9.78223L0.902344 12.2119C0.648452 13.1642 1.36604 14.0986 2.35156 14.0986H2.0498C1.2214 14.0986 0.549838 13.427 0.549805 12.5986V3.40137C0.549805 2.57294 1.22138 1.90137 2.0498 1.90137H4.7666Z"
        fill="currentColor"
      />
    </svg>
  );
}

function ProjectChevronIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      strokeWidth="1"
      className={`transition-transform duration-150 ${
        collapsed ? '' : 'rotate-90'
      }`}
    >
      <path
        d="M5.5 4.5C5.5 4.40714 5.52586 4.31612 5.57467 4.23713C5.62349 4.15815 5.69334 4.09431 5.77639 4.05279C5.85945 4.01126 5.95242 3.99368 6.0449 4.00202C6.13738 4.01036 6.22572 4.04429 6.3 4.1L10.967 7.6C11.0291 7.64657 11.0795 7.70697 11.1142 7.77639C11.1489 7.84582 11.167 7.92238 11.167 8C11.167 8.07762 11.1489 8.15418 11.1142 8.22361C11.0795 8.29303 11.0291 8.35343 10.967 8.4L6.3 11.9C6.22572 11.9557 6.13738 11.9896 6.0449 11.998C5.95242 12.0063 5.85945 11.9887 5.77639 11.9472C5.69334 11.9057 5.62349 11.8419 5.57467 11.7629C5.52586 11.6839 5.5 11.5929 5.5 11.5V4.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function SidebarNavItem({
  href,
  label,
  icon: Icon,
  active,
  compact = false,
}: {
  href: string;
  label: string;
  icon: typeof House;
  active: boolean;
  compact?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={compact ? label : undefined}
      className={`flex h-9 shrink-0 items-center rounded-lg text-[13px] leading-normal transition-colors ${
        compact ? 'w-9 justify-center' : 'w-full gap-2.5 px-2.5'
      } ${
        active
          ? 'bg-black/[.06] text-zinc-950 dark:bg-white/[.09] dark:text-white light:bg-zinc-100'
          : 'text-zinc-400 hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-zinc-100 light:text-zinc-500'
      }`}
    >
      <Icon size={18} strokeWidth={1.6} className="shrink-0" />
      {!compact && <span>{label}</span>}
    </Link>
  );
}

