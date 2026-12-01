'use client';

import { Camera, Save, X } from 'lucide-react';
import { useState } from 'react';
import type { CanvasNode } from '@/lib/types';

const DEFAULT_POSE = {
  azimuth: 0,
  elevation: 12,
  distance: 5,
};

const AZIMUTH_PRESETS = [-45, -20, 0, 20, 45, 90];
const ELEVATION_PRESETS = [-20, 0, 12, 30, 60];
const DISTANCE_PRESETS = [2.5, 5, 8, 12];

export function CanvasCameraPosePanel({
  node,
  onUpdate,
  onClose,
}: {
  node: CanvasNode;
  onUpdate: (patch: Partial<CanvasNode>) => void;
  onClose: () => void;
}) {
  const [pose, setPose] = useState(node.cameraPose ?? DEFAULT_POSE);
  const cameraPrompt = `(Camera angle: azimuth ${pose.azimuth}°, elevation ${pose.elevation}°, distance ${pose.distance}, photorealistic)`;

  const save = () => {
    onUpdate({
      cameraPose: pose,
      actionModes: {
        ...node.actionModes,
        'camera-pose': true,
      },
    });
    onClose();
  };

  return (
    <section
      data-node-no-drag="1"
      className="border-b border-zinc-200 bg-white p-3 dark:border-white/10 dark:bg-[#18181b]"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="flex items-center gap-2">
        <span className="grid size-6 place-items-center rounded-full bg-sky-500/15 text-sky-500">
          <Camera size={13} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-semibold tracking-[.12em] text-zinc-700 dark:text-zinc-200">
            CAMERA POSE CONTROL
          </div>
          <div className="truncate text-[9px] text-zinc-500">{cameraPrompt}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="grid size-7 place-items-center rounded-md text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
          title="关闭摄像机姿态"
        >
          <X size={13} />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-[120px_1fr] gap-3">
        <div className="relative grid min-h-[112px] place-items-center overflow-hidden rounded-lg border border-zinc-200 bg-[radial-gradient(circle_at_center,rgba(14,165,233,.14),transparent_64%)] dark:border-white/10 dark:bg-black/25">
          <div
            className="relative size-16 transition-transform duration-150"
            style={{
              transform: `perspective(340px) rotateX(${-pose.elevation}deg) rotateY(${pose.azimuth}deg) scale(${Math.max(.55, Math.min(1.25, 7 / pose.distance))})`,
              transformStyle: 'preserve-3d',
            }}
          >
            {[
              'translateZ(32px)',
              'translateZ(-32px)',
              'rotateY(90deg) translateZ(32px)',
              'rotateY(-90deg) translateZ(32px)',
              'rotateX(90deg) translateZ(32px)',
              'rotateX(-90deg) translateZ(32px)',
            ].map((transform, index) => (
              <div
                key={transform}
                className="absolute inset-0 border border-sky-400/60 bg-sky-400/[.08]"
                style={{ transform }}
              >
                <span className="absolute left-1 top-1 text-[8px] text-sky-300">
                  {index < 2 ? 'XY' : index < 4 ? 'ZY' : 'XZ'}
                </span>
              </div>
            ))}
          </div>
          <div className="absolute bottom-2 left-1/2 h-px w-20 -translate-x-1/2 bg-zinc-400/40" />
        </div>

        <div className="space-y-2.5">
          <PoseControl
            label="方位角"
            value={pose.azimuth}
            min={-180}
            max={180}
            suffix="°"
            presets={AZIMUTH_PRESETS}
            onChange={(azimuth) => setPose((current) => ({ ...current, azimuth }))}
          />
          <PoseControl
            label="仰角"
            value={pose.elevation}
            min={-90}
            max={90}
            suffix="°"
            presets={ELEVATION_PRESETS}
            onChange={(elevation) =>
              setPose((current) => ({ ...current, elevation }))
            }
          />
          <PoseControl
            label="距离"
            value={pose.distance}
            min={1}
            max={20}
            step={0.5}
            presets={DISTANCE_PRESETS}
            onChange={(distance) =>
              setPose((current) => ({ ...current, distance }))
            }
          />
        </div>
      </div>

      <div className="mt-3 flex justify-end">
        <button
          type="button"
          onClick={save}
          className="inline-flex h-7 items-center gap-1.5 rounded-md bg-zinc-900 px-2.5 text-[10px] font-medium text-white dark:bg-white dark:text-zinc-900"
        >
          <Save size={11} />
          保存姿态
        </button>
      </div>
    </section>
  );
}

function PoseControl({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  presets,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  presets: number[];
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[9px] text-zinc-500">
        <span>{label}</span>
        <span className="font-mono text-zinc-700 dark:text-zinc-300">
          {value}
          {suffix}
        </span>
      </div>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-sky-500"
      />
      <div className="mt-1 flex gap-1 overflow-x-auto">
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onChange(preset)}
            className={`shrink-0 rounded px-1.5 py-0.5 text-[8px] ${
              value === preset
                ? 'bg-sky-500/15 text-sky-500'
                : 'text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            {preset}
            {suffix}
          </button>
        ))}
      </div>
    </div>
  );
}
