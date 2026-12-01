import path from 'node:path';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 300;

const DEFAULT_MODEL = 'onnx-community/depth-anything-v2-small';
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

type RequestBody = {
  image?: string;
  images?: string[];
  model?: string;
};

type LocalDepthOutput = {
  depth: import('@huggingface/transformers').RawImage;
};

let estimatorPromise: Promise<
  (
    image:
      | import('@huggingface/transformers').RawImage
      | import('@huggingface/transformers').RawImage[],
  ) => Promise<LocalDepthOutput | LocalDepthOutput[]>
> | null = null;

async function getEstimator(model: string) {
  if (!estimatorPromise) {
    estimatorPromise = (async () => {
      const { env, LogLevel, pipeline } = await import(
        '@huggingface/transformers'
      );
      env.remoteHost =
        process.env.UW_DEPTH_MODEL_HOST?.trim() || 'https://hf-mirror.com';
      env.cacheDir =
        process.env.UW_DEPTH_CACHE_DIR?.trim() ||
        path.join(process.cwd(), '.cache', 'transformers');
      env.logLevel = LogLevel.ERROR;
      return pipeline('depth-estimation', model, {
        dtype: 'q8',
        device: 'cpu',
      });
    })();
  }
  return estimatorPromise;
}

function parseImageDataUrl(dataUrl: string) {
  const match = /^data:(image\/[^;,]+);base64,(.+)$/s.exec(dataUrl);
  if (!match) throw new Error('image must be a base64 image data URL');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length === 0) throw new Error('image is empty');
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new Error('image exceeds the 20 MB local depth limit');
  }
  return new Blob([bytes], { type: match[1] });
}

export async function POST(request: Request) {
  let body: RequestBody;
  try {
    body = (await request.json()) as RequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const images = body.images ?? (body.image?.trim() ? [body.image.trim()] : []);
  const model = body.model?.trim() || DEFAULT_MODEL;
  if (images.length === 0) {
    return NextResponse.json(
      { error: 'image or images is required' },
      { status: 400 },
    );
  }
  if (images.length > 24) {
    return NextResponse.json(
      { error: 'local depth batches are limited to 24 frames' },
      { status: 400 },
    );
  }
  if (!/^[\w.-]+\/[\w.-]+$/.test(model)) {
    return NextResponse.json(
      { error: 'model must be a Hugging Face repository ID' },
      { status: 400 },
    );
  }

  try {
    const [{ RawImage }, estimator] = await Promise.all([
      import('@huggingface/transformers'),
      getEstimator(model),
    ]);
    const inputs = await Promise.all(
      images.map(async (image) =>
        RawImage.fromBlob(parseImageDataUrl(image)),
      ),
    );
    const inferred = await estimator(inputs);
    const outputs = Array.isArray(inferred) ? inferred : [inferred];
    const depthUrls = await Promise.all(
      outputs.map(async (output) => {
        const bytes = await output.depth.toSharp().png().toBuffer();
        return `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;
      }),
    );
    return NextResponse.json({
      ...(body.images
        ? { depthUrls }
        : { depthUrl: depthUrls[0] }),
      engine: 'transformers.js',
      model,
      width: outputs[0]?.depth.width ?? 0,
      height: outputs[0]?.depth.height ?? 0,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Local depth inference failed',
      },
      { status: 502 },
    );
  }
}
