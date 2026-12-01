'use client';

import type { CanvasNode } from '@/lib/types';
import {
  KLING_ELEMENT_LIMIT,
  KLING_MULTI_PROMPT_LIMIT,
} from '@/lib/kling-video';
import { RichComposerEditor } from '@/components/composer/rich-composer-editor';

function updateVideoAdvanced(
  node: CanvasNode,
  onUpdate: (patch: Partial<CanvasNode>) => void,
  patch: NonNullable<CanvasNode['generation']>['videoAdvanced'],
) {
  onUpdate({
    generation: {
      ...node.generation,
      videoAdvanced: {
        ...node.generation?.videoAdvanced,
        ...patch,
      },
    },
  });
}

export function CanvasKlingO3PromptDetails({
  node,
  editorHeight,
  onUpdate,
}: {
  node: CanvasNode;
  editorHeight: number;
  onUpdate: (patch: Partial<CanvasNode>) => void;
}) {
  const advanced = node.generation?.videoAdvanced ?? {};
  const segments = Array.isArray(advanced.multiPrompt)
    ? advanced.multiPrompt
        .slice(0, KLING_MULTI_PROMPT_LIMIT)
        .map((segment) => ({
          prompt: String(segment.prompt ?? ''),
          duration: Math.max(
            1,
            Math.min(15, Math.trunc(Number(segment.duration) || 1)),
          ),
        }))
    : [];
  const elements = Array.isArray(advanced.elementList)
    ? advanced.elementList
        .slice(0, KLING_ELEMENT_LIMIT)
        .map((element) => ({
          element_id: String(element.element_id ?? ''),
        }))
    : [];
  return (
    <div
      data-rh-kling-o3-prompt-details="1"
      className="flex flex-col gap-3"
    >
      <div
        data-rh-kling-o3-negative-prompt="1"
        className="space-y-1.5"
      >
        <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
          反向提示词
        </div>
        <RichComposerEditor
          variant="node"
          height={editorHeight}
          ariaLabel="Kling O3 反向提示词"
          value={advanced.negativePrompt ?? ''}
          onChange={(negativePrompt) =>
            updateVideoAdvanced(node, onUpdate, {
              negativePrompt: negativePrompt.trimEnd(),
            })
          }
          onSubmit={() => undefined}
          references={[]}
          mentionItems={[]}
          onMentionSelect={() => undefined}
          onRemoveReference={() => undefined}
          placeholder="可选：描述你不希望出现的内容..."
        />
      </div>
      {segments.length > 0 ? (
        <div
          data-rh-kling-o3-multi-prompts="1"
          className="space-y-2"
        >
          {segments.map((segment, index) => (
            <div
              key={index}
              data-kling-multi-prompt={index}
              className="space-y-2 rounded-lg border border-white/10 p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
                  分段 {index + 1}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={segment.duration}
                    data-video-advanced-input={`kling-multi-duration-${index}`}
                    aria-label={`分镜时长 ${index + 1}`}
                    onChange={(event) => {
                      const duration = Math.max(
                        1,
                        Math.min(
                          15,
                          Math.trunc(Number(event.target.value) || 1),
                        ),
                      );
                      updateVideoAdvanced(node, onUpdate, {
                        multiPrompt: segments.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, duration }
                            : item,
                        ),
                      });
                    }}
                    className="w-14 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-mono text-zinc-200"
                    title="multiPrompt 的 duration，范围 1-15"
                  />
                  <span className="text-[10px] text-zinc-500">秒</span>
                  <button
                    type="button"
                    data-video-advanced-action={`remove-kling-multi-prompt-${index}`}
                    onClick={() =>
                      updateVideoAdvanced(node, onUpdate, {
                        multiPrompt: segments.filter(
                          (_, itemIndex) => itemIndex !== index,
                        ),
                      })
                    }
                    className="rounded px-2 py-1 text-[10px] font-bold text-zinc-500 hover:bg-white/5 hover:text-zinc-300"
                    title="删除该输入项"
                  >
                    删除
                  </button>
                </div>
              </div>
              <RichComposerEditor
                variant="node"
                height={editorHeight}
                ariaLabel={`分镜提示词 ${index + 1}`}
                value={segment.prompt}
                onChange={(prompt) =>
                  updateVideoAdvanced(node, onUpdate, {
                    multiPrompt: segments.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, prompt: prompt.trimEnd() }
                        : item,
                    ),
                  })
                }
                onSubmit={() => undefined}
                references={[]}
                mentionItems={[]}
                onMentionSelect={() => undefined}
                onRemoveReference={() => undefined}
                placeholder="输入该分段的镜头提示词..."
              />
            </div>
          ))}
        </div>
      ) : null}
      {elements.length > 0 ? (
        <div
          data-rh-kling-o3-elements="1"
          className="space-y-2"
        >
          <div className="flex items-center justify-between">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              元素引用
            </div>
            <button
              type="button"
              data-video-advanced-action="add-kling-element"
              disabled={elements.length >= KLING_ELEMENT_LIMIT}
              onClick={() =>
                updateVideoAdvanced(node, onUpdate, {
                  elementList: [
                    ...elements,
                    { element_id: '' },
                  ],
                })
              }
              className="rounded px-2 py-1 text-[10px] font-semibold text-zinc-500 hover:bg-white/5 hover:text-zinc-300 disabled:opacity-40"
            >
              添加对象
            </button>
          </div>
          {elements.map((element, index) => (
            <div
              key={index}
              data-rh-kling-o3-element-card={index}
              className="space-y-2 rounded-lg border border-white/10 p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
                  对象引用 {index + 1}
                </div>
                <button
                  type="button"
                  data-video-advanced-action={`remove-kling-element-${index}`}
                  onClick={() =>
                    updateVideoAdvanced(node, onUpdate, {
                      elementList: elements.filter(
                        (_, itemIndex) => itemIndex !== index,
                      ),
                    })
                  }
                  className="rounded px-2 py-1 text-[10px] font-bold text-zinc-500 hover:bg-white/5 hover:text-zinc-300"
                  title="删除该对象引用"
                >
                  删除
                </button>
              </div>
              <input
                type="text"
                value={element.element_id}
                data-video-advanced-input={`kling-element-${index}`}
                aria-label={`对象引用 ${index + 1}`}
                onChange={(event) =>
                  updateVideoAdvanced(node, onUpdate, {
                    elementList: elements.map((item, itemIndex) =>
                      itemIndex === index
                        ? { element_id: event.target.value }
                        : item,
                    ),
                  })
                }
                placeholder="输入 element_id..."
                className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12px] text-zinc-200 placeholder:text-zinc-500"
              />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
