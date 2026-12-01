import { readZipArchive } from '@/lib/zip-archive';

const modelExtensions = [
  'ply',
  'glb',
  'gltf',
  'obj',
  'usdz',
  'usd',
  'fbx',
  'stl',
] as const;

const mimeByExtension: Record<string, string> = {
  ply: 'application/octet-stream',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  obj: 'model/obj',
  usdz: 'model/vnd.usdz+zip',
  usd: 'model/vnd.usda',
  fbx: 'application/octet-stream',
  stl: 'model/stl',
};

function dataUrlParts(dataUrl: string) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!match) throw new Error('Tripo 下载结果不是有效的 Data URL');
  const mimeType = match[1] || 'application/octet-stream';
  const content = match[3] || '';
  const bytes = match[2]
    ? Uint8Array.from(atob(content), (character) => character.charCodeAt(0))
    : new TextEncoder().encode(decodeURIComponent(content));
  return { mimeType, bytes };
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, offset + chunkSize),
    );
  }
  return btoa(binary);
}

function asDataUrl(bytes: Uint8Array, extension: string) {
  return `data:${mimeByExtension[extension] ?? 'application/octet-stream'};base64,${bytesToBase64(bytes)}`;
}

function extensionFromPath(path: string) {
  const match = /\.([a-z0-9]+)(?:[?#]|$)/i.exec(path);
  return match?.[1]?.toLowerCase();
}

function supportedExtension(value: string | undefined) {
  return modelExtensions.includes(
    value as (typeof modelExtensions)[number],
  )
    ? value
    : undefined;
}

function isZip(bytes: Uint8Array, mimeType: string) {
  return (
    /zip/i.test(mimeType) ||
    (bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
        (bytes[2] === 0x05 && bytes[3] === 0x06)))
  );
}

export async function normalizeTripoModelDataUrl(input: {
  dataUrl: string;
  preferredFormat?: string;
  sourceUrl?: string;
}) {
  const parsed = dataUrlParts(input.dataUrl);
  const preferred = supportedExtension(
    input.preferredFormat?.toLowerCase(),
  );
  if (!isZip(parsed.bytes, parsed.mimeType)) {
    return {
      dataUrl: input.dataUrl,
      extension:
        preferred ??
        supportedExtension(extensionFromPath(input.sourceUrl ?? '')) ??
        'glb',
    };
  }

  const files = (await readZipArchive(parsed.bytes)).filter(
    (entry) =>
      !entry.name.startsWith('__MACOSX/') &&
      supportedExtension(extensionFromPath(entry.name)),
  );
  const selected =
    (preferred &&
      files.find(
        (entry) => extensionFromPath(entry.name) === preferred,
      )) ||
    files.find((entry) => /\.glb$/i.test(entry.name)) ||
    files[0];
  if (!selected) throw new Error('Tripo ZIP 包中未找到支持的 3D 模型文件');
  const extension =
    supportedExtension(extensionFromPath(selected.name)) ?? 'glb';
  return {
    dataUrl: asDataUrl(selected.bytes, extension),
    extension,
  };
}
