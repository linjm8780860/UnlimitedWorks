'use client';

import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  EyeOff,
  FolderPlus,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useShellStore } from '@/features/app-shell/shell-store';
import { useByteDanceSettingsStore } from '@/features/settings/byte-dance-settings-store';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';
import {
  createVolcengineAssetGroup,
  detectJimengCli,
  listVolcengineAssetGroups,
  testVolcengineCredential,
} from '@/lib/byte-dance-service';
import type {
  VolcengineAssetGroup,
  VolcengineAuthMode,
  VolcengineCredentialConfig,
} from '@/lib/types';

const jimengInstallCommand =
  'curl -fsSL https://jimeng.jianying.com/cli | bash';

type StatusMessage = {
  kind: 'ok' | 'error';
  text: string;
};

export function ByteDanceSettings() {
  const pushToast = useShellStore((state) => state.pushToast);
  const credentialConfig = useByteDanceSettingsStore(
    (state) => state.volcengineCredentialConfig,
  );
  const assetConfig = useByteDanceSettingsStore(
    (state) => state.volcengineAssetConfig,
  );
  const setCredentialConfig = useByteDanceSettingsStore(
    (state) => state.setVolcengineCredentialConfig,
  );
  const setAssetConfig = useByteDanceSettingsStore(
    (state) => state.setVolcengineAssetConfig,
  );
  const [secretVisible, setSecretVisible] = useState(false);
  const [testingCredential, setTestingCredential] = useState(false);
  const [credentialStatus, setCredentialStatus] =
    useState<StatusMessage | null>(null);
  const [assetGroups, setAssetGroups] = useState<VolcengineAssetGroup[]>([]);
  const [refreshingGroups, setRefreshingGroups] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [assetStatus, setAssetStatus] = useState<StatusMessage | null>(null);
  const [jimengAvailable, setJimengAvailable] = useState<boolean | null>(null);
  const [jimengVersion, setJimengVersion] = useState('');
  const [detectingJimeng, setDetectingJimeng] = useState(false);

  const activeCredentialId =
    credentialConfig.authMode === 'api-key'
      ? credentialConfig.apiKeyId
      : credentialConfig.accessKeyId;
  const activeCredentialSecret =
    credentialConfig.authMode === 'api-key'
      ? credentialConfig.apiKeySecret
      : credentialConfig.secretAccessKey;

  const credentialReady = Boolean(
    activeCredentialId.trim() && activeCredentialSecret.trim(),
  );

  const updateCredential = (
    patch: Partial<VolcengineCredentialConfig>,
  ) => {
    setCredentialStatus(null);
    setCredentialConfig({ ...credentialConfig, ...patch });
  };

  const updateAssetConfig = (patch: Partial<typeof assetConfig>) => {
    setAssetStatus(null);
    setAssetConfig({ ...assetConfig, ...patch });
  };

  const testCredential = async () => {
    if (!credentialReady) {
      setCredentialStatus({
        kind: 'error',
        text:
          credentialConfig.authMode === 'api-key'
            ? '请填写 API Key ID 与 API Key Secret'
            : '请完整填写 Access Key ID 与 Secret Access Key',
      });
      return;
    }
    setTestingCredential(true);
    setCredentialStatus(null);
    try {
      const result = await testVolcengineCredential(credentialConfig);
      setCredentialStatus({
        kind: result.ok ? 'ok' : 'error',
        text: result.ok
          ? result.message || '连接成功，凭证鉴权有效'
          : result.message || '凭证验证失败',
      });
      recordRuntimeLog(
        result.ok ? 'INFO' : 'WARN',
        'byte-dance-credentials',
        result.ok ? 'Volcengine credentials valid' : result.message,
        { authMode: credentialConfig.authMode, status: result.status },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setCredentialStatus({ kind: 'error', text: message });
      recordRuntimeLog('ERROR', 'byte-dance-credentials', message);
    } finally {
      setTestingCredential(false);
    }
  };

  const refreshGroups = async () => {
    if (!credentialReady) {
      setAssetStatus({
        kind: 'error',
        text: '请在 ByteDance API 中配置当前火山引擎凭证',
      });
      return;
    }
    if (!assetConfig.projectName.trim()) {
      setAssetStatus({ kind: 'error', text: '请配置火山引擎 ProjectName' });
      return;
    }
    setRefreshingGroups(true);
    setAssetStatus(null);
    try {
      const result = await listVolcengineAssetGroups(
        assetConfig,
        credentialConfig,
      );
      setAssetGroups(result.items);
      setAssetStatus({
        kind: 'ok',
        text: `连接成功，共 ${result.totalCount} 个资产组`,
      });
      recordRuntimeLog(
        'INFO',
        'byte-dance-assets',
        'Volcengine asset groups refreshed',
        { count: result.items.length, totalCount: result.totalCount },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setAssetStatus({ kind: 'error', text: message });
      recordRuntimeLog('WARN', 'byte-dance-assets', message);
    } finally {
      setRefreshingGroups(false);
    }
  };

  const createGroup = async () => {
    const name = groupName.trim();
    if (!name || creatingGroup) return;
    if (!credentialReady) {
      setAssetStatus({
        kind: 'error',
        text: '请在 ByteDance API 中配置当前火山引擎凭证',
      });
      return;
    }
    setCreatingGroup(true);
    setAssetStatus(null);
    try {
      const group = await createVolcengineAssetGroup(
        assetConfig,
        credentialConfig,
        name,
      );
      setAssetGroups((current) => [
        group,
        ...current.filter((item) => item.id !== group.id),
      ]);
      setGroupName('');
      setAssetStatus({
        kind: 'ok',
        text: `已创建资产组“${name}”`,
      });
    } catch (error) {
      setAssetStatus({
        kind: 'error',
        text: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setCreatingGroup(false);
    }
  };

  const detectJimeng = async () => {
    setDetectingJimeng(true);
    try {
      const result = await detectJimengCli();
      setJimengAvailable(result.available);
      setJimengVersion(result.version ?? '');
    } catch {
      setJimengAvailable(false);
      setJimengVersion('');
    } finally {
      setDetectingJimeng(false);
    }
  };

  useEffect(() => {
    void detectJimeng();
  }, []);

  const copyInstallCommand = async () => {
    try {
      await navigator.clipboard.writeText(jimengInstallCommand);
      pushToast('安装命令已复制。', 'success');
    } catch {
      pushToast('无法访问剪贴板。', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-zinc-200 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-zinc-800 dark:text-zinc-100">
              <ShieldCheck size={15} />
              火山引擎访问控制
            </div>
            <div className="mt-1 text-[10px] leading-[22px] text-zinc-500">
              ByteDance API 全局凭证
            </div>
          </div>
          <div className="flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-white/10 dark:bg-black/20">
            {(
              [
                ['access-key', 'Access Key'],
                ['api-key', 'API Key'],
              ] as Array<[VolcengineAuthMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setSecretVisible(false);
                  updateCredential({ authMode: mode });
                }}
                className={`h-7 px-3 text-[10px] transition-colors ${
                  credentialConfig.authMode === mode
                    ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/15 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <CredentialField
            label={
              credentialConfig.authMode === 'api-key'
                ? 'API Key ID'
                : 'Access Key ID'
            }
            value={activeCredentialId}
            onChange={(value) =>
              updateCredential(
                credentialConfig.authMode === 'api-key'
                  ? { apiKeyId: value }
                  : { accessKeyId: value },
              )
            }
          />
          <CredentialField
            label={
              credentialConfig.authMode === 'api-key'
                ? 'API Key Secret'
                : 'Secret Access Key'
            }
            value={activeCredentialSecret}
            secret
            secretVisible={secretVisible}
            onToggleSecret={() => setSecretVisible((current) => !current)}
            onChange={(value) =>
              updateCredential(
                credentialConfig.authMode === 'api-key'
                  ? { apiKeySecret: value }
                  : { secretAccessKey: value },
              )
            }
          />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="text-[10px] text-zinc-500">
            {credentialConfig.authMode === 'api-key'
              ? '当前使用 API Key Bearer 鉴权'
              : '当前全局使用 V4 签名'}
          </div>
          <button
            type="button"
            onClick={() => void testCredential()}
            disabled={testingCredential}
            className="inline-flex h-8 w-[92px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 text-xs text-zinc-600 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
            title="测试火山引擎 Visual 鉴权"
          >
            {testingCredential ? (
              <LoaderCircle size={12} className="animate-spin" />
            ) : (
              <RefreshCw size={12} />
            )}
            测试连接
          </button>
        </div>
        {credentialStatus && <StatusLine status={credentialStatus} />}
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5">
        <div className="mb-[25px] flex items-start justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-zinc-800 dark:text-zinc-100">
              火山引擎私域素材库
            </div>
            <div className="mt-1 text-[10px] text-zinc-500">
              ark Universal OpenAPI · 2024-01-01
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshGroups()}
            disabled={refreshingGroups}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-xs text-zinc-600 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
            title="测试连接并刷新资产组"
          >
            {refreshingGroups ? (
              <LoaderCircle size={12} className="animate-spin" />
            ) : (
              <RefreshCw size={12} />
            )}
            测试连接
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <AssetField
            label="ProjectName"
            value={assetConfig.projectName}
            placeholder="default"
            onChange={(projectName) => updateAssetConfig({ projectName })}
          />
          <AssetField
            label="默认 Asset Group ID"
            value={assetConfig.defaultGroupId}
            placeholder="group-..."
            onChange={(defaultGroupId) =>
              updateAssetConfig({ defaultGroupId })
            }
          />
        </div>
        <div className="mt-[14px] border-t border-zinc-200 pt-5 dark:border-white/10">
          <div className="mb-[10px] flex items-center gap-2">
            <Database size={13} className="text-zinc-500" />
            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              资产组
            </span>
            <span className="text-[10px] text-zinc-400">
              {assetGroups.length}
            </span>
          </div>
          <div className="flex gap-2">
            <input
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void createGroup();
              }}
              placeholder="新资产组名称"
              className="h-8 min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-800 outline-none dark:border-white/10 dark:bg-black/20 dark:text-zinc-200 dark:placeholder:text-zinc-600"
            />
            <button
              type="button"
              onClick={() => void createGroup()}
              disabled={creatingGroup || !groupName.trim()}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
              title="创建资产组"
              aria-label="新建资产组"
            >
              {creatingGroup ? (
                <LoaderCircle size={12} className="animate-spin" />
              ) : (
                <FolderPlus size={12} />
              )}
            </button>
          </div>
          {assetGroups.length > 0 && (
            <div className="mt-3 max-h-44 divide-y divide-zinc-200 overflow-y-auto rounded-lg border border-zinc-200 dark:divide-white/10 dark:border-white/10">
              {assetGroups.map((group) => {
                const selected = group.id === assetConfig.defaultGroupId;
                return (
                  <div
                    key={group.id}
                    className="flex min-h-10 items-center gap-3 px-2.5 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] text-zinc-700 dark:text-zinc-200">
                        {group.name || '未命名资产组'}
                      </div>
                      <div className="truncate font-mono text-[9px] text-zinc-400 dark:text-zinc-600">
                        {group.id}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={selected}
                      onClick={() =>
                        updateAssetConfig({ defaultGroupId: group.id })
                      }
                      className={`inline-flex items-center gap-1 text-[10px] ${
                        selected
                          ? 'text-emerald-500'
                          : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
                      }`}
                    >
                      {selected && <Check size={11} />}
                      {selected ? '默认组' : '设为默认'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {assetStatus && <StatusLine status={assetStatus} />}
        </div>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            即梦 CLI
          </div>
          <div className="flex items-center gap-2">
            {jimengAvailable === true && (
              <div className="flex items-center gap-1.5">
                <CheckCircle2 size={12} className="text-emerald-400" />
                <span className="text-[10px] text-emerald-400">
                  {jimengVersion ? `v${jimengVersion}` : '已安装'}
                </span>
              </div>
            )}
            {jimengAvailable === false && (
              <div className="flex items-center gap-1.5">
                <XCircle size={12} className="text-red-400" />
                <span className="text-[10px] leading-[22px] text-red-400">
                  未安装
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => void detectJimeng()}
              disabled={detectingJimeng}
              className="flex h-[30px] items-center gap-1 rounded px-2 text-[10px] text-zinc-500 transition-colors hover:bg-black/5 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-white/10"
            >
              {detectingJimeng ? (
                <LoaderCircle size={10} className="animate-spin" />
              ) : (
                <RefreshCw size={10} />
              )}
              检测
            </button>
          </div>
        </div>
        {jimengAvailable === false && (
          <div className="space-y-2">
            <div className="text-xs text-zinc-600 dark:text-zinc-400">
              请先安装即梦 CLI：
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-zinc-100 p-2 font-mono text-[10px] text-zinc-700 dark:bg-black/30 dark:text-zinc-300">
              <code className="flex-1 select-all leading-[22px]">
                {jimengInstallCommand}
              </code>
              <button
                type="button"
                onClick={() => void copyInstallCommand()}
                title="复制"
                aria-label="复制即梦 CLI 安装命令"
                className="rounded p-1 transition-colors hover:bg-black/10 dark:hover:bg-white/10"
              >
                <Copy size={12} />
              </button>
            </div>
            <div className="text-[10px] leading-[22px] text-zinc-400 dark:text-zinc-500">
              安装完成后点击「检测」按钮确认。
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function CredentialField({
  label,
  value,
  secret = false,
  secretVisible = false,
  onToggleSecret,
  onChange,
}: {
  label: string;
  value: string;
  secret?: boolean;
  secretVisible?: boolean;
  onToggleSecret?: () => void;
  onChange: (value: string) => void;
}) {
  return (
    <label className="space-y-[3px]">
      <span className="text-[10px] leading-6 text-zinc-600 dark:text-zinc-400">
        {label}
      </span>
      <div className="relative">
        <input
          type={secret && !secretVisible ? 'password' : 'text'}
          value={value}
          aria-label={label}
          autoComplete={secret ? 'new-password' : 'off'}
          onChange={(event) => onChange(event.target.value)}
          className="h-8 w-full rounded-lg border border-zinc-200 bg-white px-2.5 pr-9 text-xs text-zinc-800 outline-none dark:border-white/10 dark:bg-black/20 dark:text-zinc-200"
        />
        {secret && (
          <button
            type="button"
            onClick={onToggleSecret}
            title="显示密钥"
            aria-label={secretVisible ? '隐藏密钥' : '显示密钥'}
            className="absolute right-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-zinc-500 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10"
          >
            {secretVisible ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
        )}
      </div>
    </label>
  );
}

function AssetField({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="space-y-[3px]">
      <span className="text-[10px] leading-[19px] text-zinc-600 dark:text-zinc-400">
        {label}
      </span>
      <input
        value={value}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-8 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-800 outline-none dark:border-white/10 dark:bg-black/20 dark:text-zinc-200 dark:placeholder:text-zinc-600"
      />
    </label>
  );
}

function StatusLine({ status }: { status: StatusMessage }) {
  return (
    <div
      className={`mt-3 flex items-center gap-1.5 text-[10px] ${
        status.kind === 'ok' ? 'text-emerald-500' : 'text-red-400'
      }`}
    >
      {status.kind === 'ok' ? (
        <CheckCircle2 size={11} />
      ) : (
        <XCircle size={11} />
      )}
      <span>{status.text}</span>
    </div>
  );
}
