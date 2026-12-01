import type { ModelConfig } from '@/lib/catalog';

const defaultImageResolutions = ['1K', '2K', '4K'];
const defaultVideoResolutions = ['480P', '720P', '1080P'];
const defaultVideoDurations = ['4s', '5s', '6s', '8s', '10s'];

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

export const imageRatioOptions = [
  'Auto',
  '1:1',
  '16:9',
  '9:16',
  '4:3',
  '3:4',
  '21:9',
  '3:1',
  '1:3',
  '3:2',
  '2:3',
  '5:4',
  '4:5',
  '1:2',
  '2:1',
];

export const videoRatioOptions = [
  'adaptive',
  '16:9',
  '9:16',
  '1:1',
  '4:3',
  '3:4',
  '21:9',
];

export function imageResolutionOptions(model?: ModelConfig) {
  const values =
    model?.resolutions?.length
      ? model.resolutions
      : defaultImageResolutions;
  return unique(['Auto', ...values]);
}

export function videoResolutionOptions(model?: ModelConfig) {
  return unique(
    model?.resolutions?.length
      ? model.resolutions
      : defaultVideoResolutions,
  );
}

export function videoDurationOptions(model?: ModelConfig) {
  return unique(
    model?.durations?.length
      ? model.durations
      : defaultVideoDurations,
  );
}

export function normalizeGenerationSelection(
  current: string | undefined,
  options: string[],
  preferred?: string,
) {
  if (current && options.includes(current)) return current;
  if (preferred && options.includes(preferred)) return preferred;
  return options[0];
}
