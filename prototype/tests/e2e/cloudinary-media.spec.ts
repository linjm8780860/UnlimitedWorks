import { expect, test } from '@playwright/test';
import { createServer } from 'node:http';
import {
  buildCloudinarySignature,
  uploadCloudinaryMedia,
} from '@/lib/cloudinary-media.server';
import {
  configuredModelMediaUploadMode,
  providerRequiresPublicMediaUrl,
} from '@/lib/media-upload';
import {
  mediaAssetValidation,
  mediaKindMatchesMimeType,
} from '@/lib/media-format';

test('builds the reference Cloudinary timestamp signature', () => {
  expect(buildCloudinarySignature(1_700_000_000, 'test-secret')).toBe(
    '786dad9264322b5b7c20002e24ea46fc00e05307',
  );
});

test('enforces supported media formats and extension fallback', () => {
  expect(mediaKindMatchesMimeType('image', 'image/png')).toBe(true);
  expect(mediaKindMatchesMimeType('image', 'image/svg+xml')).toBe(false);
  expect(
    mediaKindMatchesMimeType(
      'video',
      'application/octet-stream',
      'https://files.example/source.mp4?token=1',
    ),
  ).toBe(true);
  expect(
    mediaKindMatchesMimeType(
      'audio',
      'application/octet-stream',
      'https://files.example/source.exe',
    ),
  ).toBe(false);
  expect(mediaKindMatchesMimeType('audio', 'audio/mp4')).toBe(true);
  expect(
    mediaAssetValidation({
      kind: 'image',
      mimeType: 'image/svg+xml',
      size: 128,
    }),
  ).toMatchObject({
    valid: false,
    message: expect.stringContaining('不支持的图片格式'),
  });
});

test('uploads image media to the signed Cloudinary endpoint', async () => {
  const calls: Array<{
    path: string;
    contentType: string;
    body: string;
  }> = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    calls.push({
      path: request.url ?? '',
      contentType: request.headers['content-type'] ?? '',
      body: Buffer.concat(chunks).toString('utf8'),
    });
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({
        secure_url:
          'https://res.cloudinary.com/demo/image/upload/v1/uw-image.png',
        public_id: 'uw-image',
      }),
    );
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock Cloudinary server failed to start');
    }
    const result = await uploadCloudinaryMedia({
      sourceUrl: `data:image/png;base64,${Buffer.from('png-bytes').toString(
        'base64',
      )}`,
      kind: 'image',
      fileName: 'canvas-reference',
      config: {
        cloudName: 'demo',
        apiKey: 'cloud-key',
        apiSecret: 'test-secret',
      },
      apiBaseUrl: `http://127.0.0.1:${address.port}`,
      timestamp: 1_700_000_000,
    });
    expect(result).toEqual({
      url: 'https://res.cloudinary.com/demo/image/upload/v1/uw-image.png',
      publicId: 'uw-image',
      resourceType: 'image',
      bytes: 9,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].path).toBe('/v1_1/demo/image/upload');
    expect(calls[0].contentType).toContain('multipart/form-data');
    expect(calls[0].body).toContain('name="api_key"');
    expect(calls[0].body).toContain('cloud-key');
    expect(calls[0].body).toContain('name="timestamp"');
    expect(calls[0].body).toContain('1700000000');
    expect(calls[0].body).toContain('name="signature"');
    expect(calls[0].body).toContain(
      '786dad9264322b5b7c20002e24ea46fc00e05307',
    );
    expect(calls[0].body).toContain('name="resource_type"');
    expect(calls[0].body).toContain('image');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('routes video and audio through Cloudinary video resources', async () => {
  const paths: string[] = [];
  const server = createServer(async (request, response) => {
    for await (const _chunk of request) {
      // Consume the multipart request before responding.
    }
    paths.push(request.url ?? '');
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({
        secure_url: 'https://res.cloudinary.com/demo/video/upload/uw.mp4',
        public_id: 'uw-video',
      }),
    );
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock Cloudinary server failed to start');
    }
    for (const kind of ['video', 'audio'] as const) {
      const result = await uploadCloudinaryMedia({
        sourceUrl: `data:${kind}/mp4;base64,${Buffer.from(
          'media-bytes',
        ).toString('base64')}`,
        kind,
        config: {
          cloudName: 'demo',
          apiKey: 'cloud-key',
          apiSecret: 'test-secret',
        },
        apiBaseUrl: `http://127.0.0.1:${address.port}`,
        timestamp: 1_700_000_000,
      });
      expect(result.resourceType).toBe('video');
    }
    expect(paths).toEqual([
      '/v1_1/demo/video/upload',
      '/v1_1/demo/video/upload',
    ]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('rejects incomplete Cloudinary requests at the API boundary', async ({
  page,
}) => {
  const response = await page.request.post('/api/media/cloudinary', {
    data: {
      sourceUrl: 'data:image/png;base64,cG5n',
      kind: 'image',
      config: { cloudName: 'demo' },
    },
  });
  expect(response.status()).toBe(400);
  await expect(response.json()).resolves.toMatchObject({
    error: 'Cloudinary credentials are required',
  });
});

test('selects Cloudinary only for providers that require public media', () => {
  expect(providerRequiresPublicMediaUrl('https://apimart.ai')).toBe(true);
  expect(
    providerRequiresPublicMediaUrl(
      'https://api.video.aistarslab.com/openapi',
    ),
  ).toBe(true);
  expect(
    providerRequiresPublicMediaUrl(
      'https://ark.cn-beijing.volces.com/api/v3',
    ),
  ).toBe(false);
  expect(
    configuredModelMediaUploadMode(
      {
        id: 'gpt-image',
        provider: 'GPT Image 2',
        displayName: 'GPT Image 2',
        modelName: 'gpt-image-2',
        type: 'Image',
        gptImageUploadMode: 'cloudinary',
      },
      undefined,
    ),
  ).toBe('cloudinary');
  expect(
    configuredModelMediaUploadMode(
      {
        id: 'omni',
        provider: 'Google Omni Flash',
        displayName: 'Google Omni Flash',
        modelName: 'gemini-omni-flash',
        type: 'Video',
        omniMediaUploadMode: 'google-files',
      },
      undefined,
    ),
  ).toBe('auto');
});
