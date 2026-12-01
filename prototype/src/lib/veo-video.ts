export type RunningHubVeoChannel =
  | 'standard'
  | 'official'
  | 'official-ultra';

export type RunningHubVeoMode =
  | 'text-to-video'
  | 'image-to-video'
  | 'start-end-to-video'
  | 'reference-to-video';

export function isVeoVideoModel(model: string) {
  return /(?:^|[-_.\s])veo(?:[-_.\s]*3(?:[-_.\s]*1)?)?/i.test(
    String(model || ''),
  );
}

export function isVeo31Lite(model: string) {
  return /veo[-_.\s]*3[-_.\s]*1[-_.\s]*lite/i.test(String(model || ''));
}

export function isVeo31Pro(model: string) {
  return /veo[-_.\s]*3[-_.\s]*1[-_.\s]*pro/i.test(String(model || ''));
}

export function normalizeRunningHubVeoChannel(
  value: unknown,
): RunningHubVeoChannel {
  return value === 'official' || value === 'official-ultra'
    ? value
    : 'standard';
}

export function runningHubVeoMode(input: {
  model: string;
  rhChannel: RunningHubVeoChannel;
  imageCount: number;
  framesMode?: boolean;
  multiReference?: boolean;
}): RunningHubVeoMode {
  const lite = isVeo31Lite(input.model);
  const pro = isVeo31Pro(input.model);
  const official =
    input.rhChannel === 'official' ||
    input.rhChannel === 'official-ultra';
  if (!official && pro && input.imageCount > 0) {
    return 'start-end-to-video';
  }
  if (input.multiReference === true && input.imageCount > 0) {
    return 'reference-to-video';
  }
  if (input.framesMode === true && input.imageCount > 0) {
    return 'start-end-to-video';
  }
  if (input.imageCount > 0) return 'image-to-video';
  if (lite) return 'text-to-video';
  return 'text-to-video';
}

export function runningHubVeoRoute(input: {
  model: string;
  rhChannel: RunningHubVeoChannel;
  mode: RunningHubVeoMode;
}) {
  const lite = isVeo31Lite(input.model);
  const official =
    input.rhChannel === 'official' ||
    input.rhChannel === 'official-ultra';
  const pro = isVeo31Pro(input.model);
  if (lite) {
    if (input.mode === 'reference-to-video') {
      throw new Error(
        'RunningHUB Google Veo 3.1 Lite does not support multi-reference video',
      );
    }
    return {
      slug: 'rhart-video-v3.1-lite-official',
      action: input.mode,
    };
  }
  if (input.mode === 'reference-to-video') {
    return {
      slug: 'rhart-video-v3.1-pro-official',
      action: input.mode,
    };
  }
  if (input.mode === 'image-to-video' && pro) {
    return {
      slug: 'rhart-video-v3.1-pro-official',
      action: input.mode,
    };
  }
  const base = pro
    ? 'rhart-video-v3.1-pro'
    : 'rhart-video-v3.1-fast';
  return {
    slug:
      input.mode === 'image-to-video' && pro
        ? 'rhart-video-v3.1-pro-official'
        : official
          ? `${base}-official`
          : base,
    action: input.mode,
  };
}

export function validateRunningHubVeoRequest(input: {
  model: string;
  mode: RunningHubVeoMode;
  imageCount: number;
}) {
  if (isVeo31Lite(input.model) && input.mode === 'reference-to-video') {
    return 'RunningHUB Google Veo 3.1 Lite does not support multi-reference video';
  }
  if (input.mode === 'reference-to-video' && input.imageCount > 3) {
    return 'RunningHUB Google Veo 3.1 reference mode supports at most 3 images';
  }
  if (
    (input.mode === 'start-end-to-video' ||
      input.mode === 'image-to-video') &&
    input.imageCount > 2
  ) {
    return 'RunningHUB Google Veo 3.1 image modes support at most 2 images';
  }
  return null;
}
