'use client';

import {
  Box,
  Camera,
  Check,
  Crosshair,
  Copy,
  Diamond,
  Eye,
  EyeOff,
  GitBranch,
  Globe2,
  Grid3X3,
  Image as ImageIcon,
  Layers3,
  Link2,
  LoaderCircle,
  Lock,
  Magnet,
  MousePointer2,
  Move3D,
  Pause,
  Play,
  Plus,
  Rotate3D,
  RotateCcw,
  Scaling,
  Scan,
  SkipBack,
  Sun,
  Trash2,
  Unlock,
  UserRound,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { Modal } from '@/components/ui/modal';
import { createId } from '@/lib/id';
import type {
  AssetItem,
  CanvasNode,
  CanvasStageCamera,
  CanvasStageCameraAnimation,
  CanvasStageCameraConstraint,
  CanvasStageCameraKeyframe,
  CanvasStageAnimationClipState,
  CanvasStageAnimationSequence,
  CanvasStageAnimationSequenceTrigger,
  CanvasStageBonePose,
  CanvasStageGizmoSpace,
  CanvasStageIkConstraint,
  CanvasStageMannequin,
  CanvasStageObjectAnimation,
  CanvasStageObjectKeyframe,
  CanvasStagePosePreset,
  CanvasStagePoseRotation,
  CanvasStageSnapSettings,
  CanvasStageTransform,
  CanvasStageView,
} from '@/lib/types';
import {
  DEFAULT_STAGE_ANIMATION_DURATION,
  normalizeStageDuration,
  sampleStageCameraAnimation,
  sampleStageObjectAnimation,
  sortStageKeyframes,
  upsertStageKeyframe,
  upsertStageObjectKeyframe,
} from '@/features/canvas/canvas-stage-animation';
import {
  animationSequenceStepDuration,
  createAnimationSequenceStep,
  normalizeAnimationSequence,
} from '@/features/canvas/canvas-stage-animation-sequence';
import { closestPointsBetweenSegments } from '@/features/canvas/canvas-stage-ik-collision';
import {
  stageCameraAspectLabel,
  stageCameraFocalLength,
  stageCameraFocalLengthToFov,
  stageCameraFovToFocalLength,
  stageCameraResolution,
  STAGE_CAMERA_ASPECTS,
  STAGE_CAMERA_RESOLUTIONS,
} from '@/features/canvas/canvas-stage-camera';
import {
  localizeStageCameraToParent,
  resolveStageCameraWorld,
  stageCameraCanUseParent,
  stageCameraHierarchyDepth,
} from '@/features/canvas/canvas-stage-camera-hierarchy';
import {
  localizeStageObjectTransform,
  stageObjectCanUseParent,
  stageObjectHierarchyDepth,
} from '@/features/canvas/canvas-stage-object-hierarchy';
import {
  cloneStagePoseRotations,
  createStageMannequin,
  STAGE_MANNEQUIN_COLORS,
  STAGE_MANNEQUIN_SOURCE,
  STAGE_POSE_PRESETS,
} from '@/features/canvas/canvas-stage-mannequin';
import { normalizeStageSnapSettings } from '@/features/canvas/canvas-stage-snap';

type StageTransform = CanvasStageTransform;
type GizmoMode = 'translate' | 'rotate' | 'scale';
type FollowCameraConstraint = Extract<
  CanvasStageCameraConstraint,
  { type: 'follow' }
>;
type LookAtCameraConstraint = Extract<
  CanvasStageCameraConstraint,
  { type: 'look-at' }
>;
type RailCameraConstraint = Extract<
  CanvasStageCameraConstraint,
  { type: 'rail' }
>;
type MultiSelectionInitialState = {
  pivotPosition: import('three').Vector3;
  models: Map<
    string,
    {
      position: import('three').Vector3;
      rotation: import('three').Euler;
      scale: import('three').Vector3;
    }
  >;
};

type AnimationSequencePlayback = {
  assetId: string;
  stepIndex: number;
  completed: boolean;
};

function stageMannequinAsset(
  mannequin: CanvasStageMannequin,
): AssetItem {
  return {
    id: mannequin.id,
    name: mannequin.name,
    kind: '3d',
    mimeType: 'model/gltf-binary',
    dataUrl: STAGE_MANNEQUIN_SOURCE,
    size: 2_800_000,
    createdAt: 0,
  };
}

function applyStageMannequinAppearance(
  model: import('three').Object3D,
  mannequin: CanvasStageMannequin,
) {
  model.traverse((object) => {
    const bone = object as import('three').Bone;
    if (bone.isBone) {
      const rest = bone.userData.stageRestRotation as
        | CanvasStagePoseRotation
        | undefined;
      const pose = mannequin.boneRotations[bone.name];
      const rotation = pose ?? rest ?? [0, 0, 0];
      bone.userData.stageBaseRotation = {
        x: rotation[0],
        y: rotation[1],
        z: rotation[2],
      };
      bone.rotation.set(rotation[0], rotation[1], rotation[2]);
    }

    const mesh = object as import('three').Object3D & {
      material?: import('three').Material | import('three').Material[];
    };
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    if (materials.length === 0) return;
    const tinted = materials.map((material) => {
      const tintable =
        material.userData.__uwStageMannequinTint
          ? material
          : material.clone();
      tintable.userData = {
        ...tintable.userData,
        __uwStageMannequinTint: true,
      };
      const colorMaterial = tintable as import('three').Material & {
        color?: { set: (value: string) => void };
        emissive?: { setRGB: (r: number, g: number, b: number) => void };
      };
      colorMaterial.color?.set(mannequin.color);
      colorMaterial.emissive?.setRGB(0, 0, 0);
      return tintable;
    });
    mesh.material = Array.isArray(mesh.material) ? tinted : tinted[0];
  });
}

function disposeSceneResources(root: import('three').Object3D) {
  root.traverse((object) => {
    const renderable = object as import('three').Object3D & {
      geometry?: { dispose: () => void };
      material?: import('three').Material | import('three').Material[];
    };
    renderable.geometry?.dispose();
    const materials = Array.isArray(renderable.material)
      ? renderable.material
      : renderable.material
        ? [renderable.material]
        : [];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (
          value &&
          typeof value === 'object' &&
          'isTexture' in value &&
          (value as { isTexture?: boolean }).isTexture &&
          typeof (value as { dispose?: () => void }).dispose === 'function'
        ) {
          (value as { dispose: () => void }).dispose();
        }
      }
      material.dispose();
    }
  });
  root.clear();
}

