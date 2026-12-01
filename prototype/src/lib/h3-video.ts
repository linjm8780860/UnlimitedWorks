export const H3_IMAGE_LIMIT = 9;
export const H3_VIDEO_LIMIT = 3;
export const H3_AUDIO_LIMIT = 3;
export const H3_PROMPT_LIMIT = 7000;

export type H3VideoMode =
  | 'text-to-video'
  | 'image-to-video'
  | 'multimodal-to-video';

export function isH3VideoModel(model: string) {
  return /minimax[-_.\s]*h3|hailuo[-_.\s]*h3/i.test(String(model || ''));
}

export function h3OutputResolution(value: unknown) {
  return String(value ?? '2K').trim().toUpperCase() === '768P'
    ? '768P'
    : '2K';
}

export function h3VideoMode(input: {
  images?: string[];
  videos?: string[];
  audios?: string[];
  framesMode?: boolean;
}): H3VideoMode {
  const imageCount = (input.images ?? []).filter((item) => item.trim()).length;
  const videoCount = (input.videos ?? []).filter((item) => item.trim()).length;
  const audioCount = (input.audios ?? []).filter((item) => item.trim()).length;
  if (
    input.framesMode === true &&
    imageCount > 0 &&
    imageCount <= 2 &&
    videoCount === 0 &&
    audioCount === 0
  ) {
    return 'image-to-video';
  }
  if (imageCount + videoCount + audioCount > 0) {
    return 'multimodal-to-video';
  }
  return 'text-to-video';
}

export function h3VideoRatio(
  value: unknown,
  mode: H3VideoMode,
  hasReferences: boolean,
) {
  if (mode === 'image-to-video') return 'adaptive';
  const requested = String(value ?? '').trim();
  if (!requested || requested === 'Auto') {
    return hasReferences ? 'adaptive' : '16:9';
  }
  return requested;
}

export function validateH3VideoRequest(input: {
  prompt: string;
  duration: number;
  images?: string[];
  videos?: string[];
  audios?: string[];
  framesMode?: boolean;
}) {
  const images = (input.images ?? []).filter((item) => item.trim());
  const videos = (input.videos ?? []).filter((item) => item.trim());
  const audios = (input.audios ?? []).filter((item) => item.trim());
  if (!input.prompt.trim() || input.prompt.length > H3_PROMPT_LIMIT) {
    return `MiniMax H3 prompt must contain 1-${H3_PROMPT_LIMIT} characters`;
  }
  if (
    !Number.isInteger(input.duration) ||
    input.duration < 5 ||
    input.duration > 15
  ) {
    return 'MiniMax H3 duration must be an integer between 5 and 15 seconds';
  }
  if (input.framesMode === true && images.length > 0) {
    if (images.length > 2 || videos.length || audios.length) {
      return 'MiniMax H3 frame mode supports 1-2 images and no video or audio references';
    }
    return null;
  }
  if (
    images.length > H3_IMAGE_LIMIT ||
    videos.length > H3_VIDEO_LIMIT ||
    audios.length > H3_AUDIO_LIMIT
  ) {
    return `MiniMax H3 multimodal mode supports at most ${H3_IMAGE_LIMIT} images, ${H3_VIDEO_LIMIT} videos, and ${H3_AUDIO_LIMIT} audio references`;
  }
  return null;
}
