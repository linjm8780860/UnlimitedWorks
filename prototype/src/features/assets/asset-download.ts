import type { AssetItem } from '@/lib/types';
import {
  detectDesktopBridge,
  selectDesktopPath,
  writeDesktopBinaryFile,
} from '@/platform/desktop-bridge';

const extensionByMime: Record<string, string> = {
  'application/gltf+json': 'gltf',
  'application/json': 'json',
  'application/octet-stream': 'bin',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/webm': 'weba',
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'model/gltf+json': 'gltf',
  'model/gltf-binary': 'glb',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

function mimeFromDataUrl(value: string) {
  const match = /^data:([^;,]+)/i.exec(value);
  return match?.[1]?.trim().toLowerCase() ?? '';
}

function extensionFromName(value: string) {
  const match = /\.([a-zA-Z0-9]{1,10})$/.exec(
    value.split(/[?#]/, 1)[0] ?? '',
  );
  return match?.[1]?.toLowerCase() ?? '';
}

export function assetDownloadFileName(asset: AssetItem) {
  const sanitized =
    asset.name
      .trim()
      .replace(/[\\/:*?"<>|\u0000]/g, '_')
      .replace(/\s+/g, ' ')
      .slice(0, 180) || asset.id;
  if (extensionFromName(sanitized)) return sanitized;
  const extension =
    extensionByMime[mimeFromDataUrl(asset.dataUrl)] ||
    (asset.kind === 'image'
      ? 'png'
      : asset.kind === 'video'
        ? 'mp4'
        : asset.kind === 'audio'
          ? 'mp3'
          : asset.kind === 'workflow'
            ? 'json'
            : 'glb');
  return `${sanitized}.${extension}`;
}

function appendExtensionIfMissing(path: string, filename: string) {
  if (extensionFromName(path)) return path;
  return `${path}.${extensionFromName(filename) || 'bin'}`;
}

function browserDownload(asset: AssetItem, filename: string) {
  const anchor = document.createElement('a');
  anchor.href = asset.dataUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export async function downloadAssetFile(asset: AssetItem) {
  const filename = assetDownloadFileName(asset);
  if (
    detectDesktopBridge().capabilities.nativeFileSystem &&
    /^data:[^;,]+;base64,/i.test(asset.dataUrl)
  ) {
    const selection = await selectDesktopPath('file', '保存资产');
    if (selection.canceled) return 'cancelled' as const;
    if (!selection.path) {
      throw new Error('桌面宿主未返回资产保存路径。');
    }
    await writeDesktopBinaryFile(
      appendExtensionIfMissing(selection.path, filename),
      asset.dataUrl,
    );
    return 'saved' as const;
  }
  browserDownload(asset, filename);
  return 'downloaded' as const;
}
