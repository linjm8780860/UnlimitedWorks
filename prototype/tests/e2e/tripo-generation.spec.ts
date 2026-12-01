import { expect, test } from '@playwright/test';
import {
  buildTripoGenerationRequest,
  buildTripoPostProcessRequest,
  canRunTripoGeneration,
  normalizeTripoSettings,
  resolveTripoGenerationMode,
  tripoPostProcessInputTaskId,
} from '../../src/lib/tripo-generation';
import { normalizeTripoModelDataUrl } from '../../src/features/canvas/tripo-model-file';

function storedZip(files: Array<{ path: string; content: Uint8Array }>) {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let localOffset = 0;
  for (const file of files) {
    const name = Buffer.from(file.path);
    const content = Buffer.from(file.content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(content.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, content);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(content.length, 20);
    central.writeUInt32LE(content.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += local.length + name.length + content.length;
  }
  const localData = Buffer.concat(localParts);
  const centralData = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralData.length, 12);
  end.writeUInt32LE(localData.length, 16);
  return Buffer.concat([localData, centralData, end]);
}

test('normalizes Tripo settings and resolves generation modes', () => {
  const settings = normalizeTripoSettings({
    tab: 'post',
    mode: 'multiview',
    modelSeed: 4.7,
    faceLimit: 0,
    partNames: [' body ', 'body', 'wheel'],
    textureQuality: 'extreme' as never,
    convertFormat: 'FBX',
  });

  expect(settings).toMatchObject({
    tab: 'post',
    mode: 'multiview',
    modelSeed: 5,
    faceLimit: 1,
    partNames: ['body', 'wheel'],
    textureQuality: 'extreme',
    convertFormat: 'FBX',
  });
  expect(
    resolveTripoGenerationMode({
      requestedMode: 'auto',
      imageCount: 0,
      isSplat: false,
    }),
  ).toBe('text');
  expect(
    resolveTripoGenerationMode({
      requestedMode: 'auto',
      imageCount: 1,
      isSplat: false,
    }),
  ).toBe('image');
  expect(
    resolveTripoGenerationMode({
      requestedMode: 'auto',
      imageCount: 2,
      isSplat: false,
    }),
  ).toBe('multiview');
  expect(
    resolveTripoGenerationMode({
      requestedMode: 'text',
      imageCount: 1,
      isSplat: true,
    }),
  ).toBe('splat');
  expect(
    canRunTripoGeneration({
      mode: 'multiview',
      prompt: '',
      imageCount: 1,
      isSplat: false,
    }),
  ).toBe(false);
});

test('builds official Tripo generation and post-process requests', () => {
  const generation = buildTripoGenerationRequest({
    mode: 'image',
    modelName: 'P2-20260801',
    prompt: '',
    fileTokens: ['file-token'],
    settings: {
      texture: false,
      pbr: false,
      textureAlignment: 'geometry',
      orientation: 'align_image',
      exportOrientation: '-y',
      exportUv: true,
      generateParts: true,
      quad: true,
    },
  });
  expect(generation.endpoint).toBe('/generation/image-to-model');
  expect(generation.body).toMatchObject({
    input: 'file-token',
    model: 'P2-20260801',
    texture: false,
    pbr: false,
    texture_alignment: 'geometry',
    orientation: 'align_image',
    export_orientation: '-y',
    export_uv: true,
  });
  expect(generation.body).not.toHaveProperty('geometry_quality');
  expect(generation.body).not.toHaveProperty('generate_parts');
  expect(generation.body).not.toHaveProperty('quad');

  const inputTaskId = tripoPostProcessInputTaskId({
    operation: 'texture',
    sourceTaskId: 'source-task',
    segmentTaskId: 'segment-task',
    partNames: ['body'],
  });
  expect(inputTaskId).toBe('segment-task');
  const postProcess = buildTripoPostProcessRequest({
    operation: 'texture',
    inputTaskId,
    settings: {
      texturePrompt: 'blue ceramic',
      textureSeed: 18,
      textureQuality: 'detailed',
      textureAlignment: 'geometry',
      pbr: true,
      bake: true,
    },
  });
  expect(postProcess.endpoint).toBe('/models/texture');
  expect(postProcess.body).toMatchObject({
    input: 'segment-task',
    texture_prompt: { text: 'blue ceramic' },
    texture_seed: 18,
    texture_quality: 'detailed',
    texture_alignment: 'geometry',
    pbr: true,
    bake: true,
  });
});

test('extracts the preferred model file from a Tripo ZIP result', async () => {
  const archive = storedZip([
    {
      path: 'result/model.obj',
      content: new TextEncoder().encode('o model'),
    },
    {
      path: 'result/model.glb',
      content: Uint8Array.from([0x67, 0x6c, 0x54, 0x46]),
    },
  ]);
  const result = await normalizeTripoModelDataUrl({
    dataUrl: `data:application/zip;base64,${archive.toString('base64')}`,
    preferredFormat: 'glb',
    sourceUrl: 'https://models.example.test/result.zip',
  });
  expect(result.extension).toBe('glb');
  expect(result.dataUrl).toMatch(/^data:model\/gltf-binary;base64,/);
  expect(
    Buffer.from(result.dataUrl.split(',')[1], 'base64'),
  ).toEqual(Buffer.from([0x67, 0x6c, 0x54, 0x46]));
});
