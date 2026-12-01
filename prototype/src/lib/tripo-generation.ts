export type TripoGenerationMode = 'auto' | 'text' | 'image' | 'multiview';
export type TripoResolvedGenerationMode = Exclude<TripoGenerationMode, 'auto'> | 'splat';
export type TripoSettingsTab = 'generate' | 'post';
export type TripoTextureQuality = 'standard' | 'detailed' | 'extreme';
export type TripoGeometryQuality = 'standard' | 'detailed';
export type TripoTextureAlignment = 'original_image' | 'geometry';
export type TripoOrientation = 'default' | 'align_image';
export type TripoExportOrientation = '+x' | '-x' | '+y' | '-y';
export type TripoPostProcessOperation =
  | 'texture'
  | 'segment'
  | 'complete'
  | 'decimate'
  | 'convert';
export type TripoSegmentationGranularity = 'simple' | 'balanced' | 'detailed';
export type TripoCompletionMode = 'ai_completion' | 'quick_cap';
export type TripoConvertFormat = 'GLTF' | 'FBX' | 'USDZ' | 'OBJ' | 'STL' | '3MF';
export type TripoTextureFormat = 'PNG' | 'JPEG';
export type TripoFbxPreset = 'blender' | '3dsmax' | 'mixamo' | 'bake_scale';

export type TripoGenerationSettings = {
  tab: TripoSettingsTab;
  mode: TripoGenerationMode;
  negativePrompt: string;
  modelSeed?: number;
  imageSeed?: number;
  faceLimit?: number;
  textureSeed?: number;
  textureQuality: TripoTextureQuality;
  geometryQuality: TripoGeometryQuality;
  textureAlignment: TripoTextureAlignment;
  orientation: TripoOrientation;
  exportOrientation: TripoExportOrientation;
  texture: boolean;
  pbr: boolean;
  autoSize: boolean;
  quad: boolean;
  smartLowPoly: boolean;
  generateParts: boolean;
  enableImageAutofix: boolean;
  exportUv: boolean;
  compress?: 'geometry';
  postOperation: TripoPostProcessOperation;
  texturePrompt: string;
  partNames: string[];
  segmentationGranularity: TripoSegmentationGranularity;
  splitByConnectivity: boolean;
  completionMode: TripoCompletionMode;
  convertFormat: TripoConvertFormat;
  scaleFactor?: number;
  textureSize?: number;
  flattenBottomThreshold?: number;
  textureFormat: TripoTextureFormat;
  fbxPreset: TripoFbxPreset;
  bake: boolean;
  forceSymmetry: boolean;
  flattenBottom: boolean;
  packUv: boolean;
  exportVertexColors: boolean;
  pivotToCenterBottom: boolean;
  withAnimation: boolean;
  animateInPlace: boolean;
};

export type TripoGenerationRequest = {
  endpoint: string;
  body: Record<string, unknown>;
};

export const DEFAULT_TRIPO_SETTINGS: TripoGenerationSettings = {
  tab: 'generate',
  mode: 'auto',
  negativePrompt: '',
  textureQuality: 'standard',
  geometryQuality: 'standard',
  textureAlignment: 'original_image',
  orientation: 'default',
  exportOrientation: '+y',
  texture: true,
  pbr: true,
  autoSize: false,
  quad: false,
  smartLowPoly: false,
  generateParts: false,
  enableImageAutofix: false,
  exportUv: false,
  postOperation: 'texture',
  texturePrompt: '',
  partNames: [],
  segmentationGranularity: 'balanced',
  splitByConnectivity: false,
  completionMode: 'ai_completion',
  convertFormat: 'GLTF',
  textureFormat: 'PNG',
  fbxPreset: 'blender',
  bake: false,
  forceSymmetry: false,
  flattenBottom: false,
  packUv: false,
  exportVertexColors: false,
  pivotToCenterBottom: false,
  withAnimation: false,
  animateInPlace: false,
};

