import type { ModelConfig } from '@/lib/catalog';

export type ThreeDProviderCapability =
  | 'seed3d'
  | 'hyper3d'
  | 'tripo'
  | 'generic';

export function threeDProviderCapability(
  model?: ModelConfig,
): ThreeDProviderCapability {
  const identity = `${model?.provider ?? ''} ${model?.modelName ?? ''}`;
  if (/tripo/i.test(identity)) return 'tripo';
  if (/hyper3d|影眸/i.test(identity)) return 'hyper3d';
  if (/seed.?3d|volcengine/i.test(identity)) return 'seed3d';
  return 'generic';
}

export function threeDFormatOptions(capability: ThreeDProviderCapability) {
  if (capability === 'tripo') return [];
  if (capability === 'hyper3d') return ['glb'];
  return ['glb', 'gltf'];
}

export function threeDMeshOptions(capability: ThreeDProviderCapability) {
  return capability === 'tripo' ? [] : ['low', 'medium', 'high'];
}
