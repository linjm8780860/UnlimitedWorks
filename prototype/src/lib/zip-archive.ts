export type ZipArchiveEntry = {
  name: string;
  compression: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
};

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

function u16(bytes: DataView, offset: number) {
  return bytes.getUint16(offset, true);
}

function u32(bytes: DataView, offset: number) {
  return bytes.getUint32(offset, true);
}

function safeName(name: string) {
  const normalized = name.replace(/\\/g, '/');
  if (
    !normalized ||
    normalized.startsWith('/') ||
    normalized.includes('..') ||
    /^[a-zA-Z]:/.test(normalized)
  ) {
    throw new Error(`ZIP 资源路径越界：${name}`);
  }
  return normalized;
}

export function readZipEntries(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= 0; offset -= 1) {
    if (view.getUint32(offset, true) === EOCD_SIGNATURE) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP 缺少目录结束记录');
  const count = u16(view, eocd + 10);
  let offset = u32(view, eocd + 16);
  const entries: ZipArchiveEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > bytes.length || u32(view, offset) !== CENTRAL_SIGNATURE) {
      throw new Error('ZIP 目录记录无效');
    }
    const nameLength = u16(view, offset + 28);
    const extraLength = u16(view, offset + 30);
    const commentLength = u16(view, offset + 32);
    const nameEnd = offset + 46 + nameLength;
    if (nameEnd > bytes.length) throw new Error('ZIP 文件目录越界');
    const name = new TextDecoder().decode(bytes.slice(offset + 46, nameEnd));
    entries.push({
      name: safeName(name),
      compression: u16(view, offset + 10),
      compressedSize: u32(view, offset + 20),
      uncompressedSize: u32(view, offset + 24),
      localHeaderOffset: u32(view, offset + 42),
    });
    offset = nameEnd + extraLength + commentLength;
  }
  return entries;
}

export async function readZipEntry(
  bytes: Uint8Array,
  entry: ZipArchiveEntry,
) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    entry.localHeaderOffset + 30 > bytes.length ||
    u32(view, entry.localHeaderOffset) !== LOCAL_SIGNATURE
  ) {
    throw new Error(`ZIP 本地记录无效：${entry.name}`);
  }
  const nameLength = u16(view, entry.localHeaderOffset + 26);
  const extraLength = u16(view, entry.localHeaderOffset + 28);
  const start = entry.localHeaderOffset + 30 + nameLength + extraLength;
  const end = start + entry.compressedSize;
  if (end > bytes.length) throw new Error(`ZIP 文件内容越界：${entry.name}`);
  const compressed = bytes.slice(start, end);
  if (entry.compression === 0) return compressed;
  if (entry.compression !== 8) {
    throw new Error(`ZIP 使用了不支持的压缩算法：${entry.compression}`);
  }
  const stream = new Blob([compressed])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readZipArchive(bytes: Uint8Array) {
  const entries = readZipEntries(bytes).filter(
    (entry) => !entry.name.endsWith('/'),
  );
  return Promise.all(
    entries.map(async (entry) => ({
      ...entry,
      bytes: await readZipEntry(bytes, entry),
    })),
  );
}
