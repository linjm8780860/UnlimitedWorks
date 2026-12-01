import { createId } from '@/lib/id';
import type { AssetItem } from '@/lib/types';
import { useSettingsStore } from '@/features/settings/settings-store';

const MAX_ASSET_BYTES = 25 * 1024 * 1024;

function assetKind(
  mimeType: string,
  name: string,
): AssetItem['kind'] {
  return mimeType.startsWith('video/')
    ? 'video'
    : mimeType.startsWith('audio/')
      ? 'audio'
      : mimeType.includes('model') || /\.(glb|gltf|obj|fbx)$/i.test(name)
        ? '3d'
        : 'image';
}

export async function createAssetFromDataUrl(input: {
  name: string;
  mimeType: string;
  dataUrl: string;
  size: number;
  folderPath?: string;
}): Promise<AssetItem> {
  if (input.size > MAX_ASSET_BYTES) {
    throw new Error('单个本地资源当前限制为 25MB。');
  }
  const kind = assetKind(input.mimeType, input.name);
  const settings = useSettingsStore.getState();
  const compressed =
    kind === 'image' && settings.autoCompressLargeImages
      ? await compressImage(
          input.dataUrl,
          settings.compressionPixelThreshold,
          settings.compressionMaxEdge,
          settings.compressionQuality,
        )
      : null;
  const finalDataUrl = compressed?.dataUrl ?? input.dataUrl;
  return {
    id: createId('asset'),
    name: input.name,
    kind,
    mimeType:
      compressed?.mimeType ?? (input.mimeType || 'application/octet-stream'),
    dataUrl: finalDataUrl,
    size: compressed?.size ?? input.size,
    createdAt: Date.now(),
    ...(input.folderPath ? { folderPath: input.folderPath } : {}),
  };
}

export async function createAssetFromFile(
  file: File,
  folderPath = '',
): Promise<AssetItem> {
  if (file.size > MAX_ASSET_BYTES) {
    throw new Error('单个本地资源当前限制为 25MB。');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
  return createAssetFromDataUrl({
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    dataUrl,
    size: file.size,
    folderPath,
  });
}

async function compressImage(
  dataUrl: string,
  thresholdMegapixels: number,
  maxEdge: number,
  quality: number,
) {
  const image = new Image();
  image.src = dataUrl;
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('图片解码失败'));
  });
  const pixels = image.naturalWidth * image.naturalHeight;
  const threshold = Math.max(0.1, thresholdMegapixels) * 1_000_000;
  const longestEdge = Math.max(image.naturalWidth, image.naturalHeight);
  if (pixels <= threshold && longestEdge <= maxEdge) return null;
  const scale = Math.min(1, maxEdge / longestEdge);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = window.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(image, 0, 0, width, height);
  const mimeType = 'image/webp';
  const compressedDataUrl = canvas.toDataURL(
    mimeType,
    Math.max(0.1, Math.min(1, quality / 100)),
  );
  const base64 = compressedDataUrl.split(',')[1] ?? '';
  return {
    dataUrl: compressedDataUrl,
    mimeType,
    size: Math.round((base64.length * 3) / 4),
  };
}