const tripoTextureQualityValues = new Set<TripoTextureQuality>([
  'standard',
  'detailed',
  'extreme',
]);
const tripoGeometryQualityValues = new Set<TripoGeometryQuality>([
  'standard',
  'detailed',
]);
const tripoTextureAlignmentValues = new Set<TripoTextureAlignment>([
  'original_image',
  'geometry',
]);
const tripoOrientationValues = new Set<TripoOrientation>([
  'default',
  'align_image',
]);
const tripoExportOrientationValues = new Set<TripoExportOrientation>([
  '+x',
  '-x',
  '+y',
  '-y',
]);
const tripoGenerationModeValues = new Set<TripoGenerationMode>([
  'auto',
  'text',
  'image',
  'multiview',
]);
const tripoPostOperationValues = new Set<TripoPostProcessOperation>([
  'texture',
  'segment',
  'complete',
  'decimate',
  'convert',
]);
const tripoSegmentationValues = new Set<TripoSegmentationGranularity>([
  'simple',
  'balanced',
  'detailed',
]);
const tripoCompletionValues = new Set<TripoCompletionMode>([
  'ai_completion',
  'quick_cap',
]);
const tripoConvertFormatValues = new Set<TripoConvertFormat>([
  'GLTF',
  'FBX',
  'USDZ',
  'OBJ',
  'STL',
  '3MF',
]);
const tripoTextureFormatValues = new Set<TripoTextureFormat>([
  'PNG',
  'JPEG',
]);
const tripoFbxPresetValues = new Set<TripoFbxPreset>([
  'blender',
  '3dsmax',
  'mixamo',
  'bake_scale',
]);

function enumValue<T extends string>(
  value: unknown,
  values: Set<T>,
  fallback: T,
): T {
  return typeof value === 'string' && values.has(value as T)
    ? (value as T)
    : fallback;
}

function booleanValue(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback;
}

function stringValue(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

export function integerInRange(
  value: unknown,
  minimum = 0,
  maximum = Number.MAX_SAFE_INTEGER,
) {
  const number = Number(value);
  if (!Number.isFinite(number)) return undefined;
  return Math.max(minimum, Math.min(maximum, Math.round(number)));
}

function finiteNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function partNamesValue(value: unknown) {
  const values = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];
  return Array.from(
    new Set(
      values
        .map((item) => String(item).trim())
        .filter(Boolean),
    ),
  ).slice(0, 200);
}

export function normalizeTripoSettings(
  value?: Partial<TripoGenerationSettings> | null,
): TripoGenerationSettings {
  const input = value ?? {};
  return {
    ...DEFAULT_TRIPO_SETTINGS,
    tab: input.tab === 'post' ? 'post' : 'generate',
    mode: enumValue(input.mode, tripoGenerationModeValues, 'auto'),
    negativePrompt: stringValue(input.negativePrompt),
    modelSeed: integerInRange(input.modelSeed),
    imageSeed: integerInRange(input.imageSeed),
    faceLimit: integerInRange(input.faceLimit, 1),
    textureSeed: integerInRange(input.textureSeed),
    textureQuality: enumValue(
      input.textureQuality,
      tripoTextureQualityValues,
      'standard',
    ),
    geometryQuality: enumValue(
      input.geometryQuality,
      tripoGeometryQualityValues,
      'standard',
    ),
    textureAlignment: enumValue(
      input.textureAlignment,
      tripoTextureAlignmentValues,
      'original_image',
    ),
    orientation: enumValue(
      input.orientation,
      tripoOrientationValues,
      'default',
    ),
    exportOrientation: enumValue(
      input.exportOrientation,
      tripoExportOrientationValues,
      '+y',
    ),
    texture: booleanValue(input.texture, true),
    pbr: booleanValue(input.pbr, true),
    autoSize: booleanValue(input.autoSize, false),
    quad: booleanValue(input.quad, false),
    smartLowPoly: booleanValue(input.smartLowPoly, false),
    generateParts: booleanValue(input.generateParts, false),
    enableImageAutofix: booleanValue(input.enableImageAutofix, false),
    exportUv: booleanValue(input.exportUv, false),
    compress: input.compress === 'geometry' ? 'geometry' : undefined,
    postOperation: enumValue(
      input.postOperation,
      tripoPostOperationValues,
      'texture',
    ),
    texturePrompt: stringValue(input.texturePrompt),
    partNames: partNamesValue(input.partNames),
    segmentationGranularity: enumValue(
      input.segmentationGranularity,
      tripoSegmentationValues,
      'balanced',
    ),
    splitByConnectivity: booleanValue(input.splitByConnectivity, false),
    completionMode: enumValue(
      input.completionMode,
      tripoCompletionValues,
      'ai_completion',
    ),
    convertFormat: enumValue(
      input.convertFormat,
      tripoConvertFormatValues,
      'GLTF',
    ),
    scaleFactor: finiteNumber(input.scaleFactor),
    textureSize: integerInRange(input.textureSize, 1),
    flattenBottomThreshold: finiteNumber(input.flattenBottomThreshold),
    textureFormat: enumValue(
      input.textureFormat,
      tripoTextureFormatValues,
      'PNG',
    ),
    fbxPreset: enumValue(
      input.fbxPreset,
      tripoFbxPresetValues,
      'blender',
    ),
    bake: booleanValue(input.bake, false),
    forceSymmetry: booleanValue(input.forceSymmetry, false),
    flattenBottom: booleanValue(input.flattenBottom, false),
    packUv: booleanValue(input.packUv, false),
    exportVertexColors: booleanValue(input.exportVertexColors, false),
    pivotToCenterBottom: booleanValue(input.pivotToCenterBottom, false),
    withAnimation: booleanValue(input.withAnimation, false),
    animateInPlace: booleanValue(input.animateInPlace, false),
  };
}

