import {
  Blend,
  AudioLines,
  Box,
  Camera,
  Columns2,
  Crop,
  Eye,
  Film,
  GalleryHorizontalEnd,
  Grid3X3,
  Image,
  ImageUp,
  KeyRound,
  Layers3,
  ListChecks,
  Lock,
  LockKeyholeOpen,
  Maximize,
  MonitorPlay,
  Pencil,
  ScanSearch,
  Scissors,
  Sparkles,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { CanvasDockPreference, CanvasNodeType } from '@/lib/types';

export type CanvasNodeActionDefinition = {
  id: string;
  label: string;
  icon?: LucideIcon;
  iconSize?: number;
  iconImage?: {
    src: string;
    alt?: string;
    width?: number;
    height?: number;
    className?: string;
  };
  mode?: boolean;
};

export const CANVAS_NODE_ACTIONS: Partial<
  Record<CanvasNodeType, CanvasNodeActionDefinition[]>
> = {
  'image-input': [
    { id: 'blender-livelink', label: 'Blender', icon: Blend, mode: true },
    { id: 'capture', label: '截图帧', icon: Camera },
    { id: 'compare', label: '图像对比', icon: Columns2 },
    { id: 'mark', label: '标记模式', icon: Pencil, mode: true },
    { id: 'image-editor', label: '图像编辑', icon: Image },
    { id: 'inpaint-crop', label: '局部重绘', icon: Crop },
    { id: 'outpaint', label: '扩图', icon: Maximize },
    { id: 'grid-split', label: '九宫格拆切', icon: Grid3X3 },
    { id: 'panorama', label: '全景预览', icon: Eye },
    { id: 'image-edit', label: '图片操作', icon: ImageUp },
    { id: 'reverse-prompt', label: '反推提示词', icon: Sparkles },
    { id: 'seedance-asset', label: 'Asset ID / 素材库', icon: Layers3 },
  ],
  'image-gen': [
    { id: 'workflow-mode', label: 'Workflow 模式', icon: Workflow, mode: true },
    { id: 'comfyui-mode', label: 'ComfyUI 模式', icon: Workflow, mode: true },
    { id: 'dreamina-mode', label: '即梦模式', icon: Sparkles, mode: true },
    { id: 'camera-pose', label: '摄像机姿态', icon: Camera },
    { id: 'mark', label: '标记模式', icon: Pencil, mode: true },
    { id: 'image-editor', label: '图像编辑', icon: Image },
    { id: 'reverse-prompt', label: '反推提示词', icon: Sparkles },
    { id: 'inpaint', label: '局部重绘', icon: Crop },
    { id: 'grid-split', label: '九宫格拆切', icon: Grid3X3 },
    { id: 'image-edit', label: '图片操作', icon: ImageUp },
    { id: 'fixedImage', label: '固定图片', icon: Lock, mode: true },
    { id: 'seedance-asset', label: 'Asset ID / 素材库', icon: Layers3 },
  ],
  'video-input': [
    { id: 'video-edit', label: '剪辑', icon: Scissors },
    { id: 'video-depth', label: '黑白深度视频', icon: Film },
    { id: 'analyze', label: '视频分析', icon: ScanSearch },
    { id: 'capture-frame', label: '截取帧', icon: Camera },
    { id: 'grid-split', label: '九宫格拆切', icon: Grid3X3 },
    { id: 'seedance-asset', label: 'Asset ID / 素材库', icon: Layers3 },
  ],
  'video-gen': [
    { id: 'video-quality-enhance', label: '视频画质增强', icon: Maximize },
    { id: 'workflow-mode', label: '工作流模式', icon: Workflow, mode: true },
    { id: 'dreamina-mode', label: '即梦模式', icon: Sparkles, mode: true },
    { id: 'seedance-asset', label: 'Asset ID / 资产管理', icon: KeyRound },
    { id: 'video-edit', label: '剪辑', icon: Scissors },
    { id: 'video-depth', label: '黑白深度视频', icon: Film },
    { id: 'image-edit', label: '视频操作', icon: ImageUp },
    { id: 'capture-frame', label: '截取帧', icon: Camera },
    { id: 'grid-split', label: '九宫格拆切', icon: Grid3X3 },
    { id: 'seedance-task-query', label: 'Seedance 视频查询', icon: ListChecks },
  ],
  'video-timeline': [
    { id: 'open-video-timeline', label: '打开剪辑时间线', icon: GalleryHorizontalEnd },
  ],
  text: [
    {
      id: 'split',
      label: '分镜拆分',
      iconImage: {
        src: '/icons/custom/T_文本拆分.png',
        width: 30,
        height: 30,
      },
    },
    {
      id: 'fixedText',
      label: '固定文本',
      icon: LockKeyholeOpen,
      iconSize: 12,
      mode: true,
    },
    {
      id: 'kling-elements',
      label: 'Kling Elements',
      iconImage: {
        src: '/icons/providers/kling.svg',
        alt: 'Kling',
        width: 12,
        height: 12,
        className: 'object-contain',
      },
      mode: true,
    },
  ],
  'audio-input': [
    { id: 'vocal-separation', label: '人声分离', icon: AudioLines },
    { id: 'seedance-asset', label: 'Asset ID / 素材库', icon: Layers3 },
  ],
  'audio-gen': [
    { id: 'workflow-mode', label: 'Workflow 模式', icon: Workflow, mode: true },
    { id: 'audio-task-list', label: '查询音频任务', icon: ListChecks },
    { id: 'vocal-separation', label: '人声分离', icon: AudioLines },
    { id: 'seedance-asset', label: 'Asset ID / 素材库', icon: Layers3 },
  ],
  '3d-gen': [
    { id: '3d-preview', label: '3D 预览', icon: Box },
    { id: '3d-task-list', label: '查询任务列表', icon: ListChecks },
    { id: 'send-to-stage', label: '置入导演台', icon: MonitorPlay },
  ],
  stage: [
    { id: 'open-stage', label: '打开导演台', icon: MonitorPlay },
  ],
};

export function getCanvasNodeActions(type: CanvasNodeType) {
  return CANVAS_NODE_ACTIONS[type] ?? [];
}

export function getOrderedCanvasNodeActions(
  type: CanvasNodeType,
  preference?: CanvasDockPreference,
) {
  const actions = getCanvasNodeActions(type);
  if (!preference) return actions;
  const byId = new Map(actions.map((action) => [action.id, action]));
  const order = [
    ...preference.order.filter((id) => byId.has(id)),
    ...actions
      .map((action) => action.id)
      .filter((id) => !preference.order.includes(id)),
  ];
  const hidden = new Set(preference.hidden);
  return order
    .filter((id) => !hidden.has(id))
    .map((id) => byId.get(id))
    .filter(
      (action): action is CanvasNodeActionDefinition => Boolean(action),
    );
}

export function getCanvasNodeAction(type: CanvasNodeType, id: string) {
  return getCanvasNodeActions(type).find((action) => action.id === id);
}
