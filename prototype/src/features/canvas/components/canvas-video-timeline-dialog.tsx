'use client';

import {
  AudioLines,
  ChevronsLeft,
  ChevronsRight,
  ChevronRight,
  CirclePlus,
  Download,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal2,
  Headphones,
  Lock,
  LockOpen,
  LoaderCircle,
  Magnet,
  MousePointer2,
  Pause,
  Play,
  RotateCcw,
  Redo2,
  ScanSearch,
  Scissors,
  Settings2,
  Snowflake,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from '@/components/ui/modal';
import type {
  AssetItem,
  CanvasNode,
  CanvasVideoTimeline,
  CanvasVideoTimelineClip,
  CanvasVideoTimelineEntry,
  CanvasVideoTimelineTransitionType,
  CanvasVideoTimelineWorkspace,
} from '@/lib/types';
import {
  addVideoTimelineSubtitle,
  addVideoTimelineSubtitlePreset,
  addVideoTimelineSupplementalClip,
  appendVideoTimelineSource,
  closeVideoTimelineGap,
  createVideoTimeline,
  createVideoTimelineWorkspace,
  formatVideoTimelineTime,
  hydrateVideoTimelineDurations,
  moveVideoTimelineClip,
  moveVideoTimelineClipToTime,
  normalizeVideoTimeline,
  normalizeVideoTimelineWorkspace,
  removeVideoTimelineClips,
  removeVideoTimelineSubtitle,
  removeVideoTimelineSubtitlePreset,
  splitVideoTimelineClip,
  trimVideoTimelineClip,
  updateVideoTimelineSubtitle,
  updateVideoTimelineTrack,
  updateVideoTimelineTransition,
  videoTimelineDbToGain,
  videoTimelineClipAt,
  videoTimelineClipOpacity,
  videoTimelineGainDisplayLevel,
  videoTimelineGainLabel,
  videoTimelineGainToDb,
  videoTimelineSourceTime,
  videoTimelineSubtitlePresets,
  videoTimelineSubtitleStyleMatchesPreset,
  videoTimelineTrackIsLocked,
} from '../canvas-video-timeline';
import {
  exportCanvasVideoTimeline,
  readAudioAssetDuration,
  readVideoAssetDuration,
} from '../canvas-video-media';
import {
  DEFAULT_VIDEO_SHOT_DETECTION_OPTIONS,
  applyVideoTimelineShotCuts,
  detectVideoShotCutsFromDataUrl,
  videoTimelineSourceKey,
} from '../canvas-video-shot-detection';
import {
  DEFAULT_VIDEO_TIMELINE_AUDIO_PROCESSING,
  normalizeVideoTimelineAudioProcessing,
} from '@/lib/video-timeline-audio';
import {
  VIDEO_TIMELINE_TRANSITION_CURVES,
  VIDEO_TIMELINE_TRANSITION_DIRECTIONS,
  normalizeVideoTimelineTransitionCurve,
  normalizeVideoTimelineTransitionDirection,
} from '@/lib/video-timeline-transition';

type TimelineExportMode = 'append' | 'overwrite';
type TimelineTool = 'select' | 'split' | 'select-left' | 'select-right';

function emptyTimeline(): CanvasVideoTimeline {
  return normalizeVideoTimeline({
    version: 'uw-video-timeline-v1',
    tracks: [],
    clips: [],
    subtitles: [],
    subtitlePresets: [],
    durationSec: 0,
    playhead: 0,
    selectedClipId: null,
    exportSettings: {
      format: 'mp4',
      resolution: 'source',
      fps: 30,
      frameInterpolation: false,
      crf: 15,
      bitrateKbps: 8_000,
      fit: 'contain',
      muted: false,
    },
  });
}

function assetForClip(
  clip: CanvasVideoTimelineClip,
  nodes: CanvasNode[],
  assets: AssetItem[],
) {
  const sourceNode = nodes.find((node) => node.id === clip.sourceNodeId);
  const assetId = clip.assetId || sourceNode?.assetId;
  return assetId
    ? assets.find(
        (asset) =>
          asset.id === assetId &&
          asset.kind ===
            (clip.kind === 'image'
              ? 'image'
              : clip.kind === 'audio'
                ? 'audio'
                : 'video'),
      )
    : undefined;
}

async function decodeAudioWaveform(dataUrl: string, buckets = 72) {
  const context = new AudioContext();
  try {
    const response = await fetch(dataUrl);
    if (!response.ok) throw new Error('无法读取音频波形。');
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    const channelCount = Math.max(1, Math.min(2, buffer.numberOfChannels));
    const sampleCount = buffer.length;
  const blockSize = Math.max(1, Math.floor(sampleCount / buckets));
    return Array.from({ length: buckets }, (_, bucketIndex) => {
      const start = bucketIndex * blockSize;
      const end = Math.min(sampleCount, start + blockSize);
      let peak = 0;
      for (let channel = 0; channel < channelCount; channel += 1) {
        const samples = buffer.getChannelData(channel);
        for (let index = start; index < end; index += 1) {
          peak = Math.max(peak, Math.abs(samples[index] ?? 0));
        }
      }
      return Math.max(0.02, Math.min(1, peak));
    });
  } finally {
    await context.close().catch(() => undefined);
  }
}

export function CanvasVideoTimelineDialog({
  open,
  node,
  nodes,
  assets,
  onCommit,
  onWorkspaceChange,
  onClose,
  onExport,
  onImportAsset,
}: {
  open: boolean;
  node?: CanvasNode;
  nodes: CanvasNode[];
  assets: AssetItem[];
  onCommit: (timeline: CanvasVideoTimeline) => void;
  onWorkspaceChange: (workspace: CanvasVideoTimelineWorkspace) => void;
  onClose: () => void;
  onExport: (blob: Blob, mode: TimelineExportMode) => Promise<void>;
  onImportAsset: (file: File) => Promise<AssetItem>;
}) {
  const [timeline, setTimeline] = useState<CanvasVideoTimeline>(emptyTimeline);
  const [subtitlePresetNames, setSubtitlePresetNames] = useState<
    Record<string, string>
  >({});
  const [timelineEntries, setTimelineEntries] = useState<
    CanvasVideoTimelineEntry[]
  >([]);
  const [activeTimelineId, setActiveTimelineId] = useState('');
  const [renamingTimelineId, setRenamingTimelineId] = useState<string | null>(
    null,
  );
  const [sourcePickerOpen, setSourcePickerOpen] = useState(false);
  const [importedAssets, setImportedAssets] = useState<AssetItem[]>([]);
  const [importingAsset, setImportingAsset] = useState(false);
  const [draggingClipId, setDraggingClipId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState('');
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [smartPanelOpen, setSmartPanelOpen] = useState(false);
  const [detectingShots, setDetectingShots] = useState(false);
  const [shotDetectionProgress, setShotDetectionProgress] = useState(0);
  const [shotDetectionLabel, setShotDetectionLabel] = useState('');
  const [shotDetectionMessage, setShotDetectionMessage] = useState('');
  const [shotSensitivity, setShotSensitivity] = useState<number>(
    DEFAULT_VIDEO_SHOT_DETECTION_OPTIONS.sensitivity,
  );
  const [shotMinDuration, setShotMinDuration] = useState<number>(
    DEFAULT_VIDEO_SHOT_DETECTION_OPTIONS.minShotDurationSec,
  );
  const [audioWaveforms, setAudioWaveforms] = useState<
    Record<string, number[]>
  >({});
  const [clipContextMenu, setClipContextMenu] = useState<{
    clipId: string;
    x: number;
    y: number;
  } | null>(null);
  const [gapContextMenu, setGapContextMenu] = useState<{
    trackId: string;
    atTime: number;
    x: number;
    y: number;
  } | null>(null);
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const [activeTool, setActiveTool] = useState<TimelineTool>('select');
  const [magnetic, setMagnetic] = useState(true);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [selectionBox, setSelectionBox] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const previewRef = useRef<HTMLVideoElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const durationHydrationRef = useRef('');
  const shotAbortRef = useRef<AbortController | null>(null);
  const waveformLoadingRef = useRef(new Set<string>());
  const historyRef = useRef<{
    undo: CanvasVideoTimeline[];
    redo: CanvasVideoTimeline[];
  }>({ undo: [], redo: [] });

  useEffect(() => {
    if (!open || !node) return;
    const workspace = normalizeVideoTimelineWorkspace(
      node.videoTimelineWorkspace,
      node.videoTimeline,
    );
    const active =
      workspace.timelines.find(
        (entry) => entry.id === workspace.activeId,
      ) ?? workspace.timelines[0];
    const next = active.timeline;
    setTimelineEntries(workspace.timelines);
    setActiveTimelineId(active.id);
    setRenamingTimelineId(null);
    onWorkspaceChange(workspace);
    setTimeline(next);
    setSelectedClipIds(
      next.selectedClipId ? [next.selectedClipId] : [],
    );
    setActiveTool('select');
    setMagnetic(true);
    setTimelineZoom(1);
    setSelectionBox(null);
    setSubtitlePresetNames({});
    historyRef.current = { undo: [], redo: [] };
    setSourcePickerOpen(false);
    setExportError('');
    setExportProgress(0);
    setPreviewPlaying(false);
    setSmartPanelOpen(false);
    setDetectingShots(false);
    setShotDetectionProgress(0);
    setShotDetectionLabel('');
    setShotDetectionMessage('');
    shotAbortRef.current?.abort();
    shotAbortRef.current = null;
    setAudioWaveforms({});
    waveformLoadingRef.current.clear();
    setClipContextMenu(null);
    setGapContextMenu(null);
    durationHydrationRef.current = '';
  }, [node?.id, open]);

  useEffect(
    () => () => {
      shotAbortRef.current?.abort();
    },
    [],
  );

  const sourceItems = useMemo(() => {
    const nodeItems = nodes
        .filter((item) => item.assetId && item.type !== 'video-timeline')
        .map((item) => {
          const asset = assets.find(
            (candidate) =>
              candidate.id === item.assetId &&
              (candidate.kind === 'video' ||
                candidate.kind === 'image' ||
                candidate.kind === 'audio'),
          );
          return asset
            ? {
                node: item,
                asset,
              }
            : null;
        })
        .filter(
          (
            item,
          ): item is {
            node: CanvasNode;
            asset: AssetItem;
          } => Boolean(item),
        );
    return [
      ...nodeItems,
      ...importedAssets.map((asset) => ({
        node: undefined,
        asset,
      })),
    ];
  }, [assets, importedAssets, nodes]);

  useEffect(() => {
    if (!open) return;
    const missingAssets = timeline.clips
      .filter((clip) => clip.kind === 'audio')
      .map((clip) => assetForClip(clip, nodes, assets))
      .filter(
        (asset): asset is AssetItem =>
          Boolean(
            asset &&
              !audioWaveforms[asset.id] &&
              !waveformLoadingRef.current.has(asset.id),
          ),
      );
    const uniqueAssets = Array.from(
      new Map(missingAssets.map((asset) => [asset.id, asset])).values(),
    );
    if (uniqueAssets.length === 0) return;
    let cancelled = false;
    for (const asset of uniqueAssets) {
      waveformLoadingRef.current.add(asset.id);
    }
    void Promise.all(
      uniqueAssets.map(async (asset) => {
        try {
          return [asset.id, await decodeAudioWaveform(asset.dataUrl)] as const;
        } catch {
          return [asset.id, []] as const;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      setAudioWaveforms((current) => ({
        ...current,
        ...Object.fromEntries(entries),
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [assets, audioWaveforms, nodes, open, timeline.clips]);

  useEffect(() => {
    if (!open || timeline.clips.length === 0) return;
    const unknownClips = timeline.clips.filter(
      (clip) => clip.sourceDuration <= 0.1,
    );
    if (unknownClips.length === 0) return;
    const signature = unknownClips
      .map((clip) => `${clip.id}:${clip.assetId}`)
      .join('|');
    if (durationHydrationRef.current === signature) return;
    durationHydrationRef.current = signature;
    let cancelled = false;
    void Promise.all(
      unknownClips.map(async (clip) => {
        const asset = assetForClip(clip, nodes, assets);
        if (!asset) return [clip.id, 0] as const;
        try {
          return [
            clip.id,
            clip.kind === 'audio'
              ? await readAudioAssetDuration(asset.dataUrl)
              : await readVideoAssetDuration(asset.dataUrl),
          ] as const;
        } catch {
          return [clip.id, 0] as const;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      const durations = Object.fromEntries(
        entries.filter(([, duration]) => duration > 0),
      );
      if (Object.keys(durations).length === 0) return;
      setTimeline((current) => {
        const next = hydrateVideoTimelineDurations(current, durations);
        onCommit(next);
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [assets, nodes, onCommit, open, timeline.clips]);

  const activePreview = useMemo(() => {
    const clip = videoTimelineClipAt(timeline, timeline.playhead);
    if (!clip) return null;
    return {
      clip,
      asset: assetForClip(clip, nodes, assets),
      sourceTime:
        clip.freezeAt ?? videoTimelineSourceTime(clip, timeline.playhead),
    };
  }, [assets, nodes, timeline]);

  useEffect(() => {
    const video = previewRef.current;
    if (!video || !activePreview?.asset) return;
    if (previewPlaying) return;
    if (video.src !== activePreview.asset.dataUrl) {
      video.src = activePreview.asset.dataUrl;
    }
    const target = activePreview.sourceTime;
    if (Math.abs(video.currentTime - target) < 0.02) return;
    const handleSeeked = () => {
      if (!previewPlaying) return;
      void video.play().catch(() => setPreviewPlaying(false));
    };
    video.addEventListener('seeked', handleSeeked, { once: true });
    video.currentTime = target;
    return () => video.removeEventListener('seeked', handleSeeked);
  }, [activePreview?.asset, activePreview?.sourceTime, previewPlaying]);

  const commit = (next: CanvasVideoTimeline) => {
    const normalized = normalizeVideoTimeline(next);
    const history = historyRef.current;
    history.undo = [...history.undo.slice(-49), timeline];
    history.redo = [];
    setTimeline(normalized);
    const nextEntries = timelineEntries.map((entry) =>
      entry.id === activeTimelineId
        ? { ...entry, timeline: normalized }
        : entry,
    );
    setTimelineEntries(nextEntries);
    onWorkspaceChange({
      version: 'uw-video-timeline-workspace-v1',
      timelines: nextEntries,
      activeId: activeTimelineId,
    });
    setSelectedClipIds((current) =>
      current.filter((id) =>
        normalized.clips.some((clip) => clip.id === id),
      ),
    );
    onCommit(normalized);
  };

  const switchTimeline = (entryId: string) => {
    if (entryId === activeTimelineId) return;
    const currentEntries = timelineEntries.map((entry) =>
      entry.id === activeTimelineId
        ? { ...entry, timeline }
        : entry,
    );
    const target = currentEntries.find((entry) => entry.id === entryId);
    if (!target) return;
    setTimelineEntries(currentEntries);
    setActiveTimelineId(target.id);
    setTimeline(target.timeline);
    setSelectedClipIds(
      target.timeline.selectedClipId
        ? [target.timeline.selectedClipId]
        : [],
    );
    historyRef.current = { undo: [], redo: [] };
    onWorkspaceChange({
      version: 'uw-video-timeline-workspace-v1',
      timelines: currentEntries,
      activeId: target.id,
    });
    onCommit(target.timeline);
  };

  const addTimeline = () => {
    const timelineNumber = timelineEntries.length + 1;
    const empty = createVideoTimeline([]);
    const entry = createVideoTimelineWorkspace(
      empty,
      `时间线${String(timelineNumber).padStart(2, '0')}`,
    ).timelines[0];
    const nextEntries = [...timelineEntries, entry];
    setTimelineEntries(nextEntries);
    setActiveTimelineId(entry.id);
    setTimeline(entry.timeline);
    setSelectedClipIds([]);
    historyRef.current = { undo: [], redo: [] };
    onWorkspaceChange({
      version: 'uw-video-timeline-workspace-v1',
      timelines: nextEntries,
      activeId: entry.id,
    });
    onCommit(entry.timeline);
  };

  const deleteTimeline = (entryId: string) => {
    if (timelineEntries.length <= 1) return;
    const index = timelineEntries.findIndex((entry) => entry.id === entryId);
    if (index < 0) return;
    const nextEntries = timelineEntries.filter((entry) => entry.id !== entryId);
    const active =
      entryId === activeTimelineId
        ? nextEntries[Math.max(0, Math.min(index, nextEntries.length - 1))]
        : nextEntries.find((entry) => entry.id === activeTimelineId) ??
          nextEntries[0];
    setTimelineEntries(nextEntries);
    setActiveTimelineId(active.id);
    setTimeline(active.timeline);
    setSelectedClipIds(
      active.timeline.selectedClipId
        ? [active.timeline.selectedClipId]
        : [],
    );
    onWorkspaceChange({
      version: 'uw-video-timeline-workspace-v1',
      timelines: nextEntries,
      activeId: active.id,
    });
    onCommit(active.timeline);
  };

  const renameTimeline = (entryId: string, name: string) => {
    const normalized = name.trim() || '时间线';
    const nextEntries = timelineEntries.map((entry) =>
      entry.id === entryId ? { ...entry, name: normalized } : entry,
    );
    setTimelineEntries(nextEntries);
    setRenamingTimelineId(null);
    onWorkspaceChange({
      version: 'uw-video-timeline-workspace-v1',
      timelines: nextEntries,
      activeId: activeTimelineId,
    });
  };

  const applyTimelineHistory = (
    direction: 'undo' | 'redo',
  ) => {
    const history = historyRef.current;
    const source = direction === 'undo' ? history.undo : history.redo;
    const target = source.at(-1);
    if (!target) return;
    if (direction === 'undo') {
      history.undo = history.undo.slice(0, -1);
      history.redo = [...history.redo.slice(-49), timeline];
    } else {
      history.redo = history.redo.slice(0, -1);
      history.undo = [...history.undo.slice(-49), timeline];
    }
    const normalized = normalizeVideoTimeline(target);
    setTimeline(normalized);
    setSelectedClipIds((current) =>
      current.filter((id) =>
        normalized.clips.some((clip) => clip.id === id),
      ),
    );
    onCommit(normalized);
  };

  const selectClip = (clipId: string, additive = false) => {
    setSelectedClipIds((current) =>
      additive
        ? current.includes(clipId)
          ? current.filter((id) => id !== clipId)
          : [...current, clipId]
        : [clipId],
    );
    setTimeline((current) => ({
      ...current,
      selectedClipId: clipId,
    }));
  };

  const updateTimelineClip = (
    clipId: string,
    patch: Partial<CanvasVideoTimelineClip>,
  ) => {
    commit({
      ...timeline,
      clips: timeline.clips.map((clip) =>
        clip.id === clipId ? { ...clip, ...patch } : clip,
      ),
    });
  };

  const commitSubtitleStyle = (
    subtitleId: string,
    patch: Partial<
      CanvasVideoTimeline['subtitles'][number]['style']
    >,
  ) => {
    commit({
      ...timeline,
      subtitles: timeline.subtitles.map((subtitle) =>
        subtitle.id === subtitleId
          ? {
              ...subtitle,
              style: { ...subtitle.style, ...patch },
            }
          : subtitle,
      ),
    });
  };

  const setPlayhead = (next: number, selectClip = true) => {
    const playhead = Math.max(0, Math.min(timeline.durationSec, next));
    const clip = videoTimelineClipAt(timeline, playhead);
    setTimeline((current) => ({
      ...current,
      playhead,
      selectedClipId:
        selectClip && clip ? clip.id : current.selectedClipId,
    }));
    if (selectClip && clip) {
      setSelectedClipIds([clip.id]);
    }
  };

  const togglePreview = () => {
    const video = previewRef.current;
    if (!video || !activePreview) return;
    if (!previewPlaying) {
      video.currentTime = activePreview.sourceTime;
      if (activePreview.clip.freezeAt !== null) {
        video.pause();
        setPreviewPlaying(false);
        return;
      }
      setPreviewPlaying(true);
      void video.play().catch(() => setPreviewPlaying(false));
    } else {
      video.pause();
      setPreviewPlaying(false);
    }
  };

  const splitSelectedClip = () => {
    const target =
      timeline.clips.find((clip) => clip.id === timeline.selectedClipId) ??
      videoTimelineClipAt(timeline, timeline.playhead);
    if (!target || videoTimelineTrackIsLocked(timeline, target.trackId)) return;
    const next = splitVideoTimelineClip(
      timeline,
      target.id,
      timeline.playhead,
    );
    if (next !== timeline) {
      commit(next);
      setPreviewPlaying(false);
    }
  };

  const splitClipAtPointer = (
    event: React.PointerEvent,
    clipId: string,
  ) => {
    const rail = timelineRef.current;
    if (!rail || timeline.durationSec <= 0) return;
    const clip = timeline.clips.find((item) => item.id === clipId);
    if (!clip || videoTimelineTrackIsLocked(timeline, clip.trackId)) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = rail.getBoundingClientRect();
    const atTime =
      Math.max(
        0,
        Math.min(1, (event.clientX - bounds.left) / bounds.width),
      ) * timeline.durationSec;
    const next = splitVideoTimelineClip(timeline, clipId, atTime);
    if (next !== timeline) {
      setPlayhead(atTime, false);
      commit(next);
    }
  };

  const removeSelectedClip = () => {
    const ids =
      selectedClipIds.length > 0
        ? selectedClipIds
        : timeline.selectedClipId
          ? [timeline.selectedClipId]
          : [];
    if (ids.length === 0) return;
    const editableIds = ids.filter((id) => {
      const clip = timeline.clips.find((item) => item.id === id);
      return clip && !videoTimelineTrackIsLocked(timeline, clip.trackId);
    });
    if (editableIds.length === 0) return;
    commit(removeVideoTimelineClips(timeline, editableIds));
    setSelectedClipIds([]);
    setPreviewPlaying(false);
  };

  const trimSelectedEdge = (edge: 'left' | 'right') => {
    const clip =
      timeline.clips.find((item) => item.id === timeline.selectedClipId) ??
      null;
    if (!clip || videoTimelineTrackIsLocked(timeline, clip.trackId)) return;
    commit(
      trimVideoTimelineClip(
        timeline,
        clip.id,
        edge,
        edge === 'left'
          ? clip.sourceIn + 0.1
          : clip.sourceOut - 0.1,
      ),
    );
  };

  const selectRelative = (direction: 'left' | 'right') => {
    const primary = timeline.clips.find(
      (clip) => clip.id === timeline.selectedClipId,
    );
    const candidates = timeline.clips
      .filter(
        (clip) =>
          (!primary || clip.trackId === primary.trackId) &&
          (direction === 'left'
            ? clip.start < timeline.playhead
            : clip.start >= timeline.playhead),
      )
      .map((clip) => clip.id);
    if (candidates.length === 0) return;
    setSelectedClipIds(candidates);
    setTimeline((current) => ({
      ...current,
      selectedClipId: candidates[0] ?? current.selectedClipId,
    }));
  };

  const beginTimelineAreaSelection = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    const rail = timelineRef.current;
    if (!rail) return;
    const railBounds = rail.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    let moved = false;
    const move = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      const left = Math.min(startX, moveEvent.clientX);
      const top = Math.min(startY, moveEvent.clientY);
      const right = Math.max(startX, moveEvent.clientX);
      const bottom = Math.max(startY, moveEvent.clientY);
      setSelectionBox({
        x: left - railBounds.left,
        y: top - railBounds.top,
        width: right - left,
        height: bottom - top,
      });
      const hitIds = Array.from(
        rail.querySelectorAll<HTMLElement>(
          '[data-video-timeline-clip-id]',
        ),
      )
        .filter((element) => {
          const bounds = element.getBoundingClientRect();
          return (
            bounds.left < right &&
            bounds.right > left &&
            bounds.top < bottom &&
            bounds.bottom > top
          );
        })
        .map((element) => element.dataset.videoTimelineClipId)
        .filter((id): id is string => Boolean(id));
      setSelectedClipIds(
        additive
          ? Array.from(new Set([...selectedClipIds, ...hitIds]))
          : hitIds,
      );
      setTimeline((current) => ({
        ...current,
        selectedClipId: hitIds[0] ?? current.selectedClipId,
      }));
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      setSelectionBox(null);
      if (!moved) {
        const ratio = Math.max(
          0,
          Math.min(
            1,
            (startX - railBounds.left) / railBounds.width,
          ),
        );
        setPlayhead(ratio * timeline.durationSec);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  useEffect(() => {
    if (!open) return;
    const keydown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.matches(
          'input, textarea, select, [contenteditable="true"]',
        )
      ) {
        return;
      }
      const command = event.metaKey || event.ctrlKey;
      if (command && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        applyTimelineHistory(event.shiftKey ? 'redo' : 'undo');
        return;
      }
      if (command && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        applyTimelineHistory('redo');
        return;
      }
      if (command && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        splitSelectedClip();
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        removeSelectedClip();
        return;
      }
      if (event.key.toLowerCase() === 'a') {
        event.preventDefault();
        setActiveTool('select');
      } else if (event.key.toLowerCase() === 'b') {
        event.preventDefault();
        setActiveTool('split');
      } else if (event.key === '[') {
        event.preventDefault();
        setActiveTool('select-left');
        selectRelative('left');
      } else if (event.key === ']') {
        event.preventDefault();
        setActiveTool('select-right');
        selectRelative('right');
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [
    activeTool,
    open,
    selectedClipIds,
    timeline,
  ]);

  const beginTrim = (
    event: React.PointerEvent,
    clipId: string,
    edge: 'left' | 'right',
  ) => {
    const rail = timelineRef.current;
    const clip = timeline.clips.find((item) => item.id === clipId);
    if (
      !rail ||
      !clip ||
      timeline.durationSec <= 0 ||
      videoTimelineTrackIsLocked(timeline, clip.trackId)
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const railWidth = rail.getBoundingClientRect().width;
    const startX = event.clientX;
    const initialSource = edge === 'left' ? clip.sourceIn : clip.sourceOut;
    let latest = timeline;
    const move = (moveEvent: PointerEvent) => {
      const delta =
        ((moveEvent.clientX - startX) / Math.max(1, railWidth)) *
        timeline.durationSec;
      latest = trimVideoTimelineClip(
        timeline,
        clipId,
        edge,
        initialSource + delta,
      );
      setTimeline(latest);
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      commit(latest);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const snapTimelineStart = (value: number, excludedClipId: string) => {
    if (!magnetic) return Math.max(0, value);
    const targets = [
      0,
      timeline.playhead,
      ...timeline.clips.flatMap((clip) =>
        clip.id === excludedClipId
          ? []
          : [clip.start, clip.start + clip.duration],
      ),
    ];
    const threshold = 0.12 / Math.max(0.5, timelineZoom);
    const nearest = targets.reduce(
      (best, target) =>
        Math.abs(target - value) < Math.abs(best - value) ? target : best,
      value,
    );
    return Math.abs(nearest - value) <= threshold
      ? Math.max(0, nearest)
      : Math.max(0, value);
  };

  const beginSupplementalClipMove = (
    event: React.PointerEvent,
    clip: CanvasVideoTimelineClip,
  ) => {
    const rail = timelineRef.current;
    if (
      !rail ||
      clip.kind === 'video' ||
      timeline.durationSec <= 0 ||
      videoTimelineTrackIsLocked(timeline, clip.trackId)
    ) {
      return;
    }
    const railWidth = rail.getBoundingClientRect().width;
    const startX = event.clientX;
    const initialStart = clip.start;
    let latest = timeline;
    const move = (moveEvent: PointerEvent) => {
      const delta =
        ((moveEvent.clientX - startX) / Math.max(1, railWidth)) *
        timeline.durationSec;
      latest = moveVideoTimelineClipToTime(
        timeline,
        clip.id,
        snapTimelineStart(initialStart + delta, clip.id),
      );
      setTimeline(latest);
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      commit(latest);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const beginGainDrag = (
    event: React.PointerEvent,
    clip: CanvasVideoTimelineClip,
  ) => {
    if (
      clip.kind !== 'audio' ||
      videoTimelineTrackIsLocked(timeline, clip.trackId)
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const startY = event.clientY;
    const initialDb = videoTimelineGainToDb(clip.gain);
    let latest = timeline;
    const move = (moveEvent: PointerEvent) => {
      const deltaDb =
        (startY - moveEvent.clientY) * (moveEvent.shiftKey ? 0.12 : 0.5);
      const gain = videoTimelineDbToGain(initialDb + deltaDb);
      latest = normalizeVideoTimeline({
        ...timeline,
        clips: timeline.clips.map((item) =>
          item.id === clip.id ? { ...item, gain } : item,
        ),
      });
      setTimeline(latest);
    };
    const finish = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      commit(latest);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const addSource = async (
    sourceNode: CanvasNode | undefined,
    asset: AssetItem,
  ) => {
    if (
      asset.kind !== 'video' &&
      asset.kind !== 'image' &&
      asset.kind !== 'audio'
    ) {
      return;
    }
    let durationSec = asset.kind === 'image' ? 3 : 0;
    try {
      if (asset.kind === 'video') {
        durationSec = await readVideoAssetDuration(asset.dataUrl);
      } else if (asset.kind === 'audio') {
        durationSec = await readAudioAssetDuration(asset.dataUrl);
      }
    } catch {
      setExportError(`无法读取素材 ${asset.name} 的时长。`);
      return;
    }
    if (durationSec <= 0) {
      setExportError(`素材 ${asset.name} 的时长无效。`);
      return;
    }
    const source = {
      sourceNodeId: sourceNode?.id ?? `asset:${asset.id}`,
      assetId: asset.id,
      name: sourceNode?.title || asset.name,
      durationSec,
    };
    const next =
      asset.kind === 'video'
        ? appendVideoTimelineSource(timeline, source)
        : addVideoTimelineSupplementalClip(
            timeline,
            source,
            asset.kind,
            timeline.playhead,
          );
    const addedClip = next.clips.at(-1);
    commit({
      ...next,
      selectedClipId: addedClip?.id ?? next.selectedClipId,
      playhead: addedClip?.start ?? timeline.playhead,
    });
    setSourcePickerOpen(false);
  };

  const importSourceAsset = async (file: File) => {
    if (importingAsset) return;
    setImportingAsset(true);
    setExportError('');
    try {
      const asset = await onImportAsset(file);
      setImportedAssets((current) => [
        ...current.filter((item) => item.id !== asset.id),
        asset,
      ]);
      await addSource(undefined, asset);
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setImportingAsset(false);
    }
  };

  const detectTimelineShots = async () => {
    if (detectingShots || timeline.clips.length === 0) return;
    const uniqueSources = new Map<
      string,
      {
        clip: CanvasVideoTimelineClip;
        asset: AssetItem;
        label: string;
      }
    >();
    for (const clip of timeline.clips) {
      const key = videoTimelineSourceKey(clip);
      if (uniqueSources.has(key)) continue;
      const asset = assetForClip(clip, nodes, assets);
      if (asset) {
        uniqueSources.set(key, {
          clip,
          asset,
          label: clip.name,
        });
      }
    }
    if (uniqueSources.size === 0) {
      setShotDetectionMessage('时间线中的视频资源已不存在。');
      return;
    }
    shotAbortRef.current?.abort();
    const controller = new AbortController();
    shotAbortRef.current = controller;
    setDetectingShots(true);
    setShotDetectionProgress(0);
    setShotDetectionLabel('准备视频...');
    setShotDetectionMessage('');
    setPreviewPlaying(false);
    previewRef.current?.pause();
    try {
      const entries = [...uniqueSources.entries()];
      const cutsBySource: Record<string, number[]> = {};
      for (let index = 0; index < entries.length; index += 1) {
        const [key, source] = entries[index];
        cutsBySource[key] = await detectVideoShotCutsFromDataUrl(
          source.asset.dataUrl,
          {
            sensitivity: shotSensitivity,
            minShotDurationSec: shotMinDuration,
            sampleIntervalSec:
              DEFAULT_VIDEO_SHOT_DETECTION_OPTIONS.sampleIntervalSec,
            signal: controller.signal,
            onProgress: (progress, label) => {
              setShotDetectionProgress(
                (index + progress) / entries.length,
              );
              setShotDetectionLabel(
                `${label} · ${source.label}`,
              );
            },
          },
        );
      }
      const cutCount = Object.values(cutsBySource).reduce(
        (total, cuts) => total + cuts.length,
        0,
      );
      if (cutCount === 0) {
        setShotDetectionMessage('未检测到可剪辑片段。');
        return;
      }
      const next = applyVideoTimelineShotCuts(timeline, cutsBySource);
      commit(next);
      setShotDetectionProgress(1);
      setShotDetectionMessage(
        `检测到 ${cutCount} 个镜头切换，时间线已拆分为 ${next.clips.length} 个片段。`,
      );
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
        setShotDetectionMessage(
          cause instanceof Error ? cause.message : String(cause),
        );
      }
    } finally {
      if (shotAbortRef.current === controller) {
        shotAbortRef.current = null;
      }
      setDetectingShots(false);
      setShotDetectionLabel('');
    }
  };

  const exportTimeline = async (mode: TimelineExportMode) => {
    if (exporting) return;
    setExportError('');
    setExporting(true);
    setExportProgress(0);
    setPreviewPlaying(false);
    previewRef.current?.pause();
    try {
      const media = timeline.clips.map((clip) => {
        const asset = assetForClip(clip, nodes, assets);
        if (!asset) throw new Error(`片段 ${clip.name} 的视频资源已不存在。`);
        return {
          clipId: clip.id,
          dataUrl: asset.dataUrl,
          name: asset.name,
        };
      });
      const blob = await exportCanvasVideoTimeline({
        timeline,
        media,
        onProgress: setExportProgress,
      });
      await onExport(blob, mode);
      onClose();
    } catch (cause) {
      setExportError(
        cause instanceof Error ? cause.message : String(cause),
      );
    } finally {
      setExporting(false);
    }
  };

  const selectedClip = timeline.clips.find(
    (clip) => clip.id === timeline.selectedClipId,
  );
  const subtitlePresets = useMemo(
    () => videoTimelineSubtitlePresets(timeline),
    [timeline],
  );
  const selectedClipAsset = selectedClip
    ? assetForClip(selectedClip, nodes, assets)
    : undefined;
  const patchSelectedClip = (
    patch: Partial<CanvasVideoTimelineClip>,
    persist = false,
  ) => {
    if (!selectedClip) return;
    const next = normalizeVideoTimeline({
      ...timeline,
      clips: timeline.clips.map((clip) =>
        clip.id === selectedClip.id ? { ...clip, ...patch } : clip,
      ),
    });
    setTimeline(next);
    if (persist) commit(next);
  };
  const videoClips = timeline.clips.filter((clip) => clip.kind === 'video');
  const overlayClips = timeline.clips.filter((clip) => clip.kind === 'image');
  const audioClips = timeline.clips.filter((clip) => clip.kind === 'audio');
  const videoTrackId = timeline.tracks.find(
    (track) => track.type === 'video',
  )?.id;
  const contextClip = clipContextMenu
    ? timeline.clips.find((clip) => clip.id === clipContextMenu.clipId)
    : undefined;
  const closedGapTimeline = gapContextMenu
    ? closeVideoTimelineGap(
        timeline,
        gapContextMenu.trackId,
        gapContextMenu.atTime,
      )
    : timeline;

  const renderTrackControls = (trackId: string) => {
    const track = timeline.tracks.find((item) => item.id === trackId);
    if (!track) return null;
    const audioTrack = track.type === 'video' || track.type === 'audio';
    const toggle = (
      patch: Partial<
        Pick<
          (typeof timeline.tracks)[number],
          'hidden' | 'locked' | 'muted' | 'solo'
        >
      >,
    ) => {
      commit(updateVideoTimelineTrack(timeline, track.id, patch));
    };
    const controlClass =
      'grid size-5 place-items-center rounded bg-black/55 text-white/45 transition-colors hover:bg-white/10 hover:text-white';
    return (
      <div
        data-video-timeline-track-controls={track.type}
        className="absolute left-1 top-1 z-40 flex items-center gap-0.5"
        onPointerDown={(event) => event.stopPropagation()}
        onContextMenu={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          aria-label={`${track.locked ? '解锁' : '锁定'}${track.name}轨`}
          aria-pressed={track.locked}
          title={`${track.locked ? '解锁' : '锁定'}${track.name}轨`}
          onClick={() => toggle({ locked: !track.locked })}
          className={`${controlClass} ${
            track.locked ? 'text-amber-300' : ''
          }`}
        >
          {track.locked ? <Lock size={10} /> : <LockOpen size={10} />}
        </button>
        <button
          type="button"
          aria-label={`${track.hidden ? '显示' : '隐藏'}${track.name}轨`}
          aria-pressed={track.hidden}
          title={`${track.hidden ? '显示' : '隐藏'}${track.name}轨`}
          onClick={() => toggle({ hidden: !track.hidden })}
          className={`${controlClass} ${
            track.hidden ? 'text-sky-300' : ''
          }`}
        >
          {track.hidden ? <EyeOff size={10} /> : <Eye size={10} />}
        </button>
        {audioTrack && (
          <>
            <button
              type="button"
              aria-label={`${track.muted ? '取消静音' : '静音'}${track.name}轨`}
              aria-pressed={track.muted}
              title={`${track.muted ? '取消静音' : '静音'}${track.name}轨`}
              onClick={() => toggle({ muted: !track.muted })}
              className={`${controlClass} ${
                track.muted ? 'text-rose-300' : ''
              }`}
            >
              {track.muted ? <VolumeX size={10} /> : <Volume2 size={10} />}
            </button>
            <button
              type="button"
              aria-label={`${track.solo ? '取消独奏' : '独奏'}${track.name}轨`}
              aria-pressed={track.solo}
              title={`${track.solo ? '取消独奏' : '独奏'}${track.name}轨`}
              onClick={() => toggle({ solo: !track.solo })}
              className={`${controlClass} ${
                track.solo ? 'text-emerald-300' : ''
              }`}
            >
              <Headphones size={10} />
            </button>
          </>
        )}
      </div>
    );
  };

  const renderSupplementalTrack = (
    kind: 'image' | 'audio',
    clips: CanvasVideoTimelineClip[],
  ) => {
    const label = kind === 'image' ? '图片叠加' : '音频';
    const track = timeline.tracks.find((item) => item.type === kind);
    const trackId = track?.id;
    const activeClass =
      kind === 'image'
        ? 'border-violet-400 bg-violet-500/20'
        : 'border-emerald-400 bg-emerald-500/20';
    return (
      <div
        data-video-timeline-track-type={kind}
        className="relative mt-1.5 h-11 rounded-lg border border-white/10 bg-[#0e0e10]"
        onContextMenu={(event) => {
          if (
            (event.target as HTMLElement).closest(
              '[data-video-timeline-clip-id]',
            ) ||
            !trackId
          ) {
            return;
          }
          event.preventDefault();
          const rail = timelineRef.current;
          if (!rail) return;
          const bounds = rail.getBoundingClientRect();
          const ratio = Math.max(
            0,
            Math.min(1, (event.clientX - bounds.left) / bounds.width),
          );
          setGapContextMenu({
            trackId,
            atTime: ratio * timeline.durationSec,
            x: event.clientX,
            y: event.clientY,
          });
        }}
      >
        {trackId && renderTrackControls(trackId)}
        <span className="pointer-events-none absolute left-[96px] top-1 z-20 rounded bg-black/45 px-1.5 py-0.5 text-[8px] text-white/45">
          {label}
        </span>
        {clips.map((clip, index) => {
          const asset = assetForClip(clip, nodes, assets);
          const waveform = asset ? audioWaveforms[asset.id] : undefined;
          const left =
            timeline.durationSec > 0
              ? (clip.start / timeline.durationSec) * 100
              : 0;
          const width =
            timeline.durationSec > 0
              ? (clip.duration / timeline.durationSec) * 100
              : 100;
          const locked = videoTimelineTrackIsLocked(timeline, clip.trackId);
          return (
            <div
              key={clip.id}
              data-video-timeline-clip-id={clip.id}
              data-video-timeline-clip-index={index}
              data-video-timeline-clip-selected={selectedClipIds.includes(
                clip.id,
              )}
              className={`absolute inset-y-1 z-10 min-w-2 cursor-grab overflow-hidden rounded-md border-2 active:cursor-grabbing ${
                selectedClipIds.includes(clip.id)
                  ? activeClass
                  : 'border-white/10 bg-white/[.06]'
              }`}
              style={{
                left: `${left}%`,
                width: `${Math.max(0.6, width)}%`,
              }}
              onPointerDown={(event) => {
                event.stopPropagation();
                if (!locked && activeTool === 'split') {
                  splitClipAtPointer(event, clip.id);
                  return;
                }
                setTimeline((current) => ({
                  ...current,
                  selectedClipId: clip.id,
                  playhead: clip.start,
                }));
                selectClip(
                  clip.id,
                  event.shiftKey || event.metaKey || event.ctrlKey,
                );
                if (!locked) beginSupplementalClipMove(event, clip);
              }}
            >
              {asset?.kind === 'image' ? (
                <img
                  src={asset.dataUrl}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover opacity-45"
                />
              ) : (
                <div
                  data-audio-waveform="1"
                  className="absolute inset-x-1 top-1/2 flex h-6 -translate-y-1/2 items-center gap-px opacity-75"
                >
                  {waveform?.length ? (
                    waveform.map((peak, peakIndex) => (
                      <span
                        key={peakIndex}
                        className="min-w-px flex-1 rounded-full bg-emerald-300/80"
                        style={{ height: `${Math.max(8, peak * 100)}%` }}
                      />
                    ))
                  ) : (
                    <AudioLines size={13} className="text-emerald-300/80" />
                  )}
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
              {kind === 'audio' && (
                <div
                  data-audio-gain-line="1"
                  title={
                    locked
                      ? `${videoTimelineGainLabel(clip.gain)}（轨道已锁定）`
                      : `音量 ${videoTimelineGainLabel(clip.gain)}（拖拽调整，Shift 精细）`
                  }
                  className={`absolute inset-x-1 z-20 h-px bg-white/70 shadow-[0_0_3px_rgba(0,0,0,.5)] ${
                    locked ? 'cursor-not-allowed opacity-45' : 'cursor-ns-resize'
                  }`}
                  style={{
                    top: `${(1 - videoTimelineGainDisplayLevel(clip.gain)) * 100}%`,
                  }}
                  onPointerDown={(event) => {
                    if (!locked) beginGainDrag(event, clip);
                  }}
                >
                  <span className="absolute -right-0.5 -top-2 rounded bg-black/65 px-1 text-[7px] font-mono text-white/80">
                    {videoTimelineGainLabel(clip.gain)}
                  </span>
                </div>
              )}
              <div className="absolute inset-x-2 bottom-1 truncate text-[8px] text-white/80">
                {clip.name} · {clip.duration.toFixed(1)}s
              </div>
              {selectedClipIds.includes(clip.id) && !locked && (
                <>
                  <span
                    data-timeline-trim-handle="left"
                    className="absolute inset-y-0 left-0 z-20 w-4 cursor-col-resize"
                    onPointerDown={(event) =>
                      beginTrim(event, clip.id, 'left')
                    }
                  >
                    <span className="absolute left-1 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-full bg-white" />
                  </span>
                  <span
                    data-timeline-trim-handle="right"
                    className="absolute inset-y-0 right-0 z-20 w-4 cursor-col-resize"
                    onPointerDown={(event) =>
                      beginTrim(event, clip.id, 'right')
                    }
                  >
                    <span className="absolute right-1 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-full bg-white" />
                  </span>
                </>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <Modal
      open={open}
      onClose={
        exporting
          ? () => undefined
          : () => {
              shotAbortRef.current?.abort();
              onClose();
            }
      }
      title="剪辑时间线"
      width="max-w-[1180px]"
      closeOnOverlayClick={!exporting}
    >
      <div
        data-video-timeline-editor="1"
        className="flex max-h-[calc(100vh-112px)] min-h-[660px] flex-col bg-[#101012] text-zinc-100"
      >
        <div className="flex min-h-0 flex-1">
          <main className="flex min-w-0 flex-1 flex-col">
            <section className="relative flex min-h-[390px] flex-1 items-center justify-center overflow-hidden bg-[#070708] p-5">
              <div className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/45 px-3 py-1.5 text-[10px] text-white/70 backdrop-blur">
                <Film size={12} className="text-sky-400" />
                {activePreview?.clip.name ?? '时间线预览'}
                <span className="font-mono text-white/45">
                  {formatVideoTimelineTime(timeline.playhead)} /{' '}
                  {formatVideoTimelineTime(timeline.durationSec)}
                </span>
              </div>
              {activePreview?.asset ? (
                <div className="relative aspect-video w-full max-w-[820px] overflow-hidden rounded-xl border border-white/10 bg-black shadow-2xl">
                  <video
                    ref={previewRef}
                    playsInline
                    preload="metadata"
                    data-video-timeline-preview-transform="1"
                    className="absolute"
                    style={{
                      left: `${activePreview.clip.transform.x * 100}%`,
                      top: `${activePreview.clip.transform.y * 100}%`,
                      width: `${activePreview.clip.transform.width * 100}%`,
                      height: `${activePreview.clip.transform.height * 100}%`,
                      objectFit: activePreview.clip.fit,
                      opacity:
                        activePreview.clip.opacity *
                        videoTimelineClipOpacity(
                          activePreview.clip,
                          timeline.playhead,
                        ),
                      transform: [
                        activePreview.clip.rotation
                          ? `rotate(${activePreview.clip.rotation}deg)`
                          : '',
                        activePreview.clip.mirror ? 'scaleX(-1)' : '',
                        activePreview.clip.mirrorVertical ? 'scaleY(-1)' : '',
                      ]
                        .filter(Boolean)
                        .join(' '),
                    }}
                    onPause={() => setPreviewPlaying(false)}
                    onTimeUpdate={(event) => {
                      if (!previewPlaying || !activePreview) return;
                      const next =
                        activePreview.clip.start +
                        (event.currentTarget.currentTime -
                          activePreview.clip.sourceIn);
                      if (
                        event.currentTarget.currentTime >=
                        activePreview.clip.sourceOut - 0.02
                      ) {
                        const index = timeline.clips.findIndex(
                          (clip) => clip.id === activePreview.clip.id,
                        );
                        const following = timeline.clips[index + 1];
                        if (following) {
                          event.currentTarget.pause();
                          setPreviewPlaying(false);
                          setTimeline((current) => ({
                            ...current,
                            playhead: following.start,
                            selectedClipId: following.id,
                          }));
                          setSelectedClipIds([following.id]);
                        } else {
                          event.currentTarget.pause();
                          setPreviewPlaying(false);
                          setTimeline((current) => ({
                            ...current,
                            playhead: current.durationSec,
                          }));
                        }
                        return;
                      }
                      setTimeline((current) => ({
                        ...current,
                        playhead: Math.max(0, Math.min(current.durationSec, next)),
                      }));
                    }}
                  />
                  {timeline.clips
                    .filter(
                      (clip) => {
                        const track = timeline.tracks.find(
                          (item) => item.id === clip.trackId,
                        );
                        return (
                          clip.kind === 'image' &&
                          !track?.hidden &&
                          timeline.playhead >= clip.start &&
                          timeline.playhead < clip.start + clip.duration
                        );
                      },
                    )
                    .map((clip) => {
                      const overlayAsset = assetForClip(clip, nodes, assets);
                      if (overlayAsset?.kind !== 'image') return null;
                      return (
                        <img
                          key={clip.id}
                          src={overlayAsset.dataUrl}
                          alt=""
                          className="pointer-events-none absolute z-10"
                          style={{
                            left: `${clip.transform.x * 100}%`,
                            top: `${clip.transform.y * 100}%`,
                            width: `${clip.transform.width * 100}%`,
                            height: `${clip.transform.height * 100}%`,
                            objectFit: clip.fit,
                            opacity:
                              clip.opacity *
                              videoTimelineClipOpacity(clip, timeline.playhead),
                            transform: [
                              clip.rotation ? `rotate(${clip.rotation}deg)` : '',
                              clip.mirror ? 'scaleX(-1)' : '',
                              clip.mirrorVertical ? 'scaleY(-1)' : '',
                            ]
                              .filter(Boolean)
                              .join(' '),
                          }}
                        />
                      );
                    })}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent" />
                </div>
              ) : (
                <div className="flex max-w-md flex-col items-center text-center text-white/45">
                  <GalleryEmptyIcon />
                  <div className="mt-4 text-sm font-medium text-white/70">
                    时间线中还没有片段
                  </div>
                  <div className="mt-1 text-xs">
                    连接上游图片或视频节点，或从画布添加视频片段。
                  </div>
                </div>
              )}
              {activePreview?.asset && (
                <button
                  type="button"
                  aria-label={previewPlaying ? '暂停预览' : '播放预览'}
                  onClick={togglePreview}
                  className="absolute bottom-8 left-1/2 grid size-11 -translate-x-1/2 place-items-center rounded-full border border-white/15 bg-black/55 text-white shadow-xl backdrop-blur transition hover:bg-black/75"
                >
                  {previewPlaying ? (
                    <Pause size={16} />
                  ) : (
                    <Play size={16} className="translate-x-0.5" />
                  )}
                </button>
              )}
            </section>

            <section className="border-t border-white/10 bg-[#151517]">
              <div className="flex h-11 items-center gap-1 border-b border-white/10 px-3">
                <button
                  type="button"
                  onClick={splitSelectedClip}
                  disabled={!selectedClip}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[10px] font-medium text-zinc-300 hover:bg-white/10 disabled:opacity-35"
                >
                  <Scissors size={12} />
                  分割
                </button>
                <button
                  type="button"
                  onClick={removeSelectedClip}
                  disabled={!selectedClip}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[10px] font-medium text-zinc-300 hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-35"
                >
                  <Trash2 size={12} />
                  删除片段
                </button>
                <button
                  type="button"
                  onClick={() => commit(addVideoTimelineSubtitle(timeline, timeline.playhead))}
                  disabled={timeline.durationSec <= 0}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[10px] font-medium text-zinc-300 hover:bg-white/10 disabled:opacity-35"
                >
                  <CirclePlus size={12} />
                  添加字幕
                </button>
                <div className="flex-1" />
                <button
                  type="button"
                  onClick={() => setSmartPanelOpen((current) => !current)}
                  disabled={timeline.clips.length === 0 || exporting}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[10px] font-medium transition-colors disabled:opacity-35 ${
                    smartPanelOpen
                      ? 'border-sky-400/30 bg-sky-500/10 text-sky-300'
                      : 'border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  {detectingShots ? (
                    <LoaderCircle size={12} className="animate-spin" />
                  ) : (
                    <ScanSearch size={12} />
                  )}
                  {detectingShots ? '处理中' : '智能剪辑'}
                </button>
                <button
                  type="button"
                  onClick={() => setSourcePickerOpen((current) => !current)}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2 text-[10px] font-medium text-zinc-200 hover:bg-white/10"
                >
                  <CirclePlus size={12} />
                  添加片段
                </button>
                <label className="ml-2 inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-black/20 px-2 text-[9px] text-white/40">
                  播放头
                  <input
                    aria-label="时间线播放头"
                    type="number"
                    min={0}
                    max={timeline.durationSec}
                    step={0.1}
                    value={timeline.playhead.toFixed(1)}
                    onChange={(event) =>
                      setPlayhead(Number(event.target.value))
                    }
                    className="w-14 bg-transparent font-mono text-[9px] text-white/80 outline-none"
                  />
                </label>
              </div>

              {smartPanelOpen && (
                <div
                  data-video-shot-detection-panel="1"
                  className="border-b border-white/10 bg-[#191b1f] px-4 py-3"
                >
                  <div className="flex items-start gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 flex items-center justify-between">
                        <div>
                          <div className="text-xs font-medium text-white/80">
                            自动检测镜头切换
                          </div>
                          <div className="mt-0.5 text-[9px] text-white/35">
                            按帧直方图变化识别硬切，并直接拆分当前时间线片段。
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void detectTimelineShots()}
                          disabled={detectingShots || exporting}
                          className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-sky-600 px-3 text-[10px] font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
                        >
                          {detectingShots ? (
                            <LoaderCircle size={11} className="animate-spin" />
                          ) : (
                            <ScanSearch size={11} />
                          )}
                          {detectingShots ? '检测中' : '开始检测镜头'}
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <label>
                          <span className="mb-1 flex items-center justify-between text-[9px] text-white/40">
                            灵敏度
                            <span className="font-mono text-white/65">
                              {shotSensitivity.toFixed(2)}
                            </span>
                          </span>
                          <input
                            aria-label="镜头检测灵敏度"
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={shotSensitivity}
                            onChange={(event) =>
                              setShotSensitivity(Number(event.target.value))
                            }
                            className="w-full accent-sky-400"
                          />
                        </label>
                        <label>
                          <span className="mb-1 flex items-center justify-between text-[9px] text-white/40">
                            最短镜头
                            <span className="font-mono text-white/65">
                              {shotMinDuration.toFixed(1)}s
                            </span>
                          </span>
                          <input
                            aria-label="最短镜头时长"
                            type="range"
                            min={0.2}
                            max={2}
                            step={0.1}
                            value={shotMinDuration}
                            onChange={(event) =>
                              setShotMinDuration(Number(event.target.value))
                            }
                            className="w-full accent-sky-400"
                          />
                        </label>
                      </div>
                    </div>
                    <div className="w-[230px] shrink-0 rounded-lg border border-white/10 bg-black/20 p-2.5">
                      <div className="mb-1.5 flex items-center justify-between text-[9px] text-white/40">
                        <span>{shotDetectionLabel || '等待开始'}</span>
                        <span>{Math.round(shotDetectionProgress * 100)}%</span>
                      </div>
                      <div className="h-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full bg-sky-400 transition-[width]"
                          style={{ width: `${shotDetectionProgress * 100}%` }}
                        />
                      </div>
                      {shotDetectionMessage && (
                        <div
                          data-video-shot-detection-message="1"
                          className="mt-2 text-[9px] leading-4 text-sky-200/75"
                        >
                          {shotDetectionMessage}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {sourcePickerOpen && (
                <div className="border-b border-white/10 bg-[#1b1b1f] px-4 py-3">
                  <div className="mb-2 text-xs font-medium text-white/80">
                    选择以添加到剪辑时间线
                  </div>
                  <div className="flex max-h-36 gap-2 overflow-x-auto pb-1">
                    <label
                      data-video-timeline-import-source="1"
                      className={`flex w-36 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-sky-400/30 bg-sky-500/[.05] p-2 text-center text-[9px] text-sky-200/80 hover:bg-sky-500/10 ${
                        importingAsset
                          ? 'cursor-wait opacity-50'
                          : ''
                      }`}
                    >
                      {importingAsset ? (
                        <LoaderCircle
                          size={16}
                          className="animate-spin"
                        />
                      ) : (
                        <CirclePlus size={16} />
                      )}
                      <span>导入本地素材</span>
                      <span className="text-[8px] text-white/35">
                        视频 / 图片 / 音频
                      </span>
                      <input
                        aria-label="导入时间线本地素材"
                        type="file"
                        accept="video/*,image/*,audio/*"
                        className="hidden"
                        disabled={importingAsset}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void importSourceAsset(file);
                          event.target.value = '';
                        }}
                      />
                    </label>
                    {sourceItems.length > 0 ? (
                      sourceItems.map(({ node: sourceNode, asset }) => (
                        <button
                          key={`${sourceNode?.id ?? 'asset'}:${asset.id}`}
                          type="button"
                          onClick={() => void addSource(sourceNode, asset)}
                          className="flex w-36 shrink-0 items-center gap-2 rounded-lg border border-white/10 bg-white/[.04] p-2 text-left hover:bg-white/[.08]"
                        >
                          <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-md bg-black">
                            {asset.kind === 'image' ? (
                              <img
                                src={asset.dataUrl}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : asset.kind === 'video' ? (
                              <Film size={16} className="text-sky-400" />
                            ) : (
                              <AudioLines size={16} className="text-emerald-400" />
                            )}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-[10px] font-medium text-white/90">
                              {sourceNode?.title ?? asset.name}
                            </span>
                            <span className="block truncate text-[9px] text-white/40">
                              {asset.name}
                            </span>
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="rounded-lg border border-dashed border-white/10 px-4 py-5 text-xs text-white/40">
                        画布中还没有可用的视频、图片或音频节点。
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div
                data-video-timeline-tabs="1"
                className="mx-3 mb-1 flex items-stretch overflow-x-auto border-b border-white/10 text-[10px] font-medium text-zinc-500"
              >
                {timelineEntries.map((entry) => {
                  const active = entry.id === activeTimelineId;
                  return (
                    <div
                      key={entry.id}
                      className={`group flex cursor-pointer items-center gap-1.5 border-r border-white/10 px-3 py-1 ${
                        active
                          ? 'bg-[#111111] text-zinc-200'
                          : 'hover:bg-[#1a1a1a]'
                      }`}
                      onClick={() => switchTimeline(entry.id)}
                      onDoubleClick={() =>
                        setRenamingTimelineId(entry.id)
                      }
                    >
                      {active && (
                        <span className="size-1.5 rounded-full bg-sky-400" />
                      )}
                      {renamingTimelineId === entry.id ? (
                        <input
                          autoFocus
                          aria-label="时间线名称"
                          defaultValue={entry.name}
                          onClick={(event) => event.stopPropagation()}
                          onBlur={(event) =>
                            renameTimeline(entry.id, event.target.value)
                          }
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              renameTimeline(
                                entry.id,
                                event.currentTarget.value,
                              );
                            } else if (event.key === 'Escape') {
                              setRenamingTimelineId(null);
                            }
                          }}
                          className="w-20 border-b border-zinc-600 bg-transparent text-[10px] text-zinc-200 outline-none"
                        />
                      ) : (
                        <span>{entry.name}</span>
                      )}
                      {timelineEntries.length > 1 && (
                        <button
                          type="button"
                          aria-label="删除时间线"
                          title="删除时间线"
                          onClick={(event) => {
                            event.stopPropagation();
                            deleteTimeline(entry.id);
                          }}
                          className="grid size-4 place-items-center rounded text-zinc-500 opacity-0 hover:bg-rose-500/15 hover:text-rose-300 group-hover:opacity-100"
                        >
                          <Trash2 size={9} />
                        </button>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  aria-label="新增时间线"
                  title="新增时间线"
                  onClick={addTimeline}
                  className="ml-1 grid size-7 place-items-center text-zinc-500 hover:text-zinc-200"
                >
                  <CirclePlus size={12} />
                </button>
              </div>

              <div
                data-timeline-toolbar="1"
                className="mx-3 mb-2 flex flex-wrap items-center gap-1 rounded-full border border-white/10 bg-[#1c1c1c]/90 px-2 py-1 shadow-lg"
              >
                {[
                  {
                    id: 'select' as const,
                    label: '选择',
                    hotkey: 'A',
                    icon: <MousePointer2 size={12} />,
                  },
                  {
                    id: 'split' as const,
                    label: '分割',
                    hotkey: 'B',
                    icon: <Scissors size={12} />,
                  },
                  {
                    id: 'select-left' as const,
                    label: '向左全选',
                    hotkey: '[',
                    icon: <ChevronsLeft size={12} />,
                  },
                  {
                    id: 'select-right' as const,
                    label: '向右全选',
                    hotkey: ']',
                    icon: <ChevronsRight size={12} />,
                  },
                ].map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    title={`${tool.label} (${tool.hotkey})`}
                    aria-label={`${tool.label}工具`}
                    aria-pressed={activeTool === tool.id}
                    onClick={() => {
                      setActiveTool(tool.id);
                      if (tool.id === 'select-left') selectRelative('left');
                      if (tool.id === 'select-right') selectRelative('right');
                    }}
                    className={`flex h-6 items-center gap-1 rounded-full px-2 text-[9px] ${
                      activeTool === tool.id
                        ? 'bg-white/12 text-white'
                        : 'text-zinc-500 hover:bg-white/8 hover:text-zinc-200'
                    }`}
                  >
                    {tool.icon}
                    <span>{tool.label}</span>
                    <span className="text-[8px] text-zinc-500">
                      {tool.hotkey}
                    </span>
                  </button>
                ))}
                <span className="mx-0.5 h-3.5 w-px bg-white/10" />
                <button
                  type="button"
                  aria-label="撤销时间线"
                  title="撤销 (Ctrl+Z)"
                  disabled={historyRef.current.undo.length === 0}
                  onClick={() =>
                    applyTimelineHistory('undo')
                  }
                  className="grid size-6 place-items-center rounded text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                >
                  <Undo2 size={12} />
                </button>
                <button
                  type="button"
                  aria-label="重做时间线"
                  title="重做 (Ctrl+Y)"
                  disabled={historyRef.current.redo.length === 0}
                  onClick={() =>
                    applyTimelineHistory('redo')
                  }
                  className="grid size-6 place-items-center rounded text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                >
                  <Redo2 size={12} />
                </button>
                <span className="mx-0.5 h-3.5 w-px bg-white/10" />
                <button
                  type="button"
                  aria-label="向左裁剪"
                  title="向左裁剪 0.1s"
                  onClick={() => trimSelectedEdge('left')}
                  disabled={selectedClipIds.length === 0}
                  className="grid size-6 place-items-center rounded text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                >
                  <ChevronsLeft size={12} />
                </button>
                <button
                  type="button"
                  aria-label="分割所选片段"
                  title="分割所选片段 (Ctrl+K)"
                  onClick={splitSelectedClip}
                  disabled={selectedClipIds.length === 0}
                  className="grid size-6 place-items-center rounded text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                >
                  <Scissors size={12} />
                </button>
                <button
                  type="button"
                  aria-label="向右裁剪"
                  title="向右裁剪 0.1s"
                  onClick={() => trimSelectedEdge('right')}
                  disabled={selectedClipIds.length === 0}
                  className="grid size-6 place-items-center rounded text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                >
                  <ChevronsRight size={12} />
                </button>
                <button
                  type="button"
                  aria-label="删除所选片段"
                  title="删除所选片段 (Del)"
                  onClick={removeSelectedClip}
                  disabled={selectedClipIds.length === 0}
                  className="grid size-6 place-items-center rounded text-zinc-400 hover:bg-white/10 hover:text-rose-300 disabled:opacity-30"
                >
                  <Trash2 size={12} />
                </button>
                <span className="mx-0.5 h-3.5 w-px bg-white/10" />
                <button
                  type="button"
                  aria-label="磁吸吸附"
                  aria-pressed={magnetic}
                  onClick={() => setMagnetic((current) => !current)}
                  className={`grid size-6 place-items-center rounded ${
                    magnetic
                      ? 'text-violet-400 drop-shadow-[0_0_4px_rgba(192,132,252,.8)]'
                      : 'text-zinc-500 hover:bg-white/10 hover:text-zinc-200'
                  }`}
                >
                  <Magnet size={13} />
                </button>
                <span className="mx-0.5 h-3.5 w-px bg-white/10" />
                <button
                  type="button"
                  aria-label="缩小时间线"
                  onClick={() =>
                    setTimelineZoom((current) =>
                      Math.max(0.5, current - 0.25),
                    )
                  }
                  className="grid size-6 place-items-center rounded text-zinc-400 hover:bg-white/10 hover:text-white"
                >
                  <ZoomOut size={12} />
                </button>
                <input
                  aria-label="时间线缩放"
                  type="range"
                  min={0.5}
                  max={4}
                  step={0.25}
                  value={timelineZoom}
                  onChange={(event) =>
                    setTimelineZoom(Number(event.target.value))
                  }
                  className="w-16 accent-violet-400"
                />
                <button
                  type="button"
                  aria-label="放大时间线"
                  onClick={() =>
                    setTimelineZoom((current) =>
                      Math.min(4, current + 0.25),
                    )
                  }
                  className="grid size-6 place-items-center rounded text-zinc-400 hover:bg-white/10 hover:text-white"
                >
                  <ZoomIn size={12} />
                </button>
              </div>

              <div className="overflow-x-auto px-3 py-3">
                <div
                  ref={timelineRef}
                  data-video-timeline-rail="1"
                  className="relative min-w-[720px] select-none"
                  style={{ width: `${timelineZoom * 100}%` }}
                  onPointerDown={beginTimelineAreaSelection}
                >
                  <div className="mb-1 flex items-center justify-between text-[9px] tabular-nums text-white/35">
                    <span>00:00</span>
                    <span>{formatVideoTimelineTime(timeline.durationSec / 2)}</span>
                    <span>{formatVideoTimelineTime(timeline.durationSec)}</span>
                  </div>
                  {selectionBox && (
                    <div
                      data-video-timeline-selection-box="1"
                      className="pointer-events-none absolute z-[45] rounded border border-sky-400 bg-sky-500/15"
                      style={selectionBox}
                    />
                  )}
                  <div
                    data-video-timeline-track-type="video"
                    className="relative h-[88px] rounded-lg border border-white/10 bg-[#0e0e10]"
                  >
                    {videoTrackId && renderTrackControls(videoTrackId)}
                    {timeline.durationSec > 0 && (
                      <div
                        data-video-timeline-playhead="1"
                        className="pointer-events-none absolute inset-y-0 z-30 w-px bg-sky-400"
                        style={{
                          left: `${(timeline.playhead / timeline.durationSec) * 100}%`,
                        }}
                      >
                        <span className="absolute -left-[4px] top-0 size-2 rounded-b bg-sky-400" />
                      </div>
                    )}
                    {videoClips.map((clip, index) => {
                      const asset = assetForClip(clip, nodes, assets);
                      const locked = videoTimelineTrackIsLocked(
                        timeline,
                        clip.trackId,
                      );
                      const left =
                        timeline.durationSec > 0
                          ? (clip.start / timeline.durationSec) * 100
                          : 0;
                      const width =
                        timeline.durationSec > 0
                          ? (clip.duration / timeline.durationSec) * 100
                          : 100;
                      return (
                        <div
                          key={clip.id}
                          data-video-timeline-clip-id={clip.id}
                          data-video-timeline-clip-index={index}
                          data-video-timeline-clip-selected={selectedClipIds.includes(
                            clip.id,
                          )}
                          draggable={!locked}
                          className={`absolute top-1 z-10 h-20 min-w-2 cursor-grab overflow-hidden rounded-lg border-2 active:cursor-grabbing ${
                            selectedClipIds.includes(clip.id)
                              ? 'border-sky-400 bg-sky-500/15'
                              : 'border-white/10 bg-white/[.06]'
                          }`}
                          style={{
                            left: `${left}%`,
                            width: `${Math.max(0.6, width)}%`,
                          }}
                          onPointerDown={(event) => {
                            event.stopPropagation();
                            if (!locked && activeTool === 'split') {
                              splitClipAtPointer(event, clip.id);
                              return;
                            }
                            setTimeline((current) => ({
                              ...current,
                              selectedClipId: clip.id,
                              playhead: clip.start,
                            }));
                            selectClip(
                              clip.id,
                              event.shiftKey ||
                                event.metaKey ||
                                event.ctrlKey,
                            );
                          }}
                          onContextMenu={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            setTimeline((current) => ({
                              ...current,
                              selectedClipId: clip.id,
                            }));
                            setSelectedClipIds([clip.id]);
                            setClipContextMenu({
                              clipId: clip.id,
                              x: event.clientX,
                              y: event.clientY,
                            });
                          }}
                          onDragStart={(event) => {
                            setDraggingClipId(clip.id);
                            event.dataTransfer.effectAllowed = 'move';
                            event.dataTransfer.setData('text/plain', clip.id);
                          }}
                          onDragOver={(event) => {
                            event.preventDefault();
                            event.dataTransfer.dropEffect = 'move';
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            if (locked) return;
                            const sourceId =
                              draggingClipId ||
                              event.dataTransfer.getData('text/plain');
                            if (!sourceId) return;
                            commit(
                              moveVideoTimelineClip(
                                timeline,
                                sourceId,
                                index,
                              ),
                            );
                            setDraggingClipId(null);
                          }}
                        >
                          {asset && (
                            <video
                              src={asset.dataUrl}
                              muted
                              playsInline
                              preload="metadata"
                              className="absolute inset-0 h-full w-full object-cover opacity-55"
                            />
                          )}
                          {clip.freezeAt !== null && (
                            <span className="absolute left-2 top-1.5 z-10 rounded bg-violet-500/75 px-1 py-0.5 text-[7px] font-bold text-white">
                              定格
                            </span>
                          )}
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/15" />
                          <div className="absolute inset-x-2 bottom-1.5 truncate text-[9px] font-medium text-white/85">
                            {clip.name}
                          </div>
                          <div className="absolute right-2 top-1.5 font-mono text-[8px] text-white/55">
                            {clip.duration.toFixed(1)}s
                          </div>
                          {selectedClipIds.includes(clip.id) && !locked && (
                            <>
                              <span
                                data-timeline-trim-handle="left"
                                className="absolute inset-y-0 left-0 z-20 w-5 cursor-col-resize"
                                onPointerDown={(event) =>
                                  beginTrim(event, clip.id, 'left')
                                }
                              >
                                <span className="absolute left-1.5 top-1/2 h-8 w-[3px] -translate-y-1/2 rounded-full bg-white" />
                              </span>
                              <span
                                data-timeline-trim-handle="right"
                                className="absolute inset-y-0 right-0 z-20 w-5 cursor-col-resize"
                                onPointerDown={(event) =>
                                  beginTrim(event, clip.id, 'right')
                                }
                              >
                                <span className="absolute right-1.5 top-1/2 h-8 w-[3px] -translate-y-1/2 rounded-full bg-white" />
                              </span>
                            </>
                          )}
                        </div>
                      );
                    })}
                    {timeline.clips.length === 0 && (
                      <div className="absolute inset-0 grid place-items-center text-[10px] text-white/30">
                        拖拽素材至此新建轨道，或点击“添加片段”
                      </div>
                    )}
                  </div>
                  {renderSupplementalTrack('image', overlayClips)}
                  {renderSupplementalTrack('audio', audioClips)}
                  <div className="mt-2 flex h-8 items-center rounded-md border border-white/10 bg-[#0d0d0f] px-2">
                    <span className="mr-2 inline-flex items-center gap-1 text-[9px] text-white/35">
                      <AudioLines size={10} />
                      字幕
                    </span>
                    <div className="relative h-5 flex-1">
                      {timeline.subtitles.map((subtitle) => (
                        <div
                          key={subtitle.id}
                          className="absolute inset-y-0 rounded bg-amber-400/20 ring-1 ring-amber-400/35"
                          style={{
                            left:
                              timeline.durationSec > 0
                                ? `${(subtitle.start / timeline.durationSec) * 100}%`
                                : 0,
                            width:
                              timeline.durationSec > 0
                                ? `${((subtitle.end - subtitle.start) / timeline.durationSec) * 100}%`
                                : 0,
                          }}
                          title={subtitle.text}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </main>

          <aside className="w-[286px] shrink-0 overflow-y-auto border-l border-white/10 bg-[#18181b] p-4">
            <div className="mb-4 flex items-center gap-2 text-xs font-semibold text-white/85">
              <Settings2 size={13} className="text-sky-400" />
              片段属性
            </div>
            {selectedClip ? (
              <div className="space-y-3">
                <label className="block">
                  <span className="mb-1 block text-[9px] text-white/40">片段名称</span>
                  <input
                    aria-label="片段名称"
                    value={selectedClip.name}
                    onChange={(event) =>
                      setTimeline((current) => ({
                        ...current,
                        clips: current.clips.map((clip) =>
                          clip.id === selectedClip.id
                            ? { ...clip, name: event.target.value }
                            : clip,
                        ),
                      }))
                    }
                    onBlur={() => commit(timeline)}
                    className="h-8 w-full rounded-md border border-white/10 bg-black/25 px-2 text-[10px] text-white outline-none focus:border-sky-400/50"
                  />
                </label>
                <div className="flex items-center justify-between rounded-md border border-white/10 bg-black/20 px-2 py-1.5 text-[9px] text-white/45">
                  <span>
                    {selectedClip.kind === 'video'
                      ? '视频轨'
                      : selectedClip.kind === 'image'
                        ? '图片叠加轨'
                        : '音频轨'}
                  </span>
                  <span className="font-mono text-white/65">
                    {selectedClip.start.toFixed(2)}s
                  </span>
                </div>
                {selectedClip.kind === 'video' && (
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      {
                        id: 'freeze',
                        label:
                          selectedClip.freezeAt !== null
                            ? '取消定格'
                            : '定格',
                        active: selectedClip.freezeAt !== null,
                        disabled:
                          selectedClip.freezeAt === null &&
                          (timeline.playhead < selectedClip.start ||
                            timeline.playhead >=
                              selectedClip.start + selectedClip.duration),
                        patch: {
                          freezeAt:
                            selectedClip.freezeAt !== null
                              ? null
                              : Math.max(
                                  selectedClip.sourceIn,
                                  Math.min(
                                    selectedClip.sourceOut,
                                    selectedClip.sourceIn +
                                      (timeline.playhead -
                                        selectedClip.start),
                                  ),
                                ),
                        },
                      },
                      {
                        id: 'mirror',
                        label: '镜像',
                        active: selectedClip.mirror,
                        disabled: false,
                        patch: { mirror: !selectedClip.mirror },
                      },
                      {
                        id: 'reverse',
                        label: '倒放',
                        active: selectedClip.reverse,
                        disabled: false,
                        patch: { reverse: !selectedClip.reverse },
                      },
                      {
                        id: 'audio-detach',
                        label: selectedClip.audioDetached
                          ? '还原音频'
                          : '分离音频',
                        active: selectedClip.audioDetached,
                        disabled: false,
                        patch: {
                          audioDetached: !selectedClip.audioDetached,
                        },
                      },
                    ].map((action) => (
                      <button
                        key={action.id}
                        type="button"
                        aria-label={action.label}
                        aria-pressed={action.active}
                        disabled={action.disabled}
                        onClick={() =>
                          commit({
                            ...timeline,
                            clips: timeline.clips.map((clip) =>
                              clip.id === selectedClip.id
                                ? { ...clip, ...action.patch }
                                : clip,
                            ),
                          })
                        }
                        className={`h-7 rounded-md border text-[9px] transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                          action.active
                            ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                            : 'border-white/10 bg-black/20 text-white/55 hover:bg-white/10'
                        }`}
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                )}
                {selectedClip.kind !== 'video' && (
                  <label className="block">
                    <span className="mb-1 block text-[9px] text-white/40">
                      轨道起点
                    </span>
                    <input
                      aria-label="片段轨道起点"
                      type="number"
                      min={0}
                      max={3600}
                      step={0.1}
                      value={selectedClip.start.toFixed(2)}
                      onChange={(event) =>
                        setTimeline((current) =>
                          moveVideoTimelineClipToTime(
                            current,
                            selectedClip.id,
                            Number(event.target.value),
                          ),
                        )
                      }
                      onBlur={() => commit(timeline)}
                      className="h-8 w-full rounded-md border border-white/10 bg-black/25 px-2 font-mono text-[10px] text-white outline-none"
                    />
                  </label>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label>
                    <span className="mb-1 block text-[9px] text-white/40">入点</span>
                    <input
                      aria-label="片段入点"
                      type="number"
                      min={0}
                      max={selectedClip.sourceOut - 0.1}
                      step={0.05}
                      value={selectedClip.sourceIn.toFixed(2)}
                      onChange={(event) =>
                        setTimeline((current) =>
                          trimVideoTimelineClip(
                            current,
                            selectedClip.id,
                            'left',
                            Number(event.target.value),
                          ),
                        )
                      }
                      onBlur={() => commit(timeline)}
                      className="h-8 w-full rounded-md border border-white/10 bg-black/25 px-2 font-mono text-[10px] text-white outline-none"
                    />
                  </label>
                  <label>
                    <span className="mb-1 block text-[9px] text-white/40">出点</span>
                    <input
                      aria-label="片段出点"
                      type="number"
                      min={selectedClip.sourceIn + 0.1}
                      max={selectedClip.sourceDuration}
                      step={0.05}
                      value={selectedClip.sourceOut.toFixed(2)}
                      onChange={(event) =>
                        setTimeline((current) =>
                          trimVideoTimelineClip(
                            current,
                            selectedClip.id,
                            'right',
                            Number(event.target.value),
                          ),
                        )
                      }
                      onBlur={() => commit(timeline)}
                      className="h-8 w-full rounded-md border border-white/10 bg-black/25 px-2 font-mono text-[10px] text-white outline-none"
                    />
                  </label>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 p-3 text-[9px] leading-4 text-white/45">
                  源素材 {selectedClip.sourceDuration.toFixed(2)}s · 片段{' '}
                  {selectedClip.duration.toFixed(2)}s
                  {selectedClipAsset ? ` · ${selectedClipAsset.name}` : ''}
                </div>
                {selectedClip.kind !== 'audio' && (
                  <div
                    data-video-clip-transform="1"
                    className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-3"
                  >
                    <div className="flex items-center justify-between text-[9px] text-white/45">
                      <span>画面变换</span>
                      <span className="font-mono">
                        {Math.round(selectedClip.transform.width * 100)} ×{' '}
                        {Math.round(selectedClip.transform.height * 100)}%
                      </span>
                    </div>
                    <label className="block">
                      <span className="mb-1 block text-[9px] text-white/40">
                        画面适配
                      </span>
                      <select
                        aria-label="片段画面适配"
                        value={selectedClip.fit}
                        onChange={(event) =>
                          patchSelectedClip(
                            {
                              fit:
                                event.target.value === 'cover'
                                  ? 'cover'
                                  : 'contain',
                            },
                            true,
                          )
                        }
                        className="h-8 w-full rounded-md border border-white/10 bg-[#18181b] px-2 text-[10px] text-white outline-none"
                      >
                        <option value="contain">适应</option>
                        <option value="cover">覆盖</option>
                      </select>
                    </label>
                    {(
                      [
                        ['width', '画面宽度'],
                        ['height', '画面高度'],
                        ['x', '水平位置'],
                        ['y', '垂直位置'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="block">
                        <span className="mb-1 flex items-center justify-between text-[9px] text-white/40">
                          <span>{label}</span>
                          <span className="font-mono text-white/65">
                            {Math.round(selectedClip.transform[key] * 100)}%
                          </span>
                        </span>
                        <input
                          aria-label={`片段${label}`}
                          type="range"
                          min={key === 'width' || key === 'height' ? 5 : 0}
                          max={
                            key === 'width' || key === 'height' ? 100 : 95
                          }
                          step={1}
                          value={Math.round(
                            selectedClip.transform[key] * 100,
                          )}
                          onChange={(event) =>
                            patchSelectedClip({
                              transform: {
                                ...selectedClip.transform,
                                [key]:
                                  Number(event.target.value) / 100,
                              },
                            })
                          }
                          onPointerUp={() =>
                            patchSelectedClip({}, true)
                          }
                          className="w-full accent-sky-400"
                        />
                      </label>
                    ))}
                    <div className="grid grid-cols-2 gap-2">
                      <label>
                        <span className="mb-1 block text-[9px] text-white/40">
                          旋转
                        </span>
                        <select
                          aria-label="片段旋转"
                          value={selectedClip.rotation}
                          onChange={(event) =>
                            patchSelectedClip(
                              {
                                rotation: Number(
                                  event.target.value,
                                ) as CanvasVideoTimelineClip['rotation'],
                              },
                              true,
                            )
                          }
                          className="h-8 w-full rounded-md border border-white/10 bg-[#18181b] px-2 text-[10px] text-white outline-none"
                        >
                          <option value={0}>0°</option>
                          <option value={90}>90°</option>
                          <option value={180}>180°</option>
                          <option value={270}>270°</option>
                        </select>
                      </label>
                      <label>
                        <span className="mb-1 block text-[9px] text-white/40">
                          不透明度
                        </span>
                        <input
                          aria-label="片段不透明度"
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={Math.round(selectedClip.opacity * 100)}
                          onChange={(event) =>
                            patchSelectedClip({
                              opacity: Number(event.target.value) / 100,
                            })
                          }
                          onPointerUp={() =>
                            patchSelectedClip({}, true)
                          }
                          className="mt-[17px] w-full accent-sky-400"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        aria-label="水平镜像"
                        aria-pressed={selectedClip.mirror}
                        onClick={() =>
                          patchSelectedClip(
                            { mirror: !selectedClip.mirror },
                            true,
                          )
                        }
                        className={`h-7 rounded-md border text-[9px] ${
                          selectedClip.mirror
                            ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                            : 'border-white/10 bg-black/20 text-white/55'
                        }`}
                      >
                        水平镜像
                      </button>
                      <button
                        type="button"
                        aria-label="垂直镜像"
                        aria-pressed={selectedClip.mirrorVertical}
                        onClick={() =>
                          patchSelectedClip(
                            {
                              mirrorVertical:
                                !selectedClip.mirrorVertical,
                            },
                            true,
                          )
                        }
                        className={`h-7 rounded-md border text-[9px] ${
                          selectedClip.mirrorVertical
                            ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                            : 'border-white/10 bg-black/20 text-white/55'
                        }`}
                      >
                        垂直镜像
                      </button>
                    </div>
                  </div>
                )}
                <label className="block">
                  <span className="mb-1 flex items-center justify-between text-[9px] text-white/40">
                    <span>音量</span>
                    <span className="font-mono text-white/65">
                      {videoTimelineGainLabel(selectedClip.gain)}
                    </span>
                  </span>
                  <input
                    aria-label="片段音量"
                    type="range"
                    min={-60}
                    max={30}
                    step={0.1}
                    value={videoTimelineGainToDb(selectedClip.gain).toFixed(1)}
                    onChange={(event) => {
                      const gain = videoTimelineDbToGain(
                        Number(event.target.value),
                      );
                      setTimeline((current) => ({
                        ...current,
                        clips: current.clips.map((clip) =>
                          clip.id === selectedClip.id
                            ? { ...clip, gain }
                            : clip,
                        ),
                      }));
                    }}
                    onPointerUp={() => commit(timeline)}
                    className="w-full accent-sky-400"
                  />
                </label>
                {selectedClip.kind !== 'image' &&
                !(
                  selectedClip.kind === 'video' &&
                  selectedClip.audioDetached
                ) ? (
                  <TimelineAudioProcessingControl
                    clipId={selectedClip.id}
                    value={selectedClip.audioProcessing}
                    onChange={(audioProcessing) =>
                      commit({
                        ...timeline,
                        clips: timeline.clips.map((clip) =>
                          clip.id === selectedClip.id
                            ? { ...clip, audioProcessing }
                            : clip,
                        ),
                      })
                    }
                  />
                ) : null}
                {selectedClip.kind === 'image' && (
                  <>
                    <label className="block">
                      <span className="mb-1 block text-[9px] text-white/40">
                        叠加不透明度
                      </span>
                      <input
                        aria-label="图片叠加不透明度"
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={selectedClip.opacity}
                        onChange={(event) => {
                          const opacity = Number(event.target.value);
                          setTimeline((current) => ({
                            ...current,
                            clips: current.clips.map((clip) =>
                              clip.id === selectedClip.id
                                ? { ...clip, opacity }
                                : clip,
                            ),
                          }));
                        }}
                        onPointerUp={() => commit(timeline)}
                        className="w-full accent-violet-400"
                      />
                    </label>
                    <label>
                      <span className="mb-1 block text-[9px] text-white/40">
                        画面适配
                      </span>
                      <select
                        aria-label="图片叠加适配"
                        value={selectedClip.fit}
                        onChange={(event) =>
                          commit({
                            ...timeline,
                            clips: timeline.clips.map((clip) =>
                              clip.id === selectedClip.id
                                ? {
                                    ...clip,
                                    fit: event.target.value as
                                      | 'contain'
                                      | 'cover',
                                  }
                                : clip,
                            ),
                          })
                        }
                        className="h-8 w-full rounded-md border border-white/10 bg-[#232326] px-2 text-[10px] outline-none"
                      >
                        <option value="contain">适应</option>
                        <option value="cover">填充</option>
                      </select>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['x', 'y', 'width', 'height'] as const).map((key) => (
                        <label key={key}>
                          <span className="mb-1 block text-[9px] text-white/40">
                            {key === 'x'
                              ? 'X'
                              : key === 'y'
                                ? 'Y'
                                : key === 'width'
                                  ? '宽度'
                                  : '高度'}
                          </span>
                          <input
                            aria-label={`图片叠加 ${key}`}
                            type="number"
                            min={0}
                            max={1}
                            step={0.01}
                            value={selectedClip.transform[key].toFixed(2)}
                            onChange={(event) => {
                              const value = Number(event.target.value);
                              setTimeline((current) => ({
                                ...current,
                                clips: current.clips.map((clip) =>
                                  clip.id === selectedClip.id
                                    ? {
                                        ...clip,
                                        transform: {
                                          ...clip.transform,
                                          [key]: value,
                                        },
                                      }
                                    : clip,
                                ),
                              }));
                            }}
                            onBlur={() => commit(timeline)}
                            className="h-8 w-full rounded-md border border-white/10 bg-black/25 px-2 font-mono text-[10px] outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  </>
                )}
                <TimelineTransitionControl
                  label="入场转场"
                  value={selectedClip.transitionIn}
                  duration={selectedClip.transitionInDuration}
                  curve={selectedClip.transitionInCurve}
                  direction={selectedClip.transitionInDirection}
                  onChange={(type, duration, custom) =>
                    commit(
                      updateVideoTimelineTransition(
                        timeline,
                        selectedClip.id,
                        'in',
                        type,
                        duration,
                        custom,
                      ),
                    )
                  }
                />
                <TimelineTransitionControl
                  label="出场转场"
                  value={selectedClip.transitionOut}
                  duration={selectedClip.transitionOutDuration}
                  curve={selectedClip.transitionOutCurve}
                  direction={selectedClip.transitionOutDirection}
                  onChange={(type, duration, custom) =>
                    commit(
                      updateVideoTimelineTransition(
                        timeline,
                        selectedClip.id,
                        'out',
                        type,
                        duration,
                        custom,
                      ),
                    )
                  }
                />
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-white/10 p-4 text-[10px] leading-5 text-white/40">
                选择时间线中的片段以编辑入点、出点、音量与转场。
              </div>
            )}

            <div className="mb-3 mt-6 flex items-center gap-2 text-xs font-semibold text-white/85">
              <Film size={13} className="text-amber-400" />
              字幕
            </div>
            <div className="space-y-2">
              {timeline.subtitles.map((subtitle) => (
                <div
                  key={subtitle.id}
                  className="rounded-lg border border-white/10 bg-black/20 p-2"
                >
                  <div className="flex items-center gap-1">
                    <input
                      aria-label="字幕开始时间"
                      type="number"
                      min={0}
                      max={timeline.durationSec}
                      step={0.1}
                      value={subtitle.start.toFixed(1)}
                      onChange={(event) =>
                        setTimeline((current) =>
                          updateVideoTimelineSubtitle(current, subtitle.id, {
                            start: Number(event.target.value),
                          }),
                        )
                      }
                      onBlur={() => commit(timeline)}
                      className="h-6 w-14 rounded border border-white/10 bg-black/20 px-1 font-mono text-[9px] outline-none"
                    />
                    <span className="text-[9px] text-white/30">至</span>
                    <input
                      aria-label="字幕结束时间"
                      type="number"
                      min={0}
                      max={timeline.durationSec}
                      step={0.1}
                      value={subtitle.end.toFixed(1)}
                      onChange={(event) =>
                        setTimeline((current) =>
                          updateVideoTimelineSubtitle(current, subtitle.id, {
                            end: Number(event.target.value),
                          }),
                        )
                      }
                      onBlur={() => commit(timeline)}
                      className="h-6 w-14 rounded border border-white/10 bg-black/20 px-1 font-mono text-[9px] outline-none"
                    />
                    <button
                      type="button"
                      aria-label="删除字幕"
                      onClick={() =>
                        commit(
                          removeVideoTimelineSubtitle(timeline, subtitle.id),
                        )
                      }
                      className="ml-auto grid size-6 place-items-center rounded text-white/35 hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 size={10} />
                    </button>
                  </div>
                  <input
                    aria-label="字幕文本"
                    value={subtitle.text}
                    onChange={(event) =>
                      setTimeline((current) =>
                        updateVideoTimelineSubtitle(current, subtitle.id, {
                          text: event.target.value,
                        }),
                      )
                    }
                    onBlur={() => commit(timeline)}
                    className="mt-1 h-7 w-full rounded border border-white/10 bg-black/20 px-2 text-[10px] outline-none focus:border-sky-400/50"
                  />
                  <div className="mt-2 grid grid-cols-[1fr_auto] gap-1.5">
                    <label>
                      <span className="mb-1 block text-[9px] text-white/40">
                        样式预设
                      </span>
                      <select
                        aria-label="字幕样式预设"
                        value={
                          subtitlePresets.find((preset) =>
                            videoTimelineSubtitleStyleMatchesPreset(
                              subtitle.style,
                              preset,
                            ),
                          )?.id ?? ''
                        }
                        onChange={(event) => {
                          const preset = subtitlePresets.find(
                            (candidate) =>
                              candidate.id === event.target.value,
                          );
                          if (preset) {
                            commitSubtitleStyle(subtitle.id, preset.style);
                          }
                        }}
                        className="h-7 w-full rounded border border-white/10 bg-[#232326] px-1 text-[9px] outline-none"
                      >
                        <option value="">自定义样式</option>
                        {subtitlePresets.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.builtIn ? preset.name : `${preset.name} · 自定义`}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      aria-label="删除字幕样式预设"
                      disabled={(() => {
                        const matched = subtitlePresets.find((preset) =>
                          videoTimelineSubtitleStyleMatchesPreset(
                            subtitle.style,
                            preset,
                          ),
                        );
                        return !matched || matched.builtIn;
                      })()}
                      onClick={() => {
                        const matched = subtitlePresets.find((preset) =>
                          videoTimelineSubtitleStyleMatchesPreset(
                            subtitle.style,
                            preset,
                          ),
                        );
                        if (matched && !matched.builtIn) {
                          commit(
                            removeVideoTimelineSubtitlePreset(
                              timeline,
                              matched.id,
                            ),
                          );
                        }
                      }}
                      className="mt-[17px] grid size-7 place-items-center rounded border border-white/10 text-white/35 hover:bg-rose-500/15 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-25"
                    >
                      <Trash2 size={10} />
                    </button>
                  </div>
                  <div className="mt-1.5 grid grid-cols-[1fr_auto] gap-1.5">
                    <input
                      aria-label="字幕预设名称"
                      value={subtitlePresetNames[subtitle.id] ?? ''}
                      placeholder="新预设名称"
                      onChange={(event) =>
                        setSubtitlePresetNames((current) => ({
                          ...current,
                          [subtitle.id]: event.target.value,
                        }))
                      }
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter') return;
                        event.preventDefault();
                        const name = (
                          subtitlePresetNames[subtitle.id] ?? ''
                        ).trim();
                        if (!name) return;
                        commit(
                          addVideoTimelineSubtitlePreset(
                            timeline,
                            name,
                            subtitle.style,
                          ),
                        );
                        setSubtitlePresetNames((current) => ({
                          ...current,
                          [subtitle.id]: '',
                        }));
                      }}
                      className="h-7 rounded border border-white/10 bg-black/20 px-2 text-[9px] outline-none focus:border-amber-400/50"
                    />
                    <button
                      type="button"
                      aria-label="保存字幕样式预设"
                      disabled={!(subtitlePresetNames[subtitle.id] ?? '').trim()}
                      onClick={() => {
                        const name = (
                          subtitlePresetNames[subtitle.id] ?? ''
                        ).trim();
                        if (!name) return;
                        commit(
                          addVideoTimelineSubtitlePreset(
                            timeline,
                            name,
                            subtitle.style,
                          ),
                        );
                        setSubtitlePresetNames((current) => ({
                          ...current,
                          [subtitle.id]: '',
                        }));
                      }}
                      className="h-7 rounded border border-amber-400/25 bg-amber-500/10 px-2 text-[9px] text-amber-200 hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      保存
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label>
                      <span className="mb-1 block text-[9px] text-white/40">
                        字体
                      </span>
                      <select
                        aria-label="字幕字体"
                        value={subtitle.style.fontFamily}
                        onChange={(event) =>
                          commitSubtitleStyle(subtitle.id, {
                            fontFamily: event.target.value as
                              | 'sans'
                              | 'serif'
                              | 'mono',
                          })
                        }
                        className="h-7 w-full rounded border border-white/10 bg-[#232326] px-1 text-[9px] outline-none"
                      >
                        <option value="sans">无衬线</option>
                        <option value="serif">衬线</option>
                        <option value="mono">等宽</option>
                      </select>
                    </label>
                    <label>
                      <span className="mb-1 flex items-center justify-between text-[9px] text-white/40">
                        字号
                        <span className="font-mono text-white/65">
                          {subtitle.style.fontSizeScale.toFixed(1)}x
                        </span>
                      </span>
                      <input
                        aria-label="字幕字号"
                        type="range"
                        min={0.6}
                        max={2}
                        step={0.1}
                        value={subtitle.style.fontSizeScale}
                        onChange={(event) =>
                          commitSubtitleStyle(subtitle.id, {
                            fontSizeScale: Number(event.target.value),
                          })
                        }
                        className="w-full accent-amber-400"
                      />
                    </label>
                    <label>
                      <span className="mb-1 block text-[9px] text-white/40">
                        颜色
                      </span>
                      <input
                        aria-label="字幕颜色"
                        type="color"
                        value={subtitle.style.color}
                        onChange={(event) =>
                          commitSubtitleStyle(subtitle.id, {
                            color: event.target.value,
                          })
                        }
                        className="h-7 w-full rounded border border-white/10 bg-transparent p-0.5"
                      />
                    </label>
                    <label>
                      <span className="mb-1 flex items-center justify-between text-[9px] text-white/40">
                        背景
                        <span className="font-mono text-white/65">
                          {Math.round(subtitle.style.backgroundOpacity * 100)}%
                        </span>
                      </span>
                      <input
                        aria-label="字幕背景"
                        type="range"
                        min={0}
                        max={0.95}
                        step={0.05}
                        value={subtitle.style.backgroundOpacity}
                        onChange={(event) =>
                          commitSubtitleStyle(subtitle.id, {
                            backgroundOpacity: Number(event.target.value),
                          })
                        }
                        className="w-full accent-amber-400"
                      />
                    </label>
                    <label>
                      <span className="mb-1 block text-[9px] text-white/40">
                        位置
                      </span>
                      <select
                        aria-label="字幕位置"
                        value={subtitle.style.position}
                        onChange={(event) =>
                          commitSubtitleStyle(subtitle.id, {
                            position: event.target.value as
                              | 'top'
                              | 'middle'
                              | 'bottom',
                          })
                        }
                        className="h-7 w-full rounded border border-white/10 bg-[#232326] px-1 text-[9px] outline-none"
                      >
                        <option value="top">顶部</option>
                        <option value="middle">居中</option>
                        <option value="bottom">底部</option>
                      </select>
                    </label>
                    <label>
                      <span className="mb-1 block text-[9px] text-white/40">
                        对齐
                      </span>
                      <select
                        aria-label="字幕对齐"
                        value={subtitle.style.alignment}
                        onChange={(event) =>
                          commitSubtitleStyle(subtitle.id, {
                            alignment: event.target.value as
                              | 'left'
                              | 'center'
                              | 'right',
                          })
                        }
                        className="h-7 w-full rounded border border-white/10 bg-[#232326] px-1 text-[9px] outline-none"
                      >
                        <option value="left">左对齐</option>
                        <option value="center">居中</option>
                        <option value="right">右对齐</option>
                      </select>
                    </label>
                  </div>
                  <label className="mt-2 flex items-center justify-between rounded border border-white/10 bg-black/20 px-2 py-1 text-[9px] text-white/50">
                    描边
                    <input
                      aria-label="字幕描边"
                      type="checkbox"
                      checked={subtitle.style.outline}
                      onChange={(event) =>
                        commitSubtitleStyle(subtitle.id, {
                          outline: event.target.checked,
                        })
                      }
                      className="accent-amber-400"
                    />
                  </label>
                </div>
              ))}
              {timeline.subtitles.length === 0 && (
                <div className="rounded-lg border border-dashed border-white/10 p-3 text-[10px] leading-4 text-white/35">
                  在播放头位置添加字幕，导出时写入画面。
                </div>
              )}
            </div>

            <div className="mb-3 mt-6 flex items-center gap-2 text-xs font-semibold text-white/85">
              <Download size={13} className="text-emerald-400" />
              导出设置
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label>
                <span className="mb-1 block text-[9px] text-white/40">格式</span>
                <select
                  aria-label="时间线导出格式"
                  value={timeline.exportSettings.format}
                  onChange={(event) =>
                    commit({
                      ...timeline,
                      exportSettings: {
                        ...timeline.exportSettings,
                        format: event.target.value as 'mp4' | 'webm',
                      },
                    })
                  }
                  className="h-8 w-full rounded-md border border-white/10 bg-[#232326] px-2 text-[10px] outline-none"
                >
                  <option value="mp4">MP4 · H.264/AAC</option>
                  <option value="webm">WebM · VP9/Opus</option>
                </select>
              </label>
              <label>
                <span className="mb-1 block text-[9px] text-white/40">分辨率</span>
                <select
                  aria-label="时间线导出分辨率"
                  value={timeline.exportSettings.resolution}
                  onChange={(event) =>
                    commit({
                      ...timeline,
                      exportSettings: {
                        ...timeline.exportSettings,
                        resolution: event.target.value as CanvasVideoTimeline['exportSettings']['resolution'],
                      },
                    })
                  }
                  className="h-8 w-full rounded-md border border-white/10 bg-[#232326] px-2 text-[10px] outline-none"
                >
                  <option value="source">源分辨率</option>
                  <option value="720P">720P</option>
                  <option value="1080P">1080P</option>
                </select>
              </label>
              <label>
                <span className="mb-1 block text-[9px] text-white/40">帧率</span>
                <select
                  aria-label="时间线导出帧率"
                  value={timeline.exportSettings.fps}
                  onChange={(event) =>
                    commit({
                      ...timeline,
                      exportSettings: {
                        ...timeline.exportSettings,
                        fps: Number(event.target.value) as 24 | 30 | 60,
                      },
                    })
                  }
                  className="h-8 w-full rounded-md border border-white/10 bg-[#232326] px-2 text-[10px] outline-none"
                >
                  <option value={24}>24 fps</option>
                  <option value={30}>30 fps</option>
                  <option value={60}>60 fps</option>
                </select>
              </label>
              <label>
                <span className="mb-1 block text-[9px] text-white/40">
                  补帧方式
                </span>
                <select
                  aria-label="时间线补帧方式"
                  value={
                    timeline.exportSettings.frameInterpolation
                      ? 'optical'
                      : 'dup'
                  }
                  onChange={(event) =>
                    commit({
                      ...timeline,
                      exportSettings: {
                        ...timeline.exportSettings,
                        frameInterpolation:
                          event.target.value === 'optical',
                      },
                    })
                  }
                  className="h-8 w-full rounded-md border border-white/10 bg-[#232326] px-2 text-[10px] outline-none"
                >
                  <option value="dup">重复补帧</option>
                  <option value="optical">光流法</option>
                </select>
              </label>
              <label>
                <span className="mb-1 block text-[9px] text-white/40">CRF</span>
                <input
                  aria-label="时间线导出 CRF"
                  type="number"
                  min={0}
                  max={51}
                  step={1}
                  value={timeline.exportSettings.crf}
                  onChange={(event) =>
                    setTimeline((current) => ({
                      ...current,
                      exportSettings: {
                        ...current.exportSettings,
                        crf: Number(event.target.value),
                      },
                    }))
                  }
                  onBlur={() => commit(timeline)}
                  className="h-8 w-full rounded-md border border-white/10 bg-black/25 px-2 font-mono text-[10px] outline-none"
                />
              </label>
              <label>
                <span className="mb-1 block text-[9px] text-white/40">画面适配</span>
                <select
                  aria-label="时间线画面适配"
                  value={timeline.exportSettings.fit}
                  onChange={(event) =>
                    commit({
                      ...timeline,
                      exportSettings: {
                        ...timeline.exportSettings,
                        fit: event.target.value as 'contain' | 'cover',
                      },
                    })
                  }
                  className="h-8 w-full rounded-md border border-white/10 bg-[#232326] px-2 text-[10px] outline-none"
                >
                  <option value="contain">适应(原始)</option>
                  <option value="cover">填充画面</option>
                </select>
              </label>
              <label>
                <span className="mb-1 block text-[9px] text-white/40">比特率(kbps)</span>
                <input
                  aria-label="时间线导出比特率"
                  type="number"
                  min={512}
                  max={100000}
                  step={256}
                  value={timeline.exportSettings.bitrateKbps}
                  onChange={(event) =>
                    setTimeline((current) => ({
                      ...current,
                      exportSettings: {
                        ...current.exportSettings,
                        bitrateKbps: Number(event.target.value),
                      },
                    }))
                  }
                  onBlur={() => commit(timeline)}
                  className="h-8 w-full rounded-md border border-white/10 bg-black/25 px-2 font-mono text-[10px] outline-none"
                />
              </label>
            </div>
            <label className="mt-3 flex items-center justify-between rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[10px] text-white/60">
              静音
              <input
                aria-label="时间线导出静音"
                type="checkbox"
                checked={timeline.exportSettings.muted}
                onChange={(event) =>
                  commit({
                    ...timeline,
                    exportSettings: {
                      ...timeline.exportSettings,
                      muted: event.target.checked,
                    },
                  })
                }
                className="accent-sky-400"
              />
            </label>
          </aside>
        </div>

        <footer className="flex min-h-16 shrink-0 items-center gap-2 border-t border-white/10 bg-[#17171a] px-4">
          {exporting ? (
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <LoaderCircle size={14} className="animate-spin text-sky-400" />
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-center justify-between text-[9px] text-white/45">
                  <span>合成中…</span>
                  <span>{Math.round(exportProgress * 100)}%</span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-sky-400 transition-[width]"
                    style={{ width: `${exportProgress * 100}%` }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="min-w-0 flex-1 truncate text-[10px] text-white/35">
                {timeline.clips.length} 个片段 ·{' '}
                {formatVideoTimelineTime(timeline.durationSec)} ·{' '}
                {timeline.exportSettings.format.toUpperCase()}
              </div>
              <button
                type="button"
                disabled={timeline.clips.length === 0}
                onClick={() => void exportTimeline('overwrite')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-[10px] font-medium text-white/75 hover:bg-white/10 disabled:opacity-35"
              >
                合成并覆盖当前节点
              </button>
              <button
                type="button"
                disabled={timeline.clips.length === 0}
                onClick={() => void exportTimeline('append')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-[10px] font-semibold text-white hover:bg-sky-500 disabled:opacity-35"
              >
                <Download size={12} />
                合成并追加生成新的视频节点
              </button>
            </>
          )}
        </footer>
        {exportError && (
          <div className="border-t border-rose-400/20 bg-rose-500/10 px-4 py-2 text-[10px] text-rose-200">
            {exportError}
          </div>
        )}
        {clipContextMenu && contextClip && (
          <TimelineClipContextMenu
            clip={contextClip}
            x={clipContextMenu.x}
            y={clipContextMenu.y}
            freezeAvailable={
              timeline.playhead >= contextClip.start &&
              timeline.playhead < contextClip.start + contextClip.duration
            }
            onToggleFreeze={() => {
              updateTimelineClip(contextClip.id, {
                freezeAt:
                  contextClip.freezeAt === null
                    ? Math.max(
                        contextClip.sourceIn,
                        Math.min(
                          contextClip.sourceOut,
                          contextClip.sourceIn +
                            (timeline.playhead - contextClip.start),
                        ),
                      )
                    : null,
              });
              setClipContextMenu(null);
            }}
            onToggleReverse={() => {
              updateTimelineClip(contextClip.id, {
                reverse: !contextClip.reverse,
              });
              setClipContextMenu(null);
            }}
            onToggleMirror={() => {
              updateTimelineClip(contextClip.id, {
                mirror: !contextClip.mirror,
              });
              setClipContextMenu(null);
            }}
            onToggleAudio={() => {
              updateTimelineClip(contextClip.id, {
                audioDetached: !contextClip.audioDetached,
              });
              setClipContextMenu(null);
            }}
            onClose={() => setClipContextMenu(null)}
          />
        )}
        {gapContextMenu && (
          <TimelineGapContextMenu
            x={gapContextMenu.x}
            y={gapContextMenu.y}
            disabled={closedGapTimeline === timeline}
            onClose={() => setGapContextMenu(null)}
            onCloseGap={() => {
              commit(closedGapTimeline);
              setGapContextMenu(null);
            }}
          />
        )}
      </div>
    </Modal>
  );
}

function TimelineGapContextMenu({
  x,
  y,
  disabled,
  onCloseGap,
  onClose,
}: {
  x: number;
  y: number;
  disabled: boolean;
  onCloseGap: () => void;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const outside = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [onClose]);
  return createPortal(
    <div
      ref={menuRef}
      data-timeline-gap-context-menu="1"
      className="fixed z-[1200] w-[160px] rounded-lg border border-white/10 bg-[#1f1f1f] py-1 text-xs text-zinc-200 shadow-2xl"
      style={{
        left: Math.min(x, window.innerWidth - 180),
        top: Math.min(y, window.innerHeight - 80),
      }}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <TimelineContextMenuItem
        icon={<Scissors size={13} />}
        label="关闭间隙"
        disabled={disabled}
        onClick={onCloseGap}
      />
    </div>,
    document.body,
  );
}

function TimelineClipContextMenu({
  clip,
  x,
  y,
  freezeAvailable,
  onToggleFreeze,
  onToggleReverse,
  onToggleMirror,
  onToggleAudio,
  onClose,
}: {
  clip: CanvasVideoTimelineClip;
  x: number;
  y: number;
  freezeAvailable: boolean;
  onToggleFreeze: () => void;
  onToggleReverse: () => void;
  onToggleMirror: () => void;
  onToggleAudio: () => void;
  onClose: () => void;
}) {
  const [basicOpen, setBasicOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const outside = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [onClose]);

  const left = Math.min(x, window.innerWidth - 380);
  const top = Math.min(y, window.innerHeight - 220);
  return createPortal(
    <div
      ref={menuRef}
      data-timeline-clip-context-menu="1"
      className="fixed z-[1200] w-[180px] rounded-lg border border-white/10 bg-[#1f1f1f] py-1 text-xs text-zinc-200 shadow-2xl"
      style={{ left, top }}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div
        className="relative"
        onMouseEnter={() => setBasicOpen(true)}
        onMouseLeave={() => setBasicOpen(false)}
      >
        <button
          type="button"
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-white/10"
        >
          <Scissors size={13} className="text-zinc-400" />
          <span className="flex-1">基础编辑</span>
          <ChevronRight size={13} className="opacity-60" />
        </button>
        {basicOpen && (
          <div className="absolute left-full top-0 -ml-0.5 w-[160px] rounded-lg border border-white/10 bg-[#1f1f1f] py-1 shadow-2xl">
            <TimelineContextMenuItem
              icon={<Snowflake size={13} />}
              label={clip.freezeAt !== null ? '取消定格' : '定格'}
              active={clip.freezeAt !== null}
              disabled={!freezeAvailable && clip.freezeAt === null}
              onClick={onToggleFreeze}
            />
            <TimelineContextMenuItem
              icon={<RotateCcw size={13} />}
              label="倒放"
              active={clip.reverse}
              onClick={onToggleReverse}
            />
            <TimelineContextMenuItem
              icon={<FlipHorizontal2 size={13} />}
              label="镜像"
              active={clip.mirror}
              onClick={onToggleMirror}
            />
          </div>
        )}
      </div>
      <div className="mx-2 my-1 h-px bg-white/10" />
      <TimelineContextMenuItem
        icon={<AudioLines size={13} />}
        label={clip.audioDetached ? '还原音频' : '分离音频'}
        active={clip.audioDetached}
        onClick={onToggleAudio}
      />
    </div>,
    document.body,
  );
}

function TimelineContextMenuItem({
  icon,
  label,
  active = false,
  disabled = false,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
    >
      <span className={active ? 'text-white' : 'text-zinc-400'}>{icon}</span>
      <span className="flex-1">{label}</span>
      {active && <span className="size-1.5 rounded-full bg-white" />}
      {disabled && <span className="text-[10px] text-zinc-500">不可用</span>}
    </button>
  );
}

function TimelineAudioProcessingControl({
  clipId,
  value,
  onChange,
}: {
  clipId: string;
  value?: CanvasVideoTimelineClip['audioProcessing'];
  onChange: (
    value: CanvasVideoTimelineClip['audioProcessing'],
  ) => void;
}) {
  const normalizedValue = normalizeVideoTimelineAudioProcessing(
    value ?? DEFAULT_VIDEO_TIMELINE_AUDIO_PROCESSING,
  );
  const [draft, setDraft] = useState(normalizedValue);
  const draftRef = useRef(normalizedValue);
  useEffect(() => {
    draftRef.current = normalizedValue;
    setDraft(normalizedValue);
  }, [value]);
  const updateEq = (
    key: keyof CanvasVideoTimelineClip['audioProcessing']['eq'],
    gain: number,
  ) => {
    const next = normalizeVideoTimelineAudioProcessing({
      ...draftRef.current,
      eq: {
        ...draftRef.current.eq,
        [key]: gain,
      },
    });
    draftRef.current = next;
    setDraft(next);
  };
  const updateDucking = <
    Key extends keyof CanvasVideoTimelineClip['audioProcessing']['ducking'],
  >(
    key: Key,
    value: CanvasVideoTimelineClip['audioProcessing']['ducking'][Key],
  ) => {
    const next = normalizeVideoTimelineAudioProcessing({
      ...draftRef.current,
      ducking: {
        ...draftRef.current.ducking,
        [key]: value,
      },
    });
    draftRef.current = next;
    setDraft(next);
  };
  const commitDraft = () => onChange(draftRef.current);
  return (
    <section
      data-timeline-audio-processing="1"
      data-timeline-audio-processing-clip-id={clipId}
      className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-3"
    >
      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-white/75">
        <AudioLines size={12} className="text-cyan-400" />
        音频处理
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[
          { key: 'lowGainDb' as const, label: '低频 EQ' },
          { key: 'midGainDb' as const, label: '中频 EQ' },
          { key: 'highGainDb' as const, label: '高频 EQ' },
        ].map((band) => (
          <label key={band.key}>
            <span className="mb-1 block text-[9px] text-white/40">
              {band.label}
            </span>
            <input
              aria-label={band.label}
              type="number"
              min={-20}
              max={20}
              step={0.5}
              value={draft.eq[band.key].toFixed(1)}
              onChange={(event) =>
                updateEq(band.key, Number(event.target.value))
              }
              onBlur={commitDraft}
              className="h-8 w-full rounded-md border border-white/10 bg-black/25 px-2 font-mono text-[10px] text-white outline-none focus:border-cyan-400/50"
            />
          </label>
        ))}
      </div>
      <label className="flex items-center justify-between gap-2 text-[10px] text-white/65">
        <span>启用闪避 Ducking</span>
        <input
          aria-label="启用闪避 Ducking"
          type="checkbox"
          checked={draft.ducking.enabled}
          onChange={(event) =>
            updateDucking('enabled', event.target.checked)
          }
          onBlur={commitDraft}
          className="accent-cyan-400"
        />
      </label>
      {draft.ducking.enabled ? (
        <div className="grid grid-cols-2 gap-2">
          {[
            {
              key: 'thresholdDb' as const,
              label: '闪避阈值',
              min: -60,
              max: 0,
              step: 1,
              suffix: 'dB',
            },
            {
              key: 'ratio' as const,
              label: '压缩比',
              min: 1,
              max: 20,
              step: 0.5,
              suffix: ':1',
            },
            {
              key: 'attackMs' as const,
              label: '启动时间',
              min: 1,
              max: 2000,
              step: 1,
              suffix: 'ms',
            },
            {
              key: 'releaseMs' as const,
              label: '释放时间',
              min: 10,
              max: 9000,
              step: 10,
              suffix: 'ms',
            },
          ].map((field) => (
            <label key={field.key}>
              <span className="mb-1 block text-[9px] text-white/40">
                {field.label}
              </span>
              <div className="flex h-8 items-center rounded-md border border-white/10 bg-black/25 px-2">
                <input
                  aria-label={field.label}
                  type="number"
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  value={draft.ducking[field.key]}
                  onChange={(event) =>
                    updateDucking(field.key, Number(event.target.value))
                  }
                  onBlur={commitDraft}
                  className="min-w-0 flex-1 bg-transparent font-mono text-[10px] text-white outline-none"
                />
                <span className="text-[9px] text-white/35">
                  {field.suffix}
                </span>
              </div>
            </label>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function TimelineTransitionControl({
  label,
  value,
  duration,
  curve,
  direction,
  onChange,
}: {
  label: string;
  value: CanvasVideoTimelineTransitionType;
  duration: number;
  curve?: CanvasVideoTimelineClip['transitionInCurve'];
  direction?: CanvasVideoTimelineClip['transitionInDirection'];
  onChange: (
    value: CanvasVideoTimelineTransitionType,
    duration: number,
    custom?: {
      curve: NonNullable<CanvasVideoTimelineClip['transitionInCurve']>;
      direction: NonNullable<
        CanvasVideoTimelineClip['transitionInDirection']
      >;
    },
  ) => void;
}) {
  const customCurve = normalizeVideoTimelineTransitionCurve(curve);
  const customDirection =
    normalizeVideoTimelineTransitionDirection(direction);
  return (
    <div className="rounded-lg border border-white/10 bg-black/20 p-2">
      <div className="mb-2 flex items-center justify-between text-[9px] text-white/45">
        <span>{label}</span>
        <select
          aria-label={label}
          value={value}
          onChange={(event) =>
            onChange(
              event.target.value as CanvasVideoTimelineTransitionType,
              duration,
              {
                curve: customCurve,
                direction: customDirection,
              },
            )
          }
          className="h-6 rounded border border-white/10 bg-[#232326] px-1 text-[9px] text-white outline-none"
        >
          <option value="none">无</option>
          <option value="fade">淡入淡出</option>
          <option value="crossfade">交叉淡化</option>
          <option value="dissolve">叠化</option>
          <option value="wipeleft">向左划变</option>
          <option value="wiperight">向右划变</option>
          <option value="slideleft">向左滑动</option>
          <option value="slideright">向右滑动</option>
          <option value="circlecrop">圆形展开</option>
          <option value="custom">自定义 Bezier 擦除</option>
        </select>
      </div>
      {value === 'custom' ? (
        <div className="mb-2 grid grid-cols-2 gap-1.5">
          <select
            aria-label={`${label}曲线`}
            value={customCurve}
            onChange={(event) =>
              onChange(value, duration, {
                curve: normalizeVideoTimelineTransitionCurve(
                  event.target.value,
                ),
                direction: customDirection,
              })
            }
            className="h-6 rounded border border-white/10 bg-[#232326] px-1 text-[9px] text-white outline-none"
          >
            {VIDEO_TIMELINE_TRANSITION_CURVES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            aria-label={`${label}方向`}
            value={customDirection}
            onChange={(event) =>
              onChange(value, duration, {
                curve: customCurve,
                direction: normalizeVideoTimelineTransitionDirection(
                  event.target.value,
                ),
              })
            }
            className="h-6 rounded border border-white/10 bg-[#232326] px-1 text-[9px] text-white outline-none"
          >
            {VIDEO_TIMELINE_TRANSITION_DIRECTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <input
        aria-label={`${label}时长`}
        type="range"
        min={0}
        max={2}
        step={0.05}
        value={duration}
        disabled={value === 'none'}
        onChange={(event) =>
          onChange(value, Number(event.target.value), {
            curve: customCurve,
            direction: customDirection,
          })
        }
        className="w-full accent-sky-400 disabled:opacity-30"
      />
    </div>
  );
}

function GalleryEmptyIcon() {
  return (
    <div className="relative h-14 w-20">
      <span className="absolute left-0 top-2 h-10 w-14 rounded-md border border-white/15 bg-white/[.04]" />
      <span className="absolute left-3 top-1 h-10 w-14 rounded-md border border-white/20 bg-[#17171a]" />
      <span className="absolute left-6 top-0 grid h-10 w-14 place-items-center rounded-md border border-sky-400/30 bg-sky-500/10">
        <Film size={16} className="text-sky-400/70" />
      </span>
    </div>
  );
}