export function Canvas3DPreviewDialog({
  open,
  asset,
  assets = [],
  transforms = {},
  animations = {},
  animationClips = {},
  bonePoses = {},
  ikConstraints = {},
  snapSettings,
  cameras = [],
  activeCameraId = null,
  mainCameraId = null,
  mainCameraPipVisible = true,
  gizmoSpaces = {},
  objectParents = {},
  objectNames = {},
  view,
  background,
  mannequins = [],
  customPosePresets = {},
  onTransformChange,
  onAnimationsChange,
  onAnimationClipsChange,
  onBonePosesChange,
  onIkConstraintsChange,
  onSnapSettingsChange,
  onCamerasChange,
  onMainCameraChange,
  onMainCameraPipVisibleChange,
  onGizmoSpacesChange,
  onObjectParentsChange,
  onObjectNamesChange,
  onExportCamera,
  onViewChange,
  onBackgroundChange,
  onUploadBackground,
  onDuplicateObject,
  onDeleteObject,
  onMannequinsChange,
  onCustomPosePresetsChange,
  mode,
  onClose,
}: {
  open: boolean;
  asset?: AssetItem;
  assets?: AssetItem[];
  transforms?: CanvasNode['stageTransforms'];
  animations?: CanvasNode['stageAnimations'];
  animationClips?: CanvasNode['stageAnimationClips'];
  bonePoses?: CanvasNode['stageBonePoses'];
  ikConstraints?: CanvasNode['stageIkConstraints'];
  snapSettings?: CanvasStageSnapSettings;
  cameras?: CanvasStageCamera[];
  activeCameraId?: string | null;
  mainCameraId?: string | null;
  mainCameraPipVisible?: boolean;
  gizmoSpaces?: Record<string, CanvasStageGizmoSpace>;
  objectParents?: Record<string, string | null>;
  objectNames?: Record<string, string>;
  view?: CanvasStageView;
  background?: CanvasNode['stageBackground'];
  mannequins?: CanvasStageMannequin[];
  customPosePresets?: Record<string, CanvasStagePosePreset>;
  onTransformChange?: (assetId: string, transform: StageTransform) => void;
  onAnimationsChange?: (
    animations: NonNullable<CanvasNode['stageAnimations']>,
  ) => void;
  onAnimationClipsChange?: (
    clips: NonNullable<CanvasNode['stageAnimationClips']>,
  ) => void;
  onBonePosesChange?: (
    poses: NonNullable<CanvasNode['stageBonePoses']>,
  ) => void;
  onIkConstraintsChange?: (
    constraints: NonNullable<CanvasNode['stageIkConstraints']>,
  ) => void;
  onSnapSettingsChange?: (settings: CanvasStageSnapSettings) => void;
  onCamerasChange?: (
    cameras: CanvasStageCamera[],
    activeCameraId: string | null,
  ) => void;
  onMainCameraChange?: (cameraId: string | null) => void;
  onMainCameraPipVisibleChange?: (visible: boolean) => void;
  onGizmoSpacesChange?: (
    spaces: Record<string, CanvasStageGizmoSpace>,
  ) => void;
  onObjectParentsChange?: (
    parents: Record<string, string | null>,
  ) => void;
  onObjectNamesChange?: (names: Record<string, string>) => void;
  onExportCamera?: (
    camera: CanvasStageCamera,
    dataUrl: string,
  ) => Promise<void> | void;
  onViewChange?: (view: CanvasStageView) => void;
  onBackgroundChange?: (
    background: NonNullable<CanvasNode['stageBackground']>,
  ) => void;
  onUploadBackground?: (file: File) => Promise<AssetItem>;
  onDuplicateObject?: (assetId: string) => Promise<void>;
  onDeleteObject?: (assetId: string) => void;
  onMannequinsChange?: (mannequins: CanvasStageMannequin[]) => void;
  onCustomPosePresetsChange?: (
    presets: Record<string, CanvasStagePosePreset>,
  ) => void;
  mode: 'model' | 'stage';
  onClose: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const threeRef = useRef<typeof import('three') | null>(null);
  const modelsRef = useRef(new Map<string, import('three').Object3D>());
  const transformsRef = useRef(transforms);
  const animationsRef = useRef(animations);
  const animationClipsRef = useRef(animationClips);
  const bonePosesRef = useRef(bonePoses);
  const ikConstraintsRef = useRef(ikConstraints);
  const snapSettingsRef = useRef(snapSettings);
  const animationMixersRef = useRef(
    new Map<string, import('three').AnimationMixer>(),
  );
  const transformControlsRef = useRef<TransformControls | null>(null);
  const orbitControlsRef = useRef<OrbitControls | null>(null);
  const selectionPivotRef = useRef<import('three').Object3D | null>(null);
  const multiSelectionInitialRef = useRef<MultiSelectionInitialState | null>(
    null,
  );
  const rendererRef = useRef<import('three').WebGLRenderer | null>(null);
  const sceneRef = useRef<import('three').Scene | null>(null);
  const cameraRef = useRef<import('three').PerspectiveCamera | null>(null);
  const gridRef = useRef<import('three').GridHelper | null>(null);
  const onTransformChangeRef = useRef(onTransformChange);
  const onAnimationsChangeRef = useRef(onAnimationsChange);
  const onAnimationClipsChangeRef = useRef(onAnimationClipsChange);
  const onBonePosesChangeRef = useRef(onBonePosesChange);
  const onIkConstraintsChangeRef = useRef(onIkConstraintsChange);
  const onSnapSettingsChangeRef = useRef(onSnapSettingsChange);
  const onViewChangeRef = useRef(onViewChange);
  const camerasRef = useRef(cameras);
  const activeCameraIdRef = useRef(activeCameraId);
  const mainCameraIdRef = useRef(mainCameraId);
  const mainCameraPipVisibleRef = useRef(mainCameraPipVisible);
  const mainCameraPipCanvasRef = useRef<HTMLCanvasElement>(null);
  const mainCameraPipRendererRef = useRef<
    import('three').WebGLRenderer | null
  >(null);
  const objectParentsRef = useRef(objectParents);
  const draggedObjectIdRef = useRef('');
  const playingRef = useRef(false);
  const followSuspendedRef = useRef(false);
  const railProgressRef = useRef(new Map<string, number>());
  const railPreviousPositionRef = useRef(
    new Map<string, import('three').Vector3>(),
  );
  const viewRef = useRef(view);
  const mannequinsRef = useRef(mannequins);
  const selectedAssetIdRef = useRef('');
  const selectedAssetIdsRef = useRef<string[]>([]);
  const playbackFrameRef = useRef<number | null>(null);
  const playbackStartedAtRef = useRef(0);
  const sequenceTimerRef = useRef<number | null>(null);
  const sequencePlaybackRef = useRef<AnimationSequencePlayback | null>(null);
  const timelineRailRef = useRef<HTMLDivElement>(null);
  const backgroundInputRef = useRef<HTMLInputElement>(null);
  const [localBackground, setLocalBackground] = useState<{
    asset: AssetItem;
    value: NonNullable<CanvasNode['stageBackground']>;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [clipMetadata, setClipMetadata] = useState<
    Record<string, Array<{ name: string; duration: number }>>
  >({});
  const [boneMetadata, setBoneMetadata] = useState<
    Record<string, Array<{ name: string; parentName?: string }>>
  >({});
  const [selectedBoneName, setSelectedBoneName] = useState('');
  const [poseMode, setPoseMode] = useState(false);
  const [poseBoneName, setPoseBoneName] = useState('');
  const poseModeRef = useRef(false);
  const poseBoneNameRef = useRef('');
  const [selectedIkConstraintId, setSelectedIkConstraintId] = useState('');
  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [showGizmo, setShowGizmo] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [activePanel, setActivePanel] = useState<'outliner' | 'inspector'>(
    'outliner',
  );
  const [dockTab, setDockTab] = useState<
    'assets' | 'cameras' | 'timeline'
  >('assets');
  const [timelineTime, setTimelineTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sequencePlayback, setSequencePlayback] =
    useState<AnimationSequencePlayback | null>(null);
  const [selectedKeyframeId, setSelectedKeyframeId] = useState<string | null>(
    null,
  );
  const [selectedCameraId, setSelectedCameraId] = useState<string | null>(
    activeCameraId,
  );
  const [selectionBox, setSelectionBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [groupTransformReady, setGroupTransformReady] = useState(false);
  const [selectedRailPointIndex, setSelectedRailPointIndex] = useState(0);
  const [editingPosePresetId, setEditingPosePresetId] = useState<string | null>(
    null,
  );
  const [editingPosePresetLabel, setEditingPosePresetLabel] = useState('');
  const [renamingObjectId, setRenamingObjectId] = useState<string | null>(
    null,
  );
  const [objectNameDraft, setObjectNameDraft] = useState('');
  const selectionStartRef = useRef<{ x: number; y: number } | null>(null);

  const modelAssets = [
    ...(assets.length > 0 ? assets : asset ? [asset] : []).filter(
      (item) => item.kind === '3d',
    ),
    ...mannequins.map(stageMannequinAsset),
  ];
  const mannequinIds = new Set(mannequins.map((mannequin) => mannequin.id));
  const assetSignature = modelAssets.map((item) => item.id).join(',');
  const mannequinAppearanceSignature = mannequins
    .map(
      (mannequin) =>
        `${mannequin.id}:${mannequin.color}:${mannequin.posePreset ?? ''}:${JSON.stringify(
          mannequin.boneRotations,
        )}`,
    )
    .join('|');
  const selectedGizmoObjectId = selectedCameraId ?? selectedAssetId;
  const selectedGizmoSpace: CanvasStageGizmoSpace = selectedGizmoObjectId
    ? (gizmoSpaces[selectedGizmoObjectId] ?? 'world')
    : 'world';
  const toggleStageGizmoSpace = () => {
    if (!selectedGizmoObjectId) return;
    onGizmoSpacesChange?.({
      ...gizmoSpaces,
      [selectedGizmoObjectId]:
        selectedGizmoSpace === 'world' ? 'local' : 'world',
    });
  };
  const effectiveSnapSettings = normalizeStageSnapSettings(snapSettings);

  useEffect(() => {
    transformsRef.current = transforms;
  }, [transforms]);

  useEffect(() => {
    animationsRef.current = animations;
  }, [animations]);

  useEffect(() => {
    animationClipsRef.current = animationClips;
  }, [animationClips]);

  useEffect(() => {
    bonePosesRef.current = bonePoses;
  }, [bonePoses]);

  useEffect(() => {
    ikConstraintsRef.current = ikConstraints;
  }, [ikConstraints]);

  useEffect(() => {
    snapSettingsRef.current = snapSettings;
  }, [snapSettings]);

  useEffect(() => {
    onTransformChangeRef.current = onTransformChange;
  }, [onTransformChange]);

  useEffect(() => {
    onAnimationsChangeRef.current = onAnimationsChange;
  }, [onAnimationsChange]);

  useEffect(() => {
    onAnimationClipsChangeRef.current = onAnimationClipsChange;
  }, [onAnimationClipsChange]);

  useEffect(() => {
    onBonePosesChangeRef.current = onBonePosesChange;
  }, [onBonePosesChange]);

  useEffect(() => {
    onIkConstraintsChangeRef.current = onIkConstraintsChange;
  }, [onIkConstraintsChange]);

  useEffect(() => {
    onSnapSettingsChangeRef.current = onSnapSettingsChange;
  }, [onSnapSettingsChange]);

  useEffect(() => {
    onViewChangeRef.current = onViewChange;
  }, [onViewChange]);

  useEffect(() => {
    mannequinsRef.current = mannequins;
  }, [mannequins]);

  useEffect(() => {
    objectParentsRef.current = objectParents;
  }, [objectParents]);

  useEffect(() => {
    poseModeRef.current = poseMode;
  }, [poseMode]);

  useEffect(() => {
    poseBoneNameRef.current = poseBoneName;
  }, [poseBoneName]);

  useEffect(() => {
    camerasRef.current = cameras;
    if (
      selectedCameraId &&
      !cameras.some((camera) => camera.id === selectedCameraId)
    ) {
      setSelectedCameraId(activeCameraId);
    }
  }, [activeCameraId, cameras, selectedCameraId]);

  useEffect(() => {
    activeCameraIdRef.current = activeCameraId;
  }, [activeCameraId]);

  useEffect(() => {
    mainCameraIdRef.current = mainCameraId;
  }, [mainCameraId]);

  useEffect(() => {
    mainCameraPipVisibleRef.current = mainCameraPipVisible;
  }, [mainCameraPipVisible]);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    setSelectedCameraId((current) => current ?? activeCameraId);
  }, [activeCameraId]);

  const clearSelectionPivot = () => {
    const pivot = selectionPivotRef.current;
    const scene = sceneRef.current;
    if (pivot && scene) scene.remove(pivot);
    selectionPivotRef.current = null;
    multiSelectionInitialRef.current = null;
  };

  const prepareSelectionPivot = () => {
    const THREE = threeRef.current;
    const scene = sceneRef.current;
    clearSelectionPivot();
    if (!THREE || !scene) return null;
    const mediaIds = selectedAssetIdsRef.current.filter((id) =>
      modelsRef.current.has(id),
    );
    if (mediaIds.length < 2) return null;
    const modelEntries = mediaIds.flatMap((id) => {
      const model = modelsRef.current.get(id);
      return model ? [[id, model] as const] : [];
    });
    const models = modelEntries.map(([, model]) => model);
    if (models.length < 2) return null;
    const pivot = new THREE.Object3D();
    const center = new THREE.Vector3();
    for (const model of models) center.add(model.position);
    center.multiplyScalar(1 / models.length);
    pivot.position.copy(center);
    pivot.name = '__stage_multi_selection__';
    scene.add(pivot);
    selectionPivotRef.current = pivot;
    multiSelectionInitialRef.current = {
      pivotPosition: center.clone(),
      models: new Map(
        modelEntries.map(([id, model]) => [
          id,
          {
            position: model.position.clone(),
            rotation: model.rotation.clone(),
            scale: model.scale.clone(),
          },
        ]),
      ),
    };
    return pivot;
  };

  const applySelectionPivotPreview = () => {
    const THREE = threeRef.current;
    const pivot = selectionPivotRef.current;
    const initial = multiSelectionInitialRef.current;
    if (!THREE || !pivot || !initial) return;
    const positionDelta = pivot.position.clone().sub(initial.pivotPosition);
    for (const [assetId, state] of initial.models) {
      const model = modelsRef.current.get(assetId);
      if (!model) continue;
      const relativePosition = state.position
        .clone()
        .sub(initial.pivotPosition)
        .applyQuaternion(pivot.quaternion)
        .multiply(pivot.scale);
      model.position
        .copy(initial.pivotPosition)
        .add(positionDelta)
        .add(relativePosition);
      const initialQuaternion = new THREE.Quaternion().setFromEuler(
        state.rotation,
      );
      model.quaternion.copy(pivot.quaternion).multiply(initialQuaternion);
      model.scale.set(
        state.scale.x * pivot.scale.x,
        state.scale.y * pivot.scale.y,
        state.scale.z * pivot.scale.z,
      );
    }
  };

  const persistSelectionPivot = () => {
    for (const assetId of selectedAssetIdsRef.current) {
      const model = modelsRef.current.get(assetId);
      if (!model) continue;
      onTransformChangeRef.current?.(assetId, {
        x: Number(model.position.x.toFixed(3)),
        y: Number(model.position.y.toFixed(3)),
        z: Number(model.position.z.toFixed(3)),
        scale: Number(model.scale.x.toFixed(3)),
        rotationX: Number(model.rotation.x.toFixed(3)),
        rotationY: Number(model.rotation.y.toFixed(3)),
        rotationZ: Number(model.rotation.z.toFixed(3)),
        visible: model.visible,
      });
    }
  };

  const railHandlesFor = (
    constraint: RailCameraConstraint,
    index: number,
  ) => {
    const persisted = constraint.handles?.[index];
    if (persisted) return persisted;
    const point = constraint.points[index];
    if (!point) return { in: { x: 0, y: 0, z: 0 }, out: { x: 0, y: 0, z: 0 } };
    const previous =
      constraint.points[index - 1] ??
      (constraint.loop ? constraint.points.at(-1) : point);
    const next =
      constraint.points[index + 1] ??
      (constraint.loop ? constraint.points[0] : point);
    return {
      in: {
        x: ((previous?.x ?? point.x) - point.x) / 3,
        y: ((previous?.y ?? point.y) - point.y) / 3,
        z: ((previous?.z ?? point.z) - point.z) / 3,
      },
      out: {
        x: ((next?.x ?? point.x) - point.x) / 3,
        y: ((next?.y ?? point.y) - point.y) / 3,
        z: ((next?.z ?? point.z) - point.z) / 3,
      },
    };
  };

  useEffect(() => {
    selectedAssetIdRef.current = selectedAssetId;
    setSelectedBoneName('');
    setSelectedIkConstraintId('');
    setPoseMode(false);
    setPoseBoneName('');
  }, [selectedAssetId]);

  useEffect(() => {
    selectedAssetIdsRef.current = selectedAssetIds;
  }, [selectedAssetIds]);

  useEffect(() => {
    const availableIds = new Set(modelAssets.map((item) => item.id));
    const nextIds = selectedAssetIds.filter((id) => availableIds.has(id));
    if (nextIds.length !== selectedAssetIds.length) {
      setSelectedAssetIds(nextIds);
      setSelectedAssetId(nextIds.at(-1) ?? '');
      return;
    }
    if (
      selectedAssetIds.length === 0 &&
      modelAssets.length > 0 &&
      !(
        selectedCameraId &&
        cameras.some((camera) => camera.id === selectedCameraId)
      )
    ) {
      const first = modelAssets[0].id;
      setSelectedAssetIds([first]);
      setSelectedAssetId(first);
    }
  }, [
    assetSignature,
    cameras,
    modelAssets,
    selectedAssetIds,
    selectedCameraId,
  ]);

  useEffect(() => {
    if (!open || !containerRef.current) return;
    let cancelled = false;
    let cleanup = () => undefined;
    setClipMetadata({});
    setBoneMetadata({});
    setSelectedBoneName('');
    setSelectedIkConstraintId('');
    animationMixersRef.current.clear();
    setLoading(modelAssets.length > 0);
    setError('');

    void (async () => {
      try {
        const THREE = await import('three');
        threeRef.current = THREE;
        const [{ OrbitControls }, { GLTFLoader }, { TransformControls }] =
          await Promise.all([
          import('three/examples/jsm/controls/OrbitControls.js'),
          import('three/examples/jsm/loaders/GLTFLoader.js'),
          import('three/examples/jsm/controls/TransformControls.js'),
        ]);
        if (cancelled || !containerRef.current) return;
        const container = containerRef.current;
        const scene = new THREE.Scene();
        sceneRef.current = scene;
        modelsRef.current.clear();
        scene.background =
          mode === 'stage' ? null : new THREE.Color(0x111113);
        const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 1000);
        cameraRef.current = camera;
        camera.position.set(3, 2.2, 4);
        const renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          preserveDrawingBuffer: true,
        });
        rendererRef.current = renderer;
        renderer.setClearColor(0x111113, mode === 'stage' ? 0 : 1);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        container.replaceChildren(renderer.domElement);
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.display = 'block';

        scene.add(new THREE.HemisphereLight(0xffffff, 0x333344, 2.2));
        const keyLight = new THREE.DirectionalLight(0xffffff, 3);
        keyLight.position.set(4, 8, 6);
        scene.add(keyLight);
        const grid = new THREE.GridHelper(20, 40, 0x3f3f46, 0x27272a);
        grid.position.y = -0.001;
        grid.visible = showGrid;
        gridRef.current = grid;
        scene.add(grid);

        const controls = new OrbitControls(camera, renderer.domElement);
        orbitControlsRef.current = controls;
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.target.set(0, 0.6, 0);
        const persistView = () => {
          onViewChangeRef.current?.({
            position: {
              x: Number(camera.position.x.toFixed(3)),
              y: Number(camera.position.y.toFixed(3)),
              z: Number(camera.position.z.toFixed(3)),
            },
            target: {
              x: Number(controls.target.x.toFixed(3)),
              y: Number(controls.target.y.toFixed(3)),
              z: Number(controls.target.z.toFixed(3)),
            },
            fov: Number(camera.fov.toFixed(2)),
          });
        };
        controls.addEventListener('end', persistView);
        const transformControls =
          mode === 'stage' ? new TransformControls(camera, renderer.domElement) : null;
        if (transformControls) {
          transformControls.setMode('translate');
          transformControls.setSize?.(0.72);
          const initialSnap = normalizeStageSnapSettings(
            snapSettingsRef.current,
          );
          transformControls.setTranslationSnap(
            initialSnap.enabled ? initialSnap.translation : null,
          );
          transformControls.setRotationSnap(
            initialSnap.enabled
              ? (initialSnap.rotationDegrees * Math.PI) / 180
              : null,
          );
          transformControls.setScaleSnap(
            initialSnap.enabled ? initialSnap.scale : null,
          );
          container.dataset.stageSnapEnabled = String(initialSnap.enabled);
          container.dataset.stageSnapTranslation = String(
            initialSnap.translation,
          );
          container.dataset.stageSnapRotation = String(
            initialSnap.rotationDegrees,
          );
          container.dataset.stageSnapScale = String(initialSnap.scale);
          scene.add(transformControls.getHelper());
          transformControls.addEventListener('dragging-changed', (event) => {
            controls.enabled = !event.value;
          });
          transformControls.addEventListener('objectChange', () => {
            if (poseModeRef.current) {
              const assetId = selectedAssetIdsRef.current[0];
              const model = modelsRef.current.get(assetId);
              const bone = (
                (model?.userData.stageBones as
                  | import('three').Bone[]
                  | undefined) ?? []
              ).find(
                (candidate) => candidate.name === poseBoneNameRef.current,
              );
              if (bone) bone.userData.stagePoseDirty = true;
              return;
            }
            if (selectedAssetIdsRef.current.length > 1) {
              const pivot = selectionPivotRef.current;
              if (pivot) {
                pivot.userData.gizmoDirty = true;
                applySelectionPivotPreview();
              }
              return;
            }
            const assetId = selectedAssetIdRef.current;
            const model = modelsRef.current.get(assetId);
            if (assetId && model) {
              model.userData.gizmoDirty = true;
            }
          });
          transformControls.addEventListener('dragging-changed', (event) => {
            if (event.value) return;
            if (poseModeRef.current) {
              const assetId = selectedAssetIdsRef.current[0];
              const model = modelsRef.current.get(assetId);
              const bone = (
                (model?.userData.stageBones as
                  | import('three').Bone[]
                  | undefined) ?? []
              ).find(
                (candidate) => candidate.name === poseBoneNameRef.current,
              );
              if (!assetId || !bone || !bone.userData.stagePoseDirty) return;
              bone.userData.stagePoseDirty = false;
              const base = bone.userData.stageBaseRotation as
                | { x: number; y: number; z: number }
                | undefined;
              const nextPoses = {
                ...(bonePosesRef.current ?? {}),
                [assetId]: {
                  ...(bonePosesRef.current?.[assetId] ?? {}),
                  [bone.name]: {
                    rotationX: bone.rotation.x - (base?.x ?? 0),
                    rotationY: bone.rotation.y - (base?.y ?? 0),
                    rotationZ: bone.rotation.z - (base?.z ?? 0),
                  },
                },
              };
              onBonePosesChangeRef.current?.(nextPoses);
              return;
            }
            if (selectedAssetIdsRef.current.length > 1) {
              const pivot = selectionPivotRef.current;
              if (!pivot || !pivot.userData.gizmoDirty) return;
              pivot.userData.gizmoDirty = false;
              persistSelectionPivot();
              const nextPivot = prepareSelectionPivot();
              if (nextPivot) transformControls.attach(nextPivot);
              return;
            }
            const assetId = selectedAssetIdRef.current;
            const model = modelsRef.current.get(assetId);
            if (!assetId || !model || !model.userData.gizmoDirty) return;
            model.userData.gizmoDirty = false;
            onTransformChangeRef.current?.(assetId, {
              x: Number(model.position.x.toFixed(3)),
              y: Number(model.position.y.toFixed(3)),
              z: Number(model.position.z.toFixed(3)),
              scale: Number(model.scale.x.toFixed(3)),
              rotationX: Number(model.rotation.x.toFixed(3)),
              rotationY: Number(model.rotation.y.toFixed(3)),
              rotationZ: Number(model.rotation.z.toFixed(3)),
              visible: model.visible,
            });
          });
          transformControlsRef.current = transformControls;
        }

        const disposables: Array<{ dispose: () => void }> = [
          grid.geometry,
          grid.material,
        ];
        cleanup = () => {
          transformControls?.dispose();
          if (transformControls) scene.remove(transformControls.getHelper());
          transformControlsRef.current = null;
          orbitControlsRef.current = null;
          rendererRef.current = null;
          sceneRef.current = null;
          cameraRef.current = null;
          gridRef.current = null;
          selectionPivotRef.current = null;
          multiSelectionInitialRef.current = null;
          animationMixersRef.current.clear();
          controls.removeEventListener('end', persistView);
          controls.dispose();
          const pipRenderer = mainCameraPipRendererRef.current;
          if (pipRenderer) {
            pipRenderer.forceContextLoss();
            pipRenderer.dispose();
            mainCameraPipRendererRef.current = null;
          }
          disposeSceneResources(scene);
          renderer.forceContextLoss();
          renderer.dispose();
          for (const disposable of disposables) disposable.dispose();
          container.replaceChildren();
        };

        const resize = () => {
          const width = Math.max(1, container.clientWidth);
          const height = Math.max(1, container.clientHeight);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          renderer.setSize(width, height, false);
        };
        const observer = new ResizeObserver(resize);
        observer.observe(container);
        resize();

        if (modelAssets.length > 0) {
          const loader = new GLTFLoader();
          const models = [];
          const loadedClipMetadata: Record<
            string,
            Array<{ name: string; duration: number }>
          > = {};
          const loadedBoneMetadata: Record<
            string,
            Array<{ name: string; parentName?: string }>
          > = {};
          for (const [index, modelAsset] of modelAssets.entries()) {
            const buffer = await (await fetch(modelAsset.dataUrl)).arrayBuffer();
            throwIfCancelled();
            const gltf = await new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>(
              (resolve, reject) => {
                loader.parse(buffer, '', resolve, reject);
              },
            );
            throwIfCancelled();
            const importedModel = gltf.scene;
            const isMannequin = mannequinIds.has(modelAsset.id);
            let model: import('three').Object3D = importedModel;
            let box = new THREE.Box3().setFromObject(importedModel);
            let center = box.getCenter(new THREE.Vector3());
            let size = box.getSize(new THREE.Vector3());
            if (isMannequin) {
              importedModel.scale.setScalar(1);
              importedModel.updateMatrixWorld(true);
              const sourceBox = new THREE.Box3().setFromObject(importedModel);
              const sourceSize = sourceBox.getSize(new THREE.Vector3());
              importedModel.scale.setScalar(
                1.7 / Math.max(sourceSize.y, 0.0001),
              );
              importedModel.updateMatrixWorld(true);
              box = new THREE.Box3().setFromObject(importedModel);
              center = box.getCenter(new THREE.Vector3());
              size = box.getSize(new THREE.Vector3());
              importedModel.position.x -= center.x;
              importedModel.position.y -= box.min.y;
              importedModel.position.z -= center.z;
              const wrapper = new THREE.Group();
              wrapper.add(importedModel);
              model = wrapper;
            } else {
              importedModel.position.sub(center);
            }
            const defaultX =
              (index - (modelAssets.length - 1) / 2) *
              Math.max(1.6, size.x * 1.35);
            const transform = transformsRef.current?.[modelAsset.id] ?? {
              x: defaultX,
              y: 0,
              z: 0,
              scale: 1,
              rotationX: 0,
              rotationY: 0,
              rotationZ: 0,
              visible: true,
            };
            model.position.set(transform.x, transform.y, transform.z);
            model.scale.setScalar(transform.scale);
            model.rotation.set(
              transform.rotationX ?? 0,
              transform.rotationY,
              transform.rotationZ ?? 0,
            );
            model.visible = transform.visible;
            scene.add(model);
            modelsRef.current.set(modelAsset.id, model);
            const bones: import('three').Bone[] = [];
            model.traverse((object) => {
              if (!(object as import('three').Bone).isBone) return;
              const bone = object as import('three').Bone;
              bones.push(bone);
              bone.userData.stageRestRotation = [
                bone.rotation.x,
                bone.rotation.y,
                bone.rotation.z,
              ] satisfies CanvasStagePoseRotation;
              bone.userData.stageBaseRotation = {
                x: bone.rotation.x,
                y: bone.rotation.y,
                z: bone.rotation.z,
              };
            });
            model.userData.stageBones = bones;
            model.userData.stageMannequin = isMannequin;
            loadedBoneMetadata[modelAsset.id] = bones.map((bone) => ({
              name: bone.name || '未命名骨骼',
              parentName:
                (bone.parent as import('three').Bone | null)?.isBone
                  ? bone.parent?.name
                  : undefined,
            }));
            model.userData.stageAnimationClips = gltf.animations;
            if (gltf.animations.length > 0) {
              animationMixersRef.current.set(
                modelAsset.id,
                new THREE.AnimationMixer(model),
              );
              loadedClipMetadata[modelAsset.id] = gltf.animations.map(
                (clip) => ({
                  name: clip.name || '未命名动画',
                  duration: clip.duration,
                }),
              );
            }
            models.push(model);
            model.traverse((object) => {
              const mesh = object as {
                geometry?: { dispose: () => void };
                material?: { dispose: () => void } | Array<{ dispose: () => void }>;
              };
              if (mesh.geometry) disposables.push(mesh.geometry);
              if (Array.isArray(mesh.material)) {
                disposables.push(...mesh.material);
              } else if (mesh.material) {
                disposables.push(mesh.material);
              }
            });
          }
          const sceneBox = new THREE.Box3();
          for (const model of models) sceneBox.expandByObject(model);
          const size = sceneBox.getSize(new THREE.Vector3());
          const center = sceneBox.getCenter(new THREE.Vector3());
          const maxDimension = Math.max(size.x, size.y, size.z, 0.1);
          const distance = maxDimension * 1.45;
          camera.position.set(
            center.x + distance,
            center.y + distance * 0.65,
            center.z + distance,
          );
          controls.target.copy(center);
          controls.update();
          setClipMetadata(loadedClipMetadata);
          setBoneMetadata(loadedBoneMetadata);
          setLoading(false);
        } else if (mode !== 'stage') {
          const placeholder = new THREE.Mesh(
            new THREE.BoxGeometry(1.6, 1.6, 1.6),
            new THREE.MeshStandardMaterial({
              color: 0x7c3aed,
              transparent: true,
              opacity: 0.18,
              wireframe: true,
            }),
          );
          placeholder.position.y = 0.8;
          scene.add(placeholder);
          disposables.push(placeholder.geometry, placeholder.material);
        }

        const activeCameraEntity = camerasRef.current.find(
          (candidate) => candidate.id === (activeCameraId ?? undefined),
        );
        const activeCamera = activeCameraEntity
          ? resolveStageCameraWorld(
              activeCameraEntity,
              camerasRef.current,
            )
          : undefined;
        const initialView = activeCamera
          ? {
              position: activeCamera.position,
              target: activeCamera.target,
              fov: activeCamera.fov,
            }
          : viewRef.current;
        if (initialView) {
          camera.position.set(
            initialView.position.x,
            initialView.position.y,
            initialView.position.z,
          );
          controls.target.set(
            initialView.target.x,
            initialView.target.y,
            initialView.target.z,
          );
          camera.fov = initialView.fov;
          camera.updateProjectionMatrix();
          controls.update();
        }

        let animationFrame = 0;
        const followPosition = new THREE.Vector3();
        const followTarget = new THREE.Vector3();
        const followOffset = new THREE.Vector3();
        const firstPersonPosition = new THREE.Vector3();
        const firstPersonDirection = new THREE.Vector3();
        const firstPersonQuaternion = new THREE.Quaternion();
        const mainCameraPipCamera = new THREE.PerspectiveCamera(
          50,
          16 / 9,
          0.01,
          1000,
        );
        const railPosition = new THREE.Vector3();
        const railLookAhead = new THREE.Vector3();
        const collisionBox = new THREE.Box3();
        const railRaycaster = new THREE.Raycaster();
        const railDirection = new THREE.Vector3();
        const railPreviousPosition = new THREE.Vector3();
        const ikEndPosition = new THREE.Vector3();
        const ikJointPosition = new THREE.Vector3();
        const ikToEnd = new THREE.Vector3();
        const ikToTarget = new THREE.Vector3();
        const ikDeltaQuaternion = new THREE.Quaternion();
        const ikWorldQuaternion = new THREE.Quaternion();
        const ikLocalDelta = new THREE.Quaternion();
        const ikRootPosition = new THREE.Vector3();
        const ikEndWorldPosition = new THREE.Vector3();
        const ikMiddlePosition = new THREE.Vector3();
        const ikPolePosition = new THREE.Vector3();
        const ikPoleCurrent = new THREE.Vector3();
        const ikPoleDesired = new THREE.Vector3();
        const ikPoleAxis = new THREE.Vector3();
        const ikPoleCross = new THREE.Vector3();
        const ikPoleQuaternion = new THREE.Quaternion();
        const ikPoleWorldQuaternion = new THREE.Quaternion();
        const ikPoleLocalQuaternion = new THREE.Quaternion();
        let lastRenderTime = performance.now();
        let lastRenderedFrameAt = 0;
        let lastTelemetryAt = 0;
        const sampleRailPoint = (
          constraint: RailCameraConstraint,
          progress: number,
          target: import('three').Vector3,
        ) => {
          if (constraint.points.length < 2) {
            target.set(0, 0, 0);
            return;
          }
          if (constraint.curve === 'smooth') {
            const curve = new THREE.CatmullRomCurve3(
              constraint.points.map(
                (point) => new THREE.Vector3(point.x, point.y, point.z),
              ),
              constraint.loop,
              'catmullrom',
              Math.max(0, Math.min(1, constraint.tension ?? 0.5)),
            );
            curve.getPointAt(
              Math.max(0, Math.min(1, progress)),
              target,
            );
            return;
          }
          if (constraint.curve === 'bezier') {
            const segmentCount = constraint.loop
              ? constraint.points.length
              : constraint.points.length - 1;
            const curves = Array.from({ length: segmentCount }, (_, index) => {
              const start = constraint.points[index];
              const end =
                constraint.points[(index + 1) % constraint.points.length];
              const startHandles = railHandlesFor(constraint, index);
              const endHandles = railHandlesFor(
                constraint,
                (index + 1) % constraint.points.length,
              );
              return new THREE.CubicBezierCurve3(
                new THREE.Vector3(start.x, start.y, start.z),
                new THREE.Vector3(
                  start.x + startHandles.out.x,
                  start.y + startHandles.out.y,
                  start.z + startHandles.out.z,
                ),
                new THREE.Vector3(
                  end.x + endHandles.in.x,
                  end.y + endHandles.in.y,
                  end.z + endHandles.in.z,
                ),
                new THREE.Vector3(end.x, end.y, end.z),
              );
            });
            const lengths = curves.map((curve) => curve.getLength());
            const totalLength = lengths.reduce((sum, length) => sum + length, 0);
            let remaining =
              Math.max(0, Math.min(1, progress)) * totalLength;
            for (let index = 0; index < curves.length; index += 1) {
              const length = lengths[index];
              if (
                remaining <= length ||
                index === curves.length - 1
              ) {
                curves[index].getPointAt(
                  length <= 0
                    ? 0
                    : Math.max(0, Math.min(1, remaining / length)),
                  target,
                );
                return;
              }
              remaining -= length;
            }
            return;
          }
          const segmentLengths = constraint.points
            .slice(0, -1)
            .map((point, index) => {
              const next = constraint.points[index + 1];
              return Math.hypot(
                next.x - point.x,
                next.y - point.y,
                next.z - point.z,
              );
            });
          const totalLength = segmentLengths.reduce(
            (sum, length) => sum + length,
            0,
          );
          let remaining = Math.max(
            0,
            Math.min(1, progress),
          ) * totalLength;
          for (let index = 0; index < segmentLengths.length; index += 1) {
            const length = segmentLengths[index];
            if (remaining <= length || index === segmentLengths.length - 1) {
              const start = constraint.points[index];
              const end = constraint.points[index + 1];
              const ratio =
                length <= 0 ? 0 : Math.max(0, Math.min(1, remaining / length));
              target.set(
                start.x + (end.x - start.x) * ratio,
                start.y + (end.y - start.y) * ratio,
                start.z + (end.z - start.z) * ratio,
              );
              return;
            }
            remaining -= length;
          }
        };
        const resolveIkSelfCollisions = (
          model: import('three').Object3D,
          chain: import('three').Bone[],
          radius: number,
          iterations: number,
        ) => {
          const bones =
            (model.userData.stageBones as
              | import('three').Bone[]
              | undefined) ?? [];
          const chainIndex = new Map(
            chain.map((bone, index) => [bone, index] as const),
          );
          let unresolved = 0;
          let resolved = 0;
          const identity = new THREE.Quaternion();
          const maxCorrectionAngle = 0.35;

          for (
            let pass = 0;
            pass < Math.max(1, Math.min(4, iterations));
            pass += 1
          ) {
            model.updateMatrixWorld(true);
            const segments: Array<{
              parentBone: import('three').Bone;
              childBone: import('three').Bone;
              start: { x: number; y: number; z: number };
              end: { x: number; y: number; z: number };
            }> = [];
            for (const parentBone of bones) {
              parentBone.getWorldPosition(ikRootPosition);
              for (const child of parentBone.children) {
                const childBone = child as import('three').Bone;
                if (!childBone.isBone) continue;
                childBone.getWorldPosition(ikEndWorldPosition);
                if (
                  ikRootPosition.distanceToSquared(ikEndWorldPosition) <
                  1e-8
                ) {
                  continue;
                }
                segments.push({
                  parentBone,
                  childBone,
                  start: {
                    x: ikRootPosition.x,
                    y: ikRootPosition.y,
                    z: ikRootPosition.z,
                  },
                  end: {
                    x: ikEndWorldPosition.x,
                    y: ikEndWorldPosition.y,
                    z: ikEndWorldPosition.z,
                  },
                });
              }
            }

            const corrections = new Map<
              import('three').Bone,
              {
                segment: (typeof segments)[number];
                away: import('three').Vector3;
                depth: number;
              }
            >();
            let collisions = 0;
            for (let left = 0; left < segments.length; left += 1) {
              const segmentA = segments[left];
              for (let right = left + 1; right < segments.length; right += 1) {
                const segmentB = segments[right];
                if (
                  segmentA.parentBone === segmentB.parentBone ||
                  segmentA.parentBone === segmentB.childBone ||
                  segmentA.childBone === segmentB.parentBone
                ) {
                  continue;
                }
                const chainA = chainIndex.get(segmentA.parentBone);
                const chainB = chainIndex.get(segmentB.parentBone);
                if (chainA === undefined && chainB === undefined) continue;
                const closest = closestPointsBetweenSegments(
                  segmentA.start,
                  segmentA.end,
                  segmentB.start,
                  segmentB.end,
                );
                if (closest.distance >= radius) continue;
                collisions += 1;
                const useA =
                  chainA !== undefined &&
                  (chainB === undefined || chainA <= chainB);
                const segment = useA ? segmentA : segmentB;
                const away = new THREE.Vector3(
                  useA
                    ? closest.closestA.x - closest.closestB.x
                    : closest.closestB.x - closest.closestA.x,
                  useA
                    ? closest.closestA.y - closest.closestB.y
                    : closest.closestB.y - closest.closestA.y,
                  useA
                    ? closest.closestA.z - closest.closestB.z
                    : closest.closestB.z - closest.closestA.z,
                );
                if (away.lengthSq() < 1e-8) {
                  const midpointDelta = {
                    x:
                      (segmentA.start.x + segmentA.end.x) / 2 -
                      (segmentB.start.x + segmentB.end.x) / 2,
                    y:
                      (segmentA.start.y + segmentA.end.y) / 2 -
                      (segmentB.start.y + segmentB.end.y) / 2,
                    z:
                      (segmentA.start.z + segmentA.end.z) / 2 -
                      (segmentB.start.z + segmentB.end.z) / 2,
                  };
                  away.set(
                    useA ? midpointDelta.x : -midpointDelta.x,
                    useA ? midpointDelta.y : -midpointDelta.y,
                    useA ? midpointDelta.z : -midpointDelta.z,
                  );
                }
                const previous = corrections.get(segment.parentBone);
                if (
                  !previous ||
                  closest.distance < previous.depth
                ) {
                  corrections.set(segment.parentBone, {
                    segment,
                    away,
                    depth: closest.distance,
                  });
                }
              }
            }
            unresolved = collisions;
            if (corrections.size === 0) break;

            for (const [bone, correction] of corrections) {
              const currentDirection = new THREE.Vector3(
                correction.segment.end.x - correction.segment.start.x,
                correction.segment.end.y - correction.segment.start.y,
                correction.segment.end.z - correction.segment.start.z,
              );
              if (
                currentDirection.lengthSq() < 1e-8 ||
                correction.away.lengthSq() < 1e-8
              ) {
                continue;
              }
              currentDirection.normalize();
              correction.away.normalize();
              const desiredDirection = currentDirection
                .clone()
                .addScaledVector(correction.away, 0.8)
                .normalize();
              const correctionQuaternion = new THREE.Quaternion().setFromUnitVectors(
                currentDirection,
                desiredDirection,
              );
              const angle = currentDirection.angleTo(desiredDirection);
              if (angle > maxCorrectionAngle) {
                correctionQuaternion.slerp(
                  identity,
                  1 - maxCorrectionAngle / angle,
                );
              }
              bone.getWorldQuaternion(ikWorldQuaternion);
              const localCorrection = ikLocalDelta
                .copy(ikWorldQuaternion)
                .invert()
                .multiply(correctionQuaternion)
                .multiply(ikWorldQuaternion);
              bone.quaternion.multiply(localCorrection);
              bone.updateWorldMatrix(true, true);
              resolved += 1;
            }
          }
          return { unresolved, resolved };
        };
        const render = (frameTime = performance.now()) => {
          animationFrame = window.requestAnimationFrame(render);
          if (frameTime - lastRenderedFrameAt < 1000 / 30) return;
          lastRenderedFrameAt = frameTime;
          let collisionAdjusted = false;
          const deltaSeconds = Math.min(
            0.05,
            Math.max(0, (frameTime - lastRenderTime) / 1000),
          );
          lastRenderTime = frameTime;
          controls.update();
          const activeCameraEntity = camerasRef.current.find(
            (candidate) => candidate.id === activeCameraIdRef.current,
          );
          const activeCamera = activeCameraEntity
            ? resolveStageCameraWorld(
                activeCameraEntity,
                camerasRef.current,
              )
            : undefined;
          let firstPersonActive = false;
          if (activeCamera?.bindToHeadOf) {
            const boundModel = modelsRef.current.get(
              activeCamera.bindToHeadOf,
            );
            let headBone: import('three').Bone | undefined;
            boundModel?.traverse((object) => {
              const bone = object as import('three').Bone;
              if (
                bone.isBone &&
                /head/i.test(`${bone.name} ${boundModel.name}`)
              ) {
                headBone = bone;
                return;
              }
            });
            if (boundModel && headBone) {
              headBone.getWorldPosition(firstPersonPosition);
              headBone.getWorldQuaternion(firstPersonQuaternion);
              firstPersonDirection
                .set(0, 0, 1)
                .applyQuaternion(firstPersonQuaternion)
                .normalize();
              camera.position.copy(firstPersonPosition);
              camera.position.y += 0.12;
              controls.target
                .copy(firstPersonPosition)
                .addScaledVector(firstPersonDirection, 2);
              camera.lookAt(controls.target);
              firstPersonActive = true;
            }
          }
          const constraint = firstPersonActive
            ? undefined
            : activeCamera?.constraint;
          const constraintType =
            constraint?.type ?? (constraint ? 'follow' : undefined);
          const shouldApplyConstraint =
            activeCamera &&
            !firstPersonActive &&
            constraint &&
            !playingRef.current &&
            !followSuspendedRef.current &&
            !activeCamera.locked;
          if (
            shouldApplyConstraint &&
            constraintType === 'follow'
          ) {
            const followConstraint = constraint as FollowCameraConstraint;
            const followedModel = modelsRef.current.get(
              followConstraint.assetId,
            );
            if (!followedModel) {
              renderer.render(scene, camera);
              return;
            }
            const factor = Math.max(
              0.01,
              Math.min(
                1,
                1 - Math.exp(-followConstraint.damping * 0.016),
              ),
            );
            followedModel.getWorldPosition(followPosition);
            followPosition
              .add(
                followOffset.set(
                  followConstraint.offset.x,
                  followConstraint.offset.y,
                  followConstraint.offset.z,
                ),
              );
            followedModel.getWorldPosition(followTarget);
            camera.position.lerp(followPosition, factor);
            controls.target.lerp(followTarget, factor);
            if (followConstraint.lookAtTarget) {
              camera.lookAt(controls.target);
            }
          } else if (
            shouldApplyConstraint &&
            constraintType === 'look-at'
          ) {
            const lookAtConstraint = constraint as LookAtCameraConstraint;
            const targetModel = modelsRef.current.get(
              lookAtConstraint.assetId,
            );
            if (targetModel) {
              const factor = Math.max(
                0.01,
                Math.min(
                  1,
                  1 - Math.exp(-lookAtConstraint.damping * 0.016),
                ),
              );
              targetModel.getWorldPosition(followTarget);
              controls.target.lerp(followTarget, factor);
              camera.lookAt(controls.target);
            }
          } else if (
            shouldApplyConstraint &&
            constraintType === 'rail'
          ) {
            const railConstraint = constraint as RailCameraConstraint;
            if (railConstraint.points.length >= 2) {
              const cameraId = activeCamera!.id;
              const currentProgress =
                railProgressRef.current.get(cameraId) ?? 0;
              let nextProgress =
                currentProgress +
                Math.max(0, railConstraint.speed) * deltaSeconds;
              if (railConstraint.loop) {
                nextProgress %= 1;
              } else {
                nextProgress = Math.min(1, nextProgress);
              }
              railProgressRef.current.set(cameraId, nextProgress);
              sampleRailPoint(railConstraint, nextProgress, railPosition);
              sampleRailPoint(
                railConstraint,
                railConstraint.loop
                  ? (nextProgress + 0.02) % 1
                  : Math.min(1, nextProgress + 0.02),
                railLookAhead,
              );
              if (railConstraint.avoidCollisions) {
                const collisionRadius = Math.max(
                  0.05,
                  railConstraint.collisionRadius ?? 0.25,
                );
                let resolvedByRaycast = false;
                if ((railConstraint.collisionMode ?? 'raycast') === 'raycast') {
                  const previousPosition =
                    railPreviousPositionRef.current.get(cameraId);
                  if (previousPosition) {
                    railPreviousPosition.copy(previousPosition);
                    railDirection
                      .copy(railPosition)
                      .sub(railPreviousPosition);
                    const travelDistance = railDirection.length();
                    if (travelDistance > 0.001) {
                      railRaycaster.set(
                        railPreviousPosition,
                        railDirection.normalize(),
                      );
                      railRaycaster.far = travelDistance + collisionRadius;
                      let nearestHit: import('three').Intersection | null = null;
                      for (const model of modelsRef.current.values()) {
                        for (const hit of railRaycaster.intersectObject(
                          model,
                          true,
                        )) {
                          if (!nearestHit || hit.distance < nearestHit.distance) {
                            nearestHit = hit;
                          }
                        }
                      }
                      if (nearestHit && nearestHit.distance <= travelDistance) {
                        const safeDistance = Math.max(
                          0,
                          nearestHit.distance - collisionRadius,
                        );
                        railPosition
                          .copy(railPreviousPosition)
                          .addScaledVector(
                            railDirection,
                            safeDistance,
                          );
                        collisionAdjusted = true;
                        resolvedByRaycast = true;
                      }
                    }
                  }
                }
                if (!resolvedByRaycast) {
                  for (const model of modelsRef.current.values()) {
                    collisionBox.setFromObject(model);
                    collisionBox.expandByScalar(collisionRadius);
                    if (collisionBox.containsPoint(railPosition)) {
                      railPosition.y = collisionBox.max.y + collisionRadius;
                      collisionAdjusted = true;
                    }
                  }
                }
              }
              railPreviousPositionRef.current.set(
                cameraId,
                railPosition.clone(),
              );
              camera.position.copy(railPosition);
              const railTargetModel = railConstraint.lookAtAssetId
                ? modelsRef.current.get(railConstraint.lookAtAssetId)
                : undefined;
              if (railTargetModel) {
                railTargetModel.getWorldPosition(followTarget);
                controls.target.copy(followTarget);
              } else {
                controls.target.copy(railLookAhead);
              }
              camera.lookAt(controls.target);
            }
          }
          for (const model of modelsRef.current.values()) {
            const bones =
              (model.userData.stageBones as
                | import('three').Bone[]
                | undefined) ?? [];
            for (const bone of bones) {
              const preIkQuaternion = bone.userData
                .stageIkPreQuaternion as
                | import('three').Quaternion
                | undefined;
              if (preIkQuaternion) bone.quaternion.copy(preIkQuaternion);
            }
          }
          for (const mixer of animationMixersRef.current.values()) {
            mixer.update(deltaSeconds);
          }
          let appliedBonePoseCount = 0;
          for (const [assetId, model] of modelsRef.current) {
            const bones =
              (model.userData.stageBones as
                | import('three').Bone[]
                | undefined) ?? [];
            const poses = bonePosesRef.current?.[assetId];
            if (!poses) continue;
            for (const bone of bones) {
              if (bone.userData.stagePoseDirty) continue;
              const pose = poses[bone.name];
              if (!pose) continue;
              const base = bone.userData.stageBaseRotation as
                | { x: number; y: number; z: number }
                | undefined;
              bone.rotation.set(
                (base?.x ?? 0) + pose.rotationX,
                (base?.y ?? 0) + pose.rotationY,
                (base?.z ?? 0) + pose.rotationZ,
              );
              appliedBonePoseCount += 1;
            }
          }
          let activeIkConstraintCount = 0;
          let activeFootPlantCount = 0;
          let activeIkCollisionConstraintCount = 0;
          let ikSelfCollisionCount = 0;
          let ikSelfCollisionResolvedCount = 0;
          let ikError = 0;
          for (const [assetId, model] of modelsRef.current) {
            const constraints =
              ikConstraintsRef.current?.[assetId]?.filter(
                (constraint) => constraint.enabled,
              ) ?? [];
            if (constraints.length === 0) continue;
            const bones =
              (model.userData.stageBones as
                | import('three').Bone[]
                | undefined) ?? [];
            const boneByName = new Map(
              bones.map((bone) => [bone.name, bone] as const),
            );
            for (const constraint of constraints) {
              const endBone = boneByName.get(constraint.boneName);
              if (!endBone) continue;
              const chain: import('three').Bone[] = [endBone];
              let parent = endBone.parent;
              for (
                let index = 1;
                index < Math.max(2, Math.min(12, constraint.chainLength));
                index += 1
              ) {
                const parentBone = parent as import('three').Bone | null;
                if (!parentBone?.isBone) break;
                chain.push(parentBone);
                parent = parentBone.parent;
              }
              if (chain.length < 2) continue;
              model.updateMatrixWorld(true);
              for (const bone of chain) {
                bone.userData.stageIkPreQuaternion =
                  bone.quaternion.clone();
              }
              const target = new THREE.Vector3(
                constraint.target.x,
                constraint.footPlant
                  ? (constraint.plantedY ?? 0)
                  : constraint.target.y,
                constraint.target.z,
              );
              for (
                let iteration = 0;
                iteration <
                Math.max(1, Math.min(30, constraint.iterations));
                iteration += 1
              ) {
                for (let jointIndex = 1; jointIndex < chain.length; jointIndex += 1) {
                  const joint = chain[jointIndex];
                  endBone.getWorldPosition(ikEndPosition);
                  joint.getWorldPosition(ikJointPosition);
                  ikToEnd.copy(ikEndPosition).sub(ikJointPosition);
                  ikToTarget.copy(target).sub(ikJointPosition);
                  if (
                    ikToEnd.lengthSq() < 1e-8 ||
                    ikToTarget.lengthSq() < 1e-8
                  ) {
                    continue;
                  }
                  ikDeltaQuaternion.setFromUnitVectors(
                    ikToEnd.normalize(),
                    ikToTarget.normalize(),
                  );
                  joint.getWorldQuaternion(ikWorldQuaternion);
                  ikLocalDelta
                    .copy(ikWorldQuaternion)
                    .invert()
                    .multiply(ikDeltaQuaternion)
                    .multiply(ikWorldQuaternion);
                  joint.quaternion.multiply(ikLocalDelta);
                  if (constraint.jointLimits) {
                    const base = joint.userData.stageBaseRotation as
                      | { x: number; y: number; z: number }
                      | undefined;
                    const degreesToRadians = Math.PI / 180;
                    joint.rotation.x = Math.max(
                      (base?.x ?? 0) +
                        constraint.jointLimits.x.min * degreesToRadians,
                      Math.min(
                        (base?.x ?? 0) +
                          constraint.jointLimits.x.max * degreesToRadians,
                        joint.rotation.x,
                      ),
                    );
                    joint.rotation.y = Math.max(
                      (base?.y ?? 0) +
                        constraint.jointLimits.y.min * degreesToRadians,
                      Math.min(
                        (base?.y ?? 0) +
                          constraint.jointLimits.y.max * degreesToRadians,
                        joint.rotation.y,
                      ),
                    );
                    joint.rotation.z = Math.max(
                      (base?.z ?? 0) +
                        constraint.jointLimits.z.min * degreesToRadians,
                      Math.min(
                        (base?.z ?? 0) +
                          constraint.jointLimits.z.max * degreesToRadians,
                        joint.rotation.z,
                      ),
                    );
                  }
                  joint.updateWorldMatrix(true, true);
                }
              }
              if (constraint.poleTarget && chain.length >= 3) {
                const root = chain[chain.length - 1];
                const middle = chain[chain.length - 2];
                root.getWorldPosition(ikRootPosition);
                endBone.getWorldPosition(ikEndWorldPosition);
                middle.getWorldPosition(ikMiddlePosition);
                ikPolePosition.set(
                  constraint.poleTarget.x,
                  constraint.poleTarget.y,
                  constraint.poleTarget.z,
                );
                ikPoleAxis
                  .copy(ikEndWorldPosition)
                  .sub(ikRootPosition)
                  .normalize();
                ikPoleCurrent.copy(ikMiddlePosition).sub(ikRootPosition);
                ikPoleCurrent.addScaledVector(
                  ikPoleAxis,
                  -ikPoleCurrent.dot(ikPoleAxis),
                );
                ikPoleDesired.copy(ikPolePosition).sub(ikRootPosition);
                ikPoleDesired.addScaledVector(
                  ikPoleAxis,
                  -ikPoleDesired.dot(ikPoleAxis),
                );
                if (
                  ikPoleCurrent.lengthSq() > 1e-8 &&
                  ikPoleDesired.lengthSq() > 1e-8
                ) {
                  ikPoleCurrent.normalize();
                  ikPoleDesired.normalize();
                  ikPoleCross
                    .copy(ikPoleCurrent)
                    .cross(ikPoleDesired);
                  const angle = Math.atan2(
                    ikPoleAxis.dot(ikPoleCross),
                    ikPoleCurrent.dot(ikPoleDesired),
                  );
                  ikPoleQuaternion.setFromAxisAngle(
                    ikPoleAxis,
                    angle * 0.5,
                  );
                  root.getWorldQuaternion(ikPoleWorldQuaternion);
                  ikPoleLocalQuaternion
                    .copy(ikPoleWorldQuaternion)
                    .invert()
                    .multiply(ikPoleQuaternion)
                    .multiply(ikPoleWorldQuaternion);
                  root.quaternion.multiply(ikPoleLocalQuaternion);
                  root.updateWorldMatrix(true, true);
                }
              }
              if (constraint.collisionAvoidance) {
                const collisionResult = resolveIkSelfCollisions(
                  model,
                  chain,
                  Math.max(0.01, Math.min(1, constraint.collisionRadius ?? 0.12)),
                  constraint.collisionIterations ?? 2,
                );
                ikSelfCollisionCount += collisionResult.unresolved;
                ikSelfCollisionResolvedCount += collisionResult.resolved;
                activeIkCollisionConstraintCount += 1;
              }
              endBone.getWorldPosition(ikEndPosition);
              ikError = Math.max(
                ikError,
                ikEndPosition.distanceTo(target),
              );
              activeIkConstraintCount += 1;
              if (constraint.footPlant) activeFootPlantCount += 1;
            }
          }
          if (frameTime - lastTelemetryAt >= 100) {
            lastTelemetryAt = frameTime;
            container.dataset.stageAnimationTimes = Array.from(
              animationMixersRef.current.entries(),
            )
              .map(([assetId, mixer]) => `${assetId}:${mixer.time.toFixed(3)}`)
              .join('|');
            container.dataset.stageAnimationBlend = Array.from(
              modelsRef.current.entries(),
            )
              .map(([assetId, model]) => {
                const primary = model.userData
                  .currentAnimationAction as
                  | import('three').AnimationAction
                  | undefined;
                const secondary = model.userData
                  .currentSecondaryAnimationAction as
                  | import('three').AnimationAction
                  | undefined;
                if (!primary) return '';
                return `${assetId}:${primary
                  .getEffectiveWeight()
                  .toFixed(2)},${(
                  secondary?.getEffectiveWeight() ?? 0
                ).toFixed(2)}`;
              })
              .filter(Boolean)
              .join('|');
            container.dataset.stageBonePoseCount =
              String(appliedBonePoseCount);
            const sequencePlayback = sequencePlaybackRef.current;
            container.dataset.stageAnimationSequence = sequencePlayback
              ? `${sequencePlayback.assetId}:${sequencePlayback.stepIndex}:${
                  sequencePlayback.completed ? 'completed' : 'playing'
                }`
              : '';
            container.dataset.stageIkConstraintCount =
              String(activeIkConstraintCount);
            container.dataset.stageIkFootPlantCount =
              String(activeFootPlantCount);
            container.dataset.stageIkCollisionConstraintCount = String(
              activeIkCollisionConstraintCount,
            );
            container.dataset.stageIkSelfCollisionCount = String(
              ikSelfCollisionCount,
            );
            container.dataset.stageIkSelfCollisionResolvedCount = String(
              ikSelfCollisionResolvedCount,
            );
            container.dataset.stageIkError = ikError.toFixed(4);
            container.dataset.stageCameraPosition = [
              camera.position.x,
              camera.position.y,
              camera.position.z,
            ]
              .map((value) => value.toFixed(3))
              .join(',');
            container.dataset.stageCameraTarget = [
              controls.target.x,
              controls.target.y,
              controls.target.z,
            ]
              .map((value) => value.toFixed(3))
              .join(',');
            container.dataset.stageCameraConstraint =
              constraintType ?? '';
            container.dataset.stageCameraFirstPerson =
              firstPersonActive && activeCamera?.bindToHeadOf
                ? activeCamera.bindToHeadOf
                : '';
            container.dataset.stageCameraFollow =
              constraintType === 'follow'
                ? (constraint as FollowCameraConstraint).assetId
                : '';
            container.dataset.stageCameraRailProgress =
              constraintType === 'rail' && activeCamera
                ? (
                    railProgressRef.current.get(activeCamera.id) ?? 0
                  ).toFixed(3)
                : '';
            container.dataset.stageCameraCollisionAdjusted =
              collisionAdjusted ? 'true' : 'false';
            container.dataset.stageCameraCollisionMode =
              constraintType === 'rail'
                ? ((constraint as RailCameraConstraint).collisionMode ??
                  'raycast')
                : '';
            container.dataset.stageCameraCollisionRadius =
              constraintType === 'rail'
                ? String(
                    (constraint as RailCameraConstraint).collisionRadius ??
                      0.25,
                  )
                : '';
          }
          const pipCanvas = mainCameraPipCanvasRef.current;
          const mainCameraEntity = camerasRef.current.find(
            (candidate) => candidate.id === mainCameraIdRef.current,
          );
          if (pipCanvas && mainCameraEntity && mainCameraPipVisibleRef.current) {
            let pipRenderer = mainCameraPipRendererRef.current;
            if (!pipRenderer) {
              pipRenderer = new THREE.WebGLRenderer({
                canvas: pipCanvas,
                alpha: true,
                antialias: true,
                preserveDrawingBuffer: true,
              });
              pipRenderer.outputColorSpace = THREE.SRGBColorSpace;
              pipRenderer.setClearColor(0x111113, 0.92);
              pipRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
              mainCameraPipRendererRef.current = pipRenderer;
            }
            const pipWidth = Math.max(1, pipCanvas.clientWidth);
            const pipHeight = Math.max(1, pipCanvas.clientHeight);
            if (
              pipCanvas.width !==
                Math.round(pipWidth * Math.min(window.devicePixelRatio, 2)) ||
              pipCanvas.height !==
                Math.round(pipHeight * Math.min(window.devicePixelRatio, 2))
            ) {
              pipRenderer.setSize(pipWidth, pipHeight, false);
            }
            const mainWorld = resolveStageCameraWorld(
              mainCameraEntity,
              camerasRef.current,
            );
            mainCameraPipCamera.fov = mainCameraEntity.fov;
            mainCameraPipCamera.aspect = pipWidth / pipHeight;
            mainCameraPipCamera.updateProjectionMatrix();
            mainCameraPipCamera.position.set(
              mainWorld.position.x,
              mainWorld.position.y,
              mainWorld.position.z,
            );
            mainCameraPipCamera.lookAt(
              mainWorld.target.x,
              mainWorld.target.y,
              mainWorld.target.z,
            );
            const pipGridVisible = gridRef.current?.visible;
            const pipHelper = transformControlsRef.current?.getHelper();
            const pipHelperVisible = pipHelper?.visible;
            if (gridRef.current) gridRef.current.visible = false;
            if (pipHelper) pipHelper.visible = false;
            pipRenderer.render(scene, mainCameraPipCamera);
            if (gridRef.current && typeof pipGridVisible === 'boolean') {
              gridRef.current.visible = pipGridVisible;
            }
            if (pipHelper && typeof pipHelperVisible === 'boolean') {
              pipHelper.visible = pipHelperVisible;
            }
          }
          renderer.render(scene, camera);
        };
        render();

        const previousCleanup = cleanup;
        cleanup = () => {
          window.cancelAnimationFrame(animationFrame);
          observer.disconnect();
          previousCleanup();
            modelsRef.current.clear();
        };

        function throwIfCancelled() {
          if (cancelled) throw new Error('Preview closed');
        }
      } catch (cause) {
        if (cancelled) return;
        setLoading(false);
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    })();

    return () => {
      cancelled = true;
      setLoading(false);
      cleanup();
    };
  }, [assetSignature, mode, open]);

  useEffect(() => {
    let appliedCount = 0;
    for (const mannequin of mannequins) {
      const model = modelsRef.current.get(mannequin.id);
      if (model?.userData.stageMannequin) {
        applyStageMannequinAppearance(model, mannequin);
        appliedCount += 1;
      }
    }
    const container = containerRef.current;
    if (container) {
      container.dataset.stageMannequinCount = String(mannequins.length);
      container.dataset.stageMannequinApplied = String(appliedCount);
      container.dataset.stageMannequinColors = mannequins
        .map((mannequin) => `${mannequin.id}:${mannequin.color}`)
        .join(',');
      container.dataset.stageMannequinPoses = mannequins
        .map((mannequin) => `${mannequin.id}:${mannequin.posePreset ?? ''}`)
        .join(',');
    }
  }, [
    assetSignature,
    loading,
    mannequinAppearanceSignature,
    mannequins,
  ]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || loading) return;
    for (const [assetId, model] of modelsRef.current) {
      const parentId = objectParents[assetId];
      const parent =
        parentId &&
        stageObjectCanUseParent(assetId, parentId, objectParents)
          ? modelsRef.current.get(parentId)
          : undefined;
      const targetParent = parent ?? scene;
      if (model.parent !== targetParent) targetParent.add(model);
    }
  }, [assetSignature, loading, objectParents]);

  useEffect(() => {
    const transformControls = transformControlsRef.current;
    if (!transformControls) return;
    const ids = selectedAssetIds.filter((id) => modelsRef.current.has(id));
    if (mode === 'stage' && showGizmo) {
      if (poseMode && ids.length === 1) {
        const model = modelsRef.current.get(ids[0]);
        const bone = (
          (model?.userData.stageBones as import('three').Bone[] | undefined) ??
          []
        ).find((candidate) => candidate.name === poseBoneName);
        clearSelectionPivot();
        setGroupTransformReady(false);
        if (bone) transformControls.attach(bone);
        else transformControls.detach();
        return;
      }
      if (ids.length > 1) {
        const pivot = prepareSelectionPivot();
        if (pivot) {
          transformControls.attach(pivot);
          setGroupTransformReady(true);
          return;
        }
      }
      const model = ids[0] ? modelsRef.current.get(ids[0]) : undefined;
      clearSelectionPivot();
      setGroupTransformReady(false);
      if (model) transformControls.attach(model);
      else transformControls.detach();
      return;
    }
    clearSelectionPivot();
    setGroupTransformReady(false);
    transformControls.detach();
  }, [
    assetSignature,
    loading,
    mode,
    objectParents,
    poseBoneName,
    poseMode,
    selectedAssetIds,
    showGizmo,
  ]);

  useEffect(() => {
    transformControlsRef.current?.setMode(gizmoMode);
  }, [gizmoMode]);

  useEffect(() => {
    transformControlsRef.current?.setSpace(selectedGizmoSpace);
    const container = containerRef.current;
    if (container) container.dataset.stageGizmoSpace = selectedGizmoSpace;
  }, [selectedGizmoSpace]);

  useEffect(() => {
    const transformControls = transformControlsRef.current;
    if (!transformControls) return;
    transformControls.setTranslationSnap(
      effectiveSnapSettings.enabled
        ? effectiveSnapSettings.translation
        : null,
    );
    transformControls.setRotationSnap(
      effectiveSnapSettings.enabled
        ? (effectiveSnapSettings.rotationDegrees * Math.PI) / 180
        : null,
    );
    transformControls.setScaleSnap(
      effectiveSnapSettings.enabled ? effectiveSnapSettings.scale : null,
    );
    const container = containerRef.current;
    if (container) {
      container.dataset.stageSnapEnabled = String(
        effectiveSnapSettings.enabled,
      );
      container.dataset.stageSnapTranslation = String(
        effectiveSnapSettings.translation,
      );
      container.dataset.stageSnapRotation = String(
        effectiveSnapSettings.rotationDegrees,
      );
      container.dataset.stageSnapScale = String(effectiveSnapSettings.scale);
    }
  }, [
    effectiveSnapSettings.enabled,
    effectiveSnapSettings.rotationDegrees,
    effectiveSnapSettings.scale,
    effectiveSnapSettings.translation,
  ]);

  useEffect(() => {
    if (loading) return;
    const THREE = threeRef.current;
    if (!THREE) return;
    for (const [assetId, mixer] of animationMixersRef.current) {
      const model = modelsRef.current.get(assetId);
      const clips =
        (model?.userData.stageAnimationClips as
          | import('three').AnimationClip[]
          | undefined) ?? [];
      if (clips.length === 0) continue;
      const state: CanvasStageAnimationClipState =
        animationClips[assetId] ?? {
          clipIndex: 0,
          speed: 1,
          loop: true,
          playing: false,
        };
      const clipIndex = Math.max(
        0,
        Math.min(clips.length - 1, Math.floor(state.clipIndex)),
      );
      const secondaryClipIndex =
        typeof state.secondaryClipIndex === 'number' &&
        state.secondaryClipIndex >= 0 &&
        state.secondaryClipIndex < clips.length &&
        state.secondaryClipIndex !== clipIndex
          ? state.secondaryClipIndex
          : null;
      const blendWeight =
        secondaryClipIndex === null
          ? 0
          : Math.max(0, Math.min(1, state.blendWeight ?? 0.5));
      const action = mixer.clipAction(clips[clipIndex]);
      const previousAction = model?.userData
        .currentAnimationAction as import('three').AnimationAction | undefined;
      if (previousAction && previousAction !== action) {
        previousAction.stop();
      }
      if (previousAction !== action) {
        action.reset();
        action.play();
      }
      action.setLoop(
        state.loop
          ? THREE.LoopRepeat
          : THREE.LoopOnce,
        state.loop ? Number.POSITIVE_INFINITY : 1,
      );
      action.clampWhenFinished = !state.loop;
      action.timeScale = Math.max(0.05, Math.min(8, state.speed));
      action.paused = !state.playing;
      action.setEffectiveWeight(1 - blendWeight);
      const secondaryAction =
        secondaryClipIndex === null
          ? undefined
          : mixer.clipAction(clips[secondaryClipIndex]);
      const previousSecondaryAction = model?.userData
        .currentSecondaryAnimationAction as
        | import('three').AnimationAction
        | undefined;
      if (
        previousSecondaryAction &&
        previousSecondaryAction !== secondaryAction
      ) {
        previousSecondaryAction.stop();
      }
      if (secondaryAction) {
        if (previousSecondaryAction !== secondaryAction) {
          secondaryAction.reset();
          secondaryAction.play();
        }
        secondaryAction.setLoop(
          state.loop ? THREE.LoopRepeat : THREE.LoopOnce,
          state.loop ? Number.POSITIVE_INFINITY : 1,
        );
        secondaryAction.clampWhenFinished = !state.loop;
        secondaryAction.timeScale = Math.max(0.05, Math.min(8, state.speed));
        secondaryAction.paused = !state.playing;
        secondaryAction.setEffectiveWeight(blendWeight);
      }
      if (model) {
        model.userData.currentAnimationAction = action;
        model.userData.currentSecondaryAnimationAction = secondaryAction;
      }
      mixer.update(0);
    }
  }, [animationClips, assetSignature, loading]);

  useEffect(() => {
    if (gridRef.current) gridRef.current.visible = showGrid;
  }, [showGrid]);

  useEffect(() => {
    if (!open || mode !== 'stage') return;
    const handleStageShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        if (event.key === 'Escape') {
          if (poseModeRef.current) {
            setPoseMode(false);
            setPoseBoneName('');
            setGizmoMode('translate');
          } else {
            onClose();
          }
        }
        return;
      }
      if (event.key === 'Escape') {
        if (poseModeRef.current) {
          setPoseMode(false);
          setPoseBoneName('');
          setGizmoMode('translate');
        } else {
          onClose();
        }
        return;
      }
      if (event.code === 'Space' && selectedGizmoObjectId) {
        event.preventDefault();
        if (!showGizmo) {
          setShowGizmo(true);
          setGizmoMode('translate');
          return;
        }
        setGizmoMode((current) =>
          current === 'translate'
            ? 'rotate'
            : current === 'rotate'
              ? 'scale'
              : 'translate',
        );
        return;
      }
      if (event.key.toLowerCase() === 'v' && showGizmo) {
        event.preventDefault();
        toggleStageGizmoSpace();
      }
    };
    window.addEventListener('keydown', handleStageShortcut);
    return () => window.removeEventListener('keydown', handleStageShortcut);
  }, [
    gizmoMode,
    mode,
    onClose,
    open,
    poseMode,
    selectedGizmoObjectId,
    showGizmo,
    toggleStageGizmoSpace,
  ]);

  useEffect(() => {
    return () => {
      if (playbackFrameRef.current !== null) {
        window.cancelAnimationFrame(playbackFrameRef.current);
      }
      if (sequenceTimerRef.current !== null) {
        window.clearTimeout(sequenceTimerRef.current);
      }
      sequencePlaybackRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (playbackFrameRef.current !== null) {
      window.cancelAnimationFrame(playbackFrameRef.current);
      playbackFrameRef.current = null;
    }
    setPlaying(false);
    setTimelineTime(0);
    setSelectedKeyframeId(null);
  }, [selectedCameraId]);

  useEffect(() => {
    if (playbackFrameRef.current !== null) {
      window.cancelAnimationFrame(playbackFrameRef.current);
      playbackFrameRef.current = null;
    }
    setPlaying(false);
    setTimelineTime(0);
    setSelectedKeyframeId(null);
  }, [selectedAssetIds]);

  const persistedBackgroundAsset = background?.assetId
    ? assets.find(
        (item) =>
          item.id === background.assetId && item.kind === 'image',
      )
    : undefined;
  const effectiveBackground = background ?? localBackground?.value;
  const backgroundAsset =
    persistedBackgroundAsset ??
    (localBackground &&
    effectiveBackground?.assetId === localBackground.asset.id
      ? localBackground.asset
      : undefined);
  const selectedModel = selectedAssetId
    ? modelsRef.current.get(selectedAssetId)
    : undefined;
  const selectedTransform = selectedAssetId
    ? transforms[selectedAssetId] ?? {
        x: selectedModel?.position.x ?? 0,
        y: selectedModel?.position.y ?? 0,
        z: selectedModel?.position.z ?? 0,
        scale: selectedModel?.scale.x ?? 1,
        rotationX: selectedModel?.rotation.x ?? 0,
        rotationY: selectedModel?.rotation.y ?? 0,
        rotationZ: selectedModel?.rotation.z ?? 0,
        visible: selectedModel?.visible ?? true,
      }
    : null;
  const selectedMannequin = selectedAssetId
    ? mannequins.find((mannequin) => mannequin.id === selectedAssetId)
    : undefined;
  const posePresets = {
    ...STAGE_POSE_PRESETS,
    ...customPosePresets,
  };
  const updateMannequin = (
    assetId: string,
    patch: Partial<CanvasStageMannequin>,
  ) => {
    onMannequinsChange?.(
      mannequins.map((mannequin) =>
        mannequin.id === assetId ? { ...mannequin, ...patch } : mannequin,
      ),
    );
  };
  const addMannequin = () => {
    const id = createId('mannequin');
    const mannequin = createStageMannequin(id, mannequins.length);
    onMannequinsChange?.([...mannequins, mannequin]);
    onTransformChange?.(id, {
      x: mannequins.length * 1.4,
      y: 0,
      z: 0,
      scale: 1,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      visible: true,
    });
    setSelectedCameraId(null);
    setSelectedAssetId(id);
    setSelectedAssetIds([id]);
    setActivePanel('inspector');
  };
  const applyPosePreset = (presetId: string) => {
    const preset = posePresets[presetId];
    if (!selectedMannequin || !preset) return;
    updateMannequin(selectedMannequin.id, {
      posePreset: presetId,
      boneRotations: cloneStagePoseRotations(preset.boneRotations),
    });
  };
  const addCustomPosePreset = () => {
    if (!selectedMannequin) return;
    const id = createId('pose');
    const label = `自定义姿势 ${Object.keys(customPosePresets).length + 1}`;
    onCustomPosePresetsChange?.({
      ...customPosePresets,
      [id]: {
        label,
        boneRotations: cloneStagePoseRotations(
          selectedMannequin.boneRotations,
        ),
      },
    });
    updateMannequin(selectedMannequin.id, {
      posePreset: id,
      boneRotations: cloneStagePoseRotations(selectedMannequin.boneRotations),
    });
    setEditingPosePresetId(id);
    setEditingPosePresetLabel(label);
  };
  const commitCustomPosePresetLabel = (presetId: string) => {
    const preset = customPosePresets[presetId];
    if (!preset) return;
    onCustomPosePresetsChange?.({
      ...customPosePresets,
      [presetId]: {
        ...preset,
        label: editingPosePresetLabel.trim() || preset.label,
      },
    });
    setEditingPosePresetId(null);
    setEditingPosePresetLabel('');
  };
  const deleteCustomPosePreset = (presetId: string) => {
    if (!customPosePresets[presetId]) return;
    const nextPresets = { ...customPosePresets };
    delete nextPresets[presetId];
    onCustomPosePresetsChange?.(nextPresets);
    if (selectedMannequin?.posePreset === presetId) {
      updateMannequin(selectedMannequin.id, { posePreset: undefined });
    }
    if (editingPosePresetId === presetId) {
      setEditingPosePresetId(null);
      setEditingPosePresetLabel('');
    }
  };
  const selectedClipOptions = selectedAssetId
    ? clipMetadata[selectedAssetId] ?? []
    : [];
  const selectedAnimationClipState: CanvasStageAnimationClipState =
    selectedAssetId
      ? animationClips[selectedAssetId] ?? {
          clipIndex: 0,
          speed: 1,
          loop: true,
          playing: false,
        }
      : {
          clipIndex: 0,
          speed: 1,
          loop: true,
          playing: false,
        };
  const selectedAnimationSequence = normalizeAnimationSequence(
    selectedAnimationClipState.sequence,
    selectedClipOptions.length,
  );
  const selectedSequencePlayback =
    sequencePlayback?.assetId === selectedAssetId
      ? sequencePlayback
      : null;
  const sequencePlaying = Boolean(
    selectedSequencePlayback && !selectedSequencePlayback.completed,
  );
  const selectedBoneOptions = selectedAssetId
    ? boneMetadata[selectedAssetId] ?? []
    : [];
  const effectiveSelectedBoneName =
    selectedBoneOptions.some((bone) => bone.name === selectedBoneName)
      ? selectedBoneName
      : (selectedBoneOptions[0]?.name ?? '');
  const selectedBonePose: CanvasStageBonePose =
    selectedAssetId && effectiveSelectedBoneName
      ? bonePoses[selectedAssetId]?.[effectiveSelectedBoneName] ?? {
          rotationX: 0,
          rotationY: 0,
          rotationZ: 0,
        }
      : {
          rotationX: 0,
          rotationY: 0,
          rotationZ: 0,
        };
  const enterPoseMode = () => {
    if (!selectedAssetId || !effectiveSelectedBoneName) return;
    setSelectedBoneName(effectiveSelectedBoneName);
    setPoseBoneName(effectiveSelectedBoneName);
    setPoseMode(true);
    setShowGizmo(true);
    setGizmoMode('rotate');
  };
  const exitPoseMode = () => {
    setPoseMode(false);
    setPoseBoneName('');
    setGizmoMode('translate');
  };

  const updateAnimationClipState = (
    patch: Partial<CanvasStageAnimationClipState>,
  ) => {
    if (!selectedAssetId) return;
    const current =
      animationClipsRef.current[selectedAssetId] ??
      selectedAnimationClipState;
    onAnimationClipsChangeRef.current?.({
      ...animationClipsRef.current,
      [selectedAssetId]: { ...current, ...patch },
    });
  };

  const updateAnimationSequence = (
    sequence: CanvasStageAnimationSequence,
  ) => {
    if (!selectedAssetId || selectedClipOptions.length === 0) return;
    updateAnimationClipState({
      sequence: normalizeAnimationSequence(
        sequence,
        selectedClipOptions.length,
      ),
    });
  };

  const clearAnimationSequenceTimer = () => {
    if (sequenceTimerRef.current !== null) {
      window.clearTimeout(sequenceTimerRef.current);
      sequenceTimerRef.current = null;
    }
  };

  const stopAnimationSequencePlayback = () => {
    clearAnimationSequenceTimer();
    const playback = sequencePlaybackRef.current;
    sequencePlaybackRef.current = null;
    setSequencePlayback(null);
    if (playback) {
      const mixer = animationMixersRef.current.get(playback.assetId);
      mixer?.stopAllAction();
      const model = modelsRef.current.get(playback.assetId);
      if (model) {
        model.userData.currentAnimationAction = undefined;
        model.userData.currentSecondaryAnimationAction = undefined;
      }
    }
    if (containerRef.current) {
      containerRef.current.dataset.stageAnimationSequence = '';
    }
  };

  const playAnimationSequenceStep = (assetId: string, stepIndex: number) => {
    const THREE = threeRef.current;
    const model = modelsRef.current.get(assetId);
    const mixer = animationMixersRef.current.get(assetId);
    const clips =
      (model?.userData.stageAnimationClips as
        | import('three').AnimationClip[]
        | undefined) ?? [];
    const sequence = normalizeAnimationSequence(
      animationClipsRef.current[assetId]?.sequence,
      clips.length,
    );
    const step = sequence.steps[stepIndex];
    if (!THREE || !model || !mixer || !step || clips.length === 0) {
      stopAnimationSequencePlayback();
      return;
    }

    clearAnimationSequenceTimer();
    mixer.stopAllAction();
    const primaryClip = clips[step.clipIndex] ?? clips[0];
    const primary = mixer.clipAction(primaryClip);
    primary.reset();
    primary.setLoop(
      THREE.LoopRepeat,
      Math.max(1, Math.min(20, step.playLoops)),
    );
    primary.clampWhenFinished = false;
    primary.timeScale = Math.max(0.05, Math.min(8, step.speed));
    primary.enabled = true;
    primary.setEffectiveWeight(1 - (step.blendWeight ?? 0.5));
    primary.fadeIn(Math.max(0, step.fadeSeconds));
    primary.play();

    const secondaryClip =
      typeof step.secondaryClipIndex === 'number'
        ? clips[step.secondaryClipIndex]
        : undefined;
    const secondary =
      secondaryClip && secondaryClip !== primaryClip
        ? mixer.clipAction(secondaryClip)
        : undefined;
    if (secondary) {
      secondary.reset();
      secondary.setLoop(
        THREE.LoopRepeat,
        Math.max(1, Math.min(20, step.playLoops)),
      );
      secondary.clampWhenFinished = false;
      secondary.timeScale = Math.max(0.05, Math.min(8, step.speed));
      secondary.enabled = true;
      secondary.setEffectiveWeight(step.blendWeight ?? 0.5);
      secondary.fadeIn(Math.max(0, step.fadeSeconds));
      secondary.play();
    }

    model.userData.currentAnimationAction = primary;
    model.userData.currentSecondaryAnimationAction = secondary;
    const playback: AnimationSequencePlayback = {
      assetId,
      stepIndex,
      completed: false,
    };
    sequencePlaybackRef.current = playback;
    setSequencePlayback(playback);
    if (containerRef.current) {
      containerRef.current.dataset.stageAnimationSequence =
        `${assetId}:${stepIndex}:playing`;
    }

    const duration = animationSequenceStepDuration(
      step,
      clipMetadata[assetId]?.[step.clipIndex]?.duration ??
        primaryClip.duration,
    );
    sequenceTimerRef.current = window.setTimeout(() => {
      const active = sequencePlaybackRef.current;
      if (
        !active ||
        active.assetId !== assetId ||
        active.stepIndex !== stepIndex
      ) {
        return;
      }
      const currentSequence = normalizeAnimationSequence(
        animationClipsRef.current[assetId]?.sequence,
        clips.length,
      );
      const nextStepIndex = stepIndex + 1;
      if (nextStepIndex < currentSequence.steps.length) {
        playAnimationSequenceStep(assetId, nextStepIndex);
        return;
      }
      if (currentSequence.loop && currentSequence.steps.length > 0) {
        playAnimationSequenceStep(assetId, 0);
        return;
      }
      const completed = { ...active, completed: true };
      sequenceTimerRef.current = null;
      sequencePlaybackRef.current = completed;
      setSequencePlayback(completed);
      if (containerRef.current) {
        containerRef.current.dataset.stageAnimationSequence =
          `${assetId}:${stepIndex}:completed`;
      }
    }, duration * 1000);
  };

  const toggleAnimationSequencePlayback = () => {
    if (sequencePlaying) {
      stopAnimationSequencePlayback();
      return;
    }
    if (
      !selectedAssetId ||
      !selectedAnimationSequence.enabled ||
      selectedAnimationSequence.steps.length === 0
    ) {
      return;
    }
    playAnimationSequenceStep(selectedAssetId, 0);
  };

  const updateAnimationSequenceStep = (
    id: string,
    patch: Partial<CanvasStageAnimationSequence['steps'][number]>,
  ) => {
    updateAnimationSequence({
      ...selectedAnimationSequence,
      steps: selectedAnimationSequence.steps.map((step) =>
        step.id === id ? { ...step, ...patch } : step,
      ),
    });
  };

  const addAnimationSequenceStep = () => {
    const step = createAnimationSequenceStep(
      Math.min(
        Math.max(0, selectedClipOptions.length - 1),
        selectedAnimationClipState.clipIndex,
      ),
      createId('sequence-step'),
    );
    updateAnimationSequence({
      ...selectedAnimationSequence,
      enabled: true,
      steps: [...selectedAnimationSequence.steps, step],
    });
  };

  const removeAnimationSequenceStep = (id: string) => {
    updateAnimationSequence({
      ...selectedAnimationSequence,
      steps: selectedAnimationSequence.steps.filter((step) => step.id !== id),
    });
  };

  useEffect(() => {
    stopAnimationSequencePlayback();
    // Playback belongs to the previously selected asset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAssetId]);

  useEffect(() => {
    if (!open || mode !== 'stage') stopAnimationSequencePlayback();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, open]);

  const updateSelectedBonePose = (
    patch: Partial<CanvasStageBonePose>,
  ) => {
    if (!selectedAssetId || !effectiveSelectedBoneName) return;
    const assetPoses = bonePosesRef.current[selectedAssetId] ?? {};
    onBonePosesChangeRef.current?.({
      ...bonePosesRef.current,
      [selectedAssetId]: {
        ...assetPoses,
        [effectiveSelectedBoneName]: {
          ...selectedBonePose,
          ...patch,
        },
      },
    });
  };

  const selectedAssetIkConstraints = selectedAssetId
    ? ikConstraints[selectedAssetId] ?? []
    : [];
  const matchingIkConstraints = selectedAssetIkConstraints.filter(
    (constraint) =>
      constraint.boneName === effectiveSelectedBoneName &&
      (!selectedIkConstraintId ||
        constraint.id === selectedIkConstraintId),
  );
  const selectedIkConstraint =
    matchingIkConstraints[0] ?? null;

  const updateIkConstraints = (
    updater: (current: CanvasStageIkConstraint[]) => CanvasStageIkConstraint[],
  ) => {
    if (!selectedAssetId) return;
    onIkConstraintsChangeRef.current?.({
      ...ikConstraintsRef.current,
      [selectedAssetId]: updater(
        ikConstraintsRef.current[selectedAssetId] ?? [],
      ),
    });
  };

  const addIkConstraint = () => {
    if (!selectedAssetId || !effectiveSelectedBoneName) return;
    const THREE = threeRef.current;
    if (!THREE) return;
    const model = modelsRef.current.get(selectedAssetId);
    const bones =
      (model?.userData.stageBones as
        | import('three').Bone[]
        | undefined) ?? [];
    const bone = bones.find(
      (candidate) => candidate.name === effectiveSelectedBoneName,
    );
    const worldPosition = new THREE.Vector3();
    if (bone) bone.getWorldPosition(worldPosition);
    const constraint: CanvasStageIkConstraint = {
      id: createId('ik'),
      boneName: effectiveSelectedBoneName,
      target: {
        x: Number((worldPosition.x + 0.5).toFixed(3)),
        y: Number((worldPosition.y - 0.5).toFixed(3)),
        z: Number((worldPosition.z + 0.5).toFixed(3)),
      },
      chainLength: 4,
      iterations: 8,
      enabled: true,
      poleTarget: {
        x: Number(worldPosition.x.toFixed(3)),
        y: Number((worldPosition.y + 1).toFixed(3)),
        z: Number(worldPosition.z.toFixed(3)),
      },
      jointLimits: {
        x: { min: -180, max: 180 },
        y: { min: -180, max: 180 },
        z: { min: -180, max: 180 },
      },
      lockTarget: true,
      footPlant: false,
      plantedY: 0,
    };
    updateIkConstraints((current) => [...current, constraint]);
    setSelectedIkConstraintId(constraint.id);
  };

  const updateSelectedIkConstraint = (
    patch: Partial<CanvasStageIkConstraint>,
  ) => {
    if (!selectedIkConstraint) return;
    updateIkConstraints((current) =>
      current.map((constraint) =>
        constraint.id === selectedIkConstraint.id
          ? { ...constraint, ...patch }
          : constraint,
      ),
    );
  };

  const updateTransform = (patch: Partial<StageTransform>) => {
    if (!selectedAssetId || !selectedTransform) return;
    const next = { ...selectedTransform, ...patch };
    onTransformChange?.(selectedAssetId, next);
    const model = modelsRef.current.get(selectedAssetId);
    if (!model) return;
    model.position.set(next.x, next.y, next.z);
    model.scale.setScalar(next.scale);
    model.rotation.set(
      next.rotationX ?? 0,
      next.rotationY,
      next.rotationZ ?? 0,
    );
    model.visible = next.visible;
  };

  const setStageObjectParent = (
    assetId: string,
    parentId: string | null,
  ) => {
    if (
      parentId &&
      !stageObjectCanUseParent(assetId, parentId, objectParents)
    ) {
      return;
    }
    const transform = transforms?.[assetId] ?? {
      x: 0,
      y: 0,
      z: 0,
      scale: 1,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      visible: true,
    };
    const transformRecord = {
      ...(transforms ?? {}),
      [assetId]: transform,
    };
    const localized = localizeStageObjectTransform(
      assetId,
      objectParents,
      transformRecord,
      parentId,
    );
    onObjectParentsChange?.({
      ...objectParents,
      [assetId]: parentId,
    });
    onTransformChange?.(assetId, localized);
    const model = modelsRef.current.get(assetId);
    if (model) {
      model.position.set(localized.x, localized.y, localized.z);
      model.scale.setScalar(localized.scale);
      model.rotation.set(
        localized.rotationX ?? 0,
        localized.rotationY,
        localized.rotationZ ?? 0,
      );
      model.visible = localized.visible;
    }
  };

  const stageObjectName = (assetId: string, fallback: string) =>
    objectNames[assetId]?.trim() || fallback;

  const beginObjectRename = (assetId: string, fallback: string) => {
    if (!onObjectNamesChange) return;
    setRenamingObjectId(assetId);
    setObjectNameDraft(stageObjectName(assetId, fallback));
  };

  const commitObjectRename = () => {
    if (!renamingObjectId || !onObjectNamesChange) {
      setRenamingObjectId(null);
      return;
    }
    const name = objectNameDraft.trim();
    const next = { ...objectNames };
    if (name) next[renamingObjectId] = name;
    else delete next[renamingObjectId];
    onObjectNamesChange(next);
    setRenamingObjectId(null);
    setObjectNameDraft('');
  };

  const toggleObjectVisibility = (assetId: string) => {
    const transform = transforms?.[assetId] ?? {
      x: 0,
      y: 0,
      z: 0,
      scale: 1,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      visible: true,
    };
    const visible = transform.visible === false;
    onTransformChange?.(assetId, { ...transform, visible });
    const model = modelsRef.current.get(assetId);
    if (model) model.visible = visible;
  };

  const isolateStageSelection = () => {
    const selected = new Set(selectedAssetIds);
    if (selected.size === 0) return;
    for (const item of modelAssets) {
      const transform = transforms?.[item.id] ?? {
        x: 0,
        y: 0,
        z: 0,
        scale: 1,
        rotationX: 0,
        rotationY: 0,
        rotationZ: 0,
        visible: true,
      };
      const visible = selected.has(item.id);
      onTransformChange?.(item.id, { ...transform, visible });
      const model = modelsRef.current.get(item.id);
      if (model) model.visible = visible;
    }
  };

  const showAllStageObjects = () => {
    for (const item of modelAssets) {
      const transform = transforms?.[item.id] ?? {
        x: 0,
        y: 0,
        z: 0,
        scale: 1,
        rotationX: 0,
        rotationY: 0,
        rotationZ: 0,
        visible: true,
      };
      onTransformChange?.(item.id, { ...transform, visible: true });
      const model = modelsRef.current.get(item.id);
      if (model) model.visible = true;
    }
  };

  useEffect(() => {
    if (!open || mode !== 'stage' || !selectedAssetId) return;
    const handleRenameShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        event.key !== 'F2' ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }
      const item = modelAssets.find((candidate) => candidate.id === selectedAssetId);
      if (!item) return;
      event.preventDefault();
      beginObjectRename(item.id, stageObjectName(item.id, item.name));
    };
    window.addEventListener('keydown', handleRenameShortcut);
    return () => window.removeEventListener('keydown', handleRenameShortcut);
  }, [
    mode,
    modelAssets,
    objectNames,
    onObjectNamesChange,
    open,
    selectedAssetId,
  ]);

  const selectedCamera = selectedCameraId
    ? cameras.find((camera) => camera.id === selectedCameraId)
    : undefined;
  const selectedCameraConstraint = selectedCamera?.constraint;
  const selectedCameraFocalLength = selectedCamera
    ? stageCameraFocalLength(selectedCamera)
    : 0;
  const selectedCameraResolution = selectedCamera
    ? stageCameraResolution(selectedCamera)
    : { width: 1920, height: 1080 };
  const selectedCameraAspectLabel = selectedCamera
    ? stageCameraAspectLabel(selectedCamera.aspect)
    : '16:9';
  const selectedCameraConstraintType = selectedCameraConstraint
    ? selectedCameraConstraint.type ?? 'follow'
    : 'none';
  const followCameraConstraint =
    selectedCameraConstraintType === 'follow'
      ? (selectedCameraConstraint as FollowCameraConstraint)
      : null;
  const lookAtCameraConstraint =
    selectedCameraConstraintType === 'look-at'
      ? (selectedCameraConstraint as LookAtCameraConstraint)
      : null;
  const railCameraConstraint =
    selectedCameraConstraintType === 'rail'
      ? (selectedCameraConstraint as RailCameraConstraint)
      : null;
  const railSelectedPointIndex = railCameraConstraint
    ? Math.max(
        0,
        Math.min(
          Math.max(0, railCameraConstraint.points.length - 1),
          selectedRailPointIndex,
        ),
      )
    : 0;
  const railSelectedHandles = railCameraConstraint
    ? railHandlesFor(railCameraConstraint, railSelectedPointIndex)
    : null;

  const applyStageView = (view: CanvasStageView) => {
    const viewportCamera = cameraRef.current;
    const controls = orbitControlsRef.current;
    if (!viewportCamera || !controls) return;
    viewportCamera.position.set(
      view.position.x,
      view.position.y,
      view.position.z,
    );
    controls.target.set(view.target.x, view.target.y, view.target.z);
    viewportCamera.fov = view.fov;
    viewportCamera.updateProjectionMatrix();
    controls.update();
  };

  const applyCamera = (camera: CanvasStageCamera) => {
    const worldCamera = resolveStageCameraWorld(camera, cameras);
    applyStageView({
      position: worldCamera.position,
      target: worldCamera.target,
      fov: camera.fov,
    });
  };

  const updateCamera = (
    id: string,
    patch: Partial<CanvasStageCamera>,
  ) => {
    const next = cameras.map((camera) =>
      camera.id === id ? { ...camera, ...patch } : camera,
    );
    onCamerasChange?.(next, activeCameraId);
    const updated = next.find((camera) => camera.id === id);
    if (updated && selectedCameraId === id) applyCamera(updated);
  };

  const setCameraConstraint = (
    constraint: CanvasStageCameraConstraint | undefined,
  ) => {
    if (!selectedCamera) return;
    followSuspendedRef.current = false;
    if (constraint?.type === 'rail') {
      railProgressRef.current.set(selectedCamera.id, 0);
      railPreviousPositionRef.current.delete(selectedCamera.id);
    } else {
      railProgressRef.current.delete(selectedCamera.id);
      railPreviousPositionRef.current.delete(selectedCamera.id);
    }
    updateCamera(selectedCamera.id, { constraint });
  };

  const addCamera = () => {
    const viewportCamera = cameraRef.current;
    const controls = orbitControlsRef.current;
    const id = createId('camera');
    const camera: CanvasStageCamera = {
      id,
      name: `机位 ${cameras.length + 1}`,
      parentId: activeCameraId,
      position: {
        x: Number((viewportCamera?.position.x ?? 3).toFixed(3)),
        y: Number((viewportCamera?.position.y ?? 2.2).toFixed(3)),
        z: Number((viewportCamera?.position.z ?? 4).toFixed(3)),
      },
      target: {
        x: Number((controls?.target.x ?? 0).toFixed(3)),
        y: Number((controls?.target.y ?? 0.6).toFixed(3)),
        z: Number((controls?.target.z ?? 0).toFixed(3)),
      },
      fov: Number((viewportCamera?.fov ?? 42).toFixed(2)),
      aspect: Number((viewportCamera?.aspect ?? 1).toFixed(4)),
      focalLength: Number(
        stageCameraFovToFocalLength(viewportCamera?.fov ?? 42).toFixed(2),
      ),
      resolution: { width: 1920, height: 1080 },
      showName: false,
      showNameOffsetY: 0,
      showNameScale: 1,
      showNameOpacity: 0.92,
      showNameColor: '#111111',
      bindToHeadOf: null,
    };
    const next = [...cameras, camera];
    onCamerasChange?.(next, id);
    followSuspendedRef.current = false;
    setSelectedCameraId(id);
    setSelectedAssetId('');
    setSelectedAssetIds([]);
    setActivePanel('inspector');
  };

  const activateCamera = (id: string) => {
    const camera = cameras.find((candidate) => candidate.id === id);
    if (!camera) return;
    onCamerasChange?.(cameras, id);
    followSuspendedRef.current = false;
    setSelectedCameraId(id);
    setSelectedAssetId('');
    setSelectedAssetIds([]);
    applyCamera(camera);
  };

  const deleteCamera = (id: string) => {
    const next = cameras.filter((camera) => camera.id !== id);
    const nextActive =
      activeCameraId === id ? (next[0]?.id ?? null) : activeCameraId;
    onCamerasChange?.(
      next.map((camera) =>
        camera.parentId === id ? { ...camera, parentId: null } : camera,
      ),
      nextActive,
    );
    if (mainCameraId === id) onMainCameraChange?.(null);
    setSelectedCameraId(nextActive);
    if (nextActive) {
      setSelectedAssetId('');
      setSelectedAssetIds([]);
    }
  };

  const selectedAnimation: CanvasStageCameraAnimation =
    selectedCamera?.animation ?? {
      duration: DEFAULT_STAGE_ANIMATION_DURATION,
      keyframes: [],
    };
  const selectedKeyframes = sortStageKeyframes(
    selectedAnimation.keyframes,
  );
  const selectedKeyframe = selectedKeyframeId
    ? selectedKeyframes.find((keyframe) => keyframe.id === selectedKeyframeId)
    : undefined;
  const timelinePreviewView = selectedCamera
    ? sampleStageCameraAnimation(
        { ...selectedCamera, animation: selectedAnimation },
        timelineTime,
      )
    : null;
  const timelineAssetId =
    !selectedCamera && selectedAssetIds.length === 1
      ? selectedAssetIds[0]
      : null;
  const timelineModel = timelineAssetId
    ? modelsRef.current.get(timelineAssetId)
    : undefined;
  const objectBaseTransform: StageTransform | null =
    timelineAssetId && timelineModel
      ? transforms[timelineAssetId] ?? {
          x: timelineModel.position.x,
          y: timelineModel.position.y,
          z: timelineModel.position.z,
          scale: timelineModel.scale.x,
          rotationX: timelineModel.rotation.x,
          rotationY: timelineModel.rotation.y,
          rotationZ: timelineModel.rotation.z,
          visible: timelineModel.visible,
        }
      : null;
  const selectedObjectAnimation: CanvasStageObjectAnimation =
    timelineAssetId
      ? animations[timelineAssetId] ?? {
          duration: DEFAULT_STAGE_ANIMATION_DURATION,
          keyframes: [],
        }
      : {
          duration: DEFAULT_STAGE_ANIMATION_DURATION,
          keyframes: [],
        };
  const selectedObjectKeyframes = sortStageKeyframes(
    selectedObjectAnimation.keyframes,
  );
  const selectedObjectKeyframe = selectedKeyframeId
    ? selectedObjectKeyframes.find(
        (keyframe) => keyframe.id === selectedKeyframeId,
      )
    : undefined;
  const timelineDuration = selectedCamera
    ? selectedAnimation.duration
    : selectedObjectAnimation.duration;
  const activeTimelineKeyframe = selectedCamera
    ? selectedKeyframe
    : selectedObjectKeyframe;
  const activeTimelineKeyframes = selectedCamera
    ? selectedKeyframes
    : selectedObjectKeyframes;
  const timelinePreviewTransform =
    objectBaseTransform && timelineAssetId
      ? sampleStageObjectAnimation(
          objectBaseTransform,
          selectedObjectAnimation,
          timelineTime,
        )
      : null;

  const updateSelectedAnimation = (animation: CanvasStageCameraAnimation) => {
    if (!selectedCamera) return;
    updateCamera(selectedCamera.id, { animation });
  };

  const addCameraKeyframe = () => {
    const viewportCamera = cameraRef.current;
    const controls = orbitControlsRef.current;
    if (!selectedCamera || !viewportCamera || !controls) return;
    const keyframe: CanvasStageCameraKeyframe = {
      id: createId('keyframe'),
      time: Math.max(
        0,
        Math.min(selectedAnimation.duration, Number(timelineTime.toFixed(2))),
      ),
      position: {
        x: Number(viewportCamera.position.x.toFixed(3)),
        y: Number(viewportCamera.position.y.toFixed(3)),
        z: Number(viewportCamera.position.z.toFixed(3)),
      },
      target: {
        x: Number(controls.target.x.toFixed(3)),
        y: Number(controls.target.y.toFixed(3)),
        z: Number(controls.target.z.toFixed(3)),
      },
      fov: Number(viewportCamera.fov.toFixed(2)),
      easing: selectedKeyframe?.easing ?? 'ease-in-out',
    };
    const animation = upsertStageKeyframe(selectedAnimation, keyframe);
    updateSelectedAnimation(animation);
    setSelectedKeyframeId(keyframe.id);
    setTimelineTime(keyframe.time);
  };

  const updateSelectedObjectAnimation = (
    animation: CanvasStageObjectAnimation,
  ) => {
    if (!timelineAssetId) return;
    onAnimationsChangeRef.current?.({
      ...animationsRef.current,
      [timelineAssetId]: animation,
    });
  };

  const updateSnapSettings = (
    patch: Partial<CanvasStageSnapSettings>,
  ) => {
    onSnapSettingsChangeRef.current?.(
      normalizeStageSnapSettings({
        ...effectiveSnapSettings,
        ...patch,
      }),
    );
  };

  const applyObjectTransform = (transform: StageTransform) => {
    if (!timelineModel) return;
    timelineModel.position.set(transform.x, transform.y, transform.z);
    timelineModel.scale.setScalar(transform.scale);
    timelineModel.rotation.set(
      transform.rotationX ?? 0,
      transform.rotationY,
      transform.rotationZ ?? 0,
    );
    timelineModel.visible = transform.visible;
  };

  const addObjectKeyframe = () => {
    if (!timelineAssetId || !timelineModel) return;
    const keyframe: CanvasStageObjectKeyframe = {
      id: createId('keyframe'),
      time: Math.max(
        0,
        Math.min(
          selectedObjectAnimation.duration,
          Number(timelineTime.toFixed(2)),
        ),
      ),
      transform: {
        x: Number(timelineModel.position.x.toFixed(3)),
        y: Number(timelineModel.position.y.toFixed(3)),
        z: Number(timelineModel.position.z.toFixed(3)),
        scale: Number(timelineModel.scale.x.toFixed(3)),
        rotationX: Number(timelineModel.rotation.x.toFixed(3)),
        rotationY: Number(timelineModel.rotation.y.toFixed(3)),
        rotationZ: Number(timelineModel.rotation.z.toFixed(3)),
        visible: timelineModel.visible,
      },
      easing: selectedObjectKeyframe?.easing ?? 'ease-in-out',
    };
    const animation = upsertStageObjectKeyframe(
      selectedObjectAnimation,
      keyframe,
    );
    updateSelectedObjectAnimation(animation);
    setSelectedKeyframeId(keyframe.id);
    setTimelineTime(keyframe.time);
  };

  const seekObjectTimeline = (time: number) => {
    if (!timelineAssetId || !objectBaseTransform) return;
    const nextTime = Math.max(
      0,
      Math.min(
        selectedObjectAnimation.duration,
        Number(time.toFixed(3)),
      ),
    );
    setTimelineTime(nextTime);
    applyObjectTransform(
      sampleStageObjectAnimation(
        objectBaseTransform,
        selectedObjectAnimation,
        nextTime,
      ),
    );
  };

  const selectObjectKeyframe = (
    keyframe: CanvasStageObjectKeyframe,
  ) => {
    setSelectedKeyframeId(keyframe.id);
    seekObjectTimeline(keyframe.time);
  };

  const updateObjectKeyframeTime = (id: string, time: number) => {
    updateSelectedObjectAnimation({
      ...selectedObjectAnimation,
      keyframes: sortStageKeyframes(
        selectedObjectAnimation.keyframes.map((keyframe) =>
          keyframe.id === id
            ? {
                ...keyframe,
                time: Math.max(
                  0,
                  Math.min(
                    selectedObjectAnimation.duration,
                    Number(time.toFixed(3)),
                  ),
                ),
              }
            : keyframe,
        ),
      ),
    });
  };

  const updateAnimationDuration = (value: number) => {
    const duration = normalizeStageDuration(value);
    if (selectedCamera) {
      updateSelectedAnimation({
        duration,
        keyframes: selectedAnimation.keyframes.map((keyframe) => ({
          ...keyframe,
          time: Math.min(keyframe.time, duration),
        })),
      });
    } else if (timelineAssetId) {
      updateSelectedObjectAnimation({
        duration,
        keyframes: selectedObjectAnimation.keyframes.map((keyframe) => ({
          ...keyframe,
          time: Math.min(keyframe.time, duration),
        })),
      });
    }
    setTimelineTime((current) => Math.min(current, duration));
  };

  const seekCameraTimeline = (time: number) => {
    if (!selectedCamera) return;
    const nextTime = Math.max(
      0,
      Math.min(selectedAnimation.duration, Number(time.toFixed(3))),
    );
    setTimelineTime(nextTime);
    followSuspendedRef.current = true;
    applyStageView(
      sampleStageCameraAnimation(
        { ...selectedCamera, animation: selectedAnimation },
        nextTime,
      ),
    );
  };

  const selectCameraKeyframe = (keyframe: CanvasStageCameraKeyframe) => {
    setSelectedKeyframeId(keyframe.id);
    seekCameraTimeline(keyframe.time);
  };

  const updateCameraKeyframeTime = (id: string, time: number) => {
    const animation = {
      ...selectedAnimation,
      keyframes: sortStageKeyframes(
        selectedAnimation.keyframes.map((keyframe) =>
          keyframe.id === id
            ? {
                ...keyframe,
                time: Math.max(
                  0,
                  Math.min(selectedAnimation.duration, Number(time.toFixed(3))),
                ),
              }
            : keyframe,
        ),
      ),
    };
    updateSelectedAnimation(animation);
  };

  const deleteSelectedKeyframe = () => {
    if (!selectedKeyframeId) return;
    if (selectedCamera) {
      updateSelectedAnimation({
        ...selectedAnimation,
        keyframes: selectedAnimation.keyframes.filter(
          (keyframe) => keyframe.id !== selectedKeyframeId,
        ),
      });
    } else {
      updateSelectedObjectAnimation({
        ...selectedObjectAnimation,
        keyframes: selectedObjectAnimation.keyframes.filter(
          (keyframe) => keyframe.id !== selectedKeyframeId,
        ),
      });
    }
    setSelectedKeyframeId(null);
  };

  const stopCameraPlayback = () => {
    if (playbackFrameRef.current !== null) {
      window.cancelAnimationFrame(playbackFrameRef.current);
      playbackFrameRef.current = null;
    }
    setPlaying(false);
    followSuspendedRef.current = true;
  };

  const toggleTimelinePlayback = () => {
    if (playing) {
      stopCameraPlayback();
      return;
    }
    if (!selectedCamera) {
      if (!timelineAssetId || !objectBaseTransform) return;
      if (selectedObjectKeyframes.length === 0) return;
      if (timelineTime >= selectedObjectAnimation.duration) {
        setTimelineTime(0);
        applyObjectTransform(
          sampleStageObjectAnimation(
            objectBaseTransform,
            selectedObjectAnimation,
            0,
          ),
        );
      }
      setPlaying(true);
      playbackStartedAtRef.current =
        performance.now() - timelineTime * 1000;
      const tickObject = (now: number) => {
        const elapsed = Math.max(
          0,
          (now - playbackStartedAtRef.current) / 1000,
        );
        const time = Math.min(selectedObjectAnimation.duration, elapsed);
        setTimelineTime(time);
        applyObjectTransform(
          sampleStageObjectAnimation(
            objectBaseTransform,
            selectedObjectAnimation,
            time,
          ),
        );
        if (time >= selectedObjectAnimation.duration) {
          playbackFrameRef.current = null;
          setPlaying(false);
          return;
        }
        playbackFrameRef.current = window.requestAnimationFrame(tickObject);
      };
      playbackFrameRef.current =
        window.requestAnimationFrame(tickObject);
      return;
    }
    if (selectedKeyframes.length === 0) return;
    if (timelineTime >= selectedAnimation.duration) {
      setTimelineTime(0);
      applyStageView(
        sampleStageCameraAnimation(
          { ...selectedCamera, animation: selectedAnimation },
          0,
        ),
      );
    }
    setPlaying(true);
    playbackStartedAtRef.current =
      performance.now() - timelineTime * 1000;
    const tick = (now: number) => {
      const elapsed = Math.max(
        0,
        (now - playbackStartedAtRef.current) / 1000,
      );
      const time = Math.min(selectedAnimation.duration, elapsed);
      setTimelineTime(time);
      applyStageView(
        sampleStageCameraAnimation(
          { ...selectedCamera, animation: selectedAnimation },
          time,
        ),
      );
      if (time >= selectedAnimation.duration) {
        playbackFrameRef.current = null;
        setPlaying(false);
        return;
      }
      playbackFrameRef.current = window.requestAnimationFrame(tick);
    };
    playbackFrameRef.current = window.requestAnimationFrame(tick);
  };

  const timelineTimeFromPointer = (clientX: number) => {
    const rail = timelineRailRef.current;
    if (!rail) return 0;
    const bounds = rail.getBoundingClientRect();
    const ratio = Math.max(
      0,
      Math.min(1, (clientX - bounds.left) / Math.max(1, bounds.width)),
    );
    return ratio * timelineDuration;
  };

  const seekTimelineFromPointer = (
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (selectedCamera) {
      seekCameraTimeline(timelineTimeFromPointer(event.clientX));
    } else {
      seekObjectTimeline(timelineTimeFromPointer(event.clientX));
    }
  };

  const beginKeyframeDrag = (
    event: React.PointerEvent<HTMLButtonElement>,
    keyframe: CanvasStageCameraKeyframe | CanvasStageObjectKeyframe,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedKeyframeId(keyframe.id);
    const move = (moveEvent: PointerEvent) => {
      const time = timelineTimeFromPointer(moveEvent.clientX);
      if (selectedCamera) updateCameraKeyframeTime(keyframe.id, time);
      else updateObjectKeyframeTime(keyframe.id, time);
      setTimelineTime(time);
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const selectStageAssets = (ids: string[], additive = false) => {
    const allowed = ids.filter((id) => modelsRef.current.has(id));
    setSelectedCameraId(null);
    setSelectedAssetIds((current) => {
      const next = additive
        ? Array.from(new Set([...current, ...allowed]))
        : Array.from(new Set(allowed));
      setSelectedAssetId(next.at(-1) ?? '');
      return next;
    });
  };

  const findAssetsInSelectionBox = (box: {
    left: number;
    top: number;
    width: number;
    height: number;
  }) => {
    const THREE = threeRef.current;
    const camera = cameraRef.current;
    const container = containerRef.current;
    if (!THREE || !camera || !container) return [];
    const viewport = container.getBoundingClientRect();
    const hits: string[] = [];
    for (const [id, model] of modelsRef.current) {
      const bounds = new THREE.Box3().setFromObject(model);
      const corners = [
        new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z),
        new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.max.z),
        new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.min.z),
        new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.max.z),
        new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.min.z),
        new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.max.z),
        new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.min.z),
        new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z),
      ].map((point) => point.project(camera));
      const xValues = corners.map(
        (point) => ((point.x + 1) / 2) * viewport.width,
      );
      const yValues = corners.map(
        (point) => ((-point.y + 1) / 2) * viewport.height,
      );
      const left = Math.min(...xValues);
      const right = Math.max(...xValues);
      const top = Math.min(...yValues);
      const bottom = Math.max(...yValues);
      if (
        right >= box.left &&
        left <= box.left + box.width &&
        bottom >= box.top &&
        top <= box.top + box.height
      ) {
        hits.push(id);
      }
    }
    return hits;
  };

  const findAssetAtPoint = (clientX: number, clientY: number) => {
    const THREE = threeRef.current;
    const camera = cameraRef.current;
    const container = containerRef.current;
    if (!THREE || !camera || !container) return null;
    const viewport = container.getBoundingClientRect();
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(
      new THREE.Vector2(
        ((clientX - viewport.left) / viewport.width) * 2 - 1,
        -((clientY - viewport.top) / viewport.height) * 2 + 1,
      ),
      camera,
    );
    let closest: { id: string; distance: number } | null = null;
    for (const [id, model] of modelsRef.current) {
      const intersection = raycaster.intersectObject(model, true)[0];
      if (
        intersection &&
        (!closest || intersection.distance < closest.distance)
      ) {
        closest = { id, distance: intersection.distance };
      }
    }
    return closest?.id ?? null;
  };

  const beginStageSelection = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const viewport = event.currentTarget.getBoundingClientRect();
    const start = {
      x: event.clientX - viewport.left,
      y: event.clientY - viewport.top,
    };
    selectionStartRef.current = start;
    setSelectionBox({ left: start.x, top: start.y, width: 0, height: 0 });
  };

  const updateStageSelection = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = selectionStartRef.current;
    if (!start) return;
    const viewport = event.currentTarget.getBoundingClientRect();
    const current = {
      x: event.clientX - viewport.left,
      y: event.clientY - viewport.top,
    };
    setSelectionBox({
      left: Math.min(start.x, current.x),
      top: Math.min(start.y, current.y),
      width: Math.abs(current.x - start.x),
      height: Math.abs(current.y - start.y),
    });
  };

  const finishStageSelection = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = selectionStartRef.current;
    if (!start) return;
    selectionStartRef.current = null;
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    const viewport = event.currentTarget.getBoundingClientRect();
    const current = {
      x: event.clientX - viewport.left,
      y: event.clientY - viewport.top,
    };
    const box = {
      left: Math.min(start.x, current.x),
      top: Math.min(start.y, current.y),
      width: Math.abs(current.x - start.x),
      height: Math.abs(current.y - start.y),
    };
    setSelectionBox(null);
    if (box && box.width >= 4 && box.height >= 4) {
      const ids = findAssetsInSelectionBox(box);
      if (additive) selectStageAssets(ids, true);
      else selectStageAssets(ids);
      return;
    }
    const assetId = findAssetAtPoint(event.clientX, event.clientY);
    if (assetId) selectStageAssets([assetId], additive);
    else if (!additive) selectStageAssets([]);
  };

  const selectGizmoMode = (nextMode: GizmoMode) => {
    setGizmoMode(nextMode);
    setShowGizmo(true);
  };

  const uploadStageBackground = async (file: File) => {
    if (!onUploadBackground || !onBackgroundChange) return;
    const uploaded = await onUploadBackground(file);
    const value = {
      assetId: uploaded.id,
      fit: 'cover' as const,
      scale: 1,
      x: 0,
      y: 0,
    };
    setLocalBackground({ asset: uploaded, value });
    onBackgroundChange(value);
  };

  const updateStageBackground = (
    value: NonNullable<CanvasNode['stageBackground']>,
  ) => {
    setLocalBackground((current) =>
      current ? { ...current, value } : current,
    );
    onBackgroundChange?.(value);
  };

  const captureStageThumbnail = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
    const anchor = window.document.createElement('a');
    anchor.href = renderer.domElement.toDataURL('image/png');
    anchor.download = `stage-${Date.now()}.png`;
    anchor.click();
  };

  const captureStageCameraImage = (camera: CanvasStageCamera) => {
    const THREE = threeRef.current;
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const viewportCamera = cameraRef.current;
    if (!THREE || !renderer || !scene || !viewportCamera) return '';
    const originalSize = renderer.getSize(new THREE.Vector2());
    const resolution = stageCameraResolution(camera);
    const worldCamera = resolveStageCameraWorld(camera, cameras);
    const exportCamera = new THREE.PerspectiveCamera(
      camera.fov,
      resolution.width / resolution.height,
      0.01,
      1000,
    );
    exportCamera.position.set(
      worldCamera.position.x,
      worldCamera.position.y,
      worldCamera.position.z,
    );
    exportCamera.lookAt(
      worldCamera.target.x,
      worldCamera.target.y,
      worldCamera.target.z,
    );
    exportCamera.updateMatrixWorld(true);
    const gridVisible = gridRef.current?.visible;
    const helper = transformControlsRef.current?.getHelper();
    const helperVisible = helper?.visible;
    if (gridRef.current) gridRef.current.visible = false;
    if (helper) helper.visible = false;
    try {
      renderer.setSize(resolution.width, resolution.height, false);
      renderer.render(scene, exportCamera);
      return renderer.domElement.toDataURL('image/png');
    } finally {
      if (gridRef.current && typeof gridVisible === 'boolean') {
        gridRef.current.visible = gridVisible;
      }
      if (helper && typeof helperVisible === 'boolean') {
        helper.visible = helperVisible;
      }
      renderer.setSize(
        Math.max(1, originalSize.x),
        Math.max(1, originalSize.y),
        false,
      );
      renderer.render(scene, viewportCamera);
    }
  };

  const exportStageCamera = async (camera: CanvasStageCamera) => {
    if (!onExportCamera) return;
    const dataUrl = captureStageCameraImage(camera);
    if (!dataUrl) throw new Error('导演台机位画面截取失败。');
    await onExportCamera(camera, dataUrl);
  };

  const transformFields = selectedTransform
    ? (
        [
          ['x', selectedTransform.x],
          ['y', selectedTransform.y],
          ['z', selectedTransform.z],
          ['scale', selectedTransform.scale],
          ['rotationX', selectedTransform.rotationX ?? 0],
          ['rotationY', selectedTransform.rotationY],
          ['rotationZ', selectedTransform.rotationZ ?? 0],
        ] as const
      )
    : [];

  if (mode === 'stage') {
    if (typeof document === 'undefined') return null;
    return createPortal(
      <div
        data-stage-editor="1"
        data-stage-selected-count={selectedAssetIds.length}
        data-stage-gizmo={showGizmo ? gizmoMode : 'select'}
        data-stage-group-transform={groupTransformReady ? 'true' : 'false'}
        data-stage-preview-x={timelinePreviewView?.position.x.toFixed(3)}
        data-stage-preview-fov={timelinePreviewView?.fov.toFixed(2)}
        data-stage-object-preview-x={timelinePreviewTransform?.x.toFixed(3)}
        data-stage-pose-mode={poseMode ? 'true' : 'false'}
        data-stage-pose-bone={poseMode ? poseBoneName : ''}
        className="fixed inset-0 z-[200] flex flex-col bg-[#1e1e1e] text-zinc-200"
      >
        <div className="flex min-h-0 flex-1">
          <div className="relative min-w-0 flex-1">
            {backgroundAsset && effectiveBackground ? (
              <div
                data-stage-background-image="1"
                className="pointer-events-none absolute inset-0"
                style={{
                  backgroundImage: `url("${backgroundAsset.dataUrl}")`,
                  backgroundRepeat: 'no-repeat',
                  backgroundSize: effectiveBackground.fit,
                  backgroundPosition: 'center',
                  transform: `translate(${effectiveBackground.x}%, ${effectiveBackground.y}%) scale(${effectiveBackground.scale})`,
                }}
              />
            ) : null}
            <div
              ref={containerRef}
              data-stage-canvas="1"
              className="absolute inset-0"
            />
            {!showGizmo && !selectedCamera && (
              <div
                data-stage-selection-overlay="1"
                className="absolute inset-0 z-[5] cursor-crosshair"
                onPointerDown={beginStageSelection}
                onPointerMove={updateStageSelection}
                onPointerUp={finishStageSelection}
                onPointerCancel={() => {
                  selectionStartRef.current = null;
                  setSelectionBox(null);
                }}
              >
                {selectionBox && (
                  <div
                    className="pointer-events-none absolute border border-sky-400/70 bg-sky-400/10"
                    style={{
                      left: selectionBox.left,
                      top: selectionBox.top,
                      width: selectionBox.width,
                      height: selectionBox.height,
                    }}
                  />
                )}
              </div>
            )}
            {poseMode && (
              <div
                data-stage-pose-status="1"
                className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-[6px] border border-amber-500/30 bg-[#161616]/95 px-3 py-2 text-[10px] text-amber-200 shadow-xl backdrop-blur-md"
              >
                <span>
                  姿态模式 · {poseBoneName || '未选择骨骼'} · Esc 退出
                </span>
                <button
                  type="button"
                  aria-label="退出姿态模式"
                  onClick={exitPoseMode}
                  className="rounded-[4px] border border-white/10 bg-white/5 px-2 py-1 text-zinc-300 hover:bg-white/10"
                >
                  退出
                </button>
              </div>
            )}
            {loading && (
              <div className="absolute inset-0 grid place-items-center bg-[#111113]/80 text-xs text-zinc-400">
                <span className="inline-flex items-center gap-2">
                  <LoaderCircle size={15} className="animate-spin" />
                  正在加载 3D 模型…
                </span>
              </div>
            )}
            {error && (
              <div className="absolute inset-0 grid place-items-center bg-[#111113]/90 p-6 text-center text-xs text-rose-400">
                {error}
              </div>
            )}
            {backgroundAsset && effectiveBackground && (
              <div
                data-stage-background-controls="1"
                className="absolute bottom-4 right-4 z-30 w-[230px] rounded-lg border border-[#202020] bg-[#161616]/95 p-3 shadow-xl backdrop-blur-md"
              >
                <div className="mb-2 flex items-center justify-between text-[10px] text-zinc-300">
                  <span>图片背景</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateStageBackground({
                        ...effectiveBackground,
                        fit: 'cover',
                        scale: 1,
                        x: 0,
                        y: 0,
                      })
                    }
                    className="text-[9px] text-zinc-500 hover:text-zinc-200"
                  >
                    重置
                  </button>
                </div>
                <label className="block text-[9px] text-zinc-500">
                  背景图适配方式
                  <select
                    aria-label="导演台背景图适配方式"
                    value={effectiveBackground.fit}
                    onChange={(event) =>
                      updateStageBackground({
                        ...effectiveBackground,
                        fit:
                          event.target.value === 'contain'
                            ? 'contain'
                            : 'cover',
                      })
                    }
                    className="mt-1 h-7 w-full rounded border border-white/10 bg-[#1c1c1c] px-2 text-[9px] text-zinc-200"
                  >
                    <option value="cover">铺满</option>
                    <option value="contain">完整</option>
                  </select>
                </label>
                {(
                  [
                    ['缩放', 'scale', effectiveBackground.scale, 0.25, 3, 0.01],
                    ['水平移动', 'x', effectiveBackground.x, -100, 100, 1],
                    ['垂直移动', 'y', effectiveBackground.y, -100, 100, 1],
                  ] as const
                ).map(([label, key, value, min, max, step]) => (
                  <label
                    key={key}
                    className="mt-2 block text-[9px] text-zinc-500"
                  >
                    <span className="flex items-center justify-between">
                      <span>{label}</span>
                      <span className="font-mono">
                        {key === 'scale'
                          ? `${Math.round(value * 100)}%`
                          : value}
                      </span>
                    </span>
                    <input
                      aria-label={`导演台背景${label}`}
                      type="range"
                      min={min}
                      max={max}
                      step={step}
                      value={value}
                      onChange={(event) =>
                        updateStageBackground({
                          ...effectiveBackground,
                          [key]: Number(event.target.value),
                        })
                      }
                      className="mt-1 w-full accent-sky-500"
                    />
                  </label>
                ))}
              </div>
            )}

            {mainCameraId && (
              <div
                data-stage-main-camera-pip="1"
                className={`absolute right-3 top-14 z-30 w-56 overflow-hidden rounded-[7px] border border-[#202020] bg-black/80 shadow-xl ${
                  mainCameraPipVisible ? '' : 'hidden'
                }`}
              >
                <div className="flex h-7 items-center justify-between border-b border-white/10 px-2 text-[9px] text-zinc-300">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Camera size={11} className="text-emerald-400" />
                    <span className="truncate">
                      MAIN ·{' '}
                      {cameras.find((camera) => camera.id === mainCameraId)
                        ?.name ?? '机位'}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label="隐藏 Main 相机画中画"
                    title="取消常驻"
                    onClick={() => onMainCameraPipVisibleChange?.(false)}
                    disabled={!onMainCameraPipVisibleChange}
                    className="grid size-5 place-items-center rounded text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                  >
                    <EyeOff size={10} />
                  </button>
                </div>
                <canvas
                  ref={mainCameraPipCanvasRef}
                  data-stage-main-camera-canvas="1"
                  className="aspect-video w-full"
                />
              </div>
            )}
            {mainCameraId && !mainCameraPipVisible && (
              <button
                type="button"
                aria-label="显示 Main 相机画中画"
                title="钉住常驻(显示 Main 相机)"
                onClick={() => onMainCameraPipVisibleChange?.(true)}
                disabled={!onMainCameraPipVisibleChange}
                className="absolute right-3 top-14 z-30 rounded-[5px] border border-[#202020] bg-[#161616]/95 px-2 py-1 text-[10px] text-emerald-300 shadow-lg backdrop-blur-md hover:bg-[#222] disabled:opacity-30"
              >
                MAIN
              </button>
            )}

            <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-start justify-between">
              <div className="flex items-center gap-2">
                <div className="rounded-[3px] border border-[#181818] bg-black/45 px-2 py-1 text-[13px] font-medium text-zinc-100 backdrop-blur-md">
                  <span className="opacity-65">导演台</span>
                  <span className="mx-1 opacity-35">/</span>
                  <span>
                    {selectedCamera?.name ?? (selectedAssetId ? '场景' : '未命名')}
                  </span>
                </div>
                {(selectedAssetId || selectedCameraId) && (
                  <div className="rounded-[3px] border border-[#181818] bg-black/45 px-2 py-1 text-[11px] text-zinc-300 backdrop-blur-md">
                    已选中{' '}
                    {selectedCameraId
                      ? selectedCamera?.name
                      : `${selectedAssetIds.length} 个对象`}
                  </div>
                )}
                {showGizmo && selectedGizmoObjectId && (
                  <button
                    type="button"
                    title="切换世界/局部坐标系 (V)"
                    aria-label="切换世界/局部坐标系"
                    aria-pressed={selectedGizmoSpace === 'local'}
                    onClick={toggleStageGizmoSpace}
                    disabled={!onGizmoSpacesChange}
                    className="pointer-events-auto flex items-center gap-1 rounded-[3px] border border-[#181818] bg-black/45 px-2 py-1 text-[11px] text-zinc-300 backdrop-blur-md hover:bg-black/60 disabled:opacity-40"
                  >
                    {selectedGizmoSpace === 'world' ? (
                      <Globe2 size={12} className="text-blue-400" />
                    ) : (
                      <Box size={12} className="text-orange-400" />
                    )}
                    坐标: {selectedGizmoSpace === 'world' ? '世界' : '局部'}
                  </button>
                )}
              </div>
              <button
                type="button"
                title="关闭(Esc)"
                aria-label="关闭导演台"
                onClick={onClose}
                className="pointer-events-auto rounded-[3px] border border-[#181818] bg-black/45 p-1.5 text-zinc-300 backdrop-blur-md hover:bg-black/60"
              >
                <X size={18} />
              </button>
            </div>

            <div className="absolute left-3 top-14 z-20 flex flex-col gap-1 rounded-[9px] border border-[#202020] bg-[#161616] p-1 shadow-lg backdrop-blur-md">
              {(
                [
                  ['select', MousePointer2, '选择模式'],
                  ['translate', Move3D, '移动 gizmo'],
                  ['rotate', Rotate3D, '旋转 gizmo'],
                  ['scale', Scaling, '缩放 gizmo'],
                ] as const
              ).map(([value, Icon, label]) => {
                const active =
                  value === 'select' ? !showGizmo : showGizmo && gizmoMode === value;
                return (
                  <button
                    key={value}
                    type="button"
                    title={label}
                    aria-label={label}
                    disabled={
                      value !== 'select' &&
                      (selectedCameraId !== null || selectedAssetIds.length === 0)
                    }
                    onClick={() => {
                      if (value === 'select') {
                        setShowGizmo(false);
                      } else {
                        selectGizmoMode(value);
                      }
                    }}
                    className={`grid size-8 place-items-center rounded-[7px] border transition-colors ${
                      active
                        ? 'border-[#4772b3] bg-[#4772b3] text-white shadow-[0_8px_18px_rgba(71,114,179,0.28)]'
                        : 'border-[#202020] bg-[#161616] text-zinc-300 hover:border-[#4a4a4a] hover:bg-[#444444]'
                    } disabled:cursor-not-allowed disabled:opacity-35`}
                  >
                    <Icon size={18} />
                  </button>
                );
              })}
              <div className="my-1 h-px bg-white/10" />
              <button
                type="button"
                title={
                  effectiveSnapSettings.enabled
                    ? '关闭变换吸附'
                    : '启用变换吸附'
                }
                aria-label="启用变换吸附"
                aria-pressed={effectiveSnapSettings.enabled}
                disabled={
                  selectedCameraId !== null || selectedAssetIds.length === 0
                }
                onClick={() =>
                  updateSnapSettings({
                    enabled: !effectiveSnapSettings.enabled,
                  })
                }
                className={`grid size-8 place-items-center rounded-[7px] border transition-colors ${
                  effectiveSnapSettings.enabled
                    ? 'border-[#4772b3] bg-[#4772b3] text-white'
                    : 'border-[#202020] bg-[#161616] text-zinc-300 hover:border-[#4a4a4a] hover:bg-[#444444]'
                } disabled:cursor-not-allowed disabled:opacity-35`}
              >
                <Magnet size={17} />
              </button>
              <button
                type="button"
                title="截取缩略图"
                aria-label="截取导演台缩略图"
                onClick={captureStageThumbnail}
                className="grid size-8 place-items-center rounded-[7px] border border-[#202020] bg-[#161616] text-zinc-300 hover:border-[#4a4a4a] hover:bg-[#444444]"
              >
                <Scan size={17} />
              </button>
              <button
                type="button"
                title={showGrid ? '隐藏地面网格' : '显示地面网格'}
                aria-label={showGrid ? '隐藏地面网格' : '显示地面网格'}
                onClick={() => setShowGrid((current) => !current)}
                className={`grid size-8 place-items-center rounded-[7px] border transition-colors ${
                  showGrid
                    ? 'border-[#4772b3] bg-[#4772b3] text-white'
                    : 'border-[#202020] bg-[#161616] text-zinc-300 hover:border-[#4a4a4a] hover:bg-[#444444]'
                }`}
              >
                <Grid3X3 size={17} />
              </button>
              <button
                type="button"
                title="图片背景"
                aria-label="图片背景"
                onClick={() => backgroundInputRef.current?.click()}
                className={`grid size-8 place-items-center rounded-[7px] border transition-colors ${
                  backgroundAsset
                    ? 'border-[#4772b3] bg-[#4772b3] text-white'
                    : 'border-[#202020] bg-[#161616] text-zinc-300 hover:border-[#4a4a4a] hover:bg-[#444444]'
                }`}
              >
                <ImageIcon size={17} />
              </button>
              <input
                ref={backgroundInputRef}
                type="file"
                accept="image/*"
                aria-label="上传导演台图片背景"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file) return;
                  void uploadStageBackground(file).catch((cause) =>
                    setError(
                      cause instanceof Error
                        ? cause.message
                        : String(cause),
                    ),
                  );
                }}
              />
              <button
                type="button"
                title="场景灯光（当前使用固定照明）"
                aria-label="场景灯光"
                disabled
                className="grid size-8 cursor-not-allowed place-items-center rounded-[7px] border border-[#202020] bg-[#161616] text-amber-300 opacity-40"
              >
                <Sun size={17} />
              </button>
            </div>
            {effectiveSnapSettings.enabled && (
              <div
                data-stage-snap-panel="1"
                className="absolute left-14 top-14 z-20 w-40 rounded-[7px] border border-[#202020] bg-[#161616]/95 p-2 shadow-xl backdrop-blur-md"
              >
                <div className="mb-1.5 text-[9px] font-semibold text-zinc-300">
                  变换吸附
                </div>
                <div className="space-y-1.5">
                  <label className="grid grid-cols-[1fr_64px] items-center gap-2 text-[8px] text-zinc-500">
                    移动步长
                    <input
                      type="number"
                      min={0.01}
                      max={10}
                      step={0.01}
                      value={effectiveSnapSettings.translation}
                      onChange={(event) =>
                        updateSnapSettings({
                          translation: Number(event.target.value),
                        })
                      }
                      aria-label="移动吸附步长"
                      className="h-6 rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none"
                    />
                  </label>
                  <label className="grid grid-cols-[1fr_64px] items-center gap-2 text-[8px] text-zinc-500">
                    旋转角度
                    <input
                      type="number"
                      min={1}
                      max={180}
                      step={1}
                      value={effectiveSnapSettings.rotationDegrees}
                      onChange={(event) =>
                        updateSnapSettings({
                          rotationDegrees: Number(event.target.value),
                        })
                      }
                      aria-label="旋转吸附角度"
                      className="h-6 rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none"
                    />
                  </label>
                  <label className="grid grid-cols-[1fr_64px] items-center gap-2 text-[8px] text-zinc-500">
                    缩放步长
                    <input
                      type="number"
                      min={0.01}
                      max={2}
                      step={0.01}
                      value={effectiveSnapSettings.scale}
                      onChange={(event) =>
                        updateSnapSettings({
                          scale: Number(event.target.value),
                        })
                      }
                      aria-label="缩放吸附步长"
                      className="h-6 rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none"
                    />
                  </label>
                </div>
              </div>
            )}

            {modelAssets.length === 0 && (
              <div className="pointer-events-none absolute left-1/2 top-[42%] z-10 -translate-x-1/2 rounded-lg border border-white/10 bg-black/35 px-4 py-3 text-center text-[11px] text-zinc-400 backdrop-blur">
                <Box size={22} className="mx-auto mb-2 text-white/25" />
                空导演台场景
              </div>
            )}
          </div>

          <div className="w-[2px] cursor-col-resize bg-[#181818] hover:bg-blue-500" />

          <aside className="flex w-[320px] shrink-0 flex-col bg-[#282828]">
            <div className="min-h-[220px] border-b border-[#181818]">
              <div className="flex h-9 items-center justify-between border-b border-[#181818] px-3">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                  场景大纲
                </span>
                <div className="flex items-center gap-1.5 text-[10px] text-zinc-600">
                  <span>{modelAssets.length + cameras.length} 项</span>
                  {selectedAssetIds.length > 0 && (
                    <button
                      type="button"
                      aria-label="仅显示选中对象"
                      title="仅显示选中对象"
                      onClick={isolateStageSelection}
                      className="grid size-6 place-items-center rounded-[4px] text-sky-400 hover:bg-white/10 hover:text-sky-200"
                    >
                      <Eye size={11} />
                    </button>
                  )}
                  {modelAssets.some(
                    (item) => transforms?.[item.id]?.visible === false,
                  ) && (
                    <button
                      type="button"
                      aria-label="显示全部对象"
                      title="显示全部对象"
                      onClick={showAllStageObjects}
                      className="flex h-6 items-center rounded-[4px] px-1 text-[9px] text-zinc-400 hover:bg-white/10 hover:text-white"
                    >
                      全部
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="添加角色"
                    title="添加小白人角色"
                    onClick={addMannequin}
                    disabled={!onMannequinsChange}
                    className="grid size-6 place-items-center rounded-[4px] text-emerald-400 hover:bg-white/10 hover:text-emerald-200 disabled:opacity-30"
                  >
                    <UserRound size={12} />
                  </button>
                  <button
                    type="button"
                    aria-label="添加机位"
                    title="从当前视图添加机位"
                    onClick={addCamera}
                    className="grid size-6 place-items-center rounded-[4px] text-zinc-500 hover:bg-white/10 hover:text-white"
                  >
                    <Plus size={12} />
                  </button>
                </div>
              </div>
              <div
                className="max-h-[210px] overflow-y-auto p-2"
                onDragOver={(event) => {
                  if (draggedObjectIdRef.current) event.preventDefault();
                }}
                onDrop={(event) => {
                  if (
                    event.target !== event.currentTarget ||
                    !draggedObjectIdRef.current
                  ) {
                    return;
                  }
                  event.preventDefault();
                  setStageObjectParent(draggedObjectIdRef.current, null);
                  draggedObjectIdRef.current = '';
                }}
              >
                {modelAssets.length === 0 && cameras.length === 0 ? (
                  <div className="px-2 py-8 text-center text-[11px] text-zinc-500">
                    暂无场景对象或机位
                  </div>
                ) : (
                  <>
                    {modelAssets.map((item) => {
                      const displayName = stageObjectName(item.id, item.name);
                      const visible = transforms?.[item.id]?.visible !== false;
                      return (
                      <div
                        key={item.id}
                        draggable={Boolean(onObjectParentsChange)}
                        data-stage-object-parent-target={item.id}
                        style={{
                          paddingLeft: `${stageObjectHierarchyDepth(
                            item.id,
                            objectParents,
                          ) * 16}px`,
                        }}
                        onDragStart={(event) => {
                          draggedObjectIdRef.current = item.id;
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData(
                            'application/x-stage-object',
                            item.id,
                          );
                        }}
                        onDragOver={(event) => {
                          const sourceId = draggedObjectIdRef.current;
                          if (
                            sourceId &&
                            sourceId !== item.id &&
                            stageObjectCanUseParent(
                              sourceId,
                              item.id,
                              objectParents,
                            )
                          ) {
                            event.preventDefault();
                            event.dataTransfer.dropEffect = 'move';
                          }
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          const sourceId =
                            draggedObjectIdRef.current ||
                            event.dataTransfer.getData(
                              'application/x-stage-object',
                            );
                          if (sourceId) {
                            setStageObjectParent(sourceId, item.id);
                          }
                          draggedObjectIdRef.current = '';
                        }}
                        onDragEnd={() => {
                          draggedObjectIdRef.current = '';
                        }}
                        className={`group flex h-8 items-center rounded-[5px] ${
                          selectedAssetIds.includes(item.id)
                            ? 'bg-blue-500/20 text-blue-200'
                            : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(event) => {
                            selectStageAssets(
                              [item.id],
                              event.shiftKey ||
                                event.metaKey ||
                                event.ctrlKey,
                            );
                            setActivePanel('inspector');
                          }}
                          onDoubleClick={() =>
                            beginObjectRename(item.id, displayName)
                          }
                          className="flex h-8 min-w-0 flex-1 items-center gap-2 px-2 text-left text-[11px]"
                        >
                          {mannequinIds.has(item.id) ? (
                            <UserRound size={13} className="text-emerald-400" />
                          ) : (
                            <Layers3 size={13} />
                          )}
                          {renamingObjectId === item.id ? (
                            <input
                              autoFocus
                              value={objectNameDraft}
                              onClick={(event) => event.stopPropagation()}
                              onChange={(event) =>
                                setObjectNameDraft(event.target.value)
                              }
                              onBlur={commitObjectRename}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  event.preventDefault();
                                  commitObjectRename();
                                } else if (event.key === 'Escape') {
                                  event.preventDefault();
                                  setRenamingObjectId(null);
                                  setObjectNameDraft('');
                                }
                              }}
                              aria-label="对象名称"
                              className="h-6 min-w-0 flex-1 rounded-[3px] border border-sky-500/60 bg-[#1c1c1c] px-1 text-[10px] text-white outline-none"
                            />
                          ) : (
                            <span className="min-w-0 flex-1 truncate">
                              {displayName}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={
                            visible
                              ? `隐藏对象 ${displayName}`
                              : `显示对象 ${displayName}`
                          }
                          title={visible ? '隐藏对象' : '显示对象'}
                          onClick={() => toggleObjectVisibility(item.id)}
                          className="grid size-6 place-items-center rounded text-zinc-500 hover:bg-white/10 hover:text-white"
                        >
                          {visible ? <Eye size={11} /> : <EyeOff size={11} />}
                        </button>
                        {selectedAssetIds.includes(item.id) && (
                          <>
                            <button
                              type="button"
                              aria-label={`复制对象 ${displayName}`}
                              title="复制"
                              disabled={!onDuplicateObject}
                              onClick={() => void onDuplicateObject?.(item.id)}
                              className="grid size-6 place-items-center rounded text-zinc-500 hover:bg-white/10 hover:text-white disabled:opacity-30"
                            >
                              <Copy size={11} />
                            </button>
                            <button
                              type="button"
                              aria-label={`删除对象 ${displayName}`}
                              title="删除"
                              disabled={!onDeleteObject}
                              onClick={() => onDeleteObject?.(item.id)}
                              className="mr-1 grid size-6 place-items-center rounded text-zinc-500 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-30"
                            >
                              <Trash2 size={11} />
                            </button>
                          </>
                        )}
                      </div>
                      );
                    })}
                    {cameras.length > 0 && (
                      <div className="my-1 border-t border-white/5" />
                    )}
                    {cameras.map((camera) => (
                      <div
                        key={camera.id}
                        style={{
                          paddingLeft: `${stageCameraHierarchyDepth(
                            camera,
                            cameras,
                          ) * 16}px`,
                        }}
                        className={`flex h-8 items-center gap-1 rounded-[5px] pr-1 text-[11px] ${
                          selectedCameraId === camera.id
                            ? 'bg-amber-500/15 text-amber-200'
                            : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCameraId(camera.id);
                            setSelectedAssetId('');
                            setSelectedAssetIds([]);
                            setActivePanel('inspector');
                            applyCamera(camera);
                          }}
                          className="flex h-8 min-w-0 flex-1 items-center gap-2 px-2 text-left"
                        >
                          {camera.parentId ? (
                            <GitBranch size={12} />
                          ) : (
                            <Camera size={13} />
                          )}
                          <span className="min-w-0 flex-1 truncate">
                            {camera.name}
                          </span>
                          {mainCameraId === camera.id && (
                            <span className="shrink-0 text-[9px] text-emerald-400">
                              Main
                            </span>
                          )}
                          {camera.bindToHeadOf && (
                            <span className="shrink-0 text-[9px] text-zinc-500">
                              1st
                            </span>
                          )}
                          {activeCameraId === camera.id && (
                            <Check size={12} className="text-emerald-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={
                            mainCameraId === camera.id
                              ? `取消 Main 相机 ${camera.name}`
                              : `设为 Main 相机 ${camera.name}`
                          }
                          title={
                            mainCameraId === camera.id
                              ? 'Main 相机(点击取消)'
                              : '设为 Main 相机'
                          }
                          onClick={() =>
                            onMainCameraChange?.(
                              mainCameraId === camera.id ? null : camera.id,
                            )
                          }
                          disabled={!onMainCameraChange}
                          className={`grid size-6 place-items-center rounded-[4px] hover:bg-white/10 disabled:opacity-30 ${
                            mainCameraId === camera.id
                              ? 'text-emerald-400'
                              : 'text-zinc-500 hover:text-white'
                          }`}
                        >
                          <Camera size={11} />
                        </button>
                        <button
                          type="button"
                          aria-label={`激活${camera.name}`}
                          title="设为活动机位"
                          onClick={() => activateCamera(camera.id)}
                          className="grid size-6 place-items-center rounded-[4px] text-zinc-500 hover:bg-white/10 hover:text-white"
                        >
                          <Crosshair size={11} />
                        </button>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>

            <div className="flex h-9 shrink-0 items-center border-b border-[#181818] px-2">
              {(
                [
                  ['outliner', '层级'],
                  ['inspector', '属性'],
                ] as const
              ).map(([panel, label]) => (
                <button
                  key={panel}
                  type="button"
                  onClick={() => setActivePanel(panel)}
                  className={`h-7 rounded-[5px] px-3 text-[11px] ${
                    activePanel === panel
                      ? 'bg-[#3a3a3a] text-white'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {activePanel === 'inspector' &&
              !selectedCamera &&
              selectedAssetIds.length > 1 ? (
                <div>
                  <div className="text-[11px] font-semibold text-zinc-300">
                    多对象选择
                  </div>
                  <div className="mt-2 rounded-[5px] border border-blue-500/20 bg-blue-500/10 px-2 py-2 text-[10px] text-blue-200">
                    已选中 {selectedAssetIds.length} 个对象。启动变换后可围绕共同中心
                    移动、旋转或缩放。
                  </div>
                  <div className="mt-3 space-y-1">
                    {selectedAssetIds.map((id) => {
                      const item = modelAssets.find((candidate) => candidate.id === id);
                      return (
                        <div
                          key={id}
                          className="flex h-7 items-center gap-2 rounded-[4px] bg-black/20 px-2 text-[10px] text-zinc-400"
                        >
                          <Layers3 size={11} />
                          <span className="truncate">{item?.name ?? id}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['translate', Move3D, '移动'],
                        ['rotate', Rotate3D, '旋转'],
                        ['scale', Scaling, '缩放'],
                      ] as const
                    ).map(([value, Icon, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => selectGizmoMode(value)}
                        className="flex h-8 items-center justify-center gap-1 rounded-[5px] border border-white/10 bg-white/5 text-[10px] text-zinc-300 hover:bg-white/10 hover:text-white"
                      >
                        <Icon size={12} />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : activePanel === 'inspector' && selectedCamera ? (
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-zinc-300">
                      机位属性
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        title={selectedCamera.locked ? '解锁机位' : '锁定机位'}
                        onClick={() =>
                          updateCamera(selectedCamera.id, {
                            locked: !selectedCamera.locked,
                          })
                        }
                        className="grid size-7 place-items-center rounded text-zinc-400 hover:bg-white/10 hover:text-white"
                      >
                        {selectedCamera.locked ? (
                          <Lock size={12} />
                        ) : (
                          <Unlock size={12} />
                        )}
                      </button>
                      <button
                        type="button"
                        title="删除机位"
                        onClick={() => deleteCamera(selectedCamera.id)}
                        className="grid size-7 place-items-center rounded text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                  <input
                    value={selectedCamera.name}
                    onChange={(event) =>
                      updateCamera(selectedCamera.id, {
                        name: event.target.value,
                      })
                    }
                    aria-label="机位名称"
                    className="mt-3 h-8 w-full rounded-[5px] border border-white/10 bg-white/[.06] px-2 text-[11px] text-white outline-none focus:border-blue-500"
                  />
                  <label className="mt-2 block text-[9px] text-zinc-500">
                    父机位
                    <select
                      value={selectedCamera.parentId ?? ''}
                      onChange={(event) => {
                        const localized = localizeStageCameraToParent(
                          selectedCamera,
                          cameras,
                          event.target.value || null,
                        );
                        updateCamera(selectedCamera.id, {
                          parentId: localized.parentId,
                          position: localized.position,
                          target: localized.target,
                        });
                      }}
                      aria-label="父机位"
                      className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-[#242424] px-2 text-[10px] text-zinc-200 outline-none"
                    >
                      <option value="">场景根节点</option>
                      {cameras
                        .filter((camera) =>
                          stageCameraCanUseParent(
                            selectedCamera.id,
                            camera.id,
                            cameras,
                          ),
                        )
                        .map((camera) => (
                          <option key={camera.id} value={camera.id}>
                            {camera.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="mt-2 block text-[9px] text-zinc-500">
                    相机约束
                    <select
                      value={selectedCameraConstraintType}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value === 'none') {
                          setCameraConstraint(undefined);
                        } else if (value === 'follow') {
                          setCameraConstraint({
                            type: 'follow',
                            assetId:
                              followCameraConstraint?.assetId ??
                              modelAssets[0]?.id ??
                              '',
                            offset: followCameraConstraint?.offset ?? {
                              x: 0,
                              y: 1.2,
                              z: 3,
                            },
                            damping: followCameraConstraint?.damping ?? 6,
                            lookAtTarget:
                              followCameraConstraint?.lookAtTarget ?? true,
                          });
                        } else if (value === 'look-at') {
                          setCameraConstraint({
                            type: 'look-at',
                            assetId:
                              lookAtCameraConstraint?.assetId ??
                              modelAssets[0]?.id ??
                              '',
                            damping: lookAtCameraConstraint?.damping ?? 6,
                          });
                        } else if (value === 'rail') {
                          const viewportCamera = cameraRef.current;
                          const controls = orbitControlsRef.current;
                          const startPoint = viewportCamera
                            ? {
                                x: Number(
                                  viewportCamera.position.x.toFixed(3),
                                ),
                                y: Number(
                                  viewportCamera.position.y.toFixed(3),
                                ),
                                z: Number(
                                  viewportCamera.position.z.toFixed(3),
                                ),
                              }
                            : null;
                          const endPoint =
                            startPoint && controls
                              ? {
                                  x: Number(
                                    (
                                      startPoint.x +
                                      (controls.target.x - startPoint.x) * 0.5
                                    ).toFixed(3),
                                  ),
                                  y: Number(
                                    (
                                      startPoint.y +
                                      (controls.target.y - startPoint.y) * 0.5
                                    ).toFixed(3),
                                  ),
                                  z: Number(
                                    (
                                      startPoint.z +
                                      (controls.target.z - startPoint.z) * 0.5
                                    ).toFixed(3),
                                  ),
                                }
                              : null;
                          setCameraConstraint({
                            type: 'rail',
                            points: railCameraConstraint?.points.length
                              ? railCameraConstraint.points
                              : startPoint
                                ? endPoint
                                  ? [startPoint, endPoint]
                                  : [startPoint]
                                : [],
                            speed: railCameraConstraint?.speed ?? 0.08,
                            loop: railCameraConstraint?.loop ?? true,
                            lookAtAssetId:
                              railCameraConstraint?.lookAtAssetId ??
                              modelAssets[0]?.id ??
                              null,
                            curve: railCameraConstraint?.curve ?? 'smooth',
                            tension: railCameraConstraint?.tension ?? 0.5,
                            avoidCollisions:
                              railCameraConstraint?.avoidCollisions ?? true,
                            collisionMode:
                              railCameraConstraint?.collisionMode ?? 'raycast',
                            collisionRadius:
                              railCameraConstraint?.collisionRadius ?? 0.25,
                          });
                        }
                      }}
                      aria-label="机位约束"
                      className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-[#242424] px-2 text-[10px] text-zinc-200 outline-none"
                    >
                      <option value="none">无约束</option>
                      <option value="follow">跟随模型</option>
                      <option value="look-at">看向模型</option>
                      <option value="rail">路径相机</option>
                    </select>
                  </label>
                  {followCameraConstraint && (
                    <div className="mt-2 rounded-[6px] border border-amber-500/15 bg-amber-500/[.06] p-2">
                      <label className="block text-[9px] text-zinc-500">
                        跟随模型
                        <select
                          value={followCameraConstraint.assetId}
                          onChange={(event) =>
                            setCameraConstraint({
                              ...followCameraConstraint,
                              assetId: event.target.value,
                            })
                          }
                          aria-label="跟随模型"
                          className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-[#242424] px-2 text-[10px] text-zinc-200 outline-none"
                        >
                          {modelAssets.map((item) => (
                            <option key={item.id} value={item.id}>
                              {stageObjectName(item.id, item.name)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="mt-2 text-[9px] text-zinc-500">
                        跟随偏移
                      </div>
                      <div className="mt-1 grid grid-cols-3 gap-1.5">
                        {(['x', 'y', 'z'] as const).map((axis) => (
                          <label
                            key={axis}
                            className="text-[9px] text-zinc-500"
                          >
                            {axis}
                            <input
                              type="number"
                              step={0.1}
                              aria-label={`跟随偏移 ${axis}`}
                              value={Number(
                                followCameraConstraint.offset[axis].toFixed(2),
                              )}
                              onChange={(event) =>
                                setCameraConstraint({
                                  ...followCameraConstraint,
                                  offset: {
                                    ...followCameraConstraint.offset,
                                    [axis]: Number(event.target.value),
                                  },
                                })
                              }
                              className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-white/[.06] px-1.5 font-mono text-[10px] text-white outline-none focus:border-blue-500"
                            />
                          </label>
                        ))}
                      </div>
                      <label className="mt-2 block text-[9px] text-zinc-500">
                        阻尼
                        <input
                          type="range"
                          min={1}
                          max={20}
                          step={0.5}
                          value={followCameraConstraint.damping}
                          aria-label="跟随阻尼"
                          onChange={(event) =>
                            setCameraConstraint({
                              ...followCameraConstraint,
                              damping: Number(event.target.value),
                            })
                          }
                          className="mt-1 w-full accent-amber-500"
                        />
                      </label>
                      <div className="mt-1 flex items-center justify-between">
                        <label className="flex items-center gap-1 text-[9px] text-zinc-400">
                          <input
                            type="checkbox"
                            checked={followCameraConstraint.lookAtTarget}
                            onChange={(event) =>
                              setCameraConstraint({
                                ...followCameraConstraint,
                                lookAtTarget: event.target.checked,
                              })
                            }
                            aria-label="跟随并看向模型"
                          />
                          始终看向模型
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const viewportCamera = cameraRef.current;
                            const model = modelsRef.current.get(
                              followCameraConstraint.assetId,
                            );
                            const THREE = threeRef.current;
                            if (!viewportCamera || !model || !THREE) return;
                            const modelWorld = model.getWorldPosition(
                              new THREE.Vector3(),
                            );
                            setCameraConstraint({
                              ...followCameraConstraint,
                              offset: {
                                x: Number(
                                  (
                                    viewportCamera.position.x -
                                    modelWorld.x
                                  ).toFixed(3),
                                ),
                                y: Number(
                                  (
                                    viewportCamera.position.y -
                                    modelWorld.y
                                  ).toFixed(3),
                                ),
                                z: Number(
                                  (
                                    viewportCamera.position.z -
                                    modelWorld.z
                                  ).toFixed(3),
                                ),
                              },
                            });
                          }}
                          className="rounded-[4px] px-2 py-1 text-[9px] text-amber-300 hover:bg-white/10"
                        >
                          捕获当前偏移
                        </button>
                      </div>
                    </div>
                  )}
                  {lookAtCameraConstraint && (
                    <div className="mt-2 rounded-[6px] border border-sky-500/15 bg-sky-500/[.06] p-2">
                      <label className="block text-[9px] text-zinc-500">
                        看向模型
                        <select
                          value={lookAtCameraConstraint.assetId}
                          onChange={(event) =>
                            setCameraConstraint({
                              ...lookAtCameraConstraint,
                              assetId: event.target.value,
                            })
                          }
                          aria-label="看向模型"
                          className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-[#242424] px-2 text-[10px] text-zinc-200 outline-none"
                        >
                          {modelAssets.map((item) => (
                            <option key={item.id} value={item.id}>
                              {stageObjectName(item.id, item.name)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="mt-2 block text-[9px] text-zinc-500">
                        阻尼
                        <input
                          type="range"
                          min={1}
                          max={20}
                          step={0.5}
                          value={lookAtCameraConstraint.damping}
                          aria-label="看向阻尼"
                          onChange={(event) =>
                            setCameraConstraint({
                              ...lookAtCameraConstraint,
                              damping: Number(event.target.value),
                            })
                          }
                          className="mt-1 w-full accent-sky-500"
                        />
                      </label>
                    </div>
                  )}
                  {railCameraConstraint && (
                    <div className="mt-2 rounded-[6px] border border-emerald-500/15 bg-emerald-500/[.06] p-2">
                      <div className="flex items-center justify-between text-[9px] text-zinc-500">
                        <span>路径点 {railCameraConstraint.points.length}</span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const viewportCamera = cameraRef.current;
                              if (!viewportCamera) return;
                              setCameraConstraint({
                                ...railCameraConstraint,
                                points: [
                                  ...railCameraConstraint.points,
                                  {
                                    x: Number(
                                      viewportCamera.position.x.toFixed(3),
                                    ),
                                    y: Number(
                                      viewportCamera.position.y.toFixed(3),
                                    ),
                                    z: Number(
                                      viewportCamera.position.z.toFixed(3),
                                    ),
                                  },
                                ],
                              });
                            }}
                            className="rounded-[4px] px-2 py-1 text-emerald-300 hover:bg-white/10"
                          >
                            添加当前点
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCameraConstraint({
                                ...railCameraConstraint,
                                points: railCameraConstraint.points.slice(0, -1),
                              })
                            }
                            disabled={railCameraConstraint.points.length === 0}
                            className="rounded-[4px] px-2 py-1 text-zinc-400 hover:bg-white/10 disabled:opacity-30"
                          >
                            删除末点
                          </button>
                        </div>
                      </div>
                      <label className="mt-2 block text-[9px] text-zinc-500">
                        速度
                        <input
                          type="range"
                          min={0.01}
                          max={0.5}
                          step={0.01}
                          value={railCameraConstraint.speed}
                          aria-label="路径速度"
                          onChange={(event) =>
                            setCameraConstraint({
                              ...railCameraConstraint,
                              speed: Number(event.target.value),
                            })
                          }
                          className="mt-1 w-full accent-emerald-500"
                        />
                      </label>
                      <label className="mt-1 block text-[9px] text-zinc-500">
                        曲线类型
                        <select
                          value={railCameraConstraint.curve ?? 'polyline'}
                          onChange={(event) =>
                            setCameraConstraint({
                              ...railCameraConstraint,
                              curve: event.target.value as
                                | 'polyline'
                                | 'smooth'
                                | 'bezier',
                            })
                          }
                          aria-label="路径曲线类型"
                          className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-[#242424] px-2 text-[10px] text-zinc-200 outline-none"
                        >
                          <option value="polyline">折线</option>
                          <option value="smooth">Catmull-Rom 平滑</option>
                          <option value="bezier">手控 Bezier</option>
                        </select>
                      </label>
                      {(railCameraConstraint.curve ?? 'polyline') ===
                        'smooth' && (
                        <label className="mt-1 block text-[9px] text-zinc-500">
                          曲线张力
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={railCameraConstraint.tension ?? 0.5}
                            aria-label="曲线张力"
                            onChange={(event) =>
                              setCameraConstraint({
                                ...railCameraConstraint,
                                tension: Number(event.target.value),
                              })
                            }
                            className="mt-1 w-full accent-emerald-500"
                          />
                        </label>
                      )}
                      {railCameraConstraint.curve === 'bezier' &&
                        railSelectedHandles && (
                          <div className="mt-2 rounded-[5px] border border-white/5 bg-black/15 p-2">
                            <div className="flex flex-wrap gap-1">
                              {railCameraConstraint.points.map((_, index) => (
                                <button
                                  key={index}
                                  type="button"
                                  onClick={() =>
                                    setSelectedRailPointIndex(index)
                                  }
                                  className={`h-6 min-w-7 rounded-[4px] px-1 text-[9px] ${
                                    railSelectedPointIndex === index
                                      ? 'bg-emerald-500 text-white'
                                      : 'bg-white/5 text-zinc-400 hover:bg-white/10'
                                  }`}
                                >
                                  P{index + 1}
                                </button>
                              ))}
                            </div>
                            <div className="mt-2 grid grid-cols-2 gap-2">
                              {(
                                [
                                  ['in', '入柄'],
                                  ['out', '出柄'],
                                ] as const
                              ).map(([handleKey, handleLabel]) => (
                                <div key={handleKey}>
                                  <div className="text-[9px] text-zinc-500">
                                    {handleLabel}
                                  </div>
                                  <div className="mt-1 grid grid-cols-3 gap-1">
                                    {(['x', 'y', 'z'] as const).map((axis) => (
                                      <label
                                        key={axis}
                                        className="text-[8px] text-zinc-600"
                                      >
                                        {axis}
                                        <input
                                          type="number"
                                          step={0.05}
                                          aria-label={`贝塞尔${handleLabel} ${axis}`}
                                          value={Number(
                                            railSelectedHandles[
                                              handleKey
                                            ][axis].toFixed(2),
                                          )}
                                          onChange={(event) => {
                                            const handles =
                                              railCameraConstraint.points.map(
                                                (_, index) =>
                                                  railHandlesFor(
                                                    railCameraConstraint,
                                                    index,
                                                  ),
                                              );
                                            handles[railSelectedPointIndex] = {
                                              ...handles[railSelectedPointIndex],
                                              [handleKey]: {
                                                ...handles[railSelectedPointIndex][
                                                  handleKey
                                                ],
                                                [axis]: Number(
                                                  event.target.value,
                                                ),
                                              },
                                            };
                                            setCameraConstraint({
                                              ...railCameraConstraint,
                                              handles,
                                            });
                                          }}
                                          className="mt-0.5 h-6 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none focus:border-emerald-500"
                                        />
                                      </label>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      <label className="mt-1 flex items-center gap-1 text-[9px] text-zinc-400">
                        <input
                          type="checkbox"
                          checked={
                            railCameraConstraint.avoidCollisions ?? false
                          }
                          onChange={(event) =>
                            setCameraConstraint({
                              ...railCameraConstraint,
                              avoidCollisions: event.target.checked,
                            })
                          }
                          aria-label="启用路径避障"
                        />
                        路径避障
                      </label>
                      {(railCameraConstraint.avoidCollisions ?? false) && (
                        <div className="mt-1 grid grid-cols-2 gap-1.5">
                          <label className="text-[9px] text-zinc-500">
                            碰撞模式
                            <select
                              value={
                                railCameraConstraint.collisionMode ?? 'raycast'
                              }
                              onChange={(event) =>
                                setCameraConstraint({
                                  ...railCameraConstraint,
                                  collisionMode: event.target.value as
                                    | 'bounds'
                                    | 'raycast',
                                })
                              }
                              aria-label="路径碰撞模式"
                              className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-[#242424] px-1 text-[9px] text-zinc-200 outline-none"
                            >
                              <option value="raycast">射线检测</option>
                              <option value="bounds">包围盒</option>
                            </select>
                          </label>
                          <label className="text-[9px] text-zinc-500">
                            碰撞半径
                            <input
                              type="number"
                              min={0.05}
                              step={0.05}
                              value={
                                railCameraConstraint.collisionRadius ?? 0.25
                              }
                              onChange={(event) =>
                                setCameraConstraint({
                                  ...railCameraConstraint,
                                  collisionRadius: Math.max(
                                    0.05,
                                    Number(event.target.value),
                                  ),
                                })
                              }
                              aria-label="路径碰撞半径"
                              className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-white/[.06] px-1.5 font-mono text-[9px] text-zinc-200 outline-none"
                            />
                          </label>
                        </div>
                      )}
                      <label className="mt-1 block text-[9px] text-zinc-500">
                        看向对象
                        <select
                          value={railCameraConstraint.lookAtAssetId ?? ''}
                          onChange={(event) =>
                            setCameraConstraint({
                              ...railCameraConstraint,
                              lookAtAssetId: event.target.value || null,
                            })
                          }
                          aria-label="路径看向模型"
                          className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-[#242424] px-2 text-[10px] text-zinc-200 outline-none"
                        >
                          <option value="">沿路径方向</option>
                          {modelAssets.map((item) => (
                            <option key={item.id} value={item.id}>
                              {stageObjectName(item.id, item.name)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="mt-1 flex items-center gap-1 text-[9px] text-zinc-400">
                        <input
                          type="checkbox"
                          checked={railCameraConstraint.loop}
                          onChange={(event) =>
                            setCameraConstraint({
                              ...railCameraConstraint,
                              loop: event.target.checked,
                            })
                          }
                          aria-label="循环路径"
                        />
                        循环路径
                      </label>
                    </div>
                  )}
                  <div className="mt-3 text-[9px] font-medium uppercase tracking-wide text-zinc-500">
                    位置
                  </div>
                  <div className="mt-1 grid grid-cols-3 gap-1.5">
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <label key={axis} className="text-[9px] text-zinc-500">
                        {axis}
                        <input
                          type="number"
                          step={0.1}
                          aria-label={`机位位置 ${axis}`}
                          value={Number(
                            selectedCamera.position[axis].toFixed(2),
                          )}
                          onChange={(event) =>
                            updateCamera(selectedCamera.id, {
                              position: {
                                ...selectedCamera.position,
                                [axis]: Number(event.target.value),
                              },
                            })
                          }
                          className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-white/[.06] px-1.5 font-mono text-[10px] text-white outline-none focus:border-blue-500"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="mt-3 text-[9px] font-medium uppercase tracking-wide text-zinc-500">
                    目标点
                  </div>
                  <div className="mt-1 grid grid-cols-3 gap-1.5">
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <label key={axis} className="text-[9px] text-zinc-500">
                        {axis}
                        <input
                          type="number"
                          step={0.1}
                          aria-label={`机位目标 ${axis}`}
                          value={Number(selectedCamera.target[axis].toFixed(2))}
                          onChange={(event) =>
                            updateCamera(selectedCamera.id, {
                              target: {
                                ...selectedCamera.target,
                                [axis]: Number(event.target.value),
                              },
                            })
                          }
                          className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-white/[.06] px-1.5 font-mono text-[10px] text-white outline-none focus:border-blue-500"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="mt-3 text-[9px] font-medium uppercase tracking-wide text-zinc-500">
                    镜头与画幅
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <label className="text-[9px] text-zinc-500">
                      FOV
                      <input
                        type="number"
                        min={5}
                        max={170}
                        step={1}
                        aria-label="机位 FOV"
                        value={Number(selectedCamera.fov.toFixed(1))}
                        onChange={(event) => {
                          const fov = Math.max(
                            5,
                            Math.min(170, Number(event.target.value)),
                          );
                          updateCamera(selectedCamera.id, {
                            fov,
                            focalLength: Number(
                              stageCameraFovToFocalLength(fov).toFixed(2),
                            ),
                          });
                        }}
                        className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-white/[.06] px-2 font-mono text-[10px] text-white outline-none focus:border-blue-500"
                      />
                    </label>
                    <label className="text-[9px] text-zinc-500">
                      焦距 (mm)
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        step={1}
                        aria-label="机位焦距"
                        value={Number(selectedCameraFocalLength.toFixed(1))}
                        onChange={(event) => {
                          const focalLength = Math.max(
                            1,
                            Math.min(1000, Number(event.target.value)),
                          );
                          updateCamera(selectedCamera.id, {
                            focalLength,
                            fov: Number(
                              stageCameraFocalLengthToFov(
                                focalLength,
                              ).toFixed(2),
                            ),
                          });
                        }}
                        className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-white/[.06] px-2 font-mono text-[10px] text-white outline-none focus:border-blue-500"
                      />
                    </label>
                  </div>
                  <label className="mt-2 block text-[9px] text-zinc-500">
                    画幅比例
                    <select
                      aria-label="机位画幅比例"
                      value={selectedCameraAspectLabel}
                      onChange={(event) => {
                        const ratio = STAGE_CAMERA_ASPECTS.find(
                          (candidate) =>
                            candidate.label === event.target.value,
                        );
                        if (ratio) {
                          updateCamera(selectedCamera.id, {
                            aspect: ratio.value,
                          });
                        }
                      }}
                      className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-[#242424] px-2 font-mono text-[10px] text-zinc-200 outline-none"
                    >
                      {STAGE_CAMERA_ASPECTS.map((ratio) => (
                        <option key={ratio.label} value={ratio.label}>
                          {ratio.label}
                        </option>
                      ))}
                      {!STAGE_CAMERA_ASPECTS.some(
                        (ratio) =>
                          ratio.label === selectedCameraAspectLabel,
                      ) && (
                        <option value={selectedCameraAspectLabel}>
                          {selectedCameraAspectLabel}
                        </option>
                      )}
                    </select>
                  </label>
                  <div className="mt-3 text-[9px] font-medium uppercase tracking-wide text-zinc-500">
                    输出分辨率
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {STAGE_CAMERA_RESOLUTIONS.map((resolution) => {
                      const active =
                        selectedCameraResolution.width === resolution.width &&
                        selectedCameraResolution.height === resolution.height;
                      return (
                        <button
                          key={resolution.label}
                          type="button"
                          aria-label={`机位分辨率 ${resolution.label}`}
                          aria-pressed={active}
                          onClick={() =>
                            updateCamera(selectedCamera.id, {
                              resolution: {
                                width: resolution.width,
                                height: resolution.height,
                              },
                            })
                          }
                          className={`h-6 rounded-[4px] border px-1.5 text-[9px] ${
                            active
                              ? 'border-sky-500/60 bg-sky-500/10 text-sky-200'
                              : 'border-white/10 bg-white/5 text-zinc-400 hover:bg-white/10'
                          }`}
                        >
                          {resolution.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <label className="text-[9px] text-zinc-500">
                      宽
                      <input
                        type="number"
                        min={64}
                        max={8192}
                        aria-label="机位分辨率宽"
                        value={selectedCameraResolution.width}
                        onChange={(event) =>
                          updateCamera(selectedCamera.id, {
                            resolution: {
                              ...selectedCameraResolution,
                              width: Math.max(
                                64,
                                Math.min(8192, Number(event.target.value)),
                              ),
                            },
                          })
                        }
                        className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-white/[.06] px-2 font-mono text-[10px] text-white outline-none focus:border-blue-500"
                      />
                    </label>
                    <label className="text-[9px] text-zinc-500">
                      高
                      <input
                        type="number"
                        min={64}
                        max={8192}
                        aria-label="机位分辨率高"
                        value={selectedCameraResolution.height}
                        onChange={(event) =>
                          updateCamera(selectedCamera.id, {
                            resolution: {
                              ...selectedCameraResolution,
                              height: Math.max(
                                64,
                                Math.min(8192, Number(event.target.value)),
                              ),
                            },
                          })
                        }
                        className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-white/[.06] px-2 font-mono text-[10px] text-white outline-none focus:border-blue-500"
                      />
                    </label>
                  </div>
                  <label className="mt-3 flex items-center gap-1.5 text-[9px] text-zinc-400">
                    <input
                      type="checkbox"
                      checked={selectedCamera.showName === true}
                      onChange={(event) =>
                        updateCamera(selectedCamera.id, {
                          showName: event.target.checked,
                        })
                      }
                      aria-label="切换场景相机标签"
                    />
                    显示机位名称
                  </label>
                  {selectedCamera.showName && (
                    <div className="mt-1 grid grid-cols-3 gap-1">
                      {(
                        [
                          ['showNameOffsetY', '偏移Y', 0.05],
                          ['showNameScale', '缩放', 0.05],
                          ['showNameOpacity', '透明度', 0.05],
                        ] as const
                      ).map(([field, label, step]) => (
                        <label
                          key={field}
                          className="text-[8px] text-zinc-500"
                        >
                          {label}
                          <input
                            type="number"
                            step={step}
                            aria-label={`机位名称 ${label}`}
                            value={
                              field === 'showNameOffsetY'
                                ? selectedCamera.showNameOffsetY ?? 0
                                : field === 'showNameScale'
                                  ? selectedCamera.showNameScale ?? 1
                                  : selectedCamera.showNameOpacity ?? 0.92
                            }
                            onChange={(event) =>
                              updateCamera(selectedCamera.id, {
                                [field]: Number(event.target.value),
                              })
                            }
                            className="mt-1 h-6 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  )}
                  <label className="mt-2 block text-[9px] text-zinc-500">
                    第一人称绑定
                    <select
                      aria-label="机位第一人称绑定"
                      value={selectedCamera.bindToHeadOf ?? ''}
                      onChange={(event) =>
                        updateCamera(selectedCamera.id, {
                          bindToHeadOf: event.target.value || null,
                        })
                      }
                      className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-[#242424] px-2 text-[10px] text-zinc-200 outline-none"
                    >
                      <option value="">不绑定角色</option>
                      {modelAssets.map((item) => (
                        <option key={item.id} value={item.id}>
                          {stageObjectName(item.id, item.name)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => activateCamera(selectedCamera.id)}
                      className="flex h-8 flex-1 items-center justify-center gap-1 rounded-[5px] bg-blue-600 text-[10px] text-white hover:bg-blue-500"
                    >
                      <Camera size={12} />
                      激活机位
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const viewportCamera = cameraRef.current;
                        const controls = orbitControlsRef.current;
                        if (!viewportCamera || !controls) return;
                        updateCamera(selectedCamera.id, {
                          position: {
                            x: Number(viewportCamera.position.x.toFixed(3)),
                            y: Number(viewportCamera.position.y.toFixed(3)),
                            z: Number(viewportCamera.position.z.toFixed(3)),
                          },
                          target: {
                            x: Number(controls.target.x.toFixed(3)),
                            y: Number(controls.target.y.toFixed(3)),
                            z: Number(controls.target.z.toFixed(3)),
                          },
                          fov: Number(viewportCamera.fov.toFixed(2)),
                          focalLength: Number(
                            stageCameraFovToFocalLength(
                              viewportCamera.fov,
                            ).toFixed(2),
                          ),
                        });
                      }}
                      className="flex h-8 flex-1 items-center justify-center gap-1 rounded-[5px] border border-white/10 bg-white/5 text-[10px] text-zinc-300 hover:bg-white/10"
                    >
                      <Link2 size={12} />
                      捕获视图
                    </button>
                  </div>
                </div>
              ) : activePanel === 'inspector' && selectedTransform ? (
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-zinc-300">
                      模型变换
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        title={selectedTransform.visible ? '隐藏模型' : '显示模型'}
                        onClick={() =>
                          updateTransform({
                            visible: !selectedTransform.visible,
                          })
                        }
                        className="grid size-7 place-items-center rounded text-zinc-400 hover:bg-white/10 hover:text-white"
                      >
                        {selectedTransform.visible ? (
                          <Eye size={12} />
                        ) : (
                          <EyeOff size={12} />
                        )}
                      </button>
                      <button
                        type="button"
                        title="重置变换"
                        onClick={() =>
                          updateTransform({
                            x: 0,
                            y: 0,
                            z: 0,
                            scale: 1,
                            rotationY: 0,
                            visible: true,
                          })
                        }
                        className="grid size-7 place-items-center rounded text-zinc-400 hover:bg-white/10 hover:text-white"
                      >
                        <RotateCcw size={12} />
                      </button>
                    </div>
                  </div>
                  <label className="mt-3 block text-[9px] text-zinc-500">
                    父对象
                    <select
                      aria-label="对象父级"
                      value={objectParents[selectedAssetId] ?? ''}
                      onChange={(event) =>
                        setStageObjectParent(
                          selectedAssetId,
                          event.target.value || null,
                        )
                      }
                      disabled={!onObjectParentsChange}
                      className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-[#242424] px-2 text-[10px] text-zinc-200 outline-none disabled:opacity-40"
                    >
                      <option value="">场景根节点</option>
                      {modelAssets
                        .filter(
                          (item) =>
                            item.id !== selectedAssetId &&
                            stageObjectCanUseParent(
                              selectedAssetId,
                              item.id,
                              objectParents,
                            ),
                        )
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {stageObjectName(item.id, item.name)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {transformFields.map(([key, value]) => (
                      <label key={key} className="text-[9px] text-zinc-500">
                        {key}
                        <input
                          type="number"
                          step={key === 'scale' ? 0.1 : 0.2}
                          aria-label={`模型变换 ${key}`}
                          value={Number(value.toFixed(2))}
                          onChange={(event) =>
                            updateTransform({
                              [key]: Number(event.target.value),
                            })
                          }
                          className="mt-1 h-7 w-full rounded-[5px] border border-white/10 bg-white/[.06] px-2 font-mono text-[10px] text-white outline-none focus:border-blue-500"
                        />
                      </label>
                    ))}
                  </div>
                  {selectedMannequin && (
                    <div
                      data-stage-mannequin-controls="1"
                      className="mt-4 border-t border-white/5 pt-3"
                    >
                      <div className="text-[10px] font-semibold text-zinc-300">
                        角色颜色
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-1">
                        {STAGE_MANNEQUIN_COLORS.map((color) => {
                          const active =
                            selectedMannequin.color.toLowerCase() ===
                            color.hex.toLowerCase();
                          return (
                            <button
                              key={color.hex}
                              type="button"
                              aria-label={`设置角色颜色 ${color.label}`}
                              aria-pressed={active}
                              onClick={() =>
                                updateMannequin(selectedMannequin.id, {
                                  color: color.hex,
                                })
                              }
                              className={`flex items-center gap-1 rounded-[4px] border px-2 py-1 text-[10px] transition-colors ${
                                active
                                  ? 'border-white/20 bg-white/10 text-white'
                                  : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                              }`}
                            >
                              <span
                                className="size-3 rounded-full border border-white/10"
                                style={{ backgroundColor: color.hex }}
                              />
                              {color.label}
                            </button>
                          );
                        })}
                      </div>
                      <label className="mt-2 flex h-8 items-center justify-between rounded-[4px] border border-white/10 bg-white/5 px-2 text-[10px] text-zinc-400">
                        自定义颜色
                        <input
                          type="color"
                          aria-label="角色自定义颜色"
                          value={selectedMannequin.color}
                          onChange={(event) =>
                            updateMannequin(selectedMannequin.id, {
                              color: event.target.value,
                            })
                          }
                          className="size-6 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>

                      <div className="mt-4 flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-zinc-300">
                          姿势预设
                        </span>
                        <span className="text-[9px] text-zinc-600">
                          点击应用，双击自定义项改名
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {Object.entries(posePresets).map(([presetId, preset]) => {
                          const custom = presetId in customPosePresets;
                          const editing = editingPosePresetId === presetId;
                          if (editing) {
                            return (
                              <input
                                key={presetId}
                                autoFocus
                                value={editingPosePresetLabel}
                                aria-label="自定义姿势名称"
                                onChange={(event) =>
                                  setEditingPosePresetLabel(event.target.value)
                                }
                                onBlur={() =>
                                  commitCustomPosePresetLabel(presetId)
                                }
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') {
                                    event.preventDefault();
                                    commitCustomPosePresetLabel(presetId);
                                  } else if (event.key === 'Escape') {
                                    event.preventDefault();
                                    setEditingPosePresetId(null);
                                    setEditingPosePresetLabel('');
                                  }
                                }}
                                className="h-7 w-24 rounded-[4px] border border-sky-500/60 bg-[#1c1c1c] px-2 text-[10px] text-white outline-none"
                              />
                            );
                          }
                          return (
                            <div
                              key={presetId}
                              className="group relative"
                            >
                              <button
                                type="button"
                                aria-label={`应用姿势 ${preset.label}`}
                                aria-pressed={
                                  selectedMannequin.posePreset === presetId
                                }
                                onClick={() => applyPosePreset(presetId)}
                                onDoubleClick={() => {
                                  if (!custom) return;
                                  setEditingPosePresetId(presetId);
                                  setEditingPosePresetLabel(preset.label);
                                }}
                                className={`h-7 rounded-[4px] border px-2 text-[10px] transition-colors ${
                                  custom ? 'pr-6' : ''
                                } ${
                                  selectedMannequin.posePreset === presetId
                                    ? 'border-sky-500/60 bg-sky-500/10 text-sky-200'
                                    : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                                }`}
                              >
                                {preset.label}
                              </button>
                              {custom && (
                                <button
                                  type="button"
                                  aria-label={`删除姿势预设 ${preset.label}`}
                                  title="删除自定义预设"
                                  onClick={() =>
                                    deleteCustomPosePreset(presetId)
                                  }
                                  className="absolute -right-1 -top-1 hidden size-4 place-items-center rounded-full border border-white/10 bg-[#1f1f1f] text-zinc-400 hover:text-rose-300 group-hover:grid"
                                >
                                  <X size={8} />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        aria-label="保存当前姿势为自定义预设"
                        title="将当前小白人姿势加入自定义预设"
                        onClick={addCustomPosePreset}
                        className="mt-2 flex h-7 w-full items-center justify-center rounded-[4px] border border-white/10 bg-white/5 text-[10px] text-zinc-300 hover:bg-white/10"
                      >
                        + 保存当前姿势
                      </button>
                      <div className="mt-1.5 text-[9px] text-zinc-600">
                        提示: Tab 进入姿态模式精细控制关节
                      </div>
                    </div>
                  )}
                  {selectedClipOptions.length > 0 && (
                    <div className="mt-4 border-t border-white/5 pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-zinc-300">
                          动画片段
                        </span>
                        <span className="text-[9px] text-zinc-600">
                          {selectedClipOptions.length} clips
                        </span>
                      </div>
                      <select
                        value={Math.min(
                          selectedAnimationClipState.clipIndex,
                          selectedClipOptions.length - 1,
                        )}
                        onChange={(event) =>
                          updateAnimationClipState({
                            clipIndex: Number(event.target.value),
                            playing: false,
                          })
                        }
                        aria-label="动画片段"
                        className="mt-2 h-8 w-full rounded-[5px] border border-white/10 bg-[#242424] px-2 text-[10px] text-zinc-200 outline-none"
                      >
                        {selectedClipOptions.map((clip, index) => (
                          <option key={`${clip.name}-${index}`} value={index}>
                            {clip.name} · {clip.duration.toFixed(2)}s
                          </option>
                        ))}
                      </select>
                      <select
                        value={
                          typeof selectedAnimationClipState.secondaryClipIndex ===
                          'number'
                            ? selectedAnimationClipState.secondaryClipIndex
                            : ''
                        }
                        onChange={(event) =>
                          updateAnimationClipState({
                            secondaryClipIndex:
                              event.target.value === ''
                                ? null
                                : Number(event.target.value),
                          })
                        }
                        aria-label="混合动画片段"
                        className="mt-1.5 h-8 w-full rounded-[5px] border border-white/10 bg-[#242424] px-2 text-[10px] text-zinc-200 outline-none"
                      >
                        <option value="">不混合其他片段</option>
                        {selectedClipOptions.map((clip, index) =>
                          index ===
                          selectedAnimationClipState.clipIndex ? null : (
                            <option key={`${clip.name}-${index}`} value={index}>
                              混合 · {clip.name}
                            </option>
                          ),
                        )}
                      </select>
                      {typeof selectedAnimationClipState.secondaryClipIndex ===
                        'number' && (
                        <label className="mt-1.5 block text-[9px] text-zinc-500">
                          混合权重{' '}
                          {(
                            (selectedAnimationClipState.blendWeight ?? 0.5) *
                            100
                          ).toFixed(0)}
                          %
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={selectedAnimationClipState.blendWeight ?? 0.5}
                            aria-label="动画混合权重"
                            onChange={(event) =>
                              updateAnimationClipState({
                                blendWeight: Number(event.target.value),
                              })
                            }
                            className="mt-1 w-full accent-sky-500"
                          />
                        </label>
                      )}
                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={
                            selectedAnimationClipState.playing
                              ? '暂停动画片段'
                              : '播放动画片段'
                          }
                          onClick={() =>
                            updateAnimationClipState({
                              playing: !selectedAnimationClipState.playing,
                            })
                          }
                          className="grid size-7 place-items-center rounded-[4px] bg-[#3a3a3a] text-white hover:bg-[#454545]"
                        >
                          {selectedAnimationClipState.playing ? (
                            <Pause size={12} />
                          ) : (
                            <Play size={12} />
                          )}
                        </button>
                        <label className="flex flex-1 items-center gap-1 text-[9px] text-zinc-500">
                          速度
                          <input
                            type="number"
                            min={0.05}
                            max={8}
                            step={0.05}
                            value={selectedAnimationClipState.speed}
                            onChange={(event) =>
                              updateAnimationClipState({
                                speed: Number(event.target.value),
                              })
                            }
                            aria-label="动画速度"
                            className="h-7 w-14 rounded-[4px] border border-white/10 bg-white/[.06] px-1.5 font-mono text-[10px] text-zinc-200 outline-none"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-[9px] text-zinc-400">
                          <input
                            type="checkbox"
                            checked={selectedAnimationClipState.loop}
                            onChange={(event) =>
                              updateAnimationClipState({
                                loop: event.target.checked,
                              })
                            }
                            aria-label="循环动画片段"
                          />
                          循环
                        </label>
                      </div>
                      <div className="mt-3 rounded-[6px] border border-sky-500/20 bg-sky-500/[.05] p-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-[9px] text-sky-100">
                            <input
                              type="checkbox"
                              checked={selectedAnimationSequence.enabled}
                              onChange={(event) => {
                                const enabled = event.target.checked;
                                const steps =
                                  enabled &&
                                  selectedAnimationSequence.steps.length === 0
                                    ? [
                                        createAnimationSequenceStep(
                                          selectedAnimationClipState.clipIndex,
                                          createId('sequence-step'),
                                        ),
                                      ]
                                    : selectedAnimationSequence.steps;
                                updateAnimationSequence({
                                  ...selectedAnimationSequence,
                                  enabled,
                                  steps,
                                });
                              }}
                              aria-label="启用动画序列"
                              disabled={sequencePlaying}
                            />
                            条件动画序列
                          </label>
                          <div className="flex items-center gap-1">
                            <label className="flex items-center gap-1 text-[8px] text-zinc-400">
                              <input
                                type="checkbox"
                                checked={selectedAnimationSequence.loop}
                                onChange={(event) =>
                                  updateAnimationSequence({
                                    ...selectedAnimationSequence,
                                    loop: event.target.checked,
                                  })
                                }
                                aria-label="循环动画序列"
                                disabled={sequencePlaying}
                              />
                              循环
                            </label>
                            <button
                              type="button"
                              aria-label={
                                sequencePlaying
                                  ? '停止动画序列'
                                  : '播放动画序列'
                              }
                              disabled={
                                !selectedAnimationSequence.enabled ||
                                selectedAnimationSequence.steps.length === 0
                              }
                              onClick={toggleAnimationSequencePlayback}
                              className="grid size-6 place-items-center rounded-[4px] bg-sky-600 text-white disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              {sequencePlaying ? (
                                <Pause size={10} />
                              ) : (
                                <Play size={10} />
                              )}
                            </button>
                          </div>
                        </div>
                        <div className="mt-2 space-y-1.5">
                          {selectedAnimationSequence.steps.map(
                            (step, stepIndex) => {
                              const activeStep =
                                selectedSequencePlayback?.stepIndex ===
                                stepIndex;
                              return (
                                <div
                                  key={step.id}
                                  data-stage-animation-sequence-step={
                                    stepIndex
                                  }
                                  className={`rounded-[5px] border p-1.5 ${
                                    activeStep
                                      ? 'border-sky-400/70 bg-sky-500/10'
                                      : 'border-white/10 bg-black/20'
                                  }`}
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="text-[8px] font-semibold text-zinc-300">
                                      序列步骤 {stepIndex + 1}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label={`删除动画序列步骤 ${stepIndex + 1}`}
                                      disabled={sequencePlaying}
                                      onClick={() =>
                                        removeAnimationSequenceStep(step.id)
                                      }
                                      className="rounded px-1 text-[8px] text-rose-400 hover:bg-rose-500/10 disabled:opacity-35"
                                    >
                                      删除
                                    </button>
                                  </div>
                                  <select
                                    value={step.clipIndex}
                                    onChange={(event) =>
                                      updateAnimationSequenceStep(step.id, {
                                        clipIndex: Number(event.target.value),
                                      })
                                    }
                                    aria-label={`动画序列步骤 ${stepIndex + 1} 片段`}
                                    disabled={sequencePlaying}
                                    className="mt-1 h-6 w-full rounded-[3px] border border-white/10 bg-[#242424] px-1 text-[8px] text-zinc-200 outline-none"
                                  >
                                    {selectedClipOptions.map(
                                      (clip, clipIndex) => (
                                        <option
                                          key={`${clip.name}-${clipIndex}`}
                                          value={clipIndex}
                                        >
                                          {clip.name}
                                        </option>
                                      ),
                                    )}
                                  </select>
                                  <select
                                    value={step.trigger}
                                    onChange={(event) =>
                                      updateAnimationSequenceStep(step.id, {
                                        trigger: event.target
                                          .value as CanvasStageAnimationSequenceTrigger,
                                      })
                                    }
                                    aria-label={`动画序列步骤 ${stepIndex + 1} 条件`}
                                    disabled={sequencePlaying}
                                    className="mt-1 h-6 w-full rounded-[3px] border border-white/10 bg-[#242424] px-1 text-[8px] text-zinc-200 outline-none"
                                  >
                                    <option value="clip-end">片段播放结束</option>
                                    <option value="clip-loop">首次循环结束</option>
                                    <option value="elapsed">等待指定时长</option>
                                  </select>
                                  <div className="mt-1 grid grid-cols-2 gap-1">
                                    <label className="text-[7px] text-zinc-500">
                                      次数
                                      <input
                                        type="number"
                                        min={1}
                                        max={20}
                                        value={step.playLoops}
                                        onChange={(event) =>
                                          updateAnimationSequenceStep(
                                            step.id,
                                            {
                                              playLoops: Number(
                                                event.target.value,
                                              ),
                                            },
                                          )
                                        }
                                        aria-label={`动画序列步骤 ${stepIndex + 1} 播放次数`}
                                        disabled={sequencePlaying}
                                        className="mt-0.5 h-5 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none"
                                      />
                                    </label>
                                    <label className="text-[7px] text-zinc-500">
                                      速度
                                      <input
                                        type="number"
                                        min={0.05}
                                        max={8}
                                        step={0.05}
                                        value={step.speed}
                                        onChange={(event) =>
                                          updateAnimationSequenceStep(
                                            step.id,
                                            {
                                              speed: Number(
                                                event.target.value,
                                              ),
                                            },
                                          )
                                        }
                                        aria-label={`动画序列步骤 ${stepIndex + 1} 速度`}
                                        disabled={sequencePlaying}
                                        className="mt-0.5 h-5 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none"
                                      />
                                    </label>
                                    <label className="text-[7px] text-zinc-500">
                                      等待秒数
                                      <input
                                        type="number"
                                        min={0}
                                        max={60}
                                        step={0.05}
                                        value={step.delaySeconds}
                                        onChange={(event) =>
                                          updateAnimationSequenceStep(
                                            step.id,
                                            {
                                              delaySeconds: Number(
                                                event.target.value,
                                              ),
                                            },
                                          )
                                        }
                                        aria-label={`动画序列步骤 ${stepIndex + 1} 等待秒数`}
                                        disabled={
                                          sequencePlaying ||
                                          step.trigger !== 'elapsed'
                                        }
                                        className="mt-0.5 h-5 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none disabled:opacity-35"
                                      />
                                    </label>
                                    <label className="text-[7px] text-zinc-500">
                                      淡入秒数
                                      <input
                                        type="number"
                                        min={0}
                                        max={5}
                                        step={0.05}
                                        value={step.fadeSeconds}
                                        onChange={(event) =>
                                          updateAnimationSequenceStep(
                                            step.id,
                                            {
                                              fadeSeconds: Number(
                                                event.target.value,
                                              ),
                                            },
                                          )
                                        }
                                        aria-label={`动画序列步骤 ${stepIndex + 1} 淡入秒数`}
                                        disabled={sequencePlaying}
                                        className="mt-0.5 h-5 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none"
                                      />
                                    </label>
                                  </div>
                                  <select
                                    value={
                                      typeof step.secondaryClipIndex === 'number'
                                        ? step.secondaryClipIndex
                                        : ''
                                    }
                                    onChange={(event) =>
                                      updateAnimationSequenceStep(step.id, {
                                        secondaryClipIndex:
                                          event.target.value === ''
                                            ? null
                                            : Number(event.target.value),
                                      })
                                    }
                                    aria-label={`动画序列步骤 ${stepIndex + 1} 混合片段`}
                                    disabled={sequencePlaying}
                                    className="mt-1 h-6 w-full rounded-[3px] border border-white/10 bg-[#242424] px-1 text-[8px] text-zinc-200 outline-none"
                                  >
                                    <option value="">不混合片段</option>
                                    {selectedClipOptions.map(
                                      (clip, clipIndex) =>
                                        clipIndex === step.clipIndex ? null : (
                                          <option
                                            key={`${clip.name}-${clipIndex}`}
                                            value={clipIndex}
                                          >
                                            混合 · {clip.name}
                                          </option>
                                        ),
                                    )}
                                  </select>
                                </div>
                              );
                            },
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={addAnimationSequenceStep}
                          disabled={sequencePlaying}
                          className="mt-1.5 h-6 w-full rounded-[4px] border border-sky-400/20 bg-sky-500/10 text-[8px] text-sky-200 hover:bg-sky-500/15 disabled:opacity-35"
                        >
                          + 动画序列步骤
                        </button>
                      </div>
                    </div>
                  )}
                  {selectedBoneOptions.length > 0 && (
                    <div className="mt-4 border-t border-white/5 pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-zinc-300">
                          骨骼姿态
                        </span>
                        <span className="text-[9px] text-zinc-600">
                          {selectedBoneOptions.length} bones
                        </span>
                        <button
                          type="button"
                          aria-label={
                            poseMode ? '退出姿态模式' : '进入姿态模式'
                          }
                          onClick={poseMode ? exitPoseMode : enterPoseMode}
                          className={`h-6 rounded-[4px] border px-2 text-[9px] ${
                            poseMode
                              ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                              : 'border-white/10 bg-white/5 text-zinc-400 hover:bg-white/10'
                          }`}
                        >
                          {poseMode ? '姿态中' : '姿态模式'}
                        </button>
                      </div>
                      <select
                        value={effectiveSelectedBoneName}
                        onChange={(event) => {
                          setSelectedBoneName(event.target.value);
                          if (poseMode) setPoseBoneName(event.target.value);
                        }}
                        aria-label="骨骼"
                        className="mt-2 h-8 w-full rounded-[5px] border border-white/10 bg-[#242424] px-2 text-[10px] text-zinc-200 outline-none"
                      >
                        {selectedBoneOptions.map((bone) => (
                          <option key={bone.name} value={bone.name}>
                            {bone.name}
                          </option>
                        ))}
                      </select>
                      <div className="mt-1 text-[8px] text-zinc-600">
                        父骨骼：
                        {selectedBoneOptions.find(
                          (bone) => bone.name === effectiveSelectedBoneName,
                        )?.parentName ?? '无'}
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-1.5">
                        {(['rotationX', 'rotationY', 'rotationZ'] as const).map(
                          (axis) => (
                            <label
                              key={axis}
                              className="text-[8px] text-zinc-500"
                            >
                              {axis.replace('rotation', 'R')}
                              <input
                                type="number"
                                step={0.05}
                                value={Number(
                                  selectedBonePose[axis].toFixed(3),
                                )}
                                onChange={(event) =>
                                  updateSelectedBonePose({
                                    [axis]: Number(event.target.value),
                                  })
                                }
                                aria-label={`骨骼旋转 ${axis}`}
                                className="mt-1 h-7 w-full rounded-[4px] border border-white/10 bg-white/[.06] px-1.5 font-mono text-[10px] text-zinc-200 outline-none focus:border-sky-500"
                              />
                            </label>
                          ),
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedBonePose({
                            rotationX: 0,
                            rotationY: 0,
                            rotationZ: 0,
                          })
                        }
                        className="mt-2 h-7 w-full rounded-[4px] border border-white/10 bg-white/5 text-[9px] text-zinc-400 hover:bg-white/10 hover:text-white"
                      >
                        重置当前骨骼
                      </button>
                      {selectedIkConstraint ? (
                        <div className="mt-2 rounded-[5px] border border-violet-500/20 bg-violet-500/[.06] p-2">
                          <div className="flex items-center justify-between text-[9px] text-zinc-400">
                            <label className="flex items-center gap-1">
                              <input
                                type="checkbox"
                                checked={selectedIkConstraint.enabled}
                                onChange={(event) =>
                                  updateSelectedIkConstraint({
                                    enabled: event.target.checked,
                                  })
                                }
                                aria-label="启用骨骼 IK"
                              />
                              IK 约束
                            </label>
                            <button
                              type="button"
                              aria-label="删除骨骼 IK"
                              onClick={() => {
                                updateIkConstraints((current) =>
                                  current.filter(
                                    (constraint) =>
                                      constraint.id !==
                                      selectedIkConstraint.id,
                                  ),
                                );
                                setSelectedIkConstraintId('');
                              }}
                              className="rounded px-1 text-rose-400 hover:bg-rose-500/10"
                            >
                              删除
                            </button>
                          </div>
                          <div className="mt-2 text-[8px] text-zinc-500">
                            IK 目标点
                          </div>
                          <div className="mt-1 grid grid-cols-3 gap-1">
                            {(['x', 'y', 'z'] as const).map((axis) => (
                              <label
                                key={axis}
                                className="text-[8px] text-zinc-600"
                              >
                                {axis}
                                <input
                                  type="number"
                                  step={0.05}
                                  value={Number(
                                    selectedIkConstraint.target[axis].toFixed(
                                      2,
                                    ),
                                  )}
                                  onChange={(event) =>
                                    updateSelectedIkConstraint({
                                      target: {
                                        ...selectedIkConstraint.target,
                                        [axis]: Number(event.target.value),
                                      },
                                    })
                                  }
                                  aria-label={`IK 目标 ${axis}`}
                                  className="mt-0.5 h-6 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none focus:border-violet-500"
                                />
                              </label>
                            ))}
                          </div>
                          <div className="mt-2 text-[8px] text-zinc-500">
                            Pole 目标
                          </div>
                          <div className="mt-1 grid grid-cols-3 gap-1">
                            {(['x', 'y', 'z'] as const).map((axis) => (
                              <label
                                key={axis}
                                className="text-[8px] text-zinc-600"
                              >
                                {axis}
                                <input
                                  type="number"
                                  step={0.05}
                                  value={Number(
                                    (
                                      selectedIkConstraint.poleTarget?.[axis] ??
                                      0
                                    ).toFixed(2),
                                  )}
                                  onChange={(event) =>
                                    updateSelectedIkConstraint({
                                      poleTarget: {
                                        x:
                                          selectedIkConstraint.poleTarget?.x ??
                                          0,
                                        y:
                                          selectedIkConstraint.poleTarget?.y ??
                                          0,
                                        z:
                                          selectedIkConstraint.poleTarget?.z ??
                                          0,
                                        [axis]: Number(event.target.value),
                                      },
                                    })
                                  }
                                  aria-label={`IK Pole ${axis}`}
                                  className="mt-0.5 h-6 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none focus:border-violet-500"
                                />
                              </label>
                            ))}
                          </div>
                          <label className="mt-2 flex items-center gap-1 text-[8px] text-zinc-400">
                            <input
                              type="checkbox"
                              checked={selectedIkConstraint.lockTarget ?? true}
                              onChange={(event) =>
                                updateSelectedIkConstraint({
                                  lockTarget: event.target.checked,
                                })
                              }
                              aria-label="锁定 IK 目标"
                            />
                            锁定目标点
                          </label>
                          <div className="mt-1 flex items-center gap-2">
                            <label className="flex items-center gap-1 text-[8px] text-zinc-400">
                              <input
                                type="checkbox"
                                checked={
                                  selectedIkConstraint.footPlant ?? false
                                }
                                onChange={(event) =>
                                  updateSelectedIkConstraint({
                                    footPlant: event.target.checked,
                                    ...(event.target.checked
                                      ? {
                                          plantedY:
                                            selectedIkConstraint.plantedY ??
                                            selectedIkConstraint.target.y,
                                        }
                                      : {}),
                                  })
                                }
                                aria-label="脚部锁定"
                              />
                              脚部锁定
                            </label>
                            {selectedIkConstraint.footPlant && (
                              <label className="flex flex-1 items-center gap-1 text-[8px] text-zinc-500">
                                高度
                                <input
                                  type="number"
                                  step={0.05}
                                  value={
                                    selectedIkConstraint.plantedY ?? 0
                                  }
                                  onChange={(event) =>
                                    updateSelectedIkConstraint({
                                      plantedY: Number(event.target.value),
                                    })
                                  }
                                  aria-label="脚部锁定高度"
                                  className="h-6 min-w-0 flex-1 rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none"
                                />
                              </label>
                            )}
                          </div>
                          <div className="mt-2 rounded-[4px] border border-white/5 bg-black/15 px-1.5 py-1">
                            <label className="flex items-center gap-1 text-[8px] text-zinc-400">
                              <input
                                type="checkbox"
                                checked={
                                  selectedIkConstraint.collisionAvoidance ??
                                  false
                                }
                                onChange={(event) =>
                                  updateSelectedIkConstraint({
                                    collisionAvoidance:
                                      event.target.checked,
                                    collisionRadius:
                                      selectedIkConstraint.collisionRadius ??
                                      0.12,
                                    collisionIterations:
                                      selectedIkConstraint
                                        .collisionIterations ?? 2,
                                  })
                                }
                                aria-label="启用 IK 自碰撞"
                              />
                              自碰撞规避
                            </label>
                            <div className="mt-1 grid grid-cols-2 gap-1">
                              <label className="text-[7px] text-zinc-500">
                                碰撞半径
                                <input
                                  type="number"
                                  min={0.01}
                                  max={1}
                                  step={0.01}
                                  value={
                                    selectedIkConstraint.collisionRadius ??
                                    0.12
                                  }
                                  onChange={(event) =>
                                    updateSelectedIkConstraint({
                                      collisionRadius: Number(
                                        event.target.value,
                                      ),
                                    })
                                  }
                                  aria-label="IK 碰撞半径"
                                  disabled={
                                    !selectedIkConstraint.collisionAvoidance
                                  }
                                  className="mt-0.5 h-6 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none disabled:opacity-35"
                                />
                              </label>
                              <label className="text-[7px] text-zinc-500">
                                避障迭代
                                <input
                                  type="number"
                                  min={1}
                                  max={4}
                                  step={1}
                                  value={
                                    selectedIkConstraint
                                      .collisionIterations ?? 2
                                  }
                                  onChange={(event) =>
                                    updateSelectedIkConstraint({
                                      collisionIterations: Number(
                                        event.target.value,
                                      ),
                                    })
                                  }
                                  aria-label="IK 避障迭代"
                                  disabled={
                                    !selectedIkConstraint.collisionAvoidance
                                  }
                                  className="mt-0.5 h-6 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none disabled:opacity-35"
                                />
                              </label>
                            </div>
                          </div>
                          <div className="mt-2 text-[8px] text-zinc-500">
                            关节限制（度）
                          </div>
                          <div className="mt-1 space-y-1">
                            {(['x', 'y', 'z'] as const).map((axis) => (
                              <div
                                key={axis}
                                className="grid grid-cols-[16px_1fr_1fr] items-center gap-1 text-[8px] text-zinc-600"
                              >
                                <span>{axis.toUpperCase()}</span>
                                <input
                                  type="number"
                                  value={
                                    selectedIkConstraint.jointLimits?.[axis]
                                      ?.min ?? -180
                                  }
                                  onChange={(event) =>
                                    updateSelectedIkConstraint({
                                      jointLimits: {
                                        x:
                                          selectedIkConstraint.jointLimits?.x ??
                                          { min: -180, max: 180 },
                                        y:
                                          selectedIkConstraint.jointLimits?.y ??
                                          { min: -180, max: 180 },
                                        z:
                                          selectedIkConstraint.jointLimits?.z ??
                                          { min: -180, max: 180 },
                                        [axis]: {
                                          min: Number(event.target.value),
                                          max:
                                            selectedIkConstraint
                                              .jointLimits?.[axis]?.max ?? 180,
                                        },
                                      },
                                    })
                                  }
                                  aria-label={`IK 关节限制 ${axis} 最小`}
                                  className="h-6 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none"
                                />
                                <input
                                  type="number"
                                  value={
                                    selectedIkConstraint.jointLimits?.[axis]
                                      ?.max ?? 180
                                  }
                                  onChange={(event) =>
                                    updateSelectedIkConstraint({
                                      jointLimits: {
                                        x:
                                          selectedIkConstraint.jointLimits?.x ??
                                          { min: -180, max: 180 },
                                        y:
                                          selectedIkConstraint.jointLimits?.y ??
                                          { min: -180, max: 180 },
                                        z:
                                          selectedIkConstraint.jointLimits?.z ??
                                          { min: -180, max: 180 },
                                        [axis]: {
                                          min:
                                            selectedIkConstraint
                                              .jointLimits?.[axis]?.min ?? -180,
                                          max: Number(event.target.value),
                                        },
                                      },
                                    })
                                  }
                                  aria-label={`IK 关节限制 ${axis} 最大`}
                                  className="h-6 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none"
                                />
                              </div>
                            ))}
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-1.5">
                            <label className="text-[8px] text-zinc-500">
                              链长
                              <input
                                type="number"
                                min={2}
                                max={12}
                                value={selectedIkConstraint.chainLength}
                                onChange={(event) =>
                                  updateSelectedIkConstraint({
                                    chainLength: Math.max(
                                      2,
                                      Math.min(
                                        12,
                                        Number(event.target.value),
                                      ),
                                    ),
                                  })
                                }
                                aria-label="IK 链长"
                                className="mt-0.5 h-6 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none"
                              />
                            </label>
                            <label className="text-[8px] text-zinc-500">
                              迭代
                              <input
                                type="number"
                                min={1}
                                max={30}
                                value={selectedIkConstraint.iterations}
                                onChange={(event) =>
                                  updateSelectedIkConstraint({
                                    iterations: Math.max(
                                      1,
                                      Math.min(
                                        30,
                                        Number(event.target.value),
                                      ),
                                    ),
                                  })
                                }
                                aria-label="IK 迭代"
                                className="mt-0.5 h-6 w-full rounded-[3px] border border-white/10 bg-white/[.06] px-1 font-mono text-[8px] text-zinc-200 outline-none"
                              />
                            </label>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={addIkConstraint}
                          className="mt-1.5 h-7 w-full rounded-[4px] border border-violet-500/20 bg-violet-500/10 text-[9px] text-violet-300 hover:bg-violet-500/15"
                        >
                          + IK 约束
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : activePanel === 'inspector' ? (
                <div className="text-[11px] text-zinc-500">
                  选择场景对象后显示变换属性。
                </div>
              ) : (
                <div className="space-y-2 text-[11px] text-zinc-500">
                  <div className="rounded-[5px] border border-white/5 bg-black/20 px-2 py-1.5">
                    相机 · PerspectiveCamera
                  </div>
                  <div className="rounded-[5px] border border-white/5 bg-black/20 px-2 py-1.5">
                    灯光 · 环境光 + 主方向光
                  </div>
                  <div className="rounded-[5px] border border-white/5 bg-black/20 px-2 py-1.5">
                    网格 · {showGrid ? '显示' : '隐藏'}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>

        <div className="relative h-[150px] shrink-0 border-t border-[#181818] bg-[#242424]">
          <div className="absolute left-0 right-0 top-0 h-[2px] -translate-y-1/2 cursor-row-resize bg-transparent hover:bg-blue-500" />
          <div className="flex h-9 items-center justify-between border-b border-[#181818] px-2">
            <div className="flex items-center">
              {(
                [
                  ['assets', '导演台资产'],
                  ['cameras', '预设机位'],
                  [
                    'timeline',
                    selectedCamera ? '相机时间线' : '对象时间线',
                  ],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setDockTab(tab)}
                  className={`h-7 rounded-[4px] px-2.5 text-[11px] ${
                    dockTab === tab
                      ? 'bg-[#3a3a3a] text-white'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-[10px] text-zinc-500">
              {dockTab === 'assets'
                ? `${modelAssets.length} 个对象`
                : dockTab === 'cameras'
                  ? `${cameras.length} 个机位`
                : selectedCamera?.name ?? '未选择机位'}
            </span>
          </div>
          {dockTab === 'assets' ? (
            <div className="flex gap-2 overflow-x-auto overflow-y-hidden p-2">
              <button
                type="button"
                aria-label="添加小白人角色"
                title="添加角色到导演台"
                onClick={addMannequin}
                disabled={!onMannequinsChange}
                className="flex h-[82px] w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-[3px] border border-emerald-500/20 bg-emerald-500/5 text-[10px] text-emerald-300 hover:border-emerald-400/40 hover:bg-emerald-500/10 disabled:opacity-30"
              >
                <UserRound size={18} />
                <span>小白人</span>
              </button>
              {modelAssets.length === 0 ? (
                <div className="flex h-[82px] items-center px-2 text-[11px] text-zinc-500">
                  连接 3D / 图像节点到此导演台以提供素材
                </div>
              ) : (
                modelAssets.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    draggable
                    onClick={(event) => {
                      selectStageAssets(
                        [item.id],
                        event.shiftKey || event.metaKey || event.ctrlKey,
                      );
                      setActivePanel('inspector');
                    }}
                    className={`flex h-[82px] w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-[3px] border text-[10px] ${
                      selectedAssetIds.includes(item.id)
                        ? 'border-sky-500 bg-sky-500/10 text-sky-200'
                        : 'border-white/10 bg-black/20 text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                    }`}
                  >
                    {mannequinIds.has(item.id) ? (
                      <UserRound size={17} className="text-emerald-400" />
                    ) : (
                      <Camera size={17} />
                    )}
                    <span className="max-w-full truncate px-1">
                      {stageObjectName(item.id, item.name)}
                    </span>
                  </button>
                ))
              )}
            </div>
          ) : dockTab === 'cameras' ? (
            <div className="flex h-[calc(100%-36px)] items-stretch gap-2 overflow-x-auto p-2">
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-label="导出当前机位"
                  disabled={!selectedCamera || !onExportCamera}
                  onClick={() => {
                    if (!selectedCamera) return;
                    void exportStageCamera(selectedCamera).catch((cause) =>
                      setError(
                        cause instanceof Error
                          ? cause.message
                          : String(cause),
                      ),
                    );
                  }}
                  className="flex h-8 items-center gap-1 rounded-[4px] border border-white/10 bg-white/5 px-2 text-[10px] text-zinc-300 hover:bg-white/10 disabled:opacity-35"
                >
                  <Scan size={11} />
                  当前
                </button>
                <button
                  type="button"
                  aria-label="导出全部机位"
                  disabled={cameras.length === 0 || !onExportCamera}
                  onClick={() => {
                    void (async () => {
                      for (const camera of cameras) {
                        await exportStageCamera(camera);
                      }
                    })().catch((cause) =>
                      setError(
                        cause instanceof Error
                          ? cause.message
                          : String(cause),
                      ),
                    );
                  }}
                  className="flex h-8 items-center gap-1 rounded-[4px] border border-white/10 bg-white/5 px-2 text-[10px] text-zinc-300 hover:bg-white/10 disabled:opacity-35"
                >
                  <Scan size={11} />
                  全部
                </button>
              </div>
              {cameras.length === 0 ? (
                <span className="flex items-center text-[11px] text-zinc-500">
                  漫游找好角度后，点“添加机位”
                </span>
              ) : (
                cameras.map((camera) => (
                  <button
                    key={camera.id}
                    type="button"
                    aria-label={`选择预设机位 ${camera.name}`}
                    onClick={() => {
                      setSelectedCameraId(camera.id);
                      setSelectedAssetId('');
                      setSelectedAssetIds([]);
                      setActivePanel('inspector');
                      applyCamera(camera);
                    }}
                    className={`flex h-[82px] w-44 shrink-0 flex-col justify-center rounded-[3px] border px-2 text-left ${
                      selectedCameraId === camera.id
                        ? 'border-[#4772b3] bg-[#303030] text-white'
                        : 'border-white/10 bg-black/20 text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-[10px] font-mono">
                      <Camera
                        size={12}
                        className={
                          camera.bindToHeadOf
                            ? 'text-amber-400'
                            : mainCameraId === camera.id
                              ? 'text-emerald-400'
                              : 'opacity-60'
                        }
                      />
                      <span className="truncate">{camera.name}</span>
                    </span>
                    <span className="mt-1 text-[9px] text-zinc-500">
                      FOV {Math.round(camera.fov)}°
                      {camera.bindToHeadOf ? ' · 第一人称' : ''}
                    </span>
                  </button>
                ))
              )}
            </div>
          ) : selectedCamera || timelineAssetId ? (
            <div className="px-2 py-1.5">
              <div className="flex h-7 items-center gap-1.5">
                <button
                  type="button"
                  aria-label={
                    playing
                      ? selectedCamera
                        ? '暂停相机时间线'
                        : '暂停对象时间线'
                      : selectedCamera
                        ? '播放相机时间线'
                        : '播放对象时间线'
                  }
                  title={playing ? '暂停' : '播放'}
                  disabled={activeTimelineKeyframes.length === 0}
                  onClick={toggleTimelinePlayback}
                  className="grid size-7 place-items-center rounded-[4px] bg-[#3a3a3a] text-white disabled:cursor-not-allowed disabled:opacity-35"
                >
                  {playing ? <Pause size={12} /> : <Play size={12} />}
                </button>
                <button
                  type="button"
                  aria-label="回到时间线起点"
                  title="回到起点"
                  onClick={() => {
                    stopCameraPlayback();
                    if (selectedCamera) seekCameraTimeline(0);
                    else seekObjectTimeline(0);
                  }}
                  className="grid size-7 place-items-center rounded-[4px] text-zinc-400 hover:bg-white/10 hover:text-white"
                >
                  <SkipBack size={12} />
                </button>
                <button
                  type="button"
                  aria-label={
                    selectedCamera ? '添加相机关键帧' : '添加对象关键帧'
                  }
                  title="在当前时间添加关键帧"
                  onClick={
                    selectedCamera ? addCameraKeyframe : addObjectKeyframe
                  }
                  className="flex h-7 items-center gap-1 rounded-[4px] border border-white/10 bg-white/5 px-2 text-[10px] text-zinc-300 hover:bg-white/10 hover:text-white"
                >
                  <Diamond size={11} />
                  关键帧
                </button>
                <button
                  type="button"
                  aria-label={
                    selectedCamera ? '删除相机关键帧' : '删除对象关键帧'
                  }
                  title="删除当前关键帧"
                  disabled={!activeTimelineKeyframe}
                  onClick={deleteSelectedKeyframe}
                  className="grid size-7 place-items-center rounded-[4px] text-rose-400 hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <Trash2 size={12} />
                </button>
                <div className="ml-auto flex items-center gap-2 text-[9px] text-zinc-500">
                  <span className="font-mono text-zinc-300">
                    {timelineTime.toFixed(2)}s / {timelineDuration.toFixed(1)}s
                  </span>
                  <label className="flex items-center gap-1">
                    时长
                    <input
                      type="number"
                      min={0.1}
                      max={60}
                      step={0.5}
                      value={timelineDuration}
                      onChange={(event) =>
                        updateAnimationDuration(Number(event.target.value))
                      }
                      aria-label={
                        selectedCamera ? '相机时间线时长' : '对象时间线时长'
                      }
                      className="h-6 w-12 rounded-[4px] border border-white/10 bg-[#1c1c1c] px-1 font-mono text-[9px] text-zinc-200 outline-none"
                    />
                  </label>
                  <select
                    value={activeTimelineKeyframe?.easing ?? 'ease-in-out'}
                    disabled={!activeTimelineKeyframe}
                    aria-label="关键帧缓动"
                    onChange={(event) => {
                      const easing = event.target.value as
                        | 'linear'
                        | 'ease-in-out';
                      if (selectedCamera && selectedKeyframe) {
                        updateSelectedAnimation({
                          ...selectedAnimation,
                          keyframes: selectedAnimation.keyframes.map(
                            (keyframe) =>
                              keyframe.id === selectedKeyframe.id
                                ? { ...keyframe, easing }
                                : keyframe,
                          ),
                        });
                      } else if (selectedObjectKeyframe) {
                        updateSelectedObjectAnimation({
                          ...selectedObjectAnimation,
                          keyframes: selectedObjectAnimation.keyframes.map(
                            (keyframe) =>
                              keyframe.id === selectedObjectKeyframe.id
                                ? { ...keyframe, easing }
                                : keyframe,
                          ),
                        });
                      }
                    }}
                    className="h-6 rounded-[4px] border border-white/10 bg-[#1c1c1c] px-1 text-[9px] text-zinc-300 outline-none disabled:opacity-40"
                  >
                    <option value="ease-in-out">缓动</option>
                    <option value="linear">线性</option>
                  </select>
                </div>
              </div>
              <div
                ref={timelineRailRef}
                data-stage-camera-timeline="1"
                data-stage-timeline-mode={selectedCamera ? 'camera' : 'object'}
                className="relative mt-1 h-10 cursor-crosshair rounded-[4px] border border-white/5 bg-[#1b1b1b]"
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  seekTimelineFromPointer(event);
                }}
                onPointerMove={(event) => {
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                    seekTimelineFromPointer(event);
                  }
                }}
                onPointerUp={(event) => {
                  seekTimelineFromPointer(event);
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }}
              >
                <div className="pointer-events-none absolute inset-x-3 top-1/2 h-px bg-white/10" />
                {Array.from({ length: 6 }).map((_, index) => (
                  <span
                    key={index}
                    className="pointer-events-none absolute top-1/2 h-2 w-px -translate-y-1/2 bg-white/10"
                    style={{ left: `${(index / 5) * 100}%` }}
                  />
                ))}
                {activeTimelineKeyframes.map((keyframe) => (
                  <button
                    key={keyframe.id}
                    type="button"
                    aria-label={`${selectedCamera ? '相机' : '对象'}关键帧 ${keyframe.time.toFixed(2)} 秒`}
                    title={`${keyframe.time.toFixed(2)}s · ${keyframe.easing}`}
                    onPointerDown={(event) =>
                      beginKeyframeDrag(event, keyframe)
                    }
                    onClick={(event) => {
                      event.stopPropagation();
                      if (selectedCamera) {
                        selectCameraKeyframe(
                          keyframe as CanvasStageCameraKeyframe,
                        );
                      } else {
                        selectObjectKeyframe(
                          keyframe as CanvasStageObjectKeyframe,
                        );
                      }
                    }}
                    className={`absolute top-1/2 grid size-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border ${
                      selectedKeyframeId === keyframe.id
                        ? 'border-sky-300 bg-sky-500 text-white'
                        : 'border-amber-300/60 bg-amber-500/80 text-amber-950'
                    }`}
                    style={{
                      left: `${(keyframe.time / timelineDuration) * 100}%`,
                    }}
                  >
                    <Diamond size={9} fill="currentColor" />
                  </button>
                ))}
                <div
                  className="pointer-events-none absolute inset-y-0 w-px bg-sky-400"
                  style={{
                    left: `${(timelineTime / timelineDuration) * 100}%`,
                  }}
                >
                  <span className="absolute -left-1 top-0 size-2 rounded-full bg-sky-400" />
                </div>
              </div>
            </div>
          ) : (
            <div className="grid h-[114px] place-items-center text-[11px] text-zinc-500">
              选择大纲中的机位或单个模型以编辑时间线
            </div>
          )}
        </div>

        <div className="grid h-7 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-t border-[#181818] bg-[#1e1e1e] px-3 text-[11px] text-zinc-500">
          <div className="flex items-center gap-3">
            <span>
              <span className="rounded border border-current px-1 font-bold opacity-70">
                左键
              </span>{' '}
              选择
            </span>
            <span>
              <span className="rounded border border-current px-1 font-bold opacity-70">
                Shift
              </span>{' '}
              加选
            </span>
            <span>
              <span className="rounded border border-current px-1 font-bold opacity-70">
                Space
              </span>{' '}
              移动/旋转/缩放
            </span>
          </div>
          <div className="text-zinc-400">
            {selectedCamera
              ? `${selectedCamera.name}${activeCameraId === selectedCamera.id ? ' · 活动' : ''}`
              : selectedAssetIds.length > 0
                ? `${selectedAssetIds.length} 个对象已选中`
                : '0 个对象已选中'}
          </div>
          <div className="flex items-center justify-end gap-3">
            <span>{modelAssets.length} 资产</span>
            <span>{modelAssets.length} 对象</span>
            <span>{cameras.length} 机位</span>
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="3D 预览"
      width="max-w-5xl"
    >
      <div className="relative h-[min(68vh,620px)] min-h-[420px] overflow-hidden bg-[#111113]">
        <div ref={containerRef} className="absolute inset-0" />
        {loading && (
          <div className="absolute inset-0 grid place-items-center bg-[#111113]/80 text-xs text-zinc-400">
            <span className="inline-flex items-center gap-2">
              <LoaderCircle size={15} className="animate-spin" />
              正在加载 3D 模型…
            </span>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 grid place-items-center bg-[#111113]/90 p-6 text-center text-xs text-rose-400">
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