export function isTripoSplatModel(modelName: string) {
  return /splat/i.test(modelName);
}

export function isTripoP2Model(modelName: string) {
  return /^p2-/i.test(modelName);
}

export function resolveTripoGenerationMode(input: {
  requestedMode: TripoGenerationMode;
  imageCount: number;
  isSplat: boolean;
}): TripoResolvedGenerationMode {
  if (input.isSplat) return 'splat';
  if (input.requestedMode !== 'auto') return input.requestedMode;
  if (input.imageCount <= 0) return 'text';
  if (input.imageCount === 1) return 'image';
  return 'multiview';
}

export function canRunTripoGeneration(input: {
  mode: TripoGenerationMode;
  prompt: string;
  imageCount: number;
  isSplat: boolean;
}) {
  const resolved = resolveTripoGenerationMode({
    requestedMode: input.mode,
    imageCount: input.imageCount,
    isSplat: input.isSplat,
  });
  if (resolved === 'text') return Boolean(input.prompt.trim());
  if (resolved === 'image' || resolved === 'splat') {
    return input.imageCount >= 1;
  }
  return input.imageCount >= 2;
}

function definedEntries(entries: Array<[string, unknown]>) {
  return Object.fromEntries(
    entries.filter(([, value]) => value !== undefined && value !== ''),
  );
}

function generationParameters(
  modelName: string,
  settings: TripoGenerationSettings,
) {
  const isP2 = isTripoP2Model(modelName);
  const generateParts = !isP2 && settings.generateParts;
  return definedEntries([
    ['model', modelName],
    ['model_seed', integerInRange(settings.modelSeed)],
    ['image_seed', integerInRange(settings.imageSeed)],
    ['face_limit', integerInRange(settings.faceLimit, 1)],
    ['texture', generateParts ? false : settings.texture],
    ['pbr', generateParts ? false : settings.pbr],
    ['texture_seed', integerInRange(settings.textureSeed)],
    ['texture_quality', settings.textureQuality],
    ['geometry_quality', isP2 ? undefined : settings.geometryQuality],
    ['auto_size', settings.autoSize],
    ['quad', isP2 || generateParts ? undefined : settings.quad],
    ['smart_low_poly', isP2 || generateParts ? undefined : settings.smartLowPoly],
    ['generate_parts', isP2 ? undefined : settings.generateParts],
    ['compress', isP2 ? undefined : settings.compress],
    ['export_orientation', settings.exportOrientation],
    ['export_uv', settings.exportUv],
  ]);
}

export function buildTripoGenerationRequest(input: {
  mode: TripoResolvedGenerationMode;
  modelName: string;
  prompt: string;
  fileTokens: string[];
  settings?: Partial<TripoGenerationSettings> | null;
}): TripoGenerationRequest {
  const settings = normalizeTripoSettings(input.settings);
  const tokens = input.fileTokens.filter(Boolean);
  if (input.mode === 'splat') {
    if (!tokens[0]) throw new Error('Tripo Splat 需要一张输入图片');
    return {
      endpoint: '/generation/image-to-splat',
      body: definedEntries([
        ['input', tokens[0]],
        ['model_seed', integerInRange(settings.modelSeed)],
      ]),
    };
  }

  const parameters = generationParameters(input.modelName, settings);
  if (input.mode === 'text') {
    const prompt = input.prompt.trim();
    if (!prompt) throw new Error('文生 3D 需要填写 Prompt');
    return {
      endpoint: '/generation/text-to-model',
      body: {
        prompt,
        model: input.modelName,
        ...definedEntries([
          ['negative_prompt', settings.negativePrompt.trim() || undefined],
        ]),
        ...Object.fromEntries(
          Object.entries(parameters).filter(([key]) => key !== 'model'),
        ),
      },
    };
  }
  if (input.mode === 'image') {
    if (!tokens[0]) throw new Error('图生 3D 需要一张输入图片');
    return {
      endpoint: '/generation/image-to-model',
      body: {
        input: tokens[0],
        ...parameters,
        ...definedEntries([
          ['enable_image_autofix', settings.enableImageAutofix],
          ['texture_alignment', settings.textureAlignment],
          ['orientation', settings.orientation],
        ]),
      },
    };
  }
  if (tokens.length < 2) {
    throw new Error('多视图生 3D 至少需要正面图和另一张视角图');
  }
  const positions = ['front', 'left', 'back', 'right'];
  return {
    endpoint: '/generation/multiview-to-model',
    body: {
      inputs: tokens.slice(0, 4).map((token, index) => ({
        [positions[index]]: token,
      })),
      ...parameters,
      ...definedEntries([
        ['texture_alignment', settings.textureAlignment],
        ['orientation', settings.orientation],
      ]),
    },
  };
}

