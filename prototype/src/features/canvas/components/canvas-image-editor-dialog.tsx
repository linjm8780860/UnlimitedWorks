'use client';

import {
  Brush,
  Expand,
  RotateCcw,
  Save,
  SquareDashed,
  Undo2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import type { AssetItem } from '@/lib/types';

type EditorMode =
  | 'capture'
  | 'image-editor'
  | 'image-edit'
  | 'inpaint-crop'
  | 'inpaint'
  | 'outpaint';
type EditorTool = 'brush' | 'rect';
type Selection = { x: number; y: number; width: number; height: number };

export type CanvasImageEditorResult = {
  dataUrl: string;
  sourceDataUrl: string;
  maskDataUrl?: string;
  selection?: Selection;
};

export function CanvasImageEditorDialog({
  open,
  asset,
  mode,
  onClose,
  onSave,
}: {
  open: boolean;
  asset?: AssetItem;
  mode: EditorMode;
  onClose: () => void;
  onSave: (result: CanvasImageEditorResult) => Promise<void>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    x: number;
    y: number;
    snapshot: ImageData;
    selection?: { x: number; y: number; width: number; height: number };
  } | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const [tool, setTool] = useState<EditorTool>(
    mode === 'capture' || mode === 'inpaint-crop' || mode === 'inpaint'
      ? 'rect'
      : 'brush',
  );
  const [color, setColor] = useState('#ef4444');
  const [brushSize, setBrushSize] = useState(4);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);

  useEffect(() => {
    if (!open || !asset) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const image = new Image();
    image.src = asset.dataUrl;
    image.onload = () => {
      const maxWidth = 1400;
      const maxHeight = 1000;
      const scale = Math.min(
        1,
        maxWidth / image.naturalWidth,
        maxHeight / image.naturalHeight,
      );
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) return;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      imageRef.current = image;
      historyRef.current = [];
      setSelection(null);
      setReady(true);
    };
    image.onerror = () => setReady(false);
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [asset, open]);

  const pushHistory = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    historyRef.current.push(
      context.getImageData(0, 0, canvas.width, canvas.height),
    );
    historyRef.current = historyRef.current.slice(-20);
  };

  const pointerPosition = (
    event: React.PointerEvent<HTMLCanvasElement>,
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || !ready) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pushHistory();
    const position = pointerPosition(event);
    dragRef.current = {
      ...position,
      snapshot: context.getImageData(0, 0, canvas.width, canvas.height),
    };
    if (tool === 'brush') {
      setSelection(null);
      context.strokeStyle = color;
      context.lineWidth = brushSize;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      context.moveTo(position.x, position.y);
    } else {
      setSelection({
        x: position.x,
        y: position.y,
        width: 0,
        height: 0,
      });
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!drag || !canvas || !context) return;
    const position = pointerPosition(event);
    if (tool === 'brush') {
      context.lineTo(position.x, position.y);
      context.stroke();
      return;
    }
    const x = Math.min(drag.x, position.x);
    const y = Math.min(drag.y, position.y);
    const width = Math.abs(position.x - drag.x);
    const height = Math.abs(position.y - drag.y);
    drag.selection = { x, y, width, height };
    setSelection({ x, y, width, height });
  };

  const onPointerUp = () => {
    if (
      dragRef.current?.selection &&
      (dragRef.current.selection.width < 2 ||
        dragRef.current.selection.height < 2)
    ) {
      setSelection(null);
    }
    dragRef.current = null;
  };

  const undo = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    const previous = historyRef.current.pop();
    if (!canvas || !context || !previous) return;
    context.putImageData(previous, 0, 0);
  };

  const reset = () => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !image || !context) return;
    pushHistory();
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  };

  const expand = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    pushHistory();
    const paddingX = Math.round(canvas.width * 0.2);
    const paddingY = Math.round(canvas.height * 0.2);
    const snapshot = context.getImageData(0, 0, canvas.width, canvas.height);
    const previousWidth = canvas.width;
    const previousHeight = canvas.height;
    canvas.width = previousWidth + paddingX * 2;
    canvas.height = previousHeight + paddingY * 2;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.putImageData(snapshot, paddingX, paddingY);
  };

  const save = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    try {
      const cropSelection =
        (mode === 'capture' || mode === 'inpaint-crop') &&
        selection &&
        selection.width >= 2 &&
        selection.height >= 2
          ? selection
          : null;
      if (cropSelection) {
        const output = document.createElement('canvas');
        output.width = Math.max(1, Math.round(cropSelection.width));
        output.height = Math.max(1, Math.round(cropSelection.height));
        output
          .getContext('2d')
          ?.drawImage(
            canvas,
            cropSelection.x,
            cropSelection.y,
            cropSelection.width,
            cropSelection.height,
            0,
            0,
            output.width,
            output.height,
          );
        await onSave({
          dataUrl: output.toDataURL('image/png'),
          sourceDataUrl: asset?.dataUrl ?? canvas.toDataURL('image/png'),
          selection: cropSelection,
        });
      } else {
        let maskDataUrl: string | undefined;
        if (mode === 'inpaint' && selection && selection.width >= 2) {
          const mask = document.createElement('canvas');
          mask.width = canvas.width;
          mask.height = canvas.height;
          const maskContext = mask.getContext('2d');
          if (maskContext) {
            maskContext.fillStyle = '#ffffff';
            maskContext.fillRect(
              selection.x,
              selection.y,
              selection.width,
              selection.height,
            );
            maskDataUrl = mask.toDataURL('image/png');
          }
        }
        await onSave({
          dataUrl: canvas.toDataURL('image/png'),
          sourceDataUrl: asset?.dataUrl ?? canvas.toDataURL('image/png'),
          ...(maskDataUrl ? { maskDataUrl } : {}),
          ...(selection ? { selection } : {}),
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        mode === 'capture'
          ? '截图帧'
          : mode === 'outpaint'
          ? '扩图'
          : mode === 'inpaint' || mode === 'inpaint-crop'
            ? '局部重绘选区'
            : '图像编辑'
      }
      width="max-w-5xl"
    >
      <div className="flex min-h-0 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-4 py-2 dark:border-white/10">
          <button
            type="button"
            onClick={() => setTool('brush')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs ${
              tool === 'brush'
                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                : 'text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Brush size={13} />
            画笔
          </button>
          <button
            type="button"
            onClick={() => setTool('rect')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs ${
              tool === 'rect'
                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                : 'text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <SquareDashed size={13} />
            框选
          </button>
          <label className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            颜色
            <input
              type="color"
              value={color}
              onChange={(event) => setColor(event.target.value)}
              className="size-7 rounded border-0 bg-transparent p-0"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            粗细
            <input
              type="range"
              min={1}
              max={36}
              value={brushSize}
              onChange={(event) => setBrushSize(Number(event.target.value))}
              className="w-20 accent-zinc-900 dark:accent-white"
            />
          </label>
          <button
            type="button"
            onClick={undo}
            className="grid size-8 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
            title="撤销编辑"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            onClick={reset}
            className="grid size-8 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
            title="恢复原图"
          >
            <RotateCcw size={14} />
          </button>
          {(mode === 'outpaint' || mode === 'image-editor' || mode === 'image-edit') && (
            <button
              type="button"
              onClick={expand}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <Expand size={13} />
              向四周扩图 20%
            </button>
          )}
          <button
            type="button"
            disabled={saving || !ready}
            onClick={() => void save()}
            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 text-xs font-medium text-white disabled:opacity-40 dark:bg-white dark:text-zinc-900"
          >
            <Save size={13} />
            {saving
              ? '保存中…'
              : mode === 'capture'
                ? '保存截取帧'
                : mode === 'inpaint-crop'
                  ? '保存选区图片'
                  : '保存为新图片'}
          </button>
        </div>
        <div className="flex max-h-[66vh] min-h-[360px] items-center justify-center overflow-auto bg-zinc-100 p-4 dark:bg-black/40">
          <div className="relative">
            <canvas
              ref={canvasRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className="max-h-[60vh] max-w-full touch-none cursor-crosshair rounded-lg bg-white shadow-lg"
            />
            {selection && selection.width >= 1 && selection.height >= 1 ? (
              <div
                className="pointer-events-none absolute border-2 border-dashed border-rose-500 bg-rose-500/15"
                style={{
                  left: `${(selection.x / canvasRef.current!.width) * 100}%`,
                  top: `${(selection.y / canvasRef.current!.height) * 100}%`,
                  width: `${(selection.width / canvasRef.current!.width) * 100}%`,
                  height: `${(selection.height / canvasRef.current!.height) * 100}%`,
                }}
              />
            ) : null}
          </div>
          {!ready && (
            <div className="absolute text-xs text-zinc-500">图片加载中…</div>
          )}
        </div>
        {(mode === 'capture' || mode === 'inpaint' || mode === 'inpaint-crop') && (
          <div className="border-t border-zinc-200 px-4 py-3 text-[11px] leading-5 text-zinc-500 dark:border-white/10">
            {mode === 'capture'
              ? '使用框选工具截取画面区域，保存后会作为新的图片结果。'
              : '先使用框选工具标记重绘区域。保存后的选区图片可作为后续图生图或局部重绘请求的输入。'}
          </div>
        )}
      </div>
    </Modal>
  );
}
