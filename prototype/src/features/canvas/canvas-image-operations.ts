import { createId } from '@/lib/id';
import type { AssetItem } from '@/lib/types';
import { requestChatCompletion } from '@/lib/api';
import { resolveChatRuntimeConfig } from '@/features/chat/chat-service';
import { useChatStore } from '@/features/chat/chat-store';

export async function gridSplitImageAsset(asset: AssetItem) {
  const image = new Image();
  image.src = asset.dataUrl;
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('图片加载失败'));
  });
  if (!image.naturalWidth || !image.naturalHeight) {
    throw new Error('图片尺寸无效');
  }
  const tileWidth = Math.floor(image.naturalWidth / 3);
  const tileHeight = Math.floor(image.naturalHeight / 3);
  const generatedAssets: AssetItem[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      const canvas = window.document.createElement('canvas');
      canvas.width = tileWidth;
      canvas.height = tileHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('浏览器不支持图片拆切');
      context.drawImage(
        image,
        column * tileWidth,
        row * tileHeight,
        tileWidth,
        tileHeight,
        0,
        0,
        tileWidth,
        tileHeight,
      );
      generatedAssets.push({
        id: createId('asset'),
        name: `${asset.name.replace(/\.[^.]+$/, '')}-${row * 3 + column + 1}.png`,
        kind: 'image',
        mimeType: 'image/png',
        dataUrl: canvas.toDataURL('image/png'),
        size: 0,
        createdAt: Date.now(),
      });
    }
  }
  return generatedAssets;
}

export async function captureVideoFrameAsset(
  asset: AssetItem,
  timeSeconds = 0,
) {
  const video = window.document.createElement('video');
  video.src = asset.dataUrl;
  video.muted = true;
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('视频加载失败'));
  });
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  const targetTime = Math.min(
    Math.max(0, timeSeconds),
    Math.max(0, duration - 0.01),
  );
  await new Promise<void>((resolve, reject) => {
    if (Math.abs(video.currentTime - targetTime) < 0.01) {
      resolve();
      return;
    }
    const timeout = window.setTimeout(
      () => reject(new Error('视频定位超时')),
      5_000,
    );
    video.onseeked = () => {
      window.clearTimeout(timeout);
      resolve();
    };
    video.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error('视频加载失败'));
    };
    video.currentTime = targetTime;
  });
  const canvas = window.document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器不支持视频截帧');
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return {
    id: createId('asset'),
    name: `${asset.name.replace(/\.[^.]+$/, '')}-frame-${targetTime.toFixed(2)}s.png`,
    kind: 'image',
    mimeType: 'image/png',
    dataUrl: canvas.toDataURL('image/png'),
    size: 0,
    createdAt: Date.now(),
  } satisfies AssetItem;
}

export async function captureVideoFramesAssets(
  asset: AssetItem,
  count = 9,
) {
  const video = window.document.createElement('video');
  video.src = asset.dataUrl;
  video.muted = true;
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('视频加载失败'));
  });
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  if (duration <= 0) throw new Error('无法读取视频时长');
  const assets: AssetItem[] = [];
  for (let index = 0; index < count; index += 1) {
    const time = (duration * (index + 0.5)) / count;
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(
        () => reject(new Error('视频帧提取超时')),
        5_000,
      );
      video.onseeked = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('视频帧提取失败'));
      };
      video.currentTime = Math.min(time, Math.max(0, duration - 0.01));
    });
    const canvas = window.document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('浏览器不支持视频帧提取');
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    assets.push({
      id: createId('asset'),
      name: `${asset.name.replace(/\.[^.]+$/, '')}-frame-${index + 1}.png`,
      kind: 'image',
      mimeType: 'image/png',
      dataUrl: canvas.toDataURL('image/png'),
      size: 0,
      createdAt: Date.now(),
    });
  }
  return assets;
}

export function grayscaleImageAsset(asset: AssetItem) {
  return new Promise<AssetItem>((resolve, reject) => {
    const image = new Image();
    image.src = asset.dataUrl;
    image.onload = () => {
      const canvas = window.document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) {
        reject(new Error('浏览器不支持图片处理'));
        return;
      }
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      for (let index = 0; index < pixels.data.length; index += 4) {
        const gray =
          pixels.data[index] * 0.299 +
          pixels.data[index + 1] * 0.587 +
          pixels.data[index + 2] * 0.114;
        pixels.data[index] = gray;
        pixels.data[index + 1] = gray;
        pixels.data[index + 2] = gray;
      }
      context.putImageData(pixels, 0, 0);
      resolve({
        id: createId('asset'),
        name: `${asset.name.replace(/\.[^.]+$/, '')}-grayscale.png`,
        kind: 'image',
        mimeType: 'image/png',
        dataUrl: canvas.toDataURL('image/png'),
        size: 0,
        createdAt: Date.now(),
      });
    };
    image.onerror = () => reject(new Error('图片加载失败'));
  });
}

export async function requestImageAnalysis(
  imageDataUrl: string,
  prompt: string,
  modelId?: string,
) {
  const runtime = resolveChatRuntimeConfig(
    modelId || useChatStore.getState().selectedModel,
  );
  if (!runtime.apiKey.trim()) {
    throw new Error('请先在设置中配置支持视觉输入的 API 密钥。');
  }
  return requestChatCompletion({
    baseUrl: runtime.baseUrl,
    apiKey: runtime.apiKey,
    model: runtime.modelName,
    messages: [
      {
        role: 'system',
        content:
          '你是 Unlimited Works 的视觉分析助手。只输出用户要求的结果，不要解释工具调用过程。',
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: imageDataUrl } },
        ],
      },
    ],
  });
}
