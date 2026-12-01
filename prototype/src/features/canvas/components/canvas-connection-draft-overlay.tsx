'use client';

import { useCanvasConnectionDraftStore } from '../canvas-connection-draft-store';

export function CanvasConnectionDraftOverlay() {
  const draft = useCanvasConnectionDraftStore((state) => state.draft);
  if (!draft) return null;

  const controlDistance = Math.max(
    48,
    Math.abs(draft.endX - draft.startX) * 0.5,
  );
  return (
    <svg
      data-canvas-connection-draft="1"
      className="pointer-events-none absolute inset-0 z-[245] overflow-visible"
    >
      <path
        d={`M ${draft.startX} ${draft.startY} C ${
          draft.startX + controlDistance
        } ${draft.startY}, ${draft.endX - controlDistance} ${
          draft.endY
        }, ${draft.endX} ${draft.endY}`}
        fill="none"
        stroke="rgba(16,185,129,.85)"
        strokeWidth={2}
        strokeDasharray="6 5"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={draft.endX}
        cy={draft.endY}
        r={3}
        fill="rgba(16,185,129,.95)"
      />
    </svg>
  );
}
