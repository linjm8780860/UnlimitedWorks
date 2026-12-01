'use client';

import { LoaderCircle, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { useSettingsStore } from '@/features/settings/settings-store';
import { usePromptsStore } from '@/features/settings/prompts-store';
import type { AssetItem } from '@/lib/types';
import {
  captureVideoFrameAsset,
  requestImageAnalysis,
} from '../canvas-image-operations';
import { requestCanvasReversePrompt } from '../canvas-reverse-prompt';

type VisionAction = 'reverse-prompt' | 'analyze';

export function CanvasVisionActionDialog({
  open,
  asset,
  action,
  onClose,
  onCreateTextNode,
}: {
  open: boolean;
  asset?: AssetItem;
  action: VisionAction;
  onClose: () => void;
  onCreateTextNode: (content: string, title: string) => void;
}) {
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);
  const settings = useSettingsStore();
  const agents = usePromptsStore((state) => state.agents);

  useEffect(() => {
    if (!open) return;
    setResult('');
    setError('');
    setRunning(false);
  }, [asset?.id, action, open]);

  const run = async () => {
    if (!asset) return;
    setRunning(true);
    setError('');
    try {
      const imageDataUrl =
        asset.kind === 'video'
          ? (await captureVideoFrameAsset(asset)).dataUrl
          : asset.dataUrl;
      if (action === 'reverse-prompt') {
        const agent = agents.find(
          (item) => item.id === settings.reversePromptAgentId,
        );
        const reversePrompt = await requestCanvasReversePrompt({
          asset: {
            ...asset,
            dataUrl: imageDataUrl,
          },
          modelId: settings.reversePromptModelId,
          settings,
          agentPrompt: agent?.systemPrompt,
        });
        setResult(reversePrompt.zh);
      } else {
        const prompt =
          '分析这段视频的代表性画面。总结镜头内容、主体动作、构图、光线、色彩、视觉风格和可能存在的问题，并给出可执行的改进建议。';
        setResult(
          await requestImageAnalysis(imageDataUrl, prompt),
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRunning(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={action === 'reverse-prompt' ? '反推提示词' : '视频分析'}
      width="max-w-3xl"
    >
      <div className="space-y-4 p-5">
        {asset?.kind === 'image' ? (
          <img
            src={asset.dataUrl}
            alt={asset.name}
            className="max-h-[360px] w-full rounded-xl bg-zinc-100 object-contain dark:bg-black/30"
          />
        ) : asset?.kind === 'video' ? (
          <video
            src={asset.dataUrl}
            controls
            className="max-h-[360px] w-full rounded-xl bg-black object-contain"
          />
        ) : (
          <div className="rounded-xl border border-zinc-200 p-4 text-xs text-zinc-500 dark:border-white/10">
            请先为当前节点添加图片或视频资源。
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!asset || running}
            onClick={() => void run()}
            className="SettingsAction disabled:opacity-40"
          >
            {running ? (
              <LoaderCircle size={13} className="animate-spin" />
            ) : (
              <Sparkles size={13} />
            )}
            {running
              ? '正在分析…'
              : action === 'reverse-prompt'
                ? '开始反推提示词'
                : '开始分析视频'}
          </button>
        </div>

        {(result || error) && (
          <textarea
            value={error || result}
            onChange={(event) => {
              if (!error) setResult(event.target.value);
            }}
            className={`h-[220px] w-full resize-none rounded-xl border p-3 font-mono text-xs leading-5 outline-none ${
              error
                ? 'border-rose-500/30 bg-rose-500/[.05] text-rose-500'
                : 'border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-white/10 dark:bg-white/[.03] dark:text-zinc-200'
            }`}
          />
        )}

        {result && !error && (
          <div className="flex justify-end">
            <button
              type="button"
              className="SettingsAction"
              onClick={() => {
                onCreateTextNode(
                  result,
                  action === 'reverse-prompt' ? '反推提示词结果' : '视频分析结果',
                );
                onClose();
              }}
            >
              创建文本节点
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
