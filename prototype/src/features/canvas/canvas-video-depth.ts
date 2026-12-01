import type { AssetItem } from '@/lib/types';
import { createId } from '@/lib/id';
import { requestDepthInference } from '@/lib/api';
import { captureVideoFramesAssets } from './canvas-image-operations';

type DepthSequenceProgress = {
  phase: 'inference' | 'stabilization';
  completed: number;
  total: number;
};

type DepthSequenceOptions = {
  endpoint?: string;
  apiKey?: string;
  model?: string;
  frameCount?: number;
  stabilizationStrength?: number;
  edgeThreshold?: number;
  signal?: AbortSignal;
  onProgress?: (progress: DepthSequenceProgress) => void;
  inferDepth?: (image: string, index: number) => Promise<string>;
  inferDepthBatch?: (images: string[]) => Promise<string[]>;
};

function assetSizeFromDataUrl(dataUrl: string) {
  const base64 = dataUrl.split(',')[1] ?? '';
  return Math.round((base64.length * 3) / 4);
}

function loadImage(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('深度图加载失败'));
    image.src = dataUrl;
  });
}

function drawImageData(image: HTMLImageElement, width: number, height: number) {
  const canvas = window.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('浏览器不支持深度时序平滑');
  context.drawImage(image, 0, 0, width, height);
  return {
    canvas,
    context,
    pixels: context.getImageData(0, 0, width, height),
  };
}

function depthAssetFromUrl(
  source: AssetItem,
  depthUrl: string,
  index: number,
) {
  const mimeMatch = /^data:([^;,]+)/i.exec(depthUrl);
  const baseName = source.name.replace(/\.[^.]+$/, '');
  return {
    id: createId('asset'),
    name: `${baseName}-depth-seq-${String(index + 1).padStart(2, '0')}.png`,
    kind: 'image',
    mimeType: mimeMatch?.[1] || 'image/png',
    dataUrl: depthUrl,
    size: assetSizeFromDataUrl(depthUrl),
    createdAt: Date.now(),
  } satisfies AssetItem;
}

export async function stabilizeDepthSequence(
  assets: AssetItem[],
  options: {
    strength?: number;
    edgeThreshold?: number;
    onProgress?: (progress: DepthSequenceProgress) => void;
  } = {},
) {
  if (assets.length < 2) return assets;
  const strength = Math.max(0, Math.min(0.95, options.strength ?? 0.35));
  const edgeThreshold = Math.max(
    0,
    Math.min(1, options.edgeThreshold ?? 0.12),
  );
  const stabilized: AssetItem[] = [];
  let previousImage: HTMLImageElement | null = null;
  let width = 0;
  let height = 0;

  for (const [index, asset] of assets.entries()) {
    const image = await loadImage(asset.dataUrl);
    if (!previousImage) {
      width = image.naturalWidth;
      height = image.naturalHeight;
    }
    const current = drawImageData(image, width, height);
    if (previousImage) {
      const previous = drawImageData(previousImage, width, height);
      for (let pixel = 0; pixel < current.pixels.data.length; pixel += 4) {
        const currentLuma =
          current.pixels.data[pixel] * 0.299 +
          current.pixels.data[pixel + 1] * 0.587 +
          current.pixels.data[pixel + 2] * 0.114;
        const previousLuma =
          previous.pixels.data[pixel] * 0.299 +
          previous.pixels.data[pixel + 1] * 0.587 +
          previous.pixels.data[pixel + 2] * 0.114;
        const difference = Math.abs(currentLuma - previousLuma) / 255;
        const edgeWeight =
          difference <= edgeThreshold
            ? 1
            : Math.max(
                0,
                1 -
                  (difference - edgeThreshold) /
                    Math.max(1e-6, 1 - edgeThreshold),
              );
        const temporalWeight = strength * edgeWeight;
        for (let channel = 0; channel < 3; channel += 1) {
          current.pixels.data[pixel + channel] = Math.round(
            current.pixels.data[pixel + channel] * (1 - temporalWeight) +
              previous.pixels.data[pixel + channel] * temporalWeight,
          );
        }
      }
      current.context.putImageData(current.pixels, 0, 0);
    }
    stabilized.push({
      ...asset,
      id: createId('asset'),
      name: asset.name.replace(/\.png$/i, '-stable.png'),
      dataUrl: current.canvas.toDataURL('image/png'),
      size: 0,
      createdAt: Date.now(),
    });
    previousImage = image;
    options.onProgress?.({
      phase: 'stabilization',
      completed: index + 1,
      total: assets.length,
    });
  }
  return stabilized;
}

