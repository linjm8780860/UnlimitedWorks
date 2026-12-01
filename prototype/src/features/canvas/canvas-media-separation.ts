import { createId } from '@/lib/id';
import type { AssetItem, CanvasNode } from '@/lib/types';
import { downloadProviderAsset } from '@/lib/provider-generation';
import { separateAudioWithRunningHub } from '@/lib/runninghub-audio-separation';
import {
  runningHubActiveKey,
  runningHubBaseUrl,
  useWorkflowAppStore,
} from '@/features/workflows/workflow-app-store';
import type { CanvasVocalSeparationMode } from './canvas-media-separation-node';

function audioExtension(taskFormat: string | undefined, dataUrl: string) {
  const preferred = taskFormat?.toLowerCase().replace(/^\./, '');
  if (preferred && /^(mp3|wav|m4a|aac|flac|ogg|opus)$/.test(preferred)) {
    return preferred;
  }
  const mime = /^data:audio\/([^;,]+)/i.exec(dataUrl)?.[1]?.toLowerCase();
  if (mime === 'mpeg') return 'mp3';
  if (mime && /^(wav|m4a|aac|flac|ogg|opus)$/.test(mime)) return mime;
  return 'mp3';
}

export async function separateCanvasMediaSource({
  sourceNode,
  sourceAsset,
  mode,
  signal,
  onProviderTask,
}: {
  sourceNode: CanvasNode;
  sourceAsset: AssetItem;
  mode: CanvasVocalSeparationMode;
  signal?: AbortSignal;
  onProviderTask?: (taskId: string, baseUrl: string) => void;
}) {
  if (sourceAsset.kind !== 'audio' && sourceAsset.kind !== 'video') {
    throw new Error('人声分离仅支持音频或视频源');
  }
  const workflow = useWorkflowAppStore.getState().runningHubWorkflowConfig;
  const apiKey = runningHubActiveKey(workflow).key.trim();
  if (!apiKey) throw new Error('RunningHUB API Key 未配置');
  const baseUrl = runningHubBaseUrl(workflow.activeSite);
  const task = await separateAudioWithRunningHub({
    baseUrl,
    apiKey,
    sourceUrl: sourceAsset.dataUrl,
    mode,
    signal,
  });
  onProviderTask?.(task.taskId, task.apiBaseUrl);
  const dataUrl = await downloadProviderAsset(task.audioUrl, signal);
  const extension = audioExtension(task.fileformat, dataUrl);
  const asset: AssetItem = {
    id: createId('asset'),
    name: `${sourceNode.title}-${mode === 'vocals' ? '人声' : '背景音'}-${Date.now()}.${extension}`,
    kind: 'audio',
    mimeType:
      extension === 'wav'
        ? 'audio/wav'
        : extension === 'm4a'
          ? 'audio/mp4'
          : extension === 'flac'
            ? 'audio/flac'
            : 'audio/mpeg',
    dataUrl,
    size: 0,
    createdAt: Date.now(),
    sourceNodeId: sourceNode.id,
  };
  return { task, asset, mode };
}