export function tripoPostProcessInputTaskId(input: {
  operation: TripoPostProcessOperation;
  sourceTaskId: string;
  segmentTaskId?: string;
  partNames: string[];
}) {
  const sourceTaskId = input.sourceTaskId.trim();
  const segmentTaskId = input.segmentTaskId?.trim() || '';
  const hasPartNames = input.partNames.some((name) => name.trim());
  if (input.operation === 'complete') return segmentTaskId || sourceTaskId;
  if (input.operation !== 'segment' && segmentTaskId && hasPartNames) {
    return segmentTaskId;
  }
  return sourceTaskId;
}

export function buildTripoPostProcessRequest(input: {
  operation: TripoPostProcessOperation;
  inputTaskId: string;
  refImageToken?: string;
  settings?: Partial<TripoGenerationSettings> | null;
}): TripoGenerationRequest {
  const settings = normalizeTripoSettings(input.settings);
  const name = settings.partNames.length > 0 ? settings.partNames : undefined;
  const bodyBase = { input: input.inputTaskId };
  if (input.operation === 'texture') {
    return {
      endpoint: '/models/texture',
      body: {
        ...bodyBase,
        ...definedEntries([
          ['texture_prompt', settings.texturePrompt
            ? { text: settings.texturePrompt }
            : undefined],
          ['pbr', settings.pbr],
          ['texture_seed', integerInRange(settings.textureSeed)],
          ['texture_alignment', settings.textureAlignment],
          ['texture_quality', settings.textureQuality],
          ['part_names', name],
          ['compress', settings.compress],
          ['bake', settings.bake],
        ]),
      },
    };
  }
  if (input.operation === 'segment') {
    return {
      endpoint: '/mesh/segment',
      body: {
        ...bodyBase,
        ...definedEntries([
          ['model', 'v2.0-20260430'],
          ['segmentation_granularity', settings.segmentationGranularity],
          ['split_by_connectivity', settings.splitByConnectivity],
          ['ref_image', input.refImageToken],
        ]),
      },
    };
  }
  if (input.operation === 'complete') {
    return {
      endpoint: '/mesh/complete',
      body: {
        ...bodyBase,
        ...definedEntries([
          ['model', 'v1.0-20250506'],
          ['part_names', name],
          ['completion_mode', settings.completionMode],
        ]),
      },
    };
  }
  if (input.operation === 'decimate') {
    return {
      endpoint: '/mesh/decimate',
      body: {
        ...bodyBase,
        ...definedEntries([
          ['model', 'v2.0'],
          [
            'face_limit',
            integerInRange(settings.faceLimit, 500, settings.quad ? 10_000 : 20_000),
          ],
          ['quad', settings.quad],
          ['bake', settings.bake],
          ['part_names', name],
        ]),
      },
    };
  }
  return {
    endpoint: '/models/convert',
    body: {
      ...bodyBase,
      ...definedEntries([
        ['format', settings.convertFormat],
        ['quad', settings.quad],
        ['force_symmetry', settings.forceSymmetry],
        ['face_limit', integerInRange(settings.faceLimit, 1)],
        ['flatten_bottom', settings.flattenBottom],
        ['flatten_bottom_threshold', finiteNumber(settings.flattenBottomThreshold)],
        ['texture_size', integerInRange(settings.textureSize, 1)],
        ['texture_format', settings.textureFormat],
        ['bake', settings.bake],
        ['pack_uv', settings.packUv],
        ['export_vertex_colors', settings.exportVertexColors],
        ['pivot_to_center_bottom', settings.pivotToCenterBottom],
        ['scale_factor', finiteNumber(settings.scaleFactor)],
        ['with_animation', settings.withAnimation],
        ['animate_in_place', settings.animateInPlace],
        ['part_names', name],
        ['export_orientation', settings.exportOrientation],
        ['fbx_preset', settings.convertFormat === 'FBX' ? settings.fbxPreset : undefined],
      ]),
    },
  };
}