export async function generateStabilizedVideoDepthSequence(
  source: AssetItem,
  options: DepthSequenceOptions,
) {
  const frameCount = Math.max(2, Math.min(24, options.frameCount ?? 9));
  const frames = await captureVideoFramesAssets(source, frameCount);
  const inferred: AssetItem[] = [];
  if (options.inferDepthBatch) {
    options.signal?.throwIfAborted();
    const depthUrls = await options.inferDepthBatch(
      frames.map((frame) => frame.dataUrl),
    );
    if (depthUrls.length !== frames.length) {
      throw new Error('Local depth model returned an incomplete sequence');
    }
    for (const [index, depthUrl] of depthUrls.entries()) {
      inferred.push(depthAssetFromUrl(source, depthUrl, index));
    }
    options.onProgress?.({
      phase: 'inference',
      completed: frameCount,
      total: frameCount,
    });
  } else {
    for (const [index, frame] of frames.entries()) {
      options.signal?.throwIfAborted();
      const depthUrl = options.inferDepth
        ? await options.inferDepth(frame.dataUrl, index)
        : await requestDepthInference(
            {
              endpoint: options.endpoint ?? '',
              apiKey: options.apiKey ?? '',
              model: options.model ?? '',
              image: frame.dataUrl,
            },
            { signal: options.signal },
          );
      inferred.push(depthAssetFromUrl(source, depthUrl, index));
      options.onProgress?.({
        phase: 'inference',
        completed: index + 1,
        total: frameCount,
      });
    }
  }
  return stabilizeDepthSequence(inferred, {
    strength: options.stabilizationStrength,
    edgeThreshold: options.edgeThreshold,
    onProgress: options.onProgress,
  });
}

export async function renderDepthSequenceVideoAsset(
  source: AssetItem,
  depthAssets: AssetItem[],
  options: {
    durationSec: number;
    fps?: number;
  },
) {
  if (depthAssets.length === 0) {
    throw new Error('深度视频缺少可用帧。');
  }
  if (
    typeof MediaRecorder === 'undefined' ||
    typeof HTMLCanvasElement.prototype.captureStream !== 'function'
  ) {
    throw new Error('当前浏览器不支持深度视频编码。');
  }
  const frames = await Promise.all(
    depthAssets.map((asset) => loadImage(asset.dataUrl)),
  );
  const canvas = window.document.createElement('canvas');
  canvas.width = frames[0].naturalWidth;
  canvas.height = frames[0].naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器不支持深度视频编码');
  const fps = Math.max(6, Math.min(30, options.fps ?? 12));
  const durationSec = Math.max(
    0.2,
    Math.min(30, options.durationSec || depthAssets.length / fps),
  );
  const stream = canvas.captureStream(fps);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  const finished = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });
  const frameDuration = durationSec / depthAssets.length;
  const startedAt = performance.now();
  context.fillStyle = '#000';
  context.fillRect(0, 0, canvas.width, canvas.height);
  recorder.start(100);
  try {
    await new Promise<void>((resolve) => {
      const draw = () => {
        const elapsed = (performance.now() - startedAt) / 1000;
        const frameIndex = Math.min(
          frames.length - 1,
          Math.floor(elapsed / frameDuration),
        );
        context.fillStyle = '#000';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(
          frames[frameIndex],
          0,
          0,
          canvas.width,
          canvas.height,
        );
        if (elapsed >= durationSec) {
          if (recorder.state !== 'inactive') recorder.stop();
          resolve();
          return;
        }
        window.requestAnimationFrame(draw);
      };
      window.requestAnimationFrame(draw);
    });
    const blob = await finished;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror =
        () => reject(reader.error ?? new Error('深度视频读取失败'));
      reader.readAsDataURL(blob);
    });
    return {
      id: createId('asset'),
      name: `${source.name.replace(/\.[^.]+$/, '')}-depth-video.webm`,
      kind: 'video',
      mimeType,
      dataUrl,
      size: blob.size,
      createdAt: Date.now(),
    } satisfies AssetItem;
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}
